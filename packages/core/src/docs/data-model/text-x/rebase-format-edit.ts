/**
 * Copyright 2023-present DreamNum Co., Ltd.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type { IDocumentDeleteRevision, IDocumentFormatRevision } from '../../../types/interfaces/i-document-data';
import type { IDocumentRevisionUpdate, TextXAction } from './action-types';
import { Tools } from '../../../shared/tools';
import { TextXActionType } from './action-types';
import { textXApply } from './apply';
import {
    captureDeletedFormat,
    restoreFormatActions,
    sameProperty,
    sortDeletedFormats,
} from './format-revision';
import { getRevisionUpdates } from './revision-update';
import { getTextRunSlice } from './utils';

// Both orders of delivery must capture the same fragment. Its coordinates
// refer to the deletion before OT, not the collapsed range in the live body.
function rebaseFragment(
    deletion: IDocumentDeleteRevision,
    captured: NonNullable<IDocumentRevisionUpdate['captured']>,
    id: string,
    format: IDocumentFormatRevision
): IDocumentDeleteRevision {
    if (deletion.sourceFormats?.some((span) => span.revisionId === id)) return deletion;
    const next = { ...deletion };
    if (next.sourceFormats) next.sourceFormats = [...next.sourceFormats];
    const start = next.sourceFormats?.length ?? 0;
    captureDeletedFormat(next, captured, id, format);
    const spans = next.sourceFormats?.slice(start);
    if (!spans?.length) return deletion;
    sortDeletedFormats(next);

    // Reuse the property-level patcher in the forward direction. A suggestion
    // owns only its changed properties, not the entire surrounding text run.
    const properties = format.properties.map((p) => ({ ...p, before: p.after, after: p.before }));
    const actions = restoreFormatActions(deletion.fragment, { ...format, spans, properties });
    next.fragment = textXApply(Tools.deepClone(deletion.fragment), actions);
    return next;
}

// Both edits start from the same text. Project the actual decision onto the
// captured intervals, including partial trims of other pending proposals.
function rebaseDecidedFragment(
    deletion: IDocumentDeleteRevision,
    captured: NonNullable<IDocumentRevisionUpdate['captured']>,
    formats: IDocumentRevisionUpdate[],
    actions: TextXAction[]
): IDocumentDeleteRevision {
    const { sourceFormats } = deletion;
    if (!sourceFormats?.length) return deletion;
    const affected = new Set(formats.map((update) => update.revisionId));
    const remaining = sourceFormats.filter((span) => !affected.has(span.revisionId));
    if (remaining.length === sourceFormats.length) return deletion;

    const next: IDocumentDeleteRevision = { ...deletion, sourceFormats: remaining };
    for (const { revisionId, revision } of formats) {
        if (revision?.kind !== 'format' || !sourceFormats.some((span) => span.revisionId === revisionId)) continue;
        captureDeletedFormat(next, captured, revisionId, revision);
    }
    if (next.sourceFormats?.length) sortDeletedFormats(next);
    else delete next.sourceFormats;

    const patches = capturedFormatActions(actions, captured);
    if (patches.length) next.fragment = textXApply(Tools.deepClone(deletion.fragment), patches);
    return next;
}

function capturedFormatActions(
    actions: TextXAction[],
    captured: NonNullable<IDocumentRevisionUpdate['captured']>
): TextXAction[] {
    const patches: TextXAction[] = [];
    let offset = 0;
    let cursor = 0;
    for (const action of actions) {
        const start = offset;
        offset += action.len;
        if (action.t !== TextXActionType.RETAIN || !action.body?.textRuns) continue;
        for (const piece of captured) {
            const from = Math.max(start, piece.start);
            const to = Math.min(offset, piece.end);
            if (from >= to) continue;
            const position = piece.fragmentStart + from - piece.start;
            if (position > cursor) patches.push({ t: TextXActionType.RETAIN, len: position - cursor });
            const textRuns = getTextRunSlice(action.body, from - start, to - start);
            patches.push({
                t: TextXActionType.RETAIN,
                len: to - from,
                coverType: action.coverType,
                body: { dataStream: '', textRuns },
            });
            cursor = position + to - from;
        }
    }
    return patches;
}

export function replacesRejectedFormat(
    edits: IDocumentRevisionUpdate[],
    vote: IDocumentRevisionUpdate | undefined,
    actions: TextXAction[]
): boolean {
    if (vote?.decision !== 'reject' || !edits.some((edit) => edit.revisionId === vote.revisionId)) return false;
    const original = getRevisionUpdates(actions, true).find((u) => u.revisionId === vote.revisionId)?.revision;
    if (original?.kind !== 'format' || original.target !== 'textRun') return false;
    return edits.some(({ revisionId, revision }) => {
        if (revisionId === vote.revisionId) return false;
        if (revision?.kind !== 'format' || revision.target !== 'textRun') return false;
        if (!revision.spans.some((s) => original.spans.some((p) => s.start < p.end && p.start < s.end))) return false;
        return revision.properties.some((p) => original.properties.some((q) =>
            sameProperty(p, q) && !Tools.diffValue(p.after, q.after)));
    });
}

// A Word run can carry the previous author's properties along with the
// new edit. Once decided, those properties no longer belong to the new vote.
function rebaseRun(
    revision: IDocumentFormatRevision,
    previous: IDocumentFormatRevision,
    decision: 'accept' | 'reject'
): IDocumentFormatRevision | null {
    if (!revision.spans.every((span) => previous.spans.some((p) => p.start <= span.start && span.end <= p.end))) {
        return revision;
    }
    const properties = revision.properties.flatMap((property) => {
        const prior = previous.properties.find((p) => sameProperty(p, property));
        if (!prior) return [property];
        if (Tools.diffValue(prior.after, property.after)) return [];
        if (decision === 'reject') return [property];
        return [{ ...property, before: prior.after }];
    });
    return properties.length ? { ...revision, properties } : null;
}

// Rebase only the revision metadata. The normal text transform has already
// positioned visible spans. Deleted text still uses its original coordinates.
export function rebaseFormatEdit(
    moved: IDocumentRevisionUpdate[],
    old: IDocumentRevisionUpdate[],
    formats: IDocumentRevisionUpdate[],
    actions: TextXAction[],
    edits: IDocumentRevisionUpdate[]
) {
    if (!formats.length || !edits.length || edits.some((u) => u.decision)) return;
    if (!actions.every((a) => a.t === TextXActionType.RETAIN)) return;
    const vote = formats.find((u) => u.decision);
    if (!vote && !edits.some((u) => u.captured?.length)) return;

    const changes = vote ? getRevisionUpdates(actions, true).filter((u) => u.revisionId === vote.revisionId) : formats;
    const outgoing = new Map(moved.map((u) => [u.revisionId, u]));

    function writeChange(edit: IDocumentRevisionUpdate, id: string, revision: IDocumentRevisionUpdate['revision']) {
        const update = outgoing.get(edit.revisionId);
        if (update) {
            update.revision = revision;
            return;
        }
        // The peer edit is already live. Include its changed metadata in
        // the outgoing format operation and preserve the decision inverse.
        const format = outgoing.get(id);
        if (!format) return;
        const added = { revisionId: edit.revisionId, revision };
        moved.push(added);
        outgoing.set(edit.revisionId, added);
        if (format.decision) {
            const inverse = { revisionId: edit.revisionId, revision: edit.revision };
            format.decisionDependencies = [...format.decisionDependencies ?? [], inverse];
            old.push(inverse);
        }
    }

    // A simultaneous reset to the former value becomes independently
    // reviewable only once acceptance has changed the baseline.
    function restoreResets(edit: IDocumentRevisionUpdate) {
        for (const { revisionId, revision } of edit.formatResets ?? []) {
            if (revision?.kind !== 'format' || !revision.spans.length) continue;
            moved.push({ revisionId, revision, createsSplit: true });
            old.push({ revisionId, revision: null });
        }
    }

    function rebaseTargets(id: string, format: IDocumentFormatRevision, decision: IDocumentRevisionUpdate['decision']) {
        const replaced = decision && edits.find((edit) => edit.revisionId === id);
        if (decision === 'accept' && replaced) restoreResets(replaced);
        for (const edit of edits) {
            if (!edit.revision || edit.revision.moveId || edit.revisionId === id) continue;
            const update = outgoing.get(edit.revisionId);
            const current = update ? update.revision : edit.revision;
            if (!current) continue;

            if ('at' in current && edit.captured?.length) {
                const next = decision
                    ? rebaseDecidedFragment(current, edit.captured, formats, actions)
                    : rebaseFragment(current, edit.captured, id, format);
                if (current !== next) writeChange(edit, id, next);
            } else if (replaced && current.kind === 'format' && current.target === 'textRun') {
                const next = rebaseRun(current, format, decision);
                if (current !== next) writeChange(edit, id, next);
            }
        }
    }

    for (const { revisionId, revision } of changes) {
        if (revision?.kind === 'format' && revision.target === 'textRun' && !revision.moveId) {
            rebaseTargets(revisionId, revision, vote?.decision);
        }
    }
}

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

import type {
    IDocumentBody,
    IDocumentDeleteRevision,
    IDocumentRevision,
    IDocumentRevisionSpan,
} from '../../../types/interfaces/i-document-data';
import type { IDocumentRevisionUpdate, TextXAction } from './action-types';
import { getDocumentTrackedChangeIds } from '../revision-text';
import { PRESERVE_INSERTED_PARAGRAPH_IDS } from './action-types';
import { RESTORE_INSERTED_PARAGRAPH_IDS } from './apply-utils/common';
import { getInteriorMoveDeletions, hasDirectMoveText, isPlainMoveText, pairMove } from './move-revision';
import { appendRevisionUpdates, captureDocumentRevisionAnchors, revisionPositionMap } from './revision-update';
import { TextX } from './text-x';
import { getBodySliceForTextXAction } from './utils';

export function getDocumentMoveRange(body: IDocumentBody, revision?: IDocumentRevision) {
    const range = revision?.moveRange;
    if (!range?.tableId) return range;
    const table = body.tables?.find((table) => table.tableId === range.tableId);
    if (!table) return range;
    // The SDK table ends before its trailing CR. Text typed after TABLE_END and before
    // that CR is a following paragraph in Word, outside the native move range.
    const end = table.endIndex + (body.dataStream[table.endIndex] === '\r' ? 1 : 0);
    return { ...range, end: Math.min(range.end, end) };
}

// A pending deletion still owns part of the moved text. Reuse the range
// relocation path so it can be reviewed at the restored position. Only infer
// a range for native text with one source anchor and a contiguous destination.
function getPendingMoveRange(body: IDocumentBody, endpoints: IDocumentRevision[], members: Set<string>) {
    const revisions = body.revisions!;
    if (!Object.values(revisions).some((item) => 'at' in item &&
        (item.sourceSpans?.some((span) => members.has(span.revisionId)) || hasDirectMoveText(item)))) {
        return;
    }
    const sources = endpoints.filter((item) => 'at' in item).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const anchor = sources[0]?.at.offset;
    if (anchor === undefined || sources.some((item) => item.at.offset !== anchor || item.source || item.sourceSpans?.length ||
        item.sourceFormats?.length || (item.kind === 'delete' && !isPlainMoveText(item.fragment)))) {
        return;
    }
    // Include edits inside a split text run but never take a gap between
    // separate runs or paragraphs as part of the move.
    const spans = endpoints.flatMap((item) => {
        if (!('spans' in item) || !item.spans.length) {
            return [];
        }
        return [{ start: item.spans[0].start, end: item.spans[item.spans.length - 1].end }];
    }).sort((a, b) => a.start - b.start);
    const start = spans[0]?.start;
    if (start === undefined || spans.some((span, i) => i > 0 && span.start !== spans[i - 1].end)) {
        return;
    }
    const end = spans[spans.length - 1].end;
    const ordered = getDocumentTrackedChangeIds(body).filter((id) => members.has(id));
    const interior = getInteriorMoveDeletions(body, [ordered]);
    const children = Array.from(interior.keys());
    for (const [id, item] of Object.entries(revisions)) {
        if (interior.has(id) || !('at' in item) || !item.sourceSpans?.some((span) => members.has(span.revisionId))) {
            continue;
        }
        const covered = item.sourceSpans.reduce((length, span) => length + span.end - span.start, 0);
        if (item.at.offset < start || item.at.offset > end || covered !== item.fragment.dataStream.length ||
            item.sourceSpans.some((span) => !members.has(span.revisionId))) {
            return;
        }
        children.push(id);
    }
    if (!children.length) {
        return;
    }
    return {
        source: { start: anchor, end: anchor, children: [] as string[] },
        target: { start, end, children },
        ...pendingParagraphs(body, ordered),
        order: sources[0].order ?? 0,
    };
}

function pendingParagraphs(body: IDocumentBody, ordered: string[]) {
    // A deleted paragraph mark lives inside the pending fragment until its
    // own decision. Return its identity there, not to the following live mark.
    const paragraphIds = new Map<string, string>();
    const paragraphs = [];
    for (const { source, target, to } of pairMove(body, ordered)) {
        const paragraph = source.fragment.paragraphs?.[0];
        if (source.kind !== 'deleteParagraphMark' || !paragraph) {
            continue;
        }
        if (target.spans.length) {
            paragraphs.push(paragraph);
        } else if (paragraph.paragraphId) {
            paragraphIds.set(to, paragraph.paragraphId);
        }
    }
    return { paragraphs, paragraphIds };
}

function restorePendingDeletion(record: IDocumentDeleteRevision, paragraphIds: Map<string, string>) {
    const owner = record.sourceSpans?.[0]?.revisionId;
    const paragraphId = owner && paragraphIds.get(owner);
    if (paragraphId && record.kind === 'deleteParagraphMark' && record.fragment.paragraphs?.length === 1) {
        const paragraph = { ...record.fragment.paragraphs[0], paragraphId };
        record.fragment = { ...record.fragment, paragraphs: [paragraph] };
    }
    delete record.sourceSpans;
}

function resolveMoveRanges(body: IDocumentBody, members: Set<string>, decision: 'accept' | 'reject') {
    const endpoints = Array.from(members, (id) => body.revisions![id]);
    const oldEndpoint = endpoints.find((r) => r.kind === 'delete' && r.moveRange);
    const pending = decision === 'reject' && !endpoints.some((item) => item.moveRange) ? getPendingMoveRange(body, endpoints, members) : undefined;
    const source = pending?.source ?? getDocumentMoveRange(body, oldEndpoint);
    const sourceOrder = oldEndpoint?.kind === 'delete' ? oldEndpoint.order ?? oldEndpoint.source?.order ?? 0 : pending?.order ?? 0;
    const target = pending?.target ?? getDocumentMoveRange(body, endpoints.find((r) => r.kind === 'insert' && r.moveRange));
    if (!source && !target) {
        return;
    }
    if (!source || !target || (source.start < target.end && target.start < source.end)) {
        throw new Error('Invalid paired move ranges.');
    }
    return { source, target, sourceOrder, pending };
}

/** Word retains the destination and its edits on either vote. Rejection relocates them to the source. */
export function buildScopedMoveDecision(body: IDocumentBody, ids: readonly string[], decision: 'accept' | 'reject'): TextXAction[] | undefined {
    const revisions = body.revisions!;
    const members = new Set(ids);
    const pair = resolveMoveRanges(body, members, decision);
    if (!pair) {
        return;
    }
    const { source, target, sourceOrder, pending } = pair;
    const reject = decision === 'reject';
    const targetFirst = target.end <= source.start;
    const ranges = reject ? (targetFirst ? [target, source] : [source, target]) : [source];
    const edit = new TextX();
    let position = 0;
    for (const range of ranges) {
        edit.retain(range.start - position);
        if (range === source && reject && target.start < target.end) {
            const fragment = getBodySliceForTextXAction(body, target.start, target.end, false);
            if (fragment.paragraphs?.length) {
                if (pending && pending.paragraphs.length === fragment.paragraphs.length) {
                    fragment.paragraphs.forEach((paragraph, i) => {
                        paragraph.paragraphId = pending.paragraphs[i].paragraphId;
                    });
                }
                Reflect.set(fragment, PRESERVE_INSERTED_PARAGRAPH_IDS, true);
                Reflect.set(fragment, RESTORE_INSERTED_PARAGRAPH_IDS, true);
            }
            edit.insert(fragment.dataStream.length, fragment);
        }
        edit.delete(range.end - range.start);
        position = range.end;
    }
    const actions = edit.serialize();
    const map = revisionPositionMap(actions);
    const updates: IDocumentRevisionUpdate[] = ids.map((revisionId) => ({ revisionId, revision: null, decision }));
    const restoredAt = source.start - (targetFirst ? target.end - target.start : 0);
    const targetShift = restoredAt - target.start;
    const targetChildren = new Set(target.children);
    for (const id of Object.keys(revisions).sort()) {
        if (members.has(id)) {
            continue;
        }
        const record = revisions[id];
        if ('at' in record) {
            const at = record.at.offset;
            if ((source.start < at && at < source.end) || source.children.includes(id)) {
                updates.push({ revisionId: id, revision: null });
            } else if (reject && at === source.start && !targetChildren.has(id) &&
                (record.order ?? record.source?.order ?? 0) < sourceOrder) {
                updates.push({ revisionId: id, revision: { ...record, at: { ...record.at, offset: restoredAt } } });
            } else if (reject && ((target.start < at && at < target.end) || targetChildren.has(id))) {
                const relocated = { ...record, at: { ...record.at, offset: at + targetShift } };
                if (pending && targetChildren.has(id)) {
                    restorePendingDeletion(relocated, pending.paragraphIds);
                }
                updates.push({ revisionId: id, revision: relocated });
            }
            continue;
        }
        const relocated: IDocumentRevisionSpan[] = [];
        if (reject) {
            for (const span of record.spans) {
                const left = Math.max(span.start, target.start);
                const right = Math.min(span.end, target.end);
                if (left < right) relocated.push({ start: left + targetShift, end: right + targetShift });
            }
        }
        const mapped = map(record);
        if (!('spans' in mapped)) continue;
        if (relocated.length) {
            const spans = [...mapped.spans, ...relocated].sort((a, b) => a.start - b.start);
            updates.push({ revisionId: id, revision: { ...mapped, spans } });
        } else if (record.spans.length && !mapped.spans.length && (source.children.includes(id) ||
            record.spans.every((s) => source.start <= s.start && s.end <= source.end))) {
            updates.push({ revisionId: id, revision: null });
        }
    }
    updates[0].decisionDependencies = updates.slice(1).map(({ revisionId }) => ({ revisionId, revision: revisions[revisionId] }));
    const invertible = TextX.makeInvertible(actions, { ...body, revisions: undefined });
    return captureDocumentRevisionAnchors(body, appendRevisionUpdates(invertible, updates));
}

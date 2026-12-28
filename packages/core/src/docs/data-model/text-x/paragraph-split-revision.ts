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
    IDocumentInsertRevision,
    IParagraph,
} from '../../../types/interfaces/i-document-data';
import type { IDocumentRevisionUpdate, TextXAction } from './action-types';
import { UpdateDocsAttributeType } from '../../../shared/command-enum';
import { PARAGRAPH_ID_PREFIX } from '../../paragraph-id';
import { PRESERVE_INSERTED_PARAGRAPH_IDS, TextXActionType } from './action-types';
import {
    getParagraphSplitByInsert,
    getRestoredParagraphId,
    hasParagraphContainerBoundary,
    RESTORE_INSERTED_PARAGRAPH_IDS,
} from './apply-utils/common';
import { getRevisionUpdates, revisionPositionMap } from './revision-update';
import { TextX } from './text-x';

interface ISplitOrigin {
    startIndex: number;
    paragraphId: string;
}

// The INSERT allocates one identity per new mark. For an interior split the
// first ID goes to the right remainder. At a boundary the new mark keeps it,
// but a later split may transfer another ID onto that mark before review.
export function getParagraphMarkIds(body: IDocumentBody, insert: IDocumentBody, source: number, offset: number) {
    const marks = insert.paragraphs;
    if (!body.paragraphs || !marks?.length) return;
    const mark = marks.find((p) => p.startIndex === offset);
    if (!mark) return;
    const identity: Pick<IDocumentInsertRevision, 'splitParagraphId' | 'createdParagraphId'> = {};
    // Preparing undo marks boundary inserts for preservation. Their allocated
    // ID stays on the mark and must still match the original suggestion.
    const preserved = Reflect.get(insert, PRESERVE_INSERTED_PARAGRAPH_IDS) ||
        Reflect.get(insert, RESTORE_INSERTED_PARAGRAPH_IDS);
    if (!preserved && !marks.some((p) => p.startIndex < offset)) {
        const original = getParagraphSplitByInsert(body.paragraphs, source, body.dataStream);
        if (original?.paragraphId) identity.splitParagraphId = original.paragraphId;
    }
    const id = mark.paragraphId;
    if (id?.startsWith(PARAGRAPH_ID_PREFIX) && id.length > PARAGRAPH_ID_PREFIX.length &&
        !body.paragraphs.some((p) => p.paragraphId === id)) {
        identity.createdParagraphId = id;
    }
    return identity;
}

// An untracked break has no revision to describe its origin. During a transform
// against a suggested break, carry the author's boundary/split choice explicitly.
// An absent flag on an unprepared insert still means infer it from the document.
export function preserveConcurrentBreaks(before: TextXAction[], after: TextXAction[], peers: IDocumentRevisionUpdate[]) {
    if (!peers.some(({ revision }) => revision?.kind === 'insertParagraphMark')) return;
    const boundaries = new Map<string, boolean>();
    for (const action of before) {
        if (action.t !== TextXActionType.INSERT) continue;
        const id = action.body.paragraphs?.[0]?.paragraphId;
        if (id) boundaries.set(id, !!Reflect.get(action.body, PRESERVE_INSERTED_PARAGRAPH_IDS));
    }
    if (!boundaries.size) return;
    for (const action of after) {
        if (action.t !== TextXActionType.INSERT) continue;
        const id = action.body.paragraphs?.[0]?.paragraphId;
        if (id && boundaries.has(id)) {
            action.body = { ...action.body };
            Reflect.set(action.body, PRESERVE_INSERTED_PARAGRAPH_IDS, boundaries.get(id));
        }
    }
}

export function isRecordedSplit(insert: IDocumentBody, changes: IDocumentRevisionUpdate[]) {
    const id = insert.paragraphs?.[0]?.paragraphId;
    return !!id && (Reflect.get(insert, PRESERVE_INSERTED_PARAGRAPH_IDS) === false ||
        changes.some(({ revision }) => revision?.kind === 'insertParagraphMark' &&
            revision.createdParagraphId === id && revision.splitParagraphId));
}

// The original and replacement separators can both hold the same source ID.
// Whichever is restored second must leave the first one's live identity intact.
export function restoreParagraphMarkId(
    body: IDocumentBody,
    deletion: IDocumentDeleteRevision,
    fragment: IDocumentBody
) {
    const mark = fragment.paragraphs?.[0];
    if (deletion.kind !== 'deleteParagraphMark' || !mark?.paragraphId || !body.paragraphs) return;
    if (!body.paragraphs.some((p) => p.paragraphId === mark.paragraphId && p.startIndex < deletion.at.offset)) return;
    mark.paragraphId = getRestoredParagraphId(mark.paragraphId, new Set(body.paragraphs.map((p) => p.paragraphId)));
}

// A concurrent break can turn an interior split into a boundary insert. Split
// the original paragraph (or its current remainder) in document order. Marks
// added at a boundary own their IDs and must not absorb the split.
export function getTrackedSplitTarget(
    body: IDocumentBody,
    insert: IDocumentBody,
    offset: number,
    changes: IDocumentRevisionUpdate[]
): IParagraph | undefined {
    const mark = insert.paragraphs?.[0];
    if (!body.paragraphs || !mark?.paragraphId) return;
    // Restoring the separator next to its replacement is a split even at
    // the paragraph end. Both marks would otherwise keep the source ID.
    const restoring = changes.some(({ revisionId, revision }) => {
        const pending = body.revisions?.[revisionId];
        return !revision && pending?.kind === 'deleteParagraphMark' &&
            pending.fragment.paragraphs?.[0]?.paragraphId === mark.paragraphId;
    });
    if (restoring) {
        const boundary = body.paragraphs.find((p) => p.startIndex === offset && p.paragraphId === mark.paragraphId);
        if (boundary) return boundary;
    }
    const split = changes.find(({ revision }) => revision?.kind === 'insertParagraphMark' &&
        revision.createdParagraphId === mark.paragraphId &&
        revision.spans[0]?.start === offset + mark.startIndex)?.revision;
    const original = split?.kind === 'insertParagraphMark' ? split.splitParagraphId : undefined;
    if (!original && Reflect.get(insert, PRESERVE_INSERTED_PARAGRAPH_IDS) !== false) return;
    return findSplitRemainder(body, body.paragraphs, offset, original);
}

function findSplitRemainder(body: IDocumentBody, paragraphs: IParagraph[], offset: number, original?: string) {
    let origins: Map<string, string | undefined> | undefined;
    let start = offset;
    let passedOriginal = false;
    for (const [index, paragraph] of paragraphs.entries()) {
        const id = paragraph.paragraphId;
        if (paragraph.startIndex < offset) {
            if (id === original) passedOriginal = true;
            continue;
        }
        if (!id || hasParagraphContainerBoundary(body.dataStream, start, paragraph.startIndex)) return;
        if (id === original) return paragraph;

        origins ??= getParagraphOrigins(body.revisions ?? {});
        if (origins.has(id)) {
            const source = origins.get(id);
            if (source) return !original || source === original ? paragraph : undefined;
        } else {
            // A direct split leaves the original ID on the left. A direct
            // boundary mark immediately before the original owns its own ID.
            if (!original || passedOriginal) return paragraph;
            const next = paragraphs[index + 1];
            if (next?.paragraphId !== original || next.startIndex !== paragraph.startIndex + 1) return;
        }
        start = paragraph.startIndex;
    }
}

function getParagraphOrigins(revisions: NonNullable<IDocumentBody['revisions']>) {
    const origins = new Map<string, string | undefined>();
    for (const peer of Object.values(revisions)) {
        if (peer.kind === 'insertParagraphMark' && peer.createdParagraphId) {
            origins.set(peer.createdParagraphId, peer.splitParagraphId);
        }
    }
    return origins;
}

function splitOrigin(body: IDocumentBody, id: string, split: IDocumentInsertRevision) {
    const start = split.spans[0]?.start;
    if (start !== undefined) {
        return body.paragraphs?.find((p) => p.startIndex === start);
    }
    for (const revision of Object.values(body.revisions!)) {
        if (revision.kind !== 'deleteParagraphMark') continue;
        if (!revision.sourceSpans?.some((span) => span.revisionId === id)) continue;
        const paragraphId = revision.fragment.paragraphs?.[0]?.paragraphId;
        if (!paragraphId) return;
        const owner = body.paragraphs?.find((p) => p.paragraphId === paragraphId);
        if (!owner) return { startIndex: revision.at.offset, paragraphId };

        // A peer replaced the hidden break. The live left paragraph still owns
        // its ID. Only a pending replacement has a new ID to pass to the right.
        const replacement = findReplacementSplit(body, paragraphId, owner.startIndex);
        return { startIndex: owner.startIndex, paragraphId: replacement?.createdParagraphId };
    }
}

function findReplacementSplit(body: IDocumentBody, source: string, offset: number) {
    return Object.values(body.revisions ?? {}).find((peer): peer is IDocumentInsertRevision =>
        peer.kind === 'insertParagraphMark' && peer.splitParagraphId === source && peer.spans[0]?.start === offset);
}

// Resolve only surviving endpoints. A single range can withdraw several
// successive splits, including an intermediate mark captured by a peer.
function getJoinTargets(body: IDocumentBody, changes: IDocumentRevisionUpdate[]) {
    const links = new Map<string, ISplitOrigin>();
    const removed = new Set<string>();
    const replacements = new Map<string, string>();
    for (const { revisionId, revision } of changes) {
        if (revision) {
            // A replacement split keeps the source ID on its left. Its newly
            // allocated right ID must pass through the withdrawn separator.
            if (revision.kind === 'insertParagraphMark' && revision.splitParagraphId &&
                revision.createdParagraphId && !body.revisions?.[revisionId]) {
                replacements.set(revision.splitParagraphId, revision.createdParagraphId);
            }
            continue;
        }
        const split = body.revisions?.[revisionId];
        if (split?.kind !== 'insertParagraphMark' || !split.splitParagraphId) continue;
        if (!split.createdParagraphId) continue;
        const origin = splitOrigin(body, revisionId, split);
        if (!origin?.paragraphId || origin.paragraphId === split.createdParagraphId) continue;
        removed.add(origin.paragraphId);
        links.set(split.createdParagraphId, { startIndex: origin.startIndex, paragraphId: origin.paragraphId });
    }
    const targets = new Map<string, ISplitOrigin>();
    for (const [id, origin] of links) {
        if (removed.has(id)) continue;
        let current = origin;
        for (let step = 0; step < links.size; step++) {
            const left = links.get(current.paragraphId);
            if (!left) {
                const replacement = replacements.get(current.paragraphId);
                targets.set(id, replacement ? { ...current, paragraphId: replacement } : current);
                break;
            }
            current = left;
        }
    }
    return targets;
}

function restoreId(body: IDocumentBody, targets: Map<string, ISplitOrigin>, paragraph: IParagraph, offset: number) {
    const left = paragraph.paragraphId && targets.get(paragraph.paragraphId);
    if (!left) return;
    const start = Math.min(left.startIndex, offset);
    const end = Math.max(left.startIndex, offset);
    if (hasParagraphContainerBoundary(body.dataStream, start, end)) return;
    return { ...paragraph, paragraphId: left.paragraphId };
}

function rejoinHiddenMarks(
    body: IDocumentBody,
    edits: TextXAction[],
    changes: IDocumentRevisionUpdate[],
    targets: Map<string, ISplitOrigin>
) {
    const move = revisionPositionMap(edits);
    function restore(revision: IDocumentDeleteRevision, offset: number) {
        const paragraph = revision.fragment.paragraphs?.[0];
        const restored = paragraph && restoreId(body, targets, paragraph, offset);
        if (restored) return { ...revision, fragment: { ...revision.fragment, paragraphs: [restored] } };
    }

    // A withdrawal can capture another author's mark in the same deletion.
    const pending = new Set<string>();
    for (const change of changes) {
        pending.add(change.revisionId);
        const target = change.revision;
        if (target?.kind !== 'deleteParagraphMark') continue;
        const old = body.revisions?.[change.revisionId];
        const offset = old?.kind === 'deleteParagraphMark' ? old.at.offset : change.captured?.[0]?.start;
        if (offset !== undefined) change.revision = restore(target, offset) ?? target;
    }
    for (const [revisionId, revision] of Object.entries(body.revisions!)) {
        if (revision.kind !== 'deleteParagraphMark' || pending.has(revisionId)) continue;
        const restored = restore(revision, revision.at.offset);
        if (restored) changes.push({ revisionId, revision: move(restored) });
    }
}

/** Transfer the current left ID to its recorded remainder, even across subsequent splits. */
export function rejoinParagraphSplits(body: IDocumentBody, edits: TextXAction[], changes: IDocumentRevisionUpdate[]) {
    const targets = getJoinTargets(body, changes);
    if (!targets.size) return edits;
    rejoinHiddenMarks(body, edits, changes, targets);
    return applyJoinTargets(body, edits, targets);
}

function applyJoinTargets(body: IDocumentBody, edits: TextXAction[], targets: Map<string, ISplitOrigin>) {
    const attributes = new TextX();
    const restoredIds = new Set<string>();
    let cursor = 0;
    for (const paragraph of body.paragraphs ?? []) {
        const restored = restoreId(body, targets, paragraph, paragraph.startIndex);
        if (!restored) continue;
        const patch: IDocumentBody = { dataStream: '', paragraphs: [{ ...restored, startIndex: 0 }] };
        restoredIds.add(restored.paragraphId);
        attributes.retain(paragraph.startIndex - cursor).retain(1, patch, UpdateDocsAttributeType.REPLACE);
        cursor = paragraph.startIndex + 1;
    }
    if (!cursor) return edits;
    // Compose slices retain bodies to the surviving ranges. Mark the resulting
    // paragraph patches only after that slicing has resolved their offsets.
    const actions = TextX.compose(attributes.serialize(), edits);
    for (const action of actions) {
        if (action.t !== TextXActionType.RETAIN || !action.body) continue;
        const id = action.body.paragraphs?.[0]?.paragraphId;
        if (id && restoredIds.has(id)) Reflect.set(action.body, RESTORE_INSERTED_PARAGRAPH_IDS, true);
    }
    return actions;
}

// Undoing a rejection hides the first split again. If a replacement split
// still owns the same source, its temporary remainder must inherit the left ID.
// The restored mark survives repeated redo/undo even when the decision flag does not.
function getReplacementJoinTargets(body: IDocumentBody, actions: TextXAction[], changes: IDocumentRevisionUpdate[]) {
    const targets = new Map<string, ISplitOrigin>();
    for (const action of actions) {
        if (action.t !== TextXActionType.DELETE || !action.body) continue;
        if (!Reflect.get(action.body, RESTORE_INSERTED_PARAGRAPH_IDS)) continue;
        const source = action.body.paragraphs?.[0]?.paragraphId;
        if (!source) continue;
        const held = changes.some(({ revision }) => revision?.kind === 'deleteParagraphMark' &&
            revision.fragment.paragraphs?.[0]?.paragraphId === source);
        if (!held) continue;
        const paragraphs = body.paragraphs ?? [];
        const index = paragraphs.findIndex((p) => p.paragraphId === source);
        const next = index < 0 ? undefined : paragraphs[index + 1];
        if (!next?.paragraphId) continue;
        if (findReplacementSplit(body, source, next.startIndex)) {
            targets.set(next.paragraphId, { startIndex: paragraphs[index].startIndex, paragraphId: source });
        }
    }
    return targets;
}

/**
 * Undo of an inserted mark joins its two paragraphs just like withdrawing it.
 * Redo must split the left paragraph again, not restore a deleted mark verbatim.
 */
export function replayParagraphSplits(body: IDocumentBody, actions: TextXAction[]): TextXAction[] {
    const previous = getRevisionUpdates(actions, true);
    if (!previous.length) return actions;

    const changes = getRevisionUpdates(actions);
    const undone = changes.filter(({ revisionId, revision, decision }) =>
        !revision && !decision && body.revisions?.[revisionId]?.kind === 'insertParagraphMark');
    if (actions.some((action) => action.t === TextXActionType.DELETE)) {
        if (undone.length) return rejoinParagraphSplits(body, actions, undone);
        const targets = getReplacementJoinTargets(body, actions, changes);
        if (targets.size) return applyJoinTargets(body, actions, targets);
    }

    // A remainder may also be the source of the next split. Only transfer
    // its ID when replaying the mark that actually created it.
    const created = new Map<number, string>();
    for (const { revision } of changes) {
        if (revision?.kind === 'insertParagraphMark' && revision.splitParagraphId && revision.createdParagraphId) {
            for (const span of revision.spans) created.set(span.start, revision.createdParagraphId);
        }
    }
    if (!created.size) return actions;
    let offset = 0;
    return actions.map((action) => {
        const start = offset;
        if (action.t !== TextXActionType.DELETE) offset += action.len;
        if (action.t !== TextXActionType.INSERT || !Reflect.get(action.body, RESTORE_INSERTED_PARAGRAPH_IDS)) return action;
        const mark = action.body.paragraphs?.[0];
        if (!mark?.paragraphId || created.get(start + mark.startIndex) !== mark.paragraphId) return action;
        const insert = { ...action.body };
        Reflect.deleteProperty(insert, RESTORE_INSERTED_PARAGRAPH_IDS);
        Reflect.deleteProperty(insert, PRESERVE_INSERTED_PARAGRAPH_IDS);
        return { ...action, body: insert };
    });
}

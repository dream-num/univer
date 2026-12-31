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

import type { IDocumentDeleteRevision, IDocumentRevisionSpan } from '../../../types/interfaces/i-document-data';
import type { IDocumentRevisionUpdate, TextXAction } from './action-types';
import { Tools } from '../../../shared/tools';
import { TextXActionType } from './action-types';
import { textXApply } from './apply';
import {
    appendRevisionUpdates,
    getRevisionUpdates,
    revisionPositionMap,
    withoutRevisionUpdates,
} from './revision-update';
import { getBodySliceForTextXAction } from './utils';

type ICaptured = NonNullable<IDocumentRevisionUpdate['captured']>[number];
type IDeletionPiece = IDocumentRevisionUpdate & { revision: IDocumentDeleteRevision; splitSource: { revisionId: string; start: number } };

function isPiece(item: IDocumentRevisionUpdate): item is IDeletionPiece {
    return item.revision?.kind === 'delete' && !!item.splitSource;
}

export class DocumentRevisionConflictError extends Error {}

function capturedSources(changes: IDocumentRevisionUpdate[], captured: ICaptured[]) {
    const spans: NonNullable<IDocumentDeleteRevision['sourceSpans']> = [];
    for (const { revision, revisionId } of changes) {
        if (revision?.kind !== 'insert' || revision.moveId) continue;
        for (const span of revision.spans) {
            for (const range of captured) {
                const start = Math.max(span.start, range.start);
                const end = Math.min(span.end, range.end);
                if (start >= end) continue;
                const offset = range.fragmentStart - range.start;
                spans.push({ revisionId, start: start + offset, end: end + offset });
            }
        }
    }
    return spans;
}

/**
 * Replaying an insertion decision changes ownership without changing the text.
 * Map the original spans into the text a later edit has since deleted.
 */
export function rebaseDeletionSources(
    actions: TextXAction[],
    peers: IDocumentRevisionUpdate[],
    moved: IDocumentRevisionUpdate[],
    previous: IDocumentRevisionUpdate[]
): void {
    if (!previous.length || !peers.some((u) => u.captured?.length) || !actions.every((a) => a.t === TextXActionType.RETAIN)) {
        return;
    }

    const pending = new Set(moved.map((entry) => entry.revisionId));
    const old = new Map(previous.map((entry) => [entry.revisionId, entry.revision]));
    const changes = getRevisionUpdates(actions).filter((u) => !u.decision && pending.has(u.revisionId));
    const restored = changes.filter((u) => old.get(u.revisionId) === null && u.revision?.kind === 'insert');
    const removed = new Set(changes.filter((u) => !u.revision && old.get(u.revisionId)?.kind === 'insert').map((u) => u.revisionId));
    if (!restored.length && !removed.size) return;

    for (const { revisionId, revision, captured } of peers) {
        if (!captured?.length || !revision || !('at' in revision) || revision.moveId || pending.has(revisionId)) continue;
        const sources = revision.sourceSpans ?? [];
        const spans = sources.filter((span) => !removed.has(span.revisionId));
        const added = capturedSources(restored, captured);
        if (!added.length && sources.length === spans.length) continue;
        const next = { ...revision };
        spans.push(...added);
        if (spans.length) next.sourceSpans = spans.sort((a, b) => a.start - b.start);
        else delete next.sourceSpans;
        moved.push({ revisionId, revision: next });
        previous.push({ revisionId, revision });
    }
}

export function sliceDeletion(deletion: IDocumentDeleteRevision, from: number, to: number): IDocumentDeleteRevision {
    const part = { ...deletion, fragment: getBodySliceForTextXAction(deletion.fragment, from, to, false) };
    for (const key of ['sourceSpans', 'sourceFormats', 'movePrefixes'] as const) {
        const pieces = deletion[key]?.filter((s) => s.start < to && from < s.end).map((s) => ({
            ...s,
            start: Math.max(from, s.start) - from,
            end: Math.min(to, s.end) - from,
        }));
        if (pieces?.length) part[key] = pieces;
        else delete part[key];
    }
    return part;
}

/** Two insertions can reach the same live caret from different offsets in a deleted word. */
export function competingDeletionSplits(own: IDocumentRevisionUpdate[], peers: IDocumentRevisionUpdate[]) {
    const pieces = (updates: IDocumentRevisionUpdate[]) => updates.filter((u) => u.splitSource && !u.captured && u.revision?.kind === 'delete');
    const left = pieces(own);
    const right = pieces(peers);
    if (left.length !== 2 || right.length !== 2 || left[0].revisionId !== right[0].revisionId ||
        left[1].splitSource!.revisionId !== right[1].splitSource!.revisionId) {
        return;
    }
    return { left, right, order: left[1].splitSource!.start - right[1].splitSource!.start };
}

export function mergeDeletionSplits(pair: NonNullable<ReturnType<typeof competingDeletionSplits>>, after: TextXAction[], peerAfterOwn: TextXAction[]) {
    const merged = new Map<number, IDocumentRevisionUpdate>();
    for (const [entries, map] of [[pair.left, revisionPositionMap(peerAfterOwn)], [pair.right, revisionPositionMap(after)]] as const) {
        for (const entry of entries) {
            const start = entry.splitSource!.start;
            const revision = map(entry.revision!) as IDocumentDeleteRevision;
            const previous = merged.get(start)?.revision as IDocumentDeleteRevision | undefined;
            if (!previous || revision.at.offset > previous.at.offset) merged.set(start, { ...entry, revision });
        }
    }
    const offsets = [...merged.keys()].sort((a, b) => a - b);
    return offsets.flatMap((start, i) => {
        const entry = merged.get(start)!;
        const revision = entry.revision as IDocumentDeleteRevision;
        const length = offsets[i + 1] - start;
        const result = { ...entry, revision: length < revision.fragment.dataStream.length ? sliceDeletion(revision, 0, length) : revision };
        const previous = pair.right.find((peer) => peer.revisionId === result.revisionId);
        if (previous?.revision) {
            if (Tools.diffValue(revisionPositionMap(after)(previous.revision), result.revision)) return [];
            delete result.createsSplit;
        }
        return [result];
    });
}

// Each gap in these source-ordered pieces is live input from a different reviewer.
function movePieces(pieces: IDeletionPiece[], changes: TextXAction[]): IDeletionPiece[] {
    const map = revisionPositionMap(changes);
    return pieces.map((part) => ({ ...part, revision: map(part.revision) as IDocumentDeleteRevision }));
}

function closeGap(pieces: IDeletionPiece[], text: TextXAction[]): IDeletionPiece[] {
    const result: IDeletionPiece[] = [];
    for (const part of movePieces(pieces, text)) {
        const last = result[result.length - 1];
        if (!last || last.revision.at.offset !== part.revision.at.offset) {
            result.push(part);
            continue;
        }
        const len = last.revision.fragment.dataStream.length;
        const tail = part.revision.fragment;
        last.revision = { ...last.revision, fragment: textXApply(Tools.deepClone(last.revision.fragment), [
            { t: TextXActionType.RETAIN, len },
            { t: TextXActionType.INSERT, len: tail.dataStream.length, body: tail },
        ]) };
        for (const key of ['sourceSpans', 'sourceFormats', 'movePrefixes'] as const) {
            const spans = part.revision[key];
            if (spans) last.revision[key] = [...last.revision[key] ?? [], ...spans.map((s) => ({ ...s, start: s.start + len, end: s.end + len }))];
        }
    }
    return result;
}

function pieceChanges(before: IDeletionPiece[], after: IDeletionPiece[], edit: TextXAction[]) {
    const previous = new Map(movePieces(before, edit).map((entry, i) => [entry.revisionId, { entry, old: before[i] }]));
    const updates: IDocumentRevisionUpdate[] = [];
    const oldUpdates: IDocumentRevisionUpdate[] = [];
    for (const { revisionId, revision, splitSource } of after) {
        const existing = previous.get(revisionId);
        if (existing && Tools.diffValue(existing.entry.revision, revision)) continue;
        updates.push({ revisionId, revision, splitSource, ...(!existing && { createsSplit: true as const }) });
        oldUpdates.push({ revisionId, revision: existing?.old.revision ?? null });
    }
    return { updates, oldUpdates };
}

function restorePieces(parts: IDeletionPiece[]) {
    const text: TextXAction[] = [];
    let cursor = 0;
    const captured = parts.map(({ revisionId, revision, splitSource }) => {
        const at = revision.at.offset;
        if (at > cursor) text.push({ t: TextXActionType.RETAIN, len: at - cursor });
        const len = revision.fragment.dataStream.length;
        text.push({ t: TextXActionType.INSERT, len, body: revision.fragment });
        cursor = at;
        const start = at + splitSource.start;
        return { revisionId, revision, splitSource, ...(splitSource.start > 0 && { createsSplit: true as const }), captured: [{ start, end: start + len, fragmentStart: 0 }] };
    });
    return { text, captured };
}

/**
 * The inverse restores the pieces in source order. Older history entries also need the
 * other author's operation in the coordinates before the edit being undone.
 */
export function splitDeletionHistory(projected: TextXAction[], undo: TextXAction[]) {
    const updates = getRevisionUpdates(projected);
    const parts = updates.filter(isPiece);
    const old = getRevisionUpdates(undo, true);
    const next = getRevisionUpdates(undo);
    if (!parts.length || !old.length || next.some((u) => u.decision || u.fragmentEdit)) return;
    const prior = old.filter(isPiece);
    const root = parts[0].splitSource.revisionId;
    if (parts.some((p) => p.splitSource.revisionId !== root) || prior.some((p) => p.splitSource.revisionId !== root)) return;
    const plain = withoutRevisionUpdates(projected).filter((a) => a.len);
    const current = new Map(movePieces(prior, plain).map((p) => [p.revisionId, p]));
    for (const part of parts) current.set(part.revisionId, part);
    const pieces = [...current.values()].sort((a, b) => a.splitSource.start - b.splitSource.start);
    if (pieces[0].splitSource.start || pieces.some((p, i) => i &&
        pieces[i - 1].splitSource.start + pieces[i - 1].revision.fragment.dataStream.length !== p.splitSource.start)) {
        return;
    }
    const peer = updates.find((entry) => entry.revision?.kind === 'insert');
    const peerInsert = plain.find((a) => a.t === TextXActionType.INSERT);
    const peerRevision = peer?.revision;
    const retained = (len: number): TextXAction[] => len ? [{ t: TextXActionType.RETAIN, len }] : [];
    const restoresDeletion = old.every((u) => u.revision?.kind === 'delete' && (u.revisionId === root || u.splitSource?.revisionId === root));
    if (restoresDeletion && next.length === old.length && next.every((u, i) => u.revision === null && u.revisionId === old[i].revisionId) &&
        peer && peerRevision?.kind === 'insert' && peerRevision.spans.length === 1 && peerInsert) {
        const pos = peerRevision.spans[0].start;
        const at = pos + pieces.reduce((n, p) => n + (p.revision.at.offset <= pos ? p.revision.fragment.dataStream.length : 0), 0);
        const before = appendRevisionUpdates([...retained(at), peerInsert], [
            { ...peer, revision: { ...peerRevision, spans: [{ start: at, end: at + peerInsert.len }] } },
        ]);
        const { text, captured } = restorePieces(pieces);
        return { before, inverse: appendRevisionUpdates(text, captured.map(({ revisionId }) => ({ revisionId, revision: null })), captured) };
    }
    const input = old.find((entry) => entry.revision?.kind === 'insert');
    const removed = next.find((entry) => entry.revisionId === input?.revisionId && entry.revision === null);
    const actions = withoutRevisionUpdates(undo).filter((a) => a.len);
    const active = actions[actions.length - 1];
    if (!input || input.revision?.kind !== 'insert' || input.revision.moveId || old.length !== prior.length + 1 ||
        !removed || active?.t !== TextXActionType.DELETE || !active.body) {
        return;
    }
    const moved = revisionPositionMap(plain)(input.revision);
    if (moved.kind !== 'insert' || moved.spans.length !== 1 || moved.spans[0].end - moved.spans[0].start !== active.len) return;
    const at = moved.spans[0].start;
    if (!pieces.some((p, i) => i && pieces[i - 1].revision.at.offset <= at && at + active.len <= p.revision.at.offset)) return;
    const deletion = [...retained(at), active];
    const rest = closeGap(pieces, deletion);
    const inserting = [...retained(at), { t: TextXActionType.INSERT as const, len: active.len, body: active.body }];
    const changes = pieceChanges(rest, pieces, inserting);
    const inverse = appendRevisionUpdates(deletion, [removed, ...changes.oldUpdates], [{ ...input, revision: moved }, ...changes.updates]);
    if (peer && peerRevision?.kind === 'insert' && peerInsert) {
        const surviving = revisionPositionMap(deletion)(peerRevision);
        if (surviving.kind !== 'insert' || surviving.spans.length !== 1) return;
        const pos = surviving.spans[0].start;
        const withoutPeer = closeGap(rest, [...retained(pos), { t: TextXActionType.DELETE, len: peerInsert.len }]);
        const text = [...retained(pos), peerInsert];
        return { before: appendRevisionUpdates(text, [{ ...peer, revision: surviving }, ...pieceChanges(withoutPeer, rest, text).updates]), inverse };
    }
    if (parts.every((p) => p.captured) && !peerInsert) {
        const { text, captured } = restorePieces(rest);
        const deletes = text.map((a): TextXAction => a.t === TextXActionType.INSERT ? { t: TextXActionType.DELETE, len: a.len } : a);
        const withoutInput = rest.length === 1 ? captured.map(({ splitSource: _split, ...part }) => part) : captured;
        return { before: appendRevisionUpdates(deletes, withoutInput), inverse };
    }
}

/** A peer's inserted text separates the deleted fragment into individually anchored Word deletions. */
export function splitDeletionAtInput(update: IDocumentRevisionUpdate, input: TextXAction[], inputUpdates: IDocumentRevisionUpdate[], deletionAfterInput: TextXAction[]): IDocumentRevisionUpdate[] | undefined {
    const deletion = update.revision;
    if (deletion?.kind !== 'delete' || deletion.moveId || update.captured?.length !== 1) return;
    const [capture] = update.captured;
    if (capture.fragmentStart || capture.end - capture.start !== deletion.fragment.dataStream.length) return;
    let cursor = 0;
    let inserted = 0;
    let atExistingCut = false;
    const cuts = [capture.start];
    for (const action of input) {
        if (action.t === TextXActionType.DELETE) return;
        if (action.t === TextXActionType.RETAIN) cursor += action.len;
        if (action.t !== TextXActionType.INSERT || !action.len) continue;
        const atCut = cursor === capture.start && (update.splitSource?.start ?? 0) > 0;
        if (atCut || (capture.start < cursor && cursor < capture.end)) {
            // Only a suggestion can carry the corresponding deletion updates through author validation.
            const start = cursor + inserted;
            if (!inputUpdates.some(({ revision }) => revision?.kind === 'insert' && !revision.moveId &&
                revision.spans.some((span) => span.start <= start && start + action.len <= span.end))) {
                return;
            }
            if (atCut) atExistingCut = true;
            if (cuts[cuts.length - 1] < cursor) cuts.push(cursor);
        }
        inserted += action.len;
    }
    if ((cuts.length === 1 && !atExistingCut) || Object.entries(deletion.fragment).some(([key, value]) =>
        key !== 'dataStream' && key !== 'textRuns' && value != null && !(Array.isArray(value) && !value.length))) {
        return;
    }
    cuts.push(capture.end);
    const throughInput = revisionPositionMap(input);
    const throughDeletion = revisionPositionMap(deletionAfterInput);
    const root = update.splitSource ?? { revisionId: update.revisionId, start: 0 };
    return cuts.slice(0, -1).map((start, index) => {
        const end = cuts[index + 1];
        const from = start - capture.start;
        const to = end - capture.start;
        const mapped = throughInput({ kind: 'insert', author: deletion.author, spans: [{ start, end }] });
        if (!('spans' in mapped) || mapped.spans.length !== 1) throw new DocumentRevisionConflictError('The deleted text changed concurrently.');
        const span = mapped.spans[0];
        const part = sliceDeletion(deletion, from, to);
        part.order = (deletion.order ?? capture.start) + from;
        part.at = { ...deletion.at, offset: span.start };
        if (index) delete part.source;
        const offset = root.start + from;
        return { ...update, revisionId: index ? `${root.revisionId}~part~${offset}` : update.revisionId, revision: throughDeletion(part), captured: [{ ...span, fragmentStart: 0 }], splitSource: { revisionId: root.revisionId, start: offset }, ...(index && { createsSplit: true as const }) };
    });
}

interface IEditRun {
    start: number;
    end: number;
    result: number;
    deleted: boolean;
}

function editRuns(actions: TextXAction[], captured: ICaptured[]): IEditRun[] {
    const runs: IEditRun[] = [];
    let start = 0;
    let result = 0;
    for (const action of actions) {
        if (action.t === TextXActionType.INSERT) {
            if (action.len && captured[0].start < start && start < captured[captured.length - 1].end) {
                throw new DocumentRevisionConflictError('The deletion contains concurrent inserted text. Refresh before submitting it.');
            }
            result += action.len;
        } else if (action.len) {
            const deleted = action.t === TextXActionType.DELETE;
            runs.push({ start, end: start + action.len, result, deleted });
            start += action.len;
            if (!deleted) result += action.len;
        }
    }
    runs.push({ start, end: Number.POSITIVE_INFINITY, result, deleted: false });
    return runs;
}

function applyCuts(revision: IDocumentDeleteRevision, cuts: IDocumentRevisionSpan[]): IDocumentDeleteRevision | null {
    const actions: TextXAction[] = [];
    let cursor = 0;
    for (const cut of cuts) {
        if (cursor < cut.start) actions.push({ t: TextXActionType.RETAIN, len: cut.start - cursor });
        actions.push({ t: TextXActionType.DELETE, len: cut.end - cut.start });
        cursor = cut.end;
    }
    const fragment = textXApply(Tools.deepClone(revision.fragment), actions);
    if (!fragment.dataStream.length) return null;
    const updated = { ...revision, fragment };
    for (const key of ['sourceSpans', 'sourceFormats', 'movePrefixes'] as const) {
        if (!revision[key]) continue;
        const map = revisionPositionMap(actions);
        const spans = revision[key].flatMap((span) => {
            const moved = map({ kind: 'insert', author: revision.author, spans: [span] });
            return 'spans' in moved ? moved.spans.map((part) => ({ ...part, revisionId: span.revisionId })) : [];
        });
        if (spans.length) updated[key] = spans;
        else delete updated[key];
    }
    return updated;
}

/**
 * Transform the actual captured character ranges, including gaps left by an author's
 * own withdrawn text. A common-source character may have at most one pending tombstone.
 */
export function rebaseCapturedDeletion(update: IDocumentRevisionUpdate, actions: TextXAction[], first: boolean): { update: IDocumentRevisionUpdate; clipped: boolean } {
    const revision = update.revision;
    if (!revision || !('at' in revision) || !update.captured?.length) return { update, clipped: false };
    const runs = editRuns(actions, update.captured);
    const cuts: IDocumentRevisionSpan[] = [];
    const moved: ICaptured[] = [];
    let removed = 0;
    let firstSource: number | undefined;
    let runIndex = 0;
    for (const source of update.captured) {
        while (runs[runIndex].end <= source.start) runIndex++;
        for (let index = runIndex; index < runs.length && runs[index].start < source.end; index++) {
            const run = runs[index];
            const start = Math.max(source.start, run.start);
            const end = Math.min(source.end, run.end);
            if (start >= end) continue;
            const fragmentStart = source.fragmentStart + start - source.start;
            if (run.deleted) {
                if (!first) {
                    const last = cuts[cuts.length - 1];
                    if (last?.end === fragmentStart) last.end += end - start;
                    else cuts.push({ start: fragmentStart, end: fragmentStart + end - start });
                    removed += end - start;
                }
            } else {
                const resultStart = run.result + start - run.start;
                // Captured positions move with each peer edit. Keep the surviving text in the
                // original deletion's order when several tombstones collapse onto one caret.
                firstSource ??= (revision.order ?? revision.source?.order ?? update.captured[0].start) + fragmentStart;
                moved.push({ start: resultStart, end: resultStart + end - start, fragmentStart: fragmentStart - removed });
            }
        }
    }
    if (cuts.some((cut) => cut.start > 0 && cut.end < revision.fragment.dataStream.length)) {
        throw new DocumentRevisionConflictError('Overlapping deletions split this revision. Refresh before submitting it.');
    }
    const next = cuts.length ? applyCuts(revision, cuts) : revision;
    if (next && cuts.length && firstSource !== undefined) next.order = firstSource;
    return { update: { ...update, captured: moved, revision: next }, clipped: cuts.length > 0 };
}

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
import { UpdateDocsAttributeType } from '../../../shared/command-enum';
import { getDocumentTrackedChangeIds, keepMoveTerminator } from '../revision-text';
import { PRESERVE_INSERTED_PARAGRAPH_IDS } from './action-types';
import { RESTORE_INSERTED_PARAGRAPH_IDS } from './apply-utils/common';
import { getPendingMoveEdits, isPlainMoveText, pairMove } from './move-revision';
import { sliceDeletion } from './rebase-deletion';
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

function getPendingMoveSource(body: IDocumentBody, endpoints: IDocumentRevision[], ordered: string[]) {
    const sources = endpoints.filter((item) => 'at' in item).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const anchor = sources[0]?.at.offset;
    if (anchor === undefined || sources.some((item) => item.at.offset !== anchor || item.sourceSpans?.length ||
        item.sourceFormats?.length || (item.kind === 'delete' && !isPlainMoveText(item.fragment)))) {
        return;
    }
    // Word provenance alone does not exclude a complete pair. An unmatched
    // imported group still needs its own fragment restoration rules.
    if (sources.some((item) => item.source) && !pairMove(body, ordered).length) {
        return;
    }
    return { anchor, order: sources[0].order ?? 0 };
}

// A pending deletion still owns part of the moved text. Reuse the range
// relocation path so it can be reviewed at the restored position. Only infer
// a range for plain text with one source anchor and ordered destination runs.
function getPendingMoveRange(body: IDocumentBody, endpoints: IDocumentRevision[], members: Set<string>) {
    const revisions = body.revisions!;
    const ordered = getDocumentTrackedChangeIds(body).filter((id) => members.has(id));
    const source = getPendingMoveSource(body, endpoints, ordered);
    if (!source) {
        return;
    }
    const { anchor, order } = source;
    const { interior, extended } = getPendingMoveEdits(body, [ordered]);
    const parts = getMoveParts(body, ordered, extended);
    if (!parts?.length) {
        return;
    }
    const start = parts[0].start;
    const end = parts[parts.length - 1].end;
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
    const keepLastMark = keepMoveTerminator(body, parts);
    if (!children.length && !extended.size && !keepLastMark) {
        return;
    }
    return {
        source: { start: anchor, end: anchor, children: [] as string[] },
        target: { start, end, children },
        interior,
        parts: joinMoveParts(parts, keepLastMark),
        keepLastMark,
        ...pendingParagraphs(body, ordered),
        order,
    };
}

// Include edits inside a split text run, but never take a gap between
// separate runs or paragraphs as part of the move.
function getMoveParts(body: IDocumentBody, ids: string[], extended: Map<string, IDocumentRevisionSpan>) {
    const parts: IDocumentRevisionSpan[] = [];
    for (const id of ids) {
        const item = body.revisions![id];
        if (!('spans' in item)) {
            continue;
        }
        const span = extended.get(id);
        if (span) {
            parts.push({ start: span.start, end: span.end });
        } else if (item.spans.length) {
            parts.push({ start: item.spans[0].start, end: item.spans[item.spans.length - 1].end });
        }
    }
    parts.sort((a, b) => a.start - b.start);
    if (parts.some((span, i) => i > 0 && span.start < parts[i - 1].end)) {
        return;
    }
    return parts;
}

// Slice contiguous text once even when a move spans many paragraphs.
// Keep the shared final mark separate so the destination can retain it.
function joinMoveParts(parts: IDocumentRevisionSpan[], keepLastMark: boolean) {
    const joined: IDocumentRevisionSpan[] = [];
    for (const part of parts) {
        const previous = joined[joined.length - 1];
        if (previous?.end === part.start && !(keepLastMark && part === parts[parts.length - 1])) {
            previous.end = part.end;
        } else {
            joined.push({ ...part });
        }
    }
    return joined;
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

function releaseMoveSources(record: IDocumentDeleteRevision, members: Set<string>) {
    if (record.movePrefixes) {
        record.movePrefixes = record.movePrefixes.filter((part) => !members.has(part.revisionId));
        if (!record.movePrefixes.length) delete record.movePrefixes;
    }
    const peers = record.sourceSpans?.filter((span) => !members.has(span.revisionId));
    if (peers?.length) {
        record.sourceSpans = peers;
    } else {
        delete record.sourceSpans;
    }
}

function restorePendingDeletion(
    record: IDocumentDeleteRevision,
    paragraphIds: Map<string, string>,
    members: Set<string>
) {
    const owner = record.sourceSpans?.[0]?.revisionId;
    const paragraphId = owner && paragraphIds.get(owner);
    if (paragraphId && record.kind === 'deleteParagraphMark' && record.fragment.paragraphs?.length === 1) {
        const paragraph = { ...record.fragment.paragraphs[0], paragraphId };
        record.fragment = { ...record.fragment, paragraphs: [paragraph] };
    }
    releaseMoveSources(record, members);
}

// Word splits one deletion when rejecting a move separates its text. Keep
// the original identity on the first fragment, just like an OT deletion split.
function splitMoveDeletion(
    id: string,
    record: IDocumentDeleteRevision,
    part: IDocumentRevisionSpan,
    source: number,
    destination: number,
    members: Set<string>
): IDocumentRevisionUpdate[] {
    const length = record.fragment.dataStream.length;
    const cuts = [0, part.start, part.end, length];
    const updates: IDocumentRevisionUpdate[] = [];
    for (let i = 1; i < cuts.length; i++) {
        const start = cuts[i - 1];
        if (start === cuts[i]) continue;
        const revision = sliceDeletion(record, start, cuts[i]);
        revision.at = { ...record.at, offset: i === 2 ? source : destination };
        releaseMoveSources(revision, members);
        updates.push({
            revisionId: start ? `${id}~part~${start}` : id,
            revision,
            splitSource: { revisionId: id, start },
            ...(start && { createsSplit: true as const }),
        });
    }
    return updates;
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

// Gaps between moved runs belong to the destination. Use the same pieces
// for restoring text and computing relative anchors of pending changes.
function restoredOffset(parts: IDocumentRevisionSpan[], offset: number) {
    let length = 0;
    for (const { start, end } of parts) {
        if (offset <= start) {
            break;
        }
        length += Math.min(end, offset) - start;
    }
    return length;
}

function sliceMove(body: IDocumentBody, parts: IDocumentRevisionSpan[]) {
    if (parts.length === 1) {
        return getBodySliceForTextXAction(body, parts[0].start, parts[0].end, false);
    }
    const edit = new TextX();
    for (const { start, end } of parts) {
        edit.insert(end - start, getBodySliceForTextXAction(body, start, end, false));
    }
    return TextX.apply({ dataStream: '' }, edit.serialize());
}

function moveEdits(
    body: IDocumentBody,
    pair: NonNullable<ReturnType<typeof resolveMoveRanges>>,
    parts: IDocumentRevisionSpan[],
    reject: boolean
) {
    const { source, target, pending } = pair;
    const targetFirst = target.end <= source.start;

    // A final mark shared with live destination text must remain there too.
    const shared = pending?.keepLastMark ? parts[parts.length - 1] : undefined;
    let ranges: IDocumentRevisionSpan[] = [source];
    if (reject) ranges = targetFirst ? [...parts, source] : [source, ...parts];
    const edit = new TextX();
    let position = 0;
    for (const range of ranges) {
        edit.retain(range.start - position);
        if (range === source && reject && target.start < target.end) {
            const fragment = sliceMove(body, parts);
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
        if (range === shared) {
            const paragraph = body.paragraphs?.find((p) => p.startIndex === range.start);
            // The moved paragraph retains its formatting at the source.
            // Text left outside the move uses the document's final mark.
            const mark = paragraph && { dataStream: '', paragraphs: [{ startIndex: 0, paragraphId: paragraph.paragraphId }] };
            edit.retain(1, mark, UpdateDocsAttributeType.REPLACE);
        } else {
            edit.delete(range.end - range.start);
        }
        position = range.end;
    }
    const restoredAt = source.start - (targetFirst ? restoredOffset(parts, shared?.start ?? target.end) : 0);
    return { actions: edit.serialize(), restoredAt };
}

/** Word retains the destination and its edits on either vote. Rejection relocates them to the source. */
export function buildScopedMoveDecision(
    body: IDocumentBody,
    ids: readonly string[],
    decision: 'accept' | 'reject'
): TextXAction[] | undefined {
    const revisions = body.revisions!;
    const members = new Set(ids);
    const pair = resolveMoveRanges(body, members, decision);
    if (!pair) {
        return;
    }
    const { source, target, sourceOrder, pending } = pair;
    const reject = decision === 'reject';
    const parts = pending?.parts ?? [target];
    const { actions, restoredAt } = moveEdits(body, pair, parts, reject);
    const map = revisionPositionMap(actions);
    const updates: IDocumentRevisionUpdate[] = ids.map((revisionId) => ({ revisionId, revision: null, decision }));
    const targetChildren = new Set(target.children);
    const trailing = pending?.keepLastMark && body.paragraphs?.find((p) => p.startIndex === target.end - 1);
    const paragraphStart = trailing ? body.dataStream.lastIndexOf('\r', target.start - 1) + 1 : 0;
    // A peer's deleted letters can reappear after the visible suggestion is rejected.
    // Both own the temporary mark while their text remains in this paragraph.
    const hidden = new Set<string>();
    if (trailing) {
        for (const [id, record] of Object.entries(revisions)) {
            if (!('at' in record) || record.at.offset < paragraphStart || record.at.offset > target.start) continue;
            const inside = pending?.interior.get(id);
            for (const span of record.sourceSpans ?? []) {
                if (!targetChildren.has(id) || (inside && span.start < inside.start)) {
                    hidden.add(span.revisionId);
                }
            }
        }
    }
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
            } else if (reject && ((!pending && target.start < at && at < target.end) || targetChildren.has(id))) {
                const offset = restoredAt + restoredOffset(parts, at);
                const part = pending?.interior.get(id);
                if (part && (part.start || part.end < record.fragment.dataStream.length)) {
                    const mapped = map(record);
                    if ('at' in mapped) {
                        updates.push(...splitMoveDeletion(id, record, part, offset, mapped.at.offset, members));
                        continue;
                    }
                }
                const relocated = { ...record, at: { ...record.at, offset } };
                if (pending && targetChildren.has(id)) {
                    restorePendingDeletion(relocated, pending.paragraphIds, members);
                }
                updates.push({ revisionId: id, revision: relocated });
            }
            continue;
        }
        const relocated: IDocumentRevisionSpan[] = [];
        if (reject) {
            let offset = restoredAt;
            for (const part of parts) {
                const shift = offset - part.start;
                for (const span of record.spans) {
                    const left = Math.max(span.start, part.start);
                    const right = Math.min(span.end, part.end);
                    if (left < right) {
                        relocated.push({ start: left + shift, end: right + shift });
                    }
                }
                offset += part.end - part.start;
            }
        }
        const mapped = map(record);
        if (!('spans' in mapped)) continue;
        const trailingParagraphId = trailing && trailing.paragraphId && record.kind === 'insert' &&
            (hidden.has(id) || record.spans.some((s) => s.start < target.start && s.end > paragraphStart))
            ? trailing.paragraphId
            : undefined;
        if (relocated.length || trailingParagraphId) {
            const spans = [...mapped.spans, ...relocated].sort((a, b) => a.start - b.start);
            updates.push({ revisionId: id, revision: { ...mapped, spans, ...(trailingParagraphId && { trailingParagraphId }) } });
        } else if (record.spans.length && !mapped.spans.length && (source.children.includes(id) ||
            record.spans.every((s) => source.start <= s.start && s.end <= source.end))) {
            updates.push({ revisionId: id, revision: null });
        }
    }
    updates[0].decisionDependencies = updates.slice(1).map(({ revisionId }) => ({
        revisionId,
        revision: revisions[revisionId] ?? null,
    }));
    const invertible = TextX.makeInvertible(actions, { ...body, revisions: undefined });
    return captureDocumentRevisionAnchors(body, appendRevisionUpdates(invertible, updates));
}

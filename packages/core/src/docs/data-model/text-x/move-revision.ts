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
    IDocumentFormatRevision,
    IDocumentInsertRevision,
    IDocumentRevision,
    IDocumentRevisionSpan,
} from '../../../types/interfaces/i-document-data';
import type { IDocumentRevisionContentPart } from '../revision-text';
import type { TextXAction } from './action-types';
import { binSearchFirstGreaterThanTarget } from '../../../shared/array-search';
import { Tools } from '../../../shared/tools';
import { TextXActionType } from './action-types';
import { TextX } from './text-x';
import { getBodySliceForTextXAction } from './utils';

interface IMovePair {
    from: string;
    to: string;
    source: IDocumentDeleteRevision;
    target: IDocumentInsertRevision;
}

// Pair in document order, independent of the endpoint from which the user voted.
export function pairMove(body: IDocumentBody, ids: readonly string[]): IMovePair[] {
    const revisions = body.revisions!;
    const sources = ids.filter((id) => 'at' in revisions[id]);
    const targets = ids.filter((id) => 'spans' in revisions[id]);
    if (sources.length !== targets.length) {
        return [];
    }
    const pairs: IMovePair[] = [];
    for (const [i, from] of sources.entries()) {
        const to = targets[i];
        const source = revisions[from];
        const target = revisions[to];
        if (source.moveRange || target.moveRange) {
            return [];
        }
        if ((source.kind === 'delete' && target.kind === 'insert') ||
            (source.kind === 'deleteParagraphMark' && target.kind === 'insertParagraphMark')) {
            pairs.push({ from, to, source, target });
        } else {
            return [];
        }
    }
    return pairs;
}

// An accepted deletion can consume an entire destination. Its matching
// source must retire with it, or a later rejection resurrects the text.
export function getConsumedMoveSources(body: IDocumentBody, ids: string[], consumed: Set<string>): string[] {
    const sources: string[] = [];
    for (const { from, to, source } of pairMove(body, ids)) {
        if (consumed.has(to) && !source.sourceSpans?.length && !source.sourceFormats?.length &&
            (source.kind === 'deleteParagraphMark' || isPlainMoveText(source.fragment))) {
            sources.push(from);
        }
    }
    return sources;
}

// sourceFormats is relative to the text before it moved. Map only the original
// characters, skipping edits made between destination spans after the move.
function mapSourceFormats(body: IDocumentBody, pair: IMovePair, mapped: Map<string, IDocumentRevisionSpan[]>) {
    const { source, target } = pair;
    if (!source.sourceFormats?.length || source.sourceSpans?.length) {
        return;
    }
    const text = target.spans.map((span) => body.dataStream.slice(span.start, span.end)).join('');
    if (text !== source.fragment.dataStream) {
        return;
    }
    let offset = 0;
    for (const span of target.spans) {
        const next = offset + span.end - span.start;
        for (const part of source.sourceFormats) {
            const start = Math.max(offset, part.start);
            const end = Math.min(next, part.end);
            if (start >= end) {
                continue;
            }
            const spans = mapped.get(part.revisionId) ?? [];
            spans.push({ start: span.start + start - offset, end: span.start + end - offset });
            mapped.set(part.revisionId, spans);
        }
        offset = next;
    }
}

export function getMovedFormats(body: IDocumentBody, groups: Iterable<readonly string[]>): Map<string, IDocumentFormatRevision> {
    const mapped = new Map<string, IDocumentRevisionSpan[]>();
    for (const ids of groups) {
        for (const pair of pairMove(body, ids)) {
            mapSourceFormats(body, pair, mapped);
        }
    }
    const formats = new Map<string, IDocumentFormatRevision>();
    for (const [id, extra] of mapped) {
        const format = body.revisions![id];
        if (format?.kind !== 'format' || (format.target !== 'textRun' && format.target !== 'paragraph')) {
            continue;
        }
        const spans: IDocumentRevisionSpan[] = [];
        for (const { start, end } of [...format.spans, ...extra].sort((a, b) => a.start - b.start)) {
            const last = spans[spans.length - 1];
            if (last && last.end >= start) {
                last.end = Math.max(end, last.end);
            } else {
                spans.push({ start, end });
            }
        }
        formats.set(id, { ...format, spans });
    }
    return formats;
}

// Original view projects every move at once. Index the story once rather than
// scanning every revision for each destination. A split span includes its gaps.
function indexMovePeers(revisions: NonNullable<IDocumentBody['revisions']>) {
    const ranges: Array<{ id: string; start: number; end: number }> = [];
    for (const [id, revision] of Object.entries(revisions)) {
        if ('at' in revision) {
            ranges.push({ id, start: revision.at.offset, end: revision.at.offset });
        } else {
            for (const { start, end } of revision.spans) {
                ranges.push({ id, start, end });
            }
        }
    }
    ranges.sort((a, b) => a.start - b.start);
    const ends: number[] = [];
    let maximum = 0;
    for (const range of ranges) {
        maximum = Math.max(maximum, range.end);
        ends.push(maximum);
    }
    return (target: IDocumentInsertRevision) => {
        const spans = target.spans;
        if (!spans.length || !ends.length) {
            return [];
        }
        const start = spans[0].start;
        const end = spans[spans.length - 1].end;
        const peers = new Set<string>();
        const first = binSearchFirstGreaterThanTarget(ends, start);
        for (let i = first; i < ranges.length && ranges[i].start < end; i++) {
            const range = ranges[i];
            if (range.end > start && revisions[range.id].moveId !== target.moveId) {
                peers.add(range.id);
            }
        }
        return orderMovePeers(revisions, peers);
    };
}

// Original view unwinds formatting in reverse. Keep predecessors before
// their successors, independently of random IDs and delivery order.
function orderMovePeers(revisions: NonNullable<IDocumentBody['revisions']>, peers: Set<string>): string[] {
    if (peers.size < 2) {
        return Array.from(peers);
    }
    const result: string[] = [];
    const seen = new Set<string>();
    for (const id of Array.from(peers).sort()) {
        const stack = [id];
        while (stack.length) {
            const current = stack[stack.length - 1];
            const revision = revisions[current];
            if (seen.has(current)) {
                stack.pop();
                if (peers.delete(current)) {
                    result.push(current);
                }
                continue;
            }
            seen.add(current);
            if (revision.kind === 'format') {
                for (const { previousRevisionId } of revision.properties) {
                    if (previousRevisionId && peers.has(previousRevisionId) && !seen.has(previousRevisionId)) {
                        stack.push(previousRevisionId);
                    }
                }
            }
        }
    }
    return result;
}

// TextX slices normally inspect every run and paragraph. Restrict those
// sorted collections to the current fragment without changing slice semantics.
function indexMoveBody(body: IDocumentBody) {
    const paragraphs = body.paragraphs ?? [];
    const positions = paragraphs.map((paragraph) => paragraph.startIndex);
    const runs = body.textRuns ?? [];
    const ends = runs.map((run) => run.ed);
    function slice(start: number, end: number) {
        const first = ends.length ? binSearchFirstGreaterThanTarget(ends, start) : 0;
        let last = first;
        while (last < runs.length && runs[last].st < end) {
            last++;
        }
        const left = positions.length ? binSearchFirstGreaterThanTarget(positions, start - 1) : 0;
        let right = left;
        while (right < paragraphs.length && positions[right] < end) {
            right++;
        }
        return getBodySliceForTextXAction({
            ...body,
            textRuns: body.textRuns?.slice(first, last),
            paragraphs: body.paragraphs?.slice(left, right),
        }, start, end, false);
    }
    return {
        slice,
        paragraphAt: (start: number) => {
            const index = binSearchFirstGreaterThanTarget(positions, start - 1);
            return positions[index] === start ? paragraphs[index] : undefined;
        },
    };
}

export function projectMovedFragments(
    body: IDocumentBody,
    groups: readonly string[][],
    nested: ReadonlyMap<IDocumentRevision, IDocumentRevisionContentPart[]>,
    range?: IDocumentRevisionSpan
): IDocumentBody {
    if (!groups.length) {
        return body;
    }
    const revisions = { ...body.revisions };
    const formats = getMovedFormats(body, groups);
    const live = { ...body, revisions: { ...revisions, ...Object.fromEntries(formats) } };
    const peersAt = indexMovePeers(live.revisions);
    const index = indexMoveBody(live);
    for (const group of groups) {
        for (const { from, to, source, target } of pairMove(body, group)) {
            const peers = peersAt(target);
            if (source.kind === 'deleteParagraphMark') {
                revisions[from] = restoreMovedParagraph(live, source, target, peers, index);
            } else {
                // A selected gap belongs to its source offsets unless the query
                // also includes the move's original anchor and the whole gap.
                if (range && target.spans.length > 1 &&
                    (source.at.offset < range.start || source.at.offset >= range.end ||
                        target.spans[0].end < range.start || target.spans[target.spans.length - 1].start > range.end)) {
                    continue;
                }
                // A projection may extend over a peer insertion without a held
                // deletion. Restore the peer's ownership along with its text.
                const parts = nested.get(target) ?? (peers.some((id) => revisions[id].kind === 'insert') ? [] : undefined);
                if (parts && !source.sourceSpans?.length && !source.sourceFormats?.length &&
                    isPlainMoveText(source.fragment)) {
                    const restored = restoreNestedText(live, source, target, parts, peers, index.slice);
                    if (restored) {
                        revisions[from] = restored.source;
                        revisions[to] = restored.target;
                    }
                    continue;
                }
                const restored = restoreMovedText(live, source, target, peers, index.slice);
                if (restored) {
                    revisions[from] = restored.source;
                    revisions[to] = restored.target;
                }
            }
        }
    }
    return { ...body, revisions };
}

// Read the same owned pieces as the review card. A pending deletion at a
// boundary has no width in the live text, and an accepted deletion no longer
// belongs to the move. Neither can be inferred from the original string.
function restoreNestedText(
    body: IDocumentBody,
    source: IDocumentDeleteRevision,
    target: IDocumentInsertRevision,
    parts: IDocumentRevisionContentPart[],
    peers: readonly string[],
    slice: ReturnType<typeof indexMoveBody>['slice']
) {
    const edits: TextXAction[] = [];
    const sourceSpans: NonNullable<IDocumentDeleteRevision['sourceSpans']> = [];
    const sourceFormats: NonNullable<IDocumentDeleteRevision['sourceFormats']> = [];
    const { spans } = target;
    // With a fully covered run there is no live slice between held parts.
    const start = spans[0]?.start ?? 0;
    const end = spans[spans.length - 1]?.end ?? start;
    // A deletion contributes a held fragment, never a live ownership span.
    // Filter once per destination rather than revisiting every deletion per slice.
    const owners = peers.filter((id) => 'spans' in body.revisions![id]);
    let cursor = start;
    let offset = 0;
    function appendLive(until: number) {
        if (cursor >= until) {
            return;
        }
        const fragment = slice(cursor, until);
        collectMoveOwners(body, owners, cursor, until, cursor - offset, sourceSpans, sourceFormats);
        edits.push({ t: TextXActionType.INSERT, len: until - cursor, body: fragment });
        offset += until - cursor;
        cursor = until;
    }
    for (const part of parts) {
        const holder = part.deletionId && body.revisions![part.deletionId];
        if (!holder || !('at' in holder)) {
            continue;
        }
        appendLive(Math.min(end, holder.at.offset));
        const piece = getBodySliceForTextXAction(part.body, part.start, part.end, false);
        for (const span of holder.sourceFormats ?? []) {
            const left = Math.max(part.start, span.start);
            const right = Math.min(part.end, span.end);
            if (left < right) {
                const shift = offset - part.start;
                sourceFormats.push({ revisionId: span.revisionId, start: left + shift, end: right + shift });
            }
        }
        edits.push({ t: TextXActionType.INSERT, len: part.end - part.start, body: piece });
        offset += part.end - part.start;
    }
    appendLive(end);
    // Peers are traversed in dependency order. Original view skips their
    // text in fragment order, which must not depend on random revision IDs.
    sourceSpans.sort((a, b) => a.start - b.start);
    const fragment = TextX.apply({ dataStream: '' }, edits);
    if (!isPlainMoveText(fragment)) {
        return;
    }
    return {
        source: {
            ...source,
            fragment,
            ...(sourceSpans.length && { sourceSpans }),
            ...(sourceFormats.length && { sourceFormats }),
        },
        target: spans.length > 1 ? { ...target, spans: [{ start, end }] } : target,
    };
}

function restoreMovedParagraph(
    body: IDocumentBody,
    source: IDocumentDeleteRevision,
    target: IDocumentInsertRevision,
    peers: readonly string[],
    index: ReturnType<typeof indexMoveBody>
): IDocumentDeleteRevision {
    const original = source.fragment.paragraphs?.[0];
    if (!original || target.spans.length !== 1 || source.sourceSpans?.length) {
        return source;
    }
    const [{ start, end }] = target.spans;
    if (end !== start + 1 || body.dataStream[start] !== '\r') {
        return source;
    }
    const current = index.paragraphAt(start);
    if (!current) {
        return source;
    }
    // Keep the live style and numbering, but restore the identity referenced at the source.
    const paragraph = { ...current, startIndex: original.startIndex, paragraphId: original.paragraphId };
    const fragment = { ...source.fragment, paragraphs: [paragraph] };
    return restoreMoveFormats(body, peers, source, fragment, start, 'paragraph');
}

// A format proposed before or after the move remains a separate decision. Reuse the
// deletion's relative ownership spans so TextX reanchors it on restoration.
function restoreMoveFormats(
    body: IDocumentBody,
    peers: readonly string[],
    source: IDocumentDeleteRevision,
    fragment: IDocumentBody,
    offset: number,
    target: 'paragraph' | 'textRun'
): IDocumentDeleteRevision {
    const sourceFormats: NonNullable<IDocumentDeleteRevision['sourceFormats']> = [];
    for (const revisionId of peers) {
        const peer = body.revisions![revisionId];
        if (peer.kind !== 'format' || peer.target !== target) {
            continue;
        }
        for (const span of peer.spans) {
            const start = Math.max(0, span.start - offset);
            const end = Math.min(fragment.dataStream.length, span.end - offset);
            if (start < end) {
                sourceFormats.push({ revisionId, start, end });
            }
        }
    }
    return { ...source, fragment, ...(sourceFormats.length && { sourceFormats }) };
}

// A single deletion may hold both an insertion and adjacent direct text.
export function hasDirectMoveText(item: IDocumentRevision): boolean {
    return isPlainTextDeletion(item) && !isFullyHeld(item);
}

function isFullyHeld(item: IDocumentDeleteRevision): boolean {
    const owned = item.sourceSpans?.reduce((n, span) => n + span.end - span.start, 0) ?? 0;
    return owned === item.fragment.dataStream.length;
}

export function isPlainTextDeletion(item: IDocumentRevision): item is IDocumentDeleteRevision {
    return item.kind === 'delete' && !item.moveId && !item.commentReferenceId &&
        !item.previousFieldCache && isPlainMoveText(item.fragment);
}

function isMoveTextDeletion(item: IDocumentRevision): item is IDocumentDeleteRevision {
    return isPlainTextDeletion(item) && (!item.source || !!item.movePrefixes?.length);
}

function isPeerInsertion(owner: IDocumentRevision): boolean {
    return owner?.kind === 'insert' && !owner.moveId && !owner.tableRow && !owner.tableCell;
}

// Text held entirely on behalf of a move already follows its endpoints.
function hasIndependentMoveText(body: IDocumentBody, item: IDocumentDeleteRevision): boolean {
    if (!isMoveTextDeletion(item)) {
        return false;
    }
    return !isFullyHeld(item) || !!item.sourceSpans?.some((span) => isPeerInsertion(body.revisions![span.revisionId]));
}

interface IMoveDeletion extends IDocumentRevisionSpan {
    revisionId: string;
    sourceSpans?: IDocumentDeleteRevision['sourceSpans'];
}

interface IMoveTextBounds extends IDocumentRevisionSpan {
    firstOrder: number;
    lastOrder: number;
}

// A held character still delimits its run. When several deletions collapse
// to the same offset, use their reading order to disambiguate the two edges.
function indexMoveEdits(body: IDocumentBody) {
    const insertions: Array<IDocumentRevisionSpan & { id: string }> = [];
    const held = new Map<string, IMoveTextBounds>();
    const deletions: Array<{ id: string; item: IDocumentDeleteRevision }> = [];
    for (const [id, item] of Object.entries(body.revisions!)) {
        if (item.kind === 'insert') {
            for (const { start, end } of item.spans) {
                insertions.push({ id, start, end });
            }
        }
        if (item.kind !== 'delete' || item.moveId) {
            continue;
        }
        if (hasIndependentMoveText(body, item)) {
            deletions.push({ id, item });
        }
        const offset = item.at.offset;
        const order = item.order ?? item.source?.order ?? 0;
        for (const { revisionId } of item.sourceSpans ?? []) {
            const range = held.get(revisionId);
            if (!range) {
                held.set(revisionId, { start: offset, end: offset, firstOrder: order, lastOrder: order });
                continue;
            }
            if (offset < range.start || (offset === range.start && order < range.firstOrder)) {
                range.start = offset;
                range.firstOrder = order;
            }
            if (offset > range.end || (offset === range.end && order > range.lastOrder)) {
                range.end = offset;
                range.lastOrder = order;
            }
        }
    }
    deletions.sort((a, b) => a.item.at.offset - b.item.at.offset);
    const offsets = deletions.map(({ item }) => item.at.offset);
    return { held, deletions, offsets, ownedText: indexMoveInsertions(insertions) };
}

function indexMoveInsertions(insertions: Array<IDocumentRevisionSpan & { id: string }>) {
    // A direct edit and a peer suggestion can share a gap. Keep their ownership
    // separate even if the deletion anchoring the original run is settled first.
    let ends: number[] | undefined;
    function ownedText(id: string, start: number, end: number) {
        if (!ends) {
            insertions.sort((a, b) => a.start - b.start);
            let maximum = 0;
            ends = insertions.map((span) => maximum = Math.max(maximum, span.end));
        }
        const spans: IDocumentRevisionSpan[] = [];
        let cursor = start;
        const first = ends.length ? binSearchFirstGreaterThanTarget(ends, start) : 0;
        for (let i = first; i < insertions.length && insertions[i].start < end; i++) {
            const peer = insertions[i];
            if (peer.id === id || peer.end <= cursor) {
                continue;
            }
            if (cursor < peer.start) {
                spans.push({ start: cursor, end: peer.start });
            }
            cursor = peer.end;
        }
        if (cursor < end) {
            spans.push({ start: cursor, end });
        }
        return spans;
    }
    return ownedText;
}

function moveTextRange(target: IDocumentInsertRevision, edge?: IMoveTextBounds) {
    const left = target.spans[0]?.start ?? Infinity;
    const right = target.spans[target.spans.length - 1]?.end ?? -Infinity;
    const start = Math.min(left, edge?.start ?? Infinity, target.moveStart ?? Infinity);
    const end = Math.max(right, edge?.end ?? -Infinity, target.moveStart ?? -Infinity);
    return { start, end, extendsLiveText: start < end && (start < left || end > right) };
}

function paragraphMark(body: IDocumentBody, end: number, next?: IDocumentInsertRevision) {
    const mark = next?.kind === 'insertParagraphMark' ? next.spans[0]?.start : undefined;
    if (mark !== undefined && end >= 0 && mark >= end && body.dataStream[mark] === '\r') {
        return mark;
    }
}

export function getPendingMoveEdits(body: IDocumentBody, groups: string[][], textOnly = false) {
    const interior = new Map<string, IMoveDeletion>();
    const extended = new Map<string, IDocumentRevisionSpan & { owned: IDocumentRevisionSpan[] }>();
    const { held, deletions, offsets, ownedText } = indexMoveEdits(body);
    let indexBody: ReturnType<typeof indexMoveBody> | undefined;

    function extend(id: string, range: ReturnType<typeof moveTextRange>, mark?: number) {
        const { start, end } = range;
        if (mark !== undefined && mark > end) {
            const owned = ownedText(id, start, mark);
            // Original text already skips peer insertions. Only direct text or
            // a shared final mark can change the plain-text projection here.
            const last = owned[owned.length - 1];
            if (!textOnly || last?.end > end || body.dataStream[mark + 1] === '\n') {
                indexBody ??= indexMoveBody(body);
                if (isPlainMoveText(indexBody.slice(end, mark))) {
                    extended.set(id, { start, end: mark, owned });
                    return mark;
                }
            }
        }
        if (range.extendsLiveText) {
            extended.set(id, { start, end, owned: ownedText(id, start, end) });
        }
        return end;
    }

    for (const group of groups) {
        const pairs = pairMove(body, group);
        for (const [index, { to, target, source }] of pairs.entries()) {
            if ((source.source && target.moveStart === undefined) || source.sourceSpans?.length || source.sourceFormats?.length ||
                source.kind !== 'delete' || !isPlainMoveText(source.fragment)) {
                continue;
            }
            const edge = held.get(to);
            const range = moveTextRange(target, edge);
            const { start } = range;
            const mark = paragraphMark(body, range.end, pairs[index + 1]?.target);
            const end = extend(to, range, mark);
            const first = binSearchFirstGreaterThanTarget(offsets, start - 1);
            for (let i = first; i < offsets.length && offsets[i] <= end; i++) {
                const { id, item } = deletions[i];
                const span = getMoveDeletionSpan(body, item, to, start, end, end === mark, edge);
                if (span) {
                    interior.set(id, span);
                }
            }
        }
    }
    return { interior, extended };
}

function getMoveDeletionSpan(
    body: IDocumentBody,
    item: IDocumentDeleteRevision,
    id: string,
    start: number,
    end: number,
    throughMark: boolean,
    edge?: IMoveTextBounds
) {
    const spans = item.sourceSpans ?? [];
    const offset = item.at.offset;
    const order = item.order ?? 0;
    const peers = [];
    let first: number | undefined;
    let last: number | undefined;
    for (const span of spans) {
        if (span.revisionId === id) {
            first ??= span.start;
            last = span.end;
        } else if (isPeerInsertion(body.revisions![span.revisionId])) {
            peers.push(span);
        } else {
            return;
        }
    }
    const afterStart = start < offset || (edge?.start === offset && edge.firstOrder < order);
    const beforeEnd = throughMark || offset < end || (edge?.end === offset && order < edge.lastOrder);
    for (const part of item.movePrefixes ?? []) {
        if (part.revisionId === id) {
            first = Math.min(first ?? part.start, part.start);
            last = Math.max(last ?? part.end, part.end);
        }
    }
    const left = afterStart ? 0 : first;
    const right = beforeEnd ? item.fragment.dataStream.length : last;
    if (left === undefined || right === undefined || left >= right) {
        return;
    }
    // The whole interval travels back together, but only previously unowned
    // text needs a new source. A peer's suggestion remains independently reviewable.
    const part = { revisionId: id, start: left, end: right };
    if (isFullyHeld(item)) {
        return part;
    }
    return { ...part, sourceSpans: fillMoveGaps(part, peers) };
}

function fillMoveGaps(part: IMoveDeletion, peers: NonNullable<IDocumentDeleteRevision['sourceSpans']>) {
    const { revisionId, start: left, end: right } = part;
    const sourceSpans = [];
    let cursor = left;
    for (const peer of peers) {
        if (cursor < peer.start && cursor < right) {
            sourceSpans.push({ revisionId, start: cursor, end: Math.min(right, peer.start) });
        }
        sourceSpans.push(peer);
        cursor = Math.max(cursor, peer.end);
    }
    if (cursor < right) {
        sourceSpans.push({ revisionId, start: cursor, end: right });
    }
    return sourceSpans;
}

export function isPlainMoveText(part: IDocumentBody): boolean {
    // Tabs and inline breaks carry text runs. Story, paragraph and object tokens have separate restoration rules.
    return !/[\u0000-\u0008\u000A\u000D-\u001F]/u.test(part.dataStream) &&
        Object.entries(part).every(([key, v]) => key === 'dataStream' || key === 'textRuns' || v == null || (Array.isArray(v) && !v.length));
}

function hasNestedChange(body: IDocumentBody, peers: readonly string[], spans: IDocumentRevisionSpan[]): boolean {
    return peers.some((id) => {
        const other = body.revisions![id];
        if (other.kind === 'format' && other.target === 'textRun') {
            return false;
        }
        // A hidden peer insertion contributes nothing to Original. It must
        // not prevent restoration of direct edits elsewhere in the same run.
        if (isMoveTextDeletion(other) && isFullyHeld(other) &&
            other.sourceSpans?.every((span) => isPeerInsertion(body.revisions![span.revisionId]))) {
            return false;
        }
        return spans.some((span) => 'at' in other
            ? span.start < other.at.offset && other.at.offset < span.end
            : other.spans.some((s) => s.start < span.end && s.end > span.start));
    });
}

function canRestoreMovedText(source: IDocumentDeleteRevision, target: IDocumentInsertRevision): boolean {
    return target.spans.length > 0 && !source.sourceSpans?.length && !target.tableRow && !target.tableCell &&
        !source.previousFieldCache && !source.commentReferenceId;
}

function restoreMovedText(
    body: IDocumentBody,
    source: IDocumentDeleteRevision,
    target: IDocumentInsertRevision,
    peers: readonly string[],
    slice: ReturnType<typeof indexMoveBody>['slice']
) {
    if (!canRestoreMovedText(source, target)) {
        return;
    }
    const spans = target.spans;
    const start = spans[0].start;
    const end = spans[spans.length - 1].end;
    // Only copy runs for plain text. Structures and independently owned changes
    // retain their own restoration rules, including ownership inside edited gaps.
    const live = slice(start, end);
    const useLive = isPlainMoveText(source.fragment) && isPlainMoveText(live) && !hasNestedChange(body, peers, spans);

    if (source.sourceFormats?.length && !useLive) {
        return;
    }
    if (spans.length === 1) {
        if (source.sourceFormats?.length && live.dataStream !== source.fragment.dataStream) {
            return;
        }
        return useLive ? { source: restoreMoveFormats(body, peers, source, live, start, 'textRun'), target } : undefined;
    }
    const movedText = spans.map((s) => body.dataStream.slice(s.start, s.end)).join('');
    if (movedText !== source.fragment.dataStream && (!useLive || source.sourceFormats?.length)) {
        return;
    }
    const gaps = collectMoveGaps(body, spans, peers, slice);
    if (!gaps) {
        return;
    }
    const { edits, sourceSpans, sourceFormats } = gaps;
    const restored = useLive
        ? restoreMoveFormats(body, peers, source, live, start, 'textRun')
        : { ...source, fragment: TextX.apply(Tools.deepClone(source.fragment), edits), ...(sourceFormats.length && { sourceFormats }) };
    return {
        source: {
            ...restored,
            ...(sourceSpans.length && { sourceSpans }),
        },
        target: { ...target, spans: [{ start, end }] },
    };
}

function collectMoveGaps(
    body: IDocumentBody,
    spans: IDocumentInsertRevision['spans'],
    peers: readonly string[],
    slice: ReturnType<typeof indexMoveBody>['slice']
) {
    const start = spans[0].start;
    const sourceSpans: NonNullable<IDocumentDeleteRevision['sourceSpans']> = [];
    const sourceFormats: NonNullable<IDocumentDeleteRevision['sourceFormats']> = [];
    const edits: TextXAction[] = [];
    for (let i = 1; i < spans.length; i++) {
        const previous = spans[i - 1];
        const next = spans[i].start;
        const gap = slice(previous.end, next);
        if (!isPlainMoveText(gap)) {
            return;
        }
        edits.push({ t: TextXActionType.RETAIN, len: previous.end - previous.start }, { t: TextXActionType.INSERT, len: next - previous.end, body: gap });
        collectMoveOwners(body, peers, previous.end, next, start, sourceSpans, sourceFormats);
    }
    return { edits, sourceSpans, sourceFormats };
}

function collectMoveOwners(
    body: IDocumentBody,
    peers: readonly string[],
    leftEdge: number,
    rightEdge: number,
    start: number,
    sourceSpans: NonNullable<IDocumentDeleteRevision['sourceSpans']>,
    sourceFormats: NonNullable<IDocumentDeleteRevision['sourceFormats']>
) {
    for (const revisionId of peers) {
        const entry = body.revisions![revisionId];
        if (entry.kind !== 'insert' && !(entry.kind === 'format' && entry.target === 'textRun')) {
            continue;
        }
        for (const span of entry.spans) {
            const left = Math.max(leftEdge, span.start);
            const right = Math.min(rightEdge, span.end);
            if (left < right) {
                const owners = entry.kind === 'format' ? sourceFormats : sourceSpans;
                owners.push({ revisionId, start: left - start, end: right - start });
            }
        }
    }
}

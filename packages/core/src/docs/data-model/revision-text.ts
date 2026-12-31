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
    IDocumentData,
    IDocumentDeletedTableCellRevision,
    IDocumentDeletedTableRowRevision,
    IDocumentDeleteRevision,
    IDocumentInsertRevision,
    IDocumentReview,
    IDocumentRevision,
    IDocumentRevisionSpan,
} from '../../types/interfaces/i-document-data';
import { BlockType, CustomRangeType } from '../../types/interfaces/i-document-data';
import { getDrawingTextId, getDrawingTextSegmentId } from './drawing-text';
import { linkDuplicateTextFormats, sameProperty } from './text-x/format-revision';
import {
    getMovedFormats,
    getPendingMoveEdits,
    hasDirectMoveText,
    isPlainTextDeletion,
    pairMove,
    projectMovedFragments,
} from './text-x/move-revision';
import {
    getDeletedCellControlEffect,
    getTableFormatPositions,
    getTableResizeGroups,
} from './text-x/table-format-revision';
import { DataStreamTreeTokenType } from './types';

export const DocumentReviewView = {
    ALL_MARKUP: 'allMarkup',
    SIMPLE_MARKUP: 'simpleMarkup',
    CURRENT: 'current',
    ORIGINAL: 'original',
} as const;

export type DocumentReviewView = typeof DocumentReviewView[keyof typeof DocumentReviewView];

function hasEntries(entries?: object): boolean {
    if (entries) {
        for (const key in entries) {
            if (Object.prototype.hasOwnProperty.call(entries, key)) return true;
        }
    }
    return false;
}

/** Includes archived decisions and discussions, even after all inline revisions are resolved. */
export function hasDocumentReviewData(doc: Partial<IDocumentData>): boolean {
    const review = doc.review;
    if (review?.compatibility?.length || hasEntries(review?.decisions) || hasEntries(review?.replies)) return true;
    if (hasEntries(doc.body?.revisions)) return true;
    for (const stories of [doc.headers, doc.footers, doc.notes]) {
        if (Object.values(stories ?? {}).some((story) => hasEntries(story?.body?.revisions))) return true;
    }
    if (Object.values(doc.notes ?? {}).some((note) =>
        Object.values(note.drawings ?? {}).some((drawing) => hasEntries(drawing.textBox?.body.revisions)))) {
        return true;
    }
    return Object.values(doc.drawings ?? {}).some((drawing) => hasEntries(drawing?.textBox?.body?.revisions));
}

export interface IDocumentRevisionPosition {
    revisionId: string;
    /** UTF-16 character offset inside the deleted fragment. */
    offset: number;
}

export interface IDocumentReviewFilter {
    /** Online user ID, or the display name for imported authors without an ID. */
    author?: string;
    kind?: 'insert' | 'delete' | 'format';
}

export function getDocumentReviewKind(revision: IDocumentRevision): 'insert' | 'delete' | 'format' {
    if (revision.kind === 'format') {
        if (revision.target === 'fieldCode' && revision.properties[0]?.key !== 'originalNumber') return revision.properties[0]?.after === undefined ? 'delete' : 'insert';
        return 'format';
    }
    return revision.kind === 'deleteTableRow' || revision.kind === 'deleteTableCell' || 'at' in revision ? 'delete' : 'insert';
}

export function matchesDocumentReviewFilter(revision: IDocumentRevision, filter: IDocumentReviewFilter): boolean {
    return (!filter.author || (revision.author.id ?? revision.author.name) === filter.author) &&
        (!filter.kind || filter.kind === getDocumentReviewKind(revision));
}

/** A run of displayed text. start/end address the source body or deletion fragment in UTF-16. */
export interface IDocumentReviewTextRun {
    source: 'body' | 'fragment';
    revisionId?: string;
    start: number;
    end: number;
    text: string;
    /** Only present when restoration also supplies a missing paragraph mark. */
    fragment?: IDocumentBody;
}

interface IReviewBoundary {
    offset: number;
    edge: 'start' | 'end' | 'deletion';
    id: string;
    revision: IDocumentRevision;
    coveredOrder?: number;
}

/** Includes an anchored deletion in exactly one of two adjacent nonempty ranges. */
function containsAnchor(offset: number, start: number, end: number, length: number): boolean {
    return offset >= start && (offset < end || (offset === end && (end === start || end === length)));
}

function compareBoundaries(a: IReviewBoundary, b: IReviewBoundary): number {
    if (a.offset !== b.offset) return a.offset - b.offset;
    // At a shared boundary, close the preceding span before opening the next.
    if (a.edge !== b.edge) {
        if (a.edge === 'end' || b.edge === 'start') return -1;
        return 1;
    }
    // A move target entirely held by a deletion precedes the live span at
    // the same offset. Keep the fragment's reading order, even across marks.
    if (a.coveredOrder !== b.coveredOrder) {
        return (a.coveredOrder ?? Infinity) - (b.coveredOrder ?? Infinity);
    }
    const aOrder = ('at' in a.revision ? a.revision.order : undefined) ?? a.revision.source?.order ?? 0;
    const bOrder = ('at' in b.revision ? b.revision.order : undefined) ?? b.revision.source?.order ?? 0;
    const order = aOrder - bOrder;
    if (order || a.id === b.id) return order;
    return a.id < b.id ? -1 : 1;
}

/** The text removed by rejecting an insertion, excluding the required story terminator. */
export function getRemovableInsertionSpans(
    body: IDocumentBody,
    revision: IDocumentInsertRevision | IDocumentDeletedTableRowRevision | IDocumentDeletedTableCellRevision
): IDocumentRevisionSpan[] {
    return removableSpans(body, revision, false);
}

function removableSpans(
    body: IDocumentBody,
    revision: IDocumentInsertRevision | IDocumentDeletedTableRowRevision | IDocumentDeletedTableCellRevision,
    original: boolean
): IDocumentRevisionSpan[] {
    if (revision.tableCell) {
        const effect = revision.kind === 'deleteTableCell' ? getDeletedCellControlEffect(body, revision) : undefined;
        if (effect) return [{ start: effect.start, end: effect.end }];
        const rows = getTableFormatPositions(body, revision.tableCell.tableId)?.rows;
        const position = revision.spans[0]?.start;
        for (const row of rows ?? []) {
            const index = row.cells.indexOf(position);
            if (index < 0) continue;
            if (row.cells.length === 1) {
                return getRemovableInsertionSpans(body, {
                    kind: 'deleteTableRow',
                    author: revision.author,
                    tableRow: revision.tableCell,
                    spans: [{ start: row.start, end: row.start + 1 }],
                });
            }
            return [{ start: position, end: row.cells[index + 1] ?? row.end - 1 }];
        }
        return [];
    }
    if (revision.tableRow) {
        const { tableId } = revision.tableRow;
        const range = body.tables?.find((t) => t.tableId === tableId);
        const rows = getTableFormatPositions(body, tableId)?.rows;
        if (!range || !rows) return [];
        const anchors = new Set(revision.spans.map((span) => span.start));
        const selected = rows.filter((row) => anchors.has(row.start));
        if (selected.length !== anchors.size) return [];
        if (selected.length < rows.length) return selected.map(({ start, end }) => ({ start, end }));
        const end = range.endIndex;
        // Imported tables can have a separator with no paragraph of its own before the next block.
        const nextParagraph = body.paragraphs?.find((p) => p.startIndex >= end);
        const separator = body.dataStream[end] === '\r' && body.dataStream[end + 1] !== '\n' &&
            nextParagraph && nextParagraph.startIndex > end;
        const trailingId = revision.kind === 'insert' && revision.tableRow.trailingParagraphId;
        const emptyTail = trailingId && nextParagraph?.paragraphId === trailingId && nextParagraph.startIndex === end &&
            body.dataStream[range.startIndex - 1] === '\r' && body.dataStream.startsWith('\r\n', end);
        return [{ start: range.startIndex, end: separator || emptyTail ? end + 1 : end }];
    }
    if (revision.kind !== 'insertParagraphMark') {
        if (revision.kind === 'insert' && revision.trailingParagraphId) {
            const mark = body.paragraphs?.find((p) => p.paragraphId === revision.trailingParagraphId)?.startIndex;
            const last = revision.spans[revision.spans.length - 1];
            if (mark !== undefined && last?.end === mark && isFinalParagraphMark(body, mark)) {
                const start = original ? originalSuffixStart(body, mark) : last.start;
                if (start > 0 && body.dataStream[start - 1] === '\r') {
                    return [...revision.spans.slice(0, -1), { start: last.start, end: mark + 1 }];
                }
            }
        }
        return revision.spans;
    }
    return revision.spans.filter(({ start, end }) => {
        if (end !== start + 1 || !isFinalParagraphMark(body, start)) {
            return true;
        }
        if (!revision.moveId) {
            // An appended paragraph owns its new terminator. Only remove it
            // when the surviving text already ends in another paragraph mark.
            const id = revision.createdParagraphId;
            if (!id || revision.splitParagraphId ||
                !body.paragraphs?.some((p) => p.startIndex === start && p.paragraphId === id)) {
                return false;
            }
            const before = original ? originalSuffixStart(body, start) : start;
            return before > 0 && body.dataStream[before - 1] === '\r';
        }
        const parts = Object.values(body.revisions ?? {}).flatMap((part) =>
            part.moveId === revision.moveId && (part.kind === 'insert' || part.kind === 'insertParagraphMark') ? part.spans : []);
        const beginning = original && !revision.moveRange
            ? originalSuffixStart(body, start)
            : moveSuffixStart(parts.sort((a, b) => a.start - b.start), start);
        // Only Original displays pending deletions. In the live document a
        // destination paragraph is needed only if its text is actually restored.
        // Imported and local deletions both need the separator if they expose
        // accepted text outside the move. A pending insertion stays hidden.
        const pending = original && !revision.moveRange &&
            Object.values(body.revisions ?? {}).some((part) =>
                'at' in part && beginning <= part.at.offset && part.at.offset <= start && hasDirectMoveText(part));
        return !pending && beginning > 0 && body.dataStream[beginning - 1] === '\r';
    });
}

function isFinalParagraphMark(body: IDocumentBody, start: number) {
    return body.dataStream.startsWith('\r\n', start) &&
        (start + 2 === body.dataStream.length || body.dataStream[start + 2] === DataStreamTreeTokenType.TABLE_CELL_END);
}

// Only a paragraph outside the contiguous moved suffix can terminate what remains.
function moveSuffixStart(parts: IDocumentRevisionSpan[], start: number) {
    let beginning = start;
    for (let i = parts.length - 1; i >= 0; i--) {
        if (parts[i].start < beginning && parts[i].end >= beginning) {
            beginning = parts[i].start;
        }
    }
    return beginning;
}

function originalSuffixStart(body: IDocumentBody, mark: number) {
    // Original hides all pending insertions, including text outside the move.
    const spans = Object.values(body.revisions ?? {}).flatMap((item) =>
        item.kind === 'insert' || item.kind === 'insertParagraphMark' ? item.spans : []);
    return moveSuffixStart(spans.sort((a, b) => a.start - b.start), mark);
}

export function keepMoveTerminator(body: IDocumentBody, parts: IDocumentRevisionSpan[]) {
    const last = parts[parts.length - 1];
    if (last.end !== last.start + 1 || !isFinalParagraphMark(body, last.start)) {
        return false;
    }
    const beginning = moveSuffixStart(parts, last.start);
    return !beginning || body.dataStream[beginning - 1] !== '\r';
}

// Word may mark each row separately. Only the complete projection removes the
// table delimiters together with the last row. A single decision stays local.
function getProjectedTableSpans(body: IDocumentBody, view: DocumentReviewView) {
    if (!body.tables?.length || view === 'allMarkup') return;
    const groups = new Map<string, Array<IDocumentInsertRevision | IDocumentDeletedTableRowRevision>>();
    const projected = new Map<IDocumentRevision, IDocumentRevisionSpan[]>();
    for (const revision of Object.values(body.revisions ?? {})) {
        if (revision.kind !== (view === 'original' ? 'insert' : 'deleteTableRow') || !revision.tableRow) continue;
        const id = revision.tableRow.tableId;
        const group = groups.get(id) ?? [];
        group.push(revision);
        groups.set(id, group);
    }
    for (const group of groups.values()) {
        if (group.length < 2) continue;
        const combined = { ...group[0], spans: group.flatMap((revision) => revision.spans) };
        const spans = getRemovableInsertionSpans(body, combined);
        if (spans.length !== 1) continue;
        for (const revision of group) projected.set(revision, revision === group[0] ? spans : []);
    }
    return projected;
}

function orderedMoves(body: IDocumentBody, moveId?: string): string[][] {
    const revisions = body.revisions;
    if (!revisions || !Object.values(revisions).some((r) => r.moveId && (!moveId || r.moveId === moveId))) {
        return [];
    }
    const groups = new Map<string, string[]>();
    for (const id of getDocumentTrackedChangeIds(body)) {
        const name = revisions[id].moveId;
        if (!name || (moveId && name !== moveId)) {
            continue;
        }
        const ids = groups.get(name) ?? [];
        ids.push(id);
        groups.set(name, ids);
    }
    return Array.from(groups.values());
}

export function getDocumentMovedFormats(body: IDocumentBody, moveId?: string, formatId?: string) {
    const linked = Object.values(body.revisions ?? {}).some((r) =>
        r.moveId && (!moveId || r.moveId === moveId) && 'at' in r && r.sourceFormats?.some((part) => !formatId || part.revisionId === formatId));
    return getMovedFormats(body, linked ? orderedMoves(body, moveId) : []);
}

// Direct text deleted after a native move has no insertion ID. For Original
// view only, associate the owned portion with the same destination
// used by rejection. Keep the real deletion independent for later decisions.
function projectInteriorDeletions(body: IDocumentBody, groups: string[][], sizes?: Map<string, number>) {
    const { interior, extended } = getPendingMoveEdits(body, groups, !!sizes);
    if (!interior.size && !extended.size) {
        return body;
    }
    const revisions = { ...body.revisions };
    for (const [id, { start, end }] of extended) {
        const item = revisions[id];
        if (item.kind === 'insert') {
            revisions[id] = { ...item, spans: [{ start, end }] };
            sizes?.set(item.moveId!, Infinity);
        }
    }
    for (const [id, span] of interior) {
        const item = revisions[id];
        if (item.kind === 'delete' && span.sourceSpans) {
            revisions[id] = { ...item, sourceSpans: span.sourceSpans };
            sizes?.set(revisions[span.revisionId].moveId!, Infinity);
        }
    }
    return { ...body, revisions };
}

/** Resolve the same edited move fragments for Original view and rejection. */
export function getDocumentMoveRejectionBody(body: IDocumentBody, moveId?: string): IDocumentBody {
    const groups = orderedMoves(body, moveId);
    if (!groups.length) {
        return body;
    }
    const projected = moveId ? body : projectInteriorDeletions(body, groups);
    const restored = projectMovedFragments(projected, groups, getDocumentNestedInsertionContent(projected));
    if (moveId || !body.paragraphs) {
        return restored;
    }
    // Copy the moved style to the source before resetting a shared final
    // mark. The remaining text belongs to a new paragraph at the destination.
    const shared = new Set<number>();
    for (const group of groups) {
        for (const id of group) {
            const item = restored.revisions![id];
            if (item.kind === 'insertParagraphMark' && !item.moveRange && !item.source && item.spans.length === 1 &&
                isFinalParagraphMark(body, item.spans[0].start) && !removableSpans(restored, item, true).length) {
                shared.add(item.spans[0].start);
            }
        }
    }
    if (shared.size) {
        restored.paragraphs = body.paragraphs.map((p) => shared.has(p.startIndex)
            ? { startIndex: p.startIndex, paragraphId: p.paragraphId }
            : p);
    }
    return restored;
}

// Unchanged moves already contain their source text. Plain-text reads
// can skip projecting their runs and paragraph styles.
function projectOriginalText(body: IDocumentBody, ids: string[], start: number, end: number): IDocumentBody {
    const sizes = new Map<string, number>();
    const selected = new Set<string>();
    for (const key of ids) {
        const part = body.revisions![key];
        const id = part.moveId;
        if (!id || part.moveRange) {
            continue;
        }
        const size = sizes.get(id) ?? 0;
        if ('at' in part) {
            if (containsAnchor(part.at.offset, start, end, body.dataStream.length)) {
                selected.add(id);
            }
            sizes.set(id, size + part.fragment.dataStream.length);
        } else if (part.spans.length === 1) {
            sizes.set(id, size - (part.spans[0].end - part.spans[0].start));
        } else {
            sizes.set(id, Infinity);
        }
    }
    if (!selected.size) {
        return body;
    }
    const moves = orderedMoves(body);
    const projected = projectInteriorDeletions(body, moves, sizes);
    // Replacing an edge with equally many direct characters preserves the
    // length, but changes the text to restore at the source.
    for (const group of moves) {
        const id = body.revisions![group[0]].moveId!;
        if (selected.has(id) && sizes.get(id) === 0 && pairMove(body, group).every(({ source, target }) => {
            const span = target.spans[0];
            return span.end - span.start === source.fragment.dataStream.length &&
                body.dataStream.startsWith(source.fragment.dataStream, span.start);
        })) {
            selected.delete(id);
        }
    }
    if (!selected.size) {
        return body;
    }
    const groups = moves.filter(([first]) => selected.has(body.revisions![first].moveId!));
    return projectMovedFragments(projected, groups, getDocumentNestedInsertionContent(projected), { start, end });
}

// Rejecting a paragraph move can leave an independent deletion between CR and
// LF. Restore the final paragraph only when its text becomes visible, once for
// all siblings at this anchor. Never store the extra mark in a revision.
export function getRestoredDeletionFragment(body: IDocumentBody, id: string, deletion: IDocumentDeleteRevision, original = false) {
    const { fragment, at: { offset } } = deletion;
    if (offset < 1 || !isFinalParagraphMark(body, offset - 1) ||
        !(original ? hasDirectMoveText(deletion) : isPlainTextDeletion(deletion))) {
        return fragment;
    }
    return {
        ...fragment,
        dataStream: `${fragment.dataStream}\r`,
        paragraphs: [{ startIndex: fragment.dataStream.length, paragraphId: `para_${id}` }],
    };
}

/** Projects a slice of the current body, retaining the source offsets needed for hit testing. */
export function getDocumentReviewTextRuns(
    source: IDocumentBody,
    view: DocumentReviewView,
    start = 0,
    end = source.dataStream.length
): IDocumentReviewTextRun[] {
    const runs: IDocumentReviewTextRun[] = [];
    const boundaries: IReviewBoundary[] = [];
    const ids = Object.keys(source.revisions ?? {});
    const body = view === 'original' && ids.length ? projectOriginalText(source, ids, start, end) : source;
    if (body.revisions) {
        const tableSpans = getProjectedTableSpans(body, view);
        for (const id of ids) {
            const revision = body.revisions[id];
            if (revision.kind === 'format') {
                continue;
            }
            const structuralDeletion = revision.kind === 'deleteTableRow' || revision.kind === 'deleteTableCell';
            if (structuralDeletion ? view === 'original' : view === 'simpleMarkup' || view === 'current') continue;
            if ('spans' in revision) {
                const spans = tableSpans?.get(revision) ?? (view === 'original' || structuralDeletion
                    ? removableSpans(body, revision, view === 'original')
                    : revision.spans);
                for (const span of spans) {
                    if (Math.max(start, span.start) < Math.min(end, span.end)) {
                        boundaries.push({ offset: Math.max(start, span.start), edge: 'start', id, revision });
                        boundaries.push({ offset: Math.min(end, span.end), edge: 'end', id, revision });
                    }
                }
            } else if (containsAnchor(revision.at.offset, start, end, body.dataStream.length)) {
                boundaries.push({ offset: revision.at.offset, edge: 'deletion', id, revision });
            }
        }
        boundaries.sort(compareBoundaries);
    }

    let offset = start;
    const insertions = new Set<string>();
    let lastInsertion: string | undefined;
    let insertedRows = 0;
    function appendBody(until: number): void {
        if (until > offset && !((view === 'original' || view === 'current' || view === 'simpleMarkup') && insertions.size)) {
            runs.push({ source: 'body', revisionId: lastInsertion, start: offset, end: until, text: body.dataStream.slice(offset, until) });
        }
        offset = until;
    }
    for (const [index, boundary] of boundaries.entries()) {
        appendBody(boundary.offset);
        if (boundary.edge === 'end') {
            insertions.delete(boundary.id);
            if ('tableRow' in boundary.revision || 'tableCell' in boundary.revision) insertedRows--;
            if (lastInsertion === boundary.id) {
                lastInsertion = undefined;
                for (const id of insertions) lastInsertion = id;
            }
        } else if (boundary.edge === 'start') {
            if (!insertions.size && boundary.revision.kind === 'deleteTableCell' && (view === 'current' || view === 'simpleMarkup')) {
                const effect = getDeletedCellControlEffect(body, boundary.revision);
                if (effect?.replacement && effect.start === boundary.offset) {
                    const text = effect.replacement.dataStream;
                    runs.push({ source: 'fragment', revisionId: boundary.id, start: 0, end: text.length, text });
                }
            }
            insertions.add(boundary.id);
            lastInsertion = boundary.id;
            if ('tableRow' in boundary.revision || 'tableCell' in boundary.revision) insertedRows++;
        } else if ('fragment' in boundary.revision) {
            if (view === 'original' && insertedRows > 0) continue;
            const deletion = boundary.revision;
            const next = boundaries[index + 1];
            const fragment = next?.offset === boundary.offset && next.edge === 'deletion'
                ? deletion.fragment
                : getRestoredDeletionFragment(body, boundary.id, deletion, view === 'original');
            const text = fragment.dataStream;
            let from = 0;
            function appendFragment(until: number): void {
                if (until > from) {
                    const run: IDocumentReviewTextRun = {
                        source: 'fragment',
                        revisionId: boundary.id,
                        start: from,
                        end: until,
                        text: text.slice(from, until),
                    };
                    if (fragment !== deletion.fragment) {
                        run.fragment = fragment;
                    }
                    runs.push(run);
                }
            }
            if (view === 'original') {
                // A tracked deletion of someone else's pending insertion was absent from the original.
                for (const span of deletion.sourceSpans ?? []) {
                    if (Object.prototype.hasOwnProperty.call(body.revisions, span.revisionId)) {
                        appendFragment(span.start);
                        from = span.end;
                    }
                }
            }
            appendFragment(text.length);
        }
    }
    appendBody(end);
    return runs;
}

export function getDocumentReviewedText(body: IDocumentBody, view: 'current' | 'original', start = 0, end = body.dataStream.length): string {
    if (!body.revisions || (view === 'current' && !Object.values(body.revisions).some((r) => r.kind === 'deleteTableRow' || r.kind === 'deleteTableCell'))) return body.dataStream.slice(start, end);
    return getDocumentReviewTextRuns(body, view, start, end).map((run) => run.text).join('');
}

function findTrackedChangeBoundaries(body: IDocumentBody, start: number, end: number): IReviewBoundary[] {
    if (!body.revisions) return [];
    const matches: IReviewBoundary[] = [];
    const dependencies = new Map<string, IReviewBoundary>();
    // A fully hidden move can still have a live start before the deletion.
    // Both locations describe one endpoint. Keep the first one in the query.
    function includeAnchor(boundary: IReviewBoundary) {
        const previous = dependencies.get(boundary.id);
        if (!previous || compareBoundaries(boundary, previous) < 0) {
            dependencies.set(boundary.id, boundary);
        }
    }
    for (const [id, revision] of Object.entries(body.revisions)) {
        if ('spans' in revision) {
            const span = revision.spans.find((part) => start < part.end && (part.start < end || (start === end && start === part.start)));
            if (!span && !revision.spans.length && revision.kind === 'insert' && revision.moveStart !== undefined &&
                containsAnchor(revision.moveStart, start, end, body.dataStream.length)) {
                includeAnchor({ offset: revision.moveStart, edge: 'start', id, revision });
            }
            if (span) matches.push({ offset: Math.max(start, span.start), edge: 'start', id, revision });
        } else if (containsAnchor(revision.at.offset, start, end, body.dataStream.length)) {
            matches.push({ offset: revision.at.offset, edge: 'deletion', id, revision });
            for (const part of [...revision.sourceSpans ?? [], ...revision.sourceFormats ?? []]) {
                const id = part.revisionId;
                const owner = body.revisions[id];
                if (!owner || !('spans' in owner) || owner.spans.length) {
                    continue;
                }
                const boundary: IReviewBoundary = { offset: revision.at.offset, edge: 'start', id, revision: owner };
                if (owner.moveId && !owner.moveRange) {
                    boundary.coveredOrder = (revision.order ?? revision.source?.order ?? 0) + part.start;
                }
                includeAnchor(boundary);
            }
        }
    }
    for (const boundary of dependencies.values()) {
        matches.push(boundary);
    }
    return matches.sort(compareBoundaries);
}

export function getDocumentTrackedChangeIds(body: IDocumentBody, start = 0, end = body.dataStream.length): string[] {
    return findTrackedChangeBoundaries(body, start, end).map(({ id }) => id);
}

export function isFormattingOnInsertedText(insertion: IDocumentRevision, format: IDocumentRevision): boolean {
    return (insertion.kind === 'insert' || insertion.kind === 'insertParagraphMark') && format.kind === 'format' &&
        (format.target === 'textRun' || format.target === 'paragraph') &&
        insertion.spans.some((s) => format.spans.some((f) => s.start < f.end && f.start < s.end));
}

/** Reviewing code or result text can change the cached result shared by revisions of the same field. */
export function getFieldCodeReviewDependencies(body: IDocumentBody): ReadonlyMap<string, ReadonlySet<string>> {
    const changes = body.revisions ?? {};
    const codes = new Map<number, string[]>();
    for (const [id, revision] of Object.entries(changes)) {
        if (revision.kind !== 'format' || revision.target !== 'fieldCode' || !revision.spans.length) continue;
        const { start } = revision.spans[0];
        const ids = codes.get(start) ?? [];
        ids.push(id);
        codes.set(start, ids);
    }
    const related = new Map<string, Set<string>>();
    if (!codes.size) return related;
    for (const field of body.customRanges ?? []) {
        const owners = codes.get(field.startIndex);
        if (!owners || (field.rangeType !== CustomRangeType.FIELD && field.rangeType !== CustomRangeType.HYPERLINK)) continue;
        const members = getDocumentTrackedChangeIds(body, field.startIndex, field.endIndex + 1).filter((id) => {
            const revision = changes[id];
            if (owners.includes(id)) return true;
            if ('at' in revision) return revision.at.offset > field.startIndex && revision.at.offset <= field.endIndex;
            return revision.kind === 'insert' && revision.spans.every(({ start, end }) => start > field.startIndex && end <= field.endIndex);
        });
        for (const id of members) {
            const peers = related.get(id) ?? new Set<string>();
            for (const other of members) {
                if (other !== id) peers.add(other);
            }
            related.set(id, peers);
        }
    }
    return related;
}

/** Decisions can expose stored formatting or expand the last remaining row or cell to its owner. */
export function getDocumentReviewDecisionDependencies(body: IDocumentBody): ReadonlyMap<string, ReadonlySet<string>> {
    const related = new Map<string, Set<string>>();
    for (const [id, peers] of getFieldCodeReviewDependencies(body)) related.set(id, new Set(peers));
    function link(id: string, peer: string) {
        const list = related.get(id);
        if (list) list.add(peer);
        else related.set(id, new Set([peer]));
    }
    linkDuplicateTextFormats(body, link);
    const tables = new Map<string, string[]>();
    for (const [id, change] of Object.entries(body.revisions ?? {})) {
        if (change.kind === 'format') {
            // Rejecting a predecessor can expose its own baseline. Replay the
            // whole chain for this property, without pulling in unrelated edits.
            for (const property of change.properties) {
                let previous = property.previousRevisionId;
                if (!previous) continue;
                const visited = new Set([id]);
                while (previous && !visited.has(previous)) {
                    const peer: IDocumentRevision | undefined = body.revisions?.[previous];
                    if (peer?.kind !== 'format' || peer.target !== change.target) break;
                    visited.add(previous);
                    link(id, previous);
                    previous = peer.properties.find((p) => sameProperty(p, property))?.previousRevisionId;
                }
            }
        }
        if ('tableRow' in change || 'tableCell' in change) {
            const tableId = change.tableRow?.tableId ?? change.tableCell?.tableId;
            if (tableId) {
                const peers = tables.get(tableId) ?? [];
                for (const peer of peers) {
                    link(peer, id);
                    link(id, peer);
                }
                peers.push(id);
                tables.set(tableId, peers);
            }
        }
        if (!('at' in change)) continue;
        // A move decision releases the prefix without changing the peer's
        // authorship. Batch review must project this change on both replicas.
        for (const span of change.movePrefixes ?? []) {
            if (!body.revisions?.[span.revisionId]?.moveId) continue;
            link(id, span.revisionId);
            link(span.revisionId, id);
        }
        for (const span of change.sourceFormats ?? []) {
            if (body.revisions?.[span.revisionId]?.kind !== 'format') continue;
            link(id, span.revisionId);
            link(span.revisionId, id);
        }
    }
    return related;
}

function isAuthoredTextDeletion(revision: IDocumentRevision): revision is IDocumentDeleteRevision {
    return revision.kind === 'delete' && !revision.moveId && !!revision.author.id && !revision.source &&
        !revision.commentReferenceId && !revision.fragment.customBlocks?.length && !revision.fragment.customRanges?.length;
}

/** Word can split one deletion around a separately tracked, zero-width comment reference. */
function groupSplitWordDeletions(body: IDocumentBody, ids: string[], cards: Map<string, string[]>, decisions?: IDocumentReview['decisions']): void {
    const links = new Map<string, string>();
    for (const decision of Object.values(decisions ?? {})) {
        if (decision.enclosingDeletionIds && decision.result !== 'invalidated') {
            const [left, right] = decision.enclosingDeletionIds;
            if (body.revisions?.[left] && body.revisions[right]) links.set(right, left);
        }
    }
    let previous: IDocumentDeleteRevision | undefined;
    let group: string[] | undefined;
    let reference = false;
    for (const id of ids) {
        const item = body.revisions![id];
        if (item.kind !== 'delete' || !item.source?.id || item.moveId || item.previousFieldCache) {
            previous = undefined;
            continue;
        }
        const adjacent = previous && previous.at.offset === item.at.offset && previous.at.bias === item.at.bias &&
            previous.source?.part === item.source.part;
        if (item.commentReferenceId && !item.fragment.dataStream && adjacent) {
            reference = true;
            continue;
        }
        const linked = reference || (group && links.get(id) === group[group.length - 1]);
        if (adjacent && linked && previous && group && previous.date && previous.date === item.date &&
            previous.author.name === item.author.name && previous.author.id === item.author.id &&
            previous.source?.authorIndex === item.source.authorIndex && item.fragment.dataStream && !item.commentReferenceId) {
            group.push(id);
            cards.delete(id);
        } else {
            group = cards.get(id);
        }
        previous = item.fragment.dataStream && !item.commentReferenceId ? item : undefined;
        reference = false;
    }
}

/** Adjacent edits can share a review card while retaining their separate revision identities. */
export function getDocumentReviewCardGroups(body: IDocumentBody, decisions?: IDocumentReview['decisions']): ReadonlyMap<string, readonly string[]> {
    const ids = getDocumentTrackedChangeIds(body);
    const cards = new Map(ids.map((id) => [id, [id]]));
    const marks = new Set(body.customBlocks?.filter((block) => block.blockType === BlockType.ANNOTATION_REFERENCE).map((block) => block.startIndex));
    const deletions = new Map<number, IDocumentDeleteRevision[]>();
    let hasWordDeletion = false;
    let deletionCard: { id: string; revision: IDocumentDeleteRevision } | undefined;
    const insertions = ids.flatMap((id) => {
        const revision = body.revisions![id];
        if (revision.kind === 'delete' && revision.source?.id) hasWordDeletion = true;
        if (isAuthoredTextDeletion(revision)) {
            if (deletionCard && deletionCard.revision.author.id === revision.author.id &&
                deletionCard.revision.at.offset === revision.at.offset && deletionCard.revision.at.bias === revision.at.bias) {
                cards.get(deletionCard.id)!.push(id);
                cards.delete(id);
            } else {
                deletionCard = { id, revision };
            }
        } else {
            deletionCard = undefined;
        }
        if (!('spans' in revision)) {
            const at = revision.at.offset;
            if (!deletions.has(at)) deletions.set(at, []);
            deletions.get(at)!.push(revision);
            return [];
        }
        if (revision.kind === 'format' || revision.moveId || revision.tableRow || revision.tableCell || revision.spans.length !== 1) return [];
        const { start, end } = revision.spans[0];
        return [{
            id,
            start,
            end,
            source: revision.source,
            author: revision.author.id ?? revision.author.name,
            canGroup: revision.source ? revision.source.id != null : !!revision.author.id,
            marker: revision.kind === 'insert' && end === start + 1 && marks.has(start),
        }];
    });
    if (hasWordDeletion) groupSplitWordDeletions(body, ids, cards, decisions);
    for (let i = 0; i < insertions.length;) {
        let end = i + 1;
        while (end < insertions.length) {
            const previous = insertions[end - 1];
            const next = insertions[end];
            if (previous.end !== next.start || previous.author !== next.author) break;
            if (previous.source?.part !== next.source?.part) break;
            if (previous.source?.authorIndex !== undefined && next.source?.authorIndex !== undefined &&
                previous.source.authorIndex !== next.source.authorIndex) {
                break;
            }
            // A separate pending deletion separates the two insertions in Word's marked text.
            if (deletions.get(next.start)?.some((deletion) => {
                const spans = deletion.sourceSpans;
                return !spans?.length || spans[0].start !== 0 || spans[spans.length - 1].end !== deletion.fragment.dataStream.length ||
                    !spans.every((span, index) => (index === 0 || spans[index - 1].end === span.start) &&
                        (span.revisionId === previous.id || span.revisionId === next.id));
            })) {
                break;
            }
            end++;
        }
        const run = insertions.slice(i, end);
        if (run.some((item) => item.marker) || (run.length > 1 && run.every((item) => item.canGroup))) {
            if (run.some((item) => !item.marker)) {
                cards.set(run[0].id, run.map((item) => item.id));
                for (const item of run.slice(1)) cards.delete(item.id);
            } else {
                // Word exposes an otherwise empty mark separately only beside another author's insertion.
                const adjacent = insertions[i - 1]?.end === run[0].start || insertions[end]?.start === run[run.length - 1].end;
                if (!adjacent) {
                    for (const item of run) cards.delete(item.id);
                }
            }
        }
        i = end;
    }
    for (const [table, children] of getTableResizeGroups(body)) {
        if (cards.has(table) && children.every((id) => cards.has(id))) {
            cards.set(table, [table, ...children]);
            for (const id of children) cards.delete(id);
        }
    }
    return cards;
}

/** First selectable span or deletion anchor, including insertions now entirely inside a pending deletion. */
export function getDocumentTrackedChangeLocations(body: IDocumentBody): Array<{ revisionId: string; start: number; end: number }> {
    return findTrackedChangeBoundaries(body, 0, body.dataStream.length).map(({ id, offset, revision }) => ({
        revisionId: id,
        start: offset,
        end: 'spans' in revision ? revision.spans[0]?.end ?? offset : offset,
    }));
}

export interface IDocumentTrackedChangeLocation {
    segmentId: string;
    start: number;
    end: number;
    revision: IDocumentRevision;
    contentParts?: IDocumentRevisionContentPart[];
}

export interface IDocumentRevisionContentPart {
    body: IDocumentBody;
    start: number;
    end: number;
    deletionId?: string;
}

/** An insertion still owns its text inside a peer's pending deletion. */
export function getDocumentNestedInsertionContent(body: IDocumentBody): Map<IDocumentRevision, IDocumentRevisionContentPart[]> {
    const captured = new Map<string, Array<{ offset: number; part: IDocumentRevisionContentPart }>>();
    const deletions: Array<IReviewBoundary & { revision: IDocumentDeleteRevision }> = [];
    for (const [id, revision] of Object.entries(body.revisions ?? {})) {
        if ('at' in revision && (revision.sourceSpans?.length || revision.sourceFormats?.length)) {
            deletions.push({ id, revision, offset: revision.at.offset, edge: 'deletion' });
        }
    }
    for (const { id, revision, offset } of deletions.sort(compareBoundaries)) {
        for (const { revisionId, start, end } of [...revision.sourceSpans ?? [], ...revision.sourceFormats ?? []]) {
            const parts = captured.get(revisionId) ?? [];
            parts.push({ offset, part: { body: revision.fragment, start, end, deletionId: id } });
            captured.set(revisionId, parts);
        }
    }
    const result = new Map<IDocumentRevision, IDocumentRevisionContentPart[]>();
    for (const [id, deleted] of captured) {
        const insertion = body.revisions?.[id];
        if (!insertion || !('spans' in insertion)) continue;
        const parts: IDocumentRevisionContentPart[] = [];
        let index = 0;
        for (const span of insertion.spans) {
            let start = span.start;
            while (index < deleted.length && deleted[index].offset < span.end) {
                const { offset, part } = deleted[index++];
                if (start < offset) parts.push({ body, start, end: offset });
                parts.push(part);
                start = Math.max(start, offset);
            }
            if (start < span.end) parts.push({ body, start, end: span.end });
        }
        for (; index < deleted.length; index++) parts.push(deleted[index].part);
        result.set(insertion, parts);
    }
    return result;
}

/** Resolve an archived story with the same priority as the live document model. */
export function getDocumentReviewBody(snapshot: IDocumentData, segmentId: string): IDocumentBody | undefined {
    if (!segmentId) return snapshot.body;
    const drawingId = getDrawingTextId(snapshot, segmentId);
    if (drawingId) return snapshot.drawings?.[drawingId]?.textBox?.body;
    return (snapshot.headers?.[segmentId] ?? snapshot.footers?.[segmentId] ?? snapshot.notes?.[segmentId])?.body;
}

/** Review cards use document-wide IDs, while their positions belong to individual stories. */
export function getDocumentTrackedChangesById(snapshot: IDocumentData): ReadonlyMap<string, IDocumentTrackedChangeLocation> {
    const changes = new Map<string, IDocumentTrackedChangeLocation>();
    function addStory(segmentId: string, body?: IDocumentBody): void {
        if (!body?.revisions) return;
        const nested = getDocumentNestedInsertionContent(body);
        for (const { revisionId, start, end } of getDocumentTrackedChangeLocations(body)) {
            const revision = body.revisions[revisionId];
            const location: IDocumentTrackedChangeLocation = { segmentId, start, end, revision };
            const parts = nested.get(revision);
            if (parts) location.contentParts = parts;
            changes.set(revisionId, location);
        }
    }
    addStory('', snapshot.body);
    for (const stories of [snapshot.headers, snapshot.footers, snapshot.notes]) {
        for (const [segmentId, story] of Object.entries(stories ?? {})) addStory(segmentId, story.body);
    }
    for (const drawing of Object.values(snapshot.drawings ?? {})) {
        const segmentId = getDrawingTextSegmentId(drawing.drawingId);
        if (drawing.textBox && getDrawingTextId(snapshot, segmentId)) addStory(segmentId, drawing.textBox.body);
    }
    return changes;
}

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

import type { IDocumentBody, IDocumentData, IDocumentDeletedTableCellRevision, IDocumentDeletedTableRowRevision, IDocumentDeleteRevision, IDocumentInsertRevision, IDocumentRevision, IDocumentRevisionSpan } from '../../types/interfaces/i-document-data';
import { binSearchFirstGreaterThanTarget } from '../../shared/array-search';
import { BlockType, CustomRangeType } from '../../types/interfaces/i-document-data';
import { getDrawingTextSegmentId } from './drawing-text';
import { getDeletedCellControlEffect, getTableFormatPositions, getTableResizeGroups } from './text-x/table-format-revision';
import { DataStreamTreeTokenType } from './types';

export type DocumentReviewView = 'allMarkup' | 'simpleMarkup' | 'current' | 'original';

/** Minimum writer for this snapshot, including imports produced before the requirement was persisted. */
export type DocumentReviewSchema = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export function maxDocumentReviewSchema(...versions: DocumentReviewSchema[]): DocumentReviewSchema {
    return versions.reduce<DocumentReviewSchema>((max, version) => version > max ? version : max, 0);
}

function isNoteReference(range: { rangeType: number }): boolean {
    return range.rangeType === CustomRangeType.FOOTNOTE || range.rangeType === CustomRangeType.ENDNOTE;
}

function containsReviewMarker(spans: IDocumentRevisionSpan[], markers: number[] | undefined): boolean {
    if (!markers?.length) return false;
    return spans.some(({ start, end }) => {
        const marker = markers[binSearchFirstGreaterThanTarget(markers, start - 1)];
        return start <= marker && marker < end;
    });
}

export function getDocumentReviewSchema(doc: Partial<IDocumentData>): DocumentReviewSchema {
    const review = doc.review;
    if (review?.schemaVersion === 9) return 9;
    if (review && ![1, 2, 3, 4, 5, 6, 7, 8].includes(review.schemaVersion)) throw new Error('Unsupported document review schema.');
    const bodies: Array<IDocumentBody | undefined> = [doc.body, ...[doc.headers, doc.footers, doc.notes].flatMap((group) =>
        Object.values(group ?? {}).map((story) => story.body)), ...Object.values(doc.drawings ?? {}).map((drawing) => drawing.textBox?.body)];
    if (bodies.some((body) => Object.values(body?.revisions ?? {}).some((r) => r.moveRange))) return 9;
    if (review?.schemaVersion === 8) return 8;
    if (bodies.some((body) => Object.values(body?.revisions ?? {}).some((r) =>
        ('tableCell' in r && r.tableCell?.controlContents) ||
        (r.kind === 'format' && r.target === 'tableCell' && r.properties.some((p) => p.key === 'rowSpan'))))) {
        return 8;
    }
    if (review?.schemaVersion === 7) return 7;
    if (bodies.some((body) => Object.values(body?.revisions ?? {}).some((r) => r.kind === 'deleteTableCell' || (r.kind === 'insert' && r.tableCell) ||
        (r.kind === 'format' && r.properties.some((p) => (r.target === 'fieldCode' && p.key === 'originalNumber') || (r.target === 'tableCell' && p.key === 'columnSpan')))))) {
        return 7;
    }
    if (review?.schemaVersion === 6 || bodies.some((body) => Object.values(body?.revisions ?? {}).some((revision) => revision.kind === 'format' && revision.target === 'fieldCode'))) return 6;
    if (review?.schemaVersion === 5) return 5;
    if (bodies.some((body) => Object.values(body?.revisions ?? {}).some((revision) => revision.moveId || revision.kind === 'deleteTableRow'))) return 5;
    if (review?.schemaVersion === 4) return 4;
    if (Object.values(doc.drawings ?? {}).some((drawing) => drawing.textBox?.body.revisions)) return 4;
    if (review?.schemaVersion === 3) return 3;
    let minimum: DocumentReviewSchema = review?.schemaVersion ?? 0;
    if (Object.values(review?.decisions ?? {}).some((entry) => entry.commentReferenceId || entry.commentReferenceSourceId || entry.groupRevisionIds)) minimum = 2;
    for (const body of bodies) {
        if (!body?.revisions) continue;
        const revisions = Object.values(body.revisions);
        if (revisions.some((rev) => rev.kind === 'format' || ('tableRow' in rev && rev.tableRow) || ('sourceFormats' in rev && rev.sourceFormats?.length))) return 3;
        // Resolving a note reference may also retain or remove its separate document story.
        const noteOffsets = body.customRanges?.filter(isNoteReference).map((range) => range.startIndex).sort((a, b) => a - b);
        if (revisions.some((rev) => 'spans' in rev
            ? containsReviewMarker(rev.spans, noteOffsets)
            : rev.fragment.customRanges?.some(isNoteReference))) {
            return 3;
        }
        if (minimum === 2) continue;
        const markers = body.customBlocks?.filter((block) => block.blockType === BlockType.ANNOTATION_REFERENCE)
            .map((block) => block.startIndex)
            .sort((left, right) => left - right);
        if (revisions.some((revision) => 'spans' in revision
            ? containsReviewMarker(revision.spans, markers)
            : revision.commentReferenceId || revision.fragment.customBlocks?.some((block) => block.blockType === BlockType.ANNOTATION_REFERENCE))) {
            minimum = 2;
        } else {
            minimum = 1;
        }
    }
    return minimum;
}

/** Restoring historical content preserves the current writer requirement and the restored review history. */
export function preserveDocumentReviewSchema(restored: IDocumentData, previous: DocumentReviewSchema, restoringVersion = false): void {
    const incoming = getDocumentReviewSchema(restored);
    const required = maxDocumentReviewSchema(previous, incoming);
    // Pending revisions already carry their required version. Materializing an empty review
    // container on reload changes the JSON path of the next decision for connected peers.
    if (required >= 2 && (previous > incoming || (restoringVersion && restored.review?.schemaVersion !== required))) {
        restored.review = { ...restored.review, schemaVersion: required as Exclude<DocumentReviewSchema, 0 | 1> };
    }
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
}

interface IReviewBoundary {
    offset: number;
    edge: 'start' | 'end' | 'deletion';
    id: string;
    revision: IDocumentRevision;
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
    const aOrder = ('at' in a.revision ? a.revision.order : undefined) ?? a.revision.source?.order ?? 0;
    const bOrder = ('at' in b.revision ? b.revision.order : undefined) ?? b.revision.source?.order ?? 0;
    const order = aOrder - bOrder;
    if (order || a.id === b.id) return order;
    return a.id < b.id ? -1 : 1;
}

/** The text removed by rejecting an insertion, excluding the required story terminator. */
export function getRemovableInsertionSpans(body: IDocumentBody, revision: IDocumentInsertRevision | IDocumentDeletedTableRowRevision | IDocumentDeletedTableCellRevision): IDocumentRevisionSpan[] {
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
        return [{ start: range.startIndex, end: separator ? end + 1 : end }];
    }
    if (revision.kind !== 'insertParagraphMark') return revision.spans;
    // Both stories and table cells keep their final paragraph when its insertion mark is rejected.
    return revision.spans.filter(({ start, end }) => {
        if (end !== start + 1 || !body.dataStream.startsWith('\r\n', start) ||
            (start + 2 !== body.dataStream.length && body.dataStream[start + 2] !== DataStreamTreeTokenType.TABLE_CELL_END)) {
            return true;
        }
        if (!revision.moveId) return false;
        // Rejecting a whole move also removes its text. The preceding paragraph can then terminate the story.
        const parts = Object.values(body.revisions ?? {}).flatMap((part) =>
            part.moveId === revision.moveId && part.kind === 'insert' ? part.spans : []).sort((a, b) => b.end - a.end);
        let beginning = start;
        for (const span of parts) {
            if (span.end === beginning) beginning = span.start;
        }
        return beginning > 0 && body.dataStream[beginning - 1] === '\r';
    });
}

/** Projects a slice of the current body, retaining the source offsets needed for hit testing. */
export function getDocumentReviewTextRuns(
    body: IDocumentBody,
    view: DocumentReviewView,
    start = 0,
    end = body.dataStream.length
): IDocumentReviewTextRun[] {
    const runs: IDocumentReviewTextRun[] = [];
    const boundaries: IReviewBoundary[] = [];
    if (body.revisions) {
        for (const [id, revision] of Object.entries(body.revisions)) {
            if (revision.kind === 'format') continue;
            const structuralDeletion = revision.kind === 'deleteTableRow' || revision.kind === 'deleteTableCell';
            if (structuralDeletion ? view === 'original' : view === 'simpleMarkup' || view === 'current') continue;
            if ('spans' in revision) {
                const spans = view === 'original' || structuralDeletion ? getRemovableInsertionSpans(body, revision) : revision.spans;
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
    for (const boundary of boundaries) {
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
            const text = deletion.fragment.dataStream;
            let from = 0;
            function appendFragment(until: number): void {
                if (until > from) {
                    runs.push({ source: 'fragment', revisionId: boundary.id, start: from, end: until, text: text.slice(from, until) });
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
    const dependencies = new Map<string, number>();
    for (const [id, revision] of Object.entries(body.revisions)) {
        if ('spans' in revision) {
            const span = revision.spans.find((part) => start < part.end && (part.start < end || (start === end && start === part.start)));
            if (span) matches.push({ offset: Math.max(start, span.start), edge: 'start', id, revision });
        } else if (containsAnchor(revision.at.offset, start, end, body.dataStream.length)) {
            matches.push({ offset: revision.at.offset, edge: 'deletion', id, revision });
            for (const { revisionId } of [...revision.sourceSpans ?? [], ...revision.sourceFormats ?? []]) {
                const previous = dependencies.get(revisionId);
                dependencies.set(revisionId, Math.min(previous ?? revision.at.offset, revision.at.offset));
            }
        }
    }
    for (const [id, offset] of dependencies) {
        const revision = body.revisions[id];
        if (revision && 'spans' in revision && revision.spans.length === 0) {
            matches.push({ offset, edge: 'start', id, revision });
        }
    }
    return matches.sort(compareBoundaries);
}

export function getDocumentTrackedChangeIds(body: IDocumentBody, start = 0, end = body.dataStream.length): string[] {
    return findTrackedChangeBoundaries(body, start, end).map(({ id }) => id);
}

export function isFormattingOnInsertedText(insertion: IDocumentRevision, format: IDocumentRevision): boolean {
    return insertion.kind === 'insert' && format.kind === 'format' && format.target === 'textRun' &&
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

/** A decision can change the visible location of formatting held inside deleted content. */
export function getDocumentReviewDecisionDependencies(body: IDocumentBody): ReadonlyMap<string, ReadonlySet<string>> {
    const related = new Map<string, Set<string>>();
    for (const [id, peers] of getFieldCodeReviewDependencies(body)) related.set(id, new Set(peers));
    function link(id: string, peer: string) {
        const list = related.get(id);
        if (list) list.add(peer);
        else related.set(id, new Set([peer]));
    }
    for (const [id, change] of Object.entries(body.revisions ?? {})) {
        if (!('at' in change)) continue;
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

/** Adjacent edits can share a review card while retaining their separate revision identities. */
export function getDocumentReviewCardGroups(body: IDocumentBody): ReadonlyMap<string, readonly string[]> {
    const ids = getDocumentTrackedChangeIds(body);
    const cards = new Map(ids.map((id) => [id, [id]]));
    const marks = new Set(body.customBlocks?.filter((block) => block.blockType === BlockType.ANNOTATION_REFERENCE).map((block) => block.startIndex));
    const deletions = new Map<number, IDocumentDeleteRevision[]>();
    let deletionCard: { id: string; revision: IDocumentDeleteRevision } | undefined;
    const insertions = ids.flatMap((id) => {
        const revision = body.revisions![id];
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
        if (drawing.textBox) addStory(getDrawingTextSegmentId(drawing.drawingId), drawing.textBox.body);
    }
    return changes;
}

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
    DocumentDataModel,
    IDocumentBody,
    IDocumentDeletedTableRowRevision,
    IDocumentInsertRevision,
    IDocumentRevision,
    IDocumentRevisionAuthor,
    ITableRow,
    JSONXActions,
    TextXAction,
} from '@univerjs/core';
import {
    captureDocumentRevisionAnchors,
    getRichTextEditPath,
    getTableFormatPositions,
    JSON1,
    JSONX,
    PRESERVE_INSERTED_PARAGRAPH_IDS,
    projectRemovedTableCell,
    TextX,
    TextXActionType,
    DataStreamTreeTokenType as Token,
    Tools,
    withoutRevisionUpdates,
} from '@univerjs/core';

function isEmptyRowContent(body: IDocumentBody, cells: number, count: number): boolean {
    if (PRESERVE_INSERTED_PARAGRAPH_IDS in body && body[PRESERVE_INSERTED_PARAGRAPH_IDS] !== true) return false;
    if (Object.keys(body).some((key) => !['dataStream', 'paragraphs', 'sectionBreaks', PRESERVE_INSERTED_PARAGRAPH_IDS].includes(key))) return false;
    const cell = `${Token.TABLE_CELL_START}\r\n${Token.TABLE_CELL_END}`;
    const row = Token.TABLE_ROW_START + cell.repeat(cells) + Token.TABLE_ROW_END;
    if (!cells || row.length * count !== body.dataStream.length || row.repeat(count) !== body.dataStream) return false;
    const paragraphs = body.paragraphs ?? [];
    const sections = body.sectionBreaks ?? [];
    if (paragraphs.length !== cells * count || sections.length !== paragraphs.length) return false;
    const ids = new Set<string>();
    return paragraphs.every((p, index) => {
        const s = sections[index];
        const start = Math.floor(index / cells) * row.length + 2 + (index % cells) * cell.length;
        if (p.startIndex !== start || s.startIndex !== start + 1 || !p.paragraphId || !s.sectionId ||
            ids.has(p.paragraphId) || ids.has(s.sectionId) || p.paragraphId === s.sectionId ||
            Object.keys(p).length !== 2 || Object.keys(s).length !== 2) {
            return false;
        }
        ids.add(p.paragraphId);
        ids.add(s.sectionId);
        return true;
    });
}

/** The table ribbon inserts complete rows with one TextX edit and corresponding row sources. */
export function getInsertedTableRows(document: DocumentDataModel, segmentId: string, actions: JSONXActions) {
    const snapshot = document.getSnapshot();
    const body = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    if (!actions || !body?.tables?.length) return;
    const notes = snapshot.notes?.[segmentId];
    const tables = notes ? notes.tableSource : snapshot.tableSource;
    if (!tables) return;
    const tablePath = notes ? ['notes', segmentId, 'tableSource'] : ['tableSource'];
    const textPath = getRichTextEditPath(document, segmentId);
    const inserted = new Map<number, ITableRow>();
    let tableId: string | undefined;
    let edit: TextXAction[] | undefined;
    let valid = true;
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, (component) => {
        const path = cursor.getPath();
        if (Tools.diffValue(path, textPath) && component.et === TextX.id && Array.isArray(component.e)) {
            edit = withoutRevisionUpdates(component.e);
            return;
        }
        const [id, key, index] = path.slice(tablePath.length);
        if (path.length !== tablePath.length + 3 || !tablePath.every((k, i) => path[i] === k) || typeof id !== 'string' ||
            !Object.prototype.hasOwnProperty.call(tables, id) || (tableId !== undefined && id !== tableId) || key !== 'tableRows' ||
            !Number.isSafeInteger(index) || typeof index !== 'number' || index < 0 || Object.keys(component).length !== 1 || !component.i) {
            valid = false;
            return;
        }
        tableId = id;
        inserted.set(index, component.i as unknown as ITableRow);
    });
    if (!valid || !tableId || !edit || !inserted.size) return;
    const rows = getTableFormatPositions(body, tableId)?.rows;
    const table = tables[tableId];
    if (!rows?.length || rows.length !== table.tableRows.length) return;
    const first = Math.min(...inserted.keys());
    if (first > rows.length) return;
    const position = first === rows.length ? rows[first - 1].end : rows[first].start;
    const adjacent = [table.tableRows[first - 1], table.tableRows[first]].filter(Boolean);
    // Imported horizontal merges can represent several grid columns with one
    // physical cell. The body must contain one empty cell per physical cell.
    const cellCount = inserted.get(first)?.tableCells?.length;
    if (!cellCount) return;
    const json = JSONX.getInstance();
    let metadata: JSONXActions = null;
    for (let index = first; index < first + inserted.size; index++) {
        const row = inserted.get(index);
        if (!row || !adjacent.some((r) => Tools.diffValue(r, row)) || row.tableCells.length !== cellCount ||
            row.tableCells.some((c) => !Number.isSafeInteger(c.columnSpan ?? 1) || (c.columnSpan ?? 1) < 1 ||
                (c.rowSpan ?? 1) !== 1 || 'docxVerticalMerge' in c) ||
            row.tableCells.reduce((width, cell) => width + (cell.columnSpan ?? 1), 0) !== table.tableColumns.length) {
            return;
        }
        metadata = JSONX.compose(metadata, json.insertOp([...tablePath, tableId, 'tableRows', index], row));
    }
    const [retain, insert] = edit;
    if (edit.length !== 2 || retain.t !== TextXActionType.RETAIN || retain.len !== position || Object.keys(retain).length !== 2 ||
        insert.t !== TextXActionType.INSERT || Object.keys(insert).some((key) => !['t', 'len', 'body'].includes(key)) || insert.len !== insert.body.dataStream.length ||
        !isEmptyRowContent(insert.body, cellCount, inserted.size)) {
        return;
    }
    const occupied = new Set([...(body.paragraphs ?? []).map((p) => p.paragraphId), ...(body.sectionBreaks ?? []).map((s) => s.sectionId)]);
    if (insert.body.paragraphs!.some((p) => occupied.has(p.paragraphId)) || insert.body.sectionBreaks!.some((s) => occupied.has(s.sectionId))) return;
    const step = insert.len / inserted.size;
    const starts = Array.from({ length: inserted.size }, (_, i) => position + step * i);
    return { body, tableId, textPath, metadata, edit, starts, marks: insert.body.paragraphs!.map((p) => position + p.startIndex) };
}

export function trackInsertedRows(change: NonNullable<ReturnType<typeof getInsertedTableRows>>, author: IDocumentRevisionAuthor, date: string, createId: () => string): JSONXActions {
    const used = new Set(Object.keys(change.body.revisions ?? {}));
    function insert(revision: IDocumentInsertRevision) {
        const revisionId = createId();
        if (!revisionId || used.has(revisionId)) throw new Error('Duplicate row revision identity.');
        used.add(revisionId);
        return { revisionId, revision };
    }
    const updates = change.starts.map((start) => insert({ kind: 'insert', author, date, tableRow: { tableId: change.tableId }, spans: [{ start, end: start + 1 }] }));
    for (const start of change.marks) {
        updates.push(insert({ kind: 'insertParagraphMark', author, date, spans: [{ start, end: start + 1 }] }));
    }
    const edit = captureDocumentRevisionAnchors(change.body, [...change.edit, { t: TextXActionType.RETAIN, len: 0, revisionUpdates: updates }]);
    return JSONX.compose(change.metadata, JSONX.getInstance().editOp(edit, change.textPath));
}

export function removeRevisedRows(document: DocumentDataModel, segmentId: string, revisions: readonly IDocumentRevision[]): JSONXActions {
    if (!revisions.length) return null;
    const snapshot = document.getSnapshot();
    const body = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    if (!body) throw new Error('Missing revised table row.');
    const note = snapshot.notes?.[segmentId];
    const tables = new Map<string, Set<number>>();
    for (const revision of revisions) {
        if ((revision.kind !== 'insert' && revision.kind !== 'deleteTableRow') || !revision.tableRow) throw new Error('Missing revised table row.');
        const id = revision.tableRow.tableId;
        const anchors = tables.get(id) ?? new Set<number>();
        revision.spans.forEach((span) => anchors.add(span.start));
        tables.set(id, anchors);
    }
    const json = JSONX.getInstance();
    let result: JSONXActions = null;
    for (const [id, anchors] of tables) {
        const table = (note ? note.tableSource : snapshot.tableSource)?.[id];
        const rows = getTableFormatPositions(body, id)?.rows;
        if (!table || !rows) throw new Error('Missing revised table row.');
        const indexes = rows.flatMap((row, i) => anchors.has(row.start) ? [i] : []).reverse();
        if (indexes.length !== anchors.size) throw new Error('Missing revised table row.');
        const path = note ? ['notes', segmentId, 'tableSource', id] : ['tableSource', id];
        if (indexes.length === rows.length) {
            result = JSONX.compose(result, json.removeOp(path, table));
        } else {
            for (const i of indexes) result = JSONX.compose(result, json.removeOp([...path, 'tableRows', i], table.tableRows[i]));
        }
    }
    return result;
}

export function removeRevisedCell(document: DocumentDataModel, segmentId: string, id: string, anchor: number, count = 1): JSONXActions {
    const snapshot = document.getSnapshot();
    const note = snapshot.notes?.[segmentId];
    const table = (note ?? snapshot).tableSource?.[id];
    const body = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    const positions = body && getTableFormatPositions(body, id);
    if (!positions || !table) throw new Error('Missing revised table cell.');
    const row = positions.rows.findIndex((r) => r.cells.includes(anchor));
    const cell = positions.rows[row]?.cells.indexOf(anchor) ?? -1;
    if (cell < 0) throw new Error('Missing revised table cell.');
    let next = projectRemovedTableCell(table, positions, anchor);
    if (count === 2 && next) {
        const remaining = positions.rows.map((r, i) => i === row ? { ...r, cells: r.cells.filter((_, j) => j !== cell) } : r);
        next = projectRemovedTableCell(next, { ...positions, rows: remaining }, remaining[row].cells[cell]);
    }
    const path = note ? ['notes', segmentId, 'tableSource', id] : ['tableSource', id];
    const json = JSONX.getInstance();
    if (!next) return json.removeOp(path, table);
    let actions: JSONXActions = null;
    function change(keys: (string | number)[], from: unknown, to: unknown) {
        if (Tools.diffValue(from, to)) return;
        const target = [...path, ...keys];
        const op = to === undefined ? json.removeOp(target, from) : from === undefined ? json.insertOp(target, to) : json.replaceOp(target, from, to);
        actions = JSONX.compose(actions, op);
    }
    const removeRow = table.tableRows[row].tableCells.length === count;
    change(['tableColumns'], table.tableColumns, next.tableColumns);
    change(['size'], table.size, next.size);
    // Remove the structural owner last. All property paths below still use the old ordinals.
    table.tableRows.forEach((oldRow, r) => {
        if (r === row && removeRow) return;
        const newRow = next.tableRows[r - Number(removeRow && r > row)];
        for (const key of ['gridBefore', 'gridAfter', 'widthBefore', 'widthAfter'] as const) change(['tableRows', r, key], oldRow[key], newRow[key]);
        oldRow.tableCells.forEach((oldCell, c) => {
            if (r === row && c >= cell && c < cell + count) return;
            const newCell = newRow.tableCells[c - (r === row && c > cell ? count : 0)];
            for (const key of ['columnSpan', 'size', 'sourceCellWidth'] as const) {
                change(['tableRows', r, 'tableCells', c, key], oldCell[key], newCell[key]);
            }
        });
    });
    if (removeRow) {
        change(['tableRows', row], table.tableRows[row], undefined);
    } else {
        for (let c = cell + count - 1; c >= cell; c--) change(['tableRows', row, 'tableCells', c], table.tableRows[row].tableCells[c], undefined);
    }
    return actions;
}

/** Row removals leave the original cells available until the reviewer accepts the proposal. */
export function deletedRowRequest(document: DocumentDataModel, segmentId: string, actions: JSONXActions) {
    const body = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    if (!actions || !body?.tables?.length) return;
    const note = document.getSnapshot().notes?.[segmentId];
    const tables = (note ?? document.getSnapshot()).tableSource;
    const prefix = note ? ['notes', segmentId, 'tableSource'] : ['tableSource'];
    const textPath = getRichTextEditPath(document, segmentId);
    const positions: number[] = [];
    let whole = false;
    let valid = true;
    let tableId: string | undefined;
    let edit: TextXAction[] | undefined;
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, (component) => {
        const path = cursor.getPath();
        if (Tools.diffValue(path, textPath) && component.et === TextX.id && Array.isArray(component.e)) {
            edit = component.e;
            return;
        }
        if (!prefix.every((key, i) => path[i] === key) || Object.keys(component).length !== 1 || !('r' in component)) {
            valid = false;
            return;
        }
        const [id, key, index] = path.slice(prefix.length);
        if (typeof id !== 'string' || (tableId !== undefined && id !== tableId) || !tables || !Object.prototype.hasOwnProperty.call(tables, id)) {
            valid = false;
            return;
        }
        tableId = id;
        if (path.length === prefix.length + 1) whole = true;
        else if (key === 'tableRows' && path.length === prefix.length + 3 && typeof index === 'number') positions.push(index);
        else valid = false;
    });
    if (!valid || !tableId || !edit) return;
    const range = body.tables.find((t) => t.tableId === tableId);
    const rows = getTableFormatPositions(body, tableId)?.rows;
    if (!rows || !range) return;
    const selected = whole ? rows : positions.sort((a, b) => a - b).map((index) => rows[index]);
    if (!selected.length || selected.some((row, i) => !row || (i > 0 && row.start !== selected[i - 1].end))) return;
    const start = whole ? range.startIndex : selected[0].start;
    const end = whole ? range.endIndex : selected[selected.length - 1].end;
    const actual = edit.filter((a) => a.len > 0);
    if (start && (actual.shift()?.t !== TextXActionType.RETAIN || edit[0].len !== start)) return;
    if (actual.length !== 1 || actual[0].t !== TextXActionType.DELETE || actual[0].len !== end - start) return;
    return { tableId, starts: selected.map((r) => r.start) };
}

export function trackDeletedRows(document: DocumentDataModel, segmentId: string, tableId: string, starts: number[], author: IDocumentRevisionAuthor, date: string, revisionId: string): JSONXActions {
    const body = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    const rows = body && getTableFormatPositions(body, tableId)?.rows;
    const source = (document.getSnapshot().notes?.[segmentId] ?? document.getSnapshot()).tableSource?.[tableId];
    if (!body || !source || !rows || !revisionId || !starts.length || Object.prototype.hasOwnProperty.call(body.revisions ?? {}, revisionId)) throw new Error('Missing table row.');
    const first = rows.findIndex((r) => r.start === starts[0]);
    if (first < 0 || !starts.every((start, i) => rows[first + i]?.start === start)) throw new Error('Stale table row selection.');
    const selected = new Set(starts);
    if (Object.values(body.revisions ?? {}).some((r) => 'tableRow' in r && r.tableRow?.tableId === tableId && r.spans.some((a) => selected.has(a.start)))) {
        throw new Error('Review the pending row operation first.');
    }
    for (let i = 0; i < source.tableRows.length; i++) {
        for (const cell of source.tableRows[i].tableCells) {
            const end = i + (cell.rowSpan ?? 1);
            if (end > i + 1 && ((i < first && end > first) || (i < first + starts.length && end > first + starts.length))) {
                throw new Error('The selection crosses a vertically merged cell.');
            }
        }
    }
    const revision: IDocumentDeletedTableRowRevision = {
        kind: 'deleteTableRow',
        author,
        date,
        tableRow: { tableId },
        spans: starts.map((start) => ({ start, end: start + 1 })),
    };
    return JSONX.getInstance().editOp(
        [{ t: TextXActionType.RETAIN, len: 0, revisionUpdates: [{ revisionId, revision }] }],
        getRichTextEditPath(document, segmentId)
    );
}

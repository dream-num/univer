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
    IDocumentDeletedTableCellRevision,
    IDocumentFormatRevision,
    ITable,
    ITableColumn,
    ITables,
    IWidthInTableSize,
} from '../../../types/interfaces/i-document-data';
import type { IRetainAction } from './action-types';
import { Tools } from '../../../shared/tools';
import { CustomRangeType, NumberUnitType, TableSizeType } from '../../../types/interfaces/i-document-data';
import { DataStreamTreeTokenType as Token } from '../types';

export type TableFormatTarget = 'table' | 'tableGrid' | 'tableRow' | 'tableCell';
type TableFormat = IDocumentFormatRevision & { target: TableFormatTarget; tableId: string };
type Property = IDocumentFormatRevision['properties'][number];

const tableKeys: Record<TableFormatTarget, ReadonlySet<string>> = {
    table: new Set(['styleId', 'align', 'indent', 'textWrap', 'position', 'dist', 'size', 'directTableWidth', 'sourceSize', 'cellMargin', 'cellSpacing', 'borderDefaults', 'layout', 'overlap', 'description']),
    tableGrid: new Set(['tableColumns']),
    tableRow: new Set(['cellSpacing', 'defaultCellSpacing', 'preferredTableWidth', 'cellMargin', 'borderDefaults', 'trHeight', 'repeatHeaderRow', 'cantSplit', 'widthBefore', 'widthAfter']),
    tableCell: new Set(['margin', 'backgroundColor', 'borderLeft', 'borderRight', 'borderTop', 'borderBottom', 'size', 'tcWidthType', 'tcFitText', 'tcHideMark', 'textDirection', 'vAlign']),
};

export function isTableFormatRevision(revision: IDocumentFormatRevision): revision is TableFormat {
    return typeof revision.tableId === 'string' && revision.tableId.length > 0 && Object.prototype.hasOwnProperty.call(tableKeys, revision.target);
}

export function isTableFormatProperty(target: TableFormatTarget, key: string): boolean {
    return tableKeys[target].has(key);
}

export interface ITableFormatPositions {
    table: number;
    rows: Array<{ start: number; end: number; cells: number[] }>;
}

/** Row and cell ordinals count only this table's tokens. Nested tables have separate identities. */
export function getTableFormatPositions(body: IDocumentBody, id: string): ITableFormatPositions | undefined {
    const ref = body.tables?.find((entry) => entry.tableId === id);
    if (!ref || body.dataStream[ref.startIndex] !== Token.TABLE_START || body.dataStream[ref.endIndex - 1] !== Token.TABLE_END) return;
    const rows: ITableFormatPositions['rows'] = [];
    let depth = 0;
    for (let index = ref.startIndex; index < ref.endIndex; index++) {
        const token = body.dataStream[index];
        if (token === Token.TABLE_START) depth++;
        else if (token === Token.TABLE_END) depth--;
        else if (depth === 1 && token === Token.TABLE_ROW_START) rows.push({ start: index, end: index, cells: [] });
        else if (depth === 1 && token === Token.TABLE_ROW_END && rows.length) rows[rows.length - 1].end = index + 1;
        else if (depth === 1 && token === Token.TABLE_CELL_START) rows[rows.length - 1]?.cells.push(index);
    }
    return { table: ref.startIndex, rows };
}

/**
 * A revised cell control can own the last paragraph mark as well as its text.
 * Word removes the adjoining empty cell at an interior boundary. At a row end,
 * the cell survives with the control's default rich-text placeholder.
 */
export function getDeletedCellControlEffect(body: IDocumentBody, revision: IDocumentDeletedTableCellRevision): {
    start: number;
    end: number;
    removeCells: number;
    replacement?: IDocumentBody;
    rangeUpdates?: IRetainAction['rangeUpdates'];
} | undefined {
    if (!revision.tableCell.controlContents || !revision.source) return;
    const start = revision.spans[0]?.start;
    const table = body.tables?.find((t) => t.tableId === revision.tableCell.tableId);
    const positions = getTableFormatPositions(body, revision.tableCell.tableId);
    const row = positions?.rows.find((r) => r.cells.includes(start));
    if (!row || !table || !positions || row.cells.length < 2) return;
    const index = row.cells.indexOf(start);
    const next = row.cells[index + 1];
    const end = next ?? row.end - 1;
    const controls = body.customRanges?.filter((r) => r.startIndex >= start && r.startIndex < end) ?? [];
    const cell = controls.find((r) => r.properties?.placement === 'cell' && r.startIndex === start && r.endIndex === end - 1);
    const inline = controls.find((r) => r.properties?.placement === 'inline');
    const block = controls.find((r) => r.properties?.placement === 'block');
    if (!cell || !inline || !block || controls.length !== 3 || !controls.every((r) =>
        r.rangeType === CustomRangeType.SDT && r.properties?.kind === 'richText' && !r.properties.lock &&
        !r.properties.dataBinding && !r.properties.placeholder)) {
        return;
    }
    const hasPeer = (lo: number, hi: number) => Object.values(body.revisions ?? {}).some((r) => r !== revision &&
        ('at' in r ? lo < r.at.offset && r.at.offset < hi : r.spans.some((s) => s.start < hi && s.end > lo)));
    if (next !== undefined) {
        const after = row.cells[index + 2] ?? row.end - 1;
        if (row.cells.length > 2 && body.dataStream.slice(next, after) === `${Token.TABLE_CELL_START}\r\n${Token.TABLE_CELL_END}` &&
            !body.customRanges?.some((r) => r.startIndex < after && r.endIndex >= next &&
                !(r.rangeType === CustomRangeType.SDT && r.startIndex === table.startIndex && r.endIndex === table.endIndex &&
                    (r.properties?.placement === 'table' || r.properties?.placement === 'block'))) &&
            !body.customDecorations?.some((r) => r.startIndex < after && r.endIndex >= next) && !hasPeer(next, after)) {
            return { start, end: after, removeCells: 2 };
        }
        return;
    }
    if (hasPeer(start, end) || body.customDecorations?.some((r) => r.startIndex < end && r.endIndex >= start)) return;
    const text = body.dataStream.slice(start + 1, end - 3);
    if (!text || /[\u0000-\u001F]/u.test(text) || inline.startIndex !== start + 1 || inline.endIndex !== end - 4 ||
        body.dataStream.slice(end - 3, end) !== `\r\n${Token.TABLE_CELL_END}`) {
        return;
    }
    const placeholder = '     ';
    const shift = placeholder.length - text.length;
    const singleRow = positions.rows.length === 1;
    const lastRow = row === positions.rows[positions.rows.length - 1];
    const multiRowPlacement = lastRow ? 'table' : 'block';
    const placement = singleRow ? 'row' : multiRowPlacement;
    const container = { ...block, startIndex: singleRow ? row.start : table.startIndex, endIndex: (singleRow ? row.end - 1 : table.endIndex) + shift, properties: { ...block.properties, placement } };
    const run = body.textRuns?.find((r) => r.st <= start + 1 && r.ed > start + 1);
    const range = (r: typeof cell, showingPlaceholder: boolean) => ({ ...r, startIndex: start + 1, endIndex: start + placeholder.length, properties: { ...r.properties, placement: 'inline', ...(showingPlaceholder && { showingPlaceholder: true }) } });
    return { start: start + 1, end: end - 3, removeCells: 0, replacement: {
        dataStream: placeholder,
        ...(run && { textRuns: [{ ...run, st: 0, ed: placeholder.length }] }),
    }, rangeUpdates: [
        { rangeId: block.rangeId, range: container },
        { rangeId: cell.rangeId, range: range(cell, false) },
        { rangeId: inline.rangeId, range: range(inline, true), nextRangeId: cell.rangeId },
    ] };
}

function resolveReviewedRowCells(row: ITable['tableRows'][number], columns: ITableColumn[]) {
    let x = row.gridBefore ?? 0;
    const limit = columns.length - (row.gridAfter ?? 0);
    let extraTracks = limit - x;
    let remainingCells = 0;
    for (const cell of row.tableCells) {
        const span = cell.columnSpan ?? 1;
        if (!Number.isSafeInteger(span) || span < 0) throw new Error('Invalid revised cell span.');
        extraTracks -= span;
        if (span > 0) remainingCells++;
    }
    if (remainingCells > limit - x) throw new Error('Invalid revised cell span.');
    return row.tableCells.map((cell) => {
        const start = x;
        const span = cell.columnSpan ?? 1;
        // A restored Word span may refer to a wider grid than the one accepted
        // independently. Reserve a track for each remaining physical cell.
        if (span > 0) remainingCells--;
        x += Math.min(span, limit - start - remainingCells);
        // After a grid revision is rejected, unmodified rows can refer to a cell that
        // spans several restored tracks using only its preferred absolute width.
        if (extraTracks > 0 && x === start + 1 && cell.tcWidthType === 'dxa' && cell.size?.type === TableSizeType.SPECIFIED) {
            const preferred = cell.size.width.v;
            let sum = columns[start].size?.width.v ?? 0;
            for (let count = 1; count <= extraTracks && sum < preferred - 0.000001; count++) {
                sum += columns[x + count - 1].size?.width.v ?? 0;
                if (Math.abs(sum - preferred) < 0.000001) {
                    x += count;
                    extraTracks -= count;
                    break;
                }
            }
        }
        return { cell, start, end: x };
    });
}

function hasMergePlaceholders(table: ITable, start: number, end: number, column: number, width: number): boolean {
    if (!Number.isSafeInteger(width) || width < 1 || column + width > table.tableColumns.length) return false;
    // Word vertical continuations retain their single grid track. Native
    // placeholders consume zero tracks. A merge must use one convention throughout.
    const continuation = table.tableRows[start + 1].tableCells[column]?.columnSpan;
    if (continuation !== 0 && !(width === 1 && continuation === 1)) return false;
    for (let index = start; index < end; index++) {
        const { tableCells: cells, gridBefore, gridAfter } = table.tableRows[index];
        if (gridBefore || gridAfter || cells.length !== table.tableColumns.length) return false;
        for (let x = column; x < column + width; x++) {
            if (index === start && column === x) continue;
            if (cells[x].rowSpan !== 0 || cells[x].columnSpan !== continuation) return false;
        }
    }
    return true;
}

/**
 * Project whole-row decisions without editing the source table. If a native
 * merge loses its first row, promote the first surviving cell in that column.
 * Compact Word rows do not have a physical placeholder for every grid cell.
 */
export function projectRemovedTableRows(table: ITable, removed: ReadonlySet<number>): ITable['tableRows'] | undefined {
    const rows = table.tableRows.slice();
    for (const [start, row] of table.tableRows.entries()) {
        for (const [column, cell] of row.tableCells.entries()) {
            const height = cell.rowSpan ?? 1;
            if (height <= 1) continue;
            const end = start + height;
            if (!Number.isSafeInteger(height) || end > rows.length) return;
            let first = end;
            let remaining = 0;
            for (let index = start; index < end; index++) {
                if (removed.has(index)) continue;
                first = Math.min(index, first);
                remaining++;
            }
            if (!remaining || remaining === height) continue;
            const width = cell.columnSpan ?? 1;
            if (!hasMergePlaceholders(table, start, end, column, width)) return;
            const tableCells = rows[first].tableCells.slice();
            tableCells[column] = { ...tableCells[column], rowSpan: remaining, columnSpan: width };
            rows[first] = { ...rows[first], tableCells };
        }
    }
    return rows.filter((_, index) => !removed.has(index));
}

/** Remove a retained Word cell, keeping grid lines that still separate cells in any row. */
export function projectRemovedTableCell(table: ITable, positions: ITableFormatPositions, anchor: number): ITable | undefined {
    const rowIndex = positions.rows.findIndex((row) => row.cells.includes(anchor));
    const cellIndex = positions.rows[rowIndex]?.cells.indexOf(anchor) ?? -1;
    if (cellIndex < 0 || table.tableRows.length !== positions.rows.length) throw new Error('Missing revised table cell.');
    const columns = table.tableColumns;
    const lines = new Set([0, columns.length]);
    let reservedEdge = false;
    const surviving = table.tableRows.flatMap((row, index) => {
        if (row.tableCells.length !== positions.rows[index].cells.length) throw new Error('Invalid revised table row.');
        const cells = resolveReviewedRowCells(row, columns);
        if (index === rowIndex) {
            const [removed] = cells.splice(cellIndex, 1);
            if (!cells.length) return [];
            // A restored wBefore/wAfter can reserve the vacancy at the edge of
            // an otherwise unmerged row. Retain that preference across the cell vote.
            const singleTracks = removed.end === removed.start + 1 && cells.every((c) => c.end === c.start + 1);
            const matchesTrack = (preferred: IWidthInTableSize | undefined, col: number) =>
                preferred?.type === TableSizeType.SPECIFIED && preferred.width.u !== NumberUnitType.PERCENT &&
                preferred.width.v > 0 && Math.round(preferred.width.v * 15) === Math.round((columns[col]?.size?.width.v ?? 0) * 15);
            const before = !row.gridBefore && matchesTrack(row.widthBefore, 0);
            const after = !row.gridAfter && matchesTrack(row.widthAfter, columns.length - 1);
            if (singleTracks && before !== after) {
                reservedEdge = true;
                for (const c of cells) {
                    let shift = 0;
                    if (after && c.start >= removed.end) shift = -1;
                    else if (before && c.end <= removed.start) shift = 1;
                    c.start += shift;
                    c.end += shift;
                }
            } else if (cellIndex === 0) {
                cells[0].start = removed.start;
            } else {
                cells[cellIndex - 1].end = removed.end;
            }
        }
        for (const cell of cells) {
            lines.add(cell.start);
            lines.add(cell.end);
        }
        return [{ row, cells }];
    });
    if (!surviving.length) return;
    const edges = [...lines].sort((a, b) => a - b);
    const boundary = new Map(edges.map((at, index) => [at, index]));
    const width = (start: number, end: number) => columns.slice(start, end).reduce((sum, col) => sum + (col.size?.width.v ?? 0), 0);
    const tableColumns = edges.slice(1).map((end, i) => {
        const start = edges[i];
        if (end === start + 1) return columns[start];
        return { ...columns[start], size: { type: 1, width: { v: width(start, end) } } };
    });
    const tableRows = surviving.map(({ row, cells }) => {
        const tableCells = cells.map(({ cell, start, end }) => {
            const span = boundary.get(end)! - boundary.get(start)!;
            const result = { ...cell };
            if (span !== 1 || cell.columnSpan !== undefined) result.columnSpan = span;
            const v = width(start, end);
            if (v && (cell.tcWidthType === 'dxa' || (!cell.tcWidthType && cell.size?.type === 1))) {
                result.size = { type: 1, width: { ...cell.size?.width, v } };
                if (cell.sourceCellWidth) result.sourceCellWidth = { type: 'dxa', value: v };
            }
            return result;
        });
        const result = { ...row, tableCells };
        if (row.gridBefore || (row.widthBefore && cells[0].start > 0)) {
            result.gridBefore = boundary.get(cells[0].start);
            if (row.widthBefore?.type === TableSizeType.SPECIFIED && row.widthBefore.width.u !== NumberUnitType.PERCENT) {
                result.widthBefore = { ...row.widthBefore, width: { ...row.widthBefore.width, v: width(0, cells[0].start) } };
            }
        }
        if (row.gridAfter || cells[cells.length - 1].end < columns.length) {
            const end = cells[cells.length - 1].end;
            result.gridAfter = edges.length - 1 - boundary.get(end)!;
            const trailingWidth = width(end, columns.length);
            if (!row.gridAfter && !row.widthAfter && trailingWidth > 0) {
                result.widthAfter = { type: TableSizeType.SPECIFIED, width: { v: trailingWidth } };
                reservedEdge = true;
            } else if (row.widthAfter?.type === TableSizeType.SPECIFIED && row.widthAfter.width.u !== NumberUnitType.PERCENT) {
                result.widthAfter = { ...row.widthAfter, width: { ...row.widthAfter.width, v: trailingWidth } };
            }
        }
        return result;
    });
    let size = table.size;
    if (reservedEdge && size?.type === TableSizeType.UNSPECIFIED) {
        // Word retains the restored outer grid width when a cell becomes an omitted column.
        size = { ...size, type: TableSizeType.SPECIFIED, width: { v: width(0, columns.length) } };
    }
    if (size?.sourceColumnWidths) size = { ...size, sourceColumnWidths: tableColumns.map((c) => c.size?.width.v ?? 0) };
    return { ...table, tableColumns, tableRows, size };
}

export function getTableFormatOwnerPath(positions: ITableFormatPositions, target: TableFormatTarget, anchor: number): (number | string)[] | undefined {
    if (target === 'table' || target === 'tableGrid') return anchor === positions.table ? [] : undefined;
    for (const [row, item] of positions.rows.entries()) {
        if (target === 'tableRow' && item.start === anchor) return ['tableRows', row];
        if (target === 'tableCell') {
            const cell = item.cells.indexOf(anchor);
            if (cell >= 0) return ['tableRows', row, 'tableCells', cell];
        }
    }
}

export function getTableProperty(owner: unknown, path: (string | number)[]): unknown {
    for (const key of path) {
        if (owner == null || typeof owner !== 'object' || !Object.prototype.hasOwnProperty.call(owner, key)) return;
        owner = Reflect.get(owner, key);
    }
    return owner;
}

/** Restore the recorded leaves, leaving unrelated borders, widths and other later changes in place. */
function restoreValue(current: unknown, before: unknown, after: unknown): unknown {
    if (Tools.diffValue(current, after)) return before;
    const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object';
    if (!object(current) || !object(after) || (before !== undefined && !object(before))) return current;
    if (Array.isArray(current) && (!Array.isArray(after) || !Array.isArray(before) || current.length !== after.length || after.length !== before.length)) return current;
    const result = Array.isArray(current) ? [...current] : { ...current };
    for (const key of new Set([...Object.keys(before ?? {}), ...Object.keys(after)])) {
        if (Tools.diffValue(before?.[key], after[key])) continue;
        const restored = restoreValue(current[key], before?.[key], after[key]);
        if (restored === undefined) Reflect.deleteProperty(result, key);
        else Reflect.set(result, key, restored);
    }
    return result;
}

/** The table and grid occupy separate OOXML records even when Word reviews the resize as one operation. */
export function getTableResizeGroups(body: Pick<IDocumentBody, 'revisions'>): Map<string, string[]> {
    const groups = new Map<string, string[]>();
    const imported = new Map<string, { table: string[]; tableGrid: string[]; tableCell: string[] }>();
    const revisions = body.revisions ?? {};
    for (const [id, revision] of Object.entries(revisions)) {
        if (revision.kind !== 'format' || !revision.tableId || revision.spans.length !== 1 || !revision.properties.length) continue;
        const { target, properties, tableSizeRevisionId } = revision;
        if (tableSizeRevisionId && target === 'tableGrid' && properties.length === 1 && properties[0].key === 'tableColumns') {
            const size = revisions[tableSizeRevisionId];
            if (size?.kind === 'format' && size.target === 'table' && size.tableId === revision.tableId &&
                size.properties.length === 1 && size.properties[0].key === 'size' && Tools.diffValue(size.author, revision.author) &&
                size.date === revision.date && Tools.diffValue(size.spans, revision.spans)) {
                groups.set(tableSizeRevisionId, [id]);
            }
            continue;
        }
        if (!revision.source) continue;
        if (target === 'table') {
            if (!properties.some((p) => p.key === 'size') || !properties.every((p) => ['size', 'directTableWidth', 'sourceSize'].includes(p.key))) continue;
        } else if (target === 'tableCell') {
            if (!properties.every((p) => p.key === 'size' || p.key === 'tcWidthType')) continue;
        } else if (target !== 'tableGrid' || properties.length !== 1 || properties[0].key !== 'tableColumns') {
            continue;
        }
        const key = JSON.stringify([revision.source.part, revision.tableId]);
        const owners = imported.get(key) ?? { table: [], tableGrid: [], tableCell: [] };
        owners[target].push(id);
        imported.set(key, owners);
    }
    // OOXML omits author and date on tblGridChange. Ambiguous table edits keep independent cards.
    for (const { table, tableGrid, tableCell } of imported.values()) {
        if (table.length !== 1 || tableGrid.length !== 1) continue;
        const primary = revisions[table[0]];
        if (!primary.date) continue;
        const sameEdit = (id: string) => revisions[id].date === primary.date && Tools.diffValue(revisions[id].author, primary.author);
        if (tableGrid.some((id) => (revisions[id].date || revisions[id].author.name) && !sameEdit(id))) continue;
        if (!tableCell.every(sameEdit)) continue;
        const anchors = tableCell.map((id) => (revisions[id] as IDocumentFormatRevision).spans[0].start);
        if (new Set(anchors).size !== anchors.length) continue;
        const children = [...tableGrid, ...tableCell];
        if (children.length) groups.set(table[0], children);
    }
    return groups;
}

function gridWidth(columns: ITableColumn[]): number {
    return columns.reduce((sum, column) => sum + (column.size?.width?.v ?? 0), 0);
}

function restoreResizedWidth(current: IWidthInTableSize, columns: ITableColumn[], size: Property, grid: Property): unknown {
    const after = size.after as IWidthInTableSize;
    if (!current?.width || !after?.width || current.type !== after.type || current.width.u !== after.width.u ||
        !Array.isArray(grid.before) || !Array.isArray(grid.after) || columns.length !== grid.after.length) {
        return current;
    }
    const afterWidth = gridWidth(grid.after);
    if (afterWidth <= 0) return current;
    const scale = after.width.v / afterWidth;
    // An independent edit to the preferred width supersedes the resize.
    if (Math.abs(current.width.v - gridWidth(columns) * scale) > 0.000001) return current;
    const restored = restoreValue(columns, grid.before, grid.after) as ITableColumn[];
    if (Tools.diffValue(restored, grid.before)) return size.before;
    return { ...current, width: { ...current.width, v: gridWidth(restored) * scale } };
}

interface IVerticalMergeCell {
    row: number;
    cell: number;
    start: number;
    end: number;
}

/** Resolve the physical cells by grid column even when preceding rows have a different shape. */
function verticalMergeCells(table: ITable, positions: ITableFormatPositions, revision: TableFormat): IVerticalMergeCell[] {
    const property = revision.properties[0];
    if (revision.target !== 'tableCell' || revision.spans.length !== 1 || revision.properties.length !== 1 ||
        property?.key !== 'rowSpan' || !revision.source || property.before !== undefined ||
        typeof property.after !== 'number' || !Number.isSafeInteger(property.after) || property.after < 2) {
        return [];
    }
    const anchor = revision.spans[0].start;
    const owner = getTableFormatOwnerPath(positions, 'tableCell', anchor);
    if (!owner) return [];
    const first = Number(owner[1]);
    const index = Number(owner[3]);
    const head = table.tableRows[first];
    if (head?.tableCells[index]?.rowSpan !== property.after || first + property.after > table.tableRows.length) return [];
    const column = head.tableCells.slice(0, index).reduce((x, c) => x + (c.columnSpan ?? 1), head.gridBefore ?? 0);
    const width = head.tableCells[index].columnSpan ?? 1;
    const cells: IVerticalMergeCell[] = [];
    for (let row = first; row < first + property.after; row++) {
        const data = table.tableRows[row];
        const tokens = positions.rows[row];
        if (!tokens || data.tableCells.length !== tokens.cells.length) return [];
        let x = data.gridBefore ?? 0;
        const cell = data.tableCells.findIndex((c) => {
            const start = x;
            x += c.columnSpan ?? 1;
            return start === column;
        });
        const value = data.tableCells[cell];
        if (!value || (value.columnSpan ?? 1) !== width || value.rowSpan !== (row === first ? property.after : 0)) return [];
        cells.push({ row, cell, start: tokens.cells[cell], end: tokens.cells[cell + 1] ?? tokens.end - 1 });
    }
    return cells;
}

export function getMergedCellDeletionIds(tables: ITables | undefined, body: IDocumentBody, revision: IDocumentFormatRevision): string[] {
    if (!isTableFormatRevision(revision) || revision.properties[0]?.key !== 'rowSpan') return [];
    const table = tables?.[revision.tableId];
    const positions = getTableFormatPositions(body, revision.tableId);
    if (!table || !positions) return [];
    const [head, ...continuations] = verticalMergeCells(table, positions, revision);
    if (!head) return [];
    const sameEdit = Object.entries(body.revisions ?? {}).filter(([, r]) => r.source?.part === revision.source?.part &&
        r.date === revision.date && Tools.diffValue(r.author, revision.author));
    const copies = sameEdit.flatMap(([, r]) => r.kind === 'insert' && !r.moveId && r.spans.length === 1 &&
        r.spans[0].start > head.start && r.spans[0].end < head.end
        ? [body.dataStream.slice(r.spans[0].start, r.spans[0].end)]
        : []);
    const ids: string[] = [];
    for (const cell of continuations) {
        const entries = sameEdit.filter(([, r]) => r.kind === 'delete' && !r.moveId && r.at.offset > cell.start && r.at.offset < cell.end);
        if (entries.length !== 1) continue;
        const [id, entry] = entries[0];
        if (entry.kind !== 'delete' || !entry.fragment.dataStream || entry.at.offset !== cell.start + 1 ||
            body.dataStream.slice(cell.start + 1, cell.end) !== `\r\n${Token.TABLE_CELL_END}`) {
            continue;
        }
        const copy = copies.indexOf(entry.fragment.dataStream);
        if (copy >= 0) {
            copies.splice(copy, 1);
            ids.push(id);
        }
    }
    return ids;
}

export function getTableFormatRestorations(tables: ITables | undefined, body: IDocumentBody, revision: IDocumentFormatRevision, resizeGrid?: IDocumentFormatRevision): Array<{ path: (string | number)[]; current: unknown; previous: unknown }> {
    const result: Array<{ path: (string | number)[]; current: unknown; previous: unknown }> = [];
    if (!isTableFormatRevision(revision) || !tables?.[revision.tableId]) return result;
    const positions = getTableFormatPositions(body, revision.tableId);
    if (!positions) return result;
    if (revision.properties[0]?.key === 'rowSpan') {
        for (const { row, cell } of verticalMergeCells(tables[revision.tableId], positions, revision)) {
            const owner = [revision.tableId, 'tableRows', row, 'tableCells', cell];
            for (const key of ['rowSpan', 'docxVerticalMerge', 'continuationColumnSpan']) {
                const path = [...owner, key];
                const current = getTableProperty(tables, path);
                if (current !== undefined) result.push({ path, current, previous: undefined });
            }
        }
        return result;
    }
    for (const span of revision.spans) {
        const owner = getTableFormatOwnerPath(positions, revision.target, span.start);
        if (!owner) continue;
        for (const prop of revision.properties) {
            const path = [revision.tableId, ...owner, prop.key];
            const current = getTableProperty(tables, path);
            // The preferred width's type, unit and value describe a single measurement.
            let previous: unknown;
            if (revision.target === 'table' && prop.key === 'size') {
                if (resizeGrid) {
                    previous = restoreResizedWidth(current as IWidthInTableSize, tables[revision.tableId].tableColumns, prop, resizeGrid.properties[0]);
                } else {
                    previous = Tools.diffValue(current, prop.after) ? prop.before : current;
                }
            } else {
                previous = restoreValue(current, prop.before, prop.after);
            }
            if (!Tools.diffValue(current, previous)) result.push({ path, current, previous });
        }
    }
    return result;
}

export function validTableFormatProperties(revision: IDocumentFormatRevision): boolean {
    return isTableFormatRevision(revision) && revision.properties.every((p: Property) => {
        if (!p || p.parent || !('before' in p || 'after' in p)) return false;
        if (p.key === 'rowSpan') {
            return revision.properties.length === 1 && revision.spans.length === 1 && revision.target === 'tableCell' &&
                !!revision.source && p.before === undefined && typeof p.after === 'number' &&
                Number.isSafeInteger(p.after) && p.after >= 2 && p.after <= 0xFFFFFFFF;
        }
        if (p.key === 'columnSpan') {
            return revision.target === 'tableCell' && !!revision.source &&
                [p.before, p.after].every((value) => value === undefined || (typeof value === 'number' &&
                    Number.isSafeInteger(value) && value >= 1 && value <= 0xFFFFFFFF));
        }
        return isTableFormatProperty(revision.target, p.key);
    });
}

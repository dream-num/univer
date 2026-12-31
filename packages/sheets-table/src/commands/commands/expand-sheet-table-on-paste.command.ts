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
    IAccessor,
    ICellData,
    ICommand,
    IMutationInfo,
    IObjectMatrixPrimitiveType,
    IRange,
    IUndoRedoItem,
    Nullable,
    Worksheet,
} from '@univerjs/core';
import type {
    IAutoFillLocation,
    IDiscreteRange,
    IMoveRangeMutationParams,
    ISetRangeValuesMutationParams,
} from '@univerjs/sheets';
import {
    CommandType,
    Direction,
    generateRandomId,
    getIntersectRange,
    ICommandService,
    ILogService,
    IUndoRedoService,
    IUniverInstanceService,
    ObjectMatrix,
    Rectangle,
    sequenceExecute,
} from '@univerjs/core';
import {
    AutoFillCommand,
    discreteRangeToRange,
    getSheetCommandTarget,
    MoveRangeMutation,
    SetRangeValuesMutation,
    SheetInterceptorService,
} from '@univerjs/sheets';
import type { Table } from '../../models/table';
import type { ITableRangeEditEvent, ITableRangeEditStep } from '../../services/table-range.service';
import type { IExpandSheetTableParams } from './expand-sheet-table.command';
import { TableManager } from '../../models/table-manager';
import { TABLE_RANGE_EDIT_INTERCEPT_ID } from '../../services/table-range.service';
import { getInheritanceSource, getRowInheritanceMutations } from '../utils/table-row-inheritance';
import {
    canExtend,
    getColumnNames,
    getRowExtensions,
    hasContent,
    prepareExpansion,
} from './expand-sheet-table.command';

const PASTE_EXPANSION_ID = 'sheet.command.expand-table-on-paste';

interface IPasteExpansionParams {
    unitId: string;
    subUnitId: string;
    range: IDiscreteRange;
    pasteId: string;
}

interface ICoverage {
    values: ObjectMatrix<boolean>;
    formats: ObjectMatrix<boolean>;
    changed: Set<number>;
    down: boolean;
    right: boolean;
}

function continuous({ rows, cols }: IDiscreteRange) {
    return rows.length > 0 && cols.length > 0 && rows.every((r, i) => r === rows[0] + i) && cols.every((c, i) => c === cols[0] + i);
}

function pasteCandidate(table: Table, target: IRange) {
    const { startRow, startColumn, endRow, endColumn } = target;
    const range = table.getRange();
    const data = table.getValidDataRange();
    if (!data) return false;
    const inside = startRow >= data.startRow && startRow <= data.endRow && startColumn >= data.startColumn && startColumn <= data.endColumn;
    const below = startRow === range.endRow + 1 && startColumn >= range.startColumn && endColumn <= range.endColumn;
    const beside = startColumn === range.endColumn + 1 && startRow >= range.startRow && endRow <= range.endRow;
    return (!table.isShowFooter() && endRow > range.endRow && (inside || below))
        || (endColumn > range.endColumn && (inside || beside));
}

type CellMatrix = IObjectMatrixPrimitiveType<Nullable<ICellData>>;

interface ICellWrite {
    matrix: CellMatrix;
    isPatch: boolean;
}

function hasValueWrite(cell: Nullable<ICellData>) {
    if (!cell) return cell === null;
    return cell.v !== undefined || cell.p !== undefined || cell.f !== undefined || cell.si !== undefined;
}

// A fill supplies its final matrix before execution. Paste supplies the committed target writes,
// possibly tiled or split across several mutations. Explicit blanks count as writes, not triggers.
function getCoverage(sheet: Worksheet, range: IRange, target: IRange, writes: ICellWrite[], pasted: boolean): ICoverage {
    const values = new ObjectMatrix<boolean>();
    const formats = new ObjectMatrix<boolean>();
    const changed = new Set<number>();
    let down = false;
    let right = false;
    for (const { matrix, isPatch } of writes) {
        new ObjectMatrix(matrix).forValue((row, col, cell) => {
            if (row < target.startRow || row > target.endRow || col < target.startColumn || col > target.endColumn) return;
            if (cell?.s === null || (cell?.s && typeof cell.s !== 'string' && cell.s.n !== undefined)) formats.setValue(row, col, true);
            // A cut replaces the whole cell, so even a style-only source clears the destination value.
            if (isPatch && !hasValueWrite(cell)) return;
            values.setValue(row, col, true);
            if (row <= range.endRow && col <= range.endColumn) {
                if (pasted) changed.add(col);
                return;
            }
            if (!hasContent(pasted ? sheet.getCellRaw(row, col) : cell)) return;
            if (col <= range.endColumn) down = true;
            if (row <= range.endRow) right = true;
        });
    }
    return { values, formats, changed, down, right };
}

function prepareColumns(accessor: IAccessor, sheet: Worksheet, table: Table, base: IExpandSheetTableParams, endColumn: number, written: ObjectMatrix<boolean>) {
    const names = getColumnNames(table);
    const columns = accessor.get(TableManager).createInsertedColumns(table, endColumn - base.range.endColumn);
    const redos: IMutationInfo[] = [];
    const undos: IMutationInfo[] = [];
    for (const [index, column] of columns.entries()) {
        const col = base.range.endColumn + index + 1;
        const range = { ...base.range, endColumn: col - 1 };
        const row = written.getValue(range.startRow, col) ? range.startRow : range.startRow + 1;
        const params = { ...base, range, row, col, redoUndoId: generateRandomId() };
        const plan = prepareExpansion(accessor, table, params, sheet.getCellRaw(row, col) ?? {}, sheet, { column, names });
        if (!plan) return;
        // Header OT expects the column before its cell in both directions.
        redos.push(plan.redo);
        if (plan.header) {
            redos.push(plan.header.redo);
            undos.unshift(plan.header.undo);
        }
        undos.unshift(plan.undo);
    }
    return { redos, undos };
}

function prepareRows(
    accessor: IAccessor,
    sheet: Worksheet,
    table: Table,
    base: IExpandSheetTableParams,
    strip: IRange,
    coverage: ICoverage,
    fill?: IAutoFillLocation
) {
    const redos: IMutationInfo[] = [];
    const rowUndos: IMutationInfo[][] = [];
    const source = getInheritanceSource(accessor, table, sheet, coverage.changed);
    // The shared context lets extensions check the entire strip once and advance their rule state row by row.
    const context = {
        unitId: base.unitId,
        subUnitId: base.subUnitId,
        sourceRange: table.getTableFilterRange(),
        targetRange: strip,
    };
    const commandId = fill ? AutoFillCommand.id : PASTE_EXPANSION_ID;
    for (let row = strip.startRow; row <= strip.endRow; row++) {
        const range = { ...base.range, endRow: row - 1 };
        const params = { ...base, range, row, redoUndoId: row === strip.startRow ? base.redoUndoId : generateRandomId() };
        const plan = prepareExpansion(accessor, table, params, {}, sheet);
        if (!plan) return;
        const owner = { tableId: base.tableId, editId: params.redoUndoId };
        const inherited = getRowInheritanceMutations(
            accessor,
            table,
            sheet,
            params,
            owner,
            source,
            (col) => !!coverage.values.getValue(row, col),
            (col) => !!coverage.formats.getValue(row, col)
        );
        const extensions = getRowExtensions(accessor, commandId, params, context, fill);
        if (!extensions) return;
        redos.push(...extensions.preRedos, plan.redo, ...inherited.redos, ...extensions.redos);
        rowUndos.push([...extensions.undos, ...inherited.undos, plan.undo, ...extensions.preUndos]);
    }
    if (fill) fill.rangeInheritance = context;
    return { redos, undos: rowUndos.reverse().flat() };
}

function prepareExpansionMutations(
    accessor: IAccessor,
    sheet: Worksheet,
    table: Table,
    target: IRange,
    writes: ICellWrite[],
    fill?: IAutoFillLocation
) {
    const range = table.getRange();
    const coverage = getCoverage(sheet, range, target, writes, !fill);
    const base = {
        unitId: sheet.getUnitId(),
        subUnitId: sheet.getSheetId(),
        tableId: table.getId(),
        range,
        row: range.endRow + 1,
        col: target.startColumn,
        redoUndoId: generateRandomId(),
    };
    const rows = { ...range, startRow: base.row, endRow: target.endRow };
    const cols = { ...range, startColumn: range.endColumn + 1, endColumn: target.endColumn };
    const allowed = (strip: IRange) => canExtend(accessor, sheet, base, strip, (r, c) => !!coverage.values.getValue(r, c));
    const down = coverage.down && !table.isShowFooter() && allowed(rows);
    const endRow = down ? rows.endRow : range.endRow;
    const columns = coverage.right && allowed(cols)
        ? prepareColumns(accessor, sheet, table, { ...base, range: { ...range, endRow } }, cols.endColumn, coverage.values)
        : undefined;
    let plan: { redos: IMutationInfo[]; undos: IMutationInfo[] } | undefined;
    const edits: ITableRangeEditStep[] = [];
    if (!down) {
        if (!columns) return;
        plan = columns;
        edits.push({ kind: 'insert', axis: 'column', index: cols.startColumn, count: cols.endColumn - cols.startColumn + 1 });
    } else {
        if (columns && !allowed({ ...cols, startRow: rows.startRow, endRow })) return;
        const rowMutations = prepareRows(accessor, sheet, table, base, rows, coverage, fill);
        if (!rowMutations) return;
        edits.push({ kind: 'insert', axis: 'row', index: rows.startRow, count: rows.endRow - rows.startRow + 1 });
        if (columns) {
            edits.push({ kind: 'insert', axis: 'column', index: cols.startColumn, count: cols.endColumn - cols.startColumn + 1 });
            plan = {
                redos: [...rowMutations.redos, ...columns.redos],
                undos: [...columns.undos, ...rowMutations.undos],
            };
        } else {
            plan = rowMutations;
        }
    }
    const tableRangeIntercept = accessor.get(SheetInterceptorService).afterCommandExecute({
        id: TABLE_RANGE_EDIT_INTERCEPT_ID,
        params: {
            unitId: base.unitId,
            subUnitId: base.subUnitId,
            tableId: base.tableId,
            edits,
        } satisfies ITableRangeEditEvent,
    });
    return {
        redos: [...plan.redos, ...tableRangeIntercept.redos],
        undos: [...plan.undos, ...tableRangeIntercept.undos],
    };
}

export function prepareTableFill(accessor: IAccessor, location: IAutoFillLocation, direction: Direction, cells: CellMatrix) {
    const { unitId, subUnitId, source, target } = location;
    if (!continuous(source) || !continuous(target)) return;
    const src = discreteRangeToRange(source);
    const dest = discreteRangeToRange(target);
    const down = direction === Direction.DOWN && dest.startRow === src.endRow + 1
        && dest.startColumn === src.startColumn && dest.endColumn === src.endColumn;
    const right = direction === Direction.RIGHT && dest.startColumn === src.endColumn + 1
        && dest.startRow === src.startRow && dest.endRow === src.endRow;
    if (!down && !right) return;
    const table = accessor.get(TableManager).getTablesBySubunitId(unitId, subUnitId).find((t) => {
        const data = t.getValidDataRange();
        return data ? Rectangle.contains(data, src) : false;
    });
    if (!table || Rectangle.contains(table.getRange(), dest)) return;
    const sheet = getSheetCommandTarget(accessor.get(IUniverInstanceService), location)?.worksheet;
    if (sheet) return prepareExpansionMutations(accessor, sheet, table, dest, [{ matrix: cells, isPatch: false }], location);
}

function pasteWrites(write: IUndoRedoItem, subUnitId: string, selection: IRange) {
    const writes: ICellWrite[] = [];
    const cutSources: IRange[] = [];
    let moved: IRange | undefined;
    for (const step of write.redoMutations) {
        if (step.id === SetRangeValuesMutation.id) {
            const params = step.params as ISetRangeValuesMutationParams;
            if (params.unitId === write.unitID && params.subUnitId === subUnitId && params.cellValue) {
                writes.push({ matrix: params.cellValue, isPatch: true });
            }
        } else if (step.id === MoveRangeMutation.id) {
            const { unitId, from, to, fromRange } = step.params as IMoveRangeMutationParams;
            if (unitId !== write.unitID || to.subUnitId !== subUnitId) continue;
            // A cut does not tile across a wider selection. The destination matrix includes explicit blanks.
            const destination = getIntersectRange(selection, new ObjectMatrix(to.value).getDataRange());
            if (!destination) continue;
            moved = moved ? Rectangle.union(moved, destination) : destination;
            if (from.subUnitId === subUnitId) cutSources.push(fromRange);
            writes.push({ matrix: to.value, isPatch: false });
        }
    }
    return { writes, target: moved ?? selection, cutSources };
}

export const ExpandSheetTableOnPasteCommand: ICommand<IPasteExpansionParams> = {
    id: PASTE_EXPANSION_ID,
    type: CommandType.COMMAND,
    handler(accessor, params) {
        if (!params?.pasteId || !continuous(params.range)) return false;
        const { unitId, subUnitId, pasteId } = params;
        const history = accessor.get(IUndoRedoService);
        const write = history.pitchTopUndoElement();
        if (!write || write.unitID !== unitId || write.id !== pasteId) return false;
        const sheet = getSheetCommandTarget(accessor.get(IUniverInstanceService), params)?.worksheet;
        if (!sheet) return false;
        const tables = accessor.get(TableManager).getTablesBySubunitId(unitId, subUnitId);
        if (!tables.length) return false;
        const { writes, target, cutSources } = pasteWrites(write, subUnitId, discreteRangeToRange(params.range));
        if (!writes.length) return false;
        const candidates = tables.filter((t) => pasteCandidate(t, target));
        if (candidates.length !== 1) return false;
        const table = candidates[0];
        if (cutSources.length) {
            const range = table.getRange();
            const strips = Rectangle.subtractMulti([Rectangle.union(range, target)], [range]);
            if (Rectangle.doAnyRangesIntersect(cutSources, [target, ...strips])) return false;
        }
        const plan = prepareExpansionMutations(accessor, sheet, table, target, writes);
        if (!plan) return false;
        const result = sequenceExecute(plan.redos, accessor.get(ICommandService));
        if (!result.result) {
            accessor.get(ILogService).error(ExpandSheetTableOnPasteCommand.id, result.index, result.error);
            return false;
        }
        history.pushUndoRedo({ id: pasteId, unitID: unitId, undoMutations: plan.undos, redoMutations: plan.redos });
        return true;
    },
};

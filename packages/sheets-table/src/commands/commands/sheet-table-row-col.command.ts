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

/* eslint-disable max-lines-per-function */

import type { IAccessor, ICellData, ICommand, IMutationInfo, IObjectMatrixPrimitiveType, IRange, Nullable, Worksheet } from '@univerjs/core';
import type { IAddWorksheetMergeMutationParams, ISetRangeValuesMutationParams } from '@univerjs/sheets';
import {
    cellToRange,
    CommandType,
    generateRandomId,
    ICommandService,
    ILogService,
    isNullCell,
    IUndoRedoService,
    IUniverInstanceService,
    MAX_COLUMN_COUNT,
    MAX_ROW_COUNT,
    RANGE_TYPE,
    Rectangle,
    sequenceExecute,
} from '@univerjs/core';
import { LexerTreeBuilder } from '@univerjs/engine-formula';
import {
    AddWorksheetMergeMutation,
    checkRangesEditablePermission,
    getMoveRangeCommandMutations,
    getSheetCommandTarget,
    getVisibleRanges,
    MoveRangeMutation,
    RemoveWorksheetMergeMutation,
    SelectionMoveType,
    SetRangeValuesMutation,
    SetRangeValuesUndoMutationFactory,
    SetSelectionsOperation,
    SetWorksheetColumnCountMutation,
    SetWorksheetRowCountMutation,
    SheetInterceptorService,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import type { Table } from '../../models/table';
import type { ITableRangeCellMove, ITableRangeEditBatch } from '../../services/table-range.service';
import type { ITableColumnJson, ITableFilterJSON, ITableRangeRowColOperation } from '../../types/type';
import type { IMoveSheetTableMutationParams } from '../mutations/move-sheet-table.mutation';
import { SheetsTableController } from '../../controllers/sheets-table.controller';
import { TableManager } from '../../models/table-manager';
import { TABLE_RANGE_EDIT_INTERCEPT_ID, TableRangeService } from '../../services/table-range.service';
import { IRangeOperationTypeEnum, IRowColTypeEnum } from '../../types/type';
import { MoveSheetTableMutation } from '../mutations/move-sheet-table.mutation';
import { SetSheetTableMutation } from '../mutations/set-sheet-table.mutation';
import { getCalculatedColumnFillMutation } from '../utils/calculated-column';
import { buildRemovedColumnFilterMutations } from '../utils/table-filter-undo';

interface ISheetTableRowColOperationCommandParams {
    tableId: string;
    unitId: string;
    subUnitId: string;
}

interface ISheetTableInsertAtCommandParams extends ISheetTableRowColOperationCommandParams {
    index: number;
    count?: number;
}

interface ISheetTableInsertRowAtCommandParams extends ISheetTableInsertAtCommandParams {
    /** Tab appends one data row, reusing a blank row when possible, and moves the selection. */
    fromTab?: boolean;
}

function executeTableMutationSequence(
    accessor: IAccessor,
    unitId: string,
    redos: IMutationInfo[],
    undos: IMutationInfo[]
): boolean {
    const commandService = accessor.get(ICommandService);
    const res = sequenceExecute(redos, commandService);

    if (res.result) {
        const undoRedoService = accessor.get(IUndoRedoService);
        undoRedoService.pushUndoRedo({
            unitID: unitId,
            undoMutations: undos,
            redoMutations: redos,
        });

        return true;
    }

    accessor.get(ILogService).error('[SheetsTable] Mutation failed', redos[res.index]?.id, res.error);
    return false;
}

// Only cells in the table's columns (rows for a column insertion) move, including cells beyond a gap.
function getLastCellToMove(worksheet: Worksheet, strip: IRange, isRow: boolean) {
    let last = -1;
    worksheet.getCellMatrix().forEach((row, cells) => {
        if (row < strip.startRow || row > strip.endRow) {
            return;
        }
        for (const key in cells) {
            const column = Number(key);
            if (column < strip.startColumn || column > strip.endColumn || (!isRow && column <= last)) {
                continue;
            }

            const cell = cells[column];
            if (cell && (cell.v != null || cell.f || cell.si || cell.p || cell.s != null || cell.custom)) {
                last = Math.max(last, isRow ? row : column);
                if (isRow) break;
            }
        }
    });
    return last;
}

function hasCellContent(cell: Nullable<ICellData>): boolean {
    return !isNullCell(cell) || Boolean(cell?.ref || cell?.custom);
}

function isEmptyRow(worksheet: Worksheet, row: number, range: IRange): boolean {
    for (let col = range.startColumn; col <= range.endColumn; col++) {
        if (hasCellContent(worksheet.getCellRaw(row, col))) return false;
    }
    return true;
}

function buildClearCellsMutation(
    accessor: IAccessor,
    worksheet: Worksheet,
    ranges: readonly IRange[],
    unitId: string,
    subUnitId: string,
    clearAll: boolean
): { redo: IMutationInfo; undo: IMutationInfo } | undefined {
    const cellValue: IObjectMatrixPrimitiveType<Nullable<ICellData>> = {};
    let hasWrites = false;
    for (const range of ranges) {
        for (let row = range.startRow; row <= range.endRow; row++) {
            for (let col = range.startColumn; col <= range.endColumn; col++) {
                const cell = worksheet.getCellRaw(row, col);
                if (!cell) continue;
                if (!clearAll && !hasCellContent(cell)) continue;
                cellValue[row] ??= {};
                cellValue[row][col] = clearAll
                    ? null
                    : { v: null, t: null, p: null, f: null, si: null, ref: null, ft: null, fd: null, custom: null };
                hasWrites = true;
            }
        }
    }
    if (!hasWrites) return undefined;
    const redoParams: ISetRangeValuesMutationParams = { unitId, subUnitId, cellValue };
    return {
        redo: { id: SetRangeValuesMutation.id, params: redoParams },
        undo: {
            id: SetRangeValuesMutation.id,
            params: SetRangeValuesUndoMutationFactory(accessor, redoParams),
        },
    };
}

function resolveInsertion(accessor: IAccessor, axis: IRowColTypeEnum, params: ISheetTableInsertRowAtCommandParams) {
    const { unitId, subUnitId, tableId, index, count = 1 } = params;
    const target = getSheetCommandTarget(accessor.get(IUniverInstanceService), params);
    const manager = accessor.get(TableManager);
    const table = manager.getTableById(unitId, tableId);
    if (!target || !table || table.getSubunitId() !== subUnitId) return false;

    const { worksheet } = target;
    const isRow = axis === IRowColTypeEnum.Row;
    const range = table.getRange();
    const first = isRow ? range.startRow + 1 : range.startColumn;
    const end = isRow ? range.endRow : range.endColumn;
    if (!Number.isInteger(count) || count <= 0 || !Number.isInteger(index) || index < first || index > end + 1) {
        return false;
    }
    if (params.fromTab && (!isRow || count !== 1 || index !== table.getTableFilterRange().endRow + 1)) return false;

    // A merge or another table moves as a whole, even when its trailing cells are empty.
    const strip = isRow
        ? { ...range, startRow: index, endRow: MAX_ROW_COUNT - 1 }
        : { ...range, startColumn: index, endColumn: MAX_COLUMN_COUNT - 1 };
    const tables = manager.getTablesBySubunitId(unitId, subUnitId);
    const canReuse = params.fromTab && index === end + 1
        && isEmptyRow(worksheet, index, range)
        && !worksheet.getMergedCellRange(index, range.startColumn, index, range.endColumn).length
        && !tables.some((other) => Rectangle.intersects(other.getRange(), { ...strip, endRow: index }));
    let last = canReuse ? -1 : getLastCellToMove(worksheet, strip, isRow);
    const includeRange = (other: IRange) => {
        if (!Rectangle.intersects(strip, other)) return true;
        if (!Rectangle.contains(strip, other)) return false;
        last = Math.max(last, isRow ? other.endRow : other.endColumn);
        return true;
    };
    if (!canReuse) {
        if (!worksheet.getMergeData().every(includeRange)) return false;
        if (!tables.every((other) => other === table || includeRange(other.getRange()))) return false;
    }

    // A blank table tail still needs space, even when there are no cells to move.
    const required = Math.max(end, last) + count + 1;
    const affected = isRow ? { ...strip, endRow: required - 1 } : { ...strip, endColumn: required - 1 };
    if (required > (isRow ? MAX_ROW_COUNT : MAX_COLUMN_COUNT)
        || !checkRangesEditablePermission(accessor, unitId, subUnitId, [affected])) {
        return false;
    }

    const size = isRow ? worksheet.getRowCount() : worksheet.getColumnCount();
    return { table, worksheet, range, end, last, size, required, isRow };
}

function getStripMoves(mutations: IMutationInfo[], target: ISheetTableRowColOperationCommandParams, mergeId: string) {
    const seen = new Set<IRange>();
    return mutations.filter(({ id, params }) => {
        // Moving from the first column/row can cover the whole table. Its anchor must stay in place.
        if (id === MoveSheetTableMutation.id) {
            const move = params as IMoveSheetTableMutationParams;
            return move.unitId !== target.unitId || move.tableId !== target.tableId;
        }
        if (id !== mergeId) return true;

        // The move interceptor reports source and destination merges separately. All destination
        // merges here already belong to the source, so remove and restore each snapshot only once.
        const { unitId, subUnitId, ranges } = params as IAddWorksheetMergeMutationParams;
        if (unitId !== target.unitId || subUnitId !== target.subUnitId) return true;
        if (ranges.every((range) => seen.has(range))) return false;
        ranges.forEach((range) => seen.add(range));
        return true;
    });
}

function resolveRemovalStrip(
    accessor: IAccessor,
    worksheet: Worksheet,
    tables: readonly Table[],
    table: Table,
    axis: IRowColTypeEnum,
    moveStart: number,
    removeCount: number,
    removedRanges: readonly IRange[],
    clearedOnlyRanges: readonly IRange[] = []
): { fromRange?: IRange; toRange?: IRange } | false {
    const isRow = axis === IRowColTypeEnum.Row;
    const oldRange = table.getRange();
    const unitId = worksheet.getUnitId();
    const subUnitId = worksheet.getSheetId();
    const strip = isRow
        ? { ...oldRange, startRow: moveStart, endRow: MAX_ROW_COUNT - 1 }
        : { ...oldRange, startColumn: moveStart, endColumn: MAX_COLUMN_COUNT - 1 };

    let last = getLastCellToMove(worksheet, strip, isRow);
    const includeStripRange = (other: IRange) => {
        if (!Rectangle.intersects(strip, other)) return true;
        if (!Rectangle.contains(strip, other)) return false;
        last = Math.max(last, isRow ? other.endRow : other.endColumn);
        return true;
    };

    const merges = worksheet.getMergeData();
    if (!merges.every(includeStripRange)) return false;
    if (!tables.every((other) => other === table || includeStripRange(other.getRange()))) return false;

    // Physically removed rows/cols do not emit RemoveWorksheetMergeMutation, so reject any intersecting merge
    // (prevents tearing merges from the trailing edge or leaving dangling merges after shrink).
    for (const removed of removedRanges) {
        if (merges.some((merge) => Rectangle.intersects(removed, merge))) {
            return false;
        }
    }
    // Clear-only ranges (e.g. retained blank placeholder row) preserve contained merges but reject partial crosses.
    for (const cleared of clearedOnlyRanges) {
        if (merges.some((merge) => Rectangle.intersects(cleared, merge) && !Rectangle.contains(cleared, merge))) {
            return false;
        }
    }

    const fromRange = last >= moveStart
        ? (isRow
            ? { ...oldRange, startRow: moveStart, endRow: last }
            : { ...oldRange, startColumn: moveStart, endColumn: last })
        : undefined;
    const toRange = fromRange
        ? (isRow
            ? { ...oldRange, startRow: moveStart - removeCount, endRow: last - removeCount }
            : { ...oldRange, startColumn: moveStart - removeCount, endColumn: last - removeCount })
        : undefined;

    const affected = [...removedRanges, ...clearedOnlyRanges, ...(fromRange && toRange ? [fromRange, toRange] : [])];
    if (affected.length && !checkRangesEditablePermission(accessor, unitId, subUnitId, affected)) {
        return false;
    }

    return { fromRange, toRange };
}

function buildStripMoveMutations(
    accessor: IAccessor,
    target: ISheetTableRowColOperationCommandParams,
    fromRange: IRange | undefined,
    toRange: IRange | undefined
): { redos: IMutationInfo[]; undos: IMutationInfo[]; cellMove?: ITableRangeCellMove } | false {
    if (!fromRange || !toRange) {
        return { redos: [], undos: [] };
    }
    const { unitId, subUnitId, tableId } = target;
    const tableRangeService = accessor.get(TableRangeService);
    const move = tableRangeService.withExcludedMoveTable(tableId, () => getMoveRangeCommandMutations(
        accessor,
        { fromUnitId: unitId, fromSubUnitId: subUnitId, toSubUnitId: subUnitId, fromRange, toRange },
        { includeSelection: false, includeAutoHeight: false }
    ));
    if (!move) {
        return false;
    }
    const redos = getStripMoves(move.redos, target, RemoveWorksheetMergeMutation.id);
    const undos = getStripMoves(move.undos, target, AddWorksheetMergeMutation.id);
    const hasMoveRange = redos.some((mutation) => mutation.id === MoveRangeMutation.id);
    return {
        redos,
        undos,
        cellMove: hasMoveRange ? { unitId, subUnitId, fromRange, toRange } : undefined,
    };
}

function getTableRowColMutation(
    target: ISheetTableRowColOperationCommandParams,
    rowColOperation: ITableRangeRowColOperation,
    options?: { editId?: string; sortInfo?: ITableFilterJSON['tableSortInfo'] }
) {
    const { unitId, subUnitId, tableId } = target;
    return {
        id: SetSheetTableMutation.id,
        params: {
            unitId,
            subUnitId,
            tableId,
            config: {
                rowColOperation,
                ...(options && 'sortInfo' in options ? { sortInfo: options.sortInfo } : {}),
            },
            ...(options?.editId ? { editId: options.editId } : {}),
        },
    };
}

function insertTableCells(accessor: IAccessor, axis: IRowColTypeEnum, params?: ISheetTableInsertRowAtCommandParams) {
    if (!params) return false;
    const insertion = resolveInsertion(accessor, axis, params);
    if (!insertion) return false;

    const { table, worksheet, range, last, size, required, isRow } = insertion;
    const { unitId, subUnitId, index, count = 1 } = params;
    const redos: IMutationInfo[] = [];
    const undos: IMutationInfo[] = [];
    if (required > size) {
        const resize = (value: number) => isRow
            ? { id: SetWorksheetRowCountMutation.id, params: { unitId, subUnitId, rowCount: value } }
            : { id: SetWorksheetColumnCountMutation.id, params: { unitId, subUnitId, columnCount: value } };
        redos.push(resize(required));
        undos.push(resize(size));
    }

    const editId = generateRandomId();
    const undoEditId = generateRandomId();
    const undoTableMutation = getTableRowColMutation(params, {
        rowColType: axis,
        index,
        count,
        operationType: IRangeOperationTypeEnum.Delete,
        ...(isRow ? {} : { startColumn: range.startColumn }),
    }, { editId: undoEditId });
    redos.push(getTableRowColMutation(params, {
        rowColType: axis,
        index,
        count,
        operationType: IRangeOperationTypeEnum.Insert,
        ...(isRow
            ? {}
            : {
                columnsJson: accessor.get(TableManager).createInsertedColumns(table, count),
                startColumn: range.startColumn,
            }),
    }, { editId }));

    let cellMove: ITableRangeCellMove | undefined;
    if (last >= index) {
        const fromRange = isRow
            ? { ...range, startRow: index, endRow: last }
            : { ...range, startColumn: index, endColumn: last };
        const toRange = isRow
            ? { ...range, startRow: index + count, endRow: last + count }
            : { ...range, startColumn: index + count, endColumn: last + count };
        const move = buildStripMoveMutations(accessor, params, fromRange, toRange);
        if (!move) return false;
        cellMove = move.cellMove;
        redos.push(...move.redos);
        undos.unshift(...move.undos);
    }
    // Keep SetSheetTableMutation ahead of MoveRangeMutation on undo, matching all other Table row/col commands.
    undos.unshift(undoTableMutation);

    if (isRow) {
        const formula = getCalculatedColumnFillMutation(
            table,
            unitId,
            subUnitId,
            index,
            index + count - 1,
            () => accessor.get(LexerTreeBuilder)
        );
        if (formula) {
            redos.push(formula);
            undos.unshift({
                id: SetRangeValuesMutation.id,
                params: SetRangeValuesUndoMutationFactory(accessor, formula.params as ISetRangeValuesMutationParams),
            });
        }
    }

    const tableRangeIntercept = accessor.get(SheetInterceptorService).afterCommandExecute({
        id: TABLE_RANGE_EDIT_INTERCEPT_ID,
        params: {
            unitId,
            subUnitId,
            events: [{
                tableId: params.tableId,
                editId,
                undoEditId,
                edits: [{ kind: 'insert', axis: isRow ? 'row' : 'column', index, count }],
            }],
            ...(cellMove ? { cellMove } : {}),
        } satisfies ITableRangeEditBatch,
    });
    redos.push(...tableRangeIntercept.redos);
    undos.push(...tableRangeIntercept.undos);

    if (isRow && params.fromTab) {
        const columns = worksheet.getColumnManager().getVisibleCols(range.startColumn, range.endColumn);
        if (!columns.length) return false;
        const selection = { unitId, subUnitId, type: SelectionMoveType.MOVE_END, reveal: true };
        const select = (row: number, column: number) => {
            const cell = { ...cellToRange(row, column), rangeType: RANGE_TYPE.NORMAL };
            // Any merge at the destination moves below the inserted row.
            const primary = { ...cell, actualRow: row, actualColumn: column, isMerged: false, isMergedMainCell: false };
            return { id: SetSelectionsOperation.id, params: { ...selection, selections: [{ range: cell, primary }] } };
        };
        // Filtered rows can put the last visible cell above the physical end of the table.
        const selections = accessor.get(SheetsSelectionsService).getWorkbookSelections(unitId);
        const origin = selections.getSelectionsOfWorksheet(subUnitId)[0]?.range;
        const previousRow = origin && Rectangle.contains(range, origin) ? origin.startRow : index - 1;
        redos.push(select(index, columns[0].startColumn));
        undos.push(select(previousRow, columns[columns.length - 1].endColumn));
    }

    const commands = accessor.get(ICommandService);
    if (![...redos, ...undos].every(({ id }) => commands.hasCommand(id))) return false;
    return executeTableMutationSequence(accessor, unitId, redos, undos);
}

function removeTableColumns(
    accessor: IAccessor,
    commandId: string,
    params: ISheetTableInsertAtCommandParams,
    rawInterceptorParams: object
): boolean {
    const { unitId, subUnitId, tableId, index, count = 1 } = params;
    if (!Number.isInteger(count) || count <= 0 || !Number.isInteger(index)) {
        return false;
    }

    const target = getSheetCommandTarget(accessor.get(IUniverInstanceService), { unitId, subUnitId });
    if (!target) {
        return false;
    }

    const tableManager = accessor.get(TableManager);
    const table = tableManager.getTableById(unitId, tableId);
    if (!table || table.getSubunitId() !== subUnitId) {
        return false;
    }

    const oldRange = table.getRange();
    if (
        index < oldRange.startColumn
        || index + count - 1 > oldRange.endColumn
        || count >= oldRange.endColumn - oldRange.startColumn + 1
    ) {
        return false;
    }

    const removedRange: IRange = {
        startRow: oldRange.startRow,
        endRow: oldRange.endRow,
        startColumn: index,
        endColumn: index + count - 1,
    };
    const tables = tableManager.getTablesBySubunitId(unitId, subUnitId);
    const strip = resolveRemovalStrip(
        accessor,
        target.worksheet,
        tables,
        table,
        IRowColTypeEnum.Col,
        index + count,
        count,
        [removedRange]
    );
    if (!strip) {
        return false;
    }

    const move = buildStripMoveMutations(accessor, { unitId, subUnitId, tableId }, strip.fromRange, strip.toRange);
    if (!move) {
        return false;
    }

    const tailClearStart = strip.toRange ? Math.max(index, strip.toRange.endColumn + 1) : index;
    const clearTail = tailClearStart <= index + count - 1
        ? buildClearCellsMutation(
            accessor,
            target.worksheet,
            [{ startRow: oldRange.startRow, endRow: oldRange.endRow, startColumn: tailClearStart, endColumn: index + count - 1 }],
            unitId,
            subUnitId,
            true
        )
        : undefined;

    const tableInfo = table.getTableInfo();
    const columns: ITableColumnJson[] = [];
    const removedRelIndexes: number[] = [];
    const gap = index - oldRange.startColumn;
    for (let i = 0; i < count; i++) {
        removedRelIndexes.push(gap + i);
        const column = tableInfo.columns[gap + i];
        if (column) {
            columns.push(column);
        }
    }

    const removedFilters = buildRemovedColumnFilterMutations(unitId, table, removedRelIndexes);
    const oldSortInfo = table.getTableFilters().toJSON().tableSortInfo;
    const restoredSortInfo = oldSortInfo && removedRelIndexes.includes(oldSortInfo.columnIndex) ? oldSortInfo : undefined;
    const editId = generateRandomId();
    const undoEditId = generateRandomId();

    const sheetInterceptorService = accessor.get(SheetInterceptorService);
    const interceptorCommands = sheetInterceptorService.onCommandExecute({
        id: commandId,
        params: {
            ...rawInterceptorParams,
            tableName: tableInfo.name,
            removedColumnNames: columns.map((column) => column.displayName),
        },
    });
    const tableRangeIntercept = sheetInterceptorService.afterCommandExecute({
        id: TABLE_RANGE_EDIT_INTERCEPT_ID,
        params: {
            unitId,
            subUnitId,
            events: [{
                tableId,
                editId,
                undoEditId,
                edits: [{ kind: 'remove', axis: 'column', index, count }],
            }],
            ...(move.cellMove ? { cellMove: move.cellMove } : {}),
        } satisfies ITableRangeEditBatch,
    });

    const redos: IMutationInfo[] = [
        ...(interceptorCommands.preRedos ?? []),
        ...removedFilters.preRedos,
        ...(clearTail ? [clearTail.redo] : []),
        getTableRowColMutation({ unitId, subUnitId, tableId }, {
            operationType: IRangeOperationTypeEnum.Delete,
            rowColType: IRowColTypeEnum.Col,
            index,
            count,
            startColumn: oldRange.startColumn,
        }, { editId }),
        ...interceptorCommands.redos,
        ...move.redos,
        ...tableRangeIntercept.redos,
    ];
    const undos: IMutationInfo[] = [
        ...(interceptorCommands.preUndos ?? []),
        getTableRowColMutation({ unitId, subUnitId, tableId }, {
            operationType: IRangeOperationTypeEnum.Insert,
            rowColType: IRowColTypeEnum.Col,
            index,
            count,
            columnsJson: columns,
            startColumn: oldRange.startColumn,
        }, { editId: undoEditId, ...(restoredSortInfo ? { sortInfo: restoredSortInfo } : {}) }),
        ...interceptorCommands.undos,
        ...move.undos,
        ...(clearTail ? [clearTail.undo] : []),
        ...removedFilters.postUndos,
        ...tableRangeIntercept.undos,
    ];

    const commands = accessor.get(ICommandService);
    if (![...redos, ...undos].every(({ id }) => commands.hasCommand(id))) return false;
    return executeTableMutationSequence(accessor, unitId, redos, undos);
}

function insertAtSelection(accessor: IAccessor, axis: IRowColTypeEnum) {
    const target = getSheetCommandTarget(accessor.get(IUniverInstanceService));
    if (!target) return false;
    const selections = accessor.get(SheetsSelectionsService).getCurrentSelections();
    if (selections.length !== 1) return false;

    const { unitId, subUnitId } = target;
    const { range } = selections[0];
    const table = accessor.get(SheetsTableController).getContainerTableWithRange(unitId, subUnitId, range);
    if (!table) return false;

    const isRow = axis === IRowColTypeEnum.Row;
    const index = isRow ? range.startRow : range.startColumn;
    return insertTableCells(accessor, axis, {
        unitId,
        subUnitId,
        tableId: table.getId(),
        index,
        count: (isRow ? range.endRow : range.endColumn) - index + 1,
    });
}

export const SheetTableInsertRowCommand: ICommand<ISheetTableRowColOperationCommandParams> = {
    id: 'sheet.command.table-insert-row',
    type: CommandType.COMMAND,
    handler: (accessor) => insertAtSelection(accessor, IRowColTypeEnum.Row),
};

export const SheetTableInsertRowAtCommand: ICommand<ISheetTableInsertRowAtCommandParams> = {
    id: 'sheet.command.table-insert-row-at',
    type: CommandType.COMMAND,
    handler: (accessor, params) => insertTableCells(accessor, IRowColTypeEnum.Row, params),
};

export const SheetTableInsertColCommand: ICommand<ISheetTableRowColOperationCommandParams> = {
    id: 'sheet.command.table-insert-col',
    type: CommandType.COMMAND,
    handler: (accessor) => insertAtSelection(accessor, IRowColTypeEnum.Col),
};

export const SheetTableInsertColumnAtCommand: ICommand<ISheetTableInsertAtCommandParams> = {
    id: 'sheet.command.table-insert-column-at',
    type: CommandType.COMMAND,
    handler: (accessor, params) => insertTableCells(accessor, IRowColTypeEnum.Col, params),
};

export const SheetTableRemoveColumnAtCommand: ICommand<ISheetTableInsertAtCommandParams> = {
    id: 'sheet.command.table-remove-column-at',
    type: CommandType.COMMAND,
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }
        return removeTableColumns(accessor, SheetTableRemoveColumnAtCommand.id, params, params);
    },
};

export const SheetTableRemoveRowCommand: ICommand<ISheetTableRowColOperationCommandParams> = {
    id: 'sheet.command.table-remove-row',
    type: CommandType.COMMAND,
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const univerInstanceService = accessor.get(IUniverInstanceService);
        const target = getSheetCommandTarget(univerInstanceService, params);
        if (!target) {
            return false;
        }
        const { unitId, subUnitId, worksheet } = target;
        const sheetsSelectionsService = accessor.get(SheetsSelectionsService);
        const selections = sheetsSelectionsService.getCurrentSelections();
        if (!selections.length || selections.length > 1) {
            return false;
        }
        const selection = selections[0];
        const range = selection.range;
        const sheetsTableController = accessor.get(SheetsTableController);
        const table = sheetsTableController.getContainerTableWithRange(unitId, subUnitId, range);
        if (!table) return false;

        const body = table.getValidDataRange();
        if (!body || range.startRow < body.startRow || range.endRow > body.endRow) {
            return false;
        }

        const visibleRanges = getVisibleRanges(
            [{ ...range, startColumn: body.startColumn, endColumn: body.endColumn }],
            accessor,
            unitId,
            subUnitId
        );
        if (!visibleRanges.length) {
            return false;
        }

        const tableTarget = { unitId, subUnitId, tableId: table.getId() };
        const tableManager = accessor.get(TableManager);
        const tables = tableManager.getTablesBySubunitId(unitId, subUnitId);
        const bodyRowCount = body.endRow - body.startRow + 1;
        const totalVisibleRows = visibleRanges.reduce((sum, span) => sum + (span.endRow - span.startRow + 1), 0);
        const commandService = accessor.get(ICommandService);
        const sheetInterceptorService = accessor.get(SheetInterceptorService);

        // Clear the last data row in place to preserve the minimum table size.
        if (totalVisibleRows === bodyRowCount && bodyRowCount === 1) {
            if (worksheet.getMergeData().some((merge) => Rectangle.intersects(body, merge) && !Rectangle.contains(body, merge))) {
                return false;
            }
            if (!checkRangesEditablePermission(accessor, unitId, subUnitId, [body])) {
                return false;
            }
            if (isEmptyRow(worksheet, body.startRow, body)) {
                return true;
            }
            const clear = buildClearCellsMutation(accessor, worksheet, [body], unitId, subUnitId, false);
            if (!clear) {
                return true;
            }
            return executeTableMutationSequence(accessor, unitId, [clear.redo], [clear.undo]);
        }

        // Keep the first data row blank when all records are deleted.
        if (totalVisibleRows === bodyRowCount) {
            const shrinkCount = bodyRowCount - 1;
            const keptRowRange: IRange = { ...body, startRow: body.startRow, endRow: body.startRow };
            const removedTailRange: IRange = { ...body, startRow: body.startRow + 1, endRow: body.endRow };
            const strip = resolveRemovalStrip(
                accessor,
                worksheet,
                tables,
                table,
                IRowColTypeEnum.Row,
                body.endRow + 1,
                shrinkCount,
                [removedTailRange],
                [keptRowRange]
            );
            if (!strip) {
                return false;
            }
            const move = buildStripMoveMutations(accessor, tableTarget, strip.fromRange, strip.toRange);
            if (!move) {
                return false;
            }

            const clearKept = buildClearCellsMutation(accessor, worksheet, [keptRowRange], unitId, subUnitId, false);
            const tailClearStart = strip.toRange ? Math.max(body.startRow + 1, strip.toRange.endRow + 1) : body.startRow + 1;
            const clearTail = tailClearStart <= body.endRow
                ? buildClearCellsMutation(
                    accessor,
                    worksheet,
                    [{ ...body, startRow: tailClearStart, endRow: body.endRow }],
                    unitId,
                    subUnitId,
                    true
                )
                : undefined;

            const editId = generateRandomId();
            const undoEditId = generateRandomId();
            const tableRangeIntercept = sheetInterceptorService.afterCommandExecute({
                id: TABLE_RANGE_EDIT_INTERCEPT_ID,
                params: {
                    unitId,
                    subUnitId,
                    events: [{
                        tableId: table.getId(),
                        editId,
                        undoEditId,
                        edits: [{ kind: 'remove', axis: 'row', index: body.startRow + 1, count: shrinkCount }],
                    }],
                    ...(move.cellMove ? { cellMove: move.cellMove } : {}),
                } satisfies ITableRangeEditBatch,
            });

            const redos: IMutationInfo[] = [
                ...(clearKept ? [clearKept.redo] : []),
                ...(clearTail ? [clearTail.redo] : []),
                getTableRowColMutation(tableTarget, {
                    operationType: IRangeOperationTypeEnum.Delete,
                    rowColType: IRowColTypeEnum.Row,
                    index: body.startRow + 1,
                    count: shrinkCount,
                }, { editId }),
                ...move.redos,
                ...tableRangeIntercept.redos,
            ];
            const undos: IMutationInfo[] = [
                getTableRowColMutation(tableTarget, {
                    operationType: IRangeOperationTypeEnum.Insert,
                    rowColType: IRowColTypeEnum.Row,
                    index: body.startRow + 1,
                    count: shrinkCount,
                }, { editId: undoEditId }),
                ...move.undos,
                ...(clearTail ? [clearTail.undo] : []),
                ...(clearKept ? [clearKept.undo] : []),
                ...tableRangeIntercept.undos,
            ];

            if (![...redos, ...undos].every(({ id }) => commandService.hasCommand(id))) return false;
            return executeTableMutationSequence(accessor, unitId, redos, undos);
        }

        // Remove only the selected visible rows so filtered-out records stay in the table.
        // Check every affected range before moving cells. If a later removal fails, undo the completed ones.
        if (visibleRanges.length > 1) {
            for (const span of visibleRanges) {
                if (!resolveRemovalStrip(
                    accessor,
                    worksheet,
                    tables,
                    table,
                    IRowColTypeEnum.Row,
                    span.endRow + 1,
                    span.endRow - span.startRow + 1,
                    [span]
                )) {
                    return false;
                }
            }
        }

        const rollbackCommittedSpans = (undos: IMutationInfo[]) => {
            if (!undos.length) {
                return;
            }
            const rollback = sequenceExecute(undos, commandService);
            if (!rollback.result) {
                accessor.get(ILogService).error(
                    '[SheetsTable] Rollback failed during multi-span row removal',
                    undos[rollback.index]?.id,
                    rollback.error
                );
            }
        };

        const allRedos: IMutationInfo[] = [];
        const allUndos: IMutationInfo[] = [];
        for (const span of visibleRanges.slice().reverse()) {
            const removeRowCount = span.endRow - span.startRow + 1;
            const strip = resolveRemovalStrip(
                accessor,
                worksheet,
                tables,
                table,
                IRowColTypeEnum.Row,
                span.endRow + 1,
                removeRowCount,
                [span]
            );
            if (!strip) {
                rollbackCommittedSpans(allUndos);
                return false;
            }
            const move = buildStripMoveMutations(accessor, tableTarget, strip.fromRange, strip.toRange);
            if (!move) {
                rollbackCommittedSpans(allUndos);
                return false;
            }
            const tailClearStart = strip.toRange ? Math.max(span.startRow, strip.toRange.endRow + 1) : span.startRow;
            const clearTail = tailClearStart <= span.endRow
                ? buildClearCellsMutation(
                    accessor,
                    worksheet,
                    [{ ...body, startRow: tailClearStart, endRow: span.endRow }],
                    unitId,
                    subUnitId,
                    true
                )
                : undefined;

            const editId = generateRandomId();
            const undoEditId = generateRandomId();
            const tableRangeIntercept = sheetInterceptorService.afterCommandExecute({
                id: TABLE_RANGE_EDIT_INTERCEPT_ID,
                params: {
                    unitId,
                    subUnitId,
                    events: [{
                        tableId: table.getId(),
                        editId,
                        undoEditId,
                        edits: [{ kind: 'remove', axis: 'row', index: span.startRow, count: removeRowCount }],
                    }],
                    ...(move.cellMove ? { cellMove: move.cellMove } : {}),
                } satisfies ITableRangeEditBatch,
            });

            const spanRedos: IMutationInfo[] = [
                ...(clearTail ? [clearTail.redo] : []),
                getTableRowColMutation(tableTarget, {
                    operationType: IRangeOperationTypeEnum.Delete,
                    rowColType: IRowColTypeEnum.Row,
                    index: span.startRow,
                    count: removeRowCount,
                }, { editId }),
                ...move.redos,
                ...tableRangeIntercept.redos,
            ];
            const spanUndos: IMutationInfo[] = [
                getTableRowColMutation(tableTarget, {
                    operationType: IRangeOperationTypeEnum.Insert,
                    rowColType: IRowColTypeEnum.Row,
                    index: span.startRow,
                    count: removeRowCount,
                }, { editId: undoEditId }),
                ...move.undos,
                ...(clearTail ? [clearTail.undo] : []),
                ...tableRangeIntercept.undos,
            ];

            if (![...spanRedos, ...spanUndos].every(({ id }) => commandService.hasCommand(id))) {
                rollbackCommittedSpans(allUndos);
                return false;
            }
            const res = sequenceExecute(spanRedos, commandService);
            if (!res.result) {
                accessor.get(ILogService).error('[SheetsTable] Mutation failed', spanRedos[res.index]?.id, res.error);
                rollbackCommittedSpans(allUndos);
                return false;
            }
            allRedos.push(...spanRedos);
            allUndos.unshift(...spanUndos);
        }

        accessor.get(IUndoRedoService).pushUndoRedo({
            unitID: unitId,
            undoMutations: allUndos,
            redoMutations: allRedos,
        });
        return true;
    },
};

export const SheetTableRemoveColCommand: ICommand<ISheetTableRowColOperationCommandParams> = {
    id: 'sheet.command.table-remove-col',
    type: CommandType.COMMAND,
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }
        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService), params);
        if (!target) {
            return false;
        }
        const { unitId, subUnitId } = target;
        const selections = accessor.get(SheetsSelectionsService).getCurrentSelections();
        if (!selections.length || selections.length > 1) {
            return false;
        }
        const { range } = selections[0];
        const table = accessor.get(SheetsTableController).getContainerTableWithRange(unitId, subUnitId, range);
        if (!table) {
            return false;
        }
        return removeTableColumns(
            accessor,
            SheetTableRemoveColCommand.id,
            {
                unitId,
                subUnitId,
                tableId: table.getId(),
                index: range.startColumn,
                count: range.endColumn - range.startColumn + 1,
            },
            params
        );
    },
};

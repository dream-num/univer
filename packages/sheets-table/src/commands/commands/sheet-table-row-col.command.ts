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

import type { IAccessor, ICommand, IMutationInfo, IRange, Worksheet } from '@univerjs/core';
import type { IAddWorksheetMergeMutationParams, ISetRangeValuesMutationParams } from '@univerjs/sheets';
import {
    cellToRange,
    CommandType,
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
    getMoveRangeUndoRedoMutations,
    getSheetCommandTarget,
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
import type { ITableColumnJson, ITableRangeRowColOperation, ITableRowEdit } from '../../types/type';
import type { IMoveSheetTableMutationParams } from '../mutations/move-sheet-table.mutation';
import { SheetsTableController } from '../../controllers/sheets-table.controller';
import { TableManager } from '../../models/table-manager';
import { IRangeOperationTypeEnum, IRowColTypeEnum } from '../../types/type';
import { MoveSheetTableMutation } from '../mutations/move-sheet-table.mutation';
import { SetSheetTableMutation } from '../mutations/set-sheet-table.mutation';
import { getCalculatedColumnFillMutation } from '../utils/calculated-column';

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

function isEmptyRow(worksheet: Worksheet, row: number, range: IRange) {
    for (let col = range.startColumn; col <= range.endColumn; col++) {
        const cell = worksheet.getCellRaw(row, col);
        if (!isNullCell(cell) || cell?.ref) return false;
    }
    return true;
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

function getInsertionMoves(mutations: IMutationInfo[], target: ISheetTableRowColOperationCommandParams, mergeId: string) {
    const seen = new Set<IRange>();
    return mutations.filter(({ id, params }) => {
        // Moving from the first column can cover the whole table. Its anchor must stay in place.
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

function getTableRowColMutation(target: ISheetTableRowColOperationCommandParams, rowColOperation: ITableRangeRowColOperation) {
    const { unitId, subUnitId, tableId } = target;
    return {
        id: SetSheetTableMutation.id,
        params: { unitId, subUnitId, tableId, config: { rowColOperation } },
    };
}

function getTableRangeUpdateMutation(target: ISheetTableRowColOperationCommandParams, newRange: IRange, rowEdit: ITableRowEdit) {
    const { unitId, subUnitId, tableId } = target;
    return {
        id: SetSheetTableMutation.id,
        params: { unitId, subUnitId, tableId, config: { updateRange: { newRange, rowEdit } } },
    };
}

function insertTableCells(accessor: IAccessor, axis: IRowColTypeEnum, params?: ISheetTableInsertRowAtCommandParams) {
    if (!params) return false;
    const insertion = resolveInsertion(accessor, axis, params);
    if (!insertion) return false;

    const { table, worksheet, range, end, last, size, required, isRow } = insertion;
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

    const shiftsCells = last >= index;
    const undoTableMutation = isRow
        ? getTableRangeUpdateMutation(
            params,
            { ...range },
            { operationType: IRangeOperationTypeEnum.Delete, index, count, shiftsCells }
        )
        : getTableRowColMutation(params, {
            rowColType: axis,
            index,
            count,
            shiftsCells,
            operationType: IRangeOperationTypeEnum.Delete,
        });
    if (isRow) {
        redos.push(getTableRangeUpdateMutation(
            params,
            { ...range, endRow: end + count },
            { operationType: IRangeOperationTypeEnum.Insert, index, count, shiftsCells }
        ));
    } else {
        redos.push(getTableRowColMutation(params, {
            rowColType: axis,
            index,
            count,
            shiftsCells,
            operationType: IRangeOperationTypeEnum.Insert,
            columnsJson: accessor.get(TableManager).createInsertedColumns(table, count),
        }));
    }

    if (last >= index) {
        const fromRange = isRow
            ? { ...range, startRow: index, endRow: last }
            : { ...range, startColumn: index, endColumn: last };
        const toRange = isRow
            ? { ...range, startRow: index + count, endRow: last + count }
            : { ...range, startColumn: index + count, endColumn: last + count };
        const move = getMoveRangeCommandMutations(
            accessor,
            { fromUnitId: unitId, fromSubUnitId: subUnitId, toSubUnitId: subUnitId, fromRange, toRange },
            { includeSelection: false, includeAutoHeight: false }
        );
        if (!move) return false;
        redos.push(...getInsertionMoves(move.redos, params, RemoveWorksheetMergeMutation.id));
        undos.unshift(...getInsertionMoves(move.undos, params, AddWorksheetMergeMutation.id));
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

        if (params.fromTab) {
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
    }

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

        const { unitId, subUnitId, tableId, index, count = 1 } = params;
        if (count <= 0) {
            return false;
        }

        const univerInstanceService = accessor.get(IUniverInstanceService);
        const target = getSheetCommandTarget(univerInstanceService, { unitId, subUnitId });
        if (!target) {
            return false;
        }

        const table = accessor.get(TableManager).getTableById(unitId, tableId);
        if (!table || table.getSubunitId() !== subUnitId) {
            return false;
        }

        const oldRange = table.getRange();
        if (index < oldRange.startColumn || index + count - 1 > oldRange.endColumn || count >= oldRange.endColumn - oldRange.startColumn + 1) {
            return false;
        }

        const tableInfo = table.getTableInfo();
        const columns: ITableColumnJson[] = [];
        const gap = index - oldRange.startColumn;
        for (let i = 0; i < count; i++) {
            const column = tableInfo.columns[gap + i];
            if (column) {
                columns.push(column);
            }
        }

        const sheetInterceptorService = accessor.get(SheetInterceptorService);
        const interceptorCommands = sheetInterceptorService.onCommandExecute({
            id: SheetTableRemoveColumnAtCommand.id,
            params: {
                ...params,
                tableName: tableInfo.name,
                removedColumnNames: columns.map((column) => column.displayName),
            },
        });

        const colContentIndex = target.worksheet.getCellMatrix().getDataRange().endColumn;
        const moveRangeMutations = index + count <= colContentIndex
            ? getMoveRangeUndoRedoMutations(
                accessor,
                {
                    unitId,
                    subUnitId,
                    range: {
                        startRow: oldRange.startRow,
                        endRow: oldRange.endRow,
                        startColumn: index + count,
                        endColumn: colContentIndex,
                    },
                },
                {
                    unitId,
                    subUnitId,
                    range: {
                        startRow: oldRange.startRow,
                        endRow: oldRange.endRow,
                        startColumn: index,
                        endColumn: colContentIndex - count,
                    },
                }
            )
            : undefined;
        const redoShiftsCells = Boolean(moveRangeMutations?.redos.some((m) => m.id === MoveRangeMutation.id));
        const undoShiftsCells = Boolean(moveRangeMutations?.undos.some((m) => m.id === MoveRangeMutation.id));

        const redos: IMutationInfo[] = [
            ...(interceptorCommands.preRedos ?? []),
            {
                id: SetSheetTableMutation.id,
                params: {
                    unitId,
                    subUnitId,
                    tableId,
                    config: {
                        rowColOperation: {
                            operationType: IRangeOperationTypeEnum.Delete,
                            rowColType: IRowColTypeEnum.Col,
                            index,
                            count,
                            shiftsCells: redoShiftsCells,
                        },
                    },
                },
            },
            ...interceptorCommands.redos,
        ];
        const undos: IMutationInfo[] = [
            ...(interceptorCommands.preUndos ?? []),
            {
                id: SetSheetTableMutation.id,
                params: {
                    unitId,
                    subUnitId,
                    tableId,
                    config: {
                        rowColOperation: {
                            operationType: IRangeOperationTypeEnum.Insert,
                            rowColType: IRowColTypeEnum.Col,
                            index,
                            count,
                            columnsJson: columns,
                            shiftsCells: undoShiftsCells,
                        },
                    },
                },
            },
            ...interceptorCommands.undos,
        ];

        if (moveRangeMutations) {
            redos.push(...moveRangeMutations.redos);
            undos.push(...moveRangeMutations.undos);
        }

        return executeTableMutationSequence(accessor, unitId, redos, undos);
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
        const { unitId, subUnitId } = target;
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
        const removeRowCount = range.endRow - range.startRow + 1;
        const redos: IMutationInfo[] = [];
        const undos: IMutationInfo[] = [];

        const oldRange = table.getRange();
        const tableTarget = { unitId, subUnitId, tableId: table.getId() };
        const worksheet = target.worksheet;
        const rowContentIndex = worksheet.getCellMatrix().getDataRange().endRow;
        const moveRangeMutations = getMoveRangeUndoRedoMutations(
            accessor,
            {
                unitId,
                subUnitId,
                range: {
                    startRow: range.endRow + 1,
                    endRow: rowContentIndex,
                    startColumn: oldRange.startColumn,
                    endColumn: oldRange.endColumn,
                },
            },
            {
                unitId,
                subUnitId,
                range: {
                    startRow: range.startRow,
                    endRow: rowContentIndex - removeRowCount,
                    startColumn: oldRange.startColumn,
                    endColumn: oldRange.endColumn,
                },
            }
        );
        const redoShiftsCells = Boolean(moveRangeMutations?.redos.some((m) => m.id === MoveRangeMutation.id));
        const undoShiftsCells = Boolean(moveRangeMutations?.undos.some((m) => m.id === MoveRangeMutation.id));

        redos.push(getTableRangeUpdateMutation(
            tableTarget,
            { ...oldRange, endRow: oldRange.endRow - removeRowCount },
            { operationType: IRangeOperationTypeEnum.Delete, index: range.startRow, count: removeRowCount, shiftsCells: redoShiftsCells }
        ));
        undos.push(getTableRangeUpdateMutation(
            tableTarget,
            { ...oldRange },
            { operationType: IRangeOperationTypeEnum.Insert, index: range.startRow, count: removeRowCount, shiftsCells: undoShiftsCells }
        ));

        if (moveRangeMutations) {
            redos.push(...moveRangeMutations.redos);
            undos.push(...moveRangeMutations.undos);
        }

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

        return false;
    },
};

export const SheetTableRemoveColCommand: ICommand<ISheetTableRowColOperationCommandParams> = {
    id: 'sheet.command.table-remove-col',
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
        const { workbook, unitId, subUnitId } = target;
        const tableManager = accessor.get(TableManager);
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
        const removeColCount = range.endColumn - range.startColumn + 1;
        const redos: IMutationInfo[] = [];
        const undos: IMutationInfo[] = [];
        const oldRange = table.getRange();
        const worksheet = target.worksheet;
        const colContentIndex = worksheet.getCellMatrix().getDataRange().endColumn;
        const moveRangeMutations = getMoveRangeUndoRedoMutations(
            accessor,
            {
                unitId,
                subUnitId,
                range: {
                    startRow: oldRange.startRow,
                    endRow: oldRange.endRow,
                    startColumn: range.endColumn + 1,
                    endColumn: colContentIndex,
                },
            },
            {
                unitId,
                subUnitId,
                range: {
                    startRow: oldRange.startRow,
                    endRow: oldRange.endRow,
                    startColumn: range.startColumn,
                    endColumn: colContentIndex - removeColCount,
                },
            }
        );
        const redoShiftsCells = Boolean(moveRangeMutations?.redos.some((m) => m.id === MoveRangeMutation.id));
        const undoShiftsCells = Boolean(moveRangeMutations?.undos.some((m) => m.id === MoveRangeMutation.id));

        redos.push({
            id: SetSheetTableMutation.id,
            params: {
                unitId,
                subUnitId,
                tableId: table.getId(),
                config: {
                    rowColOperation: {
                        operationType: IRangeOperationTypeEnum.Delete,
                        rowColType: IRowColTypeEnum.Col,
                        index: range.startColumn,
                        count: removeColCount,
                        shiftsCells: redoShiftsCells,
                    },
                },
            },
        });

        const tableInfo = table.getTableInfo();
        const columns: ITableColumnJson[] = [];
        const gap = range.startColumn - oldRange.startColumn;
        for (let i = 0; i < removeColCount; i++) {
            const column = tableInfo.columns[gap + i];
            if (column) {
                columns.push(column);
            }
        }
        const sheetInterceptorService = accessor.get(SheetInterceptorService);
        const interceptorCommands = sheetInterceptorService.onCommandExecute({
            id: SheetTableRemoveColCommand.id,
            params: {
                ...params,
                tableName: tableInfo.name,
                removedColumnNames: columns.map((column) => column.displayName),
            },
        });
        redos.unshift(...(interceptorCommands.preRedos ?? []));
        redos.push(...interceptorCommands.redos);
        undos.unshift(...(interceptorCommands.preUndos ?? []));
        undos.push({
            id: SetSheetTableMutation.id,
            params: {
                unitId,
                subUnitId,
                tableId: table.getId(),
                config: {
                    rowColOperation: {
                        operationType: IRangeOperationTypeEnum.Insert,
                        rowColType: IRowColTypeEnum.Col,
                        index: range.startColumn,
                        count: removeColCount,
                        columnsJson: columns,
                        shiftsCells: undoShiftsCells,
                    },
                },
            },
        });
        undos.push(...interceptorCommands.undos);

        if (moveRangeMutations) {
            redos.push(...moveRangeMutations.redos);
            undos.push(...moveRangeMutations.undos);
        }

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

        return false;
    },
};

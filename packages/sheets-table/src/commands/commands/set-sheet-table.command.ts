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

import type { IAccessor, ICommand, IMutationInfo, IRange } from '@univerjs/core';
import type { ISetRangeValuesMutationParams } from '@univerjs/sheets';
import {
    CommandType,
    generateRandomId,
    ICommandService,
    ILogService,
    IPermissionService,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleService,
    sequenceExecute,
} from '@univerjs/core';
import { IDefinedNamesService, LexerTreeBuilder } from '@univerjs/engine-formula';
import {
    checkRangesEditablePermission,
    SetRangeValuesMutation,
    SetRangeValuesUndoMutationFactory,
    SheetInterceptorService,
    WorkbookEditablePermission,
} from '@univerjs/sheets';
import type { LocaleKey } from '../../locale/types';
import type { Table } from '../../models/table';
import type { ITableRangeEditBatch, ITableRangeEditStep } from '../../services/table-range.service';
import type { ITableColumnJson, ITableFilterButtonConfig, ITableRangeRowColOperation, ITableRangeUpdate, ITableSetConfig } from '../../types/type';
import { TableManager } from '../../models/table-manager';
import { TABLE_RANGE_EDIT_INTERCEPT_ID } from '../../services/table-range.service';
import { IRangeOperationTypeEnum, IRowColTypeEnum } from '../../types/type';
import { getExistingNamesSet } from '../../util';
import { hasTableDataRows } from '../../util/table-geometry';
import { validateSheetTableName } from '../../util/table-name';
import { SetSheetTableMutation } from '../mutations/set-sheet-table.mutation';
import { getCalculatedColumnFillMutation } from '../utils/calculated-column';
import { buildRemovedColumnFilterMutations, computeLostFilterOutRows } from '../utils/table-filter-undo';

export interface ISetSheetTableCommandParams extends ITableSetConfig {
    unitId: string;
    tableId: string;
    oldTableName?: string;
}

function isValidAxisOperation(start: number, end: number, index: number, count: number, inserting: boolean): boolean {
    return inserting
        ? index >= start && index <= end + 1
        : index >= start && index + count - 1 <= end;
}

function resolveUpdatedTableRange(
    oldRange: IRange,
    rowColOperation?: ITableRangeRowColOperation,
    updateRange?: ITableRangeUpdate
): IRange | null {
    if (rowColOperation) {
        const { operationType, rowColType, index, count } = rowColOperation;
        if (!Number.isInteger(count) || count <= 0 || !Number.isInteger(index)) {
            return null;
        }
        const inserting = operationType === IRangeOperationTypeEnum.Insert;
        const delta = inserting ? count : -count;
        if (rowColType === IRowColTypeEnum.Row) {
            if (!isValidAxisOperation(oldRange.startRow, oldRange.endRow, index, count, inserting)) {
                return null;
            }
            return { ...oldRange, endRow: oldRange.endRow + delta };
        }
        if (rowColType === IRowColTypeEnum.Col) {
            if (!isValidAxisOperation(oldRange.startColumn, oldRange.endColumn, index, count, inserting)) {
                return null;
            }
            return { ...oldRange, endColumn: oldRange.endColumn + delta };
        }
        return oldRange;
    }
    return updateRange ? updateRange.newRange : oldRange;
}

function applyCalculatedColumnConfig(
    accessor: IAccessor,
    table: Table,
    params: ISetSheetTableCommandParams,
    oldTableConfig: ITableSetConfig,
    newTableConfig: ITableSetConfig,
    cellRedos: IMutationInfo[],
    cellUndos: IMutationInfo[]
): boolean {
    const calculatedColumn = params.calculatedColumn;
    if (!calculatedColumn) {
        return true;
    }
    const { columnId, formula, formulaIsArray } = calculatedColumn;
    const column = table.getColumn(columnId);
    if (!column || typeof formula !== 'string' || (formulaIsArray !== undefined && typeof formulaIsArray !== 'boolean')) {
        return false;
    }
    // Combining a structural edit and a fill would make the formula anchor ambiguous.
    if (params.updateRange || params.rowColOperation) {
        return false;
    }
    const range = table.getValidDataRange();
    if (!range) {
        return false;
    }
    const columnIndex = table.getTableInfo().columns.findIndex((item) => item.id === columnId);
    const sheetColumn = range.startColumn + columnIndex;
    const editRange = { ...range, startColumn: sheetColumn, endColumn: sheetColumn };
    if (!checkRangesEditablePermission(accessor, params.unitId, table.getSubunitId(), [editRange])) {
        return false;
    }
    const normalized = formula.trim();
    if (normalized === '=') {
        return false;
    }
    oldTableConfig.calculatedColumn = { columnId, formula: column.formula, formulaIsArray: column.formulaIsArray };
    newTableConfig.calculatedColumn = {
        columnId,
        formula: normalized && !normalized.startsWith('=') ? `=${normalized}` : normalized,
        formulaIsArray: normalized ? formulaIsArray ?? column.formulaIsArray : undefined,
    };
    const fill = getCalculatedColumnFillMutation(
        table,
        params.unitId,
        table.getSubunitId(),
        range.startRow,
        range.endRow,
        () => accessor.get(LexerTreeBuilder),
        newTableConfig.calculatedColumn
    );
    if (fill) {
        cellRedos.push(fill);
        cellUndos.push({
            id: SetRangeValuesMutation.id,
            params: SetRangeValuesUndoMutationFactory(accessor, fill.params as ISetRangeValuesMutationParams),
        });
    }
    return true;
}

function applyFilterButtonsConfig(
    accessor: IAccessor,
    table: Table,
    unitId: string,
    filterButtons: ITableFilterButtonConfig | undefined,
    oldTableConfig: ITableSetConfig,
    newTableConfig: ITableSetConfig
): boolean {
    if (!filterButtons) {
        return true;
    }
    if (accessor.get(IPermissionService).getPermissionPoint(new WorkbookEditablePermission(unitId).id)?.value === false) {
        return false;
    }
    const { showAutoFilter, columns } = filterButtons;
    if (showAutoFilter !== undefined && typeof showAutoFilter !== 'boolean') {
        return false;
    }
    const entries = Object.entries(columns ?? {});
    if (entries.some(([id, visible]) => !table.getColumn(id) || typeof visible !== 'boolean')) {
        return false;
    }
    oldTableConfig.filterButtons = {
        ...(showAutoFilter === undefined ? {} : { showAutoFilter: table.isShowAutoFilter() }),
        columns: Object.fromEntries(entries.map(([id]) => [id, table.getColumn(id)!.isShowFilterButton()])),
    };
    newTableConfig.filterButtons = {
        ...(showAutoFilter === undefined ? {} : { showAutoFilter }),
        columns: Object.fromEntries(entries),
    };
    return true;
}

function applyTableNameConfig(
    accessor: IAccessor,
    tableManager: TableManager,
    table: Table,
    unitId: string,
    name: string | undefined,
    oldTableConfig: ITableSetConfig,
    newTableConfig: ITableSetConfig
): boolean {
    if (!name) {
        return true;
    }
    const existingNamesSet = getExistingNamesSet(unitId, {
        univerInstanceService: accessor.get(IUniverInstanceService),
        tableManager,
        definedNamesService: accessor.get(IDefinedNamesService),
    });
    if (!validateSheetTableName(name, existingNamesSet).valid) {
        accessor.get(ILogService).warn(accessor.get(LocaleService).t<LocaleKey>('sheets-table.tableNameError'));
        return false;
    }
    oldTableConfig.name = table.getDisplayName();
    newTableConfig.name = name;
    return true;
}

function resolveResizeColumns(
    tableManager: TableManager,
    table: Table,
    oldRange: IRange,
    updateRange: ITableRangeUpdate
): { redoInserted?: ITableColumnJson[]; undoInserted?: ITableColumnJson[]; removedRelIndexes: number[] } {
    const newRange = updateRange.newRange;
    if (newRange.startColumn === oldRange.startColumn && newRange.endColumn === oldRange.endColumn) {
        return {
            redoInserted: updateRange.insertedColumns,
            removedRelIndexes: [],
        };
    }

    const existingColumns = table.getTableInfo().columns;
    const overlapStart = Math.max(oldRange.startColumn, newRange.startColumn);
    const overlapEnd = Math.min(oldRange.endColumn, newRange.endColumn);
    if (overlapStart > overlapEnd) {
        const newColCount = Math.max(0, newRange.endColumn - newRange.startColumn + 1);
        const redoInserted = updateRange.insertedColumns !== undefined
            ? updateRange.insertedColumns
            : (newColCount > 0 ? tableManager.createInsertedColumns(table, newColCount) : undefined);
        return {
            redoInserted,
            undoInserted: existingColumns.length ? existingColumns : undefined,
            removedRelIndexes: existingColumns.map((_, index) => index),
        };
    }

    const removeLeft = overlapStart - oldRange.startColumn;
    const removeRight = oldRange.endColumn - overlapEnd;
    const addLeft = Math.max(0, oldRange.startColumn - newRange.startColumn);
    const addRight = Math.max(0, newRange.endColumn - oldRange.endColumn);
    const addCount = addLeft + addRight;

    const removedRelIndexes: number[] = [];
    const undoInserted: ITableColumnJson[] = [];
    for (let i = 0; i < removeLeft; i++) {
        removedRelIndexes.push(i);
        if (existingColumns[i]) {
            undoInserted.push(existingColumns[i]);
        }
    }
    for (let i = existingColumns.length - removeRight; i < existingColumns.length; i++) {
        removedRelIndexes.push(i);
        if (existingColumns[i]) {
            undoInserted.push(existingColumns[i]);
        }
    }

    const redoInserted = updateRange.insertedColumns !== undefined
        ? updateRange.insertedColumns
        : (addCount > 0 ? tableManager.createInsertedColumns(table, addCount) : undefined);
    return {
        redoInserted,
        undoInserted: undoInserted.length ? undoInserted : undefined,
        removedRelIndexes,
    };
}

function applyStructuralConfig(
    tableManager: TableManager,
    table: Table,
    oldRange: IRange,
    finalRange: IRange,
    params: ISetSheetTableCommandParams,
    oldTableConfig: ITableSetConfig,
    newTableConfig: ITableSetConfig
): { filterPreRedos: IMutationInfo[]; filterPostUndos: IMutationInfo[] } {
    const { rowColOperation, updateRange, options, theme } = params;
    let removedRelIndexes: number[] = [];
    if (rowColOperation) {
        const inserting = rowColOperation.operationType === IRangeOperationTypeEnum.Insert;
        oldTableConfig.rowColOperation = {
            operationType: inserting ? IRangeOperationTypeEnum.Delete : IRangeOperationTypeEnum.Insert,
            rowColType: rowColOperation.rowColType,
            index: rowColOperation.index,
            count: rowColOperation.count,
        };
        newTableConfig.rowColOperation = { ...rowColOperation };
        if (rowColOperation.rowColType === IRowColTypeEnum.Col) {
            const { index, count, columnsJson } = rowColOperation;
            newTableConfig.rowColOperation.startColumn = oldRange.startColumn;
            oldTableConfig.rowColOperation.startColumn = oldRange.startColumn;
            if (inserting) {
                newTableConfig.rowColOperation.columnsJson = columnsJson !== undefined
                    ? columnsJson
                    : tableManager.createInsertedColumns(table, count);
            } else {
                const first = index - oldRange.startColumn;
                oldTableConfig.rowColOperation.columnsJson = table.getTableInfo().columns.slice(first, first + count);
                removedRelIndexes = Array.from({ length: count }, (_, offset) => first + offset);
            }
        }
    }
    if (updateRange) {
        const { redoInserted, undoInserted, removedRelIndexes: resizeRemoved } = resolveResizeColumns(
            tableManager,
            table,
            oldRange,
            updateRange
        );
        removedRelIndexes = resizeRemoved;
        oldTableConfig.updateRange = {
            newRange: oldRange,
            ...(undoInserted !== undefined ? { insertedColumns: undoInserted } : {}),
        };
        newTableConfig.updateRange = {
            newRange: updateRange.newRange,
            ...(redoInserted !== undefined ? { insertedColumns: redoInserted } : {}),
        };
    }
    if (options) {
        oldTableConfig.options = {
            ...(options.showHeader !== undefined && { showHeader: table.isShowHeader() }),
            ...(options.showFooter !== undefined && { showFooter: table.isShowFooter() }),
        };
        newTableConfig.options = options;
    }
    if (theme) {
        oldTableConfig.theme = table.getTableStyleId();
        newTableConfig.theme = theme;
    }

    const oldSortInfo = table.getTableFilters().toJSON().tableSortInfo;
    if (oldSortInfo && !('sortInfo' in params) && removedRelIndexes.includes(oldSortInfo.columnIndex)) {
        oldTableConfig.sortInfo = oldSortInfo;
    }

    const removedFilters = buildRemovedColumnFilterMutations(params.unitId, table, removedRelIndexes);
    if (!removedFilters.hasRemovedFilters && (options || rowColOperation || updateRange)) {
        const lostRows = computeLostFilterOutRows(
            table,
            finalRange,
            options?.showHeader ?? table.isShowHeader(),
            options?.showFooter ?? table.isShowFooter(),
            rowColOperation
        );
        if (lostRows?.length) {
            oldTableConfig.restoredFilterOutRows = lostRows;
        }
    }
    return {
        filterPreRedos: removedFilters.preRedos,
        filterPostUndos: removedFilters.postUndos,
    };
}

function buildTableRangeEdits(params: ISetSheetTableCommandParams): ITableRangeEditStep[] {
    const { options, rowColOperation, updateRange } = params;
    const edits: ITableRangeEditStep[] = [];
    if (options && (options.showHeader !== undefined || options.showFooter !== undefined)) {
        edits.push({
            kind: 'visibility',
            ...(options.showHeader !== undefined ? { showHeader: options.showHeader } : {}),
            ...(options.showFooter !== undefined ? { showFooter: options.showFooter } : {}),
        });
    }
    if (rowColOperation) {
        edits.push({
            kind: rowColOperation.operationType === IRangeOperationTypeEnum.Insert ? 'insert' : 'remove',
            axis: rowColOperation.rowColType === IRowColTypeEnum.Row ? 'row' : 'column',
            index: rowColOperation.index,
            count: rowColOperation.count,
        });
    } else if (updateRange) {
        edits.push({ kind: 'resize', newRange: updateRange.newRange });
    }
    return edits;
}

function validateLayoutUpdate(table: Table, params: ISetSheetTableCommandParams, oldRange: IRange): boolean {
    const { options, rowColOperation, updateRange } = params;
    const finalRange = resolveUpdatedTableRange(oldRange, rowColOperation, updateRange);
    if (!finalRange) {
        return false;
    }
    if (!options && !rowColOperation && !updateRange) {
        return true;
    }
    return hasTableDataRows(
        finalRange,
        options?.showHeader ?? table.isShowHeader(),
        options?.showFooter ?? table.isShowFooter()
    );
}

function collectTableRangeMutations(
    sheetInterceptorService: SheetInterceptorService,
    unitId: string,
    subUnitId: string,
    tableId: string,
    params: ISetSheetTableCommandParams,
    editId: string | undefined,
    undoEditId: string | undefined
): { redos: IMutationInfo[]; undos: IMutationInfo[] } {
    const edits = buildTableRangeEdits(params);
    if (!edits.length) {
        return { redos: [], undos: [] };
    }
    return sheetInterceptorService.afterCommandExecute({
        id: TABLE_RANGE_EDIT_INTERCEPT_ID,
        params: {
            unitId,
            subUnitId,
            events: [{ tableId, ...(editId ? { editId } : {}), ...(undoEditId ? { undoEditId } : {}), edits }],
        } satisfies ITableRangeEditBatch,
    });
}

export const SetSheetTableCommand: ICommand<ISetSheetTableCommandParams> = {
    id: 'sheet.command.set-table-config',
    type: CommandType.COMMAND,
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const { unitId, tableId, name, updateRange, rowColOperation, filterButtons } = params;
        const tableManager = accessor.get(TableManager);
        const table = tableManager.getTableById(unitId, tableId);
        // Reject conflicting rowColOperation + updateRange combinations so tableRangeChanged$
        // never broadcasts an invalid intermediate layout before applying the second change.
        if (!table || (rowColOperation && updateRange)) {
            return false;
        }

        const oldRange = table.getRange();
        const finalRange = resolveUpdatedTableRange(oldRange, rowColOperation, updateRange);
        if (!finalRange || !validateLayoutUpdate(table, params, oldRange)) {
            return false;
        }

        const cellRedos: IMutationInfo[] = [];
        const cellUndos: IMutationInfo[] = [];
        const oldTableConfig: ITableSetConfig = {};
        const newTableConfig: ITableSetConfig = {};
        if (!applyCalculatedColumnConfig(accessor, table, params, oldTableConfig, newTableConfig, cellRedos, cellUndos)
            || !applyFilterButtonsConfig(accessor, table, unitId, filterButtons, oldTableConfig, newTableConfig)
            || !applyTableNameConfig(accessor, tableManager, table, unitId, name, oldTableConfig, newTableConfig)) {
            return false;
        }
        const { filterPreRedos, filterPostUndos } = applyStructuralConfig(
            tableManager,
            table,
            oldRange,
            finalRange,
            params,
            oldTableConfig,
            newTableConfig
        );

        const subUnitId = table.getSubunitId();
        const hasRangeEdits = buildTableRangeEdits(params).length > 0;
        const editId = hasRangeEdits ? generateRandomId() : undefined;
        const undoEditId = hasRangeEdits ? generateRandomId() : undefined;
        const sheetInterceptorService = accessor.get(SheetInterceptorService);
        const interceptorCommands = sheetInterceptorService.onCommandExecute({
            id: SetSheetTableCommand.id,
            params: { ...params, oldTableName: oldTableConfig.name },
        });
        const tableRangeIntercept = collectTableRangeMutations(
            sheetInterceptorService,
            unitId,
            subUnitId,
            tableId,
            params,
            editId,
            undoEditId
        );
        const redos = [
            ...(interceptorCommands.preRedos ?? []),
            ...filterPreRedos,
            {
                id: SetSheetTableMutation.id,
                params: { unitId, subUnitId, tableId, config: newTableConfig, ...(editId ? { editId } : {}) },
            },
            ...cellRedos,
            ...interceptorCommands.redos,
            ...tableRangeIntercept.redos,
        ];
        const undos = [
            ...(interceptorCommands.preUndos ?? []),
            {
                id: SetSheetTableMutation.id,
                params: { unitId, subUnitId, tableId, config: oldTableConfig, ...(undoEditId ? { editId: undoEditId } : {}) },
            },
            ...filterPostUndos,
            ...cellUndos,
            ...interceptorCommands.undos,
            ...tableRangeIntercept.undos,
        ];

        const commandService = accessor.get(ICommandService);
        const res = sequenceExecute(redos, commandService);
        if (!res.result) {
            const preCount = interceptorCommands.preRedos?.length ?? 0;
            const tableMutationIndex = preCount + filterPreRedos.length;
            if (res.index > preCount && res.index <= tableMutationIndex) {
                const committedFilterCount = res.index - preCount;
                sequenceExecute(filterPostUndos.slice(filterPreRedos.length - committedFilterCount), commandService);
            } else if (res.index > tableMutationIndex) {
                const committedPostCount = res.index - tableMutationIndex - 1;
                const undoTableMutation = undos[interceptorCommands.preUndos?.length ?? 0];
                const rollbackMutations: IMutationInfo[] = [
                    ...(undoTableMutation ? [undoTableMutation] : []),
                    ...filterPostUndos,
                    ...(committedPostCount > 0 ? cellUndos.slice(0, Math.min(committedPostCount, cellUndos.length)) : []),
                ];
                sequenceExecute(rollbackMutations, commandService);
            }
            return false;
        }

        accessor.get(IUndoRedoService).pushUndoRedo({
            unitID: unitId,
            undoMutations: undos,
            redoMutations: redos,
        });

        return true;
    },
};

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
import type { ITableRangeEditEvent, ITableRangeEditStep } from '../../services/table-range.service';
import type { ITableFilterButtonConfig, ITableRangeRowColOperation, ITableRangeUpdate, ITableSetConfig } from '../../types/type';
import { TableManager } from '../../models/table-manager';
import { TABLE_RANGE_EDIT_INTERCEPT_ID } from '../../services/table-range.service';
import { IRangeOperationTypeEnum, IRowColTypeEnum } from '../../types/type';
import { getExistingNamesSet } from '../../util';
import { hasTableDataRows } from '../../util/table-geometry';
import { validateSheetTableName } from '../../util/table-name';
import { SetSheetTableMutation } from '../mutations/set-sheet-table.mutation';
import { getCalculatedColumnFillMutation } from '../utils/calculated-column';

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

function applyStructuralConfig(
    tableManager: TableManager,
    table: Table,
    oldRange: IRange,
    params: ISetSheetTableCommandParams,
    oldTableConfig: ITableSetConfig,
    newTableConfig: ITableSetConfig
): void {
    const { rowColOperation, updateRange, options, theme } = params;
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
            if (inserting) {
                newTableConfig.rowColOperation.columnsJson = tableManager.createInsertedColumns(table, count, columnsJson);
            } else {
                const first = index - oldRange.startColumn;
                oldTableConfig.rowColOperation.columnsJson = table.getTableInfo().columns.slice(first, first + count);
            }
        }
    }
    if (updateRange) {
        oldTableConfig.updateRange = { newRange: oldRange };
        newTableConfig.updateRange = { newRange: updateRange.newRange };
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
    params: ISetSheetTableCommandParams
): { redos: IMutationInfo[]; undos: IMutationInfo[] } {
    const edits = buildTableRangeEdits(params);
    if (!edits.length) {
        return { redos: [], undos: [] };
    }
    return sheetInterceptorService.afterCommandExecute({
        id: TABLE_RANGE_EDIT_INTERCEPT_ID,
        params: { unitId, subUnitId, tableId, edits } satisfies ITableRangeEditEvent,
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
        if (!validateLayoutUpdate(table, params, oldRange)) {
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
        applyStructuralConfig(tableManager, table, oldRange, params, oldTableConfig, newTableConfig);

        const subUnitId = table.getSubunitId();
        const sheetInterceptorService = accessor.get(SheetInterceptorService);
        const interceptorCommands = sheetInterceptorService.onCommandExecute({
            id: SetSheetTableCommand.id,
            params: { ...params, oldTableName: oldTableConfig.name },
        });
        const tableRangeIntercept = collectTableRangeMutations(sheetInterceptorService, unitId, subUnitId, tableId, params);
        const redos = [
            ...(interceptorCommands.preRedos ?? []),
            { id: SetSheetTableMutation.id, params: { unitId, subUnitId, tableId, config: newTableConfig } },
            ...cellRedos,
            ...interceptorCommands.redos,
            ...tableRangeIntercept.redos,
        ];
        const undos = [
            ...(interceptorCommands.preUndos ?? []),
            { id: SetSheetTableMutation.id, params: { unitId, subUnitId, tableId, config: oldTableConfig } },
            ...cellUndos,
            ...interceptorCommands.undos,
            ...tableRangeIntercept.undos,
        ];

        if (!sequenceExecute(redos, accessor.get(ICommandService)).result) {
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

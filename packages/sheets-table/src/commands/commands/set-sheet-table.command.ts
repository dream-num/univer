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

import type { ICommand, IMutationInfo } from '@univerjs/core';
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
import type { ITableRangeEditEvent, ITableRangeEditStep } from '../../services/table-range.service';
import type { ITableSetConfig } from '../../types/type';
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

export const SetSheetTableCommand: ICommand<ISetSheetTableCommandParams> = {
    id: 'sheet.command.set-table-config',
    type: CommandType.COMMAND,
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const { unitId, tableId, name, updateRange, rowColOperation, theme, filterButtons, options } = params;
        const tableManager = accessor.get(TableManager);
        const table = tableManager.getTableById(unitId, tableId);

        if (!table) {
            return false;
        }

        // Reject conflicting rowColOperation + updateRange combinations so tableRangeChanged$
        // never broadcasts an invalid intermediate layout before applying the second change.
        if (rowColOperation && updateRange) {
            return false;
        }

        const oldRange = table.getRange();
        const finalShowHeader = options?.showHeader ?? table.isShowHeader();
        const finalShowFooter = options?.showFooter ?? table.isShowFooter();
        let finalRange = oldRange;
        if (rowColOperation) {
            const { operationType, rowColType, index, count } = rowColOperation;
            if (!Number.isInteger(count) || count <= 0 || !Number.isInteger(index)) {
                return false;
            }
            if (rowColType === IRowColTypeEnum.Row) {
                if (operationType === IRangeOperationTypeEnum.Insert) {
                    if (index < oldRange.startRow || index > oldRange.endRow + 1) {
                        return false;
                    }
                    finalRange = { ...oldRange, endRow: oldRange.endRow + count };
                } else {
                    if (index < oldRange.startRow || index + count - 1 > oldRange.endRow) {
                        return false;
                    }
                    finalRange = { ...oldRange, endRow: oldRange.endRow - count };
                }
            } else if (rowColType === IRowColTypeEnum.Col) {
                if (operationType === IRangeOperationTypeEnum.Insert) {
                    if (index < oldRange.startColumn || index > oldRange.endColumn + 1) {
                        return false;
                    }
                    finalRange = { ...oldRange, endColumn: oldRange.endColumn + count };
                } else {
                    if (index < oldRange.startColumn || index + count - 1 > oldRange.endColumn) {
                        return false;
                    }
                    finalRange = { ...oldRange, endColumn: oldRange.endColumn - count };
                }
            }
        } else if (updateRange) {
            finalRange = updateRange.newRange;
        }

        if ((options || rowColOperation || updateRange) && !hasTableDataRows(finalRange, finalShowHeader, finalShowFooter)) {
            return false;
        }

        const cellRedos: IMutationInfo[] = [];
        const cellUndos: IMutationInfo[] = [];
        const oldTableConfig: ITableSetConfig = {};
        const newTableConfig: ITableSetConfig = {};
        if (params.calculatedColumn) {
            const { columnId, formula, formulaIsArray } = params.calculatedColumn;
            const column = table.getColumn(columnId);
            if (!column || typeof formula !== 'string' || (formulaIsArray !== undefined && typeof formulaIsArray !== 'boolean')) {
                return false;
            }
            // Combining a structural edit and a fill would make the formula anchor ambiguous.
            if (updateRange || rowColOperation) {
                return false;
            }
            const range = table.getValidDataRange();
            if (!range) {
                return false;
            }
            const columnIndex = table.getTableInfo().columns.findIndex((item) => item.id === columnId);
            const sheetColumn = range.startColumn + columnIndex;
            const editRange = { ...range, startColumn: sheetColumn, endColumn: sheetColumn };
            if (!checkRangesEditablePermission(accessor, unitId, table.getSubunitId(), [editRange])) {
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
            const fill = getCalculatedColumnFillMutation(table, unitId, table.getSubunitId(), range.startRow, range.endRow, () => accessor.get(LexerTreeBuilder), newTableConfig.calculatedColumn);
            if (fill) {
                cellRedos.push(fill);
                cellUndos.push({
                    id: SetRangeValuesMutation.id,
                    params: SetRangeValuesUndoMutationFactory(accessor, fill.params as ISetRangeValuesMutationParams),
                });
            }
        }
        if (filterButtons) {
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
        }
        if (name) {
            const existingNamesSet = getExistingNamesSet(unitId, {
                univerInstanceService: accessor.get(IUniverInstanceService),
                tableManager,
                definedNamesService: accessor.get(IDefinedNamesService),
            });
            const tableNameValidation = validateSheetTableName(name, existingNamesSet);
            if (!tableNameValidation.valid) {
                const logService = accessor.get(ILogService);
                const localeService = accessor.get(LocaleService);
                logService.warn(localeService.t<LocaleKey>('sheets-table.tableNameError'));
                return false;
            }

            oldTableConfig.name = table.getDisplayName();
            newTableConfig.name = name;
        }

        if (rowColOperation) {
            oldTableConfig.rowColOperation = {
                operationType: rowColOperation.operationType === IRangeOperationTypeEnum.Insert ? IRangeOperationTypeEnum.Delete : IRangeOperationTypeEnum.Insert,
                rowColType: rowColOperation.rowColType,
                index: rowColOperation.index,
                count: rowColOperation.count,
            };
            newTableConfig.rowColOperation = { ...rowColOperation };
            if (rowColOperation.rowColType === 'column') {
                const { index, count, columnsJson } = rowColOperation;
                if (rowColOperation.operationType === IRangeOperationTypeEnum.Insert) {
                    newTableConfig.rowColOperation.columnsJson = tableManager.createInsertedColumns(table, count, columnsJson);
                } else {
                    const first = index - table.getRange().startColumn;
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

        const redoParams = {
            unitId,
            subUnitId: table.getSubunitId(),
            tableId,
            config: newTableConfig,
        };
        const undoParams = {
            unitId,
            subUnitId: table.getSubunitId(),
            tableId,
            config: oldTableConfig,
        };

        const sheetInterceptorService = accessor.get(SheetInterceptorService);
        const interceptorCommands = sheetInterceptorService.onCommandExecute({
            id: SetSheetTableCommand.id,
            params: {
                ...params,
                oldTableName: oldTableConfig.name,
            },
        });
        const tableRangeEdits: ITableRangeEditStep[] = [];
        if (options && (options.showHeader !== undefined || options.showFooter !== undefined)) {
            tableRangeEdits.push({
                kind: 'visibility',
                ...(options.showHeader !== undefined ? { showHeader: options.showHeader } : {}),
                ...(options.showFooter !== undefined ? { showFooter: options.showFooter } : {}),
            });
        }
        if (rowColOperation) {
            tableRangeEdits.push({
                kind: rowColOperation.operationType === IRangeOperationTypeEnum.Insert ? 'insert' : 'remove',
                axis: rowColOperation.rowColType === IRowColTypeEnum.Row ? 'row' : 'column',
                index: rowColOperation.index,
                count: rowColOperation.count,
            });
        } else if (updateRange) {
            tableRangeEdits.push({ kind: 'resize', newRange: updateRange.newRange });
        }
        const tableRangeIntercept = tableRangeEdits.length > 0
            ? sheetInterceptorService.afterCommandExecute({
                id: TABLE_RANGE_EDIT_INTERCEPT_ID,
                params: {
                    unitId,
                    subUnitId: table.getSubunitId(),
                    tableId,
                    edits: tableRangeEdits,
                } satisfies ITableRangeEditEvent,
            })
            : { redos: [], undos: [] };
        const redos = [
            ...(interceptorCommands.preRedos ?? []),
            { id: SetSheetTableMutation.id, params: redoParams },
            ...cellRedos,
            ...interceptorCommands.redos,
            ...tableRangeIntercept.redos,
        ];
        const undos = [
            ...(interceptorCommands.preUndos ?? []),
            { id: SetSheetTableMutation.id, params: undoParams },
            ...cellUndos,
            ...interceptorCommands.undos,
            ...tableRangeIntercept.undos,
        ];

        const commandService = accessor.get(ICommandService);
        if (!sequenceExecute(redos, commandService).result) {
            return false;
        }

        const undoRedoService = accessor.get(IUndoRedoService);
        undoRedoService.pushUndoRedo({
            unitID: unitId,
            undoMutations: undos,
            redoMutations: redos,
        });

        return true;
    },
};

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

import type { IMutationInfo, IRange } from '@univerjs/core';
import type {
    IInsertColCommandParams,
    IInsertRowCommandParams,
    IInsertRowMutationParams,
    IRemoveColMutationParams,
    IRemoveRowByRangeCommandParams,
    IRemoveRowColCommandParams,
    IRemoveRowsMutationParams,
} from '@univerjs/sheets';
import {
    CustomCommandExecutionError,
    Disposable,
    ErrorService,
    getIntersectRange,
    ICommandService,
    Inject,
    Injector,
    IUniverInstanceService,
    LocaleService,
    Tools,
} from '@univerjs/core';
import { LexerTreeBuilder } from '@univerjs/engine-formula';
import {
    getSheetCommandTarget,
    getVisibleRanges,
    InsertColCommand,
    InsertColMutation,
    InsertRowCommand,
    InsertRowMutation,
    RemoveColCommand,
    RemoveColMutation,
    RemoveRowByRangeCommand,
    RemoveRowCommand,
    RemoveRowMutation,
    SheetInterceptorService,
} from '@univerjs/sheets';
import type { LocaleKey } from '../locale/types';
import type { ITableColumnJson, ITableJson } from '../types/type';
import { AddSheetTableMutation } from '../commands/mutations/add-sheet-table.mutation';
import { DeleteSheetTableMutation } from '../commands/mutations/delete-sheet-table.mutation';
import { SetSheetTableMutation } from '../commands/mutations/set-sheet-table.mutation';
import { getCalculatedColumnFillMutation } from '../commands/utils/calculated-column';
import { buildRemovedColumnFilterMutations, computeLostFilterOutRows } from '../commands/utils/table-filter-undo';
import { hasTableDxfStyles } from '../models/table-dxf';
import { TableManager } from '../models/table-manager';
import { IRangeOperationTypeEnum, IRowColTypeEnum } from '../types/type';

const SHEET_TABLE_REMOVE_COL_COMMAND_ID = 'sheet.command.table-remove-col';
const DELETE_SHEET_TABLE_COMMAND_ID = 'sheet.command.delete-table';

export class SheetTableRefRangeController extends Disposable {
    constructor(
        @Inject(ICommandService) private readonly _commandService: ICommandService,
        @Inject(IUniverInstanceService) private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(Injector) private _injector: Injector,
        @Inject(SheetInterceptorService) private _sheetInterceptorService: SheetInterceptorService,
        @Inject(TableManager) private _tableManager: TableManager,
        @Inject(LocaleService) private readonly _localeService: LocaleService,
        @Inject(ErrorService) private readonly _errorService: ErrorService
    ) {
        super();
        this._initCommandInterceptor();
        this._initCommandListener();
    }

    private _wouldEmptyAnyTableBody(unitId: string, subUnitId: string, range: IRange): boolean {
        const tables = this._tableManager.getTablesBySubunitId(unitId, subUnitId);
        if (!tables.length) return false;
        const visibleRanges = getVisibleRanges([range], this._injector, unitId, subUnitId);
        if (!visibleRanges.length) return false;

        for (const table of tables) {
            const body = table.getValidDataRange();
            // A table with no data rows must not block deleting rows elsewhere on the sheet.
            if (!body) continue;

            const tableRange = table.getRange();
            const deletesWholeTable = table.isShowHeader()
                ? visibleRanges.some((visible) => visible.startRow <= tableRange.startRow && visible.endRow >= tableRange.startRow)
                : visibleRanges.reduce((sum, visible) => {
                    const overlap = getIntersectRange(tableRange, visible);
                    return sum + (overlap ? overlap.endRow - overlap.startRow + 1 : 0);
                }, 0) >= (tableRange.endRow - tableRange.startRow + 1);
            if (deletesWholeTable) continue;

            let removedBodyRows = 0;
            for (const visible of visibleRanges) {
                const overlap = getIntersectRange(body, visible);
                if (overlap) {
                    removedBodyRows += overlap.endRow - overlap.startRow + 1;
                }
            }
            if (removedBodyRows >= body.endRow - body.startRow + 1) {
                return true;
            }
        }
        return false;
    }

    private _initCommandInterceptor() {
        this.disposeWithMe(this._sheetInterceptorService.interceptBeforeCommand({
            performCheck: async (commandInfo) => {
                if (commandInfo.id !== RemoveRowCommand.id) return true;
                const params = commandInfo.params as IRemoveRowColCommandParams | undefined;
                if (!params?.range) return true;
                const target = getSheetCommandTarget(this._univerInstanceService, params);
                if (!target) return true;
                if (this._wouldEmptyAnyTableBody(target.unitId, target.subUnitId, params.range)) {
                    this._errorService.emit(this._localeService.t<LocaleKey>('sheets-table.removeAllDataRowsError'));
                    return false;
                }
                return true;
            },
        }));

        this.disposeWithMe(this._commandService.beforeCommandExecuted((commandInfo) => {
            if (commandInfo.id !== RemoveRowByRangeCommand.id) return;
            const params = commandInfo.params as IRemoveRowByRangeCommandParams | undefined;
            if (!params?.range) return;
            const target = getSheetCommandTarget(this._univerInstanceService, params);
            if (!target) return;
            if (this._wouldEmptyAnyTableBody(target.unitId, target.subUnitId, params.range)) {
                const message = this._localeService.t<LocaleKey>('sheets-table.removeAllDataRowsError');
                this._errorService.emit(message);
                throw new CustomCommandExecutionError(message);
            }
        }));

        this.disposeWithMe(this._sheetInterceptorService.interceptCommand({
            priority: -1,
            getMutations: (commandInfo) => {
                const defaultReturn = { redos: [], undos: [] };
                const { id, params } = commandInfo;
                switch (id) {
                    case InsertRowCommand.id:
                        return this._generateTableMutationWithInsertRow(params as IInsertRowCommandParams);
                    case InsertColCommand.id:
                        return this._generateTableMutationWithInsertCol(params as IInsertColCommandParams);
                    case RemoveRowCommand.id:
                        return this._generateTableMutationWithRemoveRow(params as IRemoveRowColCommandParams);
                    case RemoveColCommand.id:
                        return this._generateTableMutationWithRemoveCol(params as IRemoveRowColCommandParams);
                }

                return defaultReturn;
            },
        }));
    }

    private _generateTableMutationWithInsertRow(insertParams: IInsertRowCommandParams) {
        const undos: IMutationInfo[] = [];
        const redos: IMutationInfo[] = [];

        const target = getSheetCommandTarget(this._univerInstanceService, insertParams);
        if (!target) {
            return { undos, redos };
        }

        const { unitId, subUnitId } = target;
        const allSubUnitTables = this._tableManager.getTablesBySubunitId(unitId, subUnitId);
        if (!allSubUnitTables.length) {
            return { undos, redos };
        }

        const { range } = insertParams;
        allSubUnitTables.forEach((table) => {
            const tableRange = table.getRange();
            if (range.startRow > tableRange.startRow && range.startRow <= tableRange.endRow) {
                const insertRowCount = range.endRow - range.startRow + 1;
                redos.push({
                    id: SetSheetTableMutation.id,
                    params: {
                        unitId,
                        subUnitId,
                        tableId: table.getId(),
                        config: {
                            rowColOperation: {
                                operationType: IRangeOperationTypeEnum.Insert,
                                rowColType: IRowColTypeEnum.Row,
                                index: range.startRow,
                                count: insertRowCount,
                            },
                        },
                    },
                });

                const formulaMutation = getCalculatedColumnFillMutation(
                    table,
                    unitId,
                    subUnitId,
                    range.startRow,
                    range.endRow,
                    () => this._injector.get(LexerTreeBuilder)
                );
                if (formulaMutation) {
                    redos.push(formulaMutation);
                }

                undos.push({
                    id: SetSheetTableMutation.id,
                    params: {
                        unitId,
                        subUnitId,
                        tableId: table.getId(),
                        config: {
                            rowColOperation: {
                                operationType: IRangeOperationTypeEnum.Delete,
                                rowColType: IRowColTypeEnum.Row,
                                index: range.startRow,
                                count: insertRowCount,
                            },
                        },
                    },
                });
            }
        });

        return { undos, redos };
    }

    private _generateTableMutationWithInsertCol(insertParams: IInsertColCommandParams) {
        const undos: IMutationInfo[] = [];
        const redos: IMutationInfo[] = [];

        const target = getSheetCommandTarget(this._univerInstanceService, insertParams);
        if (!target) {
            return { undos, redos };
        }
        const { unitId, subUnitId } = target;
        const allSubUnitTables = this._tableManager.getTablesBySubunitId(unitId, subUnitId);
        if (!allSubUnitTables.length) {
            return { undos, redos };
        }
        const { range } = insertParams;
        allSubUnitTables.forEach((table) => {
            const tableRange = table.getRange();
            if (range.startColumn > tableRange.startColumn && range.startColumn <= tableRange.endColumn) {
                const insertColCount = range.endColumn - range.startColumn + 1;
                redos.push({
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
                                count: insertColCount,
                                columnsJson: this._tableManager.createInsertedColumns(table, insertColCount),
                                startColumn: tableRange.startColumn,
                            },
                        },
                    },
                });

                undos.push({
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
                                count: insertColCount,
                                startColumn: tableRange.startColumn,
                            },
                        },
                    },
                });
            }
        });

        return { undos, redos };
    }

    private _generateTableMutationWithRemoveRow(removeParams: IRemoveRowColCommandParams) {
        const undos: IMutationInfo[] = [];
        const redos: IMutationInfo[] = [];
        const preRedos: IMutationInfo[] = [];

        const target = getSheetCommandTarget(this._univerInstanceService, removeParams);
        if (!target) {
            return { undos, redos, preRedos };
        }
        const { unitId, subUnitId } = target;
        const allSubUnitTables = this._tableManager.getTablesBySubunitId(unitId, subUnitId);
        const { range } = removeParams;
        allSubUnitTables.forEach((table) => {
            const tableRange = table.getRange();
            const overlap = getIntersectRange(tableRange, range);
            if (!overlap) return;

            if (overlap.startRow === tableRange.startRow && (table.isShowHeader() || overlap.endRow === tableRange.endRow)) {
                preRedos.push(this._getDeleteTableMutation(unitId, subUnitId, table.getId()));
                undos.push(this._getAddTableMutation(unitId, subUnitId, table.toJSON()));
                return;
            }

            const shift = overlap.startRow - range.startRow;
            const removed = overlap.endRow - overlap.startRow + 1;
            const removesFooter = table.isShowFooter() && overlap.endRow === tableRange.endRow;
            const rowOperation = {
                operationType: IRangeOperationTypeEnum.Delete,
                rowColType: IRowColTypeEnum.Row,
                // When shift > 0, RemoveRowMutation has already shifted the table up by `shift`.
                index: overlap.startRow - shift,
                count: removed,
            };
            const lostRows = computeLostFilterOutRows(
                table,
                { ...tableRange, endRow: tableRange.endRow - removed },
                table.isShowHeader(),
                removesFooter ? false : table.isShowFooter(),
                {
                    operationType: IRangeOperationTypeEnum.Delete,
                    rowColType: IRowColTypeEnum.Row,
                    index: overlap.startRow,
                    count: removed,
                }
            );
            redos.push({
                id: SetSheetTableMutation.id,
                params: {
                    unitId,
                    subUnitId,
                    tableId: table.getId(),
                    config: {
                        rowColOperation: rowOperation,
                        ...(removesFooter && { options: { showFooter: false } }),
                    },
                },
            });
            undos.push({
                id: SetSheetTableMutation.id,
                params: {
                    unitId,
                    subUnitId,
                    tableId: table.getId(),
                    config: shift === 0
                        ? {
                            rowColOperation: {
                                operationType: IRangeOperationTypeEnum.Insert,
                                rowColType: IRowColTypeEnum.Row,
                                index: overlap.startRow,
                                count: removed,
                            },
                            ...(removesFooter && { options: { showFooter: true } }),
                            ...(lostRows?.length ? { restoredFilterOutRows: lostRows } : {}),
                        }
                        : {
                            // InsertRowMutation on undo already shifted the headerless table and surviving
                            // hidden rows down by `shift + removed`; restore the exact pre-edit bounds.
                            updateRange: {
                                newRange: { ...tableRange },
                            },
                            ...(removesFooter && { options: { showFooter: true } }),
                            ...(lostRows?.length ? { restoredFilterOutRows: lostRows } : {}),
                        },
                },
            });
        });

        return { undos, redos, preRedos };
    }

    private _generateTableMutationWithRemoveCol(removeParams: IRemoveRowColCommandParams) {
        const undos: IMutationInfo[] = [];
        const redos: IMutationInfo[] = [];
        const preRedos: IMutationInfo[] = [];
        const preUndos: IMutationInfo[] = [];

        const target = getSheetCommandTarget(this._univerInstanceService, removeParams);
        if (!target) {
            return { undos, redos, preRedos, preUndos };
        }
        const { unitId, subUnitId } = target;
        const allSubUnitTables = this._tableManager.getTablesBySubunitId(unitId, subUnitId);
        if (!allSubUnitTables.length) {
            return { undos, redos, preRedos, preUndos };
        }
        const { range } = removeParams;
        allSubUnitTables.forEach((table) => {
            const tableRange = table.getRange();
            const overlap = getIntersectRange(tableRange, range);
            if (!overlap) return;

            const tableJson = table.toJSON();
            const tableId = table.getId();
            const tableName = tableJson.name;
            if (overlap.startColumn === tableRange.startColumn && overlap.endColumn === tableRange.endColumn) {
                const formulaMutations = this._sheetInterceptorService.onCommandExecute({
                    id: DELETE_SHEET_TABLE_COMMAND_ID,
                    params: { unitId, subUnitId, tableId, tableName, fromWorksheetColumnRemoval: true },
                });
                preRedos.push(...(formulaMutations.preRedos ?? []), ...formulaMutations.redos);
                preRedos.push(this._getDeleteTableMutation(unitId, subUnitId, tableId));
                undos.push(this._getAddTableMutation(unitId, subUnitId, tableJson));
                undos.push(...(formulaMutations.preUndos ?? []), ...formulaMutations.undos);
                return;
            }

            const firstField = overlap.startColumn - tableRange.startColumn;
            const count = overlap.endColumn - overlap.startColumn + 1;
            const removedRelIndexes = Array.from({ length: count }, (_, offset) => firstField + offset);
            const removedFilters = buildRemovedColumnFilterMutations(unitId, table, removedRelIndexes);
            preRedos.push(...removedFilters.preRedos);
            redos.push({
                id: SetSheetTableMutation.id,
                params: {
                    unitId,
                    subUnitId,
                    tableId,
                    config: {
                        rowColOperation: {
                            operationType: IRangeOperationTypeEnum.Delete,
                            rowColType: IRowColTypeEnum.Col,
                            // The worksheet mutation has already shifted the table past the deleted columns on its left.
                            index: range.startColumn,
                            count,
                            startColumn: tableRange.startColumn - Math.max(0, tableRange.startColumn - range.startColumn),
                        },
                    },
                },
            });
            preUndos.push(this._getDeleteTableMutation(unitId, subUnitId, tableId));
            undos.push(this._getAddTableMutation(unitId, subUnitId, tableJson));
            undos.push(...removedFilters.postUndos);
            this._appendTableColumnFormulaMutations(redos, undos, {
                unitId,
                subUnitId,
                tableId,
                tableName,
                range,
                columns: tableJson.columns.slice(firstField, firstField + count),
            });
        });

        return { undos, redos, preRedos, preUndos };
    }

    private _getDeleteTableMutation(unitId: string, subUnitId: string, tableId: string): IMutationInfo {
        return {
            id: DeleteSheetTableMutation.id,
            params: {
                unitId,
                subUnitId,
                tableId,
            },
        };
    }

    private _getAddTableMutation(unitId: string, subUnitId: string, tableJson: ITableJson): IMutationInfo {
        const header = tableJson.columns.map((column) => column.displayName);

        return {
            id: AddSheetTableMutation.id,
            params: {
                unitId,
                subUnitId,
                tableId: tableJson.id,
                name: tableJson.name,
                header,
                range: tableJson.range,
                ...(hasTableDxfStyles(tableJson) ? { meta: Tools.deepClone(tableJson.meta) } : {}),
                options: {
                    ...tableJson.options,
                    columns: hasTableDxfStyles(tableJson) ? Tools.deepClone(tableJson.columns) : tableJson.columns,
                    filters: tableJson.filters.tableColumnFilterList,
                },
            },
        };
    }

    private _appendTableColumnFormulaMutations(
        redos: IMutationInfo[],
        undos: IMutationInfo[],
        info: {
            unitId: string;
            subUnitId: string;
            tableId: string;
            tableName: string;
            range: IRemoveRowColCommandParams['range'];
            columns: ITableColumnJson[];
        }
    ) {
        const removedColumnNames = info.columns.map((column) => column.displayName);
        if (!removedColumnNames.length) {
            return;
        }

        const formulaMutations = this._sheetInterceptorService.onCommandExecute({
            id: SHEET_TABLE_REMOVE_COL_COMMAND_ID,
            params: {
                unitId: info.unitId,
                subUnitId: info.subUnitId,
                tableId: info.tableId,
                tableName: info.tableName,
                fromWorksheetColumnRemoval: true,
                range: info.range,
                removedColumnNames,
            },
        });

        redos.splice(Math.max(redos.length - 1, 0), 0, ...(formulaMutations.preRedos ?? []), ...formulaMutations.redos);
        undos.push(...(formulaMutations.preUndos ?? []), ...formulaMutations.undos);
    }

    private _initCommandListener() {
        this._commandService.onCommandExecuted((commandInfo) => {
            if (commandInfo.id === InsertRowMutation.id) {
                const params = commandInfo.params as IInsertRowMutationParams;
                const { unitId, subUnitId, range } = params;
                const insertCount = range.endRow - range.startRow + 1;
                const allTables = this._tableManager.getTablesBySubunitId(unitId, subUnitId);
                allTables.forEach((table) => {
                    const tableRange = table.getRange();
                    if (range.startRow <= tableRange.startRow) {
                        const newRange = {
                            ...tableRange,
                            startRow: tableRange.startRow + insertCount,
                            endRow: tableRange.endRow + insertCount,
                        };
                        this._tableManager.moveTable(unitId, table.getId(), subUnitId, newRange);
                    }
                });
            } else if (commandInfo.id === InsertColMutation.id) {
                const params = commandInfo.params as IInsertRowMutationParams;
                const { unitId, subUnitId, range } = params;
                const insertCount = range.endColumn - range.startColumn + 1;
                const allTables = this._tableManager.getTablesBySubunitId(unitId, subUnitId);
                allTables.forEach((table) => {
                    const tableRange = table.getRange();
                    if (range.startColumn <= tableRange.startColumn) {
                        const newRange = {
                            ...tableRange,
                            startColumn: tableRange.startColumn + insertCount,
                            endColumn: tableRange.endColumn + insertCount,
                        };
                        this._tableManager.moveTable(unitId, table.getId(), subUnitId, newRange);
                    }
                });
            } else if (commandInfo.id === RemoveRowMutation.id || commandInfo.id === RemoveColMutation.id) {
                const { unitId, subUnitId, range } = commandInfo.params as IRemoveRowsMutationParams | IRemoveColMutationParams;
                const rows = commandInfo.id === RemoveRowMutation.id;
                const start = rows ? 'startRow' : 'startColumn';
                const end = rows ? 'endRow' : 'endColumn';
                for (const table of this._tableManager.getTablesBySubunitId(unitId, subUnitId)) {
                    const tableRange = table.getRange();
                    const shift = Math.min(range[end] + 1, tableRange[start]) - range[start];
                    if (shift <= 0) continue;
                    const newRange = { ...tableRange, [start]: tableRange[start] - shift, [end]: tableRange[end] - shift };
                    this._tableManager.moveTable(unitId, table.getId(), subUnitId, newRange);
                }
            }
        });
    }
}

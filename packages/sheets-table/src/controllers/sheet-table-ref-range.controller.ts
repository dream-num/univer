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

import type { IMutationInfo } from '@univerjs/core';
import type {
    IInsertColCommandParams,
    IInsertRowCommandParams,
    IInsertRowMutationParams,
    IRemoveColMutationParams,
    IRemoveRowColCommandParams,
    IRemoveRowsMutationParams,
} from '@univerjs/sheets';
import {
    Disposable,
    getIntersectRange,
    ICommandService,
    Inject,
    Injector,
    IUniverInstanceService,
    Tools,
} from '@univerjs/core';
import { LexerTreeBuilder } from '@univerjs/engine-formula';
import {
    getSheetCommandTarget,
    InsertColCommand,
    InsertColMutation,
    InsertRowCommand,
    InsertRowMutation,
    RemoveColCommand,
    RemoveColMutation,
    RemoveRowCommand,
    RemoveRowMutation,
    SheetInterceptorService,
} from '@univerjs/sheets';
import type { ITableColumnJson, ITableJson } from '../types/type';
import { AddSheetTableMutation } from '../commands/mutations/add-sheet-table.mutation';
import { DeleteSheetTableMutation } from '../commands/mutations/delete-sheet-table.mutation';
import { SetSheetTableMutation } from '../commands/mutations/set-sheet-table.mutation';
import { getCalculatedColumnFillMutation } from '../commands/utils/calculated-column';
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
        @Inject(TableManager) private _tableManager: TableManager
    ) {
        super();
        this._initCommandInterceptor();
        this._initCommandListener();
    }

    private _initCommandInterceptor() {
        this._sheetInterceptorService.interceptCommand({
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
        });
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
                            updateRange: {
                                newRange: {
                                    ...tableRange,
                                    endRow: tableRange.endRow + insertRowCount,
                                },
                                rowEdit: {
                                    operationType: IRangeOperationTypeEnum.Insert,
                                    index: range.startRow,
                                    count: insertRowCount,
                                    shiftsCells: false,
                                },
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
                            updateRange: {
                                newRange: { ...tableRange },
                                rowEdit: {
                                    operationType: IRangeOperationTypeEnum.Delete,
                                    index: range.startRow,
                                    count: insertRowCount,
                                    shiftsCells: false,
                                },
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
                                shiftsCells: false,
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
                                shiftsCells: false,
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
            const newRange = {
                ...tableRange,
                startRow: tableRange.startRow - shift,
                endRow: tableRange.endRow - shift - removed,
            };
            redos.push({
                id: SetSheetTableMutation.id,
                params: {
                    unitId,
                    subUnitId,
                    tableId: table.getId(),
                    config: {
                        updateRange: {
                            newRange,
                            rowEdit: {
                                operationType: IRangeOperationTypeEnum.Delete,
                                // The worksheet mutation has already shifted the table past deleted rows above it.
                                index: overlap.startRow - shift,
                                count: removed,
                                shiftsCells: false,
                            },
                        },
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
                    config: {
                        updateRange: {
                            newRange: { ...tableRange },
                            rowEdit: {
                                operationType: IRangeOperationTypeEnum.Insert,
                                index: overlap.startRow,
                                count: removed,
                                shiftsCells: false,
                            },
                        },
                        ...(removesFooter && { options: { showFooter: true } }),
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
                            shiftsCells: false,
                        },
                    },
                },
            });
            preUndos.push(this._getDeleteTableMutation(unitId, subUnitId, tableId));
            undos.push(this._getAddTableMutation(unitId, subUnitId, tableJson));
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
                        this._tableManager.updateTableRange(unitId, table.getId(), {
                            newRange: {
                                ...tableRange,
                                startRow: tableRange.startRow + insertCount,
                                endRow: tableRange.endRow + insertCount,
                            },
                        }, { fromWorksheet: true });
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
                        this._tableManager.moveTable(unitId, table.getId(), subUnitId, newRange, { fromWorksheet: true });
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
                    if (rows) {
                        this._tableManager.updateTableRange(unitId, table.getId(), { newRange }, { fromWorksheet: true });
                    } else {
                        this._tableManager.moveTable(unitId, table.getId(), subUnitId, newRange, { fromWorksheet: true });
                    }
                }
            }
        });
    }
}

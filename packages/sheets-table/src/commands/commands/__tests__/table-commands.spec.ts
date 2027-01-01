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

import { ICommandService, ILogService, IUndoRedoService, IUniverInstanceService, LocaleService } from '@univerjs/core';
import { IDefinedNamesService } from '@univerjs/engine-formula';
import {
    AddRangeThemeMutation,
    RemoveRangeThemeMutation,
    SheetInterceptorService,
    SheetRangeThemeModel,
} from '@univerjs/sheets';
import { describe, expect, it, vi } from 'vitest';
import type { ITableManualFilterItem } from '../../../types/type';
import { TableManager } from '../../../models/table-manager';
import { TableColumnFilterTypeEnum } from '../../../types/enum';
import { IRangeOperationTypeEnum, IRowColTypeEnum } from '../../../types/type';
import { AddSheetTableMutation } from '../../mutations/add-sheet-table.mutation';
import { DeleteSheetTableMutation } from '../../mutations/delete-sheet-table.mutation';
import { SetSheetTableMutation } from '../../mutations/set-sheet-table.mutation';
import { SetSheetTableFilterMutation } from '../../mutations/set-table-filter.mutation';
import { AddSheetTableCommand } from '../add-sheet-table.command';
import { AddTableThemeCommand } from '../add-table-theme.command';
import { DeleteSheetTableCommand } from '../delete-sheet-table.command';
import { RemoveTableThemeCommand } from '../remove-table-theme.command';
import { SetSheetTableCommand } from '../set-sheet-table.command';
import { SetSheetTableFilterCommand } from '../set-table-filter.command';

function createAccessor(pairs: Array<[unknown, unknown]>) {
    const services = new Map<unknown, unknown>(pairs);
    return {
        get(token: unknown) {
            if (!services.has(token)) {
                throw new Error(`Missing dependency: ${String(token)}`);
            }
            return services.get(token);
        },
    } as any;
}

describe('sheets-table commands', () => {
    it('DeleteSheetTableCommand should build undo mutations from table snapshot', () => {
        const syncExecuteCommand = vi.fn(() => true);
        const pushUndoRedo = vi.fn();
        const onCommandExecute = vi.fn(() => ({
            preRedos: [{ id: 'formula.redo.before', params: { phase: 'pre' } }],
            redos: [{ id: 'formula.redo.after', params: { phase: 'post' } }],
            preUndos: [{ id: 'formula.undo.before', params: { phase: 'pre' } }],
            undos: [{ id: 'formula.undo.after', params: { phase: 'post' } }],
        }));
        const tableSnapshot = {
            id: 't1',
            name: 'Table1',
            range: { startRow: 1, endRow: 5, startColumn: 2, endColumn: 4 },
            options: { headerRow: true },
            filters: {},
        };
        const tableManager = {
            getTable: vi.fn(() => ({ toJSON: () => tableSnapshot })),
        };
        const accessor = createAccessor([
            [IUndoRedoService, { pushUndoRedo }],
            [ICommandService, { syncExecuteCommand }],
            [TableManager, tableManager],
            [ILogService, { error: vi.fn() }],
            [SheetInterceptorService, { onCommandExecute }],
        ]);

        const result = DeleteSheetTableCommand.handler(accessor, { unitId: 'u1', subUnitId: 's1', tableId: 't1' });

        expect(result).toBe(true);
        expect(onCommandExecute).toHaveBeenCalledWith({
            id: DeleteSheetTableCommand.id,
            params: {
                unitId: 'u1',
                subUnitId: 's1',
                tableId: 't1',
                tableName: 'Table1',
            },
        });
        expect((syncExecuteCommand.mock.calls as unknown as Array<[string, unknown, unknown?]>).map(([id]) => id)).toEqual([
            'formula.redo.before',
            DeleteSheetTableMutation.id,
            'formula.redo.after',
        ]);
        expect(pushUndoRedo).toHaveBeenCalledWith(expect.objectContaining({
            unitID: 'u1',
            undoMutations: [
                expect.objectContaining({ id: 'formula.undo.before' }),
                expect.objectContaining({
                    id: AddSheetTableMutation.id,
                    params: expect.objectContaining({
                        tableId: 't1',
                        name: 'Table1',
                    }),
                }),
                expect.objectContaining({ id: 'formula.undo.after' }),
            ],
            redoMutations: [
                expect.objectContaining({ id: 'formula.redo.before' }),
                expect.objectContaining({ id: DeleteSheetTableMutation.id }),
                expect.objectContaining({ id: 'formula.redo.after' }),
            ],
        }));
    });

    it('DeleteSheetTableCommand should return false when table does not exist', () => {
        const logService = { error: vi.fn() };
        const accessor = createAccessor([
            [IUndoRedoService, { pushUndoRedo: vi.fn() }],
            [ICommandService, { syncExecuteCommand: vi.fn(() => true) }],
            [TableManager, { getTable: () => undefined }],
            [ILogService, logService],
        ]);

        expect(DeleteSheetTableCommand.handler(accessor, { unitId: 'u1', subUnitId: 's1', tableId: 't1' })).toBe(false);
        expect(logService.error).toHaveBeenCalled();
    });

    it('SetSheetTableCommand should reject invalid table name and warn', () => {
        const logService = { warn: vi.fn() };
        const commandService = { executeCommand: vi.fn() };
        const table = {
            getDisplayName: () => 'Old',
            getRange: () => ({ startRow: 1, endRow: 2, startColumn: 1, endColumn: 2 }),
            getSubunitId: () => 's1',
            getTableStyleId: () => 'theme-1',
            isShowHeader: () => true,
            isShowFooter: () => false,
        };

        const accessor = createAccessor([
            [TableManager, { getTableById: () => table, getTableList: () => [] }],
            [LocaleService, { t: () => 'invalid name' }],
            [IUniverInstanceService, {
                getUnit: () => ({ getSheets: () => [{ getName: () => 'SheetA' }] }),
            }],
            [IDefinedNamesService, { getDefinedNameMap: () => ({}) }],
            [ICommandService, commandService],
            [IUndoRedoService, { pushUndoRedo: vi.fn() }],
            [ILogService, logService],
        ]);

        const result = SetSheetTableCommand.handler(accessor, {
            unitId: 'u1',
            tableId: 't1',
            name: 'SheetA',
        });

        expect(result).toBe(false);
        expect(logService.warn).toHaveBeenCalledWith('invalid name');
        expect(commandService.executeCommand).not.toHaveBeenCalled();
    });

    it('SetSheetTableCommand should execute mutation and build inverse undo config', () => {
        const syncExecuteCommand = vi.fn((_id: string) => true);
        const pushUndoRedo = vi.fn();
        const onCommandExecute = vi.fn(() => ({
            preRedos: [{ id: 'formula.redo.before', params: { phase: 'pre' } }],
            redos: [{ id: 'formula.redo.after', params: { phase: 'post' } }],
            preUndos: [{ id: 'formula.undo.before', params: { phase: 'pre' } }],
            undos: [{ id: 'formula.undo.after', params: { phase: 'post' } }],
        }));
        const afterCommandExecute = vi.fn(() => ({ redos: [], undos: [] }));
        const table = {
            getId: () => 't1',
            getDisplayName: () => 'OldName',
            getRange: () => ({ startRow: 1, endRow: 4, startColumn: 1, endColumn: 3 }),
            getSubunitId: () => 's1',
            getTableStyleId: () => 'theme-old',
            isShowHeader: () => true,
            isShowFooter: () => false,
            getTableFilterColumn: () => undefined,
            getTableFilters: () => ({
                getFilterOutRows: () => new Set<number>(),
                toJSON: () => ({ tableColumnFilterList: [], cachedFilteredOut: [] }),
            }),
        };

        const columnsJson = [{ id: 'new-a', displayName: 'A' }];
        const accessor = createAccessor([
            [TableManager, { getTableById: () => table, getTableList: () => [], createInsertedColumns: () => columnsJson }],
            [LocaleService, { t: () => 'msg' }],
            [IUniverInstanceService, { getUnit: () => ({ getSheets: () => [{ getName: () => 'SheetA' }] }) }],
            [IDefinedNamesService, { getDefinedNameMap: () => ({}) }],
            [ICommandService, { syncExecuteCommand }],
            [IUndoRedoService, { pushUndoRedo }],
            [ILogService, { warn: vi.fn() }],
            [SheetInterceptorService, { onCommandExecute, afterCommandExecute }],
        ]);

        // Combining rowColOperation + updateRange is rejected so no invalid intermediate layout is emitted.
        expect(SetSheetTableCommand.handler(accessor, {
            unitId: 'u1',
            tableId: 't1',
            rowColOperation: {
                operationType: IRangeOperationTypeEnum.Delete,
                rowColType: IRowColTypeEnum.Row,
                index: 2,
                count: 2,
            },
            updateRange: {
                newRange: { startRow: 1, endRow: 3, startColumn: 1, endColumn: 3 },
            },
        })).toBe(false);
        expect(syncExecuteCommand).not.toHaveBeenCalled();

        // Reject shrinking or enabling footer/header when it leaves 0 physical data rows.
        expect(SetSheetTableCommand.handler(accessor, {
            unitId: 'u1',
            tableId: 't1',
            updateRange: { newRange: { startRow: 1, endRow: 1, startColumn: 1, endColumn: 3 } },
        })).toBe(false);
        expect(SetSheetTableCommand.handler(accessor, {
            unitId: 'u1',
            tableId: 't1',
            updateRange: { newRange: { startRow: 1, endRow: 2, startColumn: 1, endColumn: 3 } },
            options: { showFooter: true },
        })).toBe(false);
        expect(AddSheetTableCommand.handler(accessor, {
            unitId: 'u1',
            subUnitId: 's1',
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 },
        })).toBe(false);
        expect(AddSheetTableCommand.handler(accessor, {
            unitId: 'u1',
            subUnitId: 's1',
            range: { startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 },
            options: { showHeader: true, showFooter: true },
        })).toBe(false);

        // Reject out-of-bounds rowColOperation(Row) indexes for both insert and delete (table range is rows 1..4).
        expect(SetSheetTableCommand.handler(accessor, {
            unitId: 'u1',
            tableId: 't1',
            rowColOperation: {
                operationType: IRangeOperationTypeEnum.Insert,
                rowColType: IRowColTypeEnum.Row,
                index: 0,
                count: 1,
            },
        })).toBe(false);
        expect(SetSheetTableCommand.handler(accessor, {
            unitId: 'u1',
            tableId: 't1',
            rowColOperation: {
                operationType: IRangeOperationTypeEnum.Insert,
                rowColType: IRowColTypeEnum.Row,
                index: 6,
                count: 1,
            },
        })).toBe(false);
        expect(SetSheetTableCommand.handler(accessor, {
            unitId: 'u1',
            tableId: 't1',
            rowColOperation: {
                operationType: IRangeOperationTypeEnum.Delete,
                rowColType: IRowColTypeEnum.Row,
                index: 4,
                count: 2,
            },
        })).toBe(false);
        expect(syncExecuteCommand).not.toHaveBeenCalled();

        const result = SetSheetTableCommand.handler(accessor, {
            unitId: 'u1',
            tableId: 't1',
            name: 'NewName',
            rowColOperation: {
                operationType: IRangeOperationTypeEnum.Insert,
                rowColType: IRowColTypeEnum.Col,
                index: 2,
                count: 1,
            },
            theme: 'theme-new',
        });

        expect(result).toBe(true);
        expect(onCommandExecute).toHaveBeenCalledWith({
            id: SetSheetTableCommand.id,
            params: expect.objectContaining({
                unitId: 'u1',
                tableId: 't1',
                name: 'NewName',
                oldTableName: 'OldName',
            }),
        });
        expect(syncExecuteCommand.mock.calls.map(([id]) => id)).toEqual([
            'formula.redo.before',
            SetSheetTableMutation.id,
            'formula.redo.after',
        ]);

        expect(pushUndoRedo).toHaveBeenCalledWith(expect.objectContaining({
            undoMutations: [
                expect.objectContaining({ id: 'formula.undo.before' }),
                expect.objectContaining({
                    id: SetSheetTableMutation.id,
                    params: expect.objectContaining({
                        config: expect.objectContaining({
                            name: 'OldName',
                            theme: 'theme-old',
                            rowColOperation: expect.objectContaining({ operationType: IRangeOperationTypeEnum.Delete }),
                        }),
                    }),
                }),
                expect.objectContaining({ id: 'formula.undo.after' }),
            ],
            redoMutations: [
                expect.objectContaining({ id: 'formula.redo.before' }),
                expect.objectContaining({
                    id: SetSheetTableMutation.id,
                    params: expect.objectContaining({
                        config: expect.objectContaining({ rowColOperation: expect.objectContaining({ columnsJson }) }),
                    }),
                }),
                expect.objectContaining({ id: 'formula.redo.after' }),
            ],
        }));
    });

    it('SetSheetTableFilterCommand should restore the previous filter on undo', () => {
        const syncExecuteCommand = vi.fn(() => true);
        const pushUndoRedo = vi.fn();
        const previousFilter: ITableManualFilterItem = {
            filterType: TableColumnFilterTypeEnum.manual,
            values: ['Old'],
        };
        const accessor = createAccessor([
            [IUndoRedoService, { pushUndoRedo }],
            [ICommandService, { syncExecuteCommand }],
            [TableManager, {
                getTable: () => ({
                    getSubunitId: () => 's1',
                    getTableFilterColumn: () => previousFilter,
                    getTableFilters: () => ({ getColumnFilter: () => previousFilter, getFilterOutRows: () => new Set() }),
                }),
            }],
        ]);

        const result = SetSheetTableFilterCommand.handler(accessor, {
            unitId: 'u1',
            tableId: 't1',
            column: 1,
            tableFilter: { filterType: TableColumnFilterTypeEnum.manual, values: ['A'] },
        });

        expect(result).toBe(true);
        expect(syncExecuteCommand).toHaveBeenCalledWith(
            SetSheetTableFilterMutation.id,
            expect.objectContaining({
                unitId: 'u1',
                tableId: 't1',
                column: 1,
                tableFilter: { filterType: TableColumnFilterTypeEnum.manual, values: ['A'] },
            }),
            undefined
        );
        expect(pushUndoRedo).toHaveBeenCalledWith(expect.objectContaining({
            undoMutations: [{
                id: SetSheetTableFilterMutation.id,
                params: {
                    unitId: 'u1',
                    subUnitId: 's1',
                    tableId: 't1',
                    column: 1,
                    tableFilter: previousFilter,
                    filterOutRows: [],
                },
            }],
        }));
    });

    it('SetSheetTableFilterCommand restores the previous filter and cached filtered rows', () => {
        const syncExecuteCommand = vi.fn(() => true);
        const pushUndoRedo = vi.fn();
        const previousFilter = { filterType: 'manual', values: ['original'] };
        const previousRows = new Set([2, 5]);
        const accessor = createAccessor([
            [IUndoRedoService, { pushUndoRedo }],
            [ICommandService, { syncExecuteCommand }],
            [TableManager, {
                getTable: () => ({
                    getSubunitId: () => 's1',
                    getTableFilters: () => ({
                        getColumnFilter: () => previousFilter,
                        getFilterOutRows: () => previousRows,
                    }),
                }),
            }],
        ]);

        const result = SetSheetTableFilterCommand.handler(accessor, {
            unitId: 'u1',
            tableId: 't1',
            column: 0,
            tableFilter: undefined,
        });

        expect(result).toBe(true);
        expect(pushUndoRedo).toHaveBeenCalledWith(expect.objectContaining({
            undoMutations: [expect.objectContaining({
                id: SetSheetTableFilterMutation.id,
                params: expect.objectContaining({ tableFilter: previousFilter, filterOutRows: [2, 5] }),
            })],
        }));
    });

    it('AddTableThemeCommand should register theme and update table style', () => {
        const syncExecuteCommand = vi.fn(() => true);
        const pushUndoRedo = vi.fn();
        const themeStyle = {
            toJson: () => ({ name: 'theme-new' }),
            getName: () => 'theme-new',
        } as any;
        const table = {
            getSubunitId: () => 's1',
            getTableStyleId: () => 'theme-old',
        };

        const accessor = createAccessor([
            [TableManager, { getTableById: () => table }],
            [ICommandService, { syncExecuteCommand }],
            [IUndoRedoService, { pushUndoRedo }],
        ]);

        const result = AddTableThemeCommand.handler(accessor, {
            unitId: 'u1',
            tableId: 't1',
            themeStyle,
        });

        expect(result).toBe(true);
        expect(syncExecuteCommand).toHaveBeenNthCalledWith(1, AddRangeThemeMutation.id, {
            unitId: 'u1',
            subUnitId: 's1',
            styleJSON: { name: 'theme-new' },
        }, undefined);
        expect(syncExecuteCommand).toHaveBeenNthCalledWith(2, SetSheetTableMutation.id, {
            unitId: 'u1',
            subUnitId: 's1',
            tableId: 't1',
            config: { theme: 'theme-new' },
        }, undefined);
        expect(pushUndoRedo).toHaveBeenCalled();
    });

    it('RemoveTableThemeCommand should select replacement theme and build undo payload', () => {
        const syncExecuteCommand = vi.fn(() => true);
        const pushUndoRedo = vi.fn();

        const accessor = createAccessor([
            [TableManager, { getTableById: () => ({ getSubunitId: () => 's1' }) }],
            [SheetRangeThemeModel, {
                getRegisteredRangeThemes: () => ['table-default-0', 'table-default-1', 'table-custom-1', 'table-custom-2'],
                getDefaultRangeThemeStyle: () => ({ toJson: () => ({ name: 'table-custom-1' }) }),
            }],
            [ICommandService, { syncExecuteCommand }],
            [IUndoRedoService, { pushUndoRedo }],
        ]);

        const result = RemoveTableThemeCommand.handler(accessor, {
            unitId: 'u1',
            tableId: 't1',
            themeName: 'table-custom-1',
        });

        expect(result).toBe(true);
        expect(syncExecuteCommand).toHaveBeenNthCalledWith(1, SetSheetTableMutation.id, {
            unitId: 'u1',
            subUnitId: 's1',
            tableId: 't1',
            config: { theme: 'table-custom-2' },
        }, undefined);
        expect(syncExecuteCommand).toHaveBeenNthCalledWith(2, RemoveRangeThemeMutation.id, {
            unitId: 'u1',
            subUnitId: 's1',
            styleName: 'table-custom-1',
        }, undefined);
        expect(pushUndoRedo).toHaveBeenCalled();
    });
});

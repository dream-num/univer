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

import type { ICommand, IMutationInfo, IRange, IWorkbookData, Workbook } from '@univerjs/core';
import {
    CommandType,
    ICommandService,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    RedoCommand,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    InsertRowCommand,
    MoveRangeCommand,
    RemoveColCommand,
    RemoveRowCommand,
    SetRangeValuesCommand,
    SheetInterceptorService,
    SheetsSelectionsService,
    UniverSheetsPlugin,
} from '@univerjs/sheets';
import { describe, expect, it, onTestFinished } from 'vitest';
import type { ITableRangeEditBatch } from '../../../services/table-range.service';
import type { ISetSheetTableMutationParams } from '../../mutations/set-sheet-table.mutation';
import enUS from '../../../locale/en-US';
import { TableManager } from '../../../models/table-manager';
import { UniverSheetsTablePlugin } from '../../../plugin';
import { TABLE_RANGE_EDIT_INTERCEPT_ID, TableRangeService } from '../../../services/table-range.service';
import { SheetsTableSortStateEnum, TableColumnDataTypeEnum, TableColumnFilterTypeEnum } from '../../../types/enum';
import { IRangeOperationTypeEnum, IRowColTypeEnum } from '../../../types/type';
import { ExpandSheetTableOnPasteCommand } from '../../commands/expand-sheet-table-on-paste.command';
import { ExpandSheetTableCommand } from '../../commands/expand-sheet-table.command';
import { SetSheetTableCommand } from '../../commands/set-sheet-table.command';
import { SetSheetTableFilterCommand } from '../../commands/set-table-filter.command';
import { SetSheetTableSortStateCommand } from '../../commands/set-table-sort-state.command';
import {
    SheetTableInsertRowAtCommand,
    SheetTableRemoveColumnAtCommand,
    SheetTableRemoveRowCommand,
} from '../../commands/sheet-table-row-col.command';
import { SetSheetTableMutation } from '../../mutations/set-sheet-table.mutation';

function createBook(cellData: Record<number, Record<number, { v?: string | number; f?: string }>>, unitId = 'u1') {
    const univer = new Univer();
    onTestFinished(() => univer.dispose());
    univer.registerPlugin(UniverSheetsPlugin);
    univer.registerPlugin(UniverSheetsTablePlugin);
    const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
        id: unitId,
        name: 'ProtocolTest',
        appVersion: 'test',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: ['s1', 's2'],
        sheets: {
            s1: { id: 's1', name: 'Sheet1', rowCount: 30, columnCount: 12, cellData },
            s2: { id: 's2', name: 'Sheet2', rowCount: 30, columnCount: 12, cellData: {} },
        },
    });
    const injector = univer.__getInjector();
    injector.get(IUniverInstanceService).focusUnit(unitId);
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: enUS });
    locale.setLocale(LocaleType.EN_US);

    const manager = injector.get(TableManager);
    const commands = injector.get(ICommandService);
    const selections = injector.get(SheetsSelectionsService);
    const interceptors = injector.get(SheetInterceptorService);
    const tableRangeService = injector.get(TableRangeService);
    const undoRedo = injector.get(IUndoRedoService);
    const sheet = workbook.getSheetBySheetId('s1')!;

    const select = (range: IRange) => selections.setSelections([{ range, primary: null, style: null }]);
    return { univer, injector, workbook, sheet, manager, commands, selections, interceptors, tableRangeService, undoRedo, select };
}

describe('Core Table structural, filter, persistence, and batch protocol contracts', () => {
    it('preserves column IDs and attributes on resize, restores formulas after undo and reload, and rejects invalid insertedColumns', async () => {
        const env = createBook({
            0: { 0: { v: 'Month' }, 1: { v: 'Qty' }, 2: { v: 'Double' }, 3: { v: 'Extra' } },
            1: { 0: { v: 'Jan' }, 1: { v: 10 }, 2: { v: 20 } },
            2: { 0: { v: 'Feb' }, 1: { v: 20 }, 2: { v: 40 } },
        });
        env.manager.addTable('u1', 's1', 'Orders', { startRow: 0, endRow: 2, startColumn: 0, endColumn: 2 }, ['Month', 'Qty', 'Double'], 't1');
        const table = env.manager.getTableById('u1', 't1')!;
        const [monthId, qtyId, doubleId] = table.getTableInfo().columns.map((c) => c.id);

        // Resize and change the formula and filter button in the same command.
        expect(await env.commands.executeCommand(SetSheetTableCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            calculatedColumn: { columnId: monthId, formula: '=B2*2' },
        })).toBe(true);
        expect(await env.commands.executeCommand(SetSheetTableCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            filterButtons: { columns: { [qtyId]: false } },
            updateRange: { newRange: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 3 } },
        })).toBe(true);
        // The resize must preserve edits to columns that remain in the table.
        expect(table.getColumn(qtyId)!.isShowFilterButton()).toBe(false);
        expect(table.getTableInfo().columns.slice(0, 3).map((c) => c.id)).toEqual([monthId, qtyId, doubleId]);

        // Shrink off the left calculated column (A:D -> B:D), then undo.
        expect(await env.commands.executeCommand(SetSheetTableCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            updateRange: { newRange: { startRow: 0, endRow: 2, startColumn: 1, endColumn: 3 } },
        })).toBe(true);
        expect(table.getColumn(monthId)).toBeUndefined();
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(table.getTableInfo().columns[0]).toMatchObject({ id: monthId, formula: '=B2*2' });

        // Reopen snapshot and insert a row -> restored calculated column formula auto-fills.
        const saved = env.manager.toJSON('u1');
        const env2 = createBook({
            0: { 0: { v: 'Month' }, 1: { v: 'Qty' }, 2: { v: 'Double' }, 3: { v: 'Extra' } },
            1: { 0: { v: 'Jan' }, 1: { v: 10 }, 2: { v: 20 } },
            2: { 0: { v: 'Feb' }, 1: { v: 20 }, 2: { v: 40 } },
        }, 'u2');
        env2.manager.fromJSON('u2', saved);
        expect(await env2.commands.executeCommand(SheetTableInsertRowAtCommand.id, {
            unitId: 'u2',
            subUnitId: 's1',
            tableId: 't1',
            index: 3,
            count: 1,
        })).toBe(true);
        expect(env2.sheet.getCellRaw(3, 0)?.f).toBe('=B4*2');

        // Reject an incorrect column count or an ID that duplicates a new or retained column.
        const badDup = {
            id: qtyId,
            displayName: 'Dup',
            dataType: TableColumnDataTypeEnum.String,
            formula: '',
            meta: {},
            style: {},
        };
        expect(env.commands.syncExecuteCommand(SetSheetTableMutation.id, {
            unitId: 'u1',
            subUnitId: 's1',
            tableId: 't1',
            config: {
                updateRange: {
                    newRange: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 4 },
                    insertedColumns: [badDup],
                },
            },
        })).toBe(false);
        expect(env.commands.syncExecuteCommand(SetSheetTableMutation.id, {
            unitId: 'u1',
            subUnitId: 's1',
            tableId: 't1',
            config: {
                updateRange: {
                    newRange: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 4 },
                    insertedColumns: [],
                },
            },
        })).toBe(false);
        expect(table.getRange().endColumn).toBe(3);

        // When insertedColumns is omitted, the table creates the missing columns during replay.
        expect(env.commands.syncExecuteCommand(SetSheetTableMutation.id, {
            unitId: 'u1',
            subUnitId: 's1',
            tableId: 't1',
            config: { updateRange: { newRange: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 4 } } },
        })).toBe(true);
        expect(table.getColumnsCount()).toBe(5);
    });

    it('clears hidden rows when a filtered column is removed and restores the filter, sort, and hidden rows on undo', async () => {
        const env = createBook({
            0: { 0: { v: 'Month' }, 1: { v: 'Sales' }, 2: { v: 'Profit' } },
            1: { 0: { v: 'Jan' }, 1: { v: 100 }, 2: { v: 20 } },
            2: { 0: { v: 'Feb' }, 1: { v: 200 }, 2: { v: 40 } },
        });
        env.manager.addTable('u1', 's1', 'Orders', { startRow: 0, endRow: 2, startColumn: 0, endColumn: 2 }, ['Month', 'Sales', 'Profit'], 't1');
        const table = env.manager.getTableById('u1', 't1')!;

        expect(await env.commands.executeCommand(SetSheetTableFilterCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            column: 0,
            tableFilter: { filterType: TableColumnFilterTypeEnum.manual, values: ['Jan'] },
        })).toBe(true);
        expect(await env.commands.executeCommand(SetSheetTableSortStateCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            sortInfo: { columnIndex: 0, sortState: SheetsTableSortStateEnum.Asc },
        })).toBe(true);
        // Changing Jan to Mar would hide row 1 on recalculation. Undo must restore only the previously hidden row 2.
        expect(await env.commands.executeCommand(SetRangeValuesCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            range: { startRow: 1, endRow: 1, startColumn: 0, endColumn: 0 },
            value: { v: 'Mar' },
        })).toBe(true);
        expect(env.sheet.isRowFiltered(1)).toBe(false);
        expect(env.sheet.isRowFiltered(2)).toBe(true);

        // Shrink A:C -> B:C (removes filtered/sorted Month column).
        expect(await env.commands.executeCommand(SetSheetTableCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            updateRange: { newRange: { startRow: 0, endRow: 2, startColumn: 1, endColumn: 2 } },
        })).toBe(true);
        // Sales now occupies column 0 and must not inherit the Month filter or sort.
        expect(table.getTableFilterColumn(0)).toBeUndefined();
        expect(table.getTableFilters().toJSON().tableSortInfo).toBeUndefined();
        expect(env.sheet.isRowFiltered(2)).toBe(false);

        // Restoring the Month column also restores the original hidden rows.
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(table.getTableFilterColumn(0)).toEqual({ filterType: TableColumnFilterTypeEnum.manual, values: ['Jan'] });
        expect(table.getTableFilters().toJSON().tableSortInfo).toEqual({ columnIndex: 0, sortState: SheetsTableSortStateEnum.Asc });
        expect([...table.getTableFilters().getFilterOutRows()]).toEqual([2]);
        expect(env.sheet.isRowFiltered(1)).toBe(false);
        expect(env.sheet.isRowFiltered(2)).toBe(true);

        // Same contract via SheetTableRemoveColumnAtCommand.
        expect(await env.commands.executeCommand(SheetTableRemoveColumnAtCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            tableId: 't1',
            index: 0,
            count: 1,
        })).toBe(true);
        expect(table.getTableFilterColumn(0)).toBeUndefined();
        expect(env.sheet.isRowFiltered(2)).toBe(false);
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(table.getTableFilterColumn(0)).toEqual({ filterType: TableColumnFilterTypeEnum.manual, values: ['Jan'] });
        expect(table.getTableFilters().toJSON().tableSortInfo).toEqual({ columnIndex: 0, sortState: SheetsTableSortStateEnum.Asc });
        expect(env.sheet.isRowFiltered(1)).toBe(false);
        expect(env.sheet.isRowFiltered(2)).toBe(true);
    });

    it('excludes rows outside the resized table body or in the footer from the filter cache and restores them on undo', async () => {
        const env = createBook({
            0: { 0: { v: 'Month' }, 1: { v: 'Sales' } },
            1: { 0: { v: 'Jan' }, 1: { v: 10 } },
            2: { 0: { v: 'Feb' }, 1: { v: 20 } },
            3: { 0: { v: 'Mar' }, 1: { v: 30 } },
        });
        env.manager.addTable('u1', 's1', 'Orders', { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 }, ['Month', 'Sales'], 't1');
        const table = env.manager.getTableById('u1', 't1')!;
        expect(await env.commands.executeCommand(SetSheetTableFilterCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            column: 0,
            tableFilter: { filterType: TableColumnFilterTypeEnum.manual, values: ['Jan'] },
        })).toBe(true);
        expect([...table.getTableFilters().getFilterOutRows()]).toEqual([2, 3]);

        // Enable footer -> row 3 becomes totals row and is unhidden; row 2 stays hidden.
        expect(await env.commands.executeCommand(SetSheetTableCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            options: { showFooter: true },
        })).toBe(true);
        expect([...table.getTableFilters().getFilterOutRows()]).toEqual([2]);
        expect(env.sheet.isRowFiltered(3)).toBe(false);
        expect(env.sheet.isRowFiltered(2)).toBe(true);

        // Undo -> row 3 restored as hidden.
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect([...table.getTableFilters().getFilterOutRows()].sort((a, b) => a - b)).toEqual([2, 3]);
        expect(env.sheet.isRowFiltered(3)).toBe(true);

        // Shrink range A1:B4 -> A1:B2 clips [2, 3]; Undo restores [2, 3].
        expect(await env.commands.executeCommand(SetSheetTableCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            updateRange: { newRange: { startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 } },
        })).toBe(true);
        expect([...table.getTableFilters().getFilterOutRows()]).toEqual([]);
        expect(env.sheet.isRowFiltered(2)).toBe(false);
        expect(env.sheet.isRowFiltered(3)).toBe(false);

        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect([...table.getTableFilters().getFilterOutRows()].sort((a, b) => a - b)).toEqual([2, 3]);
        expect(env.sheet.isRowFiltered(2)).toBe(true);
        expect(env.sheet.isRowFiltered(3)).toBe(true);

        // Strict validation: reject out-of-range or duplicate restoredFilterOutRows.
        expect(env.commands.syncExecuteCommand(SetSheetTableMutation.id, {
            unitId: 'u1',
            subUnitId: 's1',
            tableId: 't1',
            config: { restoredFilterOutRows: [2, 2] },
        })).toBe(false);
        expect(env.commands.syncExecuteCommand(SetSheetTableMutation.id, {
            unitId: 'u1',
            subUnitId: 's1',
            tableId: 't1',
            config: { restoredFilterOutRows: [99] },
        })).toBe(false);
    });

    it('keeps hidden rows aligned with their records through worksheet and table row insertions and deletions', async () => {
        const env = createBook({
            0: { 0: { v: 'Month' }, 1: { v: 'Sales' } },
            1: { 0: { v: 'Jan' }, 1: { v: 10 } },
            2: { 0: { v: 'Feb' }, 1: { v: 20 } },
            3: { 0: { v: 'Mar' }, 1: { v: 30 } },
            4: { 0: { v: 'Outside' }, 1: { v: 99 } },
        });
        env.manager.addTable('u1', 's1', 'Orders', { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 }, ['Month', 'Sales'], 't1');
        expect(await env.commands.executeCommand(SetSheetTableFilterCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            column: 0,
            tableFilter: { filterType: TableColumnFilterTypeEnum.manual, values: ['Jan', 'Mar'] },
        })).toBe(true);
        // Only the February record is hidden.
        expect(env.sheet.isRowFiltered(2)).toBe(true);

        // 1. Inserting a worksheet row before January moves February to row index 3.
        expect(await env.commands.executeCommand(InsertRowCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            range: { startRow: 1, endRow: 1, startColumn: 0, endColumn: 11 },
            direction: 0,
        })).toBe(true);
        expect(env.sheet.getCellRaw(2, 0)?.v).toBe('Jan');
        expect(env.sheet.getCellRaw(3, 0)?.v).toBe('Feb');
        expect(env.sheet.isRowFiltered(1)).toBe(false);
        expect(env.sheet.isRowFiltered(2)).toBe(false);
        expect(env.sheet.isRowFiltered(3)).toBe(true);
        expect(env.sheet.isRowFiltered(4)).toBe(false);

        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(env.sheet.getCellRaw(2, 0)?.v).toBe('Feb');
        expect(env.sheet.isRowFiltered(2)).toBe(true);
        expect(env.sheet.isRowFiltered(3)).toBe(false);

        // 2. Inserting above the table moves all records down one row.
        expect(await env.commands.executeCommand(InsertRowCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 11 },
            direction: 0,
        })).toBe(true);
        expect(env.sheet.getCellRaw(3, 0)?.v).toBe('Feb');
        expect(env.sheet.isRowFiltered(2)).toBe(false);
        expect(env.sheet.isRowFiltered(3)).toBe(true);
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(env.sheet.isRowFiltered(2)).toBe(true);
        expect(env.sheet.isRowFiltered(3)).toBe(false);

        // 3. Removing January moves February up one row without hiding cells outside the table.
        env.select({ startRow: 1, endRow: 1, startColumn: 0, endColumn: 1 });
        expect(await env.commands.executeCommand(SheetTableRemoveRowCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            tableId: 't1',
        })).toBe(true);
        expect(env.sheet.getCellRaw(1, 0)?.v).toBe('Feb');
        expect(env.sheet.getCellRaw(3, 0)?.v).toBe('Outside');
        expect(env.sheet.isRowFiltered(1)).toBe(true);
        expect(env.sheet.isRowFiltered(2)).toBe(false);
        expect(env.sheet.isRowFiltered(3)).toBe(false);

        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(env.sheet.getCellRaw(2, 0)?.v).toBe('Feb');
        expect(env.sheet.isRowFiltered(1)).toBe(false);
        expect(env.sheet.isRowFiltered(2)).toBe(true);

        // 4. A table row insertion must record its position so the filter can follow the shifted records.
        const executedTableMutations: ISetSheetTableMutationParams[] = [];
        const sub = env.commands.onCommandExecuted((cmd) => {
            if (cmd.id === SetSheetTableMutation.id) {
                executedTableMutations.push(cmd.params as ISetSheetTableMutationParams);
            }
        });
        onTestFinished(() => sub.dispose());
        expect(await env.commands.executeCommand(SheetTableInsertRowAtCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            tableId: 't1',
            index: 1,
            count: 1,
        })).toBe(true);
        expect(executedTableMutations).toHaveLength(1);
        expect(executedTableMutations[0].config.updateRange).toBeUndefined();
        expect(executedTableMutations[0].config.rowColOperation).toEqual({
            operationType: IRangeOperationTypeEnum.Insert,
            rowColType: IRowColTypeEnum.Row,
            index: 1,
            count: 1,
        });
        expect(env.sheet.isRowFiltered(3)).toBe(true);
        expect(env.sheet.isRowFiltered(2)).toBe(false);

        // 5. Deleting the blank worksheet row moves February back to row index 2.
        expect(await env.commands.executeCommand(RemoveRowCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            range: { startRow: 1, endRow: 1, startColumn: 0, endColumn: 11 },
        })).toBe(true);
        expect(env.sheet.isRowFiltered(2)).toBe(true);
        expect(env.sheet.isRowFiltered(3)).toBe(false);
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(env.sheet.isRowFiltered(3)).toBe(true);
    });

    it('restores both the table filter and worksheet row visibility on undo', async () => {
        const env = createBook({
            0: { 0: { v: 'Month' }, 1: { v: 'Sales' } },
            1: { 0: { v: 'Jan' }, 1: { v: 10 } },
            2: { 0: { v: 'Feb' }, 1: { v: 20 } },
        });
        env.manager.addTable('u1', 's1', 'Orders', { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 }, ['Month', 'Sales'], 't1');
        const table = env.manager.getTableById('u1', 't1')!;

        expect(await env.commands.executeCommand(SetSheetTableFilterCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            column: 0,
            tableFilter: { filterType: TableColumnFilterTypeEnum.manual, values: ['Jan'] },
        })).toBe(true);
        expect(await env.commands.executeCommand(SetRangeValuesCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            range: { startRow: 1, endRow: 1, startColumn: 0, endColumn: 0 },
            value: { v: 'Mar' },
        })).toBe(true);
        expect(await env.commands.executeCommand(SetSheetTableFilterCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            column: 0,
            tableFilter: { filterType: TableColumnFilterTypeEnum.manual, values: ['Feb'] },
        })).toBe(true);
        const topFilterUndo = env.undoRedo.pitchTopUndoElement()!;
        expect(topFilterUndo.redoMutations[0]?.params).toMatchObject({ subUnitId: 's1' });
        expect(topFilterUndo.undoMutations[0]?.params).toMatchObject({ subUnitId: 's1' });
        expect([...table.getTableFilters().getFilterOutRows()]).toEqual([1]);
        expect(env.sheet.isRowFiltered(1)).toBe(true);
        expect(env.sheet.isRowFiltered(2)).toBe(false);

        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect([...table.getTableFilters().getFilterOutRows()]).toEqual([2]);
        expect(env.sheet.isRowFiltered(1)).toBe(false);
        expect(env.sheet.isRowFiltered(2)).toBe(true);
    });

    it('keeps hidden rows separate for side-by-side tables after saving, clearing one filter, and reopening', async () => {
        const cellData = {
            0: { 0: { v: 'Month' }, 1: { v: 'Sales' }, 3: { v: 'Color' }, 4: { v: 'Cost' } },
            1: { 0: { v: 'Jan' }, 1: { v: 1 }, 3: { v: 'blue' }, 4: { v: 30 } },
            2: { 0: { v: 'Feb' }, 1: { v: 2 }, 3: { v: 'red' }, 4: { v: 50 } },
        };
        const env = createBook(cellData);
        env.manager.addTable('u1', 's1', 'T1', { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 }, ['Month', 'Sales'], 't1');
        env.manager.addTable('u1', 's1', 'T2', { startRow: 0, endRow: 2, startColumn: 3, endColumn: 4 }, ['Color', 'Cost'], 't2');

        expect(await env.commands.executeCommand(SetSheetTableFilterCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            column: 0,
            tableFilter: { filterType: TableColumnFilterTypeEnum.manual, values: ['Jan'] },
        })).toBe(true);
        expect(await env.commands.executeCommand(SetSheetTableFilterCommand.id, {
            unitId: 'u1',
            tableId: 't2',
            column: 0,
            tableFilter: { filterType: TableColumnFilterTypeEnum.manual, values: ['red'] },
        })).toBe(true);

        const saved = env.manager.toJSON('u1');
        expect(saved.s1.tableFilteredOutRows).toEqual([1, 2]);
        expect(saved.s1.tables.find((t) => t.id === 't1')!.filters.cachedFilteredOut).toEqual([2]);
        expect(saved.s1.tables.find((t) => t.id === 't2')!.filters.cachedFilteredOut).toEqual([1]);

        const env2 = createBook(cellData, 'u2');
        env2.manager.fromJSON('u2', saved);
        expect([...env2.manager.getTableById('u2', 't1')!.getTableFilters().getFilterOutRows()]).toEqual([2]);
        expect([...env2.manager.getTableById('u2', 't2')!.getTableFilters().getFilterOutRows()]).toEqual([1]);

        // Clearing the first filter should reveal only the row hidden by that table.
        expect(await env2.commands.executeCommand(SetSheetTableFilterCommand.id, {
            unitId: 'u2',
            tableId: 't1',
            column: 0,
            tableFilter: undefined,
        })).toBe(true);
        expect(env2.sheet.isRowFiltered(2)).toBe(false);
        expect(env2.sheet.isRowFiltered(1)).toBe(true);

        // An empty cache prevents the first table from inheriting rows hidden by its neighbor on reload.
        const savedAfterClear = env2.manager.toJSON('u2');
        expect(savedAfterClear.s1.tables.find((t) => t.id === 't1')!.filters.cachedFilteredOut).toEqual([]);
        const env3 = createBook(cellData, 'u3');
        env3.manager.fromJSON('u3', savedAfterClear);
        expect([...env3.manager.getTableById('u3', 't1')!.getTableFilters().getFilterOutRows()]).toEqual([]);
        expect([...env3.manager.getTableById('u3', 't2')!.getTableFilters().getFilterOutRows()]).toEqual([1]);
    });

    it('projects the final data range when resizing and enabling the footer together and invalidates removed columns', () => {
        const env = createBook({
            0: { 0: { v: 'Month' }, 1: { v: 'Sales' } },
            1: { 0: { v: 'Jan' }, 1: { v: 10 } },
        });
        env.manager.addTable('u1', 's1', 'Orders', { startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 }, ['Month', 'Sales'], 't1');

        // Expanding A1:B2 -> A1:B3 while enabling footer leaves data range unchanged at A1:B2 (must NOT invalidate to null).
        const unchanged = env.tableRangeService.projectTableEdits('u1', 's1', { startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 }, {
            tableId: 't1',
            edits: [
                { kind: 'visibility', showFooter: true },
                { kind: 'resize', newRange: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 } },
            ],
        });
        expect(unchanged).toBeUndefined();

        // Expanding A1:B2 -> A1:B4 while enabling footer grows the chart data range to A1:B3 (excluding footer row 3).
        const grown = env.tableRangeService.projectTableEdits('u1', 's1', { startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 }, {
            tableId: 't1',
            edits: [
                { kind: 'visibility', showFooter: true },
                { kind: 'resize', newRange: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 } },
            ],
        });
        expect(grown?.after).toEqual({ startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 });

        const invalidated = env.tableRangeService.projectTableEdits('u1', 's1', { startRow: 0, endRow: 1, startColumn: 1, endColumn: 1 }, {
            tableId: 't1',
            edits: [{ kind: 'remove', axis: 'column', index: 1, count: 1 }],
        });
        expect(invalidated?.after).toBeNull();
    });

    it('groups tables moved together, tracks pasted columns separately, and rolls back a failed chart update during expansion', async () => {
        const env = createBook({
            0: { 0: { v: 'A' }, 1: { v: 'B' }, 3: { v: 'C' }, 4: { v: 'D' } },
            1: { 0: { v: 1 }, 1: { v: 2 }, 3: { v: 3 }, 4: { v: 4 } },
            2: { 0: { v: 5 }, 1: { v: 6 }, 3: { v: 7 }, 4: { v: 8 } },
        });
        env.manager.addTable('u1', 's1', 'T1', { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 }, ['A', 'B'], 't1');
        env.manager.addTable('u1', 's1', 'T2', { startRow: 0, endRow: 2, startColumn: 3, endColumn: 4 }, ['C', 'D'], 't2');

        const batches: ITableRangeEditBatch[] = [];
        const disp = env.interceptors.interceptAfterCommand({
            getMutations(command) {
                if (command.id === TABLE_RANGE_EDIT_INTERCEPT_ID) {
                    batches.push(command.params as ITableRangeEditBatch);
                }
                return { redos: [], undos: [] };
            },
        });
        onTestFinished(() => disp.dispose());

        // 1. Moving both tables across sheets produces one batch with two events.
        expect(await env.commands.executeCommand(MoveRangeCommand.id, {
            fromUnitId: 'u1',
            fromSubUnitId: 's1',
            toUnitId: 'u1',
            toSubUnitId: 's2',
            fromRange: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 4 },
            toRange: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 4 },
        })).toBe(true);
        expect(batches).toHaveLength(1);
        expect(batches[0].events.map((e) => e.tableId)).toEqual(['t1', 't2']);
        expect(new Set(batches[0].events.map((e) => e.editId)).size).toBe(2);

        // Restore the original sheet before testing the paste.
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        batches.length = 0;

        // 2. Paste into C6:D7 to expand T3 by two columns.
        env.manager.addTable('u1', 's1', 'T3', { startRow: 5, endRow: 7, startColumn: 0, endColumn: 1 }, ['M', 'S'], 't3');
        const pasteId = 'paste-2-cols';
        const pasteWrite: IMutationInfo = {
            id: 'sheet.mutation.set-range-values',
            params: {
                unitId: 'u1',
                subUnitId: 's1',
                cellValue: {
                    5: { 2: { v: 'C1' }, 3: { v: 'D1' } },
                    6: { 2: { v: 10 }, 3: { v: 20 } },
                },
            },
        };
        expect(env.commands.syncExecuteCommand(pasteWrite.id, pasteWrite.params)).toBe(true);
        env.undoRedo.pushUndoRedo({ id: pasteId, unitID: 'u1', redoMutations: [pasteWrite], undoMutations: [] });

        const expansionMutationIds: string[] = [];
        const mutSub = env.commands.onCommandExecuted((cmd) => {
            if (cmd.id === SetSheetTableMutation.id) {
                const p = cmd.params as ISetSheetTableMutationParams;
                if (p.expansion?.editId) {
                    expansionMutationIds.push(p.expansion.editId);
                }
            }
        });
        onTestFinished(() => mutSub.dispose());

        expect(await env.commands.executeCommand(ExpandSheetTableOnPasteCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            pasteId,
            range: { rows: [5, 6], cols: [2, 3] },
        })).toBe(true);
        expect(expansionMutationIds).toHaveLength(2);
        expect(batches).toHaveLength(2);
        expect(batches.map((b) => b.events[0].editId)).toEqual(expansionMutationIds);
        expect(batches[0].events[0].edits).toEqual([{ kind: 'insert', axis: 'column', index: 2, count: 1 }]);
        expect(batches[1].events[0].edits).toEqual([{ kind: 'insert', axis: 'column', index: 3, count: 1 }]);
        expect(env.manager.getTableById('u1', 't3')!.getRange().endColumn).toBe(3);

        // 3. If the second chart update fails, undo the first update, the header write, and the table expansion.
        let chart1Applied = 0;
        const chartOkCmd: ICommand<{ delta: number }> = {
            id: 'test.chart.ok',
            type: CommandType.MUTATION,
            handler: (_a, p) => {
                chart1Applied += p!.delta;
                return true;
            },
        };
        const chartFailCmd: ICommand = {
            id: 'test.chart.fail',
            type: CommandType.MUTATION,
            handler: () => false,
        };
        env.commands.registerCommand(chartOkCmd);
        env.commands.registerCommand(chartFailCmd);

        const failIntercept = env.interceptors.interceptAfterCommand({
            getMutations(cmd) {
                if (cmd.id !== TABLE_RANGE_EDIT_INTERCEPT_ID) return { redos: [], undos: [] };
                return {
                    redos: [
                        { id: 'test.chart.ok', params: { delta: 1 } },
                        { id: 'test.chart.fail', params: {} },
                    ],
                    undos: [
                        { id: 'test.chart.ok', params: { delta: -1 } },
                        { id: 'test.chart.fail', params: {} },
                    ],
                };
            },
        });
        onTestFinished(() => failIntercept.dispose());

        const beforeRange = env.manager.getTableById('u1', 't3')!.getRange();
        const beforeUndoTop = env.undoRedo.pitchTopUndoElement();
        expect(await env.commands.executeCommand(SetRangeValuesCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            range: { startRow: 6, endRow: 6, startColumn: 4, endColumn: 4 },
            value: { v: 999 },
        })).toBe(true);
        const topAfterCellWrite = env.undoRedo.pitchTopUndoElement();
        expect(topAfterCellWrite).not.toBe(beforeUndoTop);

        expect(await env.commands.executeCommand(ExpandSheetTableCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            tableId: 't3',
            range: beforeRange,
            row: 6,
            col: 4,
            redoUndoId: 'expand-fail-test',
        })).toBe(false);
        expect(chart1Applied).toBe(0);
        expect(env.manager.getTableById('u1', 't3')!.getRange()).toEqual(beforeRange);
        expect(env.sheet.getCellRaw(5, 4)?.v).toBeUndefined();
        expect(env.undoRedo.pitchTopUndoElement()).toBe(topAfterCellWrite);

        // The cell edit that triggered the failed expansion can still be undone and redone.
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(await env.commands.executeCommand(RedoCommand.id)).toBe(true);
    });

    it('rejects malformed rowColOperation.startColumn and shifts startColumn/filters when worksheet RemoveColCommand overlaps table left edge', async () => {
        const env = createBook({
            0: { 1: { v: 'X1' }, 2: { v: 'X2' }, 3: { v: 'Month' }, 4: { v: 'Sales' }, 5: { v: 'Profit' } },
            1: { 3: { v: 'Jan' }, 4: { v: 10 }, 5: { v: 5 } },
            2: { 3: { v: 'Feb' }, 4: { v: 20 }, 5: { v: 7 } },
        });
        const initialRange = { startRow: 0, endRow: 2, startColumn: 3, endColumn: 5 };
        env.manager.addTable('u1', 's1', 'Orders', initialRange, ['Month', 'Sales', 'Profit'], 't1');
        const table = env.manager.getTableById('u1', 't1')!;
        const [monthId, salesId, profitId] = table.getTableInfo().columns.map((c) => c.id);

        // Reject malformed startColumn values (wrong startColumn, negative, non-integer, or attached to Row op).
        for (const badOp of [
            { operationType: IRangeOperationTypeEnum.Delete, rowColType: IRowColTypeEnum.Col, index: 3, count: 1, startColumn: 2 },
            { operationType: IRangeOperationTypeEnum.Delete, rowColType: IRowColTypeEnum.Col, index: 3, count: 1, startColumn: -1 },
            { operationType: IRangeOperationTypeEnum.Delete, rowColType: IRowColTypeEnum.Col, index: 3, count: 1, startColumn: 3.5 },
            { operationType: IRangeOperationTypeEnum.Insert, rowColType: IRowColTypeEnum.Row, index: 2, count: 1, startColumn: 3 },
        ]) {
            expect(env.commands.syncExecuteCommand(SetSheetTableMutation.id, {
                unitId: 'u1',
                subUnitId: 's1',
                tableId: 't1',
                config: { rowColOperation: badOp },
            })).toBe(false);
        }
        expect(table.getRange()).toEqual(initialRange);

        // Apply filter & sort on Sales (relative col 1 -> hides Feb at row 2).
        expect(await env.commands.executeCommand(SetSheetTableFilterCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            column: 1,
            tableFilter: { filterType: TableColumnFilterTypeEnum.manual, values: ['10'] },
        })).toBe(true);
        expect(await env.commands.executeCommand(SetSheetTableSortStateCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            sortInfo: { columnIndex: 1, sortState: SheetsTableSortStateEnum.Asc },
        })).toBe(true);
        expect(env.sheet.isRowFiltered(2)).toBe(true);

        const executedTableMutations: ISetSheetTableMutationParams[] = [];
        const sub = env.commands.onCommandExecuted((cmd) => {
            if (cmd.id === SetSheetTableMutation.id) {
                executedTableMutations.push(cmd.params as ISetSheetTableMutationParams);
            }
        });
        onTestFinished(() => sub.dispose());

        // Delete worksheet columns B:D (1..3), overlapping left boundary D (col 3) of Table D:F.
        expect(await env.commands.executeCommand(RemoveColCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            range: { startRow: 0, endRow: 29, startColumn: 1, endColumn: 3 },
        })).toBe(true);

        expect(table.getRange()).toEqual({ startRow: 0, endRow: 2, startColumn: 1, endColumn: 2 });
        expect(table.getTableInfo().columns.map((c) => c.id)).toEqual([salesId, profitId]);
        expect(executedTableMutations.some((m) =>
            m.config.rowColOperation?.rowColType === IRowColTypeEnum.Col
            && m.config.rowColOperation.operationType === IRangeOperationTypeEnum.Delete
            && m.config.rowColOperation.index === 1
            && m.config.rowColOperation.startColumn === 1
        )).toBe(true);
        expect(table.getTableFilterColumn(0)).toEqual({ filterType: TableColumnFilterTypeEnum.manual, values: ['10'] });
        expect(table.getTableFilterColumn(1)).toBeUndefined();
        expect(table.getTableFilters().toJSON().tableSortInfo).toEqual({ columnIndex: 0, sortState: SheetsTableSortStateEnum.Asc });
        expect([...table.getTableFilters().getFilterOutRows()]).toEqual([2]);
        expect(env.sheet.isRowFiltered(2)).toBe(true);

        // Undo restores Table D:F, Month column identity, filter on relative col 1, and hidden row 2.
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        const restored = env.manager.getTableById('u1', 't1')!;
        expect(restored.getRange()).toEqual(initialRange);
        expect(restored.getTableInfo().columns.map((c) => c.id)).toEqual([monthId, salesId, profitId]);
        expect(restored.getTableFilterColumn(1)).toEqual({ filterType: TableColumnFilterTypeEnum.manual, values: ['10'] });
        expect(restored.getTableFilterColumn(0)).toBeUndefined();
        expect([...restored.getTableFilters().getFilterOutRows()]).toEqual([2]);
        expect(env.sheet.isRowFiltered(2)).toBe(true);
    });
});

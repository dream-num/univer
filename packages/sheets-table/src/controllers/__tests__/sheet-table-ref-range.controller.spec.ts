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

import type { IRange, IWorkbookData, Workbook } from '@univerjs/core';
import {
    Direction,
    ErrorService,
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
import { FUniver } from '@univerjs/core/facade';
import {
    InsertColCommand,
    InsertRowMutation,
    INTERCEPTOR_POINT,
    RemoveColCommand,
    RemoveRowByRangeCommand,
    RemoveRowCommand,
    SetRangeValuesCommand,
    SheetInterceptorService,
} from '@univerjs/sheets';
import { UniverSheetsFormulaPlugin } from '@univerjs/sheets-formula';
import { describe, expect, it, onTestFinished } from 'vitest';
import type { ITableOptions } from '../../types/type';
import { AddSheetTableCommand } from '../../commands/commands/add-sheet-table.command';
import { DeleteSheetTableCommand } from '../../commands/commands/delete-sheet-table.command';
import { SetSheetTableCommand } from '../../commands/commands/set-sheet-table.command';
import { SetSheetTableFilterCommand } from '../../commands/commands/set-table-filter.command';
import { SheetTableInsertColumnAtCommand } from '../../commands/commands/sheet-table-row-col.command';
import enUS from '../../locale/en-US';
import { TableManager } from '../../models/table-manager';
import { UniverSheetsTablePlugin } from '../../plugin';
import { TableColumnFilterTypeEnum } from '../../types/enum';
import { SheetTableRefRangeController } from '../sheet-table-ref-range.controller';
import '@univerjs/engine-formula/facade';
import '@univerjs/sheets/facade';

const unitId = 'book';
const subUnitId = 'sheet';

async function createTableTestBed(range: IRange, options?: ITableOptions) {
    const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: enUS } });
    onTestFinished(() => univer.dispose());
    univer.registerPlugin(UniverSheetsFormulaPlugin);
    univer.registerPlugin(UniverSheetsTablePlugin);
    const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
        id: unitId,
        sheetOrder: [subUnitId],
        sheets: {
            [subUnitId]: {
                id: subUnitId,
                name: 'Sheet',
                rowCount: 20,
                columnCount: 20,
                cellData: {
                    [range.startRow]: { [range.startColumn]: { v: 'Region' }, [range.startColumn + 1]: { v: 'Sales' } },
                },
            },
        },
    });
    const injector = univer.__getInjector();
    injector.get(LocaleService).setDirection('ltr');
    injector.get(IUniverInstanceService).focusUnit(unitId);
    injector.get(SheetTableRefRangeController);
    const commands = injector.get(ICommandService);
    const tables = injector.get(TableManager);
    expect(await commands.executeCommand(AddSheetTableCommand.id, {
        unitId,
        subUnitId,
        id: 'table',
        name: 'Orders',
        range,
        options,
    })).toBe(true);
    const table = () => tables.getTable(unitId, 'table')!.toJSON();
    return { commands, injector, table, worksheet: workbook.getActiveSheet() };
}

describe('SheetTableRefRangeController', () => {
    it.each([InsertColCommand, SheetTableInsertColumnAtCommand])('replays the original inserted field identities for $id', async (command) => {
        const { commands, table } = await createTableTestBed({ startRow: 0, endRow: 3, startColumn: 1, endColumn: 3 });
        const original = table().columns;
        const params = command.id === InsertColCommand.id
            ? { unitId, subUnitId, direction: Direction.LEFT, range: { startRow: 0, endRow: 19, startColumn: 2, endColumn: 3 } }
            : { unitId, subUnitId, tableId: 'table', index: 2, count: 2 };
        expect(await commands.executeCommand(command.id, params)).toBe(true);
        const inserted = table().columns;
        expect(inserted).toHaveLength(original.length + 2);
        expect(new Set(inserted.map((column) => column.id)).size).toBe(inserted.length);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(table().columns).toEqual(original);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(table().columns).toEqual(inserted);
    });

    it.each(['rows', 'columns'])('preserves table bounds and field IDs for every contiguous deletion on eight %s', async (axis) => {
        const range = { startColumn: 2, endColumn: 4, startRow: 2, endRow: 5 };
        const { commands, injector, table } = await createTableTestBed(range);
        const sheet = FUniver.newAPI(injector).getWorkbook(unitId)!.getActiveSheet();
        const tables = injector.get(TableManager);
        const original = table();
        const rows = axis === 'rows';
        const startKey = rows ? 'startRow' : 'startColumn';
        const endKey = rows ? 'endRow' : 'endColumn';
        const members = Array.from({ length: range[endKey] - range[startKey] + 1 }, (_, i) => range[startKey] + i);
        for (let start = 0; start < 8; start++) {
            for (let end = start; end < 8; end++) {
                const count = end - start + 1;
                const survivors = members.filter((n) => n < start || n > end);
                // Deleting every data row while preserving the header row is rejected to maintain >= 1 physical data row.
                const emptiesHeaderedBody = rows && survivors.length === 1 && survivors[0] === range.startRow;
                if (emptiesHeaderedBody) {
                    const beforeHistory = injector.get(IUndoRedoService).getUndoRedoStatus(unitId);
                    sheet.deleteRows(start, count);
                    expect(table()).toEqual(original);
                    expect(injector.get(IUndoRedoService).getUndoRedoStatus(unitId)).toEqual(beforeHistory);
                    continue;
                }
                const hasTable = survivors.length > 0 && (!rows || survivors.includes(range.startRow));
                const positions = survivors.map((n) => n < start ? n : n - count);
                function checkDeleted() {
                    const actual = tables.getTable(unitId, 'table')?.toJSON();
                    if (hasTable) {
                        expect(actual?.range).toEqual({ ...range, [startKey]: positions[0], [endKey]: positions[positions.length - 1] });
                        expect(actual?.columns).toEqual(rows ? original.columns : survivors.map((n) => original.columns[n - range.startColumn]));
                    } else {
                        expect(actual).toBeUndefined();
                    }
                }
                if (rows) sheet.deleteRows(start, count);
                else sheet.deleteColumns(start, count);
                checkDeleted();
                expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
                expect(table()).toEqual(original);
                expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
                checkDeleted();
                expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            }
        }
    });

    it('rejects worksheet row deletions that would empty all table data rows via both RemoveRowCommand and RemoveRowByRangeCommand', async () => {
        const range = { startRow: 1, endRow: 3, startColumn: 1, endColumn: 2 };
        const { commands, injector, table, worksheet } = await createTableTestBed(range);
        worksheet.getCellMatrix().setValue(4, 1, { v: 'BelowTable' });
        const errors: string[] = [];
        const sub = injector.get(ErrorService).error$.subscribe((err) => errors.push(err.errorKey));
        onTestFinished(() => sub.unsubscribe());
        const before = table();
        const historyBefore = injector.get(IUndoRedoService).getUndoRedoStatus(unitId);

        // Via RemoveRowCommand (UI path)
        expect(await commands.executeCommand(RemoveRowCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 2, endRow: 3, startColumn: 0, endColumn: 19 },
        })).toBe(false);
        expect(table()).toEqual(before);
        expect(worksheet.getCellRaw(4, 1)?.v).toBe('BelowTable');
        expect(injector.get(IUndoRedoService).getUndoRedoStatus(unitId)).toEqual(historyBefore);
        expect(errors).toEqual([enUS['sheets-table'].removeAllDataRowsError]);

        // Via direct RemoveRowByRangeCommand (Facade deleteRows path)
        expect(commands.syncExecuteCommand(RemoveRowByRangeCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 2, endRow: 4, startColumn: 0, endColumn: 19 },
        })).toBe(false);
        expect(table()).toEqual(before);
        expect(worksheet.getCellRaw(4, 1)?.v).toBe('BelowTable');
        expect(errors).toHaveLength(2);

        // Deleting all visible rows while a filtered row survives is allowed
        const filterDisp = injector.get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.ROW_FILTERED, {
            handler: (_filtered, location) => location.row === 3,
        });
        expect(await commands.executeCommand(RemoveRowCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 2, endRow: 3, startColumn: 0, endColumn: 19 },
        })).toBe(true);
        expect(table().range).toEqual({ ...range, endRow: 2 });
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        filterDisp.dispose();

        // Deleting rows including the header still deletes the whole table
        expect(await commands.executeCommand(RemoveRowCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 1, endRow: 3, startColumn: 0, endColumn: 19 },
        })).toBe(true);
        expect(injector.get(TableManager).getTable(unitId, 'table')).toBeUndefined();
    });

    it('never deadlocks row deletions when a legacy 0-data-row table snapshot exists on the sheet', async () => {
        const { commands, injector, worksheet } = await createTableTestBed({ startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 });
        injector.get(TableManager).addTable(unitId, subUnitId, 'LegacyEmpty', { startRow: 5, endRow: 5, startColumn: 0, endColumn: 1 }, ['A', 'B'], 'bad');
        const rowsBefore = worksheet.getRowCount();

        expect(await commands.executeCommand(RemoveRowCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 6, endRow: 6, startColumn: 0, endColumn: 19 },
        })).toBe(true);
        expect(worksheet.getRowCount()).toBe(rowsBefore - 1);
    });

    it.each([
        { showHeader: false, showFooter: false, start: 0, count: 3, endRow: 2, total: 60 },
        { showHeader: true, showFooter: true, start: 4, count: 3, endRow: 3, total: 10 },
    ])('retains the surviving data of a table with header=$showHeader and footer=$showFooter', async ({ showHeader, showFooter, start, count, endRow, total }) => {
        const range = { startColumn: 1, endColumn: 2, startRow: 2, endRow: 5 };
        const { commands, injector, table } = await createTableTestBed(range, { showHeader, showFooter });
        const api = FUniver.newAPI(injector);
        const book = api.getWorkbook(unitId)!;
        const sheet = book.getActiveSheet();
        const sum = book.insertSheet('Checks').getRange('A1');
        book.setActiveSheet(sheet);
        sheet.getRange('C4:C6').setValues([[10], [20], [30]]);
        sum.setValue({ f: '=SUM(Orders[Sales])' });
        const before = table();
        const expected = { ...range, startRow: showHeader ? range.startRow : 0, endRow };
        const calculator = api.getFormula();
        async function check(deleted: boolean) {
            calculator.executeCalculation();
            await calculator.onCalculationResultApplied();
            expect(table().columns).toEqual(before.columns);
            expect(table().range).toEqual(deleted ? expected : range);
            expect(table().options.showFooter).toBe(showFooter && !deleted);
            expect(sum.getValue()).toBe(deleted ? total : (showFooter ? 30 : 60));
        }
        await check(false);
        sheet.deleteRows(start, count);
        await check(true);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        await check(false);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        await check(true);
    });

    it.each([
        { change: 'delete a data row', row: 1, footer: true, total: 20 },
        { change: 'delete the footer row', row: 3, footer: false, total: 30 },
        { change: 'hide the footer without resizing', row: undefined, footer: false, total: 60 },
    ])('publishes one consistent range and recalculates on $change, undo and redo', async ({ row, footer, total }) => {
        const range = { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 };
        const { commands, injector, table } = await createTableTestBed(range, { showHeader: true, showFooter: true });
        const api = FUniver.newAPI(injector);
        const sheet = api.getWorkbook(unitId)!.getActiveSheet();
        sheet.getRange('B2:B4').setValues([[10], [20], [30]]);
        const sum = sheet.getRange('D1');
        sum.setValue({ f: '=SUM(Orders[Sales])' });
        const calculator = api.getFormula();
        const received: Array<{ range: IRange; showFooter?: boolean }> = [];
        const subscription = injector.get(TableManager).tableRangeChanged$.subscribe((event) => {
            received.push({ range: event.range, showFooter: table().options.showFooter });
        });
        onTestFinished(() => subscription.unsubscribe());
        const after = row === undefined ? range : { ...range, endRow: range.endRow - 1 };

        async function check(bounds: IRange, showFooter: boolean, expectedSum: number) {
            calculator.executeCalculation();
            await calculator.onCalculationResultApplied();
            expect(received.splice(0)).toEqual([{ range: bounds, showFooter }]);
            expect(table().range).toEqual(bounds);
            expect(table().options.showHeader).toBe(true);
            expect(sum.getValue()).toBe(expectedSum);
        }

        const params = { unitId, tableId: 'table', options: { showFooter: false } };
        if (row === undefined) {
            expect(await commands.executeCommand(SetSheetTableCommand.id, params)).toBe(true);
        } else {
            sheet.deleteRows(row, 1);
        }
        await check(after, footer, total);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        await check(range, true, 30);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        await check(after, footer, total);
        if (row === undefined) {
            expect(await commands.executeCommand(SetSheetTableCommand.id, params)).toBe(true);
            expect(received).toEqual([]);
        }
    });

    it.each(['columns', 'rows'])('clips a worksheet deletion crossing the table boundary (%s)', async (axis) => {
        const range = { startRow: 0, endRow: 3, startColumn: 1, endColumn: 3 };
        const { commands, injector, table } = await createTableTestBed(range);
        const api = FUniver.newAPI(injector);
        const book = api.getWorkbook(unitId)!;
        const sheet = book.getActiveSheet();
        const checks = book.insertSheet('Checks').getRange('A1:B1');
        book.setActiveSheet(sheet);
        sheet.getRange('B2:D4').setValues([[1, 10, 100], [2, 20, 200], [3, 30, 300]]);
        const sales = '=SUM(Orders[Sales])';
        const region = '=SUM(Orders[Region])';
        checks.setValues([[{ f: sales }, { f: region }]]);
        const before = table();
        const deletesColumns = axis === 'columns';
        const expectedRange = deletesColumns ? { ...range, startColumn: 0, endColumn: 1 } : { ...range, endRow: 1 };
        const calculator = api.getFormula();
        async function check(deleted: boolean) {
            calculator.executeCalculation();
            await calculator.onCalculationResultApplied();
            expect(table().range).toEqual(deleted ? expectedRange : range);
            expect(table().columns).toEqual(deleted && deletesColumns ? before.columns.slice(1) : before.columns);
            expect(checks.getFormulas()).toEqual([[sales, deleted && deletesColumns ? '=SUM(#REF!)' : region]]);
            const expectedValues = deletesColumns ? [60, '#REF!'] : [10, 1];
            expect(checks.getValues()).toEqual([deleted ? expectedValues : [60, 6]]);
        }
        await check(false);
        if (deletesColumns) {
            sheet.deleteColumns(0, 2);
        } else {
            sheet.deleteRows(2, 3);
        }
        await check(true);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        await check(false);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        await check(true);
    });

    it('clips the same deletion independently at opposite edges of two tables', async () => {
        const first = { startRow: 0, endRow: 3, startColumn: 0, endColumn: 2 };
        const { commands, injector } = await createTableTestBed(first);
        const second = { ...first, startColumn: 4, endColumn: 6 };
        expect(await commands.executeCommand(AddSheetTableCommand.id, {
            unitId,
            subUnitId,
            id: 'budget',
            name: 'Budget',
            range: second,
        })).toBe(true);
        const tables = injector.get(TableManager);
        const read = () => ['table', 'budget'].map((id) => tables.getTable(unitId, id)!.toJSON());
        const [orders, budget] = read();
        const expected = [
            { ...orders, range: { ...first, endColumn: 1 }, columns: orders.columns.slice(0, 2) },
            { ...budget, range: { ...second, startColumn: 2, endColumn: 3 }, columns: budget.columns.slice(1) },
        ];
        FUniver.newAPI(injector).getWorkbook(unitId)!.getActiveSheet().deleteColumns(2, 3);
        expect(read()).toEqual(expected);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(read()).toEqual([orders, budget]);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(read()).toEqual(expected);
    });

    it.each(['delete one column', 'delete both columns', 'rename table', 'delete table'])('updates bidirectional references to same-named tables on %s', async (edit) => {
        const range = { startRow: 0, endRow: 1, startColumn: 1, endColumn: 2 };
        const { commands, injector } = await createTableTestBed(range);
        const api = FUniver.newAPI(injector);
        const local = api.getWorkbook(unitId)!.setName('Local Orders').getActiveSheet();
        const remote = api.createWorkbook({
            id: 'remote-id',
            name: 'Remote',
            sheetOrder: [subUnitId],
            sheets: {
                [subUnitId]: {
                    id: subUnitId,
                    name: 'Sheet',
                    rowCount: 20,
                    columnCount: 20,
                    cellData: { 0: { 1: { v: 'Region' }, 2: { v: 'Sales' } }, 1: { 2: { v: 600 } } },
                },
            },
        }).getActiveSheet();
        expect(await commands.executeCommand(AddSheetTableCommand.id, {
            unitId: 'remote-id',
            subUnitId,
            id: 'remote-table',
            name: 'Orders',
            range,
        })).toBe(true);
        injector.get(IUniverInstanceService).focusUnit(unitId);
        local.getRange('C2').setValue(60);
        const own = '=SUM(Orders[Sales])';
        const outbound = '=SUM([Remote]!Orders[Sales])';
        const inbound = '=SUM([Local Orders.xlsx]!Orders[Sales])';
        const unresolved = '=SUM([Missing]!Orders[Sales])';
        const localChecks = local.getRange('A5:A7');
        const mixed = "=SUM('Local Orders'!Orders[Sales],Orders[Sales])";
        const remoteChecks = remote.getRange('A5:A7');
        localChecks.setValues([[{ f: outbound }], [{ f: own }], [{ f: unresolved }]]);
        remoteChecks.setValues([[{ f: inbound }], [{ f: own }], [{ f: mixed }]]);

        const calculator = api.getFormula();
        async function check(edited: boolean) {
            calculator.executeCalculation();
            await calculator.onCalculationResultApplied();
            const renamed = edited && edit === 'rename table';
            const deleted = edited && !renamed;
            const field = renamed ? 'Revenue[Sales]' : 'Orders[Sales]';
            expect(localChecks.getFormulas()).toEqual([[outbound], [deleted ? '=SUM(#REF!)' : `=SUM(${field})`], [unresolved]]);
            expect(remoteChecks.getFormulas()).toEqual([
                [deleted ? '=SUM(#REF!)' : `=SUM([Local Orders.xlsx]!${field})`],
                [own],
                [deleted ? '=SUM(#REF!,Orders[Sales])' : `=SUM('Local Orders'!${field},Orders[Sales])`],
            ]);
            expect(localChecks.getValues()).toEqual([[600], [deleted ? '#REF!' : 60], ['#REF!']]);
            expect(remoteChecks.getValues()).toEqual([[deleted ? '#REF!' : 60], [600], [deleted ? '#REF!' : 660]]);
        }

        // Also cover an edit before the first full calculation.
        if (edit !== 'delete both columns') await check(false);
        const target = { unitId, subUnitId, tableId: 'table' };
        if (edit === 'rename table') {
            expect(await commands.executeCommand(SetSheetTableCommand.id, { ...target, name: 'Revenue' })).toBe(true);
        } else if (edit === 'delete table') {
            expect(await commands.executeCommand(DeleteSheetTableCommand.id, target)).toBe(true);
        } else {
            const count = edit === 'delete one column' ? 1 : 2;
            local.deleteColumns(range.endColumn - count + 1, count);
        }
        await check(true);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        await check(false);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        await check(true);
    });

    it.each([
        { row: 2, secondStart: 0, ends: [5, 5] },
        { row: 0, secondStart: 0, ends: [undefined, undefined] },
        { row: 1, secondStart: 1, ends: [5, undefined] },
    ])('deletes a row crossing two tables and restores both tables on undo (%j)', async ({ row, secondStart, ends }) => {
        const { commands, injector, worksheet } = await createTableTestBed({ startRow: 0, endRow: 6, startColumn: 1, endColumn: 2 });
        expect(await commands.executeCommand(AddSheetTableCommand.id, {
            unitId,
            subUnitId,
            id: 'second-table',
            name: 'Second',
            range: { startRow: secondStart, endRow: 6, startColumn: 4, endColumn: 5 },
        })).toBe(true);
        const read = () => ['table', 'second-table'].map((id) => injector.get(TableManager).getTable(unitId, id)?.toJSON());
        const before = read();
        const rowCount = worksheet!.getRowCount();
        expect(await commands.executeCommand(RemoveRowCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: row, endRow: row, startColumn: 0, endColumn: 19 },
        })).toBe(true);
        const after = read();
        expect(after.map((table) => table?.range.endRow)).toEqual(ends);
        expect(worksheet!.getRowCount()).toBe(rowCount - 1);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(read()).toEqual(before);
        expect(worksheet!.getRowCount()).toBe(rowCount);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(read()).toEqual(after);
    });

    it.each([
        { tableStart: 0, start: 1, end: 3, hidden: 2, expectedStart: 0, expectedEnd: 7 },
        { tableStart: 1, start: 0, end: 2, hidden: 1, expectedStart: 0, expectedEnd: 7 },
        { tableStart: 0, start: 7, end: 11, hidden: 8, expectedStart: 0, expectedEnd: 7 },
    ])('counts actual deleted rows and preserves a hidden header (%j)', async ({ tableStart, start, end, hidden, expectedStart, expectedEnd }) => {
        const range = { startRow: tableStart, endRow: 9, startColumn: 1, endColumn: 2 };
        const { commands, injector, table } = await createTableTestBed(range);
        injector.get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.ROW_FILTERED, {
            handler: (_filtered, location) => location.row === hidden,
        });
        const original = table();
        expect(await commands.executeCommand(RemoveRowCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: start, endRow: end, startColumn: 0, endColumn: 19 },
        })).toBe(true);
        expect(table()).toEqual({ ...original, range: { ...range, startRow: expectedStart, endRow: expectedEnd } });
        await commands.executeCommand(UndoCommand.id);
        expect(table()).toEqual(original);
        await commands.executeCommand(RedoCommand.id);
        expect(table().range).toEqual({ ...range, startRow: expectedStart, endRow: expectedEnd });
    });

    it('removes a visible table header and restores the complete table on undo', async () => {
        const { commands, injector, table } = await createTableTestBed({ startRow: 0, endRow: 9, startColumn: 1, endColumn: 2 });
        injector.get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.ROW_FILTERED, {
            handler: (_filtered, location) => location.row === 2,
        });
        expect(await commands.executeCommand(SetSheetTableFilterCommand.id, {
            unitId,
            subUnitId,
            tableId: 'table',
            column: 0,
            tableFilter: { filterType: TableColumnFilterTypeEnum.manual, values: ['Region'], isAllSelected: true },
        })).toBe(true);
        const before = table();
        expect(await commands.executeCommand(RemoveRowCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 19 },
        })).toBe(true);
        expect(injector.get(TableManager).getTable(unitId, 'table')).toBeUndefined();
        await commands.executeCommand(UndoCommand.id);
        expect(table()).toEqual(before);
        await commands.executeCommand(RedoCommand.id);
        expect(injector.get(TableManager).getTable(unitId, 'table')).toBeUndefined();
    });

    it.each([
        { command: InsertColCommand, start: 4 },
        { command: RemoveColCommand, start: 2 },
    ])('preserves table column identity when $command.id shifts the table', async ({ command, start }) => {
        const { commands, table } = await createTableTestBed({ startRow: 0, endRow: 3, startColumn: 3, endColumn: 4 });
        const columns = table().columns;
        const expectTableAt = (startColumn: number) => {
            expect(table()).toMatchObject({ range: { startColumn, endColumn: startColumn + 1 }, columns });
        };

        expect(await commands.executeCommand(command.id, {
            unitId,
            subUnitId,
            direction: Direction.LEFT,
            range: { startRow: 0, endRow: 19, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        expectTableAt(start);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expectTableAt(3);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expectTableAt(start);
    });

    it('leaves the table unchanged for unrelated commands and moves it after a row insertion mutation', async () => {
        const range = { startRow: 5, endRow: 10, startColumn: 1, endColumn: 2 };
        const { commands, injector, table } = await createTableTestBed(range);
        const interceptor = injector.get(SheetInterceptorService);
        const before = table();

        expect(interceptor.onCommandExecute({ id: 'unknown.command' })).toMatchObject({ redos: [], undos: [] });
        expect(table()).toEqual(before);

        expect(commands.syncExecuteCommand(InsertRowMutation.id, {
            unitId,
            subUnitId,
            range: { startRow: 1, endRow: 2, startColumn: 0, endColumn: 19 },
        })).toBe(true);
        expect(table()).toEqual({ ...before, range: { ...range, startRow: 7, endRow: 12 } });
    });

    it('updates and restores structured references when deleting the first table column', async () => {
        const { commands, table, worksheet } = await createTableTestBed({ startRow: 0, endRow: 5, startColumn: 1, endColumn: 2 });
        const expression = '=SUM(Orders[Region],Orders[Sales])';
        expect(await commands.executeCommand(SetRangeValuesCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 7, endRow: 7, startColumn: 5, endColumn: 5 },
            value: { f: expression },
        })).toBe(true);
        const before = table();

        expect(await commands.executeCommand(RemoveColCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 0, endRow: 19, startColumn: 1, endColumn: 1 },
        })).toBe(true);
        expect(table().columns).toEqual(before.columns.slice(1));
        expect(worksheet.getCellRaw(7, 4)?.f).toBe('=SUM(#REF!,Orders[Sales])');

        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(table()).toEqual(before);
        expect(worksheet.getCellRaw(7, 5)?.f).toBe(expression);

        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(table().columns).toEqual(before.columns.slice(1));
        expect(worksheet.getCellRaw(7, 4)?.f).toBe('=SUM(#REF!,Orders[Sales])');
    });
});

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

import type { ICellData, IRange, IWorkbookData, Workbook } from '@univerjs/core';
import {
    CanceledError,
    ICommandService,
    IPermissionService,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleType,
    MAX_COLUMN_COUNT,
    MAX_ROW_COUNT,
    RedoCommand,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    MoveRangeCommand,
    MoveRangeMutation,
    SetRangeValuesMutation,
    SetWorksheetColumnCountMutation,
    SetWorksheetRowCountMutation,
    SheetInterceptorService,
    SheetsSelectionsService,
    WorksheetEditPermission,
} from '@univerjs/sheets';
import { describe, expect, it, onTestFinished } from 'vitest';
import enUS from '../../../locale/en-US';
import { TableManager } from '../../../models/table-manager';
import { UniverSheetsTablePlugin } from '../../../plugin';
import { AddSheetTableMutation } from '../../mutations/add-sheet-table.mutation';
import { SetSheetTableMutation } from '../../mutations/set-sheet-table.mutation';
import {
    SheetTableInsertColCommand,
    SheetTableInsertColumnAtCommand,
    SheetTableInsertRowAtCommand,
    SheetTableInsertRowCommand,
    SheetTableRemoveColCommand,
    SheetTableRemoveColumnAtCommand,
    SheetTableRemoveRowCommand,
} from '../sheet-table-row-col.command';

const sheet = { unitId: 'book', subUnitId: 'sheet' };
const target = { ...sheet, tableId: 'orders' };
const original = { startRow: 1, endRow: 3, startColumn: 1, endColumn: 3 };

function setup(range = original, mergeData: IRange[] = []) {
    const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: enUS } });
    onTestFinished(() => univer.dispose());
    univer.registerPlugin(UniverSheetsTablePlugin);
    const book = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
        id: sheet.unitId,
        sheetOrder: ['sheet', 'other'],
        sheets: {
            sheet: {
                id: 'sheet',
                name: 'Sheet',
                rowCount: 10,
                columnCount: 10,
                mergeData,
                cellData: {
                    1: { 1: { v: 'Product' }, 2: { v: 'Cost' }, 3: { v: 'Qty' } },
                    2: { 1: { v: 'Pen' }, 2: { v: 35 }, 3: { v: 5 } },
                    3: { 1: { v: 'Paper' }, 2: { v: 50 }, 3: { v: 8 } },
                    8: { 9: { v: 'J9' } },
                    9: { 0: { v: 'A10' } },
                },
            },
            other: { id: 'other', name: 'Other', rowCount: 10, columnCount: 10 },
        },
    });
    const injector = univer.__getInjector();
    injector.get(IUniverInstanceService).focusUnit(sheet.unitId);
    const commands = injector.get(ICommandService);
    const history = injector.get(IUndoRedoService);
    const worksheet = book.getActiveSheet();
    const run = (id: string, params?: object) => commands.syncExecuteCommand(id, params);
    expect(run(AddSheetTableMutation.id, { ...target, name: 'Orders', range, header: ['Product', 'Cost', 'Qty'] })).toBe(true);
    const table = injector.get(TableManager).getTableById(sheet.unitId, target.tableId)!;
    const select = (...ranges: IRange[]) => injector.get(SheetsSelectionsService).setSelections(
        sheet.unitId,
        sheet.subUnitId,
        ranges.map((range) => ({ range, primary: null, style: null }))
    );
    const seed = (row: number, col: number, cell: ICellData) => {
        expect(run(SetRangeValuesMutation.id, { ...sheet, cellValue: { [row]: { [col]: cell } } })).toBe(true);
    };
    const cell = (row: number, col: number) => worksheet.getCellRaw(row, col);
    return { book, injector, commands, history, worksheet, table, select, seed, cell, run };
}

describe('table insertion', () => {
    it.each([
        { command: SheetTableInsertRowCommand, row: true },
        { command: SheetTableInsertRowAtCommand, row: true },
        { command: SheetTableInsertColCommand, row: false },
        { command: SheetTableInsertColumnAtCommand, row: false },
    ])('moves only the affected strip and grows by the shortfall for $command.id', ({ command, row }) => {
        const { table, select, seed, cell, worksheet, run, history } = setup();
        select({ startRow: 2, endRow: 3, startColumn: 2, endColumn: 3 });
        const tail = (index: number) => row ? cell(index, 2) : cell(2, index);
        seed(row ? 8 : 2, row ? 2 : 8, { v: 0 });
        const size = () => [worksheet.getRowCount(), worksheet.getColumnCount()];
        const checkInserted = () => {
            expect(size()).toEqual(row ? [11, 10] : [10, 11]);
            expect(table.getRange()).toEqual(row ? { ...original, endRow: 5 } : { ...original, endColumn: 5 });
            expect(tail(2)?.v).toBeUndefined();
            expect(tail(4)?.v).toBe(35);
            expect(tail(8)?.v).toBeUndefined();
            expect(tail(10)?.v).toBe(0);
            expect(cell(9, 0)?.v).toBe('A10');
            expect(cell(8, 9)?.v).toBe('J9');
        };
        expect(run(command.id, { ...target, index: 2, count: 2 })).toBe(true);
        checkInserted();
        const countId = row ? SetWorksheetRowCountMutation.id : SetWorksheetColumnCountMutation.id;
        const item = history.pitchTopUndoElement()!;
        expect(item.redoMutations.map(({ id }) => id)).toEqual([countId, SetSheetTableMutation.id, MoveRangeMutation.id]);
        expect(item.undoMutations[item.undoMutations.length - 1].id).toBe(countId);

        expect(run(UndoCommand.id)).toBe(true);
        expect(size()).toEqual([10, 10]);
        expect(table.getRange()).toEqual(original);
        expect(tail(2)?.v).toBe(35);
        expect(tail(8)?.v).toBe(0);
        expect(tail(10)?.v).toBeUndefined();
        expect(history.pitchTopUndoElement()).toBeFalsy();
        expect(run(RedoCommand.id)).toBe(true);
        checkInserted();
    });

    it.each([true, false])('ignores unrelated edge cells when the last moved cell fits (rows=%s)', (row) => {
        const { worksheet, seed, cell, select, run, history } = setup();
        select({ startRow: 3, endRow: 3, startColumn: 2, endColumn: 2 });
        seed(row ? 8 : 1, row ? 2 : 8, { f: '=""' });
        expect(run(row ? SheetTableInsertRowCommand.id : SheetTableInsertColCommand.id)).toBe(true);
        expect(worksheet.getRowCount()).toBe(10);
        expect(worksheet.getColumnCount()).toBe(10);
        expect(cell(row ? 9 : 1, row ? 2 : 9)?.f).toBe('=""');
        expect(cell(9, 0)?.v).toBe('A10');
        expect(cell(8, 9)?.v).toBe('J9');
        expect(history.pitchTopUndoElement()!.redoMutations.map(({ id }) => id))
            .toEqual([SetSheetTableMutation.id, MoveRangeMutation.id]);
    });

    it.each([true, false])('makes room for a blank table tail at the worksheet boundary (rows=%s)', (row) => {
        const range = row ? { ...original, endRow: 9 } : { ...original, endColumn: 9 };
        const { worksheet, table, run, history } = setup(range);
        const size = () => row ? worksheet.getRowCount() : worksheet.getColumnCount();
        const end = () => row ? table.getRange().endRow : table.getRange().endColumn;
        const command = row ? SheetTableInsertRowAtCommand : SheetTableInsertColumnAtCommand;
        expect(run(command.id, { ...target, index: 10 })).toBe(true);
        expect([size(), end()]).toEqual([11, 10]);
        expect(history.pitchTopUndoElement()!.redoMutations.some(({ id }) => id === MoveRangeMutation.id)).toBe(false);
        expect(run(UndoCommand.id)).toBe(true);
        expect([size(), end()]).toEqual([10, 9]);
        expect(run(RedoCommand.id)).toBe(true);
        expect([size(), end()]).toEqual([11, 10]);
    });

    it('inserts after the last table row and moves a formula beyond a gap on the targeted sheet', () => {
        const { book, worksheet, run, seed, cell } = setup();
        seed(9, 3, { f: '=""' });
        book.setActiveSheet(book.getSheetBySheetId('other')!);
        expect(run(SheetTableInsertRowAtCommand.id, { ...target, index: 4, count: 3 })).toBe(true);
        expect(book.getActiveSheet().getRowCount()).toBe(10);
        expect(worksheet.getRowCount()).toBe(13);
        expect(cell(12, 3)?.f).toBe('=""');
        expect(cell(9, 3)?.f).toBeUndefined();
        expect(run(UndoCommand.id)).toBe(true);
        expect(cell(9, 3)?.f).toBe('=""');
        expect(worksheet.getRowCount()).toBe(10);
    });

    it.each([1, 4])('shifts a styled header-row cell for insertion at column %i', (index) => {
        const { worksheet, run, seed, cell, table } = setup();
        seed(1, 9, { s: { bl: 1 } });
        const columns = table.toJSON().columns;
        expect(run(SheetTableInsertColumnAtCommand.id, { ...target, index })).toBe(true);
        expect(worksheet.getColumnCount()).toBe(11);
        expect(worksheet.getComposedCellStyle(1, 10).bl).toBe(1);
        expect(cell(1, index === 1 ? 2 : 1)?.v).toBe('Product');
        expect(run(UndoCommand.id)).toBe(true);
        expect(worksheet.getColumnCount()).toBe(10);
        expect(worksheet.getComposedCellStyle(1, 9).bl).toBe(1);
        expect(table.toJSON().columns).toEqual(columns);
    });

    it('rejects missing targets, invalid selections and out-of-range insertions without writes', () => {
        const { run, select, history, table } = setup();
        select(original, original);
        expect(run(SheetTableInsertRowCommand.id)).toBe(false);
        select({ startRow: 5, endRow: 5, startColumn: 1, endColumn: 2 });
        expect(run(SheetTableInsertColCommand.id)).toBe(false);
        for (const command of [SheetTableInsertRowAtCommand, SheetTableInsertColumnAtCommand]) {
            expect(run(command.id)).toBe(false);
            for (const params of [
                { tableId: 'missing' },
                { subUnitId: 'other' },
                { unitId: 'missing' },
                { index: 5 },
                { index: 1.5 },
                { count: 0 },
                { count: -1 },
                { count: 1.5 },
            ]) {
                expect(run(command.id, { ...target, index: 2, ...params })).toBe(false);
            }
        }
        expect(run(SheetTableInsertRowAtCommand.id, { ...target, index: 1 })).toBe(false);
        expect(run(SheetTableInsertRowAtCommand.id, { ...target, index: 2, count: MAX_ROW_COUNT })).toBe(false);
        expect(run(SheetTableInsertColumnAtCommand.id, { ...target, index: 2, count: MAX_COLUMN_COUNT })).toBe(false);
        expect(history.pitchTopUndoElement()).toBeFalsy();
        expect(table.getRange()).toEqual(original);
    });

    it('checks permissions and the move destination before growing the sheet', () => {
        const { run, seed, injector, worksheet, table, history, cell } = setup(original, [
            { startRow: 8, endRow: 8, startColumn: 3, endColumn: 4 },
        ]);
        seed(9, 2, { v: 25 });
        const permissions = injector.get(IPermissionService);
        const point = new WorksheetEditPermission(sheet.unitId, sheet.subUnitId);
        permissions.updatePermissionPoint(point.id, false);
        expect(run(SheetTableInsertColumnAtCommand.id, { ...target, index: 2 })).toBe(false);
        permissions.updatePermissionPoint(point.id, true);
        expect(run(SheetTableInsertRowAtCommand.id, { ...target, index: 2 })).toBe(false);
        expect(table.getRange()).toEqual(original);
        expect(worksheet.getRowCount()).toBe(10);
        expect(cell(9, 2)?.v).toBe(25);
        expect(history.pitchTopUndoElement()).toBeFalsy();
    });

    it('preflights move extensions before growing and allows retry after a rejected resize', () => {
        const { injector, commands, worksheet, table, history, run, seed, cell } = setup();
        seed(9, 2, { v: 25 });
        const extension = injector.get(SheetInterceptorService).interceptCommand({
            getMutations: ({ id }) => ({
                redos: id === MoveRangeCommand.id ? [{ id: 'test.unregistered', params: {} }] : [],
                undos: [],
            }),
        });
        const insert = () => run(SheetTableInsertRowAtCommand.id, { ...target, index: 2 });
        expect(insert()).toBe(false);
        extension.dispose();
        const listener = commands.beforeCommandExecuted(({ id }) => {
            if (id === SetWorksheetRowCountMutation.id) throw new CanceledError();
        });
        expect(insert()).toBe(false);
        listener.dispose();
        expect(worksheet.getRowCount()).toBe(10);
        expect(table.getRange()).toEqual(original);
        expect(cell(9, 2)?.v).toBe(25);
        expect(history.pitchTopUndoElement()).toBeFalsy();
        expect(insert()).toBe(true);
        expect(cell(10, 2)?.v).toBe(25);
    });
});

describe('table removal', () => {
    it('requires parameters and a valid selection', () => {
        const { run, select, history } = setup();
        select({ startRow: 6, endRow: 6, startColumn: 1, endColumn: 1 });
        for (const command of [SheetTableRemoveRowCommand, SheetTableRemoveColCommand]) {
            expect(run(command.id)).toBe(false);
            expect(run(command.id, target)).toBe(false);
        }
        expect(history.pitchTopUndoElement()).toBeFalsy();
    });

    it('shrinks the table and moves the trailing rows', () => {
        const { select, cell, run, table, seed } = setup();
        seed(6, 2, { v: 42 });
        select({ ...original, startRow: 2, endRow: 2 });
        expect(run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        expect(table.getRange()).toEqual({ ...original, endRow: 2 });
        expect(cell(2, 2)?.v).toBe(50);
        expect(cell(5, 2)?.v).toBe(42);
        expect(run(UndoCommand.id)).toBe(true);
        expect(table.getRange()).toEqual(original);
        expect(cell(6, 2)?.v).toBe(42);
    });

    it.each([SheetTableRemoveColCommand, SheetTableRemoveColumnAtCommand])(
        'notifies interceptors, shifts trailing cells and restores field metadata for $id',
        ({ id }) => {
            const { injector, table, select, run, seed, cell } = setup();
            const columns = table.toJSON().columns;
            seed(2, 8, { v: 42 });
            select({ ...original, startColumn: 2, endColumn: 2 });
            const seen: unknown[] = [];
            injector.get(SheetInterceptorService).interceptCommand({
                getMutations(command) {
                    if (command.id === id) seen.push(command.params);
                    return { redos: [], undos: [] };
                },
            });
            expect(run(id, { ...target, index: 2, count: 1 })).toBe(true);
            expect(seen).toEqual([expect.objectContaining({ tableName: 'Orders', removedColumnNames: ['Cost'] })]);
            expect(table.getRange()).toEqual({ ...original, endColumn: 2 });
            expect(cell(2, 2)?.v).toBe(5);
            expect(cell(2, 7)?.v).toBe(42);
            expect(run(UndoCommand.id)).toBe(true);
            expect(table.toJSON().columns).toEqual(columns);
            expect(cell(2, 2)?.v).toBe(35);
            expect(cell(2, 8)?.v).toBe(42);
        }
    );
});

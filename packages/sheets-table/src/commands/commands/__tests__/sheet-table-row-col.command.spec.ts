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
    cellToRange,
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
    AddRangeProtectionMutation,
    EditStateEnum,
    MoveRangeCommand,
    MoveRangeMutation,
    RangeProtectionPermissionEditPoint,
    SetColHiddenMutation,
    SetRangeValuesMutation,
    SetWorksheetColumnCountMutation,
    SetWorksheetRowCountMutation,
    SheetInterceptorService,
    SheetsSelectionsService,
    ViewStateEnum,
    WorksheetEditPermission,
} from '@univerjs/sheets';
import { describe, expect, it, onTestFinished } from 'vitest';
import type { ITableRangeEditBatch } from '../../../services/table-range.service';
import enUS from '../../../locale/en-US';
import { TableManager } from '../../../models/table-manager';
import { UniverSheetsTablePlugin } from '../../../plugin';
import { TABLE_RANGE_EDIT_INTERCEPT_ID, TableRangeService } from '../../../services/table-range.service';
import { AddSheetTableMutation } from '../../mutations/add-sheet-table.mutation';
import { SetSheetTableMutation } from '../../mutations/set-sheet-table.mutation';
import { SetSheetTableCommand } from '../set-sheet-table.command';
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

    it.each([true, false])('moves the entire edge merge including its empty tail (rows=%s)', (row) => {
        const merge = row
            ? { startRow: 8, endRow: 9, startColumn: 2, endColumn: 2 }
            : { startRow: 2, endRow: 2, startColumn: 8, endColumn: 9 };
        const { worksheet, table, seed, cell, run } = setup(original, [merge]);
        seed(merge.startRow, merge.startColumn, { v: 'edge' });
        const moved = row ? { ...merge, startRow: 9, endRow: 10 } : { ...merge, startColumn: 9, endColumn: 10 };
        const check = (expected: IRange, size: number) => {
            expect(row ? worksheet.getRowCount() : worksheet.getColumnCount()).toBe(size);
            expect(worksheet.getMergeData()).toEqual([expected]);
            expect(cell(expected.startRow, expected.startColumn)?.v).toBe('edge');
        };
        const command = row ? SheetTableInsertRowAtCommand : SheetTableInsertColumnAtCommand;
        expect(run(command.id, { ...target, index: row ? 2 : 1 })).toBe(true);
        check(moved, 11);
        expect(table.getRange()).toEqual(row ? { ...original, endRow: 4 } : { ...original, endColumn: 4 });
        expect(run(UndoCommand.id)).toBe(true);
        check(merge, 10);
        expect(table.getRange()).toEqual(original);
        expect(run(RedoCommand.id)).toBe(true);
        check(moved, 11);
    });

    it('preserves an empty merge that would otherwise be overwritten by the move', () => {
        const merge = { startRow: 9, endRow: 9, startColumn: 2, endColumn: 3 };
        const { worksheet, select, run, seed, cell } = setup(original, [merge]);
        seed(8, 2, { v: 'edge' });
        select({ ...original, startRow: 3 });
        expect(run(SheetTableInsertRowCommand.id)).toBe(true);
        expect(worksheet.getRowCount()).toBe(11);
        expect(worksheet.getMergeData()).toEqual([{ ...merge, startRow: 10, endRow: 10 }]);
        expect(cell(9, 2)?.v).toBe('edge');
    });

    it.each([true, false])('moves a second table with an empty tail as a whole (rows=%s)', (row) => {
        const { worksheet, injector, table, select, run, seed, cell } = setup();
        const range = row
            ? { ...original, startRow: 6, endRow: 9 }
            : { ...original, startColumn: 6, endColumn: 9 };
        const moved = row ? { ...range, startRow: 7, endRow: 10 } : { ...range, startColumn: 7, endColumn: 10 };
        const header = row ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
        seed(range.startRow, range.startColumn, { v: 'A' });
        seed(row ? 8 : 2, row ? 2 : 8, { v: 'last' });
        expect(run(AddSheetTableMutation.id, { ...sheet, tableId: 'peer', name: 'Peer', range, header })).toBe(true);
        const peer = injector.get(TableManager).getTableById(sheet.unitId, 'peer')!;
        const check = (expected: IRange, size: number) => {
            expect(row ? worksheet.getRowCount() : worksheet.getColumnCount()).toBe(size);
            expect(peer.getRange()).toEqual(expected);
            expect(cell(expected.startRow, expected.startColumn)?.v).toBe('A');
            expect(cell(expected.endRow - 1, expected.endColumn - 1)?.v).toBe('last');
        };
        select({ ...original, startRow: 3, endColumn: 1 });
        expect(run(row ? SheetTableInsertRowCommand.id : SheetTableInsertColCommand.id)).toBe(true);
        check(moved, 11);
        expect(table.getRange()).toEqual(row ? { ...original, endRow: 4 } : { ...original, endColumn: 4 });
        expect(run(UndoCommand.id)).toBe(true);
        check(range, 10);
        expect(run(RedoCommand.id)).toBe(true);
        check(moved, 11);
    });

    it.each([
        { row: true, merge: false },
        { row: false, merge: false },
        { row: true, merge: true },
        { row: false, merge: true },
    ])('refuses to split a table or merge before resizing (rows=$row, merge=$merge)', ({ row, merge }) => {
        const range = row
            ? { startRow: 4, endRow: 5, startColumn: 3, endColumn: 5 }
            : { startRow: 3, endRow: 5, startColumn: 4, endColumn: 6 };
        const { worksheet, table, run, seed, cell, history, commands } = setup(original, merge ? [range] : []);
        if (!merge) {
            expect(run(AddSheetTableMutation.id, { ...sheet, tableId: 'peer', name: 'Peer', range, header: ['A', 'B', 'C'] })).toBe(true);
        }
        seed(row ? 9 : 2, row ? 2 : 9, { v: 'edge' });
        const writes: string[] = [];
        commands.onMutationExecutedForCollab(({ id }) => writes.push(id));
        const command = row ? SheetTableInsertRowAtCommand : SheetTableInsertColumnAtCommand;
        // The destination starts beyond the partial overlap, so a destination-only check cannot catch it.
        expect(run(command.id, { ...target, index: 2, count: 5 })).toBe(false);
        expect(writes).toEqual([]);
        expect(history.pitchTopUndoElement()).toBeFalsy();
        expect(table.getRange()).toEqual(original);
        expect(row ? worksheet.getRowCount() : worksheet.getColumnCount()).toBe(10);
        expect(cell(row ? 9 : 2, row ? 2 : 9)?.v).toBe('edge');
    });

    it.each([true, false])('checks permissions from the insertion point through the destination (rows=%s)', (row) => {
        const { injector, run, history, select, cell } = setup();
        const lock = (permissionId: string, range: IRange) => {
            const point = new RangeProtectionPermissionEditPoint(sheet.unitId, sheet.subUnitId, permissionId);
            expect(run(AddRangeProtectionMutation.id, {
                ...sheet,
                rules: [{
                    ...sheet,
                    id: permissionId,
                    permissionId,
                    ranges: [range],
                    unitType: point.type,
                    viewState: ViewStateEnum.OthersCanView,
                    editState: EditStateEnum.OnlyMe,
                }],
            })).toBe(true);
            injector.get(IPermissionService).updatePermissionPoint(point.id, false);
        };
        lock('prefix', row ? { ...original, endRow: 1 } : { ...original, endColumn: 1 });
        select({ startRow: 3, endRow: 3, startColumn: 3, endColumn: 3 });
        expect(run(row ? SheetTableInsertRowCommand.id : SheetTableInsertColCommand.id)).toBe(true);
        expect(cell(row ? 4 : 3, row ? 3 : 4)?.v).toBe(8);
        expect(run(UndoCommand.id)).toBe(true);
        const command = row ? SheetTableInsertRowAtCommand : SheetTableInsertColumnAtCommand;
        lock('destination', row ? { ...original, startRow: 4, endRow: 4 } : { ...original, startColumn: 4, endColumn: 4 });
        expect(run(command.id, { ...target, index: 3 })).toBe(false);
        expect(history.pitchTopUndoElement()).toBeFalsy();
        expect(cell(3, 3)?.v).toBe(8);
    });

    it('uses the visible table edges for Tab and leaves the selection alone for manual insertion', () => {
        const merge = { startRow: 4, endRow: 4, startColumn: 2, endColumn: 3 };
        const { injector, run, select } = setup(original, [merge]);
        expect(run(SetColHiddenMutation.id, { ...sheet, ranges: [cellToRange(0, 1), cellToRange(0, 3)] })).toBe(true);
        const selections = injector.get(SheetsSelectionsService);
        const origin = cellToRange(3, 2);
        select(origin);
        expect(run(SheetTableInsertRowAtCommand.id, { ...target, index: 4, fromTab: true })).toBe(true);
        expect(selections.getCurrentLastSelection()?.primary).toMatchObject({ ...cellToRange(4, 2), isMerged: false });
        expect(run(UndoCommand.id)).toBe(true);
        expect(selections.getCurrentLastSelection()?.range).toMatchObject(origin);
        expect(run(SheetTableInsertRowAtCommand.id, { ...target, index: 4 })).toBe(true);
        expect(selections.getCurrentLastSelection()?.range).toMatchObject(origin);
    });

    it.each([true, false])('uses the same calculated columns when appending with fromTab=%s', (fromTab) => {
        const { table, seed, cell, run, worksheet } = setup();
        expect(run(SetSheetTableCommand.id, {
            ...target,
            calculatedColumn: { columnId: table.getTableColumnByIndex(2)!.id, formula: '=C3*2' },
        })).toBe(true);
        seed(2, 2, { f: '=1', s: { n: { pattern: '0.00' } } });
        seed(3, 2, { f: '=1', s: { n: { pattern: '0.00' } } });
        seed(4, 0, { v: 'outside' });
        seed(6, 1, { v: 'below' });
        expect(run(SheetTableInsertRowAtCommand.id, { ...target, index: 4, fromTab })).toBe(true);
        expect(table.getRange().endRow).toBe(4);
        expect(cell(4, 3)?.f).toBe('=C5*2');
        expect(cell(4, 2)?.f).toBeFalsy();
        expect(worksheet.getComposedCellStyle(4, 2).n).toBeUndefined();
        expect(cell(4, 0)?.v).toBe('outside');
        expect(cell(fromTab ? 6 : 7, 1)?.v).toBe('below');
        expect(run(UndoCommand.id)).toBe(true);
        expect(table.getRange()).toEqual(original);
        expect(cell(6, 1)?.v).toBe('below');
        expect(run(RedoCommand.id)).toBe(true);
        expect(cell(4, 3)?.f).toBe('=C5*2');
    });

    it.each([{ v: 0 }, { f: '=""' }])('shifts the entire strip when the next row contains %o', (value) => {
        const { seed, run, cell } = setup();
        seed(4, 3, value);
        seed(6, 1, { v: 'below' });
        expect(run(SheetTableInsertRowAtCommand.id, { ...target, index: 4, fromTab: true })).toBe(true);
        expect(cell(5, 3)).toMatchObject(value);
        expect(cell(7, 1)?.v).toBe('below');
        expect(run(UndoCommand.id)).toBe(true);
        expect(cell(4, 3)).toMatchObject(value);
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
        expect(run(SheetTableInsertRowAtCommand.id, { ...target, index: 3, fromTab: true })).toBe(false);
        expect(run(SheetTableInsertRowAtCommand.id, { ...target, index: 4, count: 2, fromTab: true })).toBe(false);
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

describe('table row limits, neighboring tables, and range edit events', () => {
    it('keeps a blank placeholder row when deleting all data rows, preserves styles and formula templates, and restores on undo', () => {
        const { select, run, table, seed, cell, history } = setup();
        // Table is B2:D4 (header row 1, data rows 2..3). Seed below-table row 5 and style + formula template.
        seed(2, 2, { v: 35, s: { bl: 1 } });
        seed(5, 2, { v: 'Below' });
        table.getTableColumnByIndex(2)!.formula = '=C3*2';

        select({ startRow: 2, endRow: 3, startColumn: 1, endColumn: 3 });
        expect(run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        // Shrinks from B2:D4 to B2:D3 (keeps row 2 as blank placeholder), pulls row 5 up to row 4.
        expect(table.getRange()).toEqual({ startRow: 1, endRow: 2, startColumn: 1, endColumn: 3 });
        expect(cell(2, 1)?.v ?? null).toBeNull();
        expect(cell(2, 2)?.v ?? null).toBeNull();
        expect(cell(2, 2)?.s).toBeTruthy();
        expect(cell(2, 3)?.f ?? null).toBeNull();
        expect(cell(4, 2)?.v).toBe('Below');
        expect(table.getTableColumnByIndex(2)!.formula).toBe('=C3*2');

        // Deleting the already-blank sole placeholder row is a no-op with no new undo entry.
        const undosBefore = history.getUndoRedoStatus(sheet.unitId).undos;
        select({ startRow: 2, endRow: 2, startColumn: 1, endColumn: 3 });
        expect(run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        expect(table.getRange()).toEqual({ startRow: 1, endRow: 2, startColumn: 1, endColumn: 3 });
        expect(history.getUndoRedoStatus(sheet.unitId).undos).toBe(undosBefore);

        // Writing into the sole row and deleting it clears content in place with undo support.
        seed(2, 1, { v: 'NewItem' });
        expect(run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        expect(cell(2, 1)?.v ?? null).toBeNull();
        expect(history.getUndoRedoStatus(sheet.unitId).undos).toBe(undosBefore + 1);

        expect(run(UndoCommand.id)).toBe(true);
        expect(cell(2, 1)?.v).toBe('NewItem');

        // Undo the original all-data-row removal: full range, values, and below-table cell restored.
        expect(run(UndoCommand.id)).toBe(true);
        expect(table.getRange()).toEqual(original);
        expect(cell(2, 2)?.v).toBe(35);
        expect(cell(3, 2)?.v).toBe(50);
        expect(cell(5, 2)?.v).toBe('Below');
    });

    it('keeps a blank placeholder row and shifts the footer up when deleting all data rows of a table with footer', () => {
        const rangeWithFooter = { startRow: 1, endRow: 4, startColumn: 1, endColumn: 3 };
        const { select, run, table, seed, cell, commands } = setup(rangeWithFooter);
        expect(commands.syncExecuteCommand(SetSheetTableCommand.id, { ...target, options: { showFooter: true } })).toBe(true);
        seed(4, 1, { v: 'Total' });
        seed(4, 2, { v: 85 });

        select({ startRow: 2, endRow: 3, startColumn: 1, endColumn: 3 });
        expect(run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        expect(table.getRange()).toEqual({ startRow: 1, endRow: 3, startColumn: 1, endColumn: 3 });
        expect(table.getValidDataRange()).toEqual({ startRow: 2, endRow: 2, startColumn: 1, endColumn: 3 });
        expect(cell(2, 1)?.v ?? null).toBeNull();
        expect(cell(3, 1)?.v).toBe('Total');
        expect(cell(3, 2)?.v).toBe(85);

        expect(run(UndoCommand.id)).toBe(true);
        expect(table.getRange()).toEqual(rangeWithFooter);
        expect(cell(4, 1)?.v).toBe('Total');
        expect(cell(4, 2)?.v).toBe(85);
    });

    it('preserves a single blank row when deleting the sole data row of a headerless table', () => {
        const { select, run, table, seed, cell, commands } = setup({ startRow: 1, endRow: 1, startColumn: 1, endColumn: 3 });
        // Turn off header directly on a 2-row table first so AddSheetTable passes, then test 1-row headerless table.
        expect(table.getRange()).toEqual({ startRow: 1, endRow: 1, startColumn: 1, endColumn: 3 });
        table.setShowHeader(false);
        seed(1, 1, { v: 'Solo' });

        select({ startRow: 1, endRow: 1, startColumn: 1, endColumn: 3 });
        expect(run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        expect(table.getRange()).toEqual({ startRow: 1, endRow: 1, startColumn: 1, endColumn: 3 });
        expect(cell(1, 1)?.v ?? null).toBeNull();

        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(cell(1, 1)?.v).toBe('Solo');
    });

    it('rejects table row removal when a partially intersecting table, merge, or protected cell sits below', () => {
        // 1) Partially intersecting neighbor table below (table B2:D4, neighbor C6:E7)
        const env1 = setup();
        env1.injector.get(TableManager).addTable(sheet.unitId, sheet.subUnitId, 'Neighbor', { startRow: 5, endRow: 6, startColumn: 2, endColumn: 4 }, ['N1', 'N2', 'N3'], 'neighbor');
        env1.seed(5, 2, { v: 'N1' });
        env1.seed(5, 4, { v: 'N3' });
        env1.select({ startRow: 3, endRow: 3, startColumn: 1, endColumn: 3 });
        expect(env1.run(SheetTableRemoveRowCommand.id, target)).toBe(false);
        expect(env1.table.getRange()).toEqual(original);
        expect(env1.cell(5, 2)?.v).toBe('N1');
        expect(env1.history.pitchTopUndoElement()).toBeFalsy();

        // 2) Partially intersecting merge below (cols 2..4 vs table cols 1..3)
        const env2 = setup(original, [{ startRow: 6, endRow: 6, startColumn: 2, endColumn: 4 }]);
        env2.select({ startRow: 2, endRow: 3, startColumn: 1, endColumn: 3 });
        expect(env2.run(SheetTableRemoveRowCommand.id, target)).toBe(false);
        expect(env2.table.getRange()).toEqual(original);
        expect(env2.history.pitchTopUndoElement()).toBeFalsy();

        // 3) Protected range below
        const env3 = setup();
        env3.seed(6, 2, { v: 'Protected' });
        expect(env3.commands.syncExecuteCommand(AddRangeProtectionMutation.id, {
            unitId: sheet.unitId,
            subUnitId: sheet.subUnitId,
            rules: [{
                permissionId: 'perm-below',
                id: 'rule-below',
                ranges: [{ startRow: 6, endRow: 6, startColumn: 2, endColumn: 2 }],
                editState: EditStateEnum.OnlyMe,
                viewState: ViewStateEnum.OthersCanView,
            }],
        })).toBe(true);
        env3.injector.get(IPermissionService).updatePermissionPoint(
            new RangeProtectionPermissionEditPoint(sheet.unitId, sheet.subUnitId, 'perm-below').id,
            false
        );
        env3.select({ startRow: 2, endRow: 2, startColumn: 1, endColumn: 3 });
        expect(env3.run(SheetTableRemoveRowCommand.id, target)).toBe(false);
        expect(env3.table.getRange()).toEqual(original);
        expect(env3.cell(6, 2)?.v).toBe('Protected');
    });

    it('moves a fully contained neighbor table below cleanly on row removal and restores both on undo', () => {
        const env = setup();
        const neighborRange = { startRow: 5, endRow: 6, startColumn: 1, endColumn: 3 };
        const manager = env.injector.get(TableManager);
        manager.addTable(sheet.unitId, sheet.subUnitId, 'Neighbor', neighborRange, ['N1', 'N2', 'N3'], 'neighbor');
        env.seed(5, 1, { v: 'N1' });
        env.seed(6, 1, { v: 'RowA' });

        env.select({ startRow: 2, endRow: 2, startColumn: 1, endColumn: 3 });
        expect(env.run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        expect(env.table.getRange()).toEqual({ ...original, endRow: 2 });
        expect(manager.getTableById(sheet.unitId, 'neighbor')!.getRange()).toEqual({ startRow: 4, endRow: 5, startColumn: 1, endColumn: 3 });
        expect(env.cell(4, 1)?.v).toBe('N1');
        expect(env.cell(5, 1)?.v).toBe('RowA');

        expect(env.run(UndoCommand.id)).toBe(true);
        expect(env.table.getRange()).toEqual(original);
        expect(manager.getTableById(sheet.unitId, 'neighbor')!.getRange()).toEqual(neighborRange);
        expect(env.cell(5, 1)?.v).toBe('N1');
        expect(env.cell(6, 1)?.v).toBe('RowA');
    });

    it('preserves filtered-out hidden records when deleting all visible data rows and restores on undo', () => {
        const tall = { startRow: 1, endRow: 5, startColumn: 1, endColumn: 3 };
        const env = setup(tall);
        env.seed(2, 1, { v: 'Vis1' });
        env.seed(3, 1, { v: 'Hidden1' });
        env.seed(4, 1, { v: 'Vis2' });
        env.seed(5, 1, { v: 'Hidden2' });
        env.table.getTableFilters().setFilterOutRows(new Set([3, 5]));
        // Refresh TableFilterController cache by triggering filter event or intercepting via table filter.
        env.injector.get(TableManager).addFilter(sheet.unitId, target.tableId, 0, undefined);
        env.table.getTableFilters().setFilterOutRows(new Set([3, 5]));
        // Register row-filtered interceptor mirroring active table filter on rows 3 and 5.
        const disp = env.injector.get(SheetInterceptorService).interceptRowFiltered({
            handler: (filtered, location, next) => filtered || location.row === 3 || location.row === 5 || next(false),
        });
        onTestFinished(() => disp.dispose());

        env.select({ startRow: 2, endRow: 5, startColumn: 1, endColumn: 3 });
        expect(env.run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        expect(env.table.getRange()).toEqual({ startRow: 1, endRow: 3, startColumn: 1, endColumn: 3 });
        expect(env.cell(2, 1)?.v).toBe('Hidden1');
        expect(env.cell(3, 1)?.v).toBe('Hidden2');

        expect(env.run(UndoCommand.id)).toBe(true);
        expect(env.table.getRange()).toEqual(tall);
        expect(env.cell(2, 1)?.v).toBe('Vis1');
        expect(env.cell(3, 1)?.v).toBe('Hidden1');
        expect(env.cell(4, 1)?.v).toBe('Vis2');
        expect(env.cell(5, 1)?.v).toBe('Hidden2');
    });

    it('reports cellMove before a column deletion only when trailing cells will shift', () => {
        const env = setup();
        const events: ITableRangeEditBatch[] = [];
        const disp = env.injector.get(SheetInterceptorService).interceptAfterCommand({
            getMutations(command) {
                if (command.id === TABLE_RANGE_EDIT_INTERCEPT_ID) {
                    const batch = command.params as ITableRangeEditBatch;
                    // The interceptor needs the original table bounds to identify affected references.
                    expect(env.injector.get(TableRangeService).getTableRange(sheet.unitId, sheet.subUnitId, env.table.getRange())).toBeTruthy();
                    events.push(batch);
                }
                return { redos: [], undos: [] };
            },
        });
        onTestFinished(() => disp.dispose());

        // Delete middle column 2 (shifts col 3 -> col 2, so cellMove is present).
        expect(env.run(SheetTableRemoveColumnAtCommand.id, { ...target, index: 2, count: 1 })).toBe(true);
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({
            unitId: sheet.unitId,
            subUnitId: sheet.subUnitId,
            events: [{
                tableId: target.tableId,
                editId: expect.any(String),
                undoEditId: expect.any(String),
                edits: [{ kind: 'remove', axis: 'column', index: 2, count: 1 }],
            }],
            cellMove: {
                unitId: sheet.unitId,
                subUnitId: sheet.subUnitId,
                fromRange: { startRow: 1, endRow: 3, startColumn: 3, endColumn: 3 },
                toRange: { startRow: 1, endRow: 3, startColumn: 2, endColumn: 2 },
            },
        });

        // Delete trailing last column 2 (no trailing cells to right, so cellMove is omitted).
        events.length = 0;
        expect(env.run(SheetTableRemoveColumnAtCommand.id, { ...target, index: 2, count: 1 })).toBe(true);
        expect(events).toHaveLength(1);
        expect(events[0]).toEqual({
            unitId: sheet.unitId,
            subUnitId: sheet.subUnitId,
            events: [{
                tableId: target.tableId,
                editId: expect.any(String),
                undoEditId: expect.any(String),
                edits: [{ kind: 'remove', axis: 'column', index: 2, count: 1 }],
            }],
        });
    });

    it('rejects row/column removal when a merge intersects the removed region without tearing or leaving dangling merges', () => {
        // Removing row 4 would split the vertical merge B3:B4.
        const envRowTail = setup(original, [{ startRow: 2, endRow: 3, startColumn: 1, endColumn: 1 }]);
        envRowTail.select({ startRow: 3, endRow: 3, startColumn: 1, endColumn: 3 });
        expect(envRowTail.run(SheetTableRemoveRowCommand.id, target)).toBe(false);
        expect(envRowTail.table.getRange()).toEqual(original);
        expect(envRowTail.worksheet.getMergeData()).toEqual([{ startRow: 2, endRow: 3, startColumn: 1, endColumn: 1 }]);

        // Removing column C would split the horizontal merge B3:C3.
        const envColTail = setup(original, [{ startRow: 2, endRow: 2, startColumn: 1, endColumn: 2 }]);
        expect(envColTail.run(SheetTableRemoveColumnAtCommand.id, { ...target, index: 2, count: 1 })).toBe(false);
        expect(envColTail.table.getRange()).toEqual(original);
        expect(envColTail.worksheet.getMergeData()).toEqual([{ startRow: 2, endRow: 2, startColumn: 1, endColumn: 2 }]);

        // Clearing all records keeps row 3 blank, so a merge contained in B3:C3 can stay.
        const keptMerge = { startRow: 2, endRow: 2, startColumn: 1, endColumn: 2 };
        const envKept = setup(original, [keptMerge]);
        envKept.select({ startRow: 2, endRow: 3, startColumn: 1, endColumn: 3 });
        expect(envKept.run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        expect(envKept.table.getRange()).toEqual({ startRow: 1, endRow: 2, startColumn: 1, endColumn: 3 });
        expect(envKept.worksheet.getMergeData()).toEqual([keptMerge]);

        // A merge spanning B3:B4 crosses the boundary between the retained and removed rows.
        const envCrossB1 = setup(original, [{ startRow: 2, endRow: 3, startColumn: 1, endColumn: 1 }]);
        envCrossB1.select({ startRow: 2, endRow: 3, startColumn: 1, endColumn: 3 });
        expect(envCrossB1.run(SheetTableRemoveRowCommand.id, target)).toBe(false);
        expect(envCrossB1.table.getRange()).toEqual(original);
    });

    it('rolls back earlier committed spans cleanly if a later span fails during filtered multi-span row removal', () => {
        const tall = { startRow: 1, endRow: 5, startColumn: 1, endColumn: 3 };
        const env = setup(tall);
        env.seed(2, 1, { v: 'Vis1' });
        env.seed(3, 1, { v: 'Hidden1' });
        env.seed(4, 1, { v: 'Vis2' });
        env.seed(5, 1, { v: 'Hidden2' });

        const filterDisp = env.injector.get(SheetInterceptorService).interceptRowFiltered({
            handler: (filtered, location, next) => filtered || location.row === 3 || location.row === 5 || next(false),
        });
        onTestFinished(() => filterDisp.dispose());

        // Inject an unregistered mutation only on the second (upper) span so the first span commits then fails on the second.
        let calls = 0;
        const failSecondDisp = env.injector.get(SheetInterceptorService).interceptAfterCommand({
            getMutations(command) {
                if (command.id === TABLE_RANGE_EDIT_INTERCEPT_ID && ++calls === 2) {
                    return { redos: [{ id: 'test.unregistered.mutation', params: {} }], undos: [] };
                }
                return { redos: [], undos: [] };
            },
        });
        onTestFinished(() => failSecondDisp.dispose());

        env.select({ startRow: 2, endRow: 5, startColumn: 1, endColumn: 3 });
        expect(env.run(SheetTableRemoveRowCommand.id, target)).toBe(false);
        expect(env.table.getRange()).toEqual(tall);
        expect(env.cell(2, 1)?.v).toBe('Vis1');
        expect(env.cell(3, 1)?.v).toBe('Hidden1');
        expect(env.cell(4, 1)?.v).toBe('Vis2');
        expect(env.cell(5, 1)?.v).toBe('Hidden2');
        expect(env.history.pitchTopUndoElement()).toBeFalsy();
    });
});

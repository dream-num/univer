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
    Direction,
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
    InsertColByRangeCommand,
    InsertRowByRangeCommand,
    InsertRowCommand,
    MoveRangeCommand,
    MoveRangeMutation,
    RangeProtectionPermissionEditPoint,
    RefRangeService,
    RemoveColCommand,
    RemoveRowCommand,
    SetColHiddenMutation,
    SetRangeValuesMutation,
    SetWorksheetColumnCountMutation,
    SetWorksheetRowCountMutation,
    SheetInterceptorService,
    SheetsSelectionsService,
    ViewStateEnum,
    WorksheetEditPermission,
} from '@univerjs/sheets';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import enUS from '../../../locale/en-US';
import { TableManager } from '../../../models/table-manager';
import { UniverSheetsTablePlugin } from '../../../plugin';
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
    it.each([false, true])('tracks an independent worksheet insertion after a Table insertion (wait: %s)', async (wait) => {
        const { commands, injector, run, table } = setup();
        const changed = vi.fn();
        const watcher = injector.get(RefRangeService).watchTableRange(sheet.unitId, sheet.subUnitId, original, changed);
        onTestFinished(() => watcher.dispose());
        expect(run(SheetTableInsertRowAtCommand.id, { ...target, index: 3 })).toBe(true);
        if (wait) await Promise.resolve();
        expect(run(InsertRowByRangeCommand.id, {
            ...sheet,
            direction: Direction.UP,
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 9 },
        })).toBe(true);
        await Promise.resolve();
        const expanded = { ...original, endRow: 4 };
        const shifted = { ...expanded, startRow: 2, endRow: 5 };
        const grown = { ...shifted, endRow: 6 };
        expect(table.getRange()).toMatchObject(shifted);
        expect(await commands.executeCommand(SetSheetTableCommand.id, { ...target, updateRange: { newRange: grown } })).toBe(true);
        expect(changed.mock.calls.map(([before, after]) => [before, after])).toEqual([
            [original, expanded],
            [expanded, shifted],
            [shifted, grown],
        ]);
    });

    it('counts independent column insertions at the same position once each', async () => {
        const { injector, run } = setup();
        const changed = vi.fn();
        const watcher = injector.get(RefRangeService).watchTableRange(sheet.unitId, sheet.subUnitId, original, changed);
        onTestFinished(() => watcher.dispose());
        expect(run(SheetTableInsertColumnAtCommand.id, { ...target, index: 2 })).toBe(true);
        expect(run(InsertColByRangeCommand.id, {
            ...sheet,
            direction: Direction.LEFT,
            range: { startRow: 0, endRow: 9, startColumn: 2, endColumn: 2 },
        })).toBe(true);
        await Promise.resolve();
        expect(changed.mock.calls.map(([, after, change]) => [after.endColumn, change?.columnIndex])).toEqual([[4, 2], [5, 2]]);
    });

    it('resumes a bound source after deleting all data rows without capturing header-only references', async () => {
        const { commands, injector, run, select } = setup();
        const refs = injector.get(RefRangeService);
        const header = { ...original, endRow: original.startRow };
        const changed = vi.fn();
        const ordinary = vi.fn();
        const watcher = refs.watchTableRange(sheet.unitId, sheet.subUnitId, original, changed);
        const other = refs.watchTableRange(sheet.unitId, sheet.subUnitId, header, ordinary);
        onTestFinished(() => watcher.dispose());
        onTestFinished(() => other.dispose());
        select({ ...original, startRow: 2 });
        expect(run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        await Promise.resolve();
        expect(refs.getTableRange(sheet.unitId, sheet.subUnitId, header)).toBeUndefined();
        for (const command of [UndoCommand, RedoCommand, UndoCommand]) {
            expect(await commands.executeCommand(command.id)).toBe(true);
        }
        const grown = { ...original, endRow: 4 };
        expect(await commands.executeCommand(SetSheetTableCommand.id, { ...target, updateRange: { newRange: grown } })).toBe(true);
        expect(changed.mock.calls.map(([, after]) => after)).toEqual([header, original, header, original, grown]);
        expect(ordinary).not.toHaveBeenCalled();
    });

    it('publishes the final source once when worksheet removal shifts and shrinks the Table', async () => {
        const { commands, injector, table } = setup();
        const changed = vi.fn();
        const watcher = injector.get(RefRangeService).watchTableRange(sheet.unitId, sheet.subUnitId, original, changed);
        onTestFinished(() => watcher.dispose());
        expect(await commands.executeCommand(RemoveColCommand.id, {
            ...sheet,
            range: { startRow: 0, endRow: 9, startColumn: 0, endColumn: 1 },
        })).toBe(true);
        const next = { ...original, startColumn: 0, endColumn: 1 };
        expect(table.getRange()).toMatchObject(next);
        expect(changed).toHaveBeenCalledExactlyOnceWith(original, next, expect.objectContaining({ before: original, after: next, columnIndex: 0 }));
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(changed.mock.lastCall?.[1]).toEqual(original);
    });

    it.each([SheetTableInsertRowAtCommand, InsertRowCommand])('reports one absolute row position per insert, removal and history step for $id', async ({ id }) => {
        const { commands, injector, run, select } = setup();
        const range = { ...original, startRow: 2, startColumn: 2, endColumn: 2 };
        const expanded = { ...range, endRow: 5 };
        const changed = vi.fn();
        const watcher = injector.get(RefRangeService).watchTableRange(sheet.unitId, sheet.subUnitId, range, changed);
        const position = expect.objectContaining({ rowIndex: 3, isFullWidth: false });
        const rows = { startRow: 3, endRow: 4, startColumn: 0, endColumn: 9 };
        const worksheet = id === InsertRowCommand.id;
        const params = worksheet ? { ...sheet, range: { ...rows }, direction: Direction.UP } : { ...target, index: 3, count: 2 };
        expect(await commands.executeCommand(id, params)).toBe(true);
        await Promise.resolve();
        expect(changed).toHaveBeenCalledExactlyOnceWith(range, expanded, position);
        expect(changed.mock.calls[0][2].columnIndex).toBeUndefined();
        expect(run(UndoCommand.id)).toBe(true);
        await Promise.resolve();
        expect(changed).toHaveBeenLastCalledWith(expanded, range, position);
        expect(run(RedoCommand.id)).toBe(true);
        await Promise.resolve();
        expect(changed).toHaveBeenLastCalledWith(range, expanded, position);
        select({ ...original, startRow: 3, endRow: 4 });
        const removed = worksheet
            ? await commands.executeCommand(RemoveRowCommand.id, { ...sheet, range: rows })
            : run(SheetTableRemoveRowCommand.id, target);
        expect(removed).toBe(true);
        await Promise.resolve();
        expect(changed).toHaveBeenLastCalledWith(expanded, range, position);
        expect(run(UndoCommand.id)).toBe(true);
        await Promise.resolve();
        expect(changed).toHaveBeenLastCalledWith(range, expanded, position);
        expect(changed).toHaveBeenCalledTimes(5);
        watcher.dispose();
    });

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

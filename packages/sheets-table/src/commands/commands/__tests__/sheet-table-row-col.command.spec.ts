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

import type { ICellData, IMutationInfo, IRange, IWorkbookData, Nullable, Workbook } from '@univerjs/core';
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
    InsertRowMutation,
    MoveRangeCommand,
    MoveRangeMutation,
    RangeProtectionPermissionEditPoint,
    RefRangeService,
    RemoveColCommand,
    RemoveColMutation,
    RemoveRowCommand,
    RemoveRowMutation,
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
import type { ISetSheetTableMutationParams } from '../../mutations/set-sheet-table.mutation';
import enUS from '../../../locale/en-US';
import { TableManager } from '../../../models/table-manager';
import { UniverSheetsTablePlugin } from '../../../plugin';
import { IRangeOperationTypeEnum } from '../../../types/type';
import { AddSheetTableMutation } from '../../mutations/add-sheet-table.mutation';
import { DeleteSheetTableMutation } from '../../mutations/delete-sheet-table.mutation';
import { MoveSheetTableMutation } from '../../mutations/move-sheet-table.mutation';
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

describe('table reference regression and compatibility contracts', () => {
    type Env = ReturnType<typeof setup>;

    const colRange = (col: number, startRow = original.startRow, endRow = original.endRow): IRange => ({
        startRow,
        endRow,
        startColumn: col,
        endColumn: col,
    });
    const rowBand = (startRow: number, endRow = startRow): IRange => ({ startRow, endRow, startColumn: 0, endColumn: 9 });
    const colBand = (startColumn: number, endColumn = startColumn): IRange => ({ startRow: 0, endRow: 9, startColumn, endColumn });

    function watchRangeOn(env: Env, range: IRange, onChange?: (before: Nullable<IRange>, after: Nullable<IRange>) => void) {
        const changed = onChange ? vi.fn(onChange) : vi.fn();
        const watcher = env.injector.get(RefRangeService).watchTableRange(sheet.unitId, sheet.subUnitId, range, changed);
        onTestFinished(() => watcher.dispose());
        return { changed, dispose: () => watcher.dispose() };
    }

    function captureMutations(
        env: Env,
        ids: readonly string[] = [SetSheetTableMutation.id, MoveRangeMutation.id],
        transform?: (mutation: IMutationInfo) => IMutationInfo
    ) {
        const idSet = new Set(ids);
        let bucket: IMutationInfo[] = [];
        env.commands.onMutationExecutedForCollab((mutation) => {
            if (!idSet.has(mutation.id)) return;
            const clone = JSON.parse(JSON.stringify(mutation)) as IMutationInfo;
            bucket.push(transform ? transform(clone) : clone);
        });
        return {
            get list() {
                return bucket;
            },
            switchBucket(next: IMutationInfo[]) {
                bucket = next;
            },
        };
    }

    async function replayBatch(
        env: Env,
        mutations: readonly IMutationInfo[],
        options: { fromCollab?: boolean; fromChangeset?: boolean } = { fromCollab: true }
    ) {
        for (const mutation of mutations) {
            expect(env.commands.syncExecuteCommand(mutation.id, mutation.params, options)).toBe(true);
        }
        await Promise.resolve();
    }

    const enableFooter = async (env: Env) => {
        expect(await env.commands.executeCommand(SetSheetTableCommand.id, { ...target, options: { showFooter: true } })).toBe(true);
    };

    it.each([
        { label: 'RemoveColCommand', runRemove: async (ctx: Env) => ctx.commands.executeCommand(RemoveColCommand.id, { ...sheet, range: colBand(2) }) },
        {
            label: 'SheetTableRemoveColCommand',
            runRemove: async (ctx: Env) => {
                ctx.select(colRange(2));
                return ctx.run(SheetTableRemoveColCommand.id, target);
            },
        },
        { label: 'SheetTableRemoveColumnAtCommand', runRemove: async (ctx: Env) => ctx.run(SheetTableRemoveColumnAtCommand.id, { ...target, index: 2, count: 1 }) },
    ])('invalidates a sole referenced column once instead of rebinding adjacent columns ($label)', async ({ runRemove }) => {
        const ctx = setup();
        const soleCol = colRange(2);
        const multiCol = { ...original, startColumn: 1, endColumn: 2 };
        const { changed: soleChanged } = watchRangeOn(ctx, soleCol);
        const { changed: multiChanged } = watchRangeOn(ctx, multiCol);

        expect(await runRemove(ctx)).toBe(true);
        expect(soleChanged).toHaveBeenCalledExactlyOnceWith(soleCol, null);
        // A multi-column subset covering a surviving column shrinks cleanly rather than invalidating.
        expect(multiChanged).toHaveBeenCalledExactlyOnceWith(
            multiCol,
            colRange(1),
            expect.objectContaining({ columnIndex: 2, isFullWidth: false })
        );

        // Disposed watcher must ignore subsequent table edits.
        expect(ctx.run(SheetTableInsertRowAtCommand.id, { ...target, index: 3 })).toBe(true);
        expect(soleChanged).toHaveBeenCalledTimes(1);
    });

    it('preserves totals-row inclusion intent across footer deletion and undo/redo', async () => {
        const env = setup({ startRow: 1, endRow: 4, startColumn: 1, endColumn: 3 });
        await enableFooter(env);

        const subsetWithoutTotals = colRange(2, 1, 3);
        const subsetWithTotals = colRange(2, 1, 4);
        const { changed: withoutTotalsChanged } = watchRangeOn(env, subsetWithoutTotals);
        const { changed: withTotalsChanged } = watchRangeOn(env, subsetWithTotals);
        const { changed: fullChanged } = watchRangeOn(env, original);

        // Delete the totals row (row 4) and undo/redo/undo.
        expect(await env.commands.executeCommand(RemoveRowCommand.id, { ...sheet, range: rowBand(4) })).toBe(true);
        expect(withoutTotalsChanged).not.toHaveBeenCalled();
        expect(fullChanged).not.toHaveBeenCalled();
        expect(withTotalsChanged).toHaveBeenCalledExactlyOnceWith(
            subsetWithTotals,
            subsetWithoutTotals,
            expect.objectContaining({ rowIndex: 4, isFullWidth: false })
        );

        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(withoutTotalsChanged).not.toHaveBeenCalled();
        expect(fullChanged).not.toHaveBeenCalled();
        expect(withTotalsChanged).toHaveBeenLastCalledWith(
            subsetWithoutTotals,
            subsetWithTotals,
            expect.objectContaining({ rowIndex: 4, isFullWidth: false })
        );

        expect(await env.commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(withoutTotalsChanged).not.toHaveBeenCalled();
        expect(withTotalsChanged).toHaveBeenCalledTimes(4);
        expect(withTotalsChanged.mock.lastCall?.[1]).toEqual(subsetWithTotals);

        // Delete the last data row + totals row together (rows 3..4) and undo: each restores its own intent.
        expect(await env.commands.executeCommand(RemoveRowCommand.id, { ...sheet, range: rowBand(3, 4) })).toBe(true);
        const shrunk = colRange(2, 1, 2);
        expect(withoutTotalsChanged).toHaveBeenLastCalledWith(subsetWithoutTotals, shrunk, expect.objectContaining({ rowIndex: 3 }));
        expect(withTotalsChanged).toHaveBeenLastCalledWith(subsetWithTotals, shrunk, expect.objectContaining({ rowIndex: 3 }));

        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(withoutTotalsChanged).toHaveBeenLastCalledWith(shrunk, subsetWithoutTotals, expect.objectContaining({ rowIndex: 3 }));
        expect(withTotalsChanged).toHaveBeenLastCalledWith(shrunk, subsetWithTotals, expect.objectContaining({ rowIndex: 3 }));
    });

    it('emits absolute updateRange with rowEdit for manual row edits and converges under concurrent resize replay', async () => {
        const replicaA = setup();
        const replicaB = setup();
        const capturedA = captureMutations(replicaA, [SetSheetTableMutation.id]);
        const capturedB = captureMutations(replicaB, [SetSheetTableMutation.id]);

        // Replica A inserts a row inside the table (B2:D4 -> B2:D5); Replica B resizes to the same B2:D5.
        expect(replicaA.run(SheetTableInsertRowAtCommand.id, { ...target, index: 3, count: 1 })).toBe(true);
        expect(capturedA.list).toHaveLength(1);
        const paramsA = capturedA.list[0].params as ISetSheetTableMutationParams;
        expect(paramsA.config.rowColOperation).toBeUndefined();
        expect(paramsA.config.updateRange).toEqual({
            newRange: { ...original, endRow: 4 },
            rowEdit: { operationType: IRangeOperationTypeEnum.Insert, index: 3, count: 1, shiftsCells: true },
        });

        const expanded = { ...original, endRow: 4 };
        expect(await replicaB.commands.executeCommand(SetSheetTableCommand.id, { ...target, updateRange: { newRange: expanded } })).toBe(true);
        expect(capturedB.list).toHaveLength(1);

        const { changed: changedA } = watchRangeOn(replicaA, expanded);
        const { changed: changedB } = watchRangeOn(replicaB, expanded);

        // Replay each peer's serialized SetSheetTableMutation on the opposite replica.
        await replayBatch(replicaA, capturedB.list);
        await replayBatch(replicaB, capturedA.list);

        // Both replicas converge to B2:D5 (never B2:D6), and stale rowEdit emits no spurious rowIndex notification.
        expect(replicaA.table.getRange()).toEqual(expanded);
        expect(replicaB.table.getRange()).toEqual(expanded);
        expect(changedA).not.toHaveBeenCalled();
        expect(changedB).not.toHaveBeenCalled();

        // Worksheet InsertRowCommand also emits absolute updateRange + rowEdit rather than rowColOperation.
        const wsCaptured = captureMutations(replicaA, [SetSheetTableMutation.id]);
        expect(await replicaA.commands.executeCommand(InsertRowCommand.id, { ...sheet, direction: Direction.UP, range: rowBand(3) })).toBe(true);
        expect(wsCaptured.list).toHaveLength(1);
        const wsParams = wsCaptured.list[0].params as ISetSheetTableMutationParams;
        expect(wsParams.config.rowColOperation).toBeUndefined();
        expect(wsParams.config.updateRange?.rowEdit).toEqual({
            operationType: IRangeOperationTypeEnum.Insert,
            index: 3,
            count: 1,
            shiftsCells: false,
        });
    });

    it('inverts rowEdit on SetSheetTableCommand undo when explicit rowEdit is supplied', async () => {
        const env = setup();
        const { changed } = watchRangeOn(env, original);

        const expanded = { ...original, endRow: 4 };
        expect(await env.commands.executeCommand(SetSheetTableCommand.id, {
            ...target,
            updateRange: {
                newRange: expanded,
                rowEdit: { operationType: IRangeOperationTypeEnum.Insert, index: 3, count: 1 },
            },
        })).toBe(true);
        expect(changed).toHaveBeenCalledExactlyOnceWith(original, expanded, expect.objectContaining({ rowIndex: 3 }));

        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(env.table.getRange()).toEqual(original);
        expect(changed).toHaveBeenCalledTimes(2);
        expect(changed).toHaveBeenLastCalledWith(expanded, original, expect.objectContaining({ rowIndex: 3 }));
    });

    it('notifies exactly once per redo and undo when inserting a Table column before a watched subset', () => {
        const env = setup();
        const subset = colRange(3);
        const shifted = colRange(4);
        const { changed } = watchRangeOn(env, subset);

        expect(env.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 2, count: 1 })).toBe(true);
        expect(changed).toHaveBeenCalledExactlyOnceWith(subset, shifted, expect.objectContaining({ columnIndex: 2, isFullWidth: false }));

        expect(env.run(UndoCommand.id)).toBe(true);
        expect(changed).toHaveBeenCalledTimes(2);
        expect(changed).toHaveBeenLastCalledWith(shifted, subset, expect.objectContaining({ columnIndex: 2, isFullWidth: false }));

        expect(env.run(RedoCommand.id)).toBe(true);
        expect(changed).toHaveBeenCalledTimes(3);
        expect(changed).toHaveBeenLastCalledWith(subset, shifted, expect.objectContaining({ columnIndex: 2, isFullWidth: false }));
    });

    it('emits each distinct rowIndex sequentially for multi-span filtered RemoveRowCommand redo and undo', async () => {
        const tallRange = { startRow: 1, endRow: 5, startColumn: 1, endColumn: 3 };
        const env = setup(tallRange);
        // Filter out middle data row 3 so removing rows 2..4 executes two separate spans (row 4, then row 2).
        env.table.getTableFilters().setFilterOutRows(new Set([3]));
        const { changed } = watchRangeOn(env, tallRange);

        const afterSecond = { ...tallRange, endRow: 3 };
        const expectCalls = (expected: number[][]) => {
            expect(changed.mock.calls.map(([before, after, change]) => [before.endRow, after.endRow, change?.rowIndex])).toEqual(expected);
        };

        expect(await env.commands.executeCommand(RemoveRowCommand.id, { ...sheet, range: rowBand(2, 4) })).toBe(true);
        expect(env.table.getRange()).toEqual(afterSecond);
        expectCalls([[5, 4, 4], [4, 3, 2]]);

        changed.mockClear();
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(env.table.getRange()).toEqual(tallRange);
        expectCalls([[3, 4, 2], [4, 5, 4]]);

        changed.mockClear();
        expect(await env.commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(env.table.getRange()).toEqual(afterSecond);
        expectCalls([[5, 4, 4], [4, 3, 2]]);
    });

    it('reports zero-offset rowIndex in both directions when a headerless Table crosses a top-edge row removal', async () => {
        const headerlessRange = { startRow: 2, endRow: 5, startColumn: 1, endColumn: 3 };
        const env = setup(headerlessRange);
        expect(await env.commands.executeCommand(SetSheetTableCommand.id, { ...target, options: { showHeader: false } })).toBe(true);
        const { changed } = watchRangeOn(env, headerlessRange);

        // Rows 0..3 shift the table up by 2 rows and delete its top 2 data rows (rows 2..3).
        expect(await env.commands.executeCommand(RemoveRowCommand.id, { ...sheet, range: rowBand(0, 3) })).toBe(true);
        const expectedAfter = { startRow: 0, endRow: 1, startColumn: 1, endColumn: 3 };
        expect(env.table.getRange()).toEqual(expectedAfter);
        expect(changed).toHaveBeenCalledExactlyOnceWith(
            headerlessRange,
            expectedAfter,
            expect.objectContaining({ rowIndex: headerlessRange.startRow, hasHeader: false })
        );
        expect(changed.mock.calls[0][2].rowIndex - changed.mock.calls[0][0].startRow).toBe(0);

        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(env.table.getRange()).toEqual(headerlessRange);
        expect(changed).toHaveBeenCalledTimes(2);
        expect(changed).toHaveBeenLastCalledWith(
            expectedAfter,
            headerlessRange,
            expect.objectContaining({ rowIndex: expectedAfter.startRow, hasHeader: false })
        );
        expect(changed.mock.calls[1][2].rowIndex - changed.mock.calls[1][0].startRow).toBe(0);
    });

    it('keeps a data-only Table reference alive across empty-body removal, undo/redo, and subsequent growth without emitting an inverted range', async () => {
        const env = setup();
        const dataSubset = colRange(2, 2, 3);
        const dataFull = { ...original, startRow: 2 };
        const { changed: subsetChanged } = watchRangeOn(env, dataSubset);
        const { changed: fullChanged } = watchRangeOn(env, dataFull);

        // Delete all data rows: both data-only bindings stay alive with after: null + emptyBody: true (never inverted).
        env.select(dataFull);
        expect(env.run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        expect(subsetChanged).toHaveBeenCalledExactlyOnceWith(
            dataSubset,
            null,
            expect.objectContaining({ before: dataSubset, after: null, hasHeader: false, emptyBody: true, rowIndex: 2, isFullWidth: false })
        );
        expect(fullChanged).toHaveBeenCalledExactlyOnceWith(
            dataFull,
            null,
            expect.objectContaining({ before: dataFull, after: null, hasHeader: false, emptyBody: true, rowIndex: 2, isFullWidth: true })
        );

        // Undo / Redo / Undo: subset recovers data rows C3:C4; full-width adopts header on growth (B2:D4).
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(subsetChanged).toHaveBeenLastCalledWith(
            null,
            dataSubset,
            expect.objectContaining({ before: null, after: dataSubset, hasHeader: false, rowIndex: 2 })
        );
        expect(subsetChanged.mock.lastCall?.[2]?.emptyBody).toBeUndefined();
        expect(fullChanged).toHaveBeenLastCalledWith(
            null,
            original,
            expect.objectContaining({ before: null, after: original, previousHasHeader: false, hasHeader: true, rowIndex: 2 })
        );

        expect(await env.commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(subsetChanged.mock.lastCall?.[1]).toBeNull();
        expect(subsetChanged.mock.lastCall?.[2]?.emptyBody).toBe(true);
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(subsetChanged.mock.lastCall?.[1]).toEqual(dataSubset);

        // Subsequent row append continues tracking cleanly.
        expect(env.run(SheetTableInsertRowAtCommand.id, { ...target, index: 4 })).toBe(true);
        expect(subsetChanged.mock.lastCall?.[1]).toEqual(colRange(2, 2, 4));
    });

    it('handles column shifts, header reveal, terminal invalidations, footer intent, and batch replay for empty-body data-only references', async () => {
        const dataSubset = colRange(2, 2, 3);
        const dataFull = { ...original, startRow: 2 };

        // 1) Empty body + insert column before C + insert data row -> recovers at shifted column D3:D3.
        const shiftEnv = setup();
        const { changed: shiftChanged } = watchRangeOn(shiftEnv, dataSubset);
        shiftEnv.select(dataFull);
        expect(shiftEnv.run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        expect(shiftEnv.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 1, count: 1 })).toBe(true);
        expect(shiftChanged).toHaveBeenCalledTimes(1);
        expect(shiftEnv.run(SheetTableInsertRowAtCommand.id, { ...target, index: 2 })).toBe(true);
        expect(shiftChanged).toHaveBeenCalledTimes(2);
        expect(shiftChanged).toHaveBeenLastCalledWith(null, colRange(3, 2, 2), expect.objectContaining({ hasHeader: false, rowIndex: 2 }));

        // 2) While empty, deleting the sole referenced column or deleting the Table terminally disposes without `change`.
        for (const terminalAction of [
            (env: Env) => env.run(SheetTableRemoveColumnAtCommand.id, { ...target, index: 2, count: 1 }),
            (env: Env) => env.run(DeleteSheetTableMutation.id, target),
        ]) {
            const termEnv = setup();
            const { changed: termChanged } = watchRangeOn(termEnv, dataSubset);
            termEnv.select(dataFull);
            expect(termEnv.run(SheetTableRemoveRowCommand.id, target)).toBe(true);
            expect(terminalAction(termEnv)).toBe(true);
            expect(termChanged).toHaveBeenCalledTimes(2);
            expect(termChanged).toHaveBeenLastCalledWith(null, null);
            expect(termChanged.mock.lastCall?.[2]).toBeUndefined();
            // Disposed watcher ignores subsequent recovery edits.
            expect(termEnv.run(UndoCommand.id)).toBe(true);
            expect(termChanged).toHaveBeenCalledTimes(2);
        }

        // 3) Toggling showHeader: false on a 1-row empty Table turns the header row into data and restores the reference.
        const toggleEnv = setup();
        const { changed: toggleChanged } = watchRangeOn(toggleEnv, dataSubset);
        toggleEnv.select(dataFull);
        expect(toggleEnv.run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        expect(await toggleEnv.commands.executeCommand(SetSheetTableCommand.id, { ...target, options: { showHeader: false } })).toBe(true);
        expect(toggleChanged).toHaveBeenLastCalledWith(null, colRange(2, 1, 1), expect.objectContaining({ hasHeader: false }));
        expect(toggleChanged.mock.lastCall?.[2]?.emptyBody).toBeUndefined();

        // 4) Footer Table: deleting all data rows preserves distinct totals intent, and full-width promotion while empty stays alive.
        const footerEnv = setup({ startRow: 1, endRow: 4, startColumn: 1, endColumn: 3 });
        await enableFooter(footerEnv);
        const exclTotals = colRange(2, 2, 3);
        const inclTotals = { startRow: 2, endRow: 4, startColumn: 2, endColumn: 3 };
        const { changed: exclChanged } = watchRangeOn(footerEnv, exclTotals);
        const { changed: inclChanged } = watchRangeOn(footerEnv, inclTotals);

        expect(await footerEnv.commands.executeCommand(RemoveRowCommand.id, { ...sheet, range: rowBand(2, 3) })).toBe(true);
        expect(exclChanged).toHaveBeenCalledExactlyOnceWith(exclTotals, null, expect.objectContaining({ emptyBody: true, hasHeader: false }));
        expect(inclChanged).toHaveBeenCalledExactlyOnceWith(
            inclTotals,
            { startRow: 2, endRow: 2, startColumn: 2, endColumn: 3 },
            expect.objectContaining({ emptyBody: true, hasHeader: false })
        );
        // Deleting col B promotes C..D to full width (drops totals row while body is empty) -> alive emptyBody, not disposed.
        expect(footerEnv.run(SheetTableRemoveColumnAtCommand.id, { ...target, index: 1, count: 1 })).toBe(true);
        expect(inclChanged).toHaveBeenLastCalledWith(
            { startRow: 2, endRow: 2, startColumn: 2, endColumn: 3 },
            null,
            expect.objectContaining({ emptyBody: true, hasHeader: false })
        );
        expect(await footerEnv.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(await footerEnv.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(exclChanged.mock.lastCall?.[1]).toEqual(exclTotals);

        // 5) Same-batch replay of removeBody + Undo restores cleanly in one tick.
        const producer = setup();
        const captured = captureMutations(producer);
        producer.select(dataFull);
        expect(producer.run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        expect(await producer.commands.executeCommand(UndoCommand.id)).toBe(true);

        const replica = setup();
        const { changed: batchChanged } = watchRangeOn(replica, dataSubset);
        await replayBatch(replica, captured.list);
        expect(batchChanged).toHaveBeenCalledTimes(2);
        expect(batchChanged.mock.calls[0]?.[1]).toBeNull();
        expect(batchChanged.mock.calls[0]?.[2]?.emptyBody).toBe(true);
        expect(batchChanged.mock.calls[1]?.[1]).toEqual(dataSubset);
    });

    it('tracks independent MoveRangeCommand drags out of, inside, and overwriting a watched Table column', async () => {
        const env = setup();
        const colC = colRange(2);
        const colD = colRange(3);
        const outside = colRange(5);

        // 1) Drag C2:C4 outside the Table to F2:F4 -> detaches to ordinary reference.
        const out = watchRangeOn(env, colC);
        expect(await env.commands.executeCommand(MoveRangeCommand.id, { fromRange: colC, toRange: outside })).toBe(true);
        expect(out.changed).toHaveBeenCalledExactlyOnceWith(colC, outside);
        expect(env.run(SheetTableInsertRowAtCommand.id, { ...target, index: 3 })).toBe(true);
        expect(out.changed).toHaveBeenCalledTimes(1);
        expect(env.run(UndoCommand.id)).toBe(true);
        expect(env.run(UndoCommand.id)).toBe(true);
        out.dispose();

        // 2) Drag C2:C4 onto D2:D4 inside the same Table -> rebinds subset to D2:D4 and follows future row insert.
        const inside = watchRangeOn(env, colC);
        expect(await env.commands.executeCommand(MoveRangeCommand.id, { fromRange: colC, toRange: colD })).toBe(true);
        expect(inside.changed).toHaveBeenCalledExactlyOnceWith(colC, colD);
        expect(env.run(SheetTableInsertRowAtCommand.id, { ...target, index: 3 })).toBe(true);
        expect(inside.changed).toHaveBeenLastCalledWith(colD, { ...colD, endRow: 4 }, expect.objectContaining({ rowIndex: 3, isFullWidth: false }));
        expect(env.run(UndoCommand.id)).toBe(true);
        expect(env.run(UndoCommand.id)).toBe(true);
        inside.dispose();

        // 3) Drag outside cells F2:F4 onto watched subset C2:C4 -> overwrites and invalidates once.
        const over = watchRangeOn(env, colC);
        expect(await env.commands.executeCommand(MoveRangeCommand.id, { fromRange: outside, toRange: colC })).toBe(true);
        expect(over.changed).toHaveBeenCalledExactlyOnceWith(colC, null);
    });

    it('keeps a newly attached Table A binding alive when another Table B on the same sheet also shrinks', async () => {
        const env = setup({ startRow: 1, endRow: 4, startColumn: 1, endColumn: 3 });
        expect(env.run(AddSheetTableMutation.id, {
            ...sheet,
            tableId: 'peer',
            name: 'Peer',
            range: { startRow: 1, endRow: 4, startColumn: 5, endColumn: 6 },
            header: ['X', 'Y'],
        })).toBe(true);

        const { changed } = watchRangeOn(env, original);

        // Row 5 (index 4) shrinks both Table A (B2:D5 -> B2:D4) and Table B (F2:G5 -> F2:G4).
        expect(await env.commands.executeCommand(RemoveRowCommand.id, { ...sheet, range: rowBand(4) })).toBe(true);
        expect(changed).toHaveBeenCalledExactlyOnceWith(original, original, expect.objectContaining({ hasHeader: true }));

        // Subsequent row insertion on Table A must keep notifying cleanly.
        expect(env.run(SheetTableInsertRowAtCommand.id, { ...target, index: 3 })).toBe(true);
        expect(changed).toHaveBeenCalledTimes(2);
        expect(changed).toHaveBeenLastCalledWith(original, { ...original, endRow: 4 }, expect.objectContaining({ rowIndex: 3, isFullWidth: true }));
    });

    it('does not swallow an independent MoveRange replayed in the same tick after an empty-tail Table column append', async () => {
        // Check both interior drag (C->D) and newly appended right-edge column drag (E->F).
        for (const [fromCol, toCol, exactOnce] of [[2, 3, true], [4, 5, false]] as const) {
            const fromRange = colRange(fromCol);
            const toRange = colRange(toCol);
            const producer = setup();
            const captured = captureMutations(producer);
            // Right-edge empty append emits SetSheetTableMutation(shiftsCells: false) with no MoveRangeMutation.
            expect(producer.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 4, count: 1 })).toBe(true);
            expect(await producer.commands.executeCommand(MoveRangeCommand.id, { fromRange, toRange })).toBe(true);
            if (exactOnce) expect(captured.list.map((m) => m.id)).toEqual([SetSheetTableMutation.id, MoveRangeMutation.id]);

            const replica = setup();
            const { changed } = watchRangeOn(replica, fromRange);
            await replayBatch(replica, captured.list);
            if (exactOnce) expect(changed).toHaveBeenCalledExactlyOnceWith(fromRange, toRange);
            else expect(changed.mock.lastCall?.[1]).toEqual(toRange);
        }
    });

    it('drops the totals row and tracks future width growth when a subset becomes full-width via resize', async () => {
        const env = setup({ startRow: 1, endRow: 4, startColumn: 1, endColumn: 3 });
        await enableFooter(env);

        const refs = env.injector.get(RefRangeService);
        const subsetWithTotals = { startRow: 1, endRow: 4, startColumn: 2, endColumn: 3 };
        const expectedFull = { startRow: 1, endRow: 3, startColumn: 2, endColumn: 3 };
        const { changed } = watchRangeOn(env, subsetWithTotals);

        // Shrink Table to C2:D5 so C2:D5 now spans the full Table width -> must drop totals to C2:D4.
        expect(await env.commands.executeCommand(SetSheetTableCommand.id, { ...target, updateRange: { newRange: subsetWithTotals } })).toBe(true);
        expect(refs.getTableRange(sheet.unitId, sheet.subUnitId, subsetWithTotals)?.range).toEqual(expectedFull);
        expect(changed).toHaveBeenCalledExactlyOnceWith(subsetWithTotals, expectedFull, expect.objectContaining({ hasHeader: true }));

        // Growing the Table right to column E must widen the promoted full-width reference to C2:E4.
        expect(await env.commands.executeCommand(SetSheetTableCommand.id, {
            ...target,
            updateRange: { newRange: { startRow: 1, endRow: 4, startColumn: 2, endColumn: 4 } },
        })).toBe(true);
        expect(changed).toHaveBeenCalledTimes(2);
        expect(changed).toHaveBeenLastCalledWith(
            expectedFull,
            { startRow: 1, endRow: 3, startColumn: 2, endColumn: 4 },
            expect.objectContaining({ isFullWidth: true, hasHeader: true })
        );
    });

    it('emits the canonical totals-excluded range and preserves continuity when an ordinary range moves onto a Table with footer', async () => {
        const tableWithFooter = { startRow: 1, endRow: 4, startColumn: 1, endColumn: 3 };
        const env = setup(tableWithFooter);
        await enableFooter(env);

        const refs = env.injector.get(RefRangeService);
        const ordinarySource = { startRow: 1, endRow: 4, startColumn: 5, endColumn: 7 };
        const { changed } = watchRangeOn(env, ordinarySource);

        expect(await env.commands.executeCommand(MoveRangeCommand.id, { fromRange: ordinarySource, toRange: tableWithFooter })).toBe(true);
        expect(refs.getTableRange(sheet.unitId, sheet.subUnitId, tableWithFooter)?.range).toEqual(original);
        expect(changed).toHaveBeenCalledExactlyOnceWith(
            ordinarySource,
            original,
            expect.objectContaining({ before: ordinarySource, after: original, hasHeader: true })
        );

        // Next Table edit must start from exact previous `after` (B2:D4).
        expect(env.run(SheetTableInsertRowAtCommand.id, { ...target, index: 3 })).toBe(true);
        expect(changed).toHaveBeenCalledTimes(2);
        expect(changed).toHaveBeenLastCalledWith(
            original,
            tableWithFooter,
            expect.objectContaining({ before: original, rowIndex: 3, isFullWidth: true })
        );
    });

    it('emits once when replaying legacy InsertRowMutation + SetSheetTableMutation(updateRange) without rowEdit', async () => {
        const env = setup();
        const { changed } = watchRangeOn(env, original);
        const expanded = { ...original, endRow: 4 };

        await replayBatch(env, [
            { id: InsertRowMutation.id, params: { ...sheet, range: rowBand(3) } },
            { id: SetSheetTableMutation.id, params: { ...target, config: { updateRange: { newRange: expanded } } } },
        ]);

        expect(changed).toHaveBeenCalledExactlyOnceWith(
            original,
            expanded,
            expect.objectContaining({ before: original, after: expanded, isFullWidth: true, hasHeader: true })
        );
    });

    it('shifts subset watchers once when inserting or deleting columns before an empty trailing Table column', async () => {
        const env = setup();
        const [colC, colD, colE] = [colRange(2), colRange(3), colRange(4)];
        const col2Meta = expect.objectContaining({ columnIndex: 2, isFullWidth: false });

        // Append an empty trailing column E so Table is B2:E4 while last non-empty column is D.
        expect(env.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 4, count: 1 })).toBe(true);
        const { changed: changedC } = watchRangeOn(env, colC);
        const { changed: changedD } = watchRangeOn(env, colD);

        // Insert a column before C: MoveRangeMutation only shifts C2:D4 -> D2:E4 (leaving empty E unmoved).
        expect(env.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 2, count: 1 })).toBe(true);
        expect(changedC).toHaveBeenCalledExactlyOnceWith(colC, colD, col2Meta);
        expect(changedD).toHaveBeenCalledExactlyOnceWith(colD, colE, col2Meta);

        // Undo must cleanly restore C and D in one notification each.
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(changedC).toHaveBeenCalledTimes(2);
        expect(changedC).toHaveBeenLastCalledWith(colD, colC, col2Meta);
        expect(changedD).toHaveBeenCalledTimes(2);
        expect(changedD).toHaveBeenLastCalledWith(colE, colD, col2Meta);

        // Removing column C while trailing column E is still empty must also shift D -> C once and undo back to D.
        changedD.mockClear();
        expect(env.run(SheetTableRemoveColumnAtCommand.id, { ...target, index: 2, count: 1 })).toBe(true);
        expect(changedD).toHaveBeenCalledExactlyOnceWith(colD, colC, col2Meta);
        expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(changedD).toHaveBeenCalledTimes(2);
        expect(changedD).toHaveBeenLastCalledWith(colC, colD, col2Meta);
    });

    it('matches historical empty-trailing-column strip moves without shiftsCells', async () => {
        const producer = setup();
        expect(producer.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 4, count: 1 })).toBe(true);
        const captured = captureMutations(producer, undefined, (clone) => {
            if (clone.id === SetSheetTableMutation.id) {
                delete (clone.params as ISetSheetTableMutationParams).config.rowColOperation?.shiftsCells;
            }
            return clone;
        });
        expect(producer.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 2, count: 1 })).toBe(true);

        const replica = setup();
        expect(replica.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 4, count: 1 })).toBe(true);
        const [colC, colD, colE] = [colRange(2), colRange(3), colRange(4)];
        const { changed: changedC } = watchRangeOn(replica, colC);
        const { changed: changedD } = watchRangeOn(replica, colD);

        await replayBatch(replica, captured.list);
        const col2Meta = expect.objectContaining({ columnIndex: 2, isFullWidth: false });
        expect(changedC).toHaveBeenCalledExactlyOnceWith(colC, colD, col2Meta);
        expect(changedD).toHaveBeenCalledExactlyOnceWith(colD, colE, col2Meta);
    });

    it('matches step-by-step execution when ordinary MoveRange onto Table C and insert before C replay in one batch', async () => {
        const [colF, colC, colD] = [colRange(5), colRange(2), colRange(3)];
        const producer = setup();
        const { changed: stepChanged } = watchRangeOn(producer, colF);
        const captured = captureMutations(producer);
        const redoCaptured = captured.list;

        expect(await producer.commands.executeCommand(MoveRangeCommand.id, { fromRange: colF, toRange: colC })).toBe(true);
        expect(producer.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 2, count: 1 })).toBe(true);
        expect(stepChanged.mock.lastCall?.[1]).toEqual(colD);

        const undoCaptured: IMutationInfo[] = [];
        captured.switchBucket(undoCaptured);
        expect(await producer.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(await producer.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(stepChanged.mock.lastCall?.[1]).toEqual(colF);

        // Batch-replay both Redo operations in one tick on a fresh replica, then batch-replay both Undos in one tick.
        const replica = setup();
        const { changed: batchChanged } = watchRangeOn(replica, colF);

        await replayBatch(replica, redoCaptured);
        expect(batchChanged.mock.lastCall?.[1]).toEqual(colD);
        expect(batchChanged).toHaveBeenCalledTimes(2);

        await replayBatch(replica, undoCaptured);
        expect(batchChanged.mock.lastCall?.[1]).toEqual(colF);
        expect(batchChanged).toHaveBeenCalledTimes(4);
    });

    it('matches step-by-step execution when ordinary MoveRange onto a footer Table and append column E replay in one batch', async () => {
        const tableWithFooter = { startRow: 1, endRow: 4, startColumn: 1, endColumn: 3 };
        const ordinarySource = { startRow: 1, endRow: 4, startColumn: 5, endColumn: 7 };
        const expectedFinal = { startRow: 1, endRow: 3, startColumn: 1, endColumn: 4 };

        const producer = setup(tableWithFooter);
        await enableFooter(producer);
        const { changed: stepChanged } = watchRangeOn(producer, ordinarySource);
        const captured = captureMutations(producer);

        expect(await producer.commands.executeCommand(MoveRangeCommand.id, { fromRange: ordinarySource, toRange: tableWithFooter })).toBe(true);
        expect(producer.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 4, count: 1 })).toBe(true);
        expect(stepChanged.mock.lastCall?.[1]).toEqual(expectedFinal);

        const replica = setup(tableWithFooter);
        await enableFooter(replica);
        const { changed: batchChanged } = watchRangeOn(replica, ordinarySource);

        await replayBatch(replica, captured.list);
        expect(batchChanged).toHaveBeenCalledTimes(2);
        expect(batchChanged.mock.calls[0]?.[1]).toEqual(original);
        expect(batchChanged.mock.calls[1]?.[1]).toEqual(expectedFinal);
    });

    it('shifts a detached ordinary watcher when Table resize detaches it before a same-batch Table column insert', async () => {
        const [colD, colE] = [colRange(3), colRange(4)];
        const producer = setup();
        const { changed: stepChanged } = watchRangeOn(producer, colD);
        const captured = captureMutations(producer);

        // Shrink Table B2:D4 -> B2:C4 (detaches D2:D4 to ordinary), then insert before C (shifts C2:D4 -> D2:E4).
        expect(await producer.commands.executeCommand(SetSheetTableCommand.id, { ...target, updateRange: { newRange: { ...original, endColumn: 2 } } })).toBe(true);
        expect(producer.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 2, count: 1 })).toBe(true);
        expect(stepChanged.mock.lastCall?.[1]).toEqual(colE);

        const replica = setup();
        const { changed: batchChanged } = watchRangeOn(replica, colD);
        await replayBatch(replica, captured.list);
        expect(batchChanged.mock.lastCall?.[1]).toEqual(colE);
    });

    it('delivers same-batch DeleteSheetTable after an ordinary MoveRange attaches onto that Table', async () => {
        const [colF, colC] = [colRange(5), colRange(2)];
        const producer = setup();
        const captured = captureMutations(producer, [MoveRangeMutation.id, DeleteSheetTableMutation.id]);

        expect(await producer.commands.executeCommand(MoveRangeCommand.id, { fromRange: colF, toRange: colC })).toBe(true);
        expect(producer.run(DeleteSheetTableMutation.id, target)).toBe(true);

        const replica = setup();
        const { changed } = watchRangeOn(replica, colF);
        await replayBatch(replica, captured.list);

        // After attach (hasHeader: true) + delete (detach: no hasHeader), watcher must stay ordinary at C2:C4.
        expect(changed).toHaveBeenCalledTimes(2);
        expect(changed.mock.calls[0]?.[2]).toEqual(expect.objectContaining({ hasHeader: true }));
        expect(changed.mock.calls[1]?.[1]).toEqual(colC);
        expect(changed.mock.calls[1]?.[2]?.hasHeader).toBeUndefined();
    });

    it('tracks a watcher moved from Table A into Table B followed by Table B column insert in the same batch', async () => {
        const [colC, colG, colH] = [colRange(2), colRange(6), colRange(7)];
        const setupWithPeer = () => {
            const env = setup();
            expect(env.run(AddSheetTableMutation.id, {
                ...sheet,
                tableId: 'peer',
                name: 'Peer',
                range: { startRow: 1, endRow: 3, startColumn: 5, endColumn: 7 },
                header: ['X', 'Y', 'Z'],
            })).toBe(true);
            env.seed(2, 6, { v: 'G2' });
            env.seed(2, 7, { v: 'H2' });
            return env;
        };

        const producer = setupWithPeer();
        const { changed: stepChanged } = watchRangeOn(producer, colC);
        const captured = captureMutations(producer);

        expect(await producer.commands.executeCommand(MoveRangeCommand.id, { fromRange: colC, toRange: colG })).toBe(true);
        expect(producer.run(SheetTableInsertColumnAtCommand.id, { ...sheet, tableId: 'peer', index: 6, count: 1 })).toBe(true);
        expect(stepChanged.mock.lastCall?.[1]).toEqual(colH);

        const replica = setupWithPeer();
        const { changed: batchChanged } = watchRangeOn(replica, colC);
        await replayBatch(replica, captured.list);

        expect(batchChanged).toHaveBeenCalledTimes(2);
        expect(batchChanged.mock.calls[0]?.[1]).toEqual(colG);
        expect(batchChanged.mock.calls[1]?.[1]).toEqual(colH);
        expect(batchChanged.mock.calls[1]?.[2]).toEqual(expect.objectContaining({ columnIndex: 6, isFullWidth: false }));
    });

    it('tracks a cross-sheet MoveSheetTable followed by InsertRow on the destination sheet in the same batch', async () => {
        const expandedDest = { ...original, endRow: 4 };
        const producer = setup();
        const { changed: stepChanged } = watchRangeOn(producer, original);
        const captured = captureMutations(producer, [
            MoveRangeMutation.id,
            MoveSheetTableMutation.id,
            InsertRowMutation.id,
            SetSheetTableMutation.id,
        ]);

        expect(await producer.commands.executeCommand(MoveRangeCommand.id, {
            fromUnitId: sheet.unitId,
            toUnitId: sheet.unitId,
            fromSubUnitId: 'sheet',
            toSubUnitId: 'other',
            fromRange: original,
            toRange: original,
        })).toBe(true);
        expect(await producer.commands.executeCommand(InsertRowCommand.id, { unitId: sheet.unitId, subUnitId: 'other', range: rowBand(2) })).toBe(true);
        expect(stepChanged.mock.lastCall?.[1]).toEqual(expandedDest);
        expect(stepChanged.mock.lastCall?.[2]).toEqual(expect.objectContaining({ subUnitId: 'other', rowIndex: 2 }));

        const replica = setup();
        const { changed: batchChanged } = watchRangeOn(replica, original);
        await replayBatch(replica, captured.list);

        expect(batchChanged).toHaveBeenCalledTimes(2);
        expect(batchChanged.mock.calls[0]?.[2]).toEqual(expect.objectContaining({ subUnitId: 'other' }));
        expect(batchChanged.mock.calls[1]?.[1]).toEqual(expandedDest);
        expect(batchChanged.mock.calls[1]?.[2]).toEqual(expect.objectContaining({ subUnitId: 'other', rowIndex: 2, isFullWidth: true }));
    });

    it('keeps ordinary references outside a Table accurate when worksheet column or row deletion shrinks the Table', async () => {
        // 1) RemoveCol C & D (Table interior and right edge): ordinary E2:E4 -> D2:D4 (never null), undo restores E2:E4.
        // 2) RemoveRow 2: ordinary C2:C5 extending below Table shrinks to C2:C4 (not C2:C3), undo restores C2:C5.
        const cases = [
            { cmd: RemoveColCommand.id, range: colBand(2), before: colRange(4), after: colRange(3) },
            { cmd: RemoveColCommand.id, range: colBand(3), before: colRange(4), after: colRange(3) },
            { cmd: RemoveRowCommand.id, range: rowBand(2), before: colRange(2, 1, 4), after: colRange(2, 1, 3) },
        ];
        for (const { cmd, range, before, after } of cases) {
            const env = setup();
            const { changed } = watchRangeOn(env, before);
            expect(await env.commands.executeCommand(cmd, { ...sheet, range })).toBe(true);
            expect(changed).toHaveBeenCalledExactlyOnceWith(before, after);
            expect(await env.commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(changed).toHaveBeenCalledTimes(2);
            expect(changed).toHaveBeenLastCalledWith(after, before);
        }
    });

    it.each([{ fromCollab: true }, { fromChangeset: true }])('does not double-shift when independent drag precedes Table column removal in one batch (%o)', async (replayOptions) => {
        const [colB, colC, colD, colE] = [colRange(1), colRange(2), colRange(3), colRange(4)];
        const col1Meta = expect.objectContaining({ columnIndex: 1, isFullWidth: false });

        // Order 1: Independent drag C -> B followed by Table column removal at B.
        const producer = setup();
        const { changed: stepChanged } = watchRangeOn(producer, colD);
        const captured = captureMutations(producer);
        expect(await producer.commands.executeCommand(MoveRangeCommand.id, { fromRange: colC, toRange: colB })).toBe(true);
        expect(producer.run(SheetTableRemoveColumnAtCommand.id, { ...target, index: 1, count: 1 })).toBe(true);
        expect(stepChanged).toHaveBeenCalledExactlyOnceWith(colD, colC, col1Meta);

        const replica = setup();
        const { changed: batchChanged } = watchRangeOn(replica, colD);
        await replayBatch(replica, captured.list, replayOptions);
        expect(batchChanged).toHaveBeenCalledExactlyOnceWith(colD, colC, col1Meta);

        // Order 2 (symmetric): Undo of Table insert column at B followed by independent drag C -> B in one batch.
        const symProducer = setup();
        expect(symProducer.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 1, count: 1 })).toBe(true);
        const { changed: symStepChanged } = watchRangeOn(symProducer, colE);
        const symCaptured = captureMutations(symProducer);
        expect(await symProducer.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(await symProducer.commands.executeCommand(MoveRangeCommand.id, { fromRange: colC, toRange: colB })).toBe(true);
        expect(symStepChanged).toHaveBeenCalledExactlyOnceWith(colE, colD, col1Meta);

        const symReplica = setup();
        expect(symReplica.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 1, count: 1 })).toBe(true);
        const { changed: symBatchChanged } = watchRangeOn(symReplica, colE);
        await replayBatch(symReplica, symCaptured.list, replayOptions);
        expect(symBatchChanged).toHaveBeenCalledExactlyOnceWith(colE, colD, col1Meta);
    });

    it.each([{ fromCollab: true }, { fromChangeset: true }])('keeps live Table A binding after multi-hop batch Resize A -> Add B -> Delete B -> Undo A (%o)', async (replayOptions) => {
        const colD = colRange(3);
        const producer = setup();
        const captured = captureMutations(producer, [SetSheetTableMutation.id, AddSheetTableMutation.id, DeleteSheetTableMutation.id]);

        expect(await producer.commands.executeCommand(SetSheetTableCommand.id, { ...target, updateRange: { newRange: { ...original, endColumn: 2 } } })).toBe(true);
        expect(producer.run(AddSheetTableMutation.id, {
            ...sheet,
            tableId: 'temp-b',
            name: 'TempB',
            range: { startRow: 1, endRow: 3, startColumn: 3, endColumn: 5 },
            header: ['X', 'Y', 'Z'],
        })).toBe(true);
        expect(producer.run(DeleteSheetTableMutation.id, { ...sheet, tableId: 'temp-b' })).toBe(true);
        expect(await producer.commands.executeCommand(SetSheetTableCommand.id, { ...target, updateRange: { newRange: original } })).toBe(true);

        const replica = setup();
        const { changed } = watchRangeOn(replica, colD);
        await replayBatch(replica, captured.list, replayOptions);

        // After replay completes, Table A is restored and temp-b is gone -> inserting a row into A must notify D2:D5.
        changed.mockClear();
        expect(replica.run(SheetTableInsertRowAtCommand.id, { ...target, index: 3 })).toBe(true);
        expect(changed).toHaveBeenCalledExactlyOnceWith(colD, { ...colD, endRow: 4 }, expect.objectContaining({ rowIndex: 3, isFullWidth: false }));
    });

    it('atomically handles RemoveCol affecting deleted, shifted, shrunken Tables and an ordinary outside range together', async () => {
        const tableARange = colRange(1);
        const tableBRange = { startRow: 5, endRow: 7, startColumn: 1, endColumn: 3 };
        const tableCRange = { startRow: 1, endRow: 3, startColumn: 5, endColumn: 7 };
        const env = setup(tableARange);
        expect(env.run(AddSheetTableMutation.id, { ...sheet, tableId: 'table-b', name: 'TableB', range: tableBRange, header: ['B1', 'B2', 'B3'] })).toBe(true);
        expect(env.run(AddSheetTableMutation.id, { ...sheet, tableId: 'table-c', name: 'TableC', range: tableCRange, header: ['C1', 'C2', 'C3'] })).toBe(true);

        const subB = { startRow: 5, endRow: 7, startColumn: 2, endColumn: 3 };
        const outsideE = colRange(4, 5, 7);
        const { changed: watchA } = watchRangeOn(env, tableARange);
        const { changed: watchB } = watchRangeOn(env, subB);
        const { changed: watchC } = watchRangeOn(env, tableCRange);
        const { changed: watchOutside } = watchRangeOn(env, outsideE);

        expect(await env.commands.executeCommand(RemoveColCommand.id, { ...sheet, range: colBand(1) })).toBe(true);

        expect(watchA).toHaveBeenCalledExactlyOnceWith(tableARange, null);
        expect(watchB).toHaveBeenCalledExactlyOnceWith(subB, { startRow: 5, endRow: 7, startColumn: 1, endColumn: 2 }, expect.objectContaining({ columnIndex: 1 }));
        expect(watchC).toHaveBeenCalledExactlyOnceWith(tableCRange, { startRow: 1, endRow: 3, startColumn: 4, endColumn: 6 });
        expect(watchOutside).toHaveBeenCalledExactlyOnceWith(outsideE, colRange(3, 5, 7));
    });

    it('does not apply remaining batch ops to a watcher newly registered inside an earlier op callback', async () => {
        const [colF, colC, colD] = [colRange(5), colRange(2), colRange(3)];
        const producer = setup();
        const captured = captureMutations(producer);
        expect(await producer.commands.executeCommand(MoveRangeCommand.id, { fromRange: colF, toRange: colC })).toBe(true);
        expect(producer.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 2, count: 1 })).toBe(true);

        const replica = setup();
        let lateChanged: ReturnType<typeof vi.fn> | undefined;
        const { changed: firstChanged } = watchRangeOn(replica, colF, () => {
            if (!lateChanged) {
                // Registered during Op 1's callback while TableManager already reflects post-Op 2 state.
                lateChanged = watchRangeOn(replica, colD).changed;
            }
        });

        await replayBatch(replica, captured.list);
        expect(firstChanged.mock.lastCall?.[1]).toEqual(colD);
        expect(lateChanged).not.toHaveBeenCalled();
    });

    it('attaches an existing ordinary watcher when SheetTableRemoveRowCommand shrinks the Table to match its full column height', () => {
        const env = setup();
        const c2c3 = colRange(2, 1, 2);
        const c2c4 = colRange(2, 1, 3);
        const { changed: existingChanged } = watchRangeOn(env, c2c3);

        // Delete Table row 4 (index 3): Table shrinks B2:D4 -> B2:D3 with a strip MoveRange for trailing rows.
        env.select({ startRow: 3, endRow: 3, startColumn: 1, endColumn: 3 });
        expect(env.run(SheetTableRemoveRowCommand.id, target)).toBe(true);
        expect(existingChanged).toHaveBeenCalledExactlyOnceWith(c2c3, c2c3, expect.objectContaining({ hasHeader: true }));

        // Fresh watcher registered after row deletion and existing watcher must both expand to C2:C4 on append.
        const { changed: freshChanged } = watchRangeOn(env, c2c3);
        expect(env.run(SheetTableInsertRowAtCommand.id, { ...target, index: 3 })).toBe(true);
        expect(existingChanged).toHaveBeenCalledTimes(2);
        expect(existingChanged.mock.lastCall?.[1]).toEqual(c2c4);
        expect(freshChanged).toHaveBeenCalledExactlyOnceWith(c2c3, c2c4, expect.objectContaining({ rowIndex: 3, isFullWidth: false }));
    });

    it('does not replay already-enqueued ops onto a watcher registered before flush in both local Command and batch replay', async () => {
        const [colC, colD, colF] = [colRange(2), colRange(3), colRange(5)];
        const colDGrown = colRange(3, 1, 4);

        // 1. Local Command path: register new watcher on D2:D4 right after MoveRangeMutation before command flush.
        const local = setup();
        const { changed: origLocalChanged } = watchRangeOn(local, colC);
        let lateLocalChanged: ReturnType<typeof vi.fn> | undefined;
        const hook = local.commands.onCommandExecuted((cmd) => {
            if (cmd.id === MoveRangeMutation.id && !lateLocalChanged) {
                lateLocalChanged = watchRangeOn(local, colD).changed;
            }
        });
        onTestFinished(() => hook.dispose());

        expect(local.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 2, count: 1 })).toBe(true);
        expect(origLocalChanged).toHaveBeenCalledExactlyOnceWith(colC, colD, expect.objectContaining({ columnIndex: 2 }));
        expect(lateLocalChanged).not.toHaveBeenCalled();

        expect(local.run(SheetTableInsertRowAtCommand.id, { ...target, index: 3 })).toBe(true);
        expect(origLocalChanged.mock.lastCall?.[1]).toEqual(colDGrown);
        expect(lateLocalChanged).toHaveBeenCalledExactlyOnceWith(colD, colDGrown, expect.objectContaining({ rowIndex: 3 }));

        // 2. Batch replay path: register new watcher after mutations are enqueued but before microtask flush.
        const producer = setup();
        const captured = captureMutations(producer);
        expect(producer.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 2, count: 1 })).toBe(true);

        const replica = setup();
        const { changed: origBatchChanged } = watchRangeOn(replica, colC);
        for (const m of captured.list) expect(replica.commands.syncExecuteCommand(m.id, m.params, { fromCollab: true })).toBe(true);
        const { changed: lateBatchChanged } = watchRangeOn(replica, colD);
        await Promise.resolve();

        expect(origBatchChanged).toHaveBeenCalledExactlyOnceWith(colC, colD, expect.objectContaining({ columnIndex: 2 }));
        expect(lateBatchChanged).not.toHaveBeenCalled();

        expect(replica.run(SheetTableInsertRowAtCommand.id, { ...target, index: 3 })).toBe(true);
        expect(origBatchChanged.mock.lastCall?.[1]).toEqual(colDGrown);
        expect(lateBatchChanged).toHaveBeenCalledExactlyOnceWith(colD, colDGrown, expect.objectContaining({ rowIndex: 3 }));

        // 3. Registered between Op 1 (MoveRange F->C) and Op 2 (insert before C) in the same batch: skips Op 1, receives Op 2.
        const midProducer = setup();
        const midCap = captureMutations(midProducer);
        const op1Mutations = midCap.list;
        const op2Mutations: IMutationInfo[] = [];
        expect(await midProducer.commands.executeCommand(MoveRangeCommand.id, { fromRange: colF, toRange: colC })).toBe(true);
        midCap.switchBucket(op2Mutations);
        expect(midProducer.run(SheetTableInsertColumnAtCommand.id, { ...target, index: 2, count: 1 })).toBe(true);

        const midReplica = setup();
        const { changed: firstMidChanged } = watchRangeOn(midReplica, colF);
        for (const m of op1Mutations) expect(midReplica.commands.syncExecuteCommand(m.id, m.params, { fromCollab: true })).toBe(true);
        const { changed: secondMidChanged } = watchRangeOn(midReplica, colC);
        await replayBatch(midReplica, op2Mutations);

        expect(firstMidChanged.mock.lastCall?.[1]).toEqual(colD);
        expect(secondMidChanged).toHaveBeenCalledExactlyOnceWith(colC, colD, expect.objectContaining({ columnIndex: 2 }));
    });

    it.each([{ fromCollab: true }, { fromChangeset: true }])('preserves worksheet translation when followed immediately by Table Resize in one batch (%o)', async (replayOptions) => {
        const [colC, colB] = [colRange(2), colRange(1)];
        const [c1c3, c1c2] = [colRange(2, 0, 2), colRange(2, 0, 1)];

        // Column direction: RemoveCol(A) shifts B2:D4 -> A2:C4 (C -> B), then Resize A2:C4 -> A2:B4.
        const colProducer = setup();
        const { changed: colStepChanged } = watchRangeOn(colProducer, colC);
        const colCaptured = captureMutations(colProducer, [RemoveColMutation.id, SetSheetTableMutation.id]);
        expect(await colProducer.commands.executeCommand(RemoveColCommand.id, { ...sheet, range: colBand(0) })).toBe(true);
        expect(await colProducer.commands.executeCommand(SetSheetTableCommand.id, { ...target, updateRange: { newRange: { startRow: 1, endRow: 3, startColumn: 0, endColumn: 1 } } })).toBe(true);
        expect(colStepChanged).toHaveBeenCalledExactlyOnceWith(colC, colB);

        const colReplica = setup();
        const { changed: colBatchChanged } = watchRangeOn(colReplica, colC);
        await replayBatch(colReplica, colCaptured.list, replayOptions);
        expect(colBatchChanged).toHaveBeenCalledExactlyOnceWith(colC, colB);

        // Row direction: RemoveRow(0) shifts B2:D4 -> B1:D3 (C2:C4 -> C1:C3), then Resize B1:D3 -> B1:D2 (C1:C3 -> C1:C2).
        const rowProducer = setup();
        const { changed: rowStepChanged } = watchRangeOn(rowProducer, colC);
        const rowCaptured = captureMutations(rowProducer, [RemoveRowMutation.id, SetSheetTableMutation.id]);
        expect(await rowProducer.commands.executeCommand(RemoveRowCommand.id, { ...sheet, range: rowBand(0) })).toBe(true);
        expect(await rowProducer.commands.executeCommand(SetSheetTableCommand.id, { ...target, updateRange: { newRange: { startRow: 0, endRow: 1, startColumn: 1, endColumn: 3 } } })).toBe(true);
        expect(rowStepChanged.mock.calls.map((c) => c[1])).toEqual([c1c3, c1c2]);

        const rowReplica = setup();
        const { changed: rowBatchChanged } = watchRangeOn(rowReplica, colC);
        await replayBatch(rowReplica, rowCaptured.list, replayOptions);
        expect(rowBatchChanged.mock.calls.map((c) => c[1])).toEqual([c1c3, c1c2]);
    });
});

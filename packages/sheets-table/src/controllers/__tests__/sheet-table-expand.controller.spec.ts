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

import type { ICellData, IMutationInfo, IWorkbookData, Workbook } from '@univerjs/core';
import {
    CanceledError,
    CellValueType,
    generateRandomId,
    ICommandService,
    IPermissionService,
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
import { FormulaDataModel } from '@univerjs/engine-formula';
import {
    IExclusiveRangeService,
    SetRangeValuesCommand,
    SetRangeValuesMutation,
    SheetInterceptorService,
    VALIDATE_CELL,
    WorksheetEditPermission,
} from '@univerjs/sheets';
import { afterEach, describe, expect, it } from 'vitest';
import type { ITableOptions } from '../../types/type';
import { AddSheetTableMutation } from '../../commands/mutations/add-sheet-table.mutation';
import { SetSheetTableMutation } from '../../commands/mutations/set-sheet-table.mutation';
import enUS from '../../locale/en-US';
import zhCN from '../../locale/zh-CN';
import { TableManager } from '../../models/table-manager';
import { UniverSheetsTablePlugin } from '../../plugin';
import { TableColumnFilterTypeEnum } from '../../types/enum';
import { SheetTableExpandController } from '../sheet-table-expand.controller';
import '@univerjs/sheets/facade';

const target = { unitId: 'book', subUnitId: 'sheet' };
const original = { startRow: 1, endRow: 3, startColumn: 1, endColumn: 3 };
const instances: Univer[] = [];

function setup(options: ITableOptions = {}, header = ['Product', 'Cost', 'Qty']) {
    const univer = new Univer();
    instances.push(univer);
    const injector = univer.__getInjector();
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.ZH_CN]: zhCN, [LocaleType.EN_US]: enUS });
    locale.setLocale(LocaleType.ZH_CN);
    locale.setDirection('ltr');
    univer.registerPlugin(UniverSheetsTablePlugin);
    const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
        id: 'book',
        appVersion: '1.0.0',
        name: 'Book',
        locale: LocaleType.ZH_CN,
        styles: {},
        sheetOrder: ['sheet', 'other'],
        sheets: {
            sheet: {
                id: 'sheet',
                name: 'Sheet',
                rowCount: 20,
                columnCount: 20,
                cellData: {
                    1: { 1: { v: header[0] }, 2: { v: header[1] }, 3: { v: header[2] } },
                    2: { 1: { v: 'Pen' }, 2: { v: 35 } },
                    3: { 1: { v: 'Paper' }, 2: { v: 35 } },
                },
                mergeData: [{ startRow: 10, endRow: 11, startColumn: 1, endColumn: 2 }],
            },
            other: { id: 'other', name: 'Other', rowCount: 20, columnCount: 20, cellData: {} },
        },
    });
    const instancesService = injector.get(IUniverInstanceService);
    instancesService.focusUnit('book');
    const sheet = workbook.getActiveSheet();
    const commands = injector.get(ICommandService);
    const history = injector.get(IUndoRedoService);
    const service = injector.get(SheetInterceptorService);
    const manager = injector.get(TableManager);
    injector.get(SheetTableExpandController);
    const range = { ...original, endRow: options.showFooter ? 4 : 3 };
    commands.syncExecuteCommand(AddSheetTableMutation.id, { ...target, tableId: 'orders', name: 'Orders', range, header, options });
    const table = manager.getTableById('book', 'orders')!;
    function seed(row: number, col: number, cell: ICellData) {
        expect(commands.syncExecuteCommand(SetRangeValuesMutation.id, {
            ...target,
            cellValue: { [row]: { [col]: cell } },
        })).toBe(true);
    }
    function write(row: number, col: number, value: ICellData, redoUndoId?: string) {
        return commands.syncExecuteCommand(SetRangeValuesCommand.id, {
            ...target,
            value,
            redoUndoId,
            range: { startRow: row, endRow: row, startColumn: col, endColumn: col },
        });
    }
    async function edit(row: number, col: number, value: ICellData = { v: 77 }) {
        const id = generateRandomId();
        if (!write(row, col, value, id)) {
            return false;
        }
        const result = await service.onValidateCell(workbook, sheet, row, col, id);
        if (result === false) {
            history.rollback(id, target.unitId);
        }
        return result;
    }
    const undo = () => expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
    const redo = () => expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(true);
    return { injector, instancesService, sheet, workbook, commands, history, service, manager, table, seed, write, edit, undo, redo };
}

afterEach(() => instances.splice(0).forEach((univer) => univer.dispose()));

describe('Table expansion after editor validation', () => {
    it('adds a row without consuming the input or an earlier history entry', async () => {
        const { table, sheet, write, edit, undo, redo } = setup();
        write(8, 8, { v: 'earlier' });
        await edit(4, 2);
        expect(table.getRange()).toEqual({ ...original, endRow: 4 });
        undo();
        expect(table.getRange()).toEqual(original);
        expect(sheet.getCellRaw(4, 2)?.v).toBe(77);
        undo();
        expect(sheet.getCellRaw(4, 2)?.v).toBeUndefined();
        expect(sheet.getCellRaw(8, 8)?.v).toBe('earlier');
        redo();
        expect(sheet.getCellRaw(4, 2)?.v).toBe(77);
        expect(table.getRange()).toEqual(original);
        redo();
        expect(table.getRange().endRow).toBe(4);
    });

    it.each([
        [2, 77, '列1'],
        [1, 'Item', 'Item'],
        [1, 'Cost', 'Cost2'],
        [1, 'cost', 'cost2'],
        [1, '　Cost', '　Cost2'],
    ] as const)('appends a stable column for %i / %s', async (row, input, name) => {
        const { table, sheet, seed, edit, undo, redo } = setup();
        seed(4, 4, { v: 'outside' });
        await edit(row, 4, { v: input });
        const column = table.getTableColumnByIndex(3)!;
        expect(table.getRange()).toEqual({ ...original, endColumn: 4 });
        expect(column.displayName).toBe(name);
        expect(sheet.getCell(1, 4)?.v).toBe(name);
        expect(sheet.getCellRaw(1, 4)?.v).toBe(name);
        undo();
        expect(table.getRange()).toEqual(original);
        expect(sheet.getCellRaw(row, 4)?.v).toBe(input);
        expect(sheet.getCell(1, 4)?.v).toBe(row === 1 ? input : undefined);
        undo();
        expect(sheet.getCellRaw(row, 4)?.v).toBeUndefined();
        redo();
        expect(sheet.getCellRaw(row, 4)?.v).toBe(input);
        expect(table.getRange()).toEqual(original);
        redo();
        expect(table.getTableColumnByIndex(3)?.id).toBe(column.id);
        expect(sheet.getCell(1, 4)?.v).toBe(name);
        expect(sheet.getCellRaw(1, 4)?.v).toBe(name);
        expect(sheet.getCellRaw(4, 4)?.v).toBe('outside');
    });

    it('stores a duplicate numeric heading as text and restores its number on undo', async () => {
        const { sheet, edit, undo, redo } = setup({}, ['Product', '5', 'Qty']);
        await edit(1, 4, { v: 5 });
        expect(sheet.getCellRaw(1, 4)).toMatchObject({ v: '52', t: CellValueType.STRING });
        undo();
        expect(sheet.getCellRaw(1, 4)).toMatchObject({ v: 5, t: CellValueType.NUMBER });
        redo();
        expect(sheet.getCellRaw(1, 4)).toMatchObject({ v: '52', t: CellValueType.STRING });
    });

    it('persists the same unique heading in the cell and table after reloading', async () => {
        const { injector, edit, table } = setup();
        await edit(1, 4, { v: 'Cost' });
        const snapshot: IWorkbookData = JSON.parse(JSON.stringify(FUniver.newAPI(injector).getActiveWorkbook()!.save()));
        expect(snapshot.sheets.sheet?.cellData?.[1]?.[4]?.v).toBe('Cost2');

        const reopened = new Univer();
        instances.push(reopened);
        reopened.registerPlugin(UniverSheetsTablePlugin);
        const workbook = reopened.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, snapshot);
        const restored = reopened.__getInjector().get(TableManager).getTableById('book', 'orders')!;
        expect(restored.getTableColumnByIndex(3)?.id).toBe(table.getTableColumnByIndex(3)?.id);
        expect(restored.getColumnNameByIndex(3)).toBe('Cost2');
        expect(workbook.getActiveSheet().getCell(1, 4)?.v).toBe('Cost2');
        expect(workbook.getActiveSheet().getCellRaw(1, 4)?.v).toBe('Cost2');
    });

    it('undoes only the generated heading and preserves the cell format', async () => {
        const { sheet, edit, seed, undo, redo } = setup();
        seed(1, 4, { s: { bl: 1 } });
        const style = sheet.getCellRaw(1, 4)?.s;
        await edit(2, 4);
        expect(sheet.getCellRaw(1, 4)).toMatchObject({ v: '列1', s: style });
        undo();
        expect(sheet.getCellRaw(1, 4)).toEqual({ s: style });
        expect(sheet.getCellRaw(2, 4)?.v).toBe(77);
        redo();
        expect(sheet.getCellRaw(1, 4)).toMatchObject({ v: '列1', s: style });
    });

    it('restores the typed rich text when undoing a disambiguated heading', async () => {
        const { sheet, edit, undo } = setup();
        const p = { id: 'rich', body: { dataStream: 'Cost\r\n' }, documentStyle: {} };
        await edit(1, 4, { p });
        expect(sheet.getCellRaw(1, 4)?.v).toBe('Cost2');
        expect(sheet.getCellRaw(1, 4)?.p).toBeUndefined();
        undo();
        expect(sheet.getCellRaw(1, 4)?.p).toEqual(p);
    });

    it.each([[0, 2], [2, 0], [4, 4], [5, 2], [2, 5], [2, 2]])('ignores non-adjacent edits at %i,%i', async (row, col) => {
        const { edit, table, history } = setup();
        await edit(row, col);
        expect(table.getRange()).toEqual(original);
        expect(history.getUndoRedoStatus('book').undos).toBe(1);
    });

    it.each<ICellData>([{ v: 0 }, { v: false }, { v: 'text' }, { f: '=""' }, { si: 'shared' }, { p: { id: 'rich', body: { dataStream: 'rich\r\n' }, documentStyle: {} } }])('respects other content in the new row (%j)', async (cell) => {
        const { edit, seed, table, sheet, undo } = setup();
        seed(4, 3, cell);
        const before = { ...sheet.getCellRaw(4, 3) };
        await edit(4, 2);
        expect(table.getRange()).toEqual(original);
        undo();
        expect(sheet.getCellRaw(4, 2)?.v).toBeUndefined();
        expect(sheet.getCellRaw(4, 3)).toEqual(before);
    });

    it.each([1, 3])('checks the entire added column including row %i', async (row) => {
        const { seed, edit, table, sheet } = setup();
        seed(row, 4, { v: 'block' });
        await edit(2, 4);
        expect(table.getRange()).toEqual(original);
        expect(sheet.getCellRaw(row, 4)?.v).toBe('block');
    });

    it.each<ICellData>([{ v: 0 }, { v: false, t: CellValueType.BOOLEAN }, { f: '=""', v: null }])('allows overwrites, formatting and outside values (%j)', async (value) => {
        const { seed, edit, table, sheet, undo } = setup();
        seed(4, 0, { v: 1 });
        seed(4, 1, { s: { bl: 1 } });
        seed(4, 2, { v: 'old' });
        await edit(4, 2, value);
        expect(table.getRange().endRow).toBe(4);
        undo();
        expect(sheet.getCellRaw(4, 2)?.v).not.toBe('old');
        undo();
        expect(sheet.getCellRaw(4, 2)?.v).toBe('old');
        expect(sheet.getCellRaw(4, 1)?.s).toBeDefined();
        expect(sheet.getCellRaw(4, 0)?.v).toBe(1);
    });

    it('reuses the first available localized column number', async () => {
        const { edit, table } = setup({}, ['列1', 'Cost', '列3']);
        await edit(2, 4);
        expect(table.getColumnNameByIndex(3)).toBe('列2');
    });

    it('keeps unrepresentable header formulas and blank headings as ordinary input', async () => {
        const { edit, table, sheet, undo } = setup();
        await edit(1, 4, { f: '=1+2' });
        expect(table.getRange()).toEqual(original);
        expect(sheet.getCellRaw(1, 4)?.f).toBe('=1+2');
        undo();
        await edit(1, 4, { v: '　' });
        expect(table.getRange()).toEqual(original);
    });

    it('allows only column expansion with totals and never fills a hidden header', async () => {
        const { edit, table, sheet, undo } = setup({ showFooter: true, showHeader: false });
        await edit(5, 1);
        expect(table.getRange().endRow).toBe(4);
        await edit(2, 4);
        expect(table.getRange()).toEqual({ ...original, endRow: 4, endColumn: 4 });
        expect(sheet.getCell(1, 4)?.v).toBeUndefined();
        undo();
        expect(sheet.getCellRaw(2, 4)?.v).toBe(77);
        expect(table.getRange().endColumn).toBe(3);
    });

    it('keeps the existing filter without hiding the new row', async () => {
        const { manager, sheet, table, edit } = setup();
        manager.addFilter('book', 'orders', 0, { filterType: TableColumnFilterTypeEnum.manual, values: ['Paper'] });
        expect(sheet.getRowFiltered(2)).toBe(true);
        await edit(4, 1, { v: 'Apple' });
        expect(table.getRange().endRow).toBe(4);
        expect(sheet.getRowFiltered(2)).toBe(true);
        expect(sheet.getRowFiltered(4)).toBe(false);
    });

    it('ignores clears, unchanged text, standalone writes and validation without an editor ID', async () => {
        const { edit, write, service, workbook, sheet, seed, table } = setup();
        seed(4, 2, { v: 'same' });
        await edit(4, 2, { v: 'same', s: { bl: 1 } });
        await edit(4, 2, { v: null });
        write(4, 2, { v: 23 }, 'script');
        await service.onValidateCell(workbook, sheet, 4, 2);
        expect(table.getRange()).toEqual(original);
        expect(sheet.getCellRaw(4, 2)?.v).toBe(23);
    });

    it('keeps Facade writes next to the table outside editor validation', () => {
        const { injector, table, sheet, undo } = setup();
        const api = FUniver.newAPI(injector);
        api.getActiveWorkbook()!.getActiveSheet().getRange('C5').setValue(77);
        expect(sheet.getCellRaw(4, 2)?.v).toBe(77);
        expect(table.getRange()).toEqual(original);
        undo();
        expect(sheet.getCellRaw(4, 2)?.v).toBeUndefined();
    });

    it('skips overlapping tables, ambiguous boundaries, exclusive ranges, spills and denied edits', async () => {
        const { edit, commands, injector, table, manager, sheet } = setup();
        const add = (startRow: number, startColumn: number) => commands.syncExecuteCommand(AddSheetTableMutation.id, {
            ...target,
            tableId: 'other',
            name: 'Other',
            header: ['x'],
            range: { startRow, endRow: 5, startColumn, endColumn: startColumn },
        });
        add(4, 3);
        await edit(4, 2);
        expect(table.getRange()).toEqual(original);
        manager.deleteTable('book', 'other');
        await edit(4, 2, { v: null });
        add(4, 0);
        await edit(4, 1);
        expect(table.getRange()).toEqual(original);
        expect(manager.getTableById('book', 'other')?.getRange().endColumn).toBe(0);
        manager.deleteTable('book', 'other');
        const exclusive = injector.get(IExclusiveRangeService);
        exclusive.addExclusiveRange('book', 'sheet', 'external', [{
            groupId: 'block',
            range: { startRow: 1, endRow: 1, startColumn: 4, endColumn: 4 },
        }]);
        await edit(2, 4);
        expect(table.getRange()).toEqual(original);
        exclusive.clearExclusiveRanges('book', 'sheet', 'external');
        injector.get(FormulaDataModel).setArrayFormulaRange({
            book: { sheet: { 0: { 4: { startRow: 0, endRow: 1, startColumn: 4, endColumn: 4 } } } },
        });
        await edit(2, 4, { v: 78 });
        expect(table.getRange()).toEqual(original);
        injector.get(FormulaDataModel).setArrayFormulaRange({});
        injector.get(IPermissionService).updatePermissionPoint(new WorksheetEditPermission('book', 'sheet').id, false);
        expect(await edit(2, 4, { v: 79 })).toBe(false);
        expect(table.getRange()).toEqual(original);
        expect(sheet.getCellRaw(2, 4)?.v).toBe(78);
    });

    it('keeps the accepted input when editing rights change before validation completes', async () => {
        const { edit, service, injector, table, history, sheet } = setup();
        const pending = Promise.withResolvers<boolean>();
        service.writeCellInterceptor.intercept(VALIDATE_CELL, { handler: () => pending.promise });
        const result = edit(4, 2);
        injector.get(IPermissionService).updatePermissionPoint(new WorksheetEditPermission('book', 'sheet').id, false);
        pending.resolve(true);
        expect(await result).toBe(true);
        expect(table.getRange()).toEqual(original);
        expect(sheet.getCellRaw(4, 2)?.v).toBe(77);
        expect(history.getUndoRedoStatus('book').undos).toBe(1);
    });

    it('does not extend across a merge in the strip', async () => {
        const { edit, commands, table } = setup();
        const range = { ...original, endRow: 9 };
        commands.syncExecuteCommand(SetSheetTableMutation.id, { ...target, tableId: 'orders', config: { updateRange: { newRange: range } } });
        await edit(10, 3);
        expect(table.getRange()).toEqual(range);
    });

    it('waits for rejection and leaves the original rollback on top', async () => {
        const { history, service, write, edit, table, sheet, undo } = setup();
        write(7, 7, { v: 'previous' });
        service.writeCellInterceptor.intercept(VALIDATE_CELL, {
            handler: async (result, _location, next) => {
                await result;
                return next(Promise.resolve(false))!;
            },
        });
        expect(await edit(2, 4)).toBe(false);
        expect(table.getRange()).toEqual(original);
        expect(sheet.getCellRaw(2, 4)?.v).toBeUndefined();
        expect(history.getUndoRedoStatus('book').undos).toBe(1);
        undo();
        expect(sheet.getCellRaw(7, 7)?.v).toBeUndefined();
    });

    it('propagates a validation exception without disabling later expansion', async () => {
        const { edit, service, table } = setup();
        const remove = service.writeCellInterceptor.intercept(VALIDATE_CELL, {
            handler: () => Promise.reject(new Error('validation')),
        });
        await expect(edit(4, 2)).rejects.toThrow('validation');
        expect(table.getRange()).toEqual(original);
        remove();
        await edit(4, 2, { v: 'retry' });
        expect(table.getRange().endRow).toBe(4);
    });

    it.each(['undo', 'overwrite', 'sheet', 'workbook', 'dispose', 'plugin', 'replace table'])('drops late validation after %s', async (action) => {
        const { injector, service, instancesService, workbook, table, manager, edit, undo, seed } = setup();
        const pending = Promise.withResolvers<boolean>();
        service.writeCellInterceptor.intercept(VALIDATE_CELL, { handler: () => pending.promise });
        const result = edit(4, 2);
        if (action === 'undo') {
            undo();
        } else if (action === 'overwrite') {
            seed(4, 2, { v: 88 });
        } else if (action === 'sheet') {
            workbook.setActiveSheet(workbook.getSheetBySheetId('other')!);
        } else if (action === 'workbook') {
            instancesService.focusUnit(null);
        } else if (action === 'plugin') {
            injector.get(SheetTableExpandController).dispose();
        } else if (action === 'replace table') {
            manager.deleteTable('book', 'orders');
            manager.addTable('book', 'sheet', 'Orders', original, ['A', 'B', 'C'], 'orders');
        } else {
            instancesService.disposeUnit('book');
        }
        pending.resolve(true);
        expect(await result).toBe(true);
        if (action === 'dispose') {
            expect(manager.getTableById('book', 'orders')).toBeUndefined();
            return;
        }
        expect(table.getRange()).toEqual(original);
        if (action === 'replace table') {
            expect(manager.getTableById('book', 'orders')?.getRange()).toEqual(original);
        }
    });

    it.each([true, false])('never appends a late expansion to a newer edit (same cell %s)', async (same) => {
        const { edit, service, table, undo, sheet } = setup();
        const pending = Promise.withResolvers<boolean>();
        const remove = service.writeCellInterceptor.intercept(VALIDATE_CELL, { handler: () => pending.promise });
        const first = edit(4, 2);
        remove();
        await edit(same ? 4 : 2, same ? 2 : 4, { v: 88 });
        pending.resolve(true);
        await first;
        expect(table.getRange()).toEqual(same ? { ...original, endRow: 4 } : { ...original, endColumn: 4 });
        undo();
        expect(table.getRange()).toEqual(original);
        undo();
        expect(sheet.getCellRaw(4, 2)?.v).toBe(77);
    });

    it.each([
        [SetSheetTableMutation.id, false],
        [SetSheetTableMutation.id, true],
        [SetRangeValuesMutation.id, false],
        [SetRangeValuesMutation.id, true],
    ] as const)('keeps the input if %s fails (throws %s)', async (id, throws) => {
        const { commands, table, history, edit, sheet, undo } = setup();
        const blocked = commands.beforeCommandExecuted((command) => {
            if (command.id === id && (id === SetSheetTableMutation.id || table.getRange().endColumn === 4)) {
                throw throws ? new Error('blocked') : new CanceledError();
            }
        });
        expect(await edit(1, 4, { v: 'Cost' })).toBe(true);
        blocked.dispose();
        expect(table.getRange()).toEqual(original);
        expect(sheet.getCellRaw(1, 4)?.v).toBe('Cost');
        expect(history.getUndoRedoStatus('book').undos).toBe(1);
        undo();
        await edit(1, 4, { v: 'Cost' });
        expect(table.getColumnNameByIndex(3)).toBe('Cost2');
    });

    it('replays native mutations once with another locale and another active sheet', async () => {
        const local = setup();
        const peer = setup();
        peer.injector.get(LocaleService).setLocale(LocaleType.EN_US);
        peer.workbook.setActiveSheet(peer.workbook.getSheetBySheetId('other')!);
        const mutations: IMutationInfo[] = [];
        const listener = local.commands.onCommandExecuted(({ id, params }) => {
            if (id === SetRangeValuesMutation.id || id === SetSheetTableMutation.id) {
                mutations.push(JSON.parse(JSON.stringify({ id, params })));
            }
        });
        await local.edit(2, 4);
        listener.dispose();
        for (const mutation of mutations) {
            expect(peer.commands.syncExecuteCommand(mutation.id, mutation.params, { fromCollab: true })).toBe(true);
        }
        const column = local.table.getTableColumnByIndex(3)!;
        expect(peer.sheet.getCellRaw(2, 4)?.v).toBe(77);
        expect(peer.sheet.getCellRaw(1, 4)?.v).toBe('列1');
        expect(peer.table.getRange()).toEqual({ ...original, endColumn: 4 });
        expect(peer.table.getTableColumnByIndex(3)).toMatchObject({ id: column.id, displayName: '列1' });
        expect(peer.history.getUndoRedoStatus('book').undos).toBe(0);
        const resource = JSON.parse(JSON.stringify(peer.manager.toJSON('book')));
        peer.manager.deleteTable('book', 'orders');
        peer.manager.fromJSON('book', resource);
        expect(peer.manager.getTableById('book', 'orders')?.getTableColumnByIndex(3)).toMatchObject({ id: column.id, displayName: '列1' });
    });
});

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

import type { IMutationInfo, IWorkbookData, Workbook } from '@univerjs/core';
import { ICommandService, IConfigService, IUndoRedoService, IUniverInstanceService, LocaleType, RedoCommand, UndoCommand, Univer, UniverInstanceType } from '@univerjs/core';
import { ISuperTableService } from '@univerjs/engine-formula';
import { CopySheetCommand, RemoveSheetCommand, SheetLazyExecuteScheduleService, SHEETS_PLUGIN_CONFIG_KEY } from '@univerjs/sheets';
import enUS from '@univerjs/sheets/locale/en-US';
import zhCN from '@univerjs/sheets/locale/zh-CN';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { AddSheetTableCommand } from '../../commands/commands/add-sheet-table.command';
import { AddSheetTableMutation } from '../../commands/mutations/add-sheet-table.mutation';
import { DeleteSheetTableMutation } from '../../commands/mutations/delete-sheet-table.mutation';
import { reserveCopiedTableName } from '../../commands/utils/copy-table';
import tableEnUS from '../../locale/en-US';
import tableZhCN from '../../locale/zh-CN';
import { TableManager } from '../../models/table-manager';
import { UniverSheetsTablePlugin } from '../../plugin';

function setup(locale = LocaleType.EN_US) {
    const univer = new Univer({
        locale,
        locales: {
            [LocaleType.EN_US]: { ...enUS, ...tableEnUS },
            [LocaleType.ZH_CN]: { ...zhCN, ...tableZhCN },
        },
    });
    onTestFinished(() => univer.dispose());
    univer.registerPlugin(UniverSheetsTablePlugin);
    const injector = univer.__getInjector();
    const book = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
        id: 'book',
        sheetOrder: ['source', 'other'],
        sheets: {
            source: {
                id: 'source',
                name: 'Source',
                rowCount: 50,
                columnCount: 20,
                cellData: {
                    0: { 0: { v: 'Units' }, 1: { v: 'Total' }, 3: { v: 'Price' } },
                    1: { 0: { v: 2 }, 1: { f: '=Sales[@Units]*2' }, 3: { v: 3 } },
                    2: { 0: { v: 5 }, 3: { v: 7 } },
                    5: {
                        0: { f: '=SUM(Sales[Units])', v: 7 },
                        1: { f: '=SUM(Sales)' },
                        2: { f: '="Sales[Units]"' },
                        3: { f: '=SUM(Sales[Units],Rates[Price],External[Tax])' },
                        4: { f: '=SUM([remote]!Sales[Units])' },
                        5: { f: '=SUM(sales[Units])+SUM(SALES[Units])' },
                        6: { f: '=SUM(A2:A3)' },
                        7: { f: '=SUM(Sales[[#Data],[Units]])' },
                        8: { f: '=SUM(Sales[Units])&"Sales[Units]"' },
                        9: { f: '=SUM([Units])' },
                    },
                },
            },
            other: { id: 'other', name: 'Sales_2', rowCount: 10, columnCount: 10, cellData: { 0: { 0: { f: '=SUM(Sales[Units])' } } } },
        },
    });
    injector.get(IUniverInstanceService).focusUnit('book');
    const commands = injector.get(ICommandService);
    const manager = injector.get(TableManager);
    const tables = injector.get(ISuperTableService);
    const source = { unitId: 'book', subUnitId: 'source' };
    for (const [name, startColumn, endColumn] of [['Sales', 0, 1], ['Rates', 3, 3]] as const) {
        expect(commands.syncExecuteCommand(AddSheetTableCommand.id, {
            ...source,
            id: name,
            name,
            range: { startRow: 0, endRow: 2, startColumn, endColumn },
        })).toBe(true);
    }
    const total = manager.getTable('book', 'Sales')!.getTableColumnByIndex(1)!;
    total.formula = '=Sales[@Units]*SUM(Rates[Price])';
    total.formulaIsArray = true;
    total.totalsRowFunction = 'custom';
    total.totalsRowFormula = 'SUBTOTAL(109,Sales[Units])';
    const copy = () => {
        expect(commands.syncExecuteCommand(CopySheetCommand.id, source)).toBe(true);
        return book.getSheetOrders()[1];
    };
    return { book, commands, manager, tables, copy, injector };
}

describe('Table references on sheet copy', () => {
    it('rewrites only local references in the copy, including calculated column templates', () => {
        const { book, commands, manager, tables, copy } = setup();
        const id = copy();
        const copied = book.getSheetBySheetId(id)!;
        const [sales, rates] = manager.getTablesBySubunitId('book', id);
        const name = sales.getDisplayName();
        const price = rates.getDisplayName();
        expect(['sales', 'sales_2', 'rates']).not.toContain(name.toLowerCase());
        expect(price).not.toBe('Rates');
        expect(tables.getTable('book', 'Sales')?.sheetId).toBe('source');
        expect(tables.getTable('book', name)?.sheetId).toBe(id);
        expect(copied.getCellRaw(1, 1)?.f).toBe(`=${name}[@Units]*2`);
        expect(copied.getCellRaw(5, 0)?.f).toBe(`=SUM(${name}[Units])`);
        expect(copied.getCellRaw(5, 1)?.f).toBe(`=SUM(${name})`);
        expect(copied.getCellRaw(5, 2)?.f).toBe('="Sales[Units]"');
        expect(copied.getCellRaw(5, 3)?.f).toBe(`=SUM(${name}[Units],${price}[Price],External[Tax])`);
        expect(copied.getCellRaw(5, 4)?.f).toBe('=SUM([remote]!Sales[Units])');
        expect(copied.getCellRaw(5, 5)?.f).toBe(`=SUM(${name}[Units])+SUM(${name}[Units])`);
        expect(copied.getCellRaw(5, 6)?.f).toBe('=SUM(A2:A3)');
        expect(copied.getCellRaw(5, 7)?.f).toBe(`=SUM(${name}[[#Data],[Units]])`);
        expect(copied.getCellRaw(5, 8)?.f).toBe(`=SUM(${name}[Units])&"Sales[Units]"`);
        expect(copied.getCellRaw(5, 9)?.f).toBe('=SUM([Units])');
        expect(sales.getTableColumnByIndex(1)).toMatchObject({
            formula: `=${name}[@Units]*SUM(${price}[Price])`,
            formulaIsArray: true,
            totalsRowFunction: 'custom',
            totalsRowFormula: `SUBTOTAL(109,${name}[Units])`,
        });
        expect(manager.getTable('book', 'Sales')!.getTableColumnByIndex(1)?.formula).toBe('=Sales[@Units]*SUM(Rates[Price])');
        expect(book.getSheetBySheetId('source')!.getCellRaw(5, 0)?.f).toBe('=SUM(Sales[Units])');
        expect(book.getSheetBySheetId('other')!.getCellRaw(0, 0)?.f).toBe('=SUM(Sales[Units])');
        expect(commands.syncExecuteCommand(RemoveSheetCommand.id, { unitId: 'book', subUnitId: id })).toBe(true);
        expect(tables.getTable('book', 'Sales')?.sheetId).toBe('source');
        expect(tables.getTable('book', name)).toBeFalsy();
    });

    it('keeps the source binding on undo, redo and replay in a different locale', () => {
        const { commands, manager, tables, copy, injector } = setup();
        const id = copy();
        const mutations = injector.get(IUndoRedoService).pitchTopUndoElement()!.redoMutations;
        const name = manager.getTablesBySubunitId('book', id)[0].getDisplayName();
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(tables.getTable('book', 'Sales')?.sheetId).toBe('source');
        expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(tables.getTable('book', name)?.sheetId).toBe(id);
        const peer = setup(LocaleType.ZH_CN);
        for (const mutation of JSON.parse(JSON.stringify(mutations)) as IMutationInfo[]) {
            expect(peer.commands.syncExecuteCommand(mutation.id, mutation.params, { fromChangeset: true })).toBe(true);
        }
        expect(peer.tables.getTable('book', 'Sales')?.sheetId).toBe('source');
        expect(peer.tables.getTable('book', name)?.sheetId).toBe(id);
        expect(peer.book.getSheetBySheetId(id)?.getCellRaw(5, 0)?.f).toBe(`=SUM(${name}[Units])`);
        const second = copy();
        expect(manager.getTablesBySubunitId('book', second)[0].getDisplayName()).not.toBe(name);
    });

    it('rewrites formula rows in scheduled batches before sending them to collaborators', () => {
        const { injector, copy, manager, book } = setup();
        injector.get(IConfigService).setConfig(SHEETS_PLUGIN_CONFIG_KEY, {
            largeSheetOperation: { largeSheetCellCountThreshold: 1, batchSize: 3 },
        });
        const schedule = vi.spyOn(injector.get(SheetLazyExecuteScheduleService), 'scheduleMutations');
        const id = copy();
        const name = manager.getTablesBySubunitId('book', id)[0].getDisplayName();
        expect(name).not.toBe('Sales');
        const batches = schedule.mock.calls[0][2];
        const formula = batches.map((m) => m.params?.cellValue?.[5]?.[0]?.f).find(Boolean);
        expect(formula).toBe(`=SUM(${name}[Units])`);
        expect(book.getSheetBySheetId('source')!.getCellRaw(5, 0)?.f).toBe('=SUM(Sales[Units])');
    });

    it('reserves names case-insensitively even when two generated suffixes match', () => {
        const occupied = new Set(['sales_ab_cd123']);
        const first = reserveCopiedTableName('Sales', 'AB-CD123xx', occupied);
        const second = reserveCopiedTableName('Sales', 'AB-CD123yy', occupied);
        expect(first).toBe('Sales_AB_CD123_2');
        expect(second).toBe('Sales_AB_CD123_3');
    });

    it('keeps long names valid and distinct even when two names share the same prefix', () => {
        const { commands, manager, copy } = setup();
        for (const [index, suffix] of ['A', 'B'].entries()) {
            commands.syncExecuteCommand(AddSheetTableMutation.id, {
                unitId: 'book',
                subUnitId: 'source',
                tableId: suffix,
                name: 'X'.repeat(254) + suffix,
                range: { startColumn: 8 + index, endColumn: 8 + index, startRow: 0, endRow: 2 },
                header: ['Amount'],
            });
        }
        const copied = manager.getTablesBySubunitId('book', copy());
        const names = copied.map((table) => table.getDisplayName().toLowerCase());
        expect(new Set(names).size).toBe(4);
        expect(names).not.toContain(`${'x'.repeat(254)}a`);
        expect(names).not.toContain(`${'x'.repeat(254)}b`);
        expect(names.every((name) => name.length <= 255 && /^[a-z_][a-z0-9_]*$/.test(name))).toBe(true);
    });

    it('does not rewrite function calls when a table has the same name', () => {
        const { commands, book, manager, copy } = setup();
        commands.syncExecuteCommand(AddSheetTableMutation.id, {
            unitId: 'book',
            subUnitId: 'source',
            name: 'SUM',
            tableId: 'sum',
            range: { startColumn: 7, endColumn: 7, startRow: 0, endRow: 2 },
            header: ['Amount'],
        });
        book.getSheetBySheetId('source')!.getCellMatrix().setValue(10, 0, { f: '=SUM(SUM[Amount])' });
        const id = copy();
        const name = manager.getTablesBySubunitId('book', id)[2].getDisplayName();
        expect(name).not.toBe('SUM');
        expect(book.getSheetBySheetId(id)?.getCellRaw(10, 0)?.f).toBe(`=SUM(${name}[Amount])`);
    });

    it('keeps the surviving table registered when replay deletes a same-name copy', () => {
        const { commands, manager, tables } = setup();
        const source = manager.getTable('book', 'Sales')!;
        const other = { unitId: 'book', subUnitId: 'other', tableId: 'duplicate' };
        commands.syncExecuteCommand(AddSheetTableMutation.id, {
            ...other,
            range: { ...source.getRange(), sheetId: 'other' },
            name: 'Sales',
            header: ['Units', 'Total'],
        }, { fromChangeset: true });
        commands.syncExecuteCommand(DeleteSheetTableMutation.id, other, { fromChangeset: true });
        expect(tables.getTable('book', 'Sales')?.sheetId).toBe('source');
    });
});

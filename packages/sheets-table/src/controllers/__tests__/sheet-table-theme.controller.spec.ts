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

import type { Dependency, IWorkbookData, Workbook } from '@univerjs/core';
import { BooleanNumber, ICommandService, IUniverInstanceService, LocaleService, LocaleType, UndoCommand, Univer, UniverInstanceType } from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import { ISheetRowFilteredService } from '@univerjs/engine-formula';
import {
    INTERCEPTOR_POINT,
    RangeThemeInterceptorId,
    RangeThemeStyle,
    RemoveRowByRangeCommand,
    SetRowHiddenMutation,
    SheetInterceptorService,
    SheetRangeThemeModel,
    SheetRangeThemeService,
    UniverSheetsPlugin,
    ZebraCrossingCacheController,
} from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddSheetTableCommand } from '../../commands/commands/add-sheet-table.command';
import { DeleteSheetTableCommand } from '../../commands/commands/delete-sheet-table.command';
import { SetSheetTableCommand } from '../../commands/commands/set-sheet-table.command';
import { AddSheetTableMutation } from '../../commands/mutations/add-sheet-table.mutation';
import { DeleteSheetTableMutation } from '../../commands/mutations/delete-sheet-table.mutation';
import { PLUGIN_NAME } from '../../const';
import enUS from '../../locale/en-US';
import { Table } from '../../models/table';
import { TableManager } from '../../models/table-manager';
import { UniverSheetsTablePlugin } from '../../plugin';
import { SheetTableService } from '../../services/table.service';
import { SheetsTableThemeController } from '../sheet-table-theme.controller';
import { SheetsTableController } from '../sheets-table.controller';
import '@univerjs/sheets/facade';

describe('SheetsTableThemeController', () => {
    let univer: Univer;
    let workbook: Workbook;
    let manager: TableManager;
    beforeEach(() => {
        univer = new Univer();
        const injector = univer.__getInjector();
        const dependencies: Dependency[] = [
            [SheetTableService],
            [TableManager],
            [SheetInterceptorService],
            [SheetRangeThemeModel],
            [SheetRangeThemeService],
            [SheetsTableThemeController],
            [SheetsTableController],
        ];
        dependencies.forEach((dependency) => injector.add(dependency));
        const locale = injector.get(LocaleService);
        locale.load({ 'en-US': enUS });
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        injector.get(SheetInterceptorService);
        injector.get(SheetRangeThemeModel);
        injector.get(SheetsTableThemeController);
        injector.get(SheetsTableController);
        workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'book',
            appVersion: '1.0.0',
            locale: LocaleType.EN_US,
            name: 'Tables',
            styles: {},
            sheetOrder: ['sheet'],
            sheets: { sheet: { id: 'sheet', name: 'Sheet', rowCount: 20, columnCount: 10, cellData: { 1: { 1: { v: 12 } }, 2: { 1: { v: 20, s: { bg: { rgb: '#abcdef' } } } } } } },
        });
        injector.get(IUniverInstanceService).focusUnit('book');
        manager = injector.get(TableManager);
    });
    afterEach(() => univer.dispose());

    it('keeps default themes and updates the registered range after moves and theme changes', () => {
        const id = manager.addTable('book', 'sheet', 'Orders', { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 }, ['Name', 'Amount']);
        const table = manager.getTable('book', id)!;
        const service = univer.__getInjector().get(SheetRangeThemeService);
        expect(table.getTableStyleId()).toBe('table-default-0');
        manager.setTableByConfig('book', id, { theme: 'table-default-1' });
        const range = { startRow: 5, endRow: 8, startColumn: 2, endColumn: 3 };
        manager.moveTable('book', id, 'sheet', range);
        expect(service.getAppliedRangeThemeStyle({ unitId: 'book', subUnitId: 'sheet', range })).toBe('table-default-1');
    });

    it('keeps the overlapping range fill when switching the table theme', () => {
        const model = univer.__getInjector().get(SheetRangeThemeModel);
        const range = { startRow: 0, endRow: 5, startColumn: 0, endColumn: 1 };
        const tableId = manager.addTable('book', 'sheet', 'Orders', range, ['Name', 'Amount']);
        const fill = '#aabbcc';
        const theme = new RangeThemeStyle('highlight', { wholeStyle: { bg: { rgb: fill } } });
        model.registerRangeThemeStyle('book', theme);
        model.registerRangeThemeRule(theme.getName(), {
            unitId: 'book',
            subUnitId: 'sheet',
            range: { ...range, startRow: 2, endRow: 4 },
        });
        const sheet = workbook.getActiveSheet();
        const headerFill = sheet.getComposedCellStyle(0, 0).bg?.rgb;
        manager.setTableByConfig('book', tableId, { theme: 'table-default-1' });
        expect(sheet.getComposedCellStyle(2, 0).bg?.rgb).toBe(fill);
        const switchedFill = sheet.getComposedCellStyle(0, 0).bg?.rgb;
        expect(switchedFill).toBeDefined();
        expect(switchedFill).not.toBe(headerFill);
    });

    it('preserves overlapping highlight precedence across custom table theme switch and save/reopen', async () => {
        const createHeadless = () => {
            const instance = new Univer();
            const locale = instance.__getInjector().get(LocaleService);
            locale.load({ [LocaleType.EN_US]: enUS });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');
            instance.registerPlugin(UniverSheetsPlugin);
            instance.registerPlugin(UniverSheetsTablePlugin);
            return instance;
        };

        const first = createHeadless();
        let snapshot: IWorkbookData;
        try {
            const api = FUniver.newAPI(first);
            const fBook = api.createWorkbook({
                id: 'overlap-book',
                name: 'Overlap',
                appVersion: '1.0.0',
                locale: LocaleType.EN_US,
                styles: {},
                sheetOrder: ['sheet1'],
                sheets: {
                    sheet1: {
                        id: 'sheet1',
                        name: 'Sheet1',
                        rowCount: 20,
                        columnCount: 5,
                        cellData: {},
                    },
                },
            });
            const injector = first.__getInjector();
            injector.get(IUniverInstanceService).focusUnit('overlap-book');
            const commands = injector.get(ICommandService);
            const themeModel = injector.get(SheetRangeThemeModel);
            const unit = injector.get(IUniverInstanceService).getUnit<Workbook>('overlap-book')!;
            const worksheet = unit.getActiveSheet();

            expect(await commands.executeCommand(AddSheetTableCommand.id, {
                unitId: 'overlap-book',
                subUnitId: 'sheet1',
                name: 'Orders',
                id: 'orders-table',
                range: { startRow: 0, endRow: 5, startColumn: 0, endColumn: 1 },
            })).toBe(true);

            themeModel.registerRangeThemeStyle('overlap-book', new RangeThemeStyle('highlight', {
                wholeStyle: { bg: { rgb: '#aabbcc' } },
            }));
            themeModel.registerRangeThemeStyle('overlap-book', new RangeThemeStyle('orders-theme', {
                wholeStyle: { bg: { rgb: '#112233' } },
            }));

            fBook.getActiveSheet().getRange('A3:B5').useThemeStyle('highlight');
            // Warm row visibility cache before switching the table theme.
            expect(worksheet.getComposedCellStyle(0, 0).bg?.rgb).toBeDefined();

            const getRowVisible = vi.spyOn(worksheet, 'getRowVisible');
            expect(await commands.executeCommand(SetSheetTableCommand.id, {
                unitId: 'overlap-book',
                tableId: 'orders-table',
                theme: 'orders-theme',
            })).toBe(true);

            expect(worksheet.getComposedCellStyle(2, 0).bg?.rgb).toBe('#aabbcc');
            expect(worksheet.getComposedCellStyle(0, 0).bg?.rgb).toBe('#112233');
            expect(getRowVisible).not.toHaveBeenCalled();

            snapshot = JSON.parse(JSON.stringify(fBook.save())) as IWorkbookData;
        } finally {
            first.dispose();
        }

        const reopened = createHeadless();
        try {
            const api = FUniver.newAPI(reopened);
            api.createWorkbook(snapshot);
            const unit = reopened.__getInjector().get(IUniverInstanceService).getUnit<Workbook>('overlap-book')!;
            const worksheet = unit.getActiveSheet();

            expect(worksheet.getComposedCellStyle(2, 0).bg?.rgb).toBe('#aabbcc');
            expect(worksheet.getComposedCellStyle(0, 0).bg?.rgb).toBe('#112233');
        } finally {
            reopened.dispose();
        }
    });

    it('updates the last-row border for direct ISheetRowFilteredService callbacks on hide and show while keeping incremental updates for table filters', () => {
        const headless = new Univer();
        try {
            const injector = headless.__getInjector();
            const locale = injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: enUS });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');
            headless.registerPlugin(UniverSheetsPlugin);
            headless.registerPlugin(UniverSheetsTablePlugin);

            const api = FUniver.newAPI(headless);
            const fBook = api.createWorkbook({
                id: 'book',
                name: 'Book',
                appVersion: '1.0.0',
                locale: LocaleType.EN_US,
                styles: {},
                sheetOrder: ['data'],
                sheets: {
                    data: {
                        id: 'data',
                        name: 'Data',
                        rowCount: 10,
                        columnCount: 4,
                        cellData: {},
                    },
                },
            });
            injector.get(IUniverInstanceService).focusUnit('book');
            const themes = injector.get(SheetRangeThemeModel);
            const formulaRowFilter = injector.get(ISheetRowFilteredService);
            const unit = injector.get(IUniverInstanceService).getUnit<Workbook>('book')!;
            const worksheet = unit.getActiveSheet();
            const fSheet = fBook.getActiveSheet();

            themes.registerRangeThemeStyle('book', new RangeThemeStyle('formula-border', {
                lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
            }));
            themes.registerRangeThemeRule('formula-border', {
                unitId: 'book',
                subUnitId: 'data',
                range: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 },
            });

            // Built-in TableFilterController registers rowIndependent callbacks, so hiding a row stays incremental.
            expect(themes.getCellStyle('book', 'data', 3, 0)?.bd?.b).toBeDefined();
            const scanVisibility = vi.spyOn(themes, 'refreshSheetRowVisibleFuncSet');
            const getRowVisible = vi.spyOn(worksheet, 'getRowVisible');
            fSheet.hideRows(5);
            expect(themes.getCellStyle('book', 'data', 3, 0)?.bd?.b).toBeDefined();
            expect(scanVisibility).not.toHaveBeenCalled();
            expect(getRowVisible).toHaveBeenCalledExactlyOnceWith(5);

            // A direct ISheetRowFilteredService callback with cross-row dependency defers a full scan on hide and show.
            const directCallback = formulaRowFilter.register((targetUnit, tab, row) =>
                targetUnit === 'book' && tab === 'data' && row === 3 && !worksheet.getRowRawVisible(1)
            );
            try {
                scanVisibility.mockClear();
                fSheet.hideRows(1);
                expect(scanVisibility).not.toHaveBeenCalled();
                expect(formulaRowFilter.getRowFiltered('book', 'data', 3)).toBe(true);
                expect(themes.getCellStyle('book', 'data', 2, 0)?.bd?.b).toBeDefined();
                expect(themes.getCellStyle('book', 'data', 3, 0)?.bd?.b).toBeUndefined();
                expect(scanVisibility).toHaveBeenCalledTimes(1);

                scanVisibility.mockClear();
                fSheet.showRows(1);
                expect(scanVisibility).not.toHaveBeenCalled();
                expect(formulaRowFilter.getRowFiltered('book', 'data', 3)).toBe(false);
                expect(themes.getCellStyle('book', 'data', 3, 0)?.bd?.b).toBeDefined();
                expect(themes.getCellStyle('book', 'data', 2, 0)?.bd?.b).toBeUndefined();
                expect(scanVisibility).toHaveBeenCalledTimes(1);
            } finally {
                directCallback.dispose();
            }
        } finally {
            headless.dispose();
        }
    });

    it('reuses sheet row visibility across repeated table theme switches while still invalidating on hidden rows and deleting on table removal', () => {
        const injector = univer.__getInjector();
        const commands = injector.get(ICommandService);
        commands.registerCommand(SetRowHiddenMutation);
        injector.add([ZebraCrossingCacheController]);
        injector.get(ZebraCrossingCacheController);

        const sheet = workbook.getActiveSheet();
        const rowCount = 200_000;
        sheet.setRowCount(rowCount);

        const model = injector.get(SheetRangeThemeModel);
        const themes = [
            { name: 'perf-theme-0', bg: '#111111' },
            { name: 'perf-theme-1', bg: '#222222' },
            { name: 'perf-theme-2', bg: '#333333' },
            { name: 'perf-theme-3', bg: '#444444' },
            { name: 'perf-theme-4', bg: '#555555' },
        ];
        for (const item of themes) {
            model.registerDefaultRangeTheme(new RangeThemeStyle(item.name, {
                firstRowStyle: { bg: { rgb: item.bg } },
                lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
            }));
        }

        const range = { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 };
        const id = manager.addTable('book', 'sheet', 'Orders', range, ['Name', 'Amount'], undefined, { tableStyleId: 'perf-theme-0' });
        expect(model.getCellStyle('book', 'sheet', 1, 0)?.bg?.rgb).toBe('#111111');
        expect(model.getCellStyle('book', 'sheet', 3, 0)?.bd?.b).toBeDefined();

        const getRowVisible = vi.spyOn(sheet, 'getRowVisible');
        const scanVisibility = vi.spyOn(model, 'refreshSheetRowVisibleFuncSet');

        // Switching the sole table's theme 3 times on a 200k-row sheet must not rescan row visibility.
        for (let index = 1; index <= 3; index++) {
            manager.setTableByConfig('book', id, { theme: themes[index].name });
            expect(model.getCellStyle('book', 'sheet', 1, 0)?.bg?.rgb).toBe(themes[index].bg);
            expect(model.getCellStyle('book', 'sheet', 3, 0)?.bd?.b).toBeDefined();
        }
        expect(getRowVisible).not.toHaveBeenCalled();
        expect(scanVisibility).not.toHaveBeenCalled();

        // Hiding a row before switching theme must still invalidate visibility and update the last-row border.
        expect(commands.syncExecuteCommand(SetRowHiddenMutation.id, {
            unitId: 'book',
            subUnitId: 'sheet',
            ranges: [{ startRow: 3, endRow: 3, startColumn: 0, endColumn: 1 }],
        })).toBe(true);
        manager.setTableByConfig('book', id, { theme: 'perf-theme-4' });
        expect(getRowVisible).not.toHaveBeenCalled();

        expect(model.getCellStyle('book', 'sheet', 1, 0)?.bg?.rgb).toBe('#555555');
        expect(model.getCellStyle('book', 'sheet', 2, 0)?.bd?.b).toBeDefined();
        expect(model.getCellStyle('book', 'sheet', 3, 0)?.bd?.b).toBeUndefined();
        expect(scanVisibility).not.toHaveBeenCalled();
        expect(getRowVisible).toHaveBeenCalledExactlyOnceWith(3);

        // Truly deleting the sole table cleans up cached visibility, so a later table re-scans current state.
        getRowVisible.mockClear();
        scanVisibility.mockClear();
        manager.deleteTable('book', id);
        sheet.getRowManager().getRowOrCreate(2).hd = BooleanNumber.TRUE;
        manager.addTable('book', 'sheet', 'Orders2', range, ['Name', 'Amount'], undefined, { tableStyleId: 'perf-theme-0' });
        expect(model.getCellStyle('book', 'sheet', 1, 0)?.bd?.b).toBeDefined();
        expect(model.getCellStyle('book', 'sheet', 2, 0)?.bd?.b).toBeUndefined();
        expect(scanVisibility).toHaveBeenCalledTimes(1);
    });

    it('keeps unformatted tables and nonmatching regions on the ordinary theme path', () => {
        const id = manager.addTable('book', 'sheet', 'Orders', { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 }, ['Name', 'Amount']);
        const table = manager.getTable('book', id)!;
        const sheet = workbook.getActiveSheet();
        const model = univer.__getInjector().get(SheetRangeThemeModel);
        expect(table.toJSON().meta).toBeUndefined();
        expect(sheet.getCell(1, 1)?.themeStyle).toBe(model.getCellStyle('book', 'sheet', 1, 1));
        expect(sheet.getComposedCellStyle(2, 1).bg?.rgb).toBe('#abcdef');
        table.setTableMeta({ _xlsx: { options: { headerRowDxfStyle: { cl: { rgb: '#123456' } } } } });
        expect(sheet.getCell(1, 1)?.themeStyle).toBe(model.getCellStyle('book', 'sheet', 1, 1));
        expect(sheet.getCell(0, 1)?.themeStyle?.cl?.rgb).toBe('#123456');
        expect(sheet.getCellRaw(1, 1)).toEqual({ v: 12 });
    });

    it('composes themes and table/column dxf metadata while leaving raw cells unchanged', () => {
        univer.__getInjector().get(SheetRangeThemeModel).registerDefaultRangeTheme(new RangeThemeStyle('imported-theme', {
            wholeStyle: { bg: { rgb: '#eeeeee' }, bl: BooleanNumber.TRUE },
            headerRowStyle: { bg: { rgb: '#111111' } },
        }));
        const id = manager.addTable('book', 'sheet', 'Orders', { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 }, ['Name', 'Amount'], undefined, { tableStyleId: 'imported-theme' }, { _xlsx: { options: { dataDxfStyle: { cl: { rgb: '#123456' } } } } });
        const table = manager.getTable('book', id)!;
        table.getTableColumnByIndex(1)!.setMeta({ _xlsx: { dataDxfStyle: { n: { pattern: '0.00' }, bl: BooleanNumber.FALSE } } });
        const sheet = workbook.getActiveSheet();
        expect(sheet.getComposedCellStyle(1, 1)).toMatchObject({ bg: { rgb: '#eeeeee' }, cl: { rgb: '#123456' }, bl: BooleanNumber.FALSE, n: { pattern: '0.00' } });
        expect(sheet.getComposedCellStyle(2, 1).bg?.rgb).toBe('#abcdef');
        expect(sheet.getCellRaw(1, 1)).toEqual({ v: 12 });
        expect(sheet.getCellWithFilteredInterceptors(1, 1, RangeThemeInterceptorId, (interceptor) => interceptor.id !== RangeThemeInterceptorId)?.themeStyle).toBeUndefined();
        expect(sheet.getCellStyleOnly(1, 1)?.themeStyle?.n?.pattern).toBe('0.00');
        expect(manager.toJSON('book').sheet.tables[0].columns[1].meta._xlsx.dataDxfStyle.n.pattern).toBe('0.00');
        const range = { startRow: 5, endRow: 8, startColumn: 2, endColumn: 3 };
        manager.moveTable('book', id, 'sheet', range);
        expect(sheet.getComposedCellStyle(6, 3).n?.pattern).toBe('0.00');
        expect(sheet.getComposedCellStyle(1, 1).n).toBeUndefined();
    });

    it('does not add a default theme to an imported unstyled table with direct formats', () => {
        const id = manager.addTable('book', 'sheet', 'Orders', { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 }, ['Name', 'Amount'], undefined, {}, { _xlsx: { rawTableXml: '<table/>', options: { dataDxfStyle: { n: { pattern: '0.00' } } } } });
        expect(manager.getTable('book', id)!.getTableStyleId()).toBe('');
        manager.moveTable('book', id, 'sheet', { startRow: 5, endRow: 8, startColumn: 2, endColumn: 3 });
        expect(manager.getTable('book', id)!.getTableStyleId()).toBe('');
        expect(workbook.getActiveSheet().getComposedCellStyle(6, 3).n?.pattern).toBe('0.00');
    });
    it('preserves table and column dxf metadata through deletion and undo', async () => {
        const injector = univer.__getInjector();
        const commands = injector.get(ICommandService);
        commands.registerCommand(DeleteSheetTableCommand);
        commands.registerCommand(DeleteSheetTableMutation);
        commands.registerCommand(AddSheetTableMutation);
        const id = manager.addTable('book', 'sheet', 'Orders', { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 }, ['Name', 'Amount'], undefined, {}, { _xlsx: { options: { dataDxfStyle: { n: { pattern: '0.00' } } } } });
        manager.getTable('book', id)!.getTableColumnByIndex(1)!.setMeta({ _xlsx: { headerRowDxfStyle: { bl: BooleanNumber.FALSE } } });
        const before = JSON.parse(JSON.stringify(manager.getTable('book', id)!.toJSON()));
        expect(await commands.executeCommand(DeleteSheetTableCommand.id, { unitId: 'book', subUnitId: 'sheet', tableId: id })).toBe(true);
        expect(manager.getTable('book', id)).toBeUndefined();
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(manager.getTable('book', id)!.toJSON()).toMatchObject(before);
    });
    it('updates stripes and the last visible border with one lazy scan after deleting or restoring filtered rows', async () => {
        const headless = new Univer();
        try {
            headless.registerPlugin(UniverSheetsPlugin);
            headless.registerPlugin(UniverSheetsTablePlugin);
            const injector = headless.__getInjector();
            const locale = injector.get(LocaleService);
            locale.load({ 'en-US': enUS });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');

            const target = { unitId: 'striped-book', subUnitId: 'data' };
            const book = headless.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
                id: target.unitId,
                name: 'Striped table',
                appVersion: '1.0.0',
                locale: LocaleType.EN_US,
                styles: {},
                sheetOrder: [target.subUnitId],
                sheets: {
                    data: {
                        id: target.subUnitId,
                        rowCount: 10,
                        columnCount: 2,
                        cellData: {
                            0: { 0: { v: 'Name' } },
                            1: { 0: { v: 'Delete' } },
                            2: { 0: { v: 'Filtered' } },
                            3: { 0: { v: 'Delete' } },
                            4: { 0: { v: 'Keep visible' } },
                            5: { 0: { v: 'Filtered' } },
                            6: { 0: { v: 'Keep visible' } },
                        },
                    },
                },
            });
            injector.get(IUniverInstanceService).focusUnit(target.unitId);
            const commands = injector.get(ICommandService);
            const tableId = 'striped-table';
            expect(commands.syncExecuteCommand(AddSheetTableCommand.id, {
                ...target,
                name: 'Striped',
                id: tableId,
                range: { startRow: 0, endRow: 6, startColumn: 0, endColumn: 1 },
            })).toBe(true);
            const table = injector.get(TableManager).getTable(target.unitId, tableId)!;
            const themes = injector.get(SheetRangeThemeModel);
            const firstStripe = '#ffffff';
            const secondStripe = '#eeeeee';
            themes.registerDefaultRangeTheme(new RangeThemeStyle(table.getTableStyleId(), {
                firstRowStyle: { bg: { rgb: firstStripe } },
                secondRowStyle: { bg: { rgb: secondStripe } },
                lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
            }));
            const sheet = book.getActiveSheet();
            injector.get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.ROW_FILTERED, {
                handler: (filtered, { row }, next) => next(filtered || sheet.getCellRaw(row, 0)?.v === 'Filtered'),
            });
            expect(sheet.isRowFiltered(2)).toBe(true);
            expect(sheet.isRowFiltered(5)).toBe(true);
            const readStyle = (row: number) => themes.getCellStyle(target.unitId, target.subUnitId, row, 0);
            expect(readStyle(1)?.bg?.rgb).toBe(firstStripe);
            expect(readStyle(3)?.bg?.rgb).toBe(secondStripe);
            expect(readStyle(6)?.bd?.b).toBeDefined();

            const scanVisibility = vi.spyOn(themes, 'refreshSheetRowVisibleFuncSet');
            expect(commands.syncExecuteCommand(RemoveRowByRangeCommand.id, {
                ...target,
                range: { startRow: 1, endRow: 3, startColumn: 0, endColumn: 1 },
            })).toBe(true);
            expect(table.getRange().endRow).toBe(4);
            expect(scanVisibility).not.toHaveBeenCalled();

            expect(sheet.getCellRaw(2, 0)?.v).toBe('Keep visible');
            expect(sheet.getCellRaw(4, 0)?.v).toBe('Keep visible');
            expect(readStyle(2)?.bg?.rgb).toBe(firstStripe);
            expect(readStyle(2)?.bd?.b).toBeUndefined();
            expect(readStyle(4)?.bg?.rgb).toBe(secondStripe);
            expect(readStyle(4)?.bd?.b).toBeDefined();
            expect(scanVisibility).toHaveBeenCalledTimes(1);

            scanVisibility.mockClear();
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(table.getRange().endRow).toBe(6);
            expect(scanVisibility).not.toHaveBeenCalled();
            expect(readStyle(1)?.bg?.rgb).toBe(firstStripe);
            expect(readStyle(3)?.bg?.rgb).toBe(secondStripe);
            expect(readStyle(3)?.bd?.b).toBeUndefined();
            expect(readStyle(6)?.bd?.b).toBeDefined();
            expect(scanVisibility).toHaveBeenCalledTimes(1);
        } finally {
            headless.dispose();
        }
    });

    it('keeps theme identity and all region metadata through actual Facade structural edits and save', async () => {
        const headless = new Univer();
        try {
            const locale = headless.__getInjector().get(LocaleService);
            locale.load({ 'en-US': enUS });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');
            headless.registerPlugin(UniverSheetsPlugin);
            headless.registerPlugin(UniverSheetsTablePlugin);
            const table = new Table('orders', 'Orders', { startRow: 0, endRow: 4, startColumn: 0, endColumn: 1 }, ['Name', 'Amount'], { tableStyleId: 'table-default-0', showFooter: true });
            table.setTableMeta({ _xlsx: { options: {
                dataDxfStyle: { n: { pattern: '0.00' } },
                headerRowDxfStyle: { bl: BooleanNumber.FALSE },
                totalsRowDxfStyle: { n: { pattern: '0.000' } },
            } } });
            table.getTableColumnByIndex(1)!.setMeta({ _xlsx: {
                dataDxfStyle: { n: { pattern: '0.0000' } },
                headerRowDxfStyle: { cl: { rgb: '#123456' } },
                totalsRowDxfStyle: { bl: BooleanNumber.TRUE },
            } });
            const before = JSON.parse(JSON.stringify(table.toJSON()));
            const api = FUniver.newAPI(headless);
            const book = api.createWorkbook({ id: 'facade-book', name: 'Facade', appVersion: '1.0.0', locale: LocaleType.EN_US, styles: {}, sheetOrder: ['data'], sheets: { data: { id: 'data', name: 'Data', rowCount: 20, columnCount: 10, cellData: { 0: { 0: { v: 'Name' }, 1: { v: 'Amount' } }, 1: { 0: { v: 'A' }, 1: { v: 10 } }, 2: { 0: { v: 'B' }, 1: { v: 20 } } } } }, resources: [{ name: PLUGIN_NAME, data: JSON.stringify({ data: { tables: [before], tableFilteredOutRows: [] } }) }] });
            headless.__getInjector().get(IUniverInstanceService).focusUnit('facade-book');
            book.getActiveSheet().insertRows(0, 1);
            book.getActiveSheet().deleteRows(2, 1);
            book.getActiveSheet().insertColumns(0, 1);
            book.getActiveSheet().deleteColumns(0, 1);
            book.getActiveSheet().deleteColumns(1, 1);
            expect(await headless.__getInjector().get(ICommandService).executeCommand(UndoCommand.id)).toBe(true);
            const saved = book.save();
            const resource = saved.resources!.find((item) => item.name === PLUGIN_NAME)!;
            const after = JSON.parse(resource.data).data.tables[0];
            expect(after.options.tableStyleId).toBe(before.options.tableStyleId);
            expect(after.meta).toEqual(before.meta);
            expect(after.columns.map((column: { meta: unknown }) => column.meta)).toEqual(before.columns.map((column: { meta: unknown }) => column.meta));
            expect(after.range).toMatchObject({ startRow: 1, endRow: 4, startColumn: 0, endColumn: 1 });
            const unit = headless.__getInjector().get(IUniverInstanceService).getUnit<Workbook>('facade-book')!;
            expect(unit.getActiveSheet().getComposedCellStyle(2, 1).n?.pattern).toBe('0.0000');
            expect(saved.sheets.data.cellData?.[2]?.[1]).toMatchObject({ v: 20 });
            expect(saved.sheets.data.cellData?.[2]?.[1]?.s).toBeUndefined();
        } finally {
            headless.dispose();
        }
    });
});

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

import type { Injector, IRange, Univer, Workbook } from '@univerjs/core';
import {
    BooleanNumber,
    ICommandService,
    IUniverInstanceService,
    Tools,
    UndoCommand,
    UniverInstanceType,
} from '@univerjs/core';
import { ISheetRowFilteredService, SheetRowFilteredService } from '@univerjs/engine-formula';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SetRowDataCommand } from '../../commands/commands/set-row-data.command';
import { MoveRowsMutation } from '../../commands/mutations/move-rows-cols.mutation';
import { SetRowDataMutation } from '../../commands/mutations/set-row-data.mutation';
import { SetRowHiddenMutation, SetRowVisibleMutation } from '../../commands/mutations/set-row-visible.mutation';
import { SetWorksheetRowCountMutation } from '../../commands/mutations/set-worksheet-row-count.mutation';
import {
    SetWorksheetRowAutoHeightMutation,
    SetWorksheetRowIsAutoHeightMutation,
} from '../../commands/mutations/set-worksheet-row-height.mutation';
import { ZebraCrossingCacheController } from '../../controllers/zebar-crossing.controller';
import { createTestBase, TEST_WORKBOOK_DATA_DEMO } from '../../services/__tests__/util';
import { INTERCEPTOR_POINT } from '../../services/sheet-interceptor/interceptor-const';
import { SheetInterceptorService } from '../../services/sheet-interceptor/sheet-interceptor.service';
import { SheetRangeThemeModel } from '../range-theme-model';
import { RangeThemeStyle } from '../range-theme-util';
import { ZebraCrossingCache } from '../zebra-crossing-cache';

describe('SheetRangeThemeModel', () => {
    let univer: Univer;
    let get: Injector['get'];
    let model: SheetRangeThemeModel;
    let unitId: string;
    let subUnitId: string;
    let filteredRows: Set<number>;

    beforeEach(() => {
        filteredRows = new Set();
        const testBed = createTestBase(Tools.deepClone(TEST_WORKBOOK_DATA_DEMO), [
            [SheetInterceptorService],
            [ISheetRowFilteredService, { useClass: SheetRowFilteredService }],
            [SheetRangeThemeModel],
            [ZebraCrossingCacheController],
        ]);

        univer = testBed.univer;
        get = testBed.get;
        get(ISheetRowFilteredService).register((_unitId, _subUnitId, row) => filteredRows.has(row), { rowIndependent: true });
        model = get(SheetRangeThemeModel);

        const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
        unitId = workbook.getUnitId();
        subUnitId = workbook.getActiveSheet()!.getSheetId();
    });

    afterEach(() => {
        univer.dispose();
    });

    it('should initialize default themes and support default theme unregister/register', () => {
        const defaultThemes = model.getRegisteredRangeThemes();
        expect(defaultThemes.length).toBeGreaterThan(0);
        expect(model.getDefaultRangeThemeStyle(defaultThemes[0])).toBeDefined();

        model.unRegisterDefaultRangeTheme(defaultThemes[0]);
        expect(model.getRegisteredRangeThemes().includes(defaultThemes[0])).toBe(false);

        model.registerDefaultRangeTheme(new RangeThemeStyle(defaultThemes[0]));
        expect(model.getRegisteredRangeThemes().includes(defaultThemes[0])).toBe(true);
    });

    it('should register custom theme style and notify changes', () => {
        const events: Array<{ type: 'add' | 'remove'; styleName: string }> = [];
        const sub = model.rangeThemeMapChange$.subscribe((event) => {
            events.push(event);
        });

        const customTheme = new RangeThemeStyle('custom-theme', {
            wholeStyle: { bg: { rgb: '#ffeeee' } as any },
            firstRowStyle: { bg: { rgb: '#aaffaa' } as any },
        });

        model.registerRangeThemeStyle(unitId, customTheme);
        expect(model.getCustomRangeThemeStyle(unitId, 'custom-theme')?.getName()).toBe('custom-theme');
        expect(model.getALLRegisteredTheme(unitId)).toContain('custom-theme');

        model.unregisterRangeThemeStyle(unitId, 'custom-theme');
        expect(model.getCustomRangeThemeStyle(unitId, 'custom-theme')).toBeUndefined();
        expect(events.some((event) => event.type === 'add' && event.styleName === 'custom-theme')).toBe(true);
        expect(events.some((event) => event.type === 'remove' && event.styleName === 'custom-theme')).toBe(true);
        sub.unsubscribe();
    });

    it('should register range theme rule and return style from cell query', () => {
        const customTheme = new RangeThemeStyle('rule-theme', {
            wholeStyle: { bg: { rgb: '#ccccff' } as any },
        });
        model.registerRangeThemeStyle(unitId, customTheme);

        const range: IRange = { startRow: 0, endRow: 2, startColumn: 0, endColumn: 2 };
        model.registerRangeThemeRule('rule-theme', {
            unitId,
            subUnitId,
            range,
        });

        expect(model.getRegisteredRangeThemeStyle({ unitId, subUnitId, range })).toBe('rule-theme');
        expect(model.getCellStyle(unitId, subUnitId, 1, 1)).toBeDefined();

        model.removeRangeThemeRule('rule-theme', {
            unitId,
            subUnitId,
            range,
        });
        expect(model.getRegisteredRangeThemeStyle({ unitId, subUnitId, range })).toBeUndefined();
    });

    it('does not scan row visibility for a worksheet with no range theme rule', () => {
        const commands = get(ICommandService);
        commands.registerCommand(SetRowHiddenMutation);
        get(ZebraCrossingCacheController);
        const worksheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
        const getRowVisible = vi.spyOn(worksheet, 'getRowVisible');

        expect(commands.syncExecuteCommand(SetRowHiddenMutation.id, {
            unitId,
            subUnitId,
            ranges: [{ startRow: 2, endRow: 2, startColumn: 0, endColumn: 1 }],
        })).toBe(true);
        expect(worksheet.getRowRawVisible(2)).toBe(false);
        expect(model.getCellStyle(unitId, subUnitId, 2, 0)).toBeUndefined();
        expect(getRowVisible).not.toHaveBeenCalled();
    });

    it('defers visibility scans until a matching rule has a registered theme', () => {
        const themeName = 'late-theme';
        const range = { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 };
        const worksheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
        const getRowVisible = vi.spyOn(worksheet, 'getRowVisible');
        model.registerRangeThemeRule(themeName, { unitId, subUnitId, range });

        expect(model.getCellStyle(unitId, subUnitId, 2, 0)).toBeUndefined();
        expect(getRowVisible).not.toHaveBeenCalled();

        model.registerRangeThemeStyle(unitId, new RangeThemeStyle(themeName, {
            wholeStyle: { bg: { rgb: '#f5f5f5' } },
        }));
        expect(model.getCellStyle(unitId, subUnitId, 2, 0)?.bg?.rgb).toBe('#f5f5f5');
        expect(getRowVisible).toHaveBeenCalled();
    });

    it('reuses visibility and existing stripes when registering rules, then refreshes after hiding a row', () => {
        const worksheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
        const commands = get(ICommandService);
        commands.registerCommand(SetRowHiddenMutation);
        get(ZebraCrossingCacheController);
        const rowCount = 2000;
        worksheet.setRowCount(rowCount);
        const getRowVisible = vi.spyOn(worksheet, 'getRowVisible');
        const refreshStripes = vi.spyOn(ZebraCrossingCache.prototype, 'refresh');
        try {
            const firstStripe = '#113355';
            const secondStripe = '#ddbb99';
            const themeName = 'stripe-theme';
            model.registerRangeThemeStyle(unitId, new RangeThemeStyle(themeName, {
                firstRowStyle: { bg: { rgb: firstStripe } },
                secondRowStyle: { bg: { rgb: secondStripe } },
            }));
            const ruleCount = 50;
            const rowsPerRule = 4;
            for (let i = 0; i < ruleCount; i++) {
                const startRow = i * rowsPerRule;
                const range = { startRow, endRow: startRow + rowsPerRule - 1, startColumn: 0, endColumn: 0 };
                const previousScans = getRowVisible.mock.calls.length;
                model.registerRangeThemeRule(themeName, { unitId, subUnitId, range });
                expect(getRowVisible).toHaveBeenCalledTimes(previousScans);
                expect(model.getCellStyle(unitId, subUnitId, startRow + 2, 0)?.bg?.rgb).toBe(secondStripe);
            }
            expect(getRowVisible).toHaveBeenCalledTimes(rowCount);
            expect(refreshStripes).toHaveBeenCalledTimes(ruleCount);

            expect(commands.syncExecuteCommand(SetRowHiddenMutation.id, {
                unitId,
                subUnitId,
                ranges: [{ startRow: 1, endRow: 1, startColumn: 0, endColumn: 0 }],
            })).toBe(true);
            expect(getRowVisible).toHaveBeenCalledTimes(rowCount);
            expect(refreshStripes).toHaveBeenCalledTimes(ruleCount);
            expect(model.getCellStyle(unitId, subUnitId, 2, 0)?.bg?.rgb).toBe(firstStripe);
            expect(model.getCellStyle(unitId, subUnitId, rowsPerRule + 2, 0)?.bg?.rgb).toBe(secondStripe);
            expect(getRowVisible).toHaveBeenCalledTimes(rowCount + 1);
        } finally {
            refreshStripes.mockRestore();
        }
    });

    it('rebuilds a re-registered theme from current row visibility only when its style is read', () => {
        const customTheme = new RangeThemeStyle('zebra-theme', {
            lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
        });
        model.registerRangeThemeStyle(unitId, customTheme);

        const rangeInfo = { unitId, subUnitId, range: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 } };
        model.registerRangeThemeRule('zebra-theme', rangeInfo);
        expect(model.getCellStyle(unitId, subUnitId, 3, 0)?.bd?.b).toBeDefined();

        model.removeRangeThemeRule('zebra-theme', rangeInfo);
        expect(model.getCellStyle(unitId, subUnitId, 3, 0)).toBeUndefined();
        filteredRows.add(3);

        const worksheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
        const getRowVisible = vi.spyOn(worksheet, 'getRowVisible');

        model.registerRangeThemeRule('zebra-theme', rangeInfo);
        expect(getRowVisible).not.toHaveBeenCalled();
        expect(model.getCellStyle(unitId, subUnitId, 2, 0)?.bd?.b).toBeDefined();
        expect(model.getCellStyle(unitId, subUnitId, 3, 0)?.bd?.b).toBeUndefined();
        expect(getRowVisible).toHaveBeenCalled();
    });

    it('should apply the last row style to the last visible row after filtering', () => {
        const customTheme = new RangeThemeStyle('filtered-last-row-theme', {
            wholeStyle: { bg: { rgb: '#f5f5f5' } as any },
            lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } as any },
        });
        model.registerRangeThemeStyle(unitId, customTheme);

        const range: IRange = { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 };
        model.registerRangeThemeRule('filtered-last-row-theme', { unitId, subUnitId, range });
        filteredRows.add(3);
        model.refreshSheetRowVisibleFuncSet(unitId, subUnitId);
        model.refreshZebraCrossingCacheBySheet(unitId, subUnitId);

        expect(model.getCellStyle(unitId, subUnitId, 2, 0)?.bd?.b).toBeDefined();
        expect(model.getCellStyle(unitId, subUnitId, 3, 0)?.bd?.b).toBeUndefined();
    });

    it('should evict pre-primed row visibility on ruleless sheets when marked dirty', () => {
        const stripedTheme = new RangeThemeStyle('ruleless-dirty-theme', {
            firstRowStyle: { bg: { rgb: '#ffffff' } },
            secondRowStyle: { bg: { rgb: '#eeeeee' } },
            lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
        });
        model.registerRangeThemeStyle(unitId, stripedTheme);

        // Prime visibility while the sheet has no rules, then hide/filter rows and mark dirty.
        model.refreshSheetRowVisibleFuncSet(unitId, subUnitId);
        filteredRows.add(1);
        filteredRows.add(4);
        model.markZebraCrossingCacheDirty(unitId, subUnitId);

        const range: IRange = { startRow: 0, endRow: 4, startColumn: 0, endColumn: 1 };
        model.registerRangeThemeRule('ruleless-dirty-theme', { unitId, subUnitId, range });

        expect(model.getCellStyle(unitId, subUnitId, 2, 0)?.bg?.rgb).toBe('#ffffff');
        expect(model.getCellStyle(unitId, subUnitId, 3, 0)?.bg?.rgb).toBe('#eeeeee');
        expect(model.getCellStyle(unitId, subUnitId, 3, 0)?.bd?.b).toBeDefined();
        expect(model.getCellStyle(unitId, subUnitId, 4, 0)?.bd?.b).toBeUndefined();
    });

    it('does not persist incomplete stripes when a ROW_FILTERED interceptor reads cells via getCell', () => {
        const interceptorService = get(SheetInterceptorService);
        const reentrantBook = univer.createUnit<typeof TEST_WORKBOOK_DATA_DEMO, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            ...Tools.deepClone(TEST_WORKBOOK_DATA_DEMO),
            id: 'reentrant-book',
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    rowCount: 6,
                    columnCount: 4,
                    cellData: {
                        0: { 0: { v: 'row-0' } },
                        1: { 0: { v: 'hide-1' } },
                        2: { 0: { v: 'row-2' } },
                        3: { 0: { v: 'hide-3' } },
                    },
                },
            },
            sheetOrder: ['sheet1'],
        });
        const reentrantUnitId = reentrantBook.getUnitId();
        const worksheet = reentrantBook.getSheetBySheetId('sheet1')!;

        const commands = get(ICommandService);
        commands.registerCommand(SetRowDataMutation);
        get(ZebraCrossingCacheController);
        const target = { unitId: reentrantUnitId, subUnitId: 'sheet1' };
        let hidePreviousRow = false;
        let hiddenToken = 'hide-1';
        let reentrantReads = 0;
        const disposable = interceptorService.intercept(INTERCEPTOR_POINT.ROW_FILTERED, {
            handler: (filtered, { unitId: targetUnitId, row }, next) => {
                if (targetUnitId !== reentrantUnitId) {
                    return next(filtered);
                }
                if (row <= 3) {
                    reentrantReads++;
                }
                if (hidePreviousRow && row === 2) {
                    hidePreviousRow = false;
                    commands.syncExecuteCommand(SetRowDataMutation.id, {
                        ...target,
                        rowData: { 1: { hd: BooleanNumber.TRUE } },
                    });
                }
                return next(filtered || worksheet.getCell(row, 0)?.v === hiddenToken);
            },
        });
        try {
            const dark = '#eeeeee';
            const light = '#ffffff';
            model.registerRangeThemeStyle(reentrantUnitId, new RangeThemeStyle('reentrant-striped', {
                firstRowStyle: { bg: { rgb: dark } },
                secondRowStyle: { bg: { rgb: light } },
                lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
            }));
            model.registerRangeThemeRule('reentrant-striped', {
                unitId: reentrantUnitId,
                subUnitId: 'sheet1',
                range: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 },
            });

            // First initialization + subsequent read must both show light, dark, light on rows 0, 2, 3.
            for (let pass = 0; pass < 2; pass++) {
                expect(model.getCellStyle(reentrantUnitId, 'sheet1', 0, 0)?.bg?.rgb).toBe(light);
                expect(model.getCellStyle(reentrantUnitId, 'sheet1', 2, 0)?.bg?.rgb).toBe(dark);
                expect(model.getCellStyle(reentrantUnitId, 'sheet1', 3, 0)?.bg?.rgb).toBe(light);
                expect(model.getCellStyle(reentrantUnitId, 'sheet1', 3, 0)?.bd?.b).toBeDefined();
            }
            expect(reentrantReads).toBeGreaterThanOrEqual(4);

            // Reentrant read after invalidation must also recompute from the finalized hidden set.
            hiddenToken = 'hide-3';
            model.markZebraCrossingCacheDirty(reentrantUnitId, 'sheet1');
            for (let pass = 0; pass < 2; pass++) {
                expect(model.getCellStyle(reentrantUnitId, 'sheet1', 0, 0)?.bg?.rgb).toBe(light);
                expect(model.getCellStyle(reentrantUnitId, 'sheet1', 1, 0)?.bg?.rgb).toBe(dark);
                expect(model.getCellStyle(reentrantUnitId, 'sheet1', 2, 0)?.bg?.rgb).toBe(light);
                expect(model.getCellStyle(reentrantUnitId, 'sheet1', 2, 0)?.bd?.b).toBeDefined();
                expect(model.getCellStyle(reentrantUnitId, 'sheet1', 3, 0)?.bd?.b).toBeUndefined();
            }

            // Row 3 is filtered. Checking row 2 hides the already checked row 1, leaving only row 0.
            hidePreviousRow = true;
            expect(commands.syncExecuteCommand(SetRowDataMutation.id, {
                ...target,
                rowData: { 1: { h: 23 }, 2: { h: 0 } },
            })).toBe(true);
            expect(model.getCellStyle(reentrantUnitId, 'sheet1', 0, 0)?.bd?.b).toBeDefined();
            expect(model.getCellStyle(reentrantUnitId, 'sheet1', 1, 0)?.bd?.b).toBeUndefined();
        } finally {
            disposable.dispose();
        }
    });

    it('recovers cleanly when a ROW_FILTERED interceptor throws mid-scan', () => {
        const interceptorService = get(SheetInterceptorService);
        const throwBook = univer.createUnit<typeof TEST_WORKBOOK_DATA_DEMO, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            ...Tools.deepClone(TEST_WORKBOOK_DATA_DEMO),
            id: 'throw-book',
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    rowCount: 6,
                    columnCount: 4,
                    cellData: {},
                },
            },
            sheetOrder: ['sheet1'],
        });
        const throwUnitId = throwBook.getUnitId();
        let shouldThrow = true;
        const disposable = interceptorService.intercept(INTERCEPTOR_POINT.ROW_FILTERED, {
            handler: (filtered, { unitId: targetUnitId, row }, next) => {
                if (targetUnitId !== throwUnitId) {
                    return next(filtered);
                }
                if (shouldThrow && row === 1) {
                    throw new Error('interceptor failure');
                }
                return next(filtered || row === 1);
            },
        });
        try {
            const dark = '#eeeeee';
            const light = '#ffffff';
            model.registerRangeThemeStyle(throwUnitId, new RangeThemeStyle('throw-recovery', {
                firstRowStyle: { bg: { rgb: dark } },
                secondRowStyle: { bg: { rgb: light } },
            }));
            model.registerRangeThemeRule('throw-recovery', {
                unitId: throwUnitId,
                subUnitId: 'sheet1',
                range: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 },
            });

            expect(() => model.getCellStyle(throwUnitId, 'sheet1', 0, 0)).toThrow('interceptor failure');

            shouldThrow = false;
            expect(model.getCellStyle(throwUnitId, 'sheet1', 0, 0)?.bg?.rgb).toBe(light);
            expect(model.getCellStyle(throwUnitId, 'sheet1', 2, 0)?.bg?.rgb).toBe(dark);
            expect(model.getCellStyle(throwUnitId, 'sheet1', 3, 0)?.bg?.rgb).toBe(light);
        } finally {
            disposable.dispose();
        }
    });

    it('rebuilds only accessed rules after invalidation instead of eagerly instantiating untouched rules', () => {
        const worksheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
        const commands = get(ICommandService);
        commands.registerCommand(SetRowHiddenMutation);
        get(ZebraCrossingCacheController);

        const rowCount = 100_000;
        worksheet.setRowCount(rowCount);
        worksheet.setColumnCount(130);

        const firstStripe = '#ffffff';
        const secondStripe = '#eeeeee';
        model.registerRangeThemeStyle(unitId, new RangeThemeStyle('lazy-rebuild', {
            firstRowStyle: { bg: { rgb: firstStripe } },
            secondRowStyle: { bg: { rgb: secondStripe } },
        }));

        const visibleRange: IRange = { startRow: 0, endRow: 20, startColumn: 0, endColumn: 0 };
        model.registerRangeThemeRule('lazy-rebuild', { unitId, subUnitId, range: visibleRange });
        for (let col = 1; col <= 127; col++) {
            model.registerRangeThemeRule('lazy-rebuild', {
                unitId,
                subUnitId,
                range: { startRow: 0, endRow: rowCount - 1, startColumn: col, endColumn: col },
            });
        }

        const getRowVisible = vi.spyOn(worksheet, 'getRowVisible');
        const refreshStripes = vi.spyOn(ZebraCrossingCache.prototype, 'refresh');
        try {
            // Even offsetRow (2) starts on secondRowStyle before hiding row 1.
            expect(model.getCellStyle(unitId, subUnitId, 2, 0)?.bg?.rgb).toBe(secondStripe);
            expect(getRowVisible).toHaveBeenCalledTimes(rowCount);
            expect(refreshStripes).toHaveBeenCalledTimes(1);

            getRowVisible.mockClear();
            refreshStripes.mockClear();

            expect(commands.syncExecuteCommand(SetRowHiddenMutation.id, {
                unitId,
                subUnitId,
                ranges: [{ startRow: 1, endRow: 1, startColumn: 0, endColumn: 0 }],
            })).toBe(true);
            expect(getRowVisible).not.toHaveBeenCalled();
            expect(refreshStripes).not.toHaveBeenCalled();

            // First read after hiding a row checks just the changed row and rebuilds only the accessed 21-row rule.
            expect(model.getCellStyle(unitId, subUnitId, 2, 0)?.bg?.rgb).toBe(firstStripe);
            expect(getRowVisible).toHaveBeenCalledExactlyOnceWith(1);
            expect(refreshStripes).toHaveBeenCalledTimes(1);
            expect(refreshStripes.mock.calls[0][0]).toEqual(visibleRange);

            // Reading a previously untouched rule reuses visibility and initializes only that rule.
            expect(model.getCellStyle(unitId, subUnitId, 2, 1)?.bg?.rgb).toBe(firstStripe);
            expect(getRowVisible).toHaveBeenCalledExactlyOnceWith(1);
            expect(refreshStripes).toHaveBeenCalledTimes(2);
        } finally {
            refreshStripes.mockRestore();
        }
    });

    it('updates the last border after moves and row changes without rebuilding stripes for style edits or undo', async () => {
        const worksheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
        const commands = get(ICommandService);
        commands.registerCommand(MoveRowsMutation);
        commands.registerCommand(SetRowDataCommand);
        commands.registerCommand(SetRowHiddenMutation);
        commands.registerCommand(SetRowDataMutation);
        get(ZebraCrossingCacheController);

        model.registerRangeThemeStyle(unitId, new RangeThemeStyle('move-row-border', {
            lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
        }));
        model.registerRangeThemeRule('move-row-border', {
            unitId,
            subUnitId,
            range: { startRow: 3, endRow: 6, startColumn: 0, endColumn: 2 },
        });

        expect(commands.syncExecuteCommand(SetRowHiddenMutation.id, {
            unitId,
            subUnitId,
            ranges: [{ startRow: 7, endRow: 7, startColumn: 0, endColumn: 2 }],
        })).toBe(true);
        expect(model.getCellStyle(unitId, subUnitId, 6, 0)?.bd?.b).toBeDefined();

        // Moving row 6 past hidden row 7 shifts hidden row 7 up to index 6.
        expect(commands.syncExecuteCommand(MoveRowsMutation.id, {
            unitId,
            subUnitId,
            sourceRange: { startRow: 6, endRow: 6, startColumn: 0, endColumn: 2 },
            targetRange: { startRow: 8, endRow: 8, startColumn: 0, endColumn: 2 },
        })).toBe(true);
        expect(worksheet.getRowRawVisible(6)).toBe(false);
        expect(model.getCellStyle(unitId, subUnitId, 5, 0)?.bd?.b).toBeDefined();
        expect(model.getCellStyle(unitId, subUnitId, 6, 0)?.bd?.b).toBeUndefined();

        const getRowVisible = vi.spyOn(worksheet, 'getRowVisible');
        const refreshStripes = vi.spyOn(ZebraCrossingCache.prototype, 'refresh');
        try {
            expect(commands.syncExecuteCommand(SetRowDataCommand.id, {
                unitId,
                subUnitId,
                rowData: { 3: { s: 'row-style-only' } },
            })).toBe(true);
            expect(model.getCellStyle(unitId, subUnitId, 5, 0)?.bd?.b).toBeDefined();
            expect(getRowVisible).not.toHaveBeenCalled();

            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(worksheet.getRowManager().getRow(3)).toBeUndefined();
            expect(model.getCellStyle(unitId, subUnitId, 5, 0)?.bd?.b).toBeDefined();
            expect(getRowVisible).toHaveBeenCalledExactlyOnceWith(3);
            expect(refreshStripes).not.toHaveBeenCalled();
        } finally {
            refreshStripes.mockRestore();
        }

        expect(commands.syncExecuteCommand(SetRowDataMutation.id, {
            unitId,
            subUnitId,
            rowData: { 3: { s: 'row-style-only' }, 5: { hd: BooleanNumber.TRUE } },
        })).toBe(true);
        getRowVisible.mockClear();
        expect(model.getCellStyle(unitId, subUnitId, 4, 0)?.bd?.b).toBeDefined();
        expect(model.getCellStyle(unitId, subUnitId, 5, 0)?.bd?.b).toBeUndefined();
        expect(getRowVisible).toHaveBeenCalledExactlyOnceWith(5);
        expect(commands.syncExecuteCommand(SetRowDataMutation.id, {
            unitId,
            subUnitId,
            rowData: { 5: null },
        })).toBe(true);
        expect(model.getCellStyle(unitId, subUnitId, 5, 0)?.bd?.b).toBeDefined();
    });

    it('defers one full scan when many pending row edits accumulate before the next theme read', () => {
        const worksheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
        const commands = get(ICommandService);
        commands.registerCommand(SetRowHiddenMutation);
        get(ZebraCrossingCacheController);
        const target = { unitId, subUnitId };
        const rowCount = 10_000;
        worksheet.setRowCount(rowCount);
        const range = { startRow: 0, endRow: rowCount - 1, startColumn: 0, endColumn: 1 };
        model.registerRangeThemeRule('default-last-row', { ...target, range });
        const border = (row: number) => model.getCellStyle(unitId, subUnitId, row, 0)?.bd?.t;
        expect(border(rowCount - 1)).toBeDefined();
        const getRowVisible = vi.spyOn(worksheet, 'getRowVisible');
        for (const startRow of [4000, 7000]) {
            expect(commands.syncExecuteCommand(SetRowHiddenMutation.id, {
                ...target,
                ranges: [{ ...range, startRow, endRow: startRow + 2999 }],
            })).toBe(true);
        }
        expect(getRowVisible).not.toHaveBeenCalled();
        expect(border(3999)).toBeDefined();
        expect(border(rowCount - 1)).toBeUndefined();
        expect(getRowVisible).toHaveBeenCalledTimes(rowCount);
    });

    it('defers a full visibility scan when a custom ROW_FILTERED interceptor may depend on another row', () => {
        const interceptorService = get(SheetInterceptorService);
        const commands = get(ICommandService);
        commands.registerCommand(SetRowHiddenMutation);
        commands.registerCommand(SetRowVisibleMutation);
        get(ZebraCrossingCacheController);

        const dependentBook = univer.createUnit<typeof TEST_WORKBOOK_DATA_DEMO, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            ...Tools.deepClone(TEST_WORKBOOK_DATA_DEMO),
            id: 'dependent-filter-book',
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    rowCount: 6,
                    columnCount: 4,
                    cellData: {},
                },
            },
            sheetOrder: ['sheet1'],
        });
        const targetUnitId = dependentBook.getUnitId();
        const targetSubUnitId = 'sheet1';
        const worksheet = dependentBook.getSheetBySheetId(targetSubUnitId)!;

        model.registerRangeThemeStyle(targetUnitId, new RangeThemeStyle('dependent-filter-border', {
            lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
        }));
        model.registerRangeThemeRule('dependent-filter-border', {
            unitId: targetUnitId,
            subUnitId: targetSubUnitId,
            range: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 },
        });

        const dependentFilter = interceptorService.interceptRowFiltered({
            // Dynamically flipping mayFilterRows back to false on unhiding row 1 must still trigger a full scan.
            mayFilterRows: (eventUnitId) => eventUnitId === targetUnitId && !worksheet.getRowRawVisible(1),
            handler: (hidden, { unitId: eventUnitId, row }, next) => {
                if (eventUnitId !== targetUnitId) {
                    return next(hidden);
                }
                return next(hidden || (row === 3 && !worksheet.getRowRawVisible(1)));
            },
        });
        try {
            expect(model.getCellStyle(targetUnitId, targetSubUnitId, 3, 0)?.bd?.b).toBeDefined();

            const scanVisibility = vi.spyOn(model, 'refreshSheetRowVisibleFuncSet');
            expect(commands.syncExecuteCommand(SetRowHiddenMutation.id, {
                unitId: targetUnitId,
                subUnitId: targetSubUnitId,
                ranges: [{ startRow: 1, endRow: 1, startColumn: 0, endColumn: 1 }],
            })).toBe(true);
            expect(scanVisibility).not.toHaveBeenCalled();

            expect(worksheet.getRowVisible(1)).toBe(false);
            expect(worksheet.getRowVisible(3)).toBe(false);
            expect(model.getCellStyle(targetUnitId, targetSubUnitId, 2, 0)?.bd?.b).toBeDefined();
            expect(model.getCellStyle(targetUnitId, targetSubUnitId, 3, 0)?.bd?.b).toBeUndefined();
            expect(scanVisibility).toHaveBeenCalledTimes(1);

            // Unhiding row 1 flips mayFilterRows back to false, yet row 3 must also become visible again.
            scanVisibility.mockClear();
            expect(commands.syncExecuteCommand(SetRowVisibleMutation.id, {
                unitId: targetUnitId,
                subUnitId: targetSubUnitId,
                ranges: [{ startRow: 1, endRow: 1, startColumn: 0, endColumn: 1 }],
            })).toBe(true);
            expect(scanVisibility).not.toHaveBeenCalled();
            expect(worksheet.mayFilterRows()).toBe(false);
            expect(worksheet.getRowVisible(3)).toBe(true);
            expect(model.getCellStyle(targetUnitId, targetSubUnitId, 3, 0)?.bd?.b).toBeDefined();
            expect(model.getCellStyle(targetUnitId, targetSubUnitId, 2, 0)?.bd?.b).toBeUndefined();
            expect(scanVisibility).toHaveBeenCalledTimes(1);
        } finally {
            dependentFilter.dispose();
        }
    });

    it('keeps incremental row checks for row-independent filters and refreshes when custom filters are added or disposed', () => {
        const interceptorService = get(SheetInterceptorService);
        const commands = get(ICommandService);
        commands.registerCommand(SetRowHiddenMutation);
        get(ZebraCrossingCacheController);

        const filterBook = univer.createUnit<typeof TEST_WORKBOOK_DATA_DEMO, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            ...Tools.deepClone(TEST_WORKBOOK_DATA_DEMO),
            id: 'independent-filter-book',
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    rowCount: 8,
                    columnCount: 4,
                    cellData: {},
                },
            },
            sheetOrder: ['sheet1'],
        });
        const targetUnitId = filterBook.getUnitId();
        const targetSubUnitId = 'sheet1';
        const worksheet = filterBook.getSheetBySheetId(targetSubUnitId)!;

        model.registerRangeThemeStyle(targetUnitId, new RangeThemeStyle('independent-filter-border', {
            lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
        }));
        model.registerRangeThemeRule('independent-filter-border', {
            unitId: targetUnitId,
            subUnitId: targetSubUnitId,
            range: { startRow: 0, endRow: 4, startColumn: 0, endColumn: 1 },
        });

        const independentFilter = interceptorService.interceptRowFiltered({
            mayFilterRows: (eventUnitId, eventSubUnitId) => eventUnitId === targetUnitId && eventSubUnitId === targetSubUnitId,
            rowIndependent: true,
            handler: (hidden, { unitId: eventUnitId, row }, next) => {
                if (eventUnitId !== targetUnitId) {
                    return next(hidden);
                }
                return next(hidden || row === 0);
            },
        });
        let lateCustomFilter: { dispose: () => void } | undefined;
        try {
            expect(model.getCellStyle(targetUnitId, targetSubUnitId, 4, 0)?.bd?.b).toBeDefined();

            const scanVisibility = vi.spyOn(model, 'refreshSheetRowVisibleFuncSet');
            const getRowVisible = vi.spyOn(worksheet, 'getRowVisible');
            expect(commands.syncExecuteCommand(SetRowHiddenMutation.id, {
                unitId: targetUnitId,
                subUnitId: targetSubUnitId,
                ranges: [{ startRow: 4, endRow: 4, startColumn: 0, endColumn: 1 }],
            })).toBe(true);
            expect(model.getCellStyle(targetUnitId, targetSubUnitId, 3, 0)?.bd?.b).toBeDefined();
            expect(model.getCellStyle(targetUnitId, targetSubUnitId, 4, 0)?.bd?.b).toBeUndefined();
            expect(scanVisibility).not.toHaveBeenCalled();
            expect(getRowVisible).toHaveBeenCalledExactlyOnceWith(4);

            // Registering a custom dependent filter while row 1 is queued refreshes the full sheet on read.
            scanVisibility.mockClear();
            expect(commands.syncExecuteCommand(SetRowHiddenMutation.id, {
                unitId: targetUnitId,
                subUnitId: targetSubUnitId,
                ranges: [{ startRow: 1, endRow: 1, startColumn: 0, endColumn: 1 }],
            })).toBe(true);
            lateCustomFilter = interceptorService.intercept(INTERCEPTOR_POINT.ROW_FILTERED, {
                handler: (hidden, { unitId: eventUnitId, row }, next) => {
                    if (eventUnitId !== targetUnitId) {
                        return next(hidden);
                    }
                    return next(hidden || (row === 3 && !worksheet.getRowRawVisible(1)));
                },
            });
            expect(model.getCellStyle(targetUnitId, targetSubUnitId, 2, 0)?.bd?.b).toBeDefined();
            expect(model.getCellStyle(targetUnitId, targetSubUnitId, 3, 0)?.bd?.b).toBeUndefined();
            expect(scanVisibility).toHaveBeenCalledTimes(1);

            // Disposing the custom filter invalidates its hidden row on the next read and restores incremental checks.
            scanVisibility.mockClear();
            lateCustomFilter.dispose();
            lateCustomFilter = undefined;
            expect(scanVisibility).not.toHaveBeenCalled();
            expect(model.getCellStyle(targetUnitId, targetSubUnitId, 3, 0)?.bd?.b).toBeDefined();
            expect(model.getCellStyle(targetUnitId, targetSubUnitId, 2, 0)?.bd?.b).toBeUndefined();
            expect(scanVisibility).toHaveBeenCalledTimes(1);
        } finally {
            lateCustomFilter?.dispose();
            independentFilter.dispose();
        }
    });

    it('defers full visibility scans for direct ISheetRowFilteredService callbacks on hide, show, and disposal', () => {
        const worksheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
        const commands = get(ICommandService);
        commands.registerCommand(SetRowHiddenMutation);
        commands.registerCommand(SetRowVisibleMutation);
        get(ZebraCrossingCacheController);

        model.registerRangeThemeStyle(unitId, new RangeThemeStyle('formula-callback-border', {
            lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
        }));
        model.registerRangeThemeRule('formula-callback-border', {
            unitId,
            subUnitId,
            range: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 },
        });

        const formulaRowFilter = get(ISheetRowFilteredService);
        let directCallback: { dispose: () => void } | undefined = formulaRowFilter.register((u, s, row) =>
            u === unitId && s === subUnitId && row === 3 && !worksheet.getRowRawVisible(1)
        );
        try {
            expect(model.getCellStyle(unitId, subUnitId, 3, 0)?.bd?.b).toBeDefined();

            const scanVisibility = vi.spyOn(model, 'refreshSheetRowVisibleFuncSet');
            expect(commands.syncExecuteCommand(SetRowHiddenMutation.id, {
                unitId,
                subUnitId,
                ranges: [{ startRow: 1, endRow: 1, startColumn: 0, endColumn: 1 }],
            })).toBe(true);
            expect(scanVisibility).not.toHaveBeenCalled();
            expect(formulaRowFilter.getRowFiltered(unitId, subUnitId, 3)).toBe(true);
            expect(model.getCellStyle(unitId, subUnitId, 2, 0)?.bd?.b).toBeDefined();
            expect(model.getCellStyle(unitId, subUnitId, 3, 0)?.bd?.b).toBeUndefined();
            expect(scanVisibility).toHaveBeenCalledTimes(1);

            // Showing row 1 again must also refresh row 3 lazily.
            scanVisibility.mockClear();
            expect(commands.syncExecuteCommand(SetRowVisibleMutation.id, {
                unitId,
                subUnitId,
                ranges: [{ startRow: 1, endRow: 1, startColumn: 0, endColumn: 1 }],
            })).toBe(true);
            expect(scanVisibility).not.toHaveBeenCalled();
            expect(formulaRowFilter.getRowFiltered(unitId, subUnitId, 3)).toBe(false);
            expect(model.getCellStyle(unitId, subUnitId, 3, 0)?.bd?.b).toBeDefined();
            expect(model.getCellStyle(unitId, subUnitId, 2, 0)?.bd?.b).toBeUndefined();
            expect(scanVisibility).toHaveBeenCalledTimes(1);

            // Hiding row 1 then disposing the direct callback clears row 3 and restores incremental row rechecks.
            expect(commands.syncExecuteCommand(SetRowHiddenMutation.id, {
                unitId,
                subUnitId,
                ranges: [{ startRow: 1, endRow: 1, startColumn: 0, endColumn: 1 }],
            })).toBe(true);
            expect(model.getCellStyle(unitId, subUnitId, 2, 0)?.bd?.b).toBeDefined();

            scanVisibility.mockClear();
            directCallback.dispose();
            directCallback = undefined;
            expect(scanVisibility).not.toHaveBeenCalled();
            expect(model.getCellStyle(unitId, subUnitId, 3, 0)?.bd?.b).toBeDefined();
            expect(model.getCellStyle(unitId, subUnitId, 2, 0)?.bd?.b).toBeUndefined();
            expect(scanVisibility).toHaveBeenCalledTimes(1);

            scanVisibility.mockClear();
            const getRowVisible = vi.spyOn(worksheet, 'getRowVisible');
            expect(commands.syncExecuteCommand(SetRowHiddenMutation.id, {
                unitId,
                subUnitId,
                ranges: [{ startRow: 2, endRow: 2, startColumn: 0, endColumn: 1 }],
            })).toBe(true);
            expect(model.getCellStyle(unitId, subUnitId, 3, 0)?.bd?.b).toBeDefined();
            expect(scanVisibility).not.toHaveBeenCalled();
            expect(getRowVisible).toHaveBeenCalledExactlyOnceWith(2);
        } finally {
            directCallback?.dispose();
        }
    });

    it.each([SetWorksheetRowAutoHeightMutation.id, SetRowDataMutation.id])('moves the last visible border when %s changes the measured height', (id) => {
        const commands = get(ICommandService);
        commands.registerCommand(SetWorksheetRowAutoHeightMutation);
        commands.registerCommand(SetRowDataMutation);
        get(ZebraCrossingCacheController);
        const target = { unitId, subUnitId };
        const range = { startRow: 0, endRow: 5, startColumn: 0, endColumn: 1 };
        model.registerRangeThemeRule('default-last-row', { ...target, range });
        expect(commands.syncExecuteCommand(SetRowDataMutation.id, {
            ...target,
            rowData: { 5: { ia: BooleanNumber.TRUE, h: 0, ah: 0 } },
        })).toBe(true);
        const border = (row: number) => model.getCellStyle(unitId, subUnitId, row, 0)?.bd?.t;
        expect(border(4)).toBeDefined();

        const setMeasuredHeight = (autoHeight: number) => {
            const params = id === SetWorksheetRowAutoHeightMutation.id
                ? { ...target, rowsAutoHeightInfo: [{ row: 5, autoHeight }] }
                : { ...target, rowData: { 5: { ah: autoHeight } } };
            expect(commands.syncExecuteCommand(id, params)).toBe(true);
        };
        setMeasuredHeight(23);
        expect(border(5)).toBeDefined();
        expect(border(4)).toBeUndefined();

        const refreshStripes = vi.spyOn(ZebraCrossingCache.prototype, 'refresh');
        try {
            setMeasuredHeight(30);
            expect(border(5)).toBeDefined();
            expect(refreshStripes).not.toHaveBeenCalled();
        } finally {
            refreshStripes.mockRestore();
        }

        setMeasuredHeight(0);
        expect(border(4)).toBeDefined();
        expect(border(5)).toBeUndefined();
    });

    it('invalidates visibility cache on SetWorksheetRowIsAutoHeightMutation and SetWorksheetRowCountMutation', () => {
        const worksheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
        const commands = get(ICommandService);
        commands.registerCommand(SetWorksheetRowIsAutoHeightMutation);
        commands.registerCommand(SetWorksheetRowCountMutation);
        get(ZebraCrossingCacheController);

        worksheet.setRowCount(4);
        const rowManager = worksheet.getRowManager();
        rowManager.getRowOrCreate(3).h = 0;
        rowManager.getRowOrCreate(3).ah = 24;
        rowManager.getRowOrCreate(3).ia = BooleanNumber.TRUE;
        rowManager.getRowOrCreate(5).hd = BooleanNumber.TRUE;

        model.registerRangeThemeStyle(unitId, new RangeThemeStyle('auto-height-and-count', {
            lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
        }));
        model.registerRangeThemeRule('auto-height-and-count', {
            unitId,
            subUnitId,
            range: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 },
        });
        expect(rowManager.getRowHeight(3)).toBe(24);
        expect(model.getCellStyle(unitId, subUnitId, 3, 0)?.bd?.b).toBeDefined();

        expect(commands.syncExecuteCommand(SetWorksheetRowIsAutoHeightMutation.id, {
            unitId,
            subUnitId,
            ranges: [{ startRow: 3, endRow: 3, startColumn: 0, endColumn: 1 }],
            autoHeightInfo: BooleanNumber.FALSE,
        })).toBe(true);
        expect(rowManager.getRowHeight(3)).toBe(0);
        expect(model.getCellStyle(unitId, subUnitId, 2, 0)?.bd?.b).toBeDefined();
        expect(model.getCellStyle(unitId, subUnitId, 3, 0)?.bd?.b).toBeUndefined();

        model.registerRangeThemeRule('auto-height-and-count', {
            unitId,
            subUnitId,
            range: { startRow: 0, endRow: 5, startColumn: 2, endColumn: 2 },
        });
        // While rowCount is 4, row 5 was beyond the scan range.
        expect(model.getCellStyle(unitId, subUnitId, 5, 2)?.bd?.b).toBeDefined();

        expect(commands.syncExecuteCommand(SetWorksheetRowCountMutation.id, {
            unitId,
            subUnitId,
            rowCount: 6,
        })).toBe(true);
        expect(model.getCellStyle(unitId, subUnitId, 4, 2)?.bd?.b).toBeDefined();
        expect(model.getCellStyle(unitId, subUnitId, 5, 2)?.bd?.b).toBeUndefined();
    });

    it('replaces a rule theme in place without clearing cached visibility or rebuilding stripes', () => {
        const worksheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
        model.registerRangeThemeStyle(unitId, new RangeThemeStyle('theme-a', {
            firstRowStyle: { bg: { rgb: '#111111' } },
            secondRowStyle: { bg: { rgb: '#222222' } },
        }));
        model.registerRangeThemeStyle(unitId, new RangeThemeStyle('theme-b', {
            firstRowStyle: { bg: { rgb: '#aaaaaa' } },
            secondRowStyle: { bg: { rgb: '#bbbbbb' } },
        }));
        const rangeInfo = { unitId, subUnitId, range: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 } };
        model.registerRangeThemeRule('theme-a', rangeInfo);
        expect(model.getCellStyle(unitId, subUnitId, 0, 0)?.bg?.rgb).toBe('#222222');
        expect(model.getCellStyle(unitId, subUnitId, 1, 0)?.bg?.rgb).toBe('#111111');

        const getRowVisible = vi.spyOn(worksheet, 'getRowVisible');
        const refreshStripes = vi.spyOn(ZebraCrossingCache.prototype, 'refresh');
        try {
            model.replaceRangeThemeRule('theme-a', 'theme-b', rangeInfo);
            expect(model.getRegisteredRangeThemeStyle(rangeInfo)).toBe('theme-b');
            expect(model.getCellStyle(unitId, subUnitId, 0, 0)?.bg?.rgb).toBe('#bbbbbb');
            expect(model.getCellStyle(unitId, subUnitId, 1, 0)?.bg?.rgb).toBe('#aaaaaa');
            expect(getRowVisible).not.toHaveBeenCalled();
            expect(refreshStripes).not.toHaveBeenCalled();

            // Replacing a non-existent exact sub-range must not hijack or shrink an overlapping rule.
            const largeRangeInfo = { unitId, subUnitId, range: { startRow: 10, endRow: 19, startColumn: 0, endColumn: 3 } };
            const subRangeInfo = { unitId, subUnitId, range: { startRow: 10, endRow: 13, startColumn: 0, endColumn: 1 } };
            model.registerRangeThemeRule('theme-a', largeRangeInfo);
            model.replaceRangeThemeRule('theme-a', 'theme-b', subRangeInfo);
            expect(model.getCellStyle(unitId, subUnitId, 18, 2)?.bg?.rgb).toBe('#222222');
            model.removeRangeThemeRule('theme-a', largeRangeInfo);
            expect(model.getCellStyle(unitId, subUnitId, 10, 0)?.bg?.rgb).toBe('#bbbbbb');
            expect(model.getCellStyle(unitId, subUnitId, 18, 2)).toBeUndefined();
        } finally {
            refreshStripes.mockRestore();
        }
    });

    it('should serialize/deserialize and remove unit resources', () => {
        const customTheme = new RangeThemeStyle('json-theme', {
            wholeStyle: { bg: { rgb: '#ddddee' } as any },
        });
        model.registerRangeThemeStyle(unitId, customTheme);

        const range: IRange = { startRow: 1, endRow: 2, startColumn: 1, endColumn: 2 };
        model.registerRangeThemeRule('json-theme', { unitId, subUnitId, range });

        const jsonText = model.toJson(unitId);
        const json = JSON.parse(jsonText);
        expect(json.rangeThemeStyleRuleMap).toBeDefined();
        expect(json.rangeThemeStyleMapJson).toBeDefined();

        model.deleteUnitId(unitId);
        expect(model.getALLRegisteredTheme(unitId)).toEqual([]);

        model.fromJSON(unitId, json);
        expect(model.getALLRegisteredTheme(unitId)).toContain('json-theme');
    });
});

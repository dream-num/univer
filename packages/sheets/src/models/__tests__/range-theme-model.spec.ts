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
import { BooleanNumber, ICommandService, IUniverInstanceService, Tools, UniverInstanceType } from '@univerjs/core';
import { ISheetRowFilteredService } from '@univerjs/engine-formula';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoveRowsMutation } from '../../commands/mutations/move-rows-cols.mutation';
import { SetRowDataMutation } from '../../commands/mutations/set-row-data.mutation';
import { SetRowHiddenMutation } from '../../commands/mutations/set-row-visible.mutation';
import { SetWorksheetRowCountMutation } from '../../commands/mutations/set-worksheet-row-count.mutation';
import { SetWorksheetRowIsAutoHeightMutation } from '../../commands/mutations/set-worksheet-row-height.mutation';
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
            [ISheetRowFilteredService, {
                useValue: {
                    getRowFiltered: (_unitId: string, _subUnitId: string, row: number) => filteredRows.has(row),
                },
            }],
            [SheetRangeThemeModel],
            [ZebraCrossingCacheController],
        ]);

        univer = testBed.univer;
        get = testBed.get;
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
            expect(getRowVisible).toHaveBeenCalledTimes(2 * rowCount);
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

            // First read after hiding a row scans visibility once and rebuilds only the accessed 21-row rule.
            expect(model.getCellStyle(unitId, subUnitId, 2, 0)?.bg?.rgb).toBe(firstStripe);
            expect(getRowVisible).toHaveBeenCalledTimes(rowCount);
            expect(refreshStripes).toHaveBeenCalledTimes(1);
            expect(refreshStripes.mock.calls[0][0]).toEqual(visibleRange);

            // Reading a previously untouched rule reuses visibility and initializes only that rule.
            expect(model.getCellStyle(unitId, subUnitId, 2, 1)?.bg?.rgb).toBe(firstStripe);
            expect(getRowVisible).toHaveBeenCalledTimes(rowCount);
            expect(refreshStripes).toHaveBeenCalledTimes(2);
        } finally {
            refreshStripes.mockRestore();
        }
    });

    it('invalidates visibility cache on MoveRowsMutation and visibility-changing SetRowDataMutation, but not style-only SetRowDataMutation', () => {
        const worksheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
        const commands = get(ICommandService);
        commands.registerCommand(MoveRowsMutation);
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
        expect(commands.syncExecuteCommand(SetRowDataMutation.id, {
            unitId,
            subUnitId,
            rowData: { 3: { s: 'row-style-only' } },
        })).toBe(true);
        expect(model.getCellStyle(unitId, subUnitId, 5, 0)?.bd?.b).toBeDefined();
        expect(getRowVisible).not.toHaveBeenCalled();

        expect(commands.syncExecuteCommand(SetRowDataMutation.id, {
            unitId,
            subUnitId,
            rowData: { 5: { hd: BooleanNumber.TRUE } },
        })).toBe(true);
        expect(model.getCellStyle(unitId, subUnitId, 4, 0)?.bd?.b).toBeDefined();
        expect(model.getCellStyle(unitId, subUnitId, 5, 0)?.bd?.b).toBeUndefined();
        expect(getRowVisible).toHaveBeenCalled();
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
            expect(model.getRegisteredRangeThemeStyle(subRangeInfo)).toBeDefined();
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

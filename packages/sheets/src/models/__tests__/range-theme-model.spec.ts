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
import { ICommandService, IUniverInstanceService, Tools, UniverInstanceType } from '@univerjs/core';
import { ISheetRowFilteredService } from '@univerjs/engine-formula';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SetRowHiddenMutation } from '../../commands/mutations/set-row-visible.mutation';
import { ZebraCrossingCacheController } from '../../controllers/zebar-crossing.controller';
import { createTestBase, TEST_WORKBOOK_DATA_DEMO } from '../../services/__tests__/util';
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

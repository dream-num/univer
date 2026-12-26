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

import type { Injector, IWorkbookData, Workbook } from '@univerjs/core';
import {
    BooleanNumber,
    CellValueType,
    DateSystem,
    ILogService,
    InterceptorEffectEnum,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    LogLevel,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { INTERCEPTOR_POINT, SheetInterceptorService, UniverSheetsPlugin } from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IFilterColumn } from '../types';
import { FilterColumn, FilterModel, generateFilterFn } from '../filter-model';
import { CustomFilterOperator } from '../types';

describe('Test filter model and related utils', () => {
    describe('Test "FilterFn"s', () => {
        it.each([undefined, CustomFilterOperator.EQUAL])('honors text equality with operator %s', (operator) => {
            const text = generateFilterFn({ colId: 0, customFilters: {
                customFilters: [{ operator, val: '01', compareAsText: true }],
            } });
            expect(['01', '1', 1].map((value) => text(value))).toEqual([true, false, false]);
        });

        it('preserves explicit text comparison without changing numeric inequality', () => {
            const numeric = generateFilterFn({ colId: 0, customFilters: {
                customFilters: [{ operator: CustomFilterOperator.NOT_EQUALS, val: '01' }],
            } });
            const text = generateFilterFn({ colId: 0, customFilters: {
                customFilters: [{ operator: CustomFilterOperator.NOT_EQUALS, val: '01', compareAsText: true }],
            } });
            expect(['1', '01', 'Other', 1].map((value) => numeric(value))).toEqual([true, true, true, false]);
            expect(['1', '01', 'Other', 1].map((value) => text(value))).toEqual([true, false, true, true]);
        });

        it('should AND work', () => {
            // equivalent to "between"
            const fn = generateFilterFn({
                colId: 0,
                customFilters: {
                    and: 1,
                    customFilters: [
                        { operator: CustomFilterOperator.LESS_THAN_OR_EQUAL, val: 456 },
                        { operator: CustomFilterOperator.GREATER_THAN_OR_EQUAL, val: 123 },
                    ],
                },
            });

            expect(fn(123)).toBeTruthy();
            expect(fn(456)).toBeTruthy();
            expect(fn(400)).toBeTruthy();
            expect(fn(100)).toBeFalsy();
            expect(fn(500)).toBeFalsy();
        });

        it('should OR work', () => {
            // equivalent to "notBetween"
            const fn = generateFilterFn({
                colId: 0,
                customFilters: {
                    customFilters: [
                        { operator: CustomFilterOperator.LESS_THAN, val: 123 },
                        { operator: CustomFilterOperator.GREATER_THAN, val: 456 },
                    ],
                },
            });

            expect(fn(123)).toBeFalsy();
            expect(fn(456)).toBeFalsy();
            expect(fn(400)).toBeFalsy();
            expect(fn(100)).toBeTruthy();
            expect(fn(500)).toBeTruthy();
        });

        it('should throw error on not supported yet filter types', () => {
            // eslint-disable-next-line ts/no-explicit-any
            expect(() => generateFilterFn({ colId: 0, dynamicFilters: {} } as any)).toThrowError();
        });

        it('should "filter by values" work', () => {
            const fn = generateFilterFn({ colId: 0, filters: { filters: ['hello', 'univer'] } });

            expect(fn('hello')).toBeTruthy();
            expect(fn('univer')).toBeTruthy();
            expect(fn('wzhudev')).toBeFalsy();
            expect(fn('')).toBeFalsy();
            expect(fn(undefined)).toBeFalsy();
        });

        it('should "filter by values" work with blank values', () => {
            const fn = generateFilterFn({ colId: 0, filters: { filters: ['hello', 'univer'], blank: true } });
            expect(fn('hello')).toBeTruthy();
            expect(fn('univer')).toBeTruthy();
            expect(fn('wzhudev')).toBeFalsy();
            expect(fn('')).toBeTruthy();
            expect(fn(undefined)).toBeTruthy();
        });
    });

    it.each([
        { pattern: 'a~*', hiddenRows: [2, 3, 4, 5, 6, 7, 8, 9] },
        { pattern: 'tail?', hiddenRows: [1, 2, 5, 6, 7, 8, 9] },
        { pattern: 'A~*', operator: CustomFilterOperator.NOT_EQUALS, hiddenRows: [1] },
        { pattern: '*', hiddenRows: [7, 8, 9] },
        { pattern: '*', operator: CustomFilterOperator.NOT_EQUALS, hiddenRows: [1, 2, 3, 4, 5, 6] },
        { pattern: '', hiddenRows: [1, 2, 3, 4, 5] },
        { pattern: '', operator: CustomFilterOperator.NOT_EQUALS, hiddenRows: [6, 7, 8, 9] },
        { pattern: ' ', operator: CustomFilterOperator.NOT_EQUALS, hiddenRows: [6, 7, 8, 9] },
    ])('recalculates filtered rows for $pattern', ({ pattern, operator, hiddenRows }) => {
        const { univer, get } = createFilterModelTestBed({
            id: 'test',
            appVersion: '3.0.0-alpha',
            locale: LocaleType.EN_US,
            name: '',
            sheetOrder: ['sheet1'],
            styles: {},
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    name: 'Sheet1',
                    cellData: {
                        0: { 0: { v: 'Header' } },
                        1: { 0: { v: 'a*' } },
                        2: { 0: { v: 'a~tail' } },
                        3: { 0: { v: 'tail\n' } },
                        4: { 0: { p: { id: 'rich', documentStyle: {}, body: { dataStream: 'tail\n\r\n' } } } },
                        5: { 0: { v: 'tail' } },
                        6: { 0: { f: '=""', v: '', t: CellValueType.STRING } },
                        7: { 0: { s: { bl: BooleanNumber.TRUE } } },
                        8: { 0: { p: { id: 'blank-rich', documentStyle: {}, body: { dataStream: '\r\n' } } } },
                    },
                },
            },
        });
        const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
        const worksheet = workbook.getActiveSheet()!;
        const model = FilterModel.deserialize('test', 'sheet1', worksheet, {
            ref: { startRow: 0, endRow: 9, startColumn: 0, endColumn: 0 },
        });
        try {
            model.setCriteria(0, { colId: 0, customFilters: { customFilters: [{ val: pattern, operator }] } });
            model.reCalc();
            expect(Array.from(model.filteredOutRows)).toEqual(hiddenRows);
        } finally {
            model.dispose();
            univer.dispose();
        }
    });

    describe('Test "FilterColumn"', () => {
        let univer: Univer;
        let filterColumn: FilterColumn;
        let get: Injector['get'];

        it('reuses column results only before the excluded filter column', () => {
            const workbook = get(IUniverInstanceService).getUnit<Workbook>('test')!;
            const sheet = workbook.getSheetBySheetId('sheet1')!;
            const model = FilterModel.deserialize('test', 'sheet1', sheet, {
                ref: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 },
                filterColumns: [
                    { colId: 0, filters: { filters: ['nonempty'] } },
                    { colId: 1, filters: { filters: ['123'] } },
                ],
            });
            try {
                const cachedRows = new Map(model.getAllFilterColumns().map(([column, filter]) => [column, filter.filteredOutRows!]));
                const firstCalc = vi.spyOn(model.getFilterColumn(0)!, 'calc');
                const secondCalc = vi.spyOn(model.getFilterColumn(1)!, 'calc');
                expect(model.getFilteredOutRowsExceptCol(1, cachedRows)).toEqual(new Set([1, 2]));
                expect(firstCalc).not.toHaveBeenCalled();
                expect(secondCalc).not.toHaveBeenCalled();
                expect(model.getFilteredOutRowsExceptCol(0, cachedRows)).toEqual(new Set([2]));
                expect(secondCalc).toHaveBeenCalledOnce();
            } finally {
                model.dispose();
            }
        });

        beforeEach(() => {
            const testBed = createFilterModelTestBed({
                id: 'test',
                appVersion: '3.0.0-alpha',
                sheets: {
                    sheet1: {
                        id: 'sheet1',
                        name: 'sheet1',
                        cellData: {
                            0: {
                                1: { v: 'header' },
                            },
                            1: {
                                1: { v: 123 },
                            },
                            2: {
                                1: { v: 345 },
                            },
                        },
                    },
                },
                locale: LocaleType.ZH_CN,
                name: '',
                sheetOrder: [],
                styles: {},
            });

            univer = testBed.univer;
            get = testBed.get;
        });

        afterEach(() => {
            univer.dispose();
            filterColumn?.dispose();
        });

        it('should not calc when filter fn or range is not set', () => {
            filterColumn = new FilterColumn(
                'test',
                'sheet1',
                get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!.getActiveSheet()!,
                { colId: 0, customFilters: { customFilters: [{ operator: CustomFilterOperator.LESS_THAN, val: 123 }] } },
                { getAlreadyFilteredOutRows() { return new Set(); } }
            );

            expect(filterColumn.hasCache()).toBeFalsy();

            filterColumn.setRangeAndColumn({ startRow: 0, endRow: 100, startColumn: 0, endColumn: 0 }, 0);
            expect(filterColumn.hasCache()).toBeFalsy();

            expect(() => filterColumn.reCalc()).toThrowError();
            expect(filterColumn.hasCache()).toBeFalsy();

            filterColumn.dispose();

            // -------------------------------------------------------

            filterColumn = new FilterColumn(
                'test',
                'sheet1',
                get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!.getActiveSheet()!,
                { colId: 0, customFilters: { customFilters: [{ operator: CustomFilterOperator.LESS_THAN, val: 123 }] } },
                { getAlreadyFilteredOutRows() { return new Set(); } }
            );

            expect(filterColumn.hasCache()).toBeFalsy();

            filterColumn.setCriteria({ colId: 0, customFilters: { customFilters: [{ operator: CustomFilterOperator.LESS_THAN, val: 123 }] } });
            expect(filterColumn.hasCache()).toBeFalsy();

            expect(() => filterColumn.reCalc()).toThrowError();
            expect(filterColumn.hasCache()).toBeFalsy();
        });

        it('should not auto calc when set criteria', () => {
            filterColumn = new FilterColumn(
                'test',
                'sheet1',
                get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!.getActiveSheet()!,
                { colId: 0, customFilters: { customFilters: [{ operator: CustomFilterOperator.LESS_THAN, val: 123 }] } },
                { getAlreadyFilteredOutRows() { return new Set(); } }
            );

            expect(filterColumn.hasCache()).toBeFalsy();

            filterColumn.setRangeAndColumn({ startRow: 0, endRow: 100, startColumn: 0, endColumn: 0 }, 0);
            filterColumn.setCriteria({ colId: 0, customFilters: { customFilters: [{ operator: CustomFilterOperator.LESS_THAN, val: 123 }] } });
            expect(filterColumn.hasCache()).toBeFalsy();
            expect(filterColumn.filteredOutRows).toBeNull();

            filterColumn.reCalc();
            expect(filterColumn.hasCache()).toBeTruthy();
            expect(filterColumn.filteredOutRows!.size).toBe(100);
        });

        it('should filtered out rows correctly', () => {
            filterColumn = new FilterColumn(
                'test',
                'sheet1',
                get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!.getActiveSheet()!,
                { colId: 0, customFilters: { customFilters: [{ operator: CustomFilterOperator.LESS_THAN, val: 123 }] } },
                { getAlreadyFilteredOutRows() { return new Set(); } }
            );

            filterColumn.setRangeAndColumn({ startRow: 1, endRow: 3, startColumn: 1, endColumn: 1 }, 1);
            filterColumn.setCriteria({ colId: 1, customFilters: { customFilters: [{ operator: CustomFilterOperator.GREATER_THAN, val: 200 }] } });
            filterColumn.reCalc();
            expect(filterColumn.filteredOutRows!.size).toBe(1);
        });

        it('should skip rows that already filtered out by other rows', () => {
            filterColumn = new FilterColumn(
                'test',
                'sheet1',
                get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!.getActiveSheet()!,
                { colId: 0, customFilters: { customFilters: [{ operator: CustomFilterOperator.LESS_THAN, val: 123 }] } },
                { getAlreadyFilteredOutRows() { return new Set([1]); } }
            );

            filterColumn.setRangeAndColumn({ startRow: 1, endRow: 3, startColumn: 1, endColumn: 1 }, 1);
            filterColumn.setCriteria({ colId: 1, customFilters: { customFilters: [{ operator: CustomFilterOperator.GREATER_THAN, val: 200 }] } });
            filterColumn.reCalc();
            expect(filterColumn.filteredOutRows!.size).toBe(1);
        });
    });
});

describe('native AutoFilter date groups', () => {
    const range = { startRow: 0, endRow: 9, startColumn: 0, endColumn: 1 };
    const january: IFilterColumn = {
        colId: 0,
        filters: { dateGroupItems: [{ year: 2026, month: 1, dateTimeGrouping: 'month' }] },
    };

    it('reads current numeric results while excluding display formatting and stale formula caches', () => {
        const univer = new Univer();
        univer.registerPlugin(UniverSheetsPlugin);
        const style = { n: { pattern: 'yyyy-mm-dd' } };
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'test',
            appVersion: '1.0.0',
            name: 'Dates',
            locale: LocaleType.EN_US,
            sheetOrder: ['sheet1'],
            styles: {},
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    name: 'Sheet1',
                    cellData: {
                        0: { 0: { v: 'Date' } },
                        1: { 0: { f: '=DATE(2026,1,1)', v: 46023, t: CellValueType.NUMBER, s: style } },
                        2: { 0: { f: '=DATE(2026,2,1)', v: 46054, t: CellValueType.NUMBER, s: style } },
                    },
                },
            },
        });
        const worksheet = workbook.getActiveSheet()!;
        const interceptors = univer.__getInjector().get(SheetInterceptorService);
        const model = FilterModel.deserialize('test', 'sheet1', worksheet, {
            ref: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 0 },
        }, { dateSystem: workbook.getDateSystem() });
        const values = interceptors.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            effect: InterceptorEffectEnum.Value,
            priority: 100,
            handler: (cell, location, next) => {
                if (location.subUnitId === 'sheet1' && location.col === 0 && location.row > 0) {
                    return next({ ...cell, v: location.row === 1 ? 46054 : 46024, t: CellValueType.NUMBER, isInArrayFormulaRange: location.row === 2 });
                }
                return next(cell);
            },
        });
        const display = interceptors.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            effect: InterceptorEffectEnum.Value,
            displayOnly: true,
            priority: 0,
            handler: (cell, location, next) => location.subUnitId === 'sheet1'
                ? next({ ...cell, v: 'formatted-date', t: CellValueType.NUMBER })
                : next(cell),
        });
        try {
            expect(worksheet.getCell(2, 0)?.v).toBe('formatted-date');
            model.setCriteria(0, january, true);
            expect([...model.filteredOutRows]).toEqual([1]);
            expect(worksheet.getCellRaw(2, 0)?.v).toBe(46054);
        } finally {
            display.dispose();
            values.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it('combines groups, literals and blanks with OR and other columns with AND', () => {
        const { univer, sheet } = createDateGroupModelTestBed();
        const model = FilterModel.deserialize('test', 'sheet1', sheet.getActiveSheet()!, { ref: range }, { dateSystem: DateSystem.Date1900 });
        try {
            model.setCriteria(0, { ...january, filters: { ...january.filters, filters: ['pending'], blank: true } }, true);
            expect([...model.filteredOutRows].sort((a, b) => a - b)).toEqual([3, 4, 5, 8]);
            model.setCriteria(1, { colId: 1, filters: { filters: ['East'] } }, true);
            expect([...model.filteredOutRows].sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 8]);
        } finally {
            model.dispose();
            univer.dispose();
        }
    });

    it('preserves explicit groups when all current rows match and detaches the input definition', () => {
        const { univer, sheet } = createDateGroupModelTestBed();
        const model = FilterModel.deserialize('test', 'sheet1', sheet.getActiveSheet()!, {
            ref: { ...range, endRow: 2 },
        }, { dateSystem: DateSystem.Date1900 });
        try {
            const group = { year: 2026, month: 1, dateTimeGrouping: 'month' as const };
            model.setCriteria(0, { colId: 0, filters: { dateGroupItems: [group] } }, true);
            group.month = 2;
            expect(model.filteredOutRows.size).toBe(0);
            expect(model.serialize().filterColumns?.[0].filters?.dateGroupItems).toEqual(january.filters?.dateGroupItems);
        } finally {
            model.dispose();
            univer.dispose();
        }
    });

    it('matches dates added to the selected month after reapplying without expanding the group', () => {
        const { univer, sheet } = createDateGroupModelTestBed();
        const worksheet = sheet.getActiveSheet()!;
        const model = FilterModel.deserialize('test', 'sheet1', worksheet, { ref: range }, { dateSystem: DateSystem.Date1900 });
        try {
            model.setCriteria(0, january, true);
            expect(model.isRowFiltered(3)).toBe(true);
            worksheet.getCellMatrix().setValue(3, 0, { ...worksheet.getCellRaw(3, 0), v: 46026 });
            model.reCalc();
            expect(model.isRowFiltered(3)).toBe(false);
            expect(model.serialize().filterColumns?.[0].filters?.dateGroupItems).toEqual(january.filters?.dateGroupItems);
        } finally {
            model.dispose();
            univer.dispose();
        }
    });

    it('keeps empty group arrays on the legacy literal path without requiring a date context', () => {
        const { univer, sheet } = createDateGroupModelTestBed();
        const model = FilterModel.deserialize('test', 'sheet1', sheet.getActiveSheet()!, { ref: range });
        try {
            const criteria: IFilterColumn = { colId: 0, filters: { filters: ['pending'], dateGroupItems: [], calendarType: 'hijri' } };
            model.setCriteria(0, criteria, true);
            criteria.filters!.dateGroupItems!.push({ year: 2026, dateTimeGrouping: 'year' });
            expect([...model.filteredOutRows].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 7, 8, 9]);
            expect(model.serialize().filterColumns?.[0].filters?.dateGroupItems).toEqual([]);
        } finally {
            model.dispose();
            univer.dispose();
        }
    });

    it('rejects a missing date context before replacing an existing condition', () => {
        const { univer, sheet } = createDateGroupModelTestBed();
        const model = FilterModel.deserialize('test', 'sheet1', sheet.getActiveSheet()!, { ref: range });
        try {
            model.setCriteria(0, { colId: 0, filters: { filters: ['pending'] } }, true);
            const before = model.serialize();
            expect(() => model.setCriteria(0, january, true)).toThrow();
            expect(model.serialize()).toEqual(before);
        } finally {
            model.dispose();
            univer.dispose();
        }
    });

    it('rejects invalid dates before replacing an existing condition or visible rows', () => {
        const { univer, sheet } = createDateGroupModelTestBed();
        const model = FilterModel.deserialize('test', 'sheet1', sheet.getActiveSheet()!, { ref: range }, { dateSystem: DateSystem.Date1900 });
        try {
            model.setCriteria(0, january, true);
            const before = model.serialize();
            expect(() => model.setCriteria(0, { colId: 0, filters: { dateGroupItems: [
                { year: 2026, month: 2, day: 30, dateTimeGrouping: 'day' },
            ] } }, true)).toThrow();
            expect(model.serialize()).toEqual(before);
        } finally {
            model.dispose();
            univer.dispose();
        }
    });

    it('preserves an imported unsupported calendar and its cached rows without partially applying literals', () => {
        const { univer, sheet } = createDateGroupModelTestBed();
        const unsupported = { ...january, filters: { ...january.filters, filters: ['pending'], calendarType: 'japan' } };
        const model = FilterModel.deserialize('test', 'sheet1', sheet.getActiveSheet()!, {
            ref: range,
            filterColumns: [unsupported],
            cachedFilteredOut: [3, 4],
        }, { dateSystem: DateSystem.Date1900 });
        try {
            expect(model.hasUnsupportedCriteria).toBe(true);
            expect(model.serialize().filterColumns).toEqual([unsupported]);
            expect(() => model.reCalc()).toThrow();
            expect([...model.filteredOutRows]).toEqual([3, 4]);
        } finally {
            model.dispose();
            univer.dispose();
        }
    });

    it('interprets serial zero using the supplied 1904 system', () => {
        const { univer, sheet } = createDateGroupModelTestBed();
        const worksheet = sheet.getActiveSheet()!;
        worksheet.getCellMatrix().setValue(1, 0, { v: 0, t: CellValueType.NUMBER, s: { n: { pattern: 'yyyy-mm-dd' } } });
        const model = FilterModel.deserialize('test', 'sheet1', worksheet, { ref: range }, { dateSystem: DateSystem.Date1904 });
        try {
            model.setCriteria(0, { colId: 0, filters: { dateGroupItems: [
                { year: 1904, month: 1, day: 1, dateTimeGrouping: 'day' },
            ] } }, true);
            expect(model.isRowFiltered(1)).toBe(false);
            expect(model.isRowFiltered(2)).toBe(true);
        } finally {
            model.dispose();
            univer.dispose();
        }
    });
});

function createDateGroupModelTestBed() {
    const dateStyle = { n: { pattern: 'yyyy-mm-dd' } };
    const bed = createFilterModelTestBed({
        id: 'test',
        appVersion: '3.0.0-alpha',
        name: '',
        locale: LocaleType.EN_US,
        sheetOrder: ['sheet1'],
        styles: {},
        sheets: { sheet1: {
            id: 'sheet1',
            name: 'Sheet1',
            cellData: {
                0: { 0: { v: 'Date' }, 1: { v: 'Region' } },
                1: { 0: { v: 46023, t: CellValueType.NUMBER, s: dateStyle }, 1: { v: 'East' } },
                2: { 0: { v: 46024, t: CellValueType.NUMBER, s: dateStyle }, 1: { v: 'West' } },
                3: { 0: { v: 46054, t: CellValueType.NUMBER, s: dateStyle }, 1: { v: 'East' } },
                4: { 0: { v: 46023, t: CellValueType.NUMBER }, 1: { v: 'East' } },
                5: { 0: { v: 46023.5, t: CellValueType.NUMBER, s: { n: { pattern: 'hh:mm:ss' } } }, 1: { v: 'East' } },
                6: { 0: { v: 'pending' }, 1: { v: 'East' } },
                7: { 1: { v: 'East' } },
                8: { 0: { v: '2026-01-01', t: CellValueType.STRING }, 1: { v: 'East' } },
                9: { 0: { f: '=DATE(2026,1,1)', v: 46023, t: CellValueType.NUMBER, s: dateStyle }, 1: { v: 'East' } },
            },
        } },
    });
    const locale = bed.get(LocaleService);
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    return { ...bed, sheet: bed.get(IUniverInstanceService).getUnit<Workbook>('test')! };
}

function createFilterModelTestBed(workbookData: IWorkbookData) {
    const univer = new Univer();
    const injector = univer.__getInjector();
    const get = injector.get.bind(injector);

    const sheet = univer.createUnit(UniverInstanceType.UNIVER_SHEET, workbookData);

    const univerInstanceService = get(IUniverInstanceService);
    univerInstanceService.focusUnit('test');

    const logService = get(ILogService);
    logService.setLogLevel(LogLevel.SILENT);

    return {
        univer,
        get,
        sheet,
    };
}

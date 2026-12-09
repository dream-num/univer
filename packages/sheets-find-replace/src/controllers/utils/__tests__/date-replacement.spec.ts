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

import type { ICellData, IExcelDateTimeParts, INumfmtLocaleTag } from '@univerjs/core';
import { CellValueType, DateSystem, excelDateTimePartsToSerial, numfmt } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { getDateReplacementCellData, getNumericCellValue } from '../date-replacement';

const julyDate: IExcelDateTimeParts = {
    year: 2024,
    month: 7,
    day: 9,
    hours: 13,
    minutes: 24,
    seconds: 30,
    fractionalSecond: 0.125,
};

function replaceDate(pattern: string, replacedText: string, {
    original = julyDate,
    dateSystem = DateSystem.Date1900,
    locale = 'en' as INumfmtLocaleTag,
} = {}) {
    const serial = excelDateTimePartsToSerial(original, { dateSystem })!;
    return getDateReplacementCellData({
        serial,
        pattern,
        displayedText: numfmt.format(pattern, serial, { dateSystem, locale }),
        replacedText,
        dateSystem,
        locale,
    });
}

describe('date replacement', () => {
    it.each<{ pattern: string; replacement: string; change: Partial<IExcelDateTimeParts>; locale?: INumfmtLocaleTag }>([
        { pattern: 'yyyy', replacement: '2025', change: { year: 2025 } },
        { pattern: '[$-409]yyyy', replacement: '2025', change: { year: 2025 }, locale: 'zh-CN' },
        { pattern: 'yyyy;@', replacement: '2025', change: { year: 2025 } },
        { pattern: '[>=1]yyyy-mm-dd;yyyy-mm-dd', replacement: '2025-08-10', change: { year: 2025, month: 8, day: 10 } },
        { pattern: '[>=1]yyyy;yyyy', replacement: '2025', change: { year: 2025 } },
        { pattern: '[>=1]m/d;m/d', replacement: '8/9', change: { month: 8 } },
        { pattern: '[=0]"N/A";yyyy-mm-dd', replacement: '2025-07-09', change: { year: 2025 } },
        { pattern: '[>=1]hh:mm;hh:mm', replacement: '14:42', change: { hours: 14, minutes: 42 } },
        { pattern: '[$-F800]mmmm dd, yyyy', replacement: 'July 09, 2025', change: { year: 2025 } },
        { pattern: '[$-F400]h:mm:ss AM/PM', replacement: '1:35:30 PM', change: { minutes: 35 } },
        { pattern: '[$-en-US]yyyy-mm-dd', replacement: '2025-07-09', change: { year: 2025 } },
        { pattern: '[$-en-IN]dd/mm/yyyy', replacement: '09/07/2025', change: { year: 2025 } },
        { pattern: '[$-zh-CN]yyyy"年"m"月"d"日"', replacement: '2025年7月9日', change: { year: 2025 } },
        { pattern: '[$-00000409]yyyy-mm-dd', replacement: '2025-07-09', change: { year: 2025 } },
        { pattern: 'mmmm yyyy;[$-409]mmmm yyyy', replacement: 'July 2025', change: { year: 2025 }, locale: 'zh-CN' },
        { pattern: 'yyy', replacement: '2025', change: { year: 2025 } },
        { pattern: 'e', replacement: '2025', change: { year: 2025 } },
        { pattern: 'yy', replacement: '00', change: { year: 2000 } },
        { pattern: 'y', replacement: '25', change: { year: 2025 } },
        { pattern: 'mm', replacement: '08', change: { month: 8 } },
        { pattern: 'm', replacement: '8', change: { month: 8 } },
        { pattern: 'mmm', replacement: 'Aug', change: { month: 8 } },
        { pattern: 'mmmm', replacement: 'August', change: { month: 8 } },
        { pattern: '[$-409]mmmm', replacement: 'August', change: { month: 8 }, locale: 'zh-CN' },
        { pattern: 'mmm', replacement: '8月', change: { month: 8 }, locale: 'zh-CN' },
        { pattern: 'dd', replacement: '10', change: { day: 10 } },
        { pattern: 'd', replacement: '10', change: { day: 10 } },
        { pattern: 'hh', replacement: '14', change: { hours: 14 } },
        { pattern: 'ss', replacement: '31', change: { seconds: 31 } },
        { pattern: 'm/d', replacement: '8/9', change: { month: 8 } },
        { pattern: 'd/m', replacement: '8/9', change: { day: 8, month: 9 } },
        { pattern: 'mm-dd', replacement: '08-10', change: { month: 8, day: 10 } },
        { pattern: 'yyyy-mm', replacement: '2025-08', change: { year: 2025, month: 8 } },
        { pattern: 'm"月"d"日"', replacement: '8月10日', change: { month: 8, day: 10 } },
        { pattern: 'hh:mm', replacement: '14:42', change: { hours: 14, minutes: 42 } },
        { pattern: 'mm:ss', replacement: '42:31', change: { minutes: 42, seconds: 31 } },
        { pattern: 'h:mm AM/PM', replacement: '12:24 AM', change: { hours: 0 } },
        { pattern: 'h:mm AM/PM', replacement: '12:24 PM', change: { hours: 12 } },
        { pattern: 'h:mm AM/PM', replacement: '2:24 PM', change: { hours: 14 } },
        { pattern: 'yyyy-mm-dd', replacement: '2025-08-10', change: { year: 2025, month: 8, day: 10 } },
        { pattern: 'dd/mm/yyyy', replacement: '10/08/2025', change: { year: 2025, month: 8, day: 10 } },
        { pattern: 'yyyy-mm-dd hh:mm', replacement: '2025-08-10 14:42', change: { year: 2025, month: 8, day: 10, hours: 14, minutes: 42 } },
        { pattern: 'yyyy-mm-dd hh:mm:ss', replacement: '2025-08-10 14:42:31', change: { year: 2025, month: 8, day: 10, hours: 14, minutes: 42, seconds: 31 } },
        { pattern: 'ss.0', replacement: '30.4', change: { fractionalSecond: 0.4 } },
        { pattern: 'ss.000', replacement: '30.375', change: { fractionalSecond: 0.375 } },
        { pattern: 'ss.00', replacement: '30,38', change: { fractionalSecond: 0.38 }, locale: 'fr' },
        { pattern: 'dddd, yyyy-mm-dd', replacement: 'Wednesday, 2024-07-10', change: { day: 10 } },
        { pattern: 'dddd, yyyy-mm-dd', replacement: '星期三, 2024-07-10', change: { day: 10 }, locale: 'zh-CN' },
        { pattern: '[Red]yyyy_-', replacement: '2025 ', change: { year: 2025 } },
    ])('changes $pattern to $replacement and retains all other fields', ({ pattern, replacement, change, locale }) => {
        for (const dateSystem of [DateSystem.Date1900, DateSystem.Date1904]) {
            const expected = excelDateTimePartsToSerial({ ...julyDate, ...change }, { dateSystem });
            const cell = replaceDate(pattern, replacement, { locale, dateSystem });
            expect(cell?.t).toBe(CellValueType.NUMBER);
            expect(cell?.v).toBeCloseTo(expected!, 10);
        }
    });

    it('keeps the original calendar day when changing 12 AM to 1 PM', () => {
        const original = { ...julyDate, hours: 0 };
        expect(replaceDate('h:mm AM/PM', '1:24 PM', { original })?.v).toBeCloseTo(
            excelDateTimePartsToSerial(julyDate, { dateSystem: DateSystem.Date1900 })!,
            10
        );
    });

    it.each([
        { pattern: 'yyyy', replacement: '2025', original: { ...julyDate, month: 2, day: 29 } },
        { pattern: 'yyyy', replacement: '123' },
        { pattern: 'yyyy', replacement: 'TRUE' },
        { pattern: 'mm', replacement: '99' },
        { pattern: 'mm', replacement: '00' },
        { pattern: 'yyyy-mm-dd', replacement: '2025' },
        { pattern: 'yyyy', replacement: '1903', dateSystem: DateSystem.Date1904 },
    ])('preserves $replacement as literal text in $pattern when a date cannot display it', ({ pattern, replacement, original, dateSystem }) => {
        expect(replaceDate(pattern, replacement, { original, dateSystem })).toEqual({ v: replacement, t: CellValueType.FORCE_STRING });
    });

    it.each([
        { pattern: 'yyyy-mm-dd', replacement: '20222-07-09' },
        { pattern: 'yyyy-mm-dd', replacement: '2024/07/09' },
        { pattern: 'yyyy (yyyy)', replacement: '2024 (2025)' },
        { pattern: 'dddd, yyyy-mm-dd', replacement: 'Tuesday, 2024-07-10' },
        { pattern: 'h:mm AM/PM', replacement: '0:24 PM' },
        { pattern: 'm/d/yyyy', replacement: '2/30/2024' },
    ])('preserves $replacement as text when it cannot round-trip through $pattern', ({ pattern, replacement }) => {
        expect(replaceDate(pattern, replacement)).toEqual({ v: replacement });
    });

    it('reads a number stored as a string in a numeric cell', () => {
        expect(getNumericCellValue({ v: '45482.5', t: CellValueType.NUMBER })).toBe(45482.5);
    });

    it('preserves numeric serials when subsecond rounding carried the displayed clock field', () => {
        const halfSec = replaceDate('yyyy-mm-dd hh:mm:ss', '2024-07-09 13:24:35', {
            original: { ...julyDate, seconds: 30, fractionalSecond: 0.6 },
        });
        expect(halfSec?.t).toBe(CellValueType.NUMBER);
        expect(numfmt.format('yyyy-mm-dd hh:mm:ss', halfSec!.v as number)).toBe('2024-07-09 13:24:35');

        const minuteCarry = replaceDate('yyyy-mm-dd hh:mm', '2024-07-09 13:30', {
            original: { ...julyDate, seconds: 59, fractionalSecond: 0.6 },
        });
        expect(minuteCarry?.t).toBe(CellValueType.NUMBER);
        expect(numfmt.format('yyyy-mm-dd hh:mm', minuteCarry!.v as number)).toBe('2024-07-09 13:30');

        const csecCarry = replaceDate('ss.00', '32.00', {
            original: { ...julyDate, seconds: 30, fractionalSecond: 0.996 },
        });
        expect(csecCarry?.t).toBe(CellValueType.NUMBER);
        expect(numfmt.format('ss.00', csecCarry!.v as number)).toBe('32.00');

        // Pure date edit preserves the original subsecond precision.
        const dateOnly = replaceDate('yyyy-mm-dd', '2025-07-09', {
            original: { ...julyDate, seconds: 30, fractionalSecond: 0.6 },
        });
        expect(dateOnly).toEqual({
            v: excelDateTimePartsToSerial({ ...julyDate, year: 2025, seconds: 30, fractionalSecond: 0.6 }, { dateSystem: DateSystem.Date1900 }),
            t: CellValueType.NUMBER,
        });
    });

    it('handles 3-section zero dates in Date1904 and rejects cross-section format mismatches safely', () => {
        const matchingSections = getDateReplacementCellData({
            serial: 0,
            pattern: 'yyyy/mm/dd;yyyy-mm-dd;yyyy/mm/dd',
            displayedText: '1904/01/01',
            replacedText: '1905/01/01',
            dateSystem: DateSystem.Date1904,
            locale: 'en',
        });
        expect(matchingSections).toEqual({ v: 366, t: CellValueType.NUMBER });

        const mismatchedSections = getDateReplacementCellData({
            serial: 0,
            pattern: 'yyyy-mm-dd;yyyy-mm-dd;yyyy/mm/dd',
            displayedText: '1904/01/01',
            replacedText: '1905/01/01',
            dateSystem: DateSystem.Date1904,
            locale: 'en',
        });
        expect(mismatchedSections).toEqual({ v: '1905/01/01' });
    });

    it.each<{ cell: ICellData }>([
        { cell: { v: '45482.5', t: CellValueType.FORCE_STRING } },
        { cell: { v: 45482.5, f: '=NOW()' } },
        { cell: { v: 45482.5, si: 'shared-formula' } },
        { cell: { v: Number.POSITIVE_INFINITY } },
    ])('excludes $cell from numeric replacement', ({ cell }) => {
        expect(getNumericCellValue(cell)).toBeUndefined();
    });

    it.each([
        { serial: -1, pattern: 'yyyy', displayedText: '2024' },
        { pattern: 'General', displayedText: '45482.5' },
        { pattern: '@', displayedText: '45482.5' },
        { pattern: '#,##0.0', displayedText: '45,482.5' },
        { serial: 1.5, pattern: '[h]:mm', displayedText: '36:00' },
        { pattern: 'yyyy', displayedText: 'something else' },
    ])('leaves $pattern with display $displayedText to ordinary replacement when the date cannot be confirmed', ({ serial = 45482.5, pattern, displayedText }) => {
        expect(getDateReplacementCellData({
            serial,
            pattern,
            displayedText,
            replacedText: '2025',
            dateSystem: DateSystem.Date1900,
            locale: 'en',
        })).toBeUndefined();
    });
});

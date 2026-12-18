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

// Derived from numfmt 3.2.6 (MIT), commit c2cfdfa01bb1f24df51e985825671eb480daed4c.
// See packages/core/src/shared/numfmt/LICENSE.

// @vitest-environment node

import { describe, expect, it } from 'vitest';
import * as numfmt from '../api';

describe('local numfmt API', () => {
    it.each(['\n', '\r', '\u2028', '\u2029'])('preserves escaped line separators in Excel formats (%j)', (separator) => {
        const pattern = `[$-409]m/d\\${separator}h:mm;@`;
        expect(numfmt.isValidFormat(pattern)).toBe(true);
        expect(numfmt.format(pattern, 44137.5)).toBe(`11/2${separator}12:00`);
        expect(numfmt.format(`0\\${separator}0`, 12)).toBe(`1${separator}2`);
        expect(numfmt.format('0\\n', 12)).toBe('12n');
    });

    it('reports the selected section without confusing duration, calendar and conditional fallback', () => {
        const pattern = '[<1][h]:mm;yyyy-mm-dd';
        expect(numfmt.getValueFormatInfo(pattern, 0.5)).toMatchObject({
            type: 'time',
            isDuration: true,
            elapsedUnit: 'hour',
            minuteDigits: 2,
            year: false,
        });
        expect(numfmt.getValueFormatInfo(pattern, 45482.5)).toMatchObject({
            type: 'date',
            isDuration: false,
            year: true,
            month: true,
            day: true,
            minutes: false,
        });
        expect(numfmt.getValueFormatInfo('[>1]0"%;";[<0]0.0%;0', -0.15)).toMatchObject({
            type: 'percent',
            maxDecimals: 1,
            scale: 100,
        });
        expect(numfmt.getValueFormatInfo('yyyy;[h]:mm', 0)?.type).toBe('date');
        expect(numfmt.getValueFormatInfo('yyyy;[h]:mm', -1)?.elapsedUnit).toBe('hour');
        expect(numfmt.getValueFormatInfo('[<1]0;[>1]0', 1)).toBeNull();
        expect(numfmt.getValueFormatInfo('[<1]0', 2)?.type).toBe('general');
        expect(numfmt.getValueFormatInfo('mm:ss.00', 0.1)).toMatchObject({
            minutes: true,
            month: false,
            fractionalSecondDigits: 2,
        });
    });

    it('keeps grouping boundaries and quoted digits separate from numeric fields', () => {
        expect(numfmt.formatToParts('0%"%"', 0.5)).toEqual([
            { type: 'integer', value: '50' },
            { type: 'percentSign', value: '%' },
            { type: 'literal', value: '%' },
        ]);
        expect(numfmt.formatToParts('#,##0.00"02"', -1234.02, { locale: 'en' })).toEqual([
            { type: 'minusSign', value: '-' },
            { type: 'integer', value: '1' },
            { type: 'group', value: ',' },
            { type: 'integer', value: '234' },
            { type: 'decimal', value: '.' },
            { type: 'fraction', value: '02' },
            { type: 'literal', value: '02' },
        ]);
    });

    it('attributes rendered digits to the right field even when literal digits look identical', () => {
        expect(numfmt.formatToParts('[$-409]yyyy-mm-dd"09"', 45482)).toEqual([
            { type: 'year', value: '2024' },
            { type: 'literal', value: '-' },
            { type: 'month', value: '07' },
            { type: 'literal', value: '-' },
            { type: 'day', value: '09' },
            { type: 'literal', value: '09' },
        ]);
        expect(numfmt.formatToParts('[<1][m]:ss.0;yyyy', 75.31 / 86400, { locale: 'fr' })).toEqual([
            { type: 'elapsedMinute', value: '1' },
            { type: 'literal', value: ':' },
            { type: 'second', value: '15' },
            { type: 'decimal', value: ',' },
            { type: 'fractionalSecond', value: '3' },
        ]);
    });

    it.each([
        ['#,##0.00', -12345678.9],
        ['0.0%', 0.0294],
        ['0.00E+00', 12.34],
        ['yyyy-mm-dd', -1],
        ['ddd mmmm d h:mm:ss.00 AM/PM', 45482.5],
        ['# ?/?', 1.25],
        ['@', 'hello'],
        ['General', Number.NaN],
        ['[<1]0;[>1]0', 1],
        ['0;0;0;0', 2],
    ] as const)('reconstructs the formatted text for %s including fallback output', (pattern, value) => {
        const options = { locale: 'fr', throws: false };
        expect(numfmt.formatToParts(pattern, value, options).map((part) => part.value).join(''))
            .toBe(numfmt.format(pattern, value, options));
    });

    it.each([
        ['#,##0.00', 1234.567, '1,234.57'],
        ['0.0%', 0.0294, '2.9%'],
        ['0.00E+00', 12.34, '1.23E+01'],
        ['yyyy-mm-dd', 3290, '1909-01-02'],
        ['# ?/?', 1.25, '1 1/4'],
        ['@', 'hello', 'hello'],
    ])('formats %s', (pattern, value, expected) => {
        expect(numfmt.format(pattern, value)).toBe(expected);
    });

    it('exposes color and metadata helpers', () => {
        expect(numfmt.formatColor('[Green]0;[Red]-0', -1)).toBe('red');
        expect(numfmt.isDateFormat('yyyy-mm-dd')).toBe(true);
        expect(numfmt.isPercentFormat('0%')).toBe(true);
        expect(numfmt.isTextFormat('@')).toBe(true);
        expect(numfmt.isValidFormat('0.00')).toBe(true);
    });
});

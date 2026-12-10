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

import { CellValueType, DateSystem } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import type { ICellReplacementOptions } from '../cell-replacement';
import { buildReplacedCellData, serializeCellForReplace } from '../cell-replacement';

function options(locale: ICellReplacementOptions['locale'] = 'en'): ICellReplacementOptions {
    return { locale, dateSystem: DateSystem.Date1900, region: locale, sections: new Map() };
}

describe('cell replacement', () => {
    it('chooses among conditional, fallback and quoted percent sections of one format', () => {
        const pattern = '[>1]0"%;";[<0]0.0%;0';
        const context = options();
        const text = (v: number) => serializeCellForReplace({ v }, pattern, context)?.text;
        expect(text(12)).toBe('12');
        expect(text(-0.15)).toBe('-15%');
        expect(text(0.5)).toBe('0.5');
    });

    it('retains the calendar day when editing a time shown with rounded midnight seconds', () => {
        const pattern = 'yyyy-mm-dd hh:mm:ss';
        const cell = { v: 45482 + 86399.75 / 86400, t: CellValueType.NUMBER };
        const context = options();
        const edit = serializeCellForReplace(cell, pattern, context)!;
        expect(edit.text).toBe('2024-07-09 00:00:00');
        const replacement = buildReplacedCellData('2024-07-09 00:00:05', cell, pattern, edit, context);
        expect(replacement.v).toBeCloseTo(45482 + 5 / 86400, 9);
        expect(replacement.t).toBe(CellValueType.NUMBER);
    });

    it('reads the clock on serial day 60 without normalizing it to March', () => {
        const pattern = 'hh:mm:ss';
        const cell = { v: 60.558689236111114, t: CellValueType.NUMBER };
        const context = options();
        const edit = serializeCellForReplace(cell, pattern, context)!;
        expect(edit.text).toBe('13:24:31');
        const replacement = buildReplacedCellData('13:24:35', cell, pattern, edit, context);
        expect(replacement).toEqual({ v: 60 + 48275 / 86400, t: CellValueType.NUMBER });
    });

    it('keeps elapsed time and explicit seconds fractions with a localized decimal', () => {
        const context = options('fr');
        for (const [pattern, hour, serialDay] of [['[h]:mm', 30, 0], ['hh:mm:ss.000', 6, 60]] as const) {
            const cell = { v: serialDay + (hour * 3600 + 0.125) / 86400, t: CellValueType.NUMBER };
            const edit = serializeCellForReplace(cell, pattern, context)!;
            expect(edit.text).toBe(`${String(hour).padStart(2, '0')}:00:00,125`);
            const replacement = buildReplacedCellData(edit.text.replace('125', '25'), cell, pattern, edit, context);
            expect(replacement.v).toBeCloseTo(serialDay + (hour * 3600 + 0.25) / 86400, 9);
        }
    });

    it('preserves the date component order chosen by the edit pattern', () => {
        const pattern = 'dd/mm/yyyy';
        const cell = { v: 45482.5, t: CellValueType.NUMBER };
        const context = options();
        const edit = serializeCellForReplace(cell, pattern, context)!;
        expect(edit.text).toBe('09/07/2024');
        const replacement = buildReplacedCellData('09/07/2025', cell, pattern, edit, context);
        expect(replacement).toEqual({ v: 45847.5, t: CellValueType.NUMBER });
    });

    it.each([
        { text: '2025-07-09 18:00:00', fraction: 0.75 },
        { text: '2025-07-09 00:00:00', fraction: 0 },
        { text: '2025-07-09', fraction: 0.25 },
    ])('commits $text with its supplied or hidden time', ({ text, fraction }) => {
        const pattern = 'yyyy-mm-dd';
        const cell = { v: 45482.25, t: CellValueType.NUMBER };
        const context = options();
        const edit = serializeCellForReplace(cell, pattern, context)!;
        expect(buildReplacedCellData(text, cell, pattern, edit, context)).toEqual({
            v: 45847 + fraction,
            t: CellValueType.NUMBER,
        });
    });

    it('stores a lone equals sign as text', () => {
        const cell = { v: 'label' };
        const context = options();
        const edit = serializeCellForReplace(cell, undefined, context)!;
        expect(buildReplacedCellData('=', cell, undefined, edit, context)).toEqual({ v: '=', t: CellValueType.STRING });
    });

    it('keeps AM/PM meridiem in the editable time and handles fractional seconds with meridiem', () => {
        const cell = { v: 45482 + 48270 / 86400, t: CellValueType.NUMBER };
        const pattern = 'h:mm AM/PM';
        const context = options();
        const edit = serializeCellForReplace(cell, pattern, context)!;
        expect(edit.text).toBe('1:24:30 PM');
        expect(edit.segments).toEqual([
            { text: '1:24', visible: true },
            { text: ':30', visible: false },
            { text: ' PM', visible: true },
        ]);
        const replacement = buildReplacedCellData('1:24:30 AM', cell, pattern, edit, context);
        expect(replacement.v).toBeCloseTo(45482 + 5070 / 86400, 9);

        const fractionalCell = { v: 45482 + 48270.125 / 86400, t: CellValueType.NUMBER };
        const fractionalEdit = serializeCellForReplace(fractionalCell, 'h:mm:ss.000 AM/PM', context)!;
        expect(fractionalEdit.text).toBe('1:24:30.125 PM');
        const fractionalReplacement = buildReplacedCellData('1:24:30.25 AM', fractionalCell, 'h:mm:ss.000 AM/PM', fractionalEdit, context);
        expect(fractionalReplacement.v).toBeCloseTo(45482 + 5070.25 / 86400, 9);

        const prefixEdit = serializeCellForReplace(cell, 'AM/PM h:mm', context)!;
        expect(prefixEdit.text).toBe('PM 1:24:30');
        const prefixReplacement = buildReplacedCellData('AM 1:24:30', cell, 'AM/PM h:mm', prefixEdit, context);
        expect(prefixReplacement.v).toBeCloseTo(45482 + 5070 / 86400, 9);
    });

    it('preserves 15-digit decimal precision and consumes a leading apostrophe on write', () => {
        const context = options();
        const cell = { v: 'amount' };
        const edit = serializeCellForReplace(cell, undefined, context)!;

        expect(buildReplacedCellData('1.23456789012345', cell, undefined, edit, context)).toEqual({
            v: 1.23456789012345,
            t: CellValueType.NUMBER,
        });
        expect(buildReplacedCellData("'00123", cell, undefined, edit, context)).toEqual({
            v: '00123',
            t: CellValueType.FORCE_STRING,
        });
        expect(buildReplacedCellData("'", cell, undefined, edit, context)).toEqual({
            v: '',
            t: CellValueType.FORCE_STRING,
        });
    });

    it('partitions hidden date and duration components out of visible replacement segments', () => {
        const context = options();
        const yearEdit = serializeCellForReplace({ v: 45497.5, t: CellValueType.NUMBER }, 'yyyy', context)!;
        expect(yearEdit.text).toBe('2024/07/24');
        expect(yearEdit.segments).toEqual([
            { text: '2024', visible: true },
            { text: '/07/24', visible: false },
        ]);

        const monthInitialEdit = serializeCellForReplace({ v: 39272.5, t: CellValueType.NUMBER }, 'mmmmm yyyy', context)!;
        expect(monthInitialEdit.text).toBe('2007/07/09');
        expect(monthInitialEdit.segments).toEqual([
            { text: '2007', visible: true },
            { text: '/07/09', visible: false },
        ]);

        const durationEdit = serializeCellForReplace({ v: (30 * 3600 + 30) / 86400, t: CellValueType.NUMBER }, '[h]:mm', context)!;
        expect(durationEdit.text).toBe('30:00:30');
        expect(durationEdit.segments).toEqual([
            { text: '30:00', visible: true },
            { text: ':30', visible: false },
        ]);
    });

    it('preserves hidden milliseconds when non-second fields change in time or datetime formats', () => {
        const context = options();
        for (const [pattern, seconds, expectedDisplay] of [
            ['yyyy-mm-dd hh:mm:ss', 48270.125, '2024-07-09 13:24:30'],
            ['yyyy-mm-dd hh:mm:ss', 48270.625, '2024-07-09 13:24:31'],
        ] as const) {
            const cell = { v: 45482 + seconds / 86400, t: CellValueType.NUMBER };
            const edit = serializeCellForReplace(cell, pattern, context)!;
            expect(edit.text).toBe(expectedDisplay);

            const yearOnly = buildReplacedCellData(edit.text.replace('2024', '2025'), cell, pattern, edit, context);
            expect(yearOnly.v).toBeCloseTo(45847 + seconds / 86400, 9);
            expect(yearOnly.t).toBe(CellValueType.NUMBER);

            const hourOnly = buildReplacedCellData(edit.text.replace('13:', '14:'), cell, pattern, edit, context);
            expect(hourOnly.v).toBeCloseTo(45482 + (seconds + 3600) / 86400, 9);
            expect(hourOnly.t).toBe(CellValueType.NUMBER);
        }

        const timeCell = { v: 45482 + 48270.125 / 86400, t: CellValueType.NUMBER };
        const timeEdit = serializeCellForReplace(timeCell, 'hh:mm:ss', context)!;
        expect(timeEdit.text).toBe('13:24:30');
        expect(buildReplacedCellData('14:24:30', timeCell, 'hh:mm:ss', timeEdit, context).v).toBeCloseTo(45482 + 51870.125 / 86400, 9);
        expect(buildReplacedCellData('13:25:30', timeCell, 'hh:mm:ss', timeEdit, context).v).toBeCloseTo(45482 + 48330.125 / 86400, 9);
        expect(buildReplacedCellData('13:24:35', timeCell, 'hh:mm:ss', timeEdit, context).v).toBeCloseTo(45482 + 48275 / 86400, 9);

        const datetimeCell = { v: 45482 + 48270.125 / 86400, t: CellValueType.NUMBER };
        const datetimeEdit = serializeCellForReplace(datetimeCell, 'yyyy-mm-dd hh:mm:ss', context)!;
        expect(buildReplacedCellData('2024-07-09 13:24:35', datetimeCell, 'yyyy-mm-dd hh:mm:ss', datetimeEdit, context).v).toBeCloseTo(45482 + 48275 / 86400, 9);
        expect(buildReplacedCellData('2025-07-09 13:24:30.000', datetimeCell, 'yyyy-mm-dd hh:mm:ss', datetimeEdit, context).v).toBeCloseTo(45847 + 48270 / 86400, 9);

        const midnightCarryCell = { v: 45482 + 59.75 / 86400, t: CellValueType.NUMBER };
        const midnightCarryEdit = serializeCellForReplace(midnightCarryCell, 'yyyy-mm-dd hh:mm:ss', context)!;
        expect(midnightCarryEdit.text).toBe('2024-07-09 00:01:00');
        expect(buildReplacedCellData('2024-07-09 00:00:00', midnightCarryCell, 'yyyy-mm-dd hh:mm:ss', midnightCarryEdit, context)).toEqual({
            v: 45482,
            t: CellValueType.NUMBER,
        });
    });

    it('ignores Object.prototype keys when inspecting number format patterns', () => {
        const context = options();
        for (const pattern of ['constructor', 'toString', '__proto__']) {
            const cell = { v: 123, t: CellValueType.NUMBER };
            const edit = serializeCellForReplace(cell, pattern, context)!;
            expect(edit).toEqual({ text: '123' });
            expect(buildReplacedCellData('50%', cell, pattern, edit, context)).toEqual({
                v: 0.5,
                t: CellValueType.NUMBER,
                s: { n: { pattern: '0%' } },
            });
        }
    });
});

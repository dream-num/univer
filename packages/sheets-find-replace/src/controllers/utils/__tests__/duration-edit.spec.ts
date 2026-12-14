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

import { CellValueType, numfmt, regexp } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { prepareCellEdit, replaceCellValue } from '../cell-replacement';
import { ALL_VISIBLE_SPANS, createVisibleSpanBuffer } from '../visible-spans';
import { createOptions, replaceInValuesMode } from './replacement-test-utils';

describe('duration replacement adversarial matrix', () => {
    it.each([
        { pattern: '[h]', seconds: -7199.75, find: '2', replacement: '3', expected: -10799.75 },
        { pattern: '[m]', seconds: -4559.75, find: '76', replacement: '77', expected: -4619.75 },
        { pattern: '[h]:mm:ss', seconds: 86399.75, find: '24:', replacement: '25:', expected: 89999.75 },
    ])('preserves the original rounding delta across a carry in $pattern', ({ pattern, seconds, find, replacement, expected }) => {
        const { result } = replaceInValuesMode(seconds / 86400, pattern, find, replacement);
        expect((result!.v as number) * 86400).toBeCloseTo(expected, 6);
    });

    it.each([
        { pattern: '[m]', serial: 75 / 1440, find: '75', replacement: '76', whole: false, expected: 76 / 1440, display: '76' },
        { pattern: '[m]', serial: 75 / 1440, find: '75', replacement: '76', whole: true, expected: 76 / 1440 },
        { pattern: '[s]', serial: 75 / 86400, find: '75', replacement: '76', whole: false, expected: 76 / 86400, display: '76' },
        { pattern: '[m]', serial: 55 / 1440, find: '55', replacement: '76', whole: false, expected: 76 / 1440 },
        { pattern: '[h]', serial: 30 / 24, find: '30', replacement: '31', whole: true, expected: 31 / 24 },
        { pattern: '[hh]:mm:ss', serial: 5 / 24, find: '05', replacement: '06', whole: false, expected: 6 / 24 },
        { pattern: '[mm]:ss', serial: 5 / 1440, find: '05', replacement: '06', whole: false, expected: 6 / 1440 },
        { pattern: '[ss]', serial: 5 / 86400, find: '05', replacement: '06', whole: false, expected: 6 / 86400 },
        { pattern: '[s]', serial: -1.25, find: '108000', replacement: '108001', whole: false, expected: -108001 / 86400, display: '-108001' },
        { pattern: '[h]', serial: -1, find: '24', replacement: '25', whole: false, expected: -25 / 24, display: '-25' },
    ])('keeps elapsed units in $pattern for $find → $replacement (whole=$whole)', ({ pattern, serial, find, replacement, whole, expected, display }) => {
        const { canReplace, result } = replaceInValuesMode(serial, pattern, find, replacement, createOptions(), whole);
        expect(canReplace).toBe(true);
        expect(result?.t).toBe(CellValueType.NUMBER);
        expect(result?.v).toBeCloseTo(expected, 12);
        if (display) expect(numfmt.format(pattern, result!.v as number)).toBe(display);
    });

    it.each([
        { pattern: '[h]:m:s', seconds: 3725, find: '5', replacement: '15', expected: 3735 },
        { pattern: '[h]:m:s', seconds: 3725, find: '1:2', replacement: '3:4', expected: 11045 },
        { pattern: '[m]:s', seconds: 4505, find: '75:5', replacement: '76:15', expected: 4575 },
        { pattern: '[h]:m', seconds: 3930, find: '5', replacement: '15', expected: 4530 },
        // Replacing the whole time preserves hidden milliseconds unless the input supplies a fraction.
        { pattern: '[h]:mm:ss', seconds: 4271.11, find: '1:11:11', replacement: '2:00:00', expected: 7200.11, whole: true },
        { pattern: '[h]:mm:ss', seconds: 4271.11, find: '1:11:11', replacement: '2:00:00.0', expected: 7200, whole: true },
    ])('edits $find → $replacement in $pattern without shifting other fields', ({ pattern, seconds, find, replacement, expected, whole }) => {
        const { canReplace, result } = replaceInValuesMode(seconds / 86400, pattern, find, replacement, createOptions(), whole);
        expect(canReplace).toBe(true);
        expect(result?.t).toBe(CellValueType.NUMBER);
        expect((result!.v as number) * 86400).toBeCloseTo(expected, 6);
    });

    it('preserves hidden lower seconds and milliseconds when replacing elapsed minutes ([m])', () => {
        const serial = (75 * 60 + 30.25) / 86400;
        const { canReplace, result } = replaceInValuesMode(serial, '[m]', '75', '76');
        expect(canReplace).toBe(true);
        expect(result?.t).toBe(CellValueType.NUMBER);
        expect((result!.v as number) * 86400).toBeCloseTo(76 * 60 + 30.25, 6);
    });

    it('keeps hidden milliseconds unchanged when replacing colliding digits in [h]:mm:ss', () => {
        // 1:11:11.110 under [h]:mm:ss displays "1:11:11". Replacing 11 -> 12 must produce 1:12:12.110.
        const serial = (3600 + 11 * 60 + 11.11) / 86400;
        const { canReplace, result } = replaceInValuesMode(serial, '[h]:mm:ss', '11', '12');
        expect(canReplace).toBe(true);
        expect(result?.t).toBe(CellValueType.NUMBER);
        expect((result!.v as number) * 86400).toBeCloseTo(3600 + 12 * 60 + 12.11, 6);
    });

    it('aligns duration display rounding for subseconds >= 0.5s under [h]:mm:ss', () => {
        // 1:11:11.600 displays "1:11:12" under [h]:mm:ss.
        const serial = (3600 + 11 * 60 + 11.6) / 86400;
        const secEdit = replaceInValuesMode(serial, '[h]:mm:ss', '12', '15');
        expect(secEdit.canReplace).toBe(true);
        expect(secEdit.result?.t).toBe(CellValueType.NUMBER);
        expect((secEdit.result!.v as number) * 86400).toBeCloseTo(3600 + 11 * 60 + 15, 6);

        const hourEdit = replaceInValuesMode(serial, '[h]:mm:ss', '1:11', '2:11');
        expect(hourEdit.canReplace).toBe(true);
        expect((hourEdit.result!.v as number) * 86400).toBeCloseTo(2 * 3600 + 11 * 60 + 11.6, 6);
    });

    it.each([
        { find: '75', replacement: '76', expected: 76.125 },
        { find: ',1', replacement: ',5', expected: 75.5 },
        { find: '75,1', replacement: '76,1', expected: 76.1 },
    ])('preserves hidden digits only when $find leaves the localized fraction untouched', ({ find, replacement, expected }) => {
        const { canReplace, result } = replaceInValuesMode(75.125 / 86400, '[s].0', find, replacement, createOptions('fr'));
        expect(canReplace).toBe(true);
        expect(result?.t).toBe(CellValueType.NUMBER);
        expect((result!.v as number) * 86400).toBeCloseTo(expected, 6);
    });

    it('uses exact unrounded seconds in Formulas mode across elapsed hours, minutes, and seconds', () => {
        const hourSerial = (3600 + 12.75) / 86400;
        for (const pattern of ['[h]:mm:ss', '[h]:mm', '[h]', '[h]:mm:ss.0']) {
            const cell = { v: hourSerial, t: CellValueType.NUMBER };
            const expr = regexp.createLiteralRegExp('1:', 'gi');
            const replaced = replaceCellValue(cell, pattern, '1:', '2:', expr, false, true, createOptions());
            expect(replaced?.t).toBe(CellValueType.NUMBER);
            expect((replaced!.v as number) * 86400).toBeCloseTo(7212.75, 6);
        }

        const minSerial = (75 * 60 + 12.75) / 86400;
        for (const pattern of ['[m]:ss', '[m]', '[m]:ss.0']) {
            const cell = { v: minSerial, t: CellValueType.NUMBER };
            const expr = regexp.createLiteralRegExp('75:', 'gi');
            const replaced = replaceCellValue(cell, pattern, '75:', '76:', expr, false, true, createOptions());
            expect(replaced?.t).toBe(CellValueType.NUMBER);
            expect((replaced!.v as number) * 86400).toBeCloseTo(76 * 60 + 12.75, 6);
        }

        const secSerial = 74.75 / 86400;
        const secCell = { v: secSerial, t: CellValueType.NUMBER };
        expect(prepareCellEdit(secCell, '[s]', createOptions(), true)?.text).toBe('74.75');
        const secReplaced = replaceCellValue(secCell, '[s]', '74', '76', regexp.createLiteralRegExp('74', 'gi'), false, true, createOptions());
        expect((secReplaced!.v as number) * 86400).toBeCloseTo(76.75, 6);

        // Negative duration in Formulas mode also stays unrounded.
        const negCell = { v: -(3600 + 12.75) / 86400, t: CellValueType.NUMBER };
        const negReplaced = replaceCellValue(negCell, '[h]:mm:ss', '1:', '2:', regexp.createLiteralRegExp('1:', 'gi'), false, true, createOptions());
        expect((negReplaced!.v as number) * 86400).toBeCloseTo(-(7200 + 12.75), 6);
    });

    it('matches numfmt display rounding exactly across sub-millisecond carry thresholds in Values mode', () => {
        // Reported regression: 7215.9499 / 86400 displays "2:00:15.9" under [h]:mm:ss.0.
        const belowTenthsCarry = 7215.9499 / 86400;
        const secEdit = replaceInValuesMode(belowTenthsCarry, '[h]:mm:ss.0', '15.9', '17.9');
        expect(secEdit.canReplace).toBe(true);
        expect(secEdit.result?.t).toBe(CellValueType.NUMBER);
        expect((secEdit.result!.v as number) * 86400).toBeCloseTo(7217.9, 6);

        // Hour-only edit on sub-millisecond values preserves exact hidden tail without 0.1s/0.01s drift.
        for (const [pattern, sub] of [
            ['[h]:mm:ss', 0.4999],
            ['[h]:mm:ss', 0.5],
            ['[h]:mm:ss.0', 0.9499],
            ['[h]:mm:ss.0', 0.9501],
            ['[h]:mm:ss.00', 0.9949],
            ['[h]:mm:ss.00', 0.9951],
        ] as const) {
            const serial = (3612 + sub) / 86400;
            const hourEdit = replaceInValuesMode(serial, pattern, '1:', '2:');
            expect(hourEdit.canReplace).toBe(true);
            expect((hourEdit.result!.v as number) * 86400).toBeCloseTo(7212 + sub, 5);
        }

        // Direct symmetry oracle against numfmt.format across carry boundaries and locales.
        const thresholds = [0.4995, 0.4999, 0.5, 0.9495, 0.9499, 0.9501, 0.9949, 0.9951, 0.9994, 0.9996, 0.99991];
        const patterns = ['[h]', '[h]:mm', '[h]:mm:ss', '[h]:mm:ss.0', '[h]:mm:ss.00', '[h]:mm:ss.000', '[m]:ss.0', '[s].0'];
        const buf = createVisibleSpanBuffer();

        for (const locale of ['en', 'fr'] as const) {
            const options = createOptions(locale);
            for (const pattern of patterns) {
                for (const base of [59, 3599, 7215]) {
                    for (const sub of thresholds) {
                        const serial = (base + sub) / 86400;
                        const displayed = numfmt.format(pattern, serial, options);
                        const edit = prepareCellEdit({ v: serial, t: CellValueType.NUMBER }, pattern, options, false, buf)!;
                        let visible = edit.text;
                        if (buf.count !== ALL_VISIBLE_SPANS) {
                            visible = '';
                            for (let i = 0; i < buf.count; i++) {
                                visible += edit.text.slice(buf.offsets[i * 2], buf.offsets[i * 2 + 1]);
                            }
                        }
                        expect(visible).toBe(displayed);
                    }
                }
            }
        }
    });

    it('keeps whole negative days exact when editing elapsed hours', () => {
        expect(replaceInValuesMode(-1, '[h]', '24', '48').result?.v).toBe(-2);
    });

    it.each([
        { pattern: '[s]', serial: -3612.75 / 86400, find: '3613', replacement: '3615', expected: -3615 },
        { pattern: '[m]', serial: -59.6 / 86400, find: '-1', replacement: '-2', expected: -119.6 },
        { pattern: '[h]', serial: -3599.6 / 86400, find: '-1', replacement: '-2', expected: -7199.6 },
        { pattern: '[s];[s]', serial: -75.6 / 86400, find: '76', replacement: '80', expected: -80 },
        { pattern: '[h]', serial: 2958466 + 3599.6 / 86400, find: '71003185', replacement: '71003186', expected: 2958466 * 86400 + 7199.6, precision: 3 },
        { pattern: '[m]', serial: 2958466 + 59.6 / 86400, find: '4260191041', replacement: '4260191042', expected: 2958466 * 86400 + 119.6, precision: 3 },
    ])('preserves sign and precision for $find in $pattern', ({ pattern, serial, find, replacement, expected, precision = 5 }) => {
        const { canReplace, result } = replaceInValuesMode(serial, pattern, find, replacement);
        expect(canReplace).toBe(true);
        expect((result!.v as number) * 86400).toBeCloseTo(expected, precision);
    });
});

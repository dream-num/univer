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

import { CellValueType, DateSystem, numfmt, regexp } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import type { ICellReplacementOptions } from '../cell-replacement';
import { canReplaceNumericCell, replaceCellValue } from '../cell-replacement';

function createOptions(locale: ICellReplacementOptions['locale'] = 'en'): ICellReplacementOptions {
    return { locale, dateSystem: DateSystem.Date1900, region: locale, sections: new Map() };
}

function replaceDurationInValuesMode(
    serial: number,
    pattern: string,
    findString: string,
    replaceString: string,
    options: ICellReplacementOptions = createOptions(),
    matchesTheWholeCell = false
) {
    const displayed = numfmt.format(pattern, serial, options);
    const displayMatched = matchesTheWholeCell ? displayed === findString : displayed.includes(findString);
    expect(displayMatched, `display "${displayed}" should match "${findString}" for "${pattern}"`).toBe(true);

    const cell = { v: serial, t: CellValueType.NUMBER };
    const canReplace = canReplaceNumericCell(cell, pattern, findString, false, matchesTheWholeCell, false, options);
    const expr = regexp.createLiteralRegExp(findString, 'gi');
    const result = replaceCellValue(cell, pattern, findString, replaceString, expr, false, matchesTheWholeCell, false, options);
    return { displayed, canReplace, result };
}

describe('duration replacement adversarial matrix', () => {
    it('replaces cumulative elapsed minutes ([m]) and seconds ([s]) as numeric serials', () => {
        const min75 = replaceDurationInValuesMode(75 / 1440, '[m]', '75', '76');
        expect(min75.canReplace).toBe(true);
        expect(min75.result?.t).toBe(CellValueType.NUMBER);
        expect(min75.result!.v as number).toBeCloseTo(76 / 1440, 12);
        expect(numfmt.format('[m]', min75.result!.v as number)).toBe('76');

        // Also works with whole-cell match on [m].
        const min75Whole = replaceDurationInValuesMode(75 / 1440, '[m]', '75', '76', createOptions(), true);
        expect(min75Whole.canReplace).toBe(true);
        expect(min75Whole.result!.v as number).toBeCloseTo(76 / 1440, 12);

        const sec75 = replaceDurationInValuesMode(75 / 86400, '[s]', '75', '76');
        expect(sec75.canReplace).toBe(true);
        expect(sec75.result?.t).toBe(CellValueType.NUMBER);
        expect(sec75.result!.v as number).toBeCloseTo(76 / 86400, 12);
        expect(numfmt.format('[s]', sec75.result!.v as number)).toBe('76');

        // Replacing < 60 to >= 60 under [m] and [s] stays numeric (never rejected by [0-5]?\d).
        const min55 = replaceDurationInValuesMode(55 / 1440, '[m]', '55', '76');
        expect(min55.result?.t).toBe(CellValueType.NUMBER);
        expect(min55.result!.v as number).toBeCloseTo(76 / 1440, 12);

        // Hours-only [h] also supports whole-cell replacement symmetrically with [m] and [s].
        const hour30Whole = replaceDurationInValuesMode(30 / 24, '[h]', '30', '31', createOptions(), true);
        expect(hour30Whole.canReplace).toBe(true);
        expect(hour30Whole.result?.t).toBe(CellValueType.NUMBER);
        expect(hour30Whole.result!.v as number).toBeCloseTo(31 / 24, 12);

        // Zero-padded elapsed units ([hh]:mm:ss, [mm]:ss, [ss]) match leading zeros on single-digit values.
        const paddedHour = replaceDurationInValuesMode(5 / 24, '[hh]:mm:ss', '05', '06');
        expect(paddedHour.canReplace).toBe(true);
        expect(paddedHour.result!.v as number).toBeCloseTo(6 / 24, 12);

        const paddedMin = replaceDurationInValuesMode(5 / 1440, '[mm]:ss', '05', '06');
        expect(paddedMin.canReplace).toBe(true);
        expect(paddedMin.result!.v as number).toBeCloseTo(6 / 1440, 12);

        const paddedSec = replaceDurationInValuesMode(5 / 86400, '[ss]', '05', '06');
        expect(paddedSec.canReplace).toBe(true);
        expect(paddedSec.result!.v as number).toBeCloseTo(6 / 86400, 12);

        // Unpadded duration subfields ([h]:m:s, [m]:s, [h]:m) match unpadded single-digit displays
        // and expand single digits to two digits without corrupting into "015" text.
        const unpaddedHms = replaceDurationInValuesMode((3600 + 120 + 5) / 86400, '[h]:m:s', '5', '15');
        expect(unpaddedHms.canReplace).toBe(true);
        expect(unpaddedHms.result?.t).toBe(CellValueType.NUMBER);
        expect((unpaddedHms.result!.v as number) * 86400).toBeCloseTo(3600 + 120 + 15, 6);

        const unpaddedHmsPair = replaceDurationInValuesMode((3600 + 120 + 5) / 86400, '[h]:m:s', '1:2', '3:4');
        expect(unpaddedHmsPair.canReplace).toBe(true);
        expect((unpaddedHmsPair.result!.v as number) * 86400).toBeCloseTo(3 * 3600 + 4 * 60 + 5, 6);

        const unpaddedMs = replaceDurationInValuesMode((75 * 60 + 5) / 86400, '[m]:s', '75:5', '76:15');
        expect(unpaddedMs.canReplace).toBe(true);
        expect((unpaddedMs.result!.v as number) * 86400).toBeCloseTo(76 * 60 + 15, 6);

        const unpaddedHm = replaceDurationInValuesMode((3600 + 5 * 60 + 30) / 86400, '[h]:m', '5', '15');
        expect(unpaddedHm.canReplace).toBe(true);
        expect((unpaddedHm.result!.v as number) * 86400).toBeCloseTo(3600 + 15 * 60 + 30, 6);

        // Whole-cell replacement on [h]:mm:ss without explicit fraction preserves untouched hidden ms
        // symmetrically with hidden date/time fields; an explicit fraction overrides it.
        const wholeDur = replaceDurationInValuesMode(
            (3600 + 11 * 60 + 11.11) / 86400,
            '[h]:mm:ss',
            '1:11:11',
            '2:00:00',
            createOptions(),
            true
        );
        expect(wholeDur.canReplace).toBe(true);
        expect((wholeDur.result!.v as number) * 86400).toBeCloseTo(7200.11, 6);

        const wholeDurExplicitFrac = replaceDurationInValuesMode(
            (3600 + 11 * 60 + 11.11) / 86400,
            '[h]:mm:ss',
            '1:11:11',
            '2:00:00.0',
            createOptions(),
            true
        );
        expect(wholeDurExplicitFrac.canReplace).toBe(true);
        expect((wholeDurExplicitFrac.result!.v as number) * 86400).toBeCloseTo(7200, 6);
    });

    it('preserves hidden lower seconds and milliseconds when replacing elapsed minutes ([m])', () => {
        const serial = (75 * 60 + 30.25) / 86400;
        const { canReplace, result } = replaceDurationInValuesMode(serial, '[m]', '75', '76');
        expect(canReplace).toBe(true);
        expect(result?.t).toBe(CellValueType.NUMBER);
        expect((result!.v as number) * 86400).toBeCloseTo(76 * 60 + 30.25, 6);
    });

    it('keeps hidden milliseconds unchanged when replacing colliding digits in [h]:mm:ss', () => {
        // 1:11:11.110 under [h]:mm:ss displays "1:11:11". Replacing 11 -> 12 must produce 1:12:12.110.
        const serial = (3600 + 11 * 60 + 11.11) / 86400;
        const { canReplace, result } = replaceDurationInValuesMode(serial, '[h]:mm:ss', '11', '12');
        expect(canReplace).toBe(true);
        expect(result?.t).toBe(CellValueType.NUMBER);
        expect((result!.v as number) * 86400).toBeCloseTo(3600 + 12 * 60 + 12.11, 6);
    });

    it('aligns duration display rounding for subseconds >= 0.5s under [h]:mm:ss', () => {
        // 1:11:11.600 displays "1:11:12" under [h]:mm:ss.
        const serial = (3600 + 11 * 60 + 11.6) / 86400;
        const secEdit = replaceDurationInValuesMode(serial, '[h]:mm:ss', '12', '15');
        expect(secEdit.canReplace).toBe(true);
        expect(secEdit.result?.t).toBe(CellValueType.NUMBER);
        expect((secEdit.result!.v as number) * 86400).toBeCloseTo(3600 + 11 * 60 + 15, 6);

        const hourEdit = replaceDurationInValuesMode(serial, '[h]:mm:ss', '1:11', '2:11');
        expect(hourEdit.canReplace).toBe(true);
        expect((hourEdit.result!.v as number) * 86400).toBeCloseTo(2 * 3600 + 11 * 60 + 11.6, 6);
    });

    it('handles localized decimal separator on colon-less [s].0 and Option A fractional edits', () => {
        const fr = createOptions('fr');
        const serial = 75.125 / 86400;

        // 75.125s formatted as [s].0 displays "75,1" in French locale.
        const intEdit = replaceDurationInValuesMode(serial, '[s].0', '75', '76', fr);
        expect(intEdit.canReplace).toBe(true);
        expect(intEdit.result?.t).toBe(CellValueType.NUMBER);
        expect((intEdit.result!.v as number) * 86400).toBeCloseTo(76.125, 6);

        // Option A: replacing visible fractional digit ",1" -> ",5" drops hidden tail "25".
        const fracEdit = replaceDurationInValuesMode(serial, '[s].0', ',1', ',5', fr);
        expect(fracEdit.canReplace).toBe(true);
        expect((fracEdit.result!.v as number) * 86400).toBeCloseTo(75.5, 6);

        // Cross-field replacement touching the visible fraction ("75,1" -> "76,1") also drops hidden tail "25".
        const crossFieldEdit = replaceDurationInValuesMode(serial, '[s].0', '75,1', '76,1', fr);
        expect(crossFieldEdit.canReplace).toBe(true);
        expect((crossFieldEdit.result!.v as number) * 86400).toBeCloseTo(76.1, 6);
    });
});

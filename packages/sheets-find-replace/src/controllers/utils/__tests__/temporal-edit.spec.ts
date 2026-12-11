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

function createOptions(
    locale: ICellReplacementOptions['locale'] = 'en',
    dateSystem: DateSystem = DateSystem.Date1900
): ICellReplacementOptions {
    return { locale, dateSystem, region: locale, sections: new Map() };
}

/**
 * Adversarial oracle helper mirroring production Values-mode hitCell + replace:
 * verifies the displayed value actually matches `findString` via `numfmt.format`,
 * verifies `canReplaceNumericCell`, and runs real visible-span global replace.
 */
function replaceInValuesMode(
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

describe('temporal replacement adversarial matrix', () => {
    it('preserves hidden century when replacing digits in a two-digit year (yy)', () => {
        // July 9, 2024 at noon formatted as yy -> displays "24".
        const { canReplace, result } = replaceInValuesMode(45482.5, 'yy', '2', '3');
        expect(canReplace).toBe(true);
        // July 9, 2034 at noon (49134.5), NOT 3034 (414376.5).
        expect(result).toEqual({ v: 49134.5, t: CellValueType.NUMBER });
        expect(numfmt.format('yyyy-mm-dd hh:mm', result!.v as number)).toBe('2034-07-09 12:00');
    });

    it('preserves hidden century in compound yy formats (yy-mm-dd and dd/mm/yy)', () => {
        const ymd = replaceInValuesMode(45482.5, 'yy-mm-dd', '24', '34');
        expect(ymd.canReplace).toBe(true);
        expect(ymd.result).toEqual({ v: 49134.5, t: CellValueType.NUMBER });

        const dmy = replaceInValuesMode(45482.5, 'dd/mm/yy', '24', '34');
        expect(dmy.canReplace).toBe(true);
        expect(dmy.result).toEqual({ v: 49134.5, t: CellValueType.NUMBER });

        // Replacing a 2-digit yy display with a full 4-digit year ("24" -> "2025") strips the hidden century
        // instead of producing "202025/07/09".
        for (const pattern of ['yy', 'yy-mm-dd', 'dd/mm/yy']) {
            const expanded = replaceInValuesMode(45482.5, pattern, '24', '2025');
            expect(expanded.canReplace).toBe(true);
            expect(expanded.result).toEqual({ v: 45847.5, t: CellValueType.NUMBER });
            expect(numfmt.format('yyyy-mm-dd', expanded.result!.v as number)).toBe('2025-07-09');
        }
    });

    it('limits fractional-second replacement to displayed digits and preserves hidden milliseconds', () => {
        // 01:00:12.121 formatted as hh:mm:ss.0 displays "01:00:12.1".
        const serial = (3600 + 12.121) / 86400;
        const { canReplace, result } = replaceInValuesMode(serial, 'hh:mm:ss.0', '12', '13');
        expect(canReplace).toBe(true);
        expect(result?.t).toBe(CellValueType.NUMBER);
        // Stored time must become 01:00:13.121, NOT 01:00:13.131.
        expect((result!.v as number) * 86400).toBeCloseTo(3613.121, 6);

        // Option A: explicitly replacing visible fractional digit (.1 -> .5) drops old hidden tail (21).
        const fracEdit = replaceInValuesMode(serial, 'hh:mm:ss.0', '.1', '.5');
        expect(fracEdit.canReplace).toBe(true);
        expect(fracEdit.result?.t).toBe(CellValueType.NUMBER);
        expect((fracEdit.result!.v as number) * 86400).toBeCloseTo(3612.5, 6);

        // Cross-field replacement touching the visible fraction (12.1 -> 13.1, non-whole-cell)
        // drops old hidden tail even when the numeric tenth digit stayed `.1`.
        const crossFieldEdit = replaceInValuesMode(serial, 'hh:mm:ss.0', '12.1', '13.1');
        expect(crossFieldEdit.canReplace).toBe(true);
        expect((crossFieldEdit.result!.v as number) * 86400).toBeCloseTo(3613.1, 6);

        // Whole-cell replacement touches FRACTION and commits the exact new literal without old hidden ms.
        const wholeEdit = replaceInValuesMode(serial, 'hh:mm:ss.0', '01:00:12.1', '02:00:13.1', createOptions(), true);
        expect(wholeEdit.canReplace).toBe(true);
        expect((wholeEdit.result!.v as number) * 86400).toBeCloseTo(7213.1, 6);

        // Unfractionated hh:mm:ss preserves hidden milliseconds (< 500ms) when replacing displayed seconds,
        // consistent with [h]:mm:ss.
        const hiddenMsEdit = replaceInValuesMode(serial, 'hh:mm:ss', '12', '13');
        expect(hiddenMsEdit.canReplace).toBe(true);
        expect((hiddenMsEdit.result!.v as number) * 86400).toBeCloseTo(3613.121, 6);

        // Unfractionated hh:mm:ss with rounded carry (>= 500ms): hour edit keeps .600, second edit drops carry.
        const roundedSerial = (3600 + 11.6) / 86400;
        const roundedHourEdit = replaceInValuesMode(roundedSerial, 'hh:mm:ss', '01', '02');
        expect(roundedHourEdit.canReplace).toBe(true);
        expect((roundedHourEdit.result!.v as number) * 86400).toBeCloseTo(7211.6, 6);
        const roundedSecEdit = replaceInValuesMode(roundedSerial, 'hh:mm:ss', '12', '13');
        expect(roundedSecEdit.canReplace).toBe(true);
        expect((roundedSecEdit.result!.v as number) * 86400).toBeCloseTo(3613, 6);

        // Datetime with fractional seconds also preserves hidden tail on second edit and drops on fraction edit.
        const dtSerial = 45482 + (3600 + 12.121) / 86400;
        const dtSec = replaceInValuesMode(dtSerial, 'yyyy-mm-dd hh:mm:ss.0', '12', '13');
        expect((dtSec.result!.v as number - 45482) * 86400).toBeCloseTo(3613.121, 6);
        const dtFrac = replaceInValuesMode(dtSerial, 'yyyy-mm-dd hh:mm:ss.0', '.1', '.5');
        expect((dtFrac.result!.v as number - 45482) * 86400).toBeCloseTo(3612.5, 6);
    });

    it('handles rounded display fractional seconds (.160 displayed as .2 under hh:mm:ss.0)', () => {
        const serial = (3600 + 12.16) / 86400;
        const secEdit = replaceInValuesMode(serial, 'hh:mm:ss.0', '12', '13');
        expect(secEdit.canReplace).toBe(true);
        expect((secEdit.result!.v as number) * 86400).toBeCloseTo(3613.16, 6);

        const fracEdit = replaceInValuesMode(serial, 'hh:mm:ss.0', '.2', '.5');
        expect(fracEdit.canReplace).toBe(true);
        expect((fracEdit.result!.v as number) * 86400).toBeCloseTo(3612.5, 6);
    });

    it('strips synthetic leading zeros when single-digit unpadded date/time fields expand to two digits', () => {
        // 2024-07-09 formatted as m"月"d"日" displays "7月9日" while editPattern falls back to yyyy/mm/dd.
        const dayExpand = replaceInValuesMode(45482.5, 'm"月"d"日"', '9', '15');
        expect(dayExpand.canReplace).toBe(true);
        expect(dayExpand.result).toEqual({ v: 45488.5, t: CellValueType.NUMBER });
        expect(numfmt.format('yyyy-mm-dd', dayExpand.result!.v as number)).toBe('2024-07-15');

        const monthExpand = replaceInValuesMode(45482.5, 'm"月"d"日"', '7', '12');
        expect(monthExpand.canReplace).toBe(true);
        expect(monthExpand.result).toEqual({ v: 45635.5, t: CellValueType.NUMBER });
        expect(numfmt.format('yyyy-mm-dd', monthExpand.result!.v as number)).toBe('2024-12-09');

        // 01:02:05 formatted as h:m:s displays "1:2:5" while editPattern uses padded ss ("1:2:05").
        const secSerial = (3600 + 120 + 5) / 86400;
        const secExpand = replaceInValuesMode(secSerial, 'h:m:s', '5', '15');
        expect(secExpand.canReplace).toBe(true);
        expect(secExpand.result?.t).toBe(CellValueType.NUMBER);
        expect((secExpand.result!.v as number) * 86400).toBeCloseTo(3600 + 120 + 15, 6);

        // Both month and day expand simultaneously from synthetic leading zeros (2024-07-07 -> 2024-11-11).
        const bothExpand = replaceInValuesMode(45480.5, 'm"月"d"日"', '7', '11');
        expect(bothExpand.canReplace).toBe(true);
        expect(numfmt.format('yyyy-mm-dd', bothExpand.result!.v as number)).toBe('2024-11-11');

        // Unpadded h:m:s.0 editing .1 -> .5 keeps single-digit seconds valid.
        const secFracSerial = (3600 + 120 + 5.121) / 86400;
        const secFracEdit = replaceInValuesMode(secFracSerial, 'h:m:s.0', '.1', '.5');
        expect(secFracEdit.canReplace).toBe(true);
        expect((secFracEdit.result!.v as number) * 86400).toBeCloseTo(3600 + 120 + 5.5, 6);
    });

    it('preserves day/month order when editing dd/mm/yyyy or YMD dates to a 2-digit year across locales', () => {
        // 2024-07-09 formatted as dd/mm/yyyy -> "09/07/2024", replace "2024" -> "25" => 2025-07-09 (NOT Sep 7).
        const { canReplace, result } = replaceInValuesMode(45482.5, 'dd/mm/yyyy', '2024', '25', createOptions('en'));
        expect(canReplace).toBe(true);
        expect(result).toEqual({ v: 45847.5, t: CellValueType.NUMBER });
        expect(numfmt.format('yyyy-mm-dd', result!.v as number)).toBe('2025-07-09');

        // YMD editPattern (e.g. yyyy-mm-dd / dd.mm.yyyy -> "2024/07/09") edited to 2-digit year "25/07/09"
        // must become 2025-07-09 in both en (MDY) and de (DMY) locales, never 2009-07-25 or a string.
        for (const locale of ['en', 'de'] as const) {
            for (const pattern of ['yyyy-mm-dd', 'dd.mm.yyyy']) {
                const ymd2 = replaceInValuesMode(45482.5, pattern, '2024', '25', createOptions(locale));
                expect(ymd2.canReplace).toBe(true);
                expect(ymd2.result).toEqual({ v: 45847.5, t: CellValueType.NUMBER });
                expect(numfmt.format('yyyy-mm-dd', ymd2.result!.v as number)).toBe('2025-07-09');
            }
        }
    });

    it('keeps hidden day untouched when replacing year on yyyy with colliding digits', () => {
        // 2024-07-24 formatted as yyyy displays "2024"; replacing "24" -> "25" must keep day 24.
        const { canReplace, result } = replaceInValuesMode(45497.5, 'yyyy', '24', '25');
        expect(canReplace).toBe(true);
        expect(result).toEqual({ v: 45862.5, t: CellValueType.NUMBER });
        expect(numfmt.format('yyyy-mm-dd', result!.v as number)).toBe('2025-07-24');
    });

    it('stores invalid leap day replacement as text in both 1900 and 1904 date systems', () => {
        for (const dateSystem of [DateSystem.Date1900, DateSystem.Date1904]) {
            const leapSerial = numfmt.parseDate('2024-02-29', { dateSystem })!.v + 86399.6 / 86400;
            const { canReplace, result } = replaceInValuesMode(
                leapSerial,
                'yyyy',
                '2024',
                '2025',
                createOptions('en', dateSystem)
            );
            expect(canReplace).toBe(true);
            expect(result?.t).toBe(CellValueType.STRING);
        }
    });
});

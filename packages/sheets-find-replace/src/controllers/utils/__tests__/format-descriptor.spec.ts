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

import { describe, expect, it } from 'vitest';
import type { FormatDescriptorCache } from '../format-descriptor';
import {
    ELAPSED_HOURS,
    ELAPSED_MINUTES,
    ELAPSED_SECONDS,
    FIELD_NONE,
    FIELD_NUMERIC,
    FIELD_PADDED,
    FIELD_TEXT,
    FMT_DAY_SHIFT,
    FMT_HAS_ALPHA_BIT,
    FMT_HOUR_SHIFT,
    FMT_KIND_DURATION,
    FMT_KIND_NUMBER,
    FMT_KIND_PERCENT,
    FMT_KIND_TEMPORAL,
    FMT_MINUTE_SHIFT,
    FMT_MONTH_SHIFT,
    FMT_SECOND_SHIFT,
    FMT_YEAR_SHIFT,
    getFormatElapsedUnit,
    getFormatField,
    getFormatFracDigits,
    getFormatKind,
    getFormatMeridiemMode,
    MERIDIEM_PREFIX,
    MERIDIEM_SUFFIX,
    selectCompiledSection,
} from '../format-descriptor';

describe('format descriptor bitmask compilation', () => {
    it('packs temporal field widths, fractional seconds, and meridiem position into a 31-bit SMI', () => {
        const cache: FormatDescriptorCache = new Map();

        const yy = selectCompiledSection('yy', 45482, cache)!;
        expect(getFormatKind(yy.flags)).toBe(FMT_KIND_TEMPORAL);
        expect(getFormatField(yy.flags, FMT_YEAR_SHIFT)).toBe(FIELD_NUMERIC);
        expect(getFormatField(yy.flags, FMT_MONTH_SHIFT)).toBe(FIELD_NONE);
        expect(getFormatField(yy.flags, FMT_DAY_SHIFT)).toBe(FIELD_NONE);
        expect(yy.flags & FMT_HAS_ALPHA_BIT).toBe(0);

        const frac1 = selectCompiledSection('hh:mm:ss.0', 0.5, cache)!;
        expect(getFormatKind(frac1.flags)).toBe(FMT_KIND_TEMPORAL);
        expect(getFormatField(frac1.flags, FMT_HOUR_SHIFT)).toBe(FIELD_PADDED);
        expect(getFormatField(frac1.flags, FMT_MINUTE_SHIFT)).toBe(FIELD_PADDED);
        expect(getFormatField(frac1.flags, FMT_SECOND_SHIFT)).toBe(FIELD_PADDED);
        expect(getFormatFracDigits(frac1.flags)).toBe(1);

        const frac3 = selectCompiledSection('h:m:s.000 AM/PM', 0.5, cache)!;
        expect(getFormatField(frac3.flags, FMT_HOUR_SHIFT)).toBe(FIELD_NUMERIC);
        expect(getFormatField(frac3.flags, FMT_MINUTE_SHIFT)).toBe(FIELD_NUMERIC);
        expect(getFormatField(frac3.flags, FMT_SECOND_SHIFT)).toBe(FIELD_NUMERIC);
        expect(getFormatFracDigits(frac3.flags)).toBe(3);
        expect(getFormatMeridiemMode(frac3.flags)).toBe(MERIDIEM_SUFFIX);
        expect(frac3.flags & FMT_HAS_ALPHA_BIT).toBe(FMT_HAS_ALPHA_BIT);

        const prefixAmpm = selectCompiledSection('AM/PM h:mm', 0.5, cache)!;
        expect(getFormatMeridiemMode(prefixAmpm.flags)).toBe(MERIDIEM_PREFIX);
    });

    it('preserves padded month width when followed by day and resolves minutes before seconds', () => {
        const cache: FormatDescriptorCache = new Map();

        const mmdd = selectCompiledSection('mm-dd', 45482, cache)!;
        expect(getFormatField(mmdd.flags, FMT_MONTH_SHIFT)).toBe(FIELD_PADDED);
        expect(getFormatField(mmdd.flags, FMT_DAY_SHIFT)).toBe(FIELD_PADDED);
        expect(getFormatField(mmdd.flags, FMT_MINUTE_SHIFT)).toBe(FIELD_NONE);

        const md = selectCompiledSection('m"月"d"日"', 45482, cache)!;
        expect(getFormatField(md.flags, FMT_MONTH_SHIFT)).toBe(FIELD_NUMERIC);
        expect(getFormatField(md.flags, FMT_DAY_SHIFT)).toBe(FIELD_NUMERIC);

        const mmss = selectCompiledSection('mm:ss', 0.5, cache)!;
        expect(getFormatField(mmss.flags, FMT_MONTH_SHIFT)).toBe(FIELD_NONE);
        expect(getFormatField(mmss.flags, FMT_MINUTE_SHIFT)).toBe(FIELD_PADDED);
        expect(getFormatField(mmss.flags, FMT_SECOND_SHIFT)).toBe(FIELD_PADDED);

        const monthInitial = selectCompiledSection('mmmmm yyyy', 45482, cache)!;
        expect(getFormatField(monthInitial.flags, FMT_MONTH_SHIFT)).toBe(FIELD_TEXT);
        expect(getFormatField(monthInitial.flags, FMT_YEAR_SHIFT)).toBe(FIELD_PADDED);
    });

    it('captures duration elapsed units and fractional digits', () => {
        const cache: FormatDescriptorCache = new Map();

        const hours = selectCompiledSection('[h]:mm:ss', 1.25, cache)!;
        expect(getFormatKind(hours.flags)).toBe(FMT_KIND_DURATION);
        expect(getFormatElapsedUnit(hours.flags)).toBe(ELAPSED_HOURS);
        expect(getFormatFracDigits(hours.flags)).toBe(0);

        const minutes = selectCompiledSection('[m]', 0.05, cache)!;
        expect(getFormatKind(minutes.flags)).toBe(FMT_KIND_DURATION);
        expect(getFormatElapsedUnit(minutes.flags)).toBe(ELAPSED_MINUTES);
        expect(getFormatField(minutes.flags, FMT_MINUTE_SHIFT)).toBe(FIELD_NUMERIC);
        expect(getFormatField(minutes.flags, FMT_SECOND_SHIFT)).toBe(FIELD_NONE);

        const seconds = selectCompiledSection('[s].00', 0.001, cache)!;
        expect(getFormatKind(seconds.flags)).toBe(FMT_KIND_DURATION);
        expect(getFormatElapsedUnit(seconds.flags)).toBe(ELAPSED_SECONDS);
        expect(getFormatFracDigits(seconds.flags)).toBe(2);
    });

    it('selects active conditional, sign, and Object.prototype-safe sections', () => {
        const cache: FormatDescriptorCache = new Map();
        const pattern = '[>1]0"%;";[<0]0.0%;0';
        expect(getFormatKind(selectCompiledSection(pattern, 12, cache)!.flags)).toBe(FMT_KIND_NUMBER);
        expect(getFormatKind(selectCompiledSection(pattern, -0.15, cache)!.flags)).toBe(FMT_KIND_PERCENT);
        expect(getFormatKind(selectCompiledSection(pattern, 0.5, cache)!.flags)).toBe(FMT_KIND_NUMBER);

        // Two-section non-conditional format applies section 0 to zero and positive, section 1 to negative.
        const twoSection = 'yyyy;[h]:mm';
        expect(getFormatKind(selectCompiledSection(twoSection, 45482, cache)!.flags)).toBe(FMT_KIND_TEMPORAL);
        expect(getFormatKind(selectCompiledSection(twoSection, 0, cache)!.flags)).toBe(FMT_KIND_TEMPORAL);
        expect(getFormatKind(selectCompiledSection(twoSection, -1, cache)!.flags)).toBe(FMT_KIND_DURATION);

        for (const key of ['constructor', 'toString', '__proto__']) {
            expect(selectCompiledSection(key, 123, cache)).toBeUndefined();
        }
    });
});

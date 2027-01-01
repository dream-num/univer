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

// @vitest-environment node

import { describe, expect, it } from 'vitest';
import type { IDateGroupSelection } from '../../types/interfaces/date-group-filter';
import { DateSystem } from '../../types/enum/date-system';
import {
    getDateGroupFilterParts,
    prepareDateGroupFilter,
    prepareDateGroupFilterFormat,
    validateDateGroupSelection,
} from '../date-group-filter';
import excelCases from './fixtures/date-group-excel-cases.json';

const context = { dateSystem: DateSystem.Date1900 };

function matcher(selection: IDateGroupSelection, dateSystem = DateSystem.Date1900) {
    const prepared = prepareDateGroupFilter(selection, { dateSystem });
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') {
        throw new Error(`Unexpected preparation: ${JSON.stringify(prepared)}`);
    }
    return prepared.matches;
}

describe('date group filters', () => {
    it.each(excelCases)('matches saved Excel result $id', ({ serial, group, dateSystem, matches }) => {
        const selection = { dateGroupItems: [group] } as IDateGroupSelection;
        expect(matcher(selection, dateSystem as DateSystem)(Number(serial))).toBe(matches);
    });

    it.each([
        [{ year: 2026, dateTimeGrouping: 'year' }, 46023, true],
        [{ year: 2026, dateTimeGrouping: 'year' }, 46388, false],
        [{ year: 2026, month: 1, dateTimeGrouping: 'month' }, 46053.5, true],
        [{ year: 2026, month: 1, dateTimeGrouping: 'month' }, 46054, false],
        [{ year: 2026, month: 1, day: 1, dateTimeGrouping: 'day' }, 46023.5, true],
        [{ year: 2026, month: 1, day: 1, hour: 12, dateTimeGrouping: 'hour' }, 46023.5, true],
        [{ year: 2026, month: 1, day: 1, hour: 12, dateTimeGrouping: 'hour' }, 46023.6, false],
        [{ year: 2026, month: 1, day: 1, hour: 12, minute: 0, dateTimeGrouping: 'minute' }, 46023.5, true],
        [{ year: 2026, month: 1, day: 1, hour: 12, minute: 0, second: 0, dateTimeGrouping: 'second' }, 46023.5, true],
    ])('matches the selected prefix %j', (group, serial, expected) => {
        expect(matcher({ dateGroupItems: [group] } as IDateGroupSelection)(serial)).toBe(expected);
    });

    it('matches overlapping groups without changing the stored selection', () => {
        const selection: IDateGroupSelection = {
            dateGroupItems: [
                { year: 2026, month: 1, dateTimeGrouping: 'month' },
                { year: 2026, month: 1, day: 1, dateTimeGrouping: 'day' },
                { year: 2027, dateTimeGrouping: 'year' },
            ],
        };
        const before = JSON.stringify(selection);
        const matches = matcher(selection);
        expect([46023, 46054, 46388].map(matches)).toEqual([true, false, true]);
        expect(JSON.stringify(selection)).toBe(before);
        expect(matcher({ dateGroupItems: [] })(46023)).toBe(false);
    });

    it.each([
        { dateGroupItems: null },
        { dateGroupItems: [{ year: 2026, month: 1, dateTimeGrouping: 'day' }] },
        { dateGroupItems: [{ year: 2026, month: 13, dateTimeGrouping: 'month' }] },
        { dateGroupItems: [{ year: Number.NaN, dateTimeGrouping: 'year' }] },
        { dateGroupItems: [{ year: '2026', dateTimeGrouping: 'year' }] },
        { dateGroupItems: [{ year: 2026, dateTimeGrouping: 'week' }] },
        { dateGroupItems: [], calendarType: 1 },
    ])('rejects malformed model %j', (value) => {
        expect(validateDateGroupSelection(value).status).toBe('invalid');
    });

    it('validates actual Gregorian dates in the explicit date system', () => {
        expect(prepareDateGroupFilter({ dateGroupItems: [{ year: 2026, month: 2, day: 30, dateTimeGrouping: 'day' }] }, context).status).toBe('invalid');
        const leap: IDateGroupSelection = { dateGroupItems: [{ year: 1900, month: 2, day: 29, dateTimeGrouping: 'day' }] };
        expect(matcher(leap)(60)).toBe(true);
        expect(prepareDateGroupFilter(leap, { dateSystem: DateSystem.Date1904 }).status).toBe('invalid');
    });

    it.each(['japan', 'taiwan', 'korea', 'thai', 'hijri', 'hebrew', 'futureCalendar'])('preserves unsupported calendar %s', (calendarType) => {
        const selection: IDateGroupSelection = { calendarType, dateGroupItems: [{ year: 1447, dateTimeGrouping: 'year' }] };
        expect(validateDateGroupSelection(selection).status).toBe('valid');
        expect(prepareDateGroupFilter(selection, context)).toEqual({ status: 'unsupported', calendarType });
    });

    it.each([undefined, 'none', 'gregorian'])('executes the supported calendar %s', (calendarType) => {
        expect(matcher({ calendarType, dateGroupItems: [{ year: 2026, dateTimeGrouping: 'year' }] })(46023)).toBe(true);
    });

    it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 2958466])('does not coerce an invalid serial %s', (serial) => {
        expect(getDateGroupFilterParts(serial, context)).toBeNull();
        expect(matcher({ dateGroupItems: [{ year: 2026, dateTimeGrouping: 'year' }] })(serial)).toBe(false);
    });

    it('keeps serials zero and sixty as Excel compatibility dates', () => {
        expect(getDateGroupFilterParts(0, context)).toMatchObject({ year: 1900, month: 1, day: 0 });
        expect(getDateGroupFilterParts(60.5, context)).toMatchObject({ year: 1900, month: 2, day: 29, hours: 12 });
        expect(getDateGroupFilterParts(0, { dateSystem: DateSystem.Date1904 })).toMatchObject({ year: 1904, month: 1, day: 1 });
    });

    it('keeps the prepared date system when the caller later changes its context', () => {
        const mutableContext = { dateSystem: DateSystem.Date1900 };
        const prepared = prepareDateGroupFilter({ dateGroupItems: [{ year: 2026, dateTimeGrouping: 'year' }] }, mutableContext);
        mutableContext.dateSystem = DateSystem.Date1904;
        expect(prepared.status).toBe('ready');
        if (prepared.status === 'ready') {
            expect(prepared.matches(46023)).toBe(true);
        }
    });

    it.each([
        ['General', 46023, false],
        ['yyyy-mm-dd', 46023, true],
        ['yyyy-mm-dd hh:mm:ss', 46023.5, true],
        ['hh:mm:ss', 46023.5, false],
        ['[h]:mm:ss', 46023.5, false],
        ['"yyyy-mm-dd"0', 46023, false],
        ['[>=46024]yyyy-mm-dd;0', 46023, false],
        ['[>=46024]yyyy-mm-dd;0', 46024, true],
        ['0;0;yyyy-mm-dd', 0, true],
        ['0;0;yyyy-mm-dd', 46023, false],
    ])('checks the effective format section %s for %s', (pattern, serial, expected) => {
        expect(prepareDateGroupFilterFormat(pattern)(serial)).toBe(expected);
    });
});

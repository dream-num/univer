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
import type { IRegisteredFunctionCase } from '../../../__tests__/registered-function-case';
import type { BaseFunction } from '../../../base-function';
import { evaluateRegisteredFormula } from '../../../__tests__/evaluate-registered-formula';
import { expectRegisteredFunctionResult, getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { getWeekDayByDateSerialNumber, getWeekendArray } from '../../../../basics/date';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { BaseValueObject, ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../../engine/value-object/primitive-object';
import { FUNCTION_NAMES_DATE } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'Value is all date string', args: ['2012-10-1', '2013-3-1'], expected: 110 },
    { label: 'Value is all date string', args: ['2012-10-1', '2013-3-1', '2012-11-22'], expected: 109 },
    {
        label: 'Value is all date string',
        args: ['2012-10-1', '2013-3-1', [[{ number: 41235, format: 'yyyy-mm-dd' }], [{ number: 41247, format: 'yyyy-m-d' }], [{ number: 41295, format: 'yyyy-m-d' }]]],
        expected: 107,
    },
    { label: 'Value is blank cell', args: [null, '2013-3-1'], expected: 29525 },
    { label: 'Value is blank cell', args: ['2012-10-1', null], expected: -29416 },
    { label: 'Value is blank cell', args: ['2012-10-1', '2013-3-1', null], expected: 110 },
    { label: 'Value is boolean', args: [true, '2013-3-1'], expected: { error: ErrorType.VALUE } },
    { label: 'Value is boolean', args: ['2012-10-1', false], expected: { error: ErrorType.VALUE } },
    { label: 'Value is boolean', args: ['2012-10-1', '2013-3-1', true], expected: { error: ErrorType.VALUE } },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, '2013-3-1'], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: ['2012-10-1', { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    {
        label: 'Value is error',
        args: ['2012-10-1', '2013-3-1', { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    { label: 'Value is not date string', args: ['test', '2013-3-1'], expected: { error: ErrorType.VALUE } },
    { label: 'Value is not date string', args: ['2012-10-1', 'test'], expected: { error: ErrorType.VALUE } },
    {
        label: 'Value is not date string',
        args: ['2012-10-1', '2013-3-1', 'test'],
        expected: { error: ErrorType.VALUE },
    },
    { label: 'Value is number or date string', args: [45122, '2013-3-1'], expected: -2706 },
    { label: 'Value is number or date string', args: [45122, '2013-3-1', 45001], expected: -2705 },
    { label: 'checks the serial-zero boundary in both date systems', args: [0, 366], expected: 261 },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [0, 366],
        expected: 261,
        dateSystem: DateSystem.Date1904,
    },
    { label: 'uses the configured date system for serial zero', args: [0, 0], expected: 0 },
    {
        label: 'uses the configured date system for serial zero',
        args: [0, 0],
        expected: 1,
        dateSystem: DateSystem.Date1904,
    },
];

describe('NETWORKDAYS', () => {
    it.each([
        { v: 'abc', t: CellValueType.STRING },
        { v: 1, t: CellValueType.BOOLEAN },
    ])('returns #VALUE! for a non-date holiday before an invalid serial', async (holiday) => {
        const result = await evaluateRegisteredFormula('=NETWORKDAYS(45292,45657,B1:B2)', {
            0: { 1: holiday },
            1: { 1: { v: -3.5 } },
        });
        expect(result).toBe(ErrorType.VALUE);
    });

    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_DATE.NETWORKDAYS, testCase);
    });
});

function calculateRegisteredValue(fn: BaseFunction, ...args: BaseValueObject[]): BaseValueObject {
    const result = fn.calculate(...args);
    if (!(result instanceof BaseValueObject)) {
        throw new TypeError('Expected a registered formula value');
    }
    return result;
}

function countDayByDay(start: number, end: number, weekend: number | string, holidays: number[], dateSystem: DateSystem): number {
    const weekendDays = getWeekendArray(weekend);
    let count = 0;
    for (let day = Math.min(Math.floor(start), Math.floor(end)); day <= Math.max(Math.floor(start), Math.floor(end)); day++) {
        if (!weekendDays.includes(getWeekDayByDateSerialNumber(day, dateSystem)) && !holidays.some((holiday) => Math.floor(holiday) === day)) {
            count++;
        }
    }
    return Math.floor(end) >= Math.floor(start) ? count : -count;
}

describe('Working-day ranges', () => {
    it.each([DateSystem.Date1900, DateSystem.Date1904])('rejects non-finite date arguments before holidays in date system %s', (dateSystem) => {
        const ordinary = getRegisteredFunction(FUNCTION_NAMES_DATE.NETWORKDAYS);
        ordinary.setDateSystem(dateSystem);
        const invalid = NumberValueObject.create(Number.NaN);

        for (const [from, to] of [[invalid, NumberValueObject.create(10)], [NumberValueObject.create(10), invalid]]) {
            expect(calculateRegisteredValue(ordinary, from, to).getValue()).toBe(ErrorType.NUM);
            expect(calculateRegisteredValue(ordinary, from, to, ArrayValueObject.createByArray([[1, 2, 2]])).getValue()).toBe(ErrorType.NUM);
            expect(calculateRegisteredValue(ordinary, from, to, ErrorValueObject.create(ErrorType.NA)).getValue()).toBe(ErrorType.NUM);
        }
        for (const invalid of [Infinity, -Infinity]) {
            expect(calculateRegisteredValue(ordinary, NumberValueObject.create(invalid), NumberValueObject.create(10)).getValue()).toBe(ErrorType.NUM);
        }
    });

    it.each([DateSystem.Date1900, DateSystem.Date1904])('retains holiday deduplication in date system %s', (dateSystem) => {
        const holidays = [59, 59.9, 60, 60, 61.1, 99, 100, 101];
        const holidayArray = ArrayValueObject.create({
            calculateValueList: transformToValueObject([holidays]),
            rowCount: 1,
            columnCount: holidays.length,
            unitId: '',
            sheetId: '',
            row: 0,
            column: 0,
        });
        const ordinary = getRegisteredFunction(FUNCTION_NAMES_DATE.NETWORKDAYS);
        ordinary.setDateSystem(dateSystem);

        for (const [from, to] of [[58, 100], [100, 58], [60, 60]]) {
            expect(calculateRegisteredValue(ordinary, NumberValueObject.create(from), NumberValueObject.create(to), holidayArray).getValue())
                .toBe(countDayByDay(from, to, 1, holidays, dateSystem));
        }
    });
});

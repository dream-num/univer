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
import { evaluateRegisteredFormula } from '../../../__tests__/evaluate-registered-formula';
import { expectRegisteredFunctionResult } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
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

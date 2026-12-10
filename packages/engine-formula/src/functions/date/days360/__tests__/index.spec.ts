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

import { DateSystem } from '@univerjs/core';
import { describe, it } from 'vitest';
import type { IRegisteredFunctionCase } from '../../../__tests__/registered-function-case';
import { expectRegisteredFunctionResult } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { FUNCTION_NAMES_DATE } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'checks the serial-zero boundary in both date systems', args: [0, 366, 0], expected: 361 },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [0, 366, 0],
        expected: 360,
        dateSystem: DateSystem.Date1904,
    },
    { label: 'uses the configured date system for numeric serials', args: [0, 31], expected: 31 },
    {
        label: 'uses the configured date system for numeric serials',
        args: [0, 31],
        expected: 30,
        dateSystem: DateSystem.Date1904,
    },
    {
        label: 'value is array',
        args: [[[{ number: 40997, format: 'yyyy-m-d' }, 'test', true, false, { error: ErrorType.NAME }]], [[{ number: 39508, format: 'yyyy-m-d' }], [null], [{ number: 41364, format: 'yyyy-m-d' }]], [[null], [null], [1], [null], [null]]],
        expected: [[-1468, { error: ErrorType.VALUE }, 38940, 38941, { error: ErrorType.NAME }], [-40409, { error: ErrorType.VALUE }, -1, 0, { error: ErrorType.NAME }], [361, { error: ErrorType.VALUE }, 40769, 40770, { error: ErrorType.NAME }], [{ error: ErrorType.NA }, { error: ErrorType.VALUE }, { error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NAME }], [{ error: ErrorType.NA }, { error: ErrorType.VALUE }, { error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NAME }]],
    },
    { label: 'value is boolean', args: [false, 43832.233], expected: 43202 },
    { label: 'value is boolean', args: [false, 43832.233, true], expected: 43202 },
    { label: 'value is error', args: [1, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'value is normal', args: ['2021/1/29', '2021/3/31'], expected: 62 },
    { label: 'value is normal', args: ['2021/1/29', '2021/3/31', 1], expected: 61 },
    { label: 'value is normal string', args: ['test', '2021-12-31'], expected: { error: ErrorType.VALUE } },
    { label: 'value is normal, endDate < startDate', args: ['2021/3/31', '2021/1/29'], expected: -61 },
    { label: 'value is normal, endDate < startDate', args: ['2021/3/31', '2021/1/29', 1], expected: -61 },
];

describe('DAYS360', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_DATE.DAYS360, testCase);
    });
});

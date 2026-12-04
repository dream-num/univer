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
    { label: 'checks the serial-zero boundary in both date systems', args: [0, 0], expected: 31 },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [0, 0],
        expected: 30,
        dateSystem: DateSystem.Date1904,
    },
    { label: 'keeps the fictitious 1900-02-29 serial when it is the month end', args: [60, 0], expected: 59 },
    { label: 'parses compact English month date strings like Excel', args: ['1Feb2016', 0], expected: 42429 },
    { label: 'treats serial zero as 1904-01-01 in the 1904 date system', args: [0, 0], expected: 31 },
    { label: 'treats serial zero as 1904-01-01 in the 1904 date system', args: [31, 0], expected: 31 },
    {
        label: 'treats serial zero as 1904-01-01 in the 1904 date system',
        args: [0, 0],
        expected: 30,
        dateSystem: DateSystem.Date1904,
    },
    {
        label: 'treats serial zero as 1904-01-01 in the 1904 date system',
        args: [31, 0],
        expected: 59,
        dateSystem: DateSystem.Date1904,
    },
    { label: 'truncates a fractional months argument toward zero', args: ['2011/1/15', 1.5], expected: 40602 },
    { label: 'truncates a fractional months argument toward zero', args: ['2011/1/15', -1.5], expected: 40543 },
    { label: 'truncates a fractional months argument toward zero', args: ['2011/1/15', -0.5], expected: 40574 },
    {
        label: 'value is array',
        args: [[[{ number: 40997, format: 'yyyy-m-d' }, 'test', true, false, { error: ErrorType.NAME }]], 1],
        expected: [[41029, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
    { label: 'value is boolean', args: ['2011/1/1', true], expected: { error: ErrorType.VALUE } },
    { label: 'value is boolean', args: ['2011/1/1', false], expected: { error: ErrorType.VALUE } },
    { label: 'value is error', args: ['2011/1/1', { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'value is normal', args: ['2011/1/1', 1], expected: 40602 },
    { label: 'value is normal', args: ['2011/1/1', -3], expected: 40482 },
    { label: 'value is normal string', args: ['test', 1], expected: { error: ErrorType.VALUE } },
];

describe('EOMONTH', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_DATE.EOMONTH, testCase);
    });
});

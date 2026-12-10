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
    { label: 'All value is normal', args: [43831, 1], expected: { number: 43862, format: 'yyyy/mm/dd;@' } },
    {
        label: 'Clamps month-end overflow to the target month last day',
        args: [45900, -2],
        expected: { number: 45838, format: 'yyyy/mm/dd;@' },
    },
    {
        label: 'Clamps to February for non-leap years',
        args: [45747, -1],
        expected: { number: 45716, format: 'yyyy/mm/dd;@' },
    },
    {
        label: 'Months is array',
        args: [43831, [[1], [2]]],
        expected: [[{ number: 43862, format: 'yyyy/mm/dd;@' }], [{ number: 43891, format: 'yyyy/mm/dd;@' }]],
    },
    {
        label: 'Months is array with multiple format values',
        args: [43831, [[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, 1900]]],
        expected: [[{ number: 43862, format: 'yyyy/mm/dd;@' }, { error: ErrorType.VALUE }, { number: 43862, format: 'yyyy/mm/dd;@' }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { number: 43831, format: 'yyyy/mm/dd;@' }], [{ number: 43831, format: 'yyyy/mm/dd;@' }, { number: 46874, format: 'yyyy/mm/dd;@' }, { number: 43891, format: 'yyyy/mm/dd;@' }, { error: ErrorType.VALUE }, { number: 43739, format: 'yyyy/mm/dd;@' }, { number: 101660, format: 'yyyy/mm/dd;@' }]],
    },
    {
        label: 'Start date is array',
        args: [[[43832], [43833]], 1],
        expected: [[{ number: 43863, format: 'yyyy/mm/dd;@' }], [{ number: 43864, format: 'yyyy/mm/dd;@' }]],
    },
    {
        label: 'Start date is array with multiple format values',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, 1900]], 1],
        expected: [[{ number: 32, format: 'yyyy/mm/dd;@' }, { error: ErrorType.VALUE }, { number: 32, format: 'yyyy/mm/dd;@' }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { number: 31, format: 'yyyy/mm/dd;@' }], [{ number: 31, format: 'yyyy/mm/dd;@' }, { number: 130, format: 'yyyy/mm/dd;@' }, { number: 33, format: 'yyyy/mm/dd;@' }, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { number: 1931, format: 'yyyy/mm/dd;@' }]],
    },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [0, 1],
        expected: { number: 31, format: 'yyyy/mm/dd;@' },
    },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [0, 1],
        expected: { number: 31, format: 'yyyy/mm/dd;@' },
        dateSystem: DateSystem.Date1904,
    },
    {
        label: 'preserves Excel serial 60 when no month is added',
        args: [60, 0],
        expected: { number: 59, format: 'yyyy/mm/dd;@' },
    },
    {
        label: 'truncates a fractional months argument toward zero',
        args: [40558, 1.5],
        expected: { number: 40589, format: 'yyyy/mm/dd;@' },
    },
    {
        label: 'truncates a fractional months argument toward zero',
        args: [40558, -1.5],
        expected: { number: 40527, format: 'yyyy/mm/dd;@' },
    },
    {
        label: 'truncates a fractional months argument toward zero',
        args: [40558, -0.5],
        expected: { number: 40558, format: 'yyyy/mm/dd;@' },
    },
    {
        label: 'uses the configured date system for serials around the epoch',
        args: [31, 1],
        expected: { number: 59, format: 'yyyy/mm/dd;@' },
    },
    {
        label: 'uses the configured date system for serials around the epoch',
        args: [31, 1],
        expected: { number: 60, format: 'yyyy/mm/dd;@' },
        dateSystem: DateSystem.Date1904,
    },
];

describe('EDATE', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_DATE.EDATE, testCase);
    });
});

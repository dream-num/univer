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
    { label: 'Value is all normal', args: [43832, 2], expected: 1 },
    { label: 'Value is all normal', args: ['2008-11-26', 1], expected: 48 },
    {
        label: 'Value is array',
        args: [[[{ number: 39778, format: 'yyyy-mm-dd' }, { number: 39786, format: 'yyyy-m-d' }, { number: 39834, format: 'yyyy-m-d' }]], 1],
        expected: [[48, 49, 4]],
    },
    { label: 'Value is blank cell', args: [null, 2], expected: 1 },
    { label: 'Value is blank cell', args: ['2008-11-26', null], expected: { error: ErrorType.NUM } },
    { label: 'Value is boolean', args: [false, 2], expected: { error: ErrorType.VALUE } },
    { label: 'Value is boolean', args: ['2008-11-26', true], expected: { error: ErrorType.VALUE } },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 2], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: ['2008-11-26', { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'checks the serial-zero boundary in both date systems', args: [0, 1], expected: 0 },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [0, 1],
        expected: 1,
        dateSystem: DateSystem.Date1904,
    },
    { label: 'ignores the time fraction of a date serial', args: [45654.5, 1], expected: 52 },
    { label: 'ignores the time fraction of a date serial', args: ['2024-12-28 12:00', 1], expected: 52 },
    { label: 'ignores the time fraction of a date serial', args: ['2019-01-06 12:00', 2], expected: 1 },
    { label: 'ignores the time fraction of a date serial', args: [43471.5, 21], expected: 1 },
    { label: 'ignores the time fraction of a date serial', args: ['2024-12-29 12:00', 21], expected: 52 },
    { label: 'return type 21 follows ISO 8601 at year boundaries', args: ['2024-12-30', 21], expected: 1 },
    { label: 'return type 21 follows ISO 8601 at year boundaries', args: ['2025-12-29', 21], expected: 1 },
    { label: 'return type 21 follows ISO 8601 at year boundaries', args: ['2021-1-4', 21], expected: 1 },
    { label: 'return type 21 follows ISO 8601 at year boundaries', args: ['2021-2-1', 21], expected: 5 },
    { label: 'return type 21 follows ISO 8601 at year boundaries', args: ['2016-1-4', 21], expected: 1 },
    { label: 'serialNumber value', args: ['2011-1-1', 2], expected: 1 },
    { label: 'serialNumber value', args: ['2011-1-1', 21], expected: 52 },
    { label: 'uses the 1904 epoch when serial is zero', args: [0, 1], expected: 0 },
    { label: 'uses the 1904 epoch when serial is zero', args: [0, 1], expected: 1, dateSystem: DateSystem.Date1904 },
    { label: 'uses the Excel weekday for serial 60 in the 1900 date system', args: [60, 1], expected: 9 },
];

describe('WEEKNUM', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_DATE.WEEKNUM, testCase);
    });
});

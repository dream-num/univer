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
    { label: 'More test', args: ['2024-11-25', '2024-11-25'], expected: 1 },
    { label: 'More test', args: ['2024-11-24', '2024-11-25'], expected: 1 },
    { label: 'More test', args: ['2024-11-25', '2024-11-26'], expected: 2 },
    { label: 'Value is all date string', args: ['2012-10-1', '2013-3-1'], expected: 110 },
    { label: 'Value is all date string', args: ['2012-10-1', '2013-3-1', 6, '2012-11-22'], expected: 108 },
    {
        label: 'Value is all date string',
        args: ['2012-10-1', '2013-3-1', '0011001', [[{ number: 41235, format: 'yyyy-mm-dd' }], [{ number: 41247, format: 'yyyy-m-d' }], [{ number: 41295, format: 'yyyy-m-d' }]]],
        expected: 85,
    },
    { label: 'Value is blank cell', args: [null, '2013-3-1'], expected: 29525 },
    { label: 'Value is blank cell', args: ['2012-10-1', null], expected: -29416 },
    { label: 'Value is blank cell', args: ['2012-10-1', '2013-3-1', null], expected: { error: ErrorType.NUM } },
    { label: 'Value is blank cell', args: ['2012-10-1', '2013-3-1', 5, null], expected: 108 },
    { label: 'Value is boolean', args: [true, '2013-3-1'], expected: { error: ErrorType.VALUE } },
    { label: 'Value is boolean', args: ['2012-10-1', false], expected: { error: ErrorType.VALUE } },
    { label: 'Value is boolean', args: ['2012-10-1', '2013-3-1', true], expected: 110 },
    { label: 'Value is boolean', args: ['2012-10-1', '2013-3-1', 1, true], expected: { error: ErrorType.VALUE } },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, '2013-3-1'], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: ['2012-10-1', { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    {
        label: 'Value is error',
        args: ['2012-10-1', '2013-3-1', { error: ErrorType.NAME }],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is error',
        args: ['2012-10-1', '2013-3-1', 1, { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    { label: 'Value is not date string', args: ['test', '2013-3-1'], expected: { error: ErrorType.VALUE } },
    { label: 'Value is not date string', args: ['2012-10-1', 'test'], expected: { error: ErrorType.VALUE } },
    {
        label: 'Value is not date string',
        args: ['2012-10-1', '2013-3-1', 'test'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is not date string',
        args: ['2012-10-1', '2013-3-1', '1110001', 'test'],
        expected: { error: ErrorType.VALUE },
    },
    { label: 'Value is number or date string', args: [45122, '2013-3-1'], expected: -2706 },
    {
        label: 'Weekend value is array',
        args: ['2012-10-1', '2013-3-1', [[true, null, null], ['abc', null, null], [6, null, null], [8, null, null]], [[{ number: 41235, format: 'yyyy-mm-dd' }], [{ number: 41247, format: 'yyyy-m-d' }], [{ number: 41295, format: 'yyyy-m-d' }]]],
        expected: [[107, { error: ErrorType.NUM }, { error: ErrorType.NUM }], [{ error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NUM }], [106, { error: ErrorType.NUM }, { error: ErrorType.NUM }], [{ error: ErrorType.NUM }, { error: ErrorType.NUM }, { error: ErrorType.NUM }]],
    },
    { label: 'checks the serial-zero boundary in both date systems', args: [0, 366, 1], expected: 261 },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [0, 366, 1],
        expected: 261,
        dateSystem: DateSystem.Date1904,
    },
    { label: 'preserves valid masks and numeric weekend codes', args: [45000, 45006, '0000011'], expected: 5 },
    { label: 'preserves valid masks and numeric weekend codes', args: [45000, 45006, 1], expected: 5 },
    { label: 'preserves valid masks and numeric weekend codes', args: [45000, 45006, 11], expected: 6 },
    { label: 'preserves valid masks and numeric weekend codes', args: [45000, 45006, '0000000'], expected: 7 },
    { label: 'preserves valid masks and numeric weekend codes', args: [45000, 45006, '1111111'], expected: 0 },
    {
        label: 'rejects invalid weekend mask "00000001"',
        args: [45000, 45006, '00000001'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'rejects invalid weekend mask "000001"',
        args: [45000, 45006, '000001'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'rejects invalid weekend mask "00000110"',
        args: [45000, 45006, '00000110'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'rejects invalid weekend mask "0000011\\n"',
        args: [45000, 45006, '0000011\n'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'rejects invalid weekend mask "0000011x"',
        args: [45000, 45006, '0000011x'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'rejects invalid weekend mask "00000|1"',
        args: [45000, 45006, '00000|1'],
        expected: { error: ErrorType.VALUE },
    },
    { label: 'rejects invalid weekend mask "1"', args: [45000, 45006, '1'], expected: { error: ErrorType.VALUE } },
    {
        label: 'rejects invalid weekend mask "11111111"',
        args: [45000, 45006, '11111111'],
        expected: { error: ErrorType.VALUE },
    },
    { label: 'uses the configured date system for serial zero', args: [0, 0], expected: 0 },
    {
        label: 'uses the configured date system for serial zero',
        args: [0, 0],
        expected: 1,
        dateSystem: DateSystem.Date1904,
    },
];

describe('NETWORKDAYS.INTL', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_DATE.NETWORKDAYS_INTL, testCase);
    });
});

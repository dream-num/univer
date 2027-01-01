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
import { afterEach, beforeEach, describe, it, vi } from 'vitest';
import type { IRegisteredFunctionCase } from '../../../__tests__/registered-function-case';
import { expectRegisteredFunctionResult } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { FUNCTION_NAMES_TEXT } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'Text is array, format text is array',
        args: [[[1, ' ', 1.23, true, false, null, 0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], [[1], ['YYYY-MM-DD'], [true], [false], [null], [0], [100], ['test'], [-3], [{ error: ErrorType.NAME }]]],
        expected: [['1', ' ', '1', 'TRUE', 'FALSE', '1', '1', '1', '1', 'test', '-1', { error: ErrorType.NAME }], ['1900-01-01', ' ', '1900-01-01', 'TRUE', 'FALSE', '1900-01-00', '1900-01-00', '1900-04-09', '1900-01-02', 'test', { error: ErrorType.VALUE }, { error: ErrorType.NAME }], [{ error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }], [{ error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }], ['', ' ', '', 'TRUE', 'FALSE', '', '', '', '', 'test', '-', { error: ErrorType.NAME }], ['1', ' ', '1', 'TRUE', 'FALSE', '0', '0', '100', '2', 'test', '-3', { error: ErrorType.NAME }], ['101', ' ', '101', 'TRUE', 'FALSE', '100', '100', '1100', '102', 'test', '-103', { error: ErrorType.NAME }], ['t19000t', ' ', 't190012t', 'TRUE', 'FALSE', 't19000t', 't19000t', 't19000t', 't190036t', 'test', { error: ErrorType.VALUE }, { error: ErrorType.NAME }], ['-3', ' ', '-3', 'TRUE', 'FALSE', '-3', '-3', '-3', '-3', 'test', '--3', { error: ErrorType.NAME }], [{ error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }]],
    },
    { label: 'Text is empty string', args: ['', '0;;;\\0'], expected: '0' },
    { label: 'Text is single cell, format text is single cell', args: [111, '$#,##0.00'], expected: '$111.00' },
    {
        label: 'Text is single cell, format text number string',
        args: ['12345', '0000年00月00日'],
        expected: '0001年23月45日',
    },
    { label: 'Text is string a', args: ['a', '0;;;\\0'], expected: '0' },
    { label: 'Text is string format dddd (align with current year)', args: ['06-Sep', 'dddd'], expected: 'Sunday' },
    {
        label: 'Text normalizes Excel Swedish weekday token to English weekday',
        args: [44926, 'ÅÅÅÅ-MM-DD'],
        expected: 'Saturday-12-31',
    },
    {
        label: 'formats date serials with the date system bound to the number',
        args: [{ number: 0, dateSystem: DateSystem.Date1904 }, 'yyyy-mm-dd'],
        expected: '1904-01-01',
    },
    {
        label: 'parses date text with the date system bound to the string',
        args: ['1904-1-1', 'yyyy-mm-dd'],
        expected: '1904-01-01',
    },
];

describe('TEXT', () => {
    // A date text without a year, such as 06-Sep, takes the current one.
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(Date.UTC(2026, 6, 1));
    });

    afterEach(() => vi.useRealTimers());

    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.TEXT, testCase);
    });
});

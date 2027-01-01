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
import { FUNCTION_NAMES_DATE } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'Date text blank', args: [null], expected: { error: ErrorType.VALUE } },
    { label: 'Date text boolean', args: [true], expected: { error: ErrorType.VALUE } },
    { label: 'Date text error', args: [{ error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Date text number', args: [43832], expected: { error: ErrorType.VALUE } },
    { label: 'Date text string', args: ['2020-01-02'], expected: 43832 },
    { label: 'Date text string', args: ['5-Jul'], expected: 46208 },
    { label: 'Date text string', args: ['2020-01-02 13:14:15'], expected: 43832 },
    { label: 'Date text string', args: ['10:11:12'], expected: 0 },
    {
        label: 'Serial number is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, '2024-8-8 12:47:55', '2024-8-8', 'test', -3, { error: ErrorType.NAME }]]],
        expected: [[{ error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }], [{ error: ErrorType.VALUE }, 45512, 45512, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
    { label: 'uses the configured Excel date system', args: ['1904-1-1'], expected: 1462 },
    { label: 'uses the configured Excel date system', args: ['1904-2-2'], expected: 1494 },
    {
        label: 'uses the configured Excel date system',
        args: ['1904-1-1'],
        expected: 0,
        dateSystem: DateSystem.Date1904,
    },
    {
        label: 'uses the configured Excel date system',
        args: ['1904-2-2'],
        expected: 32,
        dateSystem: DateSystem.Date1904,
    },
];

describe('DATEVALUE', () => {
    // A date text without a year, such as 5-Jul, takes the current one.
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(Date.UTC(2026, 6, 1));
    });

    afterEach(() => vi.useRealTimers());

    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_DATE.DATEVALUE, testCase);
    });
});

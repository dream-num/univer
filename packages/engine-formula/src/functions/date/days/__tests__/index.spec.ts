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
    { label: 'uses the configured date system for serial-zero inputs', args: [366, 0], expected: 366 },
    {
        label: 'uses the configured date system for serial-zero inputs',
        args: [366, 0],
        expected: 366,
        dateSystem: DateSystem.Date1904,
    },
    {
        label: 'value is array',
        args: [[[{ number: 40951, format: 'yyyy-m-d' }, 'test', true, false, { error: ErrorType.NAME }, null]], [[null], [{ number: 1, format: 'yyyy-m-d' }]]],
        expected: [[40951, { error: ErrorType.VALUE }, 1, 0, { error: ErrorType.NAME }, 0], [40950, { error: ErrorType.VALUE }, 0, -1, { error: ErrorType.NAME }, -1]],
    },
    { label: 'value is boolean', args: [43832.233, false], expected: 43832 },
    { label: 'value is date string', args: ['2021-12-31', '2021-01-01'], expected: 364 },
    { label: 'value is error', args: [{ error: ErrorType.NAME }, 1], expected: { error: ErrorType.NAME } },
    { label: 'value is normal string', args: ['2021-12-31', 'test'], expected: { error: ErrorType.VALUE } },
    { label: 'value is serial number', args: [43832.233, 1], expected: 43831 },
];

describe('DAYS', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_DATE.DAYS, testCase);
    });
});

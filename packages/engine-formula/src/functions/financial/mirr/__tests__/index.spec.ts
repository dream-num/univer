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

import { describe, it } from 'vitest';
import type { IRegisteredFunctionCase } from '../../../__tests__/registered-function-case';
import { expectRegisteredFunctionResult } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { FUNCTION_NAMES_FINANCIAL } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'ReinvestRate === -1',
        args: [[[-700000, 120000, 150000, 180000, 210000, 260000]], 0.1, -1],
        expected: { error: ErrorType.DIV_BY_ZERO },
    },
    {
        label: 'Value is array',
        args: [[[1.02, 'test', true, false, { error: ErrorType.NAME }, null], [-700000, 120000, 150000, 180000, 210000, 260000]], 0.1, 0.12],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is array',
        args: [[[-700000, 120000, 150000, 180000, 210000, 260000]], [[0.1, 0.12]], 0.12],
        expected: [[{ number: 0.09866910733715017, format: '0%' }, 0.09866910733715017]],
    },
    {
        label: 'Value is boolean',
        args: [[[-700000, 120000, 150000, 180000, 210000, 260000]], true, 0.12],
        expected: { number: 0.09866910733715017, format: '0%' },
    },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 0.1, 0.12], expected: { error: ErrorType.NAME } },
    {
        label: 'Value is error',
        args: [[[700000, 120000, 150000, 180000, 210000, 260000]], { error: ErrorType.NAME }, 0.12],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is error',
        args: [[[700000, 120000, 150000, 180000, 210000, 260000]], 0.1, { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is normal',
        args: [[[-700000, 120000, 150000, 180000, 210000, 260000]], 0.1, 0.12],
        expected: { number: 0.09866910733715017, format: '0%' },
    },
    {
        label: 'Value is normal string',
        args: [[[-700000, 120000, 150000, 180000, 210000, 260000]], 'test', 0.12],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal, but no positive and negative number',
        args: [[[700000, 120000, 150000, 180000, 210000, 260000]], 0.1, 0.12],
        expected: { error: ErrorType.DIV_BY_ZERO },
    },
    {
        label: 'Value is normal, but no positive and negative number',
        args: [null, 0.1, 0.12],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal, but no positive and negative number',
        args: [1, 0.1, 0.12],
        expected: { error: ErrorType.DIV_BY_ZERO },
    },
];

describe('MIRR', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.MIRR, testCase);
    });
});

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
        label: 'Value is array',
        args: [[[1.02, 'test', true, false, { error: ErrorType.NAME }]], [[0.09, 0.11, 0.1]]],
        expected: [[1.3575078000000005, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
    {
        label: 'Value is array',
        args: [1, [[1.02, 'test', true, false, { error: ErrorType.NAME }]]],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is array',
        args: [1, [[1.02, true, 'test', false, { error: ErrorType.NAME }]]],
        expected: { error: ErrorType.VALUE },
    },
    { label: 'Value is blank cell', args: [null, [[0.09, 0.11, 0.1]]], expected: 0 },
    { label: 'Value is boolean', args: [true, [[0.09, 0.11, 0.1]]], expected: { error: ErrorType.VALUE } },
    { label: 'Value is boolean', args: [1, true], expected: { error: ErrorType.VALUE } },
    {
        label: 'Value is error',
        args: [{ error: ErrorType.NAME }, [[0.09, 0.11, 0.1]]],
        expected: { error: ErrorType.NAME },
    },
    { label: 'Value is normal', args: [1, [[0.09, 0.11, 0.1]]], expected: 1.3308900000000004 },
    { label: 'Value is normal', args: [1, 1], expected: 2 },
    { label: 'Value is normal string', args: ['test', [[0.09, 0.11, 0.1]]], expected: { error: ErrorType.VALUE } },
    { label: 'Value is normal string', args: [1, 'test'], expected: { error: ErrorType.VALUE } },
];

describe('FVSCHEDULE', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.FVSCHEDULE, testCase);
    });
});

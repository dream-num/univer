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
import { FUNCTION_NAMES_INFORMATION } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'should convert value first if is it not a number value', args: ['123'], expected: false },
    { label: 'should convert value first if is it not a number value', args: ['122'], expected: true },
    { label: 'should throw error for array values', args: [[['1:C']]], expected: [[{ error: ErrorType.VALUE }]] },
    {
        label: 'should throw error when value is not convertable to number',
        args: ['not'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'should throw error when value is not convertable to number',
        args: [true],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'should throw error when value is not convertable to number',
        args: [false],
        expected: { error: ErrorType.VALUE },
    },
    { label: 'should work with different kind of number values', args: [-1], expected: false },
    { label: 'should work with different kind of number values', args: [2.5], expected: true },
    { label: 'should work with different kind of number values', args: [5], expected: false },
    { label: 'should work with different kind of number values', args: [0], expected: true },
];

describe('ISEVEN', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_INFORMATION.ISEVEN, testCase);
    });
});

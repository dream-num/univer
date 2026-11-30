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
import { FUNCTION_NAMES_LOGICAL } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'logical false', args: [false], expected: true },
    { label: 'logical is array with logical values', args: [[[true], [false]]], expected: [[false], [true]] },
    {
        label: 'logical is array with mixed values',
        args: [[[true], [1], ['a1']]],
        expected: [[false], [false], [{ error: ErrorType.VALUE }]],
    },
    {
        label: 'logical is array, no logical value',
        args: [[['a1'], ['a2']]],
        expected: [[{ error: ErrorType.VALUE }], [{ error: ErrorType.VALUE }]],
    },
    { label: 'logical null', args: [null], expected: true },
    { label: 'logical number 0', args: [0], expected: true },
    { label: 'logical number 1', args: [1], expected: false },
    { label: 'logical string', args: ['a1'], expected: { error: ErrorType.VALUE } },
    { label: 'logical true', args: [true], expected: false },
];

describe('NOT', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_LOGICAL.NOT, testCase);
    });
});

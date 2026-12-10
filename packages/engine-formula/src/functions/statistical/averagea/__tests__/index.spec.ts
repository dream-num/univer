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
import { FUNCTION_NAMES_STATISTICAL } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'Var1 array, ignore blank cells', args: [[[null, 1], [null, 2]]], expected: 1.5 },
    { label: 'Var1 array, string as 0', args: [[['Hello', 1], ['Univer', 2]]], expected: 0.75 },
    { label: 'Var1 is array includes blank cells and string', args: [[[null], [null], ['Hello']]], expected: 0 },
    {
        label: 'Var1 is array includes blank cells only',
        args: [[[null], [null]]],
        expected: { error: ErrorType.DIV_BY_ZERO },
    },
    { label: 'Var1 is array includes string only', args: [[['Hello'], ['Univer']]], expected: 0 },
    {
        label: 'Var1 is number, var2 is array includes error',
        args: [1, [[1, null], [0, { error: ErrorType.VALUE }]]],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Var1 is number, var2 is array not includes error',
        args: [2, [[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, null]]],
        expected: 11.507777777777779,
    },
    { label: 'Var1 is number, var2 is boolean', args: [2, true], expected: 1.5 },
    { label: 'Var1 is number, var2 is boolean', args: [2, false], expected: 1 },
    { label: 'Var1 is number, var2 is error', args: [1, { error: ErrorType.NA }], expected: { error: ErrorType.NA } },
    { label: 'Var1 is number, var2 is null', args: [1, null], expected: 1 },
    { label: 'Var1 is number, var2 is number', args: [1, 2], expected: 1.5 },
    { label: 'Var1 is number, var2 is string', args: [1, 'test'], expected: { error: ErrorType.VALUE } },
    { label: 'Var1 is number, var2 is string number', args: [1, '2'], expected: 1.5 },
];

describe('AVERAGEA', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.AVERAGEA, testCase);
    });
});

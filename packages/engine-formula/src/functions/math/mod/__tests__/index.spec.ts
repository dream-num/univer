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
import { FUNCTION_NAMES_MATH } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'Number is array, power is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.VALUE }]], [[1], [2], [3]]],
        expected: [[0, { error: ErrorType.VALUE }, 0.22999999999999998, 0, 0, 0], [0, 0, 0.33999999999999986, { error: ErrorType.VALUE }, 1, { error: ErrorType.VALUE }], [{ error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }]],
    },
    {
        label: 'Number is array, power is single cell',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.VALUE }]], 2],
        expected: [[1, { error: ErrorType.VALUE }, 1.23, 1, 0, 0], [0, 0, 0.33999999999999986, { error: ErrorType.VALUE }, 1, { error: ErrorType.VALUE }]],
    },
    {
        label: 'Number is single cell, power is array',
        args: [5, [[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.VALUE }]]],
        expected: [[0, { error: ErrorType.VALUE }, 0.08000000000000007, 0, { error: ErrorType.DIV_BY_ZERO }, { error: ErrorType.DIV_BY_ZERO }], [{ error: ErrorType.DIV_BY_ZERO }, 5, 0.3200000000000003, { error: ErrorType.VALUE }, -1, { error: ErrorType.VALUE }]],
    },
    { label: 'Number is single cell, power is single cell', args: [5, 2], expected: 1 },
    {
        label: 'Number is single cell, power is single cell, the number does not exceed the regulations',
        args: [1125899999999, 1],
        expected: 0,
    },
    {
        label: 'Number is single cell, power is single cell, the number exceeds the regulations',
        args: [1125900000000, 1],
        expected: { error: ErrorType.NUM },
    },
    { label: 'Number is single string number, power is single string number', args: ['5', '2'], expected: 1 },
];

describe('MOD', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_MATH.MOD, testCase);
    });
});

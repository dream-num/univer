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

import { describe, expect, it } from 'vitest';
import type { IRegisteredFunctionCase } from '../../../__tests__/registered-function-case';
import { evaluateRegisteredFormula } from '../../../__tests__/evaluate-registered-formula';
import { expectRegisteredFunctionResult } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { FUNCTION_NAMES_MATH } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'Number is 0', args: [0, 2], expected: 0 },
    { label: 'Number is 0', args: [0, 0], expected: { error: ErrorType.NUM } },
    { label: 'Number is 0', args: [0, -1], expected: { error: ErrorType.DIV_BY_ZERO } },
    {
        label: 'Number is array, power is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.VALUE }]], [[1], [2], [3]]],
        expected: [[1, { error: ErrorType.VALUE }, 1.23, 1, 0, 0], [0, 10000, 5.475599999999999, { error: ErrorType.VALUE }, 9, { error: ErrorType.VALUE }], [{ error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }]],
    },
    {
        label: 'Number is array, power is single cell',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.VALUE }]], 2],
        expected: [[1, { error: ErrorType.VALUE }, 1.5129, 1, 0, 0], [0, 10000, 5.475599999999999, { error: ErrorType.VALUE }, 9, { error: ErrorType.VALUE }]],
    },
    {
        label: 'Number is single cell, power is array',
        args: [2, [[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.VALUE }]]],
        expected: [[2, { error: ErrorType.VALUE }, 2.3456698984637576, 2, 1, 1], [1, 1.2676506002282294e+30, 5.06302637588112, { error: ErrorType.VALUE }, 0.125, { error: ErrorType.VALUE }]],
    },
    { label: 'Number is single cell, power is single cell', args: [5, 2], expected: 25 },
    { label: 'Number is single string number, power is single string number', args: ['5', '2'], expected: 25 },
];

describe('POWER', () => {
    it.each([
        ['=10^100', 1e100],
        ['=POWER(10,126)', 1.0000000000000001e126],
        ['=POWER(10,-45)', 1.0000000000000001e-45],
        ['=10^-307', 1.0000000000000001e-307],
        ['=10^-308', 0],
        ['=(-10)^100', 1.0000000000000002e100],
    ] as const)('returns the exact Excel cell value for %s', async (formula, expected) => {
        expect(await evaluateRegisteredFormula(formula)).toBe(expected);
    });

    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_MATH.POWER, testCase);
    });
});

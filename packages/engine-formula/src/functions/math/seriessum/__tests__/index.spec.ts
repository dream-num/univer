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
    {
        label: 'Result is NaN or Infinity',
        args: [9000, -0.5, 90000, [[0.785398163, 0.785398163], [9000, 1], [-0.5, -0.5], [0.041666667, 0.041666667], [-0.001388889, -0.001388889]]],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], 0, 2, [[1, -0.5, 0.041666667, -0.001388889]]],
        expected: [[0.540277778, { error: ErrorType.VALUE }, 0.33410995358418455, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NUM }], [{ error: ErrorType.NUM }, -1384727332.3, -0.7165564639599025, { error: ErrorType.VALUE }, -1.137500054, { error: ErrorType.NAME }]],
    },
    {
        label: 'Value is array',
        args: [0.785398163, 0, 2, [[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]]],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is array',
        args: [0.785398163, 0, 2, [[1, { error: ErrorType.NAME }, 1.23, true, false, null], [0, 100, 2.34, 'test', -3, ' ']]],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is array',
        args: [0.785398163, 0, 2, [[1, true, ' ', 1.23, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]]],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is blank cell',
        args: [0.785398163, [[null]], 2, [[1, -0.5, 0.041666667, -0.001388889]]],
        expected: 0.7071032152046538,
    },
    {
        label: 'Value is boolean',
        args: [true, 0, 2, [[1, -0.5, 0.041666667, -0.001388889]]],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is error',
        args: [{ error: ErrorType.NAME }, 0, 2, [[1, -0.5, 0.041666667, -0.001388889]]],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is error',
        args: [0.785398163, 0, 2, { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is normal number',
        args: [0.785398163, 0, 2, [[1, -0.5, 0.041666667, -0.001388889]]],
        expected: 0.7071032152046538,
    },
    { label: 'Value is normal number', args: [0.785398163, 0, 2, 1], expected: 1 },
    {
        label: 'Value is normal string',
        args: ['test', 0, 2, [[1, -0.5, 0.041666667, -0.001388889]]],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is null',
        args: [0.785398163, null, 2, [[1, -0.5, 0.041666667, -0.001388889]]],
        expected: 0.7071032152046538,
    },
    {
        label: 'Value is number negative',
        args: [0.785398163, -1, 2, [[1, -0.5, 0.041666667, -0.001388889]]],
        expected: 0.9003117762635432,
    },
    {
        label: 'Value is number string',
        args: [0.785398163, '1.5', 2, [[1, -0.5, 0.041666667, -0.001388889]]],
        expected: 0.49217282836063,
    },
];

describe('SERIESSUM', () => {
    it('uses the same decimal power as the caret operator', async () => {
        expect(await evaluateRegisteredFormula('=SIGN(SERIESSUM(10,100,1,1)-10^100)')).toBe(0);
    });

    it('applies decimal power underflow before multiplying by the coefficient', async () => {
        expect(await evaluateRegisteredFormula('=SERIESSUM(10,-308,1,1E50)')).toBe(0);
    });

    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_MATH.SERIESSUM, testCase);
    });
});

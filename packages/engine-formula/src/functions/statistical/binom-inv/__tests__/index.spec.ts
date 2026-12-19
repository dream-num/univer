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
import { expectRegisteredFunctionResult, getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { BaseValueObject } from '../../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_STATISTICAL } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'ProbabilityS value test', args: [6, -0.5, 0.75], expected: { error: ErrorType.NUM } },
    { label: 'ProbabilityS value test', args: [6, 1.5, 0.75], expected: { error: ErrorType.NUM } },
    { label: 'Trials value test', args: [-6, 0.5, 0.75], expected: { error: ErrorType.NUM } },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, null]], 0.5, 0.75],
        expected: [[1, { error: ErrorType.VALUE }, 1, 1, 0, 0], [0, 53, 1, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, 0]],
    },
    { label: 'Value is boolean', args: [true, 0.5, 0.75], expected: 1 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 0.5, 0.75], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [6, { error: ErrorType.NAME }, 0.75], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [6, 0.5, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [6, 0.5, 0.75], expected: 4 },
    { label: 'Value is normal string', args: ['test', 0.5, 0.75], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 0.5, 0.75], expected: 0 },
];

describe('BINOM.INV', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.BINOM_INV, testCase);
    });

    it('preserves binomial quantiles using finite coefficients', () => {
        const testFunction = getRegisteredFunction(FUNCTION_NAMES_STATISTICAL.BINOM_INV);
        const number = NumberValueObject.create;
        const trials = 1024;
        const midpoint = trials / 2;
        const result = testFunction.calculate(number(trials), number(0.5), number(0.5));
        if (!(result instanceof BaseValueObject)) {
            throw new TypeError('Expected a value from BINOM.INV');
        }
        expect(getObjectValue(result)).toBe(midpoint);
    });
});

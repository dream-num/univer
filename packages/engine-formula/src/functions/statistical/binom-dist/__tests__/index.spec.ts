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
import { BooleanValueObject, NumberValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_STATISTICAL } from '../../function-names';

function exactCombination(n: number, k: number): bigint {
    let result = 1n;
    const integerN = BigInt(n);
    for (let i = 1; i <= Math.min(k, n - k); i++) {
        result = result * (integerN - BigInt(i) + 1n) / BigInt(i);
    }
    return result;
}

function expectRelative(result: unknown, expected: number) {
    if (!(result instanceof BaseValueObject)) {
        throw new TypeError('Expected a registered formula value');
    }
    const actual = getObjectValue(result);
    expect(typeof actual).toBe('number');
    expect(Number.isFinite(actual)).toBe(true);
    expect(Math.abs((actual as number) / expected - 1)).toBeLessThan(1e-14);
}

const cases: IRegisteredFunctionCase[] = [
    { label: 'Cumulative value test', args: [6, 10, 0.5, false], expected: 0.20507812500017614 },
    { label: 'Cumulative value test', args: [0, 0, 0, false], expected: 1 },
    { label: 'Cumulative value test', args: [1, 1, 0, false], expected: 0 },
    { label: 'NumberS and trials value test', args: [-6, 10, 0.5, true], expected: { error: ErrorType.NUM } },
    { label: 'NumberS and trials value test', args: [11, 10, 0.5, true], expected: { error: ErrorType.NUM } },
    { label: 'ProbabilityS value test', args: [6, 10, -0.5, true], expected: { error: ErrorType.NUM } },
    { label: 'ProbabilityS value test', args: [6, 10, 1.5, true], expected: { error: ErrorType.NUM } },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, null]], 10, 0.5, true],
        expected: [[0.010742187500000002, { error: ErrorType.VALUE }, 0.010742187500000002, 0.010742187500000002, 0.0009765625, 0.0009765625], [0.0009765625, { error: ErrorType.NUM }, 0.05468750000000002, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, 0.0009765625]],
    },
    { label: 'Value is boolean', args: [true, 10, 0.5, true], expected: 0.010742187500000002 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 10, 0.5, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [6, { error: ErrorType.NAME }, 0.5, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [6, 10, { error: ErrorType.NAME }, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [6, 10, 0.5, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [6, 10, 0.5, true], expected: 0.8281249999999999 },
    { label: 'Value is normal string', args: ['test', 10, 0.5, true], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 10, 0.5, true], expected: 0.0009765625 },
];

describe('BINOM.DIST', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.BINOM_DIST, testCase);
    });

    it('preserves binomial probabilities using finite coefficients', () => {
        const testFunction = getRegisteredFunction(FUNCTION_NAMES_STATISTICAL.BINOM_DIST);
        const number = NumberValueObject.create;
        const trials = 1024;
        const midpoint = trials / 2;
        const pmf = Number(exactCombination(trials, midpoint)) * 2 ** -trials;
        expectRelative(testFunction.calculate(number(midpoint), number(trials), number(0.5), BooleanValueObject.create(false)), pmf);
        // Symmetry of a fair even binomial: P(X <= n/2) = (1 + P(X = n/2)) / 2.
        expectRelative(testFunction.calculate(number(midpoint), number(trials), number(0.5), BooleanValueObject.create(true)), (1 + pmf) / 2);
    });
});

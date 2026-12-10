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
    { label: 'ProbabilityS value test', args: [60, -0.75, 45, 50], expected: { error: ErrorType.NUM } },
    { label: 'ProbabilityS value test', args: [60, 1.75, 45, 50], expected: { error: ErrorType.NUM } },
    {
        label: 'Trials and numberS and numberS2 value test',
        args: [-60, 0.75, 45, 50],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Trials and numberS and numberS2 value test',
        args: [60, 0.75, -45, 50],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Trials and numberS and numberS2 value test',
        args: [60, 0.75, 45, -50],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Trials and numberS and numberS2 value test',
        args: [60, 0.75, 45, 65],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Trials and numberS and numberS2 value test',
        args: [60, 0.75, 65, 50],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Trials and numberS and numberS2 value test',
        args: [60, 0.75, 50, 45],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Value is array',
        args: [60, 0.75, [[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, null]], 50],
        expected: [[0.9548325185059099, { error: ErrorType.VALUE }, 0.9548325185059099, 0.9548325185059099, 0.9548325185059099, 0.9548325185059099], [0.9548325185059099, { error: ErrorType.NUM }, 0.9548325185059099, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, 0.9548325185059099]],
    },
    { label: 'Value is boolean', args: [60, 0.75, true, 50], expected: 0.9548325185059099 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 0.75, 45, 50], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [60, { error: ErrorType.NAME }, 45, 50], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [60, 0.75, { error: ErrorType.NAME }, 50], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [60, 0.75, 45, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [60, 0.75, 45, 50], expected: 0.5236297934702774 },
    { label: 'Value is normal', args: [60, 0.75, 45], expected: 0.11822800461096698 },
    { label: 'Value is normal string', args: ['test', 0.75, 45, 50], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [60, 0.75, null, 50], expected: 0.9548325185059099 },
    { label: 'Value is null', args: [60, 0.75, 50, null], expected: { error: ErrorType.NUM } },
];

describe('BINOM.DIST.RANGE', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.BINOM_DIST_RANGE, testCase);
    });

    it('preserves binomial ranges using finite coefficients', () => {
        const testFunction = getRegisteredFunction(FUNCTION_NAMES_STATISTICAL.BINOM_DIST_RANGE);
        const number = NumberValueObject.create;
        const trials = 1024;
        const midpoint = trials / 2;
        const pmf = Number(exactCombination(trials, midpoint)) * 2 ** -trials;
        expectRelative(testFunction.calculate(number(trials), number(0.5), number(midpoint), number(midpoint)), pmf);
    });
});

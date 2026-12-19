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

import { beforeEach, describe, expect, it } from 'vitest';
import type { IRegisteredFunctionCase } from '../../../__tests__/registered-function-case';
import type { Median } from '../index';
import { expectRegisteredFunctionResult, getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { getMedianResult } from '../../../../basics/statistical';
import { ArrayValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_STATISTICAL } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'More test',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]]],
        expected: { error: ErrorType.NAME },
    },
    { label: 'More test', args: [1, 2, '3'], expected: 2 },
    { label: 'More test', args: [1, 2, 'test'], expected: { error: ErrorType.VALUE } },
    { label: 'Text in a range is ignored', args: [[[1, '12', 3, 5]]], expected: 3 },
    { label: 'Value is normal', args: [[[1, 2, 3], [4, 5, 6], [7, 8, 9]]], expected: 5 },
    {
        label: 'Value is not has number',
        args: [[[true, false, null, 'test', null, null]]],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Value is single cell = null/boolean/string/error/negtive number',
        args: [3, null, true, 'test'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is single cell = null/boolean/string/error/negtive number',
        args: [3, null, true, { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is single cell = null/boolean/string/error/negtive number',
        args: [3, null, true, -3],
        expected: 0.5,
    },
    { label: 'Value is single cell = null/boolean/string/error/negtive number', args: [false], expected: 0 },
];

describe('MEDIAN', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.MEDIAN, testCase);
    });
});

describe('Finite median midpoints', () => {
    let median: Median;

    beforeEach(() => {
        median = getRegisteredFunction<Median>(FUNCTION_NAMES_STATISTICAL.MEDIAN);
    });

    it('keeps finite medians when the two middle values overflow their sum', () => {
        const fixtures: [number[], number][] = [
            [[Number.MAX_VALUE, Number.MAX_VALUE], Number.MAX_VALUE],
            [[-Number.MAX_VALUE, -Number.MAX_VALUE], -Number.MAX_VALUE],
            [[2 ** 1023, 1.5 * 2 ** 1023], 1.25 * 2 ** 1023],
            [[-(2 ** 1023), -1.5 * 2 ** 1023], -1.25 * 2 ** 1023],
            [[0, Number.MAX_VALUE, Number.MAX_VALUE, Number.MAX_VALUE], Number.MAX_VALUE],
        ];
        for (const [values, expected] of fixtures) {
            expect(getObjectValue(median.calculate(...values.map((value) => NumberValueObject.create(value))))).toBe(expected);
            expect(getObjectValue(median.calculate(ArrayValueObject.createByArray([values])))).toBe(expected);
        }
    });

    it('retains the value-object zero cutoff for subnormal midpoints', () => {
        const fixtures = [
            [Number.MIN_VALUE, Number.MIN_VALUE],
            [-Number.MIN_VALUE, -Number.MIN_VALUE],
            [Number.MIN_VALUE, 2 * Number.MIN_VALUE],
        ];
        for (const values of fixtures) {
            expect(getObjectValue(getMedianResult([...values]))).toBe(0);
            expect(getObjectValue(median.calculate(ArrayValueObject.createByArray([values])))).toBe(0);
        }
    });

    it('retains cancellation and ordinary medians', () => {
        const fixtures: [number[], number][] = [
            [[-Number.MAX_VALUE, Number.MAX_VALUE], 0],
            [[1, 2, 9, 10], 5.5],
            [[3, Number.MAX_VALUE, 1], 3],
            [[Number.MAX_VALUE], Number.MAX_VALUE],
        ];
        for (const [values, expected] of fixtures) {
            expect(getObjectValue(median.calculate(ArrayValueObject.createByArray([values])))).toBe(expected);
        }
    });

    it('retains non-finite helper results and formula error propagation', () => {
        for (const [values, expected] of [
            [[Infinity, Infinity], Infinity],
            [[-Infinity, -Infinity], -Infinity],
            [[-Infinity, Infinity], NaN],
            [[NaN, 1], NaN],
        ] as const) {
            expect(getObjectValue(getMedianResult([...values]))).toBe(expected);
        }
        expect(getObjectValue(median.calculate(NumberValueObject.create(Number.MAX_VALUE), ErrorValueObject.create(ErrorType.REF)))).toBe(ErrorType.REF);
        expect(getObjectValue(median.calculate(ArrayValueObject.createByArray([[null, true, 'text']])))).toBe(ErrorType.NUM);
    });
});

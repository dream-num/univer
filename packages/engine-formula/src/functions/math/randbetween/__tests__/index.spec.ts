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

import { CellValueType } from '@univerjs/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Randbetween } from '../index';
import { evaluateRegisteredFormula } from '../../../__tests__/evaluate-registered-formula';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import {
    BooleanValueObject,
    NullValueObject,
    NumberValueObject,
    StringValueObject,
} from '../../../../engine/value-object/primitive-object';
import { FUNCTION_NAMES_MATH } from '../../function-names';

describe('Test randbetween function', () => {
    let testFunction: Randbetween;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_MATH.RANDBETWEEN);
    });

    describe('Randbetween', () => {
        beforeEach(() => {
            const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
            return () => random.mockRestore();
        });

        it('Value is normal', () => {
            const bottom = NumberValueObject.create(1);
            const top = NumberValueObject.create(100);
            const result = testFunction.calculate(bottom, top);
            expect(result.getValue()).toBe(51);
        });

        it('bottom > top', () => {
            const bottom = NumberValueObject.create(3);
            const top = NumberValueObject.create(1);
            const result = testFunction.calculate(bottom, top);
            expect(result.getValue()).toBe(ErrorType.NUM);
        });

        it('Value is normal string', () => {
            const bottom = StringValueObject.create('test');
            const top = NumberValueObject.create(3);
            const result = testFunction.calculate(bottom, top);
            expect(result.getValue()).toBe(ErrorType.VALUE);
        });

        it('accepts grouped, currency and percentage bounds', () => {
            const grouped = StringValueObject.create('1,000');
            const currency = StringValueObject.create('$1,000');
            const percent = StringValueObject.create('50%');

            expect(testFunction.calculate(grouped, currency).getValue()).toBe(1000);
            expect(testFunction.calculate(percent, NumberValueObject.create(1)).getValue()).toBe(1);
        });

        it('reads formatted text from a single-cell array', () => {
            const bottom = ArrayValueObject.create('{"1,000"}');
            const top = StringValueObject.create('$1,000');

            expect(testFunction.calculate(bottom, top).getValue()).toBe(1000);
        });

        it.each(['0x10', '0b11', 'Infinity', '', ' '])('rejects %j in either bound', (text) => {
            const invalid = StringValueObject.create(text);

            expect(testFunction.calculate(invalid, NumberValueObject.create(100)).getValue()).toBe(ErrorType.VALUE);
            expect(testFunction.calculate(NumberValueObject.create(1), invalid).getValue()).toBe(ErrorType.VALUE);
        });

        it.each([
            ['a division error', ErrorValueObject.create(ErrorType.DIV_BY_ZERO), ErrorType.DIV_BY_ZERO],
            ['an omitted bound', NullValueObject.create(true), ErrorType.NA],
        ] as const)('prioritizes the upper bound when invalid text is paired with %s', (_, other, expected) => {
            const invalid = StringValueObject.create('bad');

            expect(testFunction.calculate(invalid, other).getValue()).toBe(expected);
            expect(testFunction.calculate(other, invalid).getValue()).toBe(ErrorType.VALUE);
        });

        it('Value is boolean', () => {
            const bottom = BooleanValueObject.create(true);
            const top = NumberValueObject.create(3);
            const result = testFunction.calculate(bottom, top);
            expect(result.getValue()).toBe(ErrorType.VALUE);
        });

        it('Value is blank cell', () => {
            const bottom = NullValueObject.create();
            const top = NumberValueObject.create(3);
            const result = testFunction.calculate(bottom, top);
            expect(result.getValue()).toBe(2);
        });

        it('Value is array and rowCount or columnCount > 1', () => {
            const bottom = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, 2, 3],
                ]),
                rowCount: 1,
                columnCount: 2,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const top = NumberValueObject.create(3);
            const result = testFunction.calculate(bottom, top);
            expect(result.getValue()).toBe(ErrorType.VALUE);
        });
    });
});

describe('RANDBETWEEN worksheet formulas', () => {
    it.each([
        ['=RANDBETWEEN(B1,0)', 0],
        ['=RANDBETWEEN(B2,0)', ErrorType.VALUE],
        ['=RANDBETWEEN(B3,B4)', 1000],
    ] as const)('resolves referenced bounds in %s', async (formula, expected) => {
        const result = await evaluateRegisteredFormula(formula, {
            1: { 1: { f: '=""', v: '', t: CellValueType.STRING } },
            2: { 1: { v: '1,000', t: CellValueType.STRING } },
            3: { 1: { f: '="$1,000"', v: '$1,000', t: CellValueType.STRING } },
        });
        expect(result).toBe(expected);
    });

    it.each([
        ['=RANDBETWEEN("10%","90%")', 1],
        ['=RANDBETWEEN("90%","10%")', ErrorType.NUM],
    ] as const)('compares fractional bounds before rounding in %s', async (formula, expected) => {
        expect(await evaluateRegisteredFormula(formula)).toBe(expected);
    });

    it.each([
        ['=RANDBETWEEN(1/0,NA())', ErrorType.NA],
        ['=RANDBETWEEN(NA(),1/0)', ErrorType.DIV_BY_ZERO],
    ] as const)('propagates the upper formula error in %s', async (formula, expected) => {
        expect(await evaluateRegisteredFormula(formula)).toBe(expected);
    });
});

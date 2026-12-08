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
import type { Divided } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_META } from '../../function-names';

describe('Test divided function', () => {
    let testFunction: Divided;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_META.DIVIDED);
    });

    describe('Scalar division', () => {
        it('divides numeric, numeric-text, boolean, and blank operands', () => {
            expect(testFunction.calculate(NumberValueObject.create(10), NumberValueObject.create(2)).getValue()).toBe(5);
            expect(testFunction.calculate(StringValueObject.create('10'), NumberValueObject.create(2)).getValue()).toBe(5);
            expect(testFunction.calculate(BooleanValueObject.create(true), NumberValueObject.create(2)).getValue()).toBe(0.5);
            expect(testFunction.calculate(NullValueObject.create(), NumberValueObject.create(2)).getValue()).toBe(0);
        });

        it('coerces the dividend before checking division by zero', () => {
            expect(testFunction.calculate(StringValueObject.create('abc'), NumberValueObject.create(0)).getValue()).toBe(ErrorType.VALUE);
            expect(testFunction.calculate(StringValueObject.create(''), NumberValueObject.create(0)).getValue()).toBe(ErrorType.VALUE);
            expect(testFunction.calculate(StringValueObject.create('   '), NumberValueObject.create(0)).getValue()).toBe(ErrorType.VALUE);
            expect(testFunction.calculate(StringValueObject.create('abc'), BooleanValueObject.create(false)).getValue()).toBe(ErrorType.VALUE);
            expect(testFunction.calculate(StringValueObject.create('abc'), NullValueObject.create()).getValue()).toBe(ErrorType.VALUE);
        });

        it('returns #DIV/0! when the dividend coerces to a number and the divisor coerces to zero', () => {
            expect(testFunction.calculate(NumberValueObject.create(0), NumberValueObject.create(0)).getValue()).toBe(ErrorType.DIV_BY_ZERO);
            expect(testFunction.calculate(NumberValueObject.create(1), NumberValueObject.create(0)).getValue()).toBe(ErrorType.DIV_BY_ZERO);
            expect(testFunction.calculate(BooleanValueObject.create(true), NumberValueObject.create(0)).getValue()).toBe(ErrorType.DIV_BY_ZERO);
            expect(testFunction.calculate(BooleanValueObject.create(false), NumberValueObject.create(0)).getValue()).toBe(ErrorType.DIV_BY_ZERO);
            expect(testFunction.calculate(StringValueObject.create('10'), NumberValueObject.create(0)).getValue()).toBe(ErrorType.DIV_BY_ZERO);
            expect(testFunction.calculate(NullValueObject.create(), NumberValueObject.create(0)).getValue()).toBe(ErrorType.DIV_BY_ZERO);
            expect(testFunction.calculate(NumberValueObject.create(1), BooleanValueObject.create(false)).getValue()).toBe(ErrorType.DIV_BY_ZERO);
            expect(testFunction.calculate(NumberValueObject.create(1), NullValueObject.create()).getValue()).toBe(ErrorType.DIV_BY_ZERO);
            expect(testFunction.calculate(NumberValueObject.create(1), StringValueObject.create('0')).getValue()).toBe(ErrorType.DIV_BY_ZERO);
        });

        it('returns #VALUE! when the divisor cannot be coerced to a number', () => {
            expect(testFunction.calculate(NumberValueObject.create(1), StringValueObject.create('abc')).getValue()).toBe(ErrorType.VALUE);
            expect(testFunction.calculate(NumberValueObject.create(1), StringValueObject.create('')).getValue()).toBe(ErrorType.VALUE);
        });
    });

    describe('Error propagation', () => {
        it('preserves left-to-right error precedence', () => {
            expect(testFunction.calculate(ErrorValueObject.create(ErrorType.DIV_BY_ZERO), StringValueObject.create('abc')).getValue()).toBe(ErrorType.DIV_BY_ZERO);
            expect(testFunction.calculate(ErrorValueObject.create(ErrorType.NA), NumberValueObject.create(0)).getValue()).toBe(ErrorType.NA);
            expect(testFunction.calculate(ErrorValueObject.create(ErrorType.NAME), ErrorValueObject.create(ErrorType.DIV_BY_ZERO)).getValue()).toBe(ErrorType.NAME);
            expect(testFunction.calculate(NumberValueObject.create(1), ErrorValueObject.create(ErrorType.NAME)).getValue()).toBe(ErrorType.NAME);
        });
    });

    describe('Array division', () => {
        it('evaluates each element of an array dividend when dividing by zero', () => {
            const arrayValue = ArrayValueObject.create({
                calculateValueList: transformToValueObject([['abc', 10]]),
                rowCount: 1,
                columnCount: 2,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });

            const result = testFunction.calculate(arrayValue, NumberValueObject.create(0));
            expect(result.isArray()).toBe(true);
            expect(getObjectValue(result)).toStrictEqual([[ErrorType.VALUE, ErrorType.DIV_BY_ZERO]]);
        });

        it('preserves mixed types and errors in an array dividend divided by zero', () => {
            const arrayValue = ArrayValueObject.create({
                calculateValueList: transformToValueObject([['abc', 10, true, '', null, ErrorType.NAME]]),
                rowCount: 1,
                columnCount: 6,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });

            const result = testFunction.calculate(arrayValue, NumberValueObject.create(0));
            expect(result.isArray()).toBe(true);
            expect(getObjectValue(result)).toStrictEqual([
                [ErrorType.VALUE, ErrorType.DIV_BY_ZERO, ErrorType.DIV_BY_ZERO, ErrorType.VALUE, ErrorType.DIV_BY_ZERO, ErrorType.NAME],
            ]);
        });

        it('handles scalar dividend divided by an array containing zero and text', () => {
            const arrayDivisor = ArrayValueObject.create({
                calculateValueList: transformToValueObject([[0, 2, 'abc']]),
                rowCount: 1,
                columnCount: 3,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });

            const result = testFunction.calculate(NumberValueObject.create(10), arrayDivisor);
            expect(result.isArray()).toBe(true);
            expect(getObjectValue(result)).toStrictEqual([[ErrorType.DIV_BY_ZERO, 5, ErrorType.VALUE]]);
        });

        it('handles array dividend divided by array of zeros', () => {
            const arrayDividend = ArrayValueObject.create({
                calculateValueList: transformToValueObject([['abc', 10]]),
                rowCount: 1,
                columnCount: 2,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const arrayDivisor = ArrayValueObject.create({
                calculateValueList: transformToValueObject([[0, 0]]),
                rowCount: 1,
                columnCount: 2,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });

            const result = testFunction.calculate(arrayDividend, arrayDivisor);
            expect(result.isArray()).toBe(true);
            expect(getObjectValue(result)).toStrictEqual([[ErrorType.VALUE, ErrorType.DIV_BY_ZERO]]);
        });
    });
});

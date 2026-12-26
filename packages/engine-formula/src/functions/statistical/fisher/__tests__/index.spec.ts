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
import type { Fisher } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_STATISTICAL } from '../../function-names';

describe('Test fisher function', () => {
    let testFunction: Fisher;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_STATISTICAL.FISHER);
    });

    describe('Fisher', () => {
        it.each([1e-20, -1e-20])('rounds %s to zero as in Excel', (value) => {
            const result = testFunction.calculate(NumberValueObject.create(value));
            expect(getObjectValue(result)).toBe(0);
        });

        it('preserves the Excel IF comparison at 1E-12', () => {
            const result = testFunction.calculate(NumberValueObject.create(1e-12));
            expect(Number(result.getValue()) > 1.00005e-12).toBe(true);
            expect(Number(result.getValue())).toBeGreaterThan(0);
        });

        it('preserves the comparison for numeric strings in arrays', () => {
            const input = ArrayValueObject.create({
                calculateValueList: transformToValueObject([['1e-12', '-1e-20']]),
                rowCount: 1,
                columnCount: 2,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const values = getObjectValue(testFunction.calculate(input)) as number[][];
            expect(values[0][0] > 1.00005e-12).toBe(true);
            expect(values[0][1]).toBe(0);
        });

        it('Value is normal', () => {
            const x = NumberValueObject.create(0.75);
            const result = testFunction.calculate(x);
            expect(getObjectValue(result, true)).toBe(0.972955074528);
        });

        it('Value is number string', () => {
            const x = StringValueObject.create('0.5');
            const result = testFunction.calculate(x);
            expect(getObjectValue(result, true)).toBe(0.549306144334);
        });

        it('Value is normal string', () => {
            const x = StringValueObject.create('test');
            const result = testFunction.calculate(x);
            expect(getObjectValue(result)).toBe(ErrorType.VALUE);
        });

        it('Value is boolean', () => {
            const x = BooleanValueObject.create(true);
            const result = testFunction.calculate(x);
            expect(getObjectValue(result)).toBe(ErrorType.NUM);
        });

        it('Value is null', () => {
            const x = NullValueObject.create();
            const result = testFunction.calculate(x);
            expect(getObjectValue(result)).toBe(0);
        });

        it('Value is error', () => {
            const x = ErrorValueObject.create(ErrorType.NAME);
            const result = testFunction.calculate(x);
            expect(getObjectValue(result)).toBe(ErrorType.NAME);
        });

        it('Value is array', () => {
            const x = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', 1.23, true, false, null],
                    [0, '100', '2.34', 'test', -3, null],
                ]),
                rowCount: 2,
                columnCount: 6,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = testFunction.calculate(x);
            expect(getObjectValue(result)).toStrictEqual([
                [ErrorType.NUM, ErrorType.VALUE, ErrorType.NUM, ErrorType.NUM, 0, 0],
                [0, ErrorType.NUM, ErrorType.NUM, ErrorType.VALUE, ErrorType.NUM, 0],
            ]);
        });
    });
});

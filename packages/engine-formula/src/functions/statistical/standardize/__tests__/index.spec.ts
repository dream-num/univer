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
import type { Standardize } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_STATISTICAL } from '../../function-names';

describe('Test standardize function', () => {
    let testFunction: Standardize;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_STATISTICAL.STANDARDIZE);
    });

    describe('Standardize', () => {
        it('Value is normal', () => {
            const x = NumberValueObject.create(42);
            const mean = NumberValueObject.create(40);
            const standardDev = NumberValueObject.create(1.5);
            const result = testFunction.calculate(x, mean, standardDev);
            expect(getObjectValue(result, true)).toBe(1.33333333333);
        });

        it('StandardDev value test', () => {
            const x = NumberValueObject.create(42);
            const mean = NumberValueObject.create(40);
            const standardDev = NumberValueObject.create(0);
            const result = testFunction.calculate(x, mean, standardDev);
            expect(getObjectValue(result)).toBe(ErrorType.NUM);
        });

        it('Value is normal string', () => {
            const x = StringValueObject.create('test');
            const mean = NumberValueObject.create(40);
            const standardDev = NumberValueObject.create(1.5);
            const result = testFunction.calculate(x, mean, standardDev);
            expect(getObjectValue(result)).toBe(ErrorType.VALUE);
        });

        it('Value is boolean', () => {
            const x = BooleanValueObject.create(true);
            const mean = NumberValueObject.create(40);
            const standardDev = NumberValueObject.create(1.5);
            const result = testFunction.calculate(x, mean, standardDev);
            expect(getObjectValue(result)).toBe(-26);
        });

        it('Value is null', () => {
            const x = NullValueObject.create();
            const mean = NumberValueObject.create(40);
            const standardDev = NumberValueObject.create(1.5);
            const result = testFunction.calculate(x, mean, standardDev);
            expect(getObjectValue(result, true)).toBe(-26.6666666667);
        });

        it('Value is error', () => {
            const x = ErrorValueObject.create(ErrorType.NAME);
            const mean = NumberValueObject.create(40);
            const standardDev = NumberValueObject.create(1.5);
            const result = testFunction.calculate(x, mean, standardDev);
            expect(getObjectValue(result)).toBe(ErrorType.NAME);

            const x2 = NumberValueObject.create(42);
            const mean2 = ErrorValueObject.create(ErrorType.NAME);
            const result2 = testFunction.calculate(x2, mean2, standardDev);
            expect(getObjectValue(result2)).toBe(ErrorType.NAME);

            const standardDev2 = ErrorValueObject.create(ErrorType.NAME);
            const result3 = testFunction.calculate(x2, mean, standardDev2);
            expect(getObjectValue(result3)).toBe(ErrorType.NAME);
        });

        it('Value is array', () => {
            const x = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', 1.23, true, false, null],
                    [0, '100', '2.34', 'test', -3, ErrorType.NAME],
                ]),
                rowCount: 2,
                columnCount: 6,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const mean = NumberValueObject.create(40);
            const standardDev = NumberValueObject.create(1.5);
            const result = testFunction.calculate(x, mean, standardDev);
            expect(getObjectValue(result, true)).toStrictEqual([
                [-26, ErrorType.VALUE, -25.8466666667, -26, -26.6666666667, -26.6666666667],
                [-26.6666666667, 40, -25.1066666667, ErrorType.VALUE, -28.6666666667, ErrorType.NAME],
            ]);
        });
    });
});

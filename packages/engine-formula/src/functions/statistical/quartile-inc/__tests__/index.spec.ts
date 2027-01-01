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
import type { QuartileInc } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_STATISTICAL } from '../../function-names';

describe('Test quartileInc function', () => {
    let testFunction: QuartileInc;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_STATISTICAL.QUARTILE_INC);
    });

    describe('QuartileInc', () => {
        it('Value is normal', () => {
            const array = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
                ]),
                rowCount: 1,
                columnCount: 10,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const quart = NumberValueObject.create(1);
            const result = testFunction.calculate(array, quart);
            expect(getObjectValue(result)).toStrictEqual(3.25);
        });

        it('Array value test', () => {
            const array = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, null, true, false, 'test', 6, 7, 8, 9, ErrorType.NAME],
                ]),
                rowCount: 1,
                columnCount: 10,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const quart = NumberValueObject.create(1);
            const result = testFunction.calculate(array, quart);
            expect(getObjectValue(result)).toStrictEqual(ErrorType.NAME);

            const array2 = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [null, true, false, 'test'],
                ]),
                rowCount: 1,
                columnCount: 4,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result2 = testFunction.calculate(array2, quart);
            expect(getObjectValue(result2)).toStrictEqual(ErrorType.NUM);
        });

        it('Quart value test', () => {
            const array = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
                ]),
                rowCount: 1,
                columnCount: 10,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const quart = NumberValueObject.create(0.1);
            const result = testFunction.calculate(array, quart);
            expect(getObjectValue(result)).toStrictEqual(1);

            const quart2 = NumberValueObject.create(4.1);
            const result2 = testFunction.calculate(array, quart2);
            expect(getObjectValue(result2)).toStrictEqual(10);

            const quart3 = BooleanValueObject.create(true);
            const result3 = testFunction.calculate(array, quart3);
            expect(getObjectValue(result3)).toStrictEqual(3.25);

            const quart4 = NullValueObject.create();
            const result4 = testFunction.calculate(array, quart4);
            expect(getObjectValue(result4)).toStrictEqual(1);

            const quart5 = StringValueObject.create('test');
            const result5 = testFunction.calculate(array, quart5);
            expect(getObjectValue(result5)).toStrictEqual(ErrorType.VALUE);

            const quart6 = ErrorValueObject.create(ErrorType.NAME);
            const result6 = testFunction.calculate(array, quart6);
            expect(getObjectValue(result6)).toStrictEqual(ErrorType.NAME);

            const quart7 = ArrayValueObject.create('{0.09,-5,3}');
            const result7 = testFunction.calculate(array, quart7);
            expect(getObjectValue(result7)).toStrictEqual([
                [1, ErrorType.NUM, 7.75],
            ]);

            const quart8 = ArrayValueObject.create('{2}');
            const result8 = testFunction.calculate(array, quart8);
            expect(getObjectValue(result8)).toStrictEqual(5.5);
        });
    });
});

describe('Order statistics with array-valued queries', () => {
    it('QUARTILE_INC preserves mixed query results and recalculates each input independently', () => {
        const queries = [-1, ErrorType.NA, 2, 0, 4, 5, 'bad'] as const;
        const expected = [ErrorType.NUM, ErrorType.NA, 2, -4, 9, ErrorType.NUM, ErrorType.VALUE] as const;
        const testFunction = new QuartileInc(FUNCTION_NAMES_STATISTICAL.QUARTILE_INC);
        const source = [[9, null, 'ignored', -4], [2, true, 8, 2]];
        const queryArray = ArrayValueObject.createByArray([[...queries]]);

        for (const offset of [0, 100]) {
            const values = source.map((row) => row.map((value) => typeof value === 'number' ? value + offset : value));
            const array = ArrayValueObject.createByArray(values);
            const original = getObjectValue(array);
            const result = testFunction.calculate(array, queryArray);

            expect(getObjectValue(result)).toStrictEqual([expected.map((value) => typeof value === 'number' ? value + offset : value)]);
            expect(getObjectValue(array)).toStrictEqual(original);
            expect(getObjectValue(queryArray)).toStrictEqual([[...queries]]);
        }
    });
});

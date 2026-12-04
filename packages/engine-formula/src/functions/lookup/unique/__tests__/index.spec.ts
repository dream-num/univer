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
import type { Unique } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_LOOKUP } from '../../function-names';

describe('Test unique function', () => {
    let testFunction: Unique;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_LOOKUP.UNIQUE);
    });

    describe('Unique', () => {
        it('deduplicates text case-insensitively and preserves the first spelling and order', () => {
            const array = ArrayValueObject.createByArray([
                ['Apfel'],
                ['apfel'],
                ['Birne'],
                ['Kiwi'],
                ['Apfel'],
            ]);

            expect(getObjectValue(testFunction.calculate(array))).toStrictEqual([
                ['Apfel'],
                ['Birne'],
                ['Kiwi'],
            ]);
        });

        it.each([false, true])('compares every cell in a row or column case-insensitively (byCol=%s)', (byCol) => {
            const values = [
                ['Apfel', 'Rot'],
                ['apfel', 'rot'],
                ['APFEL', 'Grün'],
                ['Birne', 'ROT'],
            ];
            const expected = byCol
                ? [['Apfel', 'APFEL', 'Birne'], ['Rot', 'Grün', 'ROT']]
                : [['Apfel', 'Rot'], ['APFEL', 'Grün'], ['Birne', 'ROT']];
            const array = ArrayValueObject.createByArray(values);

            const result = testFunction.calculate(byCol ? array.transpose() : array, BooleanValueObject.create(byCol));

            expect(getObjectValue(result)).toStrictEqual(expected);
        });

        it.each([false, true])('excludes all case variants when exactlyOnce is true (byCol=%s)', (byCol) => {
            const array = ArrayValueObject.createByArray([
                ['Apfel'],
                ['apfel'],
                ['Birne'],
                ['Kiwi'],
                ['Apfel'],
            ]);

            const result = testFunction.calculate(
                byCol ? array.transpose() : array,
                BooleanValueObject.create(byCol),
                BooleanValueObject.create(true)
            );

            expect(getObjectValue(result)).toStrictEqual(byCol ? [['Birne', 'Kiwi']] : [['Birne'], ['Kiwi']]);
        });

        it('returns CALC when every value has a case-insensitive duplicate and exactlyOnce is true', () => {
            const array = ArrayValueObject.createByArray([['Apfel'], ['apfel']]);

            const result = testFunction.calculate(array, BooleanValueObject.create(false), BooleanValueObject.create(true));

            expect(getObjectValue(result)).toBe(ErrorType.CALC);
        });

        it('treats wildcard characters as literal text when deduplicating', () => {
            const array = ArrayValueObject.createByArray([
                ['A*'],
                ['a*'],
                ['Apfel'],
                ['A?'],
                ['a?'],
                ['Ab'],
            ]);

            expect(getObjectValue(testFunction.calculate(array))).toStrictEqual([
                ['A*'],
                ['Apfel'],
                ['A?'],
                ['Ab'],
            ]);
        });

        it('uses shared text normalization while retaining accent distinctions', () => {
            const array = ArrayValueObject.createByArray([
                ['Straße'],
                ['STRASSE'],
                ['É'],
                ['e\u0301'],
                ['e'],
            ]);

            expect(getObjectValue(testFunction.calculate(array))).toStrictEqual([
                ['Straße'],
                ['É'],
                ['e'],
            ]);
        });

        it('Value is normal', async () => {
            const array = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [2, 2],
                    [2, 2],
                ]),
                rowCount: 2,
                columnCount: 2,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const resultObject = testFunction.calculate(array);
            expect(getObjectValue(resultObject)).toStrictEqual([
                [2, 2],
            ]);
        });

        it('ByCol value test', async () => {
            const array = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [2, 2],
                    [2, 2],
                ]),
                rowCount: 2,
                columnCount: 2,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const byCol = BooleanValueObject.create(true);
            const resultObject = testFunction.calculate(array, byCol);
            expect(getObjectValue(resultObject)).toStrictEqual([
                [2],
                [2],
            ]);

            const byCol2 = NullValueObject.create();
            const resultObject2 = testFunction.calculate(array, byCol2);
            expect(getObjectValue(resultObject2)).toStrictEqual([
                [2, 2],
            ]);

            const byCol3 = StringValueObject.create('test');
            const resultObject3 = testFunction.calculate(array, byCol3);
            expect(getObjectValue(resultObject3)).toStrictEqual(ErrorType.VALUE);

            const byCol4 = ErrorValueObject.create(ErrorType.NAME);
            const resultObject4 = testFunction.calculate(array, byCol4);
            expect(getObjectValue(resultObject4)).toStrictEqual(ErrorType.NAME);
        });

        it('ExactlyOnce value test', async () => {
            const array = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [2, 2],
                    [2, 2],
                ]),
                rowCount: 2,
                columnCount: 2,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const byCol = BooleanValueObject.create(false);
            const exactlyOnce = BooleanValueObject.create(true);
            const resultObject = testFunction.calculate(array, byCol, exactlyOnce);
            expect(getObjectValue(resultObject)).toStrictEqual(ErrorType.CALC);

            const exactlyOnce2 = NullValueObject.create();
            const resultObject2 = testFunction.calculate(array, byCol, exactlyOnce2);
            expect(getObjectValue(resultObject2)).toStrictEqual([
                [2, 2],
            ]);

            const exactlyOnce3 = StringValueObject.create('test');
            const resultObject3 = testFunction.calculate(array, byCol, exactlyOnce3);
            expect(getObjectValue(resultObject3)).toStrictEqual(ErrorType.VALUE);

            const exactlyOnce4 = ErrorValueObject.create(ErrorType.NAME);
            const resultObject4 = testFunction.calculate(array, byCol, exactlyOnce4);
            expect(getObjectValue(resultObject4)).toStrictEqual(ErrorType.NAME);
        });

        it('ByCol and exactlyOnce Value is array', async () => {
            const array = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [2, 2],
                    [2, 2],
                ]),
                rowCount: 2,
                columnCount: 2,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const byCol = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    ['test', 1],
                    [null, false],
                ]),
                rowCount: 2,
                columnCount: 2,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const exactlyOnce = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [true, 0, null],
                    [1, 'test', null],
                    [null, null, null],
                ]),
                rowCount: 3,
                columnCount: 3,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const resultObject = testFunction.calculate(array, byCol, exactlyOnce);
            expect(getObjectValue(resultObject)).toStrictEqual([
                [ErrorType.VALUE, 2, ErrorType.NA],
                [ErrorType.CALC, ErrorType.VALUE, ErrorType.NA],
                [ErrorType.NA, ErrorType.NA, ErrorType.NA],
            ]);
        });
    });
});

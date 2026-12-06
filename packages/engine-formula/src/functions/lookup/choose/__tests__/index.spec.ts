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
import type { Choose } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_LOOKUP } from '../../function-names';

describe('Test choose function', () => {
    let testFunction: Choose;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_LOOKUP.CHOOSE);
    });

    describe('Choose', () => {
        it('keeps a one-element array selector as an array result', () => {
            const result = testFunction.calculate(
                ArrayValueObject.create('{2}'),
                NumberValueObject.create(11),
                NumberValueObject.create(22)
            );
            expect(result.isArray()).toBe(true);
            expect(getObjectValue(result)).toEqual([[22]]);
        });
        it('Index num and value', async () => {
            const indexNum = NumberValueObject.create(2);
            const value1 = NumberValueObject.create(11);
            const value2 = NumberValueObject.create(22);

            const resultObject = testFunction.calculate(indexNum, value1, value2);
            expect(getObjectValue(resultObject)).toStrictEqual(22);
        });

        it('Index num error', async () => {
            const indexNum = ErrorValueObject.create(ErrorType.NAME);
            const value1 = NumberValueObject.create(11);

            const resultObject = testFunction.calculate(indexNum, value1);
            expect(getObjectValue(resultObject)).toStrictEqual(ErrorType.NAME);
        });

        it('Index num and value, exceeding quantity', async () => {
            const indexNum = NumberValueObject.create(3);
            const value1 = NumberValueObject.create(11);
            const value2 = NumberValueObject.create(22);

            const resultObject = testFunction.calculate(indexNum, value1, value2);
            expect(getObjectValue(resultObject)).toStrictEqual(ErrorType.VALUE);
        });

        it('Index num array', async () => {
            const indexNum = ArrayValueObject.create(/*ts*/ `{
                1,2,3
            }`);
            const value1 = NumberValueObject.create(11);
            const value2 = StringValueObject.create('second');

            const resultObject = testFunction.calculate(indexNum, value1, value2);
            expect(getObjectValue(resultObject)).toStrictEqual([[11, 'second', ErrorType.VALUE]]);
        });

        it('combines two vertical dynamic arrays into columns', () => {
            const indexNum = ArrayValueObject.create('{1,2}');
            const values = ArrayValueObject.create('{"Red";"Green";"Blue";"Purple";"White"}');
            const counts = ArrayValueObject.create('{4;3;2;2;1}');

            const resultObject = testFunction.calculate(indexNum, values, counts);

            expect(getObjectValue(resultObject)).toStrictEqual([
                ['Red', 4],
                ['Green', 3],
                ['Blue', 2],
                ['Purple', 2],
                ['White', 1],
            ]);
        });

        it('Index num number, value1 array', async () => {
            const indexNum = NumberValueObject.create(1.9);

            const value1 = ArrayValueObject.create(/*ts*/ `{
                2;
                3;
                4
            }`);
            const resultObject = testFunction.calculate(indexNum, value1);
            expect(getObjectValue(resultObject)).toStrictEqual([[2], [3], [4]]);
        });

        it('Index num number negative', async () => {
            const indexNum = NumberValueObject.create(-2);

            const value1 = ArrayValueObject.create(/*ts*/ `{
                2;
                3;
                4
            }`);
            const resultObject = testFunction.calculate(indexNum, value1);
            expect(getObjectValue(resultObject)).toStrictEqual(ErrorType.VALUE);
        });

        it('Index num number, value1 array with blank cell', async () => {
            const indexNum = NumberValueObject.create(1);

            const value1 = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [null],
                ]),
                rowCount: 1,
                columnCount: 1,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const resultObject = testFunction.calculate(indexNum, value1);
            expect(getObjectValue(resultObject)).toStrictEqual([[0]]);
        });

        it('All params with array', async () => {
            const indexNum = ArrayValueObject.create(/*ts*/ `{
                1;
                2;
                3
            }`);

            const value1 = ArrayValueObject.create(/*ts*/ `{
                11,22,33,44
            }`);

            const value2 = ArrayValueObject.create(/*ts*/ `{
                44,77;
                55,88;
                66,99
            }`);
            const value3 = NumberValueObject.create(3);

            const resultObject = testFunction.calculate(indexNum, value1, value2, value3);
            expect(getObjectValue(resultObject)).toStrictEqual([[11, 22, 33, 44], [55, 88, ErrorType.NA, ErrorType.NA], [3, 3, 3, 3]]);
        });
    });
});

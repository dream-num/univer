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
import type { Filter } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_LOOKUP } from '../../function-names';

describe('Test filter function', () => {
    let testFunction: Filter;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_LOOKUP.FILTER);
    });

    describe('Filter', () => {
        it('Value is normal', async () => {
            const array = ArrayValueObject.create('{1,2,3;2,3,4}');
            const include = ArrayValueObject.create('{true;false}');
            const resultObject = testFunction.calculate(array, include);
            expect(getObjectValue(resultObject)).toStrictEqual([
                [1, 2, 3],
            ]);
        });

        it('Include value is not normal', async () => {
            const array = ArrayValueObject.create('{1,2,3;2,3,4}');
            const include = ArrayValueObject.create('{1,2;2,3}');
            const resultObject = testFunction.calculate(array, include);
            expect(getObjectValue(resultObject)).toStrictEqual(ErrorType.VALUE);

            const include2 = ArrayValueObject.create('{true;"test"}');
            const resultObject2 = testFunction.calculate(array, include2);
            expect(getObjectValue(resultObject2)).toStrictEqual(ErrorType.VALUE);

            const include3 = ArrayValueObject.create('{true;true;true}');
            const resultObject3 = testFunction.calculate(array, include3);
            expect(getObjectValue(resultObject3)).toStrictEqual(ErrorType.VALUE);
        });

        it('Value is error', async () => {
            const array = ErrorValueObject.create(ErrorType.NAME);
            const include = NumberValueObject.create(11);
            const resultObject = testFunction.calculate(array, include);
            expect(getObjectValue(resultObject)).toStrictEqual(ErrorType.NAME);

            const array2 = ArrayValueObject.create('{1,2,3;2,3,4}');
            const include2 = ErrorValueObject.create(ErrorType.NULL);
            const resultObject2 = testFunction.calculate(array2, include2);
            expect(getObjectValue(resultObject2)).toStrictEqual(ErrorType.NULL);
        });

        it('IfEmpty value test', async () => {
            const array = ArrayValueObject.create('{1,2,3;2,3,4}');
            const include = ArrayValueObject.create('{false;false}');
            const resultObject = testFunction.calculate(array, include);
            expect(getObjectValue(resultObject)).toStrictEqual(ErrorType.CALC);

            const ifEmpty2 = ArrayValueObject.create('{"empty1";"empty2";"empty3"}');
            const resultObject2 = testFunction.calculate(array, include, ifEmpty2);
            expect(getObjectValue(resultObject2)).toStrictEqual([
                ['empty1'],
                ['empty2'],
                ['empty3'],
            ]);
        });

        it('filters columns when include is a single row', async () => {
            const array = ArrayValueObject.create('{1,2,3;4,5,6}');
            const include = ArrayValueObject.create('{true,false,1}');

            const resultObject = testFunction.calculate(array, include);

            expect(getObjectValue(resultObject)).toStrictEqual([
                [1, 3],
                [4, 6],
            ]);
        });

        it('handles scalar masks and distinguishes omitted and empty-string fallbacks', () => {
            const value = NumberValueObject.create(42);
            expect(getObjectValue(testFunction.calculate(value, StringValueObject.create('true')))).toEqual([[42]]);
            expect(getObjectValue(testFunction.calculate(value, StringValueObject.create('1')))).toBe(ErrorType.VALUE);
            expect(getObjectValue(testFunction.calculate(value, NumberValueObject.create(0), NullValueObject.create()))).toBe(ErrorType.CALC);
            expect(getObjectValue(testFunction.calculate(value, NumberValueObject.create(0), StringValueObject.create('')))).toBe('');
        });

        it('returns include conversion errors before building a filtered result', async () => {
            const array = ArrayValueObject.create('{1,2,3;4,5,6}');
            const includeWithError = ArrayValueObject.create({
                calculateValueList: transformToValueObject([[1], [ErrorType.NA]]),
                rowCount: 2,
                columnCount: 1,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });

            expect(getObjectValue(testFunction.calculate(array, ArrayValueObject.create('{"test",1,1}')))).toBe(ErrorType.VALUE);
            expect(getObjectValue(testFunction.calculate(array, includeWithError))).toBe(ErrorType.NA);
        });
    });
});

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
import type { Iferror } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValue, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { FUNCTION_NAMES_LOGICAL } from '../../function-names';

describe('Test iferror function', () => {
    let testFunction: Iferror;

    beforeEach(() => {
        testFunction = getRegisteredFunction<Iferror>(FUNCTION_NAMES_LOGICAL.IFERROR);
    });

    it('coerces blank references to 0 (Excel) without changing the input array', () => {
        const value = ArrayValueObject.create({ calculateValueList: transformToValueObject([[null], [''], [false], [0]]), rowCount: 4, columnCount: 1, unitId: '', sheetId: '', row: 0, column: 0 });
        const result = testFunction.calculate(value, NumberValueObject.create(99)) as ArrayValueObject;
        expect(transformToValue(result.getArrayValue())).toEqual([[0], [''], [false], [0]]);
        expect(value.getFirstCell().isNull()).toBe(true);
        expect(testFunction.calculate(NullValueObject.create(), NumberValueObject.create(99)).getValue()).toBe(0);
    });

    it('uses the fallback for missing array positions', () => {
        const result = testFunction.calculate(ArrayValueObject.create('{1;2}'), ArrayValueObject.create('{99;99;99}')) as ArrayValueObject;
        expect(transformToValue(result.getArrayValue())).toEqual([[1], [2], [99]]);
    });

    describe('Iferror', () => {
        it('Value is normal', () => {
            const value = NumberValueObject.create(1);
            const valueIfError = StringValueObject.create('error');
            const result = testFunction.calculate(value, valueIfError);
            expect(result.getValue()).toBe(1);
        });

        it('Value is error', () => {
            const value = ErrorValueObject.create(ErrorType.NA);
            const valueIfError = StringValueObject.create('error');
            const result = testFunction.calculate(value, valueIfError);
            expect(result.getValue()).toBe('error');
        });

        it('Value is array', () => {
            const value = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1],
                    ['#N/A'],
                    ['#DIV/0!'],
                    [1],
                ]),
                rowCount: 4,
                columnCount: 1,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const valueIfError = StringValueObject.create('error');
            const result = testFunction.calculate(value, valueIfError);
            expect(transformToValue(result.getArrayValue())).toStrictEqual([
                [1],
                ['error'],
                ['error'],
                [1],
            ]);
        });

        it('Value is array and valueIfError is array', () => {
            const value = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1],
                    ['#N/A'],
                    ['#N/A'],
                ]),
                rowCount: 3,
                columnCount: 1,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const valueIfError = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    ['a1', 'a2', 'a3'],
                ]),
                rowCount: 1,
                columnCount: 3,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = testFunction.calculate(value, valueIfError);
            expect(transformToValue(result.getArrayValue())).toStrictEqual([[1, 1, 1], ['a1', 'a2', 'a3'], ['a1', 'a2', 'a3']]);
        });

        it('Blank cells returned as values become 0 (Excel), real errors are replaced', () => {
            const value = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1],
                    [null],
                    ['#N/A'],
                ]),
                rowCount: 3,
                columnCount: 1,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = testFunction.calculate(value, StringValueObject.create(''));
            expect(transformToValue(result.getArrayValue())).toStrictEqual([[1], [0], ['']]);
            // must be a real number so aggregates such as STDEV/AVERAGE count it, not a blank
            const blank = (result as ArrayValueObject).get(1, 0)!;
            expect(blank.isNull()).toBe(false);
            expect(blank.isNumber()).toBe(true);
        });

        it('Single blank cell becomes 0', () => {
            const result = testFunction.calculate(NullValueObject.create(), StringValueObject.create(''));
            expect(result.isNull()).toBe(false);
            expect(result.getValue()).toBe(0);
        });
    });
});

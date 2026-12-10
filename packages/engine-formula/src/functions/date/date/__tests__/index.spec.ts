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

import { DateSystem } from '@univerjs/core';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DateFunction } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { NumberValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_DATE } from '../../function-names';

describe('Test date function', () => {
    let testFunction: DateFunction;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_DATE.DATE);
    });

    describe('Date', () => {
        it('All value is normal', () => {
            const year = NumberValueObject.create(2024);
            const month = NumberValueObject.create(1);
            const day = NumberValueObject.create(1);
            const result = testFunction.calculate(year, month, day);
            expect(getObjectValue(result)).toBe(45292);
        });

        it('Edge case, 1900.1.1', () => {
            const year = NumberValueObject.create(1900);
            const month = NumberValueObject.create(1);
            const day = NumberValueObject.create(1);
            const result = testFunction.calculate(year, month, day);
            expect(getObjectValue(result)).toBe(1);
        });

        it('Edge case, 1900.1.0', () => {
            const year = NumberValueObject.create(1900);
            const month = NumberValueObject.create(1);
            const day = NumberValueObject.create(0);
            const result = testFunction.calculate(year, month, day);
            expect(getObjectValue(result)).toBe(0);
        });

        it('preserves Excel 1900 leap-year compatibility dates', () => {
            const month = NumberValueObject.create(2);

            expect(getObjectValue(testFunction.calculate(NumberValueObject.create(1900), month, NumberValueObject.create(29)))).toBe(60);
            expect(getObjectValue(testFunction.calculate(NumberValueObject.create(1900), month, NumberValueObject.create(30)))).toBe(61);
        });

        it('uses the configured Excel date system', () => {
            const month = NumberValueObject.create(1);
            const day = NumberValueObject.create(1);

            testFunction.setDateSystem(DateSystem.Date1900);
            expect(getObjectValue(testFunction.calculate(NumberValueObject.create(1904), month, day))).toBe(1462);
            expect(getObjectValue(testFunction.calculate(NumberValueObject.create(2000), month, day))).toBe(36526);

            testFunction.setDateSystem(DateSystem.Date1904);
            expect(getObjectValue(testFunction.calculate(NumberValueObject.create(1904), month, day))).toBe(0);
            expect(getObjectValue(testFunction.calculate(NumberValueObject.create(2000), month, day))).toBe(35064);

            testFunction.setDateSystem(DateSystem.Date1900);
        });

        it('Edge case, 1900.1.-1', () => {
            const year = NumberValueObject.create(1900);
            const month = NumberValueObject.create(1);
            const day = NumberValueObject.create(-1);
            const result = testFunction.calculate(year, month, day);
            expect(getObjectValue(result)).toBe(ErrorType.NUM);
        });

        it('Year is single cell, month is one column, day is one row', () => {
            const year = NumberValueObject.create(2024);
            const month = ArrayValueObject.create({
                calculateValueList: transformToValueObject([[1], [2]]),
                rowCount: 2,
                columnCount: 1,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const day = ArrayValueObject.create({
                calculateValueList: transformToValueObject([[3, 4, 5]]),
                rowCount: 1,
                columnCount: 3,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = testFunction.calculate(year, month, day);
            expect(getObjectValue(result)).toStrictEqual([
                [45294, 45295, 45296],
                [45325, 45326, 45327],
            ]);
        });

        it('Year is array with multiple format values', () => {
            const year = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', 1.23, true, false, null, 18],
                    [0, '100', '2.34', 'test', -3, 1900, 108],
                ]),
                rowCount: 2,
                columnCount: 7,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const month = NumberValueObject.create(1);
            const day = NumberValueObject.create(1);
            const result = testFunction.calculate(year, month, day);
            expect(getObjectValue(result)).toStrictEqual([
                [367, ErrorType.VALUE, 367, 367, 1, 1, 6576],
                [1, 36526, 732, ErrorType.VALUE, ErrorType.NUM, 1, 39448],
            ]);
        });

        it('Month is array with multiple format values', () => {
            const year = NumberValueObject.create(2024);
            const month = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', 1.23, true, false, null],
                    [0, '100', '2.34', 'test', -3, 14],
                ]),
                rowCount: 2,
                columnCount: 6,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const day = NumberValueObject.create(1);
            const result = testFunction.calculate(year, month, day);
            expect(getObjectValue(result)).toStrictEqual([
                [45292, ErrorType.VALUE, 45292, 45292, 45261, 45261],
                [45261, 48305, 45323, ErrorType.VALUE, 45170, 45689],
            ]);
        });

        it('Day is array with multiple format values', () => {
            const year = NumberValueObject.create(2024);
            const month = NumberValueObject.create(1);
            const day = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', 1.23, true, false, null],
                    [0, '100', '2.34', 'test', -3, 32],
                ]),
                rowCount: 2,
                columnCount: 6,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = testFunction.calculate(year, month, day);
            expect(getObjectValue(result)).toStrictEqual([
                [45292, ErrorType.VALUE, 45292, 45292, 45291, 45291],
                [45291, 45391, 45293, ErrorType.VALUE, 45288, 45323],
            ]);
        });
    });
});

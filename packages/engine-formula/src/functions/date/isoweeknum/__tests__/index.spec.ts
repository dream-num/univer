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
import type { Isoweeknum } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValue, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { FUNCTION_NAMES_DATE } from '../../function-names';

describe('Test isoweeknum function', () => {
    let testFunction: Isoweeknum;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_DATE.ISOWEEKNUM);
    });

    describe('Isoweeknum', () => {
        it('date value is normal', () => {
            const date = NumberValueObject.create(43832);
            const result = testFunction.calculate(date);
            expect(result.getValue()).toStrictEqual(1);

            const date2 = StringValueObject.create('2008-11-26');
            const result2 = testFunction.calculate(date2);
            expect(result2.getValue()).toStrictEqual(48);
        });

        it('date value', () => {
            const date = StringValueObject.create('2011-1-1');
            const result = testFunction.calculate(date);
            expect(result.getValue()).toStrictEqual(52);
        });

        it('follows ISO 8601 at year boundaries', () => {
            // The last days of December that belong to week 1 of the next year.
            expect(testFunction.calculate(StringValueObject.create('2024-12-30')).getValue()).toBe(1);
            expect(testFunction.calculate(StringValueObject.create('2025-12-29')).getValue()).toBe(1);
            // Week 1 starts in the last days of the previous year when 1 January is Friday or Saturday.
            expect(testFunction.calculate(StringValueObject.create('2021-1-4')).getValue()).toBe(1);
            expect(testFunction.calculate(StringValueObject.create('2015-12-31')).getValue()).toBe(53);
            // 1 January 2016 was a Friday, so week 1 started on 4 January and the rest of the year follows it.
            expect(testFunction.calculate(StringValueObject.create('2016-1-4')).getValue()).toBe(1);
            expect(testFunction.calculate(StringValueObject.create('2016-1-11')).getValue()).toBe(2);
            expect(testFunction.calculate(StringValueObject.create('2021-2-1')).getValue()).toBe(5);
        });

        it('follows ISO 8601 at year boundaries in the 1904 date system', () => {
            testFunction.setDateSystem(DateSystem.Date1904);

            expect(testFunction.calculate(StringValueObject.create('2024-12-30')).getValue()).toBe(1);
            expect(testFunction.calculate(StringValueObject.create('2021-1-4')).getValue()).toBe(1);

            testFunction.setDateSystem(DateSystem.Date1900);
        });

        it('ignores the time fraction of a date serial', () => {
            expect(testFunction.calculate(NumberValueObject.create(43471.5)).getValue()).toBe(1);
            expect(testFunction.calculate(StringValueObject.create('2019-01-06 12:00')).getValue()).toBe(1);
            expect(testFunction.calculate(StringValueObject.create('2024-12-30 23:30')).getValue()).toBe(1);
        });

        it('uses the 1904 epoch when serial is zero', () => {
            testFunction.setDateSystem(DateSystem.Date1900);
            expect(testFunction.calculate(NumberValueObject.create(0)).getValue()).toBe(52);
            testFunction.setDateSystem(DateSystem.Date1904);
            expect(testFunction.calculate(NumberValueObject.create(0)).getValue()).toBe(53);
            testFunction.setDateSystem(DateSystem.Date1900);
        });

        it('date is error', () => {
            const date = ErrorValueObject.create(ErrorType.NAME);
            const result = testFunction.calculate(date);
            expect(result.getValue()).toStrictEqual(ErrorType.NAME);
        });

        it('date is boolean', () => {
            const date = BooleanValueObject.create(true);
            const result = testFunction.calculate(date);
            expect(result.getValue()).toStrictEqual(52);
        });

        it('Value is blank cell', () => {
            const date = NullValueObject.create();
            const result = testFunction.calculate(date);
            expect(result.getValue()).toStrictEqual(52);
        });

        it('Value is array', () => {
            const date = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    ['2011-1-1', true, false, null, ErrorType.NAME, 26, '1900-2-21'],
                ]),
                rowCount: 1,
                columnCount: 7,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = testFunction.calculate(date);
            expect(transformToValue(result.getArrayValue())).toStrictEqual([
                [52, 52, 52, 52, ErrorType.NAME, 4, 8],
            ]);
        });
        it('checks the serial-zero boundary in both date systems', () => {
            const date = NumberValueObject.create(0);

            testFunction.setDateSystem(DateSystem.Date1900);
            expect(testFunction.calculate(date).getValue()).toBe(52);

            testFunction.setDateSystem(DateSystem.Date1904);
            expect(testFunction.calculate(date).getValue()).toBe(53);

            testFunction.setDateSystem(DateSystem.Date1900);
        });

        it('uses the Excel weekday for serial 60 in the 1900 date system', () => {
            testFunction.setDateSystem(DateSystem.Date1900);

            expect(testFunction.calculate(NumberValueObject.create(60)).getValue()).toBe(9);
        });
    });
});

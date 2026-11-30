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
import type { ExcelCouppcd } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { FUNCTION_NAMES_FINANCIAL } from '../../function-names';

describe('Test couppcd function', () => {
    let testFunction: ExcelCouppcd;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_FINANCIAL.COUPPCD);
    });

    describe('Couppcd', () => {
        it('Value is normal', () => {
            const settlement = StringValueObject.create('2011-1-25');
            const maturity = StringValueObject.create('2011-11-15');
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, frequency, basis);
            expect(result.getValue()).toStrictEqual(40497);
        });

        it('uses the configured Excel date system', () => {
            testFunction.setDateSystem(DateSystem.Date1900);
            const date1900Result = testFunction.calculate(
                StringValueObject.create('2011-1-25'),
                StringValueObject.create('2011-11-15'),
                NumberValueObject.create(2),
                NumberValueObject.create(1)
            );
            expect(date1900Result.getValue()).toStrictEqual(40497);

            testFunction.setDateSystem(DateSystem.Date1904);
            const result = testFunction.calculate(
                StringValueObject.create('2011-1-25'),
                StringValueObject.create('2011-11-15'),
                NumberValueObject.create(2),
                NumberValueObject.create(1)
            );
            expect(result.getValue()).toStrictEqual(37573);
            testFunction.setDateSystem(DateSystem.Date1900);
        });

        it('matches Excel serial-zero boundary behavior', () => {
            const args = [NumberValueObject.create(0), NumberValueObject.create(365), NumberValueObject.create(2), NumberValueObject.create(1)] as const;
            testFunction.setDateSystem(DateSystem.Date1900);
            expect(testFunction.calculate(...args).getValue()).toStrictEqual(0);
            testFunction.setDateSystem(DateSystem.Date1904);
            expect(testFunction.calculate(...args).getValue()).toStrictEqual(-1);
            testFunction.setDateSystem(DateSystem.Date1900);
        });

        it('keeps DATE values on the normal 1904 serial path', () => {
            testFunction.setDateSystem(DateSystem.Date1904);
            const result = testFunction.calculate(
                NumberValueObject.create(39106),
                NumberValueObject.create(39400),
                NumberValueObject.create(2),
                NumberValueObject.create(1)
            );
            expect(result.getValue()).toStrictEqual(39035);
            testFunction.setDateSystem(DateSystem.Date1900);
        });

        it('Value is normal, settlement and maturity test', () => {
            const settlement = StringValueObject.create('2012-1-25');
            const maturity = StringValueObject.create('2011-11-15');
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, frequency, basis);
            expect(result.getValue()).toStrictEqual(ErrorType.NUM);

            const settlement2 = NumberValueObject.create(1);
            const maturity2 = StringValueObject.create('2011-11-15');
            const result2 = testFunction.calculate(settlement2, maturity2, frequency, basis);
            expect(result2.getValue()).toStrictEqual(0);
        });

        it('Frequency value test', () => {
            const settlement = StringValueObject.create('2011-1-25');
            const maturity = StringValueObject.create('2011-11-15');
            const frequency = NumberValueObject.create(3);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, frequency, basis);
            expect(result.getValue()).toStrictEqual(ErrorType.NUM);

            const frequency2 = NumberValueObject.create(1);
            const result2 = testFunction.calculate(settlement, maturity, frequency2, basis);
            expect(result2.getValue()).toStrictEqual(40497);

            const frequency3 = NumberValueObject.create(4);
            const result3 = testFunction.calculate(settlement, maturity, frequency3, basis);
            expect(result3.getValue()).toStrictEqual(40497);
        });

        it('Basis value test', () => {
            const settlement = StringValueObject.create('2011-1-25');
            const maturity = StringValueObject.create('2011-11-15');
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(5);
            const result = testFunction.calculate(settlement, maturity, frequency, basis);
            expect(result.getValue()).toStrictEqual(ErrorType.NUM);

            const basis2 = NumberValueObject.create(0);
            const result2 = testFunction.calculate(settlement, maturity, frequency, basis2);
            expect(result2.getValue()).toStrictEqual(40497);

            const basis3 = NumberValueObject.create(2);
            const result3 = testFunction.calculate(settlement, maturity, frequency, basis3);
            expect(result3.getValue()).toStrictEqual(40497);

            const basis4 = NumberValueObject.create(3);
            const result4 = testFunction.calculate(settlement, maturity, frequency, basis4);
            expect(result4.getValue()).toStrictEqual(40497);

            const basis5 = NumberValueObject.create(4);
            const result5 = testFunction.calculate(settlement, maturity, frequency, basis5);
            expect(result5.getValue()).toStrictEqual(40497);
        });

        it('Value is error', () => {
            const settlement = ErrorValueObject.create(ErrorType.NAME);
            const maturity = StringValueObject.create('2011-11-15');
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, frequency, basis);
            expect(result.getValue()).toStrictEqual(ErrorType.NAME);
        });

        it('Value is boolean', () => {
            const settlement = StringValueObject.create('2011-1-25');
            const maturity = StringValueObject.create('2011-11-15');
            const frequency = BooleanValueObject.create(true);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, frequency, basis);
            expect(result.getValue()).toStrictEqual(ErrorType.VALUE);
        });

        it('Value is normal string', () => {
            const settlement = StringValueObject.create('test');
            const maturity = StringValueObject.create('2011-11-15');
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, frequency, basis);
            expect(result.getValue()).toStrictEqual(ErrorType.VALUE);

            const settlement2 = StringValueObject.create('2011-1-25');
            const maturity2 = StringValueObject.create('test');
            const result2 = testFunction.calculate(settlement2, maturity2, frequency, basis);
            expect(result2.getValue()).toStrictEqual(ErrorType.VALUE);

            const frequency2 = StringValueObject.create('test');
            const result3 = testFunction.calculate(settlement2, maturity, frequency2, basis);
            expect(result3.getValue()).toStrictEqual(ErrorType.VALUE);
        });

        it('coerces each settlement date in the array', () => {
            const settlement = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    ['2012-3-29', 'test', true, false, ErrorType.NAME],
                ]),
                rowCount: 1,
                columnCount: 5,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const maturity = StringValueObject.create('2011-11-15');
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, frequency, basis);
            expect(result.isArray()).toBe(true);
            const array = result as ArrayValueObject;
            expect(Array.from({ length: array.getColumnCount() }, (_, col) => array.get(0, col)?.getValue()))
                .toStrictEqual([ErrorType.NUM, ErrorType.VALUE, ErrorType.VALUE, ErrorType.VALUE, ErrorType.NAME]);
        });
    });
});

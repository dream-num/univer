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
import type { Coupnum } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { FUNCTION_NAMES_FINANCIAL } from '../../function-names';

describe('Test coupnum function', () => {
    let testFunction: Coupnum;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_FINANCIAL.COUPNUM);
    });

    describe('Coupnum', () => {
        it('Value is normal', () => {
            const settlement = StringValueObject.create('2011-1-25');
            const maturity = StringValueObject.create('2011-11-15');
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, frequency, basis);
            expect(result.getValue()).toStrictEqual(2);
        });

        it('uses the configured date system for serial dates', () => {
            const args = [NumberValueObject.create(365), NumberValueObject.create(730), NumberValueObject.create(2), NumberValueObject.create(1)] as const;
            testFunction.setDateSystem(DateSystem.Date1900);
            expect(testFunction.calculate(...args).getValue()).toStrictEqual(2);
            testFunction.setDateSystem(DateSystem.Date1904);
            expect(testFunction.calculate(...args).getValue()).toStrictEqual(2);
            testFunction.setDateSystem(DateSystem.Date1900);
        });

        it.each([
            [DateSystem.Date1900, 365, ErrorType.NUM],
            [DateSystem.Date1900, 366, ErrorType.NUM],
            [DateSystem.Date1904, 365, ErrorType.NUM],
            [DateSystem.Date1904, 366, 2],
            [DateSystem.Date1904, 367, ErrorType.NUM],
        ] as const)('checks the previous coupon at serial-zero settlement in %s with maturity %i', (dateSystem, maturity, expected) => {
            testFunction.setDateSystem(dateSystem);
            const result = testFunction.calculate(
                NumberValueObject.create(0),
                NumberValueObject.create(maturity),
                NumberValueObject.create(2),
                NumberValueObject.create(1)
            );
            expect(result.getValue()).toBe(expected);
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
            const frequency2 = NumberValueObject.create(2);
            const basis2 = NumberValueObject.create(1);
            const result2 = testFunction.calculate(settlement2, maturity2, frequency2, basis2);
            expect(result2.getValue()).toStrictEqual(ErrorType.NUM);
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
            expect(result2.getValue()).toStrictEqual(1);

            const frequency3 = NumberValueObject.create(4);
            const result3 = testFunction.calculate(settlement, maturity, frequency3, basis);
            expect(result3.getValue()).toStrictEqual(4);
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
            expect(result2.getValue()).toStrictEqual(2);

            const basis3 = NumberValueObject.create(2);
            const result3 = testFunction.calculate(settlement, maturity, frequency, basis3);
            expect(result3.getValue()).toStrictEqual(2);

            const basis4 = NumberValueObject.create(3);
            const result4 = testFunction.calculate(settlement, maturity, frequency, basis4);
            expect(result4.getValue()).toStrictEqual(2);

            const basis5 = NumberValueObject.create(4);
            const result5 = testFunction.calculate(settlement, maturity, frequency, basis5);
            expect(result5.getValue()).toStrictEqual(2);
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

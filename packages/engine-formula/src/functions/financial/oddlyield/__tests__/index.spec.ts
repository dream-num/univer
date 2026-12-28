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
import type { ExcelOddlyield } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_FINANCIAL } from '../../function-names';

describe('Test oddlyield function', () => {
    let testFunction: ExcelOddlyield;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_FINANCIAL.ODDLYIELD);
    });

    describe('Oddlyield', () => {
        it('Value is normal', () => {
            const settlement = StringValueObject.create('2008-11-11');
            const maturity = StringValueObject.create('2021-3-1');
            const lastInterest = StringValueObject.create('2008-10-15');
            const rate = NumberValueObject.create(0.0785);
            const pr = NumberValueObject.create(84.5);
            const redemption = NumberValueObject.create(100);
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis);
            expect(getObjectValue(result, true)).toBe(0.107072088907);
        });

        it('Value is normal, but correct order is maturity > settlement > lastInterest, otherwise return #NUM!', () => {
            const settlement = StringValueObject.create('2008-11-11');
            const maturity = StringValueObject.create('2021-3-1');
            const lastInterest = StringValueObject.create('2018-10-15');
            const rate = NumberValueObject.create(0.0785);
            const pr = NumberValueObject.create(84.5);
            const redemption = NumberValueObject.create(100);
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis);
            expect(getObjectValue(result)).toBe(ErrorType.NUM);
        });

        it('Rate < 0', () => {
            const settlement = StringValueObject.create('2008-11-11');
            const maturity = StringValueObject.create('2021-3-1');
            const lastInterest = StringValueObject.create('2008-10-15');
            const rate = NumberValueObject.create(-0.0785);
            const pr = NumberValueObject.create(84.5);
            const redemption = NumberValueObject.create(100);
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis);
            expect(getObjectValue(result)).toBe(ErrorType.NUM);
        });

        it('Pr < 0', () => {
            const settlement = StringValueObject.create('2008-11-11');
            const maturity = StringValueObject.create('2021-3-1');
            const lastInterest = StringValueObject.create('2008-10-15');
            const rate = NumberValueObject.create(0.0785);
            const pr = NumberValueObject.create(-84.5);
            const redemption = NumberValueObject.create(100);
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis);
            expect(getObjectValue(result)).toBe(ErrorType.NUM);
        });

        it('Frequency value test', () => {
            const settlement = StringValueObject.create('2008-11-11');
            const maturity = StringValueObject.create('2021-3-1');
            const lastInterest = StringValueObject.create('2008-10-15');
            const rate = NumberValueObject.create(0.0785);
            const pr = NumberValueObject.create(84.5);
            const redemption = NumberValueObject.create(100);
            const frequency = NumberValueObject.create(3);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis);
            expect(getObjectValue(result)).toBe(ErrorType.NUM);

            const frequency2 = NumberValueObject.create(1);
            const result2 = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency2, basis);
            expect(getObjectValue(result2, true)).toBe(0.107075093237);

            const frequency3 = NumberValueObject.create(4);
            const result3 = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency3, basis);
            expect(getObjectValue(result3, true)).toBe(0.107080737455);
        });

        it('Basis value test', () => {
            const settlement = StringValueObject.create('2008-11-11');
            const maturity = StringValueObject.create('2021-3-1');
            const lastInterest = StringValueObject.create('2008-10-15');
            const rate = NumberValueObject.create(0.0785);
            const pr = NumberValueObject.create(84.5);
            const redemption = NumberValueObject.create(100);
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(5);
            const result = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis);
            expect(getObjectValue(result)).toBe(ErrorType.NUM);

            const basis2 = NumberValueObject.create(0);
            const result2 = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis2);
            expect(getObjectValue(result2, true)).toBe(0.107087350309);

            const basis3 = NumberValueObject.create(2);
            const result3 = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis3);
            expect(getObjectValue(result3, true)).toBe(0.107072088907);

            const basis4 = NumberValueObject.create(3);
            const result4 = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis4);
            expect(getObjectValue(result4, true)).toBe(0.107072088907);

            const basis5 = NumberValueObject.create(4);
            const result5 = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis5);
            expect(getObjectValue(result5, true)).toBe(0.107087350309);

            const basis6 = NullValueObject.create();
            const result6 = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis6);
            expect(getObjectValue(result6, true)).toBe(0.107087350309);
        });

        it('Value is error', () => {
            const settlement = ErrorValueObject.create(ErrorType.NAME);
            const maturity = StringValueObject.create('2021-3-1');
            const lastInterest = StringValueObject.create('2008-10-15');
            const rate = NumberValueObject.create(0.0785);
            const pr = NumberValueObject.create(84.5);
            const redemption = NumberValueObject.create(100);
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis);
            expect(getObjectValue(result)).toBe(ErrorType.NAME);
        });

        it('Value is boolean', () => {
            const settlement = StringValueObject.create('2008-11-11');
            const maturity = StringValueObject.create('2021-3-1');
            const lastInterest = StringValueObject.create('2008-10-15');
            const rate = NumberValueObject.create(0.0785);
            const pr = NumberValueObject.create(84.5);
            const redemption = NumberValueObject.create(100);
            const frequency = BooleanValueObject.create(true);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis);
            expect(getObjectValue(result)).toBe(ErrorType.VALUE);
        });

        it('Value is normal string', () => {
            const settlement = StringValueObject.create('test');
            const maturity = StringValueObject.create('2021-3-1');
            const lastInterest = StringValueObject.create('2008-10-15');
            const rate = NumberValueObject.create(0.0785);
            const pr = NumberValueObject.create(84.5);
            const redemption = NumberValueObject.create(100);
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis);
            expect(getObjectValue(result)).toBe(ErrorType.VALUE);

            const settlement2 = StringValueObject.create('2008-11-11');
            const maturity2 = StringValueObject.create('test');
            const result2 = testFunction.calculate(settlement2, maturity2, lastInterest, rate, pr, redemption, frequency, basis);
            expect(getObjectValue(result2)).toBe(ErrorType.VALUE);

            const lastInterest2 = StringValueObject.create('test');
            const result3 = testFunction.calculate(settlement2, maturity, lastInterest2, rate, pr, redemption, frequency, basis);
            expect(getObjectValue(result3)).toBe(ErrorType.VALUE);

            const rate2 = StringValueObject.create('test');
            const result4 = testFunction.calculate(settlement2, maturity, lastInterest, rate2, pr, redemption, frequency, basis);
            expect(getObjectValue(result4)).toBe(ErrorType.VALUE);
        });

        it('Value is array', () => {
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
            const maturity = StringValueObject.create('2021-3-1');
            const lastInterest = StringValueObject.create('2008-10-15');
            const rate = NumberValueObject.create(0.0785);
            const pr = NumberValueObject.create(84.5);
            const redemption = NumberValueObject.create(100);
            const frequency = NumberValueObject.create(2);
            const basis = NumberValueObject.create(1);
            const result = testFunction.calculate(settlement, maturity, lastInterest, rate, pr, redemption, frequency, basis);
            expect(getObjectValue(result)).toStrictEqual([
                [0.08589808970273981, ErrorType.VALUE, ErrorType.VALUE, ErrorType.VALUE, ErrorType.NAME],
            ]);
        });

        it('checks the serial-zero boundary in both date systems', () => {
            const args = [
                NumberValueObject.create(31),
                NumberValueObject.create(366),
                NumberValueObject.create(0),
                NumberValueObject.create(0.08),
                NumberValueObject.create(84.5),
                NumberValueObject.create(100),
                NumberValueObject.create(2),
                NumberValueObject.create(1),
            ] as const;

            testFunction.setDateSystem(DateSystem.Date1900);
            expect(getObjectValue(testFunction.calculate(...args))).toBe(ErrorType.NUM);

            testFunction.setDateSystem(DateSystem.Date1904);
            expect(getObjectValue(testFunction.calculate(...args))).toBeCloseTo(0.29282175163617463, 12);

            testFunction.setDateSystem(DateSystem.Date1900);
        });

        it('returns #NUM! for Excel serial 60 in the settlement date', () => {
            const args = [
                NumberValueObject.create(60),
                NumberValueObject.create(366),
                NumberValueObject.create(31),
                NumberValueObject.create(0.08),
                NumberValueObject.create(90),
                NumberValueObject.create(100),
                NumberValueObject.create(2),
                NumberValueObject.create(1),
            ] as const;

            testFunction.setDateSystem(DateSystem.Date1900);
            expect(getObjectValue(testFunction.calculate(...args))).toBe(ErrorType.NUM);
        });
    });
});

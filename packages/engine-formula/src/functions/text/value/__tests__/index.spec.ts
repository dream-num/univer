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
import type { ExcelValue } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject, ValueObjectFactory } from '../../../../engine/value-object/array-value-object';
import { StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_TEXT } from '../../function-names';

describe('Test value function', () => {
    let testFunction: ExcelValue;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_TEXT.VALUE);
    });

    describe('Value', () => {
        it('Value is normal', () => {
            const text = StringValueObject.create('123');
            const result = testFunction.calculate(text);
            expect(getObjectValue(result)).toStrictEqual(123);
        });

        it('Value is accounting negative', () => {
            const text = StringValueObject.create('(5)');
            const result = testFunction.calculate(text);
            expect(getObjectValue(result)).toStrictEqual(-5);

            const text2 = StringValueObject.create('($1,000)');
            const result2 = testFunction.calculate(text2);
            expect(getObjectValue(result2)).toStrictEqual(-1000);

            const text3 = StringValueObject.create('(1,000)');
            const result3 = testFunction.calculate(text3);
            expect(getObjectValue(result3)).toStrictEqual(-1000);
        });

        it('Value is malformed parentheses', () => {
            for (const input of ['(5', '5)', '(+5)', '( +5 )', '(1,00)']) {
                const result = testFunction.calculate(StringValueObject.create(input));
                expect(getObjectValue(result)).toStrictEqual(ErrorType.VALUE);
            }
        });

        it('Value is array', () => {
            const text = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', '中文', true, false, null],
                    [0, '100', '2.34', 'ÿ', -3, ErrorType.NAME],
                ]),
                rowCount: 2,
                columnCount: 6,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = testFunction.calculate(text);
            expect(getObjectValue(result)).toStrictEqual([
                [1, ErrorType.VALUE, ErrorType.VALUE, ErrorType.VALUE, ErrorType.VALUE, 0],
                [0, 100, 2.34, ErrorType.VALUE, -3, ErrorType.NAME],
            ]);

            const text2 = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    ['2.34'],
                ]),
                rowCount: 1,
                columnCount: 1,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result2 = testFunction.calculate(text2);
            expect(getObjectValue(result2)).toStrictEqual(2.34);
        });

        it('More test', () => {
            const text = ValueObjectFactory.create('20%');
            const result = testFunction.calculate(text);
            expect(getObjectValue(result)).toStrictEqual(0.2);

            const text2 = ValueObjectFactory.create('$1000');
            const result2 = testFunction.calculate(text2);
            expect(getObjectValue(result2)).toStrictEqual(1000);

            const text3 = ValueObjectFactory.create('16:48:00');
            const result3 = testFunction.calculate(text3);
            expect(getObjectValue(result3)).toStrictEqual(0.7);

            const text4 = ValueObjectFactory.create('2012-12-12');
            const result4 = testFunction.calculate(text4);
            expect(getObjectValue(result4)).toStrictEqual(41255);
        });

        it('uses the date system bound to date text', () => {
            const date1900 = StringValueObject.create('1904-1-1').withDateSystem(DateSystem.Date1900);
            const date1904 = StringValueObject.create('1904-1-1').withDateSystem(DateSystem.Date1904);

            expect(getObjectValue(testFunction.calculate(date1900))).toBe(1462);
            expect(getObjectValue(testFunction.calculate(date1904))).toBe(0);
        });
    });
});

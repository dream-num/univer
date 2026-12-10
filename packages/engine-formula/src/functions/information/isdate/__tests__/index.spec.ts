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

import { DateSystem, LocaleType } from '@univerjs/core';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Isdate } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_INFORMATION } from '../../function-names';

describe('Test isdate function', () => {
    let testFunction: Isdate;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_INFORMATION.ISDATE);
    });

    describe('Isdate', () => {
        it('value is normal', () => {
            const value = StringValueObject.create('2012-2-2');
            const result = testFunction.calculate(value);
            expect(getObjectValue(result)).toBe(true);
        });

        it('value is number', () => {
            const value = NumberValueObject.create(40826.4375);
            const result = testFunction.calculate(value);
            expect(getObjectValue(result)).toBe(false);

            const value2 = NumberValueObject.create(40826.4375, 'yyyy-mm-dd hh:mm:ss');
            const result2 = testFunction.calculate(value2);
            expect(getObjectValue(result2)).toBe(true);
        });

        it('value is normal string', () => {
            const value = StringValueObject.create('test');
            const result = testFunction.calculate(value);
            expect(getObjectValue(result)).toBe(false);

            const value2 = StringValueObject.create('50%');
            const result2 = testFunction.calculate(value2);
            expect(getObjectValue(result2)).toBe(false);
        });

        it('uses the date system without using the formula locale for parsing', () => {
            const localizedFunction = getRegisteredFunction<Isdate>(FUNCTION_NAMES_INFORMATION.ISDATE);
            localizedFunction.setLocale(LocaleType.FR_FR);

            expect(getObjectValue(localizedFunction.calculate(StringValueObject.create('31/01/2024')))).toBe(false);

            localizedFunction.setDateSystem(DateSystem.Date1900);
            expect(getObjectValue(localizedFunction.calculate(StringValueObject.create('01/01/1900')))).toBe(true);
            localizedFunction.setDateSystem(DateSystem.Date1904);
            expect(getObjectValue(localizedFunction.calculate(StringValueObject.create('01/01/1900')))).toBe(false);
        });

        it('value is blank cell', () => {
            const value = NullValueObject.create();
            const result = testFunction.calculate(value);
            expect(getObjectValue(result)).toBe(false);
        });

        it('value is boolean', () => {
            const value = BooleanValueObject.create(true);
            const result = testFunction.calculate(value);
            expect(getObjectValue(result)).toBe(false);
        });

        it('value is error', () => {
            const value = ErrorValueObject.create(ErrorType.NAME);
            const result = testFunction.calculate(value);
            expect(getObjectValue(result)).toBe(ErrorType.NAME);
        });

        it('value is array', () => {
            const value = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, 2],
                ]),
                rowCount: 1,
                columnCount: 2,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = testFunction.calculate(value);
            expect(result.getValue()).toBe(ErrorType.VALUE);

            const value2 = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [-1],
                ]),
                rowCount: 1,
                columnCount: 1,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result2 = testFunction.calculate(value2);
            expect(result2.getValue()).toBe(false);
        });
    });
});

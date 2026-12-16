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
import type { Isemail } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_INFORMATION } from '../../function-names';

describe('Test isemail function', () => {
    let testFunction: Isemail;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_INFORMATION.ISEMAIL);
    });

    describe('Isemail', () => {
        it('value is normal', () => {
            const value = StringValueObject.create('developer@univer.ai');
            const result = testFunction.calculate(value);
            expect(getObjectValue(result)).toBe(true);
        });

        it('value is number', () => {
            const value = NumberValueObject.create(1);
            const result = testFunction.calculate(value);
            expect(getObjectValue(result)).toBe(false);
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

        it('value array', () => {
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
            expect(getObjectValue(result)).toBe(ErrorType.VALUE);

            const value2 = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [`${'abcde'.repeat(50)}@univer.com`],
                ]),
                rowCount: 1,
                columnCount: 1,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result2 = testFunction.calculate(value2);
            expect(getObjectValue(result2)).toBe(false);
        });

        it('More test', () => {
            const value = StringValueObject.create('noreply@google.com');
            const result = testFunction.calculate(value);
            expect(getObjectValue(result)).toBe(true);

            const value2 = StringValueObject.create('johndoe@yourname.com');
            const result2 = testFunction.calculate(value2);
            expect(getObjectValue(result2)).toBe(true);
        });
    });
});

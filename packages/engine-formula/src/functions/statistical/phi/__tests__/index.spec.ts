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
import type { Phi } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_STATISTICAL } from '../../function-names';

describe('Test phi function', () => {
    let testFunction: Phi;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_STATISTICAL.PHI);
    });

    describe('Phi', () => {
        it('Value is normal', () => {
            const x = NumberValueObject.create(2.5);
            const result = testFunction.calculate(x);
            expect(getObjectValue(result, true)).toBe(0.0175283004936);
        });

        it('Value is 0 or negative integers', () => {
            const x = NumberValueObject.create(0);
            const result = testFunction.calculate(x);
            expect(getObjectValue(result, true)).toBe(0.398942280401);

            const x2 = NumberValueObject.create(-1);
            const result2 = testFunction.calculate(x2);
            expect(getObjectValue(result2, true)).toBe(0.241970724519);
        });

        it('Value is number string', () => {
            const x = StringValueObject.create('4');
            const result = testFunction.calculate(x);
            expect(getObjectValue(result, true)).toBe(0.000133830225765);
        });

        it('Value is normal string', () => {
            const x = StringValueObject.create('test');
            const result = testFunction.calculate(x);
            expect(getObjectValue(result)).toBe(ErrorType.VALUE);
        });

        it('Value is boolean', () => {
            const x = BooleanValueObject.create(true);
            const result = testFunction.calculate(x);
            expect(getObjectValue(result, true)).toBe(0.241970724519);
        });

        it('Value is null', () => {
            const x = NullValueObject.create();
            const result = testFunction.calculate(x);
            expect(getObjectValue(result, true)).toBe(0.398942280401);
        });

        it('Value is error', () => {
            const x = ErrorValueObject.create(ErrorType.NAME);
            const result = testFunction.calculate(x);
            expect(getObjectValue(result)).toBe(ErrorType.NAME);
        });

        it('Value is array', () => {
            const x = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', 1.23, true, false, null],
                    [0, '100', '2.34', 'test', -3, ErrorType.NAME],
                ]),
                rowCount: 2,
                columnCount: 6,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = testFunction.calculate(x);
            expect(getObjectValue(result, true)).toStrictEqual([
                [0.241970724519, ErrorType.VALUE, 0.187235418171, 0.241970724519, 0.398942280401, 0.398942280401],
                [0.398942280401, 0, 0.0258165754716, ErrorType.VALUE, 0.00443184841194, ErrorType.NAME],
            ]);

            const x2 = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [0.123],
                ]),
                rowCount: 1,
                columnCount: 1,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result2 = testFunction.calculate(x2);
            expect(getObjectValue(result2, true)).toBe(0.395935866865);
        });
    });
});

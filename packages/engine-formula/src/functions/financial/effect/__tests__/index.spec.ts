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
import type { EffectFunction } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_FINANCIAL } from '../../function-names';

describe('Test effect function', () => {
    let testFunction: InstanceType<typeof EffectFunction>;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_FINANCIAL.EFFECT);
    });

    describe('Effect', () => {
        it('Value is normal', () => {
            const nominalRate = NumberValueObject.create(0.0525);
            const npery = NumberValueObject.create(4);
            const result = testFunction.calculate(nominalRate, npery);
            expect(getObjectValue(result, true)).toBe(0.0535426673708);
        });

        it('Value is error', () => {
            const nominalRate = ErrorValueObject.create(ErrorType.NAME);
            const npery = NumberValueObject.create(4);
            const result = testFunction.calculate(nominalRate, npery);
            expect(getObjectValue(result)).toBe(ErrorType.NAME);
        });

        it('Value is boolean', () => {
            const nominalRate = NumberValueObject.create(0.0525);
            const npery = BooleanValueObject.create(true);
            const result = testFunction.calculate(nominalRate, npery);
            expect(getObjectValue(result)).toBe(ErrorType.VALUE);
        });

        it('Value is blank cell', () => {
            const nominalRate = NumberValueObject.create(0.0525);
            const npery = NullValueObject.create();
            const result = testFunction.calculate(nominalRate, npery);
            expect(getObjectValue(result)).toBe(ErrorType.NUM);
        });

        it('Value is normal string', () => {
            const nominalRate = StringValueObject.create('test');
            const npery = NumberValueObject.create(4);
            const result = testFunction.calculate(nominalRate, npery);
            expect(getObjectValue(result)).toBe(ErrorType.VALUE);
        });

        it('Value is array', () => {
            const nominalRate = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    ['1.02', 'test', true, false, ErrorType.NAME],
                ]),
                rowCount: 1,
                columnCount: 5,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const npery = NumberValueObject.create(4);
            const result = testFunction.calculate(nominalRate, npery);
            expect(getObjectValue(result)).toStrictEqual([
                [1.4807037506249991, ErrorType.VALUE, ErrorType.VALUE, ErrorType.VALUE, ErrorType.NAME],
            ]);
        });
    });
});

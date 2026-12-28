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

import type { Ctor } from '@univerjs/core';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { ErrorType } from '../../basics/error-type';
import { ArrayValueObject } from '../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { BooleanValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';
import { FUNCTION_NAMES_INFORMATION } from './function-names';

export function createParityFunction(mode: FUNCTION_NAMES_INFORMATION): Ctor<BaseFunction> {
    return class extends BaseFunction {
        override minParams = 1;
        override maxParams = 1;
        override rejectsMultiCellReference = true;

        override calculate(value: BaseValueObject): BaseValueObject {
            const expectEven = mode === FUNCTION_NAMES_INFORMATION.ISEVEN;
            const calculate = (item: BaseValueObject): BaseValueObject => {
                if (item.isError()) {
                    return item;
                }
                if (item.isBoolean()) {
                    return ErrorValueObject.create(ErrorType.VALUE);
                }
                const number = item.isString() ? item.convertToNumberObjectValue() : item;
                if (number.isError()) {
                    return number;
                }
                const isEven = Math.trunc(Number(number.getValue())) % 2 === 0;
                return BooleanValueObject.create(isEven === expectEven);
            };
            return value instanceof ArrayValueObject ? value.mapValue(calculate) : calculate(value);
        }
    };
}

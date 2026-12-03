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

import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { strictNumber } from '../excel-powers';

function coerceBound(value: BaseValueObject): BaseValueObject {
    if (value instanceof ArrayValueObject) {
        if (value.getRowCount() !== 1 || value.getColumnCount() !== 1) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        return strictNumber(value.getFirstCell());
    }
    return strictNumber(value);
}

export class Randbetween extends BaseFunction {
    override minParams = 2;

    override maxParams = 2;

    override calculate(bottom: BaseValueObject, top: BaseValueObject) {
        // Excel reports the upper bound's error when both bounds are invalid.
        const upper = coerceBound(top);
        if (upper.isError()) {
            return upper;
        }

        const lower = coerceBound(bottom);
        if (lower.isError()) {
            return lower;
        }

        const bottomValue = Number(lower.getValue());
        const topValue = Number(upper.getValue());

        if (Number.isNaN(bottomValue) || Number.isNaN(topValue)) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        if (bottomValue > topValue) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const min = Math.ceil(bottomValue);
        const max = Math.floor(topValue);
        const result = Math.floor(Math.random() * (max - min + 1)) + min;

        return NumberValueObject.create(result);
    }
}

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

import type { Complex } from '../../../basics/complex';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { ComplexScalarFunction, numericArgument, polarResult } from '../complex-arithmetic';

export class Impower extends ComplexScalarFunction {
    override minParams = 2;
    override maxParams = 2;

    protected override calculateComplex(value: Complex, values: BaseValueObject[]): BaseValueObject {
        const argument = numericArgument(values[1]);
        if (argument.isError()) {
            return argument;
        }
        const power = Number(argument.getValue());
        const radius = Math.hypot(value.getRealNum(), value.getINum());
        if (radius === 0 && power <= 0) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        return polarResult(radius ** power, Math.atan2(value.getINum(), value.getRealNum()) * power, value.getSuffix());
    }
}

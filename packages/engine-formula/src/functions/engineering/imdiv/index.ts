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
import { Complex } from '../../../basics/complex';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { StringValueObject } from '../../../engine/value-object/primitive-object';
import { ComplexScalarFunction, parseArgument } from '../complex-arithmetic';

export class Imdiv extends ComplexScalarFunction {
    override minParams = 2;
    override maxParams = 2;

    protected override calculateComplex(value: Complex, values: BaseValueObject[]): BaseValueObject {
        const other = parseArgument(values[1], this.getDateSystem());
        if (!(other instanceof Complex)) {
            return other;
        }
        if (value.isDifferentSuffixes(other) || (other.getRealNum() === 0 && other.getINum() === 0)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        return StringValueObject.create(value.Div(other));
    }
}

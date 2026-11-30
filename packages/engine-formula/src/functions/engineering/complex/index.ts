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
import { BaseFunction } from '../../base-function';
import { calculateScalarArray } from '../../scalar-array';
import { numericArgument } from '../complex-arithmetic';

export class ComplexFunction extends BaseFunction {
    override minParams = 2;

    override maxParams = 3;

    override rejectsMultiCellReference = true;

    override calculate(...args: BaseValueObject[]): BaseValueObject {
        return calculateScalarArray(args, ([realPart, imaginaryPart, suffix]) => {
            const real = numericArgument(realPart);
            if (real.isError()) {
                return real;
            }
            if (suffix?.isError()) {
                return suffix;
            }
            if (suffix != null && !suffix.isNull() &&
                (!suffix.isString() || !['', 'i', 'j'].includes(String(suffix.getValue())))) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }
            const imaginary = numericArgument(imaginaryPart);
            if (imaginary.isError()) {
                return imaginary;
            }
            const realValue = Number(real.getValue());
            const imaginaryValue = Number(imaginary.getValue());
            if (Number.isNaN(realValue) || Number.isNaN(imaginaryValue)) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }
            const unit = suffix == null || suffix.isNull() ? 'i' : String(suffix.getValue()) || 'i';
            return StringValueObject.create(Complex.getComplex(realValue, imaginaryValue, unit));
        });
    }
}

export { ComplexFunction as Complex };

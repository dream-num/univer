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
import { binaryComplexResult, COMPLEX_TRIG_LIMIT, ComplexScalarFunction, complexSinCos } from '../complex-arithmetic';

export class Imsin extends ComplexScalarFunction {
    protected override calculateComplex(value: Complex): BaseValueObject {
        const r = value.getRealNum();
        const i = value.getINum();
        if (Math.abs(r) >= COMPLEX_TRIG_LIMIT) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        const round = (real: number, imaginary: number) => binaryComplexResult(real, imaginary, value.getSuffix());
        const [sine, cosine] = complexSinCos(r);
        const exponential = Math.exp(i);
        const distanceToOne = 1 - exponential;
        // The 80-bit division rounds away the quadratic term in this interval.
        const reciprocal = distanceToOne > 0 && distanceToOne < 2 ** -32 ? 1 + distanceToOne : 1 / exponential;
        return round((exponential + reciprocal) * sine * 0.5, (exponential - reciprocal) * cosine * 0.5);
    }
}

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

export class Imcsch extends ComplexScalarFunction {
    protected override calculateComplex(value: Complex): BaseValueObject {
        const r = value.getRealNum();
        const i = value.getINum();
        if (Math.abs(i) >= COMPLEX_TRIG_LIMIT) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        const round = (real: number, imaginary: number) => binaryComplexResult(real, imaginary, value.getSuffix());
        const [sine, cosine] = complexSinCos(i);
        const sinh = Math.sinh(r);
        if (i === 0) {
            return round(1 / sinh, 0);
        }
        if (Math.abs(r) > 354.5) {
            // Excel reverses the asymptotic sign when the imaginary part is nonzero.
            const magnitude = 2 * Math.exp(-Math.abs(r));
            return round(-Math.sign(r) * magnitude * cosine, magnitude * sine);
        }
        const denominator = Math.cosh(2 * r) - complexSinCos(2 * i)[1];
        return round(2 * (sinh * cosine) / denominator, -2 * (Math.cosh(r) * sine) / denominator);
    }
}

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
import { binaryComplexResult, COMPLEX_TRIG_LIMIT, complexCotHyperbolic, ComplexScalarFunction, complexSinCos } from '../complex-arithmetic';

export class Imcot extends ComplexScalarFunction {
    protected override calculateComplex(value: Complex): BaseValueObject {
        const r = value.getRealNum();
        const i = value.getINum();
        if (Math.abs(r) >= COMPLEX_TRIG_LIMIT) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        const round = (real: number, imaginary: number) => binaryComplexResult(real, imaginary, value.getSuffix());
        if (i === 0) {
            return round(1 / Math.tan(r), 0);
        }
        if (i > 354.5 || i < -354) {
            return round(0, -Math.sign(i));
        }
        const [sin, cos] = complexSinCos(r);
        const [twiceCosh, negativeTwiceSinh] = complexCotHyperbolic(2 * i);
        const fourCos = 4 * cos;
        const denominator = twiceCosh + 2 - fourCos * cos;
        return round(fourCos * sin / denominator, negativeTwiceSinh / denominator);
    }
}

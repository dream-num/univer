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
import { checkVariantsErrorIsArrayOrBoolean } from '../../../engine/utils/check-variant-error';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { StringValueObject } from '../../../engine/value-object/primitive-object';
import { binaryComplexResult, COMPLEX_TRIG_LIMIT, ComplexArgumentFunction, parseArgument } from '../complex-arithmetic';

export class Imtan extends ComplexArgumentFunction {
    protected override calculateArgument(inumber: BaseValueObject): BaseValueObject {
        const value = parseArgument(inumber, this.getDateSystem());
        if (!(value instanceof Complex)) {
            return value;
        }
        const real = value.getRealNum();
        if (Math.abs(real) >= COMPLEX_TRIG_LIMIT) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        if (value.getINum() === 0) {
            return binaryComplexResult(Math.tan(real), 0, value.getSuffix());
        }
        const { isError, errorObject, variants } = checkVariantsErrorIsArrayOrBoolean(inumber);

        if (isError) {
            return errorObject as ErrorValueObject;
        }

        const [inumberObject] = variants as BaseValueObject[];

        const inumberValue = `${inumberObject.getValue()}`;

        const complex = new Complex(inumberValue, this.getDateSystem());

        if (complex.isError()) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = complex.Tan();

        return StringValueObject.create(result);
    }
}

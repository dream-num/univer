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
import { BESSEL } from '../../../basics/engineering';
import { ErrorType } from '../../../basics/error-type';
import { checkVariantsErrorIsArrayOrBoolean } from '../../../engine/utils/check-variant-error';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { numericArrayFunction } from '../../numeric-array';
import { FUNCTION_NAMES_ENGINEERING } from '../function-names';

class BesselyScalar extends BaseFunction {
    override minParams = 2;

    override maxParams = 2;

    protected _bessely = (x: number, order: number): number => BESSEL.bessely(x, order, true);

    override calculate(x: BaseValueObject, n: BaseValueObject): BaseValueObject {
        if (x.isNull() || n.isNull()) {
            return ErrorValueObject.create(ErrorType.NA);
        }

        const { isError, errorObject, variants } = checkVariantsErrorIsArrayOrBoolean(x, n);

        if (isError) {
            return errorObject as ErrorValueObject;
        }

        const [xObject, nObject] = variants as BaseValueObject[];

        const xValue = +xObject.getValue();
        const nValue = Math.floor(+nObject.getValue());

        if (Number.isNaN(xValue) || Number.isNaN(nValue)) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        if (nValue < 0) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = this._bessely(xValue, nValue);

        if (Number.isNaN(result) || !Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }
}

export class ExcelBessely extends numericArrayFunction(BesselyScalar, FUNCTION_NAMES_ENGINEERING.BESSELY) {}

export { ExcelBessely as Bessely };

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
import { worksheetErf } from '../../../basics/engineering';
import { ErrorType } from '../../../basics/error-type';
import { checkVariantsErrorIsArrayOrBoolean } from '../../../engine/utils/check-variant-error';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NullValueObject, NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { numericArrayFunction } from '../../numeric-array';
import { FUNCTION_NAMES_ENGINEERING } from '../function-names';

class ErfScalar extends BaseFunction {
    override minParams = 1;

    override maxParams = 2;

    override calculate(lowerLimit: BaseValueObject, upperLimit?: BaseValueObject): BaseValueObject {
        const argument = (value: BaseValueObject) => value instanceof NullValueObject && value.isOmitted()
            ? ErrorValueObject.create(ErrorType.NA)
            : value;
        let result;

        if (upperLimit) {
            const { isError, errorObject, variants } = checkVariantsErrorIsArrayOrBoolean(argument(lowerLimit), argument(upperLimit));

            if (isError) {
                return errorObject as ErrorValueObject;
            }

            const [lowerLimitObject, upperLimitObject] = variants as BaseValueObject[];

            const lowerLimitValue = +lowerLimitObject.getValue();
            const upperLimitValue = +upperLimitObject.getValue();

            if (Number.isNaN(lowerLimitValue) || Number.isNaN(upperLimitValue)) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }

            result = worksheetErf(upperLimitValue) - worksheetErf(lowerLimitValue);
        } else {
            const { isError, errorObject, variants } = checkVariantsErrorIsArrayOrBoolean(argument(lowerLimit));

            if (isError) {
                return errorObject as ErrorValueObject;
            }

            const [lowerLimitObject] = variants as BaseValueObject[];

            const lowerLimitValue = +lowerLimitObject.getValue();

            if (Number.isNaN(lowerLimitValue)) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }

            result = worksheetErf(lowerLimitValue);
        }

        return NumberValueObject.create(result);
    }
}

export class ExcelErf extends numericArrayFunction(ErfScalar, FUNCTION_NAMES_ENGINEERING.ERF) {}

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
import { checkVariantsErrorIsArrayOrBoolean } from '../../../engine/utils/check-variant-error';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { numericArrayFunction } from '../../numeric-array';
import { FUNCTION_NAMES_ENGINEERING } from '../function-names';

export class Delta extends BaseFunction {
    override minParams = 1;

    override maxParams = 2;

    override calculate(number1: BaseValueObject, number2?: BaseValueObject): BaseValueObject {
        const _number2 = number2 ?? NumberValueObject.create(0);

        const { isError, errorObject, variants } = checkVariantsErrorIsArrayOrBoolean(number1, _number2);

        if (isError) {
            return errorObject as ErrorValueObject;
        }

        const [number1Object, number2Object] = variants as BaseValueObject[];

        const number1Value = +number1Object.getValue();
        const number2Value = +number2Object.getValue();

        if (Number.isNaN(number1Value) || Number.isNaN(number2Value)) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        const result = number1Value === number2Value ? 1 : 0;

        return NumberValueObject.create(result);
    }
}

export const DeltaFunction: ReturnType<typeof numericArrayFunction> = numericArrayFunction(Delta, FUNCTION_NAMES_ENGINEERING.DELTA);

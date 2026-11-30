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

import type { FunctionVariantType } from '../../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BooleanValueObject, NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { calculateRegex, numericRegexOption, regexText } from '../excel-regex.internal';

export class ExcelRegextest extends BaseFunction {
    override minParams = 2;
    override maxParams = 3;
    override needsReferenceObject = true;

    override calculate(
        text: FunctionVariantType,
        pattern: FunctionVariantType,
        caseSensitivity: FunctionVariantType = NumberValueObject.create(0)
    ): BaseValueObject {
        return calculateRegex([text, pattern, caseSensitivity], ([value, expression, sensitivity], getRegex) => {
            const regex = getRegex(regexText(expression), numericRegexOption(sensitivity), false);
            return regex
                ? BooleanValueObject.create(regex.test(regexText(value)))
                : ErrorValueObject.create(ErrorType.VALUE);
        });
    }
}

export { ExcelRegextest as Regextest };

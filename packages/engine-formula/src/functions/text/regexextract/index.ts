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
import type { compileRegex } from '../excel-regex.internal';
import { ErrorType } from '../../../basics/error-type';
import { createNewArray } from '../../../engine/utils/array-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject, StringValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { calculateRegex, numericRegexOption, regexText } from '../excel-regex.internal';

function extractText([text, pattern, returnMode, caseSensitivity]: BaseValueObject[], getRegex: typeof compileRegex): BaseValueObject {
    const mode = numericRegexOption(returnMode);
    if (![0, 1, 2].includes(mode)) {
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    const regex = getRegex(regexText(pattern), numericRegexOption(caseSensitivity), mode === 1);
    if (!regex) {
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    const match = regexText(text).match(regex);
    if (!match) {
        return ErrorValueObject.create(ErrorType.NA);
    }
    if (mode === 0) {
        return StringValueObject.create(match[0]);
    }
    const matches = mode === 1 ? match : match.slice(1);
    if (matches.length === 0) {
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    const cells = matches.map((result) => result === undefined ? ErrorValueObject.create(ErrorType.NA) : StringValueObject.create(result));
    return createNewArray([cells], 1, cells.length);
}

export class ExcelRegexextract extends BaseFunction {
    override minParams = 2;
    override maxParams = 4;
    override needsReferenceObject = true;

    override calculate(
        text: FunctionVariantType,
        pattern: FunctionVariantType,
        returnMode: FunctionVariantType = NumberValueObject.create(0),
        caseSensitivity: FunctionVariantType = NumberValueObject.create(0)
    ): BaseValueObject {
        return calculateRegex([text, pattern, returnMode, caseSensitivity], extractText);
    }
}

export { ExcelRegexextract as Regexextract };

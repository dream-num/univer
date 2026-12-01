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

import type { BaseReferenceObject, FunctionVariantType } from '../../engine/reference-object/base-reference-object';
import type { ArrayValueObject } from '../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { ErrorType } from '../../basics/error-type';
import { expandArrayValueObject } from '../../engine/utils/array-object';
import { handleRegExp } from '../../engine/utils/regexp-check';
import { ErrorValueObject, formatValueForFormulaText } from '../../engine/value-object/base-value-object';

export function compileRegex(expression: string, mode: number, global: boolean): RegExp | null {
    if (mode !== 0 && mode !== 1) {
        return null;
    }
    const inlineFlags = /^\(\?([im]+)\)/.exec(expression);
    return handleRegExp(
        inlineFlags ? expression.slice(inlineFlags[0].length) : expression,
        global,
        mode === 1 || inlineFlags?.[1].includes('i'),
        { excelSyntax: true, multiline: inlineFlags?.[1].includes('m') }
    ).regExp;
}

function readRegexArgument(input: FunctionVariantType): BaseValueObject {
    if (!input.isReferenceObject()) {
        return input as BaseValueObject;
    }
    const array = (input as BaseReferenceObject).toArrayValueObject();
    return array.getRowCount() === 1 && array.getColumnCount() === 1 ? array.getFirstCell() : array;
}

export function calculateRegex(args: FunctionVariantType[], evaluate: (args: BaseValueObject[], getRegex: typeof compileRegex) => BaseValueObject): BaseValueObject {
    const inputs = args.map(readRegexArgument);
    const evaluateCell = (values: BaseValueObject[], getRegex: typeof compileRegex) => values.find((value) => value.isError()) ?? evaluate(values, getRegex);
    const arrays = inputs.filter((input): input is ArrayValueObject => input.isArray());
    if (arrays.length === 0) {
        return evaluateCell(inputs, compileRegex);
    }

    const rows = Math.max(...arrays.map((array) => array.getRowCount()));
    const columns = Math.max(...arrays.map((array) => array.getColumnCount()));
    const missing = ErrorValueObject.create(ErrorType.NA);
    const matrices = inputs.map((input) => expandArrayValueObject(rows, columns, input, missing));
    let compiled: { expression: string; mode: number; global: boolean; regex: RegExp | null } | undefined;
    const getRegex: typeof compileRegex = (expression, mode, global) => {
        if (compiled?.expression !== expression || compiled.mode !== mode || compiled.global !== global) {
            compiled = { expression, mode, global, regex: compileRegex(expression, mode, global) };
        }
        return compiled.regex;
    };
    return matrices[0].mapValue((_, row, column) => {
        const result = evaluateCell(matrices.map((matrix) => matrix.get(row, column) ?? missing), getRegex);
        return result.isArray() ? (result as ArrayValueObject).getFirstCell() : result;
    });
}

export function regexText(value: BaseValueObject): string {
    return value.isNull() ? '' : formatValueForFormulaText(value.getValue());
}

export function numericRegexOption(option: BaseValueObject): number {
    if (option.isNull()) {
        return 0;
    }
    const number = option.convertToNumberObjectValue();
    return number.isError() ? NaN : Math.trunc(Number(number.getValue()));
}

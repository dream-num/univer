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

import type { BaseReferenceObject, FunctionVariantType } from '../../../engine/reference-object/base-reference-object';
import type { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BaseFunction } from '../../base-function';
import { mapFinancialScalars, resolveSingleCellArgument } from '../../financial/scalar-arguments';
import { normalIntermediate, numberResult, powerValue, strictNumber } from '../excel-powers.internal';

function seriesValue(base: number, initialExponent: number, step: number, coefficients: BaseValueObject): BaseValueObject {
    let exponent = initialExponent;
    let result = 0;
    const term = (coefficient: number) => {
        if (!(base < 0 && !Number.isInteger(exponent))) {
            const factor = powerValue(base, exponent);
            if (typeof factor !== 'number') return ErrorValueObject.create(ErrorType.NUM);
            result += normalIntermediate(factor * coefficient);
            if (!Number.isFinite(result)) return ErrorValueObject.create(ErrorType.NUM);
        }
        exponent += step;
    };

    if (!coefficients.isArray()) {
        const coefficient = strictNumber(coefficients);
        if (coefficient.isError()) return coefficient;
        return term(Number(coefficient.getValue())) ?? numberResult(result);
    }
    let error: BaseValueObject | undefined;
    (coefficients as ArrayValueObject).iterator((coefficient) => {
        if (coefficient?.isError()) {
            error = coefficient;
        } else if (coefficient == null || coefficient.isNull() || coefficient.isNumber()) {
            error = term(Number(coefficient?.getValue() ?? 0));
        } else {
            error = ErrorValueObject.create(ErrorType.VALUE);
        }
        if (error) return false;
    });
    return error ?? numberResult(result);
}

export class ExcelSeriesSum extends BaseFunction {
    override minParams = 4;
    override maxParams = 4;
    override needsReferenceObject = true;

    override calculate(x: FunctionVariantType, n: FunctionVariantType, m: FunctionVariantType, coefficients: FunctionVariantType): BaseValueObject {
        const scalars = [x, n, m].map(resolveSingleCellArgument);
        let values = coefficients as BaseValueObject;
        if (coefficients.isReferenceObject()) {
            const reference = coefficients as BaseReferenceObject;
            values = reference.getRowCount() === 1 && reference.getColumnCount() === 1
                ? resolveSingleCellArgument(reference)
                : reference.toArrayValueObject();
        }
        return mapFinancialScalars(scalars, (cells) => {
            const args: number[] = [];
            for (const cell of cells) {
                const value = strictNumber(cell);
                if (value.isError()) return value;
                args.push(Number(value.getValue()));
            }
            return seriesValue(args[0], args[1], args[2], values);
        });
    }
}

export { ExcelSeriesSum as Seriessum };

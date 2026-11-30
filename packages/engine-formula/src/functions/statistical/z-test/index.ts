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
import { mapFinancialScalars } from '../../financial/scalar-arguments';
import { coerceExcelDistributionNumber } from '../excel-distribution-arguments';
import { normalResult } from '../excel-normal-distribution.internal';

export class ExcelZTest extends BaseFunction {
    override minParams = 2;

    override maxParams = 3;

    override needsReferenceObject = true;

    override calculate(sample: FunctionVariantType, x: FunctionVariantType, sigma?: FunctionVariantType): BaseValueObject {
        const container = sample.isReferenceObject() || sample.isArray();
        const observations = this._sampleNumbers(sample);
        const values = Array.isArray(observations) ? observations : [];
        const count = values.length;
        const mean = values.reduce((sum, value) => sum + value, 0) / count;
        const estimatedDeviation = sigma === undefined && count > 1
            ? Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (count - 1))
            : 0;
        const args = (sigma === undefined ? [x] : [x, sigma]).map((value) => value.isReferenceObject()
            ? (value as BaseReferenceObject).toArrayValueObject()
            : value as BaseValueObject);

        return mapFinancialScalars(args, ([hypothesis, specifiedSigma]) => {
            if (!container && observations instanceof ErrorValueObject) return observations;
            const hypothesisNumber = coerceExcelDistributionNumber(hypothesis);
            if (hypothesisNumber.isError()) return hypothesisNumber;
            const sigmaNumber = specifiedSigma === undefined ? undefined : coerceExcelDistributionNumber(specifiedSigma);
            if (sigmaNumber?.isError()) return sigmaNumber;
            if (observations instanceof ErrorValueObject) return observations;
            if (count === 0) return ErrorValueObject.create(ErrorType.NA);
            if (count === 1) return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);

            if (!Number.isFinite(mean)) return ErrorValueObject.create(ErrorType.NUM);
            let standardDeviation: number;
            if (sigmaNumber === undefined) {
                standardDeviation = estimatedDeviation;
                if (standardDeviation === 0) return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
            } else {
                standardDeviation = Number(sigmaNumber.getValue());
                if (standardDeviation <= 0) return ErrorValueObject.create(ErrorType.NUM);
            }
            if (!Number.isFinite(standardDeviation)) return ErrorValueObject.create(ErrorType.NUM);
            const standardError = standardDeviation / Math.sqrt(count);
            if (standardError === 0) return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
            const z = (Number(hypothesisNumber.getValue()) - mean) / standardError;
            return normalResult(z, 1, true);
        });
    }

    private _sampleNumbers(sample: FunctionVariantType): number[] | ErrorValueObject {
        if (sample.isReferenceObject() || sample.isArray()) {
            const values: number[] = [];
            let error: ErrorValueObject | undefined;
            (sample as BaseReferenceObject | ArrayValueObject).iterator((cell) => {
                if (cell?.isError()) {
                    error = cell as ErrorValueObject;
                    return false;
                }
                if (cell?.isNumber()) values.push(Number(cell.getValue()));
                return true;
            });
            return error ?? values;
        }
        const value = sample as BaseValueObject;
        if (value.isNull()) return [];
        const scalar = coerceExcelDistributionNumber(value);
        return scalar.isError() ? scalar as ErrorValueObject : [Number(scalar.getValue())];
    }
}

export { ExcelZTest as ZTest };

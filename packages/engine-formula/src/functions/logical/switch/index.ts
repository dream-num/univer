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
import { compareToken } from '../../../basics/token';
import { isLiteralTextMatch } from '../../../engine/utils/compare';
import { getScalarRangeEndpointSelector } from '../../../engine/utils/value-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BaseFunction } from '../../base-function';
import { mapFinancialScalars } from '../../financial/scalar-arguments';
import { resolveSelectionArgument, resolveSelectionPairs, selectionResult } from '../excel-logical';

function switchValuesEqual(expression: BaseValueObject, candidate: BaseValueObject): boolean {
    const left = expression.getValue() ?? 0;
    const right = candidate.getValue() ?? 0;
    if (typeof left === 'string' && typeof right === 'string') return left.toLowerCase() === right.toLowerCase();
    if (typeof left === 'number' && typeof right === 'number') return left === right || left.toPrecision(15) === right.toPrecision(15);
    return left === right;
}

export class Switch extends BaseFunction {
    override minParams = 3;

    override preservesReferenceInRangeEndpointArgument(argumentIndex: number, argumentCount: number): boolean {
        return argumentIndex > 0 && (argumentIndex % 2 === 0 || argumentIndex === argumentCount - 1);
    }

    override calculateReferenceEndpoint(params: FunctionVariantType[]) {
        if (params.length < 3) {
            return ErrorValueObject.create(ErrorType.NA);
        }
        const expression = getScalarRangeEndpointSelector(params[0]);
        if (expression.isError()) {
            return expression;
        }
        for (let index = 1; index + 1 < params.length; index += 2) {
            const candidate = getScalarRangeEndpointSelector(params[index]);
            if (candidate.isError()) {
                return candidate;
            }
            if (expression.isString() !== candidate.isString() || expression.isBoolean() !== candidate.isBoolean()) {
                continue;
            }
            const matches = expression.isString()
                ? isLiteralTextMatch(String(expression.getValue()), String(candidate.getValue()))
                : expression.compare(candidate, compareToken.EQUALS).getValue();
            if (matches) {
                return params[index + 1];
            }
        }
        return params.length % 2 === 0 ? params[params.length - 1] : ErrorValueObject.create(ErrorType.NA);
    }

    override maxParams = 255;
    override needsReferenceObject = true;

    override calculate(...input: FunctionVariantType[]): BaseValueObject {
        const expression = resolveSelectionArgument(input[0]);
        const args = resolveSelectionPairs(input.slice(1));
        const pairEnd = args.length - (args.length % 2);
        if (!expression.isArray()) {
            if (expression.isError()) return expression;
            for (let index = 0; index < pairEnd; index += 2) {
                const candidate = args[index] as BaseValueObject;
                if (candidate.isArray()) break;
                if (candidate.isError()) return candidate;
                if (switchValuesEqual(expression, candidate)) return selectionResult(args[index + 1]);
                if (index + 2 === pairEnd) return this._fallback(args, pairEnd);
            }
        }
        const values = [expression, ...args.map(resolveSelectionArgument)];
        return mapFinancialScalars(values, ([expression, ...pairs]) => {
            if (expression.isError()) return expression;
            for (let index = 0; index < pairEnd; index += 2) {
                const candidate = pairs[index];
                if (candidate.isError()) return candidate;
                if (switchValuesEqual(expression, candidate)) return selectionResult(pairs[index + 1]);
            }
            return this._fallback(pairs, pairEnd);
        });
    }

    private _fallback(args: FunctionVariantType[], pairEnd: number): BaseValueObject {
        return pairEnd < args.length ? selectionResult(args[pairEnd]) : ErrorValueObject.create(ErrorType.NA);
    }
}

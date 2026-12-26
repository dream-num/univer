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
import { getScalarRangeEndpointSelector } from '../../../engine/utils/value-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BaseFunction } from '../../base-function';
import { mapFinancialScalars } from '../../financial/scalar-arguments';
import { booleanText, resolveSelectionArgument, resolveSelectionPairs, selectionResult } from '../excel-logical';

function conditionValue(condition: BaseValueObject): boolean | BaseValueObject {
    if (condition.isError()) return condition;
    if (condition.isNumber() || condition.isBoolean() || condition.isNull()) return Boolean(condition.getValue());
    return booleanText(condition) ?? ErrorValueObject.create(ErrorType.VALUE);
}

export class Ifs extends BaseFunction {
    override minParams = 2;

    override preservesReferenceInRangeEndpointArgument(argumentIndex: number): boolean {
        return argumentIndex % 2 === 1;
    }

    override calculateReferenceEndpoint(params: FunctionVariantType[]) {
        if (params.length < 2 || params.length % 2 !== 0) {
            return ErrorValueObject.create(ErrorType.NA);
        }
        for (let index = 0; index < params.length; index += 2) {
            const condition = this._matchesCondition(getScalarRangeEndpointSelector(params[index]));
            if (typeof condition !== 'boolean') {
                return condition;
            }
            if (condition) {
                return params[index + 1];
            }
        }
        return ErrorValueObject.create(ErrorType.NA);
    }

    private _matchesCondition(condition: BaseValueObject): boolean | BaseValueObject {
        if (condition.isError()) {
            return condition;
        }
        if (condition.isNull()) {
            return false;
        }
        const value = condition.getValue();
        if (condition.isString()) {
            const logical = String(value).toLocaleUpperCase();
            if (logical === 'TRUE' || logical === 'FALSE') {
                return logical === 'TRUE';
            }
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        return Boolean(+value);
    }

    override maxParams = 254;
    override needsReferenceObject = true;

    override calculate(...input: FunctionVariantType[]): BaseValueObject {
        if (input.length % 2 !== 0) return ErrorValueObject.create(ErrorType.NA);
        const pairs = resolveSelectionPairs(input);
        for (let index = 0; index < pairs.length; index += 2) {
            const test = pairs[index] as BaseValueObject;
            if (test.isArray()) {
                return mapFinancialScalars(pairs.map(resolveSelectionArgument), (cells) => this._select(cells));
            }
            const condition = conditionValue(test);
            if (condition === true) return selectionResult(pairs[index + 1]);
            if (condition !== false) return condition;
        }
        return ErrorValueObject.create(ErrorType.NA);
    }

    private _select(pairs: BaseValueObject[]): BaseValueObject {
        for (let index = 0; index < pairs.length; index += 2) {
            const condition = conditionValue(pairs[index]);
            if (condition === true) return selectionResult(pairs[index + 1]);
            if (condition !== false) return condition;
        }
        return ErrorValueObject.create(ErrorType.NA);
    }
}

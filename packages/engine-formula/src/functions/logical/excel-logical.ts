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
import { BooleanValueObject, NullValueObject, NumberValueObject } from '../../engine/value-object/primitive-object';

export function booleanText(value: BaseValueObject): boolean | undefined {
    if (!value.isString()) return;
    const text = String(value.getValue()).toUpperCase();
    if (text === 'TRUE') return true;
    if (text === 'FALSE') return false;
}

export function convertDirectArgument(value: BaseValueObject): BaseValueObject {
    if (value instanceof NullValueObject && value.isOmitted()) return BooleanValueObject.create(false);
    const bool = booleanText(value);
    return bool === undefined ? value : BooleanValueObject.create(bool);
}

export function resolveSelectionArgument(arg: FunctionVariantType): BaseValueObject {
    if (arg.isReferenceObject()) {
        const array = (arg as BaseReferenceObject).toArrayValueObject();
        return array.getRowCount() === 1 && array.getColumnCount() === 1 ? array.getFirstCell() : array;
    }
    if (arg.isArray()) {
        const array = arg as ArrayValueObject;
        if (array.getCalculationCache()?.probingArrayReads && array.getRowCount() === 1 && array.getColumnCount() === 1) {
            // A scalar expression can carry its pending read in a one-cell array.
            return array.getFirstCell();
        }
    }
    return arg as BaseValueObject;
}

// IFS and SWITCH evaluate expressions and tests even after the first match.
// Only a reference in a result position (including SWITCH's default) can wait.
export function resolveSelectionPairs(pairs: FunctionVariantType[]): FunctionVariantType[] {
    return pairs.map((arg, index) => {
        const isTest = index % 2 === 0 && index + 1 < pairs.length;
        if (!isTest && arg.isReferenceObject()) {
            return arg;
        }
        return resolveSelectionArgument(arg);
    });
}

export function selectionResult(argument: FunctionVariantType): BaseValueObject {
    const value = resolveSelectionArgument(argument);
    if (value.isArray()) return (value as ArrayValueObject).mapValue(selectionResult);
    return value.isNull() ? NumberValueObject.create(0) : value;
}

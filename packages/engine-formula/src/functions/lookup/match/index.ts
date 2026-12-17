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
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import type { CompareValues, ILookupVector } from '../excel-match';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { mapFinancialScalars } from '../../financial/scalar-arguments';
import { asVector, createComparison, exactPosition, probe, result, valueRank } from '../excel-match';

function readArgument(argument: FunctionVariantType, keepShape = false): BaseValueObject {
    if (!argument.isReferenceObject()) return argument as BaseValueObject;
    const reference = argument as BaseReferenceObject;
    return !keepShape && !reference.isMultiArea() && reference.getRowCount() === 1 && reference.getColumnCount() === 1
        ? reference.getFirstCell()
        : reference.toArrayValueObject();
}

// Materializing the entire OFFSET span here would mark cells beyond the
// first match as reads, even when the search never reaches them.
function getCycleLookupVector(input: FunctionVariantType): ILookupVector | undefined {
    if (!input.isReferenceObject()) return;
    const reference = input as BaseReferenceObject;
    if (!reference.getCalculationCache()?.probingInheritedOffset || reference.isMultiArea()) return;

    const { startRow, startColumn, endRow, endColumn } = reference.getRangePosition();
    const horizontal = startRow === endRow;
    if (!horizontal && startColumn !== endColumn) return;
    return {
        length: horizontal ? endColumn - startColumn + 1 : endRow - startRow + 1,
        at: (index) => horizontal
            ? reference.getCellByPosition(startRow, startColumn + index)
            : reference.getCellByPosition(startRow + index, startColumn),
    };
}

function legacyApproximate(vector: ILookupVector, key: BaseValueObject, descending: boolean, compare: CompareValues): number | undefined {
    const rank = valueRank(key);
    const { at, length } = vector;
    const comparable = (index: number) => valueRank(at(index)) === rank;
    let found: number | undefined;
    if (descending) {
        for (let index = 0; index < length; index++) {
            if (!comparable(index)) continue;
            const order = compare(at(index), key);
            if (order < 0) break;
            if (order === 0) return index;
            found = index;
        }
        return found;
    }

    let first = 0;
    let end = length;
    while (first < end) {
        const index = probe(first, end, comparable);
        if (index === undefined) break;
        const order = compare(at(index), key);
        if (order > 0) {
            end = index;
        } else if (order < 0) {
            found = index;
            first = index + 1;
        } else {
            let last = index;
            for (let position = index + 1; position < length; position++) {
                if (!comparable(position)) continue;
                if (compare(at(position), key) !== 0) break;
                last = position;
            }
            return last;
        }
    }
    return found;
}

export class Match extends BaseFunction {
    override minParams = 2;
    override maxParams = 3;
    override needsReferenceObject = true;
    override lazyIfReferenceArrayArgumentIndexes = [1];

    override calculate(keyInput: FunctionVariantType, sourceInput: FunctionVariantType, modeInput?: FunctionVariantType): BaseValueObject {
        const key = readArgument(keyInput);
        if (key.isError()) return key;
        let vector = getCycleLookupVector(sourceInput);
        if (!vector) {
            const source = readArgument(sourceInput, true);
            if (source.isError()) return source;
            vector = asVector(source, false);
            if (!vector) return ErrorValueObject.create(ErrorType.NA);
        }
        const mode = modeInput ? readArgument(modeInput) : NumberValueObject.create(1);
        if (modeInput?.isReferenceObject() && mode.isError()) return ErrorValueObject.create(ErrorType.REF);
        const compare = createComparison();
        return mapFinancialScalars([key, mode], ([lookup, option]) => {
            if (lookup.isError()) return lookup;
            if (lookup.isString() && String(lookup.getValue()).length > 255) return ErrorValueObject.create(ErrorType.VALUE);
            const value = lookup.isNull() ? NumberValueObject.create(0) : lookup;
            const type = option.isError() ? option : option.convertToNumberObjectValue();
            if (type.isError()) return type;
            const sign = Number(type.getValue());
            return result(sign === 0 ? exactPosition(vector, value, false, value.isString() && /[~*?]/.test(String(value.getValue()))) : legacyApproximate(vector, value, sign < 0, compare));
        }, key.isArray());
    }
}

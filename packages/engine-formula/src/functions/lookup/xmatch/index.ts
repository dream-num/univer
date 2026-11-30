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
import type { CompareValues, ILookupVector } from '../excel-match.internal';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject, formatValueForFormulaText } from '../../../engine/value-object/base-value-object';
import { NullValueObject, NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { mapFinancialScalars } from '../../financial/scalar-arguments';
import { compileRegex } from '../../text/excel-regex.internal';
import { asVector, createComparison, exactPosition, findPosition, probe, result } from '../excel-match.internal';

function binarySearch(vector: ILookupVector, key: BaseValueObject, mode: number, reverse: boolean, compare: CompareValues): number | undefined {
    let first = 0;
    let end = vector.length;
    let exact: number | undefined;
    let smaller: number | undefined;
    let larger: number | undefined;
    const comparable = (index: number) => !vector.at(index).isError();
    while (first < end) {
        const index = probe(first, end, comparable);
        if (index === undefined) break;
        const order = compare(vector.at(index), key);
        if (order < 0) smaller = index;
        else if (order > 0) larger = index;
        else exact = index;
        // Keep searching toward the first ascending or last descending duplicate.
        if (reverse ? order >= 0 : order < 0) first = index + 1;
        else end = index;
    }
    return exact ?? (mode < 0 ? smaller : mode > 0 ? larger : undefined);
}

function nearestPosition(vector: ILookupVector, key: BaseValueObject, mode: number, reverse: boolean, compare: CompareValues): number | undefined {
    let nearest: number | undefined;
    const exact = findPosition(vector.length, reverse, (index) => {
        const candidate = vector.at(index);
        if (candidate.isError()) return false;
        const order = compare(candidate, key);
        if (order === 0) return true;
        if (order * mode > 0 && (nearest === undefined || compare(candidate, vector.at(nearest)) * mode < 0)) nearest = index;
        return false;
    });
    return exact ?? nearest;
}

function matchOption(value: BaseValueObject, fallback: number): number | BaseValueObject {
    if (value instanceof NullValueObject && value.isOmitted()) return fallback;
    const number = value.isError() ? value : value.convertToNumberObjectValue();
    return number.isError() ? number : Math.floor(Number(number.getValue()));
}

export class ExcelXmatch extends BaseFunction {
    override minParams = 2;
    override maxParams = 4;

    override calculate(key: BaseValueObject, source: BaseValueObject, modeInput?: BaseValueObject, searchInput?: BaseValueObject): BaseValueObject {
        if (key.isError()) return key;
        if (source.isError()) return source;
        const vector = asVector(source, true);
        if (!vector) return ErrorValueObject.create(ErrorType.VALUE);
        const compare = createComparison();
        return mapFinancialScalars(
            [key, modeInput ?? NumberValueObject.create(0), searchInput ?? NumberValueObject.create(1)],
            ([lookup, mode, search]) => {
                if (lookup.isError()) return lookup;
                const type = matchOption(mode, 0);
                if (typeof type !== 'number') return type;
                const direction = matchOption(search, 1);
                if (typeof direction !== 'number') return direction;
                if (![-1, 0, 1, 2, 3].includes(type) || ![-2, -1, 1, 2].includes(direction) || (type >= 2 && Math.abs(direction) === 2)) {
                    return ErrorValueObject.create(ErrorType.VALUE);
                }
                const reverse = direction < 0;
                if (type === 3) {
                    const regex = compileRegex(lookup.isNull() ? '' : formatValueForFormulaText(lookup.getValue()), 0, false);
                    if (!regex) return ErrorValueObject.create(ErrorType.VALUE);
                    return result(findPosition(vector.length, reverse, (index) => {
                        const candidate = vector.at(index);
                        return !candidate.isError() && regex.test(candidate.isNull() ? '' : formatValueForFormulaText(candidate.getValue()));
                    }));
                }
                if (Math.abs(direction) === 2) return result(binarySearch(vector, lookup, type, reverse, compare));
                if (type === 0 || type === 2) return result(exactPosition(vector, lookup, reverse, type === 2));
                return result(nearestPosition(vector, lookup, type, reverse, compare));
            }
        );
    }
}

export { ExcelXmatch as Xmatch };

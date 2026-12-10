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

import type { ArrayValueObject } from '../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { ErrorType } from '../../basics/error-type';
import { isMatchWildcard, normalizeTextForComparison } from '../../engine/utils/compare';
import { createEscapedWildcardMatcher } from '../../engine/utils/escaped-wildcard';
import { createSortCompare } from '../../engine/utils/sort-compare';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { NullValueObject, NumberValueObject } from '../../engine/value-object/primitive-object';
import { findIndexedTextPosition } from './exact-lookup-index';

export interface ILookupVector {
    source?: ArrayValueObject;
    length: number;
    at: (index: number) => BaseValueObject;
}

export type CompareValues = (left: BaseValueObject, right: BaseValueObject) => number;

export function asVector(source: BaseValueObject, allowScalar: boolean): ILookupVector | undefined {
    if (!source.isArray()) return allowScalar ? { length: 1, at: () => source } : undefined;
    const array = source as ArrayValueObject;
    const horizontal = array.getRowCount() === 1;
    if (!horizontal && array.getColumnCount() !== 1) return;
    const empty = NullValueObject.create();
    return {
        source: array,
        length: horizontal ? array.getColumnCount() : array.getRowCount(),
        at: (index) => (horizontal ? array.get(0, index) : array.get(index, 0)) ?? empty,
    };
}

export function valueRank(value: BaseValueObject): number {
    if (value.isNumber()) return 0;
    if (value.isString()) return 1;
    if (value.isBoolean()) return 2;
    return value.isNull() ? 3 : 4;
}

export function createComparison(): CompareValues {
    let compareText: ReturnType<typeof createSortCompare> | undefined;
    return (left, right) => {
        const kind = valueRank(left) - valueRank(right);
        if (kind !== 0) return kind;
        if (left.isString()) return (compareText ??= createSortCompare())(String(left.getValue()), String(right.getValue()));
        return left.isNull() ? 0 : Number(left.getValue()) - Number(right.getValue());
    };
}

export function result(position: number | undefined): BaseValueObject {
    return position === undefined ? ErrorValueObject.create(ErrorType.NA) : NumberValueObject.create(position + 1);
}

export function findPosition(length: number, reverse: boolean, matches: (index: number) => boolean): number | undefined {
    for (let offset = 0; offset < length; offset++) {
        const index = reverse ? length - offset - 1 : offset;
        if (matches(index)) return index;
    }
}

export function probe(first: number, end: number, comparable: (index: number) => boolean): number | undefined {
    const middle = first + Math.floor((end - first - 1) / 2);
    for (let index = middle; index < end; index++) {
        if (comparable(index)) return index;
    }
    for (let index = middle - 1; index >= first; index--) {
        if (comparable(index)) return index;
    }
}

export function exactPosition(vector: ILookupVector, key: BaseValueObject, reverse: boolean, wildcard: boolean): number | undefined {
    if (key.isString()) {
        const raw = String(key.getValue());
        if (!reverse && !wildcard && vector.source) {
            const position = findIndexedTextPosition(vector.source, raw, vector.source.getRowCount() === 1);
            if (position !== null) {
                return position;
            }
        }
        if (wildcard && raw.includes('~')) {
            return findEscapedTextPosition(vector.length, vector.at, raw, reverse);
        }
        const text = normalizeTextForComparison(raw);
        return findPosition(vector.length, reverse, (index) => {
            const candidate = vector.at(index);
            if (!candidate.isString()) return false;
            const value = normalizeTextForComparison(String(candidate.getValue()));
            return wildcard ? isMatchWildcard(value, text) : value === text;
        });
    }
    const rank = valueRank(key);
    return findPosition(vector.length, reverse, (index) => {
        const candidate = vector.at(index);
        return valueRank(candidate) === rank && candidate.getValue() === key.getValue();
    });
}

export function findEscapedTextPosition(
    length: number,
    at: (index: number) => BaseValueObject,
    pattern: string,
    reverse: boolean
): number | undefined {
    const matches = createEscapedWildcardMatcher(pattern);
    return findPosition(length, reverse, (index) => {
        const cell = at(index);
        return cell.isString() && matches(String(cell.getValue()));
    });
}

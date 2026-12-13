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
import { createNewArray, expandArrayValueObject } from '../../engine/utils/array-object';
import { isWildcard } from '../../engine/utils/compare';
import { createSortCompare } from '../../engine/utils/sort-compare';
import { isSingleValueObject } from '../../engine/utils/value-object';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { NullValueObject, NumberValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';
import { findIndexedTextPosition } from './exact-lookup-index';
import { findEscapedTextPosition } from './excel-match';

function firstValue(value: BaseValueObject): BaseValueObject {
    return value.isArray() ? (value as ArrayValueObject).getFirstCell() : value;
}

function parseIndex(value: BaseValueObject): number | ErrorValueObject {
    if (value.isError()) {
        return value.getValue() === ErrorType.NA ? Infinity : value as ErrorValueObject;
    }
    const number = value.convertToNumberObjectValue();
    if (number.isError()) return number as ErrorValueObject;
    return Math.floor(Number(number.getValue()));
}

function parseMatchMode(value: BaseValueObject | undefined): boolean | ErrorValueObject {
    if (!value) return true;
    if (value.isError()) return value as ErrorValueObject;
    if (value.isString()) {
        const text = String(value.getValue()).toUpperCase();
        if (text === 'FALSE' || text === 'TRUE') return text === 'TRUE';
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    return !value.isNull() && Boolean(value.getValue());
}

function rank(value: BaseValueObject): number {
    if (value.isNumber()) return 0;
    if (value.isString()) return 1;
    return value.isBoolean() ? 2 : 3;
}

function approximatePosition(
    length: number,
    at: (index: number) => BaseValueObject,
    query: BaseValueObject,
    compare: (left: string, right: string) => number
): number | undefined {
    const queryRank = rank(query);
    let left = 0;
    let right = length;
    let found: number | undefined;
    const order = (item: BaseValueObject): number => {
        const itemRank = rank(item);
        if (itemRank !== queryRank) return itemRank - queryRank;
        return queryRank === 1 ? compare(String(item.getValue()), String(query.getValue())) : Number(item.getValue()) - Number(query.getValue());
    };
    while (left < right) {
        const middle = left + Math.floor((right - left - 1) / 2);
        const item = at(middle);
        const comparison = order(item);
        if (comparison === 0) {
            let last = middle;
            while (last + 1 < length && order(at(last + 1)) === 0) last++;
            return last;
        }
        if (comparison > 0) {
            right = middle;
        } else {
            if (rank(item) === queryRank) found = middle;
            left = middle + 1;
        }
    }
    return found;
}

function exactPosition(
    length: number,
    at: (index: number) => BaseValueObject,
    query: BaseValueObject,
    table: ArrayValueObject,
    horizontal: boolean
): number | undefined {
    if (query.isString()) {
        const text = String(query.getValue());
        if (text.includes('~')) {
            return findEscapedTextPosition(length, at, text, false);
        }
        if (!isWildcard(text)) {
            const position = findIndexedTextPosition(table, text, horizontal);
            if (position !== null) {
                return position;
            }
        }
    }

    const queryRank = rank(query);
    for (let position = 0; position < length; position++) {
        const item = at(position);
        if (rank(item) !== queryRank) continue;
        if (query.isNumber()) {
            if (item.getValue() === query.getValue()) return position;
        } else if (item.isEqual(query).getValue() === true) {
            return position;
        }
    }
}

export abstract class ExcelLegacyLookup extends BaseFunction {
    override minParams = 3;

    override maxParams = 4;

    override lazyIfReferenceArrayArgumentIndexes = [1];

    protected abstract readonly _horizontal: boolean;

    override calculate(lookupValue: BaseValueObject, table: BaseValueObject, resultIndex: BaseValueObject, matchMode?: BaseValueObject): BaseValueObject {
        const key = firstValue(lookupValue);
        if (isSingleValueObject(lookupValue) && key.isError()) return key;
        if (table.isError()) return table;
        if (!table.isArray()) return ErrorValueObject.create(ErrorType.NA);

        const source = table as ArrayValueObject;
        let sortCompare: ReturnType<typeof createSortCompare> | undefined;
        const compare = (left: string, right: string) => (sortCompare ??= createSortCompare())(left, right);
        const index = firstValue(resultIndex);
        const mode = matchMode ? firstValue(matchMode) : undefined;
        const calculate = (value: BaseValueObject, outputIndex: BaseValueObject, flag?: BaseValueObject) =>
            this._lookUp(value, source, outputIndex, flag, compare);
        if (isSingleValueObject(lookupValue) && (!matchMode || isSingleValueObject(matchMode))) {
            if (!resultIndex.isArray() || isSingleValueObject(resultIndex)) return calculate(key, index, mode);
            return this._forArrayOfResultIndices(resultIndex as ArrayValueObject, (cell) => calculate(key, cell, mode));
        }

        const rows = Math.max(lookupValue.isArray() ? (lookupValue as ArrayValueObject).getRowCount() : 1, matchMode?.isArray() ? (matchMode as ArrayValueObject).getRowCount() : 1);
        const columns = Math.max(lookupValue.isArray() ? (lookupValue as ArrayValueObject).getColumnCount() : 1, matchMode?.isArray() ? (matchMode as ArrayValueObject).getColumnCount() : 1);
        const missing = ErrorValueObject.create(ErrorType.NA);
        const keys = expandArrayValueObject(rows, columns, lookupValue, missing);
        const flags = matchMode ? expandArrayValueObject(rows, columns, matchMode, missing) : undefined;
        return keys.mapValue((value, row, column) => calculate(value, index, flags?.get(row, column) ?? undefined));
    }

    private _forArrayOfResultIndices(indices: ArrayValueObject, calculate: (index: BaseValueObject) => BaseValueObject): BaseValueObject {
        const rows = indices.getRowCount();
        const columns = indices.getColumnCount();
        const result: BaseValueObject[][] = [];
        for (let row = 0; row < rows; row++) {
            const values: BaseValueObject[] = [];
            for (let col = 0; col < columns; col++) {
                const value = calculate(indices.get(row, col) ?? NullValueObject.create());
                if (value.isError()) return value;
                values.push(value);
            }
            result.push(values);
        }
        return createNewArray(result, rows, columns);
    }

    private _lookUp(
        key: BaseValueObject,
        table: ArrayValueObject,
        resultIndex: BaseValueObject,
        matchMode: BaseValueObject | undefined,
        compare: (left: string, right: string) => number
    ): BaseValueObject {
        if (key.isError()) return key;
        if (key.isString() && String(key.getValue()).length > 255) return ErrorValueObject.create(ErrorType.VALUE);
        const index = parseIndex(resultIndex);
        if (index instanceof ErrorValueObject) return index;
        const approximate = parseMatchMode(matchMode);
        if (approximate instanceof ErrorValueObject) return approximate;
        const searchAxis = this._horizontal ? table.getColumnCount() : table.getRowCount();
        const at = (position: number) => (this._horizontal ? table.get(0, position) : table.get(position, 0)) ?? NullValueObject.create();
        const value = key.isNull() ? NumberValueObject.create(0) : key;
        const position = approximate
            ? approximatePosition(searchAxis, at, value, compare)
            : exactPosition(searchAxis, at, value, table, this._horizontal);
        if (position === undefined) return ErrorValueObject.create(ErrorType.NA);
        if (index < 1) return ErrorValueObject.create(ErrorType.VALUE);
        if (index > (this._horizontal ? table.getRowCount() : table.getColumnCount())) {
            return ErrorValueObject.create(ErrorType.REF);
        }
        const result = this._horizontal ? table.get(index - 1, position) : table.get(position, index - 1);
        return !result || result.isNull() ? NumberValueObject.create(0) : result;
    }
}

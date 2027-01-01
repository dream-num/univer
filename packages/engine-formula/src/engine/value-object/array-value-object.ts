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

import type { Nullable } from '@univerjs/core';
import { DateSystem, isRealNum } from '@univerjs/core';
import type { ColumnValueIndex, RowInterval } from '../../basics/inverted-index-cache';
import type { FormulaCalculationCache } from '../../services/formula-cache.service';
import type { callbackMapFnType, IArrayValueObject } from './base-value-object';
import { reverseCompareOperator } from '../../basics/calculate';
import { BooleanValue } from '../../basics/common';
import { ERROR_TYPE_SET, ErrorType } from '../../basics/error-type';
import { UNGROUPED_VALUE_KEY } from '../../basics/inverted-index-cache';
import { regexTestArrayValue } from '../../basics/regex';
import { compareToken } from '../../basics/token';
import {
    ArrayBinarySearchType,
    ArrayOrderSearchType,
    compareLiteralStrings,
    getCompare,
    isLiteralTextMatch,
    isWildcard,
    normalizeTextForComparison,
} from '../utils/compare';
import { stringIsNumberPattern } from '../utils/numfmt-kit';
import { arithmeticOperandError, BaseValueObject, ErrorValueObject } from './base-value-object';
import {
    BooleanValueObject,
    createBooleanValueObjectByRawValue,
    createNumberValueObjectByRawValue,
    createStringValueObjectByRawValue,
    getLastNumberWrite,
    NullValueObject,
    numberChangedSince,
    NumberValueObject,
    StringValueObject,
} from './primitive-object';

function containsIndexedRow(intervals: RowInterval[], row: number): boolean {
    let low = 0;
    let high = intervals.length - 1;
    while (low <= high) {
        const middle = Math.floor((low + high) / 2);
        const [start, end] = intervals[middle];
        if (row < start) {
            high = middle - 1;
        } else if (row > end) {
            low = middle + 1;
        } else {
            return true;
        }
    }
    return false;
}

enum BatchOperatorType {
    MINUS,
    PLUS,
    MULTIPLY,
    DIVIDED,
    MOD,
    COMPARE,
    CONCATENATE_FRONT,
    CONCATENATE_BACK,
    POW,
    ROUND,
    FLOOR,
    CEIL,
    ATAN2,
}

const NUMERIC_BATCH_OPERATORS = new Set([
    BatchOperatorType.PLUS,
    BatchOperatorType.MINUS,
    BatchOperatorType.MULTIPLY,
    BatchOperatorType.DIVIDED,
    BatchOperatorType.POW,
]);

const compareFormulaArray = Symbol('compareFormulaArray');
export const rangeCacheIdentity = Symbol('rangeCacheIdentity');
export const worksheetComparisonIndex = Symbol('worksheetComparisonIndex');
export const createOwnedArray = Symbol('createOwnedArray');

// Only the first unfinished precedent matters. The cycle resolver retries the
// formula after resolving it, and the next selected cell can then be different.
export function deferCycleValue(
    cache: FormulaCalculationCache,
    values: Nullable<BaseValueObject>[][],
    row: number,
    column: number,
    read: () => void
) {
    let value = values[row][column];
    Object.defineProperty(values[row], column, {
        enumerable: true,
        configurable: true,
        get: () => {
            if (cache.deferCycleRead) {
                cache.deferCycleRead(row, column, read);
            } else {
                read();
            }
            return value;
        },
        set: (next: Nullable<BaseValueObject>) => {
            value = next;
        },
    });
}

export function coversArrayPosition(array: ArrayValueObject, row: number, column: number) {
    return (array.getRowCount() === 1 || row < array.getRowCount()) &&
        (array.getColumnCount() === 1 || column < array.getColumnCount());
}

export function broadcastValue(array: ArrayValueObject, row: number, column: number) {
    return array.getValueOrDefault(array.getRowCount() === 1 ? 0 : row, array.getColumnCount() === 1 ? 0 : column);
}

// Keep pending reads attached to each output position through element-wise
// transforms. An outer INDEX or TAKE can discard part of the transformed array.
export function mapCycleValues<T extends Nullable<BaseValueObject>>(
    cache: FormulaCalculationCache,
    rows: number,
    columns: number,
    calculate: (row: number, column: number) => T
) {
    const result: T[][] = [];
    const previous = cache.deferCycleRead;
    let pending: (() => void) | undefined;
    cache.deferCycleRead = (_row, _column, read) => {
        pending ??= read;
    };
    try {
        for (let r = 0; r < rows; r++) {
            result[r] = [];
            for (let c = 0; c < columns; c++) {
                result[r][c] = calculate(r, c);
                if (pending) {
                    deferCycleValue(cache, result, r, c, pending);
                    pending = undefined;
                }
            }
        }
        return result;
    } finally {
        cache.deferCycleRead = previous;
    }
}

export function compareFormulaValues(left: BaseValueObject, right: BaseValueObject, operator: compareToken): BaseValueObject {
    if (left instanceof ArrayValueObject && left.compare === ArrayValueObject.prototype.compare) {
        return left[compareFormulaArray](right, operator);
    }
    if (right instanceof ArrayValueObject && right.compare === ArrayValueObject.prototype.compare &&
        (left.compare === NumberValueObject.prototype.compare || left.compare === StringValueObject.prototype.compare ||
            left.compare === BooleanValueObject.prototype.compare || left.compare === NullValueObject.prototype.compare)) {
        return right[compareFormulaArray](left, reverseCompareOperator(operator));
    }
    return compareFormulaScalars(left, right, operator);
}

function compareFormulaScalars(left: BaseValueObject, right: BaseValueObject, operator: compareToken) {
    if (right.isString() && (left.compare === StringValueObject.prototype.compare || left.compare === NullValueObject.prototype.compare)) {
        const text = left.isNull() ? '' : normalizeTextForComparison(String(left.getValue()));
        return BooleanValueObject.create(compareLiteralStrings(text, normalizeTextForComparison(String(right.getValue())), operator));
    }
    return left.compare(right, operator);
}

function evaluateScalarOperator(
    left: Nullable<BaseValueObject>,
    right: Nullable<BaseValueObject>,
    operation: BatchOperatorType,
    operator?: compareToken,
    isCaseSensitive?: boolean,
    literalText?: boolean
): BaseValueObject {
    if (!left || !right) {
        return ErrorValueObject.create(ErrorType.NA);
    }
    if (left.isError()) {
        return left;
    }
    if (right.isError()) {
        return NUMERIC_BATCH_OPERATORS.has(operation) ? arithmeticOperandError(left) ?? right : right;
    }
    switch (operation) {
        case BatchOperatorType.COMPARE:
            if (!operator) return ErrorValueObject.create(ErrorType.VALUE);
            return literalText ? compareFormulaScalars(left, right, operator) : left.compare(right, operator, isCaseSensitive);
        case BatchOperatorType.PLUS:
            return left.plus(right);
        case BatchOperatorType.MINUS:
            return left.minus(right);
        case BatchOperatorType.MULTIPLY:
            return left.multiply(right);
        case BatchOperatorType.DIVIDED:
            return left.divided(right);
        case BatchOperatorType.MOD:
            return left.mod(right);
        case BatchOperatorType.CONCATENATE_FRONT:
            return left.concatenateFront(right);
        case BatchOperatorType.CONCATENATE_BACK:
            return left.concatenateBack(right);
        case BatchOperatorType.POW:
            return left.pow(right);
        case BatchOperatorType.ROUND:
            return left.round(right);
        case BatchOperatorType.FLOOR:
            return left.floor(right);
        case BatchOperatorType.ATAN2:
            return left.atan2(right);
        case BatchOperatorType.CEIL:
            return left.ceil(right);
    }
}

enum ArrayCalculateType {
    PRODUCT,
    ROW,
    COLUMN,
    SINGLE,
}

/** Literal text order: case-insensitive, and ? and * are ordinary characters rather than wildcards. */
function compareTextOrder(left: string, right: string): number {
    const leftText = normalizeTextForComparison(left);
    const rightText = normalizeTextForComparison(right);

    if (leftText === rightText) {
        return 0;
    }

    return leftText.localeCompare(rightText) < 0 ? -1 : 1;
}

/**
 * Order two values for the next smaller or larger item that XLOOKUP and XMATCH match modes -1
 * and 1 fall back to. Text compares as text, so ? and * inside an array item are ordinary
 * characters, and the other types keep the order of the value objects.
 */
function compareOrderValues(left: BaseValueObject, right: BaseValueObject): number {
    if (left.isString() && right.isString()) {
        return compareTextOrder(String(left.getValue()), String(right.getValue()));
    }

    if (left.isEqual(right).getValue() === true) {
        return 0;
    }

    if (left.isLessThan(right).getValue() === true) {
        return -1;
    }

    if (left.isGreaterThan(right).getValue() === true) {
        return 1;
    }

    return 0;
}

export function transformToValueObject(
    array: Array<Array<number | string | boolean | null>> = [],
    isIgnoreNumberPattern: boolean = false,
    dateSystem?: DateSystem
) {
    const arrayValueList: BaseValueObject[][] = [];

    for (let r = 0; r < array.length; r++) {
        const row = array[r];

        if (arrayValueList[r] == null) {
            arrayValueList[r] = [];
        }

        for (let c = 0; c < row.length; c++) {
            const cell = row[c];

            arrayValueList[r][c] = ValueObjectFactory.create(cell, isIgnoreNumberPattern, dateSystem);
        }
    }

    return arrayValueList;
}

export function transformToValue(array: Nullable<BaseValueObject>[][] = []) {
    const arrayValueList: Array<Array<string | number | boolean | null>> = [];

    for (let r = 0; r < array.length; r++) {
        const row = array[r] ?? [];

        if (arrayValueList[r] == null) {
            arrayValueList[r] = [];
        }

        for (let c = 0; c < row.length; c++) {
            const cell = row[c];

            if (cell == null) {
                arrayValueList[r][c] = null;
            } else if (cell.isError()) {
                arrayValueList[r][c] = (cell as ErrorValueObject).getErrorType();
            } else {
                arrayValueList[r][c] = (cell as BaseValueObject).getValue();
            }
        }
    }

    return arrayValueList;
}

export class ArrayValueObject extends BaseValueObject {
    private _calculationCache: FormulaCalculationCache | undefined;

    withCalculationCache(cache: FormulaCalculationCache | undefined): this {
        if (this._calculationCache && cache !== this._calculationCache) this._clearCache();
        this._calculationCache = cache;
        return this;
    }

    getCalculationCache() {
        return this._calculationCache;
    }

    /**
     * Create an array value object based on the string or IArrayValueObject data.
     * @param rawValue
     * @returns
     */
    static create(rawValue: string | IArrayValueObject, dateSystem?: DateSystem) {
        return new ArrayValueObject(rawValue, dateSystem);
    }

    static [createOwnedArray](data: IArrayValueObject, dateSystem?: DateSystem) {
        const array = new ArrayValueObject(data, dateSystem);
        array._matrixExposed = false;
        array._canReadWorksheetIndex = data.useInvertedIndexCache === true;
        if (array._canReadWorksheetIndex && getLastNumberWrite().version !== 0) {
            array._checkedNumberVersion = getLastNumberWrite().version;
        }
        return array;
    }

    /**
     * Create an array value object based on the array data.
     * @param array
     * @returns
     */
    static createByArray(array: Array<Array<number | string | boolean | null>>) {
        const calculateValueList = transformToValueObject(array);
        const arrayValueObjectData: IArrayValueObject = {
            calculateValueList,
            rowCount: array.length,
            columnCount: array[0].length || 0,
            unitId: '',
            sheetId: '',
            row: -1,
            column: -1,
        };

        return ArrayValueObject[createOwnedArray](arrayValueObjectData);
    }

    private _values: Nullable<BaseValueObject>[][] = [];

    private _matrixExposed = false;

    // Only an unmodified, engine-owned worksheet snapshot shares the coordinate index.
    private _canReadWorksheetIndex = false;

    private _rangeCacheIdentity?: object;
    declare private _checkedNumberVersion?: number;
    declare private _unrelatedWriters?: WeakSet<object>;

    [rangeCacheIdentity]() {
        // A caller holding the raw matrix can edit it without going through set().
        if (!this._matrixExposed) {
            this._checkSharedNumberWrites();
            return this._rangeCacheIdentity ??= {};
        }
    }

    private _rowCount: number = -1;

    private _columnCount: number = -1;

    private _unitId: string = '';

    private _sheetId: string = '';

    private _currentRow: number = -1;

    private _currentColumn: number = -1;

    private _useInvertedIndexCache: boolean = false;

    private _legacyImplicitForAggregate: boolean = false;

    private _sliceCache = new Map<string, ArrayValueObject>();

    private _flattenCache: Nullable<ArrayValueObject>;

    /**
     * The default value of the array, null values in comparison results support setting to false
     */
    private _defaultValue: Nullable<BaseValueObject>;

    private _flattenPosition: Nullable<{
        stringArray: BaseValueObject[];
        stringPosition: number[];
        numberArray: BaseValueObject[];
        numberPosition: number[];
    }>;

    constructor(rawValue: string | IArrayValueObject, dateSystem?: DateSystem) {
        super(dateSystem);

        this._values = this._formatValue(rawValue, dateSystem);
        // A public matrix input is already a writable alias, even before getArrayValue().
        this._matrixExposed = typeof rawValue !== 'string';
    }

    override dispose(): void {
        // this._values.forEach((cells) => {
        //     cells.forEach((cell) => {
        //         cell?.dispose();
        //     });
        // });

        this._calculationCache = undefined;
        this._values = [];

        this._defaultValue = null;
        this._matrixExposed = false;

        this._flattenPosition = null;

        this._clearCache();
    }

    clone() {
        return this.map((o) => {
            return o;
        }) as ArrayValueObject;
    }

    getRowCount() {
        return this._rowCount;
    }

    setRowCount(rowCount: number) {
        if (rowCount === this._rowCount) return;
        this._clearCache();
        if (this._defaultValue && rowCount >= 0) {
            if (rowCount < this._values.length) {
                this._values.length = rowCount;
            } else if (this._matrixExposed) {
                for (let r = this._rowCount; r < rowCount; r++) {
                    this._values[r] = new Array(this._columnCount).fill(this._defaultValue);
                }
            }
        }
        this._rowCount = rowCount;
    }

    getColumnCount() {
        return this._columnCount;
    }

    setColumnCount(columnCount: number) {
        if (columnCount === this._columnCount) return;
        this._clearCache();
        if (this._defaultValue && columnCount >= 0) {
            if (columnCount < this._columnCount) {
                this._values.forEach((row) => {
                    if (row && row.length > columnCount) row.length = columnCount;
                });
            } else if (this._matrixExposed) {
                for (let r = 0; r < this._rowCount; r++) {
                    const row = this._values[r] ??= new Array(this._columnCount).fill(null);
                    row.length = columnCount;
                    row.fill(this._defaultValue, this._columnCount);
                }
            }
        }
        this._columnCount = columnCount;
    }

    setCurrent(row: number, column: number) {
        if (row !== this._currentRow || column !== this._currentColumn) this._clearCache();
        this._currentRow = row;
        this._currentColumn = column;
    }

    setUnitId(unitId: string) {
        if (unitId !== this._unitId) this._clearCache();
        this._unitId = unitId;
    }

    getUnitId() {
        return this._unitId;
    }

    setSheetId(sheetId: string) {
        if (sheetId !== this._sheetId) this._clearCache();
        this._sheetId = sheetId;
    }

    getSheetId() {
        return this._sheetId;
    }

    getCurrentRow() {
        return this._currentRow;
    }

    getCurrentColumn() {
        return this._currentColumn;
    }

    usesInvertedIndexCache() {
        return this._useInvertedIndexCache && this._calculationCache != null && !this._calculationCache.closed;
    }

    [worksheetComparisonIndex]() {
        if (this._canReadWorksheetIndex && this.usesInvertedIndexCache()) {
            this._checkSharedNumberWrites();
            if (this._canReadWorksheetIndex) return this._calculationCache!.invertedIndex;
        }
    }

    private _checkSharedNumberWrites() {
        const previous = this._checkedNumberVersion ?? 0;
        const writer = getLastNumberWrite();
        if (previous === writer.version) return;
        this._checkedNumberVersion = writer.version;
        if (!this._canReadWorksheetIndex && !this._rangeCacheIdentity) return;
        // An intervening write to another cell requires checking all changes since the last lookup.
        if (writer.since <= previous + 1 && this._unrelatedWriters?.has(writer)) return;
        if (this._containsChangedNumber(previous)) {
            this._canReadWorksheetIndex = false;
            this._rangeCacheIdentity = undefined;
        } else {
            (this._unrelatedWriters ??= new WeakSet()).add(writer);
        }
    }

    private _containsChangedNumber(version: number) {
        if (numberChangedSince(this._defaultValue, version)) return true;
        for (const row of this._values) {
            if (!row) continue;
            for (const cell of row) {
                if (numberChangedSince(cell, version)) return true;
            }
        }
        return false;
    }

    usesLegacyImplicitForAggregate() {
        return this._legacyImplicitForAggregate;
    }

    setLegacyImplicitForAggregate(value: boolean) {
        this._legacyImplicitForAggregate = value;
    }

    private _fillMissingValues(fallback = this._defaultValue) {
        if (!this._defaultValue) {
            return;
        }
        for (let r = 0; r < this._rowCount; r++) {
            const row = this._values[r] ??= new Array(this._columnCount);
            for (let c = 0; c < this._columnCount; c++) {
                row[c] ??= fallback;
            }
        }
    }

    override getArrayValue() {
        if (!this._matrixExposed) {
            this._fillMissingValues();
            // Callers can mutate the returned matrix after a subsequent slice or flatten.
            this._clearCache();
            this._matrixExposed = true;
        }
        return this._values;
    }

    override setArrayValue(value: BaseValueObject[][]) {
        this._clearCache();
        this._matrixExposed = true;
        this._values = value;
    }

    override isArray() {
        return true;
    }

    setDefaultValue(value: Nullable<BaseValueObject>) {
        if (value === this._defaultValue) return;
        // Keep the declared shape when clearing the fallback on a sparse result.
        if (value == null) this._fillMissingValues(null);
        this._clearCache();
        this._defaultValue = value;
    }

    get(row: number, column: number) {
        return this._values[row]?.[column] ?? this._defaultValue ?? null;
    }

    getRealValue(row: number, column: number) {
        return this._values[row]?.[column] ?? null;
    }

    getValueOrDefault(row: number, column: number) {
        return this.get(row, column);
    }

    set(row: number, column: number, value: Nullable<BaseValueObject>) {
        if (row < 0 || column < 0 || row >= this._rowCount || column >= this._columnCount) {
            console.error('Exceeding array bounds.');
            return;
        }

        this._clearCache();

        (this._values[row] ??= [])[column] = value;
    }

    getRangePosition() {
        const startRow = 0;
        const rowCount = this.getRowCount();
        const startColumn = 0;
        const columnCount = this.getColumnCount();

        return {
            startRow,
            endRow: rowCount - 1,
            startColumn,
            endColumn: columnCount - 1,
        };
    }

    iterator(
        callback: (valueObject: Nullable<BaseValueObject>, rowIndex: number, columnIndex: number) => Nullable<boolean>
    ) {
        const { startRow, endRow, startColumn, endColumn } = this.getRangePosition();

        const fallback = this._defaultValue ?? null;

        for (let r = startRow; r <= endRow; r++) {
            const row = this._values[r];
            for (let c = startColumn; c <= endColumn; c++) {
                if (callback(row?.[c] ?? fallback, r, c) === false) {
                    return;
                }
            }
        }
    }

    iteratorReverse(
        callback: (valueObject: Nullable<BaseValueObject>, rowIndex: number, columnIndex: number) => Nullable<boolean>
    ) {
        const { startRow, endRow, startColumn, endColumn } = this.getRangePosition();

        const fallback = this._defaultValue ?? null;

        for (let r = endRow; r >= startRow; r--) {
            const row = this._values[r];
            for (let c = endColumn; c >= startColumn; c--) {
                if (callback(row?.[c] ?? fallback, r, c) === false) {
                    return;
                }
            }
        }
    }

    getLastTruePosition() {
        let rangeSingle: Nullable<{ row: number; column: number }>;

        this.iteratorReverse((value, rowIndex, columnIndex) => {
            if (value?.isBoolean() && (value as BaseValueObject).getValue() === true) {
                rangeSingle = {
                    row: rowIndex,
                    column: columnIndex,
                };

                return false;
            }
        });

        return rangeSingle;
    }

    getFirstTruePosition() {
        let rangeSingle: Nullable<{ row: number; column: number }>;

        this.iterator((value, rowIndex, columnIndex) => {
            if (value?.isBoolean() && (value as BaseValueObject).getValue() === true) {
                rangeSingle = {
                    row: rowIndex,
                    column: columnIndex,
                };

                return false;
            }
        });

        return rangeSingle;
    }

    getFirstCell() {
        const { startRow, startColumn } = this.getRangePosition();
        return this.get(startRow, startColumn) || this._defaultValue || NullValueObject.create();
    }

    getLastCell() {
        const { endRow, endColumn } = this.getRangePosition();
        return this.get(endRow, endColumn) || this._defaultValue || NullValueObject.create();
    }

    /**
     * Referring to matrix calculations,
     * extract the matching values from a true/false matrix based on parameters and store them in a two-dimensional array.
     * implement x[x<10]
     * https://numpy.org/doc/stable/user/basics.indexing.html
     * @param takeArray
     */
    pick(takeArray: ArrayValueObject) {
        const newValue = this.pickRaw(takeArray);

        return this._createNewArray(newValue, 1, newValue[0].length);
    }

    pickRaw(takeArray: ArrayValueObject) {
        const takeArrayRowCount = takeArray.getRowCount();
        const takeArrayColumnCount = takeArray.getColumnCount();

        if (takeArrayRowCount !== this._rowCount || takeArrayColumnCount !== this._columnCount) {
            return [[NullValueObject.create()]];
        }

        const newValue: Nullable<BaseValueObject>[][] = [];

        newValue[0] = [];

        for (let r = 0; r < takeArrayRowCount; r++) {
            for (let c = 0; c < takeArrayColumnCount; c++) {
                const takeCell = takeArray.get(r, c);

                if (takeCell == null || takeCell.isError()) {
                    continue;
                }

                if ((takeCell as BaseValueObject).getValue() === true) {
                    const value = this.get(r, c);
                    newValue[0].push(value);
                }
            }
        }

        return newValue;
    }

    /**
     * Flatten a 2D array.
     * https://numpy.org/doc/stable/reference/generated/numpy.chararray.flatten.html#numpy.chararray.flatten
     */
    flatten() {
        if (!this._matrixExposed && this._flattenCache != null) {
            return this._flattenCache;
        }

        const newValue: Nullable<BaseValueObject>[][] = [];
        newValue[0] = [];
        for (let r = 0; r < this._rowCount; r++) {
            for (let c = 0; c < this._columnCount; c++) {
                const value = this.get(r, c);

                newValue[0].push(value);
            }
        }

        const arrayV = this._createNewArray(newValue, 1, newValue[0].length);

        arrayV.setDefaultValue(this._defaultValue);

        if (!this._matrixExposed) this._flattenCache = arrayV;

        return arrayV;
    }

    /**
     * Flatten a 2D array.
     * In Excel, errors and blank cells are ignored, which results in a binary search that cannot strictly adhere to the number of cells.
     */
    flattenPosition() {
        if (!this._matrixExposed && this._flattenPosition != null) {
            return this._flattenPosition;
        }

        const stringValue: BaseValueObject[] = [];
        const numberValue: BaseValueObject[] = [];
        const stringPosition: number[] = [];
        const numberPosition: number[] = [];
        let index = 0;
        for (let r = 0; r < this._rowCount; r++) {
            for (let c = 0; c < this._columnCount; c++) {
                const value = this.get(r, c);

                if (value == null || value.isError() || value.isNull()) {
                    index++;
                    continue;
                }

                if (value.isString()) {
                    stringValue.push(value);
                    stringPosition.push(index++);
                } else {
                    numberValue.push(value);
                    numberPosition.push(index++);
                }
            }
        }

        // const stringArray = this._createNewArray(stringValue, 1, stringValue[0].length);
        // const numberArray = this._createNewArray(numberValue, 1, numberValue[0].length);

        const result = {
            stringArray: stringValue,
            numberArray: numberValue,
            stringPosition,
            numberPosition,
        };

        if (!this._matrixExposed) this._flattenPosition = result;

        return result;
    }

    private _sliceCycleValues(rowStart: number, rowStop: number, rowStep: number, columnStart: number, columnStop: number, columnStep: number) {
        const probe = this._calculationCache;
        if (!probe?.pendingRangeReads || rowStep !== 1 || columnStep !== 1 ||
            rowStart < 0 || rowStart >= rowStop || rowStop > this._rowCount ||
            columnStart < 0 || columnStart >= columnStop || columnStop > this._columnCount) {
            return;
        }
        // Preserve reads by output position. Never cache a probe-specific slice.
        const rows = rowStop - rowStart;
        const columns = columnStop - columnStart;
        const values = mapCycleValues(probe, rows, columns, (r, c) => this.get(rowStart + r, columnStart + c) ?? NullValueObject.create());
        const slice = this._createNewArray(values, rows, columns, rowStart + this._currentRow, columnStart + this._currentColumn);
        slice.setDefaultValue(this._defaultValue);
        return slice;
    }

    /**
     * I'm looking to perform slicing operations on 2D arrays, similar to the functionality provided by NumPy.
     * https://numpy.org/doc/stable/user/basics.indexing.html
     * @rowParam start:stop:step
     * @columnParam start:stop:step
     * @param takeArray
     */
    slice(rowParam: Nullable<Array<Nullable<number>>>, columnParam: Nullable<Array<Nullable<number>>>) {
        let rowStart = 0;
        let rowStop = this._rowCount;
        let rowStep = 1;

        let columnStart = 0;
        let columnStop = this._columnCount;
        let columnStep = 1;

        if (rowParam != null) {
            rowStart = rowParam[0] || 0;
            rowStop = rowParam[1] || this._rowCount;
            rowStep = rowParam[2] || 1;
        }

        if (columnParam != null) {
            columnStart = columnParam[0] || 0;
            columnStop = columnParam[1] || this._columnCount;
            columnStep = columnParam[2] || 1;
        }

        if (rowStart >= this._rowCount || columnStart >= this._columnCount) {
            return;
        }

        if (this._calculationCache?.deferCycleSlices) {
            const slice = this._sliceCycleValues(rowStart, rowStop, rowStep, columnStart, columnStop, columnStep);
            if (slice) return slice;
        }

        const cacheKey = `${rowStart}_${rowStop}_${rowStep}_${columnStart}_${columnStop}_${columnStep}`;

        const cache = !this._matrixExposed && this._sliceCache.get(cacheKey);

        if (cache) {
            return cache;
        }

        const result: BaseValueObject[][] = [];

        const array = this._values;

        for (let r = rowStart; r < rowStop; r += rowStep) {
            const row = array[r];
            if (!row && (!this._defaultValue || r < 0 || r >= this._rowCount)) return;
            const selected: BaseValueObject[] = [];
            for (let c = columnStart; c < columnStop; c += columnStep) {
                selected.push(row?.[c] ?? this._defaultValue ?? NullValueObject.create());
            }
            result.push(selected);
        }

        if (result.length === 0 || result[0].length === 0) {
            return;
        }

        /**
         * When iterating, arrayValue will create an inverted index cache for cell reference data.
         * If the array is created by ref, it will hit the cache,
         * but arrays derived from another array will lose the caching ability.
         * Here, based on the slice range, it is determined whether to set row and column to -1;
         * -1 means that caching is not enabled.
         */
        const startRow = rowStep > 1 ? -1 : rowStart + this._currentRow;

        const startColumn = columnStep > 1 ? -1 : columnStart + this._currentColumn;

        const newResultArray = this._createNewArray(result, result.length, result[0].length, startRow, startColumn);

        // Synchronize defaultValue
        newResultArray.setDefaultValue(this._defaultValue);

        if (!this._matrixExposed) {
            this._sliceCache.set(cacheKey, newResultArray);
        }

        return newResultArray;
    }

    sortByRow(index: number) {
        this._fillMissingValues();
        const result: Nullable<BaseValueObject>[][] = this._transposeArray(this._values);

        result.sort(this._sort(index));

        this._clearCache();

        const sorted = this._transposeArray(result);
        if (this._matrixExposed) {
            for (let r = 0; r < sorted.length; r++) {
                this._values[r] = sorted[r];
            }
        } else {
            this._values = sorted;
        }
    }

    sortByColumn(index: number) {
        this._fillMissingValues();
        this._clearCache();
        this._values.sort(this._sort(index));
    }

    transpose() {
        const cache = this._calculationCache;
        const transposeArray = cache?.probingArrayReads
            ? mapCycleValues(cache, this._columnCount, this._rowCount, (r, c) => this.get(c, r))
            : this._transposeArray(this._values);

        const rowCount = this._rowCount;
        const columnCount = this._columnCount;

        const newArray = this._createNewArray(transposeArray, columnCount, rowCount);

        newArray.setDefaultValue(this._defaultValue);
        return newArray;
    }

    /**
     * Due to the inability to effectively utilize the cache,
     * the sequential matching approach is only used for special matches in XLOOKUP and XMATCH.
     * For example, when match_mode is set to 1 and -1 for an exact match. If not found, it returns the next smaller item.
     *
     * With literalText, the exact match and the next smaller or larger fallback read ? and * in a text value as
     * ordinary characters, as XLOOKUP and XMATCH do outside match mode 2. MATCH leaves it off, because its exact
     * match accepts wildcards.
     */

    orderSearch(
        valueObject: BaseValueObject,
        searchType: ArrayOrderSearchType = ArrayOrderSearchType.MIN,
        isDesc = false,
        isFuzzyMatching = false,
        keepFirstNearest = false,
        literalText = false
    ) {
        const literalPattern = literalText && valueObject.isString() && isWildcard(String(valueObject.getValue()))
            ? String(valueObject.getValue())
            : null;
        let result: Nullable<BaseValueObject>;
        let maxOrMin: Nullable<BaseValueObject>;
        let resultPosition: Nullable<{ row: number; column: number }>;

        let maxOrMinPosition: Nullable<{ row: number; column: number }>;

        const _isNearer = (itemValue: BaseValueObject, currentValue: BaseValueObject) => {
            if (literalText === false) {
                // MATCH keeps the fallback it had. XLOOKUP and XMATCH order candidates by value
                // instead, because subtracting text does not produce a usable distance.
                const distance = itemValue.minus(valueObject).abs();
                const currentDistance = currentValue.minus(valueObject).abs();
                return keepFirstNearest
                    ? distance.isLessThan(currentDistance).getValue() === true
                    : distance.isLessThanOrEqual(currentDistance).getValue() === true;
            }

            const comparison = compareOrderValues(itemValue, currentValue);
            if (comparison !== 0) {
                // Candidates are on the same side of the lookup value: for MAX the smaller one is
                // nearer, and for MIN the larger one is.
                return searchType === ArrayOrderSearchType.MAX ? comparison < 0 : comparison > 0;
            }

            return keepFirstNearest === false;
        };

        /**
         * The order of an item against the lookup value for the next smaller or larger fallback.
         * With literalText, text is ordered as text, so ? and * in the lookup value are not a
         * wildcard pattern.
         */
        const _compareWithLookup = (itemValue: BaseValueObject) => {
            if (literalText && itemValue.isString() && valueObject.isString()) {
                return compareTextOrder(String(itemValue.getValue()), String(valueObject.getValue()));
            }

            if (itemValue.isLessThan(valueObject).getValue() === true) {
                return -1;
            }

            if (itemValue.isGreaterThan(valueObject).getValue() === true) {
                return 1;
            }

            return 0;
        };

        const _handleMatch = (itemValue: Nullable<BaseValueObject>, row: number, column: number) => {
            // Skip the blank cells
            if (itemValue == null || itemValue.isNull()) {
                return true;
            }

            let matchObject: Nullable<BaseValueObject>;
            if (isFuzzyMatching === true) {
                matchObject = itemValue.compare(valueObject as StringValueObject, compareToken.EQUALS);
            } else if (literalPattern !== null) {
                matchObject = BooleanValueObject.create(itemValue.isString() && isLiteralTextMatch(String(itemValue.getValue()), literalPattern));
            } else if (searchType === ArrayOrderSearchType.NORMAL && itemValue.isNumber() && valueObject.isNumber()) {
                matchObject = BooleanValueObject.create(Number(itemValue.getValue()) === Number(valueObject.getValue()));
            } else {
                matchObject = itemValue.isEqual(valueObject);
            }

            if (matchObject?.getValue() === true) {
                result = itemValue;
                resultPosition = { row, column };
                return false;
            }

            const comparison = _compareWithLookup(itemValue);

            if (searchType === ArrayOrderSearchType.MAX) {
                if (comparison > 0) {
                    if (
                        maxOrMin == null ||
                        _isNearer(itemValue, maxOrMin)
                    ) {
                        maxOrMin = itemValue;
                        maxOrMinPosition = { row, column };
                    }
                }
            } else if (searchType === ArrayOrderSearchType.MIN) {
                if (comparison < 0) {
                    if (
                        maxOrMin == null ||
                        _isNearer(itemValue, maxOrMin)
                    ) {
                        maxOrMin = itemValue;
                        maxOrMinPosition = { row, column };
                    }
                }
            }
        };

        if (isDesc) {
            this.iteratorReverse((itemValue, r, c) => {
                return _handleMatch(itemValue, r, c);
            });
        } else {
            this.iterator((itemValue, r, c) => {
                return _handleMatch(itemValue, r, c);
            });
        }

        if (result != null) {
            return resultPosition;
        }

        if (maxOrMin != null) {
            return maxOrMinPosition;
        }
    }

    binarySearch(
        valueObject: BaseValueObject,
        searchType: ArrayBinarySearchType = ArrayBinarySearchType.MIN,
        matchType: ArrayOrderSearchType = ArrayOrderSearchType.MIN,
        preferLastMatch = false
    ) {
        if (valueObject.isError()) {
            return;
        }

        const { stringArray, stringPosition, numberArray, numberPosition } = this.flattenPosition();

        if (valueObject.isString()) {
            return this._binarySearch(valueObject, stringArray, stringPosition, searchType, matchType, preferLastMatch);
        }

        const result = this._binarySearch(valueObject, numberArray, numberPosition, searchType, matchType, preferLastMatch);
        // if (result == null) {
        //     result = this._binarySearch(valueObject, stringArray, stringPosition, searchType);
        // }
        return result;

        // const stringMatrix = stringArray.getArrayValue();
        // const valueStringArray = stringMatrix[0];

        // const numberMatrix = numberArray.getArrayValue();
        // const valueNumberArray = numberMatrix[0];
    }

    /**
     * searchType defaults to ascending order
     *
     * matchType defaults to the maximum value less than the search value, which is used for the default matching mode of VLOOKUP/LOOKUP/HLOOKUP.
     * @param valueObject
     * @param searchArray
     * @param positionArray
     * @param searchType
     * @param matchType
     * @returns
     */
    private _binarySearch(
        valueObject: BaseValueObject,
        searchArray: BaseValueObject[],
        positionArray: number[],
        searchType: ArrayBinarySearchType,
        matchType: ArrayOrderSearchType,
        preferLastMatch: boolean
    ) {
        const compareFunc = getCompare();

        // Convert to number if possible, otherwise use string
        const value = Number(valueObject.getValue());
        const isValueNumber = !Number.isNaN(value);

        let start = 0;
        let end = searchArray.length - 1;
        let exactMatchIndex = -1;
        let nearestSmallerIndex = -1;
        let nearestLargerIndex = -1;

        while (start <= end) {
            const middle = Math.floor((start + end) / 2);
            const compareTo = searchArray[middle];

            let compareResult: number;
            if (compareTo.isNull()) {
                compareResult = searchType === ArrayBinarySearchType.MIN ? 1 : -1;
            } else {
                const compareToValue = compareTo.getValue();
                if (isValueNumber) {
                    const compareToNumber = Number(compareToValue);
                    compareResult = Number.isNaN(compareToNumber) ? 1 : Math.sign(compareToNumber - value);
                } else {
                    compareResult = compareFunc(compareToValue.toString().toLocaleLowerCase(), valueObject.getValue().toString().toLocaleLowerCase());
                }
            }

            // Reverse comparison result if searchType is MAX (descending order)
            if (searchType === ArrayBinarySearchType.MAX) {
                compareResult = -compareResult;
            }

            if (compareResult === 0) {
                exactMatchIndex = middle;
                if (!preferLastMatch) break;
                start = middle + 1;
                continue;
            }

            if (compareResult < 0) {
                // compareTo < value
                nearestSmallerIndex = middle;
                start = middle + 1;
            } else {
                // compareTo > value
                nearestLargerIndex = middle;
                end = middle - 1;
            }
        }

        // Determine the result based on matchType
        if (matchType === ArrayOrderSearchType.NORMAL) {
            return exactMatchIndex !== -1 ? positionArray[exactMatchIndex] : undefined;
        }

        if (matchType === ArrayOrderSearchType.MIN) {
            if (exactMatchIndex !== -1) return positionArray[exactMatchIndex];
            return searchType === ArrayBinarySearchType.MIN ?
                positionArray[nearestSmallerIndex]
                : positionArray[nearestLargerIndex];
        }

        if (matchType === ArrayOrderSearchType.MAX) {
            if (exactMatchIndex !== -1) return positionArray[exactMatchIndex];
            return searchType === ArrayBinarySearchType.MIN ?
                positionArray[nearestLargerIndex]
                : positionArray[nearestSmallerIndex];
        }

        // If no suitable match found based on matchType
        return undefined;
    }

    override sum() {
        let accumulatorAll: BaseValueObject = NumberValueObject.create(0);
        this.iterator((valueObject) => {
            // 'test', ' ',  blank cell, TRUE and FALSE are ignored
            if (valueObject == null || valueObject.isString() || valueObject.isBoolean() || valueObject.isNull()) {
                return true; // continue
            }

            if (valueObject.isError()) {
                accumulatorAll = valueObject;
                return false; // break
            }
            accumulatorAll = (accumulatorAll as NumberValueObject).plus(
                valueObject as BaseValueObject
            ) as BaseValueObject;
        });

        return accumulatorAll;
    }

    override max() {
        let accumulatorAll: BaseValueObject = NumberValueObject.create(Number.NEGATIVE_INFINITY);
        this.iterator((valueObject) => {
            if (valueObject == null) {
                return true; // continue
            }

            if (valueObject.isError()) {
                accumulatorAll = valueObject;
                return false; // break
            }

            // ignore boolean value in array, but not ignore in normal value object
            if (valueObject.isString() || valueObject.isNull() || valueObject.isBoolean()) {
                return true; // continue
            }

            if (Number(accumulatorAll.getValue()) < Number(valueObject.getValue())) {
                accumulatorAll = valueObject as NumberValueObject;
            }
        });

        return accumulatorAll;
    }

    override min() {
        let accumulatorAll: BaseValueObject = NumberValueObject.create(Number.POSITIVE_INFINITY);

        this.iterator((valueObject) => {
            if (valueObject == null) {
                return true; // continue
            }

            if (valueObject.isError()) {
                accumulatorAll = valueObject;
                return false; // break
            }

            // ignore boolean value in array, but not ignore in normal value object
            if (valueObject.isString() || valueObject.isNull() || valueObject.isBoolean()) {
                return true; // continue
            }

            const result = accumulatorAll.isGreaterThan(valueObject) as BooleanValueObject;

            if (result.getValue()) {
                accumulatorAll = valueObject as NumberValueObject;
            }
        });

        return accumulatorAll;
    }

    override count() {
        let accumulatorAll: BaseValueObject = NumberValueObject.create(0);
        this.iterator((valueObject) => {
            // 'test', ' ',  blank cell, TRUE and FALSE are ignored
            if (valueObject == null || valueObject.isError() || valueObject.isString() || valueObject.isNull() || valueObject.isBoolean()) {
                return true; // continue
            }
            accumulatorAll = accumulatorAll.plusBy(1) as BaseValueObject;
        });

        return accumulatorAll;
    }

    override countA() {
        let accumulatorAll: BaseValueObject = NumberValueObject.create(0);
        this.iterator((valueObject) => {
            if (valueObject == null || valueObject.isNull()) {
                return true; // continue
            }

            accumulatorAll = accumulatorAll.plusBy(1);
        });

        return accumulatorAll;
    }

    override countBlank() {
        let accumulatorAll: BaseValueObject = NumberValueObject.create(0);
        this.iterator((valueObject) => {
            if (valueObject == null || valueObject.isNull() || (valueObject.getValue() === '')) {
                accumulatorAll = accumulatorAll.plusBy(1) as BaseValueObject;
            }
        });

        return accumulatorAll;
    }

    override withDateSystem(dateSystem: DateSystem, readRegion?: () => string): this {
        super.withDateSystem(dateSystem);
        // Child values read their own date system during parsing and formatting.
        const cache = this._calculationCache;
        const previous = cache?.deferCycleRead;
        if (cache?.probingArrayReads) {
            // Propagating date metadata does not consume a cell's value.
            cache.deferCycleRead = () => undefined;
        }
        try {
            this._values.forEach((row) => row.forEach((valueObject) => valueObject?.withDateSystem(dateSystem, readRegion)));
        } finally {
            if (cache?.probingArrayReads) {
                cache.deferCycleRead = previous;
            }
        }
        this._defaultValue?.withDateSystem(dateSystem, readRegion);
        return this;
    }

    override getNegative(): BaseValueObject {
        return this.mapValue((valueObject) => NumberValueObject.create(0).minus(valueObject));
    }

    override getReciprocal(): BaseValueObject {
        const arrayValueObject = ArrayValueObject.create('{1}');

        return arrayValueObject.divided(this);

        // return NumberValueObject.create(1).divided(this);
    }

    override plus(valueObject: BaseValueObject): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.PLUS);
    }

    override minus(valueObject: BaseValueObject): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.MINUS);
    }

    override multiply(valueObject: BaseValueObject): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.MULTIPLY);
    }

    override divided(valueObject: BaseValueObject): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.DIVIDED);
    }

    override mod(valueObject: BaseValueObject): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.MOD);
    }

    override modInverse(valueObject: BaseValueObject): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return valueObject.mod(currentValue);
        });
    }

    override compare(valueObject: BaseValueObject, operator: compareToken, isCaseSensitive?: boolean): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.COMPARE, operator, isCaseSensitive);
    }

    [compareFormulaArray](valueObject: BaseValueObject, operator: compareToken): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.COMPARE, operator, false, true);
    }

    override concatenateFront(valueObject: BaseValueObject): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.CONCATENATE_FRONT);
    }

    override concatenateBack(valueObject: BaseValueObject): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.CONCATENATE_BACK);
    }

    override map(callbackFn: callbackMapFnType): BaseValueObject {
        const wrappedCallbackFn = (currentValue: Nullable<BaseValueObject>, r: number, c: number) => {
            if (currentValue == null) {
                return NullValueObject.create();
            }
            if (currentValue.isError()) {
                return currentValue as ErrorValueObject;
            } else {
                return callbackFn(currentValue, r, c);
            }
        };

        return this.mapValue(wrappedCallbackFn);
    }

    override mapValue(callbackFn: callbackMapFnType): ArrayValueObject {
        const cache = this._calculationCache;
        if (cache?.probingArrayReads) {
            const result = mapCycleValues(cache, this._rowCount, this._columnCount, (r, c) => {
                const value = this.getValueOrDefault(r, c);
                if (value) {
                    return callbackFn(value, r, c);
                }
                return this._values[r] ? NullValueObject.create() : ErrorValueObject.create(ErrorType.VALUE);
            });
            return this._createNewArray(result, this._rowCount, this._columnCount);
        }

        const rowCount = this._rowCount;
        const columnCount = this._columnCount;

        const result: BaseValueObject[][] = [];

        for (let r = 0; r < rowCount; r++) {
            const rowList: BaseValueObject[] = [];
            for (let c = 0; c < columnCount; c++) {
                const row = this._values?.[r];
                const currentValue = this.getValueOrDefault(r, c);

                if (row == null && currentValue == null) {
                    rowList[c] = ErrorValueObject.create(ErrorType.VALUE);
                } else {
                    if (currentValue) {
                        rowList[c] = callbackFn(currentValue, r, c);
                    } else {
                        rowList[c] = NullValueObject.create();
                    }
                }
            }
            result.push(rowList);
        }

        return this._createNewArray(result, rowCount, columnCount);
    }

    override pow(valueObject: BaseValueObject): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.POW);
    }

    /**
     *
     * @param valueObject In the case of an inverse, it is certainly not an array.
     * @returns
     */
    override powInverse(valueObject: BaseValueObject): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return valueObject.pow(currentValue);
        });
    }

    override sqrt(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.sqrt();
        });
    }

    override cbrt(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.cbrt();
        });
    }

    override cos(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.cos();
        });
    }

    override cosh(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.cosh();
        });
    }

    override acos(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.acos();
        });
    }

    override acosh(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.acosh();
        });
    }

    override sin(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.sin();
        });
    }

    override sinh(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.sinh();
        });
    }

    override asin(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.asin();
        });
    }

    override asinh(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.asinh();
        });
    }

    override tan(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.tan();
        });
    }

    override tanh(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.tanh();
        });
    }

    override atan(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.atan();
        });
    }

    override atanh(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.atanh();
        });
    }

    override atan2(valueObject: BaseValueObject): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.ATAN2);
    }

    override atan2Inverse(valueObject: BaseValueObject): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return valueObject.atan2(currentValue);
        });
    }

    override mean(ddof: number = 0): BaseValueObject {
        const sum = this.sum();

        // Like sum, ignore strings and booleans
        const count = this.count();

        return sum.divided(ddof === 0 ? count : count.minusBy(1));
    }

    /**
     * TODO: @DR-Univer
     * This calculation method contains an error, please note.
     * Please refer `getMedianResult` function in /engine-formula/src/basics/statistical.ts
     */
    override median(): BaseValueObject {
        const numberArray = this.flattenPosition().numberArray;

        const allValue = this._createNewArray([numberArray], 1, numberArray.length);

        const count = allValue.getColumnCount();

        if (count <= 1) {
            return allValue.get(0, 0) || NullValueObject.create();
        }

        allValue.sortByRow(0);

        if (count % 2 === 0) {
            const medianRight = allValue.get(0, count / 2) || NullValueObject.create();
            const medianLeft = allValue.get(0, count / 2 - 1) || NullValueObject.create();

            return medianRight.plus(medianLeft).divided(NumberValueObject.create(2));
        }

        return allValue.get(0, (count - 1) / 2) || NullValueObject.create();
    }

    /**
     * ┌──────────────┬────────────────────────────────┬───────────────────┐
     * │ Function     │ Ignore logical values and text │ Type              │
     * ├──────────────┼────────────────────────────────┼───────────────────┤
     * │ VAR.S (VAR)  │ TRUE                           │ sample            │
     * │ VAR.P (VARP) │ TRUE                           │ entire population │
     * │ VARA         │ FALSE                          │ sample            │
     * │ VARPA        │ FALSE                          │ entire population │
     * └──────────────┴────────────────────────────────┴───────────────────┘
     *
     * for VARPA and VARA, strings and FALSE are counted as 0, TRUE is counted as 1
     * for VAR.S/VAR, or VAR.P/VARP, strings,TRUE and FALSE are ignored
     * Since sum ignores strings and booleans, they are ignored here too, and VAR.S and VAR.P are used more
     *
     * VAR.S assumes that its arguments are a sample of the population, like numpy.var(data, ddof=1)
     * VAR.P assumes that its arguments are the entire population, like numpy.var(data, ddof=0)
     * numpy.var uses ddof=0 (Delta Degrees of Freedom) by default, so we use ddof=0 here
     *
     */
    override var(ddof: number = 0): BaseValueObject {
        // Excel returns #DIV/0! when the count of numeric values minus ddof is not positive
        // (STDEV.S/VAR.S with fewer than 2 values, STDEV.P/VAR.P with none).
        const numericCount = this.count().getValue() as number;
        if (numericCount - ddof <= 0) {
            return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
        }

        const mean = this.mean();

        const squaredDifferences: number[] = [];
        this.iterator((valueObject: Nullable<BaseValueObject>) => {
            if (valueObject == null || valueObject.isError() || valueObject.isString() || valueObject.isBoolean() || valueObject.isNull()) {
                return;
            }

            const baseValueObject = valueObject.minus(mean).pow(NumberValueObject.create(2));

            if (baseValueObject.isError()) {
                return;
            }

            squaredDifferences.push(Number(baseValueObject.getValue()));
        });

        const divisor = squaredDifferences.length - ddof;
        if (divisor === 0) {
            return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
        }
        const sum = squaredDifferences.reduce((total, difference) => total + difference, 0);
        return NumberValueObject.create(ddof === 0 ? sum * (1 / divisor) : sum / divisor);
    }

    /**
     * STDEV.P (STDEVP): ddof=0, ignore strings and booleans
     * STDEV.S (STDEV): ddof=1, ignore strings and booleans
     *
     * STDEVPA: ddof=0,
     * STDEVA: ddof=1,
     * @returns
     */
    override std(ddof: number = 0): BaseValueObject {
        const variance = this.var(ddof);

        if (variance.isError()) {
            return variance;
        }

        return variance.sqrt();
    }

    override log(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.log();
        });
    }

    override log10(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.log10();
        });
    }

    override exp(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.exp();
        });
    }

    override abs(): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return currentValue.abs();
        });
    }

    override round(valueObject: BaseValueObject): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.ROUND);
    }

    override roundInverse(valueObject: BaseValueObject): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return valueObject.round(currentValue);
        });
    }

    override floor(valueObject: BaseValueObject): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.FLOOR);
    }

    override floorInverse(valueObject: BaseValueObject): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return valueObject.floor(currentValue);
        });
    }

    override ceil(valueObject: BaseValueObject): ArrayValueObject {
        return this._batchOperator(valueObject, BatchOperatorType.CEIL);
    }

    override ceilInverse(valueObject: BaseValueObject): BaseValueObject {
        return this.map((currentValue) => {
            if (currentValue.isError()) {
                return currentValue;
            }
            return valueObject.ceil(currentValue);
        });
    }

    toValue() {
        if (!this._defaultValue) return transformToValue(this._values);
        const result = new Array<Array<string | number | boolean | null>>(this._rowCount);
        const fallback = this._defaultValue.getValue();
        for (let r = 0; r < this._rowCount; r++) {
            const row = this._values[r];
            const output = result[r] = new Array(this._columnCount);
            for (let c = 0; c < this._columnCount; c++) {
                const cell = row?.[c];
                output[c] = cell ? cell.getValue() : fallback;
            }
        }
        return result;
    }

    private _clearCache() {
        this._canReadWorksheetIndex = false;
        this._rangeCacheIdentity = undefined;
        if (this._unrelatedWriters) this._unrelatedWriters = undefined;
        this._flattenPosition = null;
        this._flattenCache = null;
        this._sliceCache.clear();
    }

    private _sort(index: number) {
        const compare = getCompare();
        return (a: Nullable<BaseValueObject>[], b: Nullable<BaseValueObject>[]) => {
            const columnA = a[index];
            const columnB = b[index];

            if (columnA == null) {
                return columnB == null ? 0 : 1;
            }

            if (columnB == null) {
                return -1;
            }

            if (columnA.isError() && columnB.isError()) {
                return 0;
            }
            if (columnA.isError()) {
                return 1;
            }
            if (columnB.isError()) {
                return -1;
            }
            return compare(
                (columnA as BaseValueObject).getValue() as string,
                (columnB as BaseValueObject).getValue() as string
            );
        };
    }

    private _transposeArray(array: Nullable<BaseValueObject>[][]) {
        // Create a new 2D array as the transposed matrix
        const source = array === this._values;
        const rows = source ? this._rowCount : array.length;
        const cols = source ? this._columnCount : array[0]?.length ?? 0;
        const fallback = source ? this._defaultValue : null;
        const transposedArray: Nullable<BaseValueObject>[][] = [];

        // Traverse the columns of the original two-dimensional array
        for (let col = 0; col < cols; col++) {
            // Create new row
            transposedArray[col] = [] as BaseValueObject[];

            // Traverse the rows of the original two-dimensional array
            for (let row = 0; row < rows; row++) {
                // Assign elements to new rows
                transposedArray[col][row] = array[row]?.[col] ?? fallback ?? null;
            }
        }

        return transposedArray;
    }

    private _mapCycleOperator(
        cache: FormulaCalculationCache,
        value: BaseValueObject,
        operation: BatchOperatorType,
        operator?: compareToken,
        isCaseSensitive?: boolean,
        literalText?: boolean
    ) {
        const right = value.isArray() ? value as ArrayValueObject : undefined;
        const rows = Math.max(this._rowCount, right?._rowCount ?? 1);
        const columns = Math.max(this._columnCount, right?._columnCount ?? 1);
        const result = mapCycleValues(cache, rows, columns, (r, c) => {
            // Out-of-bounds cells are padding. They do not depend on either operand.
            if (!coversArrayPosition(this, r, c) || (right && !coversArrayPosition(right, r, c))) {
                return ErrorValueObject.create(ErrorType.NA);
            }
            return evaluateScalarOperator(
                broadcastValue(this, r, c),
                right ? broadcastValue(right, r, c) : value,
                operation,
                operator,
                isCaseSensitive,
                literalText
            );
        });
        const array = this._createNewArray(result, rows, columns).withCalculationCache(cache);
        if (operation === BatchOperatorType.COMPARE) {
            array.setDefaultValue(BooleanValueObject.create(false));
        } else if (operation === BatchOperatorType.PLUS && right && (right._rowCount !== 1 ||
            (right._columnCount !== 1 && right._columnCount !== this._columnCount))) {
            array.setLegacyImplicitForAggregate(true);
        }
        return array;
    }

    private _batchOperator(
        valueObject: BaseValueObject,
        batchOperatorType: BatchOperatorType,
        operator?: compareToken,
        isCaseSensitive?: boolean,
        literalText?: boolean
    ): ArrayValueObject {
        const right = valueObject.isArray() ? valueObject as ArrayValueObject : undefined;
        const cache = this._calculationCache ?? right?._calculationCache;
        if (cache?.probingArrayReads) {
            return this._mapCycleOperator(cache, valueObject, batchOperatorType, operator, isCaseSensitive, literalText);
        }

        const valueList: BaseValueObject[] = [];

        let rowCount = this._rowCount;
        let columnCount = this._columnCount;

        if (valueObject.isArray()) {
            const valueRowCount = (valueObject as ArrayValueObject).getRowCount();
            const valueColumnCount = (valueObject as ArrayValueObject).getColumnCount();

            rowCount = Math.max(valueRowCount, rowCount);
            columnCount = Math.max(valueColumnCount, columnCount);
            /**
             * For computational scenarios where the array contains a single value,
             * adopting calculations between the array and the value can effectively utilize an inverted index.
             */
            if (valueRowCount === 1 && valueColumnCount === 1) {
                const v = (valueObject as ArrayValueObject).getFirstCell() as BaseValueObject;
                for (let c = 0; c < columnCount; c++) {
                    valueList.push(v);
                }
            } else if (valueRowCount === 1 && this._columnCount > 1 && valueColumnCount === this._columnCount) {
                for (let c = 0; c < columnCount; c++) {
                    valueList.push((valueObject as ArrayValueObject).get(0, c) ?? NullValueObject.create());
                }
            } else {
                return this._batchOperatorArray(valueObject, batchOperatorType, operator, isCaseSensitive, literalText);
            }
        } else {
            for (let c = 0; c < columnCount; c++) {
                valueList.push(valueObject);
            }
        }

        const result: BaseValueObject[][] = [];

        for (let c = 0; c < columnCount; c++) {
            const value = valueList[c];
            this._batchOperatorValue(
                value,
                c,
                result,
                batchOperatorType,
                operator,
                isCaseSensitive,
                literalText
            );
        }

        const newArray = this._createNewArray(result, rowCount, columnCount);

        if (batchOperatorType === BatchOperatorType.COMPARE) {
            newArray._defaultValue = BooleanValueObject.create(false);
        }
        return newArray;
    }

    private _batchOperatorValue(
        valueObject: BaseValueObject,
        column: number,
        result: BaseValueObject[][],
        batchOperatorType: BatchOperatorType,
        operator?: compareToken,
        isCaseSensitive?: boolean,
        literalText?: boolean
    ) {
        const rowCount = this._rowCount;

        const unitId = this.getUnitId();
        const sheetId = this.getSheetId();
        const startRow = this.getCurrentRow();
        const startColumn = this.getCurrentColumn();
        const index = this[worksheetComparisonIndex]();
        const absoluteColumn = column + startColumn;
        const scan = (start: number, end: number, populate = true) => {
            const writeIndex = populate ? index : undefined;
            for (let row = start; row <= end; row++) {
                const relativeRow = row - startRow;
                const left = this.getValueOrDefault(relativeRow, column);
                const output = evaluateScalarOperator(left, valueObject, batchOperatorType, operator, isCaseSensitive, literalText);
                if (this._columnCount === 1) {
                    result[relativeRow] = [output];
                } else {
                    (result[relativeRow] ??= [])[column] = output;
                }
                writeIndex?.set(unitId, sheetId, absoluteColumn, left ?? ErrorValueObject.create(ErrorType.NA), row);
            }
            writeIndex?.setContinueBuildingCache(unitId, sheetId, absoluteColumn, start, end);
        };
        if (index) {
            const { rowsInCache, rowsNotInCache } = index.canUseCache(unitId, sheetId, absoluteColumn, startRow, startRow + rowCount - 1);
            if (rowsInCache.length) {
                const groups = batchOperatorType === BatchOperatorType.COMPARE && operator
                    ? index.getCellValuePositions(unitId, sheetId, absoluteColumn)
                    : undefined;
                if (groups && operator) {
                    this._compareIndexedColumn(groups, rowsInCache, column, result, valueObject, operator, isCaseSensitive, literalText);
                } else {
                    for (const [start, end] of rowsInCache) {
                        scan(start, end, false);
                    }
                }
                for (const [start, end] of rowsNotInCache) {
                    scan(start, end);
                }
                return;
            }
        }
        scan(startRow, startRow + rowCount - 1);
    }

    private _compareIndexedColumn(
        groups: ColumnValueIndex,
        intervals: RowInterval[],
        column: number,
        result: BaseValueObject[][],
        right: BaseValueObject,
        operator: compareToken,
        isCaseSensitive?: boolean,
        literalText?: boolean
    ) {
        const startRow = this._currentRow;
        const singleColumn = this._columnCount === 1;
        const [start, end] = intervals[0];
        const full = intervals.length === 1 && groups.firstRow >= start && groups.lastRow <= end;
        const raw = right.getValue();
        if (full && singleColumn && operator === compareToken.EQUALS && typeof raw === 'number' && right.isNumber() &&
            groups.canLookupNumberDirectly(raw)) {
            const rows = groups.get(raw);
            if (rows) {
                const match = BooleanValueObject.create(true);
                for (const row of rows) {
                    result[row - startRow] = [match];
                }
            }
            return;
        }

        const compareRow = (row: number) => evaluateScalarOperator(
            this.getValueOrDefault(row - startRow, column),
            right,
            BatchOperatorType.COMPARE,
            operator,
            isCaseSensitive,
            literalText
        );
        const write = (row: number, value: BaseValueObject) => {
            if (singleColumn) {
                result[row - startRow] = [value];
            } else {
                (result[row - startRow] ??= [])[column] = value;
            }
        };

        const wildcard = !literalText && right.isString() && isWildcard(String(right.getValue()));
        const sparse = operator === compareToken.EQUALS && !wildcard &&
            (right.isNumber() || right.isString() || right.isBoolean() || right.isNull());
        const covered = intervals.reduce((sum, [start, end]) => sum + end - start + 1, 0);
        const keys = groups.comparisonKeys(covered, right, sparse);
        if (!keys) {
            for (const [start, end] of intervals) {
                for (let row = start; row <= end; row++) {
                    write(row, compareRow(row));
                }
            }
            return;
        }

        const includes = intervals.length === 1
            ? (row: number) => row >= start && row <= end
            : (row: number) => containsIndexedRow(intervals, row);
        if (!sparse && singleColumn) {
            result.length = this._rowCount;
        }

        for (const key of keys) {
            const rows = groups.get(key);
            if (!rows) {
                continue;
            }
            const perRow = key === UNGROUPED_VALUE_KEY || (typeof key === 'string' && (isCaseSensitive || wildcard));
            if (perRow) {
                for (const row of rows) {
                    if (full || includes(row)) {
                        write(row, compareRow(row));
                    }
                }
                continue;
            }
            let match: BaseValueObject | undefined;
            if (full) {
                match = compareRow(rows.values().next().value!);
                if (sparse && match.getValue() === false) {
                    continue;
                }
                for (const row of rows) {
                    write(row, match);
                }
            } else {
                for (const row of rows) {
                    if (!includes(row)) {
                        continue;
                    }
                    match ??= compareRow(row);
                    if (sparse && match.getValue() === false) {
                        break;
                    }
                    write(row, match);
                }
            }
        }
    }

    private _batchOperatorArray(
        valueObject: BaseValueObject,
        batchOperatorType: BatchOperatorType,
        operator?: compareToken,
        isCaseSensitive?: boolean,
        literalText?: boolean
    ): ArrayValueObject {
        let rowCount = (valueObject as ArrayValueObject).getRowCount();
        let columnCount = (valueObject as ArrayValueObject).getColumnCount();
        const valueRowCount = rowCount;
        const valueColumnCount = columnCount;

        if (rowCount < this._rowCount) {
            rowCount = this._rowCount;
        }

        if (columnCount < this._columnCount) {
            columnCount = this._columnCount;
        }

        const result: BaseValueObject[][] = [];

        const currentCalculateType = this._checkArrayCalculateType(this as ArrayValueObject);

        const opCalculateType = this._checkArrayCalculateType(valueObject as ArrayValueObject);
        let missing: ErrorValueObject | undefined;

        for (let r = 0; r < rowCount; r++) {
            const rowList: BaseValueObject[] = [];
            for (let c = 0; c < columnCount; c++) {
                if ((this._rowCount > 1 && r >= this._rowCount) || (this._columnCount > 1 && c >= this._columnCount) ||
                    (valueRowCount > 1 && r >= valueRowCount) || (valueColumnCount > 1 && c >= valueColumnCount)) {
                    rowList[c] = missing ??= ErrorValueObject.create(ErrorType.NA);
                    continue;
                }

                let currentValue: Nullable<BaseValueObject>;
                if (currentCalculateType === ArrayCalculateType.SINGLE) {
                    currentValue = this.getValueOrDefault(0, 0);
                } else if (currentCalculateType === ArrayCalculateType.ROW) {
                    currentValue = this.getValueOrDefault(0, c);
                } else if (currentCalculateType === ArrayCalculateType.COLUMN) {
                    currentValue = this.getValueOrDefault(r, 0);
                } else {
                    currentValue = this.getValueOrDefault(r, c);
                }

                let opValue: Nullable<BaseValueObject>;
                if (opCalculateType === ArrayCalculateType.SINGLE) {
                    opValue = (valueObject as ArrayValueObject).getValueOrDefault(0, 0);
                } else if (opCalculateType === ArrayCalculateType.ROW) {
                    opValue = (valueObject as ArrayValueObject).getValueOrDefault(0, c);
                } else if (opCalculateType === ArrayCalculateType.COLUMN) {
                    opValue = (valueObject as ArrayValueObject).getValueOrDefault(r, 0);
                } else {
                    opValue = (valueObject as ArrayValueObject).getValueOrDefault(r, c);
                }

                rowList[c] = evaluateScalarOperator(currentValue, opValue, batchOperatorType, operator, isCaseSensitive, literalText);
            }
            result.push(rowList);
        }

        const newArray = this._createNewArray(result, rowCount, columnCount);
        if (batchOperatorType === BatchOperatorType.COMPARE) {
            newArray._defaultValue = BooleanValueObject.create(false);
        } else if (batchOperatorType === BatchOperatorType.PLUS) {
            newArray.setLegacyImplicitForAggregate(true);
        }

        return newArray;
    }

    private _checkArrayCalculateType(valueObject: ArrayValueObject) {
        if (valueObject.getRowCount() === 1 && valueObject.getColumnCount() === 1) {
            return ArrayCalculateType.SINGLE;
        }

        if (valueObject.getRowCount() === 1) {
            return ArrayCalculateType.ROW;
        }
        if (valueObject.getColumnCount() === 1) {
            return ArrayCalculateType.COLUMN;
        }

        return ArrayCalculateType.PRODUCT;
    }

    private _formatValue(rawValue: string | IArrayValueObject, dateSystem?: DateSystem) {
        if (typeof rawValue !== 'string') {
            rawValue = rawValue as IArrayValueObject;

            this._rowCount = rawValue.rowCount;

            this._columnCount = rawValue.columnCount;

            this._unitId = rawValue.unitId;

            this._sheetId = rawValue.sheetId;

            this._currentRow = rawValue.row;

            this._currentColumn = rawValue.column;

            this._useInvertedIndexCache = rawValue.useInvertedIndexCache === true;

            this._legacyImplicitForAggregate = rawValue.legacyImplicitForAggregate === true;

            return rawValue.calculateValueList;
        }
        rawValue = rawValue.slice(1, -1) as string;
        const rowArray = splitArrayConstant(rawValue);
        const rowArrayCount = rowArray.length;
        const result: BaseValueObject[][] = [];
        let maxColumnCount = 0;
        for (let r = 0; r < rowArrayCount; r++) {
            const columnArray = rowArray[r];
            const columnArrayCount = columnArray.length;

            if (maxColumnCount < columnArrayCount) {
                maxColumnCount = columnArrayCount;
            }

            const row: BaseValueObject[] = [];
            for (let c = 0; c < columnArrayCount; c++) {
                const cellRaw = columnArray[c].trim();
                row.push(
                    ValueObjectFactory.createNumberLiteral(cellRaw, dateSystem) ??
                    ValueObjectFactory.create(cellRaw, false, dateSystem)
                );
            }
            result.push(row);
        }

        this._rowCount = rowArrayCount;

        this._columnCount = maxColumnCount;

        return result;
    }

    private _createNewArray(
        result: Nullable<BaseValueObject>[][],
        rowCount: number,
        columnCount: number,
        row: number = this._currentRow,
        column: number = this._currentColumn
    ) {
        if (this._currentColumn === -1 || this._currentRow === -1) {
            row = -1;
            column = -1;
        }

        const arrayValueObjectData: IArrayValueObject = {
            calculateValueList: result,
            rowCount,
            columnCount,
            unitId: this.getUnitId(),
            sheetId: this.getSheetId(),
            row,
            column,
        };

        return ArrayValueObject[createOwnedArray](arrayValueObjectData, this.getDateSystem()).withCalculationCache(this._calculationCache);
    }
}

const NUMBER_LITERAL_REGEX = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

export class ValueObjectFactory {
    static create(
        rawValue: string | number | boolean | null,
        isIgnoreNumberPattern: boolean = false,
        dateSystem: DateSystem = DateSystem.Date1900
    ): BaseValueObject {
        if (rawValue == null) {
            return NullValueObject.create();
        }
        if (typeof rawValue === 'boolean') {
            return BooleanValueObject.create(rawValue);
        }
        if (typeof rawValue === 'string') {
            const rawValueUpper = rawValue.toLocaleUpperCase().trim();
            if (ERROR_TYPE_SET.has(rawValueUpper as ErrorType)) {
                return ErrorValueObject.create(rawValueUpper as ErrorType);
            }
            if (rawValueUpper === BooleanValue.TRUE || rawValueUpper === BooleanValue.FALSE) {
                return createBooleanValueObjectByRawValue(rawValue);
            }

            if (isStringWrappedByDoubleQuotes(rawValue)) {
                return createStringValueObjectByRawValue(rawValue).withDateSystem(dateSystem);
            }

            // "000123456" should be treated as string, not number, but "123456" should be treated as number
            if (isRealNum(rawValue) && Number(rawValue).toString() === rawValue.trim()) {
                return NumberValueObject.create(Number(rawValue)).withDateSystem(dateSystem);
            }

            // value ignore whether it is a number pattern
            if (!isIgnoreNumberPattern) {
                // Date text must be converted to a serial using the current workbook date system.
                const { isNumberPattern, value, pattern } = stringIsNumberPattern(rawValue, { dateSystem });
                if (isNumberPattern) {
                    return NumberValueObject.create(value as number, pattern as string).withDateSystem(dateSystem);
                }
            }

            const rawValueSingleLine = rawValue.replace(/\n/g, '').replace(/\r/g, '');
            if (!isStringWrappedByDoubleQuotes(rawValueSingleLine) && regexTestArrayValue(rawValueSingleLine)) {
                return ArrayValueObject.create(rawValue, dateSystem);
            }

            return createStringValueObjectByRawValue(rawValue).withDateSystem(dateSystem);
        }
        if (typeof rawValue === 'number') {
            return createNumberValueObjectByRawValue(rawValue).withDateSystem(dateSystem);
        }
        return ErrorValueObject.create(ErrorType.VALUE);
    }

    /**
     * Create a number from a number literal written in formula source, such as `12.50`, `.5`, `007` or `1E3`.
     * Unlike cell text, where "000123456" must stay a string, a number literal in a formula is always a number.
     *
     * @param token The unquoted token from the formula source.
     * @param dateSystem The workbook date system.
     * @returns The number value object, a NUM error on overflow, or null when the token is not a number literal.
     */
    static createNumberLiteral(token: string, dateSystem: DateSystem = DateSystem.Date1900): Nullable<BaseValueObject> {
        const tokenTrim = token.trim();
        if (!NUMBER_LITERAL_REGEX.test(tokenTrim)) {
            return null;
        }

        let literal = tokenTrim;
        if (literal.length > 15) {
            let significantDigits = 0;
            let inExponent = false;
            literal = literal.replace(/[0-9eE]/g, (character) => {
                if (character === 'e' || character === 'E') {
                    inExponent = true;
                    return character;
                }
                if (inExponent || (significantDigits === 0 && character === '0')) return character;
                significantDigits++;
                return significantDigits > 15 ? '0' : character;
            });
        }
        return createNumberValueObjectByRawValue(Number(literal)).withDateSystem(dateSystem);
    }
}

function splitArrayConstant(value: string): string[][] {
    const rows: string[][] = [[]];
    let start = 0;
    let inQuotes = false;
    for (let index = 0; index <= value.length; index++) {
        const character = value[index];
        if (character === '"') {
            if (inQuotes && value[index + 1] === '"') {
                index++;
                continue;
            }
            inQuotes = !inQuotes;
        }
        if (index === value.length || (!inQuotes && (character === ',' || character === ';'))) {
            rows[rows.length - 1].push(value.slice(start, index));
            start = index + 1;
            if (character === ';') {
                rows.push([]);
            }
        }
    }
    return rows;
}

function isStringWrappedByDoubleQuotes(input: string) {
    const trimmedInput = input.trim();
    return trimmedInput.startsWith('"') && trimmedInput.endsWith('"');
}

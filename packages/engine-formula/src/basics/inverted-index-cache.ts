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

import type { NumericTuple } from '@flatten-js/interval-tree';
import IntervalTree from '@flatten-js/interval-tree';
import { isRealNum, isTextFormat } from '@univerjs/core';
import type { BaseValueObject } from '../engine/value-object/base-value-object';
import type { ErrorType } from './error-type';
import { normalizeTextForComparison } from '../engine/utils/compare';
import { compareFiniteNumbers } from '../engine/utils/math-kit';

type ValueType = string | number | boolean;
type ValueTypeWithNullUndefined = ValueType | null | undefined;
type ValueTypeWithSymbol = ValueType | symbol;

export const DEFAULT_EMPTY_CELL_KEY = Symbol('EMPTY_CELL');
// Errors can carry individual details. Read their actual cell when emitting a result.
export const UNGROUPED_VALUE_KEY = Symbol('UNGROUPED_VALUE');

type NumericBuckets = Map<number, number | Set<number>>;

const numberBits = new DataView(new ArrayBuffer(8));
const BUCKET_WIDTH = 256;

// Excel-equal normal doubles differ by fewer than 100 representable values.
// A 256-value bucket and its two neighbors cover every match, including across powers of two.
function numericBucket(value: number, offset = 0): number {
    numberBits.setFloat64(0, value);
    const low = Math.floor(numberBits.getUint32(4) / BUCKET_WIDTH) * BUCKET_WIDTH + offset * BUCKET_WIDTH;
    if (low < 0 || low > 0xFFFFFFFF) {
        numberBits.setUint32(0, numberBits.getUint32(0) + (low < 0 ? -1 : 1));
    }
    numberBits.setUint32(4, low);
    return numberBits.getFloat64(0);
}

const MAX_LINEAR_UPDATE_GROUPS = 32;
const MAX_GROUP_VISITS_PER_ROW = 128;
// Scanning a numeric subrange avoids walking rows outside the requested window.
const MAX_NUMERIC_ORDER_VISITS_PER_ROW = 5;

function updateBucket(aliases: NumericBuckets, raw: number, key: number, add: boolean) {
    const entries = aliases.get(key);
    if (entries === undefined) {
        if (add) {
            aliases.set(key, raw);
        }
    } else if (typeof entries === 'number') {
        if (add) {
            aliases.set(key, new Set([entries, raw]));
        } else if (entries === raw) {
            aliases.delete(key);
        }
    } else if (add) {
        entries.add(raw);
    } else {
        entries.delete(raw);
        if (entries.size === 1) {
            aliases.set(key, entries.values().next().value!);
        } else if (!entries.size) {
            aliases.delete(key);
        }
    }
}

/** Raw number groups are valid across reference ranges, even when the reference supplies a different number format. */
export class ColumnValueIndex extends Map<ValueTypeWithSymbol, Set<number>> {
    firstRow = Infinity;
    lastRow = -1;
    private _rowCount = 0;
    private _rowValues?: Map<number, ValueTypeWithSymbol>;

    private _numericBuckets?: NumericBuckets;

    private _pendingRows?: { start: number; keys: ValueTypeWithSymbol[] };
    private _deferNumericBuckets: boolean;

    constructor(startRow?: number) {
        super();
        this._deferNumericBuckets = startRow !== undefined;
        if (startRow !== undefined) {
            this._pendingRows = { start: startRow, keys: [] };
        }
    }

    appendUncoveredRow(row: number, key: ValueTypeWithSymbol) {
        const pending = this._pendingRows;
        if (pending && row === pending.start + pending.keys.length) {
            pending.keys.push(key);
        } else {
            this.materialize().setRow(row, key, false);
        }
    }

    // A ROUNDUP-only scan can retain the source keys without allocating a Set
    // for every distinct value. Materialize before handing out groups or updating a row.
    materialize() {
        const pending = this._pendingRows;
        if (pending) {
            this._pendingRows = undefined;
            for (let i = 0; i < pending.keys.length; i++) {
                this.setRow(pending.start + i, pending.keys[i], false);
            }
        }
        return this;
    }

    setRow(row: number, value: ValueTypeWithSymbol, isForceUpdate: boolean) {
        // Ascending scans cannot overwrite an indexed row. For low-cardinality
        // columns, bounded bucket scans avoid allocating a map entry per row.
        if (!this._rowValues && (isForceUpdate || row <= this.lastRow)) {
            if (this.size <= MAX_LINEAR_UPDATE_GROUPS) {
                for (const [key, rows] of this) {
                    if (rows.delete(row)) {
                        this._rowCount--;
                        if (rows.size === 0) {
                            this.delete(key);
                            this._updateNumericGroup(key, false);
                        }
                        break;
                    }
                }
            } else {
                this._rowValues = new Map();
                for (const [key, rows] of this) {
                    for (const indexedRow of rows) {
                        this._rowValues.set(indexedRow, key);
                    }
                }
            }
        }
        if (this._rowValues) {
            const oldValue = this._rowValues.get(row);
            if (oldValue !== undefined) {
                const oldRows = this.get(oldValue)!;
                oldRows.delete(row);
                this._rowCount--;
                if (oldRows.size === 0) {
                    this.delete(oldValue);
                    this._updateNumericGroup(oldValue, false);
                }
            }
        }

        let cellList = this.get(value);
        if (cellList == null) {
            cellList = new Set<number>();
            this.set(value, cellList);
            this._updateNumericGroup(value, true);
        }

        cellList.add(row);
        this._rowCount++;
        this.firstRow = Math.min(this.firstRow, row);
        this._rowValues?.set(row, value);
        this.lastRow = Math.max(this.lastRow, row);
    }

    private _updateNumericGroup(key: ValueTypeWithSymbol, add: boolean) {
        if (this._deferNumericBuckets || typeof key !== 'number' || !Number.isFinite(key) || (Number.isInteger(key) && Math.abs(key) < 1e15)) return;
        updateBucket(this._numericBuckets ??= new Map(), key, numericBucket(key), add);
    }

    // ROUNDUP needs raw groups for later worksheet operators. Build the separate
    // numeric equality buckets only if a subsequent query needs their aliases.
    private _getNumericBuckets() {
        if (this._deferNumericBuckets) {
            this._deferNumericBuckets = false;
            for (const key of this.keys()) {
                this._updateNumericGroup(key, true);
            }
        }
        return this._numericBuckets;
    }

    canLookupNumberDirectly(value: number) {
        if (value === 0 || !Number.isFinite(value) || this.has(UNGROUPED_VALUE_KEY)) return false;
        // Small integers have their own exact groups and do not occupy a numeric bucket.
        if (!Number.isInteger(value)) {
            const lower = Math.floor(value);
            const upper = Math.ceil(value);
            if ((this.has(lower) && compareFiniteNumbers(lower, value) === 0) ||
                (this.has(upper) && compareFiniteNumbers(upper, value) === 0)) {
                return false;
            }
        }
        const buckets = this._getNumericBuckets();
        if (!buckets?.size) return true;
        const group = buckets.get(numericBucket(value));
        return (group === undefined || group === value) &&
            !buckets.has(numericBucket(value, -1)) && !buckets.has(numericBucket(value, 1));
    }

    comparisonKeys(covered: number, right: BaseValueObject, sparse: boolean) {
        // Avoid a column-wide first build or group walk for a short window.
        if (!sparse) {
            const visitLimit = right.isNumber() ? MAX_NUMERIC_ORDER_VISITS_PER_ROW : MAX_GROUP_VISITS_PER_ROW;
            return this._rowCount > covered * visitLimit || this.size >= this._rowCount / 2 ? undefined : this.keys();
        }
        const keys = this.equalityKeys(right.isNull() ? null : right.getValue());
        keys.add(UNGROUPED_VALUE_KEY);
        let visits = 0;
        for (const key of keys) {
            visits += this.get(key)?.size ?? 0;
        }
        return visits > covered * MAX_GROUP_VISITS_PER_ROW ? undefined : keys;
    }

    private _addNumericKeys(keys: Set<ValueTypeWithSymbol>, value: number) {
        keys.add(value);
        if (!Number.isInteger(value)) {
            keys.add(Math.floor(value));
            keys.add(Math.ceil(value));
        }
        if (!Number.isFinite(value)) return;
        const buckets = this._getNumericBuckets();
        if (!buckets?.size) return;
        for (let offset = -1; offset <= 1; offset++) {
            const bucket = buckets.get(numericBucket(value, offset));
            if (typeof bucket === 'number') {
                keys.add(bucket);
            } else {
                bucket?.forEach((raw) => keys.add(raw));
            }
        }
    }

    equalityKeys(value: ValueTypeWithNullUndefined) {
        const keys = new Set<ValueTypeWithSymbol>();
        if (value == null) {
            keys.add('');
            keys.add(false);
            this._addNumericKeys(keys, 0);
        } else if (typeof value === 'number') {
            this._addNumericKeys(keys, value);
        } else {
            keys.add(typeof value === 'string' ? normalizeTextForComparison(value) : value);
        }
        if (value == null || value === 0 || value === false || value === '') {
            keys.add(DEFAULT_EMPTY_CELL_KEY);
        }
        return keys;
    }
}

class ColumnCoverage extends IntervalTree<NumericTuple> {
    private _recent: NumericTuple;

    constructor(start: number, end: number) {
        super();
        this._recent = [start, end];
        this.insert(this._recent);
    }

    covers(start: number, end: number) {
        return start >= this._recent[0] && end <= this._recent[1];
    }

    addRange(start: number, end: number) {
        if (this.covers(start, end)) {
            return;
        }
        const merged: NumericTuple = [start, end];
        for (const interval of this.search([Math.max(0, start - 1), end + 1])) {
            merged[0] = Math.min(merged[0], interval[0]);
            merged[1] = Math.max(merged[1], interval[1]);
            this.remove(interval);
        }
        this.insert(merged);
        this._recent = merged;
    }
}

export class InvertedIndexCache {
    private readonly _normalizedValueMap = new Map<string, string>();
    private _cache = new Map<string, Map<string, Map<number, ColumnValueIndex>>>();

    private _continueBuildingCache: Map<string, Map<string, Map<number, ColumnCoverage>>> = new Map();

    set(unitId: string, sheetId: string, column: number, value: BaseValueObject | ValueTypeWithNullUndefined | typeof UNGROUPED_VALUE_KEY, row: number, isForceUpdate: boolean = false) {
        if (!isForceUpdate && !this.shouldContinueBuildingCache(unitId, sheetId, column, row)) {
            return;
        }

        const columnMap = this._getOrCreateColumn(unitId, sheetId, column).materialize();
        const key = value === UNGROUPED_VALUE_KEY ? value : this._valueKey(value, isForceUpdate);
        columnMap.setRow(row, key, isForceUpdate);
    }

    // A worksheet scan can append an already established gap in a column without
    // looking up the same coverage and column maps again for every row.
    uncoveredRowWriter(unitId: string, sheetId: string, column: number, start: number) {
        const columnMap = this._getOrCreateColumn(unitId, sheetId, column, start);
        return (value: BaseValueObject, row: number) => columnMap.appendUncoveredRow(row, this._valueKey(value, false));
    }

    private _getOrCreateColumn(unitId: string, sheetId: string, column: number, startRow?: number) {
        let unitMap = this._cache.get(unitId);
        if (unitMap == null) {
            unitMap = new Map();
            this._cache.set(unitId, unitMap);
        }

        let sheetMap = unitMap.get(sheetId);
        if (sheetMap == null) {
            sheetMap = new Map();
            unitMap.set(sheetId, sheetMap);
        }

        let columnMap = sheetMap.get(column);
        if (columnMap == null) {
            columnMap = new ColumnValueIndex(startRow);
            sheetMap.set(column, columnMap);
        }

        return columnMap;
    }

    getCellValuePositions(unitId: string, sheetId: string, column: number) {
        return this._cache.get(unitId)?.get(sheetId)?.get(column)?.materialize();
    }

    /** A spill follower may resolve to a blank, another spill or a feature cell after its anchor changes. */
    recheckCell(unitId: string, sheetId: string, column: number, row: number) {
        if (!this.shouldContinueBuildingCache(unitId, sheetId, column, row)) {
            this.set(unitId, sheetId, column, UNGROUPED_VALUE_KEY, row, true);
        }
    }

    getCellPositions(unitId: string, sheetId: string, column: number, value: ValueTypeWithNullUndefined, ranges: NumericTuple[]): {
        errorType: ErrorType | null;
        matchingRows: number[];
    } | undefined {
        const groups = this.getCellValuePositions(unitId, sheetId, column);
        if (!groups) {
            return;
        }
        const rows: number[] = [];
        // The legacy raw lookup merges canonical numeric text with numbers, and
        // empty strings with blank cells. Formula comparisons use the typed groups.
        const keys: ValueTypeWithSymbol[] = [];
        const numeric = typeof value === 'string' && isRealNum(value) && Number.isFinite(Number(value)) && String(Number(value)) === value
            ? Number(value)
            : value;
        if (typeof numeric === 'number') {
            keys.push(numeric);
            if (Number.isFinite(numeric)) keys.push(String(numeric));
        }
        if (numeric == null || numeric === '' || numeric === 0) {
            keys.push('', DEFAULT_EMPTY_CELL_KEY);
        } else if (typeof numeric === 'string') {
            keys.push(normalizeTextForComparison(numeric));
        } else if (typeof numeric === 'boolean') {
            keys.push(numeric);
        }
        for (const key of keys) {
            for (const row of groups.get(key) ?? []) {
                if (ranges.some(([start, end]) => row >= start && row <= end)) {
                    rows.push(row);
                }
            }
        }
        return { errorType: null, matchingRows: rows };
    }

    private _valueKey(value: BaseValueObject | ValueTypeWithNullUndefined, fromRuntime: boolean): ValueTypeWithSymbol {
        let raw: ValueTypeWithNullUndefined;
        if (value != null && typeof value === 'object') {
            if (value.isNull()) {
                return DEFAULT_EMPTY_CELL_KEY;
            }
            if (value.isError() || !(value.isNumber() || value.isString() || value.isBoolean())) {
                return UNGROUPED_VALUE_KEY;
            }
            // References interpret the stored numeric result using its cell number format.
            if (fromRuntime && (value.isHyperlink() || (value.isNumber() && value.getPattern() && isTextFormat(value.getPattern())))) {
                return UNGROUPED_VALUE_KEY;
            }
            raw = value.getValue();
        } else {
            raw = value;
        }
        if (typeof raw !== 'string') {
            return raw ?? DEFAULT_EMPTY_CELL_KEY;
        }
        let key = this._normalizedValueMap.get(raw);
        if (key === undefined) {
            key = normalizeTextForComparison(raw);
            this._normalizedValueMap.set(raw, key);
        }
        return key;
    }

    setContinueBuildingCache(unitId: string, sheetId: string, column: number, startRow: number, endRow: number) {
        if (column === -1 || startRow === -1 || endRow === -1) {
            return;
        }

        let unitMap = this._continueBuildingCache.get(unitId);
        if (unitMap == null) {
            unitMap = new Map();
            this._continueBuildingCache.set(unitId, unitMap);
        }

        let sheetMap = unitMap.get(sheetId);
        if (sheetMap == null) {
            sheetMap = new Map();
            unitMap.set(sheetId, sheetMap);
        }

        let columnMap = sheetMap.get(column);
        if (columnMap == null) {
            columnMap = new ColumnCoverage(startRow, endRow);
            sheetMap.set(column, columnMap);
            return;
        }

        columnMap.addRange(startRow, endRow);
    }

    shouldContinueBuildingCache(unitId: string, sheetId: string, column: number, row: number) {
        if (column === -1 || row === -1) {
            return false;
        }

        const columnMap = this._continueBuildingCache.get(unitId)?.get(sheetId)?.get(column);

        if (!columnMap) {
            return true;
        }

        if (columnMap.covers(row, row)) {
            return false;
        }
        const result = columnMap.search([row, row]);

        return result.length === 0;
    }

    canUseCache(unitId: string, sheetId: string, column: number, rangeStartRow: number, rangeEndRow: number) {
        const columnMap = this._continueBuildingCache.get(unitId)?.get(sheetId)?.get(column);

        if (column === -1 || rangeStartRow === -1 || rangeEndRow === -1 || !columnMap) {
            return {
                rowsInCache: [],
                rowsNotInCache: [],
            };
        }

        if (columnMap.covers(rangeStartRow, rangeEndRow)) {
            return { rowsInCache: [[rangeStartRow, rangeEndRow] as NumericTuple], rowsNotInCache: [] };
        }

        const result = columnMap.search([rangeStartRow, rangeEndRow]);

        if (result.length === 0) {
            return {
                rowsInCache: [],
                rowsNotInCache: [],
            };
        }

        result.sort((a, b) => a[0] - b[0]);

        const rowsInCache: NumericTuple[] = [];
        const rowsNotInCache: NumericTuple[] = [];

        let _rangeStartRow = rangeStartRow;

        for (let i = 0; i < result.length; i++) {
            const [start, end] = result[i];

            if (_rangeStartRow >= start) {
                if (rangeEndRow <= end) {
                    rowsInCache.push([_rangeStartRow, rangeEndRow]);
                    break;
                }

                rowsInCache.push([_rangeStartRow, end]);
                _rangeStartRow = end + 1;

                if (i === result.length - 1 && _rangeStartRow <= rangeEndRow) {
                    rowsNotInCache.push([_rangeStartRow, rangeEndRow]);
                }
            } else {
                if (rangeEndRow > end) {
                    rowsInCache.push([start, end]);
                    rowsNotInCache.push([_rangeStartRow, start - 1]);
                    _rangeStartRow = end + 1;

                    if (i === result.length - 1 && _rangeStartRow <= rangeEndRow) {
                        rowsNotInCache.push([_rangeStartRow, rangeEndRow]);
                    }
                    continue;
                }

                rowsInCache.push([start, rangeEndRow]);
                rowsNotInCache.push([_rangeStartRow, start - 1]);
            }
        }

        return {
            rowsInCache,
            rowsNotInCache,
        };
    }

    deleteUnit(unitId: string): void {
        this._cache.delete(unitId);
        this._continueBuildingCache.delete(unitId);
        this._normalizedValueMap.clear();
    }

    clear() {
        this._cache.clear();
        this._continueBuildingCache.clear();
        this._normalizedValueMap.clear();
    }
}

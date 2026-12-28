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

import type { IUnitRange } from '@univerjs/core';
import type { CellCodec } from './cell-codec';
import type { CalcNodeIndex, DepList } from './types';
import {
    addToDepMap,
    forEachDepList,
    growUintEightArray,
    growUintThirtyTwoArray,
    normalizeRange,
    pushToArrayMap,
    rangeColCount,
    rangeRowCount,
    removeFromArrayMap,
    removeFromArraySwap,
    removeFromDepMap,
} from './helpers';
import { RangeKind } from './types';

/**
 * Reverse index from precedent ranges to dependent calculation nodes.
 *
 * The index does not expand ranges into cells. Whole rows / columns / sheets
 * are stored in dedicated maps, normal ranges are indexed by their shorter
 * side, and very large ranges use a fallback list.
 */
export class RangeIndex {
    private readonly _wholeSheet = new Map<number, DepList>();
    private readonly _wholeCol = new Map<number, DepList>();
    private readonly _wholeRow = new Map<number, DepList>();

    /**
     * Normal ranges enter either row buckets or column buckets, never both.
     */
    private readonly _rowBuckets = new Map<number, number[]>();
    private readonly _colBuckets = new Map<number, number[]>();

    private readonly _largeRangeIds: number[] = [];

    private _sheetArr: Uint32Array;
    private _startRowArr: Uint32Array;
    private _endRowArr: Uint32Array;
    private _startColArr: Uint32Array;
    private _endColArr: Uint32Array;
    private _nodeArr: Uint32Array;
    private _kindArr: Uint8Array;
    private _activeArr: Uint8Array;

    private _rangeSeenEpochArr: Uint32Array;
    private _rangeEpoch = 1;

    private _nextRangeId = 0;
    private readonly _freeRangeIds: number[] = [];

    private readonly _nodeToRangeIds = new Map<CalcNodeIndex, number[]>();
    private readonly _nodeToWholeSheetKeys = new Map<CalcNodeIndex, number[]>();
    private readonly _nodeToWholeColKeys = new Map<CalcNodeIndex, number[]>();
    private readonly _nodeToWholeRowKeys = new Map<CalcNodeIndex, number[]>();

    constructor(
        private readonly _codec: CellCodec,
        initialCapacity: number,
        private readonly _maxIndexedSpan: number
    ) {
        const cap = Math.max(16, initialCapacity);

        this._sheetArr = new Uint32Array(cap);
        this._startRowArr = new Uint32Array(cap);
        this._endRowArr = new Uint32Array(cap);
        this._startColArr = new Uint32Array(cap);
        this._endColArr = new Uint32Array(cap);
        this._nodeArr = new Uint32Array(cap);
        this._kindArr = new Uint8Array(cap);
        this._activeArr = new Uint8Array(cap);
        this._rangeSeenEpochArr = new Uint32Array(cap);
    }

    reserveCapacity(minCapacity: number): void {
        this._ensureRangeCapacity(minCapacity);
    }

    addRange(nodeIndex: CalcNodeIndex, rangeInput: IUnitRange): void {
        const range = normalizeRange(rangeInput);
        const sheetKey = this._codec.encodeSheet(range.unitId, range.sheetId);

        const rowCount = rangeRowCount(range);
        const colCount = rangeColCount(range);

        const isWholeRows = colCount === this._codec.maxCols;
        const isWholeCols = rowCount === this._codec.maxRows;

        if (isWholeRows && isWholeCols) {
            addToDepMap(this._wholeSheet, sheetKey, nodeIndex);
            pushToArrayMap(this._nodeToWholeSheetKeys, nodeIndex, sheetKey);
            return;
        }

        if (isWholeCols) {
            for (let c = range.range.startColumn; c <= range.range.endColumn; c++) {
                const key = this._codec.encodeColBySheetKey(sheetKey, c);
                addToDepMap(this._wholeCol, key, nodeIndex);
                pushToArrayMap(this._nodeToWholeColKeys, nodeIndex, key);
            }
            return;
        }

        if (isWholeRows) {
            for (let r = range.range.startRow; r <= range.range.endRow; r++) {
                const key = this._codec.encodeRowBySheetKey(sheetKey, r);
                addToDepMap(this._wholeRow, key, nodeIndex);
                pushToArrayMap(this._nodeToWholeRowKeys, nodeIndex, key);
            }
            return;
        }

        const minSpan = Math.min(rowCount, colCount);

        const id = this._allocRangeId();
        this._setRangeMeta(id, nodeIndex, range);

        if (minSpan > this._maxIndexedSpan) {
            this._kindArr[id] = RangeKind.Large;
            this._largeRangeIds.push(id);
        } else if (rowCount <= colCount) {
            this._kindArr[id] = RangeKind.RowIndexed;

            for (let r = range.range.startRow; r <= range.range.endRow; r++) {
                pushToArrayMap(
                    this._rowBuckets,
                    this._codec.encodeRowBySheetKey(sheetKey, r),
                    id
                );
            }
        } else {
            this._kindArr[id] = RangeKind.ColIndexed;

            for (let c = range.range.startColumn; c <= range.range.endColumn; c++) {
                pushToArrayMap(
                    this._colBuckets,
                    this._codec.encodeColBySheetKey(sheetKey, c),
                    id
                );
            }
        }

        pushToArrayMap(this._nodeToRangeIds, nodeIndex, id);
    }

    removeNode(nodeIndex: CalcNodeIndex): void {
        const wholeSheets = this._nodeToWholeSheetKeys.get(nodeIndex);

        if (wholeSheets) {
            for (let i = 0; i < wholeSheets.length; i++) {
                removeFromDepMap(this._wholeSheet, wholeSheets[i], nodeIndex);
            }
            this._nodeToWholeSheetKeys.delete(nodeIndex);
        }

        const wholeCols = this._nodeToWholeColKeys.get(nodeIndex);

        if (wholeCols) {
            for (let i = 0; i < wholeCols.length; i++) {
                removeFromDepMap(this._wholeCol, wholeCols[i], nodeIndex);
            }
            this._nodeToWholeColKeys.delete(nodeIndex);
        }

        const wholeRows = this._nodeToWholeRowKeys.get(nodeIndex);

        if (wholeRows) {
            for (let i = 0; i < wholeRows.length; i++) {
                removeFromDepMap(this._wholeRow, wholeRows[i], nodeIndex);
            }
            this._nodeToWholeRowKeys.delete(nodeIndex);
        }

        const rangeIds = this._nodeToRangeIds.get(nodeIndex);

        if (rangeIds) {
            for (let i = 0; i < rangeIds.length; i++) {
                this._removeRangeId(rangeIds[i]);
            }
            this._nodeToRangeIds.delete(nodeIndex);
        }
    }

    /**
     * Finds range-dependent nodes when one cell changes.
     */
    forEachPoint(
        unitId: string,
        sheetId: string,
        row: number,
        col: number,
        cb: (nodeIndex: CalcNodeIndex) => void
    ): void {
        const sheetKey = this._codec.encodeSheet(unitId, sheetId);

        forEachDepList(this._wholeSheet.get(sheetKey), cb);
        forEachDepList(this._wholeCol.get(this._codec.encodeColBySheetKey(sheetKey, col)), cb);
        forEachDepList(this._wholeRow.get(this._codec.encodeRowBySheetKey(sheetKey, row)), cb);

        const rowBucket = this._rowBuckets.get(this._codec.encodeRowBySheetKey(sheetKey, row));

        if (rowBucket) {
            for (let i = 0; i < rowBucket.length; i++) {
                const id = rowBucket[i];
                if (!this._activeArr[id]) continue;

                if (this._rangeContainsPoint(id, sheetKey, row, col)) {
                    cb(this._nodeArr[id]);
                }
            }
        }

        const colBucket = this._colBuckets.get(this._codec.encodeColBySheetKey(sheetKey, col));

        if (colBucket) {
            for (let i = 0; i < colBucket.length; i++) {
                const id = colBucket[i];
                if (!this._activeArr[id]) continue;

                if (this._rangeContainsPoint(id, sheetKey, row, col)) {
                    cb(this._nodeArr[id]);
                }
            }
        }

        for (let i = 0; i < this._largeRangeIds.length; i++) {
            const id = this._largeRangeIds[i];
            if (!this._activeArr[id]) continue;

            if (this._rangeContainsPoint(id, sheetKey, row, col)) {
                cb(this._nodeArr[id]);
            }
        }
    }

    forEachRangeIntersecting(
        changedInput: IUnitRange,
        cb: (nodeIndex: CalcNodeIndex) => void
    ): void {
        this.forEachRangesIntersecting([changedInput], cb);
    }

    /**
     * Finds range-dependent nodes intersecting a batch of changed ranges.
     *
     * A single range epoch deduplicates normal range IDs across the batch.
     */
    forEachRangesIntersecting(
        changedInputs: IUnitRange[],
        cb: (nodeIndex: CalcNodeIndex) => void
    ): void {
        if (changedInputs.length === 0) return;

        const changedRanges = new Array<IUnitRange>(changedInputs.length);

        for (let i = 0; i < changedInputs.length; i++) {
            changedRanges[i] = normalizeRange(changedInputs[i]);
        }

        this._nextRangeEpoch();

        for (let i = 0; i < changedRanges.length; i++) {
            const changed = changedRanges[i];
            const changedSheetKey = this._codec.encodeSheet(changed.unitId, changed.sheetId);

            forEachDepList(this._wholeSheet.get(changedSheetKey), cb);

            this._scanWholeCols(changed, changedSheetKey, cb);
            this._scanWholeRows(changed, changedSheetKey, cb);

            this._scanRowIndexedRanges(changed, changedSheetKey, cb);
            this._scanColIndexedRanges(changed, changedSheetKey, cb);

            for (let j = 0; j < this._largeRangeIds.length; j++) {
                const id = this._largeRangeIds[j];

                if (!this._activeArr[id]) continue;
                if (this._wasRangeSeen(id)) continue;

                if (this._rangeIntersectsInput(id, changed, changedSheetKey)) {
                    this._markRangeSeen(id);
                    cb(this._nodeArr[id]);
                }
            }
        }
    }

    private _allocRangeId(): number {
        const reused = this._freeRangeIds.pop();
        if (reused !== undefined) return reused;

        const id = this._nextRangeId++;
        this._ensureRangeCapacity(id + 1);
        return id;
    }

    private _ensureRangeCapacity(minCapacity: number): void {
        this._sheetArr = growUintThirtyTwoArray(this._sheetArr, minCapacity);
        this._startRowArr = growUintThirtyTwoArray(this._startRowArr, minCapacity);
        this._endRowArr = growUintThirtyTwoArray(this._endRowArr, minCapacity);
        this._startColArr = growUintThirtyTwoArray(this._startColArr, minCapacity);
        this._endColArr = growUintThirtyTwoArray(this._endColArr, minCapacity);
        this._nodeArr = growUintThirtyTwoArray(this._nodeArr, minCapacity);
        this._kindArr = growUintEightArray(this._kindArr, minCapacity);
        this._activeArr = growUintEightArray(this._activeArr, minCapacity);
        this._rangeSeenEpochArr = growUintThirtyTwoArray(this._rangeSeenEpochArr, minCapacity);
    }

    private _setRangeMeta(
        id: number,
        nodeIndex: CalcNodeIndex,
        range: IUnitRange
    ): void {
        this._sheetArr[id] = this._codec.encodeSheet(range.unitId, range.sheetId);
        this._startRowArr[id] = range.range.startRow;
        this._endRowArr[id] = range.range.endRow;
        this._startColArr[id] = range.range.startColumn;
        this._endColArr[id] = range.range.endColumn;
        this._nodeArr[id] = nodeIndex;
        this._activeArr[id] = 1;
    }

    private _removeRangeId(id: number): void {
        if (!this._activeArr[id]) return;

        const kind = this._kindArr[id];
        const sheetKey = this._sheetArr[id];

        if (kind === RangeKind.RowIndexed) {
            for (let r = this._startRowArr[id]; r <= this._endRowArr[id]; r++) {
                removeFromArrayMap(
                    this._rowBuckets,
                    this._codec.encodeRowBySheetKey(sheetKey, r),
                    id
                );
            }
        } else if (kind === RangeKind.ColIndexed) {
            for (let c = this._startColArr[id]; c <= this._endColArr[id]; c++) {
                removeFromArrayMap(
                    this._colBuckets,
                    this._codec.encodeColBySheetKey(sheetKey, c),
                    id
                );
            }
        } else if (kind === RangeKind.Large) {
            removeFromArraySwap(this._largeRangeIds, id);
        }

        this._activeArr[id] = 0;
        this._kindArr[id] = 0;
        this._freeRangeIds.push(id);
    }

    private _nextRangeEpoch(): void {
        this._rangeEpoch++;

        if (this._rangeEpoch >= 0xFFFFFFFF) {
            this._rangeSeenEpochArr.fill(0);
            this._rangeEpoch = 1;
        }
    }

    private _wasRangeSeen(id: number): boolean {
        return this._rangeSeenEpochArr[id] === this._rangeEpoch;
    }

    private _markRangeSeen(id: number): void {
        this._rangeSeenEpochArr[id] = this._rangeEpoch;
    }

    private _scanWholeCols(
        changed: IUnitRange,
        sheetKey: number,
        cb: (nodeIndex: CalcNodeIndex) => void
    ): void {
        const colCount = rangeColCount(changed);

        if (colCount <= this._wholeCol.size) {
            for (let c = changed.range.startColumn; c <= changed.range.endColumn; c++) {
                forEachDepList(
                    this._wholeCol.get(this._codec.encodeColBySheetKey(sheetKey, c)),
                    cb
                );
            }
            return;
        }

        const startKey = this._codec.encodeColBySheetKey(sheetKey, changed.range.startColumn);
        const endKey = this._codec.encodeColBySheetKey(sheetKey, changed.range.endColumn);

        for (const [key, list] of this._wholeCol) {
            if (startKey <= key && key <= endKey) {
                forEachDepList(list, cb);
            }
        }
    }

    private _scanWholeRows(
        changed: IUnitRange,
        sheetKey: number,
        cb: (nodeIndex: CalcNodeIndex) => void
    ): void {
        const rowCount = rangeRowCount(changed);

        if (rowCount <= this._wholeRow.size) {
            for (let r = changed.range.startRow; r <= changed.range.endRow; r++) {
                forEachDepList(
                    this._wholeRow.get(this._codec.encodeRowBySheetKey(sheetKey, r)),
                    cb
                );
            }
            return;
        }

        const startKey = this._codec.encodeRowBySheetKey(sheetKey, changed.range.startRow);
        const endKey = this._codec.encodeRowBySheetKey(sheetKey, changed.range.endRow);

        for (const [key, list] of this._wholeRow) {
            if (startKey <= key && key <= endKey) {
                forEachDepList(list, cb);
            }
        }
    }

    private _scanRowIndexedRanges(
        changed: IUnitRange,
        sheetKey: number,
        cb: (nodeIndex: CalcNodeIndex) => void
    ): void {
        const rowCount = rangeRowCount(changed);

        if (rowCount <= this._rowBuckets.size) {
            for (let r = changed.range.startRow; r <= changed.range.endRow; r++) {
                this._scanRangeIdBucket(
                    this._rowBuckets.get(this._codec.encodeRowBySheetKey(sheetKey, r)),
                    changed,
                    sheetKey,
                    cb
                );
            }
            return;
        }

        const startKey = this._codec.encodeRowBySheetKey(sheetKey, changed.range.startRow);
        const endKey = this._codec.encodeRowBySheetKey(sheetKey, changed.range.endRow);

        for (const [key, bucket] of this._rowBuckets) {
            if (startKey <= key && key <= endKey) {
                this._scanRangeIdBucket(bucket, changed, sheetKey, cb);
            }
        }
    }

    private _scanColIndexedRanges(
        changed: IUnitRange,
        sheetKey: number,
        cb: (nodeIndex: CalcNodeIndex) => void
    ): void {
        const colCount = rangeColCount(changed);

        if (colCount <= this._colBuckets.size) {
            for (let c = changed.range.startColumn; c <= changed.range.endColumn; c++) {
                this._scanRangeIdBucket(
                    this._colBuckets.get(this._codec.encodeColBySheetKey(sheetKey, c)),
                    changed,
                    sheetKey,
                    cb
                );
            }
            return;
        }

        const startKey = this._codec.encodeColBySheetKey(sheetKey, changed.range.startColumn);
        const endKey = this._codec.encodeColBySheetKey(sheetKey, changed.range.endColumn);

        for (const [key, bucket] of this._colBuckets) {
            if (startKey <= key && key <= endKey) {
                this._scanRangeIdBucket(bucket, changed, sheetKey, cb);
            }
        }
    }

    private _scanRangeIdBucket(
        bucket: number[] | undefined,
        changed: IUnitRange,
        changedSheetKey: number,
        cb: (nodeIndex: CalcNodeIndex) => void
    ): void {
        if (!bucket) return;

        for (let i = 0; i < bucket.length; i++) {
            const id = bucket[i];

            if (!this._activeArr[id]) continue;
            if (this._wasRangeSeen(id)) continue;

            if (this._rangeIntersectsInput(id, changed, changedSheetKey)) {
                this._markRangeSeen(id);
                cb(this._nodeArr[id]);
            }
        }
    }

    private _rangeContainsPoint(
        id: number,
        sheetKey: number,
        row: number,
        col: number
    ): boolean {
        return (
            this._sheetArr[id] === sheetKey &&
            this._startRowArr[id] <= row &&
            row <= this._endRowArr[id] &&
            this._startColArr[id] <= col &&
            col <= this._endColArr[id]
        );
    }

    private _rangeIntersectsInput(id: number, other: IUnitRange, otherSheetKey: number): boolean {
        return (
            this._sheetArr[id] === otherSheetKey &&
            this._startRowArr[id] <= other.range.endRow &&
            this._endRowArr[id] >= other.range.startRow &&
            this._startColArr[id] <= other.range.endColumn &&
            this._endColArr[id] >= other.range.startColumn
        );
    }
}

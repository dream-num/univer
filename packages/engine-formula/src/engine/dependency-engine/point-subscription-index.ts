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
import type { CellId } from './types';
import { normalizeRange, pushToArrayMap, rangeColCount, rangeRowCount, removeFromArrayMap } from './helpers';

/**
 * Index of direct precedent cells subscribed by formula dependencies.
 *
 * It is used when a changed range needs to find only the direct precedent
 * cells that are actually subscribed, without keeping a full sheet-sized cell
 * index.
 */
export class PointSubscriptionIndex {
    private readonly _rowCells = new Map<number, CellId[]>();
    private readonly _colCells = new Map<number, CellId[]>();

    constructor(
        private readonly _codec: CellCodec,
        private readonly _pointScanCellLimit: number
    ) {}

    add(cell: CellId): void {
        const d = this._codec.decodeCell(cell);

        pushToArrayMap(this._rowCells, this._codec.encodeRow(d.unitId, d.sheetId, d.row), cell);
        pushToArrayMap(this._colCells, this._codec.encodeCol(d.unitId, d.sheetId, d.col), cell);
    }

    remove(cell: CellId): void {
        const d = this._codec.decodeCell(cell);

        removeFromArrayMap(this._rowCells, this._codec.encodeRow(d.unitId, d.sheetId, d.row), cell);
        removeFromArrayMap(this._colCells, this._codec.encodeCol(d.unitId, d.sheetId, d.col), cell);
    }

    forEachCellInRange(rangeInput: IUnitRange, cb: (cell: CellId) => void): void {
        const range = normalizeRange(rangeInput);

        const rowCount = rangeRowCount(range);
        const colCount = rangeColCount(range);

        if (this._isSmallArea(rowCount, colCount)) {
            for (let r = range.range.startRow; r <= range.range.endRow; r++) {
                for (let c = range.range.startColumn; c <= range.range.endColumn; c++) {
                    cb(this._codec.encodeCell(range.unitId, range.sheetId, r, c));
                }
            }
            return;
        }

        const rowCost = Math.min(rowCount, this._rowCells.size);
        const colCost = Math.min(colCount, this._colCells.size);

        if (rowCost <= colCost) {
            this._scanRows(range, cb);
        } else {
            this._scanCols(range, cb);
        }
    }

    private _isSmallArea(rowCount: number, colCount: number): boolean {
        if (rowCount <= 0 || colCount <= 0) return true;
        if (rowCount > this._pointScanCellLimit) return false;
        return rowCount * colCount <= this._pointScanCellLimit;
    }

    private _scanRows(range: IUnitRange, cb: (cell: CellId) => void): void {
        const rowCount = rangeRowCount(range);

        if (rowCount <= this._rowCells.size) {
            for (let r = range.range.startRow; r <= range.range.endRow; r++) {
                this._scanRowBucket(this._codec.encodeRow(range.unitId, range.sheetId, r), range, cb);
            }
            return;
        }

        for (const [key] of this._rowCells) {
            const d = this._codec.decodeRowKey(key);

            if (
                d.unitId === range.unitId &&
                d.sheetId === range.sheetId &&
                range.range.startRow <= d.row &&
                d.row <= range.range.endRow
            ) {
                this._scanRowBucket(key, range, cb);
            }
        }
    }

    private _scanCols(range: IUnitRange, cb: (cell: CellId) => void): void {
        const colCount = rangeColCount(range);

        if (colCount <= this._colCells.size) {
            for (let c = range.range.startColumn; c <= range.range.endColumn; c++) {
                this._scanColBucket(this._codec.encodeCol(range.unitId, range.sheetId, c), range, cb);
            }
            return;
        }

        for (const [key] of this._colCells) {
            const d = this._codec.decodeColKey(key);

            if (
                d.unitId === range.unitId &&
                d.sheetId === range.sheetId &&
                range.range.startColumn <= d.col &&
                d.col <= range.range.endColumn
            ) {
                this._scanColBucket(key, range, cb);
            }
        }
    }

    private _scanRowBucket(
        key: number,
        range: IUnitRange,
        cb: (cell: CellId) => void
    ): void {
        const bucket = this._rowCells.get(key);
        if (!bucket) return;

        for (let i = 0; i < bucket.length; i++) {
            const cell = bucket[i];
            const d = this._codec.decodeCell(cell);

            if (
                d.unitId === range.unitId &&
                d.sheetId === range.sheetId &&
                range.range.startColumn <= d.col &&
                d.col <= range.range.endColumn
            ) {
                cb(cell);
            }
        }
    }

    private _scanColBucket(
        key: number,
        range: IUnitRange,
        cb: (cell: CellId) => void
    ): void {
        const bucket = this._colCells.get(key);
        if (!bucket) return;

        for (let i = 0; i < bucket.length; i++) {
            const cell = bucket[i];
            const d = this._codec.decodeCell(cell);

            if (
                d.unitId === range.unitId &&
                d.sheetId === range.sheetId &&
                range.range.startRow <= d.row &&
                d.row <= range.range.endRow
            ) {
                cb(cell);
            }
        }
    }
}

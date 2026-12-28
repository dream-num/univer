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
import type { CalcNodeIndex, ExternalNodeId } from './types';
import { normalizeRange, pushToArrayMap, rangeColCount, rangeRowCount, removeFromArrayMap } from './helpers';

/**
 * Spatial index for active `CellFormula` nodes.
 *
 * Range precedents use this index to discover formula cells inside a range
 * for topological ordering, cycle checks, and `includeFormulaCells` dirty
 * marking.
 */
export class FormulaCellIndex {
    private readonly _rowBuckets = new Map<number, CalcNodeIndex[]>();
    private readonly _colBuckets = new Map<number, CalcNodeIndex[]>();

    constructor(
        private readonly _codec: CellCodec,
        private readonly _indexToNodeId: ExternalNodeId[]
    ) {}

    addFormulaCell(formulaCell: number, nodeIndex: CalcNodeIndex): void {
        const d = this._codec.decodeCell(formulaCell);

        pushToArrayMap(
            this._rowBuckets,
            this._codec.encodeRow(d.unitId, d.sheetId, d.row),
            nodeIndex
        );

        pushToArrayMap(
            this._colBuckets,
            this._codec.encodeCol(d.unitId, d.sheetId, d.col),
            nodeIndex
        );
    }

    addFormulaCellByPosition(sheetKey: number, row: number, col: number, nodeIndex: CalcNodeIndex): void {
        pushToArrayMap(
            this._rowBuckets,
            this._codec.encodeRowBySheetKey(sheetKey, row),
            nodeIndex
        );

        pushToArrayMap(
            this._colBuckets,
            this._codec.encodeColBySheetKey(sheetKey, col),
            nodeIndex
        );
    }

    removeFormulaCell(formulaCell: number, nodeIndex: CalcNodeIndex): void {
        const d = this._codec.decodeCell(formulaCell);

        removeFromArrayMap(
            this._rowBuckets,
            this._codec.encodeRow(d.unitId, d.sheetId, d.row),
            nodeIndex
        );

        removeFromArrayMap(
            this._colBuckets,
            this._codec.encodeCol(d.unitId, d.sheetId, d.col),
            nodeIndex
        );
    }

    forEachFormulaInRange(
        rangeInput: IUnitRange,
        cb: (nodeIndex: CalcNodeIndex) => boolean | void
    ): boolean {
        const range = normalizeRange(rangeInput);

        const rowCount = rangeRowCount(range);
        const colCount = rangeColCount(range);

        if (rowCount <= colCount) {
            return this._scanRows(range, cb);
        }

        return this._scanCols(range, cb);
    }

    private _scanRows(
        range: IUnitRange,
        cb: (nodeIndex: CalcNodeIndex) => boolean | void
    ): boolean {
        const rowCount = rangeRowCount(range);

        if (rowCount <= this._rowBuckets.size) {
            for (let r = range.range.startRow; r <= range.range.endRow; r++) {
                if (this._scanRowBucket(this._codec.encodeRow(range.unitId, range.sheetId, r), range, cb) === false) {
                    return false;
                }
            }
            return true;
        }

        for (const [key] of this._rowBuckets) {
            const d = this._codec.decodeRowKey(key);

            if (
                d.unitId === range.unitId &&
                d.sheetId === range.sheetId &&
                range.range.startRow <= d.row &&
                d.row <= range.range.endRow
            ) {
                if (this._scanRowBucket(key, range, cb) === false) {
                    return false;
                }
            }
        }

        return true;
    }

    private _scanCols(
        range: IUnitRange,
        cb: (nodeIndex: CalcNodeIndex) => boolean | void
    ): boolean {
        const colCount = rangeColCount(range);

        if (colCount <= this._colBuckets.size) {
            for (let c = range.range.startColumn; c <= range.range.endColumn; c++) {
                if (this._scanColBucket(this._codec.encodeCol(range.unitId, range.sheetId, c), range, cb) === false) {
                    return false;
                }
            }
            return true;
        }

        for (const [key] of this._colBuckets) {
            const d = this._codec.decodeColKey(key);

            if (
                d.unitId === range.unitId &&
                d.sheetId === range.sheetId &&
                range.range.startColumn <= d.col &&
                d.col <= range.range.endColumn
            ) {
                if (this._scanColBucket(key, range, cb) === false) {
                    return false;
                }
            }
        }

        return true;
    }

    private _scanRowBucket(
        key: number,
        range: IUnitRange,
        cb: (nodeIndex: CalcNodeIndex) => boolean | void
    ): boolean {
        const bucket = this._rowBuckets.get(key);
        if (!bucket) return true;

        for (let i = 0; i < bucket.length; i++) {
            const nodeIndex = bucket[i];
            const cell = this._indexToNodeId[nodeIndex] as number;
            const d = this._codec.decodeCell(cell);

            if (
                d.unitId === range.unitId &&
                d.sheetId === range.sheetId &&
                range.range.startColumn <= d.col &&
                d.col <= range.range.endColumn
            ) {
                if (cb(nodeIndex) === false) {
                    return false;
                }
            }
        }

        return true;
    }

    private _scanColBucket(
        key: number,
        range: IUnitRange,
        cb: (nodeIndex: CalcNodeIndex) => boolean | void
    ): boolean {
        const bucket = this._colBuckets.get(key);
        if (!bucket) return true;

        for (let i = 0; i < bucket.length; i++) {
            const nodeIndex = bucket[i];
            const cell = this._indexToNodeId[nodeIndex] as number;
            const d = this._codec.decodeCell(cell);

            if (
                d.unitId === range.unitId &&
                d.sheetId === range.sheetId &&
                range.range.startRow <= d.row &&
                d.row <= range.range.endRow
            ) {
                if (cb(nodeIndex) === false) {
                    return false;
                }
            }
        }

        return true;
    }
}

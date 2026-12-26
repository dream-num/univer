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

import { Subject } from 'rxjs';
import type { IBoundingBox } from '../shared/rbush';
import type { IRuntimeSpanSource } from './runtime-span-source';
import type { IRange } from './typedef';
import { LRUMap, Rectangle, Tools } from '../shared';
import { Disposable } from '../shared/lifecycle';
import { RBush } from '../shared/rbush';
import { createRuntimeSpanSource } from './runtime-span-source';
import { RANGE_TYPE } from './typedef';

export class SpanModel extends Disposable {
    private readonly _runtimeSpansChanged$ = new Subject<void>();
    /** Signals when consumers should read the updated runtime spans. */
    readonly runtimeSpansChanged$ = this._runtimeSpansChanged$.asObservable();
    private _runtimeSource: IRuntimeSpanSource | undefined;
    private _onRuntimeInvalidated: ((sourceIds: string[], previous: readonly IRange[]) => void) | undefined;
    private _nativeIndex: RBush<IBoundingBox & { range: IRange }> | undefined;
    /**
     * @property Cache for RANGE_TYPE.NORMAL
     */
    private _cellCache: Map<number, Map<number, number>> = new Map();
    /**
     * @property Cache for RANGE_TYPE.ROW
     */
    private _rowCache: Map<number, number> = new Map();
    /**
     * @property Cache for RANGE_TYPE.COLUMN
     */
    private _columnCache: Map<number, number> = new Map();
    /**
     * @property Whether has RANGE_TYPE.ROW
     */
    private _hasRow: boolean = false;
    /**
     * @property Whether has RANGE_TYPE.COLUMN
     */
    private _hasColumn: boolean = false;
    /**
     * @property Whether has RANGE_TYPE.ALL
     */
    private _hasAll: boolean = false;
    /**
     * @property Index for RANGE_TYPE.ALL
     */
    private _allIndex: number = -1;

    /**
     * @property the original merge data
     */
    private _mergeData: IRange[];

    private _rangeMap: LRUMap<string, number[]> = new LRUMap<string, number[]>(50000);

    constructor(mergeData: IRange[]) {
        super();
        this._init(mergeData.concat());
    }

    private _init(mergeData: IRange[]) {
        this._mergeData = mergeData;
        this._createCache(mergeData);
    }

    private _clearCache() {
        this._cellCache.clear();
        this._rowCache.clear();
        this._columnCache.clear();
        this._hasAll = false;
        this._allIndex = -1;
        this._rangeMap.clear();
        this._hasColumn = false;
        this._hasRow = false;
    }

    private _createCache(mergeData: IRange[]) {
        let index = 0;
        for (const range of mergeData) {
            const { rangeType } = range;
            if (rangeType === RANGE_TYPE.ROW) {
                this._createRowCache(range, index);
            } else if (rangeType === RANGE_TYPE.COLUMN) {
                this._createColumnCache(range, index);
            } else if (rangeType === RANGE_TYPE.ALL) {
                this._createCellAllCache(index);
            } else {
                this._createCellCache(range, index);
            }
            index++;
        }
    }

    /**
     * Rebuild the merge data cache when the merge data is changed.
     * @param {IRange[]} mergeData
     */
    rebuild(mergeData: IRange[]) {
        this._clearCache();
        this._init(mergeData.concat());
        this._nativeIndex = undefined;
        this._invalidateConflictingRuntimeSpans();
    }

    private _createRowCache(range: IRange, index: number) {
        const { startRow, endRow } = range;
        for (let i = startRow; i <= endRow; i++) {
            this._rowCache.set(i, index);
            this._hasRow = true;
        }
    }

    private _createColumnCache(range: IRange, index: number) {
        const { startColumn, endColumn } = range;
        for (let i = startColumn; i <= endColumn; i++) {
            this._columnCache.set(i, index);
            this._hasColumn = true;
        }
    }

    private _createCellAllCache(index: number) {
        this._hasAll = true;
        this._allIndex = index;
    }

    private _createCellCache(range: IRange, index: number) {
        for (let i = range.startRow; i <= range.endRow; i++) {
            let columnCache = this._cellCache.get(i);
            if (columnCache == null) {
                columnCache = new Map();
                this._cellCache.set(i, columnCache);
            }
            for (let j = range.startColumn; j <= range.endColumn; j++) {
                columnCache.set(j, index);
            }
        }
    }

    public add(range: IRange) {
        this._mergeData.push(range);
        this._clearCache();
        this._createCache(this._mergeData);
        this._nativeIndex = undefined;
        this._invalidateConflictingRuntimeSpans();
    }

    public remove(row: number, column: number) {
        const index = this._getMergeDataIndex(row, column);
        if (index !== -1) {
            this._mergeData.splice(index, 1);
            this._clearCache();
            this._createCache(this._mergeData);
            this._nativeIndex = undefined;
        }
    }

    public getMergedCell(row: number, column: number) {
        if (!this._mergeData.length && !this._runtimeSource?.hasRanges) {
            return null;
        }
        const index = this._getMergeDataIndex(row, column);
        if (index !== -1) {
            return this._mergeData[index];
        }
        return this._runtimeSource?.find(row, column)?.range ?? null;
    }

    /**
     * Return index of merge data if (row,col) is in merge range. -1 means not in merge range.
     * @param row
     * @param column
     * @returns {number} index of merge range.
     */
    public getMergeDataIndex(row: number, column: number) {
        return this._getMergeDataIndex(row, column);
    }

    public isRowContainsMergedCell(row: number) {
        if (this._hasAll) {
            return true;
        }
        if (!Tools.isEmptyObject(this._columnCache)) {
            return true;
        }
        return this._mergeData.some((mergedCell) => mergedCell.startRow <= row && row <= mergedCell.endRow)
            || !!this._runtimeSource?.intersect(row, 0, row, Number.MAX_SAFE_INTEGER).length;
    }

    public isColumnContainsMergedCell(column: number) {
        if (this._hasAll) {
            return true;
        }
        if (!Tools.isEmptyObject(this._rowCache)) {
            return true;
        }
        return this._mergeData.some((mergedCell) => mergedCell.startColumn <= column && column <= mergedCell.endColumn)
            || !!this._runtimeSource?.intersect(0, column, Number.MAX_SAFE_INTEGER, column).length;
    }

    public getMergedCellRange(startRow: number, startColumn: number, endRow: number, endColumn: number) {
        const native = this._getOrdinaryMergedCellRange(startRow, startColumn, endRow, endColumn);
        if (!this._runtimeSource?.hasRanges) {
            return native;
        }
        return native.concat(this._runtimeSource.intersect(startRow, startColumn, endRow, endColumn).map((item) => ({ ...item.range })));
    }

    private _getOrdinaryMergedCellRange(startRow: number, startColumn: number, endRow: number, endColumn: number) {
        const ranges: IRange[] = [];

        const key = `${startRow}-${startColumn}-${endRow}-${endColumn}`;
        if (this._rangeMap.has(key)) {
            return this._getRangeFromCache(key);
        }
        let index = 0;
        const indexes: number[] = [];
        for (const range of this._mergeData || []) {
            if (Rectangle.intersects(range, {
                startRow,
                endRow,
                startColumn,
                endColumn,
            })) {
                ranges.push({
                    ...range,
                });
                indexes.push(index);
            }
            index++;
        }
        this._rangeMap.set(key, indexes);
        return ranges;
    }

    private _getRangeFromCache(key: string) {
        const indexes = this._rangeMap.get(key) || [];
        const ranges: IRange[] = [];
        for (const index of indexes) {
            ranges.push({
                ...this._mergeData[index],
            });
        }
        return ranges;
    }

    private _getMergeDataIndex(row: number, column: number) {
        if (this._hasAll) {
            return this._allIndex;
        }

        if (this._hasRow) {
            const rowValue = this._rowCache.get(row);
            if (rowValue !== undefined) {
                return rowValue;
            }
        }

        if (this._hasColumn) {
            const columnValue = this._columnCache.get(column);
            if (columnValue !== undefined) {
                return columnValue;
            }
        }

        const cellValue = this._cellCache.get(row)?.get(column);
        if (cellValue !== undefined) {
            return cellValue;
        }
        return -1;
    }

    public getMergeDataSnapshot() {
        return this._mergeData;
    }

    /** Whether the worksheet has persisted merges or runtime spans. */
    hasMergedCells(): boolean {
        return this._mergeData.length > 0 || !!this._runtimeSource?.hasRanges;
    }

    /** Return copies of both persisted and derived ranges for display and hit testing. */
    getEffectiveMergeData(): IRange[] {
        return [...this._mergeData, ...this._runtimeSource?.getRanges() ?? []].map((range) => ({ ...range }));
    }

    /** Return the native merge index, runtime identity, or undefined for an unmerged cell. */
    getMergeIdentity(row: number, column: number): string | number | undefined {
        const index = this._getMergeDataIndex(row, column);
        return index === -1 ? this._runtimeSource?.find(row, column)?.identity : index;
    }

    /** Return the derived ranges grouped by owner on this worksheet. */
    getRuntimeSpanSources(): ReadonlyMap<string, readonly IRange[]> {
        return this._runtimeSource?.getSources() ?? new Map();
    }

    /** Return the active runtime projection, if one is attached. */
    getRuntimeSpanSource(): IRuntimeSpanSource | undefined {
        return this._runtimeSource;
    }

    /** Called by the owner after all geometry and companion projections have been published. */
    notifyRuntimeSpansChanged(): void {
        this._runtimeSpansChanged$.next();
    }

    /** Build a projection without publishing it. Overlaps with persisted merges throw a RangeError. */
    prepareRuntimeSpans(sources: ReadonlyMap<string, readonly IRange[]>): IRuntimeSpanSource {
        const prepared = createRuntimeSpanSource(sources);
        for (const range of prepared.getRanges()) {
            if (this.getNativeMergedCellRange(range.startRow, range.startColumn, range.endRow, range.endColumn).length) {
                throw new RangeError('Runtime span overlaps a native merge');
            }
        }
        return prepared;
    }

    /** Attach or clear a projection and its callback for owners invalidated by worksheet edits. */
    setRuntimeSpanSource(source: IRuntimeSpanSource | undefined, onInvalidated?: (sourceIds: string[], previous: readonly IRange[]) => void): void {
        this._runtimeSource = source;
        this._onRuntimeInvalidated = onInvalidated;
        if (!source?.hasRanges) {
            this._nativeIndex = undefined;
        }
    }

    /** Return only persisted merges intersecting the inclusive rectangle. */
    getNativeMergedCellRange(startRow: number, startColumn: number, endRow: number, endColumn: number): IRange[] {
        if (!this._mergeData.length) {
            return [];
        }
        if (!this._nativeIndex) {
            this._nativeIndex = new RBush();
            this._nativeIndex.load(this._mergeData.map((range) => {
                const allRows = range.rangeType === RANGE_TYPE.COLUMN || range.rangeType === RANGE_TYPE.ALL;
                const allColumns = range.rangeType === RANGE_TYPE.ROW || range.rangeType === RANGE_TYPE.ALL;
                return { range, minX: allColumns ? 0 : range.startColumn, minY: allRows ? 0 : range.startRow, maxX: allColumns ? Number.MAX_SAFE_INTEGER : range.endColumn, maxY: allRows ? Number.MAX_SAFE_INTEGER : range.endRow };
            }));
        }
        return this._nativeIndex.search({ minX: startColumn, minY: startRow, maxX: endColumn, maxY: endRow }).map((entry) => entry.range);
    }

    private _invalidateConflictingRuntimeSpans(): void {
        if (!this._runtimeSource?.hasRanges) {
            return;
        }
        const owners = new Set<string>();
        for (const [sourceId, ranges] of this._runtimeSource.getSources()) {
            if (ranges.some((range) => this.getNativeMergedCellRange(range.startRow, range.startColumn, range.endRow, range.endColumn).length)) {
                owners.add(sourceId);
            }
        }
        this._withdrawRuntimeSources(owners);
    }

    /** Withdraw complete derived owners affected by a committed coordinate change. */
    invalidateRuntimeSpans(range: IRange): void {
        if (!this._runtimeSource?.hasRanges) {
            return;
        }
        const matches = this._runtimeSource.intersect(range.startRow, range.startColumn, range.endRow, range.endColumn);
        this._withdrawRuntimeSources(new Set(matches.map((match) => match.sourceId)));
    }

    /** Whether any derived span intersects the specified cell, row, column or sheet range. */
    hasRuntimeSpansInRange(range: IRange): boolean {
        const allRows = range.rangeType === RANGE_TYPE.COLUMN || range.rangeType === RANGE_TYPE.ALL;
        const allColumns = range.rangeType === RANGE_TYPE.ROW || range.rangeType === RANGE_TYPE.ALL;
        return !!this._runtimeSource?.intersect(allRows ? 0 : range.startRow, allColumns ? 0 : range.startColumn, allRows ? Number.MAX_SAFE_INTEGER : range.endRow, allColumns ? Number.MAX_SAFE_INTEGER : range.endColumn).length;
    }

    private _withdrawRuntimeSources(owners: ReadonlySet<string>): void {
        if (!owners.size || !this._runtimeSource) {
            return;
        }
        const previous = this._runtimeSource;
        this._runtimeSource = previous.withoutSources(owners);
        if (!this._runtimeSource.hasRanges) {
            this._nativeIndex = undefined;
        }
        this._onRuntimeInvalidated?.([...owners], previous.getRanges());
    }

    override dispose() {
        this._clearCache();
        this._mergeData = [];
        this._runtimeSource = undefined;
        this._onRuntimeInvalidated = undefined;
        this._nativeIndex = undefined;
        this._runtimeSpansChanged$.complete();
        super.dispose();
    }
}

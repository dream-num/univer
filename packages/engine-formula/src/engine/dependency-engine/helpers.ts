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
import { createUniverError, UniverErrorCode } from '@univerjs/core';
import type { CalcNodeIndex, DepList, ExternalNodeId, ICalcNodeRef, IDecodedCell, IDynamicResolver } from './types';

export function createAddressDependencyResolver(ranges: IUnitRange[]): IDynamicResolver {
    const signature = ranges.map(({ unitId, sheetId, range }) => [
        unitId,
        sheetId,
        range.startRow,
        range.endRow,
        range.startColumn,
        range.endColumn,
    ].join(':')).sort().join('|');
    return () => ({ signature, ranges, status: ranges.length > 0 ? 'resolved' : 'unknown' });
}

/**
 * Shared low-level helpers for dependency storage.
 *
 * These utilities are intentionally small and allocation-aware because the
 * dependency engine calls them in hot paths such as paste, fill, and dirty
 * propagation.
 */

export function assertCellNodeId(id: ExternalNodeId): asserts id is number {
    if (typeof id !== 'number') {
        throw createUniverError(TypeError, UniverErrorCode.FORMULA_CALCULATION, 'CellFormula node id must be a numeric CellId');
    }
}

export function normalizeRange(r: IUnitRange): IUnitRange {
    const { startRow, endRow, startColumn, endColumn } = r.range;

    if (startRow <= endRow && startColumn <= endColumn) {
        return r;
    }

    const normalizedStartRow = startRow < endRow ? startRow : endRow;
    const normalizedEndRow = startRow < endRow ? endRow : startRow;
    const normalizedStartColumn = startColumn < endColumn ? startColumn : endColumn;
    const normalizedEndColumn = startColumn < endColumn ? endColumn : startColumn;

    return {
        ...r,
        range: {
            ...r.range,
            startRow: normalizedStartRow,
            endRow: normalizedEndRow,
            startColumn: normalizedStartColumn,
            endColumn: normalizedEndColumn,
        },
    };
}

export function rangeRowCount(r: IUnitRange): number {
    return r.range.endRow - r.range.startRow + 1;
}

export function rangeColCount(r: IUnitRange): number {
    return r.range.endColumn - r.range.startColumn + 1;
}

export function rangeContainsCell(r: IUnitRange, d: IDecodedCell): boolean {
    return (
        r.unitId === d.unitId &&
        r.sheetId === d.sheetId &&
        r.range.startRow <= d.row &&
        d.row <= r.range.endRow &&
        r.range.startColumn <= d.col &&
        d.col <= r.range.endColumn
    );
}

export function uniqueSortedNumbers(values: readonly number[] | undefined): number[] {
    if (!values || values.length === 0) return [];
    if (values.length === 1) return [values[0]];

    const arr = values.slice().sort((a, b) => a - b);

    let write = 1;
    for (let read = 1; read < arr.length; read++) {
        if (arr[read] !== arr[write - 1]) {
            arr[write++] = arr[read];
        }
    }

    arr.length = write;
    return arr;
}

export function pushToArrayMap<K>(map: Map<K, number[]>, key: K, value: number): void {
    let arr = map.get(key);

    if (!arr) {
        arr = [];
        map.set(key, arr);
    }

    arr.push(value);
}

export function removeFromArraySwap(arr: number[], value: number): boolean {
    const idx = arr.indexOf(value);
    if (idx < 0) return false;

    const last = arr.pop()!;

    if (idx < arr.length) {
        arr[idx] = last;
    }

    return true;
}

export function removeFromArrayMap<K>(map: Map<K, number[]>, key: K, value: number): void {
    const arr = map.get(key);
    if (!arr) return;

    removeFromArraySwap(arr, value);

    if (arr.length === 0) {
        map.delete(key);
    }
}

export function depListAdd(list: DepList | undefined, value: CalcNodeIndex): DepList {
    if (list === undefined) {
        return value;
    }

    if (typeof list === 'number') {
        if (list === value) return list;
        return [list, value];
    }

    for (let i = 0; i < list.length; i++) {
        if (list[i] === value) return list;
    }

    list.push(value);
    return list;
}

export function depListRemove(
    list: DepList | undefined,
    value: CalcNodeIndex
): DepList | undefined {
    if (list === undefined) return undefined;

    if (typeof list === 'number') {
        return list === value ? undefined : list;
    }

    const idx = list.indexOf(value);
    if (idx < 0) return list;

    if (list.length === 1) {
        return undefined;
    }

    if (list.length === 2) {
        return list[1 - idx];
    }

    const last = list.pop()!;

    if (idx < list.length) {
        list[idx] = last;
    }

    return list;
}

export function forEachDepList(
    list: DepList | undefined,
    cb: (nodeIndex: CalcNodeIndex) => void
): void {
    if (list === undefined) return;

    if (typeof list === 'number') {
        cb(list);
        return;
    }

    for (let i = 0; i < list.length; i++) {
        cb(list[i]);
    }
}

export function addToDepMap<K>(
    map: Map<K, DepList>,
    key: K,
    nodeIndex: CalcNodeIndex
): void {
    const old = map.get(key);
    const next = depListAdd(old, nodeIndex);
    map.set(key, next);
}

export function removeFromDepMap<K>(
    map: Map<K, DepList>,
    key: K,
    nodeIndex: CalcNodeIndex
): void {
    const old = map.get(key);
    if (old === undefined) return;

    const next = depListRemove(old, nodeIndex);

    if (next === undefined) {
        map.delete(key);
    } else {
        map.set(key, next);
    }
}

export function growUintEightArray(oldArr: Uint8Array, minCapacity: number): Uint8Array {
    if (oldArr.length >= minCapacity) return oldArr;

    let nextCapacity = Math.max(16, oldArr.length);
    while (nextCapacity < minCapacity) nextCapacity *= 2;

    const next = new Uint8Array(nextCapacity);
    next.set(oldArr);
    return next;
}

export function growUintThirtyTwoArray(oldArr: Uint32Array, minCapacity: number): Uint32Array {
    if (oldArr.length >= minCapacity) return oldArr;

    let nextCapacity = Math.max(16, oldArr.length);
    while (nextCapacity < minCapacity) nextCapacity *= 2;

    const next = new Uint32Array(nextCapacity);
    next.set(oldArr);
    return next;
}

export function uniqueNodeRefs(values: readonly ICalcNodeRef[] | undefined): ICalcNodeRef[] {
    if (!values || values.length === 0) return [];

    const seen = new Set<string>();
    const out: ICalcNodeRef[] = [];

    for (let i = 0; i < values.length; i++) {
        const ref = values[i];
        const key = `${ref.type}:${String(ref.id)}`;

        if (seen.has(key)) continue;

        seen.add(key);
        out.push(ref);
    }

    return out;
}

/**
 * Coalesce only ranges with the same row span or the same column span.
 *
 * We do not merge L-shaped areas into a larger rectangle because that would
 * create too many false-positive dependents.
 */
export function coalesceAlignedRanges(rangeInputs: IUnitRange[]): IUnitRange[] {
    if (rangeInputs.length <= 1) {
        const out = new Array<IUnitRange>(rangeInputs.length);

        for (let i = 0; i < rangeInputs.length; i++) {
            out[i] = normalizeRange(rangeInputs[i]);
        }

        return out;
    }

    const normalized = new Array<IUnitRange>(rangeInputs.length);

    for (let i = 0; i < rangeInputs.length; i++) {
        normalized[i] = normalizeRange(rangeInputs[i]);
    }

    const pass1 = mergeRangesWithSameRows(normalized);
    const pass2 = mergeRangesWithSameCols(pass1);

    return pass2;
}

function mergeRangesWithSameRows(ranges: IUnitRange[]): IUnitRange[] {
    const arr = ranges.slice().sort((a, b) => {
        const unitCmp = a.unitId.localeCompare(b.unitId);
        if (unitCmp !== 0) return unitCmp;
        const sheetCmp = a.sheetId.localeCompare(b.sheetId);
        if (sheetCmp !== 0) return sheetCmp;
        if (a.range.startRow !== b.range.startRow) return a.range.startRow - b.range.startRow;
        if (a.range.endRow !== b.range.endRow) return a.range.endRow - b.range.endRow;
        if (a.range.startColumn !== b.range.startColumn) return a.range.startColumn - b.range.startColumn;
        return a.range.endColumn - b.range.endColumn;
    });

    const out: IUnitRange[] = [];

    for (const r of arr) {
        const last = out[out.length - 1];

        if (
            last &&
            last.unitId === r.unitId &&
            last.sheetId === r.sheetId &&
            last.range.startRow === r.range.startRow &&
            last.range.endRow === r.range.endRow &&
            r.range.startColumn <= last.range.endColumn + 1
        ) {
            if (r.range.endColumn > last.range.endColumn) {
                last.range.endColumn = r.range.endColumn;
            }
        } else {
            out.push({ ...r, range: { ...r.range } });
        }
    }

    return out;
}

function mergeRangesWithSameCols(ranges: IUnitRange[]): IUnitRange[] {
    const arr = ranges.slice().sort((a, b) => {
        const unitCmp = a.unitId.localeCompare(b.unitId);
        if (unitCmp !== 0) return unitCmp;
        const sheetCmp = a.sheetId.localeCompare(b.sheetId);
        if (sheetCmp !== 0) return sheetCmp;
        if (a.range.startColumn !== b.range.startColumn) return a.range.startColumn - b.range.startColumn;
        if (a.range.endColumn !== b.range.endColumn) return a.range.endColumn - b.range.endColumn;
        if (a.range.startRow !== b.range.startRow) return a.range.startRow - b.range.startRow;
        return a.range.endRow - b.range.endRow;
    });

    const out: IUnitRange[] = [];

    for (const r of arr) {
        const last = out[out.length - 1];

        if (
            last &&
            last.unitId === r.unitId &&
            last.sheetId === r.sheetId &&
            last.range.startColumn === r.range.startColumn &&
            last.range.endColumn === r.range.endColumn &&
            r.range.startRow <= last.range.endRow + 1
        ) {
            if (r.range.endRow > last.range.endRow) {
                last.range.endRow = r.range.endRow;
            }
        } else {
            out.push({ ...r, range: { ...r.range } });
        }
    }

    return out;
}

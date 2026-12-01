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

import type { IWorkbookData, IWorksheetData } from '@univerjs/core';
import { UniverInstanceType } from '@univerjs/core';

export const SHEET_ROW_JSON_CODEC_ID = 'sheet-row-json-v1';

const DEFAULT_SHEET_MIN_CELLS = 16384;
const DEFAULT_SHEET_BATCH_CELLS = 8192;
const DEFAULT_SHEET_MAX_CHUNK_BYTES = 512 * 1024;

export interface ISnapshotChunkPayload {
    sheetId: string;
    /** Row-sliced JSON string for JSON-lossless cells (fast path). */
    json?: string;
    /** Row-sliced cells requiring native Structured Clone (e.g. Date, Map, Set, non-finite numbers). */
    structuredRows?: Record<string, Record<string, unknown>>;
    cellCount: number;
    /** Reserved for future zero-copy binary codecs (e.g. Transferable ArrayBuffer). */
    transfer?: Transferable[];
}

export interface ISnapshotChunkCodec<TSnapshot = unknown> {
    readonly codecId: string;
    readonly type: UniverInstanceType;
    /** Return true when the snapshot should be transferred via chunked sync. */
    shouldChunk(snapshot: TSnapshot): boolean;
    /** Return a shallow metadata snapshot with large payload fields stripped. */
    extractMetadata(snapshot: TSnapshot): TSnapshot;
    /** Lazily yield serialized chunks according to this codec's slicing strategy. */
    iterateChunks(snapshot: TSnapshot): Generator<ISnapshotChunkPayload>;
    /** Atomically validate and merge a chunk payload into the target snapshot. */
    applyChunk(target: TSnapshot, payload: ISnapshotChunkPayload): void;
}

export interface ISheetRowJsonCodecOptions {
    minCells?: number;
    batchCells?: number;
    maxChunkBytes?: number;
}

const own = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key);

function isNonNegativeIntKey(key: string): boolean {
    if (typeof key !== 'string' || key.length === 0) {
        return false;
    }
    const num = Number(key);
    return Number.isSafeInteger(num) && num >= 0 && String(num) === key;
}

function isJsonLosslessPrimitive(value: unknown): boolean {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') {
        return true;
    }
    if (typeof value === 'number') {
        return Number.isFinite(value) && !Object.is(value, -0);
    }
    return false;
}

function isJsonLosslessArray(arr: unknown[], seen: WeakSet<object>): boolean {
    if (Object.getPrototypeOf(arr) !== Array.prototype || Object.keys(arr).length !== arr.length) {
        return false;
    }
    for (let i = 0; i < arr.length; i++) {
        if (!isJsonLosslessValue(arr[i], seen)) {
            return false;
        }
    }
    return true;
}

function isJsonLosslessPlainObject(obj: Record<string, unknown>, seen: WeakSet<object>): boolean {
    if (Object.getPrototypeOf(obj) !== Object.prototype) {
        return false;
    }
    for (const key in obj) {
        if (!own(obj, key)) {
            continue;
        }
        if (key === 'toJSON' || key === '__proto__') {
            return false;
        }
        if (!isJsonLosslessValue(obj[key], seen)) {
            return false;
        }
    }
    return true;
}

function isJsonLosslessValue(value: unknown, seen?: WeakSet<object>): boolean {
    if (isJsonLosslessPrimitive(value)) {
        return true;
    }
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    const visited = seen ?? new WeakSet<object>();
    if (visited.has(value)) {
        return false;
    }
    visited.add(value);
    return Array.isArray(value)
        ? isJsonLosslessArray(value, visited)
        : isJsonLosslessPlainObject(value as Record<string, unknown>, visited);
}

function isJsonLosslessCell(rawCell: unknown): boolean {
    if (rawCell === null) {
        return true;
    }
    if (typeof rawCell !== 'object') {
        return isJsonLosslessPrimitive(rawCell);
    }
    if (Object.getPrototypeOf(rawCell) !== Object.prototype) {
        return false;
    }
    const cell = rawCell as Record<string, unknown>;
    let visited: WeakSet<object> | undefined;
    for (const key in cell) {
        if (!own(cell, key)) {
            continue;
        }
        if (key === 'toJSON' || key === '__proto__') {
            return false;
        }
        const val = cell[key];
        if (isJsonLosslessPrimitive(val)) {
            continue;
        }
        if (typeof val !== 'object' || val === null) {
            return false;
        }
        visited = visited ?? new WeakSet<object>([cell]);
        if (!isJsonLosslessValue(val, visited)) {
            return false;
        }
    }
    return true;
}

function measureCellBytes(rawCell: unknown): number {
    let bytes = 24;
    const cell = rawCell as {
        v?: unknown;
        f?: unknown;
        s?: unknown;
        p?: { body?: { dataStream?: string } };
        custom?: unknown;
    } | null | undefined;
    if (!cell || typeof cell !== 'object') {
        return bytes;
    }
    if (typeof cell.v === 'string') {
        bytes += cell.v.length;
    }
    if (typeof cell.f === 'string') {
        bytes += cell.f.length;
    }
    if (cell.s && typeof cell.s === 'object') {
        bytes += 160;
    }
    if (cell.p?.body?.dataStream) {
        bytes += cell.p.body.dataStream.length * 2;
    }
    if (cell.custom && typeof cell.custom === 'object') {
        bytes += 128;
    }
    return bytes;
}

interface IRowMeasurement {
    cols: number;
    approxBytes: number;
    hasNonJsonCell: boolean;
}

function measureRow(rowObj: Record<string, unknown>): IRowMeasurement {
    let cols = 0;
    let approxBytes = 16;
    let hasNonJsonCell = false;
    for (const key in rowObj) {
        if (!own(rowObj, key)) {
            continue;
        }
        cols++;
        const cell = rowObj[key];
        approxBytes += measureCellBytes(cell);
        if (!hasNonJsonCell && !isJsonLosslessCell(cell)) {
            hasNonJsonCell = true;
        }
    }
    return { cols, approxBytes, hasNonJsonCell };
}

/**
 * Default chunk codec for spreadsheets (`UNIVER_SHEET`).
 *
 * Slices `cellData` along row (and column, for wide/byte-heavy rows) boundaries and serializes
 * JSON-lossless cells via `JSON.stringify`, while routing cells with non-JSON-lossless values
 * (such as `Date`, `Map`, `Set`, non-finite numbers, `-0`, typed arrays, or `undefined` properties)
 * through native Structured Clone (`structuredRows`) so every workbook preserves exact
 * Structured Clone semantics.
 */
export class SheetRowJsonSnapshotCodec implements ISnapshotChunkCodec<IWorkbookData> {
    readonly codecId = SHEET_ROW_JSON_CODEC_ID;
    readonly type = UniverInstanceType.UNIVER_SHEET;

    private readonly _minCells: number;
    private readonly _batchCells: number;
    private readonly _maxChunkBytes: number;

    constructor(options: ISheetRowJsonCodecOptions = {}) {
        this._minCells = options.minCells ?? DEFAULT_SHEET_MIN_CELLS;
        this._batchCells = options.batchCells ?? DEFAULT_SHEET_BATCH_CELLS;
        this._maxChunkBytes = options.maxChunkBytes ?? DEFAULT_SHEET_MAX_CHUNK_BYTES;
    }

    shouldChunk(snapshot: IWorkbookData): boolean {
        if (!snapshot?.sheets || this._minCells <= 0) {
            return false;
        }

        let count = 0;
        for (const sheetId in snapshot.sheets) {
            if (!own(snapshot.sheets, sheetId)) {
                continue;
            }
            const cellData = snapshot.sheets[sheetId]?.cellData;
            if (!cellData) {
                continue;
            }
            count += this._countSheetCellsUpTo(cellData as Record<string, Record<string, unknown>>, this._minCells - count);
            if (count >= this._minCells) {
                return true;
            }
        }
        return false;
    }

    extractMetadata(snapshot: IWorkbookData): IWorkbookData {
        const sheets: Record<string, Partial<IWorksheetData>> = Object.create(null);
        for (const [id, sheet] of Object.entries(snapshot.sheets)) {
            sheets[id] = { ...sheet, cellData: {} };
        }
        return { ...snapshot, sheets };
    }

    * iterateChunks(snapshot: IWorkbookData): Generator<ISnapshotChunkPayload> {
        for (const [sheetId, sheet] of Object.entries(snapshot.sheets ?? {})) {
            const cellData = sheet?.cellData;
            if (!cellData) {
                continue;
            }
            yield* this._iterateSheetChunks(sheetId, cellData as Record<string, Record<string, unknown>>);
        }
    }

    applyChunk(target: IWorkbookData, payload: ISnapshotChunkPayload): void {
        const { jsonRows, structuredRows } = this._parseChunkPayload(target, payload);
        const sheet = target.sheets[payload.sheetId];
        if (!sheet.cellData) {
            sheet.cellData = Object.create(null);
        }
        const matrix = sheet.cellData as Record<string, Record<string, unknown>>;
        const jsonRowKeys = jsonRows ? Object.keys(jsonRows) : [];
        const structuredRowKeys = structuredRows ? Object.keys(structuredRows) : [];

        if (jsonRows) {
            this._validateRowsAtomically(matrix, jsonRows, jsonRowKeys);
        }
        if (structuredRows) {
            this._validateRowsAtomically(matrix, structuredRows, structuredRowKeys, jsonRows);
        }

        if (jsonRows) {
            this._attachValidatedRows(matrix, jsonRows, jsonRowKeys);
        }
        if (structuredRows) {
            this._attachValidatedRows(matrix, structuredRows, structuredRowKeys);
        }
    }

    private _countSheetCellsUpTo(cellData: Record<string, Record<string, unknown>>, limit: number): number {
        let count = 0;
        for (const rowKey in cellData) {
            if (!own(cellData, rowKey)) {
                continue;
            }
            const rowObj = cellData[rowKey];
            if (!rowObj) {
                continue;
            }
            for (const colKey in rowObj) {
                if (own(rowObj, colKey)) {
                    count++;
                    if (count >= limit) {
                        return count;
                    }
                }
            }
        }
        return count;
    }

    private _exceedsBudget(cells: number, bytes: number): boolean {
        return cells > this._batchCells || (this._maxChunkBytes > 0 && bytes > this._maxChunkBytes);
    }

    private _reachedBudget(cells: number, bytes: number): boolean {
        return cells >= this._batchCells || (this._maxChunkBytes > 0 && bytes >= this._maxChunkBytes);
    }

    private* _iterateSheetChunks(
        sheetId: string,
        cellData: Record<string, Record<string, unknown>>
    ): Generator<ISnapshotChunkPayload> {
        let slice: Record<string, unknown> = Object.create(null);
        let sliceCells = 0;
        let sliceApproxBytes = 0;

        const flushSlice = (): ISnapshotChunkPayload | null => {
            if (sliceCells === 0) {
                return null;
            }
            const payload: ISnapshotChunkPayload = { sheetId, json: JSON.stringify(slice), cellCount: sliceCells };
            slice = Object.create(null);
            sliceCells = 0;
            sliceApproxBytes = 0;
            return payload;
        };

        for (const rowKey in cellData) {
            if (!own(cellData, rowKey) || !cellData[rowKey]) {
                continue;
            }
            const rowObj = cellData[rowKey];
            const { cols: rowCols, approxBytes: rowBytes, hasNonJsonCell } = measureRow(rowObj);
            if (rowCols === 0) {
                continue;
            }

            if (hasNonJsonCell || this._exceedsBudget(rowCols, rowBytes)) {
                const pending = flushSlice();
                if (pending) {
                    yield pending;
                }
                yield* this._splitRow(sheetId, rowKey, rowObj);
                continue;
            }

            if (sliceCells > 0 && this._exceedsBudget(sliceCells + rowCols, sliceApproxBytes + rowBytes)) {
                const pending = flushSlice();
                if (pending) {
                    yield pending;
                }
            }

            slice[rowKey] = rowObj;
            sliceCells += rowCols;
            sliceApproxBytes += rowBytes;

            if (this._reachedBudget(sliceCells, sliceApproxBytes)) {
                const pending = flushSlice();
                if (pending) {
                    yield pending;
                }
            }
        }

        const tail = flushSlice();
        if (tail) {
            yield tail;
        }
    }

    private* _splitRow(
        sheetId: string,
        rowKey: string,
        rowObj: Record<string, unknown>
    ): Generator<ISnapshotChunkPayload> {
        let jsonCols: Record<string, unknown> | null = null;
        let structuredCols: Record<string, Record<string, unknown>> | null = null;
        let colCount = 0;
        let colApproxBytes = 16;

        const flushCols = (): ISnapshotChunkPayload | null => {
            if (colCount === 0) {
                return null;
            }
            const payload: ISnapshotChunkPayload = { sheetId, cellCount: colCount };
            if (jsonCols) {
                const wrapped: Record<string, unknown> = Object.create(null);
                wrapped[rowKey] = jsonCols;
                payload.json = JSON.stringify(wrapped);
            }
            if (structuredCols) {
                payload.structuredRows = structuredCols;
            }
            jsonCols = null;
            structuredCols = null;
            colCount = 0;
            colApproxBytes = 16;
            return payload;
        };

        for (const colKey in rowObj) {
            if (!own(rowObj, colKey)) {
                continue;
            }
            const cell = rowObj[colKey];
            const cellBytes = measureCellBytes(cell);

            if (colCount > 0 && this._exceedsBudget(colCount + 1, colApproxBytes + cellBytes)) {
                const pending = flushCols();
                if (pending) {
                    yield pending;
                }
            }

            if (isJsonLosslessCell(cell)) {
                if (!jsonCols) {
                    jsonCols = Object.create(null);
                }
                jsonCols![colKey] = cell;
            } else {
                if (!structuredCols) {
                    structuredCols = Object.create(null);
                    structuredCols![rowKey] = Object.create(null);
                }
                structuredCols![rowKey][colKey] = cell;
            }

            colCount++;
            colApproxBytes += cellBytes;

            if (this._reachedBudget(colCount, colApproxBytes)) {
                const pending = flushCols();
                if (pending) {
                    yield pending;
                }
            }
        }

        const tail = flushCols();
        if (tail) {
            yield tail;
        }
    }

    private _parseChunkPayload(
        target: IWorkbookData,
        payload: ISnapshotChunkPayload
    ): {
        jsonRows: Record<string, unknown> | null;
        structuredRows: Record<string, unknown> | null;
    } {
        const { sheetId, json, structuredRows } = payload;
        const sheets = target?.sheets;
        if (!sheets || typeof sheetId !== 'string' || !own(sheets, sheetId)) {
            throw new Error('Invalid snapshot chunk payload');
        }
        if (json === undefined && structuredRows === undefined) {
            throw new Error('Invalid snapshot chunk payload');
        }

        let jsonRows: Record<string, unknown> | null = null;
        if (json !== undefined) {
            if (typeof json !== 'string') {
                throw new TypeError('Invalid snapshot chunk payload');
            }
            let parsed: unknown;
            try {
                parsed = JSON.parse(json);
            } catch {
                throw new Error('Invalid snapshot chunk JSON');
            }
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                throw new Error('Invalid snapshot chunk structure');
            }
            jsonRows = parsed as Record<string, unknown>;
        }

        let validatedStructured: Record<string, unknown> | null = null;
        if (structuredRows !== undefined) {
            if (!structuredRows || typeof structuredRows !== 'object' || Array.isArray(structuredRows)) {
                throw new Error('Invalid snapshot chunk structure');
            }
            validatedStructured = structuredRows;
        }

        return { jsonRows, structuredRows: validatedStructured };
    }

    private _validateRowsAtomically(
        matrix: Record<string, Record<string, unknown>>,
        parsedRows: Record<string, unknown>,
        rowKeys: string[],
        peerRows?: Record<string, unknown> | null
    ): void {
        for (let i = 0; i < rowKeys.length; i++) {
            const rowKey = rowKeys[i];
            if (!isNonNegativeIntKey(rowKey)) {
                throw new Error('Invalid snapshot row coordinate');
            }
            const rowObj = parsedRows[rowKey];
            if (!rowObj || typeof rowObj !== 'object' || Array.isArray(rowObj)) {
                throw new Error('Invalid snapshot row payload');
            }
            const peerRow = peerRows && own(peerRows, rowKey) ? peerRows[rowKey] as Record<string, unknown> : null;
            this._validateRowCells(matrix, rowKey, rowObj as Record<string, unknown>, peerRow);
        }
    }

    private _validateRowCells(
        matrix: Record<string, Record<string, unknown>>,
        rowKey: string,
        typedRow: Record<string, unknown>,
        peerRow: Record<string, unknown> | null
    ): void {
        const existingRow = own(matrix, rowKey) ? matrix[rowKey] : null;
        for (const colKey in typedRow) {
            if (!own(typedRow, colKey)) {
                continue;
            }
            if (!isNonNegativeIntKey(colKey)) {
                throw new Error('Invalid snapshot column coordinate');
            }
            if ((existingRow && own(existingRow, colKey)) || (peerRow && own(peerRow, colKey))) {
                throw new Error('Overlapping snapshot cell');
            }
        }
    }

    private _attachValidatedRows(
        matrix: Record<string, Record<string, unknown>>,
        parsedRows: Record<string, unknown>,
        rowKeys: string[]
    ): void {
        for (let i = 0; i < rowKeys.length; i++) {
            const rowKey = rowKeys[i];
            const typedRow = parsedRows[rowKey] as Record<string, unknown>;
            if (!own(matrix, rowKey)) {
                matrix[rowKey] = typedRow;
            } else {
                const targetRow = matrix[rowKey];
                for (const colKey in typedRow) {
                    if (own(typedRow, colKey)) {
                        targetRow[colKey] = typedRow[colKey];
                    }
                }
            }
        }
    }
}

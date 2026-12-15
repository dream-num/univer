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
import { createUniverError, UniverError, UniverErrorCode, UniverInstanceType } from '@univerjs/core';

export const SHEET_ROW_JSON_CODEC_ID = 'sheet-row-json-v1';

const DEFAULT_SHEET_MIN_CELLS = 16384;
const DEFAULT_SHEET_BATCH_CELLS = 8192;
const DEFAULT_SHEET_MAX_CHUNK_BYTES = 512 * 1024;

export interface ISnapshotChunkPayload {
    sheetId: string;
    /** Row-sliced JSON string for JSON-lossless cells (fast path). */
    json?: string;
    /** Row-sliced cells requiring native Structured Clone (e.g. Date, Map, Set, non-finite numbers, undefined properties). */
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

interface IValueInspection {
    approxBytes: number;
    jsonLossless: boolean;
    buffers: Set<ArrayBufferLike> | null;
}

interface IRowInspection {
    cols: number;
    approxBytes: number;
    hasNonJsonCell: boolean;
    buffers: Set<ArrayBufferLike> | null;
}

interface IChunkBatchState {
    jsonRows: Record<string, Record<string, unknown>> | null;
    structuredRows: Record<string, Record<string, unknown>> | null;
    seenBuffers: WeakSet<ArrayBufferLike> | null;
    cellCount: number;
    approxBytes: number;
}

const own = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key);

const ASCII_JSON_BYTE_LENGTHS = new Uint8Array(128);
for (let code = 0; code < 128; code++) {
    if (code < 0x20) {
        if (code === 0x08 || code === 0x09 || code === 0x0A || code === 0x0C || code === 0x0D) {
            ASCII_JSON_BYTE_LENGTHS[code] = 2;
        } else {
            ASCII_JSON_BYTE_LENGTHS[code] = 6;
        }
    } else if (code === 0x22 || code === 0x5C) {
        ASCII_JSON_BYTE_LENGTHS[code] = 2;
    } else {
        ASCII_JSON_BYTE_LENGTHS[code] = 1;
    }
}

function setSafeProperty<T>(target: Record<string, T>, key: string, value: T): void {
    if (key === '__proto__') {
        Object.defineProperty(target, key, {
            value,
            writable: true,
            enumerable: true,
            configurable: true,
        });
    } else {
        target[key] = value;
    }
}

function estimateJsonStringBytes(str: string, remainingCap: number): number {
    if (remainingCap <= 0) {
        return 0;
    }
    const len = str.length;
    if (len === 0) {
        return 2;
    }
    if (len + 2 >= remainingCap) {
        return remainingCap;
    }
    const checkCap = len * 6 + 2 >= remainingCap;
    let bytes = 2;
    for (let i = 0; i < len; i++) {
        const code = str.charCodeAt(i);
        if (code < 128) {
            bytes += ASCII_JSON_BYTE_LENGTHS[code];
        } else if (code <= 0x7FF) {
            bytes += 2;
        } else if (code >= 0xD800 && code <= 0xDBFF) {
            if (i + 1 < len) {
                const next = str.charCodeAt(i + 1);
                if (next >= 0xDC00 && next <= 0xDFFF) {
                    bytes += 4;
                    i++;
                } else {
                    bytes += 6;
                }
            } else {
                bytes += 6;
            }
        } else if (code >= 0xDC00 && code <= 0xDFFF) {
            bytes += 6;
        } else {
            bytes += 3;
        }
        if (checkCap && bytes >= remainingCap) {
            return remainingCap;
        }
    }
    return bytes;
}

function estimateNumberBytes(value: number): number {
    return Number.isInteger(value) && value >= -999999999 && value <= 999999999 ? 11 : 24;
}

function isNonNegativeIntKey(key: string): boolean {
    if (typeof key !== 'string' || key.length === 0) {
        return false;
    }
    const num = Number(key);
    return Number.isSafeInteger(num) && num >= 0 && String(num) === key;
}

function inspectValueInto(value: unknown, byteCap: number, out: IValueInspection, seen?: WeakSet<object>): void {
    if (value === null) {
        out.approxBytes += 6;
        return;
    }
    const t = typeof value;
    if (t === 'string') {
        out.approxBytes += estimateJsonStringBytes(value as string, byteCap - out.approxBytes) + 2;
        return;
    }
    if (t === 'number') {
        out.approxBytes += estimateNumberBytes(value as number) + 2;
        if (!Number.isFinite(value) || Object.is(value, -0)) {
            out.jsonLossless = false;
        }
        return;
    }
    if (t === 'boolean') {
        out.approxBytes += 6;
        return;
    }
    if (t !== 'object') {
        out.approxBytes += 12;
        out.jsonLossless = false;
        return;
    }

    const obj = value as object;
    const visited = seen ?? new WeakSet<object>();
    if (visited.has(obj)) {
        out.approxBytes += 16;
        out.jsonLossless = false;
        return;
    }
    visited.add(obj);

    if (Array.isArray(obj)) {
        inspectArrayInto(obj, byteCap, out, visited);
        return;
    }
    if (inspectSpecialCollectionInto(obj, byteCap, out, visited)) {
        return;
    }
    inspectPlainObjectInto(obj as Record<string, unknown>, byteCap, out, visited);
}

function inspectArrayInto(arr: unknown[], byteCap: number, out: IValueInspection, seen: WeakSet<object>): void {
    out.approxBytes += 4;
    if (Object.getPrototypeOf(arr) !== Array.prototype || Object.keys(arr).length !== arr.length) {
        out.jsonLossless = false;
    }
    for (let i = 0; i < arr.length; i++) {
        inspectValueInto(arr[i], byteCap, out, seen);
        if (out.approxBytes >= byteCap && !out.jsonLossless) {
            out.approxBytes = byteCap;
            return;
        }
    }
}

function isBackingArrayBuffer(value: object): value is ArrayBufferLike {
    return value instanceof ArrayBuffer ||
        (typeof SharedArrayBuffer !== 'undefined' && value instanceof SharedArrayBuffer);
}

function recordInspectedBuffer(out: IValueInspection, buffer: ArrayBufferLike): void {
    if (!out.buffers) {
        out.buffers = new Set<ArrayBufferLike>();
    }
    out.buffers.add(buffer);
}

function computeNewBufferBytes(
    buffers: Set<ArrayBufferLike> | null,
    batchSeen: WeakSet<ArrayBufferLike> | null,
    byteCap: number
): number {
    if (!buffers || buffers.size === 0) {
        return 0;
    }
    let bytes = 0;
    for (const buffer of buffers) {
        if (!batchSeen || !batchSeen.has(buffer)) {
            bytes += buffer.byteLength;
            if (bytes >= byteCap) {
                return byteCap;
            }
        }
    }
    return bytes;
}

function recordBatchBuffers(batch: IChunkBatchState, buffers: Set<ArrayBufferLike> | null): void {
    if (!buffers || buffers.size === 0) {
        return;
    }
    const seen = batch.seenBuffers ?? (batch.seenBuffers = new WeakSet<ArrayBufferLike>());
    for (const buffer of buffers) {
        seen.add(buffer);
    }
}

function inspectSpecialCollectionInto(value: object, byteCap: number, out: IValueInspection, seen: WeakSet<object>): boolean {
    if (ArrayBuffer.isView(value) || isBackingArrayBuffer(value)) {
        const backingBuffer = ArrayBuffer.isView(value) ? value.buffer : value;
        out.approxBytes = Math.min(out.approxBytes + 16, byteCap);
        out.jsonLossless = false;
        recordInspectedBuffer(out, backingBuffer);
        return true;
    }
    if (value instanceof Map) {
        out.approxBytes += 16;
        out.jsonLossless = false;
        for (const [k, v] of value.entries()) {
            inspectValueInto(k, byteCap, out, seen);
            inspectValueInto(v, byteCap, out, seen);
            if (out.approxBytes >= byteCap) {
                out.approxBytes = byteCap;
                return true;
            }
        }
        return true;
    }
    if (value instanceof Set) {
        out.approxBytes += 16;
        out.jsonLossless = false;
        for (const item of value.values()) {
            inspectValueInto(item, byteCap, out, seen);
            if (out.approxBytes >= byteCap) {
                out.approxBytes = byteCap;
                return true;
            }
        }
        return true;
    }
    if (value instanceof Date || value instanceof RegExp) {
        out.approxBytes += 32;
        out.jsonLossless = false;
        return true;
    }
    return false;
}

function inspectPlainObjectInto(obj: Record<string, unknown>, byteCap: number, out: IValueInspection, seen: WeakSet<object>): void {
    out.approxBytes += 4;
    if (Object.getPrototypeOf(obj) !== Object.prototype) {
        out.jsonLossless = false;
    }
    for (const key in obj) {
        if (!own(obj, key)) {
            continue;
        }
        if (key === 'toJSON' || key === '__proto__') {
            out.jsonLossless = false;
        }
        out.approxBytes += estimateJsonStringBytes(key, byteCap - out.approxBytes) + 2;
        inspectValueInto(obj[key], byteCap, out, seen);
        if (out.approxBytes >= byteCap && !out.jsonLossless) {
            out.approxBytes = byteCap;
            return;
        }
    }
}

function inspectCellInto(rawCell: unknown, byteCap: number, out: IValueInspection): void {
    out.approxBytes = 20;
    out.jsonLossless = true;
    out.buffers = null;
    if (rawCell === null || typeof rawCell !== 'object' || Object.getPrototypeOf(rawCell) !== Object.prototype) {
        inspectValueInto(rawCell, byteCap, out);
        if (out.approxBytes > byteCap) {
            out.approxBytes = byteCap;
        }
        return;
    }
    const obj = rawCell as Record<string, unknown>;
    let visited: WeakSet<object> | undefined;

    for (const key in obj) {
        if (!own(obj, key)) {
            continue;
        }
        if (key === 'toJSON' || key === '__proto__') {
            out.jsonLossless = false;
        }
        out.approxBytes += estimateJsonStringBytes(key, byteCap - out.approxBytes) + 2;
        const val = obj[key];
        const t = typeof val;
        if (t === 'string') {
            out.approxBytes += estimateJsonStringBytes(val as string, byteCap - out.approxBytes);
        } else if (t === 'number') {
            out.approxBytes += estimateNumberBytes(val as number);
            if (!Number.isFinite(val) || Object.is(val, -0)) {
                out.jsonLossless = false;
            }
        } else if (val === null || t === 'boolean') {
            out.approxBytes += 6;
        } else if (t !== 'object') {
            out.approxBytes += 12;
            out.jsonLossless = false;
        } else {
            visited = visited ?? new WeakSet<object>([obj]);
            inspectValueInto(val, byteCap, out, visited);
        }
        if (out.approxBytes >= byteCap && !out.jsonLossless) {
            out.approxBytes = byteCap;
            return;
        }
    }
    if (out.approxBytes > byteCap) {
        out.approxBytes = byteCap;
    }
}

function inspectRowInto(rowObj: Record<string, unknown>, byteCap: number, cellScratch: IValueInspection, out: IRowInspection): void {
    let cols = 0;
    let approxBytes = 16;
    let hasNonJsonCell = false;
    let rowBuffers: Set<ArrayBufferLike> | null = null;
    for (const key in rowObj) {
        if (!own(rowObj, key)) {
            continue;
        }
        cols++;
        inspectCellInto(rowObj[key], byteCap, cellScratch);
        approxBytes += cellScratch.approxBytes;
        if (!cellScratch.jsonLossless) {
            hasNonJsonCell = true;
        }
        if (cellScratch.buffers) {
            if (!rowBuffers) {
                rowBuffers = new Set<ArrayBufferLike>();
            }
            for (const buffer of cellScratch.buffers) {
                rowBuffers.add(buffer);
            }
        }
    }
    out.cols = cols;
    out.approxBytes = approxBytes;
    out.hasNonJsonCell = hasNonJsonCell;
    out.buffers = rowBuffers;
}

function createEmptyBatch(): IChunkBatchState {
    return { jsonRows: null, structuredRows: null, seenBuffers: null, cellCount: 0, approxBytes: 0 };
}

function hasBatchRows(batch: IChunkBatchState): boolean {
    return batch.jsonRows !== null || batch.structuredRows !== null;
}

function flushBatch(sheetId: string, batch: IChunkBatchState): ISnapshotChunkPayload | null {
    if (!hasBatchRows(batch)) {
        return null;
    }
    const payload: ISnapshotChunkPayload = { sheetId, cellCount: batch.cellCount };
    if (batch.jsonRows) {
        payload.json = JSON.stringify(batch.jsonRows);
    }
    if (batch.structuredRows) {
        payload.structuredRows = batch.structuredRows;
    }
    batch.jsonRows = null;
    batch.structuredRows = null;
    batch.seenBuffers = null;
    batch.cellCount = 0;
    batch.approxBytes = 0;
    return payload;
}

function appendCellToBatch(
    batch: IChunkBatchState,
    rowKey: string,
    colKey: string,
    cell: unknown,
    jsonLossless: boolean
): void {
    const bucket = jsonLossless
        ? (batch.jsonRows ?? (batch.jsonRows = {}))
        : (batch.structuredRows ?? (batch.structuredRows = {}));
    let row = own(bucket, rowKey) ? bucket[rowKey] : undefined;
    if (!row) {
        row = {};
        setSafeProperty(bucket, rowKey, row);
    }
    setSafeProperty(row, colKey, cell);
}

/**
 * Default chunk codec for spreadsheets (`UNIVER_SHEET`).
 *
 * Slices `cellData` along row (and column, for wide/byte-heavy rows) boundaries and serializes
 * JSON-lossless cells via `JSON.stringify`, while batching cells with non-JSON-lossless values
 * (such as `Date`, `Map`, `Set`, non-finite numbers, `-0`, typed arrays, or `undefined` properties)
 * across rows through native Structured Clone (`structuredRows`) so every workbook preserves exact
 * Structured Clone semantics without degenerating into per-row chunks.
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
        const sheets: Record<string, Partial<IWorksheetData>> = {};
        for (const [id, sheet] of Object.entries(snapshot.sheets ?? {})) {
            const metadataSheet = sheet?.cellData !== undefined ? { ...sheet, cellData: {} } : { ...sheet };
            setSafeProperty(sheets, id, metadataSheet);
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
            sheet.cellData = {};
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

    private _appendMixedRowToBatch(
        batch: IChunkBatchState,
        rowKey: string,
        rowObj: Record<string, unknown>,
        byteCap: number,
        cellScratch: IValueInspection
    ): void {
        for (const colKey in rowObj) {
            if (!own(rowObj, colKey)) {
                continue;
            }
            const cell = rowObj[colKey];
            inspectCellInto(cell, byteCap, cellScratch);
            appendCellToBatch(batch, rowKey, colKey, cell, cellScratch.jsonLossless);
        }
    }

    private* _iterateSheetChunks(
        sheetId: string,
        cellData: Record<string, Record<string, unknown>>
    ): Generator<ISnapshotChunkPayload> {
        const byteCap = this._maxChunkBytes > 0 ? this._maxChunkBytes + 1 : Number.MAX_SAFE_INTEGER;
        const batch = createEmptyBatch();
        const cellScratch: IValueInspection = { approxBytes: 0, jsonLossless: true, buffers: null };
        const rowScratch: IRowInspection = { cols: 0, approxBytes: 0, hasNonJsonCell: false, buffers: null };

        for (const rowKey in cellData) {
            if (!own(cellData, rowKey) || !cellData[rowKey]) {
                continue;
            }
            const rowObj = cellData[rowKey];
            inspectRowInto(rowObj, byteCap, cellScratch, rowScratch);
            const { cols: rowCols, approxBytes: rowBaseBytes, hasNonJsonCell, buffers: rowBuffers } = rowScratch;
            const rowStandaloneBytes = rowBaseBytes + computeNewBufferBytes(rowBuffers, null, byteCap);

            if (rowCols > 0 && this._exceedsBudget(rowCols, rowStandaloneBytes)) {
                const pending = flushBatch(sheetId, batch);
                if (pending) {
                    yield pending;
                }
                yield* this._splitWideRow(sheetId, rowKey, rowObj, byteCap, cellScratch);
                continue;
            }

            const rowDeltaBytesInBatch = rowBaseBytes + computeNewBufferBytes(rowBuffers, batch.seenBuffers, byteCap);
            if (hasBatchRows(batch) && this._exceedsBudget(batch.cellCount + rowCols, batch.approxBytes + rowDeltaBytesInBatch)) {
                const pending = flushBatch(sheetId, batch);
                if (pending) {
                    yield pending;
                }
            }

            const effectiveRowBytes = hasBatchRows(batch) ? rowDeltaBytesInBatch : rowStandaloneBytes;
            if (!hasNonJsonCell) {
                const jsonRows = batch.jsonRows ?? (batch.jsonRows = {});
                setSafeProperty(jsonRows, rowKey, rowObj);
            } else {
                this._appendMixedRowToBatch(batch, rowKey, rowObj, byteCap, cellScratch);
            }
            batch.cellCount += rowCols;
            batch.approxBytes += effectiveRowBytes;
            recordBatchBuffers(batch, rowBuffers);

            if (this._reachedBudget(batch.cellCount, batch.approxBytes)) {
                const pending = flushBatch(sheetId, batch);
                if (pending) {
                    yield pending;
                }
            }
        }

        const tail = flushBatch(sheetId, batch);
        if (tail) {
            yield tail;
        }
    }

    private* _splitWideRow(
        sheetId: string,
        rowKey: string,
        rowObj: Record<string, unknown>,
        byteCap: number,
        cellScratch: IValueInspection
    ): Generator<ISnapshotChunkPayload> {
        const batch = createEmptyBatch();
        batch.approxBytes = 16;

        for (const colKey in rowObj) {
            if (!own(rowObj, colKey)) {
                continue;
            }
            const cell = rowObj[colKey];
            inspectCellInto(cell, byteCap, cellScratch);
            const cellStandaloneBytes = cellScratch.approxBytes + computeNewBufferBytes(cellScratch.buffers, null, byteCap);
            const cellDeltaBytesInBatch = cellScratch.approxBytes + computeNewBufferBytes(cellScratch.buffers, batch.seenBuffers, byteCap);

            if (batch.cellCount > 0 && this._exceedsBudget(batch.cellCount + 1, batch.approxBytes + cellDeltaBytesInBatch)) {
                const pending = flushBatch(sheetId, batch);
                if (pending) {
                    yield pending;
                }
                batch.approxBytes = 16;
            }

            const effectiveCellBytes = batch.cellCount > 0 ? cellDeltaBytesInBatch : cellStandaloneBytes;
            appendCellToBatch(batch, rowKey, colKey, cell, cellScratch.jsonLossless);
            batch.cellCount++;
            batch.approxBytes += effectiveCellBytes;
            recordBatchBuffers(batch, cellScratch.buffers);

            if (this._reachedBudget(batch.cellCount, batch.approxBytes)) {
                const pending = flushBatch(sheetId, batch);
                if (pending) {
                    yield pending;
                }
                batch.approxBytes = 16;
            }
        }

        const tail = flushBatch(sheetId, batch);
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
            throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Invalid snapshot chunk payload');
        }
        if (json === undefined && structuredRows === undefined) {
            throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Invalid snapshot chunk payload');
        }

        let jsonRows: Record<string, unknown> | null = null;
        if (json !== undefined) {
            if (typeof json !== 'string') {
                throw createUniverError(TypeError, UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Invalid snapshot chunk payload');
            }
            let parsed: unknown;
            try {
                parsed = JSON.parse(json);
            } catch {
                throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Invalid snapshot chunk JSON');
            }
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Invalid snapshot chunk structure');
            }
            jsonRows = parsed as Record<string, unknown>;
        }

        let validatedStructured: Record<string, unknown> | null = null;
        if (structuredRows !== undefined) {
            if (!structuredRows || typeof structuredRows !== 'object' || Array.isArray(structuredRows)) {
                throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Invalid snapshot chunk structure');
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
                throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Invalid snapshot row coordinate');
            }
            const rowObj = parsedRows[rowKey];
            if (!rowObj || typeof rowObj !== 'object' || Array.isArray(rowObj)) {
                throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Invalid snapshot row payload');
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
                throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Invalid snapshot column coordinate');
            }
            if ((existingRow && own(existingRow, colKey)) || (peerRow && own(peerRow, colKey))) {
                throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Overlapping snapshot cell');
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
                matrix[rowKey] = Object.getPrototypeOf(typedRow) === Object.prototype ? typedRow : { ...typedRow };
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

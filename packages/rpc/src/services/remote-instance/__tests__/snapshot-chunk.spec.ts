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

import type { IWorkbookData, Workbook } from '@univerjs/core';
import { LocaleType, LogLevel, Univer, UniverInstanceType } from '@univerjs/core';
import { setImmediate } from 'node:timers/promises';
import { describe, expect, it, vi } from 'vitest';
import type { IChunkedRemoteEndpoint, ICreateInstanceParams } from '../snapshot-chunk-coordinator';
import { SnapshotChunkReceiver, SnapshotChunkSender } from '../snapshot-chunk-coordinator';
import { SHEET_ROW_JSON_CODEC_ID, SheetRowJsonSnapshotCodec } from '../snapshot-chunk.codec';

function makeSnapshot(): IWorkbookData {
    return {
        id: 'book',
        name: 'Book',
        appVersion: '1.0.0',
        locale: 'en-US' as never,
        styles: {},
        sheetOrder: ['sheet'],
        sheets: {
            sheet: {
                id: 'sheet',
                name: 'Sheet1',
                cellData: {
                    0: { 0: { v: 1 }, 1: { v: 'text' } },
                    5: { 3: { v: 2, f: '=1+1' } },
                },
            },
        },
        resources: [{ name: 'test', data: 'resource' }],
    };
}

function makeParams(): ICreateInstanceParams {
    return {
        unitID: 'book',
        type: UniverInstanceType.UNIVER_SHEET,
        snapshot: makeSnapshot(),
    };
}

function bridgeReceiver(receiver: SnapshotChunkReceiver, fallbackCreate: (params: ICreateInstanceParams) => Promise<boolean>): IChunkedRemoteEndpoint {
    return {
        createInstance: fallbackCreate,
        beginCreateInstance: (params) => Promise.resolve().then(() => receiver.begin(structuredClone(params))),
        putInstanceChunk: (params) => Promise.resolve().then(() => receiver.put(structuredClone(params))),
        commitCreateInstance: (params) => Promise.resolve().then(() => receiver.commit(structuredClone(params))),
        abortCreateInstance: (params) => Promise.resolve().then(() => receiver.abort(structuredClone(params))),
    };
}

describe('snapshot-chunk codec & coordinator', () => {
    it('SheetRowJsonSnapshotCodec respects minCells threshold, splits ultra-wide rows, and enforces byte budgets', () => {
        const small = makeSnapshot();
        expect(new SheetRowJsonSnapshotCodec({ minCells: 4 }).shouldChunk(small)).toBe(false);
        expect(new SheetRowJsonSnapshotCodec({ minCells: 3 }).shouldChunk(small)).toBe(true);

        // Split ultra-wide row along columns
        const wide: IWorkbookData = {
            ...makeSnapshot(),
            sheets: {
                sheet: {
                    id: 'sheet',
                    name: 'Sheet1',
                    cellData: {
                        0: { 0: { v: 1 }, 1: { v: 2 }, 2: { v: 3 }, 3: { v: 4 }, 4: { v: 5 } },
                    },
                },
            },
        };
        const wideCodec = new SheetRowJsonSnapshotCodec({ batchCells: 2, maxChunkBytes: 1024 * 1024 });
        const chunks = Array.from(wideCodec.iterateChunks(wide));
        expect(chunks.map((c) => c.cellCount)).toEqual([2, 2, 1]);

        const reconstructed = wideCodec.extractMetadata(wide);
        for (const chunk of chunks) {
            wideCodec.applyChunk(reconstructed, chunk);
        }
        expect(JSON.parse(JSON.stringify(reconstructed))).toEqual(wide);

        // Enforce byte budget for inline styles, formulas, and rich-text cells
        const rich: IWorkbookData = {
            ...makeSnapshot(),
            sheets: {
                sheet: {
                    id: 'sheet',
                    name: 'Sheet1',
                    cellData: {
                        0: {
                            0: {
                                v: 'a'.repeat(120),
                                f: '=SUM(A1:A10)',
                                s: { ff: 'Arial', fs: 11, bl: 1 } as never,
                                p: { id: 'd', body: { dataStream: 'x'.repeat(100) } } as never,
                            },
                        },
                        1: { 0: { v: 'b'.repeat(120), s: { ff: 'Arial' } as never } },
                    },
                },
            },
        };
        const byteBoundedCodec = new SheetRowJsonSnapshotCodec({ batchCells: 100, maxChunkBytes: 200 });
        const byteBounded = Array.from(byteBoundedCodec.iterateChunks(rich));
        expect(byteBounded.length).toBeGreaterThanOrEqual(2);
    });

    it('sender leaves non-sheet document types (doc, slide, base) on the unchanged legacy path', async () => {
        const legacyCreate = vi.fn(async () => true);
        const beginCreateInstance = vi.fn(async () => true);
        const sender = new SnapshotChunkSender(
            {
                createInstance: legacyCreate,
                beginCreateInstance,
                putInstanceChunk: async () => true,
                commitCreateInstance: async () => true,
                abortCreateInstance: async () => true,
            },
            {},
            [new SheetRowJsonSnapshotCodec({ minCells: 1 })]
        );

        for (const type of [UniverInstanceType.UNIVER_DOC, UniverInstanceType.UNIVER_SLIDE, UniverInstanceType.UNIVER_BASE]) {
            await expect(sender.createInstance({
                unitID: `unit-${type}`,
                type,
                snapshot: { id: `unit-${type}` } as never,
            })).resolves.toBe(true);
        }
        expect(beginCreateInstance).not.toHaveBeenCalled();
        expect(legacyCreate).toHaveBeenCalledTimes(3);
        sender.dispose();
    });

    it('receiver accepts out-of-order row-JSON blocks and creates only after completeness is verified', async () => {
        const created: ICreateInstanceParams[] = [];
        const receiver = new SnapshotChunkReceiver(async (value) => {
            created.push(value);
            return true;
        });
        const original = makeParams();
        receiver.begin({ token: 'one', codecId: SHEET_ROW_JSON_CODEC_ID, params: original });

        receiver.put({
            token: 'one',
            index: 1,
            payload: { sheetId: 'sheet', json: JSON.stringify({ 5: { 3: { v: 2, f: '=1+1' } } }), cellCount: 1 },
        });
        expect(created).toHaveLength(0);
        expect(() => receiver.commit({ token: 'one', parts: 2 })).toThrow(/missing/i);

        receiver.put({
            token: 'one',
            index: 0,
            payload: { sheetId: 'sheet', json: JSON.stringify({ 0: { 0: { v: 1 }, 1: { v: 'text' } } }), cellCount: 2 },
        });
        await expect(receiver.commit({ token: 'one', parts: 2 })).resolves.toBe(true);
        expect(JSON.parse(JSON.stringify(created[0]))).toEqual(original);
        expect(() => receiver.put({
            token: 'one',
            index: 2,
            payload: { sheetId: 'sheet', json: '{}', cellCount: 0 },
        })).toThrow(/session/i);
    });

    it('receiver rejects duplicates, overlaps, invalid coords atomically without leaking valid prefix', async () => {
        let created: ICreateInstanceParams | undefined;
        const receiver = new SnapshotChunkReceiver(async (value) => {
            created = value;
            return true;
        });
        receiver.begin({ token: 'one', codecId: SHEET_ROW_JSON_CODEC_ID, params: makeParams() });
        receiver.put({
            token: 'one',
            index: 0,
            payload: { sheetId: 'sheet', json: JSON.stringify({ 0: { 0: { v: 1 } } }), cellCount: 1 },
        });

        // Duplicate block index
        expect(() => receiver.put({
            token: 'one',
            index: 0,
            payload: { sheetId: 'sheet', json: '{}', cellCount: 0 },
        })).toThrow(/duplicate/i);

        // Atomic overlap rejection: row 2 must NOT leak when row 0 col 0 overlaps
        expect(() => receiver.put({
            token: 'one',
            index: 1,
            payload: { sheetId: 'sheet', json: JSON.stringify({ 2: { 0: { v: 99 } }, 0: { 0: { v: 2 } } }), cellCount: 2 },
        })).toThrow(/overlap/i);

        // Invalid sheet & negative coordinate
        expect(() => receiver.put({
            token: 'one',
            index: 1,
            payload: { sheetId: 'missing', json: JSON.stringify({ 1: { 0: { v: 1 } } }), cellCount: 1 },
        })).toThrow(/invalid/i);
        expect(() => receiver.put({
            token: 'one',
            index: 1,
            payload: { sheetId: 'sheet', json: JSON.stringify({ '-1': { 0: { v: 1 } } }), cellCount: 1 },
        })).toThrow(/invalid/i);

        await expect(receiver.commit({ token: 'one', parts: 1 })).resolves.toBe(true);
        expect(created).toBeDefined();
        expect((created!.snapshot as IWorkbookData).sheets.sheet.cellData?.[2]).toBeUndefined();
    });

    it('replaced or disposed receiver session cannot publish stale data', () => {
        const receiver = new SnapshotChunkReceiver(async () => {
            throw new Error('unexpected creation');
        });
        receiver.begin({ token: 'old', codecId: SHEET_ROW_JSON_CODEC_ID, params: makeParams() });
        receiver.begin({ token: 'new', codecId: SHEET_ROW_JSON_CODEC_ID, params: makeParams() });
        expect(() => receiver.commit({ token: 'old', parts: 0 })).toThrow(/session/i);
        receiver.abort({ token: 'old' });
        receiver.dispose();
        expect(() => receiver.commit({ token: 'new', parts: 0 })).toThrow(/session/i);
    });

    it('sender bounds in-flight blocks and preserves the full snapshot', async () => {
        const created: ICreateInstanceParams[] = [];
        const receiver = new SnapshotChunkReceiver(async (value) => {
            created.push(value);
            return true;
        });
        const remote = bridgeReceiver(receiver, async () => {
            throw new Error('unexpected fallback');
        });
        const release: Array<() => void> = [];
        const origPut = remote.putInstanceChunk!;
        remote.putInstanceChunk = (value) => new Promise<boolean>((resolve) => {
            release.push(() => {
                origPut(value).then(resolve);
            });
        });

        const sender = new SnapshotChunkSender(
            remote,
            { inFlight: 2, yieldTask: () => setImmediate() },
            [new SheetRowJsonSnapshotCodec({ minCells: 1, batchCells: 1 })]
        );
        const original = makeParams();
        const result = sender.createInstance(original);
        await setImmediate();
        expect(release).toHaveLength(2);

        let done = false;
        result.then(() => {
            done = true;
        });
        for (let tick = 0; tick < 30; tick++) {
            if (done) {
                break;
            }
            while (release.length) {
                release.shift()!();
            }
            await setImmediate();
        }
        expect(done).toBe(true);
        await expect(result).resolves.toBe(true);
        expect(JSON.parse(JSON.stringify(created[0]))).toEqual(original);
        sender.dispose();
    });

    it('source mutation during transfer freezes old snapshot synchronously and falls back to legacy createInstance', async () => {
        let releaseGate!: () => void;
        const gate = new Promise<void>((resolve) => {
            releaseGate = resolve;
        });
        const createdViaChunks: ICreateInstanceParams[] = [];
        const receiver = new SnapshotChunkReceiver(async (value) => {
            createdViaChunks.push(value);
            return true;
        });
        let legacyReplica: ICreateInstanceParams | undefined;
        const remote = bridgeReceiver(receiver, (value) => {
            legacyReplica = structuredClone(value);
            return gate.then(() => true);
        });

        const sender = new SnapshotChunkSender(
            remote,
            { yieldTask: () => gate },
            [new SheetRowJsonSnapshotCodec({ minCells: 1, batchCells: 1 })]
        );
        const original = makeParams();
        const result = sender.createInstance(original);
        sender.beforeMutation('book');
        (original.snapshot as IWorkbookData).sheets.sheet.cellData![0][0] = { v: 9 };

        // Legacy call must have captured pre-mutation value synchronously
        expect(legacyReplica).toBeDefined();
        expect((legacyReplica!.snapshot as IWorkbookData).sheets.sheet.cellData![0][0].v).toBe(1);

        const waitPromise = sender.waitForUnit('book');
        releaseGate();
        await expect(result).resolves.toBe(true);
        await expect(waitPromise).resolves.toBe(true);
        expect(createdViaChunks).toHaveLength(0);
        sender.dispose();
    });

    it('late commit failure after post-send edit blocks mutation replay instead of double-applying', async () => {
        let rejectCommit!: (err: Error) => void;
        let commitStarted!: () => void;
        const started = new Promise<void>((resolve) => {
            commitStarted = resolve;
        });
        const legacyCreate = vi.fn(async () => true);

        const remote: IChunkedRemoteEndpoint = {
            createInstance: legacyCreate,
            beginCreateInstance: async () => true,
            putInstanceChunk: async () => true,
            abortCreateInstance: async () => true,
            commitCreateInstance: () => {
                commitStarted();
                return new Promise<boolean>((_resolve, reject) => {
                    rejectCommit = reject;
                });
            },
        };

        const sender = new SnapshotChunkSender(
            remote,
            {},
            [new SheetRowJsonSnapshotCodec({ minCells: 1, batchCells: 10 })]
        );
        const source = makeParams();
        const creation = sender.createInstance(source);
        await started;

        // Source mutated after all chunks were posted
        sender.beforeMutation('book');
        ((source.snapshot as IWorkbookData).sheets.sheet.cellData![0][0].v as number)++;

        const waitMutation = sender.waitForUnit('book');
        const creationCheck = expect(creation).rejects.toThrow(/commit failed/);
        const waitCheck = expect(waitMutation).rejects.toThrow(/commit failed/);
        rejectCommit(new Error('commit failed'));
        await Promise.all([creationCheck, waitCheck]);
        await expect(sender.waitForUnit('book')).rejects.toThrow(/commit failed/);
        // Global/multi-workbook mutations (no top-level unitId) and healthy workbooks are not blocked by book's failure
        await expect(sender.waitForUnit(undefined)).resolves.toBe(true);
        await expect(sender.waitForUnit('book-b')).resolves.toBe(true);
        expect(legacyCreate).not.toHaveBeenCalled();
        sender.dispose();
    });

    it('gracefully falls back and remembers legacy peer when beginCreateInstance is unsupported', async () => {
        const legacyCreate = vi.fn(async () => true);
        const beginCreateInstance = vi.fn(async () => {
            throw new Error('missing method: beginCreateInstance');
        });
        const sender = new SnapshotChunkSender(
            {
                createInstance: legacyCreate,
                beginCreateInstance,
                putInstanceChunk: async () => true,
                commitCreateInstance: async () => true,
                abortCreateInstance: async () => true,
            },
            {},
            [new SheetRowJsonSnapshotCodec({ minCells: 1 })]
        );

        await expect(sender.createInstance(makeParams())).resolves.toBe(true);
        expect(beginCreateInstance).toHaveBeenCalledTimes(1);
        expect(legacyCreate).toHaveBeenCalledTimes(1);

        // Second call bypasses chunked protocol completely
        await expect(sender.createInstance(makeParams())).resolves.toBe(true);
        expect(beginCreateInstance).toHaveBeenCalledTimes(1);
        expect(legacyCreate).toHaveBeenCalledTimes(2);
        sender.dispose();
    });

    it('cancel aborts partial transfer and resolves creation as false', async () => {
        const receiver = new SnapshotChunkReceiver(async () => {
            throw new Error('unexpected creation');
        });
        const sender = new SnapshotChunkSender(
            bridgeReceiver(receiver, async () => true),
            { yieldTask: () => setImmediate() },
            [new SheetRowJsonSnapshotCodec({ minCells: 1, batchCells: 1 })]
        );
        const result = sender.createInstance(makeParams());
        sender.cancel('book');
        await expect(result).resolves.toBe(false);
        sender.dispose();
    });

    it('preserves Structured Clone semantics for Date, Map, Set, typed arrays, non-finite numbers, -0, and undefined properties', async () => {
        const cellData: Record<number, Record<number, Record<string, unknown>>> = {};
        for (let r = 0; r < 16384; r++) {
            cellData[r] = { 0: { v: r } };
        }
        cellData[0][0].custom = {
            when: new Date('2026-01-01T00:00:00Z'),
            mapping: new Map([['a', 1]]),
            tags: new Set(['x', 'y']),
            bytes: new Uint8Array([1, 2, 3]),
            undefProp: undefined,
        };
        cellData[1][0].v = Number.NaN;
        cellData[2][0].v = Number.POSITIVE_INFINITY;
        cellData[3][0].v = -0;

        const original: IWorkbookData = {
            ...makeSnapshot(),
            sheets: { sheet: { id: 'sheet', name: 'Sheet1', cellData: cellData as never } },
        };
        const baseline = structuredClone(original);

        const created: ICreateInstanceParams[] = [];
        const receiver = new SnapshotChunkReceiver(async (value) => {
            created.push(value);
            return true;
        });
        const sender = new SnapshotChunkSender(
            bridgeReceiver(receiver, async () => {
                throw new Error('unexpected fallback');
            }),
            { yieldTask: () => setImmediate() }
        );

        await expect(sender.createInstance({
            unitID: 'book',
            type: UniverInstanceType.UNIVER_SHEET,
            snapshot: original,
        })).resolves.toBe(true);
        sender.dispose();

        const restored = created[0].snapshot as IWorkbookData;
        const restoredCustom = restored.sheets.sheet.cellData![0][0].custom as Record<string, unknown>;
        const baselineCustom = baseline.sheets.sheet.cellData![0][0].custom as Record<string, unknown>;

        expect(restoredCustom.when).toBeInstanceOf(Date);
        expect((restoredCustom.when as Date).toISOString()).toBe((baselineCustom.when as Date).toISOString());
        expect(restoredCustom.mapping).toBeInstanceOf(Map);
        expect(Array.from((restoredCustom.mapping as Map<string, number>).entries())).toEqual([['a', 1]]);
        expect(restoredCustom.tags).toBeInstanceOf(Set);
        expect(Array.from((restoredCustom.tags as Set<string>).values())).toEqual(['x', 'y']);
        expect(ArrayBuffer.isView(restoredCustom.bytes)).toBe(true);
        expect((restoredCustom.bytes as Uint8Array).constructor.name).toBe('Uint8Array');
        expect(Array.from(restoredCustom.bytes as Uint8Array)).toEqual([1, 2, 3]);
        expect('undefProp' in restoredCustom).toBe(true);
        expect(restoredCustom.undefProp).toBeUndefined();
        expect(Number.isNaN(restored.sheets.sheet.cellData![1][0].v)).toBe(true);
        expect(restored.sheets.sheet.cellData![2][0].v).toBe(Number.POSITIVE_INFINITY);
        expect(Object.is(restored.sheets.sheet.cellData![3][0].v, -0)).toBe(true);
        expect(restored.sheets.sheet.cellData![16383][0].v).toBe(16383);
    });

    it('splits byte-heavy wide rows within the UTF-8 byte budget and isolates single oversized cells', () => {
        const wideRow = Object.fromEntries(
            Array.from({ length: 8192 }, (_, col) => [col, { v: 'x'.repeat(1024) }])
        );
        const wide: IWorkbookData = {
            ...makeSnapshot(),
            sheets: { sheet: { id: 'sheet', name: 'Sheet1', cellData: { 0: wideRow, 1: wideRow } } },
        };
        const codec = new SheetRowJsonSnapshotCodec();
        expect(codec.shouldChunk(wide)).toBe(true);

        const chunks = Array.from(codec.iterateChunks(wide));
        expect(chunks.length).toBeGreaterThanOrEqual(32);

        const encoder = new TextEncoder();
        for (const chunk of chunks) {
            expect(chunk.json).toBeDefined();
            const byteLen = encoder.encode(chunk.json!).byteLength;
            expect(byteLen).toBeLessThanOrEqual(550 * 1024);
        }

        const restored = codec.extractMetadata(wide);
        for (const chunk of chunks) {
            codec.applyChunk(restored, chunk);
        }
        expect(restored.sheets.sheet.cellData![0][0].v).toBe('x'.repeat(1024));
        expect(restored.sheets.sheet.cellData![1][8191].v).toBe('x'.repeat(1024));

        // Single unavoidable oversized cell is isolated in its own 1-cell chunk
        const singleOversized: IWorkbookData = {
            ...makeSnapshot(),
            sheets: {
                sheet: {
                    id: 'sheet',
                    name: 'Sheet1',
                    cellData: {
                        0: {
                            0: { v: 'before' },
                            1: { v: 'z'.repeat(700 * 1024) },
                            2: { v: 'after' },
                        },
                    },
                },
            },
        };
        const isolatedChunks = Array.from(codec.iterateChunks(singleOversized));
        expect(isolatedChunks.map((c) => c.cellCount)).toEqual([1, 1, 1]);
        expect(encoder.encode(isolatedChunks[0].json!).byteLength).toBeLessThan(1024);
        expect(encoder.encode(isolatedChunks[2].json!).byteLength).toBeLessThan(1024);
    });

    it('batches rows containing undefined properties across rows instead of emitting per-row chunks', () => {
        const cellData: Record<number, Record<number, Record<string, unknown>>> = {};
        for (let r = 0; r < 16384; r++) {
            cellData[r] = {
                0: { v: r, s: undefined },
                1: { v: r, s: undefined },
                2: { v: r, s: undefined },
                3: { v: r, s: undefined },
            };
        }
        const workbook: IWorkbookData = {
            ...makeSnapshot(),
            sheets: { sheet: { id: 'sheet', name: 'Sheet1', cellData: cellData as never } },
        };
        const codec = new SheetRowJsonSnapshotCodec();
        const chunks = Array.from(codec.iterateChunks(workbook));
        expect(chunks).toHaveLength(8);
        for (const chunk of chunks) {
            expect(chunk.cellCount).toBe(8192);
            expect(chunk.structuredRows).toBeDefined();
        }
        const restored = codec.extractMetadata(workbook);
        for (const chunk of chunks) {
            codec.applyChunk(restored, structuredClone(chunk));
        }
        const sample = restored.sheets.sheet.cellData![16383][3];
        expect(sample.v).toBe(16383);
        expect('s' in sample).toBe(true);
        expect(sample.s).toBeUndefined();
    });

    it('accounts for large custom payloads in both JSON and Structured Clone paths and isolates oversized cells', () => {
        const makeWithCustom = (custom: Record<string, unknown>): IWorkbookData => {
            const cellData: Record<number, Record<number, Record<string, unknown>>> = {};
            for (let r = 0; r < 16384; r++) {
                cellData[r] = { 0: { v: r } };
            }
            cellData[0][0].custom = custom;
            return {
                ...makeSnapshot(),
                sheets: { sheet: { id: 'sheet', name: 'Sheet1', cellData: cellData as never } },
            };
        };

        const codec = new SheetRowJsonSnapshotCodec();

        // Large JSON custom string blob (700 KiB > 512 KiB budget)
        const jsonBlobBook = makeWithCustom({ blob: 'x'.repeat(700 * 1024) });
        const jsonChunks = Array.from(codec.iterateChunks(jsonBlobBook));
        expect(jsonChunks[0].cellCount).toBe(1);
        expect(jsonChunks[0].json).toBeDefined();
        expect(jsonChunks[1].cellCount).toBe(8192);

        // Large binary custom TypedArray (700 KiB > 512 KiB budget)
        const binaryBlobBook = makeWithCustom({ buf: new Uint8Array(700 * 1024) });
        const binaryChunks = Array.from(codec.iterateChunks(binaryBlobBook));
        expect(binaryChunks[0].cellCount).toBe(1);
        expect(binaryChunks[0].structuredRows).toBeDefined();
        expect(binaryChunks[1].cellCount).toBe(8192);
    });

    it('preserves explicit empty rows (e.g. cellData[20000] = {}) and plain Object prototypes across round-trip', () => {
        const cellData: Record<number, Record<number, Record<string, unknown>>> = {};
        for (let r = 0; r < 16384; r++) {
            cellData[r] = { 0: { v: r } };
        }
        cellData[20000] = {};

        const original: IWorkbookData = {
            ...makeSnapshot(),
            sheetOrder: ['sheet', 'emptyOnly'],
            sheets: {
                sheet: { id: 'sheet', name: 'Sheet1', cellData: cellData as never },
                emptyOnly: { id: 'emptyOnly', name: 'Sheet2', cellData: { 500: {} } as never },
            },
        };

        const codec = new SheetRowJsonSnapshotCodec();
        expect(codec.shouldChunk(original)).toBe(true);
        const chunks = Array.from(codec.iterateChunks(original));
        const restored = codec.extractMetadata(original);
        for (const chunk of chunks) {
            codec.applyChunk(restored, structuredClone(chunk));
        }

        expect(Object.getPrototypeOf(restored.sheets)).toBe(Object.prototype);
        expect(Object.getPrototypeOf(restored.sheets.sheet.cellData)).toBe(Object.prototype);
        expect(Object.getPrototypeOf(restored.sheets.sheet.cellData![0])).toBe(Object.prototype);
        expect(Object.prototype.hasOwnProperty.call(restored.sheets.sheet.cellData, '20000')).toBe(true);
        expect(restored.sheets.sheet.cellData![20000]).toEqual({});
        expect(Object.prototype.hasOwnProperty.call(restored.sheets.emptyOnly.cellData, '500')).toBe(true);
        expect(restored.sheets.emptyOnly.cellData![500]).toEqual({});

        const univer = new Univer({ locale: LocaleType.EN_US, logLevel: LogLevel.SILENT });
        const baselineBook = univer.createUnit<IWorkbookData, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            structuredClone({ ...original, id: 'baseline-book' })
        );
        const restoredBook = univer.createUnit<IWorkbookData, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            { ...restored, id: 'restored-book' }
        );
        expect(restoredBook.getSheetBySheetId('sheet')!.getLastRowWithContent()).toBe(
            baselineBook.getSheetBySheetId('sheet')!.getLastRowWithContent()
        );
        expect(restoredBook.getSheetBySheetId('sheet')!.getLastRowWithContent()).toBe(20000);
        expect(restoredBook.getSheetBySheetId('emptyOnly')!.getLastRowWithContent()).toBe(500);
        univer.dispose();
    });

    it('enforces the 512 KiB UTF-8 byte budget for CJK, JSON-escaped control chars, emoji, and non-plain cells', () => {
        const codec = new SheetRowJsonSnapshotCodec();
        const encoder = new TextEncoder();
        const maxBytes = 512 * 1024;

        const cases: Array<{ label: string; value: string; count: number }> = [
            { label: 'CJK', value: '汉'.repeat(1024), count: 500 },
            { label: 'control-escapes', value: '\u0000'.repeat(1024), count: 500 },
            { label: 'emoji-surrogates', value: '😀'.repeat(512), count: 500 },
            { label: 'quotes-and-slashes', value: '"\\\n'.repeat(340), count: 500 },
        ];

        for (const testCase of cases) {
            const cellData: Record<number, Record<number, { v: string }>> = {};
            for (let r = 0; r < testCase.count; r++) {
                cellData[r] = { 0: { v: testCase.value } };
            }
            const book: IWorkbookData = {
                ...makeSnapshot(),
                sheets: { sheet: { id: 'sheet', name: 'Sheet1', cellData } },
            };
            const chunks = Array.from(codec.iterateChunks(book));
            expect(chunks.length, testCase.label).toBeGreaterThan(1);

            const restored = codec.extractMetadata(book);
            for (const chunk of chunks) {
                expect(chunk.json, testCase.label).toBeDefined();
                const utf8Bytes = encoder.encode(chunk.json!).byteLength;
                expect(utf8Bytes, testCase.label).toBeLessThanOrEqual(maxBytes);
                codec.applyChunk(restored, chunk);
            }
            expect(restored.sheets.sheet.cellData![0][0].v, testCase.label).toBe(testCase.value);
            expect(restored.sheets.sheet.cellData![testCase.count - 1][0].v, testCase.label).toBe(testCase.value);
        }

        // Non-plain object placed directly as a cell value is also byte-accounted and isolated
        const directBinaryBook: IWorkbookData = {
            ...makeSnapshot(),
            sheets: {
                sheet: {
                    id: 'sheet',
                    name: 'Sheet1',
                    cellData: {
                        0: {
                            0: { v: 'before' } as never,
                            1: new Uint8Array(700 * 1024) as never,
                            2: { v: 'after' } as never,
                        },
                    },
                },
            },
        };
        const directChunks = Array.from(codec.iterateChunks(directBinaryBook));
        expect(directChunks.map((c) => c.cellCount)).toEqual([1, 1, 1]);
        expect(directChunks[1].structuredRows).toBeDefined();
    });

    it('accounts for TypedArray backing ArrayBuffer sizes and deduplicates shared buffers within a chunk', () => {
        const codec = new SheetRowJsonSnapshotCodec();

        // 8 cells each holding a 1-byte view over an independent 1 MiB ArrayBuffer must be isolated into 8 chunks
        const independentRows: Record<number, Record<number, Record<string, unknown>>> = {};
        for (let r = 0; r < 8; r++) {
            const backing = new ArrayBuffer(1024 * 1024);
            independentRows[r] = { 0: { v: r, custom: { slice: new Uint8Array(backing, 0, 1) } } };
        }
        const independentBook: IWorkbookData = {
            ...makeSnapshot(),
            sheets: { sheet: { id: 'sheet', name: 'Sheet1', cellData: independentRows as never } },
        };
        const independentChunks = Array.from(codec.iterateChunks(independentBook));
        expect(independentChunks).toHaveLength(8);
        expect(independentChunks.map((c) => c.cellCount)).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);

        // 8 cells in a single wide row with independent 1 MiB backing buffers also isolate into 8 chunks
        const wideIndependentRow: Record<number, Record<string, unknown>> = {};
        for (let c = 0; c < 8; c++) {
            wideIndependentRow[c] = { v: c, custom: { slice: new Uint8Array(new ArrayBuffer(1024 * 1024), 0, 1) } };
        }
        const wideIndependentBook: IWorkbookData = {
            ...makeSnapshot(),
            sheets: { sheet: { id: 'sheet', name: 'Sheet1', cellData: { 0: wideIndependentRow } as never } },
        };
        const wideIndependentChunks = Array.from(codec.iterateChunks(wideIndependentBook));
        expect(wideIndependentChunks).toHaveLength(8);
        expect(wideIndependentChunks.map((c) => c.cellCount)).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);

        // 8 cells sharing ONE 100 KiB ArrayBuffer count the buffer once and stay in a single chunk
        const sharedBacking = new ArrayBuffer(100 * 1024);
        const sharedRows: Record<number, Record<number, Record<string, unknown>>> = {};
        for (let r = 0; r < 8; r++) {
            sharedRows[r] = { 0: { v: r, custom: { slice: new Uint8Array(sharedBacking, r, 1) } } };
        }
        const sharedBook: IWorkbookData = {
            ...makeSnapshot(),
            sheets: { sheet: { id: 'sheet', name: 'Sheet1', cellData: sharedRows as never } },
        };
        const sharedChunks = Array.from(codec.iterateChunks(sharedBook));
        expect(sharedChunks).toHaveLength(1);
        expect(sharedChunks[0].cellCount).toBe(8);

        // 16 cells with independent 100 KiB backing buffers split so each chunk's unique backing bytes stay <= 512 KiB
        const mediumRows: Record<number, Record<number, Record<string, unknown>>> = {};
        for (let r = 0; r < 16; r++) {
            mediumRows[r] = { 0: { v: r, custom: { slice: new Uint8Array(new ArrayBuffer(100 * 1024), 0, 1) } } };
        }
        const mediumBook: IWorkbookData = {
            ...makeSnapshot(),
            sheets: { sheet: { id: 'sheet', name: 'Sheet1', cellData: mediumRows as never } },
        };
        const mediumChunks = Array.from(codec.iterateChunks(mediumBook));
        expect(mediumChunks.length).toBeGreaterThanOrEqual(4);
        for (const chunk of mediumChunks) {
            expect(chunk.cellCount).toBeLessThanOrEqual(5);
        }
    });

    it('marks superseded chunked commits and fallbacks with makeCurrent: false while honoring makeCurrent: false on newer units', async () => {
        let releaseGate!: () => void;
        const gate = new Promise<void>((resolve) => {
            releaseGate = resolve;
        });
        const commits: Array<{ token: string; parts: number; makeCurrent?: boolean }> = [];
        const legacyCreates: ICreateInstanceParams[] = [];

        const sender = new SnapshotChunkSender(
            {
                createInstance: async (params) => {
                    legacyCreates.push(params);
                    return true;
                },
                beginCreateInstance: async () => true,
                putInstanceChunk: async () => {
                    await gate;
                    return true;
                },
                commitCreateInstance: async (params) => {
                    commits.push(params);
                    return true;
                },
                abortCreateInstance: async () => true,
            },
            { yieldTask: () => setImmediate() },
            [new SheetRowJsonSnapshotCodec({ minCells: 2, batchCells: 2 })]
        );

        const largeA: ICreateInstanceParams = {
            unitID: 'book-a',
            type: UniverInstanceType.UNIVER_SHEET,
            snapshot: { ...makeSnapshot(), id: 'book-a' },
        };
        const smallB: ICreateInstanceParams = {
            unitID: 'book-b',
            type: UniverInstanceType.UNIVER_SHEET,
            snapshot: {
                ...makeSnapshot(),
                id: 'book-b',
                sheets: { sheet: { id: 'sheet', name: 'Sheet1', cellData: { 0: { 0: { v: 1 } } } } },
            },
        };

        const createA = sender.createInstance(largeA);
        await expect(sender.createInstance(smallB)).resolves.toBe(true);
        expect(legacyCreates[0]).toEqual(smallB);
        expect('makeCurrent' in legacyCreates[0]).toBe(false);

        releaseGate();
        await expect(createA).resolves.toBe(true);
        expect(commits).toHaveLength(1);
        expect(commits[0].makeCurrent).toBe(false);

        // Fallback after a newer unit was created must also preserve makeCurrent: false
        let releaseGate2!: () => void;
        const gate2 = new Promise<void>((resolve) => {
            releaseGate2 = resolve;
        });
        const sender2 = new SnapshotChunkSender(
            {
                createInstance: async (params) => {
                    legacyCreates.push(params);
                    return true;
                },
                beginCreateInstance: async () => {
                    await gate2;
                    return true;
                },
                putInstanceChunk: async () => true,
                commitCreateInstance: async (params) => {
                    commits.push(params);
                    return true;
                },
                abortCreateInstance: async () => true,
            },
            { yieldTask: () => setImmediate() },
            [new SheetRowJsonSnapshotCodec({ minCells: 2, batchCells: 2 })]
        );

        const createA2 = sender2.createInstance(largeA);
        await expect(sender2.createInstance(smallB)).resolves.toBe(true);
        sender2.beforeMutation('book-a');
        releaseGate2();
        await expect(createA2).resolves.toBe(true);
        expect(legacyCreates[legacyCreates.length - 1].unitID).toBe('book-a');
        expect(legacyCreates[legacyCreates.length - 1].makeCurrent).toBe(false);

        // Creating a newer unit with makeCurrent: false must NOT strip makeCurrent from an earlier chunked unit
        const createA3 = sender.createInstance(largeA);
        await expect(sender.createInstance({ ...smallB, makeCurrent: false })).resolves.toBe(true);
        await expect(createA3).resolves.toBe(true);
        expect(commits[commits.length - 1].makeCurrent).toBeUndefined();

        sender.dispose();
        sender2.dispose();
    });
});

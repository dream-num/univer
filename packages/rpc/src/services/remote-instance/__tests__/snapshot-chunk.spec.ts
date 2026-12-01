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

import type { IWorkbookData } from '@univerjs/core';
import { UniverInstanceType } from '@univerjs/core';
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
});

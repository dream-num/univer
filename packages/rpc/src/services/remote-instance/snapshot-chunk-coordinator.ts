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

import type { IBaseSnapshot, IWorkbookData, UniverInstanceType } from '@univerjs/core';
import type { ISnapshotChunkCodec, ISnapshotChunkLimits, ISnapshotChunkPayload } from './snapshot-chunk.codec';
import { SheetRowJsonSnapshotCodec } from './snapshot-chunk.codec';

export interface ICreateInstanceParams {
    unitID: string;
    type: UniverInstanceType;
    snapshot: IWorkbookData | IBaseSnapshot;
}

export interface IBeginCreateInstanceParams {
    token: string;
    codecId: string;
    params: ICreateInstanceParams;
}

export interface IPutInstanceChunkParams {
    token: string;
    index: number;
    payload: ISnapshotChunkPayload;
}

export interface ICommitCreateInstanceParams {
    token: string;
    parts: number;
}

export interface IAbortCreateInstanceParams {
    token: string;
}

export interface IChunkedRemoteEndpoint {
    createInstance(params: ICreateInstanceParams): Promise<boolean>;
    beginCreateInstance?(params: IBeginCreateInstanceParams): Promise<boolean>;
    putInstanceChunk?(params: IPutInstanceChunkParams): Promise<boolean>;
    commitCreateInstance?(params: ICommitCreateInstanceParams): Promise<boolean>;
    abortCreateInstance?(params: IAbortCreateInstanceParams): Promise<boolean>;
}

export interface ISnapshotChunkOptions {
    /** Minimum cells required before enabling chunked transfer. Default: 4096. */
    minCells?: number;
    /** Target cells per chunk. Default: 8192. */
    batchCells?: number;
    /** Approximate serialized byte/char budget per chunk. Default: 1 MiB. */
    maxChunkBytes?: number;
    /** Maximum concurrent in-flight chunk RPCs per session. Default: 4. */
    inFlight?: number;
    /** Custom macrotask yield hook (defaults to MessageChannel). */
    yieldTask?: () => Promise<void>;
}

export const DEFAULT_SNAPSHOT_CHUNK_OPTIONS: Required<Omit<ISnapshotChunkOptions, 'yieldTask'>> = {
    minCells: 4096,
    batchCells: 8192,
    maxChunkBytes: 1024 * 1024,
    inFlight: 4,
};

interface IMacrotaskScheduler {
    yieldTask: () => Promise<void>;
    close: () => void;
}

function createMacrotaskScheduler(): IMacrotaskScheduler {
    if (typeof MessageChannel !== 'undefined') {
        const channel = new MessageChannel();
        const queue: Array<() => void> = [];
        channel.port1.onmessage = () => {
            const resolve = queue.shift();
            if (resolve) {
                resolve();
            }
        };
        const unref1 = (channel.port1 as unknown as { unref?: () => void }).unref;
        const unref2 = (channel.port2 as unknown as { unref?: () => void }).unref;
        unref1?.call(channel.port1);
        unref2?.call(channel.port2);
        return {
            yieldTask: () => new Promise<void>((resolve) => {
                queue.push(resolve);
                channel.port2.postMessage(null);
            }),
            close: () => {
                channel.port1.close();
                channel.port2.close();
            },
        };
    }
    return {
        yieldTask: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
        close: () => {},
    };
}

interface IReceiverSession {
    codec: ISnapshotChunkCodec;
    params: ICreateInstanceParams;
    parts: Set<number>;
}

/**
 * Worker-side receiver that buffers and validates chunked snapshot sessions
 * before atomically invoking `createInstance`.
 */
export class SnapshotChunkReceiver {
    private readonly _codecs = new Map<string, ISnapshotChunkCodec>();
    private readonly _sessions = new Map<string, IReceiverSession>();
    private readonly _units = new Map<string, string>();

    constructor(
        private readonly _createInstance: (params: ICreateInstanceParams) => Promise<boolean>,
        codecs: ISnapshotChunkCodec[] = [new SheetRowJsonSnapshotCodec()]
    ) {
        for (const codec of codecs) {
            this._codecs.set(codec.codecId, codec);
        }
    }

    registerCodec(codec: ISnapshotChunkCodec): void {
        this._codecs.set(codec.codecId, codec);
    }

    begin({ token, codecId, params }: IBeginCreateInstanceParams): boolean {
        if (typeof token !== 'string' || !params?.unitID || !params?.snapshot) {
            throw new Error('Invalid snapshot session');
        }
        const codec = this._codecs.get(codecId);
        if (!codec || codec.type !== params.type) {
            throw new Error(`Unsupported snapshot codec: ${codecId}`);
        }
        const existingToken = this._units.get(params.unitID);
        if (existingToken) {
            this.abort({ token: existingToken });
        }
        const targetSnapshot = codec.extractMetadata(params.snapshot);
        this._sessions.set(token, {
            codec,
            params: { ...params, snapshot: targetSnapshot as IWorkbookData | IBaseSnapshot },
            parts: new Set<number>(),
        });
        this._units.set(params.unitID, token);
        return true;
    }

    put({ token, index, payload }: IPutInstanceChunkParams): boolean {
        const session = this._getSession(token);
        if (!Number.isSafeInteger(index) || index < 0) {
            throw new Error('Invalid snapshot block index');
        }
        if (session.parts.has(index)) {
            throw new Error('Duplicate snapshot block');
        }
        session.codec.applyChunk(session.params.snapshot, payload);
        session.parts.add(index);
        return true;
    }

    commit({ token, parts }: ICommitCreateInstanceParams): Promise<boolean> {
        const session = this._getSession(token);
        if (!Number.isSafeInteger(parts) || parts < 0 || session.parts.size !== parts) {
            throw new Error('Missing snapshot blocks');
        }
        for (let index = 0; index < parts; index++) {
            if (!session.parts.has(index)) {
                throw new Error('Missing snapshot blocks');
            }
        }
        this.abort({ token });
        return this._createInstance(session.params);
    }

    abort({ token }: IAbortCreateInstanceParams): boolean {
        const session = this._sessions.get(token);
        this._sessions.delete(token);
        if (session && this._units.get(session.params.unitID) === token) {
            this._units.delete(session.params.unitID);
        }
        return true;
    }

    dispose(): void {
        this._sessions.clear();
        this._units.clear();
    }

    private _getSession(token: string): IReceiverSession {
        const session = this._sessions.get(token);
        if (!session) {
            throw new Error('Unknown snapshot session');
        }
        return session;
    }
}

interface ISenderSessionState {
    token: string;
    codec: ISnapshotChunkCodec;
    params: ICreateInstanceParams;
    stopped: boolean;
    finished: boolean;
    allPosted: boolean;
    commitAttempted: boolean;
    sourceChanged: boolean;
    parts: number;
    promise: Promise<boolean>;
    resolve: (value: boolean) => void;
    reject: (reason?: unknown) => void;
}

/**
 * Main-thread coordinator for chunked snapshot transmission with live-mutation
 * protection, bounded in-flight concurrency, per-unit readiness barriers,
 * and transparent fallback for older remote peers.
 */
export class SnapshotChunkSender {
    private readonly _codecsByType = new Map<UniverInstanceType, ISnapshotChunkCodec>();
    private readonly _pending = new Map<string, ISenderSessionState>();
    private readonly _failures = new Map<string, unknown>();
    private readonly _scheduler: IMacrotaskScheduler;
    private readonly _minCells: number;
    private readonly _limits: ISnapshotChunkLimits;
    private readonly _inFlight: number;
    private _sequence = 0;
    private _disposed = false;
    private _remoteUnsupported = false;

    constructor(
        private readonly _remote: IChunkedRemoteEndpoint,
        options: ISnapshotChunkOptions = {},
        codecs: ISnapshotChunkCodec[] = [new SheetRowJsonSnapshotCodec()]
    ) {
        this._minCells = options.minCells ?? DEFAULT_SNAPSHOT_CHUNK_OPTIONS.minCells;
        const batchCells = options.batchCells ?? DEFAULT_SNAPSHOT_CHUNK_OPTIONS.batchCells;
        const maxChunkBytes = options.maxChunkBytes ?? DEFAULT_SNAPSHOT_CHUNK_OPTIONS.maxChunkBytes;
        const inFlight = options.inFlight ?? DEFAULT_SNAPSHOT_CHUNK_OPTIONS.inFlight;

        if (!Number.isInteger(batchCells) || batchCells < 1 || batchCells > 65536 || !Number.isInteger(inFlight) || inFlight < 1 || inFlight > 8) {
            throw new Error('Invalid snapshot chunk window configuration');
        }

        this._limits = { batchCells, maxChunkBytes };
        this._inFlight = inFlight;
        this._scheduler = options.yieldTask
            ? { yieldTask: options.yieldTask, close: () => {} }
            : createMacrotaskScheduler();

        for (const codec of codecs) {
            this._codecsByType.set(codec.type, codec);
        }
    }

    registerCodec(codec: ISnapshotChunkCodec): void {
        this._codecsByType.set(codec.type, codec);
    }

    hasPendingSessions(): boolean {
        return this._pending.size > 0;
    }

    shouldUseChunked(params: ICreateInstanceParams): boolean {
        if (this._disposed || this._remoteUnsupported) {
            return false;
        }
        if (
            typeof this._remote.beginCreateInstance !== 'function' ||
            typeof this._remote.putInstanceChunk !== 'function' ||
            typeof this._remote.commitCreateInstance !== 'function'
        ) {
            return false;
        }
        const codec = this._codecsByType.get(params.type);
        if (!codec) {
            return false;
        }
        return codec.shouldChunk(params.snapshot, this._minCells);
    }

    createInstance(params: ICreateInstanceParams): Promise<boolean> {
        if (this._disposed) {
            return Promise.resolve(false);
        }
        this.cancel(params.unitID);
        this._failures.delete(params.unitID);

        if (!this.shouldUseChunked(params)) {
            return this._remote.createInstance(params);
        }

        const codec = this._codecsByType.get(params.type)!;
        let resolvePromise!: (value: boolean) => void;
        let rejectPromise!: (reason?: unknown) => void;
        const promise = new Promise<boolean>((resolve, reject) => {
            resolvePromise = resolve;
            rejectPromise = reject;
        });

        const state: ISenderSessionState = {
            token: `snapshot-${++this._sequence}`,
            codec,
            params,
            stopped: false,
            finished: false,
            allPosted: false,
            commitAttempted: false,
            sourceChanged: false,
            parts: 0,
            promise,
            resolve: resolvePromise,
            reject: rejectPromise,
        };

        this._pending.set(params.unitID, state);
        this._run(state).catch((error) => this._finish(state, false, error));
        return promise;
    }

    /**
     * Must be invoked synchronously BEFORE a source mutation modifies the live snapshot.
     */
    beforeMutation(unitID?: string): void {
        if (this._pending.size === 0) {
            return;
        }
        for (const state of this._pending.values()) {
            if (unitID && state.params.unitID !== unitID) {
                continue;
            }
            if (state.allPosted) {
                state.sourceChanged = true;
            } else {
                this._fallback(state);
            }
        }
    }

    /**
     * Wait for any pending chunked creation of `unitID` (or all units if omitted)
     * before applying mutations. Rejects if creation failed after source edits.
     */
    async waitForUnit(unitID?: string): Promise<boolean> {
        const failure = unitID ? this._failures.get(unitID) : this._failures.values().next().value;
        if (failure) {
            throw failure;
        }
        if (this._pending.size === 0) {
            return true;
        }
        const states = Array.from(this._pending.values()).filter((state) => !unitID || state.params.unitID === unitID);
        if (states.length === 0) {
            return true;
        }
        const results = await Promise.all(states.map((state) => state.promise));
        return !results.some((ready) => !ready);
    }

    cancel(unitID: string): void {
        const state = this._pending.get(unitID);
        if (state) {
            state.stopped = true;
            this._abortRemote(state);
            this._finish(state, false);
        }
        this._failures.delete(unitID);
    }

    dispose(): void {
        this._disposed = true;
        for (const unitID of Array.from(this._pending.keys())) {
            this.cancel(unitID);
        }
        this._failures.clear();
        this._scheduler.close();
    }

    private _finish(state: ISenderSessionState, result: boolean, error?: unknown): void {
        if (state.finished) {
            return;
        }
        state.finished = true;
        state.stopped = true;
        if (error !== undefined) {
            this._failures.set(state.params.unitID, error);
        }
        if (this._pending.get(state.params.unitID) === state) {
            this._pending.delete(state.params.unitID);
        }
        if (error !== undefined) {
            state.reject(error);
        } else {
            state.resolve(result);
        }
    }

    private _abortRemote(state: ISenderSessionState): void {
        if (typeof this._remote.abortCreateInstance !== 'function') {
            return;
        }
        Promise.resolve()
            .then(() => this._remote.abortCreateInstance?.({ token: state.token }))
            .catch(() => false);
    }

    private _canSafelyFallbackToLegacy(state: ISenderSessionState): boolean {
        return !state.commitAttempted && !state.sourceChanged;
    }

    private _invokeLegacyCreateSynchronously(state: ISenderSessionState): void {
        try {
            Promise.resolve(this._remote.createInstance(state.params)).then(
                (value) => this._finish(state, value),
                (failure) => this._finish(state, false, failure)
            );
        } catch (failure) {
            this._finish(state, false, failure);
        }
    }

    private _fallback(state: ISenderSessionState, error?: unknown): void {
        if (state.stopped || state.finished) {
            return;
        }
        if (!this._canSafelyFallbackToLegacy(state)) {
            const failure = error ?? new Error('Snapshot changed during failed transmission');
            this._abortRemote(state);
            this._finish(state, false, failure);
            return;
        }
        state.stopped = true;
        this._abortRemote(state);
        this._invokeLegacyCreateSynchronously(state);
    }

    private async _beginRemoteSession(state: ISenderSessionState): Promise<void> {
        try {
            await this._remote.beginCreateInstance!({
                token: state.token,
                codecId: state.codec.codecId,
                params: {
                    ...state.params,
                    snapshot: state.codec.extractMetadata(state.params.snapshot) as IWorkbookData | IBaseSnapshot,
                },
            });
        } catch (beginError) {
            if (this._isUnsupportedError(beginError)) {
                this._remoteUnsupported = true;
            }
            throw beginError;
        }
    }

    private async _run(state: ISenderSessionState): Promise<void> {
        try {
            await this._beginRemoteSession(state);

            const iterator = state.codec.iterateChunks(state.params.snapshot, this._limits);
            while (!state.stopped && !state.allPosted) {
                const window: Array<Promise<boolean>> = [];
                for (let index = 0; index < this._inFlight; index++) {
                    if (state.stopped) {
                        break;
                    }
                    const next = iterator.next();
                    if (next.done) {
                        state.allPosted = true;
                        break;
                    }
                    const part = state.parts++;
                    window.push(Promise.resolve(this._remote.putInstanceChunk!({
                        token: state.token,
                        index: part,
                        payload: next.value,
                    })));
                }
                await Promise.all(window);
                if (!state.allPosted && !state.stopped) {
                    await this._scheduler.yieldTask();
                }
            }

            if (!state.stopped) {
                state.commitAttempted = true;
                const created = await this._remote.commitCreateInstance!({
                    token: state.token,
                    parts: state.parts,
                });
                this._finish(state, created);
            }
        } catch (error) {
            this._fallback(state, error);
        }
    }

    private _isUnsupportedError(error: unknown): boolean {
        const message = error instanceof Error ? error.message : String(error);
        return /not a function|missing method|method not found|unsupported/i.test(message);
    }
}

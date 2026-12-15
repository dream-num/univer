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
import { UniverError, UniverErrorCode } from '@univerjs/core';
import type { ISnapshotChunkCodec, ISnapshotChunkPayload } from './snapshot-chunk.codec';
import { SheetRowJsonSnapshotCodec } from './snapshot-chunk.codec';

export interface ICreateInstanceParams {
    unitID: string;
    type: UniverInstanceType;
    snapshot: IWorkbookData | IBaseSnapshot;
    makeCurrent?: boolean;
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
    makeCurrent?: boolean;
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

export interface ISnapshotChunkSenderOptions {
    inFlight?: number;
    yieldTask?: () => Promise<void>;
}

const DEFAULT_IN_FLIGHT = 4;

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
            throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Invalid snapshot session');
        }
        const codec = this._codecs.get(codecId);
        if (!codec || codec.type !== params.type) {
            throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, `Unsupported snapshot codec: ${codecId}`);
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
            throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Invalid snapshot block index');
        }
        if (session.parts.has(index)) {
            throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Duplicate snapshot block');
        }
        session.codec.applyChunk(session.params.snapshot, payload);
        session.parts.add(index);
        return true;
    }

    commit({ token, parts, makeCurrent }: ICommitCreateInstanceParams): Promise<boolean> {
        const session = this._getSession(token);
        if (!Number.isSafeInteger(parts) || parts < 0 || session.parts.size !== parts) {
            throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Missing snapshot blocks');
        }
        for (let index = 0; index < parts; index++) {
            if (!session.parts.has(index)) {
                throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Missing snapshot blocks');
            }
        }
        const params = makeCurrent === false
            ? { ...session.params, makeCurrent: false }
            : session.params;
        this.abort({ token });
        return this._createInstance(params);
    }

    hasSession(token: string): boolean {
        return this._sessions.has(token);
    }

    getUnitSessionToken(unitID: string): string | undefined {
        return this._units.get(unitID);
    }

    abortUnit(unitID: string): string | null {
        const token = this._units.get(unitID);
        if (!token) {
            return null;
        }
        this.abort({ token });
        return token;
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
            throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Unknown snapshot session');
        }
        return session;
    }
}

interface ISenderSessionState {
    token: string;
    createSequence: number | null;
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
    private readonly _latestCreateSequenceByType = new Map<UniverInstanceType, number>();
    private readonly _scheduler: IMacrotaskScheduler;
    private readonly _inFlight: number;
    private _sequence = 0;
    private _createSequence = 0;
    private _disposed = false;
    private _remoteUnsupported = false;

    constructor(
        private readonly _remote: IChunkedRemoteEndpoint,
        options: ISnapshotChunkSenderOptions = {},
        codecs: ISnapshotChunkCodec[] = [new SheetRowJsonSnapshotCodec()]
    ) {
        const inFlight = options.inFlight ?? DEFAULT_IN_FLIGHT;

        if (!Number.isInteger(inFlight) || inFlight < 1 || inFlight > 8) {
            throw new UniverError(UniverErrorCode.INVALID_SNAPSHOT_CHUNK, 'Invalid snapshot chunk window configuration');
        }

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
        return codec.shouldChunk(params.snapshot);
    }

    createInstance(params: ICreateInstanceParams): Promise<boolean> {
        if (this._disposed) {
            return Promise.resolve(false);
        }
        this.cancel(params.unitID);
        this._failures.delete(params.unitID);

        const createSequence = params.makeCurrent === false ? null : ++this._createSequence;
        if (createSequence !== null) {
            this._latestCreateSequenceByType.set(params.type, createSequence);
        }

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
            createSequence,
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
     * Wait for any pending chunked creation of `unitID` (or all in-flight units if omitted)
     * before applying mutations. Rejects only when a targeted `unitID` failed creation,
     * so one failed workbook never blocks global or multi-workbook mutations for healthy units.
     */
    async waitForUnit(unitID?: string): Promise<boolean> {
        if (unitID) {
            const failure = this._failures.get(unitID);
            if (failure) {
                throw failure;
            }
            const state = this._pending.get(unitID);
            if (!state) {
                return true;
            }
            return Boolean(await state.promise);
        }
        if (this._pending.size === 0) {
            return true;
        }
        await Promise.allSettled(Array.from(this._pending.values(), (state) => state.promise));
        return true;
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
        this._latestCreateSequenceByType.clear();
        this._scheduler.close();
    }

    private _shouldMakeCurrent(state: ISenderSessionState): boolean {
        return state.createSequence !== null &&
            this._latestCreateSequenceByType.get(state.params.type) === state.createSequence;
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
        try {
            Promise.resolve(this._remote.abortCreateInstance({ token: state.token })).catch(() => false);
        } catch {
            // ignore synchronous abort errors from mock or disposed peers
        }
    }

    private _canSafelyFallbackToLegacy(state: ISenderSessionState): boolean {
        return !state.commitAttempted && !state.sourceChanged;
    }

    private _invokeLegacyCreateSynchronously(state: ISenderSessionState): void {
        const createParams = this._shouldMakeCurrent(state) || state.params.makeCurrent === false
            ? state.params
            : { ...state.params, makeCurrent: false };
        try {
            Promise.resolve(this._remote.createInstance(createParams)).then(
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
            const failure = error ?? new UniverError(
                UniverErrorCode.INVALID_SNAPSHOT_CHUNK,
                'Snapshot changed during failed transmission'
            );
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

    private _sendNextWindow(
        state: ISenderSessionState,
        iterator: Generator<ISnapshotChunkPayload>
    ): Array<Promise<boolean>> {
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
        return window;
    }

    private async _run(state: ISenderSessionState): Promise<void> {
        try {
            await this._beginRemoteSession(state);

            const iterator = state.codec.iterateChunks(state.params.snapshot);
            while (!state.stopped && !state.allPosted) {
                await Promise.all(this._sendNextWindow(state, iterator));
                if (!state.allPosted && !state.stopped) {
                    await this._scheduler.yieldTask();
                }
            }

            if (!state.stopped) {
                state.commitAttempted = true;
                const commitParams: ICommitCreateInstanceParams = this._shouldMakeCurrent(state)
                    ? { token: state.token, parts: state.parts }
                    : { token: state.token, parts: state.parts, makeCurrent: false };
                const created = await this._remote.commitCreateInstance!(commitParams);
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

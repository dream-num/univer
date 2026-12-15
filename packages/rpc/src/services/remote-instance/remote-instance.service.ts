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

import type { IExecutionOptions, IMutationInfo } from '@univerjs/core';
import {
    createIdentifier,
    createUniverError,
    ICommandService,
    ILogService,
    Inject,
    IUniverInstanceService,
    LifecycleService,
    LifecycleStages,
    UniverError,
    UniverErrorCode,
    UniverInstanceType,
} from '@univerjs/core';
import type {
    IAbortCreateInstanceParams,
    IBeginCreateInstanceParams,
    ICommitCreateInstanceParams,
    ICreateInstanceParams,
    IPutInstanceChunkParams,
} from './snapshot-chunk-coordinator';
import { SnapshotChunkReceiver } from './snapshot-chunk-coordinator';

export interface IRemoteSyncMutationOptions extends IExecutionOptions {
    /** If this mutation is executed after it was sent from the peer univer instance (e.g. in a web worker). */
    fromSync?: boolean;
}

export const RemoteSyncServiceName = 'rpc.remote-sync.service';
/**
 * This service is provided by the primary Univer.
 *
 * Replica Univer could call this service to update mutations back to the primary Univer.
 */
export const IRemoteSyncService = createIdentifier<IRemoteSyncService>(RemoteSyncServiceName);
export interface IRemoteSyncService {
    syncMutation(params: { mutationInfo: IMutationInfo }, options?: IExecutionOptions): Promise<boolean>;
}
export class RemoteSyncPrimaryService implements IRemoteSyncService {
    constructor(@ICommandService private readonly _commandService: ICommandService) {
        // empty
    }

    async syncMutation(params: { mutationInfo: IMutationInfo }, options?: IExecutionOptions): Promise<boolean> {
        const { fromCollab, ...restOptions } = options || {};
        return this._commandService.syncExecuteCommand(params.mutationInfo.id, params.mutationInfo.params, {
            ...restOptions,
            onlyLocal: true,
            fromSync: true,
        });
    }
}

export const RemoteInstanceServiceName = 'univer.remote-instance-service';

/**
 * This service is provided by the replica Univer.
 *
 * Primary univer could call this service to init and dispose univer business instances
 * and sync mutations to replica univer.
 */
export const IRemoteInstanceService = createIdentifier<IRemoteInstanceService>(RemoteInstanceServiceName);
export interface IRemoteInstanceService {
    /** Tell other modules if the `IRemoteInstanceService` is ready to load files. */
    whenReady(): Promise<true>;

    createInstance(params: ICreateInstanceParams): Promise<boolean>;
    beginCreateInstance?(params: IBeginCreateInstanceParams): Promise<boolean>;
    putInstanceChunk?(params: IPutInstanceChunkParams): Promise<boolean>;
    commitCreateInstance?(params: ICommitCreateInstanceParams): Promise<boolean>;
    abortCreateInstance?(params: IAbortCreateInstanceParams): Promise<boolean>;
    disposeInstance(params: { unitID: string }): Promise<boolean>;
    syncMutation(params: { mutationInfo: IMutationInfo }, options?: IExecutionOptions): Promise<boolean>;
}

export class WebWorkerRemoteInstanceService implements IRemoteInstanceService {
    private readonly _chunkReceiver: SnapshotChunkReceiver;
    private readonly _latestCreateOrderByType = new Map<UniverInstanceType, number>();
    private readonly _sessionCreateOrder = new Map<string, { type: UniverInstanceType; order: number | null }>();
    private _createOrder = 0;
    private _inCommitCreate = false;

    constructor(
        @IUniverInstanceService protected readonly _univerInstanceService: IUniverInstanceService,
        @ICommandService protected readonly _commandService: ICommandService,
        @ILogService protected readonly _logService: ILogService,
        @Inject(LifecycleService) protected readonly _lifecycleService: LifecycleService
    ) {
        this._chunkReceiver = new SnapshotChunkReceiver((params) => this.createInstance(params));
    }

    dispose(): void {
        this._chunkReceiver.dispose();
        this._latestCreateOrderByType.clear();
        this._sessionCreateOrder.clear();
    }

    whenReady(): Promise<true> {
        if (this._lifecycleService.stage >= LifecycleStages.Ready) return Promise.resolve(true);
        return this._lifecycleService.onStage(LifecycleStages.Ready).then(() => true);
    }

    async beginCreateInstance(params: IBeginCreateInstanceParams): Promise<boolean> {
        const previousToken = params?.params?.unitID
            ? this._chunkReceiver.getUnitSessionToken(params.params.unitID)
            : undefined;
        const result = this._chunkReceiver.begin(params);
        if (previousToken && previousToken !== params.token) {
            this._sessionCreateOrder.delete(previousToken);
        }
        const order = params.params.makeCurrent === false ? null : ++this._createOrder;
        if (order !== null) {
            this._latestCreateOrderByType.set(params.params.type, order);
        }
        this._sessionCreateOrder.set(params.token, { type: params.params.type, order });
        return result;
    }

    async putInstanceChunk(params: IPutInstanceChunkParams): Promise<boolean> {
        return this._chunkReceiver.put(params);
    }

    async commitCreateInstance(params: ICommitCreateInstanceParams): Promise<boolean> {
        const entry = this._sessionCreateOrder.get(params.token);
        const superseded = entry !== undefined && (
            entry.order === null || this._latestCreateOrderByType.get(entry.type) !== entry.order
        );
        const commitParams = params.makeCurrent === false || superseded
            ? { ...params, makeCurrent: false }
            : params;

        this._inCommitCreate = true;
        try {
            return await this._chunkReceiver.commit(commitParams);
        } finally {
            this._inCommitCreate = false;
            if (!this._chunkReceiver.hasSession(params.token)) {
                this._sessionCreateOrder.delete(params.token);
            }
        }
    }

    async abortCreateInstance(params: IAbortCreateInstanceParams): Promise<boolean> {
        this._sessionCreateOrder.delete(params.token);
        return this._chunkReceiver.abort(params);
    }

    async syncMutation(params: { mutationInfo: IMutationInfo }, options?: IExecutionOptions): Promise<boolean> {
        return this._applyMutation(params.mutationInfo, options);
    }

    async createInstance(params: ICreateInstanceParams): Promise<boolean> {
        this._logService.debug(`[WebWorkerRemoteInstanceService]: Creating instance with id ${params.unitID}`);
        const { type, snapshot, makeCurrent } = params;
        if (!this._inCommitCreate && makeCurrent !== false) {
            this._latestCreateOrderByType.set(type, ++this._createOrder);
        }
        const createOptions = makeCurrent === false ? { makeCurrent: false } : undefined;
        try {
            switch (type) {
                case UniverInstanceType.UNIVER_SHEET:
                    if (createOptions) {
                        this._univerInstanceService.createUnit(UniverInstanceType.UNIVER_SHEET, snapshot, createOptions);
                    } else {
                        this._univerInstanceService.createUnit(UniverInstanceType.UNIVER_SHEET, snapshot);
                    }
                    return true;
                case UniverInstanceType.UNIVER_BASE:
                    if (createOptions) {
                        this._univerInstanceService.createUnit(UniverInstanceType.UNIVER_BASE, snapshot, createOptions);
                    } else {
                        this._univerInstanceService.createUnit(UniverInstanceType.UNIVER_BASE, snapshot);
                    }
                    return true;
                default:
                    throw new UniverError(
                        UniverErrorCode.UNSUPPORTED_UNIT_TYPE,
                        `[WebWorkerRemoteInstanceService]: cannot create replica for document type: ${type}.`
                    );
            }
        } catch (err: unknown) {
            if (err instanceof Error) {
                throw err;
            } else {
                throw createUniverError(TypeError, UniverErrorCode.RPC_FAILURE, `${err}`);
            }
        }
    }

    async disposeInstance(params: { unitID: string }): Promise<boolean> {
        this._logService.debug(`[WebWorkerRemoteInstanceService]: Disposing instance with id ${params.unitID}`);
        const abortedToken = this._chunkReceiver.abortUnit(params.unitID);
        if (abortedToken) {
            this._sessionCreateOrder.delete(abortedToken);
        }
        return this._univerInstanceService.disposeUnit(params.unitID);
    }

    protected _applyMutation(mutationInfo: IMutationInfo, options?: IExecutionOptions): boolean {
        const { id, params: mutationParams } = mutationInfo;
        const { fromCollab, ...restOptions } = options || {};
        return this._commandService.syncExecuteCommand(id, mutationParams, {
            ...restOptions,
            onlyLocal: true,
            fromSync: true,
        });
    }
}

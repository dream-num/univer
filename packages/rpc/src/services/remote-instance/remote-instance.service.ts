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

import type { IBaseSnapshot, IExecutionOptions, IMutationInfo, IWorkbookData } from '@univerjs/core';
import { createIdentifier, ICommandService, ILogService, Inject, IUniverInstanceService, LifecycleService, LifecycleStages, UniverInstanceType } from '@univerjs/core';
import type {
    IAbortCreateInstanceParams,
    IBeginCreateInstanceParams,
    ICommitCreateInstanceParams,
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

    createInstance(params: { unitID: string; type: UniverInstanceType; snapshot: IWorkbookData | IBaseSnapshot }): Promise<boolean>;
    beginCreateInstance?(params: IBeginCreateInstanceParams): Promise<boolean>;
    putInstanceChunk?(params: IPutInstanceChunkParams): Promise<boolean>;
    commitCreateInstance?(params: ICommitCreateInstanceParams): Promise<boolean>;
    abortCreateInstance?(params: IAbortCreateInstanceParams): Promise<boolean>;
    disposeInstance(params: { unitID: string }): Promise<boolean>;
    syncMutation(params: { mutationInfo: IMutationInfo }, options?: IExecutionOptions): Promise<boolean>;
}

export class WebWorkerRemoteInstanceService implements IRemoteInstanceService {
    private readonly _chunkReceiver: SnapshotChunkReceiver;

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
    }

    whenReady(): Promise<true> {
        if (this._lifecycleService.stage >= LifecycleStages.Ready) return Promise.resolve(true);
        return this._lifecycleService.onStage(LifecycleStages.Ready).then(() => true);
    }

    async beginCreateInstance(params: IBeginCreateInstanceParams): Promise<boolean> {
        return this._chunkReceiver.begin(params);
    }

    async putInstanceChunk(params: IPutInstanceChunkParams): Promise<boolean> {
        return this._chunkReceiver.put(params);
    }

    async commitCreateInstance(params: ICommitCreateInstanceParams): Promise<boolean> {
        return this._chunkReceiver.commit(params);
    }

    async abortCreateInstance(params: IAbortCreateInstanceParams): Promise<boolean> {
        return this._chunkReceiver.abort(params);
    }

    async syncMutation(params: { mutationInfo: IMutationInfo }, options?: IExecutionOptions): Promise<boolean> {
        return this._applyMutation(params.mutationInfo, options);
    }

    async createInstance(params: {
        unitID: string;
        type: UniverInstanceType;
        snapshot: IWorkbookData | IBaseSnapshot;
    }): Promise<boolean> {
        this._logService.debug(`[WebWorkerRemoteInstanceService]: Creating instance with id ${params.unitID}`);
        const { type, snapshot } = params;
        try {
            switch (type) {
                case UniverInstanceType.UNIVER_SHEET:
                    this._univerInstanceService.createUnit(UniverInstanceType.UNIVER_SHEET, snapshot);
                    return true;
                case UniverInstanceType.UNIVER_BASE:
                    this._univerInstanceService.createUnit(UniverInstanceType.UNIVER_BASE, snapshot);
                    return true;
                default:
                    throw new Error(
                        `[WebWorkerRemoteInstanceService]: cannot create replica for document type: ${type}.`
                    );
            }
        } catch (err: unknown) {
            if (err instanceof Error) {
                throw err;
            } else {
                throw new TypeError(`${err}`);
            }
        }
    }

    async disposeInstance(params: { unitID: string }): Promise<boolean> {
        this._logService.debug(`[WebWorkerRemoteInstanceService]: Disposing instance with id ${params.unitID}`);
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

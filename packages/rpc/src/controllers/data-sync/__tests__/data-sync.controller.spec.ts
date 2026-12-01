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

import type { ICommandService, IConfigService, ILogService, Injector, IUniverInstanceService } from '@univerjs/core';
import { CommandType, UniverInstanceType } from '@univerjs/core';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { IRPCChannelService } from '../../../services/rpc/channel.service';
import type { IChannel } from '../../../services/rpc/rpc.service';
import { IRemoteInstanceService, IRemoteSyncService, RemoteInstanceServiceName, RemoteSyncServiceName } from '../../../services/remote-instance/remote-instance.service';
import { ChannelClientDisposedError } from '../../../services/rpc/rpc.service';
import { DataSyncPrimaryController } from '../data-sync-primary.controller';
import { DataSyncReplicaController } from '../data-sync-replica.controller';

interface IDependencyFactory {
    useFactory: () => unknown;
}

function buildRemoteChannel(target: Record<string, (...args: unknown[]) => unknown>): IChannel {
    return {
        call: (async (method: string, args?: unknown[]) => {
            const fn = target[method];
            if (!fn) {
                throw new Error(`missing method: ${method}`);
            }
            return args ? fn(...args) : fn();
        }) as IChannel['call'],
        subscribe: (() => new Subject<unknown>().asObservable()) as IChannel['subscribe'],
    };
}

async function flushPromises(times = 6): Promise<void> {
    for (let index = 0; index < times; index++) {
        await Promise.resolve();
    }
}

describe('data-sync controllers', () => {
    it('DataSyncPrimaryController should sync add/dispose/mutation with branch guards', async () => {
        const added$ = new Subject<{ unit: { getUnitId(): string; getSnapshot(): unknown } }>();
        const disposed$ = new Subject<{ getUnitId(): string }>();
        let commandCallback: ((commandInfo: unknown, options?: unknown) => void) | undefined;
        const dependencies: Array<[unknown, IDependencyFactory]> = [];
        let remoteProxy: unknown;

        const remoteInstanceImpl = {
            createInstance: vi.fn(async () => true),
            disposeInstance: vi.fn(async () => true),
            syncMutation: vi.fn(async () => true),
            whenReady: vi.fn(async () => true as const),
        };

        const remoteChannel = buildRemoteChannel(remoteInstanceImpl);

        const rpcChannelService: IRPCChannelService = {
            requestChannel: vi.fn(() => remoteChannel),
            registerChannel: vi.fn(),
        };

        const injector = {
            add: vi.fn((dependency: [unknown, IDependencyFactory]) => {
                dependencies.push(dependency);
            }),
            get: vi.fn((token: unknown) => {
                if (token === IRemoteInstanceService) {
                    if (!remoteProxy) {
                        const record = dependencies.find(([depToken]) => depToken === IRemoteInstanceService);
                        remoteProxy = record?.[1].useFactory();
                    }
                    return remoteProxy;
                }
                return undefined;
            }),
        } as unknown as Injector;

        const commandService = {
            onCommandExecuted: vi.fn((callback: (commandInfo: unknown, options?: unknown) => void) => {
                commandCallback = callback;
                return { dispose: vi.fn() };
            }),
        } as unknown as ICommandService;

        const univerInstanceService = {
            getTypeOfUnitAdded$: vi.fn(() => added$.asObservable()),
            getTypeOfUnitDisposed$: vi.fn(() => disposed$.asObservable()),
            getUnit: vi.fn((unitId: string) => {
                if (unitId !== 'unit-2') {
                    return null;
                }
                return {
                    type: UniverInstanceType.UNIVER_BASE,
                    getUnitId: () => 'unit-2',
                    getSnapshot: () => ({ base: true }),
                };
            }),
        } as unknown as IUniverInstanceService;

        const remoteSyncService = {
            syncMutation: vi.fn(async () => true),
        };
        const logService = {
            error: vi.fn(),
        } as unknown as ILogService;

        const controller = new DataSyncPrimaryController(
            injector,
            commandService,
            univerInstanceService,
            rpcChannelService,
            remoteSyncService as never,
            logService
        );

        expect(rpcChannelService.registerChannel).toHaveBeenCalledWith(RemoteSyncServiceName, expect.any(Object));
        expect(rpcChannelService.requestChannel).toHaveBeenCalledWith(RemoteInstanceServiceName);

        const workbook = {
            getUnitId: () => 'unit-1',
            getSnapshot: () => ({ snapshot: true }),
        };
        added$.next({ unit: workbook });
        await Promise.resolve();
        expect(remoteInstanceImpl.createInstance).toHaveBeenCalledWith({
            unitID: 'unit-1',
            type: UniverInstanceType.UNIVER_SHEET,
            snapshot: { snapshot: true },
        });

        disposed$.next({ getUnitId: () => 'unit-1' });
        await Promise.resolve();
        expect(remoteInstanceImpl.disposeInstance).toHaveBeenCalledWith({ unitID: 'unit-1' });

        controller.registerSyncingMutations({ id: 'm-sync' } as never);

        const unit2Disposable = controller.syncUnit('unit-2');
        expect(remoteInstanceImpl.createInstance).toHaveBeenCalledWith({
            unitID: 'unit-2',
            type: UniverInstanceType.UNIVER_BASE,
            snapshot: { base: true },
        });

        commandCallback?.({
            id: 'm-sync',
            type: CommandType.MUTATION,
            params: { unitId: 'unit-2' },
        }, {});
        await flushPromises();
        expect(remoteInstanceImpl.syncMutation).toHaveBeenCalledTimes(1);

        commandCallback?.({
            id: 'm-sync',
            type: CommandType.COMMAND,
            params: { unitId: 'unit-2' },
        }, {});
        commandCallback?.({
            id: 'm-sync',
            type: CommandType.MUTATION,
            params: { unitId: 'other' },
        }, {});
        commandCallback?.({
            id: 'm-sync',
            type: CommandType.MUTATION,
            params: { unitId: 'unit-2' },
        }, { fromSync: true });
        commandCallback?.({
            id: 'm-ignore',
            type: CommandType.MUTATION,
            params: { unitId: 'unit-2' },
        }, {});
        commandCallback?.({
            id: 'm-sync',
            type: CommandType.MUTATION,
            params: {},
        }, {});
        await flushPromises();

        expect(remoteInstanceImpl.syncMutation).toHaveBeenCalledTimes(2);

        unit2Disposable.dispose();
        expect(remoteInstanceImpl.disposeInstance).toHaveBeenCalledWith({ unitID: 'unit-2' });
        commandCallback?.({
            id: 'm-sync',
            type: CommandType.MUTATION,
            params: { unitId: 'unit-2' },
        }, {});
        await flushPromises();
        expect(remoteInstanceImpl.syncMutation).toHaveBeenCalledTimes(2);

        const unit3Disposable = controller.syncUnitMutations('unit-3');
        commandCallback?.({
            id: 'm-sync',
            type: CommandType.MUTATION,
            params: { unitId: 'unit-3' },
        }, {});
        await flushPromises();
        expect(remoteInstanceImpl.createInstance).toHaveBeenCalledTimes(2);
        expect(remoteInstanceImpl.syncMutation).toHaveBeenCalledTimes(3);
        unit3Disposable.dispose();

        remoteInstanceImpl.createInstance.mockRejectedValueOnce(new ChannelClientDisposedError());
        added$.next({
            unit: {
                getUnitId: () => 'unit-4',
                getSnapshot: () => ({ snapshot: true }),
            },
        });
        await flushPromises();
        expect(logService.error).not.toHaveBeenCalled();

        const remoteError = new Error('create failed');
        remoteInstanceImpl.createInstance.mockRejectedValueOnce(remoteError);
        added$.next({
            unit: {
                getUnitId: () => 'unit-5',
                getSnapshot: () => ({ snapshot: true }),
            },
        });
        await flushPromises();
        expect(logService.error).toHaveBeenCalledWith(
            '[DataSyncPrimaryController]: Failed to create the remote workbook.',
            remoteError
        );

        controller.dispose();
    });

    it('DataSyncPrimaryController should serialize remote mutation sync calls', async () => {
        const added$ = new Subject<{ unit: { getUnitId(): string; getSnapshot(): unknown } }>();
        const disposed$ = new Subject<{ getUnitId(): string }>();
        let commandCallback: ((commandInfo: unknown, options?: unknown) => void) | undefined;
        const dependencies: Array<[unknown, IDependencyFactory]> = [];
        let remoteProxy: unknown;
        const resolvers: Array<(value: boolean) => void> = [];

        const remoteInstanceImpl = {
            createInstance: vi.fn(async () => true),
            disposeInstance: vi.fn(async () => true),
            syncMutation: vi.fn(() => new Promise<boolean>((resolve) => resolvers.push(resolve))),
            whenReady: vi.fn(async () => true as const),
        };

        const remoteChannel = buildRemoteChannel(remoteInstanceImpl);

        const rpcChannelService: IRPCChannelService = {
            requestChannel: vi.fn(() => remoteChannel),
            registerChannel: vi.fn(),
        };

        const injector = {
            add: vi.fn((dependency: [unknown, IDependencyFactory]) => {
                dependencies.push(dependency);
            }),
            get: vi.fn((token: unknown) => {
                if (token === IRemoteInstanceService) {
                    if (!remoteProxy) {
                        const record = dependencies.find(([depToken]) => depToken === IRemoteInstanceService);
                        remoteProxy = record?.[1].useFactory();
                    }
                    return remoteProxy;
                }
                return undefined;
            }),
        } as unknown as Injector;

        const commandService = {
            onCommandExecuted: vi.fn((callback: (commandInfo: unknown, options?: unknown) => void) => {
                commandCallback = callback;
                return { dispose: vi.fn() };
            }),
        } as unknown as ICommandService;

        const univerInstanceService = {
            getTypeOfUnitAdded$: vi.fn(() => added$.asObservable()),
            getTypeOfUnitDisposed$: vi.fn(() => disposed$.asObservable()),
            getUnit: vi.fn(() => null),
        } as unknown as IUniverInstanceService;

        const remoteSyncService = {
            syncMutation: vi.fn(async () => true),
        };
        const logService = {
            error: vi.fn(),
        } as unknown as ILogService;

        const controller = new DataSyncPrimaryController(
            injector,
            commandService,
            univerInstanceService,
            rpcChannelService,
            remoteSyncService as never,
            logService
        );

        controller.registerSyncingMutations({ id: 'm-source' } as never);
        controller.registerSyncingMutations({ id: 'm-calculate' } as never);
        controller.syncUnit('unit-1');

        commandCallback?.({
            id: 'm-source',
            type: CommandType.MUTATION,
            params: { unitId: 'unit-1' },
        }, {});
        commandCallback?.({
            id: 'm-calculate',
            type: CommandType.MUTATION,
            params: { unitId: 'unit-1' },
        }, {});

        await flushPromises();
        expect(remoteInstanceImpl.syncMutation).toHaveBeenCalledTimes(1);
        expect(remoteInstanceImpl.syncMutation).toHaveBeenNthCalledWith(1, {
            mutationInfo: expect.objectContaining({ id: 'm-source' }),
        }, {});

        resolvers[0](true);
        await flushPromises();

        expect(remoteInstanceImpl.syncMutation).toHaveBeenCalledTimes(2);
        expect(remoteInstanceImpl.syncMutation).toHaveBeenNthCalledWith(2, {
            mutationInfo: expect.objectContaining({ id: 'm-calculate' }),
        }, {});

        resolvers[1](true);
        await flushPromises();
        controller.dispose();
    });

    it('DataSyncReplicaController should sync only mutation not fromSync', async () => {
        let commandCallback: ((commandInfo: unknown, options?: unknown) => void) | undefined;
        const dependencies: Array<[unknown, IDependencyFactory]> = [];
        let remoteSyncProxy: unknown;

        const remoteSyncImpl = {
            syncMutation: vi.fn(async () => true),
        };

        const remoteChannel = buildRemoteChannel(remoteSyncImpl);

        const rpcChannelService: IRPCChannelService = {
            requestChannel: vi.fn(() => remoteChannel),
            registerChannel: vi.fn(),
        };

        const injector = {
            add: vi.fn((dependency: [unknown, IDependencyFactory]) => {
                dependencies.push(dependency);
            }),
            get: vi.fn((token: unknown) => {
                if (token === IRemoteSyncService) {
                    if (!remoteSyncProxy) {
                        const record = dependencies.find(([depToken]) => depToken === IRemoteSyncService);
                        remoteSyncProxy = record?.[1].useFactory();
                    }
                    return remoteSyncProxy;
                }
                return undefined;
            }),
        } as unknown as Injector;

        const remoteInstanceService = {
            createInstance: vi.fn(async () => true),
            disposeInstance: vi.fn(async () => true),
            syncMutation: vi.fn(async () => true),
            whenReady: vi.fn(async () => true),
        };

        const commandService = {
            onCommandExecuted: vi.fn((callback: (commandInfo: unknown, options?: unknown) => void) => {
                commandCallback = callback;
                return { dispose: vi.fn() };
            }),
        } as unknown as ICommandService;

        const controller = new DataSyncReplicaController(
            injector,
            remoteInstanceService as never,
            commandService,
            rpcChannelService
        );

        expect(rpcChannelService.registerChannel).toHaveBeenCalledWith(RemoteInstanceServiceName, expect.any(Object));
        expect(rpcChannelService.requestChannel).toHaveBeenCalledWith(RemoteSyncServiceName);

        commandCallback?.({
            id: 'm1',
            type: CommandType.MUTATION,
            params: { a: 1 },
        }, {});
        commandCallback?.({
            id: 'm2',
            type: CommandType.MUTATION,
            params: { a: 2 },
        }, { fromSync: true });
        commandCallback?.({
            id: 'c1',
            type: CommandType.COMMAND,
            params: { a: 3 },
        }, {});

        await Promise.resolve();
        expect(remoteSyncImpl.syncMutation).toHaveBeenCalledTimes(1);
        expect(remoteSyncImpl.syncMutation).toHaveBeenCalledWith({
            mutationInfo: {
                id: 'm1',
                type: CommandType.MUTATION,
                params: { a: 1 },
            },
        }, {});

        controller.dispose();
    });

    it('DataSyncPrimaryController uses chunked sync for large sheets, respects chunkedSnapshot=false, and bypasses non-sheet units', async () => {
        const added$ = new Subject<{ unit: { getUnitId(): string; getSnapshot(): unknown } }>();
        const disposed$ = new Subject<{ getUnitId(): string }>();
        let beforeCallback: ((commandInfo: unknown, options?: unknown) => void) | undefined;
        let executedCallback: ((commandInfo: unknown, options?: unknown) => void) | undefined;
        const dependencies: Array<[unknown, IDependencyFactory]> = [];
        let remoteProxy: unknown;

        const remoteInstanceImpl = {
            createInstance: vi.fn(async () => true),
            beginCreateInstance: vi.fn(async () => true),
            putInstanceChunk: vi.fn(async () => true),
            commitCreateInstance: vi.fn(async () => true),
            abortCreateInstance: vi.fn(async () => true),
            disposeInstance: vi.fn(async () => true),
            syncMutation: vi.fn(async () => true),
            whenReady: vi.fn(async () => true as const),
        };
        const remoteChannel = buildRemoteChannel(remoteInstanceImpl);
        const rpcChannelService: IRPCChannelService = {
            requestChannel: vi.fn(() => remoteChannel),
            registerChannel: vi.fn(),
        };
        const injector = {
            add: vi.fn((dependency: [unknown, IDependencyFactory]) => {
                dependencies.push(dependency);
            }),
            get: vi.fn((token: unknown) => {
                if (token === IRemoteInstanceService) {
                    if (!remoteProxy) {
                        const record = dependencies.find(([depToken]) => depToken === IRemoteInstanceService);
                        remoteProxy = record?.[1].useFactory();
                    }
                    return remoteProxy;
                }
                return undefined;
            }),
        } as unknown as Injector;
        const commandService = {
            beforeCommandExecuted: vi.fn((callback: (commandInfo: unknown, options?: unknown) => void) => {
                beforeCallback = callback;
                return { dispose: vi.fn() };
            }),
            onCommandExecuted: vi.fn((callback: (commandInfo: unknown, options?: unknown) => void) => {
                executedCallback = callback;
                return { dispose: vi.fn() };
            }),
        } as unknown as ICommandService;
        const univerInstanceService = {
            getTypeOfUnitAdded$: vi.fn(() => added$.asObservable()),
            getTypeOfUnitDisposed$: vi.fn(() => disposed$.asObservable()),
            getUnit: vi.fn((unitId: string) => {
                if (unitId === 'doc-1') {
                    return {
                        type: UniverInstanceType.UNIVER_DOC,
                        getUnitId: () => 'doc-1',
                        getSnapshot: () => ({ id: 'doc-1', body: { dataStream: 'hello\r\n' } }),
                    };
                }
                return null;
            }),
        } as unknown as IUniverInstanceService;
        const configService = {
            getConfig: vi.fn(() => ({ chunkedSnapshot: true })),
        } as unknown as IConfigService;
        const logService = { error: vi.fn() } as unknown as ILogService;

        const controller = new DataSyncPrimaryController(
            injector,
            commandService,
            univerInstanceService,
            rpcChannelService,
            { syncMutation: vi.fn(async () => true) } as never,
            logService,
            configService
        );
        controller.registerSyncingMutations({ id: 'sheet.mutation.set-range-values' } as never);
        controller.registerNonSnapshotMutations({ id: 'custom.signal.mutation' } as never);

        // Non-sheet unit (UNIVER_DOC) bypasses chunked path completely
        const docDisposable = controller.syncUnit('doc-1');
        await flushPromises();
        expect(remoteInstanceImpl.createInstance).toHaveBeenCalledTimes(1);
        expect(remoteInstanceImpl.beginCreateInstance).not.toHaveBeenCalled();
        docDisposable.dispose();

        // Large sheet (>= 16,384 cells) uses chunked path; live mutation during transfer triggers synchronous fallback
        const largeCellData: Record<number, Record<number, { v: number }>> = {};
        for (let r = 0; r < 4100; r++) {
            largeCellData[r] = { 0: { v: r }, 1: { v: r }, 2: { v: r }, 3: { v: r } };
        }
        let resolveBegin!: (value: boolean) => void;
        remoteInstanceImpl.beginCreateInstance.mockImplementationOnce(() => new Promise<boolean>((resolve) => {
            resolveBegin = resolve;
        }));
        added$.next({
            unit: {
                getUnitId: () => 'sheet-large',
                getSnapshot: () => ({
                    id: 'sheet-large',
                    sheetOrder: ['s1'],
                    sheets: { s1: { id: 's1', cellData: largeCellData } },
                }),
            },
        });
        beforeCallback?.({
            id: 'custom.signal.mutation',
            type: CommandType.MUTATION,
            params: { unitId: 'sheet-large' },
        }, {});
        expect(remoteInstanceImpl.createInstance).toHaveBeenCalledTimes(1);

        beforeCallback?.({
            id: 'sheet.mutation.set-range-values',
            type: CommandType.MUTATION,
            params: { unitId: 'sheet-large' },
        }, {});
        executedCallback?.({
            id: 'sheet.mutation.set-range-values',
            type: CommandType.MUTATION,
            params: { unitId: 'sheet-large' },
        }, {});
        resolveBegin(true);
        await flushPromises(12);
        expect(remoteInstanceImpl.createInstance).toHaveBeenCalledTimes(2);
        expect(remoteInstanceImpl.syncMutation).toHaveBeenCalledTimes(1);
        controller.dispose();

        // chunkedSnapshot: false disables chunking completely
        const disabledConfig = { getConfig: vi.fn(() => ({ chunkedSnapshot: false })) } as unknown as IConfigService;
        const disabledController = new DataSyncPrimaryController(
            injector,
            commandService,
            univerInstanceService,
            rpcChannelService,
            { syncMutation: vi.fn(async () => true) } as never,
            logService,
            disabledConfig
        );
        added$.next({
            unit: {
                getUnitId: () => 'sheet-disabled',
                getSnapshot: () => ({
                    id: 'sheet-disabled',
                    sheetOrder: ['s1'],
                    sheets: { s1: { id: 's1', cellData: { 0: { 0: { v: 1 } } } } },
                }),
            },
        });
        await flushPromises();
        expect(remoteInstanceImpl.createInstance).toHaveBeenCalledTimes(3);
        disabledController.dispose();
    });
});

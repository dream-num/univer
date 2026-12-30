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

import type { ICommandService, ILogService, IMutation, IWorkbookData, Workbook } from '@univerjs/core';
import {
    CommandType,
    ICommandService as ICommandServiceToken,
    Inject,
    Injector,
    IUniverInstanceService,
    LocaleType,
    LogLevel,
    Plugin,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { IChannel, IMessageProtocol } from '../../../services/rpc/rpc.service';
import { ChannelClientDisposedError } from '../../../error/diagnostics';
import {
    IRemoteInstanceService,
    IRemoteSyncService,
    RemoteInstanceServiceName,
    RemoteSyncPrimaryService,
    RemoteSyncServiceName,
    WebWorkerRemoteInstanceService,
} from '../../../services/remote-instance/remote-instance.service';
import { ChannelService, IRPCChannelService } from '../../../services/rpc/channel.service';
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

async function waitForCondition(predicate: () => boolean, timeoutMs = 5000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!predicate()) {
        if (Date.now() > deadline) {
            throw new Error('Timed out waiting for condition');
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
}

function makeLargeWorkbookSnapshot(unitId: string, sheetId: string, rows = 4096, cols = 4): IWorkbookData {
    const cellData: Record<number, Record<number, { v: number }>> = {};
    for (let r = 0; r < rows; r++) {
        const row: Record<number, { v: number }> = {};
        for (let c = 0; c < cols; c++) {
            row[c] = { v: r * cols + c };
        }
        cellData[r] = row;
    }
    return {
        id: unitId,
        name: unitId,
        appVersion: '1.0.0',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: [sheetId],
        sheets: {
            [sheetId]: {
                id: sheetId,
                name: sheetId,
                cellData,
            },
        },
    };
}

function makeSmallWorkbookSnapshot(unitId: string, sheetId: string, value: string): IWorkbookData {
    return {
        id: unitId,
        name: unitId,
        appVersion: '1.0.0',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: [sheetId],
        sheets: {
            [sheetId]: {
                id: sheetId,
                name: sheetId,
                cellData: {
                    0: { 0: { v: value } },
                },
            },
        },
    };
}

function createPairedUniverTestBed(options?: {
    interceptMainToWorker?: (message: unknown, deliver: () => void) => void;
}) {
    const mainToWorker$ = new Subject<unknown>();
    const workerToMain$ = new Subject<unknown>();

    const mainProtocol: IMessageProtocol = {
        send(message: unknown) {
            const cloned = structuredClone(message);
            const deliver = () => {
                queueMicrotask(() => mainToWorker$.next(cloned));
            };
            if (options?.interceptMainToWorker) {
                options.interceptMainToWorker(cloned, deliver);
            } else {
                deliver();
            }
        },
        onMessage: workerToMain$.asObservable(),
    };

    const workerProtocol: IMessageProtocol = {
        send(message: unknown) {
            const cloned = structuredClone(message);
            queueMicrotask(() => workerToMain$.next(cloned));
        },
        onMessage: mainToWorker$.asObservable(),
    };

    class TestMainRPCPlugin extends Plugin {
        static override pluginName = 'test-main-rpc-plugin';

        constructor(_config: undefined, @Inject(Injector) override readonly _injector: Injector) {
            super();
        }

        override onStarting(): void {
            // eslint-disable-next-line react/no-unnecessary-use-prefix
            this._injector.add([IRPCChannelService, { useFactory: () => new ChannelService(mainProtocol) }]);
            this._injector.add([IRemoteSyncService, { useClass: RemoteSyncPrimaryService }]);
            this._injector.add([DataSyncPrimaryController]);
            this._injector.get(DataSyncPrimaryController);
        }
    }

    class TestWorkerRPCPlugin extends Plugin {
        static override pluginName = 'test-worker-rpc-plugin';

        constructor(_config: undefined, @Inject(Injector) override readonly _injector: Injector) {
            super();
        }

        override onStarting(): void {
            // eslint-disable-next-line react/no-unnecessary-use-prefix
            this._injector.add([IRPCChannelService, { useFactory: () => new ChannelService(workerProtocol) }]);
            this._injector.add([IRemoteInstanceService, { useClass: WebWorkerRemoteInstanceService }]);
            this._injector.add([DataSyncReplicaController]);
            this._injector.get(DataSyncReplicaController);
        }
    }

    const workerUniver = new Univer({ locale: LocaleType.EN_US, logLevel: LogLevel.SILENT });
    workerUniver.registerPlugin(TestWorkerRPCPlugin);

    const mainUniver = new Univer({ locale: LocaleType.EN_US, logLevel: LogLevel.SILENT });
    mainUniver.registerPlugin(TestMainRPCPlugin);

    return {
        mainUniver,
        workerUniver,
        mainInstanceService: mainUniver.__getInjector().get(IUniverInstanceService),
        workerInstanceService: workerUniver.__getInjector().get(IUniverInstanceService),
        mainCommandService: mainUniver.__getInjector().get(ICommandServiceToken),
        workerCommandService: workerUniver.__getInjector().get(ICommandServiceToken),
        primaryController: mainUniver.__getInjector().get(DataSyncPrimaryController),
        dispose: () => {
            mainUniver.dispose();
            workerUniver.dispose();
        },
    };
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
            diagnostics: { onRecovery: vi.fn() },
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
        expect(logService.diagnostics?.onRecovery).not.toHaveBeenCalled();

        const remoteError = new Error('create failed');
        remoteInstanceImpl.createInstance.mockRejectedValueOnce(remoteError);
        added$.next({
            unit: {
                getUnitId: () => 'unit-5',
                getSnapshot: () => ({ snapshot: true }),
            },
        });
        await flushPromises();
        expect(logService.diagnostics?.onRecovery).toHaveBeenCalledWith(
            { operation: 'DataSync.createWorkbook', outcome: 'failed' }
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
            diagnostics: { onRecovery: vi.fn() },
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

    it('DataSyncPrimaryController uses chunked sync for large sheets and bypasses non-sheet units', async () => {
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
        const logService = { diagnostics: { onRecovery: vi.fn() } } as unknown as ILogService;

        const controller = new DataSyncPrimaryController(
            injector,
            commandService,
            univerInstanceService,
            rpcChannelService,
            { syncMutation: vi.fn(async () => true) } as never,
            logService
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
    });

    it('preserves main-thread current workbook order when a large chunked workbook commits after a newer small workbook', async () => {
        const bed = createPairedUniverTestBed();
        try {
            bed.mainUniver.createUnit<IWorkbookData, Workbook>(
                UniverInstanceType.UNIVER_SHEET,
                makeLargeWorkbookSnapshot('book-a', 'sheet-a')
            );
            bed.mainUniver.createUnit<IWorkbookData, Workbook>(
                UniverInstanceType.UNIVER_SHEET,
                makeSmallWorkbookSnapshot('book-b', 'sheet-b', 'hello-b')
            );

            await waitForCondition(() => Boolean(
                bed.workerInstanceService.getUnit('book-a', UniverInstanceType.UNIVER_SHEET) &&
                bed.workerInstanceService.getUnit('book-b', UniverInstanceType.UNIVER_SHEET)
            ));

            const mainCurrent = bed.mainInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET);
            const workerCurrent = bed.workerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET);
            expect(mainCurrent?.getUnitId()).toBe('book-b');
            expect(workerCurrent?.getUnitId()).toBe('book-b');
            expect(workerCurrent?.getActiveSheet().getSheetId()).toBe('sheet-b');

            // Disposing newer workbook D before large workbook C commits must leave current null on both sides
            bed.mainUniver.createUnit<IWorkbookData, Workbook>(
                UniverInstanceType.UNIVER_SHEET,
                makeLargeWorkbookSnapshot('book-c', 'sheet-c')
            );
            bed.mainUniver.createUnit<IWorkbookData, Workbook>(
                UniverInstanceType.UNIVER_SHEET,
                makeSmallWorkbookSnapshot('book-d', 'sheet-d', 'hello-d')
            );
            bed.mainInstanceService.disposeUnit('book-d');

            await waitForCondition(() => Boolean(
                bed.workerInstanceService.getUnit('book-c', UniverInstanceType.UNIVER_SHEET) &&
                !bed.workerInstanceService.getUnit('book-d', UniverInstanceType.UNIVER_SHEET)
            ));

            expect(bed.mainInstanceService.getCurrentUnitOfType(UniverInstanceType.UNIVER_SHEET)).toBeNull();
            expect(bed.workerInstanceService.getCurrentUnitOfType(UniverInstanceType.UNIVER_SHEET)).toBeNull();
        } finally {
            bed.dispose();
        }
    });

    it('drops queued mutations from a disposed workbook generation when the same unitId is reopened', async () => {
        const heldCommits: Array<() => void> = [];
        const bed = createPairedUniverTestBed({
            interceptMainToWorker(message, deliver) {
                const req = message as { method?: string };
                if (req?.method === 'commitCreateInstance') {
                    heldCommits.push(deliver);
                    return;
                }
                deliver();
            },
        });

        interface ITestSetCellParams {
            unitId: string;
            subUnitId: string;
            value: string;
        }
        const TestSetCellMutation: IMutation<ITestSetCellParams> = {
            id: 'test.mutation.set-cell',
            type: CommandType.MUTATION,
            handler(accessor, params) {
                const instanceService = accessor.get(IUniverInstanceService);
                const workbook = instanceService.getUnit<Workbook>(params.unitId, UniverInstanceType.UNIVER_SHEET);
                const sheet = workbook?.getSheetBySheetId(params.subUnitId);
                if (!sheet) {
                    return false;
                }
                sheet.getCellMatrix().setValue(0, 0, { v: params.value });
                return true;
            },
        };
        const TestCalcStartMutation: IMutation<Record<string, unknown>> = {
            id: 'test.mutation.calc-start',
            type: CommandType.MUTATION,
            handler: () => true,
        };

        try {
            bed.mainCommandService.registerCommand(TestSetCellMutation);
            bed.mainCommandService.registerCommand(TestCalcStartMutation);
            bed.workerCommandService.registerCommand(TestSetCellMutation);
            bed.workerCommandService.registerCommand(TestCalcStartMutation);

            bed.primaryController.registerSyncingMutations(TestSetCellMutation);
            bed.primaryController.registerSyncingMutations(TestCalcStartMutation);
            bed.primaryController.registerNonSnapshotMutations(TestCalcStartMutation);

            // Start large workbook A (held at commit) and small workbook B (v1)
            bed.mainUniver.createUnit<IWorkbookData, Workbook>(
                UniverInstanceType.UNIVER_SHEET,
                makeLargeWorkbookSnapshot('book-a', 'sheet-a')
            );
            bed.mainUniver.createUnit<IWorkbookData, Workbook>(
                UniverInstanceType.UNIVER_SHEET,
                makeSmallWorkbookSnapshot('book-b', 'sheet-b', 'v1-init')
            );

            await waitForCondition(() =>
                heldCommits.length === 1 &&
                Boolean(bed.workerInstanceService.getUnit('book-b', UniverInstanceType.UNIVER_SHEET))
            );

            // Queue global calc mutation (waits on A) followed by an edit to B (v1)
            bed.mainCommandService.syncExecuteCommand(TestCalcStartMutation.id, {});
            bed.mainCommandService.syncExecuteCommand(TestSetCellMutation.id, {
                unitId: 'book-b',
                subUnitId: 'sheet-b',
                value: 'v1-stale-edit',
            });

            // Close B (v1) and immediately reopen B (v2) with the same unitId
            bed.mainInstanceService.disposeUnit('book-b');
            bed.mainUniver.createUnit<IWorkbookData, Workbook>(
                UniverInstanceType.UNIVER_SHEET,
                makeSmallWorkbookSnapshot('book-b', 'sheet-b', 'v2-fresh')
            );

            await waitForCondition(() => {
                const workerB = bed.workerInstanceService.getUnit<Workbook>('book-b', UniverInstanceType.UNIVER_SHEET);
                return workerB?.getSheetBySheetId('sheet-b')?.getCellMatrix().getValue(0, 0)?.v === 'v2-fresh';
            });

            // Release A so the global queue drains; stale v1 edit must NOT overwrite v2
            heldCommits.shift()!();
            await waitForCondition(() => Boolean(bed.workerInstanceService.getUnit('book-a', UniverInstanceType.UNIVER_SHEET)));
            await bed.primaryController.waitForPendingMutations();

            const workerBAfterDrain = bed.workerInstanceService.getUnit<Workbook>('book-b', UniverInstanceType.UNIVER_SHEET)!;
            expect(workerBAfterDrain.getSheetBySheetId('sheet-b')!.getCellMatrix().getValue(0, 0)?.v).toBe('v2-fresh');

            // Subsequent edits to B (v2) still sync normally
            bed.mainCommandService.syncExecuteCommand(TestSetCellMutation.id, {
                unitId: 'book-b',
                subUnitId: 'sheet-b',
                value: 'v2-live-edit',
            });
            await bed.primaryController.waitForPendingMutations();
            expect(workerBAfterDrain.getSheetBySheetId('sheet-b')!.getCellMatrix().getValue(0, 0)?.v).toBe('v2-live-edit');
        } finally {
            bed.dispose();
        }
    });
});

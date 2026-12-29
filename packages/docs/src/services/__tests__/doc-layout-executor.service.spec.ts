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

import type { DocumentDataModel, IDocumentData } from '@univerjs/core';
import {
    CustomRangeType,
    DocumentFlavor,
    ICommandService,
    IUniverInstanceService,
    JSONX,
    LifecycleService,
    LifecycleStages,
    LocaleService,
    LocaleType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    TextX,
    TextXActionType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    IRenderManagerService,
    registerDocumentReferenceLayoutResolver,
    RenderManagerService,
    setDocsCustomBlockRenderViewportProvider,
    setDocumentReviewFilter,
    setDocumentReviewView,
} from '@univerjs/engine-render';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
    IDocLayoutExecutor,
    IDocLayoutMountIdentity,
    IDocLayoutStartResult,
} from '../../common/doc-layout-executor';
import { RichTextEditingMutation } from '../../commands/mutations/core-editing.mutation';
import {
    DocLayoutExecutorState,
    DocLayoutExecutorType,
    DocLayoutSessionStatus,
} from '../../common/doc-layout-executor';
import { UniverDocsPlugin } from '../../plugin';
import { DocLayoutExecutorService } from '../doc-layout-executor.service';

function createDocumentData(id: string, documentFlavor: DocumentFlavor): IDocumentData {
    return {
        id,
        body: {
            dataStream: 'Hello\r\n',
            paragraphs: [{ paragraphId: 'paragraph-1', startIndex: 5 }],
        },
        documentStyle: {
            documentFlavor,
            pageSize: { width: 594, height: 840 },
        },
    };
}

function createMountIdentity(mountId = 'mount-1', viewportEpoch = 1): IDocLayoutMountIdentity {
    return { unitId: 'traditional-doc', mountId, mountEpoch: 1, viewportEpoch };
}

function createStartResult(
    modelRevision: number,
    metricsRevision = 1,
    identity = createMountIdentity()
): IDocLayoutStartResult {
    return {
        status: DocLayoutSessionStatus.ACCEPTED,
        step: {
            ...identity,
            progress: {
                generation: 1,
                publicationRevision: 1,
                didPublish: true,
                didPublishAnchor: true,
                publishedPageCount: 1,
                reason: 'initial',
                mode: 'paginated',
                complete: false,
                cancelled: false,
                anchorReady: true,
                laidOutThrough: 5,
                stableLaidOutThrough: 4,
                pageCount: 1,
                processedBlockCount: 1,
                totalBlockCount: 1,
                estimatedPageCount: 1,
                estimatedHeight: 840,
                elapsedTime: 1,
                maxBlockDuration: 1,
                interactionWindowComplete: false,
            },
            publication: null,
            modelRevision,
            metricsRevision,
        },
    };
}

function getRequestIdentity(request: IDocLayoutMountIdentity): IDocLayoutMountIdentity {
    return {
        unitId: request.unitId,
        mountId: request.mountId,
        mountEpoch: request.mountEpoch,
        viewportEpoch: request.viewportEpoch,
    };
}

function createExecutor(): IDocLayoutExecutor {
    return {
        type: DocLayoutExecutorType.WORKER,
        initialize: vi.fn(async () => {}),
        recover: vi.fn(async () => {}),
        createSession: vi.fn(async () => {}),
        startLayout: vi.fn(async (request) =>
            createStartResult(request.modelRevision, request.metricsRevision, getRequestIdentity(request))),
        stepLayout: vi.fn(async () => {
            throw new Error('not used');
        }),
        publishBacklog: vi.fn(async () => {
            throw new Error('not used');
        }),
        getLayoutPage: vi.fn(async () => {
            throw new Error('not used');
        }),
        cancelLayout: vi.fn(async () => {}),
        getPerformanceMetrics: vi.fn(async () => ({
            mutationTransferMs: [],
            patchTransferMs: [],
            snapshotTransferMs: [],
        })),
        resetPerformanceMetrics: vi.fn(async () => {}),
        disposeLayoutMount: vi.fn(async () => {}),
        disposeSession: vi.fn(async () => {}),
    };
}

describe('DocLayoutExecutorService', () => {
    let univer: Univer;

    beforeEach(() => {
        univer = new Univer();
        const injector = univer.__getInjector();
        injector.get(LifecycleService).stage = LifecycleStages.Starting;
        univer.registerPlugin(UniverDocsPlugin);
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
    });

    afterEach(() => {
        univer.dispose();
        vi.restoreAllMocks();
    });

    it('keeps the pending review start when locale changes before the initial snapshot transfer', async () => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        const registration = service.register(executor);
        const snapshot = createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL);
        snapshot.body!.revisions = { r: { kind: 'insert', author: { name: 'Ada' }, spans: [{ start: 0, end: 1 }] } };
        const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, snapshot);
        setDocumentReviewView(model, 'original');
        setDocumentReviewFilter(model, { kind: 'insert' });
        const locale = injector.get(LocaleService);
        const chinese = { review: { original: '原始版本' } };
        locale.load({ [LocaleType.EN_US]: { review: { original: 'Original' } }, [LocaleType.ZH_CN]: chinese });
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        const start = service.startLayout(createMountIdentity(), { reason: 'initial' }, 32);
        locale.setLocale(LocaleType.ZH_CN);
        locale.setDirection('ltr');
        expect((await start)?.status).toBe(DocLayoutSessionStatus.ACCEPTED);
        expect(executor.createSession).toHaveBeenCalledOnce();
        expect(executor.createSession).toHaveBeenCalledWith(expect.objectContaining({
            locale: LocaleType.ZH_CN,
            localeData: expect.objectContaining(chinese),
            direction: 'ltr',
        }));
        expect(executor.startLayout).toHaveBeenCalledWith(expect.objectContaining({
            review: expect.objectContaining({ view: 'original', filter: { kind: 'insert' } }),
        }));
        registration.dispose();
    });

    it('owns Worker sessions only for paginated and modern documents', async () => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        const registration = service.register(executor);
        await vi.waitFor(() => expect(service.getExecutorStatus()).toEqual({
            state: DocLayoutExecutorState.ACTIVE,
            executor: DocLayoutExecutorType.WORKER,
            diagnostic: null,
            recoveryUnitId: null,
        }));

        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('modern-doc', DocumentFlavor.MODERN)
        );
        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('editor-doc', DocumentFlavor.UNSPECIFIED)
        );
        await vi.waitFor(() => expect(executor.createSession).toHaveBeenCalledTimes(2));
        expect(executor.createSession).toHaveBeenCalledWith(expect.objectContaining({
            unitId: 'traditional-doc',
            sessionEpoch: expect.any(Number),
            modelRevision: 0,
        }));
        expect(executor.createSession).toHaveBeenCalledWith(expect.objectContaining({
            unitId: 'modern-doc',
            modelRevision: 0,
        }));

        const result = await service.startLayout(createMountIdentity(), { reason: 'initial' }, 32);
        expect(result).toEqual(expect.objectContaining({
            status: DocLayoutSessionStatus.ACCEPTED,
            step: expect.objectContaining({ modelRevision: 0 }),
        }));
        expect(executor.startLayout).toHaveBeenCalledWith({
            unitId: 'traditional-doc',
            supportsAppliedLayoutVersion: true,
            mountId: 'mount-1',
            mountEpoch: 1,
            viewportEpoch: 1,
            metricsRevision: 1,
            baseRevision: 0,
            modelRevision: 0,
            mutations: [],
            customBlockViewports: {},
            customRangePresentations: [],
            reason: 'initial',
            budgetMs: 32,
        });
        await service.startLayout(
            { ...createMountIdentity(), unitId: 'modern-doc' },
            { reason: 'edit', acknowledgedLayoutVersion: 'previous-complete-layout' },
            32
        );
        expect(executor.startLayout).toHaveBeenLastCalledWith(expect.objectContaining({
            unitId: 'modern-doc',
            supportsAppliedLayoutVersion: true,
            acknowledgedLayoutVersion: 'previous-complete-layout',
        }));
        expect(await service.startLayout(
            { ...createMountIdentity(), unitId: 'editor-doc' },
            { reason: 'initial' },
            32
        )).toBeNull();

        injector.get(IUniverInstanceService).disposeUnit('traditional-doc');
        expect(executor.disposeSession).toHaveBeenCalledWith({
            unitId: 'traditional-doc',
            sessionEpoch: expect.any(Number),
        });
        registration.dispose();
    });

    it('refreshes the Worker snapshot when projected reference resources change', async () => {
        const service = univer.__getInjector().get(DocLayoutExecutorService);
        const executor = { ...createExecutor(), referenceLayoutId: 'references' };
        service.register(executor);
        const model = univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        await vi.waitFor(() => expect(executor.createSession).toHaveBeenCalledOnce());
        let resources = [{ name: 'captions', data: 'first' }];
        const resolver = registerDocumentReferenceLayoutResolver(model, {
            workerId: 'references',
            hasReferences: () => true,
            getWorkerResources: () => resources,
            project: () => undefined,
        });
        await service.startLayout(createMountIdentity(), { reason: 'initial' }, 32);
        expect(vi.mocked(executor.createSession).mock.lastCall?.[0].snapshot.resources).toEqual(resources);
        await service.startLayout(createMountIdentity(), { reason: 'edit' }, 32);
        expect(executor.createSession).toHaveBeenCalledTimes(2);
        resources = [{ name: 'captions', data: 'revised' }];
        await service.startLayout(createMountIdentity(), { reason: 'edit' }, 32);
        expect(executor.createSession).toHaveBeenCalledTimes(3);
        expect(vi.mocked(executor.createSession).mock.lastCall?.[0].snapshot.resources).toEqual(resources);
        resolver.dispose();
    });

    it.each(['create', 'start'] as const)('ignores a rejected %s request after its document session is disposed', async (operation) => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        let rejectRequest!: (error: Error) => void;
        const pending = new Promise<never>((_resolve, reject) => {
            rejectRequest = reject;
        });
        if (operation === 'create') {
            vi.mocked(executor.createSession).mockReturnValue(pending);
        } else {
            vi.mocked(executor.startLayout).mockReturnValue(pending);
        }
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        service.register(executor);
        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        await vi.waitFor(() => expect(executor.createSession).toHaveBeenCalledOnce());
        const started = service.startLayout(createMountIdentity(), { reason: 'initial' }, 32);
        const settled = started.catch(() => null);
        if (operation === 'start') {
            await vi.waitFor(() => expect(executor.startLayout).toHaveBeenCalledOnce());
        }
        injector.get(IUniverInstanceService).disposeUnit('traditional-doc');
        rejectRequest(new Error('Worker transport closed'));
        await settled;
        expect(error).not.toHaveBeenCalled();
    });

    it.each(['unregister', 'dispose', 'active'] as const)('handles rejected session cleanup while the executor is %s', async (state) => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        let rejectCleanup!: (error: Error) => void;
        vi.mocked(executor.disposeSession).mockReturnValue(new Promise<void>((_resolve, reject) => {
            rejectCleanup = reject;
        }));
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const registration = service.register(executor);
        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        await vi.waitFor(() => expect(executor.createSession).toHaveBeenCalledOnce());
        if (state === 'dispose') {
            service.dispose();
        } else {
            injector.get(IUniverInstanceService).disposeUnit('traditional-doc');
            if (state === 'unregister') {
                registration.dispose();
            }
        }
        expect(executor.disposeSession).toHaveBeenCalledOnce();
        const failure = new Error('Worker transport closed');
        rejectCleanup(failure);
        await Promise.resolve();
        if (state === 'active') {
            expect(error).toHaveBeenCalledWith(expect.stringContaining('failed to dispose a Worker session'), failure);
        } else {
            expect(error).not.toHaveBeenCalled();
        }
    });

    it('does not recreate a disposed document after a late Worker result requests a new snapshot', async () => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        let finishStart!: (result: IDocLayoutStartResult) => void;
        vi.mocked(executor.startLayout).mockReturnValue(new Promise((resolve) => {
            finishStart = resolve;
        }));
        service.register(executor);
        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        const started = service.startLayout(createMountIdentity(), { reason: 'initial' }, 32);
        await vi.waitFor(() => expect(executor.startLayout).toHaveBeenCalledOnce());
        injector.get(IUniverInstanceService).disposeUnit('traditional-doc');
        finishStart({ status: DocLayoutSessionStatus.NOT_FOUND });
        await expect(started).resolves.toBeNull();
        expect(executor.createSession).toHaveBeenCalledOnce();
        expect(executor.startLayout).toHaveBeenCalledOnce();
    });

    it('keeps a replacement executor active when the previous recovery rejects', async () => {
        const service = univer.__getInjector().get(DocLayoutExecutorService);
        const executor = createExecutor();
        let rejectRecovery!: (error: Error) => void;
        vi.mocked(executor.recover).mockReturnValue(new Promise<void>((_resolve, reject) => {
            rejectRecovery = reject;
        }));
        const registration = service.register(executor);
        const recovery = service.recoverExecutor('traditional-doc', 'Worker failed');
        const settled = recovery.catch((error: unknown) => error);
        registration.dispose();
        const replacement = createExecutor();
        service.register(replacement);
        await vi.waitFor(() => expect(service.getExecutorStatus().state).toBe(DocLayoutExecutorState.ACTIVE));
        const failure = new Error('Old Worker closed');
        rejectRecovery(failure);
        expect(await settled).toBe(failure);
        expect(service.getExecutor()).toBe(replacement);
        expect(service.getExecutorStatus().state).toBe(DocLayoutExecutorState.ACTIVE);
    });

    it('cancels a deferred snapshot transfer when the document is disposed in the same task', async () => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        service.register(executor);

        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        injector.get(IUniverInstanceService).disposeUnit('traditional-doc');
        await new Promise<void>((resolve) => setTimeout(resolve, 20));

        expect(executor.createSession).not.toHaveBeenCalled();
        expect(executor.disposeSession).toHaveBeenCalledWith({
            unitId: 'traditional-doc',
            sessionEpoch: expect.any(Number),
        });
    });

    it('folds mutations committed before a deferred snapshot transfer into one consistent Worker baseline', async () => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        service.register(executor);
        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );

        const textX = new TextX();
        textX.push({ t: TextXActionType.RETAIN, len: 5 });
        textX.push({
            t: TextXActionType.INSERT,
            len: 1,
            body: { dataStream: 'A' },
        });
        injector.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: 'traditional-doc',
            actions: JSONX.getInstance().editOp(textX.serialize(), ['body']),
            textRanges: [],
        });

        await service.startLayout(createMountIdentity(), { reason: 'edit', anchor: 6 }, 32);

        expect(executor.createSession).toHaveBeenCalledTimes(1);
        expect(executor.createSession).toHaveBeenCalledWith(expect.objectContaining({
            modelRevision: 1,
            snapshot: expect.objectContaining({
                body: expect.objectContaining({ dataStream: 'HelloA\r\n' }),
            }),
        }));
        expect(executor.startLayout).toHaveBeenCalledWith(expect.objectContaining({
            baseRevision: 1,
            modelRevision: 1,
            mutations: [],
        }));
    });

    it('rebases the deferred Worker snapshot after executor initialization completes', async () => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        let resolveInitialization: () => void = () => {};
        vi.mocked(executor.initialize).mockImplementation(() => new Promise<void>((resolve) => {
            resolveInitialization = resolve;
        }));
        service.register(executor);
        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        await new Promise<void>((resolve) => setTimeout(resolve, 20));
        expect(executor.createSession).not.toHaveBeenCalled();

        const textX = new TextX();
        textX.push({ t: TextXActionType.RETAIN, len: 5 });
        textX.push({
            t: TextXActionType.INSERT,
            len: 1,
            body: { dataStream: 'A' },
        });
        injector.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: 'traditional-doc',
            actions: JSONX.getInstance().editOp(textX.serialize(), ['body']),
            textRanges: [],
        });
        resolveInitialization();

        await service.startLayout(createMountIdentity(), { reason: 'edit', anchor: 6 }, 32);

        expect(executor.createSession).toHaveBeenCalledWith(expect.objectContaining({
            modelRevision: 1,
            snapshot: expect.objectContaining({
                body: expect.objectContaining({ dataStream: 'HelloA\r\n' }),
            }),
        }));
        expect(executor.startLayout).toHaveBeenCalledWith(expect.objectContaining({
            baseRevision: 1,
            modelRevision: 1,
            mutations: [],
        }));
    });

    it('reports capability initialization failures and unregisters the executor', async () => {
        const service = univer.__getInjector().get(DocLayoutExecutorService);
        const executor = createExecutor();
        vi.mocked(executor.initialize).mockRejectedValue(new Error('font metrics mismatch'));

        service.register(executor);

        await vi.waitFor(() => expect(service.getExecutor()).toBeNull());
        expect(service.getExecutorStatus()).toEqual({
            state: DocLayoutExecutorState.FAILED,
            executor: DocLayoutExecutorType.WORKER,
            diagnostic: 'font metrics mismatch',
            recoveryUnitId: null,
        });
    });

    it('collects bounded transfer and hydration diagnostics without changing executor results', async () => {
        const service = univer.__getInjector().get(DocLayoutExecutorService);
        const executor = createExecutor();
        vi.mocked(executor.getPerformanceMetrics).mockResolvedValue({
            mutationTransferMs: [2],
            patchTransferMs: [3, 4],
            snapshotTransferMs: [5],
        });
        service.register(executor);
        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        expect(executor.createSession).not.toHaveBeenCalled();
        await vi.waitFor(() => expect(executor.createSession).toHaveBeenCalledTimes(1));

        service.recordHydrationDuration('traditional-doc', 6);
        const metrics = await service.getPerformanceMetrics('traditional-doc');

        expect(metrics).toMatchObject({
            hydrationMs: [6],
            mutationTransferMs: [2],
            patchTransferMs: [3, 4],
            snapshotTransferMs: [5],
        });
        await service.resetPerformanceMetrics('traditional-doc');
        expect(executor.resetPerformanceMetrics).toHaveBeenCalledWith('traditional-doc');
        expect((await service.getPerformanceMetrics('traditional-doc')).hydrationMs).toEqual([]);
    });

    it('keeps the affected document in recovery until a canonical layout completes', async () => {
        const service = univer.__getInjector().get(DocLayoutExecutorService);
        const executor = createExecutor();
        service.register(executor);
        await vi.waitFor(() => expect(service.getExecutorStatus().state).toBe(DocLayoutExecutorState.ACTIVE));

        await service.recoverExecutor('doc-1', 'layout convergence failed');

        expect(executor.recover).toHaveBeenCalledTimes(1);
        expect(service.getExecutorStatus()).toEqual({
            state: DocLayoutExecutorState.RECOVERING,
            executor: DocLayoutExecutorType.WORKER,
            diagnostic: 'layout convergence failed',
            recoveryUnitId: 'doc-1',
        });

        service.completeRecovery('another-doc');
        expect(service.getExecutorStatus().state).toBe(DocLayoutExecutorState.RECOVERING);

        service.completeRecovery('doc-1');
        expect(service.getExecutorStatus()).toEqual({
            state: DocLayoutExecutorState.ACTIVE,
            executor: DocLayoutExecutorType.WORKER,
            diagnostic: null,
            recoveryUnitId: null,
        });
    });

    it.each([false, true])('projects committed mutations without resnapshot after empty operations: %s', async (emptyOperation) => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        service.register(executor);
        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        await vi.waitFor(() => expect(executor.createSession).toHaveBeenCalledTimes(1));

        const commandService = injector.get(ICommandService);
        for (const [offset, text] of [[5, 'A'], [6, 'B']] as const) {
            if (emptyOperation) {
                commandService.syncExecuteCommand(RichTextEditingMutation.id, {
                    unitId: 'traditional-doc',
                    actions: [],
                    textRanges: [],
                });
            }
            const textX = new TextX();
            textX.push({ t: TextXActionType.RETAIN, len: offset });
            textX.push({
                t: TextXActionType.INSERT,
                len: text.length,
                body: { dataStream: text },
            });
            commandService.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: 'traditional-doc',
                actions: JSONX.getInstance().editOp(textX.serialize(), ['body']),
                textRanges: [],
            });
        }

        await service.startLayout(createMountIdentity(), { reason: 'edit', anchor: 5 }, 32);

        expect(executor.startLayout).toHaveBeenLastCalledWith({
            unitId: 'traditional-doc',
            supportsAppliedLayoutVersion: true,
            mountId: 'mount-1',
            mountEpoch: 1,
            viewportEpoch: 1,
            metricsRevision: 1,
            baseRevision: 0,
            modelRevision: 2,
            mutations: [
                expect.objectContaining({ baseRevision: 0, modelRevision: 1 }),
                expect.objectContaining({ baseRevision: 1, modelRevision: 2 }),
            ],
            customBlockViewports: {},
            customRangePresentations: [],
            reason: 'edit',
            anchor: 5,
            budgetMs: 32,
        });
        expect(executor.createSession).toHaveBeenCalledTimes(1);
    });

    it('re-snapshots before layout when a direct document model mutation bypasses the projected command stream', async () => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        service.register(executor);
        const model = univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        await vi.waitFor(() => expect(executor.createSession).toHaveBeenCalledTimes(1));

        model.updateDocumentStyle({
            ...model.getDocumentStyle(),
            marginTop: 123,
        });
        await service.startLayout(createMountIdentity(), { reason: 'edit', anchor: 5 }, 32);

        expect(executor.createSession).toHaveBeenCalledTimes(2);
        expect(executor.createSession).toHaveBeenLastCalledWith(expect.objectContaining({
            unitId: 'traditional-doc',
            modelRevision: 0,
            snapshot: expect.objectContaining({
                documentStyle: expect.objectContaining({ marginTop: 123 }),
            }),
        }));
        expect(executor.startLayout).toHaveBeenLastCalledWith(expect.objectContaining({
            baseRevision: 0,
            modelRevision: 0,
            mutations: [],
        }));
    });

    it('re-snapshots when a direct model mutation lands while a queued Worker start is waiting', async () => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        let resolveInitialSession: () => void = () => {};
        vi.mocked(executor.createSession)
            .mockImplementationOnce(() => new Promise<void>((resolve) => {
                resolveInitialSession = resolve;
            }))
            .mockResolvedValue(undefined);
        service.register(executor);
        const model = univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        await vi.waitFor(() => expect(executor.createSession).toHaveBeenCalledTimes(1));

        const start = service.startLayout(createMountIdentity(), { reason: 'initial' }, 32);
        model.updateDocumentStyle({
            ...model.getDocumentStyle(),
            marginBottom: 456,
        });
        resolveInitialSession();
        await start;

        expect(executor.createSession).toHaveBeenCalledTimes(2);
        expect(executor.createSession).toHaveBeenLastCalledWith(expect.objectContaining({
            snapshot: expect.objectContaining({
                documentStyle: expect.objectContaining({ marginBottom: 456 }),
            }),
        }));
        expect(executor.startLayout).toHaveBeenCalledTimes(1);
        expect(executor.startLayout).toHaveBeenCalledWith(expect.objectContaining({
            baseRevision: 0,
            modelRevision: 0,
            mutations: [],
        }));
    });

    it('preserves paste, undo, redo, remote, and table-format actions in one ordered Worker batch', async () => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        service.register(executor);
        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        await vi.waitFor(() => expect(executor.createSession).toHaveBeenCalledTimes(1));

        const commandService = injector.get(ICommandService);
        const pastedText = '大段粘贴内容'.repeat(1_024);
        const pasteTextX = new TextX();
        pasteTextX.push({ t: TextXActionType.RETAIN, len: 5 });
        pasteTextX.push({
            t: TextXActionType.INSERT,
            len: pastedText.length,
            body: { dataStream: pastedText },
        });
        const pasteActions = JSONX.getInstance().editOp(pasteTextX.serialize(), ['body']);

        const undoTextX = new TextX();
        undoTextX.push({ t: TextXActionType.RETAIN, len: 5 });
        undoTextX.push({ t: TextXActionType.DELETE, len: pastedText.length });
        const undoActions = JSONX.getInstance().editOp(undoTextX.serialize(), ['body']);

        const redoTextX = new TextX();
        redoTextX.push({ t: TextXActionType.RETAIN, len: 5 });
        redoTextX.push({
            t: TextXActionType.INSERT,
            len: pastedText.length,
            body: { dataStream: pastedText },
        });
        const redoActions = JSONX.getInstance().editOp(redoTextX.serialize(), ['body']);

        const remoteTextX = new TextX();
        remoteTextX.push({ t: TextXActionType.RETAIN, len: 5 });
        remoteTextX.push({
            t: TextXActionType.INSERT,
            len: 2,
            body: { dataStream: '远端' },
        });
        const remoteActions = JSONX.getInstance().editOp(remoteTextX.serialize(), ['body']);
        const tableFormatActions = JSONX.getInstance().insertOp(['tableSource', 'table-1'], {
            tableId: 'table-1',
            tableRows: [{ tableCells: [{ backgroundColor: { rgb: '#fff4b9' } }] }],
            tableColumns: [{}],
        });

        for (const [actions, textRanges] of [
            [pasteActions, []],
            [undoActions, []],
            [redoActions, []],
            [remoteActions, null],
            [tableFormatActions, []],
        ] as const) {
            commandService.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: 'traditional-doc',
                actions,
                textRanges,
            });
        }

        await service.startLayout(createMountIdentity(), { reason: 'edit', anchor: 5 }, 32);

        const request = vi.mocked(executor.startLayout).mock.lastCall?.[0];
        expect(request).toEqual(expect.objectContaining({
            baseRevision: 0,
            modelRevision: 5,
            reason: 'edit',
            anchor: 5,
        }));
        expect(request?.mutations).toEqual([
            { baseRevision: 0, modelRevision: 1, actions: pasteActions },
            { baseRevision: 1, modelRevision: 2, actions: undoActions },
            { baseRevision: 2, modelRevision: 3, actions: redoActions },
            { baseRevision: 3, modelRevision: 4, actions: remoteActions },
            { baseRevision: 4, modelRevision: 5, actions: tableFormatActions },
        ]);
    });

    it.each([
        { story: 'body', flavor: DocumentFlavor.TRADITIONAL, options: {}, margin: 50, pageWidth: 594 },
        { story: 'header', flavor: DocumentFlavor.TRADITIONAL, options: {}, margin: 50, pageWidth: 594 },
        { story: 'footer', flavor: DocumentFlavor.TRADITIONAL, options: {}, margin: 50, pageWidth: 594 },
        { story: 'body', flavor: DocumentFlavor.MODERN, options: {}, margin: 50 / 0.75, pageWidth: 594 },
        { story: 'header', flavor: DocumentFlavor.MODERN, options: {}, margin: 50 / 0.75, pageWidth: 594 },
        { story: 'footer', flavor: DocumentFlavor.MODERN, options: {}, margin: 50 / 0.75, pageWidth: 594 },
        {
            story: 'body',
            flavor: DocumentFlavor.MODERN,
            options: { modernPageWidth: 720, modernHorizontalMargin: 24 },
            margin: 24,
            pageWidth: 720,
        },
    ])('serializes custom block measurements from the $story with flavor $flavor and margin $margin', async ({ story, flavor, options, margin, pageWidth }) => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        service.register(executor);
        let extraWidth = 10;
        let viewportEnabled = true;
        const unregister = setDocsCustomBlockRenderViewportProvider((unitId, blockId, input) => {
            if (!viewportEnabled || unitId !== 'traditional-doc' || blockId !== 'embed-1') {
                return null;
            }
            expect(input).toEqual(expect.objectContaining({
                pageMarginLeft: margin,
                pageMarginRight: margin,
                pageWidth,
            }));
            return {
                width: input.fallbackWidth + extraWidth,
                height: input.fallbackHeight + 20,
                contentWidth: 640,
                contentHeight: 480,
            };
        });
        const documentData = createDocumentData('traditional-doc', flavor);
        documentData.documentStyle.marginLeft = 50;
        documentData.documentStyle.marginRight = 50;
        documentData.body = {
            dataStream: '\b\r\n',
            paragraphs: [{ paragraphId: 'paragraph-1', startIndex: 1 }],
            customBlocks: [
                { startIndex: 0, blockId: 'embed-1' },
                { startIndex: 0, blockId: 'missing-drawing' },
            ],
        };
        documentData.drawings = {
            'embed-1': {
                unitId: 'traditional-doc',
                subUnitId: 'traditional-doc',
                drawingId: 'embed-1',
                drawingType: 1,
                layoutType: PositionedObjectLayoutType.INLINE,
                docTransform: {
                    angle: 0,
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    size: { width: 100, height: 80 },
                },
            },
        };
        if (story !== 'body') {
            const body = documentData.body;
            documentData.body = createDocumentData('traditional-doc', flavor).body;
            if (story === 'header') {
                documentData.headers = { header: { headerId: 'header', body } };
                documentData.documentStyle.defaultHeaderId = 'header';
            } else {
                documentData.footers = { footer: { footerId: 'footer', body } };
                documentData.documentStyle.defaultFooterId = 'footer';
            }
        }
        univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, documentData);
        await Promise.resolve();

        await service.startLayout(createMountIdentity(), { reason: 'initial', ...options }, 32);

        expect(executor.startLayout).toHaveBeenCalledWith(expect.objectContaining({
            customBlockViewports: {
                'embed-1': {
                    width: 110,
                    height: 100,
                    contentWidth: 640,
                    contentHeight: 480,
                },
            },
        }));

        await service.startLayout(createMountIdentity(), { reason: 'edit', ...options }, 32);
        expect(vi.mocked(executor.startLayout).mock.lastCall?.[0]).not.toHaveProperty('customBlockViewportPatch');
        expect(vi.mocked(executor.startLayout).mock.lastCall?.[0]).not.toHaveProperty('customBlockViewports');

        extraWidth = 20;
        await service.startLayout(createMountIdentity(), { reason: 'edit', ...options }, 32);
        expect(vi.mocked(executor.startLayout).mock.lastCall?.[0]).toEqual(expect.objectContaining({
            customBlockViewportPatch: {
                removals: [],
                upserts: {
                    'embed-1': {
                        width: 120,
                        height: 100,
                        contentWidth: 640,
                        contentHeight: 480,
                    },
                },
            },
        }));

        viewportEnabled = false;
        await service.startLayout(createMountIdentity(), { reason: 'edit', ...options }, 32);
        expect(vi.mocked(executor.startLayout).mock.lastCall?.[0]).toEqual(expect.objectContaining({
            customBlockViewportPatch: {
                removals: ['embed-1'],
                upserts: {},
            },
        }));
        unregister();
    });

    it('serializes custom range presentations for every story without range id collisions', async () => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        service.register(executor);
        let glyphWidthOffset = 1;
        const registration = service.registerCustomRangePresentationProvider((_unitId, range) => ({
            glyphWidthEm: range.startIndex + glyphWidthOffset,
        }));
        const documentData = createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL);
        documentData.body!.customRanges = [
            {
                startIndex: 0,
                endIndex: 0,
                rangeId: 'shared-range',
                rangeType: CustomRangeType.CUSTOM,
            },
            {
                startIndex: 3,
                endIndex: 3,
                rangeId: 'shared-range',
                rangeType: CustomRangeType.CUSTOM,
            },
        ];
        documentData.headers = {
            'header-1': {
                headerId: 'header-1',
                body: {
                    dataStream: 'Header\r\n',
                    paragraphs: [{ paragraphId: 'header-paragraph', startIndex: 6 }],
                    customRanges: [{
                        startIndex: 1,
                        endIndex: 1,
                        rangeId: 'shared-range',
                        rangeType: CustomRangeType.CUSTOM,
                    }],
                },
            },
        };
        documentData.footers = {
            'footer-1': {
                footerId: 'footer-1',
                body: {
                    dataStream: 'Footer\r\n',
                    paragraphs: [{ paragraphId: 'footer-paragraph', startIndex: 6 }],
                    customRanges: [{
                        startIndex: 2,
                        endIndex: 2,
                        rangeId: 'shared-range',
                        rangeType: CustomRangeType.CUSTOM,
                    }],
                },
            },
        };
        documentData.notes = Object.fromEntries((['footnote', 'endnote'] as const).map((type, index) => [type, {
            noteId: type,
            type,
            body: {
                dataStream: 'Note text\r\n',
                paragraphs: [{ paragraphId: type, startIndex: 9 }],
                customRanges: [{ startIndex: index + 3, endIndex: index + 3, rangeId: 'shared-range', rangeType: CustomRangeType.CUSTOM }],
            },
        }]));
        univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, documentData);
        await Promise.resolve();

        await service.startLayout(createMountIdentity(), { reason: 'initial' }, 32);

        expect(executor.startLayout).toHaveBeenCalledWith(expect.objectContaining({
            customRangePresentations: [
                {
                    segmentId: '',
                    rangeId: 'shared-range',
                    presentation: { glyphWidthEm: 1 },
                },
                {
                    segmentId: 'header-1',
                    rangeId: 'shared-range',
                    presentation: { glyphWidthEm: 2 },
                },
                {
                    segmentId: 'footer-1',
                    rangeId: 'shared-range',
                    presentation: { glyphWidthEm: 3 },
                },
                { segmentId: 'footnote', rangeId: 'shared-range', presentation: { glyphWidthEm: 4 } },
                { segmentId: 'endnote', rangeId: 'shared-range', presentation: { glyphWidthEm: 5 } },
            ],
        }));

        await service.startLayout(createMountIdentity(), { reason: 'edit' }, 32);
        expect(vi.mocked(executor.startLayout).mock.lastCall?.[0]).not.toHaveProperty('customRangePresentationPatch');
        expect(vi.mocked(executor.startLayout).mock.lastCall?.[0]).not.toHaveProperty('customRangePresentations');

        glyphWidthOffset = 10;
        await service.startLayout(createMountIdentity(), { reason: 'edit' }, 32);
        expect(vi.mocked(executor.startLayout).mock.lastCall?.[0]?.customRangePresentationPatch?.upserts).toEqual([
            { segmentId: '', rangeId: 'shared-range', presentation: { glyphWidthEm: 10 } },
            { segmentId: 'header-1', rangeId: 'shared-range', presentation: { glyphWidthEm: 11 } },
            { segmentId: 'footer-1', rangeId: 'shared-range', presentation: { glyphWidthEm: 12 } },
            { segmentId: 'footnote', rangeId: 'shared-range', presentation: { glyphWidthEm: 13 } },
            { segmentId: 'endnote', rangeId: 'shared-range', presentation: { glyphWidthEm: 14 } },
        ]);

        registration.dispose();
        await service.startLayout(createMountIdentity(), { reason: 'edit' }, 32);
        expect(vi.mocked(executor.startLayout).mock.lastCall?.[0]?.customRangePresentationPatch?.removals).toEqual([
            { segmentId: '', rangeId: 'shared-range' },
            { segmentId: 'header-1', rangeId: 'shared-range' },
            { segmentId: 'footer-1', rangeId: 'shared-range' },
            { segmentId: 'footnote', rangeId: 'shared-range' },
            { segmentId: 'endnote', rangeId: 'shared-range' },
        ]);
    });

    it('skips queued layout starts that a newer edit superseded', async () => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        let resolveFirstStart: (result: IDocLayoutStartResult) => void = () => {};
        vi.mocked(executor.startLayout)
            .mockImplementationOnce(() => new Promise((resolve) => {
                resolveFirstStart = resolve;
            }))
            .mockImplementation(async (request) =>
                createStartResult(request.modelRevision, request.metricsRevision, getRequestIdentity(request)));
        service.register(executor);
        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        await Promise.resolve();

        const firstStart = service.startLayout(createMountIdentity(), { reason: 'edit', anchor: 5 }, 32);
        await vi.waitFor(() => expect(executor.startLayout).toHaveBeenCalledTimes(1));
        const supersededStart = service.startLayout(createMountIdentity('mount-1', 2), { reason: 'edit', anchor: 6 }, 32);
        const latestStart = service.startLayout(createMountIdentity('mount-1', 3), { reason: 'edit', anchor: 7 }, 32);
        resolveFirstStart(createStartResult(0));

        await expect(firstStart).resolves.toEqual(createStartResult(0));
        await expect(supersededStart).resolves.toEqual({ status: DocLayoutSessionStatus.SUPERSEDED });
        await expect(latestStart).resolves.toEqual(createStartResult(0, 3, createMountIdentity('mount-1', 3)));
        expect(executor.startLayout).toHaveBeenCalledTimes(2);
        expect(executor.startLayout).toHaveBeenLastCalledWith(expect.objectContaining({ anchor: 7 }));
    });

    it('keeps the synchronized document session when zoom changes between layout requests', async () => {
        const service = univer.__getInjector().get(DocLayoutExecutorService);
        const executor = createExecutor();
        service.register(executor);
        const model = univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        await service.startLayout(createMountIdentity(), { reason: 'initial' }, 32);

        const revision = model.getMutationRevision();
        model.setZoomRatio(0.7);
        const started = service.startLayout(createMountIdentity('mount-1', 2), { reason: 'edit' }, 32);
        model.setZoomRatio(1.25);

        expect(model.getMutationRevision()).toBeGreaterThan(revision);
        expect((await started)?.status).toBe(DocLayoutSessionStatus.ACCEPTED);
        expect(executor.createSession).toHaveBeenCalledTimes(1);
    });

    it('keeps queued starts for different document mounts independent', async () => {
        const injector = univer.__getInjector();
        const service = injector.get(DocLayoutExecutorService);
        const executor = createExecutor();
        let resolveFirstStart: (result: IDocLayoutStartResult) => void = () => {};
        vi.mocked(executor.startLayout)
            .mockImplementationOnce(() => new Promise((resolve) => {
                resolveFirstStart = resolve;
            }))
            .mockImplementation(async (request) =>
                createStartResult(request.modelRevision, request.metricsRevision, getRequestIdentity(request)));
        service.register(executor);
        univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocumentData('traditional-doc', DocumentFlavor.TRADITIONAL)
        );
        await Promise.resolve();

        const firstMountStart = service.startLayout(
            createMountIdentity(),
            { reason: 'edit', anchor: 5 },
            32
        );
        await vi.waitFor(() => expect(executor.startLayout).toHaveBeenCalledTimes(1));
        const secondMountStart = service.startLayout(
            createMountIdentity('mount-2'),
            { reason: 'edit', anchor: 6 },
            32
        );
        resolveFirstStart(createStartResult(0));

        await expect(firstMountStart).resolves.toEqual(createStartResult(0));
        await expect(secondMountStart).resolves.toEqual(createStartResult(0, 1, createMountIdentity('mount-2')));
        expect(executor.startLayout).toHaveBeenCalledTimes(2);
        expect(executor.startLayout).toHaveBeenLastCalledWith(expect.objectContaining({
            mountId: 'mount-2',
            anchor: 6,
        }));

        await service.disposeLayoutMount(createMountIdentity());
        expect(executor.disposeLayoutMount).toHaveBeenCalledWith({
            unitId: 'traditional-doc',
            mountId: 'mount-1',
            mountEpoch: 1,
            viewportEpoch: 1,
        });
    });
});

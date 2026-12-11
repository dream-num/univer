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

import type { ICustomRangeForInterceptor, IDisposable } from '@univerjs/core';
import type { IDocsCustomBlockRenderViewport, IDocumentLayoutPageRange, IDocumentLayoutPublicationLimits } from '@univerjs/engine-render';
import type { IMessageProtocol } from '@univerjs/rpc';
import { DocumentDataModel, LocaleService, requestImmediateMacroTask, Tools } from '@univerjs/core';
import {
    DocumentLayoutSession,
    FontCache,
    getDocumentReferenceLayoutResolver,
    setDocsCustomBlockRenderViewportProvider,
} from '@univerjs/engine-render/worker';
import { ChannelService, fromModule } from '@univerjs/rpc';
import { Observable, share } from 'rxjs';
import type { IDocsWorkerReferenceLayout } from '../worker';
import type { IDocsLayoutFontFace } from './config/config';
import type {
    IDocLayoutCancelRequest,
    IDocLayoutCreateSessionRequest,
    IDocLayoutCustomRangePresentationEntry,
    IDocLayoutDisposeMountRequest,
    IDocLayoutDisposeSessionRequest,
    IDocLayoutMountIdentity,
    IDocLayoutPageRequest,
    IDocLayoutPageResult,
    IDocLayoutPerformanceMetrics,
    IDocLayoutStartRequest,
    IDocLayoutStartResult,
    IDocLayoutStepRequest,
    IDocLayoutStepResult,
    IDocsLayoutWorkerCapabilities,
    IDocsLayoutWorkerRuntime,
} from './protocol';
import { DocsLayoutFontLoader } from './font-loader';
import { DocsLayoutWorkerPerformanceTracker } from './performance-tracker';
import {
    DocLayoutExecutorType,
    DocLayoutSessionStatus,
    DOCS_LAYOUT_WORKER_CHANNEL,
    DOCS_LAYOUT_WORKER_PROTOCOL_VERSION,
    DOCS_LAYOUT_WORKER_SLICE_MS,
} from './protocol';

const FONT_PROBE_CONTENT = 'Univer 文档 Worker 0123456789';
const FONT_PROBE_STYLE = '16px Arial';
const WORKER_LAYOUT_INTERRUPT_INTERVAL = 8;

function yieldForWorkerMessage(): Promise<void> {
    return new Promise((resolve) => {
        requestImmediateMacroTask(() => resolve());
    });
}

interface IDocsLayoutWorkerSession {
    referenceBody?: IDisposable;
    referenceHeaderFooter?: IDisposable;
    sessionEpoch: number;
    dataModel: DocumentDataModel;
    layoutSessions: Map<string, IDocsLayoutWorkerMount>;
    localeService: LocaleService;
    modelRevision: number;
    customRangePresentations: Map<string, IDocLayoutCustomRangePresentationEntry>;
}

interface IDocsLayoutWorkerMount {
    mountId: string;
    layoutSession: DocumentLayoutSession;
    customBlockViewports: Record<string, IDocsCustomBlockRenderViewport>;
    metricsRevision: number;
    mountEpoch: number;
    viewportEpoch: number;
    activeGeneration: number | null;
    cancelledGeneration: number | null;
}

function createDocsLayoutWorkerMessageProtocol(
    performanceTracker: DocsLayoutWorkerPerformanceTracker
): IMessageProtocol {
    return {
        send(message: unknown): void {
            const startedAt = Tools.now();
            postMessage(message);
            performanceTracker.recordResponse(message, Tools.now() - startedAt);
        },
        onMessage: new Observable<unknown>((subscriber) => {
            const handler = (event: MessageEvent) => subscriber.next(event.data);
            addEventListener('message', handler);
            return () => removeEventListener('message', handler);
        }).pipe(share()),
    };
}

function getCustomRangePresentationKey(
    entry: Pick<IDocLayoutCustomRangePresentationEntry, 'segmentId' | 'rangeId'>
): string {
    return JSON.stringify([entry.segmentId, entry.rangeId]);
}

function applyRecordPatch<T>(
    target: Record<string, T>,
    patch: { removals: string[]; upserts: Record<string, T> } | undefined
): void {
    if (patch == null) {
        return;
    }
    for (const key of patch.removals) {
        delete target[key];
    }
    Object.assign(target, patch.upserts);
}

export class DocsLayoutWorkerRuntime implements IDocsLayoutWorkerRuntime {
    private readonly _sessions = new Map<string, IDocsLayoutWorkerSession>();
    private readonly _fontLoader = new DocsLayoutFontLoader();
    private _references: IDocsWorkerReferenceLayout | null = null;
    readonly type = DocLayoutExecutorType.WORKER;

    constructor(
        private readonly _performanceTracker = new DocsLayoutWorkerPerformanceTracker(),
        private readonly _getReferences?: () => IDocsWorkerReferenceLayout | null
    ) {}

    initialize(fontFaces: IDocsLayoutFontFace[] = []): Promise<void> {
        // Worker entry points can register optional layout plugins after starting the RPC channel.
        this._references = this._getReferences?.() ?? null;
        return this._fontLoader.load(fontFaces);
    }

    async getCapabilities(): Promise<IDocsLayoutWorkerCapabilities> {
        const metrics = FontCache.getMeasureText(FONT_PROBE_CONTENT, FONT_PROBE_STYLE);
        return {
            referenceLayoutId: this._references?.id,
            protocolVersion: DOCS_LAYOUT_WORKER_PROTOCOL_VERSION,
            executor: DocLayoutExecutorType.WORKER,
            offscreenCanvas: typeof OffscreenCanvas !== 'undefined',
            structuredClone: typeof structuredClone === 'function',
            fontProbe: {
                content: FONT_PROBE_CONTENT,
                font: FONT_PROBE_STYLE,
                width: metrics.width,
                actualBoundingBoxAscent: metrics.actualBoundingBoxAscent,
                actualBoundingBoxDescent: metrics.actualBoundingBoxDescent,
            },
        };
    }

    async recover(): Promise<void> {
        for (const id of this._sessions.keys()) {
            this._disposeSession(id);
        }
    }

    async createSession(request: IDocLayoutCreateSessionRequest): Promise<void> {
        if (typeof OffscreenCanvas === 'undefined') {
            throw new Error('Document layout Worker requires OffscreenCanvas text measurement support.');
        }

        const currentSession = this._sessions.get(request.unitId);
        if (currentSession != null && request.sessionEpoch < currentSession.sessionEpoch) {
            return;
        }
        this._disposeSession(request.unitId);

        FontCache.setNormalLineHeightCache(request.normalFontLineHeights ?? {});
        const dataModel = new DocumentDataModel(request.snapshot);
        const localeService = new LocaleService();
        if (request.localeData != null) {
            localeService.load({ [request.locale]: request.localeData });
        }
        localeService.setLocale(request.locale);
        localeService.setDirection(request.direction);
        this._sessions.set(request.unitId, {
            sessionEpoch: request.sessionEpoch,
            dataModel,
            layoutSessions: new Map(),
            localeService,
            modelRevision: request.modelRevision,
            customRangePresentations: new Map(),
        });
    }

    async startLayout(request: IDocLayoutStartRequest): Promise<IDocLayoutStartResult> {
        const session = this._sessions.get(request.unitId);
        if (session == null) {
            return { status: DocLayoutSessionStatus.NOT_FOUND };
        }

        if (session.modelRevision !== request.baseRevision) {
            return {
                status: DocLayoutSessionStatus.RESNAPSHOT_REQUIRED,
                modelRevision: session.modelRevision,
            };
        }

        if (!this._applyMutations(session, request)) {
            return {
                status: DocLayoutSessionStatus.RESNAPSHOT_REQUIRED,
                modelRevision: session.modelRevision,
            };
        }

        FontCache.setNormalLineHeightCache(request.normalFontLineHeights ?? {});

        this._updateCustomRangePresentations(session, request);
        this._applyCustomRangePresentations(session.dataModel, Array.from(session.customRangePresentations.values()));

        let mount = session.layoutSessions.get(request.mountId);
        if (
            mount != null && (
                request.mountEpoch < mount.mountEpoch ||
                (request.mountEpoch === mount.mountEpoch && request.viewportEpoch < mount.viewportEpoch)
            )
        ) {
            return { status: DocLayoutSessionStatus.SUPERSEDED };
        }
        if (mount != null && request.mountEpoch > mount.mountEpoch) {
            mount.layoutSession.dispose();
            session.layoutSessions.delete(request.mountId);
            mount = undefined;
        }
        this._updateReferenceStories(session, request.referenceStories);
        if (mount == null) {
            const customBlockViewports = { ...request.customBlockViewports };
            applyRecordPatch(customBlockViewports, request.customBlockViewportPatch);
            mount = {
                mountId: request.mountId,
                layoutSession: new DocumentLayoutSession(session.dataModel, session.localeService),
                customBlockViewports,
                metricsRevision: request.metricsRevision,
                mountEpoch: request.mountEpoch,
                viewportEpoch: request.viewportEpoch,
                activeGeneration: null,
                cancelledGeneration: null,
            };
            session.layoutSessions.set(request.mountId, mount);
        } else {
            if (request.customBlockViewports != null) {
                mount.customBlockViewports = { ...request.customBlockViewports };
            }
            applyRecordPatch(mount.customBlockViewports, request.customBlockViewportPatch);
            mount.metricsRevision = request.metricsRevision;
            mount.viewportEpoch = request.viewportEpoch;
        }
        const generation = mount.layoutSession.start({
            waitForHyphenationPatterns: true,
            reason: request.reason,
            anchor: request.anchor,
            priorityAnchor: request.priorityAnchor,
            protectedPageRange: request.protectedPageRange,
            invalidation: request.invalidation,
            modernPageWidth: request.modernPageWidth,
            modernHorizontalMargin: request.modernHorizontalMargin,
            acknowledgedLayoutVersion: request.acknowledgedLayoutVersion,
            appliedLayoutVersion: request.appliedLayoutVersion,
            layoutVersion: request.supportsAppliedLayoutVersion
                ? JSON.stringify([session.sessionEpoch, request.mountId, request.mountEpoch, request.viewportEpoch, request.metricsRevision])
                : undefined,
        });
        mount.activeGeneration = generation;
        mount.cancelledGeneration = null;
        return {
            status: DocLayoutSessionStatus.ACCEPTED,
            step: await this._runLayoutStep(session, mount, {
                ...request,
                generation,
            }, false),
        };
    }

    private _applyMutations(
        session: IDocsLayoutWorkerSession,
        request: IDocLayoutStartRequest
    ): boolean {
        for (const mutation of request.mutations) {
            if (
                mutation.baseRevision !== session.modelRevision ||
                mutation.modelRevision !== mutation.baseRevision + 1
            ) {
                return false;
            }
            const previousRevision = session.dataModel.getMutationRevision();
            session.dataModel.apply(mutation.actions);
            getDocumentReferenceLayoutResolver(session.dataModel)?.onModelMutation?.(mutation.actions, previousRevision);
            session.modelRevision = mutation.modelRevision;
        }
        if (session.modelRevision !== request.modelRevision) {
            return false;
        }
        if (request.mutations.length > 0) {
            for (const mount of session.layoutSessions.values()) {
                mount.activeGeneration = null;
                mount.cancelledGeneration = null;
                mount.layoutSession.resetDataModel(session.dataModel);
            }
        }
        return true;
    }

    private _applyCustomRangePresentations(
        dataModel: DocumentDataModel,
        presentations: IDocLayoutStartRequest['customRangePresentations']
    ): void {
        const rangeMaps = new Map<string, Map<string, ICustomRangeForInterceptor>>();
        const segmentModels = [
            ['', dataModel] as const,
            ...dataModel.headerModelMap,
            ...dataModel.footerModelMap,
            ...dataModel.noteModelMap,
        ];
        for (const [segmentId, segmentModel] of segmentModels) {
            const rangeMap = new Map<string, ICustomRangeForInterceptor>();
            for (const range of segmentModel.getBody()?.customRanges ?? []) {
                const workerRange = range as ICustomRangeForInterceptor;
                delete workerRange.active;
                delete workerRange.glyphAscentEm;
                delete workerRange.glyphDescentEm;
                delete workerRange.glyphWidthEm;
                delete workerRange.show;
                if (!rangeMap.has(range.rangeId)) {
                    rangeMap.set(range.rangeId, workerRange);
                }
            }
            rangeMaps.set(segmentId, rangeMap);
        }
        for (const { segmentId, rangeId, presentation } of presentations ?? []) {
            const rangeMap = rangeMaps.get(segmentId);
            const range = rangeMap?.get(rangeId);
            if (range != null) {
                Object.assign(range, presentation);
                rangeMap?.delete(rangeId);
            }
        }
    }

    private _updateReferenceStories(session: IDocsLayoutWorkerSession, stories: IDocLayoutStartRequest['referenceStories']): void {
        const provider = this._references;
        if (provider) {
            if (stories?.body) {
                session.referenceBody ??= provider.registerBody(session.dataModel, session.localeService);
            } else {
                session.referenceBody?.dispose();
                session.referenceBody = undefined;
            }
            if (stories?.headerFooter) {
                session.referenceHeaderFooter ??= provider.registerHeaderFooter(session.dataModel, session.localeService);
            } else {
                session.referenceHeaderFooter?.dispose();
                session.referenceHeaderFooter = undefined;
            }
        }
    }

    private _updateCustomRangePresentations(
        session: IDocsLayoutWorkerSession,
        request: IDocLayoutStartRequest
    ): void {
        if (request.customRangePresentations != null) {
            session.customRangePresentations.clear();
            for (const entry of request.customRangePresentations) {
                const key = getCustomRangePresentationKey(entry);
                if (!session.customRangePresentations.has(key)) {
                    session.customRangePresentations.set(key, entry);
                }
            }
        }
        for (const removal of request.customRangePresentationPatch?.removals ?? []) {
            session.customRangePresentations.delete(getCustomRangePresentationKey(removal));
        }
        for (const entry of request.customRangePresentationPatch?.upserts ?? []) {
            session.customRangePresentations.set(getCustomRangePresentationKey(entry), entry);
        }
    }

    async stepLayout(request: IDocLayoutStepRequest): Promise<IDocLayoutStepResult> {
        const session = this._getSession(request.unitId);
        const mount = this._getLayoutMount(session, request);
        return await this._runLayoutStep(session, mount, request, true);
    }

    async publishBacklog(request: Omit<IDocLayoutStepRequest, 'budgetMs'>): Promise<IDocLayoutStepResult> {
        const session = this._getSession(request.unitId);
        const mount = this._getLayoutMount(session, request);
        return this._runWithCustomBlockViewports(session, mount, () => ({
            ...mount.layoutSession.publishBacklog(request.generation, request.materializedPageRange, request.publicationLimits),
            unitId: request.unitId,
            mountId: request.mountId,
            mountEpoch: mount.mountEpoch,
            viewportEpoch: mount.viewportEpoch,
            modelRevision: session.modelRevision,
            metricsRevision: mount.metricsRevision,
        }));
    }

    async getLayoutPage(request: IDocLayoutPageRequest): Promise<IDocLayoutPageResult> {
        const session = this._getSession(request.unitId);
        const mount = this._getLayoutMount(session, request);
        return {
            ...request,
            modelRevision: session.modelRevision,
            metricsRevision: mount.metricsRevision,
            page: mount.layoutSession.getPage(request.pageIndex),
        };
    }

    async cancelLayout(request: IDocLayoutCancelRequest): Promise<void> {
        const mount = this._sessions.get(request.unitId)?.layoutSessions.get(request.mountId);
        if (
            mount?.mountEpoch === request.mountEpoch &&
            mount.viewportEpoch === request.viewportEpoch
        ) {
            if (request.generation == null || request.generation === mount.activeGeneration) {
                mount.cancelledGeneration = request.generation ?? mount.activeGeneration;
            }
            mount.layoutSession.cancel(request.generation);
        }
    }

    async getPerformanceMetrics(
        unitId: string
    ): Promise<Omit<IDocLayoutPerformanceMetrics, 'hydrationMs'>> {
        return this._performanceTracker.getMetrics(unitId);
    }

    async resetPerformanceMetrics(unitId: string): Promise<void> {
        this._performanceTracker.reset(unitId);
    }

    async disposeLayoutMount(request: IDocLayoutDisposeMountRequest): Promise<void> {
        const session = this._sessions.get(request.unitId);
        const mount = session?.layoutSessions.get(request.mountId);
        if (
            session == null ||
            mount == null ||
            mount.mountEpoch !== request.mountEpoch ||
            mount.viewportEpoch !== request.viewportEpoch
        ) {
            return;
        }

        session.layoutSessions.delete(request.mountId);
        mount.activeGeneration = null;
        mount.layoutSession.dispose();
    }

    async disposeSession(request: IDocLayoutDisposeSessionRequest): Promise<void> {
        const session = this._sessions.get(request.unitId);
        if (session?.sessionEpoch !== request.sessionEpoch) {
            return;
        }
        this._disposeSession(request.unitId);
        this._performanceTracker.reset(request.unitId);
    }

    dispose(): void {
        this._fontLoader.dispose();
        for (const unitId of this._sessions.keys()) {
            this._disposeSession(unitId);
        }
        this._performanceTracker.resetAll();
    }

    private _getSession(unitId: string): IDocsLayoutWorkerSession {
        const session = this._sessions.get(unitId);
        if (session == null) {
            throw new Error(`Document layout Worker session not found for unit "${unitId}".`);
        }
        return session;
    }

    private _getLayoutMount(
        session: IDocsLayoutWorkerSession,
        request: IDocLayoutMountIdentity
    ): IDocsLayoutWorkerMount {
        const mount = session.layoutSessions.get(request.mountId);
        if (mount == null) {
            throw new Error(`Document layout Worker mount not found: "${request.mountId}".`);
        }
        if (
            mount.mountEpoch !== request.mountEpoch ||
            mount.viewportEpoch !== request.viewportEpoch
        ) {
            throw new Error(`Document layout Worker rejected a stale mount publication: "${request.mountId}".`);
        }
        return mount;
    }

    private async _runLayoutStep(
        session: IDocsLayoutWorkerSession,
        mount: IDocsLayoutWorkerMount,
        request: IDocLayoutStepRequest,
        allowBatching: boolean
    ): Promise<IDocLayoutStepResult> {
        const { generation, budgetMs, materializedPageRange, publicationLimits } = request;
        const identity = {
            unitId: request.unitId,
            mountId: request.mountId,
            mountEpoch: mount.mountEpoch,
            viewportEpoch: mount.viewportEpoch,
            modelRevision: session.modelRevision,
            metricsRevision: mount.metricsRevision,
        };
        const isCurrent = () => mount.activeGeneration === generation &&
            mount.cancelledGeneration !== generation &&
            session.layoutSessions.get(mount.mountId) === mount &&
            this._sessions.get(identity.unitId) === session;
        const layout = mount.layoutSession;
        const progress = layout.getProgress();
        const hasReferences = !!(session.referenceBody || session.referenceHeaderFooter);
        if (
            allowBatching && isCurrent() && materializedPageRange != null && publicationLimits != null &&
            progress?.mode === 'paginated' && progress.anchorReady && !hasReferences
        ) {
            return {
                ...identity,
                ...await this._runPaginatedBatch(session, mount, request, materializedPageRange, publicationLimits, isCurrent),
            };
        }

        const initialPagination = progress?.reason === 'initial' && progress.mode === 'paginated' && progress.anchorReady;
        const continuousBackground = progress?.mode === 'continuous' && progress.anchorReady;
        const deadline = Tools.now() + budgetMs;
        let remaining = budgetMs;
        while (true) {
            const result = this._runWithCustomBlockViewports(session, mount, () => initialPagination
                ? layout.step(generation, Math.min(remaining, DOCS_LAYOUT_WORKER_SLICE_MS), Number.POSITIVE_INFINITY, materializedPageRange, publicationLimits)
                : layout.step(
                    generation,
                    continuousBackground ? Math.min(remaining, DOCS_LAYOUT_WORKER_SLICE_MS) : remaining,
                    WORKER_LAYOUT_INTERRUPT_INTERVAL,
                    materializedPageRange,
                    publicationLimits
                ));
            await yieldForWorkerMessage();
            if (!isCurrent()) {
                return { ...identity, publication: null, progress: { ...result.progress, didPublish: false, cancelled: true } };
            }
            remaining = deadline - Tools.now();
            if (!allowBatching || (!continuousBackground && !hasReferences) || result.publication ||
                result.progress.complete || result.progress.cancelled || remaining <= 0) {
                return { ...identity, ...result };
            }
        }
    }

    private async _runPaginatedBatch(
        session: IDocsLayoutWorkerSession,
        mount: IDocsLayoutWorkerMount,
        request: IDocLayoutStepRequest,
        range: IDocumentLayoutPageRange,
        limits: IDocumentLayoutPublicationLimits,
        isCurrent: () => boolean
    ) {
        const { generation, budgetMs } = request;
        const layout = mount.layoutSession;
        const deadline = Tools.now() + budgetMs;
        const paginationRevision = layout.getProgress()?.paginationRevision;
        let remaining = budgetMs;
        let didPublish = false;
        while (true) {
            const progress = this._runWithCustomBlockViewports(session, mount, () =>
                layout.advance(generation, Math.min(remaining, DOCS_LAYOUT_WORKER_SLICE_MS)));
            const restartedPagination = progress.paginationRevision !== paginationRevision;
            didPublish = progress.didPublish || (!restartedPagination && didPublish);
            const shouldPublish = progress.complete || progress.cancelled || progress.didPublishAnchor ||
                restartedPagination || layout.shouldPublishPaginatedBatch(progress, range, limits);
            await yieldForWorkerMessage();
            if (!isCurrent()) {
                return { publication: null, progress: { ...progress, didPublish: false, cancelled: true } };
            }
            remaining = deadline - Tools.now();
            if (shouldPublish || remaining <= 0) {
                return this._runWithCustomBlockViewports(session, mount, () =>
                    layout.collectPublication({ ...progress, didPublish }, range, limits));
            }
        }
    }

    private _runWithCustomBlockViewports<T>(
        session: IDocsLayoutWorkerSession,
        mount: IDocsLayoutWorkerMount,
        run: () => T
    ): T {
        const unregister = setDocsCustomBlockRenderViewportProvider((unitId, blockId) =>
            unitId === session.dataModel.getUnitId() ? mount.customBlockViewports[blockId] : null
        );
        try {
            return run();
        } finally {
            unregister();
        }
    }

    private _disposeSession(unitId: string): void {
        const session = this._sessions.get(unitId);
        if (session == null) {
            return;
        }

        this._sessions.delete(unitId);
        for (const mount of session.layoutSessions.values()) {
            mount.activeGeneration = null;
            mount.layoutSession.dispose();
        }
        session.layoutSessions.clear();
        session.referenceBody?.dispose();
        session.referenceHeaderFooter?.dispose();
        session.dataModel.dispose();
        session.localeService.dispose();
    }
}

class DocsLayoutWorkerChannelService extends ChannelService {
    constructor(protocol: IMessageProtocol, private readonly _runtime: DocsLayoutWorkerRuntime) {
        super(protocol);
    }

    override dispose(): void {
        this._runtime.dispose();
        super.dispose();
    }
}

export function startDocsLayoutWorker(getReferences: () => IDocsWorkerReferenceLayout | null): ChannelService {
    const performanceTracker = new DocsLayoutWorkerPerformanceTracker();
    const runtime = new DocsLayoutWorkerRuntime(performanceTracker, getReferences);
    const channelService = new DocsLayoutWorkerChannelService(createDocsLayoutWorkerMessageProtocol(performanceTracker), runtime);
    channelService.registerChannel(
        DOCS_LAYOUT_WORKER_CHANNEL,
        fromModule(runtime)
    );
    return channelService;
}

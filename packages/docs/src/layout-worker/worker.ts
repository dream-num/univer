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

import type { IMessageProtocol } from '@univerjs/rpc';
import { Tools } from '@univerjs/core';
import { DocumentLayoutSession, FontCache } from '@univerjs/engine-render/worker';
import { ChannelService, fromModule } from '@univerjs/rpc';
import { Observable, share } from 'rxjs';
import type {
    IDocLayoutCancelRequest,
    IDocLayoutCreateSessionRequest,
    IDocLayoutDisposeMountRequest,
    IDocLayoutDisposeSessionRequest,
    IDocLayoutPageRequest,
    IDocLayoutPageResult,
    IDocLayoutPerformanceMetrics,
    IDocLayoutStartRequest,
    IDocLayoutStartResult,
    IDocLayoutStepRequest,
    IDocLayoutStepResult,
} from '../common/doc-layout-executor';
import type { IDocsWorkerReferenceLayout } from '../worker';
import type { IDocsLayoutFontFace } from './config/config';
import type { WorkerLayoutMount } from './layout-mount';
import type { IDocsLayoutWorkerCapabilities, IDocsLayoutWorkerRuntime } from './protocol';
import { DocLayoutExecutorType, DocLayoutSessionStatus } from '../common/doc-layout-executor';
import { WorkerDocumentSession } from './document-session';
import { DocsLayoutFontLoader } from './font-loader';
import { runWorkerLayoutStep } from './layout-scheduler';
import { DocsLayoutWorkerPerformanceTracker } from './performance-tracker';
import { DOCS_LAYOUT_WORKER_CHANNEL, DOCS_LAYOUT_WORKER_PROTOCOL_VERSION } from './protocol';

const FONT_PROBE_CONTENT = 'Univer 文档 Worker 0123456789';
const FONT_PROBE_STYLE = '16px Arial';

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

export class DocsLayoutWorkerRuntime implements IDocsLayoutWorkerRuntime {
    private readonly _sessions = new Map<string, WorkerDocumentSession>();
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

        this._sessions.set(request.unitId, new WorkerDocumentSession(request));
    }

    async startLayout(request: IDocLayoutStartRequest): Promise<IDocLayoutStartResult> {
        DocumentLayoutSession.validatePublicationLimits(request.publicationLimits);
        const session = this._sessions.get(request.unitId);
        if (session == null) {
            return { status: DocLayoutSessionStatus.NOT_FOUND };
        }
        if (session.isMountSuperseded(request)) {
            return { status: DocLayoutSessionStatus.SUPERSEDED };
        }

        if (!session.applyMutations(request)) {
            return {
                status: DocLayoutSessionStatus.RESNAPSHOT_REQUIRED,
                modelRevision: session.modelRevision,
            };
        }

        const mount = session.prepareMount(request, this._references);
        if (mount == null) {
            return { status: DocLayoutSessionStatus.SUPERSEDED };
        }
        const generation = mount.start(request, session.sessionEpoch);
        return {
            status: DocLayoutSessionStatus.ACCEPTED,
            step: await this._runLayoutStep(session, mount, {
                ...request,
                generation,
            }, false),
        };
    }

    async stepLayout(request: IDocLayoutStepRequest): Promise<IDocLayoutStepResult> {
        const session = this._getSession(request.unitId);
        const mount = session.getMount(request);
        return await this._runLayoutStep(session, mount, request, true);
    }

    async publishBacklog(request: Omit<IDocLayoutStepRequest, 'budgetMs'>): Promise<IDocLayoutStepResult> {
        const session = this._getSession(request.unitId);
        const mount = session.getMount(request);
        return mount.runWithCustomBlockViewports(() => ({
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
        const mount = session.getMount(request);
        return {
            ...request,
            modelRevision: session.modelRevision,
            metricsRevision: mount.metricsRevision,
            page: mount.layoutSession.getPage(request.pageIndex),
        };
    }

    async cancelLayout(request: IDocLayoutCancelRequest): Promise<void> {
        this._sessions.get(request.unitId)?.cancelLayout(request);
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
        this._sessions.get(request.unitId)?.disposeMount(request);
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

    private _getSession(unitId: string): WorkerDocumentSession {
        const session = this._sessions.get(unitId);
        if (session == null) {
            throw new Error(`Document layout Worker session not found for unit "${unitId}".`);
        }
        return session;
    }

    private _runLayoutStep(
        session: WorkerDocumentSession,
        mount: WorkerLayoutMount,
        request: IDocLayoutStepRequest,
        allowBatching: boolean
    ): Promise<IDocLayoutStepResult> {
        const { generation } = request;
        const identity = {
            unitId: request.unitId,
            mountId: request.mountId,
            mountEpoch: mount.mountEpoch,
            viewportEpoch: mount.viewportEpoch,
            modelRevision: session.modelRevision,
            metricsRevision: mount.metricsRevision,
        };
        return runWorkerLayoutStep(request, {
            layout: mount.layoutSession,
            identity,
            allowBatching,
            hasReferences: session.hasReferences,
            isCurrent: () => mount.isGenerationActive(generation) &&
                session.ownsMount(mount) && this._sessions.get(identity.unitId) === session,
            runWithViewport: (run) => mount.runWithCustomBlockViewports(run),
        });
    }

    private _disposeSession(unitId: string): void {
        const session = this._sessions.get(unitId);
        if (session == null) {
            return;
        }

        this._sessions.delete(unitId);
        session.dispose();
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

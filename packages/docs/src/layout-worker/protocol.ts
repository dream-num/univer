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

import type { IDocumentBody, IDocumentData, ILanguagePack, JSONXActions } from '@univerjs/core';
import type {
    IDocsCustomBlockRenderViewport,
    IDocumentLayoutPagePublication,
    IDocumentLayoutPageRange,
    IDocumentLayoutPublicationLimits,
    IDocumentLayoutSessionStartOptions,
    IDocumentLayoutStepResult,
} from '@univerjs/engine-render';
import type { IDocsLayoutFontFace } from './config/config';

export const DOCS_LAYOUT_WORKER_CHANNEL = 'univer.docs-layout-worker';
export const DOCS_LAYOUT_WORKER_PROTOCOL_VERSION = 5;

export const DOCS_LAYOUT_WORKER_FOREGROUND_BUDGET_MS = 32;
export const DOCS_LAYOUT_WORKER_BACKGROUND_BUDGET_MS = 128;
export const DOCS_LAYOUT_WORKER_SLICE_MS = 16;
export const DOCS_LAYOUT_MAX_MATERIALIZED_PAGES_PER_PUBLICATION = 4;
export const DOCS_LAYOUT_MAX_PLACEHOLDER_PAGES_PER_PUBLICATION = 64;

export enum DocLayoutExecutorType {
    MAIN_THREAD = 'main-thread',
    WORKER = 'worker',
}

export enum DocLayoutSessionStatus {
    ACCEPTED = 'accepted',
    NOT_FOUND = 'not-found',
    RESNAPSHOT_REQUIRED = 'resnapshot-required',
    SUPERSEDED = 'superseded',
}

export enum DocLayoutExecutorState {
    UNREGISTERED = 'unregistered',
    INITIALIZING = 'initializing',
    ACTIVE = 'active',
    RECOVERING = 'recovering',
    FAILED = 'failed',
}

export interface IDocLayoutExecutorStatus {
    state: DocLayoutExecutorState;
    executor: DocLayoutExecutorType | null;
    diagnostic: string | null;
    recoveryUnitId: string | null;
}

export interface IDocLayoutPerformanceMetrics {
    hydrationMs: number[];
    mutationTransferMs: number[];
    patchTransferMs: number[];
    snapshotTransferMs: number[];
}

export interface IDocLayoutCreateSessionRequest {
    normalFontLineHeights?: Record<string, number>;
    unitId: string;
    sessionEpoch: number;
    snapshot: IDocumentData;
    modelRevision: number;
    locale: string;
    localeData?: ILanguagePack;
    direction: 'ltr' | 'rtl';
}

export interface IDocLayoutDisposeSessionRequest {
    unitId: string;
    sessionEpoch: number;
}

export interface IDocLayoutMutationProjection {
    baseRevision: number;
    modelRevision: number;
    actions: JSONXActions;
}

export interface IDocLayoutMountIdentity {
    unitId: string;
    mountId: string;
    mountEpoch: number;
    viewportEpoch: number;
}

export interface IDocLayoutReferenceStories {
    body: boolean;
    headerFooter: boolean;
}

export interface IDocLayoutStartRequest extends IDocLayoutMountIdentity {
    materializedPageRange?: IDocumentLayoutPageRange;
    protectedPageRange?: IDocumentLayoutPageRange;
    referenceStories?: IDocLayoutReferenceStories;
    normalFontLineHeights?: Record<string, number>;
    metricsRevision: number;
    baseRevision: number;
    modelRevision: number;
    supportsAppliedLayoutVersion?: boolean;
    acknowledgedLayoutVersion?: string;
    appliedLayoutVersion?: string;
    mutations: IDocLayoutMutationProjection[];
    reason: 'initial' | 'edit';
    anchor?: number;
    priorityAnchor?: number;
    invalidation?: IDocumentLayoutSessionStartOptions['invalidation'];
    modernPageWidth?: number;
    modernHorizontalMargin?: number;
    customBlockViewports?: Record<string, IDocsCustomBlockRenderViewport>;
    customBlockViewportPatch?: IDocLayoutRecordPatch<IDocsCustomBlockRenderViewport>;
    customRangePresentations?: IDocLayoutCustomRangePresentationEntry[];
    customRangePresentationPatch?: IDocLayoutCustomRangePresentationPatch;
    budgetMs: number;
}

export interface IDocLayoutRecordPatch<T> {
    removals: string[];
    upserts: Record<string, T>;
}

export interface IDocLayoutCustomRangePresentation {
    active?: boolean;
    glyphAscentEm?: number;
    glyphDescentEm?: number;
    glyphWidthEm?: number;
    show?: boolean;
}

export interface IDocLayoutCustomRangePresentationEntry {
    segmentId: string;
    rangeId: string;
    presentation: IDocLayoutCustomRangePresentation;
}

export interface IDocLayoutCustomRangePresentationPatch {
    removals: Array<Pick<IDocLayoutCustomRangePresentationEntry, 'segmentId' | 'rangeId'>>;
    upserts: IDocLayoutCustomRangePresentationEntry[];
}

export interface IDocLayoutCustomRangePresentationContext {
    segmentId: string;
    body: IDocumentBody;
}

export type IDocLayoutStartResult =
    | { status: DocLayoutSessionStatus.ACCEPTED; step: IDocLayoutStepResult }
    | { status: DocLayoutSessionStatus.NOT_FOUND }
    | { status: DocLayoutSessionStatus.SUPERSEDED }
    | { status: DocLayoutSessionStatus.RESNAPSHOT_REQUIRED; modelRevision: number };

export interface IDocLayoutStepRequest extends IDocLayoutMountIdentity {
    publicationLimits?: IDocumentLayoutPublicationLimits;
    materializedPageRange?: IDocumentLayoutPageRange;
    generation: number;
    budgetMs: number;
}

export interface IDocLayoutPageRequest extends IDocLayoutMountIdentity {
    pageIndex: number;
}

export interface IDocLayoutPageResult extends IDocLayoutMountIdentity {
    modelRevision: number;
    metricsRevision: number;
    page: IDocumentLayoutPagePublication | null;
}

export interface IDocLayoutCancelRequest extends IDocLayoutMountIdentity {
    generation?: number;
}

export type IDocLayoutDisposeMountRequest = IDocLayoutMountIdentity;

export interface IDocLayoutStepResult extends IDocumentLayoutStepResult, IDocLayoutMountIdentity {
    modelRevision: number;
    metricsRevision: number;
}

export interface IDocLayoutExecutor {
    /** Null while the Worker negotiates, undefined when no provider is available. */
    readonly referenceLayoutId?: string | null;
    readonly type: DocLayoutExecutorType;
    /** When present, foreground layout must wait for the configured rendering and Worker fonts. */
    readonly renderingFontsReady?: Promise<void>;
    initialize(): Promise<void>;
    recover(): Promise<void>;
    /**
     * Capture the request synchronously before returning. The source document model remains mutable
     * while the returned promise tracks remote session creation.
     */
    createSession(request: IDocLayoutCreateSessionRequest): Promise<void>;
    startLayout(request: IDocLayoutStartRequest): Promise<IDocLayoutStartResult>;
    stepLayout(request: IDocLayoutStepRequest): Promise<IDocLayoutStepResult>;
    publishBacklog(request: Omit<IDocLayoutStepRequest, 'budgetMs'>): Promise<IDocLayoutStepResult>;
    getLayoutPage(request: IDocLayoutPageRequest): Promise<IDocLayoutPageResult>;
    cancelLayout(request: IDocLayoutCancelRequest): Promise<void>;
    getPerformanceMetrics(unitId: string): Promise<Omit<IDocLayoutPerformanceMetrics, 'hydrationMs'>>;
    resetPerformanceMetrics(unitId: string): Promise<void>;
    disposeLayoutMount(request: IDocLayoutDisposeMountRequest): Promise<void>;
    disposeSession(request: IDocLayoutDisposeSessionRequest): Promise<void>;
}

export interface IDocsLayoutWorkerFontProbe {
    content: string;
    font: string;
    width: number;
    actualBoundingBoxAscent: number;
    actualBoundingBoxDescent: number;
}

export interface IDocsLayoutWorkerCapabilities {
    referenceLayoutId?: string;
    protocolVersion: typeof DOCS_LAYOUT_WORKER_PROTOCOL_VERSION;
    executor: DocLayoutExecutorType.WORKER;
    offscreenCanvas: boolean;
    structuredClone: boolean;
    fontProbe: IDocsLayoutWorkerFontProbe;
}

export interface IDocsLayoutWorkerRuntime extends IDocLayoutExecutor {
    initialize(fontFaces?: IDocsLayoutFontFace[]): Promise<void>;
    getCapabilities(): Promise<IDocsLayoutWorkerCapabilities>;
}

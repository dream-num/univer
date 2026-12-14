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

import type { DocumentDataModel, LocaleService, Nullable } from '@univerjs/core';
import { Disposable } from '@univerjs/core';
import type { IDocumentSkeletonCached, IDocumentSkeletonPage } from './basics/i-document-skeleton-cached';
import type { DocumentPageReferenceReader, IDocumentPageReferenceResult } from './components/docs/document-reference-layout';
import type {
    IDocumentSkeletonContinuousBaseline,
    IDocumentSkeletonContinuousSnapshot,
    IDocumentSkeletonPagePatch,
} from './components/docs/layout/document-layout-page-patch';
import type {
    IDocumentLayoutGeometryPublication,
    IDocumentLayoutPagePublication,
    IDocumentLayoutPageReuse,
    IDocumentLayoutResourcePublication,
} from './components/docs/layout/document-layout-publication';
import type {
    DocumentLayoutMode,
    DocumentLayoutReason,
    IDocumentLayoutInvalidation,
    IDocumentLayoutPageRange,
    IDocumentLayoutProgress,
} from './components/docs/layout/document-layout-types';
import { getDocumentReferenceLayoutResolver } from './components/docs/document-reference-layout';
import { DocumentSkeleton } from './components/docs/layout/doc-skeleton';
import { hashDocumentSkeletonPageGeometry } from './components/docs/layout/document-layout-page-hash';
import {
    compactPaginatedPage,
    hydrateDocumentSkeletonPage,
    serializeDocumentSkeletonContinuousBlock,
    serializeDocumentSkeletonPage,
} from './components/docs/layout/document-layout-page-patch';
import { formatNoteNumber } from './components/docs/layout/note-numbering';
import { diffReferenceLayout } from './components/docs/layout/reference-layout-projection';
import { DocumentViewModel } from './components/docs/view-model/document-view-model';

const MAX_PAGES_PER_PUBLICATION = 4;
const ANCHOR_PUBLICATION_LIMITS = { maxMaterializedPages: 1, maxPlaceholderPages: 1 };

/**
 * Publication batch quotas for {@link DocumentLayoutSession}.
 *
 * Each omitted field defaults independently to `4` pages. Every explicitly
 * provided value must be a positive safe integer; passing `0`, negative
 * numbers, non-integers, `NaN`, or `Infinity` throws a `RangeError` before
 * advancing layout or mutating delivery state.
 *
 * @experimental
 */
export interface IDocumentLayoutPublicationLimits {
    /** Maximum fully materialized pages per publication. Defaults to `4`. */
    maxMaterializedPages?: number;
    /** Maximum total page payloads per publication, including materialized pages and excluding reuse ranges. Defaults to `4`. */
    maxPlaceholderPages?: number;
}

interface ICompletionPublicationLimits {
    maxMaterializedPages: number;
    maxPlaceholderPages: number;
    stopAfterQuota?: boolean;
}

interface IPublicationTask {
    generation: number;
    mode: DocumentLayoutMode;
    reason: DocumentLayoutReason;
    priorityAnchor?: number;
    open: boolean;
    paginationRevision: number;
    deliveredPageCount: number;
    lastPublicationRevision: number;
    didPublishEditAnchor: boolean;
    pendingAnchorPageIndex: number | null;
    latestProgress: IDocumentLayoutProgress | null;
    pendingPaginatedCompletion: IDocumentLayoutProgress | null;
}

function normalizePublicationLimit(
    value: number | undefined,
    field: keyof IDocumentLayoutPublicationLimits
): number {
    if (value === undefined) {
        return MAX_PAGES_PER_PUBLICATION;
    }
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
        throw new RangeError(`Document layout publication limit "${field}" must be a positive safe integer.`);
    }
    return value;
}

function resolvePublicationLimits(limits?: IDocumentLayoutPublicationLimits): ICompletionPublicationLimits {
    return {
        maxMaterializedPages: normalizePublicationLimit(limits?.maxMaterializedPages, 'maxMaterializedPages'),
        maxPlaceholderPages: normalizePublicationLimit(limits?.maxPlaceholderPages, 'maxPlaceholderPages'),
    };
}

interface IPaginatedBaseline {
    version: string;
    pages: Array<{ start: number; digest: string }>;
}

export interface IDocumentLayoutSessionStartOptions {
    reason?: DocumentLayoutReason;
    anchor?: number;
    priorityAnchor?: number;
    invalidation?: IDocumentLayoutInvalidation;
    waitForHyphenationPatterns?: boolean;
    modernPageWidth?: number;
    modernHorizontalMargin?: number;
    /** Version Main has applied, even when this request needs a full first publication. */
    acknowledgedLayoutVersion?: string;
    /** An acknowledged version that this request may use as the first patch's base. */
    appliedLayoutVersion?: string;
    /** Version of the canonical geometry produced by this request. */
    layoutVersion?: string;
    continuousLayoutVersion?: string;
    protectedPageRange?: IDocumentLayoutPageRange;
}

export interface IDocumentLayoutStepResult {
    progress: IDocumentLayoutProgress;
    publication: IDocumentLayoutGeometryPublication | null;
}

export interface IDocumentLayoutPageResolution {
    pageIndex: number;
    pageNumber: number;
    startOffset: number;
    endOffset: number;
}

/**
 * Worker-safe owner of the document view model and incremental layout state.
 * Scheduling, transport, presentation and model revision ordering belong to callers.
 *
 * Callers can either drive layout in one call via {@link step}, or separate
 * computation from serialization with {@link advance},
 * {@link shouldPublishPaginatedBatch}, {@link collectPublication}, and
 * {@link publishBacklog} using the active `generation` handle returned by
 * {@link start}.
 *
 * @example
 * ```ts
 * const generation = session.start({ reason: 'initial' });
 * const viewport = { startPageIndex: 0, endPageIndex: 4 };
 * const limits = { maxMaterializedPages: 4, maxPlaceholderPages: 64 };
 *
 * let progress = session.advance(generation, 16);
 * while (!progress.complete && !session.shouldPublishPaginatedBatch(generation, viewport, limits)) {
 *     progress = session.advance(generation, 16);
 * }
 *
 * let result = session.collectPublication(generation, viewport, limits);
 * while (!result.progress.complete && !result.progress.cancelled) {
 *     result = session.publishBacklog(generation, viewport, limits);
 * }
 * ```
 */
export class DocumentLayoutSession extends Disposable {
    private readonly _viewModel: DocumentViewModel;
    private readonly _skeleton: DocumentSkeleton;
    private _publicationTask: IPublicationTask | null = null;
    private _readPageReferences?: DocumentPageReferenceReader;
    private _publishReferenceLayout = false;
    private _continuousPageSnapshot: IDocumentSkeletonContinuousSnapshot | null = null;
    private _continuousInvalidatedOffset: number | undefined;
    private _completedContinuousLayout: IDocumentSkeletonContinuousBaseline | undefined;
    private _acknowledgedContinuousLayout: IDocumentSkeletonContinuousBaseline | undefined;
    private _continuousEditBase: IDocumentSkeletonContinuousBaseline | undefined;
    private _layoutVersion: string | undefined;
    private readonly _publishedHeaderPages = new Map<string, Map<number | string, IDocumentSkeletonPage>>();
    private readonly _publishedFooterPages = new Map<string, Map<number | string, IDocumentSkeletonPage>>();
    private _resetPublishedResources = true;
    private _completedPaginatedLayout?: IPaginatedBaseline;
    private _acknowledgedPaginatedLayout?: IPaginatedBaseline;
    private _paginatedEditBase?: IPaginatedBaseline;
    private _paginatedResult?: IPaginatedBaseline;
    private readonly _deliveredPageRevisions = new Map<number, number>();
    private _reconcilePaginatedPrefix = false;
    private _protectedPageRange?: IDocumentLayoutPageRange;

    constructor(dataModel: DocumentDataModel, localeService: LocaleService) {
        super();
        this._viewModel = new DocumentViewModel(dataModel);
        this._skeleton = DocumentSkeleton.create(this._viewModel, localeService, {
            isolateIncrementalPublications: false,
            batchContinuousPublications: true,
            onContinuousLayoutInvalidated: (offset) => {
                this._continuousInvalidatedOffset = Math.min(this._continuousInvalidatedOffset ?? offset, offset);
            },
        });
    }

    start(options?: IDocumentLayoutSessionStartOptions): number {
        const reason = options?.reason ?? 'initial';
        this._publishReferenceLayout = true;
        this._publishedHeaderPages.clear();
        this._publishedFooterPages.clear();
        this._resetPublishedResources = true;
        this._protectedPageRange = options?.protectedPageRange;
        // Only a completed result acknowledged by Main can seed a new generation.
        const acknowledgedVersion = options?.acknowledgedLayoutVersion ?? options?.appliedLayoutVersion;
        if (this._completedPaginatedLayout?.version === acknowledgedVersion) {
            this._acknowledgedPaginatedLayout = this._completedPaginatedLayout;
        }
        this._paginatedEditBase = reason === 'edit' && this._acknowledgedPaginatedLayout?.version === options?.appliedLayoutVersion
            ? this._acknowledgedPaginatedLayout
            : undefined;
        this._deliveredPageRevisions.clear();
        this._layoutVersion = options?.layoutVersion ?? options?.continuousLayoutVersion;
        this._reconcilePaginatedPrefix = !!this._layoutVersion && reason === 'edit' &&
            (!this._paginatedEditBase || this._paginatedEditBase !== this._completedPaginatedLayout);
        this._paginatedResult = undefined;
        const completed = this._completedContinuousLayout;
        const acknowledged = this._acknowledgedContinuousLayout;
        const base = completed?.version === acknowledgedVersion
            ? completed
            : acknowledged?.version === acknowledgedVersion ? acknowledged : undefined;
        // A later complete reply can be dropped by Main. Preserve its last
        // acknowledged geometry even for requests that require a full prefix.
        if (base != null) {
            this._acknowledgedContinuousLayout = base;
        }
        this._continuousEditBase = reason === 'edit' && base?.version === options?.appliedLayoutVersion
            ? base
            : undefined;
        this._continuousInvalidatedOffset = undefined;
        this._continuousPageSnapshot = null;
        const previous = this._skeleton.getLayoutSnapshot();
        const generation = this._skeleton.startIncrementalLayout({
            ...options,
            reuseUnaffectedTail: true,
            releaseProjectedBaseline: true,
        });
        const progress = this._skeleton.getLayoutProgress();
        const mode: DocumentLayoutMode = progress?.mode ?? 'paginated';
        this._readPageReferences = mode === 'paginated' && reason === 'edit'
            ? getDocumentReferenceLayoutResolver(this._viewModel.getDataModel())?.createPageReader?.(this._viewModel.getSnapshot(), previous)
            : undefined;
        if (mode === 'paginated') {
            if (this._layoutVersion) {
                this._paginatedResult = { version: this._layoutVersion, pages: this._paginatedEditBase?.pages.slice() ?? [] };
            }
            this._completedContinuousLayout = undefined;
            this._acknowledgedContinuousLayout = undefined;
            this._continuousEditBase = undefined;
        }
        this._publicationTask = {
            generation,
            mode,
            reason,
            priorityAnchor: options?.priorityAnchor ?? options?.anchor,
            open: true,
            paginationRevision: 0,
            deliveredPageCount: mode === 'paginated' ? (progress?.publishedPageCount ?? 0) : 0,
            lastPublicationRevision: 0,
            didPublishEditAnchor: false,
            pendingAnchorPageIndex: null,
            latestProgress: progress == null ? null : { ...progress },
            pendingPaginatedCompletion: null,
        };
        return generation;
    }

    /**
     * Validates publication limits without mutating session state.
     * Throws a `RangeError` if either explicitly provided limit is not a positive safe integer.
     *
     * @experimental
     */
    static validatePublicationLimits(limits?: IDocumentLayoutPublicationLimits): void {
        resolvePublicationLimits(limits);
    }

    /**
     * Advances incremental layout for `generation` and collects a bounded publication
     * when new pages or blocks are ready.
     *
     * Invalid `limits` throw a `RangeError` before advancing layout or consuming
     * pending pages, so callers can retry the same `generation` with valid limits.
     */
    step(
        generation: number,
        budgetMs = 8,
        maxWorkUnits = Number.POSITIVE_INFINITY,
        materializedPageRange?: IDocumentLayoutPageRange,
        limits?: IDocumentLayoutPublicationLimits
    ): IDocumentLayoutStepResult {
        const resolvedLimits = resolvePublicationLimits(limits);
        const hasExplicitLimits = limits != null;
        const task = this._publicationTask;
        if (task != null && task.open && task.generation === generation) {
            if (task.pendingPaginatedCompletion != null) {
                return this._publishPaginatedCompletionBacklog(task, materializedPageRange, resolvedLimits, hasExplicitLimits);
            }
            if (this._hasPendingAnchorDelivery(task) && task.latestProgress != null) {
                return this._collectPublicationWithLimits(
                    task,
                    task.latestProgress,
                    materializedPageRange,
                    resolvedLimits,
                    hasExplicitLimits
                );
            }
        }
        const progress = this.advance(generation, budgetMs, maxWorkUnits);
        const currentTask = this._publicationTask;
        if (progress.cancelled || currentTask == null || !currentTask.open || currentTask.generation !== generation) {
            return this._rejectStalePublication(generation, progress);
        }
        return this._collectPublicationWithLimits(
            currentTask,
            currentTask.latestProgress ?? progress,
            materializedPageRange,
            resolvedLimits,
            hasExplicitLimits
        );
    }

    /**
     * Advances incremental layout for `generation` without serializing a publication.
     *
     * The session records the latest computed progress internally so subsequent
     * {@link collectPublication} and {@link publishBacklog} calls always operate on
     * authoritative state for `generation`, even after computation finishes and
     * before the final pages are drained.
     *
     * @experimental
     */
    advance(generation: number, budgetMs = 8, maxWorkUnits = Number.POSITIVE_INFINITY): IDocumentLayoutProgress {
        const task = this._publicationTask;
        if (task == null || !task.open || task.generation !== generation) {
            return this._createCancelledProgress(generation);
        }
        if (task.pendingPaginatedCompletion != null) {
            return { ...task.pendingPaginatedCompletion };
        }
        if (task.latestProgress?.complete) {
            return { ...task.latestProgress };
        }
        const progress = this._skeleton.stepIncrementalLayout(generation, budgetMs, maxWorkUnits);
        return this._recordEngineProgress(task, progress);
    }

    /**
     * Reports whether `generation` has enough ready paginated pages to unblock
     * `range` or fill a batch under `limits` (each omitted field defaults to `4`).
     *
     * Invalid `limits` throw a `RangeError` without mutating session state.
     *
     * @experimental
     */
    shouldPublishPaginatedBatch(
        generation: number,
        range: IDocumentLayoutPageRange,
        limits?: IDocumentLayoutPublicationLimits
    ): boolean {
        const resolvedLimits = resolvePublicationLimits(limits);
        const task = this._publicationTask;
        if (task == null || !task.open || task.generation !== generation || task.mode !== 'paginated') {
            return false;
        }
        if (task.pendingPaginatedCompletion != null || task.latestProgress?.complete || this._hasPendingAnchorDelivery(task)) {
            return true;
        }
        const deliveredPageCount = task.deliveredPageCount;
        const stablePageCount = this._skeleton.getPaginatedBatchEnd(generation);
        return stablePageCount > deliveredPageCount && (
            (deliveredPageCount <= range.endPageIndex && stablePageCount > range.startPageIndex) ||
            stablePageCount - deliveredPageCount >= resolvedLimits.maxPlaceholderPages
        );
    }

    /**
     * Drains already-computed pages or blocks for `generation` without advancing layout.
     *
     * Use this to drain remaining pages after {@link collectPublication} or
     * {@link step} returns a partial batch of a completed or anchor-bounded layout.
     * Invalid `limits` throw a `RangeError` without consuming progress so callers can retry.
     */
    publishBacklog(
        generation: number,
        materializedPageRange?: IDocumentLayoutPageRange,
        limits?: IDocumentLayoutPublicationLimits
    ): IDocumentLayoutStepResult {
        const resolvedLimits = resolvePublicationLimits(limits);
        const hasExplicitLimits = limits != null;
        const task = this._publicationTask;
        if (task == null || !task.open || task.generation !== generation) {
            return this._rejectStalePublication(generation);
        }
        if (task.pendingPaginatedCompletion != null) {
            return this._publishPaginatedCompletionBacklog(task, materializedPageRange, resolvedLimits, hasExplicitLimits);
        }
        if (task.latestProgress?.complete || this._hasPendingAnchorDelivery(task)) {
            return this._collectPublicationWithLimits(
                task,
                task.latestProgress!,
                materializedPageRange,
                resolvedLimits,
                hasExplicitLimits
            );
        }
        const progress = this._recordEngineProgress(task, this._skeleton.publishIncrementalLayoutBacklog(generation));
        if (progress.cancelled) {
            return this._rejectStalePublication(generation, progress);
        }
        return this._collectPublicationWithLimits(
            task,
            task.latestProgress ?? progress,
            materializedPageRange,
            resolvedLimits,
            hasExplicitLimits
        );
    }

    getPage(pageIndex: number): IDocumentLayoutPagePublication | null {
        const pages = this._skeleton.getSkeletonData()?.pages;
        if (pages == null || pageIndex < 0 || !Number.isInteger(pageIndex) || pageIndex >= this._getQueryablePageCount(pages)) {
            return null;
        }
        const page = pages[pageIndex];
        if (page == null || page.isLayoutPlaceholder) {
            return null;
        }
        return {
            pageIndex,
            page: serializeDocumentSkeletonPage(page, true),
        };
    }

    resolvePageByOffset(offset: number): IDocumentLayoutPageResolution | null {
        const pages = this._skeleton.getSkeletonData()?.pages;
        if (pages == null || offset < 0) {
            return null;
        }
        let low = 0;
        let high = this._getQueryablePageCount(pages) - 1;
        while (low <= high) {
            const pageIndex = Math.floor((low + high) / 2);
            const page = pages[pageIndex];
            if (offset < page.st) {
                high = pageIndex - 1;
            } else if (offset > page.ed) {
                low = pageIndex + 1;
            } else if (!page.isLayoutPlaceholder) {
                return {
                    pageIndex,
                    pageNumber: page.pageNumber,
                    startOffset: page.st,
                    endOffset: page.ed,
                };
            } else {
                return null;
            }
        }
        return null;
    }

    cancel(generation?: number): void {
        const task = this._publicationTask;
        if (task != null && (generation == null || task.generation === generation)) {
            task.open = false;
            task.pendingAnchorPageIndex = null;
            task.pendingPaginatedCompletion = null;
            this._continuousEditBase = undefined;
            this._continuousPageSnapshot = null;
            this._continuousInvalidatedOffset = undefined;
        }
        this._skeleton.cancelIncrementalLayout(generation);
    }

    resetDataModel(dataModel: DocumentDataModel): void {
        this.cancel();
        this._viewModel.reset(dataModel);
        this._skeleton.makeDirty(true);
        this._publicationTask = null;
        this._continuousPageSnapshot = null;
    }

    getProgress(): Nullable<IDocumentLayoutProgress> {
        const progress = this._skeleton.getLayoutProgress();
        if (progress == null) {
            return null;
        }
        const task = this._publicationTask;
        if (task != null && task.generation === progress.generation && this._hasPendingAnchorDelivery(task)) {
            return { ...progress, anchorReady: false, didPublishAnchor: false };
        }
        return progress;
    }

    static hydratePage(
        publication: IDocumentLayoutPagePublication,
        snapshot?: ReturnType<DocumentDataModel['getSnapshot']>
    ): IDocumentSkeletonPage {
        return hydrateDocumentSkeletonPage(publication.page, undefined, snapshot);
    }

    override dispose(): void {
        this._publicationTask = null;
        this._completedContinuousLayout = undefined;
        this._acknowledgedContinuousLayout = undefined;
        this._continuousEditBase = undefined;
        this._continuousPageSnapshot = null;
        this._completedPaginatedLayout = undefined;
        this._acknowledgedPaginatedLayout = undefined;
        this._paginatedEditBase = undefined;
        this._paginatedResult = undefined;
        this._skeleton.dispose();
        super.dispose();
    }

    /**
     * Serializes the next bounded publication for the active `generation` from
     * progress accumulated by {@link advance}.
     *
     * Omitted `limits` fields default to `4` pages. Invalid `limits` throw a
     * `RangeError` before mutating delivery state so callers can retry the same
     * `generation`. Stale, cancelled, or already-completed generations return
     * `publication: null` with `cancelled: true` and `complete: false`.
     *
     * When a completed layout exceeds `limits`, the first call returns
     * `progress.complete === false`; continue calling {@link publishBacklog}
     * (or {@link collectPublication}) with the same `generation` until
     * `progress.complete === true`.
     *
     * @experimental
     */
    collectPublication(
        generation: number,
        materializedPageRange?: IDocumentLayoutPageRange,
        limits?: IDocumentLayoutPublicationLimits
    ): IDocumentLayoutStepResult {
        const resolvedLimits = resolvePublicationLimits(limits);
        const hasExplicitLimits = limits != null;
        const task = this._publicationTask;
        if (task == null || !task.open || task.generation !== generation) {
            return this._rejectStalePublication(generation);
        }
        if (task.pendingPaginatedCompletion != null) {
            return this._publishPaginatedCompletionBacklog(task, materializedPageRange, resolvedLimits, hasExplicitLimits);
        }
        const progress = task.latestProgress;
        if (progress == null || progress.cancelled) {
            return this._rejectStalePublication(generation, progress ?? undefined);
        }
        return this._collectPublicationWithLimits(task, progress, materializedPageRange, resolvedLimits, hasExplicitLimits);
    }

    private _getQueryablePageCount(pages: IDocumentSkeletonPage[]): number {
        const task = this._publicationTask;
        if (task == null) {
            return 0;
        }
        return task.mode === 'paginated'
            ? Math.min(pages.length, task.deliveredPageCount)
            : pages.length;
    }

    private _hasPendingAnchorDelivery(task: IPublicationTask): boolean {
        return task.mode === 'paginated' &&
            !task.didPublishEditAnchor &&
            task.pendingAnchorPageIndex != null &&
            task.deliveredPageCount <= task.pendingAnchorPageIndex;
    }

    private _resolveEditAnchorPageIndex(task: IPublicationTask, publishedPageCount: number): number | null {
        if (publishedPageCount <= 0) {
            return null;
        }
        if (task.priorityAnchor != null) {
            const pageIndex = this._skeleton.findBodyPageIndexByCharIndex(task.priorityAnchor);
            if (pageIndex >= 0 && pageIndex < publishedPageCount) {
                return pageIndex;
            }
        }
        return publishedPageCount - 1;
    }

    private _recordEngineProgress(task: IPublicationTask, progress: IDocumentLayoutProgress): IDocumentLayoutProgress {
        if (!task.open || task.generation !== progress.generation || progress.cancelled) {
            return this._createCancelledProgress(progress.generation, progress);
        }
        const previous = task.latestProgress;
        const previousRevision = previous?.paginationRevision ?? task.paginationRevision;
        const nextRevision = progress.paginationRevision ?? 0;
        const restartedPagination = nextRevision > previousRevision;
        if (restartedPagination) {
            task.pendingAnchorPageIndex = null;
            task.pendingPaginatedCompletion = null;
        }
        const recorded: IDocumentLayoutProgress = {
            ...progress,
            didPublish: restartedPagination ? progress.didPublish : (progress.didPublish || previous?.didPublish === true),
            didPublishAnchor: restartedPagination
                ? progress.didPublishAnchor
                : (progress.didPublishAnchor || previous?.didPublishAnchor === true),
        };
        task.latestProgress = recorded;
        if (
            task.mode === 'paginated' &&
            task.reason === 'edit' &&
            !task.didPublishEditAnchor &&
            recorded.didPublishAnchor &&
            task.pendingAnchorPageIndex == null
        ) {
            task.pendingAnchorPageIndex = this._resolveEditAnchorPageIndex(task, recorded.publishedPageCount);
        }
        return { ...progress };
    }

    private _createCancelledProgress(generation: number, base?: IDocumentLayoutProgress): IDocumentLayoutProgress {
        if (base != null) {
            return {
                ...base,
                generation,
                didPublish: false,
                didPublishAnchor: false,
                complete: false,
                cancelled: true,
            };
        }
        return {
            generation,
            publicationRevision: 0,
            didPublish: false,
            didPublishAnchor: false,
            publishedPageCount: 0,
            reason: this._publicationTask?.reason ?? 'edit',
            mode: this._publicationTask?.mode ?? 'paginated',
            complete: false,
            cancelled: true,
            anchorReady: false,
            laidOutThrough: -1,
            stableLaidOutThrough: -1,
            pageCount: 0,
            processedBlockCount: 0,
            totalBlockCount: 0,
            estimatedPageCount: 0,
            estimatedHeight: 0,
            elapsedTime: 0,
            maxBlockDuration: 0,
        };
    }

    private _rejectStalePublication(generation: number, progress?: IDocumentLayoutProgress): IDocumentLayoutStepResult {
        return {
            progress: this._createCancelledProgress(generation, progress),
            publication: null,
        };
    }

    private _collectPublicationWithLimits(
        task: IPublicationTask,
        initialProgress: IDocumentLayoutProgress,
        materializedPageRange: IDocumentLayoutPageRange | undefined,
        resolvedLimits: ICompletionPublicationLimits,
        hasExplicitLimits: boolean
    ): IDocumentLayoutStepResult {
        let progress = initialProgress;
        if (progress.cancelled || !task.open || task.generation !== progress.generation) {
            return this._rejectStalePublication(progress.generation, progress);
        }
        const incomingPaginationRevision = progress.paginationRevision ?? 0;
        if (incomingPaginationRevision < task.paginationRevision) {
            return this._rejectStalePublication(progress.generation, progress);
        }
        // A total-page field can restart pagination within the same generation.
        if (incomingPaginationRevision > task.paginationRevision) {
            task.paginationRevision = incomingPaginationRevision;
            if (progress.mode === 'continuous') {
                this._continuousInvalidatedOffset = 0;
            }
            task.deliveredPageCount = 0;
            task.didPublishEditAnchor = false;
            task.pendingPaginatedCompletion = null;
            this._publishReferenceLayout = true;
            this._publishedHeaderPages.clear();
            this._publishedFooterPages.clear();
        }
        const hasPendingAnchor = this._hasPendingAnchorDelivery(task);
        if (
            !progress.didPublish &&
            !hasPendingAnchor &&
            (progress.mode !== 'paginated' || progress.publishedPageCount <= task.deliveredPageCount)
        ) {
            return { progress: { ...progress }, publication: null };
        }
        if (
            progress.mode === 'paginated' &&
            !progress.complete &&
            !hasPendingAnchor &&
            !progress.didPublishAnchor &&
            progress.publishedPageCount <= task.deliveredPageCount &&
            this._skeleton.getPaginatedBatchEnd(progress.generation) <= task.deliveredPageCount
        ) {
            return { progress: { ...progress, didPublish: false }, publication: null };
        }

        if (progress.mode === 'paginated' && !progress.complete) {
            if (progress.didPublishAnchor || hasPendingAnchor) {
                if (hasExplicitLimits) {
                    const skeletonData = this._skeleton.getSkeletonData();
                    if (skeletonData == null) {
                        throw new Error('Document layout reported a publication without skeleton data.');
                    }
                    return this._collectPaginatedPublication(
                        task,
                        skeletonData,
                        { ...progress, didPublish: true },
                        materializedPageRange,
                        resolvedLimits
                    );
                }
                return this._collectPublication(task, { ...progress, didPublish: true }, materializedPageRange);
            }

            // A slice advances the engine's publication cursor independently of transport.
            // Drain the stable prefix without recomputing it or losing an earlier slice's pages.
            const stablePageCount = this._skeleton.getPaginatedBatchEnd(progress.generation);
            const batchEnd = this._getPageBatchEnd(
                task.deliveredPageCount,
                stablePageCount,
                materializedPageRange,
                resolvedLimits
            );
            while (progress.publishedPageCount < batchEnd) {
                const next = this._recordEngineProgress(task, this._skeleton.publishIncrementalLayoutBacklog(progress.generation));
                if (!next.didPublish || next.cancelled || next.publishedPageCount <= progress.publishedPageCount) {
                    break;
                }
                if ((next.paginationRevision ?? 0) !== (progress.paginationRevision ?? 0)) {
                    return this._collectPublicationWithLimits(
                        task,
                        task.latestProgress ?? next,
                        materializedPageRange,
                        resolvedLimits,
                        hasExplicitLimits
                    );
                }
                progress = task.latestProgress ?? next;
            }
            if (!progress.complete && progress.publishedPageCount > batchEnd) {
                progress = { ...progress, publishedPageCount: batchEnd };
            }
        }

        if (this._reconcilePaginatedPrefix && progress.complete && progress.mode === 'paginated') {
            // A cancelled or dropped generation can leave Main displaying an older prefix.
            task.deliveredPageCount = 0;
            this._reconcilePaginatedPrefix = false;
        }
        if (
            progress.complete &&
            progress.mode === 'paginated' &&
            progress.publishedPageCount > task.deliveredPageCount + 1
        ) {
            task.pendingPaginatedCompletion = { ...progress };
            return this._publishPaginatedCompletionBacklog(task, materializedPageRange, resolvedLimits, hasExplicitLimits);
        }

        return this._collectPublication(task, { ...progress, didPublish: true }, materializedPageRange);
    }

    private _getPageBatchEnd(
        start: number,
        end: number,
        range: IDocumentLayoutPageRange | undefined,
        limits: ICompletionPublicationLimits
    ): number {
        const totalLimit = limits.maxPlaceholderPages;
        const materializedLimit = limits.maxMaterializedPages;
        let sent = 0;
        let materialized = 0;
        let index = start;
        while (index < end && sent < totalLimit) {
            const willMaterialize = this._shouldMaterializePage(index, range);
            if (willMaterialize && materialized >= materializedLimit) {
                break;
            }
            index++;
            sent++;
            if (willMaterialize) {
                materialized++;
            }
        }
        return index;
    }

    private _publishPaginatedCompletionBacklog(
        task: IPublicationTask,
        materializedPageRange: IDocumentLayoutPageRange | undefined,
        limits: ICompletionPublicationLimits,
        hasExplicitLimits: boolean
    ): IDocumentLayoutStepResult {
        const completion = task.pendingPaginatedCompletion;
        if (completion == null) {
            throw new Error('Document layout has no paginated completion backlog.');
        }
        const skeletonData = this._skeleton.getSkeletonData();
        if (skeletonData == null) {
            throw new Error('Document layout reported a publication without skeleton data.');
        }
        const publishAnchor = !hasExplicitLimits && completion.didPublishAnchor && !task.didPublishEditAnchor;
        const completionLimits: ICompletionPublicationLimits = publishAnchor
            ? { ...ANCHOR_PUBLICATION_LIMITS, stopAfterQuota: true }
            : limits;
        return this._collectPaginatedPublication(task, skeletonData, completion, materializedPageRange, completionLimits);
    }

    private _evaluatePaginatedPageReuse(
        index: number,
        start: number,
        digest: string
    ): Pick<IDocumentLayoutPageReuse, 'offsetDelta' | 'publicationRevision'> | undefined {
        const base = this._paginatedEditBase;
        if (!base) {
            return;
        }
        const previous = base.pages[index];
        if (previous?.digest === digest) {
            return { offsetDelta: start - previous.start };
        }
        const staged = this._paginatedResult?.pages[index];
        const revision = this._deliveredPageRevisions.get(index);
        if (revision != null && staged?.digest === digest) {
            return { offsetDelta: start - staged.start, publicationRevision: revision };
        }
    }

    private _isProtectedPage(index: number): boolean {
        const range = this._protectedPageRange;
        return range != null && index >= range.startPageIndex && index <= range.endPageIndex;
    }

    private _shouldMaterializePage(index: number, range: IDocumentLayoutPageRange | undefined): boolean {
        return this._isProtectedPage(index) || range == null ||
            (index >= range.startPageIndex && index <= range.endPageIndex);
    }

    private _collectPublication(
        task: IPublicationTask,
        progress: IDocumentLayoutProgress,
        materializedPageRange?: IDocumentLayoutPageRange
    ): IDocumentLayoutStepResult {
        const skeletonData = this._skeleton.getSkeletonData();
        if (skeletonData == null) {
            throw new Error('Document layout reported a publication without skeleton data.');
        }

        if (progress.mode === 'continuous') {
            const resources = this._collectResourcePublication(skeletonData, progress.complete);
            const page = skeletonData.pages[0];
            if (page == null) {
                throw new Error('Continuous document layout reported a publication without a logical page.');
            }
            const { block, snapshot } = serializeDocumentSkeletonContinuousBlock(
                page,
                this._continuousPageSnapshot,
                true,
                {
                    base: this._continuousEditBase,
                    invalidatedOffset: this._continuousInvalidatedOffset,
                    trackBaseline: this._layoutVersion != null,
                    complete: progress.complete,
                    captureFrom: this._completedContinuousLayout ?? this._acknowledgedContinuousLayout,
                    stableThrough: progress.complete ? undefined : progress.stableLaidOutThrough,
                }
            );
            if (progress.complete) {
                task.open = false;
                const version = this._layoutVersion;
                this._completedContinuousLayout = version != null && snapshot.baselineSections != null && snapshot.tables != null
                    ? { version, height: snapshot.height, sections: snapshot.baselineSections, tables: snapshot.tables }
                    : undefined;
                if (this._completedContinuousLayout != null) {
                    block.completedLayoutVersion = this._completedContinuousLayout.version;
                }
            }
            if (task.latestProgress != null) {
                task.latestProgress = { ...task.latestProgress, didPublish: false };
            }
            this._continuousEditBase = undefined;
            this._continuousPageSnapshot = progress.complete ? null : snapshot;
            this._continuousInvalidatedOffset = undefined;
            return {
                progress: { ...progress },
                publication: {
                    kind: 'block',
                    left: skeletonData.left,
                    top: skeletonData.top,
                    st: skeletonData.st,
                    ...(skeletonData.ed == null ? {} : { ed: skeletonData.ed }),
                    block,
                    resources,
                },
            };
        }

        return this._collectPaginatedPublication(task, skeletonData, progress, materializedPageRange);
    }

    private _collectPaginatedPublication(
        task: IPublicationTask,
        skeletonData: IDocumentSkeletonCached,
        baseProgress: IDocumentLayoutProgress,
        materializedPageRange?: IDocumentLayoutPageRange,
        completionLimits?: ICompletionPublicationLimits
    ): IDocumentLayoutStepResult {
        const isBoundedBatch = completionLimits != null;
        const hasPendingEditAnchor = task.reason === 'edit' &&
            !task.didPublishEditAnchor &&
            (baseProgress.didPublishAnchor || task.pendingAnchorPageIndex != null);
        const anchorPageIndex = hasPendingEditAnchor
            ? (task.pendingAnchorPageIndex ?? this._resolveEditAnchorPageIndex(task, baseProgress.publishedPageCount))
            : null;
        const maxEndPageIndex = baseProgress.publishedPageCount;
        const startPageIndex = anchorPageIndex != null
            ? Math.min(task.deliveredPageCount, anchorPageIndex)
            : task.deliveredPageCount;
        const pages: IDocumentLayoutPagePublication[] = [];
        const reusedPages: IDocumentLayoutPageReuse[] = [];
        const totalLimit = completionLimits?.maxPlaceholderPages ?? Number.POSITIVE_INFINITY;
        const materializedLimit = completionLimits?.maxMaterializedPages ?? Number.POSITIVE_INFINITY;
        const stopAfterQuota = completionLimits?.stopAfterQuota === true;
        const result = this._paginatedResult;
        let materializedCount = 0;
        let endPageIndex = startPageIndex;
        while (endPageIndex < maxEndPageIndex) {
            const index = endPageIndex;
            const protectedPage = this._isProtectedPage(index);
            const isEditAnchorPage = anchorPageIndex != null && (stopAfterQuota || index === anchorPageIndex);
            const materialize = this._shouldMaterializePage(index, materializedPageRange) || isEditAnchorPage;
            const quotaReached = pages.length >= totalLimit || (materialize && materializedCount >= materializedLimit);
            if (quotaReached && (!this._paginatedEditBase || protectedPage || !result)) {
                break;
            }

            const page = skeletonData.pages[index];
            let reuse: Pick<IDocumentLayoutPageReuse, 'offsetDelta' | 'publicationRevision'> | undefined;
            let pageDigest: { start: number; digest: string } | undefined;
            if (result) {
                const start = page.st;
                const digest = hashDocumentSkeletonPageGeometry(page);
                pageDigest = { start, digest };
                reuse = this._evaluatePaginatedPageReuse(index, start, digest);
            }
            const canReuse = reuse != null && !protectedPage;
            // Keep the digest of the last delivered page until this page can be included.
            if (quotaReached && !canReuse) {
                break;
            }
            if (result && pageDigest) {
                result.pages[index] = pageDigest;
            }

            if (!canReuse) {
                // A protected page needs complete geometry for Main's continuation
                // check, even when its acknowledged baseline contains a placeholder.
                pages.push({
                    pageIndex: index,
                    page: materialize ? serializeDocumentSkeletonPage(page, true) : compactPaginatedPage(page),
                });
                if (materialize) {
                    materializedCount++;
                }
            } else {
                const last = reusedPages[reusedPages.length - 1];
                if (last?.end === index && last.offsetDelta === reuse!.offsetDelta && last.publicationRevision === reuse!.publicationRevision) {
                    last.end++;
                } else {
                    reusedPages.push({ start: index, end: index + 1, ...reuse! });
                }
            }
            endPageIndex++;
            if (!canReuse && stopAfterQuota && (pages.length >= totalLimit || materializedCount >= materializedLimit)) {
                break;
            }
        }

        const deliveredAnchorNow = anchorPageIndex != null && endPageIndex > anchorPageIndex;
        const didPublishAnchor = hasPendingEditAnchor
            ? (stopAfterQuota ? endPageIndex > startPageIndex : deliveredAnchorNow)
            : (baseProgress.didPublishAnchor && !task.didPublishEditAnchor);
        const anchorReady = anchorPageIndex != null && !didPublishAnchor
            ? false
            : baseProgress.anchorReady;
        const complete = baseProgress.complete && endPageIndex >= maxEndPageIndex;
        const publicationRevision = isBoundedBatch
            ? Math.max(baseProgress.publicationRevision, task.lastPublicationRevision + 1)
            : Math.max(baseProgress.publicationRevision, task.lastPublicationRevision);
        task.lastPublicationRevision = publicationRevision;
        const progress: IDocumentLayoutProgress = isBoundedBatch || anchorPageIndex != null
            ? {
                ...baseProgress,
                publicationRevision,
                didPublish: true,
                didPublishAnchor,
                anchorReady,
                publishedPageCount: endPageIndex,
                complete,
            }
            : { ...baseProgress, publicationRevision };
        if (progress.complete) {
            task.pendingPaginatedCompletion = null;
            task.pendingAnchorPageIndex = null;
            task.open = false;
        }
        for (let index = startPageIndex; index < endPageIndex; index++) {
            this._deliveredPageRevisions.set(index, progress.publicationRevision);
        }
        const resources = this._collectResourcePublication(skeletonData, progress.complete);

        if (progress.complete) {
            const result = this._paginatedResult;
            if (result) result.pages.length = progress.pageCount;
            this._completedPaginatedLayout = result && Array.from(result.pages).every((page) => page != null) ? result : undefined;
        }
        task.deliveredPageCount = Math.max(task.deliveredPageCount, endPageIndex);
        if (didPublishAnchor) {
            task.didPublishEditAnchor = true;
            task.pendingAnchorPageIndex = null;
        } else if (anchorPageIndex != null) {
            task.pendingAnchorPageIndex = anchorPageIndex;
        }
        if (task.latestProgress != null) {
            task.latestProgress = {
                ...task.latestProgress,
                didPublish: false,
                didPublishAnchor: didPublishAnchor ? false : task.latestProgress.didPublishAnchor,
            };
        }
        const referenceLayout = this._publishReferenceLayout
            ? (task.paginationRevision > 0 ? diffReferenceLayout(this._viewModel.getSnapshot(), this._skeleton.getLayoutSnapshot()) : undefined) ?? null
            : undefined;
        this._publishReferenceLayout = false;
        const pageReferences: IDocumentPageReferenceResult[] = [];
        if (this._readPageReferences && task.paginationRevision === 0 && !progress.complete) {
            for (let index = startPageIndex; index < endPageIndex; index++) {
                const page = skeletonData.pages[index];
                const results = this._readPageReferences({
                    start: page.st,
                    end: page.ed,
                    number: page.pageNumber,
                    label: formatNoteNumber(page.pageNumber, page.pageNumberFormat),
                });
                for (const result of results) pageReferences.push(result);
            }
        }

        return {
            progress,
            publication: {
                kind: 'page',
                ...(reusedPages.length ? { baseLayoutVersion: this._paginatedEditBase!.version, reusedPages } : {}),
                ...(progress.complete && this._completedPaginatedLayout ? { completedLayoutVersion: this._completedPaginatedLayout.version } : {}),
                referenceLayout,
                ...(pageReferences.length ? { pageReferences } : {}),
                left: skeletonData.left,
                top: skeletonData.top,
                st: skeletonData.st,
                ...(skeletonData.ed == null ? {} : { ed: skeletonData.ed }),
                pages,
                resources,
            },
        };
    }

    private _collectResourcePublication(
        skeletonData: IDocumentSkeletonCached,
        complete: boolean
    ): IDocumentLayoutResourcePublication {
        // Width-dependent header/footer pages can be created speculatively while
        // pagination converges and then removed from the final source cache. Delta
        // publications cannot express that removal, so the completion publication
        // is an authoritative resource snapshot rather than another additive patch.
        if (complete) {
            this._publishedHeaderPages.clear();
            this._publishedFooterPages.clear();
        }
        const collect = (
            source: typeof skeletonData.skeHeaders,
            published: Map<string, Map<number | string, IDocumentSkeletonPage>>
        ): IDocumentLayoutResourcePublication['skeHeaders'] => {
            const patches: IDocumentLayoutResourcePublication['skeHeaders'] = [];
            for (const [segmentId, pagesByWidth] of source) {
                let publishedPagesByWidth = published.get(segmentId);
                if (publishedPagesByWidth == null) {
                    publishedPagesByWidth = new Map();
                    published.set(segmentId, publishedPagesByWidth);
                }

                const pagePatches: Array<[number | string, IDocumentSkeletonPagePatch]> = [];
                for (const [width, page] of pagesByWidth) {
                    if (publishedPagesByWidth.get(width) === page) {
                        continue;
                    }
                    publishedPagesByWidth.set(width, page);
                    pagePatches.push([width, serializeDocumentSkeletonPage(page, true)]);
                }
                if (pagePatches.length > 0) {
                    patches.push([segmentId, pagePatches]);
                }
            }
            return patches;
        };
        const reset = this._resetPublishedResources || complete;
        this._resetPublishedResources = false;
        return {
            reset,
            skeHeaders: collect(skeletonData.skeHeaders, this._publishedHeaderPages),
            skeFooters: collect(skeletonData.skeFooters, this._publishedFooterPages),
            skeListLevel: complete
                ? [...(skeletonData.skeListLevel ?? [])].map(([listId, levels]) => [
                    listId,
                    Array.from(
                        levels,
                        (level) => [...(level ?? [])]
                    ),
                ])
                : null,
            drawingAnchor: complete
                ? [...(skeletonData.drawingAnchor ?? [])].map(([segmentId, anchors]) => [
                    segmentId,
                    [...anchors].map(([paragraphIndex, anchor]) => [
                        paragraphIndex,
                        {
                            paragraphIndex: anchor.paragraphIndex,
                            top: anchor.top,
                            ...(anchor.left == null ? {} : { left: anchor.left }),
                        },
                    ]),
                ])
                : null,
        };
    }
}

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

import type { DocumentReviewView, IDocumentData, IDocumentReviewFilter, LocaleService, Nullable } from '@univerjs/core';
import { Disposable, DisposableCollection, DocumentDataModel, Tools } from '@univerjs/core';
import type { IDocumentSkeletonCached, IDocumentSkeletonPage } from './basics/i-document-skeleton-cached';
import type {
    DocumentPageReferenceReader,
    IDocumentPageReferenceResult,
} from './components/docs/document-reference-layout';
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
import type { IDocumentRevisionAppearance } from './components/docs/layout/revision-layout-projection';
import {
    getDocumentReferenceLayoutResolver,
    registerDocumentReferenceLayoutResolver,
} from './components/docs/document-reference-layout';
import {
    getDocumentHeaderFooterReferenceResolver,
    registerDocumentHeaderFooterReferenceResolver,
} from './components/docs/header-footer-reference';
import { DocumentSkeleton } from './components/docs/layout/doc-skeleton';
import { hashDocumentSkeletonPageGeometry } from './components/docs/layout/document-layout-page-hash';
import {
    compactPaginatedPage,
    hydrateDocumentSkeletonPage,
    serializeDocumentSkeletonContinuousBlock,
    serializeDocumentSkeletonPage,
} from './components/docs/layout/document-layout-page-patch';
import { formatNoteNumber } from './components/docs/layout/note-numbering';
import {
    diffReferenceLayout,
    getReferenceLayoutInvalidation,
} from './components/docs/layout/reference-layout-projection';
import {
    getDecorationLayoutChange,
    getReviewDisplayOffset,
    getReviewEditAnchor,
    projectDocumentRevisionSnapshot,
    setDocumentReviewFilter,
    setDocumentReviewView,
    setDocumentRevisionAppearance,
} from './components/docs/layout/revision-layout-projection';
import { DocumentViewModel } from './components/docs/view-model/document-view-model';

const MAX_PAGES_PER_PUBLICATION = 4;
const EDIT_COMPLETION_BUDGET_MS = 32;

// Convergence shifts body offsets uniformly. Exclude embedded geometry and
// decorations that may still be updated during finalization across page breaks.
function canRetainPageDigest(page: IDocumentSkeletonPage): boolean {
    if (page.skeTables.size || page.skeDrawings.size || page.skeColumnGroups.size ||
        page.notes?.length || page.noteDecorations?.length || page.sections.length !== 1) {
        return false;
    }
    const { columns } = page.sections[0];
    return columns.length === 1 && columns[0].lines.every((line) =>
        !line.paragraphBorders && !line.borderTop && !line.borderBottom && !line.borderBetween &&
        !line.borderLeft && !line.borderRight && !line.bullet);
}

/**
 * Publication batch quotas for {@link DocumentLayoutSession}.
 *
 * When a `limits` object is passed (including `{}`), each omitted field defaults
 * independently to `4` pages and applies uniformly across all paginated stages,
 * including edit anchors. Every explicitly provided value must be a positive
 * safe integer; passing `0`, negative numbers, non-integers, `NaN`, or
 * `Infinity` throws a `RangeError` before advancing layout or mutating delivery
 * state.
 *
 * When the entire `limits` argument is omitted (`undefined`), ordinary batches
 * and completion tails default to `4` pages, while foreground edit anchors keep
 * the legacy unbatched contract for direct callers: non-final anchor packets
 * emit the bridge prefix through the anchor and completed anchor packets stop
 * at the anchor page boundary before draining the tail in `4`-page batches.
 *
 * @experimental
 */
export interface IDocumentLayoutPublicationLimits {
    /** Maximum fully materialized pages per publication. Defaults to `4`. */
    maxMaterializedPages?: number;
    /** Maximum total page payloads per publication, including materialized pages and excluding reuse ranges. Defaults to `4`. */
    maxPlaceholderPages?: number;
}

interface IResolvedPublicationLimits {
    maxMaterializedPages: number;
    maxPlaceholderPages: number;
}

interface IEditCompletionLimits {
    reusedTailStart: number;
    shouldYield: () => boolean;
}

interface IPaginatedPageDigest {
    start: number;
    digest: string;
}

interface IPaginatedBaseline {
    version: string;
    pages: IPaginatedPageDigest[];
}

interface IPublicationTask {
    generation: number;
    mode: DocumentLayoutMode;
    reason: DocumentLayoutReason;
    priorityAnchor?: number;
    open: boolean;
    paginationRevision: number;
    /** Next page index to serialize in paginated mode (may reset to 0 on prefix reconciliation). */
    nextPageIndex: number;
    /** Highest delivered page count in the current pagination revision (monotonic within a revision, also tracks continuous logical delivery). */
    queryablePageCount: number;
    lastPublicationRevision: number;
    /** True once the engine produced a publication that has not yet been emitted by the session. */
    hasUncollectedPublish: boolean;
    /** True while the engine's priority-anchor announcement has not yet been delivered to the caller. */
    hasUncollectedAnchor: boolean;
    /** True once the session has emitted `didPublishAnchor: true` for this pagination revision. */
    didDeliverAnchor: boolean;
    /** Physical page index of the pending paginated anchor when `hasUncollectedAnchor` is true. */
    pendingAnchorPageIndex: number | null;
    /** Pure clone of the latest progress returned by DocumentSkeleton. */
    latestProgress: IDocumentLayoutProgress | null;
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

function resolvePublicationLimits(limits?: IDocumentLayoutPublicationLimits): IResolvedPublicationLimits {
    return {
        maxMaterializedPages: normalizePublicationLimit(limits?.maxMaterializedPages, 'maxMaterializedPages'),
        maxPlaceholderPages: normalizePublicationLimit(limits?.maxPlaceholderPages, 'maxPlaceholderPages'),
    };
}

function normalizeAppliedPageCount(value: number | undefined): number | undefined {
    if (value === undefined) {
        return undefined;
    }
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
        throw new RangeError('Document layout option "appliedPageCount" must be a non-negative safe integer.');
    }
    return value;
}

export interface IDocumentLayoutSessionStartOptions {
    decorationPresentations?: Array<{ segmentId: string; id: string; active: boolean; show: boolean }>;
    /** Per-view state, never persisted on the shared document. */
    review?: {
        view: DocumentReviewView;
        filter: Readonly<IDocumentReviewFilter>;
        appearance?: IDocumentRevisionAppearance;
    };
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
    /** Contiguous non-placeholder paginated pages already applied on Main. */
    appliedPageCount?: number;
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
 * while (!progress.complete && !progress.cancelled) {
 *     while (session.shouldPublishPaginatedBatch(generation, viewport, limits)) {
 *         const batch = session.collectPublication(generation, viewport, limits);
 *         progress = batch.progress;
 *         if (progress.complete || progress.cancelled) {
 *             break;
 *         }
 *     }
 *     if (!progress.complete && !progress.cancelled) {
 *         progress = session.advance(generation, 16);
 *     }
 * }
 *
 * while (!progress.cancelled && session.shouldPublishPaginatedBatch(generation, viewport, limits)) {
 *     const batch = session.publishBacklog(generation, viewport, limits);
 *     progress = batch.progress;
 *     if (progress.complete || progress.cancelled) {
 *         break;
 *     }
 * }
 * ```
 */
export class DocumentLayoutSession extends Disposable {
    private _source: DocumentDataModel;
    private _review?: ReturnType<typeof projectDocumentRevisionSnapshot>;
    private _reviewResources?: DisposableCollection;
    private _decorationInterceptors?: DisposableCollection;
    private _completedReview?: IDocumentData;
    private _completedDecorations?: IDocumentLayoutSessionStartOptions['decorationPresentations'];
    private _decorations?: IDocumentLayoutSessionStartOptions['decorationPresentations'];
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
    private readonly _stablePageDigests = new WeakMap<IDocumentSkeletonPage, IPaginatedPageDigest>();
    private readonly _deliveredPageRevisions = new Map<number, number>();
    private _deliveredPaginatedPageCount = 0;
    private _reconcilePaginatedPrefix = false;
    private _protectedPageRange?: IDocumentLayoutPageRange;

    constructor(dataModel: DocumentDataModel, localeService: LocaleService) {
        super();
        this._source = dataModel;
        this._viewModel = new DocumentViewModel(dataModel);
        this._skeleton = DocumentSkeleton.create(this._viewModel, localeService, {
            isolateIncrementalPublications: false,
            batchContinuousPublications: true,
            onContinuousLayoutInvalidated: (offset) => {
                this._continuousInvalidatedOffset = Math.min(this._continuousInvalidatedOffset ?? offset, offset);
            },
        });
    }

    private _prepareReview(options: IDocumentLayoutSessionStartOptions): IDocumentLayoutSessionStartOptions {
        const previous = this._review;
        const { review } = options;
        if (!review && !previous && !this._completedReview) return options;
        const source = this._source;
        if (review) {
            setDocumentReviewView(source, review.view);
            setDocumentReviewFilter(source, review.filter);
            setDocumentRevisionAppearance(source, review.appearance);
        }
        const projection = review && projectDocumentRevisionSnapshot(source);
        this._setReviewProjection(projection);
        if (!previous && !projection && !this._completedReview) return options;
        return this._reviewLayoutOptions(options);
    }

    private _setReviewProjection(projection: ReturnType<typeof projectDocumentRevisionSnapshot>): void {
        const source = this._source;
        const previous = this._review;
        this._review = projection;
        const resources = this._reviewResources;
        this._reviewResources = undefined;
        if (projection) {
            const owned = new DisposableCollection();
            this._reviewResources = owned;
            const model = new DocumentDataModel(projection.document);
            owned.add(model);
            const resolver = getDocumentReferenceLayoutResolver(source);
            const header = getDocumentHeaderFooterReferenceResolver(source);
            if (resolver) owned.add(registerDocumentReferenceLayoutResolver(model, resolver));
            if (header) owned.add(registerDocumentHeaderFooterReferenceResolver(model, header));
            this._viewModel.reset(model);
        } else if (previous) {
            this._viewModel.reset(source);
        }
        resources?.dispose();
    }

    private _reviewLayoutOptions(options: IDocumentLayoutSessionStartOptions): IDocumentLayoutSessionStartOptions {
        const projection = this._review;
        // A deletion occupies display space even though its editable range is empty.
        // Never interpret a model-space invalidation as a display-space delta.
        const layout = projection?.layouts.get('');
        const toDisplay = (offset: number) => layout ? getReviewDisplayOffset(layout, offset) ?? offset : offset;
        const priorityAnchor = toDisplay(options.priorityAnchor ?? options.anchor ?? 0);
        const before = this._completedReview;
        const after = projection?.document ?? this._source.getSnapshot();
        let invalidation: IDocumentLayoutInvalidation | undefined;
        if (options.reason === 'edit' && before?.body && after.body) {
            const anchor = getReviewEditAnchor(before.body, after.body);
            invalidation = getReferenceLayoutInvalidation(before, after, anchor);
        } else if (!before && layout && projection?.layouts.size === 1 && options.invalidation && layout.view === 'allMarkup') {
            // First tracked edit against an unmarked baseline. Include all removed
            // glyphs attached to the trailing boundary in the new interval.
            const edit = options.invalidation;
            let end = toDisplay(edit.newEnd);
            while (layout.offsets[end + 1] === edit.newEnd) end++;
            invalidation = { ...edit, newEnd: end };
        }
        return { ...options, anchor: invalidation?.oldStart ?? 0, priorityAnchor, invalidation };
    }

    private _includeDecorationChanges(options: IDocumentLayoutSessionStartOptions): IDocumentLayoutSessionStartOptions {
        if (options.reason !== 'edit') return options;
        const change = getDecorationLayoutChange(
            this._viewModel.getSnapshot().body,
            this._completedDecorations,
            options.decorationPresentations,
            options.invalidation
        );
        return change ? { ...options, ...change } : options;
    }

    private _setDecorationPresentations(entries: IDocumentLayoutSessionStartOptions['decorationPresentations']): void {
        this._decorationInterceptors?.dispose();
        this._decorationInterceptors = undefined;
        if (!entries?.length) return;

        // Projected stories can shift or split a decoration. Match its identity,
        // never the source offset, and leave the shared Worker model untouched.
        const { headerTreeMap, footerTreeMap } = this._viewModel.getHeaderFooterTreeMap();
        const owned = new DisposableCollection();
        this._decorationInterceptors = owned;
        const presentations = new Map<string, Map<string, { active: boolean; show: boolean }>>();
        for (const { segmentId, id, active, show } of entries) {
            const states = presentations.get(segmentId) ?? new Map();
            states.set(id, { active, show });
            presentations.set(segmentId, states);
        }
        for (const [segmentId, states] of presentations) {
            const story = segmentId
                ? headerTreeMap.get(segmentId) ?? footerTreeMap.get(segmentId) ?? this._viewModel.getNoteTreeMap().get(segmentId)
                : this._viewModel;
            if (!story) continue;
            owned.add(story.registerCustomRangeInterceptor({
                getCustomRange: (index) => story.getCustomRangeRaw(index),
                getCustomDecoration: (index) => {
                    const decoration = story.getCustomDecorationRaw(index);
                    if (!decoration) return;
                    const state = states.get(decoration.id);
                    return state ? { ...decoration, ...state } : decoration;
                },
            }));
        }
    }

    start(request?: IDocumentLayoutSessionStartOptions): number {
        const options = this._includeDecorationChanges(this._prepareReview(request ?? {}));
        this._decorations = options.decorationPresentations;
        this._setDecorationPresentations(options.decorationPresentations);
        const appliedPageCount = normalizeAppliedPageCount(options?.appliedPageCount);
        const reason: DocumentLayoutReason = options?.reason ?? (options?.anchor == null ? 'initial' : 'edit');
        this._resetSessionForStart(reason, options);

        const previous = this._skeleton.getLayoutSnapshot();
        const generation = this._skeleton.startIncrementalLayout({
            ...options,
            reuseUnaffectedTail: true,
            releaseProjectedBaseline: true,
        });
        const progress = this._skeleton.getLayoutProgress();
        const mode: DocumentLayoutMode = progress?.mode ?? 'paginated';
        const effectiveReason: DocumentLayoutReason = progress?.reason ?? reason;
        this._configureStartedMode(mode, effectiveReason, previous);

        const initialPageCount = this._getInitialPaginatedPageCount(mode, progress, appliedPageCount);
        this._deliveredPaginatedPageCount = initialPageCount;
        this._publicationTask = {
            generation,
            mode,
            reason: effectiveReason,
            priorityAnchor: options?.priorityAnchor ?? options?.anchor,
            open: true,
            paginationRevision: progress?.paginationRevision ?? 0,
            nextPageIndex: initialPageCount,
            queryablePageCount: initialPageCount,
            lastPublicationRevision: progress?.publicationRevision ?? 0,
            hasUncollectedPublish: false,
            hasUncollectedAnchor: false,
            didDeliverAnchor: false,
            pendingAnchorPageIndex: null,
            latestProgress: progress == null ? null : { ...progress },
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
     * Passing a `limits` object (including `{}`) enforces its resolved quotas on
     * every paginated batch, including edit anchors. Omitting `limits` uses the
     * default `4`-page quota for ordinary and tail batches while preserving the
     * legacy foreground edit-anchor contract.
     *
     * Invalid `limits` throw a `RangeError` before advancing layout or consuming
     * pending pages, so callers can retry the same `generation` with valid limits.
     */
    step(
        generation: number,
        budgetMs?: number,
        maxWorkUnits = Number.POSITIVE_INFINITY,
        materializedPageRange?: IDocumentLayoutPageRange,
        limits?: IDocumentLayoutPublicationLimits
    ): IDocumentLayoutStepResult {
        const resolvedLimits = resolvePublicationLimits(limits);
        const hasExplicitLimits = limits != null;
        const task = this._getActiveTask(generation);
        if (task == null) {
            return this._rejectStalePublication(generation);
        }
        if (task.latestProgress?.complete || (task.mode === 'paginated' && task.hasUncollectedAnchor)) {
            return this._collect(task, materializedPageRange, resolvedLimits, hasExplicitLimits);
        }
        const progress = this.advance(generation, budgetMs, maxWorkUnits);
        const currentTask = this._getActiveTask(generation);
        if (progress.cancelled || currentTask == null) {
            return this._rejectStalePublication(generation, progress);
        }
        return this._collect(currentTask, materializedPageRange, resolvedLimits, hasExplicitLimits);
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
    advance(generation: number, budgetMs?: number, maxWorkUnits = Number.POSITIVE_INFINITY): IDocumentLayoutProgress {
        const task = this._getActiveTask(generation);
        if (task == null) {
            return this._createCancelledProgress(generation);
        }
        if (task.latestProgress?.complete) {
            return { ...task.latestProgress };
        }
        const progress = this._skeleton.stepIncrementalLayout(generation, budgetMs, maxWorkUnits);
        return this._recordEngineProgress(task, progress);
    }

    /**
     * Reports whether `generation` already has computed output ready to collect
     * without advancing layout or mutating delivery state.
     *
     * - `'drain-required'`: computation finished or a paginated priority anchor is
     *   pending delivery; callers must collect before advancing further.
     * - `'ready'`: at least one computed page or continuous block can be collected.
     * - `'none'`: no publishable output is ready (or `generation` is inactive).
     *
     * @experimental
     */
    getPublicationReadiness(generation: number): 'none' | 'ready' | 'drain-required' {
        const task = this._getActiveTask(generation);
        const progress = task?.latestProgress;
        if (task == null || progress == null || progress.cancelled) {
            return 'none';
        }
        if (progress.complete || (task.mode === 'paginated' && task.hasUncollectedAnchor)) {
            return 'drain-required';
        }
        if (task.mode === 'continuous') {
            return task.hasUncollectedPublish ? 'ready' : 'none';
        }
        return this._getAvailablePaginatedPageCount(task, progress) > task.nextPageIndex
            ? 'ready'
            : 'none';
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
        const task = this._getActiveTask(generation);
        if (task == null || task.mode !== 'paginated') {
            return false;
        }
        const progress = task.latestProgress;
        if (progress?.complete || task.hasUncollectedAnchor) {
            return true;
        }
        const availablePageCount = this._getAvailablePaginatedPageCount(task, progress);
        return availablePageCount > task.nextPageIndex && (
            (task.nextPageIndex <= range.endPageIndex && availablePageCount > range.startPageIndex) ||
            availablePageCount - task.nextPageIndex >= resolvedLimits.maxPlaceholderPages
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
        const task = this._getActiveTask(generation);
        if (task == null) {
            return this._rejectStalePublication(generation);
        }
        if (!task.latestProgress?.complete && !(task.mode === 'paginated' && task.hasUncollectedAnchor)) {
            const progress = this._recordEngineProgress(task, this._skeleton.publishIncrementalLayoutBacklog(generation));
            if (progress.cancelled) {
                return this._rejectStalePublication(generation, progress);
            }
        }
        return this._collect(task, materializedPageRange, resolvedLimits, hasExplicitLimits);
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
        if (pages == null || !Number.isFinite(offset) || offset < 0) {
            return null;
        }
        let low = 0;
        let high = this._getQueryablePageCount(pages) - 1;
        while (low <= high) {
            const pageIndex = Math.floor((low + high) / 2);
            const page = pages[pageIndex];
            const offsets = this._review?.layouts.get('')?.offsets;
            const start = offsets?.[page.st] ?? page.st;
            const end = offsets ? (offsets[page.ed + 1] ?? page.ed + 1) - 1 : page.ed;
            if (offset < start) {
                high = pageIndex - 1;
            } else if (offset > end) {
                low = pageIndex + 1;
            } else if (!page.isLayoutPlaceholder) {
                return {
                    pageIndex,
                    pageNumber: page.pageNumber,
                    startOffset: start,
                    endOffset: end,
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
            task.hasUncollectedPublish = false;
            task.hasUncollectedAnchor = false;
            task.pendingAnchorPageIndex = null;
            this._continuousEditBase = undefined;
            this._continuousPageSnapshot = null;
            this._continuousInvalidatedOffset = undefined;
        }
        this._skeleton.cancelIncrementalLayout(generation);
    }

    resetDataModel(dataModel: DocumentDataModel): void {
        this.cancel();
        this._source = dataModel;
        if (!this._review) this._viewModel.reset(dataModel);
        this._skeleton.makeDirty(true);
        this._publicationTask = null;
        this._continuousPageSnapshot = null;
    }

    getProgress(): Nullable<IDocumentLayoutProgress> {
        const task = this._publicationTask;
        if (task == null || !task.open) {
            return this._skeleton.getLayoutProgress();
        }
        const progress = this._skeleton.getLayoutProgress() ?? task.latestProgress;
        if (progress == null || progress.generation !== task.generation) {
            return null;
        }
        return this._formatSessionProgress(task, progress);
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
        this._decorationInterceptors?.dispose();
        this._deliveredPaginatedPageCount = 0;
        this._skeleton.dispose();
        this._reviewResources?.dispose();
        this._review = undefined;
        this._completedReview = undefined;
        this._completedDecorations = undefined;
        this._decorations = undefined;
        super.dispose();
    }

    /**
     * Serializes the next bounded publication for the active `generation` from
     * progress accumulated by {@link advance}.
     *
     * Passing a `limits` object (including `{}`) enforces its resolved quotas
     * (each omitted field defaults to `4` pages) on every paginated batch,
     * including edit anchors. Omitting `limits` uses the default `4`-page quota
     * for ordinary and tail batches while preserving the legacy foreground
     * edit-anchor contract.
     * Invalid `limits` throw a `RangeError` before mutating delivery state so
     * callers can retry the same `generation`. Stale, cancelled, or
     * already-completed generations return `publication: null` with
     * `cancelled: true` and `complete: false`.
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
        const task = this._getActiveTask(generation);
        if (task == null) {
            return this._rejectStalePublication(generation);
        }
        const progress = task.latestProgress;
        if (progress == null || progress.cancelled) {
            return this._rejectStalePublication(generation, progress ?? undefined);
        }
        return this._collect(task, materializedPageRange, resolvedLimits, hasExplicitLimits);
    }

    private _resetSessionForStart(
        reason: DocumentLayoutReason,
        options?: IDocumentLayoutSessionStartOptions
    ): void {
        this._publishReferenceLayout = true;
        this._publishedHeaderPages.clear();
        this._publishedFooterPages.clear();
        this._resetPublishedResources = true;
        this._protectedPageRange = options?.protectedPageRange;
        this._deliveredPageRevisions.clear();
        this._layoutVersion = options?.layoutVersion ?? options?.continuousLayoutVersion;

        const acknowledgedVersion = options?.acknowledgedLayoutVersion ?? options?.appliedLayoutVersion;
        const appliedVersion = options?.appliedLayoutVersion;
        this._preparePaginatedBaselines(reason, acknowledgedVersion, appliedVersion);
        this._prepareContinuousBaselines(reason, acknowledgedVersion, appliedVersion);
    }

    private _preparePaginatedBaselines(
        reason: DocumentLayoutReason,
        acknowledgedVersion: string | undefined,
        appliedVersion: string | undefined
    ): void {
        // Only a completed result acknowledged by Main can seed a new generation.
        if (this._completedPaginatedLayout?.version === acknowledgedVersion) {
            this._acknowledgedPaginatedLayout = this._completedPaginatedLayout;
        }
        this._paginatedEditBase = reason === 'edit' && this._acknowledgedPaginatedLayout?.version === appliedVersion
            ? this._acknowledgedPaginatedLayout
            : undefined;
        this._reconcilePaginatedPrefix = !!this._layoutVersion && reason === 'edit' &&
            (!this._paginatedEditBase || this._paginatedEditBase !== this._completedPaginatedLayout);
        this._paginatedResult = undefined;
    }

    private _prepareContinuousBaselines(
        reason: DocumentLayoutReason,
        acknowledgedVersion: string | undefined,
        appliedVersion: string | undefined
    ): void {
        const completed = this._completedContinuousLayout;
        const acknowledged = this._acknowledgedContinuousLayout;
        let base: IDocumentSkeletonContinuousBaseline | undefined;
        if (completed?.version === acknowledgedVersion) {
            base = completed;
        } else if (acknowledged?.version === acknowledgedVersion) {
            base = acknowledged;
        }
        // A later complete reply can be dropped by Main. Preserve its last
        // acknowledged geometry even for requests that require a full prefix.
        if (base != null) {
            this._acknowledgedContinuousLayout = base;
        }
        this._continuousEditBase = reason === 'edit' && base?.version === appliedVersion
            ? base
            : undefined;
        this._continuousInvalidatedOffset = undefined;
        this._continuousPageSnapshot = null;
    }

    private _configureStartedMode(
        mode: DocumentLayoutMode,
        reason: DocumentLayoutReason,
        previous: ReturnType<DocumentSkeleton['getLayoutSnapshot']>
    ): void {
        this._readPageReferences = mode === 'paginated' && reason === 'edit'
            ? getDocumentReferenceLayoutResolver(this._viewModel.getDataModel())?.createPageReader?.(this._viewModel.getSnapshot(), previous)
            : undefined;
        if (mode !== 'paginated') {
            return;
        }
        if (this._layoutVersion) {
            this._paginatedResult = {
                version: this._layoutVersion,
                pages: this._paginatedEditBase?.pages.slice() ?? [],
            };
        }
        this._completedContinuousLayout = undefined;
        this._acknowledgedContinuousLayout = undefined;
        this._continuousEditBase = undefined;
    }

    private _getActiveTask(generation: number): IPublicationTask | null {
        const task = this._publicationTask;
        if (task == null || !task.open || task.generation !== generation) {
            return null;
        }
        return task;
    }

    private _requireSkeletonData(): IDocumentSkeletonCached {
        const skeletonData = this._skeleton.getSkeletonData();
        if (skeletonData == null) {
            throw new Error('Document layout reported a publication without skeleton data.');
        }
        return skeletonData;
    }

    private _getInitialPaginatedPageCount(
        mode: DocumentLayoutMode,
        progress: Nullable<IDocumentLayoutProgress>,
        appliedPageCount?: number
    ): number {
        if (mode !== 'paginated') {
            return 0;
        }
        const engineInitialPageCount = progress?.publishedPageCount ?? 0;
        let deliveredLimit = this._deliveredPaginatedPageCount;
        if (this._reconcilePaginatedPrefix) {
            if (this._acknowledgedPaginatedLayout != null) {
                deliveredLimit = Math.min(deliveredLimit, this._acknowledgedPaginatedLayout.pages.length);
            } else if (this._completedPaginatedLayout != null) {
                deliveredLimit = 0;
            }
        }
        if (appliedPageCount != null) {
            deliveredLimit = Math.min(deliveredLimit, appliedPageCount);
        }
        return Math.min(engineInitialPageCount, deliveredLimit);
    }

    private _formatSessionProgress(
        task: IPublicationTask,
        progress: IDocumentLayoutProgress
    ): IDocumentLayoutProgress {
        return {
            ...progress,
            publicationRevision: task.lastPublicationRevision,
            publishedPageCount: task.mode === 'paginated'
                ? task.nextPageIndex
                : task.queryablePageCount,
            complete: false,
            didPublish: false,
            didPublishAnchor: false,
            anchorReady: task.hasUncollectedAnchor ? false : progress.anchorReady,
        };
    }

    private _getQueryablePageCount(pages: IDocumentSkeletonPage[]): number {
        const task = this._publicationTask;
        if (task == null) {
            return 0;
        }
        return Math.min(pages.length, task.queryablePageCount);
    }

    private _getAvailablePaginatedPageCount(
        task: IPublicationTask,
        progress: IDocumentLayoutProgress | null
    ): number {
        if (progress?.complete) {
            return progress.publishedPageCount;
        }
        if (task.reason === 'edit' && task.priorityAnchor != null && !task.didDeliverAnchor && !task.hasUncollectedAnchor) {
            return task.nextPageIndex;
        }
        return Math.max(progress?.publishedPageCount ?? 0, this._skeleton.getPaginatedBatchEnd(task.generation));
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
            const pages = this._skeleton.getSkeletonData()?.pages;
            if (pages != null) {
                const limit = Math.min(pages.length, publishedPageCount);
                for (let index = 0; index < limit; index++) {
                    if (pages[index].st > task.priorityAnchor) {
                        return Math.max(0, index - 1);
                    }
                }
            }
        }
        return publishedPageCount - 1;
    }

    private _resetTaskForPaginationRevision(task: IPublicationTask, nextRevision: number): void {
        task.paginationRevision = nextRevision;
        task.nextPageIndex = 0;
        task.queryablePageCount = 0;
        task.hasUncollectedPublish = false;
        task.hasUncollectedAnchor = false;
        task.didDeliverAnchor = false;
        task.pendingAnchorPageIndex = null;
        if (task.mode === 'paginated') {
            this._deliveredPaginatedPageCount = 0;
        } else {
            this._continuousInvalidatedOffset = 0;
        }
        this._publishReferenceLayout = true;
        this._publishedHeaderPages.clear();
        this._publishedFooterPages.clear();
    }

    private _recordEngineProgress(task: IPublicationTask, progress: IDocumentLayoutProgress): IDocumentLayoutProgress {
        if (!task.open || task.generation !== progress.generation || progress.cancelled) {
            return this._createCancelledProgress(progress.generation, progress);
        }
        const nextRevision = progress.paginationRevision ?? 0;
        if (nextRevision < task.paginationRevision) {
            return this._createCancelledProgress(progress.generation, progress);
        }
        if (nextRevision > task.paginationRevision) {
            this._resetTaskForPaginationRevision(task, nextRevision);
        }
        if (task.mode === 'paginated' && progress.complete) {
            // The engine advanced its complete baseline before all batches were delivered.
            // Clear the completed-delivery marker until this generation finishes draining.
            this._completedPaginatedLayout = undefined;
        }
        task.latestProgress = { ...progress };
        if (progress.didPublish) {
            task.hasUncollectedPublish = true;
        }
        if (progress.didPublishAnchor && !task.didDeliverAnchor) {
            task.hasUncollectedAnchor = true;
            if (task.mode === 'paginated' && task.pendingAnchorPageIndex == null) {
                task.pendingAnchorPageIndex = this._resolveEditAnchorPageIndex(task, progress.publishedPageCount);
            }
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

    private _collect(
        task: IPublicationTask,
        materializedPageRange: IDocumentLayoutPageRange | undefined,
        resolvedLimits: IResolvedPublicationLimits,
        hasExplicitLimits: boolean
    ): IDocumentLayoutStepResult {
        const progress = task.latestProgress;
        if (progress == null || progress.cancelled || !task.open || task.generation !== progress.generation) {
            return this._rejectStalePublication(task.generation, progress ?? undefined);
        }
        if (progress.mode === 'continuous') {
            return this._collectContinuous(task, progress);
        }
        return this._collectPaginated(task, progress, materializedPageRange, resolvedLimits, hasExplicitLimits);
    }

    private _collectContinuous(
        task: IPublicationTask,
        baseProgress: IDocumentLayoutProgress
    ): IDocumentLayoutStepResult {
        if (!task.hasUncollectedPublish) {
            return {
                progress: this._formatSessionProgress(task, baseProgress),
                publication: null,
            };
        }
        const skeletonData = this._requireSkeletonData();
        const page = skeletonData.pages[0];
        if (page == null) {
            throw new Error('Continuous document layout reported a publication without a logical page.');
        }
        const resources = this._collectResourcePublication(skeletonData, baseProgress.complete);
        const { block, snapshot } = serializeDocumentSkeletonContinuousBlock(
            page,
            this._continuousPageSnapshot,
            true,
            {
                base: this._continuousEditBase,
                invalidatedOffset: this._continuousInvalidatedOffset,
                trackBaseline: this._layoutVersion != null,
                complete: baseProgress.complete,
                captureFrom: this._completedContinuousLayout ?? this._acknowledgedContinuousLayout,
                stableThrough: baseProgress.complete ? undefined : baseProgress.stableLaidOutThrough,
            }
        );
        if (baseProgress.complete) {
            task.open = false;
            const version = this._layoutVersion;
            this._completedDecorations = this._decorations;
            this._completedContinuousLayout = version != null && snapshot.baselineSections != null && snapshot.tables != null
                ? { version, height: snapshot.height, sections: snapshot.baselineSections, tables: snapshot.tables }
                : undefined;
            if (this._completedContinuousLayout != null) {
                block.completedLayoutVersion = this._completedContinuousLayout.version;
            }
        }
        const publicationRevision = Math.max(baseProgress.publicationRevision, task.lastPublicationRevision + 1);
        const didPublishAnchor = task.hasUncollectedAnchor && !task.didDeliverAnchor;
        task.lastPublicationRevision = publicationRevision;
        task.queryablePageCount = Math.max(task.queryablePageCount, baseProgress.publishedPageCount);
        task.hasUncollectedPublish = false;
        if (didPublishAnchor) {
            task.hasUncollectedAnchor = false;
            task.didDeliverAnchor = true;
        }
        this._continuousEditBase = undefined;
        this._continuousPageSnapshot = baseProgress.complete ? null : snapshot;
        this._continuousInvalidatedOffset = undefined;
        return {
            progress: {
                ...baseProgress,
                publicationRevision,
                didPublish: true,
                didPublishAnchor,
            },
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

    private _collectPaginated(
        task: IPublicationTask,
        initialProgress: IDocumentLayoutProgress,
        materializedPageRange: IDocumentLayoutPageRange | undefined,
        resolvedLimits: IResolvedPublicationLimits,
        hasExplicitLimits: boolean
    ): IDocumentLayoutStepResult {
        let progress = initialProgress;
        const availablePageCount = this._getAvailablePaginatedPageCount(task, progress);
        if (!progress.complete && !task.hasUncollectedAnchor && availablePageCount <= task.nextPageIndex) {
            return {
                progress: this._formatSessionProgress(task, progress),
                publication: null,
            };
        }

        let targetEndPageIndex = progress.publishedPageCount;
        if (!progress.complete && !task.hasUncollectedAnchor) {
            const batchEnd = this._getPageBatchEnd(
                task.nextPageIndex,
                availablePageCount,
                materializedPageRange,
                resolvedLimits
            );
            const drained = this._drainEngineToPageCount(task, progress, batchEnd);
            if (drained.cancelled) {
                return this._rejectStalePublication(task.generation, drained);
            }
            if ((drained.paginationRevision ?? 0) !== (progress.paginationRevision ?? 0)) {
                return this._collectPaginated(
                    task,
                    task.latestProgress ?? drained,
                    materializedPageRange,
                    resolvedLimits,
                    hasExplicitLimits
                );
            }
            progress = task.latestProgress ?? drained;
            targetEndPageIndex = progress.complete || task.hasUncollectedAnchor
                ? progress.publishedPageCount
                : Math.min(progress.publishedPageCount, batchEnd);
            if (!progress.complete && !task.hasUncollectedAnchor && targetEndPageIndex <= task.nextPageIndex) {
                return {
                    progress: this._formatSessionProgress(task, progress),
                    publication: null,
                };
            }
        }

        if (this._reconcilePaginatedPrefix && progress.complete) {
            // A cancelled or dropped generation can leave Main displaying an older prefix.
            // Reset only the replay cursor; already-delivered pages stay queryable in this revision.
            task.nextPageIndex = 0;
            this._deliveredPaginatedPageCount = 0;
            this._reconcilePaginatedPrefix = false;
        }

        return this._emitPaginatedBatch(
            task,
            progress,
            targetEndPageIndex,
            materializedPageRange,
            resolvedLimits,
            hasExplicitLimits
        );
    }

    private _drainEngineToPageCount(
        task: IPublicationTask,
        initialProgress: IDocumentLayoutProgress,
        targetPageCount: number
    ): IDocumentLayoutProgress {
        let progress = initialProgress;
        while (progress.publishedPageCount < targetPageCount) {
            const next = this._recordEngineProgress(task, this._skeleton.publishIncrementalLayoutBacklog(task.generation));
            if (next.cancelled || (next.paginationRevision ?? 0) !== (progress.paginationRevision ?? 0)) {
                return next;
            }
            if (!next.didPublish || next.publishedPageCount <= progress.publishedPageCount) {
                return progress;
            }
            progress = task.latestProgress ?? next;
        }
        return progress;
    }

    private _getPageBatchEnd(
        start: number,
        end: number,
        range: IDocumentLayoutPageRange | undefined,
        limits: IResolvedPublicationLimits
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

    private _evaluatePaginatedPage(
        index: number,
        page: IDocumentSkeletonPage,
        protectedPage: boolean,
        inReusedTail: boolean
    ): {
        digest?: IPaginatedPageDigest;
        retainDigest?: boolean;
        reuse?: Pick<IDocumentLayoutPageReuse, 'offsetDelta' | 'publicationRevision'>;
    } {
        if (!this._paginatedResult) {
            return {};
        }
        const start = page.st;
        const retainDigest = canRetainPageDigest(page);
        const previous = this._paginatedEditBase?.pages[index];
        // The exact entry ties the object to the same page index in Main's
        // acknowledged baseline, even if another generation was dropped.
        const unchanged = inReusedTail && !protectedPage && retainDigest &&
            previous != null && this._stablePageDigests.get(page) === previous;
        const digest = unchanged ? previous.digest : hashDocumentSkeletonPageGeometry(page);
        const reuse = protectedPage ? undefined : this._evaluatePaginatedPageReuse(index, start, digest);
        return {
            digest: { start, digest },
            retainDigest,
            reuse,
        };
    }

    private _appendReusedPage(
        reusedPages: IDocumentLayoutPageReuse[],
        index: number,
        reuse: Pick<IDocumentLayoutPageReuse, 'offsetDelta' | 'publicationRevision'>
    ): void {
        const last = reusedPages[reusedPages.length - 1];
        if (last?.end === index && last.offsetDelta === reuse.offsetDelta && last.publicationRevision === reuse.publicationRevision) {
            last.end++;
            return;
        }
        reusedPages.push({ start: index, end: index + 1, ...reuse });
    }

    private _isProtectedPage(index: number): boolean {
        const range = this._protectedPageRange;
        return range != null && index >= range.startPageIndex && index <= range.endPageIndex;
    }

    private _shouldMaterializePage(index: number, range: IDocumentLayoutPageRange | undefined): boolean {
        return this._isProtectedPage(index) || range == null ||
            (index >= range.startPageIndex && index <= range.endPageIndex);
    }

    private _canCheckPaginatedReuse(protectedPage: boolean): boolean {
        return !protectedPage && this._paginatedEditBase != null && this._paginatedResult != null;
    }

    private _isPageQuotaReached(
        pageCount: number,
        materializedCount: number,
        materialize: boolean,
        totalLimit: number,
        materializedLimit: number
    ): boolean {
        return pageCount >= totalLimit || (materialize && materializedCount >= materializedLimit);
    }

    private _getEditCompletionLimits(
        progress: IDocumentLayoutProgress,
        anchorPageIndex: number | null,
        hasExplicitLimits: boolean
    ): IEditCompletionLimits {
        const canYield = Boolean(progress.complete && this._paginatedEditBase && (anchorPageIndex == null || hasExplicitLimits));
        const deadline = canYield ? Tools.now() + EDIT_COMPLETION_BUDGET_MS : null;
        return {
            reusedTailStart: progress.complete && progress.paginationRevision === 0
                ? progress.reusedTailStart ?? Number.POSITIVE_INFINITY
                : Number.POSITIVE_INFINITY,
            shouldYield: () => deadline != null && Tools.now() >= deadline,
        };
    }

    private _serializePaginatedPageRange(
        skeletonData: IDocumentSkeletonCached,
        startPageIndex: number,
        maxEndPageIndex: number,
        anchorPageIndex: number | null,
        materializedPageRange: IDocumentLayoutPageRange | undefined,
        limits: IResolvedPublicationLimits | null,
        completion: IEditCompletionLimits
    ): {
        pages: IDocumentLayoutPagePublication[];
        reusedPages: IDocumentLayoutPageReuse[];
        endPageIndex: number;
    } {
        const pages: IDocumentLayoutPagePublication[] = [];
        const reusedPages: IDocumentLayoutPageReuse[] = [];
        const totalLimit = limits?.maxPlaceholderPages ?? Number.POSITIVE_INFINITY;
        const materializedLimit = limits?.maxMaterializedPages ?? Number.POSITIVE_INFINITY;
        let materializedCount = 0;
        let endPageIndex = startPageIndex;

        while (endPageIndex < maxEndPageIndex) {
            // Reuse consumes no payload quota. Yield between pages but always
            // advance the delivery cursor, even if one page exceeds the budget.
            if (endPageIndex > startPageIndex && completion.shouldYield()) {
                break;
            }
            const index = endPageIndex;
            const protectedPage = this._isProtectedPage(index);
            const materialize = this._shouldMaterializePage(index, materializedPageRange) || index === anchorPageIndex;
            const quotaReached = this._isPageQuotaReached(pages.length, materializedCount, materialize, totalLimit, materializedLimit);
            if (quotaReached && !this._canCheckPaginatedReuse(protectedPage)) {
                break;
            }

            const page = skeletonData.pages[index];
            const inReusedTail = index >= completion.reusedTailStart && index !== anchorPageIndex;
            const evaluation = this._evaluatePaginatedPage(index, page, protectedPage, inReusedTail);
            // Keep the digest of the last delivered page until this page can be included.
            if (quotaReached && evaluation.reuse == null) {
                break;
            }
            if (this._paginatedResult && evaluation.digest != null) {
                this._paginatedResult.pages[index] = evaluation.digest;
                if (evaluation.retainDigest) {
                    this._stablePageDigests.set(page, evaluation.digest);
                }
            }

            if (evaluation.reuse == null) {
                // A protected page needs complete geometry for Main's continuation
                // check, even when its acknowledged baseline contains a placeholder.
                pages.push({
                    pageIndex: index,
                    page: materialize ? serializeDocumentSkeletonPage(page, true) : compactPaginatedPage(page),
                });
                if (materialize) {
                    materializedCount++;
                }
                endPageIndex++;
            } else {
                this._appendReusedPage(reusedPages, index, evaluation.reuse);
                endPageIndex++;
            }
        }

        return { pages, reusedPages, endPageIndex };
    }

    private _commitPaginatedBatchState(
        task: IPublicationTask,
        startPageIndex: number,
        endPageIndex: number,
        publicationRevision: number,
        anchorPageIndex: number | null,
        didPublishAnchor: boolean,
        complete: boolean,
        totalPageCount: number
    ): void {
        for (let index = startPageIndex; index < endPageIndex; index++) {
            this._deliveredPageRevisions.set(index, publicationRevision);
        }
        task.lastPublicationRevision = publicationRevision;
        task.nextPageIndex = endPageIndex;
        task.queryablePageCount = Math.max(task.queryablePageCount, endPageIndex);
        this._deliveredPaginatedPageCount = Math.max(this._deliveredPaginatedPageCount, endPageIndex);
        task.hasUncollectedPublish = false;
        if (didPublishAnchor) {
            task.didDeliverAnchor = true;
            task.hasUncollectedAnchor = false;
            task.pendingAnchorPageIndex = null;
        } else if (anchorPageIndex != null) {
            task.pendingAnchorPageIndex = anchorPageIndex;
        }
        if (!complete) {
            return;
        }
        task.open = false;
        task.pendingAnchorPageIndex = null;
        const result = this._paginatedResult;
        if (result) {
            result.pages.length = totalPageCount;
        }
        this._completedReview = this._review?.document;
        this._completedDecorations = this._decorations;
        this._completedPaginatedLayout = result && Array.from(result.pages).every((page) => page != null)
            ? result
            : undefined;
    }

    private _collectPageReferences(
        skeletonData: IDocumentSkeletonCached,
        task: IPublicationTask,
        startPageIndex: number,
        endPageIndex: number,
        complete: boolean
    ): {
        referenceLayout: ReturnType<typeof diffReferenceLayout> | null | undefined;
        pageReferences: IDocumentPageReferenceResult[];
    } {
        let referenceLayout: ReturnType<typeof diffReferenceLayout> | null | undefined;
        if (this._publishReferenceLayout) {
            referenceLayout = task.paginationRevision > 0
                ? diffReferenceLayout(this._viewModel.getSnapshot(), this._skeleton.getLayoutSnapshot()) ?? null
                : null;
            this._publishReferenceLayout = false;
        }
        const pageReferences: IDocumentPageReferenceResult[] = [];
        if (this._readPageReferences && task.paginationRevision === 0 && !complete) {
            for (let index = startPageIndex; index < endPageIndex; index++) {
                const page = skeletonData.pages[index];
                const results = this._readPageReferences({
                    start: page.st,
                    end: page.ed,
                    number: page.pageNumber,
                    label: formatNoteNumber(page.pageNumber, page.pageNumberFormat),
                });
                for (const result of results) {
                    pageReferences.push(result);
                }
            }
        }
        return { referenceLayout, pageReferences };
    }

    private _emitPaginatedBatch(
        task: IPublicationTask,
        baseProgress: IDocumentLayoutProgress,
        maxEndPageIndex: number,
        materializedPageRange: IDocumentLayoutPageRange | undefined,
        resolvedLimits: IResolvedPublicationLimits,
        hasExplicitLimits: boolean
    ): IDocumentLayoutStepResult {
        const skeletonData = this._requireSkeletonData();
        const anchorPageIndex = task.hasUncollectedAnchor && !task.didDeliverAnchor
            ? (task.pendingAnchorPageIndex ?? this._resolveEditAnchorPageIndex(task, maxEndPageIndex))
            : null;
        const startPageIndex = anchorPageIndex != null
            ? Math.min(task.nextPageIndex, anchorPageIndex)
            : task.nextPageIndex;
        const batchEndBound = !hasExplicitLimits && baseProgress.complete && anchorPageIndex != null
            ? Math.min(maxEndPageIndex, Math.max(task.nextPageIndex, anchorPageIndex + 1))
            : maxEndPageIndex;
        const batchLimits = !hasExplicitLimits && !baseProgress.complete && task.hasUncollectedAnchor && !task.didDeliverAnchor
            ? null
            : resolvedLimits;

        const { pages, reusedPages, endPageIndex } = this._serializePaginatedPageRange(
            skeletonData,
            startPageIndex,
            batchEndBound,
            anchorPageIndex,
            materializedPageRange,
            batchLimits,
            this._getEditCompletionLimits(baseProgress, anchorPageIndex, hasExplicitLimits)
        );

        const deliveredAnchorNow = anchorPageIndex == null || endPageIndex > anchorPageIndex;
        const didPublishAnchor = task.hasUncollectedAnchor && !task.didDeliverAnchor && deliveredAnchorNow;
        const anchorReady = task.hasUncollectedAnchor && !didPublishAnchor ? false : baseProgress.anchorReady;
        const complete = baseProgress.complete && endPageIndex >= maxEndPageIndex;
        const publicationRevision = Math.max(baseProgress.publicationRevision, task.lastPublicationRevision + 1);

        const progress: IDocumentLayoutProgress = {
            ...baseProgress,
            publicationRevision,
            didPublish: true,
            didPublishAnchor,
            anchorReady,
            publishedPageCount: endPageIndex,
            paginationPhase: complete ? undefined : 'publishing',
            complete,
        };
        this._commitPaginatedBatchState(
            task,
            startPageIndex,
            endPageIndex,
            publicationRevision,
            anchorPageIndex,
            didPublishAnchor,
            complete,
            progress.pageCount
        );

        const resources = this._collectResourcePublication(skeletonData, complete);
        const { referenceLayout, pageReferences } = this._collectPageReferences(
            skeletonData,
            task,
            startPageIndex,
            endPageIndex,
            complete
        );
        const offsets = this._review?.layouts.get('')?.offsets;
        const through = (index: number) => offsets?.[index + 1] == null ? index : offsets[index + 1] - 1;
        return {
            progress: offsets
                ? {
                    ...progress,
                    laidOutThrough: through(progress.laidOutThrough),
                    stableLaidOutThrough: through(progress.stableLaidOutThrough),
                }
                : progress,
            publication: this._buildPaginatedPublication(
                skeletonData,
                pages,
                reusedPages,
                resources,
                referenceLayout,
                pageReferences,
                complete
            ),
        };
    }

    private _buildPaginatedPublication(
        skeletonData: IDocumentSkeletonCached,
        pages: IDocumentLayoutPagePublication[],
        reusedPages: IDocumentLayoutPageReuse[],
        resources: IDocumentLayoutResourcePublication,
        referenceLayout: ReturnType<typeof diffReferenceLayout> | null | undefined,
        pageReferences: IDocumentPageReferenceResult[],
        complete: boolean
    ): IDocumentLayoutGeometryPublication {
        const publication: IDocumentLayoutGeometryPublication = {
            kind: 'page',
            ...(this._review ? { review: true } : {}),
            referenceLayout,
            left: skeletonData.left,
            top: skeletonData.top,
            st: skeletonData.st,
            pages,
            resources,
        };
        if (reusedPages.length > 0) {
            publication.baseLayoutVersion = this._paginatedEditBase!.version;
            publication.reusedPages = reusedPages;
        }
        if (complete && this._completedPaginatedLayout) {
            publication.completedLayoutVersion = this._completedPaginatedLayout.version;
        }
        if (pageReferences.length > 0) {
            publication.pageReferences = pageReferences;
        }
        if (skeletonData.ed != null) {
            publication.ed = skeletonData.ed;
        }
        return publication;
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

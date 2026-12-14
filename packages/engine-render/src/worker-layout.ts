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
import { Disposable, DisposableCollection, DocumentDataModel } from '@univerjs/core';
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
    getReviewDisplayOffset,
    getReviewEditAnchor,
    projectDocumentRevisionSnapshot,
    setDocumentReviewFilter,
    setDocumentReviewView,
    setDocumentRevisionAppearance,
} from './components/docs/layout/revision-layout-projection';
import { DocumentViewModel } from './components/docs/view-model/document-view-model';

const MAX_PAGES_PER_PUBLICATION = 4;

interface IPaginatedBaseline {
    version: string;
    pages: Array<{ start: number; digest: string }>;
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
    private _lastPublishedPageCount = 0;
    private _readPageReferences?: DocumentPageReferenceReader;
    private _paginationRevision = 0;
    private _publishReferenceLayout = false;
    private _layoutReason: DocumentLayoutReason = 'initial';
    private _didPublishEditAnchor = false;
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
    private _pendingPaginatedCompletion: IDocumentLayoutProgress | null = null;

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
        const before = this._completedDecorations;
        const after = options.decorationPresentations;
        if (options.reason !== 'edit' || (!before?.length && !after?.length)) return options;
        const previous = new Map(before?.map((item) => [item.id, item]));
        const changed = new Set<string>();
        for (const item of after ?? []) {
            const old = previous.get(item.id);
            previous.delete(item.id);
            if (old && old.segmentId === item.segmentId && old.active === item.active && old.show === item.show) continue;
            if (old?.segmentId || item.segmentId) return { ...options, anchor: 0, invalidation: undefined };
            changed.add(item.id);
        }
        for (const item of previous.values()) {
            if (item.segmentId) return { ...options, anchor: 0, invalidation: undefined };
            changed.add(item.id);
        }
        if (!changed.size) return options;
        const edit = options.invalidation;
        if (!edit) return { ...options, anchor: 0 };
        // Presentation ranges are already projected. Expand both ends by the
        // same suffix so the incremental layout retains the actual edit delta.
        let { oldStart, newEnd } = edit;
        for (const decoration of this._viewModel.getSnapshot().body?.customDecorations ?? []) {
            if (!changed.has(decoration.id)) continue;
            oldStart = Math.min(oldStart, decoration.startIndex);
            newEnd = Math.max(newEnd, decoration.endIndex + 1);
        }
        const invalidation = { ...edit, oldStart, newEnd, oldEnd: edit.oldEnd + (newEnd - edit.newEnd) };
        return { ...options, anchor: oldStart, invalidation };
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
        this._lastPublishedPageCount = 0;
        this._layoutReason = options?.reason ?? 'initial';
        this._paginationRevision = 0;
        this._publishReferenceLayout = true;
        this._didPublishEditAnchor = false;
        this._publishedHeaderPages.clear();
        this._publishedFooterPages.clear();
        this._resetPublishedResources = true;
        this._pendingPaginatedCompletion = null;
        this._protectedPageRange = options?.protectedPageRange;
        // Only a completed result acknowledged by Main can seed a new generation.
        const acknowledgedVersion = options?.acknowledgedLayoutVersion ?? options?.appliedLayoutVersion;
        if (this._completedPaginatedLayout?.version === acknowledgedVersion) {
            this._acknowledgedPaginatedLayout = this._completedPaginatedLayout;
        }
        this._paginatedEditBase = this._layoutReason === 'edit' && this._acknowledgedPaginatedLayout?.version === options?.appliedLayoutVersion
            ? this._acknowledgedPaginatedLayout
            : undefined;
        this._deliveredPageRevisions.clear();
        this._layoutVersion = options?.layoutVersion ?? options?.continuousLayoutVersion;
        this._reconcilePaginatedPrefix = !!this._layoutVersion && this._layoutReason === 'edit' &&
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
        this._continuousEditBase = this._layoutReason === 'edit' && base?.version === options?.appliedLayoutVersion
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
        this._readPageReferences = progress?.mode === 'paginated' && this._layoutReason === 'edit'
            ? getDocumentReferenceLayoutResolver(this._viewModel.getDataModel())?.createPageReader?.(this._viewModel.getSnapshot(), previous)
            : undefined;
        if (progress?.mode === 'paginated') {
            if (this._layoutVersion) {
                this._paginatedResult = { version: this._layoutVersion, pages: this._paginatedEditBase?.pages.slice() ?? [] };
            }
            this._completedContinuousLayout = undefined;
            this._acknowledgedContinuousLayout = undefined;
            this._continuousEditBase = undefined;
        }
        this._lastPublishedPageCount = progress?.mode === 'paginated'
            ? progress.publishedPageCount
            : 0;
        return generation;
    }

    step(
        generation: number,
        budgetMs = 8,
        maxWorkUnits = Number.POSITIVE_INFINITY,
        materializedPageRange?: IDocumentLayoutPageRange
    ): IDocumentLayoutStepResult {
        if (this._pendingPaginatedCompletion?.generation === generation) {
            return this._publishPaginatedCompletionBacklog(materializedPageRange);
        }
        return this._collectPublications(
            this._skeleton.stepIncrementalLayout(generation, budgetMs, maxWorkUnits),
            materializedPageRange
        );
    }

    publishBacklog(generation: number, materializedPageRange?: IDocumentLayoutPageRange): IDocumentLayoutStepResult {
        if (this._pendingPaginatedCompletion?.generation === generation) {
            return this._publishPaginatedCompletionBacklog(materializedPageRange);
        }
        return this._collectPublications(this._skeleton.publishIncrementalLayoutBacklog(generation), materializedPageRange);
    }

    getPage(pageIndex: number): IDocumentLayoutPagePublication | null {
        const progress = this.getProgress();
        if (progress?.mode === 'paginated' && !progress.complete && pageIndex >= progress.publishedPageCount) return null;
        const page = this._skeleton.getSkeletonData()?.pages[pageIndex];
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
        let high = pages.length - 1;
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
        if (generation == null || this._pendingPaginatedCompletion?.generation === generation) {
            this._pendingPaginatedCompletion = null;
        }
        if (generation == null || this._skeleton.getLayoutProgress()?.generation === generation) {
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
        this._lastPublishedPageCount = 0;
        this._continuousPageSnapshot = null;
        this._pendingPaginatedCompletion = null;
    }

    getProgress(): Nullable<IDocumentLayoutProgress> {
        return this._skeleton.getLayoutProgress();
    }

    static hydratePage(
        publication: IDocumentLayoutPagePublication,
        snapshot?: ReturnType<DocumentDataModel['getSnapshot']>
    ): IDocumentSkeletonPage {
        return hydrateDocumentSkeletonPage(publication.page, undefined, snapshot);
    }

    override dispose(): void {
        this._completedContinuousLayout = undefined;
        this._acknowledgedContinuousLayout = undefined;
        this._continuousEditBase = undefined;
        this._continuousPageSnapshot = null;
        this._completedPaginatedLayout = undefined;
        this._acknowledgedPaginatedLayout = undefined;
        this._paginatedEditBase = undefined;
        this._paginatedResult = undefined;
        this._decorationInterceptors?.dispose();
        this._skeleton.dispose();
        this._reviewResources?.dispose();
        this._review = undefined;
        this._completedReview = undefined;
        this._completedDecorations = undefined;
        this._decorations = undefined;
        super.dispose();
    }

    private _collectPublications(initialProgress: IDocumentLayoutProgress, materializedPageRange?: IDocumentLayoutPageRange): IDocumentLayoutStepResult {
        let progress = initialProgress;
        // A total-page field can restart pagination within the same generation.
        if ((progress.paginationRevision ?? 0) !== this._paginationRevision) {
            this._paginationRevision = progress.paginationRevision ?? 0;
            if (progress.mode === 'continuous') {
                this._continuousInvalidatedOffset = 0;
            }
            this._lastPublishedPageCount = 0;
            this._publishReferenceLayout = true;
            this._publishedHeaderPages.clear();
            this._publishedFooterPages.clear();
            this._didPublishEditAnchor = false;
        }
        if (!progress.didPublish) {
            return { progress, publication: null };
        }

        // The transport already accepts multiple pages. Drain only computed,
        // stable pages so a long document does not require one visual frame per
        // page. Keep the priority-anchor publication separate and bound hydration.
        while (progress.mode === 'paginated' && !progress.complete && !progress.didPublishAnchor &&
            progress.publishedPageCount < Math.min(this._lastPublishedPageCount + MAX_PAGES_PER_PUBLICATION, progress.pageCount - 1)) {
            const next = this._skeleton.publishIncrementalLayoutBacklog(progress.generation);
            if (!next.didPublish || next.cancelled) {
                break;
            }
            if (next.paginationRevision !== progress.paginationRevision) {
                return this._collectPublications(next, materializedPageRange);
            }
            const previousPageCount = progress.publishedPageCount;
            progress = next;
            if (progress.publishedPageCount <= previousPageCount) {
                break;
            }
        }

        if (this._reconcilePaginatedPrefix && progress.complete && progress.mode === 'paginated') {
            // A cancelled or dropped generation can leave Main displaying an older prefix.
            this._lastPublishedPageCount = 0;
            this._reconcilePaginatedPrefix = false;
        }
        if (
            progress.complete &&
            progress.mode === 'paginated' &&
            progress.publishedPageCount > this._lastPublishedPageCount + 1
        ) {
            this._pendingPaginatedCompletion = progress;
            return this._publishPaginatedCompletionBacklog(materializedPageRange);
        }

        return this._collectPublication(progress, materializedPageRange);
    }

    private _publishPaginatedCompletionBacklog(materializedPageRange?: IDocumentLayoutPageRange): IDocumentLayoutStepResult {
        const completion = this._pendingPaginatedCompletion;
        if (completion == null) {
            throw new Error('Document layout has no paginated completion backlog.');
        }
        const skeletonData = this._skeleton.getSkeletonData();
        if (skeletonData == null) {
            throw new Error('Document layout reported a publication without skeleton data.');
        }
        const pagePayloadLimit = completion.didPublishAnchor && !this._didPublishEditAnchor
            ? 1
            : MAX_PAGES_PER_PUBLICATION;
        return this._collectPaginatedPublication(skeletonData, completion, materializedPageRange, pagePayloadLimit);
    }

    private _indexPaginatedPage(
        index: number,
        page: IDocumentSkeletonPage
    ): Pick<IDocumentLayoutPageReuse, 'offsetDelta' | 'publicationRevision'> | undefined {
        const result = this._paginatedResult;
        if (!result) return undefined;
        const start = page.st;
        const digest = hashDocumentSkeletonPageGeometry(page);
        const previous = this._paginatedEditBase?.pages[index];
        const staged = result.pages[index];
        const revision = this._deliveredPageRevisions.get(index);
        let reuse: Pick<IDocumentLayoutPageReuse, 'offsetDelta' | 'publicationRevision'> | undefined;
        if (previous?.digest === digest) {
            reuse = { offsetDelta: start - previous.start };
        } else if (this._paginatedEditBase && revision != null && staged?.digest === digest) {
            reuse = { offsetDelta: start - staged.start, publicationRevision: revision };
        }
        result.pages[index] = { start, digest };
        return reuse;
    }

    private _isProtectedPage(index: number): boolean {
        const range = this._protectedPageRange;
        return range != null && index >= range.startPageIndex && index <= range.endPageIndex;
    }

    private _collectPublication(progress: IDocumentLayoutProgress, materializedPageRange?: IDocumentLayoutPageRange): IDocumentLayoutStepResult {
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
                this._completedDecorations = this._decorations;
                const version = this._layoutVersion;
                this._completedContinuousLayout = version != null && snapshot.baselineSections != null && snapshot.tables != null
                    ? { version, height: snapshot.height, sections: snapshot.baselineSections, tables: snapshot.tables }
                    : undefined;
                if (this._completedContinuousLayout != null) {
                    block.completedLayoutVersion = this._completedContinuousLayout.version;
                }
            }
            this._continuousEditBase = undefined;
            this._continuousPageSnapshot = progress.complete ? null : snapshot;
            this._continuousInvalidatedOffset = undefined;
            return {
                progress,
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

        return this._collectPaginatedPublication(skeletonData, progress, materializedPageRange);
    }

    private _collectPaginatedPublication(
        skeletonData: IDocumentSkeletonCached,
        baseProgress: IDocumentLayoutProgress,
        materializedPageRange?: IDocumentLayoutPageRange,
        pagePayloadLimit?: number
    ): IDocumentLayoutStepResult {
        const isCompletionBacklog = pagePayloadLimit != null;
        const didPublishAnchor = isCompletionBacklog
            ? baseProgress.didPublishAnchor && !this._didPublishEditAnchor
            : baseProgress.didPublishAnchor;
        const publishEditAnchor = this._layoutReason === 'edit' &&
            didPublishAnchor &&
            !this._didPublishEditAnchor;
        const maxEndPageIndex = baseProgress.publishedPageCount;
        const startPageIndex = !isCompletionBacklog && publishEditAnchor
            ? Math.min(this._lastPublishedPageCount, Math.max(0, maxEndPageIndex - 1))
            : this._lastPublishedPageCount;
        const pages: IDocumentLayoutPagePublication[] = [];
        const reusedPages: IDocumentLayoutPageReuse[] = [];
        const payloadLimit = pagePayloadLimit ?? Number.POSITIVE_INFINITY;
        let endPageIndex = startPageIndex;
        while (endPageIndex < maxEndPageIndex && pages.length < payloadLimit) {
            const index = endPageIndex;
            const page = skeletonData.pages[index];
            const reuse = this._indexPaginatedPage(index, page);
            const protectedPage = this._isProtectedPage(index);
            if (!reuse || protectedPage) {
                // A protected page needs complete geometry for Main's continuation
                // check, even when its acknowledged baseline contains a placeholder.
                const isEditAnchorPage = publishEditAnchor && (
                    pagePayloadLimit != null
                        ? pages.length === pagePayloadLimit - 1
                        : index === maxEndPageIndex - 1
                );
                const materialize = protectedPage || materializedPageRange == null ||
                    (index >= materializedPageRange.startPageIndex && index <= materializedPageRange.endPageIndex) ||
                    isEditAnchorPage;
                pages.push({
                    pageIndex: index,
                    page: materialize ? serializeDocumentSkeletonPage(page, true) : compactPaginatedPage(page),
                });
            } else {
                const last = reusedPages[reusedPages.length - 1];
                if (last?.end === index && last.offsetDelta === reuse.offsetDelta && last.publicationRevision === reuse.publicationRevision) {
                    last.end++;
                } else {
                    reusedPages.push({ start: index, end: index + 1, ...reuse });
                }
            }
            endPageIndex++;
        }

        const complete = isCompletionBacklog ? endPageIndex === maxEndPageIndex : baseProgress.complete;
        const progress: IDocumentLayoutProgress = isCompletionBacklog
            ? {
                ...baseProgress,
                publicationRevision: baseProgress.publicationRevision + endPageIndex,
                paginationPhase: complete ? undefined : 'publishing',
                didPublish: true,
                didPublishAnchor,
                publishedPageCount: endPageIndex,
                complete,
            }
            : baseProgress;
        if (isCompletionBacklog && complete) {
            this._pendingPaginatedCompletion = null;
        }
        for (let index = startPageIndex; index < endPageIndex; index++) {
            this._deliveredPageRevisions.set(index, progress.publicationRevision);
        }
        const resources = this._collectResourcePublication(skeletonData, progress.complete);

        if (progress.complete) {
            const result = this._paginatedResult;
            this._completedReview = this._review?.document;
            this._completedDecorations = this._decorations;
            if (result) result.pages.length = progress.pageCount;
            this._completedPaginatedLayout = result && Array.from(result.pages).every((page) => page != null) ? result : undefined;
        }
        this._lastPublishedPageCount = Math.max(this._lastPublishedPageCount, endPageIndex);
        this._didPublishEditAnchor ||= publishEditAnchor;
        const referenceLayout = this._publishReferenceLayout
            ? (this._paginationRevision > 0 ? diffReferenceLayout(this._viewModel.getSnapshot(), this._skeleton.getLayoutSnapshot()) : undefined) ?? null
            : undefined;
        this._publishReferenceLayout = false;
        const pageReferences: IDocumentPageReferenceResult[] = [];
        if (this._readPageReferences && this._paginationRevision === 0 && !progress.complete) {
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
            publication: {
                kind: 'page',
                ...(this._review ? { review: true } : {}),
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

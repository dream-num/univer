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

export interface IDocumentLayoutPublicationLimits {
    maxMaterializedPages?: number;
    /** Maximum total page payloads, including materialized pages and excluding reuse ranges. */
    maxPlaceholderPages?: number;
}

interface ICompletionPublicationLimits {
    maxMaterializedPages: number;
    maxPlaceholderPages: number;
    stopAfterQuota?: boolean;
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
 */
export class DocumentLayoutSession extends Disposable {
    private readonly _viewModel: DocumentViewModel;
    private readonly _skeleton: DocumentSkeleton;
    private _lastPublishedPageCount = 0;
    private _readPageReferences?: DocumentPageReferenceReader;
    private _paginationRevision = 0;
    private _publishReferenceLayout = false;
    private _layoutReason: DocumentLayoutReason = 'initial';
    private _layoutMode: DocumentLayoutMode = 'paginated';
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
        this._layoutMode = progress?.mode ?? 'paginated';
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
        materializedPageRange?: IDocumentLayoutPageRange,
        limits?: IDocumentLayoutPublicationLimits
    ): IDocumentLayoutStepResult {
        if (this._pendingPaginatedCompletion?.generation === generation) {
            return this._publishPaginatedCompletionBacklog(materializedPageRange, limits);
        }
        return this.collectPublication(this.advance(generation, budgetMs, maxWorkUnits), materializedPageRange, limits);
    }

    advance(generation: number, budgetMs = 8, maxWorkUnits = Number.POSITIVE_INFINITY): IDocumentLayoutProgress {
        return this._skeleton.stepIncrementalLayout(generation, budgetMs, maxWorkUnits);
    }

    /** Stop collecting slices when the next publication can unblock the viewport or fill a batch. */
    shouldPublishPaginatedBatch(
        progress: IDocumentLayoutProgress,
        range: IDocumentLayoutPageRange,
        limits: IDocumentLayoutPublicationLimits
    ): boolean {
        const stablePageCount = this._skeleton.getPaginatedBatchEnd(progress.generation);
        return stablePageCount > this._lastPublishedPageCount && (
            (this._lastPublishedPageCount <= range.endPageIndex && stablePageCount > range.startPageIndex) ||
            stablePageCount - this._lastPublishedPageCount >= (limits.maxPlaceholderPages ?? MAX_PAGES_PER_PUBLICATION)
        );
    }

    publishBacklog(
        generation: number,
        materializedPageRange?: IDocumentLayoutPageRange,
        limits?: IDocumentLayoutPublicationLimits
    ): IDocumentLayoutStepResult {
        if (this._pendingPaginatedCompletion?.generation === generation) {
            return this._publishPaginatedCompletionBacklog(materializedPageRange, limits);
        }
        return this.collectPublication(this._skeleton.publishIncrementalLayoutBacklog(generation), materializedPageRange, limits);
    }

    getPage(pageIndex: number): IDocumentLayoutPagePublication | null {
        if (this._layoutMode === 'paginated' && pageIndex >= this._lastPublishedPageCount) {
            return null;
        }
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
        this._viewModel.reset(dataModel);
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
        this._skeleton.dispose();
        super.dispose();
    }

    collectPublication(
        initialProgress: IDocumentLayoutProgress,
        materializedPageRange?: IDocumentLayoutPageRange,
        limits?: IDocumentLayoutPublicationLimits
    ): IDocumentLayoutStepResult {
        let progress = initialProgress;
        if (progress.cancelled) {
            return { progress, publication: null };
        }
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
        if (!progress.didPublish && (progress.mode !== 'paginated' || progress.publishedPageCount <= this._lastPublishedPageCount)) {
            return { progress, publication: null };
        }

        if (progress.mode === 'paginated' && !progress.didPublishAnchor && !progress.complete) {
            // A slice advances the engine's publication cursor independently of transport.
            // Drain the stable prefix without recomputing it or losing an earlier slice's pages.
            const stablePageCount = this._skeleton.getPaginatedBatchEnd(progress.generation);
            const batchEnd = this._getPageBatchEnd(stablePageCount, materializedPageRange, limits);
            while (progress.publishedPageCount < batchEnd) {
                const next = this._skeleton.publishIncrementalLayoutBacklog(progress.generation);
                if (!next.didPublish || next.cancelled || next.publishedPageCount <= progress.publishedPageCount) {
                    break;
                }
                if (next.paginationRevision !== progress.paginationRevision) {
                    return this.collectPublication(next, materializedPageRange, limits);
                }
                progress = next;
            }
            if (limits != null && !progress.complete && progress.publishedPageCount > batchEnd) {
                progress = { ...progress, publishedPageCount: batchEnd };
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
            return this._publishPaginatedCompletionBacklog(materializedPageRange, limits);
        }

        return this._collectPublication({ ...progress, didPublish: true }, materializedPageRange);
    }

    private _getPageBatchEnd(
        end: number,
        range: IDocumentLayoutPageRange | undefined,
        limits: IDocumentLayoutPublicationLimits | undefined
    ): number {
        const totalLimit = limits?.maxPlaceholderPages ?? MAX_PAGES_PER_PUBLICATION;
        const materializedLimit = limits?.maxMaterializedPages ?? MAX_PAGES_PER_PUBLICATION;
        let sent = 0;
        let materialized = 0;
        let index = this._lastPublishedPageCount;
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
        materializedPageRange?: IDocumentLayoutPageRange,
        limits?: IDocumentLayoutPublicationLimits
    ): IDocumentLayoutStepResult {
        const completion = this._pendingPaginatedCompletion;
        if (completion == null) {
            throw new Error('Document layout has no paginated completion backlog.');
        }
        const skeletonData = this._skeleton.getSkeletonData();
        if (skeletonData == null) {
            throw new Error('Document layout reported a publication without skeleton data.');
        }
        const publishAnchor = completion.didPublishAnchor && !this._didPublishEditAnchor;
        const completionLimits: ICompletionPublicationLimits = publishAnchor
            ? { ...ANCHOR_PUBLICATION_LIMITS, stopAfterQuota: true }
            : {
                maxMaterializedPages: limits?.maxMaterializedPages ?? MAX_PAGES_PER_PUBLICATION,
                maxPlaceholderPages: limits?.maxPlaceholderPages ?? MAX_PAGES_PER_PUBLICATION,
            };
        return this._collectPaginatedPublication(skeletonData, completion, materializedPageRange, completionLimits);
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
        completionLimits?: ICompletionPublicationLimits
    ): IDocumentLayoutStepResult {
        const isCompletionBacklog = completionLimits != null;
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
        const totalLimit = completionLimits?.maxPlaceholderPages ?? Number.POSITIVE_INFINITY;
        const materializedLimit = completionLimits?.maxMaterializedPages ?? Number.POSITIVE_INFINITY;
        const stopAfterQuota = completionLimits?.stopAfterQuota === true;
        const result = this._paginatedResult;
        let materializedCount = 0;
        let endPageIndex = startPageIndex;
        while (endPageIndex < maxEndPageIndex) {
            const index = endPageIndex;
            const protectedPage = this._isProtectedPage(index);
            const isEditAnchorPage = publishEditAnchor && (isCompletionBacklog || index === maxEndPageIndex - 1);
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

        const complete = isCompletionBacklog ? endPageIndex === maxEndPageIndex : baseProgress.complete;
        const progress: IDocumentLayoutProgress = isCompletionBacklog
            ? {
                ...baseProgress,
                publicationRevision: baseProgress.publicationRevision + endPageIndex,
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

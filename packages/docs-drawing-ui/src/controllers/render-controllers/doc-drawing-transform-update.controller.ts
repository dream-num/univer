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

import type {
    DocumentDataModel,
    ICommandInfo,
    IDisposable,
    IDocDrawingBase,
    IDrawingParam,
    IExecutionOptions,
    ITransformState,
} from '@univerjs/core';
import type { IRichTextEditingMutationParams } from '@univerjs/docs';
import type {
    BaseObject,
    DocumentSkeleton,
    IChangeObserverConfig,
    IDocsCustomBlockRenderViewport,
    IDocsTableRenderViewport,
    IDocumentLayoutProgress,
    IDocumentsConfig,
    IDocumentSkeletonCached,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonHeaderFooter,
    IDocumentSkeletonPage,
    IDocumentSkeletonRow,
    IDocumentSkeletonTable,
    IRenderContext,
    IRenderModule,
    Scene,
} from '@univerjs/engine-render';
import {
    AlignTypeH,
    AlignTypeV,
    BooleanNumber,
    Disposable,
    DrawingTypeEnum,
    fromEventSubject,
    ICommandService,
    Inject,
    IUniverInstanceService,
    LifecycleService,
    LifecycleStages,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    toDisposable,
    Tools,
} from '@univerjs/core';
import { DocSkeletonManagerService, RichTextEditingMutation } from '@univerjs/docs';
import { collectDocDrawings } from '@univerjs/docs-drawing';
import { IEditorService, SetDocZoomRatioOperation } from '@univerjs/docs-ui';
import { getDrawingShapeKeyByDrawingSearch, IDrawingManagerService } from '@univerjs/drawing';
import {
    Documents,
    DocumentSkeletonPageType,
    getDocsTableRenderViewport,
    getTableIdAndSliceIndex,
    hasDocumentReferenceLayout,
    Liquid,
    TRANSFORM_CHANGE_OBSERVABLE_TYPE,
} from '@univerjs/engine-render';
import { animationFrames, debounceTime, EMPTY, filter, map, merge, startWith, Subscription, switchMap, take } from 'rxjs';
import { DocDrawingGestureService } from '../../services/doc-drawing-gesture.service';
import { DocRefreshDrawingsService } from '../../services/doc-refresh-drawings.service';
import { getDocMutationAffectedDrawingIds } from './doc-drawing-mutation';

interface IDrawingParamsWithBehindText {
    unitId: string;
    subUnitId: string;
    drawingId: string;
    behindText: boolean;
    hidden?: boolean;
    selectable: boolean;
    transform: ITransformState;
    transforms: ITransformState[];
    customBlockRenderViewport?: Partial<Pick<IDocsCustomBlockRenderViewport, 'bleedLeft' | 'bleedWidth' | 'contentHeight' | 'contentWidth' | 'height' | 'pageContentWidth' | 'viewportHeight'>>;
    // The same drawing render in different place, like image in header and footer.
    // The default value is BooleanNumber.FALSE. if it's true, Please use transforms.
    isMultiTransform: BooleanNumber;
}

interface IDrawingClipBounds {
    left: number;
    top: number;
    width: number;
    height: number;
}

function mergePublishedDrawing(
    drawings: Record<string, IDrawingParamsWithBehindText>,
    next: IDrawingParamsWithBehindText
): void {
    const current = drawings[next.drawingId];
    if (current == null) {
        drawings[next.drawingId] = next;
        return;
    }

    if (next.selectable && !current.selectable) {
        current.selectable = true;
        current.transform = next.transform;
    }
    if (next.isMultiTransform === BooleanNumber.TRUE) {
        current.transforms.push(next.transform);
    }
}

interface IDrawingTransformStateWithClipBounds extends ITransformState {
    clipBounds?: IDrawingClipBounds;
    pageFieldContext?: IDocumentsConfig['pageFieldContext'];
}

type DrawingRefreshParam = Partial<IDrawingParam> & {
    behindText?: boolean;
    customBlockRenderViewport?: IDrawingParamsWithBehindText['customBlockRenderViewport'];
};

function isSameTransformValue(left: unknown, right: unknown): boolean {
    return left === right || JSON.stringify(left) === JSON.stringify(right);
}

export function shouldRefreshDocDrawingTransform(
    current: DrawingRefreshParam | null | undefined,
    next: DrawingRefreshParam
): boolean {
    if (!current || next.customBlockRenderViewport != null) {
        return true;
    }

    return !isSameTransformValue(current.transform, next.transform)
        || !isSameTransformValue(current.transforms, next.transforms)
        || current.isMultiTransform !== next.isMultiTransform
        || current.hidden !== next.hidden
        || current.behindText !== next.behindText
        || current.selectable !== next.selectable;
}

interface IDrawingPositionContext {
    unitId: string;
    page: IDocumentSkeletonPage | IDocumentSkeletonHeaderFooter;
    docsLeft: number;
    docsTop: number;
    pageOffsetLeft: number;
    pageOffsetTop: number;
    updateDrawingMap: Record<string, IDrawingParamsWithBehindText>;
    selectable: boolean;
    hostPage?: IDocumentSkeletonPage;
    clipOffset?: { left: number; top: number };
    overflowClipBounds?: IDrawingClipBounds;
}

/**
 * Overlay drawings do not participate in text layout. While their skeleton
 * anchor remains valid, use the latest model transform so drag/resize/front-
 * behind changes can paint immediately without rebuilding document pages.
 */
export function getDocsOverlayRuntimeDrawing(
    skeletonDrawing: Pick<IDocDrawingBase, 'docTransform' | 'layoutType'> & Partial<IDocDrawingBase>,
    currentDrawing: (Pick<IDocDrawingBase, 'docTransform' | 'layoutType'> & Partial<IDocDrawingBase>) | undefined,
    measuredSize?: { width: number; height: number }
): Pick<IDocDrawingBase, 'docTransform' | 'layoutType'> & Partial<IDocDrawingBase> {
    if (skeletonDrawing.layoutType === PositionedObjectLayoutType.WRAP_NONE &&
        currentDrawing?.layoutType === PositionedObjectLayoutType.WRAP_NONE) {
        return currentDrawing;
    }
    return measuredSize
        ? { ...skeletonDrawing, docTransform: { ...skeletonDrawing.docTransform, size: measuredSize } }
        : skeletonDrawing;
}

export type DocumentDrawingPublicationProgress = Pick<
    IDocumentLayoutProgress,
    'generation' | 'didPublish' | 'complete' | 'publishedPageCount' | 'reason' | 'didPublishAnchor' | 'didPublishEmbeddedGeometry'
>;

interface IDocumentDrawingPublicationNestedPage {
    notes?: Array<{ page: IDocumentDrawingPublicationNestedPage }>;
    skeDrawings: ReadonlyMap<string, unknown>;
    skeTables?: ReadonlyMap<string, {
        rows: Array<{ cells: IDocumentDrawingPublicationNestedPage[] }>;
    }>;
    skeColumnGroups?: ReadonlyMap<string, {
        columns: Array<{ page: IDocumentDrawingPublicationNestedPage }>;
    }>;
}

interface IDocumentDrawingPublicationPage extends IDocumentDrawingPublicationNestedPage {
    headerId: string;
    footerId: string;
    headerLayoutKey?: number | string;
    footerLayoutKey?: number | string;
    pageWidth: number;
}

interface IDocumentDrawingPublicationSkeletonData {
    pages: IDocumentDrawingPublicationPage[];
    skeHeaders: ReadonlyMap<string, ReadonlyMap<number | string, IDocumentDrawingPublicationNestedPage>>;
    skeFooters: ReadonlyMap<string, ReadonlyMap<number | string, IDocumentDrawingPublicationNestedPage>>;
}

export class DocDrawingPublicationTracker {
    private _generation = -1;
    private _publishedPageCount = 0;
    private _drawingOccurrenceCount = 0;

    reset(): void {
        this._generation = -1;
        this._publishedPageCount = 0;
        this._drawingOccurrenceCount = 0;
    }

    shouldRefresh(
        skeleton: {
            getSkeletonData: () => IDocumentDrawingPublicationSkeletonData | null | undefined | void;
        },
        progress: DocumentDrawingPublicationProgress
    ): boolean {
        if (!progress.didPublish && !progress.complete) {
            return false;
        }

        const isNewGeneration = progress.generation !== this._generation;
        if (isNewGeneration) {
            this._generation = progress.generation;
            this._publishedPageCount = 0;
            this._drawingOccurrenceCount = 0;
        }

        const skeletonData = skeleton.getSkeletonData();
        if (skeletonData == null) {
            return false;
        }

        const previousPublishedPageCount = this._publishedPageCount;
        const publishedPageCount = Math.min(progress.publishedPageCount, skeletonData.pages.length);
        this._publishedPageCount = Math.max(previousPublishedPageCount, publishedPageCount);

        const drawingOccurrenceCount = countPublishedDrawingOccurrences(skeletonData, publishedPageCount);
        const didDrawingOccurrencesChange = !(isNewGeneration && progress.reason === 'edit') &&
            drawingOccurrenceCount !== this._drawingOccurrenceCount;
        const didReplaceDrawingGeometry = progress.didPublishEmbeddedGeometry === true &&
            (drawingOccurrenceCount > 0 || this._drawingOccurrenceCount > 0);
        this._drawingOccurrenceCount = drawingOccurrenceCount;

        if (progress.complete || progress.didPublishAnchor || didDrawingOccurrencesChange || didReplaceDrawingGeometry) {
            return true;
        }
        if (isNewGeneration && progress.reason === 'edit') {
            return false;
        }

        return hasNewPublishedPageDrawings(skeletonData, previousPublishedPageCount, publishedPageCount);
    }
}

export function getDocsDrawingPageClipBounds(config: {
    docsLeft: number;
    docsTop: number;
    pageOffsetLeft: number;
    pageOffsetTop: number;
    clipOffsetLeft?: number;
    clipOffsetTop?: number;
    drawingLayoutType?: PositionedObjectLayoutType;
    overflowClipBounds?: IDrawingClipBounds;
    page: Pick<IDocumentSkeletonPage | IDocumentSkeletonHeaderFooter, 'pageWidth' | 'pageHeight'> &
        Partial<Pick<IDocumentSkeletonPage, 'type' | 'marginLeft' | 'marginTop'>>;
}): IDrawingClipBounds | undefined {
    const { docsLeft, docsTop, pageOffsetLeft, pageOffsetTop, clipOffsetLeft = 0, clipOffsetTop = 0, page } = config;
    if (
        page.type === DocumentSkeletonPageType.CELL &&
        config.drawingLayoutType === PositionedObjectLayoutType.WRAP_NONE &&
        config.overflowClipBounds != null
    ) {
        return config.overflowClipBounds;
    }
    const { pageWidth, pageHeight } = page;
    if (!Number.isFinite(pageWidth) || !Number.isFinite(pageHeight) || pageWidth <= 0 || pageHeight <= 0) {
        return;
    }

    // A cell clip covers its physical box, not the vertically aligned text origin passed to drawing layout.
    const cellInsetLeft = page.type === DocumentSkeletonPageType.CELL ? page.marginLeft ?? 0 : 0;
    const cellInsetTop = page.type === DocumentSkeletonPageType.CELL ? page.marginTop ?? 0 : 0;
    return {
        left: docsLeft + pageOffsetLeft + clipOffsetLeft - cellInsetLeft,
        top: docsTop + pageOffsetTop + clipOffsetTop - cellInsetTop,
        width: pageWidth,
        height: pageHeight,
    };
}

export function getDocsDrawingClipPage(config: {
    drawing: Pick<IDrawingParamsWithBehindText, 'behindText'> & {
        transform?: Pick<ITransformState, 'width' | 'height'>;
    };
    hostPage?: Pick<IDocumentSkeletonPage, 'pageWidth' | 'pageHeight'>;
    page: Pick<IDocumentSkeletonPage | IDocumentSkeletonHeaderFooter, 'pageWidth' | 'pageHeight'> &
        Partial<Pick<IDocumentSkeletonPage, 'type'>>;
}): Pick<IDocumentSkeletonPage | IDocumentSkeletonHeaderFooter, 'pageWidth' | 'pageHeight'> {
    const { drawing, hostPage, page } = config;
    if (hostPage && (page.type === DocumentSkeletonPageType.HEADER || page.type === DocumentSkeletonPageType.FOOTER)) {
        return hostPage;
    }
    if (hostPage == null || drawing.behindText !== true || drawing.transform == null) {
        return page;
    }

    const { width, height } = drawing.transform;
    if (width == null || height == null) {
        return page;
    }

    if (width > page.pageWidth || height > page.pageHeight) {
        return hostPage;
    }

    const widthRatio = width / hostPage.pageWidth;
    const heightRatio = height / hostPage.pageHeight;
    if (widthRatio >= 0.8 && heightRatio >= 0.8) {
        return hostPage;
    }

    return page;
}

export function getDocsPageRelativeDrawingLeft(config: {
    hostPage: Pick<IDocumentSkeletonPage, 'pageWidth'> & Partial<Pick<IDocumentSkeletonPage, 'marginLeft' | 'marginRight'>>;
    positionH: {
        align?: AlignTypeH;
        posOffset?: number;
        percent?: number;
        relativeFrom?: ObjectRelativeFromH;
    };
    width: number;
}): number | undefined {
    const { hostPage, positionH, width } = config;
    if (positionH.relativeFrom !== ObjectRelativeFromH.PAGE && positionH.relativeFrom !== ObjectRelativeFromH.MARGIN) {
        return;
    }

    const left = positionH.relativeFrom === ObjectRelativeFromH.MARGIN ? hostPage.marginLeft ?? 0 : 0;
    const availableWidth = positionH.relativeFrom === ObjectRelativeFromH.MARGIN
        ? hostPage.pageWidth - left - (hostPage.marginRight ?? 0)
        : hostPage.pageWidth;

    if (positionH.align === AlignTypeH.RIGHT) {
        return Number.isFinite(availableWidth) ? left + availableWidth - width : left;
    }
    if (positionH.align === AlignTypeH.CENTER) {
        return Number.isFinite(availableWidth) ? left + availableWidth / 2 - width / 2 : left;
    }
    if (positionH.align != null) {
        return left;
    }
    if (positionH.posOffset != null) {
        return left + positionH.posOffset;
    }

    return left + (positionH.percent != null && Number.isFinite(availableWidth) ? positionH.percent * availableWidth : 0);
}

export function getDocsPageRelativeDrawingTop(config: {
    hostPage: Pick<IDocumentSkeletonPage, 'pageHeight'>;
    positionV: {
        align?: AlignTypeV;
        posOffset?: number;
        percent?: number;
        relativeFrom?: ObjectRelativeFromV;
    };
    height: number;
}): number | undefined {
    const { hostPage, positionV, height } = config;
    // A continuous page has no physical top to replace the measured flow position.
    if (positionV.relativeFrom !== ObjectRelativeFromV.PAGE || !Number.isFinite(hostPage.pageHeight)) {
        return;
    }

    if (positionV.align === AlignTypeV.BOTTOM) {
        return hostPage.pageHeight - height;
    }
    if (positionV.align === AlignTypeV.CENTER) {
        return hostPage.pageHeight / 2 - height / 2;
    }
    if (positionV.align != null) {
        return 0;
    }
    if (positionV.posOffset != null) {
        return positionV.posOffset;
    }

    return positionV.percent != null ? positionV.percent * hostPage.pageHeight : 0;
}

export function getDocsPageRelativeDrawingAnchorPage(config: {
    page: Pick<IDocumentSkeletonPage | IDocumentSkeletonHeaderFooter, 'pageWidth' | 'pageHeight'> &
        Partial<Pick<IDocumentSkeletonPage, 'type'>>;
    clipPage: Pick<IDocumentSkeletonPage | IDocumentSkeletonHeaderFooter, 'pageWidth' | 'pageHeight'>;
    hostPage?: Pick<IDocumentSkeletonPage, 'pageWidth' | 'pageHeight'>;
    drawingLayoutType?: PositionedObjectLayoutType;
}): Pick<IDocumentSkeletonPage | IDocumentSkeletonHeaderFooter, 'pageWidth' | 'pageHeight'> | undefined {
    const { page, clipPage, hostPage } = config;
    if (config.drawingLayoutType === PositionedObjectLayoutType.INLINE) {
        return;
    }
    if (hostPage != null && hostPage === clipPage) {
        return hostPage;
    }
    // Cell drawings use the cell's translated origin, not the physical page origin.
    if (hostPage == null && page === clipPage && page.type !== DocumentSkeletonPageType.CELL) {
        return page;
    }
}

export function getDocsPageRelativeProjectionAnchorPage<
    T extends Pick<IDocumentSkeletonPage | IDocumentSkeletonHeaderFooter, 'pageWidth' | 'pageHeight'>
>(config: {
    anchorPage?: T;
    hostPage?: Pick<IDocumentSkeletonPage, 'pageWidth' | 'pageHeight'>;
    drawingLayoutType?: PositionedObjectLayoutType;
    isLiveOverlay: boolean;
}): T | undefined {
    if (config.drawingLayoutType === PositionedObjectLayoutType.INLINE) {
        return undefined;
    }

    return config.anchorPage != null && (config.hostPage != null || config.isLiveOverlay)
        ? config.anchorPage
        : undefined;
}

export function getDocsDrawingBehindText(config: {
    drawingOrigin: {
        layoutType?: PositionedObjectLayoutType;
        behindDoc?: BooleanNumber;
    };
    hostPage?: Pick<IDocumentSkeletonPage, 'pageWidth' | 'pageHeight'>;
}): boolean {
    const { drawingOrigin, hostPage } = config;
    if (hostPage != null) {
        return true;
    }

    return drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_NONE && drawingOrigin.behindDoc === BooleanNumber.TRUE;
}

export function getDocsTableCellDrawingOffset(
    unitId: string,
    table: IDocumentSkeletonTable,
    row: IDocumentSkeletonRow,
    cell: IDocumentSkeletonPage,
    useViewport = true
) {
    const sourceTableId = getTableIdAndSliceIndex(table.tableId).tableId;
    const viewport = useViewport ? getDocsTableRenderViewport(unitId, sourceTableId) : undefined;
    const hasHorizontalViewport = hasHorizontalTableViewport(viewport);
    const scrollLeft = hasHorizontalViewport ? viewport.scrollLeft : 0;

    return {
        left: table.left + cell.left - scrollLeft + cell.marginLeft,
        top: table.top + row.top + cell.marginTop,
    };
}

function hasHorizontalTableViewport(viewport: IDocsTableRenderViewport | null | undefined): viewport is IDocsTableRenderViewport {
    return viewport != null &&
        (viewport.leadingInsetLeft ?? 0) + viewport.contentWidth + (viewport.trailingInsetRight ?? 0) > viewport.viewportWidth;
}

function hasSkeletonPageDrawings(page: IDocumentDrawingPublicationNestedPage): boolean {
    if (page.skeDrawings.size > 0 || page.notes?.some((note) => hasSkeletonPageDrawings(note.page))) {
        return true;
    }

    let hasDrawings = false;
    page.skeTables?.forEach((table) => {
        table.rows.forEach((row) => {
            row.cells.forEach((cell) => {
                if (hasSkeletonPageDrawings(cell)) {
                    hasDrawings = true;
                }
            });
        });
    });
    page.skeColumnGroups?.forEach((columnGroup) => {
        columnGroup.columns.forEach((column) => {
            if (hasSkeletonPageDrawings(column.page)) {
                hasDrawings = true;
            }
        });
    });

    return hasDrawings;
}

function countSkeletonPageDrawings(page: IDocumentDrawingPublicationNestedPage): number {
    let count = page.skeDrawings.size;
    page.notes?.forEach((note) => {
        count += countSkeletonPageDrawings(note.page);
    });
    page.skeTables?.forEach((table) => {
        table.rows.forEach((row) => {
            row.cells.forEach((cell) => {
                count += countSkeletonPageDrawings(cell);
            });
        });
    });
    page.skeColumnGroups?.forEach((columnGroup) => {
        columnGroup.columns.forEach((column) => {
            count += countSkeletonPageDrawings(column.page);
        });
    });
    return count;
}

function countPublishedDrawingOccurrences(
    skeletonData: IDocumentDrawingPublicationSkeletonData,
    publishedPageCount: number
): number {
    let count = 0;
    for (let index = 0; index < publishedPageCount; index++) {
        const page = skeletonData.pages[index];
        count += countSkeletonPageDrawings(page);

        const header = page.headerId == null
            ? undefined
            : skeletonData.skeHeaders.get(page.headerId)?.get(page.headerLayoutKey ?? page.pageWidth);
        if (header != null) {
            count += countSkeletonPageDrawings(header);
        }

        const footer = page.footerId == null
            ? undefined
            : skeletonData.skeFooters.get(page.footerId)?.get(page.footerLayoutKey ?? page.pageWidth);
        if (footer != null) {
            count += countSkeletonPageDrawings(footer);
        }
    }
    return count;
}

function hasNewPublishedPageDrawings(
    skeletonData: IDocumentDrawingPublicationSkeletonData,
    startPageIndex: number,
    publishedPageCount: number
): boolean {
    for (let index = startPageIndex; index < publishedPageCount; index++) {
        const page = skeletonData.pages[index];
        if (hasSkeletonPageDrawings(page)) {
            return true;
        }

        const header = page.headerId == null
            ? undefined
            : skeletonData.skeHeaders.get(page.headerId)?.get(page.headerLayoutKey ?? page.pageWidth);
        if (header != null && hasSkeletonPageDrawings(header)) {
            return true;
        }

        const footer = page.footerId == null
            ? undefined
            : skeletonData.skeFooters.get(page.footerId)?.get(page.footerLayoutKey ?? page.pageWidth);
        if (footer != null && hasSkeletonPageDrawings(footer)) {
            return true;
        }
    }
    return false;
}

interface IObjectGeometrySnapshot {
    left: number;
    top: number;
    width: number;
    height: number;
    angle: number;
}

function readObjectGeometry(object: Pick<BaseObject, 'left' | 'top' | 'width' | 'height' | 'angle'>): IObjectGeometrySnapshot {
    return {
        left: object.left,
        top: object.top,
        width: object.width,
        height: object.height,
        angle: object.angle,
    };
}

function isSameObjectGeometry(left: IObjectGeometrySnapshot, right: IObjectGeometrySnapshot): boolean {
    return left.left === right.left &&
        left.top === right.top &&
        left.width === right.width &&
        left.height === right.height &&
        left.angle === right.angle;
}

/**
 * `Transformer.changeNotification()` emits on `changing$` with only `{ objects, type }`
 * (no pointer coordinates, delta, or rotation angle) and never pairs with `changeEnd$`.
 * Only real interactive move/resize/rotate gestures carry transform/pointer payloads.
 */
function isInteractiveTransformChange(state: IChangeObserverConfig): boolean {
    return (state.offsetX != null && state.offsetY != null) ||
        state.moveX != null ||
        state.moveY != null ||
        state.angle != null;
}

export class DocDrawingTransformUpdateController extends Disposable implements IRenderModule {
    private _referenceDrawings?: Map<string, { original?: IDrawingParam; projected: IDocDrawingBase }>;
    private _liquid = new Liquid();
    private _printPage?: { page: IDocumentSkeletonPage; count: number };
    private _changesetDrawingRefreshScheduled = false;
    private _pendingMultiDrawingSelection = new Set<string>();
    private _pendingMultiDrawingSelectionSubscription?: IDisposable;
    private _transformerGestureSubscription?: IDisposable;
    private _transformerGestureTransformer?: ReturnType<Scene['getTransformerByCreate']>;
    private _gestureStartGeometries = new Map<string, IObjectGeometrySnapshot>();
    private readonly _publicationTracker = new DocDrawingPublicationTracker();

    constructor(
        private readonly _context: IRenderContext<DocumentDataModel>,
        @Inject(DocSkeletonManagerService) private readonly _docSkeletonManagerService: DocSkeletonManagerService,
        @ICommandService private readonly _commandService: ICommandService,
        @IEditorService private readonly _editorService: IEditorService,
        @IDrawingManagerService private readonly _drawingManagerService: IDrawingManagerService,
        @Inject(DocRefreshDrawingsService) private readonly _docRefreshDrawingsService: DocRefreshDrawingsService,
        @Inject(DocDrawingGestureService) private readonly _docDrawingGestureService: DocDrawingGestureService,
        @IUniverInstanceService private _univerInstanceService: IUniverInstanceService,
        @Inject(LifecycleService) private _lifecycleService: LifecycleService
    ) {
        super();

        this._initialize();

        this._commandExecutedListener();
        this.disposeWithMe(toDisposable(() => this._clearPendingMultiDrawingSelection()));
        this.disposeWithMe(toDisposable(() => this._disposeTransformerGestureListener()));
        this.disposeWithMe(toDisposable(() => {
            this._synchronizeReferenceDrawings();
        }));
    }

    private _initialize() {
        this._registerGestureReconciler();
        this._ensureTransformerGestureListener();
        this._initialRenderRefresh();
        this._drawingInitializeListener();
        this._initTransformRefresh();
    }

    private _registerGestureReconciler(): void {
        const { unitId } = this._context;
        this.disposeWithMe(this._docDrawingGestureService.registerReconciler(unitId, (flush) => {
            if (this._disposed) {
                return;
            }
            const updateTargets = [...flush.updateDrawingIds]
                .filter((drawingId) => this._drawingManagerService.getDrawingByParam({
                    unitId,
                    subUnitId: unitId,
                    drawingId,
                }) != null)
                .map((drawingId) => ({ unitId, subUnitId: unitId, drawingId }));
            if (updateTargets.length > 0) {
                this._drawingManagerService.updateNotification(updateTargets);
            }
            const reconcileIds = new Set<string>([...flush.layoutDrawingIds, ...flush.updateDrawingIds]);
            if (reconcileIds.size > 0) {
                this._refreshCurrentDrawing(reconcileIds, flush.forceRecreateMultiDrawings);
            }
        }));
        const attachOnTargetActivity = (items: ReadonlyArray<{ unitId: string }>) => {
            if (items.some((item) => item.unitId === unitId)) {
                this._ensureTransformerGestureListener();
            }
        };
        if (this._drawingManagerService.add$) {
            this.disposeWithMe(this._drawingManagerService.add$.subscribe(attachOnTargetActivity));
        }
        if (this._drawingManagerService.focus$) {
            this.disposeWithMe(this._drawingManagerService.focus$.subscribe(attachOnTargetActivity));
        }
    }

    private _disposeTransformerGestureListener(): void {
        this._transformerGestureSubscription?.dispose();
        this._transformerGestureSubscription = undefined;
        this._transformerGestureTransformer = undefined;
        this._gestureStartGeometries.clear();
        this._docDrawingGestureService.clearUnit(this._context.unitId);
    }

    private _ensureTransformerGestureListener(): void {
        if (this._disposed) {
            return;
        }
        const transformer = this._context.scene?.getTransformer?.() ?? this._context.scene?.getTransformerByCreate?.();
        if (!transformer || transformer === this._transformerGestureTransformer) {
            return;
        }
        this._transformerGestureSubscription?.dispose();
        this._transformerGestureTransformer = transformer;
        const { unitId } = this._context;
        const subscriptions = new Subscription();
        if (transformer.changeStart$) {
            subscriptions.add(transformer.changeStart$.subscribe(({ objects }) => {
                this._gestureStartGeometries.clear();
                this._docDrawingGestureService.beginGesture(unitId);
                objects?.forEach((object, key) => {
                    this._gestureStartGeometries.set(key, readObjectGeometry(object));
                });
            }));
        }
        if (transformer.changing$) {
            subscriptions.add(transformer.changing$.subscribe((state) => {
                if (!isInteractiveTransformChange(state)) {
                    if (!this._docDrawingGestureService.isGestureActive(unitId)) {
                        this._gestureStartGeometries.clear();
                    }
                    return;
                }
                state.objects?.forEach((object, key) => {
                    const start = this._gestureStartGeometries.get(key);
                    if (!start || !isSameObjectGeometry(start, readObjectGeometry(object))) {
                        const target = this._drawingManagerService.getDrawingOKey(key);
                        if (target && target.unitId === unitId) {
                            this._docDrawingGestureService.markDrawingActive(unitId, target.drawingId);
                        }
                    }
                });
            }));
        }
        if (transformer.changeEnd$) {
            subscriptions.add(transformer.changeEnd$.subscribe(() => {
                this._gestureStartGeometries.clear();
                // Defer flush past synchronous changeEnd$ subscribers (e.g. DocDrawingTransformerController)
                // so the commit handler reads the released scene geometry before any deferred reconciliation runs.
                this._docDrawingGestureService.endGesture(unitId);
            }));
        }
        if (transformer.clearControl$) {
            subscriptions.add(transformer.clearControl$.subscribe(() => {
                this._gestureStartGeometries.clear();
                this._docDrawingGestureService.endGesture(unitId);
            }));
        }
        this._transformerGestureSubscription = toDisposable(() => subscriptions.unsubscribe());
    }

    private _doesSceneShapeMatchPublished(drawing: IDrawingParamsWithBehindText): boolean {
        const shapeKey = getDrawingShapeKeyByDrawingSearch({
            unitId: drawing.unitId,
            subUnitId: drawing.subUnitId,
            drawingId: drawing.drawingId,
        });
        const shape = this._context.scene?.getObjectIncludeInGroup?.(shapeKey);
        if (!shape) {
            return true;
        }
        const { left = 0, top = 0, width = 0, height = 0, angle = 0 } = drawing.transform ?? {};
        return shape.left === left &&
            shape.top === top &&
            shape.width === width &&
            shape.height === height &&
            shape.angle === angle &&
            shape.visible === (drawing.hidden !== true);
    }

    private _syncSelectedControlsAfterRefresh(
        unitId: string,
        refreshedDrawings: readonly IDrawingParamsWithBehindText[],
        previousSelectedGeometries: ReadonlyMap<string, IObjectGeometrySnapshot>
    ): void {
        if (this._disposed || refreshedDrawings.length === 0) {
            return;
        }
        const scene = this._context.scene;
        const transformer = scene?.getTransformer?.();
        const selectedObjectMap = transformer?.getSelectedObjectMap?.();
        if (!transformer || !selectedObjectMap || selectedObjectMap.size === 0) {
            return;
        }

        const refreshedByKey = new Map<string, IDrawingParamsWithBehindText>();
        for (const drawing of refreshedDrawings) {
            const key = getDrawingShapeKeyByDrawingSearch({
                unitId: drawing.unitId,
                subUnitId: drawing.subUnitId,
                drawingId: drawing.drawingId,
            });
            refreshedByKey.set(key, drawing);
        }

        const invalidSelectedKeys: string[] = [];
        const invalidDrawingIds = new Set<string>();
        let needsControlRefresh = false;

        for (const [selectedKey, selectedObject] of selectedObjectMap) {
            const refreshed = refreshedByKey.get(selectedKey);
            if (!refreshed) {
                continue;
            }

            const liveShape = scene.getObjectIncludeInGroup?.(selectedKey);
            const isInvalid = refreshed.hidden === true ||
                refreshed.selectable === false ||
                liveShape == null ||
                liveShape !== selectedObject ||
                !liveShape.visible ||
                !liveShape.evented;

            if (isInvalid) {
                invalidSelectedKeys.push(selectedKey);
                invalidDrawingIds.add(refreshed.drawingId);
                continue;
            }

            if (!this._docDrawingGestureService.isGestureActive(unitId)) {
                const previousGeometry = previousSelectedGeometries.get(selectedKey);
                if (!previousGeometry || !isSameObjectGeometry(previousGeometry, readObjectGeometry(liveShape))) {
                    needsControlRefresh = true;
                }
            }
        }

        if (invalidSelectedKeys.length > 0) {
            const focusedDrawings = this._drawingManagerService.getFocusDrawings?.() ?? [];
            const remainingFocus = focusedDrawings.filter((focused) =>
                focused.unitId !== unitId ||
                focused.subUnitId !== unitId ||
                !invalidDrawingIds.has(focused.drawingId)
            );
            if (remainingFocus.length !== focusedDrawings.length) {
                this._drawingManagerService.focusDrawing?.(remainingFocus);
            }
            // clearControlByIds refreshes controls for all remaining valid selections.
            transformer.clearControlByIds?.(invalidSelectedKeys);
            return;
        }

        if (!this._docDrawingGestureService.isGestureActive(unitId) && needsControlRefresh && transformer.getSelectedObjectMap().size > 0) {
            transformer.refreshControls?.();
        }
    }

    private _initialRenderRefresh() {
        this.disposeWithMe(
            this._docSkeletonManagerService.currentSkeleton$.pipe(
                switchMap((documentSkeleton) => {
                    this._publicationTracker.reset();

                    if (documentSkeleton == null) {
                        return EMPTY;
                    }

                    this._refreshDrawing(documentSkeleton);
                    // The document component is attached offscreen before it is positioned. Bind once
                    // it becomes renderable so drawings never expose their temporary origin transform.
                    const positionRefresh$ = animationFrames().pipe(
                        startWith(null),
                        map(() => this._context.mainComponent),
                        filter((documentComponent): documentComponent is Documents => documentComponent instanceof Documents &&
                            documentComponent.left > -10000 &&
                            documentComponent.top > -10000),
                        take(1),
                        switchMap((documentComponent) => fromEventSubject(documentComponent.onTransformChange$).pipe(
                            filter((evt) => evt.type === TRANSFORM_CHANGE_OBSERVABLE_TYPE.translate &&
                                'left' in evt.value &&
                                'left' in evt.preValue &&
                                (evt.value.left !== evt.preValue.left || evt.value.top !== evt.preValue.top)),
                            map(() => ({ documentSkeleton, progress: null })),
                            startWith({ documentSkeleton, progress: null })
                        ))
                    );

                    return merge(
                        documentSkeleton.layoutProgress$.pipe(
                            map((progress) => ({ documentSkeleton, progress }))
                        ),
                        documentSkeleton.layoutPageMaterialized$.pipe(
                            map(() => ({ documentSkeleton, progress: null }))
                        ),
                        positionRefresh$
                    );
                })
            ).subscribe(({ documentSkeleton, progress }) => {
                if (progress == null || this._publicationTracker.shouldRefresh(documentSkeleton, progress)) {
                    this._refreshDrawing(documentSkeleton);
                }
            })
        );

        this.disposeWithMe(
            this._docRefreshDrawingsService.refreshDrawings$.subscribe((skeleton) => {
                if (skeleton == null) {
                    return;
                }

                this._refreshDrawing(skeleton);
            })
        );
    }

    private _commandExecutedListener() {
        const updateCommandList = [RichTextEditingMutation.id, SetDocZoomRatioOperation.id];

        this.disposeWithMe(
            this._commandService.onCommandExecuted((command: ICommandInfo, options?: IExecutionOptions) => {
                if (updateCommandList.includes(command.id)) {
                    const params = command.params as IRichTextEditingMutationParams;
                    const { unitId: commandUnitId } = params;

                    const { unitId } = this._context;

                    if (commandUnitId !== unitId) {
                        return;
                    }

                    const drawingIds = command.id === RichTextEditingMutation.id
                        ? getDocMutationAffectedDrawingIds(params.actions)
                        : null;
                    if (drawingIds?.size === 0) {
                        return;
                    }

                    if (command.id === RichTextEditingMutation.id && options?.fromChangeset) {
                        this._scheduleChangesetDrawingRefresh();
                        return;
                    }

                    this._refreshCurrentDrawing(drawingIds ?? undefined, command.id === RichTextEditingMutation.id);
                }
            })
        );
    }

    private _scheduleChangesetDrawingRefresh(): void {
        if (this._changesetDrawingRefreshScheduled) {
            return;
        }

        this._changesetDrawingRefreshScheduled = true;
        queueMicrotask(() => {
            queueMicrotask(() => {
                this._changesetDrawingRefreshScheduled = false;
                if (this._disposed) {
                    return;
                }

                this._refreshCurrentDrawing(undefined, true);
            });
        });
    }

    private _refreshCurrentDrawing(drawingIds?: ReadonlySet<string>, forceRecreateMultiDrawings = false): void {
        const skeleton = this._docSkeletonManagerService.getSkeleton();
        if (skeleton == null) {
            return;
        }

        const { unitId, mainComponent } = this._context;
        // TODO: @JOCS, Do not use unitId to check if it's need to render images or isEditor. maybe need a config?
        if (this._editorService.isEditor(unitId)) {
            mainComponent?.makeDirty();
            return;
        }

        this._refreshDrawing(skeleton, drawingIds, forceRecreateMultiDrawings);
    }

    private _initTransformRefresh() {
        this.disposeWithMe(
            merge(
                fromEventSubject(this._context.engine.onTransformChange$).pipe(
                    filter((evt) => evt.type === TRANSFORM_CHANGE_OBSERVABLE_TYPE.resize)
                ),
                fromEventSubject(this._context.scene.onTransformChange$).pipe(
                    filter((evt) => evt.type === TRANSFORM_CHANGE_OBSERVABLE_TYPE.scale)
                )
            ).pipe(
                debounceTime(16)
            ).subscribe(() => {
                const skeleton = this._docSkeletonManagerService.getSkeleton();
                const { scene } = this._context;

                if (!this._docDrawingGestureService.isGestureActive(this._context.unitId)) {
                    scene.getTransformer()?.refreshControls();
                }
                this._refreshDrawing(skeleton);
            })
        );
    }

    private _synchronizeReferenceDrawings(skeleton?: DocumentSkeleton): ReadonlySet<string> {
        const changed = new Set<string>();
        const { unit, unitId } = this._context;
        const snapshot = skeleton && hasDocumentReferenceLayout(unit) ? skeleton.getLayoutSnapshot() : undefined;
        if (!snapshot && !this._referenceDrawings?.size) {
            return changed;
        }
        const current = this._drawingManagerService.getDrawingDataForUnit(unitId)?.[unitId];
        if (!current) {
            this._referenceDrawings = undefined;
            return changed;
        }
        const original = unit.getSnapshot();
        const source = collectDocDrawings(original).drawings;
        const projected = snapshot && collectDocDrawings(snapshot).drawings;
        const changes = new Map(Object.entries(projected === source ? {} : projected ?? {}).filter(([id, drawing]) =>
            drawing.drawingType === DrawingTypeEnum.DRAWING_IMAGE && drawing !== source[id] && !Tools.diffValue(source[id], drawing)));
        if (!changes.size && !this._referenceDrawings?.size && (!snapshot || snapshot === original ||
            !Object.keys(current.data).some((id) => current.data[id] === source[id]))) {
            return changed;
        }

        // Refresh assigns runtime transforms and visibility; source drawing objects may be shared.
        const data = Object.fromEntries(Object.entries(current.data).map(([id, drawing]) => [id, { ...drawing }]));
        const remove = new Set<string>();
        const drop = new Set<string>();
        for (const [id, previous] of this._referenceDrawings ?? []) {
            if (changes.has(id)) {
                continue;
            }
            remove.add(id);
            changed.add(id);
            const restored = source[id] ?? previous.original;
            if (restored) {
                data[id] = { ...previous.original, ...restored, unitId, subUnitId: unitId };
            } else {
                delete data[id];
                drop.add(id);
            }
        }
        const registrations = new Map<string, { original?: IDrawingParam; projected: IDocDrawingBase }>();
        for (const [id, drawing] of changes) {
            const previous = this._referenceDrawings?.get(id);
            if (!previous || !Tools.diffValue(previous.projected, drawing)) {
                changed.add(id);
                if (current.data[id]) {
                    remove.add(id);
                }
            }
            registrations.set(id, { original: previous ? previous.original : current.data[id], projected: drawing });
            const reference = {
                ...data[id],
                ...drawing,
                unitId,
                subUnitId: unitId,
                allowTransform: false,
                selectable: false,
                hidden: data[id]?.hidden ?? true,
            };
            data[id] = reference;
        }
        this._drawingManagerService.setDrawingData(unitId, unitId, data);
        this._drawingManagerService.setDrawingOrder(unitId, unitId, [
            ...new Set([...current.order.filter((id) => !drop.has(id)), ...changes.keys()]),
        ]);
        this._referenceDrawings = registrations.size ? registrations : undefined;
        if (remove.size) {
            this._drawingManagerService.removeNotification([...remove].map((drawingId) => ({ unitId, subUnitId: unitId, drawingId })));
        }
        return changed;
    }

    private _refreshDrawing(
        skeleton: DocumentSkeleton,
        drawingIds?: ReadonlySet<string>,
        forceRecreateMultiDrawings = false
    ) {
        this._ensureTransformerGestureListener();
        const skeletonData = skeleton?.getSkeletonData();
        const { mainComponent, unitId } = this._context;
        const documentComponent = mainComponent as Documents;

        if (!skeletonData) {
            return;
        }

        const { left: docsLeft, top: docsTop, pageLayoutType, pageMarginLeft, pageMarginTop } = documentComponent;
        if (docsLeft <= -10000 || docsTop <= -10000) {
            return;
        }

        const referenceChanges = this._synchronizeReferenceDrawings(skeleton);
        const { pages, skeHeaders, skeFooters } = skeletonData;
        const updateDrawingMap: Record<string, IDrawingParamsWithBehindText> = {}; // IFloatingObjectManagerParam

        this._liquid.reset();
        /**
         * TODO: @DR-Univer We should not refresh all floating elements, but instead make a diff.
         */
        for (let i = 0, len = pages.length; i < len; i++) {
            const page = pages[i];
            this._liquid.alignPage(page, documentComponent.pageAlignmentWidth);
            this._collectPublishedPageDrawingPositions(
                unitId,
                page,
                skeHeaders,
                skeFooters,
                docsLeft,
                docsTop,
                updateDrawingMap
            );
            this._liquid.translatePage(page, pageLayoutType, pageMarginLeft, pageMarginTop);
        }

        const affectedDrawingIds = this._includeGroupChildren(drawingIds);
        const updateDrawings = Object.values(updateDrawingMap)
            .filter((drawing) => affectedDrawingIds == null || affectedDrawingIds.has(drawing.drawingId));

        for (const drawing of updateDrawings) {
            const reference = this._referenceDrawings?.get(drawing.drawingId);
            drawing.hidden = reference?.projected.hidden === true;
            if (reference) {
                drawing.selectable = false;
            }
        }

        const staleNonMultiDrawings = this._getStaleNonMultiDrawings(skeleton, unitId, updateDrawingMap, affectedDrawingIds);
        const candidateNonMultiDrawings = updateDrawings
            .filter((drawing) => !drawing.isMultiTransform)
            .concat(staleNonMultiDrawings)
            .filter((drawing) => referenceChanges.has(drawing.drawingId) ||
                shouldRefreshDocDrawingTransform(
                    this._drawingManagerService.getDrawingByParam({
                        unitId,
                        subUnitId: unitId,
                        drawingId: drawing.drawingId,
                    }) as DrawingRefreshParam | undefined,
                    drawing as DrawingRefreshParam
                ) ||
                !this._doesSceneShapeMatchPublished(drawing));

        const snapshot = this._context.unit?.getSnapshot?.();
        const snapshotDrawings = snapshot ? collectDocDrawings(snapshot).drawings : undefined;
        const nonMultiDrawings: IDrawingParamsWithBehindText[] = [];
        for (const drawing of candidateNonMultiDrawings) {
            const invalidatesTarget = drawing.hidden === true || drawing.selectable === false;
            if (this._docDrawingGestureService.isDrawingActive(unitId, drawing.drawingId, snapshotDrawings)) {
                if (invalidatesTarget) {
                    this._docDrawingGestureService.invalidateDrawings(unitId, [drawing.drawingId]);
                    nonMultiDrawings.push(drawing);
                } else {
                    this._docDrawingGestureService.deferLayout(unitId, drawing.drawingId);
                }
                continue;
            }
            this._docDrawingGestureService.clearDeferredLayout(unitId, drawing.drawingId);
            nonMultiDrawings.push(drawing);
        }

        if (nonMultiDrawings.length > 0) {
            const transformer = this._context.scene?.getTransformer?.();
            const previousSelectedGeometries = new Map<string, IObjectGeometrySnapshot>();
            if (transformer && !this._docDrawingGestureService.isGestureActive(unitId)) {
                const selectedObjects = transformer.getSelectedObjectMap?.();
                if (selectedObjects && selectedObjects.size > 0) {
                    const pendingKeys = new Set(nonMultiDrawings.map((drawing) => getDrawingShapeKeyByDrawingSearch({
                        unitId: drawing.unitId,
                        subUnitId: drawing.subUnitId,
                        drawingId: drawing.drawingId,
                    })));
                    for (const [key, object] of selectedObjects) {
                        if (pendingKeys.has(key)) {
                            previousSelectedGeometries.set(key, readObjectGeometry(object));
                        }
                    }
                }
            }

            this._drawingManagerService.refreshTransform(nonMultiDrawings as unknown as IDrawingParam[]);
            this._syncSelectedControlsAfterRefresh(unitId, nonMultiDrawings, previousSelectedGeometries);
        }

        const targetedMultiDrawing = affectedDrawingIds != null && [...affectedDrawingIds].some((drawingId) =>
            updateDrawingMap[drawingId]?.isMultiTransform === BooleanNumber.TRUE ||
            this._drawingManagerService.getDrawingByParam({ unitId, subUnitId: unitId, drawingId })?.isMultiTransform === BooleanNumber.TRUE);
        if (affectedDrawingIds == null || targetedMultiDrawing) {
            const allMultiDrawings = Object.values(updateDrawingMap)
                .filter((drawing) => drawing.isMultiTransform);
            // Partial Worker layouts can temporarily omit previously published header/footer occurrences.
            const removeMissingDrawings = skeleton.getLayoutProgress()?.complete !== false;
            this._handleMultiDrawingsTransform(
                allMultiDrawings as unknown as IDrawingParam[],
                forceRecreateMultiDrawings,
                removeMissingDrawings
            );
        }
    }

    private _includeGroupChildren(drawingIds?: ReadonlySet<string>): ReadonlySet<string> | undefined {
        if (drawingIds == null) {
            return;
        }
        const affected = new Set(drawingIds);
        const { drawings } = collectDocDrawings(this._context.unit.getSnapshot());
        let previousSize = -1;
        while (previousSize !== affected.size) {
            previousSize = affected.size;
            for (const drawing of Object.values(drawings)) {
                if (drawing.groupId && affected.has(drawing.groupId)) {
                    affected.add(drawing.drawingId);
                }
            }
        }
        return affected;
    }

    getPrintPageDrawingPositions(
        unitId: string,
        skeleton: DocumentSkeleton,
        pageIndex: number,
        origin: { left: number; top: number }
    ): Record<string, IDrawingParamsWithBehindText> {
        const data = skeleton.getSkeletonData();
        const page = data?.pages[pageIndex];
        if (!data || !page) {
            return {};
        }
        const editorLiquid = this._liquid;
        const previousPrintPage = this._printPage;
        this._liquid = new Liquid();
        this._printPage = { page, count: data.pages.length };
        try {
            const positions: Record<string, IDrawingParamsWithBehindText> = {};
            this._collectPublishedPageDrawingPositions(unitId, page, data.skeHeaders, data.skeFooters, origin.left, origin.top, positions);
            return positions;
        } finally {
            this._liquid = editorLiquid;
            this._printPage = previousPrintPage;
        }
    }

    private _collectPublishedPageDrawingPositions(
        unitId: string,
        page: IDocumentSkeletonPage,
        skeHeaders: IDocumentSkeletonCached['skeHeaders'],
        skeFooters: IDocumentSkeletonCached['skeFooters'],
        docsLeft: number,
        docsTop: number,
        updateDrawingMap: Record<string, IDrawingParamsWithBehindText>
    ): void {
        const selectable = !page.isLayoutPlaceholder && !page.isMaterializationPlaceholder;
        const { headerId, footerId, pageWidth } = page;
        const headerPage = headerId ? skeHeaders.get(headerId)?.get(page.headerLayoutKey ?? pageWidth) : undefined;
        if (headerPage != null) {
            this._collectSegmentDrawingPositions(
                unitId,
                headerPage,
                docsLeft,
                docsTop,
                updateDrawingMap,
                headerPage.marginTop,
                page.marginLeft,
                page,
                selectable
            );
        }

        const footerPage = footerId ? skeFooters.get(footerId)?.get(page.footerLayoutKey ?? pageWidth) : undefined;
        if (footerPage != null) {
            const footerTop = page.pageHeight - footerPage.height - footerPage.marginBottom;
            this._collectSegmentDrawingPositions(
                unitId,
                footerPage,
                docsLeft,
                docsTop,
                updateDrawingMap,
                footerTop,
                page.marginLeft,
                page,
                selectable
            );
        }

        this._collectSegmentDrawingPositions(
            unitId,
            page,
            docsLeft,
            docsTop,
            updateDrawingMap,
            page.marginTop,
            page.marginLeft,
            undefined,
            selectable
        );
        for (const note of page.notes ?? []) {
            this._collectSegmentDrawingPositions(
                unitId,
                note.page,
                docsLeft,
                docsTop,
                updateDrawingMap,
                note.top,
                note.left,
                undefined,
                selectable,
                { top: note.top, left: note.left }
            );
        }
    }

    private _collectSegmentDrawingPositions(
        unitId: string,
        page: IDocumentSkeletonPage | IDocumentSkeletonHeaderFooter,
        docsLeft: number,
        docsTop: number,
        updateDrawingMap: Record<string, IDrawingParamsWithBehindText>,
        marginTop: number,
        marginLeft: number,
        hostPage: IDocumentSkeletonPage | undefined,
        selectable: boolean,
        clipOffset?: { left: number; top: number }
    ): void {
        const overflowClipBounds = getDocsDrawingPageClipBounds({
            docsLeft,
            docsTop,
            pageOffsetLeft: this._liquid.x,
            pageOffsetTop: this._liquid.y,
            page: hostPage ?? page,
        });
        this._calculateDrawingPosition(
            unitId,
            page,
            docsLeft,
            docsTop,
            updateDrawingMap,
            marginTop,
            marginLeft,
            hostPage,
            selectable,
            clipOffset,
            overflowClipBounds
        );
        this._calculateTableCellDrawingPositions(
            unitId,
            page,
            docsLeft,
            docsTop,
            updateDrawingMap,
            marginTop,
            marginLeft,
            selectable,
            overflowClipBounds
        );
        this._calculateColumnGroupDrawingPositions(
            unitId,
            page,
            docsLeft,
            docsTop,
            updateDrawingMap,
            marginTop,
            marginLeft,
            selectable,
            overflowClipBounds
        );
    }

    private _getStaleNonMultiDrawings(
        skeleton: DocumentSkeleton,
        unitId: string,
        updateDrawingMap: Record<string, IDrawingParamsWithBehindText>,
        drawingIds?: ReadonlySet<string>
    ): IDrawingParamsWithBehindText[] {
        const drawingData = this._drawingManagerService.getDrawingData(unitId, unitId) ?? {};
        const progress = skeleton.getLayoutProgress();
        // A partial continuous edit only supplies authoritative geometry through its stable prefix.
        const pendingBlocks = drawingIds == null && progress?.mode === 'continuous' && progress.reason === 'edit' && !progress.complete
            ? skeleton.getLayoutSnapshot().body?.customBlocks?.filter((block) => block.startIndex > progress.stableLaidOutThrough)
            : undefined;
        const pendingBodyDrawings = pendingBlocks && new Set(pendingBlocks.map((block) => block.blockId));

        return Object.values(drawingData)
            .filter((drawing) => drawing.isMultiTransform !== BooleanNumber.TRUE)
            .filter((drawing) => drawingIds == null || drawingIds.has(drawing.drawingId))
            .filter((drawing) => updateDrawingMap[drawing.drawingId] == null && !pendingBodyDrawings?.has(drawing.drawingId))
            .map((drawing) => ({
                unitId,
                subUnitId: unitId,
                drawingId: drawing.drawingId,
                behindText: false,
                hidden: true,
                selectable: true,
                transform: drawing.transform,
                transforms: drawing.transforms ?? [],
                isMultiTransform: drawing.isMultiTransform ?? BooleanNumber.FALSE,
            } as IDrawingParamsWithBehindText));
    }

    private _handleMultiDrawingsTransform(
        multiDrawings: IDrawingParam[],
        forceRecreate = false,
        removeMissingDrawings = true
    ) {
        const { scene, unitId } = this._context;
        const snapshot = this._context.unit?.getSnapshot?.();
        const snapshotDrawings = snapshot ? collectDocDrawings(snapshot).drawings : undefined;
        const changedDrawings: IDrawingParam[] = [];
        const deferredMultiIds = new Set<string>();
        for (const drawing of multiDrawings) {
            if (!forceRecreate && !shouldRefreshDocDrawingTransform(
                this._drawingManagerService.getDrawingByParam(drawing) ?? undefined,
                drawing
            )) {
                continue;
            }
            const invalidatesTarget = drawing.hidden === true || drawing.selectable === false;
            if (this._docDrawingGestureService.isDrawingActive(unitId, drawing.drawingId, snapshotDrawings)) {
                if (invalidatesTarget) {
                    this._docDrawingGestureService.invalidateDrawings(unitId, [drawing.drawingId]);
                } else {
                    deferredMultiIds.add(drawing.drawingId);
                    this._docDrawingGestureService.deferLayout(unitId, drawing.drawingId, forceRecreate);
                    continue;
                }
            } else {
                this._docDrawingGestureService.clearDeferredLayout(unitId, drawing.drawingId);
            }
            changedDrawings.push(drawing);
        }
        const publishedDrawingIds = new Set(multiDrawings.map((drawing) => drawing.drawingId));
        const removedDrawings = Object.values(this._drawingManagerService.getDrawingData(unitId, unitId))
            .filter((drawing) => drawing.isMultiTransform === BooleanNumber.TRUE &&
                !deferredMultiIds.has(drawing.drawingId) &&
                (forceRecreate || (removeMissingDrawings && !publishedDrawingIds.has(drawing.drawingId) && drawing.hidden !== true)));
        if (changedDrawings.length === 0 && removedDrawings.length === 0) {
            return;
        }

        const transformer = scene.getTransformer();
        const selectedObjectKeys = forceRecreate
            ? [...new Set([...this._pendingMultiDrawingSelection, ...(transformer?.getSelectedObjectMap().keys() ?? [])])]
            : [];
        if (forceRecreate) {
            this._clearPendingMultiDrawingSelection();
        }
        changedDrawings.forEach((updateParam) => {
            const param = this._drawingManagerService.getDrawingByParam(updateParam);
            if (param == null) {
                return;
            }

            // Keep published instances alive while later pages are added or rematerialized.
            for (let index = updateParam.transforms?.length ?? 0; index < (param.transforms?.length ?? 0); index++) {
                const key = getDrawingShapeKeyByDrawingSearch(param, index);
                transformer?.clearControlByIds([key]);
                scene.getObjectIncludeInGroup(key)?.dispose();
            }
            // A segment drawing may have been hidden before its first layout publication.
            Object.assign(param, updateParam);
        });

        if (removedDrawings.length > 0) {
            this._docDrawingGestureService.invalidateDrawings(unitId, removedDrawings.map((drawing) => drawing.drawingId));
            this._drawingManagerService.removeNotification(removedDrawings);
            for (const drawing of removedDrawings) {
                if (!publishedDrawingIds.has(drawing.drawingId)) {
                    drawing.hidden = true;
                }
            }
        }
        if (changedDrawings.length > 0) {
            if (forceRecreate) {
                // Appearance edits must reach renderers that only apply metadata when creating instances.
                this._drawingManagerService.addNotification(changedDrawings);
            } else {
                this._drawingManagerService.refreshTransform(changedDrawings);
            }
        }
        if (!this._docDrawingGestureService.isGestureActive(unitId)) {
            if (forceRecreate) {
                this._restoreMultiDrawingSelection(selectedObjectKeys);
            } else if (this._pendingMultiDrawingSelection.size > 0) {
                this._restoreMultiDrawingSelection([...this._pendingMultiDrawingSelection]);
            } else {
                transformer?.refreshControls();
            }
        }
    }

    private _clearPendingMultiDrawingSelection(): void {
        this._pendingMultiDrawingSelectionSubscription?.dispose();
        this._pendingMultiDrawingSelectionSubscription = undefined;
        this._pendingMultiDrawingSelection.clear();
    }

    private _restoreMultiDrawingSelection(selectedKeys: readonly string[]): void {
        this._clearPendingMultiDrawingSelection();
        const { scene, unitId } = this._context;
        const transformer = scene.getTransformer();
        if (!transformer || this._disposed) {
            return;
        }

        const publishedKeys = new Set(Object.values(this._drawingManagerService.getDrawingData(unitId, unitId))
            .filter((drawing) => drawing.isMultiTransform === BooleanNumber.TRUE && drawing.hidden !== true && drawing.selectable !== false)
            .flatMap((drawing) => (drawing.transforms ?? []).map((_, index) => getDrawingShapeKeyByDrawingSearch(drawing, index))));
        for (const key of selectedKeys) {
            const drawingShape = scene.getObjectIncludeInGroup(key);
            if (drawingShape?.visible && drawingShape.evented) {
                transformer.setSelectedControl(drawingShape);
            } else if (!drawingShape && publishedKeys.has(key)) {
                this._pendingMultiDrawingSelection.add(key);
            }
        }
        transformer.refreshControls();
        if (this._pendingMultiDrawingSelection.size === 0) {
            return;
        }

        // Image additions are buffered and may load asynchronously. Restore only once their real instances exist.
        const subscriptions = new Subscription();
        this._pendingMultiDrawingSelectionSubscription = this.disposeWithMe(subscriptions);
        const allowedSelectionKeys = new Set([...selectedKeys, ...transformer.getSelectedObjectMap().keys()]);
        const pendingDrawingIds = this._includeGroupChildren(new Set([...this._pendingMultiDrawingSelection].flatMap((key) => {
            const drawing = this._drawingManagerService.getDrawingOKey(key);
            return drawing ? [drawing.drawingId] : [];
        })));
        subscriptions.add(this._drawingManagerService.refreshTransform$.subscribe((drawings) => {
            if (drawings.some((drawing) => drawing.unitId === unitId && pendingDrawingIds?.has(drawing.drawingId))) {
                this._restoreMultiDrawingSelection([...this._pendingMultiDrawingSelection]);
            }
        }));
        subscriptions.add(this._drawingManagerService.remove$.subscribe((drawings) => {
            const removedKeys = drawings.map((drawing) => getDrawingShapeKeyByDrawingSearch(drawing));
            const remainingKeys = [...this._pendingMultiDrawingSelection]
                .filter((key) => !removedKeys.some((removedKey) => key === removedKey || key.startsWith(`${removedKey}#-#`)));
            if (remainingKeys.length !== this._pendingMultiDrawingSelection.size) {
                this._restoreMultiDrawingSelection(remainingKeys);
            }
        }));
        subscriptions.add(merge(transformer.clearControl$, transformer.changeStart$).subscribe(() => {
            this._clearPendingMultiDrawingSelection();
        }));
        subscriptions.add(transformer.createControl$.subscribe(() => {
            if ([...transformer.getSelectedObjectMap().keys()].some((key) => !allowedSelectionKeys.has(key))) {
                this._clearPendingMultiDrawingSelection();
            }
        }));
    }

    private _calculateDrawingPosition(
        unitId: string,
        page: IDocumentSkeletonPage | IDocumentSkeletonHeaderFooter,
        docsLeft: number,
        docsTop: number,
        updateDrawingMap: Record<string, IDrawingParamsWithBehindText>,
        marginTop: number,
        marginLeft: number,
        hostPage?: IDocumentSkeletonPage,
        selectable = true,
        clipOffset?: { left: number; top: number },
        overflowClipBounds?: IDrawingClipBounds
    ) {
        const { skeDrawings } = page;
        const pageOffsetLeft = this._liquid.x;
        const pageOffsetTop = this._liquid.y;
        this._liquid.translatePagePadding({
            marginTop,
            marginLeft,
        } as IDocumentSkeletonPage);

        const drawingPositionContext: IDrawingPositionContext = {
            unitId,
            page,
            docsLeft,
            docsTop,
            pageOffsetLeft,
            pageOffsetTop,
            updateDrawingMap,
            hostPage,
            selectable,
            clipOffset,
            overflowClipBounds,
        };
        skeDrawings.forEach((drawing) => this._collectDrawingPosition(drawing, drawingPositionContext));

        this._liquid.restorePagePadding({
            marginTop,
            marginLeft,
        } as IDocumentSkeletonPage);
    }

    private _collectDrawingPosition(
        drawing: IDocumentSkeletonDrawing,
        context: IDrawingPositionContext
    ): void {
        const { aLeft, aTop, angle: skeletonAngle, drawingId, drawingOrigin, height: skeletonHeight, width: skeletonWidth } = drawing;
        const currentDrawing = this._context.unit?.getSnapshot?.().drawings?.[drawingId];
        const isLiveOverlay = drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_NONE &&
            currentDrawing?.layoutType === PositionedObjectLayoutType.WRAP_NONE;
        const runtimeDrawing = getDocsOverlayRuntimeDrawing(
            drawingOrigin,
            currentDrawing,
            drawing.customBlockRenderViewport ? { width: skeletonWidth, height: skeletonHeight } : undefined
        );
        const { angle = skeletonAngle, size } = runtimeDrawing.docTransform;
        const height = size?.height ?? skeletonHeight;
        const width = size?.width ?? skeletonWidth;
        const { left: clipOffsetLeft, top: clipOffsetTop } = context.clipOffset ?? {};
        const behindText = getDocsDrawingBehindText({ drawingOrigin: runtimeDrawing, hostPage: context.hostPage });
        const { isMultiTransform = BooleanNumber.FALSE } = runtimeDrawing;
        const clipPage = getDocsDrawingClipPage({
            drawing: { behindText, transform: { width, height } },
            hostPage: context.hostPage,
            page: context.page,
        });
        const clipBounds = getDocsDrawingPageClipBounds({
            docsLeft: context.docsLeft,
            docsTop: context.docsTop,
            pageOffsetLeft: context.pageOffsetLeft,
            pageOffsetTop: context.pageOffsetTop,
            clipOffsetLeft,
            clipOffsetTop,
            page: clipPage,
            drawingLayoutType: runtimeDrawing.layoutType,
            overflowClipBounds: context.overflowClipBounds,
        });
        const anchorPage = getDocsPageRelativeDrawingAnchorPage({
            page: context.page,
            clipPage,
            hostPage: context.hostPage,
            drawingLayoutType: runtimeDrawing.layoutType,
        });
        // Body drawings that participate in layout use the published skeleton geometry directly.
        // Only header/footer host-page stories and live WRAP_NONE overlays project from the model.
        const projectionAnchorPage = getDocsPageRelativeProjectionAnchorPage({
            anchorPage,
            hostPage: context.hostPage,
            drawingLayoutType: runtimeDrawing.layoutType,
            isLiveOverlay,
        });
        const pageRelativeLeft = projectionAnchorPage != null
            ? getDocsPageRelativeDrawingLeft({
                hostPage: projectionAnchorPage,
                positionH: runtimeDrawing.docTransform.positionH,
                width,
            })
            : undefined;
        const pageRelativeTop = projectionAnchorPage != null
            ? getDocsPageRelativeDrawingTop({
                hostPage: projectionAnchorPage,
                positionV: runtimeDrawing.docTransform.positionV,
                height,
            })
            : undefined;
        const measuredPositionV = drawingOrigin.docTransform.positionV;
        const currentPositionV = runtimeDrawing.docTransform.positionV;
        let drawingTop = aTop;
        if (!Number.isFinite(context.page.pageHeight) &&
            measuredPositionV.relativeFrom === ObjectRelativeFromV.PAGE &&
            currentPositionV.relativeFrom === ObjectRelativeFromV.PAGE &&
            measuredPositionV.align == null && currentPositionV.align == null &&
            measuredPositionV.percent == null && currentPositionV.percent == null) {
            // Keep the measured continuous flow origin while overlay offsets change.
            drawingTop += (currentPositionV.posOffset ?? context.page.marginTop) -
                (measuredPositionV.posOffset ?? context.page.marginTop);
        }
        const transform: IDrawingTransformStateWithClipBounds = {
            left: (pageRelativeLeft ?? aLeft) + context.docsLeft +
                (pageRelativeLeft == null ? this._liquid.x : context.pageOffsetLeft),
            top: (pageRelativeTop ?? drawingTop) + context.docsTop +
                (pageRelativeTop == null ? this._liquid.y : context.pageOffsetTop),
            width,
            height,
            angle,
            flipX: runtimeDrawing.docTransform.flipX,
            flipY: runtimeDrawing.docTransform.flipY,
            clipBounds,
            pageFieldContext: this._getShapePageFieldContext(context, runtimeDrawing.drawingType),
        };
        mergePublishedDrawing(context.updateDrawingMap, {
            unitId: context.unitId,
            subUnitId: context.unitId,
            drawingId,
            behindText,
            selectable: context.selectable,
            transform,
            transforms: [transform],
            customBlockRenderViewport: drawing.customBlockRenderViewport,
            isMultiTransform,
        });
        if (runtimeDrawing.drawingType === DrawingTypeEnum.DRAWING_GROUP) {
            this._collectGroupChildren(drawingId, context, behindText, isMultiTransform, new Set([drawingId]));
        }
    }

    private _getShapePageFieldContext(context: IDrawingPositionContext, drawingType?: DrawingTypeEnum): IDocumentsConfig['pageFieldContext'] {
        const page = this._printPage?.page ?? context.hostPage ?? context.page;
        if (drawingType !== DrawingTypeEnum.DRAWING_SHAPE || !Number.isFinite(page.pageHeight) || page.pageNumber == null) {
            return undefined;
        }
        return {
            pageNumber: page.pageNumber,
            pageNumberFormat: page.pageNumberFormat,
            pageCount: this._printPage?.count ?? this._docSkeletonManagerService.getSkeleton()?.getSkeletonData()?.pages.length ?? 1,
        };
    }

    private _collectGroupChildren(
        groupId: string,
        context: IDrawingPositionContext,
        behindText: boolean,
        isMultiTransform: BooleanNumber,
        visited: Set<string>
    ): void {
        const { drawings } = collectDocDrawings(this._context.unit.getSnapshot());
        for (const child of Object.values(drawings)) {
            if (child.groupId !== groupId || visited.has(child.drawingId)) {
                continue;
            }
            visited.add(child.drawingId);
            const { size, positionH, positionV, angle, flipX, flipY } = child.docTransform;
            const transform = {
                left: positionH.posOffset ?? 0,
                top: positionV.posOffset ?? 0,
                width: size.width,
                height: size.height,
                angle,
                flipX,
                flipY,
                pageFieldContext: this._getShapePageFieldContext(context, child.drawingType),
            };
            mergePublishedDrawing(context.updateDrawingMap, {
                unitId: context.unitId,
                subUnitId: context.unitId,
                drawingId: child.drawingId,
                behindText,
                selectable: context.selectable,
                transform,
                transforms: [transform],
                isMultiTransform,
            });
            this._collectGroupChildren(child.drawingId, context, behindText, isMultiTransform, visited);
        }
    }

    private _calculateTableCellDrawingPositions(
        unitId: string,
        page: IDocumentSkeletonPage | IDocumentSkeletonHeaderFooter,
        docsLeft: number,
        docsTop: number,
        updateDrawingMap: Record<string, IDrawingParamsWithBehindText>,
        baseMarginTop: number,
        baseMarginLeft: number,
        selectable: boolean,
        overflowClipBounds?: IDrawingClipBounds
    ) {
        page.skeTables?.forEach((table) => {
            table.rows.forEach((row) => {
                row.cells.forEach((cell) => {
                    if (
                        (cell.skeDrawings?.size ?? 0) === 0 &&
                        (cell.skeTables?.size ?? 0) === 0 &&
                        (cell.skeColumnGroups?.size ?? 0) === 0
                    ) {
                        return;
                    }

                    const cellOffset = getDocsTableCellDrawingOffset(unitId, table, row, cell, this._printPage == null);
                    const marginTop = baseMarginTop + cellOffset.top;
                    const marginLeft = baseMarginLeft + cellOffset.left;

                    this._calculateDrawingPosition(
                        unitId,
                        cell,
                        docsLeft,
                        docsTop,
                        updateDrawingMap,
                        marginTop,
                        marginLeft,
                        undefined,
                        selectable,
                        { left: marginLeft, top: marginTop },
                        overflowClipBounds
                    );
                    this._calculateTableCellDrawingPositions(
                        unitId,
                        cell,
                        docsLeft,
                        docsTop,
                        updateDrawingMap,
                        marginTop,
                        marginLeft,
                        selectable,
                        overflowClipBounds
                    );
                    this._calculateColumnGroupDrawingPositions(
                        unitId,
                        cell,
                        docsLeft,
                        docsTop,
                        updateDrawingMap,
                        marginTop,
                        marginLeft,
                        selectable,
                        overflowClipBounds
                    );
                });
            });
        });
    }

    private _calculateColumnGroupDrawingPositions(
        unitId: string,
        page: IDocumentSkeletonPage | IDocumentSkeletonHeaderFooter,
        docsLeft: number,
        docsTop: number,
        updateDrawingMap: Record<string, IDrawingParamsWithBehindText>,
        baseMarginTop: number,
        baseMarginLeft: number,
        selectable: boolean,
        overflowClipBounds?: IDrawingClipBounds
    ): void {
        page.skeColumnGroups?.forEach((columnGroup) => {
            columnGroup.columns.forEach((column) => {
                const nestedPage = column.page;
                const marginTop = baseMarginTop + columnGroup.top + column.top + nestedPage.marginTop;
                const marginLeft = baseMarginLeft + columnGroup.left + column.left + nestedPage.marginLeft;
                const clipOffset = { left: marginLeft, top: marginTop };

                this._calculateDrawingPosition(
                    unitId,
                    nestedPage,
                    docsLeft,
                    docsTop,
                    updateDrawingMap,
                    marginTop,
                    marginLeft,
                    undefined,
                    selectable,
                    clipOffset,
                    overflowClipBounds
                );
                this._calculateTableCellDrawingPositions(
                    unitId,
                    nestedPage,
                    docsLeft,
                    docsTop,
                    updateDrawingMap,
                    marginTop,
                    marginLeft,
                    selectable,
                    overflowClipBounds
                );
                this._calculateColumnGroupDrawingPositions(
                    unitId,
                    nestedPage,
                    docsLeft,
                    docsTop,
                    updateDrawingMap,
                    marginTop,
                    marginLeft,
                    selectable,
                    overflowClipBounds
                );
            });
        });
    }

    private _drawingInitializeListener() {
        const init = () => {
            const skeleton = this._docSkeletonManagerService.getSkeleton();
            if (skeleton == null) {
                return;
            }

            this._drawingManagerService.initializeNotification(this._context.unitId);
            this._refreshDrawing(skeleton);
        };

        if (this._lifecycleService.stage >= LifecycleStages.Rendered) {
            if (this._docSkeletonManagerService.getSkeleton()) {
                init();
            } else {
                // wait render-unit ready
                setTimeout(init, 500);
            }
        } else {
            this.disposeWithMe(this._lifecycleService.lifecycle$.pipe(filter((stage) => stage === LifecycleStages.Rendered)).subscribe(init));
        }
    }
}

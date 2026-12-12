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

import type { DocumentDataModel, ICustomRange, ICustomTable, IParagraph, ITextRangeParam, Nullable } from '@univerjs/core';
import type {
    Documents,
    DocumentSkeleton,
    IBoundRectNoAngle,
    IDocsTableRenderViewport,
    IDocumentOffsetConfig,
    IDocumentSkeletonGlyph,
    IDocumentSkeletonLine,
    IDocumentSkeletonLineContext,
    IDocumentSkeletonPage,
    IDocumentSkeletonSection,
    IDocumentSkeletonTableCellGeometry,
    IRenderContext,
    IRenderModule,
} from '@univerjs/engine-render';
import {
    CustomRangeType,
    Disposable,
    DocumentFlavor,
    fromEventSubject,
    ICommandService,
    Inject,
    PresetListType,
    resolveDocumentParagraphBullet,
} from '@univerjs/core';
import { DocSkeletonManagerService } from '@univerjs/docs';
import {
    CURSOR_TYPE,
    documentSkeletonLineIterator,
    documentSkeletonTableIterator,
    getDocsTableRenderViewport,
    getDocsTableRenderViewportRevision,
    getDocumentReviewView,
    getTableIdAndSliceIndex,
    getTopmostDocsTableHit,
    lineIterator,
    PageLayoutType,
    TRANSFORM_CHANGE_OBSERVABLE_TYPE,
    Vector2,
} from '@univerjs/engine-render';
import { BehaviorSubject, distinctUntilChanged, filter, map, Subject, switchMap, take, tap, throttleTime } from 'rxjs';
import type { IDocHoverRangeGeometry } from './doc-hover-range-geometry';
import type { IDocIntervalIndex } from './doc-range-interval-index';
import { VIEWPORT_KEY } from '../basics/docs-view-key';
import { DOC_REVIEW_OPERATION_ID } from '../commands/operations/doc-review.operation';
import { DOC_VERTICAL_PADDING } from '../types/const/padding';
import { buildDocHoverRangeGeometry, findDocHoverRangeCandidates } from './doc-hover-range-geometry';
import { transformOffset2Bound } from './doc-popup-manager.service';
import { buildDocIntervalIndex, visitDocIntervals } from './doc-range-interval-index';
import { findDocRangeNodePositions, NodePositionConvertToCursor } from './selection/convert-text-range';
import { getLineBounding } from './selection/text-range';

export interface ICustomRangeBound {
    customRange: ICustomRange;
    rects: IBoundRectNoAngle[];
    segmentId?: string;
    segmentPageIndex: number;
}

interface IRangeBoundsSnapshot {
    tableIds: ReadonlySet<string>;
    tableViewports: string;
    bounds: ICustomRangeBound[];
}

interface ICachedBodyRange {
    tableIds: ReadonlySet<string>;
    tableViewports: string;
    bound: ICustomRangeBound | null;
}

interface ICustomRangeBoundsCache {
    model: DocumentDataModel;
    modelRevision: number;
    bodyRangeCount: number;
    pageCount: number;
    lastPage: IDocumentSkeletonPage | undefined;
    lastOffset: number | undefined;
    bodyBounds: Map<ICustomRange, ICachedBodyRange>;
    tables: IDocIntervalIndex<ICustomTable>;
    hoverGeometry?: IDocHoverRangeGeometry | null;
    hoverWindow?: IRangeBoundsSnapshot & { top: number; bottom: number };
    allBounds?: IRangeBoundsSnapshot;
}

export interface IBulletBound {
    rect: IBoundRectNoAngle;
    segmentId?: string;
    segmentPageIndex: number;
    paragraph: IParagraph;
}

const calcDocRangePositions = (range: ITextRangeParam, documents: Documents, skeleton: DocumentSkeleton, pageIndex: number): IBoundRectNoAngle[] | undefined => {
    const skeletonData = skeleton.getSkeletonData();
    let end = range.collapsed ? range.startOffset : range.endOffset - 1;
    if (range.segmentId) {
        const root = Array.from(skeletonData?.skeFooters.get(range.segmentId)?.values() ?? [])[0] ?? Array.from(skeletonData?.skeHeaders.get(range.segmentId)?.values() ?? [])[0];
        if (root) {
            end = Math.min(root.ed, end);
        }
    }
    // SDTs may wrap a cell, row, table, or block. Their structural sentinels do not
    // have glyphs, so resolve the first and last visible positions inside the range.
    const positions = findDocRangeNodePositions(skeleton, range.startOffset, end, range.segmentId, pageIndex);
    if (!positions) {
        return;
    }

    const documentOffsetConfig = documents.getOffsetConfig();
    const convertor = new NodePositionConvertToCursor(documentOffsetConfig, skeleton);
    const { borderBoxPointGroup } = convertor.getRangePointData(positions.startPosition, positions.endPosition);
    const bounds = getLineBounding(borderBoxPointGroup);

    return bounds.map((rect) => ({
        top: rect.top + documentOffsetConfig.docsTop - DOC_VERTICAL_PADDING,
        bottom: rect.bottom + documentOffsetConfig.docsTop + DOC_VERTICAL_PADDING,
        left: rect.left + documentOffsetConfig.docsLeft,
        right: rect.right + documentOffsetConfig.docsLeft,
    }));
};

interface ICustomRangeBoundBase {
    paragraphStart: number;
    paragraphEnd: number;
    startIndex: number;
    rect: IBoundRectNoAngle;
    fisrtLine: IBoundRectNoAngle;
}

const calcDocParagraphPositions = (sections: IDocumentSkeletonSection[], top: number, left: number, pageWidth: number): ICustomRangeBoundBase[] => {
    const paragraphBounds: ICustomRangeBoundBase[] = [];
    for (const section of sections) {
        const sectionTop = section.top;
        for (const column of section.columns) {
            const columnLeft = column.left;
            const width = section.colCount === 1 ? pageWidth : column.width;
            let currentParagraph: ICustomRangeBoundBase | null = null;
            for (const line of column.lines) {
                const startIndex = line.paragraphIndex;
                if (line.paragraphStart) {
                    if (currentParagraph) {
                        paragraphBounds.push(currentParagraph);
                        currentParagraph = null;
                    }
                    const lineRect = {
                        top: top + sectionTop + line.top,
                        left: left + columnLeft,
                        right: left + columnLeft + width,
                        bottom: top + sectionTop + line.top + line.lineHeight,
                    };
                    currentParagraph = {
                        paragraphStart: line.st,
                        paragraphEnd: startIndex,
                        startIndex,
                        rect: lineRect,
                        fisrtLine: {
                            top: top + sectionTop + line.top + line.marginTop + line.paddingTop,
                            left: left + columnLeft,
                            right: left + columnLeft + width,
                            bottom: top + sectionTop + line.top + line.marginTop + line.paddingTop + line.contentHeight,
                        },
                    };
                } else {
                    if (currentParagraph && currentParagraph.startIndex === startIndex) {
                        currentParagraph.rect.bottom = top + sectionTop + line.top + line.lineHeight;
                    }
                }
            }

            if (currentParagraph) {
                paragraphBounds.push(currentParagraph);
            }
        }
    }

    return paragraphBounds;
};

const calcParagraphPositionsFromLineContexts = (
    contexts: IDocumentSkeletonLineContext[],
    docsLeft: number,
    docsTop: number
): ICustomRangeBoundBase[] => {
    const paragraphBounds: ICustomRangeBoundBase[] = [];
    const currentParagraphs = new Map<string, ICustomRangeBoundBase>();

    for (const context of contexts) {
        const { column, line, lineWidth, pageLeft, sectionTop } = context;
        const startIndex = line.paragraphIndex;
        const columnLeft = pageLeft + column.left + docsLeft;
        const lineTop = sectionTop + line.top + docsTop;
        const lineBottom = getParagraphLineBottom(context, lineTop);
        const key = `${context.source}:${context.pageIndex}:${pageLeft}:${column.left}:${startIndex}`;

        if (line.paragraphStart) {
            const currentParagraph = currentParagraphs.get(key);
            if (currentParagraph) {
                paragraphBounds.push(currentParagraph);
            }

            currentParagraphs.set(key, {
                paragraphStart: line.st,
                paragraphEnd: startIndex,
                startIndex,
                rect: {
                    top: lineTop,
                    left: columnLeft,
                    right: columnLeft + lineWidth,
                    bottom: lineBottom,
                },
                fisrtLine: {
                    top: lineTop + line.marginTop + line.paddingTop,
                    left: columnLeft,
                    right: columnLeft + lineWidth,
                    bottom: lineTop + line.marginTop + line.paddingTop + line.contentHeight,
                },
            });
        } else {
            const currentParagraph = currentParagraphs.get(key);
            if (currentParagraph) {
                currentParagraph.rect.bottom = lineBottom;
            }
        }
    }

    paragraphBounds.push(...currentParagraphs.values());

    return paragraphBounds;
};

function getParagraphLineBottom(context: IDocumentSkeletonLineContext, lineTop: number): number {
    const lineBottom = lineTop + context.line.lineHeight;
    if (context.source !== 'column' || context.line !== context.column.lines[context.column.lines.length - 1] || !Number.isFinite(context.page.pageHeight)) {
        return lineBottom;
    }

    const pageTop = lineTop - context.line.top - context.section.top;
    return Math.max(lineBottom, pageTop + context.page.pageHeight);
}

export const calcDocGlyphPosition = (glyph: IDocumentSkeletonGlyph, documents: Documents, skeleton: DocumentSkeleton, pageIndex = -1): IBoundRectNoAngle | undefined => {
    const start = skeleton.findPositionByGlyph(glyph, pageIndex);
    if (!start) {
        return;
    }

    const documentOffsetConfig = documents.getOffsetConfig();
    const startPosition = { ...start, isBack: true };
    const convertor = new NodePositionConvertToCursor(documentOffsetConfig, skeleton);
    const { borderBoxPointGroup } = convertor.getRangePointData(startPosition, startPosition);
    const bounds = getLineBounding(borderBoxPointGroup);
    const rect = bounds[0];
    if (!rect) {
        return;
    }

    return {
        top: rect.top + documentOffsetConfig.docsTop,
        bottom: rect.bottom + documentOffsetConfig.docsTop,
        left: rect.left + documentOffsetConfig.docsLeft,
        right: rect.left + documentOffsetConfig.docsLeft + glyph.width,
    };
};

const LIST_MARKER_FALLBACK_HIT_WIDTH = 36;

export function getListMarkerFallbackHit(
    paragraphBound: Pick<IMutiPageParagraphBound, 'firstLine' | 'pageIndex' | 'rect' | 'segmentId'>,
    paragraph: Pick<IParagraph, 'bullet' | 'startIndex'> | undefined,
    point: { x: number; y: number }
): IBulletBound | null {
    const markerBound = getListMarkerFallbackBound(paragraphBound, paragraph);

    if (!markerBound || !isPointInRect(point.x, point.y, markerBound.rect)) {
        return null;
    }

    return markerBound;
}

export function getListParagraphContextMenuHit(
    paragraphBound: Pick<IMutiPageParagraphBound, 'firstLine' | 'pageIndex' | 'rect' | 'segmentId'>,
    paragraph: Pick<IParagraph, 'bullet' | 'startIndex'> | undefined,
    point: { x: number; y: number }
): IBulletBound | null {
    return getListMarkerFallbackHit(paragraphBound, paragraph, point);
}

export function isChecklistListType(listType?: string): boolean {
    return listType === PresetListType.CHECK_LIST || listType === PresetListType.CHECK_LIST_CHECKED;
}

export function getListMarkerFallbackBound(
    paragraphBound: Pick<IMutiPageParagraphBound, 'firstLine' | 'pageIndex' | 'rect' | 'segmentId'>,
    paragraph: Pick<IParagraph, 'bullet' | 'startIndex'> | undefined
): IBulletBound | null {
    if (!paragraph?.bullet) {
        return null;
    }

    return {
        paragraph: paragraph as IParagraph,
        rect: {
            bottom: paragraphBound.firstLine.bottom,
            left: paragraphBound.rect.left,
            right: Math.min(paragraphBound.rect.right, paragraphBound.rect.left + LIST_MARKER_FALLBACK_HIT_WIDTH),
            top: paragraphBound.firstLine.top,
        },
        segmentId: paragraphBound.segmentId,
        segmentPageIndex: paragraphBound.pageIndex,
    };
}

interface ICustomRangeActive {
    range: ICustomRange;
    segmentId?: string;
    segmentPageIndex: number;
    rects: IBoundRectNoAngle[];
}

interface ICustomRangeClickEvent extends ICustomRangeActive {
    ctrlKey: boolean;
    metaKey: boolean;
}

interface IBulletActive {
    paragraph: IParagraph;
    segmentId?: string;
    segmentPageIndex: number;
    rect: IBoundRectNoAngle;
}

export interface IMutiPageParagraphBound {
    rect: IBoundRectNoAngle;
    paragraphStart: number;
    paragraphEnd: number;
    startIndex: number;
    rects: IBoundRectNoAngle[];
    pageIndex: number;
    segmentId?: string;
    firstLine: IBoundRectNoAngle;
}

export interface ITableParagraphBound {
    rect: IBoundRectNoAngle;
    paragraphStart: number;
    paragraphEnd: number;
    startIndex: number;
    pageIndex: number;
    segmentId?: string;
    rowIndex: number;
    colIndex: number;
    firstLine: IBoundRectNoAngle;
    tableId: string;
}

export interface ITableBound {
    rect: IBoundRectNoAngle;
    pageIndex: number;
    tableId: string;
}

export interface ITableCellBound {
    rect: IBoundRectNoAngle;
    pageIndex: number;
    rowIndex: number;
    colIndex: number;
    tableId: string;
}

interface ITableCellGeometryEntry {
    cellGeometry: IDocumentSkeletonTableCellGeometry;
    pageIndex: number;
    segmentId?: string;
}

const HOVER_SCROLL_BUFFER_RATIO = 0.5;
const TABLE_BLOCK_MENU_HOVER_GUTTER_LEFT = 72;
const TABLE_BLOCK_MENU_HOVER_GUTTER_TOP = 42;

function getTableViewportSignature(viewport: IDocsTableRenderViewport | null): string {
    return viewport == null
        ? ''
        : [viewport.scrollLeft, viewport.viewportWidth, viewport.contentWidth, viewport.leadingInsetLeft, viewport.trailingInsetRight].join(':');
}

// A split row can display cell offsets outside the body's page range.
function getRenderedPageExtent(page: IDocumentSkeletonPage): { start: number; end: number } {
    let start = page.st;
    let end = page.ed;
    const visit = (fragment: IDocumentSkeletonPage) => {
        if (fragment.st >= 0 && fragment.ed >= fragment.st) {
            start = start < 0 ? fragment.st : Math.min(start, fragment.st);
            end = Math.max(end, fragment.ed);
        }
        for (const table of fragment.skeTables.values()) {
            for (const row of table.rows) {
                for (const cell of row.cells) {
                    if (!cell.isMergedCellCovered) visit(cell);
                }
            }
        }
        for (const group of fragment.skeColumnGroups.values()) {
            for (const column of group.columns) {
                if (column.st >= 0 && column.ed >= column.st) {
                    start = start < 0 ? column.st : Math.min(start, column.st);
                    end = Math.max(end, column.ed);
                }
                visit(column.page);
            }
        }
    };
    visit(page);
    return { start, end };
}

function findHoverPageIndex(
    skeleton: DocumentSkeleton,
    pages: IDocumentSkeletonPage[],
    point: { x: number; y: number },
    config: IDocumentOffsetConfig
): number {
    const { docsLeft, docsTop, pageLayoutType = PageLayoutType.VERTICAL, pageMarginLeft, pageMarginTop } = config;
    if (pageLayoutType === PageLayoutType.AUTO) {
        return skeleton.findEditAreaByCoord(Vector2.create(point.x - docsLeft, point.y - docsTop), config).pageNumber;
    }

    const vertical = pageLayoutType === PageLayoutType.VERTICAL;
    const offset = vertical ? point.y - docsTop : point.x - docsLeft;
    const gap = vertical ? pageMarginTop : pageMarginLeft;
    let end = 0;
    for (const [index, page] of pages.entries()) {
        end += (vertical ? page.pageHeight : page.pageWidth) + gap;
        // Include the gap in the preceding page's window. Exact rectangles on both
        // sides still decide hits, including selection padding beyond a page edge.
        if (offset <= end) return index;
    }
    return pages.length - 1;
}

function hasStoryCustomRanges(unit: DocumentDataModel, segmentId?: string): boolean {
    return Boolean(segmentId && unit.getSelfOrHeaderFooterModel(segmentId)?.getBody()?.customRanges?.length);
}

function isPointInRect(x: number, y: number, rect: IBoundRectNoAngle) {
    const { left, right, top, bottom } = rect;
    if (x >= left && x <= right && y >= top && y <= bottom) {
        return true;
    }
    return false;
}

function getRectArea(rect: IBoundRectNoAngle) {
    return Math.max(0, rect.right - rect.left) * Math.max(0, rect.bottom - rect.top);
}

function isRectContainingRect(outer: IBoundRectNoAngle, inner: IBoundRectNoAngle) {
    return outer.left <= inner.left &&
        outer.right >= inner.right &&
        outer.top <= inner.top &&
        outer.bottom >= inner.bottom;
}

function getParagraphTextRangeLength(bound: Pick<IMutiPageParagraphBound, 'paragraphEnd' | 'paragraphStart'>) {
    return Math.max(0, bound.paragraphEnd - bound.paragraphStart);
}

function getMostSpecificParagraphBound(bounds: IMutiPageParagraphBound[]) {
    return bounds.sort((left, right) =>
        getRectArea(left.rect) - getRectArea(right.rect) ||
        getParagraphTextRangeLength(left) - getParagraphTextRangeLength(right)
    )[0];
}

function removeContainerParagraphBounds<T extends Pick<IMutiPageParagraphBound, 'rect'>>(bounds: T[]) {
    return bounds.filter((bound) => !bounds.some((other) => (
        other !== bound &&
        getRectArea(other.rect) < getRectArea(bound.rect) &&
        isRectContainingRect(bound.rect, other.rect)
    )));
}

export function getTableBlockMenuHoverRect(tableRect: IBoundRectNoAngle): IBoundRectNoAngle {
    return {
        bottom: tableRect.bottom,
        left: tableRect.left - TABLE_BLOCK_MENU_HOVER_GUTTER_LEFT,
        right: tableRect.right,
        top: tableRect.top - TABLE_BLOCK_MENU_HOVER_GUTTER_TOP,
    };
}

export function getTableHorizontalViewportGeometry(tableLeft: number, tableWidth: number, viewport: Nullable<IDocsTableRenderViewport>) {
    const hasHorizontalViewport = hasHorizontalTableViewport(viewport);
    const visibleLeft = hasHorizontalViewport
        ? tableLeft - (viewport.leadingInsetLeft ?? 0)
        : tableLeft;

    return {
        scrollLeft: hasHorizontalViewport ? viewport.scrollLeft : 0,
        visibleLeft,
        visibleRight: visibleLeft + (hasHorizontalViewport ? viewport.viewportWidth : tableWidth),
    };
}

function hasHorizontalTableViewport(viewport: Nullable<IDocsTableRenderViewport>): viewport is IDocsTableRenderViewport {
    return viewport != null &&
        (viewport.leadingInsetLeft ?? 0) + viewport.contentWidth + (viewport.trailingInsetRight ?? 0) > viewport.viewportWidth;
}

export class DocEventManagerService extends Disposable implements IRenderModule {
    private readonly _hoverCustomRanges$ = new BehaviorSubject<ICustomRangeActive[]>([]);
    readonly hoverCustomRanges$ = this._hoverCustomRanges$.pipe(distinctUntilChanged((pre, aft) => pre.length === aft.length && pre.every((item, i) => aft[i].range.rangeId === item.range.rangeId && aft[i].segmentId === item.segmentId && aft[i].segmentPageIndex === item.segmentPageIndex && aft[i].range.startIndex === item.range.startIndex)));
    readonly hoverCustomRangesRealTime$ = this._hoverCustomRanges$.asObservable();

    private readonly _clickCustomRanges$ = new Subject<ICustomRangeClickEvent>();
    readonly clickCustomRanges$ = this._clickCustomRanges$.asObservable();

    private readonly _pointerDownCustomRanges$ = new Subject<ICustomRangeActive[]>();
    readonly pointerDownCustomRanges$ = this._pointerDownCustomRanges$.asObservable();

    private readonly _hoverBullet$ = new Subject<Nullable<IBulletActive>>();
    readonly hoverBullet$ = this._hoverBullet$.pipe(distinctUntilChanged((pre, aft) => pre?.paragraph.startIndex === aft?.paragraph.startIndex && pre?.segmentId === aft?.segmentId && pre?.segmentPageIndex === aft?.segmentPageIndex));

    private readonly _clickBullet$ = new Subject<IBulletActive>();
    readonly clickBullets$ = this._clickBullet$.asObservable();

    private readonly _contextMenuBullet$ = new Subject<IBulletActive & { x: number; y: number }>();
    readonly contextMenuBullets$ = this._contextMenuBullet$.asObservable();

    private readonly _hoverParagraph$ = new BehaviorSubject<Nullable<IMutiPageParagraphBound>>(null);
    readonly hoverParagraph$ = this._hoverParagraph$.pipe(distinctUntilChanged((pre, aft) => pre?.startIndex === aft?.startIndex && pre?.segmentId === aft?.segmentId && pre?.pageIndex === aft?.pageIndex));
    readonly hoverParagraphRealTime$ = this._hoverParagraph$.asObservable();

    get hoverParagraph() {
        return this._hoverParagraph$.value;
    }

    private readonly _hoverParagraphLeft$ = new BehaviorSubject<Nullable<IMutiPageParagraphBound>>(null);
    readonly hoverParagraphLeft$ = this._hoverParagraphLeft$.pipe(distinctUntilChanged((pre, aft) => pre?.startIndex === aft?.startIndex && pre?.segmentId === aft?.segmentId && pre?.pageIndex === aft?.pageIndex));
    readonly hoverParagraphLeftRealTime$ = this._hoverParagraphLeft$.asObservable();

    get hoverParagraphLeft() {
        return this._hoverParagraphLeft$.value;
    }

    private readonly _hoverTableCell$ = new Subject<Nullable<ITableCellBound>>();
    readonly hoverTableCell$ = this._hoverTableCell$.pipe(distinctUntilChanged((pre, aft) => pre?.rowIndex === aft?.rowIndex && pre?.colIndex === aft?.colIndex && pre?.tableId === aft?.tableId && pre?.pageIndex === aft?.pageIndex));
    readonly hoverTableCellRealTime$ = this._hoverTableCell$.asObservable();

    private readonly _hoverTable$ = new Subject<Nullable<ITableBound>>();
    readonly hoverTable$ = this._hoverTable$.pipe(distinctUntilChanged((pre, aft) => pre?.tableId === aft?.tableId && pre?.pageIndex === aft?.pageIndex));
    readonly hoverTableRealTime$ = this._hoverTable$.asObservable();

    private _customRangeBoundsCache: ICustomRangeBoundsCache | null = null;

    private _bulletDirty = true;
    private _paragraphDirty = true;
    private _headingBounds?: Map<number, IMutiPageParagraphBound>;
    private _tableBoundsDirty = true;

    /**
     * cache the bounding of bullets,
     * it will be updated when the doc-skeleton is recalculated
     */
    private _bulletBounds: IBulletBound[] = [];
    /**
     * cache the bounding of paragraphs,
     * it will be updated when the doc-skeleton is recalculated
     */
    private _paragraphBounds: Map<number, IMutiPageParagraphBound> = new Map();
    private _paragraphLeftBounds: IMutiPageParagraphBound[] = [];
    private _tableParagraphBounds: Map<string, ITableParagraphBound[]> = new Map();
    private _tableParagraphBoundsByIndex: Map<number, ITableParagraphBound> = new Map();
    private _segmentParagraphBounds: Map<string, Map<number, IMutiPageParagraphBound[]>> = new Map();
    private _tableViewportSignature: string | object = '';

    private _tableCellBounds: Map<string, ITableCellBound[]> = new Map();
    private _tableCellGeometries: Map<string, ITableCellGeometryEntry[]> = new Map();
    private _tableCellPages = new Set<number>();
    private _tableBounds: Map<string, ITableBound> = new Map();

    private get _skeleton() {
        return this._docSkeletonManagerService.getSkeleton();
    }

    private get _documents() {
        return this._context.mainComponent as Documents;
    }

    constructor(
        private _context: IRenderContext<DocumentDataModel>,
        @Inject(DocSkeletonManagerService) private readonly _docSkeletonManagerService: DocSkeletonManagerService,
        @ICommandService private readonly _commands: ICommandService
    ) {
        super();

        this._initResetDirty();
        this._initEvents();
        this._initPointer();
    }

    override dispose() {
        this._customRangeBoundsCache = null;
        this._hoverCustomRanges$.complete();
        this._clickCustomRanges$.complete();
        this._pointerDownCustomRanges$.complete();
        super.dispose();
    }

    private _initPointer() {
        let preCursor = CURSOR_TYPE.TEXT;
        let pointing = false;
        this.disposeWithMe(this.hoverCustomRanges$.subscribe((ranges) => {
            const nextPointing = ranges.some(({ range }) => range.rangeType !== CustomRangeType.FIELD && range.rangeType !== CustomRangeType.BOOKMARK);
            if (nextPointing === pointing) {
                return;
            }
            pointing = nextPointing;
            if (pointing) {
                preCursor = this._context.scene.getCursor();
                this._context.scene.setCursor(CURSOR_TYPE.POINTER);
            } else {
                this._context.scene.setCursor(preCursor);
            }
        }));
    }

    private _initResetDirty() {
        const invalidateBounds = () => {
            this._customRangeBoundsCache = null;
            this._bulletDirty = true;
            this._paragraphDirty = true;
            this._headingBounds = undefined;
            this._tableBoundsDirty = true;
        };
        this.disposeWithMe(this._documents.onTransformChange$.subscribeEvent(invalidateBounds));
        this.disposeWithMe(this._skeleton.dirty$.subscribe(invalidateBounds));
        this.disposeWithMe(
            fromEventSubject(this._context.engine.onTransformChange$).pipe(
                filter((evt) => evt.type === TRANSFORM_CHANGE_OBSERVABLE_TYPE.resize)
            ).subscribe(invalidateBounds)
        );
        this.disposeWithMe(
            fromEventSubject(this._context.scene.onTransformChange$).pipe(
                filter((evt) => evt.type === TRANSFORM_CHANGE_OBSERVABLE_TYPE.scale)
            ).subscribe(invalidateBounds)
        );
    }

    private _initEvents() {
        this.disposeWithMe(fromEventSubject(this._context.scene.onPointerMove$).pipe(throttleTime(30, undefined, { leading: true, trailing: true })).subscribe((evt) => {
            if (evt.buttons > 0) {
                this._hoverBullet$.next(null);
                this._hoverCustomRanges$.next([]);
                this._hoverParagraph$.next(null);
                this._hoverParagraphLeft$.next(null);
                this._hoverTableCell$.next(null);
                this._hoverTable$.next(null);

                return;
            }

            const { x, y } = transformOffset2Bound(evt.offsetX, evt.offsetY, this._context.scene);
            this._hoverCustomRanges$.next(
                this._calcActiveRanges({ x, y })
            );
            this._hoverParagraph$.next(
                this._calcActiveParagraph({ x, y })
            );
            this._hoverParagraphLeft$.next(
                this._calcActiveParagraphLeft({ x, y })
            );
            this._hoverBullet$.next(
                this._calcActiveBullet({ x, y })
            );
        }));
        this.disposeWithMe(this._context.scene.onPointerEnter$.subscribeEvent(() => {
            this._hoverBullet$.next(null);
            this._hoverCustomRanges$.next([]);
        }));

        const onPointerDown$ = fromEventSubject(this._context.mainComponent!.onPointerDown$);
        const onPointerUp$ = fromEventSubject(this._context.scene!.onPointerUp$);
        this.disposeWithMe(onPointerDown$.pipe(
            tap((down) => {
                if (down.button !== 0) {
                    return;
                }

                const point = transformOffset2Bound(down.offsetX, down.offsetY, this._context.scene);
                this._pointerDownCustomRanges$.next(this._calcActiveRanges(point));
            }),
            switchMap((down) => onPointerUp$.pipe(take(1), map((up) => ({ down, up })))),
            filter(({ down, up }) => down.target === up.target && (down.button === 2 || up.timeStamp - down.timeStamp < 300))
        ).subscribe(({ down, up }) => {
            const point = transformOffset2Bound(down.offsetX, down.offsetY, this._context.scene);

            if (down.button === 2) {
                const bullet = this._calcActiveBullet(point) ?? this._calcActiveListParagraph(point);
                if (bullet) {
                    this._contextMenuBullet$.next({
                        ...bullet,
                        x: down.offsetX,
                        y: down.offsetY,
                    });
                }

                return;
            }

            if (down.button === 0 && Math.hypot(up.offsetX - down.offsetX, up.offsetY - down.offsetY) < 4) {
                const view = getDocumentReviewView(this._context.unit);
                if ((view === 'allMarkup' || view === 'simpleMarkup') && this._commands.hasCommand(DOC_REVIEW_OPERATION_ID)) {
                    const doc = this._documents;
                    const coord = doc.getInverseCoord(Vector2.FromArray([point.x, point.y]));
                    const hit = this._skeleton.findNodeByCoord(coord, doc.pageLayoutType, doc.pageMarginLeft, doc.pageMarginTop);
                    const revisionId = hit?.reviewMarker ?? (hit?.isInsideGlyph && hit.node.reviewLocation?.revisionId);
                    if (hit && revisionId) {
                        const unitId = this._context.unitId;
                        if (hit.reviewMarker) this._commands.syncExecuteCommand(DOC_REVIEW_OPERATION_ID, { unitId, value: 'allMarkup' });
                        this._commands.syncExecuteCommand(DOC_REVIEW_OPERATION_ID, {
                            unitId,
                            value: 'select',
                            revisionId,
                            pointerTarget: hit.reviewMarker ? 'marker' : hit.node.reviewLocation?.source,
                        });
                    }
                }
            }
            const ranges = this._calcActiveRanges(point);
            if (ranges.length) {
                const hyperlink = ranges.filter(({ range }) => range.rangeType === CustomRangeType.HYPERLINK).pop();
                const sdt = ranges.filter(({ range }) => range.rangeType === CustomRangeType.SDT)
                    .sort((left, right) => left.range.endIndex - left.range.startIndex -
                        (right.range.endIndex - right.range.startIndex))[0];
                this._clickCustomRanges$.next({
                    ...(hyperlink ?? sdt ?? ranges.pop()!),
                    ctrlKey: !!down.ctrlKey,
                    metaKey: !!down.metaKey,
                });
            }

            const bullet = this._calcActiveBullet(point);
            if (bullet) {
                this._clickBullet$.next(bullet);
            }
        }));
    }

    isPointerOnBullet(offsetX: number, offsetY: number): boolean {
        return Boolean(this._calcActiveBullet(transformOffset2Bound(offsetX, offsetY, this._context.scene)));
    }

    isPointerOnInteractiveRange(offsetX: number, offsetY: number): boolean {
        return this._calcActiveRanges(transformOffset2Bound(offsetX, offsetY, this._context.scene)).some(({ range }) => {
            if (range.rangeType === CustomRangeType.HYPERLINK) {
                return true;
            }
            return range.rangeType === CustomRangeType.SDT &&
                ['checkbox', 'date', 'dropDownList', 'comboBox', 'text', 'richText', 'picture'].includes(range.properties?.kind);
        });
    }

    isPointerOnNonChecklistBullet(offsetX: number, offsetY: number): boolean {
        const bullet = this._calcActiveBullet(transformOffset2Bound(offsetX, offsetY, this._context.scene));

        return Boolean(bullet && !isChecklistListType(bullet.paragraph.bullet?.listType));
    }

    getBulletBounds(): IBulletBound[] {
        this._buildBulletBounds();

        return [...this._bulletBounds];
    }

    getCustomRangeBounds(): ICustomRangeBound[] {
        return [...this._getAllCustomRangeBounds()];
    }

    getCustomRangeBound(range: ICustomRange, segmentId?: string, segmentPage = -1): ICustomRangeBound | undefined {
        if (segmentId) {
            return this._buildCustomRangeBound(range, segmentId, segmentPage) ?? undefined;
        }
        return this._getBodyCustomRangeBounds([range], this._getCustomRangeBoundsCache(), new Map()).bounds[0];
    }

    getListContextMenuBulletByOffset(offsetX: number, offsetY: number): Nullable<IBulletBound> {
        const point = transformOffset2Bound(offsetX, offsetY, this._context.scene);

        return this._calcActiveBullet(point) ?? this._calcActiveListParagraph(point);
    }

    private _buildCustomRangeBound(range: ICustomRange, segmentId: string | undefined, segmentPage: number): ICustomRangeBound | null {
        const textRange: ITextRangeParam = {
            startOffset: range.startIndex,
            endOffset: range.endIndex + 1,
            collapsed: false,
            segmentId,
        };

        try {
            const rects = calcDocRangePositions(textRange, this._documents, this._skeleton, segmentPage);
            return rects ? { customRange: range, rects, segmentId, segmentPageIndex: segmentPage } : null;
        } catch {
            // Structural wrappers can span incompatible nested page paths.
            // Keep them out of hit testing so inner controls still receive events.
            return null;
        }
    }

    private _getBodyCustomRangeBounds(
        ranges: readonly ICustomRange[],
        cache: ICustomRangeBoundsCache,
        viewportSignatures: Map<string, string>
    ): IRangeBoundsSnapshot {
        const bounds: ICustomRangeBound[] = [];
        const tableIds = new Set<string>();
        for (const range of ranges) {
            let entry = cache.bodyBounds.get(range);
            const rangeTableIds = entry?.tableIds ?? this._getCustomRangeTableIds(cache.tables, range);
            const tableViewports = this._getRangeViewportSignature(rangeTableIds, viewportSignatures);
            if (entry == null || entry.tableViewports !== tableViewports) {
                entry = {
                    tableIds: rangeTableIds,
                    tableViewports,
                    bound: this._buildCustomRangeBound(range, undefined, -1),
                };
                cache.bodyBounds.set(range, entry);
            }
            for (const tableId of rangeTableIds) {
                tableIds.add(tableId);
            }
            if (entry.bound != null) {
                bounds.push(entry.bound);
            }
        }
        return { bounds, tableIds, tableViewports: this._getRangeViewportSignature(tableIds, viewportSignatures) };
    }

    private _getCustomRangeTableIds(tables: IDocIntervalIndex<ICustomTable>, range: ICustomRange): ReadonlySet<string> {
        const tableIds = new Set<string>();
        visitDocIntervals(tables, range.startIndex, range.endIndex, ({ tableId }) => tableIds.add(tableId));
        return tableIds;
    }

    private _getCustomRangeBoundsCache(): ICustomRangeBoundsCache {
        const { unit } = this._context;
        const pages = this._skeleton.getSkeletonData()?.pages ?? [];
        const lastPage = pages[pages.length - 1];
        const modelRevision = unit.getMutationRevision();
        const body = unit.getBody();
        const bodyRangeCount = body?.customRanges?.length ?? 0;
        let cache = this._customRangeBoundsCache;
        if (cache == null || cache.model !== unit || cache.modelRevision !== modelRevision ||
            cache.bodyRangeCount !== bodyRangeCount || cache.pageCount !== pages.length || cache.lastPage !== lastPage || cache.lastOffset !== lastPage?.ed) {
            const tables = bodyRangeCount > 0 ? body?.tables ?? [] : [];
            cache = {
                model: unit,
                modelRevision,
                bodyRangeCount,
                pageCount: pages.length,
                lastPage,
                lastOffset: lastPage?.ed,
                bodyBounds: new Map(),
                tables: buildDocIntervalIndex(tables.map((table) => ({
                    start: table.startIndex,
                    end: table.endIndex - 1, // Model tables have an exclusive end; custom ranges are inclusive.
                    value: table,
                }))),
            };
            this._customRangeBoundsCache = cache;
        }
        return cache;
    }

    private _getAllCustomRangeBounds(): ICustomRangeBound[] {
        const cache = this._getCustomRangeBoundsCache();
        const viewportSignatures = new Map<string, string>();
        if (cache.allBounds != null &&
            cache.allBounds.tableViewports === this._getRangeViewportSignature(cache.allBounds.tableIds, viewportSignatures)) {
            return cache.allBounds.bounds;
        }
        const { unit } = this._context;
        const body = this._getBodyCustomRangeBounds(unit.getBody()?.customRanges ?? [], cache, viewportSignatures);
        cache.allBounds = { ...body, bounds: [...body.bounds, ...this._buildStoryCustomRangeBounds()] };
        return cache.allBounds.bounds;
    }

    private _buildStoryCustomRangeBounds(firstPage = 0, lastPage = Infinity): ICustomRangeBound[] {
        const { unit } = this._context;
        const bounds: ICustomRangeBound[] = [];
        const pages = this._skeleton.getSkeletonData()?.pages ?? [];
        for (let pageIndex = firstPage; pageIndex < pages.length && pageIndex <= lastPage; pageIndex++) {
            const page = pages[pageIndex];
            for (const segmentId of [page.headerId, page.footerId]) {
                if (!segmentId) {
                    continue;
                }
                const ranges = unit.getSelfOrHeaderFooterModel(segmentId)?.getBody()?.customRanges ?? [];
                for (const range of ranges) {
                    const bound = this._buildCustomRangeBound(range, segmentId, pageIndex);
                    if (bound != null) {
                        bounds.push(bound);
                    }
                }
            }
        }
        return bounds;
    }

    private _calcActiveRanges(point: { x: number; y: number }): ICustomRangeActive[] {
        const { scene, unit } = this._context;
        const viewport = scene.getViewport(VIEWPORT_KEY.VIEW_MAIN);
        const flavor = unit.getSnapshot().documentStyle.documentFlavor;
        const pages = this._skeleton.getSkeletonData()?.pages ?? [];
        if (flavor === DocumentFlavor.TRADITIONAL && pages.length > 1) {
            const pageNumber = findHoverPageIndex(this._skeleton, pages, point, this._documents.getOffsetConfig());
            const page = pages[pageNumber];
            if (page && page.st >= 0 && page.ed >= page.st) {
                // Include neighbors for selection padding at page edges. Preserve model order for nested fields.
                const first = Math.max(0, pageNumber - 1);
                const last = Math.min(pages.length - 1, pageNumber + 1);
                const nearby = pages.slice(first, last + 1).map(getRenderedPageExtent);
                const ranges = (unit.getBody()?.customRanges ?? []).filter((range) =>
                    !Number.isSafeInteger(range.startIndex) || !Number.isSafeInteger(range.endIndex) || range.endIndex < range.startIndex ||
                    nearby.some(({ start, end }) => start >= 0 && range.startIndex <= end && range.endIndex >= start));
                const body = this._getBodyCustomRangeBounds(ranges, this._getCustomRangeBoundsCache(), new Map());
                return this._hitCustomRangeBounds(point, [...body.bounds, ...this._buildStoryCustomRangeBounds(first, last)]);
            }
        }
        if (flavor !== DocumentFlavor.MODERN || viewport?.isActive !== true) {
            return this._hitCustomRangeBounds(point, this._getAllCustomRangeBounds());
        }

        if (pages.length === 0) {
            return [];
        }
        const [page] = pages;
        const height = viewport.viewBound.bottom - viewport.viewBound.top;
        const { y: top } = transformOffset2Bound(0, viewport.top, scene);
        const bottom = top + height;
        if (
            pages.length !== 1 || !Number.isFinite(top) || !Number.isFinite(bottom) || height <= 0 ||
            point.y < top || point.y > bottom ||
            hasStoryCustomRanges(unit, page.headerId) || hasStoryCustomRanges(unit, page.footerId)
        ) {
            return this._hitCustomRangeBounds(point, this._getAllCustomRangeBounds());
        }

        const ranges = unit.getBody()?.customRanges;
        return ranges?.length ? this._hitCustomRangeBounds(point, this._getBufferedRangeBounds(page, ranges, top, bottom)) : [];
    }

    private _getBufferedRangeBounds(
        page: IDocumentSkeletonPage,
        ranges: readonly ICustomRange[],
        top: number,
        bottom: number
    ): ICustomRangeBound[] {
        const cache = this._getCustomRangeBoundsCache();
        if (cache.hoverGeometry === undefined) {
            cache.hoverGeometry = buildDocHoverRangeGeometry(page, this._documents.getOffsetConfig().docsTop, ranges);
        }
        if (cache.hoverGeometry === null) {
            return this._getAllCustomRangeBounds();
        }
        const window = cache.hoverWindow;
        const viewportSignatures = new Map<string, string>();
        if (window != null && top >= window.top && bottom <= window.bottom &&
            window.tableViewports === this._getRangeViewportSignature(window.tableIds, viewportSignatures)) {
            return window.bounds;
        }

        const buffer = (bottom - top) * HOVER_SCROLL_BUFFER_RATIO;
        const windowTop = top - buffer;
        const windowBottom = bottom + buffer;
        const candidates = findDocHoverRangeCandidates(cache.hoverGeometry, windowTop, windowBottom);
        const body = this._getBodyCustomRangeBounds(candidates, cache, viewportSignatures);
        const bounds = body.bounds.filter((layout) => layout.rects.some((rect) => rect.top <= windowBottom && rect.bottom >= windowTop));
        cache.hoverWindow = { ...body, top: windowTop, bottom: windowBottom, bounds };
        return bounds;
    }

    private _getRangeViewportSignature(tableIds: ReadonlySet<string>, viewportSignatures: Map<string, string>): string {
        if (tableIds.size === 0) {
            return '';
        }
        const parts: string[] = [];
        for (const tableId of tableIds) {
            let signature = viewportSignatures.get(tableId);
            if (signature === undefined) {
                signature = getTableViewportSignature(getDocsTableRenderViewport(this._context.unitId, tableId));
                viewportSignatures.set(tableId, signature);
            }
            parts.push(signature);
        }
        return parts.join('|');
    }

    private _hitCustomRangeBounds({ x, y }: { x: number; y: number }, bounds: ICustomRangeBound[]): ICustomRangeActive[] {
        const matchedRanges = bounds.filter((layout) => {
            return layout.rects.some((rect) => isPointInRect(x, y, rect));
        });
        return matchedRanges.map(
            (range) => ({
                segmentId: range.segmentId,
                range: range.customRange,
                segmentPageIndex: range.segmentPageIndex,
                rects: range.rects,
            })
        );
    }

    private _buildBulletBounds() {
        if (!this._bulletDirty) {
            return;
        }
        this._bulletDirty = false;
        this._bulletBounds = [];
        const data = this._skeleton.getSkeletonData();
        if (!data) {
            return;
        }

        const snapshot = this._context.unit.getSnapshot();
        const paragraphsBySegment = new Map<string | undefined, Map<number, IParagraph>>();
        const collect = (pages: IDocumentSkeletonPage[], segmentId?: string, segmentPageIndex = -1) => {
            let paragraphs = paragraphsBySegment.get(segmentId);
            if (!paragraphs) {
                paragraphs = new Map<number, IParagraph>();
                const body = this._context.unit.getSelfOrHeaderFooterModel(segmentId)?.getBody();
                for (const paragraph of body?.paragraphs ?? []) {
                    const bullet = resolveDocumentParagraphBullet(snapshot, paragraph);
                    if (bullet && !paragraphs.has(paragraph.startIndex)) {
                        paragraphs.set(paragraph.startIndex, { ...paragraph, bullet });
                    }
                }
                paragraphsBySegment.set(segmentId, paragraphs);
            }
            if (!paragraphs.size) {
                return;
            }

            const collectLine = (line: IDocumentSkeletonLine) => {
                const paragraph = line.paragraphStart && paragraphs.get(line.paragraphIndex);
                const glyph = line.divides?.[0]?.glyphGroup?.[0];
                if (paragraph && glyph) {
                    const rect = calcDocGlyphPosition(glyph, this._documents, this._skeleton, segmentPageIndex);
                    if (rect) {
                        this._bulletBounds.push({ rect, segmentId, segmentPageIndex, paragraph });
                    }
                }
            };
            for (const page of pages) {
                lineIterator([page], collectLine);
                page.skeTables?.forEach((table) => table.rows.forEach((row) => lineIterator(row.cells, collectLine)));
            }
        };

        collect(data.pages);
        data.pages.forEach((page, index) => {
            const header = page.headerId && data.skeHeaders.get(page.headerId)?.get(page.headerLayoutKey ?? page.pageWidth);
            if (header) {
                collect([header], page.headerId, index);
            }
            const footer = page.footerId && data.skeFooters.get(page.footerId)?.get(page.footerLayoutKey ?? page.pageWidth);
            if (footer) {
                collect([footer], page.footerId, index);
            }
        });
    }

    private _calcActiveBullet(evt: { x: number; y: number }) {
        this._buildBulletBounds();

        const { x, y } = evt;
        const bullet = this._bulletBounds.find((layout) => isPointInRect(x, y, layout.rect));
        if (bullet) {
            return bullet;
        }

        const paragraphBound = this._calcActiveParagraph(evt);
        if (!paragraphBound) {
            return null;
        }

        return getListMarkerFallbackHit(
            paragraphBound,
            this._getParagraphByStartIndex(paragraphBound.startIndex, paragraphBound.segmentId),
            evt
        );
    }

    private _calcActiveListParagraph(evt: { x: number; y: number }) {
        const paragraphBound = this._calcActiveParagraph(evt);
        if (!paragraphBound) {
            return null;
        }

        return getListParagraphContextMenuHit(
            paragraphBound,
            this._getParagraphByStartIndex(paragraphBound.startIndex, paragraphBound.segmentId),
            evt
        );
    }

    private _getParagraphByStartIndex(startIndex: number, segmentId?: string): IParagraph | undefined {
        const paragraph = this._context.unit.getSelfOrHeaderFooterModel(segmentId)?.getBody()?.paragraphs?.find((paragraph) => paragraph.startIndex === startIndex);
        return paragraph && { ...paragraph, bullet: resolveDocumentParagraphBullet(this._context.unit.getSnapshot(), paragraph) };
    }

    private _buildParagraphBoundsBySegment(segmentId?: string, indices?: ReadonlySet<number>) {
        const skeletonData = this._skeleton.getSkeletonData();
        const documents = this._documents;
        const documentOffsetConfig = documents.getOffsetConfig();
        if (!skeletonData) {
            return null;
        }

        const calc = (pages: IDocumentSkeletonPage[]) => {
            const paragraphMap: Map<number, IMutiPageParagraphBound> = new Map();

            const addParagraphBoundsToMap = (
                map: Map<number, IMutiPageParagraphBound>,
                bounds: ICustomRangeBoundBase[],
                pageIndex: number,
                segmentId?: string
            ) => {
                bounds.forEach((bound) => {
                    if (!map.has(bound.startIndex)) {
                        map.set(bound.startIndex, {
                            rect: bound.rect,
                            paragraphStart: bound.paragraphStart,
                            paragraphEnd: bound.paragraphEnd,
                            startIndex: bound.startIndex,
                            rects: [bound.rect],
                            pageIndex,
                            segmentId,
                            firstLine: bound.fisrtLine,
                        });
                    } else {
                        const current = map.get(bound.startIndex);
                        if (current) {
                            current.rect.bottom = bound.rect.bottom;
                            current.rects.push(bound.rect);
                        }
                    }
                });
            };

            const lineContextsBySource = new Map<number, IDocumentSkeletonLineContext[]>();
            documentSkeletonLineIterator(pages, {
                includeTableCells: false,
                pageAlignmentWidth: documentOffsetConfig.pageAlignmentWidth,
                docsLeft: documentOffsetConfig.docsLeft,
                pageMarginTop: documentOffsetConfig.pageMarginTop,
                unitId: this._context.unitId,
            }, (context) => {
                if (indices && !indices.has(context.line.paragraphIndex)) {
                    return;
                }

                const lineContexts = lineContextsBySource.get(context.pageIndex) ?? [];
                lineContexts.push(context);
                lineContextsBySource.set(context.pageIndex, lineContexts);
            });

            lineContextsBySource.forEach((contexts, pageIndex) => {
                addParagraphBoundsToMap(
                    paragraphMap,
                    calcParagraphPositionsFromLineContexts(contexts, documentOffsetConfig.docsLeft, documentOffsetConfig.docsTop),
                    pageIndex,
                    segmentId
                );
            });

            return paragraphMap;
        };

        if (segmentId) {
            const page = skeletonData.skeFooters.get(segmentId)?.values() ?? skeletonData.skeHeaders.get(segmentId)?.values();
            if (!page) {
                return null;
            }
            return calc(Array.from(page));
        }

        return calc(skeletonData.pages);
    }

    private _buildParagraphBounds() {
        if (!this._paragraphDirty) {
            return;
        }
        this._paragraphDirty = false;
        this._tableParagraphBounds = new Map();
        this._tableParagraphBoundsByIndex = new Map();
        this._paragraphBounds = this._buildParagraphBoundsBySegment() ?? new Map();
        this._paragraphLeftBounds = Array.from(this._paragraphBounds.values()).map((bound) => ({
            ...bound,
            rect: {
                left: bound.rect.left - 60,
                right: bound.rect.left,
                top: bound.rect.top,
                bottom: bound.rect.bottom,
            },
        }));
        this._segmentParagraphBounds.clear();
        const handleSegment = (segmentId: string) => {
            if (!this._segmentParagraphBounds.has(segmentId)) {
                this._segmentParagraphBounds.set(segmentId, this._buildParagraphBoundsBySegment(segmentId) ?? new Map());
            }
        };

        this._skeleton.getSkeletonData()?.pages.forEach((page) => {
            if (page.headerId) {
                handleSegment(page.headerId);
            }

            if (page.footerId) {
                handleSegment(page.footerId);
            }
        });
    }

    private _buildTableBounds() {
        const tableViewportSignature = getDocsTableRenderViewportRevision(this._context.unitId) ?? this._getTableViewportSignature();
        if (!this._tableBoundsDirty && this._tableViewportSignature === tableViewportSignature) {
            return;
        }

        this._tableBoundsDirty = false;
        this._tableViewportSignature = tableViewportSignature;
        this._tableBounds = new Map();
        this._tableCellBounds = new Map();
        this._tableCellGeometries = new Map();
        this._tableCellPages = new Set();
        this._tableParagraphBounds = new Map();
        this._tableParagraphBoundsByIndex = new Map();

        const skeletonData = this._skeleton.getSkeletonData();
        const pages = skeletonData?.pages;
        if (!pages) {
            return;
        }

        const { docsLeft, docsTop, pageAlignmentWidth, pageMarginTop } = this._documents.getOffsetConfig();
        for (const tableContext of documentSkeletonTableIterator(pages, {
            docsLeft,
            docsTop,
            pageAlignmentWidth,
            includeCells: false,
            pageMarginTop,
            skeFooters: skeletonData.skeFooters,
            skeHeaders: skeletonData.skeHeaders,
            unitId: this._context.unitId,
        })) {
            const tableId = tableContext.tableId;
            const sourceTableId = getTableIdAndSliceIndex(tableId).tableId;
            const tableViewport = getTableHorizontalViewportGeometry(
                tableContext.tableRect.left,
                tableContext.table.width,
                getDocsTableRenderViewport(this._context.unitId, sourceTableId)
            );
            this._tableBounds.set(tableId, {
                rect: {
                    ...tableContext.tableRect,
                    right: tableViewport.visibleRight,
                },
                pageIndex: tableContext.pageIndex,
                tableId,
            });
        }
    }

    private _buildTableCellsForPage(pageIndex: number): void {
        if (this._tableCellPages.has(pageIndex)) {
            return;
        }

        const skeletonData = this._skeleton.getSkeletonData();
        const page = skeletonData?.pages[pageIndex];
        if (!skeletonData || !page) {
            return;
        }

        this._tableCellPages.add(pageIndex);
        const { docsLeft, docsTop, pageAlignmentWidth, pageMarginTop } = this._documents.getOffsetConfig();
        const pageTop = skeletonData.pages.slice(0, pageIndex).reduce((top, previousPage) =>
            top + (previousPage.pageHeight === Infinity ? 0 : previousPage.pageHeight) + pageMarginTop, 0);
        const contexts = documentSkeletonTableIterator([page], {
            docsLeft,
            docsTop: docsTop + pageTop,
            pageAlignmentWidth,
            includeCells: true,
            pageMarginTop,
            skeFooters: skeletonData.skeFooters,
            skeHeaders: skeletonData.skeHeaders,
            unitId: this._context.unitId,
        });

        for (const tableContext of contexts) {
            const tableId = tableContext.tableId;
            const segmentId = tableContext.source === 'header'
                ? tableContext.rootPage.headerId
                : tableContext.source === 'footer'
                    ? tableContext.rootPage.footerId
                    : undefined;
            const cellGeometries = this._tableCellGeometries.get(tableId) ?? [];
            const cellBounds = this._tableCellBounds.get(tableId) ?? [];
            for (const cellGeometry of tableContext.cells) {
                cellGeometries.push({ cellGeometry, pageIndex, segmentId });
                cellBounds.push({
                    rect: cellGeometry.cellRect,
                    pageIndex,
                    rowIndex: cellGeometry.rowIndex,
                    colIndex: cellGeometry.columnIndex,
                    tableId,
                });
            }
            this._tableCellGeometries.set(tableId, cellGeometries);
            this._tableCellBounds.set(tableId, cellBounds);
        }
    }

    private _buildTableCellsForDocumentRange(startIndex: number, endIndex: number): void {
        const body = this._context.unit.getSelfOrHeaderFooterModel()?.getBody();
        const tableIds = new Set(
            (body?.tables ?? [])
                .filter((table) => endIndex >= table.startIndex && startIndex < table.endIndex)
                .map((table) => table.tableId)
        );
        if (tableIds.size === 0) {
            this._tableBounds.forEach((bound) => this._buildTableCellsForPage(bound.pageIndex));
            return;
        }

        this._tableBounds.forEach((bound, tableId) => {
            if (tableIds.has(getTableIdAndSliceIndex(tableId).tableId)) {
                this._buildTableCellsForPage(bound.pageIndex);
            }
        });
    }

    private _getTableParagraphBoundsForCell(
        tableId: string,
        rowIndex: number,
        colIndex: number,
        pageIndex: number
    ): ITableParagraphBound[] {
        const cached = this._tableParagraphBounds.get(tableId)?.filter((bound) =>
            bound.pageIndex === pageIndex && bound.rowIndex === rowIndex && bound.colIndex === colIndex
        );
        if (cached?.length) {
            return cached;
        }

        const entry = this._tableCellGeometries.get(tableId)?.find((item) =>
            item.pageIndex === pageIndex &&
            item.cellGeometry.rowIndex === rowIndex &&
            item.cellGeometry.columnIndex === colIndex
        );
        if (!entry) {
            return [];
        }

        const { cellGeometry, segmentId } = entry;
        const cell = cellGeometry.cell;
        const cellContentWidth = (cell.pageWidth ?? 0) - (cell.marginLeft ?? 0) - (cell.marginRight ?? 0);
        const paragraphBounds: ITableParagraphBound[] = calcDocParagraphPositions(
            cell.sections,
            cellGeometry.pageTop,
            cellGeometry.pageLeft,
            cellContentWidth
        )
            .map((bound) => clipParagraphBoundHorizontally(bound, cellGeometry.clipLeft, cellGeometry.clipRight))
            .filter((bound): bound is ICustomRangeBoundBase => bound != null)
            .map((bound) => ({
                rect: bound.rect,
                paragraphStart: bound.paragraphStart,
                paragraphEnd: bound.paragraphEnd,
                startIndex: bound.startIndex,
                pageIndex,
                segmentId,
                rowIndex,
                colIndex,
                firstLine: bound.fisrtLine,
                tableId,
            }));

        const retained = (this._tableParagraphBounds.get(tableId) ?? []).filter((bound) =>
            bound.pageIndex !== pageIndex || bound.rowIndex !== rowIndex || bound.colIndex !== colIndex
        );
        retained.push(...paragraphBounds);
        this._tableParagraphBounds.set(tableId, retained);
        paragraphBounds.forEach((bound) => this._tableParagraphBoundsByIndex.set(bound.startIndex, bound));
        return paragraphBounds;
    }

    contextMenuParagraph: { unitId: string; segmentId: string; paragraphId: string } | null = null;

    getParagraphByOffset(offsetX: number, offsetY: number): Nullable<IMutiPageParagraphBound> {
        return this._calcActiveParagraph(transformOffset2Bound(offsetX, offsetY, this._context.scene));
    }

    private _calcActiveParagraph(evt: { x: number; y: number }): Nullable<IMutiPageParagraphBound> {
        const { x, y } = evt;
        this._buildTableBounds();

        const table = getTopmostDocsTableHit(
            Array.from(this._tableBounds.values()),
            (bound) => isPointInRect(x, y, bound.rect),
            (bound) => isPointInRect(x, y, getTableBlockMenuHoverRect(bound.rect)),
            (outer, inner) => getRectArea(inner.rect) < getRectArea(outer.rect) && isRectContainingRect(outer.rect, inner.rect)
        );
        this._hoverTable$.next(table);

        if (table) {
            this._buildTableCellsForPage(table.pageIndex);
            const tableCell = this._tableCellBounds.get(table.tableId)?.find((bound) => isPointInRect(x, y, bound.rect));
            this._hoverTableCell$.next(tableCell);
            if (!tableCell) {
                return null;
            }

            const paragraphs = this._getTableParagraphBoundsForCell(
                tableCell.tableId,
                tableCell.rowIndex,
                tableCell.colIndex,
                tableCell.pageIndex
            );
            const paragraph = paragraphs?.find((bound) => isPointInRect(x, y, bound.rect));
            return paragraph && {
                ...paragraph,
                rects: [paragraph.rect],
            };
        }

        this._buildParagraphBounds();
        return getMostSpecificParagraphBound([...this._paragraphBounds.values()].filter((bound) =>
            bound.rects.some((rect) => isPointInRect(x, y, rect))
        ));
    }

    private _calcActiveParagraphLeft(evt: { x: number; y: number }): Nullable<IMutiPageParagraphBound> {
        this._buildParagraphBounds();
        const { x, y } = evt;

        return getMostSpecificParagraphBound(this._paragraphLeftBounds.filter((bound) => isPointInRect(x, y, bound.rect)));
    }

    get paragraphBounds() {
        this._buildParagraphBounds();
        return this._paragraphBounds;
    }

    get tableBounds() {
        this._buildTableBounds();
        return this._tableBounds;
    }

    findTableCellBound(tableId: string, rowIndex: number, colIndex: number, pageIndex?: number) {
        this._buildTableBounds();
        if (pageIndex != null) {
            this._buildTableCellsForPage(pageIndex);
        } else {
            this._tableBounds.forEach((bound, id) => {
                if (getTableIdAndSliceIndex(id).tableId === getTableIdAndSliceIndex(tableId).tableId) {
                    this._buildTableCellsForPage(bound.pageIndex);
                }
            });
        }
        return this._tableCellBounds.get(tableId)?.find((bound) => (
            bound.rowIndex === rowIndex &&
            bound.colIndex === colIndex &&
            (pageIndex == null || bound.pageIndex === pageIndex)
        ));
    }

    findHeadingBoundByIndex(index: number) {
        if (!this._paragraphDirty) return this.findParagraphBoundByIndex(index);
        if (!this._headingBounds) {
            const headings = this._docSkeletonManagerService.getViewModel().getHeadingSections();
            this._headingBounds = this._buildParagraphBoundsBySegment(undefined, new Set(headings.map((heading) => heading.paragraphIndex))) ?? new Map();
        }
        const heading = this._headingBounds.get(index);
        if (heading) return heading;
        if (this._context.unit.getBody()?.tables?.some((table) => table.startIndex < index && index < table.endIndex)) {
            return this._findTableParagraphBoundByIndex(index);
        }
    }

    findParagraphBoundByIndex(index: number) {
        this._buildParagraphBounds();
        const paragraph = this._paragraphBounds.get(index);
        if (paragraph) {
            return paragraph;
        }
        return this._findTableParagraphBoundByIndex(index);
    }

    private _findTableParagraphBoundByIndex(index: number) {
        this._buildTableBounds();
        this._buildTableCellsForDocumentRange(index, index);
        let tableParagraph = this._tableParagraphBoundsByIndex.get(index);
        if (!tableParagraph) {
            for (const [tableId, entries] of this._tableCellGeometries) {
                for (const entry of entries) {
                    const { st, ed } = entry.cellGeometry.cell;
                    if (st != null && ed != null && (index < st || index > ed)) {
                        continue;
                    }

                    this._getTableParagraphBoundsForCell(
                        tableId,
                        entry.cellGeometry.rowIndex,
                        entry.cellGeometry.columnIndex,
                        entry.pageIndex
                    );
                    tableParagraph = this._tableParagraphBoundsByIndex.get(index);
                    if (tableParagraph) {
                        return tableParagraph;
                    }
                }
            }
        }
        if (tableParagraph) {
            return tableParagraph;
        }
    }

    findParagraphBoundsInRange(startIndex: number, endIndex: number): IMutiPageParagraphBound[] {
        this._buildTableBounds();
        this._buildTableCellsForDocumentRange(startIndex, endIndex);
        this._buildParagraphBounds();

        for (const [tableId, entries] of this._tableCellGeometries) {
            entries
                .filter((item) => {
                    const { st, ed } = item.cellGeometry.cell;
                    return st == null || ed == null || (endIndex >= st && startIndex <= ed);
                })
                .forEach((entry) => this._getTableParagraphBoundsForCell(
                    tableId,
                    entry.cellGeometry.rowIndex,
                    entry.cellGeometry.columnIndex,
                    entry.pageIndex
                ));
        }

        const bodyBounds = [...this._paragraphBounds.values()];
        const tableBounds = Array.from(this._tableParagraphBounds.values()).flat().map((bound) => ({
            rect: bound.rect,
            paragraphStart: bound.paragraphStart,
            paragraphEnd: bound.paragraphEnd,
            startIndex: bound.startIndex,
            rects: [bound.rect],
            pageIndex: bound.pageIndex,
            segmentId: bound.segmentId,
            firstLine: bound.firstLine,
        }));

        return getPreferredParagraphBoundsInRange(bodyBounds, tableBounds, startIndex, endIndex);
    }

    private _getTableViewportSignature(): string {
        const tableIds = new Set<string>();
        if (this._tableBounds.size > 0) {
            this._tableBounds.forEach((_bound, tableId) => tableIds.add(getTableIdAndSliceIndex(tableId).tableId));
        } else {
            const pages = this._skeleton.getSkeletonData()?.pages ?? [];
            for (const { tableId } of documentSkeletonTableIterator(pages, {
                includeCells: false,
                pageMarginTop: this._documents.getOffsetConfig().pageMarginTop,
                resolveViewport: false,
                unitId: this._context.unitId,
            })) {
                tableIds.add(getTableIdAndSliceIndex(tableId).tableId);
            }
        }
        return Array.from(tableIds, (tableId) => `${tableId}:${getTableViewportSignature(getDocsTableRenderViewport(this._context.unitId, tableId))}`).join('|');
    }
}

export function getPreferredParagraphBoundsInRange(
    bodyBounds: IMutiPageParagraphBound[],
    tableBounds: IMutiPageParagraphBound[],
    startIndex: number,
    endIndex: number
): IMutiPageParagraphBound[] {
    const matchedTableBounds = tableBounds.filter((bound) => isRangeOverlappingParagraph(bound, startIndex, endIndex));
    if (matchedTableBounds.length) {
        return matchedTableBounds;
    }

    return removeContainerParagraphBounds(bodyBounds.filter((bound) => isRangeOverlappingParagraph(bound, startIndex, endIndex)));
}

function isRangeOverlappingParagraph(bound: Pick<IMutiPageParagraphBound, 'paragraphEnd' | 'paragraphStart'>, startIndex: number, endIndex: number): boolean {
    return Math.max(bound.paragraphStart, startIndex) <= Math.min(bound.paragraphEnd, endIndex);
}

function clipParagraphBoundHorizontally(bound: ICustomRangeBoundBase, visibleLeft: number, visibleRight: number): ICustomRangeBoundBase | null {
    const rect = clipRectHorizontally(bound.rect, visibleLeft, visibleRight);
    if (!rect) {
        return null;
    }

    return {
        ...bound,
        rect,
        fisrtLine: clipRectHorizontally(bound.fisrtLine, visibleLeft, visibleRight) ?? rect,
    };
}

function clipRectHorizontally(rect: IBoundRectNoAngle, visibleLeft: number, visibleRight: number): IBoundRectNoAngle | null {
    const left = Math.max(rect.left, visibleLeft);
    const right = Math.min(rect.right, visibleRight);
    if (right <= left) {
        return null;
    }

    return {
        ...rect,
        left,
        right,
    };
}

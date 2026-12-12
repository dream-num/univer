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
    IColorStyle,
    ICustomRange,
    IDisposable,
    IParagraphBorder,
    IRgbColor,
    IScale,
    ITableCell,
    ITableCellBorder,
    Nullable,
    ThemeService,
} from '@univerjs/core';
import {
    BooleanNumber,
    CellValueType,
    ColorKit,
    ColumnSeparatorType,
    DashStyleType,
    DocumentFlavor,
    getColorStyle,
    HorizontalAlign,
    mergeIntervals,
    TableTextWrapType,
    TabStopAlignment,
    toDisposable,
    VerticalAlign,
    WrapStrategy,
} from '@univerjs/core';
import { Subject } from 'rxjs';
import type {
    IDocumentSkeletonCached,
    IDocumentSkeletonColumn,
    IDocumentSkeletonColumnGroup,
    IDocumentSkeletonColumnGroupColumn,
    IDocumentSkeletonDivide,
    IDocumentSkeletonGlyph,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
    IDocumentSkeletonRow,
    IDocumentSkeletonSection,
    IDocumentSkeletonTable,
} from '../../basics/i-document-skeleton-cached';
import type { Transform } from '../../basics/transform';
import type { IBoundRectNoAngle } from '../../basics/vector2';
import type { UniverRenderingContext } from '../../context';
import type { Scene } from '../../scene';
import type { ICanvasColorService } from '../../services/canvas-color.service';
import type { ComponentExtension, IDrawInfo, IExtensionConfig } from '../extension';
import type { IDocumentRenderBounds, IDocumentsConfig, IPageMarginLayout } from './doc-component';
import type { IDocumentLayoutRenderConfig } from './document-layout-presentation';
import type { DocumentSkeleton } from './layout/doc-skeleton';
import type { IDocumentRevisionAppearance } from './layout/revision-layout-projection';
import type { IDocsTableRenderViewport } from './table-render-viewport';
import type { DocumentViewModel } from './view-model/document-view-model';
import { BORDER_TYPE, COLOR_BLACK_RGB, RENDER_CLASS_TYPE } from '../../basics/const';
import { calculateRectRotate, drawLineByBorderType, getRotateOffsetAndFarthestHypotenuse } from '../../basics/draw';
import { DocumentSkeletonPageType, GlyphType, LineType } from '../../basics/i-document-skeleton-cached';
import { rangesOverlap } from '../../basics/range-overlap';
import { VERTICAL_ROTATE_ANGLE } from '../../basics/text-rotation';
import { degToRad, fixLineWidthByScale } from '../../basics/tools';
import { Vector2 } from '../../basics/vector2';
import { DrawingGroupObject } from '../../drawing-group';
import { viewportRenderClips } from '../../viewport-render-clip';
import { DocumentsSpanAndLineExtensionRegistry } from '../extension';
import { DocComponent } from './doc-component';
import { DOCS_EXTENSION_TYPE } from './doc-extension';
import { Background } from './extensions/background';
import { collectBackgroundGlyphRuns } from './extensions/background-runs';
import { Border } from './extensions/border';
import { FontAndBaseLine } from './extensions/font-and-base-line';
import { Line } from './extensions/line';
import { getTableIdAndSliceIndex } from './layout/block/table';
import { resolveHeaderFooterFieldGlyph } from './layout/header-footer-field';
import { getTextHorizontalScale } from './layout/model/glyph';
import { getPlainTextLineInkBounds } from './layout/model/line';
import { resolvePageReferenceGlyphs } from './layout/page-reference-glyphs';
import {
    expandedReviewMarkerColor,
    getReviewMarkerInset,
    getRevisionThemeColors,
    simpleReviewMarkerColor,
} from './layout/revision-layout-projection';
import { FontCache } from './layout/shaping-engine/font-cache';
import {
    getColorStyleForCanvas,
    getWordAutomaticTextColor,
    getWordShadingColor,
    WORD_DEFAULT_PAGE_COLOR,
} from './layout/style/color';
import {
    getCellBorderWidth,
    getTableCellSpacing,
    getTableCellSpacingInsets,
    getTableOuterBorder,
    hasTableCellSpacing,
} from './layout/table-cell-spacing';
import { documentSkeletonTableIterator } from './layout/tools';
import { Liquid } from './liquid';
import { drawPageBorders, getDocumentBorderBands, getDocumentBorderWidth } from './page-borders';
import {
    getDocsTableLayoutViewportWidth,
    getDocsTableRenderViewport,
    getDocsTableViewportLeft,
    hasDocsTableHorizontalViewport,
} from './table-render-viewport';
import { DocumentEditArea } from './view-model/document-view-model';

const DEFAULT_BORDER_COLOR: ITableCellBorder = {
    color: {
        rgb: '#c7c9cc',
    },
};
const TABLE_VIEWPORT_BORDER_CLIP_PADDING = 2;
const TABLE_OVERFLOW_INTERACTION_PADDING = 24;
const CONTINUOUS_LAYOUT_LINE_OVERSCAN = 240;

interface ITablePaintExtent {
    top: number;
    bottom: number;
    maxBorderWidth: number;
}

interface IDocumentTablePaintExtension {
    uKey: string;
    /** Inclusive body offsets whose table glyphs must be dispatched even offscreen. */
    getOffscreenTablePaintRanges?(): readonly (readonly [number, number])[] | undefined;
    /** Without a declaration, every body custom range can require offscreen glyph dispatch. */
    needsOffscreenTableCustomRange?(range: ICustomRange): boolean;
}

function canCullWithCanvasState(ctx: UniverRenderingContext): boolean {
    return ctx.globalCompositeOperation === 'source-over' &&
        !ctx.shadowBlur && !ctx.shadowOffsetX && !ctx.shadowOffsetY &&
        (!ctx.filter || ctx.filter === 'none');
}

function isBuiltInDocumentExtension(extension: object): boolean {
    const type = extension.constructor;
    return type === Background || type === Border || type === FontAndBaseLine || type === Line;
}

function hasValidTablePaintOffsets(start: number, end: number): boolean {
    return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end >= start;
}

function getExtensionTablePaintRanges(extensions: readonly IDocumentTablePaintExtension[]): [number, number][] | undefined {
    const ranges: [number, number][] = [];
    for (const extension of extensions) {
        if (isBuiltInDocumentExtension(extension)) {
            continue;
        }

        if (typeof extension.getOffscreenTablePaintRanges !== 'function') {
            return;
        }
        const declared = extension.getOffscreenTablePaintRanges();
        // Preserve the original glyph sequence for extensions with undeclared or uncertain dependencies.
        if (!Array.isArray(declared)) {
            return;
        }
        for (const range of declared) {
            if (!Array.isArray(range) || !hasValidTablePaintOffsets(range[0], range[1])) {
                return;
            }
            ranges.push([range[0], range[1]]);
        }
    }
    return mergeIntervals(ranges);
}

function getSpacedTableFrame(table: IDocumentSkeletonTable) {
    if (!hasTableCellSpacing(table.tableSource)) {
        return;
    }
    const source = { ...table.tableSource, tableRows: table.rows.map((row) => row.rowSource) };
    const borders = {
        top: getTableOuterBorder(source, 'top'),
        bottom: getTableOuterBorder(source, 'bottom'),
        left: getTableOuterBorder(source, 'left'),
        right: getTableOuterBorder(source, 'right'),
    };
    return {
        borders,
        position: {
            startX: getCellBorderWidth(borders.left) / 2,
            startY: getCellBorderWidth(borders.top) / 2,
            endX: table.width - getCellBorderWidth(borders.right) / 2,
            endY: table.height - getCellBorderWidth(borders.bottom) / 2,
        },
    };
}

function getTablePaintExtent(table: IDocumentSkeletonTable, traditional: boolean): ITablePaintExtent | null {
    let top = 0;
    let bottom = table.height;
    let maxBorderWidth = 1;

    for (const row of table.rows) {
        // A merged cell can extend past the row that owns its content and borders.
        top = Math.min(top, row.top);
        for (const cell of row.cells) {
            // A floating nested table is painted outside its cell clip in paginated documents.
            if (traditional && cell.skeTables.size && [...cell.skeTables.values()].some((nested) => nested.tableSource.textWrap === TableTextWrapType.WRAP)) {
                return null;
            }
            if (!shouldClipNestedPageContent(cell) || ![cell.pageHeight, cell.pageWidth].every(Number.isFinite) ||
                cell.pageHeight < 0 || cell.pageWidth < 0) {
                return null;
            }
            bottom = Math.max(bottom, row.top + cell.pageHeight);
        }
        maxBorderWidth = getMaxTableBorderWidth(row.rowSource.tableCells, maxBorderWidth);
    }

    // Shared edges can use a neighbor's border from the source table.
    for (const row of table.tableSource.tableRows ?? []) {
        maxBorderWidth = getMaxTableBorderWidth(row.tableCells, maxBorderWidth);
    }

    const frame = getSpacedTableFrame(table);
    if (frame != null) {
        const { startY, endY } = frame.position;
        // A thick frame can place its stroke center beyond the table box.
        top = Math.min(top, startY, endY);
        bottom = Math.max(bottom, startY, endY);
        maxBorderWidth = Math.max(maxBorderWidth, ...Object.values(frame.borders).map(getCellBorderWidth));
    }

    return [top, bottom, maxBorderWidth].every(Number.isFinite) ? { top, bottom, maxBorderWidth } : null;
}

function getMaxTableBorderWidth(cells: readonly ITableCell[], initialWidth: number): number {
    let max = initialWidth;
    for (const cell of cells) {
        max = Math.max(
            max,
            getCellBorderWidth(cell.borderTop),
            getCellBorderWidth(cell.borderBottom),
            getCellBorderWidth(cell.borderLeft),
            getCellBorderWidth(cell.borderRight)
        );
    }
    return max;
}

function hasTablePaintRange(intervals: readonly [number, number][], table: IDocumentSkeletonTable): boolean {
    let first = 0;
    let last = intervals.length;
    while (first < last) {
        const middle = Math.floor((first + last) / 2);
        if (intervals[middle][1] < table.st) {
            first = middle + 1;
        } else {
            last = middle;
        }
    }
    const interval = intervals[first];
    return interval != null && rangesOverlap(interval[0], interval[1], table.st, table.ed);
}

function getLineTop(line: IDocumentSkeletonLine): number {
    return line.top + (line.marginTop ?? 0) + (line.paddingTop ?? 0);
}

function getVisibleContinuousLineRange(
    lines: IDocumentSkeletonLine[],
    viewportTop: number,
    viewportBottom: number,
    flowTop: number
): { start: number; end: number } {
    const visibleTop = viewportTop - CONTINUOUS_LAYOUT_LINE_OVERSCAN - flowTop;
    const visibleBottom = viewportBottom + CONTINUOUS_LAYOUT_LINE_OVERSCAN - flowTop;
    let low = 0;
    let high = lines.length;

    while (low < high) {
        const middle = (low + high) >>> 1;
        const line = lines[middle];
        const lineBottom = getLineTop(line) + (line.lineHeight ?? 0);
        if (lineBottom < visibleTop) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }
    const start = low;
    high = lines.length;
    while (low < high) {
        const middle = (low + high) >>> 1;
        if (getLineTop(lines[middle]) <= visibleBottom) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }

    return { start, end: low };
}

export interface IPageRenderConfig {
    page: IDocumentSkeletonPage;
    pageLeft: number;
    pageTop: number;
    ctx: UniverRenderingContext;
}

interface IHeaderFooterFieldContext {
    customRanges: ICustomRange[];
    pageNumber: number;
    pageCount: number;
    pageNumberFormat?: string;
    viewModel?: DocumentViewModel;
}

function resolveHeaderFooterFieldGlyphGroup(
    divide: IDocumentSkeletonDivide,
    context: IHeaderFooterFieldContext
): IDocumentSkeletonGlyph[] {
    // Shared page fields can reserve wider labels for fitting. Painting adjusts the
    // current value and alignment while retaining those fitted line breaks.
    const { glyphGroup } = divide;
    let index = divide.st;
    const resolved = glyphGroup.map((glyph) => {
        const result = resolveHeaderFooterFieldGlyph(
            glyph,
            index,
            index + glyph.count - 1,
            context.customRanges,
            context.pageNumber,
            context.pageCount,
            context.pageNumberFormat
        );
        index += glyph.count;
        if (result === glyph && glyph.fieldLayoutContent == null) {
            return glyph;
        }
        const font = glyph.fontStyle?.fontString;
        let widthDelta = -glyph.width;
        if (result.content) {
            widthDelta = font
                ? (FontCache.getMeasureText(result.content, font).width - FontCache.getMeasureText(glyph.fieldLayoutContent ?? glyph.content, font).width)
                * getTextHorizontalScale(glyph.ts?.sa)
                : 0;
        }
        const width = Math.max(0, glyph.width + widthDelta);
        return { ...result, width, bBox: { ...glyph.bBox, width: Math.max(0, glyph.bBox.width + widthDelta) } };
    });
    if (resolved.every((glyph, i) => glyph === glyphGroup[i])) {
        return glyphGroup;
    }

    const style = divide.parent && context.viewModel?.getParagraph(divide.parent.paragraphIndex)?.paragraphStyle;
    // A tab absorbs changes before its fixed stop; right/center tabs also account for the following field.
    const followingDeltas: number[] = [];
    let followingDelta = 0;
    for (let i = resolved.length - 1; i >= 0; i--) {
        followingDeltas[i] = followingDelta;
        if (resolved[i].glyphType === GlyphType.TAB) {
            followingDelta = 0;
        } else {
            followingDelta += resolved[i].width - glyphGroup[i].width;
        }
    }
    let offset = 0;
    const positioned = resolved.map((glyph, i) => {
        const original = glyphGroup[i];
        let width = glyph.width;
        if (glyph.glyphType === GlyphType.TAB) {
            const tabLeft = divide.left + divide.paddingLeft + original.left;
            const stop = style?.tabStops?.filter((tab) => !tab.clear && tab.offset > tabLeft)
                .sort((a, b) => a.offset - b.offset)[0];
            const alignment = glyph.ts?.positionedTab?.alignment ?? stop?.alignment;
            let alignedDelta = 0;
            if (alignment === TabStopAlignment.END) {
                alignedDelta = followingDeltas[i];
            } else if (alignment === TabStopAlignment.CENTER) {
                alignedDelta = followingDeltas[i] / 2;
            }
            width = Math.max(0, original.width - offset - alignedDelta);
        }
        const result = { ...glyph, left: original.left + offset, width, bBox: { ...glyph.bBox } };
        if (glyph.glyphType === GlyphType.TAB) {
            result.bBox.width = width;
        }
        offset += width - original.width;
        return result;
    });
    let alignmentOffset = 0;
    if (style?.horizontalAlign === HorizontalAlign.RIGHT) {
        alignmentOffset = offset;
    } else if (style?.horizontalAlign === HorizontalAlign.CENTER) {
        alignmentOffset = offset / 2;
    }
    for (const glyph of positioned) {
        glyph.left -= alignmentOffset;
    }
    return positioned;
}

export interface IDocumentOffsetConfig extends IPageMarginLayout {
    pageAlignmentWidth?: number;
    docsLeft: number;
    docsTop: number;
    documentTransform: Transform;
}

export function drawSectionColumnSeparators(
    ctx: UniverRenderingContext,
    section: IDocumentSkeletonSection,
    height: number,
    offsetX = 0,
    offsetY = 0
): void {
    if (section.columns.length < 2) {
        return;
    }

    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.setLineWidthByPrecision(1);
    ctx.beginPath();

    for (const column of section.columns.slice(0, -1)) {
        if (column.separator !== ColumnSeparatorType.BETWEEN_EACH_COLUMN) {
            continue;
        }

        const separatorX = offsetX + column.left + column.width + column.spaceWidth / 2;
        ctx.moveToByPrecision(separatorX, offsetY);
        ctx.lineToByPrecision(separatorX, offsetY + height);
    }

    ctx.stroke();
    ctx.closePath();
    ctx.restore();
}

export interface IDocumentGlyphPaint {
    group?: string;
    transform: readonly [number, number, number, number, number, number];
    draw(context: UniverRenderingContext): void;
}

interface IWordAutoTextDrawContext {
    canvasColorService?: ICanvasColorService;
    pageShadingRgb: IRgbColor;
    darkModeText?: { black: number; white: number };
    defaultPageTextColor: string;
    currentShadingRgb: IRgbColor;
    currentDefaultTextColor: string;
    pageCellShadingCache: Map<string, { shadingRgb: IRgbColor; defaultTextColor: string }>;
}

export class Documents extends DocComponent {
    private _getRevisionColor?: (wordColor: string) => string | undefined;
    private _glyphPaintSink?: (paints: readonly IDocumentGlyphPaint[]) => void;
    private _glyphPaints: IDocumentGlyphPaint[] = [];
    private _tablePaintRanges?: {
        model: DocumentDataModel;
        revision: number;
        ranges: readonly ICustomRange[];
        intervals: [number, number][] | null;
        extensions: readonly IDocumentTablePaintExtension[];
    };

    private readonly _tablePaintExtents = new WeakMap<IDocumentSkeletonCached, WeakMap<IDocumentSkeletonTable, ITablePaintExtent | null>>();

    setRevisionTheme(theme: ThemeService, canvas?: ICanvasColorService, appearance?: IDocumentRevisionAppearance): void {
        let colors: ReadonlyMap<string, string> | undefined;
        this._getRevisionColor = (wordColor) => {
            colors ??= getRevisionThemeColors(theme, canvas, appearance);
            return colors.get(wordColor);
        };
    }

    /** Route actual Docs glyph painters into a host's ordered compositor. */
    setGlyphPaintSink(sink: (paints: readonly IDocumentGlyphPaint[]) => void): IDisposable {
        this._glyphPaintSink = sink;
        this.makeDirty(true);
        return toDisposable(() => {
            if (this._glyphPaintSink === sink) {
                this._glyphPaintSink = undefined;
                this._glyphPaints = [];
                this.makeDirty(true);
            }
        });
    }

    /** Most recent glyph frame routed to the host, also used for isolated ink measurement. */
    getGlyphPaints(): readonly IDocumentGlyphPaint[] {
        return this._glyphPaints;
    }

    private readonly _pageRender$ = new Subject<IPageRenderConfig>();

    readonly pageRender$ = this._pageRender$.asObservable();

    private _drawLiquid: Nullable<Liquid> = new Liquid();
    private _wordAutoTextDrawContext?: IWordAutoTextDrawContext;

    private _inactiveAreaOpacity = 1;
    private readonly _pageFieldContext?: IDocumentsConfig['pageFieldContext'];

    constructor(oKey: string, documentSkeleton?: DocumentSkeleton, config?: IDocumentsConfig) {
        super(oKey, documentSkeleton, config);
        this._pageFieldContext = config?.pageFieldContext;

        this._initialDefaultExtension();

        this.makeDirty(true);
    }

    static create(oKey: string, documentSkeleton?: DocumentSkeleton, config?: IDocumentsConfig) {
        return new Documents(oKey, documentSkeleton, config);
    }

    override dispose() {
        this._getRevisionColor = undefined;
        this._glyphPaintSink = undefined;
        this._glyphPaints = [];
        this._tablePaintRanges = undefined;
        super.dispose();

        this._pageRender$.complete();
        this._drawLiquid = null;
    }

    getOffsetConfig(): IDocumentOffsetConfig {
        const {
            transform: documentTransform,
            pageLayoutType,
            pageMarginLeft,
            pageMarginTop,
            left: docsLeft,
            top: docsTop,
        } = this;

        return {
            documentTransform,
            pageAlignmentWidth: this.pageAlignmentWidth,
            pageLayoutType,
            pageMarginLeft,
            pageMarginTop,
            docsLeft,
            docsTop,
        };
    }

    override getEngine() {
        return (this.getScene() as Scene).getEngine();
    }

    override isHit(coord: Vector2): boolean {
        if (super.isHit(coord)) {
            // Keep text editable over behind-text drawings, but let exposed drawing areas receive the pointer.
            const drawingHit = this.getScene()?.getAllObjectsByOrderForPick().some((object) =>
                (object.isDrawingObject || object instanceof DrawingGroupObject) &&
                !object.isInGroup && object.visible && object.evented && object.isHit(coord)
            );
            const skeleton = this.getSkeleton();
            if (drawingHit && skeleton) {
                const node = skeleton.findNodeByCoord(this.getInverseCoord(coord), this.getOffsetConfig());
                if (node?.isInsideGlyph) {
                    return true;
                }
                // Preserve table padding, borders and controls above drawings behind the document.
                return this._isHitTable(coord);
            }
            return true;
        }

        return this._isHitTable(coord);
    }

    private _isHitTable(coord: Vector2): boolean {
        const skeletonData = this.getSkeleton()?.getSkeletonData();
        if (!skeletonData) {
            return false;
        }

        const localCoord = this.getInverseCoord(coord);
        const { pages, skeHeaders, skeFooters } = skeletonData;
        const unitId = this._getRenderUnitId();
        const { docsLeft } = this.getOffsetConfig();
        return documentSkeletonTableIterator(pages, {
            includeCells: false,
            pageAlignmentWidth: this.pageAlignmentWidth,
            pageMarginTop: this.pageMarginTop,
            resolveViewport: false,
            skeFooters,
            skeHeaders,
            unitId,
        }).some(({ tableId, tableRect }) => {
            const sourceTableId = getTableIdAndSliceIndex(tableId).tableId;
            const viewport = getDocsTableRenderViewport(unitId, sourceTableId);
            const projectedLeft = hasDocsTableHorizontalViewport(viewport)
                ? getDocsTableViewportLeft(
                    viewport,
                    tableRect.left - (viewport.leadingInsetLeft ?? 0),
                    docsLeft
                )
                : tableRect.left;
            const projectedRight = hasDocsTableHorizontalViewport(viewport)
                ? projectedLeft + viewport.viewportWidth
                : tableRect.right;

            return localCoord.x >= projectedLeft - TABLE_OVERFLOW_INTERACTION_PADDING &&
                localCoord.x <= projectedRight + TABLE_OVERFLOW_INTERACTION_PADDING &&
                localCoord.y >= tableRect.top - TABLE_OVERFLOW_INTERACTION_PADDING &&
                localCoord.y <= tableRect.bottom + TABLE_OVERFLOW_INTERACTION_PADDING;
        });
    }

    changeSkeleton(newSkeleton: DocumentSkeleton) {
        this.setSkeleton(newSkeleton);

        return this;
    }

    /** Editor-only emphasis; standalone and export renderers retain full document colors. */
    setInactiveAreaOpacity(opacity: number): void {
        if (this._inactiveAreaOpacity !== opacity) {
            this._inactiveAreaOpacity = opacity;
            this.makeDirty(true);
        }
    }

    protected override _draw(ctx: UniverRenderingContext, bounds?: IDocumentRenderBounds) {
        this.draw(ctx, bounds);
    }

    override draw(ctx: UniverRenderingContext, bounds?: IDocumentRenderBounds) {
        const skeletonData = this.getSkeleton()?.getSkeletonData();
        const drawLiquid = this._drawLiquid;
        if (skeletonData == null || drawLiquid == null) {
            return;
        }

        const isTraditionalLayout = this._getDocumentFlavor() === DocumentFlavor.TRADITIONAL;
        const previousDrawContext = this._wordAutoTextDrawContext;
        this._wordAutoTextDrawContext = isTraditionalLayout ? this._getWordAutoTextDrawContext() : undefined;
        try {
            this._drawPages(ctx, bounds, skeletonData, drawLiquid, isTraditionalLayout);
        } finally {
            this._wordAutoTextDrawContext = previousDrawContext;
        }
    }

    private _drawPages(
        ctx: UniverRenderingContext,
        bounds: IDocumentRenderBounds | undefined,
        skeletonData: IDocumentSkeletonCached,
        drawLiquid: Liquid,
        isTraditionalLayout: boolean
    ): void {
        this._glyphPaints = [];
        drawLiquid.reset();

        const { pages, skeHeaders, skeFooters } = skeletonData;
        const isContinuousLayout = this.getSkeleton()?.getViewModel?.().getDataModel().documentStyle.documentFlavor === DocumentFlavor.MODERN;
        const bodyFieldContext = this._getEmbeddedPageFieldContext();
        const dataModel = this.getSkeleton()?.getViewModel?.().getDataModel();
        const sectionBorders = new Map((dataModel?.getBody?.()?.sectionBreaks ?? [])
            .map((section) => [section.sectionId, section.pageBorders]));
        const renderedSections = new Set<string | undefined>();
        const inactiveAreaOpacity = isTraditionalLayout ? this._inactiveAreaOpacity : 1;
        const isEditBody = inactiveAreaOpacity === 1 || this.getSkeleton()?.getViewModel().getEditArea() === DocumentEditArea.BODY;
        const bodyOpacity = isEditBody ? 1 : inactiveAreaOpacity;
        // Header/footer emphasis is painted over the completed content, so
        // overlapping opaque objects retain their original occlusion.
        const headerFooterOpacity = 1;
        const parentScale = this.getParentScale();
        const extensions = this.getExtensionsByOrder();

        for (const extension of extensions) {
            extension.clearCache();
        }

        const canClipTables = (isContinuousLayout || isTraditionalLayout) && ctx.__mode !== 'printing' && !this._glyphPaintSink && viewportRenderClips.has(ctx);
        let extensionTablePaintRanges: readonly [number, number][] | null | undefined;
        const backgroundExtension = extensions.find((e) => e.uKey === 'DefaultDocsBackgroundExtension');
        const preTextBackgroundExtensions = extensions.filter((e) => e.type === DOCS_EXTENSION_TYPE.BACKGROUND);
        const glyphExtensionsExcludeBackground = extensions
            .filter((e) => e.type === DOCS_EXTENSION_TYPE.SPAN && e.uKey !== 'DefaultDocsBackgroundExtension');

        // broadcasting the pageTop and pageLeft for each page in the document with multiple pages.
        const alignmentWidth = ctx.__mode === 'printing' ? undefined : this.pageAlignmentWidth;

        for (let i = 0, len = pages.length; i < len; i++) {
            const page = pages[i];
            const pageLeft = drawLiquid.alignPage(page, alignmentWidth);
            const pageTop = drawLiquid.y;
            const firstPageInSection = !renderedSections.has(page.sectionId);
            renderedSections.add(page.sectionId);
            if (!isContinuousLayout && this.isSkipByDiffBounds(page, pageTop, pageLeft, bounds)) {
                drawLiquid.translatePage(
                    page,
                    this.pageLayoutType,
                    this.pageMarginLeft,
                    this.pageMarginTop
                );

                continue;
            }

            const pageBorders = (page.sectionId == null ? undefined : sectionBorders.get(page.sectionId)) ?? dataModel?.documentStyle.pageBorders;
            const {
                marginTop: pagePaddingTop = 0,
                marginBottom: pagePaddingBottom = 0,
                marginLeft: pagePaddingLeft = 0,
                marginRight: pagePaddingRight = 0,
                width: actualWidth,
                height: actualHeight,
                pageWidth,
                headerId,
                footerId,
                renderConfig = {},
                skeTables,
                skeColumnGroups = new Map(),
            } = page;
            const {
                verticalAlign = VerticalAlign.TOP, // Do not make changes, otherwise the document will not render.
                horizontalAlign = HorizontalAlign.LEFT, // Do not make changes, otherwise the document will not render.
                centerAngle: centerAngleDeg = 0,
                vertexAngle: vertexAngleDeg = 0,
                cellValueType,
            } = renderConfig;
            const horizontalOffsetNoAngle = this._horizontalHandler(
                actualWidth,
                pagePaddingLeft,
                pagePaddingRight,
                horizontalAlign,
                vertexAngleDeg,
                centerAngleDeg,
                cellValueType
            );
            const verticalOffsetNoAngle = this._verticalHandler(
                actualHeight,
                pagePaddingTop,
                pagePaddingBottom,
                verticalAlign
            );

            const alignOffsetNoAngle = Vector2.create(horizontalOffsetNoAngle, verticalOffsetNoAngle);
            const centerAngle = degToRad(centerAngleDeg);
            const vertexAngle = degToRad(vertexAngleDeg);
            const finalAngle = vertexAngle - centerAngle;

            const clipsToPhysicalPage = isTraditionalLayout && Number.isFinite(pageWidth) && Number.isFinite(page.pageHeight);
            if (clipsToPhysicalPage) {
                ctx.save();
                ctx.beginPath();
                ctx.rect(drawLiquid.x, drawLiquid.y, pageWidth, page.pageHeight);
                ctx.clip();
            }

            if (clipsToPhysicalPage && pageBorders?.zOrder === 'back') {
                drawPageBorders(ctx, page, pageBorders, pageLeft, pageTop, firstPageInSection);
            }

            if (skeTables.size > 0) {
                let tables: Iterable<[string, IDocumentSkeletonTable]> = skeTables;
                const visibleRows = isContinuousLayout && canClipTables ? new Map<IDocumentSkeletonTable, IDocumentSkeletonRow[]>() : undefined;
                if (canClipTables && centerAngle === 0 && vertexAngle === 0 && !renderConfig.stackedText &&
                    renderConfig.useCustomGlyphRenderer !== BooleanNumber.TRUE && renderConfig.paintTextOutline !== BooleanNumber.TRUE) {
                    if (extensionTablePaintRanges === undefined) {
                        extensionTablePaintRanges = getExtensionTablePaintRanges(extensions) ?? null;
                    }
                    if (extensionTablePaintRanges != null) {
                        tables = this._getTablesInViewport(ctx, page, skeletonData, dataModel, extensionTablePaintRanges, extensions, visibleRows);
                    }
                }
                ctx.save();
                ctx.globalAlpha *= bodyOpacity;
                this._drawTable(
                    ctx,
                    page,
                    tables,
                    extensions,
                    backgroundExtension,
                    preTextBackgroundExtensions,
                    glyphExtensionsExcludeBackground,
                    alignOffsetNoAngle,
                    centerAngle,
                    vertexAngle,
                    renderConfig,
                    parentScale,
                    bodyFieldContext,
                    visibleRows
                );
                ctx.restore();
            }

            const headerSkeletonPage = skeHeaders.get(headerId)?.get(page.headerLayoutKey ?? pageWidth);

            const headerAlignOffsetNoAngle = Vector2.create(
                horizontalOffsetNoAngle,
                headerSkeletonPage?.marginTop ?? 0
            );

            if (headerSkeletonPage) {
                this._drawHeaderFooter(
                    headerSkeletonPage,
                    ctx,
                    extensions,
                    backgroundExtension,
                    preTextBackgroundExtensions,
                    glyphExtensionsExcludeBackground,
                    headerAlignOffsetNoAngle,
                    centerAngle,
                    vertexAngle,
                    renderConfig,
                    parentScale,
                    page,
                    true,
                    pages.length,
                    undefined,
                    headerFooterOpacity
                );
            }

            ctx.save();
            ctx.globalAlpha *= bodyOpacity;
            this._startRotation(ctx, finalAngle);

            this._drawBodySections(
                ctx,
                page,
                extensions,
                backgroundExtension,
                preTextBackgroundExtensions,
                glyphExtensionsExcludeBackground,
                alignOffsetNoAngle,
                centerAngle,
                vertexAngle,
                renderConfig,
                parentScale,
                isContinuousLayout,
                pageTop,
                bounds
            );

            if (skeColumnGroups.size > 0) {
                this._drawColumnGroups(
                    ctx,
                    page,
                    skeColumnGroups,
                    extensions,
                    backgroundExtension,
                    preTextBackgroundExtensions,
                    glyphExtensionsExcludeBackground,
                    alignOffsetNoAngle,
                    centerAngle,
                    vertexAngle,
                    renderConfig,
                    parentScale
                );
            }

            this._resetRotation(ctx, finalAngle);
            ctx.restore();

            for (const note of [...page.noteDecorations ?? [], ...page.notes ?? []]) {
                this._drawHeaderFooter(
                    note.page,
                    ctx,
                    extensions,
                    backgroundExtension,
                    preTextBackgroundExtensions,
                    glyphExtensionsExcludeBackground,
                    Vector2.create(horizontalOffsetNoAngle + note.left - page.marginLeft, note.top),
                    centerAngle,
                    vertexAngle,
                    renderConfig,
                    parentScale,
                    page,
                    false,
                    pages.length,
                    'kind' in note
                        ? this.getSkeleton()?.getViewModel().getSnapshot().noteSettings?.[note.noteType ?? 'footnote']?.[note.kind]?.customRanges ?? []
                        : undefined
                );
            }

            const footerSkeletonPage = skeFooters.get(footerId)?.get(page.footerLayoutKey ?? pageWidth);

            if (footerSkeletonPage) {
                const footerAlignOffsetNoAngle = Vector2.create(
                    horizontalOffsetNoAngle,
                    page.pageHeight - footerSkeletonPage?.height - footerSkeletonPage.marginBottom
                );

                this._drawHeaderFooter(
                    footerSkeletonPage,
                    ctx,
                    extensions,
                    backgroundExtension,
                    preTextBackgroundExtensions,
                    glyphExtensionsExcludeBackground,
                    footerAlignOffsetNoAngle,
                    centerAngle,
                    vertexAngle,
                    renderConfig,
                    parentScale,
                    page,
                    false,
                    pages.length,
                    undefined,
                    headerFooterOpacity
                );
            }

            if (clipsToPhysicalPage) {
                if (pageBorders?.zOrder !== 'back') {
                    drawPageBorders(ctx, page, pageBorders, pageLeft, pageTop, firstPageInSection);
                }
                ctx.restore();
            }

            this._pageRender$.next({
                page,
                pageLeft,
                pageTop,
                ctx,
            });

            drawLiquid.translatePage(
                page,
                this.pageLayoutType,
                this.pageMarginLeft,
                this.pageMarginTop
            );
        }
        this._glyphPaintSink?.(this._glyphPaints);
    }

    private _getTablePaintRanges(
        model: DocumentDataModel | undefined,
        extensions: readonly IDocumentTablePaintExtension[]
    ): readonly [number, number][] | null {
        const ranges = model?.getBody?.()?.customRanges;
        if (ranges != null && !Array.isArray(ranges)) {
            this._tablePaintRanges = undefined;
            return null;
        }
        if (model == null || !ranges?.length) {
            this._tablePaintRanges = undefined;
            return [];
        }

        const revision = model.getMutationRevision();
        let index = this._tablePaintRanges;
        if (index?.model !== model || index.revision !== revision || index.ranges !== ranges ||
            index.extensions.length !== extensions.length || extensions.some((extension, i) => extension !== index!.extensions[i])) {
            const consumers = extensions.filter((extension) => !isBuiltInDocumentExtension(extension));
            const declared = consumers.length > 0 && consumers.every((extension) => typeof extension.needsOffscreenTableCustomRange === 'function');
            let intervals: [number, number][] | null = [];
            for (const range of ranges) {
                if (range == null || !hasValidTablePaintOffsets(range.startIndex, range.endIndex)) {
                    // Legacy snapshots can omit offsets. Keep the full glyph sequence for this revision.
                    intervals = null;
                    break;
                }
                if (!declared || consumers.some((extension) => extension.needsOffscreenTableCustomRange!(range))) {
                    intervals.push([range.startIndex, range.endIndex]);
                }
            }
            index = { model, revision, ranges, extensions, intervals: intervals && mergeIntervals(intervals) };
            this._tablePaintRanges = index;
        }
        return index.intervals;
    }

    private _getTablesInViewport(
        ctx: UniverRenderingContext,
        page: IDocumentSkeletonPage,
        skeletonData: IDocumentSkeletonCached,
        dataModel: DocumentDataModel | undefined,
        extensionRanges: readonly [number, number][],
        extensions: readonly IDocumentTablePaintExtension[],
        visibleRows?: Map<IDocumentSkeletonTable, IDocumentSkeletonRow[]>
    ): Iterable<[string, IDocumentSkeletonTable]> {
        const tables = page.skeTables;
        const clip = viewportRenderClips.get(ctx);
        if (!clip || this.parent?.classType !== RENDER_CLASS_TYPE.SCENE ||
            !canCullWithCanvasState(ctx)) {
            return tables;
        }

        const { b, c, d, f } = ctx.getTransform();
        if (b !== 0 || c !== 0 || d <= 0) {
            return tables;
        }

        // Translate the current Canvas clip through the document transform.
        const viewportTop = (clip.top - f) / d;
        const viewportBottom = (clip.bottom - f) / d;
        const originY = this._drawLiquid!.y + page.marginTop;
        if (![viewportTop, viewportBottom, originY, d].every(Number.isFinite) || viewportTop >= viewportBottom) {
            return tables;
        }

        // A new layout publication can change cell extents even when it reuses a table.
        let extents = this._tablePaintExtents.get(skeletonData);
        if (!extents) {
            extents = new WeakMap();
            this._tablePaintExtents.set(skeletonData, extents);
        }

        let paintRanges: readonly [number, number][] | null | undefined;
        const visibleTables: Array<[string, IDocumentSkeletonTable]> = [];
        for (const entry of tables) {
            const [, table] = entry;
            let extent = extents.get(table);
            if (extent === undefined) {
                extent = getTablePaintExtent(table, this._getDocumentFlavor() === DocumentFlavor.TRADITIONAL);
                extents.set(table, extent);
            }
            const tableY = originY + table.top;
            if (extent == null || !Number.isFinite(tableY)) {
                visibleTables.push(entry);
                continue;
            }

            // Expand the stroke center range for line width, rounding and antialiasing.
            const padding = (extent.maxBorderWidth / 2 + 2) / d;
            const overlaps = rangesOverlap(
                tableY + extent.top - padding,
                tableY + extent.bottom + padding,
                viewportTop,
                viewportBottom
            );
            if (hasTablePaintRange(extensionRanges, table)) {
                visibleTables.push(entry);
                continue;
            }
            if (overlaps) {
                visibleTables.push(entry);
                if (visibleRows && table.rows.length > 1 && (tableY + extent.top < viewportTop || tableY + extent.bottom > viewportBottom)) {
                    paintRanges ??= this._getTablePaintRanges(dataModel, extensions);
                    if (paintRanges && !hasTablePaintRange(paintRanges, table)) {
                        // A merged cell paints from its owning row even when that row starts above the clip.
                        visibleRows.set(table, table.rows.filter((row) => {
                            const top = tableY + row.top;
                            return top - padding <= viewportBottom && row.cells.some((cell) => top + cell.pageHeight + padding >= viewportTop);
                        }));
                    }
                }
                continue;
            }

            // Custom ranges can trigger render work such as formula preparation even outside the viewport.
            paintRanges ??= this._getTablePaintRanges(dataModel, extensions);
            if (paintRanges == null) {
                return tables;
            }
            if (hasTablePaintRange(paintRanges, table)) {
                visibleTables.push(entry);
            }
        }
        return visibleTables;
    }

    private _drawBodySections(
        ctx: UniverRenderingContext,
        page: IDocumentSkeletonPage,
        extensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        backgroundExtension: Nullable<ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>>,
        preTextBackgroundExtensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        glyphExtensionsExcludeBackground: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        alignOffsetNoAngle: Vector2,
        centerAngle: number,
        vertexAngle: number,
        renderConfig: IDocumentLayoutRenderConfig,
        parentScale: IScale,
        isContinuousLayout: boolean,
        pageTop: number,
        bounds?: IDocumentRenderBounds
    ): void {
        if (this._drawLiquid == null) {
            return;
        }
        const { sections, marginTop: pagePaddingTop = 0, marginBottom: pagePaddingBottom = 0 } = page;
        const { verticalAlign = VerticalAlign.TOP, wrapStrategy = WrapStrategy.UNSPECIFIED } = renderConfig;
        const isVertical = renderConfig.vertexAngle === VERTICAL_ROTATE_ANGLE && renderConfig.centerAngle === VERTICAL_ROTATE_ANGLE;
        const fieldContext = this._getEmbeddedPageFieldContext();
        const pageReferences = !fieldContext && !isContinuousLayout ? this.getSkeleton()?.getPendingPageReferences?.() : undefined;
        const clip = bounds?.glyphClipBound;
        const matrix = clip ? ctx.getTransform() : undefined;
        // Unknown extensions and deferred streams must receive their original complete glyph sequence.
        const canClipGlyphs = this.constructor === Documents && clip && matrix && matrix.a > 0 && matrix.d > 0 && !matrix.b && !matrix.c
            && [clip.top, clip.bottom, matrix.d, matrix.f].every(Number.isFinite)
            && !vertexAngle && !centerAngle && !renderConfig.stackedText && !this._glyphPaintSink
            && renderConfig.useCustomGlyphRenderer !== BooleanNumber.TRUE && renderConfig.paintTextOutline !== BooleanNumber.TRUE
            && canCullWithCanvasState(ctx)
            && extensions.every(isBuiltInDocumentExtension);
        const glyphClipTop = canClipGlyphs ? (clip.top - 2 - matrix.f) / matrix.d : undefined;
        const glyphClipBottom = canClipGlyphs ? (clip.bottom + 2 - matrix.f) / matrix.d : undefined;

        for (const [sectionIndex, section] of sections.entries()) {
            const { columns } = section;
            const nextSectionTop = sections
                .slice(sectionIndex + 1)
                .find((candidate) => candidate.top > section.top)
                ?.top;
            const separatorHeight = Math.max(
                0,
                (nextSectionTop ?? page.pageHeight - pagePaddingTop - pagePaddingBottom) - section.top
            );

            this._drawLiquid.translateSave();
            this._drawLiquid.translateSection(section);
            drawSectionColumnSeparators(
                ctx,
                section,
                separatorHeight,
                alignOffsetNoAngle.x,
                alignOffsetNoAngle.y
            );

            for (const column of columns) {
                const { lines } = column;

                this._drawLiquid.translateSave();
                this._drawLiquid.translateColumn(column);

                const linesCount = lines.length;
                const visibleLineRange = isContinuousLayout && bounds != null
                    ? getVisibleContinuousLineRange(
                        lines,
                        bounds.viewBound.top,
                        bounds.viewBound.bottom,
                        pageTop + pagePaddingTop + section.top
                    )
                    : { start: 0, end: linesCount };

                const {
                    alignOffset,
                    rotatedHeight: rotatedHeightStore,
                    rotateTranslateXList: rotateTranslateXListApply,
                    rotateTranslateY,
                } = this._getColumnDrawLayout(page, column, alignOffsetNoAngle);
                if (vertexAngle !== 0) {
                    this._drawLiquid.translate(0, -rotateTranslateY);
                }

                // For unrotated text, cull lines at the same vertical position used for painting.
                const lineOrigin = pageTop + section.top + (centerAngle === 0 && vertexAngle === 0 ? alignOffset.y : pagePaddingTop);
                for (let i = visibleLineRange.start; i < visibleLineRange.end; i++) {
                    const line = lines[i];
                    const { divides, type, lineHeight = 0 } = line;

                    if (
                        !isContinuousLayout &&
                        page.pageHeight === Number.POSITIVE_INFINITY &&
                        bounds != null
                    ) {
                        const lineTop = lineOrigin + getLineTop(line);
                        const lineBottom = lineTop + lineHeight;
                        const { top, bottom } = bounds.viewBound;
                        if (
                            lineBottom < top - CONTINUOUS_LAYOUT_LINE_OVERSCAN ||
                            lineTop > bottom + CONTINUOUS_LAYOUT_LINE_OVERSCAN
                        ) {
                            continue;
                        }
                    }

                    if (type === LineType.BLOCK) {
                        for (const extension of extensions) {
                            if (extension.type === DOCS_EXTENSION_TYPE.LINE) {
                                extension.extensionOffset = {
                                    alignOffset,
                                    renderConfig,
                                };
                                extension.draw(ctx, parentScale, line);
                            }
                        }
                    } else {
                        this._drawLiquid.translateSave();
                        this._drawLiquid.translateLine(line, true, true);

                        rotateTranslateXListApply && this._drawLiquid.translate(rotateTranslateXListApply[i]); // x axis offset
                        this._drawLineBackground(ctx, page, line, column.width);

                        const divideLength = divides.length;
                        const skipGlyphs = glyphClipTop !== undefined && glyphClipBottom !== undefined
                            && this._isPlainLineOutsideClip(line, this._drawLiquid.y + alignOffset.y, glyphClipTop, glyphClipBottom);

                        for (let i = 0; i < divideLength; i++) {
                            const divide = divides[i];
                            const glyphGroup = fieldContext
                                ? resolveHeaderFooterFieldGlyphGroup(divide, fieldContext)
                                : pageReferences ? resolvePageReferenceGlyphs(divide, pageReferences) : divide.glyphGroup;

                            this._drawLiquid.translateSave();
                            this._drawLiquid.translateDivide(divide, isVertical && wrapStrategy === WrapStrategy.WRAP, verticalAlign, rotatedHeightStore);

                            this._drawGlyphGroupBackgrounds(
                                ctx,
                                parentScale,
                                glyphGroup,
                                lineHeight,
                                alignOffset,
                                centerAngle,
                                vertexAngle,
                                backgroundExtension,
                                preTextBackgroundExtensions
                            );

                            let textGlyphs = glyphGroup;
                            if (skipGlyphs) {
                                // Later unstyled glyphs inherit the final Canvas text state of this divide.
                                // Dispatch one invisible glyph through the original extensions to retain that state.
                                textGlyphs = [];
                                for (let j = glyphGroup.length - 1; j >= 0; j--) {
                                    if (glyphGroup[j].content) {
                                        textGlyphs = [glyphGroup[j]];
                                        break;
                                    }
                                }
                            }
                            this._drawGlyphGroup(
                                ctx,
                                parentScale,
                                textGlyphs,
                                line,
                                alignOffset,
                                centerAngle,
                                vertexAngle,
                                renderConfig,
                                glyphExtensionsExcludeBackground,
                                { viewBound: bounds?.viewBound } as IDrawInfo
                            );

                            this._drawLiquid.translateRestore();
                        }

                        this._drawParagraphBorders(ctx, page, line, column.width);
                        this._drawLiquid.translateRestore();
                    }
                }

                this._drawLiquid.translateRestore();
            }

            this._drawLiquid.translateRestore();
        }
    }

    private _isPlainLineOutsideClip(line: IDocumentSkeletonLine, top: number, clipTop: number, clipBottom: number): boolean {
        // Keep backgrounds and paragraph borders on their original path. Only ordinary text ink is culled.
        const ink = getPlainTextLineInkBounds(line, top);
        return ink != null && (ink.bottom < clipTop || ink.top > clipBottom);
    }

    private _getColumnDrawLayout(
        page: IDocumentSkeletonPage,
        column: IDocumentSkeletonColumn,
        alignOffset: Vector2
    ): { alignOffset: Vector2; rotatedHeight: number; rotateTranslateXList: number[] | null; rotateTranslateY: number } {
        const {
            marginTop = 0,
            marginBottom = 0,
            marginLeft = 0,
            marginRight = 0,
            renderConfig = {},
        } = page;
        const {
            verticalAlign = VerticalAlign.TOP,
            horizontalAlign = HorizontalAlign.LEFT,
            centerAngle: centerAngleDeg = 0,
            vertexAngle: vertexAngleDeg = 0,
            wrapStrategy = WrapStrategy.UNSPECIFIED,
            cellValueType,
        } = renderConfig;
        const vertexAngle = degToRad(vertexAngleDeg);
        if (vertexAngle === 0) {
            if (wrapStrategy === WrapStrategy.WRAP &&
                (horizontalAlign !== HorizontalAlign.UNSPECIFIED || cellValueType !== CellValueType.NUMBER)) {
                // Wrapped text retains the cell padding rather than block alignment.
                alignOffset.x = marginLeft;
            }
            return { alignOffset, rotatedHeight: 0, rotateTranslateXList: null, rotateTranslateY: 0 };
        }

        const {
            rotateTranslateXList,
            rotatedHeight,
            rotatedWidth,
            fixOffsetX,
            fixOffsetY,
            rotateTranslateY,
        } = getRotateOffsetAndFarthestHypotenuse(column.lines, column.width, vertexAngle);
        let exceedWidthFix = rotatedWidth;
        if (rotatedHeight > this.height && wrapStrategy !== WrapStrategy.WRAP) {
            if (wrapStrategy === WrapStrategy.OVERFLOW || vertexAngle > 0) {
                exceedWidthFix = this.height / Math.tan(Math.abs(vertexAngle));
            }
        }
        const horizontalOffset = this._horizontalHandler(
            exceedWidthFix,
            marginLeft,
            marginRight,
            horizontalAlign,
            vertexAngleDeg,
            centerAngleDeg
        );
        const verticalOffset = this._verticalHandler(rotatedHeight, marginTop, marginBottom, verticalAlign);
        const isVertical = vertexAngleDeg === VERTICAL_ROTATE_ANGLE && centerAngleDeg === VERTICAL_ROTATE_ANGLE;
        let exceedHeightFix = verticalOffset - fixOffsetY;
        if (rotatedHeight > this.height && !isVertical) {
            if (vertexAngle < 0) {
                exceedHeightFix = this.height - (rotatedHeight + fixOffsetY);
            } else {
                exceedHeightFix = -fixOffsetY;
            }
        }
        return {
            alignOffset: Vector2.create(horizontalOffset + fixOffsetX, exceedHeightFix),
            rotatedHeight,
            rotateTranslateXList,
            rotateTranslateY,
        };
    }

    private _drawGlyphGroup(
        ctx: UniverRenderingContext,
        parentScale: IScale,
        glyphGroup: IDocumentSkeletonGlyph[],
        line: IDocumentSkeletonLine,
        alignOffset: Vector2,
        centerAngle: number,
        vertexAngle: number,
        renderConfig: IDocumentLayoutRenderConfig,
        extensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        drawInfo?: IDrawInfo
    ): void {
        if (this._drawLiquid == null) {
            return;
        }
        const { asc = 0, lineHeight = 0 } = line;
        const maxLineAscSin = asc * Math.sin(centerAngle);
        const maxLineAscCos = asc * Math.cos(centerAngle);
        const wordColors = this._wordAutoTextDrawContext;
        let lineShading = wordColors?.currentShadingRgb;
        let defaultTextColor = wordColors?.currentDefaultTextColor;
        if (wordColors && line.backgroundColor?.rgb) {
            lineShading = getWordShadingColor(
                line.backgroundColor.rgb,
                wordColors.currentShadingRgb,
                wordColors.canvasColorService
            );
            if (lineShading !== wordColors.currentShadingRgb) {
                defaultTextColor = getWordAutomaticTextColor(lineShading, wordColors.darkModeText);
            }
        }
        let textColorsByShading: Map<IColorStyle, string> | undefined;

        const horizontal = centerAngle === 0 && vertexAngle === 0;
        for (const glyph of glyphGroup) {
            if (!glyph.content) {
                continue;
            }
            const { width: spanWidth, left: spanLeft, xOffset } = glyph;
            const { x, y } = this._drawLiquid;
            const originTranslate = Vector2.create(x, y);
            const centerPoint = Vector2.create(spanWidth / 2, lineHeight / 2);
            const left = spanLeft + xOffset;
            const spanStartPoint = horizontal
                ? Vector2.create(x + left + alignOffset.x, y + alignOffset.y)
                : calculateRectRotate(originTranslate.addByPoint(left, 0), centerPoint, centerAngle, vertexAngle, alignOffset);
            let spanPointWithFont: Vector2;
            if (renderConfig.stackedText) {
                spanPointWithFont = Vector2.create(
                    spanStartPoint.x + centerPoint.x - glyph.bBox.width / 2,
                    spanStartPoint.y + centerPoint.y + (glyph.bBox.aba - glyph.bBox.abd) / 2
                );
            } else if (horizontal) {
                spanPointWithFont = Vector2.create(spanStartPoint.x, y + asc + alignOffset.y);
            } else {
                spanPointWithFont = calculateRectRotate(
                    originTranslate.addByPoint(spanLeft + maxLineAscSin + xOffset, maxLineAscCos),
                    centerPoint,
                    centerAngle,
                    vertexAngle,
                    alignOffset
                );
            }
            const extensionOffset: IExtensionConfig = {
                originTranslate,
                spanStartPoint,
                spanPointWithFont,
                centerPoint,
                alignOffset,
                renderConfig,
            };
            if (line.reviewMarker?.expanded && glyph.reviewLocation && glyph.ts?.cl?.rgb) {
                extensionOffset.revisionColor = this._getRevisionColor?.(glyph.ts.cl.rgb) ?? glyph.ts.cl.rgb;
            }

            const background = glyph.ts?.bg;
            if (background && lineShading && wordColors) {
                textColorsByShading ??= new Map();
                let textColor = textColorsByShading.get(background);
                if (!textColor) {
                    // Character shading is painted from getColorStyle in Background.
                    const shading = getWordShadingColor(getColorStyle(background), lineShading, wordColors.canvasColorService);
                    textColor = getWordAutomaticTextColor(shading, wordColors.darkModeText);
                    textColorsByShading.set(background, textColor);
                }
                extensionOffset.autoTextColor = textColor;
            } else {
                extensionOffset.autoTextColor = defaultTextColor;
            }

            this._paintGlyph(ctx, parentScale, glyph, extensionOffset, extensions, drawInfo);
        }
    }

    private _paintGlyph(
        context: UniverRenderingContext,
        parentScale: IScale,
        glyph: IDocumentSkeletonGlyph,
        offset: IExtensionConfig,
        extensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        drawInfo?: IDrawInfo
    ): void {
        if (!this._glyphPaintSink) {
            for (const extension of extensions) {
                extension.extensionOffset = offset;
                if (drawInfo) {
                    extension.draw(context, parentScale, glyph, [], { ...drawInfo });
                } else {
                    extension.draw(context, parentScale, glyph);
                }
            }
            return;
        }
        const draw = (target: UniverRenderingContext) => {
            const replayOffset = {
                ...offset,
                originTranslate: offset.originTranslate?.clone(),
                spanStartPoint: offset.spanStartPoint?.clone(),
                spanPointWithFont: offset.spanPointWithFont?.clone(),
                centerPoint: offset.centerPoint?.clone(),
                alignOffset: offset.alignOffset?.clone(),
            };
            for (const extension of extensions) {
                const previous = extension.extensionOffset;
                extension.extensionOffset = replayOffset;
                try {
                    extension.draw(target, parentScale, glyph, [], drawInfo ? { ...drawInfo } : undefined);
                } finally {
                    extension.extensionOffset = previous;
                }
            }
        };
        const matrix = context.getTransform();
        this._glyphPaints.push({
            group: glyph.ts?.customGlyphGroup,
            transform: [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f],
            draw,
        });
    }

    private _drawTable(
        ctx: UniverRenderingContext,
        page: IDocumentSkeletonPage,
        skeTables: Iterable<[string, IDocumentSkeletonTable]>,
        extensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        backgroundExtension: Nullable<ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>>,
        preTextBackgroundExtensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        glyphExtensionsExcludeBackground: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        alignOffsetNoAngle: Vector2,
        centerAngle: number,
        vertexAngle: number,
        renderConfig: IDocumentLayoutRenderConfig,
        parentScale: IScale,
        fieldContext?: IHeaderFooterFieldContext,
        visibleRows?: ReadonlyMap<IDocumentSkeletonTable, IDocumentSkeletonRow[]>
    ) {
        const drawLiquid = this._drawLiquid;
        if (drawLiquid == null) {
            return;
        }

        const renderUnitId = this._getRenderUnitId();

        for (const [tableId, tableSkeleton] of skeTables) {
            const { top: tableTop, left: tableLeft } = tableSkeleton;
            const rows = visibleRows?.get(tableSkeleton) ?? tableSkeleton.rows;
            const sourceTableId = getTableIdAndSliceIndex(tableId).tableId;
            // Printed tables follow paper geometry, independently of editor scrolling and viewport registration.
            const viewport = ctx.__mode === 'printing'
                ? null
                : this._getTableViewport(page, tableSkeleton, renderUnitId, sourceTableId);
            drawLiquid.translateSave();
            if (tableSkeleton.reviewMarker) {
                const expanded = tableSkeleton.reviewMarker.expanded;
                ctx.save();
                ctx.fillStyle = this._getRevisionColor?.(expanded ? 'expandedMargin' : 'simpleMargin') ?? (expanded ? expandedReviewMarkerColor : simpleReviewMarkerColor);
                fillRectByPrecisionBounds(ctx, drawLiquid.x + page.marginLeft - getReviewMarkerInset(page.marginLeft), drawLiquid.y + page.marginTop + tableTop, 2, tableSkeleton.height);
                ctx.restore();
            }
            drawLiquid.translate(tableLeft, tableTop);

            if (hasDocsTableHorizontalViewport(viewport)) {
                const { x, y } = drawLiquid;
                const clipLeft = x + page.marginLeft - (viewport.leadingInsetLeft ?? 0);
                ctx.save();
                ctx.beginPath();
                ctx.rectByPrecision(
                    clipLeft - TABLE_VIEWPORT_BORDER_CLIP_PADDING,
                    y + page.marginTop - TABLE_VIEWPORT_BORDER_CLIP_PADDING,
                    viewport.viewportWidth + TABLE_VIEWPORT_BORDER_CLIP_PADDING * 2,
                    tableSkeleton.height + TABLE_VIEWPORT_BORDER_CLIP_PADDING * 2
                );
                ctx.closePath();
                ctx.clip();
                drawLiquid.translate(-viewport.scrollLeft, 0);
            }

            this._drawTableCellBackgrounds(ctx, page, tableSkeleton, rows);
            this._drawSpacedTableFrame(ctx, page, tableSkeleton);

            for (const row of rows) {
                const { top: rowTop, cells } = row;
                drawLiquid.translateSave();
                drawLiquid.translate(0, rowTop);

                for (let column = 0; column < cells.length; column++) {
                    const cell = cells[column];
                    const { left: cellLeft } = cell;
                    drawLiquid.translateSave();
                    drawLiquid.translate(cellLeft, 0);

                    if ((cell as IDocumentSkeletonPage & { isMergedCellCovered?: boolean }).isMergedCellCovered) {
                        // A covered cell paints no content of its own, but a page break can cut the merge
                        // it belongs to; the side borders and the merge master's background then have to be
                        // painted from this page as well.
                        this._drawTableCellBordersAndBg(ctx, page, cell, true);
                    } else {
                        this._drawTableCell(
                            ctx,
                            page,
                            cell,
                            column,
                            extensions,
                            backgroundExtension,
                            preTextBackgroundExtensions,
                            glyphExtensionsExcludeBackground,
                            alignOffsetNoAngle,
                            centerAngle,
                            vertexAngle,
                            renderConfig,
                            parentScale,
                            fieldContext
                        );
                    }

                    drawLiquid.translateRestore();
                }

                drawLiquid.translateRestore();
            }

            if (hasDocsTableHorizontalViewport(viewport)) {
                ctx.restore();
            }

            drawLiquid.translateRestore();
        }
    }

    private _drawColumnGroups(
        ctx: UniverRenderingContext,
        page: IDocumentSkeletonPage,
        skeColumnGroups: Map<string, IDocumentSkeletonColumnGroup>,
        extensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        backgroundExtension: Nullable<ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>>,
        preTextBackgroundExtensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        glyphExtensionsExcludeBackground: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        alignOffsetNoAngle: Vector2,
        centerAngle: number,
        vertexAngle: number,
        renderConfig: IDocumentLayoutRenderConfig,
        parentScale: IScale
    ) {
        const drawLiquid = this._drawLiquid;
        if (drawLiquid == null) {
            return;
        }

        for (const columnGroup of skeColumnGroups.values()) {
            drawLiquid.translateSave();
            drawLiquid.translate(columnGroup.left, columnGroup.top);

            for (const column of columnGroup.columns) {
                drawLiquid.translateSave();
                drawLiquid.translate(column.left, column.top);
                this._drawNestedPageContent(
                    ctx,
                    page,
                    column.page,
                    extensions,
                    backgroundExtension,
                    preTextBackgroundExtensions,
                    glyphExtensionsExcludeBackground,
                    alignOffsetNoAngle,
                    centerAngle,
                    vertexAngle,
                    renderConfig,
                    parentScale,
                    this._getEmbeddedPageFieldContext()
                );
                drawLiquid.translateRestore();
            }

            drawLiquid.translateRestore();
        }
    }

    private _getEmbeddedPageFieldContext(): IHeaderFooterFieldContext | undefined {
        if (!this._pageFieldContext) {
            return undefined;
        }
        const viewModel = this.getSkeleton()?.getViewModel();
        return viewModel
            ? { ...this._pageFieldContext, customRanges: viewModel.getBody()?.customRanges ?? [], viewModel }
            : undefined;
    }

    private _drawTableCellBackgrounds(
        ctx: UniverRenderingContext,
        page: IDocumentSkeletonPage,
        tableSkeleton: IDocumentSkeletonTable,
        rows = tableSkeleton.rows
    ) {
        if (this._drawLiquid == null) {
            return;
        }

        const backgrounds = new Map<string, Array<{ x: number; y: number; width: number; height: number }>>();
        const tableX = this._drawLiquid.x + page.marginLeft;
        const tableY = this._drawLiquid.y + page.marginTop;

        for (const row of rows) {
            row.cells.forEach((cell, index) => {
                if ((cell as IDocumentSkeletonPage & { isMergedCellCovered?: boolean }).isMergedCellCovered) {
                    return;
                }

                const cellSource = row.rowSource.tableCells[index];
                if (!cellSource || cellSource.rowSpan === 0 || cellSource.columnSpan === 0) {
                    return;
                }

                const color = cellSource.backgroundColor?.rgb;
                if (!color) {
                    return;
                }

                const rects = backgrounds.get(color) ?? [];
                const insets = getTableCellSpacingInsets(tableSkeleton.tableSource, row.index, index);
                rects.push({
                    x: tableX + cell.left + insets.left,
                    y: tableY + row.top + insets.top,
                    width: Math.max(0, cell.pageWidth - insets.left - insets.right),
                    height: Math.max(0, cell.pageHeight - insets.top - insets.bottom),
                });
                backgrounds.set(color, rects);
            });
        }

        backgrounds.forEach((rects, color) => {
            ctx.save();
            ctx.fillStyle = color;
            ctx.beginPath();
            rects.forEach(({ x, y, width, height }) => {
                rectByPrecisionBounds(ctx, x, y, width, height);
            });
            ctx.fill();
            ctx.closePath();
            ctx.restore();
        });
    }

    private _getTableViewport(
        page: IDocumentSkeletonPage,
        tableSkeleton: IDocumentSkeletonTable,
        unitId: string,
        tableId: string
    ): IDocsTableRenderViewport | null {
        const viewport = getDocsTableRenderViewport(unitId, tableId);
        if (viewport) {
            return viewport;
        }

        const { pageWidth } = page;
        if (!Number.isFinite(pageWidth)) {
            return null;
        }

        const viewportWidth = getDocsTableLayoutViewportWidth(
            page,
            tableSkeleton.left,
            tableSkeleton.tableSource,
            this._getDocumentFlavor()
        );
        if (viewportWidth <= 0 || tableSkeleton.width <= viewportWidth) {
            return null;
        }

        return {
            contentWidth: tableSkeleton.width,
            scrollLeft: 0,
            viewportWidth,
        };
    }

    private _getRenderUnitId(): string {
        const skeleton = this.getSkeleton() as {
            getViewModel?: () => {
                getDataModel?: () => {
                    getUnitId?: () => string;
                };
            };
        } | undefined;
        const viewModel = skeleton?.getViewModel?.();
        const dataModel = viewModel?.getDataModel?.();

        return dataModel?.getUnitId?.() ?? this.oKey;
    }

    private _getDocumentFlavor() {
        const skeleton = this.getSkeleton() as {
            getViewModel?: () => {
                getSnapshot?: () => {
                    documentStyle?: {
                        documentFlavor?: DocumentFlavor;
                    };
                };
            };
        } | undefined;
        const documentFlavor = skeleton?.getViewModel?.()?.getSnapshot?.()?.documentStyle?.documentFlavor;

        return documentFlavor;
    }

    private _getWordAutoTextDrawContext(): IWordAutoTextDrawContext {
        const canvasColorService = this.getScene()?.getEngine()?.canvasColorService;
        const pageShading = new ColorKit(canvasColorService?.getRenderColor(WORD_DEFAULT_PAGE_COLOR) ?? WORD_DEFAULT_PAGE_COLOR);
        const pageShadingRgb = pageShading.toRgb();
        const renderedBlackLuminance = canvasColorService
            ? new ColorKit(canvasColorService.getRenderColor(COLOR_BLACK_RGB)).getLuminance()
            : 0;
        const renderedWhiteLuminance = pageShading.getLuminance();
        // Dark mode transforms both logical colors before the canvas paints them.
        const darkModeText = renderedBlackLuminance > renderedWhiteLuminance
            ? { black: renderedBlackLuminance, white: renderedWhiteLuminance }
            : undefined;
        const defaultPageTextColor = getWordAutomaticTextColor(pageShadingRgb, darkModeText);
        return {
            canvasColorService,
            pageShadingRgb,
            darkModeText,
            defaultPageTextColor,
            currentShadingRgb: pageShadingRgb,
            currentDefaultTextColor: defaultPageTextColor,
            pageCellShadingCache: new Map(),
        };
    }

    private _applyWordCellShading(
        wordColors: IWordAutoTextDrawContext,
        cell: IDocumentSkeletonPage,
        column: number
    ): boolean {
        const row = cell.parent as Nullable<IDocumentSkeletonRow>;
        const cellSource = column >= 0 ? row?.rowSource.tableCells[column] : undefined;
        const paintedCell = cellSource?.rowSpan === 0 && row
            ? this._getVerticalMergeStart(row, column)?.cell
            : cellSource;
        const cellBackground = paintedCell?.backgroundColor?.rgb;
        if (!cellBackground) {
            return false;
        }

        if (wordColors.currentShadingRgb === wordColors.pageShadingRgb) {
            let cached = wordColors.pageCellShadingCache.get(cellBackground);
            if (!cached) {
                const shadingRgb = getWordShadingColor(
                    cellBackground,
                    wordColors.pageShadingRgb,
                    wordColors.canvasColorService
                );
                const defaultTextColor = shadingRgb === wordColors.pageShadingRgb
                    ? wordColors.defaultPageTextColor
                    : getWordAutomaticTextColor(shadingRgb, wordColors.darkModeText);
                cached = { shadingRgb, defaultTextColor };
                wordColors.pageCellShadingCache.set(cellBackground, cached);
            }
            if (cached.shadingRgb === wordColors.currentShadingRgb) {
                return false;
            }
            wordColors.currentShadingRgb = cached.shadingRgb;
            wordColors.currentDefaultTextColor = cached.defaultTextColor;
            return true;
        }

        const shadingRgb = getWordShadingColor(
            cellBackground,
            wordColors.currentShadingRgb,
            wordColors.canvasColorService
        );
        if (shadingRgb === wordColors.currentShadingRgb) {
            return false;
        }
        wordColors.currentShadingRgb = shadingRgb;
        wordColors.currentDefaultTextColor = getWordAutomaticTextColor(shadingRgb, wordColors.darkModeText);
        return true;
    }

    private _drawLineBackground(
        ctx: UniverRenderingContext,
        page: IDocumentSkeletonPage,
        line: IDocumentSkeletonLine,
        width = page.pageWidth - page.marginLeft - page.marginRight,
        left = 0,
        top = 0
    ) {
        const color = line.backgroundColor?.rgb;
        if ((!color && !line.reviewMarker) || this._drawLiquid == null) {
            return;
        }

        let { x, y } = this._drawLiquid;
        const { marginLeft, marginTop } = page;

        x += marginLeft + (left ?? 0);
        y -= line.marginTop;
        y -= line.paddingTop;
        y += marginTop + top;

        ctx.save();
        if (color) {
            ctx.fillStyle = color;
            fillRectByPrecisionBounds(ctx, x, y, width, line.lineHeight);
        }
        if (line.reviewMarker) {
            const color = line.reviewMarker.expanded ? expandedReviewMarkerColor : simpleReviewMarkerColor;
            ctx.fillStyle = this._getRevisionColor?.(line.reviewMarker.expanded ? 'expandedMargin' : 'simpleMargin') ?? color;
            fillRectByPrecisionBounds(ctx, x - getReviewMarkerInset(marginLeft), y, 2, line.lineHeight);
        }
        ctx.restore();
    }

    private _drawParagraphBorders(
        ctx: UniverRenderingContext,
        page: IDocumentSkeletonPage,
        line: IDocumentSkeletonLine,
        width = page.pageWidth - page.marginLeft - page.marginRight,
        left = 0,
        top = 0
    ) {
        const bottomBorder = line.borderBetween ?? line.borderBottom;
        if (
            this._drawLiquid == null ||
            (!line.borderTop && !bottomBorder && !line.borderLeft && !line.borderRight)
        ) {
            return;
        }
        let { x, y } = this._drawLiquid;
        const { marginLeft, marginTop } = page;

        x += marginLeft + (left ?? 0);
        y -= line.marginTop;
        y -= line.paddingTop;
        y += marginTop + top;

        // Word adds 1.5pt of horizontal clearance, even for top/bottom-only paragraph borders.
        // Border spacing reaches the inner edge; Canvas strokes are centered on their path.
        const traditional = this._getDocumentFlavor() === DocumentFlavor.TRADITIONAL;
        const leftWidth = getDocumentBorderWidth(line.borderLeft);
        const rightWidth = getDocumentBorderWidth(line.borderRight);
        const leftOutset = traditional ? 2 + leftWidth / 2 : 0;
        const rightOutset = traditional ? 2 + rightWidth / 2 : 0;
        const borderPaddingLeft = traditional ? line.paragraphBorderPaddingLeft ?? line.paragraphPaddingLeft : line.paragraphPaddingLeft;
        const startX = x + (borderPaddingLeft ?? 0) - (line.borderLeft?.padding ?? 0) - leftOutset;
        const endX = x + width - (line.paragraphPaddingRight ?? 0) + (line.borderRight?.padding ?? 0) + rightOutset;
        const startY = y + line.marginTop + (line.borderTopSpace ?? 0) - (line.borderTop?.padding ?? 0) +
            (traditional ? line.minimumLineLeading ?? 0 : 0);
        const afterSpacing = traditional && line.borderBetween ? line.spaceBelowApply ?? 0 : 0;
        const endY = y + line.lineHeight - line.marginBottom - (line.borderBottomSpace ?? 0) + (bottomBorder?.padding ?? 0) + afterSpacing;
        const drawBorder = (border: IParagraphBorder, type: BORDER_TYPE) => {
            const stroke = {
                width: { v: border.width ?? 1 },
                color: { rgb: border.color.rgb === 'auto' ? COLOR_BLACK_RGB : getColorStyleForCanvas(border.color) ?? COLOR_BLACK_RGB },
                dashStyle: border.dashStyle,
            };
            if (border.style == null) {
                this._drawBorder(ctx, stroke, type, { startX, startY, endX, endY });
                return;
            }
            const bands = getDocumentBorderBands(border);
            const extent = getDocumentBorderWidth(border);
            const horizontal = type === BORDER_TYPE.TOP || type === BORDER_TYPE.BOTTOM;
            let offset = type === BORDER_TYPE.TOP ? startY - extent : endY;
            if (!horizontal) {
                offset = (type === BORDER_TYPE.LEFT ? startX : endX) - extent / 2;
            }
            for (const [index, width] of bands.entries()) {
                if (index % 2 === 0) {
                    const position = { startX, startY, endX, endY };
                    const center = offset + width / 2;
                    if (type === BORDER_TYPE.TOP) {
                        position.startY = center;
                    } else if (type === BORDER_TYPE.BOTTOM) {
                        position.endY = center;
                    } else if (type === BORDER_TYPE.LEFT) {
                        position.startX = center;
                    } else {
                        position.endX = center;
                    }
                    this._drawBorder(ctx, { ...stroke, width: { v: width } }, type, position);
                }
                offset += width;
            }
        };

        if (line.borderTop) {
            drawBorder(line.borderTop, BORDER_TYPE.TOP);
        }
        if (bottomBorder) {
            drawBorder(bottomBorder, BORDER_TYPE.BOTTOM);
        }
        if (line.borderLeft) {
            drawBorder(line.borderLeft, BORDER_TYPE.LEFT);
        }
        if (line.borderRight) {
            drawBorder(line.borderRight, BORDER_TYPE.RIGHT);
        }
    }

    private _drawGlyphGroupBackgrounds(
        ctx: UniverRenderingContext,
        parentScale: IScale,
        glyphGroup: IDocumentSkeletonGlyph[],
        lineHeight: number,
        alignOffset: Vector2,
        centerAngle: number,
        vertexAngle: number,
        backgroundExtension: Nullable<ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>>,
        preTextBackgroundExtensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[]
    ) {
        if (this._drawLiquid == null) {
            return;
        }

        // Deferred paint streams retain their original glyph records, including empty background dispatches.
        for (const glyph of preTextBackgroundExtensions.length || this._glyphPaintSink ? glyphGroup : []) {
            if (!glyph.content) {
                continue;
            }

            const { width: spanWidth, left: spanLeft, xOffset } = glyph;
            const { x: translateX, y: translateY } = this._drawLiquid;
            const originTranslate = Vector2.create(translateX, translateY);
            const centerPoint = Vector2.create(spanWidth / 2, lineHeight / 2);
            const spanStartPoint = calculateRectRotate(
                originTranslate.addByPoint(spanLeft + xOffset, 0),
                centerPoint,
                centerAngle,
                vertexAngle,
                alignOffset
            );

            this._paintGlyph(ctx, parentScale, glyph, {
                originTranslate,
                spanStartPoint,
                centerPoint,
                alignOffset,
            }, preTextBackgroundExtensions);
        }

        if (!backgroundExtension) {
            return;
        }

        const backgroundRuns = collectBackgroundGlyphRuns(glyphGroup);

        for (const backgroundRun of backgroundRuns) {
            const { glyph, left: spanLeft, width: spanWidth } = backgroundRun;
            const { x: translateX, y: translateY } = this._drawLiquid;
            const originTranslate = Vector2.create(translateX, translateY);
            const centerPoint = Vector2.create(spanWidth / 2, lineHeight / 2);
            const spanStartPoint = calculateRectRotate(
                originTranslate.addByPoint(spanLeft, 0),
                centerPoint,
                centerAngle,
                vertexAngle,
                alignOffset
            );

            this._paintGlyph(ctx, parentScale, glyph, { spanStartPoint }, [backgroundExtension]);
        }
    }

    // TODO: @JOCS, DRY!!!
    private _drawTableCell(
        ctx: UniverRenderingContext,
        page: IDocumentSkeletonPage,
        cell: IDocumentSkeletonPage,
        column: number,
        extensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        backgroundExtension: Nullable<ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>>,
        preTextBackgroundExtensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        glyphExtensionsExcludeBackground: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        alignOffsetNoAngle: Vector2,
        centerAngle: number,
        vertexAngle: number,
        renderConfig: IDocumentLayoutRenderConfig,
        parentScale: IScale,
        fieldContext?: IHeaderFooterFieldContext
    ) {
        if (this._drawLiquid == null) {
            return;
        }
        this._drawTableCellBordersAndBg(ctx, page, cell, false);

        const wordColors = this._wordAutoTextDrawContext;
        const previousShadingRgb = wordColors?.currentShadingRgb;
        const previousDefaultTextColor = wordColors?.currentDefaultTextColor;
        const updatedWordShading = wordColors != null && this._applyWordCellShading(wordColors, cell, column);

        try {
            this._drawNestedPageContent(
                ctx,
                page,
                cell,
                extensions,
                backgroundExtension,
                preTextBackgroundExtensions,
                glyphExtensionsExcludeBackground,
                alignOffsetNoAngle,
                centerAngle,
                vertexAngle,
                renderConfig,
                parentScale,
                fieldContext
            );
        } finally {
            if (updatedWordShading && previousShadingRgb != null && previousDefaultTextColor != null) {
                wordColors.currentShadingRgb = previousShadingRgb;
                wordColors.currentDefaultTextColor = previousDefaultTextColor;
            }
        }
    }

    private _drawNestedPageContent(
        ctx: UniverRenderingContext,
        parentPage: IDocumentSkeletonPage,
        nestedPage: IDocumentSkeletonPage,
        extensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        backgroundExtension: Nullable<ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>>,
        preTextBackgroundExtensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        glyphExtensionsExcludeBackground: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        alignOffsetNoAngle: Vector2,
        centerAngle: number,
        vertexAngle: number,
        renderConfig: IDocumentLayoutRenderConfig,
        parentScale: IScale,
        fieldContext?: IHeaderFooterFieldContext
    ) {
        if (this._drawLiquid == null) {
            return;
        }
        const { sections, marginLeft, marginTop, skeTables } = nestedPage;
        let alignOffset = Vector2.create(alignOffsetNoAngle.x + marginLeft, alignOffsetNoAngle.y + marginTop);
        ctx.save();
        const drawLiquid = this._drawLiquid;
        const { x, y } = this._drawLiquid;
        const { pageWidth, pageHeight } = nestedPage;
        let clipOffset = Vector2.create(parentPage.marginLeft, parentPage.marginTop);
        if (isColumnGroupNestedPage(nestedPage)) {
            clipOffset = alignOffset;
        } else if (parentPage.type === DocumentSkeletonPageType.CELL) {
            clipOffset = alignOffsetNoAngle;
        }
        const clipOrigin = { x: x + clipOffset.x, y: y + clipOffset.y };
        const isVerticalCell = nestedPage.cellTextDirection === 'tbRlV';
        if (isVerticalCell) {
            this._drawLiquid.translateSave();
            this._drawLiquid.translate(-x, -y);
            alignOffset = Vector2.create(clipOrigin.x + pageWidth - marginTop, clipOrigin.y + marginLeft);
            centerAngle = Math.PI / 2;
            vertexAngle = Math.PI / 2;
            renderConfig = { ...renderConfig, centerAngle: 90, vertexAngle: 90 };
        }

        const drawNestedTables = (tables: Map<string, IDocumentSkeletonTable>): void => {
            drawLiquid.translateSave();
            drawLiquid.translate(alignOffset.x, alignOffset.y);
            this._drawTable(
                ctx,
                {
                    ...nestedPage,
                    marginLeft: 0,
                    marginTop: 0,
                },
                tables,
                extensions,
                backgroundExtension,
                preTextBackgroundExtensions,
                glyphExtensionsExcludeBackground,
                Vector2.create(0, 0),
                centerAngle,
                vertexAngle,
                renderConfig,
                parentScale,
                fieldContext
            );
            drawLiquid.translateRestore();
        };
        // Floating tables can extend past their anchor cell into a neighbouring
        // gutter. Preserve ancestor clips without applying that cell's text clip.
        const floatingTables = new Map([...skeTables].filter(([, table]) =>
            nestedPage.type === DocumentSkeletonPageType.CELL && !isVerticalCell &&
            this._getDocumentFlavor() === DocumentFlavor.TRADITIONAL &&
            table.tableSource.textWrap === TableTextWrapType.WRAP
        ));
        if (floatingTables.size > 0) {
            drawNestedTables(floatingTables);
        }

        if (shouldClipNestedPageContent(nestedPage)) {
            ctx.beginPath();
            ctx.rectByPrecision(clipOrigin.x, clipOrigin.y, pageWidth, pageHeight);
            ctx.closePath();
            ctx.clip();
        }

        const clippedTables = floatingTables.size > 0
            ? new Map([...skeTables].filter(([id]) => !floatingTables.has(id)))
            : skeTables;
        if (clippedTables.size > 0) {
            drawNestedTables(clippedTables);
        }

        for (const section of sections) {
            const { columns } = section;

            this._drawLiquid.translateSave();
            this._drawLiquid.translateSection(section);

            for (const column of columns) {
                const { lines } = column;

                this._drawLiquid.translateSave();
                this._drawLiquid.translateColumn(column);

                const linesCount = lines.length;

                for (let i = 0; i < linesCount; i++) {
                    const line = lines[i];
                    const { divides, type, lineHeight = 0 } = line;

                    if (type === LineType.BLOCK) {
                        for (const extension of extensions) {
                            if (extension.type === DOCS_EXTENSION_TYPE.LINE) {
                                extension.extensionOffset = {
                                    alignOffset,
                                    renderConfig,
                                };
                                extension.draw(ctx, parentScale, line);
                            }
                        }
                    } else {
                        this._drawLiquid.translateSave();
                        this._drawLiquid.translateLine(line, true, true);
                        this._drawLineBackground(
                            ctx,
                            nestedPage,
                            line,
                            column.width,
                            parentPage.marginLeft,
                            parentPage.marginTop
                        );

                        const divideLength = divides.length;

                        for (let i = 0; i < divideLength; i++) {
                            const divide = divides[i];
                            const glyphGroup = fieldContext
                                ? resolveHeaderFooterFieldGlyphGroup(divide, fieldContext)
                                : divide.glyphGroup;

                            this._drawLiquid.translateSave();
                            this._drawLiquid.translateDivide(divide);

                            this._drawGlyphGroupBackgrounds(
                                ctx,
                                parentScale,
                                glyphGroup,
                                lineHeight,
                                alignOffset,
                                centerAngle,
                                vertexAngle,
                                backgroundExtension,
                                preTextBackgroundExtensions
                            );

                            this._drawGlyphGroup(
                                ctx,
                                parentScale,
                                glyphGroup,
                                line,
                                alignOffset,
                                centerAngle,
                                vertexAngle,
                                renderConfig,
                                glyphExtensionsExcludeBackground
                            );

                            this._drawLiquid.translateRestore();
                        }

                        this._drawParagraphBorders(
                            ctx,
                            nestedPage,
                            line,
                            column.width,
                            parentPage.marginLeft,
                            parentPage.marginTop
                        );

                        this._drawLiquid.translateRestore();
                    }
                }

                this._drawLiquid.translateRestore();
            }

            this._drawLiquid.translateRestore();
        }

        if (isVerticalCell) {
            this._drawLiquid.translateRestore();
        }
        ctx.restore();
    }

    private _drawTableCellBordersAndBg(
        ctx: UniverRenderingContext,
        page: IDocumentSkeletonPage,
        cell: IDocumentSkeletonPage,
        drawBackground = true
    ) {
        const { marginLeft, marginTop } = page;
        const { pageWidth, pageHeight } = cell;
        const rowSke = cell.parent as IDocumentSkeletonRow;
        const index = rowSke.cells.indexOf(cell);

        if (index < 0) {
            return;
        }

        const cellSource = rowSke.rowSource.tableCells[index];
        const tableSke = rowSke.parent as IDocumentSkeletonTable | undefined;
        const rowIndexInTable = tableSke?.rows.indexOf(rowSke);
        const rowIndex = rowIndexInTable == null || rowIndexInTable < 0 ? rowSke.index ?? 0 : rowIndexInTable;

        if (!cellSource || cellSource.columnSpan === 0) {
            return;
        }

        if (this._drawLiquid == null) {
            return;
        }
        let { x, y } = this._drawLiquid;

        x += marginLeft;
        y += marginTop;

        const position = {
            startX: x,
            startY: y,
            endX: x + pageWidth,
            endY: y + pageHeight,
        };

        if (cellSource.rowSpan === 0) {
            this._drawSplitMergedCellBorders(ctx, rowSke, tableSke, index, position, drawBackground, {
                x,
                y,
                pageWidth,
                pageHeight,
            });
            return;
        }

        // Draw cell bg.
        if (drawBackground && cellSource.backgroundColor?.rgb) {
            ctx.save();
            ctx.fillStyle = cellSource.backgroundColor.rgb;
            fillRectByPrecisionBounds(ctx, x, y, pageWidth, pageHeight);
            ctx.restore();
        }

        if (tableSke?.tableSource && getTableCellSpacing(tableSke.tableSource, rowSke.index) != null) {
            const insets = getTableCellSpacingInsets(tableSke.tableSource, rowSke.index, index);
            position.startX += Math.min(pageWidth, insets.left);
            position.endX = Math.max(position.startX, position.endX - insets.right);
            position.startY += Math.min(pageHeight, insets.top);
            position.endY = Math.max(position.startY, position.endY - insets.bottom);
            for (const [edge, type] of [['borderTop', BORDER_TYPE.TOP], ['borderBottom', BORDER_TYPE.BOTTOM], ['borderLeft', BORDER_TYPE.LEFT], ['borderRight', BORDER_TYPE.RIGHT]] as const) {
                this._drawBorder(ctx, cellSource[edge] ?? null, type, position);
            }
            return;
        }

        const rightCellSource = this._getTableCellSource(rowSke, index + 1);
        const rowSourceIndex = rowSke.index ?? 0;
        const sourceRows = tableSke?.tableSource?.tableRows;
        const bottomCellSource = tableSke ? this._getTableCellSource(tableSke.rows[rowIndex + 1], index) : undefined;
        // A table split across pages leaves the row that owns a shared horizontal edge on the other
        // page, which would drop the border on the two fragment edges. Fall back to the source table.
        const adjacentCellSource = bottomCellSource ?? sourceRows?.[rowSourceIndex + 1]?.tableCells[index];
        const bottom = cellSource.borderBottom;
        const bottomBorder = this._getDocumentFlavor() === DocumentFlavor.TRADITIONAL && rowIndex === (tableSke?.rows.length ?? 1) - 1
            ? bottom?.tableBottomBorder ?? bottom
            : bottom;
        this._drawBorder(ctx, this._resolveTableCellBorder(cellSource.borderRight, rightCellSource?.borderLeft), BORDER_TYPE.RIGHT, position);
        this._drawBorder(ctx, this._resolveTableCellBorder(bottomBorder, adjacentCellSource?.borderTop), BORDER_TYPE.BOTTOM, position);

        if (rowIndex <= 0) {
            const top = cellSource.borderTop;
            const border = this._getDocumentFlavor() === DocumentFlavor.TRADITIONAL ? top?.tableTopBorder ?? top : top;
            const previousCellSource = rowSourceIndex > 0 ? sourceRows?.[rowSourceIndex - 1]?.tableCells[index] : undefined;
            this._drawBorder(ctx, this._resolveTableCellBorder(border, previousCellSource?.borderBottom), BORDER_TYPE.TOP, position);
        } else if (tableSke) {
            // The preceding row owns shared horizontal edges, but omitted grid
            // columns can leave part of this cell's top without an owner.
            let left = cell.left;
            const right = cell.left + pageWidth;
            const drawExposedTop = (end: number) => {
                if (end > left) {
                    this._drawBorder(ctx, this._resolveTableCellBorder(cellSource.borderTop), BORDER_TYPE.TOP, {
                        ...position,
                        startX: x + left - cell.left,
                        endX: x + end - cell.left,
                    });
                }
            };
            const previous = tableSke.rows[rowIndex - 1];
            for (const [column, above] of previous.cells.entries()) {
                const source = previous.rowSource.tableCells[column];
                if (source?.rowSpan === 0 || source?.columnSpan === 0) {
                    continue;
                }
                drawExposedTop(Math.min(right, above.left));
                left = Math.max(left, above.left + above.pageWidth);
                if (left >= right) {
                    break;
                }
            }
            drawExposedTop(right);
        }

        if (index <= 0) {
            this._drawBorder(ctx, this._resolveTableCellBorder(cellSource.borderLeft), BORDER_TYPE.LEFT, position);
        }
    }

    private _drawSpacedTableFrame(ctx: UniverRenderingContext, page: IDocumentSkeletonPage, table: IDocumentSkeletonTable): void {
        const frame = getSpacedTableFrame(table);
        if (this._drawLiquid == null || frame == null) {
            return;
        }
        const { borders, position: local } = frame;
        const x = this._drawLiquid.x + page.marginLeft;
        const y = this._drawLiquid.y + page.marginTop;
        const position = {
            startX: x + local.startX,
            startY: y + local.startY,
            endX: x + local.endX,
            endY: y + local.endY,
        };
        for (const [edge, type] of [['top', BORDER_TYPE.TOP], ['bottom', BORDER_TYPE.BOTTOM], ['left', BORDER_TYPE.LEFT], ['right', BORDER_TYPE.RIGHT]] as const) {
            this._drawBorder(ctx, borders[edge] ?? null, type, position);
        }
    }

    private _getTableCellSource(row: Nullable<IDocumentSkeletonRow>, column: number): Nullable<ITableCell> {
        return row?.rowSource.tableCells[column] ?? null;
    }

    private _getVerticalMergeStart(row: IDocumentSkeletonRow, column: number) {
        const rows = row.parent?.tableSource.tableRows;
        if (!rows) {
            return;
        }
        let index = row.index - 1;
        while (index >= 0 && rows[index]?.tableCells[column]?.rowSpan === 0) {
            index -= 1;
        }
        const cell = rows[index]?.tableCells[column];
        const span = cell?.rowSpan ?? 0;
        if (cell && span > 1) {
            return { cell, index, span };
        }
    }

    /**
     * A vertically merged cell is painted once, by the cell that starts the merge. A page break can
     * cut that cell in two, and then the start cell only covers the first page: the covered cells on
     * the following pages have to paint the merge's side borders (and its closing edge) themselves.
     */
    private _drawSplitMergedCellBorders(
        ctx: UniverRenderingContext,
        rowSke: IDocumentSkeletonRow,
        tableSke: IDocumentSkeletonTable | undefined,
        column: number,
        position: { startX: number; startY: number; endX: number; endY: number },
        drawBackground: boolean,
        bounds: { x: number; y: number; pageWidth: number; pageHeight: number }
    ) {
        const cellSource = rowSke.rowSource.tableCells[column];
        const mergeStart = this._getVerticalMergeStart(rowSke, column);
        const tableRows = tableSke?.tableSource?.tableRows;
        if (!cellSource || !mergeStart || !tableRows) {
            return;
        }

        const { cell: startCell, index: startRowIndex, span: rowSpan } = mergeStart;
        const rowSourceIndex = rowSke.index ?? 0;

        // The page that owns the merge start already paints the whole merged cell box. Repeated
        // header rows are copied from row 0, so compare against the first body row of this page.
        const pageRows = tableSke?.rows ?? [];
        const firstBodyRow = pageRows.find((pageRow) => !pageRow.isRepeatRow) ?? pageRows[0];
        const firstRowInPage = firstBodyRow?.index ?? 0;
        if (startRowIndex >= firstRowInPage) {
            return;
        }

        const { x, y, pageWidth, pageHeight } = bounds;

        if (drawBackground && startCell.backgroundColor?.rgb) {
            ctx.save();
            ctx.fillStyle = startCell.backgroundColor.rgb;
            fillRectByPrecisionBounds(ctx, x, y, pageWidth, pageHeight);
            ctx.restore();
        }

        const nextCellSource = rowSke.rowSource.tableCells[column + 1];

        // Word closes the fragment with the row edge at the page split, including across a merged
        // cell that continues from the previous page, so the top line does not break off there.
        if (rowSourceIndex === firstRowInPage) {
            const top = cellSource.borderTop;
            const topBorder = this._getDocumentFlavor() === DocumentFlavor.TRADITIONAL
                ? top?.tableTopBorder ?? top
                : top;
            const previousRowCellSource = tableRows[rowSourceIndex - 1]?.tableCells[column];
            this._drawBorder(
                ctx,
                this._resolveTableCellBorder(topBorder, previousRowCellSource?.borderBottom),
                BORDER_TYPE.TOP,
                position
            );
        }

        this._drawBorder(
            ctx,
            this._resolveTableCellBorder(startCell.borderRight, nextCellSource?.borderLeft),
            BORDER_TYPE.RIGHT,
            position
        );

        if (rowSourceIndex === startRowIndex + rowSpan - 1) {
            const nextRowCellSource = tableRows[rowSourceIndex + 1]?.tableCells[column];
            this._drawBorder(
                ctx,
                this._resolveTableCellBorder(startCell.borderBottom, nextRowCellSource?.borderTop),
                BORDER_TYPE.BOTTOM,
                position
            );
        }

        // Interior vertical edges are owned by the preceding cell's right border.
        if (column <= 0) {
            this._drawBorder(ctx, this._resolveTableCellBorder(startCell.borderLeft), BORDER_TYPE.LEFT, position);
        }
    }

    private _resolveTableCellBorder(primary?: ITableCellBorder, secondary?: ITableCellBorder): Nullable<ITableCellBorder> {
        if (getCellBorderWidth(primary) > 0) {
            return primary!;
        }

        if (getCellBorderWidth(secondary) > 0) {
            return secondary!;
        }

        if (primary || secondary) {
            return null;
        }

        return DEFAULT_BORDER_COLOR;
    }

    private _drawBorder(
        ctx: UniverRenderingContext,
        border: Nullable<ITableCellBorder>,
        type: BORDER_TYPE,
        position: { startX: number; startY: number; endX: number; endY: number }
    ) {
        if (!border) {
            return;
        }

        const lineWidth = getCellBorderWidth(border);
        if (lineWidth <= 0) {
            return;
        }

        ctx.save();
        ctx.setLineWidthByPrecision(lineWidth);
        setDocsBorderDash(ctx, border.dashStyle);
        ctx.strokeStyle = border.color?.rgb ?? DEFAULT_BORDER_COLOR.color.rgb!;
        if (this._getDocumentFlavor() === DocumentFlavor.TRADITIONAL) {
            const { a, b, c, d, e, f } = ctx.getTransform();
            if (b === 0 && c === 0 && a > 0 && d > 0) {
                const horizontal = type === BORDER_TYPE.TOP || type === BORDER_TYPE.BOTTOM;
                const scale = horizontal ? d : a;
                const pixels = Math.max(1, Math.round(lineWidth * scale));
                const offset = (pixels % 2) / 2;
                // Snap ink edges in device space, including fractional viewport
                // translation. Keep the document's border width and cell bounds intact.
                const snapX = (x: number) => {
                    const inkOffset = horizontal ? offset : lineWidth * a / 2;
                    const centerOffset = horizontal ? offset : pixels / 2;
                    return (Math.round(x * a + e - inkOffset) + centerOffset - e) / a;
                };
                const snapY = (y: number) => {
                    const inkOffset = horizontal ? lineWidth * d / 2 : offset;
                    const centerOffset = horizontal ? pixels / 2 : offset;
                    return (Math.round(y * d + f - inkOffset) + centerOffset - f) / d;
                };
                const startX = snapX(type === BORDER_TYPE.RIGHT ? position.endX : position.startX);
                const startY = snapY(type === BORDER_TYPE.BOTTOM ? position.endY : position.startY);
                const endX = horizontal ? snapX(position.endX) : startX;
                const endY = horizontal ? startY : snapY(position.endY);
                ctx.lineWidth = pixels / scale;
                ctx.beginPath();
                ctx.moveTo(startX, startY);
                ctx.lineTo(endX, endY);
                ctx.stroke();
                ctx.closePathByEnv();
                ctx.restore();
                return;
            }
        }
        drawLineByBorderType(ctx, type, 0, position);
        ctx.restore();
    }

    private _drawHeaderFooter(
        page: IDocumentSkeletonPage,
        ctx: UniverRenderingContext,
        extensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        backgroundExtension: Nullable<ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>>,
        preTextBackgroundExtensions: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        glyphExtensionsExcludeBackground: ComponentExtension<IDocumentSkeletonGlyph | IDocumentSkeletonLine, DOCS_EXTENSION_TYPE, IBoundRectNoAngle[]>[],
        alignOffsetNoAngle: Vector2,
        centerAngle: number,
        vertexAngle: number,
        renderConfig: IDocumentLayoutRenderConfig,
        parentScale: IScale,
        parentPage: IDocumentSkeletonPage,
        isHeader = true,
        pageCount = 1,
        customRangesOverride?: ICustomRange[],
        opacity = 1
    ) {
        if (this._drawLiquid == null) {
            return;
        }
        const { sections, skeTables } = page;
        const { y: originY } = this._drawLiquid;
        const skeleton = this.getSkeleton();
        const viewModel = typeof skeleton?.getViewModel === 'function'
            ? skeleton
                .getViewModel()
                .getSelfOrHeaderFooterViewModel(page.segmentId)
            : undefined;
        const customRanges = page.fieldsResolved ? [] : customRangesOverride ?? viewModel?.getBody()?.customRanges ?? [];
        const fieldContext = { customRanges, pageNumber: parentPage.pageNumber, pageCount, pageNumberFormat: parentPage.pageNumberFormat, viewModel };

        ctx.save();
        ctx.globalAlpha *= opacity;

        if (skeTables.size > 0) {
            const tablePage = {
                ...page,
                marginLeft: parentPage.marginLeft,
                marginRight: parentPage.marginRight,
                marginTop: isHeader ? page.marginTop : page.marginTop + alignOffsetNoAngle.y,
            };

            this._drawTable(
                ctx,
                tablePage,
                skeTables,
                extensions,
                backgroundExtension,
                preTextBackgroundExtensions,
                glyphExtensionsExcludeBackground,
                alignOffsetNoAngle,
                centerAngle,
                vertexAngle,
                renderConfig,
                parentScale,
                fieldContext
            );
        }

        for (const section of sections) {
            const { columns } = section;

            this._drawLiquid.translateSave();
            this._drawLiquid.translateSection(section);

            for (const column of columns) {
                const { lines } = column;

                this._drawLiquid.translateSave();
                this._drawLiquid.translateColumn(column);

                const linesCount = lines.length;

                const alignOffset = alignOffsetNoAngle;
                // Story alignment already includes its page offset; decoration helpers add marginTop themselves.
                const decorationTop = alignOffset.y - page.marginTop;

                for (let i = 0; i < linesCount; i++) {
                    const line = lines[i];
                    const { divides, type, lineHeight = 0 } = line;

                    if (type === LineType.BLOCK) {
                        for (const extension of extensions) {
                            if (extension.type === DOCS_EXTENSION_TYPE.LINE) {
                                extension.extensionOffset = {
                                    alignOffset,
                                    renderConfig,
                                };
                                extension.draw(ctx, parentScale, line);
                            }
                        }
                    } else {
                        this._drawLiquid.translateSave();
                        this._drawLiquid.translateLine(line, true, true);
                        const { y } = this._drawLiquid;

                        if (!isHeader && page.type !== DocumentSkeletonPageType.NOTE) {
                            if ((y - originY + alignOffset.y + lineHeight) < (parentPage.pageHeight - 100) / 2 + 100) {
                                this._drawLiquid.translateRestore();
                                continue;
                            }
                        }
                        this._drawLineBackground(ctx, page, line, column.width, parentPage.marginLeft, decorationTop);

                        const divideLength = divides.length;

                        for (let i = 0; i < divideLength; i++) {
                            const divide = divides[i];
                            const glyphGroup = resolveHeaderFooterFieldGlyphGroup(divide, fieldContext);

                            this._drawLiquid.translateSave();
                            this._drawLiquid.translateDivide(divide);

                            this._drawGlyphGroupBackgrounds(
                                ctx,
                                parentScale,
                                glyphGroup,
                                lineHeight,
                                alignOffset,
                                centerAngle,
                                vertexAngle,
                                backgroundExtension,
                                preTextBackgroundExtensions
                            );

                            // Draw text\border\lines etc.
                            this._drawGlyphGroup(
                                ctx,
                                parentScale,
                                glyphGroup,
                                line,
                                alignOffset,
                                centerAngle,
                                vertexAngle,
                                renderConfig,
                                glyphExtensionsExcludeBackground
                            );

                            this._drawLiquid.translateRestore();
                        }

                        this._drawParagraphBorders(ctx, page, line, column.width, parentPage.marginLeft, decorationTop);

                        this._drawLiquid.translateRestore();
                    }
                }

                this._drawLiquid.translateRestore();
            }

            this._drawLiquid.translateRestore();
        }
        ctx.restore();
    }

    private _horizontalHandler(
        pageWidth: number,
        pagePaddingLeft: number,
        pagePaddingRight: number,
        horizontalAlign: HorizontalAlign,
        vertexAngleDeg: number = 0,
        centerAngleDeg: number = 0,
        cellValueType: Nullable<CellValueType>
    ) {
        /**
         * In Excel, if horizontal alignment is not specified,
         * rotated text aligns to the right when rotated downwards and aligns to the left when rotated upwards.
         */
        let resolvedHorizontalAlign = horizontalAlign;

        if (resolvedHorizontalAlign === HorizontalAlign.UNSPECIFIED) {
            if (centerAngleDeg === VERTICAL_ROTATE_ANGLE && vertexAngleDeg === VERTICAL_ROTATE_ANGLE) {
                resolvedHorizontalAlign = HorizontalAlign.CENTER;
            } else if ((vertexAngleDeg > 0 && vertexAngleDeg !== VERTICAL_ROTATE_ANGLE) || vertexAngleDeg === -VERTICAL_ROTATE_ANGLE) {
                /**
                 * https://github.com/dream-num/univer-pro/issues/334
                 */
                resolvedHorizontalAlign = HorizontalAlign.RIGHT;
            } else {
                /**
                 * sheet cell type, In a spreadsheet cell, without any alignment settings applied,
                 * text should be left-aligned,
                 * numbers should be right-aligned,
                 * and Boolean values should be center-aligned.
                 */
                if (cellValueType === CellValueType.NUMBER) {
                    resolvedHorizontalAlign = HorizontalAlign.RIGHT;
                } else if (cellValueType === CellValueType.BOOLEAN) {
                    resolvedHorizontalAlign = HorizontalAlign.CENTER;
                } else {
                    resolvedHorizontalAlign = HorizontalAlign.LEFT;
                }
            }
        }

        let offsetLeft = 0;
        if (resolvedHorizontalAlign === HorizontalAlign.CENTER) {
            offsetLeft = (this.width - pageWidth) / 2;
        } else if (resolvedHorizontalAlign === HorizontalAlign.RIGHT) {
            offsetLeft = this.width - pageWidth - pagePaddingRight;
        } else {
            offsetLeft = pagePaddingLeft;
        }

        return offsetLeft;
    }

    private _verticalHandler(
        pageHeight: number,
        pagePaddingTop: number,
        pagePaddingBottom: number,
        verticalAlign: VerticalAlign
    ) {
        let offsetTop = 0;
        if (verticalAlign === VerticalAlign.MIDDLE) {
            offsetTop = (this.height - pageHeight) / 2;
        } else if (verticalAlign === VerticalAlign.TOP) {
            offsetTop = pagePaddingTop;
        } else { // VerticalAlign.UNSPECIFIED follow the same rule as HorizontalAlign.BOTTOM.
            offsetTop = this.height - pageHeight - pagePaddingBottom;
        }

        return offsetTop;
    }

    private _startRotation(ctx: UniverRenderingContext, textAngle: number) {
        ctx.rotate(textAngle || 0);
    }

    private _resetRotation(ctx: UniverRenderingContext, textAngle: number) {
        ctx.rotate(-textAngle || 0);
    }

    private _initialDefaultExtension() {
        DocumentsSpanAndLineExtensionRegistry.getData().forEach((extension) => {
            this.register(extension);
        });
    }
}

function setDocsBorderDash(ctx: UniverRenderingContext, dashStyle?: DashStyleType) {
    if (dashStyle === DashStyleType.DOT) {
        ctx.setLineDash([2]);
        return;
    }

    if (dashStyle === DashStyleType.DASH) {
        ctx.setLineDash([6]);
        return;
    }

    ctx.setLineDash([0]);
}

function isColumnGroupNestedPage(page: IDocumentSkeletonPage): boolean {
    const parent = page.parent as IDocumentSkeletonColumnGroupColumn | undefined;

    return parent?.columnId != null && parent.parent?.columnGroupId != null;
}

function shouldClipNestedPageContent(page: IDocumentSkeletonPage): boolean {
    const parent = page.parent as IDocumentSkeletonColumnGroupColumn | undefined;
    return !isColumnGroupNestedPage(page)
        || parent?.parent?.columnGroupSource.clipContent !== BooleanNumber.FALSE;
}

function fillRectByPrecisionBounds(
    ctx: UniverRenderingContext,
    x: number,
    y: number,
    width: number,
    height: number
) {
    const { scaleX, scaleY } = ctx.getScale();
    const startX = fixLineWidthByScale(x, scaleX);
    const startY = fixLineWidthByScale(y, scaleY);
    const endX = fixLineWidthByScale(x + width, scaleX);
    const endY = fixLineWidthByScale(y + height, scaleY);

    ctx.fillRect(startX, startY, endX - startX, endY - startY);
}

function rectByPrecisionBounds(
    ctx: UniverRenderingContext,
    x: number,
    y: number,
    width: number,
    height: number
) {
    const { scaleX, scaleY } = ctx.getScale();
    const startX = fixLineWidthByScale(x, scaleX);
    const startY = fixLineWidthByScale(y, scaleY);
    const endX = fixLineWidthByScale(x + width, scaleX);
    const endY = fixLineWidthByScale(y + height, scaleY);

    ctx.rect(startX, startY, endX - startX, endY - startY);
}

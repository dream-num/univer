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

import type { BooleanNumber, IDocDrawingBase, IObjectPositionV, WrapTextType } from '@univerjs/core';
import {
    DocumentFlavor,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
} from '@univerjs/core';
import type {
    IDocumentSkeletonColumn,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonDrawingAnchor,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
} from '../../../../../basics/i-document-skeleton-cached';
import type { IColumnParagraphFragmentAnchor, IParagraphConfig } from '../../../../../basics/interfaces';
import type { IDocsCustomBlockRenderViewport } from '../../../custom-block-render-viewport';
import type { IFloatObject, ILayoutContext, IStoryPageGeometry } from '../../tools';
import { DocumentSkeletonPageType } from '../../../../../basics/i-document-skeleton-cached';
import {
    compareFloatColumnTracks,
    FloatObjectType,
    getFloatColumnTrack,
    getPositionHorizon,
    getPositionVertical,
} from '../../tools';

export interface IAnchorContext {
    page: IDocumentSkeletonPage;
    column: IDocumentSkeletonColumn;
    story?: IStoryPageGeometry;
    documentFlavor?: DocumentFlavor;
    isPageBreak: boolean;
    paragraphLeft: number;
    paragraphContentTop?: number;
    fragmentContentTop?: number;
    lineContentTop: number;
    lineHeight: number;
}

export interface IDrawingPlacementOptions {
    isParagraphFirstShapedText: boolean;
    normalizeTraditionalColumnAnchor: boolean;
}

export interface IDrawingPlacement {
    drawingId: string;
    aLeft: number;
    aTop: number;
    width: number;
    height: number;
    angle: number;
    wrapPolygonTopOffset?: number;
    customBlockRenderViewport?: IDocumentSkeletonDrawing['customBlockRenderViewport'];
    columnLeft: number;
    blockAnchorLeft: number;
    normalizeTraditionalColumnAnchor: boolean;
    pageAnchorLeft: number;
    isPageBreak: boolean;
    lineTop: number;
    lineHeight: number;
    blockAnchorTop: number;
    layoutType: PositionedObjectLayoutType;
    wrapText?: WrapTextType;
    behindDoc?: BooleanNumber;
    distT?: number;
    distB?: number;
    distL?: number;
    distR?: number;
    positionV: IObjectPositionV;
    effectExtent?: IDocDrawingBase['effectExtent'];
    start?: number[];
    lineTo?: number[][];
}

export interface ITrialFloatOverlay {
    get(drawingId: string): IDrawingPlacement | undefined;
    forEach(visit: (value: IDrawingPlacement) => void): void;
}

export interface ICreateAnchorContextInput {
    ctx: ILayoutContext;
    column: IDocumentSkeletonColumn;
    lineTop: number;
    lineHeight: number;
    paragraphLeft: number;
    blockAnchorTop?: number;
    fragmentAnchorTop?: number;
}

type DrawingEditableSnapshot = Pick<
    IDocumentSkeletonDrawing,
    | 'aLeft'
    | 'aTop'
    | 'width'
    | 'height'
    | 'angle'
    | 'customBlockRenderViewport'
    | 'initialState'
    | 'columnLeft'
    | 'blockAnchorLeft'
    | 'normalizeTraditionalColumnAnchor'
    | 'pageAnchorLeft'
    | 'lineTop'
    | 'lineHeight'
    | 'isPageBreak'
    | 'blockAnchorTop'
>;

interface ICommittedDrawingUndoEntry {
    readonly drawingId: string;
    readonly wasOnPage: boolean;
    readonly previousPageDrawing?: IDocumentSkeletonDrawing;
    readonly writtenDrawing: IDocumentSkeletonDrawing;
    readonly snapshot: DrawingEditableSnapshot;
}

interface ICommittedBlockAnchorUndoEntry {
    readonly map: Map<number, IDocumentSkeletonDrawingAnchor>;
    readonly paragraphIndex: number;
    readonly created: boolean;
    readonly previousLeft?: number;
    readonly previousTop?: number;
}

export interface ICommittedLineUndoRecord {
    line?: IDocumentSkeletonLine;
    readonly column: IDocumentSkeletonColumn;
    readonly page: IDocumentSkeletonPage;
    readonly paragraphIndex: number;
    readonly drawingWrites: Map<string, ICommittedDrawingUndoEntry>;
    blockAnchor?: ICommittedBlockAnchorUndoEntry;
    previousTopBottomFlowBottom?: {
        readonly config: IParagraphConfig;
        readonly value: number | undefined;
    };
}

// Keep at most 2 active tail-line undo slots per layout context (current open line
// plus a just-completed whitespace line awaiting deferred measurement).
const MAX_ACTIVE_LINE_UNDO_SLOTS = 2;
const committedLineUndoWindows = new WeakMap<ILayoutContext, ICommittedLineUndoRecord[]>();

export function usesVerticalPagePaperCoordinate(positionV: {
    relativeFrom?: ObjectRelativeFromV;
    align?: unknown;
    posOffset?: unknown;
}): boolean {
    // getPositionVertical prioritizes align over posOffset, and returns paper-edge y for PAGE align/percent/omitted.
    return positionV.relativeFrom === ObjectRelativeFromV.PAGE &&
        (positionV.align != null || positionV.posOffset == null);
}

// Check whether there is a page-spreading scenario: if no line with paragraphStart === true can be found upwards
// in the page's first section, the paragraph is continuing across a page break.
export function isColumnCrossPageParagraph(column: IDocumentSkeletonColumn): boolean {
    const section = column.parent;
    if (!section) {
        return false;
    }

    const pageSections = section.parent?.sections;
    if (pageSections && pageSections[0] !== section) {
        return false;
    }

    const columns = section?.columns;
    if (!columns) {
        return false;
    }

    for (let c = columns.length - 1; c >= 0; c--) {
        const curColumn = columns[c];
        const lines = curColumn.lines;
        if (lines.length <= 0) {
            continue;
        }
        for (let i = lines.length - 1; i >= 0; i--) {
            if (lines[i].paragraphStart) {
                return false;
            }
        }
    }

    return true;
}

export function getValidColumnFragmentAnchorTop(
    paragraphConfig: Pick<IParagraphConfig, 'traditionalParagraphColumnAnchorTops'>,
    column: IDocumentSkeletonColumn,
    ctx: ILayoutContext
): number | undefined {
    const entry = paragraphConfig.traditionalParagraphColumnAnchorTops?.get(column);
    if (entry == null) {
        return undefined;
    }
    if (entry.layoutContext !== ctx || !column.lines.includes(entry.creatorLine)) {
        paragraphConfig.traditionalParagraphColumnAnchorTops?.delete(column);
        return undefined;
    }
    return entry.top;
}

export function setColumnFragmentAnchorTop(
    paragraphConfig: IParagraphConfig,
    column: IDocumentSkeletonColumn,
    top: number,
    creatorLine: IDocumentSkeletonLine,
    ctx: ILayoutContext
): boolean {
    const existing = paragraphConfig.traditionalParagraphColumnAnchorTops?.get(column);
    if (existing != null && existing.layoutContext === ctx && column.lines.includes(existing.creatorLine)) {
        return false;
    }
    const anchor: IColumnParagraphFragmentAnchor = {
        top,
        creatorLine,
        layoutContext: ctx,
    };
    let map = paragraphConfig.traditionalParagraphColumnAnchorTops;
    if (!map) {
        map = new WeakMap();
        paragraphConfig.traditionalParagraphColumnAnchorTops = map;
    }
    map.set(column, anchor);
    return true;
}

export function createAnchorContext(input: ICreateAnchorContextInput): IAnchorContext | undefined {
    const { ctx, column, lineTop, lineHeight, paragraphLeft, blockAnchorTop, fragmentAnchorTop } = input;
    const section = column.parent;
    const page = section?.parent;
    if (page == null) {
        return undefined;
    }

    const sectionTop = section?.top ?? 0;
    const documentFlavor = ctx.dataModel?.documentStyle?.documentFlavor;

    return {
        page,
        column,
        story: page.type === DocumentSkeletonPageType.HEADER || page.type === DocumentSkeletonPageType.FOOTER
            ? ctx.storyPageGeometry
            : undefined,
        documentFlavor,
        isPageBreak: isColumnCrossPageParagraph(column),
        paragraphLeft,
        paragraphContentTop: blockAnchorTop == null ? undefined : sectionTop + blockAnchorTop,
        fragmentContentTop: fragmentAnchorTop == null ? undefined : sectionTop + fragmentAnchorTop,
        lineContentTop: sectionTop + lineTop,
        lineHeight,
    };
}

export function shouldSkipAnchorPlacement(context: IAnchorContext, isParagraphFirstShapedText: boolean): boolean {
    // TODO: @jocs In paragraph cross-page scenario (one paragraph across two pages), default to placing drawing on the previous page, and do not process drawing on the next page?
    return context.isPageBreak && !isParagraphFirstShapedText;
}

function _computePlacementHorizontalLeft(
    context: IAnchorContext,
    options: IDrawingPlacementOptions,
    drawingOrigin: IDocDrawingBase,
    drawingWidth: number
): { aLeft: number; pageAnchorLeft: number } {
    const { positionH, positionV } = drawingOrigin.docTransform;
    const { page, column, story, isPageBreak, paragraphLeft } = context;

    let aLeft = getPositionHorizon(positionH, column, page, drawingWidth, isPageBreak, story) ?? 0;
    const deductPageMarginLeft = positionH.relativeFrom === ObjectRelativeFromH.PAGE ||
        positionH.relativeFrom === ObjectRelativeFromH.MARGIN;
    const horizontalMarginLeft = story ? story.marginLeft : page.marginLeft;
    if (deductPageMarginLeft) {
        // Floating drawings and text wrapping share the content origin, not the physical page edge.
        aLeft -= horizontalMarginLeft;
    }
    if (
        positionH.relativeFrom === ObjectRelativeFromH.COLUMN
        && paragraphLeft > 0
        && positionV.relativeFrom !== ObjectRelativeFromV.LINE
    ) {
        const renderedColumnOrigin = isPageBreak ? 0 : (column.left || page.marginLeft);
        aLeft += paragraphLeft - renderedColumnOrigin;
        if (
            options.normalizeTraditionalColumnAnchor &&
            context.documentFlavor === DocumentFlavor.TRADITIONAL &&
            positionV.relativeFrom === ObjectRelativeFromV.PARAGRAPH
        ) {
            aLeft -= page.marginLeft;
        }
    }

    return { aLeft, pageAnchorLeft: deductPageMarginLeft ? horizontalMarginLeft : 0 };
}

function _computePlacementVerticalTop(
    context: IAnchorContext,
    drawingOrigin: IDocDrawingBase,
    drawingHeight: number
): { aTop: number; effectiveParagraphContentTop: number | undefined } {
    const { positionV } = drawingOrigin.docTransform;
    const { page, isPageBreak, paragraphContentTop, fragmentContentTop, lineContentTop, lineHeight } = context;

    const usesFragmentOrigin = positionV.relativeFrom === ObjectRelativeFromV.PARAGRAPH &&
        drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM &&
        fragmentContentTop !== undefined;
    const effectiveParagraphContentTop = usesFragmentOrigin ? fragmentContentTop : paragraphContentTop;

    let aTop = getPositionVertical(
        positionV,
        page,
        lineContentTop,
        lineHeight,
        drawingHeight,
        effectiveParagraphContentTop,
        isPageBreak,
        context.story
    ) ?? 0;
    if (
        usesVerticalPagePaperCoordinate(positionV) &&
        Number.isFinite(page.pageHeight) &&
        page.type !== DocumentSkeletonPageType.HEADER &&
        page.type !== DocumentSkeletonPageType.FOOTER
    ) {
        // getPositionVertical returns physical page-edge y for PAGE align/percent/omitted,
        // while numeric posOffset already translates to the container content origin.
        aTop -= page.marginTop;
    }

    return { aTop, effectiveParagraphContentTop };
}

export function evaluateDrawingPlacement(
    context: IAnchorContext,
    options: IDrawingPlacementOptions,
    drawingId: string,
    drawingOrigin: IDocDrawingBase,
    viewport?: IDocsCustomBlockRenderViewport | null,
    wrapPolygonTopOffset?: number
): IDrawingPlacement | undefined {
    if (shouldSkipAnchorPlacement(context, options.isParagraphFirstShapedText)) {
        return undefined;
    }

    const { docTransform } = drawingOrigin;
    const { positionV, size, angle } = docTransform;
    const drawingWidth = viewport?.width ?? size.width ?? 0;
    const drawingHeight = viewport?.height ?? size.height ?? 0;

    const { column, isPageBreak, paragraphLeft, lineContentTop, lineHeight } = context;
    const { aLeft, pageAnchorLeft } = _computePlacementHorizontalLeft(context, options, drawingOrigin, drawingWidth);
    const { aTop, effectiveParagraphContentTop } = _computePlacementVerticalTop(context, drawingOrigin, drawingHeight);

    const customBlockRenderViewport = viewport
        ? {
            bleedLeft: viewport.bleedLeft,
            bleedWidth: viewport.bleedWidth,
            contentHeight: viewport.contentHeight,
            contentWidth: viewport.contentWidth,
            height: viewport.height,
            pageContentWidth: viewport.pageContentWidth,
            viewScale: viewport.viewScale,
            viewportHeight: viewport.viewportHeight,
        }
        : undefined;

    return {
        drawingId,
        aLeft,
        aTop,
        width: drawingWidth,
        height: drawingHeight,
        angle,
        ...(wrapPolygonTopOffset !== undefined ? { wrapPolygonTopOffset } : {}),
        customBlockRenderViewport,
        columnLeft: column.left,
        blockAnchorLeft: paragraphLeft,
        normalizeTraditionalColumnAnchor: options.normalizeTraditionalColumnAnchor &&
            context.documentFlavor === DocumentFlavor.TRADITIONAL,
        pageAnchorLeft,
        isPageBreak,
        lineTop: lineContentTop,
        lineHeight,
        blockAnchorTop: effectiveParagraphContentTop ?? lineContentTop,
        layoutType: drawingOrigin.layoutType,
        wrapText: drawingOrigin.wrapText,
        behindDoc: drawingOrigin.behindDoc,
        distT: drawingOrigin.distT,
        distB: drawingOrigin.distB,
        distL: drawingOrigin.distL,
        distR: drawingOrigin.distR,
        positionV,
        effectExtent: drawingOrigin.effectExtent,
        start: drawingOrigin.start,
        lineTo: drawingOrigin.lineTo,
    };
}

export function createTrialFloatOverlay(
    placements: ReadonlyMap<string, IDrawingPlacement>
): ITrialFloatOverlay | undefined {
    if (placements.size === 0) {
        return undefined;
    }
    return {
        get(drawingId: string) {
            return placements.get(drawingId);
        },
        forEach(visit) {
            placements.forEach((placement) => visit(placement));
        },
    };
}

export function applyDrawingPlacement(
    drawing: IDocumentSkeletonDrawing,
    placement: IDrawingPlacement
): void {
    drawing.aLeft = placement.aLeft;
    drawing.aTop = placement.aTop;
    drawing.width = placement.width;
    drawing.height = placement.height;
    drawing.angle = placement.angle;
    drawing.customBlockRenderViewport = placement.customBlockRenderViewport
        ? { ...placement.customBlockRenderViewport }
        : undefined;
    drawing.initialState = true;
    drawing.columnLeft = placement.columnLeft;
    drawing.blockAnchorLeft = placement.blockAnchorLeft;
    drawing.normalizeTraditionalColumnAnchor = placement.normalizeTraditionalColumnAnchor;
    drawing.pageAnchorLeft = placement.pageAnchorLeft;
    drawing.lineTop = placement.lineTop;
    drawing.lineHeight = placement.lineHeight;
    drawing.isPageBreak = placement.isPageBreak;
    drawing.blockAnchorTop = placement.blockAnchorTop;
}

export function createFloatObjectFromPlacement(placement: IDrawingPlacement): IFloatObject | undefined {
    const { layoutType, behindDoc, effectExtent, distT, distB, distL, distR, positionV } = placement;
    if (
        layoutType === PositionedObjectLayoutType.INLINE ||
        layoutType === PositionedObjectLayoutType.WRAP_NONE
    ) {
        return undefined;
    }

    const isWrapSquare = layoutType === PositionedObjectLayoutType.WRAP_SQUARE;
    const isWrapTopBottom = layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM;
    return {
        id: placement.drawingId,
        top: placement.aTop,
        left: placement.aLeft,
        width: placement.width,
        height: placement.height,
        angle: placement.angle,
        behindDoc,
        layoutType,
        effectExtent: isWrapSquare || isWrapTopBottom ? effectExtent : undefined,
        distT: isWrapSquare || isWrapTopBottom ? distT : undefined,
        distB: isWrapSquare || isWrapTopBottom ? distB : undefined,
        distL: isWrapSquare ? distL : undefined,
        distR: isWrapSquare ? distR : undefined,
        type: FloatObjectType.IMAGE,
        positionV,
    };
}

function _captureDrawingEditableSnapshot(drawing: IDocumentSkeletonDrawing): DrawingEditableSnapshot {
    return {
        aLeft: drawing.aLeft,
        aTop: drawing.aTop,
        width: drawing.width,
        height: drawing.height,
        angle: drawing.angle,
        customBlockRenderViewport: drawing.customBlockRenderViewport
            ? { ...drawing.customBlockRenderViewport }
            : undefined,
        initialState: drawing.initialState,
        columnLeft: drawing.columnLeft,
        blockAnchorLeft: drawing.blockAnchorLeft,
        normalizeTraditionalColumnAnchor: drawing.normalizeTraditionalColumnAnchor,
        pageAnchorLeft: drawing.pageAnchorLeft,
        lineTop: drawing.lineTop,
        lineHeight: drawing.lineHeight,
        isPageBreak: drawing.isPageBreak,
        blockAnchorTop: drawing.blockAnchorTop,
    };
}

export function createCommittedLineUndoRecord(
    page: IDocumentSkeletonPage,
    column: IDocumentSkeletonColumn,
    paragraphIndex: number
): ICommittedLineUndoRecord {
    return {
        column,
        page,
        paragraphIndex,
        drawingWrites: new Map(),
    };
}

export function attachCommittedLineUndo(
    ctx: ILayoutContext,
    record: ICommittedLineUndoRecord,
    line: IDocumentSkeletonLine
): ICommittedLineUndoRecord {
    record.line = line;
    let window = committedLineUndoWindows.get(ctx);
    if (window == null) {
        window = [];
        committedLineUndoWindows.set(ctx, window);
    }
    window.push(record);
    if (window.length > MAX_ACTIVE_LINE_UNDO_SLOTS) {
        window.shift();
    }
    return record;
}

export function getCommittedLineUndoRecord(
    ctx: ILayoutContext,
    line: IDocumentSkeletonLine
): ICommittedLineUndoRecord | undefined {
    const window = committedLineUndoWindows.get(ctx);
    if (window == null) {
        return undefined;
    }
    for (let i = window.length - 1; i >= 0; i--) {
        if (window[i].line === line) {
            return window[i];
        }
    }
    return undefined;
}

export function clearCommittedLineUndoWindow(ctx: ILayoutContext): void {
    committedLineUndoWindows.delete(ctx);
}

export function recordDrawingWriteForUndo(
    record: ICommittedLineUndoRecord | undefined,
    page: IDocumentSkeletonPage,
    drawing: IDocumentSkeletonDrawing
): void {
    if (record == null || record.drawingWrites.has(drawing.drawingId)) {
        return;
    }
    const existingOnPage = page.skeDrawings.get(drawing.drawingId);
    record.drawingWrites.set(drawing.drawingId, {
        drawingId: drawing.drawingId,
        wasOnPage: existingOnPage != null,
        previousPageDrawing: existingOnPage,
        writtenDrawing: drawing,
        snapshot: _captureDrawingEditableSnapshot(drawing),
    });
}

export function recordBlockAnchorWriteForUndo(
    record: ICommittedLineUndoRecord | undefined,
    pDrawingAnchor: Map<number, IDocumentSkeletonDrawingAnchor> | undefined,
    paragraphIndex: number
): void {
    if (record == null || pDrawingAnchor == null || record.blockAnchor != null) {
        return;
    }
    const existing = pDrawingAnchor.get(paragraphIndex);
    record.blockAnchor = {
        map: pDrawingAnchor,
        paragraphIndex,
        created: existing == null,
        previousLeft: existing?.left,
        previousTop: existing?.top,
    };
}

export function recordTopBottomFlowBottomWriteForUndo(
    record: ICommittedLineUndoRecord | undefined,
    paragraphConfig: IParagraphConfig
): void {
    if (record != null && record.previousTopBottomFlowBottom == null) {
        record.previousTopBottomFlowBottom = {
            config: paragraphConfig,
            value: paragraphConfig.topBottomCustomBlockFlowBottom,
        };
    }
}

function _restoreUndoneLineDrawings(
    ctx: ILayoutContext,
    page: IDocumentSkeletonPage | undefined,
    column: IDocumentSkeletonColumn,
    record: ICommittedLineUndoRecord
): void {
    const columnTrack = page != null ? getFloatColumnTrack(page, column) : undefined;
    const entries = [...record.drawingWrites.values()].reverse();
    for (const entry of entries) {
        const cached = ctx.floatObjectsCache.get(entry.drawingId);
        const cachedTrack = cached?.columnTrack ?? (cached ? getFloatColumnTrack(cached.page) : undefined);
        const retainedInColumnCache = page != null &&
            columnTrack != null &&
            cached?.page === page &&
            cachedTrack != null &&
            compareFloatColumnTracks(cachedTrack, columnTrack) === 0;
        if (retainedInColumnCache) {
            continue;
        }
        const currentOnPage = record.page.skeDrawings.get(entry.drawingId);
        if (currentOnPage != null && currentOnPage !== entry.writtenDrawing && currentOnPage !== entry.previousPageDrawing) {
            continue;
        }
        Object.assign(entry.writtenDrawing, entry.snapshot);
        if (entry.wasOnPage && entry.previousPageDrawing != null) {
            record.page.skeDrawings.set(entry.drawingId, entry.previousPageDrawing);
        } else {
            record.page.skeDrawings.delete(entry.drawingId);
        }
    }
}

function _restoreUndoneBlockAnchor(
    blockAnchor: NonNullable<ICommittedLineUndoRecord['blockAnchor']>,
    line: IDocumentSkeletonLine
): void {
    const { map, paragraphIndex, created, previousLeft, previousTop } = blockAnchor;
    const anchor = map.get(paragraphIndex);
    if (anchor == null) {
        return;
    }
    const linePos = anchor.elements.lastIndexOf(line);
    if (linePos >= 0) {
        anchor.elements.splice(linePos, 1);
    }
    if (created || anchor.elements.length === 0) {
        map.delete(paragraphIndex);
    } else {
        anchor.left = previousLeft;
        if (previousTop !== undefined) {
            anchor.top = previousTop;
        }
    }
}

export function undoCommittedLine(
    ctx: ILayoutContext,
    column: IDocumentSkeletonColumn,
    line: IDocumentSkeletonLine,
    paragraphConfig: IParagraphConfig
): void {
    const page = column.parent?.parent;
    const window = committedLineUndoWindows.get(ctx);
    let record: ICommittedLineUndoRecord | undefined;
    if (window != null) {
        const index = window.findIndex((item) => item.line === line);
        if (index >= 0) {
            record = window.splice(index, 1)[0];
        }
    }

    if (record != null) {
        _restoreUndoneLineDrawings(ctx, page, column, record);
        if (record.blockAnchor != null) {
            _restoreUndoneBlockAnchor(record.blockAnchor, line);
        }
        if (record.previousTopBottomFlowBottom != null) {
            record.previousTopBottomFlowBottom.config.topBottomCustomBlockFlowBottom =
                record.previousTopBottomFlowBottom.value;
        }
    }

    // Invalidate the column fragment anchor only when the popped line created it.
    const fragmentAnchor = paragraphConfig.traditionalParagraphColumnAnchorTops?.get(column);
    if (fragmentAnchor != null && fragmentAnchor.creatorLine === line) {
        paragraphConfig.traditionalParagraphColumnAnchorTops?.delete(column);
    }
}

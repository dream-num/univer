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

import type { IDocDrawingBase, IObjectPositionV } from '@univerjs/core';
import {
    DocumentFlavor,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
} from '@univerjs/core';
import type {
    IDocumentSkeletonColumn,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
} from '../../../../../basics/i-document-skeleton-cached';
import type { IColumnParagraphFragmentAnchor, IParagraphConfig } from '../../../../../basics/interfaces';
import type { IDocsCustomBlockRenderViewport } from '../../../custom-block-render-viewport';
import type { IWrapDrawingOverlayEntry } from '../../model/line';
import type { IFloatObject, ILayoutContext, IStoryPageGeometry } from '../../tools';
import { DocumentSkeletonPageType } from '../../../../../basics/i-document-skeleton-cached';
import {
    FloatObjectType,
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

export interface IDrawingPlacement extends IWrapDrawingOverlayEntry {
    readonly angle: number;
    customBlockRenderViewport?: IDocumentSkeletonDrawing['customBlockRenderViewport'];
    columnLeft: number;
    blockAnchorLeft: number;
    normalizeTraditionalColumnAnchor: boolean;
    pageAnchorLeft: number;
    isPageBreak: boolean;
    lineTop: number;
    lineHeight: number;
    blockAnchorTop: number;
    positionV: IObjectPositionV;
    effectExtent?: IDocDrawingBase['effectExtent'];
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

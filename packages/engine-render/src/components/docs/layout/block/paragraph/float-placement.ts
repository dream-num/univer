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

import type { BooleanNumber, IDocDrawingBase, IObjectPositionV } from '@univerjs/core';
import {
    DocumentFlavor,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
} from '@univerjs/core';
import type {
    IDocumentSkeletonColumn,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonPage,
} from '../../../../../basics/i-document-skeleton-cached';
import type { IDocsCustomBlockRenderViewport } from '../../../custom-block-render-viewport';
import type { IFloatObject, ILayoutContext, IStoryPageVerticalGeometry } from '../../tools';
import { DocumentSkeletonPageType } from '../../../../../basics/i-document-skeleton-cached';
import { FloatObjectType, getPositionHorizon, getPositionVertical } from '../../tools';

export interface IAnchorContext {
    page: IDocumentSkeletonPage;
    column: IDocumentSkeletonColumn;
    story?: IStoryPageVerticalGeometry;
    documentFlavor?: DocumentFlavor;
    isPageBreak: boolean;
    paragraphLeft: number;
    paragraphContentTop?: number;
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
    behindDoc?: BooleanNumber;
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

export function createAnchorContext(input: ICreateAnchorContextInput): IAnchorContext | undefined {
    const { ctx, column, lineTop, lineHeight, paragraphLeft, blockAnchorTop } = input;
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
            ? ctx.storyPageVerticalGeometry
            : undefined,
        documentFlavor,
        isPageBreak: isColumnCrossPageParagraph(column),
        paragraphLeft,
        paragraphContentTop: blockAnchorTop == null ? undefined : sectionTop + blockAnchorTop,
        lineContentTop: sectionTop + lineTop,
        lineHeight,
    };
}

export function shouldSkipAnchorPlacement(context: IAnchorContext, isParagraphFirstShapedText: boolean): boolean {
    // TODO: @jocs In paragraph cross-page scenario (one paragraph across two pages), default to placing drawing on the previous page, and do not process drawing on the next page?
    return context.isPageBreak && !isParagraphFirstShapedText;
}

export function evaluateDrawingPlacement(
    context: IAnchorContext,
    options: IDrawingPlacementOptions,
    drawingId: string,
    drawingOrigin: IDocDrawingBase,
    viewport?: IDocsCustomBlockRenderViewport | null
): IDrawingPlacement | undefined {
    if (shouldSkipAnchorPlacement(context, options.isParagraphFirstShapedText)) {
        return undefined;
    }

    const { docTransform } = drawingOrigin;
    const { positionH, positionV, size, angle } = docTransform;
    const drawingWidth = viewport?.width ?? size.width ?? 0;
    const drawingHeight = viewport?.height ?? size.height ?? 0;

    const { page, column, isPageBreak, paragraphLeft, paragraphContentTop, lineContentTop, lineHeight } = context;

    let aLeft = getPositionHorizon(positionH, column, page, drawingWidth, isPageBreak) ?? 0;
    const deductPageMarginLeft = positionH.relativeFrom === ObjectRelativeFromH.PAGE ||
        positionH.relativeFrom === ObjectRelativeFromH.MARGIN;
    if (deductPageMarginLeft) {
        // Floating drawings and text wrapping share the content origin, not the physical page edge.
        aLeft -= page.marginLeft;
    }
    if (positionH.relativeFrom === ObjectRelativeFromH.COLUMN && paragraphLeft > 0) {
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

    let aTop = getPositionVertical(
        positionV,
        page,
        lineContentTop,
        lineHeight,
        drawingHeight,
        paragraphContentTop,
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
        customBlockRenderViewport,
        columnLeft: column.left,
        blockAnchorLeft: paragraphLeft,
        normalizeTraditionalColumnAnchor: options.normalizeTraditionalColumnAnchor &&
            context.documentFlavor === DocumentFlavor.TRADITIONAL,
        pageAnchorLeft: deductPageMarginLeft ? page.marginLeft : 0,
        isPageBreak,
        lineTop: lineContentTop,
        lineHeight,
        blockAnchorTop: paragraphContentTop ?? lineContentTop,
        layoutType: drawingOrigin.layoutType,
        behindDoc: drawingOrigin.behindDoc,
        positionV,
        effectExtent: drawingOrigin.effectExtent,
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
    const { layoutType, behindDoc, effectExtent, positionV } = placement;
    if (
        layoutType === PositionedObjectLayoutType.INLINE ||
        layoutType === PositionedObjectLayoutType.WRAP_NONE
    ) {
        return undefined;
    }

    return {
        id: placement.drawingId,
        top: placement.aTop,
        left: placement.aLeft,
        width: placement.width,
        height: placement.height,
        angle: placement.angle,
        behindDoc,
        layoutType,
        effectExtent: layoutType === PositionedObjectLayoutType.WRAP_SQUARE ||
            layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM
            ? effectExtent
            : undefined,
        type: FloatObjectType.IMAGE,
        positionV,
    };
}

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
    IDocumentSkeletonPage,
} from '../../../../../basics/i-document-skeleton-cached';
import type { IDocsCustomBlockRenderViewport } from '../../../custom-block-render-viewport';
import type { IDocumentCompatibilityPolicy } from '../../../document-compatibility';
import type { IFloatObject, ILayoutContext, IStoryPageVerticalGeometry } from '../../tools';
import { DocumentSkeletonPageType } from '../../../../../basics/i-document-skeleton-cached';
import { getDocumentCompatibilityPolicy } from '../../../document-compatibility';
import { FloatObjectType, getPositionHorizon, getPositionVertical } from '../../tools';

export interface IMeasuredLineReference {
    readonly kind: 'measured';
    readonly contentTop: number;
    readonly height: number;
}

export type LineReference = IMeasuredLineReference;

export interface IAnchorContext {
    readonly unitId: string;
    readonly segmentId: string;
    readonly paragraphIndex: number;
    readonly pageGeometry: Readonly<Pick<
        IDocumentSkeletonPage,
        'type' | 'pageWidth' | 'pageHeight' | 'marginLeft' | 'marginRight' | 'marginTop' | 'marginBottom'
    >>;
    readonly columnGeometry: Readonly<Pick<IDocumentSkeletonColumn, 'left' | 'width'>>;
    readonly story?: Readonly<IStoryPageVerticalGeometry>;
    readonly mode: IDocumentCompatibilityPolicy['mode'];
    readonly documentFlavor?: DocumentFlavor;
    readonly isPageBreak: boolean;
    readonly paragraphLeft: number;
    readonly paragraphContentTop?: number;
    readonly line: LineReference;
}

export interface IAnchorUse {
    readonly owner: 'current' | 'previous';
    readonly phase: 'before-wrap' | 'after-wrap' | 'append' | 'previous-line';
    readonly isParagraphFirstShapedText: boolean;
    readonly normalizeTraditionalColumnAnchor: boolean;
}

export type DrawingGeometry = Readonly<Pick<
    IDocumentSkeletonDrawing,
    'aLeft' | 'aTop' | 'width' | 'height' | 'angle'
> & {
    customBlockRenderViewport?: Readonly<NonNullable<IDocumentSkeletonDrawing['customBlockRenderViewport']>>;
}>;

export type DrawingWrapSpec = Readonly<Pick<
    IDocDrawingBase,
    'layoutType' | 'behindDoc'
> & {
    positionV: Readonly<IObjectPositionV>;
    effectExtent?: Readonly<NonNullable<IDocDrawingBase['effectExtent']>>;
}>;

export interface IDrawingPlacement {
    readonly drawingId: string;
    readonly geometry: DrawingGeometry;
    readonly wrap: DrawingWrapSpec;
    readonly editorAnchorMeta: Readonly<Pick<
        IDocumentSkeletonDrawing,
        | 'columnLeft'
        | 'blockAnchorLeft'
        | 'normalizeTraditionalColumnAnchor'
        | 'pageAnchorLeft'
        | 'isPageBreak'
        | 'lineTop'
        | 'lineHeight'
        | 'blockAnchorTop'
    >>;
}

export type PlacementResult =
    | { readonly kind: 'skip' }
    | { readonly kind: 'placed'; readonly value: IDrawingPlacement };

export interface ICreateAnchorContextInput {
    readonly ctx: ILayoutContext;
    readonly column: IDocumentSkeletonColumn;
    readonly paragraphIndex: number;
    readonly lineTop: number;
    readonly lineHeight: number;
    readonly paragraphLeft: number;
    readonly blockAnchorTop?: number;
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
    const { ctx, column, paragraphIndex, lineTop, lineHeight, paragraphLeft, blockAnchorTop } = input;
    const section = column.parent;
    const page = section?.parent;
    if (page == null) {
        return undefined;
    }

    const sectionTop = section?.top ?? 0;
    const documentFlavor = ctx.dataModel?.documentStyle?.documentFlavor;
    const mode = ctx.docsConfig?.documentCompatibilityPolicy?.mode ??
        getDocumentCompatibilityPolicy(documentFlavor).mode;

    return {
        unitId: ctx.dataModel?.getUnitId?.() ?? '',
        segmentId: page.segmentId,
        paragraphIndex,
        pageGeometry: {
            type: page.type,
            pageWidth: page.pageWidth,
            pageHeight: page.pageHeight,
            marginLeft: page.marginLeft,
            marginRight: page.marginRight,
            marginTop: page.marginTop,
            marginBottom: page.marginBottom,
        },
        columnGeometry: {
            left: column.left,
            width: column.width,
        },
        story: page.type === DocumentSkeletonPageType.HEADER || page.type === DocumentSkeletonPageType.FOOTER
            ? ctx.storyPageVerticalGeometry
            : undefined,
        mode,
        documentFlavor,
        isPageBreak: isColumnCrossPageParagraph(column),
        paragraphLeft,
        paragraphContentTop: blockAnchorTop == null ? undefined : sectionTop + blockAnchorTop,
        line: {
            kind: 'measured',
            contentTop: sectionTop + lineTop,
            height: lineHeight,
        },
    };
}

export function shouldSkipAnchorPlacement(context: IAnchorContext, use: IAnchorUse): boolean {
    // TODO: @jocs In paragraph cross-page scenario (one paragraph across two pages), default to placing drawing on the previous page, and do not process drawing on the next page?
    return context.isPageBreak && !use.isParagraphFirstShapedText;
}

export function evaluateDrawingPlacement(
    context: IAnchorContext,
    use: IAnchorUse,
    drawingId: string,
    drawingOrigin: Readonly<IDocDrawingBase>,
    viewport?: Readonly<IDocsCustomBlockRenderViewport> | null
): PlacementResult {
    if (shouldSkipAnchorPlacement(context, use)) {
        return { kind: 'skip' };
    }

    const { docTransform } = drawingOrigin;
    const { positionH, positionV, size, angle } = docTransform;
    const fallbackWidth = size.width ?? 0;
    const fallbackHeight = size.height ?? 0;
    const drawingWidth = viewport?.width ?? fallbackWidth;
    const drawingHeight = viewport?.height ?? fallbackHeight;

    const { pageGeometry, columnGeometry, isPageBreak, paragraphLeft, paragraphContentTop, line } = context;

    let aLeft = getPositionHorizon(positionH, columnGeometry, pageGeometry, drawingWidth, isPageBreak) ?? 0;
    const deductPageMarginLeft = positionH.relativeFrom === ObjectRelativeFromH.PAGE ||
        positionH.relativeFrom === ObjectRelativeFromH.MARGIN;
    if (deductPageMarginLeft) {
        // Floating drawings and text wrapping share the content origin, not the physical page edge.
        aLeft -= pageGeometry.marginLeft;
    }
    if (positionH.relativeFrom === ObjectRelativeFromH.COLUMN && paragraphLeft > 0) {
        const renderedColumnOrigin = isPageBreak ? 0 : (columnGeometry.left || pageGeometry.marginLeft);
        aLeft += paragraphLeft - renderedColumnOrigin;
        if (
            use.normalizeTraditionalColumnAnchor &&
            context.documentFlavor === DocumentFlavor.TRADITIONAL &&
            positionV.relativeFrom === ObjectRelativeFromV.PARAGRAPH
        ) {
            aLeft -= pageGeometry.marginLeft;
        }
    }

    let aTop = getPositionVertical(
        positionV,
        pageGeometry,
        line.contentTop,
        line.height,
        drawingHeight,
        paragraphContentTop,
        isPageBreak,
        context.story
    ) ?? 0;
    if (
        usesVerticalPagePaperCoordinate(positionV) &&
        Number.isFinite(pageGeometry.pageHeight) &&
        pageGeometry.type !== DocumentSkeletonPageType.HEADER &&
        pageGeometry.type !== DocumentSkeletonPageType.FOOTER
    ) {
        // getPositionVertical returns physical page-edge y for PAGE align/percent/omitted,
        // while numeric posOffset already translates to the container content origin.
        aTop -= pageGeometry.marginTop;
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
        kind: 'placed',
        value: {
            drawingId,
            geometry: {
                aLeft,
                aTop,
                width: drawingWidth,
                height: drawingHeight,
                angle,
                customBlockRenderViewport,
            },
            wrap: {
                layoutType: drawingOrigin.layoutType,
                behindDoc: drawingOrigin.behindDoc,
                positionV,
                effectExtent: drawingOrigin.effectExtent,
            },
            editorAnchorMeta: {
                columnLeft: columnGeometry.left,
                blockAnchorLeft: paragraphLeft,
                normalizeTraditionalColumnAnchor: use.normalizeTraditionalColumnAnchor &&
                    context.documentFlavor === DocumentFlavor.TRADITIONAL,
                pageAnchorLeft: deductPageMarginLeft ? pageGeometry.marginLeft : 0,
                isPageBreak,
                lineTop: line.contentTop,
                lineHeight: line.height,
                blockAnchorTop: paragraphContentTop ?? line.contentTop,
            },
        },
    };
}

export function applyDrawingPlacement(
    drawing: IDocumentSkeletonDrawing,
    placement: IDrawingPlacement
): void {
    const { geometry, editorAnchorMeta } = placement;
    drawing.aLeft = geometry.aLeft;
    drawing.aTop = geometry.aTop;
    drawing.width = geometry.width;
    drawing.height = geometry.height;
    drawing.angle = geometry.angle;
    drawing.customBlockRenderViewport = geometry.customBlockRenderViewport
        ? { ...geometry.customBlockRenderViewport }
        : undefined;
    drawing.initialState = true;
    drawing.columnLeft = editorAnchorMeta.columnLeft;
    drawing.blockAnchorLeft = editorAnchorMeta.blockAnchorLeft;
    drawing.normalizeTraditionalColumnAnchor = editorAnchorMeta.normalizeTraditionalColumnAnchor;
    drawing.pageAnchorLeft = editorAnchorMeta.pageAnchorLeft;
    drawing.lineTop = editorAnchorMeta.lineTop;
    drawing.lineHeight = editorAnchorMeta.lineHeight;
    drawing.isPageBreak = editorAnchorMeta.isPageBreak;
    drawing.blockAnchorTop = editorAnchorMeta.blockAnchorTop;
}

export function createFloatObjectFromPlacement(placement: IDrawingPlacement): IFloatObject | undefined {
    const { layoutType, behindDoc, effectExtent, positionV } = placement.wrap;
    if (
        layoutType === PositionedObjectLayoutType.INLINE ||
        layoutType === PositionedObjectLayoutType.WRAP_NONE
    ) {
        return undefined;
    }

    const { aTop: top, aLeft: left, width, height, angle } = placement.geometry;
    return {
        id: placement.drawingId,
        top,
        left,
        width,
        height,
        angle,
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

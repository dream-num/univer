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

import type { IDistFromText, Nullable } from '@univerjs/core';
import {
    BaselineOffset,
    BooleanNumber,
    DEFAULT_STYLES,
    PositionedObjectLayoutType,
    TableTextWrapType,
    WrapTextType,
} from '@univerjs/core';
import type {
    IDocumentSkeletonDivide,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonDrawingAnchor,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
    IDocumentSkeletonTable,
    LineType,
} from '../../../../basics/i-document-skeleton-cached';
import type { IParagraphConfig } from '../../../../basics/interfaces';
import type { IFloatObject } from '../tools';
import { GlyphType } from '../../../../basics/i-document-skeleton-cached';
import { ptToPixel } from '../../../../basics/tools';
import { Transform } from '../../../../basics/transform';
import { Vector2 } from '../../../../basics/vector2';
import { isTraditionalDocumentCompatibility } from '../../document-compatibility';

// Word reserves at least 18pt for text beside a floating table. Narrower gaps
// move the line below the table, including empty paragraphs.
export const TRADITIONAL_TABLE_WRAP_MIN_WIDTH = 24;

interface IDrawingsSplit {
    left: number;
    width: number;
}

enum WrapTextRuler {
    BOTH,
    LEFT,
    RIGHT,
}

interface ILineBoundingBox {
    lineHeight: number;
    lineTop: number;
    contentHeight: number;
    paddingLeft?: number;
    paddingRight?: number;
    paddingTop?: number;
    paddingBottom?: number;
    marginTop?: number;
    spaceBelowApply?: number;
}

// Process divides, divideLen, lineIndex, unordered and ordered list bullets, drawingTBIds element ids affecting rows
export function createSkeletonLine(
    paragraphIndex: number,
    lineType: LineType,
    lineBoundingBox: ILineBoundingBox,
    columnWidth: number,
    lineIndex: number = 0,
    isParagraphStart: boolean = false,
    paragraphConfig: IParagraphConfig,
    page: IDocumentSkeletonPage,
    headerPage: Nullable<IDocumentSkeletonPage>,
    footerPage: Nullable<IDocumentSkeletonPage>,
    columnLeft: number = 0,
    sectionTop: number = 0
): IDocumentSkeletonLine {
    const {
        lineHeight = 15.6,
        lineTop = 0,
        contentHeight = 0,
        paddingLeft = 0,
        paddingRight = 0,
        paddingTop = 0,
        paddingBottom = 0,
        marginTop = 0,
        spaceBelowApply = 0,
    } = lineBoundingBox;
    const { skeTablesInParagraph } = paragraphConfig;
    const pageSkeDrawings = page.skeDrawings ?? new Map();
    const pageSkeTables = page.skeTables ?? new Map();

    const lineSke = _getLineSke(lineType, paragraphIndex);

    lineSke.lineIndex = lineIndex;
    lineSke.paragraphStart = isParagraphStart; // Whether it is the first line at the beginning of a paragraph
    lineSke.contentHeight = contentHeight;
    lineSke.top = lineTop;
    lineSke.lineHeight = lineHeight;
    lineSke.paddingTop = paddingTop;
    lineSke.paddingBottom = paddingBottom;
    lineSke.marginTop = marginTop; // marginTop is initialized when it is created, and marginBottom is not calculated when it is created, it will be determined according to the situation of the next paragraph
    lineSke.spaceBelowApply = spaceBelowApply;

    if (isParagraphStart && Array.isArray(skeTablesInParagraph) && skeTablesInParagraph.length > 0) {
        const tableId = skeTablesInParagraph[skeTablesInParagraph.length - 1].tableId;

        lineSke.isBehindTable = true;
        lineSke.tableId = tableId;
    }

    const affectSkeDrawings = new Map(Array.from(pageSkeDrawings).filter(([_, drawing]) =>
        drawing.drawingOrigin.layoutType !== PositionedObjectLayoutType.INLINE &&
        drawing.drawingOrigin.layoutType !== PositionedObjectLayoutType.WRAP_NONE
    ));
    const wrapTypeTables = new Map(Array.from(pageSkeTables).filter(([_, table]) => table.tableSource.textWrap === TableTextWrapType.WRAP));

    lineSke.divides = lineHeight <= 0.01
        ? [__getDivideSKe(0, columnWidth)]
        : _calculateDividesByDrawings(
            lineHeight,
            sectionTop + lineTop,
            columnLeft,
            columnWidth,
            paddingLeft,
            paddingRight,
            page,
            headerPage,
            footerPage,
            affectSkeDrawings,
            wrapTypeTables,
            isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
        );

    for (const divide of lineSke.divides) {
        divide.parent = lineSke;
    }

    return lineSke;
}

export function calculateLineTopByDrawings(
    lineHeight: number = 15.6,
    lineTop: number = 0,
    page: IDocumentSkeletonPage,
    headerPage: Nullable<IDocumentSkeletonPage>,
    footerPage: Nullable<IDocumentSkeletonPage>,
    columnLeft: number = 0,
    columnWidth: number = 0,
    sectionTop: number = 0,
    minimumTableWrapWidth: number = 0,
    paragraphAfterSpacing: number = 0,
    excludeDrawingIds?: ReadonlySet<string>
) {
    const absoluteLineTop = sectionTop + lineTop;
    let maxTop = absoluteLineTop;
    const pageSkeDrawings = page.skeDrawings;
    const flowBlockingTables = new Map(Array.from(page.skeTables).filter(([_, table]) =>
        table.tableSource.textWrap === TableTextWrapType.NONE ||
        (table.tableSource.textWrap === TableTextWrapType.WRAP && columnWidth > 0 &&
            table.left - (table.tableSource.dist?.distL ?? 0) <= columnLeft &&
            table.left + table.width + (table.tableSource.dist?.distR ?? 0) >= columnLeft + columnWidth)
    ));
    const {
        topBottomDrawings: headerFooterTopBottomDrawings,
        usableSideWraps: usableHeaderFooterSideWraps,
    } = _getEffectiveHeaderFooterDrawings(
        page,
        headerPage,
        footerPage,
        lineHeight,
        columnLeft,
        columnWidth
    );

    for (const transformedDrawing of headerFooterTopBottomDrawings) {
        const top = _getLineTopWidthWrapTopBottom(
            transformedDrawing,
            lineHeight + paragraphAfterSpacing,
            absoluteLineTop,
            columnLeft,
            columnWidth
        );
        if (top) {
            maxTop = Math.max(maxTop, top);
        }
    }

    const pageWrapDrawings: IDocumentSkeletonDrawing[] = [];
    pageSkeDrawings?.forEach((drawing, drawingKey) => {
        if (excludeDrawingIds?.has(drawingKey) || excludeDrawingIds?.has(drawing.drawingId)) {
            return;
        }
        pageWrapDrawings.push(drawing);
        const top = _getLineTopWidthWrapTopBottom(drawing, lineHeight + paragraphAfterSpacing, absoluteLineTop, columnLeft, columnWidth);
        if (top) {
            maxTop = Math.max(maxTop, top);
        }
        const blockingWrapTop = _getLineTopWithFullColumnWrap(drawing, lineHeight, absoluteLineTop, columnLeft, columnWidth);
        if (blockingWrapTop) {
            maxTop = Math.max(maxTop, blockingWrapTop);
        }
    });

    const combinedWrapDrawings = [
        ...headerFooterTopBottomDrawings,
        ...usableHeaderFooterSideWraps,
        ...pageWrapDrawings,
    ];
    const wrapTables: IDocumentSkeletonTable[] = [];
    if (columnWidth > 0) {
        for (const table of page.skeTables.values()) {
            if (table.tableSource.textWrap === TableTextWrapType.WRAP) {
                wrapTables.push(table);
            }
        }
    }

    // Converge wraps and flow-blocking/wrapped tables together so advancing past one obstacle
    // re-checks obstacles encountered at the new vertical position.
    const maxConvergencePasses = _getDrawingWrapPassLimit(combinedWrapDrawings, wrapTables.length)
        + flowBlockingTables.size
        + 1;
    for (let pass = 0; pass < maxConvergencePasses; pass++) {
        const previousTop = maxTop;

        if (combinedWrapDrawings.length > 0 || wrapTables.length > 0) {
            maxTop = _advanceLineTopPastFullColumnWraps(
                combinedWrapDrawings,
                lineHeight,
                maxTop,
                columnLeft,
                columnWidth,
                lineHeight + paragraphAfterSpacing,
                wrapTables,
                minimumTableWrapWidth
            );
        }

        for (const table of flowBlockingTables.values()) {
            const top = _getLineTopWidthWrapNone(table, lineHeight, maxTop, columnLeft, columnWidth);
            if (top !== undefined && top > maxTop) {
                maxTop = top;
            }
        }

        if (maxTop === previousTop) {
            break;
        }
    }

    return maxTop - sectionTop;
}

function _getEffectiveHeaderFooterDrawings(
    page: IDocumentSkeletonPage,
    headerPage: Nullable<IDocumentSkeletonPage>,
    footerPage: Nullable<IDocumentSkeletonPage>,
    lineHeight: number,
    columnLeft: number,
    columnWidth: number
): {
    topBottomDrawings: IDocumentSkeletonDrawing[];
    usableSideWraps: IDocumentSkeletonDrawing[];
} {
    const transformedHeaderDrawings: IDocumentSkeletonDrawing[] = [];
    if (headerPage?.skeDrawings) {
        headerPage.skeDrawings.forEach((drawing) => {
            transformedHeaderDrawings.push(translateHeaderFooterDrawingPosition(drawing, headerPage, page, true));
        });
    }

    const transformedFooterDrawings: IDocumentSkeletonDrawing[] = [];
    if (footerPage?.skeDrawings) {
        footerPage.skeDrawings.forEach((drawing) => {
            transformedFooterDrawings.push(translateHeaderFooterDrawingPosition(drawing, footerPage, page, false));
        });
    }

    // Repeating header/footer side wraps that leave no space for even one standard line from
    // the top of a fresh page act as full-page background frames rather than flow-blocking banners.
    const topBottomDrawings: IDocumentSkeletonDrawing[] = [];
    const sideWrapDrawings: IDocumentSkeletonDrawing[] = [];
    for (const drawing of [...transformedHeaderDrawings, ...transformedFooterDrawings]) {
        if (drawing.drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM) {
            topBottomDrawings.push(drawing);
        } else {
            sideWrapDrawings.push(drawing);
        }
    }

    const bodyHeight = Number.isFinite(page.pageHeight)
        ? Math.max(0, page.pageHeight - (page.marginTop ?? 0) - (page.marginBottom ?? 0))
        : Number.POSITIVE_INFINITY;
    let usableSideWraps = sideWrapDrawings;
    const fullPageFrameProbeHeight = Math.min(lineHeight, ptToPixel(DEFAULT_STYLES.fs));
    if (
        columnWidth > 0
        && fullPageFrameProbeHeight > 0
        && sideWrapDrawings.length > 0
        && Number.isFinite(bodyHeight)
        && bodyHeight > 0
    ) {
        const isFullPageFrame = (drawings: IDocumentSkeletonDrawing[]): boolean => {
            const freshPageClearedTop = _advanceLineTopPastFullColumnWraps(
                drawings,
                fullPageFrameProbeHeight,
                0,
                columnLeft,
                columnWidth
            );
            return freshPageClearedTop > 0 && freshPageClearedTop + fullPageFrameProbeHeight > bodyHeight;
        };
        usableSideWraps = sideWrapDrawings.filter((drawing) => !isFullPageFrame([drawing]));
        if (usableSideWraps.length > 1 && isFullPageFrame(usableSideWraps)) {
            usableSideWraps = [];
        }
    }

    return { topBottomDrawings, usableSideWraps };
}

export function getTableWrapBounds(table: IDocumentSkeletonTable) {
    const { left, top, width, height, tableSource } = table;
    const { distL = 0, distR = 0, distT = 0, distB = 0 } = tableSource.dist ?? {};
    return {
        left: left - distL,
        right: left + width + distR,
        top: top - distT,
        bottom: top + height + distB,
    };
}

function _getTableWrapSplit(
    table: IDocumentSkeletonTable,
    lineTop: number,
    lineHeight: number,
    columnLeft: number,
    columnWidth: number,
    minimumWidth: number
) {
    const bounds = getTableWrapBounds(table);
    let left = bounds.left - columnLeft;
    let right = bounds.right - columnLeft;
    if (bounds.bottom <= lineTop || bounds.top >= lineTop + lineHeight || left >= columnWidth || right <= 0) {
        return;
    }
    if (left <= minimumWidth) {
        left = 0;
    }
    if (columnWidth - right <= minimumWidth) {
        right = columnWidth;
    }
    return { left, width: right - left };
}

export function usesDrawingBoundsForTextWrap(layoutType: PositionedObjectLayoutType): boolean {
    return layoutType === PositionedObjectLayoutType.WRAP_SQUARE ||
        layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM ||
        layoutType === PositionedObjectLayoutType.WRAP_TIGHT ||
        layoutType === PositionedObjectLayoutType.WRAP_THROUGH;
}

function _getDrawingWrapBounds(drawing: IDocumentSkeletonDrawing) {
    const { angle = 0, aLeft, width, aTop, height, drawingOrigin } = drawing;
    const bounds = getBoundingBox(angle, aLeft, width, aTop, height);
    const extent = drawingOrigin.effectExtent;
    return {
        left: (bounds.left ?? aLeft) - (extent?.left ?? 0),
        top: (bounds.top ?? aTop) - (extent?.top ?? 0),
        width: (bounds.width ?? width) + (extent?.left ?? 0) + (extent?.right ?? 0),
        height: (bounds.height ?? height) + (extent?.top ?? 0) + (extent?.bottom ?? 0),
    };
}

function _getDrawingWrapClearBottom(
    drawing: IDocumentSkeletonDrawing,
    currentTop: number,
    columnLeft: number,
    columnWidth: number
): number {
    const { aTop, height, aLeft, width, angle = 0, drawingOrigin } = drawing;
    const { layoutType, distB = 0 } = drawingOrigin;

    if (layoutType === PositionedObjectLayoutType.WRAP_POLYGON) {
        const points = _getPositionedWrapPolygonPoints(drawing, columnLeft);
        if (points && points.length > 0) {
            let nextEventY = Number.POSITIVE_INFINITY;
            let maxVertexY = Number.NEGATIVE_INFINITY;
            const considerY = (y: number) => {
                if (y > currentTop && y < nextEventY) {
                    nextEventY = y;
                }
            };
            for (let i = 0; i < points.length; i++) {
                const a = points[i];
                const b = points[(i + 1) % points.length];
                maxVertexY = Math.max(maxVertexY, a.y);
                considerY(a.y);
                if (columnWidth > 0 && a.x !== b.x && a.y !== b.y) {
                    for (const boundaryX of [0, columnWidth]) {
                        const t = (boundaryX - a.x) / (b.x - a.x);
                        if (t > 0 && t < 1) {
                            considerY(a.y + t * (b.y - a.y));
                        }
                    }
                }
            }
            return Number.isFinite(nextEventY) ? nextEventY : maxVertexY;
        }
    }

    if (layoutType === PositionedObjectLayoutType.WRAP_SQUARE) {
        const bounds = _getDrawingWrapBounds(drawing);
        return bounds.top + bounds.height + distB;
    }

    if (angle !== 0) {
        const boundingBox = getBoundingBox(angle, aLeft - columnLeft, width, aTop, height);
        return (boundingBox.top ?? aTop) + (boundingBox.height ?? height);
    }

    return aTop + height;
}

function _getLineTopWithFullColumnWrap(
    drawing: IDocumentSkeletonDrawing,
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number
) {
    if (columnWidth <= 0) {
        return;
    }

    const { aTop, height, aLeft, width, angle = 0, drawingOrigin } = drawing;
    const { layoutType, distL = 0, distT = 0, distB = 0, distR = 0, wrapText } = drawingOrigin;

    if (
        layoutType === PositionedObjectLayoutType.INLINE ||
        layoutType === PositionedObjectLayoutType.WRAP_NONE ||
        layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM ||
        layoutType === PositionedObjectLayoutType.WRAP_POLYGON
    ) {
        return;
    }

    let top = aTop;
    let drawingHeight = height;
    let left = aLeft - columnLeft;
    let drawingWidth = width;

    if (angle !== 0) {
        const boundingBox = getBoundingBox(angle, left, width, top, height);
        top = boundingBox.top ?? top;
        drawingHeight = boundingBox.height ?? drawingHeight;
        left = boundingBox.left ?? left;
        drawingWidth = boundingBox.width ?? drawingWidth;
    }

    if (layoutType === PositionedObjectLayoutType.WRAP_SQUARE) {
        const bounds = _getDrawingWrapBounds(drawing);
        top = bounds.top;
        left = bounds.left - columnLeft;
        drawingWidth = bounds.width;
        drawingHeight = bounds.height;
    }

    const newTop = top - (layoutType === PositionedObjectLayoutType.WRAP_SQUARE ? distT : 0);
    const newHeight = drawingHeight + (layoutType === PositionedObjectLayoutType.WRAP_SQUARE ? distB + distT : 0);
    const bottom = newTop + newHeight;

    if (bottom <= lineTop) {
        return;
    }

    const split = __getSplitWidthNoAngle(
        top,
        drawingHeight,
        left,
        drawingWidth,
        newTop,
        Math.max(1, newHeight),
        columnWidth,
        { distL, distT, distB, distR },
        layoutType,
        wrapText
    );

    if (!split || split.left > 0 || split.left + split.width < columnWidth) {
        return;
    }

    return bottom;
}

function _isColumnFullyCoveredBySplits(columnWidth: number, splits: IDrawingsSplit[]): boolean {
    const relevant = splits
        .filter(({ left, width }) =>
            Number.isFinite(left) &&
            Number.isFinite(width) &&
            width > 0 &&
            left < columnWidth &&
            left + width > 0
        )
        .sort((left, right) => left.left - right.left);

    let coveredUntil = 0;
    for (const { left, width } of relevant) {
        if (left > coveredUntil) {
            return false;
        }
        coveredUntil = Math.max(coveredUntil, left + width);
        if (coveredUntil >= columnWidth) {
            return true;
        }
    }
    return false;
}

function _getDrawingWrapPassLimit(drawings: IDocumentSkeletonDrawing[], wrapTableCount = 0): number {
    return drawings.reduce(
        (sum, drawing) => sum + (drawing.drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_POLYGON
            ? ((drawing.drawingOrigin.lineTo?.length ?? 0) + 1) * 3 + 2
            : 1),
        wrapTableCount
    );
}

function _advanceLineTopPastFullColumnWraps(
    drawings: IDocumentSkeletonDrawing[],
    lineHeight: number,
    initialTop: number,
    columnLeft: number,
    columnWidth: number,
    wrapTopBottomLineHeight?: number,
    wrapTables: IDocumentSkeletonTable[] = [],
    minimumTableWrapWidth = 0
): number {
    let maxTop = initialTop;
    const maxPasses = _getDrawingWrapPassLimit(drawings, wrapTables.length);
    for (let pass = 0; pass < maxPasses; pass++) {
        if (wrapTopBottomLineHeight !== undefined) {
            let nextTopBottom = maxTop;
            for (const drawing of drawings) {
                const top = _getLineTopWidthWrapTopBottom(
                    drawing,
                    wrapTopBottomLineHeight,
                    maxTop,
                    columnLeft,
                    columnWidth
                );
                if (top !== undefined && top > nextTopBottom) {
                    nextTopBottom = top;
                }
            }
            if (nextTopBottom > maxTop) {
                maxTop = nextTopBottom;
                continue;
            }
        }
        if (columnWidth <= 0) {
            break;
        }
        const activeSplits: Array<IDrawingsSplit & { bottom: number }> = [];
        for (const drawing of drawings) {
            const split = _calculateSplit(drawing, lineHeight, maxTop, columnLeft, columnWidth);
            if (!split) {
                continue;
            }
            const bottom = _getDrawingWrapClearBottom(drawing, maxTop, columnLeft, columnWidth);
            if (bottom > maxTop) {
                activeSplits.push({ ...split, bottom });
            }
        }
        for (const table of wrapTables) {
            const split = _getTableWrapSplit(table, maxTop, lineHeight, columnLeft, columnWidth, minimumTableWrapWidth);
            if (!split) {
                continue;
            }
            const bottom = getTableWrapBounds(table).bottom;
            if (bottom > maxTop) {
                activeSplits.push({ ...split, bottom });
            }
        }
        if (activeSplits.length === 0 || !_isColumnFullyCoveredBySplits(columnWidth, activeSplits)) {
            break;
        }
        let nextTop = Number.POSITIVE_INFINITY;
        for (const split of activeSplits) {
            if (split.bottom > maxTop && split.bottom < nextTop) {
                nextTop = split.bottom;
            }
        }
        if (!Number.isFinite(nextTop) || nextTop <= maxTop) {
            break;
        }
        maxTop = nextTop;
    }
    return maxTop;
}

function _getLineTopWidthWrapNone(
    table: IDocumentSkeletonTable,
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number
) {
    const { top, height, left, width } = table;

    if (columnWidth > 0 && (left + width <= columnLeft || left >= columnLeft + columnWidth)) {
        return;
    }

    // No need to consider the dist.
    if (top + height < lineTop || top > lineHeight + lineTop) {
        return;
    }

    return top + height;
}

function _getLineTopWidthWrapTopBottom(
    drawing: IDocumentSkeletonDrawing,
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number
) {
    const { drawingOrigin } = drawing;
    const { layoutType, distT = 0, distB = 0 } = drawingOrigin;

    if (layoutType !== PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM) {
        return;
    }

    const bounds = _getDrawingWrapBounds(drawing);
    if (columnWidth > 0) {
        const drawingLeft = bounds.left;
        const drawingRight = drawingLeft + bounds.width;
        if (drawingRight <= columnLeft || drawingLeft >= columnLeft + columnWidth) {
            return;
        }
    }

    const top = bounds.top - distT;
    const bottom = bounds.top + bounds.height + distB;
    if (lineHeight > 0 ? (bottom <= lineTop || top >= lineHeight + lineTop) : (bottom < lineTop || top > lineTop)) {
        return;
    }
    return bottom;
}

function _calculateDividesByDrawings(
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number,
    paddingLeft: number,
    paddingRight: number,
    page: IDocumentSkeletonPage,
    headerPage: Nullable<IDocumentSkeletonPage>,
    footerPage: Nullable<IDocumentSkeletonPage>,
    paragraphNonInlineSkeDrawings?: Map<string, IDocumentSkeletonDrawing>,
    wrapTypeTables?: Map<string, IDocumentSkeletonTable>,
    traditionalLayout = false
): IDocumentSkeletonDivide[] {
    const drawingsMix: IDrawingsSplit[] = []; // Mixed text and graphics case
    // Insert indent placeholder
    drawingsMix.push(
        {
            left: 0,
            width: paddingLeft,
        },
        {
            left: columnWidth - paddingRight,
            width: paddingRight,
        }
    );

    const { usableSideWraps } = _getEffectiveHeaderFooterDrawings(
        page,
        headerPage,
        footerPage,
        lineHeight,
        columnLeft,
        columnWidth
    );
    for (const transformedDrawing of usableSideWraps) {
        const split = _calculateSplit(transformedDrawing, lineHeight, lineTop, columnLeft, columnWidth);

        if (split) {
            drawingsMix.push(split);
        }
    }

    paragraphNonInlineSkeDrawings?.forEach((drawing) => {
        const split = _calculateSplit(drawing, lineHeight, lineTop, columnLeft, columnWidth);

        if (split) {
            drawingsMix.push(split);
        }
    });

    if (wrapTypeTables && wrapTypeTables.size > 0) {
        wrapTypeTables.forEach((table) => {
            const split = _getTableWrapSplit(table, lineTop, lineHeight, columnLeft, columnWidth, traditionalLayout ? TRADITIONAL_TABLE_WRAP_MIN_WIDTH : 0);

            if (split) {
                drawingsMix.push(split);
            }
        });
    }

    // Negative Word indents expand the usable text interval beyond the column.
    // Translate that interval before subtracting obstacles; a negative-width
    // indent placeholder is not an obstacle and would otherwise be discarded.
    const left = traditionalLayout ? Math.min(0, paddingLeft) : 0;
    const right = traditionalLayout ? Math.min(0, paddingRight) : 0;
    if (left < 0 || right < 0) {
        const divides = _calculateDivideByDrawings(columnWidth - left - right, drawingsMix.map((split) => ({ ...split, left: split.left - left })));
        for (const divide of divides) {
            divide.left += left;
        }
        return divides;
    }
    return _calculateDivideByDrawings(columnWidth, drawingsMix);
}

export function updateDivideInfo(divide: IDocumentSkeletonDivide, states: Partial<IDocumentSkeletonDivide>) {
    Object.assign(divide, states);
}

export function setLineMarginBottom(line: IDocumentSkeletonLine, marginBottom: number) {
    line.marginBottom = marginBottom;
}

export function collisionDetection(
    floatObject: IFloatObject,
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number
) {
    const { top: oTop, height: oHeight, left: oLeft, width: oWidth, angle = 0 } = floatObject;

    const { top = 0, left = 0, width = 0, height = 0 } = getBoundingBox(angle, oLeft, oWidth, oTop, oHeight);
    const extent = floatObject.effectExtent;

    if (top + height + (extent?.bottom ?? 0) < lineTop || top - (extent?.top ?? 0) > lineHeight + lineTop) {
        return false;
    }

    if (left + width + (extent?.right ?? 0) < columnLeft || left - (extent?.left ?? 0) > columnLeft + columnWidth) {
        return false;
    }

    return true;
}

export function getDrawingWrapPolygonPoints(drawing: IDocumentSkeletonDrawing, columnLeft: number): Vector2[] | undefined {
    const { angle = 0, drawingOrigin: { start = [0, 0], lineTo } } = drawing;
    if (lineTo == null) {
        return;
    }
    const rotation = angle === 0 ? undefined : new Transform().rotate(angle);
    return [start, ...lineTo].map(([x, y]) => {
        const point = new Vector2(x - columnLeft, y);
        return rotation?.applyPoint(point) ?? point;
    });
}

function _getPositionedWrapPolygonPoints(drawing: IDocumentSkeletonDrawing, columnLeft: number): Vector2[] | undefined {
    const points = getDrawingWrapPolygonPoints(drawing, columnLeft);
    if (points == null) {
        return;
    }
    const topOffset = drawing.wrapPolygonTopOffset ?? 0;
    return topOffset === 0 ? points : points.map((point) => new Vector2(point.x, point.y + topOffset));
}

function _calculateSplit(
    drawing: IDocumentSkeletonDrawing,
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number
): Nullable<IDrawingsSplit> {
    const { aTop, height, aLeft, width, angle = 0, drawingOrigin } = drawing;
    const { layoutType } = drawingOrigin;

    if (
        layoutType === PositionedObjectLayoutType.INLINE ||
        layoutType === PositionedObjectLayoutType.WRAP_NONE ||
        layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM
    ) {
        return;
    }

    if (layoutType === PositionedObjectLayoutType.WRAP_POLYGON) {
        const points = _getPositionedWrapPolygonPoints(drawing, columnLeft);
        return points == null ? undefined : __getCrossPoint(points, lineTop, lineHeight);
    }

    const { distL = 0, distT = 0, distB = 0, distR = 0, wrapText } = drawingOrigin;
    const dist = { distL, distT, distB, distR };

    if (layoutType === PositionedObjectLayoutType.WRAP_SQUARE) {
        const bounds = _getDrawingWrapBounds(drawing);
        return __getSplitWidthNoAngle(bounds.top, bounds.height, bounds.left - columnLeft, bounds.width, lineTop, lineHeight, columnWidth, dist, layoutType, wrapText);
    }

    if (angle === 0) {
        // No rotation case, wrapSquare | wrapThrough | wrapTight
        return __getSplitWidthNoAngle(aTop, height, aLeft - columnLeft, width, lineTop, lineHeight, columnWidth, dist, layoutType, wrapText);
    }

    // In rotation case, consider the maximum area obtained by the first/last position of the line and the rotated drawing
    const boundingBox = getBoundingBox(angle, aLeft - columnLeft, width, aTop, height);
    const [lt, lb, rt, rb] = boundingBox.points;

    // wrapThrough | wrapTight
    return __getCrossPoint([lt, rt, rb, lb], lineTop, lineHeight);
}

export function getPlainTextLineInkBounds(line: IDocumentSkeletonLine, top: number): { top: number; bottom: number } | undefined {
    const baseline = top + line.asc;
    let ascent = Math.max(line.lineHeight, line.contentHeight);
    let descent = ascent;
    for (const divide of line.divides) {
        for (const glyph of divide.glyphGroup) {
            const style = glyph.ts;
            const box = glyph.bBox;
            if ((glyph.glyphType !== GlyphType.LETTER && glyph.glyphType !== GlyphType.WORD)
                || !style || !glyph.fontStyle?.fontString || !box || glyph.fontStyle.fontSize <= 0
                || style.pos || (style.va !== undefined && style.va !== BaselineOffset.NORMAL)
                || style.ul?.s === BooleanNumber.TRUE || style.st?.s === BooleanNumber.TRUE || style.ol?.s === BooleanNumber.TRUE
                || style.bbl || style.bd
                || style.textOutline || style.textFill || style.glow || style.outerShadow
                || style.fontRenderScale || style.textPaintOffsets?.length || style.customGlyphKey || style.textAdvance
                || glyph.noteSeparator || glyph.fauxBoldStrokeWidth) {
                return;
            }
            ascent = Math.max(ascent, box.aba, box.ba, glyph.fontStyle.fontSize * 2);
            descent = Math.max(descent, box.abd, box.bd, glyph.fontStyle.fontSize * 2);
        }
    }
    if (Number.isFinite(baseline) && Number.isFinite(ascent) && Number.isFinite(descent)) {
        return { top: baseline - ascent, bottom: baseline + descent };
    }
}

export function getBoundingBox(angle: number, left: number, width: number, top: number, height: number) {
    // In rotation case, consider the maximum area obtained by the first/last position of the line and the rotated drawing
    const centerX = left + width / 2;
    const centerY = top + height / 2;
    // Create a rotated transform class
    const transform = new Transform()
        .translate(centerX, centerY)
        .rotate(angle)
        .translate(-centerX, -centerY);
    // Rotate the four endpoints of drawing respectively
    const lt = new Vector2(left, top);
    const lb = new Vector2(left, top + height);
    const rt = new Vector2(left + width, top);
    const rb = new Vector2(left + width, top + height);
    const boundingBox = transform.makeBoundingBoxFromPoints([lt, lb, rt, rb]); // Return the rotated point set and bounding box

    return boundingBox;
}

// Converts the vertical position of the image in the header and footer to the position
// of the image relative to the body position.
function translateHeaderFooterDrawingPosition(
    drawing: IDocumentSkeletonDrawing,
    segmentPage: IDocumentSkeletonPage,
    page: IDocumentSkeletonPage,
    isHeader = true
) {
    const { aTop: prevATop } = drawing;

    let aTop = prevATop;

    if (isHeader) {
        aTop = prevATop + segmentPage.marginTop - page.marginTop;
    } else {
        aTop = prevATop + segmentPage.marginTop + page.pageHeight - page.marginBottom - page.marginTop;
    }

    const deltaY = aTop - prevATop;
    const wrapPolygonTopOffset = deltaY !== 0 && drawing.drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_POLYGON
        ? (drawing.wrapPolygonTopOffset ?? 0) + deltaY
        : drawing.wrapPolygonTopOffset;

    return {
        ...drawing,
        aTop,
        ...(wrapPolygonTopOffset !== undefined ? { wrapPolygonTopOffset } : {}),
    };
}

function __getCrossPoint(points: Vector2[], lineTop: number, lineHeight: number) {
    if (points.length < 2 || lineHeight <= 0) {
        return;
    }

    const yMin = lineTop;
    const yMax = lineTop + lineHeight;
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < points.length; i++) {
        const a = points[i];
        const b = points[(i + 1) % points.length];
        if (Math.max(a.y, b.y) <= yMin || Math.min(a.y, b.y) >= yMax) {
            continue;
        }
        if (a.y === b.y) {
            minX = Math.min(minX, a.x, b.x);
            maxX = Math.max(maxX, a.x, b.x);
            continue;
        }
        const dy = b.y - a.y;
        const tMin = (yMin - a.y) / dy;
        const tMax = (yMax - a.y) / dy;
        const lo = Math.max(0, Math.min(tMin, tMax));
        const hi = Math.min(1, Math.max(tMin, tMax));
        const xLo = a.x + lo * (b.x - a.x);
        const xHi = a.x + hi * (b.x - a.x);
        minX = Math.min(minX, xLo, xHi);
        maxX = Math.max(maxX, xLo, xHi);
    }

    if (!Number.isFinite(minX) || maxX <= minX) {
        return;
    }

    return {
        left: minX,
        width: maxX - minX,
    };
}

function __getSplitWidthNoAngle(
    top: number,
    height: number,
    left: number,
    width: number,
    lineTop: number,
    lineHeight: number,
    columnWidth: number,
    dist: IDistFromText,
    layoutType: PositionedObjectLayoutType = PositionedObjectLayoutType.WRAP_SQUARE,
    wrapText: WrapTextType = WrapTextType.BOTH_SIDES
) {
    const {
        distL = 0,
        distR = 0,
        distT = 0,
        distB = 0,
    } = dist;

    const newAtop = top - (layoutType === PositionedObjectLayoutType.WRAP_SQUARE ? distT : 0);
    const newHeight = height + (layoutType === PositionedObjectLayoutType.WRAP_SQUARE ? distB + distT : 0);

    if (newAtop + newHeight <= lineTop || newAtop >= lineHeight + lineTop) {
        return;
    }

    let resultLeft = left - distL;
    let resultWidth = width + distL + distR;
    const ruler = ___getWrapTextRuler(wrapText, resultLeft, resultWidth, columnWidth);

    if (ruler === WrapTextRuler.LEFT) {
        resultWidth = columnWidth - resultLeft;
    } else if (ruler === WrapTextRuler.RIGHT) {
        resultLeft = 0;
        resultWidth = left + width + distR;
    }

    return {
        left: resultLeft,
        width: resultWidth,
    };
}

function ___getWrapTextRuler(wrapText: WrapTextType, resultLeft: number, resultWidth: number, columnWidth: number) {
    let ruler = WrapTextRuler.BOTH;
    if (wrapText === WrapTextType.LEFT) {
        // Keep left, fill right, return large width
        ruler = WrapTextRuler.LEFT;
    } else if (wrapText === WrapTextType.RIGHT) {
        // Keep right, fill right, left starts from 0
        ruler = WrapTextRuler.RIGHT;
    } else if (wrapText === WrapTextType.LARGEST) {
        // Keep the side with the largest gap
        if (resultLeft > columnWidth - resultLeft - resultWidth) {
            // Left side has larger gap
            ruler = WrapTextRuler.LEFT;
        } else {
            // Right side has larger gap
            ruler = WrapTextRuler.RIGHT;
        }
    }
    return ruler;
}

function _calculateDivideByDrawings(columnWidth: number, drawingSplit: IDrawingsSplit[]): IDocumentSkeletonDivide[] {
    if (!Number.isFinite(columnWidth) || columnWidth <= 0) {
        return [__getDivideSKe(0, Math.max(1, columnWidth || 1))];
    }

    drawingSplit = drawingSplit.filter(({ left, width }) =>
        Number.isFinite(left) &&
        Number.isFinite(width) &&
        width > 0 &&
        left < columnWidth &&
        left + width > 0
    );

    drawingSplit.sort((pre, next) => {
        if (pre.left > next.left) {
            return 1;
        }
        return -1;
    });

    const divideSkeleton: IDocumentSkeletonDivide[] = [];
    let start = 0;

    for (const { left, width } of drawingSplit) {
        if (left > start) {
            divideSkeleton.push(__getDivideSKe(start, left - start));
        }
        start = Math.max(left + width, start);
    }
    if (start < columnWidth) {
        divideSkeleton.push(__getDivideSKe(start, columnWidth - start));
    }

    if (divideSkeleton.length === 0 && columnWidth > 0) {
        return [__getDivideSKe(0, columnWidth)];
    }

    return divideSkeleton;
}

function __getDivideSKe(left: number, width: number): IDocumentSkeletonDivide {
    return {
        // Divide split, to adapt to inserted objects, images, tables, etc., mixed text and graphics layout
        glyphGroup: [], // glyphGroup
        width, // Total width after division
        left, // Offset position after division by objects | d1 | | d2 |
        paddingLeft: 0, // paddingLeft alignment offset calculated based on horizonAlign and width
        isFull: false, // isFull, // whether content is full
        st: 0, // startIndex
        ed: 0, // endIndex
    };
}

function _getLineSke(lineType: LineType, paragraphIndex: number): IDocumentSkeletonLine {
    return {
        paragraphIndex,
        type: lineType,
        divides: [], // divides affected by objects, splitting line into N parts
        lineHeight: 0, // lineHeight =max(glyph.fontBoundingBoxAscent + glyph.fontBoundingBoxDescent, span2.....) + space
        contentHeight: 0, // contentHeight =max(glyph.fontBoundingBoxAscent + glyph.fontBoundingBoxDescent, span2.....)
        top: 0, // top paragraph(spaceAbove, spaceBelow, lineSpacing*PreLineHeight)
        asc: 0, // =max(glyph.textMetrics.ba) alphaBeta alignment, needs calibration
        dsc: 0, // =max(glyph.textMetrics.bd) alphaBeta alignment, needs calibration
        paddingTop: 0, // paddingTop distance from content to top
        paddingBottom: 0, // paddingBottom distance from content to bottom
        marginTop: 0, // marginTop paragraph spaceAbove
        marginBottom: 0, // marginBottom paragraph spaceBelow
        spaceBelowApply: 0, // lineSpacingApply
        divideLen: 0, // divideLen number of parts divided by objects
        st: -1, // startIndex
        ed: -1, // endIndex
        isBehindTable: false, // isBehindTable whether behind table
        tableId: '', // tableId table id
        lineIndex: 0, // lineIndex
        paragraphStart: false,
    };
}

export function createAndUpdateBlockAnchor(
    paragraphIndex: number,
    line: IDocumentSkeletonLine,
    top: number,
    drawingAnchor?: Map<number, IDocumentSkeletonDrawingAnchor>
) {
    if (!drawingAnchor) {
        return;
    }

    if (drawingAnchor.has(paragraphIndex)) {
        const anchor = drawingAnchor.get(paragraphIndex);
        anchor?.elements.push(line);
    } else {
        drawingAnchor.set(paragraphIndex, {
            elements: [line],
            paragraphIndex,
            top,
        });
    }
}

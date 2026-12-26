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

import type { IDistFromText, IDocDrawingBase, Nullable } from '@univerjs/core';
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
import { DocumentSkeletonPageType, GlyphType } from '../../../../basics/i-document-skeleton-cached';
import { ptToPixel } from '../../../../basics/tools';
import { Transform } from '../../../../basics/transform';
import { Vector2 } from '../../../../basics/vector2';
import { isTraditionalDocumentCompatibility } from '../../document-compatibility';

// Word reserves at least 18pt for text beside a floating table. Narrower gaps
// move the line below the table, including empty paragraphs.
export const TRADITIONAL_TABLE_WRAP_MIN_WIDTH = 24;

export interface IWrapDrawingOverlayEntry {
    readonly drawingId: string;
    readonly aLeft: number;
    readonly aTop: number;
    readonly width: number;
    readonly height: number;
    readonly angle?: number;
    readonly wrapPolygonTopOffset?: number;
    readonly layoutType: PositionedObjectLayoutType;
    readonly wrapText?: WrapTextType;
    readonly behindDoc?: BooleanNumber;
    readonly distT?: number;
    readonly distB?: number;
    readonly distL?: number;
    readonly distR?: number;
    readonly effectExtent?: Readonly<NonNullable<IDocDrawingBase['effectExtent']>>;
    readonly start?: readonly number[];
    readonly lineTo?: readonly (readonly number[])[];
}

export interface IWrapDrawingOverlay {
    get(drawingId: string): IWrapDrawingOverlayEntry | undefined;
    forEach(visit: (entry: IWrapDrawingOverlayEntry) => void): void;
}

interface ITableWrapEntry {
    readonly box: Readonly<Pick<IDocumentSkeletonTable, 'left' | 'top' | 'width' | 'height'>>;
    readonly textWrap: IDocumentSkeletonTable['tableSource']['textWrap'];
    readonly bounds: Readonly<ReturnType<typeof getTableWrapBounds>>;
}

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
    sectionTop: number = 0,
    trialOverlay?: IWrapDrawingOverlay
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

    const traditionalLayout = isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy);
    lineSke.divides = lineHeight <= 0.01
        ? [__getDivideSKe(0, columnWidth)]
        : _calculateDividesByDrawings(
            page,
            headerPage,
            footerPage,
            lineHeight,
            sectionTop + lineTop,
            columnLeft,
            columnWidth,
            paddingLeft,
            paddingRight,
            traditionalLayout ? TRADITIONAL_TABLE_WRAP_MIN_WIDTH : 0,
            traditionalLayout,
            trialOverlay
        );

    for (const divide of lineSke.divides) {
        divide.parent = lineSke;
    }

    return lineSke;
}

function _toWrapDrawingEntry(
    drawing: IDocumentSkeletonDrawing,
    aTop: number,
    wrapPolygonTopOffset?: number
): IWrapDrawingOverlayEntry {
    const { drawingOrigin } = drawing;
    return {
        drawingId: drawing.drawingId,
        aLeft: drawing.aLeft,
        aTop,
        width: drawing.width,
        height: drawing.height,
        angle: drawing.angle,
        ...(wrapPolygonTopOffset !== undefined ? { wrapPolygonTopOffset } : {}),
        layoutType: drawingOrigin.layoutType,
        wrapText: drawingOrigin.wrapText,
        behindDoc: drawingOrigin.behindDoc,
        distT: drawingOrigin.distT,
        distB: drawingOrigin.distB,
        distL: drawingOrigin.distL,
        distR: drawingOrigin.distR,
        effectExtent: drawingOrigin.effectExtent,
        start: drawingOrigin.start,
        lineTo: drawingOrigin.lineTo,
    };
}

function _projectHeaderFooterDrawingEntry(
    drawing: IDocumentSkeletonDrawing,
    segmentPage: IDocumentSkeletonPage,
    page: IDocumentSkeletonPage,
    isHeader: boolean
): IWrapDrawingOverlayEntry {
    const prevATop = drawing.aTop;
    const aTop = translateHeaderFooterDrawingTop(prevATop, segmentPage, page, isHeader);
    const deltaY = aTop - prevATop;
    const wrapPolygonTopOffset = deltaY !== 0 && drawing.drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_POLYGON
        ? (drawing.wrapPolygonTopOffset ?? 0) + deltaY
        : drawing.wrapPolygonTopOffset;
    return _toWrapDrawingEntry(drawing, aTop, wrapPolygonTopOffset);
}

function _isHeaderFooterPage(page: IDocumentSkeletonPage): boolean {
    return page.type === DocumentSkeletonPageType.HEADER || page.type === DocumentSkeletonPageType.FOOTER;
}

function _getPageAvailableHeight(page: IDocumentSkeletonPage): number {
    return Number.isFinite(page.pageHeight)
        ? Math.max(0, page.pageHeight - (page.marginTop ?? 0) - (page.marginBottom ?? 0))
        : Number.POSITIVE_INFINITY;
}

function _getClippedObstacleSpan(
    obstacle: IWrapDrawingOverlayEntry,
    minTop: number,
    maxBottom: number,
    columnLeft: number,
    columnWidth: number
): { vertical: number; horizontal: number } {
    let rawTop: number;
    let rawBottom: number;
    let rawLeft: number;
    let rawRight: number;

    if (obstacle.layoutType === PositionedObjectLayoutType.WRAP_POLYGON) {
        const points = _getPositionedWrapPolygonPoints(obstacle, columnLeft);
        if (points == null || points.length === 0) {
            return { vertical: 0, horizontal: 0 };
        }
        rawTop = Number.POSITIVE_INFINITY;
        rawBottom = Number.NEGATIVE_INFINITY;
        rawLeft = Number.POSITIVE_INFINITY;
        rawRight = Number.NEGATIVE_INFINITY;
        for (const point of points) {
            rawTop = Math.min(rawTop, point.y);
            rawBottom = Math.max(rawBottom, point.y);
            rawLeft = Math.min(rawLeft, point.x);
            rawRight = Math.max(rawRight, point.x);
        }
    } else {
        const bounds = _getDrawingWrapBounds(obstacle);
        const isSquare = obstacle.layoutType === PositionedObjectLayoutType.WRAP_SQUARE;
        rawTop = bounds.top - (isSquare ? (obstacle.distT ?? 0) : 0);
        rawBottom = bounds.bottom + (isSquare ? (obstacle.distB ?? 0) : 0);
        rawLeft = bounds.left - columnLeft - (obstacle.distL ?? 0);
        rawRight = bounds.right - columnLeft + (obstacle.distR ?? 0);
    }

    return {
        vertical: Math.max(0, Math.min(maxBottom, rawBottom) - Math.max(minTop, rawTop)),
        horizontal: Math.max(0, Math.min(columnWidth, rawRight) - Math.max(0, rawLeft)),
    };
}

// Repeating header/footer side wraps that leave no space for even one standard line from
// the probed line position act as full-page background frames rather than flow-blocking banners.
function _filterFullPageBackgroundSideWraps(
    sideWrapObstacles: readonly IWrapDrawingOverlayEntry[],
    lineHeight: number,
    columnLeft: number,
    columnWidth: number,
    availableHeight: number,
    probeTop = 0,
    includeDirectFullColumnFallback = false
): IWrapDrawingOverlayEntry[] {
    const defaultLineHeight = ptToPixel(DEFAULT_STYLES.fs);
    const advanceProbeHeight = lineHeight > 0 ? lineHeight : defaultLineHeight;
    const minRemainingHeight = lineHeight > 0 ? Math.min(lineHeight, defaultLineHeight) : defaultLineHeight;
    const normalizedProbeTop = Math.max(0, probeTop);
    if (
        columnWidth <= 0
        || advanceProbeHeight <= 0
        || minRemainingHeight <= 0
        || sideWrapObstacles.length === 0
        || !Number.isFinite(availableHeight)
        || availableHeight <= 0
    ) {
        return [...sideWrapObstacles];
    }

    const isFullPageFrame = (obstacles: readonly IWrapDrawingOverlayEntry[]): boolean => {
        let clearedTop = _advanceLineTopPastFullColumnWraps(
            obstacles,
            advanceProbeHeight,
            normalizedProbeTop,
            columnLeft,
            columnWidth
        );
        if (includeDirectFullColumnFallback) {
            for (const obstacle of obstacles) {
                const directBlockingTop = _getLineTopWithFullColumnWrap(
                    obstacle,
                    advanceProbeHeight,
                    normalizedProbeTop,
                    columnLeft,
                    columnWidth
                );
                if (directBlockingTop !== undefined && directBlockingTop > clearedTop) {
                    clearedTop = directBlockingTop;
                }
            }
        }
        return clearedTop > normalizedProbeTop && clearedTop + minRemainingHeight > availableHeight;
    };

    let usableSideWraps = sideWrapObstacles.filter((obstacle) => !isFullPageFrame([obstacle]));
    let spanCache: Map<IWrapDrawingOverlayEntry, { vertical: number; horizontal: number }> | undefined;
    const getSpan = (entry: IWrapDrawingOverlayEntry) => {
        spanCache ??= new Map();
        let span = spanCache.get(entry);
        if (span == null) {
            span = _getClippedObstacleSpan(entry, normalizedProbeTop, availableHeight, columnLeft, columnWidth);
            spanCache.set(entry, span);
        }
        return span;
    };

    // Peel minimal full-page background subsets until the remaining side wraps no longer block
    // the entire container. Unique covers shrink identically in any order; among equal vertical
    // spans, dropping wider spans first avoids cross-pairing overlapping wide halves and stranding
    // narrower complementary pieces, while testing shorter vertical spans first preserves banners.
    while (usableSideWraps.length > 1 && isFullPageFrame(usableSideWraps)) {
        if (usableSideWraps.length === 2) {
            return [];
        }
        const orderedCandidates = [...usableSideWraps].sort((a, b) => {
            const spanA = getSpan(a);
            const spanB = getSpan(b);
            if (spanA.vertical !== spanB.vertical) {
                return spanA.vertical - spanB.vertical;
            }
            if (spanA.horizontal !== spanB.horizontal) {
                return spanB.horizontal - spanA.horizontal;
            }
            if (a.drawingId !== b.drawingId) {
                return a.drawingId < b.drawingId ? -1 : 1;
            }
            return 0;
        });

        let minimalFrame = [...usableSideWraps];
        for (const candidate of orderedCandidates) {
            const withoutCandidate = minimalFrame.filter((entry) => entry !== candidate);
            if (withoutCandidate.length > 1 && isFullPageFrame(withoutCandidate)) {
                minimalFrame = withoutCandidate;
            }
        }
        const backgroundMembers = new Set(minimalFrame);
        usableSideWraps = usableSideWraps.filter((entry) => !backgroundMembers.has(entry));
    }

    return usableSideWraps;
}

function _getEffectiveHeaderFooterObstacles(
    page: IDocumentSkeletonPage,
    headerPage: Nullable<IDocumentSkeletonPage>,
    footerPage: Nullable<IDocumentSkeletonPage>,
    lineHeight: number,
    columnLeft: number,
    columnWidth: number
): {
    topBottomObstacles: IWrapDrawingOverlayEntry[];
    usableSideWraps: IWrapDrawingOverlayEntry[];
} {
    const topBottomObstacles: IWrapDrawingOverlayEntry[] = [];
    const sideWrapObstacles: IWrapDrawingOverlayEntry[] = [];

    const collect = (segmentPage: Nullable<IDocumentSkeletonPage>, isHeader: boolean) => {
        if (!segmentPage?.skeDrawings) {
            return;
        }
        segmentPage.skeDrawings.forEach((drawing) => {
            const obstacle = _projectHeaderFooterDrawingEntry(drawing, segmentPage, page, isHeader);
            if (obstacle.layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM) {
                topBottomObstacles.push(obstacle);
            } else {
                sideWrapObstacles.push(obstacle);
            }
        });
    };

    collect(headerPage, true);
    collect(footerPage, false);

    return {
        topBottomObstacles,
        usableSideWraps: _filterFullPageBackgroundSideWraps(
            sideWrapObstacles,
            lineHeight,
            columnLeft,
            columnWidth,
            _getPageAvailableHeight(page)
        ),
    };
}

function _collectLocalPageDrawings(
    page: IDocumentSkeletonPage,
    trialOverlay?: IWrapDrawingOverlay,
    excludeDrawingIds?: ReadonlySet<string>
): IWrapDrawingOverlayEntry[] {
    const result: IWrapDrawingOverlayEntry[] = [];
    const visitedIds = trialOverlay != null ? new Set<string>() : undefined;
    if (page.skeDrawings) {
        page.skeDrawings.forEach((drawing, key) => {
            const candidate = trialOverlay?.get(key) ?? trialOverlay?.get(drawing.drawingId);
            if (visitedIds != null) {
                visitedIds.add(key);
                visitedIds.add(drawing.drawingId);
            }
            if (excludeDrawingIds?.has(key) || excludeDrawingIds?.has(drawing.drawingId)) {
                return;
            }
            if (candidate != null) {
                result.push(candidate);
                return;
            }
            result.push(_toWrapDrawingEntry(drawing, drawing.aTop, drawing.wrapPolygonTopOffset));
        });
    }
    if (trialOverlay != null) {
        trialOverlay.forEach((candidate) => {
            if (visitedIds!.has(candidate.drawingId) || excludeDrawingIds?.has(candidate.drawingId)) {
                return;
            }
            visitedIds!.add(candidate.drawingId);
            result.push(candidate);
        });
    }
    return result;
}

function _getEffectiveLocalDrawingObstacles(
    page: IDocumentSkeletonPage,
    lineHeight: number,
    absoluteLineTop: number,
    columnLeft: number,
    columnWidth: number,
    trialOverlay?: IWrapDrawingOverlay,
    excludeDrawingIds?: ReadonlySet<string>
): {
    topBottomObstacles: IWrapDrawingOverlayEntry[];
    usableSideWraps: IWrapDrawingOverlayEntry[];
} {
    const topBottomObstacles: IWrapDrawingOverlayEntry[] = [];
    const sideWrapObstacles: IWrapDrawingOverlayEntry[] = [];

    for (const obstacle of _collectLocalPageDrawings(page, trialOverlay, excludeDrawingIds)) {
        if (obstacle.layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM) {
            topBottomObstacles.push(obstacle);
        } else {
            sideWrapObstacles.push(obstacle);
        }
    }

    const usableSideWraps = _isHeaderFooterPage(page)
        ? _filterFullPageBackgroundSideWraps(
            sideWrapObstacles,
            lineHeight,
            columnLeft,
            columnWidth,
            _getPageAvailableHeight(page),
            absoluteLineTop,
            true
        )
        : sideWrapObstacles;

    return { topBottomObstacles, usableSideWraps };
}

function _createTableWrapEntry(table: IDocumentSkeletonTable): ITableWrapEntry {
    return {
        box: {
            left: table.left,
            top: table.top,
            width: table.width,
            height: table.height,
        },
        textWrap: table.tableSource.textWrap,
        bounds: getTableWrapBounds(table),
    };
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
    excludeDrawingIds?: ReadonlySet<string>,
    trialOverlay?: IWrapDrawingOverlay
) {
    const absoluteLineTop = sectionTop + lineTop;
    let maxTop = absoluteLineTop;

    const {
        topBottomObstacles: headerFooterTopBottomObstacles,
        usableSideWraps: usableHeaderFooterSideWraps,
    } = _getEffectiveHeaderFooterObstacles(
        page,
        headerPage,
        footerPage,
        lineHeight,
        columnLeft,
        columnWidth
    );

    const {
        topBottomObstacles: localTopBottomObstacles,
        usableSideWraps: usableLocalSideWraps,
    } = _getEffectiveLocalDrawingObstacles(
        page,
        lineHeight,
        absoluteLineTop,
        columnLeft,
        columnWidth,
        trialOverlay,
        excludeDrawingIds
    );

    for (const obstacle of headerFooterTopBottomObstacles) {
        const nextTop = _getLineTopWidthWrapTopBottom(
            obstacle,
            lineHeight + paragraphAfterSpacing,
            absoluteLineTop,
            columnLeft,
            columnWidth
        );
        if (nextTop) {
            maxTop = Math.max(maxTop, nextTop);
        }
    }

    for (const obstacle of localTopBottomObstacles) {
        const nextTop = _getLineTopWidthWrapTopBottom(
            obstacle,
            lineHeight + paragraphAfterSpacing,
            absoluteLineTop,
            columnLeft,
            columnWidth
        );
        if (nextTop) {
            maxTop = Math.max(maxTop, nextTop);
        }
    }

    for (const obstacle of usableLocalSideWraps) {
        const blockingWrapTop = _getLineTopWithFullColumnWrap(
            obstacle,
            lineHeight,
            absoluteLineTop,
            columnLeft,
            columnWidth
        );
        if (blockingWrapTop) {
            maxTop = Math.max(maxTop, blockingWrapTop);
        }
    }

    const combinedWrapObstacles: IWrapDrawingOverlayEntry[] = [
        ...headerFooterTopBottomObstacles,
        ...usableHeaderFooterSideWraps,
        ...localTopBottomObstacles,
        ...usableLocalSideWraps,
    ];
    const flowBlockingTables: ITableWrapEntry[] = [];
    const wrapTables: ITableWrapEntry[] = [];
    if (page.skeTables) {
        page.skeTables.forEach((table) => {
            const entry = _createTableWrapEntry(table);
            if (
                entry.textWrap === TableTextWrapType.NONE ||
                (
                    entry.textWrap === TableTextWrapType.WRAP &&
                    columnWidth > 0 &&
                    entry.bounds.left <= columnLeft &&
                    entry.bounds.right >= columnLeft + columnWidth
                )
            ) {
                flowBlockingTables.push(entry);
            }
            if (columnWidth > 0 && entry.textWrap === TableTextWrapType.WRAP) {
                wrapTables.push(entry);
            }
        });
    }

    // Converge wraps and flow-blocking/wrapped tables together so advancing past one obstacle
    // re-checks obstacles encountered at the new vertical position.
    const maxConvergencePasses = _getDrawingWrapPassLimit(combinedWrapObstacles, wrapTables.length)
        + flowBlockingTables.length
        + 1;
    for (let pass = 0; pass < maxConvergencePasses; pass++) {
        const previousTop = maxTop;

        if (combinedWrapObstacles.length > 0 || wrapTables.length > 0) {
            maxTop = _advanceLineTopPastFullColumnWraps(
                combinedWrapObstacles,
                lineHeight,
                maxTop,
                columnLeft,
                columnWidth,
                lineHeight + paragraphAfterSpacing,
                wrapTables,
                minimumTableWrapWidth
            );
        }

        for (const table of flowBlockingTables) {
            const top = _getLineTopWidthWrapNone(table.box, lineHeight, maxTop, columnLeft, columnWidth);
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

function _getTableWrapSplitFromBounds(
    bounds: ReturnType<typeof getTableWrapBounds>,
    lineTop: number,
    lineHeight: number,
    columnLeft: number,
    columnWidth: number,
    minimumWidth: number
) {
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

function _getRotatedEffectBounds(
    angle: number,
    left: number,
    width: number,
    top: number,
    height: number,
    effectExtent?: Readonly<NonNullable<IDocDrawingBase['effectExtent']>>
) {
    const bounds = getBoundingBox(angle, left, width, top, height);
    const baseLeft = bounds.left ?? left;
    const baseTop = bounds.top ?? top;
    const baseWidth = bounds.width ?? width;
    const baseHeight = bounds.height ?? height;
    const extentLeft = effectExtent?.left ?? 0;
    const extentRight = effectExtent?.right ?? 0;
    const extentTop = effectExtent?.top ?? 0;
    const extentBottom = effectExtent?.bottom ?? 0;
    return {
        left: baseLeft - extentLeft,
        right: baseLeft + baseWidth + extentRight,
        top: baseTop - extentTop,
        bottom: baseTop + baseHeight + extentBottom,
        width: baseWidth + extentLeft + extentRight,
        height: baseHeight + extentTop + extentBottom,
    };
}

function _getDrawingWrapBounds(drawing: IWrapDrawingOverlayEntry) {
    const { angle = 0, aLeft, width, aTop, height, effectExtent } = drawing;
    return _getRotatedEffectBounds(angle, aLeft, width, aTop, height, effectExtent);
}

function _getDrawingWrapClearBottom(
    drawing: IWrapDrawingOverlayEntry,
    currentTop: number,
    columnLeft: number,
    columnWidth: number
): number {
    const { aTop, height, aLeft, width, angle = 0, layoutType, distB = 0 } = drawing;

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
        return bounds.bottom + distB;
    }

    if (angle !== 0) {
        const boundingBox = getBoundingBox(angle, aLeft - columnLeft, width, aTop, height);
        return (boundingBox.top ?? aTop) + (boundingBox.height ?? height);
    }

    return aTop + height;
}

function _getLineTopWithFullColumnWrap(
    drawing: IWrapDrawingOverlayEntry,
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number
) {
    if (columnWidth <= 0) {
        return;
    }

    const { aTop, height, aLeft, width, angle = 0, layoutType, distL = 0, distT = 0, distB = 0, distR = 0, wrapText } = drawing;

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

// Each axis-aligned obstacle clears in 1 pass; each polygon edge can add up to 3 scanline step boundaries.
function _getDrawingWrapPassLimit(obstacles: readonly IWrapDrawingOverlayEntry[], wrapTableCount = 0): number {
    return obstacles.reduce(
        (sum, obstacle) => sum + (obstacle.layoutType === PositionedObjectLayoutType.WRAP_POLYGON
            ? ((obstacle.lineTo?.length ?? 0) + 1) * 3 + 2
            : 1),
        wrapTableCount
    );
}

function _advanceLineTopPastFullColumnWraps(
    obstacles: readonly IWrapDrawingOverlayEntry[],
    lineHeight: number,
    initialTop: number,
    columnLeft: number,
    columnWidth: number,
    wrapTopBottomLineHeight?: number,
    wrapTables: readonly ITableWrapEntry[] = [],
    minimumTableWrapWidth = 0
): number {
    let maxTop = initialTop;
    const maxPasses = _getDrawingWrapPassLimit(obstacles, wrapTables.length);
    for (let pass = 0; pass < maxPasses; pass++) {
        if (wrapTopBottomLineHeight !== undefined) {
            let nextTopBottom = maxTop;
            for (const obstacle of obstacles) {
                const top = _getLineTopWidthWrapTopBottom(
                    obstacle,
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
        for (const obstacle of obstacles) {
            const split = _calculateSplit(obstacle, lineHeight, maxTop, columnLeft, columnWidth);
            if (!split) {
                continue;
            }
            const bottom = _getDrawingWrapClearBottom(obstacle, maxTop, columnLeft, columnWidth);
            if (bottom > maxTop) {
                activeSplits.push({ ...split, bottom });
            }
        }
        for (const table of wrapTables) {
            const split = _getTableWrapSplitFromBounds(
                table.bounds,
                maxTop,
                lineHeight,
                columnLeft,
                columnWidth,
                minimumTableWrapWidth
            );
            if (!split) {
                continue;
            }
            if (table.bounds.bottom > maxTop) {
                activeSplits.push({ ...split, bottom: table.bounds.bottom });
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
    table: Readonly<Pick<IDocumentSkeletonTable, 'left' | 'top' | 'width' | 'height'>>,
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
    drawing: IWrapDrawingOverlayEntry,
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number
) {
    const { layoutType, distT = 0, distB = 0 } = drawing;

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
    const bottom = bounds.bottom + distB;
    if (lineHeight > 0 ? (bottom <= lineTop || top >= lineHeight + lineTop) : (bottom < lineTop || top > lineTop)) {
        return;
    }
    return bottom;
}

function _calculateDividesByDrawings(
    page: IDocumentSkeletonPage,
    headerPage: Nullable<IDocumentSkeletonPage>,
    footerPage: Nullable<IDocumentSkeletonPage>,
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number,
    paddingLeft: number,
    paddingRight: number,
    minimumTableWrapWidth: number,
    traditionalLayout: boolean,
    trialOverlay?: IWrapDrawingOverlay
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

    const { usableSideWraps: usableHeaderFooterSideWraps } = _getEffectiveHeaderFooterObstacles(
        page,
        headerPage,
        footerPage,
        lineHeight,
        columnLeft,
        columnWidth
    );
    const { usableSideWraps: usableLocalSideWraps } = _getEffectiveLocalDrawingObstacles(
        page,
        lineHeight,
        lineTop,
        columnLeft,
        columnWidth,
        trialOverlay
    );

    for (const obstacle of usableHeaderFooterSideWraps) {
        const split = _calculateSplit(obstacle, lineHeight, lineTop, columnLeft, columnWidth);
        if (split != null) {
            drawingsMix.push(split);
        }
    }

    for (const obstacle of usableLocalSideWraps) {
        const split = _calculateSplit(obstacle, lineHeight, lineTop, columnLeft, columnWidth);
        if (split != null) {
            drawingsMix.push(split);
        }
    }

    if (page.skeTables) {
        page.skeTables.forEach((table) => {
            if (table.tableSource.textWrap !== TableTextWrapType.WRAP) {
                return;
            }
            const split = _getTableWrapSplitFromBounds(
                getTableWrapBounds(table),
                lineTop,
                lineHeight,
                columnLeft,
                columnWidth,
                minimumTableWrapWidth
            );
            if (split != null) {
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

export function getFloatObjectWrapBounds(
    floatObject: Pick<IFloatObject, 'top' | 'left' | 'width' | 'height' | 'angle' | 'effectExtent' | 'distT' | 'distB' | 'distL' | 'distR'>
) {
    const { top: oTop, height: oHeight, left: oLeft, width: oWidth, angle = 0 } = floatObject;
    const bounds = _getRotatedEffectBounds(angle, oLeft, oWidth, oTop, oHeight, floatObject.effectExtent);
    return {
        top: bounds.top - (floatObject.distT ?? 0),
        bottom: bounds.bottom + (floatObject.distB ?? 0),
        left: bounds.left - (floatObject.distL ?? 0),
        right: bounds.right + (floatObject.distR ?? 0),
    };
}

export function collisionDetection(
    floatObject: IFloatObject,
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number
) {
    const bounds = getFloatObjectWrapBounds(floatObject);

    if (bounds.bottom < lineTop || bounds.top > lineHeight + lineTop) {
        return false;
    }

    if (bounds.right < columnLeft || bounds.left > columnLeft + columnWidth) {
        return false;
    }

    return true;
}

function _getWrapPolygonPoints(
    angle: number | undefined,
    start: readonly number[] | undefined,
    lineTo: readonly (readonly number[])[] | undefined,
    columnLeft: number
): Vector2[] | undefined {
    if (lineTo == null) {
        return;
    }
    const rotation = !angle ? undefined : new Transform().rotate(angle);
    return [start ?? [0, 0], ...lineTo].map(([x, y]) => {
        const point = new Vector2(x - columnLeft, y);
        return rotation?.applyPoint(point) ?? point;
    });
}

function _getPositionedWrapPolygonPoints(
    drawing: IWrapDrawingOverlayEntry,
    columnLeft: number
): Vector2[] | undefined {
    const points = _getWrapPolygonPoints(drawing.angle, drawing.start, drawing.lineTo, columnLeft);
    if (points == null) {
        return;
    }
    const topOffset = drawing.wrapPolygonTopOffset ?? 0;
    return topOffset === 0 ? points : points.map((point) => new Vector2(point.x, point.y + topOffset));
}

export function getDrawingWrapPolygonPoints(drawing: IDocumentSkeletonDrawing, columnLeft: number): Vector2[] | undefined {
    const { angle = 0, drawingOrigin: { start = [0, 0], lineTo } } = drawing;
    return _getWrapPolygonPoints(angle, start, lineTo, columnLeft);
}

function _calculateSplit(
    drawing: IWrapDrawingOverlayEntry,
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number
): Nullable<IDrawingsSplit> {
    const { aTop, height, aLeft, width, angle = 0, layoutType } = drawing;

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

    const { distL = 0, distT = 0, distB = 0, distR = 0, wrapText } = drawing;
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
function translateHeaderFooterDrawingTop(
    prevATop: number,
    segmentPage: IDocumentSkeletonPage,
    page: IDocumentSkeletonPage,
    isHeader = true
): number {
    if (isHeader) {
        return prevATop + segmentPage.marginTop - page.marginTop;
    }
    const footerOriginTop = page.pageHeight - (segmentPage.height ?? 0) - (segmentPage.marginBottom ?? 0);
    return prevATop + footerOriginTop - page.marginTop;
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

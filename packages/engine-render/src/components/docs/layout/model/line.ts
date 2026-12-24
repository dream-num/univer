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
import { BaselineOffset, BooleanNumber, PositionedObjectLayoutType, TableTextWrapType, WrapTextType } from '@univerjs/core';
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
import { Path2 } from '../../../../basics/path2';
import { Transform } from '../../../../basics/transform';
import { Vector2 } from '../../../../basics/vector2';
import { isTraditionalDocumentCompatibility } from '../../document-compatibility';
import { FloatObjectType } from '../tools';

// Word reserves at least 18pt for text beside a floating table. Narrower gaps
// move the line below the table, including empty paragraphs.
export const TRADITIONAL_TABLE_WRAP_MIN_WIDTH = 24;

export interface IDrawingsSplit {
    left: number;
    width: number;
}

export interface IObstacleSource {
    readonly segmentId: string;
    readonly origin: 'local' | 'header' | 'footer';
    readonly baseId: string;
    readonly instanceId: string;
}

export type WrapDrawingGeometry = Readonly<Pick<
    IDocumentSkeletonDrawing,
    'aLeft' | 'aTop' | 'width' | 'height' | 'angle'
>>;

export type WrapDrawingSpec = Readonly<Pick<
    IDocDrawingBase,
    'layoutType' | 'wrapText' | 'behindDoc' | 'distT' | 'distB' | 'distL' | 'distR' | 'effectExtent' | 'start' | 'lineTo'
>>;

export type IWrapObstacle =
    | {
        readonly type: FloatObjectType.IMAGE;
        readonly source: IObstacleSource;
        readonly geometry: WrapDrawingGeometry;
        readonly wrap: WrapDrawingSpec;
    }
    | {
        readonly type: FloatObjectType.TABLE;
        readonly source: IObstacleSource;
        readonly box: Readonly<Pick<IDocumentSkeletonTable, 'left' | 'top' | 'width' | 'height'>>;
        readonly textWrap: IDocumentSkeletonTable['tableSource']['textWrap'];
        readonly bounds: Readonly<ReturnType<typeof getTableWrapBounds>>;
    };

export interface IWrapObstacleSet {
    forEach(visit: (obstacle: IWrapObstacle) => void): void;
}

export interface ILineBandBase {
    readonly contentTop: number;
    readonly height: number;
    readonly columnLeft: number;
    readonly columnWidth: number;
}

export interface IFlowLineBand extends ILineBandBase {
    readonly paragraphAfterSpacing: number;
    readonly paddingLeft: number;
    readonly paddingRight: number;
    readonly minimumTableWrapWidth: number;
    readonly traditionalLayout: boolean;
}

export type WrapQueryInput =
    | { readonly kind: 'advance' | 'divide'; readonly band: IFlowLineBand };

export type IWrapSlice = Readonly<{
    source: IObstacleSource;
    type: FloatObjectType;
} & (
    | { kind: 'advance'; nextAdvanceTop: number }
    | { kind: 'split'; blocked: readonly Readonly<IDrawingsSplit>[] }
)>;

enum WrapTextRuler {
    BOTH,
    LEFT,
    RIGHT,
}

enum AxisType {
    X,
    Y,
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
            createPageWrapObstacleSet(page, headerPage, footerPage),
            {
                contentTop: sectionTop + lineTop,
                height: lineHeight,
                columnLeft,
                columnWidth,
                paragraphAfterSpacing: 0,
                paddingLeft,
                paddingRight,
                minimumTableWrapWidth: traditionalLayout ? TRADITIONAL_TABLE_WRAP_MIN_WIDTH : 0,
                traditionalLayout,
            }
        );

    for (const divide of lineSke.divides) {
        divide.parent = lineSke;
    }

    return lineSke;
}

export function createPageWrapObstacleSet(
    page: IDocumentSkeletonPage,
    headerPage?: Nullable<IDocumentSkeletonPage>,
    footerPage?: Nullable<IDocumentSkeletonPage>
): IWrapObstacleSet {
    return {
        forEach(visit) {
            if (headerPage && headerPage.skeDrawings) {
                headerPage.skeDrawings.forEach((drawing, key) => {
                    visit(_createDrawingWrapObstacle(
                        drawing,
                        {
                            segmentId: headerPage.segmentId,
                            origin: 'header',
                            baseId: drawing.drawingId,
                            instanceId: key,
                        },
                        translateHeaderFooterDrawingTop(drawing.aTop, headerPage, page, true)
                    ));
                });
            }

            if (footerPage && footerPage.skeDrawings) {
                footerPage.skeDrawings.forEach((drawing, key) => {
                    visit(_createDrawingWrapObstacle(
                        drawing,
                        {
                            segmentId: footerPage.segmentId,
                            origin: 'footer',
                            baseId: drawing.drawingId,
                            instanceId: key,
                        },
                        translateHeaderFooterDrawingTop(drawing.aTop, footerPage, page, false)
                    ));
                });
            }

            if (page.skeDrawings) {
                page.skeDrawings.forEach((drawing, key) => {
                    visit(_createDrawingWrapObstacle(
                        drawing,
                        {
                            segmentId: page.segmentId,
                            origin: 'local',
                            baseId: drawing.drawingId,
                            instanceId: key,
                        },
                        drawing.aTop
                    ));
                });
            }

            if (page.skeTables) {
                page.skeTables.forEach((table, tableId) => {
                    visit({
                        type: FloatObjectType.TABLE,
                        source: {
                            segmentId: page.segmentId,
                            origin: 'local',
                            baseId: table.tableSource?.tableId ?? table.tableId,
                            instanceId: tableId,
                        },
                        box: {
                            left: table.left,
                            top: table.top,
                            width: table.width,
                            height: table.height,
                        },
                        textWrap: table.tableSource.textWrap,
                        bounds: getTableWrapBounds(table),
                    });
                });
            }
        },
    };
}

function _createDrawingWrapObstacle(
    drawing: IDocumentSkeletonDrawing,
    source: IObstacleSource,
    aTop: number
): IWrapObstacle {
    const { drawingOrigin } = drawing;
    return {
        type: FloatObjectType.IMAGE,
        source,
        geometry: {
            aLeft: drawing.aLeft,
            aTop,
            width: drawing.width,
            height: drawing.height,
            angle: drawing.angle,
        },
        wrap: drawingOrigin,
    };
}

export function visitWrapBandSlices(
    obstacles: IWrapObstacleSet,
    query: WrapQueryInput,
    visit: (slice: IWrapSlice) => void
): void {
    const { band } = query;

    if (query.kind === 'advance') {
        obstacles.forEach((obstacle) => {
            const nextAdvanceTop = _queryObstacleAdvanceTop(obstacle, band);
            if (nextAdvanceTop != null) {
                visit({
                    source: obstacle.source,
                    type: obstacle.type,
                    kind: 'advance',
                    nextAdvanceTop,
                });
            }
        });
        return;
    }

    obstacles.forEach((obstacle) => {
        const split = _queryObstacleSplit(obstacle, band);
        if (split != null) {
            visit({
                source: obstacle.source,
                type: obstacle.type,
                kind: 'split',
                blocked: [split],
            });
        }
    });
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
    paragraphAfterSpacing: number = 0
) {
    const absoluteLineTop = sectionTop + lineTop;
    let maxTop = absoluteLineTop;
    const obstacles = createPageWrapObstacleSet(page, headerPage, footerPage);
    const band: IFlowLineBand = {
        contentTop: absoluteLineTop,
        height: lineHeight,
        columnLeft,
        columnWidth,
        paragraphAfterSpacing,
        paddingLeft: 0,
        paddingRight: 0,
        minimumTableWrapWidth,
        traditionalLayout: false,
    };

    visitWrapBandSlices(obstacles, { kind: 'advance', band }, (slice) => {
        if (slice.kind === 'advance' && slice.nextAdvanceTop) {
            maxTop = Math.max(maxTop, slice.nextAdvanceTop);
        }
    });

    // A later table can occupy the line reached after clearing an earlier one.
    if (columnWidth > 0 && page.skeTables && page.skeTables.size > 0) {
        const wrapTables: Array<ReturnType<typeof getTableWrapBounds>> = [];
        page.skeTables.forEach((table) => {
            if (table.tableSource.textWrap === TableTextWrapType.WRAP) {
                wrapTables.push(getTableWrapBounds(table));
            }
        });
        if (wrapTables.length > 0) {
            for (let pass = 0; pass < page.skeTables.size; pass++) {
                const previousTop = maxTop;
                for (const bounds of wrapTables) {
                    const split = _getTableWrapSplitFromBounds(
                        bounds,
                        maxTop,
                        lineHeight,
                        columnLeft,
                        columnWidth,
                        minimumTableWrapWidth
                    );
                    if (split && split.left <= 0 && split.left + split.width >= columnWidth) {
                        maxTop = Math.max(maxTop, bounds.bottom);
                    }
                }
                if (maxTop === previousTop) {
                    break;
                }
            }
        }
    }

    return maxTop - sectionTop;
}

function _queryObstacleAdvanceTop(obstacle: IWrapObstacle, band: IFlowLineBand): number | undefined {
    const { contentTop, height, columnLeft, columnWidth, paragraphAfterSpacing } = band;
    if (obstacle.type === FloatObjectType.IMAGE) {
        let nextTop = _getLineTopWidthWrapTopBottom(
            obstacle.geometry,
            obstacle.wrap,
            height + paragraphAfterSpacing,
            contentTop,
            columnLeft,
            columnWidth
        );
        if (obstacle.source.origin === 'local') {
            const blockingWrapTop = _getLineTopWithFullColumnWrap(
                obstacle.geometry,
                obstacle.wrap,
                height,
                contentTop,
                columnLeft,
                columnWidth
            );
            if (blockingWrapTop) {
                nextTop = nextTop == null ? blockingWrapTop : Math.max(nextTop, blockingWrapTop);
            }
        }
        return nextTop;
    }

    const isFlowBlockingTable = obstacle.textWrap === TableTextWrapType.NONE ||
        (
            obstacle.textWrap === TableTextWrapType.WRAP &&
            columnWidth > 0 &&
            obstacle.bounds.left <= columnLeft &&
            obstacle.bounds.right >= columnLeft + columnWidth
        );
    if (!isFlowBlockingTable) {
        return undefined;
    }
    return _getLineTopWidthWrapNone(obstacle.box, height, contentTop, columnLeft, columnWidth);
}

function _queryObstacleSplit(obstacle: IWrapObstacle, band: IFlowLineBand): Nullable<IDrawingsSplit> {
    const { contentTop, height, columnLeft, columnWidth, minimumTableWrapWidth } = band;
    if (obstacle.type === FloatObjectType.IMAGE) {
        if (
            obstacle.source.origin === 'local' &&
            (
                obstacle.wrap.layoutType === PositionedObjectLayoutType.INLINE ||
                obstacle.wrap.layoutType === PositionedObjectLayoutType.WRAP_NONE
            )
        ) {
            return undefined;
        }
        return _calculateSplit(obstacle.geometry, obstacle.wrap, height, contentTop, columnLeft, columnWidth);
    }

    if (obstacle.textWrap !== TableTextWrapType.WRAP) {
        return undefined;
    }
    return _getTableWrapSplitFromBounds(
        obstacle.bounds,
        contentTop,
        height,
        columnLeft,
        columnWidth,
        minimumTableWrapWidth
    );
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
    bounds: Readonly<ReturnType<typeof getTableWrapBounds>>,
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
    effectExtent?: IDocDrawingBase['effectExtent']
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

function _getDrawingWrapBounds(geometry: WrapDrawingGeometry, wrap: WrapDrawingSpec) {
    const { angle = 0, aLeft, width, aTop, height } = geometry;
    return _getRotatedEffectBounds(angle, aLeft, width, aTop, height, wrap.effectExtent);
}

function _getLineTopWithFullColumnWrap(
    geometry: WrapDrawingGeometry,
    wrap: WrapDrawingSpec,
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number
) {
    if (columnWidth <= 0) {
        return;
    }

    const { aTop, height, aLeft, width, angle = 0 } = geometry;
    const { layoutType, distL = 0, distT = 0, distB = 0, distR = 0, wrapText } = wrap;

    if (
        layoutType === PositionedObjectLayoutType.INLINE ||
        layoutType === PositionedObjectLayoutType.WRAP_NONE ||
        layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM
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
        const bounds = _getDrawingWrapBounds(geometry, wrap);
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

    if (!split) {
        return;
    }

    if (split.left > 0 || split.left + split.width < columnWidth) {
        return;
    }

    return bottom;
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
    geometry: WrapDrawingGeometry,
    wrap: WrapDrawingSpec,
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number
) {
    const { layoutType, distT = 0, distB = 0 } = wrap;

    if (layoutType !== PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM) {
        return;
    }

    const bounds = _getDrawingWrapBounds(geometry, wrap);
    if (columnWidth > 0) {
        const drawingLeft = bounds.left;
        const drawingRight = drawingLeft + bounds.width;
        if (drawingRight <= columnLeft || drawingLeft >= columnLeft + columnWidth) {
            return;
        }
    }

    const top = bounds.top - distT;
    const bottom = bounds.top + bounds.height + distB;
    if (bottom < lineTop || top > lineHeight + lineTop) {
        return;
    }
    return bottom;
}

function _calculateDividesByDrawings(
    obstacles: IWrapObstacleSet,
    band: IFlowLineBand
): IDocumentSkeletonDivide[] {
    const { columnWidth, paddingLeft, paddingRight, traditionalLayout } = band;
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

    visitWrapBandSlices(obstacles, { kind: 'divide', band }, (slice) => {
        if (slice.kind === 'split') {
            for (const split of slice.blocked) {
                drawingsMix.push({ left: split.left, width: split.width });
            }
        }
    });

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
    const bounds = _getRotatedEffectBounds(angle, oLeft, oWidth, oTop, oHeight, floatObject.effectExtent);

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
    const effectiveAngle = angle ?? 0;
    const startPoint = start ?? [0, 0];
    const rotation = effectiveAngle === 0 ? undefined : new Transform().rotate(effectiveAngle);
    return [startPoint, ...lineTo].map(([x, y]) => {
        const point = new Vector2(x - columnLeft, y);
        return rotation?.applyPoint(point) ?? point;
    });
}

export function getDrawingWrapPolygonPoints(drawing: IDocumentSkeletonDrawing, columnLeft: number): Vector2[] | undefined {
    const { angle = 0, drawingOrigin: { start = [0, 0], lineTo } } = drawing;
    return _getWrapPolygonPoints(angle, start, lineTo, columnLeft);
}

function _calculateSplit(
    geometry: WrapDrawingGeometry,
    wrap: WrapDrawingSpec,
    lineHeight: number,
    lineTop: number,
    columnLeft: number,
    columnWidth: number
): Nullable<IDrawingsSplit> {
    const { aTop, height, aLeft, width, angle = 0 } = geometry;
    const { layoutType } = wrap;

    if (
        layoutType === PositionedObjectLayoutType.WRAP_NONE ||
        layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM
    ) {
        return;
    }

    if (layoutType === PositionedObjectLayoutType.WRAP_POLYGON) {
        const points = _getWrapPolygonPoints(angle, wrap.start, wrap.lineTo, columnLeft);
        return points == null ? undefined : __getCrossPoint(points, lineTop, lineHeight, columnWidth);
    }

    const { distL = 0, distT = 0, distB = 0, distR = 0, wrapText } = wrap;
    const dist = { distL, distT, distB, distR };

    if (layoutType === PositionedObjectLayoutType.WRAP_SQUARE) {
        const bounds = _getDrawingWrapBounds(geometry, wrap);
        return __getSplitWidthNoAngle(bounds.top, bounds.height, bounds.left - columnLeft, bounds.width, lineTop, lineHeight, columnWidth, dist, layoutType, wrapText);
    }

    if (angle === 0) {
        // No rotation case, wrapSquare | wrapThrough | wrapTight
        return __getSplitWidthNoAngle(aTop, height, aLeft - columnLeft, width, lineTop, lineHeight, columnWidth, dist, layoutType, wrapText);
    }

    // In rotation case, consider the maximum area obtained by the first/last position of the line and the rotated drawing
    const boundingBox = getBoundingBox(angle, aLeft - columnLeft, width, aTop, height);

    // wrapThrough | wrapTight
    return __getCrossPoint(boundingBox.points, lineTop, lineHeight, columnWidth);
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

function __getCrossPoint(points: Vector2[], lineTop: number, lineHeight: number, columnWidth: number) {
    const path = new Path2(points);
    const crossPointTop = path.intersection([new Vector2(0, lineTop), new Vector2(columnWidth, lineTop)]);
    const crossPointBottom = path.intersection([
        new Vector2(0, lineTop + lineHeight),
        new Vector2(columnWidth, lineTop + lineHeight),
    ]);

    if (!crossPointTop && !crossPointBottom) {
        return;
    }

    const range = ___getMaxAndMinAxis([...points, ...(crossPointTop || []), ...(crossPointBottom || [])]);
    return {
        left: range.min,
        width: range.max,
    };
}

function ___getMaxAndMinAxis(points: Vector2[], axis = AxisType.X) {
    const result = [];
    for (let i = 0; i < points.length; i++) {
        const point = points[i];
        if (axis === AxisType.X) {
            result.push(point.x);
        } else {
            result.push(point.y);
        }
    }
    return {
        max: Math.max(...result),
        min: Math.min(...result),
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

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
    ICellDataForSheetInterceptor,
    ICellWithCoord,
    IDocDrawingBase,
    ImageSourceType,
    IRange,
    IScale,
    IStyleBase,
    ITextDecoration,
    Nullable,
    ObjectMatrix,
} from '@univerjs/core';
import {
    CellValueType,
    getDisplayValueFromCell,
    HorizontalAlign,
    TextDecoration,
    Tools,
    UniverError,
    UniverErrorCode,
    WrapStrategy,
} from '@univerjs/core';
import type { IBoundRectNoAngle } from '../../../basics/vector2';
import type { UniverRenderingContext } from '../../../context';
import type { IDocumentRenderBounds } from '../../docs/doc-component';
import type { Documents } from '../../docs/document';
import type { IDrawInfo } from '../../extension';
import type { IFontCacheItem } from '../interfaces';
import type { SheetComponent } from '../sheet-component';
import type { SpreadsheetSkeleton } from '../sheet.render-skeleton';
import { FIX_ONE_PIXEL_BLUR_OFFSET } from '../../../basics/const';
import { VERTICAL_ROTATE_ANGLE } from '../../../basics/text-rotation';
import { clampRange, inViewRanges } from '../../../basics/tools';
import { Text } from '../../../shape/text';
import { SpreadsheetExtensionRegistry } from '../../extension';
import { EXPAND_SIZE_FOR_RENDER_OVERFLOW, FONT_EXTENSION_Z_INDEX, shouldRenderRowText } from '../constants';
import { SHEET_VIEWPORT_KEY } from '../interfaces';
import {
    DEFAULT_PADDING_DATA,
    FULL_WIDTH_HORIZONTAL_ALIGNMENTS,
    getDocsSkeletonPageSize,
} from '../sheet.render-skeleton';
import { calculateCellImageRect } from '../util';
import { RenderPrimitiveCache } from './render-primitive-cache';
import { SheetExtension } from './sheet-extension';

const UNIQUE_KEY = 'DefaultFontExtension';

const IMAGE_FALLBACK_SRC = 'data:image/svg+xml;base64,PHN2ZyBjbGFzcz0iaWNvbiIgdmlld0JveD0iMCAwIDEwMjQgMTAyNCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCI+PHBhdGggZD0iTTMwNC4xMjggNDU2LjE5MmM0OC42NCAwIDg4LjA2NC0zOS40MjQgODguMDY0LTg4LjA2NHMtMzkuNDI0LTg4LjA2NC04OC4wNjQtODguMDY0LTg4LjA2NCAzOS40MjQtODguMDY0IDg4LjA2NCAzOS40MjQgODguMDY0IDg4LjA2NCA4OC4wNjR6bTAtMTE2LjIyNGMxNS4zNiAwIDI4LjE2IDEyLjI4OCAyOC4xNiAyOC4xNnMtMTIuMjg4IDI4LjE2LTI4LjE2IDI4LjE2LTI4LjE2LTEyLjI4OC0yOC4xNi0yOC4xNiAxMi4yODgtMjguMTYgMjguMTYtMjguMTZ6IiBmaWxsPSIjZTZlNmU2Ii8+PHBhdGggZD0iTTg4Ny4yOTYgMTU5Ljc0NEgxMzYuNzA0Qzk2Ljc2OCAxNTkuNzQ0IDY0IDE5MiA2NCAyMzIuNDQ4djU1OS4xMDRjMCAzOS45MzYgMzIuMjU2IDcyLjcwNCA3Mi43MDQgNzIuNzA0aDE5OC4xNDRMNTAwLjIyNCA2ODguNjRsLTM2LjM1Mi0yMjIuNzIgMTYyLjMwNC0xMzAuNTYtNjEuNDQgMTQzLjg3MiA5Mi42NzIgMjE0LjAxNi0xMDUuNDcyIDE3MS4wMDhoMzM1LjM2QzkyNy4yMzIgODY0LjI1NiA5NjAgODMyIDk2MCA3OTEuNTUyVjIzMi40NDhjMC0zOS45MzYtMzIuMjU2LTcyLjcwNC03Mi43MDQtNzIuNzA0em0tMTM4Ljc1MiA3MS42OHYuNTEySDg1Ny42YzE2LjM4NCAwIDMwLjIwOCAxMy4zMTIgMzAuMjA4IDMwLjIwOHYzOTkuODcyTDY3My4yOCA0MDguMDY0bDc1LjI2NC0xNzYuNjR6TTMwNC42NCA3OTIuMDY0SDE2NS44ODhjLTE2LjM4NCAwLTMwLjIwOC0xMy4zMTItMzAuMjA4LTMwLjIwOHYtOS43MjhsMTM4Ljc1Mi0xNjQuMzUyIDEwNC45NiAxMjQuNDE2LTc0Ljc1MiA3OS44NzJ6bTgxLjkyLTM1NS44NGwzNy4zNzYgMjI4Ljg2NC0uNTEyLjUxMi0xNDIuODQ4LTE2OS45ODRjLTMuMDcyLTMuNTg0LTkuMjE2LTMuNTg0LTEyLjI4OCAwTDEzNS42OCA2NTIuOFYyNjIuMTQ0YzAtMTYuMzg0IDEzLjMxMi0zMC4yMDggMzAuMjA4LTMwLjIwOGg0NzQuNjI0TDM4Ni41NiA0MzYuMjI0em01MDEuMjQ4IDMyNS42MzJjMCAxNi44OTYtMTMuMzEyIDMwLjIwOC0yOS42OTYgMzAuMjA4SDY4MC45Nmw1Ny4zNDQtOTMuMTg0LTg3LjU1Mi0yMDIuMjQgNy4xNjgtNy42OCAyMjkuODg4IDI3Mi44OTZ6IiBmaWxsPSIjZTZlNmU2Ii8+PC9zdmc+';

function rotatedBoundingBox(width: number, height: number, angleDegrees: number) {
    const angle = angleDegrees * Math.PI / 180; // Convert angle to radians
    const rotatedWidth = Math.abs(width * Math.cos(angle)) + Math.abs(height * Math.sin(angle));
    const rotatedHeight = Math.abs(width * Math.sin(angle)) + Math.abs(height * Math.cos(angle));
    return { rotatedWidth, rotatedHeight };
}

function getResolvedRenderHorizontalAlign(fontCache: IFontCacheItem, cellData: ICellDataForSheetInterceptor): HorizontalAlign {
    if (fontCache.resolvedHorizontalAlign !== undefined) {
        return fontCache.resolvedHorizontalAlign;
    }

    const { horizontalAlign } = fontCache;
    if (horizontalAlign !== HorizontalAlign.UNSPECIFIED) {
        return horizontalAlign;
    }

    if (cellData.t === CellValueType.NUMBER || (!Tools.isDefine(cellData.t) && typeof cellData.v === 'number')) {
        return HorizontalAlign.RIGHT;
    }

    if (cellData.t === CellValueType.BOOLEAN) {
        return HorizontalAlign.CENTER;
    }

    return horizontalAlign;
}

function needsFontRenderExtensionBounds(fontCache: IFontCacheItem) {
    const extension = fontCache.cellData?.fontRenderExtension;
    return Boolean(extension?.isSkip || extension?.leftOffset || extension?.rightOffset);
}

interface IRenderFontContext {
    ctx: UniverRenderingContext;
    scale: number;
    // rowHeightAccumulation: number[];
    columnTotalWidth: number;
    // columnWidthAccumulation: number[];
    rowTotalHeight: number;
    viewRanges: IRange[];
    checkOutOfViewBound: boolean;
    diffRanges: IRange[];
    spreadsheetSkeleton: SpreadsheetSkeleton;
    overflowRectangle: Nullable<IRange>;
    /**
     * includes documentSkeleton & cellData
     */
    fontCache?: Nullable<IFontCacheItem>;

    /**
     * cell rect startY(with merge info)
     */
    startY: number;
    /**
     * cell rect endY (with merge info)
     */
    endY: number;
    /**
     * cell rect startX(with merge info)
     */
    startX: number;
    /**
     * cell rect endX (with merge info)
     */
    endX: number;
    cellInfo: ICellWithCoord;
    /** Sheet content bounds, retaining a two-physical-pixel antialiasing halo. */
    viewBound?: IBoundRectNoAngle;
    glyphClipBound?: IBoundRectNoAngle;
    scaledText: boolean;
    clipTransform?: DOMMatrix;
    /** Physical damage clip used to match incremental text with full redraws. */
    textClipBound?: IBoundRectNoAngle;
}

function isWave(decoration?: ITextDecoration): boolean {
    return !!decoration?.s && (decoration.t === TextDecoration.WAVE || decoration.t === TextDecoration.WAVY_DOUBLE || decoration.t === TextDecoration.WAVY_HEAVY);
}

function hasWave(style?: Nullable<IStyleBase>): boolean {
    return !!style && (isWave(style.ul) || isWave(style.st) || isWave(style.ol) || isWave(style.bbl));
}

export class Font extends SheetExtension {
    override readonly viewportCacheReusable = this.constructor === Font;

    override uKey = UNIQUE_KEY;
    override Z_INDEX = FONT_EXTENSION_Z_INDEX;
    private _imageFallback = new Image();
    private readonly _primitiveCache = new RenderPrimitiveCache(4096);

    override clearCache(): void {
        this._primitiveCache.clear();
    }

    override dispose(): void {
        this._imageFallback.onload = null;
        this._primitiveCache.dispose();
        super.dispose();
    }

    constructor() {
        super();
        this._imageFallback.onload = () => {
            this._imageFallback.onload = null;
            this.parent?.makeDirty(true);
        };
        this._imageFallback.src = IMAGE_FALLBACK_SRC;
    }

    getDocuments() {
        const parent = this.parent as SheetComponent;
        return parent?.getDocuments();
    }

    getNativeTextClipRepairRanges(skeleton: SpreadsheetSkeleton, canRepairGlyphs = false): IRange[] {
        const ranges: IRange[] = [];
        const repairGlyphs = canRepairGlyphs && this.constructor === Font;
        skeleton.nativeTextClipCache.forValue((row, column) => {
            if (repairGlyphs) {
                const font = skeleton.stylesCache.fontMatrix.getValue(row, column);
                // A clipped, unrotated document repairs its glyphs at the damage edge.
                // Expanding to every adjoining shrink-to-fit cell can invalidate the viewport.
                if (font?.documentSkeleton && font.shrinkScale && font.wrapStrategy === WrapStrategy.CLIP
                    && !font.vertexAngle && !font.centerAngle && !font.cellData?.fontRenderExtension
                    && !font.documentSkeleton.getViewModel().getDataModel().getDrawingsOrder()?.length) {
                    // Wavy decorations use native multi-segment paths and need the full cell clip.
                    if (!hasWave(font.style) && !font.cellData?.p?.body?.textRuns?.some((run) => hasWave(run.ts))) {
                        return;
                    }
                }
            }
            const cell = skeleton.getCellWithCoordByIndex(row, column, false);
            const range = skeleton.overflowCache.getValue(row, column)
                ?? (cell.isMerged || cell.isMergedMainCell
                    ? cell.mergeInfo
                    : {
                        startRow: row,
                        endRow: row,
                        startColumn: column,
                        endColumn: column,
                    });
            ranges.push({
                startRow: range.startRow,
                endRow: range.endRow,
                startColumn: range.startColumn,
                endColumn: range.endColumn,
            });
        });
        return ranges;
    }

    /**
     * Safely draw fallback image, checking if it's fully loaded first.
     * If not loaded, draw a simple gray rectangle as placeholder.
     */
    private _drawFallbackImage(ctx: UniverRenderingContext, x: number, y: number, width: number, height: number) {
        // Check if fallback image is fully loaded
        if (this._imageFallback.complete && this._imageFallback.naturalWidth > 0) {
            try {
                ctx.drawImage(this._imageFallback, x, y, width, height);
            } catch (e) {
                console.error('Failed to draw fallback image:', e);
            }
        }
    }

    override draw(
        ctx: UniverRenderingContext,
        parentScale: IScale,
        spreadsheetSkeleton: SpreadsheetSkeleton,
        diffRanges: IRange[],
        moreBoundsInfo: IDrawInfo
    ) {
        const { stylesCache, worksheet } = spreadsheetSkeleton;
        const { fontMatrix } = stylesCache;
        if (!spreadsheetSkeleton || !worksheet || !fontMatrix) return;

        const { rowHeightAccumulation, columnTotalWidth, columnWidthAccumulation, rowTotalHeight } =
            spreadsheetSkeleton;
        if (
            !rowHeightAccumulation ||
            !columnWidthAccumulation ||
            columnTotalWidth === undefined ||
            rowTotalHeight === undefined ||
            !worksheet
        ) {
            return;
        }

        const scale = this._getScale(parentScale);
        // Native text avoids rebuilding a bitmap for every glyph at each subpixel phase.
        // Keep custom font extensions on their existing raster path.
        const cacheDocumentGlyphs = this.constructor !== Font;
        const { fontRenderRanges, viewRanges = [], checkOutOfViewBound } = moreBoundsInfo;
        const lastRowIndex = spreadsheetSkeleton.getRowCount() - 1;
        const lastColIndex = spreadsheetSkeleton.getColumnCount() - 1;
        const expandedViewRanges = viewRanges.map((range) => clampRange({
            ...range,
            startColumn: range.startColumn - EXPAND_SIZE_FOR_RENDER_OVERFLOW,
            endColumn: range.endColumn + EXPAND_SIZE_FOR_RENDER_OVERFLOW,
        }, lastRowIndex, lastColIndex));
        const rangesToScan = fontRenderRanges?.length ? fontRenderRanges : expandedViewRanges;
        const verticalOverflow = ctx.__mode !== 'printing' && moreBoundsInfo.textClipBound
            ? spreadsheetSkeleton.getPlainTextVerticalOverflow(moreBoundsInfo.viewBound)
            : 0;
        const sourceRange = verticalOverflow ? spreadsheetSkeleton.getRangeByViewBound(moreBoundsInfo.viewBound) : null;
        const expandPlainTextRows = (range: IRange): IRange => {
            if (!verticalOverflow || !sourceRange) return range;
            const top = rowHeightAccumulation[range.startRow - 1] ?? 0;
            const bottom = rowHeightAccumulation[range.endRow] ?? top;
            const rows = spreadsheetSkeleton.getRangeByViewBound({
                left: 0,
                right: 0,
                top: Math.floor(top - verticalOverflow) - 1 + spreadsheetSkeleton.columnHeaderHeightAndMarginTop,
                bottom: Math.ceil(bottom + verticalOverflow) + 1 + spreadsheetSkeleton.columnHeaderHeightAndMarginTop,
            });
            return {
                ...range,
                startRow: Math.max(sourceRange.startRow, rows.startRow),
                endRow: Math.min(sourceRange.endRow, rows.endRow),
            };
        };
        const plainTextRanges = verticalOverflow ? (diffRanges.length ? diffRanges : rangesToScan).map(expandPlainTextRows) : [];
        const extraPlainCells = verticalOverflow ? new Set<string>() : null;
        const renderFontContext = {
            ctx,
            scale,
            // rowHeightAccumulation,
            columnTotalWidth,
            // columnWidthAccumulation,
            rowTotalHeight,
            viewRanges: fontRenderRanges?.length ? viewRanges : expandedViewRanges,
            checkOutOfViewBound: checkOutOfViewBound || true,
            diffRanges: verticalOverflow ? plainTextRanges : diffRanges,
            spreadsheetSkeleton,
            scaledText: parentScale.scaleX !== 1 || parentScale.scaleY !== 1,
            textClipBound: moreBoundsInfo.textClipBound,
        } as IRenderFontContext;
        ctx.save();
        const deviceClip = ctx.__mode === 'printing' ? undefined : moreBoundsInfo.textClipBound;
        const viewportBound = ctx.__mode !== 'printing' && this.constructor === Font ? moreBoundsInfo.viewBound : undefined;
        const transform = ctx._context && (deviceClip || viewportBound || renderFontContext.scaledText) ? ctx.getTransform() : undefined;
        // At unit zoom the main viewport already repairs complete native text clips.
        // Use the same native document paint for the exposed strip and the reference canvas.
        if ((renderFontContext.scaledText || moreBoundsInfo.viewportKey !== SHEET_VIEWPORT_KEY.VIEW_MAIN)
            && ctx.__mode !== 'printing' && transform && transform.a > 0 && transform.d > 0 && !transform.b && !transform.c) {
            renderFontContext.clipTransform = transform;
        }
        if (viewportBound && transform && transform.a > 0 && transform.d > 0 && !transform.b && !transform.c
            && [viewportBound.left, viewportBound.right, viewportBound.top, viewportBound.bottom, transform.a, transform.d].every(Number.isFinite)) {
            renderFontContext.viewBound = {
                left: viewportBound.left - spreadsheetSkeleton.rowHeaderWidthAndMarginLeft - 2 / transform.a,
                right: viewportBound.right - spreadsheetSkeleton.rowHeaderWidthAndMarginLeft + 2 / transform.a,
                top: viewportBound.top - spreadsheetSkeleton.columnHeaderHeightAndMarginTop - 2 / transform.d,
                bottom: viewportBound.bottom - spreadsheetSkeleton.columnHeaderHeightAndMarginTop + 2 / transform.d,
            };
        }

        if (renderFontContext.viewBound && transform) {
            const bound = renderFontContext.viewBound;
            renderFontContext.glyphClipBound = {
                left: Math.max(bound.left * transform.a + transform.e, deviceClip?.left ?? -Infinity),
                right: Math.min(bound.right * transform.a + transform.e, deviceClip?.right ?? Infinity),
                top: Math.max(bound.top * transform.d + transform.f, deviceClip?.top ?? -Infinity),
                bottom: Math.min(bound.bottom * transform.d + transform.f, deviceClip?.bottom ?? Infinity),
            };
        }

        const mergeData = spreadsheetSkeleton.worksheet.getMergeData();
        const hasMerge = mergeData.length > 0;
        const uniqueMergeRanges: IRange[] = [];
        const mergeRangeIDSet = hasMerge ? new Set() : null;
        const spanModel = hasMerge ? spreadsheetSkeleton.worksheet.getSpanModel() : null;

        // Currently, viewRanges has only one range.
        rangesToScan.forEach((range) => {
            if (hasMerge && spanModel && mergeRangeIDSet) {
                // collect unique merge ranges intersect with view range.
                // The ranges in mergeRanges must be unique. Otherwise, the font will render, text redrawing causes jagged edges or artifacts.
                const intersectMergeRangesWithViewRanges = spreadsheetSkeleton.worksheet.getMergedCellRange(
                    range.startRow,
                    range.startColumn,
                    range.endRow,
                    range.endColumn
                );
                intersectMergeRangesWithViewRanges.forEach((mergeRange) => {
                    const mergeRangeIndex = spanModel.getMergeDataIndex(mergeRange.startRow, mergeRange.startColumn);
                    if (!mergeRangeIDSet.has(mergeRangeIndex)) {
                        mergeRangeIDSet.add(mergeRangeIndex);
                        uniqueMergeRanges.push(mergeRange);
                    }
                });
            }

            const { startRow, endRow, startColumn, endColumn } = range;
            const scan = expandPlainTextRows(range);
            for (let row = scan.startRow; row <= scan.endRow; row++) {
                const rowStartPosition = rowHeightAccumulation[row - 1] ?? 0;
                const rowEndPosition = rowHeightAccumulation[row] ?? rowStartPosition;
                const rowGap = spreadsheetSkeleton.gapConfig?.rowGaps?.[row]?.size ?? 0;
                const rowHeight = Math.max(0, rowEndPosition - rowStartPosition - rowGap);
                if (!shouldRenderRowText(rowHeight, parentScale.scaleY)) {
                    continue;
                }

                for (let col = startColumn; col <= endColumn; col++) {
                    const fontCache = fontMatrix.getValue(row, col);
                    if (!fontCache) {
                        continue;
                    }
                    if (row < startRow || row > endRow) {
                        // Only uncropped plain text can contribute ink from these source rows.
                        if (inViewRanges(rangesToScan, row, col) || !inViewRanges(plainTextRanges, row, col)
                            || !this._canRenderPlainTextWithoutClip(fontCache)) {
                            continue;
                        }
                        const key = `${row}:${col}`;
                        if (extraPlainCells?.has(key)) continue;
                        extraPlainCells?.add(key);
                    }

                    if (spanModel && spanModel.getMergeDataIndex(row, col) !== -1) {
                        continue;
                    }
                    if (deviceClip && transform && transform.a > 0 && transform.d > 0 && !transform.b && !transform.c
                        && !fontCache.documentSkeleton && !fontCache.vertexAngle && !fontCache.centerAngle
                        && fontCache.textFitsCurrentCell === false && !fontCache.cellData?.fontRenderExtension) {
                        const overflow = spreadsheetSkeleton.overflowCache.getValue(row, col);
                        if (overflow) {
                            // Plain overflowing text is clipped to these cells. Keep a physical ink halo at the damage edge.
                            const left = (columnWidthAccumulation[Math.min(col, overflow.startColumn) - 1] ?? 0) * transform.a + transform.e;
                            const right = columnWidthAccumulation[Math.max(col, overflow.endColumn)] * transform.a + transform.e;
                            const top = (rowHeightAccumulation[Math.min(row, overflow.startRow) - 1] ?? 0) * transform.d + transform.f;
                            const bottom = rowHeightAccumulation[Math.max(row, overflow.endRow)] * transform.d + transform.f;
                            if (right + 2 < deviceClip.left || left - 2 > deviceClip.right
                                || bottom + 2 < deviceClip.top || top - 2 > deviceClip.bottom) {
                                continue;
                            }
                        }
                    }
                    const cellInfo = spreadsheetSkeleton.getCellWithCoordByIndex(row, col, false);
                    if (!cellInfo) {
                        continue;
                    }

                    renderFontContext.cellInfo = cellInfo;
                    if (fontCache.documentSkeleton ? cacheDocumentGlyphs : moreBoundsInfo.textClipBound) {
                        this._primitiveCache.draw(ctx, () => this._renderFontEachCell(renderFontContext, row, col, fontMatrix, fontCache), fontCache.documentSkeleton ? undefined : moreBoundsInfo.textClipBound, moreBoundsInfo.textClipBound);
                    } else {
                        this._renderFontEachCell(renderFontContext, row, col, fontMatrix, fontCache);
                    }
                }
            }
        });

        uniqueMergeRanges.forEach((range) => {
            const fontCache = fontMatrix.getValue(range.startRow, range.startColumn);
            if (!fontCache) {
                return;
            }

            const cellInfo = spreadsheetSkeleton.getCellWithCoordByIndex(range.startRow, range.startColumn, false);
            renderFontContext.cellInfo = cellInfo;
            if (fontCache.documentSkeleton && !cacheDocumentGlyphs) {
                this._renderFontEachCell(renderFontContext, range.startRow, range.startColumn, fontMatrix, fontCache);
                return;
            }
            this._primitiveCache.draw(ctx, () => this._renderFontEachCell(renderFontContext, range.startRow, range.startColumn, fontMatrix, fontCache), undefined, moreBoundsInfo.textClipBound);
        });

        ctx.restore();
    }

    _renderFontEachCell(renderFontCtx: IRenderFontContext, row: number, col: number, fontMatrix: ObjectMatrix<IFontCacheItem>, cacheValue?: IFontCacheItem) {
        const { ctx, viewRanges, diffRanges, spreadsheetSkeleton, cellInfo } = renderFontCtx;

        //#region merged cell
        const { startY, endY, startX, endX } = cellInfo;
        const { isMerged, isMergedMainCell, mergeInfo } = cellInfo;
        renderFontCtx.startX = startX;
        renderFontCtx.startY = startY;
        renderFontCtx.endX = endX;
        renderFontCtx.endY = endY;

        // merged, but not primary cell, then skip. DO NOT RENDER AGAIN, or that would cause font blurry.
        if (isMerged && !isMergedMainCell) {
            return true;
        }

        // merged and primary cell
        if (isMergedMainCell) {
            renderFontCtx.startX = mergeInfo.startX;
            renderFontCtx.startY = mergeInfo.startY;
            renderFontCtx.endX = mergeInfo.endX;
            renderFontCtx.endY = mergeInfo.endY;
        }

        //#endregion

        const fontCache = cacheValue ?? fontMatrix.getValue(row, col);
        if (!fontCache) return true;
        renderFontCtx.fontCache = fontCache;

        //#region overflow
        // e.g. cell(12, 5)'s textwrap value is overflow(which is default), and text ends at column 9,
        // the overflowRange would be startRow: 12, startColumn: 5, endRow: 12, endColumn: 9
        // and if column 9 is not empty, then the overflowRang e endColumn would be 8
        // and if column 7 is not empty, the endColumn would be 6
        const overflowRange = spreadsheetSkeleton.overflowCache.getValue(row, col);

        // If it's neither an overflow nor within the current range,
        // then we can exit early
        const renderRange = diffRanges && diffRanges.length > 0 ? diffRanges : viewRanges;
        const notInMergeRange = !isMergedMainCell && !isMerged;
        if (!overflowRange && notInMergeRange) {
            if (!inViewRanges(renderRange, row, col)) {
                return true;
            }
        }
        //#endregion

        if (notInMergeRange) {
            const visibleRow = spreadsheetSkeleton.getRowVisible(row) && spreadsheetSkeleton.worksheet.getRowManager().getRowHeight(row) > 0;
            if (!visibleRow) {
                return true;
            }

            const visibleCol = spreadsheetSkeleton.worksheet.getColVisible(col) && spreadsheetSkeleton.worksheet.getColumnWidth(col) > 0;
            if (!visibleCol) {
                return true;
            }
        } else {
            let isAllRowHidden = true;

            for (let r = mergeInfo.startRow; r <= mergeInfo.endRow; r++) {
                const visibleRow = spreadsheetSkeleton.getRowVisible(r) && spreadsheetSkeleton.worksheet.getRowManager().getRowHeight(r) > 0;
                if (visibleRow) {
                    isAllRowHidden = false;
                    break;
                }
            }

            if (isAllRowHidden) {
                return true;
            }

            let isAllColHidden = true;

            for (let c = mergeInfo.startColumn; c <= mergeInfo.endColumn; c++) {
                const visibleCol = spreadsheetSkeleton.worksheet.getColVisible(c) && spreadsheetSkeleton.worksheet.getColumnWidth(c) > 0;
                if (visibleCol) {
                    isAllColHidden = false;
                    break;
                }
            }

            if (isAllColHidden) {
                return true;
            }
        }

        // For cells with render extensions, isSkip may be updated by render interceptors.
        // Plain cells avoid the extra worksheet lookup on every scroll repaint.
        if (fontCache.cellData?.fontRenderExtension) {
            const cellData = spreadsheetSkeleton.getCell(row, col) as ICellDataForSheetInterceptor || {};
            if (cellData?.fontRenderExtension?.isSkip) {
                return true;
            }
        }

        const viewBound = renderFontCtx.viewBound;
        // Wrapped, unrotated rich text is clipped to its cell, including the full merged rectangle.
        if (viewBound && fontCache.documentSkeleton && fontCache.wrapStrategy === WrapStrategy.WRAP
            && !overflowRange && !fontCache.vertexAngle && !fontCache.centerAngle && !fontCache.cellData?.fontRenderExtension
            && (renderFontCtx.endX < viewBound.left || renderFontCtx.startX > viewBound.right
                || renderFontCtx.endY < viewBound.top || renderFontCtx.startY > viewBound.bottom)) {
            // Preserve drawing resource loading when the document contains embedded content.
            if (!fontCache.documentSkeleton.getViewModel().getDataModel().getDrawingsOrder()?.length) return true;
        }

        if (this._renderPlainTextWithoutClip(ctx, renderFontCtx, fontCache)) {
            renderFontCtx.startX = 0;
            renderFontCtx.startY = 0;
            renderFontCtx.endX = 0;
            renderFontCtx.endY = 0;
            renderFontCtx.overflowRectangle = null;
            return false;
        }

        ctx.save();
        ctx.beginPath();

        //#region text overflow
        renderFontCtx.overflowRectangle = overflowRange;
        const textClipBound = this._clipByRenderBounds(renderFontCtx, row, col);
        //#endregion

        ctx.translate(renderFontCtx.startX + FIX_ONE_PIXEL_BLUR_OFFSET, renderFontCtx.startY + FIX_ONE_PIXEL_BLUR_OFFSET);
        if (fontCache.documentSkeleton) {
            if (this.constructor !== Font || !textClipBound) {
                this._renderDocuments(ctx, row, col, renderFontCtx, spreadsheetSkeleton.overflowCache);
            } else {
                this._primitiveCache.draw(
                    ctx,
                    () => this._renderDocuments(ctx, row, col, renderFontCtx, spreadsheetSkeleton.overflowCache),
                    textClipBound,
                    renderFontCtx.textClipBound,
                    renderFontCtx.scaledText
                );
            }
        } else {
            this._renderText(ctx, renderFontCtx);
        }
        ctx.restore();

        if (fontCache.documentSkeleton) {
            const documentDataModel = fontCache.documentSkeleton.getViewModel().getDataModel();
            if (documentDataModel.getDrawingsOrder()?.length) {
                ctx.save();
                ctx.beginPath();
                this._clipByRenderBounds(renderFontCtx, row, col, 1);
                this._renderImages(ctx, fontCache, renderFontCtx.startX, renderFontCtx.startY, renderFontCtx.endX, renderFontCtx.endY);
                ctx.closePath();
                ctx.restore();
            }
        }

        renderFontCtx.startX = 0;
        renderFontCtx.startY = 0;
        renderFontCtx.endX = 0;
        renderFontCtx.endY = 0;
        renderFontCtx.overflowRectangle = null;
        return false;
    };

    private _canRenderPlainTextWithoutClip(fontCache: IFontCacheItem): boolean {
        const { cellData, documentSkeleton, textFitsCurrentCell, vertexAngle = 0, centerAngle = 0, wrapStrategy } = fontCache;
        if (!textFitsCurrentCell) {
            return false;
        }
        if (documentSkeleton) {
            return false;
        }
        if (vertexAngle !== 0 || centerAngle !== 0) {
            return false;
        }
        if (wrapStrategy === WrapStrategy.WRAP) {
            return false;
        }
        if (needsFontRenderExtensionBounds(fontCache)) {
            return false;
        }
        if (fontCache.style?.st?.s || fontCache.style?.ul?.s) {
            return false;
        }
        if (cellData?.v === undefined || cellData?.v === null) {
            return false;
        }

        return true;
    }

    private _renderPlainTextWithoutClip(ctx: UniverRenderingContext, renderFontCtx: IRenderFontContext, fontCache: IFontCacheItem) {
        if (!this._canRenderPlainTextWithoutClip(fontCache)) return false;
        const cellData = fontCache.cellData!;
        const padding = fontCache.style?.pd ?? DEFAULT_PADDING_DATA;
        const paddingLeft = padding.l ?? DEFAULT_PADDING_DATA.l;
        const paddingRight = padding.r ?? DEFAULT_PADDING_DATA.r;
        const paddingTop = padding.t ?? DEFAULT_PADDING_DATA.t;
        const paddingBottom = padding.b ?? DEFAULT_PADDING_DATA.b;
        const text = fontCache.displayText ?? getDisplayValueFromCell(cellData);
        const { startX, startY, endX, endY } = renderFontCtx;
        const cellWidth = endX - startX - paddingLeft - paddingRight;
        const cellHeight = endY - startY - paddingTop - paddingBottom;
        const hAlign = getResolvedRenderHorizontalAlign(fontCache, cellData);

        Text.drawPlainWith(ctx, {
            text,
            fontStyle: fontCache.fontString,
            hAlign,
            vAlign: fontCache.verticalAlign,
            width: cellWidth,
            height: cellHeight,
            left: startX + FIX_ONE_PIXEL_BLUR_OFFSET + paddingLeft,
            top: startY + FIX_ONE_PIXEL_BLUR_OFFSET + paddingTop,
            color: fontCache.style?.cl?.rgb,
            cellValueType: cellData.t,
        });

        return true;
    }

    private _renderImages(ctx: UniverRenderingContext, fontsConfig: IFontCacheItem, startX: number, startY: number, endX: number, endY: number) {
        const { documentSkeleton, verticalAlign, horizontalAlign } = fontsConfig;

        const documentDataModel = documentSkeleton!.getViewModel().getDataModel();
        const drawingDatas = documentDataModel.getDrawings();
        const drawings = documentSkeleton!.getSkeletonData()?.pages[0].skeDrawings;
        drawings?.forEach((drawing) => {
            const drawingData = drawingDatas?.[drawing.drawingId] as { imageSourceType: ImageSourceType; source: string } & IDocDrawingBase;
            if (drawingData) {
                const image = fontsConfig.imageCacheMap.getImage(
                    drawingData.imageSourceType,
                    drawingData.source,
                    () => {
                        this.parent?.makeDirty();
                    },
                    () => {
                        this.parent?.makeDirty();
                    }
                );

                const width = drawingData.docTransform?.size.width ?? drawing.width;
                const height = drawingData.docTransform?.size.height ?? drawing.height;
                const angle = drawingData.docTransform?.angle ?? drawing.angle;
                const { left: x, top: y } = calculateCellImageRect({
                    cellRect: { left: startX, top: startY, right: endX, bottom: endY },
                    imageWidth: width,
                    imageHeight: height,
                    horizontalAlign,
                    verticalAlign,
                    padding: fontsConfig.style?.pd,
                });

                const { rotatedHeight, rotatedWidth } = rotatedBoundingBox(width, height, angle);

                if (image && image.complete) {
                    const angleRadians = angle * Math.PI / 180;
                    ctx.save();
                    ctx.translate(x + rotatedWidth / 2, y + rotatedHeight / 2);
                    ctx.rotate(angleRadians);
                    const isError = image.getAttribute('data-error') === 'true';
                    if (isError) {
                        this._drawFallbackImage(ctx, -rotatedWidth / 2, -rotatedHeight / 2, width, height);
                    } else {
                        try {
                            ctx.drawImage(image, -rotatedWidth / 2, -rotatedHeight / 2, width, height);
                        } catch {
                            this._drawFallbackImage(ctx, -rotatedWidth / 2, -rotatedHeight / 2, width, height);
                        }
                    }
                    ctx.restore();
                }
            }
        });
    }

    /**
     * Change font render bounds, for overflow and filter icon & custom render.
     * @param renderFontContext
     * @param row
     * @param col
     * @param padding
     */
    private _clipByRenderBounds(renderFontContext: IRenderFontContext, row: number, col: number, padding = 0): IBoundRectNoAngle | undefined {
        const { scale, overflowRectangle, fontCache } = renderFontContext;
        let { startX, endX, startY, endY } = renderFontContext;

        // https://github.com/dream-num/univer-pro/issues/334
        // When horizontal alignment is not set, the default alignment for rotation angles varies to accommodate overflow scenarios.
        const { horizontalAlign = 0, vertexAngle = 0, centerAngle = 0 } = fontCache as IFontCacheItem;
        let horizontalAlignOverFlow = horizontalAlign;
        if (horizontalAlign === HorizontalAlign.UNSPECIFIED) {
            if (centerAngle === VERTICAL_ROTATE_ANGLE && vertexAngle === VERTICAL_ROTATE_ANGLE) {
                horizontalAlignOverFlow = HorizontalAlign.CENTER;
            } else if ((vertexAngle > 0 && vertexAngle !== VERTICAL_ROTATE_ANGLE) || vertexAngle === -VERTICAL_ROTATE_ANGLE) {
                horizontalAlignOverFlow = HorizontalAlign.RIGHT;
            }
        }
        // const cellDataInterceptor = renderFontContext.spreadsheetSkeleton.getCell(row, col) as ICellDataForSheetInterceptor || {};
        const rightOffset = fontCache?.cellData?.fontRenderExtension?.rightOffset ?? 0;
        const leftOffset = fontCache?.cellData?.fontRenderExtension?.leftOffset ?? 0;
        let isOverflow = true;

        if (vertexAngle === 0) {
            startX = startX + leftOffset;
            endX = endX - rightOffset;

            if (rightOffset !== 0 || leftOffset !== 0) {
                isOverflow = false;
            }
        }
        const cellWidth = endX - startX;
        const cellHeight = endY - startY;
        let textClipBound: IBoundRectNoAngle | undefined;

        /**
         * In scenarios with offsets, there is no need to respond to text overflow.
         */
        if (overflowRectangle && isOverflow) {
            const { startColumn, startRow, endColumn, endRow } = overflowRectangle;
            const { spreadsheetSkeleton } = renderFontContext;
            const { rowHeightAccumulation, columnWidthAccumulation } = spreadsheetSkeleton;
            if (startColumn === endColumn && startColumn === col) {
                textClipBound = this._clipRectangle(renderFontContext, startX + 1 / scale, startY + 1 / scale, cellWidth - 2 / scale, cellHeight - 2 / scale);
            } else {
                if (horizontalAlignOverFlow === HorizontalAlign.CENTER) {
                    textClipBound = this._clipRectangleForOverflow(
                        renderFontContext,
                        startRow,
                        endRow,
                        startColumn,
                        endColumn,
                        scale,
                        rowHeightAccumulation,
                        columnWidthAccumulation,
                        padding
                    );
                } else if (horizontalAlignOverFlow === HorizontalAlign.RIGHT) {
                    textClipBound = this._clipRectangleForOverflow(
                        renderFontContext,
                        startRow,
                        row,
                        startColumn,
                        col,
                        scale,
                        rowHeightAccumulation,
                        columnWidthAccumulation,
                        padding
                    );
                } else {
                    textClipBound = this._clipRectangleForOverflow(
                        renderFontContext,
                        row,
                        endRow,
                        col,
                        endColumn,
                        scale,
                        rowHeightAccumulation,
                        columnWidthAccumulation,
                        padding
                    );
                }
            }
        } else {
            // for normal cell, forbid text overflow cell area
            textClipBound = this._clipRectangle(renderFontContext, startX + 1 / scale, startY + 1 / scale, cellWidth - 2 / scale, cellHeight - 2 / scale);
        }
        renderFontContext.startX = startX;
        renderFontContext.startY = startY;
        renderFontContext.endX = endX;
        renderFontContext.endY = endY;
        const damage = renderFontContext.textClipBound;
        if (textClipBound && damage) {
            // At unit zoom a cell inside the repair strip paints exactly as in a full redraw.
            if (!renderFontContext.scaledText && damage.left <= textClipBound.left && damage.top <= textClipBound.top
                && damage.right >= textClipBound.right && damage.bottom >= textClipBound.bottom) {
                return undefined;
            }
            return {
                left: Math.max(textClipBound.left, damage.left),
                top: Math.max(textClipBound.top, damage.top),
                right: Math.min(textClipBound.right, damage.right),
                bottom: Math.min(textClipBound.bottom, damage.bottom),
            };
        }
        return textClipBound;
    }

    private _clipRectangle(renderFontContext: IRenderFontContext, x: number, y: number, width: number, height: number): IBoundRectNoAngle | undefined {
        const { ctx, clipTransform: matrix } = renderFontContext;
        ctx.rectByPrecision(x, y, width, height);
        ctx.clip();
        if (!matrix || !renderFontContext.fontCache?.documentSkeleton || (!renderFontContext.scaledText && !renderFontContext.textClipBound)) {
            return undefined;
        }
        const left = Math.round(x * matrix.a) + matrix.e;
        const top = Math.round(y * matrix.d) + matrix.f;
        return {
            left,
            top,
            right: left + Math.round(width * matrix.a),
            bottom: top + Math.round(height * matrix.d),
        };
    }

    private _renderText(
        ctx: UniverRenderingContext,
        renderFontCtx: IRenderFontContext
    ) {
        const { fontCache } = renderFontCtx;
        if (!fontCache) return;
        const padding = fontCache.style?.pd ?? DEFAULT_PADDING_DATA;
        const paddingLeft = padding.l ?? DEFAULT_PADDING_DATA.l;
        const paddingRight = padding.r ?? DEFAULT_PADDING_DATA.r;
        const paddingTop = padding.t ?? DEFAULT_PADDING_DATA.t;
        const paddingBottom = padding.b ?? DEFAULT_PADDING_DATA.b;
        const { vertexAngle = 0, wrapStrategy, cellData } = fontCache;
        if (cellData?.v === undefined || cellData?.v === null) return;
        const text = fontCache.displayText ?? getDisplayValueFromCell(cellData);
        const { startX, startY, endX, endY } = renderFontCtx;
        const cellWidth = endX - startX - paddingLeft - paddingRight;
        const cellHeight = endY - startY - paddingTop - paddingBottom;
        const hAlign = getResolvedRenderHorizontalAlign(fontCache, cellData);

        const textProps = {
            text,
            fontStyle: fontCache.fontString,
            warp: wrapStrategy === WrapStrategy.WRAP && vertexAngle === 0,
            lineGap: renderFontCtx.spreadsheetSkeleton.textLineGap,
            hAlign,
            vAlign: fontCache.verticalAlign,
            width: cellWidth,
            height: cellHeight,
            left: paddingLeft,
            top: paddingTop,
            color: fontCache.style?.cl?.rgb,
            strokeLine: Boolean(fontCache.style?.st?.s),
            underline: Boolean(fontCache.style?.ul?.s),
            underlineType: fontCache.style?.ul?.t,
            cellValueType: cellData.t,
        };

        if (!textProps.warp && !textProps.strokeLine && !textProps.underline) {
            Text.drawPlainWith(ctx, textProps);
            return;
        }

        Text.drawWith(ctx, textProps);
    }

    private _renderDocuments(
        ctx: UniverRenderingContext,
        row: number,
        col: number,
        renderFontCtx: IRenderFontContext,
        overflowCache: ObjectMatrix<IRange>
    ) {
        const documents = this.getDocuments() as Documents;

        if (documents == null) {
            throw new UniverError(UniverErrorCode.RENDERER_NOT_READY, 'documents is null');
        }
        const { fontCache } = renderFontCtx;
        if (!fontCache) return;

        const { documentSkeleton, vertexAngle = 0, wrapStrategy, horizontalAlign } = fontCache;
        if (!documentSkeleton) return;

        const documentDataModel = documentSkeleton.getViewModel().getDataModel();
        let { startX, startY, endX, endY } = renderFontCtx;
        const cellWidth = endX - startX;
        const cellHeight = endY - startY;

        // WRAP means next line
        if (
            vertexAngle === 0 &&
            (wrapStrategy === WrapStrategy.WRAP || FULL_WIDTH_HORIZONTAL_ALIGNMENTS.has(horizontalAlign))
        ) {
            documentDataModel.updateDocumentDataPageSize(endX - startX);
            documentSkeleton.calculate();
        } else {
            documentDataModel.updateDocumentDataPageSize(Number.POSITIVE_INFINITY);
        }

        // Use fix https://github.com/dream-num/univer/issues/927, Set the actual width of the content to the page width of the document,
        // so that the divide will be aligned when the skeleton is calculated.
        const overflowRectangle = overflowCache.getValue(row, col);
        const isOverflow = !(wrapStrategy === WrapStrategy.WRAP && vertexAngle === 0);
        const hasMultipleParagraphs = (documentDataModel.getBody()?.paragraphs?.length ?? 0) > 1;
        if (
            (isOverflow && overflowRectangle) ||
            (wrapStrategy !== WrapStrategy.WRAP && hasMultipleParagraphs)
        ) {
            const contentSize = getDocsSkeletonPageSize(documentSkeleton);

            const documentStyle = documentDataModel.getSnapshot().documentStyle;
            if (contentSize && documentStyle) {
                const { width } = contentSize;
                const { marginRight = 0, marginLeft = 0 } = documentStyle;

                documentSkeleton
                    .getViewModel()
                    .getDataModel()
                    .updateDocumentDataPageSize(width + marginLeft + marginRight);
                documentSkeleton.calculate();
            }
        }

        if (isOverflow && overflowRectangle) {
            const endColumn = overflowRectangle.endColumn;
            const startColumn = overflowRectangle.startColumn;
            const startRow = overflowRectangle.startRow;
            const endRow = overflowRectangle.endRow;
            const endCell = renderFontCtx.spreadsheetSkeleton.getCellWithCoordByIndex(endRow, endColumn);
            endX = endCell.endX;
            endY = endCell.endY;

            const startCell = renderFontCtx.spreadsheetSkeleton.getCellWithCoordByIndex(startRow, startColumn);
            startX = startCell.startX;
            startY = startCell.startY;
        }

        const viewBoundRightBottom = {
            right: endX - startX,
            bottom: endY - startY,
        };
        documentSkeleton.makeDirty(false);
        documents.resize(cellWidth, cellHeight);
        let glyphClipBound = !vertexAngle && !fontCache.centerAngle && wrapStrategy === WrapStrategy.WRAP
            && !fontCache.cellData?.fontRenderExtension && !fontCache.shrinkScale
            ? renderFontCtx.glyphClipBound
            : undefined;
        if (glyphClipBound) {
            const matrix = ctx.getTransform();
            if (matrix.d > 0 && !matrix.b && !matrix.c) {
                // Cell clipping also hides text below a fixed row height, even inside the viewport.
                const cellTop = matrix.f - FIX_ONE_PIXEL_BLUR_OFFSET * matrix.d;
                glyphClipBound = {
                    ...glyphClipBound,
                    top: Math.max(glyphClipBound.top, cellTop),
                    bottom: Math.min(glyphClipBound.bottom, cellTop + cellHeight * matrix.d),
                };
            } else {
                glyphClipBound = undefined;
            }
        }
        documents.changeSkeleton(documentSkeleton).render(ctx, {
            glyphClipBound,
            viewBound: {
                left: 0,
                top: 0,
                right: viewBoundRightBottom.right,
                bottom: viewBoundRightBottom.bottom,
            } as IBoundRectNoAngle,
        } as Partial<IDocumentRenderBounds>);
    }

    private _clipRectangleForOverflow(
        renderFontContext: IRenderFontContext,
        startRow: number,
        endRow: number,
        startColumn: number,
        endColumn: number,
        scale: number,
        rowHeightAccumulation: number[],
        columnWidthAccumulation: number[],
        padding = 0
    ): IBoundRectNoAngle | undefined {
        const startY = rowHeightAccumulation[startRow - 1] || 0;
        const endY = rowHeightAccumulation[endRow] || rowHeightAccumulation[rowHeightAccumulation.length - 1];

        const startX = columnWidthAccumulation[startColumn - 1] || 0;
        const endX = columnWidthAccumulation[endColumn] || columnWidthAccumulation[columnWidthAccumulation.length - 1];

        return this._clipRectangle(renderFontContext, startX + padding, startY + padding, endX - startX - 2 * padding, endY - startY - 2 * padding);
        // ctx.clearRectForTexture(startX, startY, endX - startX, endY - startY);
    }
}

SpreadsheetExtensionRegistry.add(Font);

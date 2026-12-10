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

import { Subject } from 'rxjs';
import type { IObjectArrayPrimitiveType } from '../shared/object-matrix';
import type { Nullable } from '../shared/types';
import type { IDocumentData, IDocumentRenderConfig } from '../types/interfaces/i-document-data';
import type { IPaddingData } from '../types/interfaces/i-style-data';
import type { Styles } from './styles';
import type {
    ICellData,
    ICellDataForSheetInterceptor,
    ICellInfo,
    ICellWithCoord,
    IColumnData,
    IPosition,
    IRange,
    IRowData,
    ISelectionCell,
    IWorksheetData,
} from './typedef';
import type { Worksheet } from './worksheet';
import { AUTO_HEIGHT_FOR_MERGED_CELLS, IS_ROW_STYLE_PRECEDE_COLUMN_STYLE } from '../common/const';
import { Inject, Injector } from '../common/di';
import { DocumentDataModel } from '../docs/data-model/document-data-model';
import { IConfigService } from '../services/config/config.service';
import { IContextService } from '../services/context/context.service';
import { LocaleService } from '../services/locale/locale.service';
import { ThemeService } from '../services/theme/theme.service';
import { searchArray } from '../shared/array-search';
import { ImageCacheMap } from '../shared/cache/image-cache';
import { ColorKit } from '../shared/color/color-kit';
import { isCellCoverable } from '../shared/common';
import { ObjectMatrix } from '../shared/object-matrix';
import { getIntersectRange } from '../shared/range';
import { Rectangle } from '../shared/rectangle';
import { Tools } from '../shared/tools';
import { Skeleton } from '../skeleton';
import { BooleanNumber, HorizontalAlign } from '../types/enum/text-style';
import { DocumentFlavor } from '../types/interfaces/i-document-data';
import { isValidSheetDimension, normalizeSheetDimension } from './sheet-dimensions';
import { DEFAULT_WORKSHEET_COLUMN_WIDTH, DEFAULT_WORKSHEET_ROW_HEIGHT } from './sheet-snapshot-utils';

/**
 * Configuration for a single gap (visual separator between rows or columns).
 * The gap area is rendered with a background color and diagonal stripes.
 */
export interface IGapItem {
    /** Gap size in pixels */
    size: number;
    /** Background color of the gap area. Falls back to ISheetGapConfig.defaultBackgroundColor. */
    color?: string;
    /** Diagonal stripe color. Falls back to ISheetGapConfig.defaultStripeColor. */
    stripeColor?: string;
}

/**
 * Configuration for row/column gaps in a sheet.
 * Gaps are visual-only separators that do not affect the data model.
 * They are stored as runtime configuration and are not persisted.
 */
export interface ISheetGapConfig {
    /** Row gaps. Key is the row index; gap appears BEFORE that row. */
    rowGaps?: IObjectArrayPrimitiveType<IGapItem>;
    /** Column gaps. Key is the column index; gap appears BEFORE that column. */
    colGaps?: IObjectArrayPrimitiveType<IGapItem>;
    /** Default diagonal stripe color (theme primary). Used when gap items don't specify stripeColor. */
    defaultStripeColor?: string;
    /** Default background color (lighter primary). Used when gap items don't specify color. */
    defaultBackgroundColor?: string;
}

/**
 * Reusable gap fixture for visual and integration testing.
 */
export function createSheetGapTestConfig(overrides: Partial<ISheetGapConfig> = {}): ISheetGapConfig {
    const baseConfig: ISheetGapConfig = {
        defaultBackgroundColor: 'rgba(24, 119, 242, 0.08)',
        defaultStripeColor: 'rgba(24, 119, 242, 0.25)',
        rowGaps: {
            1: { size: 6 },
            3: { size: 10, color: 'rgba(245, 158, 11, 0.14)' },
            6: { size: 14, color: 'rgba(16, 185, 129, 0.12)', stripeColor: 'rgba(5, 150, 105, 0.35)' },
        },
        colGaps: {
            1: { size: 5 },
            2: { size: 8, stripeColor: 'rgba(59, 130, 246, 0.35)' },
            4: { size: 12, color: 'rgba(244, 63, 94, 0.12)', stripeColor: 'rgba(225, 29, 72, 0.30)' },
        },
    };

    return {
        ...baseConfig,
        ...overrides,
        rowGaps: {
            ...baseConfig.rowGaps,
            ...overrides.rowGaps,
        },
        colGaps: {
            ...baseConfig.colGaps,
            ...overrides.colGaps,
        },
    };
}

/**
 * Optional gap size getter for coordinate calculation functions.
 */
export interface IGapSizeGetter {
    row: (r: number) => number;
    col: (c: number) => number;
}

export interface IGetRowColByPosOptions {
    closeFirst?: boolean;

    /**
     * For searchArray(rowHeightAccumulation) & searchArray(colWidthAccumulation)
     * true means return first matched index in matched sequence.
     * default return last index in matched sequence.
     */
    firstMatch?: boolean;
}

/** Session-local data read by one worksheet display. */
export interface ISheetDisplayProjection {
    /** Stable view identity across recalculations within the same display. */
    readonly viewId?: string;
    /** The display is waiting for a result and must not read worksheet content. */
    readonly placeholder?: boolean;
    /** The complete immutable filter mask, when available for layout reuse. */
    readonly filteredOutRows?: ReadonlySet<number>;
    isRowFiltered(row: number): boolean;
    /** Undefined uses the public value. Null clears the displayed value. */
    getCell(row: number, column: number): Pick<ICellData, 'v' | 't'> | null | undefined;
}

interface IRowLayout {
    rowTotalHeight: number;
    rowHeightAccumulation: number[];
}

interface IProjectedRowLayout extends IRowLayout {
    filteredOutRows: ReadonlySet<number>;
}

/**
 * Resolve the height of a row from its explicit data, keeping the rules shared by the filtered and
 * unfiltered layout paths: auto height wins when valid, manual hidden rows collapse to zero.
 */
function getRowDataHeight(row: Partial<IRowData>, fallbackHeight: number): number {
    if (row.hd === BooleanNumber.TRUE) {
        return 0;
    }
    const { h = fallbackHeight, ah, ia } = row;
    return (ia == null || ia === BooleanNumber.TRUE) && isValidSheetDimension(ah, false)
        ? ah
        : normalizeSheetDimension(h, 0);
}

function sameFilterMask(left: ReadonlySet<number> | undefined, right: ReadonlySet<number> | undefined): boolean {
    if (!left || !right || left.size !== right.size) {
        return false;
    }
    if (left === right) {
        return true;
    }
    for (const row of left) {
        if (!right.has(row)) {
            return false;
        }
    }
    return true;
}

export class SheetSkeleton extends Skeleton {
    private _projection?: ISheetDisplayProjection;
    private _projectedRowLayout?: IProjectedRowLayout;

    setProjection(projection: ISheetDisplayProjection): void {
        const previous = this._projection;
        this._projection = projection;
        if (previous?.placeholder || projection.placeholder || !sameFilterMask(previous?.filteredOutRows, projection.filteredOutRows)) {
            super.makeDirty(true);
        }
    }

    override makeDirty(state: boolean): void {
        if (state) {
            this._projectedRowLayout = undefined;
        }
        super.makeDirty(state);
    }

    getDisplayProjection(): ISheetDisplayProjection | undefined {
        return this._projection;
    }

    getRowFiltered(row: number): boolean {
        return this._projection?.isRowFiltered(row) ?? this.worksheet.getRowFiltered(row);
    }

    getRowVisible(row: number): boolean {
        if (this._projection) {
            return !this._projection.isRowFiltered(row) && this.worksheet.getRowRawVisible(row);
        }
        return this.worksheet.getRowVisible(row);
    }

    getCell(row: number, column: number): Nullable<ICellDataForSheetInterceptor> {
        if (this._projection?.placeholder) {
            return null;
        }
        const override = this.getCellDisplayOverride(row, column);
        if (override === undefined) {
            return this.worksheet.getCell(row, column);
        }
        return this.worksheet.getCellForDisplay(row, column, override);
    }

    /** Returns undefined for public values and null for cells cleared by the projection. */
    getCellDisplayOverride(row: number, column: number): ReturnType<ISheetDisplayProjection['getCell']> {
        return this._projection?.getCell(row, column);
    }

    /** Keeps formula and style data while reading the unformatted display value. */
    getCellRawForDisplay(row: number, column: number): Nullable<ICellData> {
        if (this._projection?.placeholder) {
            return null;
        }
        const cell = this.worksheet.getCellRaw(row, column);
        const override = this.getCellDisplayOverride(row, column);
        return override === undefined ? cell : { ...cell, v: override?.v, t: override?.t };
    }

    /**
     * Avoid using `IWorksheetData` directly when an API is provided by `Worksheet`, otherwise
     * `ViewModel` will not work.
     */
    protected _worksheetData: IWorksheetData;
    protected _renderRawFormula = false;
    protected _cellData: ObjectMatrix<Nullable<ICellData>>;
    protected _imageCacheMap: ImageCacheMap;

    /**
     * Whether auto height for merged cells
     */
    protected _skipAutoHeightForMergedCells = true;

    constructor(
        readonly worksheet: Worksheet,
        protected _styles: Styles,
        @Inject(LocaleService) _localeService: LocaleService,
        @IContextService protected readonly _contextService: IContextService,
        @IConfigService protected readonly _configService: IConfigService,
        @Inject(Injector) protected _injector: Injector
    ) {
        super(_localeService);
        this._worksheetData = this.worksheet.getConfig();
        this._cellData = this.worksheet.getCellMatrix();
        this._imageCacheMap = new ImageCacheMap(this._injector);

        this.initConfig();
    }

    initConfig() {
        this._skipAutoHeightForMergedCells = !(this._configService.getConfig(AUTO_HEIGHT_FOR_MERGED_CELLS) ?? false);
        this.worksheet.setIsRowStylePrecedeColumnStyle(this._configService.getConfig(IS_ROW_STYLE_PRECEDE_COLUMN_STYLE) ?? false);
    }

    resetCache() {
    }

    /**
     * Get which Workbook and Worksheet this skeleton is attached to.
     * @returns [unitId, sheetId]
     */
    getLocation(): [string, string] {
        return [this.worksheet.getUnitId(), this.worksheet.getSheetId()];
    }

    private _rowTotalHeight = 0;
    private _columnTotalWidth = 0;
    private _rowHeaderWidth = 0;
    private _columnHeaderHeight = 0;
    private _rowHeightAccumulation: number[] = [];
    private _columnWidthAccumulation: number[] = [];
    private _marginTop: number = 0;
    private _marginLeft: number = 0;

    /**
     * Runtime gap configuration for visual row/column separators.
     */
    private _gapConfig: ISheetGapConfig = {};

    /** Scale of Scene */
    protected _scaleX: number = 1;
    protected _scaleY: number = 1;
    /** Viewport scrolled value */
    protected _scrollX: number = 0;
    /** Viewport scrolled value */
    protected _scrollY: number = 0;

    set columnHeaderHeight(value: number) {
        this._columnHeaderHeight = value;
        this._worksheetData.columnHeader.height = value;
    }

    set rowHeaderWidth(value: number) {
        this._rowHeaderWidth = value;
        this._worksheetData.rowHeader.width = value;
    }

    get rowHeightAccumulation(): number[] {
        return this._rowHeightAccumulation;
    }

    get rowTotalHeight(): number {
        return this._rowTotalHeight;
    }

    get columnWidthAccumulation(): number[] {
        return this._columnWidthAccumulation;
    }

    get columnTotalWidth(): number {
        return this._columnTotalWidth;
    }

    get rowHeaderWidth(): number {
        return this._rowHeaderWidth;
    }

    get columnHeaderHeight(): number {
        return this._columnHeaderHeight;
    }

    setMarginLeft(left: number): void {
        this._marginLeft = left;
    }

    setMarginTop(top: number): void {
        this._marginTop = top;
    }

    setScale(value: number, valueY?: number): void {
        this._updateLayout();
        this._scaleX = value;
        this._scaleY = valueY || value;
        this._updateLayout();
    }

    setScroll(scrollX?: number, scrollY?: number) {
        if (Tools.isDefine(scrollX)) {
            this._scrollX = scrollX;
        }
        if (Tools.isDefine(scrollY)) {
            this._scrollY = scrollY;
        }
    }

    get scrollX(): number {
        return this._scrollX;
    }

    get scrollY(): number {
        return this._scrollY;
    }

    get scaleX(): number {
        return this._scaleX;
    }

    get scaleY(): number {
        return this._scaleY;
    }

    get rowHeaderWidthAndMarginLeft(): number {
        return this.rowHeaderWidth + this._marginLeft;
    }

    get columnHeaderHeightAndMarginTop(): number {
        return this.columnHeaderHeight + this._marginTop;
    }

    get imageCacheMap(): ImageCacheMap {
        return this._imageCacheMap;
    }

    // #region Gap Config

    private readonly _gapConfigChanged$ = new Subject<void>();
    readonly gapConfigChanged$ = this._gapConfigChanged$.asObservable();

    get gapConfig(): ISheetGapConfig {
        return this._gapConfig;
    }

    /**
     * Set runtime gap configuration for visual row/column separators.
     * This triggers a recalculation of the layout (accumulation arrays, etc.).
     */
    setGapConfig(config: ISheetGapConfig): void {
        this._gapConfig = this._fillDefaultGapThemeColors(config);
        this.makeDirty(true);
        this._updateLayout();
        this._gapConfigChanged$.next();
    }

    private _fillDefaultGapThemeColors(config: ISheetGapConfig): ISheetGapConfig {
        if (config.defaultBackgroundColor && config.defaultStripeColor) {
            return config;
        }

        const themeService = this._injector.get(ThemeService);
        const baseColor = themeService.getColorFromTheme('primary.500');

        const { r, g, b } = new ColorKit(baseColor).toRgb();

        return {
            ...config,
            defaultBackgroundColor: config.defaultBackgroundColor ?? `rgba(${r}, ${g}, ${b}, 0.025)`,
            defaultStripeColor: config.defaultStripeColor ?? `rgba(${r}, ${g}, ${b}, 0.08)`,
        };
    }

    /**
     * Get the gap size (in px) BEFORE the given row.
     */
    getRowGapSize(row: number): number {
        return this._gapConfig.rowGaps?.[row]?.size ?? 0;
    }

    /**
     * Get the gap size (in px) BEFORE the given column.
     */
    getColGapSize(col: number): number {
        return this._gapConfig.colGaps?.[col]?.size ?? 0;
    }

    /**
     * Returns a gap size getter object for use with coordinate utility functions.
     */
    getGapSizeGetter(): IGapSizeGetter | undefined {
        if (!this._gapConfig.rowGaps && !this._gapConfig.colGaps) {
            return undefined;
        }
        return {
            row: (r: number) => this.getRowGapSize(r),
            col: (c: number) => this.getColGapSize(c),
        };
    }

    /**
     * Check if a Y position (in sheet content coordinates) falls within a row gap.
     * @returns The row index that the gap precedes, or -1 if not in a gap.
     */
    getRowGapAtPosition(y: number): number {
        const { rowGaps } = this._gapConfig;
        if (!rowGaps) return -1;

        for (const rowStr of Object.keys(rowGaps)) {
            const row = Number(rowStr);
            const gapSize = rowGaps[row]?.size ?? 0;
            if (gapSize <= 0) continue;

            const gapStart = this._rowHeightAccumulation[row - 1] ?? 0;
            const gapEnd = gapStart + gapSize;
            if (y >= gapStart && y < gapEnd) {
                return row;
            }
        }
        return -1;
    }

    /**
     * Check if an X position (in sheet content coordinates) falls within a column gap.
     * @returns The column index that the gap precedes, or -1 if not in a gap.
     */
    getColGapAtPosition(x: number): number {
        const { colGaps } = this._gapConfig;
        if (!colGaps) return -1;

        for (const colStr of Object.keys(colGaps)) {
            const col = Number(colStr);
            const gapSize = colGaps[col]?.size ?? 0;
            if (gapSize <= 0) continue;

            const gapStart = this._columnWidthAccumulation[col - 1] ?? 0;
            const gapEnd = gapStart + gapSize;
            if (x >= gapStart && x < gapEnd) {
                return col;
            }
        }
        return -1;
    }

    // #endregion

    private _generateRowMatrixCache(
        rowCount: number,
        rowData: IObjectArrayPrimitiveType<Partial<IRowData>>,
        defaultRowHeight: number
    ): IRowLayout {
        let rowTotalHeight = 0;
        const rowHeightAccumulation: number[] = [];
        const fallbackHeight = normalizeSheetDimension(defaultRowHeight, DEFAULT_WORKSHEET_ROW_HEIGHT, false);
        const data = rowData;
        for (let r = 0; r < rowCount; r++) {
            let rowHeight = fallbackHeight;

            if (this.getRowFiltered(r)) {
                rowHeight = 0;
            } else if (data[r] != null) {
                const rowDataItem = data[r];
                if (!rowDataItem) {
                    continue;
                }

                rowHeight = getRowDataHeight(rowDataItem, fallbackHeight);
            }

            // Add gap BEFORE this row (gap appears between row r-1 and row r)
            const gapSize = this._gapConfig.rowGaps?.[r]?.size ?? 0;
            rowTotalHeight += gapSize;

            rowTotalHeight += rowHeight;

            rowHeightAccumulation.push(rowTotalHeight);
        }

        return {
            rowTotalHeight,
            rowHeightAccumulation,
        };
    }

    /**
     * Generate row geometry without consulting the row-filter chain. Only valid when no filter can
     * hide a row, so the result is identical to `_generateRowMatrixCache` with an empty filter.
     */
    private _generateUnfilteredRowMatrixCache(
        rowCount: number,
        rowData: IObjectArrayPrimitiveType<Partial<IRowData>>,
        defaultRowHeight: number
    ): IRowLayout {
        let rowTotalHeight = 0;
        const rowHeightAccumulation: number[] = [];
        const fallbackHeight = normalizeSheetDimension(defaultRowHeight, DEFAULT_WORKSHEET_ROW_HEIGHT, false);
        const rowGaps = this._gapConfig.rowGaps;
        for (let row = 0; row < rowCount; row++) {
            const rowDataItem = rowData[row];
            if (rowDataItem != null && !rowDataItem) {
                continue;
            }

            // Add gap BEFORE this row (the gap renders between the previous row and this one)
            rowTotalHeight += rowGaps?.[row]?.size ?? 0;
            rowTotalHeight += rowDataItem != null ? getRowDataHeight(rowDataItem, fallbackHeight) : fallbackHeight;
            rowHeightAccumulation.push(rowTotalHeight);
        }

        return {
            rowTotalHeight,
            rowHeightAccumulation,
        };
    }

    /**
     * Calc columnWidthAccumulation by columnData
     */
    private _generateColumnMatrixCache(
        colCount: number,
        columnData: IObjectArrayPrimitiveType<Partial<IColumnData>>,
        defaultColumnWidth: number
    ): { columnTotalWidth: number; columnWidthAccumulation: number[] } {
        let columnTotalWidth = 0;
        const columnWidthAccumulation: number[] = [];
        const fallbackWidth = normalizeSheetDimension(defaultColumnWidth, DEFAULT_WORKSHEET_COLUMN_WIDTH, false);

        const data = columnData;

        for (let c = 0; c < colCount; c++) {
            let columnWidth = fallbackWidth;

            if (data[c] != null) {
                const columnDataItem = data[c];

                if (!columnDataItem) {
                    continue;
                }
                if (columnDataItem.w !== undefined) {
                    columnWidth = normalizeSheetDimension(columnDataItem.w, 0);
                }

                if (columnDataItem.hd === BooleanNumber.TRUE) {
                    columnWidth = 0;
                }
            }

            // Add gap BEFORE this column (gap appears between column c-1 and column c)
            const gapSize = this._gapConfig.colGaps?.[c]?.size ?? 0;
            columnTotalWidth += gapSize;

            columnTotalWidth += columnWidth;
            columnWidthAccumulation.push(columnTotalWidth);
        }

        return {
            columnTotalWidth,
            columnWidthAccumulation,
        };
    }

    intersectMergeRange(row: number, column: number): boolean {
        const mergedData = this.worksheet.getMergedCell(row, column);
        return Boolean(mergedData);
    }

    protected _getOverflowBound(
        row: number,
        startColumn: number,
        endColumn: number,
        contentWidth: number,
        horizontalAlign = HorizontalAlign.LEFT
    ): number {
        let cumWidth = 0;
        const direction = startColumn > endColumn ? -1 : 1;
        for (let column = startColumn; direction === 1 ? column <= endColumn : column >= endColumn; column += direction) {
            const cell = this.getCell(row, column);
            if ((!isCellCoverable(cell) && column !== startColumn) || this.intersectMergeRange(row, column)) {
                if (column === startColumn) {
                    return column;
                }
                return Tools.clamp(column - direction, 0, this._columnWidthAccumulation.length - 1);
            }
            const { startX, endX } = getCellWithCoordByIndexCore(
                row,
                column,
                this.rowHeightAccumulation,
                this.columnWidthAccumulation,
                undefined,
                this.getGapSizeGetter()
            );
            if (horizontalAlign === HorizontalAlign.CENTER && column === startColumn) {
                cumWidth += (endX - startX) / 2;
            } else {
                cumWidth += endX - startX;
            }
            if (contentWidth < cumWidth) {
                return column;
            }
        }
        return direction === 1 ? endColumn : startColumn;
    }

    /**
     * Calculate data for row col & cell position.
     * This method should be called whenever a sheet is dirty.
     * Update position value to this._rowHeaderWidth & this._rowHeightAccumulation & this._columnHeaderHeight & this._columnWidthAccumulation.
     */
    protected _updateLayout(): void {
        if (!this.dirty) {
            return;
        }

        const {
            rowData,
            columnData,
            defaultRowHeight,
            defaultColumnWidth,
            rowCount,
            columnCount,
            rowHeader,
            columnHeader,
        } = this._worksheetData;

        const filteredOutRows = this._projection?.filteredOutRows;
        const cached = this._projectedRowLayout;
        let rowLayout: IRowLayout;
        if (cached && sameFilterMask(cached.filteredOutRows, filteredOutRows)) {
            rowLayout = cached;
        } else if (this._projection || this.worksheet.mayFilterRows()) {
            rowLayout = this._generateRowMatrixCache(rowCount, rowData, defaultRowHeight);
        } else {
            rowLayout = this._generateUnfilteredRowMatrixCache(rowCount, rowData, defaultRowHeight);
        }
        if (filteredOutRows) {
            this._projectedRowLayout = { filteredOutRows, ...rowLayout };
        }

        const { columnTotalWidth, columnWidthAccumulation } =
            this._generateColumnMatrixCache(
                columnCount,
                columnData,
                defaultColumnWidth
            );

        this._rowHeaderWidth =
            rowHeader.hidden !== BooleanNumber.TRUE
                ? this._dynamicallyUpdateRowHeaderWidth(rowHeader)
                : 0;
        this._columnHeaderHeight =
            columnHeader.hidden !== BooleanNumber.TRUE
                ? columnHeader.height
                : 0;

        this._rowTotalHeight = rowLayout.rowTotalHeight;
        this._rowHeightAccumulation = rowLayout.rowHeightAccumulation;
        this._columnTotalWidth = columnTotalWidth;
        this._columnWidthAccumulation = columnWidthAccumulation;

        this.makeDirty(false);
    }

    /**
     * Refresh cache after markDirty by SheetSkeletonManagerService.reCalculate()
     */
    calculate(): Nullable<SheetSkeleton> {
        this.resetCache();
        this._updateLayout();

        return this;
    }

    resetRangeCache(_ranges: IRange[]): void {
        // ...
    }

    private _dynamicallyUpdateRowHeaderWidth(rowHeader: {
        width: number;
    }): number {
        const SIZE_BY_EACH_CHARACTER = 8;
        const widthByComputation =
            `${this.worksheet.getRowCount()}`.length * SIZE_BY_EACH_CHARACTER;
        return Math.max(rowHeader.width, widthByComputation);
    }

    protected _hasUnMergedCellInRow(
        rowIndex: number,
        startColumn: number,
        endColumn: number
    ): boolean {
        const mergeData = this.worksheet.getMergeData();
        if (!mergeData) {
            return false;
        }

        for (let i = startColumn; i <= endColumn; i++) {
            const { isMerged, isMergedMainCell } =
                this.worksheet.getCellInfoInMergeData(rowIndex, i);

            if (!isMerged && !isMergedMainCell) {
                return true;
            }
        }

        return false;
    }

    /**
     * expand curr range if it's intersect with merge range.
     * @returns {IRange} expanded range because merge info.
     */
    expandRangeByMerge(range: IRange, inRefSelectionMode?: boolean): IRange {
        let { startRow, startColumn, endRow, endColumn } = range;
        const mergeData = this._worksheetData.mergeData;
        if (!mergeData) {
            return {
                startRow,
                startColumn,
                endRow,
                endColumn,
            };
        }

        let isSearching = true;
        const searchedMerge = new ObjectMatrix<boolean>();

        let searchedMergeSize = 0;
        let lastSearchedMergeCell: Nullable<IRange> = null;

        while (isSearching) {
            isSearching = false;

            for (const mergeRange of mergeData) {
                if (searchedMerge.getValue(mergeRange.startRow, mergeRange.startColumn)) {
                    continue;
                }

                const rect1 = {
                    startColumn,
                    startRow,
                    endColumn,
                    endRow,
                };

                if (getIntersectRange(rect1, mergeRange)) {
                    startRow = Math.min(startRow, mergeRange.startRow);
                    startColumn = Math.min(startColumn, mergeRange.startColumn);
                    endRow = Math.max(endRow, mergeRange.endRow);
                    endColumn = Math.max(endColumn, mergeRange.endColumn);
                    searchedMerge.setValue(mergeRange.startRow, mergeRange.startColumn, true);
                    isSearching = true;
                    searchedMergeSize++;
                    lastSearchedMergeCell = mergeRange;
                }
            }
        }

        /**
         * If the selected cell is merged cell, we need to adjust the selection range to the merged main cell in the formula reference selection scenario.
         * Must ensure that only one merged cell is involved in the selection and that the merged cell fully contains the selection range.
         */
        if (inRefSelectionMode && searchedMergeSize === 1 && Rectangle.contains(lastSearchedMergeCell!, range)) {
            return {
                startRow: lastSearchedMergeCell!.startRow,
                startColumn: lastSearchedMergeCell!.startColumn,
                endRow: lastSearchedMergeCell!.startRow,
                endColumn: lastSearchedMergeCell!.startColumn,
            };
        }

        return {
            startRow,
            startColumn,
            endRow,
            endColumn,
        } as IRange;
    }

    getColumnCount(): number {
        return this._columnWidthAccumulation.length;
    }

    getRowCount(): number {
        return this._rowHeightAccumulation.length;
    }

    /**
     * New version to get merge data.
     * @returns {ISelectionCell} The cell info with merge data
     */
    protected _getCellMergeInfo(row: number, column: number): ISelectionCell {
        return this.worksheet.getCellInfoInMergeData(row, column);
    }

    /**
     * Original name: getNoMergeCellPositionByIndex
     */
    getNoMergeCellWithCoordByIndex(
        rowIndex: number,
        columnIndex: number,
        header: boolean = true
    ): IPosition {
        const {
            rowHeightAccumulation,
            columnWidthAccumulation,
            rowHeaderWidthAndMarginLeft,
            columnHeaderHeightAndMarginTop,
        } = this;

        let { startY, endY, startX, endX } = getCellWithCoordByIndexCore(
            rowIndex,
            columnIndex,
            rowHeightAccumulation,
            columnWidthAccumulation,
            undefined,
            this.getGapSizeGetter()
        );

        if (header) {
            startY += columnHeaderHeightAndMarginTop;
            endY += columnHeaderHeightAndMarginTop;
            startX += rowHeaderWidthAndMarginLeft;
            endX += rowHeaderWidthAndMarginLeft;
        }

        return {
            startY,
            endY,
            startX,
            endX,
        };
    }

    /**
     * Get row index by offset y.
     */
    getRowIndexByOffsetY(
        offsetY: number,
        scaleY: number,
        scrollXY: { x: number; y: number },
        options?: IGetRowColByPosOptions
    ): number {
        const { rowHeightAccumulation } = this;
        const transformedOffsetY = getTransformOffsetY(
            offsetY,
            scaleY,
            scrollXY,
            this.columnHeaderHeightAndMarginTop
        );

        let row = searchArray(
            rowHeightAccumulation,
            transformedOffsetY,
            options?.firstMatch
        );

        if (options?.closeFirst) {
            // check if upper row was closer than current
            if (
                Math.abs(rowHeightAccumulation[row] - transformedOffsetY) <
                Math.abs(transformedOffsetY - (rowHeightAccumulation[row - 1] ?? 0))
            ) {
                row = row + 1;
            }
        }

        return row;
    }

    /**
     * Get column index by offset x.
     */
    getColumnIndexByOffsetX(
        evtOffsetX: number,
        scaleX: number,
        scrollXY: { x: number; y: number },
        options?: IGetRowColByPosOptions
    ): number {
        const offsetX = getTransformOffsetX(
            evtOffsetX,
            scaleX,
            scrollXY,
            this.rowHeaderWidthAndMarginLeft
        );
        const { columnWidthAccumulation } = this;
        let column = searchArray(
            columnWidthAccumulation,
            offsetX,
            options?.firstMatch
        );

        if (options?.closeFirst) {
            // check if upper column was closer than current
            if (
                Math.abs(columnWidthAccumulation[column] - offsetX) <
                Math.abs(offsetX - (columnWidthAccumulation[column - 1] ?? 0))
            ) {
                column = column + 1;
            }
        }

        return column;
    }

    /**
     * Get cell index by offset(o)
     * @param offsetX position X in viewport.
     * @param offsetY position Y in viewport.
     * @param scaleX render scene scale x-axis, scene.getAncestorScale
     * @param scaleY render scene scale y-axis, scene.getAncestorScale
     * @param scrollXY  render viewport scroll {x, y}, scene.getScrollXYByRelativeCoords, scene.getScrollXY
     * @param scrollXY.x
     * @param scrollXY.y
     */
    getCellIndexByOffset(
        offsetX: number,
        offsetY: number,
        scaleX: number,
        scaleY: number,
        scrollXY: { x: number; y: number },
        options?: IGetRowColByPosOptions
    ): { row: number; column: number } {
        const row = this.getRowIndexByOffsetY(
            offsetY,
            scaleY,
            scrollXY,
            options
        );
        const column = this.getColumnIndexByOffsetX(
            offsetX,
            scaleX,
            scrollXY,
            options
        );

        return {
            row,
            column,
        };
    }

    /**
     * Unlike getCellWithCoordByOffset, returning data doesn't include coord.
     */
    getCellByOffset(
        offsetX: number,
        offsetY: number,
        scaleX: number,
        scaleY: number,
        scrollXY: { x: number; y: number }
    ): Nullable<ICellInfo> {
        const cellIndex = this?.getCellIndexByOffset(
            offsetX,
            offsetY,
            scaleX,
            scaleY,
            scrollXY,
            { firstMatch: true } // for visible
        );
        if (!cellIndex) return null;

        const selectionCell: ISelectionCell =
            this.worksheet.getCellInfoInMergeData(
                cellIndex.row,
                cellIndex.column
            );
        return selectionCell;
    }

    /**
     * Return cell information corresponding to the current coordinates, including the merged cell object.
     * @param row Specified Row Coordinate
     * @param column Specified Column Coordinate
     */
    getCellWithCoordByIndex(
        row: number,
        column: number,
        header: boolean = true
    ): ICellWithCoord {
        const {
            rowHeightAccumulation,
            columnWidthAccumulation,
            rowHeaderWidthAndMarginLeft,
            columnHeaderHeightAndMarginTop,
        } = this;

        const primary: ICellWithCoord = getCellWithCoordByIndexCore(
            row,
            column,
            rowHeightAccumulation,
            columnWidthAccumulation,
            this.worksheet?.getCellInfoInMergeData(row, column),
            this.getGapSizeGetter()
        );
        const { isMerged, isMergedMainCell } = primary;
        let { startY, endY, startX, endX, mergeInfo } = primary;

        let offsetX = rowHeaderWidthAndMarginLeft;
        let offsetY = columnHeaderHeightAndMarginTop;
        if (header === false) {
            offsetX = 0;
            offsetY = 0;
        }

        startY += offsetY;
        endY += offsetY;
        startX += offsetX;
        endX += offsetX;

        mergeInfo.startY += offsetY;
        mergeInfo.endY += offsetY;
        mergeInfo.startX += offsetX;
        mergeInfo.endX += offsetX;

        // mergeInfo = mergeInfoOffset(mergeInfo, rowHeaderWidthAndMarginLeft, columnHeaderHeightAndMarginTop);

        return {
            actualRow: row,
            actualColumn: column,
            startX,
            startY,
            endX,
            endY,
            isMerged,
            isMergedMainCell,
            mergeInfo,
        };
    }

    /**
     * Get cell by pos(offsetX, offsetY). Combine getCellIndexByOffset and then getCellWithCoordByIndex.
     *
     * options.matchFirst true means get cell would skip all invisible cells.
     * @param offsetX position X in viewport.
     * @param offsetY position Y in viewport.
     * @param scaleX render scene scale x-axis, scene.getAncestorScale
     * @param scaleY render scene scale y-axis, scene.getAncestorScale
     * @param scrollXY render viewportScroll {x, y}
     * @param scrollXY.x horizontal scroll offset
     * @param scrollXY.y vertical scroll offset
     * @param options {IGetRowColByPosOptions}
     * @returns {ICellWithCoord} Selection data with coordinates
     */
    getCellWithCoordByOffset(
        offsetX: number,
        offsetY: number,
        scaleX: number,
        scaleY: number,
        scrollXY: { x: number; y: number },
        options?: IGetRowColByPosOptions
    ): ICellWithCoord {
        const { row, column } = this.getCellIndexByOffset(
            offsetX,
            offsetY,
            scaleX,
            scaleY,
            scrollXY,
            options
        );

        return this.getCellWithCoordByIndex(row, column);
    }

    /**
     * Original name: getOffsetByPositionX
     */
    getOffsetByColumn(column: number): number {
        const { columnWidthAccumulation, rowHeaderWidthAndMarginLeft } = this;

        const lastColumnIndex = columnWidthAccumulation.length - 1;
        const columnValue = columnWidthAccumulation[column];
        if (columnValue != null) {
            return columnValue + rowHeaderWidthAndMarginLeft;
        }

        if (column < 0) {
            return rowHeaderWidthAndMarginLeft;
        }

        return (
            columnWidthAccumulation[lastColumnIndex] +
            rowHeaderWidthAndMarginLeft
        );
    }

    /**
     * Original name: getOffsetByPositionY
     */
    getOffsetByRow(row: number): number {
        const { rowHeightAccumulation, columnHeaderHeightAndMarginTop } = this;
        const lastRowIndex = rowHeightAccumulation.length - 1;
        const rowValue = rowHeightAccumulation[row];
        if (rowValue != null) {
            return rowValue + columnHeaderHeightAndMarginTop;
        }

        if (row < 0) {
            return columnHeaderHeightAndMarginTop;
        }

        return (
            rowHeightAccumulation[lastRowIndex] + columnHeaderHeightAndMarginTop
        );
    }

    /**
     * Original name: getDecomposedOffset
     * Here, offsetX and offsetY are the coordinates in the main viewport, excluding the rowHeaderWidthAndMarginLeft and columnHeaderHeightAndMarginTop.
     */
    getOffsetRelativeToRowCol(
        offsetX: number,
        offsetY: number
    ): {
        row: number;
        column: number;
        columnOffset: number;
        rowOffset: number;
    } {
        const column = searchArray(this.columnWidthAccumulation, offsetX);
        const columnStart = (this._columnWidthAccumulation[column - 1] || 0) + this.getColGapSize(column);
        const columnOffset = offsetX - columnStart;

        const row = searchArray(this.rowHeightAccumulation, offsetY);
        const rowStart = (this._rowHeightAccumulation[row - 1] || 0) + this.getRowGapSize(row);
        const rowOffset = offsetY - rowStart;
        return {
            row,
            column,
            columnOffset,
            rowOffset,
        };
    }

    /**
     * Coordinates include the row and column headers. Defaults to the current viewport transform;
     * pass unit scales and zero scroll for Sheet model coordinates.
     */
    getCellIndexAndOffsetByPosition(
        offsetX: number,
        offsetY: number,
        scaleX: number = this._scaleX,
        scaleY: number = this._scaleY,
        scrollXY: { x: number; y: number } = { x: this._scrollX, y: this._scrollY }
    ): {
        row: number;
        rowOffset: number;
        column: number;
        columnOffset: number;
    } {
        const { actualRow, actualColumn, startX, startY } = this.getCellWithCoordByOffset(
            offsetX,
            offsetY,
            scaleX,
            scaleY,
            scrollXY
        );

        return {
            row: actualRow,
            rowOffset: offsetY - startY,
            column: actualColumn,
            columnOffset: offsetX - startX,
        };
    }

    protected _updateConfigAndGetDocumentModel(
        documentData: IDocumentData,
        horizontalAlign: HorizontalAlign,
        paddingData: IPaddingData,
        renderConfig?: IDocumentRenderConfig
    ): Nullable<DocumentDataModel> {
        if (!renderConfig) {
            return;
        }

        if (!documentData.body?.dataStream) {
            return;
        }

        if (!documentData.documentStyle) {
            documentData.documentStyle = {};
        }

        documentData.documentStyle.marginTop = paddingData.t ?? 0;
        documentData.documentStyle.marginBottom = paddingData.b ?? 2;
        documentData.documentStyle.marginLeft = paddingData.l ?? 2;
        documentData.documentStyle.marginRight = paddingData.r ?? 2;

        // Fix https://github.com/dream-num/univer/issues/1586
        documentData.documentStyle.pageSize = {
            width: Number.POSITIVE_INFINITY,
            height: Number.POSITIVE_INFINITY,
        };
        documentData.documentStyle.documentFlavor = DocumentFlavor.UNSPECIFIED;
        documentData.documentStyle.paragraphLineGapDefault = 0;

        documentData.documentStyle.renderConfig = {
            ...documentData.documentStyle.renderConfig,
            ...renderConfig,
        };

        const paragraphs = documentData.body.paragraphs || [];

        for (const paragraph of paragraphs) {
            if (!paragraph.paragraphStyle) {
                paragraph.paragraphStyle = {};
            }

            paragraph.paragraphStyle.horizontalAlign = horizontalAlign;
        }

        return new DocumentDataModel(documentData);
    }

    override dispose(): void {
        super.dispose();
        this._gapConfigChanged$.complete();
        this._projectedRowLayout = undefined;

        this._rowHeightAccumulation = [];
        this._columnWidthAccumulation = [];
        this._rowTotalHeight = 0;
        this._columnTotalWidth = 0;
        this._rowHeaderWidth = 0;
        this._columnHeaderHeight = 0;

        this._worksheetData = null as unknown as IWorksheetData;
        this._cellData = null as unknown as ObjectMatrix<Nullable<ICellData>>;
        this._styles = null as unknown as Styles;
        //@ts-ignore
        this.worksheet = null as unknown as Worksheet;
    }
}

/**
 * Not same as getCellWithCoordByIndex, Only the coordinates of the corresponding cells in rows and columns are considered, without taking into account the merged data.
 *
 * @param row
 * @param column
 * @param rowHeightAccumulation
 * @param columnWidthAccumulation
 * @param rowGapSize Gap size (px) BEFORE this row. The cell startY is shifted by this amount.
 * @param colGapSize Gap size (px) BEFORE this column. The cell startX is shifted by this amount.
 */
export function getCellCoordByIndexSimple(
    row: number,
    column: number,
    rowHeightAccumulation: number[],
    columnWidthAccumulation: number[],
    rowGapSize: number = 0,
    colGapSize: number = 0
): IPosition {
    const startRow = row - 1;
    const startColumn = column - 1;

    // Gap is included in the accumulation before the cell's height.
    // So startY (bottom of prev row) + gap = actual cell top.
    const startY = (rowHeightAccumulation[startRow] || 0) + rowGapSize;
    let endY = rowHeightAccumulation[row];

    if (endY == null) {
        endY = rowHeightAccumulation[rowHeightAccumulation.length - 1];
    }

    const startX = (columnWidthAccumulation[startColumn] || 0) + colGapSize;
    let endX = columnWidthAccumulation[column];

    if (endX == null) {
        endX = columnWidthAccumulation[columnWidthAccumulation.length - 1];
    }

    return {
        startY,
        endY,
        startX,
        endX,
    };
}

/**
 * @description Get the cell position information of the specified row and column, including the position of the cell and the merge info
 * @param {number} row The row index of the cell
 * @param {number} column The column index of the cell
 * @param {number[]} rowHeightAccumulation The accumulated height of each row
 * @param {number[]} columnWidthAccumulation The accumulated width of each column
 * @param {ICellInfo} mergeDataInfo The merge information of the cell
 * @param {IGapSizeGetter} gapSizeGetter Optional getter for gap sizes before specific rows/columns
 * @returns {ICellWithCoord} The cell position information of the specified row and column, including the position information of the cell and the merge information of the cell
 */
export function getCellWithCoordByIndexCore(
    row: number,
    column: number,
    rowHeightAccumulation: number[],
    columnWidthAccumulation: number[],
    mergeDataInfo: Nullable<ICellInfo>,
    gapSizeGetter?: IGapSizeGetter
): ICellWithCoord {
    const actualRow = Tools.clamp(row, 0, rowHeightAccumulation.length - 1);
    const actualColumn = Tools.clamp(column, 0, columnWidthAccumulation.length - 1);
    const position = getCellCoordByIndexSimple(
        actualRow,
        actualColumn,
        rowHeightAccumulation,
        columnWidthAccumulation,
        gapSizeGetter?.row(actualRow) ?? 0,
        gapSizeGetter?.col(actualColumn) ?? 0
    );
    const {
        isMerged,
        isMergedMainCell,
        startRow,
        startColumn,
        endRow,
        endColumn,
    } = mergeDataInfo ?? {
        isMerged: false,
        isMergedMainCell: false,
        startRow: actualRow,
        startColumn: actualColumn,
        endRow: actualRow,
        endColumn: actualColumn,
    };
    const mergeInfo = { ...position, startRow, startColumn, endRow, endColumn };
    const hasMergeBounds = isMerged ? startRow !== -1 && startColumn !== -1 : endRow !== -1 && endColumn !== -1;
    if (hasMergeBounds) {
        if (isMerged) {
            const mergeRowGapSize = gapSizeGetter?.row(startRow) ?? 0;
            const mergeColGapSize = gapSizeGetter?.col(startColumn) ?? 0;
            mergeInfo.startY = (rowHeightAccumulation[startRow - 1] ?? 0) + mergeRowGapSize;
            mergeInfo.startX = (columnWidthAccumulation[startColumn - 1] ?? 0) + mergeColGapSize;
        }
        mergeInfo.endY = rowHeightAccumulation[endRow] ?? rowHeightAccumulation[rowHeightAccumulation.length - 1];
        mergeInfo.endX = columnWidthAccumulation[endColumn] ?? columnWidthAccumulation[columnWidthAccumulation.length - 1];
    }
    return { ...position, isMerged, isMergedMainCell, actualRow, actualColumn, mergeInfo };
}

/**
 * Get x in sheet coordinate. Already handled scrolling and zooming.
 * @param offsetX Offset value from PointerEvent in canvas element.
 * @param scaleX from scene.getAncestorScale
 * @param scrollXY Scroll value of viewport
 * @param scrollXY.x horizontal scroll offset
 * @param scrollXY.y vertical scroll offset
 * @returns {number} x in sheet coordinate.
 */
export function getTransformOffsetX(
    offsetX: number,
    scaleX: number,
    scrollXY: { x: number; y: number },
    rowHeaderWidth: number
): number {
    const { x: scrollX } = scrollXY;

    // so we should map physical positions to ideal positions
    const afterOffsetX = offsetX / scaleX + scrollX - rowHeaderWidth; //this.rowHeaderWidthAndMarginLeft;

    return afterOffsetX;
}

/**
 * @param offsetY
 * @param scaleY
 * @param scrollXY
 * @param scrollXY.x horizontal scroll offset
 * @param scrollXY.y vertical scroll offset
 */
export function getTransformOffsetY(
    offsetY: number,
    scaleY: number,
    scrollXY: { x: number; y: number },
    columnHeight: number
): number {
    const { y: scrollY } = scrollXY;

    // these values are not affected by zooming (ideal positions)
    return offsetY / scaleY + scrollY - columnHeight;
}

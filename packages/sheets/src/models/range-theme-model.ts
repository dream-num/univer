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

import type { ICellDataForSheetInterceptor, IRange, Nullable, Workbook, Worksheet } from '@univerjs/core';
import {
    composeStyles,
    Disposable,
    generateRandomId,
    Inject,
    InterceptorEffectEnum,
    IResourceManagerService,
    IUniverInstanceService,
    Optional,
    Rectangle,
    RTree,
    UniverInstanceType,
} from '@univerjs/core';
import { ISheetRowFilteredService } from '@univerjs/engine-formula';
import { Subject } from 'rxjs';
import type { IRangeThemeStyleItem, IRangeThemeStyleJSON } from './range-theme-util';
import { INTERCEPTOR_POINT, RangeThemeInterceptorId } from '../services/sheet-interceptor/interceptor-const';
import { SheetInterceptorService } from '../services/sheet-interceptor/sheet-interceptor.service';
import { RangeThemeStyle } from './range-theme-util';
import { buildInThemes } from './range-themes/build-in-theme.factory';
import { defaultRangeThemeStyle, defaultRangeThemeStyleJSONWithLastRowStyle } from './range-themes/default';
import { ZebraCrossingCache } from './zebra-crossing-cache';

export interface IRangeThemeRangeInfo {
    range: IRange;
    unitId: string;
    subUnitId: string;
}

export interface IRangeThemeStyleRule {
    rangeInfo: IRangeThemeRangeInfo;
    themeName: string;
}

interface ISheetRangeThemeModelJSON {
    rangeThemeStyleRuleMap: Record<string, IRangeThemeStyleRule>;
    rangeThemeStyleMapJson: Record<string, IRangeThemeStyleJSON>;
}

interface IRowVisibilityCache {
    hiddenRows: Set<number>;
    pendingRows: Set<number>;
    pendingRevision: number;
    rowFilteredVersion: number;
}

interface IZebraCrossingCacheEntry {
    cache: ZebraCrossingCache;
    version: number;
}

const SHEET_RANGE_THEME_MODEL_PLUGIN = 'SHEET_RANGE_THEME_MODEL_PLUGIN';
// Bound both the per-sheet queue and the temporary changes collected during a visibility check.
const MAX_PENDING_VISIBILITY_ROWS = 4096;

export class SheetRangeThemeModel extends Disposable {
    private _rangeThemeStyleMap: Map<string, Map<string, RangeThemeStyle>> = new Map();
    private _rangeThemeStyleRuleMap: Map<string, Map<string, IRangeThemeStyleRule>> = new Map();
    private _rTreeCollection: Map<string, RTree> = new Map();
    private _defaultRangeThemeMap: Map<string, RangeThemeStyle> = new Map();
    /**
     * This map is used to cache zebra crossing toggle ranges for each unitId and subUnitId, IRangeThemeStyleRule id
     */
    private _zebraCrossingCacheMap: Map<string, Map<string, Map<string, IZebraCrossingCacheEntry | undefined>>> = new Map();

    private readonly _rowVisibility = new Map<string, Map<string, IRowVisibilityCache>>();
    private readonly _visibilityVersion = new Map<string, Map<string, number>>();
    private readonly _scanningRowVisibility = new Map<string, Set<string>>();

    private _rangeThemeMapChanged$ = new Subject<{ type: 'add' | 'remove'; styleName: string }>();
    public rangeThemeMapChange$ = this._rangeThemeMapChanged$.asObservable();

    constructor(
        @Inject(SheetInterceptorService) private _sheetInterceptorService: SheetInterceptorService,
        @Inject(IResourceManagerService) private _resourceManagerService: IResourceManagerService,
        @Inject(IUniverInstanceService) private readonly _univerInstanceService: IUniverInstanceService,
        @Optional(ISheetRowFilteredService) private readonly _sheetRowFilteredService?: ISheetRowFilteredService
    ) {
        super();
        this._registerIntercept();
        this._initSnapshot();
        this._initDefaultTheme();
    }

    private _initDefaultTheme() {
        this.registerDefaultRangeTheme(defaultRangeThemeStyle);
        this.registerDefaultRangeTheme(defaultRangeThemeStyleJSONWithLastRowStyle);
        for (const theme of buildInThemes) {
            this.registerDefaultRangeTheme(theme);
        }
    }

    private _ensureRangeThemeStyleMap(unitId: string) {
        if (!this._rangeThemeStyleMap.has(unitId)) {
            this._rangeThemeStyleMap.set(unitId, new Map());
        }
        return this._rangeThemeStyleMap.get(unitId)!;
    }

    private _ensureRangeThemeStyleRuleMap(unitId: string) {
        if (!this._rangeThemeStyleRuleMap.has(unitId)) {
            this._rangeThemeStyleRuleMap.set(unitId, new Map());
        }
        return this._rangeThemeStyleRuleMap.get(unitId)!;
    }

    private _ensureRTreeCollection(unitId: string) {
        if (!this._rTreeCollection.has(unitId)) {
            this._rTreeCollection.set(unitId, new RTree());
        }
        return this._rTreeCollection.get(unitId)!;
    }

    public getDefaultRangeThemeStyle(name: string): RangeThemeStyle {
        return this._defaultRangeThemeMap.get(name)!;
    }

    public getCustomRangeThemeStyle(unitId: string, name: string): RangeThemeStyle | undefined {
        return this._ensureRangeThemeStyleMap(unitId).get(name);
    }

    private _getVisibilityVersion(unitId: string, subUnitId: string): number {
        return this._visibilityVersion.get(unitId)?.get(subUnitId) ?? 0;
    }

    private _bumpVisibilityVersion(unitId: string, subUnitId: string): number {
        let subUnitMap = this._visibilityVersion.get(unitId);
        if (!subUnitMap) {
            subUnitMap = new Map();
            this._visibilityVersion.set(unitId, subUnitMap);
        }
        const nextVersion = (subUnitMap.get(subUnitId) ?? 0) + 1;
        subUnitMap.set(subUnitId, nextVersion);
        return nextVersion;
    }

    private _isScanningRowVisibility(unitId: string, subUnitId: string): boolean {
        return this._scanningRowVisibility.get(unitId)?.has(subUnitId) ?? false;
    }

    private _setScanningRowVisibility(unitId: string, subUnitId: string, scanning: boolean): void {
        if (scanning) {
            let sheets = this._scanningRowVisibility.get(unitId);
            if (!sheets) {
                sheets = new Set();
                this._scanningRowVisibility.set(unitId, sheets);
            }
            sheets.add(subUnitId);
            return;
        }
        const sheets = this._scanningRowVisibility.get(unitId);
        sheets?.delete(subUnitId);
        if (sheets?.size === 0) {
            this._scanningRowVisibility.delete(unitId);
        }
    }

    private _clearSheetZebraState(unitId: string, subUnitId: string): void {
        const unitCacheMap = this._zebraCrossingCacheMap.get(unitId);
        unitCacheMap?.delete(subUnitId);
        if (unitCacheMap?.size === 0) {
            this._zebraCrossingCacheMap.delete(unitId);
        }

        const unitVisibilityMap = this._rowVisibility.get(unitId);
        unitVisibilityMap?.delete(subUnitId);
        if (unitVisibilityMap?.size === 0) {
            this._rowVisibility.delete(unitId);
        }

        const unitVersionMap = this._visibilityVersion.get(unitId);
        unitVersionMap?.delete(subUnitId);
        if (unitVersionMap?.size === 0) {
            this._visibilityVersion.delete(unitId);
        }
    }

    private _getRowFilteredVersion(): number {
        return this._sheetInterceptorService.getRowFilteredVersion()
            + (this._sheetRowFilteredService?.getVersion?.() ?? 0);
    }

    private _canRecheckRowsIncrementally(sheet: Worksheet): boolean {
        const interceptorIndependent = this._sheetInterceptorService.areRowFiltersIndependent();
        if (!(interceptorIndependent ?? !sheet.mayFilterRows())) {
            return false;
        }
        if (this._sheetRowFilteredService) {
            return this._sheetRowFilteredService.areRowFiltersIndependent?.() === true;
        }
        return true;
    }

    private _isRowHiddenForTheme(sheet: Worksheet, row: number): boolean {
        return !sheet.getRowVisible(row)
            || sheet.getRowManager().getRowHeight(row) === 0
            || !!this._sheetRowFilteredService?.getRowFiltered(sheet.getUnitId(), sheet.getSheetId(), row);
    }

    public refreshSheetRowVisibleFuncSet(unitId: string, subUnitId: string) {
        if (this._isScanningRowVisibility(unitId, subUnitId)) {
            return;
        }

        const scanStartVersion = this._getVisibilityVersion(unitId, subUnitId);
        const scanStartRowFilteredVersion = this._getRowFilteredVersion();
        const previousCache = this._rowVisibility.get(unitId)?.get(subUnitId);
        const scanStartRevision = previousCache?.pendingRevision;
        const hiddenRows = new Set<number>();
        const sheet = this._univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId);
        if (!sheet) {
            return;
        }
        this._setScanningRowVisibility(unitId, subUnitId, true);
        try {
            const rowCount = sheet.getRowCount();
            for (let row = 0; row < rowCount; row++) {
                if (this._isRowHiddenForTheme(sheet, row)) {
                    hiddenRows.add(row);
                }
            }
        } finally {
            this._setScanningRowVisibility(unitId, subUnitId, false);
        }

        // If another invalidation arrived during the scan, do not publish stale visibility.
        if (
            this._getVisibilityVersion(unitId, subUnitId) !== scanStartVersion
            || this._getRowFilteredVersion() !== scanStartRowFilteredVersion
            || previousCache?.pendingRevision !== scanStartRevision
        ) {
            return;
        }

        if (!this._rowVisibility.has(unitId)) {
            this._rowVisibility.set(unitId, new Map());
        }
        this._rowVisibility.get(unitId)!.set(subUnitId, {
            hiddenRows,
            pendingRows: new Set(),
            pendingRevision: 0,
            rowFilteredVersion: scanStartRowFilteredVersion,
        });
        this._bumpVisibilityVersion(unitId, subUnitId);
    }

    private _refreshHiddenRows(unitId: string, subUnitId: string, invalidateExisting: boolean): Set<number> | undefined {
        if (invalidateExisting) {
            this._invalidateSheetVisibility(unitId, subUnitId);
        }
        this.refreshSheetRowVisibleFuncSet(unitId, subUnitId);
        return this._rowVisibility.get(unitId)?.get(subUnitId)?.hiddenRows;
    }

    private _getHiddenRows(unitId: string, subUnitId: string): Set<number> | undefined {
        const currentRowFilteredVersion = this._getRowFilteredVersion();
        const cache = this._rowVisibility.get(unitId)?.get(subUnitId);
        if (!cache || cache.rowFilteredVersion !== currentRowFilteredVersion) {
            return this._refreshHiddenRows(unitId, subUnitId, Boolean(cache));
        }
        const { hiddenRows: cachedHiddenRows, pendingRows, pendingRevision } = cache;
        if (!pendingRows.size) {
            return cachedHiddenRows;
        }

        const sheet = this._univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId);
        if (!sheet) {
            return;
        }
        if (!this._canRecheckRowsIncrementally(sheet)) {
            return this._refreshHiddenRows(unitId, subUnitId, true);
        }
        const changes: { row: number; isRowHidden: boolean }[] = [];
        this._setScanningRowVisibility(unitId, subUnitId, true);
        try {
            for (const row of pendingRows) {
                const isRowHidden = this._isRowHiddenForTheme(sheet, row);
                // Interceptors can enqueue another edit, even to a row already in the set.
                if (cache.pendingRevision !== pendingRevision) {
                    return;
                }
                if (cachedHiddenRows.has(row) !== isRowHidden) {
                    changes.push({ row, isRowHidden });
                }
            }
        } finally {
            this._setScanningRowVisibility(unitId, subUnitId, false);
        }

        if (
            this._rowVisibility.get(unitId)?.get(subUnitId) !== cache
            || this._getRowFilteredVersion() !== currentRowFilteredVersion
        ) {
            return;
        }
        pendingRows.clear();
        for (const { row, isRowHidden } of changes) {
            if (isRowHidden) {
                cachedHiddenRows.add(row);
            } else {
                cachedHiddenRows.delete(row);
            }
        }
        if (changes.length) {
            this._bumpVisibilityVersion(unitId, subUnitId);
        }
        return cachedHiddenRows;
    }

    private _ensureZebraCrossingCacheMap(unitId: string, subUnitId: string) {
        if (!this._zebraCrossingCacheMap.has(unitId)) {
            this._zebraCrossingCacheMap.set(unitId, new Map());
        }
        const subUnitMap = this._zebraCrossingCacheMap.get(unitId)!;
        if (!subUnitMap.has(subUnitId)) {
            subUnitMap.set(subUnitId, new Map());
        }
        return subUnitMap.get(subUnitId)!;
    }

    /**
     * Register range theme styles
     * @param {string} themeName
     * @param {IRangeThemeRangeInfo} rangeInfo
     */
    registerRangeThemeRule(themeName: string, rangeInfo: IRangeThemeRangeInfo): void {
        const { unitId, subUnitId, range } = rangeInfo;
        const id = generateRandomId();
        const ruleMap = this._ensureRangeThemeStyleRuleMap(unitId);
        const rTreeCollection = this._ensureRTreeCollection(unitId);
        ruleMap.set(id, { rangeInfo, themeName });
        rTreeCollection.insert({ unitId, sheetId: subUnitId, range, id });

        // A new rule has no stripes yet. It can reuse the sheet's row visibility.
        this._ensureZebraCrossingCacheMap(unitId, subUnitId).set(id, undefined);
    }

    getRegisteredRangeThemeStyle(rangeInfo: IRangeThemeRangeInfo): string | undefined {
        const { unitId, subUnitId, range } = rangeInfo;
        const rTreeCollection = this._ensureRTreeCollection(unitId);
        const themes = Array.from(rTreeCollection.bulkSearch([{ unitId, sheetId: subUnitId, range }]));
        if (themes[0]) {
            const themeRuleMap = this._ensureRangeThemeStyleRuleMap(unitId);
            const themeRule = themeRuleMap.get(themes[0] as string);
            if (themeRule) {
                return themeRule.themeName;
            }
        }
        return undefined;
    }

    /** @internal */
    markZebraCrossingCacheDirty(unitId: string, subUnitId: string, rows?: Iterable<number | IRange>): void {
        if (!rows) {
            this._invalidateSheetVisibility(unitId, subUnitId);
            return;
        }
        const cache = this._rowVisibility.get(unitId)?.get(subUnitId);
        if (!cache && !this._isScanningRowVisibility(unitId, subUnitId)) {
            return;
        }
        const sheet = this._univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId);
        if (!sheet) {
            return;
        }
        const lastRow = sheet.getRowCount() - 1;
        // When the whole sheet is affected a single lazy scan already covers every pending row.
        const pendingLimit = Math.min(MAX_PENDING_VISIBILITY_ROWS, lastRow);
        let canRecheckIncrementally: boolean | undefined;
        for (const item of rows) {
            const start = Math.max(0, typeof item === 'number' ? item : item.startRow);
            const end = Math.min(lastRow, typeof item === 'number' ? item : item.endRow);
            if (!Number.isInteger(start) || !Number.isInteger(end) || start > end) {
                continue;
            }
            if (canRecheckIncrementally === undefined) {
                canRecheckIncrementally = this._canRecheckRowsIncrementally(sheet);
            }
            // Check large ranges before expanding them, then count distinct rows across edits.
            if (!cache || !canRecheckIncrementally || end - start + 1 > pendingLimit) {
                this._invalidateSheetVisibility(unitId, subUnitId);
                return;
            }
            cache.pendingRevision++;
            for (let row = start; row <= end; row++) {
                cache.pendingRows.add(row);
                if (cache.pendingRows.size > pendingLimit) {
                    this._invalidateSheetVisibility(unitId, subUnitId);
                    return;
                }
            }
        }
    }

    private _invalidateSheetVisibility(unitId: string, subUnitId: string): void {
        this._rowVisibility.get(unitId)?.delete(subUnitId);
        if (
            this._zebraCrossingCacheMap.get(unitId)?.get(subUnitId)?.size ||
            this._visibilityVersion.get(unitId)?.has(subUnitId) ||
            this._isScanningRowVisibility(unitId, subUnitId)
        ) {
            this._bumpVisibilityVersion(unitId, subUnitId);
        }
    }

    refreshZebraCrossingCacheBySheet(unitId: string, subUnitId: string): void {
        const cacheMap = this._zebraCrossingCacheMap.get(unitId)?.get(subUnitId);
        if (!cacheMap?.size) {
            return;
        }

        const ruleMap = this._ensureRangeThemeStyleRuleMap(unitId);
        cacheMap.forEach((_entry, id) => {
            if (!ruleMap.has(id)) {
                cacheMap.delete(id);
            }
        });
        if (!cacheMap.size) {
            this._clearSheetZebraState(unitId, subUnitId);
            return;
        }

        if (!this._rowVisibility.get(unitId)?.has(subUnitId)) {
            this.refreshSheetRowVisibleFuncSet(unitId, subUnitId);
        } else {
            this._bumpVisibilityVersion(unitId, subUnitId);
        }
    }

    /** @internal */
    replaceRangeThemeRule(
        oldThemeName: string,
        newThemeName: string,
        rangeInfo: IRangeThemeRangeInfo,
        oldRangeInfo: IRangeThemeRangeInfo = rangeInfo
    ): void {
        const { unitId, subUnitId, range } = rangeInfo;
        if (oldRangeInfo.unitId !== unitId || oldRangeInfo.subUnitId !== subUnitId) {
            if (oldThemeName) {
                this.removeRangeThemeRule(oldThemeName, oldRangeInfo);
            }
            if (newThemeName) {
                this.registerRangeThemeRule(newThemeName, rangeInfo);
            }
            return;
        }

        if (!newThemeName) {
            if (oldThemeName) {
                this.removeRangeThemeRule(oldThemeName, oldRangeInfo);
            }
            return;
        }

        const rTreeCollection = this._ensureRTreeCollection(unitId);
        const themes = Array.from(rTreeCollection.bulkSearch([{ unitId, sheetId: subUnitId, range: oldRangeInfo.range }]));
        const themeRuleMap = this._ensureRangeThemeStyleRuleMap(unitId);

        let targetId: string | undefined;
        for (let i = 0; i < themes.length; i++) {
            const candidateId = themes[i] as string;
            const themeRule = themeRuleMap.get(candidateId);
            if (themeRule && themeRule.themeName === oldThemeName && Rectangle.equals(themeRule.rangeInfo.range, oldRangeInfo.range)) {
                targetId = candidateId;
                break;
            }
        }

        if (!targetId) {
            this.registerRangeThemeRule(newThemeName, rangeInfo);
            return;
        }

        const targetRule = themeRuleMap.get(targetId)!;
        const sameRange = Rectangle.equals(targetRule.rangeInfo.range, range);
        // Match remove-then-register ordering in both the RTree and rule map so save/reopen keeps overlap precedence.
        rTreeCollection.remove({ unitId, sheetId: subUnitId, range: targetRule.rangeInfo.range, id: targetId });
        themeRuleMap.delete(targetId);
        targetRule.themeName = newThemeName;
        if (!sameRange) {
            targetRule.rangeInfo = { unitId, subUnitId, range: { ...range } };
            this._ensureZebraCrossingCacheMap(unitId, subUnitId).set(targetId, undefined);
        }
        themeRuleMap.set(targetId, targetRule);
        rTreeCollection.insert({ unitId, sheetId: subUnitId, range: targetRule.rangeInfo.range, id: targetId });
    }

    removeRangeThemeRule(themeName: string, rangeInfo: IRangeThemeRangeInfo): void {
        const { unitId, subUnitId, range } = rangeInfo;
        const rTreeCollection = this._ensureRTreeCollection(unitId);
        const themes = Array.from(rTreeCollection.bulkSearch([{ unitId, sheetId: subUnitId, range }]));
        const themeRuleMap = this._ensureRangeThemeStyleRuleMap(unitId);
        for (let i = 0; i < themes.length; i++) {
            const themeRule = themeRuleMap.get(themes[i] as string);
            if (themeRule && themeRule.themeName === themeName) {
                themeRuleMap.delete(themes[i] as string);
                rTreeCollection.remove({ unitId, sheetId: subUnitId, range, id: themes[i] as string });

                // remove zebra crossing cache
                const subUnitCacheMap = this._zebraCrossingCacheMap.get(unitId)?.get(subUnitId);
                subUnitCacheMap?.delete(themes[i] as string);
                if (!subUnitCacheMap?.size) {
                    this._clearSheetZebraState(unitId, subUnitId);
                }
                break;
            }
        }
    }

    registerDefaultRangeTheme(rangeThemeStyle: RangeThemeStyle): void {
        this._defaultRangeThemeMap.set(rangeThemeStyle.getName(), rangeThemeStyle);
        this._rangeThemeMapChanged$.next({ type: 'add', styleName: rangeThemeStyle.getName() });
    }

    unRegisterDefaultRangeTheme(themeName: string): void {
        this._defaultRangeThemeMap.delete(themeName);
        this._rangeThemeMapChanged$.next({ type: 'remove', styleName: themeName });
    }

    getRegisteredRangeThemes(): string[] {
        return Array.from(this._defaultRangeThemeMap.keys());
    }

    /**
     * Register custom range theme style.
     * @param {string} unitId The unit id.
     * @param {RangeThemeStyle} rangeThemeStyle The range theme style.
     */
    registerRangeThemeStyle(unitId: string, rangeThemeStyle: RangeThemeStyle): void {
        this._ensureRangeThemeStyleMap(unitId).set(rangeThemeStyle.getName(), rangeThemeStyle);
        this._rangeThemeMapChanged$.next({ type: 'add', styleName: rangeThemeStyle.getName() });
    }

    /**
     *  Unregister custom range theme style.
     * @param {string} unitId The unit id.
     * @param {string} name The name of the range theme style.
     */
    unregisterRangeThemeStyle(unitId: string, name: string): void {
        this._ensureRangeThemeStyleMap(unitId).delete(name);
        this._rangeThemeMapChanged$.next({ type: 'remove', styleName: name });
    }

    /**
     * Gets all custom register themes
     * @param {string} unitId Which unit to register the range theme style.
     * @return {string[]} The array of all custom registered themes.
     */
    getALLRegisteredTheme(unitId: string): string[] {
        return Array.from(this._ensureRangeThemeStyleMap(unitId).keys());
    }

    getRangeThemeStyle(unitId: string, name: string): RangeThemeStyle {
        if (this._defaultRangeThemeMap.has(name)) {
            return this._defaultRangeThemeMap.get(name)!;
        }
        return this._ensureRangeThemeStyleMap(unitId).get(name)!;
    }

    public getCellStyle(unitId: string, subUnitId: string, row: number, col: number): Nullable<IRangeThemeStyleItem> {
        const range = { startRow: row, startColumn: col, endRow: row, endColumn: col };
        const rTreeCollection = this._ensureRTreeCollection(unitId);
        const themes = Array.from(rTreeCollection.bulkSearch([{ unitId, sheetId: subUnitId, range }]));
        if (themes[0]) {
            const id = themes[0] as string;
            const themeRuleMap = this._ensureRangeThemeStyleRuleMap(unitId);
            const themeRule = themeRuleMap.get(id);
            if (themeRule) {
                const { rangeInfo, themeName } = themeRule;
                const theme = this.getRangeThemeStyle(unitId, themeName);
                if (!theme) {
                    return undefined;
                }

                const offsetRow = row - rangeInfo.range.startRow;
                const offsetCol = col - rangeInfo.range.startColumn;

                if (this._isScanningRowVisibility(unitId, subUnitId)) {
                    return theme.getStyle(offsetRow, offsetCol, row === rangeInfo.range.endRow, col === rangeInfo.range.endColumn, false);
                }

                // Retry once if an interceptor invalidated the visibility being read.
                const hiddenRows = this._getHiddenRows(unitId, subUnitId) ?? this._getHiddenRows(unitId, subUnitId);
                if (!hiddenRows) {
                    return theme.getStyle(offsetRow, offsetCol, row === rangeInfo.range.endRow, col === rangeInfo.range.endColumn, false);
                }

                let lastVisibleRow = rangeInfo.range.endRow;
                while (lastVisibleRow >= rangeInfo.range.startRow && hiddenRows.has(lastVisibleRow)) {
                    lastVisibleRow--;
                }

                const version = this._getVisibilityVersion(unitId, subUnitId);
                const cacheMap = this._ensureZebraCrossingCacheMap(unitId, subUnitId);
                let entry = cacheMap.get(id);
                if (!entry || entry.version !== version) {
                    const cache = entry?.cache ?? new ZebraCrossingCache();
                    cache.refresh(rangeInfo.range, (r) => !hiddenRows.has(r));
                    entry = { cache, version };
                    cacheMap.set(id, entry);
                }
                const isToggled = entry.cache.getIsToggled(row);
                return theme.getStyle(offsetRow, offsetCol, row === lastVisibleRow, col === rangeInfo.range.endColumn, isToggled);
            }
        }
        return undefined;
    }

    private _registerIntercept(): void {
        this.disposeWithMe(this._sheetInterceptorService.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            id: RangeThemeInterceptorId,
            effect: InterceptorEffectEnum.Style,
            handler: (cell, context, next) => {
                const { row, col, unitId, subUnitId } = context;

                const style = this.getCellStyle(unitId, subUnitId, row, col);

                if (style) {
                    const newCell: ICellDataForSheetInterceptor = (!cell || cell === context.rawData) ? { ...context.rawData } : cell;
                    const inheritedStyle = newCell.themeStyle;
                    if (!inheritedStyle) {
                        newCell.themeStyle = style;
                        return next(newCell);
                    }
                    newCell.themeStyle = composeStyles(style, inheritedStyle);
                    if (style.bd && inheritedStyle?.bd) {
                        newCell.themeStyle.bd = { ...style.bd, ...inheritedStyle.bd };
                    }
                    return next(newCell);
                }

                return next(cell);
            },
        }));
    }

    toJson(unitId: string) {
        // deserialize registered range theme style rule
        const ruleMap = this._ensureRangeThemeStyleRuleMap(unitId);
        // deserialize custom range theme style
        const rangeThemeStyleMap = this._ensureRangeThemeStyleMap(unitId);

        if (rangeThemeStyleMap.size === 0 && ruleMap.size === 0) {
            return '{}';
        }

        const rangeThemeStyleRuleMap: Record<string, IRangeThemeStyleRule> = {};
        ruleMap.forEach((value, key) => {
            rangeThemeStyleRuleMap[key] = value;
        });

        const rangeThemeStyleMapJson: Record<string, IRangeThemeStyleJSON> = {};
        rangeThemeStyleMap.forEach((value, key) => {
            rangeThemeStyleMapJson[key] = value.toJson();
        });

        return JSON.stringify({
            rangeThemeStyleRuleMap,
            rangeThemeStyleMapJson,
        });
    }

    fromJSON(unitId: string, json: ISheetRangeThemeModelJSON) {
        const { rangeThemeStyleRuleMap: rangeThemeStyleRuleMapJSON, rangeThemeStyleMapJson } = json;

        if (rangeThemeStyleRuleMapJSON) {
            Object.keys(rangeThemeStyleRuleMapJSON).forEach((key) => {
                const ruleMap = rangeThemeStyleRuleMapJSON[key];
                const { themeName, rangeInfo } = ruleMap;
                // TODO Due to design issues, we will skip table-related theme registration.
                // Here the table needs to have its own rangeTheme to be independent
                if (!themeName.startsWith('table')) {
                    this.registerRangeThemeRule(themeName, rangeInfo);
                    const rTreeCollection = this._ensureRTreeCollection(rangeInfo.unitId);
                    rTreeCollection.insert({ unitId: key, sheetId: rangeInfo.subUnitId, range: rangeInfo.range, id: key });
                }
            });
        }

        if (rangeThemeStyleMapJson) {
            Object.keys(rangeThemeStyleMapJson).forEach((key) => {
                const styleMap = rangeThemeStyleMapJson[key];
                const style = new RangeThemeStyle(styleMap.name);
                style.fromJson(styleMap);
                this._ensureRangeThemeStyleMap(unitId).set(style.getName(), style);
            });
        }
    }

    deleteUnitId(unitId: string) {
        this._rangeThemeStyleMap.delete(unitId);
        this._rangeThemeStyleRuleMap.delete(unitId);
        this._rTreeCollection.delete(unitId);
        this._zebraCrossingCacheMap.delete(unitId);
        this._rowVisibility.delete(unitId);
        this._visibilityVersion.delete(unitId);
        this._scanningRowVisibility.delete(unitId);
    }

    private _initSnapshot(): void {
        this.disposeWithMe(this._resourceManagerService.registerPluginResource({
            toJson: (unitId: string) => {
                return this.toJson(unitId);
            },
            parseJson: (json: string) => {
                if (!json) {
                    return {};
                }
                try {
                    return JSON.parse(json);
                    // eslint-disable-next-line unused-imports/no-unused-vars
                } catch (error) {
                    return {};
                }
            },
            businesses: [UniverInstanceType.UNIVER_SHEET],
            pluginName: SHEET_RANGE_THEME_MODEL_PLUGIN,
            onLoad: (unitId, resources) => {
                this.fromJSON(unitId, resources);
            },
            onUnLoad: (unitId) => {
                this.deleteUnitId(unitId);
            },
        }));
    }

    override dispose(): void {
        super.dispose();
        this._rangeThemeStyleMap.clear();
        this._rangeThemeStyleRuleMap.clear();
        this._defaultRangeThemeMap.clear();
        this._rTreeCollection.clear();
        this._zebraCrossingCacheMap.clear();
        this._rowVisibility.clear();
        this._visibilityVersion.clear();
        this._scanningRowVisibility.clear();
    }
}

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

import type { ICellInterceptor, Workbook } from '@univerjs/core';
import { Disposable, Inject, Injector, InterceptorEffectEnum, IUniverInstanceService, LRUMap, Optional, Rectangle } from '@univerjs/core';
import { IExclusiveRangeService } from '@univerjs/sheets';
import { Subject } from 'rxjs';
import { bufferTime, filter, map } from 'rxjs/operators';
import type { BaseCalculateUnit, IContext } from './calculate-unit-v2/base-calculate-unit';
import type { IConditionFormattingRule } from './type';
import { CFRuleType } from '../base/const';
import { ConditionalFormattingFormulaService } from '../services/conditional-formatting-formula.service';
import { ColorScaleCalculateUnit } from './calculate-unit-v2/color-scale-calculate-unit';
import { DataBarCalculateUnit } from './calculate-unit-v2/data-bar-calculate-unit';
import { HighlightCellCalculateUnit } from './calculate-unit-v2/highlight-cell-calculate-unit';
import { IconSetCalculateUnit } from './calculate-unit-v2/icon-set-calculate-unit';
import { ConditionalFormattingRangeIndexModel } from './conditional-formatting-range-index-model';
import { ConditionalFormattingRuleModel } from './conditional-formatting-rule-model';

// The default is a 50-row,20-column viewable area.
export const CONDITIONAL_FORMATTING_VIEWPORT_CACHE_LENGTH = 50 * 20 * 3 * 3;

const BOTH_INTERCEPTOR_EFFECT = InterceptorEffectEnum.Style | InterceptorEffectEnum.Value;
const CF_VIRTUAL_VALUE_INTERCEPTOR_KEY = 'CF_VIRTUAL_VALUE';
const CF_VIRTUAL_VALUE_INTERCEPTOR_FILTER = (interceptor: ICellInterceptor<unknown, unknown>) =>
    !interceptor.displayOnly && (((interceptor.effect || BOTH_INTERCEPTOR_EFFECT) & InterceptorEffectEnum.Value) > 0);
export class ConditionalFormattingViewModel extends Disposable {
    //  Map<unitID ,<sheetId ,ObjectMatrix>>
    private _calculateUnitManagers: Map<string, Map<string, Map<string, BaseCalculateUnit>>> = new Map();

    /**
     * 1nd-level cache
     */
    private _cellCache = new LRUMap<string, { cfId: string; result: any; matched: boolean; priority: number }[]>(CONDITIONAL_FORMATTING_VIEWPORT_CACHE_LENGTH);

    private _markDirty$ = new Subject<{ cfId: string; unitId: string; subUnitId: string; isImmediately?: boolean }>();
    private _cacheClear$ = new Subject<void>();
    /**
     * The rendering layer listens to this variable to determine whether a reRender is necessary.
     * @memberof ConditionalFormattingViewModel
     */
    public markDirty$ = this._markDirty$.asObservable();
    public cacheClear$ = this._cacheClear$.asObservable();
    constructor(
        @Inject(Injector) private _injector: Injector,
        @Inject(ConditionalFormattingRuleModel) private _conditionalFormattingRuleModel: ConditionalFormattingRuleModel,
        @Inject(ConditionalFormattingRangeIndexModel) private _conditionalFormattingRangeIndexModel: ConditionalFormattingRangeIndexModel,
        @Inject(ConditionalFormattingFormulaService) private _conditionalFormattingFormulaService: ConditionalFormattingFormulaService,
        @IUniverInstanceService private _univerInstanceService: IUniverInstanceService,
        @Optional(IExclusiveRangeService) private _exclusiveRangeService?: IExclusiveRangeService
    ) {
        super();
        this._initRuleListener();
        this._initCFFormulaListener();
        this._initExclusiveRangeListener();
    }

    private _initExclusiveRangeListener() {
        if (!this._exclusiveRangeService) return;
        this.disposeWithMe(
            this._exclusiveRangeService.exclusiveRangesChange$.subscribe(({ unitId, subUnitId, ranges }) => {
                if (!ranges.length) return;
                const rules = this._conditionalFormattingRuleModel.getSubunitRules(unitId, subUnitId);
                if (!rules?.length) return;
                for (const rule of rules) {
                    const intersects = rule.ranges.some((ruleRange) =>
                        ranges.some((exRange) => Rectangle.intersects(ruleRange, exRange))
                    );
                    if (intersects) {
                        this.markRuleDirty(unitId, subUnitId, rule.cfId);
                    }
                }
            })
        );
    }

    private _initCFFormulaListener() {
        // If a conditional format depends on multiple formula results,removing the 2nd level cache when a single result is returned can cause screen flickering.
        // It is necessary to wait until all results are ready before removing the cache.
        this.disposeWithMe(
            this._conditionalFormattingFormulaService.result$.subscribe(({ unitId, subUnitId, cfId, isAllFinished }) => {
                if (isAllFinished) {
                    this._markRuleDirtyAtOnce(unitId, subUnitId, cfId, isAllFinished);
                }
            })
        );
    }

    public getCellCfs(unitId: string, subUnitId: string, row: number, col: number) {
        const key = this._createCacheKey(unitId, subUnitId, row, col);
        if (this._cellCache.has(key)) {
            return this._cellCache.get(key);
        }
        const result = this._getCellCfs(unitId, subUnitId, row, col);
        if (result.length) {
            this._cellCache.set(key, result);
        }
        return result;
    }

    private _getCellCfs(unitId: string, subUnitId: string, row: number, col: number) {
        const subunitRules = this._conditionalFormattingRuleModel.getSubunitRules(unitId, subUnitId) ?? [];
        const _calculateUnitManagers = this._ensureCalculateUnitManager(unitId, subUnitId);
        const list = this._conditionalFormattingRangeIndexModel.getRuleIdsByCell(unitId, subUnitId, row, col);
        const rules = subunitRules.filter((rule) => list.has(rule.cfId));
        if (!rules.length) {
            return [];
        }
        const result = rules.map((rule) => {
            const calculateUnit = _calculateUnitManagers.get(rule.cfId);
            if (!calculateUnit) {
                return null;
            }
            const result = calculateUnit.getCell(row, col);
            if (rule.rule.type === CFRuleType.highlightCell) {
                const matched = result === true;
                let style = result;
                if (result != null) {
                    style = matched ? rule.rule.style : {};
                }
                return { cfId: rule.cfId, result: style, matched };
            }
            return { cfId: rule.cfId, result, matched: !!result };
        }).filter((e) => !!e).map((e, index) => ({ ...e, priority: index }));
        return result;
    }

    /**
     `isNeedResetPreComputingCache` indicates whether it is necessary to remove the 2nd-level cache for each rule individually.
     Generally, when the logic of a rule calculation is modified, the cache for that rule needs to be removed.
     Changes in style/priority do not require the clearing of the 2nd-level cache.
     Rule changes/region changes require the removal of the 2nd-level cache.
     There is also a situation where preComputing is asynchronously calculated.
     After the calculation is finished, it is only for marking as dirty, and the 2nd-level cache need to be cleared.
     * @param {boolean} [isNeedResetPreComputingCache]
     */
    private _markRuleDirtyAtOnce = (unitId: string, subUnitId: string, cfId: string, isNeedResetPreComputingCache: boolean = true) => {
        // Buffered changes can arrive after the workbook has been unloaded.
        const managers = this._calculateUnitManagers.get(unitId);
        if (!managers) return;
        this._cellCache.clear();
        if (isNeedResetPreComputingCache) {
            managers.get(subUnitId)?.get(cfId)?.resetPreComputingCache();
        }

        this._markDirty$.next({
            unitId,
            subUnitId,
            cfId,
        });
    };

    /**
     * For the same condition format being marked dirty multiple times at the same time,
     * it will cause the style cache to be cleared, thereby causing the screen to flicker.
     * Here,multiple dirties are merged into one..
     */
    public markRuleDirty = (() => {
        const rxItem = new Subject<{ unitId: string; subUnitId: string; cfId: string; isNeedResetPreComputingCache: boolean }>();
        this.disposeWithMe(rxItem.pipe(bufferTime(100), filter((e) => !!e.length), map((list) => {
            const set = new Set();
            const result: typeof list = [];
            list.forEach((item) => {
                const kye = `${item.unitId}_${item.subUnitId}_${item.cfId}`;
                if (set.has(kye)) {
                    if (item.isNeedResetPreComputingCache) {
                        const i = result.find((e) => e.cfId === item.cfId)!;
                        i.isNeedResetPreComputingCache = true;
                    }
                    return;
                }
                set.add(kye);
                result.push({ ...item });
            });
            return result;
        })).subscribe((list) => {
            list.forEach((item) => {
                this._markRuleDirtyAtOnce(item.unitId, item.subUnitId, item.cfId, item.isNeedResetPreComputingCache);
            });
        }));
        return (unitId: string, subUnitId: string, cfId: string, isNeedResetPreComputingCache: boolean = true) => {
            rxItem.next({ unitId, subUnitId, cfId, isNeedResetPreComputingCache });
        };
    })();

    override dispose(): void {
        this.clearCache();
        super.dispose();
    }

    clearCache(unitId?: string) {
        if (unitId === undefined) {
            this._calculateUnitManagers.clear();
        } else {
            this._calculateUnitManagers.delete(unitId);
            this._conditionalFormattingFormulaService.removeUnit(unitId);
        }
        this._cellCache.clear();
        this._cacheClear$.next();
    }

    private _initRuleListener() {
        this.disposeWithMe(
            this._conditionalFormattingRuleModel.$ruleChange.subscribe((e) => {
                const { unitId, subUnitId, rule } = e;
                const { cfId, ranges } = rule;
                const calculateUnitManager = this._ensureCalculateUnitManager(unitId, subUnitId);
                this.markRuleDirty(unitId, subUnitId, cfId);
                switch (e.type) {
                    case 'add': {
                        const instance = this._createRuleCalculateUnitInstance(unitId, subUnitId, rule);
                        if (!instance) {
                            return;
                        }
                        calculateUnitManager.set(rule.cfId, instance);
                        break;
                    }
                    case 'delete': {
                        calculateUnitManager.delete(rule.cfId);
                        break;
                    }
                    case 'set': {
                        const oldRule = e.oldRule!;

                        if (oldRule.rule.type !== rule.rule.type) {
                            const instance = this._createRuleCalculateUnitInstance(unitId, subUnitId, rule);
                            if (!instance) {
                                return;
                            }
                            calculateUnitManager.delete(oldRule.cfId);
                            calculateUnitManager.set(rule.cfId, instance);
                        } else {
                            const instance = calculateUnitManager.get(oldRule.cfId);
                            if (!instance) {
                                return;
                            }
                            instance.updateRule(rule);
                        }
                    }
                }
            })
        );
    }

    private _ensureCalculateUnitManager(unitId: string, subUnitId: string) {
        let unitMap = this._calculateUnitManagers.get(unitId);
        if (!unitMap) {
            unitMap = new Map();
            this._calculateUnitManagers.set(unitId, unitMap);
        }
        let subUnitMap = unitMap.get(subUnitId);
        if (!subUnitMap) {
            subUnitMap = new Map();
            unitMap.set(subUnitId, subUnitMap);
        }
        return subUnitMap;
    }

    private _createRuleCalculateUnitInstance(unitId: string, subUnitId: string, rule: IConditionFormattingRule) {
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId);
        const worksheet = workbook?.getSheetBySheetId(subUnitId);
        if (!workbook || !worksheet) {
            return;
        }
        const context: IContext = {
            workbook,
            worksheet,
            unitId,
            subUnitId,
            accessor: this._injector,
            rule,
            limit: CONDITIONAL_FORMATTING_VIEWPORT_CACHE_LENGTH,
            getCellValue: (row: number, col: number) => {
                const raw = worksheet.getCellRaw(row, col);
                if (raw && (raw.v != null || raw.p != null)) {
                    return raw;
                }
                if (
                    this._exclusiveRangeService?.hasExclusiveRange(unitId, subUnitId) &&
                    this._exclusiveRangeService.hasExclusiveRange(unitId, subUnitId, {
                        startRow: row,
                        endRow: row,
                        startColumn: col,
                        endColumn: col,
                    })
                ) {
                    return worksheet.getCellWithFilteredInterceptors(
                        row,
                        col,
                        CF_VIRTUAL_VALUE_INTERCEPTOR_KEY,
                        CF_VIRTUAL_VALUE_INTERCEPTOR_FILTER
                    ) || raw || {};
                }
                return raw || {};
            },
        };
        switch (rule.rule.type) {
            case CFRuleType.colorScale: {
                return new ColorScaleCalculateUnit(context);
            }
            case CFRuleType.dataBar: {
                return new DataBarCalculateUnit(context);
            }
            case CFRuleType.highlightCell: {
                return new HighlightCellCalculateUnit(context);
            }
            case CFRuleType.iconSet: {
                return new IconSetCalculateUnit(context);
            }
        }
    }

    private _createCacheKey(unitId: string, subUnitId: string, row: number, col: number) {
        return `${unitId}_${subUnitId}_${row}_${col}`;
    }

    public setCacheLength(length: number = CONDITIONAL_FORMATTING_VIEWPORT_CACHE_LENGTH) {
        if (this._cellCache.limit === length) {
            return;
        }
        this._cellCache.limit = length;
        this._calculateUnitManagers.forEach((subunitMap) => {
            subunitMap.forEach((unitMap) => {
                unitMap.forEach((unit) => {
                    unit.setCacheLength(length);
                });
            });
        });
    }
}

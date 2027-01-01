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

import type { DataValidationStatus, IRange, ISheetDataValidationRule, Nullable, Workbook } from '@univerjs/core';
import type { IRemoveSheetMutationParams, ISetRangeValuesMutationParams } from '@univerjs/sheets';
import {
    Disposable,
    getIntersectRange,
    ICommandService,
    Inject,
    IUniverInstanceService,
    ObjectMatrix,
    Range,
    Rectangle,
    Tools,
    UniverInstanceType,
} from '@univerjs/core';
import { DataValidationModel } from '@univerjs/data-validation';
import { FormulaDataModel } from '@univerjs/engine-formula';
import { RemoveSheetMutation, SetRangeValuesMutation } from '@univerjs/sheets';
import { Subject } from 'rxjs';
import { usesSpillValue } from '../utils/get-cell-data-origin';
import { getRangesInWorksheet } from '../utils/range';

export class DataValidationCacheService extends Disposable {
    private _cacheMatrix: Map<string, Map<string, ObjectMatrix<Nullable<DataValidationStatus>>>> = new Map();
    // Keep just the previous spill extents for the lifetime of the sheet's validation cache.
    private readonly _spillRanges = new WeakMap<ObjectMatrix<Nullable<DataValidationStatus>>, ObjectMatrix<IRange>>();
    private _dirtyRanges$ = new Subject<{ unitId: string; subUnitId: string; ranges: IRange[]; isSetRange?: boolean }>();

    readonly dirtyRanges$ = this._dirtyRanges$.asObservable();

    constructor(
        @Inject(ICommandService) private readonly _commandService: ICommandService,
        @Inject(IUniverInstanceService) private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(FormulaDataModel) private readonly _formulaDataModel: FormulaDataModel,
        @Inject(DataValidationModel) private readonly _sheetDataValidationModel: DataValidationModel
    ) {
        super();
        this._initDirtyRanges();
        this._initSheetRemove();
        this.disposeWithMe(() => {
            this._cacheMatrix.clear();
            this._dirtyRanges$.complete();
        });
    }

    private _initDirtyRanges() {
        this.disposeWithMe(this._commandService.onCommandExecuted((commandInfo, options) => {
            const formulaResult = options?.applyFormulaCalculationResult;
            if (commandInfo.id !== SetRangeValuesMutation.id || (options?.onlyLocal && !formulaResult)) return;

            const params = commandInfo.params as ISetRangeValuesMutationParams;
            const { cellValue, unitId, subUnitId } = params;
            if (!cellValue) return;
            const rules = this._sheetDataValidationModel.getRules(unitId, subUnitId);
            if (!rules.length) return;
            const range = new ObjectMatrix(cellValue).getDataRange();
            if (range.endRow === -1) return;

            const changed = this._getChangedSpills(params, range);
            const direct: IRange[] = [];
            const children: IRange[] = [];
            for (const rule of rules) {
                const checkSpills = changed.length > 0 && usesSpillValue(rule);
                for (const ruleRange of rule.ranges) {
                    const intersect = getIntersectRange(ruleRange, range);
                    if (intersect) {
                        direct.push(intersect);
                    }
                    if (!checkSpills) continue;
                    for (const spill of changed) {
                        const child = getIntersectRange(ruleRange, spill);
                        if (child) {
                            children.push(child);
                        }
                    }
                }
            }
            if (direct.length) {
                this.markRangeDirty(unitId, subUnitId, direct, !formulaResult);
            }
            if (children.length) {
                // Spill results must not schedule another calculation of the same formula.
                this.markRangeDirty(unitId, subUnitId, children, false);
            }
        }));
    }

    private _getChangedSpills({ unitId, subUnitId, cellValue }: ISetRangeValuesMutationParams, written: IRange) {
        const previous = this._spillRanges.get(this._ensureCache(unitId, subUnitId));
        const changed: IRange[] = [];
        if (!previous || !cellValue) return changed;

        // A write only includes the anchor. A shrinking spill also clears children outside its new extent.
        const current = this._formulaDataModel.getArrayFormulaRange()[unitId]?.[subUnitId];
        if (Tools.isEmptyObject(current) && Tools.isEmptyObject(previous.getMatrix())) return changed;

        new ObjectMatrix(cellValue).forValue((row, col) => {
            const before = previous.getValue(row, col);
            const after = current?.[row]?.[col];
            if (before && (!after || !Rectangle.contains(after, before)) && !Rectangle.contains(written, before)) {
                changed.push(before);
            }
            if (after) {
                previous.setValue(row, col, after);
                if (!Rectangle.contains(written, after)) {
                    changed.push(after);
                }
            } else if (before) {
                previous.realDeleteValue(row, col);
            }
        });
        return changed;
    }

    private _initSheetRemove() {
        this.disposeWithMe(this._commandService.onCommandExecuted((commandInfo) => {
            if (commandInfo.id === RemoveSheetMutation.id) {
                const { unitId, subUnitId } = commandInfo.params as IRemoveSheetMutationParams;
                this._cacheMatrix.get(unitId)?.delete(subUnitId);
            }
        }));

        this.disposeWithMe(this._univerInstanceService.unitDisposed$.subscribe((univerInstance) => {
            if (univerInstance.type === UniverInstanceType.UNIVER_SHEET) {
                this._cacheMatrix.delete(univerInstance.getUnitId());
            }
        }));
    }

    private _ensureCache(unitId: string, subUnitId: string) {
        let unitMap = this._cacheMatrix.get(unitId);

        if (!unitMap) {
            unitMap = new Map();
            this._cacheMatrix.set(unitId, unitMap);
        }

        let cacheMatrix = unitMap.get(subUnitId);

        if (!cacheMatrix) {
            cacheMatrix = new ObjectMatrix();
            unitMap.set(subUnitId, cacheMatrix);
        }

        return cacheMatrix;
    }

    ensureCache(unitId: string, subUnitId: string) {
        return this._ensureCache(unitId, subUnitId);
    }

    addRule(unitId: string, subUnitId: string, rule: ISheetDataValidationRule) {
        const cache = this._ensureCache(unitId, subUnitId);
        if (usesSpillValue(rule) && !this._spillRanges.has(cache)) {
            const ranges = new ObjectMatrix<IRange>();
            const spills = this._formulaDataModel.getArrayFormulaRange()[unitId]?.[subUnitId];
            if (spills) {
                new ObjectMatrix(spills).forValue((row, col, spill) => {
                    if (spill) {
                        ranges.setValue(row, col, spill);
                    }
                });
            }
            this._spillRanges.set(cache, ranges);
        }
        this.markRangeDirty(unitId, subUnitId, rule.ranges);
    }

    removeRule(unitId: string, subUnitId: string, rule: ISheetDataValidationRule) {
        this._deleteRange(unitId, subUnitId, rule.ranges);
    }

    private _getEffectiveRanges(unitId: string, subUnitId: string, ranges: IRange[]) {
        const worksheet = this._univerInstanceService
            .getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET)
            ?.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            return [];
        }

        return getRangesInWorksheet(ranges, worksheet);
    }

    markRangeDirty(unitId: string, subUnitId: string, ranges: IRange[], isSetRange?: boolean) {
        const cache = this._ensureCache(unitId, subUnitId);
        const effectiveRanges = this._getEffectiveRanges(unitId, subUnitId, ranges);
        effectiveRanges.forEach((range) => {
            Range.foreach(range, (row, col) => {
                if (cache.getValue(row, col) !== undefined) {
                    cache.setValue(row, col, undefined);
                }
            });
        });

        this._dirtyRanges$.next({ unitId, subUnitId, ranges, isSetRange });
    }

    private _deleteRange(unitId: string, subUnitId: string, ranges: IRange[]) {
        const cache = this._cacheMatrix.get(unitId)?.get(subUnitId);
        if (!cache) {
            return;
        }
        const effectiveRanges = this._getEffectiveRanges(unitId, subUnitId, ranges);
        effectiveRanges.forEach((range) => {
            Range.foreach(range, (row, col) => {
                cache.realDeleteValue(row, col);
            });
        });
        this._dirtyRanges$.next({ unitId, subUnitId, ranges });
    }

    getValue(unitId: string, subUnitId: string, row: number, col: number) {
        const cache = this._ensureCache(unitId, subUnitId);
        return cache.getValue(row, col);
    }
}

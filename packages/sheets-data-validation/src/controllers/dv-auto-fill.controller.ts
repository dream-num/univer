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

import type { IRange } from '@univerjs/core';
import type {
    IAutoFillLocation,
    IRangeInheritanceContext,
    ISheetAutoFillHook,
    ISheetLocationBase,
} from '@univerjs/sheets';
import { DataValidationType, Disposable, getIntersectRange, Inject, Injector, Rectangle } from '@univerjs/core';
import {
    AUTO_FILL_APPLY_TYPE,
    AutoFillCommand,
    AutoFillTools,
    discreteRangeToRange,
    IAutoFillService,
    SheetInterceptorService,
    virtualizeDiscreteRanges,
} from '@univerjs/sheets';
import { createRuleInheritance, getDataValidationDiffMutations } from '../commands/commands/data-validation.command';
import { DATA_VALIDATION_PLUGIN_NAME } from '../common/const';
import { SheetDataValidationModel } from '../models/sheet-data-validation-model';

export class DataValidationAutoFillController extends Disposable {
    constructor(
        @IAutoFillService private readonly _autoFillService: IAutoFillService,
        @Inject(SheetDataValidationModel) private readonly _sheetDataValidationModel: SheetDataValidationModel,
        @Inject(Injector) private readonly _injector: Injector
    ) {
        super();
        this._initAutoFill();
    }

    private _prepareFill(location: IAutoFillLocation, applyType: AUTO_FILL_APPLY_TYPE) {
        if (applyType === AUTO_FILL_APPLY_TYPE.NO_FORMAT) return { redos: [], undos: [] };
        const { source: sourceRange, target: targetRange, unitId, subUnitId } = location;
        const getFillRuleRanges = () => {
            const virtualRange = virtualizeDiscreteRanges([sourceRange, targetRange]);
            const [vSourceRange, vTargetRange] = virtualRange.ranges;
            const { mapRange, projectRange } = virtualRange;
            const repeats = AutoFillTools.getAutoFillRepeatRange(vSourceRange, vTargetRange);
            const additionsByRuleId = new Map<string, IRange[]>();
            additionsByRuleId.set('', repeats.flatMap((repeat) => mapRange(Rectangle.getPositionRange(repeat.relativeRange, {
                startRow: repeat.repeatStartCell.row,
                endRow: repeat.repeatStartCell.row,
                startColumn: repeat.repeatStartCell.col,
                endColumn: repeat.repeatStartCell.col,
            }))));

            this._sheetDataValidationModel.getRules(unitId, subUnitId).forEach((rule) => {
                const relativeSourceRanges = rule.ranges.flatMap((range) => {
                    const projected = projectRange(range);
                    const intersected = projected && getIntersectRange(projected, vSourceRange);
                    return intersected
                        ? [Rectangle.getRelativeRange(intersected, vSourceRange)]
                        : [];
                });
                const targetRanges = repeats.flatMap((repeat) => relativeSourceRanges.flatMap((sourceRange) => {
                    const copiedRange = getIntersectRange(sourceRange, repeat.relativeRange);
                    if (!copiedRange) {
                        return [];
                    }
                    return mapRange(Rectangle.getPositionRange(copiedRange, {
                        startRow: repeat.repeatStartCell.row,
                        endRow: repeat.repeatStartCell.row,
                        startColumn: repeat.repeatStartCell.col,
                        endColumn: repeat.repeatStartCell.col,
                    }));
                }));
                if (targetRanges.length) {
                    additionsByRuleId.set(rule.uid, targetRanges);
                }
            });
            return Array.from(additionsByRuleId, ([id, ranges]) => ({
                id,
                ranges: ranges.length > 1 ? Rectangle.mergeRanges(ranges) : ranges,
            }));
        };
        const matrix = this._sheetDataValidationModel.getRuleObjectMatrix(unitId, subUnitId).clone();
        matrix.addRangeRules(getFillRuleRanges());
        const diffs = matrix.diff(this._sheetDataValidationModel.getRules(unitId, subUnitId));
        const fillDefaults = applyType === AUTO_FILL_APPLY_TYPE.ONLY_FORMAT;
        const { redoMutations, undoMutations } = getDataValidationDiffMutations(unitId, subUnitId, diffs, this._injector, 'patched', fillDefaults);
        return { redos: redoMutations, undos: undoMutations };
    }

    private _initAutoFill() {
        const batches = new WeakMap<IRangeInheritanceContext, ReturnType<typeof createRuleInheritance>>();
        this.disposeWithMe(this._injector.get(SheetInterceptorService).interceptCommand({
            getMutations: ({ id, params, rangeInheritance }) => {
                if (id !== AutoFillCommand.id || !rangeInheritance) return { redos: [], undos: [] };
                const location = params as IAutoFillLocation & ISheetLocationBase;
                if (!location?.target || !location.source || location.row === undefined) return { redos: [], undos: [] };
                const { row, target } = location;
                if (row === rangeInheritance.targetRange.startRow) {
                    const fill = this._prepareFill(location, this._autoFillService.applyType);
                    const inherit = createRuleInheritance(this._injector, rangeInheritance, discreteRangeToRange(target), fill.redos);
                    batches.set(rangeInheritance, inherit);
                    return { ...inherit(row), preRedos: fill.redos, preUndos: fill.undos };
                }
                return batches.get(rangeInheritance)?.(row) ?? { redos: [], undos: [] };
            },
        }));
        const hook: ISheetAutoFillHook = {
            id: DATA_VALIDATION_PLUGIN_NAME,
            onBeforeFillData: (location) => {
                const { source: sourceRange, unitId, subUnitId } = location;
                const { projectRange } = virtualizeDiscreteRanges([sourceRange]);
                const hasCheckbox = this._sheetDataValidationModel.getRules(unitId, subUnitId).some((rule) => (
                    rule.type === DataValidationType.CHECKBOX && rule.ranges.some((range) => projectRange(range) !== null)
                ));
                if (hasCheckbox) {
                    this._autoFillService.setDisableApplyType(AUTO_FILL_APPLY_TYPE.SERIES, true);
                }
            },
            onFillData: (location, _direction, applyType) => {
                const { rangeInheritance, target } = location;
                // The range owner already scheduled the direct fill ahead of its per-row extensions.
                if (rangeInheritance && batches.has(rangeInheritance)) return { redos: [], undos: [] };
                const fill = this._prepareFill(location, applyType);
                if (!rangeInheritance) return fill;
                const inherit = createRuleInheritance(this._injector, rangeInheritance, discreteRangeToRange(target), fill.redos);
                const extra = inherit();
                return { redos: [...fill.redos, ...extra.redos], undos: [...extra.undos, ...fill.undos] };
            },
        };
        this.disposeWithMe(this._autoFillService.addHook(hook));
    }
}

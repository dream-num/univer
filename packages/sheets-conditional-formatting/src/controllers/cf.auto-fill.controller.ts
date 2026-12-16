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

import type { IMutationInfo } from '@univerjs/core';
import type { IAutoFillLocation, ISheetAutoFillHook } from '@univerjs/sheets';
import { Disposable, getIntersectRange, Inject, Injector, Rectangle } from '@univerjs/core';
import { AUTO_FILL_APPLY_TYPE, AutoFillTools, IAutoFillService, virtualizeDiscreteRanges } from '@univerjs/sheets';
import type { IDeleteConditionalRuleMutationParams } from '../commands/mutations/delete-conditional-rule.mutation';
import { SHEET_CONDITIONAL_FORMATTING_PLUGIN } from '../base/const';
import {
    DeleteConditionalRuleMutation,
    DeleteConditionalRuleMutationUndoFactory,
} from '../commands/mutations/delete-conditional-rule.mutation';
import { getRuleRangeMutations } from '../commands/mutations/rule-range-mutations';
import { ConditionalFormattingRuleModel } from '../models/conditional-formatting-rule-model';
import { ConditionalFormattingRangeTransformService } from '../services/conditional-formatting-range-transform.service';

export class ConditionalFormattingAutoFillController extends Disposable {
    constructor(
        @Inject(Injector) private _injector: Injector,
        @Inject(IAutoFillService) private _autoFillService: IAutoFillService,
        @Inject(ConditionalFormattingRuleModel) private _conditionalFormattingRuleModel: ConditionalFormattingRuleModel,
        @Inject(ConditionalFormattingRangeTransformService) private _conditionalFormattingRangeTransformService: ConditionalFormattingRangeTransformService
    ) {
        super();

        this._initAutoFill();
    }

    private _initAutoFill() {
        const noopReturnFunc = () => ({ redos: [], undos: [] });

        const generalApplyFunc = ({ source: sourceRange, target: targetRange, unitId, subUnitId }: IAutoFillLocation) => {
            const redos: IMutationInfo[] = [];
            const undos: IMutationInfo[] = [];

            const virtualization = virtualizeDiscreteRanges([sourceRange, targetRange]);
            const [vSourceRange, vTargetRange] = virtualization.ranges;
            const repeats = AutoFillTools.getAutoFillRepeatRange(vSourceRange, vTargetRange);
            const targetRanges = repeats.flatMap((repeat) => virtualization.mapRange(Rectangle.getPositionRange(repeat.relativeRange, {
                startRow: repeat.repeatStartCell.row,
                endRow: repeat.repeatStartCell.row,
                startColumn: repeat.repeatStartCell.col,
                endColumn: repeat.repeatStartCell.col,
            })));
            const rules = this._conditionalFormattingRuleModel.getSubunitRules(unitId, subUnitId) ?? [];

            rules.forEach((rule) => {
                const removals = Rectangle.doAnyRangesIntersect(rule.ranges, targetRanges) ? targetRanges : [];
                const sourceRanges = rule.ranges.flatMap((range) => {
                    const projected = virtualization.projectRange(range);
                    const intersected = projected && getIntersectRange(projected, vSourceRange);
                    return intersected ? [Rectangle.getRelativeRange(intersected, vSourceRange)] : [];
                });
                const additions = repeats.flatMap((repeat) => sourceRanges.flatMap((range) => {
                    const copiedRange = getIntersectRange(range, repeat.relativeRange);
                    return copiedRange
                        ? virtualization.mapRange(Rectangle.getPositionRange(copiedRange, {
                            startRow: repeat.repeatStartCell.row,
                            endRow: repeat.repeatStartCell.row,
                            startColumn: repeat.repeatStartCell.col,
                            endColumn: repeat.repeatStartCell.col,
                        }))
                        : [];
                }));
                if (!removals.length && !additions.length) {
                    return;
                }

                const ranges = this._conditionalFormattingRangeTransformService.applyRangeDelta(rule.ranges, removals, additions);
                if (ranges.length) {
                    const changes = getRuleRangeMutations(this._injector, { unitId, subUnitId, rule }, ranges);
                    redos.push(...changes.redos);
                    undos.push(...changes.undos);
                } else {
                    const params: IDeleteConditionalRuleMutationParams = {
                        unitId,
                        subUnitId,
                        cfId: rule.cfId,
                    };
                    redos.push({ id: DeleteConditionalRuleMutation.id, params });
                    undos.push(...DeleteConditionalRuleMutationUndoFactory(this._injector, params));
                }
            });
            return {
                undos,
                redos,
            };
        };

        const hook: ISheetAutoFillHook = {
            id: SHEET_CONDITIONAL_FORMATTING_PLUGIN,
            onFillData: (location, direction, applyType) => {
                if (applyType === AUTO_FILL_APPLY_TYPE.COPY || applyType === AUTO_FILL_APPLY_TYPE.ONLY_FORMAT || applyType === AUTO_FILL_APPLY_TYPE.SERIES) {
                    return generalApplyFunc(location);
                }

                return noopReturnFunc();
            },
        };

        this.disposeWithMe(this._autoFillService.addHook(hook));
    }
}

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

import type { IDisposable, IMutationInfo, IRange } from '@univerjs/core';
import type { IConditionFormattingRule } from '@univerjs/sheets-conditional-formatting';
import { Disposable, Inject, Injector, Rectangle, toDisposable } from '@univerjs/core';
import {
    AddConditionalRuleMutation,
    AddConditionalRuleMutationUndoFactory,
    ConditionalFormattingRuleModel,
    createCfId,
    DeleteConditionalRuleMutation,
    DeleteConditionalRuleMutationUndoFactory,
    MoveConditionalRuleMutation,
    SetConditionalRuleMutation,
    setConditionalRuleMutationUndoFactory,
} from '@univerjs/sheets-conditional-formatting';
import { FormulaRefRangeService } from '@univerjs/sheets-formula';
import { getRuleFormulas, updateRuleFormulas } from '../utils/rule-formulas';

export class ConditionalFormattingFormulaRefRangeController extends Disposable {
    private _disposableMap: Map<string, IDisposable> = new Map();

    constructor(
        @Inject(ConditionalFormattingRuleModel) private _conditionalFormattingRuleModel: ConditionalFormattingRuleModel,
        @Inject(FormulaRefRangeService) private _formulaRefRangeService: FormulaRefRangeService,
        @Inject(Injector) private _injector: Injector
    ) {
        super();
        this._initRefRange();
    }

    private _getIdWithUnitId(unitID: string, subUnitId: string, cfId: string) {
        return `${unitID}_${subUnitId}_${cfId}`;
    }

    register(unitId: string, subUnitId: string, rule: IConditionFormattingRule) {
        // The CF evaluator anchors the formula at the top-left area, even for unsorted imports.
        const oldRanges = Rectangle.sort([...rule.ranges]);
        const oldFormulas = getRuleFormulas(rule);

        const disposable = this._formulaRefRangeService.registerRangeFormula(unitId, subUnitId, oldRanges, oldFormulas, (res: { formulas: string[]; ranges: IRange[] }[]) => {
            if (res.length === 0) {
                return {
                    undos: DeleteConditionalRuleMutationUndoFactory(this._injector, { unitId, subUnitId, cfId: rule.cfId }),
                    redos: [{
                        id: DeleteConditionalRuleMutation.id,
                        params: {
                            unitId,
                            subUnitId,
                            cfId: rule.cfId,
                        },
                    }],
                };
            }

            const redos: IMutationInfo[] = [];
            const undos: IMutationInfo[] = [];

            const first = res[0];
            const firstRule = updateRuleFormulas(rule, first.formulas);
            firstRule.ranges = first.ranges;

            const setParams = { unitId, subUnitId, cfId: rule.cfId, rule: firstRule };
            redos.push({ id: SetConditionalRuleMutation.id, params: setParams });
            undos.push(...setConditionalRuleMutationUndoFactory(this._injector, setParams));

            for (let i = 1; i < res.length; i++) {
                const item = res[i];
                const newCfId = createCfId();
                const newRule = updateRuleFormulas(rule, item.formulas);
                newRule.cfId = newCfId;
                newRule.ranges = item.ranges;

                const addParams = { unitId, subUnitId, rule: newRule };
                redos.push({ id: AddConditionalRuleMutation.id, params: addParams });
                undos.push(AddConditionalRuleMutationUndoFactory(this._injector, addParams));
                // A sibling inherits this priority. Undo deletes the sibling and therefore its position as well.
                if (this._conditionalFormattingRuleModel.getSubunitRules(unitId, subUnitId)?.[0]?.cfId !== rule.cfId) {
                    redos.push({
                        id: MoveConditionalRuleMutation.id,
                        params: {
                            unitId,
                            subUnitId,
                            start: { id: newCfId, type: 'self' },
                            end: { id: rule.cfId, type: 'self' },
                        },
                    });
                }
            }

            return {
                undos,
                redos,
            };
        });

        const id = this._getIdWithUnitId(unitId, subUnitId, rule.cfId);
        this._disposableMap.set(id, disposable);
    }

    private _initRefRange() {
        const allRules = this._conditionalFormattingRuleModel.getAll();
        for (const [unitId, subUnitMap] of allRules) {
            for (const [subUnitId, rules] of subUnitMap) {
                for (const rule of rules) {
                    this.register(unitId, subUnitId, rule);
                }
            }
        }

        this.disposeWithMe(
            this._conditionalFormattingRuleModel.$ruleChange.subscribe((option) => {
                const { unitId, subUnitId, rule } = option;
                switch (option.type) {
                    case 'add': {
                        this.register(unitId, subUnitId, rule);
                        break;
                    }
                    case 'delete': {
                        const id = this._getIdWithUnitId(unitId, subUnitId, rule.cfId);
                        const disposable = this._disposableMap.get(id);
                        if (disposable) {
                            disposable.dispose();
                            this._disposableMap.delete(id);
                        }
                        break;
                    }
                    case 'set': {
                        const id = this._getIdWithUnitId(unitId, subUnitId, rule.cfId);
                        const disposable = this._disposableMap.get(id);
                        if (disposable) {
                            disposable.dispose();
                            this._disposableMap.delete(id);
                        }
                        this.register(unitId, subUnitId, rule);
                        break;
                    }
                }
            })
        );

        this.disposeWithMe(toDisposable(() => {
            this._disposableMap.forEach((item) => {
                item.dispose();
            });
            this._disposableMap.clear();
        }));
    }
}

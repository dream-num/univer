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

import type { IDisposable, IMutationInfo } from '@univerjs/core';
import type { IRemoveSheetCommandParams, ISetWorksheetNameCommandParams } from '@univerjs/sheets';
import {
    Disposable,
    Inject,
    Injector,
    IUniverInstanceService,
    Rectangle,
    toDisposable,
    Tools,
    UniverInstanceType,
} from '@univerjs/core';
import {
    getSheetCommandTarget,
    RefRangeService,
    RemoveSheetCommand,
    SetWorksheetNameCommand,
    SheetInterceptorService,
} from '@univerjs/sheets';
import { FormulaRefRangeService } from '@univerjs/sheets-formula';
import type { IAddConditionalRuleMutationParams } from '../commands/mutations/add-conditional-rule.mutation';
import type { IConditionFormattingRule } from '../models/type';
import { AddConditionalRuleMutation } from '../commands/mutations/add-conditional-rule.mutation';
import { DeleteConditionalRuleMutation } from '../commands/mutations/delete-conditional-rule.mutation';
import { MoveConditionalRuleMutation } from '../commands/mutations/move-conditional-rule.mutation';
import { getRuleGroupMutations } from '../commands/mutations/rule-range-mutations';
import {
    SetConditionalRuleMutation,
    setConditionalRuleMutationUndoFactory,
} from '../commands/mutations/set-conditional-rule.mutation';
import { ConditionalFormattingRuleModel } from '../models/conditional-formatting-rule-model';
import { getRuleFormulas, updateRuleFormulas } from '../utils/rule-formulas';

export class ConditionalFormattingFormulaRefRangeController extends Disposable {
    private readonly _registrations = new Map<string, { unitId: string; disposable: IDisposable }>();

    constructor(
        @Inject(ConditionalFormattingRuleModel) private _conditionalFormattingRuleModel: ConditionalFormattingRuleModel,
        @Inject(FormulaRefRangeService) private _formulaRefRangeService: FormulaRefRangeService,
        @Inject(Injector) private _injector: Injector,
        @IUniverInstanceService instanceService: IUniverInstanceService,
        @Inject(RefRangeService) refRangeService: RefRangeService,
        @Inject(SheetInterceptorService) sheetInterceptorService: SheetInterceptorService
    ) {
        super();
        this._initRefRange();
        const { interceptor } = refRangeService;
        this.disposeWithMe(interceptor.intercept(interceptor.getInterceptPoints().MERGE_UNDO, {
            handler: (list, _, next) => next(this._restoreRulePriority(list ?? [])),
        }));
        this.disposeWithMe(sheetInterceptorService.interceptCommand({
            getMutations: (command) => {
                if (command.id !== SetWorksheetNameCommand.id && command.id !== RemoveSheetCommand.id) {
                    return { redos: [], undos: [] };
                }
                const target = getSheetCommandTarget(instanceService, command.params as ISetWorksheetNameCommandParams | IRemoveSheetCommandParams);
                if (!target) return { redos: [], undos: [] };
                const newName = command.id === SetWorksheetNameCommand.id ? (command.params as ISetWorksheetNameCommandParams).name : null;
                return this._getSheetChangeMutations(target.unitId, target.subUnitId, target.worksheet.getName(), newName);
            },
        }));
        this.disposeWithMe(instanceService.getTypeOfUnitDisposed$(UniverInstanceType.UNIVER_SHEET).subscribe((unit) => {
            for (const [id, registration] of this._registrations) {
                if (registration.unitId === unit.getUnitId()) {
                    registration.disposable.dispose();
                    this._registrations.delete(id);
                }
            }
        }));
    }

    private _getIdWithUnitId(unitId: string, subUnitId: string, cfId: string) {
        return JSON.stringify([unitId, subUnitId, cfId]);
    }

    private _getSheetChangeMutations(unitId: string, sheetId: string, oldName: string, newName: string | null) {
        const redos: IMutationInfo[] = [];
        const undos: IMutationInfo[] = [];
        const unitRules = this._conditionalFormattingRuleModel.getUnitRules(unitId);
        if (!unitRules || oldName === newName) return { redos, undos };

        for (const [subUnitId, rules] of unitRules) {
            // The sheet removal handler already deletes rules owned by the removed sheet.
            if (newName === null && subUnitId === sheetId) continue;
            for (const rule of rules) {
                const formulas = getRuleFormulas(rule);
                const updated = formulas.map((formula) => this._formulaRefRangeService.transformFormulaBySheetChange(unitId, formula, oldName, newName));
                if (updated.every((formula, index) => formula === formulas[index])) continue;

                const params = { unitId, subUnitId, cfId: rule.cfId, rule: updateRuleFormulas(rule, updated) };
                redos.push({ id: SetConditionalRuleMutation.id, params });
                undos.push(...setConditionalRuleMutationUndoFactory(this._injector, params));
            }
        }
        return { redos, undos };
    }

    // Range callbacks run in registration order. Restore deleted rules in sheet priority order
    // after removing split siblings, so each predecessor exists when its anchor is used.
    private _restoreRulePriority(undos: IMutationInfo[]) {
        if (!undos.some(({ id }) => id === AddConditionalRuleMutation.id)) return undos;

        const bySheet = new Map<IConditionFormattingRule[], Map<string, IAddConditionalRuleMutationParams>>();
        const result = undos.filter((mutation) => {
            if (mutation.id !== AddConditionalRuleMutation.id) return true;
            const params = mutation.params as IAddConditionalRuleMutationParams;
            const rules = this._conditionalFormattingRuleModel.getSubunitRules(params.unitId, params.subUnitId);
            if (!rules) return true;
            let deleted = bySheet.get(rules);
            if (!deleted) {
                deleted = new Map();
                bySheet.set(rules, deleted);
            }
            deleted.set(params.rule.cfId, params);
            return false;
        });

        for (const [rules, deleted] of bySheet) {
            rules.forEach(({ cfId }, index) => {
                const params = deleted.get(cfId);
                if (!params) return;
                result.push({ id: AddConditionalRuleMutation.id, params });
                if (index > 0) {
                    result.push({
                        id: MoveConditionalRuleMutation.id,
                        params: {
                            unitId: params.unitId,
                            subUnitId: params.subUnitId,
                            start: { id: cfId, type: 'self' },
                            end: { id: rules[index - 1].cfId, type: 'after' },
                        },
                    });
                }
            });
        }
        return result;
    }

    private _register(unitId: string, subUnitId: string, rule: IConditionFormattingRule) {
        const id = this._getIdWithUnitId(unitId, subUnitId, rule.cfId);
        if (this._registrations.has(id)) return;
        // The CF evaluator anchors the formula at the top-left area, even for unsorted imports.
        const oldRanges = Rectangle.sort([...rule.ranges]);
        const oldFormulas = getRuleFormulas(rule);

        const disposable = this._formulaRefRangeService.registerRangeFormula(unitId, subUnitId, oldRanges, oldFormulas, (res) => {
            const { cfId } = rule;
            if (!res.length) {
                return {
                    undos: [{ id: AddConditionalRuleMutation.id, params: { unitId, subUnitId, rule: Tools.deepClone(rule) } }],
                    redos: [{ id: DeleteConditionalRuleMutation.id, params: { unitId, subUnitId, cfId } }],
                };
            }
            const groups = res.map(({ ranges, formulas }) => updateRuleFormulas({ ...rule, ranges }, formulas));
            return getRuleGroupMutations(this._injector, { unitId, subUnitId, cfId, rule }, groups);
        });

        this._registrations.set(id, { unitId, disposable });
    }

    private _initRefRange() {
        const allRules = this._conditionalFormattingRuleModel.getAll();
        for (const [unitId, subUnitMap] of allRules) {
            for (const [subUnitId, rules] of subUnitMap) {
                for (const rule of rules) {
                    this._register(unitId, subUnitId, rule);
                }
            }
        }

        this.disposeWithMe(
            this._conditionalFormattingRuleModel.$ruleChange.subscribe((option) => {
                const { unitId, subUnitId, rule } = option;
                if (option.type === 'delete' || option.type === 'set') {
                    const id = this._getIdWithUnitId(unitId, subUnitId, option.oldRule?.cfId ?? rule.cfId);
                    this._registrations.get(id)?.disposable.dispose();
                    this._registrations.delete(id);
                }
                if (option.type === 'add' || option.type === 'set') {
                    this._register(unitId, subUnitId, rule);
                }
            })
        );

        this.disposeWithMe(toDisposable(() => {
            this._registrations.forEach(({ disposable }) => disposable.dispose());
            this._registrations.clear();
        }));
    }
}

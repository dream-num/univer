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

import type { IDisposable, IMutationInfo, ISheetDataValidationRule } from '@univerjs/core';
import {
    Disposable,
    generateRandomId,
    Inject,
    IUniverInstanceService,
    toDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import {
    AddDataValidationMutation,
    DataValidatorRegistryService,
    getRuleOptions,
    RemoveDataValidationMutation,
    UpdateDataValidationMutation,
    UpdateRuleType,
} from '@univerjs/data-validation';
import { FormulaRefRangeService } from '@univerjs/sheets-formula';
import { SheetDataValidationModel } from '../models/sheet-data-validation-model';
import { shouldOffsetFormulaByRange } from '../utils/formula';

export class DataValidationFormulaRefRangeController extends Disposable {
    private readonly _disposableMap = new Map<string, { unitId: string; disposable: IDisposable }>();

    constructor(
        @IUniverInstanceService instanceService: IUniverInstanceService,
        @Inject(SheetDataValidationModel) private _dataValidationModel: SheetDataValidationModel,
        @Inject(FormulaRefRangeService) private _formulaRefRangeService: FormulaRefRangeService,
        @Inject(DataValidatorRegistryService) private _validatorRegistryService: DataValidatorRegistryService
    ) {
        super();
        this._initRefRange();
        this.disposeWithMe(instanceService.getTypeOfUnitDisposed$(UniverInstanceType.UNIVER_SHEET).subscribe((unit) => {
            for (const [key, registration] of this._disposableMap) {
                if (registration.unitId === unit.getUnitId()) {
                    this._unregister(key);
                }
            }
        }));
    }

    private _getIdWithUnitId(unitID: string, subUnitId: string, ruleId: string) {
        return JSON.stringify([unitID, subUnitId, ruleId]);
    }

    private _unregister(key: string) {
        this._disposableMap.get(key)?.disposable.dispose();
        this._disposableMap.delete(key);
    }

    registerRule = (unitId: string, subUnitId: string, rule: ISheetDataValidationRule) => {
        if (!shouldOffsetFormulaByRange(rule.type, this._validatorRegistryService)) {
            return;
        }

        this.register(unitId, subUnitId, rule);
    };

    // eslint-disable-next-line max-lines-per-function
    register(unitId: string, subUnitId: string, rule: ISheetDataValidationRule) {
        const oldRanges = rule.ranges;
        const oldFormula1 = rule.formula1;
        const oldFormula2 = rule.formula2;
        // eslint-disable-next-line max-lines-per-function
        const disposable = this._formulaRefRangeService.registerRangeFormula(unitId, subUnitId, oldRanges, [oldFormula1 ?? '', oldFormula2 ?? ''], (res, refRangeCommandId, move) => {
            if (res.length === 0) {
                const transferred = move && move.from.unitId === unitId && move.to.unitId === unitId &&
                    move.from.sheetId === subUnitId && move.to.sheetId !== subUnitId;
                return {
                    undos: [{
                        id: AddDataValidationMutation.id,
                        params: {
                            unitId,
                            subUnitId,
                            rule,
                            source: 'patched',
                        },
                    }],
                    redos: [{
                        id: RemoveDataValidationMutation.id,
                        params: {
                            unitId,
                            subUnitId,
                            ruleId: rule.uid,
                            transferTo: transferred ? move.to.sheetId : undefined,
                            source: 'patched',
                        },
                    }],
                };
            }
            const redos: IMutationInfo[] = [];
            const undos: IMutationInfo[] = [];
            const first = res[0];
            // Both peers need the same ID seed and rule options if an edited criterion creates extra groups.
            const siblings = res.slice(1).map((item) => ({ uid: generateRandomId(), ranges: item.ranges }));
            const split = move && { id: generateRandomId(), options: getRuleOptions(rule) };
            // A concurrent criteria edit is relative to the anchor before this structural change.
            // Keep the anchor on the mutation, outside the persisted validation rule.
            redos.push({
                id: UpdateDataValidationMutation.id,
                params: {
                    unitId,
                    subUnitId,
                    ruleId: rule.uid,
                    refRangeCommandId,
                    formulaAnchor: oldRanges[0],
                    move,
                    split: split && { ...split, siblings },
                    payload: {
                        type: UpdateRuleType.ALL,
                        payload: {
                            ranges: first.ranges,
                            formula1: first.formulas[0],
                            formula2: first.formulas[1],
                        },
                    },
                    source: 'patched',
                },
            });
            undos.push({
                id: UpdateDataValidationMutation.id,
                params: {
                    unitId,
                    subUnitId,
                    ruleId: rule.uid,
                    refRangeCommandId,
                    formulaAnchor: first.ranges[0],
                    move: move && { from: move.to, to: move.from },
                    split,
                    payload: {
                        type: UpdateRuleType.ALL,
                        payload: {
                            ranges: oldRanges,
                            formula1: oldFormula1,
                            formula2: oldFormula2,
                        },
                    },
                    source: 'patched',
                },
            });

            for (let i = 1; i < res.length; i++) {
                const item = res[i];
                const id = siblings[i - 1].uid;
                redos.push({
                    id: AddDataValidationMutation.id,
                    params: {
                        unitId,
                        subUnitId,
                        splitFrom: split?.id,
                        rule: {
                            ...rule,
                            uid: id,
                            formula1: item.formulas[0],
                            formula2: item.formulas[1],
                            ranges: item.ranges,
                        },
                        source: 'patched',
                    },
                });
                undos.push({
                    id: RemoveDataValidationMutation.id,
                    params: {
                        unitId,
                        subUnitId,
                        ruleId: id,
                        source: 'patched',
                    },
                });
            }
            return {
                undos,
                redos,
            };
        });
        const id = this._getIdWithUnitId(unitId, subUnitId, rule.uid);
        this._disposableMap.set(id, { unitId, disposable });
    };

    private _initRefRange() {
        const allRules = this._dataValidationModel.getAll();
        for (const [unitId, subUnitMap] of allRules) {
            for (const [subUnitId, rules] of subUnitMap) {
                for (const rule of rules) {
                    this.registerRule(unitId, subUnitId, rule);
                }
            }
        }

        this.disposeWithMe(
            this._dataValidationModel.ruleChange$.subscribe(({ unitId, subUnitId, rule, type }) => {
                this._unregister(this._getIdWithUnitId(unitId, subUnitId, rule.uid));
                if (type !== 'remove') {
                    this.registerRule(unitId, subUnitId, rule);
                }
            })
        );

        this.disposeWithMe(toDisposable(() => {
            this._disposableMap.forEach(({ disposable }) => disposable.dispose());
            this._disposableMap.clear();
        }));
    }
}

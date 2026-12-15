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

import type { ISheetDataValidationRule } from '@univerjs/core';
import type {
    IRemoveDataValidationMutationParams,
    IUpdateDataValidationMutationParams,
} from '@univerjs/data-validation';
import type { EffectRefRangeParams } from '@univerjs/sheets';
import {
    Disposable,
    DisposableCollection,
    Inject,
    Injector,
    isRangesEqual,
    IUniverInstanceService,
    Rectangle,
    toDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import {
    DataValidatorRegistryService,
    getRuleSetting,
    RemoveDataValidationMutation,
    UpdateDataValidationMutation,
    UpdateRuleType,
} from '@univerjs/data-validation';
import {
    EffectRefRangId,
    getSheetCommandTarget,
    handleCommonDefaultRangeChangeWithEffectRefCommands,
    RefRangeService,
} from '@univerjs/sheets';
import { FormulaRefRangeService } from '@univerjs/sheets-formula';
import { removeDataValidationUndoFactory } from '../commands/commands/data-validation.command';
import { SheetDataValidationModel } from '../models/sheet-data-validation-model';
import { DataValidationFormulaService } from '../services/dv-formula.service';
import { shouldOffsetFormulaByRange } from '../utils/formula';

export class DataValidationRefRangeController extends Disposable {
    private readonly _disposableMap = new Map<string, { unitId: string; disposable: DisposableCollection }>();

    constructor(
        @IUniverInstanceService private readonly _instanceService: IUniverInstanceService,
        @Inject(SheetDataValidationModel) private _dataValidationModel: SheetDataValidationModel,
        @Inject(Injector) private _injector: Injector,
        @Inject(RefRangeService) private _refRangeService: RefRangeService,
        @Inject(DataValidationFormulaService) private _dataValidationFormulaService: DataValidationFormulaService,
        @Inject(FormulaRefRangeService) private _formulaRefRangeService: FormulaRefRangeService,
        @Inject(DataValidatorRegistryService) private _validatorRegistryService: DataValidatorRegistryService
    ) {
        super();
        this._initRefRange();
        this.disposeWithMe(this._instanceService.getTypeOfUnitDisposed$(UniverInstanceType.UNIVER_SHEET).subscribe((unit) => {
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
        if (shouldOffsetFormulaByRange(rule.type, this._validatorRegistryService)) {
            return;
        }
        this.register(unitId, subUnitId, rule);
        this.registerFormula(unitId, subUnitId, rule);
    };

    registerFormula(unitId: string, subUnitId: string, rule: ISheetDataValidationRule) {
        const ruleId = rule.uid;
        const id = this._getIdWithUnitId(unitId, subUnitId, ruleId);
        const disposeSet = this._disposableMap.get(id)!.disposable;
        const handleFormulaChange = (type: 'formula1' | 'formula2', formulaString: string) => {
            const oldRule = this._dataValidationModel.getRuleById(unitId, subUnitId, ruleId);
            if (!oldRule) {
                return { redos: [], undos: [] };
            }
            const oldFormula = oldRule[type];
            if (!oldFormula || oldFormula === formulaString) {
                return { redos: [], undos: [] };
            }
            const redoParams: IUpdateDataValidationMutationParams = {
                unitId,
                subUnitId,
                ruleId: rule.uid,
                payload: {
                    type: UpdateRuleType.SETTING,
                    payload: {
                        ...getRuleSetting(oldRule),
                        [type]: formulaString,
                    },
                },
                source: 'patched',
            };
            const undoParams: IUpdateDataValidationMutationParams = {
                unitId,
                subUnitId,
                ruleId: rule.uid,
                payload: {
                    type: UpdateRuleType.SETTING,
                    payload: getRuleSetting(oldRule),
                },
                source: 'patched',
            };
            const redos = [
                {
                    id: UpdateDataValidationMutation.id,
                    params: redoParams,
                },
            ];
            const undos = [
                {
                    id: UpdateDataValidationMutation.id,
                    params: undoParams,
                },
            ];
            return { redos, undos };
        };

        const currentFormula = this._dataValidationFormulaService.getRuleFormulaInfo(unitId, subUnitId, ruleId);
        if (currentFormula) {
            const [formula1, formula2] = currentFormula;
            if (formula1) {
                const disposable = this._formulaRefRangeService.registerFormula(
                    unitId,
                    subUnitId,
                    formula1.text,
                    (newFormulaString) => handleFormulaChange('formula1', newFormulaString),
                    rule.ranges
                );
                disposeSet.add(disposable);
            }

            if (formula2) {
                const disposable = this._formulaRefRangeService.registerFormula(
                    unitId,
                    subUnitId,
                    formula2.text,
                    (newFormulaString) => handleFormulaChange('formula2', newFormulaString),
                    rule.ranges
                );
                disposeSet.add(disposable);
            }
        }
    }

    register(unitId: string, subUnitId: string, rule: ISheetDataValidationRule) {
        const handleRangeChange = (commandInfo: EffectRefRangeParams) => {
            if (commandInfo.id === EffectRefRangId.ReorderRangeCommandId) {
                return { redos: [], undos: [] };
            }
            const oldRanges = [...rule.ranges];
            let transferTo: string | undefined;
            const resultRangesOrigin = oldRanges.map((range) => {
                if (commandInfo.id === EffectRefRangId.MoveRangeCommandId && commandInfo.params) {
                    const { fromUnitId, toSubUnitId, fromRange, toRange } = commandInfo.params;
                    const fromSubUnitId = commandInfo.params.fromSubUnitId
                        ?? getSheetCommandTarget(this._instanceService, { unitId: fromUnitId })?.subUnitId;
                    if (fromSubUnitId && toSubUnitId && fromSubUnitId !== toSubUnitId) {
                        if (subUnitId === fromSubUnitId && (commandInfo.params.toUnitId ?? unitId) === unitId) {
                            transferTo = toSubUnitId;
                        }
                        return Rectangle.subtract(range, subUnitId === fromSubUnitId ? fromRange : toRange);
                    }
                }
                return handleCommonDefaultRangeChangeWithEffectRefCommands(range, commandInfo);
            }).filter((range) => !!range);
            const resultRanges = resultRangesOrigin.flat();

            const isEqual = isRangesEqual(resultRanges, oldRanges);
            if (isEqual) {
                return { redos: [], undos: [] };
            }

            if (resultRanges.length) {
                const redoParams: IUpdateDataValidationMutationParams & { refRangeCommandId: EffectRefRangeParams['id'] } = {
                    unitId,
                    subUnitId,
                    ruleId: rule.uid,
                    refRangeCommandId: commandInfo.id,
                    payload: {
                        type: UpdateRuleType.RANGE,
                        payload: resultRanges,
                    },
                    source: 'patched',
                };
                // in ref-range case, there won't be any overlap about rule ranges
                const redos = [{ id: UpdateDataValidationMutation.id, params: redoParams }];
                const undos = [{
                    id: UpdateDataValidationMutation.id,
                    params: {
                        unitId,
                        subUnitId,
                        ruleId: rule.uid,
                        refRangeCommandId: commandInfo.id,
                        payload: {
                            type: UpdateRuleType.RANGE,
                            payload: oldRanges,
                        },
                        source: 'patched',
                    },
                }];
                return { redos, undos };
            } else {
                const redoParams: IRemoveDataValidationMutationParams & { transferTo?: string } = {
                    unitId,
                    subUnitId,
                    ruleId: rule.uid,
                    transferTo,
                };
                const redos = [{ id: RemoveDataValidationMutation.id, params: redoParams }];
                const undos = removeDataValidationUndoFactory(this._injector, redoParams);
                return { redos, undos };
            }
        };
        const disposable = new DisposableCollection();
        for (const range of rule.ranges) {
            disposable.add(this._refRangeService.registerRefRange(range, handleRangeChange, unitId, subUnitId));
        }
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

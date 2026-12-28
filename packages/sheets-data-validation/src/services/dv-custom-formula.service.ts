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

import type { IRange, ISheetDataValidationRule, Workbook } from '@univerjs/core';
import {
    Disposable,
    Inject,
    isFormulaString,
    IUniverInstanceService,
    Rectangle,
    UniverInstanceType,
} from '@univerjs/core';
import { DataValidationModel, DataValidatorRegistryService } from '@univerjs/data-validation';
import { OtherFormulaBizType, RegisterOtherFormulaService } from '@univerjs/engine-formula';
import type { RuleFormulaMap } from '../utils/formula';
import { deleteRuleFormula, getFormulaCellData, setRuleFormula, shouldOffsetFormulaByRange } from '../utils/formula';
import { getRangesInWorksheet } from '../utils/range';
import { DataValidationCacheService } from './dv-cache.service';

interface IFormulaData {
    formula: string;
    originRow: number;
    originCol: number;
    formulaId: string;
}

export class DataValidationCustomFormulaService extends Disposable {
    /**
     * Map of origin formula of rule
     */
    private readonly _ruleFormulaMap: RuleFormulaMap<IFormulaData> = new Map();
    private readonly _ruleFormulaMap2: RuleFormulaMap<IFormulaData> = new Map();

    constructor(
        @IUniverInstanceService private readonly _instanceSrv: IUniverInstanceService,
        @Inject(RegisterOtherFormulaService) private _registerOtherFormulaService: RegisterOtherFormulaService,
        @Inject(DataValidationModel) private readonly _dataValidationModel: DataValidationModel,
        @Inject(DataValidationCacheService) private readonly _dataValidationCacheService: DataValidationCacheService,
        @Inject(DataValidatorRegistryService) private readonly _validatorRegistryService: DataValidatorRegistryService
    ) {
        super();

        this._initFormulaResultHandler();
        this._initDirtyRanges();
        this.disposeWithMe(this._instanceSrv.getTypeOfUnitDisposed$(UniverInstanceType.UNIVER_SHEET).subscribe((unit) => {
            const unitId = unit.getUnitId();
            for (const map of [this._ruleFormulaMap, this._ruleFormulaMap2]) {
                map.get(unitId)?.forEach((rules, sheetId) => {
                    const ids = Array.from(rules.values(), (info) => info.formulaId);
                    if (ids.length) {
                        this._registerOtherFormulaService.deleteFormula(unitId, sheetId, ids);
                    }
                });
                map.delete(unitId);
            }
        }));
    }

    override dispose(): void {
        super.dispose();
        this._ruleFormulaMap.clear();
        this._ruleFormulaMap2.clear();
    }

    private _initFormulaResultHandler() {
        this.disposeWithMe(this._registerOtherFormulaService.formulaResult$.subscribe((resultMap) => {
            for (const unitId in resultMap) {
                const unitMap = resultMap[unitId];

                const type = this._instanceSrv.getUnitType(unitId);
                if (type !== UniverInstanceType.UNIVER_SHEET) continue;

                for (const subUnitId in unitMap) {
                    const results = unitMap[subUnitId];
                    const ruleFormulaMap = this._ruleFormulaMap.get(unitId)?.get(subUnitId);
                    const ruleFormulaMap2 = this._ruleFormulaMap2.get(unitId)?.get(subUnitId);
                    if (!ruleFormulaMap && !ruleFormulaMap2) {
                        continue;
                    }
                    results.forEach((result) => {
                        const ruleId = result.extra?.ruleId;
                        if (!ruleFormulaMap?.has(ruleId) && !ruleFormulaMap2?.has(ruleId)) {
                            return;
                        }
                        const rule = this._dataValidationModel.getRuleById(unitId, subUnitId, ruleId);
                        if (rule) {
                            this._dataValidationCacheService.markRangeDirty(unitId, subUnitId, rule.ranges);
                        }
                    });
                }
            }
        }));
    }

    private _registerFormula(unitId: string, subUnitId: string, ruleId: string, formulaString: string, ranges: IRange[]) {
        return this._registerOtherFormulaService.registerFormulaWithRange(unitId, subUnitId, formulaString, ranges, { ruleId }, OtherFormulaBizType.DATA_VALIDATION_CUSTOM, ruleId);
    };

    private _handleDirtyRanges(unitId: string, subUnitId: string, ranges: IRange[]) {
        const rules = this._dataValidationModel.getRules(unitId, subUnitId);
        rules.forEach((rule) => {
            const ruleRanges = rule.ranges as IRange[];
            const hasOverLap = Rectangle.doAnyRangesIntersect(ruleRanges, ranges);
            if (hasOverLap) {
                this.makeRuleDirty(unitId, subUnitId, rule.uid);
            }
        });
    }

    private _initDirtyRanges() {
        this.disposeWithMe(this._dataValidationCacheService.dirtyRanges$.subscribe((data) => {
            if (data.isSetRange) {
                this._handleDirtyRanges(data.unitId, data.subUnitId, data.ranges);
            }
        }));
    }

    deleteByRuleId(unitId: string, subUnitId: string, ruleId: string) {
        // The model has already removed the rule when it publishes the removal.
        for (const map of [this._ruleFormulaMap, this._ruleFormulaMap2]) {
            const current = deleteRuleFormula(map, unitId, subUnitId, ruleId);
            if (current) {
                this._registerOtherFormulaService.deleteFormula(unitId, subUnitId, [current.formulaId]);
            }
        }
    }

    private _addFormulaByRange(unitId: string, subUnitId: string, ruleId: string, formula: string | undefined, formula2: string | undefined, ranges: IRange[]) {
        const worksheet = this._instanceSrv
            .getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET)
            ?.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            return;
        }
        const effectiveRanges = getRangesInWorksheet(ranges, worksheet);
        if (!effectiveRanges.length) {
            return;
        }

        const originRow = effectiveRanges[0].startRow;
        const originCol = effectiveRanges[0].startColumn;

        if (formula && isFormulaString(formula)) {
            const formulaId = this._registerFormula(unitId, subUnitId, ruleId, formula, effectiveRanges);
            setRuleFormula(this._ruleFormulaMap, unitId, subUnitId, ruleId, {
                formula,
                originCol,
                originRow,
                formulaId,
            });
        }

        if (formula2 && isFormulaString(formula2)) {
            const formulaId2 = this._registerFormula(unitId, subUnitId, ruleId, formula2, effectiveRanges);
            setRuleFormula(this._ruleFormulaMap2, unitId, subUnitId, ruleId, {
                formula: formula2,
                originCol,
                originRow,
                formulaId: formulaId2,
            });
        }
    }

    addRule(unitId: string, subUnitId: string, rule: ISheetDataValidationRule) {
        if (shouldOffsetFormulaByRange(rule.type, this._validatorRegistryService)) {
            const { ranges, formula1, formula2, uid: ruleId } = rule;
            this._addFormulaByRange(unitId, subUnitId, ruleId, formula1, formula2, ranges);
        }
    }

    async getCellFormulaValue(unitId: string, subUnitId: string, ruleId: string, row: number, column: number) {
        const current = this._ruleFormulaMap.get(unitId)?.get(subUnitId)?.get(ruleId);
        if (!current) {
            return Promise.resolve(undefined);
        }

        const result = await this._registerOtherFormulaService.getFormulaValue(unitId, subUnitId, current.formulaId);
        const { originRow, originCol } = current;
        const offsetRow = row - originRow;
        const offsetCol = column - originCol;
        return getFormulaCellData(result?.result?.[offsetRow]?.[offsetCol]);
    }

    async getCellFormula2Value(unitId: string, subUnitId: string, ruleId: string, row: number, column: number) {
        const current = this._ruleFormulaMap2.get(unitId)?.get(subUnitId)?.get(ruleId);
        if (!current) {
            return Promise.resolve(undefined);
        }

        const result = await this._registerOtherFormulaService.getFormulaValue(unitId, subUnitId, current.formulaId);
        const { originRow, originCol } = current;
        const offsetRow = row - originRow;
        const offsetCol = column - originCol;
        return getFormulaCellData(result?.result?.[offsetRow]?.[offsetCol]);
    }

    getCellFormulaValueSync(unitId: string, subUnitId: string, ruleId: string, row: number, column: number) {
        const current = this._ruleFormulaMap.get(unitId)?.get(subUnitId)?.get(ruleId);
        if (!current) {
            return undefined;
        }

        const result = this._registerOtherFormulaService.getFormulaValueSync(unitId, subUnitId, current.formulaId);
        const { originRow, originCol } = current;
        const offsetRow = row - originRow;
        const offsetCol = column - originCol;
        return getFormulaCellData(result?.result?.[offsetRow]?.[offsetCol]);
    }

    getCellFormula2ValueSync(unitId: string, subUnitId: string, ruleId: string, row: number, column: number) {
        const current = this._ruleFormulaMap2.get(unitId)?.get(subUnitId)?.get(ruleId);
        if (!current) {
            return undefined;
        }

        const result = this._registerOtherFormulaService.getFormulaValueSync(unitId, subUnitId, current.formulaId);
        const { originRow, originCol } = current;
        const offsetRow = row - originRow;
        const offsetCol = column - originCol;
        return getFormulaCellData(result?.result?.[offsetRow]?.[offsetCol]);
    }

    getRuleFormulaInfo(unitId: string, subUnitId: string, ruleId: string) {
        return this._ruleFormulaMap.get(unitId)?.get(subUnitId)?.get(ruleId);
    }

    makeRuleDirty(unitId: string, subUnitId: string, ruleId: string) {
        const formula1 = this._ruleFormulaMap.get(unitId)?.get(subUnitId)?.get(ruleId);
        const formula2 = this._ruleFormulaMap2.get(unitId)?.get(subUnitId)?.get(ruleId);
        if (formula1) {
            this._registerOtherFormulaService.markFormulaDirty(unitId, subUnitId, formula1.formulaId);
        }
        if (formula2) {
            this._registerOtherFormulaService.markFormulaDirty(unitId, subUnitId, formula2.formulaId);
        }
    }
}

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

import type { DataValidationType, ICellData, IDataValidationRule, Nullable } from '@univerjs/core';
import type { DataValidatorRegistryService } from '@univerjs/data-validation';
import { isFormulaString } from '@univerjs/core';
import { ERROR_TYPE_SET } from '@univerjs/engine-formula';

type UnitId = string;
type SubUnitId = string;
type RuleId = string;
export type RuleFormulaMap<T> = Map<UnitId, Map<SubUnitId, Map<RuleId, T>>>;

export function setRuleFormula<T>(map: RuleFormulaMap<T>, unitId: string, sheetId: string, ruleId: string, value: T) {
    let sheets = map.get(unitId);
    if (!sheets) {
        sheets = new Map();
        map.set(unitId, sheets);
    }
    let rules = sheets.get(sheetId);
    if (!rules) {
        rules = new Map();
        sheets.set(sheetId, rules);
    }
    rules.set(ruleId, value);
}

export function deleteRuleFormula<T>(map: RuleFormulaMap<T>, unitId: string, sheetId: string, ruleId: string) {
    const sheets = map.get(unitId);
    const rules = sheets?.get(sheetId);
    if (!sheets || !rules) {
        return;
    }
    const previous = rules.get(ruleId);
    rules.delete(ruleId);
    if (!rules.size) {
        sheets.delete(sheetId);
    }
    if (!sheets.size) {
        map.delete(unitId);
    }
    return previous;
}

export function getFormulaResult(result: Nullable<Nullable<ICellData>[][]>) {
    return result?.[0]?.[0]?.v;
}

export function getFormulaCellData(result: Nullable<Nullable<ICellData>[][]>) {
    return result?.[0]?.[0];
}

export function isLegalFormulaResult(res: string) {
    return !(ERROR_TYPE_SET as Set<string>).has(res);
}

/**
 * Judge if the data-validation's formula need to be offseted by ranges
 */
export function shouldOffsetFormulaByRange(type: DataValidationType | string, validatorRegistryService: DataValidatorRegistryService) {
    const validator = validatorRegistryService.getValidatorItem(type);
    return validator?.offsetFormulaByRange ?? false;
}

// Carry the registered validator's policy on the mutation, never on the stored rule.
export function getFormulaOffsets(rules: IDataValidationRule[], registry: DataValidatorRegistryService) {
    const formulas = rules.filter((rule) => isFormulaString(rule.formula1 ?? '') || isFormulaString(rule.formula2 ?? ''));
    if (formulas.length) {
        return Object.fromEntries(formulas.map((rule) => [rule.uid, shouldOffsetFormulaByRange(rule.type, registry)]));
    }
}

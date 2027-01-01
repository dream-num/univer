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

import type {
    CellValue,
    IDataValidationRule,
    IDataValidationRuleBase,
    ISheetDataValidationRule,
    Nullable,
} from '@univerjs/core';
import type { IFormulaResult, IFormulaValidResult, IValidatorCellInfo } from '@univerjs/data-validation';
import type { ISheetLocationBase } from '@univerjs/sheets';
import { CellValueType, DataValidationOperator, DataValidationType, isFormulaString, Tools } from '@univerjs/core';
import { LexerTreeBuilder, strip } from '@univerjs/engine-formula';
import type { LocaleKey } from '../locale/types';
import { DataValidationCustomFormulaService } from '../services/dv-custom-formula.service';
import { OperatorErrorTitleMap } from '../types';
import { TWO_FORMULA_OPERATOR_COUNT } from '../types/const/two-formula-operators';
import { isLegalFormulaResult } from '../utils/formula';
import { BaseSheetValidator } from './base-sheet-validator';
import { getTransformedFormula } from './util';

// Numeric text as a sheet reads it: an optional sign, digits with an optional decimal
// point, and an optional exponent. Unary plus also read blank text as 0, the 0x, 0b and
// 0o literals as numbers, and booleans as 1 and 0.
const NUMERIC_TEXT = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

export function getCellValueNumber(cellValue: CellValue) {
    if (typeof cellValue === 'number') {
        return cellValue;
    }

    if (typeof cellValue === 'string') {
        const text = cellValue.trim();
        return NUMERIC_TEXT.test(text) ? Number(text) : Number.NaN;
    }

    return Number.NaN;
}

export function getNumericValidationValue(cellInfo: IValidatorCellInfo<CellValue>) {
    if (cellInfo.isInArrayFormulaRange) {
        // Excel orders logical results above finite numbers, even when stored as 0 or 1.
        if (cellInfo.t === CellValueType.BOOLEAN) {
            return Number.POSITIVE_INFINITY;
        }
        if (cellInfo.t !== CellValueType.NUMBER) {
            return Number.NaN;
        }
    }
    return getCellValueNumber(cellInfo.value);
}

function comparisonValue(value: number): number {
    return Number.isFinite(value) ? strip(value) : value;
}

export class DecimalValidator extends BaseSheetValidator {
    private readonly _customFormulaService = this.injector.get(DataValidationCustomFormulaService);
    id: string = DataValidationType.DECIMAL;
    private readonly _lexerTreeBuilder = this.injector.get(LexerTreeBuilder);
    title: string = 'sheets-data-validation.decimal.title';
    order = 20;

    operators: DataValidationOperator[] = [
        DataValidationOperator.BETWEEN,
        DataValidationOperator.EQUAL,
        DataValidationOperator.GREATER_THAN,
        DataValidationOperator.GREATER_THAN_OR_EQUAL,
        DataValidationOperator.LESS_THAN,
        DataValidationOperator.LESS_THAN_OR_EQUAL,
        DataValidationOperator.NOT_BETWEEN,
        DataValidationOperator.NOT_EQUAL,
    ];

    scopes: string | string[] = ['sheet'];

    protected readonly _invalidFormulaMessageKey: LocaleKey = 'sheets-data-validation.validFail.number';

    private _isFormulaOrNumber(formula: string, unitId: string) {
        return !Tools.isBlank(formula) && (isFormulaString(formula) || !Number.isNaN(this._parseNumber(formula, unitId)));
    }

    override async isValidType(cellInfo: IValidatorCellInfo<CellValue>, formula: IFormulaResult, rule: IDataValidationRule) {
        return !Number.isNaN(getNumericValidationValue(cellInfo));
    }

    override transform(cellInfo: IValidatorCellInfo<CellValue>, formula: IFormulaResult, rule: IDataValidationRule) {
        return {
            ...cellInfo,
            value: getNumericValidationValue(cellInfo),
        };
    }

    protected override _compare(cell: IValidatorCellInfo<number>, formula: IFormulaResult<number>, rule: IDataValidationRule) {
        if (rule.type !== DataValidationType.TIME && !cell.isInArrayFormulaRange) {
            return super._compare(cell, formula, rule);
        }

        // XLSX literals and calculated values can represent the same boundary at different precisions.
        return super._compare(
            { ...cell, value: comparisonValue(cell.value) },
            { ...formula, formula1: comparisonValue(formula.formula1), formula2: comparisonValue(formula.formula2) },
            rule
        );
    }

    protected _parseNumber(formula: Nullable<string | number | boolean>, _unitId: string) {
        if (formula === undefined || formula === null) {
            return Number.NaN;
        }

        return +formula;
    }

    async parseFormula(rule: IDataValidationRule, unitId: string, subUnitId: string, row: number, column: number): Promise<IFormulaResult> {
        const formulaResult1 = await this._customFormulaService.getCellFormulaValue(unitId, subUnitId, rule.uid, row, column);
        const formulaResult2 = await this._customFormulaService.getCellFormula2Value(unitId, subUnitId, rule.uid, row, column);
        const { formula1, formula2 } = rule;

        const isFormulaValid = isLegalFormulaResult(String(formulaResult1?.v)) && isLegalFormulaResult(String(formulaResult2?.v));
        const info = {
            formula1: this._parseNumber(isFormulaString(formula1) ? formulaResult1?.v : formula1, unitId),
            formula2: this._parseNumber(isFormulaString(formula2) ? formulaResult2?.v : formula2, unitId),
            isFormulaValid,
        };

        return info;
    }

    override validatorFormula(rule: IDataValidationRule, unitId: string, subUnitId: string): IFormulaValidResult {
        const operator = rule.operator;
        if (!operator) {
            return {
                success: true,
            };
        }
        const formula1Success = Tools.isDefine(rule.formula1) && this._isFormulaOrNumber(rule.formula1, unitId);
        const formula2Success = Tools.isDefine(rule.formula2) && this._isFormulaOrNumber(rule.formula2, unitId);
        const isTwoFormula = TWO_FORMULA_OPERATOR_COUNT.includes(operator);
        const errorMsg = this.localeService.t<LocaleKey>(this._invalidFormulaMessageKey);
        if (isTwoFormula) {
            return {
                success: formula1Success && formula2Success,
                formula1: formula1Success ? undefined : errorMsg,
                formula2: formula2Success ? undefined : errorMsg,
            };
        }

        return {
            success: formula1Success,
            formula1: formula1Success ? '' : errorMsg,
        };
    }

    override generateRuleErrorMessage(rule: IDataValidationRuleBase, position: ISheetLocationBase) {
        if (!rule.operator) {
            return this.localeService.t<LocaleKey>(OperatorErrorTitleMap.NONE, this.titleStr);
        }

        const { transformedFormula1, transformedFormula2 } = getTransformedFormula(this._lexerTreeBuilder, rule as ISheetDataValidationRule, position);
        return this.localeService.t<LocaleKey>(OperatorErrorTitleMap[rule.operator], transformedFormula1 ?? '', transformedFormula2 ?? '');
    }
}

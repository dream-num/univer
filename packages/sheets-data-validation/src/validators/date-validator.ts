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
    ParseOptions,
    Workbook,
} from '@univerjs/core';
import type { IFormulaResult, IFormulaValidResult, IValidatorCellInfo } from '@univerjs/data-validation';
import type { ISheetLocationBase } from '@univerjs/sheets';
import {
    CellValueType,
    DataValidationOperator,
    DataValidationType,
    DateSystem,
    excelSerialToDateTimeParts,
    getNumfmtLocaleTag,
    isFormulaString,
    IUniverInstanceService,
    numfmt,
    Tools,
    UniverInstanceType,
} from '@univerjs/core';
import { LexerTreeBuilder } from '@univerjs/engine-formula';
import type { LocaleKey } from '../locale/types';
import { DateOperatorErrorTitleMap, DateOperatorNameMap, DateOperatorTitleMap } from '../common/date-text-map';
import { DataValidationCustomFormulaService } from '../services/dv-custom-formula.service';
import { TWO_FORMULA_OPERATOR_COUNT } from '../types/const/two-formula-operators';
import { isLegalFormulaResult } from '../utils/formula';
import { BaseSheetValidator } from './base-sheet-validator';
import { getTransformedFormula } from './util';

const transformDate2SerialNumber = (value: Nullable<CellValue>, options: ParseOptions = {}): number | undefined => {
    if (value === undefined || value === null || typeof value === 'boolean') {
        return undefined;
    }

    if (typeof value === 'number' || !Number.isNaN(+value)) {
        return +value;
    }

    // transform date string to serial number
    return numfmt.parseDate(value, options)?.v as number | undefined;
};

function pad(value: number): string {
    return String(value).padStart(2, '0');
}

export class DateValidator extends BaseSheetValidator {
    id: string = DataValidationType.DATE;
    title: string = 'sheets-data-validation.date.title';
    order = 40;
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
    private readonly _customFormulaService = this.injector.get(DataValidationCustomFormulaService);
    private readonly _lexerTreeBuilder = this.injector.get(LexerTreeBuilder);
    private readonly _univerInstanceService = this.injector.get(IUniverInstanceService);

    private _getParseOptions(unitId?: string, workbook?: Workbook): ParseOptions {
        const targetWorkbook = workbook ?? (unitId
            ? this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET)
            : undefined);
        return targetWorkbook
            ? { locale: getNumfmtLocaleTag(targetWorkbook.getSnapshot().locale), dateSystem: targetWorkbook.getDateSystem() }
            : { dateSystem: DateSystem.Date1900 };
    }

    override async parseFormula(rule: IDataValidationRule, unitId: string, subUnitId: string, row: number, column: number): Promise<IFormulaResult<number | undefined>> {
        const formulaResult1 = await this._customFormulaService.getCellFormulaValue(unitId, subUnitId, rule.uid, row, column);
        const formulaResult2 = await this._customFormulaService.getCellFormula2Value(unitId, subUnitId, rule.uid, row, column);

        const { formula1, formula2 } = rule;
        const isFormulaValid = isLegalFormulaResult(String(formulaResult1?.v)) && isLegalFormulaResult(String(formulaResult2?.v));

        return {
            formula1: transformDate2SerialNumber(isFormulaString(formula1) ? formulaResult1?.v : formula1, this._getParseOptions(unitId)),
            formula2: transformDate2SerialNumber(isFormulaString(formula2) ? formulaResult2?.v : formula2, this._getParseOptions(unitId)),
            isFormulaValid,
        };
    }

    override async isValidType(info: IValidatorCellInfo, _formula?: IFormulaResult, rule?: IDataValidationRule): Promise<boolean> {
        const { interceptValue, value } = info;
        // Formula results can encode a logical value as 0 or 1.
        if (info.t === CellValueType.BOOLEAN) {
            return false;
        }

        // A date comparison uses serials (including negative ones). A date-only rule
        // still requires a recognizable date rather than an unformatted number.
        if (rule?.operator) {
            if (info.t === CellValueType.NUMBER || typeof value === 'number') {
                return Number.isFinite(transformDate2SerialNumber(value));
            }
            if (typeof value === 'string' && Number.isFinite(+value)) {
                return false;
            }
        }

        if (typeof interceptValue === 'string') {
            return Boolean(numfmt.parseDate(interceptValue, this._getParseOptions(info.unitId, info.workbook)));
        }

        return false;
    }

    private _validatorSingleFormula(formula: string | undefined, options: ParseOptions) {
        return !Tools.isBlank(formula) && (isFormulaString(formula) || !Number.isNaN(+formula!) || Boolean(formula && numfmt.parseDate(formula, options)));
    }

    override validatorFormula(rule: IDataValidationRule, unitId: string, _subUnitId: string): IFormulaValidResult {
        const operator = rule.operator;
        if (!operator) {
            return {
                success: true,
            };
        }

        const options = this._getParseOptions(unitId);
        const formula1Success = this._validatorSingleFormula(rule.formula1, options);
        const errorMsg = this.localeService.t<LocaleKey>('sheets-data-validation.validFail.date');
        const isTwoFormula = TWO_FORMULA_OPERATOR_COUNT.includes(operator);
        if (isTwoFormula) {
            const formula2Success = this._validatorSingleFormula(rule.formula2, options);
            return {
                success: formula1Success && formula2Success,
                formula1: formula1Success ? undefined : errorMsg,
                formula2: formula2Success ? undefined : errorMsg,
            };
        }

        return {
            success: formula1Success,
            formula1: formula1Success ? undefined : errorMsg,
        };
    }

    override normalizeFormula(rule: IDataValidationRule, unitId: string, _subUnitId: string): { formula1: string | undefined; formula2: string | undefined } {
        const { formula1, formula2, bizInfo } = rule;
        const options = this._getParseOptions(unitId);
        const normalizeSingleFormula = (formula: string | undefined) => {
            if (!formula) {
                return formula;
            }
            const serial = !Number.isNaN(+formula) ? +formula : numfmt.parseDate(formula, options)?.v;
            if (typeof serial !== 'number') {
                return '';
            }
            const date = excelSerialToDateTimeParts(serial, { dateSystem: options.dateSystem ?? DateSystem.Date1900 });
            if (!date) return '';

            const dateText = `${String(date.year).padStart(4, '0')}-${pad(date.month)}-${pad(date.day)}`;
            if (!bizInfo?.showTime) return dateText;

            // A whole second can fall just below its boundary in a fractional Excel serial.
            const [, , , hours, minutes, seconds] = numfmt.dateFromSerial(serial);
            return `${dateText} ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
        };

        return {
            formula1: isFormulaString(formula1) ? formula1 : normalizeSingleFormula(`${formula1}`),
            formula2: isFormulaString(formula2) ? formula2 : normalizeSingleFormula(`${formula2}`),
        };
    }

    override transform(cellInfo: IValidatorCellInfo<CellValue>, _formula: IFormulaResult, _rule: IDataValidationRule): IValidatorCellInfo<number> {
        const { value } = cellInfo;

        return {
            ...cellInfo,
            value: transformDate2SerialNumber(value, this._getParseOptions(cellInfo.unitId, cellInfo.workbook))!,
        };
    }

    override get operatorNames() {
        return this.operators.map((operator) => this.localeService.t(DateOperatorNameMap[operator]));
    }

    override generateRuleName(rule: IDataValidationRuleBase): string {
        if (!rule.operator) {
            return this.localeService.t<LocaleKey>(DateOperatorTitleMap.NONE);
        }

        return this.localeService.t<LocaleKey>(
            DateOperatorTitleMap[rule.operator],
            rule.formula1 ?? '',
            rule.formula2 ?? '',
            this.titleStr
        );
    }

    override generateRuleErrorMessage(rule: IDataValidationRuleBase, pos: ISheetLocationBase) {
        if (!rule.operator) {
            return this.titleStr;
        }
        const { transformedFormula1, transformedFormula2 } = getTransformedFormula(this._lexerTreeBuilder, rule as ISheetDataValidationRule, pos);

        return this.localeService.t<LocaleKey>(DateOperatorErrorTitleMap[rule.operator], transformedFormula1 ?? '', transformedFormula2 ?? '');
    }
}

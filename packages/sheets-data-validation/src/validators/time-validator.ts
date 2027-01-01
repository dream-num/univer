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

import type { CellValue, IDataValidationRule, Nullable, Workbook } from '@univerjs/core';
import type { IFormulaResult, IValidatorCellInfo } from '@univerjs/data-validation';
import {
    CellValueType,
    DataValidationType,
    getNumfmtLocaleTag,
    isFormulaString,
    IUniverInstanceService,
    numfmt,
    UniverInstanceType,
} from '@univerjs/core';
import { TWO_FORMULA_OPERATOR_COUNT } from '../types/const/two-formula-operators';
import { DecimalValidator, getCellValueNumber } from './decimal-validator';

export class TimeValidator extends DecimalValidator {
    override id = DataValidationType.TIME;
    override title = 'sheets-data-validation.time.title';
    override order = 45;

    protected override readonly _invalidFormulaMessageKey = 'sheets-data-validation.validFail.time';
    private readonly _univerInstanceService = this.injector.get(IUniverInstanceService);

    protected override _parseNumber(value: Nullable<CellValue>, unitId: string) {
        if (typeof value === 'number') {
            return value;
        }
        if (typeof value !== 'string') {
            return Number.NaN;
        }

        const serial = getCellValueNumber(value);
        if (Number.isFinite(serial)) {
            return serial;
        }

        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        const options = workbook ? { locale: getNumfmtLocaleTag(workbook.getSnapshot().locale) } : undefined;
        return numfmt.parseTime(value, options)?.v ?? Number.NaN;
    }

    override normalizeFormula(rule: IDataValidationRule, unitId: string, _subUnitId: string) {
        // XLSX time bounds are serials or formulas. Localized text is only an editor input.
        const normalize = (bound: string | undefined) => {
            if (!bound || isFormulaString(bound)) {
                return bound;
            }
            const serial = this._parseNumber(bound, unitId);
            return Number.isFinite(serial) ? String(serial) : bound;
        };

        return { formula1: normalize(rule.formula1), formula2: normalize(rule.formula2) };
    }

    override async isValidType(cellInfo: IValidatorCellInfo<CellValue>, formula: IFormulaResult, rule: IDataValidationRule) {
        // The sheet parses user-entered times. Explicit text cells must stay text.
        if (cellInfo.t === CellValueType.STRING || cellInfo.t === CellValueType.FORCE_STRING) {
            return false;
        }
        if (cellInfo.t !== CellValueType.BOOLEAN && !Number.isFinite(getCellValueNumber(cellInfo.value))) {
            return false;
        }

        if (!rule.operator) {
            return true;
        }

        return Number.isFinite(formula.formula1) &&
            (!TWO_FORMULA_OPERATOR_COUNT.includes(rule.operator) || Number.isFinite(formula.formula2));
    }

    override transform(cellInfo: IValidatorCellInfo<CellValue>, formula: IFormulaResult, rule: IDataValidationRule) {
        if (cellInfo.t === CellValueType.BOOLEAN) {
            // Excel orders both logical values above every finite time bound.
            return { ...cellInfo, value: Number.POSITIVE_INFINITY };
        }
        return super.transform(cellInfo, formula, rule);
    }
}

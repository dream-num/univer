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

import type { IDataValidationRule, IDataValidationRuleBase } from '@univerjs/core';
import type { IValidatorCellInfo } from '@univerjs/data-validation';
import type { ISheetLocationBase } from '@univerjs/sheets';
import { CellValueType, DataValidationType } from '@univerjs/core';
import { BaseDataValidator } from '@univerjs/data-validation';
import type { LocaleKey } from '../locale/types';
import { OperatorErrorTitleMap, OperatorTextMap, OperatorTitleMap } from '../types/const/operator-text-map';

export abstract class BaseSheetValidator extends BaseDataValidator {
    override async validator(cellInfo: IValidatorCellInfo, rule: IDataValidationRule): Promise<boolean> {
        if (!this.isEmptyCellValue(cellInfo.value) || (rule.allowBlank !== false && rule.type !== DataValidationType.TIME)) {
            return super.validator(cellInfo, rule);
        }

        // With Ignore blank disabled Excel evaluates the rule, including custom ISBLANK tests.
        switch (rule.type) {
            case DataValidationType.CUSTOM:
                return this._validateValue(cellInfo, rule);
            case DataValidationType.TEXT_LENGTH:
                return this._validateValue({ ...cellInfo, value: '' }, rule);
            case DataValidationType.WHOLE:
            case DataValidationType.DECIMAL:
            case DataValidationType.DATE:
            case DataValidationType.TIME: {
                // Only a genuine blank compares as zero. A spill may have no raw cell at all.
                const cell = cellInfo.worksheet.getCellRaw(cellInfo.row, cellInfo.column);
                const isText = cellInfo.t === CellValueType.STRING || cellInfo.t === CellValueType.FORCE_STRING;
                if (cell?.f || cell?.si || cellInfo.isInArrayFormulaRange || (isText && cell?.v === '')) {
                    return false;
                }
                return rule.allowBlank !== false || this._validateValue({ ...cellInfo, value: 0 }, rule);
            }
            default:
                return false;
        }
    }

    override get operatorNames() {
        return this.operators.map((operator) => this.localeService.t(OperatorTextMap[operator]));
    }

    override generateRuleName(rule: IDataValidationRuleBase): string {
        if (!rule.operator) {
            return this.localeService.t<LocaleKey>(OperatorTitleMap.NONE, this.titleStr);
        }

        return this.localeService.t<LocaleKey>(
            OperatorTitleMap[rule.operator],
            rule.formula1 ?? '',
            rule.formula2 ?? '',
            this.titleStr
        );
    }

    override generateRuleErrorMessage(rule: IDataValidationRuleBase, _position: ISheetLocationBase) {
        if (!rule.operator) {
            return this.localeService.t<LocaleKey>(OperatorErrorTitleMap.NONE, this.titleStr);
        }

        return this.localeService.t<LocaleKey>(OperatorErrorTitleMap[rule.operator], rule.formula1 ?? '', rule.formula2 ?? '');
    }
}

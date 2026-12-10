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
    IColorScale,
    IConditionFormattingRule,
    IDataBar,
    IFormulaHighlightCell,
    IIconSet,
} from '@univerjs/sheets-conditional-formatting';
import { Tools } from '@univerjs/core';
import { CFRuleType, CFSubRuleType, CFValueType } from '@univerjs/sheets-conditional-formatting';

export function getRuleFormulas(rule: IConditionFormattingRule): string[] {
    const formulas: string[] = [];
    const ruleConfig = rule.rule;
    switch (ruleConfig.type) {
        case CFRuleType.highlightCell:
            if (ruleConfig.subType === CFSubRuleType.formula) {
                formulas.push((ruleConfig as IFormulaHighlightCell).value);
            }
            break;
        case CFRuleType.dataBar: {
            const dataBar = ruleConfig as IDataBar;
            if (dataBar.config.min.type === CFValueType.formula) {
                formulas.push(dataBar.config.min.value as string);
            }
            if (dataBar.config.max.type === CFValueType.formula) {
                formulas.push(dataBar.config.max.value as string);
            }
            break;
        }
        case CFRuleType.colorScale: {
            const colorScale = ruleConfig as IColorScale;
            colorScale.config.forEach((item) => {
                if (item.value.type === CFValueType.formula) {
                    formulas.push(item.value.value as string);
                }
            });
            break;
        }
        case CFRuleType.iconSet: {
            const iconSet = ruleConfig as IIconSet;
            iconSet.config.forEach((item) => {
                if (item.value.type === CFValueType.formula) {
                    formulas.push(item.value.value as string);
                }
            });
            break;
        }
    }
    return formulas;
}

export function updateRuleFormulas(rule: IConditionFormattingRule, formulas: string[]): IConditionFormattingRule {
    const newRule = Tools.deepClone(rule);
    const ruleConfig = newRule.rule;
    let formulaIndex = 0;
    switch (ruleConfig.type) {
        case CFRuleType.highlightCell:
            if (ruleConfig.subType === CFSubRuleType.formula) {
                (ruleConfig as IFormulaHighlightCell).value = formulas[formulaIndex++];
            }
            break;
        case CFRuleType.dataBar: {
            const dataBar = ruleConfig as IDataBar;
            if (dataBar.config.min.type === CFValueType.formula) {
                dataBar.config.min.value = formulas[formulaIndex++];
            }
            if (dataBar.config.max.type === CFValueType.formula) {
                dataBar.config.max.value = formulas[formulaIndex++];
            }
            break;
        }
        case CFRuleType.colorScale: {
            const colorScale = ruleConfig as IColorScale;
            colorScale.config.forEach((item) => {
                if (item.value.type === CFValueType.formula) {
                    item.value.value = formulas[formulaIndex++];
                }
            });
            break;
        }
        case CFRuleType.iconSet: {
            const iconSet = ruleConfig as IIconSet;
            iconSet.config.forEach((item) => {
                if (item.value.type === CFValueType.formula) {
                    item.value.value = formulas[formulaIndex++];
                }
            });
            break;
        }
    }
    return newRule;
}

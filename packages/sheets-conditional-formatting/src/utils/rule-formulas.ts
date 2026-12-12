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

import type { IAccessor, IRange } from '@univerjs/core';
import {
    getIntersectRange,
    isFormulaString,
    MAX_COLUMN_COUNT,
    MAX_ROW_COUNT,
    moveRangeByOffset,
    Rectangle,
    Tools,
} from '@univerjs/core';
import { deserializeRangeWithSheetWithCache, LexerTreeBuilder, sequenceNodeType } from '@univerjs/engine-formula';
import type {
    IColorScale,
    IConditionFormattingRule,
    IDataBar,
    IFormulaHighlightCell,
    IIconSet,
} from '../models/type';
import { CFRuleType, CFSubRuleType, CFValueType } from '../base/const';

// A literal #REF! at a group's anchor would also invalidate every valid cell in that group.
// Split only at reference boundaries, keeping the fully valid group first for the original cfId.
function splitByReference(group: IRange[], valid: IRange): IRange[][] {
    const inside: IRange[] = [];
    const outside: IRange[] = [];
    for (const range of group) {
        if (Rectangle.contains(valid, range)) {
            inside.push(range);
            continue;
        }
        const intersection = getIntersectRange(range, valid);
        if (!intersection) {
            outside.push(range);
        } else {
            inside.push(intersection);
            outside.push(...Rectangle.subtract(range, valid));
        }
    }
    return [inside, outside].filter((ranges) => ranges.length);
}

/** Keep each cell's relative references when the rule's top-left area changes. */
export function rebaseRuleRanges(accessor: IAccessor, rule: IConditionFormattingRule, ranges: IRange[]) {
    const formulas = getRuleFormulas(rule);
    if (!formulas.length || !rule.ranges.length || !ranges.length) {
        return [{ ...rule, ranges }];
    }
    // Imported areas and the result of subtracting ranges need not be in evaluation order.
    const from = Rectangle.sort([...rule.ranges])[0];
    const to = Rectangle.sort([...ranges])[0];
    if (to.startColumn === from.startColumn && to.startRow === from.startRow) {
        return [{ ...rule, ranges }];
    }
    const lexer = accessor.get(LexerTreeBuilder);
    const boundaries: IRange[] = [];
    if (to.startColumn < from.startColumn || to.startRow < from.startRow) {
        for (const formula of formulas) {
            if (!isFormulaString(formula)) continue;
            for (const node of lexer.sequenceNodesBuilder(formula) ?? []) {
                if (typeof node === 'string' || node.nodeType !== sequenceNodeType.REFERENCE) continue;
                const { range } = deserializeRangeWithSheetWithCache(node.token);
                const ref = moveRangeByOffset(range, -from.startColumn, -from.startRow);
                // Whole rows/columns have NaN on their unbounded axis.
                const startRow = Math.max(0, -ref.startRow, -ref.endRow) || 0;
                const startColumn = Math.max(0, -ref.startColumn, -ref.endColumn) || 0;
                if (startRow || startColumn) {
                    boundaries.push({ startRow, startColumn, endRow: MAX_ROW_COUNT - 1, endColumn: MAX_COLUMN_COUNT - 1 });
                }
            }
        }
    }
    let groups = [ranges];
    if (boundaries.some(({ startRow, startColumn }) => to.startRow < startRow || to.startColumn < startColumn)) {
        // Each split can give a disjoint area a new anchor. Check every relative reference.
        for (const valid of boundaries) {
            groups = groups.flatMap((group) => splitByReference(group, valid));
        }
    }
    return groups.map((group) => {
        const anchor = group === ranges ? to : Rectangle.sort([...group])[0];
        const x = anchor.startColumn - from.startColumn;
        const y = anchor.startRow - from.startRow;
        if (!x && !y) return { ...rule, ranges: group };
        const moved = formulas.map((formula) => isFormulaString(formula) ? lexer.moveFormulaRefOffset(formula, x, y) : formula);
        return updateRuleFormulas({ ...rule, ranges: group }, moved);
    });
}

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

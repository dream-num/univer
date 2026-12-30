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

import { describe, expect, it } from 'vitest';
import type { IConditionFormattingRule, ITextHighlightCell } from '../type';
import { CFRuleType, CFSubRuleType, CFTextOperator } from '../../base/const';
import { ConditionalFormattingRuleModel } from '../conditional-formatting-rule-model';

function createRule(startRow: number): IConditionFormattingRule<ITextHighlightCell> {
    return {
        cfId: 'a',
        ranges: [{ startRow, endRow: startRow + 2, startColumn: 0, endColumn: 0 }],
        stopIfTrue: false,
        rule: {
            type: CFRuleType.highlightCell,
            subType: CFSubRuleType.text,
            operator: CFTextOperator.containsText,
            value: 'x',
            style: { bl: 1 },
        },
    };
}

describe('ConditionalFormattingRuleModel', () => {
    it('keeps the original add payload intact when updating the stored rule', () => {
        const model = new ConditionalFormattingRuleModel();
        const added = createRule(0);
        model.addRule('unit', 'sheet', added);
        const stored = model.getRule('unit', 'sheet', 'a')!;

        model.setRule('unit', 'sheet', createRule(10), 'a');

        expect(added).toEqual(createRule(0));
        expect(stored).toEqual(createRule(10));
        expect(model.getRule('unit', 'sheet', 'a')).toBe(stored);
    });

    it('isolates nested ranges and styles from the add payload', () => {
        const model = new ConditionalFormattingRuleModel();
        const added = createRule(0);
        model.addRule('unit', 'sheet', added);
        added.ranges[0].startRow = 1;
        added.rule.style.bl = 0;
        expect(model.getRule('unit', 'sheet', 'a')).toEqual(createRule(0));
    });

    it('isolates nested ranges and styles from the update payload', () => {
        const model = new ConditionalFormattingRuleModel();
        model.addRule('unit', 'sheet', createRule(0));
        const replacement = createRule(10);
        model.setRule('unit', 'sheet', replacement, 'a');
        replacement.ranges[0].startRow = 11;
        replacement.rule.style.bl = 0;
        expect(model.getRule('unit', 'sheet', 'a')).toEqual(createRule(10));
    });

    it('emits the incoming rule for a duplicate ID without replacing the stored rule', () => {
        const model = new ConditionalFormattingRuleModel();
        const events: IConditionFormattingRule[] = [];
        const subscription = model.$ruleChange.subscribe(({ rule }) => events.push(rule));
        model.addRule('unit', 'sheet', createRule(0));
        const duplicate = createRule(10);
        model.addRule('unit', 'sheet', duplicate);
        subscription.unsubscribe();

        expect(events).toHaveLength(2);
        expect(events[0]).toBe(model.getRule('unit', 'sheet', 'a'));
        expect(events[1]).toBe(duplicate);
        expect(model.getSubunitRules('unit', 'sheet')).toEqual([createRule(0)]);
    });
});

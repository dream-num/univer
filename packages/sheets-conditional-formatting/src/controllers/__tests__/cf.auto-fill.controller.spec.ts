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

// @vitest-environment node

import { AUTO_FILL_APPLY_TYPE } from '@univerjs/sheets';
import { expect, it } from 'vitest';
import { addFormulaHighlight, addHighlight, createHeadlessCfTestBed } from './create-headless-cf-test-bed';

it.each([
    ['A2:A4', 'A2', 'A1:A2', '=B1>0'],
    ['B1:D1', 'B1', 'A1:B1', '=A1>0'],
])('isolates an out-of-bounds reference when extending %s from %s to %s', async (range, source, target, formula) => {
    const { univer, workbook, active } = createHeadlessCfTestBed();
    try {
        active.getRange(source).setValue(1);
        addFormulaHighlight(active, formula, range);
        addHighlight(active, 'A1:D4');
        const rules = () => active.getConditionalFormattingRules();
        const [higher, original] = rules().map((rule) => rule.cfId);
        expect(await active.getRange(source).autoFill(active.getRange(target), AUTO_FILL_APPLY_TYPE.COPY)).toBe(true);
        const expected = [
            { cfId: higher },
            { rule: { value: '=#REF!>0' }, ranges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }] },
            { cfId: original, rule: { value: formula } },
        ];
        expect(rules()).toMatchObject(expected);
        workbook.undo();
        expect(rules()).toMatchObject([{ cfId: higher }, { cfId: original, rule: { value: formula } }]);
        workbook.redo();
        expect(rules()).toMatchObject(expected);
    } finally {
        univer.dispose();
    }
});

it.each([
    ['A3:A4', 'A3', 'A1:A3', '=D1+$D1+D$3+$D$3>0'],
    ['C2:D2', 'C2', 'A2:C2', '=B3+$D3+B$3+$D$3>0'],
    ['A2:A6', 'A1', 'A1:A3', '=D5+$D5+D$3+$D$3>0'],
])('adjusts the formula of %s when filling from %s to %s', async (range, source, target, expected) => {
    const { univer, active, workbook } = createHeadlessCfTestBed();
    try {
        const original = '=D3+$D3+D$3+$D$3>0';
        active.getRange(source).setValue(10);
        addFormulaHighlight(active, original, range);
        expect(await active.getRange(source).autoFill(active.getRange(target), AUTO_FILL_APPLY_TYPE.COPY)).toBe(true);
        expect(active.getConditionalFormattingRules()).toMatchObject([{ rule: { value: expected } }]);
        workbook.undo();
        expect(active.getConditionalFormattingRules()).toMatchObject([{ rule: { value: original } }]);
        workbook.redo();
        expect(active.getConditionalFormattingRules()).toMatchObject([{ rule: { value: expected } }]);
    } finally {
        univer.dispose();
    }
});

it('fills conditional formatting on the target sheet with the Facade', async () => {
    const { univer, active, other } = createHeadlessCfTestBed();
    try {
        addHighlight(active, 'A1');
        addHighlight(other, 'A1');
        const source = other.getRange('A1');
        source.setValue(10);
        expect(await source.autoFill(other.getRange('A1:A3'), AUTO_FILL_APPLY_TYPE.COPY)).toBe(true);
        expect(other.getRange('A3').getValue()).toBe(10);
        expect(other.getConditionalFormattingRules()).toMatchObject([{ ranges: [{ startRow: 0, endRow: 2 }] }]);
        expect(active.getConditionalFormattingRules()).toMatchObject([{ ranges: [{ startRow: 0, endRow: 0 }] }]);
    } finally {
        univer.dispose();
    }
});

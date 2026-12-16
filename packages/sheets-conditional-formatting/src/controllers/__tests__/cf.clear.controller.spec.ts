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

import { ICommandService, RedoCommand, UndoCommand } from '@univerjs/core';
import {
    ClearSelectionAllCommand,
    ClearSelectionFormatCommand,
    INTERCEPTOR_POINT,
    SheetInterceptorService,
} from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CFValueType } from '../../base/const';
import { ConditionalFormattingFormulaService } from '../../services/conditional-formatting-formula.service';
import { addFormulaHighlight, addHighlight, createHeadlessCfTestBed } from './create-headless-cf-test-bed';

describe('conditional formatting when clearing cells', () => {
    let bed: ReturnType<typeof createHeadlessCfTestBed>;
    beforeEach(() => {
        bed = createHeadlessCfTestBed();
    });
    afterEach(() => bed.univer.dispose());

    it('keeps valid references when the first remaining cell is left of the grid for one reference', () => {
        const { active, workbook } = bed;
        addFormulaHighlight(active, '=IFERROR(B1,0)+$D1>0', 'C1', 'A2:C2');
        active.getRange('C1').clearFormat();
        const remaining = [
            { ranges: [{ startRow: 1, endRow: 1, startColumn: 0, endColumn: 0 }], rule: { value: '=IFERROR(#REF!,0)+$D2>0' } },
            { ranges: [{ startRow: 1, endRow: 1, startColumn: 1, endColumn: 2 }], rule: { value: '=IFERROR(A2,0)+$D2>0' } },
        ];
        expect(active.getConditionalFormattingRules()).toMatchObject(remaining);
        workbook.undo();
        expect(active.getConditionalFormattingRules()).toMatchObject([{ rule: { value: '=IFERROR(B1,0)+$D1>0' } }]);
        workbook.redo();
        expect(active.getConditionalFormattingRules()).toMatchObject(remaining);
    });

    it.each(['clearFormat', 'clear', 'clearConditionalFormatRules'] as const)('%s adjusts relative references from the first surviving area', (method) => {
        const { active, workbook } = bed;
        const original = '=B2+$B2+B$2+$B$2>0';
        addFormulaHighlight(active, original, 'C5:C6', 'A2:A3');
        active.getRange('A2:A3')[method]();
        const remaining = [{ ranges: [{ startRow: 4, startColumn: 2 }], rule: { value: '=D5+$B5+D$2+$B$2>0' } }];
        expect(active.getConditionalFormattingRules()).toMatchObject(remaining);
        const registered = () => bed.injector.get(ConditionalFormattingFormulaService).getSubUnitFormulaMap('book', 'active')?.getValues();
        expect(registered()).toMatchObject([{ formulaText: '=D5+$B5+D$2+$B$2>0' }]);
        workbook.undo();
        expect(active.getConditionalFormattingRules()).toMatchObject([{ rule: { value: original } }]);
        expect(registered()).toMatchObject([{ formulaText: original }]);
        workbook.redo();
        expect(active.getConditionalFormattingRules()).toMatchObject(remaining);
    });

    it('moves the relative coordinates of both data bar thresholds when the first column is cleared', () => {
        const { active } = bed;
        active.addConditionalFormattingRule(active.newConditionalFormattingRule().setDataBar({
            min: { type: CFValueType.formula, value: '=Other!B$1' },
            max: { type: CFValueType.formula, value: '=SUM($B2:C2)' },
            positiveColor: '#00ff00',
            nativeColor: '#ff0000',
        }).setRanges([active.getRange('A2:C2').getRange()]).build());
        active.getRange('A2').clearFormat();
        expect(active.getConditionalFormattingRules()).toMatchObject([{
            rule: { config: { min: { value: '=Other!C$1' }, max: { value: '=SUM($B2:D2)' } } },
        }]);
    });

    it.each(['clearFormat', 'clear'] as const)('%s uses the target sheet and clears only visible rows', async (method) => {
        const { active, other, injector } = bed;
        active.setActiveRange(active.getRange('A1'));
        addHighlight(active, 'A1');
        addHighlight(other, 'B1:B3');
        injector.get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.ROW_FILTERED, {
            handler: (filtered, context, next) => context.subUnitId === other.getSheetId() && context.row === 1 ? true : next(filtered),
        });

        other.getRange('B1:B3')[method]();

        expect(active.getConditionalFormattingRules()).toHaveLength(1);
        expect(other.getConditionalFormattingRules()).toMatchObject([{ ranges: [{ startRow: 1, endRow: 1, startColumn: 1, endColumn: 1 }] }]);
        const commands = injector.get(ICommandService);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(other.getConditionalFormattingRules()).toMatchObject([{ ranges: [{ startRow: 0, endRow: 2 }] }]);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(other.getConditionalFormattingRules()).toMatchObject([{ ranges: [{ startRow: 1, endRow: 1 }] }]);
    });

    it.each([ClearSelectionFormatCommand, ClearSelectionAllCommand])('uses the selection when $id is called without a range', async (command) => {
        const { active, injector } = bed;
        active.setActiveRange(active.getRange('B1'));
        addHighlight(active, 'A1:B1');
        addHighlight(active, 'B1');
        expect(await injector.get(ICommandService).executeCommand(command.id)).toBe(true);
        expect(active.getConditionalFormattingRules()).toMatchObject([{ ranges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }] }]);
    });
});

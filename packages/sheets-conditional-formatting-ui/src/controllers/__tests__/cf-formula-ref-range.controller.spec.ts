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

import type { IConditionalFormattingRuleConfig } from '@univerjs/sheets-conditional-formatting';
import {
    Direction,
    ICommandService,
    IUniverInstanceService,
    LocaleType,
    RANGE_TYPE,
    RedoCommand,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { InsertRowCommand, MoveRowsCommand, RemoveRowCommand, SheetsSelectionsService } from '@univerjs/sheets';
import {
    AddConditionalRuleMutation,
    CFNumberOperator,
    CFRuleType,
    CFSubRuleType,
    CFValueType,
    ConditionalFormattingRuleModel,
    IIconSetType,
    UniverSheetsConditionalFormattingPlugin,
} from '@univerjs/sheets-conditional-formatting';
import { UniverSheetsFormulaPlugin } from '@univerjs/sheets-formula';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConditionalFormattingFormulaRefRangeController } from '../cf-formula-ref-range.controller';

describe('conditional formatting after a structural edit', () => {
    let univer: Univer;
    let commands: ICommandService;
    let model: ConditionalFormattingRuleModel;
    const target = { unitId: 'test', subUnitId: 'items' };
    const range = { startRow: 1, endRow: 3, startColumn: 2, endColumn: 2 };

    beforeEach(() => {
        univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: {} } });
        univer.registerPlugin(UniverSheetsFormulaPlugin);
        univer.registerPlugin(UniverSheetsConditionalFormattingPlugin);
        univer.createUnit(UniverInstanceType.UNIVER_SHEET, { id: 'test', sheetOrder: ['items'], sheets: { items: { id: 'items', name: 'Items' } } });
        const injector = univer.__getInjector();
        injector.get(IUniverInstanceService).focusUnit('test');
        injector.add([ConditionalFormattingFormulaRefRangeController]);
        injector.get(ConditionalFormattingFormulaRefRangeController);
        commands = injector.get(ICommandService);
        model = injector.get(ConditionalFormattingRuleModel);
    });
    afterEach(() => univer.dispose());

    function add(cfId: string, rule: IConditionalFormattingRuleConfig) {
        commands.syncExecuteCommand(AddConditionalRuleMutation.id, { ...target, rule: { cfId, stopIfTrue: true, ranges: [range], rule } });
    }

    it('rewrites every formula threshold while retaining numeric stops and their positions', async () => {
        const low = { type: CFValueType.formula, value: '=$H$2' };
        const high = { type: CFValueType.formula, value: '=$H$4' };
        const middle = { type: CFValueType.num, value: 12 };
        add('bar', { type: CFRuleType.dataBar, isShowValue: true, config: { min: low, max: high, isGradient: false, positiveColor: '#ff0000', nativeColor: '#0000ff' } });
        add('scale', { type: CFRuleType.colorScale, config: [low, middle, high].map((value, index) => ({ value, index, color: '#abcdef' })) });
        add('icons', { type: CFRuleType.iconSet, isShowValue: true, config: [low, high].map((value, i) => ({
            value,
            operator: CFNumberOperator.greaterThan,
            iconType: IIconSetType.threeArrows,
            iconId: String(i),
        })) });
        const read = () => model.getSubunitRules('test', 'items')!.map(({ rule }) => {
            if (rule.type === CFRuleType.dataBar) return [rule.config.min.value, rule.config.max.value];
            if (rule.type === CFRuleType.iconSet || rule.type === CFRuleType.colorScale) return rule.config.map(({ value }) => value.value);
            return [];
        });
        const before = read();
        expect(await commands.executeCommand(InsertRowCommand.id, {
            ...target,
            direction: Direction.UP,
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 25 },
        })).toBe(true);
        const shifted = [['=$H$3', '=$H$5'], ['=$H$3', 12, '=$H$5'], ['=$H$3', '=$H$5']];
        expect(read()).toEqual(shifted);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(read()).toEqual(before);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(read()).toEqual(shifted);
    });

    it('uses the same top-left anchor as the CF evaluator when imported areas are out of order', async () => {
        const later = { ...range, startRow: 11, endRow: 11 };
        commands.syncExecuteCommand(AddConditionalRuleMutation.id, {
            ...target,
            rule: {
                cfId: 'import',
                ranges: [later, range],
                stopIfTrue: false,
                rule: { type: CFRuleType.highlightCell, subType: CFSubRuleType.formula, value: '=H2>0', style: {} },
            },
        });
        expect(await commands.executeCommand(InsertRowCommand.id, {
            ...target,
            direction: Direction.UP,
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 25 },
        })).toBe(true);
        expect(model.getRule('test', 'items', 'import')).toMatchObject({
            ranges: [{ ...range, startRow: 2, endRow: 4 }, { ...later, startRow: 12, endRow: 12 }],
            rule: { value: '=H3>0' },
        });
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(model.getRule('test', 'items', 'import')).toMatchObject({ ranges: [later, range], rule: { value: '=H2>0' } });
    });

    it('shrinks the moved host formula when row 3 is cut before row 11, then restores it on undo', async () => {
        add('relative', { type: CFRuleType.highlightCell, subType: CFSubRuleType.formula, value: '=SUM(H2:H4)>0', style: {} });
        const fromRange = { startRow: 2, endRow: 2, startColumn: 0, endColumn: 25, rangeType: RANGE_TYPE.ROW };
        const toRange = { ...fromRange, startRow: 10, endRow: 10 };
        univer.__getInjector().get(SheetsSelectionsService).addSelections([{ range: fromRange, style: null, primary: null }]);
        expect(await commands.executeCommand(MoveRowsCommand.id, { ...target, fromRange, toRange })).toBe(true);
        const moved = () => model.getSubunitRules('test', 'items')!.filter((rule) => rule.ranges.some((r) => r.startRow <= 9 && r.endRow >= 9));
        expect(moved()).toMatchObject([{ rule: { value: '=SUM(H3:H4)>0' } }]);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(model.getSubunitRules('test', 'items')).toMatchObject([{ cfId: 'relative', ranges: [range], rule: { value: '=SUM(H2:H4)>0' } }]);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(moved()).toMatchObject([{ rule: { value: '=SUM(H3:H4)>0' } }]);
    });

    it('keeps split rules below a higher-priority overlapping stop rule through redo', async () => {
        const config = { type: CFRuleType.highlightCell, subType: CFSubRuleType.formula, style: {} } as const;
        add('split', { ...config, value: '=SUM(H2:H4)>0' });
        add('priority', { ...config, value: '=1' });
        const ids = () => model.getSubunitRules('test', 'items')!.map((rule) => rule.cfId);
        expect(await commands.executeCommand(RemoveRowCommand.id, { ...target, range: { startRow: 2, endRow: 2, startColumn: 0, endColumn: 25 } })).toBe(true);
        const after = ids();
        expect(after).toHaveLength(3);
        expect(after[0]).toBe('priority');
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(ids()).toEqual(['priority', 'split']);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(ids()).toEqual(after);
    });
});

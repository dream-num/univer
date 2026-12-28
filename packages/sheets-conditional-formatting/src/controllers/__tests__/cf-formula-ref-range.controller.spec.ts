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
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IConditionalFormattingRuleConfig } from '../../models/type';
import {
    CFNumberOperator,
    CFRuleType,
    CFSubRuleType,
    CFValueType,
    SHEET_CONDITIONAL_FORMATTING_PLUGIN,
} from '../../base/const';
import { AddConditionalRuleMutation } from '../../commands/mutations/add-conditional-rule.mutation';
import { ConditionalFormattingRuleModel } from '../../models/conditional-formatting-rule-model';
import { IIconSetType } from '../../models/icon-map';
import { UniverSheetsConditionalFormattingPlugin } from '../../plugin';
import { createHeadlessCfTestBed } from './create-headless-cf-test-bed';

it.each([
    ['deleteRows', 'A2', 'A2:A4', 'A2:A6'],
    ['deleteColumns', 'B1', 'B1:D1', 'B1:F1'],
] as const)('restores the original priority and style after undoing %s', (remove, address, short, long) => {
    const { univer, active, workbook, api } = createHeadlessCfTestBed();
    try {
        active.getRange(address).setValue(5);
        const add = (range: string, threshold: number, color: string) => {
            active.addConditionalFormattingRule(active.newConditionalFormattingRule()
                .whenNumberGreaterThan(threshold)
                .setBackground(color)
                .setRanges([active.getRange(range).getRange()])
                .build());
        };
        add(short, 0, '#0000ff');
        add(long, 0, '#00ff00');
        add(short, 10, '#ff0000');
        const ids = () => active.getConditionalFormattingRules().map((rule) => rule.cfId);
        const before = ids();
        expect(active.getRange(address).getBackground()).toBe('rgb(0,255,0)');
        active[remove](1, 3);
        expect(ids()).toEqual([before[1]]);
        workbook.undo();
        expect(ids()).toEqual(before);
        workbook.redo().undo();
        expect(ids()).toEqual(before);
        const copy = api.createWorkbook({ ...workbook.save(), id: 'copy' }).getActiveSheet();
        expect(copy.getConditionalFormattingRules().map((rule) => rule.cfId)).toEqual(before);
        expect(copy.getRange(address).getBackground()).toBe('rgb(0,255,0)');
    } finally {
        univer.dispose();
    }
});

describe('cross-sheet conditional formatting in headless mode', () => {
    let bed: ReturnType<typeof createHeadlessCfTestBed>;
    beforeEach(() => {
        bed = createHeadlessCfTestBed();
    });
    afterEach(() => bed.univer.dispose());

    function addFormula(formula: string) {
        const { active } = bed;
        active.addConditionalFormattingRule(active.newConditionalFormattingRule()
            .whenFormulaSatisfied(formula)
            .setBackground('#00ff00')
            .setRanges([active.getRange('A2:A5').getRange()])
            .build());
    }

    it('renames only references to the target sheet and keeps tracking them through undo and redo', () => {
        const { active, other, workbook } = bed;
        const original = '=AND(Other!$B$2>0,A2<>"Other!B2")';
        const renamed = '=AND(\'New Name\'!$B$2>0,A2<>"Other!B2")';
        addFormula(original);
        other.setName('New Name');
        expect(active.getConditionalFormattingRules()).toMatchObject([{ rule: { value: renamed } }]);
        workbook.undo();
        expect(active.getConditionalFormattingRules()).toMatchObject([{ rule: { value: original } }]);
        workbook.redo();
        expect(active.getConditionalFormattingRules()).toMatchObject([{ rule: { value: renamed } }]);
        other.insertRowsBefore(0, 1);
        expect(active.getConditionalFormattingRules()).toMatchObject([{ rule: { value: '=AND(\'New Name\'!$B$3>0,A2<>"Other!B2")' } }]);
    });

    it('invalidates deleted sheet references and still shifts the rule and its local reference', () => {
        const { active, other, workbook } = bed;
        addFormula('=Other!A1+A2>0');
        expect(workbook.deleteSheet(other)).toBe(true);
        expect(active.getConditionalFormattingRules()).toMatchObject([{ rule: { value: '=#REF!+A2>0' } }]);
        workbook.undo();
        expect(active.getConditionalFormattingRules()).toMatchObject([{ rule: { value: '=Other!A1+A2>0' } }]);
        workbook.redo();
        active.insertRowsAfter(0, 1);
        expect(active.getConditionalFormattingRules()).toMatchObject([{
            ranges: [{ startRow: 2, endRow: 5 }],
            rule: { value: '=#REF!+A3>0' },
        }]);
    });

    it('allows structural edits when an imported rule already references a missing sheet', () => {
        const { active } = bed;
        addFormula('=Missing!A1+A2>0');
        active.insertRowsAfter(0, 1);
        active.insertColumnsBefore(0, 1);
        expect(active.getConditionalFormattingRules()).toMatchObject([{
            ranges: [{ startRow: 2, endRow: 5, startColumn: 1, endColumn: 1 }],
            rule: { value: '=Missing!A1+B3>0' },
        }]);
    });
});

describe('conditional formatting after a structural edit', () => {
    let univer: Univer;
    let commands: ICommandService;
    let model: ConditionalFormattingRuleModel;
    const target = { unitId: 'test', subUnitId: 'items' };
    const range = { startRow: 1, endRow: 3, startColumn: 2, endColumn: 2 };

    beforeEach(() => {
        univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: {} } });
        univer.registerPlugin(UniverSheetsConditionalFormattingPlugin);
        univer.createUnit(UniverInstanceType.UNIVER_SHEET, { id: 'test', sheetOrder: ['items'], sheets: { items: { id: 'items', name: 'Items' } } });
        const injector = univer.__getInjector();
        injector.get(IUniverInstanceService).focusUnit('test');
        commands = injector.get(ICommandService);
        model = injector.get(ConditionalFormattingRuleModel);
    });
    afterEach(() => univer.dispose());

    function add(cfId: string, rule: IConditionalFormattingRuleConfig) {
        commands.syncExecuteCommand(AddConditionalRuleMutation.id, { ...target, rule: { cfId, stopIfTrue: true, ranges: [range], rule } });
    }

    it('updates the rule from the current snapshot after a workbook is reopened', async () => {
        const oldRule = { type: CFRuleType.highlightCell, subType: CFSubRuleType.formula, style: {}, value: '=C2' } as const;
        add('formula', oldRule);
        const instances = univer.__getInjector().get(IUniverInstanceService);
        expect(instances.disposeUnit(target.unitId)).toBe(true);

        const appliesTo = { startRow: 4, endRow: 9, startColumn: 0, endColumn: 0 };
        const rule = {
            cfId: 'formula',
            ranges: [appliesTo],
            stopIfTrue: false,
            rule: { ...oldRule, value: '=AND($A5>3,$A$1<>"x")' },
        };
        univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
            id: target.unitId,
            sheetOrder: [target.subUnitId],
            sheets: { items: { id: target.subUnitId, name: 'Items' } },
            resources: [{ name: SHEET_CONDITIONAL_FORMATTING_PLUGIN, data: JSON.stringify({ items: [rule] }) }],
        });
        instances.focusUnit(target.unitId);
        expect(await commands.executeCommand(InsertRowCommand.id, {
            ...target,
            direction: Direction.UP,
            range: { startRow: 0, endRow: 1, startColumn: 0, endColumn: 25 },
        })).toBe(true);
        expect(model.getSubunitRules(target.unitId, target.subUnitId)).toMatchObject([{
            ranges: [{ ...appliesTo, startRow: 6, endRow: 11 }],
            rule: { value: '=AND($A7>3,$A$3<>"x")' },
        }]);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(model.getRule(target.unitId, target.subUnitId, rule.cfId)).toEqual(rule);
    });

    it('removes a numeric rule when all its rows are deleted and restores its range on undo', async () => {
        add('numeric', {
            type: CFRuleType.highlightCell,
            subType: CFSubRuleType.number,
            operator: CFNumberOperator.greaterThan,
            value: 2,
            style: {},
        });
        expect(await commands.executeCommand(RemoveRowCommand.id, {
            ...target,
            range: { startRow: range.startRow, endRow: range.endRow, startColumn: 0, endColumn: 25 },
        })).toBe(true);
        expect(model.getSubunitRules('test', 'items')).toEqual([]);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(model.getRule('test', 'items', 'numeric')?.ranges).toEqual([range]);
    });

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

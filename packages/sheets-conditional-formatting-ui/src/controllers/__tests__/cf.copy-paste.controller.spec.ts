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

import type { Workbook } from '@univerjs/core';
import type { IConditionFormattingRule } from '@univerjs/sheets-conditional-formatting';
import type { ISheetClipboardHook } from '@univerjs/sheets-ui';
import {
    ICommandService,
    IUniverInstanceService,
    LocaleType,
    ObjectMatrix,
    Range,
    RANGE_TYPE,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { LexerTreeBuilder } from '@univerjs/engine-formula';
import { getMoveRangeCommandMutations } from '@univerjs/sheets';
import {
    AddConditionalRuleMutation,
    CFRuleType,
    CFSubRuleType,
    CFTextOperator,
    ConditionalFormattingRuleModel,
    DeleteConditionalRuleMutation,
    SetConditionalRuleMutation,
    UniverSheetsConditionalFormattingPlugin,
} from '@univerjs/sheets-conditional-formatting';
import { UniverSheetsFormulaPlugin } from '@univerjs/sheets-formula';
import { COPY_TYPE, ISheetClipboardService, PREDEFINED_HOOK_NAME_PASTE } from '@univerjs/sheets-ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCfUiTestBed, TestSheetClipboardService } from '../../__tests__/create-cf-ui-test-bed';
import { ConditionalFormattingCopyPasteController } from '../cf.copy-paste.controller';

describe('ConditionalFormattingCopyPasteController', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each(['partial', 'whole column', 'whole row'] as const)('combines the cell cut and rule hook for a %s cross-sheet overwrite', (mode) => {
        const app = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: {} } });
        try {
            app.registerPlugin(UniverSheetsFormulaPlugin);
            app.registerPlugin(UniverSheetsConditionalFormattingPlugin);
            const sheet = (id: string) => ({ id, name: id, rowCount: 20, columnCount: 20 });
            app.createUnit(UniverInstanceType.UNIVER_SHEET, { id: 'book', sheetOrder: ['src', 'dst'], sheets: { src: sheet('src'), dst: sheet('dst') } });
            const inj = app.__getInjector();
            inj.get(IUniverInstanceService).focusUnit('book');
            inj.add([ISheetClipboardService, { useClass: TestSheetClipboardService as never }]);
            inj.add([ConditionalFormattingCopyPasteController]);
            inj.get(ConditionalFormattingCopyPasteController);
            const commands = inj.get(ICommandService);
            const model = inj.get(ConditionalFormattingRuleModel);
            const vertical = mode !== 'whole row';
            const axisType = vertical ? RANGE_TYPE.COLUMN : RANGE_TYPE.ROW;
            const rect = (axis: number, first: number, last: number) => vertical
                ? { startRow: first, endRow: last, startColumn: axis, endColumn: axis }
                : { startRow: axis, endRow: axis, startColumn: first, endColumn: last };
            const whole = mode !== 'partial';
            const source = whole ? [{ ...rect(0, 0, 19), rangeType: axisType }] : [rect(0, 0, 2), rect(0, 5, 7)];
            const fromRange = whole ? source[0] : rect(0, 1, 6);
            const toRange = whole ? { ...rect(2, 0, 19), rangeType: axisType } : rect(2, 9, 14);
            const indices = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, i) => first + i);
            const discrete = (r: typeof fromRange) => ({ cols: indices(r.startColumn, r.endColumn), rows: indices(r.startRow, r.endRow) });
            const owner = { unitId: 'book', subUnitId: 'src' };
            const target = { unitId: 'book', subUnitId: 'dst' };
            const add = (subUnitId: string, cfId: string, ranges: typeof source, value: string) => commands.syncExecuteCommand(AddConditionalRuleMutation.id, {
                unitId: 'book',
                subUnitId,
                rule: { cfId, ranges, stopIfTrue: true, rule: { type: CFRuleType.highlightCell, subType: CFSubRuleType.formula, style: {}, value } },
            });
            add('src', 'source', source, '=B1>0');
            const targetRule = [rect(2, 8, 15)];
            add('dst', 'overwritten', targetRule, '=Z9>42');
            const hook: ISheetClipboardHook = (inj.get(ISheetClipboardService) as unknown as TestSheetClipboardService).getClipboardHooks()[0];
            hook.onBeforeCopy!('book', 'src', fromRange, COPY_TYPE.CUT, discrete(fromRange));
            const cell = inj.invoke((a) => getMoveRangeCommandMutations(a, {
                fromUnitId: 'book',
                fromSubUnitId: 'src',
                fromRange,
                toUnitId: 'book',
                toSubUnitId: 'dst',
                toRange,
            }, { includeAutoHeight: false }))!;
            const resource = hook.onPasteCells!({ ...owner, range: discrete(fromRange) }, { ...target, range: discrete(toRange) }, new ObjectMatrix(), { copyType: COPY_TYPE.CUT, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE, movesCells: true });
            for (const key of ['redos', 'undos', 'redos'] as const) {
                for (const group of [cell, resource]) {
                    for (const mutation of group[key]) {
                        expect(commands.syncExecuteCommand(mutation.id, mutation.params)).toBe(true);
                    }
                }
                const original = model.getRule('book', 'src', 'source');
                const existing = model.getRule('book', 'dst', 'overwritten');
                const pasted = model.getSubunitRules('book', 'dst')!.filter((item) => item.cfId !== 'overwritten');
                if (key === 'undos') {
                    expect(original?.ranges).toEqual(source);
                    expect(existing).toMatchObject({ ranges: targetRule, rule: { value: '=Z9>42' } });
                    expect(pasted).toEqual([]);
                } else if (whole) {
                    expect(original).toBeFalsy();
                    expect(existing).toBeFalsy();
                    expect(pasted).toMatchObject([{ ranges: [toRange], rule: { value: vertical ? '=D1>0' : '=B3>0' } }]);
                } else {
                    expect(original?.ranges).toEqual([rect(0, 0, 0), rect(0, 7, 7)]);
                    expect(existing).toMatchObject({ ranges: [rect(2, 8, 8), rect(2, 15, 15)], rule: { value: '=Z9>42' } });
                    expect(pasted).toMatchObject([{ ranges: [rect(2, 9, 10), rect(2, 13, 14)], rule: { value: '=D10>0' } }]);
                }
            }
        } finally {
            app.dispose();
        }
    });

    it.each([
        ['sheet1', 0, 0, 9, 2, '=AND(D10>0,$B10>0,D$1>0,$B$1>0)'],
        ['sheet2', 0, 0, 9, 2, '=AND(D10>0,$B10>0,D$1>0,$B$1>0)'],
        ['sheet1', 9, 2, 0, 0, '=AND(B1>0,$D1>0,B$10>0,$D$10>0)'],
    ] as const)('copies a mixed formula independently to %s from (%i,%i) to (%i,%i)', (sheet, row, col, destRow, destCol, expected) => {
        const bed = createCfUiTestBed();
        try {
            bed.get(IUniverInstanceService).getUnit<Workbook>(bed.unitId)!.addWorksheet('sheet2', 1, { id: 'sheet2', name: 'Sheet2' });
            bed.injector.add([LexerTreeBuilder]);
            bed.injector.add([ConditionalFormattingCopyPasteController]);
            bed.injector.get(ConditionalFormattingCopyPasteController);
            const source = { startRow: row, endRow: row + 2, startColumn: col, endColumn: col };
            const target = { startRow: destRow, endRow: destRow + 2, startColumn: destCol, endColumn: destCol };
            const sourceFormula = row === 0 ? '=AND(B1>0,$B1>0,B$1>0,$B$1>0)' : '=AND(D10>0,$D10>0,D$10>0,$D$10>0)';
            const config = { type: CFRuleType.highlightCell, subType: CFSubRuleType.formula, style: {}, value: sourceFormula };
            bed.commandService.syncExecuteCommand(AddConditionalRuleMutation.id, {
                unitId: bed.unitId,
                subUnitId: bed.subUnitId,
                rule: { cfId: 'source', ranges: [source], stopIfTrue: true, rule: config },
            });
            bed.commandService.syncExecuteCommand(AddConditionalRuleMutation.id, {
                unitId: bed.unitId,
                subUnitId: bed.subUnitId,
                rule: {
                    cfId: 'higher',
                    ranges: [source],
                    stopIfTrue: true,
                    rule: { type: CFRuleType.highlightCell, subType: CFSubRuleType.text, operator: CFTextOperator.notContainsText, value: 'skip', style: {} },
                },
            });
            const hook = bed.getClipboardHook()!;
            hook.onBeforeCopy(bed.unitId, bed.subUnitId, source);
            const changes = hook.onPasteCells(
                { unitId: bed.unitId, subUnitId: bed.subUnitId, range: { rows: [row, row + 1, row + 2], cols: [col] } },
                { unitId: bed.unitId, subUnitId: sheet, range: { rows: [destRow, destRow + 1, destRow + 2], cols: [destCol] } },
                null,
                { copyType: COPY_TYPE.COPY, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE }
            );
            for (const side of ['redos', 'undos', 'redos'] as const) {
                for (const m of changes[side]) {
                    bed.commandService.syncExecuteCommand(m.id, m.params as object);
                }
                expect(bed.ruleModel.getRule(bed.unitId, bed.subUnitId, 'source')).toMatchObject({ ranges: [source], rule: { value: sourceFormula } });
                const clones = bed.ruleModel.getSubunitRules(bed.unitId, sheet)?.filter((rule) => rule.cfId !== 'source' && rule.cfId !== 'higher') ?? [];
                expect(clones).toMatchObject(side === 'undos'
                    ? []
                    : [
                        { ranges: [target], stopIfTrue: true, rule: { value: 'skip' } },
                        { ranges: [target], stopIfTrue: true, rule: { value: expected } },
                    ]);
            }
        } finally {
            bed.univer.dispose();
        }
    });

    it('isolates each out-of-bounds reference when pasting across the top edge', () => {
        const bed = createCfUiTestBed();
        try {
            bed.injector.add([LexerTreeBuilder]);
            bed.injector.add([ConditionalFormattingCopyPasteController]);
            bed.injector.get(ConditionalFormattingCopyPasteController);
            const owner = { unitId: bed.unitId, subUnitId: bed.subUnitId };
            const source = { startRow: 2, endRow: 4, startColumn: 2, endColumn: 2 };
            const formula = '=A1+$B2>0';
            bed.commandService.syncExecuteCommand(AddConditionalRuleMutation.id, {
                ...owner,
                rule: {
                    cfId: 'source',
                    ranges: [source],
                    stopIfTrue: true,
                    rule: { type: CFRuleType.highlightCell, subType: CFSubRuleType.formula, style: {}, value: formula },
                },
            });
            const hook = bed.getClipboardHook()!;
            hook.onBeforeCopy(bed.unitId, bed.subUnitId, source);
            const changes = hook.onPasteCells(
                { ...owner, range: { rows: [2, 3, 4], cols: [2] } },
                { ...owner, range: { rows: [0, 1, 2], cols: [5] } },
                null,
                { copyType: COPY_TYPE.COPY, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE }
            );
            for (const side of ['redos', 'undos', 'redos'] as const) {
                for (const mutation of changes[side]) {
                    bed.commandService.syncExecuteCommand(mutation.id, mutation.params as object);
                }
                const rules = bed.ruleModel.getSubunitRules(bed.unitId, bed.subUnitId)!;
                expect(rules.find((rule) => rule.cfId === 'source')).toMatchObject({ ranges: [source], rule: { value: formula } });
                const pasted = rules.filter((rule) => rule.cfId !== 'source').sort((a, b) => a.ranges[0].startRow - b.ranges[0].startRow);
                const values = side === 'undos' ? [] : ['=#REF!+#REF!>0', '=#REF!+$B1>0', '=D1+$B2>0'];
                expect(pasted).toMatchObject(values.map((value, row) => ({
                    ranges: [{ startRow: row, endRow: row, startColumn: 5, endColumn: 5 }],
                    rule: { value },
                })));
            }
        } finally {
            bed.univer.dispose();
        }
    });

    it('rebases the surviving and pasted formula when cutting part of a rule to another sheet', () => {
        const bed = createCfUiTestBed();
        try {
            const workbook = bed.get(IUniverInstanceService).getUnit<Workbook>(bed.unitId)!;
            workbook.addWorksheet('sheet2', 1, { id: 'sheet2', name: 'Sheet2' });
            bed.injector.add([LexerTreeBuilder]);
            bed.injector.add([ConditionalFormattingCopyPasteController]);
            bed.injector.get(ConditionalFormattingCopyPasteController);
            const source = { startRow: 1, endRow: 3, startColumn: 2, endColumn: 2 };
            const target = { startRow: 9, endRow: 10, startColumn: 13, endColumn: 13 };
            const rule = {
                cfId: 'formula',
                ranges: [source],
                stopIfTrue: true,
                rule: { type: CFRuleType.highlightCell, subType: CFSubRuleType.formula, value: '=SUM(H2:H4)>0', style: {} },
            };
            bed.commandService.syncExecuteCommand(AddConditionalRuleMutation.id, { unitId: bed.unitId, subUnitId: bed.subUnitId, rule });
            const hook = bed.getClipboardHook()!;
            hook.onBeforeCopy(bed.unitId, bed.subUnitId, { ...source, endRow: 2 });
            const paste = hook.onPasteCells(
                { unitId: bed.unitId, subUnitId: bed.subUnitId, range: { rows: [1, 2], cols: [2] } },
                { unitId: bed.unitId, subUnitId: 'sheet2', range: { rows: [9, 10], cols: [13] } },
                null,
                { copyType: COPY_TYPE.CUT, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE }
            );
            for (const mutation of paste.redos) {
                bed.commandService.syncExecuteCommand(mutation.id, mutation.params as object);
            }
            expect(bed.ruleModel.getRule(bed.unitId, bed.subUnitId, 'formula')).toMatchObject({
                ranges: [{ ...source, startRow: 3 }],
                rule: { value: '=SUM(H4:H6)>0' },
            });
            expect(bed.ruleModel.getSubunitRules(bed.unitId, 'sheet2')).toMatchObject([{
                ranges: [target],
                rule: { value: '=SUM(S10:S12)>0' },
            }]);
            for (const mutation of paste.undos) {
                bed.commandService.syncExecuteCommand(mutation.id, mutation.params as object);
            }
            expect(bed.ruleModel.getRule(bed.unitId, bed.subUnitId, 'formula')).toEqual(rule);
            expect(bed.ruleModel.getSubunitRules(bed.unitId, 'sheet2')).toEqual([]);
        } finally {
            bed.univer.dispose();
        }
    });

    it('creates copy-paste mutations from the real rule model and view model', async () => {
        vi.spyOn(Range, 'foreach').mockImplementation(() => {
            throw new Error('must not enumerate cells');
        });
        const testBed = createCfUiTestBed();
        testBed.injector.add([ConditionalFormattingCopyPasteController]);
        testBed.injector.get(ConditionalFormattingCopyPasteController);

        const sourceRule: IConditionFormattingRule = {
            cfId: 'cf-source',
            ranges: [{
                startRow: 0,
                endRow: 0,
                startColumn: 0,
                endColumn: 0,
            }],
            stopIfTrue: false,
            rule: {
                type: CFRuleType.highlightCell,
                subType: CFSubRuleType.text,
                operator: CFTextOperator.notContainsText,
                value: 'A1',
                style: { bg: { rgb: '#0f0' } },
            },
        };
        const targetRule: IConditionFormattingRule = {
            cfId: 'cf-target',
            ranges: [{
                startRow: 1,
                endRow: 1,
                startColumn: 1,
                endColumn: 1,
            }],
            stopIfTrue: false,
            rule: {
                type: CFRuleType.highlightCell,
                subType: CFSubRuleType.text,
                operator: CFTextOperator.notContainsText,
                value: 'B2',
                style: { bg: { rgb: '#f00' } },
            },
        };

        await testBed.commandService.executeCommand(AddConditionalRuleMutation.id, {
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            rule: sourceRule,
        });
        await testBed.commandService.executeCommand(AddConditionalRuleMutation.id, {
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            rule: targetRule,
        });

        const hook = testBed.getClipboardHook()!;
        expect(hook).toBeDefined();

        hook.onBeforeCopy(testBed.unitId, testBed.subUnitId, {
            startRow: 0,
            endRow: 0,
            startColumn: 0,
            endColumn: 0,
        });

        const result = hook.onPasteCells(
            {
                unitId: testBed.unitId,
                subUnitId: testBed.subUnitId,
                range: { rows: [0], cols: [0] },
            },
            {
                unitId: testBed.unitId,
                subUnitId: testBed.subUnitId,
                range: { rows: [1], cols: [1] },
            },
            null,
            {
                copyType: COPY_TYPE.COPY,
                pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE,
            }
        ) as {
            redos: Array<{ id: string; params: unknown }>;
            undos: Array<{ id: string; params: unknown }>;
        };

        const redoIds = result.redos.map((item: { id: string }) => item.id);
        expect(redoIds).toContain(DeleteConditionalRuleMutation.id);
        expect(redoIds.some((id: string) => id === AddConditionalRuleMutation.id || id === SetConditionalRuleMutation.id)).toBe(true);
        expect(result.undos.length).toBeGreaterThan(0);

        const copiedRuleRedo = result.redos.find((item) => {
            const params = item.params as {
                rule?: {
                    cfId?: string;
                    ranges?: Array<{ startRow: number; endRow: number; startColumn: number; endColumn: number }>;
                };
            };

            return (item.id === AddConditionalRuleMutation.id || item.id === SetConditionalRuleMutation.id) &&
                params.rule?.cfId === 'cf-source';
        });
        const copiedRuleParams = copiedRuleRedo?.params as {
            rule?: {
                ranges?: Array<{ startRow: number; endRow: number; startColumn: number; endColumn: number }>;
            };
        } | undefined;
        expect(copiedRuleParams?.rule?.ranges?.some((range: { startRow: number; endRow: number; startColumn: number; endColumn: number }) =>
            range.startRow <= 1 &&
            range.endRow >= 1 &&
            range.startColumn <= 1 &&
            range.endColumn >= 1
        )).toBe(true);

        testBed.univer.dispose();
    });

    it('keeps identical overlapping source rules distinct when copying', async () => {
        const testBed = createCfUiTestBed();
        testBed.injector.add([ConditionalFormattingCopyPasteController]);
        testBed.injector.get(ConditionalFormattingCopyPasteController);
        const config: IConditionFormattingRule['rule'] = {
            type: CFRuleType.highlightCell,
            subType: CFSubRuleType.text,
            operator: CFTextOperator.notContainsText,
            value: 'A1',
            style: { bg: { rgb: '#0f0' } },
        };

        for (const cfId of ['cf-source-1', 'cf-source-2']) {
            await testBed.commandService.executeCommand(AddConditionalRuleMutation.id, {
                unitId: testBed.unitId,
                subUnitId: testBed.subUnitId,
                rule: {
                    cfId,
                    ranges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
                    stopIfTrue: false,
                    rule: config,
                },
            });
        }

        const hook = testBed.getClipboardHook()!;
        hook.onBeforeCopy(testBed.unitId, testBed.subUnitId, {
            startRow: 0,
            endRow: 0,
            startColumn: 0,
            endColumn: 0,
        });
        const result = hook.onPasteCells(
            { unitId: testBed.unitId, subUnitId: testBed.subUnitId, range: { rows: [0], cols: [0] } },
            { unitId: testBed.unitId, subUnitId: testBed.subUnitId, range: { rows: [1], cols: [1] } },
            null,
            { copyType: COPY_TYPE.COPY, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE }
        );

        const copiedRuleIds = result.redos.flatMap((mutation) => {
            if (mutation.id !== AddConditionalRuleMutation.id && mutation.id !== SetConditionalRuleMutation.id) {
                return [];
            }
            const rule = (mutation.params as { rule: IConditionFormattingRule }).rule;
            return rule.ranges.some((range) => range.startRow <= 1 && range.endRow >= 1 && range.startColumn <= 1 && range.endColumn >= 1)
                ? [rule.cfId]
                : [];
        });
        expect(new Set(copiedRuleIds)).toEqual(new Set(['cf-source-1', 'cf-source-2']));
        testBed.univer.dispose();
    });

    it('does not reuse a target rule with different stop-if-true semantics', async () => {
        const testBed = createCfUiTestBed();
        const workbook = testBed.get(IUniverInstanceService).getUnit<Workbook>(testBed.unitId, UniverInstanceType.UNIVER_SHEET)!;
        workbook.addWorksheet('sheet2', 1, { id: 'sheet2', name: 'sheet2' });
        testBed.injector.add([ConditionalFormattingCopyPasteController]);
        testBed.injector.get(ConditionalFormattingCopyPasteController);
        const config: IConditionFormattingRule['rule'] = {
            type: CFRuleType.highlightCell,
            subType: CFSubRuleType.text,
            operator: CFTextOperator.notContainsText,
            value: 'A1',
            style: { bg: { rgb: '#0f0' } },
        };
        await testBed.commandService.executeCommand(AddConditionalRuleMutation.id, {
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            rule: {
                cfId: 'cf-source',
                ranges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
                stopIfTrue: true,
                rule: config,
            },
        });
        await testBed.commandService.executeCommand(AddConditionalRuleMutation.id, {
            unitId: testBed.unitId,
            subUnitId: 'sheet2',
            rule: {
                cfId: 'cf-target',
                ranges: [{ startRow: 2, endRow: 2, startColumn: 2, endColumn: 2 }],
                stopIfTrue: false,
                rule: config,
            },
        });

        const hook = testBed.getClipboardHook()!;
        hook.onBeforeCopy(testBed.unitId, testBed.subUnitId, {
            startRow: 0,
            endRow: 0,
            startColumn: 0,
            endColumn: 0,
        });
        const result = hook.onPasteCells(
            { unitId: testBed.unitId, subUnitId: testBed.subUnitId, range: { rows: [0], cols: [0] } },
            { unitId: testBed.unitId, subUnitId: 'sheet2', range: { rows: [1], cols: [1] } },
            null,
            { copyType: COPY_TYPE.COPY, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE }
        );

        const addedRule = result.redos.find((mutation) => mutation.id === AddConditionalRuleMutation.id)?.params as { rule: IConditionFormattingRule } | undefined;
        expect(addedRule?.rule.stopIfTrue).toBe(true);
        testBed.univer.dispose();
    });

    it.each([
        { name: 'matching semantics', targetValue: 'source' },
        { name: 'different semantics', targetValue: 'target' },
    ])('isolates source and target rules with colliding IDs during cross-sheet cut: $name', async ({ targetValue }) => {
        const testBed = createCfUiTestBed();
        const workbook = testBed.get(IUniverInstanceService).getUnit<Workbook>(testBed.unitId, UniverInstanceType.UNIVER_SHEET)!;
        workbook.addWorksheet('sheet2', 1, { id: 'sheet2', name: 'sheet2' });
        testBed.injector.add([ConditionalFormattingCopyPasteController]);
        testBed.injector.get(ConditionalFormattingCopyPasteController);
        const createRule = (value: string, ranges: IConditionFormattingRule['ranges']): IConditionFormattingRule => ({
            cfId: 'cf-collision',
            ranges,
            stopIfTrue: false,
            rule: {
                type: CFRuleType.highlightCell,
                subType: CFSubRuleType.text,
                operator: CFTextOperator.notContainsText,
                value,
                style: { bg: { rgb: value === 'source' ? '#0f0' : '#f00' } },
            },
        });
        const sourceRule = createRule('source', [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }]);
        const targetRule = createRule(targetValue, [
            { startRow: 1, endRow: 1, startColumn: 1, endColumn: 1 },
            { startRow: 2, endRow: 2, startColumn: 2, endColumn: 2 },
        ]);
        await testBed.commandService.executeCommand(AddConditionalRuleMutation.id, {
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            rule: sourceRule,
        });
        await testBed.commandService.executeCommand(AddConditionalRuleMutation.id, {
            unitId: testBed.unitId,
            subUnitId: 'sheet2',
            rule: targetRule,
        });

        const hook = testBed.getClipboardHook()!;
        hook.onBeforeCopy(testBed.unitId, testBed.subUnitId, {
            startRow: 0,
            endRow: 0,
            startColumn: 0,
            endColumn: 0,
        });
        const result = hook.onPasteCells(
            { unitId: testBed.unitId, subUnitId: testBed.subUnitId, range: { rows: [0], cols: [0] } },
            { unitId: testBed.unitId, subUnitId: 'sheet2', range: { rows: [1], cols: [1] } },
            null,
            { copyType: COPY_TYPE.CUT, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE }
        ) as { redos: Array<{ id: string; params: object }>; undos: Array<{ id: string; params: object }> };

        for (const mutation of result.redos) {
            await testBed.commandService.executeCommand(mutation.id, mutation.params);
        }
        expect(testBed.ruleModel.getRule(testBed.unitId, testBed.subUnitId, 'cf-collision')).toBeFalsy();
        expect(testBed.ruleModel.getRule(testBed.unitId, 'sheet2', 'cf-collision')?.ranges).toEqual([
            { startRow: 2, endRow: 2, startColumn: 2, endColumn: 2 },
        ]);
        const copiedRules = testBed.ruleModel.getSubunitRules(testBed.unitId, 'sheet2')?.filter((rule) => (
            rule.cfId !== 'cf-collision' && rule.rule.type === CFRuleType.highlightCell && 'value' in rule.rule && rule.rule.value === 'source'
        ));
        expect(copiedRules).toHaveLength(1);
        expect(copiedRules?.[0].ranges).toEqual([{ startRow: 1, endRow: 1, startColumn: 1, endColumn: 1 }]);

        for (const mutation of result.undos) {
            await testBed.commandService.executeCommand(mutation.id, mutation.params);
        }
        expect(testBed.ruleModel.getRule(testBed.unitId, testBed.subUnitId, 'cf-collision')).toEqual(sourceRule);
        expect(testBed.ruleModel.getSubunitRules(testBed.unitId, 'sheet2')).toEqual([targetRule]);
        testBed.univer.dispose();
    });

    it('preserves source rule priority when copying across worksheets', async () => {
        const testBed = createCfUiTestBed();
        const workbook = testBed.get(IUniverInstanceService).getUnit<Workbook>(testBed.unitId, UniverInstanceType.UNIVER_SHEET)!;
        workbook.addWorksheet('sheet2', 1, { id: 'sheet2', name: 'sheet2' });
        testBed.injector.add([ConditionalFormattingCopyPasteController]);
        testBed.injector.get(ConditionalFormattingCopyPasteController);
        for (const value of ['low', 'high']) {
            await testBed.commandService.executeCommand(AddConditionalRuleMutation.id, {
                unitId: testBed.unitId,
                subUnitId: testBed.subUnitId,
                rule: {
                    cfId: `cf-${value}`,
                    ranges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
                    stopIfTrue: false,
                    rule: {
                        type: CFRuleType.highlightCell,
                        subType: CFSubRuleType.text,
                        operator: CFTextOperator.notContainsText,
                        value,
                        style: { bg: { rgb: value === 'high' ? '#0f0' : '#f00' } },
                    },
                },
            });
        }

        const hook = testBed.getClipboardHook()!;
        hook.onBeforeCopy(testBed.unitId, testBed.subUnitId, {
            startRow: 0,
            endRow: 0,
            startColumn: 0,
            endColumn: 0,
        });
        const result = hook.onPasteCells(
            { unitId: testBed.unitId, subUnitId: testBed.subUnitId, range: { rows: [0], cols: [0] } },
            { unitId: testBed.unitId, subUnitId: 'sheet2', range: { rows: [1], cols: [1] } },
            null,
            { copyType: COPY_TYPE.COPY, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE }
        ) as { redos: Array<{ id: string; params: object }>; undos: Array<{ id: string; params: object }> };
        for (const mutation of result.redos) {
            await testBed.commandService.executeCommand(mutation.id, mutation.params);
        }

        const copiedValues = testBed.ruleModel.getSubunitRules(testBed.unitId, 'sheet2')?.map((rule) => (
            rule.rule.type === CFRuleType.highlightCell && 'value' in rule.rule ? rule.rule.value : undefined
        ));
        expect(copiedValues).toEqual(['high', 'low']);
        for (const mutation of result.undos) {
            await testBed.commandService.executeCommand(mutation.id, mutation.params);
        }
        expect(testBed.ruleModel.getSubunitRules(testBed.unitId, 'sheet2')).toEqual([]);
        testBed.univer.dispose();
    });
});

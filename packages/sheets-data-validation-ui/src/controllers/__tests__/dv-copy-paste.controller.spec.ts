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

import { DataValidationRenderMode, DataValidationType, ObjectMatrix, RANGE_TYPE } from '@univerjs/core';
import { AddDataValidationMutation } from '@univerjs/data-validation';
import { LexerTreeBuilder } from '@univerjs/engine-formula';
import { getMoveRangeCommandMutations, getMoveRangeUndoRedoMutations } from '@univerjs/sheets';
import { ListValidator } from '@univerjs/sheets-data-validation';
import { COPY_TYPE, PREDEFINED_HOOK_NAME_PASTE } from '@univerjs/sheets-ui';
import { afterEach, describe, expect, it } from 'vitest';
import { createDvUiTestBed } from '../../__tests__/create-dv-ui-test-bed';
import { DataValidationCopyPasteController } from '../dv-copy-paste.controller';

describe('DataValidationCopyPasteController', () => {
    let testBed: ReturnType<typeof createDvUiTestBed>;

    afterEach(() => testBed.univer.dispose());

    it.each([
        [DataValidationType.CUSTOM, 'sheet1'],
        [DataValidationType.CUSTOM, 'sheet2'],
        [DataValidationType.LIST, 'sheet1'],
        [DataValidationType.LIST, 'sheet2'],
    ] as const)('copies a relative %s rule to %s and retains the original rule on undo', (type, targetSheet) => {
        testBed = createDvUiTestBed();
        testBed.injector.add([DataValidationCopyPasteController]);
        testBed.injector.get(DataValidationCopyPasteController);
        const { commandService, dataValidationModel, unitId, subUnitId } = testBed;
        const source = { startRow: 0, endRow: 2, startColumn: 0, endColumn: 0 };
        const formula1 = type === DataValidationType.LIST ? '=B1:B3' : '=AND(B1>0,$B1>0,B$1>0,$B$1>0)';
        const rule = { uid: 'source', ranges: [source], type, formula1 };
        commandService.syncExecuteCommand(AddDataValidationMutation.id, { unitId, subUnitId, rule });
        const hook = testBed.getClipboardHook();
        hook.onBeforeCopy!(unitId, subUnitId, source, COPY_TYPE.COPY);
        const changes = hook.onPasteCells!(
            { unitId, subUnitId, range: { rows: [0, 1, 2], cols: [0] } },
            { unitId, subUnitId: targetSheet, range: { rows: [9, 10, 11], cols: [2] } },
            new ObjectMatrix(),
            { copyType: COPY_TYPE.COPY, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE }
        );
        for (const side of ['redos', 'undos', 'redos'] as const) {
            for (const m of changes[side]) {
                expect(commandService.syncExecuteCommand(m.id, m.params)).toBe(true);
            }
            const pasted = dataValidationModel.getRuleByLocation(unitId, targetSheet, 9, 2);
            if (side === 'undos') {
                expect(pasted).toBeUndefined();
                expect(dataValidationModel.getRules(unitId, subUnitId)).toEqual([rule]);
            } else {
                const anchor = pasted!.ranges[0];
                const effective = type === DataValidationType.LIST
                    ? pasted!.formula1
                    : testBed.injector.get(LexerTreeBuilder)
                        .moveFormulaRefOffset(pasted!.formula1!, 2 - anchor.startColumn, 9 - anchor.startRow);
                expect(effective).toBe(type === DataValidationType.LIST ? '=D10:D12' : '=AND(D10>0,$B10>0,D$1>0,$B$1>0)');
                expect(dataValidationModel.getRuleByLocation(unitId, subUnitId, 0, 0)?.formula1).toBe(formula1);
            }
        }
    });

    it('retains a whole-column validation on a cross-sheet cut and restores the overwritten rule', () => {
        testBed = createDvUiTestBed();
        testBed.injector.add([DataValidationCopyPasteController]);
        testBed.injector.get(DataValidationCopyPasteController);
        const { commandService, unitId, dataValidationModel, workbook } = testBed;
        const subUnitId = 'sheet2';
        const height = workbook.getSheetBySheetId(subUnitId)!.getRowCount();
        workbook.addWorksheet('whole-target', 2, { id: 'whole-target', name: 'Whole target', rowCount: height });
        const source = { startRow: 0, endRow: height - 1, startColumn: 0, endColumn: 0, rangeType: RANGE_TYPE.COLUMN };
        const target = { ...source, startColumn: 2, endColumn: 2 };
        const previous = { uid: 'old', ranges: [{ ...target, rangeType: RANGE_TYPE.NORMAL, startRow: 4, endRow: 5 }], type: DataValidationType.CUSTOM, formula1: '=Z5>42' };
        const rule = { uid: 'full', ranges: [source], type: DataValidationType.CUSTOM, formula1: '=B1>0' };
        commandService.syncExecuteCommand(AddDataValidationMutation.id, { unitId, subUnitId, rule });
        commandService.syncExecuteCommand(AddDataValidationMutation.id, { unitId, subUnitId: 'whole-target', rule: previous });
        const rows = Array.from({ length: height }, (_, index) => index);
        const hook = testBed.getClipboardHook();
        hook.onBeforeCopy!(unitId, subUnitId, source, COPY_TYPE.CUT, { rows, cols: [0] });
        const cell = testBed.injector.invoke((a) => getMoveRangeCommandMutations(a, {
            fromUnitId: unitId,
            fromSubUnitId: subUnitId,
            fromRange: source,
            toUnitId: unitId,
            toSubUnitId: 'whole-target',
            toRange: target,
        }, { includeAutoHeight: false }))!;
        const paste = hook.onPasteCells!(
            { unitId, subUnitId, range: { rows, cols: [0] } },
            { unitId, subUnitId: 'whole-target', range: { rows, cols: [2] } },
            new ObjectMatrix(),
            { copyType: COPY_TYPE.CUT, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE, movesCells: true }
        );
        for (const side of ['redos', 'undos', 'redos'] as const) {
            for (const group of [cell, paste]) {
                for (const m of group[side]) {
                    expect(commandService.syncExecuteCommand(m.id, m.params)).toBe(true);
                }
            }
            if (side === 'undos') {
                expect(dataValidationModel.getRules(unitId, subUnitId)).toEqual([rule]);
                expect(dataValidationModel.getRules(unitId, 'whole-target')).toEqual([previous]);
            } else {
                expect(dataValidationModel.getRules(unitId, subUnitId)).toEqual([]);
                expect(dataValidationModel.getRules(unitId, 'whole-target')).toMatchObject([{ ranges: [target], formula1: '=D1>0' }]);
            }
        }
    });

    it.each([true, false])('rebases both ends of a cross-sheet cut with the cell move hook enabled = %s', (movesCells) => {
        testBed = createDvUiTestBed();
        testBed.injector.add([DataValidationCopyPasteController]);
        testBed.injector.get(DataValidationCopyPasteController);
        const { commandService, dataValidationModel, unitId, subUnitId } = testBed;
        const source = { startRow: 1, endRow: 4, startColumn: 2, endColumn: 2 };
        const fromRange = { ...source, endRow: 2 };
        const toRange = { startRow: 9, endRow: 10, startColumn: 13, endColumn: 13 };
        const rule = {
            uid: 'relative',
            type: DataValidationType.CUSTOM,
            ranges: [source],
            formula1: '=SUM(H2:H4)+Sheet1!C2+$C2+$C$2+$C1>Sheet1!J2',
        };
        const dropdown = {
            uid: 'outside',
            type: DataValidationType.LIST,
            ranges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
            formula1: '=C2:C3',
        };
        commandService.syncExecuteCommand(AddDataValidationMutation.id, { unitId, subUnitId, rule: [rule, dropdown] });
        const hook = testBed.getClipboardHook();
        hook.onBeforeCopy!(unitId, subUnitId, fromRange, COPY_TYPE.CUT);
        const mutations = [];
        if (movesCells) {
            mutations.push(testBed.injector.invoke((accessor) => getMoveRangeCommandMutations(accessor, {
                fromUnitId: unitId,
                fromSubUnitId: subUnitId,
                fromRange,
                toUnitId: unitId,
                toSubUnitId: 'sheet2',
                toRange,
            }, { includeAutoHeight: false })!));
        }
        mutations.push(hook.onPasteCells!(
            { unitId, subUnitId, range: { rows: [1, 2], cols: [2] } },
            { unitId, subUnitId: 'sheet2', range: { rows: [9, 10], cols: [13] } },
            new ObjectMatrix(),
            { copyType: COPY_TYPE.CUT, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE, movesCells }
        ));
        for (const key of ['redos', 'undos', 'redos'] as const) {
            for (const group of mutations) {
                for (const mutation of group[key]) {
                    expect(commandService.syncExecuteCommand(mutation.id, mutation.params)).toBe(true);
                }
            }
            const left = dataValidationModel.getRules(unitId, subUnitId);
            const right = dataValidationModel.getRules(unitId, 'sheet2');
            if (key === 'undos') {
                expect(left).toEqual([rule, dropdown]);
                expect(right).toEqual([]);
            } else {
                expect(left).toHaveLength(3);
                expect(right).toHaveLength(2);
                expect(dataValidationModel.getRuleByLocation(unitId, subUnitId, 1, 2)).toBeUndefined();
                expect(dataValidationModel.getRuleByLocation(unitId, subUnitId, 0, 0)?.formula1).toBe('=Sheet2!N10:N11');
                // The relative row of $C1 points into the cut for C4, but stays on Sheet1 for C5.
                const formulaAt = (sheet: string, row: number, col: number) => dataValidationModel.getRuleByLocation(unitId, sheet, row, col)?.formula1;
                expect(formulaAt(subUnitId, 3, 2)).toBe('=SUM(H4:H6)+Sheet1!C4+$C4+Sheet2!$N$10+Sheet2!$N11>Sheet1!J4');
                expect(formulaAt(subUnitId, 4, 2)).toBe('=SUM(H5:H7)+Sheet1!C5+$C5+Sheet2!$N$10+$C4>Sheet1!J5');
                expect(formulaAt('sheet2', 9, 13)).toBe('=SUM(S10:S12)+N10+$N10+$N$10+Sheet1!$C1>Sheet1!J2');
                expect(formulaAt('sheet2', 10, 13)).toBe('=SUM(S11:S13)+N11+$N11+$N$10+$N10>Sheet1!J3');
            }
        }
    });

    it.each([true, false])('tracks references on the destination and a third sheet with the cell move hook enabled = %s', (movesCells) => {
        testBed = createDvUiTestBed();
        testBed.injector.add([DataValidationCopyPasteController]);
        testBed.injector.get(DataValidationCopyPasteController);
        const { commandService, dataValidationModel, unitId, subUnitId, workbook, injector } = testBed;
        workbook.addWorksheet('third', 2, { id: 'third', name: 'Third' });
        const source = workbook.getSheetBySheetId(subUnitId)!;
        const target = workbook.getSheetBySheetId('sheet2')!;
        source.getCellMatrix().setValue(0, 1, { v: 5 });
        const fromRange = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 };
        const toRange = { startRow: 2, endRow: 2, startColumn: 2, endColumn: 3 };
        const ranges = [{ startRow: 0, endRow: 1, startColumn: 0, endColumn: 0 }];
        const rule = { uid: 'external', ranges, type: DataValidationType.CUSTOM, formula1: '=Sheet1!B1>0' };
        const local = { ...rule, uid: 'local', ranges: [{ ...ranges[0], startColumn: 5, endColumn: 5 }], formula1: '=B1>0' };
        const list = { ...local, uid: 'list', type: DataValidationType.LIST, formula1: '=Sheet1!$A$1:$B$1' };
        commandService.syncExecuteCommand(AddDataValidationMutation.id, { unitId, subUnitId: 'sheet2', rule: [rule, local] });
        commandService.syncExecuteCommand(AddDataValidationMutation.id, { unitId, subUnitId: 'third', rule: [{ ...rule }, list] });

        // The source cells have no validation of their own. A custom paste hook may move just the cell data.
        const hook = testBed.getClipboardHook();
        hook.onBeforeCopy!(unitId, subUnitId, fromRange, COPY_TYPE.CUT);
        const cells = injector.invoke((a) => movesCells
            ? getMoveRangeCommandMutations(a, { fromUnitId: unitId, fromSubUnitId: subUnitId, fromRange, toUnitId: unitId, toSubUnitId: 'sheet2', toRange }, { includeAutoHeight: false })
            : getMoveRangeUndoRedoMutations(a, { unitId, subUnitId, range: fromRange }, { unitId, subUnitId: 'sheet2', range: toRange }))!;
        const paste = hook.onPasteCells!(
            { unitId, subUnitId, range: { rows: [0], cols: [0, 1] } },
            { unitId, subUnitId: 'sheet2', range: { rows: [2], cols: [2, 3] } },
            new ObjectMatrix(),
            { copyType: COPY_TYPE.CUT, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE, movesCells }
        );
        for (const side of ['redos', 'undos', 'redos'] as const) {
            for (const group of [cells, paste]) {
                for (const m of group[side]) {
                    expect(commandService.syncExecuteCommand(m.id, m.params)).toBe(true);
                }
            }
            if (side === 'undos') {
                expect(source.getCellRaw(0, 1)?.v).toBe(5);
                expect(dataValidationModel.getRules(unitId, 'sheet2')).toEqual([rule, local]);
                expect(dataValidationModel.getRules(unitId, 'third')).toEqual([rule, list]);
            } else {
                expect(target.getCellRaw(2, 3)?.v).toBe(5);
                const at = (id: string, row: number, col: number) => dataValidationModel.getRuleByLocation(unitId, id, row, col);
                expect(at('sheet2', 0, 0)?.formula1).toBe('=D3>0');
                expect(at('third', 0, 0)?.formula1).toBe('=Sheet2!D3>0');
                expect(at('sheet2', 1, 0)?.formula1).toBe('=Sheet1!B2>0');
                expect(at('third', 1, 0)?.formula1).toBe('=Sheet1!B2>0');
                expect(at('sheet2', 0, 5)).toEqual(local);
                expect(at('third', 0, 5)?.formula1).toBe('=Sheet2!$C$3:$D$3');
            }
        }
    });

    it('moves a reference only where both endpoints are cut and leaves partial whole columns intact', () => {
        testBed = createDvUiTestBed();
        testBed.injector.add([DataValidationCopyPasteController]);
        testBed.injector.get(DataValidationCopyPasteController);
        const { unitId, subUnitId, commandService, dataValidationModel } = testBed;
        const from = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 };
        const ranges = [{ startRow: 0, endRow: 2, startColumn: 0, endColumn: 0 }];
        const mixed = { uid: 'mixed', ranges, type: DataValidationType.CUSTOM, formula1: '=SUM(Sheet1!A1:$B$1)>0' };
        const column = { ...mixed, uid: 'column', ranges: [{ ...ranges[0], startColumn: 1, endColumn: 1 }], formula1: '=SUM(Sheet1!$B:$B)>0' };
        commandService.syncExecuteCommand(AddDataValidationMutation.id, { unitId, subUnitId: 'sheet2', rule: [mixed, column] });
        const hook = testBed.getClipboardHook();
        hook.onBeforeCopy!(unitId, subUnitId, from, COPY_TYPE.CUT);
        const paste = hook.onPasteCells!(
            { unitId, subUnitId, range: { rows: [0], cols: [0, 1] } },
            { unitId, subUnitId: 'sheet2', range: { rows: [2], cols: [2, 3] } },
            new ObjectMatrix(),
            { copyType: COPY_TYPE.CUT, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE, movesCells: false }
        );
        for (const side of ['redos', 'undos', 'redos'] as const) {
            for (const m of paste[side]) {
                expect(commandService.syncExecuteCommand(m.id, m.params)).toBe(true);
            }
            if (side === 'undos') {
                expect(dataValidationModel.getRules(unitId, 'sheet2')).toEqual([mixed, column]);
            } else {
                const first = dataValidationModel.getRuleByLocation(unitId, 'sheet2', 0, 0)!;
                expect(first.formula1).toBe('=SUM(C3:$D$3)>0');
                const rest = dataValidationModel.getRuleByLocation(unitId, 'sheet2', 2, 0)!;
                expect(testBed.injector.get(LexerTreeBuilder).moveFormulaRefOffset(rest.formula1!, 0, 2 - rest.ranges[0].startRow)).toBe('=SUM(Sheet1!A$1:$B3)>0');
                expect(dataValidationModel.getRuleByLocation(unitId, 'sheet2', 0, 1)).toEqual(column);
            }
        }
    });

    it.each(['sheet1', 'sheet2'])('copies validation without moving references when pasting a cut without borders to %s', (targetSheet) => {
        testBed = createDvUiTestBed();
        testBed.injector.add([DataValidationCopyPasteController]);
        testBed.injector.get(DataValidationCopyPasteController);
        const { unitId, subUnitId, commandService, dataValidationModel } = testBed;
        const from = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 };
        const rule = { uid: 'source', ranges: [{ ...from, endColumn: 0 }], type: DataValidationType.CUSTOM, formula1: '=B1>$F$1' };
        const outside = { ...rule, uid: 'outside', ranges: [{ ...from, startColumn: 6, endColumn: 6 }], formula1: '=B1>0' };
        commandService.syncExecuteCommand(AddDataValidationMutation.id, { unitId, subUnitId, rule: [rule, outside] });
        const hook = testBed.getClipboardHook();
        hook.onBeforeCopy!(unitId, subUnitId, from, COPY_TYPE.CUT);
        const paste = hook.onPasteCells!(
            { unitId, subUnitId, range: { rows: [0], cols: [0, 1] } },
            { unitId, subUnitId: targetSheet, range: { rows: [2], cols: [2, 3] } },
            new ObjectMatrix(),
            { copyType: COPY_TYPE.CUT, pasteType: PREDEFINED_HOOK_NAME_PASTE.SPECIAL_PASTE_BESIDES_BORDER }
        );
        for (const side of ['redos', 'undos', 'redos'] as const) {
            for (const m of paste[side]) {
                expect(commandService.syncExecuteCommand(m.id, m.params)).toBe(true);
            }
            expect(dataValidationModel.getRuleByLocation(unitId, subUnitId, 0, 0)?.formula1).toBe(rule.formula1);
            expect(dataValidationModel.getRuleByLocation(unitId, subUnitId, 0, 6)).toEqual(outside);
            const pasted = dataValidationModel.getRuleByLocation(unitId, targetSheet, 2, 2);
            if (side === 'undos') {
                expect(pasted).toBeUndefined();
            } else {
                expect(pasted).toBeDefined();
                const anchor = pasted!.ranges[0];
                expect(testBed.injector.get(LexerTreeBuilder).moveFormulaRefOffset(pasted!.formula1!, 2 - anchor.startColumn, 2 - anchor.startRow)).toBe('=D3>$F$1');
            }
        }
    });

    it.each([
        { name: 'cross-sheet copy', copyType: COPY_TYPE.COPY, targetSheet: 'sheet2', row: 0, column: 0, firstRow: 0 },
        { name: 'cross-sheet cut with an offset', copyType: COPY_TYPE.CUT, targetSheet: 'sheet2', row: 5, column: 3, firstRow: 1 },
        { name: 'same-sheet copy with an offset', copyType: COPY_TYPE.COPY, targetSheet: 'sheet1', row: 5, column: 3, firstRow: 1 },
    ])('preserves dropdown choices and bounds through $name, undo and redo', async ({ copyType, targetSheet, row, column, firstRow }) => {
        testBed = createDvUiTestBed();
        testBed.injector.add([DataValidationCopyPasteController]);
        testBed.injector.get(DataValidationCopyPasteController);
        const range = { startRow: firstRow, endRow: 2, startColumn: 1, endColumn: 1 };
        const rule = { uid: 'dropdown', type: DataValidationType.LIST, formula1: 'Red,Green,Blue', renderMode: DataValidationRenderMode.ARROW, ranges: [range] };
        await testBed.commandService.executeCommand(AddDataValidationMutation.id, { unitId: 'test', subUnitId: 'sheet1', rule });
        const hook = testBed.getClipboardHook();
        hook.onBeforeCopy?.('test', 'sheet1', { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 }, copyType);
        const result = hook.onPasteCells!(
            { unitId: 'test', subUnitId: 'sheet1', range: { rows: [0, 1, 2], cols: [0, 1] } },
            { unitId: 'test', subUnitId: targetSheet, range: { rows: [row, row + 1, row + 2], cols: [column, column + 1] } },
            new ObjectMatrix(),
            { copyType, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE }
        );
        const validator = testBed.injector.createInstance(ListValidator);
        for (const mutations of [result.redos, result.undos, result.redos]) {
            for (const mutation of mutations) {
                expect(await testBed.commandService.executeCommand(mutation.id, mutation.params)).toBe(true);
            }
            const pasted = testBed.dataValidationModel.getRuleByLocation('test', targetSheet, row + 2, column + 1);
            const source = testBed.dataValidationModel.getRuleByLocation('test', 'sheet1', 2, 1);
            if (mutations === result.undos) {
                expect(pasted).toBeUndefined();
                expect(source).toEqual(rule);
            } else {
                expect(pasted).toMatchObject({ type: DataValidationType.LIST, renderMode: DataValidationRenderMode.ARROW });
                expect(validator.getList(pasted!, 'test', targetSheet)).toEqual(['Red', 'Green', 'Blue']);
                expect(Boolean(source)).toBe(copyType === COPY_TYPE.COPY);
                for (let r = row; r <= row + 3; r++) {
                    for (let c = column; c <= column + 2; c++) {
                        expect(Boolean(testBed.dataValidationModel.getRuleByLocation('test', targetSheet, r, c))).toBe(
                            r >= row + firstRow && r <= row + 2 && c === column + 1
                        );
                    }
                }
            }
        }
    });

    it('tiles dropdowns over a noncontiguous destination without extending into adjacent cells', async () => {
        testBed = createDvUiTestBed();
        testBed.injector.add([DataValidationCopyPasteController]);
        testBed.injector.get(DataValidationCopyPasteController);
        await testBed.commandService.executeCommand(AddDataValidationMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            rule: {
                uid: 'dropdown',
                type: DataValidationType.LIST,
                formula1: 'Red,Green,Blue',
                ranges: [{ startRow: 1, endRow: 2, startColumn: 1, endColumn: 1 }],
            },
        });
        const hook = testBed.getClipboardHook();
        hook.onBeforeCopy?.('test', 'sheet1', { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 }, COPY_TYPE.COPY);
        const result = hook.onPasteCells!(
            { unitId: 'test', subUnitId: 'sheet1', range: { rows: [0, 1, 2], cols: [0, 1] } },
            { unitId: 'test', subUnitId: 'sheet2', range: { rows: [10, 12, 13, 15, 16, 18], cols: [4, 6, 7, 9] } },
            new ObjectMatrix(),
            { copyType: COPY_TYPE.COPY, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE }
        );
        for (const mutation of result.redos) {
            expect(await testBed.commandService.executeCommand(mutation.id, mutation.params)).toBe(true);
        }
        for (let row = 9; row <= 19; row++) {
            for (let column = 3; column <= 10; column++) {
                expect(Boolean(testBed.dataValidationModel.getRuleByLocation('test', 'sheet2', row, column))).toBe(
                    [12, 13, 16, 18].includes(row) && [6, 9].includes(column)
                );
            }
        }
    });
});

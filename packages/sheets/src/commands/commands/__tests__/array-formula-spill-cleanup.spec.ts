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

import type { IWorkbookData, Univer } from '@univerjs/core';
import {
    CellValueType,
    ICommandService,
    IPermissionService,
    LocaleType,
    RedoCommand,
    UndoCommand,
} from '@univerjs/core';
import { UnitObject } from '@univerjs/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { EditStateEnum, RangeProtectionRuleModel, ViewStateEnum } from '../../../models/range-protection-rule.model';
import { RangeProtectionPermissionEditPoint } from '../../../services/permission/permission-point/range/edit';
import { SetRangeValuesMutation } from '../../mutations/set-range-values.mutation';
import { SetRangeValuesCommand } from '../set-range-values.command';
import { createCommandTestBed } from './create-command-test-bed';

function createImportedArrayWorkbook(): IWorkbookData {
    return {
        id: 'test',
        appVersion: '3.0.0-alpha',
        sheets: {
            sheet1: {
                id: 'sheet1',
                name: 'Sheet1',
                rowCount: 20,
                columnCount: 10,
                cellData: {
                    0: {
                        0: {
                            f: '=SEQUENCE(3)',
                            v: 1,
                            t: CellValueType.NUMBER,
                            ref: 'A1:A3',
                            ft: 2,
                            fd: 1,
                        },
                        1: {
                            f: '=A1+1',
                            si: 'shared-1',
                            ref: 'B1:B2',
                            v: 2,
                            t: CellValueType.NUMBER,
                        },
                    },
                    1: {
                        0: {
                            v: 2,
                            t: CellValueType.NUMBER,
                            ref: 'A1:A3',
                            s: 'style-1',
                        },
                        1: {
                            si: 'shared-1',
                            v: 3,
                            t: CellValueType.NUMBER,
                        },
                    },
                    2: {
                        0: {
                            v: 3,
                            t: CellValueType.NUMBER,
                            ref: 'A1:A3',
                        },
                    },
                },
            },
        },
        locale: LocaleType.EN_US,
        name: '',
        sheetOrder: ['sheet1'],
        styles: {
            'style-1': { bg: { rgb: '#ff0000' } },
        },
    };
}

describe('Array formula anchor ref & imported spill cache cleanup', () => {
    let univer: Univer;

    afterEach(() => {
        univer?.dispose();
    });

    it('clears anchor ref and cached followers when anchor formula is cleared, preserving follower style and supporting undo/redo', async () => {
        const testBed = createCommandTestBed(createImportedArrayWorkbook());
        univer = testBed.univer;
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getSheetBySheetId('sheet1')!;

        commandService.registerCommand(SetRangeValuesCommand);
        commandService.registerCommand(SetRangeValuesMutation);

        await commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            value: { f: null, v: null, p: null, si: null },
        });

        expect(worksheet.getCellRaw(0, 0)).toBeUndefined();
        // Row 1 had style-1: value & ref cleared, style preserved.
        expect(worksheet.getCellRaw(1, 0)).toEqual({ s: 'style-1' });
        // Row 2 had no style: completely cleared.
        expect(worksheet.getCellRaw(2, 0)).toBeUndefined();

        // Undo restores anchor (with ref/ft/fd) and cached followers symmetrically.
        await commandService.executeCommand(UndoCommand.id);
        expect(worksheet.getCellRaw(0, 0)?.ref).toBe('A1:A3');
        expect(worksheet.getCellRaw(1, 0)).toEqual({ v: 2, t: CellValueType.NUMBER, ref: 'A1:A3', s: 'style-1' });
        expect(worksheet.getCellRaw(2, 0)).toEqual({ v: 3, t: CellValueType.NUMBER, ref: 'A1:A3' });

        // Redo clears again.
        await commandService.executeCommand(RedoCommand.id);
        expect(worksheet.getCellRaw(0, 0)).toBeUndefined();
        expect(worksheet.getCellRaw(1, 0)).toEqual({ s: 'style-1' });
        expect(worksheet.getCellRaw(2, 0)).toBeUndefined();
    });

    it('clears anchor ref and cached followers when anchor formula is replaced with a scalar formula', async () => {
        const testBed = createCommandTestBed(createImportedArrayWorkbook());
        univer = testBed.univer;
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getSheetBySheetId('sheet1')!;

        commandService.registerCommand(SetRangeValuesCommand);
        commandService.registerCommand(SetRangeValuesMutation);

        await commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            value: { f: '=1+1', v: null },
        });

        expect(worksheet.getCellRaw(0, 0)).toEqual({ f: '=1+1' });
        expect(worksheet.getCellRaw(1, 0)).toEqual({ s: 'style-1' });
        expect(worksheet.getCellRaw(2, 0)).toBeUndefined();
    });

    it('preserves user-overwritten follower cells and does not touch shared formula groups', async () => {
        const testBed = createCommandTestBed(createImportedArrayWorkbook());
        univer = testBed.univer;
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getSheetBySheetId('sheet1')!;

        commandService.registerCommand(SetRangeValuesCommand);
        commandService.registerCommand(SetRangeValuesMutation);

        // User overwrites A2 before clearing A1 -> releaseSpillCache strips A2.ref.
        await commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            range: { startRow: 1, endRow: 1, startColumn: 0, endColumn: 0 },
            value: { v: 999 },
        });
        expect(worksheet.getCellRaw(1, 0)?.ref).toBeUndefined();

        // Clearing A1 must preserve user's A2=999 while clearing untouched cached A3.
        await commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            value: { f: null, v: null, p: null, si: null },
        });
        expect(worksheet.getCellRaw(1, 0)?.v).toBe(999);
        expect(worksheet.getCellRaw(2, 0)).toBeUndefined();

        // Clearing shared formula master B1 must NOT touch B2 (shared formula follower).
        await commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            range: { startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 },
            value: { f: null, v: null, p: null, si: null },
        });
        expect(worksheet.getCellRaw(1, 1)).toEqual({ si: 'shared-1', v: 3, t: CellValueType.NUMBER });
    });

    it('retains ref on internal SetRangeValuesMutation formula offset updates', async () => {
        const testBed = createCommandTestBed(createImportedArrayWorkbook());
        univer = testBed.univer;
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getSheetBySheetId('sheet1')!;

        commandService.registerCommand(SetRangeValuesMutation);

        // Simulate internal ref-range formula offset mutation (only sends `f`).
        await commandService.executeCommand(SetRangeValuesMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            cellValue: {
                0: {
                    0: { f: '=SEQUENCE(3)+0' },
                },
            },
        });

        expect(worksheet.getCellRaw(0, 0)?.ref).toBe('A1:A3');
        expect(worksheet.getCellRaw(0, 0)?.ft).toBe(2);
        expect(worksheet.getCellRaw(0, 0)?.fd).toBe(1);
    });

    it('skips followers covered by a read-only range protection rule', async () => {
        const testBed = createCommandTestBed(createImportedArrayWorkbook());
        univer = testBed.univer;
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getSheetBySheetId('sheet1')!;

        commandService.registerCommand(SetRangeValuesCommand);
        commandService.registerCommand(SetRangeValuesMutation);

        const ruleModel = testBed.get(RangeProtectionRuleModel);
        const permissionService = testBed.get(IPermissionService);
        const permPoint = new RangeProtectionPermissionEditPoint('test', 'sheet1', 'rule-perm-1');
        permPoint.value = false;
        permissionService.addPermissionPoint(permPoint);
        ruleModel.addRule('test', 'sheet1', {
            id: 'rule-1',
            permissionId: 'rule-perm-1',
            unitId: 'test',
            subUnitId: 'sheet1',
            unitType: UnitObject.SelectRange,
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.OnlyMe,
            ranges: [{ startRow: 2, endRow: 2, startColumn: 0, endColumn: 0 }],
        });

        await commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            value: { f: null, v: null, p: null, si: null },
        });

        // A2 is editable -> cleared; A3 is read-only protected -> skipped.
        expect(worksheet.getCellRaw(1, 0)).toEqual({ s: 'style-1' });
        expect(worksheet.getCellRaw(2, 0)).toEqual({ v: 3, t: CellValueType.NUMBER, ref: 'A1:A3' });
    });

    it('does not clear sibling cached followers when only a single follower cell is edited or cleared', async () => {
        const testBed = createCommandTestBed(createImportedArrayWorkbook());
        univer = testBed.univer;
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getSheetBySheetId('sheet1')!;

        commandService.registerCommand(SetRangeValuesCommand);
        commandService.registerCommand(SetRangeValuesMutation);

        // Editing only A2 with { f: null, v: 999 } must not clear sibling A3.
        await commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            range: { startRow: 1, endRow: 1, startColumn: 0, endColumn: 0 },
            value: { f: null, v: 999 },
        });
        expect(worksheet.getCellRaw(1, 0)?.v).toBe(999);
        expect(worksheet.getCellRaw(1, 0)?.ref).toBeUndefined();
        expect(worksheet.getCellRaw(2, 0)).toEqual({ v: 3, t: CellValueType.NUMBER, ref: 'A1:A3' });

        // Clearing only A2 with null content patch must still preserve sibling A3.
        await commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            range: { startRow: 1, endRow: 1, startColumn: 0, endColumn: 0 },
            value: { f: null, v: null, p: null, si: null },
        });
        expect(worksheet.getCellRaw(2, 0)).toEqual({ v: 3, t: CellValueType.NUMBER, ref: 'A1:A3' });
    });
});

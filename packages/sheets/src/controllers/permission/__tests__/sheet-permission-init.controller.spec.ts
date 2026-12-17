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

import type { IMutationInfo } from '@univerjs/core';
import {
    IAuthzIoService,
    ICommandService,
    IPermissionService,
    IUndoRedoService,
    RedoCommand,
    UndoCommand,
} from '@univerjs/core';
import { UnitAction, UnitObject } from '@univerjs/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCommandTestBed } from '../../../commands/commands/__tests__/create-command-test-bed';
import { AddRangeProtectionCommand } from '../../../commands/commands/add-range-protection.command';
import { AddWorksheetProtectionCommand } from '../../../commands/commands/add-worksheet-protection.command';
import { SetProtectionCommand } from '../../../commands/commands/set-protection.command';
import { SetRangeValuesCommand } from '../../../commands/commands/set-range-values.command';
import { AddRangeProtectionMutation } from '../../../commands/mutations/add-range-protection.mutation';
import { AddWorksheetProtectionMutation } from '../../../commands/mutations/add-worksheet-protection.mutation';
import { DeleteRangeProtectionMutation } from '../../../commands/mutations/delete-range-protection.mutation';
import { DeleteWorksheetProtectionMutation } from '../../../commands/mutations/delete-worksheet-protection.mutation';
import { SetRangeValuesMutation } from '../../../commands/mutations/set-range-values.mutation';
import { SetWorksheetPermissionPointsMutation } from '../../../commands/mutations/set-worksheet-permission-points.mutation';
import { SetSelectionsOperation } from '../../../commands/operations/selection.operation';
import { EditStateEnum, RangeProtectionRuleModel, ViewStateEnum } from '../../../models/range-protection-rule.model';
import { RangeProtectionPermissionEditPoint } from '../../../services/permission/permission-point/range/edit';
import { WorksheetCopyPermission } from '../../../services/permission/permission-point/worksheet/copy';
import { WorksheetEditPermission } from '../../../services/permission/permission-point/worksheet/edit';
import { WorksheetFilterPermission } from '../../../services/permission/permission-point/worksheet/filter';
import {
    WorksheetProtectionPointModel,
} from '../../../services/permission/worksheet-permission/worksheet-permission-point.model';
import {
    WorksheetProtectionRuleModel,
} from '../../../services/permission/worksheet-permission/worksheet-permission-rule.model';
import { SheetPermissionInitController } from '../sheet-permission-init.controller';

const rangeRule = {
    id: 'protected-range',
    unitId: 'test',
    subUnitId: 'sheet1',
    permissionId: 'range-permission',
    unitType: UnitObject.SelectRange,
    ranges: [{ startRow: 2, endRow: 3, startColumn: 0, endColumn: 1 }],
    viewState: ViewStateEnum.OthersCanView,
    editState: EditStateEnum.OnlyMe,
};
const worksheetRule = { ...rangeRule, permissionId: 'sheet-permission', unitType: UnitObject.Worksheet };
const protectionMutations: IMutationInfo[] = [
    { id: AddRangeProtectionMutation.id, params: { unitId: 'test', subUnitId: 'sheet1', rules: [rangeRule] } },
    { id: AddWorksheetProtectionMutation.id, params: { unitId: 'test', subUnitId: 'sheet1', rule: worksheetRule } },
    {
        id: SetWorksheetPermissionPointsMutation.id,
        params: { unitId: 'test', subUnitId: 'sheet1', rule: worksheetRule },
    },
];

describe('protection history boundary', () => {
    const disposables: Array<{ dispose(): void }> = [];

    afterEach(() => {
        disposables.splice(0).forEach((disposable) => disposable.dispose());
    });

    function createTestBed() {
        const bed = createCommandTestBed(undefined, [[SheetPermissionInitController]]);
        disposables.push(bed.univer);
        const commands = bed.get(ICommandService);
        [
            AddRangeProtectionCommand,
            AddWorksheetProtectionCommand,
            SetProtectionCommand,
            AddRangeProtectionMutation,
            AddWorksheetProtectionMutation,
            SetWorksheetPermissionPointsMutation,
            DeleteRangeProtectionMutation,
            DeleteWorksheetProtectionMutation,
            SetRangeValuesMutation,
            SetRangeValuesCommand,
            SetSelectionsOperation,
        ].forEach((command) => commands.registerCommand(command));
        bed.get(SheetPermissionInitController);
        const history = bed.get(IUndoRedoService);
        const edit = (value: string) => commands.syncExecuteCommand(SetRangeValuesCommand.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            value: { v: value },
        });
        edit('first');
        edit('second');
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(history.getUndoRedoStatus('test')).toEqual({ undos: 1, redos: 1 });
        return { ...bed, commands, history, edit };
    }

    describe.each([false, true])('fromCollab: %s', (fromCollab) => {
        it.each(protectionMutations)('clears both histories when $id takes effect', ({ id, params }) => {
            const { commands, history, sheet } = createTestBed();
            history.pushUndoRedo({ unitID: 'other-book', undoMutations: [], redoMutations: [] });
            expect(commands.syncExecuteCommand(id, { ...params }, { fromCollab })).toBe(true);
            expect(history.getUndoRedoStatus('test')).toEqual({ undos: 0, redos: 0 });
            expect(history.getUndoRedoStatus('other-book')).toEqual({ undos: 1, redos: 0 });
            expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(false);
            expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(false);
            expect(sheet.getSheetBySheetId('sheet1')!.getCell(0, 0)?.v).toBe('first');
        });
    });

    it.each([
        { id: AddRangeProtectionCommand.id, params: { rule: rangeRule, permissionId: rangeRule.permissionId } },
        { id: AddWorksheetProtectionCommand.id, params: { unitId: 'test', rule: worksheetRule } },
        { id: SetProtectionCommand.id, params: { rule: { ...rangeRule } } },
        { id: SetProtectionCommand.id, params: { rule: { ...rangeRule }, oldRule: worksheetRule } },
        { id: SetProtectionCommand.id, params: { rule: worksheetRule, oldRule: rangeRule } },
    ])('does not push newly applied protection back into history via $id', async ({ id, params }) => {
        const { commands, history } = createTestBed();
        await expect(commands.executeCommand(id, params)).resolves.toBe(true);
        expect(history.getUndoRedoStatus('test')).toEqual({ undos: 0, redos: 0 });
    });

    it('allows subsequent edits to build a new undo/redo history', () => {
        const { commands, history, edit, sheet } = createTestBed();
        commands.syncExecuteCommand(AddRangeProtectionMutation.id, { ...protectionMutations[0].params });
        expect(edit('after protection')).toBe(true);
        expect(history.getUndoRedoStatus('test')).toEqual({ undos: 1, redos: 0 });
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(sheet.getSheetBySheetId('sheet1')!.getCell(0, 0)?.v).toBe('first');
        expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(sheet.getSheetBySheetId('sheet1')!.getCell(0, 0)?.v).toBe('after protection');
    });

    it('does not clear history for an empty protection batch or rejected command', async () => {
        const { commands, history } = createTestBed();
        commands.syncExecuteCommand(AddRangeProtectionMutation.id, { unitId: 'test', subUnitId: 'sheet1', rules: [] });
        await expect(commands.executeCommand(AddRangeProtectionCommand.id)).resolves.toBe(false);
        expect(history.getUndoRedoStatus('test')).toEqual({ undos: 1, redos: 1 });
    });

    it('preserves undo/redo when restoring an existing protection range', () => {
        const { commands, history, get } = createTestBed();
        commands.syncExecuteCommand(AddRangeProtectionMutation.id, { ...protectionMutations[0].params });
        commands.syncExecuteCommand(DeleteRangeProtectionMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            ruleIds: [rangeRule.id],
        });
        history.pushUndoRedo({
            unitID: 'test',
            undoMutations: [{ ...protectionMutations[0], params: { ...protectionMutations[0].params } }],
            redoMutations: [{
                id: DeleteRangeProtectionMutation.id,
                params: { unitId: 'test', subUnitId: 'sheet1', ruleIds: [rangeRule.id] },
            }],
        });
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(get(RangeProtectionRuleModel).getRule('test', 'sheet1', rangeRule.id)).toEqual(rangeRule);
        expect(history.getUndoRedoStatus('test')).toEqual({ undos: 0, redos: 1 });
        expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(get(RangeProtectionRuleModel).getRule('test', 'sheet1', rangeRule.id)).toBeUndefined();
        expect(history.getUndoRedoStatus('test')).toEqual({ undos: 1, redos: 0 });
    });

    it('does not clear history when worksheet protection is removed', () => {
        const { commands, history, get, edit } = createTestBed();
        commands.syncExecuteCommand(AddWorksheetProtectionMutation.id, { ...protectionMutations[1].params });
        edit('allowed edit');
        commands.syncExecuteCommand(DeleteWorksheetProtectionMutation.id, { unitId: 'test', subUnitId: 'sheet1' });
        expect(get(WorksheetProtectionRuleModel).getRule('test', 'sheet1')).toBeUndefined();
        expect(history.getUndoRedoStatus('test')).toEqual({ undos: 1, redos: 0 });
    });

    describe.each([false, true])('existing protection permission changed: %s', (changed) => {
        it.each([rangeRule, worksheetRule])('handles the refreshed permissions for $permissionId', async (rule) => {
            const { commands, history, get, edit } = createTestBed();
            const isRange = rule.unitType === UnitObject.SelectRange;
            commands.syncExecuteCommand(
                isRange ? AddRangeProtectionMutation.id : AddWorksheetProtectionMutation.id,
                { unitId: 'test', subUnitId: 'sheet1', rule, rules: [rule] }
            );
            const point = isRange
                ? new RangeProtectionPermissionEditPoint('test', 'sheet1', rule.permissionId)
                : new WorksheetEditPermission('test', 'sheet1');
            const permissions = get(IPermissionService);
            permissions.addPermissionPoint(point);
            permissions.updatePermissionPoint(point.id, true);
            edit('before permission refresh');
            edit('pending redo');
            commands.syncExecuteCommand(UndoCommand.id);
            const authz = vi.spyOn(get(IAuthzIoService), 'allowed').mockResolvedValue([
                { action: UnitAction.Edit, allowed: !changed },
            ]);
            try {
                get(SheetPermissionInitController).refreshPermission('test', rule.permissionId);
                await Promise.resolve();
                expect(permissions.getPermissionPoint(point.id)?.value).toBe(!changed);
                expect(history.getUndoRedoStatus('test')).toEqual({
                    undos: changed ? 0 : 1,
                    redos: changed ? 0 : 1,
                });
            } finally {
                authz.mockRestore();
            }
        });
    });

    it('initializes both worksheet protection and worksheet permission points when both coexist in the snapshot', async () => {
        const bed = createCommandTestBed();
        disposables.push(bed.univer);
        const permissions = bed.get(IPermissionService);
        const editPoint = new WorksheetEditPermission('test', 'sheet1');
        const copyPoint = new WorksheetCopyPermission('test', 'sheet1');
        const filterPoint = new WorksheetFilterPermission('test', 'sheet1');
        permissions.addPermissionPoint(editPoint);
        permissions.addPermissionPoint(copyPoint);
        permissions.addPermissionPoint(filterPoint);
        permissions.updatePermissionPoint(editPoint.id, true);
        permissions.updatePermissionPoint(copyPoint.id, true);
        permissions.updatePermissionPoint(filterPoint.id, true);

        bed.get(WorksheetProtectionRuleModel).addRule('test', {
            ...worksheetRule,
            permissionId: 'sheet-protection-id',
        });
        bed.get(WorksheetProtectionPointModel).addRule({
            unitId: 'test',
            subUnitId: 'sheet1',
            permissionId: 'sheet-point-id',
        });

        const batchAllowed = vi.spyOn(bed.get(IAuthzIoService), 'batchAllowed').mockResolvedValue([
            {
                unitID: 'test',
                objectID: 'sheet-protection-id',
                actions: [{ action: UnitAction.Edit, allowed: false }],
            },
            {
                unitID: 'test',
                objectID: 'sheet-point-id',
                actions: [
                    { action: UnitAction.Copy, allowed: false },
                    { action: UnitAction.Filter, allowed: false },
                ],
            },
        ]);

        try {
            bed.injector.add([SheetPermissionInitController]);
            bed.get(SheetPermissionInitController).initPermission();
            await new Promise((resolve) => setTimeout(resolve, 0));
            expect(permissions.getPermissionPoint(editPoint.id)?.value).toBe(false);
            expect(permissions.getPermissionPoint(copyPoint.id)?.value).toBe(false);
            expect(permissions.getPermissionPoint(filterPoint.id)?.value).toBe(false);
        } finally {
            batchAllowed.mockRestore();
        }
    });

    it('preserves worksheet permission points when worksheet protection is deleted while a range protection remains', async () => {
        const { commands, get } = createTestBed();
        const permissions = get(IPermissionService);
        const pointModel = get(WorksheetProtectionPointModel);
        const editPoint = new WorksheetEditPermission('test', 'sheet1');
        const filterPoint = new WorksheetFilterPermission('test', 'sheet1');
        permissions.addPermissionPoint(editPoint);
        permissions.addPermissionPoint(filterPoint);

        get(SheetPermissionInitController).initPermission();
        commands.syncExecuteCommand(AddWorksheetProtectionMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            rule: worksheetRule,
        });
        commands.syncExecuteCommand(AddRangeProtectionMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            rules: [rangeRule],
        });
        pointModel.addRule({ unitId: 'test', subUnitId: 'sheet1', permissionId: 'sheet-point-id' });
        await new Promise((resolve) => setTimeout(resolve, 0));
        permissions.updatePermissionPoint(editPoint.id, false);
        permissions.updatePermissionPoint(filterPoint.id, false);

        commands.syncExecuteCommand(DeleteWorksheetProtectionMutation.id, { unitId: 'test', subUnitId: 'sheet1' });
        expect(permissions.getPermissionPoint(editPoint.id)?.value).toBe(true);
        expect(pointModel.getRule('test', 'sheet1')).toEqual({
            unitId: 'test',
            subUnitId: 'sheet1',
            permissionId: 'sheet-point-id',
        });
        expect(permissions.getPermissionPoint(filterPoint.id)?.value).toBe(false);

        commands.syncExecuteCommand(DeleteRangeProtectionMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            ruleIds: [rangeRule.id],
        });
        expect(pointModel.getRule('test', 'sheet1')).toBeUndefined();
        expect(permissions.getPermissionPoint(filterPoint.id)?.value).toBe(true);
    });

    it('preserves worksheet permission points when range protection is deleted while worksheet protection remains', async () => {
        const { commands, get } = createTestBed();
        const permissions = get(IPermissionService);
        const pointModel = get(WorksheetProtectionPointModel);
        const filterPoint = new WorksheetFilterPermission('test', 'sheet1');
        permissions.addPermissionPoint(filterPoint);

        get(SheetPermissionInitController).initPermission();
        commands.syncExecuteCommand(AddWorksheetProtectionMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            rule: worksheetRule,
        });
        commands.syncExecuteCommand(AddRangeProtectionMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            rules: [rangeRule],
        });
        pointModel.addRule({ unitId: 'test', subUnitId: 'sheet1', permissionId: 'sheet-point-id' });
        await new Promise((resolve) => setTimeout(resolve, 0));
        permissions.updatePermissionPoint(filterPoint.id, false);

        commands.syncExecuteCommand(DeleteRangeProtectionMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            ruleIds: [rangeRule.id],
        });
        expect(pointModel.getRule('test', 'sheet1')).toEqual({
            unitId: 'test',
            subUnitId: 'sheet1',
            permissionId: 'sheet-point-id',
        });
        expect(permissions.getPermissionPoint(filterPoint.id)?.value).toBe(false);

        commands.syncExecuteCommand(DeleteWorksheetProtectionMutation.id, { unitId: 'test', subUnitId: 'sheet1' });
        expect(pointModel.getRule('test', 'sheet1')).toBeUndefined();
        expect(permissions.getPermissionPoint(filterPoint.id)?.value).toBe(true);
    });
});

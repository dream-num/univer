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

import type { IMutationInfo, IWorkbookData } from '@univerjs/core';
import type { IAllowedRequest, IBatchAllowedResponse } from '@univerjs/protocol';
import {
    IAuthzIoService,
    ICommandService,
    IPermissionService,
    IResourceLoaderService,
    IUndoRedoService,
    IUniverInstanceService,
    RedoCommand,
    UndoCommand,
    Univer,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { UnitAction, UnitObject } from '@univerjs/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCommandTestBed } from '../../../commands/commands/__tests__/create-command-test-bed';
import { AddRangeProtectionCommand } from '../../../commands/commands/add-range-protection.command';
import { AddWorksheetProtectionCommand } from '../../../commands/commands/add-worksheet-protection.command';
import { DeleteRangeProtectionCommand } from '../../../commands/commands/delete-range-protection.command';
import { DeleteWorksheetProtectionCommand } from '../../../commands/commands/delete-worksheet-protection.command';
import { InsertRowCommand } from '../../../commands/commands/insert-row-col.command';
import { SetProtectionCommand } from '../../../commands/commands/set-protection.command';
import { SetRangeValuesCommand } from '../../../commands/commands/set-range-values.command';
import { SetWorksheetProtectionCommand } from '../../../commands/commands/set-worksheet-protection.command';
import { AddRangeProtectionMutation } from '../../../commands/mutations/add-range-protection.mutation';
import { AddWorksheetProtectionMutation } from '../../../commands/mutations/add-worksheet-protection.mutation';
import { DeleteRangeProtectionMutation } from '../../../commands/mutations/delete-range-protection.mutation';
import { DeleteWorksheetProtectionMutation } from '../../../commands/mutations/delete-worksheet-protection.mutation';
import { SetRangeProtectionMutation } from '../../../commands/mutations/set-range-protection.mutation';
import { SetRangeValuesMutation } from '../../../commands/mutations/set-range-values.mutation';
import { SetWorksheetPermissionPointsMutation } from '../../../commands/mutations/set-worksheet-permission-points.mutation';
import { SetWorksheetProtectionMutation } from '../../../commands/mutations/set-worksheet-protection.mutation';
import { SetSelectionsOperation } from '../../../commands/operations/selection.operation';
import { EditStateEnum, RangeProtectionRuleModel, ViewStateEnum } from '../../../models/range-protection-rule.model';
import { RangeProtectionCache } from '../../../models/range-protection.cache';
import { UniverSheetsPlugin } from '../../../plugin';
import { RangeProtectionPermissionEditPoint } from '../../../services/permission/permission-point/range/edit';
import { RangeProtectionPermissionViewPoint } from '../../../services/permission/permission-point/range/view';
import { WorksheetCopyPermission } from '../../../services/permission/permission-point/worksheet/copy';
import { WorksheetEditPermission } from '../../../services/permission/permission-point/worksheet/edit';
import {
    WorksheetEditExtraObjectPermission,
} from '../../../services/permission/permission-point/worksheet/edit-extra-object';
import { WorksheetViewPermission } from '../../../services/permission/permission-point/worksheet/view';
import { RangeProtectionService } from '../../../services/permission/range-permission/range-protection.service';
import { getAllWorksheetPermissionPointByPointPanel } from '../../../services/permission/worksheet-permission/utils';
import {
    WorksheetProtectionPointModel,
} from '../../../services/permission/worksheet-permission/worksheet-permission-point.model';
import { WorksheetProtectionRuleModel } from '../../../services/permission/worksheet-permission/worksheet-permission-rule.model';
import {
    POINT_MODEL_PLUGIN_NAME,
    RULE_MODEL_PLUGIN_NAME,
} from '../../../services/permission/worksheet-permission/worksheet-permission.service';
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

describe('worksheet permission initialization', () => {
    const unitId = 'test';
    const subUnitId = 'sheet1';
    const panel = { unitId, subUnitId, permissionId: 'panel' };
    const copy = new WorksheetCopyPermission(unitId, subUnitId);
    const edit = new WorksheetEditPermission(unitId, subUnitId);
    const objects = new WorksheetEditExtraObjectPermission(unitId, subUnitId);
    const disposables: Array<{ dispose(): void }> = [];

    afterEach(() => {
        vi.restoreAllMocks();
        disposables.splice(0).forEach((item) => item.dispose());
    });

    function setup(snapshot?: IWorkbookData) {
        const bed = createCommandTestBed(snapshot, [[SheetPermissionInitController]]);
        disposables.push(bed.univer);
        const { get } = bed;
        const controller = get(SheetPermissionInitController);
        const rules = get(WorksheetProtectionRuleModel);
        const points = get(WorksheetProtectionPointModel);
        const auth = get(IAuthzIoService);
        const permissions = get(IPermissionService);
        const read = (point: { id: string }) => permissions.getPermissionPoint(point.id)?.value;
        const commands = get(ICommandService);
        [AddWorksheetProtectionMutation, DeleteWorksheetProtectionMutation, SetWorksheetPermissionPointsMutation]
            .forEach((command) => commands.registerCommand(command));
        return { ...bed, controller, rules, points, auth, read, commands };
    }

    function response(requests: IAllowedRequest[], allowed: boolean) {
        return requests.map(({ objectID, unitID, actions }) => ({
            objectID,
            unitID,
            actions: actions.map((action) => ({ action, allowed })),
        }));
    }

    it('leaves grants to the host when permission initialization is disabled', () => {
        const univer = new Univer();
        disposables.push(univer);
        univer.registerPlugin(UniverSheetsPlugin, { disablePermissionInit: true });
        const injector = univer.__getInjector();
        const auth = injector.get(IAuthzIoService);
        const batch = vi.spyOn(auth, 'batchAllowed');
        const allowed = vi.spyOn(auth, 'allowed');
        univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
            id: unitId,
            sheetOrder: [subUnitId],
            sheets: { [subUnitId]: { id: subUnitId } },
            resources: [{ name: RULE_MODEL_PLUGIN_NAME, data: JSON.stringify({ [unitId]: [worksheetRule] }) }],
        });
        expect(injector.get(WorksheetProtectionRuleModel).getRule(unitId, subUnitId)).toEqual(worksheetRule);
        const permissions = injector.get(IPermissionService);
        permissions.updatePermissionPoint(edit.id, true);
        permissions.updatePermissionPoint(copy.id, false);
        const controller = injector.get(SheetPermissionInitController);
        controller.initPermission();
        controller.initProtection();
        expect(injector.get(ICommandService).syncExecuteCommand(SetWorksheetPermissionPointsMutation.id, {
            unitId,
            subUnitId,
            rule: panel,
        })).toBe(true);
        injector.get(UserManagerService).setCurrentUser({ userID: 'other', name: 'Other', avatar: '' });

        expect(batch).not.toHaveBeenCalled();
        expect(allowed).not.toHaveBeenCalled();
        expect(permissions.getPermissionPoint(edit.id)?.value).toBe(true);
        expect(permissions.getPermissionPoint(copy.id)?.value).toBe(false);
    });

    it('checks the new grants when an existing range is bound to another permission object', async () => {
        const { injector, get, commands, controller, auth, read } = setup();
        injector.add([RangeProtectionCache]);
        injector.add([RangeProtectionService]);
        get(RangeProtectionService);
        commands.registerCommand(AddRangeProtectionMutation);
        commands.registerCommand(SetRangeProtectionMutation);
        controller.initPermission();
        const target = { unitId, subUnitId };
        commands.syncExecuteCommand(AddRangeProtectionMutation.id, { ...target, rules: [rangeRule] });
        await vi.waitFor(() => expect(read(new RangeProtectionPermissionViewPoint(unitId, subUnitId, rangeRule.permissionId))).toBe(true));

        const rule = { ...rangeRule, permissionId: 'replacement' };
        const allowed = vi.spyOn(auth, 'allowed').mockResolvedValue([
            { action: UnitAction.View, allowed: true },
            { action: UnitAction.Edit, allowed: false },
        ]);
        expect(commands.syncExecuteCommand(SetRangeProtectionMutation.id, { ...target, ruleId: rule.id, rule })).toBe(true);
        const editPoint = new RangeProtectionPermissionEditPoint(unitId, subUnitId, rule.permissionId);
        expect(read(editPoint)).toBe(false);
        await vi.waitFor(() => expect(read(new RangeProtectionPermissionViewPoint(unitId, subUnitId, rule.permissionId))).toBe(true));
        expect(read(editPoint)).toBe(false);
        expect(allowed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ objectID: rule.permissionId }));
    });

    it.each([true, false])('applies all panel decisions after reopen with whole-sheet protection: %s', async (both) => {
        const first = setup();
        if (both) {
            first.commands.syncExecuteCommand(AddWorksheetProtectionMutation.id, { unitId, subUnitId, rule: worksheetRule });
        }
        first.commands.syncExecuteCommand(SetWorksheetPermissionPointsMutation.id, { unitId, subUnitId, rule: panel });
        const snapshot = first.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!;
        const { controller, rules, auth, read } = setup(snapshot);
        vi.spyOn(auth, 'batchAllowed').mockImplementation(async (requests) => response(requests, false).map((item) => ({
            ...item,
            // A response can contain additional actions. Only the owning rule can set each point.
            actions: [
                ...item.actions.map(({ action }) => ({ action, allowed: action === UnitAction.Filter || action === UnitAction.View })),
                { action: item.objectID === panel.permissionId ? UnitAction.Edit : UnitAction.Copy, allowed: true },
            ],
        })).reverse());
        controller.initPermission();
        await vi.waitFor(() => expect(rules.getSheetRuleInitState()).toBe(true));
        expect(read(edit)).toBe(!both);
        expect(read(new WorksheetViewPermission(unitId, subUnitId))).toBe(true);
        for (const Point of getAllWorksheetPermissionPointByPointPanel()) {
            const instance = new Point(unitId, subUnitId);
            expect(read(instance)).toBe(instance.subType === UnitAction.Filter);
        }
    });

    it('keeps panel and sheet decisions independent while changing users and replacing the panel', async () => {
        const { controller, auth, rules, points, commands, get, read } = setup();
        rules.fromObject({ [unitId]: [worksheetRule] });
        points.fromObject({ [unitId]: [panel] });
        let finish!: (result: IBatchAllowedResponse['objectActions']) => void;
        const pending = new Promise<IBatchAllowedResponse['objectActions']>((resolve) => {
            finish = resolve;
        });
        const batch = vi.spyOn(auth, 'batchAllowed').mockReturnValueOnce(pending).mockImplementation(async (requests) => response(requests, false));
        controller.initPermission();
        await Promise.resolve();
        expect(rules.getSheetRuleInitState()).toBe(false);
        get(UserManagerService).setCurrentUser({ userID: 'other-user', name: 'Other', avatar: '' });
        await vi.waitFor(() => expect(rules.getSheetRuleInitState()).toBe(true));
        expect(read(edit)).toBe(false);
        expect(read(objects)).toBe(false);
        vi.spyOn(auth, 'allowed').mockResolvedValue([{ action: UnitAction.EditExtraObject, allowed: true }]);
        commands.syncExecuteCommand(SetWorksheetPermissionPointsMutation.id, {
            unitId,
            subUnitId,
            rule: { ...panel, permissionId: 'replacement' },
        });
        await vi.waitFor(() => expect(read(objects)).toBe(true));
        finish(response(batch.mock.calls[0][0], true));
        await pending;
        expect(read(edit)).toBe(false);
        expect(read(objects)).toBe(true);
    });

    it('does not let a delayed response affect a workbook reopened with the same IDs', async () => {
        const { get, controller, auth, rules, sheet, read, univer } = setup();
        rules.fromObject({ [unitId]: [worksheetRule] });
        let finish!: (result: IBatchAllowedResponse['objectActions']) => void;
        const pending = new Promise<IBatchAllowedResponse['objectActions']>((resolve) => {
            finish = resolve;
        });
        const batch = vi.spyOn(auth, 'batchAllowed').mockReturnValueOnce(pending).mockResolvedValue([{
            unitID: unitId,
            objectID: worksheetRule.permissionId,
            actions: [{ action: UnitAction.View, allowed: true }, { action: UnitAction.Edit, allowed: false }],
        }]);
        controller.initPermission();
        const snapshot = get(IResourceLoaderService).saveUnit<IWorkbookData>(sheet.getUnitId())!;
        get(IUniverInstanceService).disposeUnit(unitId);
        univer.createUnit(UniverInstanceType.UNIVER_SHEET, snapshot);
        expect(rules.getSheetRuleInitState()).toBe(false);
        await vi.waitFor(() => expect(rules.getSheetRuleInitState()).toBe(true));
        expect(read(new WorksheetViewPermission(unitId, subUnitId))).toBe(true);
        expect(read(edit)).toBe(false);
        finish(response(batch.mock.calls[0][0], true));
        await pending;
        expect(read(edit)).toBe(false);
    });

    it('keeps both workbooks bound while the first workbook is still loading', async () => {
        const { controller, auth, rules, points, read, univer, get } = setup();
        rules.fromObject({ [unitId]: [worksheetRule] });
        points.fromObject({ [unitId]: [panel] });
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        vi.spyOn(auth, 'batchAllowed').mockImplementation(async (requests) => {
            if (requests[0].unitID === unitId) await pending;
            return response(requests, true);
        });
        controller.initPermission();

        const other = 'another-workbook';
        const resources = [
            { name: RULE_MODEL_PLUGIN_NAME, data: JSON.stringify({ [other]: [{ ...worksheetRule, unitId: other }] }) },
            { name: POINT_MODEL_PLUGIN_NAME, data: JSON.stringify({ [other]: [{ ...panel, unitId: other }] }) },
        ];
        univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
            id: other,
            sheets: { [subUnitId]: { id: subUnitId } },
            sheetOrder: [subUnitId],
            resources,
        });
        await vi.waitFor(() => expect(read(new WorksheetCopyPermission(other, subUnitId))).toBe(true));
        expect(rules.getSheetRuleInitState()).toBe(false);
        expect(read(edit)).toBe(false);
        finish();
        await vi.waitFor(() => expect(rules.getSheetRuleInitState()).toBe(true));
        expect(read(edit)).toBe(true);
        expect(read(copy)).toBe(true);
        const snapshot = get(IResourceLoaderService).saveUnit<IWorkbookData>(other)!;
        for (const resource of resources) {
            const saved = snapshot.resources?.find(({ name }) => name === resource.name);
            expect(JSON.parse(saved!.data)).toEqual(JSON.parse(resource.data));
        }
    });

    it('ignores a deleted panel in a delayed batch but still applies the whole-sheet response', async () => {
        const { controller, rules, auth, points, read } = setup();
        rules.fromObject({ [unitId]: [worksheetRule] });
        points.fromObject({ [unitId]: [panel] });
        vi.spyOn(auth, 'batchAllowed').mockImplementation(async () => [{
            unitID: unitId,
            objectID: worksheetRule.permissionId,
            actions: [{ action: UnitAction.View, allowed: true }],
        }, {
            unitID: unitId,
            objectID: panel.permissionId,
            actions: [{ action: UnitAction.Copy, allowed: false }],
        }]);
        controller.initPermission();
        points.deleteRule(unitId, subUnitId);
        await vi.waitFor(() => expect(rules.getSheetRuleInitState()).toBe(true));
        expect(read(edit)).toBe(false);
        expect(read(new WorksheetViewPermission(unitId, subUnitId))).toBe(true);
        expect(read(copy)).toBe(true);
    });

    it('keeps the protected points denied when the batch fails and allows a later refresh', async () => {
        const { controller, rules, auth, points, read } = setup();
        rules.fromObject({ [unitId]: [worksheetRule] });
        points.fromObject({ [unitId]: [panel] });
        vi.spyOn(auth, 'batchAllowed').mockRejectedValue(new Error('offline'));
        controller.initPermission();
        await vi.waitFor(() => expect(rules.getSheetRuleInitState()).toBe(true));
        expect(read(edit)).toBe(false);
        expect(read(copy)).toBe(false);
        vi.spyOn(auth, 'allowed').mockResolvedValue([{ action: UnitAction.Copy, allowed: true }]);
        controller.refreshPermission(unitId, panel.permissionId);
        await vi.waitFor(() => expect(read(copy)).toBe(true));
        expect(read(edit)).toBe(false);
    });

    it('applies only returned actions when refreshing a panel policy', async () => {
        const { controller, auth, points, rules, read } = setup();
        points.fromObject({ [unitId]: [panel] });
        vi.spyOn(auth, 'batchAllowed').mockImplementation(async (requests) => response(requests, false));
        controller.initPermission();
        await vi.waitFor(() => expect(rules.getSheetRuleInitState()).toBe(true));
        vi.spyOn(auth, 'allowed').mockResolvedValue([{ action: UnitAction.Copy, allowed: true }]);
        controller.refreshPermission(unitId, panel.permissionId);
        await vi.waitFor(() => expect(read(copy)).toBe(true));
        expect(read(objects)).toBe(false);
    });

    it('drops delayed dialog decisions after a newer read or replacement of the policy', async () => {
        const { controller, auth, points, read } = setup();
        points.fromObject({ [unitId]: [panel] });
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        const allowed = vi.spyOn(auth, 'allowed').mockImplementationOnce(async ({ actions }) => {
            await pending;
            return actions.map((action) => ({ action, allowed: true }));
        }).mockImplementationOnce(async ({ actions }) => actions.map((action) => ({ action, allowed: false })));
        controller.refreshPermission(unitId, panel.permissionId);
        controller.refreshPermission(unitId, panel.permissionId);
        await vi.waitFor(() => expect(read(copy)).toBe(false));
        finish();
        await allowed.mock.results[0].value;
        expect(read(copy)).toBe(false);

        points.addRule({ ...panel, permissionId: 'replacement' });
        controller.refreshPermission(unitId, panel.permissionId);
        expect(allowed).toHaveBeenCalledTimes(2);
    });

    it('resets only panel points when a panel rule is removed', async () => {
        const { controller, rules, auth, points, read } = setup();
        rules.fromObject({ [unitId]: [worksheetRule] });
        points.fromObject({ [unitId]: [panel] });
        vi.spyOn(auth, 'batchAllowed').mockImplementation(async (requests) => response(requests, false));
        controller.initPermission();
        await vi.waitFor(() => expect(rules.getSheetRuleInitState()).toBe(true));
        expect(read(copy)).toBe(false);
        points.deleteRule(unitId, subUnitId);
        expect(read(edit)).toBe(false);
        expect(read(copy)).toBe(true);
    });
});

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
            DeleteRangeProtectionCommand,
            DeleteWorksheetProtectionCommand,
            SetProtectionCommand,
            SetWorksheetProtectionCommand,
            AddRangeProtectionMutation,
            AddWorksheetProtectionMutation,
            SetRangeProtectionMutation,
            SetWorksheetProtectionMutation,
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
    ])('does not push newly applied protection back into history via $id', async ({ id, params }) => {
        const { commands, history } = createTestBed();
        await expect(commands.executeCommand(id, params)).resolves.toBe(true);
        expect(history.getUndoRedoStatus('test')).toEqual({ undos: 0, redos: 0 });
    });

    it.each([
        { wholeSheet: false, id: SetProtectionCommand.id },
        { wholeSheet: true, id: SetProtectionCommand.id },
        { wholeSheet: true, id: SetWorksheetProtectionCommand.id },
    ])('clears history for $id, worksheet: $wholeSheet', async ({ wholeSheet, id }) => {
        const { commands, history, get, edit } = createTestBed();
        const oldRule = wholeSheet ? worksheetRule : rangeRule;
        const { unitId, subUnitId } = oldRule;
        const source = protectionMutations[wholeSheet ? 1 : 0];
        expect(commands.syncExecuteCommand(source.id, { ...source.params })).toBe(true);
        const rule = wholeSheet
            ? { ...oldRule, permissionId: 'updated-permission' }
            : { ...oldRule, ranges: [{ startRow: 4, endRow: 5, startColumn: 1, endColumn: 2 }] };
        const current = () => wholeSheet
            ? get(WorksheetProtectionRuleModel).getRule(unitId, subUnitId)
            : get(RangeProtectionRuleModel).getRule(unitId, subUnitId, oldRule.id);

        edit('before update');
        edit('pending redo');
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(await commands.executeCommand(id, { rule: oldRule, oldRule, permissionId: oldRule.permissionId })).toBe(true);
        expect(history.getUndoRedoStatus(unitId)).toEqual({ undos: 1, redos: 1 });
        const input = id === SetWorksheetProtectionCommand.id ? oldRule : rule;
        expect(await commands.executeCommand(id, { rule: input, oldRule, permissionId: rule.permissionId })).toBe(true);
        expect(current()).toEqual(rule);
        expect(history.getUndoRedoStatus(unitId)).toEqual({ undos: 0, redos: 0 });
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(false);
        expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(false);
        expect(current()).toEqual(rule);
    });

    it.each([true, false])('preserves settings when converting protection, from worksheet: %s', async (fromSheet) => {
        const { commands, history, get, edit } = createTestBed();
        const { unitId, subUnitId } = worksheetRule;
        const oldRule = fromSheet ? worksheetRule : rangeRule;
        const rule = fromSheet ? { ...rangeRule, id: '' } : worksheetRule;
        const source = protectionMutations[fromSheet ? 1 : 0];
        commands.syncExecuteCommand(source.id, { ...source.params });
        const points = get(WorksheetProtectionPointModel);
        const panel = { unitId, subUnitId, permissionId: 'panel' };
        commands.syncExecuteCommand(SetWorksheetPermissionPointsMutation.id, { unitId, subUnitId, rule: panel });
        expect(edit('before conversion')).toBe(true);

        expect(await commands.executeCommand(SetProtectionCommand.id, { rule, oldRule })).toBe(true);
        expect(points.getRule(unitId, subUnitId)).toEqual(panel);
        expect(get(WorksheetProtectionRuleModel).getRule(unitId, subUnitId)).toEqual(fromSheet ? undefined : worksheetRule);
        const ranges = get(RangeProtectionRuleModel).getSubunitRuleList(unitId, subUnitId);
        expect(ranges).toEqual(fromSheet ? [expect.objectContaining({ id: expect.stringMatching(/.+/), ranges: rangeRule.ranges })] : []);
        expect(history.getUndoRedoStatus(unitId)).toEqual({ undos: 0, redos: 0 });
        await expect(commands.executeCommand(SetProtectionCommand.id)).resolves.toBe(false);
    });

    it.each([true, false])('preserves rules and history when the source of a conversion has changed, from worksheet: %s', async (fromSheet) => {
        const { commands, get, history, edit, sheet } = createTestBed();
        const { unitId, subUnitId } = worksheetRule;
        const panel = { unitId, subUnitId, permissionId: 'panel' };
        const source = protectionMutations[fromSheet ? 1 : 0];
        commands.syncExecuteCommand(source.id, { ...source.params });
        commands.syncExecuteCommand(SetWorksheetPermissionPointsMutation.id, { unitId, subUnitId, rule: panel });
        edit('before conversion');
        edit('later edit');
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
        const oldRule = { ...(fromSheet ? worksheetRule : rangeRule), permissionId: 'previous-permission' };
        const rule = fromSheet ? { ...rangeRule } : { ...worksheetRule };
        expect(await commands.executeCommand(SetProtectionCommand.id, { rule, oldRule })).toBe(false);
        expect(get(WorksheetProtectionRuleModel).getRule(unitId, subUnitId)).toEqual(fromSheet ? worksheetRule : undefined);
        expect(get(RangeProtectionRuleModel).getSubunitRuleList(unitId, subUnitId)).toEqual(fromSheet ? [] : [rangeRule]);
        expect(get(WorksheetProtectionPointModel).getRule(unitId, subUnitId)).toEqual(panel);
        expect(history.getUndoRedoStatus(unitId)).toEqual({ undos: 1, redos: 1 });
        expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(sheet.getSheetBySheetId(subUnitId)!.getCell(0, 0)?.v).toBe('later edit');
    });

    it.each([true, false])('clears both stacks only after deleting the last protection, worksheet: %s', async (wholeSheet) => {
        const { commands, get, history, edit } = createTestBed();
        const { unitId, subUnitId } = worksheetRule;
        const rule = wholeSheet ? worksheetRule : rangeRule;
        const source = protectionMutations[wholeSheet ? 1 : 0];
        const remove = wholeSheet ? DeleteWorksheetProtectionCommand : DeleteRangeProtectionCommand;
        const points = get(WorksheetProtectionPointModel);
        const panel = { unitId, subUnitId, permissionId: 'panel' };
        const read = () => wholeSheet
            ? get(WorksheetProtectionRuleModel).getRule(unitId, subUnitId)
            : get(RangeProtectionRuleModel).getRule(unitId, subUnitId, rule.id);
        commands.syncExecuteCommand(source.id, { ...source.params });
        commands.syncExecuteCommand(SetWorksheetPermissionPointsMutation.id, { unitId, subUnitId, rule: panel });
        edit('before deletion');
        edit('pending redo');
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(await commands.executeCommand(remove.id)).toBe(false);
        expect(await commands.executeCommand(remove.id, { unitId, subUnitId, rule: { ...rule, permissionId: 'stale' } })).toBe(false);
        expect(points.getRule(unitId, subUnitId)).toEqual(panel);
        expect(history.getUndoRedoStatus(unitId)).toEqual({ undos: 1, redos: 1 });
        expect(await commands.executeCommand(remove.id, { unitId, subUnitId, rule })).toBe(true);
        expect(read()).toBeUndefined();
        expect(points.getRule(unitId, subUnitId)).toBeUndefined();
        expect(history.getUndoRedoStatus(unitId)).toEqual({ undos: 0, redos: 0 });
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(false);
        expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(false);
        expect(read()).toBeUndefined();
        expect(points.getRule(unitId, subUnitId)).toBeUndefined();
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

    it('keeps local edits across structural replay and clears them on a manual range update by a peer', () => {
        const { commands, history, get, edit } = createTestBed();
        const { unitId, subUnitId, id: ruleId } = rangeRule;
        commands.syncExecuteCommand(AddRangeProtectionMutation.id, { ...protectionMutations[0].params });
        edit('local edit');
        const replay = (trigger: string, rule: typeof rangeRule) => commands.syncExecuteCommand(
            SetRangeProtectionMutation.id,
            JSON.parse(JSON.stringify({ unitId, subUnitId, ruleId, rule, trigger })),
            { fromCollab: true }
        );
        const shifted = { ...rangeRule, ranges: [{ startRow: 3, endRow: 4, startColumn: 0, endColumn: 1 }] };
        expect(replay(InsertRowCommand.id, shifted)).toBe(true);
        expect(get(RangeProtectionRuleModel).getRule(unitId, subUnitId, ruleId)).toEqual(shifted);
        expect(history.getUndoRedoStatus(unitId)).toEqual({ undos: 1, redos: 0 });
        expect(replay(SetProtectionCommand.id, rangeRule)).toBe(true);
        expect(get(RangeProtectionRuleModel).getRule(unitId, subUnitId, ruleId)).toEqual(rangeRule);
        expect(history.getUndoRedoStatus(unitId)).toEqual({ undos: 0, redos: 0 });
    });

    it('clears history when worksheet protection is removed by a peer', () => {
        const { commands, history, get, edit } = createTestBed();
        commands.syncExecuteCommand(AddWorksheetProtectionMutation.id, { ...protectionMutations[1].params });
        edit('allowed edit');
        commands.syncExecuteCommand(DeleteWorksheetProtectionMutation.id, { unitId: 'test', subUnitId: 'sheet1' }, { fromCollab: true });
        expect(get(WorksheetProtectionRuleModel).getRule('test', 'sheet1')).toBeUndefined();
        expect(history.getUndoRedoStatus('test')).toEqual({ undos: 0, redos: 0 });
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
});

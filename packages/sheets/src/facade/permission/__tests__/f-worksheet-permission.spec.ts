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

import type { IWorkbookData, Workbook } from '@univerjs/core';
import {
    createDefaultUser,
    IAuthzIoService,
    ICommandService,
    IPermissionService,
    IResourceLoaderService,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    Univer,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import { ObjectScope, UnitAction, UnitObject, UnitRole } from '@univerjs/protocol';
import {
    AddRangeProtectionCommand,
    defaultWorksheetPermissionPoint,
    RangeProtectionRuleModel,
    SetProtectionCommand,
    SetRangePermissionPointCommand,
    SetWorksheetPermissionPointsCommand,
    SheetPermissionCheckController,
    SheetPermissionInitController,
    UniverSheetsPlugin,
    WorkbookCreateProtectPermission,
    WorkbookManageCollaboratorPermission,
    WorksheetInsertRowPermission,
    WorksheetManageCollaboratorPermission,
    WorksheetProtectionPointModel,
    WorksheetProtectionRuleModel,
    WorksheetViewPermission,
} from '@univerjs/sheets';
import enUS from '@univerjs/sheets/locale/en-US';
import { firstValueFrom } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@univerjs/sheets/facade';

describe('FWorksheetPermission', () => {
    const unitId = 'test';
    const subUnitId = 'sheet1';
    const instances: Univer[] = [];

    afterEach(() => {
        vi.restoreAllMocks();
        instances.splice(0).forEach((univer) => univer.dispose());
    });

    function setup(snapshot?: IWorkbookData, role = UnitRole.Editor) {
        const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: enUS } });
        instances.push(univer);
        univer.registerPlugin(UniverSheetsPlugin);
        univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, snapshot ?? {
            id: unitId,
            sheetOrder: [subUnitId],
            sheets: { [subUnitId]: { id: subUnitId, rowCount: 20, columnCount: 10, cellData: {} } },
        });
        const injector = univer.__getInjector();
        injector.get(LocaleService).setDirection('ltr');
        injector.get(IUniverInstanceService).focusUnit(unitId);
        if (snapshot && role !== UnitRole.Owner) injector.get(UserManagerService).setCurrentUser(createDefaultUser(role));
        const api = FUniver.newAPI(injector);
        const worksheet = api.getActiveWorkbook()!.getActiveSheet();
        const permission = worksheet.getWorksheetPermission();
        const points = injector.get(WorksheetProtectionPointModel);
        const range = worksheet.getRange('B2:B4').getRangePermission();
        return { api, injector, worksheet, permission, range, points, point: api.Enum.WorksheetPermissionPoint };
    }

    it('leaves the initial workbook read to the host when only the sheets plugin is loaded', async () => {
        const univer = new Univer();
        instances.push(univer);
        univer.registerPlugin(UniverSheetsPlugin);
        const injector = univer.__getInjector();
        const read = vi.spyOn(injector.get(IAuthzIoService), 'allowed');
        univer.createUnit(UniverInstanceType.UNIVER_SHEET, { id: unitId });
        expect(read).not.toHaveBeenCalled();

        const controller = injector.get(SheetPermissionInitController);
        controller.initPermission();
        controller.initPermission();
        expect(read).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ objectType: UnitObject.Workbook, unitID: unitId }));
    });

    it('initializes protection once without a UI plugin and restores owner access on first load', async () => {
        const { injector, permission, point } = setup();
        await permission.protect();
        await permission.setPoint(point.InsertRow, false);
        const snapshot = injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!;
        const reopened = setup(snapshot, UnitRole.Owner);
        await vi.waitFor(() => expect(reopened.permission.canView()).toBe(true));
        expect(reopened.permission.canEdit()).toBe(true);
        const rows = reopened.worksheet.getMaxRows();
        reopened.worksheet.insertRowAfter(9);
        expect(reopened.worksheet.getMaxRows()).toBe(rows + 1);

        const auth = reopened.injector.get(IAuthzIoService);
        const batch = vi.spyOn(auth, 'batchAllowed');
        reopened.injector.get(SheetPermissionInitController).initPermission();
        const single = vi.spyOn(auth, 'allowed');
        await reopened.range.protect();
        expect(batch).not.toHaveBeenCalled();
        expect(single).toHaveBeenCalledTimes(1);
    });

    it('can switch to read-only after closing another workbook', async () => {
        const { api, permission, worksheet, point } = setup();
        await permission.protect();
        worksheet.getRange('A1').setValue(1);
        api.createWorkbook({ id: 'other' });
        expect(api.disposeUnit('other')).toBe(true);

        await permission.setReadOnly();
        expect(permission.canEdit()).toBe(false);
        expect(permission.getPoint(point.Copy)).toBe(false);
        worksheet.getRange('A1').setValue(2);
        expect(worksheet.getRange('A1').getValue()).toBe(1);

        const reopened = setup(api.getWorkbook(unitId)!.save());
        await vi.waitFor(() => expect(reopened.injector.get(WorksheetProtectionRuleModel).getSheetRuleInitState()).toBe(true));
        expect(reopened.permission.canEdit()).toBe(false);
        expect(reopened.permission.getPoint(point.Copy)).toBe(false);
    });

    it.each([true, false])('preserves protection permissions across modes (manage: %s)', async (manage) => {
        const { permission, point, injector } = setup();
        const permissionId = await permission.protect();
        const management = { [point.ManageCollaborator]: manage, [point.DeleteProtection]: !manage };
        await permission.applyConfig({ mode: 'filterOnly', points: management });
        expect(permission.getSnapshot()).toMatchObject(management);

        // The owner can manage the sheet even when the stored policy denies that action to editors.
        if (!manage) {
            injector.get(SheetPermissionInitController).refreshPermission(unitId, permissionId);
            await vi.waitFor(() => expect(permission.getPoint(point.ManageCollaborator)).toBe(true));
        }
        const ownerGrants = { ...management, [point.ManageCollaborator]: true };
        await permission.setEditable();
        expect(permission.canEdit()).toBe(true);
        expect(permission.getSnapshot()).toMatchObject(ownerGrants);

        await permission.setReadOnly();
        expect(permission.canEdit()).toBe(false);
        expect(permission.getSnapshot()).toMatchObject(ownerGrants);

        await permission.setMode('filterOnly');
        expect(permission.getPoint(point.Filter)).toBe(true);
        expect(permission.getSnapshot()).toMatchObject(ownerGrants);

        const reopened = setup(injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!);
        const rules = reopened.injector.get(WorksheetProtectionRuleModel);
        await vi.waitFor(() => expect(rules.getSheetRuleInitState()).toBe(true));
        expect(reopened.permission.getSnapshot()).toMatchObject(management);
    });

    it('preserves undo history when writing the default copy permission to an unbound panel', async () => {
        const { api, injector, permission, point, points, worksheet } = setup();
        await permission.protect();
        const cell = worksheet.getRange('C2');
        cell.setValue('keep history');
        const history = injector.get(IUndoRedoService);
        expect(history.getUndoRedoStatus(unitId).undos).toBe(1);
        expect(permission.getPoint(point.Copy)).toBe(true);
        await permission.setPoint(point.Copy, true);
        expect(points.getRule(unitId, subUnitId)).toBeUndefined();
        expect(history.getUndoRedoStatus(unitId).undos).toBe(1);
        expect(await api.undo()).toBe(true);
        expect(cell.getValue()).toBeNull();
    });

    it('clears history on changed permission points and preserves it on repeated writes', async () => {
        const { api, injector, permission, point, worksheet, range } = setup();
        await permission.protect();
        const rule = await range.protect();
        const book = api.getActiveWorkbook()!.getWorkbookPermission();
        const history = injector.get(IUndoRedoService);
        const cell = worksheet.getRange('A1');
        for (const change of [
            () => permission.setPoint(point.Copy, false),
            () => permission.setPoint(point.Copy, true),
            () => rule.setPoint(api.Enum.RangePermissionPoint.Edit, false),
            () => book.setPoint(api.Enum.WorkbookPermissionPoint.Print, false),
        ]) {
            cell.setValue('before change');
            cell.setValue('pending redo');
            expect(await api.undo()).toBe(true);
            await change();
            expect(history.getUndoRedoStatus(unitId)).toEqual({ undos: 0, redos: 0 });
            cell.setValue('before repeat');
            await change();
            expect(await api.undo()).toBe(true);
            expect(cell.getValue()).toBe('before change');
        }
    });

    it('clears history when a refreshed owner grant changes locally without changing the saved role', async () => {
        const { api, injector, permission, point, worksheet, range } = setup();
        const worksheetId = await permission.protect();
        const rule = await range.protect();
        const controller = injector.get(SheetPermissionInitController);
        const history = injector.get(IUndoRedoService);
        await permission.setPoint(point.Edit, false);
        await rule.setPoint(api.Enum.RangePermissionPoint.Edit, false);
        controller.refreshPermission(unitId, worksheetId);
        controller.refreshPermission(unitId, rule.permissionId);
        await vi.waitFor(() => expect(permission.canEdit() && rule.canEdit()).toBe(true));

        const cell = worksheet.getRange('A1');
        cell.setValue('before range change');
        expect(history.getUndoRedoStatus(unitId).undos).toBe(1);
        await rule.setPoint(api.Enum.RangePermissionPoint.Edit, false);
        expect(rule.canEdit()).toBe(false);
        expect(history.getUndoRedoStatus(unitId).undos).toBe(0);

        cell.setValue('before worksheet change');
        expect(history.getUndoRedoStatus(unitId).undos).toBe(1);
        await permission.setPoint(point.Edit, false);
        expect(permission.canEdit()).toBe(false);
        expect(history.getUndoRedoStatus(unitId).undos).toBe(0);
    });

    it('keeps legacy restrictions without binding a panel until a permission actually changes', async () => {
        const { injector, permission, point, points, worksheet } = setup();
        await permission.protect();
        injector.get(IPermissionService).updatePermissionPoint(new WorksheetInsertRowPermission(unitId, subUnitId).id, false);
        worksheet.getRange('C2').setValue('keep history');
        await permission.setPoint(point.Copy, true);
        expect(points.getRule(unitId, subUnitId)).toBeUndefined();
        expect(injector.get(IUndoRedoService).getUndoRedoStatus(unitId).undos).toBe(1);

        await permission.setPoint(point.Copy, false);
        const rule = points.getRule(unitId, subUnitId)!;
        const [policy] = await injector.get(IAuthzIoService).list({ unitID: unitId, objectIDs: [rule.permissionId], actions: [] });
        expect(policy.strategies).toContainEqual({ action: UnitAction.InsertRow, role: UnitRole.Owner });
        expect(policy.strategies).toContainEqual({ action: UnitAction.Copy, role: UnitRole.Owner });
    });

    it('loads selection restrictions for an editor and resets them independently of the panel on unprotect', async () => {
        const { permission, point, api, range } = setup();
        await permission.protect();
        await range.protect();
        await permission.setPoint(point.SelectProtectedCells, false);
        await permission.setPoint(point.SelectUnProtectedCells, false);
        await permission.setPoint(point.InsertRow, false);

        const reopened = setup(api.getActiveWorkbook()!.save());
        await vi.waitFor(() => expect(reopened.injector.get(WorksheetProtectionRuleModel).getSheetRuleInitState()).toBe(true));
        expect(reopened.permission.getPoint(point.SelectProtectedCells)).toBe(false);
        expect(reopened.permission.getPoint(point.SelectUnProtectedCells)).toBe(false);
        expect(reopened.permission.getPoint(point.InsertRow)).toBe(false);

        expect(await permission.unprotect()).toBe(true);
        expect(permission.getPoint(point.SelectProtectedCells)).toBe(true);
        expect(permission.getPoint(point.SelectUnProtectedCells)).toBe(true);
        expect(permission.getPoint(point.InsertRow)).toBe(false);
    });

    it('releases the last panel restriction when the last protected row is deleted', async () => {
        const { api, permission, point, points, worksheet } = setup();
        await permission.protect();
        const range = worksheet.getRange('C3').getRangePermission();
        await range.protect();
        await permission.setPoint(point.InsertRow, false);
        const policy = points.getRule(unitId, subUnitId);
        expect(await permission.unprotect()).toBe(true);
        expect(permission.getPoint(point.InsertRow)).toBe(false);

        const cell = worksheet.getRange('A1');
        cell.setValue('before structural edit');
        worksheet.deleteRow(2);
        expect(await permission.listRangeProtectionRules()).toHaveLength(0);
        expect(points.getRule(unitId, subUnitId)).toBeUndefined();
        expect(permission.getPoint(point.InsertRow)).toBe(true);
        expect(await api.undo()).toBe(true);
        expect(range.isProtected()).toBe(true);
        expect(points.getRule(unitId, subUnitId)).toEqual(policy);
        expect(await api.undo()).toBe(true);
        expect(cell.getValue()).toBeNull();
        expect(await api.redo()).toBe(true);
        expect(cell.getValue()).toBe('before structural edit');
        expect(await api.redo()).toBe(true);
        expect(range.isProtected()).toBe(false);
        expect(permission.getPoint(point.InsertRow)).toBe(true);
        const rows = worksheet.getMaxRows();
        worksheet.insertRowAfter(9);
        expect(worksheet.getMaxRows()).toBe(rows + 1);
    });

    it.each([
        { rows: true, before: ['B2:B4', 'D7:D9'], after: ['B2:B5', 'D8:D10'] },
        { rows: false, before: ['B2:D2', 'G4:I4'], after: ['B2:E2', 'H4:J4'] },
    ])('updates all areas in a rule when inserting inside the first area of $before', async ({ rows, before, after }) => {
        const { permission, worksheet, api } = setup();
        await permission.protectRanges([{ ranges: before.map((ref) => worksheet.getRange(ref)) }]);
        const read = async () => {
            const [rule] = await permission.listRangeProtectionRules({ ignoreCollaborators: true });
            return rule.ranges.map((range) => range.getA1Notation());
        };
        if (rows) worksheet.insertRowBefore(2);
        else worksheet.insertColumnBefore(2);
        expect(await read()).toEqual(after);
        expect(await api.undo()).toBe(true);
        expect(await read()).toEqual(before);
        expect(await api.redo()).toBe(true);
        expect(await read()).toEqual(after);
    });

    it('keeps structural edits undoable until a manual range change clears history', async () => {
        const { permission, worksheet, api, injector } = setup();
        const input = [worksheet.getRange('B2:B4')];
        const [rule] = await permission.protectRanges([{ ranges: input }]);
        const read = () => rule.ranges.map((area) => area.getA1Notation());
        worksheet.insertRowBefore(2);
        expect(read()).toEqual(['B2:B5']);
        expect(await rule.updateRanges(rule.ranges)).toBe(true);
        expect(input.map((area) => area.getA1Notation())).toEqual(['B2:B4']);
        expect(injector.get(IUndoRedoService).getUndoRedoStatus(unitId).undos).toBe(1);
        expect(await rule.updateRanges([worksheet.getRange('F7:F9')])).toBe(true);
        expect(read()).toEqual(['F7:F9']);
        expect(await api.undo()).toBe(false);
        expect(await api.redo()).toBe(false);
        expect(read()).toEqual(['F7:F9']);
        worksheet.getRange('A1').setValue('keep');
        expect(await rule.remove()).toBe(true);
        expect(read()).toEqual([]);
        expect(await api.undo()).toBe(false);
        expect(worksheet.getRange('A1').getValue()).toBe('keep');
    });

    it('does not mutate caller arrays when updating a rule with its own ranges', async () => {
        const { worksheet, permission } = setup();
        const input = [worksheet.getRange('A1:A2')];
        const [rule] = await permission.protectRanges([{ ranges: input }]);
        expect(await rule.updateRanges(rule.ranges)).toBe(true);
        expect(input).toHaveLength(1);
        const areas = rule.ranges;
        areas[0].getRange().startRow = 3;
        areas.length = 0;
        expect(rule.ranges.map((area) => area.getA1Notation())).toEqual(['A1:A2']);
    });

    it('keeps a protected column on its original sheet after another sheet is protected and the deletion is undone', async () => {
        const { api, injector, worksheet, range } = setup();
        const book = api.getActiveWorkbook()!;
        const other = book.insertSheet();
        book.setActiveSheet(worksheet);
        const rule = await range.protect();
        await rule.setPoint(api.Enum.RangePermissionPoint.Edit, false);
        injector.get(SheetPermissionInitController).refreshPermission(unitId, rule.permissionId);
        await vi.waitFor(() => expect(rule.canEdit()).toBe(true));
        await other.getRange('D2:D4').getRangePermission().protect();

        worksheet.deleteColumns(1, 1);
        expect(worksheet.getMaxColumns()).toBe(9);
        expect(await api.undo()).toBe(true);
        expect(other.getRange('D2:D4').getRangePermission().isProtected()).toBe(true);
        const snapshot = injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!;
        const reopened = setup(snapshot);
        await vi.waitFor(() => expect(reopened.injector.get(RangeProtectionRuleModel).getRangeRuleInitState()).toBe(true));
        const first = reopened.api.getActiveWorkbook()!.getSheetBySheetId(subUnitId)!;
        expect(first.getRange('B2:B4').getRangePermission().isProtected()).toBe(true);
        expect(first.getWorksheetPermission().canEditCell(1, 1)).toBe(false);
        expect(first.getWorksheetPermission().canEditCell(1, 2)).toBe(true);
        first.getRange('B2').setValue('blocked');
        first.getRange('C2').setValue('allowed');
        expect(first.getRange('B2').getValue()).toBeNull();
        expect(first.getRange('C2').getValue()).toBe('allowed');
    });

    it('tracks protected columns when WorkbookDisposed synchronously reopens the same workbook', async () => {
        const { api, injector, range } = setup();
        const rule = await range.protect();
        await rule.setPoint(api.Enum.RangePermissionPoint.Edit, false);
        const snapshot = api.getActiveWorkbook()!.save();
        const listener = api.addEvent(api.Event.WorkbookDisposed, () => {
            api.createWorkbook(snapshot);
        });
        try {
            expect(api.disposeUnit(unitId)).toBe(true);
        } finally {
            listener.dispose();
        }

        const book = api.getActiveWorkbook()!;
        const sheet = book.getActiveSheet();
        const model = injector.get(RangeProtectionRuleModel);
        await vi.waitFor(() => expect(model.getRangeRuleInitState()).toBe(true));
        const shifted = sheet.getRange('C2:C4').getRangePermission();
        sheet.insertColumnsBefore(1, 1);
        expect(shifted.isProtected()).toBe(true);
        sheet.deleteColumns(2, 1);
        expect(sheet.getMaxColumns()).toBe(10);
        expect(shifted.isProtected()).toBe(false);
        book.undo();
        expect(shifted.isProtected()).toBe(true);
        book.redo();
        expect(shifted.isProtected()).toBe(false);
        book.undo();

        const editor = setup(book.save());
        await vi.waitFor(() => expect(editor.injector.get(RangeProtectionRuleModel).getRangeRuleInitState()).toBe(true));
        expect(editor.permission.canEditCell(1, 2)).toBe(false);
        expect(editor.permission.canEditCell(1, 3)).toBe(true);
    });

    it('keeps range grants without querying them again when deleting and restoring columns', async () => {
        const { api, injector, worksheet, permission } = setup();
        const [rule] = await permission.protectRanges([{
            ranges: [worksheet.getRange('B2:B4'), worksheet.getRange('D2:D4')],
        }]);
        await vi.waitFor(() => expect(rule.canView()).toBe(true));
        const auth = injector.get(IAuthzIoService);
        const single = vi.spyOn(auth, 'allowed');
        const batch = vi.spyOn(auth, 'batchAllowed');

        worksheet.deleteColumns(1, 1);
        expect(worksheet.getRange('C2:C4').getRangePermission().isProtected()).toBe(true);
        expect(rule.canEdit()).toBe(true);
        expect(await api.undo()).toBe(true);
        expect(worksheet.getRange('D2:D4').getRangePermission().isProtected()).toBe(true);
        expect(await api.redo()).toBe(true);
        expect(rule.canView()).toBe(true);
        expect(rule.canEdit()).toBe(true);
        expect(single).not.toHaveBeenCalled();
        expect(batch).not.toHaveBeenCalled();
    });

    it('loads ranges only for the reopened workbook and ignores an older response for the same IDs', async () => {
        const { api, injector, range } = setup();
        const rule = await range.protect();
        const snapshot = injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!;
        expect(api.disposeUnit(unitId)).toBe(true);
        const other = api.createWorkbook({ id: 'other' }).getActiveSheet();
        await other.getRange('A1').getRangePermission().protect();

        const model = injector.get(RangeProtectionRuleModel);
        const auth = injector.get(IAuthzIoService);
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        const batch = vi.spyOn(auth, 'batchAllowed').mockImplementationOnce(async (requests) => {
            await pending;
            return requests.map(({ unitID, objectID, actions }) => ({
                unitID,
                objectID,
                actions: actions.map((action) => ({ action, allowed: false })),
            }));
        });
        api.createWorkbook(snapshot);
        expect(model.getRangeRuleInitState()).toBe(false);
        expect(api.disposeUnit(unitId)).toBe(true);
        const reopened = api.createWorkbook(snapshot).getActiveSheet();
        const [restored] = await reopened.getRange('B2:B4').getRangePermission().listRules({ ignoreCollaborators: true });
        await vi.waitFor(() => expect(model.getRangeRuleInitState()).toBe(true));
        expect(restored.canView()).toBe(true);
        expect(restored.canEdit()).toBe(true);
        expect(batch).toHaveBeenCalledTimes(2);
        for (const [requests] of batch.mock.calls) {
            expect(requests).toEqual([expect.objectContaining({
                unitID: unitId,
                objectID: rule.permissionId,
                objectType: UnitObject.SelectRange,
            })]);
        }
        finish();
        await batch.mock.results[0].value;
        expect(restored.canView()).toBe(true);
        expect(restored.canEdit()).toBe(true);
    });

    it('persists an explicit denial on a listed range while its snapshot grants are loading', async () => {
        const { api, injector, range } = setup();
        await range.protect();
        const snapshot = injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!;
        expect(api.disposeUnit(unitId)).toBe(true);
        const auth = injector.get(IAuthzIoService);
        const batch = auth.batchAllowed.bind(auth);
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        vi.spyOn(auth, 'batchAllowed').mockImplementationOnce(async (requests) => {
            const result = await batch(requests);
            await pending;
            return result;
        });
        const permission = api.createWorkbook(snapshot).getActiveSheet().getWorksheetPermission();
        const [rule] = await permission.listRangeProtectionRules({ ignoreCollaborators: true });
        expect(rule.canEdit()).toBe(false);
        expect(rule.canView()).toBe(false);
        await rule.setPoint(api.Enum.RangePermissionPoint.Edit, false);
        finish();
        await vi.waitFor(() => expect(rule.canView()).toBe(true));
        expect(rule.canEdit()).toBe(false);
        expect(permission.canEditCell(1, 1)).toBe(false);

        const reopened = setup(injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!);
        await vi.waitFor(() => expect(reopened.injector.get(RangeProtectionRuleModel).getRangeRuleInitState()).toBe(true));
        const [restored] = await reopened.permission.listRangeProtectionRules({ ignoreCollaborators: true });
        expect(restored.canView()).toBe(true);
        expect(restored.canEdit()).toBe(false);
    });

    it.each([true, false])('preserves only successful range writes against a late initial response: %s', async (succeeds) => {
        const { api, injector, permission, worksheet } = setup();
        const auth = injector.get(IAuthzIoService);
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        vi.spyOn(auth, 'allowed').mockImplementationOnce(async ({ actions }) => {
            await pending;
            return actions.map((action) => ({ action, allowed: action !== UnitAction.View }));
        });
        const [rule] = await permission.protectRanges([{ ranges: [worksheet.getRange('B2:B4')] }]);
        if (!succeeds) vi.spyOn(auth, 'update').mockRejectedValueOnce(new Error('Update refused'));
        const write = rule.setPoint(api.Enum.RangePermissionPoint.Edit, false);
        if (succeeds) {
            await write;
        } else {
            await expect(write).rejects.toThrow('Update refused');
        }
        finish();
        await vi.waitFor(() => expect(rule.canManageCollaborator()).toBe(true));
        expect(rule.canView()).toBe(false);
        expect(rule.canEdit()).toBe(!succeeds);
        expect(permission.canEditCell(1, 1)).toBe(!succeeds);
    });

    it('loads both policies when the owner reopens a protected workbook in the same Univer instance', async () => {
        const { api, injector, permission, point } = setup();
        await permission.protect();
        await permission.setPoint(point.InsertRow, false);
        const snapshot = injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!;
        expect(api.disposeUnit(unitId)).toBe(true);

        const sheet = api.createWorkbook(snapshot).getActiveSheet();
        const reopened = sheet.getWorksheetPermission();
        expect(reopened.isProtected()).toBe(true);
        await vi.waitFor(() => expect(reopened.getPoint(point.View)).toBe(true));
        expect(reopened.getPoint(point.Edit)).toBe(true);
        expect(reopened.getPoint(point.Copy)).toBe(true);
        expect(reopened.getPoint(point.InsertRow)).toBe(true);
        const rows = sheet.getMaxRows();
        sheet.insertRowAfter(9);
        expect(sheet.getMaxRows()).toBe(rows + 1);
    });

    it.each([false, true])('reapplies worksheet restrictions on sheet undo with range protection: %s', async (withRange) => {
        const { api, injector, worksheet, permission, point, range } = setup();
        const workbook = api.getActiveWorkbook()!;
        workbook.insertSheet();
        await permission.protect();
        if (withRange) await range.protect();
        await permission.setPoint(point.View, false);
        await permission.setPoint(point.InsertRow, false);
        injector.get(UserManagerService).setCurrentUser(createDefaultUser(UnitRole.Editor));
        await vi.waitFor(() => expect(permission.getPoint(point.Copy)).toBe(true));
        expect(permission.getPoint(point.View)).toBe(false);
        expect(permission.getPoint(point.InsertRow)).toBe(false);

        expect(workbook.deleteSheet(worksheet)).toBe(true);
        const denied = [new WorksheetViewPermission(unitId, subUnitId).id, new WorksheetInsertRowPermission(unitId, subUnitId).id];
        const grants: string[] = [];
        const subscription = injector.get(IPermissionService).permissionPointUpdate$.subscribe(({ id, value }) => {
            if (denied.includes(id) && value) grants.push(id);
        });
        expect(await api.undo()).toBe(true);
        const restored = workbook.getSheetBySheetId(subUnitId)!;
        const permissions = restored.getWorksheetPermission();
        await vi.waitFor(() => expect(permissions.getPoint(point.Copy)).toBe(true));
        subscription.unsubscribe();
        expect(grants).toEqual([]);
        expect(permissions.getPoint(point.View)).toBe(false);
        expect(permissions.getPoint(point.InsertRow)).toBe(false);
        expect(restored.getRange('B2:B4').getRangePermission().isProtected()).toBe(withRange);
        const rows = restored.getMaxRows();
        restored.insertRowAfter(9);
        expect(restored.getMaxRows()).toBe(rows);
        expect(await api.redo()).toBe(true);
        expect(workbook.getSheetBySheetId(subUnitId)).toBeNull();
    });

    function delayPermissionRead(auth: IAuthzIoService) {
        const allowed = auth.allowed.bind(auth);
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        const reads = vi.spyOn(auth, 'allowed').mockImplementationOnce(async (request) => {
            const actions = await allowed(request);
            await pending;
            return actions;
        });
        return { finish, reads };
    }

    it.each(['worksheet', 'range', 'batch'] as const)('waits for the initial grant before removing a new %s', async (target) => {
        const { injector, permission, range, worksheet } = setup();
        const { finish, reads } = delayPermissionRead(injector.get(IAuthzIoService));
        let removal: Promise<boolean>;
        if (target === 'worksheet') {
            await permission.protect();
            removal = permission.unprotect();
        } else if (target === 'range') {
            const rule = await range.protect();
            expect(rule.canDelete()).toBe(false);
            removal = rule.remove();
        } else {
            await permission.protectRanges([
                { ranges: [worksheet.getRange('B2:B4')] },
                { ranges: [worksheet.getRange('D2:D4')] },
            ]);
            removal = worksheet.getRange('B2:D4').getRangePermission().unprotect();
        }
        const history = injector.get(IUndoRedoService);
        expect(history.getUndoRedoStatus(unitId).undos).toBe(0);
        expect(target === 'worksheet' ? permission.isProtected() : range.isProtected()).toBe(true);
        finish();
        expect(await removal).toBe(true);
        expect(reads).toHaveBeenCalledTimes(target === 'batch' ? 2 : 1);
        expect(permission.isProtected()).toBe(false);
        expect(await permission.listRangeProtectionRules()).toHaveLength(0);
        expect(history.getUndoRedoStatus(unitId)).toEqual({ undos: 0, redos: 0 });
    });

    it.each(['worksheet', 'panel worksheet', 'range', 'batch'] as const)('waits for snapshot permissions before removing a %s', async (target) => {
        const { api, injector, permission, range, worksheet } = setup();
        const wholeSheet = target === 'worksheet' || target === 'panel worksheet';
        if (wholeSheet) {
            await permission.protect();
            if (target === 'panel worksheet') {
                const oldRule = injector.get(WorksheetProtectionRuleModel).getRule(unitId, subUnitId)!;
                // The panel supplies an ID even for a whole worksheet.
                const rule = { ...oldRule, id: '', ranges: [], description: 'Updated from the panel' };
                expect(await injector.get(ICommandService).executeCommand(SetProtectionCommand.id, { rule, oldRule })).toBe(true);
            }
        } else {
            await range.protect();
            if (target === 'batch') await worksheet.getRange('D2:D4').getRangePermission().protect();
        }
        const snapshot = api.getActiveWorkbook()!.save();
        expect(api.disposeUnit(unitId)).toBe(true);

        const auth = injector.get(IAuthzIoService);
        const batch = auth.batchAllowed.bind(auth);
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        const reads = vi.spyOn(auth, 'batchAllowed').mockImplementationOnce(async (requests) => {
            const grants = await batch(requests);
            await pending;
            return grants;
        });
        const sheet = api.createWorkbook(snapshot).getActiveSheet();
        const reopened = sheet.getWorksheetPermission();
        let removal: Promise<boolean>;
        if (wholeSheet) {
            removal = reopened.unprotect();
        } else if (target === 'range') {
            const [rule] = await reopened.listRangeProtectionRules({ ignoreCollaborators: true });
            removal = rule.remove();
        } else {
            removal = sheet.getRange('B2:D4').getRangePermission().unprotect();
        }
        const history = injector.get(IUndoRedoService);
        expect(reopened.canEditCell(1, 1)).toBe(false);
        expect(history.getUndoRedoStatus(unitId).undos).toBe(0);
        finish();
        expect(await removal).toBe(true);
        expect(reads).toHaveBeenCalledTimes(1);
        expect(reopened.isProtected()).toBe(false);
        expect(await reopened.listRangeProtectionRules()).toHaveLength(0);
        expect(history.getUndoRedoStatus(unitId)).toEqual({ undos: 0, redos: 0 });
    });

    it.each(['worksheet', 'range'])('waits only for the matching %s protection refresh', async (target) => {
        const { api, injector, permission, range, point } = setup();
        const sheetId = await permission.protect();
        const rule = await range.protect();
        const wholeSheet = target === 'worksheet';
        if (wholeSheet) {
            await permission.setPoint(point.DeleteProtection, false);
        } else {
            await rule.setPoint(api.Enum.RangePermissionPoint.Delete, false);
        }

        const { finish, reads } = delayPermissionRead(injector.get(IAuthzIoService));
        const controller = injector.get(SheetPermissionInitController);
        controller.refreshPermission(unitId, wholeSheet ? sheetId : rule.permissionId);
        const removal = wholeSheet ? permission.unprotect() : rule.remove();
        const unrelated = wholeSheet ? rule.remove() : permission.unprotect();
        expect(await unrelated).toBe(true);
        expect(wholeSheet ? permission.isProtected() : range.isProtected()).toBe(true);
        finish();
        expect(await removal).toBe(true);
        expect(reads).toHaveBeenCalledTimes(1);
        expect(permission.isProtected()).toBe(false);
        expect(range.isProtected()).toBe(false);
    });

    it('keeps a reopened range protected when the snapshot denies deletion', async () => {
        const { api, range } = setup();
        const rule = await range.protect();
        await rule.setPoint(api.Enum.RangePermissionPoint.Delete, false);
        const editor = setup(api.getActiveWorkbook()!.save());
        expect(await editor.range.unprotect()).toBe(false);
        expect(editor.range.isProtected()).toBe(true);
        expect(editor.injector.get(IUndoRedoService).getUndoRedoStatus(unitId).undos).toBe(0);
    });

    it.each(['user', 'workbook'])('cancels a pending removal when the %s changes', async (change) => {
        const { api, injector, range } = setup();
        const { finish } = delayPermissionRead(injector.get(IAuthzIoService));
        const rule = await range.protect();
        const removal = rule.remove();
        if (change === 'user') {
            injector.get(UserManagerService).setCurrentUser(createDefaultUser(UnitRole.Editor));
        } else {
            const snapshot = injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!;
            expect(api.disposeUnit(unitId)).toBe(true);
            api.createWorkbook(snapshot);
        }
        const model = injector.get(RangeProtectionRuleModel);
        await vi.waitFor(() => expect(model.getRangeRuleInitState()).toBe(true));
        const current = api.getActiveWorkbook()!.getActiveSheet().getRange('B2:B4').getRangePermission();
        const [restored] = await current.listRules({ ignoreCollaborators: true });
        expect(restored.canDelete()).toBe(true);
        finish();
        expect(await removal).toBe(false);
        expect(current.isProtected()).toBe(true);
        expect(injector.get(IUndoRedoService).getUndoRedoStatus(unitId).undos).toBe(0);
    });

    it('respects a delete denial saved while the initial range grant is pending', async () => {
        const { api, injector, range } = setup();
        const { finish } = delayPermissionRead(injector.get(IAuthzIoService));
        const rule = await range.protect();
        const removal = rule.remove();
        await rule.setPoint(api.Enum.RangePermissionPoint.Delete, false);
        finish();
        expect(await removal).toBe(false);
        expect(range.isProtected()).toBe(true);
        expect(rule.canDelete()).toBe(false);
        expect(injector.get(IUndoRedoService).getUndoRedoStatus(unitId).undos).toBe(0);
    });

    it('keeps a restored range edit grant for the owner after refresh and reopen', async () => {
        const { api, injector, range } = setup();
        const rule = await range.protect();
        await rule.setPoint(api.Enum.RangePermissionPoint.Edit, false);
        expect(rule.canEdit()).toBe(false);
        await rule.setPoint(api.Enum.RangePermissionPoint.Edit, true);
        expect(rule.canEdit()).toBe(true);

        const refreshed = firstValueFrom(injector.get(RangeProtectionRuleModel).ruleRefresh$);
        injector.get(SheetPermissionInitController).refreshPermission(unitId, rule.permissionId);
        await refreshed;
        expect(rule.canEdit()).toBe(true);

        const snapshot = injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!;
        const reopened = setup(snapshot, UnitRole.Owner);
        await vi.waitFor(() => expect(reopened.injector.get(RangeProtectionRuleModel).getRangeRuleInitState()).toBe(true));
        const [restored] = await reopened.range.listRules({ ignoreCollaborators: true });
        expect(restored.canEdit()).toBe(true);
        reopened.worksheet.getRange('B2').setValue('owner edit');
        expect(reopened.worksheet.getRange('B2').getValue()).toBe('owner edit');
    });

    it('refuses unauthorized deletion and does not undo an authorized worksheet removal', async () => {
        const { api, injector, permission, point } = setup();
        await permission.protect();
        await permission.setPoint(point.DeleteProtection, false);
        const history = injector.get(IUndoRedoService);
        expect(await permission.unprotect()).toBe(false);
        expect(permission.isProtected()).toBe(true);
        expect(history.getUndoRedoStatus(unitId).undos).toBe(0);

        await permission.setPoint(point.DeleteProtection, true);
        expect(await permission.unprotect()).toBe(true);
        expect(await permission.unprotect()).toBe(true);
        expect(await api.undo()).toBe(false);
        expect(await api.redo()).toBe(false);
        expect(permission.isProtected()).toBe(false);
    });

    it('preserves independent restrictions when concurrent range changes are reopened by an editor', async () => {
        const { api, injector, range } = setup();
        const rule = await range.protect();
        await Promise.all([
            rule.setPoint(api.Enum.RangePermissionPoint.Edit, false),
            rule.setPoint(api.Enum.RangePermissionPoint.Delete, false),
        ]);
        const reopened = setup(injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!);
        await vi.waitFor(() => expect(reopened.injector.get(RangeProtectionRuleModel).getRangeRuleInitState()).toBe(true));
        const [restored] = await reopened.range.listRules({ ignoreCollaborators: true });
        expect(restored.canView()).toBe(true);
        expect(restored.canEdit()).toBe(false);
        expect(await restored.remove()).toBe(false);
    });

    it('rejects range policy changes from a reader through the command and the Facade', async () => {
        const { api, injector, range, worksheet } = setup();
        const rule = await range.protect();
        const auth = injector.get(IAuthzIoService);
        const update = vi.spyOn(auth, 'update');
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        const batch = auth.batchAllowed.bind(auth);
        vi.spyOn(auth, 'batchAllowed').mockImplementationOnce(async (requests) => {
            await pending;
            return batch(requests);
        });
        injector.get(UserManagerService).setCurrentUser(createDefaultUser(UnitRole.Reader));
        expect(rule.canManageCollaborator()).toBe(false);
        await expect(rule.setPoint(api.Enum.RangePermissionPoint.Delete, true)).rejects.toThrow();
        finish();
        await vi.waitFor(() => expect(injector.get(RangeProtectionRuleModel).getRangeRuleInitState()).toBe(true));
        expect(rule.canManageCollaborator()).toBe(false);
        expect(await rule.remove()).toBe(false);
        expect(await rule.updateRanges([worksheet.getRange('C1:C2')])).toBe(false);
        expect(rule.ranges[0].getA1Notation()).toBe('B2:B4');
        const errors: string[] = [];
        const controller = injector.get(SheetPermissionCheckController);
        const subscription = controller.triggerPermissionUIEvent$.subscribe((message) => errors.push(message));
        expect(await injector.get(ICommandService).executeCommand(SetRangePermissionPointCommand.id, {
            unitId,
            subUnitId,
            ruleId: rule.id,
            permissionId: rule.permissionId,
            action: UnitAction.ManageCollaborator,
            allowed: true,
        })).toBe(false);
        await expect(rule.setPoint(api.Enum.RangePermissionPoint.Delete, true)).rejects.toThrow();
        subscription.unsubscribe();
        const message = enUS.sheets.permission.dialog.manageProtectionErr;
        expect(errors).toEqual([message, message]);
        expect(update).not.toHaveBeenCalled();
        expect(rule.canDelete()).toBe(false);
        expect(await rule.remove()).toBe(false);
        expect(range.isProtected()).toBe(true);
        expect(injector.get(IUndoRedoService).getUndoRedoStatus(unitId).undos).toBe(0);
    });

    it('denies access while undoing a column deletion and applies only the returned actions', async () => {
        const { api, injector, worksheet, range } = setup();
        const rule = await range.protect();
        expect(rule.canEdit()).toBe(true);
        worksheet.deleteColumn(1);
        expect(range.isProtected()).toBe(false);
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        vi.spyOn(injector.get(IAuthzIoService), 'allowed').mockImplementationOnce(async () => {
            await pending;
            return [{ action: UnitAction.View, allowed: true }];
        });
        expect(await api.undo()).toBe(true);
        expect(range.isProtected()).toBe(true);
        expect(rule.canEdit()).toBe(false);
        expect(rule.canView()).toBe(false);
        expect(rule.canDelete()).toBe(false);
        expect(rule.canManageCollaborator()).toBe(false);
        const cell = worksheet.getRange('B2');
        cell.setValue('pending');
        expect(cell.getValue()).toBeNull();
        finish();
        await vi.waitFor(() => expect(rule.canView()).toBe(true));
        expect(rule.canEdit()).toBe(false);
        expect(await rule.remove()).toBe(false);
        cell.setValue('missing edit');
        expect(cell.getValue()).toBeNull();
        expect(await api.redo()).toBe(true);
        expect(range.isProtected()).toBe(false);
    });

    it('discards a late grant from an earlier undo of the same range', async () => {
        const { api, injector, range, permission, worksheet } = setup();
        const rule = await range.protect();
        worksheet.deleteColumn(1);
        expect(range.isProtected()).toBe(false);
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        const allowed = vi.spyOn(injector.get(IAuthzIoService), 'allowed')
            .mockImplementationOnce(async ({ actions }) => {
                await pending;
                return actions.map((action) => ({ action, allowed: true }));
            })
            .mockResolvedValueOnce([{ action: UnitAction.View, allowed: true }]);

        expect(await api.undo()).toBe(true);
        expect(await api.redo()).toBe(true);
        expect(await api.undo()).toBe(true);
        await vi.waitFor(() => expect(rule.canView()).toBe(true));
        finish();
        await allowed.mock.results[0].value;
        expect(permission.canEditCell(1, 1)).toBe(false);
        expect(await rule.remove()).toBe(false);
    });

    it('preflights every range before deleting a batch and clears history only on success', async () => {
        const { api, injector, worksheet, permission, range } = setup();
        const first = await range.protect();
        const second = await worksheet.getRange('D2:D4').getRangePermission().protect();
        const both = worksheet.getRange('B2:D4').getRangePermission();
        const ids = [first.id, second.id];
        const list = async () => (await both.listRules({ ignoreCollaborators: true })).map((rule) => rule.id);
        await second.setPoint(api.Enum.RangePermissionPoint.Delete, false);
        expect(await second.remove()).toBe(false);
        expect(await permission.unprotectRules(ids)).toBe(false);
        expect(await both.unprotect()).toBe(false);
        expect(await list()).toEqual(ids);
        expect(injector.get(IUndoRedoService).getUndoRedoStatus(unitId).undos).toBe(0);

        await second.setPoint(api.Enum.RangePermissionPoint.Delete, true);
        worksheet.getRange('A1').setValue('before batch');
        expect(await permission.unprotectRules([first.id, 'missing'])).toBe(false);
        expect(injector.get(IUndoRedoService).getUndoRedoStatus(unitId).undos).toBe(1);
        expect(await list()).toEqual(ids);
        expect(await both.unprotect()).toBe(true);
        expect(await list()).toEqual([]);
        expect(await api.undo()).toBe(false);
        expect(await api.redo()).toBe(false);
        expect(await list()).toEqual([]);
    });

    it('blocks row insertion after removing worksheet protection until the last protected range is removed', async () => {
        const { worksheet, permission, range, point } = setup();
        await permission.protect();
        const protection = await range.protect();
        await permission.setPoint(point.InsertRow, false);
        const before = worksheet.getMaxRows();
        worksheet.insertRowAfter(9);
        expect(worksheet.getMaxRows()).toBe(before);
        expect(await permission.unprotect()).toBe(true);
        expect(permission.isProtected()).toBe(false);
        expect(range.isProtected()).toBe(true);
        expect(permission.getPoint(point.InsertRow)).toBe(false);
        worksheet.insertRowAfter(9);
        expect(worksheet.getMaxRows()).toBe(before);

        expect(await protection.remove()).toBe(true);
        expect(permission.getPoint(point.InsertRow)).toBe(true);
        worksheet.insertRowAfter(9);
        expect(worksheet.getMaxRows()).toBe(before + 1);
    });

    it('preserves independently written restrictions for an editor reopening a range-only worksheet', async () => {
        const { permission, injector, point, range, worksheet, points } = setup();
        const sheetId = await permission.protect();
        await range.protect();
        await permission.setPoint(point.Edit, false);
        expect(points.getRule(unitId, subUnitId)).toBeUndefined();
        await Promise.all([
            permission.setPoint(point.InsertRow, false),
            worksheet.getWorksheetPermission().setPoint(point.EditExtraObject, false),
        ]);
        const rule = points.getRule(unitId, subUnitId);
        expect(rule?.permissionId).toBeTruthy();
        expect(rule?.permissionId).not.toBe(sheetId);
        await permission.setPoint(point.Copy, false);
        expect(points.getRule(unitId, subUnitId)).toEqual(rule);
        await permission.unprotect();
        expect(permission.getPoint(point.Edit)).toBe(true);

        const snapshot = injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!;
        const reopened = setup(snapshot);
        await vi.waitFor(() => expect(reopened.injector.get(WorksheetProtectionRuleModel).getSheetRuleInitState()).toBe(true));
        expect(reopened.points.getRule(unitId, subUnitId)).toEqual(rule);
        expect(reopened.permission.getPoint(point.InsertRow)).toBe(false);
        expect(reopened.permission.getPoint(point.EditExtraObject)).toBe(false);
        expect(reopened.permission.getPoint(point.Copy)).toBe(false);
        expect(reopened.permission.getPoint(point.Filter)).toBe(true);
        expect(reopened.permission.getPoint(point.Edit)).toBe(true);
    });

    it('retains the worksheet rule when ranges are removed first and applies modes as a group', async () => {
        const { permission, range, point, points } = setup();
        await permission.protect();
        const protection = await range.protect();
        await permission.setMode('filterOnly');
        const rule = points.getRule(unitId, subUnitId);
        expect(rule).toBeDefined();
        await permission.unprotectRules([protection.id]);
        expect(points.getRule(unitId, subUnitId)).toEqual(rule);
        expect(permission.getPoint(point.InsertRow)).toBe(false);
        expect(permission.getPoint(point.Filter)).toBe(true);
        expect(permission.getPoint(point.Edit)).toBe(false);
        expect(await permission.unprotect()).toBe(true);
        expect(points.getRule(unitId, subUnitId)).toBeUndefined();
        expect(permission.getPoint(point.InsertRow)).toBe(true);
        expect(permission.getPoint(point.Edit)).toBe(true);
    });

    it('saves a panel with no stored strategies using the default grants for unchanged actions', async () => {
        const { permission, point, points, injector } = setup();
        await permission.protect();
        await permission.setPoint(point.Copy, false);
        await permission.setPoint(point.Copy, true);
        const { permissionId } = points.getRule(unitId, subUnitId)!;
        const auth = injector.get(IAuthzIoService);
        const query = { unitID: unitId, objectIDs: [permissionId], actions: defaultWorksheetPermissionPoint };
        const [policy] = await auth.list(query);
        vi.spyOn(auth, 'list').mockResolvedValueOnce([{ ...policy, strategies: [] }]);

        expect(await injector.get(ICommandService).executeCommand(SetWorksheetPermissionPointsCommand.id, {
            unitId,
            subUnitId,
            changes: [{ action: UnitAction.EditExtraObject, allowed: false }],
            policy: { permissionId },
        })).toBe(true);

        const [saved] = await auth.list(query);
        expect(saved.strategies).toHaveLength(defaultWorksheetPermissionPoint.length);
        for (const action of defaultWorksheetPermissionPoint) {
            const role = action === UnitAction.EditExtraObject ? UnitRole.Owner : UnitRole.Editor;
            expect(saved.strategies).toContainEqual({ action, role });
        }

        const reopened = setup(injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!);
        const rules = reopened.injector.get(WorksheetProtectionRuleModel);
        await vi.waitFor(() => expect(rules.getSheetRuleInitState()).toBe(true));
        expect(reopened.permission.getPoint(point.Copy)).toBe(true);
        expect(reopened.permission.getPoint(point.EditExtraObject)).toBe(false);
    });

    it('reuses the permission object when a point rule was already bound through the panel command', async () => {
        const { permission, range, point, points, injector } = setup();
        await permission.protect();
        await range.protect();
        const auth = injector.get(IAuthzIoService);
        const permissionId = await auth.create({
            objectType: UnitObject.Worksheet,
            worksheetObject: {
                unitID: unitId,
                name: '',
                collaborators: [],
                scope: { read: ObjectScope.AllCollaborator, edit: ObjectScope.AllCollaborator },
                strategies: [{ action: UnitAction.Copy, role: UnitRole.Owner }],
            },
        });
        const rule = { unitId, subUnitId, permissionId };
        await injector.get(ICommandService).executeCommand(SetWorksheetPermissionPointsCommand.id, { rule });
        await permission.setPoint(point.EditExtraObject, false);
        const [policy] = await auth.list({ unitID: unitId, objectIDs: [permissionId], actions: [] });
        expect(policy.strategies).toContainEqual({ action: UnitAction.EditExtraObject, role: UnitRole.Owner });
        expect(policy.strategies).toContainEqual({ action: UnitAction.Copy, role: UnitRole.Owner });
        expect(policy.strategies).toContainEqual({ action: UnitAction.InsertRow, role: UnitRole.Editor });
        await permission.unprotect();
        expect(points.getRule(unitId, subUnitId)).toEqual(rule);
        expect(permission.getPoint(point.EditExtraObject)).toBe(false);
    });

    it('refuses all protection creation paths before saving policies when creation is disabled', async () => {
        const { api, injector, permission, range, worksheet } = setup();
        const book = api.getActiveWorkbook()!;
        await book.getWorkbookPermission().setPoint(api.Enum.WorkbookPermissionPoint.CreateProtection, false);
        worksheet.getRange('A1').setValue(1);
        const create = vi.spyOn(injector.get(IAuthzIoService), 'create');
        await expect(permission.protect()).rejects.toThrow();
        await expect(range.protect()).rejects.toThrow();
        await expect(permission.protectRanges([{ ranges: [worksheet.getRange('C5')] }])).rejects.toThrow();
        expect(permission.isProtected()).toBe(false);
        expect(await permission.listRangeProtectionRules()).toEqual([]);
        expect(create).not.toHaveBeenCalled();
        expect(await api.undo()).toBe(true);
        expect(worksheet.getRange('A1').getValue()).toBeNull();
    });

    it('validates the entire batch before creating any policy', async () => {
        const { permission, worksheet, injector } = setup();
        const area = (ref: string) => ({ ranges: [worksheet.getRange(ref)] });
        await permission.protectRanges([area('A1')]);
        const create = vi.spyOn(injector.get(IAuthzIoService), 'create');
        await expect(permission.protectRanges([area('B2:C3'), area('C3:D4')])).rejects.toThrow();
        await expect(permission.protectRanges([area('B2'), area('A1')])).rejects.toThrow();
        await expect(permission.protectRanges([area('B2'), { ranges: [] }])).rejects.toThrow();
        expect(create).not.toHaveBeenCalled();
        const rules = await permission.listRangeProtectionRules();
        expect(rules.map((rule) => rule.ranges[0].getA1Notation())).toEqual(['A1']);
    });

    it('serializes creation for the same worksheet across Facade instances and permits independent ranges', async () => {
        const { permission, range, worksheet, injector } = setup();
        const create = vi.spyOn(injector.get(IAuthzIoService), 'create');
        const calls = await Promise.allSettled([
            permission.protect(),
            worksheet.getWorksheetPermission().protect(),
            range.protect(),
            worksheet.getRange('B2:B4').getRangePermission().protect(),
            permission.protectRanges([{ ranges: [worksheet.getRange('B3')] }]),
            permission.protectRanges([{ ranges: [worksheet.getRange('E1')] }]),
        ]);
        expect(calls.map((call) => call.status)).toEqual([
            'fulfilled',
            'rejected',
            'fulfilled',
            'rejected',
            'rejected',
            'fulfilled',
        ]);
        expect(create).toHaveBeenCalledTimes(3);
        const rules = await permission.listRangeProtectionRules();
        expect(rules.map((rule) => rule.ranges[0].getA1Notation())).toEqual(['B2:B4', 'E1']);
    });

    it('rejects foreign ranges before changing policy, including qualified references in applyConfig', async () => {
        const { api, worksheet, permission, point, injector, range } = setup();
        await permission.protect();
        const rule = await range.protect();
        const other = api.getActiveWorkbook()!.create('Other', 20, 8);
        const second = api.createWorkbook({
            id: 'other',
            sheetOrder: [subUnitId],
            sheets: { [subUnitId]: { id: subUnitId, rowCount: 20, columnCount: 8 } },
        });
        const create = vi.spyOn(injector.get(IAuthzIoService), 'create');
        for (const foreign of [other.getRange('C5'), second.getActiveSheet().getRange('C5')]) {
            await expect(permission.protectRanges([{ ranges: [worksheet.getRange('C1'), foreign] }])).rejects.toThrow();
            await expect(rule.updateRanges([foreign])).rejects.toThrow();
            const current = injector.get(RangeProtectionRuleModel).getRule(unitId, subUnitId, rule.id)!;
            const target = { ...foreign.getRange(), unitId: foreign.getUnitId(), sheetId: foreign.getSheetId() };
            const commands = injector.get(ICommandService);
            expect(await commands.executeCommand(AddRangeProtectionCommand.id, {
                unitId,
                subUnitId,
                rules: [{ ...current, ranges: [target] }],
            })).toBe(false);
            expect(await commands.executeCommand(SetProtectionCommand.id, {
                rule: { ...current, ranges: [target] },
                oldRule: current,
            })).toBe(false);
            expect(foreign.getRangePermission().isProtected()).toBe(false);
        }
        await expect(permission.applyConfig({
            points: { [point.Copy]: false },
            rangeProtections: [{ rangeRefs: ['Other!C5'] }],
        })).rejects.toThrow();
        expect(permission.getPoint(point.Copy)).toBe(true);
        expect(create).not.toHaveBeenCalled();
        expect(rule.ranges[0].getA1Notation()).toBe('B2:B4');
        expect(worksheet.getRange('C5').getRangePermission().isProtected()).toBe(false);
    });

    it.each([
        new WorkbookManageCollaboratorPermission(unitId),
        new WorkbookCreateProtectPermission(unitId),
    ])('allows sheet changes but denies panel changes without $id', async ({ id }) => {
        const { permission, injector, point, points } = setup();
        const permissionId = await permission.protect();
        const auth = injector.get(IAuthzIoService);
        const create = vi.spyOn(auth, 'create');
        injector.get(IPermissionService).updatePermissionPoint(id, false);
        await expect(permission.setPoint(point.InsertRow, false)).rejects.toThrow();
        await expect(permission.setReadOnly()).rejects.toThrow();
        expect(await injector.get(ICommandService).executeCommand(SetWorksheetPermissionPointsCommand.id, {
            unitId,
            subUnitId,
            changes: [{ action: UnitAction.Copy, allowed: false }],
            policy: { permissionId: null },
        })).toBe(false);
        expect(create).not.toHaveBeenCalled();
        expect(points.getRule(unitId, subUnitId)).toBeUndefined();
        expect(permission.getPoint(point.InsertRow)).toBe(true);
        expect(permission.canEdit()).toBe(true);

        await permission.setPoint(point.View, false);
        expect(permission.canView()).toBe(false);
        const [policy] = await auth.list({ unitID: unitId, objectIDs: [permissionId], actions: [] });
        expect(policy.strategies).toContainEqual({ action: UnitAction.View, role: UnitRole.Owner });
    });

    it('rejects sheet and mixed edits before any write without worksheet management', async () => {
        const { permission, injector, point, points, worksheet } = setup();
        await permission.protect();
        await permission.setPoint(point.ManageCollaborator, false);
        worksheet.getRange('A1').setValue('keep history');
        const auth = injector.get(IAuthzIoService);
        const update = vi.spyOn(auth, 'update');
        const create = vi.spyOn(auth, 'create');

        expect(await injector.get(ICommandService).executeCommand(SetWorksheetPermissionPointsCommand.id, {
            unitId,
            subUnitId,
            changes: [{ action: UnitAction.ManageCollaborator, allowed: true }],
        })).toBe(false);
        await expect(permission.setPoint(point.View, false)).rejects.toThrow();
        await expect(permission.setReadOnly()).rejects.toThrow();
        expect(update).not.toHaveBeenCalled();
        expect(create).not.toHaveBeenCalled();
        expect(points.getRule(unitId, subUnitId)).toBeUndefined();
        expect(permission.getPoint(point.View)).toBe(true);
        expect(permission.getPoint(point.ManageCollaborator)).toBe(false);
        expect(injector.get(IUndoRedoService).getUndoRedoStatus(unitId).undos).toBe(1);

        await permission.setPoint(point.InsertRow, false);
        expect(permission.getPoint(point.InsertRow)).toBe(false);
    });

    it('rechecks worksheet management before writing a policy after an asynchronous read', async () => {
        const { permission, injector, point } = setup();
        await permission.protect();
        const auth = injector.get(IAuthzIoService);
        const list = auth.list.bind(auth);
        vi.spyOn(auth, 'list').mockImplementationOnce(async (request) => {
            const policies = await list(request);
            const manage = new WorksheetManageCollaboratorPermission(unitId, subUnitId);
            injector.get(IPermissionService).updatePermissionPoint(manage.id, false);
            return policies;
        });
        const update = vi.spyOn(auth, 'update');
        await expect(permission.setPoint(point.View, false)).rejects.toThrow();
        expect(update).not.toHaveBeenCalled();
        expect(permission.canView()).toBe(true);
    });

    it('does not rebind a point rule if worksheet protection is removed during creation', async () => {
        const { permission, injector, point, points } = setup();
        await permission.protect();
        vi.spyOn(injector.get(IAuthzIoService), 'create').mockImplementationOnce(async () => {
            await permission.unprotect();
            return 'stale';
        });
        await expect(permission.setPoint(point.InsertRow, false)).rejects.toThrow();
        expect(points.getRule(unitId, subUnitId)).toBeUndefined();
        expect(permission.getPoint(point.InsertRow)).toBe(true);
    });

    it('stops a worksheet update if the protection is removed while reading its policy', async () => {
        const { permission, injector, point } = setup();
        await permission.protect();
        const auth = injector.get(IAuthzIoService);
        const list = auth.list.bind(auth);
        vi.spyOn(auth, 'list').mockImplementationOnce(async (request) => {
            const policies = await list(request);
            await permission.unprotect();
            return policies;
        });
        const update = vi.spyOn(auth, 'update');
        await expect(permission.setPoint(point.View, false)).rejects.toThrow();
        expect(update).not.toHaveBeenCalled();
        expect(permission.isProtected()).toBe(false);
        expect(permission.getPoint(point.View)).toBe(true);
    });

    it('waits for the initial management grant before editing a new worksheet protection', async () => {
        const { permission, injector, point } = setup();
        const auth = injector.get(IAuthzIoService);
        const { finish } = delayPermissionRead(auth);
        const permissionId = await permission.protect();
        const change = permission.setPoint(point.View, false);
        expect(permission.getPoint(point.ManageCollaborator)).toBe(false);
        finish();
        await change;
        expect(permission.getPoint(point.Edit)).toBe(true);
        expect(permission.getPoint(point.View)).toBe(false);
        const [policy] = await auth.list({ unitID: unitId, objectIDs: [permissionId], actions: [] });
        expect(policy.strategies).toContainEqual({ action: UnitAction.View, role: UnitRole.Owner });
    });

    it('preserves both worksheet restrictions when different Facade instances update the same policy', async () => {
        const { permission, worksheet, injector, point } = setup();
        const permissionId = await permission.protect();
        await Promise.all([
            permission.setPoint(point.View, false),
            worksheet.getWorksheetPermission().setPoint(point.Edit, false),
        ]);
        const [policy] = await injector.get(IAuthzIoService).list({ unitID: unitId, objectIDs: [permissionId], actions: [] });
        expect(policy.strategies).toContainEqual({ action: UnitAction.View, role: UnitRole.Owner });
        expect(policy.strategies).toContainEqual({ action: UnitAction.Edit, role: UnitRole.Owner });

        const reopened = setup(injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!);
        await vi.waitFor(() => expect(reopened.injector.get(WorksheetProtectionRuleModel).getSheetRuleInitState()).toBe(true));
        expect(reopened.permission.getPoint(point.View)).toBe(false);
        expect(reopened.permission.getPoint(point.Edit)).toBe(false);
    });

    it.each(['readOnly', 'filterOnly'] as const)('retains %s mode on reopen for an editor', async (mode) => {
        const { permission, injector, point } = setup();
        await permission.protect();
        await permission.setMode(mode);
        const reopened = setup(injector.get(IResourceLoaderService).saveUnit<IWorkbookData>(unitId)!);
        await vi.waitFor(() => expect(reopened.injector.get(WorksheetProtectionRuleModel).getSheetRuleInitState()).toBe(true));
        expect(reopened.permission.getPoint(point.Edit)).toBe(false);
        expect(reopened.permission.getPoint(point.View)).toBe(true);
        expect(reopened.permission.getPoint(point.Filter)).toBe(mode === 'filterOnly');
    });

    it('ignores a late read for a changed action while applying other decisions', async () => {
        const { permission, injector, point, points } = setup();
        await permission.protect();
        await permission.setPoint(point.InsertRow, false);
        const auth = injector.get(IAuthzIoService);
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        vi.spyOn(auth, 'allowed').mockImplementationOnce(async () => {
            await pending;
            return [
                { action: UnitAction.InsertRow, allowed: false },
                { action: UnitAction.Copy, allowed: false },
            ];
        });
        injector.get(SheetPermissionInitController).refreshPermission(unitId, points.getRule(unitId, subUnitId)!.permissionId);
        await permission.setPoint(point.InsertRow, true);
        finish();
        await vi.waitFor(() => expect(permission.getPoint(point.Copy)).toBe(false));
        expect(permission.getPoint(point.InsertRow)).toBe(true);
    });

    it('keeps a stored restriction even when the current user is allowed to perform that action', async () => {
        const { permission, injector, point, points } = setup();
        await permission.protect();
        await permission.setPoint(point.InsertRow, false);
        const rule = points.getRule(unitId, subUnitId)!;
        injector.get(SheetPermissionInitController).refreshPermission(unitId, rule.permissionId);
        await vi.waitFor(() => expect(permission.getPoint(point.InsertRow)).toBe(true));
        await permission.setPoint(point.Copy, false);
        injector.get(UserManagerService).setCurrentUser(createDefaultUser(UnitRole.Editor));
        await vi.waitFor(() => expect(injector.get(WorksheetProtectionRuleModel).getSheetRuleInitState()).toBe(true));
        expect(permission.getPoint(point.InsertRow)).toBe(false);
        expect(permission.getPoint(point.Copy)).toBe(false);
        expect(permission.getPoint(point.Filter)).toBe(true);
    });

    it('refuses to overwrite an existing rule if the provider cannot return its policy', async () => {
        const { permission, point, injector } = setup();
        await permission.protect();
        await permission.setPoint(point.InsertRow, false);
        const auth = injector.get(IAuthzIoService);
        vi.spyOn(auth, 'list').mockResolvedValue([]);
        const update = vi.spyOn(auth, 'update');
        await expect(permission.setPoint(point.Copy, false)).rejects.toThrow();
        await expect(permission.setPoint(point.Edit, false)).rejects.toThrow();
        expect(update).not.toHaveBeenCalled();
        expect(permission.getPoint(point.Edit)).toBe(true);
        expect(permission.getPoint(point.InsertRow)).toBe(false);
        expect(permission.getPoint(point.Copy)).toBe(true);
    });

    it('keeps the previous settings after a failed update and allows a retry', async () => {
        const { permission, point, points, injector } = setup();
        await permission.protect();
        await permission.setPoint(point.InsertRow, false);
        const rule = points.getRule(unitId, subUnitId);
        const auth = injector.get(IAuthzIoService);
        vi.spyOn(auth, 'update').mockRejectedValueOnce(new Error('offline'));
        await expect(permission.setPoint(point.Copy, false)).rejects.toThrow('offline');
        expect(permission.getPoint(point.Copy)).toBe(true);
        await permission.setPoint(point.Copy, false);
        expect(points.getRule(unitId, subUnitId)).toEqual(rule);
        expect(permission.getPoint(point.InsertRow)).toBe(false);
        expect(permission.getPoint(point.Copy)).toBe(false);
    });
});

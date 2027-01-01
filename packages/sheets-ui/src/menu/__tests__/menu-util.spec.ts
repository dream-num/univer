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

/**
 * Copyright 2023-present DreamNum Co., Ltd.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
    FOCUSING_COMMON_DRAWINGS,
    ICommandService,
    IContextService,
    IPermissionService,
    IUniverInstanceService,
    LocaleService,
    Univer,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import {
    EditStateEnum,
    IExclusiveRangeService,
    RangeProtectionPermissionEditPoint,
    RangeProtectionPermissionViewPoint,
    RangeProtectionRuleModel,
    RemoveSheetMutation,
    SetSelectionsOperation,
    SetWorksheetActiveOperation,
    SheetsSelectionsService,
    UniverSheetsPlugin,
    ViewStateEnum,
    WorkbookEditablePermission,
    WorkbookPermissionService,
    WorksheetEditPermission,
    WorksheetPermissionService,
    WorksheetProtectionRuleModel,
    WorksheetViewPermission,
} from '@univerjs/sheets';
import { CutCommand } from '@univerjs/ui';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { createCommandTestBed } from '../../commands/commands/__tests__/create-command-test-bed';
import {
    getCurrentExclusiveRangeInterest$,
    getCurrentRangeDisable$,
    getSheetCopyDisabled$,
    getWorkbookPermissionDisable$,
} from '../menu-util';

describe('getCurrentExclusiveRangeInterest$', () => {
    it('keeps writable tables enabled and protects report output across selection and sheet changes', () => {
        const univer = new Univer();
        try {
            univer.registerPlugin(UniverSheetsPlugin);
            univer.createUnit(UniverInstanceType.UNIVER_SHEET, { id: 'book', sheetOrder: ['sheet', 'other'], sheets: {
                sheet: { id: 'sheet', name: 'Sheet', rowCount: 20, columnCount: 20 },
                other: { id: 'other', name: 'Other', rowCount: 20, columnCount: 20 },
            } });
            const injector = univer.__getInjector();
            injector.get(LocaleService).setDirection('ltr');
            injector.get(IUniverInstanceService).focusUnit('book');
            const registry = injector.get(IExclusiveRangeService);
            const table = { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 };
            const report = { ...table, startColumn: 3, endColumn: 4 };
            registry.addExclusiveRange('book', 'sheet', 'table', [{ groupId: 'table', range: table }]);
            registry.addExclusiveRange('book', 'sheet', 'report', [{ groupId: 'report', range: report, readOnly: true }]);
            const commands = injector.get(ICommandService);
            const select = (range: typeof table, subUnitId = 'sheet') => commands.syncExecuteCommand(SetSelectionsOperation.id, {
                unitId: 'book',
                subUnitId,
                selections: [{ range, primary: null, style: null }],
            });
            select(table);
            let blocked = false;
            let reserved = false;
            const readOnly = injector.invoke((accessor) => getCurrentExclusiveRangeInterest$(accessor, undefined, true)).subscribe((state) => {
                blocked = state;
            });
            const all = injector.invoke((accessor) => getCurrentExclusiveRangeInterest$(accessor)).subscribe((state) => {
                reserved = state;
            });
            try {
                expect(blocked).toBe(false);
                expect(reserved).toBe(true);
                registry.addExclusiveRange('book', 'sheet', 'report', [{ groupId: 'overlay', range: table, readOnly: true }]);
                expect(blocked).toBe(true);
                registry.clearExclusiveRangesByGroupId('book', 'sheet', 'report', 'overlay');
                expect(blocked).toBe(false);
                select(report);
                expect(blocked).toBe(true);
                registry.clearExclusiveRanges('book', 'sheet', 'report');
                expect(blocked).toBe(false);
                registry.addExclusiveRange('book', 'sheet', 'report', [{ groupId: 'report', range: report, readOnly: true }]);
                expect(blocked).toBe(true);
                expect(injector.get(ICommandService).syncExecuteCommand(SetWorksheetActiveOperation.id, { unitId: 'book', subUnitId: 'other' })).toBe(true);
                select(report, 'other');
                expect(blocked).toBe(false);
                expect(reserved).toBe(false);
                registry.addExclusiveRange('book', 'sheet', 'report', [{ groupId: 'inactive', range: report, readOnly: true }]);
                expect(blocked).toBe(false);
                expect(injector.get(ICommandService).syncExecuteCommand(SetWorksheetActiveOperation.id, { unitId: 'book', subUnitId: 'sheet' })).toBe(true);
                expect(blocked).toBe(true);
            } finally {
                readOnly.unsubscribe();
                all.unsubscribe();
            }
        } finally {
            univer.dispose();
        }
    });
});

describe('getSheetCopyDisabled$', () => {
    it('checks both sheet and intersecting range permissions when both protections exist', async () => {
        const { univer, get, sheet } = createCommandTestBed();
        onTestFinished(() => univer.dispose());
        get(WorkbookPermissionService);
        get(WorksheetPermissionService);
        const unitId = sheet.getUnitId();
        const subUnitId = sheet.getActiveSheet().getSheetId();
        const range = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 };
        const permissions = get(IPermissionService);
        const sheetView = new WorksheetViewPermission(unitId, subUnitId);
        const rangeView = new RangeProtectionPermissionViewPoint(unitId, subUnitId, 'range');
        const rangeEdit = new RangeProtectionPermissionEditPoint(unitId, subUnitId, 'range');
        permissions.addPermissionPoint(rangeView);
        permissions.addPermissionPoint(rangeEdit);
        get(WorksheetProtectionRuleModel).fromObject({ [unitId]: [{
            unitId,
            subUnitId,
            permissionId: 'sheet',
            unitType: sheetView.type,
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.OnlyMe,
        }] });
        get(RangeProtectionRuleModel).addRule(unitId, subUnitId, {
            unitId,
            subUnitId,
            id: 'range',
            permissionId: 'range',
            ranges: [{ ...range, startColumn: 1 }],
            unitType: rangeView.type,
            viewState: ViewStateEnum.NoOneElseCanView,
            editState: EditStateEnum.OnlyMe,
        });
        get(SheetsSelectionsService).setSelections(unitId, subUnitId, [{ range, primary: null, style: null }]);
        const copy$ = getSheetCopyDisabled$(univer.__getInjector());
        const cut$ = getSheetCopyDisabled$(univer.__getInjector(), CutCommand.id);
        const disabled = () => Promise.all([firstValueFrom(copy$), firstValueFrom(cut$)]);

        permissions.updatePermissionPoint(rangeView.id, false);
        expect(await disabled()).toEqual([true, true]);
        permissions.updatePermissionPoint(rangeView.id, true);
        permissions.updatePermissionPoint(rangeEdit.id, false);
        expect(await disabled()).toEqual([false, true]);
        permissions.updatePermissionPoint(rangeEdit.id, true);
        expect(await disabled()).toEqual([false, false]);
        permissions.updatePermissionPoint(sheetView.id, false);
        expect(await disabled()).toEqual([true, true]);
    });
});

describe('getCurrentRangeDisable$', () => {
    it('resumes menu permissions on the next sheet when drawing focus clears during removal', async () => {
        const { univer, sheet: workbook, get } = createCommandTestBed();
        onTestFinished(() => univer.dispose());
        const removedSheet = workbook.getSheetByIndex(0)!;
        workbook.setActiveSheet(removedSheet);
        workbook.addWorksheet('remaining', 1, { id: 'remaining', name: 'Remaining' });
        get(WorkbookPermissionService);
        get(WorksheetPermissionService);
        const commands = get(ICommandService);
        commands.registerCommand(RemoveSheetMutation);
        const context = get(IContextService);
        context.setContextValue(FOCUSING_COMMON_DRAWINGS, true);
        // The chart sidebar clears focus before the menu receives the same sheet disposal event.
        const panel = workbook.sheetDisposed$.subscribe(() => context.setContextValue(FOCUSING_COMMON_DRAWINGS, false));
        onTestFinished(() => panel.unsubscribe());

        const disabled$ = getCurrentRangeDisable$(univer.__getInjector(), { worksheetTypes: [WorksheetEditPermission] });
        let disabled: boolean | undefined;
        const errors: unknown[] = [];
        const menu = disabled$.subscribe({
            next: (value) => { disabled = value; },
            error: (error) => errors.push(error),
        });
        onTestFinished(() => menu.unsubscribe());
        expect(disabled).toBe(true);

        commands.syncExecuteCommand(RemoveSheetMutation.id, {
            unitId: workbook.getUnitId(),
            subUnitId: removedSheet.getSheetId(),
        });
        expect(errors).toEqual([]);
        expect(await firstValueFrom(disabled$)).toBe(true);
        workbook.setActiveSheet(workbook.getSheetBySheetId('remaining')!);
        expect(disabled).toBe(false);
    });
});

describe('getWorkbookPermissionDisable$', () => {
    it('only checks the supplied workbook permission points', () => {
        const permission$ = new BehaviorSubject([{ value: true }]);
        const permissionService = { composePermission$: vi.fn(() => permission$) };
        const workbook$ = new BehaviorSubject({ getUnitId: () => 'unit-1' });
        const worksheetProtectionRuleModel = { getRule: vi.fn(() => ({ permissionId: 'permission-1' })) };
        const rangeProtectionRuleModel = { getSubunitRuleList: vi.fn(() => [{ permissionId: 'permission-1' }]) };
        const services = new Map<unknown, unknown>([
            [IUniverInstanceService, { getCurrentTypeOfUnit$: () => workbook$ }],
            [UserManagerService, { currentUser$: new BehaviorSubject(null) }],
            [IPermissionService, permissionService],
            [WorksheetProtectionRuleModel, worksheetProtectionRuleModel],
            [RangeProtectionRuleModel, rangeProtectionRuleModel],
        ]);
        const accessor = { get: (token: unknown) => services.get(token) } as never;

        const states: boolean[] = [];
        const subscription = getWorkbookPermissionDisable$(accessor, [WorkbookEditablePermission])
            .subscribe((state) => states.push(state));

        expect(states[states.length - 1]).toBe(false);
        expect(worksheetProtectionRuleModel.getRule).not.toHaveBeenCalled();
        expect(rangeProtectionRuleModel.getSubunitRuleList).not.toHaveBeenCalled();

        permission$.next([{ value: false }]);

        expect(states[states.length - 1]).toBe(true);
        subscription.unsubscribe();
    });
});

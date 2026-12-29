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

import type { ISelectionWithStyle } from '@univerjs/sheets';
import {
    FOCUSING_COMMON_DRAWINGS,
    ICommandService,
    IContextService,
    IPermissionService,
    IUniverInstanceService,
    UserManagerService,
} from '@univerjs/core';
import {
    EditStateEnum,
    IExclusiveRangeService,
    RangeProtectionPermissionEditPoint,
    RangeProtectionPermissionViewPoint,
    RangeProtectionRuleModel,
    RemoveSheetMutation,
    SheetsSelectionsService,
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
    it('uses the current sheet selections when the active sheet changes', () => {
        const worksheets = {
            regular: { getSheetId: () => 'regular-sheet' },
            exclusive: { getSheetId: () => 'exclusive-sheet' },
        };
        const activeSheet$ = new BehaviorSubject(worksheets.exclusive);
        const workbook = { activeSheet$ };
        const workbook$ = new BehaviorSubject(workbook);
        const selectionsBySheet: Record<string, ISelectionWithStyle[]> = {
            'regular-sheet': [createSelection('regular-sheet')],
            'exclusive-sheet': [createSelection('exclusive-sheet')],
        };
        const selectionMoveEnd$ = new BehaviorSubject(selectionsBySheet['exclusive-sheet']);
        const services = new Map<unknown, unknown>([
            [IUniverInstanceService, {
                getCurrentTypeOfUnit$: () => workbook$,
            }],
            [SheetsSelectionsService, {
                selectionMoveEnd$,
                getCurrentSelections: () => selectionsBySheet[activeSheet$.value.getSheetId()],
            }],
            [IExclusiveRangeService, {
                getInterestGroupId: (selections: ISelectionWithStyle[]) => selections[0].range.sheetId === 'exclusive-sheet'
                    ? ['pivot-table']
                    : [],
            }],
        ]);
        const accessor = { get: (token: unknown) => services.get(token) } as never;
        const states: boolean[] = [];
        const subscription = getCurrentExclusiveRangeInterest$(accessor).subscribe((state) => states.push(state));

        expect(states[states.length - 1]).toBe(true);

        activeSheet$.next(worksheets.regular);

        expect(states[states.length - 1]).toBe(false);
        subscription.unsubscribe();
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

function createSelection(sheetId: string): ISelectionWithStyle {
    return {
        range: {
            unitId: 'unit-1',
            sheetId,
            startRow: 0,
            endRow: 0,
            startColumn: 0,
            endColumn: 0,
        },
        primary: null,
    };
}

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

import type { IPermissionPoint, IRange } from '@univerjs/core';
import { CellValueType, ICommandService, IPermissionService, RANGE_TYPE } from '@univerjs/core';
import {
    DefinedNamesService,
    FormulaDataModel,
    IDefinedNamesService,
    IFunctionService,
    LexerTreeBuilder,
} from '@univerjs/engine-formula';
import { UnitObject } from '@univerjs/protocol';
import { describe, expect, it, onTestFinished } from 'vitest';
import { SplitDelimiterEnum } from '../../../basics/split-range-text';
import { createCommandTestBed } from '../../../commands/commands/__tests__/create-command-test-bed';
import { AddRangeProtectionCommand } from '../../../commands/commands/add-range-protection.command';
import { AddWorksheetMergeCommand } from '../../../commands/commands/add-worksheet-merge.command';
import { AddWorksheetProtectionCommand } from '../../../commands/commands/add-worksheet-protection.command';
import { CopySheetCommand } from '../../../commands/commands/copy-worksheet.command';
import { DeleteRangeProtectionCommand } from '../../../commands/commands/delete-range-protection.command';
import { DeleteWorksheetProtectionCommand } from '../../../commands/commands/delete-worksheet-protection.command';
import { InsertSheetCommand } from '../../../commands/commands/insert-sheet.command';
import { RemoveSheetCommand } from '../../../commands/commands/remove-sheet.command';
import { RemoveWorksheetMergeCommand } from '../../../commands/commands/remove-worksheet-merge.command';
import { ReorderRangeCommand } from '../../../commands/commands/reorder-range.command';
import { SetColHiddenCommand } from '../../../commands/commands/set-col-visible.command';
import { SetProtectionCommand } from '../../../commands/commands/set-protection.command';
import { SetRangeCustomMetadataCommand } from '../../../commands/commands/set-range-custom-metadata.command';
import { SetRangeValuesCommand } from '../../../commands/commands/set-range-values.command';
import { SetRowHiddenCommand } from '../../../commands/commands/set-row-visible.command';
import { SetTabColorCommand } from '../../../commands/commands/set-tab-color.command';
import { SetWorkbookCalculationSettingsCommand } from '../../../commands/commands/set-workbook-calculation-settings.command';
import { SetWorkbookNameCommand } from '../../../commands/commands/set-workbook-name.command';
import { SetWorksheetColumnCountCommand } from '../../../commands/commands/set-worksheet-column-count.command';
import { SetWorksheetDefaultStyleCommand } from '../../../commands/commands/set-worksheet-default-style.command';
import { SetWorksheetHideCommand } from '../../../commands/commands/set-worksheet-hide.command';
import { SetWorksheetPermissionPointsCommand } from '../../../commands/commands/set-worksheet-permission-points.command';
import { SetWorksheetRowCountCommand } from '../../../commands/commands/set-worksheet-row-count.command';
import { SplitTextToColumnsCommand } from '../../../commands/commands/split-text-to-columns.command';
import { ToggleCellCheckboxCommand } from '../../../commands/commands/toggle-checkbox.command';
import { AddRangeProtectionMutation } from '../../../commands/mutations/add-range-protection.mutation';
import { AddWorksheetMergeMutation } from '../../../commands/mutations/add-worksheet-merge.mutation';
import { AddWorksheetProtectionMutation } from '../../../commands/mutations/add-worksheet-protection.mutation';
import { DeleteRangeProtectionMutation } from '../../../commands/mutations/delete-range-protection.mutation';
import { DeleteWorksheetProtectionMutation } from '../../../commands/mutations/delete-worksheet-protection.mutation';
import { RemoveWorksheetMergeMutation } from '../../../commands/mutations/remove-worksheet-merge.mutation';
import { ReorderRangeMutation } from '../../../commands/mutations/reorder-range.mutation';
import { SetColHiddenMutation } from '../../../commands/mutations/set-col-visible.mutation';
import { SetRangeValuesMutation } from '../../../commands/mutations/set-range-values.mutation';
import { SetRowHiddenMutation } from '../../../commands/mutations/set-row-visible.mutation';
import { SetTabColorMutation } from '../../../commands/mutations/set-tab-color.mutation';
import { SetWorkbookNameMutation } from '../../../commands/mutations/set-workbook-name.mutation';
import { SetWorksheetProtectionMutation } from '../../../commands/mutations/set-worksheet-protection.mutation';
import { SetSelectionsOperation } from '../../../commands/operations/selection.operation';
import { EditStateEnum, RangeProtectionRuleModel, ViewStateEnum } from '../../../models/range-protection-rule.model';
import { AutoFillService, IAutoFillService } from '../../../services/auto-fill/auto-fill.service';
import { RangeProtectionPermissionDeleteProtectionPoint } from '../../../services/permission/permission-point/range/delete-protection';
import { RangeProtectionPermissionEditPoint } from '../../../services/permission/permission-point/range/edit';
import { WorkbookCopySheetPermission } from '../../../services/permission/permission-point/workbook/copy-sheet';
import { WorkbookCreateProtectPermission } from '../../../services/permission/permission-point/workbook/create-permission';
import { WorkbookCreateSheetPermission } from '../../../services/permission/permission-point/workbook/create-sheet';
import { WorkbookDeleteSheetPermission } from '../../../services/permission/permission-point/workbook/delete-sheet';
import { WorkbookEditablePermission } from '../../../services/permission/permission-point/workbook/editable';
import { WorkbookHideSheetPermission } from '../../../services/permission/permission-point/workbook/hide-sheet';
import { WorkbookInsertColumnPermission } from '../../../services/permission/permission-point/workbook/insert-column';
import { WorksheetDeleteProtectionPermission } from '../../../services/permission/permission-point/worksheet/delete-protection';
import { WorksheetEditPermission } from '../../../services/permission/permission-point/worksheet/edit';
import { WorksheetManageCollaboratorPermission } from '../../../services/permission/permission-point/worksheet/manage-collaborator';
import { WorksheetSetColumnStylePermission } from '../../../services/permission/permission-point/worksheet/set-column-style';
import { WorksheetSetRowStylePermission } from '../../../services/permission/permission-point/worksheet/set-row-style';
import { WorksheetSortPermission } from '../../../services/permission/permission-point/worksheet/sort';
import { WorksheetProtectionRuleModel } from '../../../services/permission/worksheet-permission/worksheet-permission-rule.model';
import { SheetsSelectionsService } from '../../../services/selections/selection.service';
import { INTERCEPTOR_POINT } from '../../../services/sheet-interceptor/interceptor-const';
import { SheetInterceptorService } from '../../../services/sheet-interceptor/sheet-interceptor.service';
import { SheetPermissionCheckController } from '../sheet-permission-check.controller';

describe('SheetPermissionCheckController sheet commands', () => {
    function createPermissionTestBed() {
        const testBed = createCommandTestBed(undefined, [
            [SheetPermissionCheckController],
            [IAutoFillService, { useClass: AutoFillService }],
            [LexerTreeBuilder],
            [FormulaDataModel],
            [IDefinedNamesService, { useClass: DefinedNamesService }],
            [IFunctionService, { useValue: {} as never }],
        ]);
        testBed.get(SheetPermissionCheckController);
        return testBed;
    }

    function setPoint(permissionService: IPermissionService, point: IPermissionPoint, value: boolean) {
        if (!permissionService.getPermissionPoint(point.id)) {
            permissionService.addPermissionPoint(point);
        }
        permissionService.updatePermissionPoint(point.id, value);
    }

    it('blocks sheet commands when their workbook permission point is false', async () => {
        const testBed = createPermissionTestBed();

        const commandService = testBed.get(ICommandService);
        const permissionService = testBed.get(IPermissionService);
        const unitId = testBed.sheet.getUnitId();
        const subUnitId = testBed.sheet.getActiveSheet().getSheetId();

        [SetTabColorCommand, SetWorksheetHideCommand, InsertSheetCommand, RemoveSheetCommand, CopySheetCommand, SetTabColorMutation]
            .forEach((command) => commandService.registerCommand(command));

        const cases = [
            { commandId: SetTabColorCommand.id, permission: new WorkbookEditablePermission(unitId), params: { value: '#ff0000' } },
            { commandId: SetWorksheetHideCommand.id, permission: new WorkbookHideSheetPermission(unitId), params: {} },
            { commandId: InsertSheetCommand.id, permission: new WorkbookCreateSheetPermission(unitId), params: {} },
            { commandId: RemoveSheetCommand.id, permission: new WorkbookDeleteSheetPermission(unitId), params: {} },
            { commandId: CopySheetCommand.id, permission: new WorkbookCopySheetPermission(unitId), params: {} },
        ];

        try {
            for (const { commandId, permission, params } of cases) {
                permissionService.updatePermissionPoint(permission.id, false);

                await expect(commandService.executeCommand(commandId, { unitId, subUnitId, ...params })).resolves.toBe(false);

                permissionService.updatePermissionPoint(permission.id, true);
            }

            await expect(commandService.executeCommand(SetTabColorCommand.id, {
                unitId,
                subUnitId,
                value: '#123456',
            })).resolves.toBe(true);
            expect(testBed.sheet.getActiveSheet().getTabColor()).toBe('#123456');
        } finally {
            testBed.univer.dispose();
        }
    });

    it('blocks hiding rows and columns while row or column style permission is false', async () => {
        const testBed = createPermissionTestBed();

        const commandService = testBed.get(ICommandService);
        const permissionService = testBed.get(IPermissionService);
        const unitId = testBed.sheet.getUnitId();
        const worksheet = testBed.sheet.getActiveSheet();
        const subUnitId = worksheet.getSheetId();

        [
            SetRowHiddenCommand,
            SetRowHiddenMutation,
            SetColHiddenCommand,
            SetColHiddenMutation,
            SetSelectionsOperation,
        ].forEach((command) => commandService.registerCommand(command));

        const rowRange: IRange = { startRow: 1, endRow: 1, startColumn: Number.NaN, endColumn: Number.NaN, rangeType: RANGE_TYPE.ROW };
        const colRange: IRange = { startRow: Number.NaN, endRow: Number.NaN, startColumn: 1, endColumn: 1, rangeType: RANGE_TYPE.COLUMN };

        try {
            const rowStylePoint = new WorksheetSetRowStylePermission(unitId, subUnitId);
            permissionService.updatePermissionPoint(rowStylePoint.id, false);

            await expect(commandService.executeCommand(SetRowHiddenCommand.id, { unitId, subUnitId, ranges: [rowRange] })).resolves.toBe(false);
            expect(worksheet.getRowVisible(1)).toBe(true);

            const selectionManager = testBed.get(SheetsSelectionsService);
            selectionManager.addSelections([{ range: rowRange, primary: null, style: null }]);
            await expect(commandService.executeCommand(SetRowHiddenCommand.id)).resolves.toBe(false);
            expect(worksheet.getRowVisible(1)).toBe(true);

            permissionService.updatePermissionPoint(rowStylePoint.id, true);
            await expect(commandService.executeCommand(SetRowHiddenCommand.id)).resolves.toBe(true);
            expect(worksheet.getRowVisible(1)).toBe(false);

            const colStylePoint = new WorksheetSetColumnStylePermission(unitId, subUnitId);
            permissionService.updatePermissionPoint(colStylePoint.id, false);

            await expect(commandService.executeCommand(SetColHiddenCommand.id, { unitId, subUnitId, ranges: [colRange] })).resolves.toBe(false);
            expect(worksheet.getColVisible(1)).toBe(true);

            permissionService.updatePermissionPoint(colStylePoint.id, true);
            await expect(commandService.executeCommand(SetColHiddenCommand.id, { unitId, subUnitId, ranges: [colRange] })).resolves.toBe(true);
            expect(worksheet.getColVisible(1)).toBe(false);
        } finally {
            testBed.univer.dispose();
        }
    });

    it('blocks hiding a row that overlaps a protected range in another column', async () => {
        const testBed = createPermissionTestBed();
        const commandService = testBed.get(ICommandService);
        const permissionService = testBed.get(IPermissionService);
        const ruleModel = testBed.get(RangeProtectionRuleModel);
        const unitId = testBed.sheet.getUnitId();
        const worksheet = testBed.sheet.getActiveSheet();
        const subUnitId = worksheet.getSheetId();

        [
            SetRowHiddenCommand,
            SetRowHiddenMutation,
            SetSelectionsOperation,
        ].forEach((command) => commandService.registerCommand(command));

        ruleModel.addRule(unitId, subUnitId, {
            id: 'protected-row',
            unitId,
            subUnitId,
            permissionId: 'row-permission',
            unitType: UnitObject.SelectRange,
            ranges: [{ startRow: 1, endRow: 1, startColumn: 1, endColumn: 1 }],
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.OnlyMe,
        });
        const editPoint = new RangeProtectionPermissionEditPoint(unitId, subUnitId, 'row-permission');
        if (!permissionService.getPermissionPoint(editPoint.id)) {
            permissionService.addPermissionPoint(editPoint);
        }
        permissionService.updatePermissionPoint(editPoint.id, false);

        try {
            await expect(commandService.executeCommand(SetRowHiddenCommand.id, {
                unitId,
                subUnitId,
                ranges: [{ startRow: 1, endRow: 1, startColumn: 0, endColumn: 0, rangeType: RANGE_TYPE.ROW }],
            })).resolves.toBe(false);
            expect(worksheet.getRowVisible(1)).toBe(true);
        } finally {
            testBed.univer.dispose();
        }
    });

    it('blocks merge and unmerge when the worksheet or the protected range denies editing', async () => {
        const testBed = createPermissionTestBed();
        const commandService = testBed.get(ICommandService);
        const permissionService = testBed.get(IPermissionService);
        const ruleModel = testBed.get(RangeProtectionRuleModel);
        const unitId = testBed.sheet.getUnitId();
        const worksheet = testBed.sheet.getActiveSheet();
        const subUnitId = worksheet.getSheetId();
        const range: IRange = { startRow: 2, endRow: 2, startColumn: 0, endColumn: 1 };

        [
            AddWorksheetMergeCommand,
            RemoveWorksheetMergeCommand,
            AddWorksheetMergeMutation,
            RemoveWorksheetMergeMutation,
            SetRangeValuesMutation,
            SetSelectionsOperation,
        ].forEach((command) => commandService.registerCommand(command));

        try {
            const editPoint = new WorksheetEditPermission(unitId, subUnitId);
            setPoint(permissionService, editPoint, false);

            await expect(commandService.executeCommand(AddWorksheetMergeCommand.id, {
                unitId,
                subUnitId,
                selections: [range],
            })).resolves.toBe(false);
            expect(worksheet.getMergeData()).toHaveLength(0);

            setPoint(permissionService, editPoint, true);
            await expect(commandService.executeCommand(AddWorksheetMergeCommand.id, {
                unitId,
                subUnitId,
                selections: [range],
            })).resolves.toBe(true);
            expect(worksheet.getMergeData()).toHaveLength(1);

            ruleModel.addRule(unitId, subUnitId, {
                id: 'merge-protection',
                unitId,
                subUnitId,
                permissionId: 'merge-permission',
                unitType: UnitObject.SelectRange,
                ranges: [range],
                viewState: ViewStateEnum.OthersCanView,
                editState: EditStateEnum.OnlyMe,
            });
            const rangeEditPoint = new RangeProtectionPermissionEditPoint(unitId, subUnitId, 'merge-permission');
            setPoint(permissionService, rangeEditPoint, false);

            await expect(commandService.syncExecuteCommand(RemoveWorksheetMergeCommand.id, {
                unitId,
                subUnitId,
                ranges: [range],
            })).toBe(false);
            expect(worksheet.getMergeData()).toHaveLength(1);

            setPoint(permissionService, rangeEditPoint, true);
            await expect(commandService.syncExecuteCommand(RemoveWorksheetMergeCommand.id, {
                unitId,
                subUnitId,
                ranges: [range],
            })).toBe(true);
            expect(worksheet.getMergeData()).toHaveLength(0);
        } finally {
            testBed.univer.dispose();
        }
    });

    it('blocks reordering a range when the sort permission is denied', async () => {
        const testBed = createPermissionTestBed();
        const commandService = testBed.get(ICommandService);
        const permissionService = testBed.get(IPermissionService);
        const unitId = testBed.sheet.getUnitId();
        const subUnitId = testBed.sheet.getActiveSheet().getSheetId();
        const range: IRange = { startRow: 0, endRow: 1, startColumn: 0, endColumn: 0 };
        const order = { 0: 1, 1: 0 };

        [
            ReorderRangeCommand,
            ReorderRangeMutation,
        ].forEach((command) => commandService.registerCommand(command));

        try {
            const sortPoint = new WorksheetSortPermission(unitId, subUnitId);
            setPoint(permissionService, sortPoint, false);

            await expect(commandService.executeCommand(ReorderRangeCommand.id, {
                unitId,
                subUnitId,
                range,
                order,
            })).resolves.toBe(false);

            setPoint(permissionService, sortPoint, true);
            await expect(commandService.executeCommand(ReorderRangeCommand.id, {
                unitId,
                subUnitId,
                range,
                order,
            })).resolves.toBe(true);
        } finally {
            testBed.univer.dispose();
        }
    });

    it('blocks renaming the workbook when the workbook edit permission is denied', () => {
        const testBed = createPermissionTestBed();
        const commandService = testBed.get(ICommandService);
        const permissionService = testBed.get(IPermissionService);
        const unitId = testBed.sheet.getUnitId();

        [
            SetWorkbookNameCommand,
            SetWorkbookNameMutation,
        ].forEach((command) => commandService.registerCommand(command));

        try {
            const editablePoint = new WorkbookEditablePermission(unitId);
            setPoint(permissionService, editablePoint, false);

            expect(commandService.syncExecuteCommand(SetWorkbookNameCommand.id, {
                unitId,
                name: 'blocked',
            })).toBe(false);
            expect(testBed.sheet.name).not.toBe('blocked');

            setPoint(permissionService, editablePoint, true);
            expect(commandService.syncExecuteCommand(SetWorkbookNameCommand.id, {
                unitId,
                name: 'renamed',
            })).toBe(true);
            expect(testBed.sheet.name).toBe('renamed');
        } finally {
            testBed.univer.dispose();
        }
    });

    it('blocks protection commands without their protection permission points', async () => {
        const testBed = createPermissionTestBed();
        const commandService = testBed.get(ICommandService);
        const permissionService = testBed.get(IPermissionService);
        const worksheetRuleModel = testBed.get(WorksheetProtectionRuleModel);
        const unitId = testBed.sheet.getUnitId();
        const subUnitId = testBed.sheet.getActiveSheet().getSheetId();
        const worksheetRule = {
            permissionId: 'sheet-protection',
            unitType: UnitObject.Worksheet,
            unitId,
            subUnitId,
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.OnlyMe,
        };
        const rangeRule = {
            id: 'range-rule',
            permissionId: 'range-protection',
            unitType: UnitObject.SelectRange,
            unitId,
            subUnitId,
            ranges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.OnlyMe,
        };

        [
            AddWorksheetProtectionCommand,
            AddWorksheetProtectionMutation,
            AddRangeProtectionCommand,
            AddRangeProtectionMutation,
            SetProtectionCommand,
            SetWorksheetProtectionMutation,
            DeleteWorksheetProtectionCommand,
            DeleteWorksheetProtectionMutation,
            DeleteRangeProtectionCommand,
            DeleteRangeProtectionMutation,
        ].forEach((command) => commandService.registerCommand(command));

        try {
            const createProtectPoint = new WorkbookCreateProtectPermission(unitId);
            setPoint(permissionService, createProtectPoint, false);

            await expect(commandService.executeCommand(AddWorksheetProtectionCommand.id, {
                unitId,
                rule: worksheetRule,
            })).resolves.toBe(false);
            await expect(commandService.executeCommand(AddRangeProtectionCommand.id, {
                permissionId: rangeRule.permissionId,
                rule: rangeRule,
            })).resolves.toBe(false);

            setPoint(permissionService, createProtectPoint, true);
            await expect(commandService.executeCommand(AddWorksheetProtectionCommand.id, {
                unitId,
                rule: worksheetRule,
            })).resolves.toBe(true);
            expect(worksheetRuleModel.getRule(unitId, subUnitId)).toBeDefined();

            const manageCollaboratorPoint = new WorksheetManageCollaboratorPermission(unitId, subUnitId);
            setPoint(permissionService, manageCollaboratorPoint, false);
            await expect(commandService.executeCommand(SetProtectionCommand.id, {
                rule: { ...worksheetRule, id: 'sheet-protection-next', ranges: [] },
                oldRule: { ...worksheetRule, id: 'sheet-protection', ranges: [] },
            })).resolves.toBe(false);

            setPoint(permissionService, manageCollaboratorPoint, true);
            await expect(commandService.executeCommand(SetProtectionCommand.id, {
                rule: { ...worksheetRule, id: 'sheet-protection-next', ranges: [] },
                oldRule: { ...worksheetRule, id: 'sheet-protection', ranges: [] },
            })).resolves.toBe(true);

            const deleteProtectionPoint = new WorksheetDeleteProtectionPermission(unitId, subUnitId);
            setPoint(permissionService, deleteProtectionPoint, false);
            await expect(commandService.executeCommand(DeleteWorksheetProtectionCommand.id, {
                unitId,
                subUnitId,
                rule: worksheetRule,
            })).resolves.toBe(false);

            setPoint(permissionService, deleteProtectionPoint, true);
            await expect(commandService.executeCommand(DeleteWorksheetProtectionCommand.id, {
                unitId,
                subUnitId,
                rule: worksheetRule,
            })).resolves.toBe(true);

            testBed.get(RangeProtectionRuleModel).addRule(unitId, subUnitId, rangeRule);
            const deleteRangeProtectionPoint = new RangeProtectionPermissionDeleteProtectionPoint(unitId, subUnitId, rangeRule.permissionId);
            setPoint(permissionService, deleteRangeProtectionPoint, false);
            await expect(commandService.executeCommand(DeleteRangeProtectionCommand.id, {
                unitId,
                subUnitId,
                rule: rangeRule,
            })).resolves.toBe(false);

            setPoint(permissionService, deleteRangeProtectionPoint, true);
            await expect(commandService.executeCommand(DeleteRangeProtectionCommand.id, {
                unitId,
                subUnitId,
                rule: rangeRule,
            })).resolves.toBe(true);
        } finally {
            testBed.univer.dispose();
        }
    });

    it('returns false for a multi-column split with permission checking enabled', async () => {
        const testBed = createPermissionTestBed();
        const commandService = testBed.get(ICommandService);
        commandService.registerCommand(SplitTextToColumnsCommand);

        await expect(commandService.executeCommand(SplitTextToColumnsCommand.id, {
            unitId: testBed.sheet.getUnitId(),
            subUnitId: testBed.sheet.getActiveSheet().getSheetId(),
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 },
            delimiter: SplitDelimiterEnum.Comma,
        })).resolves.toBe(false);
    });

    it.each([
        { protectedColumn: 3, allowed: false },
        { protectedColumn: 4, allowed: true },
    ])('checks the split destination at row 5 with protection at column $protectedColumn', async ({ protectedColumn, allowed }) => {
        const testBed = createPermissionTestBed();
        const commandService = testBed.get(ICommandService);
        const permissionService = testBed.get(IPermissionService);
        const unitId = testBed.sheet.getUnitId();
        const subUnitId = testBed.sheet.getActiveSheet().getSheetId();
        const worksheet = testBed.sheet.getActiveSheet();
        worksheet.getCellMatrix().setValue(4, 1, { v: 'a,b,c' });

        testBed.get(RangeProtectionRuleModel).addRule(unitId, subUnitId, {
            id: 'split-protected',
            permissionId: 'split-protected',
            ranges: [{ startRow: 4, endRow: 4, startColumn: protectedColumn, endColumn: protectedColumn }],
            unitType: UnitObject.Worksheet,
            unitId,
            subUnitId,
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.OnlyMe,
        });
        setPoint(permissionService, new RangeProtectionPermissionEditPoint(unitId, subUnitId, 'split-protected'), false);
        commandService.registerCommand(SplitTextToColumnsCommand);
        commandService.registerCommand(SetRangeValuesMutation);

        await expect(commandService.executeCommand(SplitTextToColumnsCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 4, endRow: 4, startColumn: 1, endColumn: 1 },
            delimiter: SplitDelimiterEnum.Comma,
        })).resolves.toBe(allowed);
        expect(worksheet.getCellRaw(4, 3)?.v).toBe(allowed ? 'c' : undefined);
    });

    it.each([
        { protectedRow: 4, allowed: true },
        { protectedRow: 5, allowed: false },
    ])('checks only the rows written by a split with protection at row index $protectedRow', async ({ protectedRow, allowed }) => {
        const testBed = createPermissionTestBed();
        onTestFinished(() => testBed.univer.dispose());
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getActiveSheet();
        const unitId = testBed.sheet.getUnitId();
        const subUnitId = worksheet.getSheetId();
        worksheet.getCellMatrix().setValue(2, 1, { v: 'a,b' });
        worksheet.getCellMatrix().setValue(4, 1, { v: 123 });
        worksheet.getCellMatrix().setValue(4, 2, { v: 'protected text' });
        worksheet.getCellMatrix().setValue(5, 1, { v: 'c,d' });

        const permissionId = 'split-protected';
        testBed.get(RangeProtectionRuleModel).addRule(unitId, subUnitId, {
            id: permissionId,
            permissionId,
            ranges: [{ startRow: protectedRow, endRow: protectedRow, startColumn: 2, endColumn: 2 }],
            unitType: UnitObject.Worksheet,
            unitId,
            subUnitId,
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.OnlyMe,
        });
        setPoint(testBed.get(IPermissionService), new RangeProtectionPermissionEditPoint(unitId, subUnitId, permissionId), false);
        commandService.registerCommand(SplitTextToColumnsCommand);
        commandService.registerCommand(SetRangeValuesMutation);

        await expect(commandService.executeCommand(SplitTextToColumnsCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 2, endRow: 5, startColumn: 1, endColumn: 1 },
            delimiter: SplitDelimiterEnum.Comma,
        })).resolves.toBe(allowed);
        expect(worksheet.getCellRaw(2, 1)?.v).toBe(allowed ? 'a' : 'a,b');
        expect(worksheet.getCellRaw(2, 2)?.v).toBe(allowed ? 'b' : undefined);
        expect(worksheet.getCellRaw(4, 1)?.v).toBe(123);
        expect(worksheet.getCellRaw(4, 2)?.v).toBe('protected text');
        expect(worksheet.getCellRaw(5, 1)?.v).toBe(allowed ? 'c' : 'c,d');
        expect(worksheet.getCellRaw(5, 2)?.v).toBe(allowed ? 'd' : undefined);
    });

    it('does not report a permission error for a protected range without text to split', async () => {
        const testBed = createPermissionTestBed();
        const errors: string[] = [];
        const subscription = testBed.get(SheetPermissionCheckController).triggerPermissionUIEvent$.subscribe((error) => errors.push(error));
        onTestFinished(() => {
            subscription.unsubscribe();
            testBed.univer.dispose();
        });
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getActiveSheet();
        const unitId = testBed.sheet.getUnitId();
        const subUnitId = worksheet.getSheetId();
        const range = { startRow: 2, endRow: 3, startColumn: 1, endColumn: 1 };
        worksheet.getCellMatrix().setValue(2, 1, { v: 123 });

        const permissionId = 'split-protected';
        testBed.get(RangeProtectionRuleModel).addRule(unitId, subUnitId, {
            id: permissionId,
            permissionId,
            ranges: [range],
            unitType: UnitObject.Worksheet,
            unitId,
            subUnitId,
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.OnlyMe,
        });
        setPoint(testBed.get(IPermissionService), new RangeProtectionPermissionEditPoint(unitId, subUnitId, permissionId), false);
        commandService.registerCommand(SplitTextToColumnsCommand);

        await expect(commandService.executeCommand(SplitTextToColumnsCommand.id, {
            unitId,
            subUnitId,
            range,
            delimiter: SplitDelimiterEnum.Comma,
        })).resolves.toBe(false);
        expect(errors).toEqual([]);
        expect(worksheet.getCellRaw(2, 1)?.v).toBe(123);
    });

    it('does not report a permission error for protected delimiter-free text', async () => {
        const testBed = createPermissionTestBed();
        const errors: string[] = [];
        const subscription = testBed.get(SheetPermissionCheckController).triggerPermissionUIEvent$.subscribe((error) => errors.push(error));
        onTestFinished(() => {
            subscription.unsubscribe();
            testBed.univer.dispose();
        });
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getActiveSheet();
        const unitId = testBed.sheet.getUnitId();
        const subUnitId = worksheet.getSheetId();
        const range = { startRow: 4, endRow: 4, startColumn: 1, endColumn: 1 };
        worksheet.getCellMatrix().setValue(4, 1, { v: 'North' });

        const permissionId = 'split-protected';
        testBed.get(RangeProtectionRuleModel).addRule(unitId, subUnitId, {
            id: permissionId,
            permissionId,
            ranges: [range],
            unitType: UnitObject.Worksheet,
            unitId,
            subUnitId,
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.OnlyMe,
        });
        setPoint(testBed.get(IPermissionService), new RangeProtectionPermissionEditPoint(unitId, subUnitId, permissionId), false);
        commandService.registerCommand(SplitTextToColumnsCommand);
        commandService.registerCommand(SetRangeValuesMutation);

        await expect(commandService.executeCommand(SplitTextToColumnsCommand.id, {
            unitId,
            subUnitId,
            range,
            delimiter: SplitDelimiterEnum.Comma,
        })).resolves.toBe(false);
        expect(errors).toEqual([]);
        expect(worksheet.getCellRaw(4, 1)?.v).toBe('North');
    });

    it.each([
        { protectedColumn: 1, allowed: true },
        { protectedColumn: 2, allowed: false },
    ])('skips a single-field source column during permission checks (protected column $protectedColumn)', async ({ protectedColumn, allowed }) => {
        const testBed = createPermissionTestBed();
        onTestFinished(() => testBed.univer.dispose());
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getActiveSheet();
        const unitId = testBed.sheet.getUnitId();
        const subUnitId = worksheet.getSheetId();
        worksheet.getCellMatrix().setValue(4, 1, { v: 'North' });
        worksheet.getCellMatrix().setValue(4, 2, { v: 'old' });
        worksheet.getCellMatrix().setValue(5, 1, { v: 'East,West' });

        const permissionId = 'split-protected';
        testBed.get(RangeProtectionRuleModel).addRule(unitId, subUnitId, {
            id: permissionId,
            permissionId,
            ranges: [{ startRow: 4, endRow: 4, startColumn: protectedColumn, endColumn: protectedColumn }],
            unitType: UnitObject.Worksheet,
            unitId,
            subUnitId,
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.OnlyMe,
        });
        setPoint(testBed.get(IPermissionService), new RangeProtectionPermissionEditPoint(unitId, subUnitId, permissionId), false);
        commandService.registerCommand(SplitTextToColumnsCommand);
        commandService.registerCommand(SetRangeValuesMutation);

        await expect(commandService.executeCommand(SplitTextToColumnsCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 4, endRow: 5, startColumn: 1, endColumn: 1 },
            delimiter: SplitDelimiterEnum.Comma,
        })).resolves.toBe(allowed);
        expect(worksheet.getCellRaw(4, 1)?.v).toBe('North');
        expect(worksheet.getCellRaw(4, 2)?.v).toBe(allowed ? undefined : 'old');
        expect(worksheet.getCellRaw(5, 1)?.v).toBe(allowed ? 'East' : 'East,West');
        expect(worksheet.getCellRaw(5, 2)?.v).toBe(allowed ? 'West' : undefined);
    });

    it('uses semantic cell values for SplitTextToColumnsCommand permission checks under display-only formatting', async () => {
        const testBed = createPermissionTestBed();
        const disposable = testBed.get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            displayOnly: true,
            handler: (cell, _pos, next) => (cell?.v === 1234 ? next({ ...cell, v: '1,234' }) : next(cell)),
        });
        onTestFinished(() => {
            disposable.dispose();
            testBed.univer.dispose();
        });
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getActiveSheet();
        const unitId = testBed.sheet.getUnitId();
        const subUnitId = worksheet.getSheetId();
        worksheet.getCellMatrix().setValue(4, 1, { f: '=1200+34', v: 1234, t: CellValueType.NUMBER });
        worksheet.getCellMatrix().setValue(4, 2, { v: 'KEEP', t: CellValueType.STRING });
        worksheet.getCellMatrix().setValue(5, 1, { v: 'East,West', t: CellValueType.STRING });

        const permissionId = 'split-protected';
        testBed.get(RangeProtectionRuleModel).addRule(unitId, subUnitId, {
            id: permissionId,
            permissionId,
            ranges: [{ startRow: 4, endRow: 4, startColumn: 1, endColumn: 2 }],
            unitType: UnitObject.Worksheet,
            unitId,
            subUnitId,
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.OnlyMe,
        });
        setPoint(testBed.get(IPermissionService), new RangeProtectionPermissionEditPoint(unitId, subUnitId, permissionId), false);
        commandService.registerCommand(SplitTextToColumnsCommand);
        commandService.registerCommand(SetRangeValuesMutation);

        await expect(commandService.executeCommand(SplitTextToColumnsCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 4, endRow: 5, startColumn: 1, endColumn: 1 },
            delimiter: SplitDelimiterEnum.Comma,
        })).resolves.toBe(true);
        expect(worksheet.getCellRaw(4, 1)).toEqual({ f: '=1200+34', v: 1234, t: CellValueType.NUMBER });
        expect(worksheet.getCellRaw(4, 2)?.v).toBe('KEEP');
        expect(worksheet.getCellRaw(5, 1)?.v).toBe('East');
        expect(worksheet.getCellRaw(5, 2)?.v).toBe('West');
    });

    it('requires workbook insert-column permission when splitting adds columns', async () => {
        const testBed = createPermissionTestBed();
        const commandService = testBed.get(ICommandService);
        const permissionService = testBed.get(IPermissionService);
        const unitId = testBed.sheet.getUnitId();
        const subUnitId = testBed.sheet.getActiveSheet().getSheetId();
        const worksheet = testBed.sheet.getActiveSheet();
        const lastColumn = worksheet.getColumnCount() - 1;
        worksheet.getCellMatrix().setValue(0, lastColumn, { v: 'a,b,c' });
        setPoint(permissionService, new WorkbookInsertColumnPermission(unitId), false);
        commandService.registerCommand(SplitTextToColumnsCommand);

        await expect(commandService.executeCommand(SplitTextToColumnsCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 0, endRow: 0, startColumn: lastColumn, endColumn: lastColumn },
            delimiter: SplitDelimiterEnum.Comma,
        })).resolves.toBe(false);
    });

    it('checks SplitTextToColumnsCommand destinations without Array.prototype.at', async () => {
        const testBed = createPermissionTestBed();
        const descriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'at');
        onTestFinished(() => {
            if (descriptor) {
                Reflect.defineProperty(Array.prototype, 'at', descriptor);
            }
            testBed.univer.dispose();
        });

        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getActiveSheet();
        const unitId = testBed.sheet.getUnitId();
        const subUnitId = worksheet.getSheetId();
        worksheet.getCellMatrix().setValue(0, 0, { v: 'a,b' });
        worksheet.getCellMatrix().setValue(1, 0, { v: 'c,d' });
        worksheet.getCellMatrix().setValue(2, 0, { v: 123 });
        worksheet.getCellMatrix().setValue(3, 0, { v: 'e,f' });
        commandService.registerCommand(SplitTextToColumnsCommand);
        commandService.registerCommand(SetRangeValuesMutation);

        delete (Array.prototype as { at?: unknown }).at;
        await expect(commandService.executeCommand(SplitTextToColumnsCommand.id, {
            unitId,
            subUnitId,
            range: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 0 },
            delimiter: SplitDelimiterEnum.Comma,
        })).resolves.toBe(true);
        expect(worksheet.getCellRaw(0, 1)?.v).toBe('b');
        expect(worksheet.getCellRaw(1, 1)?.v).toBe('d');
        expect(worksheet.getCellRaw(2, 0)?.v).toBe(123);
        expect(worksheet.getCellRaw(3, 1)?.v).toBe('f');
    });

    it('blocks API-only commands that bypass the menu gates', async () => {
        const testBed = createPermissionTestBed();

        const commandService = testBed.get(ICommandService);
        const permissionService = testBed.get(IPermissionService);
        const unitId = testBed.sheet.getUnitId();
        const subUnitId = testBed.sheet.getActiveSheet().getSheetId();
        const range = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 };

        [
            ToggleCellCheckboxCommand,
            SplitTextToColumnsCommand,
            SetWorksheetRowCountCommand,
            SetWorksheetColumnCountCommand,
            SetWorksheetDefaultStyleCommand,
            SetRangeCustomMetadataCommand,
            SetWorkbookCalculationSettingsCommand,
            SetWorksheetPermissionPointsCommand,
        ].forEach((command) => commandService.registerCommand(command));

        setPoint(permissionService, new WorkbookEditablePermission(unitId), false);
        setPoint(permissionService, new WorkbookCreateProtectPermission(unitId), false);

        const cases = [
            { commandId: ToggleCellCheckboxCommand.id, params: { unitId, subUnitId, row: 0, col: 0, paragraphIndex: 0 } },
            { commandId: SplitTextToColumnsCommand.id, params: { unitId, subUnitId, range } },
            { commandId: SetWorksheetRowCountCommand.id, params: { unitId, subUnitId, rowCount: 120 } },
            { commandId: SetWorksheetColumnCountCommand.id, params: { unitId, subUnitId, columnCount: 40 } },
            { commandId: SetWorksheetDefaultStyleCommand.id, params: { unitId, subUnitId, style: {} } },
            { commandId: SetRangeCustomMetadataCommand.id, params: { unitId, subUnitId, range, customMetadata: { custom: {} } } },
            { commandId: SetWorkbookCalculationSettingsCommand.id, params: { unitId, settings: {} } },
            { commandId: SetWorksheetPermissionPointsCommand.id, params: { rule: { unitId, subUnitId } } },
        ];

        for (const { commandId, params } of cases) {
            await expect(commandService.executeCommand(commandId, params as never)).resolves.toBe(false);
        }
    });

    it('blocks writing a formula into a range protected from editing', async () => {
        const testBed = createPermissionTestBed();
        onTestFinished(() => testBed.univer.dispose());
        const commandService = testBed.get(ICommandService);
        const permissionService = testBed.get(IPermissionService);
        const unitId = testBed.sheet.getUnitId();
        const worksheet = testBed.sheet.getActiveSheet();
        const subUnitId = worksheet.getSheetId();
        const range: IRange = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 };

        [SetRangeValuesCommand, SetRangeValuesMutation].forEach((command) => commandService.registerCommand(command));

        testBed.get(RangeProtectionRuleModel).addRule(unitId, subUnitId, {
            id: 'formula-protected',
            permissionId: 'formula-protected',
            ranges: [range],
            unitType: UnitObject.SelectRange,
            unitId,
            subUnitId,
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.OnlyMe,
        });
        const editPoint = new RangeProtectionPermissionEditPoint(unitId, subUnitId, 'formula-protected');
        setPoint(permissionService, editPoint, false);

        await expect(commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId,
            subUnitId,
            range,
            value: { v: 5 },
        })).resolves.toBe(false);
        await expect(commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId,
            subUnitId,
            range,
            value: { f: '=1+1' },
        })).resolves.toBe(false);
        expect(worksheet.getCellRaw(0, 0)?.v).toBe('A1');
        expect(worksheet.getCellRaw(0, 0)?.f).toBeUndefined();

        setPoint(permissionService, editPoint, true);
        await expect(commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId,
            subUnitId,
            range,
            value: { f: '=1+1' },
        })).resolves.toBe(true);
        expect(worksheet.getCellRaw(0, 0)?.f).toBe('=1+1');
    });
});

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

import type { IAccessor } from '@univerjs/core';
import { ICommandService, IPermissionService, LocaleService, LocaleType } from '@univerjs/core';
import {
    AutoFillService,
    EditStateEnum,
    IAutoFillService,
    RangeProtectionPermissionViewPoint,
    RangeProtectionRuleModel,
    SheetPermissionCheckController,
    SheetsSelectionsService,
    ViewStateEnum,
    WorksheetCopyPermission,
    WorksheetViewPermission,
} from '@univerjs/sheets';
import {
    IMarkSelectionService,
    ISheetClipboardService,
    MarkSelectionService,
    PREDEFINED_HOOK_NAME_PASTE,
    SheetClipboardService,
    SheetPasteCommand,
} from '@univerjs/sheets-ui';
import enUS from '@univerjs/sheets-ui/locale/en-US';
import {
    DesktopNotificationService,
    IClipboardInterfaceService,
    INotificationService,
    IPlatformService,
    IUIPartsService,
    PlatformService,
    UIPartsService,
} from '@univerjs/ui';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { createCommandTestBed } from '../../../controllers/__tests__/create-command-test-bed';
import { FormulaClipboardController } from '../../../controllers/formula-clipboard.controller';
import { SheetCopyFormulaOnlyCommand, SheetOnlyPasteFormulaCommand } from '../formula-clipboard.command';

describe('formula clipboard commands', () => {
    it('requires both copy and visibility permissions before copying a formula', async () => {
        const write = vi.fn(async (_text: string) => {});
        const { univer, get, sheet } = createCommandTestBed(undefined, [
            [SheetPermissionCheckController],
            [IAutoFillService, { useClass: AutoFillService }],
            [ISheetClipboardService, { useClass: SheetClipboardService }],
            [IMarkSelectionService, { useClass: MarkSelectionService }],
            [IClipboardInterfaceService, { useValue: { write } }],
            [IUIPartsService, { useClass: UIPartsService }],
            [INotificationService, { useClass: DesktopNotificationService }],
            [IPlatformService, { useClass: PlatformService }],
            [FormulaClipboardController],
        ]);
        onTestFinished(() => univer.dispose());
        const locale = get(LocaleService);
        locale.load({ [LocaleType.EN_US]: enUS });
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        get(FormulaClipboardController);
        const commands = get(ICommandService);
        commands.registerCommand(SheetCopyFormulaOnlyCommand);
        const copy = () => commands.executeCommand(SheetCopyFormulaOnlyCommand.id);
        const unitId = sheet.getUnitId();
        const subUnitId = sheet.getActiveSheet().getSheetId();
        const range = { startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 };
        get(SheetsSelectionsService).setSelections(unitId, subUnitId, [{ range, primary: null, style: null }]);
        const permissions = get(IPermissionService);
        const messages: string[] = [];
        const subscription = get(SheetPermissionCheckController).triggerPermissionUIEvent$.subscribe((message) => messages.push(message));
        onTestFinished(() => subscription.unsubscribe());
        for (const Point of [WorksheetViewPermission, WorksheetCopyPermission]) {
            const point = new Point(unitId, subUnitId);
            permissions.updatePermissionPoint(point.id, false);
            expect(await copy()).toBe(false);
            permissions.updatePermissionPoint(point.id, true);
        }
        const permissionId = 'range';
        const view = new RangeProtectionPermissionViewPoint(unitId, subUnitId, permissionId);
        permissions.addPermissionPoint(view);
        get(RangeProtectionRuleModel).addRule(unitId, subUnitId, {
            unitId,
            subUnitId,
            id: permissionId,
            permissionId,
            ranges: [range],
            unitType: view.type,
            viewState: ViewStateEnum.NoOneElseCanView,
            editState: EditStateEnum.OnlyMe,
        });
        permissions.updatePermissionPoint(view.id, false);
        expect(await copy()).toBe(false);
        expect(write).not.toHaveBeenCalled();
        const { copyErr } = enUS['sheets-ui'].permission.dialog;
        expect(messages).toEqual([copyErr, copyErr, copyErr]);

        permissions.updatePermissionPoint(view.id, true);
        expect(await copy()).toBe(true);
        expect(write.mock.calls[0][0]).toBe('=SUM(A1)');
    });

    it('pastes only formulas through the paste command', async () => {
        const commandService = { executeCommand: vi.fn(() => true) };
        const accessor = {
            get: (token: unknown) => {
                if (token === ICommandService) return commandService;
                throw new Error(`Unknown dependency: ${String(token)}`);
            },
        } as IAccessor;

        await expect(SheetOnlyPasteFormulaCommand.handler(accessor)).resolves.toBe(true);
        expect(commandService.executeCommand).toHaveBeenCalledWith(SheetPasteCommand.id, {
            value: PREDEFINED_HOOK_NAME_PASTE.SPECIAL_PASTE_FORMULA,
        });
    });
});

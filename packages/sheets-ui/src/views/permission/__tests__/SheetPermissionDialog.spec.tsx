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

import {
    IAuthzIoService,
    ICommandService,
    IPermissionService,
    LocaleService,
    LocaleType,
    UserManagerService,
} from '@univerjs/core';
import { ConfigProvider } from '@univerjs/design';
import designEnUS from '@univerjs/design/locale/en-US';
import { UnitAction, UnitObject, UnitRole } from '@univerjs/protocol';
import {
    defaultWorksheetPermissionPoint,
    getAllWorksheetPermissionPointByPointPanel,
    SetWorksheetPermissionPointsCommand,
    SetWorksheetPermissionPointsMutation,
    WorksheetCopyPermission,
    WorksheetEditPermission,
    WorksheetFilterPermission,
    WorksheetProtectionPointModel,
} from '@univerjs/sheets';
import { IDialogService, RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCommandTestBed } from '../../../commands/commands/__tests__/create-command-test-bed';
import enUS from '../../../locale/en-US';
import { SheetPermissionDialog } from '../SheetPermissionDialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const disposals: Array<() => void> = [];

afterEach(() => {
    disposals.splice(0).forEach((dispose) => dispose());
    vi.useRealTimers();
});

function createDialogTestBed(authzOverride?: IAuthzIoService) {
    const close = vi.fn<IDialogService['close']>();
    const bed = createCommandTestBed(undefined, [
        [IDialogService, { useValue: { close } as unknown as IDialogService }],
    ]);
    const injector = bed.univer.__getInjector();
    if (authzOverride) {
        injector.replace([IAuthzIoService, { useValue: authzOverride }]);
    }
    const commandService = bed.get(ICommandService);
    commandService.registerCommand(SetWorksheetPermissionPointsCommand);
    commandService.registerCommand(SetWorksheetPermissionPointsMutation);

    const localeService = bed.get(LocaleService);
    localeService.load({ [LocaleType.EN_US]: enUS });
    localeService.setLocale(LocaleType.EN_US);

    const permissionService = bed.get(IPermissionService);
    const unitId = bed.sheet.getUnitId();
    const subUnitId = bed.sheet.getActiveSheet()!.getSheetId();
    const editPoint = new WorksheetEditPermission(unitId, subUnitId);
    if (!permissionService.getPermissionPoint(editPoint.id)) {
        permissionService.addPermissionPoint(editPoint);
    }
    permissionService.updatePermissionPoint(editPoint.id, true);

    for (const PointCtor of getAllWorksheetPermissionPointByPointPanel()) {
        const point = new PointCtor(unitId, subUnitId);
        if (!permissionService.getPermissionPoint(point.id)) {
            permissionService.addPermissionPoint(point);
        }
        permissionService.updatePermissionPoint(point.id, true);
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    disposals.push(() => {
        act(() => root.unmount());
        container.remove();
        bed.univer.dispose();
    });

    return {
        ...bed,
        injector,
        unitId,
        subUnitId,
        permissionService,
        close,
        container,
        render: async () => {
            await act(async () => {
                root.render(
                    <RediContext.Provider value={{ injector }}>
                        <ConfigProvider locale={designEnUS.design} mountContainer={container}>
                            <SheetPermissionDialog />
                        </ConfigProvider>
                    </RediContext.Provider>
                );
                await vi.advanceTimersByTimeAsync(150);
            });
        },
    };
}

describe('SheetPermissionDialog', () => {
    it('keeps all 14 points allowed for the local owner when confirming with the default AuthzIoLocalService', async () => {
        vi.useFakeTimers();
        const bed = createDialogTestBed();
        const authzIoService = bed.get(IAuthzIoService);
        const userManagerService = bed.get(UserManagerService);
        const pointModel = bed.get(WorksheetProtectionPointModel);

        const permissionId = await authzIoService.create({
            objectType: UnitObject.Worksheet,
            worksheetObject: {
                unitID: bed.unitId,
                name: '',
                collaborators: [],
                strategies: [],
                scope: undefined,
            },
        });
        await authzIoService.update({
            objectType: UnitObject.Worksheet,
            objectID: permissionId,
            unitID: bed.unitId,
            name: '',
            share: undefined,
            scope: undefined,
            collaborators: undefined,
            strategies: defaultWorksheetPermissionPoint.map((action) => ({
                action,
                role: action === UnitAction.Filter ? UnitRole.Owner : UnitRole.Editor,
            })),
        });
        pointModel.addRule({
            unitId: bed.unitId,
            subUnitId: bed.subUnitId,
            permissionId,
        });

        await bed.render();

        const confirmButton = Array.from(bed.container.querySelectorAll('button')).find((btn) => btn.textContent === 'Confirm');
        expect(confirmButton).toBeDefined();
        await act(async () => {
            confirmButton!.click();
            await vi.advanceTimersByTimeAsync(0);
        });

        expect(bed.permissionService.getPermissionPoint(new WorksheetEditPermission(bed.unitId, bed.subUnitId).id)?.value).toBe(true);
        for (const PointCtor of getAllWorksheetPermissionPointByPointPanel()) {
            const point = new PointCtor(bed.unitId, bed.subUnitId);
            expect(bed.permissionService.getPermissionPoint(point.id)?.value).toBe(true);
        }

        // Verify the updated strategies still restrict Filter to Owner for an Editor user.
        userManagerService.setCurrentUser({ userID: 'Editor_collab', name: 'Editor', avatar: '' });
        const editorAllowed = await authzIoService.allowed({
            objectID: permissionId,
            unitID: bed.unitId,
            objectType: UnitObject.Worksheet,
            actions: [UnitAction.Copy, UnitAction.Filter],
        });
        expect(editorAllowed).toEqual([
            { action: UnitAction.Copy, allowed: true },
            { action: UnitAction.Filter, allowed: false },
        ]);
    });

    it('refreshes the 14 worksheet permission points from a server-backed authzIoService.allowed on update without altering WorksheetEditPermission', async () => {
        vi.useFakeTimers();
        const permissionId = 'point-rule-1';
        const update = vi.fn<IAuthzIoService['update']>(async () => {});
        const allowed = vi.fn<IAuthzIoService['allowed']>(async () => [
            { action: UnitAction.Copy, allowed: true },
            { action: UnitAction.Filter, allowed: false },
        ]);
        const list = vi.fn<IAuthzIoService['list']>(async () => [{
            objectID: permissionId,
            unitID: 'test',
            strategies: [
                { action: UnitAction.Copy, role: UnitRole.Editor },
                { action: UnitAction.Filter, role: UnitRole.Editor },
            ],
            actions: [],
        }] as unknown as Awaited<ReturnType<IAuthzIoService['list']>>);
        const listCollaborators = vi.fn<IAuthzIoService['listCollaborators']>(async () => []);

        const bed = createDialogTestBed({ update, allowed, list, listCollaborators } as unknown as IAuthzIoService);
        bed.get(WorksheetProtectionPointModel).addRule({
            unitId: bed.unitId,
            subUnitId: bed.subUnitId,
            permissionId,
        });

        const editPoint = new WorksheetEditPermission(bed.unitId, bed.subUnitId);
        const copyPoint = new WorksheetCopyPermission(bed.unitId, bed.subUnitId);
        const filterPoint = new WorksheetFilterPermission(bed.unitId, bed.subUnitId);
        bed.permissionService.updatePermissionPoint(editPoint.id, true);
        bed.permissionService.updatePermissionPoint(copyPoint.id, false);
        bed.permissionService.updatePermissionPoint(filterPoint.id, true);

        await bed.render();

        const copyCheckbox = bed.container.querySelector<HTMLInputElement>('input[aria-label="Copy"]');
        expect(copyCheckbox).not.toBeNull();
        await act(async () => {
            copyCheckbox!.click();
        });

        const confirmButton = Array.from(bed.container.querySelectorAll('button')).find((btn) => btn.textContent === 'Confirm');
        expect(confirmButton).toBeDefined();
        await act(async () => {
            confirmButton!.click();
            await vi.advanceTimersByTimeAsync(0);
        });

        expect(update).toHaveBeenCalledOnce();
        expect(allowed).toHaveBeenCalledOnce();
        expect(bed.permissionService.getPermissionPoint(editPoint.id)?.value).toBe(true);
        expect(bed.permissionService.getPermissionPoint(copyPoint.id)?.value).toBe(true);
        expect(bed.permissionService.getPermissionPoint(filterPoint.id)?.value).toBe(false);
    });
});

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
    ILogService,
    Injector,
    IPermissionService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    PermissionService,
} from '@univerjs/core';
import { ConfigProvider } from '@univerjs/design';
import designEnUS from '@univerjs/design/locale/en-US';
import { UnitAction, UnitRole } from '@univerjs/protocol';
import {
    WorksheetCopyPermission,
    WorksheetEditPermission,
    WorksheetFilterPermission,
    WorksheetProtectionPointModel,
} from '@univerjs/sheets';
import { IDialogService, RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import enUS from '../../../locale/en-US';
import { SheetPermissionDialog } from '../SheetPermissionDialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const disposals: Array<() => void> = [];

afterEach(() => {
    disposals.splice(0).forEach((dispose) => dispose());
});

describe('SheetPermissionDialog', () => {
    it('refreshes the 14 worksheet permission points from authzIoService.allowed on update without altering WorksheetEditPermission', async () => {
        const injector = new Injector();
        const unitId = 'unit-1';
        const subUnitId = 'sheet-1';
        const permissionId = 'point-rule-1';

        const close = vi.fn<IDialogService['close']>();
        const update = vi.fn<IAuthzIoService['update']>(async () => {});
        const allowed = vi.fn<IAuthzIoService['allowed']>(async () => [
            // Simulate an owner updating the rule: Copy was restricted to Owner only,
            // so the server still allows Copy for the owner while Filter is disallowed.
            { action: UnitAction.Copy, allowed: true },
            { action: UnitAction.Filter, allowed: false },
        ]);
        const list = vi.fn<IAuthzIoService['list']>(async () => [{
            objectID: permissionId,
            unitID: unitId,
            strategies: [
                { action: UnitAction.Copy, role: UnitRole.Editor },
                { action: UnitAction.Filter, role: UnitRole.Editor },
            ],
            actions: [],
        }] as unknown as Awaited<ReturnType<IAuthzIoService['list']>>);
        const listCollaborators = vi.fn<IAuthzIoService['listCollaborators']>(async () => []);

        const pointModel = new WorksheetProtectionPointModel();
        pointModel.addRule({ unitId, subUnitId, permissionId });

        const permissionService = new PermissionService();
        const editPoint = new WorksheetEditPermission(unitId, subUnitId);
        const copyPoint = new WorksheetCopyPermission(unitId, subUnitId);
        const filterPoint = new WorksheetFilterPermission(unitId, subUnitId);
        permissionService.addPermissionPoint(editPoint);
        permissionService.addPermissionPoint(copyPoint);
        permissionService.addPermissionPoint(filterPoint);
        permissionService.updatePermissionPoint(editPoint.id, true);
        permissionService.updatePermissionPoint(copyPoint.id, false);
        permissionService.updatePermissionPoint(filterPoint.id, true);

        const workbook = {
            getUnitId: () => unitId,
            getActiveSheet: () => ({ getSheetId: () => subUnitId }),
        };

        injector.add([LocaleService]);
        injector.add([ILogService, { useValue: { error: vi.fn() } as unknown as ILogService }]);
        injector.add([ICommandService, { useValue: { executeCommand: vi.fn() } as unknown as ICommandService }]);
        injector.add([IPermissionService, { useValue: permissionService }]);
        injector.add([WorksheetProtectionPointModel, { useValue: pointModel }]);
        injector.add([IUniverInstanceService, { useValue: { getCurrentUnitOfType: () => workbook } as unknown as IUniverInstanceService }]);
        injector.add([IAuthzIoService, { useValue: { update, allowed, list, listCollaborators } as unknown as IAuthzIoService }]);
        injector.add([IDialogService, { useValue: { close } as unknown as IDialogService }]);

        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: enUS });
        localeService.setLocale(LocaleType.EN_US);

        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);
        disposals.push(() => {
            act(() => root.unmount());
            container.remove();
            injector.dispose();
        });

        await act(async () => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <ConfigProvider locale={designEnUS.design} mountContainer={container}>
                        <SheetPermissionDialog />
                    </ConfigProvider>
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        const copyCheckbox = container.querySelector<HTMLInputElement>('input[aria-label="Copy"]');
        expect(copyCheckbox).not.toBeNull();
        await act(async () => {
            copyCheckbox!.click();
        });

        const confirmButton = Array.from(container.querySelectorAll('button')).find((btn) => btn.textContent === 'Confirm');
        expect(confirmButton).toBeDefined();
        await act(async () => {
            confirmButton!.click();
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(update).toHaveBeenCalledOnce();
        expect(allowed).toHaveBeenCalledOnce();
        expect(permissionService.getPermissionPoint(editPoint.id)?.value).toBe(true);
        expect(permissionService.getPermissionPoint(copyPoint.id)?.value).toBe(true);
        expect(permissionService.getPermissionPoint(filterPoint.id)?.value).toBe(false);
    });
});

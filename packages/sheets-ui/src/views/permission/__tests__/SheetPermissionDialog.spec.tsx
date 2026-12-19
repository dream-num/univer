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

import type { IActionInfo } from '@univerjs/protocol';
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

function createDeferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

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
    let root = createRoot(container);
    disposals.push(() => {
        act(() => root.unmount());
        container.remove();
        bed.univer.dispose();
    });

    const mount = async () => {
        await act(async () => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <ConfigProvider locale={designEnUS.design} mountContainer={container}>
                        <SheetPermissionDialog />
                    </ConfigProvider>
                </RediContext.Provider>
            );
        });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(150);
        });
    };

    const unmount = () => {
        act(() => {
            root.unmount();
        });
        root = createRoot(container);
    };

    return {
        ...bed,
        injector,
        unitId,
        subUnitId,
        permissionService,
        close,
        container,
        render: mount,
        unmount,
    };
}

function findButton(container: HTMLElement, text: string): HTMLButtonElement | undefined {
    return Array.from(container.querySelectorAll('button')).find((btn) => btn.textContent === text);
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

        const confirmButton = findButton(bed.container, 'Confirm');
        expect(confirmButton).toBeDefined();
        await act(async () => {
            confirmButton!.click();
            await vi.advanceTimersByTimeAsync(0);
        });

        expect(bed.close).toHaveBeenCalledOnce();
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

        const confirmButton = findButton(bed.container, 'Confirm');
        expect(confirmButton).toBeDefined();
        await act(async () => {
            confirmButton!.click();
            await vi.advanceTimersByTimeAsync(0);
        });

        expect(update).toHaveBeenCalledOnce();
        expect(allowed).toHaveBeenCalledOnce();
        expect(bed.close).toHaveBeenCalledOnce();
        expect(bed.permissionService.getPermissionPoint(editPoint.id)?.value).toBe(true);
        expect(bed.permissionService.getPermissionPoint(copyPoint.id)?.value).toBe(true);
        expect(bed.permissionService.getPermissionPoint(filterPoint.id)?.value).toBe(false);
    });

    it('discards out-of-order delayed refreshes across dialog remounts for both the same rule and a replacement rule', async () => {
        vi.useFakeTimers();
        const storedStrategies = new Map<string, Array<{ action: UnitAction; role: UnitRole }>>([
            ['rule-1', [{ action: UnitAction.Copy, role: UnitRole.Owner }]],
            ['rule-2', [{ action: UnitAction.Copy, role: UnitRole.Editor }]],
        ]);
        const pendingReads: Array<{
            objectID: string;
            deferred: ReturnType<typeof createDeferred<IActionInfo[]>>;
        }> = [];

        const update = vi.fn<IAuthzIoService['update']>(async (config) => {
            if (config.strategies) {
                storedStrategies.set(config.objectID, config.strategies);
            }
        });
        const allowed = vi.fn<IAuthzIoService['allowed']>((config) => {
            const deferred = createDeferred<IActionInfo[]>();
            pendingReads.push({ objectID: config.objectID, deferred });
            return deferred.promise;
        });
        const list = vi.fn<IAuthzIoService['list']>(async (config) => [{
            objectID: config.objectIDs[0],
            unitID: config.unitID,
            strategies: storedStrategies.get(config.objectIDs[0]) ?? [],
            actions: [],
        }] as unknown as Awaited<ReturnType<IAuthzIoService['list']>>);
        const listCollaborators = vi.fn<IAuthzIoService['listCollaborators']>(async () => []);

        const bed = createDialogTestBed({ update, allowed, list, listCollaborators } as unknown as IAuthzIoService);
        const pointModel = bed.get(WorksheetProtectionPointModel);
        const copyPoint = new WorksheetCopyPermission(bed.unitId, bed.subUnitId);
        bed.permissionService.updatePermissionPoint(copyPoint.id, false);
        pointModel.addRule({ unitId: bed.unitId, subUnitId: bed.subUnitId, permissionId: 'rule-1' });

        // Case 1: Same rule, two confirms across dialog remount completing in reverse order.
        await bed.render();
        await act(async () => {
            bed.container.querySelector<HTMLInputElement>('input[aria-label="Copy"]')!.click();
        });
        await act(async () => {
            findButton(bed.container, 'Confirm')!.click();
            await Promise.resolve();
        });
        expect(pendingReads).toHaveLength(1);
        expect(storedStrategies.get('rule-1')).toEqual([{ action: UnitAction.Copy, role: UnitRole.Editor }]);

        // Reopen dialog while the first allowed() read is still in flight, then disable Copy and confirm.
        bed.unmount();
        await bed.render();
        await act(async () => {
            bed.container.querySelector<HTMLInputElement>('input[aria-label="Copy"]')!.click();
        });
        await act(async () => {
            findButton(bed.container, 'Confirm')!.click();
            await Promise.resolve();
        });
        expect(pendingReads).toHaveLength(2);
        expect(storedStrategies.get('rule-1')).toEqual([{ action: UnitAction.Copy, role: UnitRole.Owner }]);

        // Second read completes first with false; then first read resolves late with true and must be ignored.
        await act(async () => {
            pendingReads[1].deferred.resolve([{ action: UnitAction.Copy, allowed: false }]);
            await Promise.resolve();
        });
        expect(bed.permissionService.getPermissionPoint(copyPoint.id)?.value).toBe(false);

        await act(async () => {
            pendingReads[0].deferred.resolve([{ action: UnitAction.Copy, allowed: true }]);
            await Promise.resolve();
        });
        expect(bed.permissionService.getPermissionPoint(copyPoint.id)?.value).toBe(false);

        // Case 2: Replacement rule on the same sheet while a previous rule's read is still pending,
        // even without a second dialog confirm incrementing the token.
        bed.unmount();
        await bed.render();
        await act(async () => {
            bed.container.querySelector<HTMLInputElement>('input[aria-label="Copy"]')!.click();
        });
        await act(async () => {
            findButton(bed.container, 'Confirm')!.click();
            await Promise.resolve();
        });
        expect(pendingReads).toHaveLength(3);
        expect(pendingReads[2].objectID).toBe('rule-1');

        bed.unmount();
        pointModel.deleteRule(bed.unitId, bed.subUnitId);
        pointModel.addRule({ unitId: bed.unitId, subUnitId: bed.subUnitId, permissionId: 'rule-2' });
        bed.permissionService.updatePermissionPoint(copyPoint.id, false);

        // Late read from replaced rule-1 must be discarded solely due to rule replacement (no new confirm).
        await act(async () => {
            pendingReads[2].deferred.resolve([{ action: UnitAction.Copy, allowed: true }]);
            await Promise.resolve();
        });
        expect(bed.permissionService.getPermissionPoint(copyPoint.id)?.value).toBe(false);

        // Confirming on replacement rule-2 updates local state normally.
        await bed.render();
        await act(async () => {
            bed.container.querySelector<HTMLInputElement>('input[aria-label="Copy"]')!.click();
        });
        await act(async () => {
            findButton(bed.container, 'Confirm')!.click();
            await Promise.resolve();
        });
        expect(pendingReads).toHaveLength(4);
        expect(pendingReads[3].objectID).toBe('rule-2');

        await act(async () => {
            pendingReads[3].deferred.resolve([{ action: UnitAction.Copy, allowed: true }]);
            await Promise.resolve();
        });
        expect(bed.permissionService.getPermissionPoint(copyPoint.id)?.value).toBe(true);
    });

    it('surfaces save vs refresh failures without unhandled rejections and retries refresh read-only without rewriting strategy', async () => {
        vi.useFakeTimers();
        const permissionId = 'point-rule-retry';
        let failUpdate = true;
        let failAllowed = true;

        const update = vi.fn<IAuthzIoService['update']>(async () => {
            if (failUpdate) {
                throw new Error('save failed');
            }
        });
        const allowed = vi.fn<IAuthzIoService['allowed']>(async () => {
            if (failAllowed) {
                throw new Error('refresh failed');
            }
            return [{ action: UnitAction.Copy, allowed: true }];
        });
        const list = vi.fn<IAuthzIoService['list']>(async () => [{
            objectID: permissionId,
            unitID: 'test',
            strategies: [{ action: UnitAction.Copy, role: UnitRole.Owner }],
            actions: [],
        }] as unknown as Awaited<ReturnType<IAuthzIoService['list']>>);
        const listCollaborators = vi.fn<IAuthzIoService['listCollaborators']>(async () => []);

        const bed = createDialogTestBed({ update, allowed, list, listCollaborators } as unknown as IAuthzIoService);
        bed.get(WorksheetProtectionPointModel).addRule({
            unitId: bed.unitId,
            subUnitId: bed.subUnitId,
            permissionId,
        });
        const copyPoint = new WorksheetCopyPermission(bed.unitId, bed.subUnitId);
        bed.permissionService.updatePermissionPoint(copyPoint.id, false);

        await bed.render();

        await act(async () => {
            bed.container.querySelector<HTMLInputElement>('input[aria-label="Copy"]')!.click();
        });

        // 1. Save failure keeps dialog open with save error and allows confirming again.
        await act(async () => {
            findButton(bed.container, 'Confirm')!.click();
            await vi.advanceTimersByTimeAsync(0);
        });
        expect(update).toHaveBeenCalledTimes(1);
        expect(allowed).not.toHaveBeenCalled();
        expect(bed.close).not.toHaveBeenCalled();
        expect(bed.container.querySelector('[role="alert"]')?.textContent).toBe(
            'Failed to save permissions. Please try again.'
        );
        expect(findButton(bed.container, 'Confirm')).toBeDefined();

        // 2. Save commits once, then refresh fails: dialog stays open with refresh error and read-only Retry button.
        failUpdate = false;
        await act(async () => {
            findButton(bed.container, 'Confirm')!.click();
            await vi.advanceTimersByTimeAsync(0);
        });
        expect(update).toHaveBeenCalledTimes(2);
        expect(allowed).toHaveBeenCalledTimes(1);
        expect(bed.close).not.toHaveBeenCalled();
        expect(bed.permissionService.getPermissionPoint(copyPoint.id)?.value).toBe(false);
        expect(bed.container.querySelector('[role="alert"]')?.textContent).toBe(
            'Permissions were saved, but refreshing local permissions failed. Retry to sync.'
        );
        expect(bed.container.querySelector<HTMLInputElement>('input[aria-label="Copy"]')?.disabled).toBe(true);
        const retryButton = findButton(bed.container, 'Retry');
        expect(retryButton).toBeDefined();

        // 3. Clicking Retry calls allowed() only — strategy is NOT written again — then updates point and closes.
        failAllowed = false;
        await act(async () => {
            retryButton!.click();
            await vi.advanceTimersByTimeAsync(0);
        });
        expect(update).toHaveBeenCalledTimes(2);
        expect(allowed).toHaveBeenCalledTimes(2);
        expect(bed.permissionService.getPermissionPoint(copyPoint.id)?.value).toBe(true);
        expect(bed.close).toHaveBeenCalledOnce();
    });

    it('keeps the form locked when loading the saved strategies fails', async () => {
        vi.useFakeTimers();
        const update = vi.fn<IAuthzIoService['update']>(async () => {});
        const allowed = vi.fn<IAuthzIoService['allowed']>(async () => [{ action: UnitAction.Copy, allowed: true }]);
        const list = vi.fn<IAuthzIoService['list']>(async () => {
            throw new Error('load failed');
        });
        const listCollaborators = vi.fn<IAuthzIoService['listCollaborators']>(async () => []);

        const bed = createDialogTestBed({ update, allowed, list, listCollaborators } as unknown as IAuthzIoService);
        bed.get(WorksheetProtectionPointModel).addRule({
            unitId: bed.unitId,
            subUnitId: bed.subUnitId,
            permissionId: 'point-rule-load-failure',
        });
        const copyPoint = new WorksheetCopyPermission(bed.unitId, bed.subUnitId);
        bed.permissionService.updatePermissionPoint(copyPoint.id, false);

        await bed.render();

        // The switches still show defaults, not the saved strategy, so nothing may be submitted.
        const confirmButton = findButton(bed.container, 'Confirm');
        expect(list).toHaveBeenCalledOnce();
        expect(confirmButton?.disabled).toBe(true);
        expect(bed.container.querySelector<HTMLInputElement>('input[aria-label="Copy"]')?.disabled).toBe(true);

        await act(async () => {
            confirmButton!.click();
            await vi.advanceTimersByTimeAsync(0);
        });

        expect(update).not.toHaveBeenCalled();
        expect(bed.close).not.toHaveBeenCalled();
        expect(bed.permissionService.getPermissionPoint(copyPoint.id)?.value).toBe(false);
    });

    it('applies the refresh of a committed save when a later save from a reopened dialog fails', async () => {
        vi.useFakeTimers();
        const permissionId = 'point-rule-later-save-fails';
        let storedStrategies: Array<{ action: UnitAction; role: UnitRole }> = [
            { action: UnitAction.Copy, role: UnitRole.Owner },
        ];
        let failUpdate = false;
        const pendingReads: Array<ReturnType<typeof createDeferred<IActionInfo[]>>> = [];

        const update = vi.fn<IAuthzIoService['update']>(async (config) => {
            if (failUpdate) {
                throw new Error('save failed');
            }
            if (config.strategies) {
                storedStrategies = config.strategies;
            }
        });
        const allowed = vi.fn<IAuthzIoService['allowed']>(() => {
            const deferred = createDeferred<IActionInfo[]>();
            pendingReads.push(deferred);
            return deferred.promise;
        });
        const list = vi.fn<IAuthzIoService['list']>(async (config) => [{
            objectID: config.objectIDs[0],
            unitID: config.unitID,
            strategies: storedStrategies,
            actions: [],
        }] as unknown as Awaited<ReturnType<IAuthzIoService['list']>>);
        const listCollaborators = vi.fn<IAuthzIoService['listCollaborators']>(async () => []);

        const bed = createDialogTestBed({ update, allowed, list, listCollaborators } as unknown as IAuthzIoService);
        bed.get(WorksheetProtectionPointModel).addRule({ unitId: bed.unitId, subUnitId: bed.subUnitId, permissionId });
        const copyPoint = new WorksheetCopyPermission(bed.unitId, bed.subUnitId);
        bed.permissionService.updatePermissionPoint(copyPoint.id, false);

        // First confirm commits "Copy allowed"; its refresh read stays in flight.
        await bed.render();
        await act(async () => {
            bed.container.querySelector<HTMLInputElement>('input[aria-label="Copy"]')!.click();
        });
        await act(async () => {
            findButton(bed.container, 'Confirm')!.click();
            await Promise.resolve();
        });
        expect(pendingReads).toHaveLength(1);
        expect(storedStrategies).toEqual([{ action: UnitAction.Copy, role: UnitRole.Editor }]);

        // Reopen and confirm again, but this save is rejected, so the first save stays the committed one.
        bed.unmount();
        await bed.render();
        failUpdate = true;
        await act(async () => {
            bed.container.querySelector<HTMLInputElement>('input[aria-label="Copy"]')!.click();
        });
        await act(async () => {
            findButton(bed.container, 'Confirm')!.click();
            await vi.advanceTimersByTimeAsync(0);
        });
        expect(bed.container.querySelector('[role="alert"]')?.textContent).toBe(
            'Failed to save permissions. Please try again.'
        );
        expect(pendingReads).toHaveLength(1);

        await act(async () => {
            pendingReads[0].resolve([{ action: UnitAction.Copy, allowed: true }]);
            await Promise.resolve();
        });
        expect(bed.permissionService.getPermissionPoint(copyPoint.id)?.value).toBe(true);
    });
});

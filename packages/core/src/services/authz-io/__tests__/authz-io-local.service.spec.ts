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

import { UnitAction, UnitObject, UnitRole } from '@univerjs/protocol';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Univer } from '../../../univer';
import type { AuthzIoLocalService } from '../authz-io-local.service';
import { createTestBed } from '../../__tests__/create-test-bed';
import { UnitModel, UniverInstanceType } from '../../../common/unit';
import { IUniverInstanceService } from '../../instance/instance.service';
import { IResourceLoaderService } from '../../resource-loader/type';
import { IResourceManagerService } from '../../resource-manager/type';
import { createDefaultUser } from '../../user-manager/const';
import { UserManagerService } from '../../user-manager/user-manager.service';
import { IAuthzIoService } from '../type';

interface ITestBoardData {
    id: string;
    name?: string;
    resources?: Array<{ name: string; data: string }>;
}

class MockBoardUnit extends UnitModel<ITestBoardData, UniverInstanceType.UNIVER_BOARD> {
    override readonly type = UniverInstanceType.UNIVER_BOARD;
    override name$ = new BehaviorSubject('');
    private readonly _snapshot: ITestBoardData;

    constructor(snapshot: Partial<ITestBoardData> = {}) {
        super();
        this._snapshot = {
            id: 'board-resource',
            name: '',
            ...snapshot,
        };
        this.name$.next(this._snapshot.name ?? '');
    }

    override getUnitId(): string {
        return this._snapshot.id;
    }

    override setName(name: string): void {
        this._snapshot.name = name;
        this.name$.next(name);
    }

    override getSnapshot(): ITestBoardData {
        return this._snapshot;
    }

    override getRev(): number {
        return 1;
    }

    override incrementRev(): void { }

    override setRev(): void { }
}

describe('AuthzIoLocalService', () => {
    let univer: Univer;
    let unitId: string;

    beforeEach(() => {
        const instance = createTestBed();
        univer = instance.univer;
        unitId = instance.unitId;
    });

    afterEach(() => {
        univer.dispose();
    });

    it('reserves extra object editing for the owner until the worksheet policy grants it to editors', async () => {
        const injector = univer.__getInjector();
        const auth = injector.get(IAuthzIoService);
        const users = injector.get(UserManagerService);
        const objectType = UnitObject.Worksheet;
        const objectID = await auth.create({
            objectType,
            worksheetObject: { unitID: unitId, name: '', collaborators: [], strategies: [], scope: undefined },
        });
        const target = { unitID: unitId, objectID, objectType };
        const action = UnitAction.EditExtraObject;
        const request = { ...target, actions: [action] };
        users.setCurrentUser(createDefaultUser(UnitRole.Owner));
        expect(await auth.allowed(request)).toEqual([{ action, allowed: true }]);
        users.setCurrentUser(createDefaultUser(UnitRole.Editor));
        expect(await auth.allowed(request)).toEqual([{ action, allowed: false }]);

        await auth.update({
            ...target,
            name: '',
            share: undefined,
            scope: undefined,
            collaborators: undefined,
            strategies: [{ action, role: UnitRole.Editor }],
        });
        expect(await auth.allowed(request)).toEqual([{ action, allowed: true }]);
    });

    it('keeps the worksheet policy separate from the current user’s effective permissions', async () => {
        const injector = univer.__getInjector();
        const auth = injector.get(IAuthzIoService) as AuthzIoLocalService;
        const users = injector.get(UserManagerService);
        const strategies = [
            { action: UnitAction.Copy, role: UnitRole.Editor },
            { action: UnitAction.EditExtraObject, role: UnitRole.Owner },
        ];
        const objectType = UnitObject.Worksheet;
        const objectID = await auth.create({
            objectType,
            worksheetObject: { unitID: unitId, name: '', collaborators: [], strategies, scope: undefined },
        });
        const actions = strategies.map(({ action }) => action);
        const request = { unitID: unitId, objectID, objectType, actions };
        for (const role of [UnitRole.Owner, UnitRole.Editor]) {
            users.setCurrentUser(createDefaultUser(role));
            const expected = [
                { action: UnitAction.Copy, allowed: true },
                { action: UnitAction.EditExtraObject, allowed: role === UnitRole.Owner },
            ];
            const [policy] = await auth.list({ unitID: unitId, objectIDs: [objectID], actions });
            expect(policy.strategies).toEqual(strategies);
            expect(policy.actions).toEqual(expected);
            expect(await auth.allowed(request)).toEqual(expected);
            expect((await auth.batchAllowed([request]))[0].actions).toEqual(expected);
        }

        users.setCurrentUser(createDefaultUser(UnitRole.Owner));
        auth.setPermissionOverride(objectID, UnitAction.Copy, false);
        const [overridden] = await auth.list({ unitID: unitId, objectIDs: [objectID], actions });
        expect(overridden.actions).toContainEqual({ action: UnitAction.Copy, allowed: false });
        expect(await auth.allowed(request)).toEqual(overridden.actions);
        auth.clearPermissionOverride(objectID, UnitAction.Copy);
        expect(await auth.allowed(request)).toContainEqual({ action: UnitAction.Copy, allowed: true });
    });

    it('keeps the stored rules when only worksheet collaborators change', async () => {
        const injector = univer.__getInjector();
        const auth = injector.get(IAuthzIoService);
        const objectType = UnitObject.Worksheet;
        const strategies = [{ action: UnitAction.Edit, role: UnitRole.Owner }];
        const objectID = await auth.create({
            objectType,
            worksheetObject: { unitID: unitId, name: '', collaborators: [], strategies, scope: undefined },
        });
        await auth.update({
            objectType,
            objectID,
            unitID: unitId,
            name: '',
            share: undefined,
            scope: undefined,
            collaborators: { collaborators: [] },
            strategies: [],
        });
        injector.get(UserManagerService).setCurrentUser(createDefaultUser(UnitRole.Editor));
        const actions = [UnitAction.Edit];
        const [policy] = await auth.list({ unitID: unitId, objectIDs: [objectID], actions });
        expect(policy.strategies).toEqual(strategies);
        expect(await auth.allowed({ unitID: unitId, objectID, objectType, actions }))
            .toEqual([{ action: UnitAction.Edit, allowed: false }]);
    });

    it('applies editor grants on protected ranges to owners and editors only', async () => {
        const injector = univer.__getInjector();
        const auth = injector.get(IAuthzIoService) as AuthzIoLocalService;
        const users = injector.get(UserManagerService);
        const objectType = UnitObject.SelectRange;
        const objectID = await auth.create({
            objectType,
            selectRangeObject: { unitID: unitId, name: '', collaborators: [], scope: undefined },
        });
        const target = { unitID: unitId, objectID, objectType };
        const strategies = [
            { action: UnitAction.Edit, role: UnitRole.Editor },
            { action: UnitAction.Delete, role: UnitRole.Owner },
        ];
        await auth.update({ ...target, name: '', strategies, share: undefined, scope: undefined, collaborators: undefined });
        const actions = strategies.map(({ action }) => action);
        for (const role of [UnitRole.Reader, UnitRole.Editor, UnitRole.Owner]) {
            users.setCurrentUser(createDefaultUser(role));
            const expected = [
                { action: UnitAction.Edit, allowed: role !== UnitRole.Reader },
                { action: UnitAction.Delete, allowed: role === UnitRole.Owner },
            ];
            const [policy] = await auth.list({ unitID: unitId, objectIDs: [objectID], actions });
            expect(policy.strategies).toEqual(strategies);
            expect(policy.actions).toEqual(expected);
            expect(await auth.allowed({ ...target, actions })).toEqual(expected);
        }

        auth.setPermissionOverride(objectID, UnitAction.Edit, false);
        expect(await auth.allowed({ ...target, actions: [UnitAction.Edit] })).toEqual([{ action: UnitAction.Edit, allowed: false }]);
    });

    it('retains the worksheet reader grant when an update restricts editing', async () => {
        const injector = univer.__getInjector();
        const auth = injector.get(IAuthzIoService);
        const objectType = UnitObject.Worksheet;
        const view = { action: UnitAction.View, role: UnitRole.Reader };
        const objectID = await auth.create({
            objectType,
            worksheetObject: {
                unitID: unitId,
                name: '',
                collaborators: [],
                strategies: [view, { action: UnitAction.Edit, role: UnitRole.Editor }],
                scope: undefined,
            },
        });
        await auth.update({
            objectType,
            objectID,
            unitID: unitId,
            name: '',
            strategies: [view, { action: UnitAction.Edit, role: UnitRole.Owner }],
            share: undefined,
            collaborators: undefined,
            scope: undefined,
        });
        injector.get(UserManagerService).setCurrentUser(createDefaultUser(UnitRole.Editor));
        expect(await auth.allowed({ unitID: unitId, objectID, objectType, actions: [UnitAction.View, UnitAction.Edit] }))
            .toEqual([{ action: UnitAction.View, allowed: true }, { action: UnitAction.Edit, allowed: false }]);
    });

    it('saves and unloads only the permissions belonging to the target workbook', async () => {
        const injector = univer.__getInjector();
        const auth = injector.get(IAuthzIoService) as AuthzIoLocalService;
        const loader = injector.get(IResourceLoaderService);
        const otherId = 'other';
        univer.createUnit(UniverInstanceType.UNIVER_SHEET, { id: otherId });
        const create = (unitID: string) => auth.create({
            objectType: UnitObject.SelectRange,
            selectRangeObject: { unitID, name: unitID, collaborators: [], scope: undefined },
        });
        const first = await create(unitId);
        const second = await create(otherId);
        const saved = (id: string) => {
            const resource = loader.saveUnit(id)!.resources.find((item) => item.name === 'SHEET_AuthzIoMockService_PLUGIN')!;
            return JSON.parse(resource.data);
        };
        const read = (unitID: string, objectID: string) => auth.allowed({
            unitID,
            objectID,
            objectType: UnitObject.SelectRange,
            actions: [UnitAction.Edit],
        });
        auth.setPermissionOverride(first, UnitAction.Edit, false);
        auth.setPermissionOverride(second, UnitAction.Edit, false);
        expect(await read(otherId, first)).toEqual([{ action: UnitAction.Edit, allowed: true }]);
        expect(Object.keys(saved(unitId))).toEqual([first]);
        expect(Object.keys(saved(otherId))).toEqual([second]);
        const mixed = { ...saved(unitId), ...saved(otherId) };
        expect(injector.get(IUniverInstanceService).disposeUnit(otherId)).toBe(true);
        expect(saved(unitId)[first].name).toBe(unitId);
        expect(await read(unitId, first)).toEqual([{ action: UnitAction.Edit, allowed: false }]);

        // An older snapshot may contain policies from both workbooks.
        univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
            id: otherId,
            resources: [{ name: 'SHEET_AuthzIoMockService_PLUGIN', data: JSON.stringify(mixed) }],
        });
        expect(Object.keys(saved(otherId))).toEqual([second]);
        expect(await read(otherId, second)).toEqual([{ action: UnitAction.Edit, allowed: true }]);
        expect(await read(unitId, first)).toEqual([{ action: UnitAction.Edit, allowed: false }]);
    });

    it('clears workbook overrides on unload even when no protection policy was created', async () => {
        const injector = univer.__getInjector();
        const auth = injector.get(IAuthzIoService) as AuthzIoLocalService;
        const read = () => auth.allowed({
            unitID: unitId,
            objectID: unitId,
            objectType: UnitObject.Workbook,
            actions: [UnitAction.Edit],
        });
        auth.setPermissionOverride(unitId, UnitAction.Edit, false);
        expect(await read()).toEqual([{ action: UnitAction.Edit, allowed: false }]);
        expect(injector.get(IUniverInstanceService).disposeUnit(unitId)).toBe(true);
        univer.createUnit(UniverInstanceType.UNIVER_SHEET, { id: unitId });
        expect(await read()).toEqual([{ action: UnitAction.Edit, allowed: true }]);
    });

    it('should persist and reload permission resources through a real workbook lifecycle', async () => {
        const injector = univer.__getInjector();
        const authzIoService = injector.get(IAuthzIoService);
        const resourceLoaderService = injector.get(IResourceLoaderService);
        const userManagerService = injector.get(UserManagerService);

        userManagerService.setCurrentUser({
            userID: 'Owner_real-user',
            name: 'Owner User',
            avatar: '',
        });

        const objectID = await authzIoService.create({
            objectType: UnitObject.SelectRange,
            selectRangeObject: {
                unitID: unitId,
                name: 'Protected range',
                collaborators: [],
                scope: undefined,
            },
        });

        expect(await authzIoService.allowed({ unitID: unitId, objectID, objectType: UnitObject.SelectRange, actions: [UnitAction.Edit] })).toEqual([
            { action: UnitAction.Edit, allowed: true },
        ]);

        await authzIoService.update({
            objectType: UnitObject.SelectRange,
            objectID,
            unitID: unitId,
            share: undefined,
            name: 'Protected range',
            strategies: [{ action: UnitAction.Edit, role: UnitRole.Reader }],
            scope: undefined,
            collaborators: undefined,
        });

        expect(await authzIoService.allowed({ unitID: unitId, objectID, objectType: UnitObject.SelectRange, actions: [UnitAction.Edit] })).toEqual([
            { action: UnitAction.Edit, allowed: false },
        ]);

        const listed = await authzIoService.list({
            unitID: unitId,
            objectIDs: [objectID],
            actions: [UnitAction.Edit, UnitAction.View],
        });

        expect(listed).toHaveLength(1);
        expect(listed[0].name).toBe('Protected range');
        expect(listed[0].actions).toContainEqual({ action: UnitAction.Edit, allowed: false });

        const batched = await authzIoService.batchAllowed([
            { unitID: unitId, objectID, objectType: UnitObject.SelectRange, actions: [UnitAction.Edit] },
            { unitID: unitId, objectID: 'missing', objectType: UnitObject.SelectRange, actions: [UnitAction.View] },
        ]);

        expect(batched[0].actions).toEqual([{ action: UnitAction.Edit, allowed: false }]);
        expect(batched[1].actions).toEqual([{ action: UnitAction.View, allowed: true }]);

        expect(await authzIoService.listCollaborators({ unitID: unitId, objectID })).toEqual([]);
        expect(await authzIoService.listRoles({ objectType: UnitObject.SelectRange })).toEqual({ roles: [], actions: [] });
        await expect(authzIoService.createCollaborator({ unitID: unitId, objectID } as never)).resolves.toBeUndefined();
        await expect(authzIoService.updateCollaborator({ unitID: unitId, objectID } as never)).resolves.toBeUndefined();
        await expect(authzIoService.deleteCollaborator({ unitID: unitId, objectID } as never)).resolves.toBeUndefined();
        await expect(authzIoService.putCollaborators({ unitID: unitId, objectID, collaborators: [] })).resolves.toBeUndefined();

        const snapshot = resourceLoaderService.saveUnit(unitId);
        const authzResource = snapshot?.resources.find((resource) => resource.name === 'SHEET_AuthzIoMockService_PLUGIN');

        expect(authzResource?.data).toContain(objectID);

        injector.get(IUniverInstanceService).disposeUnit(unitId);

        const unloaded = await authzIoService.list({
            unitID: unitId,
            objectIDs: [objectID],
            actions: [UnitAction.Edit],
        });

        expect(unloaded[0].name).toBe('');
        // The unloaded rule no longer overrides the default grant for an owner.
        expect(unloaded[0].actions).toEqual([{ action: UnitAction.Edit, allowed: true }]);

        univer.createUnit(UniverInstanceType.UNIVER_SHEET, snapshot!);

        const reloaded = await authzIoService.list({
            unitID: unitId,
            objectIDs: [objectID],
            actions: [UnitAction.Edit],
        });

        expect(reloaded[0].name).toBe('Protected range');
        expect(reloaded[0].actions).toEqual([{ action: UnitAction.Edit, allowed: false }]);
    });

    it.each([
        ['documentObject', UnitObject.DocumentParagraph, UniverInstanceType.UNIVER_DOC],
        ['slideObject', UnitObject.SlidePage, UniverInstanceType.UNIVER_SLIDE],
        ['boardObject', UnitObject.BoardElement, UniverInstanceType.UNIVER_BOARD],
        ['baseObject', UnitObject.BaseField, UniverInstanceType.UNIVER_BASE],
    ] as const)('applies and persists %s policies only in their own unit', async (field, objectType, unitType) => {
        const injector = univer.__getInjector();
        const auth = injector.get(IAuthzIoService);
        const users = injector.get(UserManagerService);
        const resources = injector.get(IResourceManagerService);
        const setRole = (role: UnitRole) => users.setCurrentUser({ userID: UnitRole[role], name: UnitRole[role] });
        const unitID = 'protected-unit';
        const name = 'Protected object';
        const action = UnitAction.Edit;
        const strategies = [{ action, role: UnitRole.Owner }];
        const objectID = await auth.create({
            objectType,
            [field]: { unitID, name, collaborators: [], strategies, scope: undefined },
        });
        const target = { unitID, objectID, objectType };
        const request = { ...target, actions: [action] };
        const list = () => auth.list({ unitID, objectIDs: [objectID], actions: [action] });
        expect((await list())[0]).toMatchObject({ objectType, name, strategies });
        expect(await auth.allowed(request)).toEqual([{ action, allowed: true }]);

        setRole(UnitRole.Editor);
        expect(await auth.allowed(request)).toEqual([{ action, allowed: false }]);

        const update = { ...target, name, scope: undefined, share: undefined, collaborators: undefined };
        setRole(UnitRole.Owner);
        await auth.update({ ...update, strategies: [{ action, role: UnitRole.Editor }] });
        expect(await auth.allowed(request)).toEqual([{ action, allowed: true }]);
        setRole(UnitRole.Editor);
        expect((await auth.batchAllowed([request]))[0].actions).toEqual([{ action, allowed: true }]);
        setRole(UnitRole.Reader);
        expect(await auth.allowed(request)).toEqual([{ action, allowed: false }]);

        setRole(UnitRole.Owner);
        await auth.update({ ...update, strategies });
        const snapshot = resources.getResources(unitID, unitType);
        expect(resources.getResources('other-unit', unitType)).not.toContainEqual(
            expect.objectContaining({ data: expect.stringContaining(objectID) })
        );
        resources.unloadResources(unitID, unitType);
        expect((await list())[0].name).toBe('');
        resources.loadResources(unitID, snapshot);
        setRole(UnitRole.Editor);
        expect((await list())[0]).toMatchObject({ objectType, name, strategies, actions: [{ action, allowed: false }] });
        expect(await auth.allowed(request)).toEqual([{ action, allowed: false }]);
    });

    it('should persist and reload permission resources for board units', async () => {
        const injector = univer.__getInjector();
        const authzIoService = injector.get(IAuthzIoService);
        const resourceLoaderService = injector.get(IResourceLoaderService);
        const univerInstanceService = injector.get(IUniverInstanceService);

        univerInstanceService.registerCtorForType(UniverInstanceType.UNIVER_BOARD, MockBoardUnit);
        const board = univer.createUnit<ITestBoardData, MockBoardUnit>(UniverInstanceType.UNIVER_BOARD, {
            id: 'board-resource',
        });
        const objectID = await authzIoService.create({
            objectType: UnitObject.BoardElement,
            boardObject: {
                unitID: board.getUnitId(),
                name: 'Board permission',
                collaborators: [],
                strategies: [{ action: UnitAction.Edit, role: UnitRole.Owner }],
                scope: undefined,
            },
        });

        const snapshot = resourceLoaderService.saveUnit<ITestBoardData>(board.getUnitId());
        const authzResource = snapshot?.resources?.find((resource) => resource.name === 'SHEET_AuthzIoMockService_PLUGIN');

        expect(authzResource?.data).toContain(objectID);

        expect(univerInstanceService.disposeUnit(board.getUnitId())).toBe(true);

        const unloaded = await authzIoService.list({
            unitID: board.getUnitId(),
            objectIDs: [objectID],
            actions: [UnitAction.Edit],
        });

        expect(unloaded[0].name).toBe('');
        expect(unloaded[0].actions).toEqual([{ action: UnitAction.Edit, allowed: true }]);

        univer.createUnit<ITestBoardData, MockBoardUnit>(UniverInstanceType.UNIVER_BOARD, snapshot!);

        const reloaded = await authzIoService.list({
            unitID: board.getUnitId(),
            objectIDs: [objectID],
            actions: [UnitAction.Edit],
        });

        expect(reloaded[0].name).toBe('Board permission');
        expect(reloaded[0].actions).toEqual([{ action: UnitAction.Edit, allowed: true }]);
    });
});

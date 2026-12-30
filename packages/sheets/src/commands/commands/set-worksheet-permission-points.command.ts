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

import type { IAccessor, ICommand, Workbook, Worksheet } from '@univerjs/core';
import {
    CommandType,
    IAuthzIoService,
    ICommandService,
    IPermissionService,
    IUndoRedoService,
    IUniverInstanceService,
    SerialTaskQueue,
    UserManagerService,
} from '@univerjs/core';
import { ObjectScope, UnitAction, UnitObject, UnitRole } from '@univerjs/protocol';
import type { IWorksheetProtectionPointRule } from '../../services/permission/type';
import { RangeProtectionRuleModel } from '../../models/range-protection-rule.model';
import {
    WorksheetManageCollaboratorPermission,
} from '../../services/permission/permission-point/worksheet/manage-collaborator';
import {
    defaultWorksheetPermissionPoint,
    getAllWorksheetPermissionPoint,
    getAllWorksheetPermissionPointByPointPanel,
    worksheetProtectionActions,
} from '../../services/permission/worksheet-permission/utils';
import {
    WorksheetProtectionPointModel,
} from '../../services/permission/worksheet-permission/worksheet-permission-point.model';
import {
    WorksheetProtectionRuleModel,
} from '../../services/permission/worksheet-permission/worksheet-permission-rule.model';
import { SetWorksheetPermissionPointsMutation } from '../mutations/set-worksheet-permission-points.mutation';

interface IWorksheetPointChanges {
    unitId: string;
    subUnitId: string;
    changes: Array<{ action: UnitAction; allowed: boolean }>;
    // A policy edit targets the rule loaded by the dialog. Facade changes also set local values.
    policy?: { permissionId: string | null };
}

export type ISetWorksheetPermissionPointsCommandParams = { rule: IWorksheetProtectionPointRule } | IWorksheetPointChanges;

// Authorization and persistence must target the same policy. Dialog edits always target the panel.
export function isWorksheetProtectionChange({ changes, policy }: IWorksheetPointChanges) {
    return !policy && Array.isArray(changes) && changes.length > 0
        && changes.every((item) => worksheetProtectionActions.includes(item?.action));
}

interface IPointWrites {
    queue: SerialTaskQueue;
    tokens?: ReadonlyMap<UnitAction, symbol>;
}

// The dialog and multiple Facade instances can edit the same policy. Serialize the read-modify-write by sheet instance.
const writes = new WeakMap<Worksheet, IPointWrites>();
const worksheetPoints = getAllWorksheetPermissionPoint();

export function getWorksheetPointWriteTokens(worksheet: Worksheet) {
    return writes.get(worksheet)?.tokens;
}

function applyPointChanges(
    permissions: IPermissionService,
    worksheet: Worksheet,
    state: IPointWrites,
    values: Map<UnitAction, boolean>,
    wholeSheet: boolean
) {
    const tokens = new Map(state.tokens);
    const token = Symbol('worksheet point write');
    for (const action of values.keys()) tokens.set(action, token);
    state.tokens = tokens;

    let changed = false;
    for (const Point of wholeSheet ? worksheetPoints : getAllWorksheetPermissionPointByPointPanel()) {
        const point = new Point(worksheet.getUnitId(), worksheet.getSheetId());
        const value = values.get(point.subType);
        if (value === undefined) continue;
        const current = permissions.getPermissionPoint(point.id);
        if ((current?.value ?? point.value) !== value) changed = true;
        if (!current) permissions.addPermissionPoint(point);
        permissions.updatePermissionPoint(point.id, value);
    }
    return changed;
}

// Preserve restrictions set by older Facade clients. Binding a default panel would clear undo history.
function prepareInitialPanel(permissions: IPermissionService, worksheet: Worksheet, values: Map<UnitAction, boolean>) {
    let changed = false;
    for (const Point of getAllWorksheetPermissionPointByPointPanel()) {
        const point = new Point(worksheet.getUnitId(), worksheet.getSheetId());
        const current = permissions.getPermissionPoint(point.id)?.value ?? point.value;
        const next = values.get(point.subType) ?? current;
        values.set(point.subType, next);
        if (next !== current) changed = true;
    }
    return changed;
}

async function preparePolicy(
    authz: IAuthzIoService,
    permissions: IPermissionService,
    worksheet: Worksheet,
    values: Map<UnitAction, boolean>,
    previous: IWorksheetProtectionPointRule | undefined,
    wholeSheet: boolean
) {
    const unitId = worksheet.getUnitId();
    const roles = new Map<UnitAction, UnitRole>();
    let changed = false;
    let name = '';
    let scope = { read: ObjectScope.AllCollaborator, edit: ObjectScope.AllCollaborator };
    if (previous) {
        // Merge the stored roles so this user's grants cannot overwrite another collaborator's policy.
        const policies = await authz.list({
            unitID: unitId,
            objectIDs: [previous.permissionId],
            actions: wholeSheet ? worksheetProtectionActions : defaultWorksheetPermissionPoint,
        });
        const policy = policies.find((item) => item.unitID === unitId && item.objectID === previous.permissionId
            && item.objectType === UnitObject.Worksheet);
        if (!policy || !Array.isArray(policy.strategies)) return;
        name = policy.name;
        scope = policy.scope ?? scope;
        // The panel starts with every action enabled, then applies the rule's explicit restrictions.
        if (!wholeSheet) {
            for (const action of defaultWorksheetPermissionPoint) roles.set(action, UnitRole.Editor);
        }
        for (const { action, role } of policy.strategies) roles.set(action, role);
    } else {
        changed = prepareInitialPanel(permissions, worksheet, values);
    }
    for (const [action, allowed] of values) {
        // Keeping View enabled must not narrow the worksheet's existing reader grant.
        if (action === UnitAction.View && allowed && roles.get(action) === UnitRole.Reader) continue;
        const role = allowed ? UnitRole.Editor : UnitRole.Owner;
        if (previous && roles.get(action) !== role) changed = true;
        roles.set(action, role);
    }
    const strategies = Array.from(roles, ([action, role]) => ({ action, role }));
    return { changed, policy: { unitID: unitId, name, scope: wholeSheet ? undefined : scope, strategies } };
}

async function savePointChanges(accessor: IAccessor, params: IWorksheetPointChanges) {
    const { unitId, subUnitId, changes } = params;
    if (!Array.isArray(changes) || !changes.length) return false;
    // Each update replaces the strategies of exactly one permission object.
    const wholeSheet = isWorksheetProtectionChange(params);
    const actions = wholeSheet ? worksheetProtectionActions : defaultWorksheetPermissionPoint;
    if (changes.some((item) => !actions.includes(item?.action) || typeof item.allowed !== 'boolean')) {
        return false;
    }

    const values = new Map(changes.map(({ action, allowed }) => [action, allowed]));
    const instances = accessor.get(IUniverInstanceService);
    const users = accessor.get(UserManagerService);
    const user = users.getCurrentUser();
    const worksheet = instances.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId);
    const rules = accessor.get(WorksheetProtectionRuleModel);
    const getProtection = () => {
        const sheet = rules.getRule(unitId, subUnitId);
        if (sheet || !params.policy) return sheet;
        return accessor.get(RangeProtectionRuleModel).getSubunitRuleList(unitId, subUnitId).find((rule) => rule.permissionId);
    };
    const protection = getProtection();
    if (!worksheet || !protection || (wholeSheet && !protection.permissionId)) return false;

    const commands = accessor.get(ICommandService);
    const authz = accessor.get(IAuthzIoService);
    const permissions = accessor.get(IPermissionService);
    const manage = wholeSheet ? new WorksheetManageCollaboratorPermission(unitId, subUnitId) : undefined;
    const points = wholeSheet ? rules : accessor.get(WorksheetProtectionPointModel);
    const state: IPointWrites = writes.get(worksheet) ?? { queue: new SerialTaskQueue() };
    writes.set(worksheet, state);
    return state.queue.run(async () => {
        const previous = points.getRule(unitId, subUnitId);
        if (params.policy && (previous?.permissionId ?? null) !== params.policy.permissionId) return false;
        const isCurrent = () => instances.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId) === worksheet
            && users.getCurrentUser() === user
            && (!manage || permissions.getPermissionPoint(manage.id)?.value === true)
            && getProtection() === protection
            && points.getRule(unitId, subUnitId) === previous;
        if (!isCurrent()) return false;

        const prepared = await preparePolicy(authz, permissions, worksheet, values, previous, wholeSheet);
        if (!prepared || !isCurrent()) return false;
        const { changed, policy } = prepared;
        if (!previous) {
            if (!changed) return true;
            const collaborators = await authz.listCollaborators({ objectID: unitId, unitID: unitId });
            if (!isCurrent()) return false;
            const permissionId = await authz.create({
                objectType: UnitObject.Worksheet,
                worksheetObject: { ...policy, collaborators },
            });
            if (!permissionId || !isCurrent()) return false;
            const rule = { unitId, subUnitId, permissionId };
            if (!commands.syncExecuteCommand(SetWorksheetPermissionPointsMutation.id, { unitId, subUnitId, rule })) return false;
        } else if (changed) {
            await authz.update({
                ...policy,
                objectType: UnitObject.Worksheet,
                objectID: previous.permissionId,
                share: undefined,
                collaborators: undefined,
            });
            if (!isCurrent()) return false;
        }
        // Binding a new panel already clears history through its mutation.
        const localChanged = !params.policy && applyPointChanges(permissions, worksheet, state, values, wholeSheet);
        if (previous && (changed || localChanged)) accessor.get(IUndoRedoService).clearUndoRedo(unitId);
        return true;
    });
}

export const SetWorksheetPermissionPointsCommand: ICommand<ISetWorksheetPermissionPointsCommandParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-worksheet-permission-points',
    async handler(accessor, params) {
        if (!params) return false;
        if ('changes' in params) return savePointChanges(accessor, params);

        const { rule } = params;
        return accessor.get(ICommandService).executeCommand(SetWorksheetPermissionPointsMutation.id, {
            rule,
            unitId: rule.unitId,
            subUnitId: rule.subUnitId,
        });
    },
};

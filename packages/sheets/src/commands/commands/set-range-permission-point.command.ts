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

import type { ICommand, IPermissionPoint, Workbook } from '@univerjs/core';
import type { UnitAction } from '@univerjs/protocol';
import {
    CommandType,
    IAuthzIoService,
    IPermissionService,
    IUndoRedoService,
    IUniverInstanceService,
    PermissionStatus,
    SerialTaskQueue,
    UserManagerService,
} from '@univerjs/core';
import { UnitObject, UnitRole } from '@univerjs/protocol';
import { RangeProtectionRuleModel } from '../../models/range-protection-rule.model';
import {
    RangeProtectionPermissionManageCollaPoint,
} from '../../services/permission/permission-point/range/manage-collaborator';
import { baseProtectionActions, getAllRangePermissionPoint } from '../../services/permission/range-permission/util';

export interface ISetRangePermissionPointParams {
    unitId: string;
    subUnitId: string;
    ruleId: string;
    permissionId: string;
    action: UnitAction;
    allowed: boolean;
}

const queues = new WeakMap<IPermissionPoint, SerialTaskQueue>();
const pendingReads = new WeakMap<IPermissionPoint, symbol>();

// A read owns only the points it started with. A newer read, a successful write or undo can replace them.
export function createRangePermissionReadGuard(
    permissions: IPermissionService,
    unitId: string,
    subUnitId: string,
    permissionId: string
) {
    const token = Symbol(permissionId);
    for (const Point of getAllRangePermissionPoint()) {
        const point = permissions.getPermissionPoint(new Point(unitId, subUnitId, permissionId).id);
        if (point) pendingReads.set(point, token);
    }
    return (id: string) => {
        const point = permissions.getPermissionPoint(id);
        return !!point && pendingReads.get(point) === token;
    };
}

export const SetRangePermissionPointCommand: ICommand<ISetRangePermissionPointParams> = {
    id: 'sheet.command.set-range-permission-point',
    type: CommandType.COMMAND,
    async handler(accessor, params) {
        if (!params || typeof params.allowed !== 'boolean') return false;
        const { unitId, subUnitId, permissionId, ruleId, action, allowed } = params;
        const rules = accessor.get(RangeProtectionRuleModel);
        const rule = rules.getRule(unitId, subUnitId, ruleId);
        const instances = accessor.get(IUniverInstanceService);
        const getSheet = () => instances.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId);
        const sheet = getSheet();
        if (!sheet || !rule || rule.permissionId !== permissionId) return false;

        const point = getAllRangePermissionPoint()
            .map((Point) => new Point(unitId, subUnitId, permissionId))
            .find((item) => item.subType === action);
        if (!point) return false;

        const permissions = accessor.get(IPermissionService);
        const current = permissions.getPermissionPoint(point.id);
        const manage = new RangeProtectionPermissionManageCollaPoint(unitId, subUnitId, permissionId);
        const manager = permissions.getPermissionPoint(manage.id);
        if (!manager || !current) return false;

        const users = accessor.get(UserManagerService);
        const user = users.getCurrentUser();
        const isCurrent = () => getSheet() === sheet
            && users.getCurrentUser() === user
            && rules.getRule(unitId, subUnitId, ruleId)?.permissionId === permissionId
            && permissions.getPermissionPoint(point.id) === current
            && permissions.getPermissionPoint(manage.id) === manager
            && (manager.status !== PermissionStatus.DONE || manager.value === true);

        const authz = accessor.get(IAuthzIoService);
        const target = { objectType: UnitObject.SelectRange, objectID: permissionId, unitID: unitId };
        const queue = queues.get(manager) ?? new SerialTaskQueue();
        queues.set(manager, queue);
        return queue.run(async () => {
            if (!isCurrent()) return false;
            // A pending snapshot has no grant yet. Check management independently before any policy write.
            if (manager.status !== PermissionStatus.DONE) {
                const grants = await authz.allowed({ ...target, actions: [manage.subType] });
                if (!isCurrent() || !grants.some((grant) => grant.action === manage.subType && grant.allowed === true)) return false;
            }

            // update replaces the strategies of this permission object, including actions outside this edit.
            const policies = await authz.list({ unitID: unitId, objectIDs: [permissionId], actions: baseProtectionActions });
            const policy = policies.find((item) => item.unitID === unitId && item.objectID === permissionId
                && item.objectType === UnitObject.SelectRange);
            if (!isCurrent() || !policy || !Array.isArray(policy.strategies)) return false;
            const role = allowed ? UnitRole.Editor : UnitRole.Owner;
            const policyChanged = policy.strategies.find((strategy) => strategy.action === action)?.role !== role;
            if (policyChanged) {
                const strategies = policy.strategies.filter((strategy) => strategy.action !== action);
                strategies.push({ action, role });
                await authz.update({
                    ...target,
                    share: undefined,
                    name: policy.name,
                    strategies,
                    scope: undefined,
                    collaborators: undefined,
                });
                if (!isCurrent()) return false;
            }
            if (policyChanged || current.value !== allowed) accessor.get(IUndoRedoService).clearUndoRedo(unitId);
            pendingReads.delete(current);
            permissions.updatePermissionPoint(point.id, allowed);
            return true;
        });
    },
};

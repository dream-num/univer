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

import type { IAccessor, Workbook, Worksheet } from '@univerjs/core';
import type { ICollaborator } from '@univerjs/protocol';
import {
    IAuthzIoService,
    IPermissionService,
    IUniverInstanceService,
    SerialTaskQueue,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { ObjectScope, UnitAction, UnitObject, UnitRole } from '@univerjs/protocol';
import type { IWorksheetProtectionRule } from '../../../services/permission/type';
import { ViewStateEnum } from '../../../models/range-protection-rule.model';
import {
    WorkbookCreateProtectPermission,
} from '../../../services/permission/permission-point/workbook/create-permission';

export interface IProtectionConfig extends Pick<IWorksheetProtectionRule, 'description' | 'editState' | 'viewState'> {
    name?: string;
    allowedUsers?: string[];
    collaborators?: ICollaborator[];
}

const queues = new WeakMap<Worksheet, SerialTaskQueue>();

// Serialize checks and policy creation across the panel, Facades and callers supplying a policy ID.
export function prepareProtection(accessor: IAccessor, unitId: string, subUnitId: string) {
    const instances = accessor.get(IUniverInstanceService);
    const getSheet = () => instances.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET)?.getSheetBySheetId(subUnitId);
    const sheet = getSheet();
    if (!sheet) return;

    const queue = queues.get(sheet) ?? new SerialTaskQueue();
    queues.set(sheet, queue);
    const users = accessor.get(UserManagerService);
    const user = users.getCurrentUser();
    const permissions = accessor.get(IPermissionService);
    const create = new WorkbookCreateProtectPermission(unitId);
    const isCurrent = () => getSheet() === sheet && users.getCurrentUser() === user
        && permissions.getPermissionPoint(create.id)?.value !== false;

    let members: ICollaborator[] | undefined;
    async function createRule(unitType: UnitObject.Worksheet | UnitObject.SelectRange, config: IProtectionConfig) {
        const auth = accessor.get(IAuthzIoService);
        const collaborators = [...(config.collaborators ?? [])];
        if (config.allowedUsers?.length) {
            members ??= await auth.listCollaborators({ objectID: unitId, unitID: unitId });
            for (const id of config.allowedUsers) {
                const member = members.find((item) => item.subject?.userID === id || item.id === id);
                if (member) collaborators.push({ id: member.id, role: UnitRole.Editor, subject: member.subject });
            }
        }
        if (!isCurrent()) return;
        const { description = config.name, editState, viewState } = config;
        const policy = {
            unitID: unitId,
            collaborators,
            name: config.name ?? '',
            scope: {
                read: viewState === ViewStateEnum.OthersCanView ? ObjectScope.AllCollaborator : ObjectScope.SomeCollaborator,
                edit: collaborators.length || config.allowedUsers?.length ? ObjectScope.SomeCollaborator : ObjectScope.OneSelf,
            },
        };
        const permissionId = await auth.create(unitType === UnitObject.SelectRange
            ? { objectType: unitType, selectRangeObject: policy }
            : {
                objectType: unitType,
                worksheetObject: {
                    ...policy,
                    strategies: [
                        { role: UnitRole.Editor, action: UnitAction.Edit },
                        { role: UnitRole.Reader, action: UnitAction.View },
                    ],
                },
            });
        if (permissionId) return { unitId, subUnitId, unitType, description, editState, viewState, permissionId };
    }

    return { queue, isCurrent, createRule };
}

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

import type { ICommand } from '@univerjs/core';
import { CommandType, ICommandService } from '@univerjs/core';
import { UnitObject } from '@univerjs/protocol';
import type { IWorksheetProtectionRule } from '../../services/permission/type';
import type { IProtectionConfig } from './utils/protection';
import {
    WorksheetProtectionRuleModel,
} from '../../services/permission/worksheet-permission/worksheet-permission-rule.model';
import { AddWorksheetProtectionMutation } from '../mutations/add-worksheet-protection.mutation';
import { prepareProtection } from './utils/protection';

export interface IAddWorksheetProtectionParams {
    unitId: string;
    rule: IWorksheetProtectionRule;
}

export interface IAddWorksheetProtectionConfigParams {
    unitId: string;
    subUnitId: string;
    config: IProtectionConfig;
}

export const AddWorksheetProtectionCommand: ICommand<
    IAddWorksheetProtectionParams | IAddWorksheetProtectionConfigParams,
    boolean | string
> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.add-worksheet-protection',
    async handler(accessor, params) {
        if (!params) return false;
        const { unitId } = params;
        const hasRule = 'rule' in params;
        if (hasRule ? params.rule?.unitId !== unitId : !params.config) return false;
        const subUnitId = hasRule ? params.rule.subUnitId : params.subUnitId;
        const context = prepareProtection(accessor, unitId, subUnitId);
        if (!context) return false;
        const model = accessor.get(WorksheetProtectionRuleModel);
        const commands = accessor.get(ICommandService);
        const canAdd = () => context.isCurrent() && !model.getRule(unitId, subUnitId);

        return context.queue.run(async () => {
            if (!canAdd()) return false;
            const rule = hasRule ? params.rule : await context.createRule(UnitObject.Worksheet, params.config);
            if (!rule || (!hasRule && !canAdd())) return false;
            if (!commands.syncExecuteCommand(AddWorksheetProtectionMutation.id, { unitId, subUnitId, rule })) return false;
            return hasRule ? true : rule.permissionId;
        });
    },
};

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

import type { ICommand, IMutationInfo, IRange } from '@univerjs/core';
import { CommandType, ICommandService, IUndoRedoService, sequenceExecute, Tools } from '@univerjs/core';
import { UnitObject } from '@univerjs/protocol';
import type { IRangeProtectionRule } from '../../models/range-protection-rule.model';
import type { IWorksheetProtectionRule } from '../../services/permission/type';
import { RangeProtectionRuleModel } from '../../models/range-protection-rule.model';
import {
    WorksheetProtectionRuleModel,
} from '../../services/permission/worksheet-permission/worksheet-permission-rule.model';
import { AddRangeProtectionMutation } from '../mutations/add-range-protection.mutation';
import { AddWorksheetProtectionMutation } from '../mutations/add-worksheet-protection.mutation';
import { DeleteRangeProtectionMutation } from '../mutations/delete-range-protection.mutation';
import { DeleteWorksheetProtectionMutation } from '../mutations/delete-worksheet-protection.mutation';
import { SetRangeProtectionMutation } from '../mutations/set-range-protection.mutation';
import { SetWorksheetProtectionMutation } from '../mutations/set-worksheet-protection.mutation';

export type IPermissionRule = (IRangeProtectionRule | IWorksheetProtectionRule) & { ranges: IRange[]; id: string };

export interface ISetProtectionParams {
    rule: IPermissionRule;
    oldRule: IPermissionRule;
}

export const SetProtectionCommand: ICommand<ISetProtectionParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-protection',
    async handler(accessor, params) {
        if (!params) {
            return false;
        }
        const commandService = accessor.get(ICommandService);
        const rangeProtectionRuleModel = accessor.get(RangeProtectionRuleModel);
        const { rule, oldRule } = params;
        const { unitId, subUnitId } = rule;
        const sameType = oldRule?.unitType === rule.unitType;

        if (oldRule) {
            const current = oldRule.unitType === UnitObject.Worksheet
                ? accessor.get(WorksheetProtectionRuleModel).getRule(unitId, subUnitId)
                : rangeProtectionRuleModel.getRule(unitId, subUnitId, oldRule.id);
            if (!current || current.permissionId !== oldRule.permissionId) return false;
            if (Tools.diffValue(current, rule)) return true;
        }

        if (rule.unitType === UnitObject.SelectRange) {
            const excludeId = sameType ? oldRule.id : undefined;
            if (rangeProtectionRuleModel.findConflictingRule(unitId, subUnitId, [rule], excludeId) !== -1) return false;
        }

        const redoMutations: IMutationInfo[] = [];

        if (sameType) {
            if (rule.unitType === UnitObject.Worksheet) {
                redoMutations.push({ id: SetWorksheetProtectionMutation.id, params: { unitId, subUnitId, rule } });
            } else {
                if (rule.id !== oldRule.id) return false;
                redoMutations.push({ id: SetRangeProtectionMutation.id, params: { unitId, subUnitId, rule, ruleId: rule.id } });
            }
        } else {
            // Install the replacement first. A gap with no protection would discard the worksheet points.
            if (rule.unitType === UnitObject.Worksheet) {
                if (accessor.get(WorksheetProtectionRuleModel).getRule(unitId, subUnitId)) return false;
                redoMutations.push({ id: AddWorksheetProtectionMutation.id, params: { unitId, subUnitId, rule } });
            } else if (rule.unitType === UnitObject.SelectRange) {
                rule.id = rangeProtectionRuleModel.createRuleId(unitId, subUnitId);
                redoMutations.push({ id: AddRangeProtectionMutation.id, params: { unitId, subUnitId, rules: [rule] } });
            } else {
                return false;
            }

            if (oldRule) {
                const worksheet = oldRule.unitType === UnitObject.Worksheet;
                redoMutations.push(worksheet
                    ? { id: DeleteWorksheetProtectionMutation.id, params: { unitId, subUnitId } }
                    : { id: DeleteRangeProtectionMutation.id, params: { unitId, subUnitId, ruleIds: [oldRule.id] } });
            }
        }

        if (!sequenceExecute(redoMutations, commandService).result) return false;
        accessor.get(IUndoRedoService).clearUndoRedo(unitId);
        return true;
    },
};

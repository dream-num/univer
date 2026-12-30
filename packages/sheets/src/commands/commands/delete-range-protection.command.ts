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
import type { IRangeProtectionRule } from '../../models/range-protection-rule.model';
import type { IDeleteRangeProtectionMutationParams } from '../mutations/delete-range-protection.mutation';
import { RangeProtectionRuleModel } from '../../models/range-protection-rule.model';
import { DeleteRangeProtectionMutation } from '../mutations/delete-range-protection.mutation';

export interface IDeleteRangeProtectionCommandParams {
    unitId: string;
    subUnitId: string;
    rule: IRangeProtectionRule;
}

export type DeleteRangeProtectionParams = IDeleteRangeProtectionCommandParams | IDeleteRangeProtectionMutationParams;

export function getRangeRulesToDelete(model: RangeProtectionRuleModel, params: DeleteRangeProtectionParams) {
    const { unitId, subUnitId } = params;
    if ('rule' in params && !params.rule) return;
    const ids = 'rule' in params ? [params.rule.id] : params.ruleIds;
    if (!Array.isArray(ids) || !ids.length) return;

    const rules: IRangeProtectionRule[] = [];
    for (const id of new Set(ids)) {
        const rule = model.getRule(unitId, subUnitId, id);
        if (!rule || ('rule' in params && params.rule.permissionId !== rule.permissionId)) return;
        rules.push(rule);
    }
    return rules;
}

export const DeleteRangeProtectionCommand: ICommand<DeleteRangeProtectionParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.delete-range-protection',
    handler(accessor, params) {
        if (!params) return false;

        const { unitId, subUnitId } = params;
        const rules = getRangeRulesToDelete(accessor.get(RangeProtectionRuleModel), params);
        if (!rules) return false;

        return accessor.get(ICommandService).syncExecuteCommand(DeleteRangeProtectionMutation.id, {
            unitId,
            subUnitId,
            ruleIds: rules.map((rule) => rule.id),
        });
    },
};

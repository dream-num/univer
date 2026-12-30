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

import type { ICommand, IRange } from '@univerjs/core';
import { CommandType, generateRandomId, ICommandService, Tools } from '@univerjs/core';
import { UnitObject } from '@univerjs/protocol';
import type { IRangeProtectionRule } from '../../models/range-protection-rule.model';
import type { IProtectionConfig } from './utils/protection';
import { RangeProtectionRuleModel } from '../../models/range-protection-rule.model';
import { AddRangeProtectionMutation } from '../mutations/add-range-protection.mutation';
import { prepareProtection } from './utils/protection';

export interface IAddRangeProtectionCommandParams {
    permissionId: string;
    rule: IRangeProtectionRule;
}

export interface IAddRangeProtectionBatchParams {
    unitId: string;
    subUnitId: string;
    rules: Array<IProtectionConfig & { ranges: IRange[] }>;
}

export const AddRangeProtectionCommand: ICommand<
    IAddRangeProtectionCommandParams | IAddRangeProtectionBatchParams,
    boolean | IRangeProtectionRule[]
> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.add-range-protection',
    async handler(accessor, params) {
        if (!params) return false;
        const hasRule = 'rule' in params;
        if (hasRule && (!params.rule || !params.permissionId)) return false;
        const { unitId, subUnitId } = hasRule ? params.rule : params;
        const configs = hasRule ? [params.rule] : params.rules;
        if (!Array.isArray(configs) || !configs.length) return false;

        const context = prepareProtection(accessor, unitId, subUnitId);
        if (!context) return false;
        const model = accessor.get(RangeProtectionRuleModel);
        const commands = accessor.get(ICommandService);
        const canAdd = () => context.isCurrent() && model.findConflictingRule(unitId, subUnitId, configs) === -1;

        return context.queue.run(async () => {
            // Validate the entire batch before creating the first policy.
            if (!canAdd()) return false;
            const rules: IRangeProtectionRule[] = [];
            if (hasRule) {
                const { ranges, description, viewState, editState, unitType } = params.rule;
                rules.push({
                    unitId,
                    subUnitId,
                    unitType,
                    ranges,
                    description,
                    viewState,
                    editState,
                    id: model.createRuleId(unitId, subUnitId),
                    permissionId: params.permissionId,
                });
            } else {
                for (const config of params.rules) {
                    const rule = await context.createRule(UnitObject.SelectRange, config);
                    if (!rule) return false;
                    rules.push({ ...rule, id: `ruleId_${generateRandomId(6)}`, ranges: config.ranges });
                }
                if (!canAdd()) return false;
            }

            const ok = commands.syncExecuteCommand(AddRangeProtectionMutation.id, { unitId, subUnitId, rules: Tools.deepClone(rules) });
            if (!ok) return false;
            return hasRule ? true : rules;
        });
    },
};

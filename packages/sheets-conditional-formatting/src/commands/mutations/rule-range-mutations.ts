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

import type { IAccessor, IMutationInfo, IRange } from '@univerjs/core';
import type { IConditionFormattingRule } from '../../models/type';
import type { ISetConditionalRuleMutationParams } from './set-conditional-rule.mutation';
import { createCfId } from '../../utils/create-cf-id';
import { rebaseRuleRanges } from '../../utils/rule-formulas';
import { AddConditionalRuleMutation, AddConditionalRuleMutationUndoFactory } from './add-conditional-rule.mutation';
import { MoveConditionalRuleMutation } from './move-conditional-rule.mutation';
import { SetConditionalRuleMutation, setConditionalRuleMutationUndoFactory } from './set-conditional-rule.mutation';

export function getRuleRangeMutations(
    accessor: IAccessor,
    params: ISetConditionalRuleMutationParams,
    ranges: IRange[],
    isNew = false
) {
    return getRuleGroupMutations(accessor, params, rebaseRuleRanges(accessor, params.rule, ranges), isNew);
}

export function getRuleGroupMutations(
    accessor: IAccessor,
    params: ISetConditionalRuleMutationParams,
    groups: IConditionFormattingRule[],
    isNew = false
) {
    const { unitId, subUnitId } = params;
    const redos: IMutationInfo[] = [];
    const undos: IMutationInfo[] = [];
    const [first, ...siblings] = groups;
    const firstParams = { ...params, rule: first };
    if (isNew) {
        redos.push({ id: AddConditionalRuleMutation.id, params: firstParams });
        undos.push(AddConditionalRuleMutationUndoFactory(accessor, firstParams));
    } else {
        redos.push({ id: SetConditionalRuleMutation.id, params: firstParams });
        undos.push(...setConditionalRuleMutationUndoFactory(accessor, firstParams));
    }

    for (const sibling of siblings) {
        const cfId = createCfId();
        const addParams = { unitId, subUnitId, rule: { ...sibling, cfId } };
        redos.push({ id: AddConditionalRuleMutation.id, params: addParams });
        // Add prepends a rule. Keep the split parts together at the original priority.
        redos.push({
            id: MoveConditionalRuleMutation.id,
            params: {
                unitId,
                subUnitId,
                start: { id: cfId, type: 'self' },
                end: { id: first.cfId, type: 'self' },
            },
        });
        undos.push(AddConditionalRuleMutationUndoFactory(accessor, addParams));
    }
    return { redos, undos };
}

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

import type { IMutation } from '@univerjs/core';
import { CommandType } from '@univerjs/core';
import { RangeProtectionRuleModel } from '../../models/range-protection-rule.model';
import { clearUnprotectedWorksheetPoints } from './set-worksheet-permission-points.mutation';

export interface IDeleteRangeProtectionMutationParams {
    ruleIds: string[];
    unitId: string;
    subUnitId: string;
};

export const DeleteRangeProtectionMutation: IMutation<IDeleteRangeProtectionMutationParams> = {
    id: 'sheet.mutation.delete-range-protection',
    type: CommandType.MUTATION,
    handler: (accessor, params) => {
        const { unitId, subUnitId, ruleIds } = params;
        const selectionProtectionRuleModel = accessor.get(RangeProtectionRuleModel);
        const hadRanges = selectionProtectionRuleModel.getSubunitRuleListLength(unitId, subUnitId) > 0;
        for (const id of ruleIds) {
            selectionProtectionRuleModel.deleteRule(unitId, subUnitId, id);
        }
        if (hadRanges) {
            clearUnprotectedWorksheetPoints(accessor, unitId, subUnitId);
        }
        return true;
    },
};

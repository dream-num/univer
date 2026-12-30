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

import type { IAccessor, IMutation } from '@univerjs/core';
import { CommandType } from '@univerjs/core';
import type { IWorksheetProtectionPointRule } from '../../services/permission/type';
import { RangeProtectionRuleModel } from '../../models/range-protection-rule.model';
import {
    WorksheetProtectionPointModel,
} from '../../services/permission/worksheet-permission/worksheet-permission-point.model';
import {
    WorksheetProtectionRuleModel,
} from '../../services/permission/worksheet-permission/worksheet-permission-rule.model';

export interface ISetWorksheetPermissionPointsMutationParams {
    rule: IWorksheetProtectionPointRule;
    unitId: string;
    subUnitId: string;
}

export const SetWorksheetPermissionPointsMutation: IMutation<ISetWorksheetPermissionPointsMutationParams> = {
    id: 'sheet.mutation.set-worksheet-permission-points',
    type: CommandType.MUTATION,
    handler: (accessor, params) => {
        const { rule } = params;
        const worksheetProtectionPointRuleModel = accessor.get(WorksheetProtectionPointModel);
        worksheetProtectionPointRuleModel.addRule(rule);
        return true;
    },
};

// A worksheet's point settings belong to all its protections, regardless of which one was created first.
export function clearUnprotectedWorksheetPoints(accessor: IAccessor, unitId: string, subUnitId: string) {
    if (accessor.get(RangeProtectionRuleModel).getSubunitRuleListLength(unitId, subUnitId)
        || accessor.get(WorksheetProtectionRuleModel).getRule(unitId, subUnitId)) {
        return;
    }
    accessor.get(WorksheetProtectionPointModel).deleteRule(unitId, subUnitId);
}

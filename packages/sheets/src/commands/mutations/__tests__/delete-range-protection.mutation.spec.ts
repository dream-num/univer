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

import { ICommandService } from '@univerjs/core';
import { UnitObject } from '@univerjs/protocol';
import { describe, expect, it } from 'vitest';
import type { IRangeProtectionRule } from '../../../models/range-protection-rule.model';
import { EditStateEnum, RangeProtectionRuleModel, ViewStateEnum } from '../../../models/range-protection-rule.model';
import {
    WorksheetProtectionPointModel,
} from '../../../services/permission/worksheet-permission/worksheet-permission-point.model';
import {
    WorksheetProtectionRuleModel,
} from '../../../services/permission/worksheet-permission/worksheet-permission-rule.model';
import { AddRangeProtectionMutation } from '../add-range-protection.mutation';
import { DeleteRangeProtectionMutation } from '../delete-range-protection.mutation';
import { SetRangeProtectionMutation } from '../set-range-protection.mutation';
import { createCommandTestBed } from './create-command-test-bed';

describe('DeleteRangeProtectionMutation', () => {
    it('removes both the updated and unchanged range rules in one operation', ({ onTestFinished }) => {
        const bed = createCommandTestBed(undefined, [
            [RangeProtectionRuleModel],
            [WorksheetProtectionRuleModel],
            [WorksheetProtectionPointModel],
        ]);
        onTestFinished(() => bed.univer.dispose());
        const commands = bed.get(ICommandService);
        commands.registerCommand(AddRangeProtectionMutation);
        commands.registerCommand(SetRangeProtectionMutation);
        commands.registerCommand(DeleteRangeProtectionMutation);

        const model = bed.get(RangeProtectionRuleModel);
        const unitId = bed.sheet.getUnitId();
        const subUnitId = bed.sheet.getActiveSheet().getSheetId();
        const first: IRangeProtectionRule = {
            unitId,
            subUnitId,
            id: 'rule-1',
            permissionId: 'permission-1',
            ranges: [{ startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 }],
            unitType: UnitObject.SelectRange,
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.OnlyMe,
        };
        const second = {
            ...first,
            id: 'rule-2',
            permissionId: 'permission-2',
            ranges: [{ startRow: 3, endRow: 3, startColumn: 2, endColumn: 4 }],
        };
        const add = { unitId, subUnitId, rules: [first, second] };
        expect(commands.syncExecuteCommand(AddRangeProtectionMutation.id, add)).toBe(true);
        expect(model.getSubunitRuleList(unitId, subUnitId)).toEqual([first, second]);

        const updated = { ...first, description: 'locked for planning' };
        const update = { unitId, subUnitId, ruleId: first.id, rule: updated };
        expect(commands.syncExecuteCommand(SetRangeProtectionMutation.id, update)).toBe(true);
        expect(model.getRule(unitId, subUnitId, first.id)).toEqual(updated);

        const remove = { unitId, subUnitId, ruleIds: [first.id, second.id] };
        expect(commands.syncExecuteCommand(DeleteRangeProtectionMutation.id, remove)).toBe(true);
        expect(model.getSubunitRuleList(unitId, subUnitId)).toEqual([]);
    });
});

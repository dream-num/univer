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

import { IAuthzIoService, ICommandService, IUndoRedoService } from '@univerjs/core';
import { UnitObject } from '@univerjs/protocol';
import { expect, it, onTestFinished, vi } from 'vitest';
import { EditStateEnum, RangeProtectionRuleModel, ViewStateEnum } from '../../../models/range-protection-rule.model';
import { AddRangeProtectionMutation } from '../../mutations/add-range-protection.mutation';
import { AddRangeProtectionCommand } from '../add-range-protection.command';
import { createCommandTestBed } from './create-command-test-bed';

it('binds the supplied range permission once and refuses a conflicting batch before creating policies', async () => {
    const { get, univer } = createCommandTestBed();
    onTestFinished(() => univer.dispose());
    const commands = get(ICommandService);
    commands.registerCommand(AddRangeProtectionCommand);
    commands.registerCommand(AddRangeProtectionMutation);
    const create = vi.spyOn(get(IAuthzIoService), 'create');
    const target = { unitId: 'test', subUnitId: 'sheet1' };
    const rule = {
        ...target,
        id: 'source',
        unitType: UnitObject.SelectRange,
        permissionId: 'old',
        ranges: [{ startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 }],
        viewState: ViewStateEnum.OthersCanView,
        editState: EditStateEnum.OnlyMe,
        description: 'financial input cells',
    };
    const params: NonNullable<Parameters<typeof AddRangeProtectionCommand.handler>[1]> = { rule, permissionId: 'existing' };
    const id = AddRangeProtectionCommand.id;
    expect(await commands.executeCommand(id, params)).toBe(true);
    const model = get(RangeProtectionRuleModel);
    const [saved] = model.getSubunitRuleList(target.unitId, target.subUnitId);
    expect(saved).toEqual({ ...params.rule, id: saved.id, permissionId: params.permissionId });
    expect(saved.id).not.toBe(rule.id);

    const free = { ...rule, ranges: [{ startRow: 3, endRow: 4, startColumn: 0, endColumn: 1 }] };
    expect(await commands.executeCommand(id, { ...target, rules: [free, rule] })).toBe(false);
    expect(await commands.executeCommand(id)).toBe(false);
    expect(model.getSubunitRuleList(target.unitId, target.subUnitId)).toEqual([saved]);
    expect(create).not.toHaveBeenCalled();
    expect(get(IUndoRedoService).getUndoRedoStatus(target.unitId)).toEqual({ undos: 0, redos: 0 });
});

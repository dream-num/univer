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
import { EditStateEnum, ViewStateEnum } from '../../../models/range-protection-rule.model';
import {
    WorksheetProtectionRuleModel,
} from '../../../services/permission/worksheet-permission/worksheet-permission-rule.model';
import { AddWorksheetProtectionMutation } from '../../mutations/add-worksheet-protection.mutation';
import { AddWorksheetProtectionCommand } from '../add-worksheet-protection.command';
import { createCommandTestBed } from './create-command-test-bed';

it('binds an existing worksheet permission without creating a second policy for a concurrent request', async () => {
    const { get, univer } = createCommandTestBed();
    onTestFinished(() => univer.dispose());
    const commands = get(ICommandService);
    commands.registerCommand(AddWorksheetProtectionCommand);
    commands.registerCommand(AddWorksheetProtectionMutation);
    const create = vi.spyOn(get(IAuthzIoService), 'create');
    const unitId = 'test';
    const subUnitId = 'sheet1';
    const config = { viewState: ViewStateEnum.OthersCanView, editState: EditStateEnum.OnlyMe };
    const rule = { ...config, unitId, subUnitId, unitType: UnitObject.Worksheet, permissionId: 'existing' };
    const params: NonNullable<Parameters<typeof AddWorksheetProtectionCommand.handler>[1]> = { unitId, rule };
    const id = AddWorksheetProtectionCommand.id;
    expect(await Promise.all([
        commands.executeCommand(id, params),
        commands.executeCommand(id, { unitId, subUnitId, config }),
    ])).toEqual([true, false]);
    expect(await commands.executeCommand(id)).toBe(false);
    expect(get(WorksheetProtectionRuleModel).getRule(unitId, subUnitId)).toEqual(params.rule);
    expect(create).not.toHaveBeenCalled();
    expect(get(IUndoRedoService).getUndoRedoStatus(unitId)).toEqual({ undos: 0, redos: 0 });
});

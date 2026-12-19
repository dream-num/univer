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

import { CustomCommandExecutionError, ICommandService, IUndoRedoService, RedoCommand, UndoCommand } from '@univerjs/core';
import {
    DefinedNamesService,
    IDefinedNamesService,
    RemoveDefinedNameMutation,
    SetDefinedNameMutation,
} from '@univerjs/engine-formula';
import { describe, expect, it, onTestFinished } from 'vitest';
import { InsertDefinedNameCommand } from '../insert-defined-name.command';
import { createCommandTestBed } from './create-command-test-bed';

function createDefinedNameTestBed() {
    const bed = createCommandTestBed(undefined, [[IDefinedNamesService, { useClass: DefinedNamesService }]]);
    onTestFinished(() => bed.univer.dispose());
    const commands = bed.get(ICommandService);
    commands.registerCommand(InsertDefinedNameCommand);
    commands.registerCommand(SetDefinedNameMutation);
    commands.registerCommand(RemoveDefinedNameMutation);
    return { commands, names: bed.get(IDefinedNamesService), history: bed.get(IUndoRedoService) };
}

const revenue = { unitId: 'test', id: 'revenue', name: 'Revenue', formulaOrRefString: 'sheet1!$A$1' };

describe('InsertDefinedNameCommand', () => {
    it('keeps only the successful insertion in the undo history', async () => {
        const { commands, names } = createDefinedNameTestBed();
        expect(commands.syncExecuteCommand(InsertDefinedNameCommand.id, revenue)).toBe(true);
        expect(commands.syncExecuteCommand(InsertDefinedNameCommand.id, { ...revenue, id: 'duplicate', name: ' REVENUE ' })).toBe(false);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(names.hasDefinedName(revenue.unitId)).toBe(false);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(names.getValueByName(revenue.unitId, revenue.name)?.id).toBe(revenue.id);
    });

    it('leaves nothing to undo when the request is missing or the mutation is denied', () => {
        const { commands, names, history } = createDefinedNameTestBed();
        commands.beforeCommandExecuted((command) => {
            if (command.id === SetDefinedNameMutation.id) {
                throw new CustomCommandExecutionError('Permission denied');
            }
        });
        expect(commands.syncExecuteCommand(InsertDefinedNameCommand.id)).toBe(false);
        expect(commands.syncExecuteCommand(InsertDefinedNameCommand.id, revenue)).toBe(false);
        expect(names.hasDefinedName(revenue.unitId)).toBe(false);
        expect(history.getUndoRedoStatus(revenue.unitId)).toEqual({ undos: 0, redos: 0 });
    });
});

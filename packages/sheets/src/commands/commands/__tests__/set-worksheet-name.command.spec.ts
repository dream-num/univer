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

import type { ICommandInfo, Injector, Univer, Workbook } from '@univerjs/core';
import { ICommandService, IUniverInstanceService, RedoCommand, UndoCommand, UniverInstanceType } from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SetWorksheetNameMutation } from '../../mutations/set-worksheet-name.mutation';
import { SetWorksheetNameCommand } from '../set-worksheet-name.command';
import { createCommandTestBed } from './create-command-test-bed';

describe('Test set worksheet name commands', () => {
    let univer: Univer;
    let get: Injector['get'];
    let commandService: ICommandService;

    beforeEach(() => {
        const testBed = createCommandTestBed();
        univer = testBed.univer;
        get = testBed.get;

        commandService = get(ICommandService);
        commandService.registerCommand(SetWorksheetNameMutation);
        commandService.registerCommand(SetWorksheetNameCommand);
    });

    afterEach(() => {
        univer.dispose();
    });

    describe('set worksheet name', () => {
        describe('set worksheet name', async () => {
            it('rejects names taken by another sheet without adding an undo step', async () => {
                const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
                workbook.addWorksheet('other', 1, { name: 'Report' });
                const rename = (name: string) => commandService.executeCommand(SetWorksheetNameCommand.id, {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    name,
                });

                expect(await rename('SHEET1')).toBe(true);
                expect(await rename('Report')).toBe(false);
                expect(await rename('REPORT')).toBe(false);
                expect(workbook.getSheetsName()).toEqual(['SHEET1', 'Report']);
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(workbook.getSheetsName()).toEqual(['sheet1', 'Report']);
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(workbook.getSheetsName()).toEqual(['SHEET1', 'Report']);
            });

            it.each([
                ['Σ', 'ς', false],
                ['Straße', 'STRASSE', false],
                ['ガ', 'ｶﾞ', false],
                ['Café', 'Cafe\u0301', false],
                ['Café', 'Cafe', true],
                ['I', 'ı', true],
                ['S', 'ſ', true],
            ] as const)('renames with %s present and %s requested', (existing, requested, allowed) => {
                const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
                workbook.addWorksheet('other', 1, { name: existing });

                expect(commandService.syncExecuteCommand(SetWorksheetNameCommand.id, {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    name: requested,
                })).toBe(allowed);
                expect(workbook.getSheetsName()).toEqual([allowed ? requested : 'sheet1', existing]);
            });

            it('carries the previous name through rename and undo/redo', async () => {
                const mutations: ICommandInfo[] = [];
                const listener = commandService.onMutationExecutedForCollab((mutation) => {
                    if (mutation.id === SetWorksheetNameMutation.id) {
                        mutations.push({ ...mutation, params: { ...mutation.params } });
                    }
                });
                try {
                    expect(await commandService.executeCommand(SetWorksheetNameCommand.id, {
                        unitId: 'test',
                        subUnitId: 'sheet1',
                        name: 'Sheet2',
                    })).toBe(true);
                    expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
                    expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
                    expect(mutations.map((mutation) => mutation.params)).toMatchObject([
                        { oldName: 'sheet1', name: 'Sheet2' },
                        // Undo the rename: Sheet2 -> sheet1.
                        { oldName: 'Sheet2', name: 'sheet1' },
                        // Redo the rename: sheet1 -> Sheet2.
                        { oldName: 'sheet1', name: 'Sheet2' },
                    ]);
                } finally {
                    listener.dispose();
                }
            });
        });
    });
});

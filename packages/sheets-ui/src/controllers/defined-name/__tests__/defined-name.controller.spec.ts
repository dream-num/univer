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

import { ICommandService, LocaleType } from '@univerjs/core';
import { DefinedNamesService, IDefinedNamesService } from '@univerjs/engine-formula';
import {
    ScrollToCellOperation,
    SetWorksheetActivateCommand,
    SetWorksheetActiveOperation,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import { describe, expect, it, vi } from 'vitest';
import { createCommandTestBed } from '../../../commands/commands/__tests__/create-command-test-bed';
import { SheetsDefinedNameController } from '../defined-name.controller';

describe('SheetsDefinedNameController', () => {
    it('focuses the first referenced sheet and selects all its areas', async () => {
        const { univer, get, sheet } = createCommandTestBed({
            id: 'test',
            appVersion: '1.0',
            locale: LocaleType.EN_US,
            name: 'Test',
            styles: {},
            sheetOrder: ['other', 'east-west'],
            sheets: {
                other: { id: 'other', name: 'Sheet1' },
                'east-west': { id: 'east-west', name: 'East,West' },
            },
        }, [[IDefinedNamesService, { useClass: DefinedNamesService }], [SheetsDefinedNameController]]);

        try {
            const commands = get(ICommandService);
            commands.registerCommand(SetWorksheetActivateCommand);
            commands.registerCommand(SetWorksheetActiveOperation);
            commands.registerCommand(ScrollToCellOperation);
            get(SheetsDefinedNameController);
            const names = get(IDefinedNamesService);
            names.registerDefinedName('test', {
                id: 'regions',
                name: 'Regions',
                formulaOrRefString: "='East,West'!B2,'East,West'!$D$4,Sheet1!A1",
            });
            names.focusRange('test', 'regions');

            await vi.waitFor(() => {
                expect(sheet.getActiveSheet().getSheetId()).toBe('east-west');
                expect(get(SheetsSelectionsService).getCurrentSelections()).toMatchObject([
                    { range: { startRow: 1, startColumn: 1 }, primary: null },
                    { range: { startRow: 3, startColumn: 3 }, primary: { actualRow: 3, actualColumn: 3 } },
                ]);
            });
        } finally {
            univer.dispose();
        }
    });
});

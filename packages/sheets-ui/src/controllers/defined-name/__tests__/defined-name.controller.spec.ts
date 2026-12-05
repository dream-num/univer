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

import { ICommandService, LocaleService, LocaleType } from '@univerjs/core';
import { DefinedNamesService, IDefinedNamesService } from '@univerjs/engine-formula';
import {
    ScrollToCellOperation,
    SetSelectionsOperation,
    SetWorksheetActivateCommand,
    SetWorksheetActiveOperation,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import { describe, expect, it, vi } from 'vitest';
import { createCommandTestBed } from '../../../commands/commands/__tests__/create-command-test-bed';
import { SheetsDefinedNameController } from '../defined-name.controller';

function createDefinedNameTestBed() {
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
    const locale = get(LocaleService);
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    const commands = get(ICommandService);
    commands.registerCommand(SetWorksheetActivateCommand);
    commands.registerCommand(SetWorksheetActiveOperation);
    commands.registerCommand(SetSelectionsOperation);
    commands.registerCommand(ScrollToCellOperation);
    const names = get(IDefinedNamesService);
    names.registerDefinedName('test', {
        id: 'regions',
        name: 'Regions',
        formulaOrRefString: "='East,West'!B2,'East,West'!$D$4,Sheet1!A1",
    });
    return { univer, sheet, names, get, selections: get(SheetsSelectionsService) };
}

describe('SheetsDefinedNameController', () => {
    it('focuses the first referenced sheet and selects all its areas', async () => {
        const { univer, sheet, names, selections, get } = createDefinedNameTestBed();
        get(SheetsDefinedNameController);
        try {
            names.focusRange('test', 'regions');

            await vi.waitFor(() => {
                expect(sheet.getActiveSheet().getSheetId()).toBe('east-west');
                expect(selections.getCurrentSelections()).toMatchObject([
                    { range: { startRow: 1, startColumn: 1 }, primary: null },
                    { range: { startRow: 3, startColumn: 3 }, primary: { actualRow: 3, actualColumn: 3 } },
                ]);
            });
        } finally {
            univer.dispose();
        }
    });

    it('keeps the last requested name selected when a sheet switch is pending', async () => {
        const { univer, sheet, names, selections, get } = createDefinedNameTestBed();
        get(SheetsDefinedNameController);
        vi.useFakeTimers();
        try {
            names.registerDefinedName('test', { id: 'home', name: 'Home', formulaOrRefString: 'Sheet1!F6' });
            names.focusRange('test', 'regions');
            names.focusRange('test', 'home');
            await vi.runAllTimersAsync();

            expect(sheet.getActiveSheet().getSheetId()).toBe('other');
            expect(selections.getCurrentSelections()).toMatchObject([{ range: { startRow: 5, startColumn: 5 } }]);
        } finally {
            vi.useRealTimers();
            univer.dispose();
        }
    });

    it('does not apply a pending selection after controller disposal', async () => {
        const { univer, names, selections, get } = createDefinedNameTestBed();
        const controller = get(SheetsDefinedNameController);
        vi.useFakeTimers();
        try {
            const previous = [...selections.getWorkbookSelections('test').getSelectionsOfWorksheet('east-west')];
            names.focusRange('test', 'regions');
            controller.dispose();
            await vi.runAllTimersAsync();

            expect(selections.getWorkbookSelections('test').getSelectionsOfWorksheet('east-west')).toEqual(previous);
        } finally {
            vi.useRealTimers();
            univer.dispose();
        }
    });
});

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

import { HorizontalAlign, ICommandService, RedoCommand, UndoCommand } from '@univerjs/core';
import {
    SetHorizontalTextAlignCommand,
    SetRangeValuesMutation,
    SetSelectionsOperation,
    SetStyleCommand,
    SheetSkeletonService,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import { describe, expect, it } from 'vitest';
import { createCommandTestBed } from '../../commands/commands/__tests__/create-command-test-bed';
import { sheetsUIIcons } from '../../controllers/sheets-ui-icons';
import { HORIZONTAL_ALIGN_CHILDREN, HorizontalAlignMenuItemFactory } from '../menu';

describe('horizontal align menu', () => {
    it('includes the distributed alignment option with a registered icon', () => {
        const distributedOption = HORIZONTAL_ALIGN_CHILDREN.find(
            (item) => item.value === HorizontalAlign.DISTRIBUTED
        );

        expect(distributedOption).toEqual({
            label: 'sheets-ui.align.distributed',
            icon: 'AlignTextBothIcon',
            value: HorizontalAlign.DISTRIBUTED,
        });
        expect(sheetsUIIcons.AlignTextBothIcon).toBeDefined();
    });

    it('updates cell style and selector state when selecting distributed alignment and supports undo/redo', async () => {
        const testBed = createCommandTestBed(undefined, [[SheetSkeletonService]]);
        const commandService = testBed.get(ICommandService);
        const selectionService = testBed.get(SheetsSelectionsService);

        [
            SetHorizontalTextAlignCommand,
            SetStyleCommand,
            SetRangeValuesMutation,
            SetSelectionsOperation,
        ].forEach((command) => commandService.registerCommand(command));

        const sheet = testBed.sheet.getActiveSheet();
        selectionService.addSelections([
            {
                range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
                primary: {
                    startRow: 0,
                    endRow: 0,
                    startColumn: 0,
                    endColumn: 0,
                    actualRow: 0,
                    actualColumn: 0,
                    isMerged: false,
                    isMergedMainCell: false,
                },
                style: null,
            },
        ]);

        const menu = HorizontalAlignMenuItemFactory(testBed.univer.__getInjector());
        const values: HorizontalAlign[] = [];
        const subscription = menu.value$!.subscribe((val) => values.push(val));

        try {
            expect(values.at(-1)).toBe(HorizontalAlign.UNSPECIFIED);

            await commandService.executeCommand(menu.id, {
                value: HorizontalAlign.DISTRIBUTED,
            });

            expect(sheet.getRange(0, 0).getHorizontalAlignment()).toBe(HorizontalAlign.DISTRIBUTED);
            expect(values.at(-1)).toBe(HorizontalAlign.DISTRIBUTED);

            await commandService.executeCommand(UndoCommand.id);
            expect(sheet.getRange(0, 0).getHorizontalAlignment()).toBe(HorizontalAlign.UNSPECIFIED);

            await commandService.executeCommand(RedoCommand.id);
            expect(sheet.getRange(0, 0).getHorizontalAlignment()).toBe(HorizontalAlign.DISTRIBUTED);

            selectionService.setSelections([
                {
                    range: { startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 },
                    primary: {
                        startRow: 0,
                        endRow: 0,
                        startColumn: 1,
                        endColumn: 1,
                        actualRow: 0,
                        actualColumn: 1,
                        isMerged: false,
                        isMergedMainCell: false,
                    },
                    style: null,
                },
            ]);
            commandService.syncExecuteCommand(SetSelectionsOperation.id, {
                unitId: testBed.sheet.getUnitId(),
                subUnitId: sheet.getSheetId(),
                selections: selectionService.getCurrentSelections(),
            });
            expect(values.at(-1)).toBe(HorizontalAlign.UNSPECIFIED);
        } finally {
            subscription.unsubscribe();
            testBed.univer.dispose();
        }
    });
});

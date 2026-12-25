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

import type { IWorkbookData, Univer } from '@univerjs/core';
import {
    CellValueType,
    ICommandService,
    LocaleType,
    RedoCommand,
    UndoCommand,
} from '@univerjs/core';
import { afterEach, describe, expect, it } from 'vitest';
import { SetRangeValuesMutation } from '../../mutations/set-range-values.mutation';
import { SetRangeValuesCommand } from '../set-range-values.command';
import { createCommandTestBed } from './create-command-test-bed';

function createImportedArrayWorkbook(): IWorkbookData {
    return {
        id: 'test',
        appVersion: '3.0.0-alpha',
        sheets: {
            sheet1: {
                id: 'sheet1',
                name: 'Sheet1',
                rowCount: 20,
                columnCount: 10,
                cellData: {
                    0: {
                        0: {
                            f: '=SEQUENCE(3)',
                            v: 1,
                            t: CellValueType.NUMBER,
                            ref: 'A1:A3',
                            ft: 2,
                            fd: 1,
                        },
                    },
                },
            },
        },
        locale: LocaleType.EN_US,
        name: '',
        sheetOrder: ['sheet1'],
        styles: {},
    };
}

describe('Array formula anchor ref cleanup on edit/clear', () => {
    let univer: Univer;

    afterEach(() => {
        univer?.dispose();
    });

    it('clears anchor ref when anchor formula is replaced with a scalar formula and restores on undo', async () => {
        const testBed = createCommandTestBed(createImportedArrayWorkbook());
        univer = testBed.univer;
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getSheetBySheetId('sheet1')!;

        commandService.registerCommand(SetRangeValuesCommand);
        commandService.registerCommand(SetRangeValuesMutation);

        await commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            value: { f: '=1+1', v: null },
        });

        expect(worksheet.getCellRaw(0, 0)).toEqual({ f: '=1+1' });

        await commandService.executeCommand(UndoCommand.id);
        expect(worksheet.getCellRaw(0, 0)?.ref).toBe('A1:A3');
        expect(worksheet.getCellRaw(0, 0)?.ft).toBe(2);
        expect(worksheet.getCellRaw(0, 0)?.fd).toBe(1);

        await commandService.executeCommand(RedoCommand.id);
        expect(worksheet.getCellRaw(0, 0)).toEqual({ f: '=1+1' });
    });

    it('clears anchor ref when anchor formula is cleared via SetRangeValuesCommand', async () => {
        const testBed = createCommandTestBed(createImportedArrayWorkbook());
        univer = testBed.univer;
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getSheetBySheetId('sheet1')!;

        commandService.registerCommand(SetRangeValuesCommand);
        commandService.registerCommand(SetRangeValuesMutation);

        await commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            value: { f: null, v: null, p: null, si: null },
        });

        expect(worksheet.getCellRaw(0, 0)).toBeUndefined();
    });

    it('retains ref on internal SetRangeValuesMutation formula offset updates', async () => {
        const testBed = createCommandTestBed(createImportedArrayWorkbook());
        univer = testBed.univer;
        const commandService = testBed.get(ICommandService);
        const worksheet = testBed.sheet.getSheetBySheetId('sheet1')!;

        commandService.registerCommand(SetRangeValuesMutation);

        await commandService.executeCommand(SetRangeValuesMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            cellValue: {
                0: {
                    0: { f: '=SEQUENCE(3)+0' },
                },
            },
        });

        expect(worksheet.getCellRaw(0, 0)?.ref).toBe('A1:A3');
        expect(worksheet.getCellRaw(0, 0)?.ft).toBe(2);
        expect(worksheet.getCellRaw(0, 0)?.fd).toBe(1);
    });
});

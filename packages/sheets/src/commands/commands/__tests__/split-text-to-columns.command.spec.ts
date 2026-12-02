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

import { ICommandService, LocaleService, LocaleType, RedoCommand, UndoCommand } from '@univerjs/core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { SplitDelimiterEnum } from '../../../basics/split-range-text';
import { SheetInterceptorService } from '../../../services/sheet-interceptor/sheet-interceptor.service';
import { InsertColMutation } from '../../mutations/insert-row-col.mutation';
import { RemoveColMutation } from '../../mutations/remove-row-col.mutation';
import { SetRangeValuesMutation } from '../../mutations/set-range-values.mutation';
import { InsertColCommand } from '../insert-row-col.command';
import { SplitTextToColumnsCommand } from '../split-text-to-columns.command';
import { createCommandTestBed } from './create-command-test-bed';

describe('SplitTextToColumnsCommand', () => {
    it('applies column insertion interceptors only when splitting grows the sheet and replays them through undo and redo', () => {
        const unitId = 'test';
        const subUnitId = 'sheet';
        const bed = createCommandTestBed({
            id: unitId,
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: [subUnitId],
            sheets: {
                [subUnitId]: { id: subUnitId, rowCount: 4, columnCount: 3, cellData: { 0: { 1: { v: 'North,West,East' } }, 1: { 0: { v: 'A,B' } } } },
            },
        });
        onTestFinished(() => bed.univer.dispose());
        const locale = bed.get(LocaleService);
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        const commands = bed.get(ICommandService);
        for (const command of [SplitTextToColumnsCommand, InsertColMutation, RemoveColMutation, SetRangeValuesMutation]) {
            commands.registerCommand(command);
        }
        const markInsertion = (value: string | null) => ({
            id: SetRangeValuesMutation.id,
            params: { unitId, subUnitId, cellValue: { 3: { 0: { v: value } } } },
        });
        const registration = bed.get(SheetInterceptorService).interceptCommand({
            getMutations: (command) => command.id === InsertColCommand.id
                ? { redos: [markInsertion('added columns')], undos: [markInsertion(null)] }
                : { redos: [], undos: [] },
        });
        onTestFinished(() => registration.dispose());
        const worksheet = bed.sheet.getActiveSheet()!;
        const split = (row: number, column: number) => commands.syncExecuteCommand(SplitTextToColumnsCommand.id, {
            unitId,
            subUnitId,
            delimiter: SplitDelimiterEnum.Comma,
            range: { startRow: row, endRow: row, startColumn: column, endColumn: column },
        });
        expect(split(1, 0)).toBe(true);
        expect(worksheet.getCellRaw(3, 0)?.v).toBeUndefined();

        expect(split(0, 1)).toBe(true);
        expect(worksheet.getCellRaw(0, 3)?.v).toBe('East');
        expect(worksheet.getCellRaw(3, 0)?.v).toBe('added columns');
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getColumnCount()).toBe(3);
        expect(worksheet.getCellRaw(0, 1)?.v).toBe('North,West,East');
        expect(worksheet.getCellRaw(3, 0)?.v ?? null).toBeNull();
        expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(0, 3)?.v).toBe('East');
        expect(worksheet.getCellRaw(3, 0)?.v).toBe('added columns');
    });
});

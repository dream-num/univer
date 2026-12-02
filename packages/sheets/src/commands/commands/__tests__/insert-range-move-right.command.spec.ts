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

import type { ICellData } from '@univerjs/core';
import { ICommandService, LocaleService, LocaleType, RedoCommand, UndoCommand } from '@univerjs/core';
import { describe, expect, it, onTestFinished } from 'vitest';
import enUS from '../../../locale/en-US';
import { SheetInterceptorService } from '../../../services/sheet-interceptor/sheet-interceptor.service';
import { InsertColMutation } from '../../mutations/insert-row-col.mutation';
import { MoveRangeMutation } from '../../mutations/move-range.mutation';
import { RemoveColMutation } from '../../mutations/remove-row-col.mutation';
import { SetRangeValuesMutation } from '../../mutations/set-range-values.mutation';
import { SetSelectionsOperation } from '../../operations/selection.operation';
import { InsertRangeMoveRightCommand } from '../insert-range-move-right.command';
import { InsertColCommand } from '../insert-row-col.command';
import { createCommandTestBed } from './create-command-test-bed';

describe('InsertRangeMoveRightCommand', () => {
    it('runs the column interceptor around automatic expansion and preserves its undo order', async () => {
        const unitId = 'test';
        const subUnitId = 'sheet';
        const columnCount = 3;
        const bed = createCommandTestBed({
            id: unitId,
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: [subUnitId],
            sheets: {
                [subUnitId]: { id: subUnitId, rowCount: 3, columnCount, cellData: { 0: { 2: { v: 'tail' } } } },
            },
        });
        onTestFinished(() => bed.univer.dispose());
        const locale = bed.get(LocaleService);
        locale.load({ [LocaleType.EN_US]: enUS });
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        const commandService = bed.get(ICommandService);
        for (const command of [InsertRangeMoveRightCommand, InsertColMutation, RemoveColMutation, SetSelectionsOperation, SetRangeValuesMutation, MoveRangeMutation]) {
            commandService.registerCommand(command);
        }
        const worksheet = bed.sheet.getActiveSheet()!;
        const write = (value: string | null) => ({
            id: SetRangeValuesMutation.id,
            params: { unitId, subUnitId, cellValue: { 2: { 0: { v: value } } } },
        });
        const beforeInsert = write('before insertion');
        const afterInsert = write('after insertion');
        const beforeRemove = write('before removal');
        const afterRemove = write('after removal');
        const clear = write(null);
        const interceptor = bed.get(SheetInterceptorService).interceptCommand({
            getMutations: ({ id, params }) => {
                if (id !== InsertColCommand.id) {
                    return { redos: [], undos: [] };
                }
                expect(params).toMatchObject({ unitId, subUnitId, range: { startRow: 0, endRow: 0, startColumn: 3, endColumn: 3 } });
                return {
                    preRedos: [beforeInsert],
                    redos: [afterInsert],
                    preUndos: [beforeRemove],
                    undos: [afterRemove, clear],
                };
            },
        });
        onTestFinished(() => interceptor.dispose());
        const markerWrites = [beforeInsert, afterInsert, beforeRemove, afterRemove, clear];
        const writes: Array<{ value: ICellData['v']; columns: number }> = [];
        const listener = commandService.onCommandExecuted(({ params }) => {
            if (markerWrites.some((write) => write.params === params)) {
                writes.push({ value: worksheet.getCellRaw(2, 0)?.v ?? null, columns: worksheet.getColumnCount() });
            }
        });
        onTestFinished(() => listener.dispose());

        expect(await commandService.executeCommand(InsertRangeMoveRightCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 2, endColumn: 2 },
        })).toBe(true);
        expect(worksheet.getCellRaw(0, 3)?.v).toBe('tail');
        expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(0, 2)?.v).toBe('tail');
        expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(0, 3)?.v).toBe('tail');
        expect(writes).toEqual([
            { value: 'before insertion', columns: columnCount },
            { value: 'after insertion', columns: columnCount + 1 },
            { value: 'before removal', columns: columnCount + 1 },
            { value: 'after removal', columns: columnCount },
            { value: null, columns: columnCount },
            { value: 'before insertion', columns: columnCount },
            { value: 'after insertion', columns: columnCount + 1 },
        ]);
    });
});

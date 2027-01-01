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

import {
    CustomCommandExecutionError,
    ICommandService,
    IUndoRedoService,
    RedoCommand,
    UndoCommand,
} from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { RuntimeSpanService } from '../../../services/runtime-span/runtime-span.service';
import { ReorderRangeMutation } from '../../mutations/reorder-range.mutation';
import { ReorderRangeCommand } from '../reorder-range.command';
import { createCommandTestBed } from './create-command-test-bed';

describe('ReorderRangeCommand', () => {
    it('preserves worksheet values and undo history when the reorder mutation is rejected', () => {
        const fixture = createCommandTestBed();
        try {
            const commands = fixture.get(ICommandService);
            commands.registerCommand(ReorderRangeCommand);
            commands.registerCommand(ReorderRangeMutation);
            const worksheet = fixture.sheet.getActiveSheet()!;
            worksheet.getCellMatrix().setValue(1, 0, { v: 'second' });
            const listener = commands.beforeCommandExecuted(({ id }) => {
                if (id === ReorderRangeMutation.id) {
                    throw new CustomCommandExecutionError('Reorder rejected');
                }
            });
            try {
                expect(commands.syncExecuteCommand(ReorderRangeCommand.id, {
                    unitId: 'test',
                    subUnitId: worksheet.getSheetId(),
                    range: { startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 },
                    order: { 0: 1, 1: 0 },
                })).toBe(false);
                expect([0, 1].map((row) => worksheet.getCellRaw(row, 0)?.v)).toEqual(['A1', 'second']);
                expect(fixture.get(IUndoRedoService).pitchTopUndoElement()).toBeNull();
            } finally {
                listener.dispose();
            }
        } finally {
            fixture.univer.dispose();
        }
    });

    it('reorders worksheet values through undo/redo and rejects derived output without partial writes', async () => {
        const fixture = createCommandTestBed(undefined, [[RuntimeSpanService]]);
        try {
            const commands = fixture.get(ICommandService);
            commands.registerCommand(ReorderRangeCommand);
            commands.registerCommand(ReorderRangeMutation);
            const worksheet = fixture.sheet.getActiveSheet()!;
            worksheet.getCellMatrix().setValue(1, 0, { v: 'second' });
            const range = { startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 };
            const params = { unitId: 'test', subUnitId: worksheet.getSheetId(), range, order: { 0: 1, 1: 0 } };
            expect(commands.syncExecuteCommand(ReorderRangeCommand.id, params)).toBe(true);
            expect(worksheet.getCellRaw(0, 0)?.v).toBe('second');
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(worksheet.getCellRaw(0, 0)?.v).toBe('A1');
            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            expect(worksheet.getCellRaw(0, 0)?.v).toBe('second');
            expect(fixture.get(RuntimeSpanService).applyBatch([{ type: 'add', key: { worksheet, sourceId: 'derived' }, ranges: [range] }]).success).toBe(true);
            expect(commands.syncExecuteCommand(ReorderRangeCommand.id, params)).toBe(false);
            expect(worksheet.getCellRaw(0, 0)?.v).toBe('second');
            // The rejected reorder adds no history entry: undo restores the last successful one.
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(worksheet.getCellRaw(0, 0)?.v).toBe('A1');
        } finally {
            fixture.univer.dispose();
        }
    });
});

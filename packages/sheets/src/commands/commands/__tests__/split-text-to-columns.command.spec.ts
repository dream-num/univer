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

import type { ICellData, IObjectMatrixPrimitiveType } from '@univerjs/core';
import {
    BooleanNumber,
    CellValueType,
    CustomCommandExecutionError,
    ICommandService,
    IUndoRedoService,
    LocaleService,
    LocaleType,
    RedoCommand,
    UndoCommand,
} from '@univerjs/core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { SplitDelimiterEnum } from '../../../basics/split-range-text';
import { INTERCEPTOR_POINT } from '../../../services/sheet-interceptor/interceptor-const';
import { SheetInterceptorService } from '../../../services/sheet-interceptor/sheet-interceptor.service';
import { InsertColMutation } from '../../mutations/insert-row-col.mutation';
import { RemoveColMutation } from '../../mutations/remove-row-col.mutation';
import { SetRangeValuesMutation } from '../../mutations/set-range-values.mutation';
import { SplitTextToColumnsCommand } from '../split-text-to-columns.command';
import { createCommandTestBed } from './create-command-test-bed';

function createSheet(columnCount: number, cellData: IObjectMatrixPrimitiveType<ICellData>) {
    const unitId = 'test';
    const subUnitId = 'sheet';
    const bed = createCommandTestBed({
        id: unitId,
        name: 'Test',
        appVersion: '',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: [subUnitId],
        sheets: { [subUnitId]: { id: subUnitId, rowCount: 8, columnCount, cellData } },
    });
    onTestFinished(() => bed.univer.dispose());
    const locale = bed.get(LocaleService);
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    const commands = bed.get(ICommandService);
    for (const command of [SplitTextToColumnsCommand, InsertColMutation, RemoveColMutation, SetRangeValuesMutation]) {
        commands.registerCommand(command);
    }
    const split = (startRow: number, endRow: number, column: number) => commands.syncExecuteCommand(SplitTextToColumnsCommand.id, {
        unitId,
        subUnitId,
        delimiter: SplitDelimiterEnum.Comma,
        range: { startRow, endRow, startColumn: column, endColumn: column },
    });
    return { bed, commands, split, worksheet: bed.sheet.getActiveSheet()! };
}

describe('SplitTextToColumnsCommand', () => {
    it.each([
        { reason: 'a multi-column source', unitId: 'test', endColumn: 1 },
        { reason: 'a missing workbook', unitId: 'missing', endColumn: 0 },
    ])('rejects $reason without changing the active sheet or undo history', ({ unitId, endColumn }) => {
        const { bed, commands, worksheet } = createSheet(3, { 0: { 0: { v: 'A,B' } } });

        expect(commands.syncExecuteCommand(SplitTextToColumnsCommand.id, {
            unitId,
            subUnitId: 'sheet',
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn },
        })).toBe(false);
        expect(worksheet.getCellRaw(0, 0)?.v).toBe('A,B');
        expect(bed.get(IUndoRedoService).pitchTopUndoElement()).toBeNull();
    });

    it('preserves the source and undo history when the output write is rejected', () => {
        const { bed, commands, split, worksheet } = createSheet(3, { 0: { 0: { v: 'A,B' }, 1: { v: 'keep' } } });
        const listener = commands.beforeCommandExecuted(({ id }) => {
            if (id === SetRangeValuesMutation.id) {
                throw new CustomCommandExecutionError('Output write rejected');
            }
        });
        onTestFinished(() => listener.dispose());

        expect(split(0, 0, 0)).toBe(false);
        expect(worksheet.getCellRaw(0, 0)?.v).toBe('A,B');
        expect(worksheet.getCellRaw(0, 1)?.v).toBe('keep');
        expect(bed.get(IUndoRedoService).pitchTopUndoElement()).toBeNull();
    });

    it('writes the exact output columns on a nonfirst row and skips rows without text', () => {
        const { split, worksheet } = createSheet(6, {
            4: { 1: { v: 'North,West,East' }, 4: { v: 'stay' } },
            5: { 1: { v: 123 }, 2: { v: 'also stays' } },
            6: { 1: { v: 'A,B,C' } },
        });
        expect(split(4, 6, 1)).toBe(true);
        expect([1, 2, 3, 4].map((column) => worksheet.getCellRaw(4, column)?.v)).toEqual(['North', 'West', 'East', 'stay']);
        expect([1, 2].map((column) => worksheet.getCellRaw(5, column)?.v)).toEqual([123, 'also stays']);
        expect([1, 2, 3].map((column) => worksheet.getCellRaw(6, column)?.v)).toEqual(['A', 'B', 'C']);
    });

    it('preserves a numeric cell and history when there is no text to split', () => {
        const { bed, split, worksheet } = createSheet(3, { 4: { 1: { v: 123 } } });
        expect(split(4, 4, 1)).toBe(false);
        expect(worksheet.getCellRaw(4, 1)?.v).toBe(123);
        expect(bed.get(IUndoRedoService).pitchTopUndoElement()).toBeNull();
    });

    it('preserves an unsplit rich-text cell outside column A', () => {
        const richText = {
            id: 'rich',
            body: { dataStream: 'North\r\n', textRuns: [{ st: 0, ed: 5, ts: { bl: BooleanNumber.TRUE } }] },
            documentStyle: {},
        };
        const { split, worksheet } = createSheet(3, { 4: { 1: { p: richText } }, 5: { 1: { v: 'A,B' } } });
        expect(split(4, 5, 1)).toBe(true);
        expect(worksheet.getCellRaw(4, 1)?.p).toEqual(richText);
        expect(worksheet.getCellRaw(5, 2)?.v).toBe('B');
    });

    it('ignores display-only formatting and preserves formulas, neighbors, and unsplit cells', () => {
        const { bed, split, worksheet } = createSheet(4, {
            4: { 1: { f: '=1200+34', v: 1234, t: CellValueType.NUMBER }, 2: { v: 'KEEP', t: CellValueType.STRING } },
            5: { 1: { v: 'North', t: CellValueType.STRING }, 2: { v: 'clear me', t: CellValueType.STRING } },
            6: { 1: { v: 'East,West', t: CellValueType.STRING } },
        });
        const disposable = bed.get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            displayOnly: true,
            handler: (cell, _pos, next) => {
                if (cell?.v === 1234) {
                    return next({ ...cell, v: '1,234' });
                }
                if (cell?.v === 'North') {
                    return next({ ...cell, v: 'DISPLAY,North' });
                }
                return next(cell);
            },
        });
        onTestFinished(() => disposable.dispose());

        expect(worksheet.getCell(4, 1)?.v).toBe('1,234');
        expect(split(4, 6, 1)).toBe(true);
        expect(worksheet.getCellRaw(4, 1)).toEqual({ f: '=1200+34', v: 1234, t: CellValueType.NUMBER });
        expect(worksheet.getCellRaw(4, 2)?.v).toBe('KEEP');
        expect(worksheet.getCellRaw(5, 1)).toEqual({ v: 'North', t: CellValueType.STRING });
        expect(worksheet.getCellRaw(5, 2)?.v).toBeUndefined();
        expect([1, 2].map((column) => worksheet.getCellRaw(6, column)?.v)).toEqual(['East', 'West']);
    });

    it('returns false without recording an undo step when text has no delimiter', () => {
        const { commands, split, worksheet } = createSheet(4, {
            4: { 1: { v: 'East,West' } },
            5: { 1: { v: 'North' } },
        });
        expect(split(4, 4, 1)).toBe(true);
        expect([1, 2].map((column) => worksheet.getCellRaw(4, column)?.v)).toEqual(['East', 'West']);

        expect(split(5, 5, 1)).toBe(false);
        expect(worksheet.getCellRaw(5, 1)?.v).toBe('North');

        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(4, 1)?.v).toBe('East,West');
        expect(worksheet.getCellRaw(4, 2)?.v).toBeUndefined();
    });

    it('appends exactly the missing columns and restores the original last column on undo', () => {
        const { commands, split, worksheet } = createSheet(3, { 0: { 2: { v: 'North,West,East' } }, 1: { 2: { v: 'stay' } } });
        const assertSplit = () => {
            expect(worksheet.getColumnCount()).toBe(5);
            expect([2, 3, 4].map((column) => worksheet.getCellRaw(0, column)?.v)).toEqual(['North', 'West', 'East']);
            expect(worksheet.getCellRaw(1, 2)?.v).toBe('stay');
        };
        expect(split(0, 0, 2)).toBe(true);
        assertSplit();
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getColumnCount()).toBe(3);
        expect(worksheet.getCellRaw(0, 2)?.v).toBe('North,West,East');
        expect(worksheet.getCellRaw(1, 2)?.v).toBe('stay');
        expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(true);
        assertSplit();
    });
});

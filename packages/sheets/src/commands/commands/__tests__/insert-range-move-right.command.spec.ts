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

import type { ICellData, IObjectMatrixPrimitiveType, IRange } from '@univerjs/core';
import { CommandType, Dimension, ICommandService, LocaleService, LocaleType, RedoCommand, UndoCommand } from '@univerjs/core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { IMoveRangeMutationParams } from '../../mutations/move-range.mutation';
import { MergeCellController } from '../../../controllers/merge-cell.controller';
import { RefRangeService } from '../../../services/ref-range/ref-range.service';
import { INTERCEPTOR_POINT } from '../../../services/sheet-interceptor/interceptor-const';
import { SheetInterceptorService } from '../../../services/sheet-interceptor/sheet-interceptor.service';
import { AddWorksheetMergeMutation } from '../../mutations/add-worksheet-merge.mutation';
import { InsertColMutation } from '../../mutations/insert-row-col.mutation';
import { MoveRangeMutation } from '../../mutations/move-range.mutation';
import { RemoveColMutation } from '../../mutations/remove-row-col.mutation';
import { RemoveWorksheetMergeMutation } from '../../mutations/remove-worksheet-merge.mutation';
import { SetRangeValuesMutation } from '../../mutations/set-range-values.mutation';
import { SetSelectionsOperation } from '../../operations/selection.operation';
import { getInsertRangeMutations } from '../../utils/handle-range.mutation';
import { InsertRangeMoveRightCommand } from '../insert-range-move-right.command';
import { createCommandTestBed } from './create-command-test-bed';

function createSheet(columnCount: number, cellData: IObjectMatrixPrimitiveType<ICellData>, mergeData: IRange[] = []) {
    const bed = createCommandTestBed({
        id: 'test',
        name: 'Test',
        appVersion: '',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: ['sheet'],
        sheets: { sheet: { id: 'sheet', rowCount: 2, columnCount, cellData, mergeData } },
    }, [[MergeCellController], [RefRangeService]]);
    onTestFinished(() => bed.univer.dispose());
    const locale = bed.get(LocaleService);
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    bed.get(MergeCellController);
    const commands = bed.get(ICommandService);
    for (const command of [
        InsertRangeMoveRightCommand,
        InsertColMutation,
        RemoveColMutation,
        AddWorksheetMergeMutation,
        RemoveWorksheetMergeMutation,
        MoveRangeMutation,
        SetRangeValuesMutation,
        SetSelectionsOperation,
    ]) {
        commands.registerCommand(command);
    }
    return { bed, commands, worksheet: bed.sheet.getActiveSheet()! };
}

describe('InsertRangeMoveRightCommand', () => {
    it.each([
        { columnCount: 6, expectedColumnCount: 6 },
        { columnCount: 3, expectedColumnCount: 4 },
    ])('moves one merged range through undo and redo with $columnCount columns', async ({ columnCount, expectedColumnCount }) => {
        const merge = { startRow: 0, endRow: 0, startColumn: 1, endColumn: 2 };
        const { commands, worksheet } = createSheet(columnCount, { 0: { 1: { v: 'move' } }, 1: { 1: { v: 'stay' } } }, [merge]);
        const assertShifted = () => {
            expect(worksheet.getColumnCount()).toBe(expectedColumnCount);
            expect(worksheet.getMergeData()).toEqual([{ ...merge, startColumn: 2, endColumn: 3 }]);
            expect(worksheet.getCellRaw(0, 2)?.v).toBe('move');
            expect(worksheet.getCellRaw(1, 1)?.v).toBe('stay');
        };
        expect(await commands.executeCommand(InsertRangeMoveRightCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        assertShifted();
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getColumnCount()).toBe(columnCount);
        expect(worksheet.getMergeData()).toEqual([merge]);
        expect(worksheet.getCellRaw(0, 1)?.v).toBe('move');
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        assertShifted();
    });

    it('unmerges a partially shifted range without expanding for its stationary anchor', async () => {
        const merge = { startRow: 0, endRow: 1, startColumn: 2, endColumn: 2 };
        const { commands, worksheet } = createSheet(3, { 0: { 2: { v: 'stay' } }, 1: { 1: { v: 'move' } } }, [merge]);
        expect(await commands.executeCommand(InsertRangeMoveRightCommand.id, {
            range: { startRow: 1, endRow: 1, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        expect(worksheet.getColumnCount()).toBe(3);
        expect(worksheet.getMergeData()).toEqual([]);
        expect(worksheet.getCellRaw(0, 2)?.v).toBe('stay');
        expect(worksheet.getCellRaw(1, 2)?.v).toBe('move');
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getMergeData()).toEqual([merge]);
    });

    it('appends at the edge for a final-column cell and leaves other rows intact', async () => {
        const { commands, worksheet } = createSheet(3, { 0: { 2: { v: 'move' } }, 1: { 2: { v: 'stay' } } });
        expect(await commands.executeCommand(InsertRangeMoveRightCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 2, endColumn: 2 },
        })).toBe(true);
        expect(worksheet.getColumnCount()).toBe(4);
        expect(worksheet.getCellRaw(0, 3)?.v).toBe('move');
        expect(worksheet.getCellRaw(1, 2)?.v).toBe('stay');
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getColumnCount()).toBe(3);
        expect(worksheet.getCellRaw(0, 2)?.v).toBe('move');
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(0, 3)?.v).toBe('move');
    });

    it('notifies RefRangeService watchers on empty rows inside a multi-row shift band', async () => {
        const { bed, commands, worksheet } = createSheet(6, { 1: { 2: { v: 'C2' } } });
        const watched: IRange[] = [];
        const disposable = bed.get(RefRangeService).watchRange(
            'test',
            'sheet',
            { startRow: 0, endRow: 0, startColumn: 2, endColumn: 2 },
            (_before, after) => {
                if (after) {
                    watched.push(after);
                }
            }
        );
        onTestFinished(() => disposable.dispose());

        expect(await commands.executeCommand(InsertRangeMoveRightCommand.id, {
            range: { startRow: 0, endRow: 1, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        expect(watched).toEqual([{ startRow: 0, endRow: 0, startColumn: 3, endColumn: 3 }]);
        expect(worksheet.getColumnCount()).toBe(6);
    });

    it('scans only occupied cells when shifting an empty band on a sparse sheet', async () => {
        const bed = createCommandTestBed({
            id: 'test',
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['sheet'],
            sheets: {
                sheet: {
                    id: 'sheet',
                    rowCount: 50002,
                    columnCount: 16384,
                    cellData: { 50000: { 16383: { v: 7 } } },
                },
            },
        });
        onTestFinished(() => bed.univer.dispose());
        const commands = bed.get(ICommandService);
        for (const command of [
            InsertRangeMoveRightCommand,
            InsertColMutation,
            RemoveColMutation,
            MoveRangeMutation,
            SetRangeValuesMutation,
            SetSelectionsOperation,
        ]) {
            commands.registerCommand(command);
        }

        const worksheet = bed.sheet.getActiveSheet()!;
        const cellMatrix = worksheet.getCellMatrix();
        const getSliceSpy = vi.spyOn(cellMatrix, 'getSlice');
        const getValueSpy = vi.spyOn(cellMatrix, 'getValue');

        expect(await commands.executeCommand(InsertRangeMoveRightCommand.id, {
            range: { startRow: 0, endRow: 49999, startColumn: 0, endColumn: 0 },
        })).toBe(true);

        expect(worksheet.getColumnCount()).toBe(16384);
        expect(worksheet.getCellRaw(50000, 16383)?.v).toBe(7);
        expect(getSliceSpy).not.toHaveBeenCalled();
        expect(getValueSpy.mock.calls.length).toBeLessThan(400_000);
    });

    it('keeps tall sparse right-shifts bounded to the occupied cross-axis', async () => {
        const bed = createCommandTestBed({
            id: 'test',
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['sheet'],
            sheets: { sheet: { id: 'sheet', rowCount: 2500, columnCount: 2500, cellData: { 0: { 1999: { v: 7 } } } } },
        });
        onTestFinished(() => bed.univer.dispose());
        const commands = bed.get(ICommandService);
        for (const command of [InsertRangeMoveRightCommand, MoveRangeMutation, SetRangeValuesMutation, SetSelectionsOperation]) {
            commands.registerCommand(command);
        }
        const worksheet = bed.sheet.getActiveSheet()!;
        const getValueSpy = vi.spyOn(worksheet.getCellMatrix(), 'getValue');

        expect(await commands.executeCommand(InsertRangeMoveRightCommand.id, {
            range: { startRow: 0, endRow: 1999, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        expect(worksheet.getColumnCount()).toBe(2500);
        expect(worksheet.getCellRaw(0, 2000)?.v).toBe(7);
        expect(getValueSpy.mock.calls.length).toBeLessThan(50_000);
    });

    it('updates RefRangeService watchers on an empty inserted cell when shifting right', async () => {
        const { bed, commands } = createSheet(6, { 1: { 1: { v: 'B2' } } });
        const watched: IRange[] = [];
        const disposable = bed.get(RefRangeService).watchRange(
            'test',
            'sheet',
            { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            (_before, after) => {
                if (after) {
                    watched.push(after);
                }
            }
        );
        onTestFinished(() => disposable.dispose());

        expect(await commands.executeCommand(InsertRangeMoveRightCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        expect(watched).toEqual([{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }]);
    });

    it('preserves edge-column cells when public getInsertRangeMutations is called directly', () => {
        const { bed } = createSheet(4, { 0: { 3: { v: 'right' } } });
        const { redo } = bed.univer.__getInjector().invoke((accessor) =>
            getInsertRangeMutations(accessor, {
                unitId: 'test',
                subUnitId: 'sheet',
                range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
                shiftDimension: Dimension.COLUMNS,
            })
        );
        const move = redo.find(({ id }) => id === MoveRangeMutation.id)?.params as IMoveRangeMutationParams | undefined;
        expect(move?.toRange).toMatchObject({ startColumn: 1, endColumn: 4 });
        expect(move?.to.value?.[0]?.[4]?.v).toBe('right');
    });

    it('appends columns for INSERT_RANGE_LAST_OCCUPIED interceptors and removes edge columns after undo interceptors', async () => {
        const { bed, commands, worksheet } = createSheet(4, { 0: { 2: { v: 123 } } });
        const order: string[] = [];
        const customUndoMutation = {
            id: 'test.mutation.restore-edge-col-item',
            type: CommandType.MUTATION,
            handler: () => {
                order.push('restore-edge-item');
                return true;
            },
        };
        commands.registerCommand(customUndoMutation);

        const interceptors = bed.get(SheetInterceptorService);
        const occupiedDisposable = interceptors.intercept(INTERCEPTOR_POINT.INSERT_RANGE_LAST_OCCUPIED, {
            handler: (value, { range, shiftDimension }, next) => {
                if (shiftDimension === Dimension.COLUMNS && range.startRow <= 0 && range.endRow >= 0 && range.startColumn <= 3) {
                    return next(Math.max(value ?? -1, 3));
                }
                return next(value);
            },
        });
        onTestFinished(() => occupiedDisposable.dispose());

        const commandDisposable = interceptors.interceptCommand({
            getMutations: (command) => {
                if (command.id !== InsertRangeMoveRightCommand.id) {
                    return { redos: [], undos: [] };
                }
                return {
                    redos: [],
                    undos: [{ id: customUndoMutation.id, params: {} }],
                };
            },
        });
        onTestFinished(() => commandDisposable.dispose());

        const removeListener = commands.onCommandExecuted((command) => {
            if (command.id === RemoveColMutation.id) {
                order.push('remove-col');
            }
        });
        onTestFinished(() => removeListener.dispose());

        expect(await commands.executeCommand(InsertRangeMoveRightCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        expect(worksheet.getColumnCount()).toBe(5);
        expect(worksheet.getCellRaw(0, 3)?.v).toBe(123);

        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getColumnCount()).toBe(4);
        expect(order).toEqual(['restore-edge-item', 'remove-col']);

        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(worksheet.getColumnCount()).toBe(5);
    });
});

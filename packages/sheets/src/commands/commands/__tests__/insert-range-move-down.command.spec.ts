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

import { CommandType, Dimension, ICommandService, IUndoRedoService, LocaleService, LocaleType, RedoCommand, UndoCommand } from '@univerjs/core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { IMoveRangeMutationParams } from '../../mutations/move-range.mutation';
import { MergeCellController } from '../../../controllers/merge-cell.controller';
import enUS from '../../../locale/en-US';
import { RefRangeService } from '../../../services/ref-range/ref-range.service';
import { SheetsSelectionsService } from '../../../services/selections/selection.service';
import { INTERCEPTOR_POINT } from '../../../services/sheet-interceptor/interceptor-const';
import { SheetInterceptorService } from '../../../services/sheet-interceptor/sheet-interceptor.service';
import { AddWorksheetMergeMutation } from '../../mutations/add-worksheet-merge.mutation';
import { InsertRowMutation } from '../../mutations/insert-row-col.mutation';
import { MoveRangeMutation } from '../../mutations/move-range.mutation';
import { RemoveRowMutation } from '../../mutations/remove-row-col.mutation';
import { RemoveWorksheetMergeMutation } from '../../mutations/remove-worksheet-merge.mutation';
import { SetRangeValuesMutation } from '../../mutations/set-range-values.mutation';
import { SetSelectionsOperation } from '../../operations/selection.operation';
import { getInsertRangeMutations } from '../../utils/handle-range.mutation';
import { InsertRangeMoveDownCommand } from '../insert-range-move-down.command';
import { createCommandTestBed } from './create-command-test-bed';

describe('InsertRangeMoveDownCommand', () => {
    it('inherits persisted row height from a filtered anchor through undo and redo', async () => {
        const bed = createCommandTestBed({
            id: 'test',
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['sheet'],
            sheets: {
                sheet: { id: 'sheet', rowCount: 4, columnCount: 2, rowData: { 2: { h: 37 } }, cellData: { 3: { 0: { v: 'tail' } } } },
            },
        });
        onTestFinished(() => bed.univer.dispose());
        const locale = bed.get(LocaleService);
        locale.load({ [LocaleType.EN_US]: enUS });
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        const commands = bed.get(ICommandService);
        for (const command of [InsertRangeMoveDownCommand, InsertRowMutation, RemoveRowMutation, SetSelectionsOperation, SetRangeValuesMutation, MoveRangeMutation, AddWorksheetMergeMutation, RemoveWorksheetMergeMutation]) {
            commands.registerCommand(command);
        }
        bed.get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.ROW_FILTERED, {
            handler: (value, { row }, next) => next(value || row === 2),
        });
        bed.get(SheetsSelectionsService).setSelections('test', 'sheet', [{
            range: { startRow: 3, endRow: 3, startColumn: 0, endColumn: 0 },
            primary: null,
            style: null,
        }]);
        const worksheet = bed.sheet.getActiveSheet()!;
        expect(worksheet.getRowHeight(2)).toBe(0);
        expect(await commands.executeCommand(InsertRangeMoveDownCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(4, 0)?.v).toBe('tail');
        expect(worksheet.getRowManager().getRowHeight(4)).toBe(37);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getRowCount()).toBe(4);
        expect(worksheet.getCellRaw(3, 0)?.v).toBe('tail');
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(4, 0)?.v).toBe('tail');
        expect(worksheet.getRowManager().getRowHeight(4)).toBe(37);
    });

    it('does not send a move past the grid when only another column has bottom-row data', async () => {
        const bed = createCommandTestBed({
            id: 'test',
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['sheet'],
            sheets: { sheet: { id: 'sheet', rowCount: 4, columnCount: 2, cellData: { 1: { 0: { v: 'move' } }, 3: { 1: { v: 'stay' } } } } },
        });
        onTestFinished(() => bed.univer.dispose());
        const commands = bed.get(ICommandService);
        for (const command of [InsertRangeMoveDownCommand, MoveRangeMutation, SetRangeValuesMutation, SetSelectionsOperation]) {
            commands.registerCommand(command);
        }
        const worksheet = bed.sheet.getActiveSheet()!;
        expect(await commands.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        expect(worksheet.getRowCount()).toBe(4);
        expect(worksheet.getCellRaw(2, 0)?.v).toBe('move');
        expect(worksheet.getCellRaw(3, 1)?.v).toBe('stay');
        const move = bed.get(IUndoRedoService).pitchTopUndoElement()?.redoMutations.find(({ id }) => id === MoveRangeMutation.id);
        const moveParams = move?.params as IMoveRangeMutationParams | undefined;
        expect(moveParams).toMatchObject({ fromRange: { startRow: 0, endRow: 2 }, toRange: { startRow: 1, endRow: 3 } });
    });

    it('keeps the sheet size and existing row heights when data moves within the grid', async () => {
        const bed = createCommandTestBed({
            id: 'test',
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: { s1: { bg: { rgb: '#ff0000' } } },
            sheetOrder: ['sheet'],
            sheets: {
                sheet: {
                    id: 'sheet',
                    rowCount: 10,
                    columnCount: 10,
                    rowData: { 0: { h: 40 }, 2: { h: 31 } },
                    cellData: { 1: { 0: { v: 'A2', s: 's1' } } },
                },
            },
        }, [[MergeCellController], [RefRangeService]]);
        onTestFinished(() => bed.univer.dispose());
        bed.get(MergeCellController);
        const commands = bed.get(ICommandService);
        for (const command of [
            InsertRangeMoveDownCommand,
            AddWorksheetMergeMutation,
            RemoveWorksheetMergeMutation,
            InsertRowMutation,
            RemoveRowMutation,
            SetSelectionsOperation,
            SetRangeValuesMutation,
            MoveRangeMutation,
        ]) {
            commands.registerCommand(command);
        }

        expect(await commands.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 1, endRow: 3, startColumn: 0, endColumn: 0 },
        })).toBe(true);

        const worksheet = bed.sheet.getActiveSheet()!;
        expect(worksheet.getRowCount()).toBe(10);
        expect(worksheet.getRowHeight(2)).toBe(31);
        expect(worksheet.getCell(4, 0)?.v).toBe('A2');
    });

    it.each([
        { rowCount: 6, expectedRowCount: 6 },
        { rowCount: 3, expectedRowCount: 4 },
    ])('moves one merged range through undo and redo with $rowCount rows', async ({ rowCount, expectedRowCount }) => {
        const merge = { startRow: 1, endRow: 2, startColumn: 0, endColumn: 0 };
        const bed = createCommandTestBed({
            id: 'test',
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['sheet'],
            sheets: { sheet: { id: 'sheet', rowCount, columnCount: 2, mergeData: [merge], cellData: { 1: { 0: { v: 'move' } } } } },
        }, [[MergeCellController], [RefRangeService]]);
        onTestFinished(() => bed.univer.dispose());
        bed.get(MergeCellController);
        const commands = bed.get(ICommandService);
        for (const command of [
            InsertRangeMoveDownCommand,
            InsertRowMutation,
            RemoveRowMutation,
            AddWorksheetMergeMutation,
            RemoveWorksheetMergeMutation,
            MoveRangeMutation,
            SetRangeValuesMutation,
            SetSelectionsOperation,
        ]) {
            commands.registerCommand(command);
        }
        const worksheet = bed.sheet.getActiveSheet()!;
        const assertShifted = () => {
            expect(worksheet.getRowCount()).toBe(expectedRowCount);
            expect(worksheet.getCellRaw(2, 0)?.v).toBe('move');
            expect(worksheet.getMergeData()).toEqual([{ ...merge, startRow: 2, endRow: 3 }]);
        };
        expect(await commands.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        assertShifted();
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getRowCount()).toBe(rowCount);
        expect(worksheet.getMergeData()).toEqual([merge]);
        expect(worksheet.getCellRaw(1, 0)?.v).toBe('move');
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        assertShifted();
    });

    it('unmerges a partially shifted range without expanding for its stationary anchor', async () => {
        const merge = { startRow: 2, endRow: 2, startColumn: 0, endColumn: 1 };
        const bed = createCommandTestBed({
            id: 'test',
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['sheet'],
            sheets: { sheet: { id: 'sheet', rowCount: 3, columnCount: 2, mergeData: [merge], cellData: { 1: { 1: { v: 'move' } }, 2: { 0: { v: 'stay' } } } } },
        }, [[MergeCellController], [RefRangeService]]);
        onTestFinished(() => bed.univer.dispose());
        bed.get(MergeCellController);
        const commands = bed.get(ICommandService);
        for (const command of [
            InsertRangeMoveDownCommand,
            InsertRowMutation,
            AddWorksheetMergeMutation,
            RemoveWorksheetMergeMutation,
            MoveRangeMutation,
            SetRangeValuesMutation,
            SetSelectionsOperation,
        ]) {
            commands.registerCommand(command);
        }
        const worksheet = bed.sheet.getActiveSheet()!;
        expect(await commands.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 },
        })).toBe(true);
        expect(worksheet.getRowCount()).toBe(3);
        expect(worksheet.getMergeData()).toEqual([]);
        expect(worksheet.getCellRaw(2, 0)?.v).toBe('stay');
        expect(worksheet.getCellRaw(2, 1)?.v).toBe('move');
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getMergeData()).toEqual([merge]);
    });

    it('notifies RefRangeService watchers on empty columns inside a multi-column shift band', async () => {
        const bed = createCommandTestBed({
            id: 'test',
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['sheet'],
            sheets: { sheet: { id: 'sheet', rowCount: 6, columnCount: 4, cellData: { 2: { 1: { v: 'B3' } } } } },
        }, [[RefRangeService]]);
        onTestFinished(() => bed.univer.dispose());
        const commands = bed.get(ICommandService);
        for (const command of [InsertRangeMoveDownCommand, MoveRangeMutation, SetRangeValuesMutation, SetSelectionsOperation]) {
            commands.registerCommand(command);
        }
        const watched: Array<{ startRow: number; endRow: number; startColumn: number; endColumn: number }> = [];
        const disposable = bed.get(RefRangeService).watchRange(
            'test',
            'sheet',
            { startRow: 2, endRow: 2, startColumn: 0, endColumn: 0 },
            (before, after) => {
                if (after) {
                    watched.push(after);
                }
            }
        );
        onTestFinished(() => disposable.dispose());

        expect(await commands.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 },
        })).toBe(true);
        expect(watched).toEqual([{ startRow: 3, endRow: 3, startColumn: 0, endColumn: 0 }]);
        expect(bed.sheet.getActiveSheet()!.getRowCount()).toBe(6);
    });

    it('updates RefRangeService watchers on empty cells below the last populated row in the shifted column', async () => {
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
                    rowCount: 10,
                    columnCount: 4,
                    cellData: {
                        1: { 0: { v: 'A2' } },
                        7: { 1: { v: 'B8' } },
                    },
                },
            },
        }, [[RefRangeService]]);
        onTestFinished(() => bed.univer.dispose());
        const commands = bed.get(ICommandService);
        for (const command of [InsertRangeMoveDownCommand, MoveRangeMutation, SetRangeValuesMutation, SetSelectionsOperation]) {
            commands.registerCommand(command);
        }

        const watched: Array<{ startRow: number; endRow: number; startColumn: number; endColumn: number }> = [];
        const disposable = bed.get(RefRangeService).watchRange(
            'test',
            'sheet',
            { startRow: 4, endRow: 4, startColumn: 0, endColumn: 0 },
            (_before, after) => {
                if (after) {
                    watched.push(after);
                }
            }
        );
        onTestFinished(() => disposable.dispose());

        const worksheet = bed.sheet.getActiveSheet()!;
        expect(await commands.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        expect(worksheet.getRowCount()).toBe(10);
        expect(worksheet.getCellRaw(2, 0)?.v).toBe('A2');
        expect(worksheet.getCellRaw(7, 1)?.v).toBe('B8');
        expect(watched).toEqual([{ startRow: 5, endRow: 5, startColumn: 0, endColumn: 0 }]);

        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(1, 0)?.v).toBe('A2');
        expect(watched).toEqual([
            { startRow: 5, endRow: 5, startColumn: 0, endColumn: 0 },
            { startRow: 4, endRow: 4, startColumn: 0, endColumn: 0 },
        ]);
    });

    it('keeps wide sparse down-shifts bounded to the occupied cross-axis', async () => {
        const bed = createCommandTestBed({
            id: 'test',
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['sheet'],
            sheets: { sheet: { id: 'sheet', rowCount: 2500, columnCount: 2500, cellData: { 1999: { 0: { v: 7 } } } } },
        });
        onTestFinished(() => bed.univer.dispose());
        const commands = bed.get(ICommandService);
        for (const command of [InsertRangeMoveDownCommand, MoveRangeMutation, SetRangeValuesMutation, SetSelectionsOperation]) {
            commands.registerCommand(command);
        }
        const worksheet = bed.sheet.getActiveSheet()!;
        const getValueSpy = vi.spyOn(worksheet.getCellMatrix(), 'getValue');

        expect(await commands.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1999 },
        })).toBe(true);
        expect(worksheet.getRowCount()).toBe(2500);
        expect(worksheet.getCellRaw(2000, 0)?.v).toBe(7);
        expect(getValueSpy.mock.calls.length).toBeLessThan(50_000);
    });

    it('preserves edge-row cells when public getInsertRangeMutations is called directly', () => {
        const bed = createCommandTestBed({
            id: 'test',
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['sheet'],
            sheets: { sheet: { id: 'sheet', rowCount: 4, columnCount: 2, cellData: { 3: { 0: { v: 'bottom' } } } } },
        });
        onTestFinished(() => bed.univer.dispose());

        const { redo } = bed.univer.__getInjector().invoke((accessor) =>
            getInsertRangeMutations(accessor, {
                unitId: 'test',
                subUnitId: 'sheet',
                range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
                shiftDimension: Dimension.ROWS,
            })
        );
        const move = redo.find(({ id }) => id === MoveRangeMutation.id)?.params as IMoveRangeMutationParams | undefined;
        expect(move?.toRange).toMatchObject({ startRow: 1, endRow: 4 });
        expect(move?.to.value?.[4]?.[0]?.v).toBe('bottom');
    });

    it('appends rows for INSERT_RANGE_LAST_OCCUPIED interceptors and removes edge rows after undo interceptors', async () => {
        const bed = createCommandTestBed({
            id: 'test',
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['sheet'],
            sheets: { sheet: { id: 'sheet', rowCount: 4, columnCount: 4, cellData: { 2: { 0: { v: 123 } } } } },
        }, [[RefRangeService]]);
        onTestFinished(() => bed.univer.dispose());
        const commands = bed.get(ICommandService);
        const order: string[] = [];
        const customUndoMutation = {
            id: 'test.mutation.restore-edge-item',
            type: CommandType.MUTATION,
            handler: () => {
                order.push('restore-edge-item');
                return true;
            },
        };
        for (const command of [
            InsertRangeMoveDownCommand,
            InsertRowMutation,
            RemoveRowMutation,
            MoveRangeMutation,
            SetRangeValuesMutation,
            SetSelectionsOperation,
            customUndoMutation,
        ]) {
            commands.registerCommand(command);
        }

        const interceptors = bed.get(SheetInterceptorService);
        const occupiedDisposable = interceptors.intercept(INTERCEPTOR_POINT.INSERT_RANGE_LAST_OCCUPIED, {
            handler: (value, { range, shiftDimension }, next) => {
                if (shiftDimension === Dimension.ROWS && range.startColumn <= 0 && range.endColumn >= 0 && range.startRow <= 3) {
                    return next(Math.max(value ?? -1, 3));
                }
                return next(value);
            },
        });
        onTestFinished(() => occupiedDisposable.dispose());

        const commandDisposable = interceptors.interceptCommand({
            getMutations: (command) => {
                if (command.id !== InsertRangeMoveDownCommand.id) {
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
            if (command.id === RemoveRowMutation.id) {
                order.push('remove-row');
            }
        });
        onTestFinished(() => removeListener.dispose());

        const worksheet = bed.sheet.getActiveSheet()!;
        expect(await commands.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        expect(worksheet.getRowCount()).toBe(5);
        expect(worksheet.getCellRaw(3, 0)?.v).toBe(123);

        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getRowCount()).toBe(4);
        expect(order).toEqual(['restore-edge-item', 'remove-row']);

        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(worksheet.getRowCount()).toBe(5);

        // Disposing the interceptor restores cell-only expansion behavior.
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        occupiedDisposable.dispose();
        expect(await commands.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        expect(worksheet.getRowCount()).toBe(4);
    });
});

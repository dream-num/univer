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

import type { Dependency, IWorkbookData, Nullable, Workbook } from '@univerjs/core';
import type {
    IInsertColCommandParams,
    IInsertRowCommandParams,
    IRemoveColByRangeCommandParams,
    IRemoveRowByRangeCommandParams,
} from '@univerjs/sheets';
import {
    Direction,
    ICommandService,
    ILogService,
    Inject,
    Injector,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    LogLevel,
    Plugin,
    RedoCommand,
    touchDependencies,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    InsertColByRangeCommand,
    InsertColMutation,
    InsertRangeMoveDownCommand,
    InsertRangeMoveRightCommand,
    InsertRowByRangeCommand,
    InsertRowMutation,
    MoveRangeMutation,
    RefRangeService,
    RemoveColByRangeCommand,
    RemoveColMutation,
    RemoveRowByRangeCommand,
    RemoveRowMutation,
    SetRangeValuesMutation,
    SetSelectionsOperation,
    SheetInterceptorService,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import type { ISheetNote } from '../../models/sheets-note.model';
import noteEnUS from '../../locale/en-US';
import { SheetsNoteModel } from '../../models/sheets-note.model';
import { SheetsNoteRefRangeController } from '../sheets-note-ref-range.controller';
import { SheetsNoteResourceController } from '../sheets-note-resource.controller';
import { SheetsNoteController } from '../sheets.note.controller';

const unitId = 'test';
const subUnitId = 'sheet1';
const TEST_WORKBOOK_DATA: IWorkbookData = {
    id: unitId,
    sheetOrder: [subUnitId],
    name: '',
    appVersion: '0.15.4',
    locale: LocaleType.EN_US,
    styles: {},
    sheets: {
        [subUnitId]: {
            id: subUnitId,
            name: 'Sheet1',
            rowCount: 10,
            columnCount: 10,
            cellData: {},
        },
    },
    resources: [
        {
            name: 'SHEET_NOTE_PLUGIN',
            data: '{"sheet1":{"1":{"1":{"width":160,"height":72,"note":"1","row":1,"col":1,"id":"cwvCsB"}},"2":{"2":{"width":160,"height":72,"note":"2","row":2,"col":2,"id":"URAqOO"}},"3":{"3":{"width":160,"height":72,"note":"3","row":3,"col":3,"id":"tCk4Qd"}},"4":{"4":{"width":160,"height":72,"note":"4","row":4,"col":4,"id":"nIasaz"}}}}',
        },
    ],
};

export function createRefRangeTestBed(workbookData: IWorkbookData = TEST_WORKBOOK_DATA) {
    const univer = new Univer();
    const injector = univer.__getInjector();
    const get = injector.get.bind(injector);

    const locale = get(LocaleService);
    locale.load({ [LocaleType.EN_US]: noteEnUS });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');

    class TestPlugin extends Plugin {
        static override pluginName = 'test-plugin';
        static override type = UniverInstanceType.UNIVER_SHEET;

        constructor(
            _config: undefined,
            @Inject(Injector) override readonly _injector: Injector
        ) {
            super();
        }

        override onStarting(): void {
            this._injector.get(IUndoRedoService);

            ([
                [SheetInterceptorService],
                [RefRangeService],
                [SheetsSelectionsService],
                [SheetsNoteModel],
                [SheetsNoteController],
                [SheetsNoteResourceController],
                [SheetsNoteRefRangeController],
            ] as Dependency[]).forEach((d) => this._injector.add(d));

            touchDependencies(this._injector, [
                [SheetsNoteModel],
                [SheetsNoteController],
                [SheetsNoteResourceController],
            ]);
        }

        override onReady(): void {
            touchDependencies(this._injector, [
                [SheetsNoteRefRangeController],
            ]);
        }
    }

    univer.registerPlugin(TestPlugin);
    const sheet = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, workbookData);

    const univerInstanceService = get(IUniverInstanceService);
    univerInstanceService.focusUnit(workbookData.id);

    const logService = get(ILogService);
    logService.setLogLevel(LogLevel.SILENT);

    return {
        univer,
        get,
        sheet,
    };
}

describe('test note ref range controller', () => {
    let univer: Univer;
    let get: Injector['get'];
    let commandService: ICommandService;
    let sheetsNoteModel: SheetsNoteModel;
    let getNoteByPosition: (row: number, col: number) => Nullable<ISheetNote>;

    beforeEach(() => {
        const testBed = createRefRangeTestBed();
        univer = testBed.univer;
        get = testBed.get;

        commandService = get(ICommandService);
        commandService.registerCommand(InsertRowByRangeCommand);
        commandService.registerCommand(InsertColByRangeCommand);
        commandService.registerCommand(RemoveRowByRangeCommand);
        commandService.registerCommand(RemoveColByRangeCommand);
        commandService.registerCommand(InsertRowMutation);
        commandService.registerCommand(InsertColMutation);
        commandService.registerCommand(RemoveRowMutation);
        commandService.registerCommand(RemoveColMutation);
        commandService.registerCommand(SetRangeValuesMutation);
        commandService.registerCommand(SetSelectionsOperation);

        sheetsNoteModel = get(SheetsNoteModel);

        getNoteByPosition = (row: number, col: number) => sheetsNoteModel.getNote(unitId, subUnitId, { row, col });
    });

    afterEach(() => univer.dispose());

    describe('test note ref range change', () => {
        it('test D4 cell note when insert row', async () => {
            const D4CellNote = {
                width: 160,
                height: 72,
                note: '3',
                row: 3,
                col: 3,
                id: 'tCk4Qd',
            };

            const params: IInsertRowCommandParams = {
                unitId,
                subUnitId,
                range: { startRow: 3, endRow: 3, startColumn: 0, endColumn: 9 },
                direction: Direction.DOWN,
            };
            expect(commandService.syncExecuteCommand(InsertRowByRangeCommand.id, params)).toBeTruthy();
            expect(getNoteByPosition(3, 3)).toBeUndefined();
            expect(getNoteByPosition(4, 3)).toStrictEqual({ ...D4CellNote, row: 4, col: 3 });

            expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
            expect(getNoteByPosition(3, 3)).toStrictEqual(D4CellNote);
            expect(getNoteByPosition(4, 3)).toBeUndefined();
        });

        it('test D4 cell note when insert column', async () => {
            const D4CellNote = {
                width: 160,
                height: 72,
                note: '3',
                row: 3,
                col: 3,
                id: 'tCk4Qd',
            };

            const params: IInsertColCommandParams = {
                unitId,
                subUnitId,
                range: { startRow: 0, endRow: 9, startColumn: 3, endColumn: 3 },
                direction: Direction.RIGHT,
            };
            expect(commandService.syncExecuteCommand(InsertColByRangeCommand.id, params)).toBeTruthy();
            expect(getNoteByPosition(3, 3)).toBeUndefined();
            expect(getNoteByPosition(3, 4)).toStrictEqual({ ...D4CellNote, row: 3, col: 4 });

            expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
            expect(getNoteByPosition(3, 3)).toStrictEqual(D4CellNote);
            expect(getNoteByPosition(3, 4)).toBeUndefined();
        });

        it('test D4 cell note when remove row', async () => {
            const D4CellNote = {
                width: 160,
                height: 72,
                note: '3',
                row: 3,
                col: 3,
                id: 'tCk4Qd',
            };

            const params: IRemoveRowByRangeCommandParams = {
                unitId,
                subUnitId,
                range: { startRow: 2, endRow: 2, startColumn: 0, endColumn: 9 },
            };
            expect(commandService.syncExecuteCommand(RemoveRowByRangeCommand.id, params)).toBeTruthy();
            expect(getNoteByPosition(3, 3)).toBeUndefined();
            expect(getNoteByPosition(2, 3)).toStrictEqual({ ...D4CellNote, row: 2, col: 3 });

            expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
            expect(getNoteByPosition(3, 3)).toStrictEqual(D4CellNote);
            expect(getNoteByPosition(2, 3)).toBeUndefined();
        });

        it('test D4 cell note when remove column', async () => {
            const D4CellNote = {
                width: 160,
                height: 72,
                note: '3',
                row: 3,
                col: 3,
                id: 'tCk4Qd',
            };

            const params: IRemoveColByRangeCommandParams = {
                unitId,
                subUnitId,
                range: { startRow: 0, endRow: 9, startColumn: 2, endColumn: 2 },
            };
            expect(commandService.syncExecuteCommand(RemoveColByRangeCommand.id, params)).toBeTruthy();
            expect(getNoteByPosition(3, 3)).toBeUndefined();
            expect(getNoteByPosition(3, 2)).toStrictEqual({ ...D4CellNote, row: 3, col: 2 });

            expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
            expect(getNoteByPosition(3, 3)).toStrictEqual(D4CellNote);
            expect(getNoteByPosition(3, 2)).toBeUndefined();
        });
    });

    describe('insert range edge expansion for notes', () => {
        const flushAsyncWatchers = () => new Promise((resolve) => setTimeout(resolve, 0));

        function createEdgeNoteBed(sheets: IWorkbookData['sheets'], sheetOrder: string[] = ['sheet1']) {
            const bed = createRefRangeTestBed({
                id: unitId,
                sheetOrder,
                name: '',
                appVersion: '0.15.4',
                locale: LocaleType.EN_US,
                styles: {},
                sheets,
            });
            onTestFinished(() => bed.univer.dispose());
            const commands = bed.get(ICommandService);
            for (const command of [
                InsertRangeMoveDownCommand,
                InsertRangeMoveRightCommand,
                InsertRowMutation,
                InsertColMutation,
                RemoveRowMutation,
                RemoveColMutation,
                MoveRangeMutation,
                SetRangeValuesMutation,
                SetSelectionsOperation,
            ]) {
                commands.registerCommand(command);
            }
            return {
                bed,
                commands,
                model: bed.get(SheetsNoteModel),
                worksheet: bed.sheet.getActiveSheet()!,
            };
        }

        it.each([
            { command: InsertRangeMoveDownCommand.id, rowStep: 1, colStep: 0 },
            { command: InsertRangeMoveRightCommand.id, rowStep: 0, colStep: 1 },
        ])('keeps adjacent notes with their cells across repeated $command, undo and redo', async ({ command, rowStep, colStep }) => {
            const position = (offset: number) => ({ row: offset * rowStep, col: offset * colStep });
            const { row, col } = position(2);
            const edge = position(3);
            const { commands, model, worksheet } = createEdgeNoteBed({
                sheet1: { id: subUnitId, rowCount: 4, columnCount: 4, cellData: { [row]: { [col]: { v: 123 } } } },
            });
            model.updateNote(unitId, subUnitId, row, col, { id: 'value', width: 160, height: 72, note: 'value' });
            model.updateNote(unitId, subUnitId, edge.row, edge.col, { id: 'edge', width: 160, height: 72, note: 'edge' });

            const checkPositions = async (offset: number) => {
                await flushAsyncWatchers();
                const cell = position(offset);
                expect(worksheet.getCellRaw(cell.row, cell.col)?.v).toBe(123);
                expect(model.getNote(unitId, subUnitId, { noteId: 'value' })).toMatchObject(cell);
                expect(model.getNote(unitId, subUnitId, { noteId: 'edge' })).toMatchObject(position(offset + 1));
            };
            const insert = () => commands.executeCommand(command, {
                range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            });
            expect(await insert()).toBe(true);
            await checkPositions(3);
            expect(await insert()).toBe(true);
            await checkPositions(4);
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            await checkPositions(3);
            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            await checkPositions(4);
        });

        it('expands rows for a note on an empty bottom-edge cell on insert-down, undo, and redo', async () => {
            const { commands, model, worksheet } = createEdgeNoteBed({
                sheet1: { id: 'sheet1', rowCount: 4, columnCount: 4, cellData: { 2: { 0: { v: 123 } } } },
            });
            model.updateNote(unitId, 'sheet1', 3, 0, { id: 'note-a4', width: 160, height: 72, note: 'edge note', show: true });

            expect(await commands.executeCommand(InsertRangeMoveDownCommand.id, {
                range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            })).toBe(true);
            await flushAsyncWatchers();
            expect(worksheet.getRowCount()).toBe(5);
            expect(worksheet.getCellRaw(3, 0)?.v).toBe(123);
            expect(model.getNote(unitId, 'sheet1', { row: 3, col: 0 })).toBeUndefined();
            expect(model.getNote(unitId, 'sheet1', { row: 4, col: 0 })).toMatchObject({ id: 'note-a4', row: 4, col: 0, note: 'edge note', show: true });

            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            await flushAsyncWatchers();
            expect(worksheet.getRowCount()).toBe(4);
            expect(worksheet.getCellRaw(2, 0)?.v).toBe(123);
            expect(model.getNote(unitId, 'sheet1', { row: 4, col: 0 })).toBeUndefined();
            expect(model.getNote(unitId, 'sheet1', { row: 3, col: 0 })).toMatchObject({ id: 'note-a4', row: 3, col: 0, note: 'edge note', show: true });

            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            await flushAsyncWatchers();
            expect(worksheet.getRowCount()).toBe(5);
            expect(worksheet.getCellRaw(3, 0)?.v).toBe(123);
            expect(model.getNote(unitId, 'sheet1', { row: 4, col: 0 })).toMatchObject({ id: 'note-a4', row: 4, col: 0, note: 'edge note', show: true });
        });

        it('expands columns for a note on an empty right-edge cell on insert-right, undo, and redo', async () => {
            const { commands, model, worksheet } = createEdgeNoteBed({
                sheet1: { id: 'sheet1', rowCount: 4, columnCount: 4, cellData: { 0: { 2: { v: 123 } } } },
            });
            model.updateNote(unitId, 'sheet1', 0, 3, { id: 'note-d1', width: 160, height: 72, note: 'edge col note', show: true });

            expect(await commands.executeCommand(InsertRangeMoveRightCommand.id, {
                range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            })).toBe(true);
            await flushAsyncWatchers();
            expect(worksheet.getColumnCount()).toBe(5);
            expect(worksheet.getCellRaw(0, 3)?.v).toBe(123);
            expect(model.getNote(unitId, 'sheet1', { row: 0, col: 3 })).toBeUndefined();
            expect(model.getNote(unitId, 'sheet1', { row: 0, col: 4 })).toMatchObject({ id: 'note-d1', row: 0, col: 4, note: 'edge col note', show: true });

            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            await flushAsyncWatchers();
            expect(worksheet.getColumnCount()).toBe(4);
            expect(worksheet.getCellRaw(0, 2)?.v).toBe(123);
            expect(model.getNote(unitId, 'sheet1', { row: 0, col: 4 })).toBeUndefined();
            expect(model.getNote(unitId, 'sheet1', { row: 0, col: 3 })).toMatchObject({ id: 'note-d1', row: 0, col: 3, note: 'edge col note', show: true });

            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            await flushAsyncWatchers();
            expect(worksheet.getColumnCount()).toBe(5);
            expect(worksheet.getCellRaw(0, 3)?.v).toBe(123);
            expect(model.getNote(unitId, 'sheet1', { row: 0, col: 4 })).toMatchObject({ id: 'note-d1', row: 0, col: 4, note: 'edge col note', show: true });
        });

        it('keeps grid size unchanged when shifted notes stay inside the grid or sit outside the shift band', async () => {
            const { commands, model, worksheet } = createEdgeNoteBed({
                sheet1: { id: 'sheet1', rowCount: 10, columnCount: 10, cellData: { 2: { 0: { v: 123 } } } },
            });
            model.updateNote(unitId, 'sheet1', 3, 0, { id: 'note-in-grid', width: 160, height: 72, note: 'in' });
            model.updateNote(unitId, 'sheet1', 9, 1, { id: 'note-other-col', width: 160, height: 72, note: 'side' });

            expect(await commands.executeCommand(InsertRangeMoveDownCommand.id, {
                range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            })).toBe(true);
            await flushAsyncWatchers();
            expect(worksheet.getRowCount()).toBe(10);
            expect(model.getNote(unitId, 'sheet1', { row: 4, col: 0 })?.id).toBe('note-in-grid');
            expect(model.getNote(unitId, 'sheet1', { row: 9, col: 1 })?.id).toBe('note-other-col');
        });

        it('handles multi-row shifts, empty cell matrices, repeated shifts, and multi-sheet isolation', async () => {
            const { commands, model, worksheet } = createEdgeNoteBed({
                sheet1: { id: 'sheet1', rowCount: 4, columnCount: 4, cellData: {} },
                sheet2: { id: 'sheet2', rowCount: 4, columnCount: 4, cellData: {} },
            }, ['sheet1', 'sheet2']);
            // Out-of-bounds corrupted note on sheet1 and edge note on sheet2 must not expand sheet1 on unrelated shift.
            model.updateNote(unitId, 'sheet1', 10, 0, { id: 'note-oob', width: 160, height: 72, note: 'oob' });
            model.updateNote(unitId, 'sheet2', 3, 0, { id: 'note-s2', width: 160, height: 72, note: 's2' });

            expect(await commands.executeCommand(InsertRangeMoveDownCommand.id, {
                range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            })).toBe(true);
            await flushAsyncWatchers();
            expect(worksheet.getRowCount()).toBe(4);

            // Add two valid notes in col A of sheet1 and shift by 2 rows, then undo/redo.
            model.updateNote(unitId, 'sheet1', 2, 0, { id: 'note-a3', width: 160, height: 72, note: 'a3' });
            model.updateNote(unitId, 'sheet1', 3, 0, { id: 'note-a4', width: 160, height: 72, note: 'a4' });
            expect(await commands.executeCommand(InsertRangeMoveDownCommand.id, {
                range: { startRow: 0, endRow: 1, startColumn: 0, endColumn: 0 },
            })).toBe(true);
            await flushAsyncWatchers();
            expect(worksheet.getRowCount()).toBe(6);
            expect(model.getNote(unitId, 'sheet1', { row: 4, col: 0 })?.id).toBe('note-a3');
            expect(model.getNote(unitId, 'sheet1', { row: 5, col: 0 })?.id).toBe('note-a4');

            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            await flushAsyncWatchers();
            expect(worksheet.getRowCount()).toBe(4);
            expect(model.getNote(unitId, 'sheet1', { row: 2, col: 0 })?.id).toBe('note-a3');
            expect(model.getNote(unitId, 'sheet1', { row: 3, col: 0 })?.id).toBe('note-a4');
        });
    });
});

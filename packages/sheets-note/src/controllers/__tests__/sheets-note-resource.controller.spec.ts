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

import type { Dependency, IWorkbookData, Workbook } from '@univerjs/core';
import type { ICopySheetCommandParams, IRemoveSheetCommandParams } from '@univerjs/sheets';
import {
    CommandType,
    Dimension,
    ICommandService,
    IConfirmService,
    ILogService,
    Inject,
    Injector,
    IResourceManagerService,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    LogLevel,
    Plugin,
    RedoCommand,
    TestConfirmService,
    touchDependencies,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    AddWorksheetMergeCommand,
    AddWorksheetMergeMutation,
    CopySheetCommand,
    CopyWorksheetEndMutation,
    InsertColByRangeCommand,
    InsertColMutation,
    InsertRowByRangeCommand,
    InsertRowMutation,
    InsertSheetMutation,
    RemoveColByRangeCommand,
    RemoveColMutation,
    RemoveRowByRangeCommand,
    RemoveRowMutation,
    RemoveSheetCommand,
    RemoveSheetMutation,
    RemoveWorksheetMergeCommand,
    RemoveWorksheetMergeMutation,
    SetRangeValuesMutation,
    SetSelectionsOperation,
    SetWorksheetActivateCommand,
    SetWorksheetActiveOperation,
    SheetInterceptorService,
    SheetLazyExecuteScheduleService,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import enUS from '@univerjs/sheets/locale/en-US';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISheetNote } from '../../models/sheets-note.model';
import { SheetDeleteNoteCommand, SheetUpdateNoteCommand } from '../../commands/commands/note.command';
import { PLUGIN_NAME } from '../../const';
import { SheetsNoteModel } from '../../models/sheets-note.model';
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
};

function createTestBed(resources?: Array<{ name: string; data: string }>) {
    const univer = new Univer();
    const injector = univer.__getInjector();
    const get = injector.get.bind(injector);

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
            // Ensure undo/redo exists and registers commands.
            this._injector.get(IUndoRedoService);

            ([
                [IConfirmService, { useClass: TestConfirmService }],
                [SheetInterceptorService],
                [SheetsSelectionsService],
                [SheetLazyExecuteScheduleService],
                [SheetsNoteModel],
                [SheetsNoteController],
                [SheetsNoteResourceController],
            ] as Dependency[]).forEach((d) => this._injector.add(d));

            touchDependencies(this._injector, [
                [SheetsNoteModel],
                [SheetsNoteController],
                [SheetsNoteResourceController],
            ]);
        }
    }

    univer.registerPlugin(TestPlugin);
    univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
        ...TEST_WORKBOOK_DATA,
        resources: resources ?? [],
    });

    get(IUniverInstanceService).focusUnit(unitId);

    const logService = get(ILogService);
    logService.setLogLevel(LogLevel.SILENT);

    const localeService = get(LocaleService);
    localeService.load({ 'en-US': enUS });
    localeService.setLocale(LocaleType.EN_US);

    const commandService = get(ICommandService);
    // Register sheet structure commands/mutations that resource controller intercepts.
    commandService.registerCommand(AddWorksheetMergeCommand);
    commandService.registerCommand(AddWorksheetMergeMutation);
    commandService.registerCommand(RemoveWorksheetMergeCommand);
    commandService.registerCommand(RemoveWorksheetMergeMutation);
    commandService.registerCommand(RemoveSheetCommand);
    commandService.registerCommand(CopySheetCommand);
    commandService.registerCommand(RemoveSheetMutation);
    commandService.registerCommand(InsertSheetMutation);
    commandService.registerCommand(CopyWorksheetEndMutation);
    commandService.registerCommand(SetRangeValuesMutation);
    commandService.registerCommand(SetSelectionsOperation);
    commandService.registerCommand(SetWorksheetActivateCommand);
    commandService.registerCommand(SetWorksheetActiveOperation);
    // Keep parity with existing ref-range test bed (some sheet commands expect these).
    commandService.registerCommand(InsertRowByRangeCommand);
    commandService.registerCommand(InsertColByRangeCommand);
    commandService.registerCommand(RemoveRowByRangeCommand);
    commandService.registerCommand(RemoveColByRangeCommand);
    commandService.registerCommand(InsertRowMutation);
    commandService.registerCommand(InsertColMutation);
    commandService.registerCommand(RemoveRowMutation);
    commandService.registerCommand(RemoveColMutation);
    // Note mutations are registered by SheetsNoteController.

    return {
        univer,
        get,
        injector,
        commandService,
    };
}

describe('SheetsNoteResourceController', () => {
    let univer: Univer;
    let get: Injector['get'];
    let commandService: ICommandService;

    beforeEach(() => {
        // Create empty bed by default.
        const testBed = createTestBed();
        univer = testBed.univer;
        get = testBed.get;
        commandService = testBed.commandService;
    });

    afterEach(() => univer.dispose());

    it('loads notes from snapshot resources', () => {
        univer.dispose();
        const note: ISheetNote = { id: 'n1', row: 1, col: 1, width: 160, height: 72, note: 'from snapshot' };
        const resources = [{
            name: PLUGIN_NAME,
            data: JSON.stringify({ [subUnitId]: { 1: { 1: note } } }),
        }];

        const testBed = createTestBed(resources);
        univer = testBed.univer;
        get = testBed.get;

        const model = get(SheetsNoteModel);
        expect(model.getNote(unitId, subUnitId, { row: 1, col: 1 })?.note).toBe('from snapshot');
    });

    it('assigns deterministic note ids on load so replaying edits and deletes after reload converges', async () => {
        const legacyResources = [{
            name: PLUGIN_NAME,
            data: JSON.stringify({
                [subUnitId]: {
                    1: { 1: { width: 160, height: 79, note: 'note-B2' } },
                    2: { 1: { width: 160, height: 79, note: 'note-B3' } },
                },
            }),
        }];

        // First load: edit B2 and delete B3 while capturing emitted mutations.
        univer.dispose();
        const first = createTestBed(legacyResources);
        univer = first.univer;
        get = first.get;
        commandService = first.commandService;

        const firstModel = get(SheetsNoteModel);
        const loadedB2 = firstModel.getNote(unitId, subUnitId, { row: 1, col: 1 });
        const loadedB3 = firstModel.getNote(unitId, subUnitId, { row: 2, col: 1 });
        expect(loadedB2?.id).toBeTruthy();
        expect(loadedB3?.id).toBeTruthy();
        expect(loadedB2?.id).not.toBe(loadedB3?.id);

        const mutations: Array<{ id: string; params: unknown }> = [];
        const disposable = commandService.onCommandExecuted((cmd) => {
            if (cmd.type === CommandType.MUTATION) {
                mutations.push({ id: cmd.id, params: structuredClone(cmd.params) });
            }
        });

        await commandService.executeCommand(SheetUpdateNoteCommand.id, {
            unitId,
            sheetId: subUnitId,
            row: 1,
            col: 1,
            note: { ...loadedB2!, note: 'edited-B2', show: true },
        });
        await commandService.executeCommand(SheetDeleteNoteCommand.id, {
            unitId,
            sheetId: subUnitId,
            row: 2,
            col: 1,
        });
        disposable.dispose();

        // Reload the same base snapshot in a fresh instance and replay captured mutations.
        univer.dispose();
        const second = createTestBed(legacyResources);
        univer = second.univer;
        get = second.get;
        commandService = second.commandService;

        const secondModel = get(SheetsNoteModel);
        expect(secondModel.getNote(unitId, subUnitId, { row: 1, col: 1 })?.id).toBe(loadedB2?.id);
        expect(secondModel.getNote(unitId, subUnitId, { row: 2, col: 1 })?.id).toBe(loadedB3?.id);

        for (const mutation of mutations) {
            await commandService.executeCommand(mutation.id, mutation.params as object);
        }

        const remainingNotes = Array.from(secondModel.getSheetNotes(unitId, subUnitId)?.values() ?? []);
        expect(remainingNotes).toHaveLength(1);
        expect(remainingNotes[0]).toMatchObject({
            id: loadedB2?.id,
            row: 1,
            col: 1,
            note: 'edited-B2',
            show: true,
        });
        expect(secondModel.getNote(unitId, subUnitId, { row: 1, col: 1 })?.note).toBe('edited-B2');
        expect(secondModel.getNote(unitId, subUnitId, { row: 2, col: 1 })).toBeUndefined();
    });

    it('derives distinct deterministic ids for id-less notes in merges and avoids collisions with existing ids', async () => {
        const ranges = [{ startRow: 1, endRow: 3, startColumn: 1, endColumn: 3 }];
        await commandService.executeCommand(AddWorksheetMergeCommand.id, { unitId, subUnitId, selections: ranges });

        const resources = [{
            name: PLUGIN_NAME,
            data: JSON.stringify({
                [subUnitId]: {
                    2: { 2: { width: 160, height: 72, note: 'merge-first' } },
                    3: { 2: { width: 160, height: 72, note: 'merge-second' } },
                    4: { 1: { width: 160, height: 72, note: 'colliding-before-explicit' } },
                    5: { 1: { id: `note_${subUnitId}_4_1`, row: 5, col: 1, width: 160, height: 72, note: 'explicit-after' } },
                },
            }),
        }];

        get(IResourceManagerService).loadResources(unitId, resources);
        const model = get(SheetsNoteModel);

        const firstMergeNote = model.getNote(unitId, subUnitId, { row: 1, col: 1 });
        const secondMergeNote = model.getNote(unitId, subUnitId, { row: 3, col: 2 });
        const collidingNote = model.getNote(unitId, subUnitId, { row: 4, col: 1 });
        const explicitNote = model.getNote(unitId, subUnitId, { row: 5, col: 1 });

        expect(firstMergeNote?.note).toBe('merge-first');
        expect(firstMergeNote?.id).toBe(`note_${subUnitId}_2_2`);
        expect(secondMergeNote?.note).toBe('merge-second');
        expect(secondMergeNote?.id).toBe(`note_${subUnitId}_3_2`);
        expect(collidingNote?.id).toBe(`note_${subUnitId}_4_1_1`);
        expect(explicitNote?.id).toBe(`note_${subUnitId}_4_1`);
        expect(model.getSheetNotes(unitId, subUnitId)?.size).toBe(4);
    });

    it('updates an existing note in place and avoids model id collisions when loading id-less resources', () => {
        const model = get(SheetsNoteModel);
        model.updateNote(unitId, subUnitId, 1, 1, { id: 'existing', row: 1, col: 1, width: 160, height: 72, note: 'old' });
        model.updateNote(unitId, subUnitId, 5, 5, { id: `note_${subUnitId}_2_1`, row: 5, col: 5, width: 160, height: 72, note: 'moved' });

        get(IResourceManagerService).loadResources(unitId, [{
            name: PLUGIN_NAME,
            data: JSON.stringify({
                [subUnitId]: {
                    1: { 1: { width: 160, height: 72, note: 'new' } },
                    2: { 1: { width: 160, height: 72, note: 'fresh' } },
                    3: null,
                    4: { 1: null },
                },
            }),
        }]);

        expect(model.getSheetNotes(unitId, subUnitId)?.size).toBe(3);
        expect(model.getNote(unitId, subUnitId, { row: 1, col: 1 })).toMatchObject({ id: 'existing', note: 'new' });
        expect(model.getNote(unitId, subUnitId, { row: 5, col: 5 })).toMatchObject({ id: `note_${subUnitId}_2_1`, note: 'moved' });
        expect(model.getNote(unitId, subUnitId, { row: 2, col: 1 })).toMatchObject({ id: `note_${subUnitId}_2_1_1`, note: 'fresh' });
    });

    it('recovers a note saved inside a merge without overwriting another note', async () => {
        const sheet = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!.getActiveSheet();
        const ranges = [{ startRow: 1, endRow: 3, startColumn: 1, endColumn: 3 }];
        await commandService.executeCommand(AddWorksheetMergeCommand.id, { unitId, subUnitId, selections: ranges });
        const note = { id: 'old', row: 2, col: 2, width: 160, height: 72, note: 'first saved note' };
        const second = { ...note, id: 'other', row: 3, note: 'second saved note' };
        get(IResourceManagerService).loadResources(unitId, [{
            name: PLUGIN_NAME,
            data: JSON.stringify({ [subUnitId]: { 2: { 2: note }, 3: { 2: second } } }),
        }]);
        const model = get(SheetsNoteModel);
        expect(model.getNote(unitId, subUnitId, { row: 1, col: 1 })).toEqual({ ...note, row: 1, col: 1 });
        expect(await commandService.executeCommand(RemoveWorksheetMergeCommand.id, { unitId, subUnitId, ranges })).toBe(true);
        expect(sheet.getMergedCell(3, 2)).toBeNull();
        expect(model.getNote(unitId, subUnitId, { row: 3, col: 2 })).toEqual(second);
    });

    it('clears unit notes on resource unload', () => {
        const model = get(SheetsNoteModel);
        model.updateNote(unitId, subUnitId, 2, 2, { id: 'n2', row: 2, col: 2, width: 160, height: 72, note: 'note' });
        expect(model.getSheetNotes(unitId, subUnitId)?.size).toBe(1);

        const resourceManager = get(IResourceManagerService);
        resourceManager.unloadResources(unitId, UniverInstanceType.UNIVER_SHEET);
        expect(model.getUnitNotes(unitId)).toBeUndefined();
    });

    it.each([Dimension.ROWS, Dimension.COLUMNS])('keeps each merge anchor and restores covered notes on undo (%s)', async (value) => {
        const model = get(SheetsNoteModel);
        const sheet = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!.getActiveSheet();
        const ranges = [{ startRow: 1, endRow: 2, startColumn: 1, endColumn: 2 }];
        const notes = [[1, 1], [1, 2], [2, 1], [2, 2], [4, 4]].map(([row, col]) => ({
            id: `${row}-${col}`,
            row,
            col,
            width: 160,
            height: 72,
            note: `Note at ${row},${col}`,
            show: true,
        }));
        for (const note of notes) {
            model.updateNote(unitId, subUnitId, note.row, note.col, note);
        }
        const stored = () => Array.from(model.getSheetNotes(unitId, subUnitId)!.values()).sort((a, b) => a.id.localeCompare(b.id));
        const params = { unitId, subUnitId, selections: ranges, value };
        const confirm = vi.spyOn(get(IConfirmService), 'confirm').mockResolvedValueOnce(false);
        expect(await commandService.executeCommand(AddWorksheetMergeCommand.id, params)).toBe(false);
        expect(stored()).toEqual(notes);
        expect(sheet.getMergeData()).toHaveLength(0);

        await commandService.executeCommand(SetSelectionsOperation.id, {
            unitId,
            subUnitId,
            selections: [{ range: ranges[0], primary: { startRow: 2, endRow: 2, startColumn: 2, endColumn: 2, actualRow: 2, actualColumn: 2 } }],
        });
        expect(await commandService.executeCommand(AddWorksheetMergeCommand.id, params)).toBe(true);
        const kept = notes.filter(({ row, col }) => (value === Dimension.ROWS ? col === 1 : row === 1) || row === 4);
        expect(stored()).toEqual(kept);
        expect(get(SheetsSelectionsService).getCurrentLastSelection()?.primary).toMatchObject(sheet.getMergedCell(2, 2)!);
        expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
        expect(stored()).toEqual(notes);
        expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
        expect(stored()).toEqual(kept);
        expect(await commandService.executeCommand(RemoveWorksheetMergeCommand.id, { unitId, subUnitId, ranges })).toBe(true);
        expect(stored()).toEqual(kept);
        confirm.mockRestore();
    });

    it('merges a single covered note without a conflict and restores it on undo', async () => {
        const model = get(SheetsNoteModel);
        const note = { id: 'single', row: 2, col: 2, width: 160, height: 72, note: 'covered' };
        model.updateNote(unitId, subUnitId, 2, 2, note);
        const confirm = vi.spyOn(get(IConfirmService), 'confirm').mockResolvedValue(false);
        expect(await commandService.executeCommand(AddWorksheetMergeCommand.id, {
            unitId,
            subUnitId,
            selections: [{ startRow: 1, endRow: 3, startColumn: 1, endColumn: 3 }],
        })).toBe(true);
        expect(model.getSheetNotes(unitId, subUnitId)?.size).toBe(0);
        expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
        expect(model.getNote(unitId, subUnitId, { row: 2, col: 2 })).toEqual(note);
        confirm.mockRestore();
    });

    it('intercepts RemoveSheetCommand to remove notes and supports undo', async () => {
        const model = get(SheetsNoteModel);
        model.updateNote(unitId, subUnitId, 3, 4, { id: 'n3', row: 3, col: 4, width: 160, height: 72, note: 'note' });

        // Need at least 2 sheets for RemoveSheetCommand to pass.
        const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
        workbook.addWorksheet('sheet2', 1, { id: 'sheet2', name: 'Sheet2', rowCount: 10, columnCount: 10, cellData: {} });

        expect(await commandService.executeCommand(SetWorksheetActivateCommand.id, { unitId, subUnitId })).toBeTruthy();

        const params: IRemoveSheetCommandParams = { unitId, subUnitId };
        expect(commandService.syncExecuteCommand(RemoveSheetCommand.id, params)).toBeTruthy();
        expect(model.getSheetNotes(unitId, subUnitId)?.size).toBe(0);

        // Undo should restore the sheet and its notes via UpdateNoteMutation in undo list.
        expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
        expect(model.getNote(unitId, subUnitId, { row: 3, col: 4 })?.id).toBe('n3');
    });

    it('intercepts CopySheetCommand to copy notes to target sheet and supports undo', async () => {
        const model = get(SheetsNoteModel);
        model.updateNote(unitId, subUnitId, 1, 2, { id: 'n4', row: 1, col: 2, width: 160, height: 72, note: 'note' });

        // Need at least 2 sheets for RemoveSheetCommand used by undo in CopySheetCommand to pass.
        const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
        workbook.addWorksheet('sheet2', 1, { id: 'sheet2', name: 'Sheet2', rowCount: 10, columnCount: 10, cellData: {} });

        expect(await commandService.executeCommand(SetWorksheetActivateCommand.id, { unitId, subUnitId })).toBeTruthy();

        const params: ICopySheetCommandParams = { unitId, subUnitId };
        expect(commandService.syncExecuteCommand(CopySheetCommand.id, params)).toBeTruthy();

        const copiedSheetId = workbook.getSheets()[1].getSheetId();
        expect(copiedSheetId).not.toBe(subUnitId);

        expect(model.getSheetNotes(unitId, copiedSheetId)?.size).toBe(1);

        const copiedNotes = Array.from(model.getSheetNotes(unitId, copiedSheetId)!.values());
        expect(copiedNotes[0].row).toBe(1);
        expect(copiedNotes[0].col).toBe(2);
        expect(copiedNotes[0].note).toBe('note');
        // Copied note should have a new id.
        expect(copiedNotes[0].id).not.toBe('n4');

        expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
        expect(model.getSheetNotes(unitId, copiedSheetId)?.size).toBe(0);
    });
});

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
import type { IThreadComment } from '@univerjs/thread-comment';
import { ICommandService, ILogService, Inject, Injector, IUndoRedoService, IUniverInstanceService, LocaleType, LogLevel, Plugin, touchDependencies, UndoCommand, Univer, UniverInstanceType } from '@univerjs/core';
import {
    InsertColMutation,
    InsertRowMutation,
    InsertSheetMutation,
    RefRangeService,
    RemoveColByRangeCommand,
    RemoveColMutation,
    RemoveRowByRangeCommand,
    RemoveRowMutation,
    RemoveSheetCommand,
    RemoveSheetMutation,
    SetRangeValuesMutation,
    SetSelectionsOperation,
    SetWorksheetActiveOperation,
    SheetInterceptorService,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import {
    AddCommentMutation,
    DeleteCommentMutation,
    IThreadCommentDataSourceService,
    ResolveCommentMutation,
    ThreadCommentDataSourceService,
    ThreadCommentModel,
    UpdateCommentMutation,
    UpdateCommentRefMutation,
} from '@univerjs/thread-comment';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SheetsThreadCommentModel } from '../../models/sheets-thread-comment.model';
import { SheetsThreadCommentRefRangeController } from '../sheets-thread-comment-ref-range.controller';
import { SheetsThreadCommentResourceController } from '../sheets-thread-comment-resource.controller';

const unitId = 'test';
const subUnitId = 'sheet1';

function createWorkbookData(): IWorkbookData {
    return {
        id: unitId,
        sheetOrder: [subUnitId, 'sheet2'],
        name: '',
        appVersion: '0.15.4',
        locale: LocaleType.EN_US,
        styles: {},
        sheets: {
            [subUnitId]: { id: subUnitId, name: 'Sheet1', rowCount: 10, columnCount: 10, cellData: {} },
            sheet2: { id: 'sheet2', name: 'Sheet2', rowCount: 10, columnCount: 10, cellData: {} },
        },
    };
}

function createComment(id: string, text: string, overrides: Partial<IThreadComment> = {}): IThreadComment {
    return {
        id,
        threadId: 'root',
        ref: 'D4',
        dT: '2025-01-01T00:00:00.000Z',
        personId: 'user-1',
        text: { dataStream: `${text}\r\n` },
        unitId,
        subUnitId,
        ...overrides,
    };
}

function createUndoTestBed() {
    const univer = new Univer();
    const injector = univer.__getInjector();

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
                [IThreadCommentDataSourceService, { useClass: ThreadCommentDataSourceService }],
                [ThreadCommentModel],
                [SheetsThreadCommentModel],
                [SheetsThreadCommentResourceController],
                [SheetsThreadCommentRefRangeController],
            ] as Dependency[]).forEach((d) => this._injector.add(d));
        }

        override onReady(): void {
            touchDependencies(this._injector, [
                [SheetsThreadCommentResourceController],
                [SheetsThreadCommentRefRangeController],
            ]);
        }
    }

    univer.registerPlugin(TestPlugin);
    univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, createWorkbookData());
    injector.get(IUniverInstanceService).focusUnit(unitId);
    injector.get(ILogService).setLogLevel(LogLevel.SILENT);

    const commandService = injector.get(ICommandService);
    [
        RemoveRowByRangeCommand,
        RemoveRowMutation,
        InsertRowMutation,
        RemoveColByRangeCommand,
        RemoveColMutation,
        InsertColMutation,
        RemoveSheetCommand,
        RemoveSheetMutation,
        InsertSheetMutation,
        SetWorksheetActiveOperation,
        SetRangeValuesMutation,
        SetSelectionsOperation,
        AddCommentMutation,
        UpdateCommentMutation,
        UpdateCommentRefMutation,
        ResolveCommentMutation,
        DeleteCommentMutation,
    ].forEach((command) => commandService.registerCommand(command));

    return {
        univer,
        commandService,
        model: injector.get(ThreadCommentModel),
        dataSourceService: injector.get(IThreadCommentDataSourceService),
    };
}

const removals: Array<[string, string, object]> = [
    ['row', RemoveRowByRangeCommand.id, { unitId, subUnitId, range: { startRow: 3, endRow: 3, startColumn: 0, endColumn: 9 } }],
    ['column', RemoveColByRangeCommand.id, { unitId, subUnitId, range: { startRow: 0, endRow: 9, startColumn: 3, endColumn: 3 } }],
    ['sheet', RemoveSheetCommand.id, { unitId, subUnitId }],
];

describe('undo restores sheet comment threads', () => {
    let univer: Univer;
    let commandService: ICommandService;
    let model: ThreadCommentModel;
    let dataSourceService: IThreadCommentDataSourceService;

    beforeEach(() => {
        ({ univer, commandService, model, dataSourceService } = createUndoTestBed());

        // The thread is edited, resolved and replied to after its range has been registered.
        commandService.syncExecuteCommand(AddCommentMutation.id, { unitId, subUnitId, comment: createComment('root', 'original') });
        commandService.syncExecuteCommand(UpdateCommentMutation.id, { unitId, subUnitId, payload: { commentId: 'root', text: { dataStream: 'edited\r\n' } } });
        commandService.syncExecuteCommand(ResolveCommentMutation.id, { unitId, subUnitId, commentId: 'root', resolved: true });
        commandService.syncExecuteCommand(AddCommentMutation.id, { unitId, subUnitId, comment: createComment('reply', 'a reply', { parentId: 'root', ref: '' }) });
    });

    afterEach(() => univer.dispose());

    it.each(removals)('keeps the latest text, resolved state and replies after undoing a %s removal', async (_name, commandId, params) => {
        expect(await commandService.executeCommand(commandId, params)).toBe(true);
        expect(model.getThread(unitId, subUnitId, 'root')).toBeUndefined();

        expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
        const thread = model.getThread(unitId, subUnitId, 'root');
        expect(thread?.root).toMatchObject({ ref: 'D4', text: { dataStream: 'edited\r\n' }, resolved: true });
        expect(thread?.children.map(({ id, text }) => [id, text.dataStream])).toEqual([['reply', 'a reply\r\n']]);
    });

    it.each(removals)('leaves the replies out when undoing a %s removal if update mutations are not synced', async (_name, commandId, params) => {
        dataSourceService.syncUpdateMutationToColla = false;

        expect(await commandService.executeCommand(commandId, params)).toBe(true);
        expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
        const thread = model.getThread(unitId, subUnitId, 'root');
        expect(thread?.root).toMatchObject({ ref: 'D4', text: { dataStream: 'edited\r\n' }, resolved: true });
        expect(thread?.children).toEqual([]);
    });
});

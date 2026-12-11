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

import type { DocumentDataModel, IDocumentData, ITextStyle } from '@univerjs/core';
import type { RenderUnit } from '@univerjs/engine-render';
import {
    DeleteDirection,
    DOCS_NORMAL_EDITOR_UNIT_ID_KEY,
    DocumentFlavor,
    HorizontalAlign,
    ICommandService,
    IUniverInstanceService,
    NamedStyleType,
    RANGE_DIRECTION,
    RedoCommand,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    DeleteTextCommand,
    DocLayoutExecutorService,
    DocSelectionManagerService,
    DocSkeletonManagerService,
    DocStateChangeManagerService,
    DocStateEmitService,
    InsertTextCommand,
    RichTextEditingMutation,
    UniverDocsPlugin,
    UpdateTextCommand,
} from '@univerjs/docs';
import {
    CanvasColorService,
    ICanvasColorService,
    IRenderManagerService,
    NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
    RenderManagerService,
} from '@univerjs/engine-render';
import { describe, expect, it, onTestFinished } from 'vitest';
import { getTextRunForSelection } from '../../../basics/paragraph';
import { DocMoveCursorController } from '../../../controllers/doc-move-cursor.controller';
import { EditorService, IEditorService } from '../../../services/editor/editor-manager.service';
import { getEditorRuntimeConfig } from '../../../services/editor/editor-runtime-config';
import { MoveSelectionOperation } from '../../operations/doc-cursor.operation';
import { CutContentCommand } from '../clipboard.inner.command';
import { DeleteLeftCommand, DeleteRightCommand, MergeTwoParagraphCommand } from '../doc-delete.command';

describe('empty editor deletion', () => {
    it.each([
        { formatting: 'mixed', selectAll: true },
        { formatting: 'whole cell', selectAll: true },
        { formatting: 'mixed', selectAll: false },
        { formatting: 'whole cell', selectAll: false },
    ])('retypes in the cell font with $formatting formatting and selectAll=$selectAll', async ({ formatting, selectAll }) => {
        const univer = new Univer();
        const injector = univer.__getInjector();
        const unitId = DOCS_NORMAL_EDITOR_UNIT_ID_KEY;
        let skeleton: DocSkeletonManagerService | undefined;
        injector.add([IRenderManagerService, { useValue: {
            createRender: () => null,
            getRenderUnitById: () => skeleton && { with: () => skeleton },
        } as unknown as IRenderManagerService }]);
        injector.add([DocSelectionManagerService]);
        injector.add([DocStateEmitService]);
        injector.add([DocLayoutExecutorService]);
        injector.add([IEditorService, { useClass: EditorService }]);
        const cellStyle: ITextStyle = { fs: 18, cl: { rgb: '#008800' }, it: 1 };
        const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
            id: unitId,
            body: {
                dataStream: 'AB\r\n',
                paragraphs: [{ startIndex: 2, paragraphId: 'source' }],
                textRuns: formatting === 'mixed'
                    ? [
                        { st: 0, ed: 1, ts: { fs: 24, cl: { rgb: '#ff0000' }, bl: 1 } },
                        { st: 1, ed: 3, ts: { fs: 12, bl: 1, cl: { rgb: '#0000ff' } } },
                    ]
                    : [{ st: 0, ed: 2, ts: cellStyle }],
            },
        });
        const registration = injector.get(IEditorService).register({
            initialSnapshot: model.getSnapshot(),
            renderConfig: { getEmptyTextStyle: () => cellStyle },
        }, document.createElement('div'));
        onTestFinished(() => {
            registration.dispose();
            skeleton?.dispose();
            univer.dispose();
        });

        injector.get(IUniverInstanceService).focusUnit(unitId);
        skeleton = injector.createInstance(DocSkeletonManagerService, { unit: model, unitId, type: UniverInstanceType.UNIVER_DOC });
        const commands = injector.get(ICommandService);
        for (const command of [DeleteLeftCommand, DeleteTextCommand, CutContentCommand, InsertTextCommand, RichTextEditingMutation]) {
            commands.registerCommand(command);
        }
        const selections = injector.get(DocSelectionManagerService);
        selections.__TEST_ONLY_setCurrentSelection({ unitId, subUnitId: unitId });
        const ranges = selectAll ? [[0, 2]] : [[2, 2], [1, 1]];
        for (const [startOffset, endOffset] of ranges) {
            selections.__TEST_ONLY_add([{ startOffset, endOffset, collapsed: startOffset === endOffset, isActive: true }]);
            skeleton.getViewModel().reset(model);
            skeleton.getSkeleton().calculate();
            await commands.executeCommand(DeleteLeftCommand.id);
        }
        expect(model.getBody()?.dataStream).toBe('\r\n');
        const range = { startOffset: 0, endOffset: 0, collapsed: true };
        const run = getTextRunForSelection(model.getBody()!, range, {}, null, true, getEditorRuntimeConfig(model));
        await commands.executeCommand(InsertTextCommand.id, {
            unitId,
            segmentId: '',
            range,
            body: { dataStream: 'NEW', textRuns: [{ ...run, st: 0, ed: 3 }] },
        });
        expect(model.getBody()?.dataStream).toBe('NEW\r\n');
        const replacementRun = model.getBody()?.textRuns?.find((run) => run.st === 0 && run.ed >= 'NEW'.length);
        expect(replacementRun?.ts).toEqual(cellStyle);
    });

    it.each([DeleteLeftCommand, DeleteRightCommand])('keeps registered embedded editor formatting for $id', async (command) => {
        const univer = new Univer();
        const injector = univer.__getInjector();
        // The headless test has no canvas. Editor registration can precede render creation.
        let skeletonManager: DocSkeletonManagerService | undefined;
        injector.add([IRenderManagerService, { useValue: {
            createRender: () => null,
            getRenderUnitById: () => skeletonManager ? { with: () => skeletonManager } : undefined,
        } as unknown as IRenderManagerService }]);
        injector.add([DocSelectionManagerService]);
        injector.add([DocStateEmitService]);
        injector.add([DocLayoutExecutorService]);
        injector.add([IEditorService, { useClass: EditorService }]);
        const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
            id: 'shape-editor',
            documentStyle: {},
            body: {
                dataStream: '\r\n',
                paragraphs: [{ startIndex: 0, paragraphId: 'empty', paragraphStyle: { horizontalAlign: HorizontalAlign.CENTER } }],
                textRuns: [{ st: 0, ed: 1, ts: { fs: 16, bl: 1 } }],
            },
        });
        const registration = injector.get(IEditorService).register({ initialSnapshot: model.getSnapshot() }, document.createElement('div'));
        try {
            injector.get(IUniverInstanceService).focusUnit(model.getUnitId());
            skeletonManager = injector.createInstance(DocSkeletonManagerService, { unit: model, unitId: model.getUnitId(), type: UniverInstanceType.UNIVER_DOC });
            const commands = injector.get(ICommandService);
            [command, UpdateTextCommand, RichTextEditingMutation].forEach((entry) => commands.registerCommand(entry));
            const selections = injector.get(DocSelectionManagerService);
            selections.__TEST_ONLY_setCurrentSelection({ unitId: model.getUnitId(), subUnitId: model.getUnitId() });
            selections.replaceSelectionInfoWithoutRefresh({
                textRanges: [{ startOffset: 0, endOffset: 0, collapsed: true, isActive: true }],
                rectRanges: [],
                segmentId: '',
                segmentPage: 0,
                isEditing: true,
                style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
            });
            const before = structuredClone(model.getSnapshot());
            expect(await commands.executeCommand(command.id)).toBe(true);
            expect(await commands.executeCommand(command.id)).toBe(true);
            expect(model.getSnapshot()).toEqual(before);
        } finally {
            registration.dispose();
            skeletonManager?.dispose();
            univer.dispose();
        }
    });
});

describe('MergeTwoParagraphCommand segment selection', () => {
    it.each([DeleteDirection.LEFT, DeleteDirection.RIGHT])('keeps the footnote caret after merging in direction %s', async (direction) => {
        const univer = new Univer();
        const injector = univer.__getInjector();
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        injector.add([DocSelectionManagerService]);
        injector.add([DocStateEmitService]);
        const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
            id: 'note-merge',
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: { dataStream: 'Body\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'body' }] },
            notes: { note: { type: 'footnote' as const, noteId: 'note', body: {
                dataStream: 'First\rSecond\r\n',
                paragraphs: [{ startIndex: 5, paragraphId: 'first' }, { startIndex: 12, paragraphId: 'second' }],
            } } },
        });
        try {
            injector.get(IUniverInstanceService).focusUnit('note-merge');
            const commands = injector.get(ICommandService);
            commands.registerCommand(MergeTwoParagraphCommand);
            commands.registerCommand(RichTextEditingMutation);
            const selections = injector.get(DocSelectionManagerService);
            selections.__TEST_ONLY_setCurrentSelection({ unitId: 'note-merge', subUnitId: 'note-merge' });
            const offset = direction === DeleteDirection.LEFT ? 6 : 5;
            const range = { startOffset: offset, endOffset: offset, collapsed: true, isActive: true, segmentId: 'note' };
            selections.replaceSelectionInfoWithoutRefresh({
                textRanges: [range],
                rectRanges: [],
                segmentId: 'note',
                segmentPage: 2,
                isEditing: true,
                style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
            });
            expect(await commands.executeCommand(MergeTwoParagraphCommand.id, { direction, range })).toBe(true);
            expect(model.getSnapshot().notes!.note.body.dataStream).toBe('FirstSecond\r\n');
            expect(model.getSnapshot().body!.dataStream).toBe('Body\r\n');
            expect(selections.getActiveTextRange()).toMatchObject({ segmentId: 'note', startOffset: 5, endOffset: 5 });
        } finally {
            univer.dispose();
        }
    });
});

describe('boundary deletion', () => {
    it.each([
        { command: DeleteLeftCommand, granularity: 'word', start: 16, end: 16, expected: 'alpha beta \rdelta epsilon zeta\r\n' },
        { command: DeleteLeftCommand, granularity: 'line', start: 16, end: 16, expected: '\rdelta epsilon zeta\r\n' },
        { command: DeleteRightCommand, granularity: 'word', start: 6, end: 6, expected: 'alpha  gamma\rdelta epsilon zeta\r\n' },
        { command: DeleteRightCommand, granularity: 'line', start: 6, end: 6, expected: 'alpha \rdelta epsilon zeta\r\n' },
        { command: DeleteLeftCommand, granularity: 'line', start: 0, end: 0, expected: 'alpha beta gamma\rdelta epsilon zeta\r\n' },
        { command: DeleteRightCommand, granularity: 'line', start: 16, end: 16, expected: 'alpha beta gamma\rdelta epsilon zeta\r\n' },
        { command: DeleteLeftCommand, granularity: 'word', start: 2, end: 8, expected: 'alta gamma\rdelta epsilon zeta\r\n' },
    ])('$command.id at $start:$end deletes by $granularity', async ({ command, granularity, start, end, expected }) => {
        const univer = new Univer();
        const injector = univer.__getInjector();
        let skeletonManager: DocSkeletonManagerService | undefined;
        injector.add([IRenderManagerService, { useValue: {
            getRenderUnitById: () => ({
                components: new Map(),
                with: (token: unknown) => token === DocSkeletonManagerService ? skeletonManager : undefined,
            }),
        } as unknown as IRenderManagerService }]);
        injector.add([DocSelectionManagerService]);
        injector.add([DocStateEmitService]);
        injector.add([DocStateChangeManagerService]);
        injector.add([DocLayoutExecutorService]);
        injector.add([DocMoveCursorController]);
        const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
            id: 'boundary-editor',
            documentStyle: { pageSize: { width: 600, height: 400 } },
            body: {
                dataStream: 'alpha beta gamma\rdelta epsilon zeta\r\n',
                paragraphs: [{ startIndex: 16, paragraphId: 'first' }, { startIndex: 35, paragraphId: 'second' }],
            },
        });
        try {
            injector.get(IUniverInstanceService).focusUnit(model.getUnitId());
            skeletonManager = injector.createInstance(DocSkeletonManagerService, { unit: model, unitId: model.getUnitId(), type: UniverInstanceType.UNIVER_DOC });
            const commands = injector.get(ICommandService);
            [command, MoveSelectionOperation, CutContentCommand, DeleteTextCommand, MergeTwoParagraphCommand, RichTextEditingMutation].forEach((entry) => commands.registerCommand(entry));
            injector.get(DocMoveCursorController);
            injector.get(DocStateChangeManagerService);
            const selections = injector.get(DocSelectionManagerService);
            selections.__TEST_ONLY_setCurrentSelection({ unitId: model.getUnitId(), subUnitId: model.getUnitId() });
            // The headless render boundary records ranges produced by the real cursor controller.
            const refresh = selections.refreshSelection$.subscribe((value) => {
                if (!value) return;
                selections.replaceSelectionInfoWithoutRefresh({ textRanges: value.docRanges.map((range) => ({
                    startOffset: Math.min(range.startOffset!, range.endOffset!),
                    endOffset: Math.max(range.startOffset!, range.endOffset!),
                    collapsed: range.startOffset === range.endOffset,
                    direction: range.startOffset! <= range.endOffset! ? RANGE_DIRECTION.FORWARD : RANGE_DIRECTION.BACKWARD,
                    isActive: true,
                })), rectRanges: [], segmentId: '', segmentPage: -1, isEditing: true, style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE });
            });
            selections.__TEST_ONLY_add([{ startOffset: start, endOffset: end, collapsed: start === end, isActive: true }]);
            const before = model.getBody()!.dataStream;
            await commands.executeCommand(command.id, { granularity });
            expect(model.getBody()!.dataStream).toBe(expected);
            if (expected !== before) {
                await commands.executeCommand(UndoCommand.id);
                expect(model.getBody()!.dataStream).toBe(before);
                await commands.executeCommand(RedoCommand.id);
                expect(model.getBody()!.dataStream).toBe(expected);
            }
            refresh.unsubscribe();
        } finally {
            skeletonManager?.dispose();
            univer.dispose();
        }
    });
});

describe('folded heading deletion boundaries', () => {
    it.each([
        { command: DeleteRightCommand, offset: 3 },
        { command: DeleteLeftCommand, offset: 9 },
    ])('$command.id expands hidden content before deleting', async ({ command, offset }) => {
        const univer = new Univer();
        const injector = univer.__getInjector();
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        univer.registerPlugin(UniverDocsPlugin);
        injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
        const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
            id: 'fold-delete',
            documentStyle: { documentFlavor: DocumentFlavor.MODERN },
            body: { dataStream: 'One\rText\rTwo\rTail\r\n', paragraphs: [
                { startIndex: 3, paragraphId: 'one', headingCollapsed: true, paragraphStyle: { namedStyleType: NamedStyleType.HEADING_1 } },
                { startIndex: 8, paragraphId: 'text' },
                { startIndex: 12, paragraphId: 'two', paragraphStyle: { namedStyleType: NamedStyleType.HEADING_1 } },
                { startIndex: 17, paragraphId: 'tail' },
            ] },
        });
        const render = injector.get(IRenderManagerService).createRender(model.getUnitId()) as RenderUnit;
        render.deactivate();
        render.addRenderDependencies([[DocSkeletonManagerService]]);
        try {
            injector.get(IUniverInstanceService).focusUnit(model.getUnitId());
            const commands = injector.get(ICommandService);
            commands.registerCommand(command);
            const selections = injector.get(DocSelectionManagerService);
            selections.__TEST_ONLY_setCurrentSelection({ unitId: model.getUnitId(), subUnitId: model.getUnitId() });
            selections.__TEST_ONLY_add([{ startOffset: offset, endOffset: offset, collapsed: true, isActive: true }]);
            const before = model.getBody()!.dataStream;
            expect(await commands.executeCommand(command.id)).toBe(true);
            expect(model.getBody()!.dataStream).toBe(before);
            expect(model.getBody()!.paragraphs![0].headingCollapsed).toBe(false);
        } finally {
            univer.dispose();
        }
    });
});

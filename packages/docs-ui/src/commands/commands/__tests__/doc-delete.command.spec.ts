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

import type { DocumentDataModel, IDocumentData } from '@univerjs/core';
import type { RenderUnit } from '@univerjs/engine-render';
import {
    DeleteDirection,
    DocumentFlavor,
    HorizontalAlign,
    ICommandService,
    IUniverInstanceService,
    LocaleService,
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
    DocReviewService,
    DocSelectionManagerService,
    DocSkeletonManagerService,
    DocStateChangeManagerService,
    DocStateEmitService,
    ReviewDocumentRevisionCommand,
    RichTextEditingMutation,
    UniverDocsPlugin,
    UpdateTextCommand,
} from '@univerjs/docs';
import {
    CanvasColorService,
    DocumentSkeleton,
    ICanvasColorService,
    IRenderManagerService,
    NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
    RenderManagerService,
} from '@univerjs/engine-render';
import { describe, expect, it, vi } from 'vitest';
import { DocMoveCursorController } from '../../../controllers/doc-move-cursor.controller';
import { EditorService, IEditorService } from '../../../services/editor/editor-manager.service';
import { MoveSelectionOperation } from '../../operations/doc-cursor.operation';
import { CutContentCommand } from '../clipboard.inner.command';
import { DeleteLeftCommand, DeleteRightCommand, MergeTwoParagraphCommand } from '../doc-delete.command';
import { createCommandTestBed } from './create-command-test-bed';

describe.each(['header', 'footer', 'footnote', 'endnote'] as const)('selected text in a %s', (type) => {
    describe.each(['direct', 'suggest'] as const)('%s mode', (mode) => {
        it.each([DeleteLeftCommand, DeleteRightCommand, CutContentCommand])('edits only the selected segment via $id', async (command) => {
            const body = { dataStream: 'ABCDE\r\n', paragraphs: [{ startIndex: 5, paragraphId: 'segment' }] };
            const segmentId = 's';
            const data: IDocumentData = {
                id: 'review-segment',
                documentStyle: {},
                body: { dataStream: 'Body\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'p' }] },
            };
            if (type === 'header') data.headers = { s: { headerId: segmentId, body } };
            else if (type === 'footer') data.footers = { s: { footerId: segmentId, body } };
            else data.notes = { s: { noteId: segmentId, type, body } };
            const { doc, get, univer } = createCommandTestBed(data, [[DocReviewService]]);
            try {
                const unitId = doc.getUnitId();
                const commands = get(ICommandService);
                [DeleteLeftCommand, DeleteRightCommand, CutContentCommand, RichTextEditingMutation, MoveSelectionOperation]
                    .forEach((entry) => commands.registerCommand(entry));
                const manager = get(DocSkeletonManagerService);
                vi.spyOn(manager, 'getSkeleton').mockReturnValue(DocumentSkeleton.create(manager.getViewModel(), get(LocaleService)));
                get(DocReviewService).setWriteMode(doc, mode);
                const selections = get(DocSelectionManagerService);
                selections.__TEST_ONLY_setCurrentSelection({ unitId, subUnitId: unitId });
                selections.__TEST_ONLY_add([{ startOffset: 1, endOffset: 3, collapsed: false, isActive: true, segmentId }]);
                const textRanges = [{ startOffset: 1, endOffset: 1, collapsed: true, segmentId }];
                expect(await commands.executeCommand(command.id, { segmentId, textRanges })).toBe(true);
                expect(doc.getBody()?.dataStream).toBe('Body\r\n');
                const target = doc.getSelfOrHeaderFooterModel(segmentId)!.getBody()!;
                expect(target.dataStream).toBe('ADE\r\n');
                if (mode === 'suggest') {
                    expect(Object.values(target.revisions!)).toMatchObject([{ kind: 'delete', fragment: { dataStream: 'BC' } }]);
                } else {
                    expect(target.revisions).toBeUndefined();
                }
            } finally {
                univer.dispose();
            }
        });
    });
});

it.each([DeleteDirection.LEFT, DeleteDirection.RIGHT])('rejects a tracked paragraph join and restores both paragraph styles', async (direction) => {
    const paragraphs = [
        { startIndex: 1, paragraphId: 'first', paragraphStyle: { horizontalAlign: HorizontalAlign.CENTER } },
        { startIndex: 3, paragraphId: 'second', paragraphStyle: { horizontalAlign: HorizontalAlign.RIGHT } },
    ];
    const { doc, get, univer } = createCommandTestBed({
        id: 'review-join',
        documentStyle: {},
        body: { dataStream: 'A\rB\r\n', paragraphs },
    }, [[DocReviewService]]);
    try {
        const unitId = doc.getUnitId();
        const commands = get(ICommandService);
        [MergeTwoParagraphCommand, RichTextEditingMutation].forEach((entry) => commands.registerCommand(entry));
        get(DocReviewService).setWriteMode(doc, 'suggest');
        const selections = get(DocSelectionManagerService);
        selections.__TEST_ONLY_setCurrentSelection({ unitId, subUnitId: unitId });
        const offset = direction === DeleteDirection.LEFT ? 2 : 1;
        const range = { startOffset: offset, endOffset: offset, collapsed: true, isActive: true, segmentId: '' };
        selections.__TEST_ONLY_add([range]);
        expect(await commands.executeCommand(MergeTwoParagraphCommand.id, { direction, range })).toBe(true);
        expect(doc.getBody()?.dataStream).toBe('AB\r\n');
        const [revisionId] = get(DocReviewService).getVisibleChangeIds(doc);
        expect(doc.getBody()?.revisions?.[revisionId].kind).toBe('deleteParagraphMark');
        expect(commands.syncExecuteCommand(ReviewDocumentRevisionCommand.id, { unitId, revisionId, kind: 'decision', decision: 'reject' })).toBe(true);
        expect(doc.getBody()?.paragraphs).toEqual(paragraphs);
        expect(doc.getBody()?.dataStream).toBe('A\rB\r\n');
    } finally {
        univer.dispose();
    }
});

describe('empty editor deletion', () => {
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

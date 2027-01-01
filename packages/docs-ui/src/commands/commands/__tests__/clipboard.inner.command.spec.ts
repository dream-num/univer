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

import type { IDocumentData } from '@univerjs/core';
import {
    CustomRangeType,
    DocumentDataModel,
    DocumentFlavor,
    HorizontalAlign,
    ICommandService,
    Injector,
    IUniverInstanceService,
    JSONX,
    RedoCommand,
    TextX,
    UndoCommand,
    Univer,
    UniverInstanceType,
    validateDocumentStructure,
} from '@univerjs/core';
import {
    DocLayoutExecutorService,
    DocSelectionManagerService,
    DocSkeletonManagerService,
    DocStateChangeManagerService,
    DocStateEmitService,
    InsertTextCommand,
    RichTextEditingMutation,
    SetTextSelectionsOperation,
} from '@univerjs/docs';
import {
    CanvasColorService,
    DocumentViewModel,
    ICanvasColorService,
    IRenderManagerService,
    NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
    RenderManagerService,
} from '@univerjs/engine-render';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInternalClipboardDocData } from '../../../services/clipboard/internal-fragment';
import { CutContentCommand, getCutActionsFromDocRanges, InnerPasteCommand } from '../clipboard.inner.command';

describe('getCutActionsFromDocRanges', () => {
    it.each([false, true])('keeps formatting only for embedded-editor clearing (%s), with reversible actions', (preserveFormatting) => {
        const injector = new Injector();
        const model = injector.createInstance(DocumentDataModel, {
            id: 'shape-text',
            body: {
                dataStream: 'AB\rCD\r\n',
                customBlocks: [],
                customDecorations: [],
                customRanges: [],
                paragraphs: [
                    { startIndex: 2, paragraphId: 'first', paragraphStyle: { horizontalAlign: HorizontalAlign.CENTER } },
                    { startIndex: 5, paragraphId: 'second', paragraphStyle: { horizontalAlign: HorizontalAlign.RIGHT } },
                ],
                textRuns: [{ st: 0, ed: 2, ts: { fs: 16, bl: 1, cl: { rgb: '#ee8800' } } }],
            },
        });
        const before = structuredClone(model.getSnapshot());
        const actions = getCutActionsFromDocRanges(
            [{ startOffset: 0, endOffset: 6, collapsed: false }],
            [],
            model,
            injector.createInstance(DocumentViewModel, model),
            '',
            true,
            preserveFormatting
        );
        const undo = JSONX.invertWithDoc(actions, before);
        model.apply(actions);
        expect(model.getBody()?.dataStream).toBe('\r\n');
        expect(model.getBody()?.paragraphs?.[0].paragraphStyle).toEqual(preserveFormatting ? { horizontalAlign: HorizontalAlign.CENTER } : undefined);
        expect(model.getBody()?.textRuns ?? []).toEqual(preserveFormatting ? [{ st: 0, ed: 1, ts: before.body!.textRuns![0].ts }] : []);
        const cleared = structuredClone(model.getSnapshot());
        model.apply(undo);
        expect(model.getSnapshot()).toEqual(before);
        model.apply(actions);
        expect(model.getSnapshot()).toEqual(cleared);
        model.dispose();
        injector.dispose();
    });
});

const SOURCE: IDocumentData = {
    id: 'source',
    documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
    body: {
        dataStream: 'A\uFFFCB',
        textRuns: [{ st: 2, ed: 3, ts: { bl: 1 } }],
        customRanges: [{ startIndex: 1, endIndex: 1, wholeEntity: true, rangeId: 'reference', rangeType: CustomRangeType.FOOTNOTE, properties: { noteId: 'note' } }],
    },
    notes: {
        note: { type: 'footnote' as const, noteId: 'note', customMark: '†', referenceTextStyle: { fs: 8, va: 3 }, body: {
            dataStream: 'Explanation\r\n',
            paragraphs: [{ startIndex: 11, paragraphId: 'source-paragraph' }],
            sectionBreaks: [{ startIndex: 12, sectionId: 'source-section' }],
            textRuns: [{ st: 0, ed: 11, ts: { fs: 9.5 } }],
        } },
    },
};

describe('InnerPasteCommand', () => {
    let univer: Univer;
    let document: DocumentDataModel;
    let commands: ICommandService;
    let selections: DocSelectionManagerService;
    beforeEach(() => {
        univer = new Univer();
        const injector = univer.__getInjector();
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        injector.add([DocSelectionManagerService]);
        injector.add([DocStateEmitService]);
        injector.add([DocStateChangeManagerService]);
        injector.get(DocStateChangeManagerService);
        commands = injector.get(ICommandService);
        [InnerPasteCommand, InsertTextCommand, RichTextEditingMutation].forEach((command) => commands.registerCommand(command));
        document = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
            id: 'target',
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: { dataStream: '\r\n', customRanges: [], customDecorations: [], customBlocks: [], textRuns: [], paragraphs: [{ startIndex: 0, paragraphId: 'target-paragraph' }], sectionBreaks: [{ startIndex: 1, sectionId: 'target-section' }] },
        });
        injector.get(IUniverInstanceService).focusUnit(document.getUnitId());
        selections = injector.get(DocSelectionManagerService);
        selections.__TEST_ONLY_setCurrentSelection({ unitId: 'target', subUnitId: 'target' });
    });
    afterEach(() => univer.dispose());

    async function paste(offset: number, segmentId = '') {
        selections.replaceSelectionInfoWithoutRefresh({
            textRanges: [{ startOffset: offset, endOffset: offset, segmentId, collapsed: true, isActive: true }],
            rectRanges: [],
            segmentId,
            segmentPage: -1,
            isEditing: true,
            style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
        });
        return commands.executeCommand(InnerPasteCommand.id, {
            doc: createInternalClipboardDocData(SOURCE),
            segmentId,
            textRanges: [{ startOffset: offset + 3, endOffset: offset + 3, collapsed: true, segmentId }],
        });
    }

    it('copies independent rich notes and restores their identities through undo and redo', async () => {
        const before = structuredClone(document.getSnapshot());
        expect(await paste(0)).toBe(true);
        const first = structuredClone(document.getSnapshot());
        const firstId = Object.keys(first.notes!)[0];
        expect(firstId).not.toBe('note');
        expect(first.notes![firstId]).toMatchObject({ customMark: '†', referenceTextStyle: { fs: 8, va: 3 } });
        expect(first.notes![firstId].body.textRuns).toEqual(SOURCE.notes!.note.body.textRuns);
        commands.syncExecuteCommand(UndoCommand.id);
        expect(document.getSnapshot()).toEqual(before);
        commands.syncExecuteCommand(RedoCommand.id);
        expect(document.getSnapshot()).toEqual(first);
        expect(await paste(3)).toBe(true);
        const second = document.getSnapshot();
        const ids = second.body!.customRanges!.map((range) => range.properties!.noteId);
        expect(new Set(ids).size).toBe(2);
        expect(Object.keys(second.notes!)).toHaveLength(2);
        expect(validateDocumentStructure(second)).toEqual([]);
        expect(SOURCE.notes!.note.body.paragraphs![0].paragraphId).toBe('source-paragraph');
    });

    it('can replace an explicit range while undo restores the original selection', () => {
        document.reset({
            ...document.getSnapshot(),
            body: {
                dataStream: '25%\r\n',
                paragraphs: [{ startIndex: 3, paragraphId: 'target-paragraph' }],
                sectionBreaks: [{ startIndex: 4, sectionId: 'target-section' }],
            },
        });
        selections.replaceSelectionInfoWithoutRefresh({
            textRanges: [{ startOffset: 0, endOffset: 2, collapsed: false, isActive: true }],
            rectRanges: [],
            segmentId: '',
            segmentPage: -1,
            isEditing: true,
            style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
        });
        commands.syncExecuteCommand(InnerPasteCommand.id, {
            unitId: 'target',
            doc: { body: { dataStream: '7%' } },
            segmentId: '',
            selections: [{ startOffset: 0, endOffset: 3, collapsed: false }],
            textRanges: [{ startOffset: 2, endOffset: 2, collapsed: true }],
        });
        expect(document.getBody()?.dataStream).toBe('7%\r\n');

        commands.syncExecuteCommand(UndoCommand.id);
        expect(document.getBody()?.dataStream).toBe('25%\r\n');
        commands.syncExecuteCommand(RedoCommand.id);
        expect(document.getBody()?.dataStream).toBe('7%\r\n');
        commands.syncExecuteCommand(UndoCommand.id);
        commands.syncExecuteCommand(InsertTextCommand.id, {
            unitId: 'target',
            body: { dataStream: '3' },
            range: selections.getActiveTextRange(),
        });
        expect(document.getBody()?.dataStream).toBe('3%\r\n');
    });

    it('drops references in modern mode and adjusts following text styles', async () => {
        document.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        expect(await paste(0)).toBe(true);
        expect(document.getBody()!.dataStream).toBe('AB\r\n');
        expect(document.getBody()!.textRuns).toContainEqual(expect.objectContaining({ st: 1, ed: 2, ts: { bl: 1 } }));
        expect(document.getSnapshot().notes).toEqual({});
        expect(validateDocumentStructure(document.getSnapshot())).toEqual([]);
    });

    it('rejects nested references without leaving orphan note resources', async () => {
        await paste(0);
        const before = structuredClone(document.getSnapshot());
        const id = Object.keys(before.notes!)[0];
        expect(await paste(0, id)).toBe(false);
        expect(document.getSnapshot()).toEqual(before);
    });

    it.each(['sdtLocked', 'sdtContentLocked', 'unlocked', 'contentLocked'] as const)(
        'undoes and redoes a pasted %s SDT without blocking earlier independent edits',
        async (lock) => {
            expect(await commands.executeCommand(InsertTextCommand.id, {
                unitId: 'target',
                body: { dataStream: 'prev' },
                range: { startOffset: 0, endOffset: 0, collapsed: true },
                debounce: false,
            })).toBe(true);

            selections.replaceSelectionInfoWithoutRefresh({
                textRanges: [{ startOffset: 0, endOffset: 0, segmentId: '', collapsed: true, isActive: true }],
                rectRanges: [],
                segmentId: '',
                segmentPage: -1,
                isEditing: true,
                style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
            });
            expect(await commands.executeCommand(InnerPasteCommand.id, {
                doc: {
                    body: {
                        dataStream: 'ABC',
                        customRanges: [{
                            startIndex: 0,
                            endIndex: 2,
                            rangeId: 'control',
                            rangeType: CustomRangeType.SDT,
                            properties: { kind: 'richText', placement: 'inline', lock },
                        }],
                    },
                },
                segmentId: '',
                textRanges: [{ startOffset: 3, endOffset: 3, collapsed: true, segmentId: '' }],
            })).toBe(true);

            expect(await commands.executeCommand(InsertTextCommand.id, {
                unitId: 'target',
                body: { dataStream: 'later' },
                range: { startOffset: 0, endOffset: 0, collapsed: true },
                debounce: false,
            })).toBe(true);
            expect(document.getBody()?.dataStream).toBe('laterABCprev\r\n');

            // Three undos reach the empty document without getting stuck on the pasted control.
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(document.getBody()?.dataStream).toBe('ABCprev\r\n');
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(document.getBody()?.dataStream).toBe('prev\r\n');
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(document.getBody()?.dataStream).toBe('\r\n');

            // Three redos restore the pasted locked control and surrounding edits, and undo still succeeds again.
            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            expect(document.getBody()?.dataStream).toBe('prev\r\n');
            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            expect(document.getBody()?.dataStream).toBe('ABCprev\r\n');
            expect(document.getBody()?.customRanges?.[0]?.properties?.lock).toBe(lock);
            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            expect(document.getBody()?.dataStream).toBe('laterABCprev\r\n');

            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(document.getBody()?.dataStream).toBe('\r\n');
        }
    );

    it('still blocks undo and retries cleanly when a peer locks an initially unlocked pasted SDT', async () => {
        expect(await commands.executeCommand(InsertTextCommand.id, {
            unitId: 'target',
            body: { dataStream: 'prev' },
            range: { startOffset: 0, endOffset: 0, collapsed: true },
            debounce: false,
        })).toBe(true);

        selections.replaceSelectionInfoWithoutRefresh({
            textRanges: [{ startOffset: 0, endOffset: 0, segmentId: '', collapsed: true, isActive: true }],
            rectRanges: [],
            segmentId: '',
            segmentPage: -1,
            isEditing: true,
            style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
        });
        expect(await commands.executeCommand(InnerPasteCommand.id, {
            doc: {
                body: {
                    dataStream: 'ABC',
                    customRanges: [{
                        startIndex: 0,
                        endIndex: 2,
                        rangeId: 'control',
                        rangeType: CustomRangeType.SDT,
                        properties: { kind: 'richText', placement: 'inline', lock: 'unlocked' },
                    }],
                },
            },
            segmentId: '',
            textRanges: [{ startOffset: 3, endOffset: 3, collapsed: true, segmentId: '' }],
        })).toBe(true);

        const setPeerLock = (lock: 'sdtLocked' | 'unlocked') => {
            const pastedRange = document.getBody()!.customRanges![0];
            commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: 'target',
                actions: JSONX.getInstance().editOp(
                    new TextX().updateCustomRangeProperties(pastedRange, { ...pastedRange.properties, lock }).serialize(),
                    ['body']
                ),
                textRanges: null,
            }, { fromCollab: true });
        };

        setPeerLock('sdtLocked');
        expect(await commands.executeCommand(UndoCommand.id)).toBe(false);
        expect(document.getBody()?.dataStream).toBe('ABCprev\r\n');

        setPeerLock('unlocked');
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(document.getBody()?.dataStream).toBe('prev\r\n');
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(document.getBody()?.dataStream).toBe('\r\n');
    });
});

describe('CutContentCommand whole-document selection', () => {
    it('collapses the caret at zero and preserves selection through undo/redo when the last paragraph was active', async () => {
        const univer = new Univer();
        const injector = univer.__getInjector();
        injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        injector.add([DocSelectionManagerService]);
        injector.add([DocStateEmitService]);
        injector.add([DocStateChangeManagerService]);
        injector.add([DocLayoutExecutorService]);
        injector.get(DocStateChangeManagerService);
        const doc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
            id: 'clear-selection',
            body: {
                dataStream: 'First\rLast\r\n',
                paragraphs: [{ paragraphId: 'first', startIndex: 5 }, { paragraphId: 'last', startIndex: 10 }],
                customBlocks: [],
                customRanges: [],
                customDecorations: [],
            },
        });
        const renderManager = injector.get(IRenderManagerService);
        renderManager.registerRenderModule(UniverInstanceType.UNIVER_DOC, [DocSkeletonManagerService]);
        renderManager.createRender(doc.getUnitId());
        const commands = injector.get(ICommandService);
        [CutContentCommand, RichTextEditingMutation, SetTextSelectionsOperation].forEach((command) => commands.registerCommand(command));
        injector.get(IUniverInstanceService).focusUnit(doc.getUnitId());
        const selections = injector.get(DocSelectionManagerService);
        selections.__TEST_ONLY_setCurrentSelection({ unitId: doc.getUnitId(), subUnitId: doc.getUnitId() });
        const ranges = [
            { startOffset: 0, endOffset: 6, collapsed: false, isActive: false },
            { startOffset: 6, endOffset: 11, collapsed: false, isActive: true },
        ];
        selections.replaceSelectionInfoWithoutRefresh({
            textRanges: ranges,
            rectRanges: [],
            segmentId: '',
            segmentPage: -1,
            isEditing: true,
            style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
            options: { wholeDocument: true },
        });
        try {
            const before = structuredClone(doc.getBody());
            expect(await commands.executeCommand(CutContentCommand.id, {
                segmentId: '',
                selections: [ranges[1]],
                textRanges: [{ startOffset: 6, endOffset: 6, collapsed: true }],
            })).toBe(true);
            expect(doc.getBody()?.dataStream).toBe('\r\n');
            expect(selections.getActiveTextRange()).toMatchObject({ startOffset: 0, endOffset: 0, collapsed: true });
            injector.get(DocStateChangeManagerService).flushPendingChanges(doc.getUnitId());
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(doc.getBody()).toEqual(before);
            expect(selections.getTextRanges()?.map(({ startOffset, endOffset }) => [startOffset, endOffset])).toEqual([[0, 6], [6, 11]]);
            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            expect(doc.getBody()?.dataStream).toBe('\r\n');
            expect(selections.getActiveTextRange()).toMatchObject({ startOffset: 0, endOffset: 0, collapsed: true });
        } finally {
            univer.dispose();
        }
    });
});

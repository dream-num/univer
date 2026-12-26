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
    BooleanNumber,
    DocumentFlavor,
    ICommandService,
    IUndoRedoService,
    RedoCommand,
    UndoCommand,
} from '@univerjs/core';
import { NORMAL_TEXT_SELECTION_PLUGIN_STYLE } from '@univerjs/engine-render';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDocumentData, createTestBed } from '../../../facade/__tests__/create-test-bed';
import { DocSelectionManagerService } from '../../../services/doc-selection-manager.service';
import { CreateHeaderFooterCommand, HeaderFooterType } from '../create-header-footer.command';

describe('CreateHeaderFooterCommand', () => {
    let testBed: ReturnType<typeof createTestBed>;
    let commandService: ICommandService;

    beforeEach(() => {
        const documentData = createDocumentData('test', {
            dataStream: 'Hello,\r\n',
            paragraphs: [{ startIndex: 6, paragraphId: 'para_fixture_19' }],
            sectionBreaks: [{ sectionId: 'section_fixture_109', startIndex: 7 }],
        });
        documentData.documentStyle = {
            ...documentData.documentStyle,
            documentFlavor: DocumentFlavor.TRADITIONAL,
        };
        testBed = createTestBed(documentData);
        commandService = testBed.get(ICommandService);
    });

    afterEach(() => {
        testBed.univer.dispose();
    });

    it('creates only the requested header segment by default', () => {
        expect(commandService.syncExecuteCommand(CreateHeaderFooterCommand.id, {
            unitId: 'test',
            segmentId: 'header-segment-1',
            createType: HeaderFooterType.DEFAULT_HEADER,
        })).toBe(true);

        const snapshot = testBed.doc.getSnapshot();
        expect(snapshot.documentStyle.defaultHeaderId).toBe('header-segment-1');
        expect(snapshot.headers?.['header-segment-1'].body?.dataStream).toBe('\r\n');
        expect(snapshot.documentStyle.defaultFooterId).toBeFalsy();
        expect(Object.keys(snapshot.footers ?? {})).toEqual([]);
    });

    it('can create a paired footer for UI compatibility', () => {
        expect(commandService.syncExecuteCommand(CreateHeaderFooterCommand.id, {
            unitId: 'test',
            segmentId: 'header-segment-1',
            createType: HeaderFooterType.DEFAULT_HEADER,
            createMode: 'pair',
        })).toBe(true);

        const snapshot = testBed.doc.getSnapshot();
        expect(snapshot.documentStyle.defaultHeaderId).toBe('header-segment-1');
        expect(snapshot.documentStyle.defaultFooterId).toEqual(expect.any(String));
        expect(snapshot.footers?.[snapshot.documentStyle.defaultFooterId!].body?.dataStream).toBe('\r\n');
    });

    it('links a header to a specific section without changing the document default', () => {
        const sectionId = testBed.doc.getSnapshot().body?.sectionBreaks?.[0].sectionId;
        expect(commandService.syncExecuteCommand(CreateHeaderFooterCommand.id, {
            unitId: 'test',
            segmentId: 'section-header-1',
            createType: HeaderFooterType.DEFAULT_HEADER,
            sectionId,
        })).toBe(true);

        const snapshot = testBed.doc.getSnapshot();
        expect(snapshot.body?.sectionBreaks?.[0].defaultHeaderId).toBe('section-header-1');
        expect(snapshot.documentStyle.defaultHeaderId).toBeFalsy();
        expect(snapshot.headers?.['section-header-1'].body?.dataStream).toBe('\r\n');
    });

    it('preserves body selection across execute, undo, and redo when focusSegmentId is omitted (programmatic APIs)', async () => {
        const selections = testBed.get(DocSelectionManagerService);
        const unitId = testBed.doc.getUnitId();
        const target = { unitId, subUnitId: unitId };
        selections.__TEST_ONLY_setCurrentSelection(target);
        selections.replaceSelectionInfoWithoutRefresh({
            segmentId: '',
            segmentPage: -1,
            isEditing: true,
            style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
            textRanges: [{ segmentId: '', segmentPage: -1, startOffset: 4, endOffset: 4, collapsed: true, isActive: true }],
            rectRanges: [],
        }, target);

        const refreshed: unknown[] = [];
        const sub = selections.refreshSelection$.subscribe((event) => {
            if (event) {
                refreshed.push(event);
            }
        });
        try {
            expect(commandService.syncExecuteCommand(CreateHeaderFooterCommand.id, {
                unitId,
                segmentId: 'prog-header',
                createType: HeaderFooterType.DEFAULT_HEADER,
            })).toBe(true);
            expect(commandService.syncExecuteCommand(CreateHeaderFooterCommand.id, {
                unitId,
                headerFooterProps: { useFirstPageHeaderFooter: BooleanNumber.TRUE },
            })).toBe(true);
            await Promise.resolve();

            // Caret stays at body offset 4 and never jumps to 0.
            expect(refreshed).toEqual([]);
            expect(selections.getActiveTextRange()).toMatchObject({ segmentId: '', startOffset: 4, endOffset: 4 });

            // Moving caret elsewhere and running Undo/Redo never steals the caret back.
            selections.replaceSelectionInfoWithoutRefresh({
                segmentId: '',
                segmentPage: -1,
                isEditing: true,
                style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
                textRanges: [{ segmentId: '', segmentPage: -1, startOffset: 2, endOffset: 2, collapsed: true, isActive: true }],
                rectRanges: [],
            }, target);

            expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
            expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
            expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
            await Promise.resolve();
            expect(refreshed).toEqual([]);
            expect(selections.getActiveTextRange()).toMatchObject({ segmentId: '', startOffset: 2, endOffset: 2 });
        } finally {
            sub.unsubscribe();
        }
    });

    it('activates explicit focusSegmentId and focusSegmentPage across create, undo, and redo without throwing', async () => {
        const selections = testBed.get(DocSelectionManagerService);
        const unitId = testBed.doc.getUnitId();
        const target = { unitId, subUnitId: unitId };
        selections.__TEST_ONLY_setCurrentSelection(target);
        selections.replaceSelectionInfoWithoutRefresh({
            segmentId: '',
            segmentPage: -1,
            isEditing: true,
            style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
            textRanges: [{ segmentId: '', segmentPage: -1, startOffset: 3, endOffset: 3, collapsed: true, isActive: true }],
            rectRanges: [],
        }, target);

        expect(commandService.syncExecuteCommand(CreateHeaderFooterCommand.id, {
            unitId,
            segmentId: 'page5-header',
            focusSegmentId: 'page5-header',
            focusSegmentPage: 4,
            createType: HeaderFooterType.DEFAULT_HEADER,
            createMode: 'pair',
        })).toBe(true);
        await Promise.resolve();
        expect(selections.getSelectionInfo(target)).toMatchObject({ segmentId: 'page5-header', segmentPage: 4 });

        expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
        await Promise.resolve();
        expect(testBed.doc.getSnapshot().headers?.['page5-header']).toBeUndefined();
        expect(selections.getSelectionInfo(target)).toMatchObject({ segmentId: '', segmentPage: -1 });
        expect(selections.getActiveTextRange()).toMatchObject({ segmentId: '', startOffset: 3, endOffset: 3 });

        expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
        await Promise.resolve();
        expect(testBed.doc.getSnapshot().headers?.['page5-header']).toBeDefined();
        expect(selections.getSelectionInfo(target)).toMatchObject({ segmentId: 'page5-header', segmentPage: 4 });
    });

    it('separates debounced margin edits from an immediate discrete option toggle into distinct undo steps', async () => {
        vi.useFakeTimers();
        try {
            const unitId = testBed.doc.getUnitId();
            const undoRedo = testBed.get(IUndoRedoService);
            const initialMargin = testBed.doc.getSnapshot().documentStyle.marginHeader;
            const initialFirstPage = testBed.doc.getSnapshot().documentStyle.useFirstPageHeaderFooter;

            expect(commandService.syncExecuteCommand(CreateHeaderFooterCommand.id, {
                unitId,
                headerFooterProps: { marginHeader: 48 },
            })).toBe(true);
            // Discrete option toggle within the 300ms debounce window must flush the margin edit first.
            expect(commandService.syncExecuteCommand(CreateHeaderFooterCommand.id, {
                unitId,
                headerFooterProps: { useFirstPageHeaderFooter: BooleanNumber.TRUE },
            })).toBe(true);

            expect(undoRedo.getUndoRedoStatus(unitId)).toEqual({ undos: 2, redos: 0 });
            expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
            expect(testBed.doc.getSnapshot().documentStyle.useFirstPageHeaderFooter).toBe(initialFirstPage);
            expect(testBed.doc.getSnapshot().documentStyle.marginHeader).toBe(48);

            expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
            expect(testBed.doc.getSnapshot().documentStyle.marginHeader).toBe(initialMargin);
        } finally {
            vi.useRealTimers();
        }
    });

    it('returns false when the document is disabled and rejects the mutation', () => {
        testBed.doc.setDisabled(true);

        expect(commandService.syncExecuteCommand(CreateHeaderFooterCommand.id, {
            unitId: testBed.doc.getUnitId(),
            segmentId: 'blocked-footer',
            createType: HeaderFooterType.DEFAULT_FOOTER,
        })).toBe(false);
        expect(testBed.doc.getSnapshot().footers?.['blocked-footer']).toBeUndefined();
    });
});

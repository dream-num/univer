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

import type { IDocumentBody } from '@univerjs/core';
import {
    BlockType,
    DataStreamTreeTokenType,
    DeleteDirection,
    DrawingTypeEnum,
    getRichTextEditPath,
    ICommandService,
    IUndoRedoService,
    JSONX,
    PositionedObjectLayoutType,
    TextXActionType,
} from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDocumentData, createTestBed } from '../../../facade/__tests__/create-test-bed';
import { buildFragmentDeleteEdit, validateDocumentReviewSubmission } from '../../../services/doc-review.service';
import { RichTextEditingMutation } from '../../mutations/core-editing.mutation';
import { DeleteTextCommand, InsertTextCommand, UpdateTextCommand } from '../core-editing.command';

it('reassigns only the deleted glyph, preserving its nested ownership, undo and concurrent review boundaries', () => {
    const writer = { id: 'bea', name: 'Bea' };
    const body: IDocumentBody = {
        dataStream: '为七。\r\n',
        revisions: {
            old: { kind: 'delete', at: { offset: 1, bias: 'left' }, order: 0, author: { name: '甲' }, fragment: { dataStream: '三十天', textRuns: [{ st: 0, ed: 3, ts: { bl: 1 } }] }, sourceSpans: [{ revisionId: 'nested', start: 1, end: 2 }] },
            nested: { kind: 'insert', author: { name: '乙' }, spans: [] },
        },
    };
    const bed = createTestBed(createDocumentData('fragment', body));
    try {
        const target = { revisionId: 'old', start: 1, end: 2 };
        const date = '2026-01-01';
        const revisionIds = ['middle', 'right'];
        let index = 0;
        const edit = buildFragmentDeleteEdit(bed.doc, '', target, writer, date, () => revisionIds[index++])!;
        const wire = JSON.parse(JSON.stringify(edit.actions));
        const submission = { kind: 'suggest' as const, fragmentDelete: target, revisionIds, date, author: writer };
        validateDocumentReviewSubmission(bed.doc, '', wire, submission, writer.id);
        expect(() => validateDocumentReviewSubmission(bed.doc, '', wire, { ...submission, fragmentDelete: { ...target, start: 0 } }, writer.id)).toThrow();
        const hasOwn = vi.spyOn(Object, 'hasOwn').mockImplementation(() => {
            throw new Error('Object.hasOwn unavailable');
        });
        try {
            const overlap = buildFragmentDeleteEdit(bed.doc, '', { ...target, start: 0, end: 1 }, writer, date, () => 'other')!;
            expect(() => JSONX.transform(edit.actions, overlap.actions, 'left')).toThrow(/concurrently/);
        } finally {
            hasOwn.mockRestore();
        }
        const inverse = JSONX.invertWithDoc(edit.actions, bed.doc.getSnapshot());
        bed.doc.apply(edit.actions);
        expect(bed.doc.getBody()?.revisions).toMatchObject({
            old: { author: { name: '甲' }, fragment: { dataStream: '三' } },
            middle: { author: writer, fragment: { dataStream: '十', textRuns: [{ st: 0, ed: 1, ts: { bl: 1 } }] }, sourceSpans: [{ revisionId: 'nested', start: 0, end: 1 }] },
            right: { author: { name: '甲' }, fragment: { dataStream: '天' } },
        });
        bed.doc.apply(inverse);
        expect(bed.doc.getBody()?.revisions).toEqual(body.revisions);
    } finally {
        bed.univer.dispose();
    }
});

describe('core editing commands', () => {
    let testBed: ReturnType<typeof createTestBed>;
    let commandService: ICommandService;

    beforeEach(() => {
        testBed = createTestBed();
        commandService = testBed.get(ICommandService);
    });

    afterEach(() => {
        testBed.univer.dispose();
    });

    it.each([{}, { lang: 'ja-JP', altLang: 'zh-CN' }, { eastAsiaFontFamily: 'Meiryo' }, { kerning: 0 }, { kerning: 12.5 }, { caps: false }, { caps: true }, { smallCaps: false }, { smallCaps: true }])('preserves text styles through text replacement, undo, redo and save (%j)', (style) => {
        testBed.univer.dispose();
        const ts = { fs: 14, ...style };
        testBed = createTestBed({
            id: 'test',
            body: {
                dataStream: 'Av\r\n',
                paragraphs: [{ startIndex: 2, paragraphId: 'kerning-paragraph' }],
                textRuns: [{ st: 0, ed: 2, ts }],
            },
            documentStyle: { textStyle: { kerning: 10, caps: true } },
        });
        commandService = testBed.get(ICommandService);
        testBed.get(IUndoRedoService);
        const document = testBed.univerAPI.getActiveDocument()!;
        const before = document.save();

        expect(commandService.syncExecuteCommand(InsertTextCommand.id, {
            unitId: 'test',
            body: { dataStream: 'To', textRuns: [{ st: 0, ed: 2, ts }] },
            range: { startOffset: 0, endOffset: 2, collapsed: false },
            debounce: false,
        })).toBe(true);
        const edited = document.save();
        expect(edited.body?.dataStream).toBe('To\r\n');
        expect(edited.body?.textRuns).toEqual([{ st: 0, ed: 2, ts }]);
        expect(edited.documentStyle.textStyle?.kerning).toBe(10);
        expect(edited.documentStyle.textStyle?.caps).toBe(true);
        expect(document.undo()).toBe(true);
        expect(document.save().body).toMatchObject(before.body!);
        expect(document.redo()).toBe(true);
        expect(document.save().body).toEqual(edited.body);
    });

    it('deletes text to the left of the collapsed range in the active document', () => {
        const result = commandService.syncExecuteCommand(DeleteTextCommand.id, {
            unitId: 'test',
            range: {
                startOffset: 6,
                endOffset: 6,
                collapsed: true,
            },
            direction: DeleteDirection.LEFT,
        });

        expect(result).toBe(true);
        expect(testBed.univerAPI.getActiveDocument()?.save().body?.dataStream).toBe('Hello\r\n');
    });

    it('deletes a drawing with backspace and restores its references through history', () => {
        testBed.univer.dispose();
        testBed = createTestBed({
            id: 'test',
            body: {
                dataStream: '\b\r\n',
                paragraphs: [{ startIndex: 1, paragraphId: 'paragraph-drawing' }],
                customBlocks: [{ blockId: 'drawing-1', blockType: BlockType.DRAWING, startIndex: 0 }],
            },
            drawings: {
                'drawing-1': {
                    drawingId: 'drawing-1',
                    drawingType: DrawingTypeEnum.DRAWING_SHAPE,
                    docTransform: {
                        angle: 0,
                        positionH: { posOffset: 0, relativeFrom: 0 },
                        positionV: { posOffset: 0, relativeFrom: 0 },
                        size: { height: 40, width: 80 },
                    },
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    subUnitId: 'test',
                    unitId: 'test',
                },
            },
            drawingsOrder: ['drawing-1'],
            documentStyle: {},
        });
        commandService = testBed.get(ICommandService);
        testBed.get(IUndoRedoService);

        expect(commandService.syncExecuteCommand(DeleteTextCommand.id, {
            unitId: 'test',
            range: { startOffset: 1, endOffset: 1, collapsed: true },
            direction: DeleteDirection.LEFT,
        })).toBe(true);
        expect(testBed.doc.getSnapshot()).toMatchObject({
            body: { customBlocks: [] },
            drawings: {},
            drawingsOrder: [],
        });

        expect(testBed.univerAPI.getActiveDocument()?.undo()).toBe(true);
        expect(testBed.doc.getSnapshot()).toMatchObject({
            body: { customBlocks: [{ blockId: 'drawing-1', startIndex: 0 }] },
            drawings: { 'drawing-1': { drawingId: 'drawing-1' } },
            drawingsOrder: ['drawing-1'],
        });

        expect(testBed.univerAPI.getActiveDocument()?.redo()).toBe(true);
        expect(testBed.doc.getSnapshot()).toMatchObject({
            body: { customBlocks: [] },
            drawings: {},
            drawingsOrder: [],
        });
    });

    it('does not delete the document minimum paragraph sentinel', () => {
        const result = commandService.syncExecuteCommand(DeleteTextCommand.id, {
            unitId: 'test',
            range: {
                startOffset: 6,
                endOffset: 6,
                collapsed: true,
            },
            direction: DeleteDirection.RIGHT,
        });

        expect(result).toBe(true);
        expect(testBed.univerAPI.getActiveDocument()?.save().body?.dataStream).toBe('Hello,\r\n');
    });

    it('does not delete the minimum paragraph sentinel in a header segment', () => {
        testBed.univer.dispose();
        testBed = createTestBed({
            id: 'test',
            body: {
                dataStream: 'Body\r\n',
                paragraphs: [{ startIndex: 4, paragraphId: 'body' }],
                sectionBreaks: [{ sectionId: 'section_fixture_101', startIndex: 5 }],
            },
            headers: {
                'header-1': {
                    headerId: 'header-1',
                    body: {
                        dataStream: 'Head\r\n',
                        paragraphs: [{ startIndex: 4, paragraphId: 'header' }],
                        sectionBreaks: [{ sectionId: 'section_fixture_102', startIndex: 5 }],
                    },
                },
            },
            documentStyle: {},
        });
        commandService = testBed.get(ICommandService);

        const result = commandService.syncExecuteCommand(DeleteTextCommand.id, {
            unitId: 'test',
            segmentId: 'header-1',
            range: {
                startOffset: 4,
                endOffset: 4,
                collapsed: true,
            },
            direction: DeleteDirection.RIGHT,
        });

        expect(result).toBe(true);
        expect(testBed.doc.getSnapshot().headers?.['header-1'].body.dataStream).toBe('Head\r\n');
    });

    it('keeps a header segment structurally valid when replacing all text', () => {
        testBed.univer.dispose();
        testBed = createTestBed({
            id: 'test',
            body: {
                dataStream: 'B\r\n',
                paragraphs: [{ startIndex: 1, paragraphId: 'body' }],
                sectionBreaks: [{ sectionId: 'section_fixture_103', startIndex: 2 }],
            },
            headers: {
                'header-1': {
                    headerId: 'header-1',
                    body: {
                        dataStream: 'LongHead\r\n',
                        paragraphs: [{ startIndex: 8, paragraphId: 'header' }],
                        sectionBreaks: [{ sectionId: 'section_fixture_104', startIndex: 9 }],
                    },
                },
            },
            documentStyle: {},
        });
        commandService = testBed.get(ICommandService);

        const result = commandService.syncExecuteCommand(InsertTextCommand.id, {
            unitId: 'test',
            segmentId: 'header-1',
            body: { dataStream: 'X' },
            range: {
                startOffset: 0,
                endOffset: 10,
                collapsed: false,
                segmentId: 'header-1',
            },
        });

        expect(result).toBe(true);
        expect(testBed.doc.getSnapshot().headers?.['header-1'].body.dataStream).toBe('X\r\n');
    });

    it('keeps a footer segment structurally valid when replacing all text', () => {
        testBed.univer.dispose();
        testBed = createTestBed({
            id: 'test',
            body: {
                dataStream: 'B\r\n',
                paragraphs: [{ startIndex: 1, paragraphId: 'body' }],
                sectionBreaks: [{ sectionId: 'section_fixture_105', startIndex: 2 }],
            },
            footers: {
                'footer-1': {
                    footerId: 'footer-1',
                    body: {
                        dataStream: 'LongFooter\r\n',
                        paragraphs: [{ startIndex: 10, paragraphId: 'footer' }],
                        sectionBreaks: [{ sectionId: 'section_fixture_106', startIndex: 11 }],
                    },
                },
            },
            documentStyle: {},
        });
        commandService = testBed.get(ICommandService);

        const result = commandService.syncExecuteCommand(InsertTextCommand.id, {
            unitId: 'test',
            segmentId: 'footer-1',
            body: { dataStream: 'Y' },
            range: {
                startOffset: 0,
                endOffset: 12,
                collapsed: false,
                segmentId: 'footer-1',
            },
        });

        expect(result).toBe(true);
        expect(testBed.doc.getSnapshot().footers?.['footer-1'].body.dataStream).toBe('Y\r\n');
    });

    it('rejects invalid rich text mutations after validating a structure-preserving header edit', () => {
        testBed.univer.dispose();
        testBed = createTestBed({
            id: 'test',
            body: {
                dataStream: 'Body\r\n',
                paragraphs: [{ startIndex: 4, paragraphId: 'body' }],
                sectionBreaks: [{ sectionId: 'section_fixture_107', startIndex: 5 }],
            },
            headers: {
                'header-1': {
                    headerId: 'header-1',
                    body: {
                        dataStream: 'Head\r\n',
                        paragraphs: [{ startIndex: 4, paragraphId: 'header' }],
                        sectionBreaks: [{ sectionId: 'section_fixture_108', startIndex: 5 }],
                    },
                },
            },
            documentStyle: {},
        });
        commandService = testBed.get(ICommandService);

        expect(commandService.syncExecuteCommand(InsertTextCommand.id, {
            unitId: 'test',
            segmentId: 'header-1',
            body: { dataStream: 'X' },
            range: {
                startOffset: 0,
                endOffset: 0,
                collapsed: true,
                segmentId: 'header-1',
            },
        })).toBe(true);

        const actions = JSONX.getInstance().editOp([
            { t: TextXActionType.RETAIN, len: 5 },
            { t: TextXActionType.DELETE, len: 2 },
        ], getRichTextEditPath(testBed.doc, 'header-1'));

        expect(() => commandService.syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: 'test',
            segmentId: 'header-1',
            actions,
            textRanges: null,
        })).toThrow('[DocStructure] header header-1');
        expect(testBed.doc.getSnapshot().headers?.['header-1'].body.dataStream).toBe('XHead\r\n');
    });

    it('allows structure-preserving text edits in documents with legacy orphan custom-block tokens', () => {
        testBed.univer.dispose();
        testBed = createTestBed({
            id: 'test',
            body: {
                dataStream: 'A\b\r\n',
                paragraphs: [{ startIndex: 2, paragraphId: 'body' }],
                sectionBreaks: [{ sectionId: 'section_fixture_109', startIndex: 3 }],
            },
            documentStyle: {},
        });
        commandService = testBed.get(ICommandService);

        expect(commandService.syncExecuteCommand(InsertTextCommand.id, {
            unitId: 'test',
            body: { dataStream: 'X' },
            range: {
                startOffset: 1,
                endOffset: 1,
                collapsed: true,
            },
        })).toBe(true);
        expect(testBed.doc.getBody()?.dataStream).toBe('AX\b\r\n');
    });

    it('allows a valid paragraph replacement that does not add to legacy structure defects', () => {
        testBed.univer.dispose();
        testBed = createTestBed({
            id: 'test',
            body: {
                dataStream: 'A\b\r\n',
                paragraphs: [{ startIndex: 2, paragraphId: 'body' }],
                sectionBreaks: [{ sectionId: 'section_fixture_legacy', startIndex: 3 }],
            },
            documentStyle: {},
        });
        commandService = testBed.get(ICommandService);

        expect(commandService.syncExecuteCommand(InsertTextCommand.id, {
            unitId: 'test',
            body: {
                dataStream: '\r',
                paragraphs: [{ startIndex: 0, paragraphId: 'inserted' }],
            },
            range: {
                startOffset: 1,
                endOffset: 1,
                collapsed: true,
            },
        })).toBe(true);
        expect(testBed.doc.getBody()?.dataStream).toBe('A\r\b\r\n');
    });

    it('inserts a paragraph around imported DOCX raw custom blocks without rolling back Enter', () => {
        testBed.univer.dispose();
        testBed = createTestBed({
            id: 'test',
            body: {
                dataStream: `A${DataStreamTreeTokenType.CUSTOM_BLOCK}B${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`,
                paragraphs: [{ startIndex: 3, paragraphId: 'body' }],
                sectionBreaks: [{ sectionId: 'section_fixture_110', startIndex: 4 }],
                docxRawCustomBlocks: [{
                    startIndex: 1,
                    blockId: 'raw-footnote-1',
                    blockType: 1,
                    docxRawXml: '<w:footnoteReference w:id="1"/>',
                }],
            },
            documentStyle: {},
        });
        commandService = testBed.get(ICommandService);

        expect(commandService.syncExecuteCommand(InsertTextCommand.id, {
            unitId: 'test',
            body: {
                dataStream: DataStreamTreeTokenType.PARAGRAPH,
                paragraphs: [{ startIndex: 0, paragraphId: 'inserted' }],
            },
            range: {
                startOffset: 2,
                endOffset: 2,
                collapsed: true,
            },
        })).toBe(true);
        expect(testBed.doc.getBody()).toMatchObject({
            dataStream: `A${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.PARAGRAPH}B${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`,
            paragraphs: [
                { startIndex: 2 },
                { startIndex: 4 },
            ],
            sectionBreaks: [{ sectionId: 'section_fixture_110', startIndex: 5 }],
            docxRawCustomBlocks: [{
                startIndex: 1,
                blockId: 'raw-footnote-1',
            }],
        });
    });

    it('expands deletion to whole custom entities', () => {
        testBed.univer.dispose();
        testBed = createTestBed({
            id: 'test',
            body: {
                dataStream: 'A@B\r\n',
                paragraphs: [{ startIndex: 3, paragraphId: 'para_entity' }],
                customRanges: [{
                    startIndex: 1,
                    endIndex: 2,
                    rangeId: 'mention-1',
                    rangeType: 0,
                    wholeEntity: true,
                }],
            },
            documentStyle: {},
        });
        commandService = testBed.get(ICommandService);

        const result = commandService.syncExecuteCommand(DeleteTextCommand.id, {
            unitId: 'test',
            range: {
                startOffset: 2,
                endOffset: 2,
                collapsed: true,
            },
            direction: DeleteDirection.RIGHT,
            len: 1,
        });

        expect(result).toBe(true);
        expect(testBed.univerAPI.getActiveDocument()?.save().body?.dataStream).toBe('A\r\n');
    });

    it('updates text style over a range without changing the document text', () => {
        const result = commandService.syncExecuteCommand(UpdateTextCommand.id, {
            unitId: 'test',
            range: {
                startOffset: 0,
                endOffset: 5,
                collapsed: false,
            },
            updateBody: {
                textRuns: [{
                    st: 0,
                    ed: 5,
                    ts: { bl: 1 },
                }],
            },
            coverType: 0,
            textRanges: [{
                startOffset: 5,
                endOffset: 5,
                collapsed: true,
            }],
        });

        const body = testBed.univerAPI.getActiveDocument()?.save().body;
        expect(result).toBe(true);
        expect(body?.dataStream).toBe('Hello,\r\n');
    });

    it('returns false when the target document or body cannot be resolved', () => {
        expect(commandService.syncExecuteCommand(DeleteTextCommand.id, {
            unitId: 'missing-doc',
            range: {
                startOffset: 1,
                endOffset: 1,
                collapsed: true,
            },
            direction: DeleteDirection.LEFT,
        })).toBe(false);

        expect(commandService.syncExecuteCommand(InsertTextCommand.id, {
            unitId: 'missing-doc',
            body: { dataStream: 'X' },
            range: {
                startOffset: 0,
                endOffset: 0,
                collapsed: true,
            },
        })).toBe(false);
    });
});

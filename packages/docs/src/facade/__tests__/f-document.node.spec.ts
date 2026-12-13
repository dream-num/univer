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

// @vitest-environment node

import type { IDocumentBody, IDocumentInsertRevision, Univer } from '@univerjs/core';
import {
    BlockType,
    ColumnSeparatorType,
    CustomRangeType,
    DataStreamTreeTokenType,
    DocumentFlavor,
    DrawingTypeEnum,
    IResourceManagerService,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PageOrientType,
    PositionedObjectLayoutType,
    SectionType,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { UnitAction } from '@univerjs/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { DocReviewService, getDocumentRevisionContent } from '../../services/doc-review.service';
import { createDocumentData, createTestBed } from './create-test-bed';

describe('FDocument in Node', () => {
    let univer: Univer | undefined;

    afterEach(() => {
        univer?.dispose();
    });

    it('keeps unhandled document resources intact while installed plugins own their serialized values', () => {
        const data = createDocumentData('partial-resource-host', { dataStream: 'Test\r\n' });
        const thread = { id: 'source-id', name: 'DOC_UNIVER_THREAD_COMMENT_PLUGIN', data: '{"root":"existing"}' };
        const drawing = { name: 'DOC_DRAWING_PLUGIN', data: '{"drawing":1}' };
        const customXml = { name: 'DOC_SDT_CUSTOM_XML_PLUGIN', data: '<xml/>' };
        data.resources = [thread, drawing, customXml];
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        const untouched = doc.save();
        expect(untouched.resources).toEqual(expect.arrayContaining([thread, drawing, customXml]));
        untouched.resources!.find((resource) => resource.name === thread.name)!.data = 'modified after saving';
        expect(doc.save().resources).toContainEqual(thread);

        const manager = bed.get(IResourceManagerService);
        let value = '';
        manager.registerPluginResource({
            pluginName: 'DOC_UNIVER_THREAD_COMMENT_PLUGIN',
            businesses: [UniverInstanceType.UNIVER_DOC],
            parseJson: (raw) => raw,
            onLoad: (_id, loaded) => { value = loaded; },
            onUnLoad: () => {},
            toJson: () => value,
        });
        value = '{"root":"edited"}';
        expect(doc.save().resources?.filter((r) => r.name === thread.name)).toEqual([{ name: thread.name, data: value }]);
        value = '';
        const saved = doc.save();
        expect(saved.resources?.filter((r) => r.name === thread.name)).toEqual([{ name: thread.name, data: '' }]);
        expect(saved.resources).toEqual(expect.arrayContaining([drawing, customXml]));
        const reopened = createTestBed(saved);
        try {
            expect(reopened.univerAPI.getActiveDocument()!.save().resources).toEqual(expect.arrayContaining([
                { name: thread.name, data: '' },
                drawing,
                customXml,
            ]));
        } finally {
            reopened.univer.dispose();
        }
    });

    it('persists independent script formatting, highlight and shading via the public range', () => {
        const bed = createTestBed(createDocumentData('script-formatting', { dataStream: 'Aאع\r\n' }));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        const range = doc.getTextRange(0, 3);
        const style = { complexScriptBold: false, complexScriptItalic: true, complexScript: false, bg: { rgb: '#FFFF00' }, highlightColor: 'yellow', shadingFill: '#00FF00' };
        expect(range.setTextStyle(style)).toBe(true);
        expect(range.getCommonExplicitTextStyle()).toMatchObject(style);
        expect(doc.save().body?.textRuns?.[0].ts).toMatchObject(style);
    });

    it('reads the original and current text of an independently authored replacement', () => {
        const data = createDocumentData('node-reviewed-text', {
            dataStream: '交付期为七天。\r\n',
            revisions: {
                d1: { kind: 'delete', author: { name: '甲' }, at: { offset: 4, bias: 'left' }, fragment: { dataStream: '三十天' } },
                i1: { kind: 'insert', author: { name: '乙' }, spans: [{ start: 4, end: 6 }] },
            },
        });
        const testBed = createTestBed(data);
        univer = testBed.univer;
        const doc = testBed.univerAPI.getActiveDocument()!;
        expect(doc.getReviewedText('original')).toBe('交付期为三十天。\r\n');
        expect(doc.getReviewCompatibilityReport()).toEqual([]);
        expect(doc.getReviewedText('current')).toBe('交付期为七天。\r\n');
        const replacement = doc.getTextRange(4, 6);
        expect(replacement.getReviewedText('original')).toBe('三十天');
        expect(doc.getTextRange(0, 4).getTrackedChanges()).toEqual([]);
        expect(replacement.getTrackedChanges().map(({ revisionId, author }) => [revisionId, author.name]))
            .toEqual([['d1', '甲'], ['i1', '乙']]);
    });

    it('returns the whole Word insertion when a range selects its text and keeps exact source handles independent', async () => {
        const author = { name: 'Reviewer' };
        const data = createDocumentData('annotation-review-cards', {
            dataStream: 'a\bXY z\b\r\n',
            customBlocks: [
                { blockId: 'annotation-1', blockType: BlockType.ANNOTATION_REFERENCE, startIndex: 1 },
                { blockId: 'annotation-2', blockType: BlockType.ANNOTATION_REFERENCE, startIndex: 6 },
            ],
            revisions: {
                marker: { kind: 'insert', author, spans: [{ start: 1, end: 2 }] },
                text: { kind: 'insert', author, spans: [{ start: 2, end: 4 }] },
                isolated: { kind: 'insert', author, spans: [{ start: 6, end: 7 }] },
            },
        });
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(doc.getTrackedChanges().map((card) => card.revisionId)).toEqual(['marker']);
        const [card] = doc.getTextRange(2, 4).getTrackedChanges();
        expect(card).toMatchObject({ revisionId: 'marker', groupRevisionIds: ['marker', 'text'], spans: [{ start: 1, end: 2 }, { start: 2, end: 4 }] });
        expect(doc.getTrackedChangeById('missing')).toBeUndefined();
        expect(doc.getTrackedChangeById('isolated')?.revisionId).toBe('isolated');
        expect(doc.getTrackedChangeById('text')?.groupRevisionIds).toBeUndefined();
        expect(doc.getTrackedChangeById('text')?.accept()).toBe(true);
        expect(doc.getTrackedChangeById('marker')?.revisionId).toBe('marker');
        expect(() => card.reject()).toThrow('Refresh');
    });

    it.each(['accept', 'reject'] as const)('can %s an imported insertion spanning a paragraph break through a partial range', async (action) => {
        const author = { name: 'Reviewer' };
        const word = (id: string, order: number) => ({ part: 'word/document.xml', id, order });
        const data = createDocumentData('word-paragraph-card', {
            dataStream: 'AB\rCD\r\n',
            paragraphs: [{ startIndex: 2, paragraphId: 'p1' }, { startIndex: 5, paragraphId: 'p2' }],
            revisions: {
                left: { kind: 'insert', author, date: '2015-06-25T00:21:00Z', source: word('5', 0), spans: [{ start: 1, end: 2 }] },
                mark: { kind: 'insertParagraphMark', author, date: '2015-06-25T00:21:00Z', source: word('4', 1), spans: [{ start: 2, end: 3 }] },
                right: { kind: 'insert', author, date: '2015-06-25T00:20:00Z', source: word('6', 2), spans: [{ start: 3, end: 4 }] },
                local: { kind: 'insert', author, spans: [{ start: 4, end: 5 }] },
            },
        });
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(doc.getTrackedChanges().map((change) => change.revisionId)).toEqual(['left', 'local']);
        const [selected] = doc.getTextRange(3, 4).getTrackedChanges();
        expect(selected.groupRevisionIds).toEqual(['left', 'mark', 'right']);
        expect(doc.getTrackedChangeById('mark')?.kind).toBe('insertParagraphMark');
        expect(selected[action]()).toBe(true);
        expect(doc.getBody().dataStream).toBe(action === 'accept' ? 'AB\rCD\r\n' : 'AD\r\n');
        expect(doc.getBody().paragraphs).toHaveLength(action === 'accept' ? 2 : 1);
        expect(doc.getTrackedChanges().map((change) => change.revisionId)).toEqual(['local']);
        expect(doc.undo()).toBe(true);
        expect(doc.getBody().dataStream).toBe('AB\rCD\r\n');
        expect(doc.getTrackedChanges()[0].groupRevisionIds).toEqual(['left', 'mark', 'right']);
    });

    it('keeps source XML locations independent of supported changes and edits to the returned report', () => {
        const data = createDocumentData('import-report', {
            dataStream: 'A\r\n',
            revisions: { added: { kind: 'insert', author: { name: 'Alice' }, spans: [{ start: 0, end: 1 }] } },
        });
        const source = { kind: 'moveFrom', part: 'word/document.xml', id: '158', offset: 62475 };
        data.review = { compatibility: [source] };
        const testBed = createTestBed(data);
        univer = testBed.univer;
        const doc = testBed.univerAPI.getActiveDocument()!;
        const report = doc.getReviewCompatibilityReport();
        expect(report).toEqual([source]);
        expect(doc.getTrackedChanges().map((change) => change.revisionId)).toEqual(['added']);
        report[0].offset = 1;
        expect(doc.getReviewCompatibilityReport()[0].offset).toBe(62475);
    });

    it.each([false, true])('retains a note referenced by a custom block, including inside a pending deletion (%s)', async (pending) => {
        const block = { startIndex: 0, blockId: 'marker', noteType: 'footnote' as const, noteId: '1' };
        const author = { name: 'A' };
        const data = createDocumentData('note-references', {
            dataStream: pending ? 'X\r\n' : '\bX\r\n',
            ...(pending ? {} : { customBlocks: [block] }),
            revisions: {
                removedRange: { kind: 'delete', author, at: { offset: 0, bias: 'left' }, fragment: {
                    dataStream: 'N',
                    customRanges: [{ rangeId: 'ref', startIndex: 0, endIndex: 0, rangeType: CustomRangeType.FOOTNOTE, properties: { noteId: 'footnote-1' } }],
                } },
                ...(pending && { removedBlock: { kind: 'delete', author, at: { offset: 0, bias: 'left' }, fragment: { dataStream: '\b', customBlocks: [block] } } }),
            },
        });
        data.notes = { 'footnote-1': { type: 'footnote', noteId: 'footnote-1', body: { dataStream: 'Still here\r\n' } } };
        const bed = createTestBed(data);
        univer = bed.univer;
        const document = bed.univerAPI.getActiveDocument()!;
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(document.getTrackedChangeById('removedRange')!.accept()).toBe(true);
        expect(document.save().notes?.['footnote-1'].body.dataStream).toBe('Still here\r\n');
    });

    it.each([
        ['footnote', 'live'],
        ['footnote', 'pending'],
        ['footnote', 'removed'],
        ['endnote', 'live'],
        ['endnote', 'pending'],
        ['endnote', 'removed'],
    ] as const)('protects edited %s content with a %s reference', async (type, mode) => {
        const noteId = `${type}-1`;
        const data = createDocumentData('shared-note', {
            dataStream: '\uFFFC\b\r\n',
            paragraphs: [{ startIndex: 2, paragraphId: 'body' }],
            customBlocks: [{ startIndex: 1, blockId: 'marker', noteType: type, noteId: '1' }],
            customRanges: [{
                rangeId: 'ref',
                startIndex: 0,
                endIndex: 0,
                wholeEntity: true,
                rangeType: type === 'footnote' ? CustomRangeType.FOOTNOTE : CustomRangeType.ENDNOTE,
                properties: { noteId },
            }],
            revisions: { ref: { kind: 'insert', author: { name: 'Alice' }, spans: [{ start: 0, end: 1 }] } },
        });
        if (mode === 'pending') {
            const body = data.body!;
            const block = body.customBlocks!.pop()!;
            body.dataStream = '\uFFFCA\r\n';
            body.revisions!.pending = {
                kind: 'delete',
                author: { name: 'Bob' },
                at: { offset: 2, bias: 'left' },
                fragment: { dataStream: '\b', customBlocks: [{ ...block, startIndex: 0 }] },
            };
        } else if (mode === 'removed') {
            data.body = {
                dataStream: 'A\r\n',
                paragraphs: [{ startIndex: 1, paragraphId: 'body' }],
                revisions: { ref: {
                    kind: 'delete',
                    author: { name: 'Alice' },
                    at: { offset: 0, bias: 'left' },
                    fragment: { dataStream: '\uFFFC', customRanges: data.body!.customRanges },
                } },
            };
        }
        data.notes = { [noteId]: { type, noteId, body: { dataStream: 'X\r\n', paragraphs: [{ startIndex: 1, paragraphId: 'note' }] } } };
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const [old] = doc.getAllTrackedChanges();
        expect(doc.insertText(1, 'NEW', noteId, 'direct')).toBe(true);
        if (mode === 'removed') {
            expect(() => old.accept()).toThrow('Refresh');
        } else {
            expect(() => old.reject()).toThrow('Refresh');
            expect(doc.getTrackedChangeById('ref')!.reject()).toBe(true);
        }
        expect(doc.save().notes?.[noteId].body.dataStream).toBe('XNEW\r\n');
    });

    it.each(['reject', 'withdraw'])('archives the released text box discussion on %s', async (action) => {
        const author = { id: 'alice', name: 'A' };
        const data = createDocumentData('reviewed-shape', {
            dataStream: '\b\r\n',
            customBlocks: [{ startIndex: 0, blockId: 'box' }],
            revisions: { picture: { kind: 'insert', author, spans: [{ start: 0, end: 1 }] } },
        });
        const drawing: NonNullable<typeof data.drawings>[string] = {
            drawingId: 'box',
            unitId: data.id,
            subUnitId: data.id,
            drawingType: DrawingTypeEnum.DRAWING_SHAPE,
            layoutType: PositionedObjectLayoutType.INLINE,
            docTransform: { size: { width: 20, height: 10 }, angle: 0, positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 } },
            textBox: { body: { dataStream: 'X\r\n', revisions: { child: { kind: 'insert', author, spans: [{ start: 0, end: 1 }] } } } },
        };
        data.drawings = { box: drawing };
        data.drawingsOrder = ['box'];
        data.resources = [{ name: 'DOC_DRAWING_PLUGIN', data: JSON.stringify({ data: { box: drawing }, order: ['box'] }) }];
        const bed = createTestBed(data);
        univer = bed.univer;
        const document = bed.univerAPI.getActiveDocument()!;
        const cards = document.getAllTrackedChanges();
        expect(cards.map(({ revisionId }) => revisionId)).toEqual(['picture', 'child']);
        expect(document.getBody(cards[1].segmentId).dataStream).toBe('X\r\n');
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const message = document.replyToRevision('child', 'Question', { segmentId: 'textBox/box' });
        if (action === 'withdraw') {
            const users = bed.get(UserManagerService);
            users.setCurrentUser({ ...users.getCurrentUser(), userID: author.id, name: author.name });
            await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
            document.setWriteMode(bed.univerAPI.Enum.DocumentWriteMode.SUGGEST);
            expect(document.deleteRange({ startOffset: 0, endOffset: 1 })).toBe(true);
        } else {
            expect(document.getTrackedChangeById('picture')!.reject()).toBe(true);
        }
        const saved = document.save();
        expect(saved.drawings?.box).toBeUndefined();
        expect(JSON.parse(saved.resources!.find((entry) => entry.name === 'DOC_DRAWING_PLUGIN')!.data)).toEqual({ data: {}, order: [] });
        expect(saved.review?.decisions?.child).toMatchObject({ segmentId: 'textBox/box', result: 'invalidated' });
        const reopened = createTestBed(saved);
        try {
            const next = reopened.univerAPI.getActiveDocument()!;
            expect(next.replyToRevision('child', 'Resolved', { parentId: message })).toBeTruthy();
            expect(next.save().drawingsOrder).toEqual([]);
        } finally {
            reopened.univer.dispose();
        }
    });

    it('keeps an explicit Current view after the first suggestion', async () => {
        const bed = createTestBed(createDocumentData('explicit-view', { dataStream: 'A\r\n' }));
        univer = bed.univer;
        const document = bed.univerAPI.getActiveDocument()!;
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        document.setReviewView(bed.univerAPI.Enum.DocumentReviewView.CURRENT);
        document.setWriteMode(bed.univerAPI.Enum.DocumentWriteMode.SUGGEST);
        expect(document.insertText(0, 'X')).toBe(true);
        expect(document.getTrackedChanges()).toHaveLength(1);
        expect(document.getReviewView()).toBe('current');
    });

    it('replays a footnote decision after its last reference is removed', async () => {
        const author = { name: 'Reviewer' };
        const data = createDocumentData('archived-note', {
            dataStream: 'A\r\n',
            revisions: { reference: { kind: 'delete', author, at: { offset: 0, bias: 'left' }, fragment: {
                dataStream: '\b',
                customBlocks: [{ startIndex: 0, blockId: 'marker', noteType: 'footnote', noteId: '1' }],
            } } },
        });
        data.notes = { 'footnote-1': { type: 'footnote', noteId: 'footnote-1', body: {
            dataStream: 'N\r\n',
            revisions: { child: { kind: 'insert', author, spans: [{ start: 0, end: 1 }] } },
        } } };
        const bed = createTestBed(data);
        univer = bed.univer;
        const document = bed.univerAPI.getActiveDocument()!;
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const child = document.getTrackedChangeById('child')!;
        expect(child.accept()).toBe(true);
        expect(document.getTrackedChangeById('reference')!.accept()).toBe(true);
        const saved = document.save();
        expect(saved.notes?.['footnote-1']).toBeUndefined();
        expect(child.accept()).toBe(true);
        expect(() => child.reject()).toThrow('Conflicting revision decision');
        expect(document.save()).toEqual(saved);
    });

    it('replies to an archived decision after its note story has been removed', () => {
        const data = createDocumentData('removed-note', { dataStream: 'A\r\n' });
        data.review = { decisions: { r: { segmentId: 'gone', result: 'accepted', date: '2026-01-01', author: { name: 'A' } } } };
        const bed = createTestBed(data);
        univer = bed.univer;
        const document = bed.univerAPI.getActiveDocument()!;
        const id = document.replyToRevision('r', 'Follow-up');
        expect(document.save().review?.replies?.[id]).toMatchObject({ revisionId: 'r' });
    });

    it('reviews header changes in their own story and keeps replies attached to the archived decision', async () => {
        const data = createDocumentData('review-header', { dataStream: 'Body\r\n' });
        data.headers = {
            h: { headerId: 'h', body: {
                dataStream: 'HEAD\r\n',
                revisions: { inHeader: { kind: 'insert', author: { name: 'Alice' }, spans: [{ start: 1, end: 3 }] } },
            } },
        };
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const [headerChange] = doc.getTrackedChanges('h');
        expect(doc.getTrackedChangeById('inHeader')?.revisionId).toBe('inHeader');
        const first = doc.replyToRevision('inHeader', 'Check this header');
        expect(headerChange.reject()).toBe(true);
        expect(doc.getReviewedText('current', 'h')).toBe('HD\r\n');
        expect(doc.getReviewedText('current')).toBe('Body\r\n');
        expect(doc.save().review?.decisions?.inHeader.segmentId).toBe('h');
        doc.replyToRevision('inHeader', 'Reviewed', { parentId: first, messageId: 'second' });
        expect(doc.save().review?.replies?.second.parentId).toBe(first);
        expect(() => doc.replyToRevision('inHeader', 'Wrong story', { segmentId: '' })).toThrow('Unknown document revision');
    });

    it('persists independent review decisions and replies through the headless editing commands', async () => {
        const data = createDocumentData('node-review-decisions', {
            dataStream: '交付期为七天。\r\n',
            paragraphs: [{ startIndex: 7, paragraphId: 'p1' }],
            sectionBreaks: [{ startIndex: 8, sectionId: 's1' }],
            revisions: {
                d1: { kind: 'delete', author: { name: '甲' }, at: { offset: 4, bias: 'left' }, fragment: { dataStream: '三十天' } },
                i1: { kind: 'insert', author: { name: '乙' }, spans: [{ start: 4, end: 6 }] },
            },
        });
        const testBed = createTestBed(data);
        univer = testBed.univer;
        const doc = testBed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const [deletion] = doc.getTrackedChanges();
        const first = doc.replyToRevision('d1', '原期限已确认吗？');
        expect(deletion.accept()).toBe(true);
        doc.replyToRevision('d1', '已确认', { parentId: first, messageId: 'response' });
        expect(doc.save().review?.replies?.response.parentId).toBe(first);
        expect(doc.save().review?.decisions?.d1.result).toBe('accepted');
        expect(doc.getTrackedChanges().map(({ revisionId }) => revisionId)).toEqual(['i1']);
        expect(doc.getReviewedText('original')).toBe('交付期为。\r\n');
    });

    it('archives the discussion when rejecting an insertion invalidates a dependent deletion', async () => {
        const bed = createTestBed(createDocumentData('dependent-review', {
            dataStream: 'A\r\n',
            paragraphs: [{ startIndex: 1, paragraphId: 'p' }],
            sectionBreaks: [{ startIndex: 2, sectionId: 's' }],
            revisions: {
                i: { kind: 'insert', author: { name: '甲' }, spans: [] },
                d: { kind: 'delete', author: { name: '乙' }, at: { offset: 1, bias: 'left' }, fragment: { dataStream: 'B' }, sourceSpans: [{ revisionId: 'i', start: 0, end: 1 }] },
            },
        }));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const parentId = doc.replyToRevision('d', 'Keep this discussion');
        expect(doc.getTrackedChanges().find((change) => change.revisionId === 'i')!.reject()).toBe(true);
        expect(doc.getTrackedChanges()).toHaveLength(0);
        expect(doc.save().review?.decisions).toMatchObject({ i: { result: 'rejected' }, d: { result: 'invalidated' } });
        doc.replyToRevision('d', 'The source insertion was rejected', { parentId, messageId: 'child' });
        expect(doc.save().review?.replies?.child).toMatchObject({ revisionId: 'd', parentId });
    });

    it('archives a fully covered insertion only when its final pending deletion is accepted', async () => {
        const bed = createTestBed(createDocumentData('covered-insertion', {
            dataStream: '[]\r\n',
            paragraphs: [{ startIndex: 2, paragraphId: 'p' }],
            sectionBreaks: [{ startIndex: 3, sectionId: 's' }],
            revisions: {
                i: { kind: 'insert', author: { name: 'A' }, spans: [] },
                x: { kind: 'delete', author: { name: 'B' }, order: 0, at: { offset: 1, bias: 'left' }, fragment: { dataStream: 'X' }, sourceSpans: [{ revisionId: 'i', start: 0, end: 1 }] },
                y: { kind: 'delete', author: { name: 'C' }, order: 1, at: { offset: 1, bias: 'left' }, fragment: { dataStream: 'Y' }, sourceSpans: [{ revisionId: 'i', start: 0, end: 1 }] },
            },
        }));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const thread = doc.replyToRevision('i', 'Keep the insertion discussion');
        const insertion = doc.getTrackedChanges().find((change) => change.revisionId === 'i')!;
        expect(doc.getTrackedChanges().find((change) => change.revisionId === 'x')!.accept()).toBe(true);
        expect(Object.keys(doc.save().body!.revisions!).sort()).toEqual(['i', 'y']);
        expect(() => insertion.reject()).toThrow('Refresh');
        expect(doc.getTrackedChanges().find((change) => change.revisionId === 'y')!.accept()).toBe(true);
        expect(doc.save().body?.revisions).toBeUndefined();
        expect(doc.save().review?.decisions).toMatchObject({ i: { result: 'invalidated' }, y: { result: 'accepted' } });
        expect(doc.save().review?.replies?.[thread!]?.revisionId).toBe('i');
        expect(doc.getReviewedText('original')).toBe('[]\r\n');
        expect(doc.undo()).toBe(true);
        expect(Object.keys(doc.save().body!.revisions!).sort()).toEqual(['i', 'y']);
        expect(doc.save().review?.replies?.[thread!]?.revisionId).toBe('i');
        expect(doc.redo()).toBe(true);
        expect(doc.save().body?.revisions).toBeUndefined();
    });

    it.each(['accept', 'reject'] as const)('can %s successive IME commits and Latin keystrokes as one insertion', async (decision) => {
        const bed = createTestBed(createDocumentData('continuous-typing', { dataStream: 'X\r\n' }));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        const users = bed.get(UserManagerService);
        const user = users.getCurrentUser();
        users.setCurrentUser({ ...user, userID: 'writer', name: 'Reviewer' });
        await doc.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        doc.setWriteMode('suggest');

        let offset = 0;
        for (const text of ['啊', '手动', '阀', 'A', 'B', 'C']) {
            expect(doc.insertText(offset, text)).toBe(true);
            offset += text.length;
        }
        users.setCurrentUser({ ...user, userID: 'other-writer', name: 'Reviewer' });
        expect(doc.insertText(offset, '!')).toBe(true);

        const cards = doc.getTrackedChanges();
        expect(cards).toHaveLength(2);
        expect(cards[0].groupRevisionIds).toHaveLength(6);
        expect(bed.get(DocReviewService).getVisibleChangeIds(bed.doc)).toEqual(cards.map((card) => card.revisionId));
        expect(cards[0][decision]()).toBe(true);
        expect(doc.getBody().dataStream).toBe(decision === 'accept' ? '啊手动阀ABC!X\r\n' : '!X\r\n');
        expect(doc.getTrackedChanges().map((card) => card.revisionId)).toEqual([cards[1].revisionId]);
    });

    it.each(['accept', 'reject'] as const)('can %s a run of adjacent deletions in reading order', async (decision) => {
        const bed = createTestBed(createDocumentData('continuous-deletion', { dataStream: '交付日期待定。\r\n' }));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        const users = bed.get(UserManagerService);
        users.setCurrentUser({ ...users.getCurrentUser(), userID: 'writer', name: 'Reviewer' });
        await doc.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        doc.setWriteMode('suggest');

        // Backspace twice, then Delete twice from the same caret.
        for (const offset of [3, 2, 2, 2]) {
            expect(doc.deleteRange({ startOffset: offset, endOffset: offset + 1 })).toBe(true);
        }
        const cards = doc.getTrackedChanges();
        expect(cards).toHaveLength(1);
        expect(cards[0]).toMatchObject({ kind: 'delete', fragment: { dataStream: '日期待定' } });
        expect(cards[0].groupRevisionIds).toHaveLength(4);
        expect(bed.get(DocReviewService).getVisibleChangeIds(bed.doc)).toEqual([cards[0].revisionId]);
        expect(doc.getReviewedText('original')).toBe('交付日期待定。\r\n');
        const reply = doc.replyToRevision(cards[0].groupRevisionIds![1], '确认起算日期');
        expect(cards[0][decision]()).toBe(true);
        expect(doc.getBody().dataStream).toBe(decision === 'accept' ? '交付。\r\n' : '交付日期待定。\r\n');
        expect(doc.getTrackedChanges()).toHaveLength(0);
        expect(doc.save().review?.replies?.[reply].revisionId).toBe(cards[0].groupRevisionIds![1]);
        expect(doc.undo()).toBe(true);
        expect(doc.getTrackedChanges()[0]).toMatchObject({ fragment: { dataStream: '日期待定' } });
    });

    it.each([
        ['insert', 'undo'],
        ['delete', 'undo'],
        ['insert', 'redo'],
        ['delete', 'redo'],
    ] as const)('rechecks paragraph protection for a resolved %s on %s without text edits', async (kind, replay) => {
        const bed = createTestBed(createDocumentData('review-protection', {
            dataStream: 'AB\r\n',
            paragraphs: [{ startIndex: 2, paragraphId: 'p1' }],
            revisions: {
                r: kind === 'insert'
                    ? { kind, author: { name: 'A' }, spans: [{ start: 1, end: 2 }] }
                    : { kind, author: { name: 'A' }, at: { offset: 1, bias: 'left' }, fragment: { dataStream: 'X' } },
            },
        }));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const paragraph = doc.getParagraph('p1')!.getPermission();
        await paragraph.setEditable(false);
        expect(doc.getTrackedChanges()[0].accept()).toBe(false);
        await paragraph.setEditable(true);
        expect(doc.getTrackedChanges()[0].accept()).toBe(true);
        if (replay === 'redo') expect(doc.undo()).toBe(true);
        await paragraph.setEditable(false);
        const settled = doc.save();
        doc[replay]();
        expect(doc.save().review).toEqual(settled.review);
        expect(doc.getBody()).toEqual(settled.body);
        await paragraph.setEditable(true);
        expect(doc[replay]()).toBe(true);
        expect(doc.getTrackedChanges()).toHaveLength(replay === 'undo' ? 1 : 0);
    });

    it.each(['accept', 'reject'] as const)('can %s Word text split by another author’s deleted comment reference without a comment store', async (decision) => {
        const part = 'word/document.xml';
        const deletion = {
            kind: 'delete' as const,
            at: { offset: 1, bias: 'left' as const },
            author: { name: 'A' },
            date: '2026-01-01T10:00:00Z',
        };
        const bed = createTestBed(createDocumentData('review-reference', {
            dataStream: 'AB\r\n',
            revisions: {
                left: { ...deletion, order: 0, source: { part, id: '0', order: 0 }, fragment: { dataStream: 'L' } },
                ref: { ...deletion, order: 1, author: { name: 'B' }, source: { part, id: '1', order: 1 }, fragment: { dataStream: '' }, commentReferenceId: 'comment' },
                right: { ...deletion, order: 2, source: { part, id: '2', order: 2 }, fragment: { dataStream: 'R' } },
            },
        }));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        await doc.getPermission().setPoint(UnitAction.Comment, false);
        const cards = doc.getTrackedChanges();
        expect(cards.map((card) => card.revisionId)).toEqual(['left', 'ref']);
        expect(cards[0]).toMatchObject({ fragment: { dataStream: 'LR' }, groupRevisionIds: ['left', 'right'] });
        expect(cards[1][decision]()).toBe(true);
        expect(doc.getTrackedChangeById('left')).toBeDefined();
        expect(doc.getTrackedChangeById('right')).toBeDefined();
        expect(doc.getTrackedChangeById('ref')).toBeUndefined();
        expect(doc.getTrackedChanges()).toHaveLength(1);
        expect(doc.getTrackedChanges()[0]).toMatchObject({ fragment: { dataStream: 'LR' }, groupRevisionIds: ['left', 'right'] });
        expect(bed.get(DocReviewService).getVisibleChangeIds(bed.doc)).toEqual(['left']);
        expect(doc.undo()).toBe(true);
        expect(doc.getTrackedChanges()[0][decision]()).toBe(true);
        if (decision === 'accept') {
            expect(doc.getTrackedChanges()).toHaveLength(0);
            expect(doc.save().review?.decisions?.ref).toMatchObject({ result: 'accepted', commentReferenceId: 'comment', commentReferenceSourceId: '1' });
        } else {
            expect(doc.getBody().dataStream).toBe('ALRB\r\n');
            expect(doc.getTrackedChanges().map((card) => card.revisionId)).toEqual(['ref']);
            expect(doc.getTrackedChanges()[0].accept()).toBe(true);
            expect(doc.save().review?.decisions?.ref.commentReferenceId).toBe('comment');
        }
        expect(doc.undo()).toBe(true);
        expect(doc.getTrackedChangeById('ref')).toBeDefined();
    });

    it('keeps separate authors and locations reviewable after reopening adjacent deletions', () => {
        const alice = { id: 'alice', name: 'Reviewer' };
        const bob = { id: 'bob', name: 'Reviewer' };
        const deletion = (author: typeof alice, offset: number, order: number, text: string) => ({
            kind: 'delete' as const,
            author,
            at: { offset, bias: 'left' as const },
            order,
            fragment: { dataStream: text },
        });
        const bed = createTestBed(createDocumentData('saved-deletions', {
            dataStream: '甲乙\r\n',
            revisions: {
                d: deletion(alice, 0, 3, '四'),
                c: deletion(bob, 0, 2, '三'),
                b: deletion(alice, 0, 1, '二'),
                a: deletion(alice, 0, 0, '一'),
                e: deletion(alice, 1, 4, '五'),
            },
        }));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        expect(doc.getTrackedChanges().map((change) => 'fragment' in change && change.fragment.dataStream))
            .toEqual(['一二', '三', '四', '五']);
        expect(doc.getTrackedChangeById('b')).toMatchObject({ fragment: { dataStream: '二' } });
    });

    it('keeps an earlier deletion in its original place when the surrounding selection is deleted', async () => {
        const bed = createTestBed(createDocumentData('surrounding-deletion', { dataStream: '甲乙丙丁\r\n' }));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const users = bed.get(UserManagerService);
        users.setCurrentUser({ ...users.getCurrentUser(), userID: 'writer' });
        doc.setWriteMode('suggest');
        expect(doc.deleteRange({ startOffset: 1, endOffset: 2 })).toBe(true);
        expect(doc.deleteRange({ startOffset: 0, endOffset: 2 })).toBe(true);
        expect(doc.getReviewedText('original')).toBe('甲乙丙丁\r\n');
        const cards = doc.getTrackedChanges();
        expect(cards).toHaveLength(1);
        expect(cards[0]).toMatchObject({ fragment: { dataStream: '甲乙丙' } });
        expect(cards[0].reject()).toBe(true);
        expect(doc.getBody().dataStream).toBe('甲乙丙丁\r\n');
    });

    it('restores another author’s insertion when its grouped deletion is rejected', async () => {
        const bed = createTestBed(createDocumentData('nested-deletion', { dataStream: '。\r\n' }));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        doc.setWriteMode('suggest');
        const users = bed.get(UserManagerService);
        users.setCurrentUser({ ...users.getCurrentUser(), userID: 'writer' });
        expect(doc.insertText(0, '七天')).toBe(true);
        const insertion = doc.getTrackedChanges()[0].revisionId;
        users.setCurrentUser({ ...users.getCurrentUser(), userID: 'reviewer' });
        expect(doc.deleteRange({ startOffset: 0, endOffset: 1 })).toBe(true);
        expect(doc.deleteRange({ startOffset: 0, endOffset: 1 })).toBe(true);
        const cards = doc.getTrackedChanges();
        expect(cards).toHaveLength(2);
        const deletion = cards.find((card) => card.kind === 'delete')!;
        expect(deletion).toMatchObject({
            fragment: { dataStream: '七天' },
            sourceSpans: [{ revisionId: insertion, start: 0, end: 1 }, { revisionId: insertion, start: 1, end: 2 }],
        });
        expect(deletion.reject()).toBe(true);
        expect(doc.getTrackedChanges().map((card) => card.revisionId)).toEqual([insertion]);
        expect(doc.getBody().dataStream).toBe('七天。\r\n');
    });

    it('tracks a suggestion-only writer and keeps subsequent direct input outside that suggestion', async () => {
        const testBed = createTestBed(createDocumentData('node-review-writer', {
            dataStream: '甲乙\r\n',
            paragraphs: [{ paragraphId: 'p1', startIndex: 2 }],
            sectionBreaks: [{ sectionId: 's1', startIndex: 3 }],
        }));
        univer = testBed.univer;
        const doc = testBed.univerAPI.getActiveDocument()!;
        const permissions = doc.getPermission();
        await permissions.setPoint(UnitAction.SuggestChanges, true);
        await permissions.setEditable(false);
        const { DocumentWriteMode } = testBed.univerAPI.Enum;
        doc.setWriteMode(DocumentWriteMode.SUGGEST);
        expect(doc.insertText(1, 'XY')).toBe(true);
        expect(doc.getReviewedText('original')).toBe('甲乙\r\n');
        const [change] = doc.getTrackedChanges();
        await permissions.setEditable(true);
        expect(doc.insertText(2, '!', '', DocumentWriteMode.DIRECT)).toBe(true);
        expect(doc.getTrackedChanges()[0]).toMatchObject({ spans: [{ start: 1, end: 2 }, { start: 3, end: 4 }] });
        await permissions.setPoint(UnitAction.ReviewChanges, true);
        expect(change.reject()).toBe(true);
        expect(doc.getReviewedText('current')).toBe('甲!乙\r\n');
    });

    it('checks the captured rich text and its dependency before deciding a nested insertion', () => {
        const bed = createTestBed(createDocumentData('nested-insertion', {
            dataStream: '[LR]\r\n',
            revisions: {
                i: { kind: 'insert', author: { name: 'A' }, spans: [{ start: 1, end: 3 }] },
                d: {
                    kind: 'delete',
                    author: { name: 'B' },
                    at: { offset: 2, bias: 'left' },
                    fragment: { dataStream: 'Xunrelated', textRuns: [{ st: 0, ed: 1, ts: { bl: 1 } }] },
                    sourceSpans: [{ revisionId: 'i', start: 0, end: 1 }],
                },
            },
        }));
        univer = bed.univer;
        const body = bed.univerAPI.getActiveDocument()!.save().body!;
        const token = getDocumentRevisionContent(body, body.revisions!.i);
        const [, , content] = JSON.parse(token);
        expect(content.dataStream).toBe('LXR');
        expect(content.textRuns).toEqual([{ st: 1, ed: 2, ts: { bl: 1 } }]);
        expect(token).not.toContain('unrelated');
        const restored: IDocumentBody = {
            dataStream: '[LXR]\r\n',
            textRuns: [{ st: 2, ed: 3, ts: { bl: 1 } }],
            revisions: { i: { kind: 'insert', author: { name: 'A' }, spans: [{ start: 1, end: 4 }] } },
        };
        expect(getDocumentRevisionContent(restored, restored.revisions!.i)).not.toBe(token);
    });

    it('compares only the tracked rich text and checks its inline resource identity across a large gap', () => {
        const gap = 'untracked '.repeat(100_000);
        const style = { bl: 1 as const, cl: { rgb: '#123456' } };
        const body: IDocumentBody = {
            dataStream: 'X\b\r\n',
            textRuns: [{ st: 0, ed: 2, ts: style }],
            customBlocks: [{ startIndex: 1, blockId: 'original-image' }],
        };
        const original: IDocumentInsertRevision = { kind: 'insert', author: { id: 'alice', name: 'Alice' }, spans: [{ start: 0, end: 2 }] };
        const second = gap.length + 1;
        const split = { ...original, spans: [{ start: 0, end: 1 }, { start: second, end: second + 1 }] };
        const latest: IDocumentBody = {
            dataStream: `X${gap}\b\r\n`,
            textRuns: [{ st: 0, ed: 1, ts: style }, { st: second, ed: second + 1, ts: style }],
            customBlocks: [{ startIndex: second, blockId: 'original-image' }],
        };
        const content = getDocumentRevisionContent(body, original);
        expect(getDocumentRevisionContent(latest, split)).toBe(content);
        const reordered = { cl: style.cl, bl: style.bl };
        expect(getDocumentRevisionContent({
            ...latest,
            textRuns: latest.textRuns!.map((run) => ({ ...run, ts: reordered })),
        }, { ...split, author: { name: 'Alice', id: 'alice' } })).toBe(content);
        expect(content).toContain('original-image');
        expect(content).toContain('#123456');
        expect(content).not.toContain('untracked');
        expect(getDocumentRevisionContent({ ...latest, customBlocks: [{ startIndex: second, blockId: 'replacement-image' }] }, split)).not.toBe(content);
        expect(getDocumentRevisionContent({ ...latest, textRuns: [{ st: 0, ed: 1, ts: style }] }, split)).not.toBe(content);
    });

    it.each(['footnote', 'endnote'] as const)('keeps the boundary between two %s stories and resolves the final end mark', async (type) => {
        const rangeType = type === 'footnote' ? CustomRangeType.FOOTNOTE : CustomRangeType.ENDNOTE;
        const data = createDocumentData('note-end-marks', {
            dataStream: 'A\uFFFCB\uFFFCC\r\n',
            customRanges: ['first', 'last'].map((noteId, i) => ({
                startIndex: 2 * i + 1,
                endIndex: 2 * i + 1,
                rangeId: noteId,
                rangeType,
                wholeEntity: true,
                properties: { noteId },
            })),
        });
        data.notes = Object.fromEntries(['last', 'first'].map((noteId) => [noteId, {
            type,
            noteId,
            body: {
                dataStream: 'Note\r\n',
                paragraphs: [{ startIndex: 4, paragraphId: noteId }],
                revisions: { [noteId]: { kind: 'insertParagraphMark', author: { name: 'Author' }, spans: [{ start: 4, end: 5 }] } },
            },
        }]));
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const [first] = doc.getTrackedChanges('first');
        const firstBody = doc.save().notes!.first.body;
        const content = () => getDocumentRevisionContent(firstBody, firstBody.revisions!.first);
        expect(content()).toBe(content());
        expect(() => first.reject()).toThrow('following note');
        expect(doc.save().notes?.first.body.revisions?.first).toBeDefined();
        expect(doc.save().review?.decisions?.first).toBeUndefined();
        expect(doc.getTrackedChanges('last')[0].reject()).toBe(true);
        expect(doc.save().notes?.last.body.dataStream).toBe('Note\r\n');
        expect(doc.save().review?.decisions?.last.result).toBe('rejected');
        await doc.getPermission().setPoint(UnitAction.SuggestChanges, true);
        doc.setWriteMode('suggest');
        expect(doc.getTextRange(3, 4).setText('')).toBe(true);
        expect(() => doc.getTrackedChanges('first')[0].reject()).toThrow('following note');
        expect(doc.getTrackedChanges()[0].reject()).toBe(true);
        expect(() => doc.getTrackedChanges('first')[0].reject()).toThrow('following note');
        expect(doc.getTextRange(3, 4).setText('')).toBe(true);
        expect(doc.getTrackedChanges()[0].accept()).toBe(true);
        expect(doc.save().notes?.last).toBeUndefined();
        expect(doc.getTrackedChanges('first')[0].reject()).toBe(true);
        expect(doc.save().notes?.first.body.dataStream).toBe('Note\r\n');
    });

    it('restores the note body and its reference after rejecting a deletion of the final reference', async () => {
        const data = createDocumentData('review-note', {
            dataStream: 'A\uFFFCB\r\n',
            paragraphs: [{ startIndex: 3, paragraphId: 'p' }],
            sectionBreaks: [{ startIndex: 4, sectionId: 's' }],
            customRanges: [{ rangeId: 'ref', rangeType: CustomRangeType.FOOTNOTE, startIndex: 1, endIndex: 1, wholeEntity: true, properties: { noteId: 'note' } }],
        });
        data.notes = { note: { noteId: 'note', type: 'footnote', body: {
            dataStream: 'Note\r\n',
            paragraphs: [{ startIndex: 4, paragraphId: 'np' }],
            sectionBreaks: [{ startIndex: 5, sectionId: 'ns' }],
        } } };
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        doc.setWriteMode('suggest');
        expect(doc.getTextRange(1, 2).setText('')).toBe(true);
        expect(doc.getReviewedText('current')).toBe('AB\r\n');
        expect(doc.save().notes?.note.body.dataStream).toBe('Note\r\n');
        expect(doc.getTrackedChanges()[0].reject()).toBe(true);
        expect(doc.getBody().customRanges?.[0]).toMatchObject({ startIndex: 1, endIndex: 1, properties: { noteId: 'note' } });
        expect(doc.getReviewedText('current')).toBe('A\uFFFCB\r\n');
        expect(doc.save().notes?.note.body.dataStream).toBe('Note\r\n');
        expect(doc.getTextRange(1, 2).setText('')).toBe(true);
        expect(doc.getTrackedChanges()[0].accept()).toBe(true);
        expect(doc.save().notes?.note).toBeUndefined();
    });

    it('updates traditional sections without loading Docs UI or browser globals', () => {
        const data = createDocumentData('node-section-facade', {
            dataStream: 'Alpha\rBeta\r\n',
            paragraphs: [
                { startIndex: 5, paragraphId: 'alpha' },
                { startIndex: 10, paragraphId: 'beta' },
            ],
            sectionBreaks: [{ sectionId: 'section_fixture_node', startIndex: 11 }],
        });
        data.documentStyle = { ...data.documentStyle, documentFlavor: DocumentFlavor.TRADITIONAL };
        const testBed = createTestBed(data);
        univer = testBed.univer;
        const document = testBed.univerAPI.getActiveDocument();
        const section = document?.getSection(0);

        expect(globalThis).not.toHaveProperty('window');
        expect(section?.setColumns(2, {
            gap: 18,
            separator: ColumnSeparatorType.BETWEEN_EACH_COLUMN,
        })).toBe(true);
        expect(section?.setSectionType(SectionType.NEXT_PAGE)).toBe(true);
        expect(section?.setPageSetup({
            pageNumberStart: 7,
            pageSize: { width: 960, height: 720 },
            pageOrient: PageOrientType.LANDSCAPE,
            marginTop: 48,
            marginBottom: 48,
            marginLeft: 64,
            marginRight: 64,
        })).toBe(true);
        expect(document?.insertColumnBreak(3)).toBe(true);

        expect(section?.describe()).toMatchObject({
            columnCount: 2,
            columnSeparatorType: ColumnSeparatorType.BETWEEN_EACH_COLUMN,
            sectionType: SectionType.NEXT_PAGE,
            config: {
                pageNumberStart: 7,
                pageSize: { width: 960, height: 720 },
                pageOrient: PageOrientType.LANDSCAPE,
            },
        });
        expect(section?.getEffectivePageSetup()).toEqual({
            pageNumberStart: 7,
            pageSize: { width: 960, height: 720 },
            pageOrient: PageOrientType.LANDSCAPE,
            margins: {
                top: 48,
                bottom: 48,
                left: 64,
                right: 64,
            },
            contentSize: {
                width: 832,
                height: 624,
            },
        });
        expect(document?.save().body?.customRanges).toContainEqual(expect.objectContaining({
            startIndex: 3,
            endIndex: 3,
            properties: { breakType: 'column' },
        }));
    });

    it('reads custom block structure without rendering or pixel layout', () => {
        const data = createDocumentData('node-custom-block-layout', {
            dataStream: `A${DataStreamTreeTokenType.CUSTOM_BLOCK}B\r\n`,
            customBlocks: [{ blockId: 'embed-block', startIndex: 1 }],
        });
        const testBed = createTestBed(data);
        univer = testBed.univer;

        expect(globalThis).not.toHaveProperty('window');
        expect(testBed.univerAPI.getActiveDocument()?.getCustomBlockLayout()).toEqual({
            blocks: [{ blockId: 'embed-block', startIndex: 1, index: 0 }],
        });
    });
});

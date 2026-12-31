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

import type { IDocumentBody, IDocumentData, TextXAction } from '@univerjs/core';
import {
    DrawingTypeEnum,
    getRichTextEditPath,
    ICommandService,
    JSONX,
    PositionedObjectLayoutType,
    TextXActionType,
} from '@univerjs/core';
import { UnitAction } from '@univerjs/protocol';
import { describe, expect, it, onTestFinished } from 'vitest';
import { ReviewDocumentRevisionCommand } from '../../commands/commands/review-document-revision.command';
import { RichTextEditingMutation } from '../../commands/mutations/core-editing.mutation';
import { createDocumentData, createTestBed } from '../../facade/__tests__/create-test-bed';
import { assertDirectDocumentEdit } from '../doc-direct-review-validation';
import { checkDirectDocumentReviewEdit } from '../doc-review.service';

const json = JSONX.getInstance();
const author = { id: 'alice', name: 'Alice' };

function storyBody(pending: boolean): IDocumentBody {
    return {
        dataStream: 'A草B\r\n',
        paragraphs: [{ startIndex: 3, paragraphId: 'paragraph' }],
        sectionBreaks: [{ startIndex: 4, sectionId: 'section' }],
        ...(pending && { revisions: {
            added: { kind: 'insert' as const, author, spans: [{ start: 1, end: 2 }] },
            removed: { kind: 'delete' as const, author, at: { offset: 3, bias: 'left' as const }, fragment: { dataStream: '旧' } },
        } }),
    };
}

function openDocument(data: IDocumentData) {
    const bed = createTestBed(data, { render: false });
    onTestFinished(() => bed.univer.dispose());
    return bed;
}

type Story = 'body' | 'headers' | 'footers' | 'notes' | 'drawings';

function documentWithStory(story: Story, pending: boolean) {
    const body = storyBody(pending);
    const doc = createDocumentData('doc', story === 'body' ? body : storyBody(false));
    if (story === 'headers') doc.headers = { part: { headerId: 'part', body } };
    if (story === 'footers') doc.footers = { part: { footerId: 'part', body } };
    if (story === 'notes') doc.notes = { part: { type: 'footnote', noteId: 'part', body } };
    if (story === 'drawings') {
        doc.drawings = { part: {
            drawingId: 'part',
            drawingType: DrawingTypeEnum.DRAWING_SHAPE,
            unitId: 'doc',
            subUnitId: 'doc',
            layoutType: PositionedObjectLayoutType.INLINE,
            docTransform: { size: { width: 100, height: 50 }, angle: 0, positionH: { relativeFrom: 0, posOffset: 0 }, positionV: { relativeFrom: 0, posOffset: 0 } },
            textBox: { body },
        } };
    }
    return doc;
}

describe.each(['body', 'headers', 'footers', 'notes', 'drawings'] as const)('direct edits in %s', (story) => {
    const storyId = story === 'body' ? '' : 'part';
    const segment = story === 'drawings' ? 'textBox/part' : storyId;

    it('saves a direct edit beside a pending insertion and preserves the nearby deletion on a peer', () => {
        const source = documentWithStory(story, true);
        const { doc } = openDocument(source);
        const peer = openDocument(source).doc;
        const path = getRichTextEditPath(doc, segment);
        const deleteOne = (start: number) => json.editOp([{ t: TextXActionType.RETAIN, len: start }, { t: TextXActionType.DELETE, len: 1 }], path);

        expect(() => assertDirectDocumentEdit(doc, deleteOne(1))).toThrow('pending insertion');
        const edit = checkDirectDocumentReviewEdit(doc, segment, deleteOne(2));
        assertDirectDocumentEdit(doc, edit);
        const wire = JSON.parse(JSON.stringify(edit));
        assertDirectDocumentEdit(peer, wire);
        doc.apply(edit);
        peer.apply(wire);
        const persisted = doc.getSelfOrHeaderFooterModel(segment)!.getBody();
        expect(persisted).toMatchObject({
            dataStream: 'A草\r\n',
            revisions: { added: { author, spans: [{ start: 1, end: 2 }] }, removed: { at: { offset: 2 }, fragment: { dataStream: '旧' } } },
        });
        expect(openDocument(peer.getSnapshot()).doc.getSelfOrHeaderFooterModel(segment)?.getBody()).toEqual(persisted);
    });

    it.each([true, false])('preserves pending edits on ordinary story replacement with review authoring enabled=%s', async (authoring) => {
        const { doc, get, univerAPI } = openDocument(documentWithStory(story, true));
        const commands = get(ICommandService);
        if (!authoring) commands.unregisterCommand(ReviewDocumentRevisionCommand.id);
        const original = structuredClone(doc.getSnapshot());
        const path = getRichTextEditPath(doc, segment);
        const past = doc.getSelfOrHeaderFooterModel(segment)!.getBody()!;
        const replacement = json.replaceOp(path, past, storyBody(false));

        expect(() => commands.syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: doc.getUnitId(),
            segmentId: segment,
            actions: replacement,
            textRanges: null,
        })).toThrow('cannot replace a reviewed body');
        expect(doc.getSnapshot()).toEqual(original);
        const full = json.replaceOp([], original, documentWithStory(story, false));
        expect(() => assertDirectDocumentEdit(doc, full)).toThrow('cannot replace document review data');

        commands.syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: doc.getUnitId(),
            segmentId: segment,
            textRanges: null,
            actions: json.editOp([{ t: TextXActionType.INSERT, len: 1, body: { dataStream: 'X' } }], path),
        });
        const read = () => doc.getSelfOrHeaderFooterModel(segment)!.getBody()!;
        expect(read().dataStream).toBe('XA草B\r\n');
        expect(read().revisions?.added).toMatchObject({ spans: [{ start: 2, end: 3 }] });
        if (authoring) {
            await univerAPI.getActiveDocument()!.getPermission().setPoint(UnitAction.ReviewChanges, true);
            expect(commands.syncExecuteCommand(ReviewDocumentRevisionCommand.id, {
                unitId: doc.getUnitId(),
                segmentId: segment,
                revisionId: 'added',
                kind: 'decision',
                decision: 'reject',
            })).toBe(true);
            expect(read().dataStream).toBe('XAB\r\n');
            expect(Object.keys(read().revisions!)).toEqual(['removed']);
        }
    });

    it('allows an ordinary story replacement and preserves review metadata on either side of a replacement', () => {
        const { doc } = openDocument(documentWithStory(story, false));
        const reviewed = openDocument(documentWithStory(story, true)).doc;
        const path = getRichTextEditPath(doc, segment);
        const plain = doc.getSelfOrHeaderFooterModel(segment)!.getBody()!;
        const marked = reviewed.getSelfOrHeaderFooterModel(segment)!.getBody()!;
        const changed = { ...plain, dataStream: 'A改B\r\n' };
        const edit = json.replaceOp(path, plain, changed);
        assertDirectDocumentEdit(doc, edit);
        doc.apply(edit);
        expect(openDocument(doc.getSnapshot()).doc.getSelfOrHeaderFooterModel(segment)?.getBody()?.dataStream).toBe(changed.dataStream);
        expect(() => assertDirectDocumentEdit(doc, json.replaceOp(path, changed, marked))).toThrow('cannot replace a reviewed body');
        if (story === 'body') return;
        const cleanCollection = doc.getSnapshot()[story]!;
        const pendingCollection = reviewed.getSnapshot()[story]!;
        const replacements = [
            json.replaceOp([story], cleanCollection, pendingCollection),
            json.replaceOp([story, 'part'], cleanCollection.part, pendingCollection.part),
        ];
        if (story === 'drawings') replacements.push(json.replaceOp(['drawings', 'part', 'textBox'], { body: changed }, { body: marked }));
        for (const replacement of replacements) {
            expect(() => assertDirectDocumentEdit(doc, replacement)).toThrow('cannot replace');
            expect(() => assertDirectDocumentEdit(reviewed, JSONX.invertWithDoc(replacement, doc.getSnapshot()))).toThrow('cannot replace');
        }
    });
});

it('requires a fresh deletion anchor after a peer inserts ordinary text', () => {
    const { doc } = openDocument(documentWithStory('body', true));
    const direct = (edit: TextXAction[]) => checkDirectDocumentReviewEdit(doc, '', json.editOp(edit, ['body']));
    const cut: TextXAction[] = [{ t: TextXActionType.RETAIN, len: 2 }, { t: TextXActionType.DELETE, len: 1 }];
    const before = direct(cut);
    doc.apply(direct([{ t: TextXActionType.RETAIN, len: 2 }, { t: TextXActionType.INSERT, len: 1, body: { dataStream: '中' } }]));
    const current = structuredClone(doc.getBody());
    expect(() => assertDirectDocumentEdit(doc, before)).toThrow('anchors have changed');
    expect(doc.getBody()).toEqual(current);
    const fresh = direct([{ t: TextXActionType.RETAIN, len: 3 }, { t: TextXActionType.DELETE, len: 1 }]);
    assertDirectDocumentEdit(doc, fresh);
    doc.apply(fresh);
    expect(doc.getBody()).toMatchObject({ dataStream: 'A草中\r\n', revisions: { removed: { at: { offset: 3 } } } });
});

it('saves a title change and keeps the stored review decision through reload', () => {
    const data = documentWithStory('body', false);
    data.title = 'Draft';
    data.review = { decisions: { accepted: { author, date: '2026-01-01T00:00:00Z', result: 'accepted' } } };
    const { doc } = openDocument(data);
    const rename = json.replaceOp(['title'], 'Draft', 'Final');
    assertDirectDocumentEdit(doc, rename);
    doc.apply(rename);
    const reopened = openDocument(doc.getSnapshot()).doc;
    expect(reopened.getSnapshot().title).toBe('Final');
    expect(reopened.getSnapshot().review).toEqual(data.review);
    expect(() => assertDirectDocumentEdit(reopened, json.removeOp(['review'], data.review))).toThrow('decisions or replies');
});

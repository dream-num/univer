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

import type { IDocumentBody, IDocumentData, Univer } from '@univerjs/core';
import {
    BlockType,
    ColumnSeparatorType,
    CustomRangeType,
    DataStreamTreeTokenType,
    DeleteDirection,
    DocumentFlavor,
    DrawingTypeEnum,
    HorizontalAlign,
    ICommandService,
    IPermissionService,
    IResourceManagerService,
    IUndoRedoService,
    NamedStyleType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PageOrientType,
    PositionedObjectLayoutType,
    SectionType,
    ThemeColorType,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { UnitAction } from '@univerjs/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FDocument } from '../f-document';
import { DeleteTextCommand, InsertTextCommand } from '../../commands/commands/core-editing.command';
import { RichTextEditingMutation } from '../../commands/mutations/core-editing.mutation';
import { DocReviewService, getDocumentRevisionContent } from '../../services/doc-review.service';
import { DocSelectionManagerService } from '../../services/doc-selection-manager.service';
import {
    getDocumentEntityPermissionObjectId,
    getDocumentSectionPermissionObjectId,
    setDocumentPermissionValue,
} from '../../services/permission/document-permission';
import { createDocumentData, createDrawingData, createSimpleDocument, createTestBed } from './create-test-bed';

it.each([false, true])('prepares synchronous DocCreated writes on the first and next documents (pending %s)', (pending) => {
    const data = createDocumentData('first', {
        dataStream: pending ? 'Body\r\n' : 'A\uFFFCB\r\n',
        paragraphs: [{ startIndex: pending ? 4 : 3, paragraphId: 'body' }],
    });
    if (pending) {
        data.body!.revisions = { alice: { kind: 'insert', author: { name: 'Alice' }, spans: [{ start: 0, end: 1 }] } };
    } else {
        data.body!.customRanges = [{
            rangeId: 'ref',
            startIndex: 1,
            endIndex: 1,
            wholeEntity: true,
            rangeType: CustomRangeType.FOOTNOTE,
            properties: { noteId: 'note' },
        }];
        data.notes = { note: { noteId: 'note', type: 'footnote', body: { dataStream: 'Note\r\n' } } };
    }
    const handled: string[] = [];
    const bed = createTestBed(data, {
        render: false,
        beforeCreate(api) {
            api.addEvent(api.Event.DocCreated, ({ unitId }) => {
                const doc = api.getDocument(unitId)!;
                const startOffset = pending ? 0 : 1;
                const remove = () => doc.deleteRange({ startOffset, endOffset: startOffset + 1 });
                if (pending) {
                    expect(remove).toThrow('Review the pending insertion');
                } else {
                    expect(remove()).toBe(true);
                }
                handled.push(unitId);
            });
        },
    });
    try {
        bed.univer.createUnit(UniverInstanceType.UNIVER_DOC, { ...structuredClone(data), id: 'next' });
        expect(handled).toEqual(['first', 'next']);
        for (const id of ['first', 'next']) {
            const saved = bed.univerAPI.getDocument(id)!.save();
            expect(saved.body?.dataStream).toBe(pending ? 'Body\r\n' : 'AB\r\n');
            if (pending) expect(saved.body?.revisions?.alice).toEqual(data.body!.revisions!.alice);
            else expect(saved.notes?.note).toBeUndefined();
        }
    } finally {
        bed.univer.dispose();
    }
});

describe('FDocument', () => {
    let univer: Univer;
    let document: FDocument;
    let get: ReturnType<typeof createTestBed>['get'];
    let univerAPI: ReturnType<typeof createTestBed>['univerAPI'];

    function createDocumentFacade(docData?: IDocumentData, render = true) {
        const testBed = createTestBed(docData, { render });
        univer = testBed.univer;
        get = testBed.get;
        univerAPI = testBed.univerAPI;
        document = univerAPI.getActiveDocument()!;
    }

    beforeEach(() => {
        createDocumentFacade();
    });

    it('preserves the original deletion order when replacing text across a pending deletion', async () => {
        univer.dispose();
        createDocumentFacade(createDocumentData('replace-over-deletion', {
            dataStream: 'ABCDE\r\n',
            paragraphs: [{ startIndex: 5, paragraphId: 'para_source' }],
        }), false);
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        document.setWriteMode('suggest');
        expect(document.getTextRange(2, 3).setText('')).toBe(true);
        expect(document.getTextRange(1, 3).setText('X')).toBe(true);
        expect(document.getReviewedText('current')).toBe('AXE\r\n');
        expect(document.getReviewedText('original')).toBe('ABCDE\r\n');
    });

    async function createSuggestedSplit() {
        univer.dispose();
        createDocumentFacade(createDocumentData('replace-split', {
            dataStream: 'ABCDE\r\n',
            paragraphs: [{ startIndex: 5, paragraphId: 'para_source' }],
        }), false);
        const users = get(UserManagerService);
        users.setCurrentUser({ ...users.getCurrentUser(), userID: 'alice', name: 'Alice' });
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        document.setWriteMode('suggest');
        expect(document.insertText(2, '\n')).toBe(true);
        return users;
    }

    async function replaceSuggestedSplit() {
        const users = await createSuggestedSplit();
        expect(document.getTextRange(1, 3).setText('\n')).toBe(true);
        return users;
    }

    it.each(['\n', 'X\nY'])('keeps the peer replacement when rejecting the original break under %j', async (text) => {
        const users = await createSuggestedSplit();
        const original = document.getAllTrackedChanges()[0].revisionId;
        users.setCurrentUser({ ...users.getCurrentUser(), userID: 'bob', name: 'Bob' });
        expect(document.getTextRange(1, 4).setText(text)).toBe(true);
        expect(document.getTrackedChangeById(original)?.reject()).toBe(true);

        const ids = document.getBody().paragraphs!.map((p) => p.paragraphId);
        expect(ids[0]).toBe('para_source');
        expect(ids[1]).toBeTruthy();
        expect(ids[1]).not.toBe(ids[0]);
        expect(document.undo()).toBe(true);
        expect(document.redo()).toBe(true);
        expect(document.getBody().paragraphs!.map((p) => p.paragraphId)).toEqual(ids);
        for (const change of document.getAllTrackedChanges()) expect(change.reject()).toBe(true);
        expect(document.getBody().dataStream).toBe('ABCDE\r\n');
        expect(document.getBody().paragraphs!.map((p) => p.paragraphId)).toEqual(['para_source']);
    });

    it('restores the source and replacement separators as distinct paragraphs before completing review', async () => {
        univer.dispose();
        createDocumentFacade(createDocumentData('restore-separators', {
            dataStream: 'AB\rCD\r\n',
            paragraphs: [{ startIndex: 2, paragraphId: 'para_left' }, { startIndex: 5, paragraphId: 'para_right' }],
        }), false);
        const users = get(UserManagerService);
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        document.setWriteMode('suggest');
        expect(document.getTextRange(1, 4).setText('\n')).toBe(true);
        users.setCurrentUser({ ...users.getCurrentUser(), userID: 'bob', name: 'Bob' });
        expect(document.deleteRange({ startOffset: 1, endOffset: 2 })).toBe(true);

        const marks = document.getAllTrackedChanges().filter((change) => change.kind === 'deleteParagraphMark');
        expect(marks).toHaveLength(2);
        for (const mark of marks) expect(document.getTrackedChangeById(mark.revisionId)?.reject()).toBe(true);
        const ids = document.getBody().paragraphs!.map((p) => p.paragraphId);
        expect(ids).toEqual(['para_left', expect.any(String), 'para_right']);
        expect(new Set(ids).size).toBe(3);
        expect(document.undo()).toBe(true);
        expect(document.redo()).toBe(true);
        expect(document.getBody().paragraphs!.map((p) => p.paragraphId)).toEqual(ids);
        for (const change of document.getAllTrackedChanges()) expect(change.reject()).toBe(true);
        expect(document.getBody().dataStream).toBe('AB\rCD\r\n');
        expect(document.getBody().paragraphs!.map((p) => p.paragraphId)).toEqual(['para_left', 'para_right']);
    });

    it('keeps distinct paragraph identities after accepting and reopening a replacement break', async () => {
        await replaceSuggestedSplit();
        const ids = document.getBody().paragraphs!.map((p) => p.paragraphId);
        expect(ids[0]).toBe('para_source');
        expect(ids[1]).toBeTruthy();
        expect(ids[1]).not.toBe(ids[0]);
        expect(document.getParagraph('para_source')?.getId()).toBe('para_source');
        for (const change of document.getAllTrackedChanges()) expect(change.accept()).toBe(true);
        expect(document.getBody().revisions).toBeUndefined();
        const saved = document.save();
        univerAPI.disposeUnit(saved.id);
        const reopened = univerAPI.createDocument(saved);
        expect(reopened.getBody().dataStream).toBe('A\rCDE\r\n');
        expect(reopened.getBody().paragraphs!.map((p) => p.paragraphId)).toEqual(ids);
        expect(reopened.getParagraph('para_source')?.getId()).toBe('para_source');
    });

    it('preserves the replacement break when undoing and redoing a split', async () => {
        await replaceSuggestedSplit();
        const ids = document.getBody().paragraphs!.map((p) => p.paragraphId);
        expect(document.undo()).toBe(true);
        expect(document.getBody().dataStream).toBe('AB\rCDE\r\n');
        expect(document.getParagraph('para_source')?.getId()).toBe('para_source');
        expect(document.redo()).toBe(true);
        expect(document.getBody().paragraphs!.map((p) => p.paragraphId)).toEqual(ids);
    });

    it.each(['012', '021', '102', '120', '201', '210'])('restores a replaced break deleted by a peer in order %s', async (order) => {
        const users = await replaceSuggestedSplit();
        users.setCurrentUser({ ...users.getCurrentUser(), userID: 'bob', name: 'Bob' });
        expect(document.getTextRange(1, 2).setText('')).toBe(true);
        const ids = Object.keys(document.getBody().revisions!);
        expect(ids).toHaveLength(3);
        for (const index of order) {
            const change = document.getTrackedChangeById(ids[Number(index)]);
            // Rejecting the inserted mark also retires a deletion that only held that mark.
            if (change) expect(change.reject()).toBe(true);
        }
        expect(document.getBody().revisions).toBeUndefined();
        expect(document.getBody().dataStream).toBe('ABCDE\r\n');
        expect(document.getBody().paragraphs!.map((p) => p.paragraphId)).toEqual(['para_source']);
    });

    it.each([
        [[1, '\n'], [2, 'X'], [3, '\n']],
        [[1, 'X\n'], [1, '\n']],
    ] as const)('restores each paragraph identity after undoing a grouped rejection starting with %j', async (...steps) => {
        univer.dispose();
        createDocumentFacade(createDocumentData('grouped-splits', {
            dataStream: 'ABCD\r\n',
            paragraphs: [{ startIndex: 4, paragraphId: 'para_source' }],
        }), false);
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        document.setWriteMode('suggest');
        get(UserManagerService).setCurrentUser({ userID: 'alice', name: 'Alice' });
        for (const [offset, text] of steps) expect(document.insertText(offset, text)).toBe(true);
        const before = document.save().body!;
        const paragraphs = before.paragraphs!;
        expect(paragraphs).toHaveLength(3);
        const changes = document.getAllTrackedChanges();
        expect(changes).toHaveLength(1);
        expect(changes[0].reject()).toBe(true);
        expect(document.getBody().dataStream).toBe('ABCD\r\n');
        expect(document.undo()).toBe(true);
        expect(document.getBody().paragraphs).toEqual(paragraphs);
        expect(document.redo()).toBe(true);
        expect(document.getBody().dataStream).toBe('ABCD\r\n');
        expect(document.undo()).toBe(true);
        expect(document.save().body?.paragraphs).toEqual(paragraphs);
        for (const { paragraphId } of paragraphs) {
            expect(document.getParagraph(paragraphId!)?.getId()).toBe(paragraphId);
        }
    });

    it('keeps the original paragraph addressable after undo, redo and rejection of a split', async () => {
        univer.dispose();
        createDocumentFacade(createDocumentData('redo-split', {
            dataStream: 'ABC\r\n',
            paragraphs: [{ startIndex: 3, paragraphId: 'para_source' }],
        }), false);
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(document.insertText(1, '\n', '', 'suggest')).toBe(true);
        const split = document.save().body?.paragraphs;
        expect(document.undo()).toBe(true);
        expect(document.getParagraph('para_source')?.getId()).toBe('para_source');
        expect(document.redo()).toBe(true);
        expect(document.getBody().paragraphs).toEqual(split);
        expect(document.getTrackedChanges()[0].reject()).toBe(true);
        expect(document.getBody().dataStream).toBe('ABC\r\n');
        expect(document.getParagraph('para_source')?.getId()).toBe('para_source');
    });

    it('restores the visible format baseline while a deletion holds the rest of the range', async () => {
        univer.dispose();
        createDocumentFacade(createDocumentData('format-over-deletion', {
            dataStream: 'ABC\r\n',
            paragraphs: [{ startIndex: 3, paragraphId: 'para_source' }],
            textRuns: [{ st: 0, ed: 3, ts: { fs: 12 } }],
        }), false);
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        document.setWriteMode('suggest');
        expect(document.getTextRange(0, 3).setTextStyle({ fs: 14 })).toBe(true);
        expect(document.getTextRange(2, 3).setText('')).toBe(true);
        expect(document.getTextRange(1, 2).setTextStyle({ fs: 16 })).toBe(true);
        const changes = document.getTrackedChanges();
        expect(changes).toHaveLength(3);
        for (const { revisionId } of changes) {
            const current = document.getTrackedChanges().find((item) => item.revisionId === revisionId);
            expect(current?.reject()).toBe(true);
        }
        expect(document.getBody().dataStream).toBe('ABC\r\n');
        for (let index = 0; index < 3; index++) {
            expect(document.getBody().textRuns?.find((run) => run.st <= index && index < run.ed)?.ts?.fs).toBe(12);
        }
    });

    it('keeps a legacy shape paragraph addressable after replaying a suggested split and acceptance', async () => {
        const data = createSimpleDocument('shape-split');
        const segment = 'textBox/box';
        data.drawings = { box: createDrawingData(data.id, 'box') };
        data.resources = [{
            name: 'DOC_SHAPE_PLUGIN',
            data: JSON.stringify([{ id: 'box', shapeType: 'rect', shapeData: { shapeText: { text: 'ABCD' } } }]),
        }];
        univer.dispose();
        createDocumentFacade(data, false);
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const mutations: string[] = [];
        const listener = get(ICommandService).onCommandExecuted(({ id, params }) => {
            if (id === RichTextEditingMutation.id) mutations.push(JSON.stringify(params));
        });
        expect(document.insertText(2, '\r', segment, 'suggest')).toBe(true);
        expect(document.getTrackedChanges(segment)[0].accept()).toBe(true);
        listener.dispose();
        const ids = document.getParagraphs(segment).map((paragraph) => paragraph.getId());
        expect(ids).toHaveLength(2);
        expect(mutations).toHaveLength(2);
        univer.dispose();
        createDocumentFacade(data, false);
        document.setReviewView('original');
        for (const params of mutations) {
            expect(get(ICommandService).syncExecuteCommand(
                RichTextEditingMutation.id,
                JSON.parse(params),
                { fromChangeset: true }
            )).toBeTruthy();
        }

        expect(document.getBody(segment).dataStream).toBe('AB\rCD\r\n');
        expect(document.getParagraphs(segment).map((paragraph) => paragraph.getId())).toEqual(ids);
        document.setReviewView('allMarkup');
        const permission = document.getParagraph(ids[0], segment)!.getPermission();
        await permission.setEditable(false);
        expect(document.insertText(1, '!', segment)).toBe(false);
        await permission.setEditable(true);
        expect(document.insertText(1, '!', segment)).toBe(true);
    });

    it('exposes document layout enums through univerAPI', () => {
        expect(univerAPI.Enum.DocumentFlavor).toBe(DocumentFlavor);
        expect(univerAPI.Enum.SectionType).toMatchObject({
            SECTION_TYPE_UNSPECIFIED: 0,
            CONTINUOUS: 1,
            NEXT_COLUMN: 2,
            NEXT_PAGE: 3,
            EVEN_PAGE: 4,
            ODD_PAGE: 5,
        });
        expect(univerAPI.Enum.ColumnSeparatorType.BETWEEN_EACH_COLUMN).toBe(ColumnSeparatorType.BETWEEN_EACH_COLUMN);
    });

    it.each([
        { flavor: DocumentFlavor.TRADITIONAL, traditional: true, modern: false },
        { flavor: DocumentFlavor.MODERN, traditional: false, modern: true },
        { flavor: DocumentFlavor.UNSPECIFIED, traditional: false, modern: false },
    ])('reports the exact $flavor document flavor', ({ flavor, traditional, modern }) => {
        univer.dispose();
        const data = createSimpleDocument(`flavor-${flavor}`);
        data.documentStyle = { ...data.documentStyle, documentFlavor: flavor };
        createDocumentFacade(data);

        expect(document.getDocumentFlavor()).toBe(flavor);
        expect(document.isTraditional()).toBe(traditional);
        expect(document.isModern()).toBe(modern);
    });

    afterEach(() => {
        univer.dispose();
    });

    it.each(['append', 'insert'])('restores the final paragraph after rejecting a suggested %s at the end', async (method) => {
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const before = document.save().body!;
        document.setWriteMode('suggest');
        const added = method === 'append'
            ? document.appendParagraph('Summary')
            : document.insertParagraph(document.getParagraphs().length, 'Summary');
        expect(added.getText()).toBe('Summary');
        expect(document.getReviewedText('original')).toBe(before.dataStream);
        const changes = document.getAllTrackedChanges();
        expect(changes.length).toBeGreaterThan(0);
        for (const change of changes) {
            expect(change.reject()).toBe(true);
        }
        expect(document.getAllTrackedChanges()).toHaveLength(0);
        expect(document.save().body?.dataStream).toBe(before.dataStream);
        expect(document.getParagraphs()).toHaveLength(1);
    });

    it.each([
        ['append', DocumentFlavor.MODERN],
        ['append', DocumentFlavor.TRADITIONAL],
        ['insert', DocumentFlavor.MODERN],
        ['insert', DocumentFlavor.TRADITIONAL],
    ] as const)(
        'keeps the original heading and paragraph handle after accepting %s in flavor %s',
        async (method, documentFlavor) => {
            const paragraphStyle = {
                headingId: 'intro',
                namedStyleType: NamedStyleType.HEADING_1,
                horizontalAlign: HorizontalAlign.CENTER,
            };
            const data = createDocumentData('append', {
                dataStream: 'Title\r\n',
                paragraphs: [{ startIndex: 5, paragraphId: 'original', paragraphStyle }],
            });
            data.documentStyle = { ...data.documentStyle, documentFlavor };
            univer.dispose();
            createDocumentFacade(data, false);
            await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
            await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
            const original = document.getParagraphs()[0];
            document.setWriteMode('suggest');
            const added = method === 'append'
                ? document.appendParagraph('Summary')
                : document.insertParagraph(document.getParagraphs().length, 'Summary');
            expect(added.getId()).not.toBe(original.getId());
            for (const change of document.getAllTrackedChanges()) expect(change.accept()).toBe(true);
            document.setWriteMode('direct');
            expect(original.appendText('!')).toBe(true);
            const saved = document.save();
            univer.dispose();
            createDocumentFacade(saved, false);
            expect(document.getParagraph('original')?.getText()).toBe('Title!');
            expect(document.getParagraph(added.getId())?.getText()).toBe('Summary');
            expect(document.getBody().paragraphs?.[0].paragraphStyle).toEqual(paragraphStyle);
            expect(document.getBody().paragraphs?.[1].paragraphStyle?.headingId).toBeUndefined();
        }
    );

    it('rejects consecutive appends even when the last paragraph mark is rejected before its text', async () => {
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const original = document.getBody();
        const id = original.paragraphs![0].paragraphId;
        const text = original.dataStream;
        document.setWriteMode('suggest');
        document.appendParagraph('Summary');
        document.appendParagraph('Next');
        expect(document.getReviewedText('original')).toBe(text);
        for (const change of [...document.getAllTrackedChanges()].reverse()) expect(change.reject()).toBe(true);
        expect(document.getBody().dataStream).toBe(text);
        expect(document.getParagraphs().map((p) => p.getId())).toEqual([id]);
    });

    it('edits document text through body and paragraph operations', () => {
        expect(document.insertText(6, 'Univer')).toBe(true);
        expect(document.save().body?.dataStream).toBe('Hello,Univer\r\n');

        univer.dispose();
        createDocumentFacade();
        expect(document.getParagraphs()[0].setText('HeDocso,')).toBe(true);
        expect(document.save().body?.dataStream).toBe('HeDocso,\r\n');

        univer.dispose();
        createDocumentFacade();
        expect(document.appendParagraph('Line 1').getText()).toBe('Line 1');
        expect(document.appendParagraph('Line 2').getText()).toBe('Line 2');
        expect(document.save().body?.dataStream).toBe('Hello,\rLine 1\rLine 2\r\n');
    });

    it.each(['DOC_WORD_STYLES_PLUGIN', 'DOC_NOTE_PLUGIN'])('preserves %s through editing, save and reopening', (name) => {
        univer.dispose();
        const data = createSimpleDocument('word-metadata');
        const resource = {
            name,
            data: JSON.stringify({ stylesXml: '<styles/>', coreProperties: { xml: '<core/>', sourceName: 'Imported' } }),
        };
        data.resources = [resource];
        createDocumentFacade(data);
        expect(document.insertText(0, 'Edited ')).toBe(true);
        const saved = document.save();
        expect(saved.resources?.find((item) => item.name === resource.name)).toEqual(resource);
        expect(saved.body?.dataStream).toContain('Edited ');
        univer.dispose();
        createDocumentFacade(saved);
        expect(document.save().resources?.find((item) => item.name === resource.name)).toEqual(resource);
    });

    it('reopens a themed run with its shared Word color definition', () => {
        univer.dispose();
        const data = createSimpleDocument('word-theme');
        const color = { th: ThemeColorType.ACCENT1, rgb: '#278452', themeRef: 'accent1' };
        const resource = {
            name: 'DOC_WORD_STYLES_PLUGIN',
            data: JSON.stringify({ textColors: { accent1: { name: 'accent1', rgb: color.rgb } } }),
        };
        data.resources = [resource];
        data.body!.textRuns = [{ st: 0, ed: 5, ts: { cl: color } }];
        createDocumentFacade(data);
        expect(document.insertText(7, 'Edited ')).toBe(true);
        const saved = document.save();
        univer.dispose();
        createDocumentFacade(saved);
        const reopened = document.save();
        expect(reopened.body?.textRuns?.[0].ts?.cl).toEqual(color);
        expect(reopened.resources?.filter((item) => item.name === resource.name)).toEqual([resource]);
    });

    it('includes current document resources in saved snapshots', () => {
        const resourceManagerService = get(IResourceManagerService);

        resourceManagerService.registerPluginResource({
            pluginName: 'DOC_TEST_RESOURCE_PLUGIN',
            businesses: [UniverInstanceType.UNIVER_DOC],
            onLoad: () => undefined,
            onUnLoad: () => undefined,
            toJson: () => '{"value":1}',
            parseJson: (bytes: string) => JSON.parse(bytes),
        });

        const resources = document.save().resources ?? [];
        expect(resources.filter((resource) => resource.name === 'DOC_TEST_RESOURCE_PLUGIN')).toEqual([
            {
                name: 'DOC_TEST_RESOURCE_PLUGIN',
                data: '{"value":1}',
            },
        ]);
    });

    it('exposes document identity and snapshot data from the active model', () => {
        expect(document.getId()).toBe('test');
        expect(document.getName()).toBe('');
        expect(document.getDocumentDataModel().getUnitId()).toBe('test');
        expect(document.save().body?.dataStream).toBe('Hello,\r\n');
    });

    it('filters shown revisions by author identity and type without altering the document or reviewed text', () => {
        univer.dispose();
        createDocumentFacade(createDocumentData('review-filter', {
            dataStream: 'AXZ\r\n',
            revisions: {
                a: { kind: 'delete', at: { offset: 1, bias: 'left' }, fragment: { dataStream: 'Y' }, author: { id: 'one', name: 'Lee' } },
                b: { kind: 'insert', spans: [{ start: 1, end: 2 }], author: { id: 'two', name: 'Lee' } },
            },
        }), false);
        const saved = document.save();
        const model = document.getDocumentDataModel();
        const review = get(DocReviewService);
        document.setReviewFilter({ author: 'two' });
        expect(document.getReviewFilter()).toEqual({ author: 'two' });
        expect(review.getVisibleChangeIds(model)).toEqual(['b']);
        document.setReviewFilter({ author: 'two', kind: 'delete' });
        expect(review.getVisibleChangeIds(model)).toEqual([]);
        document.setReviewFilter({ kind: 'delete' });
        expect(review.getVisibleChangeIds(model)).toEqual(['a']);
        expect(document.getTrackedChanges()).toHaveLength(2);
        expect(document.getReviewedText('original')).toBe('AYZ\r\n');
        expect(document.save()).toEqual(saved);
    });

    it('sets the document name and supports undo and redo', () => {
        expect(document.setName('Renamed document')).toBe(document);
        expect(document.getName()).toBe('Renamed document');

        expect(document.undo()).toBe(true);
        expect(document.getName()).toBe('');

        expect(document.redo()).toBe(true);
        expect(document.getName()).toBe('Renamed document');
    });

    it('runs undo and redo against the active document', () => {
        get(IUndoRedoService);

        expect(get(ICommandService).syncExecuteCommand(InsertTextCommand.id, {
            unitId: document.getId(),
            body: { dataStream: 'One' },
            range: { startOffset: 6, endOffset: 6, collapsed: true, segmentId: '' },
            segmentId: '',
        })).toBe(true);
        expect(document.save().body?.dataStream).toBe('Hello,One\r\n');

        expect(document.undo()).toBe(true);
        expect(document.save().body?.dataStream).toBe('Hello,\r\n');

        expect(document.redo()).toBe(true);
        expect(document.save().body?.dataStream).toBe('Hello,One\r\n');
    });

    it('preserves paragraph ids in saved snapshots and paragraph facades', () => {
        univer.dispose();
        createDocumentFacade(createSimpleDocument());

        const savedParagraphs = document.save().body?.paragraphs;
        const paragraph = document.getParagraphs()[0];

        expect(savedParagraphs?.map((item) => item.paragraphId)).toEqual(['para_alpha', 'para_beta', 'para_gamma']);
        expect(savedParagraphs?.map((item) => item.startIndex)).toEqual([5, 10, 16]);
        expect(paragraph.getId()).toBe('para_alpha');
        expect(paragraph.getText()).toBe('Alpha');
    });

    it('keeps caller-provided paragraph ids when creating paragraph facades', () => {
        univer.dispose();
        createDocumentFacade(createDocumentData('doc-with-ids', {
            dataStream: 'Legacy\r\n',
            paragraphs: [{ startIndex: 6, paragraphId: 'para_fixture_26' }],
            sectionBreaks: [{ sectionId: 'section_fixture_120', startIndex: 7 }],
        }));

        const paragraph = document.getParagraphs()[0];

        expect(paragraph.getId()).toBe('para_fixture_26');
        expect(document.save().body?.paragraphs?.[0].paragraphId).toBe('para_fixture_26');
    });

    it('preserves an editable empty paragraph when deleting past the end of an empty document', () => {
        univer.dispose();
        createDocumentFacade(createDocumentData('empty-doc', {
            dataStream: '\r\n',
            paragraphs: [{ startIndex: 0, paragraphId: 'para_empty' }],
            sectionBreaks: [{ sectionId: 'section_fixture_121', startIndex: 1 }],
        }));

        document.deleteRange({ startOffset: 0, endOffset: 5 });
        const paragraph = document.insertParagraph(0, 'Document title');
        expect(paragraph.appendText(' suffix')).toBe(true);

        expect(document.save().body?.dataStream).toBe('Document title suffix\r\r\n');
        expect(document.save().body?.paragraphs?.map((item) => item.startIndex)).toEqual([21, 22]);
        expect(document.getParagraphs()[0].getText()).toBe('Document title suffix');
    });

    it('deletes drawing references atomically without changing the interactive selection', async () => {
        univer.dispose();
        const data = createDocumentData('drawing-delete-doc', {
            dataStream: '\b\r\n',
            paragraphs: [{ startIndex: 1, paragraphId: 'para-drawing' }],
            customBlocks: [{ blockId: 'drawing-1', blockType: BlockType.DRAWING, startIndex: 0 }],
        });
        data.drawings = { 'drawing-1': createDrawingData('drawing-delete-doc', 'drawing-1') };
        data.drawingsOrder = ['drawing-1'];
        createDocumentFacade(data);
        get(IUndoRedoService);
        const replaceDocRanges = vi.spyOn(get(DocSelectionManagerService), 'replaceDocRanges');

        expect(document.deleteRange({ startOffset: 0, endOffset: 1 })).toBe(true);
        await Promise.resolve();
        expect(replaceDocRanges).not.toHaveBeenCalled();
        expect(document.save()).toMatchObject({
            body: { customBlocks: [] },
            drawings: {},
            drawingsOrder: [],
        });

        expect(document.undo()).toBe(true);
        expect(document.save()).toMatchObject({
            body: { customBlocks: [{ blockId: 'drawing-1', startIndex: 0 }] },
            drawings: { 'drawing-1': { drawingId: 'drawing-1' } },
            drawingsOrder: ['drawing-1'],
        });

        expect(document.redo()).toBe(true);
        expect(document.save()).toMatchObject({
            body: { customBlocks: [] },
            drawings: {},
            drawingsOrder: [],
        });
    });

    it('keeps the native drawing group when a separate live block still references a group member', async () => {
        univer.dispose();
        const data = createDocumentData('group-review', {
            dataStream: '\bA\b\r\n',
            customBlocks: [{ startIndex: 0, blockId: 'group', blockType: BlockType.DRAWING }, { startIndex: 2, blockId: 'child', blockType: BlockType.DRAWING }],
            paragraphs: [{ startIndex: 3, paragraphId: 'p1' }],
        });
        data.drawings = {
            group: { ...createDrawingData(data.id, 'group'), drawingType: DrawingTypeEnum.DRAWING_GROUP },
            child: { ...createDrawingData(data.id, 'child'), groupId: 'group' },
        };
        data.drawingsOrder = ['group'];
        createDocumentFacade(data, false);
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        document.setWriteMode('suggest');
        expect(document.deleteRange({ startOffset: 0, endOffset: 1 })).toBe(true);
        expect(document.getTrackedChanges()[0].accept()).toBe(true);
        expect(document.getBody().customBlocks).toMatchObject([{ blockId: 'child', startIndex: 1 }]);
        expect(document.save().drawings).toMatchObject({ group: { drawingId: 'group' }, child: { groupId: 'group' } });
        expect(document.save().drawingsOrder).toEqual(['group']);
    });

    it('retains a shared drawing until its final pending deletion is accepted', async () => {
        univer.dispose();
        const id = 'shared-drawing';
        const data = createDocumentData('review-drawing', {
            dataStream: '\bA\b\r\n',
            paragraphs: [{ startIndex: 3, paragraphId: 'para_drawing' }],
            sectionBreaks: [{ startIndex: 4, sectionId: 'section_drawing' }],
            customBlocks: [0, 2].map((startIndex) => ({ blockId: id, blockType: BlockType.DRAWING, startIndex })),
        });
        data.drawings = { [id]: createDrawingData(data.id, id) };
        data.drawingsOrder = [id];
        createDocumentFacade(data);
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        document.setWriteMode('suggest');
        expect(document.deleteRange({ startOffset: 0, endOffset: 1 })).toBe(true);
        const first = document.getTrackedChanges()[0];
        expect(document.save().drawingsOrder).toEqual([id]);
        expect(document.deleteRange({ startOffset: 1, endOffset: 2 })).toBe(true);
        expect(first.accept()).toBe(true);
        expect(document.save().drawings?.[id]).toBeDefined();
        expect(document.getTrackedChanges()[0].reject()).toBe(true);
        expect(document.getBody().customBlocks).toMatchObject([{ blockId: id, startIndex: 1 }]);
        expect(document.deleteRange({ startOffset: 1, endOffset: 2 })).toBe(true);
        expect(document.getTrackedChanges()[0].accept()).toBe(true);
        expect(document.save().drawings?.[id]).toBeUndefined();
        expect(document.save().drawingsOrder).toEqual([]);
    });

    it.each(['live', 'pending'])('retains a shared image while a text box has a %s reference', async (reference) => {
        univer.dispose();
        const marker = { startIndex: 0, blockType: BlockType.DRAWING, blockId: 'picture' };
        const deletion = {
            kind: 'delete' as const,
            author: { name: 'Reviewer' },
            at: { offset: 0, bias: 'left' as const },
            fragment: { dataStream: '\b', customBlocks: [marker] },
        };
        const data = createDocumentData('textbox-picture', {
            dataStream: '\b\r\n',
            customBlocks: [{ ...marker, blockId: 'box' }],
            revisions: { main: deletion },
        });
        data.drawings = {
            picture: { ...createDrawingData(data.id, 'picture'), drawingType: DrawingTypeEnum.DRAWING_IMAGE },
            box: {
                ...createDrawingData(data.id, 'box'),
                textBox: {
                    body: reference === 'live'
                        ? { dataStream: '\b\r\n', customBlocks: [marker] }
                        : { dataStream: '\r\n', revisions: { nested: deletion } },
                },
            },
        };
        data.drawingsOrder = ['picture', 'box'];
        createDocumentFacade(data);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(document.getTrackedChangeById('main')!.accept()).toBe(true);
        const saved = document.save();
        expect(saved.drawings?.picture).toBeDefined();

        univer.dispose();
        createDocumentFacade(saved);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        if (reference === 'live') {
            await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
            document.setWriteMode('suggest');
            expect(document.deleteRange({ startOffset: 0, endOffset: 1, segmentId: 'textBox/box' })).toBe(true);
        }
        const [last] = document.getTrackedChanges('textBox/box');
        expect(last.accept()).toBe(true);
        expect(document.save().drawingsOrder).toEqual(['box']);
        expect(document.save().drawings?.picture).toBeUndefined();
    });

    it('removes the shared contents of two text boxes only after the last box is removed', async () => {
        univer.dispose();
        const data = createDocumentData('copied-textboxes', {
            dataStream: '\b\b\r\n',
            customBlocks: ['left', 'right'].map((blockId, startIndex) => ({ blockId, startIndex, blockType: BlockType.DRAWING })),
        });
        const box = (id: string) => ({
            ...createDrawingData(data.id, id),
            textBox: { body: { dataStream: '\b\r\n', customBlocks: [{ blockId: 'picture', blockType: BlockType.DRAWING, startIndex: 0 }] } },
        });
        data.drawings = {
            left: box('left'),
            right: box('right'),
            picture: { ...createDrawingData(data.id, 'picture'), drawingType: DrawingTypeEnum.DRAWING_IMAGE },
        };
        data.drawingsOrder = ['left', 'right', 'picture'];
        createDocumentFacade(data);
        expect(document.deleteRange({ startOffset: 0, endOffset: 1 })).toBe(true);
        expect(document.save().drawingsOrder).toEqual(['right', 'picture']);
        expect(document.save().drawings?.picture).toBeDefined();

        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        document.setWriteMode('suggest');
        expect(document.deleteRange({ startOffset: 0, endOffset: 1 })).toBe(true);
        expect(document.getTrackedChanges()[0].accept()).toBe(true);
        expect(document.save().drawings).toEqual({});
        expect(document.save().drawingsOrder).toEqual([]);
    });

    it('deletes header drawing references in the header segment history', () => {
        univer.dispose();
        const data = createDocumentData('header-drawing-delete-doc', {
            dataStream: 'Body\r\n',
            paragraphs: [{ startIndex: 4, paragraphId: 'body-paragraph' }],
        });
        data.headers = {
            'header-drawing': {
                headerId: 'header-drawing',
                body: {
                    dataStream: '\b\r\n',
                    paragraphs: [{ startIndex: 1, paragraphId: 'header-paragraph' }],
                    customBlocks: [{ blockId: 'header-shape', blockType: BlockType.DRAWING, startIndex: 0 }],
                },
            },
        };
        data.drawings = { 'header-shape': createDrawingData(data.id, 'header-shape') };
        data.drawingsOrder = ['header-shape'];
        createDocumentFacade(data);
        get(IUndoRedoService);

        expect(document.deleteRange({ startOffset: 0, endOffset: 1, segmentId: 'header-drawing' })).toBe(true);
        expect(document.save()).toMatchObject({
            headers: { 'header-drawing': { body: { customBlocks: [] } } },
            drawings: {},
            drawingsOrder: [],
        });

        expect(document.undo()).toBe(true);
        expect(document.save()).toMatchObject({
            headers: {
                'header-drawing': {
                    body: { customBlocks: [{ blockId: 'header-shape', startIndex: 0 }] },
                },
            },
            drawings: { 'header-shape': { drawingId: 'header-shape' } },
            drawingsOrder: ['header-shape'],
        });

        expect(document.redo()).toBe(true);
        expect(document.save()).toMatchObject({
            headers: { 'header-drawing': { body: { customBlocks: [] } } },
            drawings: {},
            drawingsOrder: [],
        });
    });

    it('ensures header and footer segments independently', () => {
        univer.dispose();
        const documentData = createDocumentData('classic-doc', {
            dataStream: 'Hello,\r\n',
            paragraphs: [{ startIndex: 6, paragraphId: 'para_header_footer' }],
        });
        documentData.documentStyle = {
            ...documentData.documentStyle,
            documentFlavor: DocumentFlavor.TRADITIONAL,
        };
        createDocumentFacade(documentData);

        expect(document.setHeaderFooterOptions({ marginHeader: 36, marginFooter: 40 })).toBe(true);
        expect(document.getHeaderFooterOptions()).toMatchObject({ marginHeader: 36, marginFooter: 40 });

        const headerId = document.ensurePageHeader();
        let snapshot = document.save();

        expect(headerId).toEqual(expect.any(String));
        expect(snapshot.documentStyle?.defaultHeaderId).toBe(headerId);
        expect(snapshot.headers?.[headerId].body?.dataStream).toBe('\r\n');
        expect(snapshot.documentStyle?.defaultFooterId).toBeFalsy();
        expect(Object.keys(snapshot.footers ?? {})).toEqual([]);

        const footerId = document.ensurePageFooter();
        snapshot = document.save();

        expect(footerId).toEqual(expect.any(String));
        expect(footerId).not.toBe(headerId);
        expect(snapshot.documentStyle?.defaultHeaderId).toBe(headerId);
        expect(snapshot.documentStyle?.defaultFooterId).toBe(footerId);
        expect(snapshot.footers?.[footerId].body?.dataStream).toBe('\r\n');
    });

    it('reads and updates OOXML-compatible columns on traditional document sections', () => {
        univer.dispose();
        const data = createDocumentData('section-doc', {
            dataStream: 'One\r\nTwo\r\n',
            paragraphs: [
                { startIndex: 3, paragraphId: 'para-one' },
                { startIndex: 8, paragraphId: 'para-two' },
            ],
            sectionBreaks: [
                { sectionId: 'section_fixture_122', startIndex: 4, sectionType: SectionType.CONTINUOUS },
                { sectionId: 'section_fixture_123', startIndex: 9 },
            ],
        });
        data.documentStyle = {
            ...data.documentStyle,
            documentFlavor: DocumentFlavor.TRADITIONAL,
        };
        createDocumentFacade(data);

        expect(document.getSections()).toHaveLength(2);
        expect(document.getSectionAt(6)?.getIndex()).toBe(1);
        expect(document.getSectionAt(4)).toBeNull();
        expect(document.getSectionAt(5)?.getIndex()).toBe(1);
        const first = document.getSection(0)!;
        expect(first.getRange()).toEqual({ startOffset: 0, endOffset: 4, segmentId: '' });
        expect(first.setColumns(2, { gap: 20, separator: true })).toBe(true);
        expect(first.setSectionType(SectionType.CONTINUOUS)).toBe(true);
        expect(first.describe()).toMatchObject({
            columnCount: 2,
            columnSeparatorType: ColumnSeparatorType.BETWEEN_EACH_COLUMN,
            sectionType: SectionType.CONTINUOUS,
        });
        expect(first.getColumns()[0].paddingEnd).toBe(20);
        const headerId = first.ensureHeader();
        expect(document.save().body?.sectionBreaks?.[0].defaultHeaderId).toBe(headerId);
        expect(document.save().documentStyle.defaultHeaderId).toBeFalsy();
        expect(document.insertColumnBreak(2)).toBe(true);
        const body = document.save().body;
        expect(body?.dataStream[2]).toBe(DataStreamTreeTokenType.COLUMN_BREAK);
        expect(body?.customRanges).toContainEqual(expect.objectContaining({
            startIndex: 2,
            endIndex: 2,
            wholeEntity: true,
            properties: { breakType: 'column' },
        }));
    });

    it('rejects explicit columns that overflow the section content width', () => {
        univer.dispose();
        const data = createDocumentData('section-validation-doc', {
            dataStream: 'One\r\n',
            paragraphs: [{ startIndex: 3, paragraphId: 'para-section-validation' }],
            sectionBreaks: [{ sectionId: 'section_validation', startIndex: 4 }],
        });
        data.documentStyle = { ...data.documentStyle, documentFlavor: DocumentFlavor.TRADITIONAL };
        createDocumentFacade(data);
        const section = document.getSection(0)!;

        expect(() => section.setColumns(2, { gap: 20, widths: [300, 300] })).toThrow('exceed the available page content width');
        expect(() => section.setColumnProperties([
            { width: 300, paddingEnd: 20 },
            { width: 300, paddingEnd: 0 },
        ])).toThrow('exceed the available page content width');
    });

    it('updates per-section page setup through commands with undo and redo', () => {
        univer.dispose();
        const data = createDocumentData('section-page-setup-doc', {
            dataStream: 'One\r\n',
            paragraphs: [{ startIndex: 3, paragraphId: 'para-page-setup' }],
            sectionBreaks: [{ sectionId: 'section_page_setup', startIndex: 4 }],
        });
        data.documentStyle = { ...data.documentStyle, documentFlavor: DocumentFlavor.TRADITIONAL };
        createDocumentFacade(data);
        get(IUndoRedoService);

        const section = document.getSection(0)!;
        expect(() => section.setPageSetup({
            pageSize: { width: 100, height: 100 },
            marginLeft: 50,
            marginRight: 50,
        })).toThrow('must leave a positive content area');
        expect(() => section.setPageSetup({ marginTop: Number.NaN })).toThrow('must be finite');
        const pageSetup = {
            pageNumberStart: 3,
            pageSize: { width: 960, height: 720 },
            pageOrient: PageOrientType.LANDSCAPE,
            marginTop: 48,
            marginBottom: 56,
            marginLeft: 64,
            marginRight: 72,
        };

        expect(section.setPageSetup(pageSetup)).toBe(true);
        expect(section.getPageSetup()).toEqual(pageSetup);
        expect(section.getEffectivePageSetup()).toEqual({
            pageNumberStart: 3,
            pageSize: { width: 960, height: 720 },
            pageOrient: PageOrientType.LANDSCAPE,
            margins: {
                top: 48,
                bottom: 56,
                left: 64,
                right: 72,
            },
            contentSize: {
                width: 824,
                height: 616,
            },
        });
        expect(document.undo()).toBe(true);
        expect(section.getPageSetup()).toEqual({
            pageNumberStart: undefined,
            pageSize: undefined,
            pageOrient: undefined,
            marginTop: undefined,
            marginBottom: undefined,
            marginLeft: undefined,
            marginRight: undefined,
        });
        expect(document.redo()).toBe(true);
        expect(section.getPageSetup()).toEqual(pageSetup);
    });

    it.each([DocumentFlavor.MODERN, DocumentFlavor.UNSPECIFIED])(
        'keeps traditional section mutation unavailable for document flavor %s',
        (documentFlavor) => {
            univer.dispose();
            const data = createSimpleDocument(`unsupported-sections-${documentFlavor}`);
            data.documentStyle = { ...data.documentStyle, documentFlavor };
            createDocumentFacade(data);

            expect(document.getSections()).toEqual([]);
            expect(() => document.insertColumnBreak(0)).toThrow('Section column APIs are supported only in traditional documents');
            expect(() => document.insertSectionBreak(0)).toThrow('Section column APIs are supported only in traditional documents');
        }
    );

    it('keeps section facade identity stable when section order changes', () => {
        univer.dispose();
        const data = createDocumentData('stable-section-doc', {
            dataStream: 'One\r\nTwo\r\n',
            paragraphs: [
                { startIndex: 3, paragraphId: 'para-one' },
                { startIndex: 8, paragraphId: 'para-two' },
            ],
            sectionBreaks: [
                { sectionId: 'section_stable_one', startIndex: 4 },
                { sectionId: 'section_stable_two', startIndex: 9 },
            ],
        });
        data.documentStyle = { ...data.documentStyle, documentFlavor: DocumentFlavor.TRADITIONAL };
        createDocumentFacade(data);

        const originalFirst = document.getSection(0)!;
        const originalId = originalFirst.getId();
        const inserted = document.insertSectionBreak(0);

        expect(inserted).not.toBeNull();
        expect(originalFirst.getId()).toBe(originalId);
        expect(originalFirst.getIndex()).toBe(1);
        expect(originalFirst.getConfig().sectionId).toBe(originalId);
    });

    it('reads and changes header links through stable section ids', () => {
        univer.dispose();
        const data = createDocumentData('section-header-facade-doc', {
            dataStream: 'One\r\nTwo\r\n',
            paragraphs: [
                { startIndex: 3, paragraphId: 'para_header_one' },
                { startIndex: 8, paragraphId: 'para_header_two' },
            ],
            sectionBreaks: [
                { sectionId: 'section_header_one', startIndex: 4, defaultHeaderId: 'header-one' },
                { sectionId: 'section_header_two', startIndex: 9 },
            ],
        });
        data.documentStyle = { ...data.documentStyle, documentFlavor: DocumentFlavor.TRADITIONAL };
        data.headers = {
            'header-one': {
                headerId: 'header-one',
                body: {
                    dataStream: 'Shared\r\n',
                    paragraphs: [{ startIndex: 6, paragraphId: 'header_facade_para' }],
                    sectionBreaks: [{ startIndex: 7, sectionId: 'header_facade_section' }],
                },
            },
        };
        createDocumentFacade(data);
        const second = document.getSection(1)!;
        get(IUndoRedoService);

        expect(second.isHeaderLinkedToPrevious()).toBe(true);
        expect(second.getHeaderId()).toBe('header-one');
        expect(second.describe().headerFooter.defaultHeader).toEqual({
            segmentId: 'header-one',
            linkedToPrevious: true,
        });
        expect(second.setHeaderLinkedToPrevious(false)).toBe(true);
        expect(second.isHeaderLinkedToPrevious()).toBe(false);
        expect(second.getHeaderId()).not.toBe('header-one');
        expect(document.save().headers?.[second.getHeaderId()!].body?.dataStream).toBe('Shared\r\n');
        expect(document.undo()).toBe(true);
        expect(second.isHeaderLinkedToPrevious()).toBe(true);
        expect(second.getHeaderId()).toBe('header-one');
        expect(document.redo()).toBe(true);
        expect(second.isHeaderLinkedToPrevious()).toBe(false);
        expect(second.setHeaderLinkedToPrevious(true)).toBe(true);
        expect(second.isHeaderLinkedToPrevious()).toBe(true);
        expect(second.getHeaderId()).toBe('header-one');
    });

    it('rejects reads from a retained section facade after switching to modern mode', () => {
        univer.dispose();
        const data = createDocumentData('retained-section-doc', {
            dataStream: 'Alpha\r\n',
            paragraphs: [{ startIndex: 5, paragraphId: 'para_retained_section' }],
            sectionBreaks: [{ startIndex: 6, sectionId: 'section_retained' }],
        });
        data.documentStyle = { ...data.documentStyle, documentFlavor: DocumentFlavor.TRADITIONAL };
        createDocumentFacade(data);
        const section = document.getSection(0)!;

        document.getDocumentDataModel().updateDocumentStyle({
            ...document.getDocumentDataModel().getDocumentStyle(),
            documentFlavor: DocumentFlavor.MODERN,
        });

        expect(section.getId()).toBe('section_retained');
        expect(() => section.getConfig()).toThrow('Section column APIs are supported only in traditional documents');
        expect(() => section.getRange()).toThrow('Section column APIs are supported only in traditional documents');
    });

    it('does not expose table-cell section sentinels as document sections', () => {
        univer.dispose();
        const T = DataStreamTreeTokenType;
        const dataStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const data = createDocumentData('top-level-section-doc', {
            dataStream,
            paragraphs: [
                { startIndex: 3, paragraphId: 'para_cell' },
                { startIndex: 8, paragraphId: 'para_root' },
            ],
            sectionBreaks: [
                { startIndex: 4, sectionId: 'section_cell' },
                { startIndex: 9, sectionId: 'section_root' },
            ],
        });
        data.documentStyle = { ...data.documentStyle, documentFlavor: DocumentFlavor.TRADITIONAL };
        createDocumentFacade(data);

        expect(document.getSections().map((section) => section.getId())).toEqual(['section_root']);
        expect(document.getSection(0)?.getRange()).toEqual({ startOffset: 0, endOffset: 9, segmentId: '' });
    });

    it('inserts and removes traditional sections through stable ids', () => {
        univer.dispose();
        const data = createDocumentData('section-lifecycle-doc', {
            dataStream: 'Alpha\r\n',
            paragraphs: [{ startIndex: 5, paragraphId: 'para_alpha_section' }],
            sectionBreaks: [{ startIndex: 6, sectionId: 'section_root' }],
        });
        data.documentStyle = { ...data.documentStyle, documentFlavor: DocumentFlavor.TRADITIONAL };
        createDocumentFacade(data);

        const inserted = document.insertSectionBreak(6, { sectionType: SectionType.CONTINUOUS });
        expect(inserted?.getId()).toMatch(/^section_/u);
        expect(inserted?.getConfig().sectionType).toBe(SectionType.CONTINUOUS);
        expect(document.getSections()).toHaveLength(2);

        expect(inserted?.remove()).toBe(true);
        expect(document.getSections().map((section) => section.getId())).toEqual(['section_root']);
        expect(document.getSection(0)?.remove()).toBe(false);
    });

    it('atomically sets how the following section begins when inserting a section break', () => {
        univer.dispose();
        const data = createDocumentData('section-next-page-doc', {
            dataStream: 'Alpha\r\n',
            paragraphs: [{ startIndex: 5, paragraphId: 'para_alpha_section' }],
            sectionBreaks: [{ startIndex: 6, sectionId: 'section_root' }],
        });
        data.documentStyle = { ...data.documentStyle, documentFlavor: DocumentFlavor.TRADITIONAL };
        createDocumentFacade(data);
        get(IUndoRedoService);

        const inserted = document.insertSectionBreak(6, {
            sectionType: SectionType.CONTINUOUS,
            nextSectionType: SectionType.NEXT_PAGE,
        });

        expect(inserted?.getConfig().sectionType).toBe(SectionType.CONTINUOUS);
        expect(document.getSection(1)?.getId()).toBe('section_root');
        expect(document.getSection(1)?.getConfig().sectionType).toBe(SectionType.NEXT_PAGE);

        expect(document.undo()).toBe(true);
        expect(document.getSections().map((section) => section.getId())).toEqual(['section_root']);
        expect(document.getSection(0)?.getConfig().sectionType).toBeUndefined();

        expect(document.redo()).toBe(true);
        expect(document.getSections()).toHaveLength(2);
        expect(document.getSection(1)?.getConfig().sectionType).toBe(SectionType.NEXT_PAGE);
    });

    it('inserts a horizontal rule as a bordered paragraph', () => {
        univer.dispose();
        createDocumentFacade(createSimpleDocument());
        const offset = document.getBody().sectionBreaks![0].startIndex;

        const rule = document.insertHorizontalRule(offset);

        expect(rule).not.toBeNull();
        expect(rule?.getText()).toBe('');
        expect(rule?.getInfo().paragraph.paragraphStyle?.borderBottom).toMatchObject({
            padding: 5,
            width: 1,
            color: { rgb: '#CDD0D8' },
        });
        expect(rule?.getInfo().paragraph.paragraphStyle?.spaceBelow).toEqual({ v: 10 });
    });
});

describe('FDocument review and resource lifecycle', () => {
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

    function createMovedParagraph() {
        const author = { name: 'Alice' };
        const at = { offset: 0, bias: 'left' } as const;
        return createTestBed(createDocumentData('move-paragraph', {
            dataStream: 'B\rC\rA\r\n',
            paragraphs: [{ paragraphId: 'b', startIndex: 1 }, { paragraphId: 'c', startIndex: 3 }, { paragraphId: 'm', startIndex: 5 }],
            revisions: {
                end: { kind: 'insertParagraphMark', author, moveId: 'p', spans: [{ start: 5, end: 6 }] },
                mark: {
                    kind: 'deleteParagraphMark',
                    author,
                    moveId: 'p',
                    at,
                    order: 1,
                    fragment: { dataStream: '\r', paragraphs: [{ paragraphId: 'a', startIndex: 0 }] },
                },
                moved: { kind: 'insert', author, moveId: 'p', spans: [{ start: 4, end: 5 }] },
                a: { kind: 'delete', author, moveId: 'p', at, order: 0, fragment: { dataStream: 'A' } },
            },
        }));
    }

    it.each(['accept', 'reject'] as const)('keeps proposed run and paragraph styles reviewable after returning a move: %s', async (decision) => {
        const bed = createMovedParagraph();
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        doc.setWriteMode('suggest');
        expect(doc.getTextRange(4, 5).setTextStyle({ bl: 1 })).toBe(true);
        expect(doc.findParagraphByText('A')!.setStyle({ horizontalAlign: 2 })).toBe(true);
        doc.setWriteMode('direct');
        const formats = Object.entries(doc.getBody().revisions!).filter(([, rev]) => rev.kind === 'format');
        expect(formats).toHaveLength(2);
        expect(doc.getTrackedChangeById('end')!.reject()).toBe(true);
        expect(doc.getAllTrackedChanges()).toHaveLength(2);
        for (const [id] of formats) {
            expect(doc.getTrackedChangeById(id)![decision]()).toBe(true);
        }
        const body = doc.getBody();
        expect(body.paragraphs?.[0].paragraphId).toBe('a');
        expect(body.paragraphs?.[0].paragraphStyle?.horizontalAlign === 2).toBe(decision === 'accept');
        expect(!!body.textRuns?.some((run) => run.st === 0 && run.ed === 1 && run.ts?.bl)).toBe(decision === 'accept');
    });

    it.each(['a', 'mark', 'moved', 'end'])('returns formatted text with its original paragraph when rejecting %s', async (id) => {
        const bed = createMovedParagraph();
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(doc.getTextRange(4, 5).setTextStyle({ bl: 1 })).toBe(true);
        const before = doc.getTrackedChangeById(id)!;
        const style = { horizontalAlign: 2, spaceAbove: { v: 18 } };
        expect(doc.findParagraphByText('A')!.setStyle(style)).toBe(true);
        expect(() => before.reject()).toThrow('Refresh');
        expect(doc.getTrackedChangeById(id)!.reject()).toBe(true);
        expect(doc.getBody().dataStream).toBe('A\rB\rC\r\n');
        expect(doc.getBody().textRuns).toContainEqual(expect.objectContaining({ st: 0, ed: 1, ts: { bl: 1 } }));
        expect(doc.getBody().paragraphs?.map((p) => p.paragraphId)).toEqual(['a', 'b', 'c']);
        expect(doc.getBody().paragraphs?.[0].paragraphStyle).toMatchObject(style);
        expect(doc.undo()).toBe(true);
        expect(doc.getBody().paragraphs?.[2].paragraphStyle).toMatchObject(style);
        expect(doc.redo()).toBe(true);
        expect(doc.getBody().paragraphs?.[0]).toMatchObject({ paragraphId: 'a', paragraphStyle: style });
    });

    it.each([
        ['from', false],
        ['to', false],
        ['from', true],
        ['to', true],
    ] as const)('restores current formatting when rejecting %s with an interior edit: %s', async (id, split) => {
        const author = { name: 'Alice' };
        const bed = createTestBed(createDocumentData('move-format', {
            dataStream: 'left||ABCright\r\n',
            revisions: {
                from: { kind: 'delete', author, moveId: 'pair', at: { offset: 5, bias: 'left' }, fragment: { dataStream: 'ABC' } },
                to: { kind: 'insert', author, moveId: 'pair', spans: [{ start: 6, end: 9 }] },
            },
        }));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        if (split) {
            expect(doc.insertText(7, 'x', '', 'direct')).toBe(true);
        }
        const changes = doc.getAllTrackedChanges();
        expect(changes.map((item) => item.revisionId)).toEqual(['from', 'to']);
        expect(doc.getTextRange(split ? 8 : 6, split ? 10 : 9).setTextStyle({ bl: 1 })).toBe(true);
        const edited = doc.save();
        for (const change of changes) {
            expect(() => change.accept()).toThrow('Refresh');
            expect(() => change.reject()).toThrow('Refresh');
        }
        expect(doc.save()).toEqual(edited);
        const fresh = doc.getTrackedChangeById(id)!;
        expect(fresh.reject()).toBe(true);
        expect(doc.getBody().dataStream).toBe(split ? 'left|AxBC|right\r\n' : 'left|ABC|right\r\n');
        expect(doc.getBody().textRuns).toContainEqual(expect.objectContaining({ st: split ? 7 : 5, ed: split ? 9 : 8, ts: { bl: 1 } }));
        expect(doc.getAllTrackedChanges()).toHaveLength(0);
    });

    it('requires a fresh decision at both move endpoints after an edit inside the source', async () => {
        const author = { name: 'Alice' };
        const bed = createTestBed(createDocumentData('move-source', {
            dataStream: 'TDxSS!\r\n',
            revisions: {
                to: {
                    kind: 'insert',
                    moveId: 'pair',
                    author,
                    spans: [{ start: 0, end: 1 }],
                    moveRange: { start: 0, end: 3, children: [] },
                },
                from: {
                    kind: 'delete',
                    moveId: 'pair',
                    author,
                    at: { offset: 3, bias: 'right' },
                    fragment: { dataStream: 'old' },
                    moveRange: { start: 3, end: 5, children: [] },
                },
            },
        }));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const changes = doc.getAllTrackedChanges();
        expect(changes.map((item) => item.revisionId)).toEqual(['to', 'from']);
        expect(doc.insertText(4, 'PEER', '', 'direct')).toBe(true);
        const edited = doc.save();
        expect(edited.body?.dataStream).toBe('TDxSPEERS!\r\n');
        for (const change of changes) {
            expect(() => change.accept()).toThrow('Refresh');
            expect(() => change.reject()).toThrow('Refresh');
        }
        expect(doc.save()).toEqual(edited);
        const fresh = doc.getTrackedChangeById('to')!;
        expect(doc.insertText(edited.body!.dataStream.indexOf('!') + 1, 'OUT', '', 'direct')).toBe(true);
        expect(fresh.accept()).toBe(true);
        expect(doc.save().body?.dataStream).toBe('TDx!OUT\r\n');
    });

    it('navigates to the deletion anchor of a reviewed text box until restored', async () => {
        const data = createDocumentData('deleted-box', {
            paragraphs: [{ startIndex: 7, paragraphId: 'p1' }],
            dataStream: 'Alpha\bB\r\n',
            customBlocks: [{ startIndex: 5, blockId: 'box', blockType: BlockType.DRAWING }],
        });
        data.drawings = { box: {
            ...createDrawingData(data.id, 'box'),
            drawingType: DrawingTypeEnum.DRAWING_SHAPE,
            textBox: { body: {
                dataStream: 'X\r\n',
                revisions: { child: { kind: 'insert', author: { name: 'Alice' }, spans: [{ start: 0, end: 1 }] } },
            } },
        } };
        const bed = createTestBed(data);
        univer = bed.univer;
        const document = bed.univerAPI.getActiveDocument()!;
        const review = bed.get(DocReviewService);
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        document.setWriteMode('suggest');
        const live = { startOffset: 5, endOffset: 6, segmentId: '', collapsed: false };
        expect(review.getNavigationRange(bed.doc, 'child')).toEqual(live);
        expect(document.deleteRange({ startOffset: 5, endOffset: 6 })).toBe(true);
        const ids = review.getVisibleChangeIds(bed.doc);
        expect(ids).toContain('child');
        const host = document.getParagraph('p1')!.getPermission();
        await host.setEditable(false);
        expect(document.getTrackedChangeById('child')!.reject()).toBe(false);
        await host.setEditable(true);
        expect(review.getNavigationRange(bed.doc, 'child')).toEqual({ ...live, endOffset: 5, collapsed: true });
        expect(document.getTrackedChangeById(ids.find((id) => id !== 'child')!)!.reject()).toBe(true);
        expect(review.getNavigationRange(bed.doc, 'child')).toEqual(live);
    });

    it.each([
        ['reject', 'block'],
        ['accept', 'pending'],
        ['withdraw', 'range'],
        ['withdraw', 'shared'],
    ] as const)('checks the text box and its %s operation before releasing a %s note reference', async (operation, source) => {
        const author = { id: 'alice', name: 'Alice' };
        const anchor = { blockId: 'group', startIndex: 0 };
        const deleted = operation === 'accept';
        const shared = source === 'shared';
        const range = {
            startIndex: 0,
            endIndex: 0,
            rangeId: 'ref',
            rangeType: CustomRangeType.FOOTNOTE,
            properties: { noteId: 'footnote-1' },
        };
        const block = { blockId: 'marker', noteType: 'footnote' as const, noteId: '1', startIndex: 0 };
        const data = createDocumentData('box-note', {
            dataStream: deleted ? 'A\r\n' : '\bA\r\n',
            customBlocks: deleted ? [] : [anchor],
            revisions: { host: deleted
                ? { kind: 'delete', author, at: { offset: 0, bias: 'left' }, fragment: { dataStream: '\b', customBlocks: [anchor] } }
                : { kind: 'insert', author, spans: [{ start: 0, end: 1 }] } },
        });
        if (shared) {
            data.body!.dataStream = '\b\uFFFC\r\n';
            data.body!.customRanges = [{ ...range, startIndex: 1, endIndex: 1 }];
        }
        const body: IDocumentBody = { dataStream: '\b\r\n', paragraphs: [{ startIndex: 1, paragraphId: 'box-p' }] };
        if (source === 'pending') {
            body.dataStream = 'X\r\n';
            body.revisions = { marker: {
                kind: 'delete',
                author,
                at: { offset: 0, bias: 'left' },
                fragment: { dataStream: '\b', customBlocks: [block] },
            } };
        } else if (source === 'range') {
            body.dataStream = '\uFFFC\r\n';
            body.customRanges = [range];
        } else {
            body.customBlocks = [block];
        }
        data.drawings = {
            group: { ...createDrawingData(data.id, 'group'), drawingType: DrawingTypeEnum.DRAWING_GROUP },
            box: { ...createDrawingData(data.id, 'box'), groupId: 'group', textBox: { body } },
        };
        const noteId = 'footnote-1';
        data.notes = { [noteId]: { noteId, type: 'footnote', body: {
            dataStream: 'XYZ\r\n',
            paragraphs: [{ startIndex: 3, paragraphId: 'note-p' }],
            revisions: { child: { kind: 'insert', author: { name: 'Bob' }, spans: [{ start: 1, end: 2 }] } },
        } } };
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        const users = bed.get(UserManagerService);
        users.setCurrentUser({ ...users.getCurrentUser(), userID: author.id, name: author.name });
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        await doc.getPermission().setPoint(UnitAction.SuggestChanges, true);
        if (operation === 'withdraw') {
            doc.setWriteMode('suggest');
        }
        const remove = () => operation === 'withdraw'
            ? doc.deleteRange({ startOffset: 0, endOffset: 1 })
            : doc.getTrackedChangeById('host')![operation]();
        const box = doc.getParagraph('box-p', 'textBox/box')!.getPermission();
        await box.setEditable(false);
        expect(remove()).toBe(false);
        await box.setEditable(true);
        const note = doc.getParagraph('note-p', noteId)!.getPermission();
        await note.setEditable(false);
        if (!shared) {
            expect(remove()).toBe(false);
            await note.setEditable(true);
        }
        expect(remove()).toBe(true);
        const saved = doc.save();
        expect(saved.drawings?.box).toBeUndefined();
        if (shared) {
            expect(saved.notes?.[noteId].body.revisions?.child).toBeDefined();
            expect(saved.review?.decisions?.child).toBeUndefined();
        } else {
            expect(saved.notes?.[noteId]).toBeUndefined();
            expect(saved.review?.decisions?.child).toMatchObject({ segmentId: noteId, result: 'invalidated' });
        }
        expect(doc.undo()).toBe(true);
        expect(doc.getTrackedChangeById('child')).toBeDefined();
        expect(doc.redo()).toBe(true);
        expect(doc.save().notes).toEqual(saved.notes);
    });

    it('refreshes a text box decision when another author edits the note inside it', async () => {
        const data = createDocumentData('box-note-refresh', {
            dataStream: '\b\r\n',
            customBlocks: [{ blockId: 'box', startIndex: 0 }],
            revisions: { host: { kind: 'insert', author: { name: 'A' }, spans: [{ start: 0, end: 1 }] } },
        });
        data.drawings = { box: {
            ...createDrawingData(data.id, 'box'),
            textBox: { body: {
                dataStream: '\b\r\n',
                customBlocks: [{ blockId: 'mark', noteType: 'endnote', noteId: 'n', startIndex: 0 }],
            } },
        } };
        data.notes = { n: { type: 'endnote', noteId: 'n', body: { dataStream: 'Note\r\n' } } };
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const old = doc.getTrackedChangeById('host')!;
        expect(doc.insertText(1, '!', 'n', 'direct')).toBe(true);
        expect(() => old.reject()).toThrow('Refresh');
        expect(doc.save().notes?.n.body.dataStream).toBe('N!ote\r\n');
        expect(doc.getTrackedChangeById('host')!.reject()).toBe(true);
        expect(doc.save().notes?.n).toBeUndefined();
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

    it.each(['direct', 'suggest'] as const)('dispatches reproducible %s edits before executing the mutation', async (mode) => {
        const data = createDocumentData('prepared-text', { dataStream: 'Body\r\n' });
        const bed = createTestBed(structuredClone(data));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.SuggestChanges, true);
        bed.get(UserManagerService).setCurrentUser({ userID: 'alice', name: 'Alice' });
        doc.setWriteMode(mode);
        let sent = '';
        const commands = bed.get(ICommandService);
        const subscription = commands.beforeCommandExecuted(({ id, params }) => {
            if (id === RichTextEditingMutation.id) {
                sent = JSON.stringify(params);
            }
        });
        expect(doc.insertText(0, 'Z')).toBe(true);
        subscription.dispose();
        const edit = JSON.parse(sent);
        if (mode === 'suggest') {
            expect(edit.reviewSubmission).toMatchObject({ kind: 'suggest', operationId: expect.any(String), date: expect.any(String) });
        } else {
            expect(edit.writeMode).toBe('direct');
        }
        const saved = doc.save();
        bed.univerAPI.disposeUnit(data.id);
        const copy = bed.univerAPI.createDocument(data);
        await copy.getPermission().setPoint(UnitAction.SuggestChanges, true);
        copy.setWriteMode(mode === 'direct' ? 'suggest' : 'direct');
        if (mode === 'suggest') {
            const forged = JSON.parse(sent);
            forged.reviewSubmission.author.id = 'other';
            expect(() => commands.syncExecuteCommand(RichTextEditingMutation.id, forged)).toThrow('author');
            expect(copy.getBody().dataStream).toBe('Body\r\n');
        }
        expect(commands.syncExecuteCommand(RichTextEditingMutation.id, edit)).toBeTruthy();
        expect(edit.reviewSubmission).toEqual(JSON.parse(sent).reviewSubmission);
        expect(copy.save().body).toEqual(saved.body);
    });

    it('invalidates single and bulk review handles when a document reopens under the same ID', async () => {
        const bed = createTestBed(createDocumentData('reopened-revision', { dataStream: '\r\n' }));
        univer = bed.univer;
        const api = bed.univerAPI;
        const users = bed.get(UserManagerService);
        users.setCurrentUser({ ...users.getCurrentUser(), userID: 'writer', name: 'Writer' });
        const original = api.getActiveDocument()!;
        await original.getPermission().setPoint(UnitAction.SuggestChanges, true);
        original.setWriteMode('suggest');
        expect(original.insertText(0, 'Alpha')).toBe(true);
        const cards = original.getAllTrackedChanges();
        const id = cards[0].revisionId;
        const handle = original.getTrackedChangeById(id)!;
        const saved = original.save();
        api.disposeUnit(saved.id);
        const reopened = api.createDocument(saved);
        await reopened.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await reopened.getPermission().setPoint(UnitAction.ReviewChanges, true);
        reopened.setWriteMode('suggest');
        expect(reopened.getTextRange(1, 2).setText('')).toBe(true);
        const beforeReply = reopened.save();
        expect(() => original.replyToRevision(id, 'About Alpha')).toThrow('Refresh');
        expect(reopened.save()).toEqual(beforeReply);
        const messageId = reopened.replyToRevision(id, 'About Apha');
        expect(reopened.save().review?.replies?.[messageId]).toMatchObject({ revisionId: id, body: { dataStream: 'About Apha' } });
        expect(() => handle.reject()).toThrow('Refresh');
        expect(() => cards[0].accept()).toThrow('Refresh');
        const stale = [{ revisionId: id, success: false, error: expect.stringContaining('Refresh') }];
        expect(cards.acceptAll()).toEqual(stale);
        expect(cards.rejectAll()).toEqual(stale);
        expect(reopened.getBody().dataStream).toBe('Apha\r\n');
        expect(reopened.save().review?.decisions?.[id]).toBeUndefined();
        expect(reopened.getTrackedChangeById(id)!.accept()).toBe(true);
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

    it.each(['direct', 'group', 'nested', 'cycle'] as const)('inherits host protection for %s text boxes', async (host) => {
        const data = createDocumentData('box-host', {
            dataStream: 'A\b\r\n',
            paragraphs: [{ startIndex: 2, paragraphId: 'p1' }],
            customBlocks: [{ startIndex: 1, blockId: host === 'direct' ? 'child' : 'outer' }],
        });
        data.drawings = {
            child: {
                ...createDrawingData(data.id, 'child'),
                groupId: host === 'group' || host === 'cycle' ? 'outer' : undefined,
                textBox: { body: {
                    dataStream: 'XYZ\r\n',
                    revisions: { r: { kind: 'insert', author: { name: 'A' }, spans: [{ start: 1, end: 2 }] } },
                } },
            },
        };
        if (host !== 'direct') {
            data.drawings.outer = {
                ...createDrawingData(data.id, 'outer'),
                drawingType: host === 'nested' ? DrawingTypeEnum.DRAWING_SHAPE : DrawingTypeEnum.DRAWING_GROUP,
                groupId: host === 'cycle' ? 'child' : undefined,
                textBox: host === 'nested'
                    ? { body: {
                        dataStream: '\b\r\n',
                        paragraphs: [{ startIndex: 1, paragraphId: 'parent' }],
                        customBlocks: [{ startIndex: 0, blockId: 'child' }],
                    } }
                    : undefined,
            };
        }
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const permission = doc.getParagraph('p1')!.getPermission();
        const segment = 'textBox/child';
        if (host === 'nested') {
            const parent = doc.getParagraph('parent', 'textBox/outer')!.getPermission();
            await parent.setEditable(false);
            expect(doc.getAllTrackedChanges()[0].accept()).toBe(false);
            await parent.setEditable(true);
        }
        await permission.setEditable(false);
        expect(doc.getAllTrackedChanges()[0].reject()).toBe(false);
        expect(doc.getBody(segment).dataStream).toBe('XYZ\r\n');
        await permission.setEditable(true);
        expect(doc.getAllTrackedChanges()[0].reject()).toBe(true);
        await permission.setEditable(false);
        expect(doc.insertText(1, '!', segment, 'direct')).toBe(false);
        expect(doc.getBody(segment).dataStream).toBe('XZ\r\n');
        await permission.setEditable(true);
        expect(doc.insertText(1, '!', segment, 'direct')).toBe(true);
        expect(doc.getBody(segment).dataStream).toBe('X!Z\r\n');
    });

    it('requires every enclosing object when a group is anchored inside a text box in a table', async () => {
        const data = createDocumentData('group-in-table', {
            dataStream: 'A\b\r\n',
            paragraphs: [{ startIndex: 2, paragraphId: 'p1' }],
            sectionBreaks: [{ startIndex: 3, sectionId: 'sec' }],
            tables: [{ startIndex: 0, endIndex: 2, tableId: 't' }],
            customBlocks: [{ startIndex: 1, blockId: 'outer' }],
        });
        data.drawings = {
            outer: {
                ...createDrawingData(data.id, 'outer'),
                textBox: { body: { dataStream: '\b\r\n', customBlocks: [{ startIndex: 0, blockId: 'group' }] } },
            },
            group: { ...createDrawingData(data.id, 'group'), drawingType: DrawingTypeEnum.DRAWING_GROUP },
            child: {
                ...createDrawingData(data.id, 'child'),
                groupId: 'group',
                textBox: { body: {
                    dataStream: 'XYZ\r\n',
                    revisions: { r: { kind: 'insert', author: { name: 'A' }, spans: [{ start: 1, end: 2 }] } },
                } },
            },
        };
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        const permissions = bed.get(IPermissionService);
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        for (const id of [
            getDocumentEntityPermissionObjectId('textBox/outer', 'drawing', 'group'),
            getDocumentEntityPermissionObjectId('', 'drawing', 'outer'),
            getDocumentEntityPermissionObjectId('', 'table', 't'),
            getDocumentSectionPermissionObjectId('', 'sec'),
        ]) {
            setDocumentPermissionValue(permissions, data.id, id, UnitAction.Edit, false);
            expect(doc.getAllTrackedChanges()[0].accept(), id).toBe(false);
            setDocumentPermissionValue(permissions, data.id, id, UnitAction.Edit, true);
        }
        expect(doc.getAllTrackedChanges()[0].accept()).toBe(true);
    });

    it.each([
        ['footnote', 'block'],
        ['endnote', 'prefixed'],
        ['footnote', 'mixed'],
        ['endnote', 'ranges'],
    ] as const)('checks %s note reference protection for %s on decision and replay', async (type, source) => {
        const noteId = source === 'prefixed' ? 'endnote-n' : 'n';
        const rangeType = type === 'footnote' ? CustomRangeType.FOOTNOTE : CustomRangeType.ENDNOTE;
        const range = { rangeType, properties: { noteId } };
        const data = createDocumentData('note-host', {
            dataStream: 'A\uFFFC\rB\uFFFC\r\n',
            paragraphs: [{ startIndex: 2, paragraphId: 'p1' }, { startIndex: 5, paragraphId: 'p2' }],
            customBlocks: source === 'ranges' ? [] : [{ startIndex: 1, blockId: 'marker', noteType: type, noteId: 'n' }],
            customRanges: source === 'ranges' || source === 'mixed'
                ? [{ ...range, startIndex: 4, endIndex: 4, rangeId: 'second' }]
                : [],
        });
        if (source === 'ranges') {
            data.body!.customRanges!.unshift({ ...range, startIndex: 1, endIndex: 1, rangeId: 'first' });
        }
        data.notes = { [noteId]: { type, noteId, body: {
            dataStream: 'XYZ\r\n',
            revisions: { r: { kind: 'insert', author: { name: 'A' }, spans: [{ start: 1, end: 2 }] } },
        } } };
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const permission = doc.getParagraph('p1')!.getPermission();
        await permission.setEditable(false);
        expect(doc.getAllTrackedChanges()[0].reject()).toBe(false);
        expect(doc.getAllTrackedChanges()[0].accept()).toBe(false);
        expect(doc.getBody(noteId).dataStream).toBe('XYZ\r\n');
        await permission.setEditable(true);
        expect(doc.getAllTrackedChanges()[0].reject()).toBe(true);
        await permission.setEditable(false);
        doc.undo();
        expect(doc.getBody(noteId).dataStream).toBe('XZ\r\n');
        await permission.setEditable(true);
        expect(doc.undo()).toBe(true);
        expect(doc.getBody(noteId).dataStream).toBe('XYZ\r\n');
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
        expect(doc.setWriteMode(DocumentWriteMode.SUGGEST)
            .setReviewView(testBed.univerAPI.Enum.DocumentReviewView.CURRENT)
            .setReviewFilter({})).toBe(doc);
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

    function referencedNote(rangeType = CustomRangeType.FOOTNOTE) {
        const data = createDocumentData('review-note', {
            dataStream: 'A\uFFFCB\r\n',
            paragraphs: [{ startIndex: 3, paragraphId: 'p' }],
            sectionBreaks: [{ startIndex: 4, sectionId: 's' }],
            customRanges: [{ rangeId: 'ref', rangeType, startIndex: 1, endIndex: 1, wholeEntity: true, properties: { noteId: 'note' } }],
        });
        data.notes = { note: { noteId: 'note', type: rangeType === CustomRangeType.FOOTNOTE ? 'footnote' : 'endnote', body: {
            dataStream: 'Note\r\n',
            paragraphs: [{ startIndex: 4, paragraphId: 'np' }],
            sectionBreaks: [{ startIndex: 5, sectionId: 'ns' }],
        } } };
        return data;
    }

    it.each([CustomRangeType.FOOTNOTE, CustomRangeType.ENDNOTE])('protects pending changes at the final reference (%s)', async (type) => {
        const bed = createTestBed(referencedNote(type));
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        const users = bed.get(UserManagerService);
        users.setCurrentUser({ ...users.getCurrentUser(), userID: 'alice', name: 'Alice' });
        await doc.getPermission().setPoint(UnitAction.SuggestChanges, true);
        expect(doc.insertText(1, 'PEER', 'note', 'suggest')).toBe(true);
        const id = doc.getTrackedChanges('note')[0].revisionId;
        expect(doc.replyToRevision(id, 'Keep', { segmentId: 'note' })).toBeTruthy();
        users.setCurrentUser({ ...users.getCurrentUser(), userID: 'bob', name: 'Bob' });
        await doc.getPermission().setPoint(UnitAction.Edit, true);
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, false);
        doc.setWriteMode('direct');
        const before = doc.save();
        bed.get(IUndoRedoService).clearUndoRedo(before.id);
        expect(doc.deleteRange({ startOffset: 1, endOffset: 2 })).toBe(false);
        for (const direction of [DeleteDirection.LEFT, DeleteDirection.RIGHT]) {
            const offset = direction === DeleteDirection.LEFT ? 2 : 1;
            expect(bed.get(ICommandService).syncExecuteCommand(DeleteTextCommand.id, {
                unitId: before.id,
                direction,
                range: { startOffset: offset, endOffset: offset, collapsed: true },
            })).toBe(false);
        }
        expect(doc.undo()).toBe(false);
        expect(doc.save()).toEqual(before);
    });

    it.each([CustomRangeType.FOOTNOTE, CustomRangeType.ENDNOTE])('only cleans up an unreviewed note at its last reference (%s)', (type) => {
        const data = referencedNote(type);
        const body = data.body!;
        const ref = body.customRanges![0];
        body.dataStream = 'A\uFFFC\uFFFC\r\n';
        body.customRanges!.push({ ...ref, rangeId: 'second', startIndex: 2, endIndex: 2 });
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        const range = { startOffset: 1, endOffset: 2 };
        expect(doc.deleteRange(range)).toBe(true);
        expect(doc.save().notes?.note.body.dataStream).toBe('Note\r\n');
        expect(doc.deleteRange(range)).toBe(true);
        expect(doc.save().notes?.note).toBeUndefined();
        expect(doc.undo()).toBe(true);
        expect(doc.save().notes?.note.body.dataStream).toBe('Note\r\n');
    });

    it('restores the note body and its reference after rejecting a deletion of the final reference', async () => {
        const data = referencedNote();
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

    it.each([
        ['live', 'accept'],
        ['pending', 'accept'],
        ['live', 'reject'],
        ['pending', 'reject'],
    ] as const)('retains a %s text-box note reference on %s', async (mode, decision) => {
        const author = { name: 'Amy' };
        const ref = {
            rangeId: 'ref',
            startIndex: 0,
            endIndex: 0,
            wholeEntity: true,
            rangeType: CustomRangeType.FOOTNOTE,
            properties: { noteId: 'footnote-1' },
        };
        const data = createDocumentData('shared-box-note', {
            dataStream: decision === 'reject' ? '\uFFFC\b\r\n' : 'A\b\r\n',
            customBlocks: [{ blockId: 'root', startIndex: 1 }],
            customRanges: decision === 'reject' ? [ref] : [],
            revisions: decision === 'reject'
                ? {
                    added: { kind: 'insert', author, spans: [{ start: 0, end: 1 }] },
                }
                : {
                    removed: { kind: 'delete', author, at: { offset: 1, bias: 'left' }, fragment: {
                        dataStream: '\uFFFC',
                        customRanges: [{ ...ref, rangeId: 'old' }],
                    } },
                },
        });
        const block = { blockId: 'marker', noteType: 'footnote' as const, noteId: '1', startIndex: 0 };
        const body: IDocumentBody = mode === 'live'
            ? { dataStream: '\b\r\n', customBlocks: [block] }
            : { dataStream: 'X\r\n', revisions: { another: {
                kind: 'delete',
                author,
                at: { offset: 0, bias: 'left' },
                fragment: { dataStream: '\b', customBlocks: [block] },
            } } };
        data.notes = { 'footnote-1': { type: 'footnote', noteId: 'footnote-1', body: { dataStream: 'Keep\r\n' } } };
        data.drawings = { root: { ...createDrawingData(data.id, 'root'), textBox: { body } } };
        data.drawingsOrder = ['root'];
        const bed = createTestBed(data);
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(doc.getTrackedChanges()[0][decision]()).toBe(true);
        expect(doc.save().notes?.['footnote-1'].body.dataStream).toBe('Keep\r\n');
    });
});

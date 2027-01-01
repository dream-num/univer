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

import { Injector } from '@wendellhu/redi';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IDocumentBody } from '../../../types/interfaces/i-document-data';
import { UpdateDocsAttributeType } from '../../../shared/command-enum';
import { Tools } from '../../../shared/tools';
import { CustomRangeType, DocStyleType, DocumentFlavor } from '../../../types/interfaces/i-document-data';
import { DocumentDataModel } from '../document-data-model';
import { JSONX } from '../json-x/json-x';
import { validateDocumentStructure } from '../text-x/structure-validator';
import { TextX } from '../text-x/text-x';
import { getRichTextEditPath } from '../text-x/utils';

let testInjector: Injector;
beforeEach(() => {
    testInjector = new Injector();
});
afterEach(() => testInjector.dispose());

function body(text: string): IDocumentBody {
    return {
        dataStream: `${text}\r\n`,
        customBlocks: [],
        customRanges: [],
        customDecorations: [],
        paragraphs: [{ startIndex: text.length, paragraphId: 'paragraph' }],
        sectionBreaks: [{ startIndex: text.length + 1, sectionId: 'section' }],
    };
}

function createDocument(): DocumentDataModel {
    return testInjector.createInstance(DocumentDataModel, {
        id: 'doc',
        body: {
            ...body('A\uFFFCB'),
            customRanges: [{ startIndex: 1, endIndex: 1, rangeId: 'ref', rangeType: CustomRangeType.FOOTNOTE, wholeEntity: true, properties: { noteId: 'note' } }],
        },
        notes: { note: { type: 'footnote' as const, noteId: 'note', body: body('Explanation') } },
        noteSettings: { footnote: { position: 'pageBottom', restart: 'eachSect', numberFormat: 'lowerRoman', startNumber: 3 } },
    });
}

describe('public document metadata', () => {
    it.each([UpdateDocsAttributeType.COVER, UpdateDocsAttributeType.REPLACE])('preserves imported section identity during property edits and peer replay (%s)', (coverType) => {
        const data = { id: 'legacy-sections', body: body('Body') };
        data.body.sectionBreaks![0].sectionId = 'legacy-section';
        const document = testInjector.createInstance(DocumentDataModel, Tools.deepClone(data));
        const peer = testInjector.createInstance(DocumentDataModel, Tools.deepClone(data));
        const text = new TextX().retain(5).retain(1, {
            dataStream: '',
            sectionBreaks: [{ startIndex: 0, sectionId: 'legacy-section', columnProperties: [{ width: 100, paddingEnd: 0 }] }],
        }, coverType);
        const actions = JSONX.getInstance().editOp(text.serialize(), ['body']);
        document.apply(actions);
        peer.apply(Tools.deepClone(actions));
        expect(document.getBody()?.sectionBreaks?.[0].sectionId).toBe('legacy-section');
        expect(document.getSnapshot()).toEqual(peer.getSnapshot());
    });

    it.each(['headers', 'footers', 'notes'] as const)('keeps pending %s creation actions immutable after segment typing', (collection) => {
        const document = testInjector.createInstance(DocumentDataModel, {
            id: 'pending-segment',
            body: body('Body'),
            [collection]: {},
        });
        const segment = collection === 'notes'
            ? { noteId: 'segment', type: 'footnote', body: body('') }
            : { [collection === 'headers' ? 'headerId' : 'footerId']: 'segment', body: body('') };
        const creation = JSONX.getInstance().insertOp([collection, 'segment'], segment);
        const pending = Tools.deepClone(creation);
        document.apply(creation);
        document.apply(JSONX.getInstance().editOp(new TextX().insert(6, { dataStream: 'Header' }).serialize(), [collection, 'segment', 'body']));
        expect(document.getSnapshot()[collection]?.segment.body?.dataStream).toBe('Header\r\n');
        expect(creation).toEqual(pending);
    });

    it.each([DocumentFlavor.MODERN, DocumentFlavor.TRADITIONAL])('persists named aliases and typed properties through edits, undo and reload (%s)', (documentFlavor) => {
        const document = testInjector.createInstance(DocumentDataModel, {
            id: 'metadata',
            body: body('Text'),
            documentStyle: { documentFlavor },
            styles: { DOCXHeading: { name: 'Heading', aliases: ['Original'], type: DocStyleType.paragraph } },
            customProperties: {
                DOCXDOCID: { type: 'string', value: 'Block DocID' },
                Count: { type: 'integer', value: 3 },
                Ratio: { type: 'number', value: 1.25 },
                Converted: { type: 'boolean', value: false },
                Prepared: { type: 'date', value: '2024-10-23T12:34:56Z' },
            },
        });
        const before = structuredClone(document.getSnapshot());
        const jsonX = JSONX.getInstance();
        try {
            const propertyEdit = jsonX.replaceOp(['customProperties', 'DOCXDOCID', 'value'], 'Block DocID', 'Edited & metadata');
            const propertyUndo = JSONX.invertWithDoc(propertyEdit, before);
            document.apply(propertyEdit);
            const aliasEdit = jsonX.replaceOp(['styles', 'DOCXHeading', 'aliases'], ['Original'], ['Edited']);
            const aliasUndo = JSONX.invertWithDoc(aliasEdit, document.getSnapshot());
            document.apply(aliasEdit);
            const restored = testInjector.createInstance(DocumentDataModel, JSON.parse(JSON.stringify(document.getSnapshot())));
            try {
                expect(restored.getSnapshot().customProperties).toEqual({
                    ...before.customProperties,
                    DOCXDOCID: { type: 'string', value: 'Edited & metadata' },
                });
                expect(restored.getSnapshot().styles?.DOCXHeading.aliases).toEqual(['Edited']);
                expect(restored.getBody()).toEqual(before.body);
            } finally {
                restored.dispose();
            }
            document.apply(aliasUndo);
            document.apply(propertyUndo);
            expect(document.getSnapshot()).toEqual(before);
        } finally {
            document.dispose();
        }
    });
});

describe('document footnote segments', () => {
    it('inherits shared document styles in headers and footers without duplicating persisted definitions', () => {
        const document = testInjector.createInstance(DocumentDataModel, {
            id: 'doc',
            body: body('Body'),
            documentStyle: { textStyle: { ff: 'Calibri', fs: 11 } },
            styles: { Story: { name: 'Story', type: DocStyleType.paragraph, textStyle: { fs: 9 } } },
            headers: { header: { headerId: 'header', body: body('Header') } },
            footers: { footer: { footerId: 'footer', body: body('Footer') } },
        });
        try {
            for (const model of [document.headerModelMap.get('header'), document.footerModelMap.get('footer')]) {
                expect(model?.getSnapshot().styles?.Story.textStyle?.fs).toBe(9);
                expect(model?.getDocumentStyle().textStyle).toMatchObject({ ff: 'Calibri', fs: 11 });
            }
            expect(Object.keys(document.getSnapshot().headers!.header)).toEqual(['headerId', 'body']);
            expect(Object.keys(document.getSnapshot().footers!.footer)).toEqual(['footerId', 'body']);
        } finally {
            document.dispose();
        }
    });

    it('inherits document styles and refreshes them without persisting duplicate styles in each note', () => {
        const document = createDocument();
        const jsonX = JSONX.getInstance();
        try {
            document.apply(jsonX.insertOp(['styles'], { FootnoteText: { name: 'Footnote Text', type: DocStyleType.paragraph, textStyle: { fs: 10 } } }));
            const note = document.noteModelMap.get('note');
            expect(note?.getSnapshot().styles?.FootnoteText.textStyle?.fs).toBe(10);
            document.apply(jsonX.replaceOp(['styles', 'FootnoteText', 'textStyle', 'fs'], 10, 12));
            expect(document.noteModelMap.get('note')).not.toBe(note);
            expect(document.noteModelMap.get('note')?.getSnapshot().styles?.FootnoteText.textStyle?.fs).toBe(12);
            document.updateDocumentStyle({ textStyle: { fs: 14 }, marginLeft: 40 });
            expect(document.noteModelMap.get('note')?.getDocumentStyle()).toMatchObject({
                textStyle: { fs: 14 },
                marginLeft: 40,
            });
            expect(Object.keys(document.getSnapshot().notes!.note)).toEqual(['type', 'noteId', 'body']);
        } finally {
            document.dispose();
        }
    });

    it('edits note text through the rich-text path and restores it through undo', () => {
        const document = createDocument();
        const before = structuredClone(document.getSnapshot());
        const path = getRichTextEditPath(document, 'note');
        const edit = JSONX.getInstance().editOp(new TextX().insert(4, { dataStream: 'New ' }).serialize(), path);
        const undo = JSONX.invertWithDoc(edit, before);
        document.apply(edit);
        expect(document.getSelfOrHeaderFooterModel('note')?.getBody()?.dataStream).toBe('New Explanation\r\n');
        expect(document.getBody()).toEqual(before.body);
        document.apply(undo);
        expect(document.getSnapshot()).toEqual(before);
        expect(document.getSelfOrHeaderFooterModel('note')?.getBody()?.dataStream).toBe('Explanation\r\n');
        document.dispose();
    });

    it('preserves the note identity when text before its reference is edited', () => {
        const document = createDocument();
        const edit = JSONX.getInstance().editOp(new TextX().insert(2, { dataStream: '前文' }).serialize(), ['body']);
        document.apply(edit);
        expect(document.getBody()?.customRanges?.[0]).toMatchObject({ startIndex: 3, endIndex: 3, properties: { noteId: 'note' } });
        const restored = testInjector.createInstance(DocumentDataModel, document.getSnapshot());
        expect(restored.getSelfOrHeaderFooterModel('note')?.getBody()).toEqual(document.getSnapshot().notes?.note.body);
        expect(restored.getSnapshot().noteSettings?.footnote).toEqual(document.getSnapshot().noteSettings?.footnote);
        expect(validateDocumentStructure(restored.getSnapshot())).toEqual([]);
        restored.dispose();
        document.dispose();
    });

    it('keeps unrelated note models when one note is edited', () => {
        const document = createDocument();
        const jsonX = JSONX.getInstance();
        document.apply(jsonX.insertOp(['notes', 'other'], { type: 'footnote' as const, noteId: 'other', body: body('Other explanation') }));
        const other = document.noteModelMap.get('other');
        const edit = jsonX.editOp(new TextX().insert(4, { dataStream: 'New ' }).serialize(), ['notes', 'note', 'body']);
        document.apply(edit);
        expect(document.noteModelMap.get('other')).toBe(other);
        expect(document.noteModelMap.get('note')?.getBody()?.dataStream).toBe('New Explanation\r\n');
        document.dispose();
    });

    it('removes a disposed note segment from the model after a persisted deletion', () => {
        const document = createDocument();
        const edit = JSONX.getInstance().removeOp(['notes', 'note'], document.getSnapshot().notes?.note);
        document.apply(edit);
        expect(document.getSelfOrHeaderFooterModel('note')).toBeNull();
        expect(validateDocumentStructure(document.getSnapshot()).map((issue) => issue.code)).toContain('missing-note');
        document.dispose();
    });

    it('synchronizes and disposes only affected header models on single-root JSONX actions (S0d)', () => {
        const document = createDocument();
        const jsonX = JSONX.getInstance();
        document.apply(jsonX.replaceOp(['headers'], document.getSnapshot().headers, {
            h1: { headerId: 'h1', body: body('Header 1') },
            h2: { headerId: 'h2', body: body('Header 2') },
        }));
        const firstModel = document.headerModelMap.get('h1');
        const secondModel = document.headerModelMap.get('h2');
        expect(firstModel?.getBody()?.dataStream).toBe('Header 1\r\n');
        expect(secondModel?.getBody()?.dataStream).toBe('Header 2\r\n');

        // Single-root insert of a new header h3 should not replace unrelated h1/h2 models.
        document.apply(jsonX.insertOp(['headers', 'h3'], { headerId: 'h3', body: body('Header 3') }));
        expect(document.headerModelMap.get('h1')).toBe(firstModel);
        expect(document.headerModelMap.get('h2')).toBe(secondModel);
        expect(document.headerModelMap.get('h3')?.getBody()?.dataStream).toBe('Header 3\r\n');

        // Single-root removal of h1 removes and disposes h1 while keeping h2 and h3 intact.
        document.apply(jsonX.removeOp(['headers', 'h1'], document.getSnapshot().headers?.h1));
        expect(document.headerModelMap.get('h1')).toBeUndefined();
        expect(document.headerModelMap.get('h2')).toBe(secondModel);
        expect(document.headerModelMap.get('h3')?.getBody()?.dataStream).toBe('Header 3\r\n');
        document.dispose();
    });
});

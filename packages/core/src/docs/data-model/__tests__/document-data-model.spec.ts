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
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import type { IDocDrawingBase, IDocumentBody, IDocumentData } from '../../../types/interfaces/i-document-data';
import { UpdateDocsAttributeType } from '../../../shared/command-enum';
import { Tools } from '../../../shared/tools';
import {
    CustomRangeType,
    DocStyleType,
    DocumentFlavor,
    PositionedObjectLayoutType,
} from '../../../types/interfaces/i-document-data';
import { DrawingTypeEnum } from '../../../types/interfaces/i-drawing';
import { DocumentDataModel } from '../document-data-model';
import { getDrawingTextSegmentId } from '../drawing-text';
import { JSONX } from '../json-x/json-x';
import { TextXActionType } from '../text-x/action-types';
import { buildDocumentRevisionDecision, trackDocumentTextActions } from '../text-x/document-revision';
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

describe('legacy drawing text', () => {
    function drawing(id: string, drawingType = DrawingTypeEnum.DRAWING_SHAPE): IDocDrawingBase {
        return {
            drawingId: id,
            drawingType,
            unitId: 'doc',
            subUnitId: 'doc',
            layoutType: PositionedObjectLayoutType.INLINE,
            docTransform: { size: { width: 100, height: 50 }, angle: 0, positionH: { relativeFrom: 0, posOffset: 0 }, positionV: { relativeFrom: 0, posOffset: 0 } },
        };
    }

    function load(data: Partial<IDocumentData>) {
        const model = testInjector.createInstance(DocumentDataModel, structuredClone(data));
        onTestFinished(() => model.dispose());
        return model;
    }

    const resource = (shapes: unknown[]) => [{ name: 'DOC_SHAPE_PLUGIN', data: JSON.stringify(shapes) }];

    it('restores mixed line endings and formatting at the same UTF-16 offsets on two replicas', () => {
        const source = { id: 'doc', body: body('Main'), drawings: { box: drawing('box') }, resources: resource([
            { id: 'box', shapeType: 'rect', shapeData: { shapeText: { text: '甲😀\r\nB\n\r尾', fontFamily: 'Arial', fontSize: 14, color: '#123456', bold: false, italic: true, underline: false } } },
        ]) };
        const first = load(source);
        const second = load(source);
        const segment = getDrawingTextSegmentId('box');
        const expected = {
            dataStream: '甲😀\rB\r\r尾\r\n',
            paragraphs: [3, 5, 6, 8].map((startIndex, i) => ({ startIndex, paragraphId: `para_shape-text-${i}` })),
            textRuns: [{ st: 0, ed: 8, ts: { ff: 'Arial', fs: 14, cl: { rgb: '#123456' }, bl: 0, it: 1, ul: { s: 0 } } }],
        };
        const firstBody = first.getSelfOrHeaderFooterModel(segment)!.getBody()!;
        expect(firstBody).toEqual(expected);
        expect(second.getSelfOrHeaderFooterModel(segment)?.getBody()).toEqual(expected);

        const text = trackDocumentTextActions(firstBody, [
            { t: TextXActionType.RETAIN, len: 3 },
            { t: TextXActionType.INSERT, len: 1, body: { dataStream: '改' } },
        ], { name: 'Alice', id: 'alice' }, () => 'change', '2026-01-01T00:00:00Z');
        const path = getRichTextEditPath(first, segment);
        expect(path).toEqual(['drawings', 'box', 'textBox', 'body']);
        const edit = JSONX.getInstance().editOp(text, path);
        first.apply(edit);
        second.apply(JSON.parse(JSON.stringify(edit)));
        second.resetDrawing(source.drawings, ['box']);
        const reopened = load(second.getSnapshot());
        const pending = reopened.getSelfOrHeaderFooterModel(segment)!.getBody()!;
        expect(pending.dataStream).toBe('甲😀改\rB\r\r尾\r\n');
        expect(pending.revisions?.change).toMatchObject({ spans: [{ start: 3, end: 4 }] });
        expect(pending).toEqual(first.getSelfOrHeaderFooterModel(segment)?.getBody());
        reopened.apply(JSONX.getInstance().editOp(buildDocumentRevisionDecision(pending, 'change', 'reject'), path));
        const restored = reopened.getSelfOrHeaderFooterModel(segment)!.getBody()!;
        expect(restored.dataStream).toBe(expected.dataStream);
        expect(restored.paragraphs).toEqual(expected.paragraphs);
        const styles = Array.from({ length: 8 }, (_, i) => restored.textRuns?.find((run) => run.st <= i && i < run.ed)?.ts);
        expect(styles).toEqual(new Array(8).fill(expected.textRuns[0].ts));
        expect(restored.revisions).toBeUndefined();
        expect(reopened.getBody()?.dataStream).toBe('Main\r\n');
    });

    it('loads each document’s text when the same drawing geometry is restored after the shape resources', () => {
        const geometry = { box: drawing('box') };
        const restore = (text: string) => {
            const model = load({ id: 'doc', resources: resource([{ id: 'box', shapeType: 'rect', shapeData: { shapeText: { text } } }]) });
            model.resetDrawing(geometry, ['box']);
            return model.getSelfOrHeaderFooterModel('textBox/box')?.getBody()?.dataStream;
        };
        expect(restore('第一版')).toBe('第一版\r\n');
        expect(restore('第二版')).toBe('第二版\r\n');
        expect(geometry.box.textBox).toBeUndefined();
    });

    it('prefers saved text and rich runs while leaving other shapes in their original representation', () => {
        const rich = { ...body('公式说明'), textRuns: [{ st: 0, ed: 2, ts: { bl: 1 as const } }] };
        const source = {
            id: 'doc',
            drawings: {
                saved: { ...drawing('saved'), textBox: { body: body('已编辑') } },
                rich: drawing('rich'),
                empty: drawing('empty'),
                formula: drawing('formula'),
                smart: drawing('smart'),
                image: drawing('image', DrawingTypeEnum.DRAWING_IMAGE),
            },
            resources: resource([
                { id: 'saved', shapeType: 'rect' },
                { id: 'rich', shapeData: { shapeText: { text: '旧缓存', dataModel: { doc: { body: rich } } } } },
                { id: 'empty', shapeType: 'rect' },
                { id: 'formula', shapeType: 'rect', shapeData: { formulaBinding: { formula: 'x' } } },
                { id: 'smart', shapeType: 'rect', shapeData: { smartArt: {} } },
                { id: 'image', shapeType: 'rect' },
                { id: 'removed', shapeType: 'rect' },
            ]),
        };
        const doc = load(source);
        expect(doc.getSelfOrHeaderFooterModel('textBox/saved')?.getBody()).toEqual(body('已编辑'));
        expect(doc.getSelfOrHeaderFooterModel('textBox/rich')?.getBody()).toEqual(rich);
        expect(doc.getSelfOrHeaderFooterModel('textBox/empty')?.getBody()).toEqual({ dataStream: '\r\n', paragraphs: [{ startIndex: 0, paragraphId: 'para_shape-text-0' }] });
        for (const id of ['formula', 'smart', 'image', 'removed']) expect(doc.getSelfOrHeaderFooterModel(`textBox/${id}`)).toBeNull();
    });

    it.each(['headers', 'footers', 'notes'] as const)('keeps an existing %s story address when it matches the generated text box address', (collection) => {
        const id = 'textBox/box';
        const story = collection === 'notes' ? { type: 'footnote', noteId: id, body: body('Story') } : { [collection === 'headers' ? 'headerId' : 'footerId']: id, body: body('Story') };
        const doc = load({ [collection]: { [id]: story }, drawings: { box: { ...drawing('box'), textBox: { body: body('Box') } } } });
        expect(getRichTextEditPath(doc, id)).toEqual([collection, id, 'body']);
        expect(doc.getSelfOrHeaderFooterModel(id)?.getBody()?.dataStream).toBe('Story\r\n');
    });

    it.each(['{', '{}'])('opens the main document when the legacy shape resource is unreadable (%s)', (data) => {
        const doc = load({ body: body('Main'), drawings: { box: drawing('box') }, resources: [{ name: 'DOC_SHAPE_PLUGIN', data }] });
        expect(doc.getBody()?.dataStream).toBe('Main\r\n');
        expect(doc.getSelfOrHeaderFooterModel('textBox/box')).toBeNull();
    });
});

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
});

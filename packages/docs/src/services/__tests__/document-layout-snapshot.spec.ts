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
    DrawingTypeEnum,
    LocaleService,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
} from '@univerjs/core';
import { DocumentSkeleton, DocumentViewModel } from '@univerjs/engine-render';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { createTestBed } from '../../facade/__tests__/create-test-bed';
import { createDocumentLayoutSnapshot } from '../document-layout-snapshot';

describe('createDocumentLayoutSnapshot', () => {
    it('resolves independent Word complex-script emphasis without sending the styles resource', () => {
        const snapshot: IDocumentData = {
            id: 'rtl',
            documentStyle: { textStyle: { bl: 1, it: 1 } },
            resources: [{ name: 'DOC_WORD_STYLES_PLUGIN', data: '{}' }],
        };
        const layout = createDocumentLayoutSnapshot(snapshot);
        expect(layout.resources).toBeUndefined();
        expect(layout.documentStyle.textStyle).toEqual({ bl: 1, it: 1, complexScriptBold: false, complexScriptItalic: false });
        expect(snapshot.documentStyle.textStyle).toEqual({ bl: 1, it: 1 });
        snapshot.documentStyle.textStyle!.complexScriptBold = true;
        expect(createDocumentLayoutSnapshot(snapshot).documentStyle.textStyle?.complexScriptBold).toBe(true);
        delete snapshot.resources;
        expect(createDocumentLayoutSnapshot(snapshot).documentStyle).toBe(snapshot.documentStyle);
    });

    it.each([false, true])('keeps Word RTL font emphasis in the Worker snapshot with revisions = %s', (tracked) => {
        const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
            font: '',
            measureText: (text: string) => ({
                width: text.length * 8,
                actualBoundingBoxAscent: 8,
                actualBoundingBoxDescent: 2,
            }),
        } as unknown as CanvasRenderingContext2D);
        onTestFinished(() => {
            canvas.mockRestore();
        });
        const snapshot: IDocumentData = {
            id: 'word-rtl',
            documentStyle: { textStyle: { bl: 1, it: 1, fs: 11 }, pageSize: { width: 250, height: 180 } },
            resources: [{ name: 'DOC_WORD_STYLES_PLUGIN', data: '{}' }],
            body: {
                dataStream: 'ع\r\n',
                paragraphs: [{ paragraphId: 'p', startIndex: 1 }],
                sectionBreaks: [{ sectionId: 's', startIndex: 2 }],
                textRuns: [{ st: 0, ed: 1, ts: { rtl: 1 } }],
                revisions: tracked ? { ins: { kind: 'insert', author: { name: 'Ada' }, spans: [{ start: 0, end: 1 }] } } : undefined,
            },
        };
        const font = (data: IDocumentData) => {
            const bed = createTestBed(data, { render: false });
            const view = bed.univer.__getInjector().createInstance(DocumentViewModel, bed.doc);
            const skeleton = DocumentSkeleton.create(view, bed.get(LocaleService));
            try {
                skeleton.calculate();
                return skeleton.findNodeByCharIndex(0)?.fontStyle?.fontString;
            } finally {
                skeleton.dispose();
                view.dispose();
                bed.univer.dispose();
            }
        };
        const main = font(snapshot);
        expect(main).toContain('normal normal 11pt');
        expect(font(createDocumentLayoutSnapshot(snapshot))).toBe(main);
    });

    it('transfers note stories and their table geometry without raw exchange payloads', () => {
        const snapshot: IDocumentData = {
            id: 'note-layout',
            documentStyle: {},
            footnotes: {
                7: {
                    noteId: '7',
                    type: 'normal',
                    tableSource: {},
                    body: {
                        dataStream: '\bNote\r\n',
                        textRuns: [{ st: 0, ed: 1, ts: { fs: 9 } }],
                        customBlocks: [{ startIndex: 0, blockId: 'footnote-7', noteType: 'footnote', noteId: '7' }],
                        docxRawBlocks: [{ startIndex: 0, xml: '<w:footnote />' }],
                    },
                },
                '-1': {
                    noteId: '-1',
                    type: 'separator',
                    body: { dataStream: '\b\r\n' },
                },
            },
            endnotes: {
                7: { noteId: '7', type: 'normal', body: { dataStream: 'Endnote\r\n', payloads: { raw: 'excluded' } } },
            },
        };

        const projected = createDocumentLayoutSnapshot(snapshot);

        expect(projected.footnotes?.['7'].body).toEqual({
            dataStream: '\bNote\r\n',
            textRuns: [{ st: 0, ed: 1, ts: { fs: 9 } }],
            customBlocks: [{ startIndex: 0, blockId: 'footnote-7', noteType: 'footnote', noteId: '7' }],
        });
        expect(projected.footnotes?.['7'].tableSource).toEqual({});
        expect(projected.footnotes?.['-1'].type).toBe('separator');
        expect(projected.endnotes?.['7'].body).toEqual({ dataStream: 'Endnote\r\n' });
        expect(snapshot.footnotes?.['7'].body.docxRawBlocks).toHaveLength(1);
        expect(snapshot.endnotes?.['7'].body.payloads).toEqual({ raw: 'excluded' });
    });

    it('keeps embedded image data on Main and sends wrapping geometry for body, header and footer drawings', () => {
        const geometry = {
            unitId: 'document',
            subUnitId: '',
            drawingId: 'image',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
            distR: 6,
            docTransform: {
                size: { width: 30, height: 40 },
                angle: 10,
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 4 },
                positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 8 },
            },
        };
        const image = { ...geometry, source: 'data:image/png;base64,AAAA' };
        const other = { ...geometry, drawingId: 'other', source: 'custom-asset' };
        const drawings = { image, other };
        const snapshot: IDocumentData = {
            id: 'document',
            documentStyle: {},
            drawings,
            headers: { header: { headerId: 'header', body: { dataStream: 'Header\r\n' }, drawings } },
            footers: { footer: { footerId: 'footer', body: { dataStream: 'Footer\r\n' }, drawings } },
        };

        const projected = createDocumentLayoutSnapshot(snapshot);
        for (const result of [projected.drawings, projected.headers?.header.drawings, projected.footers?.footer.drawings]) {
            expect(result?.image).toEqual(geometry);
            expect(result?.other).toBe(other);
        }
        expect(snapshot.drawings?.image).toBe(image);
        expect(image.source).toBe('data:image/png;base64,AAAA');
    });

    it('excludes exchange-only resources while preserving layout metadata', () => {
        const snapshot: IDocumentData = {
            id: 'layout-snapshot',
            documentStyle: {},
            resources: [{ name: 'DOC_RESOURCE', data: 'large-resource-payload' }],
            body: {
                dataStream: '\b\r\n',
                paragraphs: [{ startIndex: 1, paragraphId: 'paragraph-1' }],
                customBlocks: [{
                    startIndex: 0,
                    blockId: 'drawing-1',
                    docxRawXml: '<w:r>large raw XML</w:r>',
                    docxExportTs: { fs: 20 },
                }],
                docxRawCustomBlocks: [{
                    startIndex: 0,
                    blockId: 'raw-1',
                    docxRawXml: '<w:r>opaque</w:r>',
                }],
                docxRawBlocks: [{ startIndex: 0, xml: '<w:proofErr />' }],
                docxExportExcludedRanges: [{ start: 0, end: 1 }],
                payloads: { clipboard: 'large clipboard payload' },
            },
            headers: {
                header: {
                    headerId: 'header',
                    body: {
                        dataStream: '\r\n',
                        docxRawBlocks: [{ startIndex: 0, xml: '<w:header />' }],
                    },
                },
            },
        };

        const layoutSnapshot = createDocumentLayoutSnapshot(snapshot);

        expect(layoutSnapshot.resources).toBeUndefined();
        expect(layoutSnapshot.body).toMatchObject({
            dataStream: '\b\r\n',
            paragraphs: [{ startIndex: 1, paragraphId: 'paragraph-1' }],
            customBlocks: [{ startIndex: 0, blockId: 'drawing-1' }],
        });
        expect(layoutSnapshot.body?.customBlocks?.[0]).not.toHaveProperty('docxRawXml');
        expect(layoutSnapshot.body?.customBlocks?.[0]).not.toHaveProperty('docxExportTs');
        expect(layoutSnapshot.body?.docxRawCustomBlocks).toBeUndefined();
        expect(layoutSnapshot.body?.docxRawBlocks).toBeUndefined();
        expect(layoutSnapshot.body?.docxExportExcludedRanges).toBeUndefined();
        expect(layoutSnapshot.body?.payloads).toBeUndefined();
        expect(layoutSnapshot.headers?.header.body.docxRawBlocks).toBeUndefined();
        expect(snapshot.resources).toHaveLength(1);
        expect(snapshot.body?.customBlocks?.[0].docxRawXml).toContain('large raw XML');
    });
});

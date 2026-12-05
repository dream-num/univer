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

import type { IDocumentBody, IParagraphStyle, IScale, ITable } from '@univerjs/core';
import {
    BaselineOffset,
    BooleanNumber,
    BorderStyleTypes,
    ColumnSeparatorType,
    createDocumentModelWithStyle,
    createIdentifier,
    CustomRangeType,
    DashStyleType,
    DataStreamTreeTokenType,
    DocumentDataModel,
    DocumentFlavor,
    HorizontalAlign,
    Injector,
    JSONX,
    LocaleService,
    LocaleType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    SpacingRule,
    TableAlignmentType,
    TableRowHeightRule,
    TableSizeType,
    TableTextWrapType,
    TabStopAlignment,
    ThemeService,
    Univer,
    WrapStrategy,
} from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IDocumentSkeletonGlyph, IDocumentSkeletonPage, IDocumentSkeletonTable } from '../../../basics/i-document-skeleton-cached';
import type { IExtensionConfig } from '../../extension';
import type { IDocumentRenderBounds } from '../doc-component';
import { setupRenderTestEnv } from '../../../__tests__/render-test-utils';
import { BORDER_TYPE } from '../../../basics/const';
import {
    DocumentSkeletonPageType,
    GlyphType,
    LineType,
    PageLayoutType,
} from '../../../basics/i-document-skeleton-cached';
import { Vector2 } from '../../../basics/vector2';
import { Canvas } from '../../../canvas';
import { UniverPrintingContext, UniverRenderingContext } from '../../../context';
import { DrawingGroupObject } from '../../../drawing-group';
import { Engine } from '../../../engine';
import { MAIN_VIEW_PORT_KEY, Scene } from '../../../scene';
import { CanvasColorService, ICanvasColorService } from '../../../services/canvas-color.service';
import { Image } from '../../../shape/image';
import { Path } from '../../../shape/path';
import { Rect } from '../../../shape/rect';
import { ScrollBar } from '../../../shape/scroll-bar';
import { Viewport } from '../../../viewport';
import { SheetCellDocumentViewModel } from '../../sheets/sheet-cell-document-view-model';
import { DocBackground } from '../doc-background';
import { docExtension, DOCS_EXTENSION_TYPE } from '../doc-extension';
import { Documents, drawSectionColumnSeparators } from '../document';
import { registerDocumentLayoutPresentation } from '../document-layout-presentation';
import { Border } from '../extensions/border';
import { createParagraphLayoutTestBed } from '../layout/block/paragraph/__tests__/create-paragraph-layout-test-bed';
import wordParagraphSeparators from '../layout/block/paragraph/__tests__/fixtures/word-paragraph-separator-spacing.json';
import { DocumentSkeleton } from '../layout/doc-skeleton';
import { resolvePageReferenceGlyphs } from '../layout/page-reference-glyphs';
import { FontCache } from '../layout/shaping-engine/font-cache';
import { Liquid } from '../liquid';
import { setDocsTableRenderViewportProvider } from '../table-render-viewport';
import { DocumentEditArea, DocumentViewModel } from '../view-model/document-view-model';

function createGlyph(content: string, left: number, width = 16, backgroundColor?: string) {
    return {
        glyphType: GlyphType.WORD,
        streamType: 'word',
        content,
        raw: content,
        count: content.length,
        width,
        left,
        xOffset: 0,
        isJustifiable: false,
        bBox: {
            width,
            ba: 10,
            bd: 2,
            aba: 10,
            abd: 2,
            sp: 0,
            sbr: 0.6,
            sbo: 1,
            spr: 0.6,
            spo: 1,
        },
        ts: {
            fs: 12,
            ff: 'Arial',
            cl: { rgb: '#222222' },
            ...(backgroundColor
                ? {
                    bg: { rgb: backgroundColor },
                }
                : {}),
        },
        fontStyle: {
            fontString: '12px Arial',
            fontSize: 12,
            originFontSize: 12,
            fontFamily: 'Arial',
            fontCache: '12px Arial',
        },
        adjustability: {
            stretchability: [0, 0],
            shrinkability: [0, 0],
        },
    } as any;
}

function createLine(type: LineType, top: number, withBorder = false, backgroundColor?: string) {
    const glyphA = createGlyph('A', 0, 16, backgroundColor);
    const glyphB = createGlyph('B', 18, 16, backgroundColor);
    const divide = {
        glyphGroup: [glyphA, glyphB],
        width: 120,
        left: 0,
        paddingLeft: 0,
        isFull: false,
        st: 0,
        ed: 2,
    } as any;
    const line = {
        paragraphIndex: 0,
        type,
        divides: [divide],
        divideLen: 1,
        lineHeight: 20,
        contentHeight: 12,
        top,
        asc: 10,
        dsc: 2,
        paddingTop: 2,
        paddingBottom: 2,
        marginTop: 1,
        marginBottom: 0,
        spaceBelowApply: 0,
        st: 0,
        ed: 2,
        lineIndex: 0,
        paragraphStart: true,
        isBehindTable: false,
        tableId: '',
        borderBottom: withBorder
            ? {
                color: { rgb: '#cdd0d8' },
                padding: 0,
            }
            : undefined,
    } as any;

    divide.parent = line;
    glyphA.parent = divide;
    glyphB.parent = divide;

    return line;
}

it('paints a page reference atomically only when the entire result has the same advances', () => {
    const divide = createLine(LineType.PARAGRAPH, 0).divides[0];
    const glyphs = ['\x1F', '3', '4', '\x1E'].map((value, i) => createGlyph(value, i * 8, 8));
    divide.st = 10;
    divide.ed = 13;
    divide.glyphGroup = glyphs;
    const results = new Map([[10, { start: 10, end: 13, value: '35' }]]);
    const metrics = vi.spyOn(FontCache, 'getTextSize').mockReturnValue(glyphs[1].bBox);
    try {
        const rendered = resolvePageReferenceGlyphs(divide, results);
        expect(rendered.map((g) => g.content)).toEqual(['\x1F', '3', '5', '\x1E']);
        expect(rendered[1]).toBe(glyphs[1]);
        expect(glyphs[2].content).toBe('4');
        metrics.mockImplementation((text) => ({ ...glyphs[1].bBox, width: text === '5' ? 9 : 8 }));
        expect(resolvePageReferenceGlyphs(divide, results)).toBe(glyphs);
        divide.ed = 12;
        expect(resolvePageReferenceGlyphs(divide, results)).toBe(glyphs);
    } finally {
        metrics.mockRestore();
    }
});

function createPage(pageType: DocumentSkeletonPageType, segmentId: string, backgroundColor?: string) {
    const lineBlock = createLine(LineType.BLOCK, 0, false, backgroundColor);
    const lineText = createLine(LineType.PARAGRAPH, 24, true, backgroundColor);
    const column = {
        lines: [lineBlock, lineText],
        left: 0,
        width: 180,
        height: 80,
        spaceWidth: 0,
        separator: 0,
        st: 0,
        ed: 2,
        drawingLRIds: [],
        isFull: false,
    } as any;
    const section = {
        columns: [column],
        colCount: 1,
        height: 120,
        top: 0,
        st: 0,
        ed: 2,
    } as any;
    const page = {
        sections: [section],
        headerId: 'header-main',
        footerId: 'footer-main',
        pageWidth: 200,
        pageHeight: 420,
        pageOrient: 0,
        marginLeft: 10,
        marginRight: 10,
        originMarginTop: 12,
        marginTop: 12,
        originMarginBottom: 12,
        marginBottom: 12,
        left: 0,
        pageNumber: 1,
        pageNumberStart: 1,
        verticalAlign: false,
        angle: 0,
        width: 180,
        height: 120,
        breakType: 0,
        st: 0,
        ed: 2,
        skeDrawings: new Map(),
        skeTables: new Map(),
        skeColumnGroups: new Map(),
        segmentId,
        type: pageType,
        renderConfig: {
            horizontalAlign: 2,
            verticalAlign: 1,
            centerAngle: 8,
            vertexAngle: 35,
            wrapStrategy: 2,
        },
    } as any;

    section.parent = page;
    column.parent = section;
    lineBlock.parent = column;
    lineText.parent = column;

    return page;
}

function attachTable(page: any) {
    const cellPage = createPage(DocumentSkeletonPageType.CELL, 'cell-seg');
    cellPage.marginLeft = 0;
    cellPage.marginTop = 0;
    cellPage.marginRight = 0;
    cellPage.marginBottom = 0;
    cellPage.pageWidth = 120;
    cellPage.pageHeight = 60;
    cellPage.headerId = '';
    cellPage.footerId = '';

    const row = {
        cells: [cellPage],
        index: 0,
        height: 60,
        top: 0,
        st: 0,
        ed: 2,
        isRepeatRow: false,
        rowSource: {
            tableCells: [{
                borderTop: { color: { rgb: '#333333' } },
                borderBottom: { color: { rgb: '#333333' } },
                borderLeft: { color: { rgb: '#333333' } },
                borderRight: { color: { rgb: '#333333' } },
                backgroundColor: { rgb: '#ffeecc' },
            }],
        },
    } as any;
    const table = {
        rows: [row],
        width: 120,
        height: 60,
        top: 20,
        left: 12,
        st: 0,
        ed: 2,
        tableId: 'table-1',
        tableSource: {},
        parent: page,
    } as any;

    row.parent = table;
    cellPage.parent = row;
    page.skeTables.set('table-1', table);
}

function setFirstTextGlyph(page: any, content: string) {
    const glyph = page.sections[0].columns[0].lines[1].divides[0].glyphGroup[0];
    glyph.content = content;
    glyph.raw = content;
    glyph.count = content.length;
}

function attachColumnGroup(page: any) {
    const leftPage = createPage(DocumentSkeletonPageType.BODY, 'column-left');
    const rightPage = createPage(DocumentSkeletonPageType.BODY, 'column-right');
    leftPage.marginLeft = 0;
    leftPage.marginTop = 0;
    leftPage.marginRight = 0;
    leftPage.marginBottom = 0;
    rightPage.marginLeft = 0;
    rightPage.marginTop = 0;
    rightPage.marginRight = 0;
    rightPage.marginBottom = 0;
    setFirstTextGlyph(leftPage, 'L');
    setFirstTextGlyph(rightPage, 'R');

    const columnGroup = {
        columns: [
            {
                columnId: 'column-left',
                left: 0,
                top: 0,
                width: 70,
                height: 80,
                st: 0,
                ed: 10,
                page: leftPage,
            },
            {
                columnId: 'column-right',
                left: 90,
                top: 0,
                width: 70,
                height: 80,
                st: 11,
                ed: 20,
                page: rightPage,
            },
        ],
        width: 160,
        height: 80,
        top: 20,
        left: 12,
        st: 0,
        ed: 20,
        columnGroupId: 'column-group-1',
        columnGroupSource: {
            columnGroupId: 'column-group-1',
            gap: { v: 20 },
            columns: [],
        },
        parent: page,
    } as any;

    columnGroup.columns.forEach((column: any) => {
        column.parent = columnGroup;
        column.page.parent = column;
    });
    page.skeColumnGroups.set(columnGroup.columnGroupId, columnGroup);
}

describe('documents render', () => {
    let restoreEnv: () => void;
    let renderInjector: Injector;
    let container: HTMLDivElement;
    let engine: Engine;
    let scene: Scene;
    let canvas: Canvas;

    beforeEach(() => {
        restoreEnv = setupRenderTestEnv().restore;
        container = document.createElement('div');
        container.style.width = '820px';
        container.style.height = '520px';
        document.body.appendChild(container);

        renderInjector = new Injector([[ThemeService], [ICanvasColorService, { useClass: CanvasColorService }]]);
        engine = renderInjector.createInstance(Engine, 'document-engine', { elementWidth: 800, elementHeight: 500, dpr: 1 });
        engine.mount(container, false);

        scene = renderInjector.createInstance(Scene, 'document-scene', engine);
        scene.transformByState({
            width: 1200,
            height: 900,
            scaleX: 1,
            scaleY: 1,
        });
        renderInjector.createInstance(Viewport, MAIN_VIEW_PORT_KEY, scene, {
            left: 0,
            top: 0,
            width: 600,
            height: 400,
            active: true,
            allowCache: true,
            bufferEdgeX: 10,
            bufferEdgeY: 8,
        });

        canvas = renderInjector.createInstance(Canvas, { width: 800, height: 500, pixelRatio: 1 });
    });

    afterEach(() => {
        canvas.dispose();
        scene.dispose();
        engine.dispose();
        renderInjector.dispose();
        restoreEnv();
        container.remove();
        document.body.innerHTML = '';
        vi.restoreAllMocks();
        setDocsTableRenderViewportProvider(null);
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('repaints revisions in the active theme without recoloring authored text or print in flavor %i', (documentFlavor) => {
        const author = { name: 'Ada' };
        const source = { part: 'word/document.xml', authorIndex: 0 };
        const { injector, viewModel, dataModel } = createParagraphLayoutTestBed('XI', { documentStyle: { documentFlavor }, body: {
            textRuns: [
                { st: 0, ed: 1, ts: { cl: { rgb: '#D13438' } } },
                { st: 1, ed: 2, ts: { textFill: { type: 'solid', color: '#884488' } } },
            ],
            revisions: {
                insertion: { kind: 'insert', author, source, spans: [{ start: 1, end: 2 }] },
                deletion: { kind: 'delete', author, source, at: { offset: 1, bias: 'left' }, fragment: { dataStream: 'D' } },
            },
        } });
        const snapshot = JSON.stringify(dataModel.getSnapshot());
        injector.add([DocumentSkeleton, { useFactory: () => DocumentSkeleton.create(viewModel, injector.get(LocaleService)) }]);
        const skeleton = injector.get(DocumentSkeleton);
        const screen = injector.createInstance(Documents, 'screen', skeleton);
        const paper = injector.createInstance(Documents, 'paper', skeleton);
        const theme = injector.get(ThemeService);
        const base = theme.getCurrentTheme();
        const context = canvas.getContext();
        const text = new Map<string, string>();
        const strokes: string[] = [];
        vi.spyOn(context, 'fillText').mockImplementation((glyph) => {
            text.set(glyph, String(context.fillStyle).toUpperCase());
        });
        vi.spyOn(context, 'stroke').mockImplementation(() => {
            strokes.push(String(context.strokeStyle).toUpperCase());
        });
        function check(component: Documents, color: string) {
            text.clear();
            strokes.length = 0;
            component.draw(context);
            expect([text.get('X'), text.get('D'), text.get('I')]).toEqual(['#D13438', color, color]);
            expect(strokes.filter((stroke) => stroke === color)).toHaveLength(2);
        }
        try {
            skeleton.calculate();
            scene.addObject(screen, 1);
            scene.addObject(paper, 1);
            screen.setRevisionTheme(theme);
            check(screen, '#D13438');
            theme.setTheme({ ...base, red: { ...base.red, 700: '#116644' } });
            screen.setRevisionTheme(theme);
            check(screen, '#116644');
            check(paper, '#D13438');
            theme.setTheme(base);
            screen.setRevisionTheme(theme);
            check(screen, '#D13438');
            expect(JSON.stringify(dataModel.getSnapshot())).toBe(snapshot);
        } finally {
            screen.dispose();
            paper.dispose();
            skeleton.dispose();
        }
    });

    it('routes glyphs with source groups and replays them without accumulating baseline offsets', () => {
        const bed = createParagraphLayoutTestBed('AB', {
            body: { textRuns: [
                { st: 0, ed: 1, ts: { fs: 12, pos: 3, customGlyphGroup: 'first' } },
                { st: 1, ed: 2, ts: { fs: 18, customGlyphGroup: 'second' } },
            ] },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        const documents = new Documents('ordered-glyphs', skeleton);
        try {
            skeleton.calculate();
            scene.addObject(documents, 1);
            const context = canvas.getContext();
            const draw = vi.spyOn(context, 'fillText');
            documents.draw(context);
            const original = draw.mock.calls.map((args) => [...args]);
            expect(original.map(([text]) => text).join('').trim()).toBe('AB');
            draw.mockClear();
            const sink = vi.fn();
            const subscription = documents.setGlyphPaintSink(sink);
            documents.draw(context);
            expect(draw).not.toHaveBeenCalled();
            const paints = documents.getGlyphPaints();
            expect(sink).toHaveBeenCalledWith(paints);
            expect(paints.slice(0, 2).map((paint) => paint.group)).toEqual(['first', 'second']);
            for (let repeat = 0; repeat < 2; repeat++) {
                draw.mockClear();
                for (const paint of paints) {
                    context.save();
                    context.setTransform(...paint.transform);
                    paint.draw(context);
                    context.restore();
                }
                expect(draw.mock.calls).toEqual(original);
            }
            const replacement = vi.fn();
            const nextSubscription = documents.setGlyphPaintSink(replacement);
            subscription.dispose();
            documents.draw(context);
            expect(replacement).toHaveBeenCalledOnce();
            nextSubscription.dispose();
            expect(documents.getGlyphPaints()).toEqual([]);
            draw.mockClear();
            documents.draw(context);
            expect(draw.mock.calls).toEqual(original);
            documents.setGlyphPaintSink(sink);
            documents.draw(context);
            documents.dispose();
            expect(documents.getGlyphPaints()).toEqual([]);
        } finally {
            documents.dispose();
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('renders automatic text against the painted cell shading in %s documents', (documentFlavor) => {
        const bed = createParagraphLayoutTestBed('Outside', { documentStyle: { documentFlavor } });
        const skeleton = bed.injector.get(DocumentSkeleton);
        const documents = bed.injector.createInstance(Documents, 'cell-auto-text-color', skeleton);
        try {
            skeleton.calculate();
            const bodyPage = skeleton.getSkeletonData()!.pages[0];
            attachTable(bodyPage);
            const table = bodyPage.skeTables.get('table-1')!;
            const row = table.rows[0];
            const cellSource = row.rowSource.tableCells[0];
            cellSource.backgroundColor = { rgb: '#c00000' };
            const textLine = row.cells[0].sections[0].columns[0].lines[1];
            const [auto, explicit] = textLine.divides[0].glyphGroup;
            auto.ts = documentFlavor === DocumentFlavor.TRADITIONAL ? undefined : { cl: { rgb: 'auto' } };
            explicit.ts = { cl: { rgb: '#000000' } };
            const whiteBackground = createGlyph('C', 36, 16, '#ffffff');
            delete whiteBackground.ts.cl;
            whiteBackground.parent = textLine.divides[0];
            textLine.divides[0].glyphGroup.push(whiteBackground);

            scene.addObject(documents, 1);
            const ctx = canvas.getContext();
            const textColors = new Map<string, string>();
            vi.spyOn(ctx, 'fillText').mockImplementation((text) => {
                textColors.set(String(text), String(ctx.fillStyle));
            });
            documents.draw(ctx);
            expect(textColors.get('A')).toBe(documentFlavor === DocumentFlavor.TRADITIONAL ? '#ffffff' : '#000000');
            expect(textColors.get('B')).toBe('#000000');
            expect(textColors.get('C')).toBe('#000000');

            if (documentFlavor === DocumentFlavor.TRADITIONAL) {
                cellSource.backgroundColor = { th: 0 };
                textColors.clear();
                documents.draw(ctx);
                expect(textColors.get('A')).toBe('#000000');
            }
        } finally {
            documents.dispose();
        }
    });

    it('paints white automatic text over a #585858 cell in dark mode', () => {
        const bed = createParagraphLayoutTestBed('Outside', { documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL } });
        const skeleton = bed.injector.get(DocumentSkeleton);
        const documents = bed.injector.createInstance(Documents, 'dark-cell-auto-text-color', skeleton);
        renderInjector.get(ThemeService).setDarkMode(true);
        try {
            skeleton.calculate();
            const bodyPage = skeleton.getSkeletonData()!.pages[0];
            attachTable(bodyPage);
            const row = bodyPage.skeTables.get('table-1')!.rows[0];
            row.rowSource.tableCells[0].backgroundColor = { rgb: '#a7a7a7' };
            row.cells[0].sections[0].columns[0].lines[1].divides[0].glyphGroup[0].ts = undefined;
            expect(renderInjector.get(ICanvasColorService).getRenderColor('#a7a7a7')).toBe('#585858');

            scene.addObject(documents, 1);
            const ctx = engine.getCanvas().getContext();
            const textColors = new Map<string, string>();
            vi.spyOn(ctx, 'fillText').mockImplementation((text) => {
                textColors.set(String(text), String(ctx.fillStyle));
            });
            documents.draw(ctx);
            expect(textColors.get('A')).toBe('#ffffff');
        } finally {
            documents.dispose();
        }
    });

    it('inherits enclosing cell shading for automatic text inside a nested table cell', () => {
        const T = DataStreamTreeTokenType;
        const innerTable = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}W\r\n${T.TABLE_CELL_END}${T.TABLE_CELL_START}L\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const outerTable = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}M\r${innerTable}\rE\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${outerTable}\rO\r\n`;
        const innerStart = outerTable.indexOf(innerTable);
        const bed = createParagraphLayoutTestBed('', {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 240 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match) => ({
                    startIndex: match.index!,
                    paragraphId: `p-${match.index}`,
                })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match) => ({
                    startIndex: match.index!,
                    sectionId: `s-${match.index}`,
                })),
                tables: [
                    { tableId: 'outer', startIndex: 0, endIndex: outerTable.length },
                    { tableId: 'inner', startIndex: innerStart, endIndex: innerStart + innerTable.length },
                ],
            },
            tableSource: {
                outer: {
                    tableId: 'outer',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
                    tableRows: [{
                        tableCells: [{ backgroundColor: { rgb: '#000000' } }],
                        trHeight: { val: { v: 40 }, hRule: TableRowHeightRule.AT_LEAST },
                    }],
                },
                inner: {
                    tableId: 'inner',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 120 } },
                    tableColumns: [
                        { size: { type: TableSizeType.SPECIFIED, width: { v: 60 } } },
                        { size: { type: TableSizeType.SPECIFIED, width: { v: 60 } } },
                    ],
                    tableRows: [{
                        tableCells: [{}, { backgroundColor: { rgb: '#ffffff' } }],
                        trHeight: { val: { v: 24 }, hRule: TableRowHeightRule.AT_LEAST },
                    }],
                },
            },
        });
        const skeleton = bed.injector.get(DocumentSkeleton);
        const documents = bed.injector.createInstance(Documents, 'nested-cell-auto-text-color', skeleton);
        try {
            skeleton.calculate();
            scene.addObject(documents, 1);
            const ctx = engine.getCanvas().getContext();
            const textColors = new Map<string, string>();
            vi.spyOn(ctx, 'fillText').mockImplementation((text) => {
                textColors.set(String(text), String(ctx.fillStyle));
            });
            documents.draw(ctx);
            expect(textColors.get('M')).toBe('#ffffff');
            expect(textColors.get('W')).toBe('#ffffff');
            expect(textColors.get('L')).toBe('#000000');
            expect(textColors.get('E')).toBe('#ffffff');
            expect(textColors.get('O')).toBe('#000000');
        } finally {
            documents.dispose();
        }
    });

    it('uses resolved automatic text color for auto-colored underlines over dark shading while preserving explicit underline color', () => {
        const content = 'AutoDark';
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 240 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'shaded',
                    paragraphStyle: {
                        shading: { backgroundColor: { rgb: '#c00000' } },
                    },
                }],
                textRuns: [
                    {
                        st: 0,
                        ed: 4,
                        ts: {
                            ul: { s: BooleanNumber.TRUE, c: BooleanNumber.FALSE, cl: { rgb: 'auto' } },
                        },
                    },
                    {
                        st: 4,
                        ed: 8,
                        ts: {
                            ul: { s: BooleanNumber.TRUE, c: BooleanNumber.FALSE, cl: { rgb: '#000000' } },
                        },
                    },
                ],
            },
        });
        const skeleton = bed.injector.get(DocumentSkeleton);
        const documents = bed.injector.createInstance(Documents, 'auto-underline-color', skeleton);
        try {
            skeleton.calculate();
            scene.addObject(documents, 1);
            const ctx = canvas.getContext();
            const strokeColors: string[] = [];
            vi.spyOn(ctx, 'stroke').mockImplementation(() => {
                strokeColors.push(String(ctx.strokeStyle));
            });
            documents.draw(ctx);
            expect(strokeColors).toContain('#ffffff');
            expect(strokeColors).toContain('#000000');
        } finally {
            documents.dispose();
        }
    });

    it.each([1, 2])('renders text on a narrow translated print page at scale %s', (scale) => {
        const bed = createParagraphLayoutTestBed('Visible text', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 300, height: 240 }, marginLeft: 0, marginRight: 0, marginTop: 0, marginBottom: 0 },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        const documents = bed.injector.createInstance(Documents, 'narrow-print-page', skeleton, { pageMarginLeft: 0, pageMarginTop: 0 });
        try {
            skeleton.calculate();
            documents.transformByState({ left: 570, top: 20, scaleX: scale, scaleY: scale });
            scene.addObject(documents, 1);
            const ctx = canvas.getContext();
            const text = vi.spyOn(ctx, 'fillText');
            documents.render(ctx, { viewBound: { left: 570, top: 20, right: 570 + 300 * scale, bottom: 20 + 240 * scale }, diffBounds: [] });
            expect(text.mock.calls.map(([value]) => String(value)).join('')).toContain('Visible text');
            text.mockClear();
            documents.render(ctx, { viewBound: { left: 0, top: 0, right: 100, bottom: 100 }, diffBounds: [] });
            expect(text).not.toHaveBeenCalled();
        } finally {
            documents.dispose();
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each(['footnote', 'endnote'] as const)('%s note paragraph paints follow the note position', (type) => {
        const borderColor = '#3ceb9d';
        const backgroundColor = '#fff19a';
        const bed = createParagraphLayoutTestBed('Quoted"\uFFFC', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                customRanges: [{ rangeId: 'note', rangeType: type === 'footnote' ? CustomRangeType.FOOTNOTE : CustomRangeType.ENDNOTE, startIndex: 7, endIndex: 7, wholeEntity: true, properties: { noteId: 'note' } }],
            },
            notes: {
                note: {
                    noteId: 'note',
                    type,
                    body: {
                        dataStream: 'Note text\r\n',
                        paragraphs: [{ startIndex: 9, paragraphId: 'note-text', paragraphStyle: {
                            borderLeft: { color: { rgb: borderColor }, width: 1, dashStyle: DashStyleType.SOLID },
                            shading: { backgroundColor: { rgb: backgroundColor } },
                        } }],
                        sectionBreaks: [{ startIndex: 10, sectionId: 'note-section' }],
                    },
                },
            },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        const documents = bed.injector.createInstance(Documents, 'note-paint-position', skeleton);
        try {
            skeleton.calculate();
            const note = skeleton.getSkeletonData()!.pages.flatMap((page) => page.notes ?? []).find((note) => note.noteId === 'note')!;
            expect(note.top).toBeGreaterThan(0);
            const context = canvas.getContext();
            const paints = documents as unknown as {
                _drawParagraphBorders: (...args: unknown[]) => void;
                _drawLineBackground: (...args: unknown[]) => void;
            };
            const borders = vi.spyOn(paints, '_drawParagraphBorders');
            const background = vi.spyOn(paints, '_drawLineBackground');
            documents.draw(context);
            for (const paint of [borders, background]) {
                const call = paint.mock.calls.find((args) => args[1] === note.page);
                expect(call).toBeDefined();
                expect(call![5]).toBe(note.top);
            }
        } finally {
            documents.dispose();
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each(['separator', 'continuationSeparator', 'continuationNotice'] as const)('renders each note kind with its own %s fields', (kind) => {
        const fieldBody = (fieldType: string) => ({
            dataStream: '\uFFFC\r\n',
            paragraphs: [{ startIndex: 1, paragraphId: 'field' }],
            sectionBreaks: [{ startIndex: 2, sectionId: 'field-section' }],
            customRanges: [{ rangeId: fieldType, rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: 0, properties: { fieldType } }],
        });
        const footnoteBody = fieldBody('PAGE');
        const endnoteBody = fieldBody('NUMPAGES');
        const bed = createParagraphLayoutTestBed('Reference\uFFFC\uFFFC', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                customRanges: ['footnote', 'endnote'].map((type, index) => ({
                    rangeId: type,
                    rangeType: index === 0 ? CustomRangeType.FOOTNOTE : CustomRangeType.ENDNOTE,
                    startIndex: 9 + index,
                    endIndex: 9 + index,
                    wholeEntity: true,
                    properties: { noteId: type },
                })),
            },
            notes: Object.fromEntries(['footnote', 'endnote'].map((type) => [type, { noteId: type, type, body: fieldBody('PAGE') }])),
            noteSettings: { footnote: { [kind]: footnoteBody }, endnote: { [kind]: endnoteBody } },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        const documents = new Documents('note-fields', skeleton);
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const fragments = page.notes!;
            // Render both kinds on the same body page, including continuation decorations.
            page.noteDecorations = fragments.map((note) => ({
                noteType: bed.dataModel.getSnapshot().notes![note.noteId].type,
                kind,
                left: note.left,
                top: note.top,
                page: note.page,
            }));
            const render = vi.spyOn(documents as unknown as { _drawHeaderFooter: (...args: unknown[]) => void }, '_drawHeaderFooter');
            documents.draw(canvas.getContext());
            for (const decoration of page.noteDecorations) {
                const call = render.mock.calls.find((args) => args[0] === decoration.page);
                expect(call).toBeDefined();
                expect(call![14]).toEqual(decoration.noteType === 'endnote' ? endnoteBody.customRanges : footnoteBody.customRanges);
            }
            expect(page.noteDecorations.map((note) => note.noteType).sort()).toEqual(['endnote', 'footnote']);
        } finally {
            documents.dispose();
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((flavor) => [false, true].map((grouped) => [flavor, grouped] as const)))('picks exposed behind-text drawings while preserving text editing (flavor %s, grouped %s)', (documentFlavor, grouped) => {
        const univer = new Univer();
        const model = new DocumentDataModel({
            id: 'behind-text-pick',
            body: {
                dataStream: 'Hello\r\n',
                paragraphs: [{ startIndex: 5, paragraphId: 'paragraph' }],
                sectionBreaks: [{ startIndex: 6, sectionId: 'section' }],
            },
            documentStyle: {
                documentFlavor,
                pageSize: { width: 200, height: 420 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        skeleton.calculate();
        const documents = new Documents('behind-text-doc', skeleton, { pageLayoutType: PageLayoutType.VERTICAL, pageMarginTop: 0, pageMarginLeft: 0 });
        documents.transformByState({ left: 40, top: 30, width: 200, height: 420 });
        scene.addObject(documents, 2);
        const drawing = new Image('behind-text-drawing', { left: 40, top: 30, width: 160, height: 180 });
        drawing.isDrawingObject = true;
        scene.addObject(drawing, 1);
        let target: Image | DrawingGroupObject = drawing;
        if (grouped) {
            const group = new DrawingGroupObject('behind-text-group');
            group.setBaseBound({ left: 40, top: 30, width: 160, height: 180 });
            group.transformByState({ left: 40, top: 30, width: 160, height: 180 });
            scene.addObject(group, 1);
            group.addObject(drawing);
            target = group;
        }

        const page = skeleton.getSkeletonData()!.pages[0];
        const section = page.sections[0];
        const column = section.columns[0];
        const line = column.lines[0];
        const divide = line.divides[0];
        const glyph = divide.glyphGroup.find((item) => item.content === 'H')!;
        const liquid = new Liquid();
        liquid.translatePagePadding(page);
        liquid.translateSection(section);
        liquid.translateColumn(column);
        liquid.translateLine(line, true, true);
        liquid.translateDivide(divide);
        const textPoint = Vector2.create(40 + liquid.x + glyph.left + glyph.width / 2, 30 + liquid.y + line.contentHeight / 2);

        expect(scene.pick(textPoint)).toBe(documents);
        expect(scene.pick(Vector2.create(textPoint.x, 30 + liquid.y + line.contentHeight + 1))).toBe(target);
        expect(scene.pick(Vector2.create(180, 150))).toBe(target);
        expect(scene.pick(Vector2.create(230, 250))).toBe(documents);
        target.hide();
        expect(scene.pick(Vector2.create(180, 150))).toBe(documents);
        target.show();
        target.evented = false;
        expect(scene.pick(Vector2.create(180, 150))).toBe(documents);
        target.evented = true;
        scene.transformByState({ scaleX: 1.5, scaleY: 1.5 });
        expect(scene.pick(Vector2.create(270, 225))).toBe(target);
        expect(scene.pick(Vector2.create(textPoint.x * 1.5, textPoint.y * 1.5))).toBe(documents);

        scene.transformByState({ scaleX: 1, scaleY: 1 });
        attachTable(page);
        const tablePoint = Vector2.create(40 + page.marginLeft + 60, 30 + page.marginTop + 40);
        expect(scene.pick(tablePoint) === documents).toBe(true);

        skeleton.dispose();
        univer.dispose();
    });

    it('hit tests table content and controls that overflow the document bounds', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        attachTable(bodyPage);
        const table = bodyPage.skeTables.get('table-1')!;
        table.width = 260;
        table.rows[0].cells[0].pageWidth = 260;
        const skeletonData = {
            pages: [bodyPage],
            skeHeaders: new Map(),
            skeFooters: new Map(),
        };
        const documents = new Documents('docs-overflow-hit', {
            getSkeletonData: () => skeletonData,
        } as any, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        documents.transformByState({
            left: 0,
            top: 0,
            width: 200,
            height: 420,
        });
        scene.addObject(documents, 1);

        expect(documents.isHit(Vector2.create(250, 50))).toBe(true);
        expect(documents.isHit(Vector2.create(250, 12))).toBe(true);
        expect(documents.isHit(Vector2.create(250, 130))).toBe(false);

        documents.dispose();
    });

    it('hit tests a horizontally projected table to the left of the document bounds', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        attachTable(bodyPage);
        const table = bodyPage.skeTables.get('table-1')!;
        table.width = 260;
        table.rows[0].cells[0].pageWidth = 260;
        const skeletonData = {
            pages: [bodyPage],
            skeHeaders: new Map(),
            skeFooters: new Map(),
        };
        const documents = new Documents('docs-left-overflow-hit', {
            getSkeletonData: () => skeletonData,
        } as any, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        documents.transformByState({
            left: 0,
            top: 0,
            width: 200,
            height: 420,
        });
        scene.addObject(documents, 1);
        setDocsTableRenderViewportProvider((unitId, tableId) => unitId === 'docs-left-overflow-hit' && tableId === 'table-1'
            ? {
                contentWidth: 260,
                leadingInsetLeft: 80,
                scrollLeft: 0,
                viewportLeft: -20,
                viewportWidth: 200,
            }
            : null);

        expect(documents.isHit(Vector2.create(-40, 50))).toBe(true);
        expect(documents.isHit(Vector2.create(-40, 12))).toBe(true);
        expect(documents.isHit(Vector2.create(-70, 50))).toBe(false);

        documents.dispose();
    });

    it('uses explicit table cell border width inside table render path', () => {
        const skeleton = { getSkeletonData: () => ({ pages: [] }) } as any;
        const documents = new Documents('docs-border', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        const cell = createPage(DocumentSkeletonPageType.CELL, 'cell-seg');
        cell.marginLeft = 0;
        cell.marginTop = 0;
        cell.pageWidth = 120;
        cell.pageHeight = 60;
        const row = {
            cells: [cell],
            rowSource: {
                tableCells: [{
                    borderTop: { color: { rgb: '#ff0000' }, width: { v: 5 } },
                    borderBottom: { color: { rgb: 'transparent' }, width: { v: 0 } },
                    borderLeft: { color: { rgb: 'transparent' }, width: { v: 0 } },
                    borderRight: { color: { rgb: 'transparent' }, width: { v: 0 } },
                }],
            },
        } as any;
        cell.parent = row;
        (documents as any)._drawLiquid = { x: 0, y: 0 };

        const lineWidths: number[] = [];
        const strokeStyles: string[] = [];
        const ctx = {
            save: vi.fn(),
            restore: vi.fn(),
            fillRectByPrecision: vi.fn(),
            setLineWidthByPrecision: vi.fn((width: number) => lineWidths.push(width)),
            beginPath: vi.fn(),
            moveToByPrecision: vi.fn(),
            lineToByPrecision: vi.fn(),
            setLineDash: vi.fn(),
            stroke: vi.fn(),
            closePathByEnv: vi.fn(),
            set strokeStyle(value: string) {
                strokeStyles.push(value);
            },
        } as any;

        (documents as any)._drawTableCellBordersAndBg(ctx, { marginLeft: 0, marginTop: 0 }, cell);

        expect(lineWidths).toEqual([5]);
        expect(strokeStyles).toEqual(['#ff0000']);
        expect(ctx.stroke).toHaveBeenCalledTimes(1);

        documents.dispose();
    });

    it('keeps a Word paragraph top border with its natural font box under minimum spacing', () => {
        const positions = [8, 10, 13, 20].map((minimum) => {
            const bed = createParagraphLayoutTestBed('', {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    textStyle: { ff: 'Times New Roman', fs: 8 },
                },
                body: {
                    paragraphs: [{
                        startIndex: 0,
                        paragraphStyle: {
                            spacingRule: SpacingRule.AT_LEAST,
                            lineSpacing: minimum * 4 / 3,
                            snapToGrid: BooleanNumber.FALSE,
                            borderTop: { color: { rgb: '#000000' }, width: 1, padding: 4 / 3 },
                        },
                    }],
                },
            });
            const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
            const documents = bed.injector.createInstance(Documents, 'minimum-paragraph-border', skeleton);
            const ctx = canvas.getContext();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            const move = vi.spyOn(ctx, 'moveTo');
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            try {
                skeleton.calculate();
                const page = skeleton.getSkeletonData()!.pages[0];
                const line = page.sections[0].columns[0].lines[0];
                // Footer content is anchored from its bottom, independently of the minimum line height.
                Reflect.set(documents, '_drawLiquid', {
                    x: 0,
                    y: 100 - line.lineHeight + line.marginTop + line.paddingTop - page.marginTop,
                });
                Reflect.get(documents, '_drawParagraphBorders').call(documents, ctx, page, line, 72);
                expect(move).toHaveBeenCalledTimes(1);
                expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
                return move.mock.calls[0][1];
            } finally {
                move.mockRestore();
                documents.dispose();
                skeleton.dispose();
                bed.viewModel.dispose();
                bed.dataModel.dispose();
            }
        });
        for (const position of positions) {
            expect(position).toBe(positions[0]);
        }
    });

    it.each([
        { a: 1, d: 1, e: 0, f: 0 },
        { a: 1.25, d: 1.25, e: 0.35, f: 0.7 },
        { a: 2, d: 2, e: 1.1, f: 2.3 },
        { a: 1.5, d: 2, e: -0.7, f: -1.3 },
    ])('paints traditional table borders on whole device pixels at $a/$d scale', ({ a, d, e, f }) => {
        const bed = createParagraphLayoutTestBed('Table', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        const documents = new Documents('pixel-table-border', skeleton);
        const ctx = canvas.getContext();
        ctx.setTransform(a, 0, 0, d, e, f);
        const move = vi.spyOn(ctx, 'moveTo');
        const line = vi.spyOn(ctx, 'lineTo');
        const widths: number[] = [];
        vi.spyOn(ctx, 'stroke').mockImplementation(() => {
            widths.push(ctx.lineWidth);
        });
        const position = { startX: 10.99, startY: 20.99, endX: 110.1, endY: 80.4 };
        const savedPosition = { ...position };
        try {
            for (const width of [2 / 3, 1, 2]) {
                const border = { color: { rgb: '#000000' }, width: { v: width } };
                for (const side of [BORDER_TYPE.TOP, BORDER_TYPE.RIGHT, BORDER_TYPE.BOTTOM, BORDER_TYPE.LEFT]) {
                    (documents as any)._drawBorder(ctx, border, side, position);
                    const horizontal = side === BORDER_TYPE.TOP || side === BORDER_TYPE.BOTTOM;
                    const scale = horizontal ? d : a;
                    const paintedWidth = widths[widths.length - 1] * scale;
                    const start = move.mock.calls[move.mock.calls.length - 1];
                    const end = line.mock.calls[line.mock.calls.length - 1];
                    const center = horizontal ? start[1] * d + f : start[0] * a + e;
                    expect(paintedWidth).toBeGreaterThanOrEqual(1);
                    expect(Math.abs(paintedWidth - width * scale)).toBeLessThanOrEqual(0.5);
                    expect(center - paintedWidth / 2).toBeCloseTo(Math.round(center - paintedWidth / 2), 10);
                    expect(center + paintedWidth / 2).toBeCloseTo(Math.round(center + paintedWidth / 2), 10);
                    expect(horizontal ? end[1] : end[0]).toBe(horizontal ? start[1] : start[0]);
                    const modelX = side === BORDER_TYPE.LEFT ? position.startX : position.endX;
                    const modelY = side === BORDER_TYPE.TOP ? position.startY : position.endY;
                    const modelCenter = horizontal ? modelY * d + f : modelX * a + e;
                    const originalInkEdge = modelCenter - width * scale / 2;
                    expect(Math.abs(center - paintedWidth / 2 - originalInkEdge)).toBeLessThanOrEqual(0.5);
                    expect(border.width.v).toBe(width);
                }
            }
            expect(position).toEqual(savedPosition);
            expect(ctx.getTransform()).toMatchObject({ a, b: 0, c: 0, d, e, f });
        } finally {
            documents.dispose();
            skeleton.dispose();
            bed.viewModel.dispose();
        }
    });

    it.each([
        { flavor: DocumentFlavor.MODERN, rotated: false },
        { flavor: DocumentFlavor.TRADITIONAL, rotated: true },
    ])('retains the existing stroke path for $flavor with rotation=$rotated', ({ flavor, rotated }) => {
        const bed = createParagraphLayoutTestBed('Table', { documentStyle: { documentFlavor: flavor } });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        const documents = new Documents('unsnapped-table-border', skeleton);
        const ctx = canvas.getContext();
        if (rotated) {
            ctx.rotate(Math.PI / 4);
        }
        const move = vi.spyOn(ctx, 'moveToByPrecision');
        const width = vi.spyOn(ctx, 'setLineWidthByPrecision');
        try {
            (documents as any)._drawBorder(
                ctx,
                { width: { v: 2 / 3 } },
                BORDER_TYPE.TOP,
                { startX: 10, startY: 20, endX: 100, endY: 80 }
            );
            expect(move).toHaveBeenCalledWith(10, 20);
            expect(width).toHaveBeenCalledWith(2 / 3);
        } finally {
            documents.dispose();
            skeleton.dispose();
            bed.viewModel.dispose();
        }
    });

    it('draws section column separators between columns', () => {
        const nativeContext = document.createElement('canvas').getContext('2d');
        if (!nativeContext) {
            throw new Error('Expected a canvas 2D context.');
        }
        const ctx = new UniverRenderingContext(nativeContext);
        vi.spyOn(ctx, 'moveToByPrecision');
        vi.spyOn(ctx, 'lineToByPrecision');
        vi.spyOn(ctx, 'stroke');

        drawSectionColumnSeparators(ctx, {
            height: 300,
            colCount: 2,
            top: 0,
            st: 0,
            ed: 0,
            columns: [
                {
                    lines: [],
                    left: 0,
                    width: 120,
                    spaceWidth: 20,
                    separator: ColumnSeparatorType.BETWEEN_EACH_COLUMN,
                    st: 0,
                    ed: 0,
                    drawingLRIds: [],
                    isFull: false,
                },
                {
                    lines: [],
                    left: 140,
                    width: 120,
                    spaceWidth: 0,
                    separator: ColumnSeparatorType.BETWEEN_EACH_COLUMN,
                    st: 0,
                    ed: 0,
                    drawingLRIds: [],
                    isFull: false,
                },
            ],
        }, 500, 96, 72);

        expect(ctx.moveToByPrecision).toHaveBeenCalledWith(226, 72);
        expect(ctx.lineToByPrecision).toHaveBeenCalledWith(226, 572);
        expect(ctx.stroke).toHaveBeenCalledTimes(1);
    });

    it('aligns table cell background to precise start and end edges', () => {
        const skeleton = { getSkeletonData: () => ({ pages: [] }) } as any;
        const documents = new Documents('docs-background-precision', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        const cell = createPage(DocumentSkeletonPageType.CELL, 'cell-background-precision');
        cell.marginLeft = 0;
        cell.marginTop = 0;
        cell.pageWidth = 10.25;
        cell.pageHeight = 6.25;
        const noBorder = { color: { rgb: 'transparent' }, width: { v: 0 } };
        const row = {
            cells: [cell],
            rowSource: {
                tableCells: [{
                    backgroundColor: { rgb: '#bf125d' },
                    borderTop: noBorder,
                    borderBottom: noBorder,
                    borderLeft: noBorder,
                    borderRight: noBorder,
                }],
            },
        } as any;
        cell.parent = row;
        (documents as any)._drawLiquid = { x: 0.25, y: 0.25 };

        const ctx = {
            save: vi.fn(),
            restore: vi.fn(),
            getScale: vi.fn(() => ({ scaleX: 2, scaleY: 2 })),
            fillRect: vi.fn(),
            fillRectByPrecision: vi.fn(),
            setLineWidthByPrecision: vi.fn(),
            beginPath: vi.fn(),
            moveToByPrecision: vi.fn(),
            lineToByPrecision: vi.fn(),
            setLineDash: vi.fn(),
            stroke: vi.fn(),
            closePathByEnv: vi.fn(),
            set fillStyle(_value: string) {},
            set strokeStyle(_value: string) {},
        } as any;

        (documents as any)._drawTableCellBordersAndBg(ctx, { marginLeft: 0, marginTop: 0 }, cell);

        expect(ctx.fillRect).toHaveBeenCalledWith(0.5, 0.5, 10, 6);
        expect(ctx.fillRectByPrecision).not.toHaveBeenCalled();

        documents.dispose();
    });

    it('draws a docs workspace background behind traditional pages', () => {
        const page = createPage(DocumentSkeletonPageType.BODY, '');
        const skeleton = {
            getSkeletonData: () => ({ pages: [page] }),
            getViewModel: () => ({
                getDataModel: () => ({
                    getSnapshot: () => ({
                        documentStyle: {
                            documentFlavor: DocumentFlavor.TRADITIONAL,
                        },
                    }),
                }),
            }),
        } as any;
        const docBackground = new DocBackground('docs-background', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 20,
            pageMarginTop: 20,
        });
        docBackground.resize(260, 480);

        const rectDraw = vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
        vi.spyOn(Path, 'drawWith').mockImplementation(() => {});

        const translate = vi.fn();
        docBackground.draw({
            restore: vi.fn(),
            save: vi.fn(),
            translate,
        } as any, {
            viewBound: { left: 100, top: 50, right: 700, bottom: 450 },
            cacheBound: { left: 80, top: 30, right: 760, bottom: 490 },
        } as any);

        expect(rectDraw).toHaveBeenCalledTimes(2);
        expect(rectDraw.mock.calls[0][1]).toMatchObject({
            width: 680,
            height: 460,
        });
        expect(translate.mock.calls[0]).toEqual([80, 30]);

        docBackground.dispose();
    });

    it('draws DOCX page background images on every traditional page', () => {
        const firstPage = createPage(DocumentSkeletonPageType.BODY, 'first');
        const secondPage = createPage(DocumentSkeletonPageType.BODY, 'second');
        const backgroundImage = { complete: true };
        vi.spyOn(document, 'createElement').mockReturnValue(backgroundImage as any);
        const skeleton = {
            getSkeletonData: () => ({ pages: [firstPage, secondPage] }),
            getViewModel: () => ({
                getDataModel: () => ({
                    getSnapshot: () => ({
                        documentStyle: {
                            documentFlavor: DocumentFlavor.TRADITIONAL,
                            background: {
                                source: 'data:image/png;base64,background',
                            },
                        },
                    }),
                }),
            }),
        } as any;
        const docBackground = new DocBackground('docs-background-docx', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 20,
            pageMarginTop: 20,
        });

        vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
        vi.spyOn(Path, 'drawWith').mockImplementation(() => {});
        const drawImage = vi.fn();

        docBackground.draw({
            restore: vi.fn(),
            save: vi.fn(),
            translate: vi.fn(),
            drawImage,
        } as any);

        expect(drawImage).toHaveBeenCalledTimes(2);
        expect(drawImage).toHaveBeenNthCalledWith(1, backgroundImage, 0, 0, 200, 420);
        expect(drawImage).toHaveBeenNthCalledWith(2, backgroundImage, 0, 0, 200, 420);

        docBackground.dispose();
    });

    it('treats unspecified document flavor as traditional when drawing the page background', () => {
        const page = createPage(DocumentSkeletonPageType.BODY, '');
        const skeleton = {
            getSkeletonData: () => ({ pages: [page] }),
            getViewModel: () => ({
                getDataModel: () => ({
                    getSnapshot: () => ({
                        documentStyle: {
                            documentFlavor: DocumentFlavor.UNSPECIFIED,
                        },
                    }),
                }),
            }),
        } as any;
        const docBackground = new DocBackground('docs-background-unspecified', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 20,
            pageMarginTop: 20,
        });
        docBackground.resize(260, 480);

        const rectDraw = vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
        vi.spyOn(Path, 'drawWith').mockImplementation(() => {});

        docBackground.draw({
            restore: vi.fn(),
            save: vi.fn(),
            translate: vi.fn(),
        } as any);

        expect(rectDraw).toHaveBeenCalledTimes(2);

        docBackground.dispose();
    });

    it('draws the docs workspace background for modern documents', () => {
        const page = createPage(DocumentSkeletonPageType.BODY, '');
        const skeleton = {
            getSkeletonData: () => ({ pages: [page] }),
            getViewModel: () => ({
                getDataModel: () => ({
                    getSnapshot: () => ({
                        documentStyle: {
                            documentFlavor: DocumentFlavor.MODERN,
                        },
                    }),
                }),
            }),
        } as any;
        const docBackground = new DocBackground('docs-background-modern', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 20,
            pageMarginTop: 20,
        });
        docBackground.resize(260, 480);

        const rectDraw = vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
        vi.spyOn(Path, 'drawWith').mockImplementation(() => {});

        const translate = vi.fn();
        docBackground.draw({
            restore: vi.fn(),
            save: vi.fn(),
            translate,
        } as any, {
            viewBound: { left: 120, top: 60, right: 640, bottom: 420 },
            cacheBound: { left: 90, top: 40, right: 700, bottom: 480 },
        } as any);

        expect(rectDraw).toHaveBeenCalledTimes(1);
        expect(rectDraw.mock.calls[0][1]).toMatchObject({
            width: 610,
            height: 440,
        });
        expect(translate.mock.calls[0]).toEqual([90, 40]);

        docBackground.dispose();
    });

    it('uses configured transparent fills for embedded editor backgrounds', () => {
        const page = createPage(DocumentSkeletonPageType.BODY, '');
        const skeleton = {
            getSkeletonData: () => ({ pages: [page] }),
            getViewModel: () => ({
                getDataModel: () => ({
                    getSnapshot: () => ({
                        documentStyle: {
                            documentFlavor: DocumentFlavor.TRADITIONAL,
                        },
                    }),
                }),
            }),
        } as any;
        const docBackground = new DocBackground('docs-background-editor', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 20,
            pageMarginTop: 20,
            backgroundFillColor: 'transparent',
            pageFillColor: 'transparent',
            pageStrokeColor: 'transparent',
            marginStrokeColor: 'transparent',
        });
        docBackground.resize(260, 480);

        const rectDraw = vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
        vi.spyOn(Path, 'drawWith').mockImplementation(() => {});

        docBackground.draw({
            restore: vi.fn(),
            save: vi.fn(),
            translate: vi.fn(),
        } as any);

        expect(rectDraw.mock.calls.map(([, props]) => props.fill)).toEqual([
            'transparent',
            'transparent',
        ]);
        expect(rectDraw.mock.calls[1][1].stroke).toBe('transparent');
        expect((Path.drawWith as any).mock.calls[0][1].stroke).toBe('transparent');

        docBackground.dispose();
    });

    it('draws unspecified table borders with the default table grid color', () => {
        const skeleton = { getSkeletonData: () => ({ pages: [] }) } as any;
        const documents = new Documents('docs-border-default', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        const cell = createPage(DocumentSkeletonPageType.CELL, 'cell-seg');
        cell.marginLeft = 0;
        cell.marginTop = 0;
        cell.pageWidth = 120;
        cell.pageHeight = 60;
        const row = {
            cells: [cell],
            rowSource: {
                tableCells: [{}],
            },
        } as any;
        cell.parent = row;
        (documents as any)._drawLiquid = { x: 0, y: 0 };

        const strokeStyles: string[] = [];
        const ctx = {
            save: vi.fn(),
            restore: vi.fn(),
            fillRectByPrecision: vi.fn(),
            setLineWidthByPrecision: vi.fn(),
            beginPath: vi.fn(),
            moveToByPrecision: vi.fn(),
            lineToByPrecision: vi.fn(),
            setLineDash: vi.fn(),
            stroke: vi.fn(),
            closePathByEnv: vi.fn(),
            set strokeStyle(value: string) {
                strokeStyles.push(value);
            },
        } as any;

        (documents as any)._drawTableCellBordersAndBg(ctx, { marginLeft: 0, marginTop: 0 }, cell);

        expect(strokeStyles).toEqual(['#c7c9cc', '#c7c9cc', '#c7c9cc', '#c7c9cc']);

        documents.dispose();
    });

    it.each([
        { a: 1, d: 1, e: 0, f: 0 },
        { a: 1.25, d: 1.25, e: 0.35, f: 0.7 },
        { a: 2, d: 2, e: 1.1, f: 2.3 },
    ])('paints thin Word paragraph borders with solid device-pixel edges at $a/$d scale', ({ a, d, e, f }) => {
        const bed = createParagraphLayoutTestBed('Paragraph', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        const documents = bed.injector.createInstance(Documents, 'pixel-paragraph-border', skeleton);
        const page = createPage(DocumentSkeletonPageType.BODY, '');
        const line = page.sections[0].columns[0].lines[1];
        line.borderTop = { color: { rgb: '#000000' }, width: 2 / 3 };
        line.borderBottom = undefined;
        const border = { ...line.borderTop };
        (documents as any)._drawLiquid = { x: 0.2, y: 0.3 };
        const ctx = canvas.getContext();
        ctx.setTransform(a, 0, 0, d, e, f);
        const move = vi.spyOn(ctx, 'moveTo');
        const end = vi.spyOn(ctx, 'lineTo');
        let paintedWidth = 0;
        vi.spyOn(ctx, 'stroke').mockImplementation(() => {
            paintedWidth = ctx.lineWidth * d;
        });
        try {
            (documents as any)._drawParagraphBorders(ctx, page, line, 72);
            expect(paintedWidth).toBeGreaterThanOrEqual(1);
            expect(Math.abs(paintedWidth - border.width! * d)).toBeLessThanOrEqual(0.5);
            const center = move.mock.calls[0][1] * d + f;
            expect(center - paintedWidth / 2).toBeCloseTo(Math.round(center - paintedWidth / 2), 10);
            expect(center + paintedWidth / 2).toBeCloseTo(Math.round(center + paintedWidth / 2), 10);
            expect(end.mock.calls[0][1]).toBe(move.mock.calls[0][1]);
            expect(line.borderTop).toEqual(border);
            expect(ctx.getTransform()).toMatchObject({ a, b: 0, c: 0, d, e, f });
        } finally {
            documents.dispose();
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([DocumentFlavor.MODERN, DocumentFlavor.TRADITIONAL].flatMap((documentFlavor) =>
        [false, true].flatMap((between) => [false, true].map((materializedAfter) => ({ documentFlavor, between, materializedAfter })))
    ))('positions measured Word separator after paragraph spacing ($documentFlavor/$between/$materializedAfter)', ({ documentFlavor, between, materializedAfter }) => {
        const bed = createParagraphLayoutTestBed('Paragraph', { documentStyle: { documentFlavor } });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        const documents = bed.injector.createInstance(Documents, 'paragraph-separator-spacing', skeleton);
        const page = createPage(DocumentSkeletonPageType.BODY, '');
        const line = page.sections[0].columns[0].lines[1];
        const border = { color: { rgb: '#000000' }, width: 1, padding: 4, dashStyle: DashStyleType.SOLID };
        line.borderTop = line.borderLeft = line.borderRight = undefined;
        line.borderBetween = between ? border : undefined;
        line.borderBottom = between ? undefined : border;
        line.marginTop = line.paddingTop = 0;
        line.borderBottomSpace = 5;
        Reflect.set(documents, '_drawLiquid', { x: 0, y: -page.marginTop });
        const ctx = canvas.getContext();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const end = vi.spyOn(ctx, 'lineTo');
        try {
            const positions = [0, 8].map((after) => {
                line.spaceBelowApply = after;
                line.marginBottom = materializedAfter ? after : 0;
                line.lineHeight = 20 + line.marginBottom;
                Reflect.get(documents, '_drawParagraphBorders').call(documents, ctx, page, line, 72);
                return end.mock.calls[end.mock.calls.length - 1][1];
            });
            const expected = documentFlavor === DocumentFlavor.TRADITIONAL && between
                ? wordParagraphSeparators.actualWordSeparatorAfterSpacingShiftPixels
                : 0;
            expect(Math.abs(positions[1] - positions[0] - expected)).toBeLessThan(wordParagraphSeparators.coordinateTolerancePixels);
        } finally {
            documents.dispose();
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('paints the thick stroke, gap and thin stroke of a Word compound paragraph border', () => {
        const text = 'Paragraph';
        const border = {
            color: { rgb: '#112233' },
            width: 4,
            padding: 4 / 3,
            dashStyle: DashStyleType.SOLID,
            style: 'thinThickSmallGap',
        };
        const bed = createParagraphLayoutTestBed(text, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: { paragraphs: [{
                startIndex: text.length,
                paragraphId: 'compound-border',
                paragraphStyle: { borderBottom: border, lineSpacing: 20, spacingRule: SpacingRule.EXACT },
            }] },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        const documents = bed.injector.createInstance(Documents, 'compound-paragraph-border', skeleton);
        const context = canvas.getContext();
        const move = vi.spyOn(context, 'moveTo');
        const nativeStroke = context.stroke.bind(context);
        const strokes: Array<{ width: number; y: number }> = [];
        const stroke = vi.spyOn(context, 'stroke').mockImplementation((path) => {
            if (context.strokeStyle === border.color.rgb && move.mock.lastCall) {
                strokes.push({ width: context.lineWidth, y: move.mock.lastCall[1] });
            }
            nativeStroke(path);
        });
        try {
            skeleton.calculate();
            documents.draw(context);
            expect(strokes.map(({ width }) => width)).toEqual([4, 1]);
            expect(strokes[1].y - strokes[0].y).toBeCloseTo(3.5);
        } finally {
            move.mockRestore();
            stroke.mockRestore();
            documents.dispose();
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([
        { traditional: false, cleared: false },
        { traditional: false, cleared: true },
        { traditional: true, cleared: false },
        { traditional: true, cleared: true },
    ])('draws rotated paragraph borders with mode-specific clearance: %s', ({ traditional, cleared }) => {
        const skeleton = { getSkeletonData: () => ({ pages: [] }) } as any;
        const documents = new Documents('docs-paragraph-border', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        vi.spyOn(documents as any, '_getDocumentFlavor').mockReturnValue(
            traditional ? DocumentFlavor.TRADITIONAL : DocumentFlavor.MODERN
        );
        const page = createPage(DocumentSkeletonPageType.BODY, '');
        const line = page.sections[0].columns[0].lines[1];
        line.paragraphPaddingLeft = 8;
        line.paragraphPaddingRight = 12;
        line.borderTop = {
            color: { rgb: 'auto' },
            width: 1,
            padding: 3,
            dashStyle: DashStyleType.DOT,
        };
        line.borderBottom = {
            color: { rgb: '#444444' },
            width: 4,
            padding: 6,
            dashStyle: DashStyleType.DASH,
        };
        line.borderLeft = {
            color: { rgb: '#222222' },
            width: 2,
            padding: 4,
            dashStyle: DashStyleType.SOLID,
        };
        line.borderRight = {
            color: { rgb: '#333333' },
            width: 3,
            padding: 5,
            dashStyle: DashStyleType.DASH,
        };
        if (cleared) {
            for (const border of [line.borderTop, line.borderBottom, line.borderLeft, line.borderRight]) {
                border.width = 0;
            }
        }
        (documents as any)._drawLiquid = { x: 0, y: 0 };

        const strokeStyles: string[] = [];
        const ctx = {
            getTransform: () => ({ a: 1, b: 1, c: 0, d: 1, e: 0, f: 0 }),
            save: vi.fn(),
            restore: vi.fn(),
            setLineWidthByPrecision: vi.fn(),
            beginPath: vi.fn(),
            moveToByPrecision: vi.fn(),
            lineToByPrecision: vi.fn(),
            setLineDash: vi.fn(),
            stroke: vi.fn(),
            closePathByEnv: vi.fn(),
            set strokeStyle(value: string) {
                strokeStyles.push(value);
            },
        } as any;

        (documents as any)._drawParagraphBorders(ctx, page, line, 72);

        if (cleared) {
            expect(ctx.stroke).not.toHaveBeenCalled();
            expect(ctx.setLineWidthByPrecision).not.toHaveBeenCalled();
            documents.dispose();
            return;
        }

        expect(ctx.setLineWidthByPrecision.mock.calls).toEqual([[1], [4], [2], [3]]);
        expect(ctx.setLineDash.mock.calls).toEqual([[[2]], [[6]], [[0]], [[6]]]);
        expect(ctx.lineToByPrecision.mock.calls).toEqual([
            [traditional ? 78.5 : 75, 7],
            [traditional ? 78.5 : 75, 35],
            [traditional ? 11 : 14, 35],
            [traditional ? 78.5 : 75, 35],
        ]);
        expect(strokeStyles).toEqual(['rgb(0,0,0)', '#444444', '#222222', '#333333']);
        expect(ctx.stroke).toHaveBeenCalledTimes(4);

        documents.dispose();
    });

    it.each([
        { sideWidth: null, left: 8, right: 84 },
        { sideWidth: undefined, left: 7.5, right: 84.5 },
        { sideWidth: 0, left: 8, right: 84 },
        { sideWidth: 8, left: 4, right: 88 },
    ])('keeps rotated Word paragraph clearance independent of the side stroke: %s', ({ sideWidth, left, right }) => {
        const documents = new Documents('docs-paragraph-clearance', { getSkeletonData: () => ({ pages: [] }) } as any);
        vi.spyOn(documents as any, '_getDocumentFlavor').mockReturnValue(DocumentFlavor.TRADITIONAL);
        const page = createPage(DocumentSkeletonPageType.BODY, '');
        const line = page.sections[0].columns[0].lines[1];
        line.borderTop = { color: { rgb: '#000000' }, width: 1 };
        if (sideWidth !== null) {
            line.borderLeft = { color: { rgb: '#000000' }, width: sideWidth };
            line.borderRight = { color: { rgb: '#000000' }, width: sideWidth };
        }
        (documents as any)._drawLiquid = { x: 0, y: 0 };
        const ctx = {
            getTransform: () => ({ a: 1, b: 1, c: 0, d: 1, e: 0, f: 0 }),
            save: vi.fn(),
            restore: vi.fn(),
            setLineWidthByPrecision: vi.fn(),
            beginPath: vi.fn(),
            moveToByPrecision: vi.fn(),
            lineToByPrecision: vi.fn(),
            setLineDash: vi.fn(),
            stroke: vi.fn(),
            closePathByEnv: vi.fn(),
        } as any;
        (documents as any)._drawParagraphBorders(ctx, page, line, 72);
        expect(ctx.moveToByPrecision.mock.calls[0][0]).toBe(left);
        expect(ctx.lineToByPrecision.mock.calls[0][0]).toBe(right);
        documents.dispose();
    });

    it('limits paragraph backgrounds to the current column width', () => {
        const skeleton = { getSkeletonData: () => ({ pages: [] }) } as any;
        const documents = new Documents('docs-paragraph-background', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        const page = createPage(DocumentSkeletonPageType.BODY, '');
        const line = page.sections[0].columns[0].lines[1];
        line.backgroundColor = { rgb: '#ffeecc' };
        (documents as any)._drawLiquid = { x: 0, y: 0 };

        const ctx = {
            save: vi.fn(),
            restore: vi.fn(),
            fillRect: vi.fn(),
            getScale: () => ({ scaleX: 1, scaleY: 1 }),
            set fillStyle(_value: string) {},
        } as any;

        (documents as any)._drawLineBackground(ctx, page, line, 72);

        expect(ctx.fillRect).toHaveBeenCalledWith(10, 9, 72, 20);

        documents.dispose();
    });

    it('draws each physical table grid line only once', () => {
        const skeleton = { getSkeletonData: () => ({ pages: [] }) } as any;
        const documents = new Documents('docs-border-canonical', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        const cells = Array.from({ length: 4 }, (_, index) => {
            const cell = createPage(DocumentSkeletonPageType.CELL, `cell-${index}`);
            cell.marginLeft = 0;
            cell.marginTop = 0;
            cell.pageWidth = 50;
            cell.pageHeight = 30;
            return cell;
        });
        const row0 = {
            cells: [cells[0], cells[1]],
            index: 0,
            rowSource: { tableCells: [{}, {}] },
        } as any;
        const row1 = {
            cells: [cells[2], cells[3]],
            index: 1,
            rowSource: { tableCells: [{}, {}] },
        } as any;
        const table = { rows: [row0, row1] } as any;
        row0.parent = table;
        row1.parent = table;
        cells[0].parent = row0;
        cells[1].parent = row0;
        cells[2].parent = row1;
        cells[3].parent = row1;

        let currentSegment = '';
        const drawnSegments: string[] = [];
        const ctx = {
            save: vi.fn(),
            restore: vi.fn(),
            fillRectByPrecision: vi.fn(),
            setLineWidthByPrecision: vi.fn(),
            beginPath: vi.fn(),
            moveToByPrecision: vi.fn((x: number, y: number) => {
                currentSegment = `${x},${y}`;
            }),
            lineToByPrecision: vi.fn((x: number, y: number) => {
                currentSegment += `-${x},${y}`;
                drawnSegments.push(currentSegment);
            }),
            setLineDash: vi.fn(),
            stroke: vi.fn(),
            closePathByEnv: vi.fn(),
            set strokeStyle(_value: string) {},
        } as any;

        [
            { cell: cells[0], x: 0, y: 0 },
            { cell: cells[1], x: 50, y: 0 },
            { cell: cells[2], x: 0, y: 30 },
            { cell: cells[3], x: 50, y: 30 },
        ].forEach(({ cell, x, y }) => {
            (documents as any)._drawLiquid = { x, y };
            (documents as any)._drawTableCellBordersAndBg(ctx, { marginLeft: 0, marginTop: 0 }, cell);
        });

        expect(ctx.stroke).toHaveBeenCalledTimes(12);
        expect(new Set(drawnSegments).size).toBe(12);

        documents.dispose();
    });

    it('closes the exposed top of a wider row without redrawing its shared edge', () => {
        const documents = new Documents('docs-omitted-grid', {
            getSkeletonData: () => ({ pages: [] }),
        } as any);
        const none = { color: { rgb: 'transparent' }, width: { v: 0 } };
        const top = { color: { rgb: '#000000' }, width: { v: 1 } };
        const rows = [0, 1].map((index) => {
            const cell = createPage(DocumentSkeletonPageType.CELL, `omitted-${index}`);
            cell.left = index === 0 ? 10 : 0;
            cell.pageWidth = index === 0 ? 80 : 100;
            cell.pageHeight = 30;
            const row = {
                index,
                cells: [cell],
                rowSource: { tableCells: [{
                    borderTop: index === 0 ? none : top,
                    borderBottom: none,
                    borderLeft: none,
                    borderRight: none,
                }] },
            } as any;
            cell.parent = row;
            return row;
        });
        const table = { rows };
        rows.forEach((row) => {
            row.parent = table;
        });
        const ctx = {
            save: vi.fn(),
            restore: vi.fn(),
            setLineWidthByPrecision: vi.fn(),
            setLineDash: vi.fn(),
            beginPath: vi.fn(),
            closePathByEnv: vi.fn(),
            stroke: vi.fn(),
            moveToByPrecision: vi.fn(),
            lineToByPrecision: vi.fn(),
        } as any;
        for (const row of rows) {
            (documents as any)._drawLiquid = { x: row.cells[0].left, y: row.index * 30 };
            (documents as any)._drawTableCellBordersAndBg(ctx, { marginLeft: 0, marginTop: 0 }, row.cells[0]);
        }
        expect(ctx.moveToByPrecision.mock.calls).toEqual([[10, 30], [0, 30], [90, 30]]);
        expect(ctx.lineToByPrecision.mock.calls).toEqual([[90, 30], [10, 30], [100, 30]]);
        documents.dispose();
    });

    it('uses neighboring table cell borders for internal canonical edges', () => {
        const skeleton = { getSkeletonData: () => ({ pages: [] }) } as any;
        const documents = new Documents('docs-border-neighbor', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        const cells = Array.from({ length: 2 }, (_, index) => {
            const cell = createPage(DocumentSkeletonPageType.CELL, `neighbor-cell-${index}`);
            cell.marginLeft = 0;
            cell.marginTop = 0;
            cell.pageWidth = 50;
            cell.pageHeight = 30;
            return cell;
        });
        const noBorder = { color: { rgb: 'transparent' }, width: { v: 0 } };
        const row = {
            cells,
            index: 0,
            rowSource: {
                tableCells: [
                    {
                        borderTop: noBorder,
                        borderBottom: noBorder,
                        borderLeft: noBorder,
                    },
                    {
                        borderTop: noBorder,
                        borderBottom: noBorder,
                        borderLeft: { color: { rgb: '#ff0000' }, width: { v: 3 } },
                        borderRight: noBorder,
                    },
                ],
            },
        } as any;
        const table = { rows: [row] } as any;
        row.parent = table;
        cells[0].parent = row;
        cells[1].parent = row;

        const strokeStyles: string[] = [];
        const lineWidths: number[] = [];
        const ctx = {
            save: vi.fn(),
            restore: vi.fn(),
            fillRectByPrecision: vi.fn(),
            setLineWidthByPrecision: vi.fn((width: number) => lineWidths.push(width)),
            beginPath: vi.fn(),
            moveToByPrecision: vi.fn(),
            lineToByPrecision: vi.fn(),
            setLineDash: vi.fn(),
            stroke: vi.fn(),
            closePathByEnv: vi.fn(),
            set strokeStyle(value: string) {
                strokeStyles.push(value);
            },
        } as any;

        [
            { cell: cells[0], x: 0 },
            { cell: cells[1], x: 50 },
        ].forEach(({ cell, x }) => {
            (documents as any)._drawLiquid = { x, y: 0 };
            (documents as any)._drawTableCellBordersAndBg(ctx, { marginLeft: 0, marginTop: 0 }, cell);
        });

        expect(ctx.stroke).toHaveBeenCalledTimes(1);
        expect(lineWidths).toEqual([3]);
        expect(strokeStyles).toEqual(['#ff0000']);

        documents.dispose();
    });

    it.each([0, 6])('paints separate cell borders and leaves the authored spacing unshaded (%s px)', (cellSpacing) => {
        const T = DataStreamTreeTokenType;
        const row = `${T.TABLE_ROW_START}${['A', 'B'].map((text) => `${T.TABLE_CELL_START}${text}${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}`).join('')}${T.TABLE_ROW_END}`;
        const stream = `${T.TABLE_START}${row}${row}${T.TABLE_END}`;
        const dataStream = `${stream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const univer = new Univer();
        const border = { color: { rgb: '#112233' }, width: { v: 2 } };
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'separated-cell-ink',
            body: {
                dataStream,
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH
                    ? [{ startIndex, paragraphId: `p-${startIndex}`, paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 16 } }]
                    : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK ? [{ startIndex, sectionId: `s-${startIndex}` }] : []),
                tables: [{ startIndex: 0, endIndex: stream.length, tableId: 'spaced' }],
            },
            tableSource: { spaced: {
                tableId: 'spaced',
                align: TableAlignmentType.START,
                indent: { v: 0 },
                textWrap: TableTextWrapType.NONE,
                position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
                cellSpacing: { v: cellSpacing },
                cellMargin: { start: { v: 0 }, end: { v: 0 }, top: { v: 0 }, bottom: { v: 0 } },
                tableColumns: [100, 100].map((width) => ({ size: { type: TableSizeType.SPECIFIED, width: { v: width } } })),
                tableRows: [0, 1].map(() => ({
                    trHeight: { hRule: TableRowHeightRule.EXACT, val: { v: 20 } },
                    tableCells: [0, 1].map(() => ({ borderTop: border, borderBottom: border, borderLeft: border, borderRight: border, backgroundColor: { rgb: '#ffeecc' } })),
                })),
            } },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 300, height: 300 }, marginLeft: 20, marginRight: 20, marginTop: 20, marginBottom: 20 },
        });
        const view = univer.__getInjector().createInstance(DocumentViewModel, model);
        const skeleton = DocumentSkeleton.create(view, univer.__getInjector().get(LocaleService));
        const documents = univer.__getInjector().createInstance(Documents, 'separated-cell-ink', skeleton, { pageLayoutType: PageLayoutType.VERTICAL, pageMarginLeft: 0, pageMarginTop: 0 });
        const ctx = canvas.getContext();
        const strokes = vi.spyOn(ctx, 'stroke');
        const rectangles = vi.spyOn(ctx, 'rect');
        const before = JSON.stringify(model.getSnapshot());
        try {
            skeleton.calculate();
            documents.draw(ctx);
            expect(strokes).toHaveBeenCalledTimes(20);
            const backgrounds = rectangles.mock.calls.filter(([, , width, height]) => width === 97 - cellSpacing * 3 && height === 22);
            expect(backgrounds).toHaveLength(4);
            expect(backgrounds[1][0] - backgrounds[0][0] - backgrounds[0][2]).toBe(cellSpacing * 2 + 2);
            expect(backgrounds[2][1] - backgrounds[0][1] - backgrounds[0][3]).toBe(cellSpacing * 2 + 2);
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            rectangles.mockRestore();
            strokes.mockRestore();
            documents.dispose();
            skeleton.dispose();
            view.dispose();
            univer.dispose();
        }
    });

    it('batches adjacent table cell backgrounds into a shared path', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        bodyPage.marginLeft = 0;
        bodyPage.marginTop = 0;
        const cells = Array.from({ length: 2 }, (_, index) => {
            const cell = createPage(DocumentSkeletonPageType.CELL, `background-batch-cell-${index}`);
            cell.marginLeft = 0;
            cell.marginTop = 0;
            cell.pageWidth = 10.25;
            cell.pageHeight = 6.25;
            cell.left = index * 10.25;
            return cell;
        });
        const noBorder = { color: { rgb: 'transparent' }, width: { v: 0 } };
        const row = {
            cells,
            index: 0,
            height: 6.25,
            top: 0,
            rowSource: {
                tableCells: [
                    {
                        backgroundColor: { rgb: '#000000' },
                        borderTop: noBorder,
                        borderBottom: noBorder,
                        borderLeft: noBorder,
                        borderRight: noBorder,
                    },
                    {
                        backgroundColor: { rgb: '#000000' },
                        borderTop: noBorder,
                        borderBottom: noBorder,
                        borderLeft: noBorder,
                        borderRight: noBorder,
                    },
                ],
            },
        } as any;
        const table = {
            rows: [row],
            width: 20.5,
            height: 6.25,
            top: 0.25,
            left: 0.25,
            tableId: 'table-background-batch',
            tableSource: {},
            parent: bodyPage,
        } as any;
        row.parent = table;
        cells.forEach((cell) => {
            cell.parent = row;
        });
        bodyPage.skeTables.set('table-background-batch', table);

        const documents = new Documents('docs-background-batch', {
            getSkeletonData: () => ({ pages: [bodyPage] }),
        } as any, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });

        const rects: Array<[number, number, number, number]> = [];
        const fillStyles: string[] = [];
        const ctx = {
            save: vi.fn(),
            restore: vi.fn(),
            getScale: vi.fn(() => ({ scaleX: 2, scaleY: 2 })),
            beginPath: vi.fn(),
            rect: vi.fn((x: number, y: number, width: number, height: number) => rects.push([x, y, width, height])),
            fill: vi.fn(),
            closePath: vi.fn(),
            set fillStyle(value: string) {
                fillStyles.push(value);
            },
        } as any;

        vi.spyOn(documents as any, '_drawTableCell').mockImplementation(() => {});

        (documents as any)._drawTable(
            ctx,
            bodyPage,
            bodyPage.skeTables,
            [],
            null,
            [],
            [],
            {} as any,
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 }
        );

        expect(fillStyles).toEqual(['#000000']);
        expect(ctx.fill).toHaveBeenCalledTimes(1);
        expect(rects).toEqual([
            [0.5, 0.5, 10, 6],
            [10.5, 0.5, 10.5, 6],
        ]);

        documents.dispose();
    });

    it.each([
        { pageType: DocumentSkeletonPageType.BODY, printing: true, hasViewport: true },
        { pageType: DocumentSkeletonPageType.HEADER, printing: true, hasViewport: true },
        { pageType: DocumentSkeletonPageType.FOOTER, printing: true, hasViewport: true },
        { pageType: DocumentSkeletonPageType.BODY, printing: true, hasViewport: false },
        { pageType: DocumentSkeletonPageType.HEADER, printing: true, hasViewport: false },
        { pageType: DocumentSkeletonPageType.FOOTER, printing: true, hasViewport: false },
        { pageType: DocumentSkeletonPageType.BODY, printing: false, hasViewport: true },
        { pageType: DocumentSkeletonPageType.BODY, printing: false, hasViewport: false },
    ])('keeps table editor viewports out of print: $pageType, printing=$printing, viewport=$hasViewport', ({ pageType, printing, hasViewport }) => {
        const bed = createParagraphLayoutTestBed('Table', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        const documents = bed.injector.createInstance(Documents, 'print-table-viewport', skeleton);
        const page = createPage(pageType, '');
        attachTable(page);
        const table = page.skeTables.get('table-1')!;
        table.width = 260;
        const cell = table.rows[0].cells[0];
        cell.left = 0;
        cell.pageWidth = 260;
        cell.sections = [];
        const provider = vi.fn(() => hasViewport
            ? {
                contentWidth: 260,
                scrollLeft: 80,
                viewportWidth: 120,
            }
            : null);
        setDocsTableRenderViewportProvider(provider);
        const ctx = printing
            ? bed.injector.createInstance(UniverPrintingContext, canvas.getContext()._context)
            : canvas.getContext();
        const rect = vi.spyOn(ctx, 'rectByPrecision');
        const stroke = vi.spyOn(ctx, 'stroke');
        try {
            (documents as any)._drawTable(
                ctx,
                page,
                page.skeTables,
                [],
                null,
                [],
                [],
                Vector2.create(0, 0),
                0,
                0,
                {},
                { scaleX: 1, scaleY: 1 }
            );
            const viewportWidth = hasViewport ? 120 : 168;
            const editorClip = [20, 30, viewportWidth + 4, 64];
            if (printing) {
                expect(provider).not.toHaveBeenCalled();
                expect(rect.mock.calls).not.toContainEqual(editorClip);
                expect(rect.mock.calls).toContainEqual([22, 32, 260, 60]);
            } else {
                expect(provider).toHaveBeenCalledOnce();
                expect(rect.mock.calls).toContainEqual(editorClip);
                expect(rect.mock.calls).toContainEqual([hasViewport ? -58 : 22, 32, 260, 60]);
            }
            expect(stroke).toHaveBeenCalledTimes(4);
        } finally {
            documents.dispose();
            skeleton.dispose();
            bed.viewModel.dispose();
        }
    });

    it('uses the document unit id to apply table horizontal viewport while drawing', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        attachTable(bodyPage);

        const skeleton = {
            getViewModel: () => ({
                getDataModel: () => ({
                    getUnitId: () => 'doc-unit-1',
                }),
            }),
        } as any;
        const documents = new Documents('not-the-unit-id', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });

        const queriedUnitIds: string[] = [];
        setDocsTableRenderViewportProvider((unitId, tableId) => {
            queriedUnitIds.push(`${unitId}:${tableId}`);
            if (unitId !== 'doc-unit-1' || tableId !== 'table-1') {
                return null;
            }

            return {
                contentWidth: 240,
                leadingInsetLeft: 40,
                scrollLeft: 80,
                viewportWidth: 120,
            };
        });

        const ctx = {
            save: vi.fn(),
            restore: vi.fn(),
            getScale: vi.fn(() => ({ scaleX: 1, scaleY: 1 })),
            beginPath: vi.fn(),
            rect: vi.fn(),
            fill: vi.fn(),
            rectByPrecision: vi.fn(),
            closePath: vi.fn(),
            clip: vi.fn(),
            set fillStyle(_value: string) {},
        } as any;

        const translateCalls: Array<[number | undefined, number | undefined]> = [];
        const liquid = (documents as any)._drawLiquid;
        vi.spyOn(liquid, 'translate').mockImplementation((...args: unknown[]) => {
            const [x, y] = args as [number | undefined, number | undefined];
            translateCalls.push([x, y]);
            liquid.translateBy(liquid.x + (x ?? 0), liquid.y + (y ?? 0));
        });
        vi.spyOn(documents as any, '_drawTableCell').mockImplementation(() => {});

        (documents as any)._drawTable(
            ctx,
            bodyPage,
            bodyPage.skeTables,
            [],
            null,
            [],
            [],
            {} as any,
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 }
        );

        expect(queriedUnitIds).toEqual(['doc-unit-1:table-1']);
        expect(ctx.clip).toHaveBeenCalledTimes(1);
        expect(ctx.rectByPrecision).toHaveBeenCalledWith(-20, 30, 124, 64);
        expect(translateCalls).toContainEqual([-80, 0]);

        documents.dispose();
    });

    it('clips oversized tables on first render before a table viewport state exists', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        attachTable(bodyPage);
        const table = bodyPage.skeTables.get('table-1')!;
        table.width = 260;
        table.rows[0].cells[0].pageWidth = 260;

        const documents = new Documents('docs-main', {
            getSkeletonData: () => ({ pages: [bodyPage] }),
            getViewModel: () => ({
                getSnapshot: () => ({
                    documentStyle: {
                        documentFlavor: DocumentFlavor.TRADITIONAL,
                    },
                }),
            }),
        } as any, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });

        const ctx = {
            save: vi.fn(),
            restore: vi.fn(),
            getScale: vi.fn(() => ({ scaleX: 1, scaleY: 1 })),
            beginPath: vi.fn(),
            rect: vi.fn(),
            fill: vi.fn(),
            rectByPrecision: vi.fn(),
            closePath: vi.fn(),
            clip: vi.fn(),
            set fillStyle(_value: string) {},
        } as any;

        vi.spyOn(documents as any, '_drawTableCell').mockImplementation(() => {});

        (documents as any)._drawTable(
            ctx,
            bodyPage,
            bodyPage.skeTables,
            [],
            null,
            [],
            [],
            {} as any,
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 }
        );

        expect(ctx.clip).toHaveBeenCalledTimes(1);
        expect(ctx.rectByPrecision).toHaveBeenCalledWith(20, 30, 172, 64);

        documents.dispose();
    });

    it('does not clip traditional tables with a model width that extend into margins', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        attachTable(bodyPage);
        const table = bodyPage.skeTables.get('table-1')!;
        table.left = -6;
        table.width = 190;
        table.tableSource = {
            size: {
                width: {
                    v: 190,
                },
            },
        };
        table.rows[0].cells[0].pageWidth = 190;

        const documents = new Documents('docs-main', {
            getSkeletonData: () => ({ pages: [bodyPage] }),
        } as any, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });

        const ctx = {
            save: vi.fn(),
            restore: vi.fn(),
            getScale: vi.fn(() => ({ scaleX: 1, scaleY: 1 })),
            beginPath: vi.fn(),
            rect: vi.fn(),
            fill: vi.fn(),
            rectByPrecision: vi.fn(),
            closePath: vi.fn(),
            clip: vi.fn(),
            set fillStyle(_value: string) {},
        } as any;

        vi.spyOn(documents as any, '_drawTableCell').mockImplementation(() => {});
        vi.spyOn(documents as any, '_getDocumentFlavor').mockReturnValue(DocumentFlavor.TRADITIONAL);

        (documents as any)._drawTable(
            ctx,
            bodyPage,
            bodyPage.skeTables,
            [],
            null,
            [],
            [],
            {} as any,
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 }
        );

        expect(ctx.clip).not.toHaveBeenCalled();

        documents.dispose();
    });

    it.each([
        { inheritedTopWidth: undefined, traditional: true, expectedWidth: 5 },
        { inheritedTopWidth: 0, traditional: true, expectedWidth: 0 },
        { inheritedTopWidth: 2, traditional: true, expectedWidth: 2 },
        { inheritedTopWidth: 0, traditional: false, expectedWidth: 5 },
    ].flatMap((testCase) => [
        { ...testCase, edge: 'top', boundary: true },
        { ...testCase, edge: 'bottom', boundary: true },
        { ...testCase, edge: 'bottom', boundary: false, expectedWidth: 5 },
    ]))('resolves fragment edges without hiding explicit cell borders: %j', ({ inheritedTopWidth, traditional, expectedWidth, edge, boundary }) => {
        const skeleton = { getSkeletonData: () => ({ pages: [] }) } as any;
        const documents = new Documents('docs-border', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        const cell = createPage(DocumentSkeletonPageType.CELL, 'cell-seg');
        cell.marginLeft = 0;
        cell.marginTop = 0;
        cell.pageWidth = 120;
        cell.pageHeight = 60;
        const row = {
            cells: [cell],
            rowSource: {
                tableCells: [{
                    borderTop: { color: { rgb: 'transparent' }, width: { v: 0 } },
                    borderBottom: { color: { rgb: 'transparent' }, width: { v: 0 } },
                    [edge === 'top' ? 'borderTop' : 'borderBottom']: {
                        color: { rgb: '#ff0000' },
                        width: { v: 5 },
                        ...(inheritedTopWidth == null
                            ? {}
                            : {
                                [edge === 'top' ? 'tableTopBorder' : 'tableBottomBorder']: { color: { rgb: '#ff0000' }, width: { v: inheritedTopWidth } },
                            }),
                    },
                    borderLeft: { color: { rgb: 'transparent' }, width: { v: 0 } },
                    borderRight: { color: { rgb: 'transparent' }, width: { v: 0 } },
                }],
            },
        } as any;
        cell.parent = row;
        if (!boundary) {
            row.parent = { rows: [row, { rowSource: { tableCells: [] } }] };
        }
        (documents as any)._drawLiquid = { x: 0, y: 0 };
        vi.spyOn(documents as any, '_getDocumentFlavor').mockReturnValue(
            traditional ? DocumentFlavor.TRADITIONAL : DocumentFlavor.MODERN
        );

        const lineWidths: number[] = [];
        const strokeStyles: string[] = [];
        const ctx = {
            getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
            moveTo: vi.fn(),
            lineTo: vi.fn(),
            save: vi.fn(),
            restore: vi.fn(),
            fillRectByPrecision: vi.fn(),
            setLineWidthByPrecision: vi.fn((width: number) => lineWidths.push(width)),
            beginPath: vi.fn(),
            moveToByPrecision: vi.fn(),
            lineToByPrecision: vi.fn(),
            setLineDash: vi.fn(),
            stroke: vi.fn(),
            closePathByEnv: vi.fn(),
            set strokeStyle(value: string) {
                strokeStyles.push(value);
            },
        } as any;

        (documents as any)._drawTableCellBordersAndBg(ctx, { marginLeft: 0, marginTop: 0 }, cell);

        expect(lineWidths).toEqual(expectedWidth > 0 ? [expectedWidth] : []);
        expect(strokeStyles).toEqual(expectedWidth > 0 ? ['#ff0000'] : []);
        expect(ctx.stroke).toHaveBeenCalledTimes(expectedWidth > 0 ? 1 : 0);

        documents.dispose();
    });

    it.each(['top', 'bottom'] as const)('keeps the shared row border on the %s edge of a split table fragment', (edge) => {
        const skeleton = { getSkeletonData: () => ({ pages: [] }) } as any;
        const documents = new Documents('docs-border-split', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        const cell = createPage(DocumentSkeletonPageType.CELL, 'cell-seg');
        cell.marginLeft = 0;
        cell.marginTop = 0;
        cell.pageWidth = 120;
        cell.pageHeight = 60;

        const visibleBorder = { color: { rgb: '#ff0000' }, width: { v: 5 } };
        const noBorder = { color: { rgb: 'transparent' }, width: { v: 0 } };
        const sourceIndex = 4;
        const neighbourIndex = edge === 'top' ? sourceIndex - 1 : sourceIndex + 1;
        const neighbourEdge = edge === 'top' ? 'borderBottom' : 'borderTop';
        const transparentCell = () => ({ borderTop: noBorder, borderBottom: noBorder, borderLeft: noBorder, borderRight: noBorder });
        const sourceRows = Array.from({ length: 7 }, (_value, index) => ({
            tableCells: [index === neighbourIndex ? { ...transparentCell(), [neighbourEdge]: visibleBorder } : transparentCell()],
        }));

        const row = {
            index: sourceIndex,
            cells: [cell],
            rowSource: { tableCells: [{ borderTop: noBorder, borderBottom: noBorder, borderLeft: noBorder, borderRight: noBorder }] },
        } as any;
        cell.parent = row;
        // The fragment holds one row, so it is both its first and its last row.
        row.parent = { rows: [row], tableSource: { tableRows: sourceRows } };
        (documents as any)._drawLiquid = { x: 0, y: 0 };
        vi.spyOn(documents as any, '_getDocumentFlavor').mockReturnValue(DocumentFlavor.TRADITIONAL);

        const lineWidths: number[] = [];
        const ctx = {
            getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
            moveTo: vi.fn(),
            lineTo: vi.fn(),
            save: vi.fn(),
            restore: vi.fn(),
            fillRectByPrecision: vi.fn(),
            setLineWidthByPrecision: vi.fn((width: number) => lineWidths.push(width)),
            beginPath: vi.fn(),
            moveToByPrecision: vi.fn(),
            lineToByPrecision: vi.fn(),
            setLineDash: vi.fn(),
            stroke: vi.fn(),
            closePathByEnv: vi.fn(),
            strokeStyle: '',
        } as any;

        (documents as any)._drawTableCellBordersAndBg(ctx, { marginLeft: 0, marginTop: 0 }, cell);

        expect(lineWidths).toEqual([5]);
        documents.dispose();
    });

    it.each([
        { name: 'paints the top and side edges on a new page', split: true, rowIndex: 5, expected: [6, 4, 4] },
        { name: 'paints the bottom edge at the end of the merge', split: true, rowIndex: 9, expected: [4, 6, 4] },
        { name: 'leaves them to the merge start cell on the same page', split: false, rowIndex: 5, expected: [] },
    ])('draws the merged cell borders across a page break: $name', ({ split, rowIndex, expected }) => {
        const skeleton = { getSkeletonData: () => ({ pages: [] }) } as any;
        const documents = renderInjector.createInstance(Documents, 'docs-merged-border', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        const cell = createPage(DocumentSkeletonPageType.CELL, 'cell-seg');
        cell.marginLeft = 0;
        cell.marginTop = 0;
        cell.pageWidth = 120;
        cell.pageHeight = 60;

        const visible = { color: { rgb: '#ff0000' }, width: { v: 4 } };
        const noBorder = { color: { rgb: 'transparent' }, width: { v: 0 } };
        // Rows 4..9 are one vertical merge that starts on the previous page.
        const startCell = {
            rowSpan: 6,
            borderTop: visible,
            borderBottom: { ...visible, width: { v: 6 } },
            borderLeft: visible,
            borderRight: visible,
        };
        const coveredCell = { rowSpan: 0, borderTop: noBorder, borderBottom: noBorder, borderLeft: noBorder, borderRight: noBorder };
        const tableRows = Array.from({ length: 10 }, (_value, index) => ({
            tableCells: [index === 4 ? startCell : index >= 5 && index <= 9 ? coveredCell : { ...noBorder }],
        }));

        const row = {
            index: rowIndex,
            cells: [cell],
            rowSource: { tableCells: [coveredCell] },
        } as any;
        cell.parent = row;
        const startRow = { index: 4, cells: [], rowSource: { tableCells: [startCell] } } as any;
        row.parent = { rows: split ? [row] : [startRow, row], tableSource: { tableRows } };
        (documents as any)._drawLiquid = { x: 0, y: 0 };
        vi.spyOn(documents as any, '_getDocumentFlavor').mockReturnValue(DocumentFlavor.TRADITIONAL);

        const lineWidths: number[] = [];
        const ctx = {
            getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
            moveTo: vi.fn(),
            lineTo: vi.fn(),
            save: vi.fn(),
            restore: vi.fn(),
            fillRectByPrecision: vi.fn(),
            setLineWidthByPrecision: vi.fn((width: number) => lineWidths.push(width)),
            beginPath: vi.fn(),
            moveToByPrecision: vi.fn(),
            lineToByPrecision: vi.fn(),
            setLineDash: vi.fn(),
            stroke: vi.fn(),
            closePathByEnv: vi.fn(),
            strokeStyle: '',
        } as any;

        (documents as any)._drawTableCellBordersAndBg(ctx, { marginLeft: 0, marginTop: 0 }, cell);

        expect(lineWidths).toEqual(expected);
        documents.dispose();
    });

    it('still paints the merge background and borders for covered merged cells on a continuation page', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        bodyPage.marginLeft = 0;
        bodyPage.marginTop = 0;
        const noBorder = { color: { rgb: 'transparent' }, width: { v: 0 } };

        const coveredCell = createPage(DocumentSkeletonPageType.CELL, 'covered-cell');
        coveredCell.marginLeft = 0;
        coveredCell.marginTop = 0;
        coveredCell.pageWidth = 120;
        coveredCell.pageHeight = 60;
        coveredCell.left = 0;
        Object.assign(coveredCell, { isMergedCellCovered: true });

        const coveredSource = { rowSpan: 0, borderTop: noBorder, borderBottom: noBorder, borderLeft: noBorder, borderRight: noBorder };
        const row = {
            cells: [coveredCell],
            index: 5,
            height: 60,
            top: 0,
            rowSource: { tableCells: [coveredSource] },
        } as any;
        coveredCell.parent = row;

        const table = {
            rows: [row],
            width: 120,
            height: 60,
            top: 0,
            left: 0,
            tableId: 'table-covered-merge',
            tableSource: { tableRows: Array.from({ length: 7 }, () => ({ tableCells: [coveredSource] })) },
            parent: bodyPage,
        } as any;
        row.parent = table;
        bodyPage.skeTables.set('table-covered-merge', table);

        const documents = new Documents('docs-covered-merge', {
            getSkeletonData: () => ({ pages: [bodyPage] }),
        } as any, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        (documents as any)._drawLiquid = { x: 0, y: 0, translateSave: () => {}, translate: () => {}, translateRestore: () => {} };
        const borderSpy = vi.spyOn(documents as any, '_drawTableCellBordersAndBg').mockImplementation(() => {});
        const cellSpy = vi.spyOn(documents as any, '_drawTableCell').mockImplementation(() => {});

        (documents as any)._drawTable(
            {} as any,
            bodyPage,
            bodyPage.skeTables,
            [],
            null,
            [],
            [],
            {} as any,
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 }
        );

        // Skipping the covered cell here dropped the merged cell's borders and background on the next page.
        expect(borderSpy).toHaveBeenCalledWith({} as any, bodyPage, coveredCell, true);
        expect(cellSpy).not.toHaveBeenCalled();
        documents.dispose();
    });

    it('draws column group child pages at their column offsets', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        bodyPage.sections[0].columns[0].lines = [];
        bodyPage.marginLeft = 0;
        bodyPage.marginTop = 0;
        bodyPage.renderConfig.centerAngle = 0;
        bodyPage.renderConfig.vertexAngle = 0;
        attachColumnGroup(bodyPage);

        const skeletonData = {
            pages: [bodyPage],
            skeHeaders: new Map(),
            skeFooters: new Map(),
        };
        bodyPage.parent = skeletonData;

        const documents = new Documents('docs-column-group', {
            getSkeletonData: () => skeletonData,
        } as any, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        documents.transformByState({
            left: 0,
            top: 0,
            width: 260,
            height: 180,
        });
        scene.addObject(documents, 1);

        const spanRecords: Array<{ content: string; x: number }> = [];
        const spanExtension = {
            uKey: 'DocsSpanExtension',
            type: DOCS_EXTENSION_TYPE.SPAN,
            extensionOffset: {},
            clearCache: vi.fn(),
            draw: vi.fn(function (this: any, _ctx: unknown, _parentScale: unknown, glyph: any) {
                if (['L', 'R'].includes(glyph.content)) {
                    spanRecords.push({
                        content: glyph.content,
                        x: this.extensionOffset.spanStartPoint.x,
                    });
                }
            }),
        };
        vi.spyOn(documents as any, 'getExtensionsByOrder').mockReturnValue([
            spanExtension,
        ] as any);

        documents.draw(canvas.getContext(), {
            viewBound: { left: 0, top: 0, right: 900, bottom: 700 },
            cacheBound: { left: 0, top: 0, right: 900, bottom: 700 },
        } as any);

        expect(spanRecords.map((record) => record.content)).toEqual(['L', 'R']);
        expect(spanRecords[1].x - spanRecords[0].x).toBeGreaterThanOrEqual(90);

        documents.dispose();
    });

    it('clips table cell content with parent page margins', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        bodyPage.marginLeft = 30;
        bodyPage.marginTop = 40;
        const cell = createPage(DocumentSkeletonPageType.CELL, 'cell-seg');
        cell.marginLeft = 4;
        cell.marginTop = 6;
        cell.pageWidth = 120;
        cell.pageHeight = 60;
        cell.sections[0].columns[0].lines = [];

        const documents = new Documents('docs-table-cell-clip');
        (documents as any)._drawLiquid = {
            x: 12,
            y: 20,
            translateSave: vi.fn(),
            translateRestore: vi.fn(),
            translateSection: vi.fn(),
            translateColumn: vi.fn(),
        };
        const ctx = {
            beginPath: vi.fn(),
            clip: vi.fn(),
            closePath: vi.fn(),
            rectByPrecision: vi.fn(),
            restore: vi.fn(),
            save: vi.fn(),
        } as any;

        (documents as any)._drawNestedPageContent(
            ctx,
            bodyPage,
            cell,
            [],
            null,
            [],
            [],
            { x: 0, y: 0 },
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 }
        );

        expect(ctx.rectByPrecision).toHaveBeenCalledWith(42, 60, 120, 60);

        documents.dispose();
    });

    it('clips nested table cells at the accumulated content origin', () => {
        const parent = createPage(DocumentSkeletonPageType.CELL, 'outer-cell');
        parent.marginLeft = 4;
        parent.marginTop = 6;
        const cell = createPage(DocumentSkeletonPageType.CELL, 'inner-cell');
        cell.pageWidth = 120;
        cell.pageHeight = 60;
        cell.sections[0].columns[0].lines = [];
        const documents = new Documents('docs-nested-table-cell-clip');
        (documents as any)._drawLiquid.translate(12, 20);
        const ctx = {
            beginPath: vi.fn(),
            clip: vi.fn(),
            closePath: vi.fn(),
            rectByPrecision: vi.fn(),
            restore: vi.fn(),
            save: vi.fn(),
        };

        (documents as any)._drawNestedPageContent(
            ctx,
            parent,
            cell,
            [],
            null,
            [],
            [],
            Vector2.create(30, 40),
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 }
        );

        expect(ctx.rectByPrecision).toHaveBeenCalledWith(42, 60, 120, 60);
        expect((documents as any)._drawLiquid).toMatchObject({ x: 12, y: 20 });
        documents.dispose();
    });

    it.each([TableTextWrapType.NONE, TableTextWrapType.WRAP])('clips flow tables but preserves floating table overflow beyond the anchor cell: %s', (textWrap) => {
        const parent = createPage(DocumentSkeletonPageType.BODY, '');
        const cell = createPage(DocumentSkeletonPageType.CELL, 'anchor');
        cell.pageWidth = 50;
        cell.sections[0].columns[0].lines = [];
        attachTable(cell);
        const table = cell.skeTables.get('table-1');
        table.tableSource.textWrap = textWrap;
        table.tableSource.size = { width: { v: 120 } };
        table.tableSource.tableColumns = [{ size: { width: { v: 120 } } }];
        table.rows[0].cells[0].sections[0].columns[0].lines = [];
        const univer = new Univer();
        const model = new DocumentDataModel({
            id: 'floating-table-cell-overflow',
            body: { dataStream: '\r\n' },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        const documents = new Documents(model.getUnitId(), skeleton);
        const ctx = canvas.getContext();
        const clip = vi.spyOn(ctx, 'clip');
        const fill = vi.spyOn(ctx, 'fill');

        (documents as any)._drawNestedPageContent(
            ctx,
            parent,
            cell,
            [],
            null,
            [],
            [],
            Vector2.create(10, 12),
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 }
        );

        expect(fill).toHaveBeenCalled();
        expect(clip).toHaveBeenCalled();
        expect(fill.mock.invocationCallOrder[0] < clip.mock.invocationCallOrder[0])
            .toBe(textWrap === TableTextWrapType.WRAP);
        expect((documents as any)._drawLiquid).toMatchObject({ x: 0, y: 0 });
        documents.dispose();
        skeleton.dispose();
        univer.dispose();
    });

    it('centers upright stacked ink of different widths on one vertical axis', () => {
        const univer = new Univer();
        const model = createDocumentModelWithStyle('Wi中é', { ff: 'Arial', fs: 14 }, { textRotation: { a: 0, v: BooleanNumber.TRUE } });
        const skeleton = DocumentSkeleton.create(new SheetCellDocumentViewModel(model), univer.__getInjector().get(LocaleService));
        const documents = new Documents('stacked-ink', skeleton);
        try {
            skeleton.calculate();
            scene.addObject(documents, 1);
            documents.transformByState({ width: 100, height: 200 });
            const context = canvas.getContext();
            const fill = vi.spyOn(context, 'fillText');
            documents.draw(context);
            const glyphs = skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines[0].divides.flatMap((divide) => divide.glyphGroup).filter((glyph) => glyph.content && glyph.content !== '\r');
            const calls = fill.mock.calls.filter(([content]) => content && content !== '\r');
            expect(calls.map(([content]) => content)).toEqual(['W', 'i', '中', 'é']);
            const centerX = calls[0][1] + glyphs[0].bBox.width / 2;
            for (let index = 0; index < calls.length; index++) {
                expect(calls[index][1] + glyphs[index].bBox.width / 2).toBeCloseTo(centerX);
                if (index > 0) {
                    expect(calls[index][2] - calls[index - 1][2]).toBeGreaterThanOrEqual(glyphs[index - 1].bBox.aba + glyphs[index].bBox.abd);
                }
            }
        } finally {
            documents.dispose();
            skeleton.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it('draws vertical cell glyphs down the physical cell and restores its parent origin', () => {
        const parent = createPage(DocumentSkeletonPageType.CELL, 'outer');
        const cell = createPage(DocumentSkeletonPageType.CELL, 'vertical');
        cell.cellTextDirection = 'tbRlV';
        cell.pageWidth = 40;
        cell.pageHeight = 120;
        cell.marginLeft = 5;
        cell.marginTop = 4;
        const line = createLine(LineType.PARAGRAPH, 0);
        line.paddingTop = 0;
        line.marginTop = 0;
        const column = cell.sections[0].columns[0];
        column.lines = [line];
        line.parent = column;
        const documents = new Documents('vertical-cell-render');
        (documents as any)._drawLiquid.translate(12, 20);
        const positions: { x: number; y: number }[] = [];
        const extension = {
            extensionOffset: {} as any,
            draw() {
                expect(this.extensionOffset.renderConfig).toMatchObject({ centerAngle: 90, vertexAngle: 90 });
                const { spanStartPoint, centerPoint } = this.extensionOffset;
                positions.push({ x: spanStartPoint.x + centerPoint.x, y: spanStartPoint.y + centerPoint.y });
            },
        };
        const ctx = {
            beginPath: vi.fn(),
            clip: vi.fn(),
            closePath: vi.fn(),
            rectByPrecision: vi.fn(),
            restore: vi.fn(),
            save: vi.fn(),
        };
        (documents as any)._drawNestedPageContent(ctx, parent, cell, [], null, [], [extension], Vector2.create(30, 40), 0, 0, {}, { scaleX: 1, scaleY: 1 });
        expect(ctx.rectByPrecision).toHaveBeenCalledWith(42, 60, 40, 120);
        expect(positions).toHaveLength(2);
        expect(positions[0].x).toBeCloseTo(68);
        expect(positions[1].x).toBeCloseTo(68);
        expect(positions[0].y).toBeCloseTo(73);
        expect(positions[1].y).toBeCloseTo(91);
        expect((documents as any)._drawLiquid).toMatchObject({ x: 12, y: 20 });
        documents.dispose();
    });

    it('offsets table cell paragraph backgrounds by parent page margins', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        bodyPage.marginLeft = 30;
        bodyPage.marginTop = 40;
        const cell = createPage(DocumentSkeletonPageType.CELL, 'cell-seg');
        const line = createLine(LineType.PARAGRAPH, 0);
        line.backgroundColor = { rgb: '#ffeecc' };
        const column = cell.sections[0].columns[0];
        column.lines = [line];
        line.parent = column;

        const documents = new Documents('docs-table-cell-background');
        (documents as any)._drawLiquid = {
            x: 12,
            y: 20,
            translateSave: vi.fn(),
            translateRestore: vi.fn(),
            translateSection: vi.fn(),
            translateColumn: vi.fn(),
            translateLine: vi.fn(),
            translateDivide: vi.fn(),
        };
        const drawLineBackground = vi.spyOn(documents as any, '_drawLineBackground').mockImplementation(() => {});
        const ctx = {
            beginPath: vi.fn(),
            clip: vi.fn(),
            closePath: vi.fn(),
            rectByPrecision: vi.fn(),
            restore: vi.fn(),
            save: vi.fn(),
        } as any;

        (documents as any)._drawNestedPageContent(
            ctx,
            bodyPage,
            cell,
            [],
            null,
            [],
            [],
            { x: 0, y: 0 },
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 }
        );

        expect(drawLineBackground).toHaveBeenCalledWith(ctx, cell, line, column.width, 30, 40);

        documents.dispose();
    });

    it('clips column group nested page content with the column align offset', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        bodyPage.marginLeft = 30;
        bodyPage.marginTop = 40;
        attachColumnGroup(bodyPage);
        const columnGroup = bodyPage.skeColumnGroups.get('column-group-1')!;
        const nestedPage = columnGroup.columns[0].page;
        nestedPage.marginLeft = 4;
        nestedPage.marginTop = 6;
        nestedPage.sections[0].columns[0].lines = [];

        const documents = new Documents('docs-column-group-clip');
        (documents as any)._drawLiquid = {
            x: 12,
            y: 20,
            translateSave: vi.fn(),
            translateRestore: vi.fn(),
            translateSection: vi.fn(),
            translateColumn: vi.fn(),
        };
        const ctx = {
            beginPath: vi.fn(),
            clip: vi.fn(),
            closePath: vi.fn(),
            rectByPrecision: vi.fn(),
            restore: vi.fn(),
            save: vi.fn(),
        } as any;

        (documents as any)._drawNestedPageContent(
            ctx,
            bodyPage,
            nestedPage,
            [],
            null,
            [],
            [],
            { x: 100, y: 200 },
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 }
        );

        expect(ctx.rectByPrecision).toHaveBeenCalledWith(116, 226, 200, 420);

        documents.dispose();
    });

    it('allows a column group to render overflowing content without clipping', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        attachColumnGroup(bodyPage);
        const columnGroup = bodyPage.skeColumnGroups.get('column-group-1')!;
        columnGroup.columnGroupSource.clipContent = BooleanNumber.FALSE;
        const nestedPage = columnGroup.columns[0].page;
        nestedPage.sections[0].columns[0].lines = [];

        const documents = new Documents('docs-column-group-overflow');
        (documents as any)._drawLiquid = {
            x: 12,
            y: 20,
            translateSave: vi.fn(),
            translateRestore: vi.fn(),
            translateSection: vi.fn(),
            translateColumn: vi.fn(),
        };
        const ctx = {
            beginPath: vi.fn(),
            clip: vi.fn(),
            closePath: vi.fn(),
            rectByPrecision: vi.fn(),
            restore: vi.fn(),
            save: vi.fn(),
        } as any;

        (documents as any)._drawNestedPageContent(
            ctx,
            bodyPage,
            nestedPage,
            [],
            null,
            [],
            [],
            { x: 0, y: 0 },
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 }
        );

        expect(ctx.rectByPrecision).not.toHaveBeenCalled();
        expect(ctx.clip).not.toHaveBeenCalled();

        documents.dispose();
    });

    it('draws tables inside column group nested pages', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        attachColumnGroup(bodyPage);
        const nestedPage = bodyPage.skeColumnGroups.get('column-group-1')!.columns[0].page;
        attachTable(nestedPage);
        nestedPage.marginLeft = 4;
        nestedPage.marginTop = 6;
        nestedPage.sections[0].columns[0].lines = [];

        const documents = new Documents('docs-column-group-table');
        const translate = vi.fn();
        (documents as any)._drawLiquid = {
            x: 12,
            y: 20,
            translateSave: vi.fn(),
            translateRestore: vi.fn(),
            translate,
            translateSection: vi.fn(),
            translateColumn: vi.fn(),
        };
        const ctx = {
            beginPath: vi.fn(),
            clip: vi.fn(),
            closePath: vi.fn(),
            rectByPrecision: vi.fn(),
            restore: vi.fn(),
            save: vi.fn(),
        } as any;
        const drawTable = vi.spyOn(documents as any, '_drawTable').mockImplementation(() => undefined);

        (documents as any)._drawNestedPageContent(
            ctx,
            bodyPage,
            nestedPage,
            [],
            null,
            [],
            [],
            { x: 0, y: 0 },
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 }
        );

        expect(drawTable).toHaveBeenCalledWith(
            ctx,
            expect.objectContaining({
                marginLeft: 0,
                marginTop: 0,
            }),
            nestedPage.skeTables,
            [],
            null,
            [],
            [],
            { x: 0, y: 0 },
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 },
            undefined
        );
        expect(translate).toHaveBeenCalledWith(4, 6);

        documents.dispose();
    });

    it('does not draw persistent backgrounds behind column group columns', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        bodyPage.marginLeft = 3;
        bodyPage.marginTop = 5;
        attachColumnGroup(bodyPage);
        const documents = new Documents('docs-column-group-background');
        const translateSave = vi.fn();
        const translateRestore = vi.fn();
        const translate = vi.fn();
        (documents as any)._drawLiquid = {
            x: 10,
            y: 20,
            translateSave,
            translateRestore,
            translate,
        };
        const rects: Array<{ x: number; y: number; width: number; height: number }> = [];
        const fillStyles: string[] = [];
        const ctx = {
            beginPath: vi.fn(),
            closePath: vi.fn(),
            fill: vi.fn(),
            getScale: () => ({ scaleX: 1, scaleY: 1 }),
            rect: vi.fn((x: number, y: number, width: number, height: number) => {
                rects.push({ x, y, width, height });
            }),
            restore: vi.fn(),
            save: vi.fn(),
            set fillStyle(value: string) {
                fillStyles.push(value);
            },
        } as any;
        const drawNestedPageContent = vi
            .spyOn(documents as any, '_drawNestedPageContent')
            .mockImplementation(() => undefined);

        (documents as any)._drawColumnGroups(
            ctx,
            bodyPage,
            bodyPage.skeColumnGroups,
            [],
            null,
            [],
            [],
            { x: 0, y: 0 },
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 }
        );

        expect(fillStyles).toEqual([]);
        expect(rects).toEqual([]);
        expect(ctx.fill).not.toHaveBeenCalled();
        expect(drawNestedPageContent).toHaveBeenCalledTimes(2);

        documents.dispose();
    });

    it.each([
        { documentFlavor: DocumentFlavor.TRADITIONAL, zOrder: 'front' as const },
        { documentFlavor: DocumentFlavor.TRADITIONAL, zOrder: 'back' as const },
        { documentFlavor: DocumentFlavor.MODERN, zOrder: 'front' as const },
    ])('renders section borders only in paginated documents, with $zOrder ordering: $documentFlavor', ({ documentFlavor, zOrder }) => {
        const univer = new Univer();
        const model = new DocumentDataModel({
            id: 'section-page-borders',
            body: {
                dataStream: 'A\r\n',
                paragraphs: [{ startIndex: 1, paragraphId: 'p' }],
                sectionBreaks: [{ startIndex: 2, sectionId: 'section', pageBorders: {
                    offsetFrom: 'page',
                    zOrder,
                    top: { width: 2, padding: 24, color: { rgb: '#123456' } },
                } }],
            },
            documentStyle: { documentFlavor, pageSize: { width: 320, height: 400 } },
        });
        const viewModel = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(viewModel, univer.__getInjector().get(LocaleService));
        skeleton.calculate();
        const documents = new Documents(model.getUnitId(), skeleton);
        scene.addObject(documents, 1);
        const ctx = canvas.getContext();
        const paints: string[] = [];
        const rectangles: number[][] = [];
        vi.spyOn(ctx, 'fillRect').mockImplementation((...rect) => {
            if (ctx.fillStyle === '#123456') {
                paints.push('border');
                rectangles.push(rect);
            }
        });
        vi.spyOn(ctx, 'fillText').mockImplementation(() => {
            paints.push('text');
        });
        documents.draw(ctx);
        if (documentFlavor === DocumentFlavor.MODERN) {
            expect(rectangles).toEqual([]);
        } else {
            expect(rectangles).toEqual([[0, 24, 320, 2]]);
            expect(paints).toContain('text');
            expect(paints.indexOf('border') < paints.indexOf('text')).toBe(zOrder === 'back');
        }
        documents.dispose();
        skeleton.dispose();
        viewModel.dispose();
        univer.dispose();
    });

    it.each([
        { fieldType: 'PAGE', expected: 'iv' },
        { fieldType: 'NUMPAGES', expected: '12' },
    ])('renders embedded $fieldType using its host page without changing the shared snapshot', ({ fieldType, expected }) => {
        const univer = new Univer();
        const injector = univer.__getInjector();
        const model = injector.createInstance(DocumentDataModel, {
            id: 'embedded-page-field',
            body: {
                dataStream: '\u001F67\u001E\r\n',
                paragraphs: [{ startIndex: 4, paragraphId: 'embedded-p' }],
                textRuns: [{ st: 1, ed: 2, ts: { fs: 11 } }, { st: 2, ed: 3, ts: { fs: 12 } }],
                customRanges: [{ startIndex: 0, endIndex: 3, rangeId: 'field', rangeType: CustomRangeType.FIELD, properties: { fieldType } }],
            },
            documentStyle: { pageSize: { width: 320, height: 400 } },
        });
        const before = structuredClone(model.getSnapshot());
        const viewModel = injector.createInstance(DocumentViewModel, model);
        injector.add([DocumentSkeleton, { useFactory: () => DocumentSkeleton.create(viewModel, injector.get(LocaleService)) }]);
        const skeleton = injector.get(DocumentSkeleton);
        skeleton.calculate();
        const config = { pageMarginLeft: 0, pageMarginTop: 0, pageFieldContext: { pageNumber: 4, pageCount: 12, pageNumberFormat: 'lowerRoman' } };
        const documents = injector.createInstance(Documents, model.getUnitId(), skeleton, config);
        scene.addObject(documents, 1);
        const ctx = canvas.getContext();
        const text = vi.spyOn(ctx, 'fillText');
        try {
            documents.draw(ctx);
            expect(text.mock.calls.map(([value]) => value).filter((value) => /[\div]/.test(String(value)))).toEqual([expected]);
            expect(model.getSnapshot()).toEqual(before);
        } finally {
            documents.dispose();
            skeleton.dispose();
            viewModel.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it.each(['PAGE', 'NUMPAGES'])('renders %s once, excluding sentinels and subsequent cached digit runs', (fieldType) => {
        const univer = new Univer();
        const model = new DocumentDataModel({
            id: 'footer-field-once',
            body: {
                dataStream: 'A\r\n',
                paragraphs: [{ startIndex: 1, paragraphId: 'p' }],
                sectionBreaks: [{ startIndex: 2, sectionId: 's', defaultFooterId: 'footer' }],
            },
            footers: { footer: { footerId: 'footer', body: {
                dataStream: `${DataStreamTreeTokenType.CUSTOM_RANGE_START}67${DataStreamTreeTokenType.CUSTOM_RANGE_END}\r\n`,
                paragraphs: [{ startIndex: 4, paragraphId: 'footer-p' }],
                textRuns: [{ st: 1, ed: 2, ts: { fs: 11 } }, { st: 2, ed: 3, ts: { fs: 12 } }],
                customRanges: [{ startIndex: 0, endIndex: 3, rangeId: 'f', rangeType: 1, properties: { fieldType } }],
            } } },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 320, height: 400 } },
        });
        const viewModel = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(viewModel, univer.__getInjector().get(LocaleService));
        skeleton.calculate();
        const documents = new Documents(model.getUnitId(), skeleton);
        scene.addObject(documents, 1);
        const ctx = canvas.getContext();
        const text = vi.spyOn(ctx, 'fillText');
        documents.draw(ctx);
        expect(text.mock.calls.map(([value]) => value).filter((value) => /\d/.test(String(value)))).toEqual(['1']);
        expect(model.getSnapshot().footers!.footer.body.dataStream).toContain('67');
        documents.dispose();
        skeleton.dispose();
        viewModel.dispose();
        univer.dispose();
    });

    it.each([
        { horizontalAlign: HorizontalAlign.LEFT },
        { horizontalAlign: HorizontalAlign.CENTER },
        { horizontalAlign: HorizontalAlign.RIGHT },
        { tabStops: [{ offset: 150, alignment: TabStopAlignment.START }] },
        { tabStops: [{ offset: 150, alignment: TabStopAlignment.CENTER }] },
        { tabStops: [{ offset: 150, alignment: TabStopAlignment.END }] },
    ].flatMap((paragraphStyle) => [80, 100].map((scale) => ({ paragraphStyle, scale }))))(
        'positions live multi-digit page fields independently of cached digit widths: %j',
        ({ paragraphStyle, scale }: { paragraphStyle: IParagraphStyle; scale: number }) => {
            const render = (cached: string) => {
                const univer = new Univer();
                const T = DataStreamTreeTokenType;
                const prefix = paragraphStyle.tabStops ? 'X\t' : 'X';
                const fieldStart = prefix.length;
                const suffix = paragraphStyle.tabStops ? 'Y\tZ' : 'Y Z';
                const dataStream = `${prefix}${T.CUSTOM_RANGE_START}${cached}${T.CUSTOM_RANGE_END}${suffix}\r\n`;
                const bodyStream = `${new Array(18).fill('A').join(T.PAGE_BREAK)}\r\n`;
                const model = new DocumentDataModel({
                    id: `field-advance-${cached}`,
                    body: {
                        dataStream: bodyStream,
                        paragraphs: [{ startIndex: bodyStream.length - 2, paragraphId: 'body' }],
                        sectionBreaks: [{ startIndex: bodyStream.length - 1, sectionId: 's', defaultFooterId: 'footer' }],
                    },
                    footers: { footer: { footerId: 'footer', body: {
                        dataStream,
                        paragraphs: [{ startIndex: dataStream.length - 2, paragraphId: 'f', paragraphStyle }],
                        textRuns: [{ st: 0, ed: dataStream.length - 1, ts: { fs: 11, sa: scale } }],
                        customRanges: [{ startIndex: fieldStart, endIndex: fieldStart + cached.length + 1, rangeId: 'field', rangeType: CustomRangeType.FIELD, properties: { fieldType: 'NUMPAGES' } }],
                    } } },
                    documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 320, height: 400 } },
                });
                const viewModel = new DocumentViewModel(model);
                const skeleton = DocumentSkeleton.create(viewModel, univer.__getInjector().get(LocaleService));
                const documents = new Documents(model.getUnitId(), skeleton);
                try {
                    skeleton.calculate();
                    expect(skeleton.getSkeletonData()!.pages).toHaveLength(18);
                    scene.addObject(documents, 1);
                    const text = vi.spyOn(canvas.getContext(), 'fillText');
                    text.mockClear();
                    documents.draw(canvas.getContext());
                    const positions = text.mock.calls.filter(([value]) => ['X', '18', 'Y', 'Z'].includes(String(value)))
                        .map(([value, x, y]) => [value, x, y]);
                    expect(positions).toHaveLength(18 * 4);
                    expect(model.getSnapshot().footers!.footer.body.dataStream).toBe(dataStream);
                    return positions;
                } finally {
                    documents.dispose();
                    skeleton.dispose();
                    viewModel.dispose();
                    model.dispose();
                    univer.dispose();
                }
            };
            const expected = render('18');
            for (const cached of ['1', '123']) {
                const actual = render(cached);
                actual.forEach(([value, x, y], i) => {
                    expect(value).toBe(expected[i][0]);
                    expect(x).toBeCloseTo(expected[i][1] as number, 4);
                    expect(y).toBeCloseTo(expected[i][2] as number, 4);
                });
            }
        }
    );

    it.each(['header', 'footer'] as const)('positions %s paragraph borders and shading at the same story origin as text', (story) => {
        const univer = new Univer();
        const border = { color: { rgb: '#000000' }, width: 2, padding: 4, dashStyle: DashStyleType.SOLID };
        const body: IDocumentBody = {
            dataStream: 'Header\r\n',
            paragraphs: [{ startIndex: 6, paragraphId: 'story', paragraphStyle: {
                spacingRule: SpacingRule.EXACT,
                lineSpacing: 20,
                spaceAbove: { v: 8 },
                spaceBelow: { v: 0 },
                borderBottom: border,
                shading: { backgroundColor: { rgb: '#11aa22' } },
            } }],
            sectionBreaks: [{ startIndex: 7, sectionId: 'story-section' }],
        };
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'story-decoration-origin',
            body: { dataStream: 'Body\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'body' }], sectionBreaks: [{ startIndex: 5, sectionId: 'body-section' }] },
            headers: story === 'header' ? { header: { headerId: 'header', body } } : {},
            footers: story === 'footer' ? { footer: { footerId: 'footer', body } } : {},
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 400, height: 600 },
                marginTop: 90,
                marginBottom: 90,
                marginLeft: 40,
                marginRight: 40,
                marginHeader: 30,
                marginFooter: 30,
                defaultHeaderId: story === 'header' ? 'header' : undefined,
                defaultFooterId: story === 'footer' ? 'footer' : undefined,
                textStyle: { ff: 'Times New Roman', fs: 10 },
            },
        });
        const original = JSON.stringify(model.getSnapshot());
        const viewModel = univer.__getInjector().createInstance(DocumentViewModel, model);
        const skeleton = DocumentSkeleton.create(viewModel, univer.__getInjector().get(LocaleService));
        const documents = univer.__getInjector().createInstance(Documents, model.getUnitId(), skeleton, { pageMarginLeft: 0, pageMarginTop: 0 });
        try {
            skeleton.calculate();
            const data = skeleton.getSkeletonData()!;
            const stories = story === 'header' ? data.skeHeaders : data.skeFooters;
            const page = [...stories.get(story)!.values()][0];
            const storyTop = story === 'header' ? 30 : 600 - page.height - 30;
            scene.addObject(documents, 1);
            const ctx = canvas.getContext();
            const borders = vi.spyOn(documents as any, '_drawBorder');
            const backgrounds = vi.spyOn(ctx, 'fillRect');
            documents.draw(ctx);
            expect(borders.mock.calls).toHaveLength(1);
            expect((borders.mock.calls[0][3] as { endY: number }).endY).toBeCloseTo(storyTop + page.height - border.width);
            const background = backgrounds.mock.calls.find(([, , width, height]) => width === 320 && height === page.height);
            expect(background?.[1]).toBeCloseTo(storyTop);
            expect(JSON.stringify(model.getSnapshot())).toBe(original);
        } finally {
            documents.dispose();
            skeleton.dispose();
            viewModel.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it.each(['header', 'footer'] as const)('renders live page fields inside nested %s tables without changing cached results', (story) => {
        const univer = new Univer();
        const T = DataStreamTreeTokenType;
        const fields = `${T.CUSTOM_RANGE_START}67${T.CUSTOM_RANGE_END} / ${T.CUSTOM_RANGE_START}89${T.CUSTOM_RANGE_END}\r`;
        const wrap = (content: string) => `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${content}\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const inner = wrap(fields);
        const outer = wrap(`${inner}\r`);
        const dataStream = `${outer}\r\n`;
        const fieldStart = dataStream.indexOf(T.CUSTOM_RANGE_START);
        const countStart = dataStream.indexOf(T.CUSTOM_RANGE_START, fieldStart + 1);
        const body: IDocumentBody = {
            dataStream,
            paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({ startIndex: match.index!, paragraphId: `p-${index}` })),
            sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, index) => ({ startIndex: match.index!, sectionId: `s-${index}` })),
            tables: [
                { tableId: 'outer', startIndex: 0, endIndex: outer.length },
                { tableId: 'inner', startIndex: 3, endIndex: 3 + inner.length },
            ],
            customRanges: [fieldStart, countStart].map((startIndex, index) => ({
                startIndex,
                endIndex: startIndex + 3,
                rangeId: `f-${index}`,
                rangeType: CustomRangeType.FIELD,
                properties: { fieldType: index === 0 ? 'PAGE' : 'NUMPAGES' },
            })),
            textRuns: [fieldStart, countStart].flatMap((st) => [
                { st: st + 1, ed: st + 2, ts: { fs: 11 } },
                { st: st + 2, ed: st + 3, ts: { fs: 12 } },
            ]),
        };
        const tableSource = Object.fromEntries(['outer', 'inner'].map((tableId): [string, ITable] => [tableId, {
            tableId,
            align: TableAlignmentType.START,
            indent: { v: 0 },
            textWrap: TableTextWrapType.NONE,
            size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
            position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
            dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
            cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
            tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
            tableRows: [{ trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } }, tableCells: [{}] }],
        }]));
        const model = new DocumentDataModel({
            id: `nested-${story}-fields`,
            body: {
                dataStream: `A${T.PAGE_BREAK}B${T.PAGE_BREAK}C\r\n`,
                paragraphs: [{ startIndex: 5, paragraphId: 'body' }],
                sectionBreaks: [{ startIndex: 6, sectionId: 'section', defaultHeaderId: 'header', defaultFooterId: 'footer' }],
            },
            headers: story === 'header' ? { header: { headerId: 'header', body } } : {},
            footers: story === 'footer' ? { footer: { footerId: 'footer', body } } : {},
            tableSource,
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 320, height: 400 } },
        });
        const viewModel = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(viewModel, univer.__getInjector().get(LocaleService));
        const documents = new Documents(model.getUnitId(), skeleton);
        try {
            skeleton.calculate();
            expect(skeleton.getSkeletonData()!.pages).toHaveLength(3);
            scene.addObject(documents, 1);
            const text = vi.spyOn(canvas.getContext(), 'fillText');
            documents.draw(canvas.getContext());
            expect(text.mock.calls.map(([value]) => String(value)).filter((value) => /\d/.test(value)))
                .toEqual(['1', '3', '2', '3', '3', '3']);
            expect((story === 'header' ? model.getSnapshot().headers!.header : model.getSnapshot().footers!.footer).body.dataStream)
                .toBe(dataStream);
        } finally {
            documents.dispose();
            skeleton.dispose();
            viewModel.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it('does not treat the first visible continuation page as the first page of its section', () => {
        const univer = new Univer();
        const pageBorders = {
            display: 'firstPage' as const,
            offsetFrom: 'page' as const,
            top: { width: 2, padding: 24, color: { rgb: '#123456' } },
        };
        const model = new DocumentDataModel({
            id: 'section-border-scroll',
            body: {
                dataStream: `A${DataStreamTreeTokenType.PAGE_BREAK}B\r\nC\r\n`,
                paragraphs: [{ startIndex: 3, paragraphId: 'ab' }, { startIndex: 6, paragraphId: 'c' }],
                sectionBreaks: [
                    { startIndex: 4, sectionId: 'ab', pageBorders },
                    { startIndex: 7, sectionId: 'c', pageBorders },
                ],
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 320, height: 400 } },
        });
        const viewModel = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(viewModel, univer.__getInjector().get(LocaleService));
        skeleton.calculate();
        const pages = skeleton.getSkeletonData()!.pages;
        expect(pages.map((page) => page.sectionId)).toEqual(['ab', 'ab', 'c']);
        const documents = new Documents(model.getUnitId(), skeleton);
        scene.addObject(documents, 1);
        const ctx = canvas.getContext();
        const rectangles: number[][] = [];
        vi.spyOn(ctx, 'fillRect').mockImplementation((...rect) => {
            if (ctx.fillStyle === '#123456') {
                rectangles.push(rect);
            }
        });
        documents.draw(ctx, { viewBound: { left: 0, right: 500, top: 700, bottom: 1500 } } as any);
        expect(rectangles).toEqual([[0, 2 * (400 + documents.pageMarginTop) + 24, 320, 2]]);
        documents.dispose();
        skeleton.dispose();
        viewModel.dispose();
        univer.dispose();
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('retains the physical page boundary only in paginated rendering: %s', (documentFlavor) => {
        const univer = new Univer();
        const model = new DocumentDataModel({
            id: 'physical-page-clip',
            body: { dataStream: 'A\r\n', paragraphs: [{ startIndex: 1, paragraphId: 'p' }] },
            documentStyle: { documentFlavor, pageSize: { width: 320, height: 400 } },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        skeleton.calculate();
        const documents = new Documents(model.getUnitId(), skeleton);
        scene.addObject(documents, 1);
        const ctx = canvas.getContext();
        const rect = vi.spyOn(ctx, 'rect');
        const clip = vi.spyOn(ctx, 'clip');

        documents.draw(ctx);

        if (documentFlavor === DocumentFlavor.TRADITIONAL) {
            expect(rect).toHaveBeenCalledWith(0, 0, 320, 400);
            expect(clip).toHaveBeenCalled();
        } else {
            expect(clip).not.toHaveBeenCalled();
        }
        documents.dispose();
        skeleton.dispose();
        univer.dispose();
    });

    it.each([
        { documentFlavor: DocumentFlavor.TRADITIONAL, enabled: true },
        { documentFlavor: DocumentFlavor.TRADITIONAL, enabled: false },
        { documentFlavor: DocumentFlavor.MODERN, enabled: true },
    ])('dims body content but leaves header/footer intact for the content cover: $documentFlavor, editor=$enabled', ({ documentFlavor, enabled }) => {
        const univer = new Univer();
        const model = new DocumentDataModel({
            id: 'edit-area-colors',
            body: {
                dataStream: 'D\r\n',
                paragraphs: [{ startIndex: 1, paragraphId: 'body-p' }],
                sectionBreaks: [{ startIndex: 2, sectionId: 'section', defaultHeaderId: 'header', defaultFooterId: 'footer' }],
            },
            headers: { header: { headerId: 'header', body: { dataStream: 'H\r\n', paragraphs: [{ startIndex: 1, paragraphId: 'header-p' }] } } },
            footers: { footer: { footerId: 'footer', body: { dataStream: 'F\r\n', paragraphs: [{ startIndex: 1, paragraphId: 'footer-p' }] } } },
            documentStyle: {
                documentFlavor,
                pageSize: { width: 320, height: 400 },
                marginTop: 50,
                marginBottom: 50,
                marginHeader: 10,
                marginFooter: 10,
            },
        });
        const viewModel = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(viewModel, univer.__getInjector().get(LocaleService));
        skeleton.calculate();
        const bodyPage = skeleton.getSkeletonData()!.pages[0];
        attachTable(bodyPage);
        bodyPage.skeTables.get('table-1')!.top = -bodyPage.marginTop;
        const documents = new Documents(model.getUnitId(), skeleton);
        scene.addObject(documents, 1);
        if (enabled) {
            documents.setInactiveAreaOpacity(0.5);
        }
        const ctx = canvas.getContext();
        const textPaints: Array<{ text: string; alpha: number }> = [];
        const tablePaints: number[] = [];
        vi.spyOn(ctx, 'fillText').mockImplementation((text) => {
            textPaints.push({ text: String(text), alpha: ctx.globalAlpha });
        });
        vi.spyOn(ctx, 'fill').mockImplementation(() => {
            if (ctx.fillStyle === '#ffeecc') {
                tablePaints.push(ctx.globalAlpha);
            }
        });

        for (const editArea of [DocumentEditArea.BODY, DocumentEditArea.HEADER, DocumentEditArea.FOOTER]) {
            viewModel.setEditArea(editArea);
            textPaints.length = 0;
            tablePaints.length = 0;
            ctx.globalAlpha = 0.8;
            documents.draw(ctx);

            const dims = enabled && documentFlavor === DocumentFlavor.TRADITIONAL;
            const bodyAlpha = dims && editArea !== DocumentEditArea.BODY ? 0.4 : 0.8;
            expect(textPaints.filter(({ text }) => text === 'D').map(({ alpha }) => alpha)).toEqual([bodyAlpha]);
            expect(tablePaints).toEqual([bodyAlpha]);
            if (documentFlavor === DocumentFlavor.TRADITIONAL) {
                expect(textPaints.filter(({ text }) => text === 'H' || text === 'F').map(({ alpha }) => alpha))
                    .toEqual([0.8, 0.8]);
            }
            expect(ctx.globalAlpha).toBe(0.8);
        }
        documents.dispose();
        skeleton.dispose();
        viewModel.dispose();
        univer.dispose();
    });

    it.each([
        { centerAngle: 0, vertexAngle: 0 },
        { centerAngle: 0, vertexAngle: -45 },
        { centerAngle: 0, vertexAngle: 45 },
        { centerAngle: 90, vertexAngle: 90 },
    ].flatMap((angles) => [WrapStrategy.WRAP, WrapStrategy.OVERFLOW, WrapStrategy.CLIP]
        .map((wrapStrategy) => ({ ...angles, wrapStrategy }))))(
        'keeps glyph ink offsets independent of column layout at $centerAngle/$vertexAngle with wrap=$wrapStrategy',
        ({ centerAngle, vertexAngle, wrapStrategy }) => {
            const page = createPage(DocumentSkeletonPageType.BODY, '');
            page.renderConfig = { ...page.renderConfig, centerAngle, vertexAngle, wrapStrategy };
            const glyph = page.sections[0].columns[0].lines[1].divides[0].glyphGroup[0];
            const skeletonData = { pages: [page], skeHeaders: new Map(), skeFooters: new Map() };
            const documents = new Documents('ink-offset', { getSkeletonData: () => skeletonData } as never);
            documents.resize(260, 40);
            scene.addObject(documents, 1);
            const paints: Array<{ start: Vector2; baseline: Vector2; origin: Vector2 }> = [];
            const extension = {
                uKey: 'InkOffset',
                type: DOCS_EXTENSION_TYPE.SPAN,
                extensionOffset: {} as IExtensionConfig,
                clearCache() {},
                draw(_ctx: UniverRenderingContext, _scale: IScale, paintedGlyph: IDocumentSkeletonGlyph) {
                    if (paintedGlyph === glyph) {
                        const { spanStartPoint, spanPointWithFont, originTranslate } = this.extensionOffset;
                        if (!spanStartPoint || !spanPointWithFont || !originTranslate) {
                            throw new Error('A painted glyph must have complete placement coordinates');
                        }
                        paints.push({ start: spanStartPoint.clone(), baseline: spanPointWithFont.clone(), origin: originTranslate.clone() });
                    }
                },
            };
            vi.spyOn(documents, 'getExtensionsByOrder').mockReturnValue([extension] as never);
            try {
                documents.draw(canvas.getContext());
                glyph.xOffset = 6;
                documents.draw(canvas.getContext());
                expect(paints).toHaveLength(2);
                expect(paints[1].origin).toEqual(paints[0].origin);
                const angle = centerAngle * Math.PI / 180;
                for (const key of ['start', 'baseline'] as const) {
                    expect(paints[1][key].x - paints[0][key].x).toBeCloseTo(6 * Math.cos(angle));
                    expect(paints[1][key].y - paints[0][key].y).toBeCloseTo(6 * Math.sin(angle));
                }
            } finally {
                documents.dispose();
            }
        }
    );

    it('draws body/header/footer/table flows with extension dispatch and page events', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        const headerPage = createPage(DocumentSkeletonPageType.HEADER, 'header-main');
        const footerPage = createPage(DocumentSkeletonPageType.FOOTER, 'footer-main');
        bodyPage.marginLeft = 48;
        headerPage.marginLeft = 0;
        attachTable(bodyPage);
        attachTable(headerPage);

        const skeletonData = {
            pages: [bodyPage],
            skeHeaders: new Map([['header-main', new Map([[bodyPage.pageWidth, headerPage]])]]),
            skeFooters: new Map([['footer-main', new Map([[bodyPage.pageWidth, footerPage]])]]),
        };
        bodyPage.parent = skeletonData;
        headerPage.parent = skeletonData;
        footerPage.parent = skeletonData;

        const skeleton = {
            getSkeletonData: () => skeletonData,
        } as any;

        const documents = new Documents('docs-main', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 6,
            pageMarginTop: 8,
        });
        documents.transformByState({
            left: 12,
            top: 16,
            width: 260,
            height: 180,
        });
        scene.addObject(documents, 1);

        const lineDraw = vi.fn();
        const bgDraw = vi.fn();
        const drawOrder: Array<{ glyph: unknown; phase: 'background' | 'span' }> = [];
        const preTextBackgroundDraw = vi.fn((_ctx, _parentScale, glyph) => drawOrder.push({ glyph, phase: 'background' }));
        const spanDraw = vi.fn((_ctx, _parentScale, glyph) => drawOrder.push({ glyph, phase: 'span' }));
        const clearCache = vi.fn();

        vi.spyOn(documents as any, 'getExtensionsByOrder').mockReturnValue([
            {
                uKey: 'DefaultDocsBackgroundExtension',
                type: DOCS_EXTENSION_TYPE.SPAN,
                extensionOffset: {},
                clearCache,
                draw: bgDraw,
            },
            {
                uKey: 'DocsPreTextBackgroundExtension',
                type: DOCS_EXTENSION_TYPE.BACKGROUND,
                extensionOffset: {},
                clearCache,
                draw: preTextBackgroundDraw,
            },
            {
                uKey: 'DocsLineExtension',
                type: DOCS_EXTENSION_TYPE.LINE,
                extensionOffset: {},
                clearCache,
                draw: lineDraw,
            },
            {
                uKey: 'DocsSpanExtension',
                type: DOCS_EXTENSION_TYPE.SPAN,
                extensionOffset: {},
                clearCache,
                draw: spanDraw,
            },
        ] as any);

        const pageEvents: string[] = [];
        documents.pageRender$.subscribe((event) => {
            pageEvents.push(`${event.page.pageNumber}:${Math.round(event.pageTop)}`);
        });

        const offsetConfig = documents.getOffsetConfig();
        expect(offsetConfig.pageMarginLeft).toBe(6);
        expect(documents.getEngine()).toBe(engine);
        const tableDraw = vi.spyOn(documents as any, '_drawTable');

        documents.draw(canvas.getContext(), {
            viewBound: { left: 0, top: 0, right: 900, bottom: 700 },
            cacheBound: { left: 0, top: 0, right: 900, bottom: 700 },
        } as any);

        expect(pageEvents.length).toBe(1);
        expect(clearCache).toHaveBeenCalled();
        expect(lineDraw).toHaveBeenCalled();
        expect(preTextBackgroundDraw).toHaveBeenCalled();
        expect(spanDraw).toHaveBeenCalled();
        drawOrder.forEach((entry, index) => {
            if (entry.phase === 'span') {
                expect(drawOrder.slice(0, index)).toContainEqual({ glyph: entry.glyph, phase: 'background' });
            }
        });
        expect(tableDraw).toHaveBeenCalledTimes(2);
        expect(tableDraw.mock.calls[1][1]).toMatchObject({
            marginLeft: 48,
            type: DocumentSkeletonPageType.HEADER,
        });

        documents.draw(canvas.getContext(), {
            viewBound: { left: 2000, top: 2000, right: 2200, bottom: 2200 },
            cacheBound: { left: 2000, top: 2000, right: 2200, bottom: 2200 },
        } as any);
        expect(pageEvents.length).toBe(1);

        const newSkeleton = { getSkeletonData: () => skeletonData } as any;
        expect(documents.changeSkeleton(newSkeleton as any)).toBe(documents);
        (documents as any)._drawLiquid = null;
        documents.draw(canvas.getContext(), {
            viewBound: { left: 0, top: 0, right: 300, bottom: 300 },
        } as any);

        documents.dispose();
    });

    it('draws footer table backgrounds relative to the footer parent area', () => {
        const parentPage = createPage(DocumentSkeletonPageType.BODY, '');
        parentPage.marginLeft = 48;
        parentPage.marginTop = 12;

        const footerPage = createPage(DocumentSkeletonPageType.FOOTER, 'footer-main');
        footerPage.sections = [];
        attachTable(footerPage);

        const skeleton = { getSkeletonData: () => ({ pages: [] }) } as any;
        const documents = new Documents('docs-footer-table-offset', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });

        const rects: Array<{ x: number; y: number; width: number; height: number }> = [];
        const ctx = {
            beginPath: vi.fn(),
            closePath: vi.fn(),
            fill: vi.fn(),
            getScale: () => ({ scaleX: 1, scaleY: 1 }),
            rect: vi.fn((x: number, y: number, width: number, height: number) => {
                rects.push({ x, y, width, height });
            }),
            restore: vi.fn(),
            save: vi.fn(),
            set fillStyle(_value: string) {},
        } as any;
        vi.spyOn(documents as any, '_drawTableCell').mockImplementation(() => undefined);

        (documents as any)._drawHeaderFooter(
            footerPage,
            ctx,
            [],
            null,
            [],
            [],
            Vector2.create(0, 300),
            0,
            0,
            {},
            { scaleX: 1, scaleY: 1 },
            parentPage,
            false
        );

        expect(rects).toEqual([{
            x: 60,
            y: 332,
            width: 120,
            height: 60,
        }]);

        documents.dispose();
    });

    it('restores the section offset before advancing to the next page', () => {
        const firstPage = createPage(DocumentSkeletonPageType.BODY, 'first');
        const secondPage = createPage(DocumentSkeletonPageType.BODY, 'second');
        firstPage.sections.push({
            columns: [],
            height: 80,
            top: 90,
        } as any);
        secondPage.pageNumber = 2;
        attachTable(secondPage);

        const skeletonData = {
            pages: [firstPage, secondPage],
            skeFooters: new Map(),
            skeHeaders: new Map(),
        };
        const documents = new Documents('docs-section-page-offset', { getSkeletonData: () => skeletonData } as any, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 8,
        });
        const tableOrigins: Array<{ x: number; y: number }> = [];

        vi.spyOn(documents as any, 'getExtensionsByOrder').mockReturnValue([]);
        vi.spyOn(documents as any, '_drawTable').mockImplementation(() => {
            tableOrigins.push({
                x: (documents as any)._drawLiquid.x,
                y: (documents as any)._drawLiquid.y,
            });
        });

        documents.draw(canvas.getContext());

        expect(tableOrigins).toEqual([{
            x: 0,
            y: firstPage.pageHeight + 8,
        }]);

        documents.dispose();
    });

    it('draws lower-page header content for DOCX page-relative header backgrounds', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        bodyPage.sections[0].columns[0].lines = [];
        bodyPage.skeTables.clear();

        const headerPage = createPage(DocumentSkeletonPageType.HEADER, 'header-main');
        const headerLine = createLine(LineType.PARAGRAPH, 260);
        headerLine.parent = headerPage.sections[0].columns[0];
        headerPage.sections[0].columns[0].lines = [headerLine];
        headerPage.skeTables.clear();

        const skeletonData = {
            pages: [bodyPage],
            skeHeaders: new Map([['header-main', new Map([[bodyPage.pageWidth, headerPage]])]]),
            skeFooters: new Map(),
        };
        bodyPage.parent = skeletonData;
        headerPage.parent = skeletonData;

        const documents = new Documents('docs-page-header-background', { getSkeletonData: () => skeletonData } as any, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        documents.transformByState({
            left: 0,
            top: 0,
            width: 260,
            height: 480,
        });
        scene.addObject(documents, 1);

        const spanDraw = vi.fn();
        vi.spyOn(documents as any, 'getExtensionsByOrder').mockReturnValue([
            {
                uKey: 'DocsSpanExtension',
                type: DOCS_EXTENSION_TYPE.SPAN,
                extensionOffset: {},
                clearCache: vi.fn(),
                draw: spanDraw,
            },
        ] as any);

        documents.draw(canvas.getContext(), {
            viewBound: { left: 0, top: 0, right: 900, bottom: 700 },
            cacheBound: { left: 0, top: 0, right: 900, bottom: 700 },
        } as any);

        expect(spanDraw).toHaveBeenCalled();

        documents.dispose();
    });

    it('merges adjacent glyph backgrounds with the same color into one draw per line', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '', '#d9eaf7');
        const skeletonData = {
            pages: [bodyPage],
            skeHeaders: new Map(),
            skeFooters: new Map(),
        };
        bodyPage.parent = skeletonData;

        const skeleton = {
            getSkeletonData: () => skeletonData,
        } as any;

        const documents = new Documents('docs-merged-background', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        documents.transformByState({
            left: 0,
            top: 0,
            width: 260,
            height: 180,
        });
        scene.addObject(documents, 1);

        const bgDraw = vi.fn();
        vi.spyOn(documents as any, 'getExtensionsByOrder').mockReturnValue([
            {
                uKey: 'DefaultDocsBackgroundExtension',
                type: DOCS_EXTENSION_TYPE.SPAN,
                extensionOffset: {},
                clearCache: vi.fn(),
                draw: bgDraw,
            },
        ] as any);

        documents.draw(canvas.getContext(), {
            viewBound: { left: 0, top: 0, right: 900, bottom: 700 },
            cacheBound: { left: 0, top: 0, right: 900, bottom: 700 },
        } as any);

        expect(bgDraw).toHaveBeenCalledTimes(1);
        expect(bgDraw.mock.calls.map((call) => call[2].width)).toEqual([34]);

        documents.dispose();
    });

    it('draws paragraph background colors behind line text', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        const paragraphLine = createLine(LineType.PARAGRAPH, 24);
        paragraphLine.backgroundColor = { rgb: '#ffffff' };
        paragraphLine.parent = bodyPage.sections[0].columns[0];
        bodyPage.sections[0].columns[0].lines = [paragraphLine];
        bodyPage.skeTables.clear();

        const skeletonData = {
            pages: [bodyPage],
            skeHeaders: new Map(),
            skeFooters: new Map(),
        };
        bodyPage.parent = skeletonData;

        const skeleton = {
            getSkeletonData: () => skeletonData,
        } as any;

        const documents = new Documents('docs-paragraph-background', skeleton, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        documents.transformByState({
            left: 0,
            top: 0,
            width: 260,
            height: 180,
        });
        scene.addObject(documents, 1);

        const ctx = canvas.getContext();
        const fillRect = vi.spyOn(ctx, 'fillRect');

        documents.draw(ctx, {
            viewBound: { left: 0, top: 0, right: 900, bottom: 700 },
            cacheBound: { left: 0, top: 0, right: 900, bottom: 700 },
        } as any);

        expect(fillRect).toHaveBeenCalled();

        documents.dispose();
    });

    function createTableViewportFixture(frameOwner?: 'table' | 'row', frameEdge: 'top' | 'bottom' = 'bottom', includeThirdTable = false, flavor = DocumentFlavor.MODERN) {
        const T = DataStreamTreeTokenType;
        const wrapTable = (text: string) => `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${text}\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const gap = 'gap\r'.repeat(70);
        const tableIds = includeThirdTable ? ['first', 'second', 'third'] : ['first', 'second'];
        let dataStream = '';
        const tables = tableIds.map((tableId, index) => {
            if (index > 0) {
                dataStream += gap;
            }
            const startIndex = dataStream.length;
            dataStream += wrapTable('ABC'[index]);
            return { tableId, startIndex, endIndex: dataStream.length };
        });
        dataStream += '\r\n';
        const bottomBorder = { width: { v: 20 }, color: { rgb: '#a02030' } };
        const frameBorder = { width: { v: frameEdge === 'top' ? 160 : 40 }, color: { rgb: '#dc4444' } };
        const cellBorder = { width: { v: 1 }, color: { rgb: '#000000' } };
        const tableSource = Object.fromEntries(tableIds.map((tableId): [string, ITable] => [tableId, {
            tableId,
            align: TableAlignmentType.START,
            indent: { v: 0 },
            textWrap: TableTextWrapType.NONE,
            size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
            position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
            dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
            cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
            ...(tableId === 'first' && frameOwner ? { cellSpacing: { v: 2 } } : {}),
            ...(tableId === 'first' && frameOwner === 'table' ? { borderDefaults: { [frameEdge]: frameBorder } } : {}),
            tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
            tableRows: [{
                trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } },
                ...(tableId === 'first' && frameOwner === 'row' ? { borderDefaults: { [frameEdge]: frameBorder } } : {}),
                tableCells: [tableId === 'first'
                    ? {
                        ...(frameOwner ? { borderTop: cellBorder, borderBottom: cellBorder } : { borderBottom: bottomBorder }),
                    }
                    : {}],
            }],
        }]));
        const bed = createParagraphLayoutTestBed('', {
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({
                    startIndex: match.index!,
                    paragraphId: `p-${index}`,
                    paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 16 },
                })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, index) => ({ startIndex: match.index!, sectionId: `s-${index}` })),
                tables,
            },
            tableSource,
            documentStyle: {
                documentFlavor: flavor,
                ...(flavor === DocumentFlavor.TRADITIONAL ? { pageSize: { width: 500, height: 6000 }, marginTop: 0, marginBottom: 0 } : {}),
            },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        skeleton.calculate();
        const documents = Documents.create('continuous-scroll-tables', skeleton);
        scene.addObject(documents, 1);
        documents.transformByState({ top: 36 });
        scene.transformByState({ height: 10_000 });
        const viewport = scene.getMainViewport();
        const scrollbar = new ScrollBar(viewport);
        const page = skeleton.getSkeletonData()!.pages[0];
        const [firstTable, secondTable] = [...page.skeTables.values()];
        return {
            injector: bed.injector,
            documents,
            viewport,
            page,
            firstTable,
            secondTable,
            bottomBorder,
            frameBorder,
            dispose: () => {
                scrollbar.dispose();
                documents.dispose();
                skeleton.dispose();
                bed.viewModel.dispose();
                bed.dataModel.dispose();
            },
        };
    }

    it('reuses custom range intersections when redrawing 160 offscreen tables with links', () => {
        const T = DataStreamTreeTokenType;
        const count = 160;
        const tableText = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}L\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const tableParagraph = `${tableText}\r`;
        const dataStream = `${tableParagraph.repeat(count)}${'gap\r'.repeat(40)}\n`;
        const tables = Array.from({ length: count }, (_, index) => ({
            tableId: `linked-table-${index}`,
            startIndex: index * tableParagraph.length,
            endIndex: index * tableParagraph.length + tableText.length,
        }));
        const tableWidth = { type: TableSizeType.SPECIFIED, width: { v: 160 } };
        const bed = createParagraphLayoutTestBed('', {
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({ startIndex: match.index, paragraphId: `p-${index}` })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, index) => ({ startIndex: match.index, sectionId: `s-${index}` })),
                tables,
                customRanges: tables.map(({ tableId, startIndex }) => ({
                    rangeId: tableId,
                    startIndex: startIndex + tableText.indexOf('L'),
                    endIndex: startIndex + tableText.indexOf('L'),
                    rangeType: CustomRangeType.HYPERLINK,
                })),
            },
            tableSource: Object.fromEntries(tables.map(({ tableId }): [string, ITable] => [tableId, {
                tableId,
                align: TableAlignmentType.START,
                indent: { v: 0 },
                textWrap: TableTextWrapType.NONE,
                position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                size: tableWidth,
                tableColumns: [{ size: tableWidth }],
                tableRows: [{ trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } }, tableCells: [{}] }],
            }])),
            documentStyle: { documentFlavor: DocumentFlavor.MODERN },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        const documents = Documents.create('linked-offscreen-tables', skeleton);
        scene.addObject(documents, 1);
        const viewport = scene.getMainViewport();
        const scrollbar = new ScrollBar(viewport);
        const ctx = canvas.getContext();
        const paint = vi.spyOn(ctx, 'fillText');

        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const lastTable = [...page.skeTables.values()].at(-1)!;
            const scrollY = page.marginTop + lastTable.top + lastTable.height + 32;
            scene.transformByState({ height: scrollY + 2 * viewport.height! });
            viewport.scrollToViewportPos({ viewportScrollX: 0, viewportScrollY: scrollY });
            expect(viewport.viewportScrollY).toBeCloseTo(scrollY, 0);

            const ranges = bed.dataModel.getBody()!.customRanges!;
            let startReads = 0;
            for (const range of ranges) {
                const { startIndex } = range;
                Object.defineProperty(range, 'startIndex', {
                    configurable: true,
                    enumerable: true,
                    get: () => {
                        startReads++;
                        return startIndex;
                    },
                });
            }

            const redraw = () => {
                startReads = 0;
                paint.mockClear();
                viewport.render(ctx, [documents]);
                return {
                    linkPaints: paint.mock.calls.filter(([text]) => text === 'L').length,
                    startReads,
                };
            };
            redraw();
            const warmFrames = Array.from({ length: 3 }, redraw);
            expect(warmFrames.map(({ linkPaints }) => linkPaints)).toEqual([count, count, count]);
            expect(warmFrames.map((frame) => frame.startReads)).toEqual([0, 0, 0]);

            // Only the changed range metadata should affect the existing table geometry.
            const firstLink = { ...ranges[0] };
            bed.dataModel.apply(JSONX.getInstance().removeOp(['body', 'customRanges', 0], firstLink));
            expect(redraw().linkPaints).toBe(count - 1);
            bed.dataModel.apply(JSONX.getInstance().insertOp(['body', 'customRanges', 0], firstLink));
            expect(redraw().linkPaints).toBe(count);
        } finally {
            scrollbar.dispose();
            documents.dispose();
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('uses the actual Canvas clip despite stale viewport bounds and preserves border overflow', () => {
        const { documents, viewport, page, firstTable, secondTable, bottomBorder, dispose } = createTableViewportFixture();
        const ctx = canvas.getContext();
        const text = vi.spyOn(ctx, 'fillText');
        try {
            viewport.render(ctx, [documents]);
            // The Canvas clips at the new scroll position even if the caller reused old bounds.
            const previousBounds = viewport.calcViewportInfo();
            viewport.scrollToViewportPos({ viewportScrollX: 0, viewportScrollY: secondTable.top });
            text.mockClear();
            viewport.render(ctx, [documents], false, previousBounds);
            expect(text.mock.calls.map(([value]) => value).filter((value) => value === 'A' || value === 'B')).toEqual(['B']);

            const strokes: Array<string | CanvasGradient | CanvasPattern> = [];
            const stroke = ctx.stroke.bind(ctx);
            vi.spyOn(ctx, 'stroke').mockImplementation(() => {
                strokes.push(ctx.strokeStyle);
                stroke();
            });
            const cellBottom = documents.top + page.marginTop + firstTable.top + firstTable.rows[0].cells[0].pageHeight;
            viewport.scrollToViewportPos({ viewportScrollX: 0, viewportScrollY: cellBottom + bottomBorder.width.v / 4 });
            viewport.render(ctx, [documents]);
            expect(strokes).toContain(bottomBorder.color.rgb);

            viewport.closeClip();
            text.mockClear();
            viewport.render(ctx, [documents]);
            expect(text.mock.calls.map(([value]) => value).filter((value) => value === 'A' || value === 'B')).toEqual(['A', 'B']);
        } finally {
            dispose();
        }
    });

    it('paints visible rows of a continuous table including a merged cell that starts above the viewport', () => {
        const { documents, viewport, page, firstTable, dispose } = createTableViewportFixture();
        try {
            const template = firstTable.rows[0];
            const height = 50;
            firstTable.rows = Array.from({ length: 80 }, (_, index) => ({
                ...template,
                index,
                top: index * height,
                height,
                cells: template.cells.map((cell) => ({ ...cell, pageHeight: index === 0 ? 30 * height : height })),
            }));
            firstTable.tableSource.tableRows = firstTable.rows.map((row) => row.rowSource);
            firstTable.height = firstTable.rows.length * height;
            const paint = vi.spyOn(canvas.getContext(), 'fillText');
            const scrollTo = (row: number) => {
                viewport.scrollToViewportPos({ viewportScrollX: 0, viewportScrollY: documents.top + page.marginTop + firstTable.top + row * height });
                paint.mockClear();
                viewport.render(canvas.getContext(), [documents]);
                return paint.mock.calls.filter(([text]) => text === 'A').length;
            };
            const belowMerge = scrollTo(40);
            expect(belowMerge).toBeGreaterThan(0);
            expect(belowMerge).toBeLessThan(firstTable.rows.length);
            expect(scrollTo(20)).toBe(belowMerge + 1);
            expect(scrollTo(40)).toBe(belowMerge);
        } finally {
            dispose();
        }
    });

    it.each(['table', 'row'] as const)('draws a thick %s frame that reaches a zoomed viewport', (frameOwner) => {
        const { documents, viewport, page, firstTable, frameBorder, dispose } = createTableViewportFixture(frameOwner);
        try {
            scene.transformByState({ scaleX: 0.5, scaleY: 0.5 });
            const ctx = canvas.getContext();
            const strokes: Array<string | CanvasGradient | CanvasPattern> = [];
            const stroke = ctx.stroke.bind(ctx);
            vi.spyOn(ctx, 'stroke').mockImplementation(() => {
                strokes.push(ctx.strokeStyle);
                stroke();
            });
            const tableBottom = documents.top + page.marginTop + firstTable.top + firstTable.height;
            viewport.scrollToViewportPos({ viewportScrollX: 0, viewportScrollY: tableBottom + 10 });
            viewport.render(ctx, [documents]);
            expect(strokes).toContain(frameBorder.color.rgb);
        } finally {
            dispose();
        }
    });

    it('draws the top frame past the table bottom at 200% zoom', () => {
        const { documents, viewport, page, firstTable, frameBorder, dispose } = createTableViewportFixture('table', 'top');
        try {
            scene.transformByState({ scaleX: 2, scaleY: 2 });
            const ctx = canvas.getContext();
            const strokes: Array<string | CanvasGradient | CanvasPattern> = [];
            const stroke = ctx.stroke.bind(ctx);
            vi.spyOn(ctx, 'stroke').mockImplementation(() => {
                strokes.push(ctx.strokeStyle);
                stroke();
            });
            const tableBottom = documents.top + page.marginTop + firstTable.top + firstTable.height;
            const renderAt = (top: number) => {
                strokes.length = 0;
                viewport.scrollToViewportPos({ viewportScrollX: 0, viewportScrollY: top });
                viewport.render(ctx, [documents]);
            };
            renderAt(tableBottom + 45);
            expect(strokes.filter((color) => color === frameBorder.color.rgb)).toHaveLength(1);
            renderAt(tableBottom + frameBorder.width.v);
            expect(strokes).not.toContain(frameBorder.color.rgb);
        } finally {
            dispose();
        }
    });

    it('delivers clipped table glyphs to independently registered extensions', () => {
        const { documents, viewport, dispose } = createTableViewportFixture();
        const text: string[] = [];
        class TableGlyphExtension extends docExtension {
            override uKey = 'TableGlyphExtension';
            override draw(_ctx: UniverRenderingContext, _scale: IScale, glyph: IDocumentSkeletonGlyph) {
                if (glyph.content === 'A' || glyph.content === 'B') {
                    text.push(glyph.content);
                }
            }
        }
        const injector = new Injector([[TableGlyphExtension]]);
        const extension = documents.register(injector.get(TableGlyphExtension));
        try {
            viewport.render(canvas.getContext(), [documents]);
            expect(text).toEqual(['A', 'B']);
        } finally {
            extension.dispose();
            injector.dispose();
            dispose();
        }
    });

    it('preserves the visible text border when an intervening table is clipped', () => {
        const { documents, viewport, page, dispose } = createTableViewportFixture(undefined, 'bottom', true);
        const tables = [...page.skeTables.values()];
        const blue = { s: BorderStyleTypes.MEDIUM_DASHED, cl: { rgb: '#2244ee' } };
        const red = { s: BorderStyleTypes.THIN, cl: { rgb: '#cc2222' } };
        try {
            const lines = tables.map((table) => table.rows[0].cells[0].sections[0].columns[0].lines[0]);
            for (const [index, line] of lines.entries()) {
                const glyph = line.divides.flatMap((divide) => divide.glyphGroup).find((glyph) => glyph.content === 'ABC'[index])!;
                glyph.ts = { ...glyph.ts, bd: { t: index === 1 ? red : blue } };
            }
            const model = documents.getSkeleton()!.getViewModel().getDataModel();
            model.apply(JSONX.getInstance().insertOp(['body', 'customRanges'], [{
                rangeId: 'keep-first-table',
                rangeType: CustomRangeType.HYPERLINK,
                startIndex: lines[0].st,
                endIndex: lines[0].ed,
            }]));

            const ctx = canvas.getContext();
            const drawBorder = Border.prototype.draw;
            const stroke = ctx.stroke.bind(ctx);
            const strokes: Array<{ glyph: string; style: CanvasRenderingContext2D['strokeStyle']; width: number; dash: number[] }> = [];
            let currentGlyph: string | undefined;
            vi.spyOn(Border.prototype, 'draw').mockImplementation(function (this: Border, context, scale, glyph) {
                currentGlyph = glyph.content;
                try {
                    drawBorder.call(this, context, scale, glyph);
                } finally {
                    currentGlyph = undefined;
                }
            });
            vi.spyOn(ctx, 'stroke').mockImplementation(() => {
                if (currentGlyph === 'A' || currentGlyph === 'B' || currentGlyph === 'C') {
                    strokes.push({ glyph: currentGlyph, style: ctx.strokeStyle, width: ctx.lineWidth, dash: ctx.getLineDash() });
                }
                stroke();
            });
            viewport.scrollToViewportPos({ viewportScrollX: 0, viewportScrollY: tables[2].top });
            viewport.render(ctx, [documents]);

            expect(strokes).toEqual([
                { glyph: 'A', style: '#2244ee', width: 2, dash: [3, 3] },
                { glyph: 'C', style: '#2244ee', width: 2, dash: [3, 3] },
            ]);
        } finally {
            dispose();
        }
    });

    it.each([DocumentFlavor.MODERN, DocumentFlavor.TRADITIONAL])('draws declared offscreen table glyphs on a jump and return in %s', (flavor) => {
        const { injector, documents, viewport, page, secondTable, dispose } = createTableViewportFixture(undefined, 'bottom', true, flavor);
        const thirdTable = [...page.skeTables.values()][2];
        const text: string[] = [];
        let hasKnownRanges = true;
        class ScopedTableExtension extends docExtension {
            override uKey = 'ScopedTableExtension';
            private _ranges?: [number, number][];

            override clearCache() {
                const line = secondTable.rows[0].cells[0].sections[0].columns[0].lines[0];
                this._ranges = hasKnownRanges ? [[line.st, line.ed]] : undefined;
            }

            getOffscreenTablePaintRanges() {
                return this._ranges;
            }

            override draw(_ctx: UniverRenderingContext, _scale: IScale, glyph: IDocumentSkeletonGlyph) {
                if (glyph.content === 'A' || glyph.content === 'B' || glyph.content === 'C') {
                    text.push(glyph.content);
                }
            }
        }
        injector.add([ScopedTableExtension]);
        const registration = documents.register(injector.get(ScopedTableExtension));
        const renderAt = (scrollY: number) => {
            text.length = 0;
            viewport.scrollToViewportPos({ viewportScrollX: 0, viewportScrollY: scrollY });
            viewport.render(canvas.getContext(), [documents]);
            return text.join('');
        };
        try {
            expect(renderAt(0)).toBe('AB');
            expect(renderAt(thirdTable.top)).toBe('BC');
            expect(renderAt(0)).toBe('AB');

            hasKnownRanges = false;
            expect(renderAt(0)).toBe('ABC');
        } finally {
            registration.dispose();
            dispose();
        }
    });

    it('paints a floating nested table that reaches the viewport from an offscreen cell', () => {
        const { documents, viewport, firstTable, secondTable, dispose } = createTableViewportFixture(undefined, 'bottom', false, DocumentFlavor.TRADITIONAL);
        try {
            expect(secondTable.top).toBeGreaterThan(viewport.height ?? 0);
            const floating = {
                ...firstTable,
                tableId: 'floating',
                tableSource: { ...firstTable.tableSource, tableId: 'floating', textWrap: TableTextWrapType.WRAP },
                top: -secondTable.top,
            };
            secondTable.rows[0].cells[0].skeTables.set(floating.tableId, floating);
            const paint = vi.spyOn(documents as unknown as {
                _drawTable: (ctx: UniverRenderingContext, page: IDocumentSkeletonPage, tables: Iterable<[string, IDocumentSkeletonTable]>) => void;
            }, '_drawTable');
            viewport.render(canvas.getContext(), [documents]);
            expect(paint.mock.calls.some(([, , tables]) => [...tables].some(([, table]) => table === floating))).toBe(true);
        } finally {
            dispose();
        }
    });

    it.each([true, false])('keeps offscreen formula glyphs with declared or legacy range dependencies (declared %s)', (declared) => {
        const { injector, documents, viewport, page, secondTable, dispose } = createTableViewportFixture(undefined, 'bottom', true);
        const formulaTable = [...page.skeTables.values()][2];
        const [paragraph] = formulaTable.rows[0].cells[0].sections[0].columns[0].lines;
        const formulaRange = {
            rangeId: 'offscreen-formula',
            rangeType: CustomRangeType.CUSTOM,
            wholeEntity: true,
            startIndex: paragraph.st,
            endIndex: paragraph.ed,
        };
        const legacyLink = { rangeId: 'legacy-link', rangeType: CustomRangeType.HYPERLINK, startIndex: 0 };
        const model = documents.getSkeleton()!.getViewModel().getDataModel();
        const json = JSONX.getInstance();
        model.apply(json.insertOp(['body', 'customRanges'], [formulaRange]));

        const text: string[] = [];
        class FormulaGlyphExtension extends docExtension {
            override uKey = 'FormulaGlyphExtension';
            readonly needsOffscreenTableCustomRange = declared
                ? (range: { rangeType: CustomRangeType }) => range.rangeType === CustomRangeType.CUSTOM
                : undefined;

            getOffscreenTablePaintRanges(): readonly [] {
                return [];
            }

            override draw(_ctx: UniverRenderingContext, _scale: IScale, glyph: IDocumentSkeletonGlyph) {
                if (glyph.content === 'A' || glyph.content === 'B' || glyph.content === 'C') {
                    text.push(glyph.content);
                }
            }
        }
        const registration = documents.register(injector.createInstance(FormulaGlyphExtension));
        const render = () => {
            text.length = 0;
            viewport.render(canvas.getContext(), [documents]);
            return text.join('');
        };
        try {
            expect(render()).toBe('AC');
            const bookmark = { rangeId: 'bookmark', rangeType: CustomRangeType.BOOKMARK, startIndex: secondTable.st, endIndex: secondTable.ed };
            model.apply(json.insertOp(['body', 'customRanges', 0], bookmark));
            expect(render()).toBe(declared ? 'AC' : 'ABC');
            model.apply(json.removeOp(['body', 'customRanges', 0], bookmark));
            model.apply(json.insertOp(['body', 'customRanges', 0], legacyLink));
            expect(render()).toBe('ABC');
            model.apply(json.removeOp(['body', 'customRanges', 0], legacyLink));
            expect(render()).toBe('AC');
        } finally {
            registration.dispose();
            dispose();
        }
    });

    it('visits only viewport-adjacent lines when imported modern geometry keeps a finite page height', () => {
        const bodyPage = createPage(DocumentSkeletonPageType.BODY, '');
        bodyPage.pageHeight = 120;
        bodyPage.height = 100_020;
        bodyPage.skeTables.clear();
        bodyPage.renderConfig.centerAngle = 0;
        bodyPage.renderConfig.vertexAngle = 0;

        const column = bodyPage.sections[0].columns[0];
        const lines = Array.from({ length: 5_000 }, (_, index) => createLine(LineType.PARAGRAPH, index * 20));
        for (const line of lines) {
            line.parent = column;
        }
        let numericLineReads = 0;
        column.lines = new Proxy(lines, {
            get(target, property, receiver) {
                if (typeof property === 'string' && /^\d+$/.test(property)) {
                    numericLineReads++;
                }
                return Reflect.get(target, property, receiver);
            },
        });

        const skeletonData = {
            pages: [bodyPage],
            skeHeaders: new Map(),
            skeFooters: new Map(),
        };
        bodyPage.parent = skeletonData;

        const documents = new Documents('docs-modern-viewport', {
            getSkeletonData: () => skeletonData,
            getViewModel: () => ({
                getDataModel: () => ({ documentStyle: { documentFlavor: DocumentFlavor.MODERN } }),
            }),
        } as any, {
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        });
        const spanDraw = vi.fn();
        vi.spyOn(documents as any, 'getExtensionsByOrder').mockReturnValue([{
            uKey: 'DocsSpanExtension',
            type: DOCS_EXTENSION_TYPE.SPAN,
            extensionOffset: {},
            clearCache: vi.fn(),
            draw: spanDraw,
        }] as any);

        documents.draw(canvas.getContext(), {
            viewBound: { left: 0, top: 50_000, right: 900, bottom: 50_100 },
            cacheBound: { left: 0, top: 50_000, right: 900, bottom: 50_100 },
        } as any);

        expect(spanDraw).toHaveBeenCalled();
        expect(numericLineReads).toBeLessThan(160);
        documents.dispose();
    });
});

describe('document background extension painting', () => {
    it.each([undefined, DocumentFlavor.MODERN, DocumentFlavor.TRADITIONAL].flatMap((flavor) =>
        [false, true].map((deferred) => ({ flavor, deferred }))))(
        'preserves background order and glyph coordinates for $flavor with deferred painting=$deferred',
        ({ flavor, deferred }) => {
            const { restore } = setupRenderTestEnv();
            class GlyphBackground extends docExtension {
                override uKey = 'TestGlyphBackground';
                override type = DOCS_EXTENSION_TYPE.BACKGROUND;

                override draw(ctx: UniverRenderingContext, _scale: IScale, glyph: IDocumentSkeletonGlyph) {
                    const { spanStartPoint } = this.extensionOffset;
                    if (spanStartPoint && glyph.content !== '\r') {
                        ctx.fillStyle = '#ddeeff';
                        ctx.fillRect(spanStartPoint.x, spanStartPoint.y, glyph.width, 1);
                    }
                }
            }
            const injector = new Injector([
                [LocaleService],
                [DocumentDataModel, { useFactory: function createDataModel(container: Injector) {
                    return container.createInstance(DocumentDataModel, {
                        id: 'background-paint-order',
                        body: {
                            dataStream: 'A中\r\n',
                            paragraphs: [{ startIndex: 2, paragraphId: 'text' }],
                            textRuns: [{ st: 0, ed: 2, ts: { fs: 12, ff: 'Arial', bg: { rgb: '#ffeecc' }, ul: { s: BooleanNumber.TRUE } } }],
                        },
                        documentStyle: {
                            documentFlavor: flavor,
                            pageSize: { width: 300, height: 200 },
                            marginLeft: 0,
                            marginRight: 0,
                            marginTop: 0,
                            marginBottom: 0,
                        },
                    });
                }, deps: [Injector] }],
                [DocumentViewModel, { useFactory: function createViewModel(container: Injector) {
                    return container.createInstance(DocumentViewModel, container.get(DocumentDataModel));
                }, deps: [Injector] }],
                [DocumentSkeleton, { useFactory: DocumentSkeleton.create, deps: [DocumentViewModel, LocaleService] }],
                [Documents, { useFactory: function createDocuments(container: Injector) {
                    return container.createInstance(Documents, 'background-paint', container.get(DocumentSkeleton), {
                        pageMarginLeft: 0,
                        pageMarginTop: 0,
                    });
                }, deps: [Injector] }],
                [CanvasRenderingContext2D, { useValue: document.createElement('canvas').getContext('2d')! }],
                [UniverRenderingContext, { useFactory: function createContext(container: Injector) {
                    return container.createInstance(UniverRenderingContext, container.get(CanvasRenderingContext2D));
                }, deps: [Injector] }],
                [GlyphBackground],
            ]);
            try {
                injector.get(LocaleService).setLocale(LocaleType.EN_US);
                const documents = injector.get(Documents);
                const skeleton = injector.get(DocumentSkeleton);
                const native = injector.get(CanvasRenderingContext2D);
                const context = injector.get(UniverRenderingContext);
                skeleton.calculate();
                const text = vi.spyOn(native, 'fillText');
                const rectangles = vi.spyOn(native, 'fillRect');
                const draw = () => {
                    if (deferred) {
                        documents.setGlyphPaintSink(() => {});
                    }
                    documents.draw(context);
                    if (deferred) {
                        for (const paint of documents.getGlyphPaints()) {
                            context.save();
                            context.setTransform(...paint.transform);
                            paint.draw(context);
                            context.restore();
                        }
                    }
                };
                draw();
                const original = text.mock.calls.map((args) => [...args]);
                expect(original.map(([content]) => content).join('').trim()).toBe('A中');
                expect(rectangles.mock.calls.length).toBeGreaterThan(0);
                text.mockClear();
                rectangles.mockClear();
                if (deferred) {
                    const firstPaint = documents.getGlyphPaints()[0];
                    context.save();
                    context.setTransform(...firstPaint.transform);
                    firstPaint.draw(context);
                    context.restore();
                    expect(text).not.toHaveBeenCalled();
                    expect(rectangles).not.toHaveBeenCalled();
                }
                const registration = documents.register(injector.get(GlyphBackground));
                draw();
                expect(text.mock.calls).toEqual(original);
                expect(rectangles.mock.calls.length).toBeGreaterThan(2);
                expect(rectangles.mock.invocationCallOrder[0]).toBeLessThan(text.mock.invocationCallOrder[0]);
                registration.dispose();
                text.mockClear();
                draw();
                expect(text.mock.calls).toEqual(original);
            } finally {
                injector.dispose();
                vi.restoreAllMocks();
                restore();
            }
        }
    );
});

describe('host document glyph clipping', () => {
    const nativeMetricsToken = createIdentifier<CanvasRenderingContext2D>('test.native-font-measurement-context');
    it.each(['ordinary', 'inherited text state', 'compositing', 'inactive decorations', 'subscript', 'superscript', 'background', 'underline', 'shadow', 'text offsets', 'font render scale', 'custom extension', 'deferred', 'rotated context', 'scaled context', 'negative context', 'custom glyph renderer', 'outline'])(
        'culls only ordinary invisible text, retaining the %s fallback and paint order',
        (kind) => {
            const environment = setupRenderTestEnv();
            const style = {
                ff: 'Arial',
                fs: 12,
                cl: { rgb: '#123456' },
                ...(kind === 'background' ? { bg: { rgb: '#ffeedd' } } : {}),
                ...(kind === 'inactive decorations' ? { ul: { s: BooleanNumber.FALSE }, st: { s: BooleanNumber.FALSE }, ol: { s: BooleanNumber.FALSE }, va: BaselineOffset.NORMAL } : {}),
                ...(kind === 'subscript' ? { va: BaselineOffset.SUBSCRIPT } : {}),
                ...(kind === 'superscript' ? { va: BaselineOffset.SUPERSCRIPT } : {}),
                ...(kind === 'underline' ? { ul: { s: BooleanNumber.TRUE } } : {}),
                ...(kind === 'shadow' ? { outerShadow: { color: '#000000', blurRadius: 4, distance: 3, direction: 90 } } : {}),
                ...(kind === 'outline' ? { textOutline: { color: '#123456', width: 4 } } : {}),
            };
            const text = 'AB中文 '.repeat(100);
            class HostGlyphExtension extends docExtension {
                override uKey = 'HostGlyphExtension';

                override draw() {}
            }
            const injector = new Injector([
                [nativeMetricsToken, { useFactory: () => {
                    FontCache.getMeasureText('', '16px Arial');
                    return Reflect.get(FontCache, '_context') as CanvasRenderingContext2D;
                } }],
                [LocaleService],
                [DocumentDataModel, { useFactory: (container: Injector) => container.createInstance(DocumentDataModel, {
                    id: 'host-glyph-clipping',
                    body: { dataStream: `${text}\r\n`, paragraphs: [{ startIndex: text.length, paragraphId: 'host-paragraph' }], sectionBreaks: [{ startIndex: text.length + 1, sectionId: 'host-section' }], textRuns: [{ st: 0, ed: text.length, ts: style }] },
                    documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 300, height: 3000 }, marginLeft: 0, marginRight: 0, marginTop: 0, marginBottom: 0 },
                }), deps: [Injector] }],
                [DocumentViewModel, { useFactory: (container: Injector) => {
                    const model = container.get(DocumentDataModel);
                    model.disposeWithMe(registerDocumentLayoutPresentation(model, {
                        getSnapshot: (snapshot) => ({
                            ...snapshot,
                            documentStyle: {
                                ...snapshot.documentStyle,
                                renderConfig: {
                                    ...snapshot.documentStyle.renderConfig,
                                    ...(kind === 'custom glyph renderer' ? { useCustomGlyphRenderer: BooleanNumber.TRUE } : {}),
                                },
                            },
                            body: {
                                ...snapshot.body!,
                                textRuns: snapshot.body!.textRuns!.map((run) => ({ ...run, ts: {
                                    ...run.ts,
                                    ...(kind === 'text offsets' ? { textPaintOffsets: [{ x: 0, y: 200 }] } : {}),
                                    ...(kind === 'font render scale' ? { fontRenderScale: 2 } : {}),
                                } })),
                            },
                        }),
                        captureState: () => undefined,
                        applyActions: () => {},
                        restoreState: () => {},
                    }));
                    return container.createInstance(DocumentViewModel, model);
                }, deps: [Injector] }],
                [DocumentSkeleton, { useFactory: DocumentSkeleton.create, deps: [DocumentViewModel, LocaleService] }],
                [Documents, { useFactory: (container: Injector) => container.createInstance(Documents, 'host-glyph-clipping', container.get(DocumentSkeleton), { pageMarginLeft: 0, pageMarginTop: 0 }), deps: [Injector] }],
                [CanvasRenderingContext2D, { useValue: document.createElement('canvas').getContext('2d')! }],
                [UniverRenderingContext, { useFactory: (container: Injector) => container.createInstance(UniverRenderingContext, container.get(CanvasRenderingContext2D)), deps: [Injector] }],
                [HostGlyphExtension],
            ]);
            try {
                injector.get(LocaleService).setLocale(LocaleType.EN_US);
                // The unit environment has no native text metrics; replace only that platform boundary.
                vi.spyOn(injector.get<CanvasRenderingContext2D>(nativeMetricsToken), 'measureText').mockImplementation(function (this: CanvasRenderingContext2D, content) {
                    const scale = Number(this.font.match(/([\d.]+)px/)?.[1] ?? 16) / 16;
                    return {
                        width: content.length * 8 * scale,
                        fontBoundingBoxAscent: 16 * scale,
                        fontBoundingBoxDescent: 4 * scale,
                        actualBoundingBoxAscent: 14 * scale,
                        actualBoundingBoxDescent: 2 * scale,
                        actualBoundingBoxLeft: 0,
                        actualBoundingBoxRight: content.length * 8 * scale,
                    } as TextMetrics;
                });
                FontCache.invalidateMetrics(() => true);
                const skeleton = injector.get(DocumentSkeleton);
                skeleton.calculate();
                if (kind === 'inherited text state') {
                    const lines = skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines;
                    for (const line of lines.slice(1)) {
                        for (const divide of line.divides) {
                            for (const glyph of divide.glyphGroup) glyph.ts = undefined;
                        }
                    }
                }
                const documents = injector.get(Documents);
                const context = injector.get(UniverRenderingContext);
                const native = injector.get(CanvasRenderingContext2D);
                if (kind === 'custom extension') documents.register(injector.get(HostGlyphExtension));
                if (kind === 'deferred') documents.setGlyphPaintSink(() => {});
                if (kind === 'rotated context') vi.spyOn(native, 'getTransform').mockReturnValue({ a: 1, b: 0.2, c: -0.2, d: 1, e: 0, f: 0 } as DOMMatrix);
                if (kind === 'scaled context') context.setTransform(2.68, 0, 0, 2.68, 0.37, -173.52);
                if (kind === 'negative context') context.setTransform(-1, 0, 0, 1, 300, 0);
                if (kind === 'compositing') context.globalCompositeOperation = 'destination-in';
                const textStates: Array<{ text: string; x: number; y: number; font: string; color: string | CanvasGradient | CanvasPattern }> = [];
                const nativeFill = vi.isMockFunction(native.fillText) ? vi.mocked(native.fillText).getMockImplementation() : native.fillText;
                const fill = vi.spyOn(native, 'fillText').mockImplementation(function (this: CanvasRenderingContext2D, ...args) {
                    textStates.push({ text: args[0], x: args[1], y: args[2], font: this.font, color: this.fillStyle });
                    if (nativeFill) Reflect.apply(nativeFill, this, args);
                });
                const rectangles = vi.spyOn(native, 'fillRect');
                const draw = (clipped: boolean) => {
                    context.font = '5px serif';
                    context.fillStyle = '#aa0000';
                    documents.draw(context, {
                        viewBound: { left: 0, top: 0, right: 10000, bottom: 10000 },
                        ...(clipped ? { glyphClipBound: { left: 0, top: 200, right: 1000, bottom: 280 } } : {}),
                    } as IDocumentRenderBounds);
                    if (kind === 'deferred') {
                        for (const paint of documents.getGlyphPaints()) paint.draw(context);
                    }
                };
                draw(false);
                const original = fill.mock.calls.map((args) => [...args]);
                const originalBackgrounds = rectangles.mock.calls.map((args) => [...args]);
                const originalStates = textStates.splice(0);
                expect(original.length).toBeGreaterThan(100);
                fill.mockClear();
                rectangles.mockClear();
                draw(true);
                if (kind === 'ordinary' || kind === 'inactive decorations' || kind === 'background' || kind === 'scaled context') {
                    expect(fill.mock.calls.length).toBeGreaterThan(0);
                    expect(fill.mock.calls.length).toBeLessThan(original.length / 2);
                    const matrix = native.getTransform();
                    const visible = original.filter(([, , y]) => typeof y === 'number' && y * matrix.d + matrix.f >= 198 && y * matrix.d + matrix.f <= 282);
                    expect(visible.length).toBeGreaterThan(0);
                    for (const args of visible) expect(fill.mock.calls).toContainEqual(args);
                    expect(rectangles.mock.calls).toEqual(originalBackgrounds);
                } else if (kind === 'inherited text state') {
                    const visible = (state: (typeof textStates)[number]) => state.y >= 198 && state.y <= 282;
                    expect(textStates.filter(visible).length).toBeGreaterThan(0);
                    expect(textStates.filter(visible)).toEqual(originalStates.filter(visible));
                } else {
                    expect(fill.mock.calls).toEqual(original);
                }
            } finally {
                injector.dispose();
                vi.restoreAllMocks();
                environment.restore();
                FontCache.invalidateMetrics(() => true);
            }
        }
    );
});

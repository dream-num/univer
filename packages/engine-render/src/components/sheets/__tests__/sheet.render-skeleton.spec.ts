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

import type { ICellData, IWorkbookData, ObjectMatrix, Workbook } from '@univerjs/core';
import {
    BooleanNumber,
    BorderStyleTypes,
    CellValueType,
    DataStreamTreeTokenType,
    DocumentFlavor,
    HorizontalAlign,
    IConfigService,
    Injector,
    LocaleService,
    LocaleType,
    RANGE_TYPE,
    SHEET_TEXT_LINE_GAP,
    Tools,
    Univer,
    UniverInstanceType,
    WrapStrategy,
} from '@univerjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IViewportInfo } from '../../../basics/vector2';
import { setupRenderTestEnv } from '../../../__tests__/render-test-utils';
import { BORDER_TYPE } from '../../../basics/const';
import { DocSimpleSkeleton } from '../../docs/layout/doc-simple-skeleton';
import { DocumentSkeleton } from '../../docs/layout/doc-skeleton';
import { FontCache } from '../../docs/layout/shaping-engine/font-cache';
import { DocumentViewModel } from '../../docs/view-model/document-view-model';
import { Font } from '../extensions/font';
import { SHEET_VIEWPORT_KEY } from '../interfaces';
import { getCustomNumberDisplayText, getDocsSkeletonPageSize, getGeneralNumberDisplayText, SpreadsheetSkeleton } from '../sheet.render-skeleton';

it('fits visible content and preserves wider empty columns', () => {
    const environment = setupRenderTestEnv();
    const measure = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text) => ({
        width: text === DataStreamTreeTokenType.PARAGRAPH ? 4 : text.replace(/[\r\n]/g, '').length * 7,
        fontBoundingBoxAscent: 10,
        fontBoundingBoxDescent: 2,
        actualBoundingBoxAscent: 10,
        actualBoundingBoxDescent: 2,
    }));
    const rootInjector = new Injector([[Univer]]);
    const univer = rootInjector.get(Univer);
    const injector = univer.__getInjector();
    const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
        id: 'auto-column-width',
        sheetOrder: ['sheet'],
        sheets: {
            sheet: {
                id: 'sheet',
                rowCount: 10,
                columnCount: 8,
                defaultColumnWidth: 140,
                columnData: { 2: { w: 210 }, 6: { w: 180 } },
                mergeData: [{ startRow: 7, endRow: 7, startColumn: 0, endColumn: 1 }],
                cellData: {
                    0: {
                        0: { v: 'a123' },
                        1: { v: 'Wide content '.repeat(12) },
                        3: { v: 1223 },
                        4: { v: BooleanNumber.TRUE, t: CellValueType.BOOLEAN },
                        5: { v: 1223, s: { stf: BooleanNumber.TRUE } },
                        7: { v: 'x' },
                    },
                    1: { 7: { v: 12345678 } },
                    2: { 6: { f: '=""', v: '', t: CellValueType.STRING } },
                },
            },
        },
    });
    const worksheet = workbook.getActiveSheet()!;
    const createSkeleton = () => injector.createInstance(SpreadsheetSkeleton, worksheet, workbook.getStyles());
    injector.add([SpreadsheetSkeleton, { useFactory: createSkeleton }]);
    try {
        const skeleton = injector.get(SpreadsheetSkeleton);
        skeleton.calculate();
        const bound = { left: 0, top: 0, right: 600, bottom: 200 };
        skeleton.updateVisibleRange({ viewBound: bound, cacheBound: bound, viewportKey: SHEET_VIEWPORT_KEY.VIEW_MAIN } as IViewportInfo);

        const widths = skeleton.calculateAutoWidthInRange([
            { startRow: 0, endRow: 9, startColumn: 0, endColumn: 7 },
        ]);
        const [short, long, empty, numeric, booleanValue, shrinkToFitNumber, emptyFormula, unmergedNumber] = widths;
        expect([short.width, booleanValue.width, shrinkToFitNumber.width]).toEqual([32, 32, 32]);
        expect(long.width).toBeGreaterThan(worksheet.getColumnWidth(1));
        expect(empty.width).toBe(worksheet.getColumnWidth(2));
        expect(numeric.width).toBeLessThan(worksheet.getColumnWidth(numeric.col));
        expect([emptyFormula.width, unmergedNumber.width]).toEqual([180, 67]);

        worksheet.getColumnManager().setColumnWidth(numeric.col, numeric.width!);
        skeleton.makeDirty(true);
        skeleton.calculate();
        const cell = worksheet.getCell(0, numeric.col);
        const style = worksheet.getComposedCellStyleByCellData(0, numeric.col, cell);
        skeleton._setFontStylesCache(0, numeric.col, cell, style);
        expect(skeleton.getFont(0, numeric.col)?.displayText).toBe('1223');
    } finally {
        rootInjector.dispose();
        measure.mockRestore();
        environment.restore();
    }
});

describe('Scroll cache history', () => {
    it.each([false, true])('keeps unstyled empty cells sparse after a disjoint 10,000-row scan (stored empty cells: %s)', (stored) => {
        const environment = setupRenderTestEnv();
        const univer = new Univer({ locale: LocaleType.EN_US });
        const injector = univer.__getInjector();
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'empty-scroll-cache',
            sheetOrder: ['sheet'],
            sheets: { sheet: {
                id: 'sheet',
                rowCount: 10_000,
                columnCount: 20,
                defaultRowHeight: 20,
                defaultColumnWidth: 100,
                cellData: stored ? Object.fromEntries(Array.from({ length: 10_000 }, (_, row) => [row, { 0: {} }])) : {},
            } },
        });
        injector.add([SpreadsheetSkeleton, {
            useFactory: () => injector.createInstance(SpreadsheetSkeleton, workbook.getActiveSheet()!, workbook.getStyles()),
        }]);
        const skeleton = injector.get(SpreadsheetSkeleton);
        const prepare = (row: number) => {
            const bound = {
                left: skeleton.rowHeaderWidthAndMarginLeft,
                right: skeleton.rowHeaderWidthAndMarginLeft + 2000,
                top: skeleton.columnHeaderHeightAndMarginTop + row * 20,
                bottom: skeleton.columnHeaderHeightAndMarginTop + (row + 20) * 20,
            };
            skeleton.setStylesCache({
                viewBound: bound,
                cacheBound: bound,
                viewportKey: 'viewMain',
                isDirty: 0,
                isForceDirty: false,
                shouldCacheUpdate: 1,
                diffX: 0,
                diffY: 400,
                diffBounds: [bound],
                diffCacheBounds: [bound],
            } as IViewportInfo, { scaleY: 1 });
        };
        const expectSparse = () => {
            for (const key of ['_handleBgMatrix', '_handleBorderMatrix', '_emptyFontCache']) {
                const matrix: ObjectMatrix<unknown> = Reflect.get(skeleton, key);
                let entries = 0;
                matrix.forValue(() => {
                    entries++;
                });
                expect(entries, key).toBe(0);
            }
        };
        try {
            skeleton.calculate();
            for (let row = 0; row < 10_000; row += 20) {
                prepare(row);
            }
            expectSparse();
            prepare(0);
            expectSparse();
            skeleton.resetRangeCache([{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }]);
            expectSparse();
        } finally {
            univer.dispose();
            environment.restore();
        }
    });

    it('finds native clip candidates without scanning retained plain text and invalidates them with the font cache', () => {
        const environment = setupRenderTestEnv();
        const univer = new Univer({ locale: LocaleType.EN_US });
        const injector = univer.__getInjector();
        const cells: Record<number, Record<number, ICellData>> = Object.fromEntries(
            Array.from({ length: 10_000 }, (_, row) => [row, { 0: { v: `row ${row}` } }])
        );
        cells[0][1] = { v: 'merged rotation', s: { tr: { a: 45 } } };
        cells[5000][1] = { v: 'stacked', s: { tr: { a: 0, v: BooleanNumber.TRUE } } };
        cells[9999][1] = { v: 'shrink this long text to fit'.repeat(20), s: { stf: BooleanNumber.TRUE } };
        const merge = { startRow: 0, endRow: 40, startColumn: 1, endColumn: 2 };
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'native-clip-history',
            sheetOrder: ['sheet'],
            sheets: { sheet: {
                id: 'sheet',
                rowCount: 10_000,
                columnCount: 3,
                defaultRowHeight: 20,
                defaultColumnWidth: 40,
                cellData: cells,
                mergeData: [merge],
            } },
        });
        injector.add([SpreadsheetSkeleton, {
            useFactory: () => injector.createInstance(SpreadsheetSkeleton, workbook.getActiveSheet()!, workbook.getStyles()),
        }]);
        injector.add([Font]);
        const skeleton = injector.get(SpreadsheetSkeleton);
        const font = injector.get(Font);
        try {
            skeleton.calculate();
            for (let row = 0; row < 10_000; row++) {
                for (const column of Object.keys(cells[row]).map(Number)) {
                    skeleton._setFontStylesCache(row, column, cells[row][column], skeleton.worksheet.getComposedCellStyle(row, column));
                }
            }
            const history = vi.spyOn(skeleton.stylesCache.fontMatrix, 'forValue');
            expect(font.getNativeTextClipRepairRanges(skeleton)).toEqual([
                merge,
                { startRow: 5000, endRow: 5000, startColumn: 1, endColumn: 1 },
                { startRow: 9999, endRow: 9999, startColumn: 1, endColumn: 2 },
            ]);
            expect(history).not.toHaveBeenCalled();
            skeleton.resetRangeCache([merge]);
            expect(font.getNativeTextClipRepairRanges(skeleton)).toHaveLength(2);
            skeleton.resetCache();
            expect(font.getNativeTextClipRepairRanges(skeleton)).toEqual([]);
            skeleton.dispose();
            expect(font.getNativeTextClipRepairRanges(skeleton)).toEqual([]);
        } finally {
            univer.dispose();
            environment.restore();
        }
    });
});

describe('Rich-text render snapshot isolation', () => {
    it.each(['font cache', 'row height', 'column width'])(
        'does not rewrite persisted rich text while calculating %s',
        (path) => {
            const environment = setupRenderTestEnv();
            const univer = new Univer({ locale: LocaleType.EN_US });
            const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
                id: 'rich-render-isolation',
                sheetOrder: ['sheet'],
                sheets: {
                    sheet: {
                        id: 'sheet',
                        name: 'Sheet',
                        rowCount: 10,
                        columnCount: 10,
                        cellData: {
                            0: {
                                0: {
                                    v: '中文😀',
                                    p: {
                                        id: 'rich-cell',
                                        documentStyle: {
                                            documentFlavor: DocumentFlavor.TRADITIONAL,
                                            pageSize: { width: 37, height: 80 },
                                            marginTop: 7,
                                        },
                                        body: {
                                            dataStream: '中文😀\r\n',
                                            paragraphs: [{ startIndex: 4, paragraphId: 'paragraph' }],
                                            sectionBreaks: [{ startIndex: 5, sectionId: 'section' }],
                                            textRuns: [{ st: 0, ed: 2, ts: { bl: 1 } }],
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            });
            const worksheet = workbook.getActiveSheet()!;
            const skeleton = univer.__getInjector().createInstance(SpreadsheetSkeleton, worksheet, workbook.getStyles());
            try {
                skeleton.calculate();
                const before = Tools.deepClone(workbook.getSnapshot());
                const cell = worksheet.getCellRaw(0, 0)!;
                if (path === 'font cache') {
                    skeleton._setFontStylesCache(0, 0, cell, {}, false);
                    expect(skeleton.stylesCache.fontMatrix.getValue(0, 0)?.documentSkeleton).toBeDefined();
                } else if (path === 'row height') {
                    expect(skeleton.calculateAutoHeightForCell(0, 0)).toBeGreaterThan(0);
                } else {
                    expect(skeleton._getMeasuredWidthByCell(cell, 0, 0, 0)).toBeGreaterThan(0);
                }
                expect(workbook.getSnapshot()).toEqual(before);
            } finally {
                skeleton.dispose();
                univer.dispose();
                environment.restore();
            }
        }
    );
});

describe('Cell layout and merged styles', () => {
    it.each([
        { merged: false, rowHeight: 65, padding: 0, columns: ['ABC', 'DEF', 'GHI', 'JKL'] },
        { merged: true, rowHeight: 65, padding: 0, columns: ['ABCDEF', 'GHIJKL'] },
        { merged: true, rowHeight: 1, padding: 4, columns: Array.from('ABCDEFGHIJKL') },
        { merged: false, rowHeight: 40, padding: 0, content: 'A\u200BB', columns: ['A\u200BB'] },
        { merged: false, rowHeight: 40, padding: 0, content: 'A\u2060B', columns: ['A\u2060B'] },
    ])('wraps and measures stacked cells, including rows smaller than padding (merged: $merged, height: $rowHeight)', ({ merged, rowHeight, padding, columns, content = 'ABCDEFGHIJKL' }) => {
        const environment = setupRenderTestEnv();
        const measure = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text) => ({
            width: text.replace(/[\u200B\u2060]/g, '').length * 4,
            fontBoundingBoxAscent: 16,
            fontBoundingBoxDescent: 4,
            actualBoundingBoxAscent: 14,
            actualBoundingBoxDescent: 2,
        }));
        const univer = new Univer({ locale: LocaleType.EN_US });
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'wrapped-stack',
            sheetOrder: ['sheet'],
            sheets: { sheet: {
                id: 'sheet',
                name: 'Sheet',
                rowCount: 5,
                columnCount: 5,
                defaultRowHeight: rowHeight,
                defaultColumnWidth: 30,
                mergeData: merged ? [{ startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 }] : [],
                cellData: { 0: { 0: {
                    v: content,
                    s: { tr: { a: 0, v: BooleanNumber.TRUE }, tb: WrapStrategy.WRAP, pd: { t: padding, b: padding, l: padding, r: padding } },
                } } },
            } },
        });
        const worksheet = workbook.getActiveSheet()!;
        const skeleton = univer.__getInjector().createInstance(SpreadsheetSkeleton, worksheet, workbook.getStyles());
        try {
            skeleton.calculate();
            const cell = worksheet.getCellRaw(0, 0)!;
            const style = worksheet.getComposedCellStyleByCellData(0, 0, cell);
            skeleton._setFontStylesCache(0, 0, cell, style, true);
            const document = skeleton.stylesCache.fontMatrix.getValue(0, 0)!.documentSkeleton!;
            const renderedColumns = document.getSkeletonData()!.pages[0].sections[0].columns[0].lines.map((line) => line.divides.flatMap((divide) => divide.glyphGroup)
                .filter((glyph) => glyph.content && glyph.content !== '\r')
                .map((glyph) => glyph.content)
                .join(''));
            expect(renderedColumns.filter((column) => column.length > 0)).toEqual(columns);
            const size = getDocsSkeletonPageSize(document, 90)!;
            expect(size.height).toBeLessThanOrEqual(Math.max(20, rowHeight * (merged ? 2 : 1)));
            expect(skeleton._getMeasuredWidthByCell(cell, 0, 0, 30)).toBeCloseTo(size.width + padding * 2);
        } finally {
            skeleton.dispose();
            univer.dispose();
            measure.mockRestore();
            environment.restore();
        }
    });

    it.each([false, true])('stacks mixed scripts by font height without splitting graphemes or changing stored data (rich text: %s)', (richText) => {
        const environment = setupRenderTestEnv();
        const measure = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text) => ({
            width: text.length * 4,
            fontBoundingBoxAscent: 16,
            fontBoundingBoxDescent: 4,
            actualBoundingBoxAscent: 14,
            actualBoundingBoxDescent: 2,
        }));
        const univer = new Univer({ locale: LocaleType.EN_US });
        const content = 'Ai（）ー한é👩‍💻';
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'stacked-cell',
            sheetOrder: ['sheet'],
            sheets: { sheet: {
                id: 'sheet',
                name: 'Sheet',
                rowCount: 10,
                columnCount: 10,
                defaultColumnWidth: 100,
                defaultRowHeight: 80,
                cellData: { 0: { 0: {
                    v: content,
                    s: { tr: { a: 0, v: BooleanNumber.TRUE }, pd: { t: 0, b: 0, l: 0, r: 0 }, tb: WrapStrategy.CLIP },
                    p: richText
                        ? {
                            id: 'rich-stack',
                            documentStyle: {},
                            body: {
                                dataStream: `${content}\r\n`,
                                paragraphs: [{ startIndex: content.length, paragraphId: 'stacked-paragraph' }],
                                textRuns: [{ st: 0, ed: content.length, ts: { bl: BooleanNumber.TRUE } }],
                            },
                        }
                        : undefined,
                } } },
            } },
        });
        const worksheet = workbook.getActiveSheet()!;
        const injector = univer.__getInjector();
        const skeleton = injector.createInstance(SpreadsheetSkeleton, worksheet, workbook.getStyles());
        try {
            const before = Tools.deepClone(workbook.getSnapshot());
            skeleton.calculate();
            const cell = worksheet.getCellRaw(0, 0)!;
            const style = worksheet.getComposedCellStyleByCellData(0, 0, cell);
            skeleton._setFontStylesCache(0, 0, cell, style, true);
            const documentSkeleton = skeleton.stylesCache.fontMatrix.getValue(0, 0)!.documentSkeleton!;
            const glyphs = documentSkeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup)).filter((glyph) => glyph.content && glyph.content !== '\r');
            expect(glyphs.map((glyph) => glyph.content)).toEqual(['A', 'i', '（', '）', 'ー', '한', 'é', '👩‍💻']);
            expect(glyphs.reduce((count, glyph) => count + glyph.count, 0)).toBe(content.length);
            expect(glyphs.map((glyph) => glyph.width)).toEqual(new Array(8).fill(20));
            const size = getDocsSkeletonPageSize(documentSkeleton, 90)!;
            expect(size.height).toBeCloseTo(160);
            expect(skeleton.calculateAutoHeightForCell(0, 0)).toBeCloseTo(size.height);
            expect(skeleton._getMeasuredWidthByCell(cell, 0, 0, 100)).toBeCloseTo(size.width);

            documentSkeleton.getViewModel().getDataModel().updateDocumentDataPageSize(65);
            documentSkeleton.getViewModel().getDataModel().updateDocumentRenderConfig({ wrapStrategy: WrapStrategy.WRAP });
            documentSkeleton.makeDirty(true);
            documentSkeleton.calculate();
            const columns = documentSkeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines.map((line) => line.divides.flatMap((divide) => divide.glyphGroup)
                .filter((glyph) => glyph.content && glyph.content !== '\r'));
            expect(columns.map((column) => column.map((glyph) => glyph.content).join(''))).toEqual(['Ai（', '）ー한', 'é👩‍💻']);
            expect(getDocsSkeletonPageSize(documentSkeleton, 90)!.height).toBeLessThanOrEqual(65);

            const editor = worksheet.getCellDocumentModelWithFormula(cell, 0, 0)!.documentModel!;
            const editorSkeleton = DocumentSkeleton.create(new DocumentViewModel(editor), injector.get(LocaleService));
            try {
                editorSkeleton.calculate();
                const editorGlyph = editorSkeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines[0].divides[0].glyphGroup[0];
                expect(editorGlyph.width).toBe(4);
            } finally {
                editorSkeleton.dispose();
                editor.dispose();
            }
            expect(workbook.getSnapshot()).toEqual(before);
        } finally {
            skeleton.dispose();
            univer.dispose();
            measure.mockRestore();
            environment.restore();
        }
    });

    it.each([
        { documentFlavor: undefined, wordWrap: undefined },
        ...[DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) => [undefined, BooleanNumber.FALSE, BooleanNumber.TRUE].map((wordWrap) => ({ documentFlavor, wordWrap }))),
    ])('keeps Korean syllable wrapping in cells, including rich text from Docs: $documentFlavor, $wordWrap', ({ documentFlavor, wordWrap }) => {
        const environment = setupRenderTestEnv();
        const measure = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text) => ({
            width: text.length * 10,
            fontBoundingBoxAscent: 10,
            fontBoundingBoxDescent: 2,
            actualBoundingBoxAscent: 10,
            actualBoundingBoxDescent: 2,
        }));
        const univer = new Univer({ locale: LocaleType.EN_US });
        const content = '오늘 전략을';
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'korean-cell-wrapping',
            sheetOrder: ['sheet'],
            sheets: {
                sheet: {
                    id: 'sheet',
                    name: 'Sheet',
                    rowCount: 10,
                    columnCount: 10,
                    defaultColumnWidth: 50,
                    cellData: { 0: { 0: {
                        v: content,
                        s: { tb: WrapStrategy.WRAP, pd: { t: 0, b: 0, l: 0, r: 0 } },
                        p: documentFlavor == null
                            ? undefined
                            : {
                                id: 'korean-rich-cell',
                                documentStyle: { documentFlavor, textStyle: { lang: 'ko-KR' } },
                                body: {
                                    dataStream: `${content}\r\n`,
                                    paragraphs: [{ startIndex: content.length, paragraphId: 'korean-cell-paragraph', paragraphStyle: { wordWrap } }],
                                },
                            },
                    } } },
                },
            },
        });
        const worksheet = workbook.getActiveSheet()!;
        const skeleton = univer.__getInjector().createInstance(SpreadsheetSkeleton, worksheet, workbook.getStyles());
        try {
            skeleton.calculate();
            const before = Tools.deepClone(workbook.getSnapshot());
            const cell = worksheet.getCellRaw(0, 0)!;
            const style = worksheet.getComposedCellStyleByCellData(0, 0, cell);
            skeleton._setFontStylesCache(0, 0, cell, style, true);
            const cache = skeleton.stylesCache.fontMatrix.getValue(0, 0)!;
            let lines: string[];
            let renderedHeight: number;
            if (cache.documentSkeleton) {
                const document = cache.documentSkeleton.getViewModel().getDataModel();
                document.updateDocumentDataPageSize(50);
                cache.documentSkeleton.makeDirty(true);
                cache.documentSkeleton.calculate();
                const pages = cache.documentSkeleton.getSkeletonData()!.pages;
                const layoutLines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
                lines = layoutLines
                    .map((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)).join('').replace(/\r$/, ''));
                renderedHeight = layoutLines.reduce((height, line) => Math.max(height, line.top + line.marginTop + line.lineHeight), 0);
            } else {
                const simple = new DocSimpleSkeleton(content, cache.fontString, true, 50, Infinity, skeleton.textLineGap);
                lines = simple.calculate().map((line) => line.text);
                renderedHeight = simple.getTotalHeight();
            }
            expect(lines).toEqual(['오늘 전략', '을']);
            expect(skeleton.calculateAutoHeightForCell(0, 0)).toBeCloseTo(renderedHeight);
            expect(skeleton._getMeasuredWidthByCell(cell, 0, 0, 50)).toBeCloseTo(50);
            expect(workbook.getSnapshot()).toEqual(before);
        } finally {
            skeleton.dispose();
            univer.dispose();
            measure.mockRestore();
            environment.restore();
        }
    });

    it('renders justified plain text using the cell width', () => {
        const environment = setupRenderTestEnv();
        const univer = new Univer({ locale: LocaleType.EN_US });
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'justified-cell',
            styles: {
                justified: {
                    ht: HorizontalAlign.JUSTIFIED,
                    tb: WrapStrategy.WRAP,
                },
            },
            sheetOrder: ['sheet'],
            sheets: {
                sheet: {
                    id: 'sheet',
                    name: 'Sheet',
                    rowCount: 10,
                    columnCount: 10,
                    defaultColumnWidth: 72,
                    cellData: {
                        0: {
                            0: {
                                v: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen',
                                s: 'justified',
                            },
                        },
                    },
                },
            },
        });
        const worksheet = workbook.getActiveSheet()!;
        const skeleton = univer
            .__getInjector()
            .createInstance(SpreadsheetSkeleton, worksheet, workbook.getStyles());
        try {
            skeleton.calculate();
            const cell = worksheet.getCellRaw(0, 0)!;
            const style = worksheet.getComposedCellStyleByCellData(0, 0, cell);
            skeleton._setFontStylesCache(0, 0, cell, style, true);
            const documentSkeleton = skeleton.stylesCache.fontMatrix.getValue(0, 0)?.documentSkeleton;
            const lines = documentSkeleton?.getSkeletonData()?.pages[0].sections[0].columns[0].lines ?? [];
            const firstDivide = lines[0]?.divides[0];
            const visibleGlyphs = firstDivide?.glyphGroup.filter((glyph) => glyph.content !== '') ?? [];
            const lastGlyph = visibleGlyphs[visibleGlyphs.length - 1];

            expect(documentSkeleton).toBeDefined();
            expect(lines.length).toBeGreaterThan(1);
            expect(firstDivide?.isFull).toBe(true);
            expect(lastGlyph).toBeDefined();
            expect(lastGlyph!.left + lastGlyph!.width).toBeCloseTo(firstDivide!.width, 1);
        } finally {
            skeleton.dispose();
            univer.dispose();
            environment.restore();
        }
    });

    it('renders distributed plain text across the merged cell width', () => {
        const environment = setupRenderTestEnv();
        const univer = new Univer({ locale: LocaleType.EN_US });
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'distributed-merged-cell',
            styles: {
                distributed: {
                    ht: HorizontalAlign.DISTRIBUTED,
                },
            },
            sheetOrder: ['sheet'],
            sheets: {
                sheet: {
                    id: 'sheet',
                    name: 'Sheet',
                    rowCount: 10,
                    columnCount: 10,
                    defaultColumnWidth: 72,
                    mergeData: [
                        {
                            startRow: 0,
                            endRow: 0,
                            startColumn: 0,
                            endColumn: 2,
                            rangeType: RANGE_TYPE.NORMAL,
                        },
                    ],
                    cellData: {
                        0: {
                            0: { v: '重庆市建设工程质量监督总站', s: 'distributed' },
                        },
                    },
                },
            },
        });
        const worksheet = workbook.getActiveSheet()!;
        const skeleton = univer
            .__getInjector()
            .createInstance(SpreadsheetSkeleton, worksheet, workbook.getStyles());
        try {
            skeleton.calculate();
            const cell = worksheet.getCellRaw(0, 0)!;
            const style = worksheet.getComposedCellStyleByCellData(0, 0, cell);
            skeleton._setFontStylesCache(0, 0, cell, style, true);
            const documentSkeleton = skeleton.stylesCache.fontMatrix.getValue(0, 0)?.documentSkeleton;
            const divide = documentSkeleton?.getSkeletonData()?.pages[0].sections[0].columns[0].lines[0].divides[0];
            const visibleGlyphs = divide?.glyphGroup.filter((glyph) =>
                glyph.content !== '' && glyph.streamType !== DataStreamTreeTokenType.PARAGRAPH
            ) ?? [];
            const lastGlyph = visibleGlyphs[visibleGlyphs.length - 1];

            expect(documentSkeleton).toBeDefined();
            expect(lastGlyph).toBeDefined();
            expect(lastGlyph!.left + lastGlyph!.width).toBeCloseTo(divide!.width, 1);
            expect(divide?.paddingLeft).toBe(0);
        } finally {
            skeleton.dispose();
            univer.dispose();
            environment.restore();
        }
    });

    it('renders a merged border stored only on an edge cell', () => {
        const environment = setupRenderTestEnv();
        const univer = new Univer({ locale: LocaleType.EN_US });
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'merged-cell-edge-border',
            styles: {
                rightBorder: {
                    bd: {
                        r: { s: BorderStyleTypes.THIN, cl: { rgb: '#000000' } },
                    },
                },
            },
            sheetOrder: ['sheet'],
            sheets: {
                sheet: {
                    id: 'sheet',
                    name: 'Sheet',
                    rowCount: 10,
                    columnCount: 10,
                    mergeData: [
                        {
                            startRow: 0,
                            endRow: 0,
                            startColumn: 0,
                            endColumn: 1,
                            rangeType: RANGE_TYPE.NORMAL,
                        },
                    ],
                    cellData: {
                        0: {
                            0: { v: 'merged' },
                            1: { s: 'rightBorder' },
                        },
                    },
                },
            },
        });
        const worksheet = workbook.getActiveSheet()!;
        const skeleton = univer
            .__getInjector()
            .createInstance(SpreadsheetSkeleton, worksheet, workbook.getStyles());
        try {
            skeleton.calculate();
            const cell = worksheet.getCellRaw(0, 0)!;
            const style = worksheet.getComposedCellStyleByCellData(0, 0, cell);
            skeleton._setBorderStylesCache(0, 0, style, {
                mergeRange: {
                    startRow: 0,
                    endRow: 0,
                    startColumn: 0,
                    endColumn: 1,
                },
            });

            expect(skeleton.stylesCache.border?.getValue(0, 1)?.[BORDER_TYPE.RIGHT]).toEqual({
                type: BORDER_TYPE.RIGHT,
                style: BorderStyleTypes.THIN,
                color: '#000000',
            });
        } finally {
            skeleton.dispose();
            univer.dispose();
            environment.restore();
        }
    });
});

describe('General number display', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('uses the most precise scientific notation that fits a narrow column', () => {
        vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text) => ({
            fontBoundingBoxAscent: 0,
            fontBoundingBoxDescent: 0,
            actualBoundingBoxAscent: 0,
            actualBoundingBoxDescent: 0,
            width: text.length * 7,
        }));

        expect(getGeneralNumberDisplayText(148706409, '148706409', '13.33px SimSun', 66)).toBe('1.49E+08');
        expect(getGeneralNumberDisplayText(209501025, '209501025', '13.33px SimSun', 66)).toBe('2.1E+08');
        expect(getGeneralNumberDisplayText(800510403, '800510403', '13.33px SimSun', 66)).toBe('8.01E+08');
        expect(getGeneralNumberDisplayText(148706409, '148706409', '13.33px SimSun', 70)).toBe('148706409');
    });
});

describe('Custom number display', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('uses hashes when a formatted number does not fit', () => {
        vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text) => ({
            fontBoundingBoxAscent: 0,
            fontBoundingBoxDescent: 0,
            actualBoundingBoxAscent: 0,
            actualBoundingBoxDescent: 0,
            width: text.length * 7,
        }));

        expect(getCustomNumberDisplayText('2022-11-01 0:00:00', '13.33px SimSun', 66)).toBe('#########');
        expect(getCustomNumberDisplayText('10/1/2022', '13.33px SimSun', 70)).toBe('10/1/2022');
    });
});

describe('Cell display text overrides', () => {
    it('renders empty cell captions, suppresses labels, and keeps values untouched', () => {
        const environment = setupRenderTestEnv();
        const univer = new Univer({ locale: LocaleType.EN_US });
        const injector = univer.__getInjector();
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'display-text',
            sheetOrder: ['sheet'],
            sheets: {
                sheet: {
                    id: 'sheet',
                    rowCount: 5,
                    columnCount: 5,
                    defaultColumnWidth: 30,
                },
            },
        });
        const worksheet = workbook.getActiveSheet()!;
        injector.add([SpreadsheetSkeleton, {
            useFactory: function createTestInstance() {
                return injector.createInstance(SpreadsheetSkeleton, worksheet, workbook.getStyles());
            },
        }]);
        const skeleton = injector.get(SpreadsheetSkeleton);
        const cells = [
            { fontRenderExtension: { displayText: 'Missing' } },
            { v: 'Header', fontRenderExtension: { displayText: '' } },
            { v: 148706409, fontRenderExtension: { displayText: 'Long caption' } },
            { s: { tr: { a: 45 } }, fontRenderExtension: { displayText: 'Rotated' } },
        ];
        worksheet.__interceptViewModel((viewModel) => {
            viewModel.registerCellContentInterceptor({ getCell: (row, col) => col === 0 ? cells[row] : undefined });
        });
        try {
            skeleton.calculate();
            const bound = {
                left: skeleton.rowHeaderWidthAndMarginLeft,
                top: skeleton.columnHeaderHeightAndMarginTop,
                right: skeleton.rowHeaderWidthAndMarginLeft + 150,
                bottom: skeleton.columnHeaderHeightAndMarginTop + 120,
            };
            skeleton.setStylesCache({
                viewBound: bound,
                cacheBound: bound,
                viewportKey: 'viewMain',
            } as IViewportInfo);
            expect(skeleton.getFont(0, 0)?.displayText).toBe('Missing');
            expect(skeleton.getFont(1, 0)?.displayText).toBe('');
            expect(skeleton.getFont(2, 0)?.displayText).toBe('Long caption');
            expect(skeleton.getFont(3, 0)?.documentSkeleton?.getViewModel().getDataModel().getSnapshot().body?.dataStream).toContain('Rotated');
            expect(cells.map((_, row) => worksheet.getCellValueOnly(row, 0)?.v)).toEqual([undefined, 'Header', 148706409, undefined]);
        } finally {
            univer.dispose();
            environment.restore();
        }
    });
});

describe('Configured cell text line gap', () => {
    it.each([false, true])('keeps saved cells intact and includes inter-line gaps in auto height (rich: %s)', (rich) => {
        const environment = setupRenderTestEnv();
        const univer = new Univer({ locale: LocaleType.EN_US });
        const injector = univer.__getInjector();
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'line-gap',
            sheetOrder: ['sheet'],
            sheets: {
                sheet: {
                    id: 'sheet',
                    rowCount: 10,
                    columnCount: 10,
                    defaultColumnWidth: 200,
                    rowData: { 0: { h: 30 }, 1: { h: 15 } },
                    cellData: {
                        0: {
                            0: {
                                v: 'one\ntwo\nthree',
                                s: { fs: 12, tb: WrapStrategy.WRAP },
                                ...(rich
                                    ? {
                                        p: {
                                            id: 'rich-lines',
                                            documentStyle: {},
                                            body: {
                                                dataStream: 'one\rtwo\rthree\r\n',
                                                paragraphs: [{ startIndex: 3, paragraphId: 'one' }, { startIndex: 7, paragraphId: 'two' }, { startIndex: 13, paragraphId: 'three' }],
                                                sectionBreaks: [{ startIndex: 14, sectionId: 'section' }],
                                            },
                                        },
                                    }
                                    : {}),
                            },
                        },
                        1: { 0: { v: 'one', s: { fs: 12, tb: WrapStrategy.WRAP } } },
                    },
                },
            },
        });
        const worksheet = workbook.getActiveSheet()!;
        const baseline = injector.createInstance(SpreadsheetSkeleton, worksheet, workbook.getStyles());
        injector.get(IConfigService).setConfig(SHEET_TEXT_LINE_GAP, 2);
        const spaced = injector.createInstance(SpreadsheetSkeleton, worksheet, workbook.getStyles());
        try {
            baseline.calculate();
            spaced.calculate();
            const saved = Tools.deepClone(workbook.getSnapshot());
            expect(spaced.calculateAutoHeightForCell(0, 0)).toBeCloseTo(baseline.calculateAutoHeightForCell(0, 0)! + 4);
            expect(spaced.calculateAutoHeightForCell(1, 0)).toBe(baseline.calculateAutoHeightForCell(1, 0));
            expect(worksheet.getRowHeight(0)).toBe(30);
            if (rich) {
                const cell = worksheet.getCellRaw(0, 0)!;
                baseline._setFontStylesCache(0, 0, cell, {}, false);
                spaced._setFontStylesCache(0, 0, cell, {}, false);
                const oldLines = baseline.stylesCache.fontMatrix.getValue(0, 0)!.documentSkeleton!.getSkeletonData()!.pages[0].sections[0].columns[0].lines;
                const newLines = spaced.stylesCache.fontMatrix.getValue(0, 0)!.documentSkeleton!.getSkeletonData()!.pages[0].sections[0].columns[0].lines;
                expect(newLines).toHaveLength(oldLines.length);
                newLines.forEach((line, index) => {
                    expect(line.top + line.marginTop - oldLines[index].top - oldLines[index].marginTop).toBeCloseTo(index * 2);
                });
            }
            expect(workbook.getSnapshot()).toEqual(saved);
        } finally {
            baseline.dispose();
            spaced.dispose();
            univer.dispose();
            environment.restore();
        }
    });
});

describe('initial wrapped rich-text layout', () => {
    it.each([false, true])('uses the final cell width before calculating (merged: %s)', (merged) => {
        const environment = setupRenderTestEnv();
        const root = new Injector([[Univer]]);
        const univer = root.get(Univer);
        const text = 'Wrapped 中文 text '.repeat(30);
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'initial-wrapped-rich-layout',
            sheetOrder: ['sheet'],
            sheets: { sheet: {
                id: 'sheet',
                rowCount: 10,
                columnCount: 5,
                defaultColumnWidth: 100,
                defaultRowHeight: 200,
                mergeData: merged ? [{ startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 }] : [],
                cellData: { 0: { 0: { s: { tb: WrapStrategy.WRAP }, p: {
                    id: 'wrapped-rich-cell',
                    body: { dataStream: `${text}\r\n`, paragraphs: [{ startIndex: text.length, paragraphId: 'wrapped-rich-paragraph' }], textRuns: [{ st: 0, ed: text.length, ts: { ff: 'Arial', fs: 12 } }] },
                    documentStyle: { pageSize: { width: 700, height: 1000 } },
                } } } },
            } },
        });
        const injector = univer.__getInjector();
        injector.add([SpreadsheetSkeleton, { useFactory: () => injector.createInstance(SpreadsheetSkeleton, workbook.getActiveSheet()!, workbook.getStyles()) }]);
        const skeleton = injector.get(SpreadsheetSkeleton);
        try {
            skeleton.calculate();
            const before = Tools.deepClone(workbook.getSnapshot());
            const cell = skeleton.worksheet.getCellRaw(0, 0)!;
            skeleton._setFontStylesCache(0, 0, cell, skeleton.worksheet.getComposedCellStyle(0, 0), true);
            const document = skeleton.stylesCache.fontMatrix.getValue(0, 0)!.documentSkeleton!;
            const model = document.getViewModel().getDataModel();
            expect(model.documentStyle.pageSize!.width).toBe(merged ? 200 : 100);
            expect(document.getSkeletonData()!.pages[0].sections[0].columns[0].lines.length).toBeGreaterThan(1);
            const data = document.getSkeletonData();
            model.updateDocumentDataPageSize(merged ? 200 : 100);
            document.calculate();
            expect(document.getSkeletonData()).toBe(data);
            expect(workbook.getSnapshot()).toEqual(before);
        } finally {
            root.dispose();
            environment.restore();
        }
    });
});

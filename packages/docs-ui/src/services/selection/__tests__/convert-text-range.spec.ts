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
    CustomRangeType,
    DataStreamTreeTokenType,
    DocumentDataModel,
    DocumentFlavor,
    Injector,
    LocaleService,
    LocaleType,
    PositionedObjectLayoutType,
    Univer,
} from '@univerjs/core';
import {
    DocumentSkeleton,
    DocumentSkeletonPageType,
    DocumentViewModel,
    FontCache,
    PageLayoutType,
    setDocsTableRenderViewportProvider,
    Transform,
} from '@univerjs/engine-render';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    compareNodePosition,
    compareNodePositionLogic,
    findDocRangeNodePositions,
    getOneTextSelectionRange,
    NodePositionConvertToCursor,
    pushToPoints,
} from '../convert-text-range';
import { getAnchorBounding, getLineBounding, TextRange } from '../text-range';

let testInjector: Injector;
beforeEach(() => {
    testInjector = new Injector();
});
afterEach(() => testInjector.dispose());

describe('selection convert text range helpers', () => {
    it.each(([undefined, 'hard', 'rendered'] as const).flatMap((pageBreak) => [false, true].map((collapsed) => ({ pageBreak, collapsed }))))('uses visible field metrics after a hidden boundary (page break: $pageBreak, collapsed: $collapsed)', ({ pageBreak, collapsed }) => {
        const previousContext = Reflect.get(FontCache, '_context');
        Reflect.set(FontCache, '_context', null);
        FontCache.invalidateMetrics(() => true);
        const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
            font: '',
            measureText: (text: string) => ({
                width: text.length * 8,
                fontBoundingBoxAscent: 8,
                fontBoundingBoxDescent: 2,
                actualBoundingBoxAscent: 8,
                actualBoundingBoxDescent: 2,
            }),
        } as unknown as CanvasRenderingContext2D);
        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        locale.load({ [LocaleType.EN_US]: {} });
        locale.setLocale(LocaleType.EN_US);
        const prefix = pageBreak
            ? `${DataStreamTreeTokenType.CUSTOM_RANGE_START}Before\r${DataStreamTreeTokenType.PAGE_BREAK}`
            : DataStreamTreeTokenType.CUSTOM_RANGE_START;
        const dataStream = `${prefix}i${DataStreamTreeTokenType.CUSTOM_RANGE_END}\r\n`;
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'reference-marker-caret',
            body: {
                dataStream,
                renderedPageBreaks: pageBreak === 'rendered' ? [prefix.length - 1] : undefined,
                paragraphs: [
                    ...(pageBreak ? [{ startIndex: prefix.indexOf('\r'), paragraphId: 'before' }] : []),
                    { startIndex: dataStream.length - 2, paragraphId: 'reference' },
                ],
                sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'section' }],
                customRanges: [{
                    rangeId: 'reference',
                    rangeType: CustomRangeType.FIELD,
                    startIndex: 0,
                    endIndex: prefix.length + 1,
                    properties: pageBreak
                        ? { fieldType: 'TOC', instruction: 'TOC \\o "1-3"', cachedResult: 'Before\r\fi' }
                        : { fieldType: 'PAGE', instruction: 'PAGE', cachedResult: 'i' },
                }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 300, height: 300 },
                marginTop: 10,
                marginBottom: 10,
                marginLeft: 10,
                marginRight: 10,
            },
        });
        const before = JSON.stringify(model.getSnapshot());
        const view = univer.__getInjector().createInstance(DocumentViewModel, model);
        const skeleton = DocumentSkeleton.create(view, locale);
        try {
            skeleton.calculate();
            const positions = findDocRangeNodePositions(skeleton, prefix.length, prefix.length)!;
            const start = positions.startPosition;
            const glyph = skeleton.getSkeletonData()!.pages[start.page].sections[start.section].columns[start.column].lines[start.line].divides[start.divide].glyphGroup[start.glyph];
            const converter = univer.__getInjector().createInstance(NodePositionConvertToCursor, {
                docsLeft: 0,
                docsTop: 0,
                pageLayoutType: PageLayoutType.VERTICAL,
                pageMarginLeft: 0,
                pageMarginTop: 0,
            } as never, skeleton);
            const result = converter.getRangePointData(start, collapsed ? start : positions.endPosition);
            const bounds = getAnchorBounding(result.contentBoxPointGroup);

            expect(glyph.content).toBe('i');
            expect(start.page).toBe(pageBreak === 'hard' ? 1 : 0);
            expect(bounds.height).toBeGreaterThan(0);
            expect(bounds.height).toBeCloseTo(
                (glyph.bBox.fontAscent ?? glyph.bBox.ba) + (glyph.bBox.fontDescent ?? glyph.bBox.bd)
            );
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            skeleton.dispose();
            view.dispose();
            model.dispose();
            univer.dispose();
            canvas.mockRestore();
            Reflect.set(FontCache, '_context', previousContext);
            FontCache.invalidateMetrics(() => true);
        }
    });

    it.each((['header', 'footer'] as const).flatMap((kind) =>
        ([undefined, 'editor', 'printing'] as const).flatMap((mode) =>
            [false, true].map((outsideViewport) => ({ kind, mode, outsideViewport }))
        )
    ))('keeps $kind table geometry in its render mode ($mode, outside viewport: $outsideViewport)', ({ kind, mode, outsideViewport }) => {
        const viewport = vi.fn(() => ({ contentWidth: 500, scrollLeft: 30, viewportWidth: 100 }));
        setDocsTableRenderViewportProvider(viewport);
        const glyphLeft = outsideViewport ? 250 : 50;
        const createStory = (type: DocumentSkeletonPageType, sourceStart: number) => {
            const cell = {
                left: 0,
                marginLeft: 0,
                marginTop: 0,
                sections: [{
                    top: 0,
                    columns: [{
                        left: 0,
                        lines: [{
                            top: 0,
                            asc: 10,
                            lineHeight: 20,
                            marginTop: 0,
                            marginBottom: 0,
                            paddingTop: 0,
                            divides: [{
                                st: sourceStart,
                                left: 0,
                                paddingLeft: 0,
                                glyphGroup: [{ count: 1, glyphType: 'LETTER', left: glyphLeft, width: 10, bBox: { ba: 8, bd: 2 } }],
                            }],
                        }],
                    }],
                }],
            };
            const row = { cells: [cell], index: 0, top: 0, height: 20 };
            const table = { tableId: 'shared-table', left: 7, top: 4, rows: [row] };
            const story = {
                type,
                pageWidth: 420,
                pageHeight: 100,
                height: 20,
                marginLeft: 0,
                marginTop: type === DocumentSkeletonPageType.HEADER ? 12 : 0,
                marginBottom: 30,
                sections: [],
                skeTables: new Map([['shared-table', table]]),
            };
            (cell as { parent?: unknown }).parent = row;
            (row as { parent?: unknown }).parent = table;
            (table as { parent?: unknown }).parent = story;
            return story;
        };
        const header = createStory(DocumentSkeletonPageType.HEADER, 7);
        const footer = createStory(DocumentSkeletonPageType.FOOTER, 9);
        const skeleton = {
            getSkeletonData: () => ({
                pages: [{ pageWidth: 600, pageHeight: 500, marginLeft: 50, marginTop: 100, headerId: 'header', footerId: 'footer', skeTables: new Map() }],
                skeHeaders: new Map([['header', new Map([[600, header]])]]),
                skeFooters: new Map([['footer', new Map([[600, footer]])]]),
            }),
            getViewModel: () => ({ getDataModel: () => ({ getUnitId: () => 'unit' }) }),
        };
        const position = {
            page: 0,
            pageType: DocumentSkeletonPageType.CELL,
            segmentPage: 0,
            segmentId: kind,
            path: ['skeTables', 'shared-table', 'rows', 0, 'cells', 0],
            section: 0,
            column: 0,
            line: 0,
            divide: 0,
            glyph: 0,
        };
        const converter = testInjector.createInstance(NodePositionConvertToCursor, {
            docsLeft: 0,
            docsTop: 0,
            pageLayoutType: 0,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        } as never, skeleton as never, mode);

        const leading = { ...position, isBack: true };
        const trailing = { ...position, isBack: false };
        expect(compareNodePosition(trailing, leading)).toEqual({ start: leading, end: trailing });
        const result = converter.getRangePointData(leading, trailing);

        expect(result.cursorList[0].startOffset).toBe(kind === 'header' ? 7 : 9);
        expect(viewport).toHaveBeenCalledTimes(mode === 'printing' ? 0 : 1);
        if (outsideViewport && mode !== 'printing') {
            expect(result.contentBoxPointGroup).toEqual([]);
            return;
        }
        expect(result.contentBoxPointGroup).toHaveLength(1);
        const bounds = getAnchorBounding(result.contentBoxPointGroup);
        expect(bounds.left).toBe(50 + 7 + glyphLeft - (mode === 'printing' ? 0 : 30));
        if (kind === 'header') {
            expect(bounds.top).toBeLessThan(100);
        } else {
            expect(bounds.top).toBeGreaterThan(400);
        }
    });

    afterEach(() => {
        setDocsTableRenderViewportProvider(null);
    });

    it('compares node positions in document order', () => {
        const start = { page: 0, section: 0, column: 0, line: 0, divide: 0, glyph: 0 } as never;
        const end = { page: 0, section: 0, column: 0, line: 1, divide: 0, glyph: 0 } as never;
        const earlierPage = { page: 0, section: 1, column: 0, line: 0, divide: 0, glyph: 0 } as never;
        const laterPage = { page: 1, section: 0, column: 0, line: 0, divide: 0, glyph: 0 } as never;

        expect(compareNodePositionLogic(start, end)).toBe(true);
        expect(compareNodePositionLogic(end, start)).toBe(false);
        expect(compareNodePositionLogic(earlierPage, laterPage)).toBe(true);
        expect(compareNodePosition(start, end)).toEqual({ start, end });
        expect(compareNodePosition(end, start)).toEqual({ start, end });
    });

    it('orders positions in different document columns by their column-group path', () => {
        const firstColumnEnd = {
            page: 0,
            pageType: DocumentSkeletonPageType.CELL,
            section: 0,
            column: 0,
            line: 0,
            divide: 0,
            glyph: 2,
            path: ['pages', 0, 'skeColumnGroups', 'cg-1', 'columns', 0, 'page'],
        } as never;
        const secondColumnStart = {
            page: 0,
            pageType: DocumentSkeletonPageType.CELL,
            section: 0,
            column: 0,
            line: 0,
            divide: 0,
            glyph: 0,
            path: ['pages', 0, 'skeColumnGroups', 'cg-1', 'columns', 1, 'page'],
        } as never;

        expect(compareNodePositionLogic(firstColumnEnd, secondColumnStart)).toBe(true);
        expect(compareNodePositionLogic(secondColumnStart, firstColumnEnd)).toBe(false);
        expect(compareNodePosition(secondColumnStart, firstColumnEnd)).toEqual({
            start: firstColumnEnd,
            end: secondColumnStart,
        });
    });

    it('merges cursor fragments into one text range', () => {
        expect(getOneTextSelectionRange([])).toBeUndefined();
        expect(getOneTextSelectionRange([
            { startOffset: 2, endOffset: 2, collapsed: true },
        ] as never)).toEqual({
            startOffset: 2,
            endOffset: 2,
            collapsed: true,
        });
        expect(getOneTextSelectionRange([
            { startOffset: 2, endOffset: 4, collapsed: false },
            { startOffset: 5, endOffset: 8, collapsed: false },
        ] as never)).toEqual({
            startOffset: 2,
            endOffset: 8,
            collapsed: false,
        });
    });

    it('converts positions into polygon points and bounding boxes', () => {
        const points = pushToPoints({
            startX: 10,
            startY: 20,
            endX: 30,
            endY: 40,
        });

        expect(points).toEqual([
            { x: 10, y: 20 },
            { x: 30, y: 20 },
            { x: 30, y: 40 },
            { x: 10, y: 40 },
            { x: 10, y: 20 },
        ]);
        expect(getAnchorBounding([points])).toEqual({
            left: 10,
            top: 20,
            width: 20,
            height: 20,
        });
        expect(getLineBounding([
            points,
            [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 0, y: 2 }],
        ])).toEqual([
            { left: 10, right: 30, top: 20, bottom: 40 },
            { left: 0, right: 4, top: 0, bottom: 2 },
        ]);
    });

    it.each([false, true].flatMap((vertical) =>
        ([undefined, 'printing'] as const).map((mode) => ({ vertical, mode }))
    ))('projects body cell cursors in their render mode (vertical: $vertical, mode: $mode)', ({ vertical, mode }) => {
        setDocsTableRenderViewportProvider((unitId, tableId) => {
            if (unitId !== 'unit-1' || tableId !== 'table-1') {
                return null;
            }

            return {
                contentWidth: 400,
                scrollLeft: 50,
                viewportWidth: 120,
            };
        });

        const glyph = {
            bBox: { ba: 8, bd: 2 },
            count: 1,
            glyphType: 'LETTER',
            left: 20,
            width: 10,
        };
        const cell = {
            left: 100,
            pageWidth: 40,
            cellTextDirection: vertical ? 'tbRlV' : undefined,
            marginLeft: 0,
            marginTop: 0,
            sections: [{
                columns: [{
                    left: 0,
                    lines: [{
                        asc: 10,
                        divides: [{
                            glyphGroup: [glyph],
                            left: 0,
                            paddingLeft: 0,
                        }],
                        lineHeight: 20,
                        marginBottom: 0,
                        marginTop: 0,
                        paddingTop: 0,
                        top: 0,
                    }],
                }],
                top: 0,
            }],
        };
        const row = {
            cells: [cell],
            height: 20,
            index: 0,
            top: 0,
        };
        const table = {
            left: 0,
            rows: [row],
            tableId: 'table-1',
            top: 0,
        };
        const page = {
            marginLeft: 0,
            marginTop: 0,
            pageHeight: 500,
            pageWidth: 500,
            skeTables: new Map([['table-1', table]]),
        };

        (cell as { parent?: unknown }).parent = row;
        (row as { parent?: unknown }).parent = table;

        const skeleton = {
            getSkeletonData: () => ({
                pages: [page],
                skeFooters: new Map(),
                skeHeaders: new Map(),
            }),
            getViewModel: () => ({
                getDataModel: () => ({
                    getUnitId: () => 'unit-1',
                }),
            }),
        };
        const position = {
            column: 0,
            divide: 0,
            glyph: 0,
            isBack: false,
            line: 0,
            page: 0,
            pageType: DocumentSkeletonPageType.CELL,
            path: ['pages', 0, 'skeTables', 'table-1', 'rows', 0, 'cells', 0],
            section: 0,
            segmentPage: 0,
        };

        const convertor = new NodePositionConvertToCursor({
            docsLeft: 0,
            docsTop: 0,
            pageLayoutType: 0,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        } as never, skeleton as never, mode);

        const result = convertor.getRangePointData(position, position);

        const bounds = getAnchorBounding(result.contentBoxPointGroup);
        const scrollOffset = mode === 'printing' ? 50 : 0;
        if (vertical) {
            expect(bounds).toMatchObject({ left: 78 + scrollOffset, top: 20, width: 10, height: 10 });
        } else {
            expect(bounds.left).toBe(70 + scrollOffset);
        }
    });

    it.each([true, false])('paints a remapped caret at a single position on its first refresh (pointer hit: %s)', (hasHit) => {
        const position = {
            page: 1,
            section: 0,
            column: 0,
            line: 0,
            divide: 0,
            glyph: 0,
            isBack: true,
            segmentPage: 1,
            pageType: DocumentSkeletonPageType.CELL,
            path: ['pages', 1, 'skeTables', 'table', 'rows', 0, 'cells', 0],
        };
        const lookup = vi.fn(() => position);
        const scene = { addObject: vi.fn() };
        const points = [{ x: 12, y: 20 }, { x: 12, y: 20 }, { x: 12, y: 36 }, { x: 12, y: 36 }];
        const geometry = vi.spyOn(NodePositionConvertToCursor.prototype, 'getRangePointData').mockReturnValue({
            contentBoxPointGroup: [points],
            borderBoxPointGroup: [],
            cursorList: [],
        });
        const range = testInjector.createInstance(TextRange, scene as never, { getOffsetConfig: () => ({ docsLeft: 0, docsTop: 0 }) } as never, { findNodePositionByCharIndex: lookup, findGlyphByPosition: () => null } as never, hasHit ? position : undefined, undefined, undefined, '', -1, { startOffset: 41, endOffset: 41 });
        try {
            expect(lookup).toHaveBeenCalledTimes(hasHit ? 0 : 1);
            expect(geometry).toHaveBeenCalledWith(position, position);
            expect(range.getAnchor()).toMatchObject({ left: 12, top: 20, height: 16 });
            expect(range.startOffset).toBe(41);
        } finally {
            range.dispose();
            geometry.mockRestore();
        }
    });

    it('does not pass a cross-cell structural range to the text selection converter', () => {
        const first = {
            pageType: DocumentSkeletonPageType.CELL,
            path: ['pages', 0, 'skeTables', 'table-1', 'rows', 0, 'cells', 0],
        } as never;
        const second = {
            pageType: DocumentSkeletonPageType.CELL,
            path: ['pages', 0, 'skeTables', 'table-1', 'rows', 0, 'cells', 1],
        } as never;
        const skeleton = {
            findNodePositionByCharIndex: (index: number) => index === 1 ? first : second,
        } as never;

        expect(findDocRangeNodePositions(skeleton, 1, 2)).toBeUndefined();
    });

    it('skips unmaterialized offsets while preserving body, split cell and column endpoints', () => {
        const available = new Set([21, 7000, 9000]);
        const lookup = vi.fn((offset: number, isBack: boolean) =>
            available.has(offset) && (offset !== 21 || isBack) ? { glyph: offset } : undefined);
        const pages = [
            { st: 0, ed: 20 },
            { st: 21, ed: 9999, isMaterializationPlaceholder: true },
            {
                st: 10000,
                ed: 10009,
                skeTables: new Map([['split', { rows: [{ cells: [{ st: 7000, ed: 7000 }] }] }]]),
                skeColumnGroups: new Map([['columns', { columns: [{ st: 9000, ed: 9000 }] }]]),
            },
        ];
        testInjector.add([DocumentSkeleton, { useValue: {
            getSkeletonData: () => ({ pages }),
            findNodePositionByCharIndex: lookup,
        } as unknown as DocumentSkeleton }]);
        const skeleton = testInjector.get(DocumentSkeleton);
        expect(findDocRangeNodePositions(skeleton, 9, 9999)).toEqual({
            startPosition: { glyph: 21 },
            endPosition: { glyph: 9000 },
        });
        expect(findDocRangeNodePositions(skeleton, 4000, 8000)).toEqual({
            startPosition: { glyph: 7000 },
            endPosition: { glyph: 7000 },
        });
        expect(findDocRangeNodePositions(skeleton, 2000, 6000)).toBeUndefined();
        expect(lookup.mock.calls.length).toBeLessThan(30);
        pages[1].isMaterializationPlaceholder = false;
        available.add(2000);
        expect(findDocRangeNodePositions(skeleton, 1999, 2001)).toEqual({
            startPosition: { glyph: 2000 },
            endPosition: { glyph: 2000 },
        });
    });

    it('resolves visible positions inside structural range sentinels', () => {
        const start = { glyph: 1, isBack: true } as never;
        const end = { glyph: 8, isBack: false } as never;
        const skeleton = {
            findNodePositionByCharIndex: (index: number, isBack: boolean) => index === 12
                ? start
                : index === 18 && !isBack
                    ? end
                    : undefined,
        } as unknown as DocumentSkeleton;

        expect(findDocRangeNodePositions(skeleton, 10, 20)).toEqual({ startPosition: start, endPosition: end });
    });

    it('includes ancestor table and cell offsets for a nested vertical cell selection', () => {
        const glyph = {
            bBox: { ba: 8, bd: 2 },
            count: 1,
            glyphType: 'LETTER',
            left: 20,
            width: 10,
        };
        const innerCell = {
            cellTextDirection: 'tbRlV',
            left: 19,
            marginLeft: 3,
            marginTop: 4,
            pageWidth: 40,
            sections: [{
                columns: [{
                    left: 0,
                    lines: [{
                        asc: 10,
                        divides: [{ glyphGroup: [glyph], left: 0, paddingLeft: 0 }],
                        lineHeight: 20,
                        marginBottom: 0,
                        marginTop: 0,
                        paddingTop: 0,
                        top: 0,
                    }],
                }],
                top: 0,
            }],
        };
        const innerRow = { cells: [innerCell], height: 20, index: 0, top: 17 };
        const innerTable = { left: 11, rows: [innerRow], tableId: 'inner', top: 13 };
        const outerCell = {
            left: 30,
            marginLeft: 5,
            marginTop: 7,
            sections: [],
            skeTables: new Map([['inner', innerTable]]),
        };
        const outerRow = { cells: [outerCell], height: 100, index: 0, top: 0 };
        const outerTable = { left: 100, rows: [outerRow], tableId: 'outer', top: 200 };
        const page = {
            marginLeft: 10,
            marginTop: 20,
            pageHeight: 500,
            pageWidth: 500,
            skeTables: new Map([['outer', outerTable]]),
        };

        (innerCell as { parent?: unknown }).parent = innerRow;
        (innerRow as { parent?: unknown }).parent = innerTable;
        (innerTable as { parent?: unknown }).parent = outerCell;
        (outerCell as { parent?: unknown }).parent = outerRow;
        (outerRow as { parent?: unknown }).parent = outerTable;
        (outerTable as { parent?: unknown }).parent = page;

        const skeleton = {
            getSkeletonData: () => ({ pages: [page], skeFooters: new Map(), skeHeaders: new Map() }),
            getViewModel: () => ({ getDataModel: () => ({ getUnitId: () => 'unit-1' }) }),
        };
        const position = {
            column: 0,
            divide: 0,
            glyph: 0,
            isBack: false,
            line: 0,
            page: 0,
            pageType: DocumentSkeletonPageType.CELL,
            path: ['pages', 0, 'skeTables', 'outer', 'rows', 0, 'cells', 0, 'skeTables', 'inner', 'rows', 0, 'cells', 0],
            section: 0,
            segmentPage: 0,
        };
        const convertor = new NodePositionConvertToCursor({
            docsLeft: 0,
            docsTop: 0,
            pageLayoutType: 0,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        } as never, skeleton as never);

        expect(getAnchorBounding(convertor.getRangePointData(position, position).contentBoxPointGroup)).toMatchObject({
            left: 199,
            top: 280,
            width: 10,
            height: 10,
        });
    });

    it('projects header table cell cursors from the segment page without requiring a body page index', () => {
        const glyph = {
            bBox: { ba: 8, bd: 2 },
            count: 1,
            glyphType: 'LETTER',
            left: 20,
            width: 10,
        };
        const cell = {
            left: 30,
            marginLeft: 0,
            marginTop: 0,
            sections: [{
                columns: [{
                    left: 0,
                    lines: [{
                        asc: 10,
                        divides: [{
                            glyphGroup: [glyph],
                            left: 0,
                            paddingLeft: 0,
                        }],
                        lineHeight: 20,
                        marginBottom: 0,
                        marginTop: 0,
                        paddingTop: 0,
                        top: 0,
                    }],
                }],
                top: 0,
            }],
        };
        const row = {
            cells: [cell],
            height: 20,
            index: 0,
            top: 0,
        };
        const table = {
            left: 7,
            rows: [row],
            tableId: 'header-table',
            top: 4,
        };
        const headerPage = {
            marginLeft: 0,
            marginTop: 12,
            pageHeight: 100,
            pageWidth: 420,
            sections: [],
            skeTables: new Map([['header-table', table]]),
            type: DocumentSkeletonPageType.HEADER,
        };
        const page = {
            headerId: 'header-1',
            marginLeft: 50,
            marginTop: 100,
            pageHeight: 500,
            pageWidth: 600,
            skeTables: new Map(),
        };

        (cell as { parent?: unknown }).parent = row;
        (row as { parent?: unknown }).parent = table;
        (table as { parent?: unknown }).parent = headerPage;

        const skeleton = {
            getSkeletonData: () => ({
                pages: [page],
                skeFooters: new Map(),
                skeHeaders: new Map([['header-1', new Map([[600, headerPage]])]]),
            }),
            getViewModel: () => ({
                getDataModel: () => ({
                    getUnitId: () => 'unit-1',
                }),
            }),
        };
        const position = {
            column: 0,
            divide: 0,
            glyph: 0,
            isBack: false,
            line: 0,
            page: -1,
            pageType: DocumentSkeletonPageType.CELL,
            path: ['skeTables', 'header-table', 'rows', 0, 'cells', 0],
            section: 0,
            segmentPage: 0,
        };

        const convertor = new NodePositionConvertToCursor({
            docsLeft: 0,
            docsTop: 0,
            pageLayoutType: 0,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        } as never, skeleton as never);

        const result = convertor.getRangePointData(position, position);

        expect(getAnchorBounding(result.contentBoxPointGroup).left).toBe(107);
        expect(getAnchorBounding(result.contentBoxPointGroup).top).toBe(18);
    });

    it('projects column page cursors through the column group offset', () => {
        const glyph = {
            bBox: { ba: 8, bd: 2 },
            count: 1,
            glyphType: 'LETTER',
            left: 20,
            width: 10,
        };
        const columnPage = {
            marginLeft: 0,
            marginTop: 0,
            sections: [{
                columns: [{
                    left: 0,
                    lines: [{
                        asc: 10,
                        divides: [{
                            glyphGroup: [glyph],
                            left: 0,
                            paddingLeft: 0,
                        }],
                        lineHeight: 20,
                        marginBottom: 0,
                        marginTop: 0,
                        paddingTop: 0,
                        top: 0,
                    }],
                }],
                top: 0,
            }],
        };
        const columnGroupColumn = {
            left: 60,
            page: columnPage,
            top: 4,
        };
        const columnGroup = {
            columnGroupId: 'cg-1',
            columns: [columnGroupColumn],
            left: 20,
            top: 30,
        };
        const page = {
            marginLeft: 0,
            marginTop: 0,
            pageHeight: 500,
            pageWidth: 500,
            skeColumnGroups: new Map([['cg-1', columnGroup]]),
            skeTables: new Map(),
        };

        (columnPage as { parent?: unknown }).parent = columnGroupColumn;
        (columnGroupColumn as { parent?: unknown }).parent = columnGroup;
        (columnGroup as { parent?: unknown }).parent = page;

        const skeleton = {
            getSkeletonData: () => ({
                pages: [page],
                skeFooters: new Map(),
                skeHeaders: new Map(),
            }),
            getViewModel: () => ({
                getDataModel: () => ({
                    getUnitId: () => 'unit-1',
                }),
            }),
        };
        const position = {
            column: 0,
            divide: 0,
            glyph: 0,
            isBack: false,
            line: 0,
            page: 0,
            pageType: DocumentSkeletonPageType.CELL,
            path: ['pages', 0, 'skeColumnGroups', 'cg-1', 'columns', 0, 'page'],
            section: 0,
            segmentPage: 0,
        };

        const convertor = new NodePositionConvertToCursor({
            docsLeft: 0,
            docsTop: 0,
            pageLayoutType: 0,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        } as never, skeleton as never);

        const result = convertor.getRangePointData(position, position);

        expect(getAnchorBounding(result.contentBoxPointGroup).left).toBe(100);
    });

    it('projects table cell cursors inside column groups through the column and table offsets', () => {
        const glyph = {
            bBox: { ba: 8, bd: 2 },
            count: 1,
            glyphType: 'LETTER',
            left: 20,
            width: 10,
        };
        const cell = {
            left: 30,
            marginLeft: 3,
            marginTop: 0,
            sections: [{
                columns: [{
                    left: 0,
                    lines: [{
                        asc: 10,
                        divides: [{
                            glyphGroup: [glyph],
                            left: 0,
                            paddingLeft: 0,
                        }],
                        lineHeight: 20,
                        marginBottom: 0,
                        marginTop: 0,
                        paddingTop: 0,
                        top: 0,
                    }],
                }],
                top: 0,
            }],
        };
        const row = {
            cells: [cell],
            height: 20,
            index: 0,
            top: 0,
        };
        const table = {
            left: 7,
            rows: [row],
            tableId: 'table-in-column',
            top: 0,
        };
        const columnPage = {
            marginLeft: 5,
            marginTop: 0,
            sections: [],
            skeTables: new Map([['table-in-column', table]]),
        };
        const columnGroupColumn = {
            left: 60,
            page: columnPage,
            top: 4,
        };
        const columnGroup = {
            columnGroupId: 'cg-1',
            columns: [columnGroupColumn],
            left: 20,
            top: 30,
        };
        const page = {
            marginLeft: 0,
            marginTop: 0,
            pageHeight: 500,
            pageWidth: 500,
            skeColumnGroups: new Map([['cg-1', columnGroup]]),
            skeTables: new Map(),
        };

        (cell as { parent?: unknown }).parent = row;
        (row as { parent?: unknown }).parent = table;
        (table as { parent?: unknown }).parent = columnPage;
        (columnPage as { parent?: unknown }).parent = columnGroupColumn;
        (columnGroupColumn as { parent?: unknown }).parent = columnGroup;
        (columnGroup as { parent?: unknown }).parent = page;

        const skeleton = {
            getSkeletonData: () => ({
                pages: [page],
                skeFooters: new Map(),
                skeHeaders: new Map(),
            }),
            getViewModel: () => ({
                getDataModel: () => ({
                    getUnitId: () => 'unit-1',
                }),
            }),
        };
        const position = {
            column: 0,
            divide: 0,
            glyph: 0,
            isBack: false,
            line: 0,
            page: 0,
            pageType: DocumentSkeletonPageType.CELL,
            path: ['pages', 0, 'skeColumnGroups', 'cg-1', 'columns', 0, 'page', 'skeTables', 'table-in-column', 'rows', 0, 'cells', 0],
            section: 0,
            segmentPage: 0,
        };

        const convertor = new NodePositionConvertToCursor({
            docsLeft: 0,
            docsTop: 0,
            pageLayoutType: 0,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        } as never, skeleton as never);

        const result = convertor.getRangePointData(position, position);

        expect(getAnchorBounding(result.contentBoxPointGroup).left).toBe(145);
    });

    it('projects selections through sibling traditional section columns without accumulating offsets', () => {
        const createLine = () => ({
            asc: 10,
            divides: [{
                glyphGroup: [{
                    bBox: { ba: 8, bd: 2 },
                    count: 1,
                    glyphType: 'LETTER',
                    left: 0,
                    width: 10,
                }],
                left: 0,
                paddingLeft: 0,
            }],
            lineHeight: 20,
            marginBottom: 0,
            marginTop: 0,
            paddingTop: 0,
            top: 0,
        });
        const page = {
            marginLeft: 0,
            marginTop: 0,
            pageHeight: 500,
            pageWidth: 500,
            sections: [{
                columns: [{ left: 0, lines: [createLine()] }],
                top: 10,
            }, {
                columns: [
                    { left: 0, lines: [createLine()] },
                    { left: 30, lines: [createLine()] },
                    { left: 60, lines: [createLine()] },
                ],
                top: 100,
            }],
        };
        const skeleton: DocumentSkeleton = Object.assign(Object.create(DocumentSkeleton.prototype), {
            getSkeletonData: () => ({
                pages: [page],
                skeFooters: new Map(),
                skeHeaders: new Map(),
            }),
        });
        const start = {
            column: 0,
            divide: 0,
            glyph: 0,
            isBack: true,
            line: 0,
            page: 0,
            pageType: DocumentSkeletonPageType.BODY,
            path: ['pages', 0],
            section: 0,
            segmentPage: -1,
        };
        const end = {
            ...start,
            column: 2,
            isBack: false,
            section: 1,
        };
        const convertor = new NodePositionConvertToCursor({
            docsLeft: 0,
            docsTop: 0,
            documentTransform: new Transform(),
            pageLayoutType: PageLayoutType.VERTICAL,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        }, skeleton);

        const getSelectionBounds = (selectionStart: typeof start, selectionEnd: typeof start) => {
            const result = convertor.getRangePointData(selectionStart, selectionEnd);
            return getLineBounding(result.contentBoxPointGroup).map(({ left, top }) => ({ left, top }));
        };
        const expectedBounds = [
            { left: 0, top: 12 },
            { left: 0, top: 102 },
            { left: 30, top: 102 },
            { left: 60, top: 102 },
        ];

        expect(getSelectionBounds(start, end)).toEqual(expectedBounds);
        expect(getSelectionBounds(end, start)).toEqual(expectedBounds);
    });

    it.each([
        { name: 'normal font metrics', bBox: { ba: 10, bd: 3 }, ascent: 13, contentHeight: 16 },
        {
            name: 'fixed line metrics',
            bBox: { ba: 56, bd: 0, fontAscent: 10, fontDescent: 3 },
            ascent: 59,
            contentHeight: 62,
        },
    ])('excludes layout-only spacing from the caret with $name', ({ bBox, ascent, contentHeight }) => {
        const glyph = {
            bBox: { ...bBox },
            count: 1,
            glyphType: 'LETTER',
            left: 0,
            width: 20,
        };
        const line = {
            asc: ascent,
            contentHeight,
            divides: [{
                glyphGroup: [glyph],
                left: 0,
                paddingLeft: 0,
            }],
            lineHeight: contentHeight + 76,
            marginBottom: 34,
            marginTop: 0,
            paddingBottom: 4,
            paddingTop: 4,
            top: 0,
        };
        const page = {
            marginLeft: 0,
            marginTop: 0,
            pageHeight: 500,
            pageWidth: 500,
            sections: [{
                columns: [{
                    left: 0,
                    lines: [line],
                }],
                top: 0,
            }],
        };
        const skeleton = {
            getSkeletonData: () => ({
                pages: [page],
                skeFooters: new Map(),
                skeHeaders: new Map(),
            }),
        };
        const position = {
            column: 0,
            divide: 0,
            glyph: 0,
            isBack: false,
            line: 0,
            page: 0,
            pageType: DocumentSkeletonPageType.BODY,
            path: ['pages', 0],
            section: 0,
            segmentPage: -1,
        };
        const convertor = new NodePositionConvertToCursor({
            docsLeft: 0,
            docsTop: 0,
            pageLayoutType: 0,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        } as never, skeleton as never);

        const result = convertor.getRangePointData(position, position);

        expect(getLineBounding(result.borderBoxPointGroup)[0]).toEqual({
            bottom: contentHeight + 8,
            left: 0,
            right: 20,
            top: 0,
        });
        expect(getAnchorBounding(result.contentBoxPointGroup)).toEqual({
            left: 0,
            top: 4 + ascent - 10,
            width: 20,
            height: 13,
        });
        expect(line.asc).toBe(ascent);
        expect(glyph.bBox).toEqual(bBox);
    });

    it('uses normal caret height for non-inline embed custom blocks', () => {
        const { position, skeleton } = createEmbedCustomBlockCursorHarness();
        const convertor = new NodePositionConvertToCursor({
            docsLeft: 0,
            docsTop: 0,
            pageLayoutType: 0,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        } as never, skeleton as never);

        const result = convertor.getRangePointData(position, position);

        expect(getAnchorBounding(result.contentBoxPointGroup).height).toBeLessThan(30);
    });

    it('does not draw text selection rectangles for non-inline embed custom blocks', () => {
        const { position, skeleton } = createEmbedCustomBlockCursorHarness();
        const convertor = new NodePositionConvertToCursor({
            docsLeft: 0,
            docsTop: 0,
            pageLayoutType: 0,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        } as never, skeleton as never);

        const result = convertor.getRangePointData(
            { ...position, isBack: true },
            { ...position, isBack: false }
        );

        expect(result.borderBoxPointGroup).toHaveLength(0);
        expect(result.contentBoxPointGroup).toHaveLength(0);
    });

    it('does not draw text selection rectangles for floating drawings', () => {
        const { position, skeleton } = createEmbedCustomBlockCursorHarness({
            layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
        });
        const convertor = new NodePositionConvertToCursor({
            docsLeft: 0,
            docsTop: 0,
            pageLayoutType: 0,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        } as never, skeleton as never);

        const result = convertor.getRangePointData(
            { ...position, isBack: true },
            { ...position, isBack: false }
        );

        expect(result.borderBoxPointGroup).toHaveLength(0);
        expect(result.contentBoxPointGroup).toHaveLength(0);
    });

    it('keeps text selection rectangles for inline drawings', () => {
        const { position, skeleton } = createEmbedCustomBlockCursorHarness({
            layoutType: PositionedObjectLayoutType.INLINE,
        });
        const convertor = new NodePositionConvertToCursor({
            docsLeft: 0,
            docsTop: 0,
            pageLayoutType: 0,
            pageMarginLeft: 0,
            pageMarginTop: 0,
        } as never, skeleton as never);

        const result = convertor.getRangePointData(
            { ...position, isBack: true },
            { ...position, isBack: false }
        );

        expect(result.borderBoxPointGroup).toHaveLength(1);
        expect(result.contentBoxPointGroup).toHaveLength(1);
    });
});

function createEmbedCustomBlockCursorHarness(drawing?: Record<string, unknown>) {
    const drawingId = 'embed-block-1';
    const glyph = {
        bBox: { ba: 480, bd: 0 },
        count: 1,
        drawingId,
        fontStyle: { fontSize: 14 },
        glyphType: 'PLACEHOLDER',
        left: 0,
        streamType: DataStreamTreeTokenType.CUSTOM_BLOCK,
        width: 720,
    };
    const line = {
        asc: 13,
        contentHeight: 480,
        divides: [{
            glyphGroup: [glyph],
            left: 0,
            paddingLeft: 0,
            st: 0,
        }],
        lineHeight: 480,
        marginBottom: 0,
        marginTop: 0,
        paddingBottom: 0,
        paddingTop: 0,
        top: 0,
    };
    const page = {
        marginLeft: 0,
        marginTop: 0,
        pageHeight: 1000,
        pageWidth: 1000,
        sections: [{
            columns: [{
                left: 0,
                lines: [line],
            }],
            top: 0,
        }],
    };
    const skeleton = {
        getSkeletonData: () => ({
            pages: [page],
            skeFooters: new Map(),
            skeHeaders: new Map(),
        }),
        getViewModel: () => ({
            getDataModel: () => ({
                getSnapshot: () => ({
                    drawings: {
                        [drawingId]: {
                            ...(drawing ?? {
                                data: {
                                    version: 1,
                                    embedId: 'embed-1',
                                    hostAnchorId: drawingId,
                                    interactionMode: 'block',
                                },
                            }),
                        },
                    },
                }),
            }),
        }),
    };
    const position = {
        column: 0,
        divide: 0,
        glyph: 0,
        isBack: false,
        line: 0,
        page: 0,
        pageType: DocumentSkeletonPageType.BODY,
        path: ['pages', 0],
        section: 0,
        segmentPage: -1,
    };

    return { position, skeleton };
}

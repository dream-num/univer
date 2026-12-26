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
    BooleanNumber,
    ColumnSeparatorType,
    DataStreamTreeTokenType,
    DocumentBlockRangeType,
    DocumentFlavor,
    GridType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    SpacingRule,
    TableRowHeightRule,
    TableSizeType,
} from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { DocumentSkeletonPageType } from '../../../../../basics/i-document-skeleton-cached';
import { getDocumentCompatibilityPolicy } from '../../../document-compatibility';
import { createParagraphLayoutTestBed } from '../../block/paragraph/__tests__/create-paragraph-layout-test-bed';
import {
    createNullCellPage,
    createSkeletonCellPages,
    createSkeletonPage,
    expandCellPageHeightForFlowTables,
    expandCellPageHeightForInlineDrawings,
    getRowBorderInset,
} from '../page';

it.each(['borderTop', 'borderBottom'] as const)('uses the inherited outer %s only for a table fragment, not for internal row spacing', (edge) => {
    const outer = { color: { rgb: '#000000' }, width: { v: 0 } };
    const row = {
        tableCells: [{ [edge]: {
            color: { rgb: '#000000' },
            width: { v: 6 },
            [edge === 'borderTop' ? 'tableTopBorder' : 'tableBottomBorder']: outer,
        } }],
        trHeight: { hRule: 0, val: { v: 0 } },
    };
    expect(getRowBorderInset(row, edge)).toBe(3);
    expect(getRowBorderInset(row, edge, true)).toBe(0);
    outer.width.v = 4;
    expect(getRowBorderInset(row, edge, true)).toBe(2);
});

function createSkeletonResourceReference() {
    return {
        skeHeaders: new Map(),
        skeFooters: new Map(),
        skeListLevel: new Map(),
    } as any;
}

function createPageWithStories(marginTop: number, marginBottom: number) {
    const story = (id: string) => ({
        dataStream: `${id}\r\n`,
        paragraphs: [{
            startIndex: id.length,
            paragraphId: id,
            paragraphStyle: { lineSpacing: 20, spacingRule: SpacingRule.EXACT, snapToGrid: BooleanNumber.FALSE },
        }],
        sectionBreaks: [{ sectionId: id, startIndex: id.length + 1 }],
    });
    const variants = ['default', 'first', 'even'];
    return createParagraphLayoutTestBed('Body', {
        headers: Object.fromEntries(variants.map((variant) => {
            const headerId = `h-${variant}`;
            return [headerId, { headerId, body: story(headerId) }];
        })),
        footers: Object.fromEntries(variants.map((variant) => {
            const footerId = `f-${variant}`;
            return [footerId, { footerId, body: story(footerId) }];
        })),
        body: {
            sectionBreaks: [{ sectionId: 'section-page-model', startIndex: 5, useFirstPageHeaderFooter: BooleanNumber.TRUE }],
        },
        documentStyle: {
            documentFlavor: DocumentFlavor.UNSPECIFIED,
            pageSize: { width: 200, height: 300 },
            defaultHeaderId: 'h-default',
            firstPageHeaderId: 'h-first',
            evenPageHeaderId: 'h-even',
            defaultFooterId: 'f-default',
            firstPageFooterId: 'f-first',
            evenPageFooterId: 'f-even',
            evenAndOddHeaders: BooleanNumber.TRUE,
            marginTop,
            marginBottom,
            marginHeader: 6,
            marginFooter: 8,
        },
    });
}

function createCellTestBed(content: string, layoutType?: PositionedObjectLayoutType) {
    const T = DataStreamTreeTokenType;
    const row = `${T.TABLE_ROW_START}${T.TABLE_CELL_START}${content}\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
    const table = `${T.TABLE_START}${row}${T.TABLE_END}`;
    const drawingIndex = table.indexOf(T.CUSTOM_BLOCK);
    const blockStart = table.indexOf(T.BLOCK_START);
    const pageBreak = table.indexOf(T.PAGE_BREAK);
    const { ctx, viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(table, {
        documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        body: {
            paragraphs: [...table.matchAll(/\r/g)].map(({ index }) => ({
                startIndex: index,
                paragraphId: `p-${index}`,
                paragraphStyle: { lineSpacing: 20, spacingRule: SpacingRule.EXACT, snapToGrid: BooleanNumber.FALSE },
            })),
            sectionBreaks: [
                { sectionId: 'cell', startIndex: table.indexOf(T.SECTION_BREAK) },
                { sectionId: 'body', startIndex: table.length + 1 },
            ],
            tables: [{ tableId: 'table', startIndex: 0, endIndex: table.length }],
            customBlocks: drawingIndex < 0 ? [] : [{ startIndex: drawingIndex, blockId: 'picture' }],
            renderedPageBreaks: pageBreak < 0 ? [] : [pageBreak],
            blockRanges: blockStart < 0
                ? []
                : [{
                    blockId: 'callout',
                    blockType: DocumentBlockRangeType.CALLOUT,
                    startIndex: blockStart,
                    endIndex: table.indexOf(T.BLOCK_END),
                }],
        },
        drawings: layoutType == null
            ? {}
            : {
                picture: {
                    drawingId: 'picture',
                    layoutType,
                    behindDoc: BooleanNumber.FALSE,
                    distL: 0,
                    distR: 0,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        size: { width: 24, height: 16 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        tableSource: {
            table: {
                tableId: 'table',
                cellMargin: { start: { v: 2 }, end: { v: 3 }, top: { v: 4 }, bottom: { v: 5 } },
                tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 80 } } }],
                tableRows: [{ tableCells: [{}], trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO } }],
            },
        },
    });
    const [tableNode] = paragraphNode.children;
    const cell = tableNode.children[0].children[0];
    const { tableSource } = viewModel.getTableByStartIndex(0)!;
    const config = {
        ...sectionBreakConfig,
        documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
    };
    return { ctx, viewModel, cell, config, tableSource };
}

describe('page model', () => {
    it('creates page with header/footer ids and section info', () => {
        const { ctx, curPage: firstPage, sectionBreakConfig } = createPageWithStories(12, 14);
        const { skeletonResourceReference } = ctx;
        expect(firstPage.headerId).toBe('h-first');
        expect(firstPage.sectionId).toBe('section-page-model');
        expect(firstPage.footerId).toBe('f-first');
        expect(firstPage.pageWidth).toBe(200);
        expect(firstPage.pageHeight).toBe(300);
        expect(firstPage.marginTop).toBe(31);
        expect(firstPage.marginBottom).toBe(33);
        expect(firstPage.sections.length).toBeGreaterThan(0);
        expect(skeletonResourceReference.skeHeaders.get('h-first')?.has(200)).toBe(true);
        expect(skeletonResourceReference.skeFooters.get('f-first')?.has(200)).toBe(true);

        const evenPage = createSkeletonPage(ctx, sectionBreakConfig, skeletonResourceReference, 2);
        expect(evenPage.headerId).toBe('h-even');
        expect(evenPage.footerId).toBe('f-even');

        const portraitHeader = skeletonResourceReference.skeHeaders.get('h-even')!.get(200);
        const portraitFooter = skeletonResourceReference.skeFooters.get('f-even')!.get(200);
        createSkeletonPage(ctx, { ...sectionBreakConfig, pageSize: { width: 300, height: 200 } }, skeletonResourceReference, 4);
        expect(skeletonResourceReference.skeHeaders.get('h-even')!.get(200)).toBe(portraitHeader);
        expect(skeletonResourceReference.skeFooters.get('f-even')!.get(200)).toBe(portraitFooter);
        expect(skeletonResourceReference.skeHeaders.get('h-even')!.has(300)).toBe(true);
        expect(skeletonResourceReference.skeFooters.get('f-even')!.has(300)).toBe(true);
        createSkeletonPage(ctx, sectionBreakConfig, skeletonResourceReference, 6);
        expect(skeletonResourceReference.skeHeaders.get('h-even')!.has(300)).toBe(true);
        expect(skeletonResourceReference.skeFooters.get('f-even')!.has(300)).toBe(true);
    });

    it('keeps the configured margin when header and footer content fit inside it', () => {
        const { curPage: page } = createPageWithStories(40, 40);
        expect(page.marginTop).toBe(40);
        expect(page.marginBottom).toBe(40);
    });

    it('does not create negative-width columns for oversized single-column section properties', () => {
        const skeletonResourceReference = createSkeletonResourceReference();
        const ctx = {
            layoutStartPointer: {},
            skeletonResourceReference,
            isDirty: false,
        } as any;

        const page = createSkeletonPage(
            ctx,
            {
                pageNumberStart: 1,
                pageSize: { width: 816, height: 1056 },
                marginLeft: 120,
                marginRight: 120,
                marginTop: 96,
                marginBottom: 96,
                headerTreeMap: new Map(),
                footerTreeMap: new Map(),
                columnProperties: [{ width: 624, paddingEnd: 720 }],
                columnSeparatorType: ColumnSeparatorType.NONE,
            } as any,
            skeletonResourceReference,
            1
        );

        expect(page.sections[0].columns.map((column) => column.width)).toEqual([576]);
    });

    it('keeps every oversized DOCX multi-column section usable after fitting gaps', () => {
        const skeletonResourceReference = createSkeletonResourceReference();
        const ctx = {
            layoutStartPointer: {},
            skeletonResourceReference,
            isDirty: false,
        } as any;

        const page = createSkeletonPage(
            ctx,
            {
                pageNumberStart: 1,
                pageSize: { width: 793.7333333333332, height: 1122.5333333333333 },
                marginLeft: 48,
                marginRight: 48,
                marginTop: 48,
                marginBottom: 48,
                headerTreeMap: new Map(),
                footerTreeMap: new Map(),
                columnProperties: [
                    { width: 201.06666666666663, paddingEnd: 709 },
                    { width: 201.06666666666663, paddingEnd: 709 },
                    { width: 201.06666666666663, paddingEnd: 0 },
                ],
                columnSeparatorType: ColumnSeparatorType.NONE,
            } as any,
            skeletonResourceReference,
            1
        );

        const columns = page.sections[0].columns;
        expect(columns).toHaveLength(3);
        expect(columns.every((column) => column.width > 0)).toBe(true);
        expect(columns.at(-1)!.left + columns.at(-1)!.width).toBeLessThanOrEqual(697.7333333333332);
    });

    it('indexes cell text and positions an inline picture after the preceding line and text', () => {
        const secondLine = `AB${DataStreamTreeTokenType.CUSTOM_BLOCK}\r`;
        const { ctx, viewModel, cell, config, tableSource } = createCellTestBed(
            `Title\r${secondLine}`,
            PositionedObjectLayoutType.INLINE
        );
        const { page } = createNullCellPage(ctx, config, tableSource, 0, 0, 120, 300);
        expect(page).toMatchObject({ type: DocumentSkeletonPageType.CELL, segmentId: 'table', pageWidth: 80 });

        const pages = createSkeletonCellPages(ctx, viewModel, cell, config, tableSource, 0, 0, 100, 300);
        expect(pages).toHaveLength(1);
        expect(pages[0]).toMatchObject({
            type: DocumentSkeletonPageType.CELL,
            segmentId: 'table',
            st: cell.startIndex + 1,
            ed: cell.endIndex - 1,
        });
        const lines = pages[0].sections[0].columns[0].lines;
        const { dataStream } = viewModel.getBody()!;
        expect(lines.map(({ st, ed }) => dataStream.slice(st, ed + 1))).toEqual(['Title\r', `${secondLine}\n`]);
        const picture = pages[0].skeDrawings.get('picture')!;
        const [a, b] = lines[1].divides[0].glyphGroup;
        expect(picture.aLeft).toBeCloseTo(a.width + b.width);
        expect(picture.aTop).toBeGreaterThanOrEqual(lines[1].top);
        expect(picture.aTop + picture.height).toBeLessThanOrEqual(lines[1].top + lines[1].lineHeight);
    });

    it('preserves document text-layout settings in a table cell section', () => {
        const ctx = {
            layoutStartPointer: {},
            skeletonResourceReference: createSkeletonResourceReference(),
            isDirty: false,
        } as any;
        const compatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL);
        const sectionBreakConfig = {
            sectionId: 'traditional-section',
            lists: [],
            localeService: {} as any,
            drawings: {},
            pageSize: { width: 300, height: 200 },
            headerTreeMap: new Map(),
            footerTreeMap: new Map(),
            documentCompatibilityPolicy: compatibilityPolicy,
            documentTextStyle: { ff: '宋体', fs: 12 },
            paragraphLineGapDefault: 2,
            defaultTabStop: 28,
            adjustLineHeightInTable: BooleanNumber.TRUE,
            characterSpacingControl: 2,
            useFELayout: BooleanNumber.TRUE,
            balanceSingleByteDoubleByteWidth: BooleanNumber.TRUE,
            spaceWidthEastAsian: BooleanNumber.TRUE,
            autoHyphenation: BooleanNumber.TRUE,
            consecutiveHyphenLimit: 3,
            doNotHyphenateCaps: BooleanNumber.TRUE,
            hyphenationZone: 12,
            charSpace: 1,
            linePitch: 20.8,
            gridType: GridType.LINES,
            renderConfig: { horizontalAlign: 1 },
        } as any;
        const tableConfig = {
            tableId: 'traditional-table',
            tableRows: [{ tableCells: [{}] }],
            tableColumns: [{ size: { width: { v: 120 } } }],
        } as any;

        const { sectionBreakConfig: cellConfig } = createNullCellPage(
            ctx,
            sectionBreakConfig,
            tableConfig,
            0,
            0
        );

        expect({
            documentTextStyle: cellConfig.documentTextStyle,
            paragraphLineGapDefault: cellConfig.paragraphLineGapDefault,
            defaultTabStop: cellConfig.defaultTabStop,
            adjustLineHeightInTable: cellConfig.adjustLineHeightInTable,
            characterSpacingControl: cellConfig.characterSpacingControl,
            useFELayout: cellConfig.useFELayout,
            balanceSingleByteDoubleByteWidth: cellConfig.balanceSingleByteDoubleByteWidth,
            spaceWidthEastAsian: cellConfig.spaceWidthEastAsian,
            autoHyphenation: cellConfig.autoHyphenation,
            consecutiveHyphenLimit: cellConfig.consecutiveHyphenLimit,
            doNotHyphenateCaps: cellConfig.doNotHyphenateCaps,
            hyphenationZone: cellConfig.hyphenationZone,
            charSpace: cellConfig.charSpace,
            linePitch: cellConfig.linePitch,
            gridType: cellConfig.gridType,
            renderConfig: cellConfig.renderConfig,
        }).toEqual({
            documentTextStyle: { ff: '宋体', fs: 12 },
            paragraphLineGapDefault: 2,
            defaultTabStop: 28,
            adjustLineHeightInTable: BooleanNumber.TRUE,
            characterSpacingControl: 2,
            useFELayout: BooleanNumber.TRUE,
            balanceSingleByteDoubleByteWidth: BooleanNumber.TRUE,
            spaceWidthEastAsian: BooleanNumber.TRUE,
            autoHyphenation: BooleanNumber.TRUE,
            consecutiveHyphenLimit: 3,
            doNotHyphenateCaps: BooleanNumber.TRUE,
            hyphenationZone: 12,
            charSpace: 1,
            linePitch: 20.8,
            gridType: GridType.LINES,
            renderConfig: { horizontalAlign: 1 },
        });
        expect(cellConfig.documentCompatibilityPolicy).toBe(compatibilityPolicy);

        const { sectionBreakConfig: compactCellConfig } = createNullCellPage(
            ctx,
            sectionBreakConfig,
            tableConfig,
            0,
            0,
            Number.POSITIVE_INFINITY,
            Number.POSITIVE_INFINITY,
            false
        );

        expect({
            documentTextStyle: compactCellConfig.documentTextStyle,
            documentCompatibilityPolicy: compactCellConfig.documentCompatibilityPolicy,
            adjustLineHeightInTable: compactCellConfig.adjustLineHeightInTable,
            linePitch: compactCellConfig.linePitch,
        }).toEqual({
            documentTextStyle: sectionBreakConfig.documentTextStyle,
            documentCompatibilityPolicy: compatibilityPolicy,
            adjustLineHeightInTable: BooleanNumber.TRUE,
            linePitch: undefined,
        });
    });

    it('keeps the first cell page intact when a floating picture forces a retry on the second', () => {
        const { ctx, viewModel, cell, config, tableSource } = createCellTestBed(
            `One\rTwo\rThree${DataStreamTreeTokenType.CUSTOM_BLOCK}\rFour\r`,
            PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM
        );
        const pages = createSkeletonCellPages(ctx, viewModel, cell, config, tableSource, 0, 0, 50, 100);
        expect(pages.map((page) => page.pageNumber)).toEqual([1, 2]);
        expect(pages[1].st).toBe(pages[0].ed + 1);
        const texts = pages.map((page) => page.sections[0].columns[0].lines
            .flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)))
            .join(''));
        expect(texts).toEqual(['One\rTwo\r', 'Three\rFour\r']);
        expect(pages[0].skeDrawings.size).toBe(0);
        const picture = pages[1].skeDrawings.get('picture')!;
        expect(pages[1].sections[0].columns[0].lines[0].top).toBeGreaterThanOrEqual(picture.aTop + picture.height);
        expect(ctx.isDirty).toBe(false);
        expect(ctx.layoutStartPointer[tableSource.tableId]).toBeUndefined();
    });

    it('shrinks default cell margins for extremely narrow table columns', () => {
        const ctx = {
            layoutStartPointer: {},
            skeletonResourceReference: createSkeletonResourceReference(),
            isDirty: false,
        } as any;
        const sectionBreakConfig = {
            lists: [],
            localeService: {} as any,
            drawings: {},
            pageSize: { width: 300, height: 200 },
            headerTreeMap: new Map(),
            footerTreeMap: new Map(),
        } as any;
        const tableConfig = {
            tableId: 'narrow-table',
            tableRows: [{ tableCells: [{}] }],
            tableColumns: [{ size: { width: { v: 0.8 } } }],
        } as any;

        const { page, sectionBreakConfig: cellSectionBreakConfig } = createNullCellPage(
            ctx,
            sectionBreakConfig,
            tableConfig,
            0,
            0
        );

        expect(page.pageWidth).toBe(0.8);
        expect(cellSectionBreakConfig.marginLeft! + cellSectionBreakConfig.marginRight!).toBeLessThan(page.pageWidth);
        expect(page.sections[0].columns[0].width).toBeGreaterThan(0);
    });

    it('keeps the outer table height constraint when a cell contains a rendered page break', () => {
        const { ctx, viewModel, cell, config, tableSource } = createCellTestBed('A\fB\r');
        const pages = createSkeletonCellPages(ctx, viewModel, cell, config, tableSource, 0, 0, 80, 120);
        expect(pages).toHaveLength(1);
        expect(pages[0]).toMatchObject({ pageHeight: 80, st: cell.startIndex + 1, ed: cell.endIndex - 1 });
    });

    it('uses grid columns after preceding compact column spans', () => {
        const ctx = {
            layoutStartPointer: {},
            skeletonResourceReference: createSkeletonResourceReference(),
            isDirty: false,
        } as any;
        const sectionBreakConfig = {
            lists: [],
            localeService: {} as any,
            drawings: {},
            pageSize: { width: 300, height: 200 },
            headerTreeMap: new Map(),
            footerTreeMap: new Map(),
        } as any;
        const tableConfig = {
            tableId: 'compact-spans',
            tableRows: [{ tableCells: [{ columnSpan: 2 }, { columnSpan: 2 }] }],
            tableColumns: [20, 30, 40, 50].map((width) => ({ size: { width: { v: width } } })),
        } as any;

        const first = createNullCellPage(ctx, sectionBreakConfig, tableConfig, 0, 0);
        const second = createNullCellPage(ctx, sectionBreakConfig, tableConfig, 0, 1);

        expect(first.page.pageWidth).toBe(50);
        expect(second.page.pageWidth).toBe(90);
    });

    it('keeps vertically covered grid columns when sizing following cells', () => {
        const ctx = {
            layoutStartPointer: {},
            skeletonResourceReference: createSkeletonResourceReference(),
            isDirty: false,
        } as any;
        const sectionBreakConfig = {
            lists: [],
            localeService: {} as any,
            drawings: {},
            pageSize: { width: 300, height: 200 },
            headerTreeMap: new Map(),
            footerTreeMap: new Map(),
        } as any;
        const tableConfig = {
            tableId: 'vertical-merge',
            tableRows: [
                { tableCells: [{ rowSpan: 2 }, {}, {}] },
                { tableCells: [{ rowSpan: 0, columnSpan: 0 }, {}, {}] },
            ],
            tableColumns: [20, 80, 40].map((width) => ({ size: { width: { v: width } } })),
        } as any;

        const secondColumn = createNullCellPage(ctx, sectionBreakConfig, tableConfig, 1, 1);

        expect(secondColumn.page.pageWidth).toBe(80);
    });

    it('sizes cells from their logical grid column after gridBefore', () => {
        const ctx = {
            layoutStartPointer: {},
            skeletonResourceReference: createSkeletonResourceReference(),
            isDirty: false,
        } as any;
        const sectionBreakConfig = {
            lists: [],
            localeService: {} as any,
            drawings: {},
            pageSize: { width: 300, height: 200 },
            headerTreeMap: new Map(),
            footerTreeMap: new Map(),
        } as any;
        const tableConfig = {
            tableId: 'grid-before',
            tableRows: [{ gridBefore: 1, tableCells: [{}] }],
            tableColumns: [20, 80, 40].map((width) => ({ size: { width: { v: width } } })),
        } as any;

        const middleColumn = createNullCellPage(ctx, sectionBreakConfig, tableConfig, 0, 0);

        expect(middleColumn.page.pageWidth).toBe(80);
    });

    it.each([true, false])('reserves callout spacing only when the block ends the cell (terminal: %s)', (terminal) => {
        const { BLOCK_START, BLOCK_END } = DataStreamTreeTokenType;
        const { ctx, viewModel, cell, config, tableSource } = createCellTestBed(
            `${BLOCK_START}Note\r${BLOCK_END}${terminal ? '' : 'After\r'}`
        );
        const pages = createSkeletonCellPages(ctx, viewModel, cell, config, tableSource, 0, 0, 100, 100);
        expect(pages).toHaveLength(terminal ? 1 : 2);
        const [callout] = pages[0].sections[0].columns[0].lines;
        expect(callout.spaceBelowApply).toBeGreaterThan(0);
        const reserved = pages[0].height - (callout.top + callout.lineHeight);
        expect(reserved).toBeCloseTo(terminal ? callout.spaceBelowApply : 0);
    });

    it.each([0, 9])('expands a cell for inline drawing geometry and effect bounds (%s)', (bottom) => {
        const page = {
            height: 20,
            skeDrawings: new Map([
                ['shape-1', {
                    aTop: 6,
                    height: 48,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.INLINE,
                        effectExtent: { bottom },
                    },
                }],
                ['float-1', {
                    aTop: 10,
                    height: 100,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    },
                }],
            ]),
        };

        expandCellPageHeightForInlineDrawings([page as never]);

        expect(page.height).toBe(54 + bottom);
    });

    it('keeps trailing paragraph spacing below a final inline drawing in a table cell', () => {
        const line = {
            spaceBelowApply: 10.4,
            divides: [{ glyphGroup: [{ drawingId: 'logo' }] }],
        };
        const page = {
            height: 20,
            sections: [{ columns: [{ lines: [line] }] }],
            skeDrawings: new Map([['logo', {
                drawingId: 'logo',
                aTop: 0,
                height: 54,
                drawingOrigin: { layoutType: PositionedObjectLayoutType.INLINE },
            }]]),
        };

        expandCellPageHeightForInlineDrawings([page as never]);

        expect(page.height).toBe(64.4);
    });

    it('expands table cell height to include nested flow tables', () => {
        const page = {
            height: 20,
            skeTables: new Map([
                ['flow-table', {
                    top: 12,
                    height: 80,
                    tableSource: {},
                }],
                ['floating-table', {
                    top: 10,
                    height: 100,
                    tableSource: { textWrap: 1 },
                }],
            ]),
        };

        expandCellPageHeightForFlowTables([page as never]);

        expect(page.height).toBe(92);
    });

    it('DOCX golden e2e locks public layout projections from the sample failure clusters', () => {
        const resource = createSkeletonResourceReference();
        const ctx = {
            layoutStartPointer: {},
            skeletonResourceReference: resource,
            isDirty: false,
        } as any;
        const section = {
            pageNumberStart: 1,
            pageSize: { width: 816, height: 1056 },
            marginLeft: 96,
            marginRight: 96,
            marginTop: 96,
            marginBottom: 96,
            headerTreeMap: new Map(),
            footerTreeMap: new Map(),
            columnProperties: [
                { width: 180, paddingEnd: 24 },
                { width: 210, paddingEnd: 36 },
                { width: 174, paddingEnd: 0 },
            ],
            columnSeparatorType: ColumnSeparatorType.BETWEEN_EACH_COLUMN,
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
            documentTextStyle: { ff: 'SimSun', fs: 12 },
            adjustLineHeightInTable: BooleanNumber.TRUE,
            linePitch: 20.8,
            gridType: GridType.LINES,
        } as any;
        const page = createSkeletonPage(ctx, section, resource, 1);
        const table = {
            tableId: 'golden-table',
            tableRows: [{ gridBefore: 1, tableCells: [{ columnSpan: 2 }, {}] }],
            tableColumns: [20, 80, 40, 50].map((width) => ({ size: { width: { v: width } } })),
        } as any;
        const firstCell = createNullCellPage(ctx, section, table, 0, 0);
        const secondCell = createNullCellPage(ctx, section, table, 0, 1);
        const inlinePage = {
            height: 20,
            skeDrawings: new Map([
                ['inline-image', {
                    aTop: 6,
                    height: 48,
                    drawingOrigin: { layoutType: PositionedObjectLayoutType.INLINE },
                }],
            ]),
        };
        const nestedTablePage = {
            height: 20,
            skeTables: new Map([
                ['nested-table', { top: 12, height: 80, tableSource: {} }],
            ]),
        };

        expandCellPageHeightForInlineDrawings([inlinePage as never]);
        expandCellPageHeightForFlowTables([nestedTablePage as never]);

        expect({
            '0004-table-image-mix': {
                inlineCellHeight: inlinePage.height,
                nestedTableCellHeight: nestedTablePage.height,
            },
            '0006-long-table-grid': {
                cellWidths: [firstCell.page.pageWidth, secondCell.page.pageWidth],
            },
            '0009-document-grid': {
                adjustLineHeightInTable: firstCell.sectionBreakConfig.adjustLineHeightInTable,
                fontFamily: firstCell.sectionBreakConfig.documentTextStyle?.ff,
                gridType: firstCell.sectionBreakConfig.gridType,
                linePitch: firstCell.sectionBreakConfig.linePitch,
            },
            '0026-multi-section-columns': {
                columns: page.sections[0].columns.map((column) => ({ left: column.left, width: column.width })),
                pageSize: [page.pageWidth, page.pageHeight],
            },
        }).toMatchInlineSnapshot(`
          {
            "0004-table-image-mix": {
              "inlineCellHeight": 54,
              "nestedTableCellHeight": 92,
            },
            "0006-long-table-grid": {
              "cellWidths": [
                120,
                50,
              ],
            },
            "0009-document-grid": {
              "adjustLineHeightInTable": 1,
              "fontFamily": "SimSun",
              "gridType": 1,
              "linePitch": 20.8,
            },
            "0026-multi-section-columns": {
              "columns": [
                {
                  "left": 0,
                  "width": 180,
                },
                {
                  "left": 204,
                  "width": 210,
                },
                {
                  "left": 450,
                  "width": 174,
                },
              ],
              "pageSize": [
                816,
                1056,
              ],
            },
          }
        `);
    });
});

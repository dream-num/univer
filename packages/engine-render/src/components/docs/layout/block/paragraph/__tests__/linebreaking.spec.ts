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

import type { IDocumentData, IParagraphStyle } from '@univerjs/core';
import {
    AlignTypeH,
    AlignTypeV,
    BooleanNumber,
    BulletAlignment,
    CustomRangeType,
    DashStyleType,
    DataStreamTreeTokenType,
    DocStyleType,
    DocumentBlockRangeType,
    DocumentDataModel,
    DocumentFlavor,
    GridType,
    HorizontalAlign,
    ListGlyphType,
    LocaleService,
    LocaleType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    SectionType,
    SpacingRule,
    TableAlignmentType,
    TableRowHeightRule,
    TableSizeType,
    TableTextWrapType,
    TabStopAlignment,
    Univer,
    VerticalAlignmentType,
    WrapTextType,
} from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IDocumentSkeletonPage, IParagraphList } from '../../../../../../basics/i-document-skeleton-cached';
import wordHangingBorders from '../../../../__tests__/fixtures/word-hanging-paragraph-borders.json';
import { GlyphType } from '../../../../../../basics/i-document-skeleton-cached';
import { setDocsCustomBlockRenderViewportProvider } from '../../../../custom-block-render-viewport';
import { Documents } from '../../../../document';
import { getDocumentCompatibilityPolicy } from '../../../../document-compatibility';
import { DocumentViewModel } from '../../../../view-model/document-view-model';
import { DocumentSkeleton } from '../../../doc-skeleton';
import { FontCache } from '../../../shaping-engine/font-cache';
import { updateInlineDrawingCoordsAndBorder } from '../../../tools';
import {
    getListLevelsBefore,
    lineBreaking,
    mergeListLevelsTail,
    resolveDocumentParagraphNumbering,
} from '../linebreaking';
import { shaping } from '../shaping';
import { createParagraphLayoutTestBed, createSectionLayoutTestBed } from './create-paragraph-layout-test-bed';
import wordParagraphSeparators from './fixtures/word-paragraph-separator-spacing.json';

function createContext() {
    return {
        paragraphConfigCache: new Map(),
        skeletonResourceReference: {
            skeHeaders: new Map(),
            skeFooters: new Map(),
            skeListLevel: new Map(),
            drawingAnchor: new Map(),
        },
    } as any;
}

function paragraphLines(page: IDocumentSkeletonPage, paragraphIndex: number) {
    return page.sections.flatMap((section) =>
        section.columns.flatMap((column) =>
            column.lines.filter((line) => line.paragraphIndex === paragraphIndex)
        )
    );
}

interface IReferenceSpacingScenario {
    documentFlavor: DocumentFlavor;
    automaticBefore: boolean;
    beforePoints?: number;
    afterPoints?: number;
    automaticAfter?: boolean;
    fixedSpacing?: boolean;
    firstOnly?: boolean;
    contextual?: boolean;
    stylePoints?: number;
    runPoints?: number;
}

function referenceSpacingBaseline(scenario: IReferenceSpacingScenario): number {
    const first = scenario.firstOnly ? '' : 'Anchor line\r';
    const target = 'Reference heading \x1F1\x1E\r';
    const stream = `${first}${target}\n`;
    const univer = new Univer();
    const locale = univer.__getInjector().get(LocaleService);
    locale.load({ [LocaleType.EN_US]: {} });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    const fieldStart = first.length + target.indexOf('\x1F');
    const model = univer.__getInjector().createInstance(DocumentDataModel, {
        id: 'reference-auto-spacing',
        body: {
            dataStream: stream,
            textRuns: [
                { st: 0, ed: first.length, ts: { ff: 'Times New Roman', fs: 12 } },
                { st: first.length, ed: stream.length, ts: { ff: 'Times New Roman', fs: scenario.runPoints ?? 12 } },
            ],
            paragraphs: [
                ...(first
                    ? [{
                        startIndex: first.length - 1,
                        paragraphId: 'anchor',
                        styleId: scenario.contextual ? 'ReferenceControl' : 'Normal',
                        paragraphStyle: {
                            lineSpacing: 1,
                            beforeAutoSpacing: BooleanNumber.FALSE,
                            spaceAbove: { v: 0 },
                            afterAutoSpacing: scenario.automaticAfter ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                            spaceBelow: { v: (scenario.afterPoints ?? 0) * 96 / 72 },
                        },
                    }]
                    : []),
                {
                    startIndex: stream.length - 2,
                    paragraphId: 'reference',
                    styleId: 'ReferenceControl',
                    paragraphStyle: {
                        lineSpacing: 1,
                        ...(scenario.automaticBefore ? {} : { beforeAutoSpacing: BooleanNumber.FALSE }),
                        spaceAbove: { v: (scenario.beforePoints ?? 5) * 96 / 72 },
                        afterAutoSpacing: BooleanNumber.FALSE,
                        spaceBelow: { v: 0 },
                        paragraphMarkTextStyle: { ff: 'Times New Roman', fs: 12 },
                    },
                },
            ],
            sectionBreaks: [{ startIndex: stream.length - 1, sectionId: 'section' }],
            customRanges: [{
                startIndex: fieldStart,
                endIndex: fieldStart + 2,
                rangeId: 'reference-field',
                rangeType: CustomRangeType.FIELD,
                properties: { fieldType: 'SEQ', instruction: 'SEQ RefSpacingControl', cachedResult: '1', sourceKind: 'complex' },
            }],
        },
        styles: {
            Normal: { name: 'Normal', type: DocStyleType.paragraph, textStyle: { ff: 'Times New Roman', fs: 12 } },
            ReferenceParent: {
                name: 'Reference parent',
                type: DocStyleType.paragraph,
                basedOn: 'Normal',
                textStyle: { fs: scenario.stylePoints ?? 14 },
                paragraphStyle: {
                    beforeAutoSpacing: BooleanNumber.TRUE,
                    ...(scenario.contextual ? { contextualSpacing: BooleanNumber.TRUE } : {}),
                },
            },
            ReferenceControl: { name: 'Reference control', type: DocStyleType.paragraph, basedOn: 'ReferenceParent' },
        },
        documentStyle: {
            documentFlavor: scenario.documentFlavor,
            defaultParagraphStyleId: 'Normal',
            autoHyphenation: BooleanNumber.FALSE,
            compatibilityFlags: { doNotUseHTMLParagraphAutoSpacing: scenario.fixedSpacing ? BooleanNumber.TRUE : BooleanNumber.FALSE },
            pageSize: { width: 816, height: 1056 },
            marginTop: 96,
            marginBottom: 96,
            marginLeft: 96,
            marginRight: 96,
        },
    });
    const before = JSON.stringify(model.getSnapshot());
    const viewModel = univer.__getInjector().createInstance(DocumentViewModel, model);
    const skeleton = DocumentSkeleton.create(viewModel, locale);
    try {
        skeleton.calculate();
        const lines = skeleton.getSkeletonData()!.pages.flatMap((page) =>
            page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines))
        );
        const line = lines.find((line) => line.paragraphIndex === stream.length - 2)!;
        expect(line).toBeDefined();
        expect(JSON.stringify(model.getSnapshot())).toBe(before);
        return line.top + line.marginTop + line.paddingTop + line.asc;
    } finally {
        skeleton.dispose();
        viewModel.dispose();
        model.dispose();
        univer.dispose();
    }
}

function paginationSignature(pages: IDocumentSkeletonPage[]) {
    return pages.map((page) => ({
        pageNumber: page.pageNumber,
        breakType: page.breakType,
        sections: page.sections.map((section) => ({
            columns: section.columns.map((column) => ({
                lines: column.lines.map((line) => ({
                    paragraphIndex: line.paragraphIndex,
                    lineIndex: line.lineIndex,
                    top: line.top,
                    divideCount: line.divides.length,
                })),
            })),
        })),
    }));
}

function pageText(page: IDocumentSkeletonPage) {
    return page.sections
        .flatMap((section) => section.columns)
        .flatMap((column) => column.lines)
        .flatMap((line) => line.divides)
        .flatMap((divide) => divide.glyphGroup)
        .map((glyph) => glyph.content)
        .join('');
}

describe('linebreaking', () => {
    beforeEach(() => {
        vi.stubGlobal('document', {
            createElement: () => ({
                getContext: () => ({
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText: (value: string) => ({
                        width: value.length * 8,
                        fontBoundingBoxAscent: 10,
                        fontBoundingBoxDescent: 4,
                        actualBoundingBoxAscent: 10,
                        actualBoundingBoxDescent: 4,
                    }),
                }),
            }),
        });
    });
    afterEach(() => {
        vi.restoreAllMocks();
        setDocsCustomBlockRenderViewportProvider(null);
    });

    describe('Word automatic spacing around reference paragraphs', () => {
        it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
            [10, 14, 20].flatMap((stylePoints) => [8, 12, 18].map((runPoints) => ({ documentFlavor, stylePoints, runPoints })))
        ))('uses HTML automatic before spacing independent of reference fonts ($documentFlavor, $stylePoints, $runPoints)', (scenario) => {
            const explicit = referenceSpacingBaseline({ ...scenario, automaticBefore: false });
            const automatic = referenceSpacingBaseline({ ...scenario, automaticBefore: true });
            expect(automatic - explicit).toBeCloseTo(12, 6);
        });

        it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('uses HTML automatic after spacing before a reference (%s)', (documentFlavor) => {
            const scenario = { documentFlavor, automaticBefore: false, beforePoints: 0, afterPoints: 5 };
            expect(referenceSpacingBaseline({ ...scenario, automaticAfter: true }) - referenceSpacingBaseline(scenario)).toBeCloseTo(12, 6);
        });

        it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('suppresses HTML automatic before spacing at the first reference (%s)', (documentFlavor) => {
            const scenario = { documentFlavor, firstOnly: true };
            expect(referenceSpacingBaseline({ ...scenario, automaticBefore: true })).toBeCloseTo(
                referenceSpacingBaseline({ ...scenario, automaticBefore: false, beforePoints: 0 }),
                6
            );
        });

        it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('collapses adjacent HTML automatic spacing around a reference (%s)', (documentFlavor) => {
            const scenario = { documentFlavor, automaticBefore: true, afterPoints: 5 };
            expect(referenceSpacingBaseline({ ...scenario, automaticAfter: true })).toBeCloseTo(referenceSpacingBaseline(scenario), 6);
        });

        it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
            [0, 5, 50].map((beforePoints) => ({ documentFlavor, beforePoints }))
        ))('retains explicit fixed spacing around a reference ($documentFlavor, $beforePoints)', (scenario) => {
            expect(referenceSpacingBaseline({ ...scenario, automaticBefore: true, fixedSpacing: true })).toBeCloseTo(
                referenceSpacingBaseline({ ...scenario, automaticBefore: false, fixedSpacing: true }),
                6
            );
        });

        it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('applies contextual suppression after automatic reference spacing (%s)', (documentFlavor) => {
            const scenario = { documentFlavor, contextual: true };
            expect(referenceSpacingBaseline({ ...scenario, automaticBefore: true })).toBeCloseTo(
                referenceSpacingBaseline({ ...scenario, automaticBefore: false, beforePoints: 0 }),
                6
            );
        });
    });

    it('lays out short text on a single page', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('Hi');
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result.length).toBe(1);
        expect(result[0].sections.length).toBeGreaterThan(0);
    });

    it.each([
        { content: 'A M', leading: 20 },
        { content: 'M A', leading: 20 },
        { content: 'A M', leading: 14.8 },
    ])('includes $leading px auto-leading regardless of run position: $content', ({ content, leading }) => {
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed(['A', content], {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, gridType: GridType.DEFAULT },
            body: {
                paragraphs: [{
                    startIndex: 1,
                    paragraphId: 'preceding-paragraph',
                    paragraphStyle: { lineSpacing: 1, spacingRule: SpacingRule.AUTO, spaceBelow: { v: 10 } },
                }, {
                    startIndex: content.length + 2,
                    paragraphId: 'mixed-leading',
                    paragraphStyle: { lineSpacing: 1, spacingRule: SpacingRule.AUTO, snapToGrid: BooleanNumber.FALSE },
                }],
            },
        });
        let result = [curPage];
        for (const paragraphNode of sectionNode.children) {
            const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            for (const run of shapedTextList) {
                for (const glyph of run.glyphs) {
                    glyph.bBox = { ...glyph.bBox, ba: 10, bd: 4, normalLineHeight: glyph.content === 'M' ? leading : 14 };
                }
            }
            result = lineBreaking(ctx, viewModel, shapedTextList, result[result.length - 1], paragraphNode, sectionBreakConfig, null);
        }
        expect(paragraphLines(result[0], sectionNode.children[0].endIndex)[0].lineHeight).toBeCloseTo(24);
        const lines = paragraphLines(result[0], sectionNode.children[1].endIndex);
        expect(lines).toHaveLength(1);
        expect(lines[0].top).toBeCloseTo(24);
        expect(lines[0].lineHeight).toBeCloseTo(leading);
        expect(lines[0].contentHeight).toBe(14);
        expect(lines[0].paddingTop).toBeCloseTo((leading - 14) / 2);
        expect(lines[0].paddingBottom).toBeCloseTo((leading - 14) / 2);
    });

    it.each([
        { name: 'explicitly disabled', snapToGrid: BooleanNumber.FALSE, expectedLineHeight: 21 },
        { name: 'enabled by default', snapToGrid: undefined, expectedLineHeight: 41.6 },
    ])('keeps document-grid multiline spacing $name outside a table', ({ snapToGrid, expectedLineHeight }) => {
        const content = '一'.repeat(30);
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                gridType: GridType.LINES,
                linePitch: 20.8,
                pageSize: { width: 160, height: 600 },
                marginLeft: 20,
                marginRight: 20,
            },
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'grid-paragraph',
                    paragraphStyle: {
                        lineSpacing: 1.5,
                        spacingRule: SpacingRule.AUTO,
                        ...(snapToGrid == null ? {} : { snapToGrid }),
                        spaceBelow: { v: 10.4 },
                    },
                }],
                sectionBreaks: [{
                    sectionId: 'grid-section',
                    startIndex: content.length + 1,
                    linePitch: 20.8,
                    gridType: GridType.LINES,
                }],
            },
        });

        const result = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig),
            curPage,
            paragraphNode,
            sectionBreakConfig,
            null
        );
        const lines = paragraphLines(result[0], paragraphNode.endIndex);

        expect(lines.length).toBeGreaterThan(1);
        for (const line of lines) {
            expect(line.lineHeight).toBeCloseTo(expectedLineHeight, 6);
        }
    });

    it.each([1, 2])('preserves initial paragraph spacing but suppresses it on following traditional pages (%s)', (pageNumber) => {
        const content = 'Heading';
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                textRuns: [{ st: 0, ed: content.length, ts: { ff: 'Arial', fs: 14 } }],
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'page-heading',
                    paragraphStyle: { spaceAbove: { v: 22 }, textStyle: { ff: 'Arial', fs: 14 } },
                }],
            },
        });

        curPage.pageNumber = pageNumber;
        const result = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig),
            curPage,
            paragraphNode,
            sectionBreakConfig,
            null
        );
        const firstLine = result[0].sections[0].columns[0].lines[0];

        expect(firstLine.marginTop).toBe(pageNumber === 1 ? 22 : 0);
        expect(firstLine.top).toBe(0);
    });

    it.each([1, 2].flatMap((pageNumber) => [false, true].map((structural) => ({ pageNumber, structural }))))('handles page-top spacing after an empty anchor ($pageNumber, structural: $structural)', ({ pageNumber, structural }) => {
        const bed = createSectionLayoutTestBed(['', 'Heading'], {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                paragraphs: [
                    { startIndex: 0, paragraphStyle: structural ? { paragraphFrame: BooleanNumber.TRUE } : {} },
                    { startIndex: 8, paragraphStyle: { spaceAbove: { v: 22 } } },
                ],
            },
        });
        bed.curPage.pageNumber = pageNumber;
        let page = bed.curPage;
        for (const node of bed.sectionNode.children) {
            const pages = lineBreaking(
                bed.ctx,
                bed.viewModel,
                shaping(bed.ctx, node.content!, bed.viewModel, node, bed.sectionBreakConfig),
                page,
                node,
                bed.sectionBreakConfig,
                null
            );
            expect(pages).toHaveLength(1);
            page = pages[0];
        }
        const lines = page.sections[0].columns[0].lines;
        expect(lines).toHaveLength(2);
        expect(lines[0].lineHeight === 0).toBe(structural);
        expect(lines[1].marginTop).toBe(pageNumber > 1 && structural ? 0 : 22);
        bed.viewModel.dispose();
        bed.dataModel.dispose();
    });

    it('starts pageBreakBefore paragraphs on the next physical page without doubling a blank page', () => {
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed(['First', 'Second'], {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                paragraphs: [
                    { startIndex: 5, paragraphId: 'first' },
                    {
                        startIndex: 12,
                        paragraphId: 'second',
                        paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE },
                    },
                ],
            },
        });
        const [firstParagraph, secondParagraph] = sectionNode.children;
        const firstPages = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, firstParagraph.content!, viewModel, firstParagraph, sectionBreakConfig),
            curPage,
            firstParagraph,
            sectionBreakConfig,
            null
        );
        const result = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, secondParagraph.content!, viewModel, secondParagraph, sectionBreakConfig),
            firstPages[firstPages.length - 1],
            secondParagraph,
            sectionBreakConfig,
            null
        );

        expect(result).toHaveLength(2);
        expect(paragraphLines(result[0], secondParagraph.endIndex)).toHaveLength(0);
        expect(paragraphLines(result[1], secondParagraph.endIndex).length).toBeGreaterThan(0);

        const blankTestBed = createParagraphLayoutTestBed('Only', {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                paragraphs: [{
                    startIndex: 4,
                    paragraphId: 'only',
                    paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE },
                }],
            },
        });
        const blankResult = lineBreaking(
            blankTestBed.ctx,
            blankTestBed.viewModel,
            shaping(
                blankTestBed.ctx,
                blankTestBed.paragraphNode.content!,
                blankTestBed.viewModel,
                blankTestBed.paragraphNode,
                blankTestBed.sectionBreakConfig
            ),
            blankTestBed.curPage,
            blankTestBed.paragraphNode,
            blankTestBed.sectionBreakConfig,
            null
        );
        expect(blankResult).toHaveLength(1);
    });

    it('promotes a first-cell pageBreakBefore to the table wrapper paragraph', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('Before', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const firstPages = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig),
            curPage,
            paragraphNode,
            sectionBreakConfig,
            null
        );

        const result = lineBreaking(
            ctx,
            viewModel,
            [],
            firstPages[firstPages.length - 1],
            paragraphNode,
            sectionBreakConfig,
            null,
            true
        );

        expect(result).toHaveLength(2);
    });

    it('does not duplicate a page boundary already created by an explicit page break', () => {
        const firstContent = `Before${DataStreamTreeTokenType.PAGE_BREAK}`;
        const secondContent = 'Chapter';
        const firstEnd = firstContent.length;
        const secondEnd = firstEnd + 1 + secondContent.length;
        const testBed = createSectionLayoutTestBed([firstContent, secondContent], {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                paragraphs: [
                    { startIndex: firstEnd, paragraphId: 'explicit-break' },
                    {
                        startIndex: secondEnd,
                        paragraphId: 'chapter',
                        paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE },
                    },
                ],
            },
        });
        const [firstParagraph, secondParagraph] = testBed.sectionNode.children;
        const firstPages = lineBreaking(
            testBed.ctx,
            testBed.viewModel,
            shaping(
                testBed.ctx,
                firstParagraph.content!,
                testBed.viewModel,
                firstParagraph,
                testBed.sectionBreakConfig
            ),
            testBed.curPage,
            firstParagraph,
            testBed.sectionBreakConfig,
            null
        );
        const result = lineBreaking(
            testBed.ctx,
            testBed.viewModel,
            shaping(
                testBed.ctx,
                secondParagraph.content!,
                testBed.viewModel,
                secondParagraph,
                testBed.sectionBreakConfig
            ),
            firstPages.at(-1)!,
            secondParagraph,
            testBed.sectionBreakConfig,
            null
        );

        expect(firstPages).toHaveLength(2);
        expect(result).toHaveLength(1);
        expect(paragraphLines(result[0], secondParagraph.endIndex).length).toBeGreaterThan(0);
    });

    it('keeps the first cell paragraph height when its leading page break is redundant', () => {
        const heights: number[] = [];
        for (const breakText of ['', '\f']) {
            const T = DataStreamTreeTokenType;
            const cellText = `${breakText}\rEquation\r\r\n`;
            const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${cellText}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
            const dataStream = `${tableStream}\r\n`;
            const bed = createParagraphLayoutTestBed('', {
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
                body: {
                    dataStream,
                    paragraphs: [...cellText.matchAll(/\r/g)].map((match, index) => ({ paragraphId: `p-${index}`, startIndex: match.index + 3 })),
                    sectionBreaks: [{ sectionId: 'cell', startIndex: cellText.length + 2 }, { sectionId: 'body', startIndex: dataStream.length - 1 }],
                    tables: [{ tableId: 'table', startIndex: 0, endIndex: tableStream.length }],
                },
                tableSource: { table: {
                    tableId: 'table',
                    align: 0,
                    indent: { v: 0 },
                    textWrap: 0,
                    size: { type: 0, width: { v: 200 } },
                    tableRows: [{ tableCells: [{ size: { type: 0, width: { v: 200 } } }], trHeight: { val: { v: 0 }, hRule: 0 } }],
                    tableColumns: [{ size: { type: 0, width: { v: 200 } } }],
                } },
            });
            try {
                const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
                skeleton.calculate();
                const pages = skeleton.getSkeletonData()!.pages;
                expect(pages).toHaveLength(1);
                const table = pages[0].skeTables.get('table')!;
                const lines = table.rows[0].cells[0].sections[0].columns[0].lines;
                expect(lines[0].lineHeight).toBeGreaterThan(0);
                expect(lines.flatMap((line) => line.divides).flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.raw).join('')).toBe(cellText);
                heights.push(table.height);
            } finally {
                bed.viewModel.dispose();
                bed.dataModel.dispose();
            }
        }
        expect(heights[1]).toBeCloseTo(heights[0]);
    });

    it.each([undefined, BooleanNumber.FALSE, BooleanNumber.TRUE])(
        'keeps a trailing paragraph mark on the manual break line unless split compatibility is enabled (%s)',
        (splitPageBreakAndParagraphMark) => {
            const testBed = createSectionLayoutTestBed(['Before\f', '', 'Chapter'], {
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, splitPageBreakAndParagraphMark },
            });
            const pages = [testBed.curPage];
            for (const paragraph of testBed.sectionNode.children) {
                const result = lineBreaking(
                    testBed.ctx,
                    testBed.viewModel,
                    shaping(testBed.ctx, paragraph.content!, testBed.viewModel, paragraph, testBed.sectionBreakConfig),
                    pages[pages.length - 1],
                    paragraph,
                    testBed.sectionBreakConfig,
                    null
                );
                pages.push(...result.slice(1));
            }
            const pageGlyphs = pages.map((page) => page.sections.flatMap((section) =>
                section.columns.flatMap((column) => column.lines.flatMap((line) =>
                    line.divides.flatMap((divide) => divide.glyphGroup)
                ))
            ));
            expect(pages).toHaveLength(2);
            expect(pageGlyphs.flat().map((glyph) => glyph.raw).join('')).toBe(testBed.dataModel.getBody()!.dataStream);
            expect(pageGlyphs[0].map((glyph) => glyph.raw).join('')).toBe(
                splitPageBreakAndParagraphMark === BooleanNumber.TRUE ? 'Before\f' : 'Before\f\r'
            );
            const nextPageLines = pages[1].sections[0].columns[0].lines;
            // The separately authored empty paragraph remains, even when the break's own terminator stays behind.
            expect(nextPageLines.filter((line) => line.divides.flatMap((divide) => divide.glyphGroup)
                .map((glyph) => glyph.raw)
                .join('') === '\r')).toHaveLength(
                splitPageBreakAndParagraphMark === BooleanNumber.TRUE ? 2 : 1
            );
            for (const glyph of pageGlyphs.flat()) {
                expect(glyph.parent?.glyphGroup).toContain(glyph);
            }
        }
    );

    it('preserves an authored blank page for a manual page break at the top of an empty page', () => {
        const testBed = createParagraphLayoutTestBed(DataStreamTreeTokenType.PAGE_BREAK, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });

        const result = lineBreaking(
            testBed.ctx,
            testBed.viewModel,
            shaping(
                testBed.ctx,
                testBed.paragraphNode.content!,
                testBed.viewModel,
                testBed.paragraphNode,
                testBed.sectionBreakConfig
            ),
            testBed.curPage,
            testBed.paragraphNode,
            testBed.sectionBreakConfig,
            null
        );

        expect(result).toHaveLength(2);
    });

    it.each([
        [DocumentFlavor.TRADITIONAL, false, false],
        [DocumentFlavor.MODERN, false, true],
        [DocumentFlavor.TRADITIONAL, true, false],
    ])('distinguishes terminal manual breaks from cached metadata (%s, cached: %s)', (documentFlavor, cached, hasBlankLine) => {
        const content = `Before${DataStreamTreeTokenType.PAGE_BREAK}`;
        const testBed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor },
            body: { renderedPageBreaks: cached ? [content.length - 1] : [] },
        });
        const result = lineBreaking(
            testBed.ctx,
            testBed.viewModel,
            shaping(testBed.ctx, testBed.paragraphNode.content!, testBed.viewModel, testBed.paragraphNode, testBed.sectionBreakConfig),
            testBed.curPage,
            testBed.paragraphNode,
            testBed.sectionBreakConfig,
            null
        );

        expect(result).toHaveLength(cached ? 1 : 2);
        expect(result[1] ? paragraphLines(result[1], testBed.paragraphNode.endIndex).length > 0 : false).toBe(hasBlankLine);
        expect(result.map(pageText).join('')).toBe(`Before${DataStreamTreeTokenType.PARAGRAPH}`);
        if (!hasBlankLine) {
            const glyphs = paragraphLines(result[0], testBed.paragraphNode.endIndex)
                .flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup));
            expect(glyphs.map((glyph) => glyph.raw).join('')).toBe(testBed.paragraphNode.content);
        }
    });

    it.each([false, true].flatMap((blankParagraph) => [
        { blankParagraph, pageHeight: 80 },
        { blankParagraph, pageHeight: 600 },
    ]))('starts a heading after a standalone manual break without removing authored blank paragraphs: %j', ({ blankParagraph, pageHeight }) => {
        const contents = ['Before', DataStreamTreeTokenType.PAGE_BREAK, ...(blankParagraph ? [''] : []), 'Title'];
        let endIndex = -1;
        const paragraphs = contents.map((content, index) => {
            endIndex += content.length + 1;
            return {
                startIndex: endIndex,
                paragraphId: `break-paragraph-${index}`,
                paragraphStyle: { lineSpacing: index === 0 ? 40 : 20, spacingRule: SpacingRule.EXACT },
            };
        });
        const { ctx, viewModel, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed(contents, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 400, height: pageHeight } },
            body: { paragraphs },
        });
        let pages = [curPage];
        for (const paragraph of sectionNode.children) {
            const result = lineBreaking(
                ctx,
                viewModel,
                shaping(ctx, paragraph.content!, viewModel, paragraph, sectionBreakConfig),
                pages[pages.length - 1],
                paragraph,
                sectionBreakConfig,
                null
            );
            pages = [...pages.slice(0, -1), ...result];
        }

        expect(pages).toHaveLength(2);
        const heading = sectionNode.children[sectionNode.children.length - 1];
        const headingLine = paragraphLines(pages[1], heading.endIndex)[0];
        expect(headingLine.top > 0).toBe(blankParagraph);
        expect(pageText(pages[1])).toBe(`${blankParagraph ? '\r' : ''}Title\r`);
        expect(pageText(pages[0])).toBe('Before\r\r');
    });

    it('does not add an empty line for a leading cached pagination marker', () => {
        const content = `${DataStreamTreeTokenType.PAGE_BREAK}Title`;
        const testBed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: { renderedPageBreaks: [0] },
        });
        const result = lineBreaking(
            testBed.ctx,
            testBed.viewModel,
            shaping(testBed.ctx, testBed.paragraphNode.content!, testBed.viewModel, testBed.paragraphNode, testBed.sectionBreakConfig),
            testBed.curPage,
            testBed.paragraphNode,
            testBed.sectionBreakConfig,
            null
        );

        expect(result).toHaveLength(1);
        const lines = paragraphLines(result[0], testBed.paragraphNode.endIndex);
        expect(lines).toHaveLength(1);
        expect(lines[0].top).toBe(0);
        expect(pageText(result[0])).toContain('Title');
    });

    it.each([1, 9])('ignores a leading cached page break regardless of the current page ordinal: %s', (pageNumber) => {
        const text = '利润率整体稳中向好，期间费用率有所提升。2023年公司毛利率';
        const { ctx, viewModel, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed(
            ['Before', `${DataStreamTreeTokenType.PAGE_BREAK}${text}`],
            {
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
                body: { renderedPageBreaks: [7] },
            }
        );
        curPage.pageNumber = pageNumber;
        let pages = [curPage];
        for (const paragraph of sectionNode.children) {
            const result = lineBreaking(
                ctx,
                viewModel,
                shaping(ctx, paragraph.content!, viewModel, paragraph, sectionBreakConfig),
                pages[pages.length - 1],
                paragraph,
                sectionBreakConfig,
                null
            );
            pages = [...pages.slice(0, -1), ...result];
        }
        expect(pages).toHaveLength(1);
        expect(pageText(pages[0])).toBe(`Before\r${text}\r`);
    });

    it('keeps the entry contract for empty shaped text while initializing paragraph caches', () => {
        const testBed = createParagraphLayoutTestBed('Empty contract');

        const result = lineBreaking(
            testBed.ctx,
            testBed.viewModel,
            [],
            testBed.curPage,
            testBed.paragraphNode,
            testBed.sectionBreakConfig,
            null
        );

        expect(result).toEqual([testBed.curPage]);
        expect(result[0]).toBe(testBed.curPage);
        expect(testBed.ctx.paragraphConfigCache.get(testBed.curPage.segmentId)?.get(testBed.paragraphNode.endIndex))
            .toMatchObject({
                paragraphIndex: testBed.paragraphNode.endIndex,
                isInsideTable: false,
            });
        expect(testBed.ctx.skeletonResourceReference.drawingAnchor?.get(testBed.curPage.segmentId))
            .toBeInstanceOf(Map);
    });

    it('keeps page order, list state, and cache state across an explicit page boundary', () => {
        const content = `Item${DataStreamTreeTokenType.PAGE_BREAK}Tail`;
        const testBed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'entry-contract',
                    bullet: { listId: 'entry-list', listType: 'entry-list-type', nestingLevel: 0 },
                }],
            },
            lists: {
                'entry-list-type': {
                    listType: 'entry-list-type',
                    nestingLevel: [{
                        bulletAlignment: 1,
                        glyphFormat: '%1.',
                        startNumber: 1,
                        glyphType: 0,
                    }],
                },
            },
        });
        const shapedTextList = shaping(
            testBed.ctx,
            testBed.paragraphNode.content!,
            testBed.viewModel,
            testBed.paragraphNode,
            testBed.sectionBreakConfig
        );

        const result = lineBreaking(
            testBed.ctx,
            testBed.viewModel,
            shapedTextList,
            testBed.curPage,
            testBed.paragraphNode,
            testBed.sectionBreakConfig,
            null
        );

        const listGlyphCounts = result.map((page) => page.sections
            .flatMap((section) => section.columns)
            .flatMap((column) => column.lines)
            .flatMap((line) => line.divides)
            .flatMap((divide) => divide.glyphGroup)
            .filter((glyph) => glyph.glyphType === GlyphType.LIST)
            .length);
        const cachedConfig = testBed.ctx.paragraphConfigCache
            .get(testBed.curPage.segmentId)
            ?.get(testBed.paragraphNode.endIndex);

        expect(result).toHaveLength(2);
        expect(result[0]).toBe(testBed.curPage);
        expect(result[1].isExplicitPageBreak).toBe(true);
        expect(pageText(result[0])).toContain('Item');
        expect(pageText(result[0])).not.toContain('Tail');
        expect(pageText(result[1])).toContain('Tail');
        expect(listGlyphCounts).toEqual([1, 0]);
        expect(cachedConfig?.bulletSkeleton).toBeDefined();
        expect(testBed.ctx.paragraphConfigCache.get(testBed.curPage.segmentId)).toHaveLength(1);
        expect(testBed.ctx.paginationMetrics).toMatchObject({
            constrainedParagraphs: 0,
            noConstraintParagraphs: 1,
            retryCount: 0,
            movedLineCount: 0,
        });
    });

    it.each([1, 2])('keeps a list marker with its text after %s leading manual page breaks', (breakCount) => {
        const content = `${DataStreamTreeTokenType.PAGE_BREAK.repeat(breakCount)}Copyright notice`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: { paragraphs: [{ startIndex: content.length, styleId: 'Preface' }] },
            styles: {
                Preface: {
                    name: 'Preface',
                    type: DocStyleType.paragraph,
                    bullet: { listId: 'preface-list', listType: 'preface', nestingLevel: 0 },
                },
            },
            lists: {
                preface: {
                    listType: 'preface',
                    counterIds: ['preface-list'],
                    nestingLevel: [{
                        bulletAlignment: BulletAlignment.START,
                        glyphFormat: '%1.',
                        startNumber: 0,
                        glyphType: ListGlyphType.DECIMAL,
                    }],
                },
            },
        });
        const pages = lineBreaking(
            bed.ctx,
            bed.viewModel,
            shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig),
            bed.curPage,
            bed.paragraphNode,
            bed.sectionBreakConfig,
            null
        );
        const listMarkers = pages.map((page) => page.sections
            .flatMap((section) => section.columns)
            .flatMap((column) => column.lines)
            .flatMap((line) => line.divides)
            .flatMap((divide) => divide.glyphGroup)
            .filter((glyph) => glyph.glyphType === GlyphType.LIST)
            .map((glyph) => glyph.content));

        expect(pages).toHaveLength(breakCount + 1);
        expect(listMarkers).toEqual([...Array.from({ length: breakCount }, () => []), ['1.']]);
        expect(pageText(pages[breakCount])).toContain('1.Copyright notice');
        expect(bed.ctx.paragraphConfigCache.get(bed.curPage.segmentId)).toHaveLength(1);
    });

    it('renders a list marker only once when a bullet paragraph ends with a manual page break', () => {
        const content = `Item 6${DataStreamTreeTokenType.PAGE_BREAK}`;
        const testBed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    bullet: { listId: 'list-1', listType: 'test-list', nestingLevel: 0 },
                }],
            },
            lists: {
                'test-list': {
                    listType: 'test-list',
                    nestingLevel: [{
                        bulletAlignment: 1,
                        glyphFormat: '%1)',
                        startNumber: 1,
                        glyphType: 0,
                    }],
                },
            },
        });

        const result = lineBreaking(
            testBed.ctx,
            testBed.viewModel,
            shaping(
                testBed.ctx,
                testBed.paragraphNode.content!,
                testBed.viewModel,
                testBed.paragraphNode,
                testBed.sectionBreakConfig
            ),
            testBed.curPage,
            testBed.paragraphNode,
            testBed.sectionBreakConfig,
            null
        );
        const listGlyphCounts = result.map((page) =>
            page.sections.reduce((pageCount, section) =>
                pageCount + section.columns.reduce((sectionCount, column) =>
                    sectionCount + column.lines.reduce((columnCount, line) =>
                        columnCount + line.divides.reduce((lineCount, divide) =>
                            lineCount + divide.glyphGroup.filter((glyph) => glyph.glyphType === GlyphType.LIST).length, 0), 0), 0), 0)
        );

        expect(result).toHaveLength(2);
        expect(listGlyphCounts).toEqual([1, 0]);
    });

    it.each(['', 'Intro'])('applies first-line indentation only at the paragraph start across a cached break after "%s"', (beforeBreak) => {
        const content = `${beforeBreak}${DataStreamTreeTokenType.PAGE_BREAK}敏锐如热泵领域针对市面上的产品`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 120, height: 200 },
                marginLeft: 20,
                marginRight: 20,
            },
            body: {
                renderedPageBreaks: [beforeBreak.length],
                paragraphs: [{
                    startIndex: content.length,
                    paragraphStyle: { indentFirstLine: { v: 16 }, snapToGrid: BooleanNumber.FALSE },
                }],
            },
        });
        const pages = lineBreaking(
            bed.ctx,
            bed.viewModel,
            shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig),
            bed.curPage,
            bed.paragraphNode,
            bed.sectionBreakConfig,
            null
        );
        expect(pages).toHaveLength(1);
        const lines = paragraphLines(pages[0], bed.paragraphNode.endIndex);
        expect(lines[0].paragraphStart).toBe(true);
        expect(lines[0].divides[0].width).toBe(64);
        expect(lines.slice(1).every((line) => !line.paragraphStart && line.divides[0].width === 80)).toBe(true);
        expect(pageText(pages[0])).toBe(`${beforeBreak}敏锐如热泵领域针对市面上的产品\r`);
        bed.viewModel.dispose();
    });

    it('does not add a second boundary when a rendered page break follows natural overflow', () => {
        const beforeBreak = 'One two three four five six seven eight nine ten '.repeat(8);
        const content = `${beforeBreak}${DataStreamTreeTokenType.PAGE_BREAK}After`;
        const testBed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 120, height: 100 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
            body: {
                renderedPageBreaks: [beforeBreak.length],
            },
        });
        const manualBed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 120, height: 100 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const layout = (bed: typeof testBed) => lineBreaking(
            bed.ctx,
            bed.viewModel,
            shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig),
            bed.curPage,
            bed.paragraphNode,
            bed.sectionBreakConfig,
            null
        );
        const result = layout(testBed);
        const manualResult = layout(manualBed);

        expect(result.length).toBeGreaterThan(1);
        expect(result).toHaveLength(manualResult.length - 1);
        expect(result.at(-1)?.sections.some((section) =>
            section.columns.some((column) => !column.isFull)
        )).toBe(true);
    });

    it.each([0, 19])('an obsolete rendered page marker at offset %s does not change wrapping or disable widow control', (offset) => {
        vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text, font) => {
            const size = /([\d.]+)(px|pt)/.exec(font)!;
            const scale = Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) / 11;
            return { width: text.length * 8 * scale, fontBoundingBoxAscent: 10 * scale, fontBoundingBoxDescent: 4 * scale, actualBoundingBoxAscent: 10 * scale, actualBoundingBoxDescent: 4 * scale };
        });
        vi.spyOn(FontCache, 'getNormalLineHeight').mockReturnValue(14.8);
        const text = 'One two three four five six seven eight nine ten eleven twelve';
        const layout = (marker: boolean) => {
            const content = marker ? `${text.slice(0, offset)}\f${text.slice(offset)}` : text;
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 120, height: 85 },
                    marginTop: 20,
                    marginBottom: 20,
                    marginLeft: 20,
                    marginRight: 20,
                },
                body: { renderedPageBreaks: marker ? [offset] : [] },
            });
            bed.sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL);
            bed.curPage.pageNumber = 5;
            const pages = lineBreaking(
                bed.ctx,
                bed.viewModel,
                shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig),
                bed.curPage,
                bed.paragraphNode,
                bed.sectionBreakConfig,
                null
            );
            const lines = pages.map((page) => paragraphLines(page, bed.paragraphNode.endIndex));
            expect(lines.flatMap((pageLines) => pageLines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup)))
                .map((glyph) => glyph.raw).join('')).toBe(bed.dataModel.getBody()!.dataStream);
            return lines.map((pageLines) => pageLines.map((line) => ({
                top: line.top,
                height: line.lineHeight,
                text: line.divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.raw).join('').replace(/\f/g, ''),
            })));
        };
        const expected = layout(false);
        expect(expected[0][0].height).toBeCloseTo(14.8);
        expect(expected.map((lines) => lines.length).filter(Boolean)).not.toContain(1);
        expect(layout(true)).toEqual(expected);
    });

    it.each([360, 360.4, 365].flatMap((drawingWidth) => ['', 'Intro'].map((beforeBreak) => ({ drawingWidth, beforeBreak }))))('ignores cached pagination before a $drawingWidth px inline drawing after "$beforeBreak"', ({ drawingWidth, beforeBreak }) => {
        const content = `${beforeBreak}${DataStreamTreeTokenType.PAGE_BREAK}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
        const createBed = (rendered: boolean) => createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 400, height: 600 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
            body: {
                customBlocks: [{ startIndex: beforeBreak.length + 1, blockId: 'inline-image' }],
                ...(rendered ? { renderedPageBreaks: [beforeBreak.length] } : {}),
            },
            drawings: {
                'inline-image': {
                    drawingId: 'inline-image',
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        angle: 0,
                        positionH: {},
                        positionV: {},
                        // DOCX EMU-to-pixel conversion can leave a sub-pixel width over the column.
                        size: { width: drawingWidth, height: 90 },
                    },
                },
            },
        });
        const layout = (bed: ReturnType<typeof createBed>) => lineBreaking(
            bed.ctx,
            bed.viewModel,
            shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig),
            bed.curPage,
            bed.paragraphNode,
            bed.sectionBreakConfig,
            null
        );
        const renderedResult = layout(createBed(true));
        const manualResult = layout(createBed(false));

        expect(manualResult).toHaveLength(2);
        expect(renderedResult).toHaveLength(1);
        const lines = paragraphLines(renderedResult[0], content.length);
        expect(lines).toHaveLength(beforeBreak ? 2 : 1);
        const glyphs = lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup));
        expect(glyphs.filter((glyph) => glyph.drawingId === 'inline-image')).toHaveLength(1);
        expect(glyphs.map((glyph) => glyph.raw).join('')).toBe(`${content}\r\n`);
        expect(glyphs[glyphs.length - 1].parent).toBe(glyphs.find((glyph) => glyph.drawingId === 'inline-image')?.parent);
    });

    it('honors manual boundaries without promoting a later cached marker to a page break', () => {
        const contents = ['First\fSecond', '\fThird'];
        const testBed = createSectionLayoutTestBed(contents, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: { renderedPageBreaks: [contents[0].length + 1] },
        });
        const pages = [testBed.curPage];
        for (const paragraph of testBed.sectionNode.children) {
            const result = lineBreaking(
                testBed.ctx,
                testBed.viewModel,
                shaping(testBed.ctx, paragraph.content!, testBed.viewModel, paragraph, testBed.sectionBreakConfig),
                pages[pages.length - 1],
                paragraph,
                testBed.sectionBreakConfig,
                null
            );
            pages.splice(pages.length - 1, 1, ...result);
        }

        expect(pages).toHaveLength(2);
        expect(pages.map(pageText)).toEqual([
            'First',
            'Second\rThird\r',
        ]);
    });

    it('does not duplicate a rendered page boundary already reached by an earlier paragraph', () => {
        const overflowingParagraph = 'One two three four five six seven eight nine ten '.repeat(8);
        const beforeBreak = 'Pre ';
        const breakParagraph = `${beforeBreak}${DataStreamTreeTokenType.PAGE_BREAK}After`;
        const renderedBreakIndex = overflowingParagraph.length + 1 + beforeBreak.length;
        const testBed = createSectionLayoutTestBed([overflowingParagraph, breakParagraph], {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 120, height: 120 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
            body: {
                renderedPageBreaks: [renderedBreakIndex],
            },
        });
        const [firstParagraph, secondParagraph] = testBed.sectionNode.children;
        const firstPages = lineBreaking(
            testBed.ctx,
            testBed.viewModel,
            shaping(
                testBed.ctx,
                firstParagraph.content!,
                testBed.viewModel,
                firstParagraph,
                testBed.sectionBreakConfig
            ),
            testBed.curPage,
            firstParagraph,
            testBed.sectionBreakConfig,
            null
        );
        const secondPages = lineBreaking(
            testBed.ctx,
            testBed.viewModel,
            shaping(
                testBed.ctx,
                secondParagraph.content!,
                testBed.viewModel,
                secondParagraph,
                testBed.sectionBreakConfig
            ),
            firstPages.at(-1)!,
            secondParagraph,
            testBed.sectionBreakConfig,
            null
        );

        expect(firstPages.length).toBeGreaterThan(1);
        expect(firstPages.at(-1)?.sections.some((section) =>
            section.columns.some((column) => !column.isFull)
        )).toBe(true);
        expect(secondPages).toHaveLength(1);
        expect(paragraphLines(secondPages[0], secondParagraph.endIndex)).toHaveLength(1);
    });

    it('does not split a table cell at a cached pagination marker', () => {
        const beforeBreak = 'Before';
        const content = `${beforeBreak}${DataStreamTreeTokenType.PAGE_BREAK}After`;
        const testBed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                renderedPageBreaks: [beforeBreak.length],
                tables: [{ startIndex: 0, endIndex: content.length, tableId: 'table-1' }],
            },
        });

        const result = lineBreaking(
            testBed.ctx,
            testBed.viewModel,
            shaping(
                testBed.ctx,
                testBed.paragraphNode.content!,
                testBed.viewModel,
                testBed.paragraphNode,
                testBed.sectionBreakConfig
            ),
            testBed.curPage,
            testBed.paragraphNode,
            testBed.sectionBreakConfig,
            null
        );

        expect(result).toHaveLength(1);
        expect(paragraphLines(result[0], testBed.paragraphNode.endIndex)).toHaveLength(1);
        expect(pageText(result[0])).toBe('BeforeAfter\r');
    });

    it.each([
        { name: 'modern', flavor: DocumentFlavor.MODERN },
        { name: 'unspecified', flavor: DocumentFlavor.UNSPECIFIED },
    ])('does not apply Word-compatible paragraph pagination to $name documents', ({ name, flavor }) => {
        const contents = ['First', 'Second'];
        const firstEnd = contents[0].length;
        const secondEnd = firstEnd + 1 + contents[1].length;
        const testBed = createSectionLayoutTestBed(contents, {
            documentStyle: {
                documentFlavor: flavor,
            },
            body: {
                paragraphs: [
                    { startIndex: firstEnd, paragraphId: `${name}-first` },
                    {
                        startIndex: secondEnd,
                        paragraphId: `${name}-second`,
                        paragraphStyle: {
                            pageBreakBefore: BooleanNumber.TRUE,
                            keepLines: BooleanNumber.TRUE,
                            keepNext: BooleanNumber.TRUE,
                            widowControl: BooleanNumber.TRUE,
                        },
                    },
                ],
            },
        });
        const [firstParagraph, secondParagraph] = testBed.sectionNode.children;
        const firstPages = lineBreaking(
            testBed.ctx,
            testBed.viewModel,
            shaping(
                testBed.ctx,
                firstParagraph.content!,
                testBed.viewModel,
                firstParagraph,
                testBed.sectionBreakConfig
            ),
            testBed.curPage,
            firstParagraph,
            testBed.sectionBreakConfig,
            null
        );
        const result = lineBreaking(
            testBed.ctx,
            testBed.viewModel,
            shaping(
                testBed.ctx,
                secondParagraph.content!,
                testBed.viewModel,
                secondParagraph,
                testBed.sectionBreakConfig
            ),
            firstPages.at(-1)!,
            secondParagraph,
            testBed.sectionBreakConfig,
            null
        );

        expect(firstPages).toHaveLength(1);
        expect(result).toHaveLength(1);
        expect(paragraphLines(result[0], firstParagraph.endIndex).length).toBeGreaterThan(0);
        expect(paragraphLines(result[0], secondParagraph.endIndex).length).toBeGreaterThan(0);
    });

    it('advances pageBreakBefore past every column on the current physical page', () => {
        const contents = ['First column', 'New physical page'];
        const firstEnd = contents[0].length;
        const secondEnd = firstEnd + 1 + contents[1].length;
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed(contents, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                paragraphs: [
                    { startIndex: firstEnd, paragraphId: 'first-column' },
                    {
                        startIndex: secondEnd,
                        paragraphId: 'new-physical-page',
                        paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE },
                    },
                ],
                sectionBreaks: [{
                    sectionId: 'two-column-section',
                    startIndex: secondEnd + 1,
                    columnProperties: [
                        { width: 170, paddingEnd: 20 },
                        { width: 170, paddingEnd: 0 },
                    ],
                }],
            },
        });
        const [firstParagraph, secondParagraph] = sectionNode.children;
        const firstPages = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, firstParagraph.content!, viewModel, firstParagraph, sectionBreakConfig),
            curPage,
            firstParagraph,
            sectionBreakConfig,
            null
        );
        const result = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, secondParagraph.content!, viewModel, secondParagraph, sectionBreakConfig),
            firstPages.at(-1)!,
            secondParagraph,
            sectionBreakConfig,
            null
        );

        expect(result).toHaveLength(2);
        expect(paragraphLines(result[0], secondParagraph.endIndex)).toHaveLength(0);
        expect(paragraphLines(result[1], secondParagraph.endIndex).length).toBeGreaterThan(0);
        expect(result[0].sections[0].columns).toHaveLength(2);
    });

    it.each([0, 4].flatMap((spaceAbove) => [0, 1, 5].map((pageNumberStart) => ({ spaceAbove, pageNumberStart }))))('moves split keepLines paragraphs without carrying $spaceAbove px before-spacing onto the next page (start=$pageNumberStart)', ({ spaceAbove, pageNumberStart }) => {
        const contents = ['Filler filler filler filler', 'One two three four five'];
        const firstEnd = contents[0].length;
        const secondEnd = firstEnd + 1 + contents[1].length;
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed(contents, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 120, height: 150 },
                defaultParagraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 20 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
            body: {
                paragraphs: [
                    { startIndex: firstEnd, paragraphId: 'filler' },
                    {
                        startIndex: secondEnd,
                        paragraphId: 'kept',
                        paragraphStyle: { keepLines: BooleanNumber.TRUE, spaceAbove: { v: spaceAbove } },
                    },
                ],
            },
        });
        const [firstParagraph, secondParagraph] = sectionNode.children;
        curPage.pageNumber = pageNumberStart;
        sectionBreakConfig.pageNumberStart = pageNumberStart;
        const firstPages = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, firstParagraph.content!, viewModel, firstParagraph, sectionBreakConfig),
            curPage,
            firstParagraph,
            sectionBreakConfig,
            null
        );
        const result = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, secondParagraph.content!, viewModel, secondParagraph, sectionBreakConfig),
            firstPages[firstPages.length - 1],
            secondParagraph,
            sectionBreakConfig,
            null
        );

        expect(result.length).toBeGreaterThanOrEqual(2);
        expect(paragraphLines(result[0], secondParagraph.endIndex)).toHaveLength(0);
        expect(paragraphLines(result[1], secondParagraph.endIndex).length).toBeGreaterThan(1);
        expect(paragraphLines(result[1], secondParagraph.endIndex)[0].marginTop).toBe(0);
        expect(ctx.paginationMetrics!.movedLineCount).toBeGreaterThan(0);
    });

    it.each([[0, 0], [4, 8], [8, 4]].flatMap(([spaceBelow, spaceAbove]) => [false, true].map((softBreak) => ({
        spaceBelow,
        spaceAbove,
        softBreak,
    }))))('keeps a heading with the following paragraph, spacing $spaceBelow/$spaceAbove, soft break $softBreak', ({ spaceBelow, spaceAbove, softBreak }) => {
        const contents = [
            'Prefix',
            'Heading',
            `${softBreak ? '\v' : ''}Following paragraph words`,
        ];
        const paragraphStyles = [
            { lineSpacing: 50, spacingRule: SpacingRule.EXACT },
            { keepNext: BooleanNumber.TRUE, spaceBelow: { v: spaceBelow } },
            { spaceAbove: { v: spaceAbove } },
        ];
        let offset = 0;
        const paragraphs = contents.map((content, index) => {
            offset += content.length;
            const paragraph = {
                startIndex: offset,
                paragraphId: `paragraph-${index}`,
                paragraphStyle: paragraphStyles[index],
            };
            offset += 1;
            return paragraph;
        });
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed(contents, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 120, height: 120 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
            body: { paragraphs },
        });

        let currentPage = curPage;
        let lastResult: IDocumentSkeletonPage[] = [curPage];
        for (const paragraph of sectionNode.children) {
            lastResult = lineBreaking(
                ctx,
                viewModel,
                shaping(ctx, paragraph.content!, viewModel, paragraph, sectionBreakConfig),
                currentPage,
                paragraph,
                sectionBreakConfig,
                null
            );
            currentPage = lastResult[lastResult.length - 1];
        }

        const headingIndex = sectionNode.children[1].endIndex;
        const followingIndex = sectionNode.children[2].endIndex;
        expect(lastResult.length).toBeGreaterThanOrEqual(2);
        expect(paragraphLines(lastResult[0], headingIndex)).toHaveLength(0);
        expect(paragraphLines(lastResult[1], headingIndex).length).toBeGreaterThan(0);
        expect(paragraphLines(lastResult[1], followingIndex).length).toBeGreaterThan(0);
        const headingLines = paragraphLines(lastResult[1], headingIndex);
        const headingLast = headingLines[headingLines.length - 1];
        const followingFirst = paragraphLines(lastResult[1], followingIndex)[0];
        const headingBottom = headingLast.top + headingLast.lineHeight - (headingLast.marginBottom ?? 0);
        expect(followingFirst.top + followingFirst.marginTop - headingBottom).toBeCloseTo(Math.max(spaceBelow, spaceAbove));
    });

    it('does not count already-applied heading after-spacing twice when keepLines moves its follower', () => {
        const contents = ['Prefix', 'Heading', 'First\vSecond'];
        let offset = -1;
        const paragraphs = contents.map((content, index) => {
            offset += content.length + 1;
            return {
                startIndex: offset,
                paragraphId: `relocated-spacing-${index}`,
                paragraphStyle: {
                    spacingRule: SpacingRule.EXACT,
                    lineSpacing: index === 0 ? 80 : 20,
                    keepNext: index === 1 ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                    keepLines: index === 2 ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                    spaceBelow: { v: index === 1 ? 10.4 : 0 },
                },
            };
        });
        const bed = createSectionLayoutTestBed(contents, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 200, height: 180 },
                marginTop: 20,
                marginBottom: 20,
            },
            body: { paragraphs },
        });
        let pages = [bed.curPage];
        for (const paragraph of bed.sectionNode.children) {
            const result = lineBreaking(
                bed.ctx,
                bed.viewModel,
                shaping(bed.ctx, paragraph.content!, bed.viewModel, paragraph, bed.sectionBreakConfig),
                pages[pages.length - 1],
                paragraph,
                bed.sectionBreakConfig,
                null
            );
            pages = [...pages.slice(0, -1), ...result];
        }
        expect(pages).toHaveLength(2);
        const heading = paragraphLines(pages[1], paragraphs[1].startIndex)[0];
        const following = paragraphLines(pages[1], paragraphs[2].startIndex)[0];
        expect(heading.top).toBe(0);
        expect(following.top).toBeCloseTo(30.4);
        bed.viewModel.dispose();
    });

    it('DOCX golden e2e moves a bounded keepNext chain and stops at a manual break', () => {
        const contents = [
            'Prefix prefix prefix prefix prefix prefix',
            'Heading one',
            'Heading two',
            'Following paragraph words',
        ];
        let offset = 0;
        const paragraphs = contents.map((content, index) => {
            offset += content.length;
            const paragraph = {
                startIndex: offset,
                paragraphId: `keep-chain-${index}`,
                ...(index === 1 || index === 2
                    ? { paragraphStyle: { keepNext: BooleanNumber.TRUE } }
                    : {}),
            };
            offset += 1;
            return paragraph;
        });
        const testBed = createSectionLayoutTestBed(contents, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 220, height: 100 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
            body: { paragraphs },
        });

        let currentPage = testBed.curPage;
        let result = [currentPage];
        for (const paragraph of testBed.sectionNode.children) {
            result = lineBreaking(
                testBed.ctx,
                testBed.viewModel,
                shaping(
                    testBed.ctx,
                    paragraph.content!,
                    testBed.viewModel,
                    paragraph,
                    testBed.sectionBreakConfig
                ),
                currentPage,
                paragraph,
                testBed.sectionBreakConfig,
                null
            );
            currentPage = result.at(-1)!;
        }
        for (const paragraph of testBed.sectionNode.children.slice(1)) {
            expect(paragraphLines(result[0], paragraph.endIndex)).toHaveLength(0);
            expect(paragraphLines(result[1], paragraph.endIndex).length).toBeGreaterThan(0);
        }

        const manualContent = `After${DataStreamTreeTokenType.PAGE_BREAK}break`;
        const manualBed = createSectionLayoutTestBed(['Heading', manualContent], {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                paragraphs: [
                    {
                        startIndex: 'Heading'.length,
                        paragraphId: 'manual-heading',
                        paragraphStyle: { keepNext: BooleanNumber.TRUE },
                    },
                    {
                        startIndex: 'Heading'.length + 1 + manualContent.length,
                        paragraphId: 'manual-following',
                    },
                ],
            },
        });
        const [manualHeading, manualFollowing] = manualBed.sectionNode.children;
        const headingPages = lineBreaking(
            manualBed.ctx,
            manualBed.viewModel,
            shaping(
                manualBed.ctx,
                manualHeading.content!,
                manualBed.viewModel,
                manualHeading,
                manualBed.sectionBreakConfig
            ),
            manualBed.curPage,
            manualHeading,
            manualBed.sectionBreakConfig,
            null
        );
        const manualResult = lineBreaking(
            manualBed.ctx,
            manualBed.viewModel,
            shaping(
                manualBed.ctx,
                manualFollowing.content!,
                manualBed.viewModel,
                manualFollowing,
                manualBed.sectionBreakConfig
            ),
            headingPages.at(-1)!,
            manualFollowing,
            manualBed.sectionBreakConfig,
            null
        );
        expect(paragraphLines(manualResult[0], manualHeading.endIndex).length).toBeGreaterThan(0);
    });

    it('caps keepNext look-behind at 32 paragraphs for an oversized chain', () => {
        const headings = Array.from({ length: 40 }, (_, index) => `H${index}`);
        const contents = [
            'Prefix '.repeat(10),
            ...headings,
            'Following paragraph words '.repeat(8),
        ];
        let offset = 0;
        const paragraphs = contents.map((content, index) => {
            offset += content.length;
            const paragraph = {
                startIndex: offset,
                paragraphId: `bounded-chain-${index}`,
                ...(index > 0 && index <= headings.length
                    ? { paragraphStyle: { keepNext: BooleanNumber.TRUE } }
                    : {}),
            };
            offset += 1;
            return paragraph;
        });
        const testBed = createSectionLayoutTestBed(contents, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 140, height: 640 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
            body: { paragraphs },
        });

        let currentPage = testBed.curPage;
        let result = [currentPage];
        for (const paragraph of testBed.sectionNode.children) {
            result = lineBreaking(
                testBed.ctx,
                testBed.viewModel,
                shaping(
                    testBed.ctx,
                    paragraph.content!,
                    testBed.viewModel,
                    paragraph,
                    testBed.sectionBreakConfig
                ),
                currentPage,
                paragraph,
                testBed.sectionBreakConfig,
                null
            );
            currentPage = result.at(-1)!;
        }

        expect(result.length).toBeGreaterThanOrEqual(2);
        expect(testBed.ctx.paginationMetrics?.keepNextScanCount).toBeLessThanOrEqual(32);
        expect(testBed.ctx.paginationMetrics?.retryCount).toBeLessThanOrEqual(contents.length);
    });

    it.each([2, 3].flatMap((lineCount) => [12, 14, 15].map((mode) => ({ lineCount, mode }))))('keeps a short $lineCount-line body paragraph together in Word mode $mode', ({ lineCount, mode }) => {
        const layout = (widowControl: BooleanNumber) => {
            const contents = [...Array.from({ length: 4 - lineCount }, () => 'Prefix'), new Array(lineCount).fill('abcdefg').join(' ')];
            let offset = 0;
            const paragraphs = contents.map((content) => {
                offset += content.length;
                return { startIndex: offset++, paragraphStyle: { widowControl } };
            });
            const bed = createSectionLayoutTestBed(contents, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    compatibilitySettings: { compatibilityMode: String(mode) },
                    pageSize: { width: 120, height: 85 },
                },
                body: { paragraphs },
            });
            let pages = [bed.curPage];
            for (const paragraph of bed.sectionNode.children) {
                const next = lineBreaking(bed.ctx, bed.viewModel, shaping(bed.ctx, paragraph.content!, bed.viewModel, paragraph, bed.sectionBreakConfig), pages[pages.length - 1], paragraph, bed.sectionBreakConfig, null);
                pages = [...pages.slice(0, -1), ...next];
            }
            const targetIndex = paragraphs[paragraphs.length - 1].startIndex;
            const counts = pages.map((page) => paragraphLines(page, targetIndex).length);
            const text = pages.flatMap((page) => page.sections)
                .flatMap((section) => section.columns)
                .flatMap((column) => column.lines)
                .flatMap((line) => line.divides)
                .flatMap((divide) => divide.glyphGroup)
                .map((glyph) => glyph.raw)
                .join('');
            expect(text).toBe(bed.dataModel.getBody()!.dataStream);
            return counts;
        };
        expect(layout(BooleanNumber.FALSE)).toEqual([lineCount - 1, 1]);
        expect(layout(BooleanNumber.TRUE)).toEqual([0, lineCount]);
    });

    it('DOCX golden e2e avoids a single natural widow line and lets oversized keepLines paragraphs terminate', () => {
        vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text, font) => {
            const size = /([\d.]+)(px|pt)/.exec(font)!;
            const scale = Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) / 11;
            return { width: text.length * 8 * scale, fontBoundingBoxAscent: 10 * scale, fontBoundingBoxDescent: 4 * scale, actualBoundingBoxAscent: 10 * scale, actualBoundingBoxDescent: 4 * scale };
        });
        const content = 'One two three four five six seven eight nine ten eleven twelve';
        const widowBed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 120, height: 85 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'widow',
                    paragraphStyle: { widowControl: BooleanNumber.TRUE },
                }],
            },
        });
        const widowResult = lineBreaking(
            widowBed.ctx,
            widowBed.viewModel,
            shaping(
                widowBed.ctx,
                widowBed.paragraphNode.content!,
                widowBed.viewModel,
                widowBed.paragraphNode,
                widowBed.sectionBreakConfig
            ),
            widowBed.curPage,
            widowBed.paragraphNode,
            widowBed.sectionBreakConfig,
            null
        );
        const widowCounts = widowResult.map((page) =>
            paragraphLines(page, widowBed.paragraphNode.endIndex).length);
        expect(widowCounts.filter(Boolean)).not.toContain(1);

        const oversizedContent = content.repeat(4);
        const oversizedBed = createParagraphLayoutTestBed(oversizedContent, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 120, height: 85 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
            body: {
                paragraphs: [{
                    startIndex: oversizedContent.length,
                    paragraphId: 'oversized',
                    paragraphStyle: { keepLines: BooleanNumber.TRUE },
                }],
            },
        });
        const oversizedResult = lineBreaking(
            oversizedBed.ctx,
            oversizedBed.viewModel,
            shaping(
                oversizedBed.ctx,
                oversizedBed.paragraphNode.content!,
                oversizedBed.viewModel,
                oversizedBed.paragraphNode,
                oversizedBed.sectionBreakConfig
            ),
            oversizedBed.curPage,
            oversizedBed.paragraphNode,
            oversizedBed.sectionBreakConfig,
            null
        );
        expect(oversizedResult.length).toBeGreaterThan(2);
        expect(oversizedResult.every((page) =>
            paragraphLines(page, oversizedBed.paragraphNode.endIndex).length > 0)).toBe(true);
    });

    it.each(['widowControl', 'keepLines'] as const)('does not insert after-spacing inside a paragraph relocated by %s', (constraint) => {
        const content = 'aaaa bbbb cccc dddd eeee ffff';
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 120, height: 200 },
            },
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'relocated',
                    paragraphStyle: {
                        [constraint]: BooleanNumber.TRUE,
                        lineSpacing: 20,
                        spacingRule: SpacingRule.EXACT,
                        spaceBelow: { v: 13 },
                    },
                }],
            },
        });
        curPage.sections[0].height = 25;
        const pages = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig),
            curPage,
            paragraphNode,
            sectionBreakConfig,
            null
        );
        expect(pages).toHaveLength(2);
        expect(paragraphLines(pages[0], paragraphNode.endIndex)).toHaveLength(0);
        const lines = paragraphLines(pages[1], paragraphNode.endIndex);
        expect(lines.map((line) => line.top)).toEqual([0, 20, 40]);
        expect(lines[2].spaceBelowApply).toBe(13);
    });

    it('DOCX golden e2e does not soften a manual page break with keep or widow constraints', () => {
        const content = `Before${DataStreamTreeTokenType.PAGE_BREAK}After`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'manual-break',
                    paragraphStyle: {
                        keepLines: BooleanNumber.TRUE,
                        keepNext: BooleanNumber.TRUE,
                        widowControl: BooleanNumber.TRUE,
                    },
                }],
            },
        });
        const result = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig),
            curPage,
            paragraphNode,
            sectionBreakConfig,
            null
        );

        expect(result).toHaveLength(2);
        expect(paragraphLines(result[0], paragraphNode.endIndex).length).toBeGreaterThan(0);
        expect(paragraphLines(result[1], paragraphNode.endIndex).length).toBeGreaterThan(0);
    });

    it('keeps pagination checkpoints bounded and produces a deterministic structure', () => {
        const runLayout = () => {
            const contents = [
                'Prefix prefix prefix prefix prefix prefix',
                'Heading',
                'Following paragraph words',
            ];
            let offset = 0;
            const paragraphs = contents.map((content, index) => {
                offset += content.length;
                const paragraph = {
                    startIndex: offset,
                    paragraphId: `deterministic-${index}`,
                    ...(index === 1
                        ? { paragraphStyle: { keepNext: BooleanNumber.TRUE } }
                        : {}),
                };
                offset += 1;
                return paragraph;
            });
            const testBed = createSectionLayoutTestBed(contents, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 120, height: 100 },
                    marginTop: 20,
                    marginBottom: 20,
                    marginLeft: 20,
                    marginRight: 20,
                },
                body: { paragraphs },
            });
            let currentPage = testBed.curPage;
            let result = [currentPage];
            for (const paragraph of testBed.sectionNode.children) {
                result = lineBreaking(
                    testBed.ctx,
                    testBed.viewModel,
                    shaping(
                        testBed.ctx,
                        paragraph.content!,
                        testBed.viewModel,
                        paragraph,
                        testBed.sectionBreakConfig
                    ),
                    currentPage,
                    paragraph,
                    testBed.sectionBreakConfig,
                    null
                );
                currentPage = result.at(-1)!;
            }
            return {
                signature: paginationSignature(result),
                metrics: testBed.ctx.paginationMetrics!,
                paragraphCount: testBed.sectionNode.children.length,
            };
        };

        const first = runLayout();
        const second = runLayout();

        expect(second.signature).toEqual(first.signature);
        expect(first.signature).toEqual([
            {
                pageNumber: 2,
                breakType: 0,
                sections: [{
                    columns: [{
                        lines: [
                            { paragraphIndex: 41, lineIndex: 0, top: 0, divideCount: 1 },
                            { paragraphIndex: 41, lineIndex: 1, top: 14, divideCount: 1 },
                        ],
                    }],
                }],
            },
            {
                pageNumber: 3,
                breakType: 0,
                sections: [{
                    columns: [{
                        lines: [
                            { paragraphIndex: 49, lineIndex: 0, top: 0, divideCount: 1 },
                            { paragraphIndex: 75, lineIndex: 1, top: 14, divideCount: 1 },
                            { paragraphIndex: 75, lineIndex: 2, top: 28, divideCount: 1 },
                            { paragraphIndex: 75, lineIndex: 3, top: 42, divideCount: 1 },
                        ],
                    }],
                }],
            },
        ]);
        expect(first.metrics.noConstraintParagraphs).toBeGreaterThan(0);
        expect(first.metrics.constrainedParagraphs).toBeGreaterThan(0);
        expect(first.metrics.retryCount).toBeLessThanOrEqual(first.paragraphCount);
        expect(first.metrics.keepNextScanCount).toBeLessThanOrEqual(32);
        expect(first.metrics.measuredLineCount).toBeGreaterThanOrEqual(first.metrics.movedLineCount);
        expect(first.metrics.peakCheckpointLineCount).toBeLessThanOrEqual(first.metrics.measuredLineCount);
    });

    it.each([
        { name: 'same named style', ids: ['List', 'List', 'List'], flags: [1, 1, 1], tops: [8, 28, 48] },
        { name: 'different named styles', ids: ['List', 'Other', 'List'], flags: [1, 1, 1], tops: [8, 40, 72] },
        { name: 'one-sided opt-out', ids: ['List', 'List', 'List'], flags: [1, 0, 1], tops: [8, 36, 68] },
        { name: 'implicit default style', ids: [undefined, undefined, undefined], flags: [1, 1, 1], tops: [8, 28, 48] },
    ])('applies Word contextual spacing for $name', ({ ids, flags, tops }) => {
        const paragraphs = ids.map((styleId, index) => ({
            startIndex: index * 2 + 1,
            paragraphId: `p-${index}`,
            styleId,
            paragraphStyle: {
                spacingRule: SpacingRule.EXACT,
                lineSpacing: 20,
                spaceAbove: { v: 8 },
                spaceBelow: { v: 12 },
                contextualSpacing: flags[index],
            },
        }));
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed(['A', 'B', 'C'], {
            body: { paragraphs },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        for (const [index, node] of sectionNode.children.entries()) {
            const shaped = shaping(ctx, node.content!, viewModel, node, sectionBreakConfig);
            lineBreaking(ctx, viewModel, shaped, curPage, node, sectionBreakConfig, null, false, sectionNode.children[index + 1]);
        }
        const lines = curPage.sections[0].columns[0].lines;
        expect(lines.map((line) => line.top + line.marginTop)).toEqual(tops);
        expect(lines[2].spaceBelowApply).toBe(12);
        expect(viewModel.getBody()?.paragraphs?.map((paragraph) => paragraph.paragraphStyle?.spaceBelow?.v)).toEqual([12, 12, 12]);
    });

    it.each([
        { sameStyle: true, contextual: 1, wrap: TableTextWrapType.NONE, after: 0 },
        { sameStyle: false, contextual: 1, wrap: TableTextWrapType.NONE, after: 12 },
        { sameStyle: true, contextual: 0, wrap: TableTextWrapType.NONE, after: 12 },
        { sameStyle: true, contextual: 1, wrap: TableTextWrapType.WRAP, after: 12 },
    ])('compares contextual spacing with the first paragraph of a following flow table: %j', ({ sameStyle, contextual, wrap, after }) => {
        const T = DataStreamTreeTokenType;
        const table = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell\r${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `Before\r${table}\r\n`;
        const bed = createSectionLayoutTestBed(['Before', table], {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({
                    startIndex: match.index,
                    styleId: index === 1 && !sameStyle ? 'Other' : 'Normal',
                    paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 20, spaceBelow: { v: 12 }, contextualSpacing: contextual },
                })),
                tables: [{ tableId: 'table', startIndex: 7, endIndex: 7 + table.length }],
            },
            tableSource: { table: { tableId: 'table', textWrap: wrap } },
        });
        const [paragraph, next] = bed.sectionNode.children;
        lineBreaking(bed.ctx, bed.viewModel, shaping(bed.ctx, paragraph.content!, bed.viewModel, paragraph, bed.sectionBreakConfig), bed.curPage, paragraph, bed.sectionBreakConfig, null, false, next);
        expect(bed.curPage.sections[0].columns[0].lines[0].spaceBelowApply).toBe(after);
        expect(bed.viewModel.getBody()!.paragraphs![0].paragraphStyle!.spaceBelow!.v).toBe(12);
    });

    it.each([0, 80])('keeps entry text inside a right indent of %s before its page-number tab', (rightIndent) => {
        const content = '1\tAlpha beta gamma\t12';
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 240, height: 600 } },
            body: { paragraphs: [{ startIndex: content.length, paragraphId: 'toc-right-indent', paragraphStyle: {
                indentStart: { v: 40 },
                hanging: { v: 40 },
                indentEnd: { v: rightIndent },
                tabStops: [{ offset: 40, alignment: TabStopAlignment.START }, { offset: 200, alignment: TabStopAlignment.END }],
            } }] },
        });
        try {
            const { ctx, paragraphNode, viewModel, curPage, sectionBreakConfig } = bed;
            lineBreaking(ctx, viewModel, shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig), curPage, paragraphNode, sectionBreakConfig, null);
            const lines = curPage.sections[0].columns[0].lines;
            expect(lines.length).toBe(rightIndent > 0 ? 2 : 1);
            if (rightIndent > 0) {
                expect(lines[0].divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.content).join('')).toBe('1\tAlpha beta ');
            }
            const lastDivide = lines[lines.length - 1].divides[0];
            const pageNumber = lastDivide.glyphGroup.filter((glyph) => glyph.content === '2').pop()!;
            expect(lastDivide.left + lastDivide.paddingLeft + pageNumber.left + pageNumber.width).toBeCloseTo(200);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each(wordHangingBorders.cases.flatMap((entry) => [
        { ...entry, flavor: DocumentFlavor.TRADITIONAL },
        { ...entry, flavor: DocumentFlavor.MODERN },
    ]))('uses the paragraph-border extent for $name (flavor $flavor)', (entry) => {
        const content = entry.wrapped
            ? '1\tA numbered directory entry that wraps onto another line. '.repeat(5)
            : '1\tA numbered directory entry';
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: entry.flavor },
            body: { paragraphs: [{ startIndex: content.length, paragraphId: 'word-border-control', paragraphStyle: {
                spacingRule: SpacingRule.EXACT,
                lineSpacing: 20,
                indentStart: { v: entry.indentStart },
                indentFirstLine: { v: entry.indentFirstLine },
                hanging: { v: entry.hanging },
                borderBottom: { color: { rgb: '#000000' }, width: 2 / 3, padding: 0, style: 'single' },
            } }] },
        });
        const { ctx, paragraphNode, viewModel, curPage, sectionBreakConfig } = bed;
        lineBreaking(ctx, viewModel, shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig), curPage, paragraphNode, sectionBreakConfig, null);
        const lines = curPage.sections[0].columns[0].lines;
        const line = lines[lines.length - 1];
        const skeleton = DocumentSkeleton.create(viewModel, ctx.docsConfig.localeService);
        const documents = bed.injector.createInstance(Documents, 'word-hanging-border', skeleton);
        const draw = vi.spyOn(documents as unknown as {
            _drawBorder: (...args: unknown[]) => void;
        }, '_drawBorder').mockImplementation(() => undefined);
        Reflect.set(documents, '_drawLiquid', { x: 0, y: 0 });
        try {
            if (entry.wrapped) {
                expect(lines.length).toBeGreaterThan(1);
            }
            expect(line.paragraphPaddingLeft).toBe(entry.indentStart);
            line.borderBottom = viewModel.getBody()!.paragraphs![0].paragraphStyle!.borderBottom;
            Reflect.get(documents, '_drawParagraphBorders').call(documents, {}, curPage, line);
            expect(draw).toHaveBeenCalledTimes(1);
            const position = draw.mock.calls[0][3] as { startX: number };
            const actualOffset = position.startX - (curPage.marginLeft - 2);
            const expectedOffset = entry.flavor === DocumentFlavor.TRADITIONAL
                ? entry.actualWordLeftOffsetPixels
                : entry.indentStart + 2;
            expect(Math.abs(actualOffset - expectedOffset)).toBeLessThan(wordHangingBorders.coordinateTolerancePixels);
        } finally {
            documents.dispose();
            skeleton.dispose();
            viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each(wordParagraphSeparators.exactCases)('honors measured Word separator padding ($id)', ({ control, actualWordBaselineDeltaPixels }) => {
        const border = { color: { rgb: '#000000' }, padding: control.topPadding, width: 1, dashStyle: DashStyleType.SOLID };
        const paragraphStyle: IParagraphStyle = {
            spacingRule: SpacingRule.EXACT,
            lineSpacing: 20,
            spaceAbove: { v: control.before },
            spaceBelow: { v: control.after },
            borderTop: border,
            borderBetween: { ...border, padding: control.betweenPadding },
        };
        const bed = createSectionLayoutTestBed(['AAA', 'BBB'], {
            body: { paragraphs: [3, 7].map((startIndex) => ({ startIndex, paragraphStyle })) },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const before = JSON.stringify(bed.dataModel.getSnapshot());
        try {
            for (const [index, node] of bed.sectionNode.children.entries()) {
                lineBreaking(bed.ctx, bed.viewModel, shaping(bed.ctx, node.content!, bed.viewModel, node, bed.sectionBreakConfig), bed.curPage, node, bed.sectionBreakConfig, null, false, bed.sectionNode.children[index + 1]);
            }
            const baselines = bed.curPage.sections[0].columns[0].lines.map((line) => line.top + line.marginTop + line.paddingTop + line.asc);
            expect(baselines).toHaveLength(2);
            expect(Math.abs(baselines[1] - baselines[0] - actualWordBaselineDeltaPixels)).toBeLessThan(wordParagraphSeparators.coordinateTolerancePixels);
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each(wordParagraphSeparators.compatibilityPairs)('honors measured Word fixed-spacing compatibility ($id)', ({ control, actualWordCompatibilityGapDifferencePixels }) => {
        const gaps = [false, true].map((fixedSpacing) => {
            const border = { color: { rgb: '#000000' }, padding: control.topPadding, width: 1, dashStyle: DashStyleType.SOLID };
            const paragraphStyle: IParagraphStyle = {
                lineSpacing: 1,
                spaceAbove: { v: control.before },
                spaceBelow: { v: control.after },
                ...(control.borders ? { borderTop: border, borderBetween: { ...border, padding: control.betweenPadding } } : {}),
            };
            const bed = createSectionLayoutTestBed(['AAA', 'BBB'], {
                styles: control.named ? { Control: { name: 'Control', type: DocStyleType.paragraph, paragraphStyle } } : {},
                body: { paragraphs: [3, 7].map((startIndex) => ({ startIndex, ...(control.named ? { styleId: 'Control' } : { paragraphStyle }) })) },
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    compatibilityFlags: { doNotUseHTMLParagraphAutoSpacing: fixedSpacing ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                },
            });
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            try {
                for (const [index, node] of bed.sectionNode.children.entries()) {
                    lineBreaking(bed.ctx, bed.viewModel, shaping(bed.ctx, node.content!, bed.viewModel, node, bed.sectionBreakConfig), bed.curPage, node, bed.sectionBreakConfig, null, false, bed.sectionNode.children[index + 1]);
                }
                const baselines = bed.curPage.sections[0].columns[0].lines.map((line) => line.top + line.marginTop + line.paddingTop + line.asc);
                expect(baselines).toHaveLength(2);
                expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
                return baselines[1] - baselines[0];
            } finally {
                bed.viewModel.dispose();
                bed.dataModel.dispose();
            }
        });
        expect(Math.abs(gaps[1] - gaps[0] - actualWordCompatibilityGapDifferencePixels)).toBeLessThan(wordParagraphSeparators.coordinateTolerancePixels);
    });

    it.each([0, 2])('adds traditional border clearance outside collapsed paragraph spacing (width %s)', (width) => {
        const border = { color: { rgb: '#000000' }, padding: 3, width };
        const borderSpace = width > 0 ? 5 : 0;
        const paragraphs = [1, 3, 5].map((startIndex, index) => ({
            startIndex,
            paragraphId: `border-${index}`,
            paragraphStyle: {
                spacingRule: SpacingRule.EXACT,
                lineSpacing: 20,
                spaceAbove: { v: 8 },
                spaceBelow: { v: 12 },
                ...(index === 1 ? { borderTop: border, borderBottom: border } : {}),
            },
        }));
        const bed = createSectionLayoutTestBed(['A', 'B', 'C'], {
            body: { paragraphs },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        for (const [index, node] of bed.sectionNode.children.entries()) {
            lineBreaking(bed.ctx, bed.viewModel, shaping(bed.ctx, node.content!, bed.viewModel, node, bed.sectionBreakConfig), bed.curPage, node, bed.sectionBreakConfig, null, false, bed.sectionNode.children[index + 1]);
        }
        const lines = bed.curPage.sections[0].columns[0].lines;
        expect(lines.map((line) => line.top + line.marginTop + (line.borderTopSpace ?? 0))).toEqual([8, 40 + borderSpace, 72 + 2 * borderSpace]);
        expect(bed.viewModel.getBody()?.paragraphs).toEqual(paragraphs);
    });

    it('reserves outer border clearance only on the first and final lines of wrapped text', () => {
        const content = 'A bordered paragraph with enough words to wrap onto several lines and retain its final border.';
        const border = { color: { rgb: '#000000' }, padding: 3, width: 2 };
        const bed = createParagraphLayoutTestBed(content, {
            body: { paragraphs: [{
                startIndex: content.length,
                paragraphId: 'border-wrapped',
                paragraphStyle: {
                    spacingRule: SpacingRule.EXACT,
                    lineSpacing: 20,
                    borderTop: border,
                    borderBottom: border,
                },
            }] },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 180, height: 600 } },
        });
        lineBreaking(bed.ctx, bed.viewModel, shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig), bed.curPage, bed.paragraphNode, bed.sectionBreakConfig, null);
        const lines = bed.curPage.sections[0].columns[0].lines;
        expect(lines.length).toBeGreaterThan(2);
        expect(lines.reduce((space, line) => space + (line.borderTopSpace ?? 0), 0)).toBe(5);
        expect(lines.reduce((space, line) => space + (line.borderBottomSpace ?? 0), 0)).toBe(5);
        expect(lines[0].borderTopSpace).toBe(5);
        expect(lines[lines.length - 1].borderBottomSpace).toBe(5);
        expect(lines.reduce((height, line) => height + line.lineHeight, 0)).toBe(lines.length * 20 + 10);
    });

    it('reserves the full ink and gap extent of a compound paragraph border', () => {
        const border = { color: { rgb: '#000000' }, padding: 1, width: 4, style: 'thinThickSmallGap' };
        const bed = createParagraphLayoutTestBed('A', {
            body: { paragraphs: [{ startIndex: 1, paragraphStyle: {
                spacingRule: SpacingRule.EXACT,
                lineSpacing: 20,
                borderTop: border,
                borderBottom: border,
            } }] },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        try {
            const { ctx, paragraphNode, viewModel, curPage, sectionBreakConfig } = bed;
            const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const line = curPage.sections[0].columns[0].lines[0];
            expect(line.borderTopSpace).toBe(7);
            expect(line.borderBottomSpace).toBe(7);
            expect(line.lineHeight).toBe(34);
            expect(bed.viewModel.getBody()?.paragraphs?.[0].paragraphStyle?.borderBottom).toEqual(border);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('paginates a bordered paragraph when its text fits but its border does not', () => {
        const border = { color: { rgb: '#000000' }, padding: 3, width: 2 };
        const bed = createSectionLayoutTestBed(['A', 'B'], {
            body: { paragraphs: [1, 3].map((startIndex, index) => ({
                startIndex,
                paragraphId: `border-${index}`,
                paragraphStyle: {
                    spacingRule: SpacingRule.EXACT,
                    lineSpacing: 20,
                    spaceAbove: { v: 0 },
                    spaceBelow: { v: 0 },
                    ...(index === 1 ? { borderTop: border, borderBottom: border } : {}),
                },
            })) },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        bed.curPage.sections[0].height = 46;
        const pages = [bed.curPage];
        for (const [index, node] of bed.sectionNode.children.entries()) {
            const result = lineBreaking(bed.ctx, bed.viewModel, shaping(bed.ctx, node.content!, bed.viewModel, node, bed.sectionBreakConfig), pages[pages.length - 1], node, bed.sectionBreakConfig, null, false, bed.sectionNode.children[index + 1]);
            pages.push(...result.slice(1));
        }
        expect(pages).toHaveLength(2);
        const line = pages[1].sections[0].columns[0].lines[0];
        expect(line.lineHeight).toBe(30);
        expect(line.borderTopSpace).toBe(5);
        expect(line.borderBottomSpace).toBe(5);
        expect(pages[0].sections[0].columns[0].lines).toHaveLength(1);
    });

    it.each([undefined, { color: { rgb: '#000000' }, padding: 3, width: 2 }])(
        'joins adjacent border spacing even when the previous layout cache was evicted (%j)',
        (borderBetween) => {
            const border = { color: { rgb: '#000000' }, padding: 3, width: 2 };
            const paragraphStyle = {
                spacingRule: SpacingRule.EXACT,
                lineSpacing: 20,
                spaceAbove: { v: 0 },
                spaceBelow: { v: 0 },
                borderTop: border,
                borderBottom: border,
                borderBetween,
            };
            const bed = createSectionLayoutTestBed(['A', 'B'], {
                body: { paragraphs: [1, 3].map((startIndex) => ({ startIndex, paragraphStyle })) },
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            });
            for (const [index, node] of bed.sectionNode.children.entries()) {
                bed.ctx.paragraphConfigCache.get(bed.curPage.segmentId)?.clear();
                lineBreaking(bed.ctx, bed.viewModel, shaping(bed.ctx, node.content!, bed.viewModel, node, bed.sectionBreakConfig), bed.curPage, node, bed.sectionBreakConfig, null, false, bed.sectionNode.children[index + 1]);
            }
            const lines = bed.curPage.sections[0].columns[0].lines;
            expect(lines.map((line) => line.borderTopSpace ?? 0)).toEqual([5, borderBetween ? 3 : 0]);
            expect(lines.map((line) => line.borderBottomSpace ?? 0)).toEqual([borderBetween ? 5 : 0, 5]);
        }
    );

    it('reserves bottom-border clearance when paragraph spacing is smaller', () => {
        const content = 'Rule';
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    paragraphStyle: {
                        spaceBelow: { v: 0 },
                        borderBottom: {
                            color: { rgb: '#cdd0d8' },
                            padding: 5,
                            width: 2,
                        },
                    },
                }],
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        const paragraphConfig = ctx.paragraphConfigCache.get(curPage.segmentId)?.get(paragraphNode.endIndex);
        expect(paragraphConfig?.paragraphStyle?.spaceBelow?.v).toBe(6);
    });

    it('reserves the larger border-between clearance below the paragraph', () => {
        const first = 'Rule';
        const second = 'Next';
        const content = `${first}${DataStreamTreeTokenType.PARAGRAPH}${second}`;
        const paragraphStyle = {
            spaceBelow: { v: 0 },
            borderBottom: {
                color: { rgb: '#cdd0d8' },
                padding: 1,
                width: 2,
            },
            borderBetween: {
                color: { rgb: '#cdd0d8' },
                padding: 8,
                width: 4,
            },
        };
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                paragraphs: [
                    { startIndex: first.length, paragraphStyle },
                    { startIndex: content.length, paragraphStyle },
                ],
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        lineBreaking(
            ctx,
            viewModel,
            shapedTextList,
            curPage,
            paragraphNode,
            sectionBreakConfig,
            null,
            false,
            paragraphNode.parent?.children[1]
        );

        const paragraphConfig = ctx.paragraphConfigCache.get(curPage.segmentId)?.get(paragraphNode.endIndex);
        expect(paragraphConfig?.paragraphStyle?.spaceBelow?.v).toBe(10);
    });

    it('does not reserve border-between clearance when the next paragraph border set differs', () => {
        const first = 'Rule';
        const second = 'Next';
        const content = `${first}${DataStreamTreeTokenType.PARAGRAPH}${second}`;
        const firstParagraphStyle = {
            spaceBelow: { v: 0 },
            borderBottom: {
                color: { rgb: '#cdd0d8' },
                padding: 1,
                width: 2,
            },
            borderBetween: {
                color: { rgb: '#cdd0d8' },
                padding: 8,
                width: 4,
            },
        };
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                paragraphs: [
                    { startIndex: first.length, paragraphStyle: firstParagraphStyle },
                    { startIndex: content.length, paragraphStyle: { ...firstParagraphStyle, borderBetween: undefined } },
                ],
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        lineBreaking(
            ctx,
            viewModel,
            shapedTextList,
            curPage,
            paragraphNode,
            sectionBreakConfig,
            null,
            false,
            paragraphNode.parent?.children[1]
        );

        const paragraphConfig = ctx.paragraphConfigCache.get(curPage.segmentId)?.get(paragraphNode.endIndex);
        expect(paragraphConfig?.paragraphStyle?.spaceBelow?.v).toBe(2);
    });

    it('reserves top-border clearance and caches paragraph indentation', () => {
        const content = 'Bordered';
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    paragraphStyle: {
                        spaceAbove: { v: 0 },
                        indentStart: { v: 18 },
                        indentEnd: { v: 12 },
                        borderTop: {
                            color: { rgb: '#cdd0d8' },
                            padding: 5,
                            width: 2,
                        },
                    },
                }],
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const pages = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        const paragraphConfig = ctx.paragraphConfigCache.get(curPage.segmentId)?.get(paragraphNode.endIndex);
        const line = pages[0].sections[0].columns[0].lines[0];
        expect(paragraphConfig?.paragraphStyle?.spaceAbove?.v).toBe(6);
        expect(line).toMatchObject({
            paragraphPaddingLeft: 18,
            paragraphPaddingRight: 12,
        });
    });

    it('lays out longer text that may span multiple lines', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('This is a longer text that should still fit within a reasonable page width for testing purposes');
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result.length).toBeGreaterThanOrEqual(1);
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
        [undefined, 8].flatMap((markerSize) => [undefined, BooleanNumber.FALSE, BooleanNumber.TRUE]
            .map((markerUnderline) => ({ documentFlavor, markerSize, markerUnderline })))))('inherits list fonts but not Word paragraph-mark underlines: %s', ({ documentFlavor, markerSize, markerUnderline }) => {
        const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('List item', {
            documentStyle: { documentFlavor, textStyle: { fs: 12 } },
            body: {
                dataStream: 'List item\r\n',
                textRuns: [{ st: 0, ed: 9, ts: { fs: 10, ul: { s: BooleanNumber.TRUE } } }],
                paragraphs: [{
                    startIndex: 9,
                    paragraphStyle: { paragraphMarkTextStyle: { fs: 20, ul: { s: BooleanNumber.TRUE } } },
                    bullet: {
                        listId: 'list-1',
                        listType: 'test-list',
                        nestingLevel: 0,
                    },
                }],
                sectionBreaks: [{ sectionId: 'section_fixture_1020', startIndex: 10 }],
            },
            lists: {
                'test-list': {
                    listType: 'test-list',
                    nestingLevel: [{
                        bulletAlignment: 1,
                        glyphFormat: '%1.',
                        startNumber: 1,
                        glyphType: 0,
                        textStyle: {
                            ...(markerSize == null ? {} : { fs: markerSize }),
                            ...(markerUnderline == null ? {} : { ul: { s: markerUnderline } }),
                        },
                    }],
                },
            },
        });
        try {
            const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);
            const glyphs = result.flatMap((page) => paragraphLines(page, 9).flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup)));
            const marker = glyphs.find((glyph) => glyph.glyphType === GlyphType.LIST)!;
            const inheritedSize = documentFlavor === DocumentFlavor.TRADITIONAL ? 20 : 10;
            expect(marker.fontStyle?.fontSize).toBe(markerSize ?? inheritedSize);
            expect(marker.ts?.ul?.s).toBe(markerUnderline ?? (documentFlavor === DocumentFlavor.TRADITIONAL ? BooleanNumber.FALSE : BooleanNumber.TRUE));
            expect(glyphs.find((glyph) => glyph.content.includes('L'))?.ts?.ul?.s).toBe(BooleanNumber.TRUE);
            expect(dataModel.getSnapshot().body?.paragraphs?.[0].paragraphStyle?.paragraphMarkTextStyle?.ul?.s).toBe(BooleanNumber.TRUE);
            expect(glyphs.find((glyph) => glyph.content.includes('L'))?.fontStyle?.fontSize).toBe(10);
        } finally {
            viewModel.dispose();
            dataModel.dispose();
        }
    });

    it.each(([BulletAlignment.START, BulletAlignment.CENTER, BulletAlignment.END] as const).flatMap((alignment) =>
        [1, 3].map((startNumber) => ({ alignment, startNumber }))))('retains Word marker ink alignment after line positioning ($alignment, $startNumber)', ({ alignment, startNumber }) => {
        const bed = createParagraphLayoutTestBed('List item', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                dataStream: 'List item\r\n',
                paragraphs: [{ startIndex: 9, paragraphStyle: { indentStart: { v: 48 }, hanging: { v: 24 } }, bullet: { listId: 'list-1', listType: 'roman-list', nestingLevel: 0, startNumber } }],
                sectionBreaks: [{ startIndex: 10 }],
            },
            lists: { 'roman-list': { listType: 'roman-list', nestingLevel: [{
                bulletAlignment: alignment,
                glyphFormat: '%1.',
                startNumber: 0,
                glyphType: ListGlyphType.LOWER_ROMAN,
            }] } },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        try {
            skeleton.calculate();
            const divide = skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines[0].divides[0];
            const marker = divide.glyphGroup[0];
            const markerWidth = FontCache.getTextSize(marker.content, marker.fontStyle!, true).width;
            const alignmentFactor = { [BulletAlignment.START]: 0, [BulletAlignment.CENTER]: 0.5, [BulletAlignment.END]: 1 }[alignment];
            expect(marker.glyphType).toBe(GlyphType.LIST);
            expect(marker.left + marker.xOffset + markerWidth * alignmentFactor).toBeCloseTo(0);
            expect(divide.glyphGroup[1].left).toBeCloseTo(24);
            expect(bed.dataModel.getSnapshot().body!.paragraphs![0].paragraphStyle!.hanging).toEqual({ v: 24 });
        } finally {
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each(['\f', '\f\f', '\fText', '\t\f', ' ', ''])('counts authored page-break-only paragraphs without changing list data (%j)', (middle) => {
        const contents = ['First', middle, 'Second'];
        let end = 0;
        const bullet = { listId: 'list-1', listType: 'numbered', nestingLevel: 0 };
        const paragraphs = contents.map((text) => {
            end += text.length;
            return { startIndex: end++, bullet: { ...bullet } };
        });
        const bed = createSectionLayoutTestBed(contents, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: { paragraphs },
            lists: { numbered: { listType: 'numbered', nestingLevel: [{ glyphFormat: '%1.', glyphType: ListGlyphType.DECIMAL, startNumber: 0, bulletAlignment: 1 }] } },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        const snapshot = JSON.stringify(bed.dataModel.getSnapshot());
        try {
            skeleton.calculate();
            const markers = skeleton.getSkeletonData()!.pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.filter((glyph) => glyph.glyphType === GlyphType.LIST).map((glyph) => glyph.content))))));
            expect(markers).toEqual(['1.', '2.', '3.']);
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(snapshot);
        } finally {
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('continues numbering when the first paragraph starts at a deeper level', () => {
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed(
            ['Section', 'Article', 'Article', 'Article'],
            {
                body: {
                    paragraphs: [
                        { startIndex: 7, bullet: { listId: 'list-1', listType: 'legal-list', nestingLevel: 1 } },
                        { startIndex: 15, bullet: { listId: 'list-1', listType: 'legal-list', nestingLevel: 0 } },
                        { startIndex: 23, bullet: { listId: 'list-1', listType: 'legal-list', nestingLevel: 0 } },
                        { startIndex: 31, bullet: { listId: 'list-1', listType: 'legal-list', nestingLevel: 0 } },
                    ],
                },
                lists: {
                    'legal-list': {
                        listType: 'legal-list',
                        nestingLevel: [
                            {
                                glyphFormat: 'Article %1.',
                                glyphType: ListGlyphType.UPPER_ROMAN,
                                startNumber: 0,
                                bulletAlignment: 1,
                            },
                            {
                                glyphFormat: 'Section %1.%2',
                                glyphType: ListGlyphType.DECIMAL_ZERO,
                                startNumber: 0,
                                bulletAlignment: 1,
                                isLegal: true,
                            },
                        ],
                    },
                },
            }
        );

        let page = curPage;
        const symbols: string[] = [];
        for (const paragraphNode of sectionNode.children) {
            const pages = lineBreaking(
                ctx,
                viewModel,
                shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig),
                page,
                paragraphNode,
                sectionBreakConfig,
                null
            );
            page = pages[pages.length - 1];
            symbols.push(ctx.paragraphConfigCache.get(page.segmentId)?.get(paragraphNode.endIndex)?.bulletSkeleton?.symbol ?? '');
        }

        expect(symbols).toEqual(['Section 1.01', 'Article II.', 'Article III.', 'Article IV.']);
    });

    it('aligns wrapped list lines with the body text after the hanging marker', () => {
        const content = 'A wrapped list item with enough text to continue';
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                pageSize: { width: 160, height: 600 },
                marginLeft: 20,
                marginRight: 20,
            },
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    bullet: {
                        listId: 'list-1',
                        listType: 'test-list',
                        nestingLevel: 0,
                    },
                }],
            },
            lists: {
                'test-list': {
                    listType: 'test-list',
                    nestingLevel: [{
                        bulletAlignment: 1,
                        glyphFormat: '•',
                        startNumber: 1,
                        glyphType: 0,
                        paragraphProperties: {
                            hanging: { v: 21 },
                            indentStart: { v: 21 },
                        },
                    }],
                },
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = paragraphLines(result[0], paragraphNode.endIndex);

        expect(lines.length).toBeGreaterThan(1);
        expect(lines[0].divides[0].left).toBe(0);
        expect(lines.slice(1).map((line) => line.divides[0].left)).toEqual(
            Array.from({ length: lines.length - 1 }, () => 21)
        );
    });

    it('handles empty shaped text list', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('');

        const result = lineBreaking(ctx, viewModel, [], curPage, paragraphNode, sectionBreakConfig, null);

        expect(result.length).toBe(1);
    });

    it('keeps top-bottom custom blocks in the positioned drawing bucket', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(DataStreamTreeTokenType.CUSTOM_BLOCK, {
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'b1' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.MODERN,
            },
            drawings: {
                b1: {
                    drawingId: 'b1',
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        size: { width: 100, height: 120 },
                    },
                },
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        const paragraphConfig = ctx.paragraphConfigCache.get(curPage.segmentId)?.get(paragraphNode.endIndex);
        expect(paragraphConfig?.paragraphInlineSkeDrawings?.has('b1')).toBe(false);
        expect(paragraphConfig?.paragraphNonInlineSkeDrawings?.has('b1')).toBe(true);

        const line = curPage.sections[0].columns[0].lines[0];
        expect(line.lineHeight).toBeLessThan(120);

        const drawing = curPage.skeDrawings.get('b1');
        expect(drawing?.height).toBe(120);
    });

    it.each([
        { width: 140, expectedLines: [['first', 'second']] },
        { width: 240, expectedLines: [['first'], ['second']] },
    ])('wraps adjacent inline pictures independently at width $width', ({ width, expectedLines }) => {
        const ids = ['first', 'second'];
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(
            DataStreamTreeTokenType.CUSTOM_BLOCK.repeat(ids.length),
            {
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
                body: { customBlocks: ids.map((blockId, startIndex) => ({ blockId, startIndex })) },
                drawings: Object.fromEntries(ids.map((drawingId) => [drawingId, {
                    drawingId,
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: { size: { width, height: 80 }, positionH: {}, positionV: {}, angle: 0 },
                }])),
            }
        );
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => paragraphLines(page, paragraphNode.endIndex));
        expect(lines.map((line) => line.divides.flatMap((divide) =>
            divide.glyphGroup.flatMap((glyph) => glyph.drawingId ? [glyph.drawingId] : [])))).toEqual(expectedLines);
    });

    it('does not multiply an inline drawing height when it follows text', () => {
        const content = `Before${DataStreamTreeTokenType.CUSTOM_BLOCK}after`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [{ startIndex: 6, blockId: 'inline-shape' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.MODERN,
            },
            drawings: {
                'inline-shape': {
                    drawingId: 'inline-shape',
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        angle: 0,
                        positionH: {},
                        positionV: {},
                        size: { width: 100, height: 96 },
                    },
                },
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        const line = curPage.sections[0].columns[0].lines[0];
        const textDescent = Math.max(...shapedTextList.flatMap((run) => run.glyphs.map((glyph) => glyph.bBox.bd)));
        expect(line.contentHeight).toBeCloseTo(96 + textDescent);
        expect(line.lineHeight).toBeCloseTo(96 + textDescent);
    });

    it.each([
        { documentFlavor: DocumentFlavor.TRADITIONAL, lineSpacing: 1, extraLeading: 0 },
        { documentFlavor: DocumentFlavor.TRADITIONAL, lineSpacing: 1.5, extraLeading: 0.5 },
        { documentFlavor: DocumentFlavor.TRADITIONAL, lineSpacing: 2, extraLeading: 1 },
        { documentFlavor: DocumentFlavor.MODERN, lineSpacing: 1.5, extraLeading: 0 },
    ])('lays out a wrapped inline drawing with $lineSpacing line spacing in $documentFlavor', ({ documentFlavor, lineSpacing, extraLeading }) => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}Caption`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor,
                pageSize: { width: 400, height: 600 },
                marginLeft: 20,
                marginRight: 20,
            },
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'caption',
                    paragraphStyle: { lineSpacing, spacingRule: SpacingRule.AUTO, snapToGrid: BooleanNumber.FALSE },
                }],
                customBlocks: [{ startIndex: 0, blockId: 'picture' }],
            },
            drawings: {
                picture: {
                    drawingId: 'picture',
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        angle: 0,
                        positionH: {},
                        positionV: {},
                        size: { width: 360, height: 96 },
                    },
                },
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const paragraphMark = shaped.flatMap((run) => run.glyphs).find((glyph) => glyph.streamType === DataStreamTreeTokenType.PARAGRAPH);
        const nominalHeight = paragraphMark?.bBox.normalLineHeight ?? 0;
        if (extraLeading) {
            expect(nominalHeight).toBeGreaterThan(0);
        }

        const [page] = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = paragraphLines(page, paragraphNode.endIndex);
        expect(lines).toHaveLength(2);
        const [picture, caption] = lines;
        expect(picture.contentHeight).toBeCloseTo(96);
        expect(picture.paddingTop).toBeCloseTo(0);
        expect(caption.top - picture.top).toBeCloseTo(96 + extraLeading * nominalHeight);
    });

    it.each([
        PositionedObjectLayoutType.WRAP_SQUARE,
        PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
    ])('starts flow text after a positioned-only anchor line for layout %s', (layoutType) => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}Hello world`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'b1' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.MODERN,
            },
            drawings: {
                b1: {
                    drawingId: 'b1',
                    layoutType,
                    wrapText: WrapTextType.BOTH_SIDES,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        size: { width: 100, height: 120 },
                    },
                },
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = result.flatMap((page) => page.sections)
            .flatMap((section) => section.columns)
            .flatMap((column) => column.lines);
        const anchorLine = lines.find((line) => line.divides.some((divide) =>
            divide.glyphGroup.some((glyph) => glyph.drawingId === 'b1')
        ));
        const textLine = lines.find((line) => line.divides
            .flatMap((divide) => divide.glyphGroup)
            .map((glyph) => glyph.content)
            .join('')
            .includes('Hello'));

        expect(anchorLine).toBeDefined();
        expect(textLine).toBeDefined();
        expect(textLine).not.toBe(anchorLine);
        expect(textLine!.contentHeight).toBeGreaterThan(0.01);
    });

    it('uses measured custom block viewport height to push following paragraphs', () => {
        setDocsCustomBlockRenderViewportProvider(() => ({
            contentHeight: 240,
            contentWidth: 160,
            height: 240,
            viewportHeight: 120,
            width: 160,
        }));

        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed([DataStreamTreeTokenType.CUSTOM_BLOCK, 'After block'], {
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'b1' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.MODERN,
                pageSize: { width: 400, height: 1200 },
            },
            drawings: {
                b1: {
                    drawingId: 'b1',
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        size: { width: 160, height: 80 },
                    },
                },
            },
        });
        const [blockParagraph, textParagraph] = sectionNode.children;
        const blockShapedTextList = shaping(ctx, blockParagraph.content!, viewModel, blockParagraph, sectionBreakConfig);
        const afterBlockPages = lineBreaking(ctx, viewModel, blockShapedTextList, curPage, blockParagraph, sectionBreakConfig, null);
        const textShapedTextList = shaping(ctx, textParagraph.content!, viewModel, textParagraph, sectionBreakConfig);
        const result = lineBreaking(ctx, viewModel, textShapedTextList, afterBlockPages[afterBlockPages.length - 1], textParagraph, sectionBreakConfig, null);

        const page = result[0];
        const drawing = page.skeDrawings.get('b1');
        const textLine = page.sections[0].columns[0].lines.find((line) => line.paragraphIndex === textParagraph.endIndex);

        expect(drawing?.height).toBe(240);
        expect(textLine?.top).toBeGreaterThanOrEqual((drawing?.aTop ?? 0) + (drawing?.height ?? 0));
    });

    it('does not add the paragraph-mark descent to a traditional picture-only line', () => {
        const content = DataStreamTreeTokenType.CUSTOM_BLOCK;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'b1' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                gridType: GridType.LINES,
                linePitch: 20.8,
            },
            drawings: {
                b1: {
                    drawingId: 'b1',
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        angle: 0,
                        size: { width: 200, height: 316.8 },
                    },
                },
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);
        const line = paragraphLines(result[0], paragraphNode.endIndex)[0];

        expect(line.contentHeight).toBeCloseTo(316.8, 4);
        expect(line.lineHeight).toBeCloseTo(316.8, 4);
    });

    it('ignores custom blocks that reference missing drawings', () => {
        const content = `A${DataStreamTreeTokenType.CUSTOM_BLOCK}B`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [{ startIndex: 1, blockId: 'missing' }],
            },
            drawings: {},
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result.length).toBeGreaterThanOrEqual(1);
    });

    it.each([false, true])('excludes oversized whitespace from a visible traditional line (leading: %s)', (leading) => {
        const stream = `${leading ? '   Text' : 'Text   '}\r\n`;
        const whitespaceStart = leading ? 0 : 'Text'.length;
        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        locale.load({ [LocaleType.EN_US]: {} });
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        const measureLine = (largeWhitespace: boolean) => {
            const model = univer.__getInjector().createInstance(DocumentDataModel, {
                id: `whitespace-height-${leading}-${largeWhitespace}`,
                body: {
                    dataStream: stream,
                    textRuns: [
                        { st: 0, ed: whitespaceStart, ts: { ff: 'Times New Roman', fs: 12 } },
                        { st: whitespaceStart, ed: whitespaceStart + 3, ts: { ff: 'Times New Roman', fs: largeWhitespace ? 60 : 12 } },
                        { st: whitespaceStart + 3, ed: stream.length, ts: { ff: 'Times New Roman', fs: 12 } },
                    ].filter((run) => run.st < run.ed),
                    paragraphs: [{
                        startIndex: stream.length - 2,
                        paragraphId: 'visible-line',
                        paragraphStyle: { lineSpacing: 1.5, paragraphMarkTextStyle: { ff: 'Times New Roman', fs: 12 } },
                    }],
                    sectionBreaks: [{ startIndex: stream.length - 1, sectionId: 'section' }],
                },
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    autoHyphenation: BooleanNumber.FALSE,
                    pageSize: { width: 816, height: 1056 },
                    marginTop: 96,
                    marginBottom: 96,
                    marginLeft: 96,
                    marginRight: 96,
                },
            });
            const before = JSON.stringify(model.getSnapshot());
            const viewModel = univer.__getInjector().createInstance(DocumentViewModel, model);
            const skeleton = DocumentSkeleton.create(viewModel, locale);
            try {
                skeleton.calculate();
                const lines = skeleton.getSkeletonData()!.pages.flatMap((page) =>
                    page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines))
                );
                expect(lines).toHaveLength(1);
                expect(JSON.stringify(model.getSnapshot())).toBe(before);
                return lines[0].lineHeight;
            } finally {
                skeleton.dispose();
                viewModel.dispose();
                model.dispose();
            }
        };
        try {
            const normalHeight = measureLine(false);
            expect(normalHeight).toBeGreaterThan(0);
            expect(measureLine(true)).toBeCloseTo(normalHeight);
        } finally {
            univer.dispose();
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('reserves a line for wrapped leading tabs (flavor: %s)', (documentFlavor) => {
        const stream = `${'\t'.repeat(13)}   Page\r\n`;
        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        locale.load({ [LocaleType.EN_US]: {} });
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: `wrapped-tabs-${documentFlavor}`,
            body: {
                dataStream: stream,
                textRuns: [{ st: 0, ed: stream.length, ts: { ff: 'Times New Roman', fs: 12 } }],
                paragraphs: [{ startIndex: stream.length - 2, paragraphId: 'wrapped-tabs', paragraphStyle: { lineSpacing: 1.5 } }],
                sectionBreaks: [{ startIndex: stream.length - 1, sectionId: 'section' }],
            },
            documentStyle: {
                documentFlavor,
                defaultTabStop: 48,
                autoHyphenation: BooleanNumber.FALSE,
                pageSize: { width: 816, height: 1056 },
                marginTop: 96,
                marginBottom: 96,
                marginLeft: 96,
                marginRight: 96,
            },
        });
        const before = JSON.stringify(model.getSnapshot());
        const viewModel = univer.__getInjector().createInstance(DocumentViewModel, model);
        const skeleton = DocumentSkeleton.create(viewModel, locale);
        try {
            skeleton.calculate();
            const lines = skeleton.getSkeletonData()!.pages.flatMap((page) =>
                page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines))
            );
            expect(lines).toHaveLength(2);
            const content = (line: typeof lines[number]) => line.divides.flatMap((divide) =>
                divide.glyphGroup.map((glyph) => glyph.raw)
            ).join('');
            expect(content(lines[0])).toMatch(/^[\t ]+$/);
            expect(content(lines[1])).toContain('Page');
            expect(lines[0].lineHeight).toBeGreaterThan(0);
            expect(lines[0].lineHeight).toBeCloseTo(lines[1].lineHeight);
            expect(lines[1].top).toBeCloseTo(lines[0].top + lines[0].lineHeight);
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            skeleton.dispose();
            viewModel.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
        [SectionType.CONTINUOUS, SectionType.NEXT_PAGE].flatMap((sectionType) =>
            ['', 'Visible'].map((boundary) => ({ documentFlavor, sectionType, boundary }))
        )
    ))('handles an empty continuous section boundary (flavor: $documentFlavor, type: $sectionType, text: $boundary)', ({ documentFlavor, sectionType, boundary }) => {
        const first = `Heading\r\r${boundary}\r\n`;
        const stream = `${first}After\r\n`;
        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        locale.load({ [LocaleType.EN_US]: {} });
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: `section-boundary-${documentFlavor}-${sectionType}-${boundary}`,
            body: {
                dataStream: stream,
                textRuns: [{ st: 0, ed: stream.length, ts: { ff: 'Times New Roman', fs: 12 } }],
                paragraphs: [...stream.matchAll(/\r/g)].map((match, index) => ({
                    startIndex: match.index!,
                    paragraphId: `paragraph-${index}`,
                    paragraphStyle: { lineSpacing: 1.5 },
                })),
                sectionBreaks: [
                    { startIndex: first.length - 1, sectionId: 'first-section', sectionType },
                    { startIndex: stream.length - 1, sectionId: 'last-section', sectionType },
                ],
            },
            documentStyle: {
                documentFlavor,
                autoHyphenation: BooleanNumber.FALSE,
                pageSize: { width: 816, height: 1056 },
                marginTop: 96,
                marginBottom: 96,
                marginLeft: 96,
                marginRight: 96,
            },
        });
        const before = JSON.stringify(model.getSnapshot());
        const viewModel = univer.__getInjector().createInstance(DocumentViewModel, model);
        const skeleton = DocumentSkeleton.create(viewModel, locale);
        try {
            skeleton.calculate();
            const lines = skeleton.getSkeletonData()!.pages.flatMap((page) =>
                page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines))
            );
            const sectionMark = lines.find((line) => line.paragraphIndex === first.length - 2)!;
            expect(sectionMark).toBeDefined();
            if (documentFlavor === DocumentFlavor.TRADITIONAL && sectionType === SectionType.CONTINUOUS && boundary === '') {
                expect(sectionMark.lineHeight).toBe(0);
            } else {
                expect(sectionMark.lineHeight).toBeGreaterThan(0);
            }
            expect(lines.find((line) => line.paragraphIndex === 'Heading\r'.length)!.lineHeight).toBeGreaterThan(0);
            expect(lines.find((line) => line.paragraphIndex === stream.length - 2)!.lineHeight).toBeGreaterThan(0);
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            skeleton.dispose();
            viewModel.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it.each((['opening', 'closing', 'empty'] as const).flatMap((marker) =>
        [false, true].flatMap((split) => [false, true].map((visible) => ({ marker, split, visible })))
    ))('keeps reference markers with a terminal manual page break ($marker, split: $split, visible: $visible)', ({ marker, split, visible }) => {
        const start = DataStreamTreeTokenType.CUSTOM_RANGE_START;
        const end = DataStreamTreeTokenType.CUSTOM_RANGE_END;
        const prefix = marker === 'closing' ? `${start}Before` : 'Before';
        const boundary = { opening: start, closing: end, empty: `${start}${end}` }[marker]!;
        const first = `${prefix}${DataStreamTreeTokenType.PAGE_BREAK}${boundary}${visible ? 'Visible' : ''}\r`;
        const stream = `${first}INDEX${marker === 'opening' ? end : ''}\r\n`;
        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        locale.load({ [LocaleType.EN_US]: {} });
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: `manual-break-reference-${marker}-${split}-${visible}`,
            body: {
                dataStream: stream,
                textRuns: [{ st: 0, ed: stream.length, ts: { ff: 'Times New Roman', fs: 12 } }],
                paragraphs: [
                    { startIndex: first.length - 1, paragraphId: 'boundary', paragraphStyle: { lineSpacing: 1.5 } },
                    { startIndex: stream.length - 2, paragraphId: 'heading', paragraphStyle: { lineSpacing: 1.5 } },
                ],
                sectionBreaks: [{ startIndex: stream.length - 1, sectionId: 'section' }],
                customRanges: [{
                    startIndex: stream.indexOf(start),
                    endIndex: stream.indexOf(end),
                    rangeId: 'directory',
                    rangeType: CustomRangeType.FIELD,
                    properties: { fieldType: 'INDEX', instruction: 'INDEX', sourceKind: 'complex' },
                }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                autoHyphenation: BooleanNumber.FALSE,
                splitPageBreakAndParagraphMark: split ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                pageSize: { width: 400, height: 600 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const before = JSON.stringify(model.getSnapshot());
        const viewModel = univer.__getInjector().createInstance(DocumentViewModel, model);
        const skeleton = DocumentSkeleton.create(viewModel, locale);
        try {
            skeleton.calculate();
            const pages = skeleton.getSkeletonData()!.pages;
            expect(pages).toHaveLength(2);
            const lines = pages[1].sections.flatMap((section) => section.columns.flatMap((column) => column.lines));
            const heading = lines.find((line) => line.divides.flatMap((divide) =>
                divide.glyphGroup.map((glyph) => glyph.content)
            ).join('').startsWith('INDEX'))!;
            expect(heading).toBeDefined();
            if (split || visible) {
                expect(heading.top).toBeGreaterThan(0);
            } else {
                expect(heading.top).toBe(0);
            }
            const markers = pages.flatMap((page) => page.sections.flatMap((section) =>
                section.columns.flatMap((column) => column.lines.flatMap((line) =>
                    line.divides.flatMap((divide) => divide.glyphGroup)
                ))
            )).filter((glyph) => glyph.raw === start || glyph.raw === end);
            expect(markers.map((glyph) => glyph.raw)).toEqual([start, end]);
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            skeleton.dispose();
            viewModel.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it('DOCX golden e2e honors page breaks in paragraphs that only contain floating custom blocks', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.PAGE_BREAK}`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [
                    { startIndex: 0, blockId: 'cover-background' },
                    { startIndex: 1, blockId: 'cover-title' },
                ],
            },
            drawings: {
                'cover-background': {
                    drawingId: 'cover-background',
                    layoutType: 1,
                    docTransform: {
                        size: { width: 400, height: 600 },
                        positionH: {},
                        positionV: {},
                    },
                },
                'cover-title': {
                    layoutType: 1,
                    docTransform: {
                        size: { width: 200, height: 80 },
                        positionH: {},
                        positionV: {},
                    },
                },
            },
        });
        vi.stubGlobal('document', {
            createElement: () => ({
                getContext: () => ({
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText: (value: string) => ({
                        width: value.length * 8,
                        fontBoundingBoxAscent: 10,
                        fontBoundingBoxDescent: 4,
                        actualBoundingBoxAscent: 10,
                        actualBoundingBoxDescent: 4,
                    }),
                }),
            }),
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result).toHaveLength(2);
        expect(result[1].breakType).toBe(1);
    });

    it.each([
        { flavor: DocumentFlavor.TRADITIONAL, precedingText: '', followingText: '', drawingPage: 0 },
        { flavor: DocumentFlavor.TRADITIONAL, precedingText: 'Before', followingText: '', drawingPage: 0 },
        { flavor: DocumentFlavor.TRADITIONAL, precedingText: 'Before', followingText: 'After', drawingPage: 1 },
        { flavor: DocumentFlavor.MODERN, precedingText: 'Before', followingText: '', drawingPage: 1 },
    ])('anchors a terminal floating picture to its manual-break paragraph ($flavor, "$precedingText", "$followingText")', ({ flavor, precedingText, followingText, drawingPage }) => {
        const content = `${precedingText}${DataStreamTreeTokenType.PAGE_BREAK}${DataStreamTreeTokenType.CUSTOM_BLOCK}${followingText}`;
        const { ctx, viewModel, paragraphNode, curPage, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: flavor },
            body: { customBlocks: [{ startIndex: precedingText.length + 1, blockId: 'corner' }] },
            drawings: {
                corner: {
                    drawingId: 'corner',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    docTransform: {
                        size: { width: 60, height: 100 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 300 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        const pages = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig),
            curPage,
            paragraphNode,
            sectionBreakConfig,
            null
        );
        expect(pages).toHaveLength(2);
        expect(pages[drawingPage].skeDrawings.has('corner')).toBe(true);
        expect(pages[1 - drawingPage].skeDrawings.has('corner')).toBe(false);
        const raw = pages.flatMap((page) => paragraphLines(page, paragraphNode.endIndex))
            .flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup))
            .map((glyph) => glyph.raw)
            .join('');
        expect(raw).toBe(paragraphNode.content);
    });

    it('keeps floating custom blocks after a page break on the next page', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.PAGE_BREAK}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [
                    { startIndex: 0, blockId: 'cover-background' },
                    { startIndex: 2, blockId: 'checklist-panel' },
                ],
            },
            drawings: {
                'cover-background': {
                    drawingId: 'cover-background',
                    layoutType: 1,
                    docTransform: {
                        size: { width: 400, height: 600 },
                        positionH: {},
                        positionV: {},
                    },
                },
                'checklist-panel': {
                    drawingId: 'checklist-panel',
                    layoutType: 1,
                    docTransform: {
                        size: { width: 200, height: 120 },
                        positionH: {},
                        positionV: {},
                    },
                },
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result).toHaveLength(2);
        expect(result[0].skeDrawings.has('cover-background')).toBe(true);
        expect(result[0].skeDrawings.has('checklist-panel')).toBe(false);
        expect(result[1].skeDrawings.has('cover-background')).toBe(false);
        expect(result[1].skeDrawings.has('checklist-panel')).toBe(true);
    });

    it('DOCX golden e2e keeps every floating custom block on its side of a page break', () => {
        const firstPageIds = Array.from({ length: 15 }, (_, index) => `cover-${index + 1}`);
        const secondPageIds = Array.from({ length: 14 }, (_, index) => `content-${index + 1}`);
        const drawingIds = [...firstPageIds, ...secondPageIds];
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK.repeat(firstPageIds.length)}${DataStreamTreeTokenType.PAGE_BREAK}${DataStreamTreeTokenType.CUSTOM_BLOCK.repeat(secondPageIds.length)}`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: drawingIds.map((blockId, startIndex) => ({ startIndex: startIndex < firstPageIds.length ? startIndex : startIndex + 1, blockId })),
            },
            drawings: Object.fromEntries(
                drawingIds.map((drawingId, index) => [
                    drawingId,
                    {
                        drawingId,
                        layoutType: 1,
                        docTransform: {
                            size: { width: 100 + index, height: 40 + index },
                            positionH: { posOffset: 10 + index },
                            positionV: { posOffset: 20 + index },
                            angle: 0,
                        },
                    },
                ])
            ),
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result).toHaveLength(2);
        expect([...result[0].skeDrawings.keys()].sort()).toEqual([...firstPageIds].sort());
        expect([...result[1].skeDrawings.keys()].sort()).toEqual([...secondPageIds].sort());
    });

    it('keeps inline custom blocks after adjacent floating blocks before a page break', () => {
        const content = `Intro${DataStreamTreeTokenType.CUSTOM_BLOCK.repeat(6)}${DataStreamTreeTokenType.PAGE_BREAK}`;
        const drawingIds = ['float-left', 'float-right', 'inline-map-left', 'float-frame-left', 'inline-map-right', 'float-frame-right'];
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: drawingIds.map((blockId, index) => ({ startIndex: 5 + index, blockId })),
            },
            drawings: {
                'float-left': {
                    drawingId: 'float-left',
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    docTransform: {
                        size: { width: 80, height: 40 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 10 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 120 },
                    },
                },
                'float-right': {
                    drawingId: 'float-right',
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    docTransform: {
                        size: { width: 80, height: 40 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 180 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 120 },
                    },
                },
                'inline-map-left': {
                    drawingId: 'inline-map-left',
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: {},
                        positionV: {},
                        angle: 0,
                    },
                },
                'float-frame-left': {
                    drawingId: 'float-frame-left',
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 20 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 180 },
                    },
                },
                'inline-map-right': {
                    drawingId: 'inline-map-right',
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: {},
                        positionV: {},
                        angle: 0,
                    },
                },
                'float-frame-right': {
                    drawingId: 'float-frame-right',
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 170 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 180 },
                    },
                },
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);
        updateInlineDrawingCoordsAndBorder(ctx, result);

        const inlineMapLeft = result[0].skeDrawings.get('inline-map-left');
        const inlineMapRight = result[0].skeDrawings.get('inline-map-right');

        expect(inlineMapLeft).toMatchObject({ width: 120, height: 90 });
        expect(inlineMapRight).toMatchObject({ width: 120, height: 90 });
        expect(inlineMapRight?.lineTop).toBeGreaterThanOrEqual(inlineMapLeft?.lineTop ?? 0);
        if (inlineMapRight?.lineTop === inlineMapLeft?.lineTop) {
            expect(inlineMapRight?.aLeft).toBeGreaterThan(inlineMapLeft?.aLeft ?? 0);
        }
    });

    it('places an oversized inline custom block in the usable divide after a paragraph-relative wrap drawing', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [
                    { startIndex: 0, blockId: 'inline-photo' },
                    { startIndex: 1, blockId: 'left-wrap' },
                ],
            },
            drawings: {
                'inline-photo': {
                    drawingId: 'inline-photo',
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        size: { width: 120, height: 80 },
                        positionH: {},
                        positionV: {},
                        angle: 0,
                    },
                },
                'left-wrap': {
                    drawingId: 'left-wrap',
                    layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                    behindDoc: 1,
                    wrapText: WrapTextType.BOTH_SIDES,
                    docTransform: {
                        size: { width: 50, height: 180 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 1.25 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 1.25 },
                        angle: 0,
                    },
                },
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);
        updateInlineDrawingCoordsAndBorder(ctx, result);

        const inlinePhoto = result[0].skeDrawings.get('inline-photo');
        const leftWrap = result[0].skeDrawings.get('left-wrap');

        expect(inlinePhoto?.aLeft).toBeGreaterThanOrEqual((leftWrap?.aLeft ?? 0) + (leftWrap?.width ?? 0));
    });

    it('DOCX golden e2e keeps an inline drawing on the same page as an adjacent top-bottom floating drawing in the same paragraph', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                customBlocks: [
                    { startIndex: 0, blockId: 'floating-contract-page' },
                    { startIndex: 1, blockId: 'inline-contract-page' },
                ],
            },
            drawings: {
                'floating-contract-page': {
                    drawingId: 'floating-contract-page',
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    docTransform: {
                        size: { width: 160, height: 300 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 20 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 20 },
                        angle: 0,
                    },
                },
                'inline-contract-page': {
                    drawingId: 'inline-contract-page',
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        size: { width: 160, height: 300 },
                        positionH: {},
                        positionV: {},
                        angle: 0,
                    },
                },
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);
        updateInlineDrawingCoordsAndBorder(ctx, result);

        expect(result).toHaveLength(1);
        expect(result[0].skeDrawings.has('floating-contract-page')).toBe(true);
        expect(result[0].skeDrawings.has('inline-contract-page')).toBe(true);
        const floatingDrawing = result[0].skeDrawings.get('floating-contract-page')!;
        const inlineDrawing = result[0].skeDrawings.get('inline-contract-page')!;
        expect(inlineDrawing.aTop).toBeGreaterThanOrEqual(floatingDrawing.aTop + floatingDrawing.height);
    });

    it('keeps a trailing non-flow picture on its existing text line', () => {
        const content = `Heading${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                customBlocks: [{ startIndex: 7, blockId: 'decoration' }],
                paragraphs: [{ startIndex: content.length, paragraphStyle: { spaceAbove: { v: 24 }, spaceBelow: { v: 2 } } }],
            },
            drawings: {
                decoration: {
                    drawingId: 'decoration',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: BooleanNumber.TRUE,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = paragraphLines(result[0], paragraphNode.endIndex);

        expect(lines).toHaveLength(1);
        expect(lines[0].divides.flatMap((divide) => divide.glyphGroup).some((glyph) => glyph.drawingId === 'decoration')).toBe(true);
        expect(result[0].skeDrawings.has('decoration')).toBe(true);
    });

    it('does not move a zero-width wrap-none floating anchor to a new page at the page bottom', () => {
        const content = DataStreamTreeTokenType.CUSTOM_BLOCK;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'behind-picture' }],
            },
            drawings: {
                'behind-picture': {
                    drawingId: 'behind-picture',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: 1,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        const column = curPage.sections[0].columns[0];
        const previousLine = {
            lineHeight: 0,
            top: curPage.sections[0].height - 0.1,
            paragraphIndex: 0,
            lineIndex: 0,
            divides: [],
            parent: column,
        };
        column.lines.push(previousLine as any);
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result).toHaveLength(1);
        expect(result[0].skeDrawings.has('behind-picture')).toBe(true);
        expect(result[0].skeDrawings.get('behind-picture')).toMatchObject({
            width: 120,
            height: 90,
        });
        const lines = result[0].sections[0].columns[0].lines;
        expect(lines[lines.length - 1].lineHeight).toBe(0);
    });

    it('keeps consecutive zero-width wrap-none floating anchors on a non-flow line', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                customBlocks: [
                    { startIndex: 0, blockId: 'behind-picture-1' },
                    { startIndex: 1, blockId: 'behind-picture-2' },
                ],
            },
            drawings: {
                'behind-picture-1': {
                    drawingId: 'behind-picture-1',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: 1,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
                'behind-picture-2': {
                    drawingId: 'behind-picture-2',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: 1,
                    docTransform: {
                        size: { width: 80, height: 60 },
                        positionH: { posOffset: 40 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 20 },
                        angle: 0,
                    },
                },
            },
        });
        const [shapedText] = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const firstGlyph = shapedText.glyphs[0];
        const secondGlyph = { ...firstGlyph, drawingId: 'behind-picture-2' };
        const shapedTextList = [
            { ...shapedText, text: DataStreamTreeTokenType.CUSTOM_BLOCK, glyphs: [firstGlyph] },
            { ...shapedText, text: DataStreamTreeTokenType.CUSTOM_BLOCK, glyphs: [secondGlyph] },
        ];

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result).toHaveLength(1);
        expect(result[0].skeDrawings.has('behind-picture-1')).toBe(true);
        expect(result[0].skeDrawings.has('behind-picture-2')).toBe(true);
        expect(result[0].sections[0].columns[0].lines[0].lineHeight).toBe(0);
    });

    it('positions oversized behind-doc wrap-none anchors with negative Word offsets', () => {
        const content = DataStreamTreeTokenType.CUSTOM_BLOCK;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'cover-background' }],
            },
            drawings: {
                'cover-background': {
                    drawingId: 'cover-background',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: 1,
                    docTransform: {
                        size: { width: 1895.68, height: 1280.81 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: -603.2 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: -96.89 },
                        angle: 0,
                    },
                },
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result).toHaveLength(1);
        expect(result[0].skeDrawings.get('cover-background')).toMatchObject({
            width: 1895.68,
            height: 1280.81,
            aTop: expect.closeTo(-96.89, 2),
        });
    });

    it('positions page-relative full-page behind-doc anchors at the page origin', () => {
        const content = DataStreamTreeTokenType.CUSTOM_BLOCK;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'cover-background' }],
            },
            drawings: {
                'cover-background': {
                    drawingId: 'cover-background',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: 1,
                    docTransform: {
                        size: { width: 400, height: 600 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.CENTER },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, align: AlignTypeV.TOP },
                        angle: 0,
                    },
                },
            },
        });
        curPage.pageWidth = 400;
        curPage.pageHeight = 600;
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result).toHaveLength(1);
        expect(result[0].skeDrawings.get('cover-background')).toMatchObject({
            aLeft: -result[0].marginLeft,
            aTop: -result[0].marginTop,
            width: 400,
            height: 600,
        });
        expect(result[0].marginLeft + result[0].skeDrawings.get('cover-background')!.aLeft).toBe(0);
        expect(result[0].marginTop + result[0].skeDrawings.get('cover-background')!.aTop).toBe(0);
    });

    it('keeps DOCX manual line breaks in the same page instead of treating them as column breaks', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}PROGRAM${DataStreamTreeTokenType.COLUMN_BREAK}SECOND`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'cover-background' }],
            },
            drawings: {
                'cover-background': {
                    drawingId: 'cover-background',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: 1,
                    docTransform: {
                        size: { width: 400, height: 600 },
                        positionH: { posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        vi.stubGlobal('document', {
            createElement: () => ({
                getContext: () => ({
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText: (value: string) => ({
                        width: value.length * 8,
                        fontBoundingBoxAscent: 10,
                        fontBoundingBoxDescent: 4,
                        actualBoundingBoxAscent: 10,
                        actualBoundingBoxDescent: 4,
                    }),
                }),
            }),
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result).toHaveLength(1);
        const lines = result[0].sections[0].columns[0].lines;
        const textLines = lines.map((line) => line.divides
            .flatMap((divide) => divide.glyphGroup)
            .map((glyph) => glyph.content)
            .join(''));
        expect(textLines.findIndex((line) => line.includes('PROGRAM')))
            .not
            .toBe(textLines.findIndex((line) => line.includes('SECOND')));
        const renderedText = lines
            .flatMap((line) => line.divides)
            .flatMap((divide) => divide.glyphGroup)
            .map((glyph) => glyph.content)
            .join('');
        expect(renderedText).toContain('PROGRAM');
        expect(renderedText).toContain('SECOND');
    });

    it.each([1, 2, 3])('preserves the height of %s consecutive authored soft line breaks', (count) => {
        const content = `Before${DataStreamTreeTokenType.COLUMN_BREAK.repeat(count)}After`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const pages = lineBreaking(
            bed.ctx,
            bed.viewModel,
            shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig),
            bed.curPage,
            bed.paragraphNode,
            bed.sectionBreakConfig,
            null
        );
        expect(pages).toHaveLength(1);
        const lines = paragraphLines(pages[0], bed.paragraphNode.endIndex);
        expect(lines).toHaveLength(count + 1);
        expect(lines.every((line) => line.lineHeight > 0)).toBe(true);
        expect(lines[lines.length - 1].top).toBeCloseTo(lines[0].lineHeight * count);
        expect(lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup)).map((glyph) => glyph.raw).join(''))
            .toBe(bed.dataModel.getBody()!.dataStream);
        bed.viewModel.dispose();
    });

    it('treats marked DOCX column breaks as column breaks in traditional documents', () => {
        const content = `FIRST${DataStreamTreeTokenType.COLUMN_BREAK}SECOND`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                customRanges: [{
                    startIndex: 5,
                    endIndex: 5,
                    rangeId: 'docx-break-0',
                    rangeType: 5,
                    wholeEntity: true,
                    properties: { breakType: 'column' },
                }],
                sectionBreaks: [{ sectionId: 'section_fixture_1021', startIndex: content.length + 1, columnProperties: [
                    { width: 170, paddingEnd: 20 },
                    { width: 170, paddingEnd: 0 },
                ] }],
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        const firstColumnText = result[0].sections[0].columns[0].lines
            .flatMap((line) => line.divides)
            .flatMap((divide) => divide.glyphGroup)
            .map((glyph) => glyph.content)
            .join('');
        const secondColumnText = result[0].sections[0].columns[1].lines
            .flatMap((line) => line.divides)
            .flatMap((divide) => divide.glyphGroup)
            .map((glyph) => glyph.content)
            .join('');

        expect(firstColumnText).toContain('FIRST');
        expect(firstColumnText).not.toContain('SECOND');
        expect(secondColumnText).toContain('SECOND');
    });

    it('DOCX golden e2e wraps second-column text around a drawing anchored below a preceding section', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}FIRST${DataStreamTreeTokenType.COLUMN_BREAK}ments without duplicating content in the body`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'cross-column' }],
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'cross-column-wrap-paragraph',
                    paragraphStyle: { horizontalAlign: HorizontalAlign.JUSTIFIED },
                }],
                customRanges: [{
                    startIndex: 6,
                    endIndex: 6,
                    rangeId: 'cross-column-break',
                    rangeType: 5,
                    wholeEntity: true,
                    properties: { breakType: 'column' },
                }],
                sectionBreaks: [{
                    sectionId: 'section_fixture_cross_column_wrap',
                    startIndex: content.length + 1,
                    columnProperties: [
                        { width: 170, paddingEnd: 20 },
                        { width: 170, paddingEnd: 0 },
                    ],
                }],
            },
            drawings: {
                'cross-column': {
                    drawingId: 'cross-column',
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    wrapText: WrapTextType.BOTH_SIDES,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 8 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        size: { width: 100, height: 96 },
                    },
                },
            },
        });
        curPage.sections[0].top = 70;
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);
        const secondColumn = result[0].sections[0].columns[1];
        const textDivides = secondColumn.lines
            .flatMap((line) => line.divides)
            .filter((divide) => divide.glyphGroup.some((glyph) => glyph.content && glyph.content !== DataStreamTreeTokenType.PARAGRAPH));

        expect(result[0].skeDrawings.get('cross-column')).toMatchObject({ aLeft: 198, aTop: 70, width: 100 });
        expect(textDivides.length).toBeGreaterThan(0);
        expect(textDivides.every((divide) => divide.width > 8)).toBe(true);
        expect(textDivides.map((divide) => divide.glyphGroup.map((glyph) => glyph.content).join('')).join(''))
            .toContain('ments without duplicating content in the body');
    });

    it('relayouts an earlier column covered by a top-bottom drawing anchored in a later column', () => {
        const content = `LEFT${DataStreamTreeTokenType.COLUMN_BREAK}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                customBlocks: [{ startIndex: 5, blockId: 'cross-column-top-bottom' }],
                customRanges: [{
                    startIndex: 4,
                    endIndex: 4,
                    rangeId: 'cross-column-top-bottom-break',
                    rangeType: 5,
                    wholeEntity: true,
                    properties: { breakType: 'column' },
                }],
                sectionBreaks: [{
                    sectionId: 'section_fixture_cross_column_top_bottom',
                    startIndex: content.length + 1,
                    columnProperties: [
                        { width: 170, paddingEnd: 20 },
                        { width: 170, paddingEnd: 0 },
                    ],
                }],
            },
            drawings: {
                'cross-column-top-bottom': {
                    drawingId: 'cross-column-top-bottom',
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 20 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        size: { width: 100, height: 96 },
                    },
                },
            },
        });
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        expect(ctx.isDirty).toBe(true);
        expect(ctx.layoutStartPointer['']).toBe(paragraphNode.endIndex);
    });

    it.each([false, true])('starts normal text after a zero-width floating anchor, retaining border clearance (%s)', (bordered) => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}Hello`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'behind-picture' }],
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'floating-anchor',
                    paragraphStyle: bordered
                        ? {
                            borderTop: { color: { rgb: '#000000' }, width: 2, padding: 3 },
                            borderBottom: { color: { rgb: '#000000' }, width: 2, padding: 3 },
                        }
                        : {},
                }],
            },
            drawings: {
                'behind-picture': {
                    drawingId: 'behind-picture',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: 1,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        vi.stubGlobal('document', {
            createElement: () => ({
                getContext: () => ({
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText: (value: string) => ({
                        width: value.length * 8,
                        fontBoundingBoxAscent: 10,
                        fontBoundingBoxDescent: 4,
                        actualBoundingBoxAscent: 10,
                        actualBoundingBoxDescent: 4,
                    }),
                }),
            }),
        });
        const shapedTexts = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const allGlyphs = shapedTexts.flatMap(({ glyphs }) => glyphs);
        const anchorGlyph = allGlyphs.find((glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK)!;
        const textGlyphs = allGlyphs
            .filter((glyph) => glyph.streamType !== DataStreamTreeTokenType.CUSTOM_BLOCK)
            .map((glyph) => ({
                ...glyph,
                width: glyph.content === 'H' || glyph.content === 'e' || glyph.content === 'l' || glyph.content === 'o' ? 8 : glyph.width,
                bBox: glyph.content === 'H' || glyph.content === 'e' || glyph.content === 'l' || glyph.content === 'o'
                    ? { ...glyph.bBox, ba: 10, bd: 4 }
                    : glyph.bBox,
            }));
        const shapedText = shapedTexts[0];
        const shapedTextList = [
            { ...shapedText, text: DataStreamTreeTokenType.CUSTOM_BLOCK, glyphs: [anchorGlyph] },
            { ...shapedText, text: 'Hello', glyphs: textGlyphs },
        ];

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        const lines = result[0].sections[0].columns[0].lines;
        expect(result).toHaveLength(1);
        expect(result[0].skeDrawings.has('behind-picture')).toBe(true);
        expect(lines[0].lineHeight).toBe(0);
        expect(lines[0].divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.drawingId))).toContain('behind-picture');
        expect(lines[1].lineHeight).toBeGreaterThan(0);
        expect(lines[0].borderTopSpace ?? 0).toBe(0);
        expect(lines[1].borderTopSpace ?? 0).toBe(bordered ? 5 : 0);
        expect(lines[1].borderBottomSpace ?? 0).toBe(bordered ? 5 : 0);
        expect(lines[1].divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)).join('')).toContain('Hello');
    });

    it('positions DOCX column-relative floating anchors from the paragraph indent origin', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}Body`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                marginLeft: 0,
            },
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'left-picture' }],
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'indented',
                    paragraphStyle: {
                        indentStart: { v: 737 },
                    },
                }],
            },
            drawings: {
                'left-picture': {
                    drawingId: 'left-picture',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: 1,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: -616 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        const shapedTexts = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTexts, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result[0].skeDrawings.get('left-picture')).toMatchObject({
            aLeft: 121,
        });
    });

    it('DOCX golden e2e positions DOCX floating anchors in empty paragraphs from the following text paragraph indent origin', () => {
        const floatingParagraph = DataStreamTreeTokenType.CUSTOM_BLOCK;
        const bodyParagraph = 'Body';
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed([floatingParagraph, bodyParagraph], {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                marginLeft: 0,
            },
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'left-textbox' }],
                paragraphs: [
                    {
                        startIndex: floatingParagraph.length,
                        paragraphId: 'floating-anchor',
                    },
                    {
                        startIndex: floatingParagraph.length + 1 + bodyParagraph.length,
                        paragraphId: 'indented-body',
                        paragraphStyle: {
                            indentStart: { v: 737 },
                        },
                    },
                ],
            },
            drawings: {
                'left-textbox': {
                    drawingId: 'left-textbox',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: 1,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: -616 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        curPage.sections[0].columns[0].left = 113;
        const paragraphNode = sectionNode.children.find((node) => node.blocks?.includes(1)) ?? sectionNode.children[0];
        const shapedTexts = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTexts, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result[0].skeDrawings.get('left-textbox')).toMatchObject({
            aLeft: 121,
        });
    });

    it('positions DOCX positive column-relative floating anchors from the following text paragraph indent origin', () => {
        const floatingParagraph = DataStreamTreeTokenType.CUSTOM_BLOCK;
        const bodyParagraph = 'Body';
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed([floatingParagraph, bodyParagraph], {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                marginLeft: 0,
            },
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'scroll-picture' }],
                paragraphs: [
                    {
                        startIndex: floatingParagraph.length,
                        paragraphId: 'floating-anchor',
                    },
                    {
                        startIndex: floatingParagraph.length + 1 + bodyParagraph.length,
                        paragraphId: 'indented-body',
                        paragraphStyle: {
                            indentStart: { v: 737 },
                        },
                    },
                ],
            },
            drawings: {
                'scroll-picture': {
                    drawingId: 'scroll-picture',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: 1,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 33 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        curPage.sections[0].columns[0].left = 113;
        const paragraphNode = sectionNode.children.find((node) => node.blocks?.includes(1)) ?? sectionNode.children[0];
        const shapedTexts = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTexts, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result[0].skeDrawings.get('scroll-picture')).toMatchObject({
            aLeft: 770,
        });
    });

    it('subtracts page margin from DOCX paragraph-origin column anchors stored in the skeleton', () => {
        const floatingParagraph = DataStreamTreeTokenType.CUSTOM_BLOCK;
        const bodyParagraph = 'Body';
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed([floatingParagraph, bodyParagraph], {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                marginLeft: 113,
            },
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'scroll-picture' }],
                paragraphs: [
                    {
                        startIndex: floatingParagraph.length,
                        paragraphId: 'floating-anchor',
                    },
                    {
                        startIndex: floatingParagraph.length + 1 + bodyParagraph.length,
                        paragraphId: 'indented-body',
                        paragraphStyle: {
                            indentStart: { v: 737 },
                        },
                    },
                ],
            },
            drawings: {
                'scroll-picture': {
                    drawingId: 'scroll-picture',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: 1,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 33 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        const paragraphNode = sectionNode.children.find((node) => node.blocks?.includes(1)) ?? sectionNode.children[0];
        const shapedTexts = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTexts, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result[0].skeDrawings.get('scroll-picture')).toMatchObject({
            aLeft: 657,
        });
    });

    it('does not borrow a distant following paragraph indent for DOCX column anchors', () => {
        const floatingParagraph = DataStreamTreeTokenType.CUSTOM_BLOCK;
        const bodyParagraph = 'Body';
        const signatureParagraph = 'Signature';
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed([floatingParagraph, bodyParagraph, signatureParagraph], {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                marginLeft: 113,
            },
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'cover-picture' }],
                paragraphs: [
                    {
                        startIndex: floatingParagraph.length,
                        paragraphId: 'floating-anchor',
                    },
                    {
                        startIndex: floatingParagraph.length + 1 + bodyParagraph.length,
                        paragraphId: 'body',
                    },
                    {
                        startIndex: floatingParagraph.length + 1 + bodyParagraph.length + 1 + signatureParagraph.length,
                        paragraphId: 'signature',
                        paragraphStyle: {
                            indentStart: { v: 330.4 },
                        },
                    },
                ],
            },
            drawings: {
                'cover-picture': {
                    drawingId: 'cover-picture',
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    behindDoc: 0,
                    docTransform: {
                        size: { width: 795, height: 382 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: -75.6 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        const paragraphNode = sectionNode.children.find((node) => node.blocks?.includes(0)) ?? sectionNode.children[0];
        const shapedTexts = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTexts, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result[0].skeDrawings.get('cover-picture')).toMatchObject({
            aLeft: -75.6,
        });
    });

    it('keeps DOCX leading floating anchors in text paragraphs on their own column origin', () => {
        const floatingParagraph = `${DataStreamTreeTokenType.CUSTOM_BLOCK}Body`;
        const indentedContinuation = 'Continuation';
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed([floatingParagraph, indentedContinuation], {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'left-picture' }],
                paragraphs: [
                    {
                        startIndex: floatingParagraph.length,
                        paragraphId: 'floating-with-text-anchor',
                    },
                    {
                        startIndex: floatingParagraph.length + 1 + indentedContinuation.length,
                        paragraphId: 'indented-continuation',
                        paragraphStyle: {
                            indentStart: { v: 737 },
                        },
                    },
                ],
            },
            drawings: {
                'left-picture': {
                    drawingId: 'left-picture',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: 1,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: -616 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        const paragraphNode = sectionNode.children[0];
        const shapedTexts = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTexts, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result[0].skeDrawings.get('left-picture')).toMatchObject({
            aLeft: -616,
        });
    });

    it('starts normal text on a new flow line when the zero-width floating anchor line has paragraph terminators', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}Hello`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'behind-picture' }],
            },
            drawings: {
                'behind-picture': {
                    drawingId: 'behind-picture',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: 1,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        const shapedTexts = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const allGlyphs = shapedTexts.flatMap(({ glyphs }) => glyphs);
        const anchorGlyph = allGlyphs.find((glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK)!;
        const terminatorGlyphs = allGlyphs.filter((glyph) =>
            glyph.streamType === DataStreamTreeTokenType.PARAGRAPH ||
            glyph.streamType === DataStreamTreeTokenType.SECTION_BREAK
        ).map((glyph) => ({
            ...glyph,
            // These are synthetic terminators moved before Hello, not the authored
            // paragraph mark after Hello; only the latter carries paragraph height.
            bBox: { ...glyph.bBox, ba: 0, bd: 0, normalLineHeight: 0 },
        }));
        const textGlyphs = allGlyphs
            .filter((glyph) => glyph.streamType !== DataStreamTreeTokenType.CUSTOM_BLOCK)
            .filter((glyph) => glyph.streamType !== DataStreamTreeTokenType.PARAGRAPH)
            .filter((glyph) => glyph.streamType !== DataStreamTreeTokenType.SECTION_BREAK)
            .map((glyph) => ({
                ...glyph,
                width: 8,
                bBox: { ...glyph.bBox, ba: 10, bd: 4 },
            }));
        const shapedText = shapedTexts[0];
        const shapedTextList = [
            { ...shapedText, text: DataStreamTreeTokenType.CUSTOM_BLOCK, glyphs: [anchorGlyph, ...terminatorGlyphs] },
            { ...shapedText, text: 'Hello', glyphs: textGlyphs },
        ];

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        const lines = result[0].sections[0].columns[0].lines;
        expect(result).toHaveLength(1);
        expect(lines[0].lineHeight).toBe(0);
        expect(lines[0].divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.drawingId))).toContain('behind-picture');
        expect(lines[1].lineHeight).toBeGreaterThan(0);
        expect(lines[1].divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)).join('')).toContain('Hello');
    });

    it('applies callout outer spacing as a temporary layout style without mutating the paragraph model', () => {
        const ctx = createContext();
        const paragraphStyle = { indentStart: { v: 60 }, indentEnd: { v: 20 } };
        const paragraph = {
            startIndex: 2,
            paragraphStyle,
        };
        const body = {
            paragraphs: [paragraph],
            blockRanges: [{
                blockId: 'callout-1',
                blockType: DocumentBlockRangeType.CALLOUT,
                startIndex: 0,
                endIndex: 6,
            }],
        };
        const viewModel = {
            getParagraph: vi.fn(() => paragraph),
            getBody: vi.fn(() => body),
            getCustomBlock: vi.fn(() => null),
        } as any;

        lineBreaking(
            ctx,
            viewModel,
            [],
            {
                segmentId: 'segment-1',
                pageNumber: 1,
            } as any,
            {
                endIndex: 5,
                startIndex: 2,
                blocks: [],
                children: [],
            } as any,
            {
                lists: [],
                localeService: {} as any,
                drawings: {},
            } as any,
            null
        );

        expect(ctx.paragraphConfigCache.get('segment-1')?.get(5)?.paragraphStyle).toEqual({
            indentStart: { v: 60 },
            indentEnd: { v: 20 },
            lineSpacing: 1.5,
            spaceAbove: { v: 34 },
            spaceBelow: { v: 34 },
        });
        expect(paragraphStyle).toEqual({ indentStart: { v: 60 }, indentEnd: { v: 20 } });
    });

    it('removes bottom outer spacing between adjacent layout block ranges', () => {
        const ctx = createContext();
        const firstCalloutParagraph = {
            startIndex: 1,
            paragraphStyle: {},
        };
        const secondCalloutParagraph = {
            startIndex: 4,
            paragraphStyle: {},
        };
        const body = {
            paragraphs: [firstCalloutParagraph, secondCalloutParagraph],
            blockRanges: [
                {
                    blockId: 'callout-1',
                    blockType: DocumentBlockRangeType.CALLOUT,
                    startIndex: 0,
                    endIndex: 2,
                },
                {
                    blockId: 'quote-1',
                    blockType: DocumentBlockRangeType.QUOTE,
                    startIndex: 3,
                    endIndex: 5,
                },
            ],
        };
        const viewModel = {
            getParagraph: vi.fn(() => firstCalloutParagraph),
            getBody: vi.fn(() => body),
            getCustomBlock: vi.fn(() => null),
        } as any;

        lineBreaking(
            ctx,
            viewModel,
            [],
            {
                segmentId: 'segment-1',
                pageNumber: 1,
            } as any,
            {
                endIndex: 1,
                startIndex: 0,
                blocks: [],
                children: [],
            } as any,
            {
                lists: [],
                localeService: {} as any,
                drawings: {},
            } as any,
            null
        );

        expect(ctx.paragraphConfigCache.get('segment-1')?.get(1)?.paragraphStyle).toEqual({
            lineSpacing: 1.5,
            spaceAbove: { v: 34 },
        });
    });

    it('applies quote outer spacing with the same temporary layout rule', () => {
        const ctx = createContext();
        const firstParagraphStyle = { indentStart: { v: 22 } };
        const lastParagraphStyle = { indentStart: { v: 22 } };
        const firstParagraph = {
            startIndex: 2,
            paragraphStyle: firstParagraphStyle,
        };
        const lastParagraph = {
            startIndex: 4,
            paragraphStyle: lastParagraphStyle,
        };
        const body = {
            paragraphs: [firstParagraph, lastParagraph],
            blockRanges: [{
                blockId: 'quote-1',
                blockType: DocumentBlockRangeType.QUOTE,
                startIndex: 0,
                endIndex: 6,
            }],
        };
        const viewModel = {
            getParagraph: vi.fn(() => firstParagraph),
            getBody: vi.fn(() => body),
            getCustomBlock: vi.fn(() => null),
        } as any;

        lineBreaking(
            ctx,
            viewModel,
            [],
            {
                segmentId: 'segment-1',
                pageNumber: 1,
            } as any,
            {
                endIndex: 2,
                startIndex: 0,
                blocks: [],
                children: [],
            } as any,
            {
                lists: [],
                localeService: {} as any,
                drawings: {},
            } as any,
            null
        );

        expect(ctx.paragraphConfigCache.get('segment-1')?.get(2)?.paragraphStyle).toEqual({
            indentStart: { v: 22 },
            lineSpacing: 1.5,
            spaceAbove: { v: 24 },
        });
        expect(firstParagraphStyle).toEqual({ indentStart: { v: 22 } });
    });

    it('applies code outer spacing with the same temporary layout rule', () => {
        const ctx = createContext();
        const paragraphStyle = { indentStart: { v: 20 }, indentEnd: { v: 20 } };
        const paragraph = {
            startIndex: 2,
            paragraphStyle,
        };
        const body = {
            paragraphs: [paragraph],
            blockRanges: [{
                blockId: 'code-1',
                blockType: DocumentBlockRangeType.CODE,
                startIndex: 0,
                endIndex: 6,
            }],
        };
        const viewModel = {
            getParagraph: vi.fn(() => paragraph),
            getBody: vi.fn(() => body),
            getCustomBlock: vi.fn(() => null),
        } as any;

        lineBreaking(
            ctx,
            viewModel,
            [],
            {
                segmentId: 'segment-1',
                pageNumber: 1,
            } as any,
            {
                endIndex: 5,
                startIndex: 2,
                blocks: [],
                children: [],
            } as any,
            {
                lists: [],
                localeService: {} as any,
                drawings: {},
            } as any,
            null
        );

        expect(ctx.paragraphConfigCache.get('segment-1')?.get(5)?.paragraphStyle).toEqual({
            indentStart: { v: 20 },
            indentEnd: { v: 20 },
            lineSpacing: 1.5,
            spaceAbove: { v: 32 },
            spaceBelow: { v: 32 },
        });
        expect(paragraphStyle).toEqual({ indentStart: { v: 20 }, indentEnd: { v: 20 } });
    });

    it('applies comfortable default spacing to normal paragraphs as layout-only style', () => {
        const ctx = createContext();
        const paragraphStyle = {};
        const paragraph = {
            startIndex: 3,
            paragraphStyle,
        };
        const viewModel = {
            getParagraph: vi.fn(() => paragraph),
            getBody: vi.fn(() => ({
                paragraphs: [paragraph],
            })),
            getSnapshot: vi.fn(() => ({
                documentStyle: {
                    documentFlavor: DocumentFlavor.MODERN,
                },
            })),
            getCustomBlock: vi.fn(() => null),
        } as any;

        lineBreaking(
            ctx,
            viewModel,
            [],
            {
                segmentId: 'segment-1',
                pageNumber: 1,
            } as any,
            {
                endIndex: 3,
                startIndex: 0,
                blocks: [],
                children: [],
            } as any,
            {
                lists: [],
                localeService: {} as any,
                drawings: {},
            } as any,
            null
        );

        expect(ctx.paragraphConfigCache.get('segment-1')?.get(3)?.paragraphStyle).toEqual({
            spaceAbove: { v: 0 },
            lineSpacing: 1.5,
            spaceBelow: { v: 12 },
        });
        expect(ctx.paragraphConfigCache.get('segment-1')?.get(3)?.useWordStyleLineHeight).toBe(true);
        expect(paragraphStyle).toEqual({});
    });

    it('keeps embedded sheet cell documents on their explicit paragraph style only', () => {
        const ctx = createContext();
        const paragraphStyle = {};
        const paragraph = {
            startIndex: 3,
            paragraphStyle,
        };
        const viewModel = {
            getParagraph: vi.fn(() => paragraph),
            getBody: vi.fn(() => ({
                paragraphs: [paragraph],
            })),
            getSnapshot: vi.fn(() => ({
                documentStyle: {
                    documentFlavor: DocumentFlavor.UNSPECIFIED,
                },
            })),
            getCustomBlock: vi.fn(() => null),
        } as any;

        lineBreaking(
            ctx,
            viewModel,
            [],
            {
                segmentId: 'segment-1',
                pageNumber: 1,
            } as any,
            {
                endIndex: 3,
                startIndex: 0,
                blocks: [],
                children: [],
            } as any,
            {
                lists: [],
                localeService: {} as any,
                drawings: {},
            } as any,
            null
        );

        expect(ctx.paragraphConfigCache.get('segment-1')?.get(3)?.paragraphStyle).toEqual({});
        expect(ctx.paragraphConfigCache.get('segment-1')?.get(3)?.useWordStyleLineHeight).toBe(false);
        expect(paragraphStyle).toEqual({});
    });

    it('keeps traditional documents on explicit paragraph spacing while using Word line height', () => {
        const ctx = createContext();
        const paragraphStyle = {};
        const paragraph = {
            startIndex: 3,
            paragraphStyle,
        };
        const viewModel = {
            getParagraph: vi.fn(() => paragraph),
            getBody: vi.fn(() => ({
                paragraphs: [paragraph],
            })),
            getSnapshot: vi.fn(() => ({
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                },
            })),
            getCustomBlock: vi.fn(() => null),
        } as any;

        lineBreaking(
            ctx,
            viewModel,
            [],
            {
                segmentId: 'segment-1',
                pageNumber: 1,
            } as any,
            {
                endIndex: 3,
                startIndex: 0,
                blocks: [],
                children: [],
            } as any,
            {
                lists: [],
                localeService: {} as any,
                drawings: {},
            } as any,
            null
        );

        expect(ctx.paragraphConfigCache.get('segment-1')?.get(3)?.paragraphStyle).toEqual({
            widowControl: BooleanNumber.TRUE,
        });
        expect(ctx.paragraphConfigCache.get('segment-1')?.get(3)?.useWordStyleLineHeight).toBe(true);
        expect(paragraphStyle).toEqual({});
    });

    it('keeps embedded sheet rich text documents without a flavor on their explicit paragraph style only', () => {
        const ctx = createContext();
        const paragraphStyle = {};
        const paragraph = {
            startIndex: 3,
            paragraphStyle,
        };
        const viewModel = {
            getParagraph: vi.fn(() => paragraph),
            getBody: vi.fn(() => ({
                paragraphs: [paragraph],
            })),
            getSnapshot: vi.fn(() => ({
                documentStyle: {},
            })),
            getCustomBlock: vi.fn(() => null),
        } as any;

        lineBreaking(
            ctx,
            viewModel,
            [],
            {
                segmentId: 'segment-1',
                pageNumber: 1,
            } as any,
            {
                endIndex: 3,
                startIndex: 0,
                blocks: [],
                children: [],
            } as any,
            {
                lists: [],
                localeService: {} as any,
                drawings: {},
            } as any,
            null
        );

        expect(ctx.paragraphConfigCache.get('segment-1')?.get(3)?.paragraphStyle).toEqual({});
        expect(ctx.paragraphConfigCache.get('segment-1')?.get(3)?.useWordStyleLineHeight).toBe(false);
        expect(paragraphStyle).toEqual({});
    });

    it('keeps multiple measured top-bottom custom blocks in document-flow order', () => {
        const heights: Record<string, number> = {
            b1: 19004,
            b2: 5156,
            b3: 405,
        };
        setDocsCustomBlockRenderViewportProvider((_unitId, blockId, input) => {
            const height = heights[blockId];
            if (height == null) {
                return null;
            }

            return {
                contentHeight: height,
                contentWidth: input.fallbackWidth,
                height,
                viewportHeight: Math.min(height, 1123),
                width: input.fallbackWidth,
            };
        });

        const contents = ['Embed host document', 'Inserted line above block', DataStreamTreeTokenType.CUSTOM_BLOCK, DataStreamTreeTokenType.CUSTOM_BLOCK, DataStreamTreeTokenType.CUSTOM_BLOCK];
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed(contents, {
            body: {
                customBlocks: [
                    { startIndex: 46, blockId: 'b1' },
                    { startIndex: 48, blockId: 'b2' },
                    { startIndex: 50, blockId: 'b3' },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.MODERN,
                pageSize: { width: 1200, height: Number.POSITIVE_INFINITY },
            },
            drawings: {
                b1: createTopBottomDrawing('b1', 960, 480),
                b2: createTopBottomDrawing('b2', 960, 480),
                b3: createTopBottomDrawing('b3', 720, 405),
            },
        });

        let pages = [curPage];
        for (const paragraph of sectionNode.children) {
            const shapedTextList = shaping(ctx, paragraph.content!, viewModel, paragraph, sectionBreakConfig);
            pages = lineBreaking(ctx, viewModel, shapedTextList, pages[pages.length - 1], paragraph, sectionBreakConfig, null);
        }

        const page = pages[0];
        const sheet = page.skeDrawings.get('b1')!;
        const base = page.skeDrawings.get('b2')!;
        const slide = page.skeDrawings.get('b3')!;

        expect(sheet.height).toBe(19004);
        expect(base.height).toBe(5156);
        expect(slide.height).toBe(405);
        expectDrawingInDocumentFlowOrder(pages, ['b1', 'b2', 'b3']);
    });

    it('keeps consecutive measured top-bottom custom blocks in document-flow order on finite pages', () => {
        const heights: Record<string, number> = {
            b1: 19004,
            b2: 5156,
            b3: 405,
        };
        setDocsCustomBlockRenderViewportProvider((_unitId, blockId, input) => {
            const height = heights[blockId];
            if (height == null) {
                return null;
            }

            return {
                contentHeight: height,
                contentWidth: input.fallbackWidth,
                height,
                viewportHeight: Math.min(height, 923),
                width: input.fallbackWidth,
            };
        });

        const contents = ['Embed host document', DataStreamTreeTokenType.CUSTOM_BLOCK, DataStreamTreeTokenType.CUSTOM_BLOCK, DataStreamTreeTokenType.CUSTOM_BLOCK];
        const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed(contents, {
            body: {
                customBlocks: [
                    { startIndex: 20, blockId: 'b1' },
                    { startIndex: 22, blockId: 'b2' },
                    { startIndex: 24, blockId: 'b3' },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.MODERN,
                pageSize: { width: 1200, height: 960 },
            },
            drawings: {
                b1: createTopBottomDrawing('b1', 960, 480),
                b2: createTopBottomDrawing('b2', 960, 480),
                b3: createTopBottomDrawing('b3', 720, 405),
            },
        });

        let pages = [curPage];
        for (const paragraph of sectionNode.children) {
            const shapedTextList = shaping(ctx, paragraph.content!, viewModel, paragraph, sectionBreakConfig);
            pages = lineBreaking(ctx, viewModel, shapedTextList, pages[pages.length - 1], paragraph, sectionBreakConfig, null);
        }

        const drawings = pages.flatMap((page) => [...page.skeDrawings.values()]);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        const sheet = drawings.find((drawing) => drawing.drawingId === 'b1')!;
        const base = drawings.find((drawing) => drawing.drawingId === 'b2')!;
        const slide = drawings.find((drawing) => drawing.drawingId === 'b3')!;
        const slideLine = lines.find((line) => line.divides.some((divide) => divide.glyphGroup.some((glyph) => glyph.drawingId === 'b3')))!;

        expect(sheet.height).toBe(19004);
        expect(base.height).toBe(5156);
        expect(slide.height).toBe(405);
        expect(slide.aTop).toBeGreaterThanOrEqual(slideLine.top);
        expectDrawingInDocumentFlowOrder(pages, ['b1', 'b2', 'b3']);
    });

    it('does not collapse adjacent top-bottom custom blocks in the same paragraph', () => {
        const heights: Record<string, number> = {
            b1: 300,
            b2: 200,
            b3: 100,
        };
        setDocsCustomBlockRenderViewportProvider((_unitId, blockId, input) => {
            const height = heights[blockId];
            if (height == null) {
                return null;
            }

            return {
                contentHeight: height,
                contentWidth: input.fallbackWidth,
                height,
                viewportHeight: height,
                width: input.fallbackWidth,
            };
        });

        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(
            `${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.CUSTOM_BLOCK}`,
            {
                body: {
                    customBlocks: [
                        { startIndex: 0, blockId: 'b1' },
                        { startIndex: 1, blockId: 'b2' },
                        { startIndex: 2, blockId: 'b3' },
                    ],
                },
                documentStyle: {
                    documentFlavor: DocumentFlavor.MODERN,
                    pageSize: { width: 1200, height: Number.POSITIVE_INFINITY },
                },
                drawings: {
                    b1: createTopBottomDrawing('b1', 960, 480),
                    b2: createTopBottomDrawing('b2', 960, 480),
                    b3: createTopBottomDrawing('b3', 720, 405),
                },
            }
        );
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        const sheet = curPage.skeDrawings.get('b1')!;
        const base = curPage.skeDrawings.get('b2')!;
        const slide = curPage.skeDrawings.get('b3')!;

        expect(sheet.height).toBe(300);
        expect(base.aTop).toBeGreaterThanOrEqual(sheet.aTop + sheet.height);
        expect(slide.aTop).toBeGreaterThanOrEqual(base.aTop + base.height);
    });

    it('overwrites stale measured top-bottom drawing positions during relayout', () => {
        const heights: Record<string, number> = {
            b1: 19004,
            b2: 5156,
            b3: 405,
        };
        setDocsCustomBlockRenderViewportProvider((_unitId, blockId, input) => {
            const height = heights[blockId];
            if (height == null) {
                return null;
            }

            return {
                contentHeight: height,
                contentWidth: input.fallbackWidth,
                height,
                viewportHeight: Math.min(height, 923),
                width: input.fallbackWidth,
            };
        });

        const contents = ['Embed host document', DataStreamTreeTokenType.CUSTOM_BLOCK, DataStreamTreeTokenType.CUSTOM_BLOCK, DataStreamTreeTokenType.CUSTOM_BLOCK];
        const { dataModel, viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed(contents, {
            body: {
                customBlocks: [
                    { startIndex: 20, blockId: 'b1' },
                    { startIndex: 22, blockId: 'b2' },
                    { startIndex: 24, blockId: 'b3' },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.MODERN,
                pageSize: { width: 1200, height: 960 },
            },
            drawings: {
                b1: createTopBottomDrawing('b1', 960, 480),
                b2: createTopBottomDrawing('b2', 960, 480),
                b3: createTopBottomDrawing('b3', 720, 405),
            },
        });
        const originDrawings = dataModel.getSnapshot().drawings!;
        curPage.skeDrawings.set('b1', createStaleTopBottomSkeleton('b1', originDrawings.b1, 19040, 19004));
        curPage.skeDrawings.set('b2', createStaleTopBottomSkeleton('b2', originDrawings.b2, 5204, 5156));
        curPage.skeDrawings.set('b3', createStaleTopBottomSkeleton('b3', originDrawings.b3, 465, 405));

        let pages = [curPage];
        for (const paragraph of sectionNode.children) {
            const shapedTextList = shaping(ctx, paragraph.content!, viewModel, paragraph, sectionBreakConfig);
            pages = lineBreaking(ctx, viewModel, shapedTextList, pages[pages.length - 1], paragraph, sectionBreakConfig, null);
        }

        const drawings = pages.flatMap((page) => [...page.skeDrawings.values()]);
        const sheet = drawings.find((drawing) => drawing.drawingId === 'b1')!;
        const base = drawings.find((drawing) => drawing.drawingId === 'b2')!;
        const slide = drawings.find((drawing) => drawing.drawingId === 'b3')!;

        expect(sheet.height).toBe(19004);
        expect(base.height).toBe(5156);
        expect(slide.height).toBe(405);
        expect(sheet.aTop).not.toBe(19040);
        expect(base.aTop).not.toBe(5204);
        expect(slide.aTop).not.toBe(465);
        expectDrawingInDocumentFlowOrder(pages, ['b1', 'b2', 'b3']);
    });

    it('moves measured top-bottom custom block with preceding document-flow content', () => {
        setDocsCustomBlockRenderViewportProvider((_unitId, blockId, input) => {
            if (blockId !== 'b1') {
                return null;
            }

            return {
                contentHeight: 640,
                contentWidth: input.fallbackWidth,
                height: 640,
                viewportHeight: 640,
                width: input.fallbackWidth,
            };
        });

        const layoutBlockTop = (contents: string[], blockParagraphIndex: number) => {
            const startIndex = contents
                .slice(0, blockParagraphIndex)
                .reduce((index, content) => index + content.length + 1, 0);
            const { viewModel, ctx, sectionNode, sectionBreakConfig, curPage } = createSectionLayoutTestBed(contents, {
                body: {
                    customBlocks: [{ startIndex, blockId: 'b1' }],
                },
                documentStyle: {
                    documentFlavor: DocumentFlavor.MODERN,
                    pageSize: { width: 1200, height: Number.POSITIVE_INFINITY },
                },
                drawings: {
                    b1: createTopBottomDrawing('b1', 960, 480),
                },
            });

            let pages = [curPage];
            for (const paragraph of sectionNode.children) {
                const shapedTextList = shaping(ctx, paragraph.content!, viewModel, paragraph, sectionBreakConfig);
                pages = lineBreaking(ctx, viewModel, shapedTextList, pages[pages.length - 1], paragraph, sectionBreakConfig, null);
            }

            return pages[0].skeDrawings.get('b1')!.aTop;
        };

        const originalTop = layoutBlockTop(['Embed host document', DataStreamTreeTokenType.CUSTOM_BLOCK], 1);
        const shiftedTop = layoutBlockTop(['Embed host document', 'Inserted paragraph before block', DataStreamTreeTokenType.CUSTOM_BLOCK], 2);

        expect(shiftedTop).toBeGreaterThan(originalTop);
    });
});

function createTopBottomDrawing(drawingId: string, width: number, height: number) {
    return {
        drawingId,
        layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
        docTransform: {
            angle: 0,
            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
            size: { width, height },
        },
    };
}

function expectDrawingInDocumentFlowOrder(pages: IDocumentSkeletonPage[], drawingIds: string[]) {
    const positions = drawingIds.map((drawingId) => getDrawingLinePosition(pages, drawingId));

    for (let i = 1; i < positions.length; i++) {
        expect(compareDocumentFlowPosition(positions[i - 1], positions[i])).toBeLessThan(0);
    }
}

function getDrawingLinePosition(pages: IDocumentSkeletonPage[], drawingId: string) {
    for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
        const page = pages[pageIndex];
        for (let sectionIndex = 0; sectionIndex < page.sections.length; sectionIndex++) {
            const section = page.sections[sectionIndex];
            for (let columnIndex = 0; columnIndex < section.columns.length; columnIndex++) {
                const column = section.columns[columnIndex];
                for (let lineIndex = 0; lineIndex < column.lines.length; lineIndex++) {
                    const line = column.lines[lineIndex];
                    for (let divideIndex = 0; divideIndex < line.divides.length; divideIndex++) {
                        const divide = line.divides[divideIndex];
                        const glyphIndex = divide.glyphGroup.findIndex((glyph) => glyph.drawingId === drawingId);
                        if (glyphIndex > -1) {
                            return { columnIndex, divideIndex, glyphIndex, lineIndex, pageIndex, sectionIndex };
                        }
                    }
                }
            }
        }
    }

    throw new Error(`Missing custom block glyph for drawing "${drawingId}"`);
}

function compareDocumentFlowPosition(
    a: ReturnType<typeof getDrawingLinePosition>,
    b: ReturnType<typeof getDrawingLinePosition>
) {
    return (
        a.pageIndex - b.pageIndex ||
        a.sectionIndex - b.sectionIndex ||
        a.columnIndex - b.columnIndex ||
        a.lineIndex - b.lineIndex ||
        a.divideIndex - b.divideIndex ||
        a.glyphIndex - b.glyphIndex
    );
}

function createStaleTopBottomSkeleton(drawingId: string, drawingOrigin: unknown, aTop: number, height: number) {
    return {
        aLeft: 0,
        aTop,
        angle: 0,
        blockAnchorTop: aTop,
        columnLeft: 0,
        customBlockRenderViewport: { height, viewportHeight: Math.min(height, 923) },
        drawingId,
        drawingOrigin,
        height,
        initialState: true,
        isPageBreak: false,
        lineHeight: 0,
        lineTop: aTop,
        width: 960,
    } as never;
}

describe('document paragraph numbering', () => {
    it('counts inherited style numbering, partial overrides and explicit suppression in both document flavors', () => {
        for (const documentFlavor of [DocumentFlavor.MODERN, DocumentFlavor.TRADITIONAL]) {
            const data: IDocumentData = {
                id: 'inherited-numbering',
                documentStyle: { documentFlavor },
                styles: {
                    base: { name: 'Base', type: DocStyleType.paragraph, bullet: { listId: 'instance' } },
                    child: { name: 'Child', type: DocStyleType.paragraph, basedOn: 'base', bullet: { nestingLevel: 0 } },
                },
                body: { dataStream: 'A\rB\rC\rD\r\n', paragraphs: [
                    { startIndex: 1, paragraphId: 'one', styleId: 'child' },
                    { startIndex: 3, paragraphId: 'disabled', styleId: 'child', bullet: null },
                    { startIndex: 5, paragraphId: 'partial', styleId: 'child', bullet: { nestingLevel: 1 } },
                    { startIndex: 7, paragraphId: 'two', styleId: 'child' },
                ] },
                lists: { decimal: { listType: 'decimal', counterIds: ['instance'], nestingLevel: [
                    { bulletAlignment: BulletAlignment.START, glyphFormat: '%1.', glyphType: ListGlyphType.DECIMAL, startNumber: 0 },
                    { bulletAlignment: BulletAlignment.START, glyphFormat: '%1.%2.', glyphType: ListGlyphType.DECIMAL, startNumber: 0 },
                ] } },
            };
            const before = JSON.stringify(data);
            const labels = resolveDocumentParagraphNumbering(data);
            expect([...labels.keys()]).toEqual([1, 5, 7]);
            expect([...labels.values()].map((item) => item.label)).toEqual(['1.', '1.1.', '2.']);
            expect(JSON.stringify(data)).toBe(before);
        }
    });

    it('does not invent a numbered reference or throw when a definition has no levels', () => {
        const bed = createParagraphLayoutTestBed('Alpha', {
            body: { paragraphs: [{ startIndex: 5, paragraphId: 'unresolved-list', bullet: { listId: '30', listType: '74', nestingLevel: 1 } }] },
            lists: { 74: { listType: '74', counterIds: ['30'] } },
        });
        try {
            expect([...resolveDocumentParagraphNumbering(bed.dataModel.getSnapshot())]).toEqual([]);
        } finally {
            bed.viewModel.dispose();
        }
    });
    it('applies an imported restart once across inherited and explicit instance switches', () => {
        const ids = ['1', '1', '1', '2', '1', '2'];
        const data: Pick<IDocumentData, 'body' | 'lists'> = {
            body: { dataStream: `${'A\r'.repeat(ids.length)}\n`, paragraphs: ids.map((listId, index) => ({ paragraphId: `p-${index}`, startIndex: index * 2 + 1, bullet: { listId, listType: 'decimal', nestingLevel: 0 } })) },
            lists: { decimal: { listType: 'decimal', counterIds: ['1', '2'], counterStarts: { 2: { 0: 0 } }, nestingLevel: [{ bulletAlignment: BulletAlignment.START, glyphFormat: '%1.', glyphType: ListGlyphType.DECIMAL, startNumber: 0 }] } },
        };
        const expected = ['1.', '2.', '3.', '1.', '2.', '3.'];
        expect([...resolveDocumentParagraphNumbering(data).values()].map((number) => number.label)).toEqual(expected);
        expect([...resolveDocumentParagraphNumbering(data).values()].map((number) => number.label)).toEqual(expected);
        data.body!.paragraphs!.splice(0, 1);
        expect([...resolveDocumentParagraphNumbering(data).values()].map((number) => number.label)).toEqual(['1.', '2.', '1.', '2.', '3.']);
    });

    it('applies level overrides only when used and keeps normal child resets after a higher item', () => {
        const sequence = [['1', 0], ['1', 1], ['2', 1], ['1', 1], ['1', 0], ['2', 1]] as const;
        const data: Pick<IDocumentData, 'body' | 'lists'> = {
            body: { dataStream: `${'A\r'.repeat(sequence.length)}\n`, paragraphs: sequence.map(([listId, nestingLevel], index) => ({ paragraphId: `p-${index}`, startIndex: index * 2 + 1, bullet: { listId, listType: 'decimal', nestingLevel } })) },
            lists: { decimal: { listType: 'decimal', counterIds: ['1', '2'], counterStarts: { 2: { 0: 2, 1: 3 } }, nestingLevel: [
                { bulletAlignment: BulletAlignment.START, glyphFormat: '%1.', glyphType: ListGlyphType.DECIMAL, startNumber: 0 },
                { bulletAlignment: BulletAlignment.START, glyphFormat: '%1.%2.', glyphType: ListGlyphType.DECIMAL, startNumber: 0 },
            ] } },
        };
        expect([...resolveDocumentParagraphNumbering(data).values()].map((number) => number.label)).toEqual(['1.', '1.1.', '1.4.', '1.5.', '2.', '2.1.']);
        data.body!.dataStream = 'A\r\n';
        data.body!.paragraphs = [{ paragraphId: 'first-child', startIndex: 1, bullet: { listId: '2', listType: 'decimal', nestingLevel: 1 } }];
        expect([...resolveDocumentParagraphNumbering(data).values()].map((number) => number.label)).toEqual(['1.4.']);
    });

    it('restores child numbering before a later parent reset without changing the completed list', () => {
        const sequence = [0, 1, 2, 2, 1, 0, 1];
        const content = sequence.map(() => 'A').join('\r');
        const bed = createParagraphLayoutTestBed(content, {
            body: { paragraphs: sequence.map((nestingLevel, i) => ({
                startIndex: 2 * i + 1,
                paragraphId: `p-${i}`,
                bullet: { listId: 'outline', listType: 'decimal', nestingLevel },
            })) },
            lists: { decimal: { listType: 'decimal', nestingLevel: [0, 1, 2].map((i) => ({
                bulletAlignment: BulletAlignment.START,
                glyphFormat: `%${i + 1}.`,
                glyphType: ListGlyphType.DECIMAL,
                startNumber: 0,
            })) } },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.injector.get(LocaleService));
        try {
            skeleton.calculate();
            const levels = skeleton.getSkeletonData()!.skeListLevel!.get('outline')!;
            const offsets = (items: typeof levels) => items.map((level) => level.map(({ paragraph }) => paragraph.startIndex));
            expect(offsets(getListLevelsBefore(levels, 8))).toEqual([[1], [3], [5, 7]]);
            expect(offsets(getListLevelsBefore(levels, 10))).toEqual([[1], [3, 9]]);
            expect(offsets(getListLevelsBefore(structuredClone(levels), 8))).toEqual([[1], [3], [5, 7]]);
            expect(offsets(levels)).toEqual([[1, 11], [13]]);
        } finally {
            skeleton.dispose();
        }
    });

    it('merges tail list hierarchies across nested parent closures and declines unmergeable state', () => {
        const entry = (startIndex: number, closedLevels?: IParagraphList[][]): IParagraphList => ({
            paragraph: { startIndex, paragraphId: `p-${startIndex}` },
            bullet: { listId: 'outline', symbol: '', ts: {}, startIndexItem: 2 },
            ...(closedLevels == null ? {} : { closedLevels }),
        });
        const offsets = (items: ReturnType<typeof getListLevelsBefore>) =>
            items.map((level) => level.map(({ paragraph }) => paragraph.startIndex));

        // 3-level nested closure: prefix [0@10, 1@20, 2@30] shifted by +4, tail [1@40 closes 2, 0@50 closes 1, 1@60].
        const prefix = [[entry(14)], [entry(24)], [entry(34)]];
        const previous = [
            [entry(10), entry(50, [[entry(20), entry(40, [[entry(30)]])]])],
            [entry(60)],
        ];
        const merged = mergeListLevelsTail(prefix, previous, 30, 4);
        expect(merged).not.toBeNull();
        expect(offsets(merged!)).toEqual([[14, 54], [64]]);
        expect(offsets(getListLevelsBefore(merged!, 44))).toEqual([[14], [24], [34]]);
        expect(offsets(getListLevelsBefore(merged!, 54))).toEqual([[14], [24, 44]]);
        expect(offsets(getListLevelsBefore(merged!, 64))).toEqual([[14, 54], []]);

        // Negative delta with a tail child before the parent reset updates prefix offsets inside closedLevels.
        const shrunk = mergeListLevelsTail(
            [[entry(5)], [entry(15)]],
            [[entry(10), entry(30, [[entry(20), entry(25)]])], [entry(40)]],
            20,
            -5
        );
        expect(shrunk).not.toBeNull();
        expect(offsets(shrunk!)).toEqual([[5, 25], [35]]);
        expect(offsets(getListLevelsBefore(shrunk!, 20))).toEqual([[5], [15]]);
        expect(offsets(getListLevelsBefore(shrunk!, 25))).toEqual([[5], [15, 20]]);

        // Implicit tail ancestor with empty deeper prefix stays mergeable.
        const implicitTail = mergeListLevelsTail([], [[entry(20)], [entry(20)]], 10, 3);
        expect(implicitTail).not.toBeNull();
        expect(offsets(implicitTail!)).toEqual([[23], [23]]);

        // Missing closedLevels with non-empty deeper prefix or stale pre-boundary deeper tail entry declines reuse.
        expect(mergeListLevelsTail([[entry(10)], [entry(20)]], [[entry(10), entry(30)], [entry(40)]], 20, 0)).toBeNull();
        expect(mergeListLevelsTail(
            [[entry(10)], [entry(20)]],
            [[entry(10), entry(30, [[entry(20)]])], [entry(18), entry(40)]],
            20,
            0
        )).toBeNull();
    });

    it('distinguishes implicit numbering ancestors after a skipped level and a counter reset', () => {
        const sequence = [3, 0, 3, 2, 3, 0, 3];
        const data: Pick<IDocumentData, 'body' | 'lists'> = {
            body: { dataStream: `${'A\r'.repeat(sequence.length)}\n`, paragraphs: sequence.map((nestingLevel, index) => ({ paragraphId: `p-${index}`, startIndex: index * 2 + 1, bullet: { listId: 'outline', listType: 'decimal', nestingLevel } })) },
            lists: { decimal: { listType: 'decimal', nestingLevel: Array.from({ length: 4 }, (_, index) => ({ bulletAlignment: BulletAlignment.START, glyphFormat: `%${index + 1}.`, glyphType: ListGlyphType.DECIMAL, startNumber: 0 })) } },
        };
        const source = JSON.stringify(data);
        expect([...resolveDocumentParagraphNumbering(data).values()].map((number) => number.context.map((level) => level.isImplicit))).toEqual([
            [true, true, true, false],
            [false],
            [false, true, true, false],
            [false, true, false],
            [false, true, false, false],
            [false],
            [false, true, true, false],
        ]);
        expect(JSON.stringify(data)).toBe(source);
    });

    it('does not count a numbered paragraph inside a covered merged cell', () => {
        const token = DataStreamTreeTokenType;
        const stream = `${token.TABLE_START + token.TABLE_ROW_START + token.TABLE_CELL_START}A\r\n${token.TABLE_CELL_END}${token.TABLE_ROW_END
        }${token.TABLE_ROW_START}${token.TABLE_CELL_START}hidden\r\n${token.TABLE_CELL_END}${token.TABLE_ROW_END}${token.TABLE_END}\r\nB\r\n`;
        const data: Pick<IDocumentData, 'body' | 'lists' | 'tableSource'> = {
            body: {
                dataStream: stream,
                paragraphs: Array.from(stream.matchAll(/\r/g), (match, index) => ({ paragraphId: `p-${index}`, startIndex: match.index!, bullet: index === 2 ? undefined : { listId: '1', listType: 'decimal', nestingLevel: 0 } })),
                tables: [{ tableId: 'table', startIndex: 0, endIndex: stream.indexOf(token.TABLE_END) + 1 }],
            },
            lists: { decimal: { listType: 'decimal', nestingLevel: [{ bulletAlignment: BulletAlignment.START, glyphFormat: '%1.', glyphType: ListGlyphType.DECIMAL, startNumber: 0 }] } },
            tableSource: { table: {
                tableId: 'table',
                align: TableAlignmentType.START,
                indent: { v: 0 },
                textWrap: TableTextWrapType.NONE,
                position: { positionH: { relativeFrom: 0 }, positionV: { relativeFrom: 0 } },
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                size: { type: TableSizeType.SPECIFIED, width: { v: 100 } },
                tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 100 } } }],
                tableRows: [
                    { trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } }, tableCells: [{ rowSpan: 2, columnSpan: 1, vAlign: VerticalAlignmentType.TOP }] },
                    { trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } }, tableCells: [{ rowSpan: 0, columnSpan: 0, vAlign: VerticalAlignmentType.TOP }] },
                ],
            } },
        };
        expect([...resolveDocumentParagraphNumbering(data).values()].map((number) => number.label)).toEqual(['1.', '2.']);
    });

    it.each([
        ['A\r\r\nB\r\n', [3, 6], ['1.', '2.']],
        ['A\r\rB\r\n', [5], ['1.', '2.', '3.']],
        ['A\r\f\rB\r\n', [6], ['1.', '2.', '3.']],
    ])('matches Word break-only and ordinary blank paragraph numbering for %j', (stream, sectionEnds, expected) => {
        const data: Pick<IDocumentData, 'body' | 'lists'> = {
            body: {
                dataStream: stream,
                paragraphs: Array.from(stream.matchAll(/\r/g), (match, index) => ({ paragraphId: `p-${index}`, startIndex: match.index!, bullet: { listId: '1', listType: 'decimal', nestingLevel: 0 } })),
                sectionBreaks: sectionEnds.map((startIndex) => ({ startIndex, sectionId: `section-${startIndex}` })),
            },
            lists: { decimal: { listType: 'decimal', nestingLevel: [{ bulletAlignment: BulletAlignment.START, glyphFormat: '%1.', glyphType: ListGlyphType.DECIMAL, startNumber: 0 }] } },
        };
        expect([...resolveDocumentParagraphNumbering(data).values()].map((number) => number.label)).toEqual(expected);
    });

    it('continues imported Word list instances while new lists retain independent counters', () => {
        const data: Pick<IDocumentData, 'body' | 'lists'> = {
            body: {
                dataStream: 'A\rB\rC\rD\r\n',
                paragraphs: ['1', '1', '2', 'new-list'].map((listId, index) => ({ paragraphId: `p-${index}`, startIndex: index * 2 + 1, bullet: { listId, listType: 'decimal', nestingLevel: 0 } })),
            },
            lists: { decimal: { listType: 'decimal', counterIds: ['1', '2'], nestingLevel: [{ bulletAlignment: BulletAlignment.START, glyphFormat: '%1.', glyphType: ListGlyphType.DECIMAL, startNumber: 0 }] } },
        };
        expect([...resolveDocumentParagraphNumbering(data).values()].map((number) => number.label)).toEqual(['1.', '2.', '3.', '1.']);
    });
});

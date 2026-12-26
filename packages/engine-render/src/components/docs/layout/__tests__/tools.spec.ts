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

import type { IDocumentData, IDocumentStyle, IParagraphBorder, ISectionBreak } from '@univerjs/core';
import {
    AlignTypeH,
    AlignTypeV,
    BaselineOffset,
    BooleanNumber,
    CustomRangeType,
    DashStyleType,
    DataStreamTreeTokenType,
    DocStyleType,
    DocumentDataModel,
    DocumentFlavor,
    GridType,
    LocaleType,
    NumberUnitType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    SectionType,
    SpacingRule,
} from '@univerjs/core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { IDocumentSkeletonPage } from '../../../../basics/i-document-skeleton-cached';
import type { IParagraphConfig, ISectionBreakConfig } from '../../../../basics/interfaces';
import { GlyphType } from '../../../../basics/i-document-skeleton-cached';
import { getDocumentCompatibilityPolicy } from '../../document-compatibility';
import { setDocsTableRenderViewportProvider } from '../../table-render-viewport';
import { DocumentViewModel } from '../../view-model/document-view-model';
import { createParagraphLayoutTestBed } from '../block/paragraph/__tests__/create-paragraph-layout-test-bed';
import { createSkeletonLetterGlyph } from '../model/glyph';
import {
    clearFontCreateConfigCache,
    columnIterator,
    compareDocumentSkeletonNestedPagePathOrder,
    DirtyLayoutStep,
    documentSkeletonLineIterator,
    documentSkeletonTableIterator,
    getCharSpaceApply,
    getCharSpaceConfig,
    getColumnByDivide,
    getDirtyLayoutRetryStep,
    getDocumentSkeletonColumnPagePathInfo,
    getDocumentSkeletonNestedPageOffset,
    getFontConfigFromLastGlyph,
    getFontCreateConfig,
    getGlyphGroupWidth,
    getLastColumn,
    getLastLine,
    getLastLineByColumn,
    getLastNotFullColumnInfo,
    getLastNotFullDivideInfo,
    getLastPage,
    getLastRemainingDivide,
    getLastSection,
    getLastSpan,
    getLineHeightConfig,
    getNextDivide,
    getNullSkeleton,
    getNumberUnitValue,
    getPageContentWidth,
    getPageFromPath,
    getPositionHorizon,
    getPositionVertical,
    getPreLine,
    glyphIterator,
    hasSameParagraphBorderSet,
    isBlankColumn,
    isBlankPage,
    isColumnFull,
    lineIterator,
    MAX_DIRTY_LAYOUT_RETRIES,
    mergeByV,
    prepareSectionBreakConfig,
    resetContext,
    setPageParent,
    updateBlockIndex,
    updateInlineDrawingCoordsAndBorder,
    updateParagraphBorders,
    validationGrid,
} from '../tools';
import wordDirectoryHyperlinks from './fixtures/word-directory-hyperlinks.json';

function createSectionLayoutContext(documentStyle: IDocumentStyle, sections: Array<Omit<ISectionBreak, 'startIndex'>>) {
    const dataModel = new DocumentDataModel({
        id: 'section-layout',
        documentStyle,
        body: {
            dataStream: 'abc\r\n'.repeat(sections.length),
            paragraphs: sections.map((_, index) => ({ startIndex: index * 5 + 3, paragraphId: `paragraph-${index}` })),
            sectionBreaks: sections.map((section, index) => ({ ...section, startIndex: index * 5 + 4 })),
        },
    });
    const viewModel = new DocumentViewModel(dataModel);
    onTestFinished(() => {
        viewModel.dispose();
        dataModel.dispose();
    });
    return { dataModel, viewModel, docsConfig: {} };
}

function createPageSkeleton() {
    const divide1 = {
        isFull: false,
        left: 5,
        glyphGroup: [
            { count: 1, glyphType: GlyphType.WORD, width: 10, bBox: { ba: 3, bd: 1 }, xOffset: 0 },
            { count: 1, glyphType: GlyphType.WORD, width: 8, bBox: { ba: 4, bd: 2 }, xOffset: 1 },
        ],
    } as any;
    const divide2 = {
        isFull: true,
        left: 0,
        glyphGroup: [
            { count: 0, glyphType: GlyphType.LIST, width: 6, bBox: { ba: 2, bd: 1 }, xOffset: 0 },
            { count: 1, glyphType: GlyphType.WORD, width: 7, bBox: { ba: 2, bd: 1 }, xOffset: 0 },
        ],
    } as any;

    const line1 = {
        isBehindTable: false,
        paragraphIndex: 0,
        top: 0,
        lineHeight: 20,
        divides: [divide1, divide2],
    } as any;
    const line2 = {
        isBehindTable: true,
        tableId: 'table-1',
        paragraphIndex: 1,
        top: 24,
        lineHeight: 20,
        divides: [{ isFull: false, left: 0, glyphGroup: [{ count: 1, glyphType: GlyphType.WORD, width: 12, bBox: { ba: 2, bd: 1 }, xOffset: 0 }] }],
    } as any;

    const column = {
        isFull: false,
        left: 10,
        width: 200,
        lines: [line1, line2],
    } as any;
    const section = {
        columns: [column],
    } as any;

    const page = {
        pageWidth: 600,
        pageHeight: 800,
        marginTop: 30,
        marginBottom: 30,
        marginLeft: 20,
        marginRight: 20,
        sections: [section],
        skeTables: new Map([
            ['table-1', { ed: 7 }],
        ]),
    } as any;

    // parent links required by a few helpers
    divide1.parent = line1;
    divide2.parent = line1;
    line1.parent = column;
    line2.parent = column;
    column.parent = section;
    section.parent = page;

    return { page, section, column, line1, line2, divide1, divide2 };
}

describe('docs layout tools extra', () => {
    it('handles page/section/column/line selectors', () => {
        const { page, section, column, line1, line2, divide1 } = createPageSkeleton();
        const pages = [page];

        expect(getLastPage(pages as any)).toBe(page);
        expect(getLastSection(page as any)).toBe(section);
        expect(getLastColumn(page as any)).toBe(column);
        expect(getLastLine(page as any)).toBe(column.lines[1]);
        expect(getLastLineByColumn(column as any)).toBe(column.lines[1]);
        expect(getPageContentWidth(page as any)).toBe(560);
        expect(getPreLine(column.lines[1] as any)).toBe(line1);
        expect(getColumnByDivide(divide1 as any)).toBe(column);

        const columnInfo = getLastNotFullColumnInfo(page as any);
        expect(columnInfo?.column).toBe(column);
        expect(columnInfo?.isLast).toBe(true);

        const divideInfo = getLastNotFullDivideInfo(page as any);
        expect(divideInfo?.divide).toBe(column.lines[1].divides[0]);
        expect(getNextDivide(line1 as any, line1.divides[0] as any)).toBe(line1.divides[1]);
        expect(getLastRemainingDivide(line1 as any)).toBe(line1.divides[1]);
        expect(getLastSpan(page as any)).toBe(line2.divides[0].glyphGroup[0]);
    });

    it('handles column/page blank checks and number/grid helpers', () => {
        const { page, column } = createPageSkeleton();

        expect(isColumnFull(page as any)).toBe(false);
        expect(isBlankPage(page as any)).toBe(false);
        expect(isBlankColumn(column as any)).toBe(false);

        const blankLine = { divides: [{ glyphGroup: [{ glyphType: GlyphType.TAB }] }] };
        expect(isBlankColumn({ lines: [blankLine] } as any)).toBe(true);
        expect(isBlankPage({ sections: [{ columns: [{ lines: [blankLine] }] }] } as any)).toBe(true);

        expect(getNumberUnitValue(null, 100)).toBe(0);
        expect(getNumberUnitValue({} as any, 100)).toBe(0);
        expect(getNumberUnitValue({ v: Number.NaN } as any, 100)).toBe(0);
        expect(getNumberUnitValue({ v: 10, u: NumberUnitType.PIXEL } as any, 100)).toBe(10);
        expect(getNumberUnitValue({ v: 2, u: NumberUnitType.POINT } as any, 10)).toBe(2);
        expect(getNumberUnitValue({ v: 2, u: NumberUnitType.CHARACTER, fallback: 12 }, 10)).toBe(20);
        expect(getNumberUnitValue({ v: 0, u: NumberUnitType.CHARACTER, fallback: 12 }, 10)).toBe(12);
        expect(getNumberUnitValue({ v: 0, u: NumberUnitType.LINE, fallback: 12 }, 16)).toBe(12);
        expect(getNumberUnitValue({ v: 0, u: NumberUnitType.CHARACTER, fallback: Number.NaN }, 10)).toBe(0);

        expect(validationGrid(GridType.SNAP_TO_CHARS, BooleanNumber.TRUE)).toBe(true);
        expect(validationGrid(GridType.LINES, BooleanNumber.TRUE)).toBe(false);
        expect(getCharSpaceApply(2, 3, GridType.SNAP_TO_CHARS, BooleanNumber.TRUE)).toBe(6);
    });

    it('derives line/char config from section and paragraph settings', () => {
        const sectionBreakConfig = {
            linePitch: 20,
            gridType: GridType.LINES,
            paragraphLineGapDefault: 1,
            charSpace: 2,
            defaultTabStop: 5,
            documentTextStyle: { fs: 11 },
        };
        const paragraphConfig = {
            paragraphStyle: {
                lineSpacing: 0,
                spacingRule: 0,
                snapToGrid: BooleanNumber.TRUE,
                defaultTabStop: 17,
            },
        };

        const lineCfg = getLineHeightConfig(sectionBreakConfig as any, paragraphConfig as any);
        expect(lineCfg.lineSpacing).toBe(1);
        expect(lineCfg.linePitch).toBe(20);

        const charCfg = getCharSpaceConfig(sectionBreakConfig as any, paragraphConfig as any);
        expect(charCfg).toEqual(expect.objectContaining({
            charSpace: 2,
            defaultTabStop: 17,
            documentFontSize: 11,
        }));
    });

    it('defaults word-style docx paragraphs to snap when the section uses a document grid', () => {
        const linesAndCharsCfg = getLineHeightConfig({
            linePitch: 30.46666666666667,
            gridType: GridType.LINES_AND_CHARS,
        } as any, {
            useWordStyleLineHeight: true,
            paragraphStyle: {
                lineSpacing: 26.666666666666668,
                spacingRule: SpacingRule.EXACT,
            },
        } as any);

        const linesCfg = getLineHeightConfig({
            linePitch: 30.46666666666667,
            gridType: GridType.LINES,
        } as any, {
            useWordStyleLineHeight: true,
            paragraphStyle: {},
        } as any);

        const charsOnlyCfg = getLineHeightConfig({
            linePitch: 30.46666666666667,
            gridType: GridType.SNAP_TO_CHARS,
        } as any, {
            useWordStyleLineHeight: true,
            paragraphStyle: {},
        } as any);

        expect(linesAndCharsCfg.snapToGrid).toBe(BooleanNumber.TRUE);
        expect(linesCfg.snapToGrid).toBe(BooleanNumber.TRUE);
        expect(charsOnlyCfg.snapToGrid).toBe(BooleanNumber.FALSE);
    });

    it('applies the classic table-grid line-height policy only when enabled', () => {
        const paragraphConfig = {
            useWordStyleLineHeight: true,
            isInsideTable: true,
            paragraphStyle: {
                lineSpacing: 1.5,
                spacingRule: SpacingRule.AUTO,
            },
        };
        const enabled = getLineHeightConfig({
            linePitch: 20.8,
            gridType: GridType.LINES,
            adjustLineHeightInTable: BooleanNumber.TRUE,
        } as any, paragraphConfig as any);
        const disabled = getLineHeightConfig({
            linePitch: 20.8,
            gridType: GridType.LINES,
            adjustLineHeightInTable: BooleanNumber.FALSE,
        } as any, paragraphConfig as any);
        const body = getLineHeightConfig({
            linePitch: 20.8,
            gridType: GridType.LINES,
            adjustLineHeightInTable: BooleanNumber.FALSE,
        } as any, { ...paragraphConfig, isInsideTable: false } as any);

        expect({
            tableWithCompatibility: enabled.snapToGrid,
            tableWithoutCompatibility: disabled.snapToGrid,
            bodyWithoutCompatibility: body.snapToGrid,
        }).toMatchInlineSnapshot(`
          {
            "bodyWithoutCompatibility": 1,
            "tableWithCompatibility": 1,
            "tableWithoutCompatibility": 0,
          }
        `);
    });

    it('does not activate a line grid when a word-style section only carries line pitch', () => {
        const lineCfg = getLineHeightConfig({
            linePitch: 24,
        } as any, {
            useWordStyleLineHeight: true,
            paragraphStyle: {},
        } as any);

        expect(lineCfg.gridType).toBe(GridType.DEFAULT);
        expect(lineCfg.snapToGrid).toBe(BooleanNumber.FALSE);
        expect(lineCfg.lineSpacing).toBe(1);
    });

    it.each([undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
        'falls back to automatic spacing for invalid fixed line spacing: %s',
        (lineSpacing) => {
            const lineCfg = getLineHeightConfig({} as ISectionBreakConfig, {
                useWordStyleLineHeight: true,
                paragraphStyle: {
                    lineSpacing,
                    spacingRule: SpacingRule.EXACT,
                },
            } as IParagraphConfig);

            expect(lineCfg.lineSpacing).toBe(1);
            expect(lineCfg.spacingRule).toBe(SpacingRule.AUTO);
        }
    );

    it('updates block index values and iterates skeleton blocks', () => {
        const { page, column } = createPageSkeleton();
        updateBlockIndex([page] as any, -1);

        expect(page.st).toBe(0);
        expect(page.ed).toBeGreaterThan(page.st);
        expect(column.st).toBeGreaterThanOrEqual(0);
        expect(column.ed).toBeGreaterThanOrEqual(column.st);

        const glyphs: any[] = [];
        glyphIterator([page] as any, (glyph) => glyphs.push(glyph));
        expect(glyphs.length).toBeGreaterThan(0);

        const lines: any[] = [];
        lineIterator([page] as any, (line) => lines.push(line));
        expect(lines.length).toBe(2);

        const columns: any[] = [];
        columnIterator([page] as any, (col) => columns.push(col));
        expect(columns.length).toBe(1);
    });

    it('anchors a complete paragraph to its model paragraph index when hidden flow tokens create a gap', () => {
        const { page, line1, divide1, divide2 } = createPageSkeleton();
        line1.paragraphStart = true;
        line1.paragraphIndex = 10;
        const paragraphMark = divide2.glyphGroup[divide2.glyphGroup.length - 1];
        paragraphMark.raw = DataStreamTreeTokenType.PARAGRAPH;
        paragraphMark.streamType = DataStreamTreeTokenType.PARAGRAPH;

        updateBlockIndex([page], -1);

        expect(divide1.st).toBe(8);
        expect(line1.ed).toBe(10);
    });

    it('uses content width for unspecified editor documents when updating block indexes', () => {
        const { page, column } = createPageSkeleton();

        updateBlockIndex([page] as any, -1, getDocumentCompatibilityPolicy(DocumentFlavor.UNSPECIFIED));

        expect(column.width).toBe(13);
        expect(page.width).toBe(13);
    });

    it('keeps layout column width when updating block indexes without a policy', () => {
        const { page, column } = createPageSkeleton();

        updateBlockIndex([page] as any, -1);

        expect(column.width).toBe(200);
        expect(page.width).toBe(200);
    });

    it('keeps layout column width for traditional documents when updating block indexes', () => {
        const { page, column } = createPageSkeleton();

        updateBlockIndex([page] as any, -1, getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL));

        expect(column.width).toBe(200);
        expect(page.width).toBe(200);
    });

    it('copies paragraph background color to the rendered line', () => {
        const { page, line1 } = createPageSkeleton();
        const paragraphMark = {
            streamType: DataStreamTreeTokenType.PARAGRAPH,
            count: 1,
            glyphType: GlyphType.WORD,
            width: 0,
            bBox: { ba: 0, bd: 0 },
            xOffset: 0,
        };
        line1.divides = [{
            glyphGroup: [paragraphMark],
        }];
        const ctx = {
            paragraphConfigCache: new Map([[
                undefined,
                new Map([[
                    0,
                    {
                        paragraphStyle: {
                            shading: {
                                backgroundColor: { rgb: '#ffffff' },
                            },
                        },
                    },
                ]]),
            ]]),
        };

        updateInlineDrawingCoordsAndBorder(ctx as any, [page] as any);

        expect(line1.backgroundColor).toEqual({ rgb: '#ffffff' });
    });

    it('copies every paragraph border without relying on a terminal paragraph glyph', () => {
        const { page, line1 } = createPageSkeleton();
        line1.paragraphStart = true;
        line1.paragraphIndex = 10;
        line1.ed = 10;
        const paragraphStyle = {
            borderTop: { color: { rgb: '#111111' }, width: 1, padding: 1 },
            borderBottom: { color: { rgb: '#222222' }, width: 2, padding: 2 },
            borderLeft: { color: { rgb: '#333333' }, width: 3, padding: 3 },
            borderRight: { color: { rgb: '#444444' }, width: 4, padding: 4 },
        };
        const ctx = {
            paragraphConfigCache: new Map([[
                undefined,
                new Map([[10, { paragraphStyle }]]),
            ]]),
        };

        updateInlineDrawingCoordsAndBorder(ctx as any, [page] as any);

        expect(line1).toMatchObject(paragraphStyle);
    });

    it.each([false, true])('joins adjacent matching border sets with an optional between border (%s)', (between) => {
        const { page, line1, line2 } = createPageSkeleton();
        line1.paragraphStart = true;
        line1.paragraphIndex = 10;
        line1.ed = 10;
        line2.paragraphStart = true;
        line2.paragraphIndex = 20;
        line2.ed = 20;
        const paragraphStyle = {
            borderTop: { color: { rgb: '#111111' }, width: 1, padding: 1 },
            borderBottom: { color: { rgb: '#222222' }, width: 2, padding: 2 },
            borderLeft: { color: { rgb: '#333333' }, width: 3, padding: 3 },
            borderRight: { color: { rgb: '#444444' }, width: 4, padding: 4 },
            borderBetween: between ? { color: { rgb: '#555555' }, width: 5, padding: 5 } : undefined,
        };
        const ctx = {
            paragraphConfigCache: new Map([[
                undefined,
                new Map([
                    [10, { paragraphStyle }],
                    [20, { paragraphStyle }],
                ]),
            ]]),
        };

        updateInlineDrawingCoordsAndBorder(ctx as any, [page] as any);

        expect(line1.borderTop).toEqual(paragraphStyle.borderTop);
        expect(line1.borderBetween).toEqual(paragraphStyle.borderBetween);
        expect(line1.borderBottom).toBeUndefined();
        expect(line2.borderTop).toBeUndefined();
        expect(line2.borderBetween).toBeUndefined();
        expect(line2.borderBottom).toEqual(paragraphStyle.borderBottom);
    });

    it('draws a paragraph border around its text rather than its zero-height floating anchor', () => {
        const { page, line1, line2 } = createPageSkeleton();
        const border = { color: { rgb: '#111111' }, width: 1, padding: 1 };
        const paragraphStyle = { borderTop: border, borderBottom: border };
        line1.lineHeight = 0;
        line1.paragraphStart = true;
        line1.paragraphIndex = 20;
        line1.borderTop = border;
        line2.paragraphStart = false;
        line2.paragraphIndex = 20;
        line2.ed = 20;
        line2.borderTopSpace = 2;
        const ctx = {
            paragraphConfigCache: new Map([[undefined, new Map([[20, { paragraphStyle }]])]]),
        };

        updateParagraphBorders(ctx as any, [page] as any);

        expect(line1.borderTop).toBeUndefined();
        expect(line1.borderBottom).toBeUndefined();
        expect(line2.borderTop).toEqual(border);
        expect(line2.borderBottom).toEqual(border);
    });

    it('uses cached border styles at retained and reused page boundaries', () => {
        const previous = createPageSkeleton();
        const current = createPageSkeleton();
        const next = createPageSkeleton();
        const pages = [previous, current, next].map(({ page, column, line1 }) => {
            column.lines = [line1];
            return page;
        });
        const lines = [previous.line1, current.line1, next.line1];
        const paragraphStyle = {
            borderTop: { color: { rgb: '#111111' }, width: 1, padding: 1 },
            borderBottom: { color: { rgb: '#222222' }, width: 2, padding: 2 },
            borderBetween: { color: { rgb: '#555555' }, width: 5, padding: 5 },
        };
        lines.forEach((line, index) => {
            line.paragraphStart = true;
            line.paragraphIndex = (index + 1) * 10;
            line.ed = line.paragraphIndex;
            line.paragraphBorders = paragraphStyle;
        });
        const ctx = {
            paragraphConfigCache: new Map([[
                undefined,
                new Map([[20, { paragraphStyle }]]),
            ]]),
        };

        updateParagraphBorders(ctx as any, pages as any);

        expect(previous.line1.borderTop).toEqual(paragraphStyle.borderTop);
        expect(previous.line1.borderBetween).toEqual(paragraphStyle.borderBetween);
        expect(current.line1.borderTop).toBeUndefined();
        expect(current.line1.borderBetween).toEqual(paragraphStyle.borderBetween);
        expect(next.line1.borderTop).toBeUndefined();
        expect(next.line1.borderBottom).toEqual(paragraphStyle.borderBottom);
    });

    it('updates only cross-boundary attachments on context pages', () => {
        const previous = createPageSkeleton();
        const current = createPageSkeleton();
        const next = createPageSkeleton();
        const pages = [previous, current, next].map(({ page, column, line1 }) => {
            column.lines = [line1];
            return page;
        });
        const lines = [previous.line1, current.line1, next.line1];
        const paragraphStyle = {
            borderTop: { color: { rgb: '#111111' }, width: 1, padding: 1 },
            borderBottom: { color: { rgb: '#222222' }, width: 2, padding: 2 },
            borderBetween: { color: { rgb: '#555555' }, width: 5, padding: 5 },
        };
        lines.forEach((line, index) => {
            line.paragraphStart = true;
            line.paragraphIndex = (index + 1) * 10;
            line.ed = line.paragraphIndex;
            line.paragraphBorders = paragraphStyle;
        });
        const previousTop = { color: { rgb: '#aaaaaa' }, width: 6, padding: 6 };
        const nextBottom = { color: { rgb: '#bbbbbb' }, width: 7, padding: 7 };
        previous.line1.borderTop = previousTop;
        next.line1.borderBottom = nextBottom;
        const ctx = {
            paragraphConfigCache: new Map([[
                undefined,
                new Map([[20, { paragraphStyle }]]),
            ]]),
        };

        updateParagraphBorders(ctx as any, pages as any, [current.page] as any);

        expect(previous.line1.borderTop).toBe(previousTop);
        expect(previous.line1.borderBetween).toEqual(paragraphStyle.borderBetween);
        expect(current.line1.borderTop).toBeUndefined();
        expect(current.line1.borderBetween).toEqual(paragraphStyle.borderBetween);
        expect(next.line1.borderTop).toBeUndefined();
        expect(next.line1.borderBottom).toBe(nextBottom);
    });

    it('computes horizontal and vertical positioned object coordinates', () => {
        const { page, column } = createPageSkeleton();

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.COLUMN,
            align: AlignTypeH.LEFT,
        } as any, column as any, page as any, 20)).toBe(10);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.PAGE,
            align: AlignTypeH.CENTER,
        } as any, column as any, page as any, 100)).toBe(250);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.COLUMN,
            posOffset: 50,
        } as any, column as any, page as any, 20)).toBe(60);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.COLUMN,
            posOffset: 0,
        } as any, column as any, page as any, 20)).toBe(10);

        // Continuation pages keep the v1.7.0 persisted COLUMN posOffset origin (0) for cross-version snapshot compatibility.
        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.COLUMN,
            posOffset: 0,
        } as any, { ...column, left: 220 } as any, page as any, 20, true)).toBe(0);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.MARGIN,
            posOffset: 50,
        } as any, column as any, page as any, 20)).toBe(70);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.COLUMN,
            posOffset: -603.2,
        } as any, column as any, page as any, 1895.68)).toBeCloseTo(-593.2);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.PAGE,
            percent: 0.5,
        } as any, column as any, page as any, 20)).toBe(300);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.PAGE,
            percent: 0,
        } as any, column as any, page as any, 20)).toBe(0);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.MARGIN,
            percent: 0.25,
        } as any, column as any, { pageWidth: 720, marginLeft: 50, marginRight: 70 } as any, 120)).toBe(200);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.MARGIN,
            percent: 0,
        } as any, column as any, { pageWidth: 720, marginLeft: 50, marginRight: 70 } as any, 120)).toBe(50);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.MARGIN,
        } as any, column as any, { pageWidth: 720, marginLeft: 50, marginRight: 70 } as any, 120)).toBe(50);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.PAGE,
        } as any, column as any, { pageWidth: 720, marginLeft: 50, marginRight: 70 } as any, 120)).toBe(0);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.COLUMN,
        } as any, column as any, page as any, 20)).toBe(10);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.COLUMN,
        } as any, { ...column, left: 220 } as any, page as any, 20, true)).toBe(0);

        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.MARGIN,
            percent: 0.25,
        } as any, column as any, { pageWidth: Number.POSITIVE_INFINITY, marginLeft: 50, marginRight: 70 } as any, 120)).toBe(50);

        // INSIDE/OUTSIDE alignments fall back to each anchor's physical start edge instead of undefined.
        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.MARGIN,
            align: AlignTypeH.INSIDE,
        } as any, column as any, { pageWidth: 500, marginLeft: 120, marginRight: 60 } as any, 54)).toBe(120);
        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.MARGIN,
            align: AlignTypeH.OUTSIDE,
        } as any, column as any, { pageWidth: 500, marginLeft: 120, marginRight: 60 } as any, 54)).toBe(120);
        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.PAGE,
            align: AlignTypeH.INSIDE,
        } as any, column as any, { pageWidth: 500, marginLeft: 120, marginRight: 60 } as any, 54)).toBe(0);
        expect(getPositionHorizon({
            relativeFrom: ObjectRelativeFromH.COLUMN,
            align: AlignTypeH.OUTSIDE,
        } as any, { width: 200, left: 240 } as any, { pageWidth: 500, marginLeft: 120, marginRight: 60 } as any, 54)).toBe(240);

        expect(getPositionVertical({
            relativeFrom: ObjectRelativeFromV.LINE,
            align: AlignTypeV.BOTTOM,
        } as any, page as any, 30, 20, 10)).toBe(40);
        expect(getPositionVertical({
            relativeFrom: ObjectRelativeFromV.LINE,
            align: AlignTypeV.OUTSIDE,
        } as any, page as any, 30, 20, 10)).toBe(30);

        expect(getPositionVertical({
            relativeFrom: ObjectRelativeFromV.PAGE,
            align: AlignTypeV.CENTER,
        } as any, page as any, 30, 20, 100)).toBe(350);

        expect(getPositionVertical({
            relativeFrom: ObjectRelativeFromV.PARAGRAPH,
            posOffset: 5,
        } as any, page as any, 30, 20, 100, 12, false)).toBe(17);

        expect(getPositionVertical({
            relativeFrom: ObjectRelativeFromV.PAGE,
            percent: 0.25,
        } as any, page as any, 30, 20, 100)).toBe(200);

        expect(getPositionVertical({
            relativeFrom: ObjectRelativeFromV.PAGE,
            percent: 0.5,
        } as any, { pageHeight: Number.POSITIVE_INFINITY, marginTop: 64, marginBottom: 64 } as any, 30, 20, 100)).toBe(0);

        expect(getPositionVertical({
            relativeFrom: ObjectRelativeFromV.MARGIN,
            percent: 0.25,
        } as any, { pageHeight: 800, marginTop: 80, marginBottom: 120 } as any, 30, 20, 100)).toBe(150);

        expect(getPositionVertical({
            relativeFrom: ObjectRelativeFromV.MARGIN,
            percent: 0,
        } as any, { pageHeight: Number.POSITIVE_INFINITY, marginTop: 80, marginBottom: 120 } as any, 30, 20, 100)).toBe(0);
    });

    it.each([
        [AlignTypeV.TOP, 0],
        [AlignTypeV.CENTER, 250],
        [AlignTypeV.BOTTOM, 500],
    ])('positions a drawing relative to the body margins for alignment %s', (align, expectedTop) => {
        const page = { pageHeight: 800, marginTop: 80, marginBottom: 120 };
        expect(getPositionVertical(
            { relativeFrom: ObjectRelativeFromV.MARGIN, align },
            page as Parameters<typeof getPositionVertical>[1],
            30,
            20,
            100
        )).toBe(expectedTop);
    });

    it.each([
        [AlignTypeV.TOP, 72],
        [AlignTypeV.CENTER, 482],
        [AlignTypeV.BOTTOM, 892],
    ])('positions a margin-aligned drawing in header coordinates for alignment %s', (align, expectedTop) => {
        const header = { pageHeight: 433, marginTop: 0, marginBottom: 0 };
        expect(getPositionVertical(
            { relativeFrom: ObjectRelativeFromV.MARGIN, align },
            header as Parameters<typeof getPositionVertical>[1],
            0,
            0,
            12,
            undefined,
            false,
            { pageHeight: 1056, marginTop: 112, marginBottom: 112, storyOriginTop: 40 }
        )).toBe(expectedTop);
    });

    it('uses physical host-page story geometry for PAGE horizontal and vertical anchors in headers and footers', () => {
        const header = { pageWidth: 516, pageHeight: 255, marginLeft: 0, marginRight: 0, marginTop: 0, marginBottom: 0 };
        const column = { left: 0, width: 516 };
        const story = { pageWidth: 616, marginLeft: 80, marginRight: 20, pageHeight: 620, marginTop: 54, marginBottom: 46, storyOriginTop: 18 };

        expect(getPositionHorizon({ relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 80 }, column as never, header as never, 100, false, story)).toBe(80);
        expect(getPositionHorizon({ relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.LEFT }, column as never, header as never, 100, false, story)).toBe(0);
        expect(getPositionHorizon({ relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.CENTER }, column as never, header as never, 100, false, story)).toBe(258);
        expect(getPositionHorizon({ relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.RIGHT }, column as never, header as never, 100, false, story)).toBe(516);
        expect(getPositionHorizon({ relativeFrom: ObjectRelativeFromH.PAGE, percent: 0.5 }, column as never, header as never, 100, false, story)).toBe(308);
        expect(getPositionHorizon({ relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 10 }, column as never, header as never, 100, false, story)).toBe(90);

        expect(getPositionVertical({ relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 54 }, header as never, 0, 0, 90, undefined, false, story)).toBe(36);
        expect(getPositionVertical({ relativeFrom: ObjectRelativeFromV.PAGE, align: AlignTypeV.TOP }, header as never, 0, 0, 90, undefined, false, story)).toBe(-18);
        expect(getPositionVertical({ relativeFrom: ObjectRelativeFromV.PAGE, align: AlignTypeV.CENTER }, header as never, 0, 0, 100, undefined, false, story)).toBe(242);
        expect(getPositionVertical({ relativeFrom: ObjectRelativeFromV.PAGE, align: AlignTypeV.BOTTOM }, header as never, 0, 0, 100, undefined, false, story)).toBe(502);
        expect(getPositionVertical({ relativeFrom: ObjectRelativeFromV.PAGE, percent: 0.25 }, header as never, 0, 0, 100, undefined, false, story)).toBe(137);
        expect(getPositionVertical({ relativeFrom: ObjectRelativeFromV.PAGE }, header as never, 0, 0, 100, undefined, false, story)).toBe(-18);
    });

    it('handles glyph widths and font config cache', () => {
        const divide = {
            glyphGroup: [{ width: 3 }, { width: 4 }, { width: 5 }],
        };
        expect(getGlyphGroupWidth(divide as any)).toBe(12);

        clearFontCreateConfigCache();
        const fromLastGlyph = getFontConfigFromLastGlyph(
            { ts: { fs: 14 }, fontStyle: { fontString: '14pt Arial' } } as any,
            {
                gridType: GridType.LINES,
                charSpace: 1,
                pageSize: { width: 500 },
                balanceSingleByteDoubleByteWidth: BooleanNumber.TRUE,
                marginLeft: 10,
                marginRight: 20,
            } as any,
            { snapToGrid: BooleanNumber.TRUE } as any
        );
        expect(fromLastGlyph.pageWidth).toBe(500);
        expect(fromLastGlyph.charSpace).toBe(1);
        expect(fromLastGlyph.balanceSingleByteDoubleByteWidth).toBe(BooleanNumber.TRUE);

        const viewModel = {
            getTextRun: vi.fn(() => ({ st: 0, ed: 10, ts: { fs: 12, ff: 'Arial', eastAsiaFontFamily: '宋体' } })),
            getCustomDecoration: vi.fn(() => null),
            getCustomRange: vi.fn(() => null),
            getDataModel: vi.fn(() => ({
                getBulletPresetList: () => ({
                    bullet: { nestingLevel: [{ paragraphProperties: { textStyle: { bl: 1 } } }] },
                }),
            })),
        };

        const sectionBreakConfig = {
            gridType: GridType.LINES,
            charSpace: 2,
            documentTextStyle: { fs: 10, ff: 'Calibri' },
            balanceSingleByteDoubleByteWidth: BooleanNumber.TRUE,
            pageSize: { width: 300 },
            marginLeft: 0,
            marginRight: 0,
            renderConfig: {},
        };
        const paragraphNode = { startIndex: 0 };
        const paragraph = { paragraphStyle: {} };

        const config1 = getFontCreateConfig(0, viewModel as any, paragraphNode as any, sectionBreakConfig as any, paragraph as any);
        const config2 = getFontCreateConfig(0, viewModel as any, paragraphNode as any, sectionBreakConfig as any, paragraph as any);
        expect(config1).toBe(config2);
        expect(config1.balanceSingleByteDoubleByteWidth).toBe(BooleanNumber.TRUE);
        expect(config1.fontStyle.fontFamily).toBe('Arial, 宋体');

        const configWithBullet = getFontCreateConfig(
            0,
            viewModel as any,
            paragraphNode as any,
            sectionBreakConfig as any,
            { paragraphStyle: {}, bullet: { listType: 'bullet', listId: 'counter', nestingLevel: 0 } } as any
        );
        expect(configWithBullet.textStyle.bl).toBe(1);

        const configWithMissingBulletList = getFontCreateConfig(
            0,
            viewModel as any,
            paragraphNode as any,
            sectionBreakConfig as any,
            { paragraphStyle: {}, bullet: { listType: 'missing' } } as any
        );
        expect(configWithMissingBulletList.textStyle.bl).toBeUndefined();
    });

    it('applies paragraph-mark formatting only to the terminator without leaking through the font cache', () => {
        clearFontCreateConfigCache();
        const paragraph = {
            startIndex: 5,
            paragraphId: 'formatted-mark',
            paragraphStyle: {
                textStyle: { ff: 'Arial' },
                paragraphMarkTextStyle: { bl: 1, it: 1, fs: 14, cl: { rgb: '#FF0000' } },
            },
        };
        const { viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Hello', {
            body: { paragraphs: [paragraph], textRuns: [{ st: 0, ed: 6, ts: { fs: 10 } }] },
        });
        const config = (index: number) => getFontCreateConfig(index, viewModel, paragraphNode, sectionBreakConfig, paragraph);
        expect(config(5).textStyle).toMatchObject({ bl: 1, it: 1, fs: 14, cl: { rgb: '#FF0000' } });
        expect(config(0).textStyle).toMatchObject({ ff: 'Arial', fs: 10 });
        expect(config(0).textStyle.bl).toBeUndefined();
        expect(config(0).textStyle.it).toBeUndefined();
        expect(config(0).textStyle.cl).toBeUndefined();
    });

    it.each([undefined, { s: BooleanNumber.FALSE }, { s: BooleanNumber.TRUE }])('preserves authored hyperlink underline %j in the real font path', (ul) => {
        clearFontCreateConfigCache();
        const paragraph = { startIndex: 4, paragraphId: 'mail-paragraph', paragraphStyle: { textStyle: { cl: { rgb: '#123456' } } } };
        const { dataModel, viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Mail', {
            body: {
                paragraphs: [paragraph],
                textRuns: [{ st: 0, ed: 4, ts: { ul, fs: 11 } }],
                customRanges: [{ startIndex: 0, endIndex: 3, rangeId: 'mail', rangeType: CustomRangeType.HYPERLINK, properties: { url: 'mailto:test@example.test', textStyleMode: 'text' } }],
            },
        });
        const before = JSON.stringify(dataModel.getSnapshot());
        const result = getFontCreateConfig(0, viewModel, paragraphNode, sectionBreakConfig, paragraph);
        expect(result.textStyle.ul).toEqual(ul);
        expect(result.textStyle.cl).toEqual({ rgb: '#123456' });
        expect(JSON.stringify(dataModel.getSnapshot())).toBe(before);
    });

    it.each([true, false])('keeps marker and hyperlink font caches separate with marker first %s', (markerFirst) => {
        clearFontCreateConfigCache();
        const paragraph = { startIndex: 4, paragraphId: 'linked-paragraph' };
        const { viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Link', {
            body: {
                paragraphs: [paragraph],
                textRuns: [{ st: 0, ed: 4, ts: { fs: 18, cl: { rgb: '#123456' } } }],
                customRanges: [{ startIndex: 0, endIndex: 3, rangeId: 'link', rangeType: CustomRangeType.HYPERLINK, properties: { url: 'https://example.test' } }],
            },
        });
        for (const marker of [markerFirst, !markerFirst, markerFirst]) {
            const config = getFontCreateConfig(0, viewModel, paragraphNode, sectionBreakConfig, paragraph, !marker);
            expect(config.textStyle.fs).toBe(18);
            expect(config.textStyle.cl).toEqual({ rgb: marker ? '#123456' : 'blue.600' });
            expect(config.textStyle.ul?.s).toBe(marker ? undefined : BooleanNumber.TRUE);
        }
        clearFontCreateConfigCache();
    });

    it('creates default skeleton, prepares section config, and resolves page paths', () => {
        const skeleton = getNullSkeleton();
        const pages = [{ segmentId: 'seg-1' }, { segmentId: 'seg-2' }] as any[];
        setPageParent(pages as any, skeleton as any);
        expect(pages[0].parent).toBe(skeleton);

        const ctx = {
            ...createSectionLayoutContext({
                documentFlavor: DocumentFlavor.MODERN,
                pageSize: { width: 800, height: 1000 },
                balanceSingleByteDoubleByteWidth: BooleanNumber.TRUE,
                marginLeft: 20,
                marginRight: 20,
                marginTop: 20,
                marginBottom: 20,
                renderConfig: {},
                defaultHeaderId: 'document-header',
                defaultFooterId: 'document-footer',
            }, [{
                sectionId: 'first',
                sectionType: SectionType.CONTINUOUS,
                pageSize: { width: 900, height: 1200 },
                marginLeft: 30,
                marginRight: 40,
                renderConfig: { isRenderStyle: BooleanNumber.TRUE },
                defaultHeaderId: 'section-header',
                defaultFooterId: 'section-footer',
                evenPageHeaderId: 'section-even-header',
                evenPageFooterId: 'section-even-footer',
                firstPageHeaderId: 'section-first-header',
                firstPageFooterId: 'section-first-footer',
            }, { sectionId: 'second', sectionType: SectionType.CONTINUOUS }]),
            modernPageWidth: 390,
            modernHorizontalMargin: 20,
        };

        const sectionConfig = prepareSectionBreakConfig(ctx as any, 0);
        expect(sectionConfig.pageSize?.width).toBe(390);
        expect(sectionConfig.marginLeft).toBe(20);
        expect(sectionConfig.marginRight).toBe(20);
        expect(sectionConfig.balanceSingleByteDoubleByteWidth).toBe(BooleanNumber.TRUE);
        expect(sectionConfig.headerIds).toEqual({
            defaultHeaderId: '',
            evenPageHeaderId: '',
            firstPageHeaderId: '',
        });
        expect(sectionConfig.footerIds).toEqual({
            defaultFooterId: '',
            evenPageFooterId: '',
            firstPageFooterId: '',
        });
        expect(sectionConfig.evenAndOddHeaders).toBe(BooleanNumber.FALSE);
        expect(sectionConfig.useFirstPageHeaderFooter).toBe(BooleanNumber.FALSE);

        const desktopSectionConfig = prepareSectionBreakConfig({
            ...ctx,
            modernPageWidth: undefined,
            modernHorizontalMargin: undefined,
        } as any, 0);
        expect(desktopSectionConfig.pageSize?.width).toBe(800);
        expect(desktopSectionConfig.marginLeft).toBe(30);
        expect(desktopSectionConfig.marginRight).toBe(40);
        expect(desktopSectionConfig.declaredMargins).toBeUndefined();
        expect(sectionConfig.declaredMargins).toBeUndefined();

        const multiSectionModernCtx = createSectionLayoutContext({
            documentFlavor: DocumentFlavor.MODERN,
            pageSize: { width: 800, height: 1000 },
        }, [{
            sectionId: 'first',
            marginLeft: 28.4,
            marginRight: 32,
            marginTop: 44,
            marginBottom: 48,
        }, {
            sectionId: 'second',
            marginLeft: 66.2,
            marginRight: 72,
            marginTop: 90,
            marginBottom: 96,
        }]);
        const modernSection1Config = prepareSectionBreakConfig(multiSectionModernCtx as never, 1);
        expect(modernSection1Config.marginLeft).toBe(28.4);
        expect(modernSection1Config.marginRight).toBe(32);
        expect(modernSection1Config.marginTop).toBe(90);
        expect(modernSection1Config.marginBottom).toBe(96);
        expect(modernSection1Config.declaredMargins).toEqual({
            marginTop: 90,
            marginBottom: 96,
            marginLeft: 66.2,
            marginRight: 72,
        });

        const zeroMarginModernCtx = {
            ...createSectionLayoutContext({
                documentFlavor: DocumentFlavor.MODERN,
                pageSize: { width: 800, height: 1000 },
            }, [{
                sectionId: 'first',
                marginLeft: 0,
                marginRight: 0,
            }, {
                sectionId: 'second',
                marginLeft: 40,
                marginRight: 50,
            }]),
            modernHorizontalMargin: 0,
        };
        const zeroModernSection0 = prepareSectionBreakConfig(zeroMarginModernCtx as never, 0);
        const zeroModernSection1 = prepareSectionBreakConfig(zeroMarginModernCtx as never, 1);
        expect(zeroModernSection0.marginLeft).toBe(0);
        expect(zeroModernSection0.marginRight).toBe(0);
        expect(zeroModernSection0.declaredMargins).toBeUndefined();
        expect(zeroModernSection1.marginLeft).toBe(0);
        expect(zeroModernSection1.marginRight).toBe(0);
        expect(zeroModernSection1.declaredMargins?.marginLeft).toBe(40);
        expect(zeroModernSection1.declaredMargins?.marginRight).toBe(50);

        const defaultFirstSectionModernCtx = createSectionLayoutContext({
            documentFlavor: DocumentFlavor.MODERN,
            pageSize: { width: 800, height: 1000 },
        }, [{
            sectionId: 'first',
        }, {
            sectionId: 'second',
            marginLeft: 66.2,
            marginRight: 72,
        }]);
        const modernSection0Default = prepareSectionBreakConfig(defaultFirstSectionModernCtx as never, 0);
        const modernSection1Default = prepareSectionBreakConfig(defaultFirstSectionModernCtx as never, 1);
        expect(modernSection1Default.marginLeft).toBe(modernSection0Default.marginLeft);
        expect(modernSection1Default.marginRight).toBe(modernSection0Default.marginRight);
        expect(modernSection1Default.declaredMargins?.marginLeft).toBe(66.2);

        const multiSectionTraditionalCtx = createSectionLayoutContext({
            documentFlavor: DocumentFlavor.TRADITIONAL,
            pageSize: { width: 800, height: 1000 },
        }, [{
            sectionId: 'first',
            marginLeft: 28.4,
            marginRight: 32,
        }, {
            sectionId: 'second',
            marginLeft: 66.2,
            marginRight: 72,
        }]);
        const traditionalSection1 = prepareSectionBreakConfig(multiSectionTraditionalCtx as never, 1);
        expect(traditionalSection1.marginLeft).toBe(66.2);
        expect(traditionalSection1.marginRight).toBe(72);
        expect(traditionalSection1.declaredMargins).toBeUndefined();

        const dirtyCtx = {
            isDirty: true,
            skeleton: { drawingAnchor: new Map([['a', 1]]) },
        };
        resetContext(dirtyCtx as any);
        expect(dirtyCtx.isDirty).toBe(false);
        expect(dirtyCtx.skeleton.drawingAnchor.size).toBe(0);

        const mergedMax = mergeByV({ a: { v: 1 }, b: 2 }, { a: { v: 3 }, b: 4 }, 'max');
        expect((mergedMax as any).a.v).toBe(3);
        const mergedMin = mergeByV({ a: { v: 5 } }, { a: { v: 3 } }, 'min');
        expect((mergedMin as any).a.v).toBe(3);

        const pageCell = { id: 'cell-page' };
        const columnPage = { id: 'column-page' };
        const root = {
            pages: [
                {
                    id: 'page-0',
                    skeTables: new Map([
                        ['t1', { rows: [{ cells: [pageCell] }] }],
                    ]),
                    skeColumnGroups: new Map([
                        ['cg1', { columns: [{ page: columnPage }] }],
                    ]),
                },
            ],
        };
        expect(getPageFromPath(root as any, ['pages', 0])).toBe(root.pages[0]);
        expect(getPageFromPath(root as any, ['pages', 0, 'skeTables', 't1', 'rows', 0, 'cells', 0])).toBe(pageCell);
        expect(getPageFromPath(root as any, ['pages', 0, 'skeColumnGroups', 'cg1', 'columns', 0, 'page'])).toBe(columnPage);
        expect(getPageFromPath(root as any, ['skeTables', 't1', 'rows', 0, 'cells', 0])).toBeNull();
    });

    it('DOCX golden e2e inherits header and footer references from the previous traditional section', () => {
        const sections = [
            { sectionId: 'section_1', defaultHeaderId: 'header-section-1' },
            { sectionId: 'section_2' },
        ];
        const ctx = createSectionLayoutContext({ documentFlavor: DocumentFlavor.TRADITIONAL, defaultHeaderId: 'header-global' }, sections);

        expect(prepareSectionBreakConfig(ctx as any, 1).headerIds?.defaultHeaderId).toBe('header-section-1');
    });

    it('DOCX golden e2e does not inherit the title-page flag into a traditional section', () => {
        const sections = [
            { sectionId: 'cover', useFirstPageHeaderFooter: BooleanNumber.TRUE },
            { sectionId: 'body' },
        ];
        const ctx = createSectionLayoutContext({ documentFlavor: DocumentFlavor.TRADITIONAL, useFirstPageHeaderFooter: BooleanNumber.TRUE }, sections);

        expect(prepareSectionBreakConfig(ctx as any, 0).useFirstPageHeaderFooter).toBe(BooleanNumber.TRUE);
        expect(prepareSectionBreakConfig(ctx as any, 1).useFirstPageHeaderFooter).toBe(BooleanNumber.FALSE);
    });

    it('keeps a traditional section without an explicit grid off the line grid', () => {
        const ctx = createSectionLayoutContext({ documentFlavor: DocumentFlavor.TRADITIONAL }, [{ sectionId: 'section_1', linePitch: 24 }]);

        const sectionConfig = prepareSectionBreakConfig(ctx as any, 0);
        expect(sectionConfig.linePitch).toBe(24);
        expect(sectionConfig.gridType).toBe(GridType.DEFAULT);
    });

    it('iterates document skeleton lines with nested table and column layout context', () => {
        const page = {
            marginLeft: 60,
            marginRight: 40,
            marginTop: 10,
            pageHeight: 800,
            pageWidth: 600,
            sections: [createLineSection(1, 5, 100)],
            skeTables: new Map([['table-1', {
                tableId: 'table-1',
                left: 100,
                top: 40,
                width: 300,
                rows: [{
                    top: 0,
                    cells: [{
                        left: 20,
                        marginLeft: 3,
                        marginRight: 2,
                        marginTop: 4,
                        pageWidth: 200,
                        sections: [createLineSection(2, 7, 80)],
                    }],
                }],
            }]]),
            skeColumnGroups: new Map([['column-group-1', {
                columnGroupId: 'column-group-1',
                left: 20,
                top: 120,
                columns: [{
                    left: 200,
                    top: 0,
                    width: 300,
                    page: {
                        marginLeft: 0,
                        marginRight: 0,
                        marginTop: 0,
                        pageHeight: 80,
                        pageWidth: 160,
                        sections: [createLineSection(3, 10, 120)],
                    },
                }],
            }]]),
        };

        const contexts: unknown[] = [];
        documentSkeletonLineIterator([page as any], {
            docsLeft: 0,
            pageMarginTop: 30,
            tableCellInsetX: 6,
            unitId: 'doc-1',
        }, (context) => contexts.push({
            paragraphIndex: context.line.paragraphIndex,
            pageIndex: context.pageIndex,
            pageLeft: context.pageLeft,
            sectionTop: context.sectionTop,
            source: context.source,
            visualLeft: context.visualLeft,
            visualWidth: context.visualWidth,
            clipLeft: context.clipLeft,
            clipRight: context.clipRight,
        }));

        expect(contexts).toEqual([
            {
                clipLeft: undefined,
                clipRight: undefined,
                pageIndex: 0,
                pageLeft: 60,
                paragraphIndex: 1,
                sectionTop: 10,
                source: 'page',
                visualLeft: 65,
                visualWidth: 495,
            },
            {
                clipLeft: 160,
                clipRight: 378,
                pageIndex: 0,
                pageLeft: 183,
                paragraphIndex: 2,
                sectionTop: 54,
                source: 'table-cell',
                visualLeft: 189,
                visualWidth: 183,
            },
            {
                clipLeft: undefined,
                clipRight: undefined,
                pageIndex: 0,
                pageLeft: 280,
                paragraphIndex: 3,
                sectionTop: 130,
                source: 'column',
                visualLeft: 290,
                visualWidth: 290,
            },
        ]);
    });

    it('retains lines in horizontally hidden cells and their nested columns for unclipped queries', () => {
        const page = {
            marginLeft: 10,
            marginRight: 10,
            marginTop: 10,
            pageHeight: 800,
            pageWidth: 200,
            sections: [createLineSection(1, 0, 180)],
            skeTables: new Map([['table', {
                tableId: 'table',
                left: 0,
                top: 40,
                width: 300,
                rows: [{
                    top: 3,
                    cells: [{
                        left: 100,
                        marginLeft: 3,
                        marginRight: 2,
                        marginTop: 4,
                        pageWidth: 100,
                        cellTextDirection: 'tbRlV',
                        sections: [createLineSection(2, 0, 80)],
                        skeColumnGroups: new Map([['nested', {
                            left: 0,
                            top: 8,
                            columns: [{
                                left: 0,
                                top: 2,
                                width: 90,
                                page: {
                                    marginLeft: 2,
                                    marginRight: 2,
                                    marginTop: 1,
                                    sections: [createLineSection(3, 0, 86)],
                                },
                            }],
                        }]]),
                    }],
                }],
            }]]),
        } as unknown as IDocumentSkeletonPage;
        const viewport = vi.fn(() => ({ contentWidth: 300, scrollLeft: 0, viewportWidth: 20 }));
        setDocsTableRenderViewportProvider(viewport);
        onTestFinished(() => setDocsTableRenderViewportProvider(null));

        const visible: number[] = [];
        documentSkeletonLineIterator([page], {}, ({ line }) => visible.push(line.paragraphIndex));
        expect(visible).toEqual([1]);

        viewport.mockClear();
        const unclipped: Array<[number, number, boolean]> = [];
        documentSkeletonLineIterator([page], { includeUnclippedDescendants: true }, ({ line, sectionTop, hasAncestorTransform }) => {
            unclipped.push([line.paragraphIndex, sectionTop, !!hasAncestorTransform]);
        });
        expect(unclipped).toEqual([[1, 10, false], [2, 57, false], [3, 68, true]]);
        expect(viewport).not.toHaveBeenCalled();
    });

    it('iterates top-level and column nested tables with document geometry', () => {
        const page = {
            marginLeft: 60,
            marginRight: 40,
            marginTop: 10,
            pageHeight: 800,
            pageWidth: 600,
            sections: [createLineSection(1, 5, 100)],
            skeTables: new Map([['table-1', {
                tableId: 'table-1',
                left: 100,
                top: 40,
                width: 300,
                height: 44,
                rows: [{
                    top: 0,
                    height: 44,
                    index: 0,
                    cells: [{
                        left: 20,
                        marginLeft: 3,
                        marginRight: 2,
                        marginTop: 4,
                        marginBottom: 5,
                        pageWidth: 200,
                        pageHeight: 44,
                        sections: [createLineSection(2, 7, 80)],
                    }],
                }],
            }]]),
            skeColumnGroups: new Map([['column-group-1', {
                columnGroupId: 'column-group-1',
                left: 20,
                top: 120,
                columns: [{
                    left: 200,
                    top: 8,
                    width: 300,
                    page: {
                        marginLeft: 4,
                        marginRight: 6,
                        marginTop: 6,
                        pageHeight: 80,
                        pageWidth: 160,
                        sections: [createLineSection(3, 10, 120)],
                        skeTables: new Map([['nested-table-1', {
                            tableId: 'nested-table-1',
                            left: 12,
                            top: 14,
                            width: 120,
                            height: 36,
                            rows: [{
                                top: 0,
                                height: 36,
                                index: 0,
                                cells: [{
                                    left: 10,
                                    marginLeft: 2,
                                    marginRight: 3,
                                    marginTop: 5,
                                    marginBottom: 4,
                                    pageWidth: 60,
                                    pageHeight: 36,
                                    sections: [createLineSection(4, 9, 50)],
                                }],
                            }],
                        }]]),
                    },
                }],
            }]]),
        };

        const tables = Array.from(documentSkeletonTableIterator([page as any], {
            docsLeft: 7,
            docsTop: 9,
            pageMarginTop: 30,
            tableCellInsetX: 6,
            unitId: 'doc-1',
        }));

        expect(tables.map((context) => ({
            cells: context.cells.map((cell) => ({
                cellRect: cell.cellRect,
                clipLeft: cell.clipLeft,
                clipRight: cell.clipRight,
                visualLeft: cell.visualLeft,
                visualWidth: cell.visualWidth,
            })),
            pageIndex: context.pageIndex,
            source: context.source,
            tableId: context.table.tableId,
            tableRect: context.tableRect,
        }))).toEqual([
            {
                cells: [{
                    cellRect: { bottom: 98, left: 190, right: 385, top: 63 },
                    clipLeft: 167,
                    clipRight: 385,
                    visualLeft: 196,
                    visualWidth: 183,
                }],
                pageIndex: 0,
                source: 'page',
                tableId: 'table-1',
                tableRect: { bottom: 103, left: 167, right: 467, top: 59 },
            },
            {
                cells: [{
                    cellRect: { bottom: 199, left: 315, right: 370, top: 172 },
                    clipLeft: 303,
                    clipRight: 370,
                    visualLeft: 321,
                    visualWidth: 43,
                }],
                pageIndex: 0,
                source: 'column',
                tableId: 'nested-table-1',
                tableRect: { bottom: 203, left: 303, right: 423, top: 167 },
            },
        ]);
    });

    it('iterates header tables with the root page margins and header content offset', () => {
        const header = {
            height: 80,
            marginBottom: 5,
            marginLeft: 0,
            marginRight: 0,
            marginTop: 24,
            pageHeight: 100,
            pageWidth: 440,
            sections: [],
            skeTables: new Map([['header-table-1', {
                tableId: 'header-table-1',
                height: 30,
                left: 0,
                rows: [],
                top: 0,
                width: 120,
            }]]),
        };
        const page = {
            footerId: 'footer-1',
            headerId: 'header-1',
            marginBottom: 100,
            marginLeft: 80,
            marginRight: 80,
            marginTop: 100,
            pageHeight: 600,
            pageWidth: 600,
            sections: [],
            skeTables: new Map(),
        };

        const tables = Array.from(documentSkeletonTableIterator([page as any], {
            docsLeft: 10,
            docsTop: 20,
            skeHeaders: new Map([['header-1', new Map([[600, header as any]])]]),
        }));

        expect(tables.map((context) => ({
            pageIndex: context.pageIndex,
            pageLeft: context.pageLeft,
            pageTop: context.pageTop,
            source: context.source,
            tableId: context.tableId,
            tableRect: context.tableRect,
        }))).toEqual([{
            pageIndex: 0,
            pageLeft: 90,
            pageTop: 44,
            source: 'header',
            tableId: 'header-table-1',
            tableRect: {
                bottom: 74,
                left: 90,
                right: 210,
                top: 44,
            },
        }]);
    });

    it('iterates tables nested inside cells after their parent table', () => {
        const innerTable = {
            tableId: 'inner-table',
            height: 20,
            left: 8,
            rows: [],
            top: 6,
            width: 40,
        };
        const page = {
            marginLeft: 10,
            marginTop: 20,
            pageHeight: 400,
            sections: [],
            skeTables: new Map([['outer-table', {
                tableId: 'outer-table',
                height: 80,
                left: 5,
                rows: [{
                    top: 3,
                    cells: [{
                        left: 4,
                        marginLeft: 2,
                        marginTop: 1,
                        pageHeight: 60,
                        pageWidth: 90,
                        sections: [],
                        skeTables: new Map([['inner-table', innerTable]]),
                    }],
                }],
                top: 7,
                width: 100,
            }]]),
        };

        const tables = documentSkeletonTableIterator([page as any], {
            docsLeft: 100,
            docsTop: 200,
            includeCells: false,
        });

        expect(tables.map(({ source, tableId, tableRect }) => ({ source, tableId, tableRect }))).toEqual([
            {
                source: 'page',
                tableId: 'outer-table',
                tableRect: { bottom: 307, left: 115, right: 215, top: 227 },
            },
            {
                source: 'table-cell',
                tableId: 'inner-table',
                tableRect: { bottom: 257, left: 129, right: 169, top: 237 },
            },
        ]);
    });

    it('uses the accumulated height of preceding pages for table coordinates', () => {
        const createPageWithTable = (pageHeight: number, tableId: string) => {
            const { page } = createPageSkeleton();
            page.marginBottom = 20;
            page.marginLeft = 30;
            page.marginRight = 30;
            page.marginTop = 20;
            page.pageHeight = pageHeight;
            page.pageWidth = 300;
            page.sections = [];
            page.skeTables = new Map([[tableId, {
                tableId,
                height: 30,
                left: 10,
                rows: [],
                top: 15,
                width: 100,
            }]]);
            return page;
        };

        const tables = documentSkeletonTableIterator([
            createPageWithTable(400, 'short-page-table'),
            createPageWithTable(700, 'tall-page-table'),
        ], {
            docsTop: 8,
            pageMarginTop: 12,
        });

        expect(tables.map(({ pageIndex, tableId, tableRect }) => ({
            pageIndex,
            tableId,
            top: tableRect.top,
        }))).toEqual([
            { pageIndex: 0, tableId: 'short-page-table', top: 43 },
            { pageIndex: 1, tableId: 'tall-page-table', top: 455 },
        ]);
    });

    it('resolves column child page offsets from skeleton parents', () => {
        const columnPage = {};
        const column = {
            left: 60,
            page: columnPage,
            top: 4,
        };
        const columnGroup = {
            columnGroupId: 'cg-1',
            columns: [column],
            left: 20,
            top: 30,
        };
        (columnPage as { parent?: unknown }).parent = column;
        (column as { parent?: unknown }).parent = columnGroup;

        expect(getDocumentSkeletonNestedPageOffset(columnPage as never)).toEqual({
            left: 80,
            top: 34,
        });
        expect(getDocumentSkeletonNestedPageOffset({ parent: { cells: [] } } as never)).toBeUndefined();
    });

    it('compares nested column page paths within the same column group', () => {
        const firstColumn = {
            path: ['pages', 0, 'skeColumnGroups', 'cg-1', 'columns', 0, 'page'],
        };
        const secondColumn = {
            path: ['pages', 0, 'skeColumnGroups', 'cg-1', 'columns', 1, 'page'],
        };
        const otherGroup = {
            path: ['pages', 0, 'skeColumnGroups', 'cg-2', 'columns', 0, 'page'],
        };
        const body = {
            path: ['pages', 0],
        };

        expect(compareDocumentSkeletonNestedPagePathOrder(firstColumn as never, secondColumn as never)).toBe(true);
        expect(compareDocumentSkeletonNestedPagePathOrder(secondColumn as never, firstColumn as never)).toBe(false);
        expect(compareDocumentSkeletonNestedPagePathOrder(firstColumn as never, otherGroup as never)).toBeUndefined();
        expect(compareDocumentSkeletonNestedPagePathOrder(firstColumn as never, body as never)).toBeUndefined();
    });

    it('parses nested column page paths through one shared helper', () => {
        expect(getDocumentSkeletonColumnPagePathInfo({
            path: ['pages', 2, 'skeColumnGroups', 'cg-1', 'columns', 3, 'page'],
        })).toEqual({
            columnGroupId: 'cg-1',
            columnIndex: 3,
            pageIndex: 2,
        });
        expect(getDocumentSkeletonColumnPagePathInfo({
            path: ['pages', 2, 'skeTables', 'table-1', 'rows', 0, 'cells', 0],
        })).toBeUndefined();
    });

    it.each(['page', 'section', 'column'] as const)('keeps an empty %s from consuming editable source positions', (container) => {
        const first = createPageSkeleton();
        const blank = createPageSkeleton();
        const last = createPageSkeleton();
        for (const item of [first, blank, last]) {
            item.page.skeTables.clear();
            item.column.lines = [item.line1];
        }
        if (container === 'page') {
            blank.page.sections = [];
        } else if (container === 'section') {
            blank.section.columns = [];
        } else {
            blank.column.lines = [];
        }
        const pages = [first.page, blank.page, last.page];

        updateBlockIndex(pages);

        expect([first.page.st, first.page.ed]).toEqual([0, 2]);
        expect([blank.page.st, blank.page.ed]).toEqual([3, 2]);
        expect([last.page.st, last.page.ed]).toEqual([3, 5]);
        expect(pages.findIndex((page) => page.st <= 3 && page.ed >= 3)).toBe(2);
    });

    it('does not join adjacent paragraph borders with different compound styles', () => {
        const border: IParagraphBorder = {
            color: { rgb: '#000000' },
            width: 4,
            padding: 1,
            dashStyle: DashStyleType.SOLID,
            style: 'thinThickSmallGap',
        };

        expect(hasSameParagraphBorderSet(
            { borderBottom: border },
            { borderBottom: { ...border } }
        )).toBe(true);
        expect(hasSameParagraphBorderSet(
            { borderBottom: border },
            { borderBottom: { ...border, style: 'double' } }
        )).toBe(false);
    });

    it.each([
        DocumentFlavor.TRADITIONAL,
        DocumentFlavor.MODERN,
        DocumentFlavor.UNSPECIFIED,
        DocumentFlavor.DRAWINGML,
    ].flatMap((documentFlavor) => ['\t', ' ', '\u3000'].map((content) => ({ documentFlavor, content }))))(
        'keeps the font baseline of a completed whitespace line (flavor: $documentFlavor, content: $content)',
        ({ documentFlavor, content }) => {
            const { page, line1, divide1 } = createPageSkeleton();
            line1.lineHeight = 18;
            line1.contentHeight = 12;
            line1.divides = [{
                ...divide1,
                isFull: true,
                glyphGroup: [7, 10].map((ascent) => ({
                    ...divide1.glyphGroup[0],
                    content,
                    raw: content,
                    bBox: { ba: ascent, bd: 2 },
                })),
            }];

            updateBlockIndex([page], -1, getDocumentCompatibilityPolicy(documentFlavor));

            expect(line1.asc).toBe(10);
            expect(line1.dsc).toBe(2);
            expect(line1.lineHeight).toBe(18);
            expect(line1.contentHeight).toBe(12);
        }
    );

    it.each(['\t', ' ', '\u3000'])('preserves an invisible zero-height whitespace line (%s)', (content) => {
        const { page, line1, divide1 } = createPageSkeleton();
        line1.lineHeight = 0;
        line1.contentHeight = 0;
        line1.divides = [{
            ...divide1,
            isFull: true,
            glyphGroup: [{ ...divide1.glyphGroup[0], content, raw: content, bBox: { ba: 10, bd: 2 } }],
        }];

        updateBlockIndex([page], -1, getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL));

        expect(line1.asc).toBe(0);
        expect(line1.dsc).toBe(0);
        expect(line1.lineHeight).toBe(0);
    });

    it.each(['\t', ' ', '\u3000'])('keeps oversized whitespace out of a visible line baseline (%s)', (content) => {
        const { page, line1, divide1 } = createPageSkeleton();
        line1.contentHeight = 4;
        line1.divides = [{
            ...divide1,
            isFull: true,
            glyphGroup: [
                { ...divide1.glyphGroup[0], content, raw: content, bBox: { ba: 90, bd: 20 } },
                { ...divide1.glyphGroup[0], content: 'T', raw: 'T', bBox: { ba: 3, bd: 1 } },
            ],
        }];

        updateBlockIndex([page], -1, getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL));

        expect(line1.asc).toBe(3);
        expect(line1.dsc).toBe(1);
        expect(line1.contentHeight).toBe(4);
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
        [CustomRangeType.FOOTNOTE, CustomRangeType.ENDNOTE].flatMap((rangeType) =>
            [undefined, BaselineOffset.NORMAL, BaselineOffset.SUBSCRIPT, BaselineOffset.SUPERSCRIPT].map((va) =>
                ({ documentFlavor, rangeType, va })))))('preserves authored note marker alignment and its default ($documentFlavor/$rangeType/$va)', ({ documentFlavor, rangeType, va }) => {
        const paragraph = { startIndex: 2, paragraphId: 'note-marker' };
        const { viewModel, dataModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('A\uFFFC', {
            documentStyle: { documentFlavor },
            body: {
                paragraphs: [paragraph],
                textRuns: [{ st: 1, ed: 2, ts: { fs: 16, cl: { rgb: '#123456' }, ...va == null ? {} : { va } } }],
                customRanges: [{ rangeId: 'note-marker', rangeType, startIndex: 1, endIndex: 1, wholeEntity: true, properties: { noteId: 'note' } }],
            },
            notes: { note: { noteId: 'note', type: rangeType === CustomRangeType.FOOTNOTE ? 'footnote' : 'endnote', body: { dataStream: 'Note\r\n', paragraphs: [{ startIndex: 4 }], sectionBreaks: [{ startIndex: 5 }] } } },
        });
        try {
            const config = getFontCreateConfig(1, viewModel, paragraphNode, sectionBreakConfig, paragraph);
            const expected = va ?? BaselineOffset.SUPERSCRIPT;
            expect(config.textStyle).toMatchObject({ fs: 16, va: expected, cl: { rgb: '#123456' } });
            expect(config.fontStyle.originFontSize).toBe(16);
            if (expected === BaselineOffset.NORMAL) {
                expect(config.fontStyle.fontSize).toBe(16);
            } else {
                expect(config.fontStyle.fontSize).toBeLessThan(16);
            }
        } finally {
            viewModel.dispose();
            dataModel.dispose();
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
        [CustomRangeType.FOOTNOTE, CustomRangeType.ENDNOTE].flatMap((rangeType) =>
            ['paragraph', 'character'].map((source) => ({ documentFlavor, rangeType, source }))))
    )('resolves inherited note marker formatting before the range default ($documentFlavor/$rangeType/$source)', ({ documentFlavor, rangeType, source }) => {
        const paragraph = { startIndex: 2, paragraphId: 'inherited-note-marker', styleId: 'NoteParagraph' };
        const { viewModel, dataModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('A\uFFFC', {
            documentStyle: { documentFlavor },
            styles: {
                Base: { name: 'Base', type: source === 'paragraph' ? DocStyleType.paragraph : DocStyleType.character, textStyle: { va: BaselineOffset.NORMAL, fs: 15, cl: { rgb: '#654321' } } },
                NoteParagraph: { name: 'Note Paragraph', type: DocStyleType.paragraph, ...source === 'paragraph' ? { basedOn: 'Base' } : {} },
                NoteCharacter: { name: 'Note Character', type: DocStyleType.character, ...source === 'character' ? { basedOn: 'Base' } : {} },
            },
            body: {
                paragraphs: [paragraph],
                textRuns: [{ st: 1, ed: 2, sId: 'NoteCharacter' }],
                customRanges: [{ rangeId: 'note-marker', rangeType, startIndex: 1, endIndex: 1, wholeEntity: true, properties: { noteId: 'note' } }],
            },
            notes: { note: { noteId: 'note', type: rangeType === CustomRangeType.FOOTNOTE ? 'footnote' : 'endnote', body: { dataStream: 'Note\r\n', paragraphs: [{ startIndex: 4 }], sectionBreaks: [{ startIndex: 5 }] } } },
        });
        try {
            const config = getFontCreateConfig(1, viewModel, paragraphNode, sectionBreakConfig, paragraph);
            expect(config.textStyle).toMatchObject({ va: BaselineOffset.NORMAL, fs: 15, cl: { rgb: '#654321' } });
            expect(config.fontStyle.fontSize).toBe(15);
        } finally {
            viewModel.dispose();
            dataModel.dispose();
        }
    });

    it.each([10, 18])('uses current named paragraph and character styles in the font path (%s)', (size) => {
        clearFontCreateConfigCache();
        const paragraph = { startIndex: 5, paragraphId: 'named-font', styleId: 'quote', paragraphStyle: {} };
        const { viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Hello', {
            styles: {
                base: { name: 'Base', type: DocStyleType.paragraph, textStyle: { ff: 'Courier New', fs: size } },
                quote: { name: 'Quote', type: DocStyleType.paragraph, basedOn: 'base', textStyle: { it: 1 } },
                emphasisBase: { name: 'Emphasis Base', type: DocStyleType.character, textStyle: { cl: { rgb: '#123456' } } },
                emphasis: { name: 'Emphasis', type: DocStyleType.character, basedOn: 'emphasisBase', textStyle: { bl: 1 } },
            },
            body: { paragraphs: [paragraph], textRuns: [{ st: 0, ed: 5, sId: 'emphasis', ts: { bl: 0 } }] },
        });
        const result = getFontCreateConfig(0, viewModel, paragraphNode, sectionBreakConfig, paragraph);
        expect(result.textStyle).toMatchObject({ ff: 'Courier New', fs: size, it: 1, bl: 0, cl: { rgb: '#123456' } });
    });

    it.each(wordDirectoryHyperlinks.cases)('matches Word hyperlink typography in cached directories ($id/$mode)', (fixture) => {
        clearFontCreateConfigCache();
        const model = fixture.model as unknown as IDocumentData;
        const { dataModel, viewModel, sectionBreakConfig } = createParagraphLayoutTestBed('', fixture.model);
        const before = JSON.stringify(dataModel.getSnapshot());
        const paragraphs = viewModel.getChildren().flatMap((section) => section.children);
        for (const { offset, expected } of fixture.samples) {
            const node = paragraphs.find((node) => node.contentStartIndex <= offset && node.endIndex >= offset)!;
            const paragraph = model.body!.paragraphs!.find((paragraph) => paragraph.startIndex >= offset)!;
            const { textStyle } = getFontCreateConfig(offset - node.contentStartIndex, viewModel, node, sectionBreakConfig, paragraph);
            expect(textStyle.cl?.rgb ?? '#000000').toBe(expected.rgb);
            expect(textStyle.fs).toBe(expected.size);
            expect(textStyle.bl ?? BooleanNumber.FALSE).toBe(expected.bold ? BooleanNumber.TRUE : BooleanNumber.FALSE);
            expect(textStyle.ul?.s ?? BooleanNumber.FALSE).toBe(expected.underlined ? BooleanNumber.TRUE : BooleanNumber.FALSE);
        }
        expect(JSON.stringify(dataModel.getSnapshot())).toBe(before);
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('resolves imported default theme fonts without overriding authored fonts (%s)', (documentFlavor) => {
        const paragraph = { startIndex: 2, paragraphId: 'default-theme-font' };
        const { dataModel, viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('AB', {
            documentStyle: { documentFlavor, defaultFontTheme: 'minor' },
            body: { paragraphs: [paragraph], textRuns: [{ st: 0, ed: 1, ts: {} }, { st: 1, ed: 2, ts: { ff: 'Arial' } }] },
        });
        sectionBreakConfig.localeService.setLocale(LocaleType.ZH_CN);
        try {
            const before = JSON.stringify(dataModel.getSnapshot());
            expect(getFontCreateConfig(0, viewModel, paragraphNode, sectionBreakConfig, paragraph).fontStyle.fontFamily).toBe('等线');
            expect(getFontCreateConfig(1, viewModel, paragraphNode, sectionBreakConfig, paragraph).fontStyle.fontFamily).toBe('Arial');
            clearFontCreateConfigCache();
            dataModel.documentStyle.latinFontScheme = { minor: 'Georgia' };
            expect(getFontCreateConfig(0, viewModel, paragraphNode, sectionBreakConfig, paragraph).fontStyle.fontFamily).toBe('Georgia');
            dataModel.documentStyle.latinFontScheme = undefined;
            expect(JSON.stringify(dataModel.getSnapshot())).toBe(before);
        } finally {
            viewModel.dispose();
            dataModel.dispose();
            clearFontCreateConfigCache();
        }
    });

    it.each([
        ['zh-CN', 'Hans'],
        ['zh-TW', 'Hant'],
        ['zh-HK', 'Hant'],
        ['zh-Hans-TW', 'Hans'],
        ['zh-Hant-CN', 'Hant'],
        ['ja-JP', 'Jpan'],
        ['ko-KR', 'Hang'],
    ])('resolves inherited East Asian theme fonts for %s without replacing Latin fonts', (language, script) => {
        for (const documentFlavor of [DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN]) {
            clearFontCreateConfigCache();
            const paragraph = { startIndex: 3, paragraphId: 'theme-font', styleId: 'heading' };
            const { dataModel, viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('A中B', {
                documentStyle: {
                    documentFlavor,
                    textStyle: { ff: 'Century', eastAsiaFontTheme: 'minor', altLang: language },
                    eastAsiaFontScheme: {
                        major: { scriptFonts: { Hans: 'Major Hans', Hant: 'Major Hant', Jpan: 'Major Jpan', Hang: 'Major Hang' } },
                        minor: { fontFamily: 'Minor East Asian' },
                    },
                },
                styles: { heading: { name: 'Heading', type: DocStyleType.paragraph, textStyle: { eastAsiaFontTheme: 'major' } } },
                body: { paragraphs: [paragraph], textRuns: [{ st: 0, ed: 3, ts: {} }] },
            });
            const before = JSON.stringify(dataModel.getSnapshot());
            for (const index of [0, 1, 2]) {
                expect(getFontCreateConfig(index, viewModel, paragraphNode, sectionBreakConfig, paragraph).textStyle)
                    .toMatchObject({ ff: 'Century', eastAsiaFontFamily: `Major ${script}`, eastAsiaFontTheme: 'major' });
            }
            expect(JSON.stringify(dataModel.getSnapshot())).toBe(before);
        }
    });

    it.each([
        { language: 'zh-TW', altLang: 'zh-CN', binding: 'major', family: 'Cached', expected: 'Traditional' },
        { language: undefined, altLang: 'en-US', binding: 'major', family: 'Cached', expected: 'Cached' },
        { language: 'zh-CN', altLang: 'zh-CN', binding: null, family: 'Explicit', expected: 'Explicit' },
        { language: 'zh-CN', altLang: 'zh-CN', binding: 'minor', family: 'Cached', expected: 'Explicit Theme EA' },
    ] as const)('honors document theme language, explicit faces and unresolved mappings: %j', ({ language, altLang, binding, family, expected }) => {
        clearFontCreateConfigCache();
        const paragraph = { startIndex: 1, paragraphId: 'theme-override' };
        const { viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('中', {
            documentStyle: {
                textStyle: { ff: 'Century', eastAsiaFontTheme: 'major' },
                eastAsiaFontScheme: {
                    language,
                    major: { scriptFonts: { Hans: 'Simplified', Hant: 'Traditional' } },
                    minor: { fontFamily: 'Explicit Theme EA', scriptFonts: { Hans: 'Unused' } },
                },
            },
            body: { paragraphs: [paragraph], textRuns: [{ st: 0, ed: 1, ts: { eastAsiaFontTheme: binding, eastAsiaFontFamily: family, altLang } }] },
        });
        expect(getFontCreateConfig(0, viewModel, paragraphNode, sectionBreakConfig, paragraph).textStyle)
            .toMatchObject({ ff: 'Century', eastAsiaFontFamily: expected });
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('provides a theme fallback without replacing declared East Asian fonts in %s mode', (documentFlavor) => {
        clearFontCreateConfigCache();
        const paragraph = { startIndex: 1, paragraphId: 'font-fallback' };
        const { dataModel, viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('中', {
            documentStyle: {
                documentFlavor,
                textStyle: { ff: 'Times New Roman', eastAsiaFontFamily: 'DejaVu Sans', eastAsiaFontTheme: null, altLang: 'en-US', fs: 12 },
                eastAsiaFontScheme: { major: {}, minor: { scriptFonts: { Hans: 'Word Minor Hans' } } },
            },
            body: { paragraphs: [paragraph], textRuns: [{ st: 0, ed: 1, ts: {} }] },
        });
        const before = JSON.stringify(dataModel.getSnapshot());
        const config = getFontCreateConfig(0, viewModel, paragraphNode, sectionBreakConfig, paragraph);
        expect(config.textStyle).toMatchObject({ ff: 'Times New Roman', eastAsiaFontFamily: 'DejaVu Sans', eastAsiaFontTheme: null, fs: 12 });
        const glyph = createSkeletonLetterGlyph('中', config);
        const families = glyph.fontStyle!.fontFamily;
        expect(families).toContain('Word Minor Hans');
        expect(families.indexOf('DejaVu Sans')).toBeLessThan(families.indexOf('Word Minor Hans'));
        expect(families.indexOf('Word Minor Hans')).toBeLessThan(families.indexOf('Times New Roman'));
        const continuation = getFontConfigFromLastGlyph(glyph, sectionBreakConfig, {});
        expect(continuation.eastAsiaFontScheme).toBe(sectionBreakConfig.eastAsiaFontScheme);
        expect(createSkeletonLetterGlyph('中', continuation).fontStyle?.fontFamily).toContain('Word Minor Hans');
        expect(JSON.stringify(dataModel.getSnapshot())).toBe(before);
    });

    it('does not invent a fallback without a matching theme script', () => {
        clearFontCreateConfigCache();
        const paragraph = { startIndex: 1, paragraphId: 'font-fallback-missing' };
        const { viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('A', {
            documentStyle: {
                textStyle: { ff: 'Arial', eastAsiaFontFamily: 'Declared', eastAsiaFontTheme: null, altLang: 'en-US' },
                eastAsiaFontScheme: { major: {}, minor: { scriptFonts: { Hans: 'Unused' } } },
            },
            body: { paragraphs: [paragraph], textRuns: [{ st: 0, ed: 1, ts: {} }] },
        });
        const config = getFontCreateConfig(0, viewModel, paragraphNode, sectionBreakConfig, paragraph);
        expect(createSkeletonLetterGlyph('A', config).fontStyle?.fontFamily).toBe(config.fontStyle.fontFamily);
    });

    it.each(['Body', ''])('resolves a named paragraph mark style for visible and empty paragraphs (%s)', (text) => {
        const paragraph = {
            startIndex: text.length,
            paragraphId: 'named-paragraph-mark',
            paragraphStyle: {
                textStyle: { fs: 12 },
                paragraphMarkStyleId: 'Mark',
                paragraphMarkTextStyle: { it: BooleanNumber.FALSE },
            },
        };
        const { dataModel, viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(text, {
            styles: {
                Base: { name: 'Base', type: DocStyleType.character, textStyle: { fs: 10, it: BooleanNumber.TRUE } },
                Mark: { name: 'Mark', type: DocStyleType.character, basedOn: 'Base', textStyle: { bl: BooleanNumber.TRUE } },
            },
            body: { paragraphs: [paragraph], textRuns: [{ st: 0, ed: text.length + 1, ts: { fs: 12 } }] },
        });
        try {
            const before = JSON.stringify(dataModel.getSnapshot());
            const mark = getFontCreateConfig(text.length, viewModel, paragraphNode, sectionBreakConfig, paragraph);
            expect(mark.textStyle).toMatchObject({ fs: 10, bl: BooleanNumber.TRUE, it: BooleanNumber.FALSE });
            if (text.length) {
                const body = getFontCreateConfig(0, viewModel, paragraphNode, sectionBreakConfig, paragraph);
                expect(body.textStyle.fs).toBe(12);
                expect(body.textStyle.bl).not.toBe(BooleanNumber.TRUE);
            }
            expect(JSON.stringify(dataModel.getSnapshot())).toBe(before);
        } finally {
            viewModel.dispose();
            dataModel.dispose();
            clearFontCreateConfigCache();
        }
    });

    it('shares resolved styled-run data without sharing glyph positions', () => {
        clearFontCreateConfigCache();
        const paragraph = {
            startIndex: 6,
            paragraphId: 'shared-run',
            paragraphStyle: {
                textStyle: { ff: 'Arial', fs: 10 },
                paragraphMarkTextStyle: { fs: 18 },
            },
        };
        const { dataModel, viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Shared', {
            styles: { Strong: { name: 'Strong', type: DocStyleType.character, textStyle: { bl: 1 } } },
            body: { paragraphs: [paragraph], textRuns: [{ st: 0, ed: 7, sId: 'Strong', ts: { it: 1 } }] },
        });
        try {
            const before = JSON.stringify(dataModel.getSnapshot());
            const config = (index: number) => getFontCreateConfig(index, viewModel, paragraphNode, sectionBreakConfig, paragraph);
            const firstConfig = config(0);
            const first = createSkeletonLetterGlyph('S', firstConfig);
            const second = createSkeletonLetterGlyph('h', config(1));
            expect(first.ts).toMatchObject({ ff: 'Arial', fs: 10, bl: 1, it: 1 });
            expect(second.ts).toBe(first.ts);
            expect(second.fontStyle).toBe(first.fontStyle);
            first.left = 3;
            second.left = 8;
            expect(first.left).toBe(3);
            expect(second.left).toBe(8);
            expect(config(6).textStyle.fs).toBe(18);
            expect(config(2)).toBe(firstConfig);
            expect(JSON.stringify(dataModel.getSnapshot())).toBe(before);
        } finally {
            viewModel.dispose();
            dataModel.dispose();
            clearFontCreateConfigCache();
        }
    });

    it.each([undefined, 'eastAsia'] as const)('honors a font-specific symbol without leaking its font through the styled-run cache (%s)', (fontHint) => {
        clearFontCreateConfigCache();
        const paragraph = { startIndex: 3, paragraphId: 'symbol-run', paragraphStyle: {} };
        const { dataModel, viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('A\uF0B0B', {
            body: {
                paragraphs: [paragraph],
                textRuns: [{ st: 0, ed: 3, ts: {
                    ff: 'Times New Roman',
                    fs: 10,
                    fontHint,
                    eastAsiaFontFamily: 'SimSun',
                    symbol: { font: 'Symbol', code: 0xF0B0 },
                } }],
            },
        });
        try {
            const before = JSON.stringify(dataModel.getSnapshot());
            const config = (index: number) => getFontCreateConfig(index, viewModel, paragraphNode, sectionBreakConfig, paragraph);
            const first = createSkeletonLetterGlyph('A', config(0));
            const symbol = createSkeletonLetterGlyph('\uF0B0', config(1));
            const last = createSkeletonLetterGlyph('B', config(2));
            expect(first.fontStyle?.fontFamily.split(',')[0]).toBe('"Times New Roman"');
            expect(symbol.fontStyle?.fontFamily.split(',')[0]).toBe('Symbol');
            expect(last.fontStyle?.fontFamily.split(',')[0]).toBe('"Times New Roman"');
            expect(createSkeletonLetterGlyph('\uF0B0', config(1)).fontStyle?.fontFamily.split(',')[0]).toBe('Symbol');
            expect(symbol.raw).toBe('\uF0B0');
            expect(symbol.count).toBe(1);
            expect(symbol.ts?.symbol).toEqual({ font: 'Symbol', code: 0xF0B0 });
            expect(JSON.stringify(dataModel.getSnapshot())).toBe(before);
        } finally {
            viewModel.dispose();
            dataModel.dispose();
            clearFontCreateConfigCache();
        }
    });

    it('keeps resolved run style cache within its paragraph and section context', () => {
        clearFontCreateConfigCache();
        const paragraph = { startIndex: 4, paragraphId: 'context', paragraphStyle: { textStyle: { fs: 10 } } };
        const { dataModel, viewModel, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Text', {
            body: { paragraphs: [paragraph], textRuns: [{ st: 0, ed: 5, ts: { ff: 'Arial' } }] },
        });
        try {
            const first = getFontCreateConfig(0, viewModel, paragraphNode, sectionBreakConfig, paragraph);
            const otherParagraph = { ...paragraph, paragraphStyle: { textStyle: { fs: 20 } } };
            const other = getFontCreateConfig(0, viewModel, paragraphNode, sectionBreakConfig, otherParagraph);
            expect(first.textStyle.fs).toBe(10);
            expect(other.textStyle.fs).toBe(20);
            expect(getFontCreateConfig(1, viewModel, paragraphNode, sectionBreakConfig, otherParagraph)).toBe(other);
            const otherSection = { ...sectionBreakConfig, charSpace: 3 };
            expect(getFontCreateConfig(0, viewModel, paragraphNode, otherSection, otherParagraph).charSpace).toBe(3);
            expect(getFontCreateConfig(0, viewModel, paragraphNode, sectionBreakConfig, paragraph).textStyle.fs).toBe(10);
            clearFontCreateConfigCache();
            expect(getFontCreateConfig(0, viewModel, paragraphNode, sectionBreakConfig, paragraph)).not.toBe(first);
        } finally {
            viewModel.dispose();
            dataModel.dispose();
            clearFontCreateConfigCache();
        }
    });

    it('maps dirty layout retry counts to retry, final-pass, and exhausted stop steps', () => {
        expect(getDirtyLayoutRetryStep(0)).toBe(DirtyLayoutStep.RETRY);
        expect(getDirtyLayoutRetryStep(MAX_DIRTY_LAYOUT_RETRIES - 1)).toBe(DirtyLayoutStep.RETRY);
        expect(getDirtyLayoutRetryStep(MAX_DIRTY_LAYOUT_RETRIES, false)).toBe(DirtyLayoutStep.FINAL_PASS);
        expect(getDirtyLayoutRetryStep(MAX_DIRTY_LAYOUT_RETRIES, true)).toBe(DirtyLayoutStep.STOP);
    });
});

function createLineSection(paragraphIndex: number, columnLeft: number, columnWidth: number) {
    return {
        top: 0,
        columns: [{
            left: columnLeft,
            width: columnWidth,
            lines: [{
                lineHeight: 24,
                marginBottom: 0,
                marginTop: 0,
                paddingBottom: 0,
                paddingTop: 0,
                paragraphIndex,
                top: 0,
            }],
        }],
    };
}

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
    AlignTypeH,
    AlignTypeV,
    BooleanNumber,
    characterSpacingControlType,
    ColumnSeparatorType,
    DataStreamTreeTokenType,
    DocumentFlavor,
    DrawingTypeEnum,
    FollowNumberWithType,
    GridType,
    HorizontalAlign,
    ListGlyphType,
    MODERN_DOCUMENT_DEFAULT_MARGIN,
    NumberUnitType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    resolveDocumentParagraphStyle,
    SectionType,
    SpacingRule,
    TableAlignmentType,
    TableRowHeightRule,
    TableSizeType,
    TableTextWrapType,
    TabStopAlignment,
    WrapTextType,
} from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
    IDocumentSkeletonDivide,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonGlyph,
} from '../../../../../../basics/i-document-skeleton-cached';
import type { IParagraphConfig } from '../../../../../../basics/interfaces';
import { DocumentSkeletonPageType, GlyphType, LineType } from '../../../../../../basics/i-document-skeleton-cached';
import { setDocsCustomBlockRenderViewportProvider } from '../../../../custom-block-render-viewport';
import { applyFontMetricCompatibility, getDocumentCompatibilityPolicy } from '../../../../document-compatibility';
import { DocumentSkeleton } from '../../../doc-skeleton';
import { Lang } from '../../../hyphenation/lang';
import { BreakPointType } from '../../../line-breaker/break';
import { createSkeletonCustomBlockGlyph } from '../../../model/glyph';
import { getFloatObjectWrapBounds } from '../../../model/line';
import { createSkeletonSection } from '../../../model/section';
import { FontCache } from '../../../shaping-engine/font-cache';
import {
    clearFontCreateConfigCache,
    isFloatNotAllowedInColumn,
    updateBlockIndex,
    updateInlineDrawingCoordsAndBorder,
} from '../../../tools';
import { createTableSkeleton } from '../../table';
import { __testing, getLineHeightMetrics, layoutParagraph, updateInlineDrawingPosition } from '../layout-ruler';
import { lineAdjustment } from '../line-adjustment';
import { lineBreaking } from '../linebreaking';
import { shaping } from '../shaping';
import { createParagraphLayoutTestBed } from './create-paragraph-layout-test-bed';
import issue1207Snapshot from './fixtures/issue-1207-bullet-style.snapshot.json';
import wordAsciiPunctuationLanguages from './fixtures/word-ascii-punctuation-languages.json';
import wordCharacterIndentPriority from './fixtures/word-character-indent-priority.json';
import wordCharacterIndents from './fixtures/word-character-indents.json';
import wordGridFontBaselines from './fixtures/word-grid-font-baselines.json';
import wordInlineObjectControls from './fixtures/word-inline-object-line-boxes.json';
import wordLegacyLatinHanging from './fixtures/word-legacy-latin-hanging.json';
import wordUrlOverflowModes from './fixtures/word-url-overflow-modes.json';

describe('layout-ruler', () => {
    it('lays out a long unbroken Korean run without losing glyphs or overflowing the call stack', () => {
        const content = '한'.repeat(20000);
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.MODERN,
                pageSize: { width: 100 + 2 * MODERN_DOCUMENT_DEFAULT_MARGIN, height: 800 },
                renderConfig: { zeroWidthParagraphBreak: BooleanNumber.TRUE },
            },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        try {
            skeleton.calculate();
            const lines = skeleton.getSkeletonData()!.pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            const text = lines.map((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)).join(''));
            expect(text.join('')).toBe(`${content}\r`);
            expect(lines.length).toBeGreaterThan(1000);
            expect(lines.every((line) => line.divides.every((divide) => divide.glyphGroup.every((glyph) => glyph.left + glyph.width <= divide.width + 3)))).toBe(true);
        } finally {
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('retains mixed-font continuation heights when emergency wrapping a long word', () => {
        const measure = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text, font) => {
            const size = Number(font.match(/([\d.]+)(?:pt|px)/)?.[1] ?? 12);
            return { width: text.length * 10, fontBoundingBoxAscent: size, fontBoundingBoxDescent: 0, actualBoundingBoxAscent: size, actualBoundingBoxDescent: 0 };
        });
        const content = '한'.repeat(40);
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.MODERN,
                pageSize: { width: 50 + 2 * MODERN_DOCUMENT_DEFAULT_MARGIN, height: 800 },
                renderConfig: { zeroWidthParagraphBreak: BooleanNumber.TRUE },
            },
            body: { textRuns: [{ st: 0, ed: 20, ts: { fs: 12 } }, { st: 20, ed: 40, ts: { fs: 30 } }] },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        try {
            skeleton.calculate();
            const lines = skeleton.getSkeletonData()!.pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            expect(lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content))).join('')).toBe(`${content}\r`);
            expect(lines.length).toBeGreaterThan(4);
            expect(lines.slice(1).map((line) => line.contentHeight)).toEqual(lines.slice(1).map(() => lines[0].contentHeight));
        } finally {
            measure.mockRestore();
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('keeps an oversized word out of narrow divides beside a floating picture in traditional documents', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}\r${'한'.repeat(60)}`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 300, height: 800 },
                marginLeft: 0,
                marginRight: 0,
                marginTop: 0,
                marginBottom: 0,
            },
            body: {
                paragraphs: [{ startIndex: 1, paragraphId: 'anchor' }, { startIndex: content.length, paragraphId: 'text' }],
                customBlocks: [{ startIndex: 0, blockId: 'float' }],
            },
            drawings: {
                float: {
                    drawingId: 'float',
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    wrapText: WrapTextType.BOTH_SIDES,
                    behindDoc: BooleanNumber.FALSE,
                    distL: 0,
                    distR: 0,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        size: { width: 140, height: 70 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 60 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        try {
            skeleton.calculate();
            const lines = skeleton.getSkeletonData()!.pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            const besidePicture = lines.filter((line) => line.paragraphIndex === content.length && line.top < 70);
            expect(besidePicture.length).toBeGreaterThan(1);
            for (const line of besidePicture) {
                const textDivides = line.divides.filter((divide) => divide.glyphGroup.some((glyph) => glyph.content === '한'));
                expect(textDivides).toHaveLength(1);
                expect(textDivides[0].left).toBeGreaterThanOrEqual(200);
            }
        } finally {
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('does not skip a fixed tab stop after preceding text crosses it', () => {
        const tab = createGlyph(DataStreamTreeTokenType.TAB, 36);
        tab.glyphType = GlyphType.TAB;
        tab.left = 120;
        const divide = { glyphGroup: [tab], width: 580 } as IDocumentSkeletonDivide;
        const paragraphConfig = {
            paragraphStyle: {
                tabStops: [{ offset: 100, alignment: 1 }, { offset: 200, alignment: 1 }],
                fixedTabStops: BooleanNumber.TRUE,
            },
        } as IParagraphConfig;

        __testing.adjustExplicitTabStop(divide, [], paragraphConfig);

        expect(tab.width).toBe(0);
        expect(tab.bBox.width).toBe(0);
    });

    it('top-aligns glyphs in compact exact line boxes when requested by an embedded editor', () => {
        const metrics = getLineHeightMetrics(
            18,
            0,
            15.6,
            GridType.LINES,
            14,
            SpacingRule.EXACT,
            BooleanNumber.FALSE,
            true,
            true,
            undefined,
            false,
            undefined,
            true
        );

        expect(metrics.paddingTop).toBe(0);
        expect(metrics.paddingBottom).toBe(-4);
        expect(getLineBoxHeight(metrics)).toBe(14);
    });

    beforeEach(() => {
        clearFontCreateConfigCache();
        vi.stubGlobal('document', {
            createElement: () => ({
                getContext: () => ({
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: CanvasRenderingContext2D, value: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: value.length * 8 * points / 11,
                            fontBoundingBoxAscent: 10,
                            fontBoundingBoxDescent: 4,
                            actualBoundingBoxAscent: 10,
                            actualBoundingBoxDescent: 4,
                        };
                    },
                }),
            }),
        });
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
        [false, true].flatMap((incremental) => [BooleanNumber.FALSE, BooleanNumber.TRUE].flatMap((tcHideMark) =>
            [false, true].map((emptyEndMark) => ({ documentFlavor, incremental, tcHideMark, emptyEndMark }))))))('excludes only the final cell mark from row height (flavor: $documentFlavor, incremental: $incremental, hideMark: $tcHideMark, empty: $emptyEndMark)', ({ documentFlavor, incremental, tcHideMark, emptyEndMark }) => {
        const T = DataStreamTreeTokenType;
        const cellContent = emptyEndMark ? 'Cell\r\r\r' : 'Cell\r';
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${cellContent}\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${tableStream}\rAfter\r\n`;
        const bed = createParagraphLayoutTestBed('', {
            documentStyle: { documentFlavor },
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].filter((match) => match.index !== tableStream.length).map((match, index) => ({ paragraphId: `p-${index}`, startIndex: match.index })),
                sectionBreaks: [{ sectionId: 'cell', startIndex: dataStream.indexOf('\n') }, { sectionId: 'body', startIndex: dataStream.length - 1 }],
                tables: [{ tableId: 'table', startIndex: 0, endIndex: tableStream.length }],
            },
            tableSource: { table: {
                tableId: 'table',
                align: 0,
                indent: { v: 0 },
                textWrap: 0,
                size: { type: 0, width: { v: 200 } },
                cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                tableRows: [{ tableCells: [{ tcHideMark }], trHeight: { val: { v: 0 }, hRule: 0 } }],
                tableColumns: [{ size: { type: 0, width: { v: 200 } } }],
            } },
        });
        const snapshot = JSON.stringify(bed.dataModel.getSnapshot());
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        try {
            if (incremental) {
                const generation = skeleton.startIncrementalLayout();
                let progress = skeleton.stepIncrementalLayout(generation, 0);
                for (let step = 0; step < 50 && !progress.complete; step++) {
                    progress = skeleton.stepIncrementalLayout(generation, 0);
                }
                expect(progress.complete).toBe(true);
            } else {
                skeleton.calculate();
            }
            const table = skeleton.getSkeletonData()!.pages[0].skeTables.get('table')!;
            const cell = table.rows[0].cells[0];
            const lines = cell.sections.flatMap((section) => section.columns.flatMap((column) => column.lines));
            expect(lines).toHaveLength(emptyEndMark ? 3 : 1);
            expect(lines[0].lineHeight).toBeGreaterThan(0);
            const hidden = documentFlavor === DocumentFlavor.TRADITIONAL && tcHideMark === BooleanNumber.TRUE;
            const lastLine = lines[lines.length - 1];
            const endMark = lastLine.divides.flatMap((divide) => divide.glyphGroup).find((glyph) => glyph.streamType === T.PARAGRAPH)!;
            if (hidden) {
                expect(endMark.bBox.ba + endMark.bBox.bd).toBe(0);
            }
            if (emptyEndMark) {
                expect(lines[1].lineHeight).toBeGreaterThan(0);
                if (hidden) {
                    expect(lastLine.lineHeight).toBe(0);
                } else {
                    expect(lastLine.lineHeight).toBeGreaterThan(0);
                }
            }
            expect(table.rows[0].height).toBeCloseTo(lines.reduce((height, line) => height + line.lineHeight, 0));
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(snapshot);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
        [false, true].map((incremental) => ({ documentFlavor, incremental }))))('preserves table terminators without adding traditional blank lines (flavor: $documentFlavor, incremental: $incremental)', ({ documentFlavor, incremental }) => {
        const T = DataStreamTreeTokenType;
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${tableStream}\r\rAfter\r\n`;
        const anchorIndex = tableStream.length;
        const bed = createParagraphLayoutTestBed('', {
            documentStyle: { documentFlavor },
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].filter((match) => match.index !== anchorIndex).map((match, index) => ({ paragraphId: `p-${index}`, startIndex: match.index })),
                sectionBreaks: [{ sectionId: 'cell', startIndex: dataStream.indexOf('\n') }, { sectionId: 'body', startIndex: dataStream.length - 1 }],
                tables: [{ tableId: 'table', startIndex: 0, endIndex: anchorIndex }],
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
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        try {
            if (incremental) {
                const generation = skeleton.startIncrementalLayout();
                let progress = skeleton.stepIncrementalLayout(generation, 0);
                for (let step = 0; step < 20 && !progress.complete; step++) {
                    progress = skeleton.stepIncrementalLayout(generation, 0);
                }
                expect(progress.complete).toBe(true);
            } else {
                skeleton.calculate();
            }
            const page = skeleton.getSkeletonData()!.pages[0];
            const table = page.skeTables.get('table')!;
            const lines = page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines));
            const anchor = lines.find((line) => line.paragraphIndex === anchorIndex)!;
            const emptyParagraph = lines.find((line) => line.paragraphIndex === anchorIndex + 1)!;
            if (documentFlavor === DocumentFlavor.TRADITIONAL) {
                expect(anchor.lineHeight).toBe(0);
            } else {
                expect(anchor.lineHeight).toBeGreaterThan(0);
            }
            expect(emptyParagraph.lineHeight).toBeGreaterThan(0);
            expect(emptyParagraph.top).toBeCloseTo(table.top + table.height + anchor.lineHeight);
            expect(bed.dataModel.getBody()?.dataStream).toBe(dataStream);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([
        { relativeFrom: ObjectRelativeFromH.MARGIN, align: AlignTypeH.CENTER, expectedLeft: 10 },
        { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 60, expectedLeft: 20 },
        { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 20, expectedLeft: 20 },
    ])('positions floating tables in body coordinates for anchor $relativeFrom', ({ expectedLeft, ...positionH }) => {
        const T = DataStreamTreeTokenType;
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${tableStream}\rAfter\r\n`;
        const bed = createParagraphLayoutTestBed('', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, marginLeft: 40, marginRight: 20 },
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({ paragraphId: `p-${index}`, startIndex: match.index })),
                sectionBreaks: [{ sectionId: 'cell', startIndex: dataStream.indexOf('\n') }, { sectionId: 'body', startIndex: dataStream.length - 1 }],
                tables: [{ tableId: 'table', startIndex: 0, endIndex: tableStream.length }],
            },
            tableSource: { table: {
                tableId: 'table',
                align: 0,
                indent: { v: 0 },
                textWrap: TableTextWrapType.WRAP,
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                position: { positionH, positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 10 } },
                size: { type: 0, width: { v: 320 } },
                tableRows: [{ tableCells: [{ size: { type: 0, width: { v: 320 } } }], trHeight: { val: { v: 0 }, hRule: 0 } }],
                tableColumns: [{ size: { type: 0, width: { v: 320 } } }],
            } },
        });
        try {
            const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
            skeleton.calculate();
            const tables = skeleton.getSkeletonData()!.pages.flatMap((page) => [...page.skeTables.values()]);
            expect(tables).toHaveLength(1);
            const table = tables[0];
            expect(table.left).toBeCloseTo(expectedLeft);
            expect(table.top).toBeCloseTo(10);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('keeps words intact below floating tables while retaining usable side wraps', () => {
        const T = DataStreamTreeTokenType;
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${tableStream}\rEn las Quintas columnas\r\n`;
        const bed = createParagraphLayoutTestBed('', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({ paragraphId: `p-${index}`, startIndex: match.index })),
                sectionBreaks: [{ sectionId: 'cell', startIndex: dataStream.indexOf('\n') }, { sectionId: 'body', startIndex: dataStream.length - 1 }],
                tables: [{ tableId: 'table', startIndex: 0, endIndex: tableStream.length }],
            },
            tableSource: { table: {
                tableId: 'table',
                align: 0,
                indent: { v: 0 },
                textWrap: TableTextWrapType.WRAP,
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                position: {
                    positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 30 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                },
                size: { type: 0, width: { v: 300 } },
                tableRows: [{ tableCells: [{ size: { type: 0, width: { v: 300 } } }], trHeight: { val: { v: 120 }, hRule: 0 } }],
                tableColumns: [{ size: { type: 0, width: { v: 300 } } }],
            } },
        });
        try {
            const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const table = [...page.skeTables.values()][0];
            const lines = page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines));
            const text = (line: typeof lines[number]) => line.divides.map((divide) => divide.glyphGroup.map((glyph) => glyph.content).join('')).join('');
            expect(lines.map(text).join('')).toContain('En las Quintas columnas');
            expect(lines.find((line) => text(line).includes('En'))!.top).toBeLessThan(table.top + table.height);
            expect(lines.find((line) => text(line).includes('Quintas'))!.top).toBeGreaterThanOrEqual(table.top + table.height);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    function createGlyph(content: string, width: number): IDocumentSkeletonGlyph {
        return {
            content,
            raw: content,
            ts: {},
            fontStyle: {
                fontString: 'bold 40.5pt "Microsoft YaHei"',
                fontSize: 40.5,
                originFontSize: 40.5,
                fontFamily: 'Microsoft YaHei',
                fontCache: 'Microsoft YaHei-40.5-bold',
            },
            width,
            bBox: {
                width,
                ba: 40,
                bd: 10,
                aba: 40,
                abd: 10,
                sp: 0,
                sbr: 0,
                sbo: 0,
                spr: 0,
                spo: 0,
            },
            xOffset: 0,
            left: 0,
            glyphType: GlyphType.LETTER,
            streamType: DataStreamTreeTokenType.LETTER,
            isJustifiable: true,
            adjustability: {
                stretchability: [0, 0],
                shrinkability: [0, 0],
            },
            count: content.length,
        };
    }

    afterEach(() => {
        setDocsCustomBlockRenderViewportProvider(null);
    });

    function getLineBoxHeight(metrics: ReturnType<typeof getLineHeightMetrics>) {
        return metrics.paddingTop + metrics.contentHeight + metrics.paddingBottom;
    }

    it.each([' ', '\t', '\u3000', '\u00A0', 'X'])('uses visible content and the paragraph mark for whitespace line height (%j)', (content) => {
        for (const documentFlavor of [DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN]) {
            const heights = [false, true].map((large) => {
                const { ctx, paragraphNode, sectionBreakConfig, curPage, viewModel, dataModel } = createParagraphLayoutTestBed(content, {
                    documentStyle: { documentFlavor },
                    body: {
                        paragraphs: [{ startIndex: content.length, paragraphStyle: { snapToGrid: BooleanNumber.FALSE } }],
                    },
                });
                const snapshot = JSON.stringify(dataModel.getSnapshot());
                const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
                for (const part of shaped) {
                    for (const glyph of part.glyphs) {
                        if (large && glyph.content === content) {
                            // Canvas is mocked; supply the measured metrics of a larger run.
                            glyph.bBox.ba = 40;
                            glyph.bBox.bd = 10;
                            glyph.bBox.normalLineHeight = 60;
                        }
                    }
                }
                const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
                const lines = pages[0].sections[0].columns[0].lines;
                expect(JSON.stringify(dataModel.getSnapshot())).toBe(snapshot);
                return lines.reduce((height, line) => height + line.lineHeight, 0);
            });
            expect(heights[0]).toBeGreaterThan(0);
            if (documentFlavor === DocumentFlavor.TRADITIONAL && content !== '\u00A0' && content !== 'X') {
                expect(heights[1]).toBeCloseTo(heights[0]);
            } else {
                expect(heights[1]).toBeGreaterThan(heights[0]);
            }
        }
    });

    it.each(['paragraph', 'text', 'text-and-paragraph'].flatMap((kind) =>
        [SpacingRule.AUTO, SpacingRule.AT_LEAST].flatMap((spacingRule) =>
            [1.5, 18].map((growth) => ({ kind, spacingRule, growth })))))('keeps paragraph-mark metrics separate from visible-run leading ($kind/$spacingRule/$growth)', ({ kind, spacingRule, growth }) => {
        const visibleRun = kind === 'text';
        const { ctx, curPage, sectionBreakConfig } = createParagraphLayoutTestBed('AB', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const first = createGlyph('A', 8);
        first.bBox = { ...first.bBox, ba: 15, bd: 3, normalLineHeight: 18.005 };
        const incoming = createGlyph(visibleRun ? 'B' : '\r', visibleRun ? 8 : 0);
        incoming.streamType = visibleRun ? DataStreamTreeTokenType.LETTER : DataStreamTreeTokenType.PARAGRAPH;
        incoming.bBox = { ...incoming.bBox, ba: 15 + growth, bd: 3, normalLineHeight: 18.005 + growth };
        const config = {
            paragraphIndex: 2,
            paragraphStyle: { snapToGrid: BooleanNumber.FALSE, spacingRule, lineSpacing: spacingRule === SpacingRule.AUTO ? 1 : 17 },
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
            useWordStyleLineHeight: true,
        } as IParagraphConfig;
        const pages = layoutParagraph(ctx, [first], [curPage], sectionBreakConfig, config, true);
        const incomingGlyphs = kind === 'text-and-paragraph' ? [{ ...first, raw: 'B', content: 'B' }, incoming] : [incoming];
        layoutParagraph(ctx, incomingGlyphs, pages, sectionBreakConfig, config, false);
        let expectedHeight = visibleRun ? 18 + growth : 18;
        if (spacingRule === SpacingRule.AUTO) {
            expectedHeight = visibleRun ? 18.005 + growth : 18.005;
        }
        expect(pages[0].sections[0].columns[0].lines[0].lineHeight).toBeCloseTo(expectedHeight);
    });

    it('expands an at-least line when a later font has extra leading but the same font box', () => {
        const { ctx, curPage, sectionBreakConfig } = createParagraphLayoutTestBed('AB', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const first = createGlyph('A', 8);
        first.bBox = { ...first.bBox, ba: 15, bd: 3, normalLineHeight: 18 };
        const incoming = createGlyph('B', 8);
        incoming.bBox = { ...first.bBox, normalLineHeight: 30 };
        const config = {
            paragraphIndex: 2,
            paragraphStyle: { snapToGrid: BooleanNumber.FALSE, spacingRule: SpacingRule.AT_LEAST, lineSpacing: 16 },
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
            useWordStyleLineHeight: true,
        } as IParagraphConfig;
        const pages = layoutParagraph(ctx, [first], [curPage], sectionBreakConfig, config, true);
        layoutParagraph(ctx, [incoming], pages, sectionBreakConfig, config, false);
        const line = pages[0].sections[0].columns[0].lines[0];
        expect(line.lineHeight).toBe(30);
        expect(line.contentHeight).toBe(18);
        expect(line.paddingTop).toBe(6);
        expect(line.paddingBottom).toBe(6);
    });

    it.each([BooleanNumber.FALSE, BooleanNumber.TRUE])('preserves mixed-font reflow metrics after a zero-height page hint (grid: %s)', (snapToGrid) => {
        const { ctx, curPage, sectionBreakConfig } = createParagraphLayoutTestBed('3.3外', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        sectionBreakConfig.gridType = GridType.LINES;
        sectionBreakConfig.linePitch = 20.8;
        const hint = createGlyph('', 0);
        hint.raw = DataStreamTreeTokenType.PAGE_BREAK;
        hint.streamType = DataStreamTreeTokenType.PAGE_BREAK;
        hint.bBox = { ...hint.bBox, ba: 0, bd: 0, aba: 0, abd: 0 };
        const latin = [...'3.3'].map((content) => {
            const glyph = createGlyph(content, 11);
            glyph.bBox = { ...glyph.bBox, ba: 18, bd: 4, normalLineHeight: 23 };
            return glyph;
        });
        const cjk = createGlyph('外', 20);
        cjk.bBox = { ...cjk.bBox, ba: 21, bd: 5, normalLineHeight: 26 };
        const config = {
            paragraphIndex: 4,
            paragraphStyle: { snapToGrid, spacingRule: SpacingRule.AUTO, lineSpacing: 1 },
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
            useWordStyleLineHeight: true,
        } as IParagraphConfig;
        const pages = layoutParagraph(ctx, [hint], [curPage], sectionBreakConfig, config, true);
        layoutParagraph(ctx, latin, pages, sectionBreakConfig, config, false);
        layoutParagraph(ctx, [cjk], pages, sectionBreakConfig, config, false);
        const lines = pages[0].sections[0].columns[0].lines;
        expect(pages).toHaveLength(1);
        expect(lines).toHaveLength(1);
        expect(lines[0].divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.content).join('')).toBe('3.3外');
        expect(lines[0].contentHeight).toBeCloseTo(26);
        expect(lines[0].lineHeight).toBeCloseTo(snapToGrid === BooleanNumber.TRUE ? 41.6 : 26);
    });

    it('lays out first shaped text with bullet skeleton', () => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('Item');
        const shapedTextList = shaping(ctx, paragraphNode.content!, ctx.viewModel, paragraphNode, sectionBreakConfig);
        const bulletSkeleton = {
            listId: 'list-1',
            symbol: '\u25CF',
            ts: { ff: 'Arial', fs: 9 },
            startIndexItem: 1,
            paragraphProperties: {
                indentFirstLine: { v: 0 },
                hanging: { v: 21 },
                indentStart: { v: 0 },
            },
        };

        const paragraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: {},
            bulletSkeleton,
        } as unknown as IParagraphConfig;

        const result = layoutParagraph(
            ctx,
            shapedTextList[0].glyphs,
            [curPage],
            sectionBreakConfig,
            paragraphConfig,
            true
        );

        expect(result.length).toBe(1);
        expect(result[0].sections.length).toBeGreaterThan(0);
        expect(result[0].sections[0].columns[0].lines[0].divides[0].glyphGroup[0].width).toBe(21);
    });

    it('does not compress a wide list marker into the hanging indent', () => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('Item');
        const shapedTextList = shaping(ctx, paragraphNode.content!, ctx.viewModel, paragraphNode, sectionBreakConfig);
        const paragraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: {},
            bulletSkeleton: {
                listId: 'wide-list',
                symbol: '12345',
                ts: { ff: 'Arial', fs: 9 },
                startIndexItem: 1,
                paragraphProperties: {
                    hanging: { v: 21 },
                    indentStart: { v: 0 },
                },
            },
        } as unknown as IParagraphConfig;

        const result = layoutParagraph(
            ctx,
            shapedTextList[0].glyphs,
            [curPage],
            sectionBreakConfig,
            paragraphConfig,
            true
        );

        expect(result[0].sections[0].columns[0].lines[0].divides[0].glyphGroup[0].width).toBe(42);
    });

    it.each([
        { documentFlavor: DocumentFlavor.TRADITIONAL, expectedWidth: 29 + 1 / 3 },
        { documentFlavor: DocumentFlavor.MODERN, expectedWidth: 112 },
        { documentFlavor: undefined, expectedWidth: 112 },
    ])('uses authored list hanging instead of default tabs only in traditional documents ($documentFlavor)', ({ documentFlavor, expectedWidth }) => {
        const content = 'Investment summary text. '.repeat(8);
        const hanging = 29 + 1 / 3;
        const indentStart = 33 + 8 / 15;
        const { ctx, paragraphNode, sectionBreakConfig, curPage, viewModel } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor, defaultTabStop: 56 },
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'imported-list-paragraph',
                    bullet: { listId: 'imported-list', listType: 'imported-list', nestingLevel: 0 },
                }],
            },
            lists: {
                'imported-list': {
                    listType: 'imported-list',
                    nestingLevel: [{
                        paragraphProperties: { hanging: { v: hanging }, indentStart: { v: indentStart } },
                        glyphSymbol: '\u25CF',
                        glyphType: 0,
                        textStyle: { ff: 'Arial', fs: 9 },
                    }],
                },
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages[0].sections[0].columns[0].lines;
        const firstDivide = lines[0].divides[0];

        expect(firstDivide.glyphGroup[0].glyphType).toBe(GlyphType.LIST);
        expect(firstDivide.glyphGroup[0].width).toBeCloseTo(expectedWidth);
        expect(firstDivide.left + firstDivide.paddingLeft + firstDivide.glyphGroup[1].left)
            .toBeCloseTo(indentStart - hanging + expectedWidth);
        expect(lines.length).toBeGreaterThan(1);
        expect(lines[1].divides[0].left + lines[1].divides[0].paddingLeft).toBeCloseTo(indentStart);
    });

    it.each([13 + 2 / 3, 200])('keeps an empty list paragraph on one line in a %spx content box', (width) => {
        const bed = createParagraphLayoutTestBed('', {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width, height: 600 },
                marginLeft: 0,
                marginRight: 0,
                defaultTabStop: 48,
                textStyle: { ff: 'Arial', fs: 8 },
            },
            body: {
                paragraphs: [{
                    startIndex: 0,
                    paragraphId: 'empty-list-paragraph',
                    bullet: { listId: 'empty-list', listType: 'empty-list', nestingLevel: 0 },
                }],
            },
            lists: {
                'empty-list': {
                    listType: 'empty-list',
                    nestingLevel: [{
                        paragraphProperties: { hanging: { v: 0 }, indentStart: { v: 0 } },
                        glyphSymbol: '1.',
                        glyphType: 0,
                        textStyle: { ff: 'Arial', fs: 8 },
                    }],
                },
            },
        });
        try {
            const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = bed;
            const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const lines = pages[0].sections[0].columns[0].lines;

            expect(lines).toHaveLength(1);
            const glyphs = lines[0].divides.flatMap((divide) => divide.glyphGroup);
            expect(glyphs[0].glyphType).toBe(GlyphType.LIST);
            expect(glyphs.some((glyph) => glyph.streamType === DataStreamTreeTokenType.PARAGRAPH)).toBe(true);
            expect(glyphs.reduce((count, glyph) => count + glyph.count, 0)).toBe(paragraphNode.content!.length);
            expect(bed.dataModel.getBody()!.dataStream).toBe('\r\n');
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([
        [DocumentFlavor.DRAWINGML, 0, '\u25CF', 8],
        [DocumentFlavor.DRAWINGML, 0, '12345', 40],
        [DocumentFlavor.DRAWINGML, 12, '\u25CF', 12],
        [DocumentFlavor.UNSPECIFIED, 0, '\u25CF', 54],
        [DocumentFlavor.MODERN, 0, '\u25CF', 54],
        [DocumentFlavor.TRADITIONAL, 0, '\u25CF', 54],
    ])('respects bullet advance for flavor %s, hanging %s and marker %s', (flavor, hanging, symbol, width) => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('Item');
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(flavor);
        sectionBreakConfig.defaultTabStop = 27;
        const shapedTextList = shaping(ctx, paragraphNode.content!, ctx.viewModel, paragraphNode, sectionBreakConfig);
        const paragraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: { hanging: { v: hanging }, indentStart: { v: 18 } },
            bulletSkeleton: {
                listId: 'drawing-list',
                symbol,
                ts: { ff: 'Arial', fs: 11 },
                startIndexItem: 1,
            },
        } as IParagraphConfig;
        const pages = layoutParagraph(
            ctx,
            shapedTextList[0].glyphs,
            [curPage],
            sectionBreakConfig,
            paragraphConfig,
            true
        );
        const glyphs = pages[0].sections[0].columns[0].lines[0].divides[0].glyphGroup;

        expect(glyphs[0].content).toBe(symbol);
        expect(glyphs[0].width).toBe(width);
        expect(glyphs[1].left - glyphs[0].left).toBe(width);
    });

    it('preserves bullet styles from a real PowerPoint import snapshot', () => {
        const expectedCases = {
            'case-A': {
                content: 'p',
                fontFamily: 'Wingdings',
                fontSize: 18,
                color: '#111111',
            },
            'case-B': {
                content: 'p',
                fontFamily: 'Wingdings',
                fontSize: 27,
                color: '#E11D48',
            },
            'case-C': {
                content: '□',
                fontFamily: 'Arial',
                fontSize: 18,
                color: '#111111',
            },
        } as const;

        for (const snapshotCase of issue1207Snapshot.cases) {
            const { body, documentStyle, ...document } = snapshotCase.doc;
            const content = body.dataStream.replace(/\r\n$/, '');
            const testBed = createParagraphLayoutTestBed(content, {
                ...document,
                body,
                documentStyle,
            });
            const shapedTextList = shaping(
                testBed.ctx,
                testBed.paragraphNode.content!,
                testBed.viewModel,
                testBed.paragraphNode,
                testBed.sectionBreakConfig
            );
            const pages = lineBreaking(
                testBed.ctx,
                testBed.viewModel,
                shapedTextList,
                testBed.curPage,
                testBed.paragraphNode,
                testBed.sectionBreakConfig,
                null
            );
            const bulletGlyph = pages[0].sections[0].columns[0].lines[0].divides[0].glyphGroup
                .find((glyph) => glyph.glyphType === GlyphType.LIST);
            const expected = expectedCases[snapshotCase.name as keyof typeof expectedCases];

            expect(bulletGlyph, snapshotCase.name).toBeDefined();
            expect(bulletGlyph?.content, snapshotCase.name).toBe(expected.content);
            expect(bulletGlyph?.ts?.ff, snapshotCase.name).toBe(expected.fontFamily);
            expect(bulletGlyph?.ts?.fs, snapshotCase.name).toBe(expected.fontSize);
            expect(bulletGlyph?.ts?.cl?.rgb, snapshotCase.name).toBe(expected.color);
            expect(bulletGlyph?.fontStyle?.fontFamily, snapshotCase.name).toBe(expected.fontFamily);
            expect(bulletGlyph?.fontStyle?.originFontSize, snapshotCase.name).toBe(expected.fontSize);
        }
    });

    it.each([' ', '  '])('preserves source spaces when limiting consecutive hyphens (%j)', async (separator) => {
        const content = `Further text keeps the${separator}paragraph flowing. `.repeat(100);
        const { ctx, paragraphNode, sectionBreakConfig, curPage, viewModel } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                autoHyphenation: BooleanNumber.TRUE,
                consecutiveHyphenLimit: 0,
                pageSize: { width: 400, height: 600 },
            },
        });
        await ctx.hyphen.loadPattern(Lang.Es);
        await ctx.hyphen.loadPattern(Lang.EnGb);
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const glyphs = pages.flatMap((page) => page.sections.flatMap((section) => section.columns
            .flatMap((column) => column.lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup)))));
        const sourceGlyphs = glyphs.filter((glyph) => glyph.count > 0);

        expect(sourceGlyphs.map((glyph) => glyph.raw).join('')).toBe(paragraphNode.content);
        expect(sourceGlyphs.reduce((count, glyph) => count + glyph.count, 0)).toBe(paragraphNode.content!.length);
    });

    it.each(['', ' ', '  '])('keeps a first word slice and its leading spaces (%j)', (prefix) => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(`${prefix}abcdef`, {
            documentStyle: { consecutiveHyphenLimit: 0 },
        });
        const config = { paragraphIndex: paragraphNode.endIndex, paragraphStyle: {} } as IParagraphConfig;
        const first = `${prefix}abc`.split('').map((char) => createGlyph(char, 50));
        let pages = layoutParagraph(ctx, first, [curPage], sectionBreakConfig, config, true, BreakPointType.Hyphen);
        pages = layoutParagraph(ctx, 'def'.split('').map((char) => createGlyph(char, 80)), pages, sectionBreakConfig, config, false);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        const text = lines.map((line) => line.divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.raw).join(''));

        expect(text.join('')).toBe(`${prefix}abcdef`);
        expect(text[0]).toBe(`${prefix}abc`);
    });

    it.each([
        { prefix: 'A', indent: 0, defaultTabStop: 48, expected: 48 },
        { prefix: 'AAAAAA', indent: 0, defaultTabStop: 48, expected: 96 },
        { prefix: 'A', indent: 15, defaultTabStop: 48, expected: 48 },
        { prefix: 'A', indent: 0, defaultTabStop: 36, expected: 36 },
        { prefix: '', indent: 0, defaultTabStop: 48, expected: 48 },
    ])('advances default tabs to the next stop instead of inserting a fixed gap: %j', ({ prefix, indent, defaultTabStop, expected }) => {
        for (const documentFlavor of [DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN]) {
            const content = `${prefix}\tB\tC`;
            const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
                body: {
                    paragraphs: [{ startIndex: content.length, paragraphId: 'tabs', paragraphStyle: {
                        indentStart: { v: indent },
                        tabStops: prefix ? [{ offset: 4, alignment: 0 }] : [],
                    } }],
                },
                documentStyle: { documentFlavor, defaultTabStop },
            });
            const sourceBefore = JSON.stringify(dataModel.getSnapshot());
            const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const line = curPage.sections[0].columns[0].lines[0];
            const divide = line.divides[0];
            const glyphs = divide.glyphGroup;
            const b = glyphs.find((glyph) => glyph.content === 'B')!;
            const c = glyphs.find((glyph) => glyph.content === 'C')!;
            if (documentFlavor === DocumentFlavor.TRADITIONAL) {
                expect(divide.left + divide.paddingLeft + b.left).toBeCloseTo(expected);
                expect(c.left - b.left).toBeCloseTo(defaultTabStop);
            } else {
                expect(c.left - b.left).toBeCloseTo(b.width + defaultTabStop);
            }
            expect(JSON.stringify(dataModel.getSnapshot())).toBe(sourceBefore);
        }
    });

    it.each([
        { indent: 20.4, hanging: 20.4, stop: undefined, noTabHangInd: undefined, expected: 20.4 },
        { indent: 30.4, hanging: 20.4, stop: undefined, noTabHangInd: BooleanNumber.FALSE, expected: 30.4 },
        { indent: 80, hanging: 80, stop: undefined, noTabHangInd: undefined, expected: 80 },
        { indent: 20.4, hanging: 20.4, stop: 16, noTabHangInd: undefined, expected: 16 },
        { indent: 20.4, hanging: 20.4, stop: 100, noTabHangInd: undefined, expected: 20.4 },
        { indent: 20.4, hanging: 20.4, stop: undefined, noTabHangInd: BooleanNumber.TRUE, expected: 48 },
        { indent: 20.4, hanging: 20.4, stop: undefined, noTabHangInd: undefined, expected: 20.4, width: 30 },
    ])('uses the hanging indent as an implicit tab stop: %j', ({ indent, hanging, stop, noTabHangInd, expected, width = 400 }) => {
        const content = 'A\tB';
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                defaultTabStop: 48,
                compatibilityFlags: noTabHangInd == null ? {} : { noTabHangInd },
                pageSize: { width, height: 600 },
                marginLeft: 0,
                marginRight: 0,
            },
            body: { paragraphs: [{ startIndex: content.length, paragraphId: 'hanging-tabs', paragraphStyle: {
                indentStart: { v: indent },
                hanging: { v: hanging },
                tabStops: stop == null ? [] : [{ offset: stop, alignment: TabStopAlignment.START }],
            } }] },
        });
        try {
            const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = bed;
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const lines = pages[0].sections[0].columns[0].lines;
            expect(lines).toHaveLength(1);
            const divide = lines[0].divides[0];
            const b = divide.glyphGroup.find((glyph) => glyph.content === 'B')!;
            expect(divide.left + divide.paddingLeft + b.left).toBeCloseTo(expected);
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('uses the default grid when the only inherited tab stop was cleared', () => {
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('A\tB', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, defaultTabStop: 48 },
            body: { paragraphs: [{ startIndex: 3, paragraphStyle: {
                tabStops: [{ offset: 200, alignment: TabStopAlignment.START, clear: true }],
            } }] },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const glyphs = pages[0].sections[0].columns[0].lines[0].divides[0].glyphGroup;
        expect(glyphs.find((glyph) => glyph.content === 'B')?.left).toBeCloseTo(48);
    });

    it('aligns following text to an explicit end tab stop', () => {
        const tab = createGlyph(DataStreamTreeTokenType.TAB, 36);
        tab.glyphType = GlyphType.TAB;
        tab.left = 100;
        tab.width = 464;
        tab.bBox.width = 464;
        const pageNumber = createGlyph('1', 8);
        const paragraphMark = createGlyph(DataStreamTreeTokenType.PARAGRAPH, 8);
        const divide = { glyphGroup: [tab], width: 580 } as IDocumentSkeletonDivide;
        const paragraphConfig = {
            paragraphStyle: {
                tabStops: [{ offset: 600, alignment: 3, leader: 2 }],
            },
        } as IParagraphConfig;

        __testing.adjustExplicitTabStop(divide, [pageNumber, paragraphMark], paragraphConfig);

        expect(tab.width).toBe(464);
        expect(tab.bBox.width).toBe(464);
        expect(tab.tabLeader).toBe(2);
    });

    it('realigns an end tab when a zero-width field marker separates it from a page number', () => {
        const tab = createGlyph(DataStreamTreeTokenType.TAB, 36);
        tab.glyphType = GlyphType.TAB;
        tab.left = 100;
        tab.width = 464;
        tab.bBox.width = 464;
        const fieldStart = createGlyph(DataStreamTreeTokenType.CUSTOM_RANGE_START, 0);
        fieldStart.left = 564;
        const divide = { glyphGroup: [tab, fieldStart], width: 580 } as IDocumentSkeletonDivide;
        const paragraphConfig = {
            paragraphStyle: {
                tabStops: [{ offset: 560, alignment: 3, leader: 2 }],
            },
        } as IParagraphConfig;

        __testing.adjustExplicitTabStop(divide, [createGlyph('12', 16)], paragraphConfig);

        expect(tab.width).toBe(444);
        expect(fieldStart.left).toBe(544);
        expect(tab.tabLeader).toBe(2);
    });

    it.each([
        ['margin', 3, 460],
        ['indent', 3, 420],
        ['margin', 2, 190],
        ['indent', 2, 180],
    ] as const)('aligns a positioned tab relative to %s with alignment %s', (relativeTo, alignment, expectedWidth) => {
        const tab = createGlyph(DataStreamTreeTokenType.TAB, 36);
        tab.glyphType = GlyphType.TAB;
        tab.left = 20;
        tab.ts = { positionedTab: { alignment, relativeTo } };
        tab.tabAlignedTextWidth = 60;
        const divide = {
            glyphGroup: [tab],
            width: 500,
            left: 0,
            paddingLeft: 60,
            parent: { parent: { width: 600 }, paragraphPaddingLeft: 20, paragraphPaddingRight: 40 },
        } as IDocumentSkeletonDivide;
        __testing.adjustExplicitTabStop(divide, [createGlyph('First', 10)], {} as IParagraphConfig);
        expect(tab.width).toBe(expectedWidth);
    });

    it.each([false, true])('measures every word after a tab up to the next tab (positioned: %s)', (positioned) => {
        const { ctx, paragraphNode, viewModel, sectionBreakConfig } = createParagraphLayoutTestBed('\tone two\tlast', {
            body: { textRuns: [{ st: 0, ed: 1, ts: positioned ? { positionedTab: { alignment: 3, relativeTo: 'margin' } } : {} }] },
        });
        const glyphs = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig).flatMap((text) => text.glyphs);
        const firstTab = glyphs[0];
        const nextTab = glyphs.findIndex((glyph, index) => index > 0 && glyph.glyphType === GlyphType.TAB);
        expect(firstTab.tabAlignedTextWidth).toBeGreaterThan(0);
        expect(firstTab.tabAlignedTextWidth).toBe(glyphs.slice(1, nextTab).reduce((width, glyph) => width + glyph.width, 0));
    });

    it.each([TabStopAlignment.CENTER, TabStopAlignment.END])('aligns a complete multiword page field at an explicit tab (%s)', (alignment) => {
        const content = 'Version: 2.0\tPagina \u001F35\u001E van 36';
        const offset = alignment === TabStopAlignment.CENTER ? 240 : 360;
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                paragraphs: [{ startIndex: content.length, paragraphStyle: { tabStops: [
                    { offset: 120, alignment: TabStopAlignment.START, clear: true },
                    { offset, alignment },
                ] } }],
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines).toHaveLength(1);
        const glyphs = lines[0].divides[0].glyphGroup;
        const tabIndex = glyphs.findIndex((glyph) => glyph.glyphType === GlyphType.TAB);
        const text = glyphs.slice(tabIndex + 1).filter((glyph) => glyph.width > 0 && glyph.content !== '\r');
        expect(text.map((glyph) => glyph.content).join('')).toBe('Pagina 35 van 36');
        const start = text[0].left;
        const end = text[text.length - 1].left + text[text.length - 1].width;
        expect(alignment === TabStopAlignment.END ? end : (start + end) / 2).toBeCloseTo(offset);
    });

    it.each(['ABCDEF', '123456'])('moves an overflowing end tab with its first token %s and realigns it on the next line', (token) => {
        const prefix = 'ax'.repeat(24);
        const content = `${prefix}\t${token}`;
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: '15' },
                pageSize: { width: 400, height: 800 },
                marginLeft: 0,
                marginRight: 0,
                defaultTabStop: 5,
                textStyle: { fs: 11 },
            },
            body: {
                paragraphs: [{ startIndex: content.length, paragraphStyle: {
                    tabStops: [{ offset: 395, alignment: TabStopAlignment.END }],
                } }],
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        const lineGlyphs = lines.map((line) => line.divides.flatMap((divide) => divide.glyphGroup));
        expect(lineGlyphs.map((glyphs) => glyphs.map((glyph) => glyph.content).join('').replace(/\r$/, ''))).toEqual([prefix, `\t${token}`]);
        const lastLetter = lineGlyphs[1].findLast((glyph) => glyph.content.trim().length > 0)!;
        expect(lastLetter.left + lastLetter.width).toBeCloseTo(395);
    });

    it.each([
        { mode: '14', count: 49, offset: 400, suffix: '93', ends: ['93'] },
        { mode: '15', count: 49, offset: 400, suffix: '93', ends: ['b', '93'] },
        { mode: '15', count: 44, offset: 384, suffix: '93, 94', ends: ['93,', '94'] },
    ])('matches Word end-tab wrapping in compatibility mode $mode ($suffix)', ({ mode, count, offset, suffix, ends }) => {
        const content = `${'ax'.repeat(Math.floor(count / 2))}${count % 2 ? 'b' : ''}\t${suffix}`;
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: mode },
                pageSize: { width: 400, height: 800 },
                marginLeft: 0,
                marginRight: 0,
                textStyle: { fs: 11 },
            },
            body: {
                paragraphs: [{ startIndex: content.length, paragraphStyle: {
                    tabStops: [{ offset, alignment: TabStopAlignment.END }],
                } }],
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines).toHaveLength(ends.length);
        const text = lines.map((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)).join('').trim());
        expect(text.map((value, index) => value.endsWith(ends[index]))).toEqual(ends.map(() => true));
    });

    it.each([260, 300])('keeps ordinary text on one line when it cannot right-align at the %s px tab stop', (offset) => {
        const content = 'Exhibit\tA sample paragraph with a label and several words';
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: '15' },
                pageSize: { width: 520, height: 800 },
                marginLeft: 20,
                marginRight: 20,
                textStyle: { fs: 11 },
            },
            body: {
                paragraphs: [{ startIndex: content.length, paragraphStyle: {
                    tabStops: [{ offset, alignment: TabStopAlignment.END }],
                } }],
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines).toHaveLength(1);
        const glyphs = lines[0].divides.flatMap((divide) => divide.glyphGroup);
        expect(glyphs.map((glyph) => glyph.content).join('').trimEnd()).toBe(content);
        expect(glyphs.find((glyph) => glyph.glyphType === GlyphType.TAB)?.width).toBe(0);
    });

    it('lays out wrapping alignment tabs without Array.prototype.findLastIndex', () => {
        const descriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'findLastIndex');
        try {
            delete (Array.prototype as { findLastIndex?: unknown }).findLastIndex;
            const content = 'Prefix\tFirst Second Third Fourth Fifth';
            const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    compatibilitySettings: { compatibilityMode: '15' },
                    pageSize: { width: 200, height: 400 },
                    marginLeft: 20,
                    marginRight: 20,
                    textStyle: { fs: 11 },
                },
                body: {
                    paragraphs: [{ startIndex: content.length, paragraphStyle: {
                        tabStops: [{ offset: 160, alignment: TabStopAlignment.END }],
                    } }],
                },
            });
            const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            expect(lines.length).toBeGreaterThan(1);
        } finally {
            if (descriptor) {
                Reflect.defineProperty(Array.prototype, 'findLastIndex', descriptor);
            }
        }
    });

    it('keeps line glyphs monotonic and within column bounds when an unbreakable word follows an end tab', () => {
        const content = 'A\thttps://ex-verylongsegmentexceedingwidth1234567890';
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: '15' },
                autoHyphenation: BooleanNumber.FALSE,
                pageSize: { width: 240, height: 400 },
                marginLeft: 20,
                marginRight: 20,
                textStyle: { fs: 11 },
            },
            body: {
                paragraphs: [{ startIndex: content.length, paragraphStyle: {
                    tabStops: [{ offset: 200, alignment: TabStopAlignment.END }],
                } }],
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines.length).toBeGreaterThan(1);
        const firstLineGlyphs = lines[0].divides.flatMap((divide) => divide.glyphGroup);
        for (let index = 0; index < firstLineGlyphs.length; index++) {
            const glyph = firstLineGlyphs[index];
            expect(glyph.left + glyph.width).toBeLessThanOrEqual(200.01);
            if (index > 0) {
                const prev = firstLineGlyphs[index - 1];
                expect(glyph.left).toBeGreaterThanOrEqual(prev.left + prev.width - 0.01);
            }
        }
    });

    it.each([160, 200])('clamps a CENTER tab stop at or past the column right edge (%s)', (offset) => {
        const content = 'AA\tBBBBBBBBBB';
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 200, height: 400 },
                marginLeft: 20,
                marginRight: 20,
                textStyle: { fs: 11 },
            },
            body: {
                paragraphs: [{ startIndex: content.length, paragraphStyle: {
                    tabStops: [{ offset, alignment: TabStopAlignment.CENTER }],
                } }],
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines).toHaveLength(1);
        const visibleGlyphs = lines[0].divides.flatMap((divide) => divide.glyphGroup).filter((glyph) => glyph.content.trim().length > 0);
        const lastVisible = visibleGlyphs[visibleGlyphs.length - 1];
        expect(lastVisible.left + lastVisible.width).toBeCloseTo(160, 1);
    });

    it('does not emit a blank tab-only line for an oversized word after an end tab', () => {
        const content = 'AA\tSupercalifragilisticexpialidocious';
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                autoHyphenation: BooleanNumber.FALSE,
                pageSize: { width: 200, height: 400 },
                marginLeft: 20,
                marginRight: 20,
                textStyle: { fs: 11 },
            },
            body: {
                paragraphs: [{ startIndex: content.length, paragraphStyle: {
                    tabStops: [{ offset: 160, alignment: TabStopAlignment.END }],
                } }],
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        const lineTexts = lines.map((line) => line.divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.content).join('').replace(/\r$/, ''));
        for (const lineText of lineTexts) {
            expect(lineText).not.toBe('\t');
        }
    });

    it.each([
        { mode: '11', punctuation: ')', hangingPunctuation: undefined, rows: 1 },
        { mode: '14', punctuation: ')', hangingPunctuation: BooleanNumber.TRUE, rows: 1 },
        { mode: '14', punctuation: ')', hangingPunctuation: BooleanNumber.FALSE, rows: 2 },
        { mode: '14', punctuation: 'x', hangingPunctuation: undefined, rows: 2 },
        { mode: '15', punctuation: ')', hangingPunctuation: BooleanNumber.TRUE, rows: 2 },
    ])('matches Word closing punctuation in compatibility mode $mode ($punctuation, $hangingPunctuation)', ({ mode, punctuation, hangingPunctuation, rows }) => {
        const content = `a ${'x'.repeat(47)}${punctuation}`;
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: mode },
                pageSize: { width: 396, height: 800 },
                marginLeft: 0,
                marginRight: 0,
                textStyle: { fs: 11 },
            },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { hangingPunctuation } }] },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        expect(pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)))).toHaveLength(rows);
    });

    it('keeps the entire positioned end-tab field on an indented line', () => {
        const bed = createParagraphLayoutTestBed('\t行业点评', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                textRuns: [{ st: 0, ed: 1, ts: { positionedTab: { alignment: 3, relativeTo: 'margin' } } }],
                paragraphs: [{ startIndex: 5, paragraphStyle: { indentFirstLine: { v: 157.92 }, snapToGrid: 0 } }],
            },
        });
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = bed;
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines).toHaveLength(1);
        const divide = lines[0].divides[0];
        const text = divide.glyphGroup.filter((glyph) => glyph.content && glyph.content !== '\t' && glyph.content !== '\r');
        expect(divide.glyphGroup.find((glyph) => glyph.glyphType === GlyphType.TAB)?.ts?.positionedTab).toEqual({ alignment: 3, relativeTo: 'margin' });
        expect(text.map((glyph) => glyph.content).join('')).toBe('行业点评');
        const lastGlyph = text[text.length - 1];
        expect(divide.left + divide.paddingLeft + lastGlyph.left + lastGlyph.width).toBeCloseTo(lines[0].parent!.width);
    });

    it('pulls a centered tab left when its field would pass the right edge', () => {
        const field = 'B'.repeat(8);
        const content = `A\t${field}`;
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 553.7333333333332, height: 800 }, marginLeft: 0, marginRight: 0 },
            body: {
                paragraphs: [{ startIndex: content.length, paragraphStyle: {
                    tabStops: [{ offset: 540, alignment: TabStopAlignment.CENTER }],
                } }],
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));

        // The whole centered field stays on the line; without the clamp the last glyphs overflow and wrap.
        expect(lines).toHaveLength(1);
        const divide = lines[0].divides[0];
        const glyphs = divide.glyphGroup.filter((glyph) => glyph.width > 0 && glyph.content !== '\r');
        const lastGlyph = glyphs[glyphs.length - 1];
        expect(lastGlyph.content).toBe('B');
        expect(divide.left + divide.paddingLeft + lastGlyph.left + lastGlyph.width).toBeCloseTo(lines[0].parent!.width);
    });

    it('leaves a centered tab alone while its field fits inside the line', () => {
        const tab = createGlyph(DataStreamTreeTokenType.TAB, 36);
        tab.glyphType = GlyphType.TAB;
        tab.left = 100;
        tab.width = 36;
        tab.bBox.width = 36;
        const field = Array.from({ length: 4 }, () => createGlyph('中', 24));
        const divide = { glyphGroup: [tab], width: 553.7333333333332, left: 0, paddingLeft: 0 } as IDocumentSkeletonDivide;
        const paragraphConfig = {
            paragraphStyle: { tabStops: [{ offset: 200, alignment: TabStopAlignment.CENTER }] },
        } as IParagraphConfig;

        __testing.adjustExplicitTabStop(divide, field, paragraphConfig);

        expect(tab.width).toBeCloseTo(200 - 100 - 48);
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('wraps fitting URLs as words only in traditional layout (%s)', (documentFlavor) => {
        const prefix = '说明文字'.repeat(4);
        const url = 'http://www.example.com';
        const content = `${prefix}${url}网站`;
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor, pageSize: { width: 280, height: 600 } },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { snapToGrid: BooleanNumber.FALSE } }] },
        });
        const shaped = shaping(ctx, content, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)))
            .map((line) => line.divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.content).join(''));
        expect(lines.join('')).toBe(content);
        if (documentFlavor === DocumentFlavor.TRADITIONAL) {
            expect(lines[0]).toBe(prefix);
            expect(lines[1]).toContain(url);
        } else {
            expect(lines[0].length).toBeGreaterThan(prefix.length);
        }
    });

    it('splits a URL wider than an empty traditional line without losing glyphs', () => {
        const content = `http://www.${'a'.repeat(60)}.com网站`;
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 200, height: 600 } },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { snapToGrid: BooleanNumber.FALSE } }] },
        });
        const shaped = shaping(ctx, content, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines.length).toBeGreaterThan(2);
        expect(lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup)).map((glyph) => glyph.content).join('')).toBe(content);
        for (const line of lines) {
            for (const divide of line.divides) {
                expect(divide.glyphGroup.reduce((width, glyph) => width + glyph.width, 0)).toBeLessThanOrEqual(divide.width);
            }
        }
    });

    it.each([
        { documentFlavor: DocumentFlavor.TRADITIONAL, compression: undefined, fits: true },
        { documentFlavor: DocumentFlavor.TRADITIONAL, compression: characterSpacingControlType.doNotCompress, fits: false },
        { documentFlavor: DocumentFlavor.MODERN, compression: undefined, fits: false },
    ])('uses remaining punctuation compression at a native report Western-space-to-Han boundary ($documentFlavor/$compression)', ({ documentFlavor, compression, fits }) => {
        const prefix = '年“煤改电”项目的推进下公司凭借完整的热泵专用压缩机系列提升了市场知名度。2018 ';
        const content = `${prefix}年下半年开始`;
        const measure = vi.spyOn(FontCache, 'getTextSize').mockImplementation((text) => {
            let width = 13.333333333333334;
            if (text === ' ') {
                width = 3.7034912109375;
            } else if (/^\d$/.test(text)) {
                width = 7.413497924804688;
            }
            return { width, ba: 14, bd: 3, aba: 11, abd: 1, sp: 0, sbr: 0, sbo: 0, spr: 0, spo: 0 };
        });
        try {
            const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor,
                    characterSpacingControl: compression,
                    textStyle: { ff: 'Arial', eastAsiaFontFamily: '微软雅黑', fs: 10 },
                    pageSize: { width: 564.8, height: 600 },
                },
                body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { snapToGrid: BooleanNumber.FALSE, horizontalAlign: HorizontalAlign.BOTH } }] },
            });
            const shaped = shaping(ctx, content, viewModel, paragraphNode, sectionBreakConfig);
            const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            const firstLine = lines[0].divides[0].glyphGroup.map((glyph) => glyph.content).join('');
            if (fits) {
                expect(firstLine).toBe(`${prefix}年`);
            } else {
                expect(firstLine.length).toBeLessThanOrEqual(prefix.length);
            }
            lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
            expect(lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup)).map((glyph) => glyph.content).join('')).toBe(content);
            if (fits) {
                expect(lines[0].divides[0].glyphGroupWidth).toBeCloseTo(524.8);
            }
            expect(lines[0].divides[0].glyphGroupWidth).toBeLessThanOrEqual(lines[0].divides[0].width + 1e-8);
        } finally {
            measure.mockRestore();
        }
    });

    it.each([HorizontalAlign.CENTER, HorizontalAlign.RIGHT].flatMap((horizontalAlign) =>
        [DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
            [undefined, characterSpacingControlType.doNotCompress].map((compression) => ({ horizontalAlign, documentFlavor, compression }))
        )
    ))('fits aligned table text using punctuation space ($horizontalAlign/$documentFlavor/$compression)', ({ horizontalAlign, documentFlavor, compression }) => {
        const content = '12匹喷焓款产品（R410A)';
        const widths: Record<string, number> = { R: 7.836, A: 8.448, ')': 4.008, '\r': 0 };
        const measure = vi.spyOn(FontCache, 'getTextSize').mockImplementation((text) => ({
            width: widths[text] ?? (/^\d$/.test(text) ? 7.032 : 12),
            ba: 13,
            bd: 3,
            aba: 12,
            abd: 1,
            sp: 0,
            sbr: 0,
            sbo: 0,
            spr: 0,
            spo: 0,
        }));
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor,
                characterSpacingControl: compression,
                textStyle: { ff: '微软雅黑', fs: 9 },
                pageSize: { width: 136.8 + (documentFlavor === DocumentFlavor.MODERN ? 2 * MODERN_DOCUMENT_DEFAULT_MARGIN : 40), height: 600 },
            },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { horizontalAlign, snapToGrid: BooleanNumber.FALSE } }] },
        });
        try {
            const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = bed;
            const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            expect(lines).toHaveLength(documentFlavor === DocumentFlavor.TRADITIONAL && compression === undefined ? 1 : 2);
            lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
            const glyphs = lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup));
            expect(glyphs.map((glyph) => glyph.content).join('')).toBe(`${content}\r`);
            for (const line of lines) {
                const divide = line.divides[0];
                expect(divide.glyphGroupWidth).toBeLessThanOrEqual(divide.width + 1e-6);
                expect(divide.paddingLeft).toBeGreaterThanOrEqual(0);
            }
            for (const glyph of glyphs.filter((glyph) => /^[匹喷焓款产品]$/.test(glyph.content))) {
                expect(glyph.bBox.width).toBe(12);
            }
        } finally {
            measure.mockRestore();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([HorizontalAlign.CENTER, HorizontalAlign.RIGHT])('retains Western word spacing with alignment %s', (horizontalAlign) => {
        const content = 'AAAA AAAA AAAA';
        const measure = vi.spyOn(FontCache, 'getTextSize').mockImplementation((text) => ({
            width: text === '\r' ? 0 : 8,
            ba: 10,
            bd: 4,
            aba: 10,
            abd: 4,
            sp: 0,
            sbr: 0,
            sbo: 0,
            spr: 0,
            spo: 0,
        }));
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 142, height: 600 } },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { horizontalAlign } }] },
        });
        try {
            const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = bed;
            const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const lines = pages[0].sections[0].columns[0].lines;
            expect(lines).toHaveLength(2);
            lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
            expect(lines[0].divides[0].glyphGroup.find((glyph) => glyph.content === ' ')?.width).toBe(8);
        } finally {
            measure.mockRestore();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('does not pull an extra Han character onto a traditional line by pre-compressing a punctuation pair', () => {
        const content = '甲），乙丙丁戊己庚辛';
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 90, height: 600 } },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { snapToGrid: BooleanNumber.FALSE, horizontalAlign: HorizontalAlign.BOTH } }] },
        });
        const shaped = shaping(ctx, content, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines[0].divides[0].glyphGroup.map((glyph) => glyph.content).join('')).toBe('甲），乙丙丁');
        lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
        const divide = lines[0].divides[0];
        const lastGlyph = divide.glyphGroup[divide.glyphGroup.length - 1];
        expect(lastGlyph.left + lastGlyph.width).toBeCloseTo(divide.width);
    });

    it.each([undefined, characterSpacingControlType.doNotCompress])('matches the 9pt left-aligned report line without shrinking Han advances: %s', (compression) => {
        // Native report line: 57 full-width glyphs in 509.4pt, with two punctuation
        // advances reduced from 9pt to 7.2pt. The following Han glyph starts a new line.
        const firstLine = `${'甲'.repeat(35)}，${'乙'.repeat(13)}、${'丙'.repeat(7)}`;
        const content = `${firstLine}丁戊己`;
        const measure = vi.spyOn(FontCache, 'getTextSize').mockReturnValue({
            width: 12,
            ba: 10,
            bd: 4,
            aba: 10,
            abd: 4,
            sp: 0,
            sbr: 0,
            sbo: 0,
            spr: 0,
            spo: 0,
        });
        try {
            const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    characterSpacingControl: compression,
                    textStyle: { ff: 'Arial', fs: 9 },
                    pageSize: { width: 679.2 + 40, height: 600 },
                },
                body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { snapToGrid: BooleanNumber.FALSE, horizontalAlign: HorizontalAlign.LEFT } }] },
            });
            const shaped = shaping(ctx, content, viewModel, paragraphNode, sectionBreakConfig);
            const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            const divide = lines[0].divides[0];
            expect(divide.glyphGroup.map((glyph) => glyph.content).join(''))
                .toBe(compression === undefined ? firstLine : firstLine.slice(0, -1));
            lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
            for (const glyph of divide.glyphGroup) {
                const punctuation = glyph.content === '，' || glyph.content === '、';
                expect(glyph.width).toBeCloseTo(punctuation && compression === undefined ? 9.6 : 12);
            }
        } finally {
            measure.mockRestore();
        }
    });

    it.each([
        [undefined, false],
        [0, true],
        [-1, false],
        [Number.NaN, false],
    ] as const)('honors explicit line-wrap tolerance without changing legacy defaults (%s)', (tolerance, overflow) => {
        const glyph = createGlyph('外', 10);
        // The extra CJK character fits within the legacy 3px allowance, but not within the box.
        expect(__testing.isGlyphGroupBeyondDivideWidth([glyph], 840, 847.428, false, undefined, false, tolerance)).toBe(overflow);
        expect(__testing.isGlyphGroupBeyondDivideWidth([glyph], 837.428, 847.428, false, undefined, false, tolerance)).toBe(false);
    });

    it('does not wrap an exactly fitting fractional advance because of floating-point residue', () => {
        expect(__testing.isGlyphGroupBeyondDivideWidth([createGlyph('甲', 0.1)], 0.2, 0.3, false, undefined, false, 0)).toBe(false);
        expect(__testing.isGlyphGroupBeyondDivideWidth([createGlyph('甲', 0.101)], 0.2, 0.3, false, undefined, false, 0)).toBe(true);
    });

    it('uses trailing CJK punctuation shrinkability when deciding line overflow', () => {
        const text = createGlyph('字', 10);
        const punctuation = createGlyph('，', 10);
        punctuation.adjustability.shrinkability = [0, 5];

        expect(__testing.isGlyphGroupBeyondDivideWidth([text, punctuation], 85, 100)).toBe(false);
        punctuation.adjustability.shrinkability = [0, 0];
        expect(__testing.isGlyphGroupBeyondDivideWidth([text, punctuation], 85, 100)).toBe(true);
    });

    it.each([
        { documentFlavor: DocumentFlavor.TRADITIONAL, compression: undefined, horizontalAlign: HorizontalAlign.JUSTIFIED, suffix: '2021年末', firstLine: '甲，乙，丙，2021' },
        { documentFlavor: DocumentFlavor.TRADITIONAL, compression: characterSpacingControlType.doNotCompress, horizontalAlign: HorizontalAlign.JUSTIFIED, suffix: '2021年末', firstLine: '甲，乙，丙，' },
        { documentFlavor: DocumentFlavor.MODERN, compression: undefined, horizontalAlign: HorizontalAlign.JUSTIFIED, suffix: '2021年末', firstLine: '甲，乙，丙，' },
        { documentFlavor: DocumentFlavor.TRADITIONAL, compression: undefined, horizontalAlign: HorizontalAlign.LEFT, suffix: '2021年末', firstLine: '甲，乙，丙，2021' },
        { documentFlavor: DocumentFlavor.TRADITIONAL, compression: characterSpacingControlType.doNotCompress, horizontalAlign: HorizontalAlign.LEFT, suffix: '2021年末', firstLine: '甲，乙，丙，' },
        { documentFlavor: DocumentFlavor.TRADITIONAL, compression: undefined, horizontalAlign: HorizontalAlign.JUSTIFIED, suffix: '文字排版正常', firstLine: '甲，乙，丙，文字排' },
        { documentFlavor: DocumentFlavor.TRADITIONAL, compression: undefined, horizontalAlign: HorizontalAlign.BOTH, suffix: '文字排版正常', firstLine: '甲，乙，丙，文字排' },
        { documentFlavor: DocumentFlavor.TRADITIONAL, compression: undefined, horizontalAlign: HorizontalAlign.BOTH, suffix: '丁，文字排版正常', firstLine: '甲，乙，丙，丁，文' },
        { documentFlavor: DocumentFlavor.TRADITIONAL, compression: undefined, horizontalAlign: HorizontalAlign.DISTRIBUTED, suffix: '文字排版正常', firstLine: '甲，乙，丙，文字排' },
        { documentFlavor: DocumentFlavor.TRADITIONAL, compression: undefined, horizontalAlign: HorizontalAlign.LEFT, suffix: '文字排版正常', firstLine: '甲，乙，丙，文字排' },
    ])('respects traditional character compression independently of justification: $documentFlavor/$compression/$horizontalAlign/$suffix', ({ documentFlavor, compression, horizontalAlign, suffix, firstLine }) => {
        const content = `甲，乙，丙，${suffix}`;
        const margin = documentFlavor === DocumentFlavor.MODERN ? MODERN_DOCUMENT_DEFAULT_MARGIN : 20;
        const { ctx, paragraphNode, viewModel, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor, characterSpacingControl: compression, pageSize: { width: 72 + margin * 2, height: 600 } },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { snapToGrid: BooleanNumber.FALSE, horizontalAlign } }] },
        });
        const shaped = shaping(ctx, content, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        const firstDivide = lines[0].divides[0];
        expect(firstDivide.glyphGroup.map((glyph) => glyph.content).join(''))
            .toBe(firstLine);
        lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
        const glyphs = firstDivide.glyphGroup;
        for (let i = 1; i < glyphs.length; i++) {
            expect(glyphs[i].left).toBeCloseTo(glyphs[i - 1].left + glyphs[i - 1].width);
        }
        if (firstLine !== '甲，乙，丙，') {
            const lastGlyph = glyphs[glyphs.length - 1];
            expect(lastGlyph.left + lastGlyph.width).toBeLessThanOrEqual(firstDivide.width + 1e-8);
        }
    });

    it.each([HorizontalAlign.JUSTIFIED, HorizontalAlign.BOTH])('justifies Western word spaces even when East Asian punctuation compression is disabled (%s)', (horizontalAlign) => {
        const content = 'aa bb cc dd';
        const { ctx, paragraphNode, viewModel, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                characterSpacingControl: characterSpacingControlType.doNotCompress,
                pageSize: { width: 108, height: 600 },
                textStyle: { fs: 11 },
            },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { horizontalAlign } }] },
        });
        const shaped = shaping(ctx, content, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines[0].divides[0].glyphGroup.map((glyph) => glyph.content).join('').trimEnd()).toBe('aa bb cc');
        const visibleGlyphs = lines[0].divides[0].glyphGroup.filter((glyph) => glyph.content.trim());
        const lastVisibleGlyph = visibleGlyphs[visibleGlyphs.length - 1];
        expect(lastVisibleGlyph.left + lastVisibleGlyph.width).toBeCloseTo(68);
    });

    it.each([
        { content: 'aa bb cc dddd ee', width: 98, horizontalAlign: HorizontalAlign.BOTH, hanging: false, first: 'aa bb cc dddd', count: 2 },
        { content: 'aa bb cc dddd ee', width: 97.9, horizontalAlign: HorizontalAlign.BOTH, hanging: false, first: 'aa bb cc', count: 2 },
        { content: 'aa bb cc dddd ee', width: 98, horizontalAlign: HorizontalAlign.LEFT, hanging: false, first: 'aa bb cc', count: 2 },
        { content: 'aa bb cc dd ee', width: 82, horizontalAlign: HorizontalAlign.BOTH, hanging: false, first: 'aa bb cc', count: 2 },
        { content: 'aa bb cc dd ee', width: 84, horizontalAlign: HorizontalAlign.BOTH, hanging: false, first: 'aa bb cc dd', count: 2 },
        { content: 'aa bb cc dd', width: 82, horizontalAlign: HorizontalAlign.BOTH, hanging: false, first: 'aa bb cc dd', count: 1 },
        { content: 'aa bb cc dd', width: 82, horizontalAlign: HorizontalAlign.JUSTIFIED, hanging: false, first: 'aa bb cc dd', count: 1 },
        { content: 'aa bb cc dd', width: 81.9, horizontalAlign: HorizontalAlign.BOTH, hanging: false, first: 'aa bb cc', count: 2 },
        { content: 'aa bb cc dd', width: 82, horizontalAlign: HorizontalAlign.LEFT, hanging: false, first: 'aa bb cc', count: 2 },
        { content: 'aa bb cc dd.', width: 90, horizontalAlign: HorizontalAlign.BOTH, hanging: false, first: 'aa bb cc dd.', count: 1 },
        { content: 'aa bb cc dd.', width: 86, horizontalAlign: HorizontalAlign.BOTH, hanging: true, first: 'aa bb cc dd.', count: 1 },
        { content: 'aa bb cc dd.', width: 86, horizontalAlign: HorizontalAlign.BOTH, hanging: false, first: 'aa bb cc', count: 2 },
        { content: 'aa bb cc dd.x', width: 86, horizontalAlign: HorizontalAlign.BOTH, hanging: true, first: 'aa bb cc', count: 2 },
        { content: 'aa bb cc dd....', width: 86, horizontalAlign: HorizontalAlign.BOTH, hanging: true, first: 'aa bb cc', count: 2 },
    ])('bounds Word justified compression and terminal punctuation ($content/$width/$horizontalAlign/$hanging)', ({ content, width, horizontalAlign, hanging, first, count }) => {
        const { ctx, paragraphNode, viewModel, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: 15 },
                characterSpacingControl: characterSpacingControlType.doNotCompress,
                pageSize: { width: width + 40, height: 600 },
            },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { horizontalAlign, hangingPunctuation: hanging ? BooleanNumber.TRUE : BooleanNumber.FALSE } }] },
        });
        const shaped = shaping(ctx, content, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines).toHaveLength(count);
        expect(lines[0].divides[0].glyphGroup.map((glyph) => glyph.content).join('').trimEnd()).toBe(first);
        const visible = lines[0].divides[0].glyphGroup.filter((glyph) => glyph.content.trim());
        const last = visible[visible.length - 1];
        const overhang = hanging && last.content === '.' ? last.width : 0;
        expect(last.left + last.width).toBeLessThanOrEqual(width + overhang + 1e-6);
        expect(lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content))).join('').trimEnd()).toBe(content);
    });

    it.each([
        { width: 74, suffix: '文字排版正常', firstLine: '甲，乙，丙，文字排' },
        { width: 77, suffix: '文字排版正常', firstLine: '甲，乙，丙，文字排版' },
        { width: 59, suffix: '21。后续', firstLine: '甲，乙，丙，21。' },
        { width: 89, suffix: '丁，戊2021年末', firstLine: '甲，乙，丙，丁，戊2021' },
        { width: 88, suffix: '丁，戊2021年末', firstLine: '甲，乙，丙，丁，戊' },
    ])('chooses the closer legal CJK break after line-end punctuation adjustment ($width/$suffix)', ({ width, suffix, firstLine }) => {
        const content = `甲，乙，丙，${suffix}`;
        const { ctx, paragraphNode, viewModel, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: width + 40, height: 600 } },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { snapToGrid: BooleanNumber.FALSE, horizontalAlign: HorizontalAlign.BOTH } }] },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        const divide = lines[0].divides[0];
        expect(divide.glyphGroup.map((glyph) => glyph.content).join('')).toBe(firstLine);
        lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
        expect(divide.glyphGroupWidth).toBeCloseTo(width, 5);
        expect(lines.flatMap((line) => line.divides.flatMap((part) => part.glyphGroup)).map((glyph) => glyph.content).join(''))
            .toBe(`${content}\r`);
        viewModel.dispose();
    });

    it.each([
        { offsetLeft: 485, wordWidth: 40, punctuationShrink: 24.2, overflows: false },
        { offsetLeft: 485, wordWidth: 40, punctuationShrink: 23, overflows: true },
        { offsetLeft: 505, wordWidth: 10, punctuationShrink: 20, overflows: true },
    ])('limits Western-word compression to a fitting preceding line and pixel rounding ($offsetLeft/$punctuationShrink)', ({ offsetLeft, wordWidth, punctuationShrink, overflows }) => {
        const punctuation = createGlyph('，', 60);
        punctuation.adjustability.shrinkability = [0, punctuationShrink];
        expect(__testing.isGlyphGroupBeyondDivideWidth(
            [createGlyph('2024', wordWidth)],
            offsetLeft,
            500,
            false,
            [createGlyph('文', offsetLeft - 60), punctuation]
        )).toBe(overflows);
    });

    it.each([
        { preceding: '8', space: ' ', incoming: '年', punctuationShrink: 20, overflows: false },
        { preceding: 'A', space: ' ', incoming: '中', punctuationShrink: 20, overflows: false },
        { preceding: '8', space: ' ', incoming: '年', punctuationShrink: 10, overflows: true },
        { preceding: '字', space: ' ', incoming: '年', punctuationShrink: 20, overflows: true },
        { preceding: '8', space: ' ', incoming: 'A', punctuationShrink: 20, overflows: true },
        { preceding: '8', space: '\u00A0', incoming: '年', punctuationShrink: 20, overflows: true },
    ])('bounds punctuation borrowing at explicit Western-space boundaries ($preceding/$space/$incoming/$punctuationShrink)', ({ preceding, space, incoming, punctuationShrink, overflows }) => {
        const punctuation = createGlyph('，', 40);
        punctuation.adjustability.shrinkability = [0, punctuationShrink];
        expect(__testing.isGlyphGroupBeyondDivideWidth(
            [createGlyph(incoming, 10)],
            505,
            500,
            false,
            [createGlyph('文', 455), punctuation, createGlyph(preceding, 7), createGlyph(space, 3)]
        )).toBe(overflows);
    });

    it.each([0, 2])('prefers natural gap expansion only at a new Western-to-Han boundary (%i)', (autoSpacing) => {
        const preceding = createGlyph('甲A乙B', 94);
        preceding.adjustability.stretchability = [0, 6];
        preceding.adjustability.shrinkability = [0, 6];
        const incoming = createGlyph('中', 10 + autoSpacing);
        incoming.autoSpacing = [autoSpacing, 0];
        incoming.adjustability.stretchability = [autoSpacing / 2, 0];
        incoming.adjustability.shrinkability = [autoSpacing / 2, 0];
        expect(__testing.isGlyphGroupBeyondDivideWidth([incoming], 94, 100, false, [preceding]))
            .toBe(autoSpacing > 0);
    });

    it('does not borrow compression across a fixed tab anchor', () => {
        const punctuation = createGlyph('，', 20);
        punctuation.adjustability.shrinkability = [0, 10];
        const word = createGlyph('2021', 20);
        const tab = createGlyph('\t', 0);
        tab.glyphType = GlyphType.TAB;
        expect(__testing.isGlyphGroupBeyondDivideWidth([word], 85, 100, false, [punctuation])).toBe(false);
        expect(__testing.isGlyphGroupBeyondDivideWidth([createGlyph('文字', 20)], 85, 100, false, [punctuation])).toBe(false);
        expect(__testing.isGlyphGroupBeyondDivideWidth([word], 85, 100, false, [punctuation, tab])).toBe(true);
        expect(__testing.isGlyphGroupBeyondDivideWidth([tab, word], 85, 100, false, [punctuation])).toBe(true);
    });

    it.each([
        { content: '中A文B', width: 8, expectedLines: ['中', 'A', '文', 'B\r'], widths: [8, 8, 8, 8] },
        { content: '中A文B', width: 100, expectedLines: ['中A文B\r'], widths: [10, 8, 12, 8] },
        { content: 'A中文B', width: 26, expectedLines: ['A中文', 'B\r'], widths: [8, 10, 8, 8] },
    ])('keeps automatic CJK/Latin spacing only between glyphs on the same line: $content/$width', ({ content, width, expectedLines, widths }) => {
        const { ctx, paragraphNode, viewModel, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: width + 40, height: 600 } },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { snapToGrid: BooleanNumber.FALSE, horizontalAlign: HorizontalAlign.LEFT } }] },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines.map((line) => line.divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.content).join(''))).toEqual(expectedLines);
        const glyphs = lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup))
            .filter((glyph) => glyph.content !== '\r' && glyph.content !== '');
        expect(glyphs.map((glyph) => glyph.width)).toEqual(widths);
        for (const line of lines) {
            expect(line.divides[0].glyphGroup[0].xOffset).toBe(0);
        }
        viewModel.dispose();
    });

    it.each(['', '\r', '\u2028'])('allows explicit hanging punctuation before a terminal control (%j)', (control) => {
        const text = createGlyph('字', 10);
        const punctuation = createGlyph('。', 10);
        punctuation.adjustability.shrinkability = [0, 0];
        const glyphs = [text, punctuation];
        if (control) {
            glyphs.push(createGlyph(control, 0), createGlyph('', 0));
        }

        expect(__testing.isGlyphGroupBeyondDivideWidth(glyphs, 85, 100)).toBe(true);
        expect(__testing.isGlyphGroupBeyondDivideWidth(glyphs, 85, 100, true)).toBe(false);
    });

    it.each([0, 1, 2])('allows hanging punctuation before %s structural terminators', (terminatorCount) => {
        const text = createGlyph('字', 10);
        const punctuation = createGlyph('。', 10);
        punctuation.adjustability.shrinkability = [0, 0];
        const paragraph = createGlyph(DataStreamTreeTokenType.PARAGRAPH, 8);
        const section = createGlyph(DataStreamTreeTokenType.SECTION_BREAK, 8);
        section.streamType = DataStreamTreeTokenType.SECTION_BREAK;
        const glyphs = [text, punctuation, ...[paragraph, section].slice(0, terminatorCount)];
        expect(__testing.isGlyphGroupBeyondDivideWidth(glyphs, 85, 100)).toBe(true);
        expect(__testing.isGlyphGroupBeyondDivideWidth(glyphs, 85, 100, true)).toBe(false);
    });

    it.each([
        ['ja-JP', undefined, '）', true],
        ['ja', undefined, '」', true],
        ['JA-jp', undefined, '！', true],
        ['ja-JP', undefined, '。', false],
        ['ja-JP', undefined, '、', false],
        ['ja-JP', undefined, '．', false],
        ['ja-JP', undefined, '，', false],
        ['zh-CN', undefined, '）', false],
        [undefined, undefined, '）', false],
        ['ja-JP', 'en-US', '）', true],
        ['ja-JP', 'ja-JP', '）', true],
        ['ja-JP', 'zh-CN', '）', false],
        ['ja-JP', 'zh-TW', '）', false],
        ['ja-JP', 'ko-KR', '）', false],
        ['zh-CN', 'ja-JP', '）', true],
        ['zh-CN', 'en-US', '）', false],
        ['en-US', 'ja-JP', '）', true],
        ['ko-KR', 'ja-JP', '）', true],
    ] as const)('uses authored language %s / %s for hanging %s without changing compression', (lang, altLang, content, overflow) => {
        const text = createGlyph('字', 10);
        const punctuation = createGlyph(content, 10);
        punctuation.ts = { lang, altLang };
        punctuation.adjustability.shrinkability = [0, 0];
        const glyphs = [text, punctuation, createGlyph('\r', 0)];
        expect(__testing.isGlyphGroupBeyondDivideWidth(glyphs, 85, 100, true)).toBe(overflow);
        expect(__testing.isGlyphGroupBeyondDivideWidth(glyphs, 85, 100, false)).toBe(true);
        punctuation.adjustability.shrinkability = [0, 5];
        expect(__testing.isGlyphGroupBeyondDivideWidth(glyphs, 85, 100, false)).toBe(false);
    });

    it('keeps direct paragraph indents before bullet list defaults', () => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('Item');
        const shapedTextList = shaping(ctx, paragraphNode.content!, ctx.viewModel, paragraphNode, sectionBreakConfig);
        const bulletSkeleton = {
            listId: 'list-1',
            symbol: '-',
            ts: { ff: 'Arial', fs: 9 },
            startIndexItem: 1,
            paragraphProperties: {
                indentFirstLine: { v: 0 },
                hanging: { v: 24 },
                indentStart: { v: 48 },
            },
        };

        const paragraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: {
                hanging: { v: 12 },
                indentStart: { v: 12 },
            },
            bulletSkeleton,
        } as unknown as IParagraphConfig;

        layoutParagraph(
            ctx,
            shapedTextList[0].glyphs,
            [curPage],
            sectionBreakConfig,
            paragraphConfig,
            true
        );

        expect(paragraphConfig.paragraphStyle?.indentStart).toEqual({ v: 12 });
        expect(paragraphConfig.paragraphStyle?.hanging).toEqual({ v: 12 });
        expect(curPage.sections[0].columns[0].lines[0].divides[0].paddingLeft).toBe(0);
        expect(curPage.sections[0].columns[0].lines[0].divides[0].glyphGroup[0].width).toBe(12);
    });

    it('lays out first shaped text without bullet', () => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('Hello world');
        const shapedTextList = shaping(ctx, paragraphNode.content!, ctx.viewModel, paragraphNode, sectionBreakConfig);

        const paragraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: {},
        } as unknown as IParagraphConfig;

        const result = layoutParagraph(
            ctx,
            shapedTextList[0].glyphs,
            [curPage],
            sectionBreakConfig,
            paragraphConfig,
            true
        );

        expect(result.length).toBe(1);
    });

    it('lays out non-first shaped text into existing page', () => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('Hello world this is a test');
        const shapedTextList = shaping(ctx, paragraphNode.content!, ctx.viewModel, paragraphNode, sectionBreakConfig);

        const paragraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: {},
        } as unknown as IParagraphConfig;

        // First layout
        let result = layoutParagraph(
            ctx,
            shapedTextList[0].glyphs,
            [curPage],
            sectionBreakConfig,
            paragraphConfig,
            true
        );

        // Subsequent layout with isParagraphFirstShapedText=false
        if (shapedTextList.length > 1) {
            result = layoutParagraph(
                ctx,
                shapedTextList[1].glyphs,
                result,
                sectionBreakConfig,
                paragraphConfig,
                false
            );
        }

        expect(result.length).toBeGreaterThanOrEqual(1);
    });

    it('does not recurse indefinitely when floating drawings cover the available line width', () => {
        const { ctx, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('');
        curPage.skeDrawings = new Map(
            Array.from({ length: 4 }, (_, index) => [`float-${index}`, {
                drawingId: `float-${index}`,
                aTop: index,
                aLeft: 20,
                width: 280,
                height: 120,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    wrapText: WrapTextType.BOTH_SIDES,
                    behindDoc: BooleanNumber.FALSE,
                    distL: 0,
                    distR: 0,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH },
                    },
                },
            }])
        ) as any;
        const paragraphConfig = {
            paragraphIndex: 0,
            paragraphStyle: {},
        } as unknown as IParagraphConfig;
        const glyphGroup = [{
            glyphType: GlyphType.WORD,
            content: 'Dense',
            count: 5,
            width: 80,
            left: 0,
            xOffset: 0,
            bBox: { ba: 8, bd: 4 },
        }] as any;

        expect(() =>
            layoutParagraph(ctx, glyphGroup, [curPage], sectionBreakConfig, paragraphConfig, true)
        ).not.toThrow(RangeError);
    });

    it('closes zero-width floating anchor lines without recursing through every divide', () => {
        const { ctx, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('');
        const column = curPage.sections[0].columns[0];
        const anchorGlyph = {
            glyphType: GlyphType.PLACEHOLDER,
            streamType: DataStreamTreeTokenType.CUSTOM_BLOCK,
            content: '',
            count: 1,
            width: 0,
            left: 0,
            xOffset: 0,
            drawingId: 'anchor',
            bBox: { ba: 0, bd: 0 },
        };
        const zeroWidthAnchorLine = {
            paragraphIndex: 0,
            type: LineType.PARAGRAPH,
            divides: Array.from({ length: 20_000 }, (_, index) => ({
                glyphGroup: index === 0 ? [anchorGlyph] : [],
                width: 100,
                left: index,
                paddingLeft: 0,
                isFull: false,
                st: 0,
                ed: 0,
            })),
            lineHeight: 0,
            contentHeight: 0,
            top: 0,
            lineIndex: 0,
            parent: column,
        } as any;
        column.lines.push(zeroWidthAnchorLine);
        const paragraphConfig = {
            paragraphIndex: 0,
            paragraphStyle: {},
            paragraphNonInlineSkeDrawings: new Map([['anchor', {
                drawingId: 'anchor',
                aTop: 0,
                aLeft: 0,
                width: 10,
                height: 10,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: BooleanNumber.FALSE,
                    docTransform: {
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH },
                    },
                },
            }]]),
        } as unknown as IParagraphConfig;
        const glyphGroup = [{
            glyphType: GlyphType.WORD,
            content: 'Text',
            count: 4,
            width: 40,
            left: 0,
            xOffset: 0,
            bBox: { ba: 8, bd: 4 },
        }] as any;

        expect(() =>
            layoutParagraph(ctx, glyphGroup, [curPage], sectionBreakConfig, paragraphConfig, false)
        ).not.toThrow(RangeError);
    });

    it('treats empty zero-size glyphs as ignorable in zero-width floating anchor lines', () => {
        const { ctx, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('');
        const column = curPage.sections[0].columns[0];
        const anchorGlyph = {
            glyphType: GlyphType.PLACEHOLDER,
            streamType: DataStreamTreeTokenType.CUSTOM_BLOCK,
            content: '',
            count: 1,
            width: 0,
            left: 0,
            xOffset: 0,
            drawingId: 'anchor',
            bBox: { ba: 0, bd: 0 },
        };
        const emptyGlyph = {
            glyphType: GlyphType.WORD,
            content: '',
            count: 0,
            width: 0,
            left: 0,
            xOffset: 0,
            bBox: { ba: 0, bd: 0 },
        };
        const divide = {
            glyphGroup: [anchorGlyph, emptyGlyph],
            width: 100,
            left: 0,
            paddingLeft: 0,
            isFull: false,
            st: 0,
            ed: 0,
        } as any;
        const zeroWidthAnchorLine = {
            paragraphIndex: 0,
            type: LineType.PARAGRAPH,
            divides: [divide],
            lineHeight: 0,
            contentHeight: 0,
            top: 0,
            lineIndex: 0,
            parent: column,
        } as any;
        divide.parent = zeroWidthAnchorLine;
        column.lines.push(zeroWidthAnchorLine);
        const paragraphConfig = {
            paragraphIndex: 0,
            paragraphStyle: {},
            paragraphNonInlineSkeDrawings: new Map([['anchor', {
                drawingId: 'anchor',
                aTop: 0,
                aLeft: 0,
                width: 10,
                height: 10,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: BooleanNumber.FALSE,
                    docTransform: {
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH },
                    },
                },
            }]]),
        } as unknown as IParagraphConfig;
        const glyphGroup = [{
            glyphType: GlyphType.WORD,
            content: 'Y',
            count: 1,
            width: 8,
            left: 0,
            xOffset: 0,
            bBox: { ba: 8, bd: 4 },
        }] as any;

        layoutParagraph(ctx, glyphGroup, [curPage], sectionBreakConfig, paragraphConfig, false);

        expect(column.lines).toHaveLength(2);
        expect(column.lines[0].divides.every((divide) => divide.isFull)).toBe(true);
        expect(column.lines[1].divides[0].glyphGroup).toEqual(glyphGroup);
    });

    it('end-to-end: shapes and lays out text through lineBreaking', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('Hello world');
        const shapedTextList = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const result = lineBreaking(ctx, viewModel, shapedTextList, curPage, paragraphNode, sectionBreakConfig, null);

        expect(result.length).toBeGreaterThanOrEqual(1);
        const lastPage = result[result.length - 1];
        expect(lastPage.sections.length).toBeGreaterThan(0);
    });

    it.each([[90, 1], [100, 2]])('uses character scale %s when choosing line breaks', (sa, lineCount) => {
        const text = '一二三四五六七八九十一二';
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(text, {
            body: {
                textRuns: [{ st: 0, ed: text.length, ts: { sa } }],
                paragraphs: [{ startIndex: text.length, paragraphId: 'scaled', paragraphStyle: { snapToGrid: BooleanNumber.FALSE, textStyle: { sa } } }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 130, height: 600 },
            },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL);
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        expect(shaped.flatMap((part) => part.glyphs).filter((glyph) => glyph.content !== '\r').reduce((sum, glyph) => sum + glyph.width, 0)).toBeCloseTo(96 * sa / 100);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        expect(pages[0].sections[0].columns[0].lines).toHaveLength(lineCount);
    });

    it.each([
        [DocumentFlavor.TRADITIONAL, false, true, false],
        [DocumentFlavor.TRADITIONAL, true, false, false],
        [DocumentFlavor.MODERN, false, false, false],
        [DocumentFlavor.TRADITIONAL, true, true, true],
        [DocumentFlavor.MODERN, true, false, true],
    ])('keeps only structural table anchors heightless: flavor=%s authored=%s heightless=%s framed=%s', (documentFlavor, authored, heightless, framed) => {
        const T = DataStreamTreeTokenType;
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const paragraphFrame = framed ? { wrap: 'around', horizontalAnchor: 'page', verticalAnchor: 'page', x: '1', y: '1' } : undefined;
        const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(`${tableStream}${T.PARAGRAPH}`, {
            body: {
                paragraphs: [
                    { startIndex: tableStream.indexOf(T.PARAGRAPH), paragraphId: 'cell' },
                    ...(authored ? [{ startIndex: tableStream.length, paragraphId: 'authored-anchor', paragraphStyle: { paragraphFrame } }] : []),
                    { startIndex: tableStream.length + 1, paragraphId: 'following-empty-paragraph', paragraphStyle: { paragraphFrame } },
                ],
                tables: [{ tableId: 'table', startIndex: 0, endIndex: tableStream.length }],
            },
            tableSource: {
                table: {
                    tableId: 'table',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE },
                    },
                    dist: { top: 0, bottom: 0, left: 0, right: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 280 } },
                    tableRows: [{
                        tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 280 } } }],
                        trHeight: { val: { v: 80 }, hRule: TableRowHeightRule.EXACT },
                    }],
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 280 } } }],
                },
            },
            documentStyle: { documentFlavor },
        });
        const table = createTableSkeleton(ctx, curPage, viewModel, paragraphNode.children[0], sectionBreakConfig);
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, table);
        const anchorLine = pages[0].sections[0].columns[0].lines[0];

        expect(table?.height).toBe(80);
        expect(anchorLine.top).toBeCloseTo(table!.top + table!.height);
        if (heightless) {
            expect(anchorLine.lineHeight).toBe(0);
        } else {
            expect(anchorLine.lineHeight).toBeGreaterThan(0);
        }

        const followingNode = viewModel.getChildren()[0].children[1];
        const followingShaped = shaping(ctx, followingNode.content!, viewModel, followingNode, sectionBreakConfig);
        const followingPages = lineBreaking(ctx, viewModel, followingShaped, pages[0], followingNode, sectionBreakConfig, null);
        const followingLine = followingPages[0].sections[0].columns[0].lines[1];
        expect(followingLine.lineHeight).toBeGreaterThan(0);
        expect(followingLine.top).toBeCloseTo(anchorLine.top + anchorLine.lineHeight);
        expect(dataModel.getBody()?.dataStream).toBe(`${tableStream}${T.PARAGRAPH}${T.PARAGRAPH}${T.SECTION_BREAK}`);
    });

    it.each([
        [DocumentFlavor.TRADITIONAL, BooleanNumber.TRUE, 0],
        [DocumentFlavor.MODERN, BooleanNumber.TRUE, 23.4],
        [DocumentFlavor.TRADITIONAL, BooleanNumber.FALSE, null],
        [DocumentFlavor.MODERN, BooleanNumber.FALSE, 23.4],
        [DocumentFlavor.TRADITIONAL, { horizontalSpace: 12, wrap: 'around', verticalAnchor: 'page', horizontalAnchor: 'page', x: '1', y: '1' }, null],
        [DocumentFlavor.MODERN, { horizontalSpace: 12, wrap: 'around', verticalAnchor: 'page', horizontalAnchor: 'page', x: '1', y: '1' }, 23.4],
    ] as const)('preserves authored frame blanks except legacy structural markers: %s, %j', (documentFlavor, paragraphFrame, expectedHeight) => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('', {
            body: {
                paragraphs: [{
                    startIndex: 0,
                    paragraphId: 'empty-frame',
                    paragraphStyle: { paragraphFrame },
                }],
            },
            documentStyle: { documentFlavor },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);

        const lineHeight = pages[0].sections[0].columns[0].lines[0].lineHeight;
        if (expectedHeight == null) {
            expect(lineHeight).toBeGreaterThan(0);
        } else {
            expect(lineHeight).toBe(expectedHeight);
        }
    });

    it('retains visible text and its authored spacing inside a positioned Word frame', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('Frame text', {
            body: {
                paragraphs: [{
                    startIndex: 10,
                    paragraphId: 'visible-frame',
                    paragraphStyle: {
                        paragraphFrame: { wrap: 'around', horizontalAnchor: 'page', verticalAnchor: 'page', x: '1', y: '1' },
                        spaceAbove: { v: 10 },
                        spaceBelow: { v: 12 },
                    },
                }],
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const line = pages[0].sections[0].columns[0].lines[0];

        expect(line.lineHeight).toBeGreaterThan(10);
        expect(line.spaceBelowApply).toBe(12);
        expect(line.divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.content).join('')).toContain('Frame text');
    });

    it.each([
        [DocumentFlavor.UNSPECIFIED, undefined, 1],
        [DocumentFlavor.MODERN, undefined, 1],
        [DocumentFlavor.TRADITIONAL, undefined, 2],
        [DocumentFlavor.TRADITIONAL, 1, 1],
        [DocumentFlavor.DRAWINGML, undefined, 2],
        [DocumentFlavor.DRAWINGML, 1, 1],
    ] as const)('uses the host wrapping default with an optional explicit tolerance (%s, %s)', (documentFlavor, lineWrapTolerance, expectedLines) => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('甲乙', {
            documentStyle: {
                documentFlavor: DocumentFlavor.UNSPECIFIED,
                pageSize: { width: 55.5, height: 300 },
                marginLeft: 20,
                marginRight: 20,
                marginTop: 0,
                marginBottom: 0,
                spaceWidthEastAsian: BooleanNumber.FALSE,
                renderConfig: { lineWrapTolerance, zeroWidthParagraphBreak: BooleanNumber.TRUE },
            },
            body: { paragraphs: [{ startIndex: 2, paragraphId: 'host-wrapping', paragraphStyle: { snapToGrid: BooleanNumber.FALSE } }] },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(documentFlavor);
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        expect(pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)))).toHaveLength(expectedLines);
    });

    it.each([DocumentFlavor.DRAWINGML, DocumentFlavor.UNSPECIFIED, DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN]
        .flatMap((documentFlavor) => [undefined, BooleanNumber.FALSE, BooleanNumber.TRUE]
            .flatMap((zeroWidthParagraphBreak) => [false, true].map((empty) => ({ documentFlavor, zeroWidthParagraphBreak, empty })))))('preserves paragraph marks without wrapping fitting DrawingML text ($documentFlavor, $zeroWidthParagraphBreak, empty=$empty)', ({ documentFlavor, zeroWidthParagraphBreak, empty }) => {
        clearFontCreateConfigCache();
        const content = empty ? '' : 'AA BB';
        const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.UNSPECIFIED,
                pageSize: { width: 81, height: 300 },
                marginLeft: 20,
                marginRight: 20,
                marginTop: 0,
                marginBottom: 0,
                renderConfig: { zeroWidthParagraphBreak },
            },
            body: {
                textRuns: [{ st: content.length, ed: content.length + 1, ts: { fs: 11, bl: BooleanNumber.TRUE } }],
                paragraphs: [{ startIndex: content.length, paragraphId: 'paragraph-mark-width', paragraphStyle: { snapToGrid: BooleanNumber.FALSE } }],
            },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(documentFlavor);
        const before = JSON.stringify(dataModel.getSnapshot());
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const mark = shaped.flatMap((item) => item.glyphs).find((glyph) => glyph.content === '\r')!;
        const zeroWidth = zeroWidthParagraphBreak === BooleanNumber.TRUE || documentFlavor === DocumentFlavor.TRADITIONAL ||
            (zeroWidthParagraphBreak == null && documentFlavor === DocumentFlavor.DRAWINGML);
        const authoredMarkAdvance = 8;
        const expectedMarkAdvance = documentFlavor === DocumentFlavor.DRAWINGML
            ? Math.round(authoredMarkAdvance * 8) / 8
            : authoredMarkAdvance;
        expect(mark.width).toBe(zeroWidth ? 0 : expectedMarkAdvance);
        expect(mark.count).toBe(1);
        expect(mark.ts).toMatchObject({ fs: 11, bl: BooleanNumber.TRUE });
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines).toHaveLength(empty || zeroWidth ? 1 : 2);
        expect(lines.every((line) => line.lineHeight > 0)).toBe(true);
        expect(lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup)).map((glyph) => glyph.content).join('')).toBe(`${content}\r`);
        expect(JSON.stringify(dataModel.getSnapshot())).toBe(before);
    });

    it('keeps imported shape text on one line when browser glyph bboxes slightly exceed the box', () => {
        const text = '\u4F01\u4E1A\u6587\u5316\u5EFA\u8BBE';
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(text, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 365.3740157480315, height: 120 },
                marginTop: 0,
                marginBottom: 0,
                marginLeft: 20,
                marginRight: 20,
                paragraphLineGapDefault: 0,
            },
        });
        const glyphs = text.split('').map((char) => createGlyph(char, 54.65998840332031));
        const paragraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: {
                lineSpacing: 1,
                snapToGrid: BooleanNumber.FALSE,
                spaceAbove: { v: 0 },
                spaceBelow: { v: 0 },
            },
            useWordStyleLineHeight: false,
        } as unknown as IParagraphConfig;

        const result = layoutParagraph(ctx, glyphs, [curPage], sectionBreakConfig, paragraphConfig, true);
        const lines = result[0].sections[0].columns[0].lines;

        expect(lines).toHaveLength(1);
        expect(lines[0].divides[0].glyphGroup.map((glyph) => glyph.content).join('')).toBe(text);
    });

    it.each([DocumentFlavor.DRAWINGML, DocumentFlavor.UNSPECIFIED, DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN]
        .flatMap((documentFlavor) => [false, true].flatMap((empty) => [false, true].map((split) => ({ documentFlavor, empty, split })))))('uses paragraph-end metrics only for empty Office lines ($documentFlavor, empty=$empty, split=$split)', ({ documentFlavor, empty, split }) => {
        const measure = (markSize: number) => {
            const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(empty ? '' : 'a', {
                documentStyle: { pageSize: { width: 300, height: 300 }, marginTop: 0, marginBottom: 0, paragraphLineGapDefault: 0 },
            });
            sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(documentFlavor);
            const textGlyph = createGlyph('a', 12);
            textGlyph.fontStyle!.originFontSize = 10.5;
            textGlyph.bBox.ba = 12;
            textGlyph.bBox.bd = 3;
            const markGlyph = createGlyph('\r', 0);
            markGlyph.streamType = DataStreamTreeTokenType.PARAGRAPH;
            markGlyph.fontStyle!.originFontSize = markSize;
            markGlyph.bBox.ba = markSize;
            markGlyph.bBox.bd = markSize / 4;
            const paragraphConfig: IParagraphConfig = {
                paragraphIndex: paragraphNode.endIndex,
                paragraphStyle: { lineSpacing: 1, spacingRule: SpacingRule.AUTO, snapToGrid: BooleanNumber.FALSE },
                useWordStyleLineHeight: false,
                skeHeaders: ctx.skeletonResourceReference.skeHeaders,
                skeFooters: ctx.skeletonResourceReference.skeFooters,
            };
            if (split && !empty) {
                layoutParagraph(ctx, [textGlyph], [curPage], sectionBreakConfig, paragraphConfig, true);
            }
            const glyphs = empty || split ? [markGlyph] : [textGlyph, markGlyph];
            const pages = layoutParagraph(ctx, glyphs, [curPage], sectionBreakConfig, paragraphConfig, empty || !split);
            updateBlockIndex(pages, -1, sectionBreakConfig.documentCompatibilityPolicy);
            const lines = pages[0].sections[0].columns[0].lines;
            expect(lines).toHaveLength(1);
            expect(markGlyph.fontStyle!.originFontSize).toBe(markSize);
            return [lines[0].contentHeight, lines[0].paddingTop, lines[0].paddingBottom, lines[0].lineHeight, lines[0].asc, lines[0].dsc];
        };
        const small = measure(18);
        const large = measure(36);
        if ((documentFlavor === DocumentFlavor.DRAWINGML || documentFlavor === DocumentFlavor.TRADITIONAL) && !empty) {
            expect(large).toEqual(small);
        } else {
            expect(large).not.toEqual(small);
        }
    });

    it('uses glyph height as the base for auto line spacing when grid snapping is not explicitly enabled', () => {
        const metrics = getLineHeightMetrics(16, 0, 15.6, GridType.LINES, 1.5, SpacingRule.AUTO, BooleanNumber.FALSE, true);

        expect(getLineBoxHeight(metrics)).toBeCloseTo(24, 4);
    });

    it.each([
        { fontSize: 10.5, lineSpacing: 1.5, spacingRule: SpacingRule.AUTO, expectedHeight: 25.2 },
        { fontSize: 9, lineSpacing: 1.5, spacingRule: SpacingRule.AUTO, expectedHeight: 21.6 },
        { fontSize: 10.5, lineSpacing: 12, spacingRule: SpacingRule.EXACT, expectedHeight: 12 },
        { fontSize: 9, lineSpacing: 11, spacingRule: SpacingRule.EXACT, expectedHeight: 11 },
    ].map((entry) => ({ ...entry, documentFlavor: DocumentFlavor.DRAWINGML, inlineBlock: false })).concat([
        { fontSize: 10.5, lineSpacing: 1.5, spacingRule: SpacingRule.AUTO, expectedHeight: 28.5, documentFlavor: DocumentFlavor.UNSPECIFIED, inlineBlock: false },
        { fontSize: 10.5, lineSpacing: 12, spacingRule: SpacingRule.EXACT, expectedHeight: 12, documentFlavor: DocumentFlavor.UNSPECIFIED, inlineBlock: false },
        { fontSize: 10.5, lineSpacing: 12, spacingRule: SpacingRule.EXACT, expectedHeight: 19, documentFlavor: DocumentFlavor.DRAWINGML, inlineBlock: true },
    ]))('preserves line spacing $lineSpacing / $spacingRule at $fontSize pt with layout $documentFlavor and inline block $inlineBlock', ({ fontSize, lineSpacing, spacingRule, expectedHeight, documentFlavor, inlineBlock }) => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('ab', {
            documentStyle: {
                pageSize: { width: 300, height: 300 },
                marginTop: 0,
                marginBottom: 0,
                paragraphLineGapDefault: 0,
            },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(documentFlavor);
        const glyphs = ['a', 'b', '\r'].map((character) => {
            const glyph = createGlyph(character, character === '\r' ? 0 : 12);
            glyph.fontStyle!.originFontSize = character === '\r' ? 14 : fontSize;
            glyph.bBox.ba = 15;
            glyph.bBox.bd = 4;
            if (character === '\r') {
                glyph.streamType = DataStreamTreeTokenType.PARAGRAPH;
            } else if (inlineBlock && character === 'b') {
                glyph.streamType = DataStreamTreeTokenType.CUSTOM_BLOCK;
            }
            return glyph;
        });
        const paragraphConfig: IParagraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: { lineSpacing, spacingRule, snapToGrid: BooleanNumber.FALSE },
            useWordStyleLineHeight: false,
            skeHeaders: ctx.skeletonResourceReference.skeHeaders,
            skeFooters: ctx.skeletonResourceReference.skeFooters,
        };
        const result = layoutParagraph(ctx, glyphs, [curPage], sectionBreakConfig, paragraphConfig, true);
        const lines = result[0].sections[0].columns[0].lines;
        expect(lines).toHaveLength(1);
        expect(lines[0].lineHeight).toBeCloseTo(expectedHeight, 4);
    });

    it.each([1, 1.15, 1.5, 2].flatMap((lineSpacing) => [DocumentFlavor.DRAWINGML, DocumentFlavor.MODERN, DocumentFlavor.TRADITIONAL, DocumentFlavor.UNSPECIFIED].map((documentFlavor) => ({ lineSpacing, documentFlavor }))))('preserves automatic baseline intervals but excludes terminal leading in $documentFlavor at $lineSpacing', ({ lineSpacing, documentFlavor }) => {
        for (const lineCount of [1, 2]) {
            const { ctx, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('a\ra', {
                documentStyle: { pageSize: { width: 300, height: 300 }, marginTop: 0, marginBottom: 0, paragraphLineGapDefault: 0 },
            });
            const policy = getDocumentCompatibilityPolicy(documentFlavor);
            sectionBreakConfig.documentCompatibilityPolicy = policy;
            let pages = [curPage];
            for (let index = 0; index < lineCount; index++) {
                const glyphs = ['a', '\r'].map((content) => {
                    const glyph = createGlyph(content, content === 'a' ? 8 : 0);
                    glyph.fontStyle!.originFontSize = 9;
                    glyph.bBox.ba = 11;
                    glyph.bBox.bd = 3;
                    if (content === '\r') {
                        glyph.streamType = DataStreamTreeTokenType.PARAGRAPH;
                    }
                    return glyph;
                });
                const paragraphConfig: IParagraphConfig = {
                    paragraphIndex: index * 2 + 1,
                    paragraphStyle: { lineSpacing, spacingRule: SpacingRule.AUTO, snapToGrid: BooleanNumber.FALSE },
                    useWordStyleLineHeight: false,
                    skeHeaders: ctx.skeletonResourceReference.skeHeaders,
                    skeFooters: ctx.skeletonResourceReference.skeFooters,
                };
                pages = layoutParagraph(ctx, glyphs, pages, sectionBreakConfig, paragraphConfig, true);
            }
            const lines = pages[0].sections[0].columns[0].lines;
            expect(lines).toHaveLength(lineCount);
            const heights = lines.map((line) => line.lineHeight);
            const expectedInterval = (documentFlavor === DocumentFlavor.DRAWINGML ? 14.4 : 14) * lineSpacing;
            const expandedDrawingML = documentFlavor === DocumentFlavor.DRAWINGML && lineSpacing > 1;
            const expectedTerminal = expandedDrawingML ? Math.max(14.4, expectedInterval * 0.75 + 3) : expectedInterval;
            for (let pass = 0; pass < 2; pass++) {
                updateBlockIndex(pages, -1, policy);
                expect(lines.map((line) => line.lineHeight)).toEqual(heights);
                expect(lines[lineCount - 1].top).toBeCloseTo((lineCount - 1) * expectedInterval, 6);
                expect(pages[0].height).toBeCloseTo((lineCount - 1) * expectedInterval + expectedTerminal, 6);
                if (expandedDrawingML) {
                    expect(lines[0].paddingTop + lines[0].asc).toBeCloseTo(expectedInterval * 0.75, 6);
                }
            }
        }
    });

    it.each([
        { lineSpacing: 22, ascent: 18, descent: 4, expectedBaseline: 18 },
        { lineSpacing: 28, ascent: 22, descent: 5, expectedBaseline: 22 },
        { lineSpacing: 28, ascent: 23, descent: 6, expectedBaseline: 22 },
    ])('keeps DrawingML fixed spacing near natural glyph height within the font edges ($lineSpacing, $ascent, $descent)', ({ lineSpacing, ascent, descent, expectedBaseline }) => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('ab', {
            documentStyle: { pageSize: { width: 300, height: 300 }, marginTop: 0, marginBottom: 0, paragraphLineGapDefault: 0 },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.DRAWINGML);
        const paragraphConfig: IParagraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: { lineSpacing, spacingRule: SpacingRule.EXACT, snapToGrid: BooleanNumber.FALSE },
            useWordStyleLineHeight: false,
            skeHeaders: ctx.skeletonResourceReference.skeHeaders,
            skeFooters: ctx.skeletonResourceReference.skeFooters,
        };
        const first = createGlyph('a', 12);
        first.bBox.ba = ascent;
        first.bBox.bd = descent;
        const pages = layoutParagraph(ctx, [first], [curPage], sectionBreakConfig, paragraphConfig, true);
        const line = pages[0].sections[0].columns[0].lines[0];
        expect(line.paddingTop + ascent).toBeCloseTo(expectedBaseline, 6);
        updateBlockIndex(pages, -1, sectionBreakConfig.documentCompatibilityPolicy);
        expect(line.paddingTop + line.asc).toBeCloseTo(expectedBaseline, 6);
        const larger = createGlyph('b', 12);
        larger.bBox.ba = 46;
        larger.bBox.bd = 13;
        line.divides[0].glyphGroup.push(larger);
        for (let pass = 0; pass < 2; pass++) {
            updateBlockIndex(pages, -1, sectionBreakConfig.documentCompatibilityPolicy);
            const updatedLine = pages[0].sections[0].columns[0].lines[0];
            expect(updatedLine.paddingTop + updatedLine.asc).toBeCloseTo(lineSpacing * 0.75, 6);
            expect(updatedLine.lineHeight).toBeCloseTo(lineSpacing, 6);
        }
    });

    it.each([12, 48].flatMap((lineSpacing) => [DocumentFlavor.DRAWINGML, DocumentFlavor.MODERN, DocumentFlavor.TRADITIONAL, DocumentFlavor.UNSPECIFIED].map((documentFlavor) => ({ lineSpacing, documentFlavor }))))('keeps fixed-line baselines independent of font ascent in $documentFlavor at $lineSpacing', ({ lineSpacing, documentFlavor }) => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('ab', {
            documentStyle: { pageSize: { width: 300, height: 300 }, marginTop: 0, marginBottom: 0, paragraphLineGapDefault: 0 },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(documentFlavor);
        const paragraphConfig: IParagraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: { lineSpacing, spacingRule: SpacingRule.EXACT, snapToGrid: BooleanNumber.FALSE },
            useWordStyleLineHeight: false,
            skeHeaders: ctx.skeletonResourceReference.skeHeaders,
            skeFooters: ctx.skeletonResourceReference.skeFooters,
        };
        const first = createGlyph('a', 12);
        first.bBox.ba = 23;
        first.bBox.bd = 6;
        const second = createGlyph('b', 12);
        second.bBox.ba = 46;
        second.bBox.bd = 13;
        let pages = layoutParagraph(ctx, [first], [curPage], sectionBreakConfig, paragraphConfig, true);
        for (const append of [false, true]) {
            if (append) {
                pages = layoutParagraph(ctx, [second], pages, sectionBreakConfig, paragraphConfig, false);
            }
            updateBlockIndex(pages, -1, sectionBreakConfig.documentCompatibilityPolicy);
            const line = pages[0].sections[0].columns[0].lines[0];
            // Native PowerPoint H-glyph baselines: 9/36 at fixed spacing 12/48, across Arial/Calibri 24/48 pt.
            const expectedBaseline = documentFlavor === DocumentFlavor.DRAWINGML
                ? lineSpacing * 0.75
                : (lineSpacing - line.contentHeight) / 2 + line.asc;
            expect(line.paddingTop + line.asc).toBeCloseTo(expectedBaseline, 6);
            expect(line.lineHeight).toBeCloseTo(lineSpacing, 6);
            updateBlockIndex(pages, -1, sectionBreakConfig.documentCompatibilityPolicy);
            expect(line.paddingTop + line.asc).toBeCloseTo(expectedBaseline, 6);
        }
    });

    it.each([12, 18].flatMap((fontSize) => [
        { lineSpacing: 0.7, spacingRule: SpacingRule.AUTO },
        { lineSpacing: 1.4, spacingRule: SpacingRule.AUTO },
        { lineSpacing: 18, spacingRule: SpacingRule.EXACT },
        { lineSpacing: 36, spacingRule: SpacingRule.EXACT },
    ].flatMap((spacing) => [NumberUnitType.LINE, NumberUnitType.PERCENT].map((unit) => ({ fontSize, unit, ...spacing })))))('resolves DrawingML relative paragraph spacing independently of line spacing ($fontSize, $lineSpacing, $spacingRule, $unit)', ({ fontSize, unit, lineSpacing, spacingRule }) => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('ab', {
            documentStyle: { pageSize: { width: 300, height: 300 }, marginTop: 0, marginBottom: 0, paragraphLineGapDefault: 0 },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.DRAWINGML);
        const glyphs = ['a', 'b', '\r'].map((character) => {
            const glyph = createGlyph(character, character === '\r' ? 0 : 12);
            glyph.fontStyle!.originFontSize = character === '\r' ? 40 : fontSize;
            glyph.bBox.ba = 15;
            glyph.bBox.bd = 4;
            if (character === '\r') {
                glyph.streamType = DataStreamTreeTokenType.PARAGRAPH;
            }
            return glyph;
        });
        const paragraphConfig: IParagraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: {
                lineSpacing,
                spacingRule,
                snapToGrid: BooleanNumber.FALSE,
                spaceAbove: { v: 0.2, u: unit },
                spaceBelow: { v: 0.3, u: unit },
            },
            useWordStyleLineHeight: false,
            skeHeaders: ctx.skeletonResourceReference.skeHeaders,
            skeFooters: ctx.skeletonResourceReference.skeFooters,
        };
        const result = layoutParagraph(ctx, glyphs, [curPage], sectionBreakConfig, paragraphConfig, true);
        const lines = result[0].sections[0].columns[0].lines;
        expect(lines).toHaveLength(1);
        // PowerPoint's 16/24 pt spacing matrix: 20% is based on a normal line, not the selected line spacing.
        const normalHeight = fontSize === 12 ? 19.2 : 28.8;
        expect(lines[0].marginTop).toBeCloseTo(normalHeight * 0.2, 4);
        expect(lines[0].spaceBelowApply).toBeCloseTo(normalHeight * 0.3, 4);
    });

    it.each([DocumentFlavor.DRAWINGML, DocumentFlavor.UNSPECIFIED, DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
        [undefined, NumberUnitType.POINT, NumberUnitType.PIXEL, NumberUnitType.CHARACTER, NumberUnitType.LINE, NumberUnitType.PERCENT]
            .map((unit) => ({ documentFlavor, unit }))))('retains absolute spacing and non-DrawingML relative spacing ($documentFlavor, $unit)', ({ documentFlavor, unit }) => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('a', {
            documentStyle: { pageSize: { width: 300, height: 300 }, marginTop: 0, marginBottom: 0, paragraphLineGapDefault: 0 },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(documentFlavor);
        const glyph = createGlyph('a', 12);
        glyph.fontStyle!.originFontSize = 12;
        glyph.bBox.ba = 15;
        glyph.bBox.bd = 4;
        const paragraphConfig: IParagraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: {
                lineSpacing: 36,
                spacingRule: SpacingRule.EXACT,
                snapToGrid: BooleanNumber.FALSE,
                spaceAbove: { v: 4, u: NumberUnitType.POINT },
                spaceBelow: { v: 0.2, u: unit },
            },
            useWordStyleLineHeight: false,
            skeHeaders: ctx.skeletonResourceReference.skeHeaders,
            skeFooters: ctx.skeletonResourceReference.skeFooters,
        };
        const result = layoutParagraph(ctx, [glyph], [curPage], sectionBreakConfig, paragraphConfig, true);
        const line = result[0].sections[0].columns[0].lines[0];
        let benchmark = 36;
        if (unit == null || unit === NumberUnitType.POINT || unit === NumberUnitType.PIXEL) {
            benchmark = 1;
        } else if (documentFlavor === DocumentFlavor.DRAWINGML && unit !== NumberUnitType.CHARACTER) {
            benchmark = 19.2;
        } else if (documentFlavor === DocumentFlavor.TRADITIONAL && unit === NumberUnitType.LINE) {
            benchmark = 16;
        }
        expect(line.spaceBelowApply).toBeCloseTo(0.2 * benchmark, 4);
        if (documentFlavor === DocumentFlavor.DRAWINGML) {
            expect(line.marginTop).toBe(4);
        }
    });

    it.each([DocumentFlavor.DRAWINGML, DocumentFlavor.UNSPECIFIED, DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN]
        .flatMap((documentFlavor) => [[0, 0], [9, 6], [6, 9], [6, 6], [9, 0], [0, 6]]
            .map(([before, after]) => ({ documentFlavor, before, after }))))('resolves adjacent paragraph gaps for $documentFlavor (before=$before, after=$after)', ({ documentFlavor, before, after }) => {
        const { ctx, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('a\rb', {
            body: { paragraphs: [{ startIndex: 1 }, { startIndex: 3 }] },
            documentStyle: { pageSize: { width: 300, height: 300 }, marginTop: 0, marginBottom: 0, paragraphLineGapDefault: 0 },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(documentFlavor);
        const config = (index: number): IParagraphConfig => ({
            paragraphIndex: index * 2 + 1,
            paragraphStyle: {
                lineSpacing: 1,
                spacingRule: SpacingRule.AUTO,
                snapToGrid: BooleanNumber.FALSE,
                spaceAbove: { v: index === 1 ? before : 0, u: NumberUnitType.POINT },
                spaceBelow: { v: index === 0 ? after : 0, u: NumberUnitType.POINT },
            },
            useWordStyleLineHeight: false,
            skeHeaders: ctx.skeletonResourceReference.skeHeaders,
            skeFooters: ctx.skeletonResourceReference.skeFooters,
        });
        const first = layoutParagraph(ctx, [createGlyph('a', 12)], [curPage], sectionBreakConfig, config(0), true);
        const firstLine = first[0].sections[0].columns[0].lines[0];
        const firstBottom = firstLine.top + firstLine.lineHeight;
        const result = layoutParagraph(ctx, [createGlyph('b', 12)], first, sectionBreakConfig, config(1), true);
        const lines = result[0].sections[0].columns[0].lines;
        expect(lines).toHaveLength(2);
        const gap = lines[1].top + lines[1].marginTop - firstBottom;
        // Native PowerPoint shape/table renders add both; preserve the existing Word-host collapse.
        expect(gap).toBeCloseTo(documentFlavor === DocumentFlavor.DRAWINGML ? before + after : Math.max(before, after), 4);
    });

    it('requires the full Word minimum line height when the line grid is disabled', () => {
        const { ctx, curPage, sectionBreakConfig } = createParagraphLayoutTestBed('AB', {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 200, height: 57 },
                marginTop: 0,
                marginBottom: 0,
            },
        });
        const first = createGlyph('A', 10);
        const second = createGlyph('B', 10);
        for (const glyph of [first, second]) {
            glyph.bBox = { ...glyph.bBox, ba: 15, bd: 5, normalLineHeight: 28 };
        }
        const paragraphConfig: IParagraphConfig = {
            paragraphIndex: 0,
            paragraphStyle: {
                spacingRule: SpacingRule.EXACT,
                lineSpacing: 20,
                snapToGrid: BooleanNumber.FALSE,
            },
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
            useWordStyleLineHeight: true,
            skeHeaders: ctx.skeletonResourceReference.skeHeaders,
            skeFooters: ctx.skeletonResourceReference.skeFooters,
        };
        const firstPages = layoutParagraph(ctx, [first], [curPage], sectionBreakConfig, paragraphConfig, true);
        const pages = layoutParagraph(ctx, [second], firstPages, sectionBreakConfig, {
            ...paragraphConfig,
            paragraphIndex: 1,
            paragraphStyle: { ...paragraphConfig.paragraphStyle, spacingRule: SpacingRule.AT_LEAST, lineSpacing: 40 },
        }, true);

        expect(pages).toHaveLength(2);
        expect(pages[1].sections[0].columns[0].lines[0].lineHeight).toBe(40);
    });

    it('uses the font normal line height as the base for Word auto spacing', () => {
        const metrics = getLineHeightMetrics(17, 0, 24, GridType.DEFAULT, 1.5, SpacingRule.AUTO, BooleanNumber.FALSE, true, true, 18.6666666667);

        expect(getLineBoxHeight(metrics)).toBeCloseTo(28, 4);
    });

    it.each([
        [false, false, SpacingRule.AUTO, 33],
        [true, false, SpacingRule.AUTO, 33],
        [false, true, SpacingRule.AUTO, 22],
        [true, true, SpacingRule.AUTO, 22],
        [false, false, SpacingRule.EXACT, 16],
        [true, false, SpacingRule.EXACT, 16],
        [false, true, SpacingRule.EXACT, 22],
        [true, true, SpacingRule.EXACT, 22],
    ])('combines baseline extents when appending glyphs (reversed=%s, inline=%s, rule=%s)', (reversed, inline, spacingRule, expectedHeight) => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('AB', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const text = createGlyph('A', 10);
        text.bBox.ba = 14;
        text.bBox.bd = 4;
        const raised = createGlyph('B', 18);
        raised.bBox.ba = 18;
        raised.bBox.bd = 0;
        if (inline) {
            raised.streamType = DataStreamTreeTokenType.CUSTOM_BLOCK;
        }
        const glyphs = reversed ? [raised, text] : [text, raised];
        const paragraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: {
                lineSpacing: spacingRule === SpacingRule.AUTO ? 1.5 : 16,
                spacingRule,
                snapToGrid: BooleanNumber.FALSE,
                spaceAbove: { v: 0 },
                spaceBelow: { v: 0 },
            },
            useWordStyleLineHeight: true,
        } as IParagraphConfig;
        let pages = [curPage];
        for (const [index, glyph] of glyphs.entries()) {
            pages = layoutParagraph(ctx, [glyph], pages, sectionBreakConfig, paragraphConfig, index === 0);
        }
        const line = pages[0].sections[0].columns[0].lines[0];
        expect(line.contentHeight).toBe(22);
        expect(line.lineHeight).toBeCloseTo(expectedHeight);
        expect(line.divides.flatMap((divide) => divide.glyphGroup)).toEqual(glyphs);

        pages = layoutParagraph(ctx, [text], pages, sectionBreakConfig, paragraphConfig, true);
        const nextLine = pages[0].sections[0].columns[0].lines[1];
        expect(nextLine.top - line.top).toBeCloseTo(expectedHeight);
    });

    it('does not multiply inline custom block height by auto line spacing', () => {
        const metrics = getLineHeightMetrics(624, 0, 15.6, GridType.LINES, 1.5, SpacingRule.AUTO, BooleanNumber.FALSE, true, false);

        expect(getLineBoxHeight(metrics)).toBeCloseTo(624, 4);
    });

    it('retains text leading beside a tall inline object without multiplying the object height', () => {
        const metrics = getLineHeightMetrics(624, 0, 15.6, GridType.DEFAULT, 1.5, SpacingRule.AUTO, BooleanNumber.FALSE, true, false, 18);

        expect(metrics.contentHeight).toBe(624);
        expect(getLineBoxHeight(metrics)).toBeCloseTo(633, 4);
    });

    it.each([
        { pictureFirst: false, flavor: DocumentFlavor.TRADITIONAL, expectedHeight: 31 },
        { pictureFirst: true, flavor: DocumentFlavor.TRADITIONAL, expectedHeight: 31 },
        { pictureFirst: false, flavor: DocumentFlavor.MODERN, expectedHeight: 22 },
        { pictureFirst: true, flavor: DocumentFlavor.MODERN, expectedHeight: 22 },
    ])('resolves mixed inline leading across batches in $flavor (pictureFirst=$pictureFirst)', ({ pictureFirst, flavor, expectedHeight }) => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('AB', {
            documentStyle: { documentFlavor: flavor },
        });
        const text = createGlyph('A', 10);
        text.bBox.ba = 14;
        text.bBox.bd = 4;
        text.bBox.normalLineHeight = 18;
        const picture = createGlyph('B', 18);
        picture.streamType = DataStreamTreeTokenType.CUSTOM_BLOCK;
        picture.bBox.ba = 18;
        picture.bBox.bd = 0;
        const glyphs = pictureFirst ? [picture, text] : [text, picture];
        const paragraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: { lineSpacing: 1.5, spacingRule: SpacingRule.AUTO, snapToGrid: BooleanNumber.FALSE },
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(flavor),
            useWordStyleLineHeight: true,
        } as IParagraphConfig;
        let pages = [curPage];
        for (const [index, glyph] of glyphs.entries()) {
            pages = layoutParagraph(ctx, [glyph], pages, sectionBreakConfig, paragraphConfig, index === 0);
        }
        const line = pages[0].sections[0].columns[0].lines[0];
        expect(line.contentHeight).toBe(22);
        expect(line.lineHeight).toBeCloseTo(expectedHeight);
        expect(line.divides.flatMap((divide) => divide.glyphGroup)).toEqual(glyphs);
        pages = layoutParagraph(ctx, [text], pages, sectionBreakConfig, paragraphConfig, true);
        expect(pages[0].sections[0].columns[0].lines[1].top - line.top).toBeCloseTo(expectedHeight);
    });

    it.each([[206.2, 208], [209.46666666666667, 228.8]])('fits a %s px inline object into whole document-grid lines', (height, expectedHeight) => {
        const metrics = getLineHeightMetrics(height, 0, 20.8, GridType.LINES, 1, SpacingRule.AUTO, BooleanNumber.TRUE, true, false, undefined, true);

        expect(getLineBoxHeight(metrics)).toBeCloseTo(expectedHeight, 4);
    });

    it('does not collapse an inline custom block to exact text line spacing', () => {
        const metrics = getLineHeightMetrics(624, 0, 15.6, GridType.LINES, 20.8, SpacingRule.EXACT, BooleanNumber.FALSE, true, false);

        expect(getLineBoxHeight(metrics)).toBeCloseTo(624, 4);
    });

    it('keeps document-grid line pitch behavior when auto line spacing explicitly snaps to the grid', () => {
        const metrics = getLineHeightMetrics(16, 0, 15.6, GridType.LINES, 1.5, SpacingRule.AUTO, BooleanNumber.TRUE, true);

        expect(getLineBoxHeight(metrics)).toBeCloseTo(23.4, 4);
    });

    it('snaps multiline auto spacing to whole document-grid lines', () => {
        const metrics = getLineHeightMetrics(16, 0, 15.6, GridType.LINES, 1.5, SpacingRule.AUTO, BooleanNumber.TRUE, true, true, undefined, true);

        expect(getLineBoxHeight(metrics)).toBeCloseTo(31.2, 4);
    });

    it('occupies enough whole document-grid lines for tall glyphs', () => {
        const metrics = getLineHeightMetrics(28, 0, 20.8, GridType.LINES, 1, SpacingRule.AUTO, BooleanNumber.TRUE, true);

        expect(getLineBoxHeight(metrics)).toBeCloseTo(41.6, 4);
    });

    it('does not apply line pitch for a character-only grid', () => {
        const metrics = getLineHeightMetrics(16, 0, 30, GridType.SNAP_TO_CHARS, 1.5, SpacingRule.AUTO, BooleanNumber.TRUE, true);

        expect(getLineBoxHeight(metrics)).toBeCloseTo(24, 4);
    });

    it('treats at-least spacing as a minimum line box height', () => {
        const compactMetrics = getLineHeightMetrics(16, 0, 15.6, GridType.LINES, 10, SpacingRule.AT_LEAST, BooleanNumber.FALSE, true);
        const expandedMetrics = getLineHeightMetrics(16, 0, 15.6, GridType.LINES, 40, SpacingRule.AT_LEAST, BooleanNumber.FALSE, true);

        expect(getLineBoxHeight(compactMetrics)).toBeCloseTo(16, 4);
        expect(getLineBoxHeight(expandedMetrics)).toBeCloseTo(40, 4);
    });

    it.each([10, 40])('retains natural font leading under an at-least line minimum of %s', (minimum) => {
        // Native Word keeps YaHei single spacing when the requested minimum is
        // smaller; it must not collapse to the shorter font bounding box.
        const metrics = getLineHeightMetrics(20, 0, 15.6, GridType.DEFAULT, minimum, SpacingRule.AT_LEAST, BooleanNumber.FALSE, true, true, 28);
        expect(getLineBoxHeight(metrics)).toBe(Math.max(minimum, 28));
        expect(metrics.contentHeight).toBe(20);
        expect(metrics.paddingTop).toBe((Math.max(minimum, 28) - 20) / 2);
        expect(metrics.paddingBottom).toBe(metrics.paddingTop);
    });

    it('uses the grid line box as the floor for traditional at-least spacing and keeps excess above the text', () => {
        const linePitch = 16.3 / 0.75;
        const glyphHeight = 9 / 0.75;
        const normalLineHeight = (9 * 83 / 64) / 0.75;
        const expectedPaddingBottom = (linePitch - glyphHeight) / 2;

        for (const minimumPt of [10, 16, 20, 30, 35]) {
            const minimumPx = minimumPt / 0.75;
            const expectedTotal = Math.max(minimumPx, linePitch);
            const metrics = getLineHeightMetrics(
                glyphHeight,
                0,
                linePitch,
                GridType.LINES,
                minimumPx,
                SpacingRule.AT_LEAST,
                BooleanNumber.TRUE,
                true,
                true,
                normalLineHeight,
                false,
                undefined,
                false,
                true
            );

            expect(getLineBoxHeight(metrics)).toBeCloseTo(expectedTotal, 6);
            expect(metrics.paddingBottom).toBeCloseTo(expectedPaddingBottom, 6);
            expect(metrics.paddingTop).toBeCloseTo(expectedTotal - glyphHeight - expectedPaddingBottom, 6);
        }

        // Modern docs (minimumSpacingBeforeText = false) keep their non-grid at-least box.
        const modernMetrics = getLineHeightMetrics(
            glyphHeight,
            0,
            linePitch,
            GridType.LINES,
            16 / 0.75,
            SpacingRule.AT_LEAST,
            BooleanNumber.TRUE,
            true,
            true,
            normalLineHeight,
            false,
            undefined,
            false,
            false
        );
        expect(getLineBoxHeight(modernMetrics)).toBeCloseTo(16 / 0.75, 6);
    });

    it('treats exact spacing as the requested line box height even when glyphs are taller', () => {
        const metrics = getLineHeightMetrics(16, 0, 15.6, GridType.LINES, 10, SpacingRule.EXACT, BooleanNumber.FALSE, true);

        expect(getLineBoxHeight(metrics)).toBeCloseTo(10, 4);
        expect(metrics.contentHeight).toBeGreaterThan(getLineBoxHeight(metrics));
    });

    it('lets exact docx line spacing override the document grid pitch', () => {
        const metrics = getLineHeightMetrics(16, 0, 30.46666666666667, GridType.LINES_AND_CHARS, 26.666666666666668, SpacingRule.EXACT, BooleanNumber.TRUE, true);

        expect(getLineBoxHeight(metrics)).toBeCloseTo(26.666666666666668, 4);
    });

    it.each([16, 0.9333333333333332])('preserves a compact exact line box of %s pixels on a line grid', (lineSpacing) => {
        const metrics = getLineHeightMetrics(16, 0, 20.8, GridType.LINES, lineSpacing, SpacingRule.EXACT, BooleanNumber.TRUE, true);

        expect(getLineBoxHeight(metrics)).toBeCloseTo(lineSpacing, 4);
    });

    it('stops dirty relayout after a floating object reaches the reposition limit', () => {
        const cachedPage: any = {
            segmentId: '',
            skeDrawings: new Map([['floating', {}]]),
            sections: [{ columns: [{ lines: [{ paragraphIndex: 1, top: 0, lineHeight: 20 }] }] }],
        };
        const page: any = {
            segmentId: '',
            sections: [{ columns: [] }],
        };
        const column: any = {
            width: 100,
            left: 0,
            lines: [{ paragraphIndex: 2, top: 0, lineHeight: 20 }],
            parent: { parent: page },
        };
        page.sections[0].columns = [column];
        const floatObject: any = {
            id: 'floating',
            top: 0,
            left: 0,
            width: 50,
            height: 50,
            angle: 0,
            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH },
        };
        const ctx: any = {
            floatObjectsCache: new Map([['floating', { count: 5, floatObject, page: cachedPage }]]),
            isDirty: false,
            layoutStartPointer: { '': null },
            paragraphsOpenNewPage: new Set(),
        };

        __testing.reLayoutCheck(ctx, [floatObject], column, 9);

        expect(ctx.isDirty).toBe(false);
        expect(ctx.floatObjectsCache.has('floating')).toBe(true);
        expect(ctx.paragraphsOpenNewPage.has(9)).toBe(false);
    });

    it('does not mistake another continuous-section fragment for a new page', () => {
        const cachedLine: any = { paragraphIndex: 1, top: 0, lineHeight: 20 };
        const cachedColumn: any = { width: 100, left: 0, lines: [cachedLine] };
        const cachedPage: any = {
            pageNumber: 1,
            segmentId: '',
            skeDrawings: new Map([['floating', {}]]),
            sections: [{ top: 20, columns: [cachedColumn] }],
        };
        cachedLine.parent = cachedColumn;
        cachedColumn.parent = { top: 20, parent: cachedPage };
        const page: any = {
            pageNumber: 1,
            segmentId: '',
            sections: [{ columns: [] }],
        };
        const column: any = {
            width: 100,
            left: 0,
            lines: [{ paragraphIndex: 2, top: 0, lineHeight: 20 }],
            parent: { top: 20, parent: page },
        };
        page.sections[0].columns = [column];
        const floatObject: any = {
            id: 'floating',
            top: 20,
            left: 0,
            width: 50,
            height: 50,
            angle: 0,
            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH },
        };
        const ctx: any = {
            floatObjectsCache: new Map([['floating', { count: 1, floatObject, page: cachedPage }]]),
            isDirty: false,
            layoutStartPointer: { '': null },
            paragraphsOpenNewPage: new Set(),
        };

        __testing.reLayoutCheck(ctx, [floatObject], column, 9);

        expect(ctx.isDirty).toBe(false);
        expect(ctx.floatObjectsCache.has('floating')).toBe(true);
        expect(ctx.paragraphsOpenNewPage.has(9)).toBe(false);

        page.pageNumber = 2;
        __testing.reLayoutCheck(ctx, [floatObject], column, 9);

        expect(ctx.isDirty).toBe(true);
        expect(ctx.floatObjectsCache.has('floating')).toBe(false);
        expect(isFloatNotAllowedInColumn(ctx, '', { pageNumber: 1, sectionIndex: 0, columnIndex: 0 }, 'floating')).toBe(true);
        expect(isFloatNotAllowedInColumn(ctx, '', { pageNumber: 2, sectionIndex: 0, columnIndex: 0 }, 'floating')).toBe(false);
        expect(ctx.paragraphsOpenNewPage.has(9)).toBe(false);
    });

    it('does not dirty relayout for behind-doc floating objects', () => {
        const page: any = {
            segmentId: '',
            sections: [{ columns: [] }],
        };
        const column: any = {
            width: 100,
            left: 0,
            lines: [{ paragraphIndex: 2, top: 0, lineHeight: 20 }],
            parent: { parent: page },
        };
        page.sections[0].columns = [column];
        const floatObject: any = {
            id: 'behind-floating',
            top: 0,
            left: 0,
            width: 50,
            height: 50,
            angle: 0,
            behindDoc: BooleanNumber.TRUE,
            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH },
        };
        const ctx: any = {
            floatObjectsCache: new Map(),
            isDirty: false,
            layoutStartPointer: { '': null },
            paragraphsOpenNewPage: new Set(),
        };

        __testing.reLayoutCheck(ctx, [floatObject], column, 9);

        expect(ctx.isDirty).toBe(false);
        expect(ctx.floatObjectsCache.has('behind-floating')).toBe(false);
        expect(ctx.paragraphsOpenNewPage.has(9)).toBe(false);
    });

    it('keeps the legacy line-height behavior for embedded sheet documents', () => {
        const metrics = getLineHeightMetrics(16, 0, 15.6, GridType.LINES, 1.5, SpacingRule.AUTO, BooleanNumber.TRUE, false);

        expect(getLineBoxHeight(metrics)).toBeCloseTo(23.4, 4);
    });

    it.each([16, 80])('aligns traditional inline images to the shared text baseline with %s px minimum leading', (lineSpacing) => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}g`;
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'baseline-image' }],
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'inline-baseline',
                    paragraphStyle: {
                        spacingRule: SpacingRule.AT_LEAST,
                        lineSpacing,
                        spaceAbove: { v: 10.4 },
                        spaceBelow: { v: 10.4 },
                        snapToGrid: BooleanNumber.FALSE,
                    },
                }],
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            drawings: {
                'baseline-image': {
                    drawingId: 'baseline-image',
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: { angle: 0, size: { width: 100, height: 54 } },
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
        updateInlineDrawingCoordsAndBorder(ctx, pages);
        const line = pages[0].sections[0].columns[0].lines[0];
        const glyphs = line.divides.flatMap((divide) => divide.glyphGroup);
        const baseline = pages[0].sections[0].top + line.top + line.marginTop + line.paddingTop +
            Math.max(...glyphs.map((glyph) => glyph.bBox.ba));
        const drawing = pages[0].skeDrawings.get('baseline-image')!;
        expect(drawing.aTop + drawing.height).toBeCloseTo(baseline, 6);
        expect(line.contentHeight).toBeGreaterThan(drawing.height);
    });

    it('positions inline custom block drawings relative to their glyph box', () => {
        const drawing = {
            drawingId: 'image-1',
            drawingOrigin: {
                docTransform: {
                    size: { width: 30, height: 20 },
                    angle: 15,
                },
            },
        } as any;
        const page = {
            skeDrawings: new Map([['old-image', { drawingId: 'old-image' }]]),
        } as any;
        const section = {
            columns: [],
            parent: page,
            top: 126,
        } as any;
        const column = {
            left: 40,
            lines: [],
            parent: section,
        } as any;
        const line = {
            top: 100,
            lineHeight: 24,
            marginBottom: 4,
            paragraphStart: true,
            parent: column,
            divides: [{
                left: 10,
                paddingLeft: 2,
                glyphGroup: [{
                    streamType: DataStreamTreeTokenType.CUSTOM_BLOCK,
                    width: 50,
                    left: 8,
                    bBox: { ba: 9, bd: 3 },
                    drawingId: 'image-1',
                }, {
                    streamType: DataStreamTreeTokenType.CUSTOM_BLOCK,
                    width: 20,
                    left: 70,
                    bBox: { ba: 5, bd: 5 },
                }],
            }],
        } as any;
        section.columns = [column];
        column.lines = [line];

        updateInlineDrawingPosition(line, new Map([['image-1', drawing]]), '', 80, undefined, undefined, 32, true);

        expect(page.skeDrawings.get('old-image')).toEqual({ drawingId: 'old-image' });
        expect(page.skeDrawings.get('image-1')).toMatchObject({
            aLeft: 70,
            aTop: 230,
            width: 30,
            height: 20,
            angle: 15,
            isPageBreak: false,
            lineTop: 226,
            columnLeft: 40,
            blockAnchorTop: 206,
            blockAnchorLeft: 32,
            normalizeTraditionalColumnAnchor: true,
            lineHeight: 24,
        });
    });

    it('moves non-wrap tables into the usable area beside flow-affecting drawings', () => {
        const table = {
            top: 120,
            left: 261,
            width: 280,
            height: 80,
        } as any;
        const page = {
            skeDrawings: new Map([['left-wrap', {
                aTop: 40,
                aLeft: 271,
                width: 90,
                height: 220,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                    distR: 8,
                },
            }]]),
        } as any;
        const column = {
            left: 261,
            width: 420,
        } as any;

        __testing.avoidFlowAffectingDrawingsForTable(table, page, column);

        expect(table.left).toBe(369);
    });

    it('positions flow tables below page-anchored floating tables that disallow overlap', () => {
        const floatingTable = {
            top: -98,
            left: 0,
            width: 788,
            height: 1123,
            tableSource: {
                textWrap: TableTextWrapType.WRAP,
                overlap: BooleanNumber.FALSE,
                dist: { distB: 4 },
            },
        } as any;
        const table = {
            top: 42,
            left: 0,
            width: 684,
            height: 874,
        } as any;
        const page = {
            skeTables: new Map([['floating', floatingTable]]),
        } as any;

        __testing.avoidNonOverlappingFloatingTables(table, page);

        expect(table.top).toBe(1029);
    });

    it.each(
        [DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN, DocumentFlavor.UNSPECIFIED, undefined].flatMap((flavor) =>
            [TableAlignmentType.CENTER, TableAlignmentType.END].flatMap((align) =>
                [false, true].map((hasWidth) => ({ flavor, align, hasWidth }))
            )
        )
    )('retains the table overflow policy during final paragraph placement ($flavor, $align, width: $hasWidth)', ({ flavor, align, hasWidth }) => {
        const table = {
            tableId: 'imported-table',
            tableSource: {
                align,
                ...(hasWidth ? { size: { type: TableSizeType.SPECIFIED, width: { v: 612 } } } : {}),
                textWrap: TableTextWrapType.NONE,
            },
            top: 0,
            left: 0,
            width: 612,
            height: 100,
        } as any;
        const page = { skeDrawings: new Map(), skeTables: new Map() } as any;
        const section = createSkeletonSection([], undefined, 0, 17, 554, 900);
        const [column] = section.columns;
        const cache = [{ table, tableId: table.tableId, hasPositioned: false, isSlideTable: false, tableNode: {} }] as any;
        const source = JSON.stringify(table.tableSource);
        const sectionBreakConfig = flavor != null ? { documentCompatibilityPolicy: getDocumentCompatibilityPolicy(flavor) } : {};
        __testing.updateAndPositionTable({} as any, 0, 14, page, [page], column, section, cache, 0, sectionBreakConfig as any);
        const alignmentLeft = align === TableAlignmentType.CENTER ? -29 : -58;
        const offset = flavor === DocumentFlavor.TRADITIONAL && hasWidth ? alignmentLeft : 0;
        expect(table.left).toBe(17 + offset);
        expect(page.skeTables.get(table.tableId)).toBe(table);
        expect(JSON.stringify(table.tableSource)).toBe(source);
    });

    it('positions a sliced table continuation in its current column', () => {
        const table = {
            tableId: 'table#-#1',
            tableSource: {
                align: TableAlignmentType.START,
                indent: { v: 0 },
                textWrap: TableTextWrapType.NONE,
            },
            top: 0,
            left: 0,
            width: 243,
            height: 114,
        } as any;
        const page = {
            skeDrawings: new Map(),
            skeTables: new Map(),
        } as any;
        const section = {
            top: 40,
            height: 678,
        } as any;
        const column = {
            left: 261,
            width: 243,
        } as any;
        const cache = [{
            table,
            tableId: table.tableId,
            hasPositioned: false,
            isSlideTable: true,
            tableNode: {},
        }] as any;

        __testing.updateAndPositionTable(
            {} as any,
            0,
            14,
            page,
            [page],
            column,
            section,
            cache,
            0,
            {} as any
        );

        expect(table).toMatchObject({ left: 261, top: 40 });
        expect(page.skeTables.get(table.tableId)).toBe(table);
    });

    it.each([
        [ObjectRelativeFromH.PAGE, -53],
        [ObjectRelativeFromH.MARGIN, 1],
        [ObjectRelativeFromH.COLUMN, 31],
    ])('normalizes floating table horizontal anchor %s to the content origin', (relativeFrom, expectedLeft) => {
        const page = { pageWidth: 794, marginLeft: 54, marginRight: 60, sections: [] };
        const section = { top: 0, parent: page };
        const column = { left: 30, width: 650, lines: [], parent: section };
        const table = {
            width: 788,
            height: 1123,
            tableSource: {
                position: {
                    positionH: { relativeFrom, posOffset: 1 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                },
            },
        };

        expect(__testing.getWrapTablePosition(table as never, column as never, 0, 16)?.left).toBe(expectedLeft);
    });

    it.each([
        [DocumentSkeletonPageType.BODY, 40, 20],
        [DocumentSkeletonPageType.CELL, 40, 20],
        [DocumentSkeletonPageType.CELL, 60, 50],
    ])('preserves only fitting cell after-spacing when the next paragraph overflows: %s, %s', (pageType, capacity, expectedHeight) => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('A\rB', {
            body: {
                paragraphs: [
                    { startIndex: 1, paragraphId: 'first', paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 20, spaceBelow: { v: 30 } } },
                    { startIndex: 3, paragraphId: 'second', paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 20 } },
                ],
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 200, height: capacity + 40 } },
        });
        curPage.type = pageType;
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL);
        const firstShaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        lineBreaking(ctx, viewModel, firstShaped, curPage, paragraphNode, sectionBreakConfig, null);
        const secondNode = viewModel.getChildren()[0].children[1];
        const secondShaped = shaping(ctx, secondNode.content!, viewModel, secondNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, secondShaped, curPage, secondNode, sectionBreakConfig, null);
        expect(pages).toHaveLength(2);
        const lastLine = pages[0].sections[0].columns[0].lines[0];
        expect(lastLine.lineHeight).toBe(expectedHeight);
        expect(lastLine.marginBottom).toBe(expectedHeight - 20);
        expect(pages[1].sections[0].columns[0].lines[0].top).toBe(0);
    });

    it.each([false, true].flatMap((incremental) => [
        { incremental, textWrap: TableTextWrapType.WRAP, mode: undefined, savedBreak: false },
        { incremental, textWrap: TableTextWrapType.NONE, mode: undefined, savedBreak: false },
        { incremental, textWrap: TableTextWrapType.WRAP, mode: '12', savedBreak: false },
        { incremental, textWrap: TableTextWrapType.WRAP, mode: '12', savedBreak: true },
    ]))(
        'paginates text-anchored tables ($incremental, $textWrap, Word mode $mode, saved break $savedBreak)',
        ({ incremental, textWrap, mode, savedBreak }) => {
            const T = DataStreamTreeTokenType;
            const prefix = `Before${T.PARAGRAPH}`;
            const row = `${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
            const secondRow = savedBreak ? row.replace('Cell', `${T.PAGE_BREAK}Cell`) : row;
            const tableStream = `${T.TABLE_START}${row}${secondRow}${T.TABLE_END}`;
            const content = `${prefix}${tableStream}${T.PARAGRAPH}After`;
            const paragraphs = [...content.matchAll(/\r/g)].filter((match) => match.index !== prefix.length + tableStream.length).map((match) => ({
                startIndex: match.index,
                paragraphId: `p-${match.index}`,
                paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: match.index === prefix.length - 1 ? 80 : 20 },
            }));
            paragraphs.push({ startIndex: content.length, paragraphId: 'after', paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 20 } });
            const bed = createParagraphLayoutTestBed(content, {
                body: {
                    paragraphs,
                    tables: [{ tableId: 'table', startIndex: prefix.length, endIndex: prefix.length + tableStream.length }],
                    renderedPageBreaks: savedBreak ? [content.indexOf(T.PAGE_BREAK)] : undefined,
                },
                tableSource: { table: {
                    tableId: 'table',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.MARGIN },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 10 },
                    },
                    dist: {},
                    size: { type: TableSizeType.SPECIFIED, width: { v: 160 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 160 } } }],
                    tableRows: [0, 1].map(() => ({
                        tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 160 } } }],
                        trHeight: { val: { v: 60 }, hRule: TableRowHeightRule.EXACT },
                    })),
                } },
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 200, height: 200 },
                    compatibilitySettings: mode == null ? undefined : { compatibilityMode: mode },
                },
            });
            const sourceBefore = JSON.stringify(bed.dataModel.getSnapshot());
            const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
            try {
                if (incremental) {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 100 && !progress.complete; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress.complete).toBe(true);
                } else {
                    skeleton.calculate();
                }
                const pages = skeleton.getSkeletonData()!.pages;
                expect(pages).toHaveLength(2);
                if (textWrap === TableTextWrapType.WRAP && !savedBreak) {
                    expect(pages[0].skeTables.size).toBe(0);
                    const table = [...pages[1].skeTables.values()][0];
                    expect(table.rows).toHaveLength(2);
                    expect(table.height).toBe(120);
                    expect(table.top).toBe(10);
                } else {
                    expect(pages.map((page) => [...page.skeTables.values()].map((table) => table.rows.length))).toEqual([[1], [1]]);
                    expect(pages[0].skeTables.values().next().value?.rows[0].index).toBe(0);
                    expect(pages[1].skeTables.values().next().value?.rows[0].index).toBe(1);
                }
                expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(sourceBefore);
            } finally {
                skeleton.dispose();
                bed.viewModel.dispose();
                bed.dataModel.dispose();
            }
        }
    );

    it.each([
        { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 30 },
        { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 10 },
    ].flatMap((positionV) => [
        ...[undefined, '12', '14', '15'].map((mode) => ({ positionV, mode, noBreak: undefined })),
        { positionV, mode: '12', noBreak: BooleanNumber.FALSE },
        { positionV, mode: '12', noBreak: BooleanNumber.TRUE },
        { positionV, mode: '15', noBreak: BooleanNumber.TRUE },
    ]))('respects Word floating table pagination mode $mode and no-break flag $noBreak at $positionV.relativeFrom', ({ positionV, mode, noBreak }) => {
        const T = DataStreamTreeTokenType;
        const rows = ['First', 'Second', 'Third', 'Fourth'].map((text) =>
            `${T.TABLE_ROW_START}${T.TABLE_CELL_START}${text}${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}`
        );
        const tableStream = `${T.TABLE_START}${rows.join('')}${T.TABLE_END}`;
        const content = `${tableStream}${T.PARAGRAPH}After`;
        const paragraphs = [];
        for (let index = 0; index < tableStream.length; index++) {
            if (tableStream[index] === T.PARAGRAPH) {
                paragraphs.push({ startIndex: index, paragraphId: `cell-${index}` });
            }
        }
        paragraphs.push({ startIndex: content.length, paragraphId: 'after' });
        const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: { paragraphs, tables: [{ tableId: 'floating', startIndex: 0, endIndex: tableStream.length }] },
            tableSource: {
                floating: {
                    tableId: 'floating',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.WRAP,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.MARGIN },
                        positionV,
                    },
                    dist: {},
                    size: { type: TableSizeType.SPECIFIED, width: { v: 160 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 160 } } }],
                    tableRows: rows.map(() => ({
                        tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 160 } } }],
                        trHeight: { val: { v: 80 }, hRule: TableRowHeightRule.EXACT },
                    })),
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 200, height: 200 },
                ...(mode == null ? {} : { compatibilitySettings: { compatibilityMode: mode } }),
                ...(noBreak == null ? {} : { compatibilityFlags: { doNotBreakWrappedTables: noBreak } }),
            },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL);
        const sourceBefore = JSON.stringify(dataModel.getSnapshot());
        const table = createTableSkeleton(ctx, curPage, viewModel, paragraphNode.children[0], sectionBreakConfig);
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, table);
        if (noBreak === BooleanNumber.TRUE) {
            expect(pages).toHaveLength(1);
            const intact = [...pages[0].skeTables.values()];
            expect(intact).toHaveLength(1);
            expect(intact[0].rows).toHaveLength(4);
            expect(intact[0].height).toBeGreaterThan(curPage.pageHeight);
            expect(JSON.stringify(dataModel.getSnapshot())).toBe(sourceBefore);
            return;
        }
        expect(pages).toHaveLength(3);
        const slices = pages.flatMap((page) => [...page.skeTables.values()]);
        expect(slices.map((slice) => slice.rows.length)).toEqual([1, 2, 1]);
        expect(slices.map((slice) => slice.left)).toEqual([0, 0, 0]);
        expect(slices.map((slice) => slice.top)).toEqual([10, 0, 0]);
        expect(slices.every((slice) => slice.tableSource.textWrap === TableTextWrapType.WRAP)).toBe(true);
        const lastPage = pages[pages.length - 1];
        const followingNode = viewModel.getChildren()[0].children[1];
        const followingShaped = shaping(ctx, followingNode.content!, viewModel, followingNode, sectionBreakConfig);
        const followingPages = lineBreaking(ctx, viewModel, followingShaped, lastPage, followingNode, sectionBreakConfig, null);
        const followingLine = followingPages[0].sections[0].columns[0].lines.find((line) => line.paragraphIndex === content.length);
        expect(followingLine?.top).toBeGreaterThanOrEqual(slices[2].top + slices[2].height);
        expect(JSON.stringify(dataModel.getSnapshot())).toBe(sourceBefore);
    });

    it.each([
        { relativeFrom: ObjectRelativeFromH.MARGIN, align: AlignTypeH.LEFT },
        { relativeFrom: ObjectRelativeFromH.MARGIN, align: AlignTypeH.CENTER },
        { relativeFrom: ObjectRelativeFromH.MARGIN, align: AlignTypeH.RIGHT },
        { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 30 },
        { relativeFrom: ObjectRelativeFromH.MARGIN, percent: 0 },
        { relativeFrom: ObjectRelativeFromH.MARGIN, percent: 0.25 },
        { relativeFrom: ObjectRelativeFromH.MARGIN },
        { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 30 },
        { relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.RIGHT },
        { relativeFrom: ObjectRelativeFromH.PAGE, percent: 0.25 },
        { relativeFrom: ObjectRelativeFromH.PAGE },
        { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 30 },
    ])('positions floating drawings in unified content coordinates across flavors: %j', (positionH) => {
        for (const documentFlavor of [DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN]) {
            for (const layoutType of [
                PositionedObjectLayoutType.WRAP_NONE,
                PositionedObjectLayoutType.WRAP_SQUARE,
                PositionedObjectLayoutType.WRAP_TIGHT,
            ]) {
                const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}Hello`;
                const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
                    body: { customBlocks: [{ startIndex: 0, blockId: 'image' }] },
                    drawings: {
                        image: {
                            drawingId: 'image',
                            layoutType,
                            docTransform: {
                                size: { width: 80, height: 40 },
                                positionH,
                                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                            },
                        },
                    },
                    documentStyle: { documentFlavor, marginLeft: 45, marginRight: 60 },
                });
                const sourceBefore = JSON.stringify(dataModel.getSnapshot());
                const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
                lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
                const { marginLeft, marginRight, pageWidth } = curPage;
                const isMargin = positionH.relativeFrom === ObjectRelativeFromH.MARGIN;
                const isPage = positionH.relativeFrom === ObjectRelativeFromH.PAGE;
                const anchorWidth = isMargin ? pageWidth - marginLeft - marginRight : pageWidth;
                let expectedLeft = positionH.posOffset ?? 0;
                if (positionH.align === AlignTypeH.RIGHT) {
                    expectedLeft = anchorWidth - 80;
                } else if (positionH.align === AlignTypeH.CENTER) {
                    expectedLeft = (anchorWidth - 80) / 2;
                } else if (positionH.align == null && positionH.posOffset == null && positionH.percent != null) {
                    expectedLeft = positionH.percent * anchorWidth;
                }
                if (isPage) {
                    expectedLeft -= marginLeft;
                }
                const skeDrawing = curPage.skeDrawings.get('image');
                expect(skeDrawing?.aLeft).toBeCloseTo(expectedLeft);
                expect(skeDrawing?.pageAnchorLeft).toBe(isPage || isMargin ? marginLeft : 0);
                expect(JSON.stringify(dataModel.getSnapshot())).toBe(sourceBefore);
            }
        }
    });

    it('aligns Modern tight-wrapped text exclusion with the page-relative image bounds', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}${'word '.repeat(40)}`;
        const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [{ startIndex: 0, blockId: 'tight-image' }],
                sectionBreaks: [{
                    sectionId: 'section_fixture_1026',
                    startIndex: content.length + 1,
                    marginLeft: 120,
                    marginRight: 120,
                    marginTop: 96,
                    marginBottom: 96,
                }],
            },
            drawings: {
                'tight-image': {
                    drawingId: 'tight-image',
                    layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                    distL: 12,
                    distR: 12,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        angle: 0,
                        size: { width: 54, height: 56.6667 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 158.1333 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 21.0667 },
                    },
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.MODERN,
                pageSize: { width: 793.7, height: 1122.5 },
                marginLeft: 120,
                marginRight: 120,
                marginTop: 96,
                marginBottom: 96,
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const skeDrawing = curPage.skeDrawings.get('tight-image')!;
        expect(skeDrawing.aLeft).toBeCloseTo(38.1333, 4);
        expect(skeDrawing.aLeft + curPage.marginLeft).toBeCloseTo(158.1333, 4);
        const wrappedLines = curPage.sections[0].columns[0].lines.filter((line) => line.divides.length > 1);
        expect(wrappedLines.length).toBeGreaterThan(0);
        for (const line of wrappedLines) {
            expect(line.divides[0].left).toBeCloseTo(0, 4);
            expect(line.divides[0].width).toBeCloseTo(26.1333, 4);
            expect(line.divides[1].left).toBeCloseTo(104.1333, 4);
        }
        expect(dataModel.getSnapshot().drawings?.['tight-image'].docTransform.positionH.posOffset).toBeCloseTo(158.1333, 4);
    });

    it.each([
        { positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 264 }, expectedPageY: 264 },
        { positionV: { relativeFrom: ObjectRelativeFromV.PAGE, align: AlignTypeV.CENTER }, expectedPageY: 450 },
        { positionV: { relativeFrom: ObjectRelativeFromV.PAGE, align: AlignTypeV.CENTER, posOffset: 0 }, expectedPageY: 450 },
        { positionV: { relativeFrom: ObjectRelativeFromV.PAGE, align: AlignTypeV.BOTTOM }, expectedPageY: 900 },
        { positionV: { relativeFrom: ObjectRelativeFromV.PAGE, percent: 0.5 }, expectedPageY: 480 },
        { positionV: { relativeFrom: ObjectRelativeFromV.PAGE }, expectedPageY: 0 },
    ])('normalizes vertical PAGE alignments, percentages, and offsets to body content coordinates: %j', ({ positionV, expectedPageY }) => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}Hello`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: { customBlocks: [{ startIndex: 0, blockId: 'image' }] },
            drawings: {
                image: {
                    drawingId: 'image',
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    docTransform: {
                        size: { width: 120, height: 60 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 150 },
                        positionV,
                    },
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 720, height: 960 },
                marginLeft: 50,
                marginRight: 70,
                marginTop: 64,
                marginBottom: 64,
            },
        });
        curPage.pageHeight = 960;
        curPage.marginTop = 64;
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const skeDrawing = curPage.skeDrawings.get('image')!;
        expect(skeDrawing.aTop + curPage.marginTop).toBeCloseTo(expectedPageY);
    });

    it('keeps continuous unbounded vertical PAGE percent finite without subtracting marginTop', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}Hello`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: { customBlocks: [{ startIndex: 0, blockId: 'image' }] },
            drawings: {
                image: {
                    drawingId: 'image',
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    docTransform: {
                        size: { width: 120, height: 60 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 150 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, percent: 0.5 },
                    },
                },
            },
            documentStyle: { documentFlavor: DocumentFlavor.MODERN, marginLeft: 50, marginTop: 64 },
        });
        curPage.pageHeight = Number.POSITIVE_INFINITY;
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const skeDrawing = curPage.skeDrawings.get('image')!;
        expect(Number.isFinite(skeDrawing.aTop)).toBe(true);
        expect(skeDrawing.aTop).toBe(0);
    });

    it.each([false, true])('suppresses automatic spacing only at Word cell boundaries (incremental: %s)', (incremental) => {
        const heights = [false, true].map((automatic) => {
            const T = DataStreamTreeTokenType;
            const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
            const content = `${tableStream}\rAfter\r\n`;
            const bed = createParagraphLayoutTestBed('', {
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
                body: {
                    dataStream: content,
                    paragraphs: [{ startIndex: content.indexOf('\r'), paragraphStyle: {
                        spaceAbove: { v: 10 },
                        spaceBelow: { v: 10 },
                        beforeAutoSpacing: automatic ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                        afterAutoSpacing: automatic ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                    } }, { startIndex: content.length - 2 }],
                    sectionBreaks: [{ startIndex: content.indexOf('\n') }, { startIndex: content.length - 1 }],
                    tables: [{ tableId: 'table', startIndex: 0, endIndex: tableStream.length }],
                },
                tableSource: { table: {
                    tableId: 'table',
                    align: 0,
                    textWrap: 0,
                    size: { type: 0, width: { v: 200 } },
                    cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                    tableRows: [{ tableCells: [{}], trHeight: { val: { v: 0 }, hRule: 0 } }],
                    tableColumns: [{ size: { type: 0, width: { v: 200 } } }],
                } },
            });
            try {
                const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
                if (incremental) {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 50 && !progress.complete; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress.complete).toBe(true);
                } else {
                    skeleton.calculate();
                }
                return skeleton.getSkeletonData()!.pages[0].skeTables.get('table')!.rows[0].height;
            } finally {
                bed.viewModel.dispose();
                bed.dataModel.dispose();
            }
        });
        expect(heights[0] - heights[1]).toBeCloseTo(20);
    });

    it.each([SpacingRule.AUTO, SpacingRule.EXACT, SpacingRule.AT_LEAST].flatMap((spacingRule) =>
        [4, 24].map((spaceAbove) => ({ spacingRule, spaceAbove }))))('ignores fully hidden paragraphs without losing adjacent spacing (rule: $spacingRule, before: $spaceAbove)', ({ spacingRule, spaceAbove }) => {
        const positions = [false, true].map((includeHidden) => {
            const content = includeHidden ? 'Before\rHidden\r\rAfter\r\n' : 'Before\r\rAfter\r\n';
            const hiddenEnd = content.indexOf('\r', 7);
            const bed = createParagraphLayoutTestBed('', {
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
                body: {
                    dataStream: content,
                    sectionBreaks: [{ startIndex: content.length - 1 }],
                    textRuns: includeHidden ? [{ st: 7, ed: hiddenEnd + 1, ts: { hidden: true } }] : [],
                    paragraphs: [...content.matchAll(/\r/g)].map((match) => ({
                        startIndex: match.index,
                        paragraphStyle: {
                            spacingRule,
                            lineSpacing: spacingRule === SpacingRule.AUTO ? 1 : 40,
                            spaceAbove: { v: match.index === 6 ? 0 : spaceAbove },
                            spaceBelow: { v: 12 },
                            ...(includeHidden && match.index === hiddenEnd ? { paragraphMarkTextStyle: { hidden: true } } : {}),
                        },
                    })),
                },
            });
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            try {
                const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
                skeleton.calculate();
                const lines = skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines;
                const after = lines.find((line) => line.divides.some((divide) => divide.glyphGroup.some((glyph) => glyph.content.includes('A'))))!;
                expect(after).toBeDefined();
                expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
                return after.top + after.marginTop + after.paddingTop + after.asc;
            } finally {
                bed.viewModel.dispose();
                bed.dataModel.dispose();
            }
        });
        expect(positions[1]).toBeCloseTo(positions[0]);
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
        [0, 1, 5].flatMap((pageNumberStart) => [0, 1].flatMap((pageOffset) => [false, true].map((isInsideTable) => ({ documentFlavor, pageNumberStart, pageOffset, isInsideTable }))))))('preserves first-page before-spacing independently of the displayed page number: %j', ({ documentFlavor, pageNumberStart, pageOffset, isInsideTable }) => {
        const bed = createParagraphLayoutTestBed('Cell', { documentStyle: { documentFlavor } });
        if (isInsideTable) {
            bed.curPage.type = DocumentSkeletonPageType.CELL;
        }
        bed.curPage.pageNumber = (isInsideTable ? 1 : pageNumberStart) + pageOffset;
        bed.sectionBreakConfig.pageNumberStart = pageNumberStart;
        const paragraphConfig = {
            paragraphIndex: bed.paragraphNode.endIndex,
            paragraphStyle: { spaceAbove: { v: 12 } },
            isInsideTable,
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(documentFlavor),
        } as IParagraphConfig;
        try {
            const pages = layoutParagraph(bed.ctx, [createGlyph('Cell', 32)], [bed.curPage], bed.sectionBreakConfig, paragraphConfig, true);
            const line = pages[0].sections[0].columns[0].lines[0];
            expect(line.marginTop).toBe(documentFlavor === DocumentFlavor.TRADITIONAL && pageOffset > 0 ? 0 : 12);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([false, true].flatMap((incremental) => [0, 6, 18].map((previousAfter) => ({ incremental, previousAfter }))))('collapses paragraph spacing across a later section start: %j', ({ incremental, previousAfter }) => {
        const bed = createParagraphLayoutTestBed('', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                dataStream: 'First\r\nSecond\r\n',
                paragraphs: [
                    { startIndex: 5, paragraphStyle: { spaceBelow: { v: previousAfter } } },
                    { startIndex: 13, paragraphStyle: { spaceAbove: { v: 12 } } },
                ],
                sectionBreaks: [
                    { startIndex: 6, sectionId: 'first-section', sectionType: SectionType.NEXT_PAGE },
                    { startIndex: 14, sectionId: 'second-section', sectionType: SectionType.NEXT_PAGE },
                ],
            },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        try {
            if (incremental) {
                const generation = skeleton.startIncrementalLayout();
                let progress = skeleton.stepIncrementalLayout(generation, 0);
                for (let step = 0; step < 50 && !progress.complete; step++) {
                    progress = skeleton.stepIncrementalLayout(generation, 0);
                }
                expect(progress.complete).toBe(true);
            } else {
                skeleton.calculate();
            }
            const pages = skeleton.getSkeletonData()!.pages;
            expect(pages).toHaveLength(2);
            expect(pages[1].pageNumber).toBe(2);
            expect(pages[1].sections[0].columns[0].lines[0].marginTop).toBe(Math.max(0, 12 - previousAfter));
            expect(bed.dataModel.getSnapshot().body!.paragraphs![1].paragraphStyle!.spaceAbove).toEqual({ v: 12 });
        } finally {
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('preserves authored first-paragraph spacing around inline drawings in headers and footers', () => {
        const storyBody = {
            dataStream: '\b\t\rFollowing\r\n',
            customBlocks: [{ startIndex: 0, blockId: 'image' }],
            paragraphs: [{ startIndex: 2, paragraphStyle: { spaceAbove: { v: 32 } } }, { startIndex: 12 }],
            sectionBreaks: [{ startIndex: 13 }],
        };
        const bed = createParagraphLayoutTestBed('Body', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, defaultHeaderId: 'header', defaultFooterId: 'footer' },
            drawings: { image: {
                drawingId: 'image',
                layoutType: PositionedObjectLayoutType.INLINE,
                docTransform: { size: { width: 100, height: 44 }, positionH: {}, positionV: {}, angle: 0 },
            } },
            headers: { header: { headerId: 'header', body: storyBody } },
            footers: { footer: { footerId: 'footer', body: storyBody } },
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService);
        try {
            skeleton.calculate();
            const { skeHeaders, skeFooters } = skeleton.getSkeletonData()!;
            for (const stories of [skeHeaders, skeFooters]) {
                const story = [...stories.values()][0].get(bed.curPage.pageWidth)!;
                const line = story.sections[0].columns[0].lines[0];
                expect(line.marginTop).toBe(32);
                expect(line.lineHeight).toBeGreaterThanOrEqual(76);
                expect(story.sections[0].columns[0].lines[1].top).toBeGreaterThanOrEqual(line.lineHeight);
            }
        } finally {
            skeleton.dispose();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([
        { prefix: '', expectedSpaceAbove: 24 },
        { prefix: 'Before\r', expectedSpaceAbove: 24 },
        { prefix: '\r', expectedSpaceAbove: 24 },
    ])('applies first-line spacing after a non-flow drawing anchor with preceding text "$prefix"', ({ prefix, expectedSpaceAbove }) => {
        const content = `${prefix}${DataStreamTreeTokenType.CUSTOM_BLOCK}Hello`;
        const { viewModel, ctx, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                paragraphs: [
                    ...(prefix ? [{ startIndex: prefix.length - 1, paragraphId: 'before' }] : []),
                    { startIndex: content.length, paragraphId: 'heading', paragraphStyle: { spaceAbove: { v: 24 }, indentFirstLine: { v: 12 } } },
                ],
                customBlocks: [{ startIndex: prefix.length, blockId: 'background' }],
            },
            drawings: {
                background: {
                    drawingId: 'background',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: BooleanNumber.TRUE,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        for (const node of viewModel.getChildren()[0].children) {
            lineBreaking(ctx, viewModel, shaping(ctx, node.content!, viewModel, node, sectionBreakConfig), curPage, node, sectionBreakConfig, null);
        }
        const lines = curPage.sections[0].columns[0].lines;
        const anchor = lines.find((line) => line.divides.some((divide) => divide.glyphGroup.some((glyph) => glyph.drawingId === 'background')))!;
        const text = lines.find((line) => line.divides.some((divide) => divide.glyphGroup.some((glyph) => glyph.content === 'H')))!;
        expect(anchor.lineHeight).toBe(0);
        expect(text.marginTop).toBe(expectedSpaceAbove);
        expect(text.divides[0].left).toBe(12);
    });

    it.each(['', DataStreamTreeTokenType.PAGE_BREAK].flatMap((boundary) => [
        PositionedObjectLayoutType.WRAP_NONE,
        PositionedObjectLayoutType.WRAP_SQUARE,
        PositionedObjectLayoutType.WRAP_TIGHT,
        PositionedObjectLayoutType.WRAP_THROUGH,
    ].map((layoutType) => ({ boundary, layoutType }))))('preserves the authored paragraph height after a floating-only anchor ($boundary, $layoutType)', ({ boundary, layoutType }) => {
        const anchorText = `${boundary}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
        const content = `${anchorText}\rHello`;
        const { dataModel, viewModel, ctx, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: {
                paragraphs: [
                    { startIndex: anchorText.length, paragraphId: 'anchor', paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 18 } },
                    { startIndex: content.length, paragraphId: 'following' },
                ],
                customBlocks: [{ startIndex: boundary.length, blockId: 'background' }],
                renderedPageBreaks: boundary ? [0] : [],
            },
            drawings: {
                background: {
                    drawingId: 'background',
                    layoutType,
                    behindDoc: BooleanNumber.TRUE,
                    docTransform: {
                        size: { width: 120, height: 90 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const sourceBefore = JSON.stringify(dataModel.getSnapshot());
        for (const node of viewModel.getChildren()[0].children) {
            lineBreaking(ctx, viewModel, shaping(ctx, node.content!, viewModel, node, sectionBreakConfig), curPage, node, sectionBreakConfig, null);
        }
        const lines = curPage.sections[0].columns[0].lines;
        const paragraph = lines.filter((line) => line.paragraphIndex === anchorText.length);
        expect(paragraph.reduce((height, line) => height + line.lineHeight, 0)).toBeCloseTo(18);
        expect(lines.find((line) => line.paragraphIndex === content.length)?.top).toBeCloseTo(18);
        expect(JSON.stringify(dataModel.getSnapshot())).toBe(sourceBefore);
    });

    it('moves an empty cell paragraph with its after-spacing to the next page', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('A\r\rB', {
            body: {
                paragraphs: [
                    { startIndex: 1, paragraphId: 'first', paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 20 } },
                    { startIndex: 2, paragraphId: 'blank', paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 22, spaceBelow: { v: 13 } } },
                    { startIndex: 4, paragraphId: 'last', paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 20 } },
                ],
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        curPage.type = DocumentSkeletonPageType.CELL;
        curPage.segmentId = 'cell';
        curPage.sections[0].height = 50;
        let pages = [curPage];
        for (const node of viewModel.getChildren()[0].children) {
            const result = lineBreaking(
                ctx,
                viewModel,
                shaping(ctx, node.content!, viewModel, node, sectionBreakConfig),
                pages[pages.length - 1],
                node,
                sectionBreakConfig,
                null
            );
            pages = [...pages.slice(0, -1), ...result];
        }
        expect(pages).toHaveLength(2);
        expect(pages[0].sections[0].columns[0].lines.map((line) => line.paragraphIndex)).toEqual([paragraphNode.endIndex]);
        const continuation = pages[1].sections[0].columns[0].lines;
        expect(continuation.map((line) => line.paragraphIndex)).toEqual([2, 4]);
        expect(continuation[1].top).toBe(35);
        expect(pages[1].segmentId).toBe('cell');
        expect(pages[1].type).toBe(DocumentSkeletonPageType.CELL);
    });

    it('keeps list numbering across split cell pages and resumes it after the table', () => {
        const T = DataStreamTreeTokenType;
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}One\rTwo\rThree\rFour\rFive\r${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const content = `${tableStream}\rSix`;
        const paragraphs = [];
        for (let index = 0; index < tableStream.length; index++) {
            if (tableStream[index] === T.PARAGRAPH) {
                paragraphs.push({
                    startIndex: index,
                    paragraphId: `item-${index}`,
                    bullet: { listId: 'continuous', listType: 'decimal', nestingLevel: 0 },
                    paragraphStyle: { lineSpacing: 35, spacingRule: SpacingRule.EXACT },
                });
            }
        }
        paragraphs.push({ ...paragraphs[0], startIndex: content.length, paragraphId: 'after' });
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            body: { paragraphs, tables: [{ tableId: 'numbered', startIndex: 0, endIndex: tableStream.length }] },
            lists: {
                decimal: {
                    listType: 'decimal',
                    nestingLevel: [{ bulletAlignment: 1, glyphFormat: '%1.', startNumber: 0, glyphType: ListGlyphType.DECIMAL }],
                },
            },
            tableSource: {
                numbered: {
                    tableId: 'numbered',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    size: { type: TableSizeType.SPECIFIED, width: { v: 160 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 160 } } }],
                    tableRows: [{ tableCells: [{}], trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AT_LEAST } }],
                },
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 200, height: 140 } },
        });
        const table = createTableSkeleton(ctx, curPage, viewModel, paragraphNode.children[0], sectionBreakConfig);
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, table);
        expect(pages.length).toBeGreaterThan(1);
        const symbols = pages.flatMap((page) => [...page.skeTables.values()])
            .flatMap((slice) => slice.rows.flatMap((row) => row.cells))
            .flatMap((cell) => cell.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)))
            .flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup))
            .filter((glyph) => glyph.glyphType === GlyphType.LIST)
            .map((glyph) => glyph.content);
        expect(symbols).toEqual(['1.', '2.', '3.', '4.', '5.']);
        const followingNode = viewModel.getChildren()[0].children[1];
        lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, followingNode.content!, viewModel, followingNode, sectionBreakConfig),
            pages[pages.length - 1],
            followingNode,
            sectionBreakConfig,
            null
        );
        expect(ctx.paragraphConfigCache.get('')?.get(content.length)?.bulletSkeleton?.symbol).toBe('6.');
    });

    it.each([0, 50, 100, 110, 120])('reserves the Word row minimum on its final continuation without exceeding a page: %s', (minimumHeight) => {
        const T = DataStreamTreeTokenType;
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}One\rTwo\rThree\rFour\rFive\r${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const paragraphs = [];
        for (let index = 0; index < tableStream.length; index++) {
            if (tableStream[index] === T.PARAGRAPH) {
                paragraphs.push({
                    startIndex: index,
                    paragraphId: `line-${index}`,
                    paragraphStyle: { lineSpacing: 20, spacingRule: SpacingRule.EXACT, widowControl: BooleanNumber.FALSE },
                });
            }
        }
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(tableStream, {
            body: { paragraphs, tables: [{ tableId: 'minimum', startIndex: 0, endIndex: tableStream.length }] },
            tableSource: {
                minimum: {
                    tableId: 'minimum',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    size: { type: TableSizeType.SPECIFIED, width: { v: 160 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 160 } } }],
                    tableRows: [{
                        tableCells: [{ margin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } } }],
                        trHeight: { val: { v: minimumHeight }, hRule: TableRowHeightRule.AT_LEAST },
                    }],
                },
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 200, height: 100 } },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL);
        const table = createTableSkeleton(ctx, curPage, viewModel, paragraphNode.children[0], sectionBreakConfig);
        const pages = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig),
            curPage,
            paragraphNode,
            sectionBreakConfig,
            table
        );
        const fragments = pages.flatMap((page) => [...page.skeTables.values()].flatMap((slice) => slice.rows));
        const finalHeight = Math.min(60, Math.max(40, minimumHeight));
        expect(fragments.map((row) => row.height)).toEqual([60, finalHeight]);
        expect(fragments.map((row) => row.cells[0].pageHeight)).toEqual([60, finalHeight]);
    });

    it('moves a table row together when a cell cannot start because of widow control', () => {
        const T = DataStreamTreeTokenType;
        const cell = (text: string) => `${T.TABLE_CELL_START}${text}\r${T.SECTION_BREAK}${T.TABLE_CELL_END}`;
        const row = (left: string, right: string) => `${T.TABLE_ROW_START}${cell(left)}${cell(right)}${T.TABLE_ROW_END}`;
        const tableStream = `${T.TABLE_START}${row('Before', 'Before')}${row('aaaa bbbb cccc dddd eeee ffff', 'A/I')}${T.TABLE_END}`;
        const paragraphs = [];
        for (let index = 0; index < tableStream.length; index++) {
            if (tableStream[index] === T.PARAGRAPH) {
                paragraphs.push({
                    startIndex: index,
                    paragraphId: `line-${index}`,
                    paragraphStyle: {
                        lineSpacing: 20,
                        spacingRule: SpacingRule.EXACT,
                        widowControl: BooleanNumber.TRUE,
                        spaceBelow: { v: 13 },
                    },
                });
            }
        }
        const tableCells = [0, 1].map(() => ({ margin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } } }));
        const { viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(tableStream, {
            body: { paragraphs, tables: [{ tableId: 'widow-row', startIndex: 0, endIndex: tableStream.length }] },
            tableSource: {
                'widow-row': {
                    tableId: 'widow-row',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    size: { type: TableSizeType.SPECIFIED, width: { v: 160 } },
                    tableColumns: [0, 1].map(() => ({ size: { type: TableSizeType.SPECIFIED, width: { v: 80 } } })),
                    tableRows: [
                        { tableCells, trHeight: { val: { v: 75 }, hRule: TableRowHeightRule.EXACT } },
                        { tableCells, trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AT_LEAST } },
                    ],
                },
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 200, height: 140 } },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL);
        const table = createTableSkeleton(ctx, curPage, viewModel, paragraphNode.children[0], sectionBreakConfig);
        const pages = lineBreaking(
            ctx,
            viewModel,
            shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig),
            curPage,
            paragraphNode,
            sectionBreakConfig,
            table
        );
        const slices = pages.flatMap((page) => [...page.skeTables.values()]);
        expect(slices.map((slice) => slice.rows.map((row) => row.index))).toEqual([[0], [1]]);
        expect(slices[1].rows[0].height).toBe(73);
        expect(slices[1].rows[0].cells.map((cell) => cell.pageHeight)).toEqual([73, 73]);
    });

    it.each([
        { cellWidth: 100, positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 }, expectedLeft: 0 },
        { cellWidth: 100, positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: -5 }, expectedLeft: -5 },
        { cellWidth: 100, positionH: { relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.CENTER }, expectedLeft: 21 },
        { cellWidth: 52, positionH: { relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.CENTER }, expectedLeft: 0 },
    ])('keeps floating table alignment within its cell without changing authored offsets ($cellWidth, $expectedLeft)', ({ cellWidth, positionH, expectedLeft }) => {
        const page = {
            type: DocumentSkeletonPageType.CELL,
            pageWidth: cellWidth,
            pageHeight: 200,
            marginTop: 10,
            marginBottom: 10,
            marginLeft: 0,
            marginRight: 0,
            sections: [] as any[],
        } as any;
        const section = { top: 0, columns: [] as any[], parent: page } as any;
        const column = { left: 0, width: cellWidth, lines: [], parent: section } as any;
        page.sections = [section];
        section.columns = [column];
        const table = {
            width: 58,
            height: 120,
            tableSource: {
                position: {
                    positionH,
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: -104 },
                },
            },
        } as any;

        const source = JSON.stringify(table.tableSource);
        expect(__testing.getWrapTablePosition(table, column, 0, 16)).toEqual({ left: expectedLeft, top: 0 });
        expect(JSON.stringify(table.tableSource)).toBe(source);
    });

    it.each([undefined, { left: 2, top: 3, right: 7, bottom: 11 }])('stores an inline viewport without resizing it for effect bounds (%j)', (effectExtent) => {
        setDocsCustomBlockRenderViewportProvider(() => ({
            bleedLeft: 12,
            bleedWidth: 360,
            contentHeight: 120,
            contentWidth: 320,
            height: 80,
            pageContentWidth: 300,
            viewScale: 1.5,
            viewportHeight: 64,
            layoutWidth: 180,
            width: 180,
        }));

        const page = {
            marginLeft: 20,
            marginRight: 20,
            pageWidth: 400,
            skeDrawings: new Map(),
        };
        const section = { parent: page };
        const column = { left: 0, parent: section };
        const paragraphInlineSkeDrawings = new Map([
            [
                'b1',
                {
                    drawingId: 'b1',
                    aLeft: 0,
                    aTop: 0,
                    width: 0,
                    height: 0,
                    angle: 0,
                    initialState: false,
                    columnLeft: 0,
                    lineHeight: 0,
                    lineTop: 0,
                    blockAnchorTop: 0,
                    isPageBreak: false,
                    drawingOrigin: {
                        drawingId: 'b1',
                        drawingType: DrawingTypeEnum.DRAWING_DOM,
                        layoutType: PositionedObjectLayoutType.INLINE,
                        effectExtent,
                        docTransform: {
                            angle: 0,
                            size: { height: 60, width: 120 },
                        },
                        transform: {
                            height: 60,
                            left: 0,
                            top: 0,
                            width: 120,
                        },
                    },
                },
            ],
        ]);
        const glyph = createSkeletonCustomBlockGlyph({
            charSpace: 1,
            fontStyle: {
                fontCache: '',
                fontFamily: 'Arial',
                fontSize: 12,
                fontString: '12px Arial',
                originFontSize: 12,
            },
            snapToGrid: BooleanNumber.FALSE,
            textStyle: {},
        }, 180 + (effectExtent?.left ?? 0) + (effectExtent?.right ?? 0), 80 + (effectExtent?.top ?? 0), 'b1');
        glyph.bBox.bd = effectExtent?.bottom ?? 0;

        updateInlineDrawingPosition({
            divides: [{
                glyphGroup: [glyph],
                left: 0,
                paddingLeft: 0,
            }],
            lineHeight: 100 + (effectExtent?.top ?? 0) + (effectExtent?.bottom ?? 0),
            marginBottom: 0,
            parent: column,
            top: 10,
        } as never, paragraphInlineSkeDrawings as never, 'test-doc', 10);

        const drawing = page.skeDrawings.get('b1');
        expect(drawing?.width).toBe(180);
        expect(drawing?.height).toBe(80);
        expect(drawing?.customBlockRenderViewport?.bleedLeft).toBe(12);
        expect(drawing?.customBlockRenderViewport?.bleedWidth).toBe(360);
        expect(drawing?.customBlockRenderViewport?.contentHeight).toBe(120);
        expect(drawing?.customBlockRenderViewport?.contentWidth).toBe(320);
        expect(drawing?.customBlockRenderViewport?.height).toBe(80);
        expect(drawing?.customBlockRenderViewport?.pageContentWidth).toBe(300);
        expect(drawing?.customBlockRenderViewport?.viewScale).toBe(1.5);
        expect(drawing?.customBlockRenderViewport?.viewportHeight).toBe(64);
        expect(drawing?.aTop).toBe(30 + (effectExtent?.top ?? 0));
        expect(drawing?.aLeft).toBe(effectExtent?.left ?? 0);
    });

    it.each([
        ...wordCharacterIndents.cases.map((control) => ({ ...control, styleId: undefined })),
        ...wordCharacterIndentPriority.cases,
    ])('matches Word character indentation ($name)', (control) => {
        const bed = createParagraphLayoutTestBed('Sample text', {
            styles: {
                ...wordCharacterIndentPriority.styles,
                Normal: { type: 1, name: 'Normal', textStyle: { fs: control.normalFontSize } },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                defaultParagraphStyleId: 'Normal',
                textStyle: { ff: 'Arial', fs: 10 },
            },
            body: {
                textRuns: [{ st: 0, ed: 11, ts: { fs: control.bodyFontSize } }],
                paragraphs: [{ startIndex: 11, styleId: control.styleId, paragraphStyle: control.paragraphStyle }],
            },
        });
        try {
            const { ctx, paragraphNode, sectionBreakConfig, curPage } = bed;
            sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL);
            const shaped = shaping(ctx, paragraphNode.content!, ctx.viewModel, paragraphNode, sectionBreakConfig);
            const config = {
                paragraphIndex: paragraphNode.endIndex,
                paragraphStyle: {
                    lineSpacing: 1,
                    spacingRule: SpacingRule.AUTO,
                    ...resolveDocumentParagraphStyle(bed.dataModel.documentStyle, control.paragraphStyle, {
                        styles: bed.dataModel.getSnapshot().styles,
                        paragraphStyleId: control.styleId,
                    }),
                },
                skeHeaders: ctx.skeletonResourceReference.skeHeaders,
                skeFooters: ctx.skeletonResourceReference.skeFooters,
            } as IParagraphConfig;
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            const pages = layoutParagraph(ctx, shaped[0].glyphs, [curPage], sectionBreakConfig, config, true);
            const column = pages[0].sections[0].columns[0];
            const line = column.lines[0];
            const divide = line.divides[0];
            expect(divide.left + divide.paddingLeft).toBeCloseTo((control.wordLeft + control.wordFirstLine) / 0.75, 4);
            expect(line.paragraphPaddingLeft).toBeCloseTo(control.wordLeft / 0.75, 4);
            expect(column.width - divide.left - divide.width).toBeCloseTo(control.wordRight / 0.75, 4);
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each(wordUrlOverflowModes.cases.flatMap((control) => [
        { ...control, breakPointType: BreakPointType.Normal },
        { ...control, breakPointType: BreakPointType.Mandatory },
    ]))('fills measured Word oversized URL continuations ($mode/$breakPointType)', (control) => {
        const glyphs = wordUrlOverflowModes.glyphs.map(({ content, width, bBox }) => ({
            ...createGlyph(content, width),
            fontStyle: { ...wordUrlOverflowModes.fontStyle },
            ts: { ...wordUrlOverflowModes.textStyle },
            bBox: { ...bBox },
        }));
        const content = glyphs.map((glyph) => glyph.content).join('');
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: String(control.mode) },
                pageSize: { width: wordUrlOverflowModes.divideWidth + 40, height: 600 },
            },
        });
        const config: IParagraphConfig = {
            paragraphIndex: bed.paragraphNode.endIndex,
            paragraphStyle: { hangingPunctuation: BooleanNumber.TRUE, wordWrap: BooleanNumber.FALSE },
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
            useWordStyleLineHeight: true,
            skeHeaders: bed.ctx.skeletonResourceReference.skeHeaders,
            skeFooters: bed.ctx.skeletonResourceReference.skeFooters,
        };
        try {
            const pages = layoutParagraph(bed.ctx, glyphs.slice(0, wordUrlOverflowModes.firstHyphenEnd), [bed.curPage], bed.sectionBreakConfig, config, true, BreakPointType.Link);
            layoutParagraph(bed.ctx, glyphs.slice(wordUrlOverflowModes.firstHyphenEnd), pages, bed.sectionBreakConfig, config, false, control.breakPointType);
            const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            expect(lines.map((line) => line.divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.content).join('')))
                .toEqual(control.expectedLines);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('moves an oversized URL continuation when its first glyph cannot fit the occupied line', () => {
        const content = `prefix-${'A'.repeat(21)}`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: '15' },
                pageSize: { width: 140, height: 600 },
            },
        });
        const metrics = wordLegacyLatinHanging.cases[0].wordMetrics;
        const glyphs = Array.from('A'.repeat(21), (content) => ({
            ...createGlyph(content, 10),
            ...metrics,
            bBox: { ...metrics.bBox, width: 10 },
        }));
        const prefix = {
            ...createGlyph('prefix-', 95),
            ...metrics,
            bBox: { ...metrics.bBox, width: 95 },
        };
        const config: IParagraphConfig = {
            paragraphIndex: bed.paragraphNode.endIndex,
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
            useWordStyleLineHeight: true,
            skeHeaders: bed.ctx.skeletonResourceReference.skeHeaders,
            skeFooters: bed.ctx.skeletonResourceReference.skeFooters,
        };
        try {
            const pages = layoutParagraph(bed.ctx, [prefix], [bed.curPage], bed.sectionBreakConfig, config, true, BreakPointType.Link);
            layoutParagraph(bed.ctx, glyphs, pages, bed.sectionBreakConfig, config, false);
            const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            expect(lines.map((line) => line.divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.content).join('')))
                .toEqual(['prefix-', 'A'.repeat(10), 'A'.repeat(10), 'A']);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([BreakPointType.Link, BreakPointType.Normal, BreakPointType.Mandatory])('keeps an internal URL period with its suffix when splitting an oversized link (%s)', (breakPointType) => {
        const content = 'https://a.pdf';
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: '14' },
                pageSize: { width: 132, height: 600 },
            },
        });
        const metrics = wordLegacyLatinHanging.cases[0].wordMetrics;
        const glyphs = Array.from(content, (content) => {
            const width = content === '.' ? 4 : 10;
            return {
                ...createGlyph(content, width),
                ...metrics,
                bBox: { ...metrics.bBox, width },
                ts: { lang: 'es-CO', altLang: 'en-US', kerning: 0 },
            };
        });
        const config: IParagraphConfig = {
            paragraphIndex: bed.paragraphNode.endIndex,
            paragraphStyle: { hangingPunctuation: BooleanNumber.TRUE },
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
            useWordStyleLineHeight: true,
            skeHeaders: bed.ctx.skeletonResourceReference.skeHeaders,
            skeFooters: bed.ctx.skeletonResourceReference.skeFooters,
        };
        try {
            const pages = layoutParagraph(bed.ctx, glyphs, [bed.curPage], bed.sectionBreakConfig, config, true, breakPointType);
            const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            expect(lines.map((line) => line.divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.content).join('')))
                .toEqual(['https://a', '.pdf']);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each(wordLegacyLatinHanging.cases)('matches measured Word legacy Latin punctuation fitting ($field/$mode/$hanging)', (control) => {
        const glyphs = control.glyphs.map(({ content, width }) => ({
            ...createGlyph(content, width),
            ts: { lang: control.lang, altLang: control.altLang },
        }));
        expect(__testing.isGlyphGroupBeyondDivideWidth(
            glyphs,
            control.prefixWidth,
            control.divideWidth,
            control.hanging === BooleanNumber.TRUE,
            [],
            true,
            0,
            false,
            false,
            control.mode
        )).toBe(!control.actualSameLine);
    });

    it.each(wordLegacyLatinHanging.cases)('flows measured Word legacy punctuation through paragraph layout ($field/$mode/$hanging)', (control) => {
        const content = control.prefixText + control.glyphs.map((glyph) => glyph.content).join('');
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: String(control.mode) },
                pageSize: { width: control.divideWidth + 40, height: 600 },
            },
        });
        const before = JSON.stringify(bed.dataModel.getSnapshot());
        const config: IParagraphConfig = {
            paragraphIndex: bed.paragraphNode.endIndex,
            paragraphStyle: { hangingPunctuation: control.hanging ? BooleanNumber.TRUE : BooleanNumber.FALSE },
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
            useWordStyleLineHeight: true,
            skeHeaders: bed.ctx.skeletonResourceReference.skeHeaders,
            skeFooters: bed.ctx.skeletonResourceReference.skeFooters,
        };
        const textStyle = { lang: control.lang, altLang: control.altLang, kerning: 0 };
        const prefix = {
            ...createGlyph(control.prefixText, control.prefixWidth),
            ...control.prefixMetrics,
            bBox: { ...control.prefixMetrics.bBox, width: control.prefixWidth },
            ts: textStyle,
        };
        const glyphs = control.glyphs.map(({ content, width }) => ({
            ...createGlyph(content, width),
            ...control.wordMetrics,
            bBox: { ...control.wordMetrics.bBox, width },
            ts: textStyle,
        }));
        try {
            const pages = layoutParagraph(bed.ctx, [prefix], [bed.curPage], bed.sectionBreakConfig, config, true);
            layoutParagraph(bed.ctx, glyphs, pages, bed.sectionBreakConfig, config, false);
            const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            expect(lines).toHaveLength(control.actualSameLine ? 1 : 2);
            expect(lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup)).map((glyph) => glyph.content).join('')).toBe(content);
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each(wordAsciiPunctuationLanguages.cases)('wraps the APA volume label at the measured Word margin ($lang/$altLang/$punctuation)', (control) => {
        const glyphs = ['V', 'o', 'l', control.punctuation, ' '].map((content, index) =>
            createGlyph(content, wordAsciiPunctuationLanguages.actualGlyphWidths[index]));
        for (const glyph of glyphs) {
            glyph.ts = { lang: control.lang, altLang: control.altLang };
        }
        expect(__testing.isGlyphGroupBeyondDivideWidth(
            glyphs,
            wordAsciiPunctuationLanguages.actualPrefixWidth,
            wordAsciiPunctuationLanguages.actualDivideWidth,
            true,
            [],
            true,
            0,
            false,
            false
        )).toBe(!control.actualVolOnFirstLine);
    });

    it('tightens justified words after a fixed tab without borrowing spaces before it', () => {
        const tab = { ...createGlyph('\t', 16), glyphType: GlyphType.TAB };
        const space = createGlyph(' ', 4);
        const fits = (preceding: IDocumentSkeletonGlyph[]): boolean => !__testing.isGlyphGroupBeyondDivideWidth(
            [createGlyph('word', 20)],
            100,
            118,
            false,
            preceding,
            true,
            0,
            false,
            true
        );
        expect(fits([createGlyph('(d)', 16), tab, space, space])).toBe(true);
        expect(fits([createGlyph(' ', 40), tab, space])).toBe(false);
        expect(fits([space, tab])).toBe(false);
    });

    it('keeps a compressed terminal line after a label tab and preserves its fixed prefix', () => {
        const content = '(d) \taa bb cc dd';
        const measure = vi.spyOn(FontCache, 'getTextSize').mockImplementation((text) => ({
            width: Array.from(text).reduce((sum, character) => sum + (character === '\r' ? 0 : character === ' ' ? 4 : 8), 0),
            ba: 10,
            bd: 4,
            aba: 10,
            abd: 4,
            sp: 0,
            sbr: 0,
            sbo: 0,
            spr: 0,
            spo: 0,
        }));
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: 15 },
                pageSize: { width: 121, height: 600 },
                marginLeft: 0,
                marginRight: 0,
            },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: {
                horizontalAlign: HorizontalAlign.BOTH,
                tabStops: [{ offset: 48, alignment: TabStopAlignment.START }],
            } }] },
        });
        try {
            const shaped = shaping(bed.ctx, `${content}\r`, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            const pages = lineBreaking(bed.ctx, bed.viewModel, shaped, bed.curPage, bed.paragraphNode, bed.sectionBreakConfig, null);
            const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            expect(lines).toHaveLength(1);
            const glyphs = lines[0].divides[0].glyphGroup;
            const tab = glyphs.find((glyph) => glyph.glyphType === GlyphType.TAB)!;
            const prefix = glyphs.slice(0, glyphs.indexOf(tab) + 1).map((glyph) => ({ left: glyph.left, width: glyph.width }));
            lineAdjustment(pages, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            expect(glyphs.slice(0, prefix.length).map((glyph) => ({ left: glyph.left, width: glyph.width }))).toEqual(prefix);
            expect(tab.left + tab.width).toBe(48);
            expect(glyphs.map((glyph) => glyph.content).join('').trimEnd()).toBe(content);
            expect(glyphs[glyphs.length - 1].left).toBeCloseTo(121);
        } finally {
            measure.mockRestore();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
            clearFontCreateConfigCache();
        }
    });

    it.each([11, 12, 14, 15])('preserves legacy Word terminal-line spaces when punctuation overhang is sufficient (%s)', (mode) => {
        const content = 'aa bb cc dd.';
        const measure = vi.spyOn(FontCache, 'getTextSize').mockImplementation((text) => ({
            width: text === '\r' ? 0 : text.length * 8,
            ba: 10,
            bd: 4,
            aba: 10,
            abd: 4,
            sp: 0,
            sbr: 0,
            sbo: 0,
            spr: 0,
            spo: 0,
        }));
        const { ctx, paragraphNode, viewModel, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: mode },
                pageSize: { width: 130, height: 600 },
            },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { horizontalAlign: HorizontalAlign.BOTH, hangingPunctuation: BooleanNumber.TRUE } }] },
        });
        try {
            const shaped = shaping(ctx, `${content}\r`, viewModel, paragraphNode, sectionBreakConfig);
            const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            expect(lines).toHaveLength(1);
            const glyphs = lines[0].divides[0].glyphGroup;
            const spaces = glyphs.filter((glyph) => glyph.content === ' ');
            const widths = spaces.map((glyph) => glyph.width);
            lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
            expect(spaces.every((glyph, index) => glyph.width === widths[index])).toBe(mode < 15);
            expect(glyphs.map((glyph) => glyph.content).join('').trimEnd()).toBe(content);
        } finally {
            measure.mockRestore();
            viewModel.dispose();
            ctx.dataModel.dispose();
        }
    });

    it.each([
        { width: 118, hanging: true, overflows: false },
        { width: 118, hanging: false, overflows: true },
        { width: 116.8, hanging: true, overflows: false },
        { width: 116, hanging: true, overflows: true },
    ])('honors Western punctuation overhang without justified space tightening ($width/$hanging)', ({ width, hanging, overflows }) => {
        expect(__testing.isGlyphGroupBeyondDivideWidth(
            [createGlyph('word', 16), createGlyph('.', 4)],
            100,
            width,
            hanging,
            undefined,
            true,
            0,
            false,
            false
        )).toBe(overflows);
    });

    it.each([
        ['en-US', undefined, true],
        ['de-DE', undefined, true],
        ['fr-FR', undefined, true],
        ['zh-CN', undefined, false],
        ['ja-JP', undefined, false],
        ['ko-KR', undefined, false],
        ['en-US', 'zh-TW', true],
    ])('restricts Western punctuation hanging to East Asian run languages (%s/%s)', (lang, altLang, overflows) => {
        const period = { ...createGlyph('.', 4), ts: { lang, altLang } } as IDocumentSkeletonGlyph;
        expect(__testing.isGlyphGroupBeyondDivideWidth(
            [createGlyph('word', 16), period],
            100,
            118,
            true,
            undefined,
            true,
            0,
            false,
            false
        )).toBe(overflows);
    });

    it.each(([
        ['.', true],
        [',', true],
        [')', true],
        ['!', true],
        [':', true],
        [';', true],
        ['?', true],
        [']', true],
        ['}', true],
        ['%', true],
        ['’', true],
        ['”', true],
        ['"', false],
        ["'", false],
        ['-', false],
        ['—', false],
        ['A', false],
        ['(', false],
    ] as const).flatMap(([content, hangs]) => ['en-US', 'es-ES'].flatMap((lang) =>
        [false, true].map((trailingSpace) => ({ content, hangs, lang, trailingSpace })))))('fits Word justified hanging punctuation $content in $lang with trailing space $trailingSpace', ({ content, hangs, lang, trailingSpace }) => {
        const punctuation = { ...createGlyph(content, 4), ts: { lang, altLang: 'en-US' } } as IDocumentSkeletonGlyph;
        const overflows = (width: number, hanging: boolean) => __testing.isGlyphGroupBeyondDivideWidth(
            [createGlyph('word', 16), punctuation, ...(trailingSpace ? [createGlyph(' ', 4)] : [])],
            100,
            width,
            hanging,
            [],
            true,
            0,
            false,
            true
        );

        expect(overflows(118, true)).toBe(!hangs);
        expect(overflows(116, true)).toBe(!hangs);
        expect(overflows(115.999, true)).toBe(true);
        expect(overflows(118, false)).toBe(true);
    });

    it.each([11, 12, 14, 15, 16, undefined].flatMap((mode) => [HorizontalAlign.JUSTIFIED, HorizontalAlign.BOTH].map((horizontalAlign) => ({ mode, horizontalAlign }))))('matches legacy Word word-space fitting at mode $mode / alignment $horizontalAlign', ({ mode, horizontalAlign }) => {
        const content = 'aa bb cc dd';
        const legacy = mode == null || (mode >= 11 && mode < 15);
        const { ctx, paragraphNode, viewModel, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: mode == null ? undefined : { compatibilityMode: mode },
                characterSpacingControl: characterSpacingControlType.doNotCompress,
                pageSize: { width: 122, height: 600 },
            },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { horizontalAlign } }] },
        });
        const shaped = shaping(ctx, content, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines).toHaveLength(legacy ? 2 : 1);
        expect(lines[0].divides[0].glyphGroup.map((glyph) => glyph.content).join('').trimEnd()).toBe(legacy ? 'aa bb cc' : content);
    });

    it.each([11, 12, 14, 15, 16].flatMap((mode) => [true, false].map((pageBreakBefore) => ({ mode, pageBreakBefore }))))('matches Word page-top spacing for compatibility $mode and pageBreakBefore=$pageBreakBefore', ({ mode, pageBreakBefore }) => {
        const bed = createParagraphLayoutTestBed('Target', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, compatibilitySettings: { compatibilityMode: String(mode) }, marginTop: 0, marginBottom: 0, paragraphLineGapDefault: 0 },
        });
        bed.curPage.pageNumber = 2;
        const config: IParagraphConfig = {
            paragraphIndex: bed.paragraphNode.endIndex,
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
            paragraphStyle: { lineSpacing: 16, spacingRule: SpacingRule.EXACT, snapToGrid: BooleanNumber.FALSE, spaceAbove: { v: 16 }, pageBreakBefore: pageBreakBefore ? BooleanNumber.TRUE : BooleanNumber.FALSE },
            useWordStyleLineHeight: false,
            skeHeaders: bed.ctx.skeletonResourceReference.skeHeaders,
            skeFooters: bed.ctx.skeletonResourceReference.skeFooters,
        };
        try {
            const pages = layoutParagraph(bed.ctx, [createGlyph('T', 10)], [bed.curPage], bed.sectionBreakConfig, config, true);
            expect(pages[0].sections[0].columns[0].lines[0].marginTop).toBe(pageBreakBefore && mode < 15 ? 16 : 0);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('reflows a visible reference entry after a hidden first glyph without losing its line metrics', () => {
        const { ctx, curPage, sectionBreakConfig } = createParagraphLayoutTestBed('27Gold', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const hidden = createGlyph('G', 0);
        hidden.ts = { hidden: true };
        hidden.bBox = { ...hidden.bBox, ba: 0, bd: 0, aba: 0, abd: 0, normalLineHeight: 0 };
        const visible = createGlyph('o', 8);
        visible.ts = { hidden: false };
        visible.bBox = { ...visible.bBox, ba: 14.265625, bd: 3.46875, normalLineHeight: 18.396 };
        const config = {
            paragraphIndex: 6,
            paragraphStyle: { lineSpacing: 2, spacingRule: SpacingRule.AUTO },
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
            useWordStyleLineHeight: true,
        } as IParagraphConfig;
        const pages = layoutParagraph(ctx, [hidden], [curPage], sectionBreakConfig, config, true);
        layoutParagraph(ctx, [visible], pages, sectionBreakConfig, config, false);
        const lines = pages[0].sections[0].columns[0].lines;
        expect(lines).toHaveLength(1);
        expect(lines[0].contentHeight).toBeCloseTo(17.734375);
        expect(lines[0].lineHeight).toBeCloseTo(36.792);
        expect(lines[0].divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.content).join('')).toBe('Go');
    });

    it.each([
        [FollowNumberWithType.TAB, undefined, 144, 100],
        [FollowNumberWithType.TAB, 160, 160, 100],
        [FollowNumberWithType.SPACE, undefined, 126, 100],
        [FollowNumberWithType.SPACE, undefined, 114, 50],
        [FollowNumberWithType.NOTHING, undefined, 118, 100],
    ])('positions an authored Word list separator %s after a zero first-line indent', (followNumberWith, stop, textStart, scale) => {
        const bed = createParagraphLayoutTestBed('Item');
        try {
            const { ctx, paragraphNode, sectionBreakConfig, curPage } = bed;
            sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL);
            sectionBreakConfig.defaultTabStop = 48;
            const shaped = shaping(ctx, paragraphNode.content!, ctx.viewModel, paragraphNode, sectionBreakConfig);
            const properties = { indentFirstLine: { v: 0 }, indentStart: { v: 148.8 } };
            const paragraphConfig = {
                paragraphIndex: paragraphNode.endIndex,
                paragraphStyle: {
                    indentStart: { v: 102 },
                    tabStops: stop == null ? undefined : [{ offset: stop, alignment: TabStopAlignment.START }],
                },
                bulletSkeleton: {
                    listId: 'word-zero-first-line',
                    symbol: '1.',
                    ts: { ff: 'Arial', fs: 11, sa: scale },
                    startIndexItem: 1,
                    paragraphProperties: properties,
                    nestingLevel: { startNumber: 0, glyphFormat: '%1.', followNumberWith, paragraphProperties: properties },
                },
            } as IParagraphConfig;
            const pages = layoutParagraph(ctx, shaped[0].glyphs, [curPage], sectionBreakConfig, paragraphConfig, true);
            const divide = pages[0].sections[0].columns[0].lines[0].divides[0];
            const origin = divide.left + divide.paddingLeft;
            expect(origin + divide.glyphGroup[0].left).toBe(102);
            expect(origin + divide.glyphGroup[1].left).toBe(textStart);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([0, 40, 100].flatMap((indentEnd) =>
        [false, true].flatMap((field) => [0, 1 / 15].map((roundoff) => ({ indentEnd, field, roundoff })))
    ))('honors a right tab beyond the paragraph right indent ($indentEnd, field: $field, roundoff: $roundoff)', ({ indentEnd, field, roundoff }) => {
        const content = `Heading\t${field ? '\u001F44\u001E' : '44'}`;
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 800, height: 1000 }, marginLeft: 100, marginRight: 100 },
            body: {
                paragraphs: [{ startIndex: content.length, paragraphStyle: { indentEnd: { v: indentEnd }, snapToGrid: BooleanNumber.FALSE, tabStops: [{ offset: 600 + roundoff, alignment: TabStopAlignment.END }] } }],
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines).toHaveLength(1);
        const divide = lines[0].divides[0];
        const numbers = divide.glyphGroup.filter((glyph) => glyph.content.includes('4'));
        const last = numbers[numbers.length - 1];
        // Actual Word controls keep the authored 600px right tab for all three right indents.
        expect(divide.left + divide.paddingLeft + last.left + last.width).toBeCloseTo(600);
    });

    it.each([
        { mode: '14', startsOutside: false, beyondColumn: true, wraps: false },
        { mode: '14', startsOutside: true, beyondColumn: true, wraps: true },
        { mode: '15', startsOutside: false, beyondColumn: false, wraps: false },
        { mode: '15', startsOutside: false, beyondColumn: true, wraps: true },
    ])(
        'fits an authored page tab at the column edge (Word $mode, outside right indent: $startsOutside, beyond column: $beyondColumn)',
        ({ mode, startsOutside, beyondColumn, wraps }) => {
            const title = 'Heading.';
            const content = `${title}\t76`;
            const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    compatibilitySettings: { compatibilityMode: mode },
                    pageSize: { width: 300, height: 400 },
                    marginLeft: 50,
                    marginRight: 50,
                    textStyle: { ff: 'Times New Roman', fs: 9 },
                },
                body: {
                    paragraphs: [{
                        startIndex: content.length,
                        paragraphStyle: {
                            indentEnd: { v: 0 },
                            hangingPunctuation: BooleanNumber.TRUE,
                            snapToGrid: BooleanNumber.FALSE,
                            tabStops: [{ offset: 200 + (beyondColumn ? 1 / 15 : 0), alignment: TabStopAlignment.END }],
                        },
                    }],
                },
            });
            const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            const titleGlyphs = shaped.flatMap((part) => part.glyphs).slice(0, title.length);
            const tabPosition = titleGlyphs.reduce((width, glyph) => width + glyph.width, 0);
            ctx.dataModel.getBody()!.paragraphs![0].paragraphStyle!.indentEnd = { v: 200 - tabPosition + (startsOutside ? 0.25 : -0.25) };
            const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            const lineText = lines.map((line) => line.divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.content).join('').trimEnd());
            expect(lineText).toEqual(wraps ? [title, '\t76'] : [content]);
        }
    );

    it.each([TabStopAlignment.START, TabStopAlignment.CENTER].flatMap((alignment) =>
        [0, 48, 100].flatMap((indentEnd) => [false, true].map((field) => ({ alignment, indentEnd, field })))
    ))('keeps a page label at an authored tab beyond the right indent ($alignment, $indentEnd, field: $field)', ({ alignment, indentEnd, field }) => {
        const content = `Heading\t${field ? '\u001F64\u001E' : '64'}`;
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 824, height: 1000 },
                marginLeft: 100,
                marginRight: 100,
            },
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    paragraphStyle: {
                        indentStart: { v: 96 },
                        hanging: { v: 48 },
                        indentEnd: { v: indentEnd },
                        snapToGrid: BooleanNumber.FALSE,
                        tabStops: [{ offset: 600, alignment }],
                    },
                }],
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines).toHaveLength(1);
        const divide = lines[0].divides[0];
        const numbers = divide.glyphGroup.filter((glyph) => glyph.content === '6' || glyph.content === '4');
        expect(numbers).toHaveLength(2);
        const start = divide.left + divide.paddingLeft + numbers[0].left;
        const last = numbers[numbers.length - 1];
        const end = divide.left + divide.paddingLeft + last.left + last.width;
        // Independent Word controls retain the 600px tab for every right indent.
        expect(alignment === TabStopAlignment.START ? start : (start + end) / 2).toBeCloseTo(600);
    });

    it.each([0, 48])('fits a centered long tab label against the column edge ($indentEnd)', (indentEnd) => {
        const content = 'Heading\tA long page label with several words';
        const { ctx, viewModel, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 824, height: 1000 },
                marginLeft: 100,
                marginRight: 100,
            },
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    paragraphStyle: {
                        indentEnd: { v: indentEnd },
                        snapToGrid: BooleanNumber.FALSE,
                        tabStops: [{ offset: 600, alignment: TabStopAlignment.CENTER }],
                    },
                }],
            },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines).toHaveLength(1);
        const divide = lines[0].divides[0];
        const visible = divide.glyphGroup.filter((glyph) => glyph.content.trim().length > 0);
        const last = visible[visible.length - 1];
        // Word shifts the centered label left when its right half would cross the column edge.
        expect(divide.left + divide.paddingLeft + last.left + last.width).toBeCloseTo(624);
    });

    it.each([undefined, HorizontalAlign.LEFT, HorizontalAlign.JUSTIFIED, HorizontalAlign.BOTH].flatMap((horizontalAlign) => [41, 62].map((width) => ({ horizontalAlign, width }))))('contracts terminal Western spaces only for justified alignment ($horizontalAlign/$width)', ({ horizontalAlign, width }) => {
        const content = 'aa bb cc';
        const { ctx, paragraphNode, viewModel, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, compatibilitySettings: { compatibilityMode: 15 }, pageSize: { width: width + 40, height: 600 } },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { horizontalAlign } }] },
        });
        const shaped = shaping(ctx, content, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        const justified = horizontalAlign === HorizontalAlign.JUSTIFIED || horizontalAlign === HorizontalAlign.BOTH;
        const terminalFits = justified && width === 62;
        expect(lines).toHaveLength(terminalFits ? 1 : 2);
        expect(lines[0].divides[0].glyphGroup.map((glyph) => glyph.content).join('').trimEnd()).toBe(terminalFits ? content : 'aa bb');
        if (justified) {
            const visibleGlyphs = lines[0].divides[0].glyphGroup.filter((glyph) => glyph.content.trim());
            const lastVisibleGlyph = visibleGlyphs[visibleGlyphs.length - 1];
            expect(lastVisibleGlyph.left + lastVisibleGlyph.width).toBeCloseTo(width);
            const spaces = lines[0].divides[0].glyphGroup.filter((glyph) => glyph.content === ' ');
            if (terminalFits) {
                for (const space of spaces) {
                    expect(space.width).toBeGreaterThanOrEqual(space.bBox.width * 0.75);
                    expect(space.width).toBeLessThan(space.bBox.width);
                }
            } else {
                const trailingSpace = lines[0].divides[0].glyphGroup[lines[0].divides[0].glyphGroup.length - 1];
                expect(trailingSpace.width).toBeCloseTo(trailingSpace.bBox.width);
            }
        } else {
            const spaces = lines[0].divides[0].glyphGroup.filter((glyph) => glyph.content === ' ');
            for (const space of spaces) {
                expect(space.width).toBeCloseTo(space.bBox.width);
            }
        }
    });

    it.each([11, 22].flatMap((fontSize) => [12, 24].flatMap((lineSpacing) => [0, 3].map((value) => ({ fontSize, lineSpacing, value })))))('uses Word line-unit spacing independently of font size and selected line spacing ($fontSize, $lineSpacing, $value)', ({ fontSize, lineSpacing, value }) => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('a', {
            documentStyle: { pageSize: { width: 300, height: 300 }, marginTop: 0, marginBottom: 0, paragraphLineGapDefault: 0 },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL);
        const glyph = createGlyph('a', 12);
        glyph.fontStyle!.originFontSize = fontSize * 4 / 3;
        const paragraphConfig: IParagraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: { lineSpacing, spacingRule: SpacingRule.EXACT, snapToGrid: BooleanNumber.FALSE, spaceBelow: { v: value, u: NumberUnitType.LINE, fallback: 16 } },
            skeHeaders: ctx.skeletonResourceReference.skeHeaders,
            skeFooters: ctx.skeletonResourceReference.skeFooters,
        };
        const result = layoutParagraph(ctx, [glyph], [curPage], sectionBreakConfig, paragraphConfig, true);
        expect(result[0].sections[0].columns[0].lines[0].spaceBelowApply).toBe(value === 0 ? 16 : 48);
    });

    it.each(wordInlineObjectControls.cases.flatMap((control) => [false, true].map((incremental) => ({
        ...control,
        incremental,
    }))))('matches Word inline picture baselines ($id, incremental=$incremental)', (control) => {
        const bed = createParagraphLayoutTestBed('AB', {
            body: {
                sectionBreaks: [{
                    sectionId: 'word-inline-object-section',
                    startIndex: 3,
                    linePitch: 20.8,
                    gridType: control.snapToGrid ? GridType.LINES : GridType.DEFAULT,
                }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                marginTop: 72,
            },
        });
        try {
            const policy = getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL);
            const font = wordInlineObjectControls.fonts.find((font) => font.family === control.fontFamily)!;
            const em = control.fontSize / 0.75;
            const text = createGlyph('Figure Caption', 80);
            text.fontStyle = {
                fontString: `normal normal ${control.fontSize}pt "${control.fontFamily}"`,
                fontCache: `${control.fontFamily}-${control.fontSize}`,
                fontFamily: control.fontFamily,
                fontSize: control.fontSize,
                originFontSize: control.fontSize,
            };
            text.bBox = applyFontMetricCompatibility(text.content, text.fontStyle, {
                ...text.bBox,
                ba: em * font.ascent / font.unitsPerEm,
                bd: em * font.descent / font.unitsPerEm,
                normalLineHeight: em * (font.hheaAscent - font.hheaDescent + font.hheaLineGap) / font.unitsPerEm,
            }, policy);
            const mark = { ...text, content: '\r', raw: '\r', width: 0, count: 1, streamType: DataStreamTreeTokenType.PARAGRAPH };
            const drawingId = 'word-inline-object';
            const picture = createGlyph(DataStreamTreeTokenType.CUSTOM_BLOCK, 96);
            picture.streamType = DataStreamTreeTokenType.CUSTOM_BLOCK;
            picture.drawingId = drawingId;
            picture.bBox = { ...picture.bBox, ba: 64, bd: 0 };
            expect(bed.sectionBreakConfig.linePitch).toBe(20.8);
            expect(bed.sectionBreakConfig.gridType).toBe(control.snapToGrid ? GridType.LINES : GridType.DEFAULT);
            const paragraphConfig = {
                paragraphIndex: bed.paragraphNode.endIndex,
                paragraphStyle: {
                    lineSpacing: control.lineSpacing,
                    spacingRule: SpacingRule.AUTO,
                    snapToGrid: control.snapToGrid ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                    spaceAbove: { v: 0 },
                    spaceBelow: { v: 0 },
                },
                documentCompatibilityPolicy: policy,
                useWordStyleLineHeight: true,
            } as IParagraphConfig;
            let pages = [bed.curPage];
            for (const glyphs of [[picture, mark], [{ ...picture, bBox: { ...picture.bBox } }, text, { ...mark }]]) {
                const groups = control.incremental ? glyphs.map((glyph) => [glyph]) : [glyphs];
                for (const [index, group] of groups.entries()) {
                    pages = layoutParagraph(bed.ctx, group, pages, bed.sectionBreakConfig, paragraphConfig, index === 0);
                }
            }
            const lines = pages[0].sections[0].columns[0].lines;
            expect(lines).toHaveLength(2);
            for (const [index, line] of lines.entries()) {
                const drawing = {
                    drawingId,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.INLINE,
                        docTransform: { size: { width: 96, height: 64 }, angle: 0 },
                    },
                } as IDocumentSkeletonDrawing;
                updateInlineDrawingPosition(line, new Map([[drawingId, drawing]]), '', undefined, undefined, policy);
                const actualPictureTop = pages[0].marginTop + drawing.aTop;
                expect(Math.abs(actualPictureTop - control.imageTops[index])).toBeLessThan(0.05);
            }
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([false, true].flatMap((incremental) => [false, true].map((withText) => ({ incremental, withText }))))('keeps minimum inline spacing independent of a large paragraph mark ($incremental/$withText)', ({ incremental, withText }) => {
        const bed = createParagraphLayoutTestBed('AB', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        try {
            const picture = createGlyph(DataStreamTreeTokenType.CUSTOM_BLOCK, 96);
            picture.streamType = DataStreamTreeTokenType.CUSTOM_BLOCK;
            picture.bBox = { ...picture.bBox, ba: withText ? 2 : 54, bd: 0 };
            const text = createGlyph('A', 8);
            text.bBox = { ...text.bBox, ba: 14, bd: 4, normalLineHeight: 20 };
            const mark = createGlyph('\r', 0);
            mark.streamType = DataStreamTreeTokenType.PARAGRAPH;
            mark.bBox = { ...mark.bBox, ba: 96, bd: 24, normalLineHeight: 120 };
            const glyphs = withText ? [picture, text, mark] : [picture, mark];
            const paragraphConfig = {
                paragraphIndex: bed.paragraphNode.endIndex,
                paragraphStyle: { spacingRule: SpacingRule.AT_LEAST, lineSpacing: 16, snapToGrid: BooleanNumber.FALSE },
                documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
                useWordStyleLineHeight: true,
            } as IParagraphConfig;
            let pages = [bed.curPage];
            for (const [index, group] of (incremental ? glyphs.map((glyph) => [glyph]) : [glyphs]).entries()) {
                pages = layoutParagraph(bed.ctx, group, pages, bed.sectionBreakConfig, paragraphConfig, index === 0);
            }
            const line = pages[0].sections[0].columns[0].lines[0];
            expect(line.contentHeight).toBe(withText ? 18 : 54);
            expect(line.contentHeight + line.paddingTop + line.paddingBottom).toBe(withText ? 20 : 54);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([11, 12, 12.5, 13, 20, 26].flatMap((size) =>
        [false, true].map((incremental) => ({ size, incremental }))))('fits a mixed-font Word list marker to document grid lines ($size/$incremental)', ({ size, incremental }) => {
        const bed = createParagraphLayoutTestBed('AB', {
            body: {
                sectionBreaks: [{ sectionId: 'marker-grid', startIndex: 3, linePitch: 20.8, gridType: GridType.LINES }],
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const text = createGlyph('A', 10);
        const em = 11 / 0.75;
        const height = em * 2136 / 2048;
        text.bBox = {
            ...text.bBox,
            ba: em * 1660 / 2048,
            bd: em * 476 / 2048,
            normalLineHeight: height * 1.3,
            lineLeading: height * 0.3,
        };
        const marker = createGlyph('1.', 15);
        marker.glyphType = GlyphType.LIST;
        marker.bBox = {
            ...marker.bBox,
            ba: size / 0.75 * 1854 / 2048,
            bd: size / 0.75 * 434 / 2048,
            normalLineHeight: size / 0.75 * 2356 / 2048,
        };
        const config: IParagraphConfig = {
            paragraphIndex: bed.paragraphNode.endIndex,
            paragraphStyle: { lineSpacing: 278 / 240, spacingRule: SpacingRule.AUTO, snapToGrid: BooleanNumber.TRUE },
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
            useWordStyleLineHeight: true,
            skeHeaders: bed.ctx.skeletonResourceReference.skeHeaders,
            skeFooters: bed.ctx.skeletonResourceReference.skeFooters,
        };
        try {
            let pages = [bed.curPage];
            for (const [index, group] of (incremental ? [[marker], [text]] : [[marker, text]]).entries()) {
                pages = layoutParagraph(bed.ctx, group, pages, bed.sectionBreakConfig, config, index === 0);
            }
            const line = pages[0].sections[0].columns[0].lines[0];
            expect(line.lineHeight).toBeCloseTo(size >= 12.5 ? 41.6 : 20.8 * 278 / 240, 4);
            expect(line.divides.flatMap((divide) => divide.glyphGroup)).toEqual([marker, text]);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([1, 278 / 240, 1.5].flatMap((spacing) =>
        [false, true].map((incremental) => ({ spacing, incremental }))))('retains natural font leading above a Word multiple-spaced baseline ($spacing/$incremental)', ({ spacing, incremental }) => {
        const bed = createParagraphLayoutTestBed('AB', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const em = 11 / 0.75;
        const ascent = em * 1660 / 2048;
        const descent = em * 476 / 2048;
        const leading = (ascent + descent) * 0.3;
        const glyphs = ['A', 'B'].map((content) => {
            const glyph = createGlyph(content, 10);
            glyph.bBox = {
                ...glyph.bBox,
                ba: ascent,
                bd: descent,
                lineLeading: leading,
                normalLineHeight: ascent + descent + leading,
            };
            return glyph;
        });
        const config: IParagraphConfig = {
            paragraphIndex: bed.paragraphNode.endIndex,
            paragraphStyle: { lineSpacing: spacing, spacingRule: SpacingRule.AUTO, snapToGrid: BooleanNumber.FALSE },
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
            useWordStyleLineHeight: true,
            skeHeaders: bed.ctx.skeletonResourceReference.skeHeaders,
            skeFooters: bed.ctx.skeletonResourceReference.skeFooters,
        };
        try {
            let pages = [bed.curPage];
            for (const [index, group] of (incremental ? glyphs.map((glyph) => [glyph]) : [glyphs]).entries()) {
                pages = layoutParagraph(bed.ctx, group, pages, bed.sectionBreakConfig, config, index === 0);
            }
            updateBlockIndex(pages, -1, config.documentCompatibilityPolicy);
            const line = pages[0].sections[0].columns[0].lines[0];
            expect(line.paddingTop + line.asc).toBeCloseTo(ascent + leading / 2, 6);
            expect(line.lineHeight).toBeCloseTo((ascent + descent + leading) * spacing, 6);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((flavor) =>
        [false, true].flatMap((incremental) => [false, true].flatMap((markerFirst) => [false, true]
            .map((smallMarker) => ({ flavor, incremental, markerFirst, smallMarker }))))))('keeps list marker height separate from text leading ($flavor/$incremental/$markerFirst/$smallMarker)', ({ flavor, incremental, markerFirst, smallMarker }) => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('AB', {
            documentStyle: { documentFlavor: flavor },
        });
        const text = createGlyph('A', 10);
        text.bBox = { ...text.bBox, ba: smallMarker ? 10 : 14, bd: 4, normalLineHeight: 18 };
        const marker = createGlyph('B', 10);
        marker.glyphType = GlyphType.LIST;
        marker.bBox = { ...marker.bBox, ba: smallMarker ? 8 : 18, bd: 4, normalLineHeight: smallMarker ? 12 : 22 };
        const glyphs = markerFirst ? [marker, text] : [text, marker];
        const paragraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: { lineSpacing: 1.5, spacingRule: SpacingRule.AUTO, snapToGrid: BooleanNumber.FALSE },
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(flavor),
            useWordStyleLineHeight: true,
        } as IParagraphConfig;
        let pages = [curPage];
        const groups = incremental ? glyphs.map((glyph) => [glyph]) : [glyphs];
        for (const [index, group] of groups.entries()) {
            pages = layoutParagraph(ctx, group, pages, sectionBreakConfig, paragraphConfig, index === 0);
        }
        const line = pages[0].sections[0].columns[0].lines[0];
        const expandedHeight = flavor === DocumentFlavor.TRADITIONAL ? 31 : 33;
        const expected = smallMarker ? 27 : expandedHeight;
        expect(line.contentHeight).toBe(smallMarker ? 14 : 22);
        expect(line.lineHeight).toBeCloseTo(expected);
        expect(line.divides.flatMap((divide) => divide.glyphGroup)).toEqual(glyphs);
        pages = layoutParagraph(ctx, [text], pages, sectionBreakConfig, paragraphConfig, true);
        expect(pages[0].sections[0].columns[0].lines[1].top).toBeCloseTo(expected);
    });

    it.each(wordGridFontBaselines.cases)('keeps Word font leading when fitting document-grid lines ($name)', (control) => {
        const metrics = getLineHeightMetrics(
            control.boundingBoxAscent + control.boundingBoxDescent,
            0,
            control.linePitch,
            GridType.LINES,
            control.lineSpacing,
            SpacingRule.AUTO,
            BooleanNumber.TRUE,
            true,
            true,
            control.normalLineHeight
        );
        const baseline = control.marginTop + metrics.paddingTop + control.boundingBoxAscent;

        expect(Math.abs(baseline - control.wordBaseline)).toBeLessThan(0.1);
    });

    it.each([false, true].flatMap((incremental) => [false, true].map((mixedSize) => ({ incremental, mixedSize }))))('keeps Word minimum leading above the text baseline ($incremental/$mixedSize)', ({ incremental, mixedSize }) => {
        const baselineDistances = [8, 10, 13, 20].map((minimum) => {
            const bed = createParagraphLayoutTestBed('AB', {
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            });
            const glyphs = ['A', 'B'].map((content, index) => {
                const glyph = createGlyph(content, 8);
                glyph.bBox = mixedSize && index === 1
                    ? { ...glyph.bBox, ba: 14, bd: 3, normalLineHeight: 18 }
                    : { ...glyph.bBox, ba: 9.5104166667, bd: 2.3125, normalLineHeight: 12.264 };
                return glyph;
            });
            const config: IParagraphConfig = {
                paragraphIndex: 2,
                paragraphStyle: {
                    spacingRule: SpacingRule.AT_LEAST,
                    lineSpacing: minimum * 4 / 3,
                    snapToGrid: BooleanNumber.FALSE,
                    spaceAbove: { v: 0 },
                    spaceBelow: { v: 0 },
                },
                documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL),
                useWordStyleLineHeight: true,
                skeHeaders: bed.ctx.skeletonResourceReference.skeHeaders,
                skeFooters: bed.ctx.skeletonResourceReference.skeFooters,
            };
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            try {
                const pages = layoutParagraph(bed.ctx, incremental ? glyphs.slice(0, 1) : glyphs, [bed.curPage], bed.sectionBreakConfig, config, true);
                if (incremental) {
                    layoutParagraph(bed.ctx, glyphs.slice(1), pages, bed.sectionBreakConfig, config, false);
                }
                const line = pages[0].sections[0].columns[0].lines[0];
                const ascent = Math.max(...glyphs.map((glyph) => glyph.bBox.ba));
                expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
                return line.lineHeight - line.marginTop - line.paddingTop - ascent;
            } finally {
                bed.viewModel.dispose();
            }
        });
        // Native Word keeps the last footer baseline at 49.704 pt for 8–20 pt minima.
        for (const distance of baselineDistances) {
            expect(distance).toBeCloseTo(baselineDistances[0], 6);
        }
    });

    it('keeps an empty top-bottom anchor before its picture without losing the paragraph height', () => {
        const anchorText = DataStreamTreeTokenType.CUSTOM_BLOCK;
        const content = `${anchorText}\rFollowing`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 300, height: 240 }, marginTop: 0, marginBottom: 0, textStyle: { ff: 'Arial', fs: 10 } },
            body: {
                paragraphs: [
                    { paragraphId: 'anchor', startIndex: 1, paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 18 } },
                    { paragraphId: 'following', startIndex: content.length },
                ],
                customBlocks: [{ startIndex: 0, blockId: 'logo' }],
            },
            drawings: { logo: {
                drawingId: 'logo',
                layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                behindDoc: BooleanNumber.FALSE,
                docTransform: {
                    size: { width: 100, height: 80 },
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 100 },
                    angle: 0,
                },
            } },
        });
        const source = JSON.stringify(bed.dataModel.getSnapshot());
        try {
            for (const node of bed.viewModel.getChildren()[0].children) {
                lineBreaking(bed.ctx, bed.viewModel, shaping(bed.ctx, node.content!, bed.viewModel, node, bed.sectionBreakConfig), bed.curPage, node, bed.sectionBreakConfig, null);
            }
            const lines = bed.curPage.sections[0].columns[0].lines;
            const anchor = lines.filter((line) => line.paragraphIndex === 1);
            expect(anchor[0].top).toBeCloseTo(0);
            expect(anchor.reduce((height, line) => height + line.lineHeight, 0)).toBeCloseTo(18);
            expect(lines.find((line) => line.paragraphIndex === content.length)?.top).toBeCloseTo(18);
            expect(bed.curPage.skeDrawings.get('logo')?.aTop).toBeCloseTo(100);
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(source);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([
        { mode: 11, after: 16, pictureTop: 60, expectedTop: 140 },
        { mode: 12, after: 16, pictureTop: 60, expectedTop: 140 },
        { mode: 14, after: 0, pictureTop: 60, expectedTop: 32 },
        { mode: 14, after: 16, pictureTop: 60, expectedTop: 140 },
        { mode: 15, after: 16, pictureTop: 60, expectedTop: 32 },
        { mode: 16, after: 16, pictureTop: 60, expectedTop: 32 },
        { mode: 14, after: 16, pictureTop: 80, expectedTop: 32 },
        { mode: 14, after: 32, pictureTop: 90, expectedTop: 32 },
    ])('matches Word legacy paragraph-after spacing around top-bottom pictures ($mode/$after/$pictureTop)', ({ mode, after, pictureTop, expectedTop }) => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}\r\rFollowing text`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, compatibilitySettings: { compatibilityMode: String(mode) }, pageSize: { width: 300, height: 240 }, marginTop: 0, marginBottom: 0, textStyle: { ff: 'Arial', fs: 10 } },
            body: {
                paragraphs: [1, 2, content.length].map((startIndex) => ({ startIndex, paragraphId: `p-${startIndex}`, paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 16, spaceAbove: { v: 0 }, spaceBelow: { v: startIndex === content.length ? after : 0 } } })),
                customBlocks: [{ startIndex: 0, blockId: 'logo' }],
            },
            drawings: { logo: {
                drawingId: 'logo',
                layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                docTransform: {
                    size: { width: 100, height: 80 },
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: pictureTop },
                    angle: 0,
                },
            } },
        });
        const source = JSON.stringify(bed.dataModel.getSnapshot());
        try {
            for (const node of bed.viewModel.getChildren()[0].children) {
                lineBreaking(bed.ctx, bed.viewModel, shaping(bed.ctx, node.content!, bed.viewModel, node, bed.sectionBreakConfig), bed.curPage, node, bed.sectionBreakConfig, null);
            }
            const lines = bed.curPage.sections[0].columns[0].lines;
            expect(lines.find((line) => line.paragraphIndex === content.length)?.top).toBeCloseTo(expectedTop);
            expect(lines.filter((line) => line.paragraphIndex === content.length)).toHaveLength(1);
            expect(lines.find((line) => line.paragraphIndex === 1)?.top).toBeCloseTo(0);
            expect(lines.find((line) => line.paragraphIndex === 2)?.top).toBeCloseTo(16);
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(source);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([undefined, HorizontalAlign.LEFT, HorizontalAlign.JUSTIFIED, HorizontalAlign.BOTH].flatMap((horizontalAlign) => [41, 62].map((width) => ({ horizontalAlign, width }))))('chooses the same Western word break before justification ($horizontalAlign/$width)', ({ horizontalAlign, width }) => {
        const content = 'aa bb cc';
        const { ctx, paragraphNode, viewModel, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: width + 40, height: 600 } },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { horizontalAlign } }] },
        });
        const shaped = shaping(ctx, content, viewModel, paragraphNode, sectionBreakConfig);
        const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
        lineAdjustment(pages, viewModel, paragraphNode, sectionBreakConfig);
        const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
        expect(lines).toHaveLength(2);
        expect(lines[0].divides[0].glyphGroup.map((glyph) => glyph.content).join('')).toBe('aa bb ');
        if (horizontalAlign === HorizontalAlign.JUSTIFIED || horizontalAlign === HorizontalAlign.BOTH) {
            const visibleGlyphs = lines[0].divides[0].glyphGroup.filter((glyph) => glyph.content.trim());
            const lastVisibleGlyph = visibleGlyphs[visibleGlyphs.length - 1];
            expect(lastVisibleGlyph.left + lastVisibleGlyph.width).toBeCloseTo(width);
            const trailingSpace = lines[0].divides[0].glyphGroup[lines[0].divides[0].glyphGroup.length - 1];
            expect(trailingSpace.width).toBeCloseTo(trailingSpace.bBox.width);
        } else {
            const spaces = lines[0].divides[0].glyphGroup.filter((glyph) => glyph.content === ' ');
            for (const space of spaces) {
                expect(space.width).toBeCloseTo(space.bBox.width);
            }
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((flavor) =>
        [false, true].flatMap((incremental) => [false, true].map((markerFirst) => ({ flavor, incremental, markerFirst })))))('keeps list marker height separate from text leading ($flavor/$incremental/$markerFirst)', ({ flavor, incremental, markerFirst }) => {
        const { ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed('AB', {
            documentStyle: { documentFlavor: flavor },
        });
        const text = createGlyph('A', 10);
        text.bBox = { ...text.bBox, ba: 14, bd: 4, normalLineHeight: 18 };
        const marker = createGlyph('B', 10);
        marker.glyphType = GlyphType.LIST;
        marker.bBox = { ...marker.bBox, ba: 18, bd: 4, normalLineHeight: 22 };
        const glyphs = markerFirst ? [marker, text] : [text, marker];
        const paragraphConfig = {
            paragraphIndex: paragraphNode.endIndex,
            paragraphStyle: { lineSpacing: 1.5, spacingRule: SpacingRule.AUTO, snapToGrid: BooleanNumber.FALSE },
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(flavor),
            useWordStyleLineHeight: true,
        } as IParagraphConfig;
        let pages = [curPage];
        const groups = incremental ? glyphs.map((glyph) => [glyph]) : [glyphs];
        for (const [index, group] of groups.entries()) {
            pages = layoutParagraph(ctx, group, pages, sectionBreakConfig, paragraphConfig, index === 0);
        }
        const line = pages[0].sections[0].columns[0].lines[0];
        const expected = flavor === DocumentFlavor.TRADITIONAL ? 31 : 33;
        expect(line.contentHeight).toBe(22);
        expect(line.lineHeight).toBeCloseTo(expected);
        expect(line.divides.flatMap((divide) => divide.glyphGroup)).toEqual(glyphs);
        pages = layoutParagraph(ctx, [text], pages, sectionBreakConfig, paragraphConfig, true);
        expect(pages[0].sections[0].columns[0].lines[1].top).toBeCloseTo(expected);
    });

    it.each([
        { flavor: DocumentFlavor.MODERN, align: AlignTypeH.INSIDE },
        { flavor: DocumentFlavor.MODERN, align: AlignTypeH.OUTSIDE },
        { flavor: DocumentFlavor.MODERN, align: AlignTypeH.LEFT },
        { flavor: DocumentFlavor.TRADITIONAL, align: AlignTypeH.INSIDE },
        { flavor: DocumentFlavor.TRADITIONAL, align: AlignTypeH.OUTSIDE },
        { flavor: DocumentFlavor.TRADITIONAL, align: AlignTypeH.LEFT },
    ])('places MARGIN $align tight-wrapped drawings at content x=0 with text wrap clearance ($flavor)', ({ flavor, align }) => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}Hello wrapped text`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: flavor,
                pageSize: { width: 794, height: 1123 },
                marginLeft: 120,
                marginRight: 60,
                marginTop: 96,
                marginBottom: 96,
            },
            body: {
                sectionBreaks: [{
                    startIndex: content.length + 1,
                    marginLeft: 120,
                    marginRight: 60,
                    marginTop: 96,
                    marginBottom: 96,
                }],
                customBlocks: [{ startIndex: 0, blockId: 'pic' }],
            },
            drawings: {
                pic: {
                    drawingId: 'pic',
                    layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                    wrapText: WrapTextType.BOTH_SIDES,
                    distL: 12,
                    distR: 12,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        size: { width: 54, height: 56 },
                        positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, align },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        try {
            const pages = lineBreaking(
                bed.ctx,
                bed.viewModel,
                shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig),
                bed.curPage,
                bed.paragraphNode,
                bed.sectionBreakConfig,
                null
            );
            const drawing = pages[0].skeDrawings.get('pic')!;
            expect(drawing.aLeft).toBeCloseTo(0);
            expect(pages[0].marginLeft + drawing.aLeft).toBeCloseTo(120);
            const firstTextLine = pages[0].sections[0].columns[0].lines.find((line) =>
                line.divides.some((divide) => divide.glyphGroup.some((glyph) => glyph.content === 'H'))
            )!;
            const textDivide = firstTextLine.divides.find((divide) =>
                divide.glyphGroup.some((glyph) => glyph.content === 'H')
            )!;
            expect(textDivide.left).toBeCloseTo(66);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('anchors multiple paragraph-relative top-bottom drawings in the same paragraph to the same paragraph origin', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}first ${DataStreamTreeTokenType.CUSTOM_BLOCK}second`;
        const makeDrawing = (drawingId: string, left: number) => ({
            drawingId,
            layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
            behindDoc: BooleanNumber.FALSE,
            distL: 0,
            distR: 0,
            distT: 0,
            distB: 0,
            docTransform: {
                size: { width: 32, height: 33 },
                positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: left },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 32.224 },
                angle: 0,
            },
        });
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 400, height: 800 },
                marginLeft: 0,
                marginRight: 0,
                marginTop: 0,
                marginBottom: 0,
            },
            body: {
                paragraphs: [{ startIndex: content.length, paragraphId: 'p0' }],
                customBlocks: [
                    { startIndex: 0, blockId: 'icon-77' },
                    { startIndex: 7, blockId: 'icon-80' },
                ],
            },
            drawings: {
                'icon-77': makeDrawing('icon-77', 20),
                'icon-80': makeDrawing('icon-80', 180),
            },
        });
        const skeleton = bed.injector.get(DocumentSkeleton);
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const first = page.skeDrawings.get('icon-77')!;
            const second = page.skeDrawings.get('icon-80')!;
            expect(first.aTop).toBeCloseTo(32.224, 2);
            expect(second.aTop).toBeCloseTo(first.aTop, 2);
        } finally {
            bed.injector.dispose();
        }
    });

    it('anchors a later-line top-bottom drawing to its un-pushed traditional paragraph origin without overlapping paragraph text', () => {
        const runScenario = (p1Height: number, p2Height: number, includeTail: boolean) => {
            const p1 = `${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
            const p2Prefix = 'word '.repeat(24);
            const p2 = `${p2Prefix}${DataStreamTreeTokenType.CUSTOM_BLOCK}${includeTail ? 'tail' : ''}`;
            const content = `${p1}\r${p2}`;
            const p2DrawingIndex = p1.length + 1 + p2Prefix.length;
            const makeTopBottom = (drawingId: string, height: number) => ({
                drawingId,
                layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                behindDoc: BooleanNumber.FALSE,
                distL: 0,
                distR: 0,
                distT: 0,
                distB: 0,
                docTransform: {
                    size: { width: 180, height },
                    positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    angle: 0,
                },
            });
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 200, height: 800 },
                    marginLeft: 0,
                    marginRight: 0,
                    marginTop: 0,
                    marginBottom: 0,
                },
                body: {
                    paragraphs: [
                        { startIndex: p1.length, paragraphId: 'p0', paragraphStyle: { lineSpacing: 20, spacingRule: SpacingRule.EXACT, snapToGrid: BooleanNumber.FALSE } },
                        { startIndex: content.length, paragraphId: 'p1', paragraphStyle: { lineSpacing: 20, spacingRule: SpacingRule.EXACT, snapToGrid: BooleanNumber.FALSE } },
                    ],
                    customBlocks: [
                        { startIndex: 0, blockId: 'p1-drawing' },
                        { startIndex: p2DrawingIndex, blockId: 'p2-drawing' },
                    ],
                },
                drawings: {
                    'p1-drawing': makeTopBottom('p1-drawing', p1Height),
                    'p2-drawing': makeTopBottom('p2-drawing', p2Height),
                },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                skeleton.calculate();
                const page = skeleton.getSkeletonData()!.pages[0];
                const p2Lines = page.sections[0].columns[0].lines.filter((line) => line.paragraphIndex === content.length);
                const visibleP2Lines = p2Lines.filter((line) =>
                    line.divides.some((divide) => divide.glyphGroup.some((glyph) => glyph.content.trim().length > 0))
                );
                const p2Drawing = page.skeDrawings.get('p2-drawing')!;
                expect(p2Drawing).toBeDefined();
                expect(visibleP2Lines.length).toBeGreaterThan(0);
                // Every visible text line in p2 must sit strictly outside p2-drawing's vertical wrap span.
                for (const line of visibleP2Lines) {
                    const lineBottom = line.top + line.lineHeight;
                    const drawingBottom = p2Drawing.aTop + p2Drawing.height;
                    expect(
                        lineBottom <= p2Drawing.aTop || line.top >= drawingBottom,
                        `line [${line.top}, ${lineBottom}) overlaps drawing [${p2Drawing.aTop}, ${drawingBottom}) (includeTail=${includeTail})`
                    ).toBe(true);
                }
                return {
                    aTop: p2Drawing.aTop,
                    firstVisibleLineTop: visibleP2Lines[0].top,
                    drawingBottom: p2Drawing.aTop + p2Drawing.height,
                };
            } finally {
                bed.injector.dispose();
            }
        };

        const withoutTail = runScenario(100, 40, false);
        const withTail = runScenario(100, 40, true);
        const tallerOwnDrawing = runScenario(100, 80, false);
        const tallerPreviousDrawing = runScenario(150, 40, false);

        expect(withoutTail.aTop).toBeCloseTo(120, 2);
        expect(withoutTail.firstVisibleLineTop).toBeGreaterThanOrEqual(withoutTail.drawingBottom);
        expect(withTail.aTop).toBeCloseTo(120, 2);
        // Changing the paragraph's own drawing height must not shift its paragraph anchor origin.
        expect(tallerOwnDrawing.aTop).toBeCloseTo(withoutTail.aTop, 2);
        expect(tallerOwnDrawing.firstVisibleLineTop).toBeGreaterThanOrEqual(tallerOwnDrawing.drawingBottom);
        // Changing an external upstream obstacle moves the paragraph anchor origin accordingly.
        expect(tallerPreviousDrawing.aTop).toBeCloseTo(170, 2);
    });

    it('anchors a wrapped traditional paragraph top-bottom drawing to the first line in its destination column', () => {
        const col1Text = 'First col';
        const colBreakIndex = col1Text.length;
        const prefix = `${col1Text}${DataStreamTreeTokenType.COLUMN_BREAK}${'word '.repeat(24)}`;
        const content = `${prefix}${DataStreamTreeTokenType.CUSTOM_BLOCK}tail`;
        const drawingIndex = prefix.length;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginLeft: 10,
                marginRight: 10,
                marginTop: 10,
                marginBottom: 10,
            },
            body: {
                paragraphs: [{ startIndex: content.length, paragraphId: 'p0' }],
                customRanges: [{
                    startIndex: colBreakIndex,
                    endIndex: colBreakIndex,
                    rangeId: 'col-break-range',
                    rangeType: 5,
                    wholeEntity: true,
                    properties: { breakType: 'column' },
                }],
                sectionBreaks: [{
                    sectionId: 'two-col',
                    startIndex: content.length + 1,
                    columnProperties: [
                        { width: 140, paddingEnd: 20 },
                        { width: 140, paddingEnd: 0 },
                    ],
                }],
                customBlocks: [{ startIndex: drawingIndex, blockId: 'col2-drawing' }],
            },
            drawings: {
                'col2-drawing': {
                    drawingId: 'col2-drawing',
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    behindDoc: BooleanNumber.FALSE,
                    distL: 0,
                    distR: 0,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        size: { width: 120, height: 20 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        const skeleton = bed.injector.get(DocumentSkeleton);
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const firstColumn = page.sections[0].columns[0];
            const secondColumn = page.sections[0].columns[1];
            expect(firstColumn.lines.length).toBeGreaterThan(0);
            expect(secondColumn).toBeDefined();
            const secondColLines = secondColumn.lines.filter((line) => line.paragraphIndex === content.length);
            expect(secondColLines.length).toBeGreaterThan(1);
            const firstColText = firstColumn.lines
                .flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)))
                .join('');
            const secondColGlyphs = secondColLines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup));
            const secondColText = secondColGlyphs.map((glyph) => glyph.content).join('');
            expect(firstColText).toContain('First col');
            expect((secondColText.match(/word /g) ?? []).length).toBe(24);
            expect(secondColText).toContain('tail');
            expect(secondColGlyphs.filter((glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK)).toHaveLength(1);
            expect(page.skeDrawings.size).toBe(1);
            const drawing = page.skeDrawings.get('col2-drawing')!;
            expect(drawing).toBeDefined();
            expect(drawing.aTop).toBeCloseTo(0, 2);
            expect(secondColLines[0].top).toBeGreaterThanOrEqual(drawing.aTop + drawing.height);
            for (const line of secondColLines) {
                expect(line.top + line.lineHeight <= drawing.aTop || line.top >= drawing.aTop + drawing.height).toBe(true);
            }
        } finally {
            bed.injector.dispose();
        }
    });

    it('preserves full text, unique drawing, and non-overlapping wrap across two-column overflow heights in sync and incremental layout', () => {
        const runCase = (
            pageHeight: number,
            anchor: 'late' | 'fixedA' | 'fixedB',
            includeEnd: boolean,
            mode: 'sync' | 'incremental'
        ) => {
            const prefix = 'word '.repeat(24);
            const content = `${prefix}${DataStreamTreeTokenType.CUSTOM_BLOCK}${includeEnd ? 'END' : ''}`;
            const drawingIndex = prefix.length;
            const positionH = anchor === 'late'
                ? { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 }
                : { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: anchor === 'fixedA' ? 0 : 220 };
            const positionV = anchor === 'late'
                ? { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 }
                : { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 };
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 420, height: pageHeight },
                    marginLeft: 0,
                    marginRight: 0,
                    marginTop: 0,
                    marginBottom: 0,
                },
                body: {
                    paragraphs: [{
                        startIndex: content.length,
                        paragraphId: 'p0',
                        paragraphStyle: {
                            lineSpacing: 20,
                            spacingRule: SpacingRule.EXACT,
                            snapToGrid: BooleanNumber.FALSE,
                        },
                    }],
                    sectionBreaks: [{
                        sectionId: 'two-col',
                        startIndex: content.length + 1,
                        columnProperties: [
                            { width: 200, paddingEnd: 20 },
                            { width: 200, paddingEnd: 0 },
                        ],
                    }],
                    customBlocks: [{ startIndex: drawingIndex, blockId: 'float-1' }],
                },
                drawings: {
                    'float-1': {
                        drawingId: 'float-1',
                        layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                        behindDoc: BooleanNumber.FALSE,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        docTransform: {
                            size: { width: 180, height: 40 },
                            positionH,
                            positionV,
                            angle: 0,
                        },
                    },
                },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 1_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const pages = skeleton.getSkeletonData()!.pages;
                const allLines = pages.flatMap((page) =>
                    page.sections.flatMap((section) =>
                        section.columns.flatMap((column) =>
                            column.lines.map((line) => ({ page, section, column, line }))
                        )
                    )
                );
                const allGlyphs = allLines.flatMap(({ line }) => line.divides.flatMap((divide) => divide.glyphGroup));
                const text = allGlyphs.map((glyph) => glyph.content).join('');
                const wordCount = (text.match(/word /g) ?? []).length;
                const markerCount = allGlyphs.filter((glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK).length;
                const drawings = pages.flatMap((page) => [...page.skeDrawings.values()].map((drawing) => ({ page, drawing })));
                let overlappingLines = 0;
                for (const { page, section, column, line } of allLines) {
                    const hasVisibleText = line.divides.some((divide) =>
                        divide.glyphGroup.some((glyph) => glyph.content.trim().length > 0 && glyph.content !== DataStreamTreeTokenType.CUSTOM_BLOCK)
                    );
                    if (!hasVisibleText) {
                        continue;
                    }
                    const lineTop = section.top + line.top;
                    const lineBottom = lineTop + line.lineHeight;
                    const colLeft = column.left;
                    const colRight = colLeft + column.width;
                    for (const drawing of page.skeDrawings.values()) {
                        const horizOverlap = drawing.aLeft < colRight && drawing.aLeft + drawing.width > colLeft;
                        const vertOverlap = drawing.aTop < lineBottom && drawing.aTop + drawing.height > lineTop;
                        if (horizOverlap && vertOverlap) {
                            overlappingLines++;
                        }
                    }
                }
                return {
                    pages: pages.length,
                    lines: allLines.length,
                    wordCount,
                    markerCount,
                    hasEnd: includeEnd ? text.includes('END') : true,
                    drawingCount: drawings.length,
                    drawings: drawings.map(({ page, drawing }) => `p${page.pageNumber}:${drawing.aLeft}/${drawing.aTop}`),
                    overlappingLines,
                };
            } finally {
                bed.injector.dispose();
            }
        };

        const failures: string[] = [];
        for (const height of [99, 100, 101, 119, 120, 121, 139, 140, 160]) {
            for (const anchor of ['late', 'fixedA', 'fixedB'] as const) {
                for (const includeEnd of [false, true]) {
                    for (const mode of ['sync', 'incremental'] as const) {
                        const result = runCase(height, anchor, includeEnd, mode);
                        if (
                            result.wordCount !== 24
                            || result.markerCount !== 1
                            || !result.hasEnd
                            || result.drawingCount !== 1
                            || result.overlappingLines !== 0
                        ) {
                            failures.push(`h=${height} ${anchor} end=${includeEnd} ${mode}: ${JSON.stringify(result)}`);
                        }
                    }
                }
            }
        }
        expect(failures).toEqual([]);
    });

    it('preserves full text, unique drawing, and non-overlapping wrap across cross-page two-column reflows in sync and incremental layout', () => {
        const runCrossPageCase = (
            pageHeight: number,
            wordTotal: number,
            mode: 'sync' | 'incremental',
            leadingParagraphText?: string
        ) => {
            const leadingPrefix = leadingParagraphText ? `${leadingParagraphText}\r` : '';
            const prefix = 'word '.repeat(wordTotal);
            const content = `${leadingPrefix}${prefix}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
            const drawingIndex = leadingPrefix.length + prefix.length;
            const paragraphs = leadingParagraphText
                ? [
                    {
                        startIndex: leadingParagraphText.length,
                        paragraphId: 'p-leading',
                        paragraphStyle: {
                            lineSpacing: 20,
                            spacingRule: SpacingRule.EXACT,
                            snapToGrid: BooleanNumber.FALSE,
                        },
                    },
                    {
                        startIndex: content.length,
                        paragraphId: 'p0',
                        paragraphStyle: {
                            lineSpacing: 20,
                            spacingRule: SpacingRule.EXACT,
                            snapToGrid: BooleanNumber.FALSE,
                        },
                    },
                ]
                : [{
                    startIndex: content.length,
                    paragraphId: 'p0',
                    paragraphStyle: {
                        lineSpacing: 20,
                        spacingRule: SpacingRule.EXACT,
                        snapToGrid: BooleanNumber.FALSE,
                    },
                }];
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 420, height: pageHeight },
                    marginLeft: 0,
                    marginRight: 0,
                    marginTop: 0,
                    marginBottom: 0,
                },
                body: {
                    paragraphs,
                    sectionBreaks: [{
                        sectionId: 'two-col-cross-page',
                        startIndex: content.length + 1,
                        columnProperties: [
                            { width: 200, paddingEnd: 20 },
                            { width: 200, paddingEnd: 0 },
                        ],
                    }],
                    customBlocks: [{ startIndex: drawingIndex, blockId: 'float-1' }],
                },
                drawings: {
                    'float-1': {
                        drawingId: 'float-1',
                        layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                        behindDoc: BooleanNumber.FALSE,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        docTransform: {
                            size: { width: 180, height: 40 },
                            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                            angle: 0,
                        },
                    },
                },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 2_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const pages = skeleton.getSkeletonData()!.pages;
                const allLines = pages.flatMap((page) =>
                    page.sections.flatMap((section) =>
                        section.columns.flatMap((column) =>
                            column.lines.map((line) => ({ page, section, column, line }))
                        )
                    )
                );
                const allGlyphs = allLines.flatMap(({ line }) => line.divides.flatMap((divide) => divide.glyphGroup));
                const text = allGlyphs.map((glyph) => glyph.content).join('');
                const wordCount = (text.match(/word /g) ?? []).length;
                const markerCount = allGlyphs.filter((glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK).length;
                const anchorPages = allLines.flatMap(({ page, column, line }) =>
                    line.divides.flatMap((divide) =>
                        divide.glyphGroup
                            .filter((glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.drawingId != null)
                            .map((glyph) => `${glyph.drawingId}@p${page.pageNumber}@x${column.left}`)
                    )
                );
                const drawings = pages.flatMap((page) => [...page.skeDrawings.values()].map((drawing) => ({ page, drawing })));
                const drawingPages = drawings.map(({ page, drawing }) => `${drawing.drawingId}@p${page.pageNumber}@x${drawing.aLeft}`);
                const lastPage = pages[pages.length - 1];
                const lastPageText = lastPage.sections
                    .flatMap((section) => section.columns.flatMap((column) => column.lines))
                    .flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup))
                    .map((glyph) => glyph.content)
                    .join('');
                const lastPageHasVisibleText = (lastPageText.match(/word /g) ?? []).length > 0;
                const lastPageHasDrawing = lastPage.skeDrawings.size > 0;
                let overlappingLines = 0;
                for (const { page, section, column, line } of allLines) {
                    const hasVisibleText = line.divides.some((divide) =>
                        divide.glyphGroup.some((glyph) => glyph.content.trim().length > 0 && glyph.content !== DataStreamTreeTokenType.CUSTOM_BLOCK)
                    );
                    if (!hasVisibleText) {
                        continue;
                    }
                    const lineTop = section.top + line.top;
                    const lineBottom = lineTop + line.lineHeight;
                    const colLeft = column.left;
                    const colRight = colLeft + column.width;
                    for (const drawing of page.skeDrawings.values()) {
                        const horizOverlap = drawing.aLeft < colRight && drawing.aLeft + drawing.width > colLeft;
                        const vertOverlap = drawing.aTop < lineBottom && drawing.aTop + drawing.height > lineTop;
                        if (horizOverlap && vertOverlap) {
                            overlappingLines++;
                        }
                    }
                }
                return {
                    pages: pages.length,
                    lines: allLines.length,
                    wordCount,
                    hasLeading: leadingParagraphText ? text.startsWith(leadingParagraphText) : true,
                    markerCount,
                    drawingCount: drawings.length,
                    anchorPages: anchorPages.sort().join(','),
                    drawingPages: drawingPages.sort().join(','),
                    blankTrailingPage: !lastPageHasVisibleText && !lastPageHasDrawing,
                    drawings: drawings.map(({ page, drawing }) => `p${page.pageNumber}:${drawing.aLeft}/${drawing.aTop}`),
                    overlappingLines,
                };
            } finally {
                bed.injector.dispose();
            }
        };

        const cases: Array<[number, number]> = [
            // Cross-page p1 <-> p2 oscillation boundaries (including 799/389 provisional-anchor edge)
            [99, 26],
            [100, 38],
            [100, 39],
            [100, 40],
            [101, 39],
            [119, 39],
            [120, 49],
            [139, 49],
            [140, 59],
            [160, 69],
            [400, 189],
            [600, 289],
            [799, 389],
            [800, 389],
            [801, 389],
            // Cross-page continuation-page top overlap cases
            [80, 41],
            [80, 44],
            [100, 51],
            [100, 54],
            [100, 56],
            [100, 59],
            [120, 61],
            [120, 64],
            [120, 66],
            [120, 69],
            [120, 74],
            [140, 71],
            [140, 74],
            [140, 76],
            [140, 79],
            [140, 84],
            [160, 81],
            [160, 84],
            [160, 86],
            [160, 89],
            [160, 94],
            [400, 201],
            [400, 204],
            [400, 206],
            [400, 209],
            [400, 214],
            [800, 401],
            [800, 404],
            [800, 406],
            [800, 409],
            [800, 414],
        ];
        const failures: string[] = [];
        for (const [height, words] of cases) {
            const syncResult = runCrossPageCase(height, words, 'sync');
            const incResult = runCrossPageCase(height, words, 'incremental');
            for (const [mode, result] of [['sync', syncResult], ['incremental', incResult]] as const) {
                if (
                    result.wordCount !== words
                    || result.markerCount !== 1
                    || result.drawingCount !== 1
                    || result.anchorPages !== result.drawingPages
                    || result.blankTrailingPage
                    || result.overlappingLines !== 0
                ) {
                    failures.push(`h=${height} w=${words} ${mode}: ${JSON.stringify(result)}`);
                }
            }
            if (
                syncResult.pages !== incResult.pages
                || syncResult.lines !== incResult.lines
                || syncResult.drawings.join(',') !== incResult.drawings.join(',')
            ) {
                failures.push(`h=${height} w=${words} mismatch sync=${JSON.stringify(syncResult)} inc=${JSON.stringify(incResult)}`);
            }
        }
        // Multi-paragraph case: preceding paragraph stays on p1 without zombie-page page-break side effects.
        const multiSync = runCrossPageCase(100, 34, 'sync', 'lead');
        const multiInc = runCrossPageCase(100, 34, 'incremental', 'lead');
        for (const [mode, result] of [['sync', multiSync], ['incremental', multiInc]] as const) {
            if (
                !result.hasLeading
                || result.wordCount !== 34
                || result.markerCount !== 1
                || result.drawingCount !== 1
                || result.anchorPages !== result.drawingPages
                || result.blankTrailingPage
                || result.overlappingLines !== 0
                || result.pages > 2
            ) {
                failures.push(`multi ${mode}: ${JSON.stringify(result)}`);
            }
        }
        expect(failures).toEqual([]);
    });

    it('keeps each float with its anchor across two-paragraph two-float reflows and never stalls on an empty first page', () => {
        const runTwoFloatDoc = (mode: 'sync' | 'incremental') => {
            const p0 = `${'word '.repeat(4)}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
            const p1 = `${'word '.repeat(19)}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
            const content = `${p0}\r${p1}`;
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 420, height: 100 },
                    marginLeft: 0,
                    marginRight: 0,
                    marginTop: 0,
                    marginBottom: 0,
                },
                body: {
                    paragraphs: [
                        {
                            startIndex: p0.length,
                            paragraphId: 'p0',
                            paragraphStyle: {
                                lineSpacing: 20,
                                spacingRule: SpacingRule.EXACT,
                                snapToGrid: BooleanNumber.FALSE,
                            },
                        },
                        {
                            startIndex: content.length,
                            paragraphId: 'p1',
                            paragraphStyle: {
                                lineSpacing: 20,
                                spacingRule: SpacingRule.EXACT,
                                snapToGrid: BooleanNumber.FALSE,
                            },
                        },
                    ],
                    sectionBreaks: [{
                        sectionId: 'two-col-two-float',
                        startIndex: content.length + 1,
                        columnProperties: [
                            { width: 200, paddingEnd: 20 },
                            { width: 200, paddingEnd: 0 },
                        ],
                    }],
                    customBlocks: [
                        { startIndex: 'word '.repeat(4).length, blockId: 'float-1' },
                        { startIndex: p0.length + 1 + 'word '.repeat(19).length, blockId: 'float-2' },
                    ],
                },
                drawings: {
                    'float-1': {
                        drawingId: 'float-1',
                        layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                        behindDoc: BooleanNumber.FALSE,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        docTransform: {
                            size: { width: 180, height: 40 },
                            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                            angle: 0,
                        },
                    },
                    'float-2': {
                        drawingId: 'float-2',
                        layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                        behindDoc: BooleanNumber.FALSE,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        docTransform: {
                            size: { width: 180, height: 40 },
                            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                            angle: 0,
                        },
                    },
                },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 2_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const pages = skeleton.getSkeletonData()!.pages;
                const allLines = pages.flatMap((page) =>
                    page.sections.flatMap((section) =>
                        section.columns.flatMap((column) =>
                            column.lines.map((line) => ({ page, section, column, line }))
                        )
                    )
                );
                const text = allLines
                    .flatMap(({ line }) => line.divides.flatMap((divide) => divide.glyphGroup))
                    .map((glyph) => glyph.content)
                    .join('');
                const anchorPages = allLines
                    .flatMap(({ page, column, line }) =>
                        line.divides.flatMap((divide) =>
                            divide.glyphGroup
                                .filter((glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.drawingId != null)
                                .map((glyph) => `${glyph.drawingId}@p${page.pageNumber}@x${column.left}`)
                        )
                    )
                    .sort();
                const drawingPages = pages
                    .flatMap((page) => [...page.skeDrawings.values()].map((drawing) => `${drawing.drawingId}@p${page.pageNumber}@x${drawing.aLeft}`))
                    .sort();
                let overlappingLines = 0;
                for (const { page, section, column, line } of allLines) {
                    const hasVisibleText = line.divides.some((divide) =>
                        divide.glyphGroup.some((glyph) => glyph.content.trim().length > 0 && glyph.content !== DataStreamTreeTokenType.CUSTOM_BLOCK)
                    );
                    if (!hasVisibleText) {
                        continue;
                    }
                    const lineTop = section.top + line.top;
                    const lineBottom = lineTop + line.lineHeight;
                    const colLeft = column.left;
                    const colRight = colLeft + column.width;
                    for (const drawing of page.skeDrawings.values()) {
                        if (
                            drawing.aLeft < colRight
                            && drawing.aLeft + drawing.width > colLeft
                            && drawing.aTop < lineBottom
                            && drawing.aTop + drawing.height > lineTop
                        ) {
                            overlappingLines++;
                        }
                    }
                }
                return {
                    pages: pages.length,
                    wordCount: (text.match(/word /g) ?? []).length,
                    anchorPages,
                    drawingPages,
                    overlappingLines,
                };
            } finally {
                bed.injector.dispose();
            }
        };

        const syncTwoFloat = runTwoFloatDoc('sync');
        const incTwoFloat = runTwoFloatDoc('incremental');
        for (const result of [syncTwoFloat, incTwoFloat]) {
            expect(result.wordCount).toBe(23);
            expect(result.anchorPages).toEqual(result.drawingPages);
            expect(result.drawingPages).toHaveLength(2);
            expect(result.overlappingLines).toBe(0);
        }
        expect(incTwoFloat).toEqual(syncTwoFloat);

        // Empty-page fFirstOnPage guard: an oversized float anchored at the start of an empty page
        // must still place on Page 1 without breaking into leading blank pages.
        const emptyPageContent = `${DataStreamTreeTokenType.CUSTOM_BLOCK}start`;
        const emptyPageBed = createParagraphLayoutTestBed(emptyPageContent, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 200, height: 60 },
                marginLeft: 0,
                marginRight: 0,
                marginTop: 0,
                marginBottom: 0,
            },
            body: {
                paragraphs: [{
                    startIndex: emptyPageContent.length,
                    paragraphId: 'p0',
                    paragraphStyle: {
                        lineSpacing: 20,
                        spacingRule: SpacingRule.EXACT,
                        snapToGrid: BooleanNumber.FALSE,
                    },
                }],
                customBlocks: [{ startIndex: 0, blockId: 'tall-float' }],
            },
            drawings: {
                'tall-float': {
                    drawingId: 'tall-float',
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    behindDoc: BooleanNumber.FALSE,
                    distL: 0,
                    distR: 0,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        size: { width: 180, height: 120 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        const emptyPageSkeleton = emptyPageBed.injector.get(DocumentSkeleton);
        try {
            emptyPageSkeleton.calculate();
            const pages = emptyPageSkeleton.getSkeletonData()!.pages;
            const firstPageText = pages[0].sections
                .flatMap((section) => section.columns.flatMap((column) => column.lines))
                .flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup))
                .map((glyph) => glyph.content)
                .join('');
            expect(pages).toHaveLength(1);
            expect(firstPageText).toContain('start');
            expect(pages[0].skeDrawings.has('tall-float')).toBe(true);
        } finally {
            emptyPageBed.injector.dispose();
        }
    });

    it('keeps COLUMN zero-offset floats in the same column as their anchors across multi-paragraph same-page column breaks', () => {
        const runMultiFloatMatrixCase = (
            pageHeight: number,
            wordsPerParagraph: readonly number[],
            drawingHeight: number,
            mode: 'sync' | 'incremental'
        ) => {
            const chunks: string[] = [];
            const paragraphs: Array<{
                startIndex: number;
                paragraphId: string;
                paragraphStyle: {
                    lineSpacing: number;
                    spacingRule: SpacingRule;
                    snapToGrid: BooleanNumber;
                };
            }> = [];
            const customBlocks: Array<{ startIndex: number; blockId: string }> = [];
            const drawingEntries = wordsPerParagraph.map((_, i) => {
                const blockId = `float-${i + 1}`;
                return [blockId, {
                    drawingId: blockId,
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    behindDoc: BooleanNumber.FALSE,
                    distL: 0,
                    distR: 0,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        size: { width: 180, height: drawingHeight },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                }] as const;
            });
            const drawings = Object.fromEntries(drawingEntries);
            let offset = 0;

            for (let i = 0; i < wordsPerParagraph.length; i++) {
                const words = 'word '.repeat(wordsPerParagraph[i]);
                const blockId = `float-${i + 1}`;
                const paraText = `${words}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
                customBlocks.push({ startIndex: offset + words.length, blockId });
                paragraphs.push({
                    startIndex: offset + paraText.length,
                    paragraphId: `p${i}`,
                    paragraphStyle: {
                        lineSpacing: 20,
                        spacingRule: SpacingRule.EXACT,
                        snapToGrid: BooleanNumber.FALSE,
                    },
                });
                chunks.push(paraText);
                offset += paraText.length + 1;
            }

            const content = chunks.join('\r');
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 420, height: pageHeight },
                    marginLeft: 0,
                    marginRight: 0,
                    marginTop: 0,
                    marginBottom: 0,
                },
                body: {
                    paragraphs,
                    sectionBreaks: [{
                        sectionId: 'two-col-multi-float',
                        startIndex: content.length + 1,
                        columnProperties: [
                            { width: 200, paddingEnd: 20 },
                            { width: 200, paddingEnd: 0 },
                        ],
                    }],
                    customBlocks,
                },
                drawings,
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 4_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const pages = skeleton.getSkeletonData()!.pages;
                const allLines = pages.flatMap((page) =>
                    page.sections.flatMap((section) =>
                        section.columns.flatMap((column) =>
                            column.lines.map((line) => ({ page, section, column, line }))
                        )
                    )
                );
                const text = allLines
                    .flatMap(({ line }) => line.divides.flatMap((divide) => divide.glyphGroup))
                    .map((glyph) => glyph.content)
                    .join('');
                const anchorLocations = allLines
                    .flatMap(({ page, column, line }) =>
                        line.divides.flatMap((divide) =>
                            divide.glyphGroup
                                .filter((glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.drawingId != null)
                                .map((glyph) => `${glyph.drawingId}@p${page.pageNumber}@x${column.left}`)
                        )
                    )
                    .sort();
                const drawingLocations = pages
                    .flatMap((page) => [...page.skeDrawings.values()].map((drawing) => `${drawing.drawingId}@p${page.pageNumber}@x${drawing.aLeft}`))
                    .sort();
                const lastPage = pages[pages.length - 1];
                const lastPageText = lastPage.sections
                    .flatMap((section) => section.columns.flatMap((column) => column.lines))
                    .flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup))
                    .map((glyph) => glyph.content)
                    .join('');
                const blankTrailingPage = (lastPageText.match(/word /g) ?? []).length === 0 && lastPage.skeDrawings.size === 0;
                let overlappingLines = 0;
                for (const { page, section, column, line } of allLines) {
                    const hasVisibleText = line.divides.some((divide) =>
                        divide.glyphGroup.some((glyph) => glyph.content.trim().length > 0 && glyph.content !== DataStreamTreeTokenType.CUSTOM_BLOCK)
                    );
                    if (!hasVisibleText) {
                        continue;
                    }
                    const lineTop = section.top + line.top;
                    const lineBottom = lineTop + line.lineHeight;
                    const colLeft = column.left;
                    const colRight = colLeft + column.width;
                    for (const drawing of page.skeDrawings.values()) {
                        if (
                            drawing.aLeft < colRight
                            && drawing.aLeft + drawing.width > colLeft
                            && drawing.aTop < lineBottom
                            && drawing.aTop + drawing.height > lineTop
                        ) {
                            overlappingLines++;
                        }
                    }
                }
                return {
                    pages: pages.length,
                    wordCount: (text.match(/word /g) ?? []).length,
                    anchorLocations,
                    drawingLocations,
                    blankTrailingPage,
                    overlappingLines,
                };
            } finally {
                bed.injector.dispose();
            }
        };

        const cases: Array<[number, number[], number]> = [
            [100, [4, 4, 4, 4], 40],
            [100, [4, 4, 4, 4], 41],
            [120, [4, 4, 4, 4], 60],
            [140, [4, 4, 4], 60],
            [200, [4], 40],
            [200, [4, 4], 40],
            [200, [4, 4, 4], 40],
            [200, [4, 4, 4, 4], 40],
            [400, [29, 29, 29], 40],
            [400, [29, 29, 29, 29], 40],
            [400, [4, 4, 4], 200],
            [400, [4, 4, 4, 4], 200],
            [600, [54, 54, 54], 40],
            [600, [54, 54, 54, 54], 40],
            [800, [79, 79, 79], 40],
            [800, [79, 79, 79, 79], 40],
        ];

        const failures: string[] = [];
        for (const [pageHeight, wordsPerParagraph, drawingHeight] of cases) {
            const expectedWords = wordsPerParagraph.reduce((sum, count) => sum + count, 0);
            const syncResult = runMultiFloatMatrixCase(pageHeight, wordsPerParagraph, drawingHeight, 'sync');
            const incResult = runMultiFloatMatrixCase(pageHeight, wordsPerParagraph, drawingHeight, 'incremental');
            for (const [mode, result] of [['sync', syncResult], ['incremental', incResult]] as const) {
                if (
                    result.wordCount !== expectedWords
                    || result.drawingLocations.length !== wordsPerParagraph.length
                    || result.anchorLocations.join(',') !== result.drawingLocations.join(',')
                    || result.blankTrailingPage
                    || result.overlappingLines !== 0
                ) {
                    failures.push(`h=${pageHeight} w=${wordsPerParagraph.join('/')} dh=${drawingHeight} ${mode}: ${JSON.stringify(result)}`);
                }
            }
            if (JSON.stringify(incResult) !== JSON.stringify(syncResult)) {
                failures.push(`h=${pageHeight} w=${wordsPerParagraph.join('/')} dh=${drawingHeight} sync/inc mismatch`);
            }
        }

        expect(failures).toEqual([]);

        // Empty second-column fFirstInColumn guard: an oversized float anchored at the start of an
        // empty second column must place in col1 without leaving col1 blank and spilling to Page 2.
        const col0Prefix = 'word '.repeat(24);
        const col1Para = `${DataStreamTreeTokenType.CUSTOM_BLOCK}col1start`;
        const col1Content = `${col0Prefix}\r${col1Para}`;
        const col1Bed = createParagraphLayoutTestBed(col1Content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 420, height: 100 },
                marginLeft: 0,
                marginRight: 0,
                marginTop: 0,
                marginBottom: 0,
            },
            body: {
                paragraphs: [
                    {
                        startIndex: col0Prefix.length,
                        paragraphId: 'p0',
                        paragraphStyle: {
                            lineSpacing: 20,
                            spacingRule: SpacingRule.EXACT,
                            snapToGrid: BooleanNumber.FALSE,
                        },
                    },
                    {
                        startIndex: col1Content.length,
                        paragraphId: 'p1',
                        paragraphStyle: {
                            lineSpacing: 20,
                            spacingRule: SpacingRule.EXACT,
                            snapToGrid: BooleanNumber.FALSE,
                        },
                    },
                ],
                sectionBreaks: [{
                    sectionId: 'two-col-empty-col1',
                    startIndex: col1Content.length + 1,
                    columnProperties: [
                        { width: 200, paddingEnd: 20 },
                        { width: 200, paddingEnd: 0 },
                    ],
                }],
                customBlocks: [{ startIndex: col0Prefix.length + 1, blockId: 'tall-col1-float' }],
            },
            drawings: {
                'tall-col1-float': {
                    drawingId: 'tall-col1-float',
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    behindDoc: BooleanNumber.FALSE,
                    distL: 0,
                    distR: 0,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        size: { width: 180, height: 120 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        const col1Skeleton = col1Bed.injector.get(DocumentSkeleton);
        try {
            col1Skeleton.calculate();
            const pages = col1Skeleton.getSkeletonData()!.pages;
            const col1Text = pages[0].sections[0].columns[1].lines
                .flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup))
                .map((glyph) => glyph.content)
                .join('');
            const drawing = pages[0].skeDrawings.get('tall-col1-float');
            expect(pages).toHaveLength(1);
            expect(col1Text).toContain('col1start');
            expect(drawing?.aLeft).toBe(220);
        } finally {
            col1Bed.injector.dispose();
        }
    });

    it('respects distT and distB on late top-bottom floats during relayout collision detection', () => {
        const runDistCase = (
            posOffsetV: number,
            distT: number,
            relativeV: ObjectRelativeFromV,
            distB = 0,
            angle = 0
        ) => {
            const prefix = 'word '.repeat(24);
            const content = `${prefix}${DataStreamTreeTokenType.CUSTOM_BLOCK}END`;
            const drawingIndex = prefix.length;
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 420, height: 400 },
                    marginLeft: 0,
                    marginRight: 0,
                    marginTop: 0,
                    marginBottom: 0,
                },
                body: {
                    paragraphs: [{
                        startIndex: content.length,
                        paragraphId: 'p0',
                        paragraphStyle: {
                            lineSpacing: 20,
                            spacingRule: SpacingRule.EXACT,
                            snapToGrid: BooleanNumber.FALSE,
                        },
                    }],
                    sectionBreaks: [{
                        sectionId: 'two-col',
                        startIndex: content.length + 1,
                        columnProperties: [
                            { width: 200, paddingEnd: 20 },
                            { width: 200, paddingEnd: 0 },
                        ],
                    }],
                    customBlocks: [{ startIndex: drawingIndex, blockId: 'dist-float' }],
                },
                drawings: {
                    'dist-float': {
                        drawingId: 'dist-float',
                        layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                        behindDoc: BooleanNumber.FALSE,
                        distL: 0,
                        distR: 0,
                        distT,
                        distB,
                        docTransform: {
                            size: { width: 180, height: 40 },
                            positionH: {
                                relativeFrom: relativeV === ObjectRelativeFromV.PAGE ? ObjectRelativeFromH.PAGE : ObjectRelativeFromH.COLUMN,
                                posOffset: 0,
                            },
                            positionV: { relativeFrom: relativeV, posOffset: posOffsetV },
                            angle,
                        },
                    },
                },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                skeleton.calculate();
                const page = skeleton.getSkeletonData()!.pages[0];
                const col1Lines = page.sections[0].columns[0].lines;
                const drawing = page.skeDrawings.get('dist-float')!;
                expect(drawing).toBeDefined();
                const exclusion = getFloatObjectWrapBounds({
                    top: drawing.aTop,
                    left: drawing.aLeft,
                    width: drawing.width,
                    height: drawing.height,
                    angle: drawing.angle,
                    effectExtent: drawing.drawingOrigin.effectExtent,
                    distT,
                    distB,
                });
                for (const line of col1Lines) {
                    const lineBottom = line.top + line.lineHeight;
                    expect(
                        lineBottom <= exclusion.top || line.top >= exclusion.bottom,
                        `line [${line.top}, ${lineBottom}) intrudes into [${exclusion.top}, ${exclusion.bottom}) (posV=${posOffsetV}, distT=${distT}, distB=${distB}, angle=${angle})`
                    ).toBe(true);
                }
                const endLine = col1Lines.find((line) =>
                    line.divides.some((divide) => divide.glyphGroup.map((glyph) => glyph.content).join('').includes('END'))
                );
                return { lineTops: col1Lines.map((line) => line.top), drawingTop: drawing.aTop, endLineTop: endLine?.top, exclusion };
            } finally {
                bed.injector.dispose();
            }
        };

        const withDist110 = runDistCase(110, 15, ObjectRelativeFromV.PAGE);
        expect(withDist110.lineTops[4]).toBeGreaterThanOrEqual(150);

        const withDistBottom = runDistCase(110, 15, ObjectRelativeFromV.PAGE, 12);
        expect(withDistBottom.lineTops[4]).toBeGreaterThanOrEqual(162);

        const withoutDist110 = runDistCase(110, 0, ObjectRelativeFromV.PAGE);
        expect(withoutDist110.lineTops[4]).toBeCloseTo(80, 2);

        // Pure boundary touch at y=100 without distT keeps line [80, 100) intact.
        const touchingOnly = runDistCase(100, 0, ObjectRelativeFromV.PAGE);
        expect(touchingOnly.lineTops[4]).toBeCloseTo(80, 2);

        const withDist101 = runDistCase(101, 15, ObjectRelativeFromV.PARAGRAPH);
        expect(withDist101.drawingTop).toBeCloseTo(101, 2);
        expect(withDist101.lineTops[4]).toBeCloseTo(141, 2);
        expect(withDist101.endLineTop).toBeCloseTo(141, 2);

        const withDist101Both = runDistCase(101, 15, ObjectRelativeFromV.PARAGRAPH, 12);
        expect(withDist101Both.drawingTop).toBeCloseTo(101, 2);
        expect(withDist101Both.lineTops[4]).toBeCloseTo(153, 2);
        expect(withDist101Both.endLineTop).toBeCloseTo(153, 2);

        const withoutDist101 = runDistCase(101, 0, ObjectRelativeFromV.PARAGRAPH, 0);
        expect(withoutDist101.drawingTop).toBeCloseTo(101, 2);
        expect(withoutDist101.lineTops[4]).toBeCloseTo(80, 2);
        expect(withoutDist101.endLineTop).toBeCloseTo(80, 2);

        const withDist105 = runDistCase(105, 15, ObjectRelativeFromV.PARAGRAPH);
        expect(withDist105.lineTops[4]).toBeGreaterThanOrEqual(145);

        const rotatedWithDist = runDistCase(110, 10, ObjectRelativeFromV.PAGE, 10, 30);
        expect(rotatedWithDist.lineTops[4]).toBeGreaterThanOrEqual(rotatedWithDist.exclusion.bottom);
    });

    it('preserves every trailing paragraph and drawing across right-column PAGE float boundaries, empty/cross-run anchors, and WRAP_SQUARE in sync and incremental layout', () => {
        const runSkeleton = (
            content: string,
            options: {
                pageWidth: number;
                pageHeight: number;
                margin?: number;
                columns: number;
                paragraphs: Array<{ startIndex: number; paragraphId: string }>;
                customBlocks: Array<{ startIndex: number; blockId: string }>;
                drawings: Record<string, unknown>;
                textRuns?: Array<{ st: number; ed: number; ts: Record<string, unknown> }>;
            },
            mode: 'sync' | 'incremental'
        ) => {
            const margin = options.margin ?? 0;
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: options.pageWidth, height: options.pageHeight },
                    marginLeft: margin,
                    marginRight: margin,
                    marginTop: margin,
                    marginBottom: margin,
                },
                body: {
                    paragraphs: options.paragraphs.map((paragraph) => ({
                        ...paragraph,
                        paragraphStyle: {
                            lineSpacing: 20,
                            spacingRule: SpacingRule.EXACT,
                            spaceAbove: { v: 0 },
                            spaceBelow: { v: 0 },
                            snapToGrid: BooleanNumber.FALSE,
                        },
                    })),
                    ...(options.textRuns ? { textRuns: options.textRuns } : {}),
                    sectionBreaks: [{
                        sectionId: 'two-col-right-float',
                        startIndex: content.length + 1,
                        columnProperties: Array.from({ length: options.columns }, (_, index) => ({
                            width: 200,
                            paddingEnd: index === options.columns - 1 ? 0 : 20,
                        })),
                    }],
                    customBlocks: options.customBlocks,
                },
                drawings: options.drawings,
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 4_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const pages = skeleton.getSkeletonData()!.pages;
                const allLines = pages.flatMap((page) =>
                    page.sections.flatMap((section) =>
                        section.columns.flatMap((column) =>
                            column.lines.map((line) => ({ page, section, column, line }))
                        )
                    )
                );
                const fullText = allLines
                    .flatMap(({ line }) => line.divides.flatMap((divide) => divide.glyphGroup))
                    .map((glyph) => glyph.content)
                    .join('');
                const rowNumbers = [...fullText.matchAll(/row(\d+)/g)].map((match) => Number(match[1]));
                const anchorLocations = allLines
                    .flatMap(({ page, column, line }) =>
                        line.divides.flatMap((divide) =>
                            divide.glyphGroup
                                .filter((glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.drawingId != null)
                                .map((glyph) => `${glyph.drawingId}@p${page.pageNumber}@x${column.left}`)
                        )
                    )
                    .sort();
                const drawingLocations = pages
                    .flatMap((page) => [...page.skeDrawings.values()].map((drawing) => `${drawing.drawingId}@p${page.pageNumber}@x${drawing.aLeft}`))
                    .sort();
                let overlappingLines = 0;
                for (const { page, section, column, line } of allLines) {
                    const hasVisibleText = line.divides.some((divide) =>
                        divide.glyphGroup.some((glyph) => glyph.content.trim().length > 0 && glyph.content !== DataStreamTreeTokenType.CUSTOM_BLOCK)
                    );
                    if (!hasVisibleText) {
                        continue;
                    }
                    const lineTop = section.top + line.top;
                    const lineBottom = lineTop + line.lineHeight;
                    for (const drawing of page.skeDrawings.values()) {
                        if (
                            drawing.aLeft < column.left + column.width
                            && drawing.aLeft + drawing.width > column.left
                            && drawing.aTop < lineBottom - 1e-4
                            && drawing.aTop + drawing.height > lineTop + 1e-4
                        ) {
                            overlappingLines++;
                        }
                    }
                }
                return { pages: pages.length, rowNumbers, anchorLocations, drawingLocations, overlappingLines };
            } finally {
                bed.injector.dispose();
            }
        };

        // 1. 5-paragraph (bodyHeight=50/60) and 35-paragraph (bodyHeight=650/660) right-column PAGE and COLUMN floats.
        for (const [totalRows, floatRow, bodyHeight, drawingHeight, relativeH] of [
            [5, 2, 50, 18, ObjectRelativeFromH.PAGE],
            [5, 2, 60, 18, ObjectRelativeFromH.PAGE],
            [5, 2, 50, 18, ObjectRelativeFromH.COLUMN],
            [35, 32, 650, 18, ObjectRelativeFromH.PAGE],
            [35, 32, 650, 40, ObjectRelativeFromH.PAGE],
            [35, 32, 660, 18, ObjectRelativeFromH.PAGE],
        ] as const) {
            const chunks: string[] = [];
            const paragraphs: Array<{ startIndex: number; paragraphId: string }> = [];
            let offset = 0;
            let floatStart = 0;
            for (let row = 1; row <= totalRows; row++) {
                const base = `word word word row${row} `;
                let text = base;
                if (row === floatRow) {
                    floatStart = offset + base.length;
                    text += DataStreamTreeTokenType.CUSTOM_BLOCK;
                }
                paragraphs.push({ startIndex: offset + text.length, paragraphId: `p-${row}` });
                chunks.push(text);
                offset += text.length + 1;
            }
            const content = chunks.join('\r');
            const options = {
                pageWidth: 548,
                pageHeight: bodyHeight + 128,
                margin: 64,
                columns: 2,
                paragraphs,
                customBlocks: [{ startIndex: floatStart, blockId: 'float-r' }],
                drawings: {
                    'float-r': {
                        drawingId: 'float-r',
                        layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                        behindDoc: BooleanNumber.FALSE,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        docTransform: {
                            size: { width: 180, height: drawingHeight },
                            positionH: relativeH === ObjectRelativeFromH.PAGE
                                ? { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 284 }
                                : { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                            angle: 0,
                        },
                    },
                },
            };
            const expectedRows = Array.from({ length: totalRows }, (_, index) => index + 1);
            const syncRes = runSkeleton(content, options, 'sync');
            const incRes = runSkeleton(content, options, 'incremental');
            expect(syncRes.rowNumbers).toEqual(expectedRows);
            expect(syncRes.anchorLocations).toHaveLength(1);
            expect(syncRes.drawingLocations).toHaveLength(1);
            expect(syncRes.overlappingLines).toBe(0);
            expect(incRes).toEqual(syncRes);
        }

        // 2. Empty-paragraph anchor, two-float empty paragraph, cross-run anchor+mark, and WRAP_SQUARE on right-column overflow.
        for (const variant of ['empty', 'twoFloats', 'crossRun', 'wrapSquare'] as const) {
            const p0 = 'word word word row1 ';
            const p1 = 'word word word row2 ';
            const p3 = 'word word word row4 ';
            const p4 = 'word word word row5 ';
            const p2Start = p0.length + 1 + p1.length + 1;
            const layoutType = variant === 'wrapSquare'
                ? PositionedObjectLayoutType.WRAP_SQUARE
                : PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM;
            const makeDrawing = (id: string) => ({
                drawingId: id,
                layoutType,
                behindDoc: BooleanNumber.FALSE,
                distL: 0,
                distR: 0,
                distT: 0,
                distB: 0,
                docTransform: {
                    size: { width: 180, height: 18 },
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 220 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    angle: 0,
                },
            });
            let p2: string;
            const customBlocks: Array<{ startIndex: number; blockId: string }> = [];
            const drawings: Record<string, unknown> = {};
            let textRuns: Array<{ st: number; ed: number; ts: Record<string, unknown> }> | undefined;
            if (variant === 'empty' || variant === 'wrapSquare') {
                p2 = DataStreamTreeTokenType.CUSTOM_BLOCK;
                customBlocks.push({ startIndex: p2Start, blockId: 'f1' });
                drawings.f1 = makeDrawing('f1');
            } else if (variant === 'twoFloats') {
                p2 = `${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
                customBlocks.push({ startIndex: p2Start, blockId: 'f1' }, { startIndex: p2Start + 1, blockId: 'f2' });
                drawings.f1 = makeDrawing('f1');
                drawings.f2 = makeDrawing('f2');
            } else {
                const base = 'word word word row3 ';
                p2 = `${base}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
                const anchorIndex = p2Start + base.length;
                customBlocks.push({ startIndex: anchorIndex, blockId: 'f1' });
                drawings.f1 = makeDrawing('f1');
                textRuns = [
                    { st: 0, ed: anchorIndex, ts: { ff: 'Arial', fs: 11 } },
                    { st: anchorIndex, ed: anchorIndex + 1, ts: { ff: 'Arial', fs: 11, bl: 1 } },
                    { st: anchorIndex + 1, ed: anchorIndex + 2, ts: { ff: 'Arial', fs: 11, it: 1 } },
                ];
            }
            const chunks = [p0, p1, p2, p3, p4];
            const content = chunks.join('\r');
            const paragraphs: Array<{ startIndex: number; paragraphId: string }> = [];
            let offset = 0;
            chunks.forEach((chunk, index) => {
                paragraphs.push({ startIndex: offset + chunk.length, paragraphId: `p-${index}` });
                offset += chunk.length + 1;
            });
            if (textRuns) {
                textRuns.push({ st: p2Start + p2.length + 1, ed: content.length + 2, ts: { ff: 'Arial', fs: 11 } });
            }
            const expectedRows = variant === 'crossRun' ? [1, 2, 3, 4, 5] : [1, 2, 4, 5];
            const expectedDrawings = variant === 'twoFloats' ? 2 : 1;
            const options = { pageWidth: 420, pageHeight: 50, columns: 2, paragraphs, customBlocks, drawings, textRuns };
            const syncRes = runSkeleton(content, options, 'sync');
            const incRes = runSkeleton(content, options, 'incremental');
            expect(syncRes.rowNumbers).toEqual(expectedRows);
            expect(syncRes.anchorLocations).toHaveLength(expectedDrawings);
            expect(syncRes.drawingLocations).toHaveLength(expectedDrawings);
            expect(incRes).toEqual(syncRes);
        }

        // 3. Cross-page negative-offset rollback (posOffsetV=-5, distT/distB=5): sync and incremental roll back full skeleton identically.
        const negChunks: string[] = [];
        const negParagraphs: Array<{ startIndex: number; paragraphId: string }> = [];
        const negBlocks: Array<{ startIndex: number; blockId: string }> = [];
        const negDrawings: Record<string, unknown> = {};
        let negOffset = 0;
        for (let row = 1; row <= 4; row++) {
            const base = `word word word row${row} `;
            const id = `neg-${row}`;
            negBlocks.push({ startIndex: negOffset + base.length, blockId: id });
            const text = `${base}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
            negParagraphs.push({ startIndex: negOffset + text.length, paragraphId: `np-${row}` });
            negChunks.push(text);
            negOffset += text.length + 1;
            negDrawings[id] = {
                drawingId: id,
                layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                behindDoc: BooleanNumber.FALSE,
                distL: 0,
                distR: 0,
                distT: 5,
                distB: 5,
                docTransform: {
                    size: { width: 180, height: 40 },
                    positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: -5 },
                    angle: 0,
                },
            };
        }
        const negOptions = {
            pageWidth: 420,
            pageHeight: 150,
            columns: 2,
            paragraphs: negParagraphs,
            customBlocks: negBlocks,
            drawings: negDrawings,
        };
        const negSync = runSkeleton(negChunks.join('\r'), negOptions, 'sync');
        const negInc = runSkeleton(negChunks.join('\r'), negOptions, 'incremental');
        expect(negSync.rowNumbers).toEqual([1, 2, 3, 4]);
        expect(negSync.anchorLocations).toEqual(negSync.drawingLocations);
        expect(negSync.overlappingLines).toBe(0);
        expect(negInc).toEqual(negSync);
    });

    it('co-locates short-paragraph visible row text, anchor marker, and COLUMN zero-offset float in the same column matching Word', () => {
        const runShortRowCase = (drawingHeight: number, mode: 'sync' | 'incremental') => {
            const chunks: string[] = [];
            const paragraphs: Array<{
                startIndex: number;
                paragraphId: string;
                paragraphStyle: {
                    lineSpacing: number;
                    spacingRule: SpacingRule;
                    spaceAbove: { v: number };
                    spaceBelow: { v: number };
                    snapToGrid: BooleanNumber;
                };
            }> = [];
            const customBlocks: Array<{ startIndex: number; blockId: string }> = [];
            const drawings: Record<string, unknown> = {};
            let offset = 0;

            for (let row = 1; row <= 4; row++) {
                const base = `word word word row${row} `;
                const id = String(row);
                customBlocks.push({ startIndex: offset + base.length, blockId: id });
                const text = `${base}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
                paragraphs.push({
                    startIndex: offset + text.length,
                    paragraphId: `para_${row - 1}`,
                    paragraphStyle: {
                        lineSpacing: 20,
                        spacingRule: SpacingRule.EXACT,
                        spaceAbove: { v: 0 },
                        spaceBelow: { v: 0 },
                        snapToGrid: BooleanNumber.FALSE,
                    },
                });
                chunks.push(text);
                offset += text.length + 1;
                drawings[id] = {
                    drawingId: id,
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    behindDoc: BooleanNumber.FALSE,
                    distL: 0,
                    distR: 0,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        size: { width: 180, height: drawingHeight },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                };
            }

            const content = chunks.join('\r');
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 548, height: 228 },
                    marginLeft: 64,
                    marginRight: 64,
                    marginTop: 64,
                    marginBottom: 64,
                },
                body: {
                    paragraphs,
                    customBlocks,
                    sectionBreaks: [{
                        sectionId: 'two-col-short-rows',
                        startIndex: content.length + 1,
                        columnProperties: [
                            { width: 200, paddingEnd: 20 },
                            { width: 200, paddingEnd: 0 },
                        ],
                    }],
                },
                drawings,
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 4_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const pages = skeleton.getSkeletonData()!.pages;
                const rowPlacements = pages.flatMap((page) =>
                    page.sections.flatMap((section) =>
                        section.columns.flatMap((column) =>
                            column.lines.map((line) => {
                                const glyphs = line.divides.flatMap((divide) => divide.glyphGroup);
                                return {
                                    page: page.pageNumber,
                                    colLeft: column.left,
                                    top: line.top,
                                    text: glyphs.map((glyph) => glyph.content).join(''),
                                    markers: glyphs
                                        .filter((glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.drawingId != null)
                                        .map((glyph) => glyph.drawingId!),
                                };
                            })
                        )
                    )
                );
                const drawingPlacements = pages.flatMap((page) =>
                    [...page.skeDrawings.values()].map((drawing) => ({
                        id: drawing.drawingId,
                        page: page.pageNumber,
                        left: drawing.aLeft,
                        top: drawing.aTop,
                    }))
                );
                return { pages: pages.length, rowPlacements, drawingPlacements };
            } finally {
                bed.injector.dispose();
            }
        };

        for (const drawingHeight of [40, 41]) {
            const syncRes = runShortRowCase(drawingHeight, 'sync');
            const incRes = runShortRowCase(drawingHeight, 'incremental');
            expect(incRes).toEqual(syncRes);
            expect(syncRes.pages).toBe(2);
            expect(syncRes.rowPlacements).toHaveLength(4);
            expect(syncRes.drawingPlacements).toHaveLength(4);

            const expectedSlots = [
                { id: '1', page: 1, colLeft: 0 },
                { id: '2', page: 1, colLeft: 220 },
                { id: '3', page: 2, colLeft: 0 },
                { id: '4', page: 2, colLeft: 220 },
            ];
            for (const slot of expectedSlots) {
                const rowLine = syncRes.rowPlacements.find((line) => line.text.includes(`row${slot.id}`));
                const drawing = syncRes.drawingPlacements.find((item) => item.id === slot.id);
                expect(rowLine).toMatchObject({
                    page: slot.page,
                    colLeft: slot.colLeft,
                    top: drawingHeight,
                    markers: [slot.id],
                });
                expect(drawing).toMatchObject({
                    page: slot.page,
                    left: slot.colLeft,
                    top: 0,
                });
            }
        }
    });

    it('keeps a large trailing WRAP_SQUARE float on its anchor page without inflating page count or leaving ghost drawings', () => {
        const runLongParagraphFloatCase = (tail: string, mode: 'sync' | 'incremental') => {
            const prefix = 'word '.repeat(750);
            const customBlockIndex = prefix.length;
            const content = `${prefix}${DataStreamTreeTokenType.CUSTOM_BLOCK}${tail}`;
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.MODERN,
                    pageSize: { width: 794, height: 1078 },
                    marginTop: 80,
                    marginBottom: 80,
                    marginLeft: 72,
                    marginRight: 72,
                },
                body: {
                    customBlocks: [{ startIndex: customBlockIndex, blockId: 'big-sq' }],
                    paragraphs: [{ startIndex: content.length }],
                    sectionBreaks: [{ startIndex: content.length + 1 }],
                },
                drawings: {
                    'big-sq': {
                        unitId: 'test-doc',
                        subUnitId: 'test-doc',
                        drawingId: 'big-sq',
                        title: '',
                        description: '',
                        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        wrapText: WrapTextType.BOTH_SIDES,
                        docTransform: {
                            size: { width: 640, height: 910 },
                            angle: 0,
                            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        },
                        behindDoc: BooleanNumber.FALSE,
                        distT: 0,
                        distB: 0,
                        distL: 0,
                        distR: 0,
                    },
                },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 6_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const pages = skeleton.getSkeletonData()!.pages;
                const drawingPages = pages
                    .filter((page) => page.skeDrawings.has('big-sq'))
                    .map((page) => page.pageNumber);
                const anchorPages = pages
                    .filter((page) =>
                        page.sections.some((section) =>
                            section.columns.some((column) =>
                                column.lines.some((line) =>
                                    line.divides.some((divide) =>
                                        divide.glyphGroup.some((glyph) => glyph.drawingId === 'big-sq')
                                    )
                                )
                            )
                        )
                    )
                    .map((page) => page.pageNumber);
                const text = pages
                    .flatMap((page) =>
                        page.sections.flatMap((section) =>
                            section.columns.flatMap((column) =>
                                column.lines.flatMap((line) =>
                                    line.divides.flatMap((divide) =>
                                        divide.glyphGroup
                                            .filter((glyph) => glyph.streamType !== DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.streamType !== DataStreamTreeTokenType.PARAGRAPH)
                                            .map((glyph) => glyph.content)
                                    )
                                )
                            )
                        )
                    )
                    .join('');
                const overlaps: string[] = [];
                for (const page of pages) {
                    for (const section of page.sections) {
                        for (const column of section.columns) {
                            for (const line of column.lines) {
                                const lineTop = section.top + line.top;
                                const lineBottom = lineTop + line.lineHeight;
                                for (const divide of line.divides) {
                                    for (const glyph of divide.glyphGroup) {
                                        if (
                                            glyph.content.trim().length === 0
                                            || glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK
                                            || glyph.streamType === DataStreamTreeTokenType.PARAGRAPH
                                        ) {
                                            continue;
                                        }
                                        const glyphLeft = column.left + divide.left + divide.paddingLeft + glyph.left;
                                        const glyphRight = glyphLeft + glyph.width;
                                        for (const drawing of page.skeDrawings.values()) {
                                            const horizOverlap = drawing.aLeft < glyphRight - 0.01 && drawing.aLeft + drawing.width > glyphLeft + 0.01;
                                            const vertOverlap = drawing.aTop < lineBottom - 0.01 && drawing.aTop + drawing.height > lineTop + 0.01;
                                            if (horizOverlap && vertOverlap) {
                                                overlaps.push(`p${page.pageNumber} g="${glyph.content}"@${glyphLeft.toFixed(1)}..${glyphRight.toFixed(1)},${lineTop.toFixed(1)}..${lineBottom.toFixed(1)} d=${drawing.drawingId}@${drawing.aLeft.toFixed(1)}..${(drawing.aLeft + drawing.width).toFixed(1)},${drawing.aTop.toFixed(1)}..${(drawing.aTop + drawing.height).toFixed(1)}`);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                return { pageCount: pages.length, drawingPages, anchorPages, text, overlaps };
            } finally {
                bed.injector.dispose();
            }
        };

        for (const tail of ['', 'END']) {
            const syncRes = runLongParagraphFloatCase(tail, 'sync');
            const incRes = runLongParagraphFloatCase(tail, 'incremental');
            expect(incRes).toEqual(syncRes);
            expect(syncRes.pageCount).toBeLessThanOrEqual(4);
            expect(syncRes.anchorPages).toHaveLength(1);
            expect(syncRes.drawingPages).toEqual(syncRes.anchorPages);
            expect(syncRes.overlaps).toEqual([]);
            expect(syncRes.text).toBe(`${'word '.repeat(750)}${tail}`);
        }
    });

    it('never overlays unwrapped text after a two-column WRAP_SQUARE float breaks out of a forbidden column', () => {
        const runTwoColumnSquareCase = (wordCount: number, tail: string, mode: 'sync' | 'incremental') => {
            const prefix = 'word '.repeat(wordCount);
            const content = `${prefix}${DataStreamTreeTokenType.CUSTOM_BLOCK}${tail}`;
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 420, height: 100 },
                    marginTop: 0,
                    marginBottom: 0,
                    marginLeft: 0,
                    marginRight: 0,
                },
                body: {
                    paragraphs: [{
                        startIndex: content.length,
                        paragraphId: 'two-col-sq-p0',
                        paragraphStyle: {
                            lineSpacing: 20,
                            spacingRule: SpacingRule.EXACT,
                            snapToGrid: BooleanNumber.FALSE,
                        },
                    }],
                    sectionBreaks: [{
                        sectionId: 'two-col-sq-sec',
                        startIndex: content.length + 1,
                        columnProperties: [
                            { width: 200, paddingEnd: 20 },
                            { width: 200, paddingEnd: 0 },
                        ],
                    }],
                    customBlocks: [{ startIndex: prefix.length, blockId: 'sq-float' }],
                },
                drawings: {
                    'sq-float': {
                        unitId: 'test-doc',
                        subUnitId: 'test-doc',
                        drawingId: 'sq-float',
                        title: '',
                        description: '',
                        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        wrapText: WrapTextType.BOTH_SIDES,
                        docTransform: {
                            size: { width: 190, height: 45 },
                            angle: 0,
                            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        },
                        behindDoc: BooleanNumber.FALSE,
                        distT: 0,
                        distB: 0,
                        distL: 0,
                        distR: 0,
                    },
                },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 4_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const pages = skeleton.getSkeletonData()!.pages;
                const drawingPages = pages
                    .filter((page) => page.skeDrawings.has('sq-float'))
                    .map((page) => page.pageNumber);
                const anchorPages = pages
                    .filter((page) =>
                        page.sections.some((section) =>
                            section.columns.some((column) =>
                                column.lines.some((line) =>
                                    line.divides.some((divide) =>
                                        divide.glyphGroup.some((glyph) => glyph.drawingId === 'sq-float')
                                    )
                                )
                            )
                        )
                    )
                    .map((page) => page.pageNumber);
                const overlaps: string[] = [];
                for (const page of pages) {
                    for (const section of page.sections) {
                        for (const column of section.columns) {
                            for (const line of column.lines) {
                                const lineTop = section.top + line.top;
                                const lineBottom = lineTop + line.lineHeight;
                                for (const divide of line.divides) {
                                    for (const glyph of divide.glyphGroup) {
                                        if (
                                            glyph.content.trim().length === 0
                                            || glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK
                                            || glyph.streamType === DataStreamTreeTokenType.PARAGRAPH
                                        ) {
                                            continue;
                                        }
                                        const glyphLeft = column.left + divide.left + divide.paddingLeft + glyph.left;
                                        const glyphRight = glyphLeft + glyph.width;
                                        for (const drawing of page.skeDrawings.values()) {
                                            const horizOverlap = drawing.aLeft < glyphRight - 0.01 && drawing.aLeft + drawing.width > glyphLeft + 0.01;
                                            const vertOverlap = drawing.aTop < lineBottom - 0.01 && drawing.aTop + drawing.height > lineTop + 0.01;
                                            if (horizOverlap && vertOverlap) {
                                                overlaps.push(`p${page.pageNumber} g="${glyph.content}"@${glyphLeft.toFixed(1)}..${glyphRight.toFixed(1)},${lineTop.toFixed(1)}..${lineBottom.toFixed(1)} d=${drawing.drawingId}@${drawing.aLeft.toFixed(1)}..${(drawing.aLeft + drawing.width).toFixed(1)},${drawing.aTop.toFixed(1)}..${(drawing.aTop + drawing.height).toFixed(1)}`);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                const text = pages
                    .flatMap((page) =>
                        page.sections.flatMap((section) =>
                            section.columns.flatMap((column) =>
                                column.lines.flatMap((line) =>
                                    line.divides.flatMap((divide) =>
                                        divide.glyphGroup
                                            .filter((glyph) => glyph.streamType !== DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.streamType !== DataStreamTreeTokenType.PARAGRAPH)
                                            .map((glyph) => glyph.content)
                                    )
                                )
                            )
                        )
                    )
                    .join('');
                return { pageCount: pages.length, drawingPages, anchorPages, overlaps, text };
            } finally {
                bed.injector.dispose();
            }
        };

        for (const wordCount of [12, 16, 18, 20, 22, 24, 28, 32, 36]) {
            for (const tail of ['', 'END']) {
                const syncRes = runTwoColumnSquareCase(wordCount, tail, 'sync');
                const incRes = runTwoColumnSquareCase(wordCount, tail, 'incremental');
                expect(incRes).toEqual(syncRes);
                expect(syncRes.anchorPages).toHaveLength(1);
                expect(syncRes.drawingPages).toEqual(syncRes.anchorPages);
                expect(syncRes.overlaps).toEqual([]);
                expect(syncRes.text).toBe(`${'word '.repeat(wordCount)}${tail}`);
            }
        }
    });

    it('keeps dual full-page background wraps in headers and footers from inflating story height or pushing body off-page', () => {
        const makeSideDrawing = (id: string, left: number) => ({
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawingId: id,
            title: '',
            description: '',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
            wrapText: WrapTextType.BOTH_SIDES,
            docTransform: {
                size: { width: 300, height: 800 },
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: left },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
            },
            behindDoc: BooleanNumber.FALSE,
            distT: 0,
            distB: 0,
            distL: 0,
            distR: 0,
        });

        const runStoryBackgroundCase = (storyKind: 'header' | 'footer', dual: boolean, mode: 'sync' | 'incremental') => {
            const storyStream = dual
                ? `${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.CUSTOM_BLOCK}Story text\r\n`
                : `${DataStreamTreeTokenType.CUSTOM_BLOCK}Story text\r\n`;
            const storyBlocks = dual
                ? [{ startIndex: 0, blockId: 'bg-left' }, { startIndex: 1, blockId: 'bg-right' }]
                : [{ startIndex: 0, blockId: 'bg-left' }];
            const storyBody = {
                dataStream: storyStream,
                textRuns: [{ st: 0, ed: storyStream.length, ts: {} }],
                customBlocks: storyBlocks,
                paragraphs: [{ startIndex: storyStream.length - 2 }],
                sectionBreaks: [{ startIndex: storyStream.length - 1 }],
            };
            const bodyContent = 'Body line';
            const bed = createParagraphLayoutTestBed(bodyContent, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 600, height: 800 },
                    marginTop: 50,
                    marginBottom: 50,
                    marginHeader: 20,
                    marginFooter: 20,
                    marginLeft: 0,
                    marginRight: 0,
                    ...(storyKind === 'header' ? { defaultHeaderId: 'h-1' } : { defaultFooterId: 'f-1' }),
                },
                body: {
                    sectionBreaks: [{
                        sectionId: 'section_story_bg',
                        startIndex: bodyContent.length + 1,
                        ...(storyKind === 'header' ? { defaultHeaderId: 'h-1' } : { defaultFooterId: 'f-1' }),
                    }],
                },
                ...(storyKind === 'header'
                    ? { headers: { 'h-1': { headerId: 'h-1', body: storyBody } } }
                    : { footers: { 'f-1': { footerId: 'f-1', body: storyBody } } }),
                drawings: dual
                    ? { 'bg-left': makeSideDrawing('bg-left', 0), 'bg-right': makeSideDrawing('bg-right', 300) }
                    : { 'bg-left': makeSideDrawing('bg-left', 0) },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 4_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const data = skeleton.getSkeletonData()!;
                const page = data.pages[0];
                const story = storyKind === 'header'
                    ? data.skeHeaders.get('h-1')?.get(page.headerLayoutKey ?? page.pageWidth)
                    : data.skeFooters.get('f-1')?.get(page.footerLayoutKey ?? page.pageWidth);
                const storyTextLine = story?.sections[0]?.columns[0]?.lines.find((line) =>
                    line.divides.some((divide) => divide.glyphGroup.some((glyph) => glyph.content === 'S'))
                );
                return {
                    pageCount: data.pages.length,
                    storyHeight: story?.height,
                    storyDrawingCount: story?.skeDrawings.size ?? 0,
                    marginTop: page.marginTop,
                    marginBottom: page.marginBottom,
                    storyTextLineTop: storyTextLine?.top,
                    storyTextLineDivides: storyTextLine?.divides.map(({ left, width }) => ({ left, width })),
                };
            } finally {
                bed.injector.dispose();
            }
        };

        for (const storyKind of ['header', 'footer'] as const) {
            const syncDual = runStoryBackgroundCase(storyKind, true, 'sync');
            const incDual = runStoryBackgroundCase(storyKind, true, 'incremental');
            expect(incDual).toEqual(syncDual);
            expect(syncDual.storyDrawingCount).toBe(2);
            expect(syncDual.pageCount).toBe(1);
            expect(syncDual.storyHeight).toBeLessThan(30);
            expect(syncDual.storyTextLineTop).toBeLessThan(1);
            expect(syncDual.storyTextLineDivides).toEqual([{ left: 0, width: 600 }]);
            expect(syncDual.marginTop).toBe(50);
            expect(syncDual.marginBottom).toBe(50);

            // Removing the right image restores normal half-column wrapping beside the remaining 300x800 image.
            const single = runStoryBackgroundCase(storyKind, false, 'sync');
            expect(single.storyDrawingCount).toBe(1);
            expect(single.pageCount).toBe(1);
            expect(single.storyHeight).toBeLessThan(30);
            expect(single.storyTextLineDivides).toEqual([{ left: 300, width: 300 }]);
        }

        const runOffsetStoryFrameCase = (options: {
            storyKind: 'header' | 'footer';
            drawings: Array<{ id: string; left: number; width: number; top: number; height: number }>;
            paragraphs: string[];
            mode: 'sync' | 'incremental';
        }) => {
            const customBlockPrefix = DataStreamTreeTokenType.CUSTOM_BLOCK.repeat(options.drawings.length);
            const paragraphTexts = options.paragraphs.map((text, index) => (index === 0 ? `${customBlockPrefix}${text}` : text));
            const storyStream = `${paragraphTexts.join('\r')}\r\n`;
            const paragraphs: Array<{ startIndex: number; paragraphStyle: { lineSpacing: number; spacingRule: SpacingRule; snapToGrid: BooleanNumber } }> = [];
            let cursor = 0;
            for (const paragraphText of paragraphTexts) {
                cursor += paragraphText.length;
                paragraphs.push({
                    startIndex: cursor,
                    paragraphStyle: {
                        lineSpacing: 20,
                        spacingRule: SpacingRule.EXACT,
                        snapToGrid: BooleanNumber.FALSE,
                    },
                });
                cursor += 1;
            }
            const storyBody = {
                dataStream: storyStream,
                textRuns: [{ st: 0, ed: storyStream.length, ts: {} }],
                customBlocks: options.drawings.map((item, index) => ({ startIndex: index, blockId: item.id })),
                paragraphs,
                sectionBreaks: [{ startIndex: storyStream.length - 1 }],
            };
            const drawings = Object.fromEntries(
                options.drawings.map((item) => [item.id, {
                    unitId: 'test-doc',
                    subUnitId: 'test-doc',
                    drawingId: item.id,
                    title: '',
                    description: '',
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    wrapText: WrapTextType.BOTH_SIDES,
                    docTransform: {
                        size: { width: item.width, height: item.height },
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: item.left },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: item.top },
                    },
                    behindDoc: BooleanNumber.FALSE,
                    distT: 0,
                    distB: 0,
                    distL: 0,
                    distR: 0,
                }])
            );
            const bodyContent = 'Body line';
            const bed = createParagraphLayoutTestBed(bodyContent, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 600, height: 800 },
                    marginTop: 50,
                    marginBottom: 50,
                    marginHeader: 20,
                    marginFooter: 20,
                    marginLeft: 0,
                    marginRight: 0,
                    ...(options.storyKind === 'header' ? { defaultHeaderId: 'h-offset' } : { defaultFooterId: 'f-offset' }),
                },
                body: {
                    sectionBreaks: [{
                        sectionId: 'section_story_offset_bg',
                        startIndex: bodyContent.length + 1,
                        ...(options.storyKind === 'header' ? { defaultHeaderId: 'h-offset' } : { defaultFooterId: 'f-offset' }),
                    }],
                },
                ...(options.storyKind === 'header'
                    ? { headers: { 'h-offset': { headerId: 'h-offset', body: storyBody } } }
                    : { footers: { 'f-offset': { footerId: 'f-offset', body: storyBody } } }),
                drawings,
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (options.mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 4_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const data = skeleton.getSkeletonData()!;
                const page = data.pages[0];
                const story = options.storyKind === 'header'
                    ? data.skeHeaders.get('h-offset')?.get(page.headerLayoutKey ?? page.pageWidth)
                    : data.skeFooters.get('f-offset')?.get(page.footerLayoutKey ?? page.pageWidth);
                const textLines = (story?.sections[0]?.columns[0]?.lines ?? []).filter((line) =>
                    line.divides.some((divide) => divide.glyphGroup.some((glyph) => glyph.content === 'S' || glyph.content === 'L'))
                );
                const bodyLine = page.sections[0]?.columns[0]?.lines[0];
                return {
                    pageCount: data.pages.length,
                    storyHeight: story?.height,
                    marginTop: page.marginTop,
                    marginBottom: page.marginBottom,
                    textLineTops: textLines.map((line) => line.top),
                    firstTextLineDivides: textLines[0]?.divides.map(({ left, width }) => ({ left, width })),
                    bodyLineTop: bodyLine?.top,
                    bodyLineDivides: bodyLine?.divides.map(({ left, width }) => ({ left, width })),
                };
            } finally {
                bed.injector.dispose();
            }
        };

        // Offset dual 300x784 background frames at top=16 with exact 20px line height must be filtered in header and footer.
        for (const storyKind of ['header', 'footer'] as const) {
            const syncRes = runOffsetStoryFrameCase({
                storyKind,
                drawings: [
                    { id: 'bg-l', left: 0, width: 300, top: 16, height: 784 },
                    { id: 'bg-r', left: 300, width: 300, top: 16, height: 784 },
                ],
                paragraphs: ['Story text'],
                mode: 'sync',
            });
            const incRes = runOffsetStoryFrameCase({
                storyKind,
                drawings: [
                    { id: 'bg-l', left: 0, width: 300, top: 16, height: 784 },
                    { id: 'bg-r', left: 300, width: 300, top: 16, height: 784 },
                ],
                paragraphs: ['Story text'],
                mode: 'incremental',
            });
            expect(incRes).toEqual(syncRes);
            expect(syncRes.pageCount).toBe(1);
            expect(syncRes.storyHeight).toBeLessThanOrEqual(25);
            expect(syncRes.marginTop).toBe(50);
            expect(syncRes.marginBottom).toBe(50);
            expect(syncRes.firstTextLineDivides).toEqual([{ left: 0, width: 600 }]);
        }

        // Multi-line header (line 0: 0..20, line 1: 20..40) with offset dual frames starting at top=25 must not inflate line 1.
        const twoLineSync = runOffsetStoryFrameCase({
            storyKind: 'header',
            drawings: [
                { id: 'bg-l', left: 0, width: 300, top: 25, height: 775 },
                { id: 'bg-r', left: 300, width: 300, top: 25, height: 775 },
            ],
            paragraphs: ['Line 1', 'Line 2'],
            mode: 'sync',
        });
        const twoLineInc = runOffsetStoryFrameCase({
            storyKind: 'header',
            drawings: [
                { id: 'bg-l', left: 0, width: 300, top: 25, height: 775 },
                { id: 'bg-r', left: 300, width: 300, top: 25, height: 775 },
            ],
            paragraphs: ['Line 1', 'Line 2'],
            mode: 'incremental',
        });
        expect(twoLineInc).toEqual(twoLineSync);
        expect(twoLineSync.pageCount).toBe(1);
        expect(twoLineSync.storyHeight).toBeLessThanOrEqual(45);
        // Header starts at marginHeader (20) + ~40px for 2 exact 20px lines => effective marginTop ~60 (not 825).
        expect(twoLineSync.marginTop).toBeLessThanOrEqual(65);

        // Single full-width 600x775 header background frame starting at top=25 must also be ignored instead of pushing line 0 to 800.
        const singleFullWidth = runOffsetStoryFrameCase({
            storyKind: 'header',
            drawings: [{ id: 'bg-full', left: 0, width: 600, top: 25, height: 775 }],
            paragraphs: ['Story text'],
            mode: 'sync',
        });
        expect(singleFullWidth.pageCount).toBe(1);
        expect(singleFullWidth.storyHeight).toBeLessThanOrEqual(25);
        expect(singleFullWidth.marginTop).toBe(50);

        // Negative guards: a normal 600x40 banner still pushes header text to top=40, and a single 300x784 image still side-wraps.
        const normalBanner = runOffsetStoryFrameCase({
            storyKind: 'header',
            drawings: [{ id: 'banner', left: 0, width: 600, top: 0, height: 40 }],
            paragraphs: ['Story text'],
            mode: 'sync',
        });
        expect(normalBanner.pageCount).toBe(1);
        expect(normalBanner.textLineTops[0]).toBeCloseTo(40, 2);

        const singleOffsetHalf = runOffsetStoryFrameCase({
            storyKind: 'header',
            drawings: [{ id: 'half', left: 0, width: 300, top: 16, height: 784 }],
            paragraphs: ['Story text'],
            mode: 'sync',
        });
        expect(singleOffsetHalf.pageCount).toBe(1);
        expect(singleOffsetHalf.firstTextLineDivides).toEqual([{ left: 300, width: 300 }]);

        // Independent banners and partial-width logos alongside a compound dual background must remain
        // active in both local header/footer layout and projected body layout across sync and incremental runs.
        for (const storyKind of ['header', 'footer'] as const) {
            const bannerWithDualSync = runOffsetStoryFrameCase({
                storyKind,
                drawings: [
                    { id: 'bg-l', left: 0, width: 300, top: 0, height: 800 },
                    { id: 'bg-r', left: 300, width: 300, top: 0, height: 800 },
                    { id: 'banner', left: 0, width: 600, top: 0, height: 40 },
                ],
                paragraphs: ['Story text'],
                mode: 'sync',
            });
            const bannerWithDualInc = runOffsetStoryFrameCase({
                storyKind,
                drawings: [
                    { id: 'bg-l', left: 0, width: 300, top: 0, height: 800 },
                    { id: 'bg-r', left: 300, width: 300, top: 0, height: 800 },
                    { id: 'banner', left: 0, width: 600, top: 0, height: 40 },
                ],
                paragraphs: ['Story text'],
                mode: 'incremental',
            });
            expect(bannerWithDualInc).toEqual(bannerWithDualSync);
            expect(bannerWithDualSync.pageCount).toBe(1);
            expect(bannerWithDualSync.textLineTops[0]).toBeCloseTo(40, 2);
            expect(bannerWithDualSync.firstTextLineDivides).toEqual([{ left: 0, width: 600 }]);
        }

        // A 120x120 header logo alongside a dual 300x800 header background wraps both header text
        // and the projected top body line ([-30, 90] in body coords) without dropping the logo.
        const logoWithDualSync = runOffsetStoryFrameCase({
            storyKind: 'header',
            drawings: [
                { id: 'bg-l', left: 0, width: 300, top: 0, height: 800 },
                { id: 'bg-r', left: 300, width: 300, top: 0, height: 800 },
                { id: 'logo', left: 0, width: 120, top: 0, height: 120 },
            ],
            paragraphs: ['Story text'],
            mode: 'sync',
        });
        const logoWithDualInc = runOffsetStoryFrameCase({
            storyKind: 'header',
            drawings: [
                { id: 'bg-l', left: 0, width: 300, top: 0, height: 800 },
                { id: 'bg-r', left: 300, width: 300, top: 0, height: 800 },
                { id: 'logo', left: 0, width: 120, top: 0, height: 120 },
            ],
            paragraphs: ['Story text'],
            mode: 'incremental',
        });
        expect(logoWithDualInc).toEqual(logoWithDualSync);
        expect(logoWithDualSync.pageCount).toBe(1);
        expect(logoWithDualSync.textLineTops[0]).toBeLessThan(1);
        expect(logoWithDualSync.firstTextLineDivides).toEqual([{ left: 120, width: 480 }]);
        expect(logoWithDualSync.bodyLineTop).toBeLessThan(1);
        expect(logoWithDualSync.bodyLineDivides).toEqual([{ left: 120, width: 480 }]);
    });

    it('normalizes PAGE-anchored header and footer drawings against host page margins and width', () => {
        const makeHeaderPageWrapCase = (options: {
            marginLeft: number;
            marginRight?: number;
            headerText?: string;
            mode: 'sync' | 'incremental';
            drawings: Array<{
                id: string;
                width: number;
                height: number;
                layoutType: PositionedObjectLayoutType;
                positionH: {
                    relativeFrom: ObjectRelativeFromH;
                    posOffset?: number;
                    align?: AlignTypeH;
                    percent?: number;
                };
                positionV: {
                    relativeFrom: ObjectRelativeFromV;
                    posOffset?: number;
                    align?: AlignTypeV;
                    percent?: number;
                };
            }>;
        }) => {
            const marginRight = options.marginRight ?? 42;
            const contentWidth = 516;
            const pageWidth = contentWidth + options.marginLeft + marginRight;
            const headerText = options.headerText ?? '';
            const headerStream = `${DataStreamTreeTokenType.CUSTOM_BLOCK.repeat(options.drawings.length)}${headerText}\r\n`;
            const headerBody = {
                dataStream: headerStream,
                textRuns: headerText.length > 0 ? [{ st: 0, ed: headerStream.length - 2, ts: { fs: 9 } }] : [],
                customBlocks: options.drawings.map((item, index) => ({ startIndex: index, blockId: item.id })),
                paragraphs: [{ startIndex: headerStream.length - 2 }],
                sectionBreaks: [{ startIndex: headerStream.length - 1 }],
            };
            const bodyContent = 'Title heading text';
            const bed = createParagraphLayoutTestBed(bodyContent, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: pageWidth, height: 620 },
                    marginTop: 54,
                    marginBottom: 46,
                    marginHeader: 18,
                    marginFooter: 18,
                    marginLeft: options.marginLeft,
                    marginRight,
                    defaultHeaderId: 'h-page-pos',
                },
                body: {
                    sectionBreaks: [{
                        sectionId: 'section_page_pos',
                        startIndex: bodyContent.length + 1,
                        defaultHeaderId: 'h-page-pos',
                    }],
                },
                headers: { 'h-page-pos': { headerId: 'h-page-pos', body: headerBody } },
                drawings: Object.fromEntries(options.drawings.map((item) => [item.id, {
                    unitId: 'test-doc',
                    subUnitId: 'test-doc',
                    drawingId: item.id,
                    title: '',
                    description: '',
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    layoutType: item.layoutType,
                    wrapText: WrapTextType.BOTH_SIDES,
                    docTransform: {
                        size: { width: item.width, height: item.height },
                        angle: 0,
                        positionH: item.positionH,
                        positionV: item.positionV,
                    },
                    behindDoc: BooleanNumber.FALSE,
                    distT: 0,
                    distB: 0,
                    distL: 0,
                    distR: 0,
                }])),
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (options.mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 4_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const data = skeleton.getSkeletonData()!;
                const page = data.pages[0];
                const header = data.skeHeaders.get('h-page-pos')?.get(page.headerLayoutKey ?? page.pageWidth);
                const headerLine = header?.sections[0]?.columns[0]?.lines[0];
                const bodyLine = page.sections[0]?.columns[0]?.lines[0];
                return {
                    headerDrawingLefts: Object.fromEntries(
                        [...(header?.skeDrawings.values() ?? [])].map((d) => [d.drawingId, { aLeft: d.aLeft, aTop: d.aTop }])
                    ),
                    headerLineTop: headerLine?.top,
                    bodyMarginTop: page.marginTop,
                    bodyLineTop: bodyLine?.top,
                    bodyLineDivides: bodyLine?.divides.map(({ left, width }) => ({ left, width })),
                };
            } finally {
                bed.injector.dispose();
            }
        };

        // Repro matrix: PAGE-positioned header banners spanning [marginLeft, marginLeft + 516] must match COLUMN-positioned ones
        // regardless of marginLeft (0, 42, 64), single vs dual images, and WRAP_TIGHT vs WRAP_SQUARE.
        for (const marginLeft of [0, 42, 64]) {
            for (const layoutType of [PositionedObjectLayoutType.WRAP_TIGHT, PositionedObjectLayoutType.WRAP_SQUARE]) {
                const dualDrawings = [
                    {
                        id: 'west',
                        width: 258,
                        height: 90,
                        layoutType,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: marginLeft },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 36 },
                    },
                    {
                        id: 'east',
                        width: 258,
                        height: 90,
                        layoutType,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: marginLeft + 258 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 36 },
                    },
                ];
                const syncRes = makeHeaderPageWrapCase({ marginLeft, mode: 'sync', drawings: dualDrawings });
                const incRes = makeHeaderPageWrapCase({ marginLeft, mode: 'incremental', drawings: dualDrawings });
                expect(incRes).toEqual(syncRes);
                expect(syncRes.headerDrawingLefts).toEqual({
                    west: { aLeft: 0, aTop: 36 },
                    east: { aLeft: 258, aTop: 36 },
                });
                expect(syncRes.bodyMarginTop).toBe(54);
                expect(syncRes.bodyLineTop).toBe(90);
                expect(syncRes.bodyLineDivides).toEqual([{ left: 0, width: 516 }]);
            }
        }

        // Single 516px PAGE-anchored header image clears the full column without leaving a fake marginLeft strip
        // and without pushing the non-overlapping header paragraph at y = 0 below aTop = 36.
        for (const headerText of ['', 'Header label']) {
            const singleTight = makeHeaderPageWrapCase({
                marginLeft: 42,
                headerText,
                mode: 'sync',
                drawings: [{
                    id: 'full',
                    width: 516,
                    height: 90,
                    layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 42 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 36 },
                }],
            });
            expect(singleTight.headerDrawingLefts.full).toEqual({ aLeft: 0, aTop: 36 });
            expect(singleTight.headerLineTop).toBe(0);
            expect(singleTight.bodyMarginTop).toBe(54);
            expect(singleTight.bodyLineTop).toBe(90);
            expect(singleTight.bodyLineDivides).toEqual([{ left: 0, width: 516 }]);
        }

        // PAGE horizontal alignment (CENTER/RIGHT) with asymmetric margins and PAGE vertical posOffset (54 -> aTop 36)
        // must both project against the physical host page rather than the 0-margin header story box.
        const asymmetric = makeHeaderPageWrapCase({
            marginLeft: 80,
            marginRight: 20, // pageWidth = 616 -> physical center = 308 -> content center = 228
            mode: 'sync',
            drawings: [{
                id: 'centered',
                width: 100,
                height: 90,
                layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.CENTER },
                positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 54 },
            }],
        });
        expect(asymmetric.headerDrawingLefts.centered).toEqual({ aLeft: 178, aTop: 36 });
        expect(asymmetric.bodyLineTop).toBe(0);
        expect(asymmetric.bodyLineDivides).toEqual([
            { left: 0, width: 178 },
            { left: 278, width: 238 },
        ]);

        // Two sections sharing the same headerId with identical pageWidth (600) but different marginLeft (42 vs 80)
        // must not reuse a stale header skeleton cache entry across margins.
        const twoSectionText = 'Section 1\r\nSection 2\r\n';
        const sharedHeaderStream = `${DataStreamTreeTokenType.CUSTOM_BLOCK}\r\n`;
        const sharedBed = createParagraphLayoutTestBed('', {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 600, height: 620 },
                marginTop: 54,
                marginBottom: 46,
                marginHeader: 18,
                marginFooter: 18,
                marginLeft: 42,
                marginRight: 42,
                defaultHeaderId: 'h-shared',
            },
            body: {
                dataStream: twoSectionText,
                textRuns: [{ st: 0, ed: twoSectionText.length, ts: {} }],
                paragraphs: [{ startIndex: 9 }, { startIndex: 20 }],
                sectionBreaks: [
                    {
                        sectionId: 'sec-1',
                        startIndex: 10,
                        pageSize: { width: 600, height: 620 },
                        marginLeft: 42,
                        marginRight: 42,
                        marginTop: 54,
                        marginBottom: 46,
                        marginHeader: 18,
                        marginFooter: 18,
                        defaultHeaderId: 'h-shared',
                    },
                    {
                        sectionId: 'sec-2',
                        startIndex: 21,
                        sectionType: SectionType.NEXT_PAGE,
                        pageSize: { width: 600, height: 620 },
                        marginLeft: 80,
                        marginRight: 40,
                        marginTop: 54,
                        marginBottom: 46,
                        marginHeader: 18,
                        marginFooter: 18,
                        defaultHeaderId: 'h-shared',
                    },
                ],
            },
            headers: {
                'h-shared': {
                    headerId: 'h-shared',
                    body: {
                        dataStream: sharedHeaderStream,
                        textRuns: [{ st: 0, ed: sharedHeaderStream.length, ts: {} }],
                        customBlocks: [{ startIndex: 0, blockId: 'shared-pic' }],
                        paragraphs: [{ startIndex: 1 }],
                        sectionBreaks: [{ startIndex: 2 }],
                    },
                },
            },
            drawings: {
                'shared-pic': {
                    unitId: 'test-doc',
                    subUnitId: 'test-doc',
                    drawingId: 'shared-pic',
                    title: '',
                    description: '',
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    wrapText: WrapTextType.BOTH_SIDES,
                    docTransform: {
                        size: { width: 100, height: 90 },
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 100 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 36 },
                    },
                    behindDoc: BooleanNumber.FALSE,
                    distT: 0,
                    distB: 0,
                    distL: 0,
                    distR: 0,
                },
            },
        });
        const sharedSkeleton = sharedBed.injector.get(DocumentSkeleton);
        try {
            sharedSkeleton.calculate();
            const data = sharedSkeleton.getSkeletonData()!;
            expect(data.pages).toHaveLength(2);
            const h1 = data.skeHeaders.get('h-shared')?.get(data.pages[0].headerLayoutKey ?? data.pages[0].pageWidth);
            const h2 = data.skeHeaders.get('h-shared')?.get(data.pages[1].headerLayoutKey ?? data.pages[1].pageWidth);
            expect(h1?.skeDrawings.get('shared-pic')?.aLeft).toBe(58);
            expect(h2?.skeDrawings.get('shared-pic')?.aLeft).toBe(20);
        } finally {
            sharedBed.injector.dispose();
        }

        // Footer PAGE-anchored drawing positioned near the top of the body (posOffset: 54) must project
        // through the footer's final measured storyOriginTop without losing horizontal or vertical alignment.
        const footerBody = {
            dataStream: `${DataStreamTreeTokenType.CUSTOM_BLOCK}Footer text\r\n`,
            textRuns: [{ st: 0, ed: 14, ts: {} }],
            customBlocks: [{ startIndex: 0, blockId: 'footer-page-banner' }],
            paragraphs: [{ startIndex: 12 }],
            sectionBreaks: [{ startIndex: 13 }],
        };
        const footerBed = createParagraphLayoutTestBed('Body text', {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 600, height: 620 },
                marginTop: 54,
                marginBottom: 46,
                marginHeader: 18,
                marginFooter: 18,
                marginLeft: 42,
                marginRight: 42,
                defaultFooterId: 'f-page-pos',
            },
            body: {
                sectionBreaks: [{
                    sectionId: 'section_footer_page_pos',
                    startIndex: 10,
                    defaultFooterId: 'f-page-pos',
                }],
            },
            footers: { 'f-page-pos': { footerId: 'f-page-pos', body: footerBody } },
            drawings: {
                'footer-page-banner': {
                    unitId: 'test-doc',
                    subUnitId: 'test-doc',
                    drawingId: 'footer-page-banner',
                    title: '',
                    description: '',
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    wrapText: WrapTextType.BOTH_SIDES,
                    docTransform: {
                        size: { width: 516, height: 90 },
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 42 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 54 },
                    },
                    behindDoc: BooleanNumber.FALSE,
                    distT: 0,
                    distB: 0,
                    distL: 0,
                    distR: 0,
                },
            },
        });
        const footerSkeleton = footerBed.injector.get(DocumentSkeleton);
        try {
            footerSkeleton.calculate();
            const data = footerSkeleton.getSkeletonData()!;
            const page = data.pages[0];
            const footer = data.skeFooters.get('f-page-pos')?.get(page.footerLayoutKey ?? page.pageWidth);
            expect(footer).toBeDefined();
            const drawing = footer!.skeDrawings.get('footer-page-banner')!;
            const expectedFooterOriginTop = page.pageHeight - footer!.height - footer!.marginBottom;
            expect(drawing.aLeft).toBe(0);
            expect(drawing.aTop).toBeCloseTo(54 - expectedFooterOriginTop, 2);
            expect(page.sections[0]?.columns[0]?.lines[0]?.top).toBeCloseTo(90, 2);
            expect(page.sections[0]?.columns[0]?.lines[0]?.divides.map(({ left, width }) => ({ left, width }))).toEqual([
                { left: 0, width: 516 },
            ]);
        } finally {
            footerBed.injector.dispose();
        }
    });

    it('normalizes PAGE-anchored floating tables in headers and footers across host page margins and footer height', () => {
        const T = DataStreamTreeTokenType;
        const makeStoryTable = (
            tableId: string,
            positionH: { relativeFrom: ObjectRelativeFromH; posOffset?: number; align?: AlignTypeH },
            positionV: { relativeFrom: ObjectRelativeFromV; posOffset?: number; align?: AlignTypeV },
            width = 120
        ) => ({
            tableId,
            align: 0,
            indent: { v: 0 },
            textWrap: TableTextWrapType.WRAP,
            dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
            position: { positionH, positionV },
            size: { type: TableSizeType.SPECIFIED, width: { v: width } },
            tableRows: [{ tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: width } } }], trHeight: { val: { v: 24 }, hRule: TableRowHeightRule.EXACT } }],
            tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: width } } }],
        });
        const makeStoryBodyWithTable = (tableId: string, trailingText: string) => {
            const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
            const dataStream = `${tableStream}\r${trailingText}\r\n`;
            return {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({
                    paragraphId: `${tableId}-p-${index}`,
                    startIndex: match.index,
                })),
                sectionBreaks: [
                    { sectionId: `${tableId}-cell`, startIndex: dataStream.indexOf('\n') },
                    { sectionId: `${tableId}-story`, startIndex: dataStream.length - 1 },
                ],
                tables: [{ tableId, startIndex: 0, endIndex: tableStream.length }],
            };
        };

        // Shared header across two sections with identical pageWidth (600) and different margins (42/42 vs 80/40)
        // plus a footer PAGE-anchored floating table whose vertical offset depends on measured footer height.
        const twoSectionText = 'Section 1\r\nSection 2\r\n';
        const runStoryTableCase = (mode: 'sync' | 'incremental') => {
            const bed = createParagraphLayoutTestBed('', {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 600, height: 620 },
                    marginTop: 54,
                    marginBottom: 46,
                    marginHeader: 18,
                    marginFooter: 18,
                    marginLeft: 42,
                    marginRight: 42,
                    defaultHeaderId: 'h-tbl',
                    defaultFooterId: 'f-tbl',
                },
                body: {
                    dataStream: twoSectionText,
                    textRuns: [{ st: 0, ed: twoSectionText.length, ts: {} }],
                    paragraphs: [{ startIndex: 9 }, { startIndex: 20 }],
                    sectionBreaks: [
                        {
                            sectionId: 'sec-tbl-1',
                            startIndex: 10,
                            pageSize: { width: 600, height: 620 },
                            marginLeft: 42,
                            marginRight: 42,
                            marginTop: 54,
                            marginBottom: 46,
                            marginHeader: 18,
                            marginFooter: 18,
                            defaultHeaderId: 'h-tbl',
                            defaultFooterId: 'f-tbl',
                        },
                        {
                            sectionId: 'sec-tbl-2',
                            startIndex: 21,
                            sectionType: SectionType.NEXT_PAGE,
                            pageSize: { width: 600, height: 620 },
                            marginLeft: 80,
                            marginRight: 40,
                            marginTop: 54,
                            marginBottom: 46,
                            marginHeader: 18,
                            marginFooter: 18,
                            defaultHeaderId: 'h-tbl',
                            defaultFooterId: 'f-tbl',
                        },
                    ],
                },
                headers: {
                    'h-tbl': {
                        headerId: 'h-tbl',
                        body: makeStoryBodyWithTable('hdr-wrap-tbl', 'Header line'),
                        tableSource: {
                            'hdr-wrap-tbl': makeStoryTable(
                                'hdr-wrap-tbl',
                                { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 100 },
                                { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 54 }
                            ),
                        },
                    },
                },
                footers: {
                    'f-tbl': {
                        footerId: 'f-tbl',
                        body: makeStoryBodyWithTable('ftr-wrap-tbl', 'Footer line'),
                        tableSource: {
                            'ftr-wrap-tbl': makeStoryTable(
                                'ftr-wrap-tbl',
                                { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 100 },
                                { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 540 }
                            ),
                        },
                    },
                },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 4_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const data = skeleton.getSkeletonData()!;
                expect(data.pages).toHaveLength(2);
                const [page1, page2] = data.pages;
                const h1 = data.skeHeaders.get('h-tbl')?.get(page1.headerLayoutKey ?? page1.pageWidth);
                const h2 = data.skeHeaders.get('h-tbl')?.get(page2.headerLayoutKey ?? page2.pageWidth);
                const f1 = data.skeFooters.get('f-tbl')?.get(page1.footerLayoutKey ?? page1.pageWidth);
                const f2 = data.skeFooters.get('f-tbl')?.get(page2.footerLayoutKey ?? page2.pageWidth);
                expect(h1).toBeDefined();
                expect(h2).toBeDefined();
                expect(f1).toBeDefined();
                expect(f2).toBeDefined();
                expect(f1!.height).toBeGreaterThan(0);
                expect(f2!.height).toBeGreaterThan(0);
                const ht1 = [...h1!.skeTables.values()][0];
                const ht2 = [...h2!.skeTables.values()][0];
                const ft1 = [...f1!.skeTables.values()][0];
                const ft2 = [...f2!.skeTables.values()][0];
                const footerOrigin1 = page1.pageHeight - f1!.height - f1!.marginBottom;
                const footerOrigin2 = page2.pageHeight - f2!.height - f2!.marginBottom;
                return {
                    h1Left: ht1.left,
                    h1Top: ht1.top,
                    h2Left: ht2.left,
                    h2Top: ht2.top,
                    f1Left: ft1.left,
                    f1PhysicalTop: footerOrigin1 + ft1.top,
                    f2Left: ft2.left,
                    f2PhysicalTop: footerOrigin2 + ft2.top,
                };
            } finally {
                bed.injector.dispose();
            }
        };

        const syncRes = runStoryTableCase('sync');
        const incRes = runStoryTableCase('incremental');
        expect(incRes).toEqual(syncRes);
        expect(syncRes.h1Left).toBe(58);
        expect(syncRes.h1Top).toBe(36);
        expect(syncRes.h2Left).toBe(20);
        expect(syncRes.h2Top).toBe(36);
        expect(syncRes.f1Left).toBe(58);
        expect(syncRes.f1PhysicalTop).toBeCloseTo(540, 2);
        expect(syncRes.f2Left).toBe(20);
        expect(syncRes.f2PhysicalTop).toBeCloseTo(540, 2);
    });

    it('commits LINE-anchored floating drawings when the final paragraph contains only the float', () => {
        const runFloatOnlyLastParagraphCase = (
            flavor: DocumentFlavor,
            layoutType: PositionedObjectLayoutType,
            mode: 'sync' | 'incremental'
        ) => {
            const content = `First paragraph\r${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: flavor,
                    pageSize: { width: 500, height: 600 },
                    marginTop: 40,
                    marginBottom: 40,
                    marginLeft: 40,
                    marginRight: 40,
                },
                body: {
                    customBlocks: [{ startIndex: 16, blockId: 'line-float' }],
                    paragraphs: [{ startIndex: 15 }, { startIndex: 17 }],
                    sectionBreaks: [{ startIndex: 18 }],
                },
                drawings: {
                    'line-float': {
                        unitId: 'test-doc',
                        subUnitId: 'test-doc',
                        drawingId: 'line-float',
                        title: '',
                        description: '',
                        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                        layoutType,
                        wrapText: WrapTextType.BOTH_SIDES,
                        docTransform: {
                            size: { width: 80, height: 40 },
                            angle: 0,
                            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 20 },
                            positionV: { relativeFrom: ObjectRelativeFromV.LINE, posOffset: 5 },
                        },
                        behindDoc: BooleanNumber.FALSE,
                        distT: 0,
                        distB: 0,
                        distL: 0,
                        distR: 0,
                    },
                },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 4_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const page = skeleton.getSkeletonData()!.pages[0];
                const drawing = page.skeDrawings.get('line-float');
                const lastLine = page.sections[0].columns[0].lines.slice(-1)[0];
                return {
                    hasDrawing: drawing != null,
                    aLeft: drawing?.aLeft,
                    aTop: drawing?.aTop,
                    expectedTop: lastLine.top + 5,
                };
            } finally {
                bed.injector.dispose();
            }
        };

        for (const flavor of [DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN]) {
            for (const layoutType of [PositionedObjectLayoutType.WRAP_NONE, PositionedObjectLayoutType.WRAP_SQUARE]) {
                const syncRes = runFloatOnlyLastParagraphCase(flavor, layoutType, 'sync');
                const incRes = runFloatOnlyLastParagraphCase(flavor, layoutType, 'incremental');
                expect(incRes).toEqual(syncRes);
                expect(syncRes.hasDrawing).toBe(true);
                expect(syncRes.aLeft).toBe(20);
                expect(syncRes.aTop).toBe(syncRes.expectedTop);
            }
        }

        // A LINE-anchored float followed by a taller text run on the same final line must reflect the expanded line height.
        const expandedContent = `${DataStreamTreeTokenType.CUSTOM_BLOCK}a BIG`;
        const expandedBed = createParagraphLayoutTestBed(expandedContent, {
            documentStyle: {
                documentFlavor: DocumentFlavor.MODERN,
                pageSize: { width: 500, height: 600 },
                marginTop: 40,
                marginBottom: 40,
                marginLeft: 40,
                marginRight: 40,
            },
            body: {
                textRuns: [
                    { st: 0, ed: 3, ts: { fs: 10 } },
                    { st: 3, ed: expandedContent.length + 2, ts: { fs: 30 } },
                ],
                customBlocks: [{ startIndex: 0, blockId: 'line-bottom' }],
                paragraphs: [{ startIndex: expandedContent.length }],
                sectionBreaks: [{ startIndex: expandedContent.length + 1 }],
            },
            drawings: {
                'line-bottom': {
                    unitId: 'test-doc',
                    subUnitId: 'test-doc',
                    drawingId: 'line-bottom',
                    title: '',
                    description: '',
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    docTransform: {
                        size: { width: 20, height: 10 },
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 10 },
                        positionV: { relativeFrom: ObjectRelativeFromV.LINE, align: AlignTypeV.BOTTOM },
                    },
                    behindDoc: BooleanNumber.FALSE,
                    distT: 0,
                    distB: 0,
                    distL: 0,
                    distR: 0,
                },
            },
        });
        const expandedSkeleton = expandedBed.injector.get(DocumentSkeleton);
        try {
            expandedSkeleton.calculate();
            const page = expandedSkeleton.getSkeletonData()!.pages[0];
            const line = page.sections[0].columns[0].lines[0];
            const drawing = page.skeDrawings.get('line-bottom');
            expect(drawing).toBeDefined();
            expect(drawing!.aTop).toBeCloseTo(line.top + line.lineHeight - 10, 4);
        } finally {
            expandedBed.injector.dispose();
        }
    });

    it('applies run text position ts.pos to inline pictures in traditional documents without clipping', () => {
        const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 600, height: 800 },
                marginLeft: 0,
                marginRight: 0,
                marginTop: 0,
                marginBottom: 0,
            },
            body: {
                paragraphs: [{ startIndex: content.length, paragraphId: 'p0' }],
                customBlocks: [
                    { startIndex: 0, blockId: 'raised' },
                    { startIndex: 1, blockId: 'tall' },
                ],
                textRuns: [
                    { st: 0, ed: 1, ts: { fs: 11, pos: 44 } },
                    { st: 1, ed: 2, ts: { fs: 11 } },
                ],
            },
            drawings: {
                raised: {
                    drawingId: 'raised',
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        size: { width: 100, height: 78.75 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
                tall: {
                    drawingId: 'tall',
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        size: { width: 100, height: 142.56 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        angle: 0,
                    },
                },
            },
        });
        const skeleton = bed.injector.get(DocumentSkeleton);
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const raised = page.skeDrawings.get('raised')!;
            const tall = page.skeDrawings.get('tall')!;
            // 44 pt = 58.6667 px raise reduces the 63.81 px top gap to 5.1433 px.
            expect(raised.aTop - tall.aTop).toBeCloseTo(142.56 - (78.75 + 44 * 4 / 3), 2);
            expect(raised.aTop).toBeGreaterThanOrEqual(0);
            expect(tall.aTop).toBeGreaterThanOrEqual(0);
        } finally {
            bed.injector.dispose();
        }
    });

    it('expands line ascent/descent for standalone raised and lowered inline pictures in traditional documents', () => {
        for (const pos of [44, -15, 0]) {
            const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 400, height: 800 },
                    marginLeft: 0,
                    marginRight: 0,
                    marginTop: 0,
                    marginBottom: 0,
                },
                body: {
                    paragraphs: [{ startIndex: content.length, paragraphId: 'p0' }],
                    customBlocks: [{ startIndex: 0, blockId: 'pic' }],
                    textRuns: [{ st: 0, ed: 1, ts: { fs: 11, pos } }],
                },
                drawings: {
                    pic: {
                        drawingId: 'pic',
                        layoutType: PositionedObjectLayoutType.INLINE,
                        docTransform: {
                            size: { width: 80, height: 60 },
                            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                            angle: 0,
                        },
                    },
                },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                skeleton.calculate();
                const page = skeleton.getSkeletonData()!.pages[0];
                const line = page.sections[0].columns[0].lines[0];
                const pic = page.skeDrawings.get('pic')!;
                expect(pic.aTop).toBeGreaterThanOrEqual(-1e-6);
                expect(pic.aTop + pic.height).toBeLessThanOrEqual(line.top + line.lineHeight + 0.01);
            } finally {
                bed.injector.dispose();
            }
        }
    });

    it('keeps inline pictures unshifted in modern documents even when renderConfig.applyTextPosition is enabled', () => {
        const measureModernPicture = (pos: number) => {
            const content = `${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.MODERN,
                    pageSize: { width: 400, height: 800 },
                    marginLeft: 0,
                    marginRight: 0,
                    marginTop: 0,
                    marginBottom: 0,
                    renderConfig: {
                        applyTextPosition: BooleanNumber.TRUE,
                    } as never,
                },
                body: {
                    paragraphs: [{ startIndex: content.length, paragraphId: 'p0' }],
                    customBlocks: [{ startIndex: 0, blockId: 'pic' }],
                    textRuns: [{ st: 0, ed: 1, ts: { fs: 11, pos } }],
                },
                drawings: {
                    pic: {
                        drawingId: 'pic',
                        layoutType: PositionedObjectLayoutType.INLINE,
                        docTransform: {
                            size: { width: 80, height: 60 },
                            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                            angle: 0,
                        },
                    },
                },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                skeleton.calculate();
                const page = skeleton.getSkeletonData()!.pages[0];
                const line = page.sections[0].columns[0].lines[0];
                const pic = page.skeDrawings.get('pic')!;
                return { aTop: pic.aTop, lineHeight: line.lineHeight };
            } finally {
                bed.injector.dispose();
            }
        };

        const baseline = measureModernPicture(0);
        const raised = measureModernPicture(44);
        expect(raised.aTop).toBeCloseTo(baseline.aTop, 4);
        expect(raised.lineHeight).toBeCloseTo(baseline.lineHeight, 4);
    });

    it('strips normalized Symbol/Wingdings fonts on real DocumentSkeleton list glyphs while preserving unremapped symbol bullets', () => {
        const p1 = 'First item';
        const p2 = 'Second item';
        const p3 = 'Third item';
        const content = `${p1}\r${p2}\r${p3}`;
        const p1End = p1.length;
        const p2End = p1End + 1 + p2.length;
        const p3End = content.length;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 400, height: 600 },
                marginLeft: 20,
                marginRight: 20,
                marginTop: 20,
                marginBottom: 20,
            },
            body: {
                paragraphs: [
                    {
                        startIndex: p1End,
                        paragraphId: 'p1',
                        bullet: { listId: 'l-symbol', listType: 'list-symbol', nestingLevel: 0 },
                    },
                    {
                        startIndex: p2End,
                        paragraphId: 'p2',
                        bullet: { listId: 'l-wingdings', listType: 'list-wingdings', nestingLevel: 0 },
                    },
                    {
                        startIndex: p3End,
                        paragraphId: 'p3',
                        bullet: { listId: 'l-unremapped', listType: 'list-unremapped', nestingLevel: 0 },
                    },
                ],
                textRuns: [
                    { st: 0, ed: p1End + 1, ts: { ff: 'Calibri', fs: 11 } },
                    { st: p1End + 1, ed: p2End + 1, ts: { fs: 11 } },
                    { st: p2End + 1, ed: p3End + 1, ts: { ff: 'Calibri', fs: 11 } },
                ],
            },
            lists: {
                'list-symbol': {
                    listType: 'list-symbol',
                    nestingLevel: [{
                        bulletAlignment: 0,
                        glyphFormat: '%1',
                        glyphSymbol: '\uF0B7',
                        startNumber: 1,
                        textStyle: { ff: 'Symbol', fs: 11 },
                    }],
                },
                'list-wingdings': {
                    listType: 'list-wingdings',
                    nestingLevel: [{
                        bulletAlignment: 0,
                        glyphFormat: '%1',
                        glyphSymbol: '\u00D8',
                        startNumber: 1,
                        textStyle: { ff: 'Wingdings', fs: 11 },
                    }],
                },
                'list-unremapped': {
                    listType: 'list-unremapped',
                    nestingLevel: [{
                        bulletAlignment: 0,
                        glyphFormat: '%1',
                        glyphSymbol: 'p',
                        startNumber: 1,
                        textStyle: { ff: 'Wingdings', fs: 11 },
                    }],
                },
            },
        });
        const skeleton = bed.injector.get(DocumentSkeleton);
        try {
            skeleton.calculate();
            const columnLines = skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines;
            const listGlyphs = columnLines
                .flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup))
                .filter((glyph) => glyph.glyphType === GlyphType.LIST);
            expect(listGlyphs).toHaveLength(3);

            expect(listGlyphs[0].content).toBe('\u2022');
            expect(listGlyphs[0].ts?.ff).toBe('Symbol');
            expect(listGlyphs[0].fontStyle?.fontFamily).toContain('Calibri');
            expect(listGlyphs[0].fontStyle?.fontString.toLowerCase()).not.toContain('symbol');

            expect(listGlyphs[1].content).toBe('\u27A2');
            expect(listGlyphs[1].ts?.ff).toBe('Wingdings');
            expect(listGlyphs[1].fontStyle?.fontFamily.toLowerCase()).not.toContain('wingdings');
            expect(listGlyphs[1].fontStyle?.fontString.toLowerCase()).not.toContain('wingdings');

            expect(listGlyphs[2].content).toBe('p');
            expect(listGlyphs[2].ts?.ff).toBe('Wingdings');
            expect(listGlyphs[2].fontStyle?.fontFamily).toContain('Wingdings');
            expect(listGlyphs[2].fontStyle?.fontString).toContain('Wingdings');
        } finally {
            bed.injector.dispose();
        }
    });

    it('keeps a COLUMN-relative WRAP_TOP_AND_BOTTOM float on a cross-page right column at x=220 and wraps only the right column', () => {
        const runCase = (
            positionH: { relativeFrom: ObjectRelativeFromH; posOffset?: number; align?: AlignTypeH },
            positionV: { relativeFrom: ObjectRelativeFromV; posOffset: number },
            mode: 'sync' | 'incremental'
        ) => {
            const prefix = `${'word '.repeat(78)}end `;
            const customBlockIndex = prefix.length;
            const content = `${prefix}${DataStreamTreeTokenType.CUSTOM_BLOCK}`;
            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 420, height: 100 },
                    marginTop: 0,
                    marginBottom: 0,
                    marginLeft: 0,
                    marginRight: 0,
                },
                body: {
                    paragraphs: [{
                        startIndex: content.length,
                        paragraphId: 'p-cross-page-col',
                        paragraphStyle: {
                            lineSpacing: 20,
                            spacingRule: SpacingRule.EXACT,
                            snapToGrid: BooleanNumber.FALSE,
                        },
                    }],
                    sectionBreaks: [{
                        startIndex: content.length + 1,
                        sectionId: 'sec-cross-page-col',
                        columnProperties: [
                            { width: 200, paddingEnd: 20 },
                            { width: 200, paddingEnd: 0 },
                        ],
                        columnSeparatorType: ColumnSeparatorType.NONE,
                    }],
                    customBlocks: [{ startIndex: customBlockIndex, blockId: 'col-float' }],
                },
                drawings: {
                    'col-float': {
                        unitId: 'test-doc',
                        subUnitId: 'test-doc',
                        drawingId: 'col-float',
                        title: '',
                        description: '',
                        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                        layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                        wrapText: WrapTextType.BOTH_SIDES,
                        docTransform: {
                            size: { width: 80, height: 20 },
                            angle: 0,
                            positionH,
                            positionV,
                        },
                        behindDoc: BooleanNumber.FALSE,
                        distT: 0,
                        distB: 0,
                        distL: 0,
                        distR: 0,
                    },
                },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 4_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const pages = skeleton.getSkeletonData()!.pages;
                const page2 = pages[1];
                const drawing = page2.skeDrawings.get('col-float')!;
                const leftColumn = page2.sections[0].columns[0];
                const rightColumn = page2.sections[0].columns[1];
                return {
                    pageCount: pages.length,
                    drawing: {
                        aLeft: drawing.aLeft,
                        aTop: drawing.aTop,
                        columnLeft: drawing.columnLeft,
                        isPageBreak: drawing.isPageBreak,
                    },
                    leftColumnLineTops: leftColumn.lines.map((line) => line.top),
                    rightColumnLineTops: rightColumn.lines.map((line) => line.top),
                    rightColumnText: rightColumn.lines
                        .flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup))
                        .filter((glyph) => glyph.streamType !== DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.streamType !== DataStreamTreeTokenType.PARAGRAPH)
                        .map((glyph) => glyph.content)
                        .join(''),
                };
            } finally {
                bed.injector.dispose();
            }
        };

        for (const relativeFromV of [ObjectRelativeFromV.PARAGRAPH, ObjectRelativeFromV.LINE] as const) {
            const offsetSync = runCase(
                { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                { relativeFrom: relativeFromV, posOffset: 0 },
                'sync'
            );
            const offsetInc = runCase(
                { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                { relativeFrom: relativeFromV, posOffset: 0 },
                'incremental'
            );
            const alignControl = runCase(
                { relativeFrom: ObjectRelativeFromH.COLUMN, align: AlignTypeH.LEFT },
                { relativeFrom: relativeFromV, posOffset: 0 },
                'sync'
            );

            expect(offsetInc).toEqual(offsetSync);
            expect(offsetSync).toEqual(alignControl);
            expect(offsetSync.pageCount).toBe(2);
            expect(offsetSync.drawing).toMatchObject({
                aLeft: 220,
                columnLeft: 220,
                isPageBreak: true,
            });
            // Left column keeps all 5 undisturbed lines; right column wraps around the right-column float.
            expect(offsetSync.leftColumnLineTops).toEqual([0, 20, 40, 60, 80]);
            if (relativeFromV === ObjectRelativeFromV.PARAGRAPH) {
                expect(offsetSync.drawing.aTop).toBe(0);
                expect(offsetSync.rightColumnLineTops).toEqual([20]);
            } else {
                expect(offsetSync.drawing.aTop).toBe(20);
                expect(offsetSync.rightColumnLineTops).toEqual([0]);
            }
            expect(offsetSync.rightColumnText.trim()).toContain('end');
        }
    });

    it('keeps a COLUMN-relative floating table on a cross-page right column at its column origin', () => {
        const T = DataStreamTreeTokenType;
        const prefix = `${'word '.repeat(75)}end`;
        const cellStream = `T${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${cellStream}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const content = `${prefix}${T.PARAGRAPH}${tableStream}`;
        const tableStart = content.indexOf(T.TABLE_START);
        const tableEnd = content.indexOf(T.TABLE_END) + 1;
        const cellParagraphIndex = tableStart + 3 + 1;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 420, height: 100 },
                marginTop: 0,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
            },
            body: {
                paragraphs: [
                    {
                        startIndex: prefix.length,
                        paragraphId: 'p-before-table',
                        paragraphStyle: {
                            lineSpacing: 20,
                            spacingRule: SpacingRule.EXACT,
                            snapToGrid: BooleanNumber.FALSE,
                        },
                    },
                    {
                        startIndex: cellParagraphIndex,
                        paragraphId: 'p-cell',
                        paragraphStyle: {
                            lineSpacing: 20,
                            spacingRule: SpacingRule.EXACT,
                            snapToGrid: BooleanNumber.FALSE,
                        },
                    },
                    {
                        startIndex: content.length,
                        paragraphId: 'p-after-table',
                        paragraphStyle: {
                            lineSpacing: 20,
                            spacingRule: SpacingRule.EXACT,
                            snapToGrid: BooleanNumber.FALSE,
                        },
                    },
                ],
                sectionBreaks: [{
                    startIndex: content.length + 1,
                    sectionId: 'sec-cross-page-table',
                    columnProperties: [
                        { width: 200, paddingEnd: 20 },
                        { width: 200, paddingEnd: 0 },
                    ],
                    columnSeparatorType: ColumnSeparatorType.NONE,
                }],
                tables: [{ tableId: 'float-tbl-col', startIndex: tableStart, endIndex: tableEnd }],
            },
            tableSource: {
                'float-tbl-col': {
                    tableId: 'float-tbl-col',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.WRAP,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    },
                    dist: { distB: 0, distL: 0, distR: 0, distT: 0 },
                    cellMargin: { start: { v: 0 }, end: { v: 0 }, top: { v: 0 }, bottom: { v: 0 } },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 80 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 80 } } }],
                    tableRows: [{
                        tableCells: [{
                            rowSpan: 1,
                            columnSpan: 1,
                            margin: { start: { v: 0 }, end: { v: 0 }, top: { v: 0 }, bottom: { v: 0 } },
                        }],
                        trHeight: { val: { v: 20 }, hRule: TableRowHeightRule.EXACT },
                        cantSplit: BooleanNumber.FALSE,
                        isFirstRow: BooleanNumber.TRUE,
                        repeatHeaderRow: BooleanNumber.FALSE,
                    }],
                },
            },
        });
        const skeleton = bed.injector.get(DocumentSkeleton);
        try {
            skeleton.calculate();
            const page2 = skeleton.getSkeletonData()!.pages[1];
            const placedTable = [...page2.skeTables.values()][0];
            expect(placedTable).toBeDefined();
            expect(placedTable.left).toBe(220);
        } finally {
            bed.injector.dispose();
        }
    });

    it('keeps first-column traditional indented floats at a margin-invariant page X across sync, incremental, later-paragraph, and appended-line paths', () => {
        const T = DataStreamTreeTokenType;
        const runLayout = (marginLeft: number, mode: 'sync' | 'incremental') => {
            const p0 = `${T.CUSTOM_BLOCK}`;
            const p1 = 'Indented body';
            const p2 = `Appended ${T.CUSTOM_BLOCK}tail`;
            const content = `${p0}${T.PARAGRAPH}${p1}${T.PARAGRAPH}${p2}`;
            const p0End = p0.length;
            const p1End = p0End + 1 + p1.length;
            const p2End = content.length;
            const appendedBlockOffset = p1End + 1 + 'Appended '.length;

            const bed = createParagraphLayoutTestBed(content, {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 600, height: 400 },
                    marginTop: 20,
                    marginBottom: 20,
                    marginLeft,
                    marginRight: 20,
                },
                body: {
                    customBlocks: [
                        { startIndex: 0, blockId: 'lead-picture' },
                        { startIndex: appendedBlockOffset, blockId: 'appended-picture' },
                    ],
                    paragraphs: [
                        { startIndex: p0End, paragraphId: 'p-lead-anchor' },
                        {
                            startIndex: p1End,
                            paragraphId: 'p-indented-body',
                            paragraphStyle: { indentStart: { v: 180 } },
                        },
                        {
                            startIndex: p2End,
                            paragraphId: 'p-appended-anchor',
                            paragraphStyle: { indentStart: { v: 180 } },
                        },
                    ],
                },
                drawings: {
                    'lead-picture': {
                        unitId: 'test',
                        subUnitId: 'test',
                        drawingId: 'lead-picture',
                        title: '',
                        description: '',
                        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                        layoutType: PositionedObjectLayoutType.WRAP_NONE,
                        behindDoc: BooleanNumber.TRUE,
                        docTransform: {
                            size: { width: 80, height: 40 },
                            angle: 0,
                            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 33 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        },
                    },
                    'appended-picture': {
                        unitId: 'test',
                        subUnitId: 'test',
                        drawingId: 'appended-picture',
                        title: '',
                        description: '',
                        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                        layoutType: PositionedObjectLayoutType.WRAP_NONE,
                        behindDoc: BooleanNumber.TRUE,
                        docTransform: {
                            size: { width: 80, height: 40 },
                            angle: 0,
                            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 33 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        },
                    },
                },
            });
            const skeleton = bed.injector.get(DocumentSkeleton);
            try {
                if (mode === 'sync') {
                    skeleton.calculate();
                } else {
                    const generation = skeleton.startIncrementalLayout();
                    let progress = skeleton.stepIncrementalLayout(generation, 0);
                    for (let step = 0; step < 1_000 && !progress.complete && !progress.cancelled; step++) {
                        progress = skeleton.stepIncrementalLayout(generation, 0);
                    }
                    expect(progress).toMatchObject({ complete: true, cancelled: false });
                }
                const page = skeleton.getSkeletonData()!.pages[0];
                const lead = page.skeDrawings.get('lead-picture')!;
                const appended = page.skeDrawings.get('appended-picture')!;
                return {
                    leadALeft: lead.aLeft,
                    leadPageX: lead.aLeft + page.marginLeft,
                    appendedALeft: appended.aLeft,
                    appendedPageX: appended.aLeft + page.marginLeft,
                };
            } finally {
                bed.injector.dispose();
            }
        };

        for (const mode of ['sync', 'incremental'] as const) {
            expect(runLayout(0, mode)).toEqual({
                leadALeft: 213,
                leadPageX: 213,
                appendedALeft: 213,
                appendedPageX: 213,
            });
            expect(runLayout(113, mode)).toEqual({
                leadALeft: 100,
                leadPageX: 213,
                appendedALeft: 100,
                appendedPageX: 213,
            });
        }
    });
});

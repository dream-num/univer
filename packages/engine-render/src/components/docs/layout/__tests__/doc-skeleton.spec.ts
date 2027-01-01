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

import type { IDocumentData, IObjectPositionV, IParagraph } from '@univerjs/core';
import {
    AlignTypeH,
    AlignTypeV,
    BooleanNumber,
    ColumnLayoutType,
    ColumnResponsiveType,
    ColumnSeparatorType,
    createDocumentModelWithStyle,
    CustomRangeType,
    DashStyleType,
    DataStreamTreeTokenType,
    DocumentDataModel,
    DocumentFlavor,
    DrawingTypeEnum,
    GridType,
    HorizontalAlign,
    JSONX,
    LocaleService,
    LocaleType,
    NamedStyleType,
    NumberUnitType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PageOrientType,
    PositionedObjectLayoutType,
    PRESET_LIST_TYPE,
    PresetListType,
    SectionType,
    SpacingRule,
    TableAlignmentType,
    TableRowHeightRule,
    TableSizeType,
    TableTextWrapType,
    TabStopAlignment,
    TabStopLeader,
    TextX,
    Tools,
    Univer,
    VerticalAlignmentType,
    WrapStrategy,
    WrapTextType,
} from '@univerjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IDocumentSkeletonPage } from '../../../../basics/i-document-skeleton-cached';
import type { IDocumentLayoutSnapshot } from '../../document-layout-presentation';
import type { IDocumentLayoutPageGeometryPublication } from '../document-layout-publication';
import { DocumentSkeletonPageType, GlyphType, PageLayoutType } from '../../../../basics/i-document-skeleton-cached';
import { Vector2 } from '../../../../basics/vector2';
import { setDocsCustomBlockRenderViewportProvider } from '../../custom-block-render-viewport';
import { registerDocumentLayoutPresentation } from '../../document-layout-presentation';
import { registerDocumentReferenceLayoutResolver } from '../../document-reference-layout';
import { setDocsTableRenderViewportProvider } from '../../table-render-viewport';
import { DocumentViewModel } from '../../view-model/document-view-model';
import {
    createDocumentLayoutTestBed,
    createParagraphLayoutTestBed,
    createUnequalColumnTableTestBed,
} from '../block/paragraph/__tests__/create-paragraph-layout-test-bed';
import { DocumentSkeleton } from '../doc-skeleton';
import { hydrateDocumentSkeletonPageMaterializationPlaceholder, serializeDocumentSkeletonContinuousBlock, serializeDocumentSkeletonPage } from '../document-layout-page-patch';
import { Hyphen } from '../hyphenation/hyphen';
import { Lang } from '../hyphenation/lang';
import { PATTERN_LOADERS } from '../hyphenation/pattern-loaders.gen';
import * as CellLayout from '../model/page';
import { FontCache } from '../shaping-engine/font-cache';

function mockCanvasTextMetrics(baseFontSize = 11, advance = 8) {
    Reflect.set(FontCache, '_context', null);
    FontCache.invalidateMetrics(() => true);
    return vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        font: '',
        measureText(this: CanvasRenderingContext2D, text: string) {
            const size = this.font.match(/([\d.]+)(px|pt)/);
            const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : baseFontSize;
            return {
                width: text.length * advance * points / baseFontSize,
                fontBoundingBoxAscent: 8 * points / baseFontSize,
                fontBoundingBoxDescent: 2 * points / baseFontSize,
                actualBoundingBoxAscent: 8 * points / baseFontSize,
                actualBoundingBoxDescent: 2 * points / baseFontSize,
            };
        },
    } as unknown as CanvasRenderingContext2D);
}

function normalizeSkeleton(value: unknown): unknown {
    if (typeof value === 'number' && Object.is(value, -0)) {
        return 0;
    }
    if (value instanceof Map) {
        return [...value.entries()]
            .sort(([left], [right]) => String(left).localeCompare(String(right)))
            .map(([key, entryValue]) => [key, normalizeSkeleton(entryValue)]);
    }
    if (Array.isArray(value)) {
        return value.map(normalizeSkeleton);
    }
    if (value != null && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value)
                .filter(([key]) => key !== 'parent')
                .map(([key, entryValue]) => [key, normalizeSkeleton(entryValue)])
        );
    }
    return value;
}

function completeIncrementalLayout(skeleton: DocumentSkeleton, anchor?: number) {
    const generation = skeleton.startIncrementalLayout({
        reason: anchor == null ? 'initial' : 'edit',
        anchor,
    });
    let progress = skeleton.stepIncrementalLayout(generation, 0);
    for (let step = 0; step < 20_000 && !progress.complete; step++) {
        progress = skeleton.stepIncrementalLayout(generation, 0);
    }

    expect(progress).toMatchObject({ complete: true, cancelled: false });
    return progress;
}

function createSkeletonDrawing(drawingId: string, unitId: string) {
    return {
        drawingId,
        aLeft: 0,
        aTop: 0,
        width: 100,
        height: 50,
        angle: 0,
        initialState: true,
        drawingOrigin: {
            drawingId,
            drawingType: DrawingTypeEnum.DRAWING_BLOCK,
            unitId,
            subUnitId: unitId,
            docTransform: {
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                size: { width: 100, height: 50 },
            },
            layoutType: PositionedObjectLayoutType.INLINE,
        },
        columnLeft: 0,
        isPageBreak: false,
        lineTop: 0,
        lineHeight: 50,
        blockAnchorTop: 0,
        customBlockRenderViewport: { contentHeight: 50, viewportHeight: 10, viewScale: 1 },
    };
}

function expectIncrementalSkeletonToEqualSynchronous(
    snapshot: ConstructorParameters<typeof DocumentDataModel>[0],
    localeService: LocaleService,
    anchor?: number
) {
    const synchronous = DocumentSkeleton.create(
        new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot))),
        localeService
    );
    const incremental = DocumentSkeleton.create(
        new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot))),
        localeService
    );

    synchronous.calculate();
    completeIncrementalLayout(incremental, anchor);
    expect(normalizeSkeleton(incremental.getSkeletonData())).toEqual(normalizeSkeleton(synchronous.getSkeletonData()));

    incremental.dispose();
    synchronous.dispose();
}

function createPage(type: DocumentSkeletonPageType, st: number, tableId = '') {
    const listGlyph = { st, ed: st, count: 1, width: 3, left: 0, xOffset: 0, content: '•', glyphType: GlyphType.LIST } as any;
    const glyphA = { st: st + 1, ed: st + 1, count: 1, width: 4, left: 3, xOffset: 0, content: 'A', glyphType: GlyphType.WORD } as any;
    const glyphB = { st: st + 2, ed: st + 3, count: 2, width: 7, left: 7, xOffset: 0, content: 'BC', glyphType: GlyphType.WORD } as any;

    const divide = {
        st,
        ed: st + 3,
        glyphGroup: [listGlyph, glyphA, glyphB],
    } as any;
    const line = {
        st,
        ed: st + 3,
        top: 0,
        lineHeight: 20,
        divides: [divide],
    } as any;
    const column = {
        st,
        ed: st + 3,
        left: 0,
        width: 120,
        lines: [line],
    } as any;
    const section = {
        st,
        ed: st + 3,
        top: 0,
        width: 120,
        height: 60,
        columns: [column],
    } as any;
    const page = {
        type,
        st,
        ed: st + 3,
        pageWidth: 200,
        width: 200,
        height: 80,
        marginTop: 10,
        marginBottom: 10,
        marginLeft: 5,
        marginRight: 5,
        headerId: 'header-seg',
        footerId: 'footer-seg',
        tableId,
        sections: [section],
        skeTables: new Map(),
        skeColumnGroups: new Map(),
    } as any;

    divide.parent = line;
    line.parent = column;
    column.parent = section;
    section.parent = page;
    listGlyph.parent = divide;
    glyphA.parent = divide;
    glyphB.parent = divide;

    return {
        page,
        section,
        column,
        line,
        divide,
        glyphs: { listGlyph, glyphA, glyphB },
    };
}

function createPresentationModel(layout: IDocumentLayoutSnapshot): DocumentDataModel {
    const privateKeys = new Set([
        'fontRenderScale',
        'textSkewX',
        'textAdvance',
        'customGlyphKey',
        'customGlyphGroup',
        'lineAscent',
        'lineDescent',
        'textPaintOffsets',
        'fontMetricScaleEnabled',
        'topAlignExactLineSpacing',
        'useTextInkForHitTesting',
        'preservePunctuationSpacing',
        'applyTextPosition',
        'paintTextOutline',
        'fixedTabStops',
        'horizontalPadding',
        'minHeight',
        'clipContent',
        'topOffset',
    ]);
    const model = new DocumentDataModel(JSON.parse(JSON.stringify(layout, (key, value) => (
        privateKeys.has(key) ? undefined : value
    ))));
    registerDocumentLayoutPresentation(model, {
        getSnapshot: () => layout,
        captureState: () => undefined,
        applyActions: () => {},
        restoreState: () => {},
    });
    return model;
}

describe('doc skeleton', () => {
    it('invalidates only requested font measurements before laying out loaded fonts again', () => {
        const univer = new Univer();
        const model = createPresentationModel({
            id: 'font-loading-layout',
            body: {
                dataStream: 'A\r\n',
                paragraphs: [{ startIndex: 1, paragraphId: 'font-loading-paragraph' }],
                sectionBreaks: [{ startIndex: 2, sectionId: 'font-loading-section' }],
            },
            documentStyle: { pageSize: { width: 200, height: 200 }, textStyle: { ff: 'FontLoadingRegression', fs: 12 } },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        const getGlyph = () => skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines[0].divides[0].glyphGroup[0];
        try {
            skeleton.calculate();
            const glyph = getGlyph();
            const fontStyle = glyph.fontStyle!.fontString;
            const originalWidth = glyph.width;
            const fresh = FontCache.getMeasureText('A', fontStyle);
            const stale = { ...fresh, width: 99, fontBoundingBoxAscent: 77, fontBoundingBoxDescent: 33 };
            FontCache.setFontMeasureCache(fontStyle, 'A', stale);
            FontCache.setFontMeasureCache('unrelated-font', 'A', stale);
            skeleton.makeDirty(false);

            skeleton.invalidateFontMetrics([fontStyle]);

            expect(skeleton.dirty).toBe(true);
            expect(FontCache.getFontMeasureCache(fontStyle, 'A')).toBeUndefined();
            expect(FontCache.getFontMeasureCache('unrelated-font', 'A')).toEqual(stale);
            skeleton.calculate();
            expect(getGlyph().width).toBe(originalWidth);
            expect(model.getBody()?.dataStream).toBe('A\r\n');
        } finally {
            FontCache.clearFontMeasureCache('unrelated-font');
            skeleton.dispose();
            univer.dispose();
        }
    });

    it('keeps the surviving line baseline when a deleted paragraph contributes its final mark', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = 'that require complex patterns of tool us';
        const baselines: number[] = [];

        try {
            for (const markAscent of [12, 17]) {
                const model = createPresentationModel({
                    id: `merged-positioned-paragraph-${markAscent}`,
                    body: {
                        dataStream: `${content}\r\n`,
                        paragraphs: [{ startIndex: content.length, paragraphId: 'surviving-paragraph' }],
                        textRuns: [
                            { st: 0, ed: content.length, ts: { lineAscent: 12, lineDescent: 4 } },
                            { st: content.length, ed: content.length + 1, ts: { lineAscent: markAscent, lineDescent: 0 } },
                        ],
                        sectionBreaks: [{ startIndex: content.length + 1, sectionId: 'positioned-section' }],
                    },
                    documentStyle: {
                        documentFlavor: DocumentFlavor.TRADITIONAL,
                        fontMetricScaleEnabled: BooleanNumber.FALSE,
                        pageSize: { width: 500, height: 200 },
                        marginTop: 0,
                        marginBottom: 0,
                        marginLeft: 0,
                        marginRight: 0,
                        textStyle: { fs: 9, textAdvance: 10 },
                        defaultParagraphStyle: {
                            spacingRule: SpacingRule.EXACT,
                            lineSpacing: markAscent,
                            snapToGrid: BooleanNumber.FALSE,
                            spaceAbove: { v: 0 },
                            spaceBelow: { v: 0 },
                        },
                        renderConfig: {
                            topAlignExactLineSpacing: BooleanNumber.TRUE,
                            useTextInkForHitTesting: BooleanNumber.TRUE,
                            applyTextPosition: BooleanNumber.TRUE,
                            zeroWidthParagraphBreak: BooleanNumber.TRUE,
                        },
                    },
                });
                const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), localeService);
                try {
                    skeleton.calculate();
                    const lines = skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines;
                    expect(lines).toHaveLength(1);
                    baselines.push(lines[0].top + lines[0].asc);
                    expect(new DocumentViewModel(model).getBody()?.textRuns?.slice(-1)[0].ts?.lineAscent).toBe(markAscent);
                } finally {
                    skeleton.dispose();
                }
            }
            expect(baselines).toEqual([12, 12]);
        } finally {
            univer.dispose();
        }
    });

    it.each([BooleanNumber.TRUE, BooleanNumber.FALSE])('hit-tests positioned glyphs with top-aligned exact spacing %s', (topAlignExactLineSpacing) => {
        const topAligned = topAlignExactLineSpacing === BooleanNumber.TRUE;
        const univer = new Univer();
        const injector = univer.__getInjector();
        const documentModel = createPresentationModel({
            id: 'positioned-exact-line-hit-test',
            body: {
                dataStream: '公司航路\r公司航路名称。（可选择性输入）\r航班号\r\n',
                paragraphs: [
                    { startIndex: 4, paragraphId: 'positioned-label', paragraphStyle: { lineSpacing: 15 } },
                    {
                        startIndex: 20,
                        paragraphId: 'positioned-description',
                        paragraphStyle: { lineSpacing: topAligned ? 5 : 15, spaceAbove: { v: 5 } },
                    },
                    { startIndex: 24, paragraphId: 'positioned-field', paragraphStyle: { indentStart: { v: 468 } } },
                ],
                textRuns: [
                    { st: 0, ed: 5, ts: { lineAscent: 15, lineDescent: 0 } },
                    { st: 5, ed: 25, ts: { lineAscent: 10.8, lineDescent: 3.6 } },
                ],
                sectionBreaks: [{ startIndex: 25, sectionId: 'positioned-section' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                fontMetricScaleEnabled: BooleanNumber.FALSE,
                pageSize: { width: 600, height: 200 },
                marginTop: 7,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
                textStyle: { fs: 9, textAdvance: 12 },
                defaultParagraphStyle: {
                    spacingRule: SpacingRule.EXACT,
                    lineSpacing: 14.4,
                    snapToGrid: BooleanNumber.FALSE,
                    spaceAbove: { v: 0 },
                    spaceBelow: { v: 0 },
                },
                renderConfig: {
                    topAlignExactLineSpacing,
                    useTextInkForHitTesting: topAlignExactLineSpacing,
                    zeroWidthParagraphBreak: BooleanNumber.TRUE,
                    wrapStrategy: WrapStrategy.OVERFLOW,
                },
            },
        });
        const skeleton = DocumentSkeleton.create(
            new DocumentViewModel(documentModel),
            injector.get(LocaleService)
        );

        try {
            skeleton.calculate();
            // Short advances can overlap the labels vertically without overlapping their painted horizontal bounds.
            expect(skeleton.findNodeByCoord(Vector2.FromArray([37, 33]), PageLayoutType.VERTICAL, 0, 0)?.node.content)
                .toBe('路');
            expect(skeleton.findNodeByCoord(Vector2.FromArray([133, 38]), PageLayoutType.VERTICAL, 0, 0)?.node.content)
                .toBe('性');
            expect(skeleton.findNodeByCoord(Vector2.FromArray([481, topAligned ? 38 : 48]), PageLayoutType.VERTICAL, 0, 0)?.node.content)
                .toBe('班');
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each([[1, 0.75], [1.5, 0.75], [1, 0.95]])('hits overlapping text at scale %s and advance ratio %s', (scale, ratio) => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text, font) => {
            const small = text === '1';
            const metricScale = font.includes('1024px') ? 1024 / ((small ? 7 : 10) * 4 / 3) : 1;
            return {
                width: text.length * (small ? 4.645 : 6.64) * metricScale,
                actualBoundingBoxAscent: small ? 6.278 : 9.221,
                actualBoundingBoxDescent: small ? 0 : 0.182,
                fontBoundingBoxAscent: (small ? 8 : 12) * metricScale,
                fontBoundingBoxDescent: (small ? 2 : 3) * metricScale,
            };
        });
        const univer = new Univer({ locale: LocaleType.EN_US });
        const model = createPresentationModel({
            id: 'overlapping-advance-gap-hit-test',
            body: {
                dataStream: 'd\r1\r\n',
                paragraphs: [
                    { startIndex: 1, paragraphId: 'upper' },
                    { startIndex: 3, paragraphId: 'lower', paragraphStyle: { indentStart: { v: 50 } } },
                ],
                textRuns: [
                    { st: 0, ed: 2, ts: { fs: 10, sa: scale * 100, textAdvance: 100, lineAscent: 14, lineDescent: 4 } },
                    { st: 2, ed: 4, ts: { fs: 7, textAdvance: 5, lineAscent: 8.4, lineDescent: 2.8 } },
                ],
                sectionBreaks: [{ startIndex: 4, sectionId: 'scripts' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                fontMetricScaleEnabled: BooleanNumber.FALSE,
                pageSize: { width: 200, height: 100 },
                marginTop: 7,
                marginBottom: 0,
                marginLeft: 3,
                marginRight: 0,
                defaultParagraphStyle: {
                    spacingRule: SpacingRule.EXACT,
                    lineSpacing: 5.6,
                    snapToGrid: BooleanNumber.FALSE,
                },
                renderConfig: {
                    topAlignExactLineSpacing: BooleanNumber.TRUE,
                    useTextInkForHitTesting: BooleanNumber.TRUE,
                    applyTextPosition: BooleanNumber.TRUE,
                    zeroWidthParagraphBreak: BooleanNumber.TRUE,
                    wrapStrategy: WrapStrategy.OVERFLOW,
                },
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const column = page.sections[0].columns[0];
            const [upper, lower] = column.lines;
            const glyph = lower.divides[0].glyphGroup[0];
            const x = page.marginLeft + lower.divides[0].left + lower.divides[0].paddingLeft + glyph.left + glyph.width * ratio;
            const y = page.marginTop + lower.top + lower.marginTop + lower.paddingTop + lower.asc
                - (glyph.bBox.aba - glyph.bBox.abd) / 2;
            expect(lower.top).toBeLessThan(upper.top + upper.contentHeight);
            expect(x - page.marginLeft).toBeLessThan(upper.divides[0].glyphGroup[0].width);
            expect(skeleton.findNodeByCoord(Vector2.FromArray([x, y]), PageLayoutType.VERTICAL, 0, 0)?.node)
                .toBe(glyph);
            const upperGlyph = upper.divides[0].glyphGroup[0];
            const upperY = page.marginTop + upper.top + upper.marginTop + upper.paddingTop + upper.asc
                - (upperGlyph.bBox.aba - upperGlyph.bBox.abd) / 2;
            expect(skeleton.findNodeByCoord(
                Vector2.FromArray([page.marginLeft + upperGlyph.bBox.width * scale / 2, upperY]),
                PageLayoutType.VERTICAL,
                0,
                0
            )?.node).toBe(upperGlyph);
            // The same advance remains selectable when no other line paints under the pointer.
            expect(skeleton.findNodeByCoord(Vector2.FromArray([page.marginLeft + 90, upperY]), PageLayoutType.VERTICAL, 0, 0)?.node)
                .toBe(upperGlyph);
        } finally {
            skeleton.dispose();
            model.dispose();
            univer.dispose();
            measureSpy.mockRestore();
        }
    });

    it('hits visible text through a positioned tab while keeping blank space selectable', () => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text, font) => {
            const metricScale = font.includes('1024px') ? 1024 / (8 * 4 / 3) : 1;
            return {
                width: 6.5 * metricScale,
                actualBoundingBoxAscent: text.trim() ? 7 : 0,
                actualBoundingBoxDescent: 0,
                fontBoundingBoxAscent: 10 * metricScale,
                fontBoundingBoxDescent: 2 * metricScale,
            };
        });
        const univer = new Univer({ locale: LocaleType.EN_US });
        const model = createPresentationModel({
            id: 'overlapping-tab-hit-test',
            body: {
                dataStream: '\t\rT\r\n',
                paragraphs: [
                    { startIndex: 1, paragraphId: 'tab', paragraphStyle: {
                        tabStops: [{ offset: 521, alignment: TabStopAlignment.START }],
                        fixedTabStops: BooleanNumber.TRUE,
                    } },
                    { startIndex: 3, paragraphId: 'text', paragraphStyle: { indentStart: { v: 350 } } },
                ],
                textRuns: [
                    { st: 0, ed: 2, ts: { fs: 8, textAdvance: 521, lineAscent: 13.283, lineDescent: 4, pos: -2.649 } },
                    { st: 2, ed: 4, ts: { fs: 8, textAdvance: 8, lineAscent: 13.283, lineDescent: 0 } },
                ],
                sectionBreaks: [{ startIndex: 4, sectionId: 'positioned' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                fontMetricScaleEnabled: BooleanNumber.FALSE,
                pageSize: { width: 600, height: 100 },
                marginTop: 0,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
                defaultParagraphStyle: {
                    spacingRule: SpacingRule.EXACT,
                    lineSpacing: 6.8,
                    snapToGrid: BooleanNumber.FALSE,
                },
                renderConfig: {
                    topAlignExactLineSpacing: BooleanNumber.TRUE,
                    useTextInkForHitTesting: BooleanNumber.TRUE,
                    applyTextPosition: BooleanNumber.TRUE,
                    zeroWidthParagraphBreak: BooleanNumber.TRUE,
                    wrapStrategy: WrapStrategy.OVERFLOW,
                },
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const [upper, lower] = skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines;
            const tab = upper.divides[0].glyphGroup[0];
            const glyph = lower.divides[0].glyphGroup[0];
            const y = lower.top + lower.marginTop + lower.paddingTop + lower.asc - glyph.bBox.aba / 2;
            const x = lower.divides[0].left + glyph.left + glyph.width - 0.25;
            expect(x).toBeLessThan(tab.width);
            expect(x).toBeGreaterThan(lower.divides[0].left + glyph.left + glyph.bBox.width);
            expect(skeleton.findNodeByCoord(Vector2.FromArray([x, y]), PageLayoutType.VERTICAL, 0, 0)?.node)
                .toBe(glyph);
            expect(skeleton.findNodeByCoord(Vector2.FromArray([100, y]), PageLayoutType.VERTICAL, 0, 0)?.node)
                .toBe(tab);
        } finally {
            skeleton.dispose();
            model.dispose();
            univer.dispose();
            measureSpy.mockRestore();
        }
    });

    it('keeps a leader-gap hit beside the nearer same-line dot instead of a lower positioned line', () => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text, font) => {
            const metricScale = font.includes('1024px') ? 1024 / (8.9664 * 4 / 3) : 1;
            return {
                width: (text.length * (text === '.' ? 3.308 : 11.95)) * metricScale,
                actualBoundingBoxAscent: text === '.' ? 1.64 : 10.089,
                actualBoundingBoxDescent: text === '.' ? 0.193 : 0.321,
                fontBoundingBoxAscent: (12) * metricScale,
                fontBoundingBoxDescent: (3) * metricScale,
            };
        });
        const univer = new Univer({ locale: LocaleType.EN_US });
        const model = createPresentationModel({
            id: 'positioned-leader-gap-hit-test',
            body: {
                dataStream: '..\r电\r\n',
                paragraphs: [
                    { startIndex: 2, paragraphId: 'leaders', paragraphStyle: { lineSpacing: 9.233 } },
                    { startIndex: 4, paragraphId: 'lower', paragraphStyle: { indentStart: { v: 6.785 }, lineSpacing: 16.604 } },
                ],
                textRuns: [
                    { st: 0, ed: 3, ts: { fs: 8.9664, textAdvance: 13.283, lineAscent: 14.944, lineDescent: 0 } },
                    { st: 3, ed: 5, ts: { fs: 8.9664, textAdvance: 12.408, lineAscent: 16.604, lineDescent: 0, pos: -4.682 } },
                ],
                sectionBreaks: [{ startIndex: 5, sectionId: 'positioned' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                fontMetricScaleEnabled: BooleanNumber.FALSE,
                pageSize: { width: 200, height: 100 },
                marginTop: 7,
                marginBottom: 0,
                marginLeft: 3,
                marginRight: 0,
                defaultParagraphStyle: { spacingRule: SpacingRule.EXACT, snapToGrid: BooleanNumber.FALSE },
                renderConfig: {
                    topAlignExactLineSpacing: BooleanNumber.TRUE,
                    useTextInkForHitTesting: BooleanNumber.TRUE,
                    applyTextPosition: BooleanNumber.TRUE,
                    zeroWidthParagraphBreak: BooleanNumber.TRUE,
                    wrapStrategy: WrapStrategy.OVERFLOW,
                },
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const [upper, lower] = page.sections[0].columns[0].lines;
            const [firstDot, nextDot] = upper.divides[0].glyphGroup;
            const dotY = page.marginTop + upper.top + upper.marginTop + upper.paddingTop + upper.asc
                - (firstDot.bBox.aba - firstDot.bBox.abd) / 2;
            const x = page.marginLeft + nextDot.left - 0.25;
            const nearest = skeleton.findNodeByCoord(Vector2.FromArray([x, dotY]), PageLayoutType.VERTICAL, 0, 0);
            expect(nearest?.node).toBe(nextDot);
            expect(nearest?.ratioX).toBeLessThan(0.5);
            const lowerGlyph = lower.divides[0].glyphGroup[0];
            const lowerX = page.marginLeft + lower.divides[0].left + lowerGlyph.left + lowerGlyph.width / 2;
            const lowerY = page.marginTop + lower.top + lower.marginTop + lower.paddingTop + lower.asc
                + 4.682 * 4 / 3 - (lowerGlyph.bBox.aba - lowerGlyph.bBox.abd) / 2;
            expect(skeleton.findNodeByCoord(Vector2.FromArray([lowerX, lowerY]), PageLayoutType.VERTICAL, 0, 0)?.node)
                .toBe(lowerGlyph);
        } finally {
            skeleton.dispose();
            model.dispose();
            univer.dispose();
            measureSpy.mockRestore();
        }
    });

    it('keeps an in-glyph subscript drag on the script beside an overlapping upper-line space', () => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text, font) => {
            const small = text === 'k';
            const metricScale = font.includes('1024px') ? 1024 / ((small ? 7 : 10) * 4 / 3) : 1;
            const space = text === ' ';
            const ascent = small ? 6.45 : 9.22;
            const width = small ? 4.645 : 6.64;
            return {
                width: (space ? 3.32 : text.length * width) * metricScale,
                actualBoundingBoxAscent: space ? 0 : ascent,
                actualBoundingBoxDescent: space || small ? 0 : 2.84,
                fontBoundingBoxAscent: (small ? 8 : 12) * metricScale,
                fontBoundingBoxDescent: (small ? 2 : 3) * metricScale,
            };
        });
        const univer = new Univer({ locale: LocaleType.EN_US });
        const model = createPresentationModel({
            id: 'narrow-subscript-drag-hit-test',
            body: {
                dataStream: 'g (\rk\r\n',
                paragraphs: [
                    { startIndex: 3, paragraphId: 'upper', paragraphStyle: { spaceAbove: { v: 1.9874 } } },
                    { startIndex: 5, paragraphId: 'script', paragraphStyle: { indentStart: { v: 6.332 }, lineSpacing: 4.3163 } },
                ],
                textRuns: [
                    { st: 0, ed: 1, ts: { fs: 10, textAdvance: 6.3362, lineAscent: 13.1887, lineDescent: 3.9851 } },
                    { st: 1, ed: 2, ts: { fs: 10, textAdvance: 6.5319, lineAscent: 13.1887, lineDescent: 3.9851 } },
                    { st: 2, ed: 4, ts: { fs: 10, textAdvance: 5.1653, lineAscent: 13.1887, lineDescent: 3.9851 } },
                    { st: 4, ed: 6, ts: { fs: 7, textAdvance: 5.6469, lineAscent: 8.3686, lineDescent: 2.7895 } },
                ],
                sectionBreaks: [{ startIndex: 6, sectionId: 'scripts' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                fontMetricScaleEnabled: BooleanNumber.FALSE,
                pageSize: { width: 200, height: 100 },
                marginTop: 7,
                marginBottom: 0,
                marginLeft: 3,
                marginRight: 0,
                defaultParagraphStyle: {
                    spacingRule: SpacingRule.EXACT,
                    lineSpacing: 8.8007,
                    snapToGrid: BooleanNumber.FALSE,
                },
                renderConfig: {
                    topAlignExactLineSpacing: BooleanNumber.TRUE,
                    useTextInkForHitTesting: BooleanNumber.TRUE,
                    applyTextPosition: BooleanNumber.TRUE,
                    zeroWidthParagraphBreak: BooleanNumber.TRUE,
                    wrapStrategy: WrapStrategy.OVERFLOW,
                },
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const [upper, lower] = page.sections[0].columns[0].lines;
            const divide = lower.divides[0];
            const glyph = divide.glyphGroup[0];
            const left = page.marginLeft + divide.left + divide.paddingLeft + glyph.left;
            const y = page.marginTop + lower.top + lower.marginTop + lower.paddingTop + lower.asc
                - (glyph.bBox.aba - glyph.bBox.abd) / 2;
            expect(lower.top).toBeLessThan(upper.top + upper.contentHeight);
            expect(glyph.width - 0.5).toBeGreaterThan(3);
            for (const x of [left + 0.25, left + glyph.width - 0.25]) {
                expect(skeleton.findNodeByCoord(Vector2.FromArray([x, y]), PageLayoutType.VERTICAL, 0, 0)?.node)
                    .toBe(glyph);
            }
        } finally {
            skeleton.dispose();
            model.dispose();
            univer.dispose();
            measureSpy.mockRestore();
        }
    });

    it.each([false, true])('hits a positioned root sign beside an overlapping radicand, nested: %s', (nested) => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text, font) => {
            const metricScale = font.includes('1024px') ? 1024 / (11.04 * 4 / 3) : 1;
            return {
                width: (text === '√' ? 9.66717529296875 : 7.4174957275390625) * metricScale,
                actualBoundingBoxAscent: text === '√' ? 13.555624961853027 : 6.871250152587891,
                actualBoundingBoxDescent: text === '√' ? 0.6109380722045898 : 0.07187557220458984,
                fontBoundingBoxAscent: (11) * metricScale,
                fontBoundingBoxDescent: (3) * metricScale,
            };
        });
        const univer = new Univer({ locale: LocaleType.EN_US });
        const token = DataStreamTreeTokenType;
        const dataStream = nested
            ? `${token.COLUMN_GROUP_START}${token.COLUMN_START}mod\r${token.COLUMN_END}${token.COLUMN_START}v\r√\r${token.COLUMN_END}${token.COLUMN_GROUP_END}\n`
            : 'v\r√\r\n';
        const radicandOffset = dataStream.indexOf('v');
        const model = createPresentationModel({
            id: 'positioned-root-sign-hit-test',
            body: {
                dataStream,
                paragraphs: [
                    ...(nested ? [{ startIndex: dataStream.indexOf('\r'), paragraphId: 'label' }] : []),
                    { startIndex: radicandOffset + 1, paragraphId: 'radicand', paragraphStyle: { indentStart: { v: 9.6 }, lineSpacing: 1.04 } },
                    { startIndex: radicandOffset + 3, paragraphId: 'root' },
                ],
                textRuns: [
                    { st: radicandOffset, ed: radicandOffset + 2, ts: { fs: 11.04, textAdvance: 8, lineAscent: 14.127979002624672, lineDescent: 4.415958005249342 } },
                    { st: radicandOffset + 2, ed: radicandOffset + 4, ts: { fs: 11.04, textAdvance: 9.67104, lineAscent: 13.247979002624671, lineDescent: 4.415958005249344 } },
                ],
                sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'root-sign' }],
                columnGroups: nested
                    ? [{
                        startIndex: 0,
                        endIndex: dataStream.indexOf(token.COLUMN_GROUP_END),
                        columnGroupId: 'root-sign-columns',
                        columns: [
                            { columnId: 'label', widthRatio: 36.74404199475065, minWidth: { v: 0 } },
                            { columnId: 'formula', widthRatio: 420.99202099737533, minWidth: { v: 0 } },
                        ],
                        gap: { v: 39.93595800524935 },
                        horizontalPadding: { v: 0 },
                        clipContent: BooleanNumber.FALSE,
                        layout: ColumnLayoutType.FIXED,
                        minHeight: { v: 0 },
                        responsive: ColumnResponsiveType.SHRINK,
                    }]
                    : undefined,
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                fontMetricScaleEnabled: BooleanNumber.FALSE,
                pageSize: { width: 497.67202099737534, height: 100 },
                marginTop: 8,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
                defaultParagraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 12, snapToGrid: BooleanNumber.FALSE },
                renderConfig: {
                    topAlignExactLineSpacing: BooleanNumber.TRUE,
                    useTextInkForHitTesting: BooleanNumber.TRUE,
                    applyTextPosition: BooleanNumber.TRUE,
                    zeroWidthParagraphBreak: BooleanNumber.TRUE,
                    wrapStrategy: WrapStrategy.OVERFLOW,
                },
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const group = Array.from(page.skeColumnGroups.values())[0];
            const nestedColumn = group?.columns[1];
            const contentPage = nestedColumn?.page ?? page;
            const offsetX = nestedColumn ? page.marginLeft + group.left + nestedColumn.left : 0;
            const offsetY = nestedColumn ? page.marginTop + group.top + nestedColumn.top : 0;
            const [radicand, root] = contentPage.sections[0].columns[0].lines;
            const glyph = root.divides[0].glyphGroup[0];
            expect(Boolean(nestedColumn)).toBe(nested);
            expect(radicand.divides[0].left + radicand.divides[0].paddingLeft).toBeCloseTo(9.6);
            expect(root.top - radicand.top).toBeCloseTo(1.04);
            const left = offsetX + contentPage.marginLeft + root.divides[0].left + root.divides[0].paddingLeft + glyph.left;
            const y = offsetY + contentPage.marginTop + root.top + root.marginTop + root.paddingTop + root.asc
                - (glyph.bBox.aba - glyph.bBox.abd) / 2;
            expect(root.top).toBeLessThan(radicand.top + radicand.contentHeight);
            for (const x of [left + 0.25, left + glyph.width / 2, left + glyph.width - 0.25]) {
                expect(skeleton.findNodeByCoord(Vector2.FromArray([x, y]), PageLayoutType.VERTICAL, 0, 0)?.node)
                    .toBe(glyph);
            }
        } finally {
            skeleton.dispose();
            model.dispose();
            univer.dispose();
            measureSpy.mockRestore();
        }
    });

    it('hits the painted script rather than an overlapping positioned line', () => {
        const univer = new Univer({ locale: LocaleType.EN_US });
        const model = createPresentationModel({
            id: 'overlapping-script-hit-test',
            body: {
                dataStream: 'd23x\rmodel\r\n',
                paragraphs: [
                    { startIndex: 4, paragraphId: 'upper' },
                    { startIndex: 10, paragraphId: 'lower', paragraphStyle: { indentStart: { v: 7 } } },
                ],
                textRuns: [
                    { st: 0, ed: 1, ts: { fs: 10, textAdvance: 7, lineAscent: 14, lineDescent: 4 } },
                    { st: 1, ed: 3, ts: { fs: 7, textAdvance: 5, pos: 4.25, lineAscent: 8.4, lineDescent: 2.8 } },
                    { st: 3, ed: 5, ts: { fs: 10, textAdvance: 7, lineAscent: 14, lineDescent: 4 } },
                    { st: 5, ed: 11, ts: { fs: 7, textAdvance: 5, lineAscent: 8.4, lineDescent: 2.8 } },
                ],
                sectionBreaks: [{ startIndex: 11, sectionId: 'scripts' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                fontMetricScaleEnabled: BooleanNumber.FALSE,
                pageSize: { width: 200, height: 100 },
                marginTop: 7,
                marginBottom: 0,
                marginLeft: 3,
                marginRight: 0,
                defaultParagraphStyle: {
                    spacingRule: SpacingRule.EXACT,
                    lineSpacing: 9.5,
                    snapToGrid: BooleanNumber.FALSE,
                },
                renderConfig: {
                    topAlignExactLineSpacing: BooleanNumber.TRUE,
                    useTextInkForHitTesting: BooleanNumber.TRUE,
                    applyTextPosition: BooleanNumber.TRUE,
                    zeroWidthParagraphBreak: BooleanNumber.TRUE,
                    wrapStrategy: WrapStrategy.OVERFLOW,
                },
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const column = page.sections[0].columns[0];
            const [upper, lower] = column.lines;
            expect(lower.top).toBeLessThan(upper.top + upper.contentHeight);
            for (const line of [upper, lower]) {
                const divide = line.divides[0];
                for (const glyph of divide.glyphGroup.filter((glyph) => glyph.content.trim())) {
                    const baseline = page.marginTop + line.top + line.marginTop + line.paddingTop + line.asc
                        - (glyph.ts?.pos ?? 0) * 4 / 3;
                    const point = Vector2.FromArray([
                        page.marginLeft + column.left + divide.left + divide.paddingLeft + glyph.left + glyph.width / 2,
                        baseline - (glyph.bBox.aba - glyph.bBox.abd) / 2,
                    ]);
                    expect(skeleton.findNodeByCoord(point, PageLayoutType.VERTICAL, 0, 0)?.node).toBe(glyph);
                }
            }
        } finally {
            skeleton.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it('hits punctuation below a positioned line with zero nominal descent', () => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text, font) => {
            const metricScale = font.includes('1024px') ? 1024 / (10 * 4 / 3) : 1;
            return {
                width: (text.length * (text === ',' ? 3.2536 : 8)) * metricScale,
                actualBoundingBoxAscent: text === ',' ? 1.296875 : 9,
                actualBoundingBoxDescent: text === ',' ? 2.211172 : 0,
                fontBoundingBoxAscent: (12) * metricScale,
                fontBoundingBoxDescent: (3) * metricScale,
            };
        });
        const univer = new Univer({ locale: LocaleType.EN_US });
        const model = createPresentationModel({
            id: 'positioned-punctuation-descender',
            body: {
                dataStream: 'A,\rBB\r\n',
                paragraphs: [{ startIndex: 2, paragraphId: 'upper' }, { startIndex: 5, paragraphId: 'lower' }],
                textRuns: [
                    { st: 0, ed: 1, ts: { fs: 10, textAdvance: 8, lineAscent: 16.6043, lineDescent: 0 } },
                    { st: 1, ed: 2, ts: { fs: 10, textAdvance: 3.2544, lineAscent: 16.6043, lineDescent: 0 } },
                    { st: 3, ed: 5, ts: { fs: 10, textAdvance: 8, lineAscent: 16.6043, lineDescent: 0 } },
                ],
                sectionBreaks: [{ startIndex: 6, sectionId: 'references' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                fontMetricScaleEnabled: BooleanNumber.FALSE,
                pageSize: { width: 200, height: 100 },
                marginTop: 7.6237,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
                defaultParagraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 14.7113, snapToGrid: BooleanNumber.FALSE },
                renderConfig: {
                    topAlignExactLineSpacing: BooleanNumber.TRUE,
                    useTextInkForHitTesting: BooleanNumber.TRUE,
                    applyTextPosition: BooleanNumber.TRUE,
                    zeroWidthParagraphBreak: BooleanNumber.TRUE,
                    wrapStrategy: WrapStrategy.OVERFLOW,
                },
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const [upper, lower] = page.sections[0].columns[0].lines;
            const punctuation = upper.divides[0].glyphGroup[1];
            const baseline = page.marginTop + upper.top + upper.marginTop + upper.paddingTop + upper.asc;
            const y = baseline - (punctuation.bBox.aba - punctuation.bBox.abd) / 2;
            expect(y).toBeGreaterThan(page.marginTop + upper.top + upper.contentHeight);
            for (const ratio of [0.1, 0.5, 0.9]) {
                const point = new Vector2(punctuation.left + punctuation.width * ratio, y);
                for (const restrictions of [undefined, { strict: true, segmentId: '', segmentPage: -1 }]) {
                    expect(skeleton.findNodeByCoord(point, PageLayoutType.VERTICAL, 0, 0, restrictions)?.node)
                        .toBe(punctuation);
                }
            }
            const lowerGlyph = lower.divides[0].glyphGroup[1];
            const lowerY = page.marginTop + lower.top + lower.asc - lowerGlyph.bBox.aba / 2;
            expect(skeleton.findNodeByCoord(new Vector2(lowerGlyph.left + lowerGlyph.width / 2, lowerY), PageLayoutType.VERTICAL, 0, 0)?.node)
                .toBe(lowerGlyph);
        } finally {
            skeleton.dispose();
            model.dispose();
            univer.dispose();
            measureSpy.mockRestore();
        }
    });

    it.each([
        { clipContent: undefined, glyphLeft: 0, lineTop: 0, pointerOffset: 0, hit: true },
        { clipContent: undefined, glyphLeft: 110, lineTop: 0, pointerOffset: 0, hit: false },
        { clipContent: BooleanNumber.TRUE, glyphLeft: 110, lineTop: 0, pointerOffset: 0, hit: false },
        { clipContent: BooleanNumber.FALSE, glyphLeft: 110, lineTop: 0, pointerOffset: 0, hit: true },
        { clipContent: BooleanNumber.FALSE, glyphLeft: 150, lineTop: 0, pointerOffset: 0, hit: true },
        { clipContent: BooleanNumber.FALSE, glyphLeft: -20, lineTop: 0, pointerOffset: 0, hit: true },
        { clipContent: BooleanNumber.FALSE, glyphLeft: 0, lineTop: 110, pointerOffset: 0, hit: true },
        { clipContent: BooleanNumber.FALSE, glyphLeft: 150, lineTop: 0, pointerOffset: 20, hit: false },
    ])('hits painted column text within its clipping policy: %o', ({ clipContent, glyphLeft, lineTop, pointerOffset, hit }) => {
        const body = createPage(DocumentSkeletonPageType.BODY, 0);
        const columnPage = createPage(DocumentSkeletonPageType.CELL, 100);
        body.column.lines = [];
        body.page.ed = 110;
        body.section.ed = 110;
        body.column.ed = 110;
        columnPage.page.pageWidth = 100;
        columnPage.page.pageHeight = 80;
        columnPage.page.marginLeft = 0;
        columnPage.page.marginTop = 0;
        columnPage.page.marginRight = 0;
        columnPage.page.marginBottom = 0;
        columnPage.glyphs.glyphA.left = glyphLeft;
        columnPage.glyphs.glyphA.width = 10;
        columnPage.line.top = lineTop;
        columnPage.divide.glyphGroup = [columnPage.glyphs.glyphA];

        const columnGroup = {
            columns: [
                {
                    columnId: 'col-1',
                    left: 60,
                    top: 0,
                    width: 100,
                    height: 80,
                    st: 100,
                    ed: 110,
                    page: columnPage.page,
                },
            ],
            width: 180,
            height: 80,
            top: 30,
            left: 20,
            st: 90,
            ed: 110,
            columnGroupId: 'cg-1',
            columnGroupSource: { clipContent },
            parent: body.page,
        } as any;
        columnGroup.columns[0].parent = columnGroup;
        columnPage.page.parent = columnGroup.columns[0];
        body.page.skeColumnGroups.set('cg-1', columnGroup);

        const docViewModel = {
            getDataModel: () => ({
                documentStyle: {
                    pageSize: { width: 210, height: 297 },
                },
            }),
            getHeaderFooterTreeMap: () => ({
                headerTreeMap: new Map(),
                footerTreeMap: new Map(),
            }),
            dispose: vi.fn(),
        } as any;
        const skeleton = new DocumentSkeleton(docViewModel, {} as any);
        const skeletonData = {
            pages: [body.page],
            skeHeaders: new Map(),
            skeFooters: new Map(),
        };
        body.page.parent = skeletonData as any;
        (skeleton as any)._skeletonData = skeletonData;

        const node = skeleton.findNodeByCoord(
            Vector2.FromArray([90 + glyphLeft + pointerOffset, 45 + lineTop]),
            PageLayoutType.VERTICAL,
            0,
            0
        );

        expect(node?.node).toBe(hit ? columnPage.glyphs.glyphA : undefined);
        expect(skeleton.findNodeByCharIndex(100)).toBe(columnPage.glyphs.glyphA);
        expect(skeleton.findNodePositionByCharIndex(110)?.path).toEqual([
            'pages',
            0,
            'skeColumnGroups',
            'cg-1',
            'columns',
            0,
            'page',
        ]);
    });

    it('uses the largest DrawingML text size across runs, without changing snapshots or document defaults', () => {
        const measure = vi.spyOn(FontCache, 'getMeasureText').mockReturnValue({
            width: 6.1572265625,
            fontBoundingBoxAscent: 15,
            fontBoundingBoxDescent: 4,
            actualBoundingBoxAscent: 15,
            actualBoundingBoxDescent: 4,
        });
        const univer = new Univer();
        const dataModel = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'drawingml-runtime-layout',
            body: {
                dataStream: 'a b\r\n',
                textRuns: [{ st: 0, ed: 2, ts: { fs: 10.5 } }, { st: 2, ed: 3, ts: { fs: 18 } }],
                paragraphs: [{ startIndex: 3, paragraphId: 'mixed-sizes', paragraphStyle: {
                    lineSpacing: 1.5,
                    spacingRule: SpacingRule.AUTO,
                    snapToGrid: BooleanNumber.FALSE,
                } }],
                sectionBreaks: [{ sectionId: 'drawingml-section', startIndex: 4, gridType: GridType.DEFAULT }],
            },
            documentStyle: { pageSize: { width: 300, height: 300 } },
        });
        const snapshot = structuredClone(dataModel.getSnapshot());

        const locale = univer.__getInjector().get(LocaleService);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(dataModel), locale);
        const firstLine = () => skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines[0];
        try {
            skeleton.calculate();
            const documentHeight = firstLine().lineHeight;
            expect(documentHeight).toBeCloseTo(28.5);
            dataModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.DRAWINGML });
            skeleton.makeDirty(true);
            skeleton.calculate();
            expect(firstLine().lineHeight).toBeCloseTo(43.2);
            expect(firstLine().divides[0].glyphGroup.find((glyph) => glyph.content === 'a')?.width).toBe(6.125);
            const fresh = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(dataModel.getSnapshot())), locale);
            fresh.calculate();
            expect(normalizeSkeleton(skeleton.getSkeletonData())).toEqual(normalizeSkeleton(fresh.getSkeletonData()));
            fresh.dispose();
            dataModel.updateDocumentStyle({ documentFlavor: snapshot.documentStyle.documentFlavor });
            skeleton.makeDirty(true);
            skeleton.calculate();
            expect(firstLine().lineHeight).toBeCloseTo(documentHeight);
            expect(dataModel.getSnapshot()).toEqual(snapshot);
        } finally {
            skeleton.dispose();
            univer.dispose();
            measure.mockRestore();
        }
    });

    it.each([2, 6].flatMap((paragraphCount) => [TableRowHeightRule.AUTO, TableRowHeightRule.AT_LEAST, TableRowHeightRule.EXACT].flatMap((hRule) =>
        [0, 1, 30].map((tailParagraphs) => ({ paragraphCount, hRule, tailParagraphs }))
    )))('sizes vertically merged cells against the whole row span ($paragraphCount paragraphs, rule $hRule, tail $tailParagraphs)', ({ paragraphCount, hRule, tailParagraphs }) => {
        const measure = mockCanvasTextMetrics();
        const paged = tailParagraphs > 0;
        const tailRowCount = tailParagraphs === 1 ? 20 : 1;
        const univer = new Univer();
        const T = DataStreamTreeTokenType;
        const cell = (text: string) => `${T.TABLE_CELL_START}${text}\n${T.TABLE_CELL_END}`;
        const row = (left: string, right: string) => `${T.TABLE_ROW_START}${cell(left)}${cell(right)}${T.TABLE_ROW_END}`;
        const tableStream = `${T.TABLE_START}${row('Merged\r'.repeat(paragraphCount), 'One\r')}${row('\r', 'Two\r')}${paged ? row('Tail\r'.repeat(tailParagraphs), 'Other\r'.repeat(tailParagraphs)).repeat(tailRowCount) : ''}${T.TABLE_END}`;
        const dataStream = `${tableStream}\rAfter\r\n`;
        const snapshot: IDocumentData = {
            id: 'merged-cell-height',
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].filter((match) => match.index !== tableStream.length).map((match, index) => ({
                    paragraphId: `p-${index}`,
                    startIndex: match.index,
                    paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 20 },
                })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, index) => ({ sectionId: `s-${index}`, startIndex: match.index })),
                tables: [{ tableId: 'table', startIndex: 0, endIndex: tableStream.length }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                textStyle: { ff: 'Arial', fs: 11 },
                pageSize: { width: 400, height: paged ? 200 : 400 },
                marginTop: 10,
                marginBottom: 10,
                marginLeft: 10,
                marginRight: 10,
            },
            tableSource: { table: {
                tableId: 'table',
                align: TableAlignmentType.START,
                indent: { v: 0 },
                textWrap: TableTextWrapType.NONE,
                size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
                position: {
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE },
                    positionV: { relativeFrom: ObjectRelativeFromV.PAGE },
                },
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 100 } } }, { size: { type: TableSizeType.SPECIFIED, width: { v: 100 } } }],
                tableRows: Array.from({ length: paged ? tailRowCount + 2 : 2 }, (_, index) => ({
                    cantSplit: BooleanNumber.FALSE,
                    trHeight: { hRule: index >= 2 ? TableRowHeightRule.AUTO : hRule, val: { v: 25 } },
                    tableCells: [{ rowSpan: [2, 0][index] ?? 1, vAlign: VerticalAlignmentType.CENTER }, { vAlign: VerticalAlignmentType.CENTER }],
                })),
            } },
        };
        const viewModel = new DocumentViewModel(new DocumentDataModel(snapshot));
        const skeleton = DocumentSkeleton.create(viewModel, univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const pages = skeleton.getSkeletonData()!.pages;
            expect(pages.length > 1).toBe(paged);
            const table = [...pages[0].skeTables.values()][0];
            const mergedCell = table.rows[0].cells[0];
            const mergedRows = table.rows.filter((row) => row.index < 2);
            const otherCellsHeight = mergedRows.reduce((height, row) => height + row.cells[1].height, 0);
            let expectedHeight = Math.max(mergedCell.height, otherCellsHeight);
            if (hRule === TableRowHeightRule.EXACT) {
                expectedHeight = 50;
            } else if (hRule === TableRowHeightRule.AT_LEAST) {
                expectedHeight = Math.max(expectedHeight, 50);
            }
            expect(mergedRows.reduce((height, row) => height + row.height, 0)).toBeCloseTo(expectedHeight);
            expect(mergedCell.pageHeight).toBeCloseTo(expectedHeight);
            expect(mergedCell.marginTop).toBeCloseTo(Math.max(0, (expectedHeight - mergedCell.height) / 2));
            expect(table.rows[1].top).toBeCloseTo(table.rows[0].height);
            if (tailParagraphs > 1) {
                const fragments = pages.flatMap((page) => [...page.skeTables.values()].flatMap((part) => part.rows.filter((row) => row.index === 2)));
                expect(fragments.length).toBeGreaterThan(1);
                expect(fragments.flatMap((row) => row.cells).every((cell) => cell.marginTop === cell.originMarginTop)).toBe(true);
                for (const cell of fragments.flatMap((row) => row.cells)) {
                    for (const line of cell.sections.flatMap((section) => section.columns.flatMap((column) => column.lines))) {
                        const anchor = skeleton.getSkeletonData()!.drawingAnchor!.get('table')!.get(line.paragraphIndex)!;
                        expect(anchor.elements).toHaveLength(1);
                        expect(anchor.elements[0]).toBe(line);
                        expect(anchor.top).toBeCloseTo(line.top);
                    }
                }
            }
            expectIncrementalSkeletonToEqualSynchronous(snapshot, univer.__getInjector().get(LocaleService));
        } finally {
            skeleton.dispose();
            viewModel.dispose();
            univer.dispose();
            measure.mockRestore();
        }
    });

    it('reserves footnote space and carries long notes through synchronous and sliced pagination', () => {
        const measure = mockCanvasTextMetrics(11, 5);
        const univer = new Univer();
        const dataStream = `${'Intro\r'.repeat(30)}Text with reference\uFFFC and more text.\r${'Later body paragraph.\r'.repeat(10)}\n`;
        const noteStream = `${'Long explanation that continues onto the following page.\r'.repeat(10)}\n`;
        const referenceIndex = dataStream.indexOf('\uFFFC');
        const snapshot: IDocumentData = {
            id: 'footnote-pagination',
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, i) => ({ startIndex: match.index!, paragraphId: `p-${i}` })),
                sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'main' }],
                customRanges: [{
                    rangeType: CustomRangeType.FOOTNOTE,
                    rangeId: 'ref',
                    wholeEntity: true,
                    startIndex: referenceIndex,
                    endIndex: referenceIndex,
                    properties: { noteId: 'note' },
                }],
            },
            notes: { note: { type: 'footnote' as const, noteId: 'note', body: {
                dataStream: noteStream,
                paragraphs: [...noteStream.matchAll(/\r/g)].map((match, i) => ({ startIndex: match.index!, paragraphId: `n-${i}` })),
                sectionBreaks: [{ startIndex: noteStream.length - 1, sectionId: 'note' }],
            } } },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 220, height: 160 },
                marginTop: 10,
                marginBottom: 10,
                marginLeft: 10,
                marginRight: 10,
            },
        };
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(snapshot)), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const pages = skeleton.getSkeletonData()!.pages;
            const fragments = pages.flatMap((page) => page.notes ?? []);
            expect(fragments.length).toBeGreaterThan(1);
            const referencePage = pages.find((page) => page.st <= referenceIndex && page.ed >= referenceIndex)!;
            expect(referencePage.notes?.[0]).toMatchObject({ noteId: 'note', continued: false });
            expect(fragments.slice(1).every((fragment) => fragment.continued)).toBe(true);
            const firstPosition = skeleton.findNodePositionByCharIndex(0, true, 'note');
            expect(firstPosition?.pageType).toBe(DocumentSkeletonPageType.NOTE);
            expect(firstPosition?.path).toContain('notes');
            expect(skeleton.findCharIndexByPosition(firstPosition!)).toBe(0);
            expect(skeleton.findGlyphByPosition(firstPosition)).toBe(skeleton.findNodeByCharIndex(0, 'note'));
            const referencePageIndex = pages.indexOf(referencePage);
            const continuation = fragments[1];
            const continuationPosition = skeleton.findNodePositionByCharIndex(continuation.page.st, true, 'note', referencePageIndex);
            expect(continuationPosition?.page).toBeGreaterThan(referencePageIndex);
            expect(skeleton.findCharIndexByPosition(continuationPosition!)).toBe(continuation.page.st);
            const pageTop = pages.slice(0, referencePageIndex).reduce((top, page) => top + page.pageHeight, 0);
            const firstFragment = referencePage.notes![0];
            const hit = skeleton.findNodeByCoord(Vector2.create(firstFragment.left + 20, pageTop + firstFragment.top + 5), PageLayoutType.VERTICAL, 0, 0);
            expect(hit?.segmentId).toBe('note');
            expect(hit?.segmentPage).toBe(referencePageIndex);
            for (const page of pages) {
                const firstNote = page.notes?.[0];
                if (!firstNote) {
                    continue;
                }
                expect(page.height + page.marginTop).toBeLessThanOrEqual(firstNote.top);
                expect(firstNote.top + firstNote.page.height).toBeLessThanOrEqual(page.pageHeight - page.marginBottom + 2);
            }
            expect(fragments.map((fragment) => fragment.page.sections.flatMap((section) => section.columns.flatMap(
                (column) => column.lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.filter((glyph) => glyph.count > 0).map((glyph) => glyph.raw)))
            )).join('')).join('')).toBe(noteStream);
            expectIncrementalSkeletonToEqualSynchronous(snapshot, univer.__getInjector().get(LocaleService));
            const edited = structuredClone(snapshot);
            const added = 'Expanded note content.\r'.repeat(3);
            const editedBody = edited.notes!.note.body;
            editedBody.dataStream = added + noteStream;
            editedBody.paragraphs = [...editedBody.dataStream.matchAll(/\r/g)].map((match, index) => ({
                paragraphId: `edited-note-${index}`,
                startIndex: match.index!,
            }));
            editedBody.sectionBreaks![0].startIndex = editedBody.dataStream.length - 1;
            skeleton.getViewModel().reset(new DocumentDataModel(edited));
            const generation = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: referenceIndex,
                invalidation: { oldStart: referenceIndex, oldEnd: referenceIndex + 1, newEnd: referenceIndex + 1 },
            });
            let progress = skeleton.stepIncrementalLayout(generation, 0);
            for (let step = 0; !progress.complete && step < 1_000; step++) {
                progress = skeleton.stepIncrementalLayout(generation, 0);
            }
            expect(progress.complete).toBe(true);
            const expected = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(edited)), univer.__getInjector().get(LocaleService));
            try {
                expected.calculate();
                expect(normalizeSkeleton(skeleton.getSkeletonData())).toEqual(normalizeSkeleton(expected.getSkeletonData()));
                const data = skeleton.getSkeletonData()!;
                const notePageIndex = data.pages.findIndex((page) => page.notes?.length);
                const protectedPage = data.pages[notePageIndex];
                const publication: IDocumentLayoutPageGeometryPublication = {
                    kind: 'page',
                    left: data.left,
                    top: data.top,
                    st: data.st,
                    resources: { reset: false, skeHeaders: [], skeFooters: [], skeListLevel: null, drawingAnchor: null },
                    pages: data.pages.map((page, pageIndex) => ({ pageIndex, page: serializeDocumentSkeletonPage(page) })),
                };
                skeleton.beginExternalLayout({
                    reason: 'edit',
                    protectedRange: { mode: 'paginated', startPageIndex: notePageIndex, endPageIndex: notePageIndex },
                });
                // A Worker can agree on body pagination but move a footnote line
                // to the next page. That boundary must take part in the merge.
                publication.pages[notePageIndex].page.notes![0].page.ed -= 1;
                const partial = { ...progress, complete: false };
                expect(skeleton.applyLayoutPublication(publication, partial).didReplaceProtectedPages).toBe(false);
                expect(skeleton.getSkeletonData()!.pages[notePageIndex]).toBe(protectedPage);
                expect(skeleton.applyLayoutPublication({ ...publication, pages: [] }, progress).didReplaceProtectedPages).toBe(true);
                expect(skeleton.getSkeletonData()!.pages[notePageIndex].notes![0].page.ed)
                    .toBe(protectedPage.notes![0].page.ed - 1);
            } finally {
                expected.dispose();
            }
        } finally {
            measure.mockRestore();
            skeleton.dispose();
            univer.dispose();
        }
    });

    it('shapes a multi-character footnote number as one editable reference in both layout paths', () => {
        const univer = new Univer();
        const snapshot: Partial<IDocumentData> = {
            id: 'footnote-caret',
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 400, height: 500 } },
            body: {
                dataStream: 'A\uFFFCB\r\n',
                paragraphs: [{ startIndex: 3, paragraphId: 'paragraph' }],
                sectionBreaks: [{ startIndex: 4, sectionId: 'section' }],
                customRanges: [{
                    rangeId: 'reference',
                    rangeType: CustomRangeType.FOOTNOTE,
                    startIndex: 1,
                    endIndex: 1,
                    wholeEntity: true,
                    properties: { noteId: 'note' },
                }],
            },
            notes: { note: { type: 'footnote' as const, noteId: 'note', body: {
                dataStream: 'Explanation\r\n',
                paragraphs: [{ startIndex: 11, paragraphId: 'note-paragraph' }],
                sectionBreaks: [{ startIndex: 12, sectionId: 'note-section' }],
            } } },
            noteSettings: { footnote: { startNumber: 8, numberFormat: 'upperRoman' } },
        };
        const model = new DocumentDataModel(snapshot);
        const viewModel = new DocumentViewModel(model);
        const localeService = univer.__getInjector().get(LocaleService);
        const skeleton = DocumentSkeleton.create(viewModel, localeService);
        try {
            skeleton.calculate();
            expect(skeleton.findNodeByCharIndex(1)).toMatchObject({ content: 'VIII', raw: '\uFFFC', count: 1 });
            expect(skeleton.findNodeByCharIndex(2)).toMatchObject({ content: 'B' });
            expect(skeleton.findNodePositionByCharIndex(2)?.page).toBe(0);
            expectIncrementalSkeletonToEqualSynchronous(snapshot, localeService);
        } finally {
            skeleton.dispose();
            viewModel.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    afterEach(() => {
        vi.restoreAllMocks();
        Reflect.set(FontCache, '_context', null);
        FontCache.invalidateMetrics(() => true);
    });

    it.each([GridType.LINES, GridType.LINES_AND_CHARS])('keeps Word header and footer outside the body grid (%s)', (gridType) => {
        mockCanvasTextMetrics();
        const story = (text: string) => ({
            dataStream: `${text}\n`,
            paragraphs: [...text.matchAll(/\r/g)].map((match) => ({
                startIndex: match.index!,
                paragraphId: `p-${match.index}`,
                paragraphStyle: {
                    lineSpacing: 1,
                    spacingRule: SpacingRule.AUTO,
                    snapToGrid: BooleanNumber.TRUE,
                },
            })),
            sectionBreaks: [{ startIndex: text.length, sectionId: 'section' }],
        });
        const { injector } = createDocumentLayoutTestBed({
            id: 'word-story-grid',
            body: {
                ...story('Body\rGrid\r'),
                sectionBreaks: [{
                    startIndex: 'Body\rGrid\r'.length,
                    sectionId: 'body',
                    gridType,
                    linePitch: 40,
                    charSpace: 20,
                    defaultHeaderId: 'header',
                    defaultFooterId: 'footer',
                }],
            },
            headers: { header: { headerId: 'header', body: story('Header\rText\r') } },
            footers: { footer: { footerId: 'footer', body: story('Footer\rText\r') } },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 400, height: 300 },
                marginTop: 50,
                marginBottom: 50,
                marginLeft: 40,
                marginRight: 40,
                marginHeader: 20,
                marginFooter: 20,
                defaultHeaderId: 'header',
                defaultFooterId: 'footer',
                textStyle: { ff: 'Arial', fs: 7.5 },
            },
        });
        const skeleton = injector.get(DocumentSkeleton);
        skeleton.calculate();
        const checkStoryLayout = () => {
            const data = skeleton.getSkeletonData()!;
            const [page] = data.pages;
            expect(page.marginTop).toBe(50);
            expect(page.marginBottom).toBe(50);
            expect(page.sections[0].columns[0].lines[1].top).toBe(40);
            for (const story of [data.skeHeaders.get('header'), data.skeFooters.get('footer')]) {
                const [area] = story!.values();
                expect(area.sections[0].columns[0].lines).toHaveLength(2);
                expect(area.height).toBeLessThan(30);
            }
        };
        checkStoryLayout();
        completeIncrementalLayout(skeleton);
        checkStoryLayout();
    });

    it.each([TabStopAlignment.CENTER, TabStopAlignment.END])('fits text after an overrun Word tab stop (%s)', (alignment) => {
        mockCanvasTextMetrics();
        const text = 'XXXX\tRating';
        const { injector } = createDocumentLayoutTestBed({
            id: 'overrun-tab-stop',
            body: {
                dataStream: `${text}\r\n`,
                paragraphs: [{
                    startIndex: text.length,
                    paragraphId: 'tab',
                    paragraphStyle: { tabStops: [{ offset: 45, alignment }] },
                }],
                sectionBreaks: [{ startIndex: text.length + 1, sectionId: 'section' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                defaultTabStop: 28,
                pageSize: { width: 126, height: 300 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
                textStyle: { ff: 'Arial', fs: 11 },
            },
        });
        const skeleton = injector.get(DocumentSkeleton);
        skeleton.calculate();
        const checkTabLayout = () => {
            const lines = skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines;
            expect(lines).toHaveLength(1);
            const glyphs = lines[0].divides.flatMap((divide) => divide.glyphGroup);
            expect(glyphs.filter((glyph) => glyph.glyphType === GlyphType.TAB).map((glyph) => glyph.width)).toEqual([0]);
            expect(glyphs.map((glyph) => glyph.content).join('')).toBe(`${text}\r`);
        };
        checkTabLayout();
        completeIncrementalLayout(skeleton);
        checkTabLayout();
    });

    it.each([
        { spacingRule: SpacingRule.AUTO, lineSpacing: 3, bodyHeight: 85, expectedPage: 0 },
        { spacingRule: SpacingRule.AUTO, lineSpacing: 3, bodyHeight: 62, expectedPage: 1 },
        { spacingRule: SpacingRule.EXACT, lineSpacing: 80, bodyHeight: 85, expectedPage: 1 },
    ])('fits the visible bottom of a Word grid line ($spacingRule/$bodyHeight)', ({ spacingRule, lineSpacing, bodyHeight, expectedPage }) => {
        mockCanvasTextMetrics();
        const first = 'First\r';
        const second = 'Date\r';
        const { injector } = createDocumentLayoutTestBed({
            id: 'grid-trailing-leading',
            body: {
                dataStream: `${first}${second}\n`,
                paragraphs: [{
                    startIndex: first.length - 1,
                    paragraphId: 'first',
                    paragraphStyle: { spacingRule: SpacingRule.AUTO, lineSpacing: 1 },
                }, {
                    startIndex: first.length + second.length - 1,
                    paragraphId: 'date',
                    paragraphStyle: { spacingRule, lineSpacing },
                }],
                sectionBreaks: [{
                    startIndex: first.length + second.length,
                    sectionId: 'section',
                    gridType: GridType.LINES,
                    linePitch: 24,
                }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 200, height: bodyHeight + 40 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
                textStyle: { ff: 'Arial', fs: 11 },
            },
        });
        const skeleton = injector.get(DocumentSkeleton);
        skeleton.calculate();
        const checkPagination = () => {
            const pages = skeleton.getSkeletonData()!.pages;
            const line = pages[expectedPage]?.sections[0].columns[0].lines.find((item) =>
                item.paragraphIndex === first.length + second.length - 1);
            expect(line).toBeDefined();
            expect(pages).toHaveLength(expectedPage + 1);
            if (spacingRule === SpacingRule.AUTO) {
                expect(line!.lineHeight).toBeCloseTo(72);
                expect(line!.paddingTop).toBeCloseTo(line!.paddingBottom);
            }
        };
        checkPagination();
        completeIncrementalLayout(skeleton);
        checkPagination();
    });

    it.each([0, 12])('reserves Word header and footer text flow including trailing spacing (%s px)', (spaceAfter) => {
        const univer = new Univer();
        const story = (lines: string[]) => {
            const text = `${lines.join('\r')}\r`;
            return {
                dataStream: `${text}\n`,
                paragraphs: [...text.matchAll(/\r/g)].map((match) => ({
                    paragraphId: `story-${match.index}`,
                    startIndex: match.index!,
                    paragraphStyle: {
                        spacingRule: SpacingRule.EXACT,
                        lineSpacing: 80 / 3,
                        spaceAbove: { v: 0 },
                        spaceBelow: { v: spaceAfter },
                    },
                })),
                sectionBreaks: [{ startIndex: text.length, sectionId: 'story-section' }],
            };
        };
        const snapshot: IDocumentData = {
            id: 'word-story-flow',
            body: story(['Body']),
            headers: { header: { headerId: 'header', body: story(['Header1', 'Header2', 'Header3', 'Header4']) } },
            footers: { footer: { footerId: 'footer', body: story(['Footer1', 'Footer2']) } },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 400, height: 1600 / 3 },
                marginTop: 32,
                marginBottom: 32,
                marginLeft: 40,
                marginRight: 40,
                marginHeader: 40 / 3,
                marginFooter: 40 / 3,
                defaultHeaderId: 'header',
                defaultFooterId: 'footer',
                textStyle: { ff: 'Arial', fs: 12 },
            },
        };
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(snapshot)), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            // Native Word: body starts at 90 pt; a two-line footer occupies 50 pt.
            expect(page.marginTop).toBeCloseTo(120 + spaceAfter * 4, 8);
            expect(page.marginBottom).toBeCloseTo(200 / 3 + spaceAfter * 2, 8);
            expect(page.originMarginTop).toBe(32);
            expect(page.originMarginBottom).toBe(32);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each([{ xAlign: 'left', left: 0 }, { xAlign: 'center', left: 154 }, { xAlign: 'right', left: 308 }].flatMap((position) => [0, 30].map((y) => ({ ...position, y }))))('positions an unwrapped footer frame without adding a flow line ($xAlign/$y)', ({ xAlign, left, y }) => {
        mockCanvasTextMetrics(9, 6);
        const univer = new Univer();
        const text = '12\rFooter label\r\r\n';
        const snapshot: IDocumentData = {
            id: 'footer-text-frame',
            body: { dataStream: 'Body\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'body' }], sectionBreaks: [{ startIndex: 5, sectionId: 'body-section' }] },
            footers: { footer: {
                footerId: 'footer',
                body: {
                    dataStream: text,
                    paragraphs: [2, 15, 16].map((startIndex, index) => ({
                        startIndex,
                        paragraphId: `footer-${index}`,
                        paragraphStyle: {
                            spacingRule: SpacingRule.EXACT,
                            lineSpacing: 16,
                            spaceAbove: { v: 0 },
                            spaceBelow: { v: 0 },
                            ...(index === 0
                                ? { paragraphFrame: {
                                    wrap: 'none',
                                    horizontalAnchor: 'margin',
                                    verticalAnchor: 'text',
                                    xAlign,
                                    y: String(y),
                                } }
                                : {}),
                        },
                    })),
                    sectionBreaks: [{ startIndex: 17, sectionId: 'footer-section' }],
                },
            } },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 400, height: 600 },
                marginTop: 40,
                marginBottom: 0,
                marginLeft: 40,
                marginRight: 40,
                marginFooter: 20,
                defaultFooterId: 'footer',
                textStyle: { ff: 'Arial', fs: 9 },
            },
        };
        const model = new DocumentDataModel(snapshot);
        const original = JSON.stringify(model.getSnapshot());
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const data = skeleton.getSkeletonData()!;
            const footer = data.skeFooters.get('footer')!.get(400)!;
            const [frame, label, empty] = footer.sections[0].columns[0].lines;
            expect(footer.height).toBe(32);
            expect(data.pages[0].marginBottom).toBe(52);
            expect(label.top).toBe(0);
            expect(empty.top).toBe(16);
            expect(frame.top).toBe(y / 15);
            const divide = frame.divides[0];
            expect(divide.left).toBeCloseTo(left);
            expect(divide.width).toBeCloseTo(12);
            expect(frame.st).toBe(0);
            expect(label.st).toBe(3);
            expect(skeleton.findNodeByCharIndex(0, 'footer', 0)?.content).toBe('1');
            expect(skeleton.findNodeByCharIndex(3, 'footer', 0)?.content).toBe('F');
            const footerTop = 600 - footer.height - footer.marginBottom;
            const hit = skeleton.findNodeByCoord(Vector2.create(40 + left + 3, footerTop + frame.top + 8), PageLayoutType.VERTICAL, 0, 0);
            expect(hit?.segmentId).toBe('footer');
            expect(hit?.node.content).toBe('1');
            const labelHit = skeleton.findNodeByCoord(Vector2.create(70, footerTop + 8), PageLayoutType.VERTICAL, 0, 0);
            expect(labelHit?.node.parent?.parent).toBe(label);
            expect(JSON.stringify(model.getSnapshot())).toBe(original);
            const geometry = normalizeSkeleton(footer);
            completeIncrementalLayout(skeleton);
            expect(normalizeSkeleton(skeleton.getSkeletonData()!.skeFooters.get('footer')!.get(400))).toEqual(geometry);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it('keeps multiple-line leading below the text and allows its blank tail past the body page edge', () => {
        mockCanvasTextMetrics();
        const univer = new Univer();
        const snapshot: IDocumentData = {
            id: 'word-multiple-line-leading',
            body: {
                dataStream: 'A\rB\rC\r\n',
                paragraphs: [1, 3, 5].map((startIndex) => ({ startIndex, paragraphId: `p-${startIndex}`, paragraphStyle: {
                    spacingRule: SpacingRule.AUTO,
                    lineSpacing: 1.5,
                    snapToGrid: BooleanNumber.FALSE,
                    spaceAbove: { v: 0 },
                    spaceBelow: { v: 0 },
                } })),
                sectionBreaks: [{ startIndex: 6, sectionId: 'section' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 200, height: 26 },
                marginTop: 0,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
                textStyle: { ff: 'Word multiple-line regression', fs: 11 },
            },
        };
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(snapshot)), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const { pages } = skeleton.getSkeletonData()!;
            expect(pages).toHaveLength(2);
            const lines = pages[0].sections[0].columns[0].lines;
            expect(lines).toHaveLength(2);
            expect(lines.map((line) => line.paragraphIndex)).toEqual([1, 3]);
            expect(lines[0].paddingTop).toBe(0);
            expect(lines[0].paddingBottom).toBeCloseTo(5);
            expect(lines[1].top + lines[1].contentHeight).toBeLessThanOrEqual(26);
            expect(lines[1].top + lines[1].lineHeight).toBeGreaterThan(26);
            expect(pages[1].sections[0].columns[0].lines[0].paragraphIndex).toBe(5);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it('measures small visible font increases within a traditional line without a two-pixel tolerance', () => {
        mockCanvasTextMetrics();
        const univer = new Univer();
        const snapshot: IDocumentData = {
            id: 'small-mixed-font-increase',
            body: {
                dataStream: 'a b\rnext\r\n',
                textRuns: [{ st: 0, ed: 2, ts: { fs: 10 } }, { st: 2, ed: 3, ts: { fs: 11 } }],
                paragraphs: [3, 8].map((startIndex) => ({ startIndex, paragraphId: `p-${startIndex}`, paragraphStyle: {
                    spacingRule: SpacingRule.AT_LEAST,
                    lineSpacing: 1,
                    spaceAbove: { v: 0 },
                    spaceBelow: { v: 0 },
                } })),
                sectionBreaks: [{ startIndex: 9, sectionId: 'section' }],
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 400, height: 600 }, textStyle: { ff: 'Arial', fs: 10 } },
        };
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(snapshot)), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const [first, second] = skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines;
            const glyph = first.divides[0].glyphGroup.find((glyph) => glyph.content === 'b')!;
            expect(first.contentHeight).toBeCloseTo(glyph.bBox.ba + glyph.bBox.bd);
            expect(second.top).toBeCloseTo(first.top + first.lineHeight);
            expect(first.contentHeight).toBeGreaterThan(second.contentHeight);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each(['header', 'footer'] as const)('inherits document typography in the %s without inheriting body margins', (kind) => {
        const univer = new Univer();
        const body = {
            dataStream: 'Same text\r\n',
            paragraphs: [{ startIndex: 9, paragraphId: 'same-text' }],
            sectionBreaks: [{ startIndex: 10, sectionId: 'same-text-section' }],
        };
        const snapshot: IDocumentData = {
            id: 'story-typography',
            body,
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 500, height: 700 },
                marginLeft: 50,
                marginRight: 60,
                marginTop: 100,
                marginBottom: 100,
                marginHeader: 20,
                marginFooter: 20,
                textStyle: { ff: 'Arial', fs: 18 },
                ...(kind === 'header' ? { defaultHeaderId: 'story' } : { defaultFooterId: 'story' }),
            },
            ...(kind === 'header'
                ? { headers: { story: { headerId: 'story', body } } }
                : { footers: { story: { footerId: 'story', body } } }),
        };
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(snapshot)), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const data = skeleton.getSkeletonData()!;
            const bodyLine = data.pages[0].sections[0].columns[0].lines[0];
            const resources = kind === 'header' ? data.skeHeaders : data.skeFooters;
            const storyPage = resources.get('story')!.get(500)!;
            const storyLine = storyPage.sections[0].columns[0].lines[0];
            expect(storyLine.divides[0].glyphGroup[0].fontStyle).toEqual(bodyLine.divides[0].glyphGroup[0].fontStyle);
            expect(storyLine.lineHeight).toBe(bodyLine.lineHeight);
            expect(storyPage.pageWidth).toBe(390);
            expect(storyPage.marginLeft).toBe(0);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it('lays out a TOC page number through nested field markers at the right tab stop', () => {
        const univer = new Univer();
        const snapshot: IDocumentData = {
            id: 'toc-tab-field-layout',
            body: {
                dataStream: '\u001FTitle\t\u001F12\u001E\r\u001E\r\n',
                paragraphs: [{
                    startIndex: 11,
                    paragraphId: 'toc-entry',
                    paragraphStyle: {
                        tabStops: [{ offset: 500, alignment: TabStopAlignment.END, leader: TabStopLeader.DOT }],
                    },
                }, { startIndex: 13, paragraphId: 'after-toc' }],
                sectionBreaks: [{ startIndex: 14, sectionId: 'toc-section' }],
                customRanges: [{
                    startIndex: 0,
                    endIndex: 12,
                    rangeId: 'toc',
                    rangeType: CustomRangeType.FIELD,
                    wholeEntity: false,
                    properties: { fieldType: 'TOC' },
                }, {
                    startIndex: 7,
                    endIndex: 10,
                    rangeId: 'page',
                    rangeType: CustomRangeType.FIELD,
                    wholeEntity: false,
                    properties: { fieldType: 'PAGEREF' },
                }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 600, height: 700 },
                marginTop: 50,
                marginBottom: 50,
                marginLeft: 50,
                marginRight: 50,
                textStyle: { ff: 'Arial', fs: 12 },
            },
        };
        const skeleton = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel(snapshot)),
            univer.__getInjector().get(LocaleService)
        );
        try {
            skeleton.calculate();
            const glyphs = skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines[0].divides[0].glyphGroup;
            const tab = glyphs.find((glyph) => glyph.glyphType === GlyphType.TAB)!;
            const pageNumberEnd = glyphs.findLast((glyph) => glyph.raw === '2')!;

            expect(tab.tabLeader).toBe(TabStopLeader.DOT);
            expect(pageNumberEnd.left + pageNumberEnd.width).toBeCloseTo(500, 4);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each(['ready', 'cancel', 'failure', 'header', 'footer'])('waits for cold hyphenation rules and matches a warm executor (%s)', async (scenario) => {
        mockCanvasTextMetrics(12);
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 8000 / 3 } as DOMRect);
        const univer = new Univer();
        const content = 'Este documento contiene información sobre la configuración y la administración de los servicios. '
            .repeat(scenario === 'header' || scenario === 'footer' ? 1 : 4);
        const snapshot: Partial<IDocumentData> = {
            id: 'hyphen-readiness',
            body: {
                dataStream: `${content}\r\n`,
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'hyphen-paragraph',
                    paragraphStyle: { lineSpacing: 18, spacingRule: SpacingRule.EXACT },
                }],
                sectionBreaks: [{ startIndex: content.length + 1, sectionId: 'hyphen-section' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 120, height: 120 },
                marginTop: 30,
                marginBottom: 30,
                marginLeft: 30,
                marginRight: 30,
                textStyle: { ff: 'Arial', fs: 12 },
                autoHyphenation: BooleanNumber.TRUE,
            },
        };
        if (scenario === 'header' || scenario === 'footer') {
            const body = snapshot.body!;
            snapshot.body = {
                dataStream: 'Cover\r\n',
                paragraphs: [{ startIndex: 5, paragraphId: 'cover-paragraph' }],
                sectionBreaks: [{ startIndex: 6, sectionId: 'cover-section' }],
            };
            if (scenario === 'header') {
                snapshot.headers = { header: { headerId: 'header', body } };
                snapshot.documentStyle!.defaultHeaderId = 'header';
            } else {
                snapshot.footers = { footer: { footerId: 'footer', body } };
                snapshot.documentStyle!.defaultFooterId = 'footer';
            }
        }
        const cold = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(snapshot)), univer.__getInjector().get(LocaleService));
        const warm = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(snapshot)), univer.__getInjector().get(LocaleService));
        const coldHyphen = new Hyphen();
        const warmHyphen = new Hyphen();
        (cold as unknown as { _hyphen: Hyphen })._hyphen = coldHyphen;
        (warm as unknown as { _hyphen: Hyphen })._hyphen = warmHyphen;
        const loader = vi.spyOn(PATTERN_LOADERS, Lang.Es);
        try {
            await warmHyphen.loadPattern(Lang.Es);
            if (scenario === 'failure') {
                loader.mockRejectedValueOnce(new Error('dictionary download failed'));
            }
            let coldGeneration = cold.startIncrementalLayout({ waitForHyphenationPatterns: true });
            const first = cold.stepIncrementalLayout(coldGeneration, 8);
            expect(first).toMatchObject({ complete: false, didPublish: false, processedBlockCount: 0 });
            if (scenario === 'cancel') {
                cold.cancelIncrementalLayout(coldGeneration);
            }
            if (scenario === 'failure') {
                await expect(coldHyphen.loadPattern(Lang.Es)).rejects.toThrow('dictionary download failed');
                await vi.waitFor(() => expect(() => cold.stepIncrementalLayout(coldGeneration, 8))
                    .toThrow('dictionary download failed'));
                expect(cold.stepIncrementalLayout(coldGeneration, 8)).toMatchObject({ cancelled: true, didPublish: false });
                coldGeneration = cold.startIncrementalLayout({ waitForHyphenationPatterns: true });
            }
            await coldHyphen.loadPattern(Lang.Es);
            if (scenario === 'cancel') {
                expect(cold.stepIncrementalLayout(coldGeneration, 8)).toMatchObject({ cancelled: true, didPublish: false });
                coldGeneration = cold.startIncrementalLayout({ waitForHyphenationPatterns: true });
            }
            // Each step may publish only one page; drive the scheduler without
            // spending most of the readiness timeout between layout steps.
            await vi.waitFor(() => {
                const progress = cold.stepIncrementalLayout(coldGeneration, 8);
                expect(progress.complete, JSON.stringify(progress)).toBe(true);
            }, { interval: 1 });
            completeIncrementalLayout(warm);
            if (scenario !== 'header' && scenario !== 'footer') {
                expect(cold.getSkeletonData()?.pages.length).toBeGreaterThan(1);
            }
            expect(normalizeSkeleton(cold.getSkeletonData())).toEqual(normalizeSkeleton(warm.getSkeletonData()));
        } finally {
            loader.mockRestore();
            cold.dispose();
            warm.dispose();
            coldHyphen.dispose();
            warmHyphen.dispose();
            univer.dispose();
        }
    });

    it('does not clone the entire continuous page as a paginated interaction tail when editing its first paragraph', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = 'Paragraph text\r\r'.repeat(100);
        const model = createDocumentModelWithStyle(content, {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        const viewModel = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(viewModel, localeService);
        const nextModel = createDocumentModelWithStyle(`X${content}`, {});
        nextModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        const expected = DocumentSkeleton.create(new DocumentViewModel(nextModel), localeService);
        try {
            skeleton.calculate();
            viewModel.reset(nextModel);
            const generation = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: 1,
                invalidation: { oldStart: 0, oldEnd: 0, newEnd: 1 },
                reuseUnaffectedTail: false,
            });
            let progress = skeleton.stepIncrementalLayout(generation, 0, 1);
            expect(progress).toMatchObject({ complete: false, anchorReady: true, processedBlockCount: 1 });
            while (!progress.complete) {
                progress = skeleton.stepIncrementalLayout(generation, 8);
            }
            expected.calculate();
            expect(normalizeSkeleton(skeleton.getSkeletonData())).toEqual(normalizeSkeleton(expected.getSkeletonData()));
        } finally {
            expected.dispose();
            skeleton.dispose();
            univer.dispose();
        }
    });

    it('does not resolve publication geometry while a distant edit anchor is still pending', () => {
        const univer = new Univer();
        const model = createDocumentModelWithStyle('Paragraph text.\r'.repeat(80), {});
        model.updateDocumentDataPageSize(240, 260);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        const resolution = vi.spyOn(skeleton as unknown as {
            _findPublishablePriorityPageIndex: (...args: never[]) => number;
        }, '_findPublishablePriorityPageIndex');
        try {
            const generation = skeleton.startIncrementalLayout({ reason: 'edit', anchor: model.getBody()!.dataStream.length - 3 });
            let progress = skeleton.stepIncrementalLayout(generation, 0);
            expect(progress.anchorReady).toBe(false);
            expect(progress.didPublish).toBe(false);
            expect(resolution).not.toHaveBeenCalled();
            for (let step = 0; step < 1000 && !progress.didPublishAnchor; step++) {
                progress = skeleton.stepIncrementalLayout(generation, 0);
            }
            expect(progress.didPublishAnchor).toBe(true);
            expect(resolution).toHaveBeenCalledTimes(1);
        } finally {
            resolution.mockRestore();
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each([
        { hRule: TableRowHeightRule.AUTO, cantSplit: BooleanNumber.FALSE },
        { hRule: TableRowHeightRule.AT_LEAST, cantSplit: BooleanNumber.TRUE },
        { hRule: TableRowHeightRule.EXACT, cantSplit: BooleanNumber.FALSE },
    ])('does not remeasure fitting table cells when incremental layout paginates precomputed rows ($hRule/$cantSplit)', ({ hRule, cantSplit }) => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text: string) => ({
            width: text.length * 8,
            fontBoundingBoxAscent: 8,
            fontBoundingBoxDescent: 2,
        }) as TextMetrics);
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const T = DataStreamTreeTokenType;
        const rowCount = 20;
        const columnCount = 2;
        const rows = Array.from({ length: rowCount }, (_, row) => `${T.TABLE_ROW_START}${
            Array.from({ length: columnCount }, (_, col) => `${T.TABLE_CELL_START}Cell ${row} ${col}${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}`).join('')
        }${T.TABLE_ROW_END}`).join('');
        const table = `${T.TABLE_START}${rows}${T.TABLE_END}`;
        const dataStream = `${table}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const model = new DocumentDataModel({
            id: 'incremental-table-reuse',
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, i) => ({ startIndex: match.index!, paragraphId: `p-${i}` })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, i) => ({
                    startIndex: match.index!,
                    sectionId: `s-${i}`,
                    linePitch: 20.8,
                    gridType: GridType.LINES,
                })),
                tables: [{ tableId: 'table', startIndex: 0, endIndex: table.length }],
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
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 260 } },
                    tableRows: Array.from({ length: rowCount }, () => ({
                        tableCells: Array.from({ length: columnCount }, () => ({ size: { type: TableSizeType.SPECIFIED, width: { v: 130 } } })),
                        cantSplit,
                        trHeight: { val: { v: 30 }, hRule },
                    })),
                    tableColumns: Array.from({ length: columnCount }, () => ({ size: { type: TableSizeType.SPECIFIED, width: { v: 130 } } })),
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 300, height: 220 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const synchronous = DocumentSkeleton.create(new DocumentViewModel(model), localeService);
        const incremental = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(structuredClone(model.getSnapshot()))), localeService);
        const builds = vi.spyOn(CellLayout, 'startSkeletonCellPagesBuild');
        let gridPolicyReads = 0;
        model.getBody()!.paragraphs![0].paragraphStyle = {
            get lineSpacing() {
                gridPolicyReads++;
                return undefined;
            },
        };
        const trailingParagraph = model.getBody()!.paragraphs!.at(-1)!;
        const trailingIndex = trailingParagraph.startIndex;
        let trailingIndexReads = 0;
        Object.defineProperty(trailingParagraph, 'startIndex', {
            configurable: true,
            enumerable: true,
            get: () => {
                trailingIndexReads++;
                return trailingIndex;
            },
        });
        try {
            synchronous.calculate();
            // A document-wide grid decision must not inspect this paragraph again for every cell.
            expect(gridPolicyReads).toBeLessThan(rowCount * columnCount);
            // Zero trailing grid space cannot change cell height and needs no document-wide search.
            expect(trailingIndexReads).toBeLessThan(rowCount * columnCount);
            const baselineBuilds = builds.mock.calls.length;
            expect(baselineBuilds).toBeGreaterThanOrEqual(rowCount * columnCount);
            expect(synchronous.getSkeletonData()!.pages.length).toBeGreaterThan(1);
            builds.mockClear();
            completeIncrementalLayout(incremental);
            expect(builds.mock.calls.length).toBeLessThanOrEqual(baselineBuilds);
            const actual = incremental.getSkeletonData()!;
            const expected = synchronous.getSkeletonData()!;
            expect(normalizeSkeleton(actual.pages)).toEqual(normalizeSkeleton(expected.pages));
            expect(normalizeSkeleton(actual.skeHeaders)).toEqual(normalizeSkeleton(expected.skeHeaders));
            expect(normalizeSkeleton(actual.skeFooters)).toEqual(normalizeSkeleton(expected.skeFooters));
            expect(normalizeSkeleton(actual.skeListLevel)).toEqual(normalizeSkeleton(expected.skeListLevel));
            for (const [segmentId, anchors] of expected.drawingAnchor ?? []) {
                const actualAnchors = actual.drawingAnchor?.get(segmentId);
                expect([...actualAnchors!.keys()]).toEqual([...anchors.keys()]);
                for (const [index, anchor] of anchors) {
                    const actualAnchor = actualAnchors!.get(index)!;
                    expect({ ...actualAnchor, elements: [] }).toEqual({ ...anchor, elements: [] });
                    // The synchronous measurement path can retain duplicate lines.
                    // Reusing one measurement must preserve each distinct anchor.
                    const lines = (elements: typeof anchor.elements) => new Set(elements.map((line) =>
                        JSON.stringify(normalizeSkeleton(line))
                    ));
                    expect(lines(actualAnchor.elements)).toEqual(lines(anchor.elements));
                }
            }
        } finally {
            builds.mockRestore();
            measureSpy.mockRestore();
            incremental.dispose();
            synchronous.dispose();
            univer.dispose();
        }
    });

    it.each([BooleanNumber.FALSE, BooleanNumber.TRUE].flatMap((keepNext) =>
        [false, true].flatMap((splitTable) =>
            [10, 20].map((tableLineHeight) => ({ keepNext, tableLineHeight, splitTable })))))('keeps a heading with its following flow table only when they fit ($keepNext/$tableLineHeight/$splitTable)', ({ keepNext, tableLineHeight, splitTable }) => {
        const measureSpy = mockCanvasTextMetrics();
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const T = DataStreamTreeTokenType;
        const prefix = 'Prefix\rHeading\r';
        const table = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}One\rTwo\rThree\rFour\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${prefix}${table}\r\n`;
        const snapshot: Partial<IDocumentData> = {
            id: 'heading-kept-with-table',
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({
                    startIndex: match.index,
                    paragraphId: `p-${index}`,
                    paragraphStyle: {
                        spacingRule: SpacingRule.EXACT,
                        lineSpacing: [splitTable ? 40 : 60, 10][index] ?? tableLineHeight,
                        snapToGrid: BooleanNumber.FALSE,
                        ...(index === 1 ? { keepNext, spaceAbove: { v: 4 } } : {}),
                    },
                })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, index) => ({ startIndex: match.index, sectionId: `s-${index}` })),
                tables: [{ tableId: 'table', startIndex: prefix.length, endIndex: prefix.length + table.length }],
            },
            tableSource: { table: {
                tableId: 'table',
                align: TableAlignmentType.START,
                indent: { v: 0 },
                textWrap: TableTextWrapType.NONE,
                position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                size: { type: TableSizeType.SPECIFIED, width: { v: 80 } },
                cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                tableRows: [{ tableCells: [{}], cantSplit: splitTable ? BooleanNumber.FALSE : BooleanNumber.TRUE, trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO } }],
                tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 80 } } }],
            } },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 120, height: 100 },
                marginTop: 10,
                marginBottom: 10,
                marginLeft: 10,
                marginRight: 10,
            },
        };
        try {
            for (const incremental of [false, true]) {
                const skeleton = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot))), localeService);
                try {
                    if (incremental) {
                        completeIncrementalLayout(skeleton);
                    } else {
                        skeleton.calculate();
                    }
                    const pages = skeleton.getSkeletonData()!.pages;
                    expect(pages).toHaveLength(2);
                    const kept = !splitTable && keepNext && tableLineHeight === 10;
                    expect(skeleton.findBodyPageIndexByCharIndex(prefix.indexOf('Heading'))).toBe(kept ? 1 : 0);
                    const positionedTable = [...pages[1].skeTables.values()][0];
                    expect(positionedTable.top).toBeCloseTo(kept ? 10 : 0);
                    if (splitTable) {
                        expect([...pages[0].skeTables.values()][0].height).toBeGreaterThan(0);
                        expect(positionedTable.height).toBeLessThan(tableLineHeight * 4);
                    } else {
                        expect(positionedTable.height).toBeCloseTo(tableLineHeight * 4);
                    }
                    const caret = skeleton.findNodePositionByCharIndex(dataStream.indexOf('One'))!;
                    expect(caret.page).toBe(splitTable ? 0 : 1);
                    expect(skeleton.findCharIndexByPosition(caret)).toBe(dataStream.indexOf('One'));
                } finally {
                    skeleton.dispose();
                }
            }
        } finally {
            measureSpy.mockRestore();
            univer.dispose();
        }
    });

    it.each([false, true])('applies widow control in a split table cell regardless of cached page markers (cached=%s)', (cached) => {
        const measureSpy = mockCanvasTextMetrics();
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const T = DataStreamTreeTokenType;
        const paragraph = `${cached ? '\f' : ''}One two three`;
        const table = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}Prefix\r${paragraph}\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${table}\r\n`;
        const snapshot: Partial<IDocumentData> = {
            id: 'cell-cached-break-widow',
            body: {
                dataStream,
                renderedPageBreaks: cached ? [dataStream.indexOf('\f')] : [],
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({
                    startIndex: match.index,
                    paragraphId: `p-${index}`,
                    paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 10, snapToGrid: BooleanNumber.FALSE },
                })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, index) => ({ startIndex: match.index, sectionId: `s-${index}` })),
                tables: [{ tableId: 'table', startIndex: 0, endIndex: table.length }],
            },
            tableSource: { table: {
                tableId: 'table',
                align: TableAlignmentType.START,
                indent: { v: 0 },
                textWrap: TableTextWrapType.NONE,
                position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                size: { type: TableSizeType.SPECIFIED, width: { v: 46 } },
                cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                tableRows: [{ tableCells: [{}], cantSplit: BooleanNumber.FALSE, trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO } }],
                tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 46 } } }],
            } },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 100, height: 50 },
                marginTop: 10,
                marginBottom: 10,
                marginLeft: 10,
                marginRight: 10,
            },
        };
        try {
            for (const incremental of [false, true]) {
                const skeleton = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot))), localeService);
                try {
                    if (incremental) {
                        completeIncrementalLayout(skeleton);
                    } else {
                        skeleton.calculate();
                    }
                    const paragraphIndex = dataStream.indexOf('\r', dataStream.indexOf('One'));
                    const counts = skeleton.getSkeletonData()!.pages.map((page) => [...page.skeTables.values()]
                        .flatMap((table) => table.rows.flatMap((row) => row.cells))
                        .flatMap((cell) => cell.sections.flatMap((section) => section.columns))
                        .flatMap((column) => column.lines)
                        .filter((line) => line.paragraphIndex === paragraphIndex)
                        .length);
                    expect(counts.filter(Boolean)).toEqual([3]);
                    const caret = skeleton.findNodePositionByCharIndex(dataStream.indexOf('One'))!;
                    expect(caret.page).toBe(1);
                    expect(skeleton.findCharIndexByPosition(caret)).toBe(dataStream.indexOf('One'));
                } finally {
                    skeleton.dispose();
                }
            }
        } finally {
            measureSpy.mockRestore();
            univer.dispose();
        }
    });

    it.each([TableRowHeightRule.AUTO, TableRowHeightRule.AT_LEAST].flatMap((hRule) =>
        [BooleanNumber.FALSE, BooleanNumber.TRUE].flatMap((widowControl) =>
            [BooleanNumber.FALSE, BooleanNumber.TRUE].flatMap((keepLines) =>
                [undefined, 12, 14, 15].map((mode) => ({ hRule, widowControl, keepLines, mode }))
            )
        )
    ))('splits a cell according to Word compatibility ($hRule/$widowControl/$keepLines/$mode)', ({ hRule, widowControl, keepLines, mode }) => {
        const measureSpy = mockCanvasTextMetrics();
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const T = DataStreamTreeTokenType;
        const rows = [['上', '页'], ['\f投资活动合计', '-57']].map((cells) =>
            `${T.TABLE_ROW_START}${cells.map((text) => `${T.TABLE_CELL_START}${text}${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}`).join('')}${T.TABLE_ROW_END}`
        ).join('');
        const table = `${T.TABLE_START}${rows}${T.TABLE_END}`;
        const dataStream = `${table}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const snapshot: Partial<IDocumentData> = {
            id: 'split-last-cell-line',
            body: {
                dataStream,
                renderedPageBreaks: [dataStream.indexOf('\f')],
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, i) => ({
                    startIndex: match.index!,
                    paragraphId: `p-${i}`,
                    paragraphStyle: { lineSpacing: 20, spacingRule: SpacingRule.EXACT, snapToGrid: BooleanNumber.FALSE, widowControl, keepLines },
                })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, i) => ({ startIndex: match.index!, sectionId: `s-${i}` })),
                tables: [{ tableId: 'table', startIndex: 0, endIndex: table.length }],
            },
            tableSource: {
                table: {
                    tableId: 'table',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 104 } },
                    cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                    tableRows: [95, 18].map((height, row) => ({
                        tableCells: [24, 80].map((width) => ({ size: { type: TableSizeType.SPECIFIED, width: { v: width } } })),
                        cantSplit: BooleanNumber.FALSE,
                        trHeight: { val: { v: height }, hRule: row === 0 ? TableRowHeightRule.EXACT : hRule },
                    })),
                    tableColumns: [24, 80].map((width) => ({ size: { type: TableSizeType.SPECIFIED, width: { v: width } } })),
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: mode == null ? undefined : { compatibilityMode: String(mode) },
                pageSize: { width: 160, height: 140 },
                marginTop: 10,
                marginBottom: 10,
                marginLeft: 10,
                marginRight: 10,
            },
        };
        const synchronous = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot))), localeService);
        const incremental = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot))), localeService);
        try {
            synchronous.calculate();
            completeIncrementalLayout(incremental);
            const keepWhole = (widowControl || keepLines) && (mode == null || mode >= 15);
            for (const skeleton of [synchronous, incremental]) {
                const fragments = skeleton.getSkeletonData()!.pages.flatMap((page) => [...page.skeTables.values()]
                    .flatMap((table) => table.rows.filter((row) => row.index === 1)));
                expect(fragments).toHaveLength(keepWhole ? 1 : 2);
                expect(fragments.map((row) => row.height)).toEqual(keepWhole ? [40] : [20, 20]);
                expect(fragments.map((row) => row.cells.map((cell) => cell.sections.flatMap((section) => section.columns)
                    .flatMap((column) => column.lines)
                    .flatMap((line) => line.divides)
                    .flatMap((divide) => divide.glyphGroup)
                    .map((glyph) => glyph.content)
                    .join(''))))
                    .toEqual(keepWhole ? [['投资活动合计\r', '-57\r']] : [['投资活', '-57\r'], ['动合计\r', '']]);
                const continuationIndex = dataStream.indexOf('动合计');
                const caret = skeleton.findNodePositionByCharIndex(continuationIndex)!;
                expect(caret.page).toBe(1);
                expect(skeleton.findBodyPageIndexByCharIndex(continuationIndex)).toBe(1);
                expect(skeleton.findCharIndexByPosition(caret)).toBe(continuationIndex);

                const pages = skeleton.getSkeletonData()!.pages;
                const originals = pages.slice();
                const expected = Array.from(dataStream, (_, index) => skeleton.findBodyPageIndexByCharIndex(index));
                try {
                    for (const [i, page] of originals.entries()) {
                        pages[i] = hydrateDocumentSkeletonPageMaterializationPlaceholder(serializeDocumentSkeletonPage(page));
                    }
                    expect(Array.from(dataStream, (_, index) => skeleton.findBodyPageIndexByCharIndex(index))).toEqual(expected);
                } finally {
                    pages.splice(0, pages.length, ...originals);
                }
            }
            expect(normalizeSkeleton(incremental.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(synchronous.getSkeletonData()!.pages));
        } finally {
            measureSpy.mockRestore();
            incremental.dispose();
            synchronous.dispose();
            univer.dispose();
        }
    });

    it.each([
        { scrollLeft: 0, leadingInsetLeft: 0 },
        { scrollLeft: 8, leadingInsetLeft: 4 },
    ])('hit-tests the first visible table column without counting page padding twice ($scrollLeft/$leadingInsetLeft)', ({ scrollLeft, leadingInsetLeft }) => {
        const univer = new Univer();
        const T = DataStreamTreeTokenType;
        const table = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_CELL_START}Other${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const prefix = `Heading${T.PARAGRAPH}`;
        const dataStream = `${prefix}${table}Tail${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const model = new DocumentDataModel({
            id: 'wide-table-hit-test',
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({ startIndex: match.index!, paragraphId: `wide-table-p-${index}` })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, index) => ({ startIndex: match.index!, sectionId: `wide-table-s-${index}` })),
                tables: [{ tableId: 'table', startIndex: prefix.length, endIndex: prefix.length + table.length }],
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
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 400 } },
                    tableRows: [{
                        tableCells: [{}, {}],
                        trHeight: { val: { v: 40 }, hRule: TableRowHeightRule.AT_LEAST },
                    }],
                    tableColumns: [0, 1].map(() => ({ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } })),
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 600, height: 700 },
                marginLeft: 96,
                marginRight: 96,
                marginTop: 96,
                marginBottom: 96,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const tableSkeleton = [...page.skeTables.values()][0];
            const cell = tableSkeleton.rows[0].cells[0];
            const section = cell.sections[0];
            const column = section.columns[0];
            const line = column.lines[0];
            const divide = line.divides[0];
            const glyph = divide.glyphGroup[0];
            const x = page.marginLeft + tableSkeleton.left + cell.left + cell.marginLeft + column.left + divide.left + glyph.left + glyph.width / 2;
            const y = page.marginTop + tableSkeleton.top + cell.marginTop + section.top + line.top + line.lineHeight / 2;
            expect(skeleton.findNodeByCoord(new Vector2(x, y), PageLayoutType.VERTICAL, 0, 20)?.node === glyph).toBe(true);
            setDocsTableRenderViewportProvider((unitId, tableId) => unitId === model.getUnitId() && tableId === 'table'
                ? { contentWidth: tableSkeleton.width, viewportWidth: 200, scrollLeft, leadingInsetLeft }
                : null);
            for (const restrictions of [undefined, { strict: false, segmentId: '', segmentPage: -1 }, { strict: true, segmentId: '', segmentPage: -1 }]) {
                expect(skeleton.findNodeByCoord(new Vector2(x - scrollLeft, y), PageLayoutType.VERTICAL, 0, 20, restrictions)?.node === glyph).toBe(true);
            }
        } finally {
            setDocsTableRenderViewportProvider(null);
            skeleton.dispose();
            univer.dispose();
        }
    });

    it('rejects a new caret on retained geometry until the edited page is published', () => {
        const univer = new Univer();
        const skeleton = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel({
                id: 'unpublished-hit-test',
                body: { dataStream: 'Hello\r\n', paragraphs: [{ startIndex: 5, paragraphId: 'paragraph' }] },
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 300, height: 400 } },
            })),
            univer.__getInjector().get(LocaleService)
        );
        skeleton.calculate();
        const page = skeleton.getSkeletonData()!.pages[0];
        const coord = new Vector2(page.marginLeft + 5, page.marginTop + 5);
        expect(skeleton.findNodeByCoord(coord, PageLayoutType.VERTICAL, 0, 20)).toBeTruthy();
        const generation = skeleton.startIncrementalLayout({ reason: 'edit', anchor: 3, reuseUnaffectedTail: false });

        expect(skeleton.findNodeByCoord(coord, PageLayoutType.VERTICAL, 0, 20) == null).toBe(true);
        expect(skeleton.findNodeByCoord(new Vector2(coord.x, page.pageHeight * 10), PageLayoutType.VERTICAL, 0, 20) == null)
            .toBe(true);

        let progress = skeleton.stepIncrementalLayout(generation, 8);
        for (let i = 0; i < 100 && !progress.complete; i++) {
            progress = skeleton.stepIncrementalLayout(generation, 8);
        }
        expect(progress.complete).toBe(true);
        expect(skeleton.findNodeByCoord(coord, PageLayoutType.VERTICAL, 0, 20)).toBeTruthy();
        skeleton.dispose();
        univer.dispose();
    });

    it.each(['isLayoutPlaceholder', 'isMaterializationPlaceholder'] as const)(
        'does not resolve a caret on an %s page to a neighboring page',
        (placeholderFlag) => {
            const univer = new Univer();
            const skeleton = DocumentSkeleton.create(
                new DocumentViewModel(new DocumentDataModel({
                    id: 'placeholder-hit-test',
                    body: { dataStream: 'Hello\r\n', paragraphs: [{ startIndex: 5, paragraphId: 'placeholder-paragraph' }] },
                    documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 300, height: 400 } },
                })),
                univer.__getInjector().get(LocaleService)
            );
            skeleton.calculate();
            const data = skeleton.getSkeletonData()!;
            const readyPage = data.pages[0];
            const placeholder = {
                ...readyPage,
                [placeholderFlag]: true,
                sections: placeholderFlag === 'isLayoutPlaceholder' ? readyPage.sections : [],
                skeTables: new Map(),
                skeColumnGroups: new Map(),
            };
            data.pages.push(placeholder);
            const x = readyPage.marginLeft + 10;
            for (const offsetY of [1, readyPage.marginTop + 10]) {
                const y = readyPage.pageHeight + 20 + offsetY;
                for (const restrictions of [undefined, { strict: true, segmentId: '', segmentPage: -1 }, { strict: false, segmentId: '', segmentPage: -1 }]) {
                    const hit = skeleton.findNodeByCoord(new Vector2(x, y), PageLayoutType.VERTICAL, 0, 20, restrictions);
                    expect(hit == null).toBe(true);
                }
            }
            expect(skeleton.findNodeByCoord(
                new Vector2(x, readyPage.marginTop + 10),
                PageLayoutType.VERTICAL,
                0,
                20
            )).toBeTruthy();
            skeleton.dispose();
            univer.dispose();
        }
    );

    it('publishes one presentation batch while preserving incompatible flow metrics', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = createDocumentModelWithStyle('Presentation refresh\r', {});
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);
        skeleton.calculate();

        const drawings = skeleton.getSkeletonData()?.pages[0].skeDrawings;
        expect(drawings).toBeDefined();
        drawings?.set('stable', createSkeletonDrawing('stable', documentModel.getUnitId()));
        drawings?.set('flow-change', createSkeletonDrawing('flow-change', documentModel.getUnitId()));

        const unregister = setDocsCustomBlockRenderViewportProvider((_unitId, drawingId) => ({
            width: drawingId === 'flow-change' ? 101 : 100,
            height: 50,
            contentHeight: 60,
            viewScale: 0.5,
            viewportHeight: 99,
        }));
        const result = skeleton.refreshCustomBlockPresentationViewports();

        expect(result).toEqual({ didRefresh: true, requiresLayout: true });
        expect(drawings?.get('stable')?.customBlockRenderViewport).toMatchObject({
            contentHeight: 60,
            viewScale: 0.5,
            viewportHeight: 99,
        });
        expect(drawings?.get('flow-change')?.customBlockRenderViewport).toMatchObject({
            contentHeight: 50,
            viewScale: 0.5,
            viewportHeight: 99,
        });

        unregister();
        skeleton.dispose();
        univer.dispose();
    });

    it('uses empty paragraph glyphs as mouse hit-test targets', () => {
        const body = createPage(DocumentSkeletonPageType.BODY, 0);
        const emptyParagraphGlyph = {
            st: 4,
            ed: 4,
            count: 1,
            width: 0,
            left: 0,
            xOffset: 0,
            content: '',
            raw: DataStreamTreeTokenType.PARAGRAPH,
            streamType: DataStreamTreeTokenType.PARAGRAPH,
            glyphType: GlyphType.WORD,
        } as any;
        const emptyDivide = {
            st: 4,
            ed: 4,
            left: 0,
            glyphGroup: [emptyParagraphGlyph],
        } as any;
        const emptyLine = {
            st: 4,
            ed: 4,
            top: 30,
            lineHeight: 20,
            divides: [emptyDivide],
        } as any;

        emptyParagraphGlyph.parent = emptyDivide;
        emptyDivide.parent = emptyLine;
        emptyLine.parent = body.column;
        body.column.lines.push(emptyLine);
        body.column.ed = 4;
        body.section.ed = 4;
        body.page.ed = 4;

        const docViewModel = {
            getDataModel: () => ({
                documentStyle: {
                    pageSize: { width: 210, height: 297 },
                },
            }),
            dispose: vi.fn(),
        } as any;
        const skeleton = new DocumentSkeleton(docViewModel, {} as any);
        const skeletonData = {
            pages: [body.page],
            skeHeaders: new Map(),
            skeFooters: new Map(),
        };
        (skeleton as any)._skeletonData = skeletonData;
        body.page.parent = skeletonData;

        const node = skeleton.findNodeByCoord(new Vector2(20, 50), PageLayoutType.VERTICAL, 0, 0);

        expect(node?.node).toBe(emptyParagraphGlyph);
    });

    it('covers size and position search for body/header/footer/cell pages', () => {
        const body = createPage(DocumentSkeletonPageType.BODY, 0);
        const header = createPage(DocumentSkeletonPageType.HEADER, 200);
        const footer = createPage(DocumentSkeletonPageType.FOOTER, 300);
        const cell = createPage(DocumentSkeletonPageType.CELL, 100, 'table-1');
        const coveredCell = createPage(DocumentSkeletonPageType.CELL, 0, 'table-1');
        coveredCell.page.ed = 0;
        coveredCell.page.isMergedCellCovered = true;

        const row = { cells: [coveredCell.page, cell.page] } as any;
        const table = { rows: [row], tableId: 'table-1' } as any;
        row.parent = table;
        coveredCell.page.parent = row;
        cell.page.parent = row;
        table.parent = body.page;
        body.page.skeTables = new Map([['table-1', table]]);

        const docViewModel = {
            getDataModel: () => ({
                documentStyle: {
                    pageSize: { width: 210, height: 297 },
                },
            }),
            dispose: vi.fn(),
        } as any;

        const skeleton = new DocumentSkeleton(docViewModel, {} as any);
        const skeletonData = {
            pages: [body.page],
            skeHeaders: new Map([
                ['header-seg', new Map([[body.page.pageWidth, header.page]])],
            ]),
            skeFooters: new Map([
                ['footer-seg', new Map([[body.page.pageWidth, footer.page]])],
            ]),
        };
        (skeleton as any)._skeletonData = skeletonData;
        body.page.parent = skeletonData;

        expect(skeleton.getPageSize()).toEqual({ width: 210, height: 297 });
        expect(skeleton.getActualSize()).toEqual({ actualWidth: 200, actualHeight: 80 });
        skeleton.resetInitialWidth();

        const bodyPos = skeleton.findPositionByGlyph(body.glyphs.glyphA as any, 0);
        expect(bodyPos).toEqual(expect.objectContaining({
            pageType: DocumentSkeletonPageType.BODY,
            page: 0,
            glyph: 1,
        }));

        const cellPos = skeleton.findPositionByGlyph(cell.glyphs.glyphA as any, 0);
        expect(cellPos?.pageType).toBe(DocumentSkeletonPageType.CELL);
        expect(cellPos?.path).toEqual(['pages', 0, 'skeTables', 'table-1', 'rows', 0, 'cells', 1]);

        const byBodyCoord = skeleton.findGlyphByPosition({
            pageType: DocumentSkeletonPageType.BODY,
            section: 0,
            column: 0,
            line: 0,
            divide: 0,
            glyph: 0,
            segmentPage: 0,
            path: ['pages', 0],
            isBack: true,
        } as any);
        expect(byBodyCoord).toBe(body.glyphs.glyphA);

        const byHeaderCoord = skeleton.findGlyphByPosition({
            pageType: DocumentSkeletonPageType.HEADER,
            section: 0,
            column: 0,
            line: 0,
            divide: 0,
            glyph: 1,
            segmentPage: 0,
            path: ['pages', 0],
            isBack: false,
        } as any);
        expect(byHeaderCoord).toBe(header.glyphs.glyphA);

        const byFooterCoord = skeleton.findGlyphByPosition({
            pageType: DocumentSkeletonPageType.FOOTER,
            section: 0,
            column: 0,
            line: 0,
            divide: 0,
            glyph: 2,
            segmentPage: 0,
            path: ['pages', 0],
            isBack: true,
        } as any);
        expect(byFooterCoord).toBe(footer.glyphs.glyphB);

        const headerCell = createPage(DocumentSkeletonPageType.CELL, 400, 'header-table-1');
        const headerRow = { cells: [headerCell.page] } as any;
        const headerTable = { rows: [headerRow], tableId: 'header-table-1' } as any;
        headerRow.parent = headerTable;
        headerCell.page.parent = headerRow;
        headerTable.parent = header.page;
        header.page.skeTables = new Map([['header-table-1', headerTable]]);
        header.page.parent = skeletonData;

        const headerCellPos = skeleton.findPositionByGlyph(headerCell.glyphs.glyphA as any, 0);
        expect(headerCellPos).toEqual(expect.objectContaining({
            page: 0,
            pageType: DocumentSkeletonPageType.CELL,
            path: ['skeTables', 'header-table-1', 'rows', 0, 'cells', 0],
            segmentPage: 0,
        }));
        expect(skeleton.findGlyphByPosition({
            ...headerCellPos,
            isBack: true,
        } as any)).toBe(headerCell.glyphs.glyphA);
        expect(skeleton.findNodePositionByCharIndex(401, true, 'header-seg', 0)).toEqual(expect.objectContaining({
            page: 0,
            pageType: DocumentSkeletonPageType.CELL,
            path: ['skeTables', 'header-table-1', 'rows', 0, 'cells', 0],
            segmentPage: 0,
        }));

        const charIndexBack = skeleton.findCharIndexByPosition({
            pageType: DocumentSkeletonPageType.BODY,
            section: 0,
            column: 0,
            line: 0,
            divide: 0,
            glyph: 2,
            segmentPage: 0,
            path: ['pages', 0],
            isBack: true,
        } as any);
        expect(charIndexBack).toBe(2);

        const charIndexFore = skeleton.findCharIndexByPosition({
            pageType: DocumentSkeletonPageType.BODY,
            section: 0,
            column: 0,
            line: 0,
            divide: 0,
            glyph: 2,
            segmentPage: 0,
            path: ['pages', 0],
            isBack: false,
        } as any);
        expect(charIndexFore).toBe(4);

        const nodePosBody = skeleton.findNodePositionByCharIndex(2, true);
        expect(nodePosBody?.pageType).toBe(DocumentSkeletonPageType.BODY);
        expect(skeleton.findNodePositionByCharIndex(0)?.pageType).toBe(DocumentSkeletonPageType.BODY);
        const nodePosHeader = skeleton.findNodePositionByCharIndex(201, false, 'header-seg', 0);
        expect(nodePosHeader?.pageType).toBe(DocumentSkeletonPageType.HEADER);
        const nodePosFooter = skeleton.findNodePositionByCharIndex(301, false, 'footer-seg', 0);
        expect(nodePosFooter?.pageType).toBe(DocumentSkeletonPageType.FOOTER);
        const nodePosCell = skeleton.findNodePositionByCharIndex(101, true);
        expect(nodePosCell?.pageType).toBe(DocumentSkeletonPageType.CELL);

        expect(skeleton.findNodeByCharIndex(2)).toBe(body.glyphs.glyphB);
        expect(skeleton.findNodeByCharIndex(0)).toBe(body.glyphs.listGlyph);
        expect(skeleton.findNodeByCharIndex(201, 'header-seg', 0)).toBe(header.glyphs.glyphA);
        expect(skeleton.findNodeByCharIndex(999)).toBeUndefined();

        skeleton.dispose();
        expect(docViewModel.dispose).toHaveBeenCalled();
    });

    it.each([true, false])('retains the current page until its authoritative Worker update (projected: %s)', (hasProjection) => {
        const { injector } = createParagraphLayoutTestBed('30', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });

        const skeleton = injector.get(DocumentSkeleton);
        const progress = completeIncrementalLayout(skeleton);
        const data = skeleton.getSkeletonData()!;
        const original = data.pages[0];
        const publication: IDocumentLayoutPageGeometryPublication = {
            kind: 'page',
            left: data.left,
            top: data.top,
            st: data.st,
            resources: { reset: false, skeHeaders: [], skeFooters: [], skeListLevel: null, drawingAnchor: null },
            pages: [{ pageIndex: 0, page: { ...serializeDocumentSkeletonPage(original), pageWidth: 329 } }],
        };
        skeleton.beginExternalLayout({
            reason: 'edit',
            protectedRange: { mode: 'paginated', startPageIndex: 0, endPageIndex: 0, releaseOnReferenceProjection: true },
        });
        const partial = { ...progress, complete: false, paginationRevision: 0 };
        skeleton.applyLayoutPublication(publication, partial);
        expect(data.pages[0]).toBe(original);
        if (hasProjection) {
            const projected = { pageIndex: 0, page: { ...publication.pages[0].page, pageWidth: 331 } };
            skeleton.applyLayoutPublication({ ...publication, pages: [projected] }, { ...partial, paginationRevision: 1 });
            expect(data.pages[0].pageWidth).toBe(331);
        }
        skeleton.applyLayoutPublication({ ...publication, pages: [] }, progress);
        expect(data.pages[0].pageWidth).toBe(hasProjection ? 331 : 329);
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('does not count retained geometry as published Worker progress (flavor: %s)', (documentFlavor) => {
        const univer = new Univer();
        const model = createDocumentModelWithStyle('Retained paragraph.\r'.repeat(30), {});
        model.updateDocumentStyle({ documentFlavor });
        model.updateDocumentDataPageSize(240, 180);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        skeleton.calculate();
        const pages = skeleton.getSkeletonData()!.pages;
        expect(pages.length).toBeGreaterThan(0);

        // A new edit can supersede an external layout before its first publication.
        for (let edit = 0; edit < 2; edit++) {
            skeleton.beginExternalLayout({ reason: 'edit' });
            expect(skeleton.getLayoutProgress()).toMatchObject({
                complete: false,
                didPublish: false,
                processedBlockCount: 0,
                publishedPageCount: 0,
                pageCount: pages.length,
                estimatedPageCount: pages.length,
            });
            expect(skeleton.getSkeletonData()!.pages).toBe(pages);
        }

        skeleton.dispose();
        model.dispose();
        univer.dispose();
    });

    it('publishes new sections beyond the retained Main interaction window before completion', () => {
        const univer = new Univer();
        const content = `Modern paragraph across imported pages.${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.PAGE_BREAK}`.repeat(40);
        const model = createDocumentModelWithStyle(content, {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        model.updateDocumentDataPageSize(240, 180);
        model.getBody()!.sectionBreaks![0].pageSize = { width: 240, height: 180 };
        const localeService = univer.__getInjector().get(LocaleService);
        const main = DocumentSkeleton.create(new DocumentViewModel(model), localeService);
        const worker = DocumentSkeleton.create(new DocumentViewModel(model), localeService);
        try {
            const mainGeneration = main.startIncrementalLayout({ reason: 'initial', anchor: 0 });
            let mainProgress = main.stepIncrementalLayout(mainGeneration, 0);
            for (let step = 0; step < 100 && !mainProgress.didPublishAnchor; step++) {
                mainProgress = main.stepIncrementalLayout(mainGeneration, 0);
            }
            expect(mainProgress.didPublishAnchor).toBe(true);
            const retainedPage = main.getSkeletonData()!.pages[0];
            const initialSectionCount = retainedPage.sections.length;
            const protectedLine = retainedPage.sections[0].columns[0].lines[0];
            const protectedEnd = protectedLine.ed;
            const protectedGeometry = {
                st: protectedLine.st,
                ed: protectedLine.ed,
                top: protectedLine.top,
                lineHeight: protectedLine.lineHeight,
            };
            main.beginExternalLayout({
                reason: 'edit',
                protectedRange: { mode: 'continuous', startOffset: 0, endOffset: protectedEnd },
            });
            const workerGeneration = worker.startIncrementalLayout({ reason: 'initial' });
            let snapshot: ReturnType<typeof serializeDocumentSkeletonContinuousBlock>['snapshot'] | null = null;
            let publishedNewSection = false;
            let complete = false;
            for (let step = 0; step < 1000; step++) {
                const progress = worker.stepIncrementalLayout(workerGeneration, 0);
                if (!progress.didPublish) {
                    continue;
                }
                const data = worker.getSkeletonData()!;
                const serialized = serializeDocumentSkeletonContinuousBlock(data.pages[0], snapshot);
                snapshot = serialized.snapshot;
                expect(() => main.applyLayoutPublication({
                    kind: 'block',
                    left: data.left,
                    top: data.top,
                    st: data.st,
                    ed: data.ed,
                    block: serialized.block,
                    resources: { reset: step === 0, skeHeaders: [], skeFooters: [], skeListLevel: null, drawingAnchor: null },
                }, progress)).not.toThrow();
                if (!progress.complete) {
                    const visible = main.getSkeletonData()!.pages[0];
                    expect(visible.sections[0].columns[0].lines[0]).toMatchObject(protectedGeometry);
                    publishedNewSection ||= visible.sections.slice(initialSectionCount).some((section) =>
                        section.columns.some((column) => column.lines.some((line) => line.ed > protectedEnd))
                    );
                } else {
                    complete = true;
                    break;
                }
            }
            expect(publishedNewSection).toBe(true);
            expect(complete).toBe(true);
            expect(serializeDocumentSkeletonPage(main.getSkeletonData()!.pages[0]))
                .toEqual(serializeDocumentSkeletonPage(worker.getSkeletonData()!.pages[0]));
        } finally {
            main.dispose();
            worker.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it('hit-tests imported sections throughout a modern page while Worker layout is pending', () => {
        const univer = new Univer();
        const content = 'Modern paragraph with an empty paragraph below.\r\r'.repeat(30);
        const model = createDocumentModelWithStyle(content, {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        model.updateDocumentDataPageSize(240, 180);
        const importedSection = model.getBody()!.sectionBreaks![0];
        importedSection.pageSize = { width: 240, height: 180 };
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        skeleton.calculate();
        const page = skeleton.getSkeletonData()!.pages[0];
        const section = page.sections[page.sections.length - 1];
        const column = section.columns[0];
        const line = column.lines[column.lines.length - 2];
        const divide = line.divides[0];
        const glyph = divide.glyphGroup[0];
        const coord = Vector2.FromArray([
            page.marginLeft + column.left + divide.left + glyph.left + glyph.width / 2,
            page.marginTop + section.top + line.top + line.lineHeight / 2,
        ]);
        expect(coord.y).toBeGreaterThan(180);
        expect(page.pageHeight).toBe(Number.POSITIVE_INFINITY);
        expect(importedSection.pageSize).toEqual({ width: 240, height: 180 });
        skeleton.beginExternalLayout({
            reason: 'edit',
            protectedRange: { mode: 'continuous', startOffset: 0, endOffset: content.length },
        });
        expect(skeleton.getLayoutProgress()?.complete).toBe(false);
        expect(skeleton.findEditAreaByCoord(coord, PageLayoutType.VERTICAL, 0, 0)).toMatchObject({
            editArea: 'BODY',
            pageNumber: 0,
        });
        const hit = skeleton.findNodeByCoord(coord, PageLayoutType.VERTICAL, 0, 0, {
            strict: false,
            segmentId: '',
            segmentPage: -1,
        });
        expect(hit?.node).toBe(glyph);
        expect(skeleton.findPositionByGlyph(hit!.node, -1)?.page).toBe(0);
        skeleton.dispose();
        model.dispose();
        univer.dispose();
    });

    it('keeps unaffected modern paragraphs clickable before the edited paragraph is ready', () => {
        const univer = new Univer();
        const text = 'Unchanged paragraph.\r\rChanged paragraph.\r';
        const model = createDocumentModelWithStyle(text, {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        skeleton.calculate();
        const page = skeleton.getSkeletonData()!.pages[0];
        const section = page.sections[0];
        const column = section.columns[0];
        const pointForLine = (index: number) => {
            const line = column.lines[index];
            const divide = line.divides[0];
            const glyph = divide.glyphGroup[0];
            return Vector2.FromArray([
                page.marginLeft + column.left + divide.left + glyph.left + glyph.width / 2,
                page.marginTop + section.top + line.top + line.lineHeight / 2,
            ]);
        };
        const prefixPoint = pointForLine(0);
        const changedPoint = pointForLine(column.lines.length - 1);
        const anchor = text.indexOf('Changed');
        skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor,
            priorityAnchor: anchor + 1,
            invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 },
        });
        expect(skeleton.getLayoutProgress()?.anchorReady).toBe(false);
        expect(skeleton.findNodeByCoord(prefixPoint, PageLayoutType.VERTICAL, 0, 0)?.node.content).toBe('U');
        expect(skeleton.findNodeByCoord(changedPoint, PageLayoutType.VERTICAL, 0, 0)).toBeNull();
        skeleton.dispose();
        model.dispose();
        univer.dispose();
    });

    it('covers coordinate search helpers and nearest-node strategies', () => {
        const body = createPage(DocumentSkeletonPageType.BODY, 0);
        const header = createPage(DocumentSkeletonPageType.HEADER, 200);
        const footer = createPage(DocumentSkeletonPageType.FOOTER, 300);

        const univer = new Univer();
        const model = createDocumentModelWithStyle('ABC', {});
        model.updateDocumentStyle({ pageSize: { width: 210, height: 297 } });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        (skeleton as any)._skeletonData = {
            pages: [body.page],
            skeHeaders: new Map([['header-seg', new Map([[body.page.pageWidth, header.page]])]]),
            skeFooters: new Map([['footer-seg', new Map([[body.page.pageWidth, footer.page]])]]),
        };
        body.page.parent = (skeleton as any)._skeletonData;

        const headerArea = skeleton.findEditAreaByCoord(Vector2.FromArray([20, 5]), PageLayoutType.VERTICAL, 0, 0);
        const bodyArea = skeleton.findEditAreaByCoord(Vector2.FromArray([20, 20]), PageLayoutType.VERTICAL, 0, 0);
        const footerArea = skeleton.findEditAreaByCoord(Vector2.FromArray([20, 75]), PageLayoutType.VERTICAL, 0, 0);
        expect(headerArea.editArea).toBe('HEADER');
        expect(bodyArea.editArea).toBe('BODY');
        expect(['FOOTER', 'BODY']).toContain(footerArea.editArea);

        const hitNode = skeleton.findNodeByCoord(
            Vector2.FromArray([12, 20]),
            PageLayoutType.VERTICAL,
            0,
            0
        );
        expect(hitNode).toBeTruthy();

        const strictNode = skeleton.findNodeByCoord(
            Vector2.FromArray([12, 20]),
            PageLayoutType.VERTICAL,
            0,
            0,
            {
                strict: true,
                segmentId: 'header-seg',
                segmentPage: 0,
            }
        );
        expect(strictNode).toBeUndefined();

        const relaxedNode = skeleton.findNodeByCoord(
            Vector2.FromArray([12, 20]),
            PageLayoutType.VERTICAL,
            0,
            0,
            {
                strict: false,
                segmentId: 'footer-seg',
                segmentPage: 0,
            }
        );
        expect(relaxedNode).toBeUndefined();

        expect((skeleton as any)._getNearestNode([], [])).toBeUndefined();
        expect((skeleton as any)._getNearestNode(
            [{ node: body.glyphs.glyphA }],
            [{ coordInPage: true, distance: 1, nestLevel: 0 }]
        )).toEqual({ node: body.glyphs.glyphA });
        expect((skeleton as any)._getNearestNode(
            [{ node: body.glyphs.glyphA }, { node: body.glyphs.glyphB }],
            [
                { coordInPage: false, distance: 2, nestLevel: 0 },
                { coordInPage: true, distance: 3, nestLevel: 1 },
            ]
        )).toEqual({ node: body.glyphs.glyphB });

        expect((skeleton as any)._getPageBoundingBox(body.page, PageLayoutType.VERTICAL)).toEqual(
            expect.objectContaining({ endX: body.page.pageWidth })
        );
        expect((skeleton as any)._getPageBoundingBox(body.page, PageLayoutType.HORIZONTAL)).toEqual(
            expect.objectContaining({ endY: body.page.pageHeight })
        );

        (skeleton as any)._translatePage(body.page, PageLayoutType.VERTICAL, 1, 2);
        expect((skeleton as any)._findLiquid.x).toBeGreaterThanOrEqual(0);
        skeleton.dispose();
        model.dispose();
        univer.dispose();
    });

    it('finds nodes by coordinate inside column group columns', () => {
        const body = createPage(DocumentSkeletonPageType.BODY, 0);
        const columnPage = createPage(DocumentSkeletonPageType.CELL, 100);
        body.column.lines = [];
        body.page.ed = 110;
        body.section.ed = 110;
        body.column.ed = 110;
        columnPage.page.pageWidth = 100;
        columnPage.page.pageHeight = 80;
        columnPage.page.marginLeft = 0;
        columnPage.page.marginTop = 0;
        columnPage.page.marginRight = 0;
        columnPage.page.marginBottom = 0;
        columnPage.glyphs.glyphA.left = 0;
        columnPage.glyphs.glyphA.width = 10;
        columnPage.divide.glyphGroup = [columnPage.glyphs.glyphA];

        const columnGroup = {
            columns: [
                {
                    columnId: 'col-1',
                    left: 60,
                    top: 0,
                    width: 100,
                    height: 80,
                    st: 100,
                    ed: 110,
                    page: columnPage.page,
                },
            ],
            width: 180,
            height: 80,
            top: 30,
            left: 20,
            st: 90,
            ed: 110,
            columnGroupId: 'cg-1',
            parent: body.page,
        } as any;
        columnGroup.columns[0].parent = columnGroup;
        columnPage.page.parent = columnGroup.columns[0];
        body.page.skeColumnGroups.set('cg-1', columnGroup);

        const docViewModel = {
            getDataModel: () => ({
                documentStyle: {
                    pageSize: { width: 210, height: 297 },
                },
            }),
            getHeaderFooterTreeMap: () => ({
                headerTreeMap: new Map(),
                footerTreeMap: new Map(),
            }),
            dispose: vi.fn(),
        } as any;
        const skeleton = new DocumentSkeleton(docViewModel, {} as any);
        const skeletonData = {
            pages: [body.page],
            skeHeaders: new Map(),
            skeFooters: new Map(),
        };
        body.page.parent = skeletonData as any;
        (skeleton as any)._skeletonData = skeletonData;

        const node = skeleton.findNodeByCoord(
            Vector2.FromArray([90, 45]),
            PageLayoutType.VERTICAL,
            0,
            0
        );

        expect(node?.node).toBe(columnPage.glyphs.glyphA);
        expect(skeleton.findNodeByCharIndex(100)).toBe(columnPage.glyphs.glyphA);
        expect(skeleton.findNodePositionByCharIndex(110)?.path).toEqual([
            'pages',
            0,
            'skeColumnGroups',
            'cg-1',
            'columns',
            0,
            'page',
        ]);
    });

    it('restores coordinate state after exact and nearest nested-cell hits', () => {
        const univer = new Univer();
        const model = new DocumentDataModel({ id: 'nested-hit-state', body: { dataStream: 'ABC\r\n', paragraphs: [{ startIndex: 3, paragraphId: 'p' }], sectionBreaks: [{ startIndex: 4, sectionId: 's' }] } });
        const viewModel = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(viewModel, univer.__getInjector().get(LocaleService));
        const body = createPage(DocumentSkeletonPageType.BODY, 0);
        const cell = createPage(DocumentSkeletonPageType.CELL, 0);
        body.column.lines = [];
        body.page.pageHeight = 200;
        cell.page.pageWidth = 80;
        cell.page.pageHeight = 80;
        cell.page.left = 15;
        cell.section.top = 4;
        cell.column.left = 6;
        cell.line.top = 7;
        cell.divide.left = 2;
        cell.divide.paddingLeft = 3;
        const row = { top: 10, cells: [cell.page], index: 0 };
        const table = { tableId: 'nested-hit-table', top: 30, left: 20, width: 100, height: 100, rows: [row] };
        body.page.skeTables.set(table.tableId, table);
        const internalSkeleton = skeleton as any;
        const liquid = internalSkeleton._findLiquid;
        liquid.translateBy(10, 20);
        liquid.translateSave();
        try {
            for (const [x, y, expected] of [[71, 93, cell.glyphs.glyphA], [79, 125, cell.glyphs.glyphB], [71, 93, cell.glyphs.glyphA]] as const) {
                const result = internalSkeleton._collectNearestNode(body.page, DocumentSkeletonPageType.BODY, body.page, '', 0, { nearestNodeList: [], nearestNodeDistanceList: [] }, x, y, 1);
                expect(result?.node).toBe(expected);
                expect([liquid.x, liquid.y]).toEqual([10, 20]);
                expect(liquid._translateSaveList).toHaveLength(1);
            }
        } finally {
            liquid.translateRestore();
            skeleton.dispose();
            viewModel.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it('resolves char positions inside tables nested in column group columns', () => {
        const body = createPage(DocumentSkeletonPageType.BODY, 0);
        const columnPage = createPage(DocumentSkeletonPageType.CELL, 100);
        const cellPage = createPage(DocumentSkeletonPageType.CELL, 130, 'nested-table');
        body.column.lines = [];
        body.page.ed = 150;
        body.section.ed = 150;
        body.column.ed = 150;
        columnPage.page.st = 100;
        columnPage.page.ed = 150;
        columnPage.section.ed = 150;
        columnPage.column.ed = 150;
        cellPage.glyphs.glyphA.left = 0;
        cellPage.glyphs.glyphA.width = 10;
        cellPage.divide.glyphGroup = [cellPage.glyphs.glyphA];

        const row = {
            cells: [cellPage.page],
            index: 0,
            top: 0,
        } as any;
        const table = {
            rows: [row],
            tableId: 'nested-table',
            parent: columnPage.page,
        } as any;
        row.parent = table;
        cellPage.page.parent = row;
        columnPage.page.skeTables = new Map([['nested-table', table]]);

        const columnGroup = {
            columns: [{
                columnId: 'col-1',
                left: 60,
                top: 0,
                width: 100,
                height: 80,
                st: 100,
                ed: 150,
                page: columnPage.page,
            }],
            width: 180,
            height: 80,
            top: 30,
            left: 20,
            st: 90,
            ed: 150,
            columnGroupId: 'cg-1',
            parent: body.page,
        } as any;
        columnGroup.columns[0].parent = columnGroup;
        columnPage.page.parent = columnGroup.columns[0];
        body.page.skeColumnGroups.set('cg-1', columnGroup);

        const docViewModel = {
            getDataModel: () => ({
                documentStyle: {
                    pageSize: { width: 210, height: 297 },
                },
            }),
            getHeaderFooterTreeMap: () => ({
                headerTreeMap: new Map(),
                footerTreeMap: new Map(),
            }),
            dispose: vi.fn(),
        } as any;
        const skeleton = new DocumentSkeleton(docViewModel, {} as any);
        const skeletonData = {
            pages: [body.page],
            skeHeaders: new Map(),
            skeFooters: new Map(),
        };
        body.page.parent = skeletonData as any;
        (skeleton as any)._skeletonData = skeletonData;

        expect(skeleton.findNodeByCharIndex(130)).toBe(cellPage.glyphs.glyphA);
        expect(skeleton.findNodePositionByCharIndex(130)?.path).toEqual([
            'pages',
            0,
            'skeColumnGroups',
            'cg-1',
            'columns',
            0,
            'page',
            'skeTables',
            'nested-table',
            'rows',
            0,
            'cells',
            0,
        ]);
    });

    it('does not search column content when the coordinate is below the column group bounds', () => {
        const body = createPage(DocumentSkeletonPageType.BODY, 0);
        const columnPage = createPage(DocumentSkeletonPageType.CELL, 100);
        body.line.top = 130;
        body.page.height = 260;
        body.page.pageHeight = 260;
        body.page.ed = 110;
        body.section.ed = 110;
        body.column.ed = 110;
        columnPage.page.pageWidth = 100;
        columnPage.page.pageHeight = 500;
        columnPage.page.marginLeft = 0;
        columnPage.page.marginTop = 0;
        columnPage.page.marginRight = 0;
        columnPage.page.marginBottom = 0;
        columnPage.glyphs.glyphA.left = 0;
        columnPage.glyphs.glyphA.width = 10;
        columnPage.divide.glyphGroup = [columnPage.glyphs.glyphA];

        const columnGroup = {
            columns: [{
                columnId: 'col-1',
                left: 60,
                top: 0,
                width: 100,
                height: 80,
                st: 100,
                ed: 110,
                page: columnPage.page,
            }],
            width: 180,
            height: 80,
            top: 30,
            left: 20,
            st: 90,
            ed: 110,
            columnGroupId: 'cg-1',
            parent: body.page,
        } as any;
        columnGroup.columns[0].parent = columnGroup;
        columnPage.page.parent = columnGroup.columns[0];
        body.page.skeColumnGroups.set('cg-1', columnGroup);

        const docViewModel = {
            getDataModel: () => ({
                documentStyle: {
                    pageSize: { width: 210, height: 297 },
                },
            }),
            getHeaderFooterTreeMap: () => ({
                headerTreeMap: new Map(),
                footerTreeMap: new Map(),
            }),
            dispose: vi.fn(),
        } as any;
        const skeleton = new DocumentSkeleton(docViewModel, {} as any);
        const skeletonData = {
            pages: [body.page],
            skeHeaders: new Map(),
            skeFooters: new Map(),
        };
        body.page.parent = skeletonData as any;
        (skeleton as any)._skeletonData = skeletonData;

        const node = skeleton.findNodeByCoord(
            Vector2.FromArray([170, 145]),
            PageLayoutType.VERTICAL,
            0,
            0
        );

        expect(Object.values(body.glyphs)).toContain(node?.node);
        expect(node?.node).not.toBe(columnPage.glyphs.glyphA);
    });

    it('covers continuous-section helper and index lookup fallback branches', () => {
        const body = createPage(DocumentSkeletonPageType.BODY, 0);
        const docViewModel = {
            getDataModel: () => ({
                documentStyle: {
                    pageSize: { width: 210, height: 297 },
                },
            }),
            dispose: vi.fn(),
        } as any;
        const skeleton = new DocumentSkeleton(docViewModel, {} as any);
        (skeleton as any)._skeletonData = {
            pages: [body.page],
            skeHeaders: new Map(),
            skeFooters: new Map(),
        };
        body.page.parent = (skeleton as any)._skeletonData;

        const preLen = body.page.sections.length;
        (skeleton as any)._addNewSectionByContinuous(
            body.page,
            [{ width: 100 } as any],
            ColumnSeparatorType.BETWEEN_EACH_COLUMN
        );
        expect(body.page.sections.length).toBe(preLen + 1);

        const noNode = skeleton.findNodeByCharIndex(9999);
        expect(noNode).toBeUndefined();
    });

    it('restores a truncated continuous section in place for incremental layout', () => {
        const body = createPage(DocumentSkeletonPageType.BODY, 0);
        body.page.pageHeight = 300;
        body.section.top = 80;
        body.section.height = 60;
        body.section.colCount = 2;
        const retainedColumn = body.section.columns[0];
        const docViewModel = {
            getDataModel: () => ({
                documentStyle: {
                    pageSize: { width: 200, height: 300 },
                },
            }),
            dispose: vi.fn(),
        } as any;
        const skeleton = new DocumentSkeleton(docViewModel, {} as any);

        (skeleton as any)._restoreContinuousSection(
            body.page,
            [
                { width: 80, paddingEnd: 10 },
                { width: 80, paddingEnd: 0 },
            ],
            ColumnSeparatorType.BETWEEN_EACH_COLUMN
        );

        expect(body.page.sections).toHaveLength(1);
        expect(body.section.top).toBe(80);
        expect(body.section.height).toBe(200);
        expect(body.section.columns).toHaveLength(2);
        expect(body.section.columns[0]).toBe(retainedColumn);
        expect(body.section.columns[1].left).toBe(90);
        expect(body.section.columns[1].parent).toBe(body.section);

        (skeleton as any)._restoreContinuousSection(
            body.page,
            [
                { width: 80, paddingEnd: 10 },
                { width: 80, paddingEnd: 0 },
            ],
            ColumnSeparatorType.BETWEEN_EACH_COLUMN
        );
        expect(body.section.columns).toHaveLength(2);
    });

    it.each([
        { breaks: '', cached: false, firstHeight: 20, drawingPage: 0, pageCount: 1 },
        { breaks: '\f', cached: false, firstHeight: 20, drawingPage: 0, pageCount: 2 },
        { breaks: '\f\f', cached: false, firstHeight: 20, drawingPage: 1, pageCount: 3 },
        { breaks: '\f', cached: false, firstHeight: 20, drawingPage: 1, pageCount: 2, split: true },
        { breaks: '', cached: false, firstHeight: 135, drawingPage: 1, pageCount: 2 },
        { breaks: '\f', cached: true, firstHeight: 135, drawingPage: 1, pageCount: 2 },
    ])('anchors floating drawings to their destination paragraph (%j)', ({ breaks, cached, firstHeight, drawingPage, pageCount, split }) => {
        const measureSpy = mockCanvasTextMetrics();
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const dataStream = `Before\r${breaks}\b\rAfter\r\n`;
        const snapshot: Partial<IDocumentData> = {
            id: 'drawing-after-leading-break',
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({
                    startIndex: match.index,
                    paragraphId: `p-${index}`,
                    paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: index === 0 ? firstHeight : 20, snapToGrid: BooleanNumber.FALSE },
                })),
                renderedPageBreaks: cached ? [dataStream.indexOf('\f')] : [],
                sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'drawing-break-section' }],
                customBlocks: [{ startIndex: dataStream.indexOf('\b'), blockId: 'logo' }],
            },
            drawings: {
                logo: {
                    unitId: 'drawing-after-leading-break',
                    subUnitId: '',
                    drawingId: 'logo',
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    docTransform: {
                        size: { width: 20, height: 20 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 20 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: -5 },
                        angle: 0,
                    },
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                splitPageBreakAndParagraphMark: split ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                pageSize: { width: 200, height: 180 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        };
        try {
            for (const incremental of [false, true]) {
                const model = new DocumentDataModel(structuredClone(snapshot));
                const before = structuredClone(model.getSnapshot());
                const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), localeService);
                try {
                    if (incremental) {
                        completeIncrementalLayout(skeleton);
                    } else {
                        skeleton.calculate();
                    }
                    const pages = skeleton.getSkeletonData()!.pages;
                    expect(pages).toHaveLength(pageCount);
                    expect(pages.flatMap((page) => [...page.skeDrawings.keys()])).toEqual(['logo']);
                    const drawing = pages[drawingPage].skeDrawings.get('logo')!;
                    expect(drawing.aTop).toBeCloseTo(drawingPage > 0 ? -5 : 15);
                    expect(model.getSnapshot()).toEqual(before);
                } finally {
                    skeleton.dispose();
                }
            }
        } finally {
            measureSpy.mockRestore();
            univer.dispose();
        }
    });

    it('DOCX golden e2e keeps anchored drawings and continuous columns on stable physical pages', () => {
        const firstTitleParagraph = `First title${DataStreamTreeTokenType.PARAGRAPH}`;
        const secondTitleParagraph = `Second title${DataStreamTreeTokenType.PARAGRAPH}`;
        const anchoredTitleParagraph = `Anchor${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.PARAGRAPH}`;
        const title = `${firstTitleParagraph}${secondTitleParagraph}${anchoredTitleParagraph}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const bodyText = `${'Body text '.repeat(80)}${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const documentModel = new DocumentDataModel({
            id: 'continuous-section-after-anchored-title',
            body: {
                dataStream: `${title}${bodyText}`,
                paragraphs: [
                    { startIndex: firstTitleParagraph.length - 1, paragraphId: 'title-1' },
                    { startIndex: firstTitleParagraph.length + secondTitleParagraph.length - 1, paragraphId: 'title-2' },
                    { startIndex: title.length - 2, paragraphId: 'title-anchor' },
                    { startIndex: title.length + bodyText.length - 2, paragraphId: 'body' },
                ],
                sectionBreaks: [
                    { sectionId: 'title-section', startIndex: title.length - 1 },
                    {
                        sectionId: 'body-section',
                        startIndex: title.length + bodyText.length - 1,
                        sectionType: SectionType.CONTINUOUS,
                        columnProperties: [
                            { width: 120, paddingEnd: 10 },
                            { width: 120, paddingEnd: 0 },
                        ],
                    },
                ],
                customBlocks: [{ startIndex: firstTitleParagraph.length + secondTitleParagraph.length + 6, blockId: 'title-shape' }],
            },
            drawings: {
                'title-shape': {
                    unitId: 'continuous-section-after-anchored-title',
                    subUnitId: 'continuous-section-after-anchored-title',
                    drawingId: 'title-shape',
                    drawingType: 1,
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    wrapText: WrapTextType.BOTH_SIDES,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 40 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: -30 },
                        size: { width: 150, height: 100 },
                    },
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const viewModel = new DocumentViewModel(documentModel);
        const skeleton = DocumentSkeleton.create(viewModel, localeService);
        const createSkeletonPassSpy = vi.spyOn(skeleton as any, '_createSkeletonPass');
        const restoreContinuousSectionSpy = vi.spyOn(skeleton as any, '_restoreContinuousSection');

        skeleton.calculate();

        expect(createSkeletonPassSpy.mock.calls.length).toBeGreaterThan(1);
        expect(restoreContinuousSectionSpy).not.toHaveBeenCalled();
        const firstPageSections = skeleton.getSkeletonData()?.pages[0]?.sections ?? [];
        expect(firstPageSections).toHaveLength(2);
        expect(firstPageSections[0].colCount).toBe(1);
        expect(firstPageSections[0].columns).toHaveLength(1);
        expect(firstPageSections[1].colCount).toBe(2);
        expect(firstPageSections[1].columns).toHaveLength(2);
        expect(firstPageSections[0].columns[0].width).toBeGreaterThan(firstPageSections[1].columns[0].width);
        const pages = skeleton.getSkeletonData()?.pages ?? [];
        expect({
            pageCount: pages.length,
            topology: pages.map((page) => ({
                drawings: [...page.skeDrawings.keys()],
                pageNumber: page.pageNumber,
                sectionColumns: page.sections.map((section) => section.columns.length),
                tables: [...page.skeTables.keys()],
            })),
        }).toMatchInlineSnapshot(`
          {
            "pageCount": 1,
            "topology": [
              {
                "drawings": [
                  "title-shape",
                ],
                "pageNumber": 1,
                "sectionColumns": [
                  1,
                  2,
                ],
                "tables": [],
              },
            ],
          }
        `);

        skeleton.dispose();
        univer.dispose();
    });

    it('keeps a later NEXT_PAGE section on a new page during anchored relayout', () => {
        const anchoredParagraph = `Anchor${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.PARAGRAPH}`;
        const title = `${anchoredParagraph}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const bodyText = `Body${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const documentModel = new DocumentDataModel({
            id: 'next-page-section-after-anchored-title',
            body: {
                dataStream: `${title}${bodyText}`,
                paragraphs: [
                    { startIndex: title.length - 2, paragraphId: 'title-anchor' },
                    { startIndex: title.length + bodyText.length - 2, paragraphId: 'body' },
                ],
                sectionBreaks: [
                    { sectionId: 'title-section', startIndex: title.length - 1 },
                    {
                        sectionId: 'body-section',
                        startIndex: title.length + bodyText.length - 1,
                        sectionType: SectionType.NEXT_PAGE,
                    },
                ],
                customBlocks: [{ startIndex: 6, blockId: 'title-shape' }],
            },
            drawings: {
                'title-shape': {
                    unitId: 'next-page-section-after-anchored-title',
                    subUnitId: 'next-page-section-after-anchored-title',
                    drawingId: 'title-shape',
                    drawingType: 1,
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    wrapText: WrapTextType.BOTH_SIDES,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 40 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: -30 },
                        size: { width: 150, height: 100 },
                    },
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);
        const createSkeletonPassSpy = vi.spyOn(skeleton as any, '_createSkeletonPass');

        skeleton.calculate();

        expect(createSkeletonPassSpy.mock.calls.length).toBeGreaterThan(1);
        expect(skeleton.getSkeletonData()?.pages.map(({ pageNumber }) => pageNumber)).toEqual([1, 2]);

        const incremental = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);
        const generation = incremental.startIncrementalLayout({ reason: 'initial' });
        let progress = incremental.stepIncrementalLayout(generation, 0);
        for (let step = 0; step < 1_000 && !progress.complete; step++) {
            progress = incremental.stepIncrementalLayout(generation, 0);
        }

        expect(progress.complete).toBe(true);
        expect(normalizeSkeleton(incremental.getSkeletonData())).toEqual(normalizeSkeleton(skeleton.getSkeletonData()));

        incremental.dispose();
        skeleton.dispose();
        univer.dispose();
    });

    it('calculates real skeleton layout from document view model', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);

        const documentModel = createDocumentModelWithStyle(
            'This is a long sentence to trigger wrapping in layout ruler.\rSecond paragraph with tabs\tand punctuation.\r',
            {}
        );
        documentModel.updateDocumentDataPageSize(160, 220);

        const viewModel = new DocumentViewModel(documentModel);
        const skeleton = DocumentSkeleton.create(viewModel, localeService);
        expect(skeleton.hasCompleteLayout()).toBe(false);
        skeleton.calculate();
        expect(skeleton.hasCompleteLayout()).toBe(true);

        const skeletonData = skeleton.getSkeletonData();
        expect(skeletonData?.pages.length).toBeGreaterThan(0);

        const glyphGroup = skeletonData?.pages[0]
            ?.sections[0]
            ?.columns[0]
            ?.lines[0]
            ?.divides[0]
            ?.glyphGroup;
        const glyph = glyphGroup?.find((item) => item.content && item.content.trim().length > 0);
        expect(glyph).toBeTruthy();

        const position = skeleton.findPositionByGlyph(glyph as any, 0);
        expect(position?.pageType).toBe(DocumentSkeletonPageType.BODY);

        if (position) {
            const index = skeleton.findCharIndexByPosition({
                ...position,
                isBack: true,
            });
            expect(typeof index).toBe('number');
            expect(skeleton.findNodeByCharIndex(index as number)).toBeTruthy();
        }

        skeleton.dispose();
        univer.dispose();
    });

    it.each([
        ['traditional', DocumentFlavor.TRADITIONAL],
        ['modern', DocumentFlavor.MODERN],
    ])('incremental %s layout converges to the synchronous skeleton', (_, documentFlavor) => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = Array.from(
            { length: 18 },
            (_, index) => `Paragraph ${index} contains enough words to wrap and exercise resumable document layout.\r`
        ).join('');
        const sourceModel = createDocumentModelWithStyle(content, {});
        sourceModel.updateDocumentStyle({ documentFlavor });
        const snapshot = structuredClone(sourceModel.getSnapshot());
        const syncSkeleton = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot))),
            localeService
        );
        const incrementalSkeleton = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot))),
            localeService
        );

        syncSkeleton.calculate();
        const generation = incrementalSkeleton.startIncrementalLayout({ anchor: Math.floor(content.length / 3) });
        const progressSnapshots: ReturnType<DocumentSkeleton['stepIncrementalLayout']>[] = [];
        for (let index = 0; index < 100; index++) {
            const progress = incrementalSkeleton.stepIncrementalLayout(generation, 0);
            progressSnapshots.push(progress);
            if (progress.complete) {
                break;
            }
        }

        expect(progressSnapshots.some((progress) => !progress.complete)).toBe(true);
        expect(progressSnapshots.at(-1)?.complete).toBe(true);
        expect(progressSnapshots.at(-1)?.mode).toBe(documentFlavor === DocumentFlavor.MODERN ? 'continuous' : 'paginated');
        expect(normalizeSkeleton(incrementalSkeleton.getSkeletonData())).toEqual(normalizeSkeleton(syncSkeleton.getSkeletonData()));

        syncSkeleton.dispose();
        incrementalSkeleton.dispose();
        univer.dispose();
    });

    it('resolves matching paragraph borders across incrementally finalized page boundaries', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const paragraphToken = DataStreamTreeTokenType.PARAGRAPH;
        const sectionToken = DataStreamTreeTokenType.SECTION_BREAK;
        let dataStream = '';
        const border = {
            color: { rgb: '#555555' },
            width: 2,
            padding: 1,
            dashStyle: DashStyleType.SOLID,
        };
        const paragraphs: IParagraph[] = Array.from({ length: 12 }, (_, index) => {
            dataStream += `Paragraph ${index}${paragraphToken}`;
            return {
                startIndex: dataStream.length - 1,
                paragraphId: `border-paragraph-${index}`,
                paragraphStyle: {
                    lineSpacing: 20,
                    spacingRule: SpacingRule.EXACT,
                    borderTop: border,
                    borderBottom: border,
                    borderBetween: border,
                },
            };
        });
        dataStream += sectionToken;
        const snapshot = {
            id: 'incremental-paragraph-borders',
            body: {
                dataStream,
                paragraphs,
                sectionBreaks: [{ sectionId: 'body-section', startIndex: dataStream.length - 1 }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 180, height: 100 },
                marginTop: 10,
                marginBottom: 10,
                marginLeft: 10,
                marginRight: 10,
            },
        };

        expectIncrementalSkeletonToEqualSynchronous(snapshot, localeService);

        univer.dispose();
    });

    it('keeps a paginated body table structurally identical after incremental layout', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const T = DataStreamTreeTokenType;
        const tableId = 'body-table';
        // Traditional layout treats unmarked column breaks as soft line breaks.
        const cellText = Array.from({ length: 12 }, (_, index) => `Table cell line ${index + 1}.`).join(T.COLUMN_BREAK);
        const tableStream = [
            T.TABLE_START,
            T.TABLE_ROW_START,
            T.TABLE_CELL_START,
            cellText,
            T.PARAGRAPH,
            T.SECTION_BREAK,
            T.TABLE_CELL_END,
            T.TABLE_ROW_END,
            T.TABLE_END,
        ].join('');
        const trailingText = `Paragraph after the table.${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const dataStream = `${tableStream}${trailingText}`;
        const cellParagraphIndex = 3 + cellText.length;
        const snapshot = {
            id: 'incremental-table-equivalence',
            body: {
                dataStream,
                paragraphs: [
                    {
                        startIndex: cellParagraphIndex,
                        paragraphId: 'cell-paragraph',
                        paragraphStyle: {
                            spacingRule: SpacingRule.EXACT,
                            lineSpacing: 20,
                            snapToGrid: BooleanNumber.FALSE,
                        },
                    },
                    { startIndex: dataStream.length - 2, paragraphId: 'trailing-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'cell-section', startIndex: cellParagraphIndex + 1 },
                    { sectionId: 'body-section', startIndex: dataStream.length - 1 },
                ],
                tables: [{ startIndex: 0, endIndex: tableStream.length, tableId }],
            },
            tableSource: {
                [tableId]: {
                    tableId,
                    align: TableAlignmentType.CENTER,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 220 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 220 } } }],
                    tableRows: [{
                        repeatHeaderRow: BooleanNumber.FALSE,
                        trHeight: {
                            hRule: TableRowHeightRule.AUTO,
                            val: { v: 0 },
                        },
                        tableCells: [{ vAlign: VerticalAlignmentType.TOP }],
                    }],
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 280, height: 220 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        };

        const synchronous = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot))),
            localeService
        );
        const incremental = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot))),
            localeService
        );
        try {
            synchronous.calculate();
            const expected = synchronous.getSkeletonData()!;
            const tablePages = expected.pages.filter((page) =>
                [...page.skeTables.values()].some((table) => table.tableSource.tableId === tableId)
            );
            expect(tablePages.length).toBeGreaterThan(1);

            completeIncrementalLayout(incremental, Math.floor(cellText.length / 2));
            expect(normalizeSkeleton(incremental.getSkeletonData())).toEqual(normalizeSkeleton(expected));
        } finally {
            incremental.dispose();
            synchronous.dispose();
            univer.dispose();
        }
    });

    it('publishes a traditional first-open layout one stable page at a time', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = Array.from(
            { length: 100 },
            (_, index) => `Opening paragraph ${index} wraps onto compact physical pages.\r`
        ).join('');
        const documentModel = createDocumentModelWithStyle(content, {});
        documentModel.updateDocumentDataPageSize(160, 180);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        const generation = skeleton.startIncrementalLayout({ reason: 'initial' });
        const publications: number[] = [];
        let progress = skeleton.stepIncrementalLayout(generation, 0);
        for (let index = 0; index < 500 && !progress.complete; index++) {
            if (progress.didPublish) {
                publications.push(progress.publishedPageCount);
            }
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }
        if (progress.didPublish) {
            publications.push(progress.publishedPageCount);
        }

        expect(progress.complete).toBe(true);
        expect(publications.length).toBeGreaterThan(2);
        expect(publications[0]).toBe(1);
        expect(publications.every((count, index) => index === 0 || count - publications[index - 1] === 1)).toBe(true);

        skeleton.dispose();
        univer.dispose();
    });

    it('keeps already-published adjacent pages visible when editing before first-open layout completes', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = Array.from(
            { length: 180 },
            (_, index) => `Opening paragraph ${index} wraps onto compact physical pages.\r`
        ).join('');
        const documentModel = createDocumentModelWithStyle(content, {});
        documentModel.updateDocumentDataPageSize(160, 180);
        const viewModel = new DocumentViewModel(documentModel);
        const skeleton = DocumentSkeleton.create(viewModel, localeService);

        const initialGeneration = skeleton.startIncrementalLayout({ reason: 'initial' });
        let initialProgress = skeleton.stepIncrementalLayout(initialGeneration, 10_000);
        for (let index = 0; index < 8 && initialProgress.publishedPageCount < 6; index++) {
            initialProgress = skeleton.publishIncrementalLayoutBacklog(initialGeneration);
        }

        expect(initialProgress.complete).toBe(false);
        expect(skeleton.hasCompleteLayout()).toBe(false);
        const initiallyPublishedPages = skeleton.getSkeletonData()?.pages ?? [];
        expect(initiallyPublishedPages.length).toBeGreaterThanOrEqual(6);
        const anchorLine = initiallyPublishedPages[0].sections[0]?.columns[0]?.lines.at(-2);
        if (anchorLine == null) {
            throw new Error('Expected an editable line near the end of the first published page.');
        }
        const anchor = anchorLine.ed;
        const insertion = 'A long inserted phrase '.repeat(20);
        const nextSnapshot = structuredClone(documentModel.getSnapshot());
        const previousDataStream = nextSnapshot.body!.dataStream;
        nextSnapshot.body!.dataStream = `${previousDataStream.slice(0, anchor)}${insertion}${previousDataStream.slice(anchor)}`;
        for (const paragraph of nextSnapshot.body!.paragraphs ?? []) {
            if (paragraph.startIndex >= anchor) {
                paragraph.startIndex += insertion.length;
            }
        }
        for (const sectionBreak of nextSnapshot.body!.sectionBreaks ?? []) {
            if (sectionBreak.startIndex >= anchor) {
                sectionBreak.startIndex += insertion.length;
            }
        }
        const nextModel = new DocumentDataModel(nextSnapshot);
        viewModel.reset(nextModel);

        const editGeneration = skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor,
            priorityAnchor: anchor + insertion.length,
            invalidation: {
                oldStart: anchor,
                oldEnd: anchor,
                newEnd: anchor + insertion.length,
            },
            reuseUnaffectedTail: false,
        });
        let editProgress = skeleton.stepIncrementalLayout(editGeneration, 0);
        for (let index = 0; index < 100 && !editProgress.anchorReady; index++) {
            editProgress = skeleton.stepIncrementalLayout(editGeneration, 0);
        }

        expect(editProgress.anchorReady).toBe(true);
        const adjacentPage = skeleton.getSkeletonData()?.pages[editProgress.publishedPageCount];
        expect(adjacentPage).toBeDefined();
        expect(adjacentPage?.isMaterializationPlaceholder).not.toBe(true);
        expect(adjacentPage?.sections.length).toBeGreaterThan(0);

        nextModel.dispose();
        skeleton.dispose();
        documentModel.dispose();
        univer.dispose();
    });

    it('publishes computed page backlog without advancing layout work', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = Array.from(
            { length: 100 },
            (_, index) => `Backlog paragraph ${index} wraps onto compact physical pages.\r`
        ).join('');
        const documentModel = createDocumentModelWithStyle(content, {});
        documentModel.updateDocumentDataPageSize(160, 180);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        const generation = skeleton.startIncrementalLayout({ reason: 'initial' });
        const first = skeleton.stepIncrementalLayout(generation, 10_000);
        const backlog = skeleton.publishIncrementalLayoutBacklog(generation);

        expect(first.didPublish).toBe(true);
        expect(first.publishedPageCount).toBe(1);
        expect(first.processedBlockCount).toBe(first.totalBlockCount);
        expect(backlog.didPublish).toBe(true);
        expect(backlog.publishedPageCount).toBe(2);
        expect(backlog.processedBlockCount).toBe(first.processedBlockCount);

        skeleton.dispose();
        univer.dispose();
    });

    it('does not report a page backlog for continuous layout', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = Array.from(
            { length: 100 },
            (_, index) => `Continuous paragraph ${index} remains in one document flow.\r`
        ).join('');
        const documentModel = createDocumentModelWithStyle(content, {});
        documentModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        const generation = skeleton.startIncrementalLayout({ reason: 'initial' });
        const first = skeleton.stepIncrementalLayout(generation, 0);
        const backlog = skeleton.publishIncrementalLayoutBacklog(generation);

        expect(first.didPublish).toBe(true);
        expect(backlog.didPublish).toBe(false);
        expect(backlog.processedBlockCount).toBe(first.processedBlockCount);
        expect(backlog.publicationRevision).toBe(first.publicationRevision);

        skeleton.dispose();
        univer.dispose();
    });

    it('merges legacy section identities into one continuous modern page', () => {
        const first = `First modern section${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second modern section${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'modern-legacy-sections',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'legacy-first-section', startIndex: first.length - 1 },
                    { sectionId: 'legacy-second-section', startIndex: first.length + second.length - 1 },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.MODERN,
                pageSize: { width: 320, height: 400 },
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        const generation = skeleton.startIncrementalLayout({ reason: 'initial' });
        let progress = skeleton.stepIncrementalLayout(generation, 0);
        for (let step = 0; step < 20 && !progress.complete; step++) {
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }

        expect(progress).toMatchObject({ complete: true, mode: 'continuous', pageCount: 1 });
        expect(skeleton.getSkeletonData()?.pages).toHaveLength(1);

        skeleton.dispose();
        univer.dispose();
    });

    it('drains pages sequentially when the final block creates a multi-page tail', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const pageBreak = DataStreamTreeTokenType.PAGE_BREAK;
        const tail = Array.from({ length: 20 }, (_, index) => `Tail page ${index}${pageBreak}`).join('');
        const documentModel = createDocumentModelWithStyle(
            `${tail}\r`,
            {}
        );
        documentModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
        documentModel.updateDocumentDataPageSize(160, 180);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        const generation = skeleton.startIncrementalLayout({ reason: 'initial' });
        const publications: number[] = [];
        let progress = skeleton.stepIncrementalLayout(generation, 0);
        for (let index = 0; index < 2_000 && !progress.complete; index++) {
            if (progress.didPublish) {
                publications.push(progress.publishedPageCount);
            }
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }
        if (progress.didPublish) {
            publications.push(progress.publishedPageCount);
        }

        expect(progress.complete).toBe(true);
        expect(publications.length).toBeGreaterThan(10);
        expect(publications.every((count, index) => index === 0 || count - publications[index - 1] === 1)).toBe(true);
        expect(publications.at(-1)).toBe(skeleton.getSkeletonData()?.pages.length);

        skeleton.dispose();
        univer.dispose();
    });

    it('publishes the edited page first and then advances the affected tail one page at a time', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = Array.from(
            { length: 140 },
            (_, index) => `Editing paragraph ${index} wraps onto compact physical pages.\r`
        ).join('');
        const documentModel = createDocumentModelWithStyle(content, {});
        documentModel.updateDocumentDataPageSize(160, 180);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);
        skeleton.calculate();
        const previousPages = skeleton.getSkeletonData()!.pages;
        expect(previousPages.length).toBeGreaterThan(7);
        const editedPageIndex = 6;

        const generation = skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor: previousPages[editedPageIndex].st,
        });
        const publications: number[] = [];
        const anchorPublications: boolean[] = [];
        let progress = skeleton.stepIncrementalLayout(generation, 0);
        for (let index = 0; index < 500 && !progress.complete; index++) {
            if (progress.didPublish) {
                publications.push(progress.publishedPageCount);
                anchorPublications.push(progress.didPublishAnchor);
            }
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }
        if (progress.didPublish) {
            publications.push(progress.publishedPageCount);
            anchorPublications.push(progress.didPublishAnchor);
        }

        expect(progress.complete).toBe(true);
        expect(publications[0]).toBe(editedPageIndex + 1);
        expect(publications.every((count, index) => index === 0 || count - publications[index - 1] === 1)).toBe(true);
        expect(anchorPublications[0]).toBe(true);
        expect(anchorPublications.slice(1).every((didPublishAnchor) => !didPublishAnchor)).toBe(true);

        skeleton.dispose();
        univer.dispose();
    });

    it('reuses the unaffected tail when an insertion keeps the edited page boundary stable', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = Array.from(
            { length: 140 },
            (_, index) => `Stable paragraph ${index} leaves room for a local insertion.\r`
        ).join('');
        const oldModel = createDocumentModelWithStyle(content, {});
        oldModel.updateDocumentDataPageSize(240, 260);
        const viewModel = new DocumentViewModel(oldModel);
        const skeleton = DocumentSkeleton.create(viewModel, localeService);
        skeleton.calculate();
        const previousPages = skeleton.getSkeletonData()!.pages;
        expect(previousPages.length).toBeGreaterThan(7);
        const editedPageIndex = 6;
        const anchor = previousPages[editedPageIndex].st + 5;
        const oldDataStream = oldModel.getBody()!.dataStream;
        const nextContent = `${oldDataStream.slice(0, anchor)}x${oldDataStream.slice(anchor)}`;
        const nextSnapshot = structuredClone(oldModel.getSnapshot());
        nextSnapshot.body!.dataStream = nextContent;
        for (const paragraph of nextSnapshot.body!.paragraphs ?? []) {
            if (paragraph.startIndex >= anchor) {
                paragraph.startIndex++;
            }
        }
        for (const sectionBreak of nextSnapshot.body!.sectionBreaks ?? []) {
            if (sectionBreak.startIndex >= anchor) {
                sectionBreak.startIndex++;
            }
        }
        const nextModel = new DocumentDataModel(nextSnapshot);
        viewModel.reset(nextModel);
        const expected = DocumentSkeleton.create(new DocumentViewModel(nextModel), localeService);
        expected.calculate();
        const expectedPageCount = expected.getSkeletonData()!.pages.length;

        const generation = skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor,
            invalidation: {
                oldStart: anchor,
                oldEnd: anchor,
                newEnd: anchor + 1,
            },
        });
        const publications: ReturnType<DocumentSkeleton['stepIncrementalLayout']>[] = [];
        let progress = skeleton.stepIncrementalLayout(generation, 0);
        for (let index = 0; index < 500 && !progress.complete; index++) {
            if (progress.didPublish) {
                publications.push(progress);
            }
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }
        if (progress.didPublish) {
            publications.push(progress);
        }

        expect(progress.complete).toBe(true);
        expect(publications).toHaveLength(1);
        expect(publications[0]).toMatchObject({
            didPublishAnchor: true,
            publishedPageCount: expectedPageCount,
        });
        expect(normalizeSkeleton(skeleton.getSkeletonData()?.pages)).toEqual(
            normalizeSkeleton(expected.getSkeletonData()?.pages)
        );

        expected.dispose();
        skeleton.dispose();
        univer.dispose();
    });

    it.each([
        { layoutType: PositionedObjectLayoutType.INLINE, resize: false, list: false },
        { layoutType: PositionedObjectLayoutType.WRAP_NONE, resize: false, list: false },
        { layoutType: PositionedObjectLayoutType.WRAP_SQUARE, resize: false, list: false },
        { layoutType: PositionedObjectLayoutType.INLINE, resize: true, list: false },
        { layoutType: PositionedObjectLayoutType.INLINE, resize: false, list: true },
    ])('reuses only compatible image-rich pages after hyperlink edits ($layoutType, resize: $resize, list: $list)', ({ layoutType, resize, list }) => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const paragraphs = Array.from({ length: 60 }, (_, index) => `Image ${index} ${DataStreamTreeTokenType.CUSTOM_BLOCK} hyperlink text\r`);
        const model = createDocumentModelWithStyle(paragraphs.join(''), {});
        model.updateDocumentDataPageSize(240, 260);
        const snapshot = structuredClone(model.getSnapshot());
        Object.assign(snapshot.documentStyle!, { marginTop: 20, marginBottom: 20, marginLeft: 20, marginRight: 20 });
        snapshot.drawings = {};
        snapshot.body!.customBlocks = [];
        if (list) {
            for (const paragraph of snapshot.body!.paragraphs ?? []) {
                paragraph.bullet = { listId: 'image-list', listType: PresetListType.ORDER_LIST, nestingLevel: 0 };
            }
        }
        let offset = 0;
        for (const [index, paragraph] of paragraphs.entries()) {
            const id = `image-${index}`;
            const drawing = createSkeletonDrawing(id, snapshot.id).drawingOrigin;
            drawing.layoutType = layoutType;
            snapshot.drawings[id] = drawing;
            snapshot.body!.customBlocks.push({ blockId: id, startIndex: offset + paragraph.indexOf(DataStreamTreeTokenType.CUSTOM_BLOCK) });
            offset += paragraph.length;
        }
        const viewModel = new DocumentViewModel(new DocumentDataModel(snapshot));
        const skeleton = DocumentSkeleton.create(viewModel, localeService);
        skeleton.calculate();
        const previousPages = skeleton.getSkeletonData()!.pages;
        expect(previousPages.length).toBeGreaterThan(1);
        expect(previousPages[0].skeDrawings.size).toBeGreaterThan(0);

        for (const customRanges of [[{
            startIndex: 2,
            endIndex: 4,
            rangeId: 'link',
            rangeType: CustomRangeType.HYPERLINK,
            properties: { url: 'https://example.com' },
        }], []]) {
            const nextSnapshot = structuredClone(snapshot);
            nextSnapshot.body!.customRanges = customRanges;
            if (resize && customRanges.length > 0) {
                nextSnapshot.drawings!['image-0'].docTransform.size.width = 120;
            }
            const nextModel = new DocumentDataModel(nextSnapshot);
            viewModel.reset(nextModel);
            const expected = DocumentSkeleton.create(new DocumentViewModel(nextModel), localeService);
            expected.calculate();
            const generation = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: 2,
                invalidation: { oldStart: 2, oldEnd: 5, newEnd: 5 },
            });
            let publications = 0;
            let progress;
            do {
                progress = skeleton.stepIncrementalLayout(generation, 0);
                publications += Number(progress.didPublish);
            } while (!progress.complete);

            if (!resize && layoutType !== PositionedObjectLayoutType.WRAP_SQUARE) {
                expect(publications).toBe(1);
            } else {
                expect(publications).toBeGreaterThan(1);
            }
            expect(normalizeSkeleton(skeleton.getSkeletonData()?.pages)).toEqual(
                normalizeSkeleton(expected.getSkeletonData()?.pages)
            );
            if (layoutType !== PositionedObjectLayoutType.WRAP_SQUARE) {
                expect([...skeleton.getSkeletonData()!.drawingAnchor!.get('')!.keys()].sort((a, b) => a - b)).toEqual(
                    [...expected.getSkeletonData()!.drawingAnchor!.get('')!.keys()].sort((a, b) => a - b)
                );
            }
            if (list) {
                expect(skeleton.getSkeletonData()!.skeListLevel!.get('image-list')!.map((level) => level.map(({ paragraph }) => paragraph.startIndex))).toEqual(
                    expected.getSkeletonData()!.skeListLevel!.get('image-list')!.map((level) => level.map(({ paragraph }) => paragraph.startIndex))
                );
            }
            expected.dispose();
        }
        skeleton.dispose();
        univer.dispose();
    });

    it.each([false, true])('reuses a table page tail for offset-preserving metadata edits (placeholder tail: %s)', (placeholderTail) => {
        const measureSpy = mockCanvasTextMetrics();
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const T = DataStreamTreeTokenType;
        const linkedText = 'Linked table cell';
        const cellText = linkedText;
        const cell = `${cellText}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const table = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${cell}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const tail = Array.from(
            { length: 80 },
            (_, index) => `Trailing paragraph ${index} fills later pages.${T.PARAGRAPH}`
        ).join('');
        const dataStream = `${table}${tail}${T.SECTION_BREAK}`;
        const snapshot: IDocumentData = {
            id: 'metadata-only-table-tail-reuse',
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({
                    startIndex: match.index!,
                    paragraphId: `paragraph-${index}`,
                })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, index) => ({
                    startIndex: match.index!,
                    sectionId: `section-${index}`,
                })),
                tables: [{ tableId: 'table', startIndex: 0, endIndex: table.length }],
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
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 220 } },
                    tableRows: [{
                        tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 220 } } }],
                        trHeight: { val: { v: 30 }, hRule: TableRowHeightRule.AUTO },
                    }],
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 220 } } }],
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 260, height: 240 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        };
        const viewModel = new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot)));
        const skeleton = DocumentSkeleton.create(viewModel, localeService);
        skeleton.calculate();
        const previousPages = skeleton.getSkeletonData()!.pages;
        expect(previousPages.length).toBeGreaterThan(5);
        expect(previousPages[0].skeTables.size).toBe(1);
        if (placeholderTail) {
            skeleton.getSkeletonData()!.pages = previousPages.map((page, index) => {
                if (index < 5) {
                    return page;
                }
                return {
                    ...page,
                    isMaterializationPlaceholder: true,
                    sections: [],
                    skeDrawings: new Map(),
                    skeTables: new Map(),
                    skeColumnGroups: new Map(),
                    parent: undefined,
                };
            });
        }

        const linkStart = dataStream.indexOf(linkedText);
        const linkEnd = linkStart + linkedText.length;
        const nextSnapshot = structuredClone(snapshot);
        nextSnapshot.body!.customRanges = [{
            startIndex: linkStart,
            endIndex: linkEnd - 1,
            rangeId: 'link',
            rangeType: CustomRangeType.HYPERLINK,
            properties: { url: 'https://example.com' },
        }];
        const nextModel = new DocumentDataModel(nextSnapshot);
        viewModel.reset(nextModel);
        const expected = DocumentSkeleton.create(new DocumentViewModel(nextModel), localeService);
        expected.calculate();

        const generation = skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor: linkStart,
            invalidation: { oldStart: linkStart, oldEnd: linkEnd, newEnd: linkEnd },
            allowMetadataOnlyStructuralTailReuse: true,
        } as Parameters<DocumentSkeleton['startIncrementalLayout']>[0]);
        let publications = 0;
        let progress;
        do {
            progress = skeleton.stepIncrementalLayout(generation, 0, 1);
            publications += Number(progress.didPublish);
        } while (!progress.complete);

        expect(publications).toBe(1);
        const actualPages = skeleton.getSkeletonData()!.pages;
        const expectedPages = expected.getSkeletonData()!.pages;
        if (placeholderTail) {
            expect(normalizeSkeleton(actualPages.slice(0, 5))).toEqual(normalizeSkeleton(expectedPages.slice(0, 5)));
            expect(actualPages.slice(5).every((page) => page.isMaterializationPlaceholder)).toBe(true);
            expect(actualPages.map(({ st, ed }) => ({ st, ed }))).toEqual(
                expectedPages.map(({ st, ed }) => ({ st, ed }))
            );
        } else {
            expect(normalizeSkeleton(actualPages)).toEqual(normalizeSkeleton(expectedPages));
        }

        expected.dispose();
        skeleton.dispose();
        univer.dispose();
        measureSpy.mockRestore();
    });

    it('rebuilds the active interaction page without synchronously traversing an earlier remote edit', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = Array.from(
            { length: 180 },
            (_, index) => `Collaborative paragraph ${index} wraps onto compact physical pages.\r`
        ).join('');
        const oldModel = createDocumentModelWithStyle(content, {});
        oldModel.updateDocumentDataPageSize(180, 200);
        const viewModel = new DocumentViewModel(oldModel);
        const skeleton = DocumentSkeleton.create(viewModel, localeService);
        skeleton.calculate();
        const previousPages = skeleton.getSkeletonData()!.pages;
        expect(previousPages.length).toBeGreaterThan(10);

        const dirtyPageIndex = 1;
        const activePageIndex = 8;
        const dirtyOffset = previousPages[dirtyPageIndex].st + 2;
        const previousActiveOffset = previousPages[activePageIndex].st + 5;
        const nextSnapshot = structuredClone(oldModel.getSnapshot());
        const previousDataStream = nextSnapshot.body!.dataStream;
        nextSnapshot.body!.dataStream = `${previousDataStream.slice(0, dirtyOffset)}B${previousDataStream.slice(dirtyOffset)}`;
        for (const paragraph of nextSnapshot.body!.paragraphs ?? []) {
            if (paragraph.startIndex >= dirtyOffset) {
                paragraph.startIndex++;
            }
        }
        const nextModel = new DocumentDataModel(nextSnapshot);
        viewModel.reset(nextModel);

        const priorityAnchor = previousActiveOffset + 1;
        const generation = skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor: priorityAnchor,
            priorityAnchor,
            invalidation: {
                oldStart: dirtyOffset,
                oldEnd: dirtyOffset,
                newEnd: dirtyOffset + 1,
            },
            preserveInteractionWindow: true,
        });
        let progress = skeleton.stepIncrementalLayout(generation, 0);
        for (let step = 0; step < 500 && !progress.anchorReady; step++) {
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }

        expect(progress.anchorReady).toBe(true);
        expect(progress.publishedPageCount).toBeGreaterThanOrEqual(activePageIndex + 1);
        expect(skeleton.getSkeletonData()?.pages[dirtyPageIndex]).toMatchObject({
            isLayoutPlaceholder: true,
        });
        expect(skeleton.findNodePositionByCharIndex(priorityAnchor)?.page).toBeGreaterThanOrEqual(activePageIndex - 1);

        skeleton.dispose();
        nextModel.dispose();
        univer.dispose();
    });

    it('preserves logical offsets after explicit page breaks in a foreground interaction publication', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const pageBreak = DataStreamTreeTokenType.PAGE_BREAK;
        const content = [
            `First explicit page${pageBreak}`,
            `Second explicit page${pageBreak}`,
            `Third explicit page${pageBreak}`,
            `Fourth explicit page${pageBreak}`,
            'The target paragraph ends here.\r',
        ].join('');
        const initialModel = createDocumentModelWithStyle(content, {});
        initialModel.updateDocumentDataPageSize(240, 260);
        const viewModel = new DocumentViewModel(initialModel);
        const skeleton = DocumentSkeleton.create(viewModel, localeService);
        skeleton.calculate();

        const initialBody = initialModel.getBody();
        if (initialBody == null) {
            throw new Error('Expected an initial document body');
        }
        const initialStream = initialBody.dataStream;
        const insertionOffset = initialStream.indexOf('ends here') + 'ends here'.length;
        const nextSnapshot = structuredClone(initialModel.getSnapshot());
        if (nextSnapshot.body == null) {
            throw new Error('Expected a cloned document body');
        }
        nextSnapshot.body.dataStream = `${initialStream.slice(0, insertionOffset)}Y${initialStream.slice(insertionOffset)}`;
        for (const paragraph of nextSnapshot.body.paragraphs ?? []) {
            if (paragraph.startIndex >= insertionOffset) {
                paragraph.startIndex++;
            }
        }
        const nextModel = new DocumentDataModel(nextSnapshot);
        viewModel.reset(nextModel);

        const priorityAnchor = insertionOffset + 1;
        const generation = skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor: insertionOffset,
            priorityAnchor,
            invalidation: {
                oldStart: insertionOffset,
                oldEnd: insertionOffset,
                newEnd: priorityAnchor,
            },
            preserveInteractionWindow: true,
        });
        let progress = skeleton.stepIncrementalLayout(generation, 0);
        for (let step = 0; step < 500 && !progress.anchorReady; step++) {
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }

        expect(progress.anchorReady).toBe(true);
        const position = skeleton.findNodePositionByCharIndex(priorityAnchor, true);
        if (position == null) {
            throw new Error('Expected a caret position for the foreground anchor');
        }
        expect(skeleton.findCharIndexByPosition(position)).toBe(priorityAnchor);
        const skeletonData = skeleton.getSkeletonData();
        if (skeletonData == null) {
            throw new Error('Expected foreground skeleton data');
        }
        const targetGlyph = skeletonData.pages
            .flatMap((page) => page.sections)
            .flatMap((section) => section.columns)
            .flatMap((column) => column.lines)
            .flatMap((line) => line.divides)
            .flatMap((divide) => divide.glyphGroup)
            .find((glyph) => (glyph.raw ?? glyph.content) === 'Y');
        if (targetGlyph == null) {
            throw new Error('Expected the inserted glyph in the foreground skeleton');
        }
        const targetPosition = skeleton.findPositionByGlyph(targetGlyph, -1);
        if (targetPosition == null) {
            throw new Error('Expected a caret position for the inserted glyph');
        }
        expect(skeleton.findCharIndexByPosition({ ...targetPosition, isBack: false })).toBe(priorityAnchor);

        skeleton.dispose();
        nextModel.dispose();
        univer.dispose();
    });

    it('preserves explicit page-break offsets when foreground layout restarts at the document start', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const pageBreak = DataStreamTreeTokenType.PAGE_BREAK;
        const phrase = 'The target paragraph ends here.';
        const content = [
            `First explicit page${pageBreak}`,
            `Second explicit page${pageBreak}`,
            `Third explicit page${pageBreak}`,
            `Fourth explicit page${pageBreak}`,
            `${phrase}\r`,
        ].join('');
        const dataModel = createDocumentModelWithStyle(content, {});
        dataModel.updateDocumentDataPageSize(240, 260);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(dataModel), localeService);
        skeleton.calculate();

        const generation = skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor: 0,
            priorityAnchor: 0,
        });
        let progress = skeleton.stepIncrementalLayout(generation, 0);
        for (let step = 0; step < 500 && progress.publishedPageCount < 5; step++) {
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }

        const expectedOffset = content.indexOf(phrase) + phrase.length;
        const skeletonData = skeleton.getSkeletonData();
        if (skeletonData == null) {
            throw new Error('Expected foreground skeleton data');
        }
        const targetLine = skeletonData.pages
            .flatMap((page) => page.sections)
            .flatMap((section) => section.columns)
            .flatMap((column) => column.lines)
            .find((line) => line.divides
                .flatMap((divide) => divide.glyphGroup)
                .map((glyph) => glyph.raw ?? glyph.content)
                .join('')
                .includes(phrase));
        if (targetLine == null) {
            throw new Error('Expected the target paragraph in the foreground skeleton');
        }
        const targetText = targetLine.divides
            .flatMap((divide) => divide.glyphGroup)
            .map((glyph) => glyph.raw ?? glyph.content)
            .join('');
        expect(targetLine.st + targetText.indexOf(phrase) + phrase.length).toBe(expectedOffset);

        skeleton.dispose();
        dataModel.dispose();
        univer.dispose();
    });

    it('preserves the cover when a continued paragraph rewinds past an explicit page break', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = `Cover title\r\f\r${'A continued paragraph crosses several physical pages. '.repeat(240)}\r`;
        const model = createDocumentModelWithStyle(content, {});
        model.updateDocumentDataPageSize(240, 260);
        const viewModel = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(viewModel, localeService);
        skeleton.calculate();
        const initialPages = skeleton.getSkeletonData()!.pages;
        expect(initialPages.length).toBeGreaterThan(4);
        const anchor = initialPages[3].st + 12;
        const nextSnapshot = structuredClone(model.getSnapshot());
        const body = nextSnapshot.body!;
        body.dataStream = `${body.dataStream.slice(0, anchor)}Z${body.dataStream.slice(anchor)}`;
        for (const paragraph of body.paragraphs ?? []) {
            if (paragraph.startIndex >= anchor) {
                paragraph.startIndex++;
            }
        }
        for (const section of body.sectionBreaks ?? []) {
            if (section.startIndex >= anchor) {
                section.startIndex++;
            }
        }
        const nextModel = new DocumentDataModel(nextSnapshot);
        viewModel.reset(nextModel);
        const expected = DocumentSkeleton.create(new DocumentViewModel(nextModel), localeService);
        expected.calculate();
        const generation = skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor,
            priorityAnchor: anchor + 1,
            reuseUnaffectedTail: false,
            invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 },
        });
        let progress = skeleton.stepIncrementalLayout(generation, 0);
        for (let step = 0; step < 500 && !progress.anchorReady; step++) {
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }
        expect(progress.anchorReady).toBe(true);
        expect(skeleton.findNodePositionByCharIndex(anchor + 1)?.page)
            .toBe(expected.findNodePositionByCharIndex(anchor + 1)?.page);
        expect(normalizeSkeleton(skeleton.getSkeletonData()!.pages[0]))
            .toEqual(normalizeSkeleton(expected.getSkeletonData()!.pages[0]));
        for (let step = 0; step < 1000 && !progress.complete; step++) {
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }
        expect(progress.complete).toBe(true);
        expect(normalizeSkeleton(skeleton.getSkeletonData())).toEqual(normalizeSkeleton(expected.getSkeletonData()));
        skeleton.dispose();
        expected.dispose();
        nextModel.dispose();
        univer.dispose();
    });

    it('keeps cancelled typing generations anchored to the first dirty physical page', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = Array.from(
            { length: 140 },
            (_, index) => `Typing paragraph ${index} wraps onto compact physical pages.\r`
        ).join('');
        const initialModel = createDocumentModelWithStyle(content, {});
        initialModel.updateDocumentDataPageSize(160, 180);
        const viewModel = new DocumentViewModel(initialModel);
        const skeleton = DocumentSkeleton.create(viewModel, localeService);
        skeleton.calculate();

        const initialPages = skeleton.getSkeletonData()!.pages;
        expect(initialPages.length).toBeGreaterThan(7);
        const editedPageIndex = 6;
        const firstDirtyOffset = initialPages[editedPageIndex].ed - 8;
        skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor: firstDirtyOffset,
            invalidation: {
                oldStart: firstDirtyOffset,
                oldEnd: firstDirtyOffset,
                newEnd: firstDirtyOffset + 1,
            },
        });

        // Continuous typing can advance the logical caret past the stale page end
        // before the previous generation completes. The replacement page must still
        // be the physical page containing the first uncommitted edit.
        const latestOffset = initialPages[editedPageIndex].ed + 8;
        const latestGeneration = skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor: latestOffset,
            invalidation: {
                oldStart: latestOffset,
                oldEnd: latestOffset,
                newEnd: latestOffset + 1,
            },
        });
        let progress = skeleton.stepIncrementalLayout(latestGeneration, 0);
        for (let step = 0; step < 500 && !progress.anchorReady; step++) {
            progress = skeleton.stepIncrementalLayout(latestGeneration, 0);
        }
        expect(progress.anchorReady).toBe(true);
        expect(progress.laidOutThrough).toBeGreaterThanOrEqual(latestOffset + 1);

        skeleton.dispose();
        univer.dispose();
    });

    it('reuses a safe single-column prefix for an anchored modern layout', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const paragraphs = Array.from(
            { length: 120 },
            (_, index) => `Modern paragraph ${index} keeps the continuous prefix stable.\r`
        );
        const content = paragraphs.join('');
        const documentModel = createDocumentModelWithStyle(content, {});
        documentModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        const snapshot = structuredClone(documentModel.getSnapshot());
        const skeleton = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot))),
            localeService
        );
        const expected = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot))),
            localeService
        );
        skeleton.calculate();
        expected.calculate();

        const anchor = paragraphs.slice(0, 100).join('').length + 5;
        const generation = skeleton.startIncrementalLayout({ anchor });
        const firstProgress = skeleton.stepIncrementalLayout(generation, 0);

        expect(firstProgress.anchorReady).toBe(true);
        expect(firstProgress.processedBlockCount).toBeGreaterThan(100);
        let finalProgress = firstProgress;
        for (let index = 0; index < 30 && !finalProgress.complete; index++) {
            finalProgress = skeleton.stepIncrementalLayout(generation, 0);
        }
        expect(finalProgress.complete).toBe(true);
        const actualNormalized = normalizeSkeleton(skeleton.getSkeletonData());
        const expectedNormalized = normalizeSkeleton(expected.getSkeletonData());
        expect(actualNormalized).toEqual(expectedNormalized);

        skeleton.dispose();
        expected.dispose();
        univer.dispose();
    });

    it.each([DocumentFlavor.MODERN, DocumentFlavor.TRADITIONAL])(
        'keeps text before empty paragraphs addressable after prefix reuse (flavor %s)',
        (documentFlavor) => {
            const univer = new Univer();
            const localeService = univer.__getInjector().get(LocaleService);
            const content = 'First paragraph\rSecond paragraph\r\r\r\rLast paragraph\r';
            const documentModel = createDocumentModelWithStyle(content, {});
            documentModel.updateDocumentStyle({ documentFlavor });
            const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);
            skeleton.calculate();
            const originalPage = skeleton.getSkeletonData()!.pages[0];
            const originalGlyph = originalPage.sections[0].columns[0].lines[0].divides[0].glyphGroup[0];

            for (let repeat = 0; repeat < 3; repeat++) {
                const generation = skeleton.startIncrementalLayout({
                    reason: 'edit',
                    anchor: content.indexOf('Last'),
                    reuseUnaffectedTail: false,
                });
                let progress = skeleton.stepIncrementalLayout(generation, 0);
                for (let step = 0; step < 100 && !progress.complete; step++) {
                    progress = skeleton.stepIncrementalLayout(generation, 0);
                }
                expect(progress.complete).toBe(true);

                const page = skeleton.getSkeletonData()!.pages[0];
                for (const line of page.sections[0].columns[0].lines) {
                    const glyph = line.divides[0].glyphGroup[0];
                    const position = skeleton.findPositionByGlyph(glyph, -1)!;
                    expect(position.page).toBe(0);
                    expect(skeleton.findCharIndexByPosition({ ...position, isBack: true })).toBe(line.st);
                }
                // Reusing a prefix must not reparent glyphs in the retained baseline.
                expect(originalGlyph.parent!.parent!.parent!.parent!.parent).toBe(originalPage);
            }

            skeleton.dispose();
            univer.dispose();
        }
    );

    it('keeps mobile geometry when typing interrupts a modern viewport reflow', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const paragraphs = Array.from(
            { length: 20 },
            (_, index) => `Modern paragraph ${index} wraps at the available mobile width.\r`
        );
        const content = paragraphs.join('');
        const initialModel = createDocumentModelWithStyle(content, {});
        initialModel.updateDocumentStyle({
            documentFlavor: DocumentFlavor.MODERN,
            pageSize: { width: 960, height: Number.POSITIVE_INFINITY },
        });
        const viewModel = new DocumentViewModel(initialModel);
        const skeleton = DocumentSkeleton.create(viewModel, localeService);
        const mobileGeometry = { modernPageWidth: 366, modernHorizontalMargin: 20 };
        skeleton.calculate();

        const resizeGeneration = skeleton.startIncrementalLayout({ reason: 'initial', ...mobileGeometry });
        const resizeProgress = skeleton.stepIncrementalLayout(resizeGeneration, 0);
        expect(resizeProgress.complete).toBe(false);
        expect(skeleton.getSkeletonData()?.pages[0].pageWidth).toBe(mobileGeometry.modernPageWidth);

        const anchor = paragraphs[0].length + 5;
        const nextModel = createDocumentModelWithStyle(`${content.slice(0, anchor)}输入${content.slice(anchor)}`, {});
        nextModel.updateDocumentStyle({
            documentFlavor: DocumentFlavor.MODERN,
            pageSize: { width: 960, height: Number.POSITIVE_INFINITY },
        });
        viewModel.reset(nextModel);
        const generation = skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor,
            invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 2 },
            ...mobileGeometry,
        });
        let progress = skeleton.stepIncrementalLayout(generation, 0);
        for (let step = 0; step < 100 && !progress.complete; step++) {
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }
        expect(progress.complete).toBe(true);
        expect(skeleton.getSkeletonData()?.pages[0]).toMatchObject({
            pageWidth: mobileGeometry.modernPageWidth,
            marginLeft: mobileGeometry.modernHorizontalMargin,
            marginRight: mobileGeometry.modernHorizontalMargin,
        });

        skeleton.dispose();
        initialModel.dispose();
        nextModel.dispose();
        univer.dispose();
    });

    it('falls back to full incremental layout for a complex modern page', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const paragraphs = Array.from(
            { length: 20 },
            (_, index) => `Modern fallback paragraph ${index}.\r`
        );
        const documentModel = createDocumentModelWithStyle(paragraphs.join(''), {});
        documentModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);
        skeleton.calculate();
        skeleton.getSkeletonData()?.pages[0].skeDrawings.set(
            'complex-drawing',
            createSkeletonDrawing('complex-drawing', documentModel.getUnitId())
        );

        const anchor = paragraphs.slice(0, 15).join('').length + 2;
        const generation = skeleton.startIncrementalLayout({ anchor });
        const firstProgress = skeleton.stepIncrementalLayout(generation, 0);

        expect(firstProgress.anchorReady).toBe(false);
        expect(firstProgress.processedBlockCount).toBe(1);

        skeleton.dispose();
        univer.dispose();
    });

    it('reuses the stable page prefix when an edit anchors a later traditional page', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = Array.from(
            { length: 120 },
            (_, index) => `Paragraph ${index} has enough text to wrap across several lines on a compact page.\r`
        ).join('');
        const documentModel = createDocumentModelWithStyle(content, {});
        documentModel.updateDocumentDataPageSize(160, 180);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();
        const initialSkeleton = normalizeSkeleton(skeleton.getSkeletonData());
        const initialPages = skeleton.getSkeletonData()?.pages ?? [];
        expect(initialPages.length).toBeGreaterThan(8);

        const anchorPageIndex = 6;
        const anchor = initialPages[anchorPageIndex].st;
        const generation = skeleton.startIncrementalLayout({ anchor });
        expect(skeleton.findNodeByCoord(
            new Vector2(initialPages[0].marginLeft + 5, initialPages[0].marginTop + 5),
            PageLayoutType.VERTICAL,
            0,
            20
        )).toBeTruthy();
        const firstProgress = skeleton.stepIncrementalLayout(generation, 0);

        expect(firstProgress.anchorReady).toBe(false);
        let foregroundProgress = firstProgress;
        for (let index = 0; index < 200 && !foregroundProgress.anchorReady; index++) {
            foregroundProgress = skeleton.stepIncrementalLayout(generation, 0);
        }
        expect(foregroundProgress.anchorReady).toBe(true);
        expect(foregroundProgress.pageCount).toBeGreaterThanOrEqual(anchorPageIndex + 1);
        expect(foregroundProgress.estimatedPageCount).toBe(initialPages.length);
        expect(foregroundProgress.processedBlockCount).toBeGreaterThan(1);
        expect(skeleton.getSkeletonData()?.pages.every((page) => page.ed >= page.st)).toBe(true);
        expect(skeleton.getSkeletonData()?.pages).toHaveLength(initialPages.length);
        expect(skeleton.findNodePositionByCharIndex(anchor, false)?.page).toBe(anchorPageIndex);
        expect(skeleton.getSkeletonData()?.pages[anchorPageIndex]).toMatchObject({
            st: initialPages[anchorPageIndex].st,
            ed: initialPages[anchorPageIndex].ed,
            height: initialPages[anchorPageIndex].height,
        });
        const publishedAnchorPage = skeleton.getSkeletonData()?.pages[anchorPageIndex];
        const publishedGlyph = publishedAnchorPage?.sections[0]?.columns[0]?.lines[0]?.divides[0]?.glyphGroup[0];
        if (publishedGlyph == null) {
            throw new Error('Expected the foreground publication to contain an addressable glyph.');
        }
        const publishedPosition = skeleton.findPositionByGlyph(publishedGlyph, -1);
        if (publishedPosition == null) {
            throw new Error('Expected the foreground glyph to resolve to a node position.');
        }
        expect(publishedPosition.page).toBe(anchorPageIndex);
        expect(publishedPosition.path).toEqual(['pages', anchorPageIndex]);
        expect(skeleton.findCharIndexByPosition({ ...publishedPosition, isBack: true })).toBeTypeOf('number');
        expect(skeleton.getSkeletonData()?.pages[anchorPageIndex + 1]).toMatchObject({
            isLayoutPlaceholder: true,
            sections: [],
            st: -1,
            ed: -1,
            pageWidth: initialPages[anchorPageIndex + 1].pageWidth,
            pageHeight: initialPages[anchorPageIndex + 1].pageHeight,
        });

        let finalProgress = foregroundProgress;
        for (let index = 0; index < 200 && !finalProgress.complete; index++) {
            finalProgress = skeleton.stepIncrementalLayout(generation, 0);
        }

        expect(finalProgress).toMatchObject({ complete: true, cancelled: false });
        expect(normalizeSkeleton(skeleton.getSkeletonData())).toEqual(initialSkeleton);

        skeleton.dispose();
        univer.dispose();
    });

    it('keeps successive foreground edits on the displayed page while pagination is pending', () => {
        const metrics = mockCanvasTextMetrics();
        const nextPages = Array.from({ length: 8 }, (_, i) => `Following page ${i}`);
        const createBed = (text: string) => {
            const content = ['Heading', text, ...nextPages].join('\r');
            return createParagraphLayoutTestBed(content, {
                body: {
                    paragraphs: Array.from(content.matchAll(/\r|$/g), ({ index }, i) => ({
                        startIndex: index,
                        paragraphStyle: { pageBreakBefore: i >= 2 ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                    })),
                },
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 260, height: 260 } },
            });
        };
        let text = 'Edit here';
        const bed = createBed(text);

        const skeleton = bed.injector.get(DocumentSkeleton);
        try {
            skeleton.calculate();
            const oldPageEnd = skeleton.getSkeletonData()!.pages[0].ed;
            let caret = 'Heading\r'.length + text.length;
            for (const phrase of ['第一段输入的文字', '继续输入并换行']) {
                const start = caret;
                text += phrase;
                caret += phrase.length;
                bed.viewModel.reset(createBed(text).dataModel);
                const generation = skeleton.startIncrementalLayout({
                    reason: 'edit',
                    anchor: start,
                    priorityAnchor: caret,
                    invalidation: { oldStart: start, oldEnd: start, newEnd: caret },
                    reuseUnaffectedTail: false,
                });
                const progress = skeleton.stepIncrementalLayout(generation, 0);
                expect(progress).toMatchObject({ anchorReady: true, complete: false });
                expect(caret).toBeGreaterThan(oldPageEnd);
                expect(skeleton.findNodePositionByCharIndex(caret, true)?.page).toBe(0);
            }
        } finally {
            metrics.mockRestore();
        }
    });

    it.each(['x', '你'])('rebuilds a continued paragraph from its first page for an inline edit (%s)', (replacement) => {
        const metrics = mockCanvasTextMetrics();
        const paragraph = 'alpha beta '.repeat(10);
        const count = 12;
        const createBed = (text: string) => createParagraphLayoutTestBed(text, {
            body: {
                paragraphs: Array.from(text.matchAll(/\r|$/g), ({ index }) => ({ startIndex: index })),
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 200, height: 240 },
            },
        });
        const content = Array.from({ length: count }, () => paragraph).join('\r');
        const before = createBed(content);
        const skeleton = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        try {
            skeleton.calculate();
            const pages = skeleton.getSkeletonData()!.pages;
            const pageIndex = pages.findIndex((page, index) => index > 0 &&
                page.sections[0].columns[0].lines[0].paragraphIndex === pages[index - 1].sections[0].columns[0].lines.at(-1)?.paragraphIndex &&
                page.sections[0].columns[0].lines[0].paragraphIndex < page.ed);
            expect(pageIndex).toBeGreaterThan(0);
            const offset = pages[pageIndex].sections[0].columns[0].lines[0].st + 1;
            const removed = replacement === '你' ? 2 : 0;
            const after = createBed(content.slice(0, offset) + replacement + content.slice(offset + removed));
            before.viewModel.reset(after.dataModel);
            const generation = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: offset,
                priorityAnchor: offset + 1,
                reuseUnaffectedTail: false,
                invalidation: { oldStart: offset, oldEnd: offset + removed, newEnd: offset + 1 },
            });
            let progress = skeleton.stepIncrementalLayout(generation, 0);
            for (let i = 0; i < count && !progress.anchorReady; i++) {
                progress = skeleton.stepIncrementalLayout(generation, 0);
            }
            expect(progress.anchorReady).toBe(true);
            const canonical = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
            try {
                canonical.calculate();
                for (const index of [pageIndex - 1, pageIndex]) {
                    expect(normalizeSkeleton(skeleton.getSkeletonData()!.pages[index]))
                        .toEqual(normalizeSkeleton(canonical.getSkeletonData()!.pages[index]));
                }
            } finally {
                canonical.dispose();
            }
        } finally {
            skeleton.dispose();
            metrics.mockRestore();
        }
    });

    it.each([
        { paragraphCount: 20, anchorPageIndex: 0, firstParagraph: true, horizontalAlign: HorizontalAlign.LEFT },
        { paragraphCount: 300, anchorPageIndex: 0, firstParagraph: true, horizontalAlign: HorizontalAlign.LEFT },
        { paragraphCount: 300, anchorPageIndex: 2, firstParagraph: true, horizontalAlign: HorizontalAlign.LEFT },
        { paragraphCount: 300, anchorPageIndex: 2, firstParagraph: false, horizontalAlign: HorizontalAlign.LEFT },
        { paragraphCount: 20, anchorPageIndex: 0, firstParagraph: true, horizontalAlign: HorizontalAlign.CENTER },
    ])('reuses a geometrically stable page tail after a Worker interaction edit ($paragraphCount paragraphs, page $anchorPageIndex, first: $firstParagraph, alignment: $horizontalAlign)', ({ paragraphCount, anchorPageIndex, firstParagraph, horizontalAlign }) => {
        const measureSpy = mockCanvasTextMetrics();
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = Array.from(
            { length: paragraphCount },
            // Keep single-line paragraphs inexpensive while preserving the multi-page fixture.
            (_, index) => `P${index}.\r`
        ).join('');
        const documentModel = createDocumentModelWithStyle(content, {}, { horizontalAlign });
        documentModel.updateDocumentDataPageSize(600, 600);
        documentModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();
        const initialPages = skeleton.getSkeletonData()?.pages ?? [];
        expect(initialPages.length).toBeGreaterThan(anchorPageIndex);
        if (paragraphCount === 20) {
            expect(initialPages).toHaveLength(1);
        }
        const anchorPage = initialPages[anchorPageIndex];
        const anchorLines = anchorPage.sections[0].columns[0].lines;
        expect(anchorLines.length).toBeGreaterThan(2);
        const anchor = anchorLines[firstParagraph ? 0 : Math.floor(anchorLines.length / 2)].st + 1;
        const nextSnapshot = structuredClone(documentModel.getSnapshot());
        const previousDataStream = nextSnapshot.body!.dataStream;
        nextSnapshot.body!.dataStream = `${previousDataStream.slice(0, anchor)}x${previousDataStream.slice(anchor)}`;
        for (const paragraph of nextSnapshot.body!.paragraphs ?? []) {
            if (paragraph.startIndex >= anchor) {
                paragraph.startIndex++;
            }
        }
        for (const sectionBreak of nextSnapshot.body!.sectionBreaks ?? []) {
            if (sectionBreak.startIndex >= anchor) {
                sectionBreak.startIndex++;
            }
        }
        const nextModel = new DocumentDataModel(nextSnapshot);
        const viewModel = skeleton.getViewModel();
        viewModel.reset(nextModel);
        const generation = skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor,
            priorityAnchor: anchor + 1,
            invalidation: {
                oldStart: anchor,
                oldEnd: anchor,
                newEnd: anchor + 1,
            },
            reuseUnaffectedTail: false,
        });
        let foregroundProgress = skeleton.stepIncrementalLayout(generation, 0);
        let foregroundSteps = 1;
        for (; foregroundSteps < 100 && !foregroundProgress.anchorReady; foregroundSteps++) {
            foregroundProgress = skeleton.stepIncrementalLayout(generation, 0);
        }

        expect(foregroundProgress.anchorReady).toBe(true);
        expect(foregroundSteps).toBeLessThanOrEqual(4);
        expect(foregroundSteps).toBeLessThan(anchorLines.length);
        expect(skeleton.findNodePositionByCharIndex(anchor + 1, false)?.page).toBe(anchorPageIndex);
        const firstExpected = DocumentSkeleton.create(new DocumentViewModel(nextModel), localeService);
        firstExpected.calculate();
        expect(normalizeSkeleton(skeleton.getSkeletonData()?.pages[anchorPageIndex]))
            .toEqual(normalizeSkeleton(firstExpected.getSkeletonData()?.pages[anchorPageIndex]));
        firstExpected.dispose();

        const foregroundPages = skeleton.getSkeletonData()?.pages ?? [];
        const retainedInteractionPages = foregroundPages.slice(
            anchorPageIndex + 1,
            Math.min(initialPages.length, anchorPageIndex + 5)
        );
        expect(retainedInteractionPages.every((page) => !page.isLayoutPlaceholder)).toBe(true);
        retainedInteractionPages.forEach((page, index) => {
            const previousPage = initialPages[anchorPageIndex + index + 1];
            expect(page.st).toBe(previousPage.st + 1);
            expect(page.ed).toBe(previousPage.ed + 1);
            expect(page.sections.length).toBeGreaterThan(0);
        });

        skeleton.cancelIncrementalLayout(generation);
        const secondInsertionOffset = anchor + 1;
        const secondSnapshot = structuredClone(nextModel.getSnapshot());
        const onceEditedDataStream = secondSnapshot.body!.dataStream;
        secondSnapshot.body!.dataStream = `${onceEditedDataStream.slice(0, secondInsertionOffset)}y${onceEditedDataStream.slice(secondInsertionOffset)}`;
        for (const paragraph of secondSnapshot.body!.paragraphs ?? []) {
            if (paragraph.startIndex >= secondInsertionOffset) {
                paragraph.startIndex++;
            }
        }
        for (const sectionBreak of secondSnapshot.body!.sectionBreaks ?? []) {
            if (sectionBreak.startIndex >= secondInsertionOffset) {
                sectionBreak.startIndex++;
            }
        }
        const secondModel = new DocumentDataModel(secondSnapshot);
        viewModel.reset(secondModel);
        const secondExpected = DocumentSkeleton.create(new DocumentViewModel(secondModel), localeService);
        secondExpected.calculate();
        const secondExpectedSkeleton = normalizeSkeleton(secondExpected.getSkeletonData());
        const secondGeneration = skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor: secondInsertionOffset,
            priorityAnchor: secondInsertionOffset + 1,
            invalidation: {
                oldStart: secondInsertionOffset,
                oldEnd: secondInsertionOffset,
                newEnd: secondInsertionOffset + 1,
            },
            reuseUnaffectedTail: false,
        });
        let finalProgress = skeleton.stepIncrementalLayout(secondGeneration, 0);
        let secondForegroundSteps = 1;
        for (; secondForegroundSteps < 100 && !finalProgress.anchorReady; secondForegroundSteps++) {
            finalProgress = skeleton.stepIncrementalLayout(secondGeneration, 0);
        }
        expect(secondForegroundSteps).toBeLessThan(anchorLines.length);
        expect(secondForegroundSteps).toBeLessThanOrEqual(4);
        for (let index = 0; index < 300 && !finalProgress.complete; index++) {
            finalProgress = skeleton.stepIncrementalLayout(secondGeneration, 0);
        }

        expect(finalProgress).toMatchObject({ complete: true, cancelled: false });
        expect(normalizeSkeleton(skeleton.getSkeletonData())).toEqual(secondExpectedSkeleton);

        secondExpected.dispose();
        secondModel.dispose();
        nextModel.dispose();
        skeleton.dispose();
        univer.dispose();
        measureSpy.mockRestore();
    });

    it.each([
        { label: 'wrap', insertion: 'A long inserted phrase '.repeat(30), continuation: false },
        { label: 'paragraph split', insertion: '\r', continuation: false },
        { label: 'continued paragraph', insertion: 'x', continuation: true },
    ])('keeps canonical pagination when a page-first edit requires $label recovery', ({ insertion, continuation }) => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = `${continuation ? 'Long first paragraph '.repeat(200) : 'First paragraph.'}\r${'Following paragraph.\r'.repeat(60)}`;
        const documentModel = createDocumentModelWithStyle(content, {});
        documentModel.updateDocumentDataPageSize(240, 260);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);
        skeleton.calculate();
        const anchor = continuation ? skeleton.getSkeletonData()!.pages[1].st + 1 : 1;
        const nextModel = createDocumentModelWithStyle(`${content.slice(0, anchor)}${insertion}${content.slice(anchor)}`, {});
        nextModel.updateDocumentDataPageSize(240, 260);
        nextModel.getBody()!.sectionBreaks![0].sectionId = documentModel.getBody()!.sectionBreaks![0].sectionId;
        skeleton.getViewModel().reset(nextModel);
        const expected = DocumentSkeleton.create(new DocumentViewModel(nextModel), localeService);
        expected.calculate();
        const generation = skeleton.startIncrementalLayout({
            reason: 'edit',
            anchor,
            priorityAnchor: anchor + insertion.length,
            invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + insertion.length },
            reuseUnaffectedTail: false,
        });
        let progress = skeleton.stepIncrementalLayout(generation, 0);
        for (let step = 0; step < 100 && !progress.anchorReady; step++) {
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }
        expect(progress.anchorReady).toBe(true);
        if (!continuation) {
            const recoveryPage = skeleton.getSkeletonData()?.pages[progress.publishedPageCount];
            expect(recoveryPage).toBeDefined();
            expect(recoveryPage?.isMaterializationPlaceholder).not.toBe(true);
            expect(recoveryPage?.sections.length).toBeGreaterThan(0);
        }
        for (let step = 0; step < 2_000 && !progress.complete; step++) {
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }
        expect(progress.complete).toBe(true);
        expect(normalizeSkeleton(skeleton.getSkeletonData())).toEqual(normalizeSkeleton(expected.getSkeletonData()));
        expected.dispose();
        skeleton.dispose();
        nextModel.dispose();
        documentModel.dispose();
        univer.dispose();
    });

    it('rebuilds an edit batch without scalar invalidation instead of reusing a stale page tail', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = Array.from(
            { length: 180 },
            (_, index) => `Batch paragraph ${index} keeps enough text on each physical page.\r`
        ).join('');
        const documentModel = createDocumentModelWithStyle(content, {});
        documentModel.updateDocumentDataPageSize(240, 260);
        const batchViewModel = new DocumentViewModel(documentModel);
        const preciseViewModel = new DocumentViewModel(documentModel);
        const batchSkeleton = DocumentSkeleton.create(batchViewModel, localeService);
        const preciseSkeleton = DocumentSkeleton.create(preciseViewModel, localeService);

        batchSkeleton.calculate();
        preciseSkeleton.calculate();
        const initialPages = batchSkeleton.getSkeletonData()?.pages ?? [];
        expect(initialPages.length).toBeGreaterThan(3);
        const anchorPage = initialPages[2];
        const anchorLine = anchorPage.sections[0]?.columns[0]?.lines[1];
        if (anchorLine == null) {
            throw new Error('Expected an editable line on the third physical page');
        }
        const anchor = anchorLine.st + 2;
        const insertion = '\rBATCH-LINE';
        const nextSnapshot = structuredClone(documentModel.getSnapshot());
        const previousDataStream = nextSnapshot.body!.dataStream;
        nextSnapshot.body!.dataStream = `${previousDataStream.slice(0, anchor)}${insertion}${previousDataStream.slice(anchor)}`;
        for (const paragraph of nextSnapshot.body!.paragraphs ?? []) {
            if (paragraph.startIndex >= anchor) {
                paragraph.startIndex += insertion.length;
            }
        }
        for (const sectionBreak of nextSnapshot.body!.sectionBreaks ?? []) {
            if (sectionBreak.startIndex >= anchor) {
                sectionBreak.startIndex += insertion.length;
            }
        }

        const nextModel = new DocumentDataModel(nextSnapshot);
        batchViewModel.reset(nextModel);
        preciseViewModel.reset(nextModel);
        const expected = DocumentSkeleton.create(new DocumentViewModel(nextModel), localeService);
        expected.calculate();
        const batchGeneration = batchSkeleton.startIncrementalLayout({
            reason: 'edit',
            anchor,
            priorityAnchor: anchor + insertion.length,
            reuseUnaffectedTail: false,
        });
        let batchProgress = batchSkeleton.stepIncrementalLayout(batchGeneration, 0);
        for (let step = 0; step < 2_000 && !batchProgress.complete; step++) {
            batchProgress = batchSkeleton.stepIncrementalLayout(batchGeneration, 0);
        }
        const preciseGeneration = preciseSkeleton.startIncrementalLayout({
            reason: 'edit',
            anchor,
            priorityAnchor: anchor + insertion.length,
            invalidation: {
                newEnd: anchor + insertion.length,
                oldEnd: anchor,
                oldStart: anchor,
            },
            reuseUnaffectedTail: false,
        });
        let preciseProgress = preciseSkeleton.stepIncrementalLayout(preciseGeneration, 0);
        for (let step = 0; step < 2_000 && !preciseProgress.complete; step++) {
            preciseProgress = preciseSkeleton.stepIncrementalLayout(preciseGeneration, 0);
        }

        const expectedSkeleton = normalizeSkeleton(expected.getSkeletonData());
        expect(batchProgress).toMatchObject({ complete: true, cancelled: false });
        expect(preciseProgress).toMatchObject({ complete: true, cancelled: false });
        expect(normalizeSkeleton(batchSkeleton.getSkeletonData())).toEqual(expectedSkeleton);
        expect(normalizeSkeleton(preciseSkeleton.getSkeletonData())).toEqual(expectedSkeleton);

        expected.dispose();
        nextModel.dispose();
        preciseSkeleton.dispose();
        batchSkeleton.dispose();
        univer.dispose();
    });

    it('reuses a plain-paragraph checkpoint when only aggregate page ranges overlap the anchor', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const content = Array.from(
            { length: 120 },
            (_, index) => `Paragraph ${index} has enough text to wrap across several lines on a compact page.\r`
        ).join('');
        const documentModel = createDocumentModelWithStyle(content, {});
        documentModel.updateDocumentDataPageSize(160, 180);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();
        const initialPages = skeleton.getSkeletonData()?.pages ?? [];
        const anchorPageIndex = 6;
        const anchorPage = initialPages[anchorPageIndex];
        const anchor = anchorPage.sections[0].columns[0].lines[0].st;
        const previousFirstPage = initialPages[0];
        initialPages[0].ed = anchorPage.ed;
        anchorPage.st = initialPages[0].st;
        anchorPage.ed = content.length - 1;

        const generation = skeleton.startIncrementalLayout({ anchor });
        let progress = skeleton.stepIncrementalLayout(generation, 0);
        for (let index = 0; index < 200 && !progress.anchorReady; index++) {
            progress = skeleton.stepIncrementalLayout(generation, 0);
        }
        const rebuiltPages = skeleton.getSkeletonData()?.pages ?? [];

        expect(progress.anchorReady).toBe(true);
        expect(progress.laidOutThrough).toBeLessThan(content.length - 1);
        expect(rebuiltPages[0]).toBe(previousFirstPage);

        skeleton.dispose();
        univer.dispose();
    });

    it('cancels an obsolete incremental generation before it can commit', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = createDocumentModelWithStyle('First paragraph.\rSecond paragraph.\rThird paragraph.\r', {});
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);
        const cancelledProgress: number[] = [];
        const subscription = skeleton.layoutProgress$.subscribe((progress) => {
            if (progress.cancelled) {
                cancelledProgress.push(progress.generation);
            }
        });

        const obsoleteGeneration = skeleton.startIncrementalLayout({ anchor: 40 });
        skeleton.stepIncrementalLayout(obsoleteGeneration, 0);
        const currentGeneration = skeleton.startIncrementalLayout({ anchor: 2 });

        expect(skeleton.stepIncrementalLayout(obsoleteGeneration, 0).cancelled).toBe(true);
        expect(cancelledProgress).toContain(obsoleteGeneration);
        expect(skeleton.stepIncrementalLayout(currentGeneration, 0).cancelled).toBe(false);

        subscription.unsubscribe();
        skeleton.dispose();
        univer.dispose();
    });

    it('creates an initial page when the first laid out section is continuous', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);

        const documentModel = new DocumentDataModel({
            id: 'continuous-doc',
            body: {
                dataStream: 'A\r\n',
                textRuns: [
                    {
                        st: 0,
                        ed: 1,
                        ts: {},
                    },
                ],
                paragraphs: [
                    {
                        startIndex: 1,
                        paragraphId: 'para_continuous',
                    },
                ],
                sectionBreaks: [
                    {
                        sectionId: 'section_fixture_301',
                        startIndex: 2,
                        sectionType: SectionType.CONTINUOUS,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: {
                    width: 160,
                    height: 220,
                },
            },
        });

        const viewModel = new DocumentViewModel(documentModel);
        const skeleton = DocumentSkeleton.create(viewModel, localeService);

        expect(() => skeleton.calculate()).not.toThrow();
        expect(skeleton.getSkeletonData()?.pages.length).toBeGreaterThan(0);

        skeleton.dispose();
        univer.dispose();
    });

    it('starts a NEXT_PAGE section on a distinct physical page', () => {
        const first = `First${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'next-page-sections',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.NEXT_PAGE,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        expect(skeleton.getSkeletonData()?.pages.map(({ pageNumber }) => pageNumber)).toEqual([1, 2]);

        skeleton.dispose();
        univer.dispose();
    });

    it.each([false, true])('lays out a nested table in its containing cell (percentage: %s)', (percentage) => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text: string) => ({
            width: text.length * 8,
            fontBoundingBoxAscent: 8,
            fontBoundingBoxDescent: 2,
        }) as any);
        const T = DataStreamTreeTokenType;
        const inner = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}Inner${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const outer = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}Before${T.PARAGRAPH}${inner}${T.PARAGRAPH}After${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${outer}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const innerStart = outer.indexOf(inner);
        const table = (tableId: string, width: number) => ({
            tableId,
            align: 0,
            indent: { v: 0 },
            textWrap: 0,
            position: {
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE },
                positionV: { relativeFrom: ObjectRelativeFromV.PAGE },
            },
            dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
            size: { type: TableSizeType.SPECIFIED, width: { v: width } },
            tableRows: [{
                tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: width } } }],
                trHeight: { val: { v: 0 }, hRule: 0 },
            }],
            tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: width } } }],
        });
        const { injector } = createParagraphLayoutTestBed('', {
            id: 'nested-table-skeleton',
            body: {
                dataStream,
                tables: [
                    { tableId: 'outer', startIndex: 0, endIndex: outer.length },
                    { tableId: 'inner', startIndex: innerStart, endIndex: innerStart + inner.length },
                ],
                sectionBreaks: [{ sectionId: 'body', startIndex: dataStream.length - 1 }],
            },
            tableSource: {
                outer: { ...table('outer', 280), cellMargin: { start: { v: 8 }, end: { v: 16 } } },
                inner: {
                    ...table('inner', 240),
                    ...(percentage && {
                        size: { type: TableSizeType.SPECIFIED, width: { u: NumberUnitType.PERCENT, v: 50 } },
                        cellMargin: { start: { v: 5 }, end: { v: 10 } },
                    }),
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: '14' },
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = injector.get(DocumentSkeleton);

        skeleton.calculate();

        const outerSkeleton = skeleton.getSkeletonData()?.pages[0]?.skeTables.get('outer');
        const outerCell = outerSkeleton?.rows[0]?.cells[0];
        expect(outerCell?.skeTables.has('inner')).toBe(true);
        expect(outerCell?.skeTables.get('inner')?.rows[0]?.cells[0]?.sections[0]?.columns[0]?.lines.length).toBeGreaterThan(0);
        const outerCellLines = outerCell!.sections[0].columns[0].lines;
        const innerAnchorLine = outerCellLines.find((line) => line.paragraphIndex === innerStart + inner.length);
        const innerSkeleton = outerCell!.skeTables.get('inner')!;
        expect(innerSkeleton.width).toBeCloseTo(percentage ? 128 : 240);
        expect(innerAnchorLine?.lineHeight).toBe(0);
        expect(innerAnchorLine?.top).toBeCloseTo(innerSkeleton.top + innerSkeleton.height);
        expect(outerCellLines.filter((line) => line !== innerAnchorLine).every((line) => line.lineHeight > 0)).toBe(true);
        measureSpy.mockRestore();
    });

    it.each([false, true].flatMap((incremental) =>
        [DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].map((documentFlavor) => ({ incremental, documentFlavor }))
    ))('completes the body after a floating picture triggers a cell retry ($incremental, $documentFlavor)', ({ incremental, documentFlavor }) => {
        mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const cellText = `Before the picture\r${T.CUSTOM_BLOCK}After the picture\r`;
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${cellText}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${tableStream}\rBody tail must remain visible.\r\n`;
        const model = new DocumentDataModel({
            id: 'cell-retry-body-tail',
            body: {
                dataStream,
                customBlocks: [{ startIndex: dataStream.indexOf(T.CUSTOM_BLOCK), blockId: 'picture' }],
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({ startIndex: match.index!, paragraphId: `p${index}` })),
                tables: [{ tableId: 'table', startIndex: 0, endIndex: tableStream.length }],
                sectionBreaks: [{ sectionId: 'body', startIndex: dataStream.length - 1 }],
            },
            drawings: {
                picture: {
                    drawingId: 'picture',
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    unitId: 'cell-retry-body-tail',
                    subUnitId: 'cell-retry-body-tail',
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    docTransform: {
                        angle: 0,
                        size: { width: 40, height: 20 },
                        positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.MARGIN, posOffset: 0 },
                    },
                },
            },
            tableSource: {
                table: {
                    tableId: 'table',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 240 } },
                    tableRows: [{ tableCells: [{}], trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AT_LEAST } }],
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 240 } } }],
                },
            },
            documentStyle: {
                documentFlavor,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const univer = new Univer();
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        if (incremental) {
            completeIncrementalLayout(skeleton);
        } else {
            skeleton.calculate();
        }
        const pages = skeleton.getSkeletonData()!.pages;
        expect(pages[pages.length - 1].ed).toBe(dataStream.length - 1);
        expect(skeleton.findNodePositionByCharIndex(dataStream.indexOf('Body tail'))).not.toBeNull();
        skeleton.dispose();
        model.dispose();
        univer.dispose();
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('restarts an earlier page when a floating picture follows a page break (%s)', (documentFlavor) => {
        mockCanvasTextMetrics();
        const dataStream = 'Before\r\v\b\rAfter the picture.\rBody tail.\r\n';
        const model = new DocumentDataModel({
            id: 'cross-page-float-retry',
            documentStyle: {
                documentFlavor,
                pageSize: { width: 500, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({ startIndex: match.index!, paragraphId: `p${index}` })),
                sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'section' }],
                customBlocks: [{ startIndex: dataStream.indexOf('\b'), blockId: 'picture' }],
            },
            drawings: {
                picture: {
                    ...createSkeletonDrawing('picture', 'cross-page-float-retry').drawingOrigin,
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    docTransform: {
                        angle: 0,
                        size: { width: 300, height: 188 },
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.LINE, posOffset: 0 },
                    },
                },
            },
        });
        const univer = new Univer();
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        try {
            completeIncrementalLayout(skeleton);
            const pages = skeleton.getSkeletonData()!.pages;
            expect(pages[pages.length - 1].ed).toBe(dataStream.length - 1);
            expect(skeleton.findNodePositionByCharIndex(dataStream.indexOf('Body tail'))).not.toBeNull();
        } finally {
            skeleton.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it.each([false, true])('sizes an inline-picture cell independently of its large paragraph mark (incremental=%s)', (incremental) => {
        mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${T.CUSTOM_BLOCK}${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${tableStream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const model = new DocumentDataModel({
            id: 'picture-cell-mark-metrics',
            body: {
                dataStream,
                textRuns: [{ st: 3, ed: 4, ts: { fs: 10.5 } }, { st: 4, ed: 5, ts: { fs: 72 } }],
                customBlocks: [{ startIndex: 3, blockId: 'picture' }],
                paragraphs: [{
                    startIndex: 4,
                    paragraphId: 'picture-paragraph',
                    paragraphStyle: {
                        snapToGrid: BooleanNumber.FALSE,
                        spacingRule: SpacingRule.AT_LEAST,
                        lineSpacing: 16,
                        spaceAbove: { v: 10.4 },
                        spaceBelow: { v: 10.4 },
                    },
                }],
                tables: [{ tableId: 'table', startIndex: 0, endIndex: tableStream.length }],
                sectionBreaks: [{ sectionId: 'cell', startIndex: 5 }, { sectionId: 'body', startIndex: dataStream.length - 1 }],
            },
            drawings: {
                picture: {
                    drawingId: 'picture',
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    unitId: 'picture-cell-mark-metrics',
                    subUnitId: 'picture-cell-mark-metrics',
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        angle: 0,
                        size: { width: 216, height: 54 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    },
                },
            },
            tableSource: {
                table: {
                    tableId: 'table',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 240 } },
                    tableRows: [{
                        tableCells: [{ margin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } } }],
                        trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AT_LEAST },
                    }],
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 240 } } }],
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const univer = new Univer();
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        if (incremental) {
            completeIncrementalLayout(skeleton);
        } else {
            skeleton.calculate();
        }
        const row = skeleton.getSkeletonData()!.pages[0].skeTables.get('table')!.rows[0];
        const cell = row.cells[0];
        expect(row.height).toBeCloseTo(74.8, 6);
        expect(cell.pageHeight).toBeCloseTo(row.height, 6);
        expect(cell.skeDrawings.get('picture')!.aTop).toBeCloseTo(10.4, 6);
        expect(cell.sections[0].columns[0].lines[0].asc).toBe(54);
        skeleton.dispose();
        univer.dispose();
    });

    it.each([false, true].flatMap((incremental) =>
        [SpacingRule.AUTO, SpacingRule.AT_LEAST, SpacingRule.EXACT].flatMap((spacingRule) =>
            [1, 2].map((paragraphCount) => ({ incremental, spacingRule, paragraphCount })))
    ))('preserves explicit blank-cell line height above the row minimum: %j', ({ incremental, spacingRule, paragraphCount }) => {
        const measureSpy = mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${T.PARAGRAPH.repeat(paragraphCount)}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${tableStream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const minimum = 29 / 15;
        const lineHeight = 200 / 15;
        const documentModel = new DocumentDataModel({
            id: 'blank-cell-line-height',
            body: {
                dataStream,
                paragraphs: Array.from({ length: paragraphCount }, (_, index) => ({
                    startIndex: tableStream.indexOf(T.PARAGRAPH) + index,
                    paragraphId: `spacer-${index}`,
                    paragraphStyle: {
                        paragraphFrame: {},
                        spacingRule,
                        lineSpacing: spacingRule === SpacingRule.AUTO ? 1 : lineHeight,
                    },
                })),
                tables: [{ tableId: 'table', startIndex: 0, endIndex: tableStream.length }],
                sectionBreaks: [
                    { sectionId: 'cell', startIndex: tableStream.indexOf(T.SECTION_BREAK) },
                    { sectionId: 'body', startIndex: dataStream.length - 1 },
                ],
            },
            tableSource: {
                table: {
                    tableId: 'table',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 100 } },
                    tableRows: [{
                        tableCells: [{ margin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } } }],
                        trHeight: { val: { v: minimum }, hRule: TableRowHeightRule.AT_LEAST },
                    }],
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 100 } } }],
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const univer = new Univer();
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), univer.__getInjector().get(LocaleService));
        if (incremental) {
            completeIncrementalLayout(skeleton);
        } else {
            skeleton.calculate();
        }
        const row = skeleton.getSkeletonData()!.pages[0].skeTables.get('table')!.rows[0];
        if (spacingRule === SpacingRule.AUTO && paragraphCount === 1) {
            expect(row.height).toBeCloseTo(minimum);
        } else {
            if (spacingRule === SpacingRule.AUTO) {
                expect(row.height).toBeGreaterThan(minimum);
                expect(row.cells[0].sections.flatMap((section) => section.columns.flatMap((column) => column.lines))).toHaveLength(paragraphCount);
            } else {
                expect(row.height).toBeGreaterThanOrEqual(lineHeight * paragraphCount);
            }
            expect(row.cells[0].pageHeight).toBeCloseTo(row.height);
        }
        skeleton.dispose();
        univer.dispose();
        measureSpy.mockRestore();
    });

    it.each([false, true].flatMap((incremental) => [false, true].map((movesColumn) => ({ incremental, movesColumn }))))(
        'centers a percentage table in its destination column using the narrowest column for width (incremental: $incremental, moves: $movesColumn)',
        ({ incremental, movesColumn }) => {
            mockCanvasTextMetrics();
            const T = DataStreamTreeTokenType;
            const row = `${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
            const table = `${T.TABLE_START}${row}${T.TABLE_END}`;
            const beforeTable = movesColumn ? 'First column\rSecond line\rThird line\r' : '';
            const tableEnd = beforeTable.length + table.length;
            const dataStream = movesColumn
                ? `${beforeTable}${table}\r\n`
                : `${table}\r${T.COLUMN_BREAK}Right column\r\n`;
            const { injector } = createParagraphLayoutTestBed('', {
                id: 'column-percentage-table',
                body: {
                    dataStream,
                    customRanges: movesColumn
                        ? undefined
                        : [{
                            startIndex: table.length + 1,
                            endIndex: table.length + 1,
                            rangeId: 'column-break',
                            rangeType: CustomRangeType.CUSTOM,
                            wholeEntity: true,
                            properties: { breakType: 'column' },
                        }],
                    paragraphs: [...dataStream.matchAll(/\r/g)].filter((match) => match.index !== tableEnd).map((match) => ({
                        startIndex: match.index!,
                        paragraphId: `p-${match.index}`,
                    })),
                    sectionBreaks: [
                        { startIndex: dataStream.indexOf('\n'), sectionId: 'cell' },
                        {
                            startIndex: dataStream.length - 1,
                            sectionId: 'columns',
                            columnProperties: [{ width: 100, paddingEnd: 20 }, { width: 160, paddingEnd: 0 }],
                        },
                    ],
                    tables: [{ tableId: 'table', startIndex: beforeTable.length, endIndex: tableEnd }],
                },
                tableSource: {
                    table: {
                        tableId: 'table',
                        align: TableAlignmentType.CENTER,
                        indent: { v: 0 },
                        textWrap: TableTextWrapType.NONE,
                        position: {
                            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN },
                            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH },
                        },
                        dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                        size: { type: TableSizeType.SPECIFIED, width: { v: 103.88, u: NumberUnitType.PERCENT } },
                        tableRows: [{
                            tableCells: [{}],
                            cantSplit: BooleanNumber.TRUE,
                            trHeight: { val: { v: 80 }, hRule: TableRowHeightRule.EXACT },
                        }],
                        tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 103.88 } } }],
                    },
                },
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 320, height: movesColumn ? 125 : 240 },
                    marginTop: 20,
                    marginBottom: 20,
                    marginLeft: 20,
                    marginRight: 20,
                },
            });
            const skeleton = injector.get(DocumentSkeleton);
            if (incremental) {
                completeIncrementalLayout(skeleton);
            } else {
                skeleton.calculate();
            }
            const [page] = skeleton.getSkeletonData()!.pages;
            const layout = page.skeTables.get('table')!;
            const [, rightColumn] = page.sections[0].columns;
            expect(layout.width).toBeCloseTo(103.88);
            if (movesColumn) {
                expect(layout.top).toBe(0);
                expect(layout.left).toBeCloseTo(rightColumn.left + (rightColumn.width - layout.width) / 2);
                return;
            }
            expect(layout.left).toBeCloseTo(-1.94);
            expect(page.marginLeft + layout.left).toBeGreaterThan(0);
            expect(layout.left + layout.width).toBeLessThan(rightColumn.left);
            const firstLine = rightColumn.lines[0];
            expect(firstLine.top).toBe(0);
            expect(firstLine.divides.flatMap((divide) => divide.glyphGroup).map((glyph) => glyph.content).join('')).toContain('Right column');
        }
    );

    it.each([
        { columnWidths: [100, 160] },
        { columnWidths: [100, 120, 160] },
    ])('completes incremental layout for a multi-row percentage table across unequal columns ($columnWidths)', ({ columnWidths }) => {
        const measureSpy = mockCanvasTextMetrics();
        const { injector } = createUnequalColumnTableTestBed({
            columnWidths,
            heights: [80, 80, 80],
            beforeTable: 'First column\rSecond line\rThird line\r',
            pageHeight: 125,
        });
        const skeleton = injector.get(DocumentSkeleton);
        try {
            const snapshotSlices = () => skeleton.getSkeletonData()!.pages.map((page) => [...page.skeTables.values()].map((item) => ({
                tableId: item.tableId,
                width: Math.round(item.width * 100) / 100,
                left: Math.round(item.left * 100) / 100,
                rowCount: item.rows.length,
            })));
            skeleton.calculate();
            const syncSlices = snapshotSlices();
            expect(syncSlices.flat().reduce((sum, slice) => sum + slice.rowCount, 0)).toBe(3);

            skeleton.makeDirty(true);
            const generation = skeleton.startIncrementalLayout({ reason: 'initial', anchor: 0 });
            let complete = false;
            for (let step = 0; step < 200; step++) {
                const progress = skeleton.stepIncrementalLayout(generation, 0, 1);
                if (progress.complete) {
                    complete = true;
                    break;
                }
            }
            expect(complete).toBe(true);
            expect(snapshotSlices()).toEqual(syncSlices);
        } finally {
            measureSpy.mockRestore();
        }
    });

    it.each([false, true].flatMap((incremental) => [1, 2].map((columnCount) => ({ incremental, columnCount }))))('continues after the current inline table slice ($incremental/$columnCount columns)', ({ incremental, columnCount }) => {
        mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const rowStream = `${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
        const tableStream = `${T.TABLE_START}${rowStream}${rowStream}${T.TABLE_END}`;
        const dataStream = `${tableStream}${T.PARAGRAPH}After${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const univer = new Univer();
        const model = new DocumentDataModel({
            id: 'unequal-inline-table-slices',
            body: {
                dataStream,
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH
                    ? [{ startIndex, paragraphId: `p-${startIndex}` }]
                    : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK
                    ? [{
                        startIndex,
                        sectionId: `s-${startIndex}`,
                        ...(startIndex === dataStream.length - 1 && columnCount === 2
                            ? { columnProperties: [{ width: 220, paddingEnd: 20 }, { width: 220, paddingEnd: 0 }] }
                            : {}),
                    }]
                    : []),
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
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
                    tableRows: [180, 40].map((height) => ({
                        cantSplit: BooleanNumber.TRUE,
                        tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
                        trHeight: { val: { v: height }, hRule: TableRowHeightRule.EXACT },
                    })),
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 500, height: 240 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        if (incremental) {
            completeIncrementalLayout(skeleton);
        } else {
            skeleton.calculate();
        }
        const pages = skeleton.getSkeletonData()!.pages;
        expect(pages).toHaveLength(columnCount === 1 ? 2 : 1);
        expect([...pages[0].skeTables.values()][0].height).toBe(180);
        const lastPage = pages[pages.length - 1];
        const lastTable = [...lastPage.skeTables.values()].find((table) => table.height === 40)!;
        expect(lastTable.height).toBe(40);
        const lines = lastPage.sections.flatMap((section) => section.columns.flatMap((column) => column.lines));
        const blankLine = lines.find((line) => line.paragraphIndex === tableStream.length)!;
        const followingLine = lines.find((line) => line.paragraphIndex === dataStream.length - 2)!;
        expect(blankLine.top).toBeCloseTo(lastTable.top + lastTable.height);
        expect(followingLine.top).toBeCloseTo(blankLine.top + blankLine.lineHeight);
        skeleton.dispose();
        univer.dispose();
    });

    it.each([false, true])('keeps tables before authored breaks clear of following modern content (incremental: %s)', (incremental) => {
        mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const cell = `${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cover${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
        const tableStream = `${T.TABLE_START}${cell}${T.TABLE_END}`;
        const dataStream = `${tableStream}${T.PARAGRAPH}${tableStream}${T.PARAGRAPH}${T.PAGE_BREAK}Contents${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const contentsIndex = dataStream.lastIndexOf(T.PARAGRAPH);
        const univer = new Univer();
        const model = new DocumentDataModel({
            id: 'modern-floating-cover',
            body: {
                dataStream,
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH
                    ? [{ startIndex, paragraphId: `p-${startIndex}` }]
                    : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK
                    ? [{ startIndex, sectionId: `s-${startIndex}` }]
                    : []),
                tables: [
                    { tableId: 'cover', startIndex: 0, endIndex: tableStream.length },
                    { tableId: 'details', startIndex: tableStream.length + 1, endIndex: tableStream.length * 2 + 1 },
                ],
            },
            tableSource: Object.fromEntries(['cover', 'details'].map((tableId, index) => [tableId, {
                tableId,
                align: TableAlignmentType.START,
                indent: { v: 0 },
                textWrap: index === 0 ? TableTextWrapType.WRAP : TableTextWrapType.NONE,
                overlap: BooleanNumber.FALSE,
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                position: {
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                },
                size: { type: TableSizeType.SPECIFIED, width: { v: 600 } },
                tableRows: [{
                    tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 600 } } }],
                    trHeight: { val: { v: index === 0 ? 500 : 120 }, hRule: TableRowHeightRule.EXACT },
                }],
                tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 600 } } }],
            }])),
            documentStyle: {
                documentFlavor: DocumentFlavor.MODERN,
                pageSize: { width: 960, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        if (incremental) {
            completeIncrementalLayout(skeleton);
        } else {
            skeleton.calculate();
        }
        const pages = skeleton.getSkeletonData()!.pages;
        expect(pages).toHaveLength(1);
        const page = pages[0];
        const cover = page.skeTables.get('cover')!;
        const details = page.skeTables.get('details')!;
        expect(details.top).toBeGreaterThanOrEqual(cover.top + cover.height);
        const contentsSection = page.sections.find((section) => section.columns.some((column) =>
            column.lines.some((line) => line.paragraphIndex === contentsIndex)))!;
        const contentsLine = contentsSection.columns.flatMap((column) => column.lines)
            .find((line) => line.paragraphIndex === contentsIndex)!;
        expect(contentsSection.top + contentsLine.top).toBeGreaterThanOrEqual(details.top + details.height);
        expect(page.height).toBeGreaterThanOrEqual(contentsSection.top + contentsLine.top + contentsLine.lineHeight);
        skeleton.dispose();
        univer.dispose();
    });

    it.each(['', 'Following paragraph', '\rFollowing paragraph'].flatMap((followingText) =>
        [TableRowHeightRule.EXACT, TableRowHeightRule.AT_LEAST].flatMap((hRule) =>
            [false, true].flatMap((incremental) =>
                [false, true].map((continuation) => ({ followingText, hRule, incremental, continuation }))
            )
        )
    ))(
        'keeps full-page floating tables intact and places following content on the next page: %j',
        ({ followingText, hRule, incremental, continuation }) => {
            const T = DataStreamTreeTokenType;
            const rowStream = `${T.TABLE_ROW_START}${T.TABLE_CELL_START}Full page${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
            const rowHeights = continuation ? [400, 40] : [400];
            const tableStream = `${T.TABLE_START}${rowStream.repeat(rowHeights.length)}${T.TABLE_END}`;
            const dataStream = `${tableStream}${T.PARAGRAPH}${followingText}${followingText ? T.PARAGRAPH : ''}${T.SECTION_BREAK}`;
            const documentModel = new DocumentDataModel({
                id: 'page-anchored-floating-table',
                body: {
                    dataStream,
                    paragraphs: rowHeights.map((_, index) => ({
                        startIndex: 1 + index * rowStream.length + rowStream.indexOf(T.PARAGRAPH),
                        paragraphId: `cell-${index}`,
                    })),
                    tables: [{ tableId: 'table', startIndex: 0, endIndex: tableStream.length }],
                    sectionBreaks: [
                        ...rowHeights.map((_, index) => ({
                            sectionId: `cell-${index}`,
                            startIndex: 1 + index * rowStream.length + rowStream.indexOf(T.SECTION_BREAK),
                        })),
                        { sectionId: 'body', startIndex: dataStream.length - 1 },
                    ],
                },
                tableSource: {
                    table: {
                        tableId: 'table',
                        align: TableAlignmentType.START,
                        indent: { v: 0 },
                        textWrap: TableTextWrapType.WRAP,
                        overlap: BooleanNumber.FALSE,
                        position: {
                            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                        },
                        dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                        size: { type: TableSizeType.SPECIFIED, width: { v: 320 } },
                        cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                        tableRows: rowHeights.map((height) => ({
                            tableCells: [
                                { size: { type: TableSizeType.SPECIFIED, width: { v: 320 } } },
                            ],
                            trHeight: { val: { v: height }, hRule },
                        })),
                        tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 320 } } }],
                    },
                },
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 320, height: 400 },
                    marginTop: 20,
                    marginBottom: 20,
                    marginLeft: 20,
                    marginRight: 20,
                },
            });
            const univer = new Univer();
            const localeService = univer.__getInjector().get(LocaleService);
            const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

            if (incremental) {
                completeIncrementalLayout(skeleton);
            } else {
                skeleton.calculate();
            }

            const pages = skeleton.getSkeletonData()?.pages ?? [];
            expect(pages).toHaveLength(followingText || continuation ? 2 : 1);
            expect([...pages[0]!.skeTables.values()]).toHaveLength(1);
            expect([...pages[0]!.skeTables.values()][0]!.height).toBe(400);
            expect([...pages[0]!.skeTables.values()][0]!.left).toBe(-20);
            if (continuation) {
                expect([...pages[1]!.skeTables.values()][0]!.height).toBe(40);
            }
            if (followingText) {
                const text = pages[1]!.sections.flatMap((section) => section.columns.flatMap((column) =>
                    column.lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)))
                )).join('');
                expect(text).toContain('Following paragraph');
            }

            skeleton.dispose();
            univer.dispose();
        }
    );

    it.each([
        { top: 3, bottom: 3, padding: 0, pageHeight: 200, insets: [[1.5, 1.5], [1.5, 1.5]] },
        { top: 3, bottom: 3, padding: 0, pageHeight: 80, insets: [[1.5, 1.5], [1.5, 1.5]] },
        { top: 3, bottom: 1, padding: 0, pageHeight: 200, insets: [[1.5, 1.5], [1.5, 0.5]] },
        { top: 1, bottom: 3, padding: 0, pageHeight: 200, insets: [[0.5, 1.5], [1.5, 1.5]] },
        { top: 1, bottom: 1, padding: 10, pageHeight: 200, insets: [[10.5, 10.5], [10.5, 10.5]] },
        { top: 3, bottom: 3, padding: 10, pageHeight: 200, insets: [[11.5, 11.5], [11.5, 11.5]] },
    ].flatMap((testCase) => [0, 70].map((minimum) => ({ ...testCase, minimum }))))('aligns mixed-border cells to Word row insets ($top/$bottom/$padding/$pageHeight/$minimum)', ({ top, bottom, padding, pageHeight, insets, minimum }) => {
        mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const rows = [['A\rB\rC', 'X'], ['D\rE', 'X']];
        const stream = `${T.TABLE_START}${rows.map((row) => `${T.TABLE_ROW_START}${row.map((text) => `${T.TABLE_CELL_START}${text}${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}`).join('')}${T.TABLE_ROW_END}`).join('')}${T.TABLE_END}`;
        const dataStream = `${stream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        for (const documentFlavor of [DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN]) {
            for (const incremental of [false, true]) {
                const univer = new Univer();
                const model = new DocumentDataModel({
                    id: 'mixed-row-insets',
                    documentStyle: {
                        documentFlavor,
                        paragraphLineGapDefault: 0,
                        pageSize: { width: 500, height: pageHeight },
                        marginTop: 0,
                        marginBottom: 0,
                        marginLeft: 0,
                        marginRight: 0,
                    },
                    body: {
                        dataStream,
                        paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH
                            ? [{
                                startIndex,
                                paragraphId: `p-${startIndex}`,
                                paragraphStyle: {
                                    spacingRule: SpacingRule.EXACT,
                                    lineSpacing: 20,
                                    snapToGrid: BooleanNumber.FALSE,
                                    spaceAbove: { v: 0 },
                                    spaceBelow: { v: 0 },
                                },
                            }]
                            : []),
                        sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK ? [{ startIndex, sectionId: `s-${startIndex}` }] : []),
                        tables: [{ tableId: 'mixed', startIndex: 0, endIndex: stream.length }],
                    },
                    tableSource: {
                        mixed: {
                            tableId: 'mixed',
                            align: TableAlignmentType.START,
                            indent: { v: 0 },
                            textWrap: TableTextWrapType.NONE,
                            position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                            dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                            size: { type: TableSizeType.SPECIFIED, width: { v: 400 } },
                            tableColumns: [0, 1].map(() => ({ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } })),
                            cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                            tableRows: rows.map(() => ({
                                cantSplit: BooleanNumber.TRUE,
                                trHeight: {
                                    val: { v: minimum },
                                    hRule: minimum > 0 ? TableRowHeightRule.AT_LEAST : TableRowHeightRule.AUTO,
                                },
                                tableCells: [0, 1].map((col) => ({
                                    borderTop: { width: { v: col === 0 ? 1 : top }, color: { rgb: '#000000' } },
                                    borderBottom: { width: { v: col === 0 ? 1 : bottom }, color: { rgb: '#000000' } },
                                    margin: { top: { v: col === 0 ? 0 : padding }, bottom: { v: col === 0 ? 0 : padding }, start: { v: 0 }, end: { v: 0 } },
                                })),
                            })),
                        },
                    },
                });
                const before = JSON.stringify(model.getSnapshot());
                const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
                try {
                    if (incremental) {
                        completeIncrementalLayout(skeleton);
                    } else {
                        skeleton.calculate();
                    }
                    const tables = skeleton.getSkeletonData()!.pages.flatMap((page) => [...page.skeTables.values()]);
                    const actualRows = tables.flatMap((table) => table.rows);
                    expect(actualRows.map((row) => row.index)).toEqual([0, 1]);
                    for (const row of actualRows) {
                        const traditional = documentFlavor === DocumentFlavor.TRADITIONAL;
                        const [above, below] = traditional ? insets[row.index] : [0, 0];
                        const contentHeight = (row.index === 0 ? 60 : 40) + above + below;
                        const minimumHeight = minimum + (traditional ? above + below : 0);
                        expect(row.height).toBe(Math.max(contentHeight, minimumHeight));
                        for (const [col, cell] of row.cells.entries()) {
                            expect(cell.pageHeight).toBe(row.height);
                            const ownPadding = col === 0 ? 0 : padding;
                            expect(cell.marginTop).toBe(traditional ? above : ownPadding);
                            expect(cell.marginBottom).toBe(traditional ? below : ownPadding);
                        }
                    }
                    expect(JSON.stringify(model.getSnapshot())).toBe(before);
                } finally {
                    skeleton.dispose();
                    univer.dispose();
                }
            }
        }
    });

    it('resolves a blank continuation to the editable paragraph in its own cell', () => {
        const T = DataStreamTreeTokenType;
        const cells = ['', `${'Text\r'.repeat(15)}End`].map((text) => `${T.TABLE_CELL_START + text}\r\n${T.TABLE_CELL_END}`);
        const table = T.TABLE_START + T.TABLE_ROW_START + cells.join('') + T.TABLE_ROW_END + T.TABLE_END;
        const stream = `Lead\r${table}\rAfter\r\n`;
        const { injector } = createParagraphLayoutTestBed('Lead', {
            body: {
                dataStream: stream,
                paragraphs: Array.from(stream).flatMap((v, i) => v === '\r' ? [{ startIndex: i, paragraphId: String(i), paragraphStyle: { lineSpacing: 20, spacingRule: SpacingRule.EXACT, widowControl: BooleanNumber.FALSE } }] : []),
                sectionBreaks: Array.from(stream).flatMap((v, i) => v === '\n' ? [{ startIndex: i, sectionId: String(i) }] : []),
                tables: [{ tableId: 'split', startIndex: 5, endIndex: 5 + table.length }],
            },
            tableSource: { split: {
                tableId: 'split',
                align: TableAlignmentType.START,
                indent: { v: 0 },
                textWrap: TableTextWrapType.NONE,
                size: { type: TableSizeType.SPECIFIED, width: { v: 160 } },
                tableColumns: [80, 80].map((width) => ({ size: { type: TableSizeType.SPECIFIED, width: { v: width } } })),
                tableRows: [{ cantSplit: BooleanNumber.FALSE, trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } }, tableCells: [{}, {}] }],
            } },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 220, height: 120 } },
        });

        const skeleton = injector.get(DocumentSkeleton);
        skeleton.calculate();
        const pages = skeleton.getSkeletonData()!.pages;
        const owner = [...pages[0].skeTables.values()][0].rows[0].cells[0];
        const index = pages.findIndex((p, i) => i > 0 && p.skeTables.size > 0);
        expect(index).toBeGreaterThan(0);
        const page = pages[index];
        const fragment = [...page.skeTables.values()][0];
        const cell = fragment.rows[0].cells[0];
        expect(cell.sections.flatMap((section) => section.columns.flatMap((column) => column.lines))).toHaveLength(0);
        const x = page.marginLeft + fragment.left + cell.left + cell.pageWidth / 2;
        const y = pages.slice(0, index).reduce((height, p) => height + p.pageHeight, 0) +
            page.marginTop + fragment.top + fragment.rows[0].top + cell.pageHeight / 2;
        const point = Vector2.FromArray([x, y]);
        const hit = skeleton.findNodeByCoord(point, PageLayoutType.VERTICAL, 0, 0);
        expect(hit?.node).toBe(owner.sections[0].columns[0].lines[0].divides[0].glyphGroup[0]);
        expect(hit?.node.parent?.st).toBe(stream.indexOf(T.TABLE_CELL_START) + 1);
        const firstTable = [...pages[0].skeTables.values()][0];
        const firstPoint = Vector2.FromArray([
            pages[0].marginLeft + firstTable.left + owner.left + owner.pageWidth / 2,
            pages[0].marginTop + firstTable.top + firstTable.rows[0].top + owner.pageHeight / 2,
        ]);
        pages[0].isLayoutPlaceholder = true;
        const pointer = { strict: false, segmentId: '', segmentPage: -1, resolveRetainedCaret: true };
        expect(skeleton.findNodeByCoord(firstPoint, PageLayoutType.VERTICAL, 0, 0, pointer)?.caretOffset).toBe(stream.indexOf(T.TABLE_CELL_START) + 1);
        owner.emptyCellParagraphId = 'replaced-paragraph';
        expect(skeleton.findNodeByCoord(firstPoint, PageLayoutType.VERTICAL, 0, 0, pointer)).toBeNull();
        pages[0].isLayoutPlaceholder = false;
        // With no materialized owner the surrounding paragraph must not receive the click.
        owner.sections = [];
        expect(skeleton.findNodeByCoord(point, PageLayoutType.VERTICAL, 0, 0)).toBeNull();
    });

    it.each([0, 30])('places the caret in the topmost overlapping table, including its blank padding (%i)', (frontPadding) => {
        const T = DataStreamTreeTokenType;
        const streams = ['Bottom', 'Front'].map((text) => `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${text}${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`);
        const frontStart = streams[0].length + 1;
        const dataStream = `${streams[0]}${T.PARAGRAPH}${streams[1]}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const model = new DocumentDataModel({
            id: 'overlapping-table-caret',
            body: {
                dataStream,
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH ? [{ startIndex, paragraphId: `p-${startIndex}` }] : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK ? [{ startIndex, sectionId: `s-${startIndex}` }] : []),
                tables: [{ tableId: 'bottom', startIndex: 0, endIndex: streams[0].length }, { tableId: 'front', startIndex: frontStart, endIndex: frontStart + streams[1].length }],
            },
            tableSource: Object.fromEntries(['bottom', 'front'].map((tableId) => [tableId, {
                tableId,
                align: TableAlignmentType.START,
                indent: { v: 0 },
                textWrap: TableTextWrapType.WRAP,
                overlap: BooleanNumber.TRUE,
                position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 40 }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 80 } },
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                size: { type: TableSizeType.SPECIFIED, width: { v: 150 } },
                cellMargin: { top: { v: tableId === 'front' ? frontPadding : 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 150 } } }],
                tableRows: [{ tableCells: [{}], trHeight: { val: { v: 80 }, hRule: TableRowHeightRule.EXACT } }],
            }])),
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 300, height: 400 }, marginLeft: 20, marginRight: 20, marginTop: 20, marginBottom: 20 },
        });
        const univer = new Univer();
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const bottom = page.skeTables.get('bottom')!;
            const front = page.skeTables.get('front')!;
            expect(front).toMatchObject({ left: bottom.left, top: bottom.top });
            const cell = bottom.rows[0].cells[0];
            const line = cell.sections[0].columns[0].lines[0];
            const divide = line.divides[0];
            const glyph = divide.glyphGroup.find((item) => item.content === 'B')!;
            const x = page.marginLeft + bottom.left + cell.left + cell.marginLeft + divide.left + divide.paddingLeft + glyph.left + glyph.width / 2;
            const y = page.marginTop + bottom.top + bottom.rows[0].top + cell.marginTop + line.top + line.lineHeight / 2;
            const hit = skeleton.findNodeByCoord(new Vector2(x, y), PageLayoutType.VERTICAL, 0, 0);
            const frontGlyphs = front.rows[0].cells[0].sections.flatMap((section) => section.columns.flatMap((column) => column.lines.flatMap((item) => item.divides.flatMap((part) => part.glyphGroup))));
            expect(frontGlyphs).toContain(hit?.node);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it('lays out and hit-tests vertical cell text without changing its stream or physical table width', () => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text: string) => ({
            width: text.length * 12,
            fontBoundingBoxAscent: 9,
            fontBoundingBoxDescent: 3,
        }) as any);
        const T = DataStreamTreeTokenType;
        const text = '上市公司';
        const tableText = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${text}${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${tableText}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const model = new DocumentDataModel({
            id: 'vertical-cell',
            body: {
                dataStream,
                paragraphs: [{ startIndex: dataStream.indexOf(T.PARAGRAPH), paragraphId: 'vertical-cell-paragraph', paragraphStyle: { indentFirstLine: { v: 18 } } }],
                tables: [{ tableId: 'vertical', startIndex: 0, endIndex: tableText.length }],
                sectionBreaks: [
                    { startIndex: dataStream.indexOf(T.SECTION_BREAK), sectionId: 'cell' },
                    { startIndex: dataStream.length - 1, sectionId: 'body' },
                ],
            },
            tableSource: {
                vertical: {
                    tableId: 'vertical',
                    align: 0,
                    indent: { v: 0 },
                    textWrap: 0,
                    position: { positionH: { relativeFrom: 0 }, positionV: { relativeFrom: 0 } },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 40 } },
                    cellMargin: { start: { v: 3 }, end: { v: 4 }, top: { v: 5 }, bottom: { v: 6 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 40 } } }],
                    tableRows: [{
                        tableCells: [{ textDirection: 'tbRlV' }],
                        trHeight: { val: { v: 120 }, hRule: TableRowHeightRule.EXACT },
                    }],
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 300, height: 400 },
                marginLeft: 20,
                marginRight: 20,
                marginTop: 20,
                marginBottom: 20,
            },
        });
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), localeService);
        skeleton.calculate();
        const page = skeleton.getSkeletonData()!.pages[0];
        const table = [...page.skeTables.values()][0];
        const cell = table.rows[0].cells[0];
        expect(cell).toMatchObject({ pageWidth: 40, pageHeight: 120, cellTextDirection: 'tbRlV', marginLeft: 5, marginTop: 4 });
        const lines = cell.sections[0].columns[0].lines;
        expect(lines).toHaveLength(1);
        const line = lines[0];
        const divide = line.divides[0];
        const glyphs = divide.glyphGroup.filter((glyph) => glyph.content && text.includes(glyph.content));
        expect(glyphs.map((glyph) => glyph.content).join('')).toBe(text);
        const originX = page.marginLeft + table.left + cell.left;
        const originY = page.marginTop + table.top + table.rows[0].top;
        for (const glyph of glyphs) {
            const logicalX = cell.marginLeft + cell.sections[0].columns[0].left + divide.left + divide.paddingLeft + glyph.left + glyph.width / 2;
            const logicalY = cell.marginTop + cell.sections[0].top + line.top + line.lineHeight / 2;
            const hit = skeleton.findNodeByCoord(new Vector2(originX + cell.pageWidth - logicalY, originY + logicalX), PageLayoutType.VERTICAL, 0, 0);
            expect(hit?.node).toBe(glyph);
        }
        expect(model.getBody()!.dataStream).toBe(dataStream);
        expectIncrementalSkeletonToEqualSynchronous(model.getSnapshot(), localeService);
        skeleton.dispose();
        univer.dispose();
        measureSpy.mockRestore();
    });

    it.each([false, true])('preserves editable character indexes after a leading cached break (table: %s)', (inTable) => {
        const T = DataStreamTreeTokenType;
        const caption = `${T.PAGE_BREAK}图40：标题${T.PARAGRAPH}`;
        const table = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${caption}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `Intro${T.PARAGRAPH}${inTable ? `${table}${T.PARAGRAPH}` : caption}${T.SECTION_BREAK}`;
        const tableStart = dataStream.indexOf(T.TABLE_START);
        const model = new DocumentDataModel({
            id: 'cached-break-caret',
            body: {
                dataStream,
                renderedPageBreaks: [dataStream.indexOf(T.PAGE_BREAK)],
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH ? [{ startIndex, paragraphId: `p-${startIndex}` }] : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK ? [{ startIndex, sectionId: `s-${startIndex}` }] : []),
                tables: inTable ? [{ tableId: 'caption', startIndex: tableStart, endIndex: tableStart + table.length }] : [],
            },
            tableSource: inTable
                ? {
                    caption: {
                        tableId: 'caption',
                        align: TableAlignmentType.START,
                        indent: { v: 0 },
                        textWrap: TableTextWrapType.NONE,
                        position: {
                            positionH: { relativeFrom: ObjectRelativeFromH.PAGE },
                            positionV: { relativeFrom: ObjectRelativeFromV.PAGE },
                        },
                        dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                        size: { type: TableSizeType.SPECIFIED, width: { v: 280 } },
                        tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 280 } } }],
                        tableRows: [{ tableCells: [{}], trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO } }],
                    },
                }
                : {},
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginLeft: 20,
                marginRight: 20,
                marginTop: 20,
                marginBottom: 20,
            },
        });
        const univer = new Univer();
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(model), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            for (const text of ['图', '4', '0', '：', '标', '题']) {
                const index = dataStream.indexOf(text);
                const glyph = skeleton.findNodeByCharIndex(index)!;
                expect(glyph?.content).toBe(text);
                const position = skeleton.findPositionByGlyph(glyph, -1)!;
                expect(skeleton.findCharIndexByPosition({ ...position, isBack: true })).toBe(index);
            }
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it('keeps a fitting traditional table cell together despite cached pagination metadata', () => {
        const measureSpy = mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const cell = `Before${T.PARAGRAPH}${T.PAGE_BREAK}After${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const table = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${cell}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${table}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const documentModel = new DocumentDataModel({
            id: 'rendered-page-break-in-table-cell',
            body: {
                dataStream,
                renderedPageBreaks: [dataStream.indexOf(T.PAGE_BREAK)],
                paragraphs: [
                    { startIndex: dataStream.indexOf(T.PARAGRAPH), paragraphId: 'before' },
                    { startIndex: dataStream.indexOf(T.PARAGRAPH, dataStream.indexOf(T.PAGE_BREAK)), paragraphId: 'after' },
                ],
                tables: [{ tableId: 'table', startIndex: 0, endIndex: table.length }],
                sectionBreaks: [
                    { sectionId: 'cell', startIndex: dataStream.indexOf(T.SECTION_BREAK) },
                    { sectionId: 'body', startIndex: dataStream.length - 1 },
                ],
            },
            tableSource: {
                table: {
                    tableId: 'table',
                    align: 0,
                    indent: { v: 0 },
                    textWrap: 0,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 280 } },
                    tableRows: [{
                        tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 280 } } }],
                        trHeight: { val: { v: 0 }, hRule: 0 },
                    }],
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 280 } } }],
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 200 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        const pages = skeleton.getSkeletonData()?.pages ?? [];
        expect(pages).toHaveLength(1);
        expect(pages.every((page) => [...page.skeTables.keys()].some((tableId) => tableId.startsWith('table')))).toBe(true);
        expectIncrementalSkeletonToEqualSynchronous(documentModel.getSnapshot(), localeService);

        skeleton.dispose();
        univer.dispose();
        measureSpy.mockRestore();
    });

    it.each([false, true])('naturally paginates an overflowing cell with or without cached markers: %s', (cached) => {
        const measureSpy = mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const before = 'Before '.repeat(100);
        const cell = `${before}${T.PARAGRAPH}${cached ? T.PAGE_BREAK : ''}After${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const table = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${cell}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${table}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const documentModel = new DocumentDataModel({
            id: 'natural-overflow-before-rendered-table-break',
            body: {
                dataStream,
                renderedPageBreaks: cached ? [dataStream.indexOf(T.PAGE_BREAK)] : [],
                paragraphs: [
                    { startIndex: dataStream.indexOf(T.PARAGRAPH), paragraphId: 'before' },
                    { startIndex: dataStream.indexOf(T.PARAGRAPH, dataStream.indexOf('After')), paragraphId: 'after' },
                ],
                tables: [{ tableId: 'table', startIndex: 0, endIndex: table.length }],
                sectionBreaks: [
                    { sectionId: 'cell', startIndex: dataStream.indexOf(T.SECTION_BREAK) },
                    { sectionId: 'body', startIndex: dataStream.length - 1 },
                ],
            },
            tableSource: {
                table: {
                    tableId: 'table',
                    align: 0,
                    indent: { v: 0 },
                    textWrap: 0,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 280 } },
                    tableRows: [{
                        tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 280 } } }],
                        trHeight: { val: { v: 0 }, hRule: 0 },
                    }],
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 280 } } }],
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 200 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        const pages = skeleton.getSkeletonData()?.pages ?? [];
        expect(pages).toHaveLength(2);
        expect(pages.every((page) => [...page.skeTables.keys()].some((tableId) => tableId.startsWith('table')))).toBe(true);
        const incremental = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel(structuredClone(documentModel.getSnapshot()))),
            localeService
        );
        completeIncrementalLayout(incremental);
        const actual = incremental.getSkeletonData()!;
        const expected = skeleton.getSkeletonData()!;
        expect(normalizeSkeleton({ ...actual, drawingAnchor: undefined }))
            .toEqual(normalizeSkeleton({ ...expected, drawingAnchor: undefined }));
        expect([...actual.drawingAnchor!.keys()]).toEqual([...expected.drawingAnchor!.keys()]);
        for (const [segmentId, anchors] of expected.drawingAnchor!) {
            const actualAnchors = actual.drawingAnchor!.get(segmentId)!;
            expect([...actualAnchors.keys()]).toEqual([...anchors.keys()]);
            for (const [index, anchor] of anchors) {
                const actualAnchor = actualAnchors.get(index)!;
                expect({ ...actualAnchor, elements: [] }).toEqual({ ...anchor, elements: [] });
                // Measurement retains provisional line references that are not published by the worker.
                // Final text and geometry are compared through the page tree above, not this scratch array.
                expect(actualAnchor.elements.length).toBeGreaterThan(0);
            }
        }
        incremental.dispose();

        skeleton.dispose();
        univer.dispose();
        measureSpy.mockRestore();
    });

    it('keeps the document-grid line height inside a traditional table cell', () => {
        const measureSpy = mockCanvasTextMetrics(12);
        const T = DataStreamTreeTokenType;
        const qualifyingCell = `${'一'.repeat(30)}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const compactCell = `${'二'.repeat(30)}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const firstRow = `${T.TABLE_ROW_START}${T.TABLE_CELL_START}${qualifyingCell}${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
        const secondRow = `${T.TABLE_ROW_START}${T.TABLE_CELL_START}${compactCell}${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
        const table = `${T.TABLE_START}${firstRow}${secondRow}${T.TABLE_END}`;
        const bodyText = '一'.repeat(100);
        const dataStream = `${table}${bodyText}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const firstParagraph = dataStream.indexOf(T.PARAGRAPH);
        const secondParagraph = dataStream.indexOf(T.PARAGRAPH, firstParagraph + 1);
        const bodyParagraph = table.length + bodyText.length;
        const documentModel = new DocumentDataModel({
            id: 'table-cell-document-grid',
            body: {
                dataStream,
                paragraphs: [firstParagraph, secondParagraph, bodyParagraph].map((startIndex, index) => ({
                    startIndex,
                    paragraphId: `cell-paragraph-${index}`,
                    paragraphStyle: {
                        lineSpacing: 1.5,
                        spacingRule: SpacingRule.AUTO,
                        ...(index === 1 ? {} : { spaceBelow: { v: 10.666666666666666 } }),
                        ...(index === 2 ? { snapToGrid: BooleanNumber.FALSE } : {}),
                    },
                })),
                tables: [{ tableId: 'table', startIndex: 0, endIndex: table.length }],
                sectionBreaks: [
                    {
                        sectionId: 'qualifying-cell-section',
                        startIndex: table.indexOf(T.SECTION_BREAK),
                        linePitch: 20.8,
                        gridType: GridType.LINES,
                    },
                    {
                        sectionId: 'compact-cell-section',
                        startIndex: table.indexOf(T.SECTION_BREAK, table.indexOf(T.SECTION_BREAK) + 1),
                        linePitch: 20.8,
                        gridType: GridType.LINES,
                    },
                    {
                        sectionId: 'body-section',
                        startIndex: dataStream.length - 1,
                        linePitch: 20.8,
                        gridType: GridType.LINES,
                    },
                ],
            },
            tableSource: {
                table: {
                    tableId: 'table',
                    align: 0,
                    indent: { v: 0 },
                    textWrap: 0,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
                    tableRows: [
                        {
                            tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
                            trHeight: { val: { v: 0 }, hRule: 0 },
                        },
                        {
                            tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
                            trHeight: { val: { v: 0 }, hRule: 0 },
                        },
                    ],
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
                adjustLineHeightInTable: BooleanNumber.TRUE,
                textStyle: { fs: 12 },
            },
        });
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        const rows = skeleton.getSkeletonData()?.pages[0]?.skeTables.get('table')?.rows ?? [];
        const qualifyingLines = rows[0]?.cells[0]?.sections[0]?.columns[0]?.lines ?? [];
        expect(qualifyingLines.map(({ paragraphIndex, top, lineHeight, spaceBelowApply }) => ({ paragraphIndex, top, lineHeight, spaceBelowApply }))).toEqual([
            { paragraphIndex: firstParagraph, top: 0, lineHeight: 41.6, spaceBelowApply: 10.666666666666666 },
            { paragraphIndex: firstParagraph, top: 41.6, lineHeight: 41.6, spaceBelowApply: 10.666666666666666 },
        ]);
        expect(rows[0]?.height).toBeCloseTo(103.86666666666666);
        const compactLines = rows[1]?.cells[0]?.sections[0]?.columns[0]?.lines ?? [];
        expect(compactLines.map(({ paragraphIndex, top, lineHeight, spaceBelowApply }) => ({ paragraphIndex, top, lineHeight, spaceBelowApply }))).toEqual([
            { paragraphIndex: secondParagraph, top: 0, lineHeight: 31.200000000000003, spaceBelowApply: 0 },
            { paragraphIndex: secondParagraph, top: 31.200000000000003, lineHeight: 31.200000000000003, spaceBelowApply: 0 },
        ]);
        expect(rows[1]?.height).toBeCloseTo(72.4);
        const bodyLines = skeleton
            .getSkeletonData()
            ?.pages[0]
            ?.sections[0]
            ?.columns[0]
            ?.lines
            .filter(({ paragraphIndex }) => paragraphIndex === bodyParagraph) ?? [];
        expect(bodyLines.map(({ lineHeight }) => lineHeight)).toEqual([
            15,
            15,
            15,
        ]);

        const originalSnapshot = structuredClone(documentModel.getSnapshot());
        const nextSnapshot = structuredClone(originalSnapshot);
        nextSnapshot.body!.paragraphs![0].paragraphStyle!.snapToGrid = BooleanNumber.FALSE;
        skeleton.getViewModel().reset(new DocumentDataModel(nextSnapshot));
        skeleton.calculate();
        const changedRows = skeleton.getSkeletonData()!.pages[0].skeTables.get('table')!.rows;
        expect(changedRows[0].height).toBeLessThan(rows[0].height);
        expect(changedRows[1].height).toBeCloseTo(rows[1].height);
        skeleton.getViewModel().reset(new DocumentDataModel(originalSnapshot));
        skeleton.calculate();
        expect(skeleton.getSkeletonData()!.pages[0].skeTables.get('table')!.rows[0].height).toBeCloseTo(rows[0].height);

        const widerGrid = structuredClone(originalSnapshot);
        widerGrid.body!.sectionBreaks!.forEach((section) => {
            section.linePitch = 31.2;
        });
        const widerSkeleton = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(widerGrid)), localeService);
        widerSkeleton.calculate();
        const widerRowHeights = widerSkeleton.getSkeletonData()!.pages[0].skeTables.get('table')!.rows.map((row) => row.height);
        expect(widerRowHeights[0]).not.toBeCloseTo(rows[0].height);

        const combined = structuredClone(originalSnapshot);
        const firstBody = originalSnapshot.body!;
        const secondBody = widerGrid.body!;
        const offset = firstBody.dataStream.length;
        combined.body = {
            ...firstBody,
            dataStream: firstBody.dataStream + secondBody.dataStream,
            paragraphs: [
                ...firstBody.paragraphs!,
                ...secondBody.paragraphs!.map((paragraph) => ({ ...paragraph, startIndex: paragraph.startIndex + offset })),
            ],
            sectionBreaks: [
                ...firstBody.sectionBreaks!,
                ...secondBody.sectionBreaks!.map((section) => ({ ...section, startIndex: section.startIndex + offset, sectionId: `${section.sectionId}-second` })),
            ],
            tables: [...firstBody.tables!, { tableId: 'table-second', startIndex: offset, endIndex: offset + table.length }],
        };
        combined.tableSource!['table-second'] = { ...combined.tableSource!.table, tableId: 'table-second' };
        const combinedSkeleton = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(combined)), localeService);
        combinedSkeleton.calculate();
        const combinedPages = combinedSkeleton.getSkeletonData()!.pages;
        const secondTable = combinedPages.flatMap((page) => [...page.skeTables.values()]).find((item) => item.tableSource.tableId === 'table-second')!;
        expect(secondTable.rows.map((row) => row.height)).toEqual(widerRowHeights);
        combinedSkeleton.dispose();
        widerSkeleton.dispose();

        skeleton.dispose();
        univer.dispose();
        measureSpy.mockRestore();
    });

    it('reuses an empty page created by a manual break for the following NEXT_PAGE section', () => {
        const first = `First${DataStreamTreeTokenType.PAGE_BREAK}${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'page-break-before-next-page-section',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.NEXT_PAGE,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        expect(skeleton.getSkeletonData()?.pages.map(({ pageNumber }) => pageNumber)).toEqual([1, 2]);

        skeleton.dispose();
        univer.dispose();
    });

    it('reuses a marker-only overflow page for the following NEXT_PAGE section', () => {
        const paragraph = DataStreamTreeTokenType.PARAGRAPH;
        const section = DataStreamTreeTokenType.SECTION_BREAK;
        const first = `First${paragraph}Second${paragraph}${section}`;
        const second = `Next${paragraph}${section}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'next-page-after-marker-overflow',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: 'First'.length, paragraphId: 'first-paragraph' },
                    { startIndex: `First${paragraph}Second`.length, paragraphId: 'second-paragraph' },
                    { startIndex: first.length + 'Next'.length, paragraphId: 'next-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.NEXT_PAGE,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 76 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        expect(skeleton.getSkeletonData()?.pages.map(({ pageNumber }) => pageNumber)).toEqual([1, 2]);

        skeleton.dispose();
        univer.dispose();
    });

    it('DOCX golden e2e starts a NEXT_COLUMN section in the next available column', () => {
        const first = `First${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const columns = [
            { width: 130, paddingEnd: 20 },
            { width: 130, paddingEnd: 0 },
        ];
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'next-column-sections',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1, columnProperties: columns },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.NEXT_COLUMN,
                        columnProperties: columns,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        const pages = skeleton.getSkeletonData()?.pages ?? [];
        expect(pages).toHaveLength(1);
        expect(pages[0].sections).toHaveLength(2);
        expect(pages[0].sections[1].columns[0].isFull).toBe(true);
        expect(pages[0].sections[1].columns[1].lines.length).toBeGreaterThan(0);

        skeleton.dispose();
        univer.dispose();
    });

    it('keeps NEXT_COLUMN below the top of a preceding continuous section', () => {
        const first = `First${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const third = `Third${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const columns = [
            { width: 130, paddingEnd: 20 },
            { width: 130, paddingEnd: 0 },
        ];
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'continuous-next-column-sections',
            body: {
                dataStream: `${first}${second}${third}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                    { startIndex: first.length + second.length + third.length - 2, paragraphId: 'third-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1, columnProperties: columns },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.CONTINUOUS,
                        columnProperties: columns,
                    },
                    {
                        sectionId: 'third-section',
                        startIndex: first.length + second.length + third.length - 1,
                        sectionType: SectionType.NEXT_COLUMN,
                        columnProperties: columns,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        const sections = skeleton.getSkeletonData()?.pages[0].sections ?? [];
        expect(sections).toHaveLength(3);
        expect(sections[2].top).toBe(sections[1].top);
        expect(sections[2].columns[0].isFull).toBe(true);
        expect(sections[2].columns[1].lines.length).toBeGreaterThan(0);

        skeleton.dispose();
        univer.dispose();
    });

    it('DOCX golden e2e moves NEXT_COLUMN to the next page when no column remains', () => {
        const first = `First${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'next-column-overflow',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.NEXT_COLUMN,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        expect(skeleton.getSkeletonData()?.pages.map(({ pageNumber }) => pageNumber)).toEqual([1, 2]);

        skeleton.dispose();
        univer.dispose();
    });

    it('DOCX golden e2e does not create a blank page for a rendered page break immediately after a section break', () => {
        const first = `Landscape content${DataStreamTreeTokenType.PARAGRAPH.repeat(3)}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `${DataStreamTreeTokenType.PAGE_BREAK}Portrait content${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'rendered-page-break-after-section-break',
            body: {
                dataStream: `${first}${second}`,
                renderedPageBreaks: [first.length],
                paragraphs: [
                    { startIndex: 'Landscape content'.length, paragraphId: 'landscape-content' },
                    { startIndex: 'Landscape content'.length + 1, paragraphId: 'landscape-empty-1' },
                    { startIndex: 'Landscape content'.length + 2, paragraphId: 'landscape-empty-2' },
                    {
                        startIndex: first.length + 'Portrait content'.length + 1,
                        paragraphId: 'portrait-content',
                    },
                ],
                sectionBreaks: [
                    {
                        sectionId: 'landscape-section',
                        startIndex: first.length - 1,
                        pageSize: { width: 400, height: 240 },
                    },
                    {
                        sectionId: 'portrait-section',
                        startIndex: first.length + second.length - 1,
                        pageSize: { width: 240, height: 400 },
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 240, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        expect(skeleton.getSkeletonData()?.pages.map((page) => ({
            pageNumber: page.pageNumber,
            pageSize: [page.pageWidth, page.pageHeight],
            lineText: page.sections.flatMap((section) =>
                section.columns.flatMap((column) =>
                    column.lines.flatMap((line) =>
                        line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content))
                    )
                )
            ).join('').replace(/[\r\n\f]/g, ''),
        }))).toMatchInlineSnapshot(`
          [
            {
              "lineText": "Landscape content",
              "pageNumber": 1,
              "pageSize": [
                400,
                240,
              ],
            },
            {
              "lineText": "Portrait content",
              "pageNumber": 2,
              "pageSize": [
                240,
                400,
              ],
            },
          ]
        `);

        skeleton.dispose();
        univer.dispose();
    });

    it('does not wrap traditional text only because of the invisible paragraph mark', () => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text: string) => ({
            width: text === DataStreamTreeTokenType.PARAGRAPH ? 4 : text.length * 8.833333333333334,
            fontBoundingBoxAscent: 8,
            fontBoundingBoxDescent: 2,
        }) as any);
        const text = 'Click/tap';
        const dataStream = `${text}${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'traditional-invisible-paragraph-mark-width',
            body: {
                dataStream,
                paragraphs: [{ startIndex: text.length, paragraphId: 'click-tap' }],
                sectionBreaks: [{ sectionId: 'body', startIndex: dataStream.length - 1 }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 100, height: 120 },
                marginTop: 10,
                marginBottom: 10,
                marginLeft: 10,
                marginRight: 10,
                paragraphLineGapDefault: 0,
                textStyle: { ff: 'Arial', fs: 11 },
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        const lines = skeleton.getSkeletonData()?.pages[0]?.sections[0]?.columns[0]?.lines ?? [];
        expect(lines.map((line) => ({
            text: line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)).join('').replace(/\r/g, ''),
            paragraphMarks: line.divides
                .flatMap((divide) => divide.glyphGroup)
                .filter((glyph) => glyph.streamType === DataStreamTreeTokenType.PARAGRAPH)
                .length,
        }))).toMatchInlineSnapshot(`
          [
            {
              "paragraphMarks": 1,
              "text": "Click/tap",
            },
          ]
        `);

        skeleton.dispose();
        univer.dispose();
        measureSpy.mockRestore();
    });

    it('DOCX golden e2e adds one skeleton-only filler page for an ODD_PAGE section', () => {
        const first = `First${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'odd-page-section',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.ODD_PAGE,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        const pages = skeleton.getSkeletonData()?.pages ?? [];
        expect(pages.map(({ pageNumber }) => pageNumber)).toEqual([1, 2, 3]);
        expect(pages[1].sections.every((section) => section.columns.every((column) => column.lines.length === 0))).toBe(true);
        expect(pages[2].sections.some((section) => section.columns.some((column) => column.lines.length > 0))).toBe(true);

        skeleton.dispose();
        univer.dispose();
    });

    it('DOCX golden e2e adds one skeleton-only filler page for an EVEN_PAGE section', () => {
        const first = `First${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'even-page-section',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.EVEN_PAGE,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageNumberStart: 2,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        const pages = skeleton.getSkeletonData()?.pages ?? [];
        expect(pages.map(({ pageNumber }) => pageNumber)).toEqual([2, 3, 4]);
        expect(pages[1].sections.every((section) => section.columns.every((column) => column.lines.length === 0))).toBe(true);
        expect(pages[2].sections.some((section) => section.columns.some((column) => column.lines.length > 0))).toBe(true);

        skeleton.dispose();
        univer.dispose();
    });

    it('treats an unspecified Section Type as NEXT_PAGE without changing the snapshot value', () => {
        const first = `First${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'unspecified-section',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.SECTION_TYPE_UNSPECIFIED,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        expect(skeleton.getSkeletonData()?.pages.map(({ pageNumber }) => pageNumber)).toEqual([1, 2]);
        expect(documentModel.getBody()?.sectionBreaks?.[1].sectionType).toBe(SectionType.SECTION_TYPE_UNSPECIFIED);

        skeleton.dispose();
        univer.dispose();
    });

    it.each([1, 7])('restarts page numbering from an explicit section pageNumberStart of %i', (pageNumberStart) => {
        const first = `First${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'section-page-number-start',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.NEXT_PAGE,
                        pageNumberStart,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        expect(skeleton.getSkeletonData()?.pages.map(({ pageNumber }) => pageNumber)).toEqual([1, pageNumberStart]);

        skeleton.dispose();
        univer.dispose();
    });

    it('keeps a continuous section on the current page when only its margins change', () => {
        const first = `First${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'continuous-margin-change',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.CONTINUOUS,
                        marginTop: 30,
                        marginBottom: 30,
                        marginLeft: 30,
                        marginRight: 30,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        const pages = skeleton.getSkeletonData()?.pages ?? [];
        expect(pages).toHaveLength(1);
        expect(pages[0].sections).toHaveLength(2);

        skeleton.dispose();
        univer.dispose();
    });

    it('moves a continuous section when its first line does not fit the current page', () => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text: string) => ({
            width: text.length * 8,
            fontBoundingBoxAscent: 8,
            fontBoundingBoxDescent: 2,
        }) as any);
        const first = `First${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'continuous-section-first-line-overflow',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    {
                        startIndex: first.length - 2,
                        paragraphId: 'first-paragraph',
                        paragraphStyle: { lineSpacing: 50, spacingRule: SpacingRule.EXACT },
                    },
                    {
                        startIndex: first.length + second.length - 2,
                        paragraphId: 'second-paragraph',
                        paragraphStyle: { lineSpacing: 50, spacingRule: SpacingRule.EXACT },
                    },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.CONTINUOUS,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 100 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        expect(skeleton.getSkeletonData()?.pages.map((page) => ({
            pageNumber: page.pageNumber,
            sectionTops: page.sections.map((section) => section.top),
            paragraphIndexes: page.sections.flatMap((section) =>
                section.columns.flatMap((column) => column.lines.map((line) => line.paragraphIndex))
            ),
        }))).toEqual([
            { pageNumber: 1, sectionTops: [0, 50], paragraphIndexes: [first.length - 2] },
            { pageNumber: 2, sectionTops: [0], paragraphIndexes: [first.length + second.length - 2] },
        ]);

        skeleton.dispose();
        univer.dispose();
        measureSpy.mockRestore();
    });

    it('balances the final page of a multi-column section before a continuous section', () => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text: string) => ({
            width: text.length * 8,
            fontBoundingBoxAscent: 8,
            fontBoundingBoxDescent: 2,
        }) as any);
        const paragraphToken = DataStreamTreeTokenType.PARAGRAPH;
        const sectionToken = DataStreamTreeTokenType.SECTION_BREAK;
        const firstParagraphs = [
            'Alpha paragraph wraps across the column.',
            'Beta paragraph wraps across the column.',
            'Gamma paragraph wraps across the column.',
            'Delta paragraph wraps across the column.',
        ];
        let first = '';
        const paragraphs = firstParagraphs.map((text, index) => {
            first += `${text}${paragraphToken}`;
            return { startIndex: first.length - 1, paragraphId: `column-paragraph-${index}` };
        });
        first += sectionToken;
        const second = `Following section${paragraphToken}${sectionToken}`;
        paragraphs.push({
            startIndex: first.length + 'Following section'.length,
            paragraphId: 'following-section-paragraph',
        });
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'balanced-continuous-columns',
            body: {
                dataStream: `${first}${second}`,
                paragraphs,
                sectionBreaks: [
                    {
                        sectionId: 'column-section',
                        startIndex: first.length - 1,
                        columnProperties: [
                            { width: 130, paddingEnd: 20 },
                            { width: 130, paddingEnd: 0 },
                        ],
                    },
                    {
                        sectionId: 'following-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.CONTINUOUS,
                        columnProperties: [{ width: 280, paddingEnd: 0 }],
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 500 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        const pages = skeleton.getSkeletonData()?.pages ?? [];
        const [columnSection, followingSection] = pages[0].sections;
        expect(pages).toHaveLength(1);
        expect(columnSection.columns.every((column) => column.lines.length > 0)).toBe(true);
        expect(Math.abs((columnSection.columns[0].height ?? 0) - (columnSection.columns[1].height ?? 0)))
            .toBeLessThanOrEqual(Math.max(...columnSection.columns.flatMap((column) => column.lines.map((line) => line.lineHeight))));
        expect(followingSection.top).toBe(columnSection.top + columnSection.height);

        skeleton.dispose();
        univer.dispose();
        measureSpy.mockRestore();
    });

    it('keeps column flow when a continuous section has unchanged column geometry', () => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text: string) => ({
            width: text.length * 8,
            fontBoundingBoxAscent: 8,
            fontBoundingBoxDescent: 2,
        }) as any);
        const paragraphToken = DataStreamTreeTokenType.PARAGRAPH;
        const sectionToken = DataStreamTreeTokenType.SECTION_BREAK;
        const columns = [
            { width: 130, paddingEnd: 20 },
            { width: 130, paddingEnd: 0 },
        ];
        const first = `Alpha paragraph wraps across the column.${paragraphToken}${sectionToken}`;
        const second = `Following section${paragraphToken}${sectionToken}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'continuous-unchanged-columns',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'column-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'following-section-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'column-section', startIndex: first.length - 1, columnProperties: columns },
                    {
                        sectionId: 'following-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.CONTINUOUS,
                        columnProperties: columns,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 500 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        const pages = skeleton.getSkeletonData()?.pages ?? [];
        const [columnSection] = pages[0].sections;
        expect(pages).toHaveLength(1);
        expect(columnSection.columns[0].lines.length).toBeGreaterThan(0);
        expect(columnSection.columns[1].lines).toHaveLength(0);

        skeleton.dispose();
        univer.dispose();
        measureSpy.mockRestore();
    });

    it('starts a continuous section on the next page when the current page is full', () => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text: string) => ({
            width: text.length * 8,
            fontBoundingBoxAscent: 8,
            fontBoundingBoxDescent: 2,
        }) as any);
        const paragraphToken = DataStreamTreeTokenType.PARAGRAPH;
        const sectionToken = DataStreamTreeTokenType.SECTION_BREAK;
        const texts = ['First', 'Second', 'Third'];
        let first = '';
        const paragraphs: IParagraph[] = texts.map((text, index) => {
            first += `${text}${paragraphToken}`;
            return {
                startIndex: first.length - 1,
                paragraphId: `full-page-paragraph-${index}`,
                paragraphStyle: { lineSpacing: 20, spacingRule: SpacingRule.EXACT },
            };
        });
        first += sectionToken;
        const second = `Following section${paragraphToken}${sectionToken}`;
        paragraphs.push({
            startIndex: first.length + second.length - 2,
            paragraphId: 'following-section-paragraph',
        });
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'continuous-after-full-page',
            body: {
                dataStream: `${first}${second}`,
                paragraphs,
                sectionBreaks: [
                    { sectionId: 'full-page-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'following-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.CONTINUOUS,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 100 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        const pages = skeleton.getSkeletonData()?.pages ?? [];
        expect(pages).toHaveLength(2);
        expect(pages[0].height).toBe(60);
        expect(pages[1].sections[0].top).toBe(0);

        skeleton.dispose();
        univer.dispose();
        measureSpy.mockRestore();
    });

    it('starts a continuous section on a new page when its physical page changes', () => {
        const first = `First${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = new DocumentDataModel({
            id: 'continuous-geometry-change',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.CONTINUOUS,
                        pageSize: { width: 400, height: 320 },
                        pageOrient: PageOrientType.LANDSCAPE,
                        marginLeft: 30,
                        marginRight: 30,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        skeleton.calculate();

        const pages = skeleton.getSkeletonData()?.pages ?? [];
        expect(pages.map(({ pageWidth, pageHeight }) => [pageWidth, pageHeight])).toEqual([
            [320, 400],
            [400, 320],
        ]);
        expect(pages[1].pageOrient).toBe(PageOrientType.LANDSCAPE);
        expect(pages[1].marginLeft).toBe(30);

        skeleton.dispose();
        univer.dispose();
    });

    it('DOCX golden e2e lays out a traditional form document with header footer and long fields', () => {
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const lines = [
            'FORM AUTHORIZATION',
            '',
            'Customer __________________________________',
            'Identifier __________________________________',
            'Agent',
            'Name __________________________________',
            'Identifier __________________________________',
            'Permissions',
            'review account history and invoices in the customer portal',
            'create and close agreements',
            'other',
            'Valid until ________________________________',
            'Signatures',
            '________________________________ (identifier __________-______)',
            '________________________________ (identifier __________-______)',
            '________________________________ (identifier __________-______)',
            '________________________________ (identifier __________-______)',
        ];
        const dataStream = `${lines.join('\r')}\r\n`;
        const paragraphs = Array.from(dataStream.matchAll(/\r/g)).map((match) => ({
            startIndex: match.index!,
            paragraphId: `p-${match.index}`,
            paragraphStyle: {
                spaceBelow: { v: 8 },
            },
        }));
        const documentModel = new DocumentDataModel({
            id: 'docx-form-doc',
            body: {
                dataStream,
                textRuns: [
                    {
                        st: 0,
                        ed: dataStream.length - 2,
                        ts: {},
                    },
                ],
                paragraphs,
                sectionBreaks: [
                    {
                        sectionId: 'section_fixture_302',
                        startIndex: dataStream.length - 1,
                        pageSize: {
                            width: 793.7333333333332,
                            height: 1122.5333333333333,
                        },
                        marginTop: 37.8,
                        marginBottom: 61.6,
                        marginLeft: 86.93333333333334,
                        marginRight: 98.26666666666667,
                        marginHeader: 37.8,
                        marginFooter: 0,
                        linePitch: 24,
                        defaultHeaderId: 'header',
                        defaultFooterId: 'footer',
                    },
                ],
            },
            headers: {
                header: {
                    headerId: 'header',
                    body: {
                        dataStream: '\x1A\x1B\x1C\b\r\n\x1D\x1C\r\n\x1D\x1C\r\n\x1D\x0E\x0F\r\r\n',
                        paragraphs: [
                            {
                                startIndex: 4,
                                paragraphId: 'header-p-1',
                            },
                            {
                                startIndex: 8,
                                paragraphId: 'header-p-2',
                            },
                            {
                                startIndex: 12,
                                paragraphId: 'header-p-3',
                            },
                            {
                                startIndex: 18,
                                paragraphId: 'header-p-4',
                            },
                            {
                                startIndex: 19,
                                paragraphId: 'header-p-5',
                            },
                        ],
                        sectionBreaks: [
                            {
                                sectionId: 'section_fixture_303',
                                startIndex: 5,
                            },
                            {
                                sectionId: 'section_fixture_304',
                                startIndex: 9,
                            },
                            {
                                sectionId: 'section_fixture_305',
                                startIndex: 13,
                            },
                            {
                                sectionId: 'section_fixture_306',
                                startIndex: 20,
                            },
                        ],
                        tables: [
                            {
                                startIndex: 0,
                                endIndex: 16,
                                tableId: 'header-table',
                            },
                        ],
                    },
                    tableSource: {
                        'header-table': {
                            tableId: 'header-table',
                            align: 0,
                            indent: {
                                v: 0,
                            },
                            size: {
                                type: 0,
                                width: {
                                    v: 0,
                                },
                            },
                            position: {
                                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                                positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                            },
                            dist: {
                                distT: 0,
                                distB: 0,
                                distL: 0,
                                distR: 0,
                            },
                            tableRows: [
                                {
                                    tableCells: [{}, {}, {}],
                                    trHeight: {
                                        val: { v: 0 },
                                        hRule: 0,
                                    },
                                },
                            ],
                            tableColumns: [
                                { size: { type: TableSizeType.SPECIFIED, width: { v: 356.8666666666666 } } },
                                { size: { type: TableSizeType.SPECIFIED, width: { v: 264.59999999999997 } } },
                                { size: { type: TableSizeType.SPECIFIED, width: { v: 56.73333333333333 } } },
                            ],
                            textWrap: 0,
                        },
                    },
                },
            },
            footers: {
                footer: {
                    footerId: 'footer',
                    body: {
                        dataStream: '\x1A\x1B\x1CFooter company address\rFooter postal address\rFooter website\r\n\x1D\x1CFooter legal name\rBusiness id\r\n\x1D\x1CNetwork company\rBusiness id\r\n\x1D\x0E\x0F\r\r\n',
                        paragraphs: [
                            {
                                startIndex: 22,
                                paragraphId: 'footer-p-1',
                            },
                            {
                                startIndex: 44,
                                paragraphId: 'footer-p-2',
                            },
                            {
                                startIndex: 59,
                                paragraphId: 'footer-p-3',
                            },
                            {
                                startIndex: 78,
                                paragraphId: 'footer-p-4',
                            },
                            {
                                startIndex: 90,
                                paragraphId: 'footer-p-5',
                            },
                            {
                                startIndex: 107,
                                paragraphId: 'footer-p-6',
                            },
                            {
                                startIndex: 119,
                                paragraphId: 'footer-p-7',
                            },
                            {
                                startIndex: 125,
                                paragraphId: 'footer-p-8',
                            },
                        ],
                        sectionBreaks: [
                            {
                                sectionId: 'section_fixture_307',
                                startIndex: 60,
                            },
                            {
                                sectionId: 'section_fixture_308',
                                startIndex: 91,
                            },
                            {
                                sectionId: 'section_fixture_309',
                                startIndex: 120,
                            },
                            {
                                sectionId: 'section_fixture_310',
                                startIndex: 127,
                            },
                        ],
                        tables: [
                            {
                                startIndex: 0,
                                endIndex: 124,
                                tableId: 'footer-table',
                            },
                        ],
                    },
                    tableSource: {
                        'footer-table': {
                            tableId: 'footer-table',
                            align: 0,
                            indent: {
                                v: 0,
                            },
                            size: {
                                type: 0,
                                width: {
                                    v: 0,
                                },
                            },
                            position: {
                                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                                positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                            },
                            dist: {
                                distT: 0,
                                distB: 0,
                                distL: 0,
                                distR: 0,
                            },
                            tableRows: [
                                {
                                    tableCells: [{}, {}, {}],
                                    trHeight: {
                                        val: { v: 0 },
                                        hRule: 0,
                                    },
                                },
                            ],
                            tableColumns: [
                                { size: { type: TableSizeType.SPECIFIED, width: { v: 239.33333333333334 } } },
                                { size: { type: TableSizeType.SPECIFIED, width: { v: 204.86666666666667 } } },
                                { size: { type: TableSizeType.SPECIFIED, width: { v: 170.13333333333333 } } },
                            ],
                            textWrap: 0,
                        },
                    },
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
        });

        const skeleton = DocumentSkeleton.create(new DocumentViewModel(documentModel), localeService);

        expect(() => skeleton.calculate()).not.toThrow();
        expect(skeleton.getSkeletonData()?.pages.length).toBeGreaterThan(0);
        expect(skeleton.getSkeletonData()?.skeHeaders.size).toBeGreaterThan(0);
        expect(skeleton.getSkeletonData()?.skeFooters.size).toBeGreaterThan(0);

        expectIncrementalSkeletonToEqualSynchronous(documentModel.getSnapshot(), localeService);

        skeleton.dispose();
        univer.dispose();
    });

    it.each(['header', 'footer'] as const)('retains %s ownership through overlapping table position lookups', (kind) => {
        const univer = new Univer();
        const model = univer.__getInjector().createInstance(DocumentDataModel, { id: 'overlapping-story-tables', body: { dataStream: 'A\r\n' } });
        const view = univer.__getInjector().createInstance(DocumentViewModel, model);
        const skeleton = DocumentSkeleton.create(view, univer.__getInjector().get(LocaleService));
        const body = createPage(DocumentSkeletonPageType.BODY, 0);
        const stories = (['header', 'footer'] as const).map((name, index) => {
            const story = createPage(name === 'header' ? DocumentSkeletonPageType.HEADER : DocumentSkeletonPageType.FOOTER, 100);
            story.page.segmentId = `${name}-seg`;
            const cell = createPage(DocumentSkeletonPageType.CELL, 7 + index * 2, 'shared-table');
            const row = { cells: [cell.page], parent: undefined as unknown };
            const table = { tableId: 'shared-table', rows: [row], parent: story.page };
            row.parent = table;
            cell.page.parent = row;
            story.page.skeTables.set('shared-table', table);
            return { story, cell };
        });
        const data = {
            pages: [body.page],
            skeHeaders: new Map([['header-seg', new Map([[200, stories[0].story.page]])]]),
            skeFooters: new Map([['footer-seg', new Map([[200, stories[1].story.page]])]]),
        };
        Reflect.set(skeleton, '_skeletonData', data);
        body.page.parent = data;
        for (const { story } of stories) {
            story.page.parent = data;
        }
        const { cell } = stories[kind === 'header' ? 0 : 1];
        try {
            const fromGlyph = skeleton.findPositionByGlyph(cell.glyphs.glyphA, 0)!;
            const fromOffset = skeleton.findNodePositionByCharIndex(cell.page.st + 1, true, `${kind}-seg`, 0)!;
            for (const position of [fromGlyph, fromOffset]) {
                expect(position.segmentId).toBe(`${kind}-seg`);
                expect(skeleton.findGlyphByPosition({ ...position, isBack: true })).toBe(cell.glyphs.glyphA);
                expect(skeleton.findCharIndexByPosition({ ...position, isBack: true })).toBe(cell.page.st + 1);
            }
        } finally {
            skeleton.dispose();
            view.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it.each([
        { cached: '1', rendered: '103AI', width: 200 },
        { cached: '1', rendered: '103AI '.repeat(10).trim(), width: 100 },
        { cached: '', rendered: '103AI', width: 200 },
    ])('resolves the leading caret of expanded reference text ($cached, $width)', ({ cached, rendered, width }) => {
        const metrics = mockCanvasTextMetrics();
        const start = DataStreamTreeTokenType.CUSTOM_RANGE_START;
        const end = DataStreamTreeTokenType.CUSTOM_RANGE_END;
        const dataStream = `${start}${cached}${end}\r\n`;
        const univer = new Univer();
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'expanded-reference-source-boundaries',
            body: {
                dataStream,
                paragraphs: [{ startIndex: dataStream.length - 2, paragraphId: 'reference' }],
                sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'section' }],
                customRanges: [{
                    rangeId: 'reference',
                    rangeType: CustomRangeType.FIELD,
                    startIndex: 0,
                    endIndex: cached.length + 1,
                    properties: { fieldType: 'REF', instruction: 'REF target', cachedResult: cached },
                }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width, height: 2000 },
                marginTop: 10,
                marginBottom: 10,
                marginLeft: 10,
                marginRight: 10,
            },
        });
        const before = JSON.stringify(model.getSnapshot());
        const registration = registerDocumentReferenceLayoutResolver(model, {
            hasReferences: () => true,
            project: (document) => document.body!.dataStream === `${start}${rendered}${end}\r\n`
                ? undefined
                : {
                    ...document,
                    body: TextX.apply(Tools.deepClone(document.body!), new TextX()
                        .retain(1)
                        .delete(cached.length)
                        .insert(rendered.length, { dataStream: rendered })
                        .serialize()),
                },
        });
        const view = univer.__getInjector().createInstance(DocumentViewModel, model);
        const skeleton = DocumentSkeleton.create(view, univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const position = skeleton.findNodePositionByCharIndex(1, true)!;
            expect(position).toBeDefined();
            const page = skeleton.getSkeletonData()!.pages[position.page];
            const line = page.sections[position.section].columns[position.column].lines[position.line];
            expect(line.divides[position.divide].glyphGroup[position.glyph].content).toBe('1');
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            registration.dispose();
            skeleton.dispose();
            view.dispose();
            model.dispose();
            univer.dispose();
            metrics.mockRestore();
        }
    });

    it.each(['footnote', 'endnote'] as const)('preserves measured %s ranges when reference results change the layout', (kind) => {
        const metrics = mockCanvasTextMetrics();
        const univer = new Univer();
        const start = DataStreamTreeTokenType.CUSTOM_RANGE_START;
        const end = DataStreamTreeTokenType.CUSTOM_RANGE_END;
        const dataStream = `${start}1${end}\uFFFC\r\n`;
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'projected-note-formula',
            body: {
                dataStream,
                paragraphs: [{ startIndex: 4, paragraphId: 'body' }],
                sectionBreaks: [{ startIndex: 5, sectionId: 'body' }],
                customRanges: [
                    { startIndex: 0, endIndex: 2, rangeId: 'field', rangeType: CustomRangeType.FIELD, properties: { fieldType: 'REF' } },
                    { startIndex: 3, endIndex: 3, rangeId: 'note', rangeType: kind === 'footnote' ? CustomRangeType.FOOTNOTE : CustomRangeType.ENDNOTE, wholeEntity: true, properties: { noteId: 'note' } },
                ],
            },
            notes: { note: {
                noteId: 'note',
                type: kind,
                body: {
                    dataStream: 'abc\r\n',
                    paragraphs: [{ startIndex: 3, paragraphId: 'note' }],
                    sectionBreaks: [{ startIndex: 4, sectionId: 'note' }],
                    customRanges: [{ startIndex: 0, endIndex: 2, rangeId: 'formula', rangeType: CustomRangeType.CUSTOM, wholeEntity: true }],
                },
            } },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 240, height: 300 },
                marginTop: 10,
                marginBottom: 10,
                marginLeft: 10,
                marginRight: 10,
            },
        });
        const before = JSON.stringify(model.getSnapshot());
        const view = univer.__getInjector().createInstance(DocumentViewModel, model);
        const noteView = view.getNoteTreeMap().get('note')!;
        const interception = noteView.registerCustomRangeInterceptor({
            getCustomRange: (index) => {
                const range = noteView.getCustomRangeRaw(index);
                return range && { ...range, show: false, glyphAscentEm: 1, glyphDescentEm: 0.2, glyphWidthEm: 2 };
            },
            getCustomDecoration: (index) => noteView.getCustomDecorationRaw(index),
        });
        const registration = registerDocumentReferenceLayoutResolver(model, {
            hasReferences: () => true,
            project: (document) => document.body!.dataStream === `${start}12${end}\uFFFC\r\n`
                ? undefined
                : {
                    ...document,
                    body: TextX.apply(Tools.deepClone(document.body!), new TextX().retain(1).delete(1).insert(2, { dataStream: '12' }).serialize()),
                },
        });
        const skeleton = DocumentSkeleton.create(view, univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const glyphs = skeleton.getSkeletonData()!.pages.flatMap((page) => page.notes ?? []).filter((note) => note.noteId === 'note').flatMap((note) => note.page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup)))));
            expect(glyphs.find((glyph) => glyph.raw === 'abc')).toMatchObject({ content: '\u200B', count: 3, glyphType: GlyphType.PLACEHOLDER });
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            registration.dispose();
            interception.dispose();
            skeleton.dispose();
            view.dispose();
            model.dispose();
            univer.dispose();
            metrics.mockRestore();
        }
    });

    it('reuses a completed synchronous layout until it is invalidated', () => {
        const univer = new Univer();
        const model = createPresentationModel({
            id: 'completed-synchronous-layout',
            body: {
                dataStream: 'A\r\n',
                paragraphs: [{ startIndex: 1, paragraphId: 'completed-layout-paragraph' }],
                sectionBreaks: [{ startIndex: 2, sectionId: 'completed-layout-section' }],
            },
            documentStyle: { pageSize: { width: 200, height: 200 } },
        });
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, model), univer.__getInjector().get(LocaleService));
        const notifications: boolean[] = [];
        const subscription = skeleton.dirty$.subscribe(() => notifications.push(skeleton.dirty));
        try {
            skeleton.calculate();
            const complete = skeleton.getSkeletonData();
            expect(skeleton.dirty).toBe(false);
            skeleton.calculate();
            expect(skeleton.getSkeletonData()).toBe(complete);
            expect(notifications).toEqual([false]);
            skeleton.makeDirty(true);
            skeleton.calculate();
            expect(skeleton.getSkeletonData()).not.toBe(complete);
            expect(skeleton.dirty).toBe(false);
            expect(notifications).toEqual([false, false]);
        } finally {
            subscription.unsubscribe();
            skeleton.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it.each(['header', 'footer'] as const)('retains paragraph borders in %s layout publications', (storyType) => {
        const univer = new Univer();
        const border = { color: { rgb: '#000000' }, width: 2 / 3, padding: 4 / 3, dashStyle: DashStyleType.SOLID };
        const body = { dataStream: 'Header\r\n', paragraphs: [{ startIndex: 6, paragraphId: 'story', paragraphStyle: { borderBottom: border, spaceAbove: { v: 8 } } }], sectionBreaks: [{ startIndex: 7, sectionId: 'story-section' }] };
        const snapshot: IDocumentData = {
            id: 'story-paragraph-border',
            body: { dataStream: 'Body\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'body' }], sectionBreaks: [{ startIndex: 5, sectionId: 'body-section' }] },
            headers: storyType === 'header' ? { header: { headerId: 'header', body } } : {},
            footers: storyType === 'footer' ? { footer: { footerId: 'footer', body } } : {},
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 400, height: 600 },
                marginTop: 90,
                marginBottom: 90,
                marginLeft: 40,
                marginRight: 40,
                marginHeader: 30,
                marginFooter: 30,
                defaultHeaderId: storyType === 'header' ? 'header' : undefined,
                defaultFooterId: storyType === 'footer' ? 'footer' : undefined,
                textStyle: { ff: 'Times New Roman', fs: 10 },
            },
        };
        const model = univer.__getInjector().createInstance(DocumentDataModel, snapshot);
        const source = JSON.stringify(model.getSnapshot());
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, model), univer.__getInjector().get(LocaleService));
        const storyLines = () => {
            const data = skeleton.getSkeletonData()!;
            const stories = storyType === 'header' ? data.skeHeaders : data.skeFooters;
            return [...stories.get(storyType)!.values()][0].sections.flatMap((section) => section.columns.flatMap((column) => column.lines));
        };
        try {
            skeleton.calculate();
            expect(storyLines().at(-1)?.borderBottom).toEqual(border);
            completeIncrementalLayout(skeleton);
            expect(storyLines().at(-1)?.borderBottom).toEqual(border);
            expect(JSON.stringify(model.getSnapshot())).toBe(source);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each((['header', 'footer'] as const).flatMap((storyType) => [40, 80].map((marginLeft) => ({ storyType, marginLeft }))))('positions page-anchored PAGE frames without displacing following text ($storyType/$marginLeft)', ({ storyType, marginLeft }) => {
        mockCanvasTextMetrics(9, 6);
        const univer = new Univer();
        const body = {
            dataStream: '\u001F1\u001E\rHeader label\r\n',
            paragraphs: [3, 16].map((startIndex, index) => ({
                startIndex,
                paragraphId: `story-${index}`,
                paragraphStyle: {
                    spacingRule: SpacingRule.EXACT,
                    lineSpacing: 16,
                    spaceAbove: { v: 0 },
                    spaceBelow: { v: 0 },
                    ...(index === 0
                        ? { paragraphFrame: {
                            wrap: 'none',
                            horizontalAnchor: 'page',
                            verticalAnchor: 'text',
                            x: '10380',
                            yAlign: 'top',
                        } }
                        : {}),
                },
            })),
            customRanges: [{
                rangeId: 'page-number',
                rangeType: CustomRangeType.FIELD,
                startIndex: 0,
                endIndex: 2,
                properties: { fieldType: 'PAGE', instruction: ' PAGE ', cachedResult: '1' },
            }],
            sectionBreaks: [{ startIndex: 17, sectionId: 'story-section' }],
        };
        const snapshot: IDocumentData = {
            id: 'page-anchored-reference-frame',
            body: { dataStream: 'Body\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'body' }], sectionBreaks: [{ startIndex: 5, sectionId: 'body-section' }] },
            ...(storyType === 'header'
                ? { headers: { story: { headerId: 'story', body } } }
                : { footers: { story: { footerId: 'story', body } } }),
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 800, height: 600 },
                marginTop: 40,
                marginBottom: 40,
                marginLeft,
                marginRight: 40,
                marginHeader: 20,
                marginFooter: 20,
                ...(storyType === 'header' ? { defaultHeaderId: 'story' } : { defaultFooterId: 'story' }),
                textStyle: { ff: 'Arial', fs: 9 },
            },
        };
        const model = univer.__getInjector().createInstance(DocumentDataModel, snapshot);
        const original = JSON.stringify(model.getSnapshot());
        const locale = univer.__getInjector().get(LocaleService);
        locale.setLocale(LocaleType.EN_US);
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, model), locale);
        try {
            skeleton.calculate();
            const data = skeleton.getSkeletonData()!;
            const page = data.pages[0];
            const key = storyType === 'header' ? page.headerLayoutKey! : page.footerLayoutKey!;
            const story = (storyType === 'header' ? data.skeHeaders : data.skeFooters).get('story')!.get(key)!;
            const [frame, label] = story.sections[0].columns[0].lines;
            expect(label.top).toBe(0);
            expect(frame.top).toBe(label.top);
            expect(story.height).toBe(16);
            expect(frame.divides[0].left).toBeCloseTo(10380 / 15 - marginLeft, 8);
            expect(skeleton.findNodeByCharIndex(1, 'story', 0)?.content).toBe('1');
            const top = storyType === 'header' ? story.marginTop : 600 - story.height - story.marginBottom;
            const hit = skeleton.findNodeByCoord(Vector2.create(10380 / 15 + 3, top + 8), PageLayoutType.VERTICAL, 0, 0);
            expect(hit?.segmentId).toBe('story');
            expect(hit?.node.content).toBe('1');
            expect(JSON.stringify(model.getSnapshot())).toBe(original);
            const geometry = normalizeSkeleton(story);
            completeIncrementalLayout(skeleton);
            const updated = skeleton.getSkeletonData()!;
            const updatedPage = updated.pages[0];
            const updatedKey = storyType === 'header' ? updatedPage.headerLayoutKey! : updatedPage.footerLayoutKey!;
            expect(normalizeSkeleton((storyType === 'header' ? updated.skeHeaders : updated.skeFooters).get('story')!.get(updatedKey))).toEqual(geometry);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each((['header', 'footer'] as const).flatMap((storyType) => [0, 4, 8, 12, 16].flatMap((spaceBefore) => [false, true].map((prefix) => ({ storyType, spaceBefore, prefix })))))('preserves Word frame anchor spacing and later flow spacing ($storyType/$spaceBefore/$prefix)', ({ storyType, spaceBefore, prefix }) => {
        mockCanvasTextMetrics(9, 6);
        const univer = new Univer({ locale: LocaleType.EN_US });
        const text = `${(prefix ? ['1', 'Prefix', 'Label'] : ['1', 'Label']).join('\r')}\r`;
        const body = {
            dataStream: `${text}\n`,
            paragraphs: [...text.matchAll(/\r/g)].map((match, index) => ({
                startIndex: match.index!,
                paragraphId: `story-${index}`,
                paragraphStyle: {
                    spacingRule: SpacingRule.EXACT,
                    lineSpacing: 16,
                    spaceAbove: { v: match.index === text.length - 1 ? spaceBefore : 0 },
                    spaceBelow: { v: 0 },
                    ...(index === 0
                        ? { paragraphFrame: {
                            wrap: 'none',
                            horizontalAnchor: 'page',
                            verticalAnchor: 'text',
                            x: '10380',
                            yAlign: 'top',
                        } }
                        : {}),
                },
            })),
            sectionBreaks: [{ startIndex: text.length, sectionId: 'story-section' }],
        };
        const snapshot: IDocumentData = {
            id: 'frame-anchor-spacing',
            body: { dataStream: 'Body\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'body' }], sectionBreaks: [{ startIndex: 5, sectionId: 'body-section' }] },
            ...(storyType === 'header'
                ? { headers: { story: { headerId: 'story', body } } }
                : { footers: { story: { footerId: 'story', body } } }),
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 800, height: 600 },
                marginTop: 40,
                marginBottom: 40,
                marginLeft: 40,
                marginRight: 40,
                marginHeader: 20,
                marginFooter: 20,
                ...(storyType === 'header' ? { defaultHeaderId: 'story' } : { defaultFooterId: 'story' }),
                textStyle: { ff: 'Arial', fs: 9 },
            },
        };
        const model = univer.__getInjector().createInstance(DocumentDataModel, snapshot);
        const original = JSON.stringify(model.getSnapshot());
        const viewModel = univer.__getInjector().createInstance(DocumentViewModel, model);
        const skeleton = DocumentSkeleton.create(viewModel, univer.__getInjector().get(LocaleService));
        const storyGeometry = () => {
            const data = skeleton.getSkeletonData()!;
            const page = data.pages[0];
            const key = (storyType === 'header' ? page.headerLayoutKey : page.footerLayoutKey) ?? page.pageWidth;
            const story = (storyType === 'header' ? data.skeHeaders : data.skeFooters).get('story')!.get(key)!;
            return { story, lines: story.sections[0].columns[0].lines };
        };
        try {
            skeleton.calculate();
            const { story, lines } = storyGeometry();
            const label = lines[lines.length - 1];
            // Word controls consume up to 6 pt at the frame anchor, but retain later flow spacing.
            const labelTop = prefix ? 16 + spaceBefore : Math.max(0, spaceBefore - 8);
            expect(lines[0].top).toBe(0);
            expect(label.marginTop).toBe(spaceBefore);
            expect(label.top + label.marginTop).toBe(labelTop);
            expect(story.height).toBe(labelTop + 16);
            expect(JSON.stringify(model.getSnapshot())).toBe(original);
            const geometry = normalizeSkeleton(story);
            completeIncrementalLayout(skeleton);
            expect(normalizeSkeleton(storyGeometry().story)).toEqual(geometry);
        } finally {
            skeleton.dispose();
            viewModel.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it('moves a traditional body line when its text exceeds the page edge by less than two pixels', () => {
        mockCanvasTextMetrics();
        const univer = new Univer();
        const snapshot: IDocumentData = {
            id: 'word-body-edge-overflow',
            body: {
                dataStream: 'A\rB\rC\r\n',
                paragraphs: [1, 3, 5].map((startIndex) => ({ startIndex, paragraphId: `p-${startIndex}`, paragraphStyle: {
                    spacingRule: SpacingRule.AUTO,
                    lineSpacing: 1.5,
                    snapToGrid: BooleanNumber.FALSE,
                    spaceAbove: { v: 0 },
                    spaceBelow: { v: 0 },
                } })),
                sectionBreaks: [{ startIndex: 6, sectionId: 'section' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 200, height: 24.5 },
                marginTop: 0,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
                textStyle: { ff: 'Word body-edge regression', fs: 11 },
            },
        };
        const model = univer.__getInjector().createInstance(DocumentDataModel, snapshot);
        const original = JSON.stringify(model.getSnapshot());
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, model), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const { pages } = skeleton.getSkeletonData()!;
            expect(pages).toHaveLength(3);
            for (const page of pages) {
                const lines = page.sections[0].columns[0].lines;
                expect(lines).toHaveLength(1);
                expect(lines[0].top + lines[0].contentHeight).toBeLessThanOrEqual(24.5);
            }
            const expected = normalizeSkeleton(skeleton.getSkeletonData());
            completeIncrementalLayout(skeleton);
            expect(normalizeSkeleton(skeleton.getSkeletonData())).toEqual(expected);
            expect(JSON.stringify(model.getSnapshot())).toBe(original);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each([
        { relativeFrom: ObjectRelativeFromV.MARGIN, align: AlignTypeV.CENTER, vAlign: VerticalAlignmentType.CENTER },
        { relativeFrom: ObjectRelativeFromV.MARGIN, align: AlignTypeV.BOTTOM, vAlign: VerticalAlignmentType.BOTTOM },
        { relativeFrom: ObjectRelativeFromV.PAGE, align: AlignTypeV.BOTTOM, vAlign: VerticalAlignmentType.BOTTOM },
    ])('aligns floating drawings once an automatic row has a final height ($relativeFrom/$align)', ({ relativeFrom, align, vAlign }) => {
        mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const firstCell = `${T.TABLE_CELL_START}${T.CUSTOM_BLOCK}Anchor\r\n${T.TABLE_CELL_END}`;
        const secondCell = `${T.TABLE_CELL_START}One\rTwo\rThree\rFour\r\n${T.TABLE_CELL_END}`;
        const table = `${T.TABLE_START}${T.TABLE_ROW_START}${firstCell}${secondCell}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${table}\r\n`;
        const bed = createParagraphLayoutTestBed('', {
            drawings: {
                cell: {
                    ...createSkeletonDrawing('cell', 'test-doc').drawingOrigin,
                    drawingType: DrawingTypeEnum.DRAWING_SHAPE,
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    docTransform: {
                        size: { width: 24, height: 12 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom, align },
                        angle: 0,
                    },
                },
            },
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)]
                    .filter(({ index }) => index !== table.length)
                    .map(({ index }) => ({ startIndex: index, paragraphId: `p-${index}` })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map(({ index }) => ({ startIndex: index, sectionId: `s-${index}` })),
                tables: [{ tableId: 'table', startIndex: 0, endIndex: table.length }],
                customBlocks: [{ startIndex: dataStream.indexOf(T.CUSTOM_BLOCK), blockId: 'cell' }],
            },
            tableSource: {
                table: {
                    tableId: 'table',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: { positionH: { relativeFrom: ObjectRelativeFromH.COLUMN }, positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH } },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 320 } },
                    tableColumns: [0, 1].map(() => ({ size: { type: TableSizeType.SPECIFIED, width: { v: 160 } } })),
                    tableRows: [{
                        tableCells: [{ vAlign, margin: { top: { v: 4 }, bottom: { v: 6 }, start: { v: 0 }, end: { v: 0 } } }, {}],
                        trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO },
                    }],
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 600, height: 800 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = bed.injector.get(DocumentSkeleton);
        const verify = () => {
            const [page] = skeleton.getSkeletonData()!.pages;
            const cell = page.skeTables.get('table')!.rows[0].cells[0];
            const cellDrawing = cell.skeDrawings.get('cell')!;
            expect(cell.marginTop).toBeGreaterThan(cell.originMarginTop);
            const bottom = cell.pageHeight - 12;
            let expectedTop = bottom;
            if (relativeFrom === ObjectRelativeFromV.MARGIN) {
                expectedTop = align === AlignTypeV.BOTTOM
                    ? bottom - cell.originMarginBottom
                    : (bottom + cell.originMarginTop - cell.originMarginBottom) / 2;
            }
            expect(cell.marginTop + cellDrawing.aTop).toBeCloseTo(expectedTop);
        };
        skeleton.calculate();
        verify();
        skeleton.makeDirty(true);
        completeIncrementalLayout(skeleton);
        verify();
    });

    it.each([
        { align: AlignTypeV.TOP, physicalTop: 112 },
        { align: AlignTypeV.CENTER, physicalTop: 522 },
        { align: AlignTypeV.BOTTOM, physicalTop: 932 },
    ])('places header and footer drawings at the physical page margins ($align)', ({ align, physicalTop }) => {
        const measureSpy = mockCanvasTextMetrics();
        const story = (drawingId: string) => ({
            dataStream: '\bAnchor\r\n',
            paragraphs: [{ startIndex: 7, paragraphId: 'anchor' }],
            customBlocks: [{ startIndex: 0, blockId: drawingId }],
        });
        const drawing = (drawingId: string) => ({
            unitId: 'story-margin-anchor',
            subUnitId: drawingId,
            drawingId,
            drawingType: DrawingTypeEnum.DRAWING_SHAPE,
            layoutType: PositionedObjectLayoutType.WRAP_NONE,
            docTransform: {
                size: { width: 24, height: 12 },
                positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                positionV: { relativeFrom: ObjectRelativeFromV.MARGIN, align },
                angle: 0,
            },
        });
        const { injector } = createDocumentLayoutTestBed({
            id: 'story-margin-anchor',
            body: { dataStream: 'Body\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'body' }] },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 816, height: 1056 },
                marginLeft: 96,
                marginRight: 96,
                marginTop: 112,
                marginBottom: 112,
                marginHeader: 40,
                marginFooter: 48,
                defaultHeaderId: 'header',
                defaultFooterId: 'footer',
            },
            headers: { header: { headerId: 'header', body: story('header') } },
            footers: { footer: { footerId: 'footer', body: story('footer') } },
            drawings: { header: drawing('header'), footer: drawing('footer') },
        });
        const skeleton = injector.get(DocumentSkeleton);
        try {
            skeleton.calculate();
            const data = skeleton.getSkeletonData()!;
            const page = data.pages[0];
            const header = data.skeHeaders.get('header')!.get(page.headerLayoutKey ?? page.pageWidth)!;
            const footer = data.skeFooters.get('footer')!.get(page.footerLayoutKey ?? page.pageWidth)!;
            const footerOrigin = page.pageHeight - footer.height - footer.marginBottom;
            expect(header.marginTop + header.skeDrawings.get('header')!.aTop).toBeCloseTo(physicalTop);
            expect(footerOrigin + footer.skeDrawings.get('footer')!.aTop).toBeCloseTo(physicalTop);
        } finally {
            measureSpy.mockRestore();
        }
    });

    it('re-flows multi-line footer text around a bottom-margin wrapped drawing', () => {
        const measureSpy = mockCanvasTextMetrics();
        const footerStream = '\bLine1\rLine2\rLine3\rLine4\r\n';
        const { injector } = createDocumentLayoutTestBed({
            id: 'footer-wrap-margin-bottom',
            body: { dataStream: 'Body\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'body' }] },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 400, height: 300 },
                marginLeft: 40,
                marginRight: 40,
                marginTop: 50,
                marginBottom: 50,
                marginHeader: 20,
                marginFooter: 20,
                defaultFooterId: 'footer',
            },
            footers: {
                footer: {
                    footerId: 'footer',
                    body: {
                        dataStream: footerStream,
                        paragraphs: [...footerStream.matchAll(/\r/g)].map((match) => ({
                            startIndex: match.index!,
                            paragraphId: `fp-${match.index}`,
                            paragraphStyle: {
                                spacingRule: SpacingRule.EXACT,
                                lineSpacing: 16,
                                spaceAbove: { v: 0 },
                                spaceBelow: { v: 0 },
                            },
                        })),
                        customBlocks: [{ startIndex: 0, blockId: 'footer-box' }],
                    },
                },
            },
            drawings: {
                'footer-box': {
                    unitId: 'footer-wrap-margin-bottom',
                    subUnitId: 'footer-box',
                    drawingId: 'footer-box',
                    drawingType: DrawingTypeEnum.DRAWING_SHAPE,
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    distL: 0,
                    distR: 0,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        size: { width: 100, height: 40 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.MARGIN, align: AlignTypeV.BOTTOM },
                        angle: 0,
                    },
                },
            },
        });
        const skeleton = injector.get(DocumentSkeleton);
        try {
            skeleton.calculate();
            const data = skeleton.getSkeletonData()!;
            const page = data.pages[0];
            const footer = data.skeFooters.get('footer')!.get(page.footerLayoutKey ?? page.pageWidth)!;
            const drawing = footer.skeDrawings.get('footer-box')!;
            const footerOrigin = page.pageHeight - footer.height - footer.marginBottom;
            expect(footerOrigin + drawing.aTop + drawing.height).toBeCloseTo(page.pageHeight - page.originMarginBottom);

            const firstLine = footer.sections[0].columns[0].lines[0];
            const textDivide = firstLine.divides.find((divide) => divide.glyphGroup.some((glyph) => glyph.content === 'L'))!;
            expect(textDivide).toBeDefined();
            expect(textDivide.left).toBeGreaterThanOrEqual(100);
        } finally {
            measureSpy.mockRestore();
        }
    });

    it.each([
        { layoutType: PositionedObjectLayoutType.WRAP_NONE, percent: 0, spaceBelow: 12 },
        { layoutType: PositionedObjectLayoutType.WRAP_TIGHT, percent: 0, spaceBelow: 12 },
        { layoutType: PositionedObjectLayoutType.WRAP_SQUARE, percent: 0.5, spaceBelow: 12 },
        { layoutType: PositionedObjectLayoutType.WRAP_SQUARE, percent: 0.5, spaceBelow: 0 },
    ])('recomputes footer MARGIN percent=$percent using measured footer height and trailing space ($layoutType, spaceBelow=$spaceBelow)', ({ layoutType, percent, spaceBelow }) => {
        const measureSpy = mockCanvasTextMetrics();
        const storyBody = (drawingId: string) => ({
            dataStream: '\bFooter line\r\n',
            paragraphs: [{
                startIndex: 12,
                paragraphId: `p-${drawingId}`,
                paragraphStyle: {
                    spacingRule: SpacingRule.EXACT,
                    lineSpacing: 25.06,
                    spaceAbove: { v: 0 },
                    spaceBelow: { v: spaceBelow },
                },
            }],
            customBlocks: [{ startIndex: 0, blockId: drawingId }],
        });
        const pageHeight = 1122.53;
        const marginTop = 96;
        const marginBottom = 96;
        const expectedPhysicalTop = marginTop + percent * (pageHeight - marginTop - marginBottom);

        const buildDrawing = (drawingId: string, positionV: IObjectPositionV) => ({
            unitId: 'footer-percent',
            subUnitId: drawingId,
            drawingId,
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            layoutType,
            distL: 0,
            distR: 0,
            distT: 0,
            distB: 0,
            docTransform: {
                size: { width: 80, height: 40 },
                positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                positionV,
                angle: 0,
            },
        });

        const { injector } = createDocumentLayoutTestBed({
            id: 'footer-percent',
            body: { dataStream: 'Body\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'body' }] },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 794, height: pageHeight },
                marginLeft: 96,
                marginRight: 96,
                marginTop,
                marginBottom,
                marginHeader: 40,
                marginFooter: 66.13,
                defaultHeaderId: 'header',
                defaultFooterId: 'footer',
            },
            headers: { header: { headerId: 'header', body: storyBody('header-pct') } },
            footers: { footer: { footerId: 'footer', body: storyBody('footer-pct') } },
            drawings: {
                'header-pct': buildDrawing('header-pct', { relativeFrom: ObjectRelativeFromV.MARGIN, percent }),
                'footer-pct': buildDrawing('footer-pct', { relativeFrom: ObjectRelativeFromV.MARGIN, percent }),
            },
        });
        const skeleton = injector.get(DocumentSkeleton);
        try {
            skeleton.calculate();
            const data = skeleton.getSkeletonData()!;
            const page = data.pages[0];
            const header = data.skeHeaders.get('header')!.get(page.headerLayoutKey ?? page.pageWidth)!;
            const footer = data.skeFooters.get('footer')!.get(page.footerLayoutKey ?? page.pageWidth)!;
            const footerOrigin = page.pageHeight - footer.height - footer.marginBottom;

            expect(header.marginTop + header.skeDrawings.get('header-pct')!.aTop).toBeCloseTo(expectedPhysicalTop, 2);
            expect(footerOrigin + footer.skeDrawings.get('footer-pct')!.aTop).toBeCloseTo(expectedPhysicalTop, 2);
        } finally {
            measureSpy.mockRestore();
        }
    });

    it('re-flows footer text around a bottom-overlapping MARGIN percent wrapped drawing after second measurement', () => {
        const measureSpy = mockCanvasTextMetrics();
        const footerStream = '\bLine1\rLine2\rLine3\rLine4\r\n';
        const { injector } = createDocumentLayoutTestBed({
            id: 'footer-wrap-margin-percent',
            body: { dataStream: 'Body\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'body' }] },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 400, height: 300 },
                marginLeft: 40,
                marginRight: 40,
                marginTop: 50,
                marginBottom: 50,
                marginHeader: 20,
                marginFooter: 20,
                defaultFooterId: 'footer',
            },
            footers: {
                footer: {
                    footerId: 'footer',
                    body: {
                        dataStream: footerStream,
                        paragraphs: [...footerStream.matchAll(/\r/g)].map((match) => ({
                            startIndex: match.index!,
                            paragraphId: `fp-${match.index}`,
                            paragraphStyle: {
                                spacingRule: SpacingRule.EXACT,
                                lineSpacing: 16,
                                spaceAbove: { v: 0 },
                                spaceBelow: { v: 0 },
                            },
                        })),
                        customBlocks: [{ startIndex: 0, blockId: 'footer-pct-wrap' }],
                    },
                },
            },
            drawings: {
                'footer-pct-wrap': {
                    unitId: 'footer-wrap-margin-percent',
                    subUnitId: 'footer-pct-wrap',
                    drawingId: 'footer-pct-wrap',
                    drawingType: DrawingTypeEnum.DRAWING_SHAPE,
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    distL: 0,
                    distR: 0,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        size: { width: 100, height: 40 },
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        // 0.85 * (300 - 50 - 50) + 50 = 220, overlapping footer lines at footerOrigin = 300 - 64 - 20 = 216.
                        positionV: { relativeFrom: ObjectRelativeFromV.MARGIN, percent: 0.85 },
                        angle: 0,
                    },
                },
            },
        });
        const skeleton = injector.get(DocumentSkeleton);
        try {
            skeleton.calculate();
            const data = skeleton.getSkeletonData()!;
            const page = data.pages[0];
            const footer = data.skeFooters.get('footer')!.get(page.footerLayoutKey ?? page.pageWidth)!;
            const drawing = footer.skeDrawings.get('footer-pct-wrap')!;
            const footerOrigin = page.pageHeight - footer.height - footer.marginBottom;
            expect(footerOrigin + drawing.aTop).toBeCloseTo(220, 2);

            const firstLine = footer.sections[0].columns[0].lines[0];
            const textDivide = firstLine.divides.find((divide) => divide.glyphGroup.some((glyph) => glyph.content === 'L'))!;
            expect(textDivide.left).toBeGreaterThanOrEqual(100);
        } finally {
            measureSpy.mockRestore();
        }
    });

    it.each([
        { story: 'header', height: 0 },
        { story: 'footer', height: 0 },
        { story: 'header', height: 12 },
        { story: 'footer', height: 12 },
    ])('keeps $story column anchors independent of paragraph indentation with drawing height $height', ({ story, height }) => {
        mockCanvasTextMetrics();
        const univer = new Univer();
        try {
            for (const [indent, hanging] of [[0, 0], [48, 0], [48, 48], [96, 0], [96, 96]]) {
                const model = univer.__getInjector().createInstance(DocumentDataModel, {
                    id: 'story-column-anchor',
                    body: { dataStream: 'Body\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'body' }] },
                    documentStyle: {
                        documentFlavor: DocumentFlavor.TRADITIONAL,
                        pageSize: { width: 816, height: 1056 },
                        marginLeft: 96,
                        marginRight: 96,
                        marginTop: 112,
                        marginBottom: 112,
                        marginHeader: 40,
                        marginFooter: 40,
                        defaultHeaderId: story === 'header' ? 'story' : undefined,
                        defaultFooterId: story === 'footer' ? 'story' : undefined,
                    },
                    [story === 'header' ? 'headers' : 'footers']: {
                        story: {
                            [story === 'header' ? 'headerId' : 'footerId']: 'story',
                            body: {
                                dataStream: '\bAnchor\r\n',
                                paragraphs: [{ startIndex: 7, paragraphId: 'anchor', paragraphStyle: { indentStart: { v: indent }, hanging: { v: hanging } } }],
                                customBlocks: [{ startIndex: 0, blockId: 'rule' }],
                            },
                        },
                    },
                    drawings: { rule: {
                        unitId: 'story-column-anchor',
                        subUnitId: 'story',
                        drawingId: 'rule',
                        drawingType: DrawingTypeEnum.DRAWING_SHAPE,
                        layoutType: PositionedObjectLayoutType.WRAP_NONE,
                        docTransform: {
                            size: { width: 624, height },
                            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 24 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                            angle: 0,
                        },
                    } },
                });
                const view = univer.__getInjector().createInstance(DocumentViewModel, model);
                const skeleton = DocumentSkeleton.create(view, univer.__getInjector().get(LocaleService));
                const before = JSON.stringify(model.getSnapshot());
                try {
                    for (let pass = 0; pass < 2; pass++) {
                        skeleton.makeDirty(true);
                        skeleton.calculate();
                        const data = skeleton.getSkeletonData()!;
                        const page = data.pages[0];
                        const resources = story === 'header' ? data.skeHeaders : data.skeFooters;
                        const key = story === 'header' ? page.headerLayoutKey : page.footerLayoutKey;
                        const part = resources.get('story')!.get(key ?? page.pageWidth)!;
                        const drawing = part.skeDrawings.get('rule')!;
                        // Word COM places the 24px column offset at physical x=120 for every indent.
                        expect(drawing.aLeft + page.marginLeft).toBe(120);
                        expect(drawing.blockAnchorLeft).toBe(0);
                    }
                    expect(JSON.stringify(model.getSnapshot())).toBe(before);
                } finally {
                    skeleton.dispose();
                    view.dispose();
                    model.dispose();
                }
            }
        } finally {
            univer.dispose();
        }
    });

    it('retains every paragraph of a repeated header across a section break', () => {
        mockCanvasTextMetrics(11, 8);
        const univer = new Univer();
        const dataStream = 'FIRST BODY PAGE\rSECOND BODY PAGE\r\nTHIRD BODY PAGE\rFOURTH BODY PAGE\r\n';
        const header = 'DEFAULT=\u001FLOCKED\u001E\rARABIC=\u001FLOCKED\u001E\rTAIL\r\n';
        const starts = [...header.matchAll(/\u001F/g)].map((match) => match.index);
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'multi-paragraph-section-header',
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({
                    paragraphId: `p${index}`,
                    startIndex: match.index,
                    paragraphStyle: { pageBreakBefore: index % 2 ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, index) => ({
                    startIndex: match.index,
                    sectionId: `s${index}`,
                    pageNumberStart: index ? 28 : 6,
                    pageNumberFormat: index ? 'lowerLetter' : 'lowerRoman',
                })),
            },
            headers: { header: { headerId: 'header', body: {
                dataStream: header,
                paragraphs: [...header.matchAll(/\r/g)].map((match, index) => ({ paragraphId: `h${index}`, startIndex: match.index })),
                customRanges: starts.map((startIndex, index) => ({ rangeId: `f${index}`, rangeType: CustomRangeType.FIELD, startIndex, endIndex: startIndex + 7, properties: { fieldType: 'PAGE', instruction: index ? 'PAGE \\*ARABIC' : 'PAGE' } })),
            } } },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 600, height: 800 }, marginTop: 200, marginBottom: 50, marginLeft: 50, marginRight: 50, marginHeader: 10, defaultHeaderId: 'header', textStyle: { ff: 'Arial', fs: 11 } },
        });
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, model), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const data = skeleton.getSkeletonData()!;
            expect(data.pages).toHaveLength(4);
            const labels = ['vi', 'vii', 'bb', 'cc'];
            for (const [index, page] of data.pages.entries()) {
                const story = data.skeHeaders.get('header')!.get(page.headerLayoutKey!)!;
                const lines = story.sections.flatMap((section) => section.columns.flatMap((column) => column.lines));
                expect(lines.map((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)).join('').replace(/[\u001E\u001F\r\n]/g, '')))
                    .toEqual([`DEFAULT=${labels[index]}`, `ARABIC=${index < 2 ? index + 6 : index + 26}`, 'TAIL']);
            }
        } finally {
            skeleton.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it.each([
        { pages: 9, start: 1, restart: false, format: 'decimal', width: 40, lines: 1 },
        { pages: 10, start: 1, restart: false, format: 'decimal', width: 40, lines: 2 },
        { pages: 2, start: 9, restart: false, format: 'decimal', width: 40, lines: 2 },
        { pages: 18, start: 1, restart: true, format: 'decimal', width: 40, lines: 1 },
        { pages: 9, start: 1, restart: false, format: 'lowerRoman', width: 56, lines: 2 },
    ])('reserves the widest printed PAGE value for the shared Word header (%j)', ({ pages, start, restart, format, width, lines }) => {
        mockCanvasTextMetrics(11, 8);
        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        locale.setLocale(LocaleType.EN_US);
        const content = restart ? `${'B\r'.repeat(9)}\n${'B\r'.repeat(9)}\n` : `${'B\r'.repeat(pages)}\n`;
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'shared-header-page-width',
            body: {
                dataStream: content,
                paragraphs: [...content.matchAll(/\r/g)].map((match, index) => ({
                    paragraphId: `body-${index}`,
                    startIndex: match.index!,
                    paragraphStyle: { pageBreakBefore: index && !(restart && index === 9) ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
                sectionBreaks: restart
                    ? [{ startIndex: 18, sectionId: 'first', pageNumberStart: 1 }, { startIndex: content.length - 1, sectionId: 'second', pageNumberStart: 1, sectionType: SectionType.NEXT_PAGE }]
                    : [{ startIndex: content.length - 1, sectionId: 'only', pageNumberStart: start, pageNumberFormat: format }],
            },
            headers: { header: { headerId: 'header', body: {
                dataStream: 'x \u001F197\u001E z\r\n',
                paragraphs: [{ paragraphId: 'header-text', startIndex: 9 }],
                sectionBreaks: [{ sectionId: 'header-section', startIndex: 10 }],
                customRanges: [{ rangeId: 'page', rangeType: CustomRangeType.FIELD, startIndex: 2, endIndex: 6, properties: { fieldType: 'PAGE' } }],
            } } },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: '15' },
                pageSize: { width: width + 32, height: 400 },
                marginLeft: 16,
                marginRight: 16,
                marginTop: 60,
                marginBottom: 60,
                marginHeader: 5,
                defaultHeaderId: 'header',
                textStyle: { ff: 'Arial', fs: 11 },
            },
        });
        const before = JSON.stringify(model.getSnapshot());
        const viewModel = univer.__getInjector().createInstance(DocumentViewModel, model);
        const skeleton = DocumentSkeleton.create(viewModel, locale);
        const incrementalModel = univer.__getInjector().createInstance(DocumentDataModel, Tools.deepClone(model.getSnapshot()));
        const incrementalViewModel = univer.__getInjector().createInstance(DocumentViewModel, incrementalModel);
        const incremental = DocumentSkeleton.create(incrementalViewModel, locale);
        try {
            skeleton.calculate();
            const generation = incremental.startIncrementalLayout();
            let steps = 0;
            while (!incremental.stepIncrementalLayout(generation, 8, 1).complete) {
                expect(++steps).toBeLessThan(200);
            }
            expect(normalizeSkeleton(incremental.getSkeletonData())).toEqual(normalizeSkeleton(skeleton.getSkeletonData()));
            const data = skeleton.getSkeletonData()!;
            expect(data.pages).toHaveLength(pages);
            for (const page of data.pages) {
                const header = data.skeHeaders.get('header')!.get(page.headerLayoutKey!)!;
                expect(header.sections.flatMap((section) => section.columns.flatMap((column) => column.lines))).toHaveLength(lines);
            }
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            incremental.dispose();
            incrementalViewModel.dispose();
            incrementalModel.dispose();
            skeleton.dispose();
            viewModel.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it.each<{ firstPageNumber: number; table: boolean; pageNumberFormat?: string; expected?: [string, string]; instruction?: string; locked?: boolean }>([
        { firstPageNumber: 9, table: false },
        { firstPageNumber: 99, table: false },
        { firstPageNumber: 99, table: true },
        { firstPageNumber: 7, table: false, pageNumberFormat: 'lowerRoman', expected: ['vii', 'viii'] },
        { firstPageNumber: 7, table: true, pageNumberFormat: 'lowerRoman', expected: ['vii', 'viii'] },
        { firstPageNumber: 26, table: false, pageNumberFormat: 'upperLetter', expected: ['Z', 'AA'] },
        { firstPageNumber: 7, table: false, instruction: 'PAGE \\*roman', expected: ['vii', 'viii'] },
        { firstPageNumber: 7, table: true, pageNumberFormat: 'lowerRoman', expected: ['vii', 'viii'], locked: true },
    ])('shares PAGE line fitting at $firstPageNumber (table=$table) while retaining per-page text and final counts', ({ firstPageNumber, table, pageNumberFormat, expected, instruction, locked }) => {
        mockCanvasTextMetrics(11, 8);
        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        locale.setLocale(LocaleType.EN_US);
        const T = DataStreamTreeTokenType;
        const text = 'x \u001F9\u001E z\r\n';
        const story = table ? `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${text}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}\r\n` : text;
        const offset = table ? 3 : 0;
        const labels = expected ?? [String(firstPageNumber), String(firstPageNumber + 1)];
        const contentWidth = (labels[0].length + 4) * 8;
        const snapshot: IDocumentData = {
            id: 'page-fields-layout',
            tableSource: table
                ? { table: {
                    tableId: 'table',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: contentWidth } },
                    cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                    tableRows: [{ tableCells: [{}], trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO } }],
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: contentWidth } } }],
                } }
                : undefined,
            body: { dataStream: 'A\rB\r\n', paragraphs: [
                { paragraphId: 'p1', startIndex: 1 },
                { paragraphId: 'p2', startIndex: 3, paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
            ] },
            headers: { header: { headerId: 'header', body: {
                dataStream: story,
                paragraphs: [...story.matchAll(/\r/g)].map((match, index) => ({ paragraphId: `hp-${index}`, startIndex: match.index })),
                sectionBreaks: [...story.matchAll(/\n/g)].map((match, index) => ({ sectionId: `hs-${index}`, startIndex: match.index })),
                tables: table ? [{ tableId: 'table', startIndex: 0, endIndex: story.length - 2 }] : [],
                customRanges: [{ rangeId: 'page', rangeType: CustomRangeType.FIELD, startIndex: offset + 2, endIndex: offset + 4, wholeEntity: false, properties: { fieldType: 'PAGE', instruction, locked: locked ? BooleanNumber.TRUE : BooleanNumber.FALSE } }],
            } } },
            footers: { footer: { footerId: 'footer', body: {
                dataStream: '\u001F999\u001E\r\n',
                paragraphs: [{ paragraphId: 'fp', startIndex: 5 }],
                customRanges: [{ rangeId: 'count', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: 4, wholeEntity: false, properties: { fieldType: 'NUMPAGES', locked: locked ? BooleanNumber.TRUE : BooleanNumber.FALSE } }],
            } } },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: '15' },
                pageNumberStart: firstPageNumber,
                pageNumberFormat,
                pageSize: { width: contentWidth + 32, height: 400 },
                marginLeft: 16,
                marginRight: 16,
                marginTop: 60,
                marginBottom: 60,
                marginHeader: 5,
                marginFooter: 5,
                textStyle: { ff: 'Arial', fs: 11 },
                defaultHeaderId: 'header',
                defaultFooterId: 'footer',
            },
        };
        const main = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, univer.__getInjector().createInstance(DocumentDataModel, snapshot)), locale);
        const incremental = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, univer.__getInjector().createInstance(DocumentDataModel, snapshot)), locale);
        try {
            main.calculate();
            const generation = incremental.startIncrementalLayout();
            let steps = 0;
            while (!incremental.stepIncrementalLayout(generation, 8, 1).complete) {
                expect(++steps).toBeLessThan(100);
            }
            expect(normalizeSkeleton(incremental.getSkeletonData())).toEqual(normalizeSkeleton(main.getSkeletonData()));
            const data = main.getSkeletonData()!;
            expect(data.pages).toHaveLength(2);
            const pages = data.pages.map((page) => data.skeHeaders.get('header')!.get(page.headerLayoutKey!)!);
            expect(pages[0]).not.toBe(pages[1]);
            const textPages = table ? pages.map((page) => [...page.skeTables.values()][0].rows[0].cells[0]) : pages;
            const lines = textPages.map((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            expect(lines[0]).toHaveLength(2);
            expect(lines[1]).toHaveLength(2);
            const glyphs = textPages.map((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup)))));
            const first = glyphs[0].find((glyph) => glyph.content === labels[0])!;
            expect(first).toBeDefined();
            expect(first.fieldLayoutContent).toBe(labels[1]);
            const next = glyphs[1].find((glyph) => glyph.content === labels[1])!;
            expect(next).toBeDefined();
            expect(next.width).toBe(first.width);
            expect(main.findNodeByCharIndex(offset + 3, 'header', 1)?.content).toBe(labels[1]);
            for (const page of data.pages) {
                const footer = data.skeFooters.get('footer')!.get(page.footerLayoutKey!)!;
                const contents = footer.sections[0].columns[0].lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content))).join('');
                expect(contents.replace(/[\u001E\u001F\r]/g, '')).toBe('2');
            }
        } finally {
            main.dispose();
            incremental.dispose();
            univer.dispose();
        }
    });

    it.each(['header', 'footer'] as const)('publishes completed %s decorations before body pagination finishes', (story) => {
        mockCanvasTextMetrics(11, 8);
        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        const content = Array.from({ length: 80 }, (_, index) => `Body paragraph ${index}\r`).join('');
        const border = { color: { rgb: '#000000' }, width: 2 / 3, padding: 4 / 3, dashStyle: DashStyleType.SOLID };
        const body = {
            dataStream: 'Rule\r\n',
            paragraphs: [{ paragraphId: 'rule', startIndex: 4, paragraphStyle: { borderTop: border, shading: { backgroundColor: { rgb: '#DDDDDD' } } } }],
        };
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'early-story-decoration',
            body: { dataStream: `${content}\n`, paragraphs: [...content.matchAll(/\r/g)].map((match, index) => ({ paragraphId: `body-${index}`, startIndex: match.index })) },
            headers: story === 'header' ? { story: { headerId: 'story', body } } : undefined,
            footers: story === 'footer' ? { story: { footerId: 'story', body } } : undefined,
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 400, height: 200 },
                marginLeft: 20,
                marginRight: 20,
                marginTop: 40,
                marginBottom: 40,
                marginHeader: 5,
                marginFooter: 5,
                textStyle: { ff: 'Arial', fs: 11 },
                defaultHeaderId: story === 'header' ? 'story' : undefined,
                defaultFooterId: story === 'footer' ? 'story' : undefined,
            },
        });
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, model), locale);
        try {
            const generation = skeleton.startIncrementalLayout();
            let progress = skeleton.stepIncrementalLayout(generation, 0, 1);
            let steps = 0;
            while (!skeleton.getSkeletonData()?.pages.length && !progress.complete) {
                expect(++steps).toBeLessThan(100);
                progress = skeleton.stepIncrementalLayout(generation, 0, 1);
            }
            expect(progress.complete).toBe(false);
            const data = skeleton.getSkeletonData()!;
            const stories = story === 'header' ? data.skeHeaders : data.skeFooters;
            const page = stories.get('story')!.values().next().value!;
            const line = page.sections[0].columns[0].lines[0];
            expect(line.borderTop).toEqual(border);
            expect(line.backgroundColor).toEqual({ rgb: '#DDDDDD' });
            const published = serializeDocumentSkeletonPage(page);
            expect(published.sections[0].columns[0].lines[0].borderTop).toEqual(border);
        } finally {
            skeleton.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('skips cold hyphenation dictionaries when document defaults suppress them (%s)', (documentFlavor) => {
        mockCanvasTextMetrics(12);
        const univer = new Univer();
        const content = 'Este documento contiene información sobre la configuración y la administración de los servicios.';
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'inherited-hyphenation-suppression',
            body: {
                dataStream: `${content}\r\n`,
                paragraphs: [{ startIndex: content.length, paragraphId: 'inherited-hyphenation-paragraph' }],
                sectionBreaks: [{ startIndex: content.length + 1, sectionId: 'inherited-hyphenation-section' }],
            },
            documentStyle: {
                documentFlavor,
                pageSize: { width: 500, height: 600 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
                textStyle: { ff: 'Arial', fs: 12 },
                autoHyphenation: BooleanNumber.TRUE,
                defaultParagraphStyle: { suppressHyphenation: BooleanNumber.TRUE },
            },
        });
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, model), univer.__getInjector().get(LocaleService));
        const hyphen = univer.__getInjector().createInstance(Hyphen);
        (skeleton as unknown as { _hyphen: Hyphen })._hyphen = hyphen;
        const loader = vi.spyOn(PATTERN_LOADERS, Lang.Es);
        try {
            const before = JSON.stringify(model.getSnapshot());
            const generation = skeleton.startIncrementalLayout({ waitForHyphenationPatterns: true });
            skeleton.stepIncrementalLayout(generation, 8);
            expect(loader).not.toHaveBeenCalled();
            completeIncrementalLayout(skeleton);
            expect(skeleton.getSkeletonData()?.pages.length).toBeGreaterThan(0);
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            loader.mockRestore();
            skeleton.dispose();
            hyphen.dispose();
            univer.dispose();
        }
    });

    it.each([false, true].flatMap((incremental) =>
        [60, 80].map((firstRowHeight) => ({ incremental, firstRowHeight }))))('keeps a caption before the first slice when its entire table moves to another page ($incremental/$firstRowHeight)', ({ incremental, firstRowHeight }) => {
        const measureSpy = mockCanvasTextMetrics();
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const T = DataStreamTreeTokenType;
        const prefix = 'Prefix\rHeading\rTabulka 8\r';
        const table = `${T.TABLE_START}${['First', 'Second'].map((text) =>
            `${T.TABLE_ROW_START}${T.TABLE_CELL_START}${text}\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}`
        ).join('')}${T.TABLE_END}`;
        const dataStream = `${prefix}${table}\r\n`;
        const snapshot: Partial<IDocumentData> = {
            id: 'caption-before-first-table-slice',
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({
                    startIndex: match.index,
                    paragraphId: `p-${index}`,
                    paragraphStyle: {
                        spacingRule: SpacingRule.EXACT,
                        lineSpacing: index === 0 ? 60 : 10,
                        snapToGrid: BooleanNumber.FALSE,
                        ...([1, 2].includes(index) ? { keepNext: BooleanNumber.TRUE } : {}),
                    },
                })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, index) => ({ startIndex: match.index, sectionId: `s-${index}` })),
                tables: [{ tableId: 'table', startIndex: prefix.length, endIndex: prefix.length + table.length }],
            },
            tableSource: { table: {
                tableId: 'table',
                align: TableAlignmentType.START,
                indent: { v: 0 },
                textWrap: TableTextWrapType.NONE,
                position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                size: { type: TableSizeType.SPECIFIED, width: { v: 80 } },
                cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                tableRows: [firstRowHeight, 40].map((height) => ({
                    tableCells: [{}],
                    cantSplit: BooleanNumber.TRUE,
                    trHeight: { val: { v: height }, hRule: TableRowHeightRule.EXACT },
                })),
                tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 80 } } }],
            } },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 120, height: 100 },
                marginTop: 10,
                marginBottom: 10,
                marginLeft: 10,
                marginRight: 10,
            },
        };
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, univer.__getInjector().createInstance(DocumentDataModel, snapshot)), localeService);
        try {
            if (incremental) {
                completeIncrementalLayout(skeleton);
            } else {
                skeleton.calculate();
            }
            const pages = skeleton.getSkeletonData()!.pages;
            expect(pages).toHaveLength(3);
            const first = skeleton.findNodePositionByCharIndex(dataStream.indexOf('First'))!;
            const second = skeleton.findNodePositionByCharIndex(dataStream.indexOf('Second'))!;
            expect(first.page).toBe(1);
            expect(second.page).toBe(2);
            for (const text of ['Heading', 'Tabulka 8']) {
                const index = dataStream.indexOf(text);
                const position = skeleton.findNodePositionByCharIndex(index)!;
                expect(position?.page).toBe(firstRowHeight === 60 ? first.page : 0);
                expect(skeleton.findCharIndexByPosition(position)).toBe(index);
            }
            expect([...pages[first.page].skeTables.values()][0].top).toBeCloseTo(firstRowHeight === 60 ? 20 : 0);
            expect([...pages[second.page].skeTables.values()][0].top).toBeCloseTo(0);
        } finally {
            skeleton.dispose();
            measureSpy.mockRestore();
            univer.dispose();
        }
    });

    it.each([false, true].flatMap((incremental) => [false, true].flatMap((paginated) => [
        ...[undefined, 0, 6].flatMap((spacing) => [0, 1, 3].map((padding) => ({ spacing, padding, overrides: undefined }))),
        { spacing: 6, padding: 1, overrides: [[3, 0], [0, 5]] },
        { spacing: 6, padding: 1, overrides: [[3, 5], [0, 0]] },
    ].map((testCase) => ({ incremental, paginated, ...testCase })))))('includes Word cell margins in minimum row height: %j', ({ incremental, paginated, spacing, padding, overrides }) => {
        mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const cellStream = `${T.TABLE_CELL_START}A${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}`;
        const rowStream = `${T.TABLE_ROW_START}${cellStream.repeat(2)}${T.TABLE_ROW_END}`;
        const tableStream = `${T.TABLE_START}${rowStream.repeat(3)}${T.TABLE_END}`;
        const dataStream = `${tableStream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        // Word COM bibliography controls: 50px minimum, 2px borders, independent
        // top/bottom maxima (including when they belong to different cells).
        const verticalPadding = overrides ? 8 : padding * 2;
        const rowHeight = 50 + verticalPadding + (spacing == null ? 2 : 4 + spacing * 2);
        const outerHeight = spacing == null ? 2 : (spacing + 2) * 2;
        const univer = new Univer();
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'word-minimum-row-margins',
            body: {
                dataStream,
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH
                    ? [{
                        startIndex,
                        paragraphId: `p-${startIndex}`,
                        paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 20 },
                    }]
                    : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK
                    ? [{ startIndex, sectionId: `s-${startIndex}` }]
                    : []),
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
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
                    ...(spacing == null ? {} : { cellSpacing: { v: spacing } }),
                    cellMargin: { top: { v: padding }, bottom: { v: padding }, start: { v: 0 }, end: { v: 0 } },
                    tableColumns: [0, 1].map(() => ({ size: { type: TableSizeType.SPECIFIED, width: { v: 100 } } })),
                    tableRows: [0, 1, 2].map(() => ({
                        tableCells: [0, 1].map((column) => ({
                            ...(overrides
                                ? { margin: {
                                    top: { v: overrides[column][0] },
                                    bottom: { v: overrides[column][1] },
                                    start: { v: 0 },
                                    end: { v: 0 },
                                } }
                                : {}),
                            borderTop: { width: { v: 2 }, color: { rgb: '#000000' } },
                            borderBottom: { width: { v: 2 }, color: { rgb: '#000000' } },
                        })),
                        trHeight: { val: { v: 50 }, hRule: TableRowHeightRule.AT_LEAST },
                        cantSplit: BooleanNumber.TRUE,
                    })),
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 300, height: paginated ? rowHeight * 2 + outerHeight + 1 : 1000 },
                marginTop: 0,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
            },
        });

        const localeService = univer.__getInjector().get(LocaleService);
        localeService.setLocale(LocaleType.EN_US);
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, model), localeService);
        const before = JSON.stringify(model.getSnapshot());
        try {
            if (incremental) {
                completeIncrementalLayout(skeleton);
            } else {
                skeleton.calculate();
            }
            const tables = skeleton.getSkeletonData()!.pages.flatMap((page) => [...page.skeTables.values()]);
            expect(tables.map((table) => table.rows.length)).toEqual(paginated ? [2, 1] : [3]);
            expect(tables.flatMap((table) => table.rows.map((row) => row.height))).toEqual([rowHeight, rowHeight, rowHeight]);
            expect(tables.flatMap((table) => table.rows.map((row) => row.index))).toEqual([0, 1, 2]);
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each([false, true].flatMap((incremental) => [99, 100, 101].map((height) => ({ incremental, height }))))('matches the Word cell boundary without overflowing a fragment ($incremental/$height)', ({ incremental, height }) => {
        mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const rows = ['Before\r', 'Line1\vLine2\vLine3\vLine4\r'];
        const stream = `${T.TABLE_START}${rows.map((text) => `${T.TABLE_ROW_START}${T.TABLE_CELL_START}${text}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}`).join('')}${T.TABLE_END}`;
        const dataStream = `${stream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const univer = new Univer();
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'cell-fit-boundary',
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 300, height }, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0, paragraphLineGapDefault: 0 },
            body: {
                dataStream,
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH ? [{ startIndex, paragraphId: `p-${startIndex}`, paragraphStyle: { lineSpacing: 20, spacingRule: SpacingRule.EXACT, widowControl: BooleanNumber.FALSE } }] : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK ? [{ startIndex, sectionId: `s-${startIndex}` }] : []),
                tables: [{ tableId: 'fit', startIndex: 0, endIndex: stream.length }],
            },
            tableSource: {
                fit: {
                    tableId: 'fit',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
                    cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                    tableRows: rows.map((_, index) => ({ cantSplit: BooleanNumber.FALSE, tableCells: [{}], trHeight: { val: { v: index === 0 ? 21 : 0 }, hRule: index === 0 ? TableRowHeightRule.EXACT : TableRowHeightRule.AUTO } })),
                },
            },
        });
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, model), univer.__getInjector().get(LocaleService));
        try {
            if (incremental) {
                completeIncrementalLayout(skeleton);
            } else {
                skeleton.calculate();
            }
            const lines = skeleton.getSkeletonData()!.pages.flatMap((page, pageIndex) => [...page.skeTables.values()].flatMap((table) => table.rows.filter((row) => row.index === 1).flatMap((row) => row.cells.flatMap((cell) => cell.sections.flatMap((section) => section.columns.flatMap((column) => column.lines.map((line) => ({ page: pageIndex + 1, text: line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)).join('') }))))))));
            expect(lines.filter((line) => line.text.startsWith('Line')).map((line) => line.page)).toEqual(height === 101 ? [1, 1, 1, 1] : [1, 1, 1, 2]);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each([false, true].flatMap((incremental) => [
        { incremental, contextual: true, spaceBefore: 0, lastSpace: 0, height: 40, textTops: [0, 20], borderWidth: 0, padding: 0 },
        { incremental, contextual: false, spaceBefore: 0, lastSpace: 12, height: 64, textTops: [0, 32], borderWidth: 0, padding: 0 },
        { incremental, contextual: true, spaceBefore: 0, lastSpace: 12, height: 52, textTops: [0, 20], borderWidth: 0, padding: 0 },
        { incremental, contextual: true, spaceBefore: 8, lastSpace: 12, height: 60, textTops: [8, 28], borderWidth: 0, padding: 0 },
        { incremental, contextual: true, spaceBefore: 0, lastSpace: 0, height: 40, textTops: [0, 20], borderWidth: 4, padding: 0 },
        { incremental, contextual: true, spaceBefore: 0, lastSpace: 0, height: 40, textTops: [0, 20], borderWidth: 4, padding: 8 },
        { incremental, contextual: true, spaceBefore: 0, lastSpace: 0, height: 40, textTops: [0, 20], borderWidth: 4, padding: null },
    ].flatMap((testCase) => (testCase.borderWidth === 4 && testCase.padding === 0 ? [600, 60] : [600])
        .flatMap((pageHeight) => (testCase.contextual && testCase.spaceBefore === 0 && testCase.lastSpace === 0 && testCase.padding === 0
            ? [undefined, 0, ...(pageHeight === 600 ? [6] : [])]
            : [undefined])
            .map((cellSpacing) => ({ ...testCase, pageHeight, cellSpacing }))))))('matches Word cell paragraph spacing (incremental: $incremental, contextual: $contextual, before: $spaceBefore, after: $lastSpace, border: $borderWidth, padding: $padding, page: $pageHeight, cell gap: $cellSpacing)', ({ incremental, contextual, spaceBefore, lastSpace, height, textTops, borderWidth, padding, pageHeight, cellSpacing }) => {
        // Protobuf JSON omits numeric zero values in imported margin units.
        const verticalPadding = padding === null ? JSON.parse('{}') : { v: padding };
        const T = DataStreamTreeTokenType;
        const cellStream = `${T.TABLE_CELL_START}A${T.PARAGRAPH}B${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}`;
        const rowStream = `${T.TABLE_ROW_START}${cellStream}${T.TABLE_ROW_END}`;
        const tableStream = `${T.TABLE_START}${rowStream}${rowStream}${T.TABLE_END}`;
        const dataStream = `${tableStream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const univer = new Univer();
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'contextual-table-spacing',
            body: {
                dataStream,
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH
                    ? [{
                        startIndex,
                        paragraphId: `p-${startIndex}`,
                        styleId: 'List',
                        paragraphStyle: {
                            spacingRule: SpacingRule.EXACT,
                            lineSpacing: 20,
                            contextualSpacing: contextual ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                            spaceAbove: { v: spaceBefore },
                            spaceBelow: { v: dataStream[startIndex - 1] === 'A' ? 12 : lastSpace },
                        },
                    }]
                    : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK
                    ? [{
                        startIndex,
                        sectionId: `s-${startIndex}`,
                    }]
                    : []),
                tables: [{ tableId: 'list-table', startIndex: 0, endIndex: tableStream.length }],
            },
            tableSource: {
                'list-table': {
                    tableId: 'list-table',
                    ...(cellSpacing == null ? {} : { cellSpacing: { v: cellSpacing } }),
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
                    tableRows: [0, 1].map(() => ({
                        tableCells: [{
                            borderTop: { width: { v: borderWidth }, color: { rgb: '#000000' } },
                            borderBottom: { width: { v: borderWidth }, color: { rgb: '#000000' } },
                        }],
                        trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO },
                    })),
                    size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
                    cellMargin: { top: verticalPadding, bottom: verticalPadding, start: { v: 0 }, end: { v: 0 } },
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 400, height: pageHeight },
                marginTop: 0,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
            },
        });
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, model), univer.__getInjector().get(LocaleService));
        const before = JSON.stringify(model.getSnapshot());
        try {
            if (incremental) {
                completeIncrementalLayout(skeleton);
            } else {
                skeleton.calculate();
            }
            const tables = skeleton.getSkeletonData()!.pages.flatMap((page) => [...page.skeTables.values()]);
            const separated = cellSpacing != null;
            const rowHeight = height + borderWidth * (separated ? 2 : 1) + (padding ?? 0) * 2 + (cellSpacing ?? 0) * 2;
            const outerHeight = separated ? (cellSpacing + borderWidth) * 2 : borderWidth;
            expect(tables.map((table) => ({ height: table.height, rows: table.rows.map((row) => ({ index: row.index, height: row.height })) })))
                .toEqual(pageHeight === 60
                    ? [0, 1].map((index) => ({ height: rowHeight + outerHeight, rows: [{ index, height: rowHeight }] }))
                    : [{ height: rowHeight * 2 + outerHeight, rows: [0, 1].map((index) => ({ index, height: rowHeight })) }]);
            for (const table of tables) {
                // Word reserves the outer halves outside the first/last row centreline.
                expect(table.height).toBe(rowHeight * table.rows.length + outerHeight);
                expect(table.height).toBeLessThanOrEqual(pageHeight);
                expect(table.rows.map((row) => row.top)).toEqual(table.rows.map((_, index) => outerHeight / 2 + rowHeight * index));
            }
            expect(tables.flatMap((table) => table.rows.map((row) => row.index))).toEqual([0, 1]);
            for (const row of tables.flatMap((table) => table.rows)) {
                expect(row.height).toBe(rowHeight);
                const cell = row.cells[0];
                expect(cell.height).toBe(height);
                const inset = (padding ?? 0) + (separated ? cellSpacing + borderWidth : borderWidth / 2);
                expect(cell.marginTop).toBe(inset);
                expect(cell.marginBottom).toBe(inset);
                const lines = cell.sections[0].columns[0].lines;
                expect(lines.map((line) => line.top + line.marginTop)).toEqual(textTops);
                expect(lines.map((line) => line.spaceBelowApply)).toEqual([contextual ? 0 : 12, lastSpace]);
            }
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each([false, true].flatMap((incremental) => [
        { pageHeight: 74, spaceAfter: 12, firstEnd: 72, labelHeight: 32, cellSpacing: 6, split: true },
        { pageHeight: 90, spaceAfter: 12, firstEnd: 72, labelHeight: 32, cellSpacing: 6, split: true },
        { pageHeight: 90, spaceAfter: 120, firstEnd: 90, labelHeight: 50, cellSpacing: 6, split: true },
        { pageHeight: 70, spaceAfter: 12, firstEnd: 58, labelHeight: 32, cellSpacing: 6, split: false },
        { pageHeight: 50, spaceAfter: 12, firstEnd: 34, labelHeight: 32, cellSpacing: 0, split: false },
        { pageHeight: 52, spaceAfter: 12, firstEnd: 34, labelHeight: 32, cellSpacing: 0, split: false },
    ].map((testCase) => ({ incremental, ...testCase }))))('fits completed and split cell paragraphs at the page edge ($incremental/$pageHeight/$spaceAfter/$cellSpacing/$split)', ({ incremental, pageHeight, spaceAfter, firstEnd, labelHeight, cellSpacing, split }) => {
        const metrics = mockCanvasTextMetrics(11, 8);
        const T = DataStreamTreeTokenType;
        const row = `${T.TABLE_ROW_START}${['N', split ? 'AAAA BBBB' : 'AAAA'].map((text) => `${T.TABLE_CELL_START}${text}${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}`).join('')}${T.TABLE_ROW_END}`;
        const tableStream = `${T.TABLE_START}${row}${T.TABLE_END}`;
        const dataStream = `Lead${T.PARAGRAPH}${tableStream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const univer = new Univer();
        const noBorder = { color: { rgb: 'transparent' }, width: { v: 0 } };
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'cell-trailing-space-at-page-edge',
            body: {
                dataStream,
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH
                    ? [{
                        startIndex,
                        paragraphId: `p-${startIndex}`,
                        paragraphStyle: { lineSpacing: 20, spacingRule: SpacingRule.EXACT, snapToGrid: BooleanNumber.FALSE, widowControl: BooleanNumber.FALSE, keepLines: BooleanNumber.FALSE, spaceBelow: { v: startIndex === 4 ? 0 : spaceAfter } },
                    }]
                    : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK ? [{ startIndex, sectionId: `s-${startIndex}` }] : []),
                tables: [{ tableId: 'edge', startIndex: 5, endIndex: 5 + tableStream.length }],
            },
            tableSource: { edge: {
                tableId: 'edge',
                align: TableAlignmentType.START,
                indent: { v: 0 },
                textWrap: TableTextWrapType.NONE,
                position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                size: { type: TableSizeType.SPECIFIED, width: { v: 100 } },
                cellSpacing: { v: cellSpacing },
                cellMargin: { start: { v: 1 }, end: { v: 1 }, top: { v: 1 }, bottom: { v: 1 } },
                tableColumns: [40, 60].map((width) => ({ size: { type: TableSizeType.SPECIFIED, width: { v: width } } })),
                tableRows: [{ cantSplit: BooleanNumber.FALSE, trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } }, tableCells: [0, 1].map(() => ({ borderTop: noBorder, borderBottom: noBorder, borderLeft: noBorder, borderRight: noBorder })) }],
            } },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 100, height: pageHeight }, marginLeft: 0, marginRight: 0, marginTop: 0, marginBottom: 0, textStyle: { ff: 'Arial', fs: 11 } },
        });
        const view = univer.__getInjector().createInstance(DocumentViewModel, model);
        const skeleton = DocumentSkeleton.create(view, univer.__getInjector().get(LocaleService));
        const before = JSON.stringify(model.getSnapshot());
        try {
            if (incremental) {
                completeIncrementalLayout(skeleton);
            } else {
                skeleton.calculate();
            }
            const fragments = skeleton.getSkeletonData()!.pages.flatMap((page, pageIndex) => [...page.skeTables.values()].map((table) => ({ pageIndex, table })));
            expect(fragments.map((fragment) => fragment.pageIndex)).toEqual(split ? [0, 1] : [1]);
            const first = fragments[0].table;
            expect(first.top + first.height).toBeCloseTo(firstEnd);
            expect(first.rows[0].cells[0].height).toBeCloseTo(labelHeight);
            const authorLines = first.rows[0].cells[1].sections[0].columns[0].lines;
            expect(authorLines).toHaveLength(1);
            expect(first.rows[0].top).toBe(cellSpacing);
            if (split) {
                expect(fragments[1].table.rows[0].cells[1].sections[0].columns[0].lines).toHaveLength(1);
                expect(fragments[1].table.rows[0].top).toBe(0);
            }
            expect(first.rows[0].cells[0].sections[0].columns[0].lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.raw))).join('')).toContain('N');
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            skeleton.dispose();
            view.dispose();
            univer.dispose();
            metrics.mockRestore();
        }
    });

    it.each([false, true].flatMap((incremental) => [
        ...[0, 40, 50, 80].map((minimum) => ({ incremental, minimum, repeatHeader: false, lineCount: 4 })),
        ...[4, 8].map((lineCount) => ({ incremental, minimum: 0, repeatHeader: true, lineCount })),
    ].flatMap((testCase) => (testCase.repeatHeader ? [undefined, 6] : [undefined]).map((cellSpacing) => ({ ...testCase, cellSpacing })))))('reserves row minimum and continuation headers when splitting ($incremental/$minimum/$repeatHeader/$lineCount/$cellSpacing)', ({ incremental, minimum, repeatHeader, lineCount, cellSpacing }) => {
        mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const rows = ['Before\r', Array.from({ length: lineCount }, (_, index) => `Line ${index + 1}\r`).join('')];
        const stream = `${T.TABLE_START}${rows.map((text) => `${T.TABLE_ROW_START}${T.TABLE_CELL_START}${text}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}`).join('')}${T.TABLE_END}`;
        const dataStream = `${stream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const univer = new Univer();
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'row-start-minimum',
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 300, height: 60 + (cellSpacing ?? 0) * 6 },
                marginTop: 0,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
                paragraphLineGapDefault: 0,
            },
            body: {
                dataStream,
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH
                    ? [{ startIndex, paragraphId: `p-${startIndex}`, paragraphStyle: {
                        lineSpacing: 20,
                        spacingRule: SpacingRule.EXACT,
                        widowControl: BooleanNumber.FALSE,
                        spaceAbove: { v: 0 },
                        spaceBelow: { v: 0 },
                    } }]
                    : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK ? [{ startIndex, sectionId: `s-${startIndex}` }] : []),
                tables: [{ tableId: 'minimum', startIndex: 0, endIndex: stream.length }],
            },
            tableSource: {
                minimum: {
                    tableId: 'minimum',
                    ...(cellSpacing == null ? {} : { cellSpacing: { v: cellSpacing } }),
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
                    cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                    tableRows: rows.map((_, index) => ({
                        cantSplit: BooleanNumber.FALSE,
                        repeatHeaderRow: repeatHeader && index === 0 ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                        tableCells: [{}],
                        trHeight: { val: { v: index === 0 ? 0 : minimum }, hRule: TableRowHeightRule.AT_LEAST },
                    })),
                },
            },
        });
        const before = JSON.stringify(model.getSnapshot());
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, model), univer.__getInjector().get(LocaleService));
        try {
            if (incremental) {
                completeIncrementalLayout(skeleton);
            } else {
                skeleton.calculate();
            }
            const fragments = skeleton.getSkeletonData()!.pages.flatMap((page, pageIndex) => [...page.skeTables.values()]
                .flatMap((table) => table.rows.filter((row) => row.index === 1).map((row) => ({ page: pageIndex, height: row.height }))));
            if (repeatHeader) {
                expect(fragments).toEqual(Array.from({ length: lineCount / 2 }, (_, page) => ({ page, height: 40 + (cellSpacing ?? 0) * 2 })));
                const tables = skeleton.getSkeletonData()!.pages.flatMap((page) => [...page.skeTables.values()]);
                expect(tables).toHaveLength(lineCount / 2);
                for (const [index, table] of tables.entries()) {
                    expect(table.rows.map((row) => row.index)).toEqual([0, 1]);
                    expect(table.height).toBe(60 + (cellSpacing ?? 0) * (index < tables.length - 1 ? 5 : 6));
                    expect(table.rows[0].top).toBe(cellSpacing ?? 0);
                    if (index > 0) {
                        expect(table.rows[0].isRepeatRow).toBe(true);
                    }
                }
                const cellText = tables.flatMap((table) => table.rows[1].cells.flatMap((cell) => cell.sections.flatMap((section) => section.columns.flatMap((column) => column.lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content))))))).join('');
                expect(cellText).toBe(rows[1]);
            } else {
                expect(fragments).toEqual(minimum === 50
                    ? [{ page: 1, height: 60 }, { page: 2, height: 50 }]
                    : [{ page: 0, height: 40 }, { page: 1, height: Math.min(60, Math.max(40, minimum)) }]);
            }
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each([undefined, 6])('keeps multi-column table hit-testing and logical caret indices aligned (cell spacing: %s)', (cellSpacing) => {
        const T = DataStreamTreeTokenType;
        const texts = [['East', 'Name', '123456789', 'east@example.test'], ['Bank', 'Other', '987654321', 'bank@example.test']];
        const stream = `${T.TABLE_START}${texts.map((row) => `${T.TABLE_ROW_START}${row.map((text) => `${T.TABLE_CELL_START}${text}${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}`).join('')}${T.TABLE_ROW_END}`).join('')}${T.TABLE_END}`;
        const dataStream = `${stream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const widths = [113.4, 94.46666666666664, 151.2, 300.2];
        const univer = new Univer();
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'multi-column-table-caret',
            body: {
                dataStream,
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH ? [{ startIndex, paragraphId: `p-${startIndex}`, paragraphStyle: { lineSpacing: 16, spacingRule: SpacingRule.EXACT } }] : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK ? [{ startIndex, sectionId: `s-${startIndex}` }] : []),
                tables: [{ tableId: 'contacts', startIndex: 0, endIndex: stream.length }],
            },
            tableSource: {
                contacts: {
                    tableId: 'contacts',
                    ...(cellSpacing == null ? {} : { cellSpacing: { v: cellSpacing } }),
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: widths.reduce((sum, width) => sum + width, 0) } },
                    cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 7.2 }, end: { v: 7.2 } },
                    tableColumns: widths.map((width) => ({ size: { type: TableSizeType.SPECIFIED, width: { v: width } } })),
                    tableRows: texts.map((row) => ({ tableCells: row.map(() => ({})), trHeight: { val: { v: 16 }, hRule: TableRowHeightRule.EXACT } })),
                },
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 794, height: 1123 }, marginLeft: 53, marginRight: 53, marginTop: 87, marginBottom: 73 },
        })), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const table = page.skeTables.get('contacts')!;
            for (const [rowIndex, row] of table.rows.entries()) {
                for (const [columnIndex, cell] of row.cells.entries()) {
                    const section = cell.sections[0];
                    const column = section.columns[0];
                    const line = column.lines[0];
                    const divide = line.divides[0];
                    const glyph = divide.glyphGroup[1];
                    const x = page.marginLeft + table.left + cell.left + cell.marginLeft + column.left + divide.left + divide.paddingLeft + glyph.left + glyph.width / 4;
                    const y = page.marginTop + table.top + row.top + cell.marginTop + section.top + line.top + line.lineHeight / 2;
                    const hit = skeleton.findNodeByCoord(new Vector2(x, y), PageLayoutType.VERTICAL, 0, 0);
                    expect(hit?.node === glyph, `cell ${rowIndex},${columnIndex}`).toBe(true);
                    const position = skeleton.findPositionByGlyph(hit!.node, hit!.segmentPage)!;
                    expect(skeleton.findCharIndexByPosition({ ...position, isBack: true })).toBe(dataStream.indexOf(texts[rowIndex][columnIndex]) + 1);
                }
            }
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each([false, true].flatMap((sliced) => [undefined, 7].map((restart) => ({ sliced, restart }))))(
        'selects the section first-page stories with continuing or restarted numbering ($sliced/$restart)',
        ({ sliced, restart }) => {
            mockCanvasTextMetrics();
            const first = `Cover${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
            const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.PAGE_BREAK}${DataStreamTreeTokenType.PARAGRAPH}Third${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
            const dataStream = first + second;
            const story = (text: string) => ({
                dataStream: `${text}\r\n`,
                paragraphs: [{ startIndex: text.length, paragraphId: `${text}-paragraph` }],
                sectionBreaks: [{ startIndex: text.length + 1, sectionId: `${text}-section` }],
            });
            const univer = new Univer();
            const localeService = univer.__getInjector().get(LocaleService);
            const documentModel = univer.__getInjector().createInstance(DocumentDataModel, {
                id: 'continued-section-first-page-stories',
                body: {
                    dataStream,
                    paragraphs: Array.from(dataStream.matchAll(/\r/g), (match, index) => ({
                        startIndex: match.index!,
                        paragraphId: `paragraph-${index}`,
                    })),
                    sectionBreaks: [
                        { sectionId: 'cover', startIndex: first.length - 1 },
                        {
                            sectionId: 'content',
                            startIndex: dataStream.length - 1,
                            sectionType: SectionType.NEXT_PAGE,
                            ...(restart == null ? {} : { pageNumberStart: restart }),
                            useFirstPageHeaderFooter: BooleanNumber.TRUE,
                            firstPageHeaderId: 'first-header',
                            firstPageFooterId: 'first-footer',
                        },
                    ],
                },
                headers: {
                    'default-header': { headerId: 'default-header', body: story('Default header') },
                    'first-header': { headerId: 'first-header', body: story('Section first header') },
                },
                footers: {
                    'default-footer': { footerId: 'default-footer', body: story('Default footer') },
                    'first-footer': { footerId: 'first-footer', body: story('Section first footer') },
                },
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageNumberStart: 9,
                    defaultHeaderId: 'default-header',
                    defaultFooterId: 'default-footer',
                    pageSize: { width: 320, height: 400 },
                    marginTop: 40,
                    marginBottom: 40,
                    marginLeft: 20,
                    marginRight: 20,
                },
            });
            const snapshot = Tools.deepClone(documentModel.getSnapshot());
            const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, documentModel), localeService);
            try {
                if (sliced) {
                    completeIncrementalLayout(skeleton);
                } else {
                    skeleton.calculate();
                }
                const start = restart ?? 10;
                const assertStories = () => {
                    const pages = skeleton.getSkeletonData()!.pages;
                    expect(pages.map((page) => page.pageNumber)).toEqual([9, start, start + 1]);
                    expect(pages.slice(1).map((page) => [page.headerId, page.footerId, page.pageNumberStart])).toEqual([
                        ['first-header', 'first-footer', start],
                        ['default-header', 'default-footer', start],
                    ]);
                };
                assertStories();
                for (const anchor of [first.length + 6, dataStream.length - 2]) {
                    completeIncrementalLayout(skeleton, anchor);
                    assertStories();
                }
                expect(documentModel.getSnapshot()).toEqual(snapshot);
            } finally {
                skeleton.dispose();
                documentModel.dispose();
                univer.dispose();
            }
        }
    );

    // Word COM: PAGEREF on the shared page stays 9. The next page is 10, 1, or 6
    // when the continuous section continues numbering, restarts at 0, or restarts at 5.
    it.each([false, true].flatMap((sliced) => [undefined, 0, 5].flatMap((restart) => [false, true].flatMap((overflow) => [undefined, SectionType.CONTINUOUS, SectionType.NEXT_PAGE].map((followingSection) => ({ sliced, restart, overflow, followingSection }))))))(
        'continues the restarted counter after a section shares its first physical page ($sliced/$restart/$overflow/$followingSection)',
        ({ sliced, restart, overflow, followingSection }) => {
            mockCanvasTextMetrics();
            const first = 'Cover\r\n';
            const shared = followingSection == null ? '' : 'Shared section\r\n';
            const second = `Section start\r${overflow ? 'Filler\r'.repeat(25) : followingSection === SectionType.NEXT_PAGE ? '' : '\f\r'}Next page\r\n`;
            const dataStream = first + shared + second;
            const univer = new Univer();
            const injector = univer.__getInjector();
            const model = injector.createInstance(DocumentDataModel, {
                id: 'continuous-section-restarted-counter',
                body: {
                    dataStream,
                    paragraphs: Array.from(dataStream.matchAll(/\r/g), (match, index) => ({ startIndex: match.index, paragraphId: `paragraph-${index}` })),
                    sectionBreaks: [
                        { startIndex: first.length - 1, sectionId: 'cover', pageNumberStart: 9 },
                        ...(followingSection == null ? [] : [{ startIndex: first.length + shared.length - 1, sectionId: 'shared', sectionType: SectionType.CONTINUOUS, ...(restart == null ? {} : { pageNumberStart: restart }) }]),
                        { startIndex: dataStream.length - 1, sectionId: 'body', sectionType: followingSection ?? SectionType.CONTINUOUS, ...(followingSection != null || restart == null ? {} : { pageNumberStart: restart }) },
                    ],
                },
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 320, height: 400 }, marginTop: 20, marginBottom: 20, marginLeft: 20, marginRight: 20, textStyle: { fs: 20 } },
            });
            const snapshot = Tools.deepClone(model.getSnapshot());
            const skeleton = DocumentSkeleton.create(injector.createInstance(DocumentViewModel, model), injector.get(LocaleService));
            const assertPages = () => {
                const pages = skeleton.getSkeletonData()!.pages;
                expect(pages.length).toBeGreaterThan(1);
                expect(pages[0]).toMatchObject({ sectionId: 'cover', pageNumber: 9 });
                expect(pages.slice(1).map((page) => [page.sectionId, page.pageNumber])).toEqual(pages.slice(1).map((_, index) => ['body', (restart ?? 9) + index + 1]));
            };
            try {
                if (sliced) {
                    completeIncrementalLayout(skeleton);
                } else {
                    skeleton.calculate();
                }
                assertPages();
                for (const anchor of [first.length + 1, dataStream.length - 2]) {
                    completeIncrementalLayout(skeleton, anchor);
                    assertPages();
                }
                expect(model.getSnapshot()).toEqual(snapshot);
            } finally {
                skeleton.dispose();
                model.dispose();
                univer.dispose();
            }
        }
    );

    it.each([false, true].flatMap((sliced) => [undefined, 5].map((restart) => ({ sliced, restart }))))(
        'inherits continuous-section counters on footnote-only continuations ($sliced/$restart)',
        ({ sliced, restart }) => {
            mockCanvasTextMetrics(11, 5);
            const first = 'Cover\r\n';
            const shared = restart == null ? '' : 'Shared section\r\n';
            const dataStream = `${first}${shared}Section note\uFFFC\r\n`;
            const referenceIndex = dataStream.indexOf('\uFFFC');
            const noteStream = `${'Continuation note.\r'.repeat(50)}\n`;
            const univer = new Univer();
            const injector = univer.__getInjector();
            const model = injector.createInstance(DocumentDataModel, {
                id: 'continuous-section-footnote-counter',
                body: {
                    dataStream,
                    paragraphs: Array.from(dataStream.matchAll(/\r/g), (match, index) => ({ startIndex: match.index, paragraphId: `paragraph-${index}` })),
                    sectionBreaks: [
                        { startIndex: first.length - 1, sectionId: 'cover', pageNumberStart: 9 },
                        ...(restart == null ? [] : [{ startIndex: first.length + shared.length - 1, sectionId: 'shared', sectionType: SectionType.CONTINUOUS, pageNumberStart: restart }]),
                        { startIndex: dataStream.length - 1, sectionId: 'body', sectionType: SectionType.CONTINUOUS },
                    ],
                    customRanges: [{ startIndex: referenceIndex, endIndex: referenceIndex, rangeId: 'note', rangeType: CustomRangeType.FOOTNOTE, wholeEntity: true, properties: { noteId: 'note' } }],
                },
                notes: { note: { noteId: 'note', type: 'footnote', body: {
                    dataStream: noteStream,
                    paragraphs: Array.from(noteStream.matchAll(/\r/g), (match, index) => ({ startIndex: match.index, paragraphId: `note-${index}` })),
                    sectionBreaks: [{ startIndex: noteStream.length - 1, sectionId: 'note' }],
                } } },
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 320, height: 400 }, marginTop: 20, marginBottom: 20, marginLeft: 20, marginRight: 20 },
            });
            const snapshot = Tools.deepClone(model.getSnapshot());
            const skeleton = DocumentSkeleton.create(injector.createInstance(DocumentViewModel, model), injector.get(LocaleService));
            const assertPages = () => {
                const pages = skeleton.getSkeletonData()!.pages;
                expect(pages.length).toBeGreaterThan(1);
                expect(pages[0]).toMatchObject({ sectionId: 'cover', pageNumber: 9 });
                expect(pages.slice(1).map((page) => [page.sectionId, page.pageNumber])).toEqual(pages.slice(1).map((_, index) => ['body', (restart ?? 9) + index + 1]));
                expect(pages.slice(1).every((page) => page.notes?.some((note) => note.continued))).toBe(true);
                expect(pages.slice(1).flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)))).toHaveLength(0);
            };
            try {
                if (sliced) {
                    completeIncrementalLayout(skeleton);
                } else {
                    skeleton.calculate();
                }
                assertPages();
                for (const anchor of [first.length + 1, dataStream.length - 2]) {
                    completeIncrementalLayout(skeleton, anchor);
                    assertPages();
                }
                expect(model.getSnapshot()).toEqual(snapshot);
            } finally {
                skeleton.dispose();
                model.dispose();
                univer.dispose();
            }
        }
    );

    it.each([false, true])('applies continuous-section page numbering to an empty explicit-break page (sliced=%s)', (sliced) => {
        const first = `Cover${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.PAGE_BREAK}${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Question presented${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'continuous-section-after-page-break',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: 5, paragraphId: 'cover' },
                    { startIndex: first.length - 2, paragraphId: 'page-boundary' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'question' },
                ],
                sectionBreaks: [
                    { sectionId: 'cover-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'front-matter',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.CONTINUOUS,
                        pageNumberStart: 1,
                        pageNumberFormat: 'lowerRoman',
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const snapshot = Tools.deepClone(documentModel.getSnapshot());
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, documentModel), localeService);
        if (sliced) {
            completeIncrementalLayout(skeleton);
        } else {
            skeleton.calculate();
        }
        const pages = skeleton.getSkeletonData()!.pages;
        expect(pages).toHaveLength(2);
        expect(pages[0]).toMatchObject({ sectionId: 'cover-section', pageNumber: 1 });
        expect(pages[1]).toMatchObject({ sectionId: 'front-matter', pageNumber: 1, pageNumberFormat: 'lowerRoman' });
        expect(documentModel.getSnapshot()).toEqual(snapshot);
        skeleton.dispose();
        documentModel.dispose();
        univer.dispose();
    });

    it.each([
        { sliced: false, sectionType: SectionType.NEXT_PAGE },
        { sliced: true, sectionType: SectionType.NEXT_PAGE },
        { sliced: false, sectionType: SectionType.ODD_PAGE },
        { sliced: true, sectionType: SectionType.ODD_PAGE },
    ])('leaves section parity filler pages completely blank ($sectionType, sliced=$sliced)', ({ sliced, sectionType }) => {
        const first = `First${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'section-page-number-parity',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType,
                        pageNumberStart: sectionType === SectionType.NEXT_PAGE ? 1 : undefined,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                evenAndOddHeaders: BooleanNumber.TRUE,
                defaultHeaderId: 'header',
                evenPageHeaderId: 'header',
                defaultFooterId: 'footer',
                evenPageFooterId: 'footer',
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
            headers: { header: { headerId: 'header', body: { dataStream: 'Header\r\n', paragraphs: [{ startIndex: 6, paragraphId: 'header-p' }] } } },
            footers: { footer: { footerId: 'footer', body: { dataStream: 'Footer\r\n', paragraphs: [{ startIndex: 6, paragraphId: 'footer-p' }] } } },
        });
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, documentModel), localeService);

        if (sliced) {
            completeIncrementalLayout(skeleton);
        } else {
            skeleton.calculate();
        }

        const pages = skeleton.getSkeletonData()!.pages;
        expect(pages.map(({ pageNumber }) => pageNumber)).toEqual([1, 2, sectionType === SectionType.NEXT_PAGE ? 1 : 3]);
        expect(pages[0]).toMatchObject({ headerId: 'header', footerId: 'footer' });
        expect(pages[2]).toMatchObject({ headerId: 'header', footerId: 'footer' });
        expect(pages[1].headerId).toBeFalsy();
        expect(pages[1].footerId).toBeFalsy();
        expect(pages[1].sections.flatMap((section) => section.columns.flatMap((column) => column.lines))).toHaveLength(0);

        skeleton.dispose();
        univer.dispose();
    });

    it.each([{ firstPageNumber: 9, table: false }, { firstPageNumber: 99, table: false }, { firstPageNumber: 99, table: true }])('lays out repeated page fields at $firstPageNumber (table=$table) with per-page geometry and a final page count', ({ firstPageNumber, table }) => {
        mockCanvasTextMetrics(11, 8);
        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        locale.setLocale(LocaleType.EN_US);
        const T = DataStreamTreeTokenType;
        const text = 'x \u001F9\u001E z\r\n';
        const story = table ? `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${text}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}\r\n` : text;
        const offset = table ? 3 : 0;
        const contentWidth = (String(firstPageNumber).length + 4) * 8;
        const snapshot: IDocumentData = {
            id: 'page-fields-layout',
            tableSource: table
                ? { table: {
                    tableId: 'table',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: contentWidth } },
                    cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                    tableRows: [{ tableCells: [{}], trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO } }],
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: contentWidth } } }],
                } }
                : undefined,
            body: { dataStream: 'A\rB\r\n', paragraphs: [
                { paragraphId: 'p1', startIndex: 1 },
                { paragraphId: 'p2', startIndex: 3, paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
            ] },
            headers: { header: { headerId: 'header', body: {
                dataStream: story,
                paragraphs: [...story.matchAll(/\r/g)].map((match, index) => ({ paragraphId: `hp-${index}`, startIndex: match.index })),
                sectionBreaks: [...story.matchAll(/\n/g)].map((match, index) => ({ sectionId: `hs-${index}`, startIndex: match.index })),
                tables: table ? [{ tableId: 'table', startIndex: 0, endIndex: story.length - 2 }] : [],
                customRanges: [{ rangeId: 'page', rangeType: CustomRangeType.FIELD, startIndex: offset + 2, endIndex: offset + 4, wholeEntity: false, properties: { fieldType: 'PAGE' } }],
            } } },
            footers: { footer: { footerId: 'footer', body: {
                dataStream: '\u001F999\u001E\r\n',
                paragraphs: [{ paragraphId: 'fp', startIndex: 5 }],
                customRanges: [{ rangeId: 'count', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: 4, wholeEntity: false, properties: { fieldType: 'NUMPAGES' } }],
            } } },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageNumberStart: firstPageNumber,
                pageSize: { width: contentWidth + 32, height: 400 },
                marginLeft: 16,
                marginRight: 16,
                marginTop: 60,
                marginBottom: 60,
                marginHeader: 5,
                marginFooter: 5,
                textStyle: { ff: 'Arial', fs: 11 },
                defaultHeaderId: 'header',
                defaultFooterId: 'footer',
            },
        };
        const main = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, univer.__getInjector().createInstance(DocumentDataModel, snapshot)), locale);
        const incremental = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, univer.__getInjector().createInstance(DocumentDataModel, snapshot)), locale);
        try {
            main.calculate();
            const generation = incremental.startIncrementalLayout();
            let steps = 0;
            while (!incremental.stepIncrementalLayout(generation, 8, 1).complete) {
                expect(++steps).toBeLessThan(100);
            }
            expect(normalizeSkeleton(incremental.getSkeletonData())).toEqual(normalizeSkeleton(main.getSkeletonData()));
            const data = main.getSkeletonData()!;
            expect(data.pages).toHaveLength(2);
            const pages = data.pages.map((page) => data.skeHeaders.get('header')!.get(page.headerLayoutKey!)!);
            expect(pages[0]).not.toBe(pages[1]);
            const textPages = table ? pages.map((page) => [...page.skeTables.values()][0].rows[0].cells[0]) : pages;
            const lines = textPages.map((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)));
            expect(lines[0]).toHaveLength(1);
            expect(lines[1]).toHaveLength(2);
            const glyphs = textPages.map((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup)))));
            expect(glyphs[0].find((glyph) => glyph.content === String(firstPageNumber))).toBeDefined();
            const next = glyphs[1].find((glyph) => glyph.content === String(firstPageNumber + 1))!;
            expect(next).toBeDefined();
            expect(next.width).toBeGreaterThan(glyphs[0].find((glyph) => glyph.content === String(firstPageNumber))!.width);
            expect(main.findNodeByCharIndex(offset + 3, 'header', 1)?.content).toBe(String(firstPageNumber + 1));
            for (const page of data.pages) {
                const footer = data.skeFooters.get('footer')!.get(page.footerLayoutKey!)!;
                const contents = footer.sections[0].columns[0].lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content))).join('');
                expect(contents.replace(/[\u001E\u001F\r]/g, '')).toBe('2');
            }
        } finally {
            main.dispose();
            incremental.dispose();
            univer.dispose();
        }
    });

    it.each([false, true].flatMap((incremental) => [
        { incremental, contextual: true, spaceBefore: 0, lastSpace: 0, height: 40, textTops: [0, 20], borderWidth: 0, padding: 0 },
        { incremental, contextual: false, spaceBefore: 0, lastSpace: 12, height: 64, textTops: [0, 32], borderWidth: 0, padding: 0 },
        { incremental, contextual: true, spaceBefore: 0, lastSpace: 12, height: 52, textTops: [0, 20], borderWidth: 0, padding: 0 },
        { incremental, contextual: true, spaceBefore: 8, lastSpace: 12, height: 60, textTops: [8, 28], borderWidth: 0, padding: 0 },
        { incremental, contextual: true, spaceBefore: 0, lastSpace: 0, height: 40, textTops: [0, 20], borderWidth: 4, padding: 0 },
        { incremental, contextual: true, spaceBefore: 0, lastSpace: 0, height: 40, textTops: [0, 20], borderWidth: 4, padding: 8 },
        { incremental, contextual: true, spaceBefore: 0, lastSpace: 0, height: 40, textTops: [0, 20], borderWidth: 4, padding: null },
    ].flatMap((testCase) => (testCase.borderWidth === 4 && testCase.padding === 0 ? [600, 60] : [600])
        .map((pageHeight) => ({ ...testCase, pageHeight })))))('matches Word cell paragraph spacing (incremental: $incremental, contextual: $contextual, before: $spaceBefore, after: $lastSpace, border: $borderWidth, padding: $padding, page: $pageHeight)', ({ incremental, contextual, spaceBefore, lastSpace, height, textTops, borderWidth, padding, pageHeight }) => {
        // Protobuf JSON omits numeric zero values in imported margin units.
        const verticalPadding = padding === null ? JSON.parse('{}') : { v: padding };
        const T = DataStreamTreeTokenType;
        const cellStream = `${T.TABLE_CELL_START}A${T.PARAGRAPH}B${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}`;
        const rowStream = `${T.TABLE_ROW_START}${cellStream}${T.TABLE_ROW_END}`;
        const tableStream = `${T.TABLE_START}${rowStream}${rowStream}${T.TABLE_END}`;
        const dataStream = `${tableStream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const univer = new Univer();
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'contextual-table-spacing',
            body: {
                dataStream,
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH
                    ? [{
                        startIndex,
                        paragraphId: `p-${startIndex}`,
                        styleId: 'List',
                        paragraphStyle: {
                            spacingRule: SpacingRule.EXACT,
                            lineSpacing: 20,
                            contextualSpacing: contextual ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                            spaceAbove: { v: spaceBefore },
                            spaceBelow: { v: dataStream[startIndex - 1] === 'A' ? 12 : lastSpace },
                        },
                    }]
                    : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK
                    ? [{
                        startIndex,
                        sectionId: `s-${startIndex}`,
                    }]
                    : []),
                tables: [{ tableId: 'list-table', startIndex: 0, endIndex: tableStream.length }],
            },
            tableSource: {
                'list-table': {
                    tableId: 'list-table',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
                    tableRows: [0, 1].map(() => ({
                        tableCells: [{
                            borderTop: { width: { v: borderWidth }, color: { rgb: '#000000' } },
                            borderBottom: { width: { v: borderWidth }, color: { rgb: '#000000' } },
                        }],
                        trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO },
                    })),
                    size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
                    cellMargin: { top: verticalPadding, bottom: verticalPadding, start: { v: 0 }, end: { v: 0 } },
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 400, height: pageHeight },
                marginTop: 0,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
            },
        });
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, model), univer.__getInjector().get(LocaleService));
        try {
            if (incremental) {
                completeIncrementalLayout(skeleton);
            } else {
                skeleton.calculate();
            }
            const tables = skeleton.getSkeletonData()!.pages.flatMap((page) => [...page.skeTables.values()]);
            const rowHeight = height + borderWidth + (padding ?? 0) * 2;
            expect(tables.map((table) => ({ height: table.height, rows: table.rows.map((row) => ({ index: row.index, height: row.height })) })))
                .toEqual(pageHeight === 60
                    ? [0, 1].map((index) => ({ height: rowHeight + borderWidth, rows: [{ index, height: rowHeight }] }))
                    : [{ height: rowHeight * 2 + borderWidth, rows: [0, 1].map((index) => ({ index, height: rowHeight })) }]);
            for (const table of tables) {
                // Word reserves the outer halves outside the first/last row centreline.
                expect(table.height).toBe(rowHeight * table.rows.length + borderWidth);
                expect(table.height).toBeLessThanOrEqual(pageHeight);
                expect(table.rows.map((row) => row.top)).toEqual(table.rows.map((_, index) => borderWidth / 2 + rowHeight * index));
            }
            expect(tables.flatMap((table) => table.rows.map((row) => row.index))).toEqual([0, 1]);
            for (const row of tables.flatMap((table) => table.rows)) {
                expect(row.height).toBe(rowHeight);
                const cell = row.cells[0];
                expect(cell.height).toBe(height);
                expect(cell.marginTop).toBe((padding ?? 0) + borderWidth / 2);
                expect(cell.marginBottom).toBe((padding ?? 0) + borderWidth / 2);
                const lines = cell.sections[0].columns[0].lines;
                expect(lines.map((line) => line.top + line.marginTop)).toEqual(textTops);
                expect(lines.map((line) => line.spaceBelowApply)).toEqual([contextual ? 0 : 12, lastSpace]);
            }
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each([false, true].flatMap((incremental) => [
        ...[0, 40, 50, 80].map((minimum) => ({ incremental, minimum, repeatHeader: false, lineCount: 4 })),
        ...[4, 8].map((lineCount) => ({ incremental, minimum: 0, repeatHeader: true, lineCount })),
    ]))('reserves row minimum and continuation headers when splitting ($incremental/$minimum/$repeatHeader/$lineCount)', ({ incremental, minimum, repeatHeader, lineCount }) => {
        mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const rows = ['Before\r', Array.from({ length: lineCount }, (_, index) => `Line ${index + 1}\r`).join('')];
        const stream = `${T.TABLE_START}${rows.map((text) => `${T.TABLE_ROW_START}${T.TABLE_CELL_START}${text}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}`).join('')}${T.TABLE_END}`;
        const dataStream = `${stream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const univer = new Univer();
        const model = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'row-start-minimum',
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 300, height: 60 },
                marginTop: 0,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
                paragraphLineGapDefault: 0,
            },
            body: {
                dataStream,
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH
                    ? [{ startIndex, paragraphId: `p-${startIndex}`, paragraphStyle: {
                        lineSpacing: 20,
                        spacingRule: SpacingRule.EXACT,
                        widowControl: BooleanNumber.FALSE,
                        spaceAbove: { v: 0 },
                        spaceBelow: { v: 0 },
                    } }]
                    : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK ? [{ startIndex, sectionId: `s-${startIndex}` }] : []),
                tables: [{ tableId: 'minimum', startIndex: 0, endIndex: stream.length }],
            },
            tableSource: {
                minimum: {
                    tableId: 'minimum',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
                    cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                    tableRows: rows.map((_, index) => ({
                        cantSplit: BooleanNumber.FALSE,
                        repeatHeaderRow: repeatHeader && index === 0 ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                        tableCells: [{}],
                        trHeight: { val: { v: index === 0 ? 0 : minimum }, hRule: TableRowHeightRule.AT_LEAST },
                    })),
                },
            },
        });
        const before = JSON.stringify(model.getSnapshot());
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, model), univer.__getInjector().get(LocaleService));
        try {
            if (incremental) {
                completeIncrementalLayout(skeleton);
            } else {
                skeleton.calculate();
            }
            const fragments = skeleton.getSkeletonData()!.pages.flatMap((page, pageIndex) => [...page.skeTables.values()]
                .flatMap((table) => table.rows.filter((row) => row.index === 1).map((row) => ({ page: pageIndex, height: row.height }))));
            if (repeatHeader) {
                expect(fragments).toEqual(Array.from({ length: lineCount / 2 }, (_, page) => ({ page, height: 40 })));
                const tables = skeleton.getSkeletonData()!.pages.flatMap((page) => [...page.skeTables.values()]);
                expect(tables).toHaveLength(lineCount / 2);
                for (const [index, table] of tables.entries()) {
                    expect(table.rows.map((row) => row.index)).toEqual([0, 1]);
                    expect(table.height).toBe(60);
                    if (index > 0) {
                        expect(table.rows[0].isRepeatRow).toBe(true);
                    }
                }
                const cellText = tables.flatMap((table) => table.rows[1].cells.flatMap((cell) => cell.sections.flatMap((section) => section.columns.flatMap((column) => column.lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content))))))).join('');
                expect(cellText).toBe(rows[1]);
            } else {
                expect(fragments).toEqual(minimum === 50
                    ? [{ page: 1, height: 60 }, { page: 2, height: 50 }]
                    : [{ page: 0, height: 40 }, { page: 1, height: Math.min(60, Math.max(40, minimum)) }]);
            }
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it('keeps multi-column table hit-testing and logical caret indices aligned', () => {
        const T = DataStreamTreeTokenType;
        const texts = [['East', 'Name', '123456789', 'east@example.test'], ['Bank', 'Other', '987654321', 'bank@example.test']];
        const stream = `${T.TABLE_START}${texts.map((row) => `${T.TABLE_ROW_START}${row.map((text) => `${T.TABLE_CELL_START}${text}${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}`).join('')}${T.TABLE_ROW_END}`).join('')}${T.TABLE_END}`;
        const dataStream = `${stream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const widths = [113.4, 94.46666666666664, 151.2, 300.2];
        const univer = new Univer();
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'multi-column-table-caret',
            body: {
                dataStream,
                paragraphs: Array.from(dataStream).flatMap((token, startIndex) => token === T.PARAGRAPH ? [{ startIndex, paragraphId: `p-${startIndex}`, paragraphStyle: { lineSpacing: 16, spacingRule: SpacingRule.EXACT } }] : []),
                sectionBreaks: Array.from(dataStream).flatMap((token, startIndex) => token === T.SECTION_BREAK ? [{ startIndex, sectionId: `s-${startIndex}` }] : []),
                tables: [{ tableId: 'contacts', startIndex: 0, endIndex: stream.length }],
            },
            tableSource: {
                contacts: {
                    tableId: 'contacts',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: widths.reduce((sum, width) => sum + width, 0) } },
                    cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 7.2 }, end: { v: 7.2 } },
                    tableColumns: widths.map((width) => ({ size: { type: TableSizeType.SPECIFIED, width: { v: width } } })),
                    tableRows: texts.map((row) => ({ tableCells: row.map(() => ({})), trHeight: { val: { v: 16 }, hRule: TableRowHeightRule.EXACT } })),
                },
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 794, height: 1123 }, marginLeft: 53, marginRight: 53, marginTop: 87, marginBottom: 73 },
        })), univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const table = page.skeTables.get('contacts')!;
            for (const [rowIndex, row] of table.rows.entries()) {
                for (const [columnIndex, cell] of row.cells.entries()) {
                    const section = cell.sections[0];
                    const column = section.columns[0];
                    const line = column.lines[0];
                    const divide = line.divides[0];
                    const glyph = divide.glyphGroup[1];
                    const x = page.marginLeft + table.left + cell.left + cell.marginLeft + column.left + divide.left + divide.paddingLeft + glyph.left + glyph.width / 4;
                    const y = page.marginTop + table.top + row.top + cell.marginTop + section.top + line.top + line.lineHeight / 2;
                    const hit = skeleton.findNodeByCoord(new Vector2(x, y), PageLayoutType.VERTICAL, 0, 0);
                    expect(hit?.node === glyph, `cell ${rowIndex},${columnIndex}`).toBe(true);
                    const position = skeleton.findPositionByGlyph(hit!.node, hit!.segmentPage)!;
                    expect(skeleton.findCharIndexByPosition({ ...position, isBack: true })).toBe(dataStream.indexOf(texts[rowIndex][columnIndex]) + 1);
                }
            }
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it('DOCX golden e2e preserves physical page parity when an even-and-odd section restarts numbering', () => {
        const first = `First${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const second = `Second${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        const documentModel = univer.__getInjector().createInstance(DocumentDataModel, {
            id: 'section-page-number-parity',
            body: {
                dataStream: `${first}${second}`,
                paragraphs: [
                    { startIndex: first.length - 2, paragraphId: 'first-paragraph' },
                    { startIndex: first.length + second.length - 2, paragraphId: 'second-paragraph' },
                ],
                sectionBreaks: [
                    { sectionId: 'first-section', startIndex: first.length - 1 },
                    {
                        sectionId: 'second-section',
                        startIndex: first.length + second.length - 1,
                        sectionType: SectionType.NEXT_PAGE,
                        pageNumberStart: 1,
                        evenAndOddHeaders: 1,
                    },
                ],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 400 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = DocumentSkeleton.create(univer.__getInjector().createInstance(DocumentViewModel, documentModel), localeService);

        skeleton.calculate();

        expect(skeleton.getSkeletonData()?.pages.map(({ pageNumber }) => pageNumber)).toEqual([1, 2, 1]);

        skeleton.dispose();
        univer.dispose();
    });

    it.each([false, true])('breaks the 8-paragraph SimSun grid repro at exact font-size boundaries (incremental: %s)', (incremental) => {
        Reflect.set(FontCache, '_context', null);
        FontCache.invalidateMetrics(() => true);
        const metrics = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
            font: '',
            measureText(this: CanvasRenderingContext2D, text: string) {
                const size = this.font.match(/([\d.]+)(px|pt)/);
                const em = size ? Number(size[1]) * (size[2] === 'pt' ? 4 / 3 : 1) : 12;
                return {
                    width: text.length * em * 0.5,
                    fontBoundingBoxAscent: em * 220 / 256,
                    fontBoundingBoxDescent: em * 36 / 256,
                    actualBoundingBoxAscent: em * 220 / 256,
                    actualBoundingBoxDescent: em * 36 / 256,
                };
            },
        } as unknown as CanvasRenderingContext2D);

        const buildRepro = (usableHeightPt: number, lastFontSize: number) => {
            const lines = Array.from({ length: 8 }, (_, index) => `示例项目 ${index + 1}\t${index + 1}`);
            const dataStream = `${lines.join('\r')}\r\n`;
            const paragraphs: IParagraph[] = [];
            const textRuns = [];
            let offset = 0;
            for (let i = 0; i < lines.length; i++) {
                const end = offset + lines[i].length;
                paragraphs.push({
                    startIndex: end,
                    paragraphId: `p-${i + 1}`,
                    paragraphStyle: {
                        lineSpacing: 1,
                        spacingRule: SpacingRule.AUTO,
                        snapToGrid: BooleanNumber.TRUE,
                        widowControl: BooleanNumber.FALSE,
                        spaceAbove: { v: 0 },
                        spaceBelow: { v: 0 },
                        tabStops: [{ offset: 240 / 0.75, alignment: TabStopAlignment.END }],
                    },
                });
                textRuns.push({
                    st: offset,
                    ed: end + 1,
                    ts: { ff: 'SimSun', fs: i === lines.length - 1 ? lastFontSize : (i % 3 === 0 ? 12 : 9) },
                });
                offset = end + 1;
            }
            return createParagraphLayoutTestBed('', {
                body: {
                    dataStream,
                    paragraphs,
                    textRuns,
                    sectionBreaks: [{
                        startIndex: dataStream.length - 1,
                        sectionId: 'grid-section',
                        gridType: GridType.LINES,
                        linePitch: 16.3 / 0.75,
                    }],
                },
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    compatibilitySettings: { compatibilityMode: '15' },
                    pageSize: { width: 300 / 0.75, height: 240 / 0.75 },
                    marginTop: 30 / 0.75,
                    marginBottom: (210 - usableHeightPt) / 0.75,
                    marginLeft: 25 / 0.75,
                    marginRight: 25 / 0.75,
                    textStyle: { ff: 'SimSun', fs: 9 },
                },
            });
        };

        try {
            const cases: ReadonlyArray<readonly [number, number, readonly number[]]> = [
                [9, 128.05, [7, 1]],
                [9, 128.1, [8]],
                [11, 129.35, [7, 1]],
                [11, 129.4, [8]],
            ];
            for (const [lastFontSize, usableHeightPt, expectedPageLines] of cases) {
                const bed = buildRepro(usableHeightPt, lastFontSize);
                const skeleton = bed.injector.get(DocumentSkeleton);
                if (incremental) {
                    completeIncrementalLayout(skeleton);
                } else {
                    skeleton.calculate();
                }
                const pageLineCounts = skeleton.getSkeletonData()!.pages.map((page) =>
                    page.sections.reduce((sum, section) =>
                        sum + section.columns.reduce((colSum, col) => colSum + col.lines.length, 0), 0)
                );
                expect(pageLineCounts).toEqual(expectedPageLines);
            }
        } finally {
            metrics.mockRestore();
            Reflect.set(FontCache, '_context', null);
            FontCache.invalidateMetrics(() => true);
        }
    });

    it.each([false, true])('matches Word 1-twip page-fit thresholds for AT_LEAST spacing on a document grid (incremental: %s)', (incremental) => {
        Reflect.set(FontCache, '_context', null);
        FontCache.invalidateMetrics(() => true);
        const metrics = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
            font: '',
            measureText(this: CanvasRenderingContext2D, text: string) {
                const size = this.font.match(/([\d.]+)(px|pt)/);
                const em = size ? Number(size[1]) * (size[2] === 'pt' ? 4 / 3 : 1) : 12;
                return {
                    width: text.length * em * 0.5,
                    fontBoundingBoxAscent: em * 220 / 256,
                    fontBoundingBoxDescent: em * 36 / 256,
                    actualBoundingBoxAscent: em * 220 / 256,
                    actualBoundingBoxDescent: em * 36 / 256,
                };
            },
        } as unknown as CanvasRenderingContext2D);

        interface IAtLeastGridCase {
            minPt: number;
            snapToGrid: BooleanNumber;
            mixedRuns?: boolean;
            failPt: number;
            fitPt: number;
        }

        const buildAtLeastRepro = (usableHeightPt: number, item: IAtLeastGridCase) => {
            const lines = Array.from({ length: 8 }, (_, index) => `示例项目 ${index + 1}\t${index + 1}`);
            const dataStream = `${lines.join('\r')}\r\n`;
            const paragraphs: IParagraph[] = [];
            const textRuns = [];
            let offset = 0;
            for (let i = 0; i < lines.length; i++) {
                const end = offset + lines[i].length;
                const isLast = i === lines.length - 1;
                paragraphs.push({
                    startIndex: end,
                    paragraphId: `p-${i + 1}`,
                    paragraphStyle: {
                        lineSpacing: isLast ? item.minPt / 0.75 : 1,
                        spacingRule: isLast ? SpacingRule.AT_LEAST : SpacingRule.AUTO,
                        snapToGrid: isLast ? item.snapToGrid : BooleanNumber.TRUE,
                        widowControl: BooleanNumber.FALSE,
                        spaceAbove: { v: 0 },
                        spaceBelow: { v: 0 },
                        tabStops: [{ offset: 240 / 0.75, alignment: TabStopAlignment.END }],
                    },
                });
                if (isLast && item.mixedRuns) {
                    const splitAt = offset + 3;
                    textRuns.push(
                        { st: offset, ed: splitAt, ts: { ff: 'SimSun', fs: 9 } },
                        { st: splitAt, ed: end + 1, ts: { ff: 'SimSun', fs: 12 } }
                    );
                } else {
                    textRuns.push({
                        st: offset,
                        ed: end + 1,
                        ts: { ff: 'SimSun', fs: isLast ? 9 : (i % 3 === 0 ? 12 : 9) },
                    });
                }
                offset = end + 1;
            }
            return createParagraphLayoutTestBed('', {
                body: {
                    dataStream,
                    paragraphs,
                    textRuns,
                    sectionBreaks: [{
                        startIndex: dataStream.length - 1,
                        sectionId: 'grid-section',
                        gridType: GridType.LINES,
                        linePitch: 16.3 / 0.75,
                    }],
                },
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    compatibilitySettings: { compatibilityMode: '15' },
                    pageSize: { width: 300 / 0.75, height: 240 / 0.75 },
                    marginTop: 30 / 0.75,
                    marginBottom: (210 - usableHeightPt) / 0.75,
                    marginLeft: 25 / 0.75,
                    marginRight: 25 / 0.75,
                    textStyle: { ff: 'SimSun', fs: 9 },
                },
            });
        };

        try {
            const cases: ReadonlyArray<IAtLeastGridCase> = [
                { minPt: 10, snapToGrid: BooleanNumber.TRUE, failPt: 128.05, fitPt: 128.1 },
                { minPt: 16, snapToGrid: BooleanNumber.TRUE, failPt: 128.05, fitPt: 128.1 },
                { minPt: 20, snapToGrid: BooleanNumber.TRUE, failPt: 131.75, fitPt: 131.8 },
                { minPt: 30, snapToGrid: BooleanNumber.TRUE, failPt: 141.75, fitPt: 141.8 },
                { minPt: 35, snapToGrid: BooleanNumber.TRUE, failPt: 146.75, fitPt: 146.8 },
                { minPt: 16, snapToGrid: BooleanNumber.FALSE, failPt: 130.05, fitPt: 130.1 },
                { minPt: 20, snapToGrid: BooleanNumber.TRUE, mixedRuns: true, failPt: 133.7, fitPt: 133.75 },
            ];
            for (const item of cases) {
                for (const [usableHeightPt, expectedPageLines] of [[item.failPt, [7, 1]], [item.fitPt, [8]]] as const) {
                    const bed = buildAtLeastRepro(usableHeightPt, item);
                    const skeleton = bed.injector.get(DocumentSkeleton);
                    if (incremental) {
                        completeIncrementalLayout(skeleton);
                    } else {
                        skeleton.calculate();
                    }
                    const pageLineCounts = skeleton.getSkeletonData()!.pages.map((page) =>
                        page.sections.reduce((sum, section) =>
                            sum + section.columns.reduce((colSum, col) => colSum + col.lines.length, 0), 0)
                    );
                    expect(pageLineCounts).toEqual(expectedPageLines);
                }
            }
        } finally {
            metrics.mockRestore();
            Reflect.set(FontCache, '_context', null);
            FontCache.invalidateMetrics(() => true);
        }
    });

    it('keeps natural top leading inside the body margin for non-grid multiple auto line spacing', () => {
        Reflect.set(FontCache, '_context', null);
        FontCache.invalidateMetrics(() => true);
        const metrics = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
            font: '',
            measureText(this: CanvasRenderingContext2D, text: string) {
                const size = this.font.match(/([\d.]+)(px|pt)/);
                const em = size ? Number(size[1]) * (size[2] === 'pt' ? 4 / 3 : 1) : 12;
                return {
                    width: text.length * em * 0.5,
                    fontBoundingBoxAscent: em * 220 / 256,
                    fontBoundingBoxDescent: em * 36 / 256,
                    actualBoundingBoxAscent: em * 220 / 256,
                    actualBoundingBoxDescent: em * 36 / 256,
                };
            },
        } as unknown as CanvasRenderingContext2D);

        const buildDoc = (usableHeightPx: number) => {
            const dataStream = 'First\rSecond\r\n';
            return createParagraphLayoutTestBed('', {
                body: {
                    dataStream,
                    paragraphs: [
                        {
                            startIndex: 5,
                            paragraphId: 'p1',
                            paragraphStyle: { lineSpacing: 1, spacingRule: SpacingRule.AUTO, snapToGrid: BooleanNumber.FALSE },
                        },
                        {
                            startIndex: 12,
                            paragraphId: 'p2',
                            paragraphStyle: { lineSpacing: 2, spacingRule: SpacingRule.AUTO, snapToGrid: BooleanNumber.FALSE },
                        },
                    ],
                    textRuns: [{ st: 0, ed: dataStream.length, ts: { ff: 'SimSun', fs: 12 } }],
                    sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 's1' }],
                },
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    compatibilitySettings: { compatibilityMode: '15' },
                    pageSize: { width: 300, height: usableHeightPx + 40 },
                    marginTop: 20,
                    marginBottom: 20,
                    marginLeft: 20,
                    marginRight: 20,
                    textStyle: { ff: 'SimSun', fs: 12 },
                },
            });
        };

        try {
            // 12pt SimSun: contentHeight = 16px, normalLineHeight = 20.8px (fontLeading = 4.8px).
            // Line 1 takes 20.8px; line 2 needs 20.8px (including natural top & bottom leading),
            // NOT just contentHeight (16px). Threshold is 41.6px.
            for (const [usableHeightPx, expectedPages] of [[40, 2], [42, 1]] as const) {
                const bed = buildDoc(usableHeightPx);
                const skeleton = bed.injector.get(DocumentSkeleton);
                skeleton.calculate();
                expect(skeleton.getSkeletonData()!.pages).toHaveLength(expectedPages);
            }
        } finally {
            metrics.mockRestore();
            Reflect.set(FontCache, '_context', null);
            FontCache.invalidateMetrics(() => true);
        }
    });

    it('moves a short paragraph-anchored wrapped table whole to column 2 after existing column 1 text', () => {
        mockCanvasTextMetrics();
        const bed = createUnequalColumnTableTestBed({
            columnWidths: [100, 160],
            beforeTable: 'First\rSecond\rThird\rFourth\r',
            pageHeight: 150,
            heights: [40, 40],
            textWrap: TableTextWrapType.WRAP,
            align: TableAlignmentType.START,
        });
        const skeleton = bed.injector.get(DocumentSkeleton);
        skeleton.calculate();
        const [page] = skeleton.getSkeletonData()!.pages;
        const tables = [...page.skeTables.values()];
        expect(tables).toHaveLength(1);
        expect(tables[0].height).toBe(80);
        expect(tables[0].left).toBeGreaterThanOrEqual(120);
    });

    it.each([
        { relativeFromH: ObjectRelativeFromH.PAGE, mode: '15', expectedWidth: 60 },
        { relativeFromH: ObjectRelativeFromH.MARGIN, mode: '15', expectedWidth: 60 },
        { relativeFromH: ObjectRelativeFromH.PAGE, mode: '14', expectedWidth: 69 },
        { relativeFromH: ObjectRelativeFromH.MARGIN, mode: '14', expectedWidth: 69 },
    ])('uses the section percentage basis for a wrapped table ($relativeFromH, Word mode $mode)', ({ relativeFromH, mode, expectedWidth }) => {
        mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const dataStream = `${tableStream}\r\n`;
        const bed = createParagraphLayoutTestBed('', {
            body: {
                dataStream,
                paragraphs: [{ startIndex: tableStream.indexOf('\r'), paragraphId: 'cell-p' }],
                sectionBreaks: [
                    { startIndex: tableStream.indexOf('\n'), sectionId: 'cell-s' },
                    {
                        startIndex: dataStream.length - 1,
                        sectionId: 'body-s',
                        columnProperties: [
                            { width: 160, paddingEnd: 20 },
                            { width: 100, paddingEnd: 0 },
                        ],
                    },
                ],
                tables: [{ tableId: 'wide-float', startIndex: 0, endIndex: tableStream.length }],
            },
            tableSource: {
                'wide-float': {
                    tableId: 'wide-float',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.WRAP,
                    position: {
                        positionH: { relativeFrom: relativeFromH, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    cellMargin: { start: { v: 5 }, end: { v: 10 } },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 60, u: NumberUnitType.PERCENT } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 100 } } }],
                    tableRows: [{
                        tableCells: [{}],
                        trHeight: { val: { v: 40 }, hRule: TableRowHeightRule.EXACT },
                    }],
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                compatibilitySettings: { compatibilityMode: mode },
                pageSize: { width: 320, height: 240 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const skeleton = bed.injector.get(DocumentSkeleton);
        skeleton.calculate();
        const table = skeleton.getSkeletonData()!.pages[0].skeTables.get('wide-float')!;
        expect(table.width).toBeCloseTo(expectedWidth);
    });
});

describe('modern heading collapse', () => {
    it('retains the visible layout until a fold generation fills the viewport, including interrupted reversals', () => {
        const univer = new Univer();
        const content = Array.from({ length: 100 }, (_, index) => `Paragraph ${index} fills the document.\r`).join('');
        const model = createDocumentModelWithStyle(content, {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        model.getBody()!.paragraphs = [...content.matchAll(/\r/g)].map((match, index) => ({ startIndex: match.index, paragraphId: `paragraph-${index}` }));
        const paragraphs = model.getBody()!.paragraphs!;
        paragraphs[40].paragraphStyle = { namedStyleType: NamedStyleType.HEADING_1 };
        paragraphs[60].paragraphStyle = { namedStyleType: NamedStyleType.HEADING_1 };
        const view = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(view, univer.__getInjector().get(LocaleService));
        skeleton.calculate();
        const baseline = skeleton.getSkeletonData()!;
        const baselineGeometry = normalizeSkeleton(baseline);
        const minimumPublicationHeight = baseline.pages[0].height * 0.65;
        try {
            for (const collapsed of [true, false, true, false]) {
                paragraphs[40].headingCollapsed = collapsed;
                view.reset(model);
                const previous = skeleton.getSkeletonData();
                const generation = skeleton.startIncrementalLayout({
                    reason: 'edit',
                    anchor: paragraphs[40].startIndex,
                    minimumPublicationHeight,
                });
                let published = false;
                for (let step = 0; step < 150; step++) {
                    const progress = skeleton.stepIncrementalLayout(generation, 0, 1);
                    if (!progress.didPublish) {
                        expect(skeleton.getSkeletonData()).toBe(previous);
                    } else {
                        published = true;
                        expect(progress.anchorReady).toBe(true);
                        expect(progress.complete).toBe(false);
                        expect(skeleton.getSkeletonData()!.pages[0].height).toBeGreaterThanOrEqual(minimumPublicationHeight);
                        expect(skeleton.findNodePositionByCharIndex(paragraphs[60].startIndex - 1)).toBeDefined();
                        break;
                    }
                }
                expect(published).toBe(true);
                skeleton.cancelIncrementalLayout(generation);
            }
            completeIncrementalLayout(skeleton, paragraphs[40].startIndex);
            expect(normalizeSkeleton(skeleton.getSkeletonData())).toEqual(baselineGeometry);
        } finally {
            skeleton.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it.each([false, true])('omits folded content from geometry and preserves model offsets (incremental: %s)', (incremental) => {
        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        const model = new DocumentDataModel({
            id: 'fold-layout',
            documentStyle: { documentFlavor: DocumentFlavor.MODERN, pageSize: { width: 400, height: Number.POSITIVE_INFINITY } },
            body: {
                dataStream: 'Parent\rChild\rHidden text\rPeer\rTail\r\n',
                paragraphs: [
                    { startIndex: 6, paragraphId: 'parent', headingCollapsed: true, paragraphStyle: { namedStyleType: NamedStyleType.HEADING_1 } },
                    { startIndex: 12, paragraphId: 'child', headingCollapsed: true, paragraphStyle: { namedStyleType: NamedStyleType.HEADING_2 } },
                    { startIndex: 24, paragraphId: 'hidden' },
                    { startIndex: 29, paragraphId: 'peer', paragraphStyle: { namedStyleType: NamedStyleType.HEADING_1 } },
                    { startIndex: 34, paragraphId: 'tail' },
                ],
                sectionBreaks: [{ startIndex: 35, sectionId: 'section' }],
            },
        });
        const view = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(view, locale);
        const layout = () => {
            if (incremental) {
                completeIncrementalLayout(skeleton, 6);
            } else {
                skeleton.calculate();
            }
        };
        try {
            layout();
            const paragraphs = () => skeleton.getSkeletonData()!.pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines.map((line) => line.paragraphIndex))));
            expect(paragraphs()).toEqual([6, 29, 34]);
            expect(skeleton.findNodePositionByCharIndex(15)).toBeUndefined();
            expect(skeleton.findNodeByCharIndex(25)?.content).toBe('P');
            const collapsedHeight = skeleton.getSkeletonData()!.pages[0].height;
            model.getBody()!.paragraphs![0].headingCollapsed = false;
            view.reset(model);
            skeleton.makeDirty(true);
            layout();
            expect(paragraphs()).toEqual([6, 12, 29, 34]);
            expect(skeleton.findNodePositionByCharIndex(15)).toBeUndefined();
            model.getBody()!.paragraphs![1].headingCollapsed = false;
            view.reset(model);
            skeleton.makeDirty(true);
            layout();
            expect(paragraphs()).toEqual([6, 12, 24, 29, 34]);
            expect(skeleton.findNodePositionByCharIndex(15)).toBeDefined();
            expect(skeleton.getSkeletonData()!.pages[0].height).toBeGreaterThan(collapsedHeight);
            if (incremental) {
                model.getBody()!.paragraphs![0].headingCollapsed = true;
                view.reset(model);
                const generation = skeleton.startIncrementalLayout({ reason: 'edit', anchor: 6 });
                skeleton.stepIncrementalLayout(generation, 0, 1);
                skeleton.cancelIncrementalLayout(generation);
                completeIncrementalLayout(skeleton, 6);
                expect(paragraphs()).toEqual([6, 29, 34]);
            }
            expect(model.getBody()!.dataStream).toBe('Parent\rChild\rHidden text\rPeer\rTail\r\n');
        } finally {
            skeleton.dispose();
            view.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it.each([false, true])('hides whole tables and columns without treating their headings as outer boundaries (%s)', (incremental) => {
        const T = DataStreamTreeTokenType;
        const prefix = 'Heading\r';
        const table = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const columns = `${T.COLUMN_GROUP_START}${T.COLUMN_START}Left\r${T.COLUMN_END}${T.COLUMN_START}Right\r${T.COLUMN_END}${T.COLUMN_GROUP_END}`;
        const dataStream = `${prefix}${table}\r${columns}Peer\rTail\r\n`;
        const peerOffset = dataStream.indexOf('Peer');
        const paragraphs = [...dataStream.matchAll(/\r/g)].map((match, index) => ({
            startIndex: match.index,
            paragraphId: `block-p${index}`,
            headingCollapsed: index === 0,
            paragraphStyle: match.index === 7 || match.index === peerOffset + 4 || index === 1
                ? { namedStyleType: NamedStyleType.HEADING_1 }
                : undefined,
        }));
        const model = new DocumentDataModel({
            id: 'fold-blocks',
            documentStyle: { documentFlavor: DocumentFlavor.MODERN, pageSize: { width: 400, height: Number.POSITIVE_INFINITY } },
            body: {
                dataStream,
                paragraphs,
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, index) => ({ startIndex: match.index, sectionId: `block-s${index}` })),
                tables: [{ tableId: 'table', startIndex: prefix.length, endIndex: prefix.length + table.length }],
                columnGroups: [{ columnGroupId: 'columns', startIndex: prefix.length + table.length + 1, endIndex: prefix.length + table.length + columns.length, columns: [{ columnId: 'left', widthRatio: 1 }, { columnId: 'right', widthRatio: 1 }] }],
            },
            tableSource: { table: {
                tableId: 'table',
                align: TableAlignmentType.START,
                indent: { v: 0 },
                textWrap: TableTextWrapType.NONE,
                position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE } },
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                size: { type: TableSizeType.SPECIFIED, width: { v: 80 } },
                cellMargin: { top: { v: 0 }, bottom: { v: 0 }, start: { v: 0 }, end: { v: 0 } },
                tableRows: [{ tableCells: [{}], trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO } }],
                tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 80 } } }],
            } },
        });
        const univer = new Univer();
        const view = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(view, univer.__getInjector().get(LocaleService));
        const layout = () => {
            if (incremental) {
                completeIncrementalLayout(skeleton, 7);
            } else {
                skeleton.makeDirty(true);
                skeleton.calculate();
            }
        };
        try {
            layout();
            expect(skeleton.getSkeletonData()!.pages.every((page) => page.skeTables.size === 0 && page.skeColumnGroups.size === 0)).toBe(true);
            expect(skeleton.findNodeByCharIndex(peerOffset)?.content).toBe('P');
            model.getBody()!.paragraphs![0].headingCollapsed = false;
            view.reset(model);
            layout();
            expect(skeleton.getSkeletonData()!.pages.some((page) => page.skeTables.size === 1)).toBe(true);
            expect(skeleton.getSkeletonData()!.pages.some((page) => page.skeColumnGroups.size === 1)).toBe(true);
            expect(model.getBody()!.dataStream).toBe(dataStream);
        } finally {
            skeleton.dispose();
            univer.dispose();
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.UNSPECIFIED])('ignores stored folds outside modern mode (%s)', (documentFlavor) => {
        const univer = new Univer();
        const model = new DocumentDataModel({
            id: 'traditional-fold',
            documentStyle: { documentFlavor, pageSize: { width: 400, height: 600 } },
            body: { dataStream: 'A\rB\r\n', paragraphs: [
                { paragraphId: 'a', startIndex: 1, headingCollapsed: true, paragraphStyle: { namedStyleType: NamedStyleType.HEADING_1 } },
                { paragraphId: 'b', startIndex: 3 },
            ] },
        });
        const view = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(view, univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            expect(skeleton.findNodePositionByCharIndex(2)).toBeDefined();
        } finally {
            skeleton.dispose();
            view.dispose();
            model.dispose();
            univer.dispose();
        }
    });
});

describe('layout style sharing and incremental rollback', () => {
    it('shares glyph style objects across body, table cells, and headers while keeping distinct and edited styles isolated', () => {
        const T = DataStreamTreeTokenType;
        const rowCount = 12;
        const bodyPrefix = 'Cell\r'.repeat(4);
        const cellText = 'Cell\r\n';
        let tableStream = `${T.TABLE_START}`;
        const cellParagraphs: Array<{ startIndex: number; paragraphId: string }> = [];
        const cellSections: Array<{ startIndex: number; sectionId: string }> = [];
        let boldCellStart = -1;
        for (let r = 0; r < rowCount; r++) {
            tableStream += `${T.TABLE_ROW_START}${T.TABLE_CELL_START}`;
            const contentStart = bodyPrefix.length + tableStream.length;
            if (r === 5) {
                boldCellStart = contentStart;
            }
            tableStream += cellText;
            cellParagraphs.push({ startIndex: contentStart + 4, paragraphId: `cell-p-${r}` });
            cellSections.push({ startIndex: contentStart + 5, sectionId: `cell-s-${r}` });
            tableStream += `${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
        }
        tableStream += T.TABLE_END;
        const dataStream = `${bodyPrefix}${tableStream}\r\n`;
        const bodyParagraphs = Array.from({ length: 4 }, (_, i) => ({ startIndex: (i + 1) * 5 - 1, paragraphId: `body-p-${i}` }));

        const univer = new Univer();
        const model = new DocumentDataModel({
            id: 'shared-glyph-style-pool',
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 420, height: 900 },
                marginTop: 40,
                marginBottom: 40,
                marginLeft: 40,
                marginRight: 40,
                marginHeader: 16,
                defaultHeaderId: 'h1',
                textStyle: { ff: 'Arial', fs: 11 },
            },
            headers: {
                h1: {
                    headerId: 'h1',
                    body: {
                        dataStream: 'Cell\r\n',
                        paragraphs: [{ startIndex: 4, paragraphId: 'h1-p0' }],
                        sectionBreaks: [{ startIndex: 5, sectionId: 'h1-s0' }],
                    },
                },
            },
            body: {
                dataStream,
                paragraphs: [
                    ...bodyParagraphs,
                    ...cellParagraphs,
                    { startIndex: bodyPrefix.length + tableStream.length, paragraphId: 'tail-p' },
                ],
                sectionBreaks: [
                    ...cellSections,
                    { startIndex: dataStream.length - 1, sectionId: 'body' },
                ],
                textRuns: [{ st: boldCellStart, ed: boldCellStart + 4, ts: { fs: 18 } }],
                tables: [{ tableId: 't1', startIndex: bodyPrefix.length, endIndex: bodyPrefix.length + tableStream.length }],
            },
            tableSource: {
                t1: {
                    tableId: 't1',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 200 } },
                    tableRows: Array.from({ length: rowCount }, () => ({
                        tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
                        trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO },
                    })),
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }],
                },
            },
        });
        const view = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(view, univer.__getInjector().get(LocaleService));
        try {
            skeleton.calculate();
            const data = skeleton.getSkeletonData()!;
            const firstPage = data.pages[0];
            const bodyFirstGlyphs = firstPage.sections[0].columns[0].lines
                .slice(0, 4)
                .map((line) => line.divides[0].glyphGroup[0]);
            const table = firstPage.skeTables.get('t1')!;
            const defaultCellGlyphs = table.rows
                .filter((_, index) => index !== 5)
                .map((row) => row.cells[0].sections[0].columns[0].lines[0].divides[0].glyphGroup[0]);
            const distinctCellGlyph = table.rows[5].cells[0].sections[0].columns[0].lines[0].divides[0].glyphGroup[0];
            const headerPage = [...data.skeHeaders.get('h1')!.values()][0];
            const headerGlyph = headerPage.sections[0].columns[0].lines[0].divides[0].glyphGroup[0];

            expect(new Set(bodyFirstGlyphs.map((glyph) => glyph.fontStyle)).size).toBe(1);
            expect(new Set(defaultCellGlyphs.map((glyph) => glyph.fontStyle)).size).toBe(1);
            expect(defaultCellGlyphs[0].fontStyle).toBe(bodyFirstGlyphs[0].fontStyle);
            expect(headerGlyph.fontStyle).toBe(bodyFirstGlyphs[0].fontStyle);
            expect(distinctCellGlyph.fontStyle).not.toBe(bodyFirstGlyphs[0].fontStyle);
            expect(distinctCellGlyph.fontStyle?.fontSize).toBe(18);

            // In-place document style mutation must not reuse stale cached styles on the next pass.
            model.getSnapshot().documentStyle.textStyle = { ff: 'Arial', fs: 16 };
            skeleton.makeDirty(true);
            skeleton.calculate();
            const updatedBodyGlyph = skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines[0].divides[0].glyphGroup[0];
            const updatedCellGlyph = skeleton.getSkeletonData()!.pages[0].skeTables.get('t1')!.rows[0].cells[0].sections[0].columns[0].lines[0].divides[0].glyphGroup[0];
            expect(updatedBodyGlyph.fontStyle?.fontSize).toBe(16);
            expect(updatedCellGlyph.fontStyle).toBe(updatedBodyGlyph.fontStyle);
        } finally {
            skeleton.dispose();
            view.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it('matches synchronous layout when an incremental sliced table spans slices and rolls back paragraph configs', () => {
        const T = DataStreamTreeTokenType;
        const rowCount = 16;
        const listId = PresetListType.ORDER_LIST;
        const bullet = { listType: PresetListType.ORDER_LIST, listId, nestingLevel: 0 };
        const intro = 'Intro paragraph one\rIntro paragraph two\r';
        let tableStream = `${T.TABLE_START}`;
        const cellParagraphs: Array<{
            startIndex: number;
            paragraphId: string;
            bullet?: typeof bullet;
            paragraphStyle: { spaceBelow: { v: number } };
        }> = [];
        const cellSections: Array<{ startIndex: number; sectionId: string }> = [];
        for (let r = 0; r < rowCount; r++) {
            tableStream += `${T.TABLE_ROW_START}${T.TABLE_CELL_START}`;
            const start = intro.length + tableStream.length;
            const cellBody = `Row ${r} line A\rRow ${r} line B\r\n`;
            tableStream += cellBody;
            cellParagraphs.push(
                { startIndex: start + `Row ${r} line A`.length, paragraphId: `c-${r}-0`, bullet, paragraphStyle: { spaceBelow: { v: 6 } } },
                { startIndex: start + cellBody.length - 2, paragraphId: `c-${r}-1`, paragraphStyle: { spaceBelow: { v: 4 } } }
            );
            cellSections.push({ startIndex: start + cellBody.length - 1, sectionId: `cs-${r}` });
            tableStream += `${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
        }
        tableStream += T.TABLE_END;
        const tail = 'After table paragraph\r';
        const dataStream = `${intro}${tableStream}\r${tail}\n`;

        const createSnapshot = (): IDocumentData => ({
            id: 'incremental-sliced-table-rollback',
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 220 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
                textStyle: { ff: 'Arial', fs: 11 },
            },
            lists: {
                [PresetListType.ORDER_LIST]: PRESET_LIST_TYPE[PresetListType.ORDER_LIST],
            },
            body: {
                dataStream,
                paragraphs: [
                    { startIndex: 'Intro paragraph one'.length, paragraphId: 'intro-0', bullet, paragraphStyle: { spaceBelow: { v: 10 } } },
                    { startIndex: intro.length - 1, paragraphId: 'intro-1', paragraphStyle: { spaceBelow: { v: 10 } } },
                    ...cellParagraphs,
                    { startIndex: intro.length + tableStream.length, paragraphId: 'table-anchor', bullet, paragraphStyle: { spaceBelow: { v: 8 } } },
                    { startIndex: intro.length + tableStream.length + tail.length, paragraphId: 'tail-p', bullet, paragraphStyle: { spaceAbove: { v: 12 } } },
                ],
                sectionBreaks: [
                    ...cellSections,
                    { startIndex: dataStream.length - 1, sectionId: 'body' },
                ],
                tables: [{ tableId: 't-slice', startIndex: intro.length, endIndex: intro.length + tableStream.length }],
            },
            tableSource: {
                't-slice': {
                    tableId: 't-slice',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 240 } },
                    tableRows: Array.from({ length: rowCount }, () => ({
                        tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 240 } } }],
                        trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO },
                    })),
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 240 } } }],
                },
            },
        });

        const getLineBulletText = (line: { divides: Array<{ glyphGroup: Array<{ glyphType: GlyphType; content: string }> }> }) =>
            line.divides[0]?.glyphGroup.find((glyph) => glyph.glyphType === GlyphType.LIST)?.content;
        const summarizePages = (skeleton: DocumentSkeleton) => skeleton.getSkeletonData()!.pages.map((page) => ({
            st: page.st,
            ed: page.ed,
            lines: page.sections.flatMap((section) =>
                section.columns.flatMap((column) =>
                    column.lines.map((line) => ({
                        paragraphIndex: line.paragraphIndex,
                        bulletSymbol: getLineBulletText(line),
                        top: Math.round(line.top * 100) / 100,
                        lineHeight: Math.round(line.lineHeight * 100) / 100,
                        spaceBelowApply: Math.round(line.spaceBelowApply * 100) / 100,
                    }))
                )
            ),
            tables: [...page.skeTables.values()].map((table) => ({
                top: Math.round(table.top * 100) / 100,
                height: Math.round(table.height * 100) / 100,
                rowCount: table.rows.length,
                rowHeights: table.rows.map((row) => Math.round(row.height * 100) / 100),
                cellBullets: table.rows.map((row) =>
                    row.cells[0].sections[0].columns[0].lines.map((line) => getLineBulletText(line))
                ),
            })),
        }));

        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        const syncModel = new DocumentDataModel(createSnapshot());
        const syncView = new DocumentViewModel(syncModel);
        const syncSkeleton = DocumentSkeleton.create(syncView, locale);
        const incModel = new DocumentDataModel(createSnapshot());
        const incView = new DocumentViewModel(incModel);
        const incSkeleton = DocumentSkeleton.create(incView, locale);
        try {
            syncSkeleton.calculate();

            const generation = incSkeleton.startIncrementalLayout({ reason: 'initial' });
            let steps = 0;
            let progress = incSkeleton.stepIncrementalLayout(generation, 0, 1);
            while (!progress.complete && steps < 200) {
                progress = incSkeleton.stepIncrementalLayout(generation, 0, 1);
                steps++;
            }
            expect(progress.complete).toBe(true);
            expect(steps).toBeGreaterThan(2);
            expect(incSkeleton.getSkeletonData()!.pages.length).toBeGreaterThan(1);
            const syncSummary = summarizePages(syncSkeleton);
            const incSummary = summarizePages(incSkeleton);
            const syncBodyBullets = syncSummary.flatMap((page) => page.lines.map((line) => line.bulletSymbol)).filter(Boolean);
            expect(syncBodyBullets.length).toBeGreaterThanOrEqual(2);
            expect(incSummary).toEqual(syncSummary);
        } finally {
            syncSkeleton.dispose();
            incSkeleton.dispose();
            syncView.dispose();
            incView.dispose();
            syncModel.dispose();
            incModel.dispose();
            univer.dispose();
        }
    });
});

describe('modern multi-section floating layout', () => {
    it.each([
        { label: 'narrow-to-wide margins', section0MarginLeft: 28.4, section0MarginRight: 30, section1MarginLeft: 66.2, section1MarginRight: 48, section1Orient: PageOrientType.PORTRAIT },
        { label: 'wide-to-narrow margins', section0MarginLeft: 142, section0MarginRight: 120, section1MarginLeft: 32, section1MarginRight: 120, section1Orient: PageOrientType.LANDSCAPE },
    ])('keeps multi-section Modern PAGE and MARGIN floating drawings, text wrap, and wrapped tables aligned with the merged root page ($label)', ({ section0MarginLeft, section0MarginRight, section1MarginLeft, section1MarginRight, section1Orient }) => {
        const canvasSpy = mockCanvasTextMetrics();
        const T = DataStreamTreeTokenType;
        const pageWidth = 794;
        const pageTableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}PageCell\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const marginTableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}MarginCell\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const section0Text = 'Section zero paragraph text.\r\n';
        const leftWrappedLine = `${T.CUSTOM_BLOCK}${T.CUSTOM_BLOCK}Wrapped section one line text.\r`;
        const rightWrappedLine = `${T.CUSTOM_BLOCK}${'word '.repeat(24)}\r`;
        const section1Text = `${leftWrappedLine}${rightWrappedLine}${pageTableStream}\r${marginTableStream}\r\n`;
        const dataStream = `${section0Text}${section1Text}`;
        const drawingStart = section0Text.length;
        const rightDrawingStart = section0Text.length + leftWrappedLine.length;
        const pageTableStart = rightDrawingStart + rightWrappedLine.length;
        const marginTableStart = pageTableStart + pageTableStream.length + 1;

        const createSnapshot = (documentFlavor: DocumentFlavor): IDocumentData => ({
            id: `modern-multisection-float-${documentFlavor}`,
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({
                    startIndex: match.index,
                    paragraphId: `p-${index}`,
                })),
                sectionBreaks: [
                    {
                        sectionId: 'section-0',
                        startIndex: section0Text.length - 1,
                        marginLeft: section0MarginLeft,
                        marginRight: section0MarginRight,
                        pageOrient: PageOrientType.PORTRAIT,
                    },
                    {
                        sectionId: 'page-table-cell-section',
                        startIndex: pageTableStart + pageTableStream.indexOf(T.SECTION_BREAK),
                    },
                    {
                        sectionId: 'margin-table-cell-section',
                        startIndex: marginTableStart + marginTableStream.indexOf(T.SECTION_BREAK),
                    },
                    {
                        sectionId: 'section-1',
                        startIndex: dataStream.length - 1,
                        sectionType: SectionType.NEXT_PAGE,
                        marginLeft: section1MarginLeft,
                        marginRight: section1MarginRight,
                        pageOrient: section1Orient,
                    },
                ],
                customBlocks: [
                    { startIndex: drawingStart, blockId: 'page-left-square' },
                    { startIndex: drawingStart + 1, blockId: 'page-offset-none' },
                    { startIndex: rightDrawingStart, blockId: 'margin-right-square' },
                ],
                tables: [
                    {
                        tableId: 'wrap-page-table',
                        startIndex: pageTableStart,
                        endIndex: pageTableStart + pageTableStream.length,
                    },
                    {
                        tableId: 'wrap-margin-table',
                        startIndex: marginTableStart,
                        endIndex: marginTableStart + marginTableStream.length,
                    },
                ],
            },
            tableSource: {
                'wrap-page-table': {
                    tableId: 'wrap-page-table',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.WRAP,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 240 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 120 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 120 } } }],
                    tableRows: [{
                        trHeight: { hRule: TableRowHeightRule.AT_LEAST, val: { v: 20 } },
                        tableCells: [{}],
                    }],
                },
                'wrap-margin-table': {
                    tableId: 'wrap-margin-table',
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.WRAP,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, align: AlignTypeH.RIGHT },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 160 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 160 } } }],
                    tableRows: [{
                        trHeight: { hRule: TableRowHeightRule.AT_LEAST, val: { v: 20 } },
                        tableCells: [{}],
                    }],
                },
            },
            drawings: {
                'page-left-square': {
                    drawingId: 'page-left-square',
                    unitId: `modern-multisection-float-${documentFlavor}`,
                    subUnitId: `modern-multisection-float-${documentFlavor}`,
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    wrapText: WrapTextType.BOTH_SIDES,
                    distL: 0,
                    distR: 0,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        size: { width: 100, height: 24 },
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.LEFT },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    },
                },
                'page-offset-none': {
                    drawingId: 'page-offset-none',
                    unitId: `modern-multisection-float-${documentFlavor}`,
                    subUnitId: `modern-multisection-float-${documentFlavor}`,
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    docTransform: {
                        size: { width: 60, height: 24 },
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 200 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 40 },
                    },
                },
                'margin-right-square': {
                    drawingId: 'margin-right-square',
                    unitId: `modern-multisection-float-${documentFlavor}`,
                    subUnitId: `modern-multisection-float-${documentFlavor}`,
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    wrapText: WrapTextType.BOTH_SIDES,
                    distL: 0,
                    distR: 0,
                    distT: 0,
                    distB: 0,
                    docTransform: {
                        size: { width: 54, height: 48 },
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, align: AlignTypeH.RIGHT },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    },
                },
            },
            documentStyle: {
                documentFlavor,
                pageSize: { width: pageWidth, height: 800 },
                marginTop: 40,
                marginBottom: 40,
                marginLeft: section0MarginLeft,
                marginRight: section0MarginRight,
            },
        });

        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        const modernSyncModel = new DocumentDataModel(createSnapshot(DocumentFlavor.MODERN));
        const modernSyncView = new DocumentViewModel(modernSyncModel);
        const modernSyncSkeleton = DocumentSkeleton.create(modernSyncView, locale);
        const modernIncModel = new DocumentDataModel(createSnapshot(DocumentFlavor.MODERN));
        const modernIncView = new DocumentViewModel(modernIncModel);
        const modernIncSkeleton = DocumentSkeleton.create(modernIncView, locale);
        const tradModel = new DocumentDataModel(createSnapshot(DocumentFlavor.TRADITIONAL));
        const tradView = new DocumentViewModel(tradModel);
        const tradSkeleton = DocumentSkeleton.create(tradView, locale);
        try {
            modernSyncSkeleton.calculate();
            const gen = modernIncSkeleton.startIncrementalLayout({ reason: 'initial' });
            let step = modernIncSkeleton.stepIncrementalLayout(gen, 0, 1);
            for (let i = 0; i < 100 && !step.complete; i++) {
                step = modernIncSkeleton.stepIncrementalLayout(gen, 0, 1);
            }
            expect(step.complete).toBe(true);

            const expectedContentWidth = pageWidth - section0MarginLeft - section0MarginRight;
            const expectedMarginRightDrawingLeft = pageWidth - section0MarginRight - 54;
            const expectedMarginRightTableLeft = pageWidth - section0MarginRight - 160;

            for (const skeleton of [modernSyncSkeleton, modernIncSkeleton]) {
                const pages = skeleton.getSkeletonData()!.pages;
                expect(pages).toHaveLength(1);
                const mergedPage = pages[0];
                expect(mergedPage.marginLeft).toBe(section0MarginLeft);
                expect(mergedPage.marginRight).toBe(section0MarginRight);

                const section1 = mergedPage.sections[1];
                expect(section1.columns[0].width).toBeCloseTo(expectedContentWidth, 6);
                expect(section1.declaredMargins?.marginLeft).toBe(section1MarginLeft);

                const pageLeftSquare = mergedPage.skeDrawings.get('page-left-square')!;
                const pageOffsetNone = mergedPage.skeDrawings.get('page-offset-none')!;
                const marginRightSquare = mergedPage.skeDrawings.get('margin-right-square')!;
                const wrapPageTable = mergedPage.skeTables.get('wrap-page-table')!;
                const wrapMarginTable = mergedPage.skeTables.get('wrap-margin-table')!;

                // Rendered physical left = mergedPage.marginLeft + aLeft.
                expect(mergedPage.marginLeft + pageLeftSquare.aLeft).toBeCloseTo(0, 6);
                expect(pageLeftSquare.pageAnchorLeft).toBe(section0MarginLeft);
                expect(mergedPage.marginLeft + pageOffsetNone.aLeft).toBeCloseTo(200, 6);
                expect(mergedPage.marginLeft + marginRightSquare.aLeft).toBeCloseTo(expectedMarginRightDrawingLeft, 6);
                expect(mergedPage.marginLeft + wrapPageTable.left).toBeCloseTo(240, 6);
                expect(mergedPage.marginLeft + wrapMarginTable.left).toBeCloseTo(expectedMarginRightTableLeft, 6);

                // Left-wrapped text split aligns with the rendered drawing edge (no overlap or phantom gap).
                const wrappedLine = section1.columns[0].lines.find((line) =>
                    line.divides.some((divide) => divide.glyphGroup.some((glyph) => glyph.content.startsWith('W')))
                )!;
                const firstVisibleDivide = wrappedLine.divides.find((divide) => divide.glyphGroup.some((glyph) => glyph.content.startsWith('W')))!;
                expect(mergedPage.marginLeft + firstVisibleDivide.left).toBeCloseTo(Math.max(section0MarginLeft, 100), 6);

                // Right-aligned MARGIN drawing leaves zero text column to its right.
                const rightParagraphEnd = rightDrawingStart + rightWrappedLine.length - 1;
                const rightParagraphLines = section1.columns[0].lines.filter((line) => line.paragraphIndex === rightParagraphEnd);
                expect(rightParagraphLines.length).toBeGreaterThan(1);
                for (const line of rightParagraphLines) {
                    for (const divide of line.divides) {
                        if (divide.glyphGroup.some((glyph) => /\w/.test(glyph.content))) {
                            expect(mergedPage.marginLeft + divide.left).toBeLessThan(expectedMarginRightDrawingLeft);
                        }
                    }
                }
            }

            // Sync Modern keeps section 1's PAGE-vertical drawing translated by section 1's top offset.
            const syncMerged = modernSyncSkeleton.getSkeletonData()!.pages[0];
            expect(syncMerged.skeDrawings.get('page-offset-none')!.aTop).toBeCloseTo(
                syncMerged.sections[1].top + 40 - syncMerged.marginTop,
                6
            );

            // Traditional mode still preserves section 1's distinct physical page marginLeft and column width.
            tradSkeleton.calculate();
            const tradPages = tradSkeleton.getSkeletonData()!.pages;
            expect(tradPages).toHaveLength(2);
            expect(tradPages[0].marginLeft).toBe(section0MarginLeft);
            expect(tradPages[1].marginLeft).toBe(section1MarginLeft);
            expect(tradPages[1].sections[0].columns[0].width).toBeCloseTo(pageWidth - section1MarginLeft - section1MarginRight, 6);
            const tradDrawing = tradPages[1].skeDrawings.get('page-left-square')!;
            expect(tradPages[1].marginLeft + tradDrawing.aLeft).toBeCloseTo(0, 6);
            expect(tradDrawing.pageAnchorLeft).toBe(section1MarginLeft);
        } finally {
            canvasSpy.mockRestore();
            modernSyncSkeleton.dispose();
            modernIncSkeleton.dispose();
            tradSkeleton.dispose();
            modernSyncView.dispose();
            modernIncView.dispose();
            tradView.dispose();
            modernSyncModel.dispose();
            modernIncModel.dispose();
            tradModel.dispose();
            univer.dispose();
        }
    });
});

describe('paginated baseline invalidation and tail reuse', () => {
    it('keeps an earlier local edit when typing on a later page interrupts pagination', () => {
        const measure = mockCanvasTextMetrics();
        const text = 'First\rSecond\rThird\rFourth\rFifth\rSixth';
        const { injector, dataModel, viewModel } = createParagraphLayoutTestBed(text, {
            body: {
                paragraphs: [...`${text}\r`.matchAll(/\r/g)].map((match, i) => ({
                    startIndex: match.index!,
                    paragraphId: `p${i}`,
                    paragraphStyle: { pageBreakBefore: i ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const skeleton = injector.get(DocumentSkeleton);
        const cold = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(structuredClone(dataModel.getSnapshot()))), localeService);
        try {
            skeleton.calculate();

            const replace = new TextX().delete(1).insert(1, { dataStream: 'f' });
            dataModel.apply(JSONX.getInstance().editOp(replace.serialize(), ['body']));
            viewModel.reset(dataModel);
            const first = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: 1,
                invalidation: { oldStart: 0, oldEnd: 1, newEnd: 1 },
            });
            expect(skeleton.stepIncrementalLayout(first, 0, 1).complete).toBe(false);
            skeleton.cancelIncrementalLayout(first);

            const offset = text.indexOf('Third');
            const insert = new TextX().retain(offset).insert(1, { dataStream: 'X' });
            dataModel.apply(JSONX.getInstance().editOp(insert.serialize(), ['body']));
            viewModel.reset(dataModel);
            cold.getViewModel().reset(new DocumentDataModel(structuredClone(dataModel.getSnapshot())));
            cold.calculate();

            const second = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: offset,
                priorityAnchor: offset + 1,
                invalidation: { oldStart: offset, oldEnd: offset, newEnd: offset + 1 },
            });
            let progress = skeleton.stepIncrementalLayout(second, 0, 1);
            for (let i = 0; i < 40 && !progress.complete; i++) {
                progress = skeleton.stepIncrementalLayout(second, 0, 1);
            }
            expect(progress.complete).toBe(true);
            expect(skeleton.findNodeByCharIndex(0)?.content).toBe('f');
            expect(skeleton.findNodeByCharIndex(offset)?.content).toBe('X');
            expect(normalizeSkeleton(skeleton.getSkeletonData()?.pages)).toEqual(
                normalizeSkeleton(cold.getSkeletonData()?.pages)
            );
        } finally {
            cold.dispose();
            skeleton.dispose();
            measure.mockRestore();
        }
    });

    it.each([
        { label: 'equal-length', replacement: 'p', deleteLen: 1 },
        { label: 'length-changing', replacement: 'ABCD', deleteLen: 0 },
    ])('preserves a cancelled later-page $label edit when a subsequent deletion edits page 0', ({ replacement, deleteLen }) => {
        const measure = mockCanvasTextMetrics();
        const text = Array.from({ length: 5 }, (_, i) => `Page ${i}`).join('\r');
        const { injector, dataModel, viewModel } = createParagraphLayoutTestBed(text, {
            body: {
                paragraphs: [...`${text}\r`.matchAll(/\r/g)].map((match, i) => ({
                    startIndex: match.index!,
                    paragraphId: `p${i}`,
                    paragraphStyle: { pageBreakBefore: i ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const skeleton = injector.get(DocumentSkeleton);
        const cold = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(structuredClone(dataModel.getSnapshot()))), localeService);
        try {
            skeleton.calculate();

            const page3Offset = text.indexOf('Page 3');
            const edit1 = new TextX().retain(page3Offset);
            if (deleteLen > 0) edit1.delete(deleteLen);
            edit1.insert(replacement.length, { dataStream: replacement });
            dataModel.apply(JSONX.getInstance().editOp(edit1.serialize(), ['body']));
            viewModel.reset(dataModel);

            const first = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: page3Offset,
                priorityAnchor: page3Offset + replacement.length,
                invalidation: {
                    oldStart: page3Offset,
                    oldEnd: page3Offset + deleteLen,
                    newEnd: page3Offset + replacement.length,
                },
            });
            expect(skeleton.stepIncrementalLayout(first, 0, 1).complete).toBe(false);
            skeleton.cancelIncrementalLayout(first);

            const delFirst = new TextX().delete(1);
            dataModel.apply(JSONX.getInstance().editOp(delFirst.serialize(), ['body']));
            viewModel.reset(dataModel);
            cold.getViewModel().reset(new DocumentDataModel(structuredClone(dataModel.getSnapshot())));
            cold.calculate();

            const second = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: text.indexOf('Page 2') - 1,
                invalidation: { oldStart: 0, oldEnd: 1, newEnd: 0 },
            });
            let progress = skeleton.stepIncrementalLayout(second, 0, 1);
            for (let i = 0; i < 40 && !progress.complete; i++) {
                progress = skeleton.stepIncrementalLayout(second, 0, 1);
            }
            expect(progress.complete).toBe(true);
            expect(skeleton.findNodeByCharIndex(page3Offset - 1)?.content).toBe(replacement[0]);
            expect(normalizeSkeleton(skeleton.getSkeletonData()?.pages)).toEqual(
                normalizeSkeleton(cold.getSkeletonData()?.pages)
            );
        } finally {
            cold.dispose();
            skeleton.dispose();
            measure.mockRestore();
        }
    });

    it('restarts from offset 0 when an edit without an anchor follows an unbounded invalidation', () => {
        const measure = mockCanvasTextMetrics();
        const text = Array.from({ length: 5 }, (_, i) => `Page ${i}`).join('\r');
        const { injector, dataModel, viewModel } = createParagraphLayoutTestBed(text, {
            body: {
                paragraphs: [...`${text}\r`.matchAll(/\r/g)].map((match, i) => ({
                    startIndex: match.index!,
                    paragraphId: `p${i}`,
                    paragraphStyle: { pageBreakBefore: i ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const skeleton = injector.get(DocumentSkeleton);
        try {
            skeleton.calculate();

            // Enter unbounded invalidation anchored at Page 3.
            const page3Offset = text.indexOf('Page 3');
            const editPage3 = new TextX().retain(page3Offset).insert(1, { dataStream: 'Z' });
            dataModel.apply(JSONX.getInstance().editOp(editPage3.serialize(), ['body']));
            viewModel.reset(dataModel);
            const first = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: page3Offset,
            });
            expect(skeleton.stepIncrementalLayout(first, 0, 1).complete).toBe(false);
            skeleton.cancelIncrementalLayout(first);

            // Mutate offset 0 ('P' -> 'p') and start an edit without an anchor.
            const editStart = new TextX().delete(1).insert(1, { dataStream: 'p' });
            dataModel.apply(JSONX.getInstance().editOp(editStart.serialize(), ['body']));
            viewModel.reset(dataModel);

            const second = skeleton.startIncrementalLayout({ reason: 'edit' });
            let progress = skeleton.stepIncrementalLayout(second, 0, 1);
            for (let i = 0; i < 40 && !progress.complete; i++) {
                progress = skeleton.stepIncrementalLayout(second, 0, 1);
            }
            expect(progress.complete).toBe(true);
            expect(skeleton.findNodeByCharIndex(0)?.content).toBe('p');
            expect(skeleton.findNodeByCharIndex(page3Offset)?.content).toBe('Z');
        } finally {
            skeleton.dispose();
            measure.mockRestore();
        }
    });

    it('isolates baseline footnotes and pages when cloning reused tails on length-changing edits', () => {
        const measure = mockCanvasTextMetrics(11, 5);
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const dataStream = 'Page 0\rPage 1\rPage 2\rPage 3 with note\uFFFC end\rPage 4\r\n';
        const noteStream = 'Footnote body text.\r\n';
        const referenceIndex = dataStream.indexOf('\uFFFC');
        const snapshot: IDocumentData = {
            id: 'tail-footnote-isolation',
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, i) => ({
                    startIndex: match.index!,
                    paragraphId: `p-${i}`,
                    paragraphStyle: { pageBreakBefore: i ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
                sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'main' }],
                customRanges: [{
                    rangeType: CustomRangeType.FOOTNOTE,
                    rangeId: 'fn-ref',
                    wholeEntity: true,
                    startIndex: referenceIndex,
                    endIndex: referenceIndex,
                    properties: { noteId: 'note-1' },
                }],
            },
            notes: {
                'note-1': {
                    type: 'footnote' as const,
                    noteId: 'note-1',
                    body: {
                        dataStream: noteStream,
                        paragraphs: [{ startIndex: noteStream.indexOf('\r'), paragraphId: 'n-0' }],
                        sectionBreaks: [{ startIndex: noteStream.length - 1, sectionId: 'note-1' }],
                    },
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 220 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        };
        const model = new DocumentDataModel(structuredClone(snapshot));
        const viewModel = new DocumentViewModel(model);
        const skeleton = DocumentSkeleton.create(viewModel, localeService);
        const cold = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(structuredClone(snapshot))), localeService);
        try {
            skeleton.calculate();
            const baselineData = skeleton.getSkeletonData()!;
            const baselineNotePage = baselineData.pages[3];
            expect(baselineNotePage.notes?.[0].referenceIndex).toBe(referenceIndex);

            const insert = new TextX().insert(1, { dataStream: 'X' });
            model.apply(JSONX.getInstance().editOp(insert.serialize(), ['body']));
            viewModel.reset(model);
            cold.getViewModel().reset(new DocumentDataModel(structuredClone(model.getSnapshot())));
            cold.calculate();

            const generation = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: 1,
                invalidation: { oldStart: 0, oldEnd: 0, newEnd: 1 },
            });
            let progress = skeleton.stepIncrementalLayout(generation, 0, 1);
            let publications = 0;
            for (let i = 0; i < 40 && !progress.complete; i++) {
                if (progress.didPublish) publications++;
                progress = skeleton.stepIncrementalLayout(generation, 0, 1);
            }
            if (progress.didPublish) publications++;

            expect(progress.complete).toBe(true);
            expect(publications).toBe(1);
            // The original baseline page and its footnote must remain untouched.
            expect(baselineNotePage.notes?.[0].referenceIndex).toBe(referenceIndex);
            const updatedNotePage = skeleton.getSkeletonData()!.pages[3];
            expect(updatedNotePage).not.toBe(baselineNotePage);
            expect(updatedNotePage.notes?.[0]).not.toBe(baselineNotePage.notes?.[0]);
            expect(updatedNotePage.notes?.[0].referenceIndex).toBe(referenceIndex + 1);
            expect(updatedNotePage.notes?.[0].parent).toBe(updatedNotePage);
            expect(updatedNotePage.notes?.[0].page.parent).toBe(updatedNotePage.notes?.[0]);
            expect(normalizeSkeleton(skeleton.getSkeletonData()?.pages)).toEqual(
                normalizeSkeleton(cold.getSkeletonData()?.pages)
            );
        } finally {
            cold.dispose();
            skeleton.dispose();
            univer.dispose();
            measure.mockRestore();
        }
    });

    it('isolates the complete baseline from partial external publications and keeps makeDirty(true) tail reuse working', () => {
        const measure = mockCanvasTextMetrics();
        const text = Array.from({ length: 6 }, (_, i) => `Page ${i}`).join('\r');
        const { injector, dataModel, viewModel } = createParagraphLayoutTestBed(text, {
            body: {
                paragraphs: [...`${text}\r`.matchAll(/\r/g)].map((match, i) => ({
                    startIndex: match.index!,
                    paragraphId: `p${i}`,
                    paragraphStyle: { pageBreakBefore: i ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const skeleton = injector.get(DocumentSkeleton);
        try {
            const initialProgress = completeIncrementalLayout(skeleton);

            // Part 1: partial external publication must not mutate the complete baseline in place.
            const editedModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
            editedModel.apply(JSONX.getInstance().editOp(new TextX().insert(1, { dataStream: 'Z' }).serialize(), ['body']));
            const tempSkeleton = DocumentSkeleton.create(new DocumentViewModel(editedModel), localeService);
            tempSkeleton.calculate();
            const editedPage0 = serializeDocumentSkeletonPage(tempSkeleton.getSkeletonData()!.pages[0]);
            tempSkeleton.dispose();

            // Simulate an interrupted external layout publishing a divergent page 0 and placeholders
            // while the underlying document model is still at v1.
            skeleton.beginExternalLayout({ reason: 'initial' });
            skeleton.applyLayoutPublication({
                kind: 'page',
                left: 0,
                top: 0,
                st: 0,
                resources: { reset: false, skeHeaders: [], skeFooters: [], skeListLevel: null, drawingAnchor: null },
                pages: [{ pageIndex: 0, page: editedPage0 }],
            }, {
                ...initialProgress,
                generation: initialProgress.generation + 1,
                publicationRevision: 1,
                reason: 'initial',
                didPublish: true,
                didPublishAnchor: true,
                anchorReady: true,
                publishedPageCount: 1,
                complete: false,
            });
            skeleton.cancelExternalLayout();

            // Verify observably: editing Page 3 after cancelling the partial external publication
            // reuses the intact v1 baseline prefix (page 0 still starts with 'P', not 'Z') and non-placeholder tail.
            expect(skeleton.hasCompleteLayout()).toBe(true);
            const page3Offset = text.indexOf('Page 3');
            const v1Page3Model = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
            v1Page3Model.apply(JSONX.getInstance().editOp(new TextX().retain(page3Offset).insert(1, { dataStream: 'Q' }).serialize(), ['body']));
            viewModel.reset(v1Page3Model);
            const page3Gen = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: page3Offset,
                priorityAnchor: page3Offset + 1,
                invalidation: { oldStart: page3Offset, oldEnd: page3Offset, newEnd: page3Offset + 1 },
            });
            let page3Progress = skeleton.stepIncrementalLayout(page3Gen, 0, 1);
            for (let i = 0; i < 40 && !page3Progress.complete; i++) {
                page3Progress = skeleton.stepIncrementalLayout(page3Gen, 0, 1);
            }
            expect(page3Progress.complete).toBe(true);
            expect(skeleton.findNodeByCharIndex(0)?.content).toBe('P');
            expect(skeleton.findNodeByCharIndex(page3Offset)?.content).toBe('Q');
            expect(skeleton.getSkeletonData()!.pages.every((page) => !page.isLayoutPlaceholder && !page.isMaterializationPlaceholder)).toBe(true);

            // An interrupted external edit must also mark the baseline ledger unbounded so a later
            // local edit at offset 10 does not miss the earlier offset-0 change ('Z').
            viewModel.reset(editedModel);
            skeleton.beginExternalLayout({ reason: 'edit' });
            skeleton.applyLayoutPublication({
                kind: 'page',
                left: 0,
                top: 0,
                st: 0,
                resources: { reset: false, skeHeaders: [], skeFooters: [], skeListLevel: null, drawingAnchor: null },
                pages: [{ pageIndex: 0, page: editedPage0 }],
            }, {
                ...initialProgress,
                generation: initialProgress.generation + 2,
                publicationRevision: 1,
                reason: 'edit',
                didPublish: true,
                didPublishAnchor: true,
                anchorReady: true,
                publishedPageCount: 1,
                complete: false,
            });
            skeleton.cancelExternalLayout();

            const recoveryGen = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: 10,
                priorityAnchor: 11,
                invalidation: { oldStart: 10, oldEnd: 10, newEnd: 10 },
            });
            let recovery = skeleton.stepIncrementalLayout(recoveryGen, 0, 1);
            for (let i = 0; i < 40 && !recovery.complete; i++) {
                recovery = skeleton.stepIncrementalLayout(recoveryGen, 0, 1);
            }
            expect(recovery.complete).toBe(true);
            expect(skeleton.findNodeByCharIndex(0)?.content).toBe('Z');

            // Part 2: normal edit following makeDirty(true) must keep the complete baseline and hit tail reuse.
            const editedModel2 = new DocumentDataModel(structuredClone(editedModel.getSnapshot()));
            editedModel2.apply(JSONX.getInstance().editOp(new TextX().insert(1, { dataStream: 'Y' }).serialize(), ['body']));
            viewModel.reset(editedModel2);
            skeleton.makeDirty(true);
            expect(skeleton.hasCompleteLayout()).toBe(true);

            const gen2 = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: 1,
                invalidation: { oldStart: 0, oldEnd: 0, newEnd: 1 },
            });
            let publications = 0;
            let progress2 = skeleton.stepIncrementalLayout(gen2, 0, 1);
            for (let i = 0; i < 40 && !progress2.complete; i++) {
                if (progress2.didPublish) publications++;
                progress2 = skeleton.stepIncrementalLayout(gen2, 0, 1);
            }
            if (progress2.didPublish) publications++;
            expect(progress2.complete).toBe(true);
            expect(publications).toBe(1);
            expect(skeleton.findNodeByCharIndex(0)?.content).toBe('Y');
        } finally {
            skeleton.dispose();
            measure.mockRestore();
        }
    });

    it('keeps plain-text tail reuse on length-changing edits and shifts tail drawingAnchor and skeListLevel accurately', () => {
        const measure = mockCanvasTextMetrics();
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');

        // Subcase A: 10-page plain-text doc (creates 10 drawingAnchor entries) still hits tail reuse on delta = +1.
        const plainText = `${Array.from({ length: 10 }, (_, i) => `Plain page ${i}`).join('\r')}\r\n`;
        const plainSnapshot: IDocumentData = {
            id: 'plain-tail-reuse',
            body: {
                dataStream: plainText,
                paragraphs: [...plainText.matchAll(/\r/g)].map((match, i) => ({
                    startIndex: match.index!,
                    paragraphId: `p-${i}`,
                    paragraphStyle: { pageBreakBefore: i ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
                sectionBreaks: [{ startIndex: plainText.length - 1, sectionId: 's0' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 220 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        };
        const plainModel = new DocumentDataModel(structuredClone(plainSnapshot));
        const plainView = new DocumentViewModel(plainModel);
        const plainSkeleton = DocumentSkeleton.create(plainView, localeService);
        const plainCold = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(structuredClone(plainSnapshot))), localeService);

        // Subcase B: multi-page doc with tail ordered list + tail inline drawing + tail table.
        const T = DataStreamTreeTokenType;
        const cellStream = `Cell text${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}${cellStream}${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const richBody = `Intro page${T.PARAGRAPH}List one${T.PARAGRAPH}List two${T.PARAGRAPH}Tail image ${T.CUSTOM_BLOCK}${T.PARAGRAPH}${tableStream}${T.PARAGRAPH}${T.SECTION_BREAK}`;
        const tableStart = richBody.indexOf(T.TABLE_START);
        const tableEnd = richBody.indexOf(T.TABLE_END) + 1;
        const drawingOffset = richBody.indexOf(T.CUSTOM_BLOCK);
        const richParagraphs = [...richBody.matchAll(/\r/g)].map((match, i) => ({
            startIndex: match.index!,
            paragraphId: `rp-${i}`,
            ...(i === 1 || i === 2
                ? { bullet: { listId: 'tail-list', listType: PresetListType.ORDER_LIST, nestingLevel: 0 } }
                : {}),
            paragraphStyle: {
                pageBreakBefore: match.index! < tableStart && i > 0 ? BooleanNumber.TRUE : BooleanNumber.FALSE,
            },
        }));
        const richSnapshot: IDocumentData = {
            id: 'rich-tail-reuse',
            body: {
                dataStream: richBody,
                paragraphs: richParagraphs,
                sectionBreaks: [{ startIndex: richBody.length - 1, sectionId: 's-rich' }],
                customBlocks: [{ blockId: 'tail-img', startIndex: drawingOffset }],
                tables: [{ tableId: 'tail-table', startIndex: tableStart, endIndex: tableEnd }],
            },
            drawings: {
                'tail-img': createSkeletonDrawing('tail-img', 'rich-tail-reuse').drawingOrigin,
            },
            tableSource: {
                'tail-table': {
                    tableId: 'tail-table',
                    size: { type: TableSizeType.SPECIFIED, width: { v: 120 } },
                    tableRows: [{
                        tableCells: [{
                            rowSpan: 1,
                            columnSpan: 1,
                            margin: { start: { v: 2 }, end: { v: 2 }, top: { v: 2 }, bottom: { v: 2 } },
                        }],
                        trHeight: { val: { v: 20 }, hRule: TableRowHeightRule.AUTO },
                        cantSplit: BooleanNumber.FALSE,
                        isFirstRow: BooleanNumber.TRUE,
                        repeatHeaderRow: BooleanNumber.FALSE,
                    }],
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 120 } } }],
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: { positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 }, positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 } },
                    dist: { distB: 0, distL: 0, distR: 0, distT: 0 },
                    cellMargin: { start: { v: 2 }, end: { v: 2 }, top: { v: 2 }, bottom: { v: 2 } },
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 220 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        };
        const richModel = new DocumentDataModel(structuredClone(richSnapshot));
        const richView = new DocumentViewModel(richModel);
        const richSkeleton = DocumentSkeleton.create(richView, localeService);
        const richCold = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(structuredClone(richSnapshot))), localeService);

        try {
            // Verify Subcase A: 10 plain-text pages have 10 drawingAnchors yet still converge in 1 publication.
            plainSkeleton.calculate();
            expect(plainSkeleton.getSkeletonData()!.drawingAnchor!.get('')!.size).toBe(10);

            plainModel.apply(JSONX.getInstance().editOp(new TextX().insert(1, { dataStream: 'X' }).serialize(), ['body']));
            plainView.reset(plainModel);
            plainCold.getViewModel().reset(new DocumentDataModel(structuredClone(plainModel.getSnapshot())));
            plainCold.calculate();

            const plainGen = plainSkeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: 1,
                invalidation: { oldStart: 0, oldEnd: 0, newEnd: 1 },
            });
            let plainPubs = 0;
            let plainProgress = plainSkeleton.stepIncrementalLayout(plainGen, 0, 1);
            for (let i = 0; i < 40 && !plainProgress.complete; i++) {
                if (plainProgress.didPublish) plainPubs++;
                plainProgress = plainSkeleton.stepIncrementalLayout(plainGen, 0, 1);
            }
            if (plainProgress.didPublish) plainPubs++;

            expect(plainProgress.complete).toBe(true);
            expect(plainPubs).toBe(1);
            expect([...plainSkeleton.getSkeletonData()!.drawingAnchor!.get('')!.keys()].sort((a, b) => a - b)).toEqual(
                [...plainCold.getSkeletonData()!.drawingAnchor!.get('')!.keys()].sort((a, b) => a - b)
            );
            expect(normalizeSkeleton(plainSkeleton.getSkeletonData()?.pages)).toEqual(
                normalizeSkeleton(plainCold.getSkeletonData()?.pages)
            );

            // Verify Subcase B: tail drawingAnchor (body + table) and skeListLevel shift paragraph.startIndex only.
            richSkeleton.calculate();
            richModel.apply(JSONX.getInstance().editOp(new TextX().insert(1, { dataStream: 'X' }).serialize(), ['body']));
            richView.reset(richModel);
            richCold.getViewModel().reset(new DocumentDataModel(structuredClone(richModel.getSnapshot())));
            richCold.calculate();

            const richGen = richSkeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: 1,
                invalidation: { oldStart: 0, oldEnd: 0, newEnd: 1 },
            });
            let richPubs = 0;
            let richProgress = richSkeleton.stepIncrementalLayout(richGen, 0, 1);
            for (let i = 0; i < 40 && !richProgress.complete; i++) {
                if (richProgress.didPublish) richPubs++;
                richProgress = richSkeleton.stepIncrementalLayout(richGen, 0, 1);
            }
            if (richProgress.didPublish) richPubs++;

            expect(richProgress.complete).toBe(true);
            expect(richPubs).toBe(1);
            expect([...richSkeleton.getSkeletonData()!.drawingAnchor!.get('')!.keys()].sort((a, b) => a - b)).toEqual(
                [...richCold.getSkeletonData()!.drawingAnchor!.get('')!.keys()].sort((a, b) => a - b)
            );
            expect([...richSkeleton.getSkeletonData()!.drawingAnchor!.get('tail-table')!.keys()].sort((a, b) => a - b)).toEqual(
                [...richCold.getSkeletonData()!.drawingAnchor!.get('tail-table')!.keys()].sort((a, b) => a - b)
            );
            const actualList = richSkeleton.getSkeletonData()!.skeListLevel!.get('tail-list')!;
            const expectedList = richCold.getSkeletonData()!.skeListLevel!.get('tail-list')!;
            expect(actualList.map((lvl) => lvl.map((entry) => ({
                startIndex: entry.paragraph.startIndex,
                startIndexItem: entry.bullet.startIndexItem,
            })))).toEqual(expectedList.map((lvl) => lvl.map((entry) => ({
                startIndex: entry.paragraph.startIndex,
                startIndexItem: entry.bullet.startIndexItem,
            }))));

            // Subcase C: inserting a list item on page 0 changes the prefix list counter,
            // so the list-prefix guard must decline tail reuse and re-number the tail list.
            const insertedListItem = 'Extra item\r';
            richModel.apply(JSONX.getInstance().editOp(
                new TextX().insert(insertedListItem.length, {
                    dataStream: insertedListItem,
                    paragraphs: [{
                        startIndex: insertedListItem.length - 1,
                        paragraphId: 'extra-list-item',
                        bullet: { listType: PresetListType.ORDER_LIST, listId: 'tail-list', nestingLevel: 0 },
                    }],
                }).serialize(),
                ['body']
            ));
            richView.reset(richModel);
            richCold.getViewModel().reset(new DocumentDataModel(structuredClone(richModel.getSnapshot())));
            richCold.calculate();

            const listChangedGen = richSkeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: insertedListItem.length,
                invalidation: { oldStart: 0, oldEnd: 0, newEnd: insertedListItem.length },
            });
            let listChangedProgress = richSkeleton.stepIncrementalLayout(listChangedGen, 0, 1);
            for (let i = 0; i < 60 && !listChangedProgress.complete; i++) {
                listChangedProgress = richSkeleton.stepIncrementalLayout(listChangedGen, 0, 1);
            }
            expect(listChangedProgress.complete).toBe(true);
            const updatedList = richSkeleton.getSkeletonData()!.skeListLevel!.get('tail-list')!;
            const expectedUpdatedList = richCold.getSkeletonData()!.skeListLevel!.get('tail-list')!;
            expect(updatedList.map((lvl) => lvl.map((entry) => ({
                startIndex: entry.paragraph.startIndex,
                startIndexItem: entry.bullet.startIndexItem,
            })))).toEqual(expectedUpdatedList.map((lvl) => lvl.map((entry) => ({
                startIndex: entry.paragraph.startIndex,
                startIndexItem: entry.bullet.startIndexItem,
            }))));
            expect(normalizeSkeleton(richSkeleton.getSkeletonData()?.pages)).toEqual(
                normalizeSkeleton(richCold.getSkeletonData()?.pages)
            );
        } finally {
            plainCold.dispose();
            plainSkeleton.dispose();
            richCold.dispose();
            richSkeleton.dispose();
            univer.dispose();
            measure.mockRestore();
        }
    });

    it('keeps exact tail reuse for a cumulative invalidation that covers a cancelled earlier edit', () => {
        const measure = mockCanvasTextMetrics();
        const text = Array.from({ length: 6 }, (_, i) => `Page ${i}`).join('\r');
        const { injector, dataModel, viewModel } = createParagraphLayoutTestBed(text, {
            body: {
                paragraphs: [...`${text}\r`.matchAll(/\r/g)].map((match, i) => ({
                    startIndex: match.index!,
                    paragraphId: `p${i}`,
                    paragraphStyle: { pageBreakBefore: i ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const skeleton = injector.get(DocumentSkeleton);
        const cold = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(structuredClone(dataModel.getSnapshot()))), localeService);
        try {
            skeleton.calculate();

            // Keystroke 1 at offset 4, cancelled before completion.
            dataModel.apply(JSONX.getInstance().editOp(new TextX().retain(4).insert(1, { dataStream: 'a' }).serialize(), ['body']));
            viewModel.reset(dataModel);
            const first = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: 4,
                priorityAnchor: 5,
                invalidation: { oldStart: 4, oldEnd: 4, newEnd: 5 },
            });
            expect(skeleton.stepIncrementalLayout(first, 0, 1).complete).toBe(false);
            skeleton.cancelIncrementalLayout(first);

            // Keystroke 2 at offset 5 with cumulative invalidation [4, 4) -> [4, 6) matching _pendingWorkerEditBatch.
            dataModel.apply(JSONX.getInstance().editOp(new TextX().retain(5).insert(1, { dataStream: 'b' }).serialize(), ['body']));
            viewModel.reset(dataModel);
            cold.getViewModel().reset(new DocumentDataModel(structuredClone(dataModel.getSnapshot())));
            cold.calculate();

            const second = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: 4,
                priorityAnchor: 6,
                invalidation: { oldStart: 4, oldEnd: 4, newEnd: 6 },
            });
            let publications = 0;
            let progress = skeleton.stepIncrementalLayout(second, 0, 1);
            for (let i = 0; i < 40 && !progress.complete; i++) {
                if (progress.didPublish) publications++;
                progress = skeleton.stepIncrementalLayout(second, 0, 1);
            }
            if (progress.didPublish) publications++;

            expect(progress.complete).toBe(true);
            expect(publications).toBe(1);
            expect(normalizeSkeleton(skeleton.getSkeletonData()?.pages)).toEqual(
                normalizeSkeleton(cold.getSkeletonData()?.pages)
            );
        } finally {
            cold.dispose();
            skeleton.dispose();
            measure.mockRestore();
        }
    });

    it('keeps local caret on its target page at first didPublishAnchor after a remote deletion at document start', () => {
        const measure = mockCanvasTextMetrics();
        const text = Array.from({ length: 10 }, (_, i) => `Page ${i}`).join('\r');
        const { injector, dataModel, viewModel } = createParagraphLayoutTestBed(text, {
            body: {
                paragraphs: [...`${text}\r`.matchAll(/\r/g)].map((match, i) => ({
                    startIndex: match.index!,
                    paragraphId: `p${i}`,
                    paragraphStyle: { pageBreakBefore: i ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const skeleton = injector.get(DocumentSkeleton);
        const cold = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel(structuredClone(dataModel.getSnapshot()))),
            localeService
        );
        try {
            skeleton.calculate();
            const initialCaret = dataModel.getBody()!.dataStream.indexOf('Page 5');
            expect(initialCaret).toBe(35);
            expect(skeleton.findNodePositionByCharIndex(initialCaret, false)?.page).toBe(5);

            // Remote deletion of char 0 ('P' -> 'age 0'); local caret shifts 35 -> 34.
            dataModel.apply(JSONX.getInstance().editOp(new TextX().delete(1).serialize(), ['body']));
            viewModel.reset(dataModel);
            const nextCaret = initialCaret - 1;
            expect(nextCaret).toBe(34);

            const generation = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: nextCaret,
                priorityAnchor: nextCaret,
                invalidation: { oldStart: 0, oldEnd: 1, newEnd: 0 },
                preserveInteractionWindow: true,
                reuseUnaffectedTail: false,
            });
            let progress = skeleton.stepIncrementalLayout(generation, 0, 1);
            for (let i = 0; i < 40 && !progress.didPublishAnchor; i++) {
                progress = skeleton.stepIncrementalLayout(generation, 0, 1);
            }

            expect(progress.didPublishAnchor).toBe(true);
            expect(progress.anchorReady).toBe(true);
            expect(skeleton.getSkeletonData()!.pages[0].isLayoutPlaceholder).toBe(true);
            expect(skeleton.getSkeletonData()!.pages[4].ed).toBe(nextCaret - 1);
            expect(skeleton.findNodePositionByCharIndex(nextCaret, false)?.page).toBe(5);
            expect(skeleton.findNodeByCharIndex(nextCaret)?.content).toBe('P');

            // Cancelling the foreground preview must retain the offset-0 invalidation in the baseline ledger.
            skeleton.cancelIncrementalLayout(generation);
            const page2Offset = dataModel.getBody()!.dataStream.indexOf('Page 2');
            dataModel.apply(JSONX.getInstance().editOp(
                new TextX().retain(page2Offset).insert(1, { dataStream: 'Z' }).serialize(),
                ['body']
            ));
            viewModel.reset(dataModel);
            cold.getViewModel().reset(new DocumentDataModel(structuredClone(dataModel.getSnapshot())));
            cold.calculate();

            const canonical = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: page2Offset,
                priorityAnchor: page2Offset + 1,
                invalidation: { oldStart: page2Offset, oldEnd: page2Offset, newEnd: page2Offset + 1 },
            });
            let canonicalProgress = skeleton.stepIncrementalLayout(canonical, 0, 1);
            for (let i = 0; i < 80 && !canonicalProgress.complete; i++) {
                canonicalProgress = skeleton.stepIncrementalLayout(canonical, 0, 1);
            }
            expect(canonicalProgress.complete).toBe(true);
            expect(skeleton.findNodeByCharIndex(0)?.content).toBe('a');
            expect(normalizeSkeleton(skeleton.getSkeletonData()?.pages)).toEqual(
                normalizeSkeleton(cold.getSkeletonData()?.pages)
            );
        } finally {
            cold.dispose();
            skeleton.dispose();
            measure.mockRestore();
        }
    });

    it('preserves priorityPage offsets in retainedBridgePages on unbounded remote edits and never promotes placeholder layouts', () => {
        const measure = mockCanvasTextMetrics();
        const text = Array.from({ length: 10 }, (_, i) => `Page ${i}`).join('\r');
        const { injector, dataModel, viewModel } = createParagraphLayoutTestBed(text, {
            body: {
                paragraphs: [...`${text}\r`.matchAll(/\r/g)].map((match, i) => ({
                    startIndex: match.index!,
                    paragraphId: `p${i}`,
                    paragraphStyle: { pageBreakBefore: i ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const skeleton = injector.get(DocumentSkeleton);
        const cold = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel(structuredClone(dataModel.getSnapshot()))),
            localeService
        );
        try {
            skeleton.calculate();
            const initialCaret = dataModel.getBody()!.dataStream.indexOf('Page 5');

            // Subcase A: preserveInteractionWindow stepped all the way to complete still has
            // placeholder page 0 and must neither overwrite _lastCompleteSkeletonData nor clear
            // the pending baseline invalidation ledger.
            dataModel.apply(JSONX.getInstance().editOp(new TextX().delete(1).serialize(), ['body']));
            viewModel.reset(dataModel);
            const firstCaret = initialCaret - 1;
            const previewGen = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: firstCaret,
                priorityAnchor: firstCaret,
                invalidation: { oldStart: 0, oldEnd: 1, newEnd: 0 },
                preserveInteractionWindow: true,
            });
            let previewProgress = skeleton.stepIncrementalLayout(previewGen, 0, 1);
            for (let i = 0; i < 80 && !previewProgress.complete; i++) {
                previewProgress = skeleton.stepIncrementalLayout(previewGen, 0, 1);
            }
            expect(previewProgress.complete).toBe(true);
            expect(skeleton.getSkeletonData()!.pages[0].isLayoutPlaceholder).toBe(true);

            // Subcase B: a second disjoint remote edit enters unbounded state and falls back
            // to retainedBridgePages; priorityPage must keep its exact post-edit offset (33).
            dataModel.apply(JSONX.getInstance().editOp(new TextX().retain(1).delete(1).serialize(), ['body']));
            viewModel.reset(dataModel);
            const secondCaret = initialCaret - 2;
            const unboundedGen = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: secondCaret,
                priorityAnchor: secondCaret,
                invalidation: { oldStart: 1, oldEnd: 2, newEnd: 1 },
                preserveInteractionWindow: true,
                reuseUnaffectedTail: false,
            });
            let unboundedProgress = skeleton.stepIncrementalLayout(unboundedGen, 0, 1);
            for (let i = 0; i < 80 && !unboundedProgress.didPublishAnchor; i++) {
                unboundedProgress = skeleton.stepIncrementalLayout(unboundedGen, 0, 1);
            }

            expect(unboundedProgress.didPublishAnchor).toBe(true);
            expect(unboundedProgress.anchorReady).toBe(true);
            expect(skeleton.findNodePositionByCharIndex(secondCaret, false)?.page).toBe(5);
            expect(skeleton.findNodeByCharIndex(secondCaret)?.content).toBe('P');

            // Final canonical layout from a later anchor must still repair page 0 from offset 0.
            skeleton.cancelIncrementalLayout(unboundedGen);
            cold.getViewModel().reset(new DocumentDataModel(structuredClone(dataModel.getSnapshot())));
            cold.calculate();
            const page3Offset = dataModel.getBody()!.dataStream.indexOf('Page 3');
            const canonicalGen = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: page3Offset,
                priorityAnchor: page3Offset,
                invalidation: { oldStart: page3Offset, oldEnd: page3Offset, newEnd: page3Offset },
            });
            let canonicalProgress = skeleton.stepIncrementalLayout(canonicalGen, 0, 1);
            for (let i = 0; i < 80 && !canonicalProgress.complete; i++) {
                canonicalProgress = skeleton.stepIncrementalLayout(canonicalGen, 0, 1);
            }
            expect(canonicalProgress.complete).toBe(true);
            expect(skeleton.findNodeByCharIndex(0)?.content).toBe('a');
            expect(skeleton.findNodeByCharIndex(1)?.content).toBe('e');
            expect(normalizeSkeleton(skeleton.getSkeletonData()?.pages)).toEqual(
                normalizeSkeleton(cold.getSkeletonData()?.pages)
            );
        } finally {
            cold.dispose();
            skeleton.dispose();
            measure.mockRestore();
        }
    });

    it('shares glyph arrays on reused tail clones when cloneReusedTailGlyphs is false while isolating containers and footnotes', () => {
        const measure = mockCanvasTextMetrics();
        const univer = new Univer();
        const localeService = univer.__getInjector().get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');

        const page0 = 'First page text';
        const page1 = 'Second page text';
        const page2Prefix = 'Third page note ';
        const page2 = `${page2Prefix}\uFFFC end`;
        const dataStream = `${page0}\r${page1}\r${page2}\r\n`;
        const p0End = page0.length;
        const p1End = p0End + 1 + page1.length;
        const p2End = p1End + 1 + page2.length;
        const noteRefOffset = p1End + 1 + page2Prefix.length;
        const snapshot: IDocumentData = {
            id: 'shallow-tail-footnote',
            body: {
                dataStream,
                paragraphs: [
                    { startIndex: p0End, paragraphId: 'p0', paragraphStyle: { pageBreakBefore: BooleanNumber.FALSE } },
                    { startIndex: p1End, paragraphId: 'p1', paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
                    { startIndex: p2End, paragraphId: 'p2', paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
                ],
                sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 's0' }],
                customRanges: [{
                    rangeId: 'fn-ref-1',
                    rangeType: CustomRangeType.FOOTNOTE,
                    startIndex: noteRefOffset,
                    endIndex: noteRefOffset,
                    wholeEntity: true,
                    properties: { noteId: 'fn-1' },
                }],
            },
            notes: {
                'fn-1': {
                    noteId: 'fn-1',
                    type: 'footnote',
                    body: {
                        dataStream: 'Footnote body\r\n',
                        paragraphs: [{ startIndex: 13, paragraphId: 'fn-p0' }],
                        sectionBreaks: [{ startIndex: 14, sectionId: 'fn-s0' }],
                    },
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 320, height: 220 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        };

        const workerModel = new DocumentDataModel(structuredClone(snapshot));
        const workerView = new DocumentViewModel(workerModel);
        const workerSkeleton = DocumentSkeleton.create(workerView, localeService, {
            isolateIncrementalPublications: false,
            cloneReusedTailGlyphs: false,
        });
        const mainModel = new DocumentDataModel(structuredClone(snapshot));
        const mainView = new DocumentViewModel(mainModel);
        const mainSkeleton = DocumentSkeleton.create(mainView, localeService);

        try {
            workerSkeleton.calculate();
            mainSkeleton.calculate();

            const workerBaselinePage1 = workerSkeleton.getSkeletonData()!.pages[1];
            const workerBaselineDivide1 = workerBaselinePage1.sections[0].columns[0].lines[0].divides[0];
            const workerBaselinePage2 = workerSkeleton.getSkeletonData()!.pages[2];
            const originalRefIndex = workerBaselinePage2.notes![0].referenceIndex;

            const mainBaselinePage1 = mainSkeleton.getSkeletonData()!.pages[1];
            const mainBaselineDivide1 = mainBaselinePage1.sections[0].columns[0].lines[0].divides[0];

            const edit = JSONX.getInstance().editOp(new TextX().insert(1, { dataStream: 'X' }).serialize(), ['body']);
            workerModel.apply(edit);
            workerView.reset(workerModel);
            mainModel.apply(edit);
            mainView.reset(mainModel);

            const runToComplete = (target: DocumentSkeleton) => {
                const gen = target.startIncrementalLayout({
                    reason: 'edit',
                    anchor: 0,
                    priorityAnchor: 1,
                    invalidation: { oldStart: 0, oldEnd: 0, newEnd: 1 },
                });
                let progress = target.stepIncrementalLayout(gen, 0, 1);
                for (let i = 0; i < 40 && !progress.complete; i++) {
                    progress = target.stepIncrementalLayout(gen, 0, 1);
                }
                return progress;
            };

            expect(runToComplete(workerSkeleton).complete).toBe(true);
            expect(runToComplete(mainSkeleton).complete).toBe(true);

            const workerNextPage1 = workerSkeleton.getSkeletonData()!.pages[1];
            const workerNextDivide1 = workerNextPage1.sections[0].columns[0].lines[0].divides[0];
            const workerNextPage2 = workerSkeleton.getSkeletonData()!.pages[2];

            // Worker shallow tail clone isolates pages, divides, and footnotes while sharing glyph arrays.
            expect(workerNextPage1).not.toBe(workerBaselinePage1);
            expect(workerNextDivide1).not.toBe(workerBaselineDivide1);
            expect(workerNextDivide1.glyphGroup).toBe(workerBaselineDivide1.glyphGroup);
            expect(workerNextPage1.st).toBe(workerBaselinePage1.st + 1);
            expect(workerBaselinePage2.notes![0].referenceIndex).toBe(originalRefIndex);
            expect(workerNextPage2.notes![0].referenceIndex).toBe(originalRefIndex + 1);

            // Main interactive skeleton still clones glyphs so hit-tested glyph.parent points to the new divide.
            const mainNextPage1 = mainSkeleton.getSkeletonData()!.pages[1];
            const mainNextDivide1 = mainNextPage1.sections[0].columns[0].lines[0].divides[0];
            expect(mainNextDivide1.glyphGroup).not.toBe(mainBaselineDivide1.glyphGroup);
            expect(mainNextDivide1.glyphGroup[0].parent).toBe(mainNextDivide1);
        } finally {
            workerSkeleton.dispose();
            mainSkeleton.dispose();
            univer.dispose();
            measure.mockRestore();
        }
    });

    it('drops cross-generation glyph.parent and boundary drawingAnchor references across alternating adjacent-page edits', async () => {
        const measure = mockCanvasTextMetrics();
        const text = Array.from({ length: 10 }, (_, i) => `Page ${i}`).join('\r');
        const { injector, dataModel, viewModel } = createParagraphLayoutTestBed(text, {
            body: {
                paragraphs: [...`${text}\r`.matchAll(/\r/g)].map((match, i) => ({
                    startIndex: match.index!,
                    paragraphId: `p${i}`,
                    paragraphStyle: { pageBreakBefore: i ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');

        const workerSkeleton = DocumentSkeleton.create(viewModel, localeService, {
            isolateIncrementalPublications: false,
            cloneReusedTailGlyphs: false,
        });
        const page0Offset = 0;
        const page1Offset = dataModel.getBody()!.dataStream.indexOf('Page 1');
        const seenPages = new Set<WeakRef<IDocumentSkeletonPage>>();
        const trackedPages = new WeakSet<IDocumentSkeletonPage>();

        const recordPages = (pages: IDocumentSkeletonPage[]) => {
            for (const page of pages) {
                if (!trackedPages.has(page)) {
                    trackedPages.add(page);
                    seenPages.add(new WeakRef(page));
                }
            }
        };

        try {
            const initGen = workerSkeleton.startIncrementalLayout({ reason: 'initial', anchor: 0 });
            let initProgress = workerSkeleton.stepIncrementalLayout(initGen, Number.POSITIVE_INFINITY);
            while (!initProgress.complete) {
                initProgress = workerSkeleton.stepIncrementalLayout(initGen, Number.POSITIVE_INFINITY);
            }
            recordPages(workerSkeleton.getSkeletonData()!.pages);

            for (let edit = 0; edit < 20; edit++) {
                const offset = edit % 2 === 0 ? page0Offset : page1Offset;
                const ch = String.fromCharCode(65 + (edit % 26));
                const tx = new TextX();
                if (offset > 0) tx.retain(offset);
                tx.delete(1).insert(1, { dataStream: ch });
                dataModel.apply(JSONX.getInstance().editOp(tx.serialize(), ['body']));
                viewModel.reset(dataModel);

                const gen = workerSkeleton.startIncrementalLayout({
                    reason: 'edit',
                    anchor: offset,
                    priorityAnchor: offset + 1,
                    invalidation: { oldStart: offset, oldEnd: offset + 1, newEnd: offset + 1 },
                    reuseUnaffectedTail: true,
                });
                let progress = workerSkeleton.stepIncrementalLayout(gen, Number.POSITIVE_INFINITY);
                for (let step = 0; step < 40 && !progress.complete; step++) {
                    progress = workerSkeleton.stepIncrementalLayout(gen, Number.POSITIVE_INFINITY);
                }
                expect(progress.complete).toBe(true);

                const current = workerSkeleton.getSkeletonData()!;
                recordPages(current.pages);
                const livePageSet = new Set(current.pages);

                // Every glyph on a Worker skeleton must have its parent detached so shared
                // glyphGroup arrays never retain evicted divides/pages/skeletons.
                for (const page of current.pages) {
                    expect(page.parent).toBe(current);
                    for (const section of page.sections) {
                        for (const column of section.columns) {
                            for (const line of column.lines) {
                                for (const divide of line.divides) {
                                    for (const glyph of divide.glyphGroup) {
                                        expect(glyph.parent).toBeUndefined();
                                    }
                                }
                            }
                        }
                    }
                }

                // Every drawingAnchor line must belong to a currently live page (boundary
                // page clones must remap drawingAnchor instead of retaining the old page).
                for (const anchor of current.drawingAnchor?.get('')?.values() ?? []) {
                    for (const line of anchor.elements) {
                        const ownerPage = line.parent?.parent?.parent;
                        expect(ownerPage != null && livePageSet.has(ownerPage)).toBe(true);
                    }
                }
            }

            if (typeof globalThis.gc === 'function') {
                await new Promise((resolve) => setTimeout(resolve, 0));
                globalThis.gc();
                await new Promise((resolve) => setTimeout(resolve, 0));
                globalThis.gc();
                const surviving = [...seenPages].filter((ref) => ref.deref() != null).length;
                expect(surviving).toBe(10);
            }
        } finally {
            workerSkeleton.dispose();
            measure.mockRestore();
        }
    });

    it('preserves nested list parent-closure numbering across consecutive tail-reusing edits and declines unmergeable state', () => {
        const measure = mockCanvasTextMetrics();
        const collectBullets = (skeleton: DocumentSkeleton) =>
            skeleton.getSkeletonData()!.pages.flatMap((page) =>
                page.sections.flatMap((section) =>
                    section.columns.flatMap((column) =>
                        column.lines.flatMap((line) =>
                            line.divides.flatMap((divide) =>
                                divide.glyphGroup
                                    .filter((glyph) => glyph.glyphType === GlyphType.LIST)
                                    .map((glyph) => glyph.content)
                            )
                        )
                    )
                )
            );
        const buildNestedListDoc = (
            texts: string[],
            levels: number[],
            pageBreakFromIndex: number
        ) => {
            const stream = texts.join('\r');
            const paragraphs = [...`${stream}\r`.matchAll(/\r/g)].map((match, index) => ({
                startIndex: match.index!,
                paragraphId: `nested-${index}`,
                bullet: {
                    listId: 'nested-list',
                    listType: PresetListType.ORDER_LIST,
                    nestingLevel: levels[index],
                },
                paragraphStyle: {
                    pageBreakBefore: index >= pageBreakFromIndex ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                },
            }));
            const bed = createParagraphLayoutTestBed(stream, {
                body: { paragraphs },
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 320, height: 220 },
                    marginTop: 20,
                    marginBottom: 20,
                    marginLeft: 20,
                    marginRight: 20,
                },
            });
            const locale = bed.injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: {} });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');
            return { ...bed, locale };
        };
        const runToCompletion = (skeleton: DocumentSkeleton, generation: number) => {
            let progress = skeleton.stepIncrementalLayout(generation, 0, 1);
            for (let step = 0; step < 80 && !progress.complete; step++) {
                progress = skeleton.stepIncrementalLayout(generation, 0, 1);
            }
            expect(progress.complete).toBe(true);
            return progress;
        };

        // Scenario 1: [0, 1, 0, 1, 1, 1] with page breaks before paragraphs 3-6 (indexes 2-5).
        const baseTexts = ['Parent A', 'Child A1', 'Parent B', 'Child B1', 'Child B2', 'Child B3'];
        const baseLevels = [0, 1, 0, 1, 1, 1];
        const bed = buildNestedListDoc(baseTexts, baseLevels, 2);
        const skeleton = bed.injector.get(DocumentSkeleton);
        const cold = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel(structuredClone(bed.dataModel.getSnapshot()))),
            bed.locale
        );

        // Scenario 2: [0, 1 | 1, 0, 1] with length-changing edits (delta > 0 and delta < 0).
        const shiftBed = buildNestedListDoc(
            ['Parent A', 'Child A1', 'Child A2', 'Parent B', 'Child B1'],
            [0, 1, 1, 0, 1],
            2
        );
        const shiftSkeleton = shiftBed.injector.get(DocumentSkeleton);
        const shiftCold = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel(structuredClone(shiftBed.dataModel.getSnapshot()))),
            shiftBed.locale
        );

        try {
            skeleton.calculate();
            expect(collectBullets(skeleton)).toEqual(['1.', 'a.', '2.', 'a.', 'b.', 'c.']);

            // Edit 1: equal-length replacement in Parent A on page 0 -> reuses tail pages 1-4.
            const parentAChar = bed.dataModel.getBody()!.dataStream.indexOf('A');
            bed.dataModel.apply(JSONX.getInstance().editOp(
                new TextX().retain(parentAChar).delete(1).insert(1, { dataStream: 'X' }).serialize(),
                ['body']
            ));
            bed.viewModel.reset(bed.dataModel);
            cold.getViewModel().reset(new DocumentDataModel(structuredClone(bed.dataModel.getSnapshot())));
            cold.calculate();

            const edit1Progress = runToCompletion(skeleton, skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: parentAChar,
                priorityAnchor: parentAChar + 1,
                invalidation: { oldStart: parentAChar, oldEnd: parentAChar + 1, newEnd: parentAChar + 1 },
                reuseUnaffectedTail: true,
            }));
            expect(edit1Progress.reusedTailStart).toBe(1);
            expect(collectBullets(skeleton)).toEqual(['1.', 'a.', '2.', 'a.', 'b.', 'c.']);
            expect(normalizeSkeleton(skeleton.getSkeletonData()?.skeListLevel)).toEqual(
                normalizeSkeleton(cold.getSkeletonData()?.skeListLevel)
            );

            // Edit 2: equal-length replacement in Child B1 on page 2 -> children under B must stay a., b., c.
            const childB1Char = bed.dataModel.getBody()!.dataStream.indexOf('B1');
            bed.dataModel.apply(JSONX.getInstance().editOp(
                new TextX().retain(childB1Char).delete(1).insert(1, { dataStream: 'Y' }).serialize(),
                ['body']
            ));
            bed.viewModel.reset(bed.dataModel);
            cold.getViewModel().reset(new DocumentDataModel(structuredClone(bed.dataModel.getSnapshot())));
            cold.calculate();

            const edit2Progress = runToCompletion(skeleton, skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: childB1Char,
                priorityAnchor: childB1Char + 1,
                invalidation: { oldStart: childB1Char, oldEnd: childB1Char + 1, newEnd: childB1Char + 1 },
                reuseUnaffectedTail: true,
            }));
            expect(edit2Progress.reusedTailStart).toBe(3);
            expect(collectBullets(skeleton)).toEqual(['1.', 'a.', '2.', 'a.', 'b.', 'c.']);
            expect(normalizeSkeleton(skeleton.getSkeletonData()?.pages)).toEqual(
                normalizeSkeleton(cold.getSkeletonData()?.pages)
            );
            expect(normalizeSkeleton(skeleton.getSkeletonData()?.skeListLevel)).toEqual(
                normalizeSkeleton(cold.getSkeletonData()?.skeListLevel)
            );

            // Scenario 1b: if baseline closedLevels is missing and cannot preserve the parent boundary,
            // tail reuse is declined at page 1 so Parent B is re-laid out to rebuild its closure before
            // safely converging at page 2; numbering and skeListLevel still match fresh layout.
            const baselineLevels = skeleton.getSkeletonData()!.skeListLevel!.get('nested-list')!;
            delete baselineLevels[0][1].closedLevels;
            bed.dataModel.apply(JSONX.getInstance().editOp(
                new TextX().retain(parentAChar).delete(1).insert(1, { dataStream: 'Z' }).serialize(),
                ['body']
            ));
            bed.viewModel.reset(bed.dataModel);
            cold.getViewModel().reset(new DocumentDataModel(structuredClone(bed.dataModel.getSnapshot())));
            cold.calculate();

            const fallbackProgress = runToCompletion(skeleton, skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: parentAChar,
                priorityAnchor: parentAChar + 1,
                invalidation: { oldStart: parentAChar, oldEnd: parentAChar + 1, newEnd: parentAChar + 1 },
                reuseUnaffectedTail: true,
            }));
            expect(fallbackProgress.reusedTailStart).toBe(2);
            expect(collectBullets(skeleton)).toEqual(['1.', 'a.', '2.', 'a.', 'b.', 'c.']);
            expect(normalizeSkeleton(skeleton.getSkeletonData()?.skeListLevel)).toEqual(
                normalizeSkeleton(cold.getSkeletonData()?.skeListLevel)
            );

            // Scenario 2: length-changing edits before a tail child + parent reset keep closedLevels offsets accurate.
            shiftSkeleton.calculate();
            expect(collectBullets(shiftSkeleton)).toEqual(['1.', 'a.', 'b.', '2.', 'a.']);

            const shiftInsertAt = shiftBed.dataModel.getBody()!.dataStream.indexOf('A');
            shiftBed.dataModel.apply(JSONX.getInstance().editOp(
                new TextX().retain(shiftInsertAt).insert(4, { dataStream: '1234' }).serialize(),
                ['body']
            ));
            shiftBed.viewModel.reset(shiftBed.dataModel);
            shiftCold.getViewModel().reset(new DocumentDataModel(structuredClone(shiftBed.dataModel.getSnapshot())));
            shiftCold.calculate();
            const growProgress = runToCompletion(shiftSkeleton, shiftSkeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: shiftInsertAt,
                priorityAnchor: shiftInsertAt + 4,
                invalidation: { oldStart: shiftInsertAt, oldEnd: shiftInsertAt, newEnd: shiftInsertAt + 4 },
                reuseUnaffectedTail: true,
            }));
            expect(growProgress.reusedTailStart).toBe(1);
            expect(normalizeSkeleton(shiftSkeleton.getSkeletonData()?.skeListLevel)).toEqual(
                normalizeSkeleton(shiftCold.getSkeletonData()?.skeListLevel)
            );

            // Delete 6 characters inside Parent A on page 0 (delta < 0, keeping '\r'),
            // then edit Child A2 on page 1 (must stay 'b.').
            shiftBed.dataModel.apply(JSONX.getInstance().editOp(
                new TextX().delete(6).serialize(),
                ['body']
            ));
            shiftBed.viewModel.reset(shiftBed.dataModel);
            const shrinkProgress = runToCompletion(shiftSkeleton, shiftSkeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: 0,
                invalidation: { oldStart: 0, oldEnd: 6, newEnd: 0 },
                reuseUnaffectedTail: true,
            }));
            expect(shrinkProgress.reusedTailStart).toBe(1);

            const childA2Char = shiftBed.dataModel.getBody()!.dataStream.indexOf('A2');
            shiftBed.dataModel.apply(JSONX.getInstance().editOp(
                new TextX().retain(childA2Char).delete(1).insert(1, { dataStream: 'Q' }).serialize(),
                ['body']
            ));
            shiftBed.viewModel.reset(shiftBed.dataModel);
            shiftCold.getViewModel().reset(new DocumentDataModel(structuredClone(shiftBed.dataModel.getSnapshot())));
            shiftCold.calculate();
            runToCompletion(shiftSkeleton, shiftSkeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: childA2Char,
                priorityAnchor: childA2Char + 1,
                invalidation: { oldStart: childA2Char, oldEnd: childA2Char + 1, newEnd: childA2Char + 1 },
                reuseUnaffectedTail: true,
            }));
            expect(collectBullets(shiftSkeleton)).toEqual(['1.', 'a.', 'b.', '2.', 'a.']);
            expect(normalizeSkeleton(shiftSkeleton.getSkeletonData()?.pages)).toEqual(
                normalizeSkeleton(shiftCold.getSkeletonData()?.pages)
            );
            expect(normalizeSkeleton(shiftSkeleton.getSkeletonData()?.skeListLevel)).toEqual(
                normalizeSkeleton(shiftCold.getSkeletonData()?.skeListLevel)
            );
        } finally {
            cold.dispose();
            skeleton.dispose();
            shiftCold.dispose();
            shiftSkeleton.dispose();
            measure.mockRestore();
        }
    });
});

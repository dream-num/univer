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

import type { IDocDrawingPosition, IDocumentData } from '@univerjs/core';
import {
    AlignTypeH,
    AlignTypeV,
    BooleanNumber,
    ColumnSeparatorType,
    DocumentDataModel,
    DocumentFlavor,
    DrawingTypeEnum,
    LocaleService,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    Tools,
} from '@univerjs/core';
import {
    DocumentEditArea,
    DocumentSkeleton,
    DocumentSkeletonPageType,
    DocumentViewModel,
    FontCache,
    setDocsTableRenderViewportProvider,
} from '@univerjs/engine-render';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { IDrawingAnchorInPage } from '../drawing-wrapping-position';
import { findDrawingAnchor, findDrawingAnchorLookup, getDrawingWrappingPosition } from '../drawing-wrapping-position';

const { INLINE, WRAP_NONE, WRAP_SQUARE, WRAP_TOP_AND_BOTTOM } = PositionedObjectLayoutType;

function anchor(layoutType = INLINE, marginLeft = 50, position?: Partial<IDocDrawingPosition>): IDrawingAnchorInPage {
    return {
        page: { pageWidth: 720, pageHeight: 960, marginLeft, marginTop: 64 },
        pageMarginLeft: marginLeft,
        pageMarginTop: 64,
        skeDrawing: {
            aLeft: 150,
            aTop: 200,
            width: 120,
            height: 60,
            columnLeft: 24,
            lineTop: 180,
            blockAnchorTop: 160,
            drawingOrigin: {
                layoutType,
                docTransform: {
                    size: { width: 120, height: 60 },
                    angle: 0,
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 150 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 264 },
                    ...position,
                },
            },
        },
    } as IDrawingAnchorInPage;
}

describe('getDrawingWrappingPosition', () => {
    it.each([false, true])('uses the indented column anchor, including traditional paragraph normalization: %s', (traditional) => {
        const source = anchor(WRAP_SQUARE);
        source.skeDrawing.aLeft = 100;
        source.skeDrawing.columnLeft = 0;
        source.skeDrawing.blockAnchorLeft = 40;
        source.skeDrawing.normalizeTraditionalColumnAnchor = traditional;
        for (const vertical of [ObjectRelativeFromV.PAGE, ObjectRelativeFromV.PARAGRAPH, ObjectRelativeFromV.LINE]) {
            const result = getDrawingWrappingPosition(source, WRAP_SQUARE, ObjectRelativeFromH.COLUMN, vertical);
            const columnOrigin = vertical === ObjectRelativeFromV.LINE ? 0 : 40 - 50 - (traditional && vertical === ObjectRelativeFromV.PARAGRAPH ? 50 : 0);
            expect(result.positionH.posOffset! + columnOrigin + source.pageMarginLeft).toBe(150);
        }
    });

    it('compensates the horizontal column origin when its vertical paragraph reference changes', () => {
        const source = anchor(WRAP_SQUARE, 50, {
            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 20 },
            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
        });
        Object.assign(source.skeDrawing, { columnLeft: 0, blockAnchorLeft: 40, normalizeTraditionalColumnAnchor: true, aLeft: -40 });
        const result = getDrawingWrappingPosition(source, WRAP_SQUARE, undefined, ObjectRelativeFromV.MARGIN);
        expect(result.positionH).toEqual({ relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: -30 });
    });

    it.each([50, 200 / 3])('keeps an inline drawing at its rendered position with margin %s', (margin) => {
        const source = anchor(INLINE, margin);
        for (const layout of [WRAP_NONE, WRAP_SQUARE, WRAP_TOP_AND_BOTTOM]) {
            const result = getDrawingWrappingPosition(source, layout);
            expect(result.positionH.posOffset).toBeCloseTo(150 + margin);
            expect(result.positionV.posOffset).toBe(264);
        }
        expect(source.skeDrawing.drawingOrigin.docTransform.positionH.posOffset).toBe(150);
    });

    it.each([-35, 0, 120])('round-trips wrapped and overlay page offsets without drift: %s', (offset) => {
        const source = anchor(WRAP_SQUARE);
        source.skeDrawing.aLeft = offset;
        source.skeDrawing.drawingOrigin.docTransform.positionH.posOffset = offset;
        const overlay = getDrawingWrappingPosition(source, WRAP_NONE);
        expect(overlay.positionH.posOffset).toBe(offset);
        source.skeDrawing.drawingOrigin = { ...source.skeDrawing.drawingOrigin, layoutType: WRAP_NONE, docTransform: overlay };
        expect(getDrawingWrappingPosition(source, WRAP_SQUARE).positionH.posOffset).toBe(offset);
    });

    it('preserves floating alignments and percentages when only the wrap exclusion or layer changes', () => {
        const positions = {
            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, align: AlignTypeH.RIGHT },
            positionV: { relativeFrom: ObjectRelativeFromV.PAGE, percent: 0.25 },
        };
        for (const [from, to] of [[WRAP_NONE, WRAP_NONE], [WRAP_SQUARE, WRAP_TOP_AND_BOTTOM]]) {
            expect(getDrawingWrappingPosition(anchor(from, 50, positions), to)).toMatchObject(positions);
        }
    });

    it('retains page alignment across floating wrapping styles', () => {
        const source = anchor(WRAP_NONE, 50, {
            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.RIGHT },
            positionV: { relativeFrom: ObjectRelativeFromV.PAGE, align: AlignTypeV.CENTER },
        });
        const result = getDrawingWrappingPosition(source, WRAP_SQUARE);
        expect(result.positionH).toEqual(source.skeDrawing.drawingOrigin.docTransform.positionH);
        expect(result.positionV).toEqual(source.skeDrawing.drawingOrigin.docTransform.positionV);
    });

    it.each([0, 0.25, -0.1])('retains page percentages across floating wrapping styles: %s', (percent) => {
        const result = getDrawingWrappingPosition(anchor(WRAP_NONE, 50, {
            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, percent },
            positionV: { relativeFrom: ObjectRelativeFromV.PAGE, percent },
        }), WRAP_SQUARE);
        expect(result.positionH).toEqual({ relativeFrom: ObjectRelativeFromH.PAGE, percent });
        expect(result.positionV).toEqual({ relativeFrom: ObjectRelativeFromV.PAGE, percent });
    });

    it.each([ObjectRelativeFromH.PAGE, ObjectRelativeFromH.MARGIN, ObjectRelativeFromH.COLUMN])('converts inline horizontal anchors: %s', (relativeFrom) => {
        const result = getDrawingWrappingPosition(anchor(INLINE, 50, {
            positionH: { relativeFrom, posOffset: -20 },
        }), WRAP_SQUARE);
        const origin = relativeFrom === ObjectRelativeFromH.MARGIN ? 0 : relativeFrom === ObjectRelativeFromH.COLUMN ? 24 : -50;
        expect(result.positionH.posOffset! + origin).toBe(150);
    });

    it.each([ObjectRelativeFromV.PAGE, ObjectRelativeFromV.MARGIN, ObjectRelativeFromV.LINE, ObjectRelativeFromV.PARAGRAPH])('converts inline vertical anchors: %s', (relativeFrom) => {
        const result = getDrawingWrappingPosition(anchor(INLINE, 50, {
            positionV: { relativeFrom, posOffset: -20 },
        }), WRAP_SQUARE);
        const origin = relativeFrom === ObjectRelativeFromV.PAGE ? -64 : relativeFrom === ObjectRelativeFromV.LINE ? 180 : relativeFrom === ObjectRelativeFromV.PARAGRAPH ? 160 : 0;
        expect(result.positionV.posOffset! + origin).toBe(200);
    });

    it('keeps real table-cell drawings in cell-local coordinates including horizontal table scroll', () => {
        const cellDrawing = anchor(INLINE, 8).skeDrawing;
        cellDrawing.aLeft = 20;
        cellDrawing.aTop = 30;
        const cell = {
            type: DocumentSkeletonPageType.CELL,
            pageWidth: 200,
            pageHeight: 120,
            left: 30,
            marginLeft: 8,
            marginTop: 6,
            skeDrawings: new Map([['image', cellDrawing]]),
            skeTables: new Map(),
        };
        const page = {
            type: DocumentSkeletonPageType.BODY,
            pageWidth: 720,
            pageHeight: 960,
            marginLeft: 50,
            marginTop: 64,
            skeDrawings: new Map(),
            skeTables: new Map([['scroll-table', {
                tableId: 'scroll-table#-#0',
                left: 15,
                top: 25,
                rows: [{ top: 7, cells: [cell] }],
            }]]),
        };
        setDocsTableRenderViewportProvider((unitId, tableId) => (
            unitId === 'doc' && tableId === 'scroll-table'
                ? {
                    contentWidth: 500,
                    viewportWidth: 300,
                    scrollLeft: 40,
                }
                : null
        ));
        try {
            const skeleton = { pages: [page], skeHeaders: new Map(), skeFooters: new Map() } as Parameters<typeof findDrawingAnchor>[2];
            const found = findDrawingAnchor('doc', 'image', skeleton, DocumentEditArea.BODY)!;
            // pageMarginLeft = 50 + 15 + 30 - 40 + 8 = 63; pageMarginTop = 64 + 25 + 7 + 6 = 102.
            expect(found.pageMarginLeft).toBe(63);
            expect(found.pageMarginTop).toBe(102);

            const pageAnchored = getDrawingWrappingPosition(found, WRAP_NONE);
            // Cell-local PAGE origin is cell edge (marginLeft=8, marginTop=6 before content origin).
            expect(pageAnchored).toMatchObject({
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 28 },
                positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 36 },
            });

            const marginAnchored = getDrawingWrappingPosition(found, WRAP_SQUARE, ObjectRelativeFromH.MARGIN, ObjectRelativeFromV.MARGIN);
            // Cell-local MARGIN origin is cell content origin, without double-subtracting cell padding.
            expect(marginAnchored).toMatchObject({
                positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 20 },
                positionV: { relativeFrom: ObjectRelativeFromV.MARGIN, posOffset: 30 },
            });
        } finally {
            setDocsTableRenderViewportProvider(null);
        }
    });

    it('uses the outer page for a page-sized header background', () => {
        const source = anchor(WRAP_NONE, 50, {
            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.RIGHT },
            positionV: { relativeFrom: ObjectRelativeFromV.PAGE, align: AlignTypeV.BOTTOM },
        });
        source.hostPage = { ...source.page, pageHeight: 960 } as IDrawingAnchorInPage['hostPage'];
        source.page.pageHeight = 80;
        source.skeDrawing.height = 900;
        source.skeDrawing.width = 700;
        source.pageMarginTop = 20;
        const result = getDrawingWrappingPosition(source, WRAP_SQUARE);
        expect(result.positionH).toEqual({ relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.RIGHT });
        expect(result.positionV).toEqual({ relativeFrom: ObjectRelativeFromV.PAGE, align: AlignTypeV.BOTTOM });
    });

    it('keeps a page-relative floating drawing fixed when the position panel selects margin or column', () => {
        const source = anchor(WRAP_NONE);
        for (const relativeFrom of [ObjectRelativeFromH.MARGIN, ObjectRelativeFromH.COLUMN]) {
            const origin = relativeFrom === ObjectRelativeFromH.MARGIN ? 0 : 24;
            const result = getDrawingWrappingPosition(source, WRAP_NONE, relativeFrom);
            expect(result.positionH.posOffset! + origin + 50).toBe(150);
        }
    });

    it('moves aligned and percentage-positioned drawings without adding to an absent offset', () => {
        const source = anchor(WRAP_NONE, 50, {
            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.RIGHT },
            positionV: { relativeFrom: ObjectRelativeFromV.PAGE, percent: 0.25 },
        });
        const result = getDrawingWrappingPosition(source, WRAP_NONE, undefined, undefined, { left: -17, top: 31 });
        expect(result.positionH).toEqual({ relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 583 });
        expect(result.positionV).toEqual({ relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 271 });
    });

    it('retains the section-relative paragraph origin when disabling move-with-text', () => {
        const source = anchor(WRAP_SQUARE, 50, { positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 40 } });
        const result = getDrawingWrappingPosition(source, WRAP_SQUARE, undefined, ObjectRelativeFromV.PAGE);
        expect(result.positionV.posOffset).toBe(264);
    });

    it('uses the destination column origin and continuation vertical origin across a page break', () => {
        const source = anchor(INLINE);
        Object.assign(source.skeDrawing, { isPageBreak: true, aLeft: -12, aTop: 27 });
        const result = getDrawingWrappingPosition(source, WRAP_SQUARE, ObjectRelativeFromH.COLUMN, ObjectRelativeFromV.PARAGRAPH);
        // Rendered columnLeft is 24, so aLeft (-12) relative to column origin (24) yields posOffset -36.
        expect(result.positionH.posOffset).toBe(-36);
        expect(result.positionV.posOffset).toBe(27);
    });

    it('preserves rendered x across INLINE -> WRAP_NONE, drags, and reference switches in a continuation right column', () => {
        const measureSpy = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text: string, font: string) => {
            const pxMatch = /(\d+(?:\.\d+)?)px/.exec(font);
            const ptMatch = /(\d+(?:\.\d+)?)pt/.exec(font);
            const px = pxMatch ? Number(pxMatch[1]) : ptMatch ? Number(ptMatch[1]) * (4 / 3) : 16;
            return {
                width: text.length * px * 0.5,
                fontBoundingBoxAscent: px * 0.75,
                fontBoundingBoxDescent: px * 0.25,
                actualBoundingBoxAscent: px * 0.7,
                actualBoundingBoxDescent: px * 0.2,
            } as unknown as ReturnType<typeof FontCache.getMeasureText>;
        });
        onTestFinished(() => {
            measureSpy.mockRestore();
        });

        // Build a two-column document (pageWidth 420, marginLeft/Right 10 -> two 190px columns with 20px gap, right column left = 210)
        // where a single long paragraph crosses onto page 2's right column and carries an inline image at the end.
        const drawingId = 'cont-col-img';
        const prefix = `${'word '.repeat(138)}end `;
        const customBlockIndex = prefix.length;
        const dataStream = `${prefix}\b\r\n`;
        const snapshot: IDocumentData = {
            id: 'cont-col-doc',
            body: {
                dataStream,
                textRuns: [{ st: 0, ed: dataStream.length, ts: {} }],
                customBlocks: [{ startIndex: customBlockIndex, blockId: drawingId }],
                paragraphs: [{ paragraphId: 'cont-col-p0', startIndex: dataStream.length - 2 }],
                sectionBreaks: [{
                    sectionId: 'cont-col-sec0',
                    startIndex: dataStream.length - 1,
                    columnProperties: [{ width: 190, paddingEnd: 20 }, { width: 190, paddingEnd: 0 }],
                    columnSeparatorType: ColumnSeparatorType.NONE,
                }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 420, height: 180 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 10,
                marginRight: 10,
                renderConfig: { zeroWidthParagraphBreak: BooleanNumber.TRUE },
            },
            drawings: {
                [drawingId]: {
                    unitId: 'cont-col-doc',
                    subUnitId: 'cont-col-doc',
                    drawingId,
                    title: '',
                    description: '',
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    layoutType: INLINE,
                    docTransform: {
                        size: { width: 40, height: 20 },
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
            drawingsOrder: [drawingId],
        };

        const localeService = new LocaleService();
        const layoutDrawing = (
            layoutType: PositionedObjectLayoutType,
            docTransform?: IDocDrawingPosition
        ) => {
            snapshot.drawings![drawingId].layoutType = layoutType;
            if (docTransform != null) {
                snapshot.drawings![drawingId].docTransform = docTransform;
            }
            const model = new DocumentDataModel(Tools.deepClone(snapshot));
            const viewModel = new DocumentViewModel(model);
            const skeleton = DocumentSkeleton.create(viewModel, localeService);
            try {
                skeleton.calculate();
                const found = findDrawingAnchor(snapshot.id, drawingId, skeleton.getSkeletonData()!, DocumentEditArea.BODY);
                return found;
            } finally {
                skeleton.dispose();
                viewModel.dispose();
                model.dispose();
            }
        };

        // Step 1: Inline image lands in a continuation page's second column (isPageBreak = true, columnLeft > 0).
        const inlineAnchor = layoutDrawing(INLINE);
        expect(inlineAnchor).not.toBeNull();
        expect({
            page: inlineAnchor!.page.pageNumber,
            columnLeft: inlineAnchor!.skeDrawing.columnLeft,
            isPageBreak: inlineAnchor!.skeDrawing.isPageBreak,
        }).toEqual({
            page: 2,
            columnLeft: 210,
            isPageBreak: true,
        });
        const initialRenderedLeft = inlineAnchor!.skeDrawing.aLeft;

        // Step 2: Switch INLINE -> WRAP_NONE (relativeFromH = COLUMN) and re-layout; rendered x must not drift.
        const switchedToWrapNone = getDrawingWrappingPosition(
            inlineAnchor!,
            WRAP_NONE,
            ObjectRelativeFromH.COLUMN,
            ObjectRelativeFromV.PARAGRAPH
        );
        const wrapNoneAnchor = layoutDrawing(WRAP_NONE, switchedToWrapNone);
        expect(wrapNoneAnchor).not.toBeNull();
        expect(wrapNoneAnchor!.skeDrawing.columnLeft).toBe(210);
        expect(wrapNoneAnchor!.skeDrawing.aLeft).toBeCloseTo(initialRenderedLeft, 4);

        // Step 3: Horizontal drag +5px and 0px must shift by exactly +5px and 0px.
        const draggedFive = getDrawingWrappingPosition(wrapNoneAnchor!, WRAP_NONE, undefined, undefined, { left: 5, top: 0 });
        const draggedFiveAnchor = layoutDrawing(WRAP_NONE, draggedFive);
        expect(draggedFiveAnchor!.skeDrawing.aLeft).toBeCloseTo(initialRenderedLeft + 5, 4);

        const draggedZero = getDrawingWrappingPosition(draggedFiveAnchor!, WRAP_NONE, undefined, undefined, { left: 0, top: 0 });
        const draggedZeroAnchor = layoutDrawing(WRAP_NONE, draggedZero);
        expect(draggedZeroAnchor!.skeDrawing.aLeft).toBeCloseTo(initialRenderedLeft + 5, 4);

        // Step 4: Reference switch COLUMN -> PAGE -> COLUMN preserves rendered x.
        const switchedToPage = getDrawingWrappingPosition(draggedZeroAnchor!, WRAP_NONE, ObjectRelativeFromH.PAGE);
        const pageAnchor = layoutDrawing(WRAP_NONE, switchedToPage);
        expect(pageAnchor!.skeDrawing.aLeft).toBeCloseTo(initialRenderedLeft + 5, 4);

        const switchedBackToColumn = getDrawingWrappingPosition(pageAnchor!, WRAP_NONE, ObjectRelativeFromH.COLUMN);
        const backToColumnAnchor = layoutDrawing(WRAP_NONE, switchedBackToColumn);
        expect(backToColumnAnchor!.skeDrawing.aLeft).toBeCloseTo(initialRenderedLeft + 5, 4);

        // Step 5: Indented continuation column (blockAnchorLeft > 0) with PARAGRAPH vs LINE also round-trips without drift.
        for (const [blockAnchorLeft, relativeFromV, normalizeTraditionalColumnAnchor] of [
            [40, ObjectRelativeFromV.PARAGRAPH, false],
            [40, ObjectRelativeFromV.PARAGRAPH, true],
            [40, ObjectRelativeFromV.LINE, true],
        ] as const) {
            const synthetic = anchor(WRAP_NONE, 10, {
                positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                positionV: { relativeFrom: relativeFromV, posOffset: 0 },
            });
            Object.assign(synthetic.skeDrawing, {
                isPageBreak: true,
                columnLeft: 210,
                blockAnchorLeft,
                normalizeTraditionalColumnAnchor,
                aLeft: 260,
            });
            const dragged = getDrawingWrappingPosition(synthetic, WRAP_NONE, ObjectRelativeFromH.COLUMN, relativeFromV, { left: 5, top: 0 });
            const expectedOrigin = relativeFromV === ObjectRelativeFromV.LINE
                ? 210
                : blockAnchorLeft - (normalizeTraditionalColumnAnchor ? 10 : 0);
            expect(dragged.positionH.posOffset! + expectedOrigin).toBeCloseTo(265, 4);
        }
    });

    it.each([undefined, 'footer-section-layout'])('finds footer drawings relative to the physical host page with cache key %s', (layoutKey) => {
        const drawing = anchor().skeDrawing;
        const footer = { marginTop: 12, height: 20, marginBottom: 16, skeDrawings: new Map([['image', drawing]]), skeTables: new Map() };
        const page = { footerId: 'footer', footerLayoutKey: layoutKey, pageWidth: 720, pageHeight: 960, marginLeft: 50, marginTop: 64, marginBottom: 48 };
        const skeleton = { pages: [page], skeHeaders: new Map(), skeFooters: new Map([['footer', new Map([[layoutKey ?? 720, footer]])]]) } as Parameters<typeof findDrawingAnchor>[2];
        const found = findDrawingAnchor('doc', 'image', skeleton, DocumentEditArea.FOOTER);
        expect(found?.hostPage).toBe(page);
        expect(found?.pageMarginTop).toBe(924);
        expect(found?.pageMarginLeft).toBe(50);
    });

    it('converts page overlays using current positions after a refresh without layout', () => {
        const cached = anchor(WRAP_NONE);
        const page = { ...cached.page, skeDrawings: new Map([['image', cached.skeDrawing]]), skeTables: new Map() };
        const current = { ...cached.skeDrawing.drawingOrigin, docTransform: {
            ...cached.skeDrawing.drawingOrigin.docTransform,
            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: -20 },
            positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: -35 },
        } };
        const skeleton = { pages: [page], skeHeaders: new Map(), skeFooters: new Map() } as Parameters<typeof findDrawingAnchor>[2];
        const found = findDrawingAnchor('doc', 'image', skeleton, DocumentEditArea.BODY, current)!;
        const result = getDrawingWrappingPosition(found, WRAP_NONE, ObjectRelativeFromH.MARGIN, ObjectRelativeFromV.MARGIN);
        expect(result.positionH.posOffset).toBe(-70);
        expect(result.positionV.posOffset).toBe(-99);
        expect(cached.skeDrawing.drawingOrigin.docTransform.positionH.posOffset).toBe(150);
    });

    it('prefers materialized pages over placeholders and marks placeholder-only drawings as previewOnly', () => {
        const drawing = anchor(WRAP_SQUARE).skeDrawing;
        const placeholderPage = {
            ...anchor(WRAP_SQUARE).page,
            isLayoutPlaceholder: true,
            skeDrawings: new Map([['image', drawing]]),
            skeTables: new Map(),
        };
        const materializedPage = {
            ...anchor(WRAP_SQUARE).page,
            marginLeft: 80,
            skeDrawings: new Map([['image', drawing]]),
            skeTables: new Map(),
        };
        const previewOnlySkeleton = { pages: [placeholderPage], skeHeaders: new Map(), skeFooters: new Map() } as Parameters<typeof findDrawingAnchorLookup>[2];
        expect(findDrawingAnchorLookup('doc', 'image', previewOnlySkeleton)).toEqual({ anchor: null, previewOnly: true });

        const mixedSkeleton = { pages: [placeholderPage, materializedPage], skeHeaders: new Map(), skeFooters: new Map() } as Parameters<typeof findDrawingAnchorLookup>[2];
        const lookup = findDrawingAnchorLookup('doc', 'image', mixedSkeleton);
        expect(lookup.previewOnly).toBe(false);
        expect(lookup.anchor?.page).toBe(materializedPage);
    });

    it('finds drawings in notes and nested column groups', () => {
        const drawing = anchor().skeDrawing;
        const nested = { marginLeft: 3, marginTop: 4, skeDrawings: new Map([['image', drawing]]), skeTables: new Map() };
        const note = { skeDrawings: new Map(), skeTables: new Map(), skeColumnGroups: new Map([['g', {
            left: 5,
            top: 6,
            columns: [{ left: 7, top: 8, page: nested }],
        }]]) };
        const page = { marginLeft: 50, marginTop: 64, skeDrawings: new Map(), skeTables: new Map(), notes: [{ left: 10, top: 500, page: note }] };
        const skeleton = { pages: [page], skeHeaders: new Map(), skeFooters: new Map() } as Parameters<typeof findDrawingAnchor>[2];
        const found = findDrawingAnchor('doc', 'image', skeleton, DocumentEditArea.BODY)!;
        expect(found.pageMarginLeft).toBe(25);
        expect(found.pageMarginTop).toBe(518);
    });

    it('derives wrapped body reference changes from rendered skeleton geometry instead of model projection', () => {
        const source = anchor(WRAP_SQUARE, 50, {
            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.RIGHT },
            positionV: { relativeFrom: ObjectRelativeFromV.PAGE, align: AlignTypeV.BOTTOM },
        });
        source.skeDrawing.aLeft = 480;
        source.skeDrawing.aTop = 700;
        source.skeDrawing.columnLeft = 24;

        const switchedH = getDrawingWrappingPosition(source, WRAP_SQUARE, ObjectRelativeFromH.COLUMN);
        // Rendered left is aLeft + pageMarginLeft = 530; column origin is pageMarginLeft + columnLeft = 74.
        expect(switchedH.positionH).toEqual({ relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 456 });

        const nudged = getDrawingWrappingPosition(source, WRAP_SQUARE, undefined, undefined, { left: 2, top: -2 });
        expect(nudged.positionH).toEqual({ relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 532 });
        expect(nudged.positionV).toEqual({ relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 762 });

        // Header/footer stories with a hostPage continue projecting against the host page geometry.
        const headerSource = anchor(WRAP_SQUARE, 50, {
            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.RIGHT },
            positionV: { relativeFrom: ObjectRelativeFromV.PAGE, align: AlignTypeV.BOTTOM },
        });
        headerSource.hostPage = { ...headerSource.page, pageWidth: 720, pageHeight: 960 } as IDrawingAnchorInPage['hostPage'];
        headerSource.page.type = DocumentSkeletonPageType.HEADER;
        headerSource.skeDrawing.aLeft = 10;
        headerSource.skeDrawing.aTop = 10;
        const headerNudged = getDrawingWrappingPosition(headerSource, WRAP_SQUARE, undefined, undefined, { left: -2, top: -2 });
        expect(headerNudged.positionH).toEqual({ relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 598 });
        expect(headerNudged.positionV).toEqual({ relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 898 });

        // When the model switches WRAP_SQUARE -> WRAP_NONE before skeleton layout updates,
        // findDrawingAnchor preserves the published skeleton layoutType so conversion reads rendered aLeft.
        const pendingPage = { ...source.page, skeDrawings: new Map([['image', source.skeDrawing]]), skeTables: new Map() };
        const pendingOverlay = {
            ...source.skeDrawing.drawingOrigin,
            layoutType: WRAP_NONE,
        };
        const pendingSkeleton = { pages: [pendingPage], skeHeaders: new Map(), skeFooters: new Map() } as Parameters<typeof findDrawingAnchor>[2];
        const pendingFound = findDrawingAnchor('doc', 'image', pendingSkeleton, DocumentEditArea.BODY, pendingOverlay)!;
        expect(pendingFound.skeletonLayoutType).toBe(WRAP_SQUARE);
        const pendingSwitched = getDrawingWrappingPosition(pendingFound, WRAP_NONE, ObjectRelativeFromH.COLUMN);
        expect(pendingSwitched.positionH).toEqual({ relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 456 });
    });

    it.each([
        {
            label: 'header',
            pageType: DocumentSkeletonPageType.HEADER,
            pageMarginLeft: 90,
            pageMarginTop: 20,
            aLeft: 75.79,
            aTop: 0,
            stalePositionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 90 },
            stalePositionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 20 },
            expectedLeft: 165.79,
            expectedTop: 20,
        },
        {
            label: 'footer',
            pageType: DocumentSkeletonPageType.FOOTER,
            pageMarginLeft: 90,
            pageMarginTop: 1042.89,
            aLeft: 75.79,
            aTop: 0,
            stalePositionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
            stalePositionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
            expectedLeft: 165.79,
            expectedTop: 1042.89,
        },
    ])('preserves rendered inline skeleton coordinates when switching a $label inline drawing to floating wrap', ({
        pageType,
        pageMarginLeft,
        pageMarginTop,
        aLeft,
        aTop,
        stalePositionH,
        stalePositionV,
        expectedLeft,
        expectedTop,
    }) => {
        const source = anchor(INLINE, pageMarginLeft, {
            positionH: stalePositionH,
            positionV: stalePositionV,
        });
        source.hostPage = { ...source.page, pageWidth: 794, pageHeight: 1123 } as IDrawingAnchorInPage['hostPage'];
        source.page.type = pageType;
        source.page.pageHeight = 60;
        source.pageMarginLeft = pageMarginLeft;
        source.pageMarginTop = pageMarginTop;
        source.skeDrawing.aLeft = aLeft;
        source.skeDrawing.aTop = aTop;

        const switched = getDrawingWrappingPosition(source, WRAP_SQUARE, ObjectRelativeFromH.PAGE, ObjectRelativeFromV.PAGE);
        expect(switched.positionH.relativeFrom).toBe(ObjectRelativeFromH.PAGE);
        expect(switched.positionH.posOffset).toBeCloseTo(expectedLeft, 6);
        expect(switched.positionV.relativeFrom).toBe(ObjectRelativeFromV.PAGE);
        expect(switched.positionV.posOffset).toBeCloseTo(expectedTop, 6);
    });

    it('finds drawings in nested cells using the same accumulated offsets as rendering', () => {
        const drawing = anchor().skeDrawing;
        const cell = { marginLeft: 8, marginTop: 6, left: 30, skeDrawings: new Map([['image', drawing]]), skeTables: new Map() };
        const inner = { marginLeft: 4, marginTop: 3, left: 12, skeDrawings: new Map(), skeTables: new Map([['inner', { tableId: 'inner', left: 10, top: 20, rows: [{ top: 5, cells: [cell] }] }]]) };
        const page = { marginLeft: 50, marginTop: 64, skeDrawings: new Map(), skeTables: new Map([['outer', { tableId: 'outer', left: 15, top: 25, rows: [{ top: 7, cells: [inner] }] }]]) };
        const skeleton = { pages: [page], skeHeaders: new Map(), skeFooters: new Map() } as Parameters<typeof findDrawingAnchor>[2];
        const found = findDrawingAnchor('doc', 'image', skeleton, DocumentEditArea.BODY);
        expect(found?.skeDrawing).toBe(drawing);
        expect(found?.pageMarginLeft).toBe(129);
        expect(found?.pageMarginTop).toBe(130);
        expect(findDrawingAnchor('doc', 'missing', skeleton, DocumentEditArea.BODY)).toBeNull();
    });
});

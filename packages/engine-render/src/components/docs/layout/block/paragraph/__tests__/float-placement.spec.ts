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

import type { IDocDrawingBase } from '@univerjs/core';
import {
    BooleanNumber,
    DocumentFlavor,
    DrawingTypeEnum,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
} from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import type {
    IDocumentSkeletonColumn,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonDrawingAnchor,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
    IDocumentSkeletonSection,
} from '../../../../../../basics/i-document-skeleton-cached';
import type { IParagraphConfig } from '../../../../../../basics/interfaces';
import type { ILayoutContext } from '../../../tools';
import { DocumentSkeletonPageType } from '../../../../../../basics/i-document-skeleton-cached';
import {
    applyDrawingPlacement,
    attachCommittedLineUndo,
    createAnchorContext,
    createCommittedLineUndoRecord,
    createFloatObjectFromPlacement,
    createTrialFloatOverlay,
    evaluateDrawingPlacement,
    getValidColumnFragmentAnchorTop,
    recordBlockAnchorWriteForUndo,
    recordDrawingWriteForUndo,
    recordTopBottomFlowBottomWriteForUndo,
    setColumnFragmentAnchorTop,
    undoCommittedLine,
} from '../float-placement';

function createColumnFixture(options: {
    sectionTop?: number;
    columnLeft?: number;
    columnWidth?: number;
    marginLeft?: number;
    marginRight?: number;
    marginTop?: number;
    marginBottom?: number;
    pageWidth?: number;
    pageHeight?: number;
    pageType?: DocumentSkeletonPageType;
    hasParagraphStart?: boolean;
} = {}): IDocumentSkeletonColumn {
    const page = {
        type: options.pageType ?? DocumentSkeletonPageType.BODY,
        segmentId: '',
        pageWidth: options.pageWidth ?? 500,
        pageHeight: options.pageHeight ?? 700,
        marginLeft: options.marginLeft ?? 20,
        marginRight: options.marginRight ?? 20,
        marginTop: options.marginTop ?? 25,
        marginBottom: options.marginBottom ?? 25,
        sections: [] as IDocumentSkeletonSection[],
    } as unknown as IDocumentSkeletonPage;
    const section = {
        top: options.sectionTop ?? 0,
        parent: page,
        columns: [] as IDocumentSkeletonColumn[],
    } as unknown as IDocumentSkeletonSection;
    const column = {
        left: options.columnLeft ?? 0,
        width: options.columnWidth ?? 200,
        parent: section,
        lines: options.hasParagraphStart === false ? [] : [{ paragraphStart: true }],
    } as unknown as IDocumentSkeletonColumn;
    section.columns.push(column);
    page.sections.push(section);
    return column;
}

function createMinimalLayoutContext(documentFlavor = DocumentFlavor.TRADITIONAL): ILayoutContext {
    return {
        dataModel: {
            getUnitId: () => 'unit-1',
            documentStyle: { documentFlavor },
        },
    } as unknown as ILayoutContext;
}

function createDrawingOrigin(overrides: Partial<IDocDrawingBase> = {}): IDocDrawingBase {
    return {
        unitId: 'unit-1',
        subUnitId: 'unit-1',
        drawingId: 'd-1',
        title: 'd-1',
        description: 'd-1',
        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
        behindDoc: BooleanNumber.FALSE,
        docTransform: {
            size: { width: 80, height: 40 },
            angle: 0,
            positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 10 },
        },
        ...overrides,
    };
}

describe('float-placement', () => {
    it('normalizes section top once for paragraph and line vertical anchors', () => {
        const ctx = createMinimalLayoutContext();
        const column = createColumnFixture({ sectionTop: 30, hasParagraphStart: true });
        const options = {
            isParagraphFirstShapedText: true,
            normalizeTraditionalColumnAnchor: true,
        };

        const paragraphOrigin = createDrawingOrigin({
            docTransform: {
                size: { width: 80, height: 40 },
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 10 },
            },
        });
        const lineOrigin = createDrawingOrigin({
            docTransform: {
                size: { width: 80, height: 40 },
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                positionV: { relativeFrom: ObjectRelativeFromV.LINE, posOffset: 10 },
            },
        });

        const baseContext = createAnchorContext({
            ctx,
            column,
            lineTop: 120,
            lineHeight: 20,
            paragraphLeft: 0,
            blockAnchorTop: 40,
        })!;
        const paragraphBase = evaluateDrawingPlacement(baseContext, options, 'd-p', paragraphOrigin);
        const lineBase = evaluateDrawingPlacement(baseContext, options, 'd-l', lineOrigin);
        expect(paragraphBase?.aTop).toBe(80);
        expect(lineBase?.aTop).toBe(160);

        const movedLineContext = createAnchorContext({
            ctx,
            column,
            lineTop: 180,
            lineHeight: 20,
            paragraphLeft: 0,
            blockAnchorTop: 40,
        })!;
        const paragraphMoved = evaluateDrawingPlacement(movedLineContext, options, 'd-p', paragraphOrigin);
        const lineMoved = evaluateDrawingPlacement(movedLineContext, options, 'd-l', lineOrigin);
        expect(paragraphMoved?.aTop).toBe(80);
        expect(lineMoved?.aTop).toBe(220);
    });

    it('distinguishes explicit zero blockAnchorTop from missing blockAnchorTop', () => {
        const ctx = createMinimalLayoutContext();
        const column = createColumnFixture({ sectionTop: 30, hasParagraphStart: true });
        const options = {
            isParagraphFirstShapedText: true,
            normalizeTraditionalColumnAnchor: true,
        };
        const origin = createDrawingOrigin({
            docTransform: {
                size: { width: 80, height: 40 },
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 10 },
            },
        });

        const zeroAnchorContext = createAnchorContext({
            ctx,
            column,
            lineTop: 120,
            lineHeight: 20,
            paragraphLeft: 0,
            blockAnchorTop: 0,
        })!;
        const missingAnchorContext = createAnchorContext({
            ctx,
            column,
            lineTop: 120,
            lineHeight: 20,
            paragraphLeft: 0,
            blockAnchorTop: undefined,
        })!;

        const zeroPlaced = evaluateDrawingPlacement(zeroAnchorContext, options, 'd-0', origin);
        const missingPlaced = evaluateDrawingPlacement(missingAnchorContext, options, 'd-m', origin);
        expect(zeroAnchorContext.paragraphContentTop).toBe(30);
        expect(missingAnchorContext.paragraphContentTop).toBeUndefined();
        expect(zeroPlaced?.aTop).toBe(40);
        expect(missingPlaced?.aTop).toBe(160);
    });

    it('skips cross-page continuation placements for non-first shaped text and copies viewport snapshots without mutating inputs', () => {
        const ctx = createMinimalLayoutContext();
        const crossPageColumn = createColumnFixture({ hasParagraphStart: false });
        const context = createAnchorContext({
            ctx,
            column: crossPageColumn,
            lineTop: 10,
            lineHeight: 16,
            paragraphLeft: 0,
        })!;
        expect(context.isPageBreak).toBe(true);

        const origin = createDrawingOrigin({
            layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
        });
        const skipped = evaluateDrawingPlacement(context, {
            isParagraphFirstShapedText: false,
            normalizeTraditionalColumnAnchor: true,
        }, 'd-skip', origin);
        expect(skipped).toBeUndefined();

        const viewport = {
            bleedLeft: 2,
            bleedWidth: 104,
            contentHeight: 50,
            contentWidth: 100,
            height: 55,
            pageContentWidth: 460,
            viewScale: 1,
            viewportHeight: 55,
            width: 100,
        };
        const placed = evaluateDrawingPlacement(context, {
            isParagraphFirstShapedText: true,
            normalizeTraditionalColumnAnchor: true,
        }, 'd-vp', origin, viewport);
        expect(placed).toBeDefined();
        if (placed == null) {
            return;
        }

        // Mutating the caller viewport must not alter the evaluated placement snapshot.
        viewport.height = 999;
        expect(placed.height).toBe(55);
        expect(placed.customBlockRenderViewport?.height).toBe(55);

        const skeletonDrawing = {
            drawingId: 'd-vp',
            drawingOrigin: origin,
        } as IDocumentSkeletonDrawing;
        applyDrawingPlacement(skeletonDrawing, placed);
        expect(skeletonDrawing.initialState).toBe(true);
        expect(skeletonDrawing.width).toBe(100);
        expect(skeletonDrawing.height).toBe(55);
        expect(skeletonDrawing.customBlockRenderViewport).not.toBe(placed.customBlockRenderViewport);
        expect(createFloatObjectFromPlacement(placed)?.id).toBe('d-vp');

        const wrapNonePlacement = evaluateDrawingPlacement(context, {
            isParagraphFirstShapedText: true,
            normalizeTraditionalColumnAnchor: false,
        }, 'd-none', createDrawingOrigin({ layoutType: PositionedObjectLayoutType.WRAP_NONE }));
        expect(wrapNonePlacement != null && createFloatObjectFromPlacement(wrapNonePlacement)).toBeUndefined();
    });

    it('selects fragmentContentTop for PARAGRAPH top-bottom wraps while preserving paragraphContentTop for side wraps in the same dual-column context', () => {
        const ctx = createMinimalLayoutContext();
        // Same-page two-column section: col0 carries paragraphStart so col1 has isPageBreak === false.
        const col0 = createColumnFixture({ columnLeft: 0, sectionTop: 0, hasParagraphStart: true });
        const section = col0.parent!;
        const column = {
            left: 220,
            width: 200,
            parent: section,
            lines: [],
        } as unknown as IDocumentSkeletonColumn;
        section.columns.push(column);

        const context = createAnchorContext({
            ctx,
            column,
            lineTop: 40,
            lineHeight: 20,
            paragraphLeft: 0,
            blockAnchorTop: 500,
            fragmentAnchorTop: 0,
        })!;

        expect(context.isPageBreak).toBe(false);
        expect(context.paragraphContentTop).toBe(500);
        expect(context.fragmentContentTop).toBe(0);

        const options = {
            isParagraphFirstShapedText: true,
            normalizeTraditionalColumnAnchor: true,
        };
        const sideWrap = evaluateDrawingPlacement(
            context,
            options,
            'd-side',
            createDrawingOrigin({
                layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                distT: 4,
                distB: 6,
                distL: 8,
                distR: 10,
                docTransform: {
                    size: { width: 80, height: 40 },
                    angle: 0,
                    positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 10 },
                },
            })
        );
        const topBottomWrap = evaluateDrawingPlacement(
            context,
            options,
            'd-tb',
            createDrawingOrigin({
                layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                distT: 15,
                distB: 12,
                docTransform: {
                    size: { width: 80, height: 40 },
                    angle: 0,
                    positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 10 },
                },
            })
        );

        expect(sideWrap?.aTop).toBe(510);
        expect(topBottomWrap?.aTop).toBe(10);
        expect(topBottomWrap?.aLeft).toBe(220);

        if (sideWrap != null && topBottomWrap != null) {
            const sideFloat = createFloatObjectFromPlacement(sideWrap)!;
            expect({ distT: sideFloat.distT, distB: sideFloat.distB, distL: sideFloat.distL, distR: sideFloat.distR }).toEqual({
                distT: 4,
                distB: 6,
                distL: 8,
                distR: 10,
            });
            const tbFloat = createFloatObjectFromPlacement(topBottomWrap)!;
            expect({ distT: tbFloat.distT, distB: tbFloat.distB, distL: tbFloat.distL, distR: tbFloat.distR }).toEqual({
                distT: 15,
                distB: 12,
                distL: undefined,
                distR: undefined,
            });

            const overlay = createTrialFloatOverlay(new Map([
                ['d-side', sideWrap],
                ['d-tb', topBottomWrap],
            ]));
            expect(overlay?.get('d-tb')?.aTop).toBe(10);
            const visited: string[] = [];
            overlay?.forEach((placement) => visited.push(placement.drawingId));
            expect(visited).toEqual(['d-side', 'd-tb']);
        }
    });

    it('tracks fragment anchor lifetime by creator line and undoes committed line writes without clobbering newer drawings', () => {
        const ctx = {
            ...createMinimalLayoutContext(),
            floatObjectsCache: new Map(),
        } as unknown as ILayoutContext;
        const column = createColumnFixture({ hasParagraphStart: true });
        const page = column.parent!.parent!;
        page.skeDrawings = new Map();

        const line1 = { paragraphIndex: 10, top: 0, lineHeight: 20 } as unknown as IDocumentSkeletonLine;
        const line2 = { paragraphIndex: 10, top: 20, lineHeight: 20 } as unknown as IDocumentSkeletonLine;
        column.lines = [line1, line2];

        const paragraphConfig = { paragraphIndex: 10, topBottomCustomBlockFlowBottom: 15 } as unknown as IParagraphConfig;
        expect(setColumnFragmentAnchorTop(paragraphConfig, column, 0, line1, ctx)).toBe(true);
        // Subsequent lines in the same valid fragment do not overwrite the creator line's origin.
        expect(setColumnFragmentAnchorTop(paragraphConfig, column, 20, line2, ctx)).toBe(false);
        expect(getValidColumnFragmentAnchorTop(paragraphConfig, column, ctx)).toBe(0);

        const anchors = new Map<number, IDocumentSkeletonDrawingAnchor>();
        const undoLine1 = attachCommittedLineUndo(ctx, createCommittedLineUndoRecord(page, column, 10), line1);
        recordBlockAnchorWriteForUndo(undoLine1, anchors, 10);
        anchors.set(10, { elements: [line1], paragraphIndex: 10, top: 0, left: 0 });
        recordTopBottomFlowBottomWriteForUndo(undoLine1, paragraphConfig);
        paragraphConfig.topBottomCustomBlockFlowBottom = 60;

        const drawing1 = { drawingId: 'd-1', aLeft: 0, aTop: 0, width: 40, height: 20, angle: 0, initialState: false } as unknown as IDocumentSkeletonDrawing;
        recordDrawingWriteForUndo(undoLine1, page, drawing1);
        drawing1.aTop = 42;
        drawing1.initialState = true;
        page.skeDrawings.set('d-1', drawing1);

        const undoLine2 = attachCommittedLineUndo(ctx, createCommittedLineUndoRecord(page, column, 10), line2);
        const drawing2 = { drawingId: 'd-2', aLeft: 0, aTop: 0, width: 40, height: 20, angle: 0, initialState: false } as unknown as IDocumentSkeletonDrawing;
        recordDrawingWriteForUndo(undoLine2, page, drawing2);
        drawing2.aTop = 80;
        page.skeDrawings.set('d-2', drawing2);

        // Undoing non-creator line2 restores d-2 while preserving line1's fragment anchor.
        column.lines.pop();
        undoCommittedLine(ctx, column, line2, paragraphConfig);
        expect(page.skeDrawings.has('d-2')).toBe(false);
        expect(drawing2.aTop).toBe(0);
        expect(getValidColumnFragmentAnchorTop(paragraphConfig, column, ctx)).toBe(0);

        // If a newer drawing instance replaced d-1 on the page, undoing line1 must not delete that newer instance.
        const newerDrawing = { drawingId: 'd-1', aLeft: 10, aTop: 99, width: 40, height: 20, angle: 0, initialState: true } as unknown as IDocumentSkeletonDrawing;
        page.skeDrawings.set('d-1', newerDrawing);

        // Undoing creator line1 invalidates the fragment anchor and restores paragraph state, while sparing newerDrawing.
        column.lines.pop();
        undoCommittedLine(ctx, column, line1, paragraphConfig);
        expect(getValidColumnFragmentAnchorTop(paragraphConfig, column, ctx)).toBeUndefined();
        expect(anchors.has(10)).toBe(false);
        expect(paragraphConfig.topBottomCustomBlockFlowBottom).toBe(15);
        expect(page.skeDrawings.get('d-1')).toBe(newerDrawing);
    });

    it('skips paragraph-indent column origin adjustment for LINE-anchored floats while preserving PARAGRAPH-anchored floats', () => {
        const ctx = createMinimalLayoutContext();
        const col0 = createColumnFixture({ columnLeft: 0, sectionTop: 0, hasParagraphStart: true });
        const section = col0.parent!;
        const rightColumn = {
            left: 220,
            width: 200,
            parent: section,
            lines: [],
        } as unknown as IDocumentSkeletonColumn;
        section.columns.push(rightColumn);

        const samePageContext = createAnchorContext({
            ctx,
            column: rightColumn,
            lineTop: 0,
            lineHeight: 20,
            paragraphLeft: 10,
            blockAnchorTop: 0,
        })!;
        expect(samePageContext.isPageBreak).toBe(false);

        const linePlacement = evaluateDrawingPlacement(
            samePageContext,
            { isParagraphFirstShapedText: true, normalizeTraditionalColumnAnchor: true },
            'd-line',
            createDrawingOrigin({
                layoutType: PositionedObjectLayoutType.WRAP_NONE,
                docTransform: {
                    size: { width: 40, height: 20 },
                    angle: 0,
                    positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 130 },
                    positionV: { relativeFrom: ObjectRelativeFromV.LINE, posOffset: 0 },
                },
            })
        );
        // Right column (220) + posOffset (130) = 350; LINE vertical anchors must not subtract (220 - 10).
        expect(linePlacement?.aLeft).toBe(350);

        const paragraphPlacement = evaluateDrawingPlacement(
            samePageContext,
            { isParagraphFirstShapedText: true, normalizeTraditionalColumnAnchor: true },
            'd-para',
            createDrawingOrigin({
                layoutType: PositionedObjectLayoutType.WRAP_NONE,
                docTransform: {
                    size: { width: 40, height: 20 },
                    angle: 0,
                    positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 130 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                },
            })
        );
        // PARAGRAPH anchors retain the indent adjustment relative to column origin and traditional page margin.
        expect(paragraphPlacement?.aLeft).toBe(220 + 130 + (10 - 220) - samePageContext.page.marginLeft);

        // Continuation page (isPageBreak = true) also skips the indent shift for LINE-anchored floats.
        const contColumn = createColumnFixture({ columnLeft: 220, sectionTop: 0, hasParagraphStart: false });
        const contContext = createAnchorContext({
            ctx,
            column: contColumn,
            lineTop: 0,
            lineHeight: 20,
            paragraphLeft: 10,
            blockAnchorTop: 0,
        })!;
        expect(contContext.isPageBreak).toBe(true);
        const contLinePlacement = evaluateDrawingPlacement(
            contContext,
            { isParagraphFirstShapedText: true, normalizeTraditionalColumnAnchor: true },
            'd-cont-line',
            createDrawingOrigin({
                layoutType: PositionedObjectLayoutType.WRAP_NONE,
                docTransform: {
                    size: { width: 40, height: 20 },
                    angle: 0,
                    positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 350 },
                    positionV: { relativeFrom: ObjectRelativeFromV.LINE, posOffset: 0 },
                },
            })
        );
        expect(contLinePlacement?.aLeft).toBe(350);
    });

    it('subtracts host page marginLeft and uses physical page width for PAGE-anchored header and footer drawings', () => {
        const ctx = createMinimalLayoutContext();
        ctx.storyPageGeometry = {
            pageWidth: 600,
            marginLeft: 42,
            marginRight: 42,
            pageHeight: 620,
            marginTop: 54,
            marginBottom: 46,
            storyOriginTop: 18,
        };
        const headerColumn = createColumnFixture({
            pageType: DocumentSkeletonPageType.HEADER,
            pageWidth: 516,
            pageHeight: 255,
            marginLeft: 0,
            marginRight: 0,
            marginTop: 0,
            marginBottom: 0,
            columnLeft: 0,
            columnWidth: 516,
        });
        const anchor = createAnchorContext({
            ctx,
            column: headerColumn,
            lineTop: 0,
            lineHeight: 20,
            paragraphLeft: 0,
            blockAnchorTop: 0,
        })!;
        const options = { isParagraphFirstShapedText: true, normalizeTraditionalColumnAnchor: true };

        const pageAnchored = evaluateDrawingPlacement(anchor, options, 'd-page', createDrawingOrigin({
            docTransform: {
                size: { width: 258, height: 90 },
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 42 },
                positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 54 },
            },
        }));
        expect(pageAnchored).toMatchObject({ aLeft: 0, aTop: 36, pageAnchorLeft: 42 });

        const marginAnchored = evaluateDrawingPlacement(anchor, options, 'd-margin', createDrawingOrigin({
            docTransform: {
                size: { width: 100, height: 40 },
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 10 },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 12 },
            },
        }));
        expect(marginAnchored).toMatchObject({ aLeft: 10, aTop: 12, pageAnchorLeft: 42 });
    });
});

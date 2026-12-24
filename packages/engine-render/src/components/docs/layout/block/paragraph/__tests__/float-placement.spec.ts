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
    IDocumentSkeletonPage,
    IDocumentSkeletonSection,
} from '../../../../../../basics/i-document-skeleton-cached';
import type { ILayoutContext } from '../../../tools';
import { DocumentSkeletonPageType } from '../../../../../../basics/i-document-skeleton-cached';
import {
    applyDrawingPlacement,
    createAnchorContext,
    createFloatObjectFromPlacement,
    evaluateDrawingPlacement,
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
        const use = {
            owner: 'current' as const,
            phase: 'before-wrap' as const,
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
            paragraphIndex: 5,
            lineTop: 120,
            lineHeight: 20,
            paragraphLeft: 0,
            blockAnchorTop: 40,
        })!;
        const paragraphBase = evaluateDrawingPlacement(baseContext, use, 'd-p', paragraphOrigin);
        const lineBase = evaluateDrawingPlacement(baseContext, use, 'd-l', lineOrigin);
        expect(paragraphBase.kind === 'placed' && paragraphBase.value.geometry.aTop).toBe(80);
        expect(lineBase.kind === 'placed' && lineBase.value.geometry.aTop).toBe(160);

        const movedLineContext = createAnchorContext({
            ctx,
            column,
            paragraphIndex: 5,
            lineTop: 180,
            lineHeight: 20,
            paragraphLeft: 0,
            blockAnchorTop: 40,
        })!;
        const paragraphMoved = evaluateDrawingPlacement(movedLineContext, use, 'd-p', paragraphOrigin);
        const lineMoved = evaluateDrawingPlacement(movedLineContext, use, 'd-l', lineOrigin);
        expect(paragraphMoved.kind === 'placed' && paragraphMoved.value.geometry.aTop).toBe(80);
        expect(lineMoved.kind === 'placed' && lineMoved.value.geometry.aTop).toBe(220);
    });

    it('distinguishes explicit zero blockAnchorTop from missing blockAnchorTop', () => {
        const ctx = createMinimalLayoutContext();
        const column = createColumnFixture({ sectionTop: 30, hasParagraphStart: true });
        const use = {
            owner: 'current' as const,
            phase: 'before-wrap' as const,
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
            paragraphIndex: 5,
            lineTop: 120,
            lineHeight: 20,
            paragraphLeft: 0,
            blockAnchorTop: 0,
        })!;
        const missingAnchorContext = createAnchorContext({
            ctx,
            column,
            paragraphIndex: 5,
            lineTop: 120,
            lineHeight: 20,
            paragraphLeft: 0,
            blockAnchorTop: undefined,
        })!;

        const zeroPlaced = evaluateDrawingPlacement(zeroAnchorContext, use, 'd-0', origin);
        const missingPlaced = evaluateDrawingPlacement(missingAnchorContext, use, 'd-m', origin);
        expect(zeroAnchorContext.paragraphContentTop).toBe(30);
        expect(missingAnchorContext.paragraphContentTop).toBeUndefined();
        expect(zeroPlaced.kind === 'placed' && zeroPlaced.value.geometry.aTop).toBe(40);
        expect(missingPlaced.kind === 'placed' && missingPlaced.value.geometry.aTop).toBe(160);
    });

    it('skips cross-page continuation placements for non-first shaped text and copies viewport snapshots without mutating inputs', () => {
        const ctx = createMinimalLayoutContext();
        const crossPageColumn = createColumnFixture({ hasParagraphStart: false });
        const context = createAnchorContext({
            ctx,
            column: crossPageColumn,
            paragraphIndex: 8,
            lineTop: 10,
            lineHeight: 16,
            paragraphLeft: 0,
        })!;
        expect(context.isPageBreak).toBe(true);

        const origin = createDrawingOrigin({
            layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
        });
        const skipped = evaluateDrawingPlacement(context, {
            owner: 'current',
            phase: 'before-wrap',
            isParagraphFirstShapedText: false,
            normalizeTraditionalColumnAnchor: true,
        }, 'd-skip', origin);
        expect(skipped).toEqual({ kind: 'skip' });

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
            owner: 'current',
            phase: 'before-wrap',
            isParagraphFirstShapedText: true,
            normalizeTraditionalColumnAnchor: true,
        }, 'd-vp', origin, viewport);
        expect(placed.kind).toBe('placed');
        if (placed.kind !== 'placed') {
            return;
        }

        // Mutating the caller viewport must not alter the evaluated placement snapshot.
        viewport.height = 999;
        expect(placed.value.geometry.height).toBe(55);
        expect(placed.value.geometry.customBlockRenderViewport?.height).toBe(55);

        const skeletonDrawing = {
            drawingId: 'd-vp',
            drawingOrigin: origin,
        } as IDocumentSkeletonDrawing;
        applyDrawingPlacement(skeletonDrawing, placed.value);
        expect(skeletonDrawing.initialState).toBe(true);
        expect(skeletonDrawing.width).toBe(100);
        expect(skeletonDrawing.height).toBe(55);
        expect(skeletonDrawing.customBlockRenderViewport).not.toBe(placed.value.geometry.customBlockRenderViewport);
        expect(createFloatObjectFromPlacement(placed.value)?.id).toBe('d-vp');

        const wrapNonePlacement = evaluateDrawingPlacement(context, {
            owner: 'current',
            phase: 'append',
            isParagraphFirstShapedText: true,
            normalizeTraditionalColumnAnchor: false,
        }, 'd-none', createDrawingOrigin({ layoutType: PositionedObjectLayoutType.WRAP_NONE }));
        expect(wrapNonePlacement.kind === 'placed' && createFloatObjectFromPlacement(wrapNonePlacement.value)).toBeUndefined();
    });
});

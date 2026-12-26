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

import { BooleanNumber, DocumentFlavor, PositionedObjectLayoutType, TableTextWrapType, WrapTextType } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import type { IDocumentSkeletonPage } from '../../../../../basics/i-document-skeleton-cached';
import type { IParagraphConfig } from '../../../../../basics/interfaces';
import { DocumentSkeletonPageType, LineType } from '../../../../../basics/i-document-skeleton-cached';
import { getDocumentCompatibilityPolicy } from '../../../document-compatibility';
import {
    calculateLineTopByDrawings,
    collisionDetection,
    createAndUpdateBlockAnchor,
    createSkeletonLine,
    getBoundingBox,
    setLineMarginBottom,
    updateDivideInfo,
} from '../line';

function createTopBottomDrawing(top: number, height: number, angle = 0) {
    return {
        aTop: top,
        aLeft: 10,
        width: 20,
        height,
        angle,
        drawingOrigin: {
            layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
            distT: 1,
            distB: 2,
        },
    };
}

describe('line model', () => {
    it('includes legacy paragraph spacing only in top-bottom drawing collisions', () => {
        const drawing = createTopBottomDrawing(60, 80);
        const page = { skeDrawings: new Map([['picture', drawing]]), skeTables: new Map() } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 32, page, null, null, 0, 100)).toBe(32);
        expect(calculateLineTopByDrawings(16, 32, page, null, null, 0, 100, 0, 0, 16)).toBe(142);
        const tablePage = {
            skeDrawings: new Map(),
            skeTables: new Map([['table', { left: 0, top: 60, width: 100, height: 80, tableSource: { textWrap: TableTextWrapType.NONE } }]]),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 32, tablePage, null, null, 0, 100, 0, 0, 16)).toBe(32);
    });

    it.each([
        { flavor: DocumentFlavor.TRADITIONAL, left: -10, right: 0, expectedLeft: -10, expectedRight: 100 },
        { flavor: DocumentFlavor.TRADITIONAL, left: 0, right: -15, expectedLeft: 0, expectedRight: 115 },
        { flavor: DocumentFlavor.TRADITIONAL, left: -10, right: -15, expectedLeft: -10, expectedRight: 115 },
        { flavor: DocumentFlavor.TRADITIONAL, left: -10, right: 10, expectedLeft: -10, expectedRight: 90 },
        { flavor: DocumentFlavor.MODERN, left: -10, right: -15, expectedLeft: 0, expectedRight: 100 },
    ])('honors negative Word indents without moving floating obstacles: %j', ({ flavor, left, right, expectedLeft, expectedRight }) => {
        const drawing = {
            aTop: 0,
            aLeft: 30,
            width: 20,
            height: 30,
            angle: 0,
            drawingOrigin: { layoutType: PositionedObjectLayoutType.WRAP_SQUARE, wrapText: WrapTextType.BOTH_SIDES },
        };
        const page = { skeDrawings: new Map([['obstacle', drawing]]), skeTables: new Map() } as unknown as IDocumentSkeletonPage;
        const line = createSkeletonLine(0, LineType.PARAGRAPH, { lineHeight: 16, contentHeight: 16, lineTop: 0, paddingLeft: left, paddingRight: right }, 100, 0, true, { documentCompatibilityPolicy: getDocumentCompatibilityPolicy(flavor) } as never, page, null, null);
        expect(line.divides.map((divide) => [divide.left, divide.left + divide.width]))
            .toEqual([[expectedLeft, 30], [50, expectedRight]]);
        expect(drawing).toMatchObject({ aLeft: 30, width: 20 });
    });

    it('keeps body text outside overlapping header drawings and indents', () => {
        const page = { marginTop: 30, skeDrawings: new Map(), skeTables: new Map() } as unknown as IDocumentSkeletonPage;
        const header = {
            marginTop: 10,
            skeDrawings: new Map([['logo', {
                aTop: 7,
                aLeft: -8,
                width: 70,
                height: 25,
                drawingOrigin: {
                    behindDoc: BooleanNumber.TRUE,
                    layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                    distL: 2,
                    distR: 3,
                },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        const line = createSkeletonLine(
            0,
            LineType.PARAGRAPH,
            { lineHeight: 16, contentHeight: 16, lineTop: 0, paddingLeft: 15 },
            100,
            0,
            true,
            { documentCompatibilityPolicy: getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL) } as never,
            page,
            header,
            null
        );
        expect(line.divides.map((divide) => [divide.left, divide.width])).toEqual([[65, 35]]);
    });

    it.each([PositionedObjectLayoutType.WRAP_SQUARE, PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM])('reserves asymmetric effect bounds while leaving drawing geometry unchanged (%s)', (layoutType) => {
        const drawing = {
            aTop: 20,
            aLeft: 10,
            width: 80,
            height: 40,
            angle: 0,
            drawingOrigin: { layoutType, distB: 2, effectExtent: { left: 10, top: 4, right: 10, bottom: 9 } },
        };
        const page = { skeDrawings: new Map([['effects', drawing]]), skeTables: new Map() } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(10, 58, page, null, null, 0, 100)).toBe(71);
        expect(collisionDetection({ ...drawing, top: 20, left: 10, effectExtent: drawing.drawingOrigin.effectExtent } as never, 2, 64, 0, 100)).toBe(true);
        expect(collisionDetection({ ...drawing, top: 20, left: 10 } as never, 2, 64, 0, 100)).toBe(false);
        expect(drawing).toMatchObject({ aTop: 20, aLeft: 10, width: 80, height: 40 });
    });

    it.each([
        { gap: 24, minimumWidth: 24, expectedTop: 130 },
        { gap: 25, minimumWidth: 24, expectedTop: 20 },
        { gap: 30, minimumWidth: 56, expectedTop: 130 },
        { gap: 80, minimumWidth: 56, expectedTop: 20 },
    ])('clears floating tables when side gaps cannot accommodate text ($gap, $minimumWidth)', ({ gap, minimumWidth, expectedTop }) => {
        const page = {
            skeDrawings: new Map(),
            skeTables: new Map([['table', {
                left: gap,
                top: 10,
                width: 300 - gap * 2,
                height: 120,
                tableSource: { textWrap: TableTextWrapType.WRAP, dist: {} },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 20, page, null, null, 0, 300, 0, minimumWidth)).toBe(expectedTop);
        expect(calculateLineTopByDrawings(16, 140, page, null, null, 0, 300, 0, minimumWidth)).toBe(140);
        expect(calculateLineTopByDrawings(16, 20, page, null, null, 400, 300, 0, minimumWidth)).toBe(20);
    });

    it('creates line skeleton and divides with drawing/table layout data', () => {
        const page = {
            marginTop: 8,
            marginBottom: 8,
            pageHeight: 200,
            skeDrawings: new Map([
                ['inline', {
                    aTop: 2,
                    aLeft: 2,
                    width: 5,
                    height: 5,
                    drawingOrigin: { layoutType: PositionedObjectLayoutType.INLINE },
                }],
                ['square', {
                    aTop: 4,
                    aLeft: 18,
                    width: 10,
                    height: 8,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        distL: 1,
                        distR: 1,
                        distT: 1,
                        distB: 1,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
                ['polygon', {
                    aTop: 4,
                    aLeft: 32,
                    width: 10,
                    height: 8,
                    angle: 20,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_POLYGON,
                        start: [32, 4],
                        lineTo: [[42, 4], [42, 12], [32, 12]],
                    },
                }],
                ['tight', {
                    aTop: 4,
                    aLeft: 48,
                    width: 10,
                    height: 8,
                    angle: 25,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        wrapText: WrapTextType.LARGEST,
                    },
                }],
            ]),
            skeTables: new Map([
                ['table-wrap', {
                    left: 6,
                    top: 2,
                    width: 8,
                    height: 12,
                    tableSource: {
                        textWrap: TableTextWrapType.WRAP,
                        dist: { distL: 1, distR: 1, distT: 1, distB: 1 },
                    },
                }],
            ]),
        } as any;

        const headerPage = {
            marginTop: 5,
            pageHeight: 200,
            skeDrawings: new Map([
                ['header-square', {
                    aTop: 1,
                    aLeft: 2,
                    width: 6,
                    height: 6,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
            ]),
        } as any;

        const footerPage = {
            marginTop: 3,
            pageHeight: 200,
            skeDrawings: new Map([
                ['footer-through', {
                    aTop: 1,
                    aLeft: 20,
                    width: 6,
                    height: 6,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_THROUGH,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        wrapText: WrapTextType.RIGHT,
                    },
                }],
            ]),
        } as any;

        const line = createSkeletonLine(
            3,
            LineType.PARAGRAPH,
            {
                lineHeight: 14,
                lineTop: 6,
                contentHeight: 10,
                paddingLeft: 2,
                paddingRight: 2,
                paddingTop: 1,
                paddingBottom: 1,
                marginTop: 3,
                spaceBelowApply: 2,
            },
            100,
            4,
            true,
            {
                skeTablesInParagraph: [{ tableId: 'table-wrap' }],
            } as any,
            page,
            headerPage,
            footerPage
        );

        expect(line.paragraphIndex).toBe(3);
        expect(line.lineIndex).toBe(4);
        expect(line.paragraphStart).toBe(true);
        expect(line.isBehindTable).toBe(true);
        expect(line.tableId).toBe('table-wrap');
        expect(line.divides.length).toBeGreaterThan(0);
        expect(line.divides.every((divide) => divide.parent === line)).toBe(true);
    });

    it('splits line divides for behind-doc drawings with wrap tight', () => {
        const page = {
            skeDrawings: new Map([
                ['behind', {
                    aTop: 0,
                    aLeft: 0,
                    width: 80,
                    height: 20,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                        behindDoc: BooleanNumber.TRUE,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
            ]),
            skeTables: new Map(),
        } as any;

        const line = createSkeletonLine(
            1,
            LineType.PARAGRAPH,
            {
                lineHeight: 20,
                lineTop: 0,
                contentHeight: 14,
            },
            100,
            0,
            true,
            {} as any,
            page,
            null,
            null
        );

        expect(line.divides).toHaveLength(1);
        expect(line.divides[0].left).toBe(80);
        expect(line.divides[0].width).toBe(20);
    });

    it('maps a drawing that crosses columns into each column coordinate system', () => {
        const page = {
            skeDrawings: new Map([
                ['cross-column', {
                    aTop: 0,
                    aLeft: 80,
                    width: 40,
                    height: 20,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
            ]),
            skeTables: new Map(),
        } as any;
        const createLineForColumn = (columnLeft: number) => createSkeletonLine(
            1,
            LineType.PARAGRAPH,
            { lineHeight: 20, lineTop: 0, contentHeight: 14 },
            100,
            0,
            true,
            {} as any,
            page,
            null,
            null,
            columnLeft
        );

        const firstColumnLine = createLineForColumn(0);
        const secondColumnLine = createLineForColumn(100);

        expect(firstColumnLine.divides).toHaveLength(1);
        expect(firstColumnLine.divides[0]).toMatchObject({ left: 0, width: 80 });
        expect(secondColumnLine.divides).toHaveLength(1);
        expect(secondColumnLine.divides[0]).toMatchObject({ left: 20, width: 80 });
    });

    it('matches page-relative drawings against section-relative line tops', () => {
        const page = {
            skeDrawings: new Map([
                ['section-drawing', {
                    aTop: 80,
                    aLeft: 20,
                    width: 40,
                    height: 20,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
            ]),
            skeTables: new Map(),
        } as any;

        const line = createSkeletonLine(
            1,
            LineType.PARAGRAPH,
            { lineHeight: 10, lineTop: 10, contentHeight: 10 },
            100,
            0,
            true,
            {} as any,
            page,
            null,
            null,
            0,
            70
        );

        expect(line.top).toBe(10);
        expect(line.divides).toMatchObject([
            { left: 0, width: 20 },
            { left: 60, width: 40 },
        ]);
    });

    it('does not split line divides for behind-doc wrap-none drawings', () => {
        const page = {
            skeDrawings: new Map([
                ['behind', {
                    aTop: 0,
                    aLeft: 0,
                    width: 80,
                    height: 20,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_NONE,
                        behindDoc: BooleanNumber.TRUE,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
            ]),
            skeTables: new Map(),
        } as any;

        const line = createSkeletonLine(
            1,
            LineType.PARAGRAPH,
            {
                lineHeight: 20,
                lineTop: 0,
                contentHeight: 14,
            },
            100,
            0,
            true,
            {} as any,
            page,
            null,
            null
        );

        expect(line.divides).toHaveLength(1);
        expect(line.divides[0].left).toBe(0);
        expect(line.divides[0].width).toBe(100);
    });

    it('does not split line divides for wrap-none drawings in front of text', () => {
        const page = {
            skeDrawings: new Map([
                ['front', {
                    aTop: 0,
                    aLeft: 0,
                    width: 80,
                    height: 20,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_NONE,
                        behindDoc: BooleanNumber.FALSE,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
            ]),
            skeTables: new Map(),
        } as any;

        const line = createSkeletonLine(
            1,
            LineType.PARAGRAPH,
            {
                lineHeight: 20,
                lineTop: 0,
                contentHeight: 14,
            },
            100,
            0,
            true,
            {} as any,
            page,
            null,
            null
        );

        expect(line.divides).toHaveLength(1);
        expect(line.divides[0].left).toBe(0);
        expect(line.divides[0].width).toBe(100);
    });

    it('falls back to a full-width divide when wrap drawings cover the whole line', () => {
        const page = {
            skeDrawings: new Map([
                ['cover', {
                    aTop: 0,
                    aLeft: 0,
                    width: 100,
                    height: 20,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        behindDoc: BooleanNumber.FALSE,
                        distL: 0,
                        distR: 0,
                        distT: 0,
                        distB: 0,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
            ]),
            skeTables: new Map(),
        } as any;

        const line = createSkeletonLine(
            1,
            LineType.PARAGRAPH,
            {
                lineHeight: 20,
                lineTop: 0,
                contentHeight: 14,
            },
            100,
            0,
            true,
            {} as any,
            page,
            null,
            null
        );

        expect(line.divides).toHaveLength(1);
        expect(line.divides[0].left).toBe(0);
        expect(line.divides[0].width).toBe(100);
    });

    it('calculates max line top with top-bottom drawings and no-wrap tables', () => {
        const page = {
            marginTop: 10,
            marginBottom: 8,
            pageHeight: 300,
            skeDrawings: new Map([
                ['d1', createTopBottomDrawing(12, 10, 0)],
                ['d2', createTopBottomDrawing(20, 8, 30)],
            ]),
            skeTables: new Map([
                ['t1', {
                    top: 14,
                    height: 12,
                    tableSource: { textWrap: TableTextWrapType.NONE },
                }],
            ]),
        } as any;

        const headerPage = {
            marginTop: 5,
            pageHeight: 300,
            skeDrawings: new Map([['h1', createTopBottomDrawing(3, 7, 0)]]),
        } as any;

        const footerPage = {
            marginTop: 4,
            height: 20,
            marginBottom: 16,
            pageHeight: 300,
            skeDrawings: new Map([['f1', createTopBottomDrawing(2, 6, 0)]]),
        } as any;

        const top = calculateLineTopByDrawings(15, 10, page, headerPage, footerPage);
        expect(top).toBeGreaterThan(10);

        const noOverlapTop = calculateLineTopByDrawings(
            5,
            0,
            { ...page, skeDrawings: new Map(), skeTables: new Map() },
            null,
            null
        );
        expect(noOverlapTop).toBe(0);
    });

    it('translates footer drawing avoidance from pageHeight - footer.height - footer.marginBottom', () => {
        const page = {
            marginTop: 64,
            marginBottom: 90,
            pageHeight: 960,
            skeDrawings: new Map(),
            skeTables: new Map(),
        } as any;
        // Footer physical origin is 960 - 20 - 16 = 924 (not 960 - 90 + 12 = 882).
        // Body content top is 924 - 64 = 860, so a footer drawing at aTop=-40 occupies [820, 840] (with distT=2, distB=2 -> [818, 842]).
        const footerPage = {
            marginTop: 12,
            height: 20,
            marginBottom: 16,
            pageHeight: 960,
            skeDrawings: new Map([['f1', createTopBottomDrawing(-40, 20, 0)]]),
        } as any;

        expect(calculateLineTopByDrawings(15, 825, page, null, footerPage)).toBe(842);
        // At legacy buggy origin 882 - 64 - 40 = 778, lineTop 780 would wrongly be pushed below 800.
        expect(calculateLineTopByDrawings(15, 780, page, null, footerPage)).toBe(780);
    });

    it('only applies top-bottom drawings to intersecting columns', () => {
        const page = {
            skeDrawings: new Map([['left-column', createTopBottomDrawing(10, 40)]]),
            skeTables: new Map(),
        } as any;

        expect(calculateLineTopByDrawings(15, 10, page, null, null, 0, 100)).toBe(52);
        expect(calculateLineTopByDrawings(15, 10, page, null, null, 110, 100)).toBe(10);
    });

    it.each([TableTextWrapType.NONE, TableTextWrapType.WRAP])('moves text below a full-column table without affecting adjacent columns: %s', (textWrap) => {
        const page = {
            skeDrawings: new Map(),
            skeTables: new Map([
                ['left-column', {
                    top: 10,
                    left: 0,
                    width: 100,
                    height: 42,
                    tableSource: { textWrap },
                }],
            ]),
        } as any;

        expect(calculateLineTopByDrawings(15, 10, page, null, null, 0, 100)).toBe(52);
        expect(calculateLineTopByDrawings(15, 10, page, null, null, 110, 100)).toBe(10);
    });

    it('pushes line top below wrap drawings that block the whole column', () => {
        const page = {
            skeDrawings: new Map([
                ['cover', {
                    aTop: 10,
                    aLeft: -20,
                    width: 140,
                    height: 40,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        behindDoc: BooleanNumber.FALSE,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
            ]),
            skeTables: new Map(),
        } as any;

        const top = calculateLineTopByDrawings(15, 0, page, null, null, 0, 100);

        expect(top).toBe(50);
    });

    it('keeps line top above non-overlapping full-column wrap drawings below the current line', () => {
        const makePage = (drawingOrigin: Record<string, unknown>, aTop = 10, height = 40) => ({
            skeDrawings: new Map([
                ['cover', {
                    aTop,
                    aLeft: -20,
                    width: 140,
                    height,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        behindDoc: BooleanNumber.FALSE,
                        wrapText: WrapTextType.BOTH_SIDES,
                        ...drawingOrigin,
                    },
                }],
            ]),
            skeTables: new Map(),
        } as unknown as IDocumentSkeletonPage);

        // Line [0, 5] sits strictly above drawing [10, 50] and must not jump past the 5px gap.
        expect(calculateLineTopByDrawings(5, 0, makePage({}), null, null, 0, 100)).toBe(0);
        // Increasing distT to 6 extends the wrap box to [4, 50], intersecting [0, 5] and advancing to 50.
        expect(calculateLineTopByDrawings(5, 0, makePage({ distT: 6 }), null, null, 0, 100)).toBe(50);
        // Full-width WRAP_TIGHT banner at [36, 126] leaves an earlier header line [0, 14] at 0,
        // while an intersecting line [30, 44] advances below it to 126.
        const tightBanner = makePage({ layoutType: PositionedObjectLayoutType.WRAP_TIGHT }, 36, 90);
        expect(calculateLineTopByDrawings(14, 0, tightBanner, null, null, 0, 100)).toBe(0);
        expect(calculateLineTopByDrawings(14, 30, tightBanner, null, null, 0, 100)).toBe(126);
    });

    it('keeps line top for wrap drawings that leave side text space', () => {
        const page = {
            skeDrawings: new Map([
                ['side', {
                    aTop: 10,
                    aLeft: 30,
                    width: 20,
                    height: 40,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        behindDoc: BooleanNumber.FALSE,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
            ]),
            skeTables: new Map(),
        } as any;

        const top = calculateLineTopByDrawings(15, 0, page, null, null, 0, 100);

        expect(top).toBe(0);
    });

    it('updates divide/line state and detects float object collision', () => {
        const divide = {
            glyphGroup: [],
            width: 50,
            left: 0,
            isFull: false,
        } as any;
        updateDivideInfo(divide, { isFull: true, breakType: 2 as any });
        expect(divide.isFull).toBe(true);
        expect(divide.breakType).toBe(2);

        const line = { marginBottom: 0 } as any;
        setLineMarginBottom(line, 11);
        expect(line.marginBottom).toBe(11);

        const collide = collisionDetection(
            { top: 4, left: 6, width: 8, height: 8, angle: 20 } as any,
            20,
            0,
            0,
            40
        );
        expect(collide).toBe(true);

        const notCollide = collisionDetection(
            { top: 100, left: 200, width: 20, height: 20, angle: 0 } as any,
            10,
            0,
            0,
            40
        );
        expect(notCollide).toBe(false);
    });

    it('computes bounding box and updates drawing anchor map', () => {
        const boundingBox = getBoundingBox(45, 10, 20, 5, 8);
        expect(boundingBox.left).toBeTypeOf('number');
        expect(boundingBox.top).toBeTypeOf('number');
        expect(boundingBox.points.length).toBe(4);

        const line = { lineIndex: 1 } as any;
        const anchors = new Map<number, any>();

        createAndUpdateBlockAnchor(9, line, 30, anchors);
        expect(anchors.get(9)?.elements).toHaveLength(1);

        createAndUpdateBlockAnchor(9, { lineIndex: 2 } as any, 40, anchors);
        expect(anchors.get(9)?.elements).toHaveLength(2);

        expect(() => createAndUpdateBlockAnchor(1, line, 10, undefined)).not.toThrow();
    });

    it('projects header obstacles for line-top and divide splits without mutating source drawings', () => {
        const headerDrawing = {
            drawingId: 'h-img',
            aLeft: 10,
            aTop: 50,
            width: 30,
            height: 20,
            angle: 0,
            drawingOrigin: {
                layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                wrapText: WrapTextType.BOTH_SIDES,
            },
        };
        const headerPage = {
            segmentId: 'header-1',
            marginTop: 10,
            skeDrawings: new Map([['h-img', headerDrawing]]),
        } as unknown as IDocumentSkeletonPage;
        const bodyPage = {
            segmentId: '',
            marginTop: 40,
            pageHeight: 400,
            skeDrawings: new Map([['b-tb', {
                drawingId: 'b-tb',
                aLeft: 0,
                aTop: 15,
                width: 80,
                height: 25,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    distT: 5,
                    distB: 5,
                },
            }]]),
            skeTables: new Map([['tbl#custom#-#0', {
                tableId: 'tbl#custom#-#0',
                left: 60,
                top: 10,
                width: 30,
                height: 30,
                tableSource: {
                    tableId: 'tbl#custom',
                    textWrap: TableTextWrapType.WRAP,
                    dist: { distL: 0, distR: 0, distT: 0, distB: 0 },
                },
            }]]),
        } as unknown as IDocumentSkeletonPage;

        expect(calculateLineTopByDrawings(16, 20, bodyPage, headerPage, null, 0, 100)).toBe(45);

        const line = createSkeletonLine(
            0,
            LineType.PARAGRAPH,
            { lineHeight: 16, contentHeight: 16, lineTop: 20 },
            100,
            0,
            true,
            { skeHeaders: new Map(), skeFooters: new Map() } as unknown as IParagraphConfig,
            bodyPage,
            headerPage,
            null,
            0,
            0
        );
        expect(line.divides.map(({ left, width }) => ({ left, width }))).toEqual([
            { left: 0, width: 10 },
            { left: 40, width: 20 },
            { left: 90, width: 10 },
        ]);
        expect(headerDrawing.aTop).toBe(50);

        // Trial overlay replaces an existing drawing in place and appends new candidates without mutating bodyPage.
        const overlayMap = new Map([
            ['b-tb', {
                drawingId: 'b-tb',
                aLeft: 0,
                aTop: 100,
                width: 80,
                height: 20,
                angle: 0,
                layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                distT: 0,
                distB: 0,
            }],
            ['trial-new', {
                drawingId: 'trial-new',
                aLeft: 40,
                aTop: 15,
                width: 20,
                height: 25,
                angle: 0,
                layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                wrapText: WrapTextType.BOTH_SIDES,
            }],
        ]);
        const overlay = {
            get: (id: string) => overlayMap.get(id),
            forEach: (visit: (entry: NonNullable<ReturnType<typeof overlayMap.get>>) => void) => overlayMap.forEach((entry) => visit(entry)),
        };
        expect(calculateLineTopByDrawings(16, 20, bodyPage, headerPage, null, 0, 100, 0, 0, 0, undefined, overlay)).toBe(20);
        const overlayLine = createSkeletonLine(
            0,
            LineType.PARAGRAPH,
            { lineHeight: 16, contentHeight: 16, lineTop: 20 },
            100,
            0,
            true,
            { skeHeaders: new Map(), skeFooters: new Map() } as unknown as IParagraphConfig,
            bodyPage,
            headerPage,
            null,
            0,
            0,
            overlay
        );
        expect(overlayLine.divides.map(({ left, width }) => ({ left, width }))).toEqual([
            { left: 0, width: 10 },
            { left: 90, width: 10 },
        ]);
        expect(bodyPage.skeDrawings.get('b-tb')?.aTop).toBe(15);
        expect(bodyPage.skeDrawings.has('trial-new')).toBe(false);
    });

    it('pushes body lines below full-column header wrapTight drawings while keeping watermarks and partial wraps intact', () => {
        const page = { marginTop: 70, marginBottom: 70, pageHeight: 800, skeDrawings: new Map(), skeTables: new Map() } as unknown as IDocumentSkeletonPage;
        const singleBlockingHeader = {
            marginTop: 20,
            skeDrawings: new Map([['banner', {
                aTop: 10,
                aLeft: 0,
                width: 100,
                height: 80,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        // Translated header drawing top = 10 + 20 - 70 = -40, bottom = 40.
        expect(calculateLineTopByDrawings(16, 0, page, singleBlockingHeader, null, 0, 100)).toBe(40);

        const combinedBlockingHeader = {
            marginTop: 20,
            skeDrawings: new Map([
                ['left-icon', {
                    aTop: 10,
                    aLeft: 0,
                    width: 60,
                    height: 80,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                        behindDoc: BooleanNumber.FALSE,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
                ['right-icon', {
                    aTop: 10,
                    aLeft: 55,
                    width: 50,
                    height: 95,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                        behindDoc: BooleanNumber.FALSE,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
            ]),
        } as unknown as IDocumentSkeletonPage;
        // Together [0, 60] and [55, 105] block [0, 100] until left-icon ends at y = 40, opening [0, 55].
        expect(calculateLineTopByDrawings(16, 0, page, combinedBlockingHeader, null, 0, 100)).toBe(40);

        const watermarkHeader = {
            marginTop: 20,
            skeDrawings: new Map([['watermark', {
                aTop: 10,
                aLeft: 0,
                width: 100,
                height: 200,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: BooleanNumber.TRUE,
                },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 0, page, watermarkHeader, null, 0, 100)).toBe(0);

        const footerAtPageBottom = {
            marginTop: 10,
            skeDrawings: new Map([['footer-banner', {
                aTop: 0,
                aLeft: 0,
                width: 100,
                height: 40,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        // Footer drawing sits near page bottom and must not push the top body line.
        expect(calculateLineTopByDrawings(16, 0, page, null, footerAtPageBottom, 0, 100)).toBe(0);

        const polygonHeader = {
            marginTop: 20,
            skeDrawings: new Map([['polygon-frame', {
                aTop: 10,
                aLeft: 0,
                width: 100,
                height: 80,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_POLYGON,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        // Polygon wraps use polygon intersection splits rather than solid full-column rectangle blocking.
        expect(calculateLineTopByDrawings(16, 0, page, polygonHeader, null, 0, 100)).toBe(0);

        const fullBodyHeightHeader = {
            marginTop: 20,
            skeDrawings: new Map([['full-page-border', {
                aTop: 10,
                aLeft: 0,
                width: 100,
                height: 750,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        // A repeating header drawing spanning the entire body height must not push body lines off-page.
        expect(calculateLineTopByDrawings(16, 0, page, fullBodyHeightHeader, null, 0, 100)).toBe(0);

        const insetFullPageHeader = {
            marginTop: 20,
            skeDrawings: new Map([['inset-border', {
                aTop: 55,
                aLeft: 0,
                width: 100,
                height: 650,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        // Translated top = 55 + 20 - 70 = 5 (< 16), bottom = 655 (655 + 16 > 660) leaves zero body lines on a fresh page.
        expect(calculateLineTopByDrawings(16, 0, page, insetFullPageHeader, null, 0, 100)).toBe(0);

        const stackedFullPageHeader = {
            marginTop: 20,
            skeDrawings: new Map([
                ['upper-frame', {
                    aTop: 10,
                    aLeft: 0,
                    width: 100,
                    height: 400,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        behindDoc: BooleanNumber.FALSE,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
                ['lower-frame', {
                    aTop: 390,
                    aLeft: 0,
                    width: 100,
                    height: 370,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        behindDoc: BooleanNumber.FALSE,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
            ]),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 0, page, stackedFullPageHeader, null, 0, 100)).toBe(0);

        // A body full-column WRAP_POLYGON with vertices pushes overlapping body lines below the polygon.
        const bodyPolygonPage = {
            marginTop: 70,
            marginBottom: 70,
            pageHeight: 800,
            skeDrawings: new Map([['body-poly', {
                aTop: 0,
                aLeft: 0,
                width: 100,
                height: 40,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_POLYGON,
                    behindDoc: BooleanNumber.FALSE,
                    start: [0, 0],
                    lineTo: [[100, 0], [100, 40], [0, 40], [0, 0]],
                },
            }]]),
            skeTables: new Map(),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 0, bodyPolygonPage, null, null, 0, 100)).toBe(40);

        // Advancing past a header full-column wrap must also re-check body WRAP_TOP_AND_BOTTOM drawings at the new top.
        const headerBanner = {
            marginTop: 30,
            skeDrawings: new Map([['hdr-banner', {
                aTop: 0, // translated: 0 + 30 - 70 = -40, height 90 => bottom 50
                aLeft: 0,
                width: 100,
                height: 90,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        const bodyTopBottomBelowHeader = {
            marginTop: 70,
            marginBottom: 70,
            pageHeight: 800,
            skeDrawings: new Map([['body-tb', {
                aTop: 50,
                aLeft: 10,
                width: 80,
                height: 100,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
            skeTables: new Map(),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 0, bodyTopBottomBelowHeader, headerBanner, null, 0, 100)).toBe(150);

        // A tall inline-image line must not cause a normal repeating header banner to be misclassified as a full-page frame.
        expect(calculateLineTopByDrawings(600, 0, page, headerBanner, null, 0, 100)).toBe(50);
        expect(calculateLineTopByDrawings(620, 0, page, headerBanner, null, 0, 100)).toBe(50);

        // On a compact page where a short line still fits below a normal header banner, keep the banner active.
        const compactPage = {
            marginTop: 20,
            marginBottom: 20,
            pageHeight: 64, // bodyHeight = 24
            skeDrawings: new Map(),
            skeTables: new Map(),
        } as unknown as IDocumentSkeletonPage;
        const compactHeaderBanner = {
            marginTop: 10,
            skeDrawings: new Map([['compact-banner', {
                aTop: 0, // translated: 0 + 10 - 20 = -10, height 20 => bottom 10 (14px remains for a 10px line)
                aLeft: 0,
                width: 100,
                height: 20,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(10, 0, compactPage, compactHeaderBanner, null, 0, 100)).toBe(10);

        // Exempting a single full-page header background frame must preserve coexisting normal header banners and WRAP_TOP_AND_BOTTOM elements.
        const compoundHeader = {
            marginTop: 30,
            skeDrawings: new Map([
                ['full-page-bg', {
                    aTop: 40, // translated: 40 + 30 - 70 = 0, height 660 => bottom 660
                    aLeft: 0,
                    width: 100,
                    height: 660,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        behindDoc: BooleanNumber.FALSE,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
                ['normal-banner', {
                    aTop: 0, // translated: -40..50
                    aLeft: 0,
                    width: 100,
                    height: 90,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        behindDoc: BooleanNumber.FALSE,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
                ['header-tb', {
                    aTop: 90, // translated: 90 + 30 - 70 = 50, height 50 => bottom 100
                    aLeft: 10,
                    width: 80,
                    height: 50,
                    angle: 0,
                    drawingOrigin: {
                        layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                        behindDoc: BooleanNumber.FALSE,
                        wrapText: WrapTextType.BOTH_SIDES,
                    },
                }],
            ]),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 0, page, compoundHeader, null, 0, 100)).toBe(100);

        // Advancing past a header wrap must converge with flow-blocking (NONE) tables, body WRAP_TOP_AND_BOTTOM drawings, and WRAP tables.
        const convergedObstaclesPage = {
            marginTop: 70,
            marginBottom: 70,
            pageHeight: 800,
            skeDrawings: new Map([['body-tb-after-table', {
                aTop: 130,
                aLeft: 10,
                width: 80,
                height: 70,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
            skeTables: new Map([
                ['none-table', {
                    top: 50,
                    left: 0,
                    width: 100,
                    height: 80,
                    tableSource: { textWrap: TableTextWrapType.NONE },
                }],
                ['wrap-table', {
                    top: 200,
                    left: 0,
                    width: 100,
                    height: 60,
                    tableSource: { textWrap: TableTextWrapType.WRAP },
                }],
            ]),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 0, convergedObstaclesPage, headerBanner, null, 0, 100)).toBe(260);

        // A page with zero drawings still clears flow-blocking (NONE) tables.
        const tableOnlyPage = {
            marginTop: 70,
            marginBottom: 70,
            pageHeight: 800,
            skeDrawings: new Map(),
            skeTables: new Map([['only-none-table', {
                top: 0,
                left: 0,
                width: 100,
                height: 80,
                tableSource: { textWrap: TableTextWrapType.NONE },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 0, tableOnlyPage, null, null, 0, 100)).toBe(80);
    });

    it('clips wrap-polygon and rotated tight splits to the active line band and translates header polygon coordinates', () => {
        const emptyPage = {
            marginTop: 50,
            marginBottom: 50,
            pageHeight: 800,
            skeDrawings: new Map(),
            skeTables: new Map(),
        } as unknown as IDocumentSkeletonPage;
        const triangleHeader = {
            marginTop: 50,
            skeDrawings: new Map([['triangle', {
                aTop: 0,
                aLeft: 0,
                width: 200,
                height: 100,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_POLYGON,
                    behindDoc: BooleanNumber.FALSE,
                    start: [0, 0],
                    lineTo: [[200, 0], [100, 100], [0, 0]],
                },
            }]]),
        } as unknown as IDocumentSkeletonPage;

        // Band [60, 76) intersects the triangle horizontally on [60, 140], leaving [0, 60) and [140, 200) usable.
        expect(calculateLineTopByDrawings(16, 60, emptyPage, triangleHeader, null, 0, 200)).toBe(60);
        const triangleLine = createSkeletonLine(
            0,
            LineType.PARAGRAPH,
            { lineHeight: 16, contentHeight: 16, lineTop: 60 },
            200,
            0,
            true,
            { skeHeaders: new Map(), skeFooters: new Map() } as unknown as IParagraphConfig,
            emptyPage,
            triangleHeader,
            null,
            0,
            0
        );
        expect(triangleLine.divides.map(({ left, width }) => ({ left, width }))).toEqual([
            { left: 0, width: 60 },
            { left: 140, width: 60 },
        ]);

        // Equivalent header rectangle [50, 100) with header marginTop=0 vs body marginTop=50 translates to [0, 50).
        const makeHeaderRect = (layoutType: PositionedObjectLayoutType) => ({
            marginTop: 0,
            skeDrawings: new Map([['rect', {
                aTop: 50,
                aLeft: 0,
                width: 200,
                height: 50,
                angle: 0,
                drawingOrigin: {
                    layoutType,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                    ...(layoutType === PositionedObjectLayoutType.WRAP_POLYGON
                        ? { start: [0, 50], lineTo: [[200, 50], [200, 100], [0, 100], [0, 50]] }
                        : {}),
                },
            }]]),
        } as unknown as IDocumentSkeletonPage);

        const squareHeader = makeHeaderRect(PositionedObjectLayoutType.WRAP_SQUARE);
        const polygonHeader = makeHeaderRect(PositionedObjectLayoutType.WRAP_POLYGON);
        expect(calculateLineTopByDrawings(16, 0, emptyPage, squareHeader, null, 0, 200)).toBe(50);
        expect(calculateLineTopByDrawings(16, 0, emptyPage, polygonHeader, null, 0, 200)).toBe(50);
        expect(calculateLineTopByDrawings(16, 50, emptyPage, squareHeader, null, 0, 200)).toBe(50);
        expect(calculateLineTopByDrawings(16, 50, emptyPage, polygonHeader, null, 0, 200)).toBe(50);

        // Rotated WRAP_TIGHT obstacle in the middle of a 200px column leaves usable divides on both sides.
        const rotatedTightPage = {
            marginTop: 0,
            marginBottom: 0,
            pageHeight: 800,
            skeDrawings: new Map([['rot-tight', {
                aTop: 20,
                aLeft: 80,
                width: 40,
                height: 40,
                angle: 45,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
            skeTables: new Map(),
        } as unknown as IDocumentSkeletonPage;
        const rotatedLine = createSkeletonLine(
            0,
            LineType.PARAGRAPH,
            { lineHeight: 16, contentHeight: 16, lineTop: 32 },
            200,
            0,
            true,
            { skeHeaders: new Map(), skeFooters: new Map() } as unknown as IParagraphConfig,
            rotatedTightPage,
            null,
            null,
            0,
            0
        );
        expect(rotatedLine.divides).toHaveLength(2);
        expect(rotatedLine.divides[0].left).toBe(0);
        expect(rotatedLine.divides[0].width).toBeCloseTo(71.72, 1);
        expect(rotatedLine.divides[1].left).toBeCloseTo(128.28, 1);
        expect(rotatedLine.divides[1].width).toBeCloseTo(71.72, 1);
    });

    it('shares full-page header frame filtering with horizontal divides and combines drawing plus wrap-table column coverage', () => {
        const fullPageHeader = {
            marginTop: 70,
            skeDrawings: new Map([['full-bg', {
                aTop: 0,
                aLeft: 0,
                width: 200,
                height: 660,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
        } as unknown as IDocumentSkeletonPage;

        const pageWithSideDrawing = {
            marginTop: 70,
            marginBottom: 70,
            pageHeight: 800,
            skeDrawings: new Map([['side-img', {
                aTop: 0,
                aLeft: 0,
                width: 60,
                height: 150,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
            skeTables: new Map(),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 0, pageWithSideDrawing, fullPageHeader, null, 0, 200)).toBe(0);
        const lineWithSideDrawing = createSkeletonLine(
            0,
            LineType.PARAGRAPH,
            { lineHeight: 16, contentHeight: 16, lineTop: 0 },
            200,
            0,
            true,
            { skeHeaders: new Map(), skeFooters: new Map() } as unknown as IParagraphConfig,
            pageWithSideDrawing,
            fullPageHeader,
            null,
            0,
            0
        );
        expect(lineWithSideDrawing.divides.map(({ left, width }) => ({ left, width }))).toEqual([{ left: 60, width: 140 }]);

        const pageWithSideTable = {
            marginTop: 70,
            marginBottom: 70,
            pageHeight: 800,
            skeDrawings: new Map(),
            skeTables: new Map([['side-table', {
                left: 0,
                top: 0,
                width: 60,
                height: 150,
                tableSource: { textWrap: TableTextWrapType.WRAP },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 0, pageWithSideTable, fullPageHeader, null, 0, 200)).toBe(0);
        const lineWithSideTable = createSkeletonLine(
            0,
            LineType.PARAGRAPH,
            { lineHeight: 16, contentHeight: 16, lineTop: 0 },
            200,
            0,
            true,
            { skeHeaders: new Map(), skeFooters: new Map() } as unknown as IParagraphConfig,
            pageWithSideTable,
            fullPageHeader,
            null,
            0,
            0
        );
        expect(lineWithSideTable.divides.map(({ left, width }) => ({ left, width }))).toEqual([{ left: 60, width: 140 }]);

        // Left-half header drawing [0, 100] x [0, 45) plus right-half WRAP table [100, 200] x [0, 100) block [0, 200) until y = 45.
        const leftHalfHeader = {
            marginTop: 70,
            skeDrawings: new Map([['left-hdr', {
                aTop: 0,
                aLeft: 0,
                width: 100,
                height: 45,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        const rightHalfTablePage = {
            marginTop: 70,
            marginBottom: 70,
            pageHeight: 800,
            skeDrawings: new Map(),
            skeTables: new Map([['right-wrap-table', {
                left: 100,
                top: 0,
                width: 100,
                height: 100,
                tableSource: { textWrap: TableTextWrapType.WRAP },
            }]]),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 0, rightHalfTablePage, leftHalfHeader, null, 0, 200)).toBe(45);
        const lineAfterHeaderClears = createSkeletonLine(
            0,
            LineType.PARAGRAPH,
            { lineHeight: 16, contentHeight: 16, lineTop: 45 },
            200,
            0,
            true,
            { skeHeaders: new Map(), skeFooters: new Map() } as unknown as IParagraphConfig,
            rightHalfTablePage,
            leftHalfHeader,
            null,
            0,
            0
        );
        expect(lineAfterHeaderClears.divides.map(({ left, width }) => ({ left, width }))).toEqual([{ left: 0, width: 100 }]);

        // Re-checking at y = 45 must also advance past a lower top-bottom banner [60, 85) intersecting [45, 61).
        const pageWithLowerBanner = {
            marginTop: 70,
            marginBottom: 70,
            pageHeight: 800,
            skeDrawings: new Map([['lower-banner', {
                aTop: 60,
                aLeft: 0,
                width: 200,
                height: 25,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            }]]),
            skeTables: rightHalfTablePage.skeTables,
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(16, 0, pageWithLowerBanner, leftHalfHeader, null, 0, 200)).toBe(85);
    });

    it('exempts full-page background side wraps during header and footer self-layout while preserving banners, partial wraps, and body wraps', () => {
        const makeDrawing = (id: string, left: number, width: number, height: number) => [id, {
            drawingId: id,
            aTop: 0,
            aLeft: left,
            width,
            height,
            angle: 0,
            drawingOrigin: {
                layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                behindDoc: BooleanNumber.FALSE,
                wrapText: WrapTextType.BOTH_SIDES,
            },
        }] as const;

        for (const pageType of [DocumentSkeletonPageType.HEADER, DocumentSkeletonPageType.FOOTER]) {
            // Dual 300x800 side-by-side background wraps cover the full 600px story width and exceed the 325px story height.
            const dualBgPage = {
                type: pageType,
                marginTop: 0,
                marginBottom: 0,
                pageHeight: 325,
                skeDrawings: new Map([
                    makeDrawing('left-bg', 0, 300, 800),
                    makeDrawing('right-bg', 300, 300, 800),
                ]),
                skeTables: new Map(),
            } as unknown as IDocumentSkeletonPage;
            expect(calculateLineTopByDrawings(20, 0, dualBgPage, null, null, 0, 600)).toBe(0);
            const dualBgLine = createSkeletonLine(
                0,
                LineType.PARAGRAPH,
                { lineHeight: 20, contentHeight: 20, lineTop: 0 },
                600,
                0,
                true,
                { skeHeaders: new Map(), skeFooters: new Map() } as unknown as IParagraphConfig,
                dualBgPage,
                null,
                null,
                0,
                0
            );
            expect(dualBgLine.divides.map(({ left, width }) => ({ left, width }))).toEqual([{ left: 0, width: 600 }]);

            // Single 600x800 background wrap is also exempted during header/footer self-layout.
            const singleBgPage = {
                ...dualBgPage,
                skeDrawings: new Map([makeDrawing('full-bg', 0, 600, 800)]),
            } as unknown as IDocumentSkeletonPage;
            expect(calculateLineTopByDrawings(20, 0, singleBgPage, null, null, 0, 600)).toBe(0);

            // A single partial-width 300x800 side wrap still wraps text on the remaining half.
            const partialPage = {
                ...dualBgPage,
                skeDrawings: new Map([makeDrawing('left-only', 0, 300, 800)]),
            } as unknown as IDocumentSkeletonPage;
            expect(calculateLineTopByDrawings(20, 0, partialPage, null, null, 0, 600)).toBe(0);
            const partialLine = createSkeletonLine(
                0,
                LineType.PARAGRAPH,
                { lineHeight: 20, contentHeight: 20, lineTop: 0 },
                600,
                0,
                true,
                { skeHeaders: new Map(), skeFooters: new Map() } as unknown as IParagraphConfig,
                partialPage,
                null,
                null,
                0,
                0
            );
            expect(partialLine.divides.map(({ left, width }) => ({ left, width }))).toEqual([{ left: 300, width: 300 }]);

            // A normal 600x40 banner fits within story height and still pushes header/footer text to y = 40.
            const bannerPage = {
                ...dualBgPage,
                skeDrawings: new Map([makeDrawing('banner', 0, 600, 40)]),
            } as unknown as IDocumentSkeletonPage;
            expect(calculateLineTopByDrawings(20, 0, bannerPage, null, null, 0, 600)).toBe(40);
        }

        // BODY pages never exempt local full-height side wraps.
        const bodyDualPage = {
            type: DocumentSkeletonPageType.BODY,
            marginTop: 50,
            marginBottom: 50,
            pageHeight: 800,
            skeDrawings: new Map([
                makeDrawing('left-body', 0, 300, 800),
                makeDrawing('right-body', 300, 300, 800),
            ]),
            skeTables: new Map(),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(20, 0, bodyDualPage, null, null, 0, 600)).toBe(800);
    });

    describe.each([DocumentSkeletonPageType.HEADER, DocumentSkeletonPageType.FOOTER])('exempts only compound full-page background members in story %i', (pageType) => {
        const columnWidth = 600;
        const makeObstacle = (
            drawingId: string,
            aLeft: number,
            width: number,
            height: number,
            aTop = 0,
            layoutType = PositionedObjectLayoutType.WRAP_SQUARE,
            polygon?: { start: number[]; lineTo: number[][] }
        ) => ({
            drawingId,
            aTop,
            aLeft,
            width,
            height,
            angle: 0,
            drawingOrigin: {
                layoutType,
                behindDoc: BooleanNumber.FALSE,
                wrapText: WrapTextType.BOTH_SIDES,
                ...(polygon ?? {}),
            },
        });
        const makeStoryPage = (entries: Array<ReturnType<typeof makeObstacle>>, pageHeight = 325) => ({
            type: pageType,
            marginTop: 0,
            marginBottom: 0,
            pageHeight,
            skeDrawings: new Map(entries.map((drawing) => [drawing.drawingId, drawing])),
            skeTables: new Map(),
        } as unknown as IDocumentSkeletonPage);
        const getDivides = (page: IDocumentSkeletonPage, lineTop: number) => createSkeletonLine(
            0,
            LineType.PARAGRAPH,
            { lineHeight: 20, contentHeight: 20, lineTop },
            columnWidth,
            0,
            true,
            { skeHeaders: new Map(), skeFooters: new Map() } as unknown as IParagraphConfig,
            page,
            null,
            null,
            0,
            0
        ).divides.map(({ left, width }) => ({ left, width }));

        const banner = makeObstacle('banner', 0, columnWidth, 40);
        const single = makeObstacle('single', 0, columnWidth, 800);
        const left = makeObstacle('left', 0, 300, 800);
        const right = makeObstacle('right', 300, 300, 800);
        const low = makeObstacle('low', 0, columnWidth, 27);
        const wide = makeObstacle('wide', 0, 410, 650);
        const narrow = makeObstacle('narrow', 410, 190, 650);

        it.each([
            { name: 'banner only', entries: [banner], top: 40 },
            { name: 'single background with banner', entries: [single, banner], top: 40 },
            { name: 'two parts without banner', entries: [left, right], top: 0 },
            { name: 'banner after two parts', entries: [left, right, banner], top: 40 },
            { name: 'banner before two parts', entries: [banner, right, left], top: 40 },
            { name: 'different seam and banner height', entries: [wide, low, narrow], top: 27 },
            {
                name: 'three horizontal parts with banner',
                entries: [
                    makeObstacle('tri-1', 0, 200, 800),
                    makeObstacle('tri-2', 200, 200, 800),
                    makeObstacle('tri-3', 400, 200, 800),
                    banner,
                ],
                top: 40,
            },
            {
                name: 'vertically stacked full-width background with banner',
                entries: [
                    makeObstacle('stack-top', 0, columnWidth, 200, 0),
                    makeObstacle('stack-bottom', 0, columnWidth, 200, 190),
                    banner,
                ],
                top: 40,
            },
            {
                name: 'four-quadrant stacked background with banner',
                entries: [
                    makeObstacle('q-tl', 0, 300, 200, 0),
                    makeObstacle('q-tr', 300, 300, 200, 0),
                    makeObstacle('q-bl', 0, 300, 200, 190),
                    makeObstacle('q-br', 300, 300, 200, 190),
                    banner,
                ],
                top: 40,
            },
            {
                name: 'two redundant split backgrounds with banner',
                entries: [
                    left,
                    right,
                    makeObstacle('left-2', 0, 200, 800),
                    makeObstacle('right-2', 200, 400, 800),
                    banner,
                ],
                top: 40,
            },
            {
                name: 'two redundant split backgrounds without banner',
                entries: [
                    left,
                    right,
                    makeObstacle('left-2', 0, 200, 800),
                    makeObstacle('right-2', 200, 400, 800),
                ],
                top: 0,
            },
            {
                name: 'polygon split background with banner',
                entries: [
                    makeObstacle('poly-left', 0, 300, 800, 0, PositionedObjectLayoutType.WRAP_POLYGON, {
                        start: [0, 0],
                        lineTo: [[300, 0], [300, 800], [0, 800], [0, 0]],
                    }),
                    makeObstacle('poly-right', 300, 300, 800, 0, PositionedObjectLayoutType.WRAP_POLYGON, {
                        start: [300, 0],
                        lineTo: [[600, 0], [600, 800], [300, 800], [300, 0]],
                    }),
                    banner,
                ],
                top: 40,
            },
        ])('keeps independent obstruction for $name', ({ entries, top }) => {
            const page = makeStoryPage(entries);
            expect(calculateLineTopByDrawings(20, 0, page, null, null, 0, columnWidth)).toBe(top);
            expect(getDivides(page, top)).toEqual([{ left: 0, width: columnWidth }]);
        });

        it('preserves horizontal divides for a partial-width logo alongside a compound background', () => {
            const logo = makeObstacle('logo', 0, 120, 60);
            const page = makeStoryPage([left, right, logo]);
            expect(calculateLineTopByDrawings(20, 0, page, null, null, 0, columnWidth)).toBe(0);
            expect(getDivides(page, 0)).toEqual([{ left: 120, width: 480 }]);
            expect(getDivides(page, 60)).toEqual([{ left: 0, width: columnWidth }]);
        });

        it('keeps non-background obstacles when a 1px seam breaks full-page coverage or height is unbounded', () => {
            const gappedPage = makeStoryPage([
                makeObstacle('gap-left', 0, 299, 800),
                makeObstacle('gap-right', 300, 300, 800),
                banner,
            ]);
            expect(calculateLineTopByDrawings(20, 0, gappedPage, null, null, 0, columnWidth)).toBe(40);
            expect(getDivides(gappedPage, 40)).toEqual([{ left: 299, width: 1 }]);

            const unboundedPage = makeStoryPage([left, right, banner], Number.POSITIVE_INFINITY);
            expect(calculateLineTopByDrawings(20, 0, unboundedPage, null, null, 0, columnWidth)).toBe(800);
        });
    });

    it('preserves projected header banner and partial logo when projected header also carries a compound background', () => {
        const bodyPage = {
            type: DocumentSkeletonPageType.BODY,
            marginTop: 50,
            marginBottom: 50,
            pageHeight: 800,
            skeDrawings: new Map(),
            skeTables: new Map(),
        } as unknown as IDocumentSkeletonPage;
        const makeHeaderDrawing = (drawingId: string, aLeft: number, width: number, aTop: number, height: number) => [
            drawingId,
            {
                drawingId,
                aTop,
                aLeft,
                width,
                height,
                angle: 0,
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    behindDoc: BooleanNumber.FALSE,
                    wrapText: WrapTextType.BOTH_SIDES,
                },
            },
        ] as const;
        // Translated to body coords via aTop + header.marginTop(20) - body.marginTop(50) = aTop - 30.
        const headerPage = {
            type: DocumentSkeletonPageType.HEADER,
            marginTop: 20,
            marginBottom: 0,
            pageHeight: 325,
            skeDrawings: new Map([
                makeHeaderDrawing('bg-left', 0, 300, 30, 800),
                makeHeaderDrawing('bg-right', 300, 300, 30, 800),
                makeHeaderDrawing('banner', 0, 600, 30, 40),
                makeHeaderDrawing('logo', 0, 120, 70, 50),
            ]),
            skeTables: new Map(),
        } as unknown as IDocumentSkeletonPage;

        expect(calculateLineTopByDrawings(20, 0, bodyPage, headerPage, null, 0, 600)).toBe(40);
        const lineBelowBanner = createSkeletonLine(
            0,
            LineType.PARAGRAPH,
            { lineHeight: 20, contentHeight: 20, lineTop: 40 },
            600,
            0,
            true,
            { skeHeaders: new Map(), skeFooters: new Map() } as unknown as IParagraphConfig,
            bodyPage,
            headerPage,
            null,
            0,
            0
        );
        expect(lineBelowBanner.divides.map(({ left, width }) => ({ left, width }))).toEqual([{ left: 120, width: 480 }]);

        // Vertically stacked projected header frames (and an ambiguous banner abutting the lower half)
        // must peel only the stacked background while keeping the independent banner active on the body.
        const stackedProjectedHeader = {
            ...headerPage,
            skeDrawings: new Map([
                makeHeaderDrawing('upper', 0, 600, 30, 400),
                makeHeaderDrawing('lower', 0, 600, 420, 370),
                makeHeaderDrawing('banner', 0, 600, 30, 40),
            ]),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(20, 0, bodyPage, stackedProjectedHeader, null, 0, 600)).toBe(40);

        const ambiguousStackedHeader = {
            ...headerPage,
            skeDrawings: new Map([
                makeHeaderDrawing('upper-cover', 0, 600, 30, 200),
                makeHeaderDrawing('lower-cover', 0, 600, 70, 700),
                makeHeaderDrawing('banner', 0, 600, 30, 40),
            ]),
        } as unknown as IDocumentSkeletonPage;
        expect(calculateLineTopByDrawings(20, 0, bodyPage, ambiguousStackedHeader, null, 0, 600)).toBe(40);

        // Trial overlay entries participate in compound background peeling without mutating page.skeDrawings.
        const localHeaderWithTwoBg = {
            type: DocumentSkeletonPageType.HEADER,
            marginTop: 0,
            marginBottom: 0,
            pageHeight: 325,
            skeDrawings: new Map([
                makeHeaderDrawing('bg-left', 0, 300, 0, 800),
                makeHeaderDrawing('bg-right', 300, 300, 0, 800),
            ]),
            skeTables: new Map(),
        } as unknown as IDocumentSkeletonPage;
        const trialBanner = {
            drawingId: 'trial-banner',
            aLeft: 0,
            aTop: 0,
            width: 600,
            height: 40,
            angle: 0,
            layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
            wrapText: WrapTextType.BOTH_SIDES,
            behindDoc: BooleanNumber.FALSE,
        };
        const trialOverlay = {
            get: (id: string) => (id === trialBanner.drawingId ? trialBanner : undefined),
            forEach: (visit: (entry: typeof trialBanner) => void) => visit(trialBanner),
        };
        expect(calculateLineTopByDrawings(20, 0, localHeaderWithTwoBg, null, null, 0, 600, 0, 0, 0, undefined, trialOverlay)).toBe(40);
        expect(localHeaderWithTwoBg.skeDrawings.has('trial-banner')).toBe(false);
    });
});

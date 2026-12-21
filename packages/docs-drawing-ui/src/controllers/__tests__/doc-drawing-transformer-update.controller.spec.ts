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

import type {
    IChangeObserverConfig,
    IDocumentSkeletonColumn,
    IDocumentSkeletonDivide,
    IDocumentSkeletonGlyph,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
    IDocumentSkeletonSection,
    RenderUnit,
} from '@univerjs/engine-render';
import {
    AlignTypeH,
    BooleanNumber,
    CustomCommandExecutionError,
    ICommandService,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    RedoCommand,
    UndoCommand,
} from '@univerjs/core';
import { DocSkeletonManagerService } from '@univerjs/docs';
import { UpdateDrawingDocTransformCommand } from '@univerjs/docs-drawing';
import { NodePositionConvertToCursor } from '@univerjs/docs-ui';
import { getDrawingShapeKeyByDrawingSearch, IDrawingManagerService } from '@univerjs/drawing';
import { DocumentSkeletonPageType, IRenderManagerService, Rect, Transform } from '@univerjs/engine-render';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { createDocDrawing, createDocDrawingTestBed } from '../../__tests__/create-doc-drawing-test-bed';
import {
    IMoveInlineDrawingCommand,
    ITransformNonInlineDrawingCommand,
} from '../../commands/commands/update-doc-drawing.command';
import {
    DocDrawingTransformerController,
    getDocsTableCellAnchorContext,
    shouldUseDocsDrawingOuterPageOrigin,
} from '../doc-drawing-transformer-update.controller';
import { getDocsOverlayRuntimeDrawing } from '../render-controllers/doc-drawing-transform-update.controller';

function createController() {
    const controller = Object.create(DocDrawingTransformerController.prototype) as any;
    controller._commandService = { executeCommand: vi.fn() };
    controller._drawingManagerService = {
        getDrawingOKey: vi.fn((oKey: string) => ({
            unitId: 'unit-1',
            subUnitId: 'doc-1',
            drawingId: oKey.replace('object-', 'drawing-'),
        })),
    };
    controller._transformerCache = new Map();
    controller._liquid = {
        x: 0,
        y: 0,
        reset: vi.fn(),
        translatePage: vi.fn((_page: any) => {
            controller._liquid.y += 140;
        }),
    };
    controller._renderManagerService = {
        getRenderUnitById: vi.fn(() => null),
    };
    controller._univerInstanceService = {
        getUnit: vi.fn(() => ({
            getSnapshot: () => ({
                drawings: {
                    'drawing-1': drawing('drawing-1'),
                    'drawing-2': drawing('drawing-2'),
                    'drawing-inline': {
                        ...drawing('drawing-inline'),
                        layoutType: PositionedObjectLayoutType.INLINE,
                    },
                },
            }),
        })),
    };
    return controller;
}

function drawing(drawingId = 'drawing-1') {
    return {
        drawingId,
        unitId: 'unit-1',
        subUnitId: 'doc-1',
        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
        docTransform: {
            size: { width: 80, height: 60 },
            angle: 0,
            positionH: {
                relativeFrom: ObjectRelativeFromH.PAGE,
                posOffset: 10,
            },
            positionV: {
                relativeFrom: ObjectRelativeFromV.PAGE,
                posOffset: 20,
            },
        },
    };
}

describe('DocDrawingTransformerController business methods', () => {
    it('uses the latest model transform only while both drawing states are overlay-only', () => {
        const skeletonOverlay = {
            ...drawing(),
            layoutType: PositionedObjectLayoutType.WRAP_NONE,
        };
        const currentOverlay = {
            ...skeletonOverlay,
            docTransform: {
                ...skeletonOverlay.docTransform,
                size: { width: 160, height: 120 },
                positionH: {
                    relativeFrom: ObjectRelativeFromH.PAGE,
                    posOffset: 50,
                },
            },
        };

        expect(getDocsOverlayRuntimeDrawing(skeletonOverlay, currentOverlay)).toBe(currentOverlay);
        expect(getDocsOverlayRuntimeDrawing(drawing(), currentOverlay)).not.toBe(currentOverlay);
        expect(getDocsOverlayRuntimeDrawing(skeletonOverlay, drawing())).not.toBe(currentOverlay);
    });

    it('builds drawing transform updates for multi-select resize, rotation, and move changes', () => {
        const controller = createController();
        const drawingData = drawing();
        controller._getPageContentSize = vi.fn(() => ({ width: 100, height: 90 }));
        controller._transformerCache.set('drawing-1', {
            drawing: drawingData,
            top: 20,
            left: 10,
            width: 80,
            height: 60,
            angle: 0,
        });

        controller._updateMultipleDrawingDocTransform(new Map([
            ['object-1', {
                oKey: 'object-1',
                left: 25,
                top: 45,
                width: 160,
                height: 120,
                angle: 30,
            }],
        ]));

        expect(controller._commandService.executeCommand).toHaveBeenCalledWith(UpdateDrawingDocTransformCommand.id, {
            unitId: 'unit-1',
            subUnitId: 'doc-1',
            drawings: [
                { drawingId: 'drawing-1', key: 'size', value: { width: 100, height: 90 } },
                { drawingId: 'drawing-1', key: 'angle', value: 30 },
                { drawingId: 'drawing-1', key: 'positionV', value: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 45 } },
                { drawingId: 'drawing-1', key: 'positionH', value: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 25 } },
            ],
        });
    });

    it('updates inline drawing size and angle while clamping to page content size', () => {
        const controller = createController();
        controller._getPageContentSize = vi.fn(() => ({ width: 120, height: 90 }));

        controller._updateDrawingSize({
            drawing: drawing(),
            top: 0,
            left: 0,
            width: 80,
            height: 60,
            angle: 0,
        }, {
            width: 300,
            height: 100,
            angle: 15,
        });

        expect(controller._commandService.executeCommand).toHaveBeenCalledWith(UpdateDrawingDocTransformCommand.id, {
            unitId: 'unit-1',
            subUnitId: 'doc-1',
            drawings: [
                { drawingId: 'drawing-1', key: 'size', value: { width: 120, height: 90 } },
                { drawingId: 'drawing-1', key: 'angle', value: 15 },
            ],
        });
    });

    it('moves inline drawings to the resolved anchor and refreshes when no anchor is available', () => {
        const controller = createController();
        controller._getInlineDrawingAnchor = vi.fn(() => ({
            offset: 12,
            segmentId: 'segment-1',
            segmentPage: 2,
        }));

        controller._moveInlineDrawing(drawing(), 40, 50);
        expect(controller._commandService.executeCommand).toHaveBeenCalledWith(IMoveInlineDrawingCommand.id, {
            unitId: 'unit-1',
            subUnitId: 'unit-1',
            drawing: drawing(),
            offset: 12,
            segmentId: 'segment-1',
            segmentPage: 2,
            needRefreshDrawings: false,
        });

        controller._commandService.executeCommand.mockClear();
        controller._getInlineDrawingAnchor.mockReturnValue(null);
        controller._moveInlineDrawing(drawing(), 400, 500);
        expect(controller._commandService.executeCommand).toHaveBeenCalledWith(IMoveInlineDrawingCommand.id, expect.objectContaining({
            offset: undefined,
            needRefreshDrawings: true,
        }));
    });

    it('transforms non-inline drawings through a new anchor and falls back to direct transform when no anchor is found', () => {
        const controller = createController();
        const docTransform = {
            size: { width: 90, height: 70 },
            positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 11 },
            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 22 },
        };
        controller._limitDrawingInPage = vi.fn((_drawing: any, object: any) => object);
        controller._getDrawingAnchor = vi.fn(() => ({
            offset: 23,
            docTransform,
            segmentId: 'body',
            segmentPage: 0,
        }));

        controller._nonInlineDrawingTransform(drawing(), { left: 8, top: 9, width: 90, height: 70 });
        expect(controller._commandService.executeCommand).toHaveBeenCalledWith(ITransformNonInlineDrawingCommand.id, {
            unitId: 'unit-1',
            subUnitId: 'unit-1',
            drawing: drawing(),
            offset: 23,
            docTransform,
            segmentId: 'body',
            segmentPage: 0,
        });

        controller._commandService.executeCommand.mockClear();
        controller._getDrawingAnchor.mockReturnValue(null);
        controller._updateMultipleDrawingDocTransform = vi.fn();
        controller._nonInlineDrawingTransform(drawing(), { left: 18, top: 19, width: 90, height: 70 });
        expect(controller._updateMultipleDrawingDocTransform).toHaveBeenCalledWith(new Map([['drawing-1', {
            left: 18,
            top: 19,
            width: 90,
            height: 70,
        }]]));
    });

    it('uses unified outer page and margin origins for all floating drawing layouts', () => {
        const controller = createController();
        const previousPage = {
            type: DocumentSkeletonPageType.BODY,
            marginLeft: 30,
            marginTop: 40,
            pageWidth: 720,
            pageHeight: 960,
        };
        const anchorPage = {
            type: DocumentSkeletonPageType.BODY,
            marginLeft: 48,
            marginTop: 64,
            pageWidth: 720,
            pageHeight: 960,
        };
        const glyph = {} as IDocumentSkeletonGlyph;
        const divide = { glyphGroup: [glyph] } as IDocumentSkeletonDivide;
        const line = {
            divides: [divide],
            paragraphIndex: 0,
            paragraphStart: true,
            top: 0,
        } as IDocumentSkeletonLine;
        const section = { parent: anchorPage, top: 0 } as unknown as IDocumentSkeletonSection;
        const column = { left: 0, lines: [line], parent: section } as IDocumentSkeletonColumn;
        Object.assign(glyph, { parent: divide });
        Object.assign(divide, { parent: line });
        Object.assign(line, { parent: column });

        const skeleton = {
            findNodeByCoord: vi.fn(() => ({
                node: glyph,
                segmentId: '',
                segmentPage: 1,
            })),
            findPositionByGlyph: vi.fn(() => ({})),
            getSkeletonData: vi.fn(() => ({
                pages: [previousPage, anchorPage],
                skeFooters: new Map(),
                skeHeaders: new Map(),
            })),
        };
        const renderDependency = {
            getSegment: vi.fn(() => ''),
            getSegmentPage: vi.fn(() => 1),
            getSkeleton: vi.fn(() => skeleton),
        };
        const mainComponent = {
            getOffsetConfig: vi.fn(() => ({
                docsLeft: 5,
                docsTop: 7,
                documentTransform: new Transform(),
                pageLayoutType: 0,
                pageMarginLeft: 0,
                pageMarginTop: 20,
            })),
        };
        controller._renderManagerService.getRenderUnitById.mockReturnValue({
            components: new Map(),
            engine: {},
            mainComponent,
            scene: {
                getViewports: vi.fn(() => [{}]),
                getViewportScrollXY: vi.fn(() => ({ x: 0, y: 0 })),
            },
            with: vi.fn(() => renderDependency),
        });
        controller._getPageContentSize = vi.fn(() => ({ width: 1000, height: 1000 }));
        controller._liquid = {
            x: 0,
            y: 0,
            alignPage: vi.fn(),
            reset: vi.fn(() => {
                controller._liquid.x = 0;
                controller._liquid.y = 0;
            }),
            restorePagePadding: vi.fn((page: { marginLeft: number; marginTop: number }) => {
                controller._liquid.x -= page.marginLeft;
                controller._liquid.y -= page.marginTop;
            }),
            translate: vi.fn((x: number, y: number) => {
                controller._liquid.x += x;
                controller._liquid.y += y;
            }),
            translatePage: vi.fn(() => {
                controller._liquid.x += 300;
                controller._liquid.y += 400;
            }),
            translatePagePadding: vi.fn((page: { marginLeft: number; marginTop: number }) => {
                controller._liquid.x += page.marginLeft;
                controller._liquid.y += page.marginTop;
            }),
        };
        const rangeSpy = vi.spyOn(NodePositionConvertToCursor.prototype, 'getRangePointData').mockReturnValue({
            borderBoxPointGroup: [],
            contentBoxPointGroup: [],
            cursorList: [{ collapsed: true, endOffset: 0, startOffset: 0 }],
        } as ReturnType<NodePositionConvertToCursor['getRangePointData']>);
        const object = {
            angle: 0,
            height: 60,
            left: 395,
            top: 527,
            width: 80,
        };

        for (const layoutType of [
            PositionedObjectLayoutType.WRAP_NONE,
            PositionedObjectLayoutType.WRAP_SQUARE,
            PositionedObjectLayoutType.WRAP_TIGHT,
            PositionedObjectLayoutType.WRAP_THROUGH,
            PositionedObjectLayoutType.WRAP_POLYGON,
            PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
        ]) {
            const pageAnchor = controller._getDrawingAnchor({
                ...drawing(),
                layoutType,
            }, object);
            expect(pageAnchor?.docTransform.positionH).toEqual({
                relativeFrom: ObjectRelativeFromH.PAGE,
                posOffset: 90,
            });
            expect(pageAnchor?.docTransform.positionV).toEqual({
                relativeFrom: ObjectRelativeFromV.PAGE,
                posOffset: 120,
            });

            // MARGIN uses content origin (pageOffsetLeft + marginLeft = 348), without subtracting marginLeft twice.
            const marginAnchor = controller._getDrawingAnchor({
                ...drawing(),
                layoutType,
                docTransform: {
                    ...drawing().docTransform,
                    positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 0 },
                },
            }, object);
            expect(marginAnchor?.docTransform.positionH).toEqual({
                relativeFrom: ObjectRelativeFromH.MARGIN,
                posOffset: 42,
            });
        }
        rangeSpy.mockRestore();
    });

    it('hit-tests floating drawings directly from scene coordinates regardless of viewport zoom or scroll (R1)', () => {
        const controller = createController();
        const anchorPage = {
            type: DocumentSkeletonPageType.BODY,
            marginLeft: 120,
            marginTop: 96,
            pageWidth: 794,
            pageHeight: 1123,
        };
        const glyph = {} as IDocumentSkeletonGlyph;
        const divide = { glyphGroup: [glyph] } as IDocumentSkeletonDivide;
        const line = {
            divides: [divide],
            paragraphIndex: 0,
            paragraphStart: true,
            top: 0,
        } as IDocumentSkeletonLine;
        const section = { parent: anchorPage, top: 0 } as unknown as IDocumentSkeletonSection;
        const column = { left: 0, lines: [line], parent: section } as IDocumentSkeletonColumn;
        Object.assign(glyph, { parent: divide });
        Object.assign(divide, { parent: line });
        Object.assign(line, { parent: column });

        const findNodeByCoord = vi.fn(() => ({
            node: glyph,
            segmentId: '',
            segmentPage: 0,
        }));
        const skeleton = {
            findNodeByCoord,
            findPositionByGlyph: vi.fn(() => ({})),
            getSkeletonData: vi.fn(() => ({
                pages: [anchorPage],
                skeFooters: new Map(),
                skeHeaders: new Map(),
            })),
        };
        const renderDependency = {
            getSegment: vi.fn(() => ''),
            getSegmentPage: vi.fn(() => 0),
            getSkeleton: vi.fn(() => skeleton),
        };
        const rangeSpy = vi.spyOn(NodePositionConvertToCursor.prototype, 'getRangePointData').mockReturnValue({
            borderBoxPointGroup: [],
            contentBoxPointGroup: [],
            cursorList: [{ collapsed: true, endOffset: 0, startOffset: 0 }],
        } as ReturnType<NodePositionConvertToCursor['getRangePointData']>);

        for (const scale of [0.5, 1, 1.5]) {
            const transformVector2SceneCoord = vi.fn(() => {
                throw new Error(`floating drawing hit-test should not re-scale through viewport at scale ${scale}`);
            });
            controller._renderManagerService.getRenderUnitById.mockReturnValue({
                components: new Map(),
                engine: {},
                mainComponent: {
                    getOffsetConfig: vi.fn(() => ({
                        docsLeft: 424.63,
                        docsTop: 20,
                        documentTransform: new Transform([1, 0, 0, 1, 424.63, 20]),
                        pageLayoutType: 0,
                        pageMarginLeft: 0,
                        pageMarginTop: 20,
                    })),
                },
                scene: {
                    scaleX: scale,
                    scaleY: scale,
                    getViewports: vi.fn(() => [{ transformVector2SceneCoord }]),
                    getViewportScrollXY: vi.fn(() => ({ x: 100, y: 20 })),
                },
                with: vi.fn(() => renderDependency),
            });
            controller._getPageContentSize = vi.fn(() => ({ width: 1000, height: 1000 }));
            controller._liquid = {
                x: 0,
                y: 0,
                alignPage: vi.fn(),
                reset: vi.fn(() => {
                    controller._liquid.x = 0;
                    controller._liquid.y = 0;
                }),
                restorePagePadding: vi.fn(),
                translate: vi.fn(),
                translatePage: vi.fn(),
                translatePagePadding: vi.fn((page: { marginLeft: number; marginTop: number }) => {
                    controller._liquid.x += page.marginLeft;
                    controller._liquid.y += page.marginTop;
                }),
            };

            findNodeByCoord.mockClear();
            // Original repro: docsLeft=424.63, marginLeft=120, H=158.1333 + dx=200 => scene left=782.7633.
            const anchor = controller._getDrawingAnchor({
                ...drawing(),
                layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
                docTransform: {
                    size: { width: 54, height: 56.6667 },
                    angle: 0,
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 158.1333 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 21.0667 },
                },
            }, {
                angle: 0,
                height: 56.6667,
                left: 424.63 + 358.1333,
                top: 20 + 96 + 41.0667,
                width: 54,
            });

            expect(findNodeByCoord).toHaveBeenCalledWith(
                expect.objectContaining({ x: expect.closeTo(358.1333, 4), y: expect.closeTo(137.0667, 4) }),
                expect.anything(),
                expect.anything()
            );
            expect(anchor?.docTransform.positionH.posOffset).toBeCloseTo(358.1333, 4);
            expect(anchor?.docTransform.positionV.posOffset).toBeCloseTo(41.0667, 4);
        }
        rangeSpy.mockRestore();
    });

    it('inverts cell-local MARGIN and PAGE positions and footer origins without double margins (R3)', () => {
        const controller = createController();
        const bodyPage = {
            type: DocumentSkeletonPageType.BODY,
            marginLeft: 50,
            marginTop: 64,
            marginBottom: 90,
            pageWidth: 720,
            pageHeight: 960,
            footerId: 'footer-1',
            headerId: '',
        };
        const cell = {
            type: DocumentSkeletonPageType.CELL,
            left: 30,
            marginLeft: 8,
            marginTop: 6,
            pageWidth: 200,
            pageHeight: 120,
        } as unknown as IDocumentSkeletonPage;
        const row = { top: 10, cells: [cell] };
        const table = { tableId: 't-1#-#0', left: 20, top: 15, rows: [row], parent: bodyPage };
        Object.assign(row, { parent: table });
        Object.assign(cell, { parent: row });

        const glyph = {} as IDocumentSkeletonGlyph;
        const divide = { glyphGroup: [glyph] } as IDocumentSkeletonDivide;
        const line = { divides: [divide], paragraphIndex: 0, paragraphStart: true, top: 0 } as IDocumentSkeletonLine;
        const section = { parent: cell, top: 0 } as unknown as IDocumentSkeletonSection;
        const column = { left: 0, lines: [line], parent: section } as IDocumentSkeletonColumn;
        Object.assign(glyph, { parent: divide });
        Object.assign(divide, { parent: line });
        Object.assign(line, { parent: column });

        const footerPage = {
            type: DocumentSkeletonPageType.FOOTER,
            marginLeft: 0,
            marginTop: 12,
            marginBottom: 16,
            height: 20,
            pageWidth: 620,
            pageHeight: 100,
        } as unknown as IDocumentSkeletonPage;
        const footerGlyph = {} as IDocumentSkeletonGlyph;
        const footerDivide = { glyphGroup: [footerGlyph] } as IDocumentSkeletonDivide;
        const footerLine = { divides: [footerDivide], paragraphIndex: 0, paragraphStart: true, top: 0 } as IDocumentSkeletonLine;
        const footerSection = { parent: footerPage, top: 0 } as unknown as IDocumentSkeletonSection;
        const footerColumn = { left: 0, lines: [footerLine], parent: footerSection } as IDocumentSkeletonColumn;
        Object.assign(footerGlyph, { parent: footerDivide });
        Object.assign(footerDivide, { parent: footerLine });
        Object.assign(footerLine, { parent: footerColumn });

        const skeleton = {
            findNodeByCoord: vi.fn(),
            findPositionByGlyph: vi.fn(() => ({})),
            getSkeletonData: vi.fn(() => ({
                pages: [bodyPage],
                skeHeaders: new Map(),
                skeFooters: new Map([['footer-1', new Map([[720, footerPage]])]]),
            })),
        };
        const renderDependency = {
            getSegment: vi.fn(() => ''),
            getSegmentPage: vi.fn(() => -1),
            getSkeleton: vi.fn(() => skeleton),
        };
        controller._renderManagerService.getRenderUnitById.mockReturnValue({
            components: new Map(),
            engine: {},
            mainComponent: {
                getOffsetConfig: vi.fn(() => ({
                    docsLeft: 0,
                    docsTop: 0,
                    documentTransform: new Transform(),
                    pageLayoutType: 0,
                    pageMarginLeft: 0,
                    pageMarginTop: 0,
                })),
            },
            scene: { getViewports: vi.fn(() => [{}]), getViewportScrollXY: vi.fn(() => ({ x: 0, y: 0 })) },
            with: vi.fn(() => renderDependency),
        });
        controller._getPageContentSize = vi.fn(() => ({ width: 1000, height: 1000 }));
        controller._liquid = {
            x: 0,
            y: 0,
            alignPage: vi.fn(),
            reset: vi.fn(() => {
                controller._liquid.x = 0;
                controller._liquid.y = 0;
            }),
            restorePagePadding: vi.fn(),
            translate: vi.fn((x: number, y: number) => {
                controller._liquid.x += x;
                controller._liquid.y += y;
            }),
            translatePage: vi.fn(),
            translatePagePadding: vi.fn((page: { marginLeft: number; marginTop: number }) => {
                controller._liquid.x += page.marginLeft;
                controller._liquid.y += page.marginTop;
            }),
        };
        const rangeSpy = vi.spyOn(NodePositionConvertToCursor.prototype, 'getRangePointData').mockReturnValue({
            borderBoxPointGroup: [],
            contentBoxPointGroup: [],
            cursorList: [{ collapsed: true, endOffset: 0, startOffset: 0 }],
        } as ReturnType<NodePositionConvertToCursor['getRangePointData']>);

        // Cell physical left = 50 + 20 + 30 = 100; cell content left = 108.
        skeleton.findNodeByCoord.mockReturnValue({ node: glyph, segmentId: '', segmentPage: -1 });
        const cellMarginDrawing = {
            ...drawing(),
            docTransform: {
                ...drawing().docTransform,
                positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 20 },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
            },
        };
        // Vertical-only drag keeps MARGIN=20 (scene left 128); +30 right moves to 50 (scene left 158, 58px from cell edge).
        expect(controller._getDrawingAnchor(cellMarginDrawing, { left: 128, top: 105, width: 40, height: 30, angle: 0 })?.docTransform.positionH.posOffset).toBe(20);
        expect(controller._getDrawingAnchor(cellMarginDrawing, { left: 158, top: 105, width: 40, height: 30, angle: 0 })?.docTransform.positionH.posOffset).toBe(50);

        const cellPageDrawing = {
            ...drawing(),
            docTransform: {
                ...drawing().docTransform,
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 28 },
                positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 16 },
            },
        };
        // Cell-local PAGE is relative to cell physical edge (100, 89), not document paper edge (0, 0).
        const cellPageAnchor = controller._getDrawingAnchor(cellPageDrawing, { left: 158, top: 105, width: 40, height: 30, angle: 0 });
        expect(cellPageAnchor?.docTransform.positionH.posOffset).toBe(58);
        expect(cellPageAnchor?.docTransform.positionV.posOffset).toBe(16);

        // Footer origin is pageHeight - footer.height - footer.marginBottom = 960 - 20 - 16 = 924 (not 882).
        skeleton.findNodeByCoord.mockReturnValue({ node: footerGlyph, segmentId: 'footer-1', segmentPage: 0 });
        const footerAnchor = controller._getDrawingAnchor({
            ...drawing(),
            docTransform: {
                ...drawing().docTransform,
                positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 10 },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 5 },
            },
        }, { left: 60, top: 929, width: 40, height: 20, angle: 0 });
        expect(footerAnchor?.docTransform.positionH.posOffset).toBe(10);
        expect(footerAnchor?.docTransform.positionV.posOffset).toBe(5);

        rangeSpy.mockRestore();
    });

    it('preserves untouched alignment axis on single-axis drag and aborts drops onto placeholder pages', () => {
        const controller = createController();
        const drawingData = {
            ...drawing(),
            layoutType: PositionedObjectLayoutType.WRAP_TIGHT,
            docTransform: {
                size: { width: 80, height: 60 },
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, align: AlignTypeH.CENTER },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 10 },
            },
        };
        const bodyPage = {
            type: DocumentSkeletonPageType.BODY,
            marginLeft: 50,
            marginTop: 64,
            pageWidth: 720,
            pageHeight: 960,
            skeDrawings: new Map([['drawing-1', {
                drawingId: 'drawing-1',
                aLeft: 270,
                aTop: 10,
                width: 80,
                height: 60,
                columnLeft: 0,
                lineTop: 0,
                blockAnchorTop: 0,
                isPageBreak: false,
                drawingOrigin: drawingData,
            }]]),
            skeTables: new Map(),
        };
        const placeholderPage = {
            ...bodyPage,
            isLayoutPlaceholder: true,
        };
        const glyph = {} as IDocumentSkeletonGlyph;
        const divide = { glyphGroup: [glyph] } as IDocumentSkeletonDivide;
        const line = { divides: [divide], paragraphIndex: 0, paragraphStart: true, top: 0 } as IDocumentSkeletonLine;
        const section = { parent: bodyPage, top: 0 } as unknown as IDocumentSkeletonSection;
        const column = { left: 0, lines: [line], parent: section } as IDocumentSkeletonColumn;
        Object.assign(glyph, { parent: divide });
        Object.assign(divide, { parent: line });
        Object.assign(line, { parent: column });

        const skeleton = {
            findNodeByCoord: vi.fn(() => ({ node: glyph, segmentId: '', segmentPage: 0 })),
            findPositionByGlyph: vi.fn(() => ({})),
            getSkeletonData: vi.fn(() => ({
                pages: [bodyPage],
                skeHeaders: new Map(),
                skeFooters: new Map(),
            })),
        };
        controller._renderManagerService.getRenderUnitById.mockReturnValue({
            components: new Map(),
            engine: {},
            mainComponent: {
                getOffsetConfig: vi.fn(() => ({
                    docsLeft: 0,
                    docsTop: 0,
                    documentTransform: new Transform(),
                    pageLayoutType: 0,
                    pageMarginLeft: 0,
                    pageMarginTop: 0,
                })),
            },
            scene: { getViewports: vi.fn(() => [{}]), getViewportScrollXY: vi.fn(() => ({ x: 0, y: 0 })) },
            with: vi.fn(() => ({
                getSegment: vi.fn(() => ''),
                getSegmentPage: vi.fn(() => 0),
                getSkeleton: vi.fn(() => skeleton),
            })),
        });
        controller._getPageContentSize = vi.fn(() => ({ width: 1000, height: 1000 }));
        controller._liquid = {
            x: 0,
            y: 0,
            alignPage: vi.fn(),
            reset: vi.fn(() => {
                controller._liquid.x = 0;
                controller._liquid.y = 0;
            }),
            restorePagePadding: vi.fn(),
            translate: vi.fn(),
            translatePage: vi.fn(),
            translatePagePadding: vi.fn((page: { marginLeft: number; marginTop: number }) => {
                controller._liquid.x += page.marginLeft;
                controller._liquid.y += page.marginTop;
            }),
        };
        const rangeSpy = vi.spyOn(NodePositionConvertToCursor.prototype, 'getRangePointData').mockReturnValue({
            borderBoxPointGroup: [],
            contentBoxPointGroup: [],
            cursorList: [{ collapsed: true, endOffset: 0, startOffset: 0 }],
        } as ReturnType<NodePositionConvertToCursor['getRangePointData']>);

        controller._transformerCache.set('drawing-1', {
            drawing: drawingData,
            left: 320,
            top: 74,
            width: 80,
            height: 60,
            angle: 0,
        });
        const verticalDragAnchor = controller._getDrawingAnchor(drawingData, { left: 320, top: 114, width: 80, height: 60, angle: 0 });
        expect(verticalDragAnchor?.docTransform.positionH).toEqual({
            relativeFrom: ObjectRelativeFromH.PAGE,
            align: AlignTypeH.CENTER,
        });
        expect(verticalDragAnchor?.docTransform.positionV).toEqual({
            relativeFrom: ObjectRelativeFromV.PARAGRAPH,
            posOffset: 50,
        });

        // Drop onto a layout placeholder page must abort instead of falling back to guessed coordinates.
        (section as unknown as { parent: unknown }).parent = placeholderPage;
        skeleton.getSkeletonData.mockReturnValue({
            pages: [placeholderPage],
            skeHeaders: new Map(),
            skeFooters: new Map(),
        });
        controller._updateMultipleDrawingDocTransform = vi.fn();
        controller._nonInlineDrawingTransform(drawingData, { left: 320, top: 114, width: 80, height: 60, angle: 0 });
        expect(controller._updateMultipleDrawingDocTransform).not.toHaveBeenCalled();
        expect(controller._commandService.executeCommand).not.toHaveBeenCalled();

        rangeSpy.mockRestore();
    });

    it('matches the render-side page origin for body, header/footer, inline, and cell drawings', () => {
        const bodyPage = {
            type: DocumentSkeletonPageType.BODY,
            pageWidth: 816,
            pageHeight: 1056,
        } as IDocumentSkeletonPage;
        const headerPage = {
            type: DocumentSkeletonPageType.HEADER,
            pageWidth: 816,
            pageHeight: 120,
        } as IDocumentSkeletonPage;
        const cellPage = {
            type: DocumentSkeletonPageType.CELL,
            pageWidth: 200,
            pageHeight: 40,
        } as IDocumentSkeletonPage;
        const overlayDrawing = {
            layoutType: PositionedObjectLayoutType.WRAP_NONE,
            behindDoc: BooleanNumber.FALSE,
        };

        expect(shouldUseDocsDrawingOuterPageOrigin({
            drawing: overlayDrawing,
            height: 60,
            page: bodyPage,
            width: 80,
        })).toBe(true);
        expect(shouldUseDocsDrawingOuterPageOrigin({
            drawing: overlayDrawing,
            height: 60,
            hostPage: bodyPage,
            page: headerPage,
            width: 80,
        })).toBe(true);
        expect(shouldUseDocsDrawingOuterPageOrigin({
            drawing: overlayDrawing,
            height: 1055,
            hostPage: bodyPage,
            page: headerPage,
            width: 815,
        })).toBe(true);
        for (const layoutType of [
            PositionedObjectLayoutType.WRAP_SQUARE,
            PositionedObjectLayoutType.WRAP_TIGHT,
            PositionedObjectLayoutType.WRAP_THROUGH,
            PositionedObjectLayoutType.WRAP_POLYGON,
            PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
        ]) {
            expect(shouldUseDocsDrawingOuterPageOrigin({
                drawing: { ...overlayDrawing, layoutType },
                height: 60,
                page: bodyPage,
                width: 80,
            })).toBe(true);
            expect(shouldUseDocsDrawingOuterPageOrigin({
                drawing: { ...overlayDrawing, layoutType },
                height: 60,
                page: cellPage,
                width: 80,
            })).toBe(false);
        }
        expect(shouldUseDocsDrawingOuterPageOrigin({
            drawing: {
                ...overlayDrawing,
                layoutType: PositionedObjectLayoutType.INLINE,
            },
            height: 60,
            page: bodyPage,
            width: 80,
        })).toBe(false);
    });

    it('limits a drawing away from the gap between document pages while preserving drawings already on one page', () => {
        const controller = createController();
        controller._renderManagerService.getRenderUnitById.mockReturnValue({
            mainComponent: {
                top: 5,
                pageLayoutType: 0,
                pageMarginLeft: 0,
                pageMarginTop: 20,
                getOffsetConfig: () => ({
                    pageLayoutType: 0,
                    pageMarginLeft: 0,
                    pageMarginTop: 20,
                }),
            },
            with: vi.fn(() => ({
                getSkeleton: () => ({
                    getSkeletonData: () => ({
                        pages: [
                            { pageHeight: 100, marginBottom: 10, marginTop: 10 },
                            { pageHeight: 100, marginBottom: 10, marginTop: 10 },
                        ],
                    }),
                }),
            })),
        });

        expect(controller._limitDrawingInPage(drawing(), {
            left: 1,
            top: 85,
            width: 30,
            height: 20,
            angle: 0,
        })).toMatchObject({ top: 75 });
        expect(controller._limitDrawingInPage(drawing(), {
            left: 1,
            top: 30,
            width: 30,
            height: 20,
            angle: 0,
        })).toMatchObject({ top: 30 });
    });

    it('resolves only real table-cell anchors to their table, row, and host page context', () => {
        expect(getDocsTableCellAnchorContext('unit-1', { parent: null } as any)).toBeNull();

        const hostPage = { type: 'body' };
        const cell = { left: 1, marginLeft: 2, marginTop: 3 };
        const row = { cells: [], top: 4 };
        const table = { left: 5, top: 6, tableId: 'table-1#-#0', parent: hostPage };
        Object.assign(row, { cells: [cell], parent: table });
        Object.assign(cell, { parent: row });

        expect(getDocsTableCellAnchorContext('unit-1', cell as any)).toMatchObject({
            cell,
            row,
            table,
            hostPage,
        });
    });

    it('limits page content size by the page containing the drawing and falls back when the skeleton is unavailable', () => {
        const controller = createController();
        controller._renderManagerService.getRenderUnitById.mockReturnValue({
            with: vi.fn(() => ({
                getSkeleton: () => ({
                    getSkeletonData: () => ({
                        pages: [
                            {
                                pageWidth: 720,
                                pageHeight: 960,
                                marginLeft: 40,
                                marginRight: 60,
                                marginTop: 50,
                                marginBottom: 70,
                                skeDrawings: new Map([['drawing-1', {}]]),
                            },
                        ],
                    }),
                }),
            })),
        });

        expect(controller._getPageContentSize(drawing())).toEqual({ width: 620, height: 840 });

        controller._renderManagerService.getRenderUnitById.mockReturnValue({
            with: vi.fn(() => ({
                getSkeleton: () => ({
                    getSkeletonData: () => ({
                        pages: [
                            {
                                isLayoutPlaceholder: true,
                                pageWidth: 720,
                                pageHeight: 960,
                                marginLeft: 40,
                                marginRight: 60,
                                marginTop: 50,
                                marginBottom: 70,
                                skeDrawings: new Map([['drawing-1', {}]]),
                            },
                        ],
                    }),
                }),
            })),
        });
        expect(controller._getPageContentSize(drawing())).toEqual({ width: 500, height: 500 });

        controller._renderManagerService.getRenderUnitById.mockReturnValue(null);
        expect(controller._getPageContentSize(drawing())).toEqual({ width: 500, height: 500 });
    });

    it('creates and updates the inline anchor from resolved text range points', () => {
        const controller = createController();
        const scene = { addObject: vi.fn() };
        controller._renderManagerService.getRenderUnitById.mockReturnValue({
            mainComponent: {
                getOffsetConfig: () => ({ docsLeft: 8, docsTop: 12 }),
            },
            scene,
        });

        controller._createOrUpdateInlineAnchor('unit-1', [[
            { x: 10, y: 20 },
            { x: 10, y: 40 },
            { x: 10, y: 60 },
        ]]);

        expect(scene.addObject).toHaveBeenCalledTimes(1);
        const anchor = controller._anchorShape;
        const transformByState = vi.spyOn(anchor, 'transformByState');
        const show = vi.spyOn(anchor, 'show');

        controller._createOrUpdateInlineAnchor('unit-1', [[
            { x: 14, y: 26 },
            { x: 14, y: 50 },
            { x: 14, y: 76 },
        ]]);

        expect(transformByState).toHaveBeenCalledWith(expect.objectContaining({
            left: 22,
            top: 38,
            height: 50,
        }));
        expect(show).toHaveBeenCalled();
    });

    it('finds the scene transformer for a drawing search only when render context exists', () => {
        const controller = createController();
        const transformer = {};
        const scene = { getTransformerByCreate: vi.fn(() => transformer) };

        expect(controller._getSceneAndTransformerByDrawingSearch(null)).toBeUndefined();

        controller._renderManagerService.getRenderUnitById.mockReturnValue({});
        expect(controller._getSceneAndTransformerByDrawingSearch('unit-1')).toBeUndefined();

        controller._renderManagerService.getRenderUnitById.mockReturnValue({ scene });
        expect(controller._getSceneAndTransformerByDrawingSearch('unit-1')).toEqual({ scene, transformer });
    });

    it('updates the inline drawing anchor only when a single drawing is being transformed', () => {
        const controller = createController();
        const points = [[
            { x: 1, y: 2 },
            { x: 1, y: 3 },
            { x: 1, y: 4 },
        ]];
        controller._getInlineDrawingAnchor = vi.fn(() => ({ contentBoxPointGroup: points }));
        controller._createOrUpdateInlineAnchor = vi.fn();

        controller._updateInlineDrawingAnchor(drawing(), 10, 20);
        expect(controller._createOrUpdateInlineAnchor).not.toHaveBeenCalled();

        controller._transformerCache.set('drawing-1', {});
        controller._updateInlineDrawingAnchor(drawing(), 10, 20);
        expect(controller._createOrUpdateInlineAnchor).toHaveBeenCalledWith('unit-1', points);
    });

    it('converts pointer offsets from viewport coordinates into document coordinates', () => {
        const controller = createController();
        const invertedTransform = {
            applyPoint: vi.fn((point) => ({ x: point.x - 5, y: point.y - 7 })),
        };
        const documentTransform = {
            clone: vi.fn(() => ({
                invert: vi.fn(() => invertedTransform),
            })),
        };
        const document = {
            getOffsetConfig: () => ({ documentTransform }),
        };
        const viewport = {
            transformVector2SceneCoord: vi.fn(() => ({ x: 30, y: 40 })),
        };

        expect(controller._getTransformCoordForDocumentOffset(document, viewport, 12, 18)).toEqual({ x: 25, y: 33 });

        viewport.transformVector2SceneCoord.mockReturnValueOnce(undefined as never);
        expect(controller._getTransformCoordForDocumentOffset(document, viewport, 12, 18)).toBeUndefined();
    });

    it('listens to transformer changes for inline drawings and commits resize or move business actions', () => {
        const controller = createController();
        const changeStart$ = new Subject<any>();
        const changing$ = new Subject<any>();
        const changeEnd$ = new Subject<any>();
        const transformer = { changeStart$, changing$, changeEnd$ };
        const object = {
            oKey: 'object-inline',
            left: 10,
            top: 20,
            width: 80,
            height: 60,
            angle: 0,
            setOpacity: vi.fn(),
        };
        const inlineDrawing = {
            ...drawing('drawing-inline'),
            layoutType: PositionedObjectLayoutType.INLINE,
        };
        controller.disposeWithMe = vi.fn();
        controller._renderManagerService.getRenderUnitById.mockReturnValue({
            scene: {
                getTransformerByCreate: vi.fn(() => transformer),
            },
        });
        controller._drawingManagerService.getDrawingOKey = vi.fn(() => ({
            unitId: 'unit-1',
            subUnitId: 'doc-1',
            drawingId: 'drawing-inline',
        }));
        controller._univerInstanceService = {
            getUnit: vi.fn(() => ({
                getSnapshot: () => ({
                    drawings: {
                        'drawing-inline': inlineDrawing,
                    },
                }),
            })),
        };
        controller._getPageContentSize = vi.fn(() => ({ width: 500, height: 500 }));
        controller._updateInlineDrawingAnchor = vi.fn();
        controller._anchorShape = { hide: vi.fn() };

        controller._listenTransformerChange('unit-1');

        changeStart$.next({ objects: new Map([['object-inline', object]]) });
        expect(object.setOpacity).toHaveBeenCalledWith(0.2);
        expect(controller._transformerCache.get('drawing-inline')).toMatchObject({
            drawing: inlineDrawing,
            top: 20,
            left: 10,
        });

        changing$.next({
            objects: new Map([['object-inline', { ...object, left: 30 }]]),
            offsetX: 40,
            offsetY: 50,
        });
        expect(controller._updateInlineDrawingAnchor).toHaveBeenCalledWith(inlineDrawing, 40, 50);

        changeEnd$.next({
            objects: new Map([['object-inline', { ...object, width: 100 }]]),
            offsetX: 40,
            offsetY: 50,
        });

        expect(object.setOpacity).toHaveBeenLastCalledWith(1);
        expect(controller._anchorShape.hide).toHaveBeenCalled();
        expect(controller._commandService.executeCommand).toHaveBeenCalledWith(UpdateDrawingDocTransformCommand.id, {
            unitId: 'unit-1',
            subUnitId: 'doc-1',
            drawings: [
                { drawingId: 'drawing-inline', key: 'size', value: { width: 100, height: 60 } },
            ],
        });
        expect(controller._transformerCache.size).toBe(0);
    });
});

describe('DocDrawingTransformerController gesture lifetime', () => {
    it.each(['render', 'controller', 'gesture', 'active'] as const)('keeps multi-drawing updates scoped to the %s lifetime', async (boundary) => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
        const unitId = 'drawing-gesture-lifetime';
        const { univer, model, render } = createDocDrawingTestBed(unitId);
        const injector = univer.__getInjector();
        injector.add([DocDrawingTransformerController]);
        const controller = injector.get(DocDrawingTransformerController);
        const updates = vi.spyOn(controller as unknown as {
            _updateMultipleDrawingDocTransform(objects: Map<string, Rect>): void;
        }, '_updateMultipleDrawingDocTransform');
        const objects = new Map(['a', 'b'].map((id) => {
            const key = getDrawingShapeKeyByDrawingSearch(createDocDrawing(unitId, id));
            const object = new Rect(key, { left: 20, top: 30, width: 40, height: 30 });
            render.scene.addObject(object);
            return [key, object] as const;
        }));
        const gesture = render.scene.getTransformerByCreate() as unknown as {
            _changeStart$: Subject<IChangeObserverConfig>;
            _changing$: Subject<IChangeObserverConfig>;
            _changeEnd$: Subject<IChangeObserverConfig>;
        };
        const event: IChangeObserverConfig = { objects, type: 2 };
        try {
            injector.get(IDrawingManagerService).addNotification(['a', 'b'].map((id) => createDocDrawing(unitId, id)));
            gesture._changeStart$.next(event);
            gesture._changing$.next(event);
            expect(updates).toHaveBeenCalledTimes(1);
            vi.advanceTimersByTime(10);
            objects.forEach((object) => object.transformByState({ left: 45 }));
            gesture._changing$.next(event);
            expect(updates).toHaveBeenCalledTimes(1);
            expect(model.getDrawings()!.a.docTransform.positionH.posOffset).toBe(20);

            if (boundary === 'render') {
                injector.get(IRenderManagerService).removeRender(unitId);
            } else if (boundary === 'controller') {
                controller.dispose();
            } else if (boundary === 'gesture') {
                gesture._changeEnd$.next(event);
            } else {
                objects.forEach((object) => object.transformByState({ left: 60 }));
                gesture._changing$.next(event);
            }
            await vi.advanceTimersByTimeAsync(60);
            expect(updates).toHaveBeenCalledTimes({ render: 1, controller: 1, gesture: 2, active: 2 }[boundary]);
            expect(model.getDrawings()!.a.docTransform.positionH.posOffset).toBe({ render: 20, controller: 20, gesture: 45, active: 60 }[boundary]);

            if (boundary === 'render') {
                const recreated = injector.get(IRenderManagerService).createRender(unitId) as RenderUnit;
                recreated.deactivate();
                recreated.addRenderDependencies([[DocSkeletonManagerService]]);
                recreated.with(DocSkeletonManagerService);
                model.getDrawings()!.a.layoutType = PositionedObjectLayoutType.INLINE;
                const restored = new Rect(getDrawingShapeKeyByDrawingSearch(createDocDrawing(unitId, 'a')), {
                    left: 20,
                    top: 30,
                    width: 40,
                    height: 30,
                });
                recreated.scene.addObject(restored);
                injector.get(IDrawingManagerService).addNotification([createDocDrawing(unitId, 'a')]);
                const transformer = recreated.scene.getTransformerByCreate();
                transformer.activeAnObject(restored);
                restored.transformByState({ width: 65 });
                (transformer as unknown as { _changeEnd$: Subject<IChangeObserverConfig> })._changeEnd$.next({
                    objects: new Map([[restored.oKey, restored]]),
                    type: 2,
                });
                await vi.advanceTimersByTimeAsync(0);
                expect(model.getDrawings()!.a.docTransform.size.width).toBe(65);
            }
        } finally {
            univer.dispose();
            objects.forEach((object) => object.dispose());
            vi.useRealTimers();
            vi.restoreAllMocks();
        }
    });

    it('rejects transform commits through real DI when the drawing is deleted or non-selectable', async () => {
        const unitId = 'drawing-live-editable-guard';
        const { univer, model, render } = createDocDrawingTestBed(unitId);
        const injector = univer.__getInjector();
        injector.add([DocDrawingTransformerController]);
        injector.get(DocDrawingTransformerController);
        const manager = injector.get(IDrawingManagerService);
        const keyA = getDrawingShapeKeyByDrawingSearch(createDocDrawing(unitId, 'a'));
        const keyB = getDrawingShapeKeyByDrawingSearch(createDocDrawing(unitId, 'b'));
        const rectA = new Rect(keyA, { left: 20, top: 30, width: 40, height: 30 });
        const rectB = new Rect(keyB, { left: 80, top: 30, width: 40, height: 30 });
        render.scene.addObject(rectA);
        render.scene.addObject(rectB);
        const transformer = render.scene.getTransformerByCreate() as unknown as {
            _changeStart$: Subject<IChangeObserverConfig>;
            _changeEnd$: Subject<IChangeObserverConfig>;
        };
        try {
            manager.addNotification([createDocDrawing(unitId, 'a'), createDocDrawing(unitId, 'b')]);

            // Mark 'a' non-selectable and delete 'b' from snapshot before gesture end.
            const runtimeA = manager.getDrawingByParam({ unitId, subUnitId: unitId, drawingId: 'a' }) as { selectable?: boolean };
            runtimeA.selectable = false;
            delete model.getSnapshot().drawings!.b;

            const objects = new Map([[keyA, rectA], [keyB, rectB]]);
            transformer._changeStart$.next({ objects, type: 0 });
            rectA.transformByState({ left: 120 });
            rectB.transformByState({ left: 180 });
            transformer._changeEnd$.next({ objects, type: 2 });
            await Promise.resolve();

            expect(model.getDrawings()!.a.docTransform.positionH.posOffset).toBe(20);
            expect(model.getDrawings()!.b).toBeUndefined();
        } finally {
            univer.dispose();
            rectA.dispose();
            rectB.dispose();
            vi.restoreAllMocks();
        }
    });

    it('commits exact multi-select displacement across throttled ticks, drag-back-to-origin, undo/redo, and rejected mid-drag writes', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
        const unitId = 'multi-drag-exact-delta';
        const { univer, model, render } = createDocDrawingTestBed(unitId);
        const injector = univer.__getInjector();
        injector.add([DocDrawingTransformerController]);
        injector.get(DocDrawingTransformerController);
        const commandService = injector.get(ICommandService);
        const manager = injector.get(IDrawingManagerService);

        const snapshot = model.getSnapshot();
        snapshot.drawings!.a.layoutType = PositionedObjectLayoutType.WRAP_SQUARE;
        snapshot.drawings!.a.docTransform.positionH = { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 158 };
        snapshot.drawings!.a.docTransform.positionV = { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 21 };
        snapshot.drawings!.b.layoutType = PositionedObjectLayoutType.WRAP_SQUARE;
        snapshot.drawings!.b.docTransform.positionH = { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 334 };
        snapshot.drawings!.b.docTransform.positionV = { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 84 };
        model.reset(snapshot);

        const keyA = getDrawingShapeKeyByDrawingSearch(createDocDrawing(unitId, 'a'));
        const keyB = getDrawingShapeKeyByDrawingSearch(createDocDrawing(unitId, 'b'));
        const rectA = new Rect(keyA, { left: 401, top: 137, width: 54, height: 56 });
        const rectB = new Rect(keyB, { left: 577, top: 200, width: 54, height: 56 });
        render.scene.addObject(rectA);
        render.scene.addObject(rectB);
        const objects = new Map([[keyA, rectA], [keyB, rectB]]);
        const gesture = render.scene.getTransformerByCreate() as unknown as {
            _changeStart$: Subject<IChangeObserverConfig>;
            _changing$: Subject<IChangeObserverConfig>;
            _changeEnd$: Subject<IChangeObserverConfig>;
        };

        try {
            manager.addNotification([createDocDrawing(unitId, 'a'), createDocDrawing(unitId, 'b')]);

            // 1. Drag +160 x +40 across leading + trailing 50ms throttle commits, then release.
            gesture._changeStart$.next({ objects, type: 0 });
            rectA.transformByState({ left: 481, top: 157 });
            rectB.transformByState({ left: 657, top: 220 });
            gesture._changing$.next({ objects, type: 1, moveX: 80, moveY: 20, offsetX: 508, offsetY: 262 });
            expect(model.getDrawings()!.a.docTransform.positionH.posOffset).toBe(238);
            expect(model.getDrawings()!.a.docTransform.positionV.posOffset).toBe(41);
            expect(model.getDrawings()!.b.docTransform.positionH.posOffset).toBe(414);

            vi.advanceTimersByTime(60);
            rectA.transformByState({ left: 561, top: 177 });
            rectB.transformByState({ left: 737, top: 240 });
            gesture._changing$.next({ objects, type: 1, moveX: 80, moveY: 20, offsetX: 588, offsetY: 282 });
            expect(model.getDrawings()!.a.docTransform.positionH.posOffset).toBe(318);
            expect(model.getDrawings()!.a.docTransform.positionV.posOffset).toBe(61);
            expect(model.getDrawings()!.b.docTransform.positionH.posOffset).toBe(494);
            expect(model.getDrawings()!.b.docTransform.positionV.posOffset).toBe(124);

            // Release at same coordinates must NOT double-add +160/+40.
            gesture._changeEnd$.next({ objects, type: 2, offsetX: 588, offsetY: 282 });
            await vi.advanceTimersByTimeAsync(60);
            expect(rectA.left).toBe(561);
            expect(rectA.top).toBe(177);
            expect(model.getDrawings()!.a.docTransform.positionH.posOffset).toBe(318);
            expect(model.getDrawings()!.a.docTransform.positionV.posOffset).toBe(61);
            expect(model.getDrawings()!.b.docTransform.positionH.posOffset).toBe(494);
            expect(model.getDrawings()!.b.docTransform.positionV.posOffset).toBe(124);

            // Undo restores initial positions and Redo restores exact (+160, +40) positions.
            expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
            expect(model.getDrawings()!.a.docTransform.positionH.posOffset).toBe(158);
            expect(model.getDrawings()!.a.docTransform.positionV.posOffset).toBe(21);
            expect(model.getDrawings()!.b.docTransform.positionH.posOffset).toBe(334);
            expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
            expect(model.getDrawings()!.a.docTransform.positionH.posOffset).toBe(318);
            expect(model.getDrawings()!.a.docTransform.positionV.posOffset).toBe(61);
            expect(model.getDrawings()!.b.docTransform.positionH.posOffset).toBe(494);

            // 2. Drag out (+50, +10) with mid-drag commit, then drag back to exact start -> cancels intermediate write.
            gesture._changeStart$.next({ objects, type: 0 });
            rectA.transformByState({ left: 611, top: 187 });
            rectB.transformByState({ left: 787, top: 250 });
            gesture._changing$.next({ objects, type: 1, moveX: 50, moveY: 10, offsetX: 638, offsetY: 292 });
            expect(model.getDrawings()!.a.docTransform.positionH.posOffset).toBe(368);
            vi.advanceTimersByTime(60);
            rectA.transformByState({ left: 561, top: 177 });
            rectB.transformByState({ left: 737, top: 240 });
            gesture._changeEnd$.next({ objects, type: 2, offsetX: 588, offsetY: 282 });
            await vi.advanceTimersByTimeAsync(60);
            expect(model.getDrawings()!.a.docTransform.positionH.posOffset).toBe(318);
            expect(model.getDrawings()!.a.docTransform.positionV.posOffset).toBe(61);
            expect(model.getDrawings()!.b.docTransform.positionH.posOffset).toBe(494);

            // 3. Mid-drag command rejection must NOT advance baseline; release still writes the full delta.
            let rejectWrites = true;
            const blocker = commandService.beforeCommandExecuted((info) => {
                if (rejectWrites && info.id === UpdateDrawingDocTransformCommand.id) {
                    throw new CustomCommandExecutionError('blocked mid-drag');
                }
            });
            gesture._changeStart$.next({ objects, type: 0 });
            rectA.transformByState({ left: 601, top: 197 });
            rectB.transformByState({ left: 777, top: 260 });
            gesture._changing$.next({ objects, type: 1, moveX: 40, moveY: 20, offsetX: 628, offsetY: 302 });
            await vi.advanceTimersByTimeAsync(60);
            expect(model.getDrawings()!.a.docTransform.positionH.posOffset).toBe(318);

            rejectWrites = false;
            blocker.dispose();
            rectA.transformByState({ left: 641, top: 207 });
            rectB.transformByState({ left: 817, top: 270 });
            gesture._changeEnd$.next({ objects, type: 2, offsetX: 668, offsetY: 312 });
            await vi.advanceTimersByTimeAsync(60);
            expect(model.getDrawings()!.a.docTransform.positionH.posOffset).toBe(398);
            expect(model.getDrawings()!.a.docTransform.positionV.posOffset).toBe(91);
            expect(model.getDrawings()!.b.docTransform.positionH.posOffset).toBe(574);
        } finally {
            univer.dispose();
            rectA.dispose();
            rectB.dispose();
            vi.useRealTimers();
            vi.restoreAllMocks();
        }
    });
});

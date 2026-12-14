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

import type { ICellData, IStyleData, IWorkbookData, Workbook } from '@univerjs/core';
import {
    BooleanNumber,
    CellValueType,
    HorizontalAlign,
    Injector,
    LocaleType,
    ObjectMatrix,
    Univer,
    UniverInstanceType,
    VerticalAlign,
    WrapStrategy,
} from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Documents } from '../../../docs/document';
import { setupRenderTestEnv } from '../../../../__tests__/render-test-utils';
import { VERTICAL_ROTATE_ANGLE } from '../../../../basics/text-rotation';
import { UniverRenderingContext2D } from '../../../../context';
import { Rect } from '../../../../shape/rect';
import { Text } from '../../../../shape/text';
import { SHEET_VIEWPORT_KEY } from '../../interfaces';
import { SpreadsheetSkeleton } from '../../sheet.render-skeleton';
import { Spreadsheet } from '../../spreadsheet';
import { Font } from '../font';
import { RenderPrimitiveCache } from '../render-primitive-cache';

let injector: Injector;

function createCtx() {
    return {
        save: vi.fn(),
        restore: vi.fn(),
        beginPath: vi.fn(),
        closePath: vi.fn(),
        clip: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        rectByPrecision: vi.fn(),
        drawImage: vi.fn(),
        fillRectByPrecision: vi.fn(),
        fillText: vi.fn(),
        getScale: vi.fn(() => ({ scaleX: 1, scaleY: 1 })),
    } as any;
}

function createCellInfo(overrides?: Partial<any>) {
    return {
        startX: 0,
        startY: 0,
        endX: 40,
        endY: 20,
        isMerged: false,
        isMergedMainCell: false,
        mergeInfo: {
            startX: 0,
            startY: 0,
            endX: 40,
            endY: 20,
            startRow: 0,
            endRow: 0,
            startColumn: 0,
            endColumn: 0,
        },
        ...overrides,
    };
}

function createFontCache(overrides?: Partial<any>) {
    return {
        verticalAlign: VerticalAlign.TOP,
        horizontalAlign: HorizontalAlign.LEFT,
        wrapStrategy: WrapStrategy.OVERFLOW,
        imageCacheMap: {
            getImage: vi.fn(() => null),
        },
        cellData: {
            v: 'A',
            t: CellValueType.STRING,
            fontRenderExtension: {},
        },
        fontString: '12px Arial',
        style: {
            pd: { l: 1, r: 1, t: 1, b: 1 },
            cl: { rgb: '#111111' },
        },
        ...overrides,
    };
}

function createSpreadsheetSkeleton() {
    const overflowCache = new ObjectMatrix<any>();
    const worksheet = {
        getRowVisible: vi.fn(() => true),
        getColVisible: vi.fn(() => true),
        getRowManager: () => ({ getRowHeight: () => 20 }),
        getColumnWidth: vi.fn(() => 40),
        getCell: vi.fn(() => ({ v: 'A', t: CellValueType.STRING })),
        getMergeData: vi.fn(() => []),
        getSpanModel: vi.fn(() => ({
            getMergeDataIndex: vi.fn(() => -1),
        })),
        getMergedCellRange: vi.fn(() => []),
    } as any;

    return {
        worksheet,
        getRowVisible: worksheet.getRowVisible,
        getCell: worksheet.getCell,
        overflowCache,
        rowHeightAccumulation: [20, 40, 60],
        columnWidthAccumulation: [40, 80, 120],
        getCellWithCoordByIndex: vi.fn((row: number, col: number) => createCellInfo({
            startX: col * 40,
            endX: col * 40 + 40,
            startY: row * 20,
            endY: row * 20 + 20,
        })),
        getRowCount: vi.fn(() => 3),
        getColumnCount: vi.fn(() => 3),
    } as any;
}

describe('font extension', () => {
    beforeEach(() => {
        injector = new Injector([[Font]]);
        vi.restoreAllMocks();
        vi.stubGlobal('Image', class {
            complete = true;
            naturalWidth = 1;
            src = '';
        });
    });

    afterEach(() => injector.dispose());

    it.each([false, true])('invalidates loaded fallback image pixels and disconnects after disposal (loaded: %s)', (loaded) => {
        const image = document.createElement('img');
        vi.stubGlobal('Image', vi.fn(function () {
            return image;
        }));
        const extension = injector.get(Font);
        const parent = injector.createChild([[Rect, { useFactory: function createTestInstance() {
            return injector.createInstance(Rect, 'fallback-image-parent', {});
        } }]]).get(Rect);
        const dirty = vi.spyOn(parent, 'makeDirty');
        extension.parent = parent;
        try {
            if (loaded) {
                image.dispatchEvent(new Event('load'));
                expect(dirty).toHaveBeenCalledExactlyOnceWith(true);
            }
            extension.dispose();
            expect(image.onload).toBeNull();
            image.dispatchEvent(new Event('load'));
            expect(dirty).toHaveBeenCalledTimes(Number(loaded));
        } finally {
            extension.dispose();
            parent.dispose();
        }
    });

    it.each([
        ['projected rows hidden by the public filter', true, false, false, 1, false, false, true],
        ['projected merged rows hidden by the public filter', true, true, false, 1, false, false, true],
        ['hidden columns', false, false, true],
        ['hidden rows', true, false, true],
        ['hidden merged columns', false, true, true],
        ['hidden merged rows', true, true, true],
        ['zero-width columns', false, false, false],
        ['zero-height rows', true, false, false],
        ['zero-width merged columns', false, true, false],
        ['zero-height merged rows', true, true, false],
        ['zero-width leading merged columns', false, true, false, 0],
        ['zero-height leading merged rows', true, true, false, 0],
        ['partially hidden merged columns', false, true, true, 1, true],
        ['partially hidden merged rows', true, true, true, 1, true],
        ['partially zero-width merged columns', false, true, false, 1, true],
        ['partially zero-height merged rows', true, true, false, 1, true],
        ['zero-width merged columns with gaps', false, true, false, 0, false, true],
        ['zero-height merged rows with gaps', true, true, false, 0, false, true],
        ['hidden merged columns with gaps', false, true, true, 0, false, true],
        ['hidden merged rows with gaps', true, true, true, 0, false, true],
        ['partially zero-width merged columns with gaps', false, true, false, 0, true, true],
        ['partially zero-height merged rows with gaps', true, true, false, 0, true, true],
    ])('renders only visible text for %s', (_name, rows, merged, hidden, start = 1, partiallyVisible = false, withGaps = false, projected = false) => {
        const environment = setupRenderTestEnv();
        const univer = new Univer({ locale: LocaleType.EN_US });
        const dimension = hidden ? { hd: BooleanNumber.TRUE } : rows ? { h: 0 } : { w: 0 };
        const dimensions = partiallyVisible ? { [start]: dimension } : { [start]: dimension, [start + 1]: dimension };
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'hidden-cell-text',
            sheetOrder: ['sheet'],
            sheets: {
                sheet: {
                    id: 'sheet',
                    rowCount: 5,
                    columnCount: 5,
                    rowData: rows && !projected ? dimensions : {},
                    columnData: rows ? {} : dimensions,
                    mergeData: merged ? [{ startRow: start, endRow: start + 1, startColumn: start, endColumn: start + 1 }] : [],
                    cellData: {
                        [start]: { [start]: { v: 'cell text', s: { tb: WrapStrategy.CLIP } } },
                        3: { 3: { v: 'visible text' } },
                    },
                },
            },
        });
        const worksheet = workbook.getActiveSheet()!;
        if (projected) {
            worksheet.__interceptViewModel((viewModel) => viewModel.registerRowFilteredInterceptor({
                getRowFiltered: (row) => row === start || row === start + 1,
            }));
            expect(worksheet.getRowHeight(start)).toBe(0);
        }
        const testInjector = univer.__getInjector();
        testInjector.add([SpreadsheetSkeleton, {
            useFactory: function createSkeleton() {
                return testInjector.createInstance(SpreadsheetSkeleton, worksheet, workbook.getStyles());
            },
        }]);
        const skeleton = testInjector.get(SpreadsheetSkeleton);
        if (projected) {
            skeleton.setProjection({ isRowFiltered: () => false, getCell: () => undefined });
        }
        const context = document.createElement('canvas').getContext('2d')!;
        const fillText = vi.spyOn(context, 'fillText');
        try {
            if (withGaps) {
                skeleton.setGapConfig({
                    rowGaps: { [start + 1]: { size: 8 } },
                    colGaps: { [start + 1]: { size: 8 } },
                });
            }
            skeleton.calculate();
            for (const index of [start, 3]) {
                const cell = worksheet.getCellRaw(index, index)!;
                skeleton._setFontStylesCache(index, index, cell, worksheet.getComposedCellStyleByCellData(index, index, cell));
            }
            injector.get(Font).draw(injector.createChild([[UniverRenderingContext2D, { useFactory: function createTestInstance() {
                return injector.createInstance(UniverRenderingContext2D, context);
            } }]]).get(UniverRenderingContext2D), { scaleX: 1, scaleY: 1 }, skeleton, [], {
                viewRanges: [{ startRow: 0, endRow: 4, startColumn: 0, endColumn: 4 }],
                viewportKey: 'viewMain',
            });

            expect(fillText.mock.calls.map(([text]) => text).sort()).toEqual(partiallyVisible || projected ? ['cell text', 'visible text'] : ['visible text']);
        } finally {
            skeleton.dispose();
            univer.dispose();
            environment.restore();
        }
    });

    it('covers fallback image draw branches', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

        font._imageFallback = { complete: false, naturalWidth: 0 };
        font._drawFallbackImage(ctx, 0, 0, 10, 10);
        expect(ctx.drawImage).not.toHaveBeenCalled();

        font._imageFallback = { complete: true, naturalWidth: 12 };
        ctx.drawImage.mockImplementationOnce(() => {
            throw new Error('draw fail');
        });
        font._drawFallbackImage(ctx, 1, 2, 3, 4);
        font._drawFallbackImage(ctx, 2, 3, 4, 5);
        expect(ctx.drawImage).toHaveBeenCalledTimes(2);
        expect(errorSpy).toHaveBeenCalled();
    });

    it('covers clip bounds for overflow/offset align branches', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const clipOverflowSpy = vi.spyOn(font, '_clipRectangleForOverflow').mockImplementation(() => undefined);
        const skeleton = createSpreadsheetSkeleton();

        const renderFontContext = {
            ctx,
            scale: 1,
            overflowRectangle: { startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 },
            fontCache: createFontCache({
                horizontalAlign: HorizontalAlign.LEFT,
                cellData: { v: 'A', t: CellValueType.STRING, fontRenderExtension: {} },
            }),
            startX: 0,
            startY: 0,
            endX: 40,
            endY: 20,
            spreadsheetSkeleton: skeleton,
        } as any;

        font._clipByRenderBounds(renderFontContext, 0, 1);
        expect(ctx.rectByPrecision).toHaveBeenCalled();

        renderFontContext.overflowRectangle = { startRow: 0, endRow: 1, startColumn: 0, endColumn: 2 };
        renderFontContext.fontCache = createFontCache({
            horizontalAlign: HorizontalAlign.UNSPECIFIED,
            centerAngle: VERTICAL_ROTATE_ANGLE,
            vertexAngle: VERTICAL_ROTATE_ANGLE,
            cellData: { v: 'B', t: CellValueType.STRING, fontRenderExtension: {} },
        });
        font._clipByRenderBounds(renderFontContext, 0, 1);
        expect(clipOverflowSpy).toHaveBeenCalledWith(
            renderFontContext,
            0,
            1,
            0,
            2,
            1,
            skeleton.rowHeightAccumulation,
            skeleton.columnWidthAccumulation,
            0
        );

        renderFontContext.fontCache = createFontCache({
            horizontalAlign: HorizontalAlign.UNSPECIFIED,
            centerAngle: 0,
            vertexAngle: 30,
            cellData: { v: 'C', t: CellValueType.STRING, fontRenderExtension: {} },
        });
        font._clipByRenderBounds(renderFontContext, 1, 1);
        expect(clipOverflowSpy).toHaveBeenCalledWith(
            renderFontContext,
            0,
            1,
            0,
            1,
            1,
            skeleton.rowHeightAccumulation,
            skeleton.columnWidthAccumulation,
            0
        );

        renderFontContext.fontCache = createFontCache({
            horizontalAlign: HorizontalAlign.LEFT,
            cellData: { v: 'D', t: CellValueType.STRING, fontRenderExtension: { leftOffset: 2, rightOffset: 1 } },
        });
        font._clipByRenderBounds(renderFontContext, 0, 1);
        expect(renderFontContext.startX).toBe(2);
        expect(renderFontContext.endX).toBe(39);
    });

    it('covers text render alignment and wrap branches', () => {
        const drawWithSpy = vi.spyOn(Text as any, 'drawWith').mockImplementation((..._args: any[]) => undefined);
        const drawPlainSpy = vi.spyOn(Text as any, 'drawPlainWith').mockImplementation((..._args: any[]) => undefined);
        const font = injector.get(Font) as any;
        const ctx = createCtx();

        const renderFontCtx = {
            startX: 0,
            startY: 0,
            endX: 100,
            endY: 20,
            spreadsheetSkeleton: { textLineGap: 4 },
            fontCache: createFontCache({
                horizontalAlign: HorizontalAlign.UNSPECIFIED,
                verticalAlign: VerticalAlign.MIDDLE,
                wrapStrategy: WrapStrategy.WRAP,
                vertexAngle: 0,
                cellData: { v: 123, t: CellValueType.NUMBER },
            }),
        } as any;
        font._renderText(ctx, renderFontCtx);
        expect(drawWithSpy).toHaveBeenLastCalledWith(
            ctx,
            expect.objectContaining({
                hAlign: HorizontalAlign.RIGHT,
                warp: true,
                lineGap: 4,
            })
        );

        renderFontCtx.fontCache = createFontCache({
            horizontalAlign: HorizontalAlign.UNSPECIFIED,
            wrapStrategy: WrapStrategy.OVERFLOW,
            cellData: { v: true, t: CellValueType.BOOLEAN },
        });
        font._renderText(ctx, renderFontCtx);
        expect(drawPlainSpy).toHaveBeenLastCalledWith(
            ctx,
            expect.objectContaining({
                hAlign: HorizontalAlign.CENTER,
                text: 'TRUE',
                warp: false,
            })
        );

        renderFontCtx.fontCache = createFontCache({
            horizontalAlign: HorizontalAlign.UNSPECIFIED,
            resolvedHorizontalAlign: HorizontalAlign.LEFT,
            displayText: 'cached text',
            wrapStrategy: WrapStrategy.OVERFLOW,
            cellData: { v: 123, t: CellValueType.NUMBER },
        });
        font._renderText(ctx, renderFontCtx);
        expect(drawPlainSpy).toHaveBeenLastCalledWith(
            ctx,
            expect.objectContaining({
                hAlign: HorizontalAlign.LEFT,
                text: 'cached text',
                warp: false,
            })
        );

        const before = drawWithSpy.mock.calls.length;
        const beforePlain = drawPlainSpy.mock.calls.length;
        renderFontCtx.fontCache = createFontCache({
            cellData: { v: null, t: CellValueType.STRING },
        });
        font._renderText(ctx, renderFontCtx);
        expect(drawWithSpy.mock.calls.length).toBe(before);
        expect(drawPlainSpy.mock.calls.length).toBe(beforePlain);
    });

    it('covers documents render branches and missing documents error', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const overflow = new ObjectMatrix<any>();
        const spreadsheetSkeleton = createSpreadsheetSkeleton();
        overflow.setValue(0, 0, {
            startRow: 0,
            endRow: 1,
            startColumn: 0,
            endColumn: 1,
        });

        const documentDataModel = {
            updateDocumentDataPageSize: vi.fn(),
            getBody: vi.fn(() => ({ paragraphs: [{}] })),
            getSnapshot: vi.fn(() => ({
                documentStyle: {
                    marginLeft: 1,
                    marginRight: 2,
                },
            })),
        };
        const documentSkeleton = {
            getViewModel: vi.fn(() => ({
                getDataModel: vi.fn(() => documentDataModel),
            })),
            calculate: vi.fn(),
            makeDirty: vi.fn(),
            getSkeletonData: vi.fn(() => ({
                pages: [{
                    width: 30,
                    height: 12,
                    sections: [{
                        columns: [{
                            width: 30,
                            spaceWidth: 0,
                            lines: [{ lineHeight: 10 }],
                        }],
                    }],
                }],
            })),
        };

        const documents = {
            resize: vi.fn(),
            changeSkeleton: vi.fn(() => documents),
            render: vi.fn(),
        };
        font.parent = {
            getDocuments: vi.fn(() => documents),
        };

        const renderFontCtx = {
            fontCache: createFontCache({
                documentSkeleton,
                wrapStrategy: WrapStrategy.WRAP,
                vertexAngle: 0,
            }),
            startX: 0,
            startY: 0,
            endX: 40,
            endY: 20,
            spreadsheetSkeleton,
        } as any;

        font._renderDocuments(ctx, 0, 0, renderFontCtx, overflow);
        expect(documentDataModel.updateDocumentDataPageSize).toHaveBeenCalled();
        expect(documentSkeleton.calculate).toHaveBeenCalled();
        expect(documents.resize).toHaveBeenCalledWith(40, 20);
        expect(documents.changeSkeleton).toHaveBeenCalledWith(documentSkeleton);
        expect(documents.render).toHaveBeenCalled();

        font.parent = { getDocuments: vi.fn(() => null) };
        expect(() => font._renderDocuments(ctx, 0, 0, renderFontCtx, overflow)).toThrow('documents is null');
    });

    it('uses the natural content width for a non-wrapped document without cell overflow', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const overflow = new ObjectMatrix<any>();
        const spreadsheetSkeleton = createSpreadsheetSkeleton();
        const documentDataModel = {
            updateDocumentDataPageSize: vi.fn(),
            getBody: vi.fn(() => ({ paragraphs: [{}, {}] })),
            getSnapshot: vi.fn(() => ({
                documentStyle: {
                    marginLeft: 1,
                    marginRight: 2,
                },
            })),
        };
        const documentSkeleton = {
            getViewModel: vi.fn(() => ({
                getDataModel: vi.fn(() => documentDataModel),
            })),
            calculate: vi.fn(),
            makeDirty: vi.fn(),
            getSkeletonData: vi.fn(() => ({
                pages: [{
                    width: 30,
                    height: 12,
                    sections: [{
                        columns: [{
                            width: 30,
                            spaceWidth: 0,
                            lines: [{ lineHeight: 10 }],
                        }],
                    }],
                }],
            })),
        };
        const documents = {
            resize: vi.fn(),
            changeSkeleton: vi.fn(() => documents),
            render: vi.fn(),
        };
        font.parent = {
            getDocuments: vi.fn(() => documents),
        };

        font._renderDocuments(ctx, 0, 0, {
            fontCache: createFontCache({
                documentSkeleton,
                wrapStrategy: WrapStrategy.OVERFLOW,
                vertexAngle: 0,
            }),
            startX: 0,
            startY: 0,
            endX: 40,
            endY: 20,
            spreadsheetSkeleton,
        }, overflow);

        expect(documentDataModel.updateDocumentDataPageSize).toHaveBeenNthCalledWith(1, Number.POSITIVE_INFINITY);
        expect(documentDataModel.updateDocumentDataPageSize).toHaveBeenNthCalledWith(2, 33);
        expect(documentSkeleton.calculate).toHaveBeenCalledOnce();

        documentDataModel.updateDocumentDataPageSize.mockClear();
        documentDataModel.getBody.mockReturnValue({ paragraphs: [{}] });
        documentSkeleton.calculate.mockClear();

        font._renderDocuments(ctx, 0, 0, {
            fontCache: createFontCache({
                documentSkeleton,
                wrapStrategy: WrapStrategy.OVERFLOW,
                vertexAngle: 0,
            }),
            startX: 0,
            startY: 0,
            endX: 40,
            endY: 20,
            spreadsheetSkeleton,
        }, overflow);

        expect(documentDataModel.updateDocumentDataPageSize).toHaveBeenCalledOnce();
        expect(documentDataModel.updateDocumentDataPageSize).toHaveBeenCalledWith(Number.POSITIVE_INFINITY);
        expect(documentSkeleton.calculate).not.toHaveBeenCalled();

        documentDataModel.updateDocumentDataPageSize.mockClear();
        documentDataModel.getBody.mockReturnValue({ paragraphs: [{}, {}] });

        font._renderDocuments(ctx, 0, 0, {
            fontCache: createFontCache({
                documentSkeleton,
                wrapStrategy: WrapStrategy.WRAP,
                vertexAngle: 45,
            }),
            startX: 0,
            startY: 0,
            endX: 40,
            endY: 20,
            spreadsheetSkeleton,
        }, overflow);

        expect(documentDataModel.updateDocumentDataPageSize).toHaveBeenCalledOnce();
        expect(documentDataModel.updateDocumentDataPageSize).toHaveBeenCalledWith(Number.POSITIVE_INFINITY);
        expect(documentSkeleton.calculate).not.toHaveBeenCalled();
    });

    it.each([HorizontalAlign.JUSTIFIED, HorizontalAlign.DISTRIBUTED])(
        'keeps the cell width while rendering full-width alignment %s',
        (horizontalAlign) => {
            const font = injector.get(Font) as any;
            const ctx = createCtx();
            const overflow = new ObjectMatrix<any>();
            const spreadsheetSkeleton = createSpreadsheetSkeleton();
            const documentDataModel = {
                updateDocumentDataPageSize: vi.fn(),
                getBody: vi.fn(() => ({ paragraphs: [{}] })),
                getSnapshot: vi.fn(() => ({ documentStyle: {} })),
            };
            const documentSkeleton = {
                getViewModel: vi.fn(() => ({
                    getDataModel: vi.fn(() => documentDataModel),
                })),
                calculate: vi.fn(),
                makeDirty: vi.fn(),
            };
            const documents = {
                resize: vi.fn(),
                changeSkeleton: vi.fn(() => documents),
                render: vi.fn(),
            };
            font.parent = {
                getDocuments: vi.fn(() => documents),
            };

            font._renderDocuments(ctx, 0, 0, {
                fontCache: createFontCache({
                    documentSkeleton,
                    horizontalAlign,
                    wrapStrategy: WrapStrategy.OVERFLOW,
                    vertexAngle: 0,
                }),
                startX: 10,
                startY: 0,
                endX: 110,
                endY: 20,
                spreadsheetSkeleton,
            }, overflow);

            expect(documentDataModel.updateDocumentDataPageSize).toHaveBeenCalledOnce();
            expect(documentDataModel.updateDocumentDataPageSize).toHaveBeenCalledWith(100);
            expect(documentSkeleton.calculate).toHaveBeenCalledOnce();
        }
    );

    it('covers image rendering fallback branches', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const fallbackSpy = vi.spyOn(font, '_drawFallbackImage').mockImplementation(() => undefined);

        const errorImage = { complete: true, getAttribute: vi.fn(() => 'true') };
        const throwImage = { complete: true, marker: 'throw', getAttribute: vi.fn(() => 'false') };
        const pendingImage = { complete: false, getAttribute: vi.fn(() => 'false') };
        ctx.drawImage.mockImplementation((image: any) => {
            if (image.marker === 'throw') {
                throw new Error('image draw error');
            }
        });

        const fontCache = createFontCache({
            verticalAlign: VerticalAlign.MIDDLE,
            horizontalAlign: HorizontalAlign.CENTER,
            imageCacheMap: {
                getImage: vi.fn((_type: any, src: string) => {
                    if (src === 'err') return errorImage;
                    if (src === 'throw') return throwImage;
                    return pendingImage;
                }),
            },
            documentSkeleton: {
                getViewModel: vi.fn(() => ({
                    getDataModel: vi.fn(() => ({
                        getDrawings: vi.fn(() => ({
                            d1: { imageSourceType: 'url', source: 'err' },
                            d2: { imageSourceType: 'url', source: 'throw' },
                            d3: { imageSourceType: 'url', source: 'pending' },
                        })),
                    })),
                })),
                getSkeletonData: vi.fn(() => ({
                    pages: [{
                        width: 20,
                        height: 10,
                        skeDrawings: [
                            { drawingId: 'd1', aLeft: 1, aTop: 1, width: 6, height: 4, angle: 0 },
                            { drawingId: 'd2', aLeft: 2, aTop: 2, width: 6, height: 4, angle: 15 },
                            { drawingId: 'd3', aLeft: 3, aTop: 3, width: 6, height: 4, angle: 0 },
                        ],
                    }],
                })),
            },
        });

        font._renderImages(ctx, fontCache, 0, 0, 40, 20);
        expect(fallbackSpy).toHaveBeenCalledTimes(2);
        expect(ctx.rotate).toHaveBeenCalled();
    });

    it('renders cell images from cell alignment, independent of document layout offsets', () => {
        const font = injector.get(Font) as any;
        const image = { complete: true, getAttribute: vi.fn(() => 'false') };

        const createImageFontCache = (aLeft: number, wrapStrategy: WrapStrategy) => createFontCache({
            verticalAlign: VerticalAlign.MIDDLE,
            horizontalAlign: HorizontalAlign.CENTER,
            wrapStrategy,
            imageCacheMap: {
                getImage: vi.fn(() => image),
            },
            documentSkeleton: {
                getViewModel: vi.fn(() => ({
                    getDataModel: vi.fn(() => ({
                        getDrawings: vi.fn(() => ({
                            d1: {
                                imageSourceType: 'url',
                                source: 'ok',
                                docTransform: {
                                    size: { width: 10, height: 6 },
                                    angle: 0,
                                },
                            },
                        })),
                    })),
                })),
                getSkeletonData: vi.fn(() => ({
                    pages: [{
                        width: 40,
                        height: 20,
                        skeDrawings: [
                            { drawingId: 'd1', aLeft, aTop: 4, width: 10, height: 6, angle: 0 },
                        ],
                    }],
                })),
            },
        });

        const overflowCtx = createCtx();
        const wrapCtx = createCtx();

        font._renderImages(overflowCtx, createImageFontCache(0, WrapStrategy.OVERFLOW), 0, 0, 40, 20);
        font._renderImages(wrapCtx, createImageFontCache(12, WrapStrategy.WRAP), 0, 0, 40, 20);

        expect(overflowCtx.translate).toHaveBeenCalledWith(20, 10);
        expect(wrapCtx.translate).toHaveBeenCalledWith(20, 10);
    });

    it('renders cell images inside the cell padding box', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const image = { complete: true, getAttribute: vi.fn(() => 'false') };
        const fontCache = createFontCache({
            verticalAlign: VerticalAlign.TOP,
            horizontalAlign: HorizontalAlign.RIGHT,
            style: {
                pd: { l: 2, r: 8, t: 3, b: 5 },
            },
            imageCacheMap: {
                getImage: vi.fn(() => image),
            },
            documentSkeleton: {
                getViewModel: vi.fn(() => ({
                    getDataModel: vi.fn(() => ({
                        getDrawings: vi.fn(() => ({
                            d1: {
                                imageSourceType: 'url',
                                source: 'ok',
                                docTransform: {
                                    size: { width: 10, height: 6 },
                                    angle: 0,
                                },
                            },
                        })),
                    })),
                })),
                getSkeletonData: vi.fn(() => ({
                    pages: [{
                        skeDrawings: [
                            { drawingId: 'd1', aLeft: 0, aTop: 0, width: 10, height: 6, angle: 0 },
                        ],
                    }],
                })),
            },
        });

        font._renderImages(ctx, fontCache, 0, 0, 40, 20);

        expect(ctx.translate).toHaveBeenCalledWith(27, 6);
    });

    it('covers draw and render-each-cell early/normal branches', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const spreadsheetSkeleton = createSpreadsheetSkeleton();
        const fontMatrix = new ObjectMatrix<any>();
        fontMatrix.setValue(0, 0, createFontCache({
            cellData: { v: 'text', t: CellValueType.STRING, fontRenderExtension: {} },
        }));
        fontMatrix.setValue(1, 1, createFontCache({
            documentSkeleton: {
                getViewModel: vi.fn(() => ({
                    getDataModel: vi.fn(() => ({
                        getDrawingsOrder: vi.fn(() => ['d1']),
                    })),
                })),
            },
            cellData: { v: 'doc', t: CellValueType.STRING, fontRenderExtension: {} },
        }));
        spreadsheetSkeleton.stylesCache = { fontMatrix };
        spreadsheetSkeleton.columnTotalWidth = 120;
        spreadsheetSkeleton.rowTotalHeight = 60;
        spreadsheetSkeleton.getCell = vi.fn((row: number, col: number) => {
            if (row === 2 && col === 2) {
                return { v: 'skip', fontRenderExtension: { isSkip: true } };
            }
            return { v: 'ok' };
        });
        spreadsheetSkeleton.worksheet.getMergedCellRange = vi.fn(() => [{
            startRow: 1,
            endRow: 1,
            startColumn: 1,
            endColumn: 1,
        }]);
        spreadsheetSkeleton.worksheet.getSpanModel = vi.fn(() => ({
            getMergeDataIndex: vi.fn((_row: number, _col: number) => 100),
        }));

        const renderTextSpy = vi.spyOn(font, '_renderText').mockImplementation(() => undefined);
        const renderDocSpy = vi.spyOn(font, '_renderDocuments').mockImplementation(() => undefined);
        const renderImageSpy = vi.spyOn(font, '_renderImages').mockImplementation(() => undefined);

        const renderFontCtx = {
            ctx,
            scale: 1,
            columnTotalWidth: 120,
            rowTotalHeight: 60,
            viewRanges: [{ startRow: 0, endRow: 2, startColumn: 0, endColumn: 2 }],
            checkOutOfViewBound: true,
            diffRanges: [],
            spreadsheetSkeleton,
            cellInfo: createCellInfo(),
        } as any;

        const mergedSkip = font._renderFontEachCell(
            {
                ...renderFontCtx,
                cellInfo: createCellInfo({ isMerged: true, isMergedMainCell: false }),
            },
            0,
            0,
            fontMatrix
        );
        expect(mergedSkip).toBe(true);

        const hiddenSkeleton = createSpreadsheetSkeleton();
        hiddenSkeleton.getRowVisible = vi.fn(() => false);
        const hiddenResult = font._renderFontEachCell(
            {
                ...renderFontCtx,
                spreadsheetSkeleton: hiddenSkeleton,
                cellInfo: createCellInfo(),
            },
            0,
            0,
            fontMatrix
        );
        expect(hiddenResult).toBe(true);

        const skipResult = font._renderFontEachCell(
            {
                ...renderFontCtx,
                cellInfo: createCellInfo(),
            },
            2,
            2,
            fontMatrix
        );
        expect(skipResult).toBe(true);

        const normalResult = font._renderFontEachCell(
            {
                ...renderFontCtx,
                cellInfo: createCellInfo(),
            },
            0,
            0,
            fontMatrix
        );
        expect(normalResult).toBe(false);
        expect(renderTextSpy).toHaveBeenCalled();

        const documentResult = font._renderFontEachCell(
            {
                ...renderFontCtx,
                cellInfo: createCellInfo(),
            },
            1,
            1,
            fontMatrix
        );
        expect(documentResult).toBe(false);
        expect(renderDocSpy).toHaveBeenCalled();
        expect(renderImageSpy).toHaveBeenCalled();

        font.draw(ctx, { scaleX: 1, scaleY: 1 } as any, spreadsheetSkeleton, [], {
            viewRanges: [{ startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 }],
            checkOutOfViewBound: true,
            viewportKey: 'viewMain',
        } as any);
        expect(ctx.save).toHaveBeenCalled();
        expect(ctx.restore).toHaveBeenCalled();
    });

    it('does not read live cell data for plain cached font cells', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const spreadsheetSkeleton = createSpreadsheetSkeleton();
        const fontMatrix = new ObjectMatrix<any>();
        fontMatrix.setValue(0, 0, createFontCache({
            cellData: { v: 'text', t: CellValueType.STRING },
        }));
        const getCellSpy = vi.spyOn(spreadsheetSkeleton, 'getCell');
        vi.spyOn(font, '_renderText').mockImplementation(() => undefined);

        const result = font._renderFontEachCell({
            ctx,
            scale: 1,
            columnTotalWidth: 120,
            rowTotalHeight: 60,
            viewRanges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
            checkOutOfViewBound: true,
            diffRanges: [],
            spreadsheetSkeleton,
            cellInfo: createCellInfo(),
        } as any, 0, 0, fontMatrix);

        expect(result).toBe(false);
        expect(getCellSpy).not.toHaveBeenCalled();
    });

    it('draws fitting plain text without clipping', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const spreadsheetSkeleton = createSpreadsheetSkeleton();
        const fontMatrix = new ObjectMatrix<any>();
        fontMatrix.setValue(0, 0, createFontCache({
            cellData: { v: 123, t: CellValueType.NUMBER },
            displayText: 'cached fit',
            resolvedHorizontalAlign: HorizontalAlign.LEFT,
            textFitsCurrentCell: true,
        }));
        const drawPlainSpy = vi.spyOn(Text, 'drawPlainWith').mockImplementation(() => 10);
        const clipSpy = vi.spyOn(font, '_clipByRenderBounds').mockImplementation(() => undefined);
        const renderTextSpy = vi.spyOn(font, '_renderText').mockImplementation(() => undefined);

        const result = font._renderFontEachCell({
            ctx,
            scale: 1,
            columnTotalWidth: 120,
            rowTotalHeight: 60,
            viewRanges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
            checkOutOfViewBound: true,
            diffRanges: [],
            spreadsheetSkeleton,
            cellInfo: createCellInfo(),
        } as any, 0, 0, fontMatrix);

        expect(result).toBe(false);
        expect(drawPlainSpy).toHaveBeenCalledOnce();
        expect(drawPlainSpy).toHaveBeenCalledWith(
            ctx,
            expect.objectContaining({
                text: 'cached fit',
                hAlign: HorizontalAlign.LEFT,
            })
        );
        expect(clipSpy).not.toHaveBeenCalled();
        expect(renderTextSpy).not.toHaveBeenCalled();
        expect(ctx.save).not.toHaveBeenCalled();
    });

    it('checks live cell data for cached font render extensions', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const spreadsheetSkeleton = createSpreadsheetSkeleton();
        const fontMatrix = new ObjectMatrix<any>();
        fontMatrix.setValue(0, 0, createFontCache({
            cellData: { v: 'text', t: CellValueType.STRING, fontRenderExtension: {} },
        }));
        vi.spyOn(spreadsheetSkeleton, 'getCell').mockReturnValue({
            v: 'text',
            t: CellValueType.STRING,
            fontRenderExtension: { isSkip: true },
        } as any);
        const renderTextSpy = vi.spyOn(font, '_renderText').mockImplementation(() => undefined);

        const result = font._renderFontEachCell({
            ctx,
            scale: 1,
            columnTotalWidth: 120,
            rowTotalHeight: 60,
            viewRanges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
            checkOutOfViewBound: true,
            diffRanges: [],
            spreadsheetSkeleton,
            cellInfo: createCellInfo(),
        } as any, 0, 0, fontMatrix);

        expect(result).toBe(true);
        expect(renderTextSpy).not.toHaveBeenCalled();
    });

    it('skips coordinate calculation for cells without font cache', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const spreadsheetSkeleton = createSpreadsheetSkeleton();
        const fontMatrix = new ObjectMatrix<any>();
        fontMatrix.setValue(0, 0, createFontCache());
        spreadsheetSkeleton.stylesCache = { fontMatrix };
        spreadsheetSkeleton.columnTotalWidth = 120;
        spreadsheetSkeleton.rowTotalHeight = 60;
        const renderCellSpy = vi.spyOn(font, '_renderFontEachCell').mockReturnValue(true);

        font.draw(ctx, { scaleX: 1, scaleY: 1 } as any, spreadsheetSkeleton, [], {
            viewRanges: [{ startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 }],
            checkOutOfViewBound: true,
            viewportKey: 'viewMain',
        } as any);

        expect(spreadsheetSkeleton.getCellWithCoordByIndex).toHaveBeenCalledOnce();
        expect(spreadsheetSkeleton.getCellWithCoordByIndex).toHaveBeenCalledWith(0, 0, false);
        expect(renderCellSpy).toHaveBeenCalledOnce();
    });

    it.each([undefined, 0, 19])('preserves native overflow glyph output for damage clip %s', (clipTop) => {
        const environment = setupRenderTestEnv();
        const univer = new Univer({ locale: LocaleType.EN_US });
        const testInjector = univer.__getInjector();
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'native-overflow-text',
            sheetOrder: ['sheet'],
            sheets: {
                sheet: {
                    id: 'sheet',
                    rowCount: 3,
                    columnCount: 3,
                    defaultRowHeight: 20,
                    defaultColumnWidth: 40,
                    rowHeader: { width: 46, hidden: BooleanNumber.TRUE },
                    columnHeader: { height: 20, hidden: BooleanNumber.TRUE },
                    cellData: { 0: { 0: { v: 'overflow text beyond the cell'.repeat(4), s: { tb: WrapStrategy.OVERFLOW } } } },
                },
            },
        });
        testInjector.add([Font]);
        testInjector.add([SpreadsheetSkeleton, {
            useFactory: function createSkeleton() {
                return testInjector.createInstance(SpreadsheetSkeleton, workbook.getActiveSheet()!, workbook.getStyles());
            },
        }]);
        testInjector.add([UniverRenderingContext2D, {
            useFactory: function createContext() {
                return testInjector.createInstance(UniverRenderingContext2D, document.createElement('canvas').getContext('2d')!);
            },
        }]);
        const font = testInjector.get(Font);
        const ctx = testInjector.get(UniverRenderingContext2D);
        const skeleton = testInjector.get(SpreadsheetSkeleton);
        const range = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 };
        const clip = clipTop === undefined ? undefined : { left: 0, top: clipTop, right: 120, bottom: 60 };
        const text = [vi.spyOn(ctx._context, 'fillText')];
        const getContext = vi.isMockFunction(HTMLCanvasElement.prototype.getContext)
            ? vi.mocked(HTMLCanvasElement.prototype.getContext).getMockImplementation()!
            : HTMLCanvasElement.prototype.getContext;
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, ...args) {
            const native = Reflect.apply(getContext, this, args);
            if (native && 'fillText' in native) {
                text.push(vi.spyOn(native, 'fillText'));
            }
            return native;
        });
        try {
            skeleton.calculate();
            const worksheet = workbook.getActiveSheet()!;
            const cell = worksheet.getCellRaw(0, 0)!;
            skeleton._setFontStylesCache(0, 0, cell, worksheet.getComposedCellStyle(0, 0));
            expect(skeleton.stylesCache.fontMatrix.getValue(0, 0)?.textFitsCurrentCell).toBe(false);
            font.draw(ctx, { scaleX: 1, scaleY: 1 }, skeleton, [range], {
                viewRanges: [range],
                viewportKey: 'viewMain',
                textClipBound: clip,
            });
            expect(text.flatMap((paint) => paint.mock.calls)).toContainEqual([
                'overflow text beyond the cell'.repeat(4),
                expect.any(Number),
                expect.any(Number),
            ]);
        } finally {
            univer.dispose();
            environment.restore();
        }
    });

    it('skips font work for rows that are too short to display text on screen', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const spreadsheetSkeleton = createSpreadsheetSkeleton();
        const fontMatrix = new ObjectMatrix<any>();
        const compressedRowCount = 228;
        for (let row = 0; row <= compressedRowCount; row++) {
            fontMatrix.setValue(row, 0, createFontCache());
        }
        spreadsheetSkeleton.stylesCache = { fontMatrix };
        spreadsheetSkeleton.rowHeightAccumulation = Array.from(
            { length: compressedRowCount + 1 },
            (_, row) => row < compressedRowCount ? (row + 1) * 2 : compressedRowCount * 2 + 20
        );
        spreadsheetSkeleton.getRowCount = vi.fn(() => compressedRowCount + 1);
        spreadsheetSkeleton.columnTotalWidth = 120;
        spreadsheetSkeleton.rowTotalHeight = compressedRowCount * 2 + 20;
        const renderCellSpy = vi.spyOn(font, '_renderFontEachCell').mockReturnValue(true);

        font.draw(ctx, { scaleX: 1, scaleY: 1 } as any, spreadsheetSkeleton, [], {
            viewRanges: [{ startRow: 0, endRow: compressedRowCount, startColumn: 0, endColumn: 0 }],
            checkOutOfViewBound: true,
            viewportKey: 'viewMain',
        } as any);

        expect(renderCellSpy).toHaveBeenCalledOnce();
        expect(renderCellSpy).toHaveBeenCalledWith(expect.anything(), compressedRowCount, 0, fontMatrix, expect.anything());

        renderCellSpy.mockClear();
        font.draw(ctx, { scaleX: 1, scaleY: 2 } as any, spreadsheetSkeleton, [], {
            viewRanges: [{ startRow: 0, endRow: compressedRowCount, startColumn: 0, endColumn: 0 }],
            checkOutOfViewBound: true,
            viewportKey: 'viewMain',
        } as any);

        expect(renderCellSpy).toHaveBeenCalledTimes(compressedRowCount + 1);
    });

    it('skips merge lookup work when the sheet has no merged cells', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const spreadsheetSkeleton = createSpreadsheetSkeleton();
        const fontMatrix = new ObjectMatrix<any>();
        fontMatrix.setValue(0, 0, createFontCache());
        spreadsheetSkeleton.stylesCache = { fontMatrix };
        spreadsheetSkeleton.columnTotalWidth = 120;
        spreadsheetSkeleton.rowTotalHeight = 60;
        const getSpanModelSpy = vi.spyOn(spreadsheetSkeleton.worksheet, 'getSpanModel');
        const getMergedCellRangeSpy = vi.spyOn(spreadsheetSkeleton.worksheet, 'getMergedCellRange');
        const renderCellSpy = vi.spyOn(font, '_renderFontEachCell').mockReturnValue(true);

        font.draw(ctx, { scaleX: 1, scaleY: 1 } as any, spreadsheetSkeleton, [], {
            viewRanges: [{ startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 }],
            checkOutOfViewBound: true,
            viewportKey: 'viewMain',
        } as any);

        expect(getSpanModelSpy).not.toHaveBeenCalled();
        expect(getMergedCellRangeSpy).not.toHaveBeenCalled();
        expect(renderCellSpy).toHaveBeenCalledOnce();
    });

    it('does not mutate shared view ranges when expanding text overflow bounds', () => {
        const font = injector.get(Font) as any;
        const ctx = createCtx();
        const spreadsheetSkeleton = createSpreadsheetSkeleton();
        const fontMatrix = new ObjectMatrix<any>();
        fontMatrix.setValue(0, 0, createFontCache());
        spreadsheetSkeleton.stylesCache = { fontMatrix };
        spreadsheetSkeleton.columnTotalWidth = 120;
        spreadsheetSkeleton.rowTotalHeight = 60;
        vi.spyOn(font, '_renderFontEachCell').mockReturnValue(true);

        const viewRanges = [{ startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 }];

        font.draw(ctx, { scaleX: 1, scaleY: 1 } as any, spreadsheetSkeleton, [], {
            viewRanges,
            checkOutOfViewBound: true,
            viewportKey: 'viewMain',
        } as any);

        expect(viewRanges).toEqual([{ startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 }]);
    });
});

describe('rich text outside a frozen viewport', () => {
    it.each([
        { name: 'wrapped text outside the clip at 100%', hidden: false, nativeText: true },
        { name: 'native wrapped text at 67%', hidden: false, nativeText: true, zoom: 0.67 },
        { name: 'native wrapped text at 75%', hidden: false, nativeText: true, zoom: 0.75 },
        { name: 'native wrapped text at 80%', hidden: false, nativeText: true, zoom: 0.8 },
        { name: 'native wrapped text at 125%', hidden: false, nativeText: true, zoom: 1.25 },
        { name: 'native wrapped text at 200%', hidden: false, nativeText: true, zoom: 2 },
        { name: 'wrapped text clipped in frozen rows at 100%', hidden: false, nativeText: true, frozenRows: true },
        { name: 'unknown viewport bounds', hidden: true, unknownBound: true },
        { name: 'printing', hidden: true, printing: true },
        { name: 'overflowing text', hidden: true, style: { tb: WrapStrategy.OVERFLOW } },
        { name: 'rotated text', hidden: true, style: { tr: { a: 45, v: BooleanNumber.FALSE } } },
        { name: 'custom render bounds', hidden: true, customBounds: true },
        { name: 'pending drawing resources', hidden: true, drawings: true },
        { name: 'physical edge halo', hidden: true, edge: true },
        { name: 'merged anchor outside the viewport', hidden: false, merged: true },
    ])('preserves visible glyphs for $name', (test) => {
        const environment = setupRenderTestEnv();
        const rootInjector = new Injector([[Univer, {
            useFactory: function createUniver(container: Injector) {
                return container.createInstance(Univer, { locale: LocaleType.EN_US });
            },
            deps: [Injector],
        }]]);
        const univer = rootInjector.get(Univer);
        const container = univer.__getInjector();
        let targetColumn = 4;
        if (test.merged) {
            targetColumn = 6;
        } else if (test.edge) {
            targetColumn = 1;
        }
        const richCell = (glyph: string, style: IStyleData = {}): ICellData => ({
            p: {
                id: `rich-${glyph}`,
                documentStyle: {},
                ...(test.drawings && glyph === 'H' ? { drawingsOrder: ['pending-image'] } : {}),
                body: {
                    dataStream: `${glyph}\r\n`,
                    paragraphs: [{ startIndex: 1, paragraphId: `paragraph-${glyph}` }],
                    textRuns: [{ st: 0, ed: 1, ts: { bl: BooleanNumber.TRUE } }],
                },
            },
            s: { tb: WrapStrategy.WRAP, ...style },
        });
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'frozen-rich-text',
            sheetOrder: ['sheet'],
            sheets: {
                sheet: {
                    id: 'sheet',
                    rowCount: 4,
                    columnCount: 8,
                    defaultRowHeight: 40,
                    defaultColumnWidth: 40,
                    rowHeader: { width: 46 },
                    columnHeader: { height: 20 },
                    mergeData: test.merged ? [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 4 }] : [],
                    cellData: { 0: {
                        0: richCell('V'),
                        [targetColumn]: {
                            ...richCell('H', test.style),
                            ...(test.customBounds ? { fontRenderExtension: { rightOffset: -20 } } : {}),
                        },
                    } },
                },
            },
        });
        container.add([SpreadsheetSkeleton, {
            useFactory: function createSkeleton() {
                return container.createInstance(SpreadsheetSkeleton, workbook.getActiveSheet()!, workbook.getStyles());
            },
        }]);
        container.add([Spreadsheet, {
            useFactory: function createSpreadsheet() {
                return container.createInstance(Spreadsheet, 'frozen-rich-sheet', container.get(SpreadsheetSkeleton));
            },
        }]);
        container.add([Font, { useFactory: function getFont() {
            return container.get(Spreadsheet).fontExtension;
        } }]);
        container.add([CanvasRenderingContext2D, { useValue: document.createElement('canvas').getContext('2d')! }]);
        container.add([UniverRenderingContext2D, {
            useFactory: function createContext(resolver: Injector, native: CanvasRenderingContext2D) {
                return resolver.createInstance(UniverRenderingContext2D, native);
            },
            deps: [Injector, CanvasRenderingContext2D],
        }]);
        const fontsDescriptor = Object.getOwnPropertyDescriptor(document, 'fonts');
        try {
            const skeleton = container.get(SpreadsheetSkeleton);
            const font = container.get(Font);
            const ctx = container.get(UniverRenderingContext2D);
            const zoom = test.zoom ?? 1;
            ctx.canvas.width = 1000;
            ctx.canvas.height = 1000;
            ctx.scale(zoom, zoom);
            if (test.nativeText !== undefined) {
                const fonts = Object.assign(document.createElement('span'), { status: 'loaded' });
                Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
                ctx.canvas.dir = 'ltr';
                vi.spyOn(ctx._context, 'measureText').mockReturnValue({
                    width: 10,
                    actualBoundingBoxLeft: -3,
                    actualBoundingBoxRight: 10,
                    actualBoundingBoxAscent: 10,
                    actualBoundingBoxDescent: 0,
                } as TextMetrics);
            }
            if (test.printing) ctx.__mode = 'printing';
            skeleton.calculate();
            const worksheet = workbook.getActiveSheet()!;
            for (const column of [0, targetColumn]) {
                const cell = worksheet.getCellRaw(0, column)!;
                skeleton._setFontStylesCache(0, column, cell, worksheet.getComposedCellStyleByCellData(0, column, cell));
                expect(skeleton.stylesCache.fontMatrix.getValue(0, column)?.documentSkeleton).toBeTruthy();
            }
            const paints = [vi.spyOn(ctx._context, 'fillText')];
            const getContext = vi.isMockFunction(HTMLCanvasElement.prototype.getContext)
                ? vi.mocked(HTMLCanvasElement.prototype.getContext).getMockImplementation()!
                : HTMLCanvasElement.prototype.getContext;
            vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, ...args) {
                const native = Reflect.apply(getContext, this, args);
                if (native && 'fillText' in native) paints.push(vi.spyOn(native, 'fillText'));
                return native;
            });
            const cacheDraw = vi.spyOn(RenderPrimitiveCache.prototype, 'draw');
            const documentPaint = vi.spyOn(font.getDocuments()! as Documents, 'render');
            const viewColumn = test.merged ? 3 : 0;
            const viewportKey = test.frozenRows ? SHEET_VIEWPORT_KEY.VIEW_MAIN_TOP : SHEET_VIEWPORT_KEY.VIEW_MAIN_LEFT;
            font.draw(ctx, { scaleX: zoom, scaleY: zoom }, skeleton, [], {
                viewRanges: [{ startRow: 0, endRow: 0, startColumn: viewColumn, endColumn: viewColumn }],
                viewportKey,
                viewBound: test.unknownBound
                    ? undefined
                    : {
                        left: skeleton.rowHeaderWidthAndMarginLeft + viewColumn * 40,
                        right: skeleton.rowHeaderWidthAndMarginLeft + (viewColumn + 1) * 40 - (test.edge ? 1 : 0),
                        top: skeleton.columnHeaderHeightAndMarginTop,
                        bottom: skeleton.columnHeaderHeightAndMarginTop + 40,
                    },
            });
            const texts = paints.flatMap((paint) => paint.mock.calls.map(([text]) => text));
            expect(texts).toContain('V');
            expect(texts.includes('H')).toBe(test.hidden);
            const clips = documentPaint.mock.calls.flatMap(([, bounds]) => bounds?.glyphClipBound ? [bounds.glyphClipBound] : []);
            if (test.nativeText !== undefined) {
                expect(paints[0].mock.calls.some(([text]) => text === 'V')).toBe(test.nativeText);
                expect(clips.length).toBeGreaterThan(0);
                if (zoom === 1) expect(cacheDraw).not.toHaveBeenCalled();
            }
            for (const clip of clips) {
                expect(clip.top).toBeGreaterThanOrEqual(0);
                expect(clip.bottom).toBeLessThanOrEqual(40 * zoom);
            }
        } finally {
            rootInjector.dispose();
            vi.restoreAllMocks();
            if (fontsDescriptor) {
                Object.defineProperty(document, 'fonts', fontsDescriptor);
            } else {
                Reflect.deleteProperty(document, 'fonts');
            }
            environment.restore();
        }
    });
});

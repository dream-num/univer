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

import type { Nullable } from '@univerjs/core';
import type { Scene } from '@univerjs/engine-render';
import {
    DisposableCollection,
    DrawingTypeEnum,
    IImageIoService,
    ImageSourceType,
    SheetTypes,
    UniverInstanceType,
} from '@univerjs/core';
import { getDrawingShapeKeyByDrawingSearch, IDrawingManagerService } from '@univerjs/drawing';
import { DrawingImageClipService, DrawingRenderService, OleUIService } from '@univerjs/drawing-ui';
import { CanvasColorService, ICanvasColorService, Image, IRenderManagerService, Spreadsheet } from '@univerjs/engine-render';
import { SheetPrintingResourceCollector, SheetPrintInterceptorService, SheetSkeletonManagerService } from '@univerjs/sheets-ui';
import {
    ComponentManager,
    ContextMenuHostService,
    DesktopDialogService,
    DesktopGalleryService,
    DesktopMessageService,
    DesktopNotificationService,
    IContextMenuHostService,
    IDialogService,
    IGalleryService,
    IMessageService,
    INotificationService,
    IUIPartsService,
    UIPartsService,
} from '@univerjs/ui';
import { act, createElement, useEffect } from 'react';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createSheetsDrawingUiTestBed } from '../../__tests__/create-sheets-drawing-ui-test-bed';
import { SheetDrawingPrintingController } from '../sheet-drawing-printing.controller';

function installCanvasPlatformDouble(): void {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
        return new Proxy({ canvas: this }, { get: (target, key) => key in target ? target[key as keyof typeof target] : () => undefined }) as never;
    });
}

function createPrintingTestBed() {
    installCanvasPlatformDouble();
    const bed = createSheetsDrawingUiTestBed();
    bed.injector.add([SheetPrintInterceptorService]);
    bed.injector.add([IUIPartsService, { useClass: UIPartsService }]);
    bed.injector.add([IGalleryService, { useClass: DesktopGalleryService }]);
    bed.injector.add([DrawingImageClipService]);
    bed.injector.add([IMessageService, { useClass: DesktopMessageService }]);
    bed.injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
    bed.injector.add([IDialogService, { useClass: DesktopDialogService }]);
    bed.injector.add([INotificationService, { useClass: DesktopNotificationService }]);
    bed.injector.add([OleUIService]);
    bed.injector.add([DrawingRenderService]);
    bed.injector.add([ComponentManager]);
    bed.injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
    bed.injector.add([SheetDrawingPrintingController]);
    return bed;
}

function createGridPrintContext(bed: ReturnType<typeof createPrintingTestBed>, root = document.createElement('div')) {
    const renderManager = bed.get(IRenderManagerService);
    const renderer = renderManager.createRender(bed.unitId);
    const worksheet = bed.workbook.getSheetBySheetId(bed.subUnitId)!;
    renderManager.registerRenderModule(UniverInstanceType.UNIVER_SHEET, [SheetSkeletonManagerService]);
    const skeletonManager = renderer.with(SheetSkeletonManagerService);
    skeletonManager.setCurrent({ sheetId: bed.subUnitId });
    const skeleton = skeletonManager.getCurrentSkeleton()!;
    const spreadsheet = new Spreadsheet('print-sheet', skeleton);
    renderer.scene.addObject(spreadsheet);
    return {
        unitId: bed.unitId,
        subUnitId: bed.subUnitId,
        scene: renderer.scene,
        engine: renderer.engine,
        worksheet,
        skeleton,
        spreadsheet,
        root,
        range: { startRow: 0, endRow: 4, startColumn: 0, endColumn: 4 },
        resourceCollector: new SheetPrintingResourceCollector(),
        offset: { offsetX: 0, offsetY: 0 },
    };
}

describe('SheetDrawingPrintingController', () => {
    afterEach(() => vi.restoreAllMocks());
    it.each([
        { sheet: 'Chart Sheet', sheetType: SheetTypes.CHART, drawingType: DrawingTypeEnum.DRAWING_IMAGE },
        { sheet: 'Chart Sheet', sheetType: SheetTypes.CHART, drawingType: DrawingTypeEnum.DRAWING_OLE },
        { sheet: 'Grid', sheetType: SheetTypes.GRID, drawingType: DrawingTypeEnum.DRAWING_IMAGE },
        { sheet: 'Grid', sheetType: SheetTypes.GRID, drawingType: DrawingTypeEnum.DRAWING_OLE },
    ])('prints a $sheet drawing at its original placement without editor interaction (type: $drawingType)', async ({ sheetType, drawingType }) => {
        const bed = createPrintingTestBed();
        onTestFinished(() => bed.univer.dispose());
        bed.get(SheetDrawingPrintingController);
        const drawingManager = bed.get(IDrawingManagerService);
        const drawing = {
            unitId: bed.unitId,
            subUnitId: bed.subUnitId,
            drawingId: 'image-1',
            drawingType,
            source: 'https://example.test/print-image.png',
            imageSourceType: ImageSourceType.URL,
            transform: { left: 20, top: 10, width: 100, height: 50 },
        };
        drawingManager.setDrawingData(bed.unitId, bed.subUnitId, { 'image-1': drawing } as never);
        drawingManager.setDrawingOrder(bed.unitId, bed.subUnitId, ['image-1']);
        const cachedImage = document.createElement('img');
        Object.defineProperties(cachedImage, {
            complete: { value: true },
            naturalWidth: { value: 100 },
            naturalHeight: { value: 50 },
        });
        bed.get(IImageIoService).addImageSourceCache(drawing.source, drawing.imageSourceType, cachedImage);
        const worksheet = bed.workbook.getSheetBySheetId(bed.subUnitId)!;
        worksheet.getConfig().type = sheetType;
        const bindObject = vi.spyOn(bed.get(OleUIService), 'bindObject');
        const { interceptor } = bed.get(SheetPrintInterceptorService);
        const points = interceptor.getInterceptPoints();
        let scene: Scene;
        if (sheetType === SheetTypes.GRID) {
            const context = createGridPrintContext(bed);
            interceptor.fetchThroughInterceptors(points.PRINTING_COMPONENT_COLLECT)(undefined, context);
            await context.resourceCollector.wait();
            scene = context.scene;
        } else {
            const renderer = bed.get(IRenderManagerService).createRender(bed.unitId);
            const collector = new SheetPrintingResourceCollector();
            interceptor.fetchThroughInterceptors(points.PRINTING_CHART_COMPONENT_COLLECT)(undefined, {
                unitId: bed.unitId,
                subUnitId: bed.subUnitId,
                scene: renderer.scene,
                engine: renderer.engine,
                root: document.createElement('div'),
                worksheet,
                resourceCollector: collector,
                offset: { offsetX: 0, offsetY: 0 },
            });
            await collector.wait();
            scene = renderer.scene;
        }
        const image = scene.getObject(getDrawingShapeKeyByDrawingSearch(drawing)) as Image;
        expect(image).toBeInstanceOf(Image);
        if (drawingType === DrawingTypeEnum.DRAWING_IMAGE) {
            expect(image.getNative()).toBe(cachedImage);
        }
        expect(bindObject).toHaveBeenCalledWith(image, expect.objectContaining({ drawingId: drawing.drawingId }), false);
        expect(image).toMatchObject(drawing.transform);
    });

    it('expands the Grid print range to ungrouped drawing bounds and ignores hidden drawings and grouped children', () => {
        const bed = createPrintingTestBed();
        onTestFinished(() => bed.univer.dispose());
        bed.get(SheetDrawingPrintingController);
        const { skeleton, unitId, subUnitId } = createGridPrintContext(bed);
        const drawingManager = bed.get(IDrawingManagerService);
        const range = { startRow: 4, endRow: 4, startColumn: 4, endColumn: 4 };
        const left = skeleton.rowHeaderWidthAndMarginLeft + skeleton.colStartX(2) + 1;
        const top = skeleton.columnHeaderHeightAndMarginTop + skeleton.rowStartY(3) + 1;
        const visibleTransform = {
            left,
            top,
            width: skeleton.colStartX(8) - skeleton.colStartX(2),
            height: skeleton.rowStartY(7) - skeleton.rowStartY(3),
        };
        const excludedTransform = { left: 0, top: 0, width: 1, height: 1 };
        const groupTransform = {
            left: skeleton.rowHeaderWidthAndMarginLeft + skeleton.colStartX(4) + 1,
            top: skeleton.columnHeaderHeightAndMarginTop + skeleton.rowStartY(4) + 1,
            width: 1,
            height: 1,
        };
        const image = { unitId, subUnitId, drawingType: DrawingTypeEnum.DRAWING_IMAGE };
        drawingManager.setDrawingData(unitId, subUnitId, {
            visible: { ...image, drawingId: 'visible', transform: visibleTransform },
            hidden: { ...image, drawingId: 'hidden', hidden: true, transform: excludedTransform },
            grouped: { ...image, drawingId: 'grouped', groupId: 'group', transform: excludedTransform },
            group: { ...image, drawingId: 'group', drawingType: DrawingTypeEnum.DRAWING_GROUP, transform: groupTransform },
        });
        drawingManager.setDrawingOrder(unitId, subUnitId, ['visible', 'hidden', 'grouped', 'group']);

        const { interceptor } = bed.get(SheetPrintInterceptorService);
        const collectRange = interceptor.fetchThroughInterceptors(interceptor.getInterceptPoints().PRINTING_RANGE);
        expect(collectRange(range, { unitId, subUnitId })).toEqual({
            startRow: 3,
            endRow: 7,
            startColumn: 2,
            endColumn: 8,
        });
    });

    it('defers Grid FloatDOM unmount while replacing the previous print preparation', async () => {
        const bed = createPrintingTestBed();
        bed.get(SheetDrawingPrintingController);
        const root = document.createElement('div');
        document.body.appendChild(root);
        const first = new DisposableCollection();
        const second = new DisposableCollection();
        onTestFinished(async () => {
            await act(async () => {
                first.dispose();
                second.dispose();
                await Promise.resolve();
            });
            root.remove();
            bed.univer.dispose();
        });

        const { unitId, subUnitId } = bed;
        const context = createGridPrintContext(bed, root);
        const drawingManager = bed.get(IDrawingManagerService);
        const cleanup = vi.fn<(label: string) => void>();
        bed.get(ComponentManager).register('print-dom', function PrintableDom({ data }: { data: { label: string } }) {
            useEffect(() => () => cleanup(data.label), [data.label]);
            return createElement('span', null, data.label);
        });
        const printService = bed.get(SheetPrintInterceptorService);
        printService.registerPrintComponent('editor-dom', 'print-dom');
        const { interceptor } = printService;
        const collectDom = interceptor.fetchThroughInterceptors(interceptor.getInterceptPoints().PRINTING_DOM_COLLECT);
        const setDrawing = (label: string) => {
            drawingManager.setDrawingData(unitId, subUnitId, {
                'dom-1': {
                    unitId,
                    subUnitId,
                    drawingId: 'dom-1',
                    drawingType: DrawingTypeEnum.DRAWING_DOM,
                    componentKey: 'editor-dom',
                    data: { label },
                    transform: { left: 20, top: 10, width: 100, height: 50 },
                },
            } as never);
            drawingManager.setDrawingOrder(unitId, subUnitId, ['dom-1']);
        };

        setDrawing('First print preparation');
        await act(async () => {
            expect(collectDom(first, context)).toBe(first);
        });
        expect(root.textContent).toBe('First print preparation');

        await act(async () => {
            first.dispose();
            expect(root.textContent).toBe('');
            expect(cleanup).not.toHaveBeenCalled();
            setDrawing('Second print preparation');
            expect(collectDom(second, context)).toBe(second);
            await Promise.resolve();
        });
        expect(cleanup.mock.calls).toEqual([['First print preparation']]);
        expect(root.textContent).toBe('Second print preparation');
    });

    it('passes Grid DOM collection to downstream interceptors when there are no drawings', () => {
        const bed = createPrintingTestBed();
        const effects = new DisposableCollection();
        onTestFinished(() => {
            effects.dispose();
            bed.univer.dispose();
        });
        bed.get(SheetDrawingPrintingController);
        const context = createGridPrintContext(bed);
        const { interceptor } = bed.get(SheetPrintInterceptorService);
        const point = interceptor.getInterceptPoints().PRINTING_DOM_COLLECT;
        const downstream = vi.fn((collection: Nullable<DisposableCollection>) => collection);
        interceptor.intercept(point, { priority: -0.5, handler: downstream });

        expect(interceptor.fetchThroughInterceptors(point)(effects, context)).toBe(effects);
        expect(downstream).toHaveBeenCalledWith(effects, context, expect.any(Function));
        expect(context.root.childElementCount).toBe(0);
    });

    it.each([DrawingTypeEnum.DRAWING_DOM, DrawingTypeEnum.DRAWING_BLOCK])('prints a registered component for Chart Sheet drawing type %s and releases its DOM', async (drawingType) => {
        const bed = createPrintingTestBed();
        const components = bed.get(ComponentManager);
        components.register('custom-dom', () => createElement('span', null, 'Editor content'));
        components.register('custom-dom-print', (props: { data?: { label: string } }) => createElement('span', null, props.data?.label));
        const interceptor = bed.get(SheetPrintInterceptorService);
        interceptor.registerPrintComponent('custom-dom', 'custom-dom-print');
        bed.get(SheetDrawingPrintingController);
        const worksheet = bed.workbook.getSheetBySheetId(bed.subUnitId)!;
        worksheet.getConfig().type = SheetTypes.CHART;
        const drawingManager = bed.get(IDrawingManagerService);
        drawingManager.setDrawingData(bed.unitId, bed.subUnitId, {
            'dom-1': {
                unitId: bed.unitId,
                subUnitId: bed.subUnitId,
                drawingId: 'dom-1',
                drawingType,
                componentKey: 'custom-dom',
                data: { label: 'Printable component content' },
                transform: { left: 20, top: 10, width: 100, height: 50 },
            },
        } as never);
        drawingManager.setDrawingOrder(bed.unitId, bed.subUnitId, ['dom-1']);
        const collector = new SheetPrintingResourceCollector();
        const effects = new DisposableCollection();
        const renderer = bed.get(IRenderManagerService).createRender(bed.unitId);
        const root = document.createElement('div');
        document.body.appendChild(root);
        onTestFinished(async () => {
            await act(async () => {
                effects.dispose();
                await Promise.resolve();
            });
            root.remove();
            bed.univer.dispose();
        });
        await act(async () => {
            interceptor.interceptor.fetchThroughInterceptors(interceptor.interceptor.getInterceptPoints().PRINTING_CHART_DOM_COLLECT)(effects, {
                unitId: bed.unitId,
                subUnitId: bed.subUnitId,
                scene: renderer.scene,
                engine: renderer.engine,
                root,
                worksheet,
                resourceCollector: collector,
                offset: { offsetX: 0, offsetY: 0 },
            });
            await Promise.resolve();
        });
        expect(root.textContent).toContain('Printable component content');
        expect(root.textContent).not.toContain('Editor content');
        await act(async () => {
            effects.dispose();
            await Promise.resolve();
        });
        expect(root.childElementCount).toBe(0);
    });
});

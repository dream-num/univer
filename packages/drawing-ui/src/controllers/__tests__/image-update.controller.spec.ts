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

import type { Image } from '@univerjs/engine-render';
import {
    BooleanNumber,
    ContextService,
    DrawingTypeEnum,
    ICommandService,
    IContextService,
    IImageIoService,
    ImageSourceType,
    Injector,
    IUniverInstanceService,
    IURLImageService,
    LocaleService,
    ThemeService,
    UniverInstanceType,
} from '@univerjs/core';
import { IDrawingManagerService, SetDrawingSelectedOperation } from '@univerjs/drawing';
import { IRenderManagerService } from '@univerjs/engine-render';
import { IDialogService, IGalleryService, ILayoutService, IMessageService, IShortcutService } from '@univerjs/ui';
import { NEVER, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ImageResetSizeOperation } from '../../commands/operations/image-reset-size.operation';
import { DrawingImageClipService } from '../../services/drawing-image-clip.service';
import { DOC_DRAWING_BEHIND_TEXT_LAYER_INDEX, DrawingRenderService } from '../../services/drawing-render.service';
import { OleUIService } from '../../services/ole-ui.service';
import { ImageCropperController } from '../image-cropper.controller';
import { ImageUpdateController } from '../image-update.controller';

const injectors: Injector[] = [];

function createController(
    command: ICommandService,
    render: IRenderManagerService,
    drawing: IDrawingManagerService,
    dialog: IDialogService,
    imageIo: IImageIoService,
    instance: IUniverInstanceService,
    drawingRender: DrawingRenderService
) {
    const injector = new Injector([
        [ICommandService, { useValue: command }],
        [IRenderManagerService, { useValue: render }],
        [IDrawingManagerService, { useValue: drawing }],
        [IDialogService, { useValue: dialog }],
        [IImageIoService, { useValue: imageIo }],
        [IUniverInstanceService, { useValue: { ...instance, getCurrentTypeOfUnit$: () => NEVER } }],
        [DrawingRenderService, { useValue: drawingRender }],
        [IContextService, { useClass: ContextService }],
        [ThemeService],
        [LocaleService],
        [ILayoutService, { useValue: { focus: vi.fn() } }],
        [IMessageService, { useValue: { show: vi.fn() } }],
        [IShortcutService, { useValue: { registerShortcut: vi.fn(() => ({ dispose: vi.fn() })) } }],
        [ImageCropperController],
        [ImageUpdateController],
    ]);
    injectors.push(injector);
    return injector.get(ImageUpdateController);
}

afterEach(() => {
    injectors.splice(0).forEach((injector) => injector.dispose());
    vi.useRealTimers();
});

function createSheetUnit(unitId = 'book-1', subUnitId = 'sheet-1') {
    return {
        type: UniverInstanceType.UNIVER_SHEET,
        getUnitId: () => unitId,
        getActiveSheet: () => ({ getSheetId: () => subUnitId }),
    };
}

describe('ImageUpdateController', () => {
    it('resets image size after command execution and pushes updated drawing state back', () => {
        let commandHandler: ((command: { id: string; params?: unknown }) => void) | undefined;
        const changeNotification = vi.fn();
        const imageShape = {
            resetSize: vi.fn(),
            getNativeSize: vi.fn(() => ({ width: 320, height: 180 })),
        };
        const params = [{ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'shape-1' }];
        const drawingManagerService = {
            add$: new Subject(),
            update$: new Subject(),
            getDrawingByParam: vi.fn(() => ({
                unitId: 'book-1',
                subUnitId: 'sheet-1',
                drawingId: 'shape-1',
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                transform: { width: 100, height: 50, angle: 30 },
            })),
            featurePluginUpdateNotification: vi.fn(),
        };
        const commandService = {
            onCommandExecuted: vi.fn((handler) => {
                commandHandler = handler;
                return { dispose: vi.fn() };
            }),
            syncExecuteCommand: vi.fn(),
        };

        const controller = createController(
            commandService as never,
            {
                getRenderUnitById: vi.fn(() => ({
                    scene: {
                        getObject: vi.fn(() => imageShape),
                        getTransformerByCreate: vi.fn(() => ({
                            refreshControls: vi.fn(() => ({ changeNotification })),
                        })),
                    },
                })),
            } as never,
            drawingManagerService as never,
            {} as never,
            {} as never,
            { getUnit: vi.fn(() => createSheetUnit()), getFocusedUnit: vi.fn(() => createSheetUnit()) } as never,
            { renderImages: vi.fn() } as never
        );

        expect(controller).toBeTruthy();

        commandHandler!({ id: ImageResetSizeOperation.id, params });

        expect(imageShape.resetSize).toHaveBeenCalledTimes(1);
        expect(drawingManagerService.featurePluginUpdateNotification).toHaveBeenCalledWith([
            expect.objectContaining({
                drawingId: 'shape-1',
                srcRect: null,
                prstGeom: null,
                transform: expect.objectContaining({ width: 320, height: 180, angle: 0 }),
            }),
        ]);
        expect(changeNotification).toHaveBeenCalledTimes(1);
        expect(commandService.syncExecuteCommand).toHaveBeenCalledWith(SetDrawingSelectedOperation.id, params);
    });

    it('deduplicates add notifications before rendering newly inserted images', async () => {
        vi.useFakeTimers();
        const add$ = new Subject<Array<{ unitId: string; subUnitId: string; drawingId: string }>>();
        const update$ = new Subject();
        const imageParam = {
            unitId: 'book-1',
            subUnitId: 'sheet-1',
            drawingId: 'shape-2',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            transform: { width: 100, height: 50, angle: 0 },
        };
        const drawingManagerService = {
            add$,
            update$,
            getDrawingByParam: vi.fn(() => imageParam),
            refreshTransform: vi.fn(),
        };
        const renderImages = vi.fn(async () => []);

        const controller = createController(
            { onCommandExecuted: vi.fn(() => ({ dispose: vi.fn() })), syncExecuteCommand: vi.fn() } as never,
            {
                getRenderUnitById: vi.fn(() => ({
                    scene: { getTransformerByCreate: vi.fn(), getObject: vi.fn() },
                })),
            } as never,
            drawingManagerService as never,
            {} as never,
            {} as never,
            { getUnit: vi.fn(() => createSheetUnit()), getFocusedUnit: vi.fn(() => createSheetUnit()) } as never,
            { renderImages } as never
        );

        expect(controller).toBeTruthy();

        const duplicated = { unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'shape-2' };
        add$.next([duplicated]);
        add$.next([duplicated]);
        await vi.advanceTimersByTimeAsync(40);

        expect(renderImages).toHaveBeenCalledTimes(1);
        expect(drawingManagerService.refreshTransform).toHaveBeenCalledWith([imageParam]);
    });

    it('refreshes a loaded image from the current drawing state after updates during loading', async () => {
        vi.useFakeTimers();
        const add$ = new Subject<Array<{ unitId: string; subUnitId: string; drawingId: string }>>();
        const update$ = new Subject();
        const insertedImage = {
            unitId: 'book-1',
            subUnitId: 'sheet-1',
            drawingId: 'shape-2',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            transform: { left: 0, top: 0, width: 100, height: 50, angle: 0 },
        };
        const updatedImage = {
            ...insertedImage,
            transform: { ...insertedImage.transform, left: 200, top: 120 },
        };
        let currentImage = insertedImage;
        let finishRendering!: (images: never[]) => void;
        const renderImages = vi.fn(() => new Promise<never[]>((resolve) => {
            finishRendering = resolve;
        }));
        const refreshTransform = vi.fn();
        const controller = createController(
            { onCommandExecuted: vi.fn(() => ({ dispose: vi.fn() })), syncExecuteCommand: vi.fn() } as never,
            {
                getRenderUnitById: vi.fn(() => ({
                    scene: { getTransformerByCreate: vi.fn(), getObject: vi.fn() },
                })),
            } as never,
            {
                add$,
                update$,
                getDrawingByParam: vi.fn(() => currentImage),
                refreshTransform,
            } as never,
            {} as never,
            {} as never,
            { getUnit: vi.fn(() => createSheetUnit()), getFocusedUnit: vi.fn(() => createSheetUnit()) } as never,
            { renderImages } as never
        );

        add$.next([{ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'shape-2' }]);
        await vi.advanceTimersByTimeAsync(40);
        currentImage = updatedImage;
        finishRendering([]);
        await Promise.resolve();

        expect(refreshTransform).toHaveBeenCalledWith([updatedImage]);

        controller.dispose();
    });

    it.each([DrawingTypeEnum.DRAWING_IMAGE, DrawingTypeEnum.DRAWING_OLE])('updates geometry while loading bitmap sources only for images (type: %s)', (drawingType) => {
        const add$ = new Subject();
        const update$ = new Subject<Array<{ unitId: string; subUnitId: string; drawingId: string }>>();
        const transform = {
            angle: 0,
            clipBounds: { height: 120, left: 0, top: 0, width: 80 },
            height: 60,
            left: 10,
            top: 20,
            width: 100,
        };
        const imageParam = {
            behindText: true,
            drawingId: 'shape-3',
            drawingType,
            imageSourceType: ImageSourceType.BASE64,
            source: 'data:image/png;base64,Zm9v',
            opacity: 0.4,
            srcRect: { bottom: 0, left: 0, right: 0, top: 0 },
            subUnitId: 'sheet-1',
            transform,
            unitId: 'book-1',
        };
        const imageShape = {
            changeSource: vi.fn(),
            layer: { zIndex: 4 },
            setClipBounds: vi.fn(),
            setPrstGeom: vi.fn(),
            setSrcRect: vi.fn(),
            setOpacity: vi.fn(),
            transformByState: vi.fn(),
        };
        const scene = {
            addObject: vi.fn(),
            getObject: vi.fn(() => imageShape),
            getTransformerByCreate: vi.fn(),
            removeObject: vi.fn(),
        };
        const drawingManagerService = {
            add$,
            update$,
            getDrawingByParam: vi.fn(() => imageParam),
        };

        const controller = createController(
            { onCommandExecuted: vi.fn(() => ({ dispose: vi.fn() })), syncExecuteCommand: vi.fn() } as never,
            {
                getRenderUnitById: vi.fn(() => ({ scene })),
            } as never,
            drawingManagerService as never,
            {} as never,
            {} as never,
            {
                getUnit: vi.fn(() => createSheetUnit()),
                getFocusedUnit: vi.fn(() => createSheetUnit()),
                getUnitType: vi.fn(() => UniverInstanceType.UNIVER_SHEET),
            } as never,
            { renderImages: vi.fn() } as never
        );

        expect(controller).toBeTruthy();

        update$.next([{ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'shape-3' }]);

        expect(imageShape.transformByState).toHaveBeenCalledWith({
            angle: 0,
            flipX: false,
            flipY: false,
            height: 60,
            left: 10,
            skewX: 0,
            skewY: 0,
            top: 20,
            width: 100,
        });
        expect(imageShape.setClipBounds).toHaveBeenCalledWith(transform.clipBounds);
        expect(imageShape.setOpacity).toHaveBeenCalledWith(0.4);
        expect(imageShape.changeSource.mock.calls).toEqual(drawingType === DrawingTypeEnum.DRAWING_IMAGE ? [[imageParam.source]] : []);
        expect(scene.removeObject).toHaveBeenCalledWith(imageShape);
        expect(scene.addObject).toHaveBeenCalledWith(imageShape, DOC_DRAWING_BEHIND_TEXT_LAYER_INDEX);
    });

    it('suppresses gallery preview when an image double-click interceptor handles the drawing and opens gallery otherwise', async () => {
        vi.useFakeTimers();
        const add$ = new Subject<Array<{ unitId: string; subUnitId: string; drawingId: string }>>();
        const update$ = new Subject();
        let dblClickHandler: (() => void) | undefined;
        const renderedImage = {
            oKey: 'book-1#-#sheet-1#-#img-1',
            cursor: '',
            onPointerEnter$: { subscribeEvent: vi.fn(() => ({ dispose: vi.fn(), unsubscribe: vi.fn() })) },
            onPointerLeave$: { subscribeEvent: vi.fn(() => ({ dispose: vi.fn(), unsubscribe: vi.fn() })) },
            onDblclick$: {
                subscribeEvent: vi.fn((cb: () => void) => {
                    dblClickHandler = cb;
                    return { dispose: vi.fn(), unsubscribe: vi.fn() };
                }),
            },
            getNative: vi.fn(() => ({ src: 'data:image/png;base64,AAA' })),
            getNativeSize: vi.fn(() => ({ width: 360, height: 180 })),
        };
        const imageParam = {
            unitId: 'book-1',
            subUnitId: 'sheet-1',
            drawingId: 'img-1',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            transform: { width: 180, height: 90, angle: 0 },
        };
        let intercepted = true;
        const interceptImageDoubleClick = vi.fn(() => intercepted);
        const previewImage = vi.fn();

        const controller = createController(
            { onCommandExecuted: vi.fn(() => ({ dispose: vi.fn() })), syncExecuteCommand: vi.fn() } as never,
            {
                getRenderUnitById: vi.fn(() => ({
                    scene: { getTransformerByCreate: vi.fn(), getObject: vi.fn() },
                })),
            } as never,
            {
                add$,
                update$,
                getDrawingByParam: vi.fn(() => imageParam),
                getDrawingOKey: vi.fn(() => imageParam),
                refreshTransform: vi.fn(),
            } as never,
            {} as never,
            {} as never,
            { getUnit: vi.fn(() => createSheetUnit()), getFocusedUnit: vi.fn(() => createSheetUnit()) } as never,
            {
                renderImages: vi.fn(async () => [renderedImage]),
                interceptImageDoubleClick,
                previewImage,
            } as never
        );

        add$.next([{ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'img-1' }]);
        await vi.advanceTimersByTimeAsync(40);
        await Promise.resolve();

        expect(dblClickHandler).toBeDefined();

        // Intercepted drawing does not open gallery preview.
        dblClickHandler!();
        expect(interceptImageDoubleClick).toHaveBeenCalledWith(imageParam);
        expect(previewImage).not.toHaveBeenCalled();

        // Non-intercepted drawing opens gallery preview as normal.
        intercepted = false;
        dblClickHandler!();
        expect(previewImage).toHaveBeenCalledWith('book-1#-#sheet-1#-#img-1-viewer-dialog', 'data:image/png;base64,AAA', 360, 180);

        controller.dispose();
    });

    it('skips locked allowTransform=false drawings during ImageResetSizeOperation without notifying or re-selecting them', () => {
        let commandHandler: ((command: { id: string; params?: unknown }) => void) | undefined;
        const lockedShape = {
            resetSize: vi.fn(),
            getNativeSize: vi.fn(() => ({ width: 320, height: 180 })),
        };
        const lockedParam = { unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'wm-1' };
        const drawingManagerService = {
            add$: new Subject(),
            update$: new Subject(),
            getDrawingByParam: vi.fn(() => ({
                ...lockedParam,
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                allowTransform: false,
                transform: { width: 100, height: 50, angle: 0 },
            })),
            featurePluginUpdateNotification: vi.fn(),
        };
        const commandService = {
            onCommandExecuted: vi.fn((handler) => {
                commandHandler = handler;
                return { dispose: vi.fn() };
            }),
            syncExecuteCommand: vi.fn(),
        };

        const controller = createController(
            commandService as never,
            {
                getRenderUnitById: vi.fn(() => ({
                    scene: {
                        getObject: vi.fn(() => lockedShape),
                        getTransformerByCreate: vi.fn(() => ({
                            refreshControls: vi.fn(() => ({ changeNotification: vi.fn() })),
                        })),
                    },
                })),
            } as never,
            drawingManagerService as never,
            {} as never,
            {} as never,
            { getUnit: vi.fn(() => createSheetUnit()), getFocusedUnit: vi.fn(() => createSheetUnit()) } as never,
            { renderImages: vi.fn() } as never
        );

        commandHandler!({ id: ImageResetSizeOperation.id, params: [lockedParam] });

        expect(lockedShape.resetSize).not.toHaveBeenCalled();
        expect(drawingManagerService.featurePluginUpdateNotification).not.toHaveBeenCalled();
        expect(commandService.syncExecuteCommand).not.toHaveBeenCalled();

        controller.dispose();
    });

    it('routes luminance-bearing and multi-transform image updates through renderImages instead of changeSource', () => {
        const add$ = new Subject();
        const update$ = new Subject<Array<{ unitId: string; subUnitId: string; drawingId: string }>>();
        const renderImages = vi.fn(async () => []);
        const indexedShape = {
            changeSource: vi.fn(),
            getNative: vi.fn(() => ({ src: 'data:image/png;base64,washed' })),
            layer: { zIndex: 4 },
            setClipBounds: vi.fn(),
            setPrstGeom: vi.fn(),
            setSrcRect: vi.fn(),
            setOpacity: vi.fn(),
            transformByState: vi.fn(),
        };
        const watermarkParam = {
            unitId: 'doc-1',
            subUnitId: 'doc-1',
            drawingId: 'wm-1',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            imageSourceType: ImageSourceType.BASE64,
            source: 'data:image/png;base64,orig',
            luminance: { bright: 70000, contrast: -70000 },
            isMultiTransform: BooleanNumber.TRUE,
            transform: { left: 0, top: 0, width: 100, height: 50, angle: 0 },
            transforms: [{ left: 0, top: 0, width: 100, height: 50, angle: 0 }, undefined as never],
        };
        const scene = {
            addObject: vi.fn(),
            getObject: vi.fn((key: string) => (key === 'doc-1#-#doc-1#-#wm-1#-#0' ? indexedShape : null)),
            getTransformerByCreate: vi.fn(),
            removeObject: vi.fn(),
        };

        const controller = createController(
            { onCommandExecuted: vi.fn(() => ({ dispose: vi.fn() })), syncExecuteCommand: vi.fn() } as never,
            { getRenderUnitById: vi.fn(() => ({ scene })) } as never,
            { add$, update$, getDrawingByParam: vi.fn(() => watermarkParam) } as never,
            {} as never,
            {} as never,
            {
                getUnit: vi.fn(() => createSheetUnit('doc-1', 'doc-1')),
                getFocusedUnit: vi.fn(() => createSheetUnit('doc-1', 'doc-1')),
                getUnitType: vi.fn(() => UniverInstanceType.UNIVER_DOC),
            } as never,
            { renderImages, hasTrackedImageEffect: vi.fn(() => true), invalidateImageRenderIdentity: vi.fn() } as never
        );

        update$.next([{ unitId: 'doc-1', subUnitId: 'doc-1', drawingId: 'wm-1' }]);

        expect(indexedShape.changeSource).not.toHaveBeenCalled();
        expect(renderImages).toHaveBeenCalledWith(watermarkParam, scene);

        controller.dispose();
    });

    it('recovers initial creation with the real DrawingRenderService when luminance is cleared while effect load is pending', async () => {
        vi.useFakeTimers();
        const add$ = new Subject<Array<{ unitId: string; subUnitId: string; drawingId: string }>>();
        const update$ = new Subject<Array<{ unitId: string; subUnitId: string; drawingId: string }>>();
        const refreshTransform = vi.fn();
        const cachedSource = document.createElement('img');
        Object.defineProperties(cachedSource, {
            complete: { value: true },
            naturalWidth: { value: 40 },
            naturalHeight: { value: 20 },
            src: { value: 'data:image/png;base64,orig', configurable: true },
        });
        const washedNative = document.createElement('img');
        Object.defineProperties(washedNative, {
            complete: { value: true },
            naturalWidth: { value: 40 },
            naturalHeight: { value: 20 },
            src: { value: 'data:image/png;base64,washed', configurable: true },
        });

        let currentDrawing: Record<string, unknown> = {
            unitId: 'doc-1',
            subUnitId: 'doc-1',
            drawingId: 'wm-live',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            imageSourceType: ImageSourceType.BASE64,
            source: 'data:image/png;base64,orig',
            luminance: { bright: 70000, contrast: -70000 },
            transform: { left: 10, top: 20, width: 100, height: 50, angle: 0 },
        };
        const objects = new Map<string, Image>();
        const scene = {
            onTransformChange$: new Subject(),
            addObject: vi.fn((object: Image) => {
                objects.set(object.oKey, object);
                return scene;
            }),
            attachTransformerTo: vi.fn(),
            getObject: vi.fn((key: string) => objects.get(key) ?? null),
            getTransformerByCreate: vi.fn(),
            removeObject: vi.fn(),
        };

        const injector = new Injector([
            [ICommandService, { useValue: { onCommandExecuted: vi.fn(() => ({ dispose: vi.fn() })), syncExecuteCommand: vi.fn() } }],
            [IRenderManagerService, { useValue: { getRenderUnitById: vi.fn(() => ({ scene })) } }],
            [IDrawingManagerService, {
                useValue: {
                    add$,
                    update$,
                    getDrawingByParam: vi.fn(() => currentDrawing),
                    getDrawingVisible: vi.fn(() => true),
                    getDrawingEditable: vi.fn(() => true),
                    getDrawingOrder: vi.fn(() => ['wm-live']),
                    refreshTransform,
                },
            }],
            [IDialogService, { useValue: {} }],
            [IGalleryService, { useValue: { open: vi.fn(), close: vi.fn() } }],
            [IImageIoService, {
                useValue: {
                    getImageSourceCache: vi.fn(() => cachedSource),
                    addImageSourceCache: vi.fn(),
                    getImage: vi.fn(),
                },
            }],
            [IURLImageService, { useValue: { getImage: vi.fn() } }],
            [IUniverInstanceService, {
                useValue: {
                    getUnit: vi.fn(() => ({ type: UniverInstanceType.UNIVER_DOC, getUnitId: () => 'doc-1' })),
                    getFocusedUnit: vi.fn(() => ({ type: UniverInstanceType.UNIVER_DOC, getUnitId: () => 'doc-1' })),
                    getUnitType: vi.fn(() => UniverInstanceType.UNIVER_DOC),
                    getCurrentTypeOfUnit$: () => NEVER,
                },
            }],
            [IContextService, { useClass: ContextService }],
            [ThemeService],
            [LocaleService],
            [ILayoutService, { useValue: { focus: vi.fn() } }],
            [IMessageService, { useValue: { show: vi.fn() } }],
            [IShortcutService, { useValue: { registerShortcut: vi.fn(() => ({ dispose: vi.fn() })) } }],
            [DrawingImageClipService],
            [OleUIService, { useValue: { bindObject: vi.fn() } }],
            [DrawingRenderService],
            [ImageCropperController],
            [ImageUpdateController],
        ]);
        injectors.push(injector);

        const drawingRenderService = injector.get(DrawingRenderService);
        const renderSpy = vi.spyOn(drawingRenderService, 'renderImages');
        let releaseEffect!: (img: HTMLImageElement) => void;
        drawingRenderService.registerImageEffectProcessor(() => new Promise((resolve) => {
            releaseEffect = resolve;
        }));
        const controller = injector.get(ImageUpdateController);

        const search = { unitId: 'doc-1', subUnitId: 'doc-1', drawingId: 'wm-live' };
        add$.next([search]);
        vi.advanceTimersByTime(33);
        await Promise.resolve();

        expect(renderSpy).toHaveBeenCalledTimes(1);
        const pendingRender = renderSpy.mock.results[0].value as Promise<unknown>;

        // Clear luminance while initial effect is pending; update$ returns early because shape is absent.
        currentDrawing = { ...currentDrawing, luminance: undefined };
        update$.next([search]);

        releaseEffect(washedNative);
        await pendingRender;
        await Promise.resolve();

        const createdShape = objects.get('doc-1#-#doc-1#-#wm-live')!;
        expect(createdShape).toBeDefined();
        expect(createdShape.getNative()).toBe(cachedSource);
        expect(drawingRenderService.hasTrackedImageEffect(createdShape)).toBe(false);
        expect(refreshTransform).toHaveBeenCalledWith([currentDrawing]);
        createdShape.onPointerEnter$.emitEvent({} as never);
        expect(createdShape.cursor).toBe('grab');

        controller.dispose();
    });
});

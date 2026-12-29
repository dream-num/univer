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

import type { IDrawingSearch } from '@univerjs/core';
import type { IGalleryProps } from '@univerjs/design';
import type { IDocFloatDomData, IImageData } from '@univerjs/drawing';
import type { BaseObject, Group } from '@univerjs/engine-render';
import {
    BooleanNumber,
    DrawingTypeEnum,
    IImageIoService,
    ImageSourceType,
    Injector,
    IUniverInstanceService,
    IURLImageService,
    PositionedObjectLayoutType,
    toDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import {
    getDrawingShapeKeyByDrawingSearch,
    IDrawingManagerService,
} from '@univerjs/drawing';
import {
    DeviceType,
    DRAWING_OBJECT_LAYER_INDEX,
    DumbCanvasColorService,
    Engine,
    ICanvasColorService,
    Image,
    PointerInput,
    Rect,
    Scene,
    Viewport,
} from '@univerjs/engine-render';
import { IGalleryService } from '@univerjs/ui';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { OleObject } from '../../views/ole/ole-object';
import { DrawingImageClipService } from '../drawing-image-clip.service';
import { DOC_DRAWING_BEHIND_TEXT_LAYER_INDEX, DrawingRenderService } from '../drawing-render.service';
import { OleUIService } from '../ole-ui.service';

const BASE_TRANSFORM = {
    left: 10,
    top: 20,
    width: 30,
    height: 40,
    angle: 0,
    flipX: false,
    flipY: false,
    skewX: 0,
    skewY: 0,
};

const SECOND_TRANSFORM = {
    left: 50,
    top: 60,
    width: 70,
    height: 80,
    angle: 15,
    flipX: true,
    flipY: false,
    skewX: 1,
    skewY: 2,
};

function imageParam(overrides: Partial<IImageData> = {}): IImageData {
    return {
        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
        drawingId: 'drawing-1',
        unitId: 'book-1',
        subUnitId: 'sheet-1',
        source: 'image-source',
        imageSourceType: ImageSourceType.BASE64,
        transform: BASE_TRANSFORM,
        ...overrides,
    } as IImageData;
}

function floatDomParam(overrides: Partial<IDocFloatDomData> = {}): IDocFloatDomData {
    return {
        drawingType: DrawingTypeEnum.DRAWING_DOM,
        drawingId: 'float-1',
        unitId: 'doc-1',
        subUnitId: 'doc-1',
        transform: BASE_TRANSFORM,
        ...overrides,
    } as IDocFloatDomData;
}

function drawingKey(param: IDrawingSearch, index?: number) {
    return getDrawingShapeKeyByDrawingSearch(param, index);
}

function cacheKey(source: string, imageSourceType: ImageSourceType) {
    return `${source}:${imageSourceType}`;
}

class TestDrawingManagerService {
    visible = true;
    editable = true;
    orders = ['drawing-1'];
    visibleReads: boolean[] = [];
    readonly drawings = new Map<string, unknown>();

    getDrawingVisible() {
        return this.visibleReads.length > 0 ? this.visibleReads.shift()! : this.visible;
    }

    getDrawingEditable() {
        return this.editable;
    }

    getDrawingOrder() {
        return this.orders;
    }

    getDrawingByParam(param: IDrawingSearch | null | undefined) {
        if (param == null) {
            return null;
        }

        return this.drawings.get(drawingKey(param)) ?? null;
    }
}

class TestImageIoService {
    imageUrl = 'resolved-image-url';
    imageError: unknown;
    beforeResolveImage: (() => void) | undefined;
    readonly imageRequests: string[] = [];
    readonly cache = new Map<string, HTMLImageElement>();
    readonly cacheWrites: Array<{ source: string; imageSourceType: ImageSourceType; image: HTMLImageElement | null }> = [];
    readonly change$ = new Subject<number>();

    setWaitCount() {
        // not used by DrawingRenderService
    }

    async saveImage() {
        return null;
    }

    async getImage(imageId: string) {
        this.imageRequests.push(imageId);
        this.beforeResolveImage?.();
        if (this.imageError) {
            throw this.imageError;
        }
        return this.imageUrl;
    }

    getImageSourceCache(source: string, imageSourceType: ImageSourceType) {
        return this.cache.get(cacheKey(source, imageSourceType)) ?? null;
    }

    addImageSourceCache(source: string, imageSourceType: ImageSourceType, image: HTMLImageElement | null) {
        this.cacheWrites.push({ source, imageSourceType, image });
        if (image) {
            this.cache.set(cacheKey(source, imageSourceType), image);
        }
    }
}

class TestUrlImageService {
    imageUrl = 'downloaded-image-url';
    imageError: unknown;
    readonly requests: string[] = [];

    async getImage(url: string) {
        this.requests.push(url);
        if (this.imageError) {
            throw this.imageError;
        }
        return this.imageUrl;
    }

    async downloadImage() {
        return new Blob();
    }

    registerURLImageDownloader() {
        return toDisposable(() => {});
    }
}

class TestGalleryService {
    gallery$ = new Subject<IGalleryProps>();
    lastOpen: IGalleryProps | undefined;
    closeCount = 0;

    open(params: IGalleryProps) {
        this.lastOpen = params;
        return toDisposable(() => {});
    }

    close() {
        this.closeCount += 1;
    }
}

class TestUniverInstanceService {
    unitType = UniverInstanceType.UNIVER_DOC;
    activeSheetId = 'sheet-1';

    getUnitType() {
        return this.unitType;
    }

    getCurrentUnitOfType() {
        return {
            getActiveSheet: () => ({
                getSheetId: () => this.activeSheetId,
            }),
        };
    }
}

interface IRecordedScene {
    readonly objects: Map<string, BaseObject | ITransformRecorder>;
    readonly addedObjects: Array<{ object: BaseObject; layerIndex: number }>;
    readonly transformerObjects: BaseObject[];
    readonly getObjectKeys: string[];
    readonly onTransformChange$: Subject<unknown>;
    getObject(key: string): BaseObject | ITransformRecorder | null;
    getObjectIncludeInGroup(key: string): BaseObject | ITransformRecorder | null;
    addObject(object: BaseObject, layerIndex: number): Scene;
    attachTransformerTo(object: BaseObject): Scene;
}

interface ITransformRecorder {
    readonly oKey: string;
    readonly transformCalls: unknown[];
    transformByState(state: unknown): void;
}

function createTransformRecorder(oKey: string): ITransformRecorder {
    return {
        oKey,
        transformCalls: [],
        transformByState(state: unknown) {
            this.transformCalls.push(state);
        },
    };
}

function createScene(): IRecordedScene {
    const scene: IRecordedScene = {
        objects: new Map(),
        addedObjects: [],
        transformerObjects: [],
        getObjectKeys: [],
        onTransformChange$: new Subject<unknown>(),
        getObject(key: string) {
            this.getObjectKeys.push(key);
            return this.objects.get(key) ?? null;
        },
        getObjectIncludeInGroup(key: string) {
            return this.objects.get(key) ?? null;
        },
        addObject(object: BaseObject, layerIndex: number) {
            this.objects.set(object.oKey, object);
            this.addedObjects.push({ object, layerIndex });
            return this as unknown as Scene;
        },
        attachTransformerTo(object: BaseObject) {
            this.transformerObjects.push(object);
            return this as unknown as Scene;
        },
    };

    return scene;
}

function createHarness() {
    const injector = new Injector();
    const oleUI = { bindObject: vi.fn() };
    injector.add([OleUIService, { useValue: oleUI as never }]);

    injector.add([IDrawingManagerService, { useClass: TestDrawingManagerService as never }]);
    injector.add([IImageIoService, { useClass: TestImageIoService as never }]);
    injector.add([IGalleryService, { useClass: TestGalleryService as never }]);
    injector.add([IURLImageService, { useClass: TestUrlImageService as never }]);
    injector.add([IUniverInstanceService, { useClass: TestUniverInstanceService as never }]);
    injector.add([DrawingImageClipService]);
    injector.add([DrawingRenderService]);

    const drawingManagerService = injector.get(IDrawingManagerService) as unknown as TestDrawingManagerService;

    return {
        service: injector.get(DrawingRenderService),
        oleUI,
        drawingManagerService,
        imageIoService: injector.get(IImageIoService) as unknown as TestImageIoService,
        urlImageService: injector.get(IURLImageService) as unknown as TestUrlImageService,
        galleryService: injector.get(IGalleryService) as unknown as TestGalleryService,
        univerInstanceService: injector.get(IUniverInstanceService) as unknown as TestUniverInstanceService,
        drawingImageClipService: injector.get(DrawingImageClipService),
        scene: createScene(),
        registerDrawing<T extends IDrawingSearch>(drawing: T): T {
            drawingManagerService.drawings.set(drawingKey(drawing), drawing);
            return drawing;
        },
    };
}

describe('DrawingRenderService', () => {
    it('renders OLE attachments with their menu binding and disables rotation', async () => {
        const harness = createHarness();
        const drawing = harness.registerDrawing(imageParam({ drawingType: DrawingTypeEnum.DRAWING_OLE, imageSourceType: ImageSourceType.UUID }));
        const readSource = vi.spyOn(harness.imageIoService, 'getImage');
        const readCache = vi.spyOn(harness.imageIoService, 'getImageSourceCache');
        await harness.service.renderImages(drawing, harness.scene as unknown as Scene);
        const object = harness.scene.addedObjects[0].object;
        expect(object).toBeInstanceOf(OleObject);
        expect(readSource).not.toHaveBeenCalled();
        expect(readCache).not.toHaveBeenCalled();
        expect(object.transformerConfig?.keepRatio).toBeUndefined();
        expect(object.transformerConfig?.rotateEnabled).toBe(false);
        expect(harness.oleUI.bindObject).toHaveBeenCalledWith(object, drawing, true);
    });

    it.each([UniverInstanceType.UNIVER_SHEET, UniverInstanceType.UNIVER_DOC])('paints OLE print copies without registering editor interaction (host: %s)', async (type) => {
        const h = createHarness();
        h.univerInstanceService.unitType = type;
        const drawing = imageParam({ drawingType: DrawingTypeEnum.DRAWING_OLE });
        h.drawingManagerService.drawings.set(drawingKey(drawing), drawing);
        await h.service.renderImages(drawing, h.scene as unknown as Scene);
        const printScene = createScene();
        await h.service.renderDrawing(drawing, printScene as unknown as Scene, { allowInactiveSheet: true, interactive: false });
        expect(printScene.addedObjects[0].object).toBeInstanceOf(OleObject);
        expect(h.oleUI.bindObject.mock.calls.map((call) => call[2])).toEqual([true, false]);
    });

    it('skips image rendering when the drawing is not renderable in the current context', async () => {
        const hiddenCase = createHarness();
        hiddenCase.drawingManagerService.visible = false;
        expect(await hiddenCase.service.renderImages(imageParam(), hiddenCase.scene as unknown as Scene)).toBeUndefined();
        expect(hiddenCase.scene.getObjectKeys).toEqual([]);

        const nonImageCase = createHarness();
        expect(await nonImageCase.service.renderImages(imageParam({ drawingType: DrawingTypeEnum.DRAWING_SHAPE }), nonImageCase.scene as unknown as Scene)).toBeUndefined();
        expect(nonImageCase.scene.getObjectKeys).toEqual([]);

        const inactiveSheetCase = createHarness();
        inactiveSheetCase.univerInstanceService.unitType = UniverInstanceType.UNIVER_SHEET;
        inactiveSheetCase.univerInstanceService.activeSheetId = 'sheet-2';
        expect(await inactiveSheetCase.service.renderImages(imageParam(), inactiveSheetCase.scene as unknown as Scene)).toBeUndefined();
        expect(inactiveSheetCase.scene.getObjectKeys).toEqual([]);

        const inactivePrintingSheetCase = createHarness();
        inactivePrintingSheetCase.univerInstanceService.unitType = UniverInstanceType.UNIVER_SHEET;
        inactivePrintingSheetCase.univerInstanceService.activeSheetId = 'sheet-2';
        const printingDrawing = inactivePrintingSheetCase.registerDrawing(imageParam());
        expect(await inactivePrintingSheetCase.service.renderImages(
            printingDrawing,
            inactivePrintingSheetCase.scene as unknown as Scene,
            { allowInactiveSheet: true }
        )).toHaveLength(1);

        const noTransformCase = createHarness();
        expect(await noTransformCase.service.renderImages(imageParam({ transform: null }), noTransformCase.scene as unknown as Scene)).toBeUndefined();
        expect(noTransformCase.scene.getObjectKeys).toEqual([]);
    });

    it('adds a base64 image with drawing metadata, cache, and transformer state', async () => {
        const { service, scene, drawingManagerService, imageIoService, drawingImageClipService, registerDrawing } = createHarness();
        drawingManagerService.orders = ['background', 'drawing-1'];
        const srcRect = { left: 0.1, top: 0.2, right: 0.3, bottom: 0.4 };

        const result = await service.renderImages(registerDrawing(imageParam({
            hidden: true,
            locks: { noChangeAspect: false },
            prstGeom: 'roundRect',
            adjustValues: { adj: 0.25 },
            srcRect,
        })), scene as unknown as Scene);

        const key = drawingKey({ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'drawing-1' });
        const image = scene.objects.get(key) as Image;

        expect(result).toEqual([image]);
        expect(image).toBeInstanceOf(Image);
        expect(image.left).toBe(10);
        expect(image.top).toBe(20);
        expect(image.width).toBe(30);
        expect(image.height).toBe(40);
        expect(image.zIndex).toBe(1);
        expect(image.visible).toBe(false);
        expect(image.printable).toBe(true);
        expect(image.getProps().url).toBe('image-source');
        expect(image.getClipService()).toBe(drawingImageClipService);
        expect(image.prstGeom).toBe('roundRect');
        expect(image.prstGeomAdjValues).toEqual({ adj: 0.25 });
        expect(image.srcRect).toEqual(srcRect);
        expect(image.transformerConfig?.keepRatio).toBe(false);
        expect(scene.addedObjects.map(({ object, layerIndex }) => [object.oKey, layerIndex])).toEqual([[key, DRAWING_OBJECT_LAYER_INDEX]]);
        expect(scene.transformerObjects).toEqual([image]);
        expect(imageIoService.cacheWrites).toEqual([{ source: 'image-source', imageSourceType: ImageSourceType.BASE64, image: image.getNative() }]);
    });

    it('syncs hidden state when an existing image shape is refreshed', async () => {
        const { service, scene } = createHarness();
        const key = drawingKey({ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'drawing-1' });
        const image = new Image(key, { ...BASE_TRANSFORM, url: 'existing-image' });
        scene.objects.set(key, image);

        await service.renderImages(imageParam({
            hidden: true,
            locks: { noChangeAspect: false },
            transform: SECOND_TRANSFORM,
        }), scene as unknown as Scene);

        expect(image.visible).toBe(false);
        expect(image.left).toBe(50);
        expect(image.top).toBe(60);
        expect(image.width).toBe(70);
        expect(image.height).toBe(80);
        expect(image.transformerConfig?.keepRatio).toBe(false);

        await service.renderImages(imageParam({
            hidden: false,
            locks: { noChangeAspect: true },
            transform: BASE_TRANSFORM,
        }), scene as unknown as Scene);

        expect(image.visible).toBe(true);
        expect(image.transformerConfig?.keepRatio).toBe(true);
    });

    it('applies image opacity and restores the sheet default for legacy models', async () => {
        const { service, scene, univerInstanceService, registerDrawing } = createHarness();
        univerInstanceService.unitType = UniverInstanceType.UNIVER_SHEET;

        await service.renderImages(registerDrawing(imageParam({ opacity: 0.35 })), scene as unknown as Scene);

        const key = drawingKey({ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'drawing-1' });
        const image = scene.objects.get(key) as Image;
        expect(image.opacity).toBe(0.35);

        image.setOpacity(0.2);
        await service.renderImages(registerDrawing(imageParam()), scene as unknown as Scene);
        expect(image.opacity).toBe(1);
    });

    it('preserves transient document image opacity when the model has no opacity', async () => {
        const { service, scene } = createHarness();
        const key = drawingKey({ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'drawing-1' });
        const image = new Image(key, { ...BASE_TRANSFORM, opacity: 0.5, url: 'existing-image' });
        scene.objects.set(key, image);

        await service.renderImages(imageParam(), scene as unknown as Scene);

        expect(image.opacity).toBe(0.5);
    });

    it('uses cached native images instead of resolving the source again', async () => {
        const { service, scene, imageIoService, registerDrawing } = createHarness();
        const nativeImage = document.createElement('img');
        Object.defineProperty(nativeImage, 'complete', { value: true });
        Object.defineProperty(nativeImage, 'naturalWidth', { value: 1 });
        Object.defineProperty(nativeImage, 'naturalHeight', { value: 1 });
        imageIoService.cache.set(cacheKey('image-source', ImageSourceType.BASE64), nativeImage);

        await service.renderImages(registerDrawing(imageParam()), scene as unknown as Scene);

        const image = scene.objects.get(drawingKey({ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'drawing-1' })) as Image;
        expect(image.getNative()).toBe(nativeImage);
        expect(imageIoService.imageRequests).toEqual([]);
        expect(imageIoService.cacheWrites).toEqual([]);
    });

    it('loads stored and URL images through their respective services', async () => {
        const uuidCase = createHarness();
        uuidCase.imageIoService.imageUrl = 'stored-image-url';
        await uuidCase.service.renderImages(uuidCase.registerDrawing(imageParam({
            source: 'stored-image-id',
            imageSourceType: ImageSourceType.UUID,
        })), uuidCase.scene as unknown as Scene);
        const storedImage = uuidCase.scene.objects.get(drawingKey({ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'drawing-1' })) as Image;
        expect(storedImage.getProps().url).toBe('stored-image-url');
        expect(uuidCase.imageIoService.imageRequests).toEqual(['stored-image-id']);
        expect(uuidCase.imageIoService.cacheWrites).toEqual([]);

        const urlCase = createHarness();
        urlCase.urlImageService.imageUrl = 'downloaded-url-image';
        await urlCase.service.renderImages(urlCase.registerDrawing(imageParam({
            source: 'https://example.test/image.png',
            imageSourceType: ImageSourceType.URL,
        })), urlCase.scene as unknown as Scene);
        const urlImage = urlCase.scene.objects.get(drawingKey({ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'drawing-1' })) as Image;
        expect(urlImage.getProps().url).toBe('downloaded-url-image');
        expect(urlCase.urlImageService.requests).toEqual(['https://example.test/image.png']);
        expect(urlCase.imageIoService.cacheWrites).toEqual([{ source: 'https://example.test/image.png', imageSourceType: ImageSourceType.URL, image: urlImage.getNative() }]);
    });

    it('keeps URL drawings visible with their original source when downloading fails', async () => {
        const { service, scene, urlImageService, registerDrawing } = createHarness();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        urlImageService.imageError = new Error('network unavailable');

        await service.renderImages(registerDrawing(imageParam({
            source: 'https://example.test/offline.png',
            imageSourceType: ImageSourceType.URL,
        })), scene as unknown as Scene);

        const image = scene.objects.get(drawingKey({ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'drawing-1' })) as Image;
        expect(image.getProps().url).toBe('https://example.test/offline.png');
        expect(errorSpy).toHaveBeenCalledWith(urlImageService.imageError);
        errorSpy.mockRestore();
    });

    it('does not duplicate an image that appears while its source is loading', async () => {
        const { service, scene, imageIoService, registerDrawing } = createHarness();
        const key = drawingKey({ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'drawing-1' });
        const existingObject = createTransformRecorder(key);
        imageIoService.beforeResolveImage = () => scene.objects.set(key, existingObject);

        const result = await service.renderImages(registerDrawing(imageParam({
            source: 'stored-image-id',
            imageSourceType: ImageSourceType.UUID,
        })), scene as unknown as Scene);

        expect(result).toEqual([]);
        expect(scene.addedObjects).toEqual([]);
        expect(scene.objects.get(key)).toBe(existingObject);
    });

    it('updates existing image objects for each transform instead of recreating them', async () => {
        const { service, scene } = createHarness();
        const firstKey = drawingKey({ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'drawing-1' }, 0);
        const secondKey = drawingKey({ unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'drawing-1' }, 1);
        const firstObject = createTransformRecorder(firstKey);
        const secondObject = createTransformRecorder(secondKey);
        scene.objects.set(firstKey, firstObject);
        scene.objects.set(secondKey, secondObject);

        const result = await service.renderImages(imageParam({
            isMultiTransform: 1,
            transforms: [BASE_TRANSFORM, SECOND_TRANSFORM],
        }), scene as unknown as Scene);

        expect(result).toEqual([]);
        expect(firstObject.transformCalls).toEqual([BASE_TRANSFORM]);
        expect(secondObject.transformCalls).toEqual([SECOND_TRANSFORM]);
        expect(scene.addedObjects).toEqual([]);
    });

    it('skips float DOM rendering when the drawing cannot produce a scene object', () => {
        const hiddenCase = createHarness();
        hiddenCase.drawingManagerService.visible = false;
        expect(hiddenCase.service.renderFloatDom(floatDomParam(), hiddenCase.scene as unknown as Scene)).toBeUndefined();
        expect(hiddenCase.scene.getObjectKeys).toEqual([]);

        const nonDomCase = createHarness();
        expect(nonDomCase.service.renderFloatDom(floatDomParam({ drawingType: DrawingTypeEnum.DRAWING_IMAGE }), nonDomCase.scene as unknown as Scene)).toBeUndefined();
        expect(nonDomCase.scene.getObjectKeys).toEqual([]);

        const noTransformCase = createHarness();
        expect(noTransformCase.service.renderFloatDom(floatDomParam({ transform: null }), noTransformCase.scene as unknown as Scene)).toBeUndefined();
        expect(noTransformCase.scene.getObjectKeys).toEqual([]);
    });

    it('adds float DOM placeholders for every transform and respects transform permissions', () => {
        const { service, scene, drawingManagerService } = createHarness();
        drawingManagerService.orders = ['float-1', 'later'];

        const result = service.renderFloatDom(floatDomParam({
            isMultiTransform: 1,
            transforms: [BASE_TRANSFORM, SECOND_TRANSFORM],
            allowTransform: false,
        }), scene as unknown as Scene);

        const firstKey = drawingKey({ unitId: 'doc-1', subUnitId: 'doc-1', drawingId: 'float-1' }, 0);
        const secondKey = drawingKey({ unitId: 'doc-1', subUnitId: 'doc-1', drawingId: 'float-1' }, 1);
        const firstRect = scene.objects.get(firstKey) as Rect;
        const secondRect = scene.objects.get(secondKey) as Rect;

        expect(result).toEqual([firstRect, secondRect]);
        expect(firstRect).toBeInstanceOf(Rect);
        expect(firstRect.left).toBe(10);
        expect(firstRect.top).toBe(20);
        expect(firstRect.zIndex).toBe(0);
        expect(firstRect.printable).toBe(false);
        expect(secondRect.left).toBe(50);
        expect(secondRect.top).toBe(60);
        expect(scene.addedObjects.map(({ object, layerIndex }) => [object.oKey, layerIndex])).toEqual([
            [firstKey, DRAWING_OBJECT_LAYER_INDEX],
            [secondKey, DRAWING_OBJECT_LAYER_INDEX],
        ]);
        expect(scene.transformerObjects).toEqual([]);
    });

    it('updates existing float DOM placeholders and does not add stale placeholders after visibility changes', () => {
        const updateCase = createHarness();
        const key = drawingKey({ unitId: 'doc-1', subUnitId: 'doc-1', drawingId: 'float-1' });
        const existingObject = createTransformRecorder(key);
        updateCase.scene.objects.set(key, existingObject);

        const updateResult = updateCase.service.renderFloatDom(floatDomParam(), updateCase.scene as unknown as Scene);

        expect(updateResult).toEqual([]);
        expect(existingObject.transformCalls).toEqual([BASE_TRANSFORM]);
        expect(updateCase.scene.addedObjects).toEqual([]);

        const staleCase = createHarness();
        staleCase.drawingManagerService.visibleReads = [true, false];
        expect(staleCase.service.renderFloatDom(floatDomParam(), staleCase.scene as unknown as Scene)).toEqual([]);
        expect(staleCase.scene.addedObjects).toEqual([]);
    });

    it('renders drawings fetched from the drawing manager and ignores unsupported records', async () => {
        const imageCase = createHarness();
        const search = { unitId: 'book-1', subUnitId: 'sheet-1', drawingId: 'drawing-1' };
        imageCase.drawingManagerService.drawings.set(drawingKey(search), imageParam());

        const imageResult = await imageCase.service.renderDrawing(search, imageCase.scene as unknown as Scene);

        expect(imageResult).toEqual([imageCase.scene.objects.get(drawingKey(search))]);

        const missingCase = createHarness();
        expect(missingCase.service.renderDrawing(search, missingCase.scene as unknown as Scene)).toBeUndefined();

        const unsupportedCase = createHarness();
        unsupportedCase.drawingManagerService.drawings.set(drawingKey(search), { ...imageParam(), drawingType: DrawingTypeEnum.DRAWING_SHAPE });
        expect(unsupportedCase.service.renderDrawing(search, unsupportedCase.scene as unknown as Scene)).toBeUndefined();
    });

    it('opens preview images in the gallery and closes the gallery when the preview is dismissed', () => {
        const { service, galleryService } = createHarness();

        service.previewImage('drawing-1', 'preview-src', 640, 480);
        galleryService.lastOpen?.onOpenChange?.(true);
        galleryService.lastOpen?.onOpenChange?.(false);

        expect(galleryService.lastOpen?.images).toEqual(['preview-src']);
        expect(galleryService.closeCount).toBe(1);
    });

    it('renders incomplete cached images through url loading so onload can repaint', async () => {
        const { imageIoService, scene, service, registerDrawing } = createHarness();
        const incompleteImage = document.createElement('img');
        Object.defineProperty(incompleteImage, 'complete', { value: false });
        imageIoService.cache.set(cacheKey('image-source', ImageSourceType.BASE64), incompleteImage);

        await service.renderImages(registerDrawing(imageParam()), scene as unknown as Scene);

        const image = scene.addedObjects[0]?.object as Image;
        expect(image.getNative()).not.toBe(incompleteImage);
        expect(imageIoService.cacheWrites).toEqual([{ source: 'image-source', imageSourceType: ImageSourceType.BASE64, image: image.getNative() }]);
    });

    it('uses completed cached images directly', async () => {
        const { imageIoService, scene, service, registerDrawing } = createHarness();
        const completeImage = document.createElement('img');
        Object.defineProperty(completeImage, 'complete', { value: true });
        Object.defineProperty(completeImage, 'naturalWidth', { value: 1 });
        Object.defineProperty(completeImage, 'naturalHeight', { value: 1 });
        imageIoService.cache.set(cacheKey('image-source', ImageSourceType.BASE64), completeImage);

        await service.renderImages(registerDrawing(imageParam()), scene as unknown as Scene);

        const image = scene.addedObjects[0]?.object as Image;
        expect(image.getNative()).toBe(completeImage);
        expect(imageIoService.cacheWrites).toEqual([]);
    });

    it('reloads completed cached images without natural dimensions', async () => {
        const { imageIoService, scene, service, registerDrawing } = createHarness();
        const brokenCompleteImage = document.createElement('img');
        Object.defineProperty(brokenCompleteImage, 'complete', { value: true });
        Object.defineProperty(brokenCompleteImage, 'naturalWidth', { value: 0 });
        Object.defineProperty(brokenCompleteImage, 'naturalHeight', { value: 0 });
        imageIoService.cache.set(cacheKey('image-source', ImageSourceType.BASE64), brokenCompleteImage);

        await service.renderImages(registerDrawing(imageParam()), scene as unknown as Scene);

        const image = scene.addedObjects[0]?.object as Image;
        expect(image.getNative()).not.toBe(brokenCompleteImage);
        expect(imageIoService.cacheWrites).toEqual([{ source: 'image-source', imageSourceType: ImageSourceType.BASE64, image: image.getNative() }]);
    });

    it('renders docs behind-text images between page background and document text', async () => {
        const { scene, service, registerDrawing } = createHarness();

        await service.renderImages(registerDrawing(imageParam({ behindText: true } as never)), scene as unknown as Scene);

        expect(scene.addedObjects[0]?.layerIndex).toBe(DOC_DRAWING_BEHIND_TEXT_LAYER_INDEX);
    });

    it('renders Word behindDoc wrap-none images between page background and document text', async () => {
        const { scene, service, registerDrawing } = createHarness();

        await service.renderImages(registerDrawing(imageParam({
            behindDoc: BooleanNumber.TRUE,
            layoutType: PositionedObjectLayoutType.WRAP_NONE,
        } as never)), scene as unknown as Scene);

        expect(scene.addedObjects[0]?.layerIndex).toBe(DOC_DRAWING_BEHIND_TEXT_LAYER_INDEX);
    });

    it('keeps normal images on the regular drawing layer', async () => {
        const { scene, service, registerDrawing } = createHarness();

        await service.renderImages(registerDrawing(imageParam()), scene as unknown as Scene);

        expect(scene.addedObjects[0]?.layerIndex).toBe(DRAWING_OBJECT_LAYER_INDEX);
    });

    it('preserves host scene transformer keepRatio=false for historical images without explicit locks', async () => {
        const canvasSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
            return new Proxy({
                canvas: this,
                getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
                measureText: () => ({ width: 0, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 }),
            }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
        });

        const harness = createHarness();
        const renderInjector = new Injector([[ICanvasColorService, { useClass: DumbCanvasColorService }]]);
        const engine = renderInjector.createInstance(Engine, 'historical-image-engine', { elementWidth: 500, elementHeight: 400, dpr: 1 });
        const scene = renderInjector.createInstance(Scene, 'historical-image-scene', engine, { width: 500, height: 400 });
        const viewport = renderInjector.createInstance(Viewport, 'main', scene, { left: 0, top: 0, width: 500, height: 400 });
        scene.initTransformer({ keepRatio: false });
        const transformer = scene.getTransformerByCreate();

        try {
            const drawing = harness.registerDrawing(imageParam({
                transform: { left: 20, top: 20, width: 100, height: 50, angle: 0 },
            }));
            await harness.service.renderImages(drawing, scene);

            const image = scene.getObject(getDrawingShapeKeyByDrawingSearch(drawing)) as Image;
            expect(image.transformerConfig?.keepRatio).toBeUndefined();

            transformer.setSelectedControl(image);
            const controlGroup = scene.getObject(`__SpreadsheetTransformer___${image.oKey}`) as Group;
            const rbAnchor = controlGroup.getObjects().find((o) => o.oKey.includes('__SpreadsheetTransformerResizeRB__'))!;
            const makeEvent = (type: string, offsetX: number, offsetY: number) => {
                const evt = Object.assign(new PointerEvent(type, {
                    bubbles: true,
                    button: 0,
                    clientX: offsetX,
                    clientY: offsetY,
                    pointerId: 1,
                }), {
                    currentState: null,
                    deviceType: DeviceType.Mouse,
                    inputIndex: PointerInput.LeftClick,
                    previousState: null,
                });
                Object.defineProperties(evt, {
                    offsetX: { value: offsetX },
                    offsetY: { value: offsetY },
                });
                return evt;
            };

            rbAnchor.onPointerDown$.emitEvent(makeEvent('pointerdown', 120, 70));
            scene.onPointerMove$.emitEvent(makeEvent('pointermove', 180, 70));
            scene.onPointerUp$.emitEvent(makeEvent('pointerup', 180, 70));

            expect(image.width).toBeCloseTo(160, 5);
            expect(image.height).toBeCloseTo(50, 5);

            // Re-rendering with explicit lock overrides to true; clearing lock restores undefined (inheriting host false).
            await harness.service.renderImages({ ...drawing, locks: { noChangeAspect: true } }, scene);
            expect(image.transformerConfig?.keepRatio).toBe(true);

            await harness.service.renderImages(drawing, scene);
            expect(image.transformerConfig?.keepRatio).toBeUndefined();
        } finally {
            transformer.dispose();
            viewport.dispose();
            scene.dispose();
            engine.dispose();
            renderInjector.dispose();
            canvasSpy.mockRestore();
        }
    });

    it('invokes image double-click interceptors in registration order, short-circuits on true, and cleans up on dispose', () => {
        const harness = createHarness();
        const drawing = {
            unitId: 'doc-1',
            subUnitId: 'doc-1',
            drawingId: 'img-1',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
        };
        const calls: string[] = [];

        expect(harness.service.interceptImageDoubleClick(drawing)).toBe(false);

        const first = harness.service.registerImageDoubleClickInterceptor(() => {
            calls.push('first');
            return false;
        });
        const second = harness.service.registerImageDoubleClickInterceptor(() => {
            calls.push('second');
            return true;
        });
        harness.service.registerImageDoubleClickInterceptor(() => {
            calls.push('third');
            return true;
        });

        expect(harness.service.interceptImageDoubleClick(drawing)).toBe(true);
        expect(calls).toEqual(['first', 'second']);

        // Idempotent disposal removes only the disposed handler.
        second.dispose();
        second.dispose();
        calls.length = 0;
        expect(harness.service.interceptImageDoubleClick(drawing)).toBe(true);
        expect(calls).toEqual(['first', 'third']);

        first.dispose();
        harness.service.dispose();
        calls.length = 0;
        expect(harness.service.interceptImageDoubleClick(drawing)).toBe(false);
        expect(calls).toEqual([]);
    });

    it('does not resurrect a deleted or replaced image after async effect or source resolution', async () => {
        // 1. Deleted during async image effect processing (e.g. clearing a picture watermark while washout is processing).
        const effectCase = createHarness();
        const drawing = effectCase.registerDrawing(imageParam({
            luminance: { bright: 70000, contrast: -70000 },
        }));
        const cachedSource = document.createElement('img');
        Object.defineProperties(cachedSource, {
            complete: { value: true },
            naturalWidth: { value: 4 },
            naturalHeight: { value: 4 },
        });
        effectCase.imageIoService.cache.set(cacheKey('image-source', ImageSourceType.BASE64), cachedSource);
        const processedImg = document.createElement('img');
        let releaseEffect!: (img: HTMLImageElement) => void;
        effectCase.service.registerImageEffectProcessor(() => new Promise((resolve) => {
            releaseEffect = resolve;
        }));

        const pendingEffectRender = effectCase.service.renderImages(drawing, effectCase.scene as unknown as Scene);
        await Promise.resolve();
        // Clear drawing from manager and scene before async effect finishes.
        effectCase.drawingManagerService.drawings.delete(drawingKey(drawing));
        effectCase.scene.objects.clear();
        releaseEffect(processedImg);

        expect(await pendingEffectRender).toEqual([]);
        expect(effectCase.scene.addedObjects).toEqual([]);

        // 2. Deleted during async UUID image URL resolution.
        const uuidCase = createHarness();
        const uuidDrawing = uuidCase.registerDrawing(imageParam({
            source: 'pending-uuid',
            imageSourceType: ImageSourceType.UUID,
        }));
        uuidCase.imageIoService.beforeResolveImage = () => {
            uuidCase.drawingManagerService.drawings.delete(drawingKey(uuidDrawing));
        };
        expect(await uuidCase.service.renderImages(uuidDrawing, uuidCase.scene as unknown as Scene)).toEqual([]);
        expect(uuidCase.scene.addedObjects).toEqual([]);
        expect(uuidCase.imageIoService.cacheWrites).toEqual([]);

        // 3. Clearing luminance while initial effect is pending restarts creation with the live model.
        const replaceCase = createHarness();
        const oldDrawing = replaceCase.registerDrawing(imageParam({
            luminance: { bright: 70000, contrast: -70000 },
        }));
        replaceCase.imageIoService.cache.set(cacheKey('image-source', ImageSourceType.BASE64), cachedSource);
        let releaseStaleEffect!: (img: HTMLImageElement) => void;
        replaceCase.service.registerImageEffectProcessor(() => new Promise((resolve) => {
            releaseStaleEffect = resolve;
        }));
        const staleRender = replaceCase.service.renderImages(oldDrawing, replaceCase.scene as unknown as Scene);
        await Promise.resolve();
        replaceCase.registerDrawing(imageParam({ luminance: undefined }));
        releaseStaleEffect(processedImg);
        const recoveredImages = await staleRender;
        expect(recoveredImages).toHaveLength(1);
        expect(replaceCase.scene.addedObjects).toHaveLength(1);
        expect(recoveredImages![0].getNative()).toBe(cachedSource);
        expect(replaceCase.service.hasTrackedImageEffect(recoveredImages![0])).toBe(false);

        // 4. Service or scene disposed while async loading is pending.
        const disposedSceneCase = createHarness();
        const disposedDrawing = disposedSceneCase.registerDrawing(imageParam({
            source: 'disposed-uuid',
            imageSourceType: ImageSourceType.UUID,
        }));
        disposedSceneCase.imageIoService.beforeResolveImage = () => {
            disposedSceneCase.scene.onTransformChange$.complete();
        };
        expect(await disposedSceneCase.service.renderImages(disposedDrawing, disposedSceneCase.scene as unknown as Scene)).toEqual([]);
        expect(disposedSceneCase.scene.addedObjects).toEqual([]);

        // 5. Isolated print/preview scenes (`interactive: false`) still render snapshot drawings absent from manager.
        const printCase = createHarness();
        const snapshotOnlyDrawing = imageParam({
            drawingId: 'draft-preview-wm',
            source: 'draft-preview-source',
        });
        const printResult = await printCase.service.renderImages(
            snapshotOnlyDrawing,
            printCase.scene as unknown as Scene,
            { interactive: false }
        );
        expect(printResult).toHaveLength(1);
        expect(printCase.scene.addedObjects).toHaveLength(1);
    });

    it('skips attaching transformer when allowTransform is false and retries effect load after a transient failure', async () => {
        const harness = createHarness();
        const cachedSource = document.createElement('img');
        Object.defineProperties(cachedSource, {
            complete: { value: true },
            naturalWidth: { value: 40 },
            naturalHeight: { value: 20 },
            src: { value: 'data:image/png;base64,orig', configurable: true },
        });
        harness.imageIoService.cache.set(cacheKey('data:image/png;base64,orig', ImageSourceType.BASE64), cachedSource);

        const washedNative = document.createElement('img');
        Object.defineProperties(washedNative, {
            complete: { value: true },
            naturalWidth: { value: 40 },
            naturalHeight: { value: 20 },
            src: { value: 'data:image/png;base64,washed', configurable: true },
        });

        let shouldFail = true;
        harness.service.registerImageEffectProcessor(async () => (shouldFail ? null : washedNative));

        const lockedDrawing = harness.registerDrawing(imageParam({
            allowTransform: false,
            source: 'data:image/png;base64,orig',
            imageSourceType: ImageSourceType.BASE64,
            luminance: { bright: 70000, contrast: -70000 },
        }));

        // Initial render falls back to raw source when processor returns null, and does NOT attach transformer.
        const created = await harness.service.renderImages(lockedDrawing, harness.scene as unknown as Scene);
        expect(created).toHaveLength(1);
        expect(harness.scene.transformerObjects).toEqual([]);
        expect(harness.service.hasTrackedImageEffect(created![0])).toBe(false);

        // Retrying with the same render identity must still attempt the effect processor and apply washedNative.
        shouldFail = false;
        await harness.service.renderImages(lockedDrawing, harness.scene as unknown as Scene);
        expect(created![0].getNative()).toBe(washedNative);
        expect(harness.service.hasTrackedImageEffect(created![0])).toBe(true);

        // Removing luminance restores the unprocessed original bitmap and clears effect tracking.
        const unwashedDrawing = harness.registerDrawing(imageParam({
            allowTransform: false,
            source: 'data:image/png;base64,orig',
            imageSourceType: ImageSourceType.BASE64,
            luminance: undefined,
        }));
        await harness.service.renderImages(unwashedDrawing, harness.scene as unknown as Scene);
        expect(created![0].getNative()).toBe(cachedSource);
        expect(harness.service.hasTrackedImageEffect(created![0])).toBe(false);

        harness.service.dispose();
    });

    it('restarts initial creation for source changes and applies live non-bitmap updates during async loads', async () => {
        const makeReadyImage = (src: string) => {
            const img = document.createElement('img');
            Object.defineProperties(img, {
                complete: { value: true },
                naturalWidth: { value: 32 },
                naturalHeight: { value: 16 },
                src: { value: src, configurable: true },
            });
            return img;
        };

        // 1. Delayed UUID load in Sheets where source changes before the first request settles (including when the old UUID fails).
        const uuidCase = createHarness();
        uuidCase.univerInstanceService.unitType = UniverInstanceType.UNIVER_SHEET;
        const oldUuidDrawing = uuidCase.registerDrawing(imageParam({
            source: 'slow-uuid-1',
            imageSourceType: ImageSourceType.UUID,
        }));
        let releaseFirstUuid!: (url: string) => void;
        let uuidCalls = 0;
        vi.spyOn(uuidCase.imageIoService, 'getImage').mockImplementation((imageId: string) => {
            uuidCalls += 1;
            if (imageId === 'slow-uuid-1') {
                return new Promise<string>((resolve) => {
                    releaseFirstUuid = resolve;
                });
            }
            return Promise.resolve(`resolved:${imageId}`);
        });

        const pendingUuidRender = uuidCase.service.renderImages(oldUuidDrawing, uuidCase.scene as unknown as Scene);
        await Promise.resolve();
        uuidCase.registerDrawing(imageParam({
            source: 'fresh-uuid-2',
            imageSourceType: ImageSourceType.UUID,
        }));
        releaseFirstUuid('');

        const uuidResult = await pendingUuidRender;
        expect(uuidCalls).toBe(2);
        expect(uuidResult).toHaveLength(1);
        expect(uuidCase.scene.addedObjects).toHaveLength(1);
        expect(uuidResult![0].getProps().url).toBe('resolved:fresh-uuid-2');

        // 2. Non-bitmap updates (transform/opacity/srcRect/allowTransform) during pending load commit latest live model without reloading.
        const propCase = createHarness();
        const cachedSource = makeReadyImage('data:image/png;base64,orig');
        const processedImg = makeReadyImage('data:image/png;base64,washed');
        propCase.imageIoService.cache.set(cacheKey('data:image/png;base64,orig', ImageSourceType.BASE64), cachedSource);
        let releaseEffect!: (img: HTMLImageElement) => void;
        let processorCalls = 0;
        propCase.service.registerImageEffectProcessor(() => {
            processorCalls += 1;
            return new Promise((resolve) => {
                releaseEffect = resolve;
            });
        });

        const initialDrawing = propCase.registerDrawing(imageParam({
            source: 'data:image/png;base64,orig',
            imageSourceType: ImageSourceType.BASE64,
            luminance: { bright: 70000, contrast: -70000 },
            transform: BASE_TRANSFORM,
            opacity: 1,
            allowTransform: true,
        }));

        const pendingPropRender = propCase.service.renderImages(initialDrawing, propCase.scene as unknown as Scene);
        await Promise.resolve();
        const updatedSrcRect = { left: 1, top: 2, right: 3, bottom: 4 };
        propCase.registerDrawing(imageParam({
            source: 'data:image/png;base64,orig',
            imageSourceType: ImageSourceType.BASE64,
            luminance: { bright: 70000, contrast: -70000 },
            transform: SECOND_TRANSFORM,
            opacity: 0.4,
            srcRect: updatedSrcRect,
            prstGeom: 'ellipse',
            allowTransform: false,
        }));
        releaseEffect(processedImg);

        const propResult = await pendingPropRender;
        expect(processorCalls).toBe(1);
        expect(propResult).toHaveLength(1);
        expect(propResult![0].getNative()).toBe(processedImg);
        expect(propResult![0].left).toBe(SECOND_TRANSFORM.left);
        expect(propResult![0].opacity).toBe(0.4);
        expect(propResult![0].srcRect).toEqual(updatedSrcRect);
        expect(propResult![0].prstGeom).toBe('ellipse');
        expect(propCase.scene.transformerObjects).toEqual([]);
    });

    it('keeps repeated header image positions and bitmaps intact when an earlier delayed effect render is superseded', async () => {
        const harness = createHarness();
        const cachedSource = document.createElement('img');
        Object.defineProperties(cachedSource, {
            complete: { value: true },
            naturalWidth: { value: 40 },
            naturalHeight: { value: 20 },
            src: { value: 'data:image/png;base64,header-orig', configurable: true },
        });
        const washedImg = document.createElement('img');
        Object.defineProperties(washedImg, {
            complete: { value: true },
            naturalWidth: { value: 40 },
            naturalHeight: { value: 20 },
            src: { value: 'data:image/png;base64,header-washed', configurable: true },
        });
        harness.imageIoService.cache.set(cacheKey('data:image/png;base64,header-orig', ImageSourceType.BASE64), cachedSource);

        let releaseDelayedEffect!: (img: HTMLImageElement) => void;
        harness.service.registerImageEffectProcessor(() => new Promise((resolve) => {
            releaseDelayedEffect = resolve;
        }));

        const initialTransforms = [
            { ...BASE_TRANSFORM, left: 10 },
            { ...BASE_TRANSFORM, left: 50 },
        ];
        const movedTransforms = [
            { ...BASE_TRANSFORM, left: 80 },
            { ...BASE_TRANSFORM, left: 120 },
        ];

        const initialDrawing = harness.registerDrawing(imageParam({
            source: 'data:image/png;base64,header-orig',
            imageSourceType: ImageSourceType.BASE64,
            isMultiTransform: 1,
            transform: initialTransforms[0],
            transforms: initialTransforms,
            luminance: undefined,
        }));
        const created = await harness.service.renderImages(initialDrawing, harness.scene as unknown as Scene);
        expect(created).toHaveLength(2);
        const [firstImage, secondImage] = created!;
        expect([firstImage.left, secondImage.left]).toEqual([10, 50]);

        // Request [80, 120] with a delayed effect, then revert to [10, 50] before the effect resolves.
        const movedDrawing = harness.registerDrawing(imageParam({
            source: 'data:image/png;base64,header-orig',
            imageSourceType: ImageSourceType.BASE64,
            isMultiTransform: 1,
            transform: movedTransforms[0],
            transforms: movedTransforms,
            luminance: { bright: 70000, contrast: -70000 },
        }));
        const supersededRender = harness.service.renderImages(movedDrawing, harness.scene as unknown as Scene);
        await Promise.resolve();

        const revertedDrawing = harness.registerDrawing(imageParam({
            source: 'data:image/png;base64,header-orig',
            imageSourceType: ImageSourceType.BASE64,
            isMultiTransform: 1,
            transform: initialTransforms[0],
            transforms: initialTransforms,
            luminance: undefined,
        }));
        await harness.service.renderImages(revertedDrawing, harness.scene as unknown as Scene);

        releaseDelayedEffect(washedImg);
        await supersededRender;

        expect([firstImage.left, secondImage.left]).toEqual([10, 50]);
        expect(firstImage.getNative()).toBe(cachedSource);
        expect(secondImage.getNative()).toBe(cachedSource);
        expect(harness.service.hasTrackedImageEffect(firstImage)).toBe(false);
        expect(harness.service.hasTrackedImageEffect(secondImage)).toBe(false);

        // Also guard when the live model reverts without issuing a second renderImages call.
        const movedAgain = harness.registerDrawing(movedDrawing);
        const staleWithoutSecondRender = harness.service.renderImages(movedAgain, harness.scene as unknown as Scene);
        await Promise.resolve();
        harness.registerDrawing(revertedDrawing);
        releaseDelayedEffect(washedImg);
        await staleWithoutSecondRender;

        expect([firstImage.left, secondImage.left]).toEqual([10, 50]);
        expect(firstImage.getNative()).toBe(cachedSource);
        expect(secondImage.getNative()).toBe(cachedSource);

        harness.service.dispose();
    });

    it('invalidates cached and in-flight image effects when processors are removed or re-registered', async () => {
        const harness = createHarness();
        const makeReadyImage = (src: string) => {
            const img = document.createElement('img');
            Object.defineProperties(img, {
                complete: { value: true },
                naturalWidth: { value: 40 },
                naturalHeight: { value: 20 },
                src: { value: src, configurable: true },
            });
            return img;
        };

        const originalImg = makeReadyImage('data:image/png;base64,orig');
        const effectImgA = makeReadyImage('data:image/png;base64,effect-a');
        const effectImgB = makeReadyImage('data:image/png;base64,effect-b');
        const staleEffectImg = makeReadyImage('data:image/png;base64,effect-stale');
        harness.imageIoService.cache.set(cacheKey('data:image/png;base64,orig', ImageSourceType.BASE64), originalImg);

        const drawing = harness.registerDrawing(imageParam({
            source: 'data:image/png;base64,orig',
            imageSourceType: ImageSourceType.BASE64,
            luminance: { bright: 70000, contrast: -70000 },
        }));

        // 1. Render with processor A, then remove processor A and redraw with the same source + luminance.
        const disposeA = harness.service.registerImageEffectProcessor(() => effectImgA);
        const created = await harness.service.renderImages(drawing, harness.scene as unknown as Scene);
        const image = created![0];
        expect(image.getNative()).toBe(effectImgA);
        expect(harness.service.hasTrackedImageEffect(image)).toBe(true);

        disposeA();
        await harness.service.renderImages(drawing, harness.scene as unknown as Scene);
        expect(image.getNative()).toBe(originalImg);
        expect(harness.service.hasTrackedImageEffect(image)).toBe(false);

        // 2. Re-register a delayed processor C, remove it while in flight, register processor B, and ensure late C cannot overwrite B.
        let releaseStaleC!: (img: HTMLImageElement) => void;
        const disposeC = harness.service.registerImageEffectProcessor(() => new Promise((resolve) => {
            releaseStaleC = resolve;
        }));
        const pendingC = harness.service.renderImages(drawing, harness.scene as unknown as Scene);
        await Promise.resolve();

        disposeC();
        const disposeB = harness.service.registerImageEffectProcessor(() => effectImgB);
        await harness.service.renderImages(drawing, harness.scene as unknown as Scene);
        expect(image.getNative()).toBe(effectImgB);
        expect(harness.service.hasTrackedImageEffect(image)).toBe(true);

        releaseStaleC(staleEffectImg);
        await pendingC;
        expect(image.getNative()).toBe(effectImgB);
        expect(harness.service.hasTrackedImageEffect(image)).toBe(true);

        // 3. Removing processor B while a pending render of B is in flight cannot overwrite the restored original.
        disposeB();
        await harness.service.renderImages(drawing, harness.scene as unknown as Scene);
        expect(image.getNative()).toBe(originalImg);

        let releaseLateB!: (img: HTMLImageElement) => void;
        const disposeLateB = harness.service.registerImageEffectProcessor(() => new Promise((resolve) => {
            releaseLateB = resolve;
        }));
        const pendingLateB = harness.service.renderImages(drawing, harness.scene as unknown as Scene);
        await Promise.resolve();
        disposeLateB();
        releaseLateB(staleEffectImg);
        await pendingLateB;
        expect(image.getNative()).toBe(originalImg);
        expect(harness.service.hasTrackedImageEffect(image)).toBe(false);

        harness.service.dispose();
    });
});

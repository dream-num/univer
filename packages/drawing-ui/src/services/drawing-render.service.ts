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

import type { IDisposable, IDrawingParam, IDrawingSearch, Workbook } from '@univerjs/core';
import type { IDocFloatDomData, IImageData } from '@univerjs/drawing';
import type { BaseObject, IImageProps, IRectProps, Scene } from '@univerjs/engine-render';
import {
    BooleanNumber,
    Disposable,
    DrawingTypeEnum,
    IImageIoService,
    ImageSourceType,
    Inject,
    IUniverInstanceService,
    IURLImageService,
    PositionedObjectLayoutType,
    toDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import {
    getDrawingShapeKeyByDrawingSearch,
    IDrawingManagerService,
    isDrawingTransformLocked,
    normalizeImageOpacity,
} from '@univerjs/drawing';
import { DRAWING_OBJECT_LAYER_INDEX, Image, Rect } from '@univerjs/engine-render';
import { IGalleryService } from '@univerjs/ui';
import { syncDrawingKeepRatio } from '../common/drawing-keep-ratio';
import { insertGroupObject } from '../controllers/utils';
import { OleObject } from '../views/ole/ole-object';
import { DrawingImageClipService } from './drawing-image-clip.service';
import { OleUIService } from './ole-ui.service';

// const IMAGE_VIEWER_DROPDOWN_PADDING = 50;

interface IDrawingTransformStateWithClipBounds {
    clipBounds?: { left: number; top: number; width: number; height: number } | null;
}

type IDrawingParamWithBehindText = (Partial<IDrawingParam> | Partial<IImageData>) & {
    behindText?: boolean | BooleanNumber;
    behindDoc?: BooleanNumber;
    layoutType?: PositionedObjectLayoutType;
    docxHeaderFooterDrawing?: boolean;
};

export const DOC_DRAWING_BEHIND_TEXT_LAYER_INDEX = 1;

export function getDrawingRenderLayerIndex(param: IDrawingParamWithBehindText): number {
    return param.behindText === true || param.behindText === BooleanNumber.TRUE
        || (param.layoutType === PositionedObjectLayoutType.WRAP_NONE && param.behindDoc === BooleanNumber.TRUE)
        ? DOC_DRAWING_BEHIND_TEXT_LAYER_INDEX
        : DRAWING_OBJECT_LAYER_INDEX;
}

export function ensureDrawingRenderLayer(scene: Scene, object: BaseObject, param: IDrawingParamWithBehindText): void {
    const layerIndex = getDrawingRenderLayerIndex(param);
    if (object.layer == null || object.layer.zIndex === layerIndex) {
        return;
    }

    scene.removeObject(object);
    scene.addObject(object, layerIndex);
}

function isRenderableImageCache(image: HTMLImageElement | null | undefined | void): image is HTMLImageElement {
    return image?.complete === true && image.naturalWidth > 0 && image.naturalHeight > 0;
}

/** Produces an image for rendering or returns a nullish value to leave the image unchanged. */
export type DrawingImageEffectProcessor = (
    imageParam: IImageData,
    source: HTMLImageElement
) => Promise<HTMLImageElement | null | undefined> | HTMLImageElement | null | undefined;

export type DrawingImageDoubleClickInterceptor = (drawing: IDrawingParam) => boolean;

interface IRenderingImageIdentity {
    appliedIdentity?: string;
    hasEffect: boolean;
    pendingGeneration: number;
}

function getImageRenderIdentity(imageParam: IImageData): string {
    const lum = imageParam.luminance;
    return `${imageParam.imageSourceType}\u001F${imageParam.source}\u001F${lum?.bright ?? ''}\u001F${lum?.contrast ?? ''}`;
}

function isSceneDisposed(scene: Scene): boolean {
    return scene.onTransformChange$?.isStopped === true;
}

function loadHtmlImage(url: string): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
        if (typeof document === 'undefined') {
            resolve(null);
            return;
        }
        const img = document.createElement('img');
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
    });
}

export class DrawingRenderService extends Disposable {
    private readonly _imageEffectProcessors = new Set<DrawingImageEffectProcessor>();
    private readonly _imageDoubleClickInterceptors = new Set<DrawingImageDoubleClickInterceptor>();
    private readonly _renderedImageIdentities = new WeakMap<Image, IRenderingImageIdentity>();
    private readonly _pendingCreateGenerations = new WeakMap<Scene, Map<string, number>>();

    constructor(
        @IDrawingManagerService private readonly _drawingManagerService: IDrawingManagerService,
        @IImageIoService private readonly _imageIoService: IImageIoService,
        @IGalleryService private readonly _galleryService: IGalleryService,
        @IURLImageService private readonly _urlImageService: IURLImageService,
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(DrawingImageClipService) private readonly _drawingImageClipService: DrawingImageClipService,
        @Inject(OleUIService) private readonly _oleUI: OleUIService
    ) {
        super();
    }

    override dispose(): void {
        this._imageEffectProcessors.clear();
        this._imageDoubleClickInterceptors.clear();
        super.dispose();
    }

    /**
     * Registers a display effect without changing the stored image source.
     * @returns A function that removes this processor from subsequent renders.
     */
    registerImageEffectProcessor(processor: DrawingImageEffectProcessor): () => void {
        this._imageEffectProcessors.add(processor);
        return () => {
            this._imageEffectProcessors.delete(processor);
        };
    }

    /**
     * Registers an opt-in interceptor for image double-click preview handling.
     * Handlers run in registration order; the first handler returning `true` short-circuits
     * and suppresses the default image gallery preview.
     */
    registerImageDoubleClickInterceptor(handler: DrawingImageDoubleClickInterceptor): IDisposable {
        this._imageDoubleClickInterceptors.add(handler);
        return toDisposable(() => {
            this._imageDoubleClickInterceptors.delete(handler);
        });
    }

    /**
     * Runs registered image double-click interceptors in registration order.
     * Returns `true` if any interceptor handled the event and suppressed the default gallery.
     */
    interceptImageDoubleClick(drawing: IDrawingParam): boolean {
        for (const handler of this._imageDoubleClickInterceptors) {
            if (handler(drawing) === true) {
                return true;
            }
        }
        return false;
    }

    /** Returns whether the given rendered image currently holds a processor-derived effect bitmap. */
    hasTrackedImageEffect(image: Image): boolean {
        return this._renderedImageIdentities.get(image)?.hasEffect === true;
    }

    /** Clears the applied render identity after an external direct bitmap mutation so future renders re-evaluate. */
    invalidateImageRenderIdentity(image: Image): void {
        const tracked = this._renderedImageIdentities.get(image);
        if (tracked) {
            this._renderedImageIdentities.set(image, {
                appliedIdentity: undefined,
                hasEffect: false,
                pendingGeneration: tracked.pendingGeneration + 1,
            });
        }
    }

    private async _resolveImageUrl(source: string, imageSourceType: ImageSourceType): Promise<{ url?: string; shouldCache: boolean }> {
        if (imageSourceType === ImageSourceType.UUID) {
            try {
                return { url: await this._imageIoService.getImage(source), shouldCache: false };
            } catch (error) {
                console.error(error);
                return { shouldCache: false };
            }
        }
        if (imageSourceType === ImageSourceType.URL) {
            try {
                return { url: await this._urlImageService.getImage(source), shouldCache: true };
            } catch (error) {
                console.error(error);
                return { url: source, shouldCache: true };
            }
        }
        return { url: source, shouldCache: true };
    }

    private async _applyImageEffects(
        imageParam: IImageData,
        original: HTMLImageElement
    ): Promise<{ image: HTMLImageElement; effectApplied: boolean }> {
        let current = original;
        let effectApplied = false;
        for (const processor of this._imageEffectProcessors) {
            const processed = await processor(imageParam, current);
            if (processed) {
                current = processed;
                effectApplied = true;
            }
        }
        return { image: current, effectApplied };
    }

    private async _loadImageForEffect(
        imageParam: IImageData
    ): Promise<{ image: HTMLImageElement; effectApplied: boolean } | null> {
        const { source, imageSourceType } = imageParam;
        let original: HTMLImageElement | null = null;
        const cached = this._imageIoService.getImageSourceCache(source, imageSourceType);
        if (isRenderableImageCache(cached)) {
            original = cached;
        } else {
            const { url, shouldCache } = await this._resolveImageUrl(source, imageSourceType);
            if (!url) {
                return null;
            }
            original = await loadHtmlImage(url);
            if (original && shouldCache) {
                this._imageIoService.addImageSourceCache(source, imageSourceType, original);
            }
        }
        if (!original) {
            return null;
        }
        if (imageParam.luminance == null || this._imageEffectProcessors.size === 0) {
            return { image: original, effectApplied: false };
        }
        return this._applyImageEffects(imageParam, original);
    }

    private _beginPendingCreate(scene: Scene, imageShapeKey: string): number {
        let sceneGenerations = this._pendingCreateGenerations.get(scene);
        if (!sceneGenerations) {
            sceneGenerations = new Map();
            this._pendingCreateGenerations.set(scene, sceneGenerations);
        }
        const generation = (sceneGenerations.get(imageShapeKey) ?? 0) + 1;
        sceneGenerations.set(imageShapeKey, generation);
        return generation;
    }

    private _isLatestPendingCreate(scene: Scene, imageShapeKey: string, generation: number): boolean {
        return this._pendingCreateGenerations.get(scene)?.get(imageShapeKey) === generation;
    }

    private _finishPendingCreate(scene: Scene, imageShapeKey: string, generation: number): void {
        const sceneGenerations = this._pendingCreateGenerations.get(scene);
        if (sceneGenerations?.get(imageShapeKey) === generation) {
            sceneGenerations.delete(imageShapeKey);
        }
    }

    private _isInteractiveDrawingStillCurrent(
        imageParam: IImageData,
        renderIdentity: string,
        index: number,
        options?: { allowInactiveSheet?: boolean; interactive?: boolean }
    ): boolean {
        if (options?.interactive === false) {
            return true;
        }
        if (!this._drawingManagerService.getDrawingVisible()) {
            return false;
        }
        const { unitId, subUnitId, drawingId, drawingType, isMultiTransform } = imageParam;
        const current = this._drawingManagerService.getDrawingByParam({ unitId, subUnitId, drawingId }) as IImageData | undefined;
        if (!current || current.drawingType !== drawingType || getImageRenderIdentity(current) !== renderIdentity) {
            return false;
        }
        if (isMultiTransform && current.isMultiTransform && current.transforms && index >= current.transforms.length) {
            return false;
        }
        return true;
    }

    // eslint-disable-next-line max-lines-per-function, complexity
    async renderImages(imageParam: IImageData, scene: Scene, options?: { allowInactiveSheet?: boolean; interactive?: boolean }) {
        const {
            transform: singleTransform,
            drawingType,
            source,
            imageSourceType,
            srcRect,
            prstGeom,
            groupId,
            unitId,
            subUnitId,
            drawingId,
            isMultiTransform,
            transforms: multiTransforms,
            adjustValues,
            hidden,
            opacity,
        } = imageParam;
        const { docxHeaderFooterDrawing, layoutType } = imageParam as IImageData & {
            docxHeaderFooterDrawing?: boolean;
            layoutType?: PositionedObjectLayoutType;
        };

        if (drawingType !== DrawingTypeEnum.DRAWING_IMAGE && drawingType !== DrawingTypeEnum.DRAWING_OLE) {
            return;
        }

        if (!this._drawingManagerService.getDrawingVisible()) {
            return;
        }

        // Isolated print scenes may target a worksheet that is not active in the editor.
        if (!options?.allowInactiveSheet && this._univerInstanceService.getUnitType(unitId) === UniverInstanceType.UNIVER_SHEET && subUnitId !== this._getActiveSheetId()) {
            return;
        }

        if (singleTransform == null) {
            return;
        }

        const transforms = isMultiTransform && multiTransforms ? multiTransforms : [singleTransform];
        const images = [];

        for (const transform of transforms) {
            const { left, top, width, height, angle, flipX, flipY, skewX, skewY } = transform;
            const index = transforms.indexOf(transform);
            const imageShapeKey = getDrawingShapeKeyByDrawingSearch({ unitId, subUnitId, drawingId }, isMultiTransform ? index : undefined);

            const imageShape = scene.getObject(imageShapeKey);
            const renderIdentity = getImageRenderIdentity(imageParam);
            if (imageShape != null) {
                imageShape.transformByState({ left, top, width, height, angle, flipX, flipY, skewX, skewY });
                syncDrawingKeepRatio(imageShape, imageParam);
                if (drawingType === DrawingTypeEnum.DRAWING_OLE) {
                    imageShape.transformerConfig = { ...imageShape.transformerConfig, rotateEnabled: false };
                }
                (imageShape as Image).setClipBounds?.((transform as IDrawingTransformStateWithClipBounds).clipBounds);
                if (this._univerInstanceService.getUnitType(unitId) === UniverInstanceType.UNIVER_SHEET || opacity !== undefined) {
                    (imageShape as Image).setOpacity(normalizeImageOpacity(opacity));
                }
                if ('hidden' in imageParam) {
                    hidden ? imageShape.hide() : imageShape.show();
                }
                ensureDrawingRenderLayer(scene, imageShape, imageParam as IDrawingParamWithBehindText);
                if (drawingType === DrawingTypeEnum.DRAWING_IMAGE && imageShape instanceof Image) {
                    const tracked = this._renderedImageIdentities.get(imageShape);
                    if (tracked && tracked.appliedIdentity !== renderIdentity) {
                        const generation = tracked.pendingGeneration + 1;
                        this._renderedImageIdentities.set(imageShape, {
                            ...tracked,
                            pendingGeneration: generation,
                        });
                        const effectRequested = imageParam.luminance != null && this._imageEffectProcessors.size > 0;
                        const loaded = await this._loadImageForEffect(imageParam);
                        const latest = this._renderedImageIdentities.get(imageShape);
                        if (
                            loaded &&
                            !this._disposed &&
                            !isSceneDisposed(scene) &&
                            latest?.pendingGeneration === generation &&
                            scene.getObject(imageShapeKey) === imageShape &&
                            this._isInteractiveDrawingStillCurrent(imageParam, renderIdentity, index, options)
                        ) {
                            imageShape.setNative(loaded.image);
                            this._renderedImageIdentities.set(imageShape, {
                                appliedIdentity: effectRequested && !loaded.effectApplied ? undefined : renderIdentity,
                                hasEffect: loaded.effectApplied,
                                pendingGeneration: generation,
                            });
                        }
                    }
                }
                continue;
            }

            if (
                this._disposed ||
                isSceneDisposed(scene) ||
                !this._isInteractiveDrawingStillCurrent(imageParam, renderIdentity, index, options)
            ) {
                continue;
            }

            const orders = this._drawingManagerService.getDrawingOrder(unitId, subUnitId);
            const zIndex = orders.indexOf(drawingId);
            const imageConfig: IImageProps = {
                ...transform,
                opacity: normalizeImageOpacity(opacity),
                zIndex: zIndex === -1 ? (orders.length - 1) : zIndex,
            };
            let shouldBeCache = false;
            let effectRequested = false;
            let effectApplied = false;
            const createGeneration = this._beginPendingCreate(scene, imageShapeKey);
            try {
                if (drawingType !== DrawingTypeEnum.DRAWING_OLE) {
                    if (this._imageEffectProcessors.size > 0 && imageParam.luminance != null) {
                        effectRequested = true;
                        const loaded = await this._loadImageForEffect(imageParam);
                        if (loaded) {
                            imageConfig.image = loaded.image;
                            effectApplied = loaded.effectApplied;
                        } else {
                            const resolved = await this._resolveImageUrl(source, imageSourceType);
                            if (!resolved.url) {
                                continue;
                            }
                            imageConfig.url = resolved.url;
                            shouldBeCache = resolved.shouldCache;
                        }
                    } else {
                        const imageNativeCache = this._imageIoService.getImageSourceCache(source, imageSourceType);

                        if (isRenderableImageCache(imageNativeCache)) {
                            imageConfig.image = imageNativeCache;
                        } else {
                            const resolved = await this._resolveImageUrl(source, imageSourceType);
                            if (!resolved.url) {
                                continue;
                            }
                            imageConfig.url = resolved.url;
                            shouldBeCache = resolved.shouldCache;
                        }
                    }
                }

                if (
                    this._disposed ||
                    isSceneDisposed(scene) ||
                    !this._isLatestPendingCreate(scene, imageShapeKey, createGeneration) ||
                    !this._isInteractiveDrawingStillCurrent(imageParam, renderIdentity, index, options)
                ) {
                    continue;
                }

                const shouldWaitForInlineTransform =
                    options?.interactive !== false && docxHeaderFooterDrawing === true && layoutType === PositionedObjectLayoutType.INLINE;
                if (hidden || shouldWaitForInlineTransform) {
                    imageConfig.visible = false;
                }

                if (scene.getObject(imageShapeKey)) {
                    // The image maybe already added  in the time we are getting  the source of the image
                    continue;
                }

                imageConfig.printable = true;
                const image = drawingType === DrawingTypeEnum.DRAWING_OLE
                    ? new OleObject(imageShapeKey, imageConfig)
                    : new Image(imageShapeKey, imageConfig);
                if (drawingType === DrawingTypeEnum.DRAWING_IMAGE) {
                    this._renderedImageIdentities.set(image, {
                        appliedIdentity: effectRequested && !effectApplied ? undefined : renderIdentity,
                        hasEffect: effectApplied,
                        pendingGeneration: 1,
                    });
                }
                syncDrawingKeepRatio(image, imageParam);
                image.setClipService(this._drawingImageClipService);
                if (shouldBeCache) {
                    this._imageIoService.addImageSourceCache(source, imageSourceType, image.getNative());
                }

                scene.addObject(image, getDrawingRenderLayerIndex(imageParam as IDrawingParamWithBehindText));
                this._oleUI.bindObject(image, imageParam, options?.interactive !== false);
                if (this._drawingManagerService.getDrawingEditable() && !isDrawingTransformLocked(imageParam)) {
                    scene.attachTransformerTo(image);
                }

                groupId && insertGroupObject({ drawingId: groupId, unitId, subUnitId }, image, scene, this._drawingManagerService, isMultiTransform ? index : undefined);

                if (prstGeom != null) {
                    image.setPrstGeom(prstGeom);
                }
                if (adjustValues != null) {
                    image.setPrstGeomAdjValues(adjustValues);
                }
                if (srcRect != null) {
                    image.setSrcRect(srcRect);
                }

                images.push(image);
            } finally {
                this._finishPendingCreate(scene, imageShapeKey, createGeneration);
            }
        }

        return images;
    }

    private _getActiveSheetId(): string | undefined {
        return this._univerInstanceService
            .getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)
            ?.getActiveSheet()
            ?.getSheetId();
    }

    renderFloatDom(param: IDocFloatDomData, scene: Scene) {
        const {
            transform: singleTransform,
            drawingType,
            groupId,
            unitId,
            subUnitId,
            drawingId,
            isMultiTransform,
            transforms: multiTransforms,
        } = param;
        if (drawingType !== DrawingTypeEnum.DRAWING_DOM) {
            return;
        }

        if (!this._drawingManagerService.getDrawingVisible()) {
            return;
        }

        if (singleTransform == null) {
            return;
        }

        const transforms = isMultiTransform && multiTransforms ? multiTransforms : [singleTransform];

        const rects = [];
        for (const transform of transforms) {
            const { left, top, width, height, angle, flipX, flipY, skewX, skewY } = transform;
            const index = transforms.indexOf(transform);
            const imageShapeKey = getDrawingShapeKeyByDrawingSearch({ unitId, subUnitId, drawingId }, isMultiTransform ? index : undefined);
            const imageShape = scene.getObject(imageShapeKey);

            if (imageShape != null) {
                imageShape.transformByState({ left, top, width, height, angle, flipX, flipY, skewX, skewY });
                continue;
            }

            const orders = this._drawingManagerService.getDrawingOrder(unitId, subUnitId);
            const zIndex = orders.indexOf(drawingId);
            const rectConfig: IRectProps = { ...transform, zIndex: zIndex === -1 ? (orders.length - 1) : zIndex };

            if (scene.getObject(imageShapeKey)) {
                // The image maybe already added  in the time we are getting  the source of the image
                continue;
            }

            rectConfig.printable = false;
            const rect = new Rect(imageShapeKey, rectConfig);

            if (!this._drawingManagerService.getDrawingVisible()) {
                continue;
            }

            scene.addObject(rect, DRAWING_OBJECT_LAYER_INDEX);
            if (this._drawingManagerService.getDrawingEditable() && param.allowTransform !== false) {
                scene.attachTransformerTo(rect);
            }

            groupId && insertGroupObject({ drawingId: groupId, unitId, subUnitId }, rect, scene, this._drawingManagerService);
            rects.push(rect);
        }

        return rects;
    }

    renderDrawing(param: IDrawingSearch, scene: Scene, options?: { allowInactiveSheet?: boolean; interactive?: boolean }) {
        const drawingParam = this._drawingManagerService.getDrawingByParam(param);
        if (drawingParam == null) {
            return;
        }

        switch (drawingParam.drawingType) {
            case DrawingTypeEnum.DRAWING_IMAGE:
            case DrawingTypeEnum.DRAWING_OLE:
                return this.renderImages(drawingParam as IImageData, scene, options);
            default:
        }
    }

    previewImage(key: string, src: string, width: number, height: number) {
        // const dialogId = `${key}-viewer-dialog`;

        // const screenWidth = window.innerWidth - IMAGE_VIEWER_DROPDOWN_PADDING;
        // const screenHeight = window.innerHeight - IMAGE_VIEWER_DROPDOWN_PADDING;

        // const adjustSize = this._adjustImageSize(width, height, screenWidth, screenHeight);
        this._galleryService.open({
            images: [src],
            onOpenChange: (open) => {
                if (!open) {
                    this._galleryService.close();
                }
            },
        });
    }

    private _adjustImageSize(nativeWidth: number, nativeHeight: number, screenWidth: number, screenHeight: number) {
        // Use native size if the image is smaller than the screen
        if (nativeWidth <= screenWidth && nativeHeight <= screenHeight) {
            return {
                width: nativeWidth,
                height: nativeHeight,
            };
        }

        // Calculate scale ratios
        const widthRatio = screenWidth / nativeWidth;
        const heightRatio = screenHeight / nativeHeight;
        const scale = Math.min(widthRatio, heightRatio); // Choose the smaller ratio to ensure the image fits within the screen

        // Return new dimensions
        return {
            width: Math.floor(nativeWidth * scale),
            height: Math.floor(nativeHeight * scale),
        };
    }
}

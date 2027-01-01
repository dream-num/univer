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

import type { IDisposable, IDrawingParam, IDrawingSearch, ITransformState, Nullable, Workbook } from '@univerjs/core';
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

interface IEffectiveBitmapSpec {
    readonly imageSourceType: ImageSourceType;
    readonly source: string;
    readonly hasEffectInput: boolean;
    readonly bright: number | undefined;
    readonly contrast: number | undefined;
    readonly processorVersion: number | undefined;
}

interface IRenderedImageState {
    appliedBitmapSpec?: IEffectiveBitmapSpec;
    hasEffect: boolean;
    invalidationVersion: number;
}

type IPreparedImageAsset =
    | { kind: 'ole' }
    | {
        kind: 'bitmap';
        image: HTMLImageElement;
        effectRequested: boolean;
        effectApplied: boolean;
        shouldBeCache: boolean;
    }
    | {
        kind: 'url';
        url: string;
        effectRequested: boolean;
        effectApplied: false;
        shouldBeCache: boolean;
    }
    | {
        kind: 'failed';
        effectRequested: boolean;
    };

function hasImageEffectInput(imageParam: IImageData): boolean {
    return imageParam.luminance != null;
}

function createEffectiveBitmapSpec(imageParam: IImageData, processorVersion: number): IEffectiveBitmapSpec {
    const hasEffectInput = hasImageEffectInput(imageParam);
    const lum = imageParam.luminance;
    return {
        imageSourceType: imageParam.imageSourceType,
        source: imageParam.source,
        hasEffectInput,
        bright: lum?.bright,
        contrast: lum?.contrast,
        processorVersion: hasEffectInput ? processorVersion : undefined,
    };
}

function isSameEffectiveBitmapSpec(a: IEffectiveBitmapSpec | undefined, b: IEffectiveBitmapSpec): boolean {
    return a != null
        && a.imageSourceType === b.imageSourceType
        && a.source === b.source
        && a.hasEffectInput === b.hasEffectInput
        && Object.is(a.bright, b.bright)
        && Object.is(a.contrast, b.contrast)
        && a.processorVersion === b.processorVersion;
}

function getDrawingTransforms(imageParam: IImageData): Array<Nullable<ITransformState>> {
    if (imageParam.isMultiTransform && imageParam.transforms) {
        return imageParam.transforms;
    }
    return imageParam.transform == null ? [] : [imageParam.transform];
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
    private _imageEffectProcessorVersion = 0;
    private readonly _imageEffectProcessors = new Set<DrawingImageEffectProcessor>();
    private readonly _imageDoubleClickInterceptors = new Set<DrawingImageDoubleClickInterceptor>();
    private readonly _renderedImageStates = new WeakMap<Image, IRenderedImageState>();
    private readonly _renderGenerations = new WeakMap<Scene, Map<string, number>>();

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
        if (this._imageEffectProcessors.size > 0) {
            this._imageEffectProcessors.clear();
            this._imageEffectProcessorVersion += 1;
        }
        this._imageDoubleClickInterceptors.clear();
        super.dispose();
    }

    /**
     * Registers a display effect without changing the stored image source.
     * @returns A function that removes this processor from subsequent renders.
     */
    registerImageEffectProcessor(processor: DrawingImageEffectProcessor): () => void {
        if (!this._imageEffectProcessors.has(processor)) {
            this._imageEffectProcessors.add(processor);
            this._imageEffectProcessorVersion += 1;
        }
        return () => {
            if (this._imageEffectProcessors.delete(processor)) {
                this._imageEffectProcessorVersion += 1;
            }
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
        return this._renderedImageStates.get(image)?.hasEffect === true;
    }

    /** Clears the applied render identity after an external direct bitmap mutation so future renders re-evaluate. */
    invalidateImageRenderIdentity(image: Image): void {
        const tracked = this._renderedImageStates.get(image);
        if (tracked) {
            this._renderedImageStates.set(image, {
                appliedBitmapSpec: undefined,
                hasEffect: false,
                invalidationVersion: tracked.invalidationVersion + 1,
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
        if (!hasImageEffectInput(imageParam) || this._imageEffectProcessors.size === 0) {
            return { image: original, effectApplied: false };
        }
        return this._applyImageEffects(imageParam, original);
    }

    private _beginDrawingRender(scene: Scene, drawingRenderKey: string): number {
        let sceneGenerations = this._renderGenerations.get(scene);
        if (!sceneGenerations) {
            sceneGenerations = new Map();
            this._renderGenerations.set(scene, sceneGenerations);
        }
        const generation = (sceneGenerations.get(drawingRenderKey) ?? 0) + 1;
        sceneGenerations.set(drawingRenderKey, generation);
        return generation;
    }

    private _isLatestDrawingRender(scene: Scene, drawingRenderKey: string, generation: number): boolean {
        return this._renderGenerations.get(scene)?.get(drawingRenderKey) === generation;
    }

    private _getLiveInteractiveDrawing(imageParam: IImageData): IImageData | null {
        if (!this._drawingManagerService.getDrawingVisible()) {
            return null;
        }
        const { unitId, subUnitId, drawingId, drawingType } = imageParam;
        const current = this._drawingManagerService.getDrawingByParam({ unitId, subUnitId, drawingId }) as IImageData | undefined;
        if (!current || current.drawingType !== drawingType || current.transform == null) {
            return null;
        }
        return current;
    }

    private _hasMissingSceneInstances(imageParam: IImageData, scene: Scene): boolean {
        const { unitId, subUnitId, drawingId, isMultiTransform } = imageParam;
        const transforms = getDrawingTransforms(imageParam);
        for (let index = 0; index < transforms.length; index++) {
            if (transforms[index] == null) {
                continue;
            }
            const imageShapeKey = getDrawingShapeKeyByDrawingSearch({ unitId, subUnitId, drawingId }, isMultiTransform ? index : undefined);
            if (scene.getObject(imageShapeKey) == null) {
                return true;
            }
        }
        return false;
    }

    private _prepareImageRenderAsset(
        imageParam: IImageData,
        requirements: { needsCreate: boolean; needsBitmapSync: boolean }
    ): IPreparedImageAsset | Promise<IPreparedImageAsset> {
        const { drawingType, source, imageSourceType } = imageParam;
        if (drawingType === DrawingTypeEnum.DRAWING_OLE) {
            return { kind: 'ole' };
        }

        const effectRequested = hasImageEffectInput(imageParam) && this._imageEffectProcessors.size > 0;
        if (requirements.needsBitmapSync || (requirements.needsCreate && effectRequested)) {
            return this._prepareEffectOrFallbackAsset(imageParam, requirements.needsCreate, effectRequested);
        }

        const imageNativeCache = this._imageIoService.getImageSourceCache(source, imageSourceType);
        if (isRenderableImageCache(imageNativeCache)) {
            return {
                kind: 'bitmap',
                image: imageNativeCache,
                effectRequested: false,
                effectApplied: false,
                shouldBeCache: false,
            };
        }

        return this._resolveImageUrl(source, imageSourceType).then((resolved): IPreparedImageAsset => {
            if (!resolved.url) {
                return { kind: 'failed', effectRequested: false };
            }
            return {
                kind: 'url',
                url: resolved.url,
                effectRequested: false,
                effectApplied: false,
                shouldBeCache: resolved.shouldCache,
            };
        });
    }

    private async _prepareEffectOrFallbackAsset(
        imageParam: IImageData,
        needsCreate: boolean,
        effectRequested: boolean
    ): Promise<IPreparedImageAsset> {
        const loaded = await this._loadImageForEffect(imageParam);
        if (loaded) {
            return {
                kind: 'bitmap',
                image: loaded.image,
                effectRequested,
                effectApplied: loaded.effectApplied,
                shouldBeCache: false,
            };
        }
        if (!needsCreate) {
            return { kind: 'failed', effectRequested };
        }
        const resolved = await this._resolveImageUrl(imageParam.source, imageParam.imageSourceType);
        if (!resolved.url) {
            return { kind: 'failed', effectRequested };
        }
        return {
            kind: 'url',
            url: resolved.url,
            effectRequested,
            effectApplied: false,
            shouldBeCache: resolved.shouldCache,
        };
    }

    private _commitExistingImageInstance(
        imageShape: BaseObject,
        imageParam: IImageData,
        transform: ITransformState,
        scene: Scene,
        targetBitmapSpec: IEffectiveBitmapSpec,
        asset: IPreparedImageAsset | undefined,
        expectedInvalidationVersions: Map<Image, number>
    ): void {
        const { drawingType, unitId, hidden, opacity } = imageParam;
        const { left, top, width, height, angle, flipX, flipY, skewX, skewY } = transform;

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

        if (drawingType === DrawingTypeEnum.DRAWING_IMAGE && imageShape instanceof Image && asset?.kind === 'bitmap') {
            const tracked = this._renderedImageStates.get(imageShape);
            const expectedVersion = expectedInvalidationVersions.get(imageShape);
            if (
                tracked &&
                !isSameEffectiveBitmapSpec(tracked.appliedBitmapSpec, targetBitmapSpec) &&
                (expectedVersion === undefined || tracked.invalidationVersion === expectedVersion)
            ) {
                imageShape.setNative(asset.image);
                this._renderedImageStates.set(imageShape, {
                    appliedBitmapSpec: asset.effectRequested && !asset.effectApplied ? undefined : targetBitmapSpec,
                    hasEffect: asset.effectApplied,
                    invalidationVersion: tracked.invalidationVersion,
                });
            }
        }
    }

    // eslint-disable-next-line max-lines-per-function, complexity -- cohesive image/OLE instantiation and scene attachment
    private _createImageInstance(
        imageShapeKey: string,
        index: number,
        imageParam: IImageData,
        transform: ITransformState,
        scene: Scene,
        targetBitmapSpec: IEffectiveBitmapSpec,
        asset: IPreparedImageAsset,
        options?: { allowInactiveSheet?: boolean; interactive?: boolean }
    ): Image | null {
        if (asset.kind === 'failed' || scene.getObject(imageShapeKey) != null) {
            return null;
        }

        const {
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
            adjustValues,
            hidden,
            opacity,
        } = imageParam;
        const { docxHeaderFooterDrawing, layoutType } = imageParam as IImageData & {
            docxHeaderFooterDrawing?: boolean;
            layoutType?: PositionedObjectLayoutType;
        };

        const orders = this._drawingManagerService.getDrawingOrder(unitId, subUnitId);
        const zIndex = orders.indexOf(drawingId);
        const imageConfig: IImageProps = {
            ...transform,
            opacity: normalizeImageOpacity(opacity),
            zIndex: zIndex === -1 ? (orders.length - 1) : zIndex,
            printable: true,
        };
        if (asset.kind === 'bitmap') {
            imageConfig.image = asset.image;
        } else if (asset.kind === 'url') {
            imageConfig.url = asset.url;
        }

        const shouldWaitForInlineTransform =
            options?.interactive !== false && docxHeaderFooterDrawing === true && layoutType === PositionedObjectLayoutType.INLINE;
        if (hidden || shouldWaitForInlineTransform) {
            imageConfig.visible = false;
        }

        const image = drawingType === DrawingTypeEnum.DRAWING_OLE
            ? new OleObject(imageShapeKey, imageConfig)
            : new Image(imageShapeKey, imageConfig);
        if (drawingType === DrawingTypeEnum.DRAWING_IMAGE && (asset.kind === 'bitmap' || asset.kind === 'url')) {
            this._renderedImageStates.set(image, {
                appliedBitmapSpec: asset.effectRequested && !asset.effectApplied ? undefined : targetBitmapSpec,
                hasEffect: asset.effectApplied,
                invalidationVersion: 0,
            });
        }
        syncDrawingKeepRatio(image, imageParam);
        image.setClipService(this._drawingImageClipService);
        if ((asset.kind === 'bitmap' || asset.kind === 'url') && asset.shouldBeCache) {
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

        return image;
    }

    private _commitExistingInstances(
        imageParam: IImageData,
        scene: Scene,
        targetBitmapSpec: IEffectiveBitmapSpec,
        asset: IPreparedImageAsset | undefined,
        expectedInvalidationVersions: Map<Image, number>
    ): void {
        const { unitId, subUnitId, drawingId, isMultiTransform } = imageParam;
        const transforms = getDrawingTransforms(imageParam);
        for (let index = 0; index < transforms.length; index++) {
            const transform = transforms[index];
            if (transform == null) {
                continue;
            }
            const imageShapeKey = getDrawingShapeKeyByDrawingSearch({ unitId, subUnitId, drawingId }, isMultiTransform ? index : undefined);
            const imageShape = scene.getObject(imageShapeKey);
            if (imageShape != null) {
                this._commitExistingImageInstance(
                    imageShape,
                    imageParam,
                    transform,
                    scene,
                    targetBitmapSpec,
                    asset,
                    expectedInvalidationVersions
                );
            }
        }
    }

    // eslint-disable-next-line max-lines-per-function, complexity
    async renderImages(imageParam: IImageData, scene: Scene, options?: { allowInactiveSheet?: boolean; interactive?: boolean }) {
        const {
            transform: initialTransform,
            drawingType: initialDrawingType,
            unitId,
            subUnitId,
            drawingId,
        } = imageParam;

        if (initialDrawingType !== DrawingTypeEnum.DRAWING_IMAGE && initialDrawingType !== DrawingTypeEnum.DRAWING_OLE) {
            return;
        }

        if (!this._drawingManagerService.getDrawingVisible()) {
            return;
        }

        // Isolated print scenes may target a worksheet that is not active in the editor.
        if (!options?.allowInactiveSheet && this._univerInstanceService.getUnitType(unitId) === UniverInstanceType.UNIVER_SHEET && subUnitId !== this._getActiveSheetId()) {
            return;
        }

        if (initialTransform == null) {
            return;
        }

        const drawingRenderKey = getDrawingShapeKeyByDrawingSearch({ unitId, subUnitId, drawingId });
        const renderGeneration = this._beginDrawingRender(scene, drawingRenderKey);
        const createdImages: Image[] = [];
        let activeParam = imageParam;

        while (true) {
            if (this._disposed || isSceneDisposed(scene) || !this._isLatestDrawingRender(scene, drawingRenderKey, renderGeneration)) {
                return createdImages;
            }

            const transforms = getDrawingTransforms(activeParam);
            if (transforms.length === 0) {
                return createdImages;
            }

            const targetBitmapSpec = createEffectiveBitmapSpec(activeParam, this._imageEffectProcessorVersion);
            const hadManagerRecordAtStart = options?.interactive !== false
                && this._drawingManagerService.getDrawingByParam({ unitId, subUnitId, drawingId }) != null;

            let needsCreate = false;
            let needsBitmapSync = false;
            let hasTrackedExistingShape = false;
            const expectedInvalidationVersions = new Map<Image, number>();

            for (let index = 0; index < transforms.length; index++) {
                if (transforms[index] == null) {
                    continue;
                }
                const imageShapeKey = getDrawingShapeKeyByDrawingSearch(
                    { unitId, subUnitId, drawingId },
                    activeParam.isMultiTransform ? index : undefined
                );
                const imageShape = scene.getObject(imageShapeKey);
                if (imageShape == null) {
                    needsCreate = true;
                    continue;
                }
                if (activeParam.drawingType === DrawingTypeEnum.DRAWING_IMAGE && imageShape instanceof Image) {
                    const tracked = this._renderedImageStates.get(imageShape);
                    if (tracked) {
                        hasTrackedExistingShape = true;
                        expectedInvalidationVersions.set(imageShape, tracked.invalidationVersion);
                        if (!isSameEffectiveBitmapSpec(tracked.appliedBitmapSpec, targetBitmapSpec)) {
                            needsBitmapSync = true;
                        }
                    }
                }
            }

            const requireLiveModel = options?.interactive !== false && (needsCreate || hadManagerRecordAtStart || hasTrackedExistingShape);

            // Existing-only path: sync fast-path or two-phase atomic bitmap + geometry commit with zero mid-loop awaits.
            if (!needsCreate) {
                if (!needsBitmapSync) {
                    if (requireLiveModel) {
                        const liveDrawing = this._getLiveInteractiveDrawing(activeParam);
                        if (!liveDrawing || !isSameEffectiveBitmapSpec(createEffectiveBitmapSpec(liveDrawing, this._imageEffectProcessorVersion), targetBitmapSpec)) {
                            return createdImages;
                        }
                    }
                    this._commitExistingInstances(activeParam, scene, targetBitmapSpec, undefined, expectedInvalidationVersions);
                    return createdImages;
                }

                const prepared = this._prepareImageRenderAsset(activeParam, { needsCreate: false, needsBitmapSync: true });
                const asset = prepared instanceof Promise ? await prepared : prepared;

                if (this._disposed || isSceneDisposed(scene) || !this._isLatestDrawingRender(scene, drawingRenderKey, renderGeneration)) {
                    return createdImages;
                }

                let commitParam = activeParam;
                if (requireLiveModel) {
                    const liveDrawing = this._getLiveInteractiveDrawing(activeParam);
                    if (!liveDrawing || !isSameEffectiveBitmapSpec(createEffectiveBitmapSpec(liveDrawing, this._imageEffectProcessorVersion), targetBitmapSpec)) {
                        return createdImages;
                    }
                    if (this._hasMissingSceneInstances(liveDrawing, scene)) {
                        activeParam = liveDrawing;
                        continue;
                    }
                    commitParam = liveDrawing;
                } else if (!isSameEffectiveBitmapSpec(createEffectiveBitmapSpec(activeParam, this._imageEffectProcessorVersion), targetBitmapSpec)) {
                    return createdImages;
                }

                this._commitExistingInstances(commitParam, scene, targetBitmapSpec, asset, expectedInvalidationVersions);
                return createdImages;
            }

            // Creation path: supports synchronous cached/OLE creation, staggered per-instance URL resolution, and live-model restart.
            let sharedEffectAsset: IPreparedImageAsset | undefined;
            let shouldRestart = false;

            for (let index = 0; index < transforms.length; index++) {
                const transform = transforms[index];
                if (transform == null) {
                    continue;
                }

                if (this._disposed || isSceneDisposed(scene) || !this._isLatestDrawingRender(scene, drawingRenderKey, renderGeneration)) {
                    return createdImages;
                }

                const imageShapeKey = getDrawingShapeKeyByDrawingSearch(
                    { unitId, subUnitId, drawingId },
                    activeParam.isMultiTransform ? index : undefined
                );
                const existingShape = scene.getObject(imageShapeKey);
                if (existingShape != null) {
                    let existingAsset: IPreparedImageAsset | undefined;
                    if (activeParam.drawingType === DrawingTypeEnum.DRAWING_IMAGE && existingShape instanceof Image) {
                        const tracked = this._renderedImageStates.get(existingShape);
                        if (tracked && !isSameEffectiveBitmapSpec(tracked.appliedBitmapSpec, targetBitmapSpec)) {
                            if (sharedEffectAsset === undefined) {
                                const prepared = this._prepareImageRenderAsset(activeParam, { needsCreate: true, needsBitmapSync: true });
                                sharedEffectAsset = prepared instanceof Promise ? await prepared : prepared;
                            }
                            existingAsset = sharedEffectAsset;
                            if (this._disposed || isSceneDisposed(scene) || !this._isLatestDrawingRender(scene, drawingRenderKey, renderGeneration)) {
                                return createdImages;
                            }
                        }
                    }

                    let commitParam = activeParam;
                    if (options?.interactive !== false) {
                        const liveDrawing = this._getLiveInteractiveDrawing(activeParam);
                        if (!liveDrawing) {
                            return createdImages;
                        }
                        if (
                            !isSameEffectiveBitmapSpec(createEffectiveBitmapSpec(liveDrawing, this._imageEffectProcessorVersion), targetBitmapSpec) ||
                            index >= getDrawingTransforms(liveDrawing).length
                        ) {
                            activeParam = liveDrawing;
                            shouldRestart = true;
                            break;
                        }
                        commitParam = liveDrawing;
                    } else if (!isSameEffectiveBitmapSpec(createEffectiveBitmapSpec(activeParam, this._imageEffectProcessorVersion), targetBitmapSpec)) {
                        shouldRestart = true;
                        break;
                    }

                    const liveTransform = getDrawingTransforms(commitParam)[index] ?? transform;
                    this._commitExistingImageInstance(
                        existingShape,
                        commitParam,
                        liveTransform,
                        scene,
                        targetBitmapSpec,
                        existingAsset,
                        expectedInvalidationVersions
                    );
                    continue;
                }

                if (options?.interactive !== false) {
                    const liveDrawing = this._getLiveInteractiveDrawing(activeParam);
                    if (!liveDrawing) {
                        return createdImages;
                    }
                    const liveBitmapSpec = createEffectiveBitmapSpec(liveDrawing, this._imageEffectProcessorVersion);
                    const liveTransforms = getDrawingTransforms(liveDrawing);
                    if (!isSameEffectiveBitmapSpec(liveBitmapSpec, targetBitmapSpec) || index >= liveTransforms.length) {
                        activeParam = liveDrawing;
                        shouldRestart = true;
                        break;
                    }
                }

                const useSharedEffect = hasImageEffectInput(activeParam) && this._imageEffectProcessors.size > 0;
                let asset: IPreparedImageAsset;
                if (useSharedEffect && sharedEffectAsset !== undefined) {
                    asset = sharedEffectAsset;
                } else {
                    const prepared = this._prepareImageRenderAsset(activeParam, { needsCreate: true, needsBitmapSync: false });
                    asset = prepared instanceof Promise ? await prepared : prepared;
                    if (useSharedEffect) {
                        sharedEffectAsset = asset;
                    }
                }

                if (this._disposed || isSceneDisposed(scene) || !this._isLatestDrawingRender(scene, drawingRenderKey, renderGeneration)) {
                    return createdImages;
                }

                let commitParam = activeParam;
                if (options?.interactive === false) {
                    if (!isSameEffectiveBitmapSpec(createEffectiveBitmapSpec(activeParam, this._imageEffectProcessorVersion), targetBitmapSpec)) {
                        shouldRestart = true;
                        break;
                    }
                } else {
                    const liveDrawing = this._getLiveInteractiveDrawing(activeParam);
                    if (!liveDrawing) {
                        return createdImages;
                    }
                    const liveBitmapSpec = createEffectiveBitmapSpec(liveDrawing, this._imageEffectProcessorVersion);
                    const isSpecCurrent = isSameEffectiveBitmapSpec(liveBitmapSpec, targetBitmapSpec);
                    const liveTransforms = getDrawingTransforms(liveDrawing);
                    if (!isSpecCurrent || (asset.kind === 'failed' && liveTransforms.length !== transforms.length) || index >= liveTransforms.length) {
                        activeParam = liveDrawing;
                        shouldRestart = true;
                        break;
                    }
                    commitParam = liveDrawing;
                }

                const commitTransform = getDrawingTransforms(commitParam)[index];
                if (commitTransform == null) {
                    continue;
                }

                const created = this._createImageInstance(
                    imageShapeKey,
                    index,
                    commitParam,
                    commitTransform,
                    scene,
                    targetBitmapSpec,
                    asset,
                    options
                );
                if (created) {
                    createdImages.push(created);
                }
            }

            if (!shouldRestart) {
                return createdImages;
            }
        }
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

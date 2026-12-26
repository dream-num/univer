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

import type { ICommandInfo, IDrawingSearch, Nullable } from '@univerjs/core';
import type { IImageData } from '@univerjs/drawing';
import type { Image, Scene } from '@univerjs/engine-render';
import {
    BooleanNumber,
    Disposable,
    DrawingTypeEnum,
    ICommandService,
    ImageSourceType,
    Inject,
    IUniverInstanceService,
    toDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import {
    canResetDrawingSize,
    getDrawingShapeKeyByDrawingSearch,
    IDrawingManagerService,
    normalizeImageOpacity,
    SetDrawingSelectedOperation,
} from '@univerjs/drawing';
import { CURSOR_TYPE, IRenderManagerService } from '@univerjs/engine-render';
import { bufferTime, filter, map } from 'rxjs';
import { ImageResetSizeOperation } from '../commands/operations/image-reset-size.operation';
import { DrawingRenderService, ensureDrawingRenderLayer } from '../services/drawing-render.service';
import { getCurrentUnitInfo } from './utils';

export class ImageUpdateController extends Disposable {
    constructor(
        @ICommandService private readonly _commandService: ICommandService,
        @IRenderManagerService private readonly _renderManagerService: IRenderManagerService,
        @IDrawingManagerService private readonly _drawingManagerService: IDrawingManagerService,
        @IUniverInstanceService private readonly _currentUniverService: IUniverInstanceService,
        @Inject(DrawingRenderService) private readonly _drawingRenderService: DrawingRenderService
    ) {
        super();

        this._initialize();
    }

    override dispose(): void {
        super.dispose();
    }

    private _initialize() {
        this._drawingAddListener();

        this._commandExecutedListener();

        this._imageUpdateListener();
    }

    private _commandExecutedListener() {
        this.disposeWithMe(
            this._commandService.onCommandExecuted((command: ICommandInfo) => {
                if (command.id === ImageResetSizeOperation.id) {
                    const params = command.params as IDrawingSearch[];
                    if (params == null) {
                        return;
                    }
                    this._resetImageSize(params);
                }
            })
        );
    }

    private _getSceneAndTransformerByDrawingSearch(unitId: Nullable<string>) {
        if (unitId == null) {
            return;
        }

        const renderObject = this._renderManagerService.getRenderUnitById(unitId);

        const scene = renderObject?.scene;

        if (scene == null) {
            return null;
        }

        const transformer = scene.getTransformerByCreate();

        return { scene, transformer };
    }

    private _resetImageSize(params: IDrawingSearch[]) {
        const updateParams: IImageData[] = [];
        const resetParams: IDrawingSearch[] = [];
        const sceneList: Scene[] = [];

        params.forEach((param) => {
            const { unitId, subUnitId, drawingId } = param;

            const renderObject = this._getSceneAndTransformerByDrawingSearch(unitId);

            if (renderObject == null) {
                return;
            }
            const { scene } = renderObject;

            const imageShapeKey = getDrawingShapeKeyByDrawingSearch({ unitId, subUnitId, drawingId });

            const imageShape = scene.getObject(imageShapeKey);

            if (imageShape == null) {
                return true;
            }

            const imageData = this._drawingManagerService.getDrawingByParam(param);

            if (!canResetDrawingSize(imageData)) {
                return;
            }

            (imageShape as Image).resetSize();

            const { width, height } = (imageShape as Image).getNativeSize();

            if (sceneList.includes(scene) === false) {
                sceneList.push(scene);
            }

            resetParams.push(param);
            updateParams.push({
                ...imageData,
                transform: {
                    ...imageData.transform,
                    height,
                    width,
                    angle: 0,
                },
                srcRect: null,
                prstGeom: null,
            } as IImageData);
        });

        if (updateParams.length === 0) {
            return;
        }

        this._drawingManagerService.featurePluginUpdateNotification(updateParams);

        sceneList.forEach((scene) => {
            const transformer = scene.getTransformerByCreate();
            transformer.refreshControls().changeNotification();
        });

        this._commandService.syncExecuteCommand(SetDrawingSelectedOperation.id, resetParams);
    }

    private _drawingAddListener() {
        this.disposeWithMe(
            this._drawingManagerService.add$
                .pipe(
                    bufferTime(33),
                    filter((batches) => batches.length > 0),

                    map((batches) => batches.flat()),

                    map((items) => {
                        const map = new Map<string, IDrawingSearch>();
                        for (const it of items) {
                            map.set(`${it.unitId}|${it.subUnitId}|${it.drawingId}`, it);
                        }
                        return [...map.values()];
                    }),

                    filter((items) => items.length > 0)
                )
                .subscribe((uniqueParams) => {
                    this._insertImages(uniqueParams);
                })
        );
    }

    private _insertImages(params: IDrawingSearch[]) {
        (params).forEach(async (param) => {
            const { unitId, subUnitId } = param;
            const renderObject = this._getSceneAndTransformerByDrawingSearch(unitId);
            const currentSubUnitId = getCurrentUnitInfo(this._currentUniverService, unitId)?.subUnitId;

            if (renderObject == null || currentSubUnitId !== subUnitId) {
                return;
            }

            const imageParam = this._drawingManagerService.getDrawingByParam(param) as IImageData;
            if (imageParam == null) {
                return;
            }

            const images = await this._drawingRenderService.renderImages(imageParam, renderObject.scene);
            // Image loading is asynchronous, so commands may have changed its transform or metadata while
            // renderImages was pending. Refresh from the current model instead of the stale pre-load snapshot.
            const currentImageParam = this._drawingManagerService.getDrawingByParam(param) as IImageData;
            if (currentImageParam) {
                this._drawingManagerService.refreshTransform([currentImageParam]);
            }

            if (images == null || images.length === 0) {
                return;
            }

            for (const image of images) {
                this._addHoverForImage(image);
                this._addDialogForImage(image, param);
            }
        });
    }

    private _imageUpdateListener() {
        this.disposeWithMe(
            this._drawingManagerService.update$.subscribe((params) => {
                (params).forEach((param) => {
                    const { unitId, subUnitId, drawingId } = param;

                    const drawingParam = this._drawingManagerService.getDrawingByParam(param) as IImageData;

                    if (drawingParam == null) {
                        return;
                    }

                    const { transform, drawingType, srcRect, prstGeom, source, imageSourceType, opacity } = drawingParam;

                    if (drawingType !== DrawingTypeEnum.DRAWING_IMAGE && drawingType !== DrawingTypeEnum.DRAWING_OLE) {
                        return;
                    }

                    const renderObject = this._getSceneAndTransformerByDrawingSearch(unitId);

                    if (renderObject == null) {
                        return;
                    }
                    const { scene } = renderObject;

                    if (transform == null) {
                        return true;
                    }

                    const isMultiTransform = drawingParam.isMultiTransform === BooleanNumber.TRUE;
                    const transforms = isMultiTransform ? (drawingParam.transforms ?? [transform]) : [transform];
                    let needsEffectRender = false;

                    transforms.forEach((instanceTransform, index) => {
                        if (instanceTransform == null) {
                            return;
                        }
                        const drawingShapeKey = getDrawingShapeKeyByDrawingSearch(
                            { unitId, subUnitId, drawingId },
                            isMultiTransform ? index : undefined
                        );

                        const imageShape = scene.getObject(drawingShapeKey) as Image;

                        if (imageShape == null) {
                            return;
                        }

                        const { left = 0, top = 0, width = 0, height = 0, angle = 0, flipX = false, flipY = false, skewX = 0, skewY = 0 } = instanceTransform;

                        imageShape.transformByState({ left, top, width, height, angle, flipX, flipY, skewX, skewY });
                        (imageShape as Image & { setClipBounds?: (clipBounds?: unknown) => void }).setClipBounds?.((instanceTransform as { clipBounds?: unknown }).clipBounds);
                        ensureDrawingRenderLayer(scene, imageShape, drawingParam);
                        imageShape.setSrcRect(srcRect);
                        imageShape.setPrstGeom(prstGeom);
                        syncImageOpacity(
                            imageShape,
                            opacity,
                            this._currentUniverService.getUnitType(unitId) === UniverInstanceType.UNIVER_SHEET
                        );
                        if (drawingType === DrawingTypeEnum.DRAWING_IMAGE && (drawingParam.luminance != null || this._drawingRenderService.hasTrackedImageEffect?.(imageShape))) {
                            needsEffectRender = true;
                        } else if (drawingType === DrawingTypeEnum.DRAWING_IMAGE && source != null && source.length > 0 && (imageSourceType === ImageSourceType.BASE64 || imageSourceType === ImageSourceType.URL)) {
                            const currentSrc = typeof imageShape.getNative === 'function' ? imageShape.getNative()?.src : undefined;
                            if (currentSrc !== source) {
                                imageShape.changeSource(source);
                                this._drawingRenderService.invalidateImageRenderIdentity?.(imageShape);
                            }
                        }
                    });

                    if (needsEffectRender) {
                        this._drawingRenderService.renderImages(drawingParam, scene)?.then((images) => {
                            if (!images || images.length === 0) {
                                return;
                            }
                            for (const image of images) {
                                this._addHoverForImage(image);
                                this._addDialogForImage(image, param);
                            }
                        }).catch((error) => console.error(error));
                    }
                });
            })
        );
    }

    private _addHoverForImage(o: Image) {
        this.disposeWithMe(
            toDisposable(
                o.onPointerEnter$.subscribeEvent(() => {
                    o.cursor = CURSOR_TYPE.GRAB;
                })
            )
        );

        this.disposeWithMe(
            toDisposable(
                o.onPointerLeave$.subscribeEvent(() => {
                    o.cursor = CURSOR_TYPE.DEFAULT;
                })
            )
        );
    }

    private _addDialogForImage(o: Image, param: IDrawingSearch) {
        const initialDrawing = this._drawingManagerService.getDrawingByParam(param) ?? this._drawingManagerService.getDrawingOKey(o.oKey);
        if (initialDrawing?.drawingType === DrawingTypeEnum.DRAWING_OLE) {
            return;
        }
        const preview = () => {
            const drawing = this._drawingManagerService.getDrawingByParam(param) ?? this._drawingManagerService.getDrawingOKey(o.oKey);
            if (drawing && this._drawingRenderService.interceptImageDoubleClick(drawing)) {
                return;
            }
            const native = o.getNative();
            if (native) {
                this._drawingRenderService.previewImage(`${o.oKey}-viewer-dialog`, native.src, o.getNativeSize().width, o.getNativeSize().height);
            }
        };
        this.disposeWithMe(
            toDisposable(
                o.onDblclick$.subscribeEvent(preview)
            )
        );
    }
}

function syncImageOpacity(image: Image, opacity: number | undefined, isSheet: boolean): void {
    if (isSheet || opacity !== undefined) {
        image.setOpacity(normalizeImageOpacity(opacity));
    }
}

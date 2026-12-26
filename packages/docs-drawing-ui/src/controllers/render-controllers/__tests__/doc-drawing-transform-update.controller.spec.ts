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

import type { IDrawingParam } from '@univerjs/core';
import type { IImageData } from '@univerjs/drawing';
import type { IChangeObserverConfig } from '@univerjs/engine-render';
import {
    AlignTypeH,
    AlignTypeV,
    BooleanNumber,
    Direction,
    DocumentFlavor,
    DrawingTypeEnum,
    ICommandService,
    IImageIoService,
    ImageSourceType,
    Injector,
    IResourceManagerService,
    IURLImageService,
    JSONX,
    LocaleService,
    LocaleType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    RedoCommand,
    UndoCommand,
} from '@univerjs/core';
import { DocSkeletonManagerService, DocStateChangeManagerService, RichTextEditingMutation } from '@univerjs/docs';
import { IDocDrawingService, InsertDocDrawingCommand, UpdateDrawingDocTransformCommand } from '@univerjs/docs-drawing';
import { EditorService, IEditorService } from '@univerjs/docs-ui';
import {
    getDrawingShapeKeyByDrawingSearch,
    IDrawingManagerService,
    OleService,
    SetDrawingSelectedOperation,
} from '@univerjs/drawing';
import { DrawingImageClipService, DrawingRenderService, OleUIService, SetDrawingAlignOperation } from '@univerjs/drawing-ui';
import { DrawingUpdateController } from '@univerjs/drawing-ui/controllers/drawing-update.controller.ts';
import { ImageUpdateController } from '@univerjs/drawing-ui/controllers/image-update.controller.ts';
import {
    Documents,
    DocumentSkeletonPageType,
    Liquid,
    Rect,
    registerDocumentReferenceLayoutResolver,
    setDocsTableRenderViewportProvider,
} from '@univerjs/engine-render';
import {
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
import { EMPTY, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DocumentDrawingPublicationProgress } from '../doc-drawing-transform-update.controller';
import { createDocDrawingTestBed } from '../../../__tests__/create-doc-drawing-test-bed';
import { MoveDocDrawingsCommand } from '../../../commands/commands/move-drawings.command';
import { UpdateDocDrawingDistanceCommand } from '../../../commands/commands/update-doc-drawing.command';
import { DocDrawingGestureService } from '../../../services/doc-drawing-gesture.service';
import { DocRefreshDrawingsService } from '../../../services/doc-refresh-drawings.service';
import { getDocsTableCellAnchorContext } from '../../doc-drawing-transformer-update.controller';
import { doesDocMutationAffectDrawingPresentation, getDocMutationAffectedDrawingIds } from '../doc-drawing-mutation';
import {
    DocDrawingPublicationTracker,
    DocDrawingTransformUpdateController,
    getDocsDrawingBehindText,
    getDocsDrawingClipPage,
    getDocsDrawingPageClipBounds,
    getDocsOverlayRuntimeDrawing,
    getDocsPageRelativeDrawingAnchorPage,
    getDocsPageRelativeDrawingLeft,
    getDocsPageRelativeDrawingTop,
    getDocsTableCellDrawingOffset,
    shouldRefreshDocDrawingTransform,
} from '../doc-drawing-transform-update.controller';

async function createRepeatedImageTestBed(unitId: string, drawingType = DrawingTypeEnum.DRAWING_IMAGE) {
    const testBed = createDocDrawingTestBed(unitId);
    const { univer, model, render } = testBed;
    const injector = univer.__getInjector();
    const manager = injector.get(IDrawingManagerService);
    const snapshot = model.getSnapshot();
    snapshot.body!.customBlocks = snapshot.body!.customBlocks!.filter(({ blockId }) => blockId !== 'a');
    snapshot.body!.paragraphs![1].paragraphStyle = { pageBreakBefore: BooleanNumber.TRUE };
    snapshot.headers = { header: {
        headerId: 'header',
        body: {
            dataStream: '\b\r\n',
            paragraphs: [{ startIndex: 1, paragraphId: 'header-p' }],
            sectionBreaks: [{ startIndex: 2, sectionId: 'header-s' }],
            customBlocks: [{ startIndex: 0, blockId: 'a' }],
        },
    } };
    snapshot.documentStyle!.defaultHeaderId = 'header';
    const drawing = snapshot.drawings!.a;
    Object.assign(drawing, {
        drawingType,
        source: 'cached-header-image',
        imageSourceType: ImageSourceType.BASE64,
        isMultiTransform: BooleanNumber.TRUE,
        transforms: [drawing.transform!],
    });
    model.reset(snapshot);
    Object.assign(manager.getDrawingByParam(drawing)!, drawing);
    const cachedImage = document.createElement('img');
    Object.defineProperties(cachedImage, {
        complete: { value: true },
        naturalWidth: { value: 40 },
        naturalHeight: { value: 30 },
    });
    injector.add([IImageIoService, { useValue: {
        change$: EMPTY,
        setWaitCount: () => {},
        getImage: async () => '',
        saveImage: async () => null,
        getImageSourceCache: () => cachedImage,
        addImageSourceCache: () => {},
    } }]);
    injector.add([IURLImageService, { useValue: {
        getImage: async (url: string) => url,
        downloadImage: async () => new Blob(),
        registerURLImageDownloader: () => ({ dispose: () => {} }),
    } }]);
    injector.add([IUIPartsService, { useClass: UIPartsService }]);
    injector.add([IGalleryService, { useClass: DesktopGalleryService }]);
    injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
    injector.add([IDialogService, { useClass: DesktopDialogService }]);
    injector.add([IMessageService, { useClass: DesktopMessageService }]);
    injector.add([INotificationService, { useClass: DesktopNotificationService }]);
    injector.add([OleService]);
    injector.add([OleUIService]);
    injector.add([DrawingImageClipService]);
    injector.add([DrawingRenderService]);
    injector.add([DrawingUpdateController]);
    injector.add([ImageUpdateController]);
    injector.add([IEditorService, { useClass: EditorService }]);
    injector.get(ICommandService).registerCommand(SetDrawingSelectedOperation);
    injector.get(DrawingUpdateController);
    injector.get(ImageUpdateController);
    const skeletonManager = render.with(DocSkeletonManagerService);
    skeletonManager.getViewModel().reset(model);
    skeletonManager.getSkeleton().makeDirty(true);
    skeletonManager.recalculate();
    expect(skeletonManager.getSkeleton().getSkeletonData()!.pages).toHaveLength(2);
    render.mainComponent = injector.createInstance(Documents, `${unitId}-document`);
    render.addRenderDependencies([[DocDrawingTransformUpdateController]]);
    const controller = render.with(DocDrawingTransformUpdateController);
    expect(manager.getDrawingByParam(drawing)).toMatchObject({ hidden: false, transforms: [expect.anything(), expect.anything()] });
    manager.addNotification([drawing]);
    await vi.advanceTimersByTimeAsync(34);
    return { ...testBed, manager, drawing, controller, commands: injector.get(ICommandService) };
}

describe('DocDrawingTransformUpdateController', () => {
    afterEach(() => {
        setDocsTableRenderViewportProvider(null);
    });

    it('publishes distinct runtime page contexts for a shared header shape without persisting them', async () => {
        vi.useFakeTimers();
        const { univer, model, drawing, manager } = await createRepeatedImageTestBed('header-shape-page-fields', DrawingTypeEnum.DRAWING_SHAPE);
        try {
            const transforms = manager.getDrawingByParam(drawing)!.transforms as Array<{ pageFieldContext?: unknown }>;
            expect(transforms.map((transform) => transform.pageFieldContext)).toEqual([
                { pageNumber: 1, pageCount: 2 },
                { pageNumber: 2, pageCount: 2 },
            ]);
            expect(JSON.stringify(model.getSnapshot())).not.toContain('pageFieldContext');
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
            vi.useRealTimers();
        }
    });

    it('keeps published header images while pages are appended and removes only surplus instances', () => {
        const { univer, render } = createDocDrawingTestBed('header-publication');
        try {
            const injector = univer.__getInjector();
            injector.add([IEditorService, { useClass: EditorService }]);
            render.mainComponent = new Documents('header-document');
            render.addRenderDependencies([[DocDrawingTransformUpdateController]]);
            const controller = render.with(DocDrawingTransformUpdateController) as unknown as {
                _handleMultiDrawingsTransform: (drawings: IDrawingParam[]) => void;
            };
            const manager = injector.get(IDrawingManagerService);
            const drawing = manager.getDrawingByParam({
                unitId: render.unitId,
                subUnitId: render.unitId,
                drawingId: 'a',
            })!;
            Object.assign(drawing, {
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                isMultiTransform: BooleanNumber.TRUE,
                hidden: false,
                selectable: true,
                behindText: false,
                transforms: [{ ...drawing.transform }],
            });
            const first = new Rect(getDrawingShapeKeyByDrawingSearch(drawing, 0), drawing.transform ?? undefined);
            render.scene.addObject(first);
            const remove = vi.spyOn(manager, 'removeNotification');
            const refresh = vi.spyOn(manager, 'refreshTransform');
            const update = { ...drawing, transforms: drawing.transforms!.map((transform) => ({ ...transform })) };

            controller._handleMultiDrawingsTransform([update]);
            expect(remove).not.toHaveBeenCalled();
            expect(refresh).not.toHaveBeenCalled();

            update.transforms = [...update.transforms, { ...drawing.transform, top: 500 }];
            controller._handleMultiDrawingsTransform([update]);
            expect(remove).not.toHaveBeenCalled();
            expect(refresh).toHaveBeenCalledTimes(1);
            expect(render.scene.getObjectIncludeInGroup(first.oKey)).toBe(first);

            const second = new Rect(getDrawingShapeKeyByDrawingSearch(drawing, 1), update.transforms[1]);
            render.scene.addObject(second);
            const transformer = render.scene.getTransformerByCreate();
            transformer.setSelectedControl(first);
            transformer.setSelectedControl(second);
            controller._handleMultiDrawingsTransform([{ ...update, transforms: update.transforms.slice(0, 1) }]);
            expect(render.scene.getObjectIncludeInGroup(first.oKey)).toBe(first);
            expect(render.scene.getObjectIncludeInGroup(second.oKey)).toBeFalsy();
            expect([...transformer.getSelectedObjectMap().values()]).toEqual([first]);
            expect(remove).not.toHaveBeenCalled();

            controller._handleMultiDrawingsTransform([]);
            expect(remove).toHaveBeenCalledWith([drawing]);
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
        }
    });

    it.each(['completed layout', 'removed anchor'])('retains pending body drawings during a continuous edit until a %s', (reason) => {
        const unitId = 'continuous-drawing-prefix';
        const { univer, model, render } = createDocDrawingTestBed(unitId);
        try {
            const injector = univer.__getInjector();
            const snapshot = model.getSnapshot();
            snapshot.documentStyle.documentFlavor = DocumentFlavor.MODERN;
            model.reset(snapshot);
            const manager = render.with(DocSkeletonManagerService);
            manager.getViewModel().reset(model);
            const skeleton = manager.getSkeleton();
            skeleton.makeDirty(true);
            manager.recalculate();
            injector.add([IEditorService, { useClass: EditorService }]);
            render.mainComponent = injector.createInstance(Documents, unitId);
            render.addRenderDependencies([[DocDrawingTransformUpdateController]]);
            render.with(DocDrawingTransformUpdateController);
            const drawings = injector.get(IDrawingManagerService);
            const refresh = injector.get(DocRefreshDrawingsService);
            const { a, b } = model.getDrawings()!;
            expect(drawings.getDrawingByParam(b)).toHaveProperty('hidden', false);
            const transform = drawings.getDrawingByParam(b)?.transform;

            skeleton.beginExternalLayout({ reason: 'edit' });
            const progress = vi.spyOn(skeleton, 'getLayoutProgress').mockReturnValue({
                ...skeleton.getLayoutProgress()!,
                laidOutThrough: 4,
                stableLaidOutThrough: 2,
            });
            skeleton.getSkeletonData()!.pages[0].skeDrawings.clear();
            refresh.refreshDrawings(skeleton);
            expect(drawings.getDrawingByParam(a)).toHaveProperty('hidden', true);
            expect(drawings.getDrawingByParam(b)).toMatchObject({ hidden: false, transform });

            if (reason === 'completed layout') {
                progress.mockReturnValue(null);
            } else {
                const current = skeleton.getLayoutSnapshot();
                vi.spyOn(skeleton, 'getLayoutSnapshot').mockReturnValue({
                    ...current,
                    body: { ...current.body!, customBlocks: [] },
                });
            }
            refresh.refreshDrawings(skeleton);
            expect(drawings.getDrawingByParam(b)).toHaveProperty('hidden', true);
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
        }
    });

    it('retains published repeated images while a new layout temporarily omits their header resources', async () => {
        vi.useFakeTimers();
        const { univer, render, drawing, manager, controller } = await createRepeatedImageTestBed('partial-header-resources');
        try {
            const skeleton = render.with(DocSkeletonManagerService).getSkeleton();
            const data = skeleton.getSkeletonData()!;
            const headers = data.skeHeaders;
            const key = getDrawingShapeKeyByDrawingSearch(drawing, 0);
            const original = render.scene.getObject(key);
            const remove = vi.spyOn(manager, 'removeNotification');
            const refresh = controller as unknown as { _refreshDrawing(currentSkeleton: typeof skeleton): void };
            expect(original).toBeTruthy();

            skeleton.beginExternalLayout({ reason: 'edit' });
            expect(skeleton.hasCompleteLayout()).toBe(true);
            expect(skeleton.getLayoutProgress()?.complete).toBe(false);
            data.skeHeaders = new Map();
            refresh._refreshDrawing(skeleton);
            await vi.advanceTimersByTimeAsync(34);

            expect(remove).not.toHaveBeenCalled();
            expect(render.scene.getObject(key)).toBe(original);
            data.skeHeaders = headers;
            refresh._refreshDrawing(skeleton);
            await vi.advanceTimersByTimeAsync(34);
            expect(render.scene.getObject(key)).toBe(original);
            expect(original).toHaveProperty('visible', true);
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
            vi.useRealTimers();
        }
    });

    it('publishes changed crop metadata for repeated images even when their layout is unchanged', () => {
        const { univer, model, render } = createDocDrawingTestBed('header-crop-edit');
        try {
            const injector = univer.__getInjector();
            const commands = injector.get(ICommandService);
            const manager = injector.get(IDrawingManagerService);
            const drawing = model.getSnapshot().drawings!.a;
            drawing.isMultiTransform = BooleanNumber.TRUE;
            drawing.transforms = [drawing.transform!];
            Object.assign(manager.getDrawingByParam(drawing)!, drawing);
            render.with(DocSkeletonManagerService).recalculate();
            injector.add([IEditorService, { useClass: EditorService }]);
            render.mainComponent = new Documents('header-crop-document');
            render.addRenderDependencies([[DocDrawingTransformUpdateController]]);
            render.with(DocDrawingTransformUpdateController);
            const publishedCrops: unknown[] = [];
            const subscription = manager.add$.subscribe((drawings) => {
                for (const published of drawings) {
                    if (published.drawingId === drawing.drawingId) {
                        publishedCrops.push((manager.getDrawingByParam(published) as IImageData | undefined)?.srcRect);
                    }
                }
            });
            try {
                const crop = { left: 0.2, top: 0.1, right: 0, bottom: 0 };
                const jsonX = JSONX.getInstance();
                expect(commands.syncExecuteCommand(RichTextEditingMutation.id, {
                    unitId: render.unitId,
                    actions: jsonX.insertOp(['drawings', drawing.drawingId, 'srcRect'], crop),
                    textRanges: null,
                })).toBeTruthy();
                expect(model.getSnapshot().drawings!.a).toMatchObject({ srcRect: crop });
                expect(publishedCrops).toContainEqual(crop);

                expect(commands.syncExecuteCommand(RichTextEditingMutation.id, {
                    unitId: render.unitId,
                    actions: jsonX.replaceOp(['drawings', drawing.drawingId, 'srcRect'], crop, null),
                    textRanges: null,
                })).toBeTruthy();
                expect(publishedCrops[publishedCrops.length - 1]).toBeNull();
            } finally {
                subscription.unsubscribe();
            }
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
        }
    });

    it('batches changeset appearance edits and publishes the final repeated image after queued microtasks', async () => {
        vi.useFakeTimers();
        const { univer, model, render, drawing, manager, commands } = await createRepeatedImageTestBed('header-changeset-edit');
        try {
            const key = getDrawingShapeKeyByDrawingSearch(drawing, 0);
            const original = render.scene.getObject(key);
            expect(original).toBeTruthy();
            const add = vi.spyOn(manager, 'addNotification');
            const remove = vi.spyOn(manager, 'removeNotification');
            const firstCrop = { left: 0.1, top: 0, right: 0, bottom: 0 };
            const finalCrop = { left: 0.2, top: 0.1, right: 0, bottom: 0 };
            const jsonX = JSONX.getInstance();
            for (const actions of [
                jsonX.insertOp(['drawings', drawing.drawingId, 'srcRect'], firstCrop),
                jsonX.replaceOp(['drawings', drawing.drawingId, 'srcRect'], firstCrop, finalCrop),
            ]) {
                expect(commands.syncExecuteCommand(RichTextEditingMutation.id, {
                    unitId: render.unitId,
                    actions,
                    textRanges: null,
                }, { fromChangeset: true })).toBeTruthy();
            }
            expect(model.getSnapshot().drawings!.a).toMatchObject({ srcRect: finalCrop });
            expect(remove).not.toHaveBeenCalled();
            expect(add).not.toHaveBeenCalled();
            expect(render.scene.getObject(key)).toBe(original);

            await Promise.resolve();
            expect(remove).not.toHaveBeenCalled();
            await Promise.resolve();
            expect(remove).toHaveBeenCalledTimes(1);
            expect(add).toHaveBeenCalledTimes(1);
            await vi.advanceTimersByTimeAsync(34);

            const replacement = render.scene.getObject(key);
            expect(replacement).toBeTruthy();
            expect(replacement).not.toBe(original);
            expect(replacement).toHaveProperty('srcRect', finalCrop);
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
            vi.useRealTimers();
        }
    });

    it('restores selected repeated images after consecutive appearance edits finish rendering', async () => {
        vi.useFakeTimers();
        const { univer, render, drawing, commands } = await createRepeatedImageTestBed('header-selected-crop-edit');
        try {
            const keys = [0, 1].map((index) => getDrawingShapeKeyByDrawingSearch(drawing, index));
            const originals = keys.map((key) => render.scene.getObject(key)!);
            const transformer = render.scene.getTransformerByCreate();
            originals.forEach((original) => transformer.setSelectedControl(original));
            const firstCrop = { left: 0.1, top: 0, right: 0, bottom: 0 };
            const finalCrop = { left: 0.2, top: 0.1, right: 0, bottom: 0 };
            const jsonX = JSONX.getInstance();

            for (const actions of [
                jsonX.insertOp(['drawings', drawing.drawingId, 'srcRect'], firstCrop),
                jsonX.replaceOp(['drawings', drawing.drawingId, 'srcRect'], firstCrop, finalCrop),
            ]) {
                expect(commands.syncExecuteCommand(RichTextEditingMutation.id, {
                    unitId: render.unitId,
                    actions,
                    textRanges: null,
                })).toBeTruthy();
            }
            await vi.advanceTimersByTimeAsync(34);

            expect([...transformer.getSelectedObjectMap().keys()]).toEqual(keys);
            keys.forEach((key, index) => {
                const replacement = render.scene.getObject(key);
                expect(replacement).toBeTruthy();
                expect(replacement).not.toBe(originals[index]);
                expect(replacement).toHaveProperty('srcRect', finalCrop);
                expect(transformer.getSelectedObjectMap().get(key)).toBe(replacement);
            });
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
            vi.useRealTimers();
        }
    });

    it('discards a queued changeset appearance refresh when its render controller is disposed', async () => {
        vi.useFakeTimers();
        const { univer, render, drawing, manager, commands, controller } = await createRepeatedImageTestBed('header-disposed-changeset');
        try {
            const add = vi.spyOn(manager, 'addNotification');
            const remove = vi.spyOn(manager, 'removeNotification');
            expect(commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: render.unitId,
                actions: JSONX.getInstance().insertOp(['drawings', drawing.drawingId, 'srcRect'], {
                    left: 0.2,
                    top: 0.1,
                    right: 0,
                    bottom: 0,
                }),
                textRanges: null,
            }, { fromChangeset: true })).toBeTruthy();
            controller.dispose();
            await Promise.resolve();
            await Promise.resolve();
            await vi.advanceTimersByTimeAsync(34);

            expect(remove).not.toHaveBeenCalled();
            expect(add).not.toHaveBeenCalled();
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
            vi.useRealTimers();
        }
    });

    it('keeps pending header selection when earlier instances finish loading before a layout refresh', async () => {
        vi.useFakeTimers();
        const { univer, render, drawing, manager, commands, controller } = await createRepeatedImageTestBed('header-staggered-selection');
        let finishSecondImage: (source: string) => void = () => {};
        const secondImage = new Promise<string>((resolve) => {
            finishSecondImage = resolve;
        });
        try {
            const keys = [0, 1].map((index) => getDrawingShapeKeyByDrawingSearch(drawing, index));
            const transformer = render.scene.getTransformerByCreate();
            keys.forEach((key) => transformer.setSelectedControl(render.scene.getObject(key)!));
            const imageIo = univer.__getInjector().get(IImageIoService);
            vi.spyOn(imageIo, 'getImageSourceCache').mockReturnValue(null);
            let imageRequests = 0;
            const resolvedImageUrl = 'data:image/png;base64,header';
            vi.spyOn(imageIo, 'getImage').mockImplementation(async () => {
                imageRequests++;
                return imageRequests === 2 ? secondImage : resolvedImageUrl;
            });
            expect(commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: render.unitId,
                actions: JSONX.getInstance().replaceOp(
                    ['drawings', drawing.drawingId, 'imageSourceType'],
                    ImageSourceType.BASE64,
                    ImageSourceType.UUID
                ),
                textRanges: null,
            })).toBeTruthy();
            await vi.advanceTimersByTimeAsync(34);
            expect(render.scene.getObject(keys[0])).toBeTruthy();
            expect(render.scene.getObject(keys[1])).toBeFalsy();

            const current = manager.getDrawingByParam(drawing)!;
            (controller as unknown as {
                _handleMultiDrawingsTransform: (drawings: IDrawingParam[]) => void;
            })._handleMultiDrawingsTransform([{
                ...current,
                transforms: current.transforms!.map((transform) => ({ ...transform, left: (transform.left ?? 0) + 1 })),
            }]);
            expect(transformer.getSelectedObjectMap().get(keys[0])).toBe(render.scene.getObject(keys[0]));
            transformer.refreshControls();
            finishSecondImage(resolvedImageUrl);
            await vi.advanceTimersByTimeAsync(1);

            expect([...transformer.getSelectedObjectMap().keys()]).toEqual(keys);
            keys.forEach((key) => {
                expect(transformer.getSelectedObjectMap().get(key)).toBe(render.scene.getObject(key));
            });
        } finally {
            finishSecondImage('data:image/png;base64,header');
            univer.dispose();
            vi.restoreAllMocks();
            vi.useRealTimers();
        }
    });

    it.each(['clear', 'select another object', 'start a transform', 'remove', 'dispose'])('does not restore pending image selection after %s', async (action) => {
        vi.useFakeTimers();
        const { univer, model, render, drawing, commands, controller } = await createRepeatedImageTestBed(`header-selection-${action}`);
        try {
            const key = getDrawingShapeKeyByDrawingSearch(drawing, 0);
            const transformer = render.scene.getTransformerByCreate();
            transformer.setSelectedControl(render.scene.getObject(key)!);
            expect(commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: render.unitId,
                actions: JSONX.getInstance().insertOp(['drawings', drawing.drawingId, 'srcRect'], {
                    left: 0.2,
                    top: 0.1,
                    right: 0,
                    bottom: 0,
                }),
                textRanges: null,
            })).toBeTruthy();

            const other = new Rect('other-selection', { left: 40, top: 40, width: 10, height: 10 });
            render.scene.addObject(other);
            if (action === 'clear') {
                transformer.clearSelectedObjects();
            } else if (action === 'select another object') {
                transformer.setSelectedControl(other);
            } else if (action === 'start a transform') {
                transformer.activeAnObject(other);
            } else if (action === 'remove') {
                expect(commands.syncExecuteCommand(RichTextEditingMutation.id, {
                    unitId: render.unitId,
                    actions: JSONX.getInstance().removeOp(['drawings', drawing.drawingId], model.getSnapshot().drawings!.a),
                    textRanges: null,
                })).toBeTruthy();
            } else {
                controller.dispose();
            }
            await vi.advanceTimersByTimeAsync(34);

            if (action === 'remove') {
                expect(render.scene.getObject(key)).toBeFalsy();
            } else {
                expect(render.scene.getObject(key)).toBeTruthy();
            }
            expect(transformer.getSelectedObjectMap().has(key)).toBe(false);
            if (action === 'select another object' || action === 'start a transform') {
                expect(transformer.getSelectedObjectMap().get(other.oKey)).toBe(other);
            }
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
            vi.useRealTimers();
        }
    });

    it('refreshes drawings when scrolling materializes pages without a layout progress event', () => {
        vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const controller = Object.create(DocDrawingTransformUpdateController.prototype);
        const currentSkeleton$ = new Subject();
        const skeleton = {
            layoutProgress$: new Subject(),
            layoutPageMaterialized$: new Subject<void>(),
        };
        const subscriptions: Array<{ unsubscribe: () => void }> = [];
        controller.disposeWithMe = (subscription: { unsubscribe: () => void }) => subscriptions.push(subscription);
        controller._context = { mainComponent: null };
        controller._docSkeletonManagerService = { currentSkeleton$ };
        controller._docRefreshDrawingsService = { refreshDrawings$: new Subject() };
        controller._publicationTracker = new DocDrawingPublicationTracker();
        controller._refreshDrawing = vi.fn();
        controller._initialRenderRefresh();
        try {
            currentSkeleton$.next(skeleton);
            expect(controller._refreshDrawing).toHaveBeenCalledTimes(1);
            skeleton.layoutPageMaterialized$.next();
            expect(controller._refreshDrawing).toHaveBeenCalledTimes(2);
            expect(controller._refreshDrawing).toHaveBeenLastCalledWith(skeleton);
            currentSkeleton$.next(null);
            skeleton.layoutPageMaterialized$.next();
            expect(controller._refreshDrawing).toHaveBeenCalledTimes(2);
        } finally {
            subscriptions.forEach((subscription) => subscription.unsubscribe());
            vi.unstubAllGlobals();
        }
    });

    it('does not eagerly refresh drawings for table metadata mutations', () => {
        expect(doesDocMutationAffectDrawingPresentation([
            'tableSource',
            'table-1',
            'tableColumns',
            0,
            'size',
            'width',
            'v',
            { r: 28, i: 32 },
        ] as never)).toBe(false);
        expect(doesDocMutationAffectDrawingPresentation([
            'drawings',
            'drawing-1',
            'docTransform',
            { r: {}, i: { angle: 1 } },
        ] as never)).toBe(true);
        expect([...getDocMutationAffectedDrawingIds([
            'drawings',
            'drawing-1',
            'docTransform',
            { r: {}, i: { angle: 1 } },
        ] as never)!]).toEqual(['drawing-1']);
        expect(getDocMutationAffectedDrawingIds([
            'drawingsOrder',
            { r: [], i: ['drawing-1'] },
        ] as never)).toBeNull();
    });

    it('filters unchanged drawing transform notifications but preserves viewport refreshes', () => {
        const current = {
            unitId: 'doc-1',
            subUnitId: 'doc-1',
            drawingId: 'drawing-1',
            drawingType: 0,
            behindText: false,
            hidden: false,
            isMultiTransform: BooleanNumber.FALSE,
            transform: { left: 10, top: 20, width: 30, height: 40 },
            transforms: [],
        };

        expect(shouldRefreshDocDrawingTransform(current as never, { ...current } as never)).toBe(false);
        expect(shouldRefreshDocDrawingTransform(current as never, {
            ...current,
            transform: { ...current.transform, left: 11 },
        } as never)).toBe(true);
        expect(shouldRefreshDocDrawingTransform(current as never, {
            ...current,
            customBlockRenderViewport: { contentWidth: 100 },
        } as never)).toBe(true);
        expect(shouldRefreshDocDrawingTransform(current as never, {
            ...current,
            selectable: false,
        } as never)).toBe(true);
    });

    it('publishes preview-only drawings as non-selectable and restores canonical drawings', () => {
        const controller = Object.create(DocDrawingTransformUpdateController.prototype);
        controller._context = {
            unit: { getSnapshot: () => ({ drawings: {} }) },
        };
        controller._liquid = new Liquid();
        const drawing = {
            aLeft: 10,
            aTop: 20,
            width: 30,
            height: 40,
            angle: 0,
            drawingId: 'drawing-1',
            drawingOrigin: {
                layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                behindDoc: BooleanNumber.FALSE,
                docTransform: { positionH: {}, positionV: {} },
            },
        };
        const page = {
            footerId: '',
            headerId: '',
            isLayoutPlaceholder: true,
            marginBottom: 10,
            marginLeft: 10,
            marginRight: 10,
            marginTop: 10,
            pageHeight: 300,
            pageWidth: 200,
            skeColumnGroups: new Map(),
            skeDrawings: new Map([['drawing-1', drawing]]),
            skeTables: new Map(),
        };
        const previewDrawings = {} as Record<string, { selectable: boolean }>;

        controller._collectPublishedPageDrawingPositions(
            'doc-1',
            page,
            new Map(),
            new Map(),
            0,
            0,
            previewDrawings
        );
        expect(previewDrawings['drawing-1']).toMatchObject({ selectable: false });

        page.isLayoutPlaceholder = false;
        const canonicalDrawings = {} as Record<string, { selectable: boolean }>;
        controller._collectPublishedPageDrawingPositions(
            'doc-1',
            page,
            new Map(),
            new Map(),
            0,
            0,
            canonicalDrawings
        );
        expect(canonicalDrawings['drawing-1']).toMatchObject({ selectable: true });
    });

    it('refreshes only incremental publications that can change drawing transforms', () => {
        const drawing = {};
        const pages = [
            { headerId: '', footerId: '', pageWidth: 100, skeDrawings: new Map([['cover', drawing]]), skeTables: new Map(), skeColumnGroups: new Map() },
            { headerId: '', footerId: '', pageWidth: 100, skeDrawings: new Map(), skeTables: new Map(), skeColumnGroups: new Map() },
            { headerId: '', footerId: '', pageWidth: 100, skeDrawings: new Map([['later', drawing]]), skeTables: new Map(), skeColumnGroups: new Map() },
        ];
        const skeleton = {
            getSkeletonData: () => ({
                pages,
                skeHeaders: new Map(),
                skeFooters: new Map(),
            }),
        };
        const tracker = new DocDrawingPublicationTracker();
        const progress = (overrides: Partial<DocumentDrawingPublicationProgress>): DocumentDrawingPublicationProgress => ({
            generation: 1,
            didPublish: true,
            didPublishAnchor: false,
            publishedPageCount: 1,
            reason: 'initial',
            complete: false,
            ...overrides,
        });

        expect(tracker.shouldRefresh(skeleton, progress({}))).toBe(true);
        expect(tracker.shouldRefresh(skeleton, progress({ publishedPageCount: 2 }))).toBe(false);
        expect(tracker.shouldRefresh(skeleton, progress({ publishedPageCount: 3 }))).toBe(true);
        expect(tracker.shouldRefresh(skeleton, progress({
            generation: 2,
            reason: 'edit',
            publishedPageCount: 3,
        }))).toBe(false);
        expect(tracker.shouldRefresh(skeleton, progress({
            generation: 2,
            reason: 'edit',
            didPublishAnchor: true,
            publishedPageCount: 3,
        }))).toBe(true);
    });

    it('refreshes when a later anchor resolves a drawing onto an already published page', () => {
        const firstPageDrawings = new Map();
        const pages = [
            { headerId: '', footerId: '', pageWidth: 100, skeDrawings: firstPageDrawings, skeTables: new Map(), skeColumnGroups: new Map() },
            { headerId: '', footerId: '', pageWidth: 100, skeDrawings: new Map(), skeTables: new Map(), skeColumnGroups: new Map() },
        ];
        const skeleton = {
            getSkeletonData: () => ({
                pages,
                skeHeaders: new Map(),
                skeFooters: new Map(),
            }),
        };
        const tracker = new DocDrawingPublicationTracker();
        const progress = (publishedPageCount: number): DocumentDrawingPublicationProgress => ({
            generation: 1,
            didPublish: true,
            didPublishAnchor: false,
            publishedPageCount,
            reason: 'edit',
            complete: false,
        });

        expect(tracker.shouldRefresh(skeleton, progress(1))).toBe(false);
        expect(tracker.shouldRefresh(skeleton, progress(2))).toBe(false);

        firstPageDrawings.set('late-drawing', {});

        expect(tracker.shouldRefresh(skeleton, progress(2))).toBe(true);

        // The next visible layout can reposition an already published drawing.
        firstPageDrawings.set('late-drawing', { aTop: 80 });
        expect(tracker.shouldRefresh(skeleton, { ...progress(2), didPublishEmbeddedGeometry: true })).toBe(true);
        expect(tracker.shouldRefresh(skeleton, progress(2))).toBe(false);
    });

    it.each(['column', 'footnote', 'header', 'footer'])('refreshes when a published %s contains drawings', (scope) => {
        const nestedPage = {
            skeDrawings: new Map([['column-drawing', {}]]),
            skeTables: new Map(),
            skeColumnGroups: new Map(),
        };
        const pages = [{
            headerId: scope === 'header' ? 'header' : '',
            footerId: scope === 'footer' ? 'footer' : '',
            headerLayoutKey: 'page-1',
            footerLayoutKey: 'page-1',
            pageWidth: 100,
            skeDrawings: new Map(),
            skeTables: new Map(),
            skeColumnGroups: new Map(scope === 'column'
                ? [['column-group', {
                    columns: [{ page: nestedPage }],
                }]]
                : []),
            notes: scope === 'footnote' ? [{ page: nestedPage }] : [],
        }];
        const skeleton = {
            getSkeletonData: () => ({
                pages,
                skeHeaders: new Map(scope === 'header' ? [['header', new Map([['page-1', nestedPage]])]] : []),
                skeFooters: new Map(scope === 'footer' ? [['footer', new Map([['page-1', nestedPage]])]] : []),
            }),
        };
        const tracker = new DocDrawingPublicationTracker();

        expect(tracker.shouldRefresh(skeleton, {
            generation: 1,
            didPublish: true,
            didPublishAnchor: false,
            publishedPageCount: 1,
            reason: 'initial',
            complete: false,
        })).toBe(true);
    });

    it('projects drawings in table cells through table, row, cell and scroll offsets', () => {
        setDocsTableRenderViewportProvider((unitId, tableId) => {
            if (unitId !== 'unit-1' || tableId !== 'table-1') {
                return null;
            }

            return {
                contentWidth: 480,
                scrollLeft: 30,
                viewportWidth: 160,
            };
        });

        const table = {
            left: 40,
            tableId: 'table-1#-#0',
            top: 80,
        };
        const row = {
            top: 12,
        };
        const cell = {
            left: 120,
            marginLeft: 8,
            marginTop: 6,
        };

        expect(getDocsTableCellDrawingOffset('unit-1', table as never, row as never, cell as never)).toEqual({
            left: 138,
            top: 98,
        });
    });

    it('resolves a table cell drawing anchor to the host page and scrolled cell offset', () => {
        setDocsTableRenderViewportProvider((unitId, tableId) => {
            if (unitId !== 'unit-1' || tableId !== 'table-1') {
                return null;
            }

            return {
                contentWidth: 480,
                scrollLeft: 30,
                viewportWidth: 160,
            };
        });

        const hostPage = { type: 'body' };
        const cell = {
            left: 120,
            marginLeft: 8,
            marginTop: 6,
        };
        const row = {
            cells: [cell],
            top: 12,
        };
        const table = {
            left: 40,
            parent: hostPage,
            rows: [row],
            tableId: 'table-1#-#0',
            top: 80,
        };
        Object.assign(row, { parent: table });
        Object.assign(cell, { parent: row });

        expect(getDocsTableCellAnchorContext('unit-1', cell as never)).toMatchObject({
            hostPage,
            offset: {
                left: 138,
                top: 98,
            },
        });
    });

    it('refreshes normal, table-cell, header, and multi-transform drawings into drawing notifications', () => {
        const selectedShape = {};
        const currentDrawings: Record<string, unknown> = {};
        const transformer = {
            getSelectedObjectMap: vi.fn(() => new Map([['multi-drawing', selectedShape]])),
            setSelectedControl: vi.fn(),
            refreshControls: vi.fn(),
        };
        const context = {
            unitId: 'unit-1',
            unit: {
                getSnapshot: vi.fn(() => ({ drawings: currentDrawings })),
            },
            mainComponent: {
                left: 5,
                top: 7,
                pageLayoutType: 0,
                pageMarginLeft: 0,
                pageMarginTop: 20,
            },
            scene: {
                getTransformer: vi.fn(() => transformer),
                getObject: vi.fn((key) => key === 'multi-drawing' ? selectedShape : null),
            },
        };
        const drawingManagerService = {
            refreshTransform: vi.fn(),
            getDrawingByParam: vi.fn((drawing) => drawing.drawingId === 'multi-drawing'
                ? { drawingId: drawing.drawingId, isMultiTransform: BooleanNumber.TRUE }
                : undefined),
            getDrawingData: vi.fn(() => ({
                'multi-drawing': { drawingId: 'multi-drawing', isMultiTransform: BooleanNumber.TRUE },
                'stale-multi': { drawingId: 'stale-multi', isMultiTransform: BooleanNumber.TRUE },
                'stale-normal': {
                    drawingId: 'stale-normal',
                    transform: { left: 0, top: 0, width: 100, height: 100, angle: 0 },
                },
            })),
            removeNotification: vi.fn(),
            addNotification: vi.fn(),
        };
        const coordinatorInjector = new Injector([[DocDrawingGestureService]]);
        try {
            const controller = Object.create(DocDrawingTransformUpdateController.prototype);
            controller._pendingMultiDrawingSelection = new Set<string>();
            controller._docDrawingGestureService = coordinatorInjector.get(DocDrawingGestureService);
            controller._context = context;
            controller._drawingManagerService = drawingManagerService;
            controller._liquid = new Liquid();
            const defaultDocTransform = {
                positionH: {},
                positionV: {},
            };

            const normalDrawing = {
                aLeft: 10,
                aTop: 20,
                width: 30,
                height: 40,
                angle: 5,
                drawingId: 'normal-drawing',
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: BooleanNumber.TRUE,
                    docTransform: defaultDocTransform,
                },
            };
            const pageRelativeDrawing = {
                ...normalDrawing,
                drawingId: 'page-relative-drawing',
                drawingOrigin: {
                    ...normalDrawing.drawingOrigin,
                    docTransform: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 99 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 88 },
                    },
                },
            };
            currentDrawings['page-relative-drawing'] = {
                ...pageRelativeDrawing.drawingOrigin,
                behindDoc: BooleanNumber.FALSE,
                docTransform: {
                    angle: 6,
                    size: { width: 31, height: 41 },
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 109 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 98 },
                },
            };
            const squareDrawing = {
                ...normalDrawing,
                aLeft: 88,
                aTop: 75,
                drawingId: 'square-drawing',
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    behindDoc: BooleanNumber.FALSE,
                    docTransform: pageRelativeDrawing.drawingOrigin.docTransform,
                },
            };
            const topBottomDrawing = {
                ...squareDrawing,
                aLeft: 88,
                aTop: 75,
                drawingId: 'top-bottom-drawing',
                drawingOrigin: {
                    ...squareDrawing.drawingOrigin,
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                },
            };
            const headerDrawing = {
                aLeft: 3,
                aTop: 4,
                width: 9,
                height: 10,
                angle: 0,
                drawingId: 'header-drawing',
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    docTransform: defaultDocTransform,
                },
            };
            const tableCellDrawing = {
                aLeft: 1,
                aTop: 2,
                width: 11,
                height: 12,
                angle: 0,
                drawingId: 'cell-drawing',
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    docTransform: defaultDocTransform,
                },
            };
            const columnDrawing = {
                ...tableCellDrawing,
                aLeft: 2,
                aTop: 3,
                drawingId: 'column-drawing',
            };
            const columnTableCellDrawing = {
                ...tableCellDrawing,
                drawingId: 'column-table-cell-drawing',
            };
            const inlineDrawing = {
                aLeft: 15,
                aTop: 25,
                width: 35,
                height: 45,
                angle: 0,
                drawingId: 'inline-drawing',
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.INLINE,
                    behindDoc: BooleanNumber.FALSE,
                    docTransform: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 99 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 88 },
                    },
                },
            };
            const multiDrawingOnPage = {
                aLeft: 6,
                aTop: 8,
                width: 13,
                height: 14,
                angle: 2,
                drawingId: 'multi-drawing',
                drawingOrigin: {
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    behindDoc: BooleanNumber.FALSE,
                    isMultiTransform: BooleanNumber.TRUE,
                    docTransform: defaultDocTransform,
                },
            };
            const multiDrawingInHeader = {
                ...multiDrawingOnPage,
                aLeft: 16,
                aTop: 18,
            };
            const cell = {
                left: 7,
                marginLeft: 2,
                marginTop: 3,
                skeDrawings: new Map([['cell-drawing', tableCellDrawing]]),
                skeTables: [],
            };
            const table = {
                left: 30,
                top: 40,
                tableId: 'table-1#-#0',
                rows: [{
                    top: 4,
                    cells: [cell],
                }],
            };
            const columnTableCell = {
                left: 3,
                marginLeft: 1,
                marginTop: 1,
                skeDrawings: new Map([['column-table-cell-drawing', columnTableCellDrawing]]),
                skeTables: new Map(),
                skeColumnGroups: new Map(),
            };
            const columnTable = {
                left: 4,
                top: 5,
                tableId: 'column-table#-#0',
                rows: [{
                    top: 2,
                    cells: [columnTableCell],
                }],
            };
            const columnPage = {
                marginLeft: 0,
                marginTop: 0,
                skeDrawings: new Map([['column-drawing', columnDrawing]]),
                skeTables: new Map([['column-table', columnTable]]),
                skeColumnGroups: new Map(),
            };
            const columnGroup = {
                left: 50,
                top: 60,
                columns: [{
                    left: 8,
                    top: 9,
                    page: columnPage,
                }],
            };
            const page = {
                headerId: 'header-1',
                pageWidth: 200,
                pageHeight: 300,
                marginLeft: 11,
                marginTop: 13,
                marginBottom: 17,
                skeDrawings: new Map([
                    ['normal-drawing', normalDrawing],
                    ['page-relative-drawing', pageRelativeDrawing],
                    ['square-drawing', squareDrawing],
                    ['top-bottom-drawing', topBottomDrawing],
                    ['inline-drawing', inlineDrawing],
                    ['multi-drawing', multiDrawingOnPage],
                ]),
                skeTables: [table],
                skeColumnGroups: new Map([['column-group', columnGroup]]),
            };
            const headerPage = {
                marginTop: 19,
                skeDrawings: new Map([
                    ['header-drawing', headerDrawing],
                    ['multi-drawing', multiDrawingInHeader],
                ]),
                skeTables: [],
            };
            const skeleton = {
                getLayoutProgress: () => null,
                getSkeletonData: () => ({
                    pages: [page],
                    skeHeaders: new Map([['header-1', new Map([[200, headerPage]])]]),
                    skeFooters: new Map(),
                }),
            };

            controller._refreshDrawing(skeleton);

            expect(drawingManagerService.refreshTransform).toHaveBeenCalledWith([
                expect.objectContaining({
                    drawingId: 'header-drawing',
                    transform: expect.objectContaining({ left: 19, top: 30, width: 9, height: 10, angle: 0 }),
                }),
                expect.objectContaining({
                    drawingId: 'normal-drawing',
                    behindText: true,
                    transform: expect.objectContaining({ left: 26, top: 40, width: 30, height: 40, angle: 5 }),
                }),
                expect.objectContaining({
                    drawingId: 'page-relative-drawing',
                    behindText: false,
                    transform: expect.objectContaining({ left: 114, top: 105, width: 31, height: 41, angle: 6 }),
                }),
                expect.objectContaining({
                    drawingId: 'square-drawing',
                    transform: expect.objectContaining({ left: 104, top: 95, width: 30, height: 40, angle: 5 }),
                }),
                expect.objectContaining({
                    drawingId: 'top-bottom-drawing',
                    transform: expect.objectContaining({ left: 104, top: 95, width: 30, height: 40, angle: 5 }),
                }),
                expect.objectContaining({
                    drawingId: 'inline-drawing',
                    transform: expect.objectContaining({ left: 31, top: 45, width: 35, height: 45, angle: 0 }),
                }),
                expect.objectContaining({
                    drawingId: 'cell-drawing',
                    transform: expect.objectContaining({ left: 56, top: 69, width: 11, height: 12, angle: 0 }),
                }),
                expect.objectContaining({
                    drawingId: 'column-drawing',
                    transform: expect.objectContaining({ left: 76, top: 92, width: 11, height: 12, angle: 0 }),
                }),
                expect.objectContaining({
                    drawingId: 'column-table-cell-drawing',
                    transform: expect.objectContaining({ left: 83, top: 99, width: 11, height: 12, angle: 0 }),
                }),
                expect.objectContaining({
                    drawingId: 'stale-normal',
                    hidden: true,
                    transform: expect.objectContaining({ left: 0, top: 0, width: 100, height: 100, angle: 0 }),
                }),
            ]);
            expect(drawingManagerService.removeNotification).toHaveBeenCalledWith([
                { drawingId: 'stale-multi', isMultiTransform: BooleanNumber.TRUE, hidden: true },
            ]);
            expect(drawingManagerService.refreshTransform).toHaveBeenLastCalledWith([
                expect.objectContaining({
                    drawingId: 'multi-drawing',
                    isMultiTransform: BooleanNumber.TRUE,
                    transforms: [
                        expect.objectContaining({ left: 32, top: 44, width: 13, height: 14, angle: 2 }),
                        expect.objectContaining({ left: 22, top: 28, width: 13, height: 14, angle: 2 }),
                    ],
                }),
            ]);
            expect(transformer.setSelectedControl).not.toHaveBeenCalled();
        } finally {
            coordinatorInjector.dispose();
        }
    });

    it('projects a document page clip bound in scene coordinates before page padding is applied', () => {
        expect(getDocsDrawingPageClipBounds({
            docsLeft: 20,
            docsTop: 30,
            pageOffsetLeft: 100,
            pageOffsetTop: 200,
            page: {
                pageWidth: 793,
                pageHeight: 1122,
                marginLeft: 48,
                marginTop: 48,
            },
        } as never)).toEqual({
            left: 120,
            top: 230,
            width: 793,
            height: 1122,
        });
    });

    it('projects a table cell drawing clip bound through the cell offset', () => {
        expect(getDocsDrawingPageClipBounds({
            docsLeft: 20,
            docsTop: 30,
            pageOffsetLeft: 100,
            pageOffsetTop: 200,
            clipOffsetLeft: 138,
            clipOffsetTop: 98,
            page: {
                pageWidth: 321,
                pageHeight: 300,
            },
        })).toEqual({
            left: 258,
            top: 328,
            width: 321,
            height: 300,
        });
    });

    it('does not crop cell-anchored pictures to the vertically aligned text origin', () => {
        expect(getDocsDrawingPageClipBounds({
            docsLeft: 20,
            docsTop: 30,
            pageOffsetLeft: 100,
            pageOffsetTop: 200,
            clipOffsetLeft: 138,
            clipOffsetTop: 98 + 141,
            page: {
                type: DocumentSkeletonPageType.CELL,
                pageWidth: 321,
                pageHeight: 300,
                marginLeft: 8,
                marginTop: 141,
            },
        })).toEqual({ left: 250, top: 328, width: 321, height: 300 });
    });

    it('restores visibility and presentation when publishing a previously hidden header drawing', () => {
        const coordinatorInjector = new Injector([[DocDrawingGestureService]]);
        try {
            const controller = Object.create(DocDrawingTransformUpdateController.prototype);
            controller._pendingMultiDrawingSelection = new Set<string>();
            controller._docDrawingGestureService = coordinatorInjector.get(DocDrawingGestureService);
            const drawing = { drawingId: 'logo', hidden: true, source: 'image-source' };
            const update = {
                drawingId: 'logo',
                hidden: false,
                behindText: true,
                selectable: false,
                isMultiTransform: BooleanNumber.TRUE,
                transform: { left: 10, top: 20, width: 30, height: 40 },
                transforms: [{ left: 10, top: 20, width: 30, height: 40 }],
            };
            controller._context = {
                unitId: 'doc',
                scene: { getTransformer: () => undefined },
            };
            controller._drawingManagerService = {
                getDrawingByParam: () => drawing,
                getDrawingData: () => ({ logo: drawing }),
                removeNotification: vi.fn(),
                refreshTransform: vi.fn(() => expect(drawing).toMatchObject(update)),
            };
            controller._handleMultiDrawingsTransform([update]);
            expect(controller._drawingManagerService.refreshTransform).toHaveBeenCalledWith([update]);
            expect(drawing.source).toBe('image-source');
        } finally {
            coordinatorInjector.dispose();
        }
    });

    it('anchors footer drawings at the same bottom-aligned origin as footer text', () => {
        const controller = Object.create(DocDrawingTransformUpdateController.prototype);
        controller._context = {
            unit: { getSnapshot: () => ({ drawings: {} }) },
        };
        controller._liquid = new Liquid();
        const footerDrawing = {
            aLeft: 10,
            aTop: 4,
            width: 20,
            height: 12,
            angle: 0,
            drawingId: 'footer-drawing',
            drawingOrigin: {
                layoutType: PositionedObjectLayoutType.INLINE,
                behindDoc: BooleanNumber.FALSE,
                docTransform: { positionH: {}, positionV: {} },
            },
        };
        const page = {
            pageWidth: 800,
            pageHeight: 1100,
            marginLeft: 50,
            marginTop: 40,
            marginBottom: 70,
            footerId: 'footer',
            skeDrawings: new Map(),
            skeTables: new Map(),
            skeColumnGroups: new Map(),
        };
        const footer = {
            height: 16,
            marginTop: 5,
            marginBottom: 30,
            pageWidth: 800,
            pageHeight: 16,
            skeDrawings: new Map([['footer-drawing', footerDrawing]]),
            skeTables: new Map(),
            skeColumnGroups: new Map(),
        };
        const published = {} as Record<string, { transform: { left: number; top: number } }>;
        controller._collectPublishedPageDrawingPositions(
            'doc',
            page,
            new Map(),
            new Map([['footer', new Map([[800, footer]])]]),
            0,
            0,
            published,
            1
        );
        // Footer bottom-aligned origin is pageHeight(1100) - footer.marginBottom(30) - footer.height(16) = 1054.
        expect(published['footer-drawing'].transform).toMatchObject({
            left: 50 + 10,
            top: 1054 + 4,
        });
    });

    it('allows floating pictures to overflow a cell without crossing the document page', () => {
        const config = {
            docsLeft: 20,
            docsTop: 30,
            pageOffsetLeft: 0,
            pageOffsetTop: 0,
            clipOffsetLeft: 60,
            clipOffsetTop: 900,
            overflowClipBounds: { left: 20, top: 30, width: 794, height: 1123 },
            page: { type: DocumentSkeletonPageType.CELL, pageWidth: 200, pageHeight: 155 },
        };
        expect(getDocsDrawingPageClipBounds({
            ...config,
            drawingLayoutType: PositionedObjectLayoutType.WRAP_NONE,
        })).toEqual(config.overflowClipBounds);
        expect(getDocsDrawingPageClipBounds({
            ...config,
            drawingLayoutType: PositionedObjectLayoutType.INLINE,
        })).toEqual({ left: 80, top: 930, width: 200, height: 155 });
    });

    it('paints measured inline-object dimensions without changing source or overriding live floating transforms', () => {
        const source = {
            layoutType: PositionedObjectLayoutType.INLINE,
            docTransform: {
                angle: 0,
                size: { width: 100, height: 44 },
                positionH: { relativeFrom: ObjectRelativeFromH.COLUMN },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH },
            },
        };
        const measured = getDocsOverlayRuntimeDrawing(source, undefined, { width: 100, height: 76 });
        expect(measured.docTransform.size).toEqual({ width: 100, height: 76 });
        expect(source.docTransform.size.height).toBe(44);
        const overlay = { ...source, layoutType: PositionedObjectLayoutType.WRAP_NONE };
        const edited = { ...overlay, docTransform: { ...overlay.docTransform, size: { width: 120, height: 90 } } };
        expect(getDocsOverlayRuntimeDrawing(overlay, edited, { width: 100, height: 76 })).toBe(edited);
    });

    it.each([DocumentSkeletonPageType.HEADER, DocumentSkeletonPageType.FOOTER])('clips small foreground story drawings to physical page bounds (story: %s)', (type) => {
        const hostPage = { pageWidth: 794, pageHeight: 1123 };
        expect(getDocsDrawingClipPage({
            page: { type, pageWidth: 602, pageHeight: 510 },
            hostPage,
            drawing: { behindText: false, transform: { width: 175, height: 33 } },
        })).toBe(hostPage);
    });

    it('clips page-sized header background drawings to the host document page', () => {
        const headerPage = {
            pageWidth: 589,
            pageHeight: 476,
        };
        const hostPage = {
            pageWidth: 816,
            pageHeight: 1056,
        };

        expect(getDocsDrawingClipPage({
            drawing: {
                behindText: true,
                transform: {
                    width: 815,
                    height: 1055,
                },
            },
            hostPage,
            page: headerPage,
        })).toBe(hostPage);

        expect(getDocsDrawingClipPage({
            drawing: {
                behindText: true,
                transform: {
                    width: 120,
                    height: 40,
                },
            },
            hostPage,
            page: headerPage,
        })).toBe(headerPage);
    });

    it('clips overflowing header cover drawings to the host document page', () => {
        const headerPage = {
            pageWidth: 601,
            pageHeight: 510,
        };
        const hostPage = {
            pageWidth: 794,
            pageHeight: 1123,
        };

        expect(getDocsDrawingClipPage({
            drawing: {
                behindText: true,
                transform: {
                    width: 803,
                    height: 682,
                },
            },
            hostPage,
            page: headerPage,
        })).toBe(hostPage);
    });

    it('positions page-sized header backgrounds against the host page width', () => {
        expect(getDocsPageRelativeDrawingLeft({
            hostPage: {
                pageWidth: 816,
            },
            positionH: {
                align: AlignTypeH.RIGHT,
                relativeFrom: ObjectRelativeFromH.PAGE,
            },
            width: 815,
        })).toBe(1);
    });

    it('positions page-sized header backgrounds against the host page height', () => {
        expect(getDocsPageRelativeDrawingTop({
            hostPage: {
                pageHeight: 1056,
            },
            positionV: {
                align: AlignTypeV.TOP,
                relativeFrom: ObjectRelativeFromV.PAGE,
            },
            height: 1055,
        })).toBe(0);

        expect(getDocsPageRelativeDrawingTop({
            hostPage: {
                pageHeight: 1056,
            },
            positionV: {
                align: AlignTypeV.BOTTOM,
                relativeFrom: ObjectRelativeFromV.PAGE,
            },
            height: 1055,
        })).toBe(1);
    });

    it.each([
        PositionedObjectLayoutType.WRAP_NONE,
        PositionedObjectLayoutType.WRAP_SQUARE,
        PositionedObjectLayoutType.WRAP_POLYGON,
        PositionedObjectLayoutType.WRAP_THROUGH,
        PositionedObjectLayoutType.WRAP_TIGHT,
        PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
    ])('uses page coordinates for floating drawing layout %s regardless of text wrapping', (drawingLayoutType) => {
        const page = { pageWidth: 793.4, pageHeight: 1121.13 };
        const anchor = getDocsPageRelativeDrawingAnchorPage({ page, clipPage: page, drawingLayoutType });
        expect(anchor).toBe(page);
        expect(getDocsPageRelativeDrawingLeft({
            hostPage: anchor!,
            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 35.4 },
            width: 755.4,
        })).toBe(35.4);
        expect(getDocsPageRelativeDrawingAnchorPage({
            page,
            clipPage: page,
            drawingLayoutType: PositionedObjectLayoutType.INLINE,
        })).toBeUndefined();
    });

    it('uses body pages as page-relative drawing anchors when no host page exists', () => {
        const bodyPage = {
            pageWidth: 816,
            pageHeight: 1056,
        };

        expect(getDocsPageRelativeDrawingAnchorPage({
            page: bodyPage,
            clipPage: bodyPage,
        })).toBe(bodyPage);
    });

    it('keeps a table-cell drawing in the translated cell coordinate space', () => {
        const cell = { type: DocumentSkeletonPageType.CELL, pageWidth: 200, pageHeight: 40 };
        expect(getDocsPageRelativeDrawingAnchorPage({
            page: cell,
            clipPage: cell,
            drawingLayoutType: PositionedObjectLayoutType.WRAP_NONE,
        })).toBeUndefined();
    });

    it('renders header and footer drawings in the host page behind-text layer', () => {
        expect(getDocsDrawingBehindText({
            drawingOrigin: {
                layoutType: PositionedObjectLayoutType.WRAP_NONE,
                behindDoc: BooleanNumber.FALSE,
            },
            hostPage: {
                pageWidth: 816,
                pageHeight: 1056,
            },
        } as never)).toBe(true);

        expect(getDocsDrawingBehindText({
            drawingOrigin: {
                layoutType: PositionedObjectLayoutType.WRAP_NONE,
                behindDoc: BooleanNumber.FALSE,
            },
        } as never)).toBe(false);
    });

    it('commits readonly reference pictures and keeps their resources correct through undo and redo', async () => {
        vi.useFakeTimers();
        const unitId = 'readonly-reference-picture-commit';
        const { univer, model, render, manager, commands } = await createRepeatedImageTestBed(unitId);
        const skeletonManager = render.with(DocSkeletonManagerService);
        const skeleton = skeletonManager.getSkeleton();
        const source = JSON.stringify(model.getSnapshot());
        const resource = univer.__getInjector().get(IResourceManagerService).getAllResourceHooks().find((hook) => hook.pluginName === 'DOC_DRAWING_PLUGIN')!;
        const saved = resource.toJson(unitId);
        const search = { unitId, subUnitId: unitId, drawingId: 'reference-picture' };
        const picture = {
            ...model.getDrawings()!.b,
            ...search,
            source: 'cached-header-image',
            imageSourceType: ImageSourceType.BASE64,
            layoutType: PositionedObjectLayoutType.INLINE,
        };
        const registration = registerDocumentReferenceLayoutResolver(model, {
            hasReferences: () => true,
            project: (document) => document.drawings?.[search.drawingId]
                ? undefined
                : {
                    ...document,
                    body: {
                        ...document.body!,
                        customBlocks: document.body!.customBlocks!.map((block) => block.blockId === 'b'
                            ? { ...block, blockId: search.drawingId }
                            : block),
                    },
                    drawings: { ...document.drawings, [search.drawingId]: picture },
                    drawingsOrder: [...document.drawingsOrder!, search.drawingId],
                },
        });
        try {
            skeleton.makeDirty(true);
            skeletonManager.recalculate();
            await vi.advanceTimersByTimeAsync(34);
            expect(manager.getDrawingByParam(search)).toMatchObject({ selectable: false });
            expect(resource.toJson(unitId)).toBe(saved);
            expect(JSON.stringify(model.getSnapshot())).toBe(source);
            expect(commands.syncExecuteCommand(InsertDocDrawingCommand.id, {
                unitId,
                drawings: [picture],
                textRange: { startOffset: 0, endOffset: 0 },
            })).toBe(true);
            univer.__getInjector().get(DocStateChangeManagerService).flushPendingChanges(unitId);
            await vi.advanceTimersByTimeAsync(34);
            expect(model.getDrawings()![search.drawingId]).toBeDefined();
            expect(manager.getDrawingByParam(search)).toBeDefined();
            expect(manager.getDrawingByParam(search)?.selectable).not.toBe(false);
            expect(render.scene.getObject(getDrawingShapeKeyByDrawingSearch(search))!.evented).toBe(true);
            expect(resource.toJson(unitId)).toContain(search.drawingId);
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            await vi.advanceTimersByTimeAsync(34);
            expect(model.getDrawings()![search.drawingId]).toBeUndefined();
            expect(manager.getDrawingByParam(search)).toMatchObject({ selectable: false });
            expect(render.scene.getObject(getDrawingShapeKeyByDrawingSearch(search))!.evented).toBe(false);
            expect(resource.toJson(unitId)).toBe(saved);
            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            await vi.advanceTimersByTimeAsync(34);
            expect(model.getDrawings()![search.drawingId]).toBeDefined();
            expect(manager.getDrawingByParam(search)).toBeDefined();
            expect(manager.getDrawingByParam(search)?.selectable).not.toBe(false);
            expect(new Set(manager.getDrawingOrder(unitId, unitId)).size).toBe(manager.getDrawingOrder(unitId, unitId).length);
            expect(render.scene.getObject(getDrawingShapeKeyByDrawingSearch(search))!.evented).toBe(true);
            expect(resource.toJson(unitId)).toContain(search.drawingId);
        } finally {
            registration.dispose();
            univer.dispose();
            vi.useRealTimers();
        }
    });

    it('renders transient reference pictures and removes them without saving or editing their resources', async () => {
        vi.useFakeTimers();
        const unitId = 'readonly-reference-pictures';
        const bed = await createRepeatedImageTestBed(unitId);
        const { univer, model, render, manager } = bed;
        const skeletonManager = render.with(DocSkeletonManagerService);
        const skeleton = skeletonManager.getSkeleton();
        const source = JSON.stringify(model.getSnapshot());
        const resource = univer.__getInjector().get(IResourceManagerService).getAllResourceHooks().find((hook) => hook.pluginName === 'DOC_DRAWING_PLUGIN')!;
        const saved = resource.toJson(unitId);
        const registration = registerDocumentReferenceLayoutResolver(model, {
            hasReferences: () => true,
            project: (document) => document.drawings?.['reference-picture']
                ? undefined
                : {
                    ...document,
                    body: {
                        ...document.body!,
                        customBlocks: document.body!.customBlocks!.map((block) => block.blockId === 'b'
                            ? { ...block, blockId: 'reference-picture' }
                            : block),
                    },
                    drawings: {
                        ...document.drawings,
                        'reference-picture': {
                            ...document.drawings!.b,
                            drawingId: 'reference-picture',
                            imageSourceType: ImageSourceType.BASE64,
                            source: 'cached-header-image',
                            layoutType: PositionedObjectLayoutType.INLINE,
                        },
                    },
                    drawingsOrder: [...document.drawingsOrder!, 'reference-picture'],
                },
        });
        try {
            skeleton.makeDirty(true);
            skeletonManager.recalculate();
            await vi.advanceTimersByTimeAsync(34);
            const search = { unitId, subUnitId: unitId, drawingId: 'reference-picture' };
            expect(manager.getDrawingByParam(search)).toBeDefined();
            const image = render.scene.getObject(getDrawingShapeKeyByDrawingSearch(search));
            expect(image).toBeDefined();
            expect(image!.evented).toBe(false);
            expect(JSON.stringify(model.getSnapshot())).toBe(source);
            expect(resource.toJson(unitId)).toBe(saved);

            registration.dispose();
            skeleton.makeDirty(true);
            skeletonManager.recalculate();
            await vi.advanceTimersByTimeAsync(34);
            expect(manager.getDrawingByParam(search)).toBeUndefined();
            expect(render.scene.getObject(getDrawingShapeKeyByDrawingSearch(search))).toBeUndefined();
            expect(JSON.stringify(model.getSnapshot())).toBe(source);
            expect(resource.toJson(unitId)).toBe(saved);
        } finally {
            registration.dispose();
            univer.dispose();
            vi.useRealTimers();
        }
    });

    it.each([DocumentFlavor.MODERN, DocumentFlavor.TRADITIONAL].flatMap((documentFlavor) =>
        [false, true].map((hasFlowBreak) => ({ documentFlavor, hasFlowBreak }))
    ))('moves page-relative overlays immediately and restores them through undo and redo ($documentFlavor, flow break: $hasFlowBreak)', async ({ documentFlavor, hasFlowBreak }) => {
        const unitId = `overlay-edit-${documentFlavor}-${hasFlowBreak}`;
        const { univer, model, render } = createDocDrawingTestBed(unitId);
        try {
            const injector = univer.__getInjector();
            const locale = injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: {} });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');
            const snapshot = model.getSnapshot();
            snapshot.documentStyle!.documentFlavor = documentFlavor;
            snapshot.drawings!.b.docTransform.positionV = { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 30 };
            if (hasFlowBreak) {
                snapshot.body!.paragraphs![1].paragraphStyle = { pageBreakBefore: BooleanNumber.TRUE };
            }
            model.reset(snapshot);
            const drawings = injector.get(IDrawingManagerService);
            const source = model.getDrawings()!.b;
            Object.assign(drawings.getDrawingByParam(source)!, source);
            const skeletonManager = render.with(DocSkeletonManagerService);
            skeletonManager.getViewModel().reset(model);
            skeletonManager.getSkeleton().makeDirty(true);
            skeletonManager.recalculate();
            injector.add([IEditorService, { useClass: EditorService }]);
            render.mainComponent = injector.createInstance(Documents, `${unitId}-document`);
            render.addRenderDependencies([[DocDrawingTransformUpdateController]]);
            render.with(DocDrawingTransformUpdateController);
            const commands = injector.get(ICommandService);
            const skeleton = skeletonManager.getSkeleton();
            const pages = skeleton.getSkeletonData()!.pages;
            expect(pages).toHaveLength(documentFlavor === DocumentFlavor.TRADITIONAL && hasFlowBreak ? 2 : 1);
            expect(Number.isFinite(pages[0].pageHeight)).toBe(documentFlavor === DocumentFlavor.TRADITIONAL);
            const before = JSON.stringify(model.getSnapshot());
            const position = () => ({ ...drawings.getDrawingByParam(source)!.transform! });
            const initial = position();
            expect(commands.syncExecuteCommand(UpdateDrawingDocTransformCommand.id, {
                unitId,
                subUnitId: unitId,
                drawings: [{ drawingId: 'b', key: 'positionV', value: {
                    relativeFrom: ObjectRelativeFromV.PAGE,
                    posOffset: 67,
                } }],
            })).toBe(true);
            expect(model.getDrawings()!.b.docTransform.positionV.posOffset).toBe(67);
            expect(position()).toMatchObject({ left: initial.left, top: initial.top! + 37 });
            expect(skeleton.getSkeletonData()!.pages).toBe(pages);
            const after = JSON.stringify(model.getSnapshot());
            injector.get(DocStateChangeManagerService).flushPendingChanges(unitId);
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
            expect(position()).toEqual(initial);
            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            expect(JSON.stringify(model.getSnapshot())).toBe(after);
            expect(position()).toMatchObject({ left: initial.left, top: initial.top! + 37 });
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(JSON.stringify(model.getSnapshot())).toBe(before);
            expect(position()).toEqual(initial);
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
        }
    });

    it.each([
        { positionH: { posOffset: 348.4 }, expected: 424 },
        { positionH: { align: AlignTypeH.LEFT }, expected: 75.6 },
        { positionH: { align: AlignTypeH.CENTER }, expected: 235.8 },
        { positionH: { align: AlignTypeH.RIGHT }, expected: 396 },
        { positionH: { percent: 0.25 }, expected: 237.7 },
    ])('positions margin-relative drawings once within asymmetric body margins ($expected)', ({ positionH, expected }) => {
        expect(getDocsPageRelativeDrawingLeft({
            hostPage: { pageWidth: 800, marginLeft: 75.6, marginRight: 76 },
            positionH: { ...positionH, relativeFrom: ObjectRelativeFromH.MARGIN },
            width: 328,
        })).toBeCloseTo(expected);
    });

    it.each([
        { posOffset: 74.66666666666667 },
        { align: AlignTypeV.TOP },
        { align: AlignTypeV.CENTER },
        { align: AlignTypeV.BOTTOM },
        { percent: 0.25 },
    ])('keeps the measured flow position for a page-relative drawing in a continuous document (%o)', (positionV) => {
        expect(getDocsPageRelativeDrawingTop({
            hostPage: { pageHeight: Number.POSITIVE_INFINITY },
            positionV: { ...positionV, relativeFrom: ObjectRelativeFromV.PAGE },
            height: 486,
        })).toBeUndefined();
    });

    it('renders layout-participating body drawings from published skeleton geometry instead of un-laid-out model changes', () => {
        const unitId = 'published-skeleton-geometry';
        const { univer, model, render } = createDocDrawingTestBed(unitId);
        try {
            const injector = univer.__getInjector();
            const locale = injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: {} });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');
            const snapshot = model.getSnapshot();
            snapshot.documentStyle!.documentFlavor = DocumentFlavor.MODERN;
            snapshot.documentStyle!.marginLeft = 120;
            snapshot.documentStyle!.marginTop = 96;
            snapshot.body!.sectionBreaks![0].marginLeft = 120;
            snapshot.body!.sectionBreaks![0].marginTop = 96;
            snapshot.drawings!.b.layoutType = PositionedObjectLayoutType.WRAP_TIGHT;
            snapshot.drawings!.b.docTransform = {
                size: { width: 54, height: 56.6667 },
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 158.1333 },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 21.0667 },
            };
            model.reset(snapshot);
            const drawings = injector.get(IDrawingManagerService);
            const source = model.getDrawings()!.b;
            Object.assign(drawings.getDrawingByParam(source)!, source);
            const skeletonManager = render.with(DocSkeletonManagerService);
            skeletonManager.getViewModel().reset(model);
            skeletonManager.getSkeleton().makeDirty(true);
            skeletonManager.recalculate();
            injector.add([IEditorService, { useClass: EditorService }]);
            render.mainComponent = injector.createInstance(Documents, `${unitId}-document`);
            render.addRenderDependencies([[DocDrawingTransformUpdateController]]);
            const controller = render.with(DocDrawingTransformUpdateController);
            const skeleton = skeletonManager.getSkeleton();
            const page = skeleton.getSkeletonData()!.pages[0];
            const skeDrawing = page.skeDrawings.get('b')!;
            expect(skeDrawing.aLeft).toBeCloseTo(38.1333, 4);

            const before = drawings.getDrawingByParam(source)!.transform!;
            expect(before.left).toBeCloseTo(render.mainComponent.left + 158.1333, 4);

            // Mutate model before relayout completes: body wrapping drawings must keep published skeleton geometry.
            model.getDrawings()!.b.docTransform.positionH.posOffset = 358.1333;
            (controller as unknown as { _refreshDrawing(s: typeof skeleton): void })._refreshDrawing(skeleton);
            expect(drawings.getDrawingByParam(source)!.transform!.left).toBeCloseTo(before.left!, 4);
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
        }
    });

    it.each([AlignTypeH.INSIDE, AlignTypeH.OUTSIDE, AlignTypeH.LEFT])('keeps MARGIN alignment %s at marginLeft across WRAP_TIGHT and WRAP_NONE', (align) => {
        const unitId = `margin-align-${align}`;
        const { univer, model, render } = createDocDrawingTestBed(unitId);
        try {
            const injector = univer.__getInjector();
            const locale = injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: {} });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');

            const snapshot = model.getSnapshot();
            snapshot.documentStyle.documentFlavor = DocumentFlavor.MODERN;
            snapshot.documentStyle.marginLeft = 120;
            snapshot.documentStyle.marginRight = 60;
            snapshot.body!.sectionBreaks![0].marginLeft = 120;
            snapshot.body!.sectionBreaks![0].marginRight = 60;
            snapshot.drawings!.b.layoutType = PositionedObjectLayoutType.WRAP_TIGHT;
            snapshot.drawings!.b.docTransform = {
                size: { width: 54, height: 56 },
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, align },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 10 },
            };
            model.reset(snapshot);
            const drawings = injector.get(IDrawingManagerService);
            const source = model.getDrawings()!.b;
            Object.assign(drawings.getDrawingByParam(source)!, source);
            const skeletonManager = render.with(DocSkeletonManagerService);
            skeletonManager.getViewModel().reset(model);
            skeletonManager.getSkeleton().makeDirty(true);
            skeletonManager.recalculate();
            injector.add([IEditorService, { useClass: EditorService }]);
            render.mainComponent = injector.createInstance(Documents, `${unitId}-document`);
            render.addRenderDependencies([[DocDrawingTransformUpdateController]]);
            const controller = render.with(DocDrawingTransformUpdateController);
            const skeleton = skeletonManager.getSkeleton();
            const tightLeft = drawings.getDrawingByParam(source)!.transform!.left!;
            expect(tightLeft).toBeCloseTo(render.mainComponent.left + 120, 4);

            // Switching to WRAP_NONE must keep the exact same physical x coordinate.
            model.getDrawings()!.b.layoutType = PositionedObjectLayoutType.WRAP_NONE;
            skeleton.getSkeletonData()!.pages[0].skeDrawings.get('b')!.drawingOrigin.layoutType = PositionedObjectLayoutType.WRAP_NONE;
            (controller as unknown as { _refreshDrawing(s: typeof skeleton): void })._refreshDrawing(skeleton);
            expect(drawings.getDrawingByParam(source)!.transform!.left).toBeCloseTo(tightLeft, 4);
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
        }
    });

    it('synchronizes real transformer controls after late layout publication and protects active gestures (C / R4)', async () => {
        const unitId = 'late-layout-control-sync';
        const { univer, model, render } = createDocDrawingTestBed(unitId);
        try {
            const injector = univer.__getInjector();
            const locale = injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: {} });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');

            const snapshot = model.getSnapshot();
            snapshot.drawings!.a.layoutType = PositionedObjectLayoutType.INLINE;
            snapshot.drawings!.b.layoutType = PositionedObjectLayoutType.WRAP_SQUARE;
            model.reset(snapshot);

            const manager = injector.get(IDrawingManagerService);
            const skeletonManager = render.with(DocSkeletonManagerService);
            skeletonManager.getViewModel().reset(model);
            skeletonManager.getSkeleton().makeDirty(true);
            skeletonManager.recalculate();

            injector.add([IEditorService, { useClass: EditorService }]);
            injector.get(ICommandService).registerCommand(SetDrawingSelectedOperation);
            injector.add([DrawingUpdateController]);
            injector.get(DrawingUpdateController);

            render.mainComponent = injector.createInstance(Documents, `${unitId}-document`);
            render.mainComponent.transformByState({ left: 10, top: 20 });
            const keyA = getDrawingShapeKeyByDrawingSearch({ unitId, subUnitId: unitId, drawingId: 'a' });
            const keyB = getDrawingShapeKeyByDrawingSearch({ unitId, subUnitId: unitId, drawingId: 'b' });
            const shapeA = new Rect(keyA, { left: 40, top: 50, width: 40, height: 30 });
            const shapeB = new Rect(keyB, { left: 100, top: 60, width: 40, height: 30 });
            render.scene.addObject(shapeA);
            render.scene.addObject(shapeB);

            const transformer = render.scene.getTransformerByCreate();
            const getControlGroup = (oKey: string) =>
                render.scene.getAllObjects().find((obj) => obj.oKey.includes(oKey) && obj !== shapeA && obj !== shapeB);
            render.addRenderDependencies([[DocDrawingTransformUpdateController]]);
            const controller = render.with(DocDrawingTransformUpdateController);
            const skeleton = skeletonManager.getSkeleton();

            // Select shapeA; verify initial control box matches shapeA after layout refresh.
            transformer.setSelectedControl(shapeA);
            manager.focusDrawing([{ unitId, subUnitId: unitId, drawingId: 'a' }]);
            const page = skeleton.getSkeletonData()!.pages[0];
            const skeA = page.skeDrawings.get('a')!;
            const skeB = page.skeDrawings.get('b')!;

            // Simulate late Worker publication moving inline drawing 'a' after controls were already refreshed at old spot.
            skeA.aLeft = 180;
            skeA.aTop = 120;
            (controller as unknown as { _refreshDrawing(s: typeof skeleton): void })._refreshDrawing(skeleton);

            const expectedLeftA = 10 + page.marginLeft + 180;
            const expectedTopA = 20 + page.marginTop + 120;
            expect(shapeA.left).toBe(expectedLeftA);
            expect(shapeA.top).toBe(expectedTopA);
            const controlA = getControlGroup(keyA)!;
            expect(controlA).toBeDefined();
            expect(controlA.left).toBe(expectedLeftA);
            expect(controlA.top).toBe(expectedTopA);

            // Simulate active drag gesture on shapeA: background layout publication must not snap shapeA back or recreate controls mid-drag.
            const gesture = transformer as unknown as {
                _changeStart$: Subject<IChangeObserverConfig>;
                _changing$: Subject<IChangeObserverConfig>;
                _changeEnd$: Subject<IChangeObserverConfig>;
            };
            const createControlEvents: number[] = [];
            const createSub = transformer.createControl$.subscribe(() => createControlEvents.push(1));

            const selectedObjects = new Map([[keyA, shapeA]]);
            gesture._changeStart$.next({ objects: selectedObjects, type: 0 });
            shapeA.transformByState({ left: 320, top: 210 });
            gesture._changing$.next({ objects: selectedObjects, type: 1, moveX: 120, moveY: 40, offsetX: 320, offsetY: 210 });

            createControlEvents.length = 0;
            skeA.aLeft = 75;
            skeA.aTop = 65;
            skeB.aLeft = 240;
            skeB.aTop = 95;
            (controller as unknown as { _refreshDrawing(s: typeof skeleton): void })._refreshDrawing(skeleton);

            // Non-dragged shapeB updates immediately; dragged shapeA stays at gesture position with no control pop-in.
            expect(shapeB.left).toBe(10 + page.marginLeft + 240);
            expect(shapeB.top).toBe(20 + page.marginTop + 95);
            expect(shapeA.left).toBe(320);
            expect(shapeA.top).toBe(210);
            expect(createControlEvents).toHaveLength(0);

            // Release gesture: synchronous changeEnd$ listeners still see released geometry (320, 210),
            // then microtask reconciliation snaps shapeA and its control back to published layout (75, 65).
            let seenLeftInChangeEnd = -1;
            const downstreamEndSub = transformer.changeEnd$.subscribe(() => {
                seenLeftInChangeEnd = shapeA.left;
            });
            gesture._changeEnd$.next({ objects: selectedObjects, type: 2 });
            downstreamEndSub.unsubscribe();
            expect(seenLeftInChangeEnd).toBe(320);

            await Promise.resolve();
            const reconciledLeftA = 10 + page.marginLeft + 75;
            const reconciledTopA = 20 + page.marginTop + 65;
            expect(shapeA.left).toBe(reconciledLeftA);
            expect(shapeA.top).toBe(reconciledTopA);
            expect(getControlGroup(keyA)?.left).toBe(reconciledLeftA);
            expect(getControlGroup(keyA)?.top).toBe(reconciledTopA);

            // Plain click without movement must not lock subsequent layout publications.
            gesture._changeStart$.next({ objects: selectedObjects, type: 0 });
            gesture._changeEnd$.next({ objects: selectedObjects, type: 2 });
            skeA.aLeft = 110;
            (controller as unknown as { _refreshDrawing(s: typeof skeleton): void })._refreshDrawing(skeleton);
            expect(shapeA.left).toBe(10 + page.marginLeft + 110);
            expect(getControlGroup(keyA)?.left).toBe(10 + page.marginLeft + 110);

            // Removing drawing 'a' from published pages hides it and clears its stale selection while keeping valid shapeB selected.
            transformer.setSelectedControl(shapeB);
            manager.focusDrawing([
                { unitId, subUnitId: unitId, drawingId: 'a' },
                { unitId, subUnitId: unitId, drawingId: 'b' },
            ]);
            page.skeDrawings.delete('a');
            (controller as unknown as { _refreshDrawing(s: typeof skeleton): void })._refreshDrawing(skeleton);

            expect(shapeA.visible).toBe(false);
            expect(transformer.getSelectedObjectMap().has(keyA)).toBe(false);
            expect(transformer.getSelectedObjectMap().has(keyB)).toBe(true);
            expect(manager.getFocusDrawings().map((item) => item.drawingId)).toEqual(['b']);

            createSub.unsubscribe();
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
        }
    });

    it('immediately applies mid-gesture invalidation and cancels queued gesture flush on disposal', async () => {
        const unitId = 'mid-gesture-invalidation';
        const { univer, model, render } = createDocDrawingTestBed(unitId);
        try {
            const injector = univer.__getInjector();
            const locale = injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: {} });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');

            const manager = injector.get(IDrawingManagerService);
            const skeletonManager = render.with(DocSkeletonManagerService);
            skeletonManager.getViewModel().reset(model);
            skeletonManager.getSkeleton().makeDirty(true);
            skeletonManager.recalculate();

            injector.add([IEditorService, { useClass: EditorService }]);
            injector.get(ICommandService).registerCommand(SetDrawingSelectedOperation);
            injector.add([DrawingUpdateController]);
            injector.get(DrawingUpdateController);

            render.mainComponent = injector.createInstance(Documents, `${unitId}-document`);
            render.mainComponent.transformByState({ left: 0, top: 0 });
            const keyA = getDrawingShapeKeyByDrawingSearch({ unitId, subUnitId: unitId, drawingId: 'a' });
            const shapeA = new Rect(keyA, { left: 40, top: 50, width: 40, height: 30 });
            render.scene.addObject(shapeA);

            const transformer = render.scene.getTransformerByCreate();
            render.addRenderDependencies([[DocDrawingTransformUpdateController]]);
            const controller = render.with(DocDrawingTransformUpdateController);
            const skeleton = skeletonManager.getSkeleton();
            const page = skeleton.getSkeletonData()!.pages[0];

            transformer.setSelectedControl(shapeA);
            manager.focusDrawing([{ unitId, subUnitId: unitId, drawingId: 'a' }]);

            const gesture = transformer as unknown as {
                _changeStart$: Subject<IChangeObserverConfig>;
                _changing$: Subject<IChangeObserverConfig>;
                _changeEnd$: Subject<IChangeObserverConfig>;
            };
            const selectedObjects = new Map([[keyA, shapeA]]);
            gesture._changeStart$.next({ objects: selectedObjects, type: 0 });
            shapeA.transformByState({ left: 260, top: 140 });
            gesture._changing$.next({ objects: selectedObjects, type: 1, moveX: 220, moveY: 90, offsetX: 260, offsetY: 140 });

            // Page turning into placeholder makes target non-selectable mid-gesture -> must invalidate immediately.
            page.isLayoutPlaceholder = true;
            (controller as unknown as { _refreshDrawing(s: typeof skeleton): void })._refreshDrawing(skeleton);
            expect(shapeA.evented).toBe(false);
            expect(transformer.getSelectedObjectMap().has(keyA)).toBe(false);
            expect(manager.getFocusDrawings()).toEqual([]);

            // Restoring page and disposing mid-flush must not throw or mutate controls.
            page.isLayoutPlaceholder = false;
            (controller as unknown as { _refreshDrawing(s: typeof skeleton): void })._refreshDrawing(skeleton);
            transformer.setSelectedControl(shapeA);
            gesture._changeStart$.next({ objects: selectedObjects, type: 0 });
            shapeA.transformByState({ left: 290, top: 170 });
            gesture._changing$.next({ objects: selectedObjects, type: 1, moveX: 250, moveY: 120, offsetX: 290, offsetY: 170 });
            (controller as unknown as { _refreshDrawing(s: typeof skeleton): void })._refreshDrawing(skeleton);
            gesture._changeEnd$.next({ objects: selectedObjects, type: 2 });
            controller.dispose();
            await Promise.resolve();
            expect(shapeA.left).toBe(290);
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
        }
    });

    it.each(['command', 'changeset'] as const)('preserves full drag displacement when wrap distance updates mid-drag via %s', async (source) => {
        const unitId = `mid-drag-distance-${source}`;
        const { univer, model, render } = createDocDrawingTestBed(unitId);
        try {
            const injector = univer.__getInjector();
            const locale = injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: {} });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');

            const snapshot = model.getSnapshot();
            snapshot.drawings!.a.layoutType = PositionedObjectLayoutType.WRAP_TIGHT;
            snapshot.drawings!.a.distL = 12;
            snapshot.drawings!.a.docTransform = {
                size: { width: 54, height: 56 },
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 100 },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 20 },
            };
            snapshot.drawings!.b.layoutType = PositionedObjectLayoutType.WRAP_TIGHT;
            snapshot.drawings!.b.distL = 12;
            model.reset(snapshot);

            const manager = injector.get(IDrawingManagerService);
            Object.assign(manager.getDrawingByParam(model.getDrawings()!.a)!, model.getDrawings()!.a);
            Object.assign(manager.getDrawingByParam(model.getDrawings()!.b)!, model.getDrawings()!.b);

            const skeletonManager = render.with(DocSkeletonManagerService);
            skeletonManager.getViewModel().reset(model);
            skeletonManager.getSkeleton().makeDirty(true);
            skeletonManager.recalculate();

            const commandService = injector.get(ICommandService);
            commandService.registerCommand(SetDrawingSelectedOperation);
            commandService.registerCommand(UpdateDocDrawingDistanceCommand);
            injector.add([IEditorService, { useClass: EditorService }]);
            injector.add([DrawingUpdateController]);
            injector.get(DrawingUpdateController);

            render.mainComponent = injector.createInstance(Documents, `${unitId}-document`);
            render.mainComponent.transformByState({ left: 10, top: 20 });
            const keyA = getDrawingShapeKeyByDrawingSearch({ unitId, subUnitId: unitId, drawingId: 'a' });
            const keyB = getDrawingShapeKeyByDrawingSearch({ unitId, subUnitId: unitId, drawingId: 'b' });
            const shapeA = new Rect(keyA, { left: 10, top: 20, width: 54, height: 56 });
            const shapeB = new Rect(keyB, { left: 10, top: 20, width: 40, height: 30 });
            render.scene.addObject(shapeA);
            render.scene.addObject(shapeB);

            render.addRenderDependencies([[DocDrawingTransformUpdateController]]);
            render.with(DocDrawingTransformUpdateController);
            const initialLeftA = shapeA.left;
            const initialTopA = shapeA.top;

            const transformer = render.scene.getTransformerByCreate();
            transformer.setSelectedControl(shapeA);
            const gesture = transformer as unknown as {
                _changeStart$: Subject<IChangeObserverConfig>;
                _changing$: Subject<IChangeObserverConfig>;
                _changeEnd$: Subject<IChangeObserverConfig>;
            };
            const selectedObjects = new Map([[keyA, shapeA]]);

            // Begin drag and move +50px horizontally, +5px vertically.
            gesture._changeStart$.next({ objects: selectedObjects, type: 0 });
            shapeA.transformByState({ left: initialLeftA + 50, top: initialTopA + 5 });
            gesture._changing$.next({ objects: selectedObjects, type: 1, moveX: 50, moveY: 5, offsetX: initialLeftA + 50, offsetY: initialTopA + 5 });

            // Mid-drag: update distL from 12 -> 24 on the dragged drawing (and distL on idle sibling 'b').
            if (source === 'command') {
                expect(await commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
                    unitId,
                    subUnitId: unitId,
                    drawings: [{ unitId, subUnitId: unitId, drawingId: 'a' }],
                    dist: { distL: 24 },
                })).toBe(true);
            } else {
                const action = JSONX.getInstance().replaceOp(['drawings', 'a', 'distL'], 12, 24);
                expect(await commandService.executeCommand(
                    RichTextEditingMutation.id,
                    { unitId, actions: action, textRanges: null },
                    { fromChangeset: true }
                )).toBeTruthy();
                await Promise.resolve();
                await Promise.resolve();
            }
            // Also verify non-dragged sibling 'b' updates immediately via update$.
            const siblingUpdate = vi.fn();
            const sub = manager.update$.subscribe(siblingUpdate);
            await commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
                unitId,
                subUnitId: unitId,
                drawings: [{ unitId, subUnitId: unitId, drawingId: 'b' }],
                dist: { distL: 18 },
            });
            sub.unsubscribe();
            expect(siblingUpdate).toHaveBeenCalledWith([expect.objectContaining({ drawingId: 'b' })]);

            // Dragged shape must keep its live +50/+5 position instead of snapping back to initialLeftA.
            expect(shapeA.left).toBeCloseTo(initialLeftA + 50, 4);
            expect(shapeA.top).toBeCloseTo(initialTopA + 5, 4);
            expect(model.getDrawings()!.a.distL).toBe(24);

            // Continue dragging +150/+15 more => total +200/+20 at release.
            shapeA.transformByState({ left: shapeA.left + 150, top: shapeA.top + 15 });
            gesture._changing$.next({ objects: selectedObjects, type: 1, moveX: 150, moveY: 15, offsetX: shapeA.left, offsetY: shapeA.top });

            let releasedLeft = -1;
            let releasedTop = -1;
            const endSub = transformer.changeEnd$.subscribe(() => {
                releasedLeft = shapeA.left;
                releasedTop = shapeA.top;
            });
            gesture._changeEnd$.next({ objects: selectedObjects, type: 2 });
            endSub.unsubscribe();

            expect(releasedLeft).toBeCloseTo(initialLeftA + 200, 4);
            expect(releasedTop).toBeCloseTo(initialTopA + 20, 4);

            // After post-gesture reconciliation (when drag did not commit), deferred update + layout reconcile cleanly.
            await Promise.resolve();
            expect(shapeA.left).toBeCloseTo(initialLeftA, 4);
            expect(shapeA.top).toBeCloseTo(initialTopA, 4);
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
        }
    });

    it('protects group children and multi-transform drawings during active forceRecreate gestures', async () => {
        // Part 1: Group child protection through real DI and mutation pipeline.
        const groupUnitId = 'mid-drag-group-child';
        const groupBed = createDocDrawingTestBed(groupUnitId);
        try {
            const injector = groupBed.univer.__getInjector();
            const locale = injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: {} });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');

            const manager = injector.get(IDrawingManagerService);
            const gestureService = injector.get(DocDrawingGestureService);

            groupBed.model.getSnapshot().drawings!.a.groupId = 'g';
            gestureService.beginGesture(groupUnitId);
            gestureService.markDrawingActive(groupUnitId, 'g');

            const updateEvents: string[] = [];
            const updateSub = manager.update$.subscribe((items) => {
                updateEvents.push(...items.map((item) => item.drawingId));
            });
            const childAction = JSONX.getInstance().replaceOp(['drawings', 'a', 'title'], undefined, 'child-title');
            await injector.get(ICommandService).executeCommand(RichTextEditingMutation.id, {
                unitId: groupUnitId,
                actions: childAction,
                textRanges: null,
            });
            expect(updateEvents).toEqual([]);

            const siblingAction = JSONX.getInstance().replaceOp(['drawings', 'b', 'title'], undefined, 'sibling-title');
            await injector.get(ICommandService).executeCommand(RichTextEditingMutation.id, {
                unitId: groupUnitId,
                actions: siblingAction,
                textRanges: null,
            });
            expect(updateEvents).toEqual(['b']);
            updateSub.unsubscribe();
            gestureService.endGesture(groupUnitId);
        } finally {
            groupBed.univer.dispose();
            vi.restoreAllMocks();
        }

        // Part 2: Multi-transform forceRecreate protection through real DI, ImageUpdateController, and Transformer controls.
        vi.useFakeTimers();
        const repeated = await createRepeatedImageTestBed('mid-drag-multi-force-recreate', DrawingTypeEnum.DRAWING_IMAGE);
        try {
            const { render, manager, drawing, controller } = repeated;
            const firstKey = getDrawingShapeKeyByDrawingSearch(drawing, 0);
            const secondKey = getDrawingShapeKeyByDrawingSearch(drawing, 1);
            const firstObject = render.scene.getObjectIncludeInGroup(firstKey)!;
            expect(firstObject).toBeDefined();

            const transformer = render.scene.getTransformerByCreate();
            transformer.setSelectedControl(firstObject);
            manager.focusDrawing([drawing]);
            const getControlGroup = (oKey: string) =>
                render.scene.getAllObjects().find((obj) => obj.oKey.includes(oKey) && obj !== render.scene.getObjectIncludeInGroup(oKey));

            const gesture = transformer as unknown as {
                _changeStart$: Subject<IChangeObserverConfig>;
                _changing$: Subject<IChangeObserverConfig>;
                _changeEnd$: Subject<IChangeObserverConfig>;
            };
            const selectedObjects = new Map([[firstKey, firstObject]]);
            const originalLeft = firstObject.left;
            const originalTop = firstObject.top;

            const removeSpy = vi.spyOn(manager, 'removeNotification');
            const addSpy = vi.spyOn(manager, 'addNotification');

            gesture._changeStart$.next({ objects: selectedObjects, type: 0 });
            firstObject.transformByState({ left: originalLeft + 90, top: originalTop + 30 });
            gesture._changing$.next({
                objects: selectedObjects,
                type: 1,
                moveX: 90,
                moveY: 30,
                offsetX: originalLeft + 90,
                offsetY: originalTop + 30,
            });

            // Trigger a real forceRecreate refresh mid-drag: must NOT remove/recreate or drop dragged instance.
            const skeleton = render.with(DocSkeletonManagerService).getSkeleton();
            (controller as unknown as {
                _refreshDrawing(s: typeof skeleton, progress?: unknown, forceRecreate?: boolean): void;
            })._refreshDrawing(skeleton, undefined, true);
            expect(removeSpy).not.toHaveBeenCalled();
            expect(addSpy).not.toHaveBeenCalled();
            expect(render.scene.getObjectIncludeInGroup(firstKey)).toBe(firstObject);
            expect(firstObject.left).toBe(originalLeft + 90);
            expect(transformer.getSelectedObjectMap().has(firstKey)).toBe(true);

            // Release drag: reconciler runs deferred forceRecreate, recreates instances, and restores selection + controls.
            gesture._changeEnd$.next({ objects: selectedObjects, type: 2, offsetX: originalLeft + 90, offsetY: originalTop + 30 });
            await Promise.resolve();
            await vi.advanceTimersByTimeAsync(34);

            expect(removeSpy).toHaveBeenCalledWith([expect.objectContaining({ drawingId: drawing.drawingId })]);
            expect(addSpy).toHaveBeenCalledWith([expect.objectContaining({ drawingId: drawing.drawingId })]);
            const recreatedFirst = render.scene.getObjectIncludeInGroup(firstKey)!;
            const recreatedSecond = render.scene.getObjectIncludeInGroup(secondKey)!;
            expect(recreatedFirst).toBeDefined();
            expect(recreatedSecond).toBeDefined();
            expect(recreatedFirst.left).toBeCloseTo(originalLeft, 4);
            expect(transformer.getSelectedObjectMap().get(firstKey)).toBe(recreatedFirst);
            expect(getControlGroup(firstKey)).toBeDefined();
        } finally {
            repeated.univer.dispose();
            vi.restoreAllMocks();
            vi.useRealTimers();
        }
    });

    it('keeps drawings and controls responsive to keyboard movement after align and programmatic changeNotification while preserving cold-start gestures', async () => {
        const unitId = 'align-then-keyboard-move';
        const { univer, model, render } = createDocDrawingTestBed(unitId);
        try {
            const injector = univer.__getInjector();
            const locale = injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: {} });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');

            const snapshot = model.getSnapshot();
            snapshot.drawings!.a.layoutType = PositionedObjectLayoutType.WRAP_SQUARE;
            snapshot.drawings!.a.docTransform = {
                size: { width: 54, height: 56 },
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 158 },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 21 },
            };
            snapshot.drawings!.b.layoutType = PositionedObjectLayoutType.WRAP_SQUARE;
            snapshot.drawings!.b.docTransform = {
                size: { width: 54, height: 56 },
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 334 },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 84 },
            };
            model.reset(snapshot);

            const manager = injector.get(IDrawingManagerService);
            Object.assign(manager.getDrawingByParam(model.getDrawings()!.a)!, model.getDrawings()!.a);
            Object.assign(manager.getDrawingByParam(model.getDrawings()!.b)!, model.getDrawings()!.b);

            const skeletonManager = render.with(DocSkeletonManagerService);
            skeletonManager.getViewModel().reset(model);
            skeletonManager.getSkeleton().makeDirty(true);
            skeletonManager.recalculate();

            const commandService = injector.get(ICommandService);
            commandService.registerCommand(SetDrawingSelectedOperation);
            commandService.registerCommand(SetDrawingAlignOperation);
            commandService.registerCommand(MoveDocDrawingsCommand);
            injector.add([IEditorService, { useClass: EditorService }]);
            injector.add([DrawingUpdateController]);
            injector.get(DrawingUpdateController);

            render.mainComponent = injector.createInstance(Documents, `${unitId}-document`);
            render.mainComponent.transformByState({ left: 10, top: 20 });
            const keyA = getDrawingShapeKeyByDrawingSearch({ unitId, subUnitId: unitId, drawingId: 'a' });
            const keyB = getDrawingShapeKeyByDrawingSearch({ unitId, subUnitId: unitId, drawingId: 'b' });
            const shapeA = new Rect(keyA, { left: 168, top: 41, width: 54, height: 56 });
            const shapeB = new Rect(keyB, { left: 344, top: 104, width: 54, height: 56 });
            render.scene.addObject(shapeA);
            render.scene.addObject(shapeB);

            render.addRenderDependencies([[DocDrawingTransformUpdateController]]);
            const controller = render.with(DocDrawingTransformUpdateController);
            const skeleton = skeletonManager.getSkeleton();
            const transformer = render.scene.getTransformerByCreate();
            const getControlGroup = (oKey: string) =>
                render.scene.getAllObjects().find((obj) => obj.oKey.includes(oKey) && obj !== shapeA && obj !== shapeB);

            // Multi-select both drawings and run real Left Align (which calls transformer.refreshControls().changeNotification()).
            const docDrawingService = injector.get(IDocDrawingService);
            const focusedPair = [
                { unitId, subUnitId: unitId, drawingId: 'a' },
                { unitId, subUnitId: unitId, drawingId: 'b' },
            ];
            transformer.setSelectedControl(shapeA);
            transformer.setSelectedControl(shapeB);
            manager.focusDrawing(focusedPair);
            docDrawingService.focusDrawing(focusedPair);
            const topABefore = shapeA.top;
            const topBBefore = shapeB.top;

            const changeNotificationSpy = vi.spyOn(transformer, 'changeNotification');
            // SetDrawingAlignOperation accepts `'1'` for left alignment (AlignType is not exported from @univerjs/drawing-ui).
            expect(await commandService.executeCommand(SetDrawingAlignOperation.id, { alignType: '1' })).toBe(true);
            expect(changeNotificationSpy).toHaveBeenCalledTimes(1);

            // Press ArrowDown 3 times WITHOUT clearing selection: both shapes and controls must move +6 immediately.
            for (let i = 0; i < 3; i += 1) {
                expect(await commandService.executeCommand(MoveDocDrawingsCommand.id, { direction: Direction.DOWN })).toBe(true);
            }
            skeletonManager.getSkeleton().makeDirty(true);
            skeletonManager.recalculate();
            (controller as unknown as { _refreshDrawing(s: typeof skeleton): void })._refreshDrawing(skeleton);

            expect(model.getDrawings()!.a.docTransform.positionV.posOffset).toBe(27);
            expect(model.getDrawings()!.b.docTransform.positionV.posOffset).toBe(90);
            expect(shapeA.top).toBeCloseTo(topABefore + 6, 4);
            expect(shapeB.top).toBeCloseTo(topBBefore + 6, 4);
            expect(getControlGroup(keyA)?.top).toBeCloseTo(topABefore + 6, 4);
            expect(getControlGroup(keyB)?.top).toBeCloseTo(topBBefore + 6, 4);
            expect(transformer.getSelectedObjectMap().has(keyA)).toBe(true);
            expect(transformer.getSelectedObjectMap().has(keyB)).toBe(true);

            // Programmatic activeAnObject (emits changeStart$ without changeEnd$) followed by panel changeNotification() must not lock.
            transformer.activeAnObject(shapeA);
            const focusedSingle = [{ unitId, subUnitId: unitId, drawingId: 'a' }];
            manager.focusDrawing(focusedSingle);
            docDrawingService.focusDrawing(focusedSingle);
            shapeA.transformByState({ width: 80 });
            transformer.refreshControls().changeNotification();

            const topABeforeSingle = shapeA.top;
            expect(await commandService.executeCommand(MoveDocDrawingsCommand.id, { direction: Direction.DOWN })).toBe(true);
            skeletonManager.getSkeleton().makeDirty(true);
            skeletonManager.recalculate();
            (controller as unknown as { _refreshDrawing(s: typeof skeleton): void })._refreshDrawing(skeleton);
            expect(shapeA.top).toBeCloseTo(topABeforeSingle + 2, 4);
            expect(getControlGroup(keyA)?.top).toBeCloseTo(topABeforeSingle + 2, 4);

            // Counterexample: cold-start interactive resize and rotate without prior changeStart$ still protect live geometry.
            const gesture = transformer as unknown as {
                _changing$: Subject<IChangeObserverConfig>;
                _changeEnd$: Subject<IChangeObserverConfig>;
            };
            const selectedA = new Map([[keyA, shapeA]]);
            const resizedWidth = 110;
            shapeA.transformByState({ width: resizedWidth });
            gesture._changing$.next({ objects: selectedA, type: 1, offsetX: 250, offsetY: 120 });
            (controller as unknown as { _refreshDrawing(s: typeof skeleton): void })._refreshDrawing(skeleton);
            expect(shapeA.width).toBe(resizedWidth);
            gesture._changeEnd$.next({ objects: selectedA, type: 2, offsetX: 250, offsetY: 120 });
            await Promise.resolve();
            expect(shapeA.width).toBeCloseTo(54, 4);

            shapeA.transformByState({ angle: 35 });
            gesture._changing$.next({ objects: selectedA, type: 1, angle: 35, offsetX: 260, offsetY: 130 });
            (controller as unknown as { _refreshDrawing(s: typeof skeleton): void })._refreshDrawing(skeleton);
            expect(shapeA.angle).toBe(35);
            gesture._changeEnd$.next({ objects: selectedA, type: 2, offsetX: 260, offsetY: 130 });
            await Promise.resolve();
            expect(shapeA.angle).toBeCloseTo(0, 4);
        } finally {
            univer.dispose();
            vi.restoreAllMocks();
        }
    });
});

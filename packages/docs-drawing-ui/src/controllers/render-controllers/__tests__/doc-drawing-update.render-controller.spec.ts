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

import type { DocumentDataModel, IDocumentData } from '@univerjs/core';
import type { RenderUnit } from '@univerjs/engine-render';
import {
    BooleanNumber,
    DataStreamTreeTokenType,
    DocumentFlavor,
    DrawingTypeEnum,
    FOCUSING_COMMON_DRAWINGS,
    ICommandService,
    IContextService,
    IImageIoService,
    Injector,
    IPermissionService,
    IUniverInstanceService,
    LocaleService,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PermissionService,
    PositionedObjectLayoutType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    DocLayoutExecutorService,
    DocSelectionManagerService,
    DocSkeletonManagerService,
    RichTextEditingMutation,
    setDocumentPermissionValue,
    SetTextSelectionsOperation,
} from '@univerjs/docs';
import { DocDrawingService, IDocDrawingService, SetDocDrawingArrangeCommand, UpdateDrawingDocTransformCommand } from '@univerjs/docs-drawing';
import { DocSelectionRenderService } from '@univerjs/docs-ui';
import { DrawingManagerService, IDrawingManagerService } from '@univerjs/drawing';
import {
    CanvasColorService,
    DocumentEditArea,
    Documents,
    ICanvasColorService,
    IRenderManagerService,
    Rect,
    RenderManagerService,
} from '@univerjs/engine-render';
import { UnitAction } from '@univerjs/protocol';
import { DesktopLayoutService, ILayoutService, ILocalFileService, IMessageService } from '@univerjs/ui';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GroupDocDrawingCommand } from '../../../commands/commands/group-doc-drawing.command';
import { UngroupDocDrawingCommand } from '../../../commands/commands/ungroup-doc-drawing.command';
import { DocRefreshDrawingsService } from '../../../services/doc-refresh-drawings.service';
import { DocDrawingUpdateRenderController } from '../doc-drawing-update.render-controller';
import { MobileDocDrawingUpdateRenderController } from '../mobile/doc-drawing-update.render-controller';

function createController(options: {
    editArea?: DocumentEditArea;
    drawings?: Record<string, unknown>;
    isFocusing?: boolean;
    isMainScene?: boolean;
    mobile?: boolean;
    openFile?: () => Promise<File[]>;
    saveImage?: (file: File) => Promise<unknown>;
} = {}) {
    const featurePluginOrderUpdate$ = new Subject<any>();
    const featurePluginUpdate$ = new Subject<any[]>();
    const featurePluginGroupUpdate$ = new Subject<any>();
    const featurePluginUngroupUpdate$ = new Subject<any>();
    const focus$ = new Subject<any[] | null>();
    const add$ = new Subject<Array<{ unitId: string }>>();
    const update$ = new Subject<Array<{ unitId: string }>>();
    const changeEnd$ = new Subject<any>();
    const editAreaChange$ = new Subject<void>();
    const refreshDrawings$ = new Subject<unknown>();
    const onFocus$ = new Subject<unknown>();
    const onBlur$ = new Subject<unknown>();
    const commandHandlers: Array<(command: { id: string; params?: Record<string, unknown> }) => void> = [];
    let editArea = options.editArea ?? DocumentEditArea.BODY;
    let isFocusing = options.isFocusing ?? true;
    let focusDrawings: Array<{ unitId: string; subUnitId: string; drawingId: string }> = [];

    focus$.subscribe((drawings) => {
        focusDrawings = drawings ?? [];
    });

    const transformer = {
        changeEnd$,
        clearControlByIds: vi.fn(),
        resetProps: vi.fn(),
    };
    const shapeByDrawingId = new Map<string, any>();
    const getShape = (drawingId: string) => {
        if (!shapeByDrawingId.has(drawingId)) {
            shapeByDrawingId.set(drawingId, {
                drawingId,
                evented: true,
                oKey: `doc-1#-#doc-1#-#${drawingId}`,
                setOpacity: vi.fn(),
                transformerConfig: {},
            });
        }
        return shapeByDrawingId.get(drawingId);
    };
    Object.keys(options.drawings ?? {}).forEach(getShape);
    const scene = {
        getTransformerByCreate: vi.fn(() => transformer),
        fuzzyMathObjects: vi.fn((objectKey: string) => {
            const drawingId = objectKey.split('#-#').at(-1) ?? objectKey;
            return [getShape(drawingId)];
        }),
        getAllObjects: vi.fn(() => [...shapeByDrawingId.values()]),
        attachTransformerTo: vi.fn(),
        detachTransformerFrom: vi.fn(),
        getTransformer: vi.fn(() => transformer),
    };
    const viewModel = {
        editAreaChange$,
        getEditArea: vi.fn(() => editArea),
    };
    const renderUnit = {
        with: vi.fn(() => ({
            getViewModel: () => viewModel,
        })),
    };
    const snapshot = {
        body: {
            dataStream: 'abcdefghij\r\n',
            customBlocks: [
                { blockId: 'body-drawing', startIndex: 4 },
            ],
        },
        headers: {
            'header-1': {
                body: {
                    dataStream: 'abcdefghij\r\n',
                    customBlocks: [
                        { blockId: 'header-drawing', startIndex: 2 },
                    ],
                },
            },
        },
        footers: {
            'footer-1': {
                body: {
                    dataStream: 'abcdefghij\r\n',
                    customBlocks: [
                        { blockId: 'footer-drawing', startIndex: 7 },
                    ],
                },
            },
        },
        drawings: options.drawings ?? {},
    };
    const context = {
        unitId: 'doc-1',
        isMainScene: options.isMainScene ?? false,
        unit: {
            getDrawings: vi.fn(() => snapshot.drawings),
            getMutationRevision: vi.fn(() => 0),
            getSnapshot: vi.fn(() => snapshot),
            getBody: vi.fn(() => snapshot.body),
            getSelfOrHeaderFooterModel: vi.fn((segmentId: string) => ({
                getBody: () => segmentId ? snapshot.headers[segmentId as keyof typeof snapshot.headers]?.body ?? snapshot.footers[segmentId as keyof typeof snapshot.footers]?.body : snapshot.body,
            })),
        },
        scene,
        mainComponent: {
            getOffsetConfig: () => ({ docsLeft: 12, docsTop: 18 }),
        },
    };
    const commandService = {
        executeCommand: vi.fn(),
        onCommandExecuted: vi.fn((handler) => {
            commandHandlers.push(handler);
            return { dispose: vi.fn() };
        }),
    };
    const docSelectionManagerService = {
        getActiveTextRange: vi.fn(() => null),
        refreshSelection: vi.fn(),
        replaceDocRanges: vi.fn(),
    };
    const renderManagerSrv = {
        getRenderUnitById: vi.fn(() => renderUnit),
    };
    const docDrawingService = {
        focusDrawing: vi.fn(),
        getDrawingByParam: vi.fn(({ drawingId }: { drawingId: string }) => options.drawings?.[drawingId]),
    };
    const drawingManagerService = {
        add$,
        featurePluginUpdate$,
        featurePluginOrderUpdate$,
        featurePluginGroupUpdate$,
        featurePluginUngroupUpdate$,
        focus$,
        update$,
        getDrawingByParam: vi.fn(({ drawingId }: { drawingId: string }) => options.drawings?.[drawingId]),
        focusDrawing: vi.fn(),
        getFocusDrawings: vi.fn(() => focusDrawings),
    };
    const contextService = {
        getContextValue: vi.fn(() => false),
        setContextValue: vi.fn(),
    };
    const docSelectionRenderService = {
        get isFocusing() {
            return isFocusing;
        },
        currentSegment: {
            id: '',
            switchToSegment: vi.fn(),
        },
        getActiveTextRange: vi.fn(() => null),
        getAllTextRanges: vi.fn(() => []),
        getSegment: vi.fn(() => ''),
        onBlur$,
        onFocus$,
    };
    const imageIoService = {
        addImageSourceCache: vi.fn(),
        saveImage: vi.fn(options.saveImage),
    };
    const fileOpenerService = {
        openFile: vi.fn(options.openFile ?? (async () => [])),
    };

    const injector = new Injector([
        [IPermissionService, { useClass: PermissionService }],
        [ICommandService, { useValue: commandService }],
        [DocSelectionManagerService, { useValue: docSelectionManagerService }],
        [IRenderManagerService, { useValue: renderManagerSrv }],
        [IImageIoService, { useValue: imageIoService }],
        [IDocDrawingService, { useValue: docDrawingService }],
        [IDrawingManagerService, { useValue: drawingManagerService }],
        [IContextService, { useValue: contextService }],
        [IMessageService, { useValue: { show: vi.fn() } }],
        [LocaleService],
        [DocSelectionRenderService, { useValue: docSelectionRenderService }],
        [DocRefreshDrawingsService, { useValue: { refreshDrawings$ } }],
        [ILocalFileService, { useValue: fileOpenerService }],
    ]);
    const permissionService = injector.get(IPermissionService);
    const controller = injector.createInstance(
        options.mobile ? MobileDocDrawingUpdateRenderController : DocDrawingUpdateRenderController,
        context as never
    );

    return {
        controller,
        commandHandlers,
        commandService,
        contextService,
        docDrawingService,
        docSelectionManagerService,
        docSelectionRenderService,
        drawingManagerService,
        editAreaChange$,
        featurePluginUpdate$,
        focus$,
        getShape: (drawingId: string) => shapeByDrawingId.get(drawingId),
        onBlur$,
        onFocus$,
        permissionService,
        refreshDrawings$,
        scene,
        setEditArea: (value: DocumentEditArea) => {
            editArea = value;
        },
        setIsFocusing: (value: boolean) => {
            isFocusing = value;
        },
        transformer,
        update$,
    };
}

describe('DocDrawingUpdateRenderController', () => {
    it('persists inline image crop data without moving its text anchor', () => {
        const drawing = {
            unitId: 'doc-1',
            subUnitId: 'doc-1',
            drawingId: 'body-drawing',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            layoutType: PositionedObjectLayoutType.INLINE,
            transform: { left: 10, top: 20, width: 100, height: 80 },
            docTransform: {
                size: { width: 100, height: 80 },
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 10 },
                positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 20 },
                angle: 0,
            },
        };
        const { commandService, featurePluginUpdate$ } = createController({ drawings: { 'body-drawing': drawing } });

        featurePluginUpdate$.next([{
            ...drawing,
            transform: { left: 25, top: 30, width: 70, height: 60 },
            srcRect: { left: 15, top: 10, right: 15, bottom: 10 },
        }]);

        expect(commandService.executeCommand).toHaveBeenCalledWith(UpdateDrawingDocTransformCommand.id, {
            unitId: 'doc-1',
            subUnitId: 'doc-1',
            drawings: [
                { drawingId: 'body-drawing', key: 'srcRect', value: { left: 15, top: 10, right: 15, bottom: 10 } },
                { drawingId: 'body-drawing', key: 'size', value: { width: 70, height: 60 } },
            ],
        });
    });

    it('persists floating crop position and ignores unrelated drawing updates', () => {
        const drawing = {
            unitId: 'doc-1',
            subUnitId: 'doc-1',
            drawingId: 'body-drawing',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
            transform: { left: 10, top: 20, width: 100, height: 80 },
            docTransform: {
                size: { width: 100, height: 80 },
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 40 },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 50 },
                angle: 0,
            },
        };
        const { commandService, featurePluginUpdate$ } = createController({ drawings: { 'body-drawing': drawing } });

        featurePluginUpdate$.next([{ ...drawing, transform: { left: 12, top: 24, width: 90, height: 70 } }]);
        featurePluginUpdate$.next([{ ...drawing, unitId: 'other-doc', srcRect: null }]);
        expect(commandService.executeCommand).not.toHaveBeenCalled();

        featurePluginUpdate$.next([{
            ...drawing,
            transform: { left: 25, top: 26, width: 70, height: 60 },
            srcRect: { left: 15, top: 6, right: 15, bottom: 14 },
        }]);

        expect(commandService.executeCommand).toHaveBeenCalledWith(UpdateDrawingDocTransformCommand.id, {
            unitId: 'doc-1',
            subUnitId: 'doc-1',
            drawings: [
                { drawingId: 'body-drawing', key: 'srcRect', value: { left: 15, top: 6, right: 15, bottom: 14 } },
                { drawingId: 'body-drawing', key: 'size', value: { width: 70, height: 60 } },
                { drawingId: 'body-drawing', key: 'positionH', value: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 55 } },
                { drawingId: 'body-drawing', key: 'positionV', value: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 56 } },
            ],
        });
    });

    it('persists shared crop data for repeated header and footer drawings without moving each occurrence', () => {
        const drawing = {
            unitId: 'doc-1',
            subUnitId: 'doc-1',
            drawingId: 'header-drawing',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
            isMultiTransform: BooleanNumber.TRUE,
            transform: { left: 10, top: 20, width: 100, height: 80 },
            transforms: [
                { left: 10, top: 20, width: 100, height: 80 },
                { left: 10, top: 820, width: 100, height: 80 },
            ],
            docTransform: {
                size: { width: 100, height: 80 },
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 10 },
                positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 20 },
                angle: 0,
            },
        };
        const { commandService, featurePluginUpdate$ } = createController({ drawings: { 'header-drawing': drawing } });

        featurePluginUpdate$.next([{ ...drawing, srcRect: { left: 10, top: 0, right: 10, bottom: 0 } }]);

        expect(commandService.executeCommand).toHaveBeenCalledWith(UpdateDrawingDocTransformCommand.id, {
            unitId: 'doc-1',
            subUnitId: 'doc-1',
            drawings: [
                { drawingId: 'header-drawing', key: 'srcRect', value: { left: 10, top: 0, right: 10, bottom: 0 } },
                { drawingId: 'header-drawing', key: 'size', value: { width: 100, height: 80 } },
            ],
        });
    });

    it('forwards drawing order and group events to doc drawing commands', () => {
        const { commandService, drawingManagerService } = createController();

        drawingManagerService.featurePluginOrderUpdate$.next({
            unitId: 'doc-1',
            subUnitId: 'doc-1',
            drawingIds: ['drawing-1'],
            arrangeType: 'forward',
        });
        drawingManagerService.featurePluginGroupUpdate$.next({ unitId: 'doc-1', drawingIds: ['a', 'b'] });
        drawingManagerService.featurePluginUngroupUpdate$.next({ unitId: 'doc-1', drawingIds: ['group-1'] });

        expect(commandService.executeCommand).toHaveBeenNthCalledWith(1, SetDocDrawingArrangeCommand.id, {
            unitId: 'doc-1',
            subUnitId: 'doc-1',
            drawingIds: ['drawing-1'],
            arrangeType: 'forward',
        });
        expect(commandService.executeCommand).toHaveBeenNthCalledWith(2, GroupDocDrawingCommand.id, { unitId: 'doc-1', drawingIds: ['a', 'b'] });
        expect(commandService.executeCommand).toHaveBeenNthCalledWith(3, UngroupDocDrawingCommand.id, { unitId: 'doc-1', drawingIds: ['group-1'] });
    });

    it('keeps document selection and segment in sync when drawings gain or lose focus', () => {
        const {
            contextService,
            docDrawingService,
            docSelectionManagerService,
            docSelectionRenderService,
            focus$,
            transformer,
        } = createController({
            drawings: {
                'anchorless-body-drawing': { drawingId: 'anchorless-body-drawing', layoutType: PositionedObjectLayoutType.WRAP_SQUARE },
            },
        });

        focus$.next([]);
        expect(contextService.setContextValue).toHaveBeenCalledWith(FOCUSING_COMMON_DRAWINGS, false);
        expect(docDrawingService.focusDrawing).toHaveBeenCalledWith([]);
        expect(transformer.resetProps).toHaveBeenLastCalledWith({ zeroTop: 0, zeroLeft: 0 });

        focus$.next([{ unitId: 'doc-1', subUnitId: 'doc-1', drawingId: 'body-drawing' }]);
        expect(contextService.setContextValue).toHaveBeenCalledWith(FOCUSING_COMMON_DRAWINGS, true);
        expect(docDrawingService.focusDrawing).toHaveBeenLastCalledWith([{ unitId: 'doc-1', subUnitId: 'doc-1', drawingId: 'body-drawing' }]);
        expect(docSelectionManagerService.replaceDocRanges).toHaveBeenCalledWith(
            [{ startOffset: 4, endOffset: 5, segmentId: '' }],
            { unitId: 'doc-1', subUnitId: 'doc-1' },
            true,
            { clearTransformer: false }
        );
        expect(docSelectionRenderService.currentSegment.switchToSegment).not.toHaveBeenCalled();
        expect(transformer.resetProps).toHaveBeenLastCalledWith({ zeroTop: 18, zeroLeft: 12 });

        // Anchored header drawings commit through replaceDocRanges with clearTransformer: false without bypassing preflight.
        focus$.next([{ unitId: 'doc-1', subUnitId: 'doc-1', drawingId: 'header-drawing' }]);
        expect(docSelectionRenderService.currentSegment.switchToSegment).not.toHaveBeenCalled();
        expect(docSelectionManagerService.replaceDocRanges).toHaveBeenLastCalledWith(
            [{ startOffset: 2, endOffset: 3, segmentId: 'header-1' }],
            { unitId: 'doc-1', subUnitId: 'doc-1' },
            true,
            { clearTransformer: false }
        );

        // Anchorless drawings fall back to direct segment switch with clearTransformer: false.
        docSelectionRenderService.currentSegment.id = 'header-1';
        focus$.next([{ unitId: 'doc-1', subUnitId: 'doc-1', drawingId: 'deleted' }]);
        expect(docSelectionRenderService.currentSegment.switchToSegment).not.toHaveBeenCalled();
        focus$.next([{ unitId: 'doc-1', subUnitId: 'doc-1', drawingId: 'anchorless-body-drawing' }]);
        expect(docSelectionRenderService.currentSegment.switchToSegment).toHaveBeenCalledWith('', undefined, {
            clearTransformer: false,
        });
    });

    it('refreshes doc selection after transformer changes finish', async () => {
        vi.useFakeTimers();
        const { docSelectionManagerService, transformer } = createController();

        transformer.changeEnd$.next({});
        await vi.advanceTimersByTimeAsync(30);

        expect(docSelectionManagerService.refreshSelection).toHaveBeenCalledTimes(1);
        vi.useRealTimers();
    });

    it.each([false, true])('configures selection-first movement for mobile mode %s', (mobile) => {
        const { transformer } = createController({ mobile });

        expect(transformer.resetProps).toHaveBeenCalledWith({ moveOnlyWhenSelected: mobile });
    });

    it('cancels an image insertion when the render controller is disposed while saving', async () => {
        let finishSaving: (value: unknown) => void = () => {};
        const saveImage = vi.fn(() => new Promise<unknown>((resolve) => {
            finishSaving = resolve;
        }));
        const { commandService, controller } = createController({
            openFile: async () => [{} as File],
            saveImage,
        });

        const insertion = controller.insertDocImage();
        await vi.waitFor(() => expect(saveImage).toHaveBeenCalledTimes(1));

        controller.dispose();
        finishSaving({
            imageId: 'image-1',
            imageSourceType: 'URL',
            source: 'image.png',
            base64Cache: 'data:image/png;base64,',
        });

        await expect(insertion).resolves.toBe(false);
        expect(commandService.executeCommand).not.toHaveBeenCalled();
    });

    it('does not open the image picker when Document Edit is denied', async () => {
        const openFile = vi.fn(async () => [{} as File]);
        const { commandService, controller, permissionService } = createController({ openFile });
        setDocumentPermissionValue(permissionService, 'doc-1', 'doc-1', UnitAction.Edit, false);

        await expect(controller.insertDocImage()).resolves.toBe(false);

        expect(openFile).not.toHaveBeenCalled();
        expect(commandService.executeCommand).not.toHaveBeenCalled();
    });

    it('does not insert an image when Document Edit is revoked during upload', async () => {
        let finishSaving: (value: unknown) => void = () => {};
        const saveImage = vi.fn(() => new Promise<unknown>((resolve) => {
            finishSaving = resolve;
        }));
        const { commandService, controller, permissionService } = createController({
            openFile: async () => [{} as File],
            saveImage,
        });

        const insertion = controller.insertDocImage();
        await vi.waitFor(() => expect(saveImage).toHaveBeenCalledTimes(1));
        setDocumentPermissionValue(permissionService, 'doc-1', 'doc-1', UnitAction.Edit, false);
        finishSaving({
            imageId: 'image-1',
            imageSourceType: 'URL',
            source: 'image.png',
            base64Cache: 'data:image/png;base64,',
        });

        await expect(insertion).resolves.toBe(false);
        expect(commandService.executeCommand).not.toHaveBeenCalled();
    });

    it('toggles drawing editability between body and header/footer edit areas', () => {
        const bodyDrawing = {
            drawingId: 'body-drawing',
            isMultiTransform: BooleanNumber.FALSE,
        };
        const headerDrawing = {
            drawingId: 'header-drawing',
            isMultiTransform: BooleanNumber.TRUE,
        };
        const { editAreaChange$, getShape, scene, setEditArea } = createController({
            drawings: {
                'body-drawing': bodyDrawing,
                'header-drawing': headerDrawing,
            },
        });

        expect(scene.attachTransformerTo).toHaveBeenCalledWith(getShape('body-drawing'));
        expect(getShape('body-drawing').setOpacity).toHaveBeenLastCalledWith(1);
        expect(getShape('header-drawing').setOpacity).toHaveBeenLastCalledWith(1);

        scene.attachTransformerTo.mockClear();
        setEditArea(DocumentEditArea.HEADER);
        editAreaChange$.next();

        expect(scene.attachTransformerTo).toHaveBeenCalledWith(getShape('header-drawing'));
        expect(getShape('header-drawing').setOpacity).toHaveBeenLastCalledWith(1);
        expect(getShape('body-drawing').setOpacity).toHaveBeenLastCalledWith(0.5);
    });

    it.each([DrawingTypeEnum.DRAWING_IMAGE, DrawingTypeEnum.DRAWING_OLE])('keeps read-only drawings unmodifiable while preserving OLE browsing (%s)', async (drawingType) => {
        const { getShape, permissionService, scene, transformer } = createController({
            drawings: {
                'body-drawing': {
                    drawingId: 'body-drawing',
                    drawingType,
                    isMultiTransform: BooleanNumber.FALSE,
                },
            },
        });

        setDocumentPermissionValue(permissionService, 'doc-1', 'doc-1', UnitAction.Edit, false);

        expect(getShape('body-drawing').evented).toBe(drawingType === DrawingTypeEnum.DRAWING_OLE);
        expect(transformer.clearControlByIds).toHaveBeenCalledWith(['doc-1#-#doc-1#-#body-drawing']);
        expect(getShape('body-drawing').transformerConfig).toMatchObject({
            moveEnabled: false,
            resizeEnabled: false,
            rotateEnabled: false,
        });

        setDocumentPermissionValue(permissionService, 'doc-1', 'doc-1', UnitAction.Edit, true);
        expect(getShape('body-drawing').evented).toBe(true);
        expect(scene.attachTransformerTo).toHaveBeenLastCalledWith(getShape('body-drawing'));
        expect(getShape('body-drawing').transformerConfig).not.toHaveProperty('moveEnabled', false);
        expect(getShape('body-drawing').transformerConfig).not.toHaveProperty('resizeEnabled', false);
        expect(getShape('body-drawing').transformerConfig).not.toHaveProperty('rotateEnabled', false);
    });

    it('keeps a remotely updated drawing non-interactive while local permission is read-only', async () => {
        const { getShape, permissionService, scene, update$ } = createController({
            drawings: {
                'body-drawing': {
                    drawingId: 'body-drawing',
                    isMultiTransform: BooleanNumber.FALSE,
                },
            },
        });
        setDocumentPermissionValue(permissionService, 'doc-1', 'doc-1', UnitAction.Edit, false);
        scene.attachTransformerTo.mockClear();

        update$.next([{ unitId: 'doc-1' }]);
        await Promise.resolve();

        expect(getShape('body-drawing').evented).toBe(false);
        expect(scene.attachTransformerTo).not.toHaveBeenCalled();
    });

    it.each([false, true])('keeps unfocused drawings opaque and allows first-click selection only in a main scene (%s)', (isMainScene) => {
        const bodyDrawing = {
            drawingId: 'body-drawing',
            isMultiTransform: BooleanNumber.FALSE,
        };
        const headerDrawing = {
            drawingId: 'header-drawing',
            isMultiTransform: BooleanNumber.TRUE,
        };
        const {
            getShape,
            onBlur$,
            onFocus$,
            scene,
            setIsFocusing,
        } = createController({
            drawings: {
                'body-drawing': bodyDrawing,
                'header-drawing': headerDrawing,
            },
            isFocusing: false,
            isMainScene,
        });

        if (isMainScene) {
            expect(scene.attachTransformerTo).toHaveBeenCalledExactlyOnceWith(getShape('body-drawing'));
        } else {
            expect(scene.attachTransformerTo).not.toHaveBeenCalled();
        }
        expect(getShape('body-drawing').setOpacity).toHaveBeenLastCalledWith(1);
        expect(getShape('header-drawing').setOpacity).toHaveBeenLastCalledWith(1);

        setIsFocusing(true);
        onFocus$.next({});

        expect(scene.attachTransformerTo).toHaveBeenCalledWith(getShape('body-drawing'));
        expect(getShape('body-drawing').setOpacity).toHaveBeenLastCalledWith(1);
        expect(getShape('header-drawing').setOpacity).toHaveBeenLastCalledWith(1);

        setIsFocusing(false);
        onBlur$.next({});

        expect(getShape('body-drawing').setOpacity).toHaveBeenLastCalledWith(1);
        expect(getShape('header-drawing').setOpacity).toHaveBeenLastCalledWith(1);
    });

    it('indexes scene drawings once and ignores duplicate focus notifications', () => {
        const { getShape, onFocus$, scene } = createController({
            drawings: {
                'body-drawing': {
                    drawingId: 'body-drawing',
                    isMultiTransform: BooleanNumber.FALSE,
                },
                'header-drawing': {
                    drawingId: 'header-drawing',
                    isMultiTransform: BooleanNumber.TRUE,
                },
            },
            isFocusing: true,
        });

        expect(scene.getAllObjects).toHaveBeenCalledTimes(1);
        expect(scene.fuzzyMathObjects).not.toHaveBeenCalled();
        getShape('body-drawing').setOpacity.mockClear();
        getShape('header-drawing').setOpacity.mockClear();

        onFocus$.next({});

        expect(scene.getAllObjects).toHaveBeenCalledTimes(1);
        expect(getShape('body-drawing').setOpacity).not.toHaveBeenCalled();
        expect(getShape('header-drawing').setOpacity).not.toHaveBeenCalled();
    });

    it('keeps peer drawings interactive while a drawing owns focus', () => {
        const {
            focus$,
            getShape,
            scene,
        } = createController({
            drawings: {
                'body-drawing': {
                    drawingId: 'body-drawing',
                    isMultiTransform: BooleanNumber.FALSE,
                },
                'peer-drawing': {
                    drawingId: 'peer-drawing',
                    isMultiTransform: BooleanNumber.FALSE,
                },
            },
            isFocusing: false,
        });

        scene.attachTransformerTo.mockClear();
        focus$.next([{ unitId: 'doc-1', subUnitId: 'doc-1', drawingId: 'body-drawing' }]);

        expect(scene.attachTransformerTo).toHaveBeenCalledWith(getShape('body-drawing'));
        expect(scene.attachTransformerTo).toHaveBeenCalledWith(getShape('peer-drawing'));
    });

    it('ignores rich text mutations from other document units', async () => {
        const { commandHandlers, getShape, scene } = createController({
            drawings: {
                'body-drawing': {
                    drawingId: 'body-drawing',
                    isMultiTransform: BooleanNumber.FALSE,
                },
            },
        });

        scene.attachTransformerTo.mockClear();
        getShape('body-drawing').setOpacity.mockClear();

        commandHandlers.forEach((handler) => handler({
            id: RichTextEditingMutation.id,
            params: { unitId: 'other-doc' },
        }));
        await Promise.resolve();

        expect(scene.attachTransformerTo).not.toHaveBeenCalled();
        expect(getShape('body-drawing').setOpacity).not.toHaveBeenCalled();

        commandHandlers.forEach((handler) => handler({
            id: RichTextEditingMutation.id,
            params: { unitId: 'doc-1' },
        }));
        await Promise.resolve();

        expect(scene.attachTransformerTo).toHaveBeenCalledWith(getShape('body-drawing'));
        expect(getShape('body-drawing').setOpacity).toHaveBeenCalledWith(1);
    });
});

describe('DocDrawingUpdateRenderController real selection and transformer integration', () => {
    const cleanups: Array<() => void> = [];
    afterEach(() => {
        cleanups.splice(0).reverse().forEach((dispose) => dispose());
        vi.restoreAllMocks();
    });

    function createDrawingDocSnapshot(unitId: string, drawingIds: { body: string; header: string }): IDocumentData {
        const cb = DataStreamTreeTokenType.CUSTOM_BLOCK;
        const makeDrawing = (drawingId: string, isHeader: boolean) => ({
            unitId,
            subUnitId: unitId,
            drawingId,
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            layoutType: PositionedObjectLayoutType.INLINE,
            isMultiTransform: isHeader ? BooleanNumber.TRUE : BooleanNumber.FALSE,
            transform: { left: 10, top: 10, width: 40, height: 30 },
            docTransform: {
                size: { width: 40, height: 30 },
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 10 },
                positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 10 },
                angle: 0,
            },
        });
        return {
            id: unitId,
            body: {
                dataStream: `A${cb}B\r\n`,
                paragraphs: [{ paragraphId: `${unitId}-bp`, startIndex: 3 }],
                customBlocks: [{ blockId: drawingIds.body, startIndex: 1 }],
            },
            headers: {
                [`${unitId}-header`]: {
                    headerId: `${unitId}-header`,
                    body: {
                        dataStream: `H${cb}I\r\n`,
                        paragraphs: [{ paragraphId: `${unitId}-hp`, startIndex: 3 }],
                        customBlocks: [{ blockId: drawingIds.header, startIndex: 1 }],
                    },
                },
            },
            footers: {
                [`${unitId}-footer`]: {
                    footerId: `${unitId}-footer`,
                    body: {
                        dataStream: 'Footer\r\n',
                        paragraphs: [{ paragraphId: `${unitId}-fp`, startIndex: 6 }],
                    },
                },
            },
            drawings: {
                [drawingIds.body]: makeDrawing(drawingIds.body, false),
                [drawingIds.header]: makeDrawing(drawingIds.header, true),
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                defaultHeaderId: `${unitId}-header`,
                defaultFooterId: `${unitId}-footer`,
                pageSize: { width: 400, height: 500 },
                marginTop: 40,
                marginBottom: 40,
            },
        };
    }

    function mountDocWithDrawingController(
        univer: Univer,
        unitId: string,
        drawingIds: { body: string; header: string }
    ) {
        const injector = univer.__getInjector();
        const snapshot = createDrawingDocSnapshot(unitId, drawingIds);
        const model = univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            snapshot
        );
        const drawingData = snapshot.drawings ?? {};
        injector.get(IDrawingManagerService).registerDrawingData(unitId, {
            [unitId]: {
                order: Object.keys(drawingData),
                data: drawingData,
            },
        });
        const render = injector.get(IRenderManagerService).createRender(unitId) as RenderUnit;
        render.deactivate();
        render.addRenderDependencies([[DocSkeletonManagerService]]);
        const skeletonManager = render.with(DocSkeletonManagerService);
        const skeleton = skeletonManager.getSkeleton();
        const documents = new Documents(unitId, skeleton);
        render.mainComponent = documents;
        render.scene.addObject(documents);
        render.addRenderDependencies([
            [DocSelectionRenderService],
            [DocRefreshDrawingsService],
            [DocDrawingUpdateRenderController],
        ]);
        skeleton.calculate();

        const selectionManager = injector.get(DocSelectionManagerService);
        const selectionRender = render.with(DocSelectionRenderService);
        const refreshSub = selectionManager.refreshSelection$.subscribe((event) => {
            if (event && event.unitId === unitId) {
                selectionRender.replaceDocRanges(event.docRanges, event.isEditing, event.options);
            }
        });
        const innerSub = selectionRender.textSelectionInner$.subscribe((params) => {
            if (params != null) {
                selectionManager.__replaceTextRangesWithNoRefresh(params, { unitId, subUnitId: unitId });
            }
        });
        cleanups.push(() => {
            refreshSub.unsubscribe();
            innerSub.unsubscribe();
        });

        const headerShape = new Rect(`${unitId}#-#${unitId}#-#${drawingIds.header}`, {
            left: 10,
            top: 10,
            width: 40,
            height: 30,
        });
        render.scene.addObject(headerShape);

        return { model, render, skeleton, skeletonManager, selectionRender, headerShape };
    }

    function createIntegrationEnv() {
        const context = new Proxy({
            font: '',
            webkitBackingStorePixelRatio: 1,
            measureText: (text: string) => ({
                width: text.length * 8,
                actualBoundingBoxAscent: 8,
                actualBoundingBoxDescent: 2,
                fontBoundingBoxAscent: 8,
                fontBoundingBoxDescent: 2,
            }),
        }, { get: (target, key) => key in target ? Reflect.get(target, key) : () => {} });
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
        const univer = new Univer();
        cleanups.push(() => univer.dispose());
        const injector = univer.__getInjector();
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
        injector.add([ILayoutService, { useClass: DesktopLayoutService }]);
        injector.add([DocLayoutExecutorService]);
        injector.add([DocSelectionManagerService]);
        injector.add([IDrawingManagerService, { useClass: DrawingManagerService }]);
        injector.add([IDocDrawingService, { useClass: DocDrawingService }]);
        injector.add([IImageIoService, { useValue: { addImageSourceCache: vi.fn(), saveImage: vi.fn() } as never }]);
        injector.add([IMessageService, { useValue: { show: vi.fn(), remove: vi.fn(), removeAll: vi.fn() } }]);
        injector.add([ILocalFileService, { useValue: { openFile: vi.fn(async () => []), downloadFile: vi.fn() } }]);
        injector.get(ICommandService).registerCommand(SetTextSelectionsOperation);
        return {
            univer,
            injector,
            selectionManager: injector.get(DocSelectionManagerService),
            drawingManager: injector.get(IDrawingManagerService),
        };
    }

    it('preserves real transformer controls when focusing a header drawing from footer, while still clearing on normal text segment switches (F2)', () => {
        const { univer, injector, selectionManager, drawingManager } = createIntegrationEnv();
        const doc = mountDocWithDrawingController(univer, 'doc-a', { body: 'body-img', header: 'header-img' });
        injector.get(IUniverInstanceService).focusUnit('doc-a');
        const target = { unitId: 'doc-a', subUnitId: 'doc-a' };

        // Start editing in footer.
        selectionManager.replaceDocRanges([{ startOffset: 0, endOffset: 0, collapsed: true, segmentId: 'doc-a-footer', segmentPage: 0 }], target);
        expect(doc.selectionRender.currentSegment.id).toBe('doc-a-footer');

        // Select the header drawing in the real Transformer and emit focus$.
        const transformer = doc.render.scene.getTransformerByCreate();
        transformer.setSelectedControl(doc.headerShape);
        expect(transformer.getSelectedObjectMap().size).toBe(1);

        drawingManager.focusDrawing([{ unitId: 'doc-a', subUnitId: 'doc-a', drawingId: 'header-img' }]);
        expect(doc.selectionRender.currentSegment.id).toBe('doc-a-header');
        expect(doc.skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.HEADER);
        expect(selectionManager.getSelectionInfo(target)?.textRanges[0]).toMatchObject({
            startOffset: 1,
            endOffset: 2,
            segmentId: 'doc-a-header',
        });
        expect(transformer.getSelectedObjectMap().size).toBe(1);

        // Subsequent plain text segment switch must still clear selected transformer controls.
        selectionManager.replaceDocRanges([{ startOffset: 0, endOffset: 0, collapsed: true, segmentId: '' }], target);
        expect(doc.selectionRender.currentSegment.isBody).toBe(true);
        expect(transformer.getSelectedObjectMap().size).toBe(0);
    });

    it('defers canvas segment switch while anchored drawing geometry is unavailable and preserves transformer on retry or drops when superseded (F6)', () => {
        const { univer, injector, selectionManager, drawingManager } = createIntegrationEnv();
        const doc = mountDocWithDrawingController(univer, 'doc-a', { body: 'body-img', header: 'header-img' });
        injector.get(IUniverInstanceService).focusUnit('doc-a');
        const target = { unitId: 'doc-a', subUnitId: 'doc-a' };

        selectionManager.replaceDocRanges([{ startOffset: 0, endOffset: 0, collapsed: true, segmentId: 'doc-a-footer', segmentPage: 0 }], target);
        expect(doc.selectionRender.currentSegment.id).toBe('doc-a-footer');

        const transformer = doc.render.scene.getTransformerByCreate();
        transformer.setSelectedControl(doc.headerShape);
        const posSpy = vi.spyOn(doc.skeleton, 'findNodePositionByCharIndex').mockReturnValue(null);

        // Geometry unavailable -> canvas must NOT prematurely leave footer; request stays pending.
        drawingManager.focusDrawing([{ unitId: 'doc-a', subUnitId: 'doc-a', drawingId: 'header-img' }]);
        expect(doc.selectionRender.currentSegment.id).toBe('doc-a-footer');
        expect(doc.selectionRender.hasPendingSelection).toBe(true);
        expect(doc.selectionRender.getPendingSegmentId()).toBe('doc-a-header');
        expect(transformer.getSelectedObjectMap().size).toBe(1);

        // Once layout is ready and refreshed, segment commits atomically to header and keeps transformer selected.
        posSpy.mockRestore();
        selectionManager.refreshSelection(target);
        expect(doc.selectionRender.hasPendingSelection).toBe(false);
        expect(doc.selectionRender.currentSegment.id).toBe('doc-a-header');
        expect(transformer.getSelectedObjectMap().size).toBe(1);

        // If a newer selection supersedes a pending drawing focus before geometry resolves, refresh must not hijack back.
        selectionManager.replaceDocRanges([{ startOffset: 0, endOffset: 0, collapsed: true, segmentId: 'doc-a-footer', segmentPage: 0 }], target);
        const posSpy2 = vi.spyOn(doc.skeleton, 'findNodePositionByCharIndex').mockReturnValue(null);
        drawingManager.focusDrawing([{ unitId: 'doc-a', subUnitId: 'doc-a', drawingId: 'header-img' }]);
        expect(doc.selectionRender.getPendingSegmentId()).toBe('doc-a-header');
        posSpy2.mockRestore();

        selectionManager.replaceDocRanges([{ startOffset: 2, endOffset: 2, collapsed: true, segmentId: 'doc-a-footer', segmentPage: 0 }], target);
        expect(doc.selectionRender.hasPendingSelection).toBe(false);
        selectionManager.refreshSelection(target);
        expect(doc.selectionRender.currentSegment.id).toBe('doc-a-footer');
    });

    it('isolates drawing focus across multiple mounted documents even when drawingIds collide (F5)', () => {
        const { univer, injector, selectionManager, drawingManager } = createIntegrationEnv();
        const docA = mountDocWithDrawingController(univer, 'doc-a', { body: 'shared-drawing', header: 'header-img-a' });
        mountDocWithDrawingController(univer, 'doc-b', { body: 'shared-drawing', header: 'header-img-b' });
        const instanceService = injector.get(IUniverInstanceService);
        const targetA = { unitId: 'doc-a', subUnitId: 'doc-a' };
        const targetB = { unitId: 'doc-b', subUnitId: 'doc-b' };

        // Doc A enters its header at offset 0.
        instanceService.focusUnit('doc-a');
        selectionManager.replaceDocRanges([{ startOffset: 0, endOffset: 0, collapsed: true, segmentId: 'doc-a-header', segmentPage: 0 }], targetA);
        expect(docA.selectionRender.currentSegment.id).toBe('doc-a-header');
        const transformerA = docA.render.scene.getTransformerByCreate();
        transformerA.setSelectedControl(docA.headerShape);

        // Focus a body drawing in Doc B (sharing the same drawingId as Doc A's body drawing).
        instanceService.focusUnit('doc-b');
        drawingManager.focusDrawing([{ unitId: 'doc-b', subUnitId: 'doc-b', drawingId: 'shared-drawing' }]);

        // Doc B selects its body drawing anchor; Doc A stays in its header with selection and transformer intact.
        expect(selectionManager.getSelectionInfo(targetB)?.textRanges[0]).toMatchObject({
            startOffset: 1,
            endOffset: 2,
            segmentId: '',
        });
        expect(docA.selectionRender.currentSegment.id).toBe('doc-a-header');
        expect(docA.skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.HEADER);
        expect(selectionManager.getSelectionInfo(targetA)?.textRanges[0]).toMatchObject({
            startOffset: 0,
            endOffset: 0,
            segmentId: 'doc-a-header',
        });
        expect(transformerA.getSelectedObjectMap().size).toBe(1);
    });
});

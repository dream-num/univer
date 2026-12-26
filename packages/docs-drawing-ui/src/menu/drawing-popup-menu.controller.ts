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

import type { DocumentDataModel, IDisposable, IDrawingParam, INeedCheckDisposable, Nullable } from '@univerjs/core';
import type { IOlePreviewContext } from '@univerjs/drawing-ui';
import type { BaseObject, Scene } from '@univerjs/engine-render';
import {
    DrawingTypeEnum,
    FOCUSING_COMMON_DRAWINGS,
    ICommandService,
    IContextService,
    Inject,
    IPermissionService,
    isInternalEditorID,
    IUniverInstanceService,
    RxDisposable,
    toDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import {
    canEditDocumentTargets,
    getDocumentDrawingSegmentId,
    getDocumentEntityParentPermissionObjectIds,
    getDocumentEntityPermissionObjectId,
    getDocumentPermissionValue,
    setDocumentPermissionValue,
    UniverDocsPlugin,
} from '@univerjs/docs';
import {
    IDocDrawingAdapterService,
    IDocDrawingService,
    RemoveDocDrawingCommand,
    UniverDocsDrawingPlugin,
    UpdateDrawingDocTransformCommand,
} from '@univerjs/docs-drawing';
import { DocCanvasPopManagerService, DocPageLayoutService, UniverDocsUIPlugin } from '@univerjs/docs-ui';
import { IDrawingManagerService, isDrawingTransformLocked } from '@univerjs/drawing';
import {
    COMPONENT_IMAGE_POPUP_MENU,
    createOlePreviewViewer,
    ImageCropperObject,
    ImageResetSizeOperation,
    OleUIService,
    OpenImageCropOperation,
    registerOlePreviewRenderer,
} from '@univerjs/drawing-ui';
import { IRenderManagerService } from '@univerjs/engine-render';
import { UnitAction } from '@univerjs/protocol';
import {
    ContextMenuPosition,
    FloatingObjectToolbarPosition,
    IContextMenuService,
    IMenuManagerService,
    MenuItemType,
} from '@univerjs/ui';
import { takeUntil } from 'rxjs';
import { EditDocDrawingOperation } from '../commands/operations/edit-doc-drawing.operation';
import { SidebarDocDrawingOperation } from '../commands/operations/open-drawing-panel.operation';
import { UniverDocsDrawingUIPlugin } from '../plugin';
import { DocDrawingFloatingToolbarAdapterService } from '../services/doc-drawing-floating-toolbar-adapter.service';

interface IDrawingPopupTarget {
    unitId: string;
    subUnitId: string;
    drawingId: string;
    object: BaseObject;
}

export class DocDrawingPopupMenuController extends RxDisposable {
    private _initImagePopupMenu = new Set<string>();
    private _embeddedRenderUnits = new Set<string>();
    private _popupMenuListeners = new Map<string, IDisposable>();
    private _disposePopupsByUnit = new Map<string, INeedCheckDisposable[]>();
    private _popupTargetsByUnit = new Map<string, IDrawingPopupTarget>();
    private _isDrawingPanelOpen = false;

    constructor(
        @IDrawingManagerService private readonly _drawingManagerService: IDrawingManagerService,
        @Inject(DocCanvasPopManagerService) private readonly _canvasPopManagerService: DocCanvasPopManagerService,
        @IRenderManagerService private readonly _renderManagerService: IRenderManagerService,
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @IContextService private readonly _contextService: IContextService,
        @IDocDrawingAdapterService private readonly _drawingAdapterService: IDocDrawingAdapterService,
        @IDocDrawingService private readonly _docDrawingService: IDocDrawingService,
        @Inject(DocDrawingFloatingToolbarAdapterService) private readonly _floatingToolbarAdapterService: DocDrawingFloatingToolbarAdapterService,
        @ICommandService private readonly _commandService: ICommandService,
        @IMenuManagerService private readonly _menuManagerService: IMenuManagerService,
        @IPermissionService private readonly _permissionService: IPermissionService,
        @IContextMenuService private readonly _contextMenuService: IContextMenuService,
        @Inject(OleUIService) private readonly _oleUI: OleUIService
    ) {
        super();

        this.disposeWithMe(this._oleUI.registerHost(UniverInstanceType.UNIVER_DOC, {
            isEditable: (drawing) => this._drawingManagerService.getDrawingEditable() && getDocumentPermissionValue(this._permissionService, drawing.unitId, drawing.unitId, UnitAction.Edit),
            attach: (object, componentKey, extraProps, drawing, direction = 'top-center') => this._canvasPopManagerService.attachPopupToObject(object, { componentKey, extraProps, direction, portal: true, offset: direction === 'top-center' ? [0, 8] : [0, 0] }, drawing.unitId),
            rename: (drawing, name) => this._commandService.executeCommand(UpdateDrawingDocTransformCommand.id, { unitId: drawing.unitId, subUnitId: drawing.subUnitId, drawings: [{ drawingId: drawing.drawingId, key: 'oleFileName', value: name }] }),
            saveOnlineUnit: (drawing, online) => this._commandService.executeCommand(UpdateDrawingDocTransformCommand.id, { unitId: drawing.unitId, subUnitId: drawing.subUnitId, drawings: [{ drawingId: drawing.drawingId, key: 'oleOnlineUnit', value: online }] }),
            remove: (drawing) => this._commandService.executeCommand(RemoveDocDrawingCommand.id, { unitId: drawing.unitId, drawings: [{ ...drawing, drawingType: DrawingTypeEnum.DRAWING_OLE }] }),
        }));

        this._init();
    }

    private _init(): void {
        this.disposeWithMe(
            this._commandService.onCommandExecuted((command) => {
                const opensDrawingEditor = [...this._popupTargetsByUnit.values()].some((target) => {
                    const drawing = this._docDrawingService.getDrawingByParam(target);
                    const edit = drawing && this._drawingAdapterService.getEditDrawingCommandInfo({ ...target, drawing });
                    return edit?.commandId === command.id;
                });
                if (command.id === EditDocDrawingOperation.id || opensDrawingEditor) {
                    this._clearPopups(undefined, true);
                }
                if (command.id === SidebarDocDrawingOperation.id) {
                    const params = command.params as { value?: string } | undefined;
                    this._isDrawingPanelOpen = params?.value === 'open';
                    if (this._isDrawingPanelOpen) {
                        this._clearPopups(undefined, true);
                    }
                }
            })
        );
        this.disposeWithMe(
            this._drawingManagerService.focus$.subscribe((params) => {
                if (params.length === 0) {
                    this._isDrawingPanelOpen = false;
                }
            })
        );
        this.disposeWithMe(this._drawingManagerService.remove$.subscribe((drawings) => {
            for (const drawing of drawings) {
                for (const [unitId, target] of this._popupTargetsByUnit) {
                    if (
                        target.unitId === drawing.unitId &&
                        target.subUnitId === drawing.subUnitId &&
                        target.drawingId === drawing.drawingId
                    ) {
                        this._clearPopups(unitId, true);
                        this._renderManagerService.getRenderUnitById(unitId)?.scene.getTransformerByCreate().clearSelectedObjects();
                    }
                }
            }
        }));
        this.disposeWithMe(this._permissionService.permissionPointUpdate$.subscribe(() => {
            for (const [popupUnitId, drawing] of this._popupTargetsByUnit) {
                if (!this._canEditDrawing(drawing.unitId, drawing.drawingId)) {
                    this._clearPopups(popupUnitId, true);
                }
            }
        }));

        this.disposeWithMe(
            this._univerInstanceService.getCurrentTypeOfUnit$<DocumentDataModel>(UniverInstanceType.UNIVER_DOC).pipe(takeUntil(this.dispose$)).subscribe((documentDataModel) => this._create(documentDataModel))
        );

        this.disposeWithMe(
            this._univerInstanceService.getTypeOfUnitDisposed$<DocumentDataModel>(UniverInstanceType.UNIVER_DOC).pipe(takeUntil(this.dispose$)).subscribe((documentDataModel) => this._dispose(documentDataModel))
        );

        this.disposeWithMe(
            this._renderManagerService.created$.pipe(takeUntil(this.dispose$)).subscribe((render) => {
                if (render.type !== UniverInstanceType.UNIVER_DOC || render.isMainScene) {
                    return;
                }

                this._embeddedRenderUnits.add(render.unitId);
                this._create(this._univerInstanceService.getUnit<DocumentDataModel>(render.unitId, UniverInstanceType.UNIVER_DOC));
            })
        );

        this.disposeWithMe(
            this._renderManagerService.disposed$.pipe(takeUntil(this.dispose$)).subscribe((unitId) => {
                if (!this._embeddedRenderUnits.delete(unitId)) {
                    return;
                }

                this._disposePopupMenuListener(unitId);
            })
        );

        this._univerInstanceService.getAllUnitsForType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC).forEach((documentDataModel) => this._create(documentDataModel));
    }

    private _dispose(documentDataModel: DocumentDataModel) {
        const unitId = documentDataModel.getUnitId();
        this._clearPopups(unitId, true);
        this._disposePopupMenuListener(unitId);
        this._renderManagerService.removeRender(unitId);
    }

    private _clearPopups(unitId?: string, force = false) {
        if (unitId == null) {
            [...this._disposePopupsByUnit.keys()].forEach((popupUnitId) => this._clearPopups(popupUnitId, force));
            return;
        }

        const popups = this._disposePopupsByUnit.get(unitId);
        if (!popups) {
            return;
        }

        for (let index = popups.length - 1; index >= 0; index -= 1) {
            const popup = popups[index];
            if (force || popup.canDispose()) {
                popup.dispose();
                popups.splice(index, 1);
            }
        }

        if (popups.length === 0) {
            this._disposePopupsByUnit.delete(unitId);
            this._popupTargetsByUnit.delete(unitId);
        }
    }

    private _getDisposePopups(unitId: string): INeedCheckDisposable[] {
        const popups = this._disposePopupsByUnit.get(unitId);
        if (popups) {
            return popups;
        }

        const nextPopups: INeedCheckDisposable[] = [];
        this._disposePopupsByUnit.set(unitId, nextPopups);
        return nextPopups;
    }

    private _create(documentDataModel: Nullable<DocumentDataModel>) {
        if (!documentDataModel) {
            return;
        }

        const unitId = documentDataModel.getUnitId();
        if (isInternalEditorID(unitId)) {
            return;
        }
        if (this._renderManagerService.has(unitId) && !this._initImagePopupMenu.has(unitId)) {
            const listener = this._popupMenuListener(unitId);
            if (listener) {
                this._popupMenuListeners.set(unitId, listener);
                this._initImagePopupMenu.add(unitId);
            }
        }
    }

    private _disposePopupMenuListener(unitId: string) {
        this._popupMenuListeners.get(unitId)?.dispose();
        this._popupMenuListeners.delete(unitId);
        this._initImagePopupMenu.delete(unitId);
        this._clearPopups(unitId, true);
    }

    private _hasCropObject(scene: Scene) {
        const objects = scene.getAllObjects();

        for (const object of objects) {
            if (object instanceof ImageCropperObject) {
                return true;
            }
        }

        return false;
    }

    private _handleClearControl(
        unitId: string,
        transformer: ReturnType<Scene['getTransformerByCreate']>,
        changeSelf: boolean
    ): void {
        this._clearPopups(unitId, changeSelf);
        queueMicrotask(() => {
            if (transformer.getSelectedObjectMap().size > 0) {
                return;
            }
            this._contextService.setContextValue(FOCUSING_COMMON_DRAWINGS, false);
            this._drawingManagerService.focusDrawing(null);
        });
    }

    private _registerDrawingPopup(
        unitId: string,
        popup: INeedCheckDisposable,
        drawing: IDrawingPopupTarget
    ): void {
        this.disposeWithMe(popup);
        this._getDisposePopups(unitId).push(popup);
        this._popupTargetsByUnit.set(unitId, drawing);

        const focusDrawings = this._drawingManagerService.getFocusDrawings();
        const alreadyFocused = focusDrawings.find((focusedDrawing) =>
            focusedDrawing.unitId === drawing.unitId &&
            focusedDrawing.subUnitId === drawing.subUnitId &&
            focusedDrawing.drawingId === drawing.drawingId
        );
        if (!alreadyFocused) {
            this._drawingManagerService.focusDrawing([{
                unitId: drawing.unitId,
                subUnitId: drawing.subUnitId,
                drawingId: drawing.drawingId,
            }]);
        }
    }

    private _isSamePopupTarget(previous: IDrawingPopupTarget | undefined, next: IDrawingPopupTarget): boolean {
        return previous?.unitId === next.unitId &&
            previous.subUnitId === next.subUnitId &&
            previous.drawingId === next.drawingId &&
            previous.object === next.object;
    }

    // eslint-disable-next-line max-lines-per-function
    private _popupMenuListener(unitId: string): IDisposable | undefined {
        const scene = this._renderManagerService.getRenderUnitById(unitId)?.scene;
        if (!scene) {
            return;
        }
        const transformer = scene.getTransformerByCreate();

        const subscriptions = [
            transformer.changeEnd$.subscribe(({ event }) => {
                if (event.button !== 2) {
                    return;
                }
                const drawings = [...transformer.getSelectedObjectMap().values()]
                    .map((object) => this._drawingManagerService.getDrawingOKey(object.oKey));
                if (drawings.length === 0 || (drawings.length === 1 && drawings[0]?.drawingType !== DrawingTypeEnum.DRAWING_GROUP)) {
                    return;
                }
                if (drawings.some((drawing) => !drawing || !this._canEditDrawing(drawing.unitId, drawing.drawingId))) {
                    return;
                }
                this._contextMenuService.triggerContextMenu(event, ContextMenuPosition.DRAWING);
            }),
            transformer.createControl$.subscribe(() => {
                if (this._hasCropObject(scene)) {
                    this._clearPopups(unitId, true);
                    return;
                }

                const selectedObjects = transformer.getSelectedObjectMap();
                if (this._isDrawingPanelOpen || selectedObjects.size > 1) {
                    this._clearPopups(unitId, this._isDrawingPanelOpen);
                    return;
                }

                const object = selectedObjects.values().next().value as Nullable<BaseObject>;
                if (!object) {
                    this._clearPopups(unitId);
                    return;
                }

                const drawingParam = this._drawingManagerService.getDrawingOKey(object.oKey);
                if (
                    !drawingParam ||
                    drawingParam.drawingType === DrawingTypeEnum.DRAWING_DOM ||
                    drawingParam.drawingType === DrawingTypeEnum.DRAWING_OLE ||
                    drawingParam.drawingType === DrawingTypeEnum.DRAWING_SHAPE
                ) {
                    this._clearPopups(unitId);
                    return;
                }

                const { unitId: drawingUnitId, subUnitId, drawingId, drawingType } = drawingParam;
                if (!this._canEditDrawing(drawingUnitId, drawingId)) {
                    this._clearPopups(unitId, true);
                    return;
                }
                const menuItems = this._getDrawingPopupMenuItems(drawingUnitId, subUnitId, drawingId, drawingType, drawingParam);
                if (!menuItems) {
                    this._clearPopups(unitId, true);
                    return;
                }
                const disposePopups = this._disposePopupsByUnit.get(unitId);
                const previousPopupTarget = this._popupTargetsByUnit.get(unitId);
                const popupTarget = { unitId: drawingUnitId, subUnitId, drawingId, object };
                if (this._isSamePopupTarget(previousPopupTarget, popupTarget) && disposePopups && disposePopups.length > 0) {
                    return;
                }

                this._clearPopups(unitId, previousPopupTarget != null);
                const isImage = drawingType === DrawingTypeEnum.DRAWING_IMAGE;
                // Charts use the document toolbar placement, while retaining chart-specific actions and controls.
                const isChart = drawingType === DrawingTypeEnum.DRAWING_CHART;
                const popup = this._canvasPopManagerService.attachPopupToObject(
                    object,
                    {
                        componentKey: COMPONENT_IMAGE_POPUP_MENU,
                        requiresStableLayout: false,
                        direction: isImage || isChart ? 'top-center' : 'horizontal',
                        offset: isImage || isChart ? [0, 8] : [2, 0],
                        extraProps: {
                            menuItems,
                            variant: isImage ? 'doc-floating-toolbar' : isChart ? 'doc-chart-floating-toolbar' : undefined,
                            unitId: drawingUnitId,
                            subUnitId,
                            drawingId,
                        },
                    },
                    drawingUnitId
                );

                this._registerDrawingPopup(unitId, popup, popupTarget);
            }),
            transformer.clearControl$.subscribe((changeSelf) => this._handleClearControl(unitId, transformer, changeSelf)),
            transformer.changing$.subscribe(() => {
                this._clearPopups(unitId, true);
            }),
        ];
        const disposable = toDisposable(() => subscriptions.forEach((subscription) => subscription.unsubscribe()));
        this.disposeWithMe(disposable);
        return disposable;
    }

    private _canEditDrawing(unitId: string, drawingId: string): boolean {
        const documentDataModel = this._univerInstanceService.getUnit<DocumentDataModel>(
            unitId,
            UniverInstanceType.UNIVER_DOC
        );
        if (!documentDataModel) {
            return false;
        }
        const segmentId = getDocumentDrawingSegmentId(documentDataModel, drawingId);
        return canEditDocumentTargets(this._permissionService, unitId, [
            ...getDocumentEntityParentPermissionObjectIds(documentDataModel, segmentId, 'drawing', drawingId),
            getDocumentEntityPermissionObjectId(segmentId, 'drawing', drawingId),
        ]);
    }

    private _getDrawingPopupMenuItems(
        unitId: string,
        subUnitId: string,
        drawingId: string,
        drawingType: number,
        drawingParam?: IDrawingParam
    ) {
        const drawing = this._docDrawingService.getDrawingByParam({ unitId, subUnitId, drawingId });
        const floatingToolbarMenuItems = drawing
            ? this._floatingToolbarAdapterService.getItems({ unitId, subUnitId, drawing })
            : null;
        const editCommandInfo = drawing
            ? this._drawingAdapterService.getEditDrawingCommandInfo({ unitId, subUnitId, drawing })
            : null;
        const isLocked = isDrawingTransformLocked(drawing ?? drawingParam)
            || (drawingParam != null && isDrawingTransformLocked(drawingParam));

        const isDefaultPopupSupported =
            !isLocked && (
                drawingType === DrawingTypeEnum.DRAWING_IMAGE ||
                drawingType === DrawingTypeEnum.DRAWING_CHART ||
                drawingType === DrawingTypeEnum.DRAWING_TABLE ||
                drawingType === DrawingTypeEnum.DRAWING_GROUP
            );
        if (!isDefaultPopupSupported) {
            if (floatingToolbarMenuItems && floatingToolbarMenuItems.length > 0) {
                return floatingToolbarMenuItems;
            }
            if (editCommandInfo) {
                return [{
                    label: editCommandInfo.label ?? 'docs-drawing-ui.image-popup.edit',
                    index: 0,
                    commandId: editCommandInfo.commandId,
                    commandParams: editCommandInfo.commandParams,
                    disable: editCommandInfo.disable ?? false,
                    hideOnClick: true,
                    icon: 'DrawingEditIcon',
                }];
            }
            return null;
        }

        const defaultItems = [
            {
                label: editCommandInfo?.label ?? 'docs-drawing-ui.image-popup.edit',
                index: 0,
                commandId: editCommandInfo?.commandId ?? EditDocDrawingOperation.id,
                commandParams: editCommandInfo?.commandParams ?? { unitId, subUnitId, drawingId },
                disable: editCommandInfo?.disable ?? false,
                hideOnClick: true,
                icon: 'DrawingEditIcon',
            },
            {
                label: 'docs-drawing-ui.image-popup.crop',
                index: 1,
                commandId: OpenImageCropOperation.id,
                commandParams: { unitId, subUnitId, drawingId },
                disable: drawingType !== DrawingTypeEnum.DRAWING_IMAGE,
                icon: 'DrawingCropIcon',
            },
            {
                label: 'docs-drawing-ui.image-popup.delete',
                index: 2,
                commandId: RemoveDocDrawingCommand.id,
                commandParams: { unitId, drawings: [{ unitId, subUnitId, drawingId }] },
                disable: false,
                icon: 'DrawingDeleteIcon',
            },
            {
                label: 'docs-drawing-ui.image-popup.reset',
                index: 3,
                commandId: ImageResetSizeOperation.id,
                commandParams: [{ unitId, subUnitId, drawingId }],
                disable: true, // TODO: @JOCS, feature is not ready.
            },
        ];

        return [...(floatingToolbarMenuItems ?? defaultItems), ...this._getFloatingObjectMenuItems()];
    }

    private _getFloatingObjectMenuItems() {
        return this._menuManagerService
            .getFlatMenuByPositionKey(FloatingObjectToolbarPosition.DOC)
            .flatMap(({ item }, index) => {
                if (!item || item.type !== MenuItemType.BUTTON || !item.title || typeof item.icon !== 'string') {
                    return [];
                }

                return [{
                    type: 'button' as const,
                    label: item.title,
                    index: 100 + index,
                    commandId: item.commandId ?? item.id,
                    commandParams: typeof item.params === 'function' ? item.params() : item.params,
                    disable: false,
                    icon: item.icon,
                }];
            });
    }
}

function createDocOlePreview(context: IOlePreviewContext): IDisposable {
    return createOlePreviewViewer({ ...context, onResize: (render) => render.with(DocPageLayoutService).calculatePagePosition(), setReadonly: (permissions, unitId) => setDocumentPermissionValue(permissions, unitId, unitId, UnitAction.Edit, false), register: (viewer) => {
        viewer.registerPlugin(UniverDocsPlugin);
        viewer.registerPlugin(UniverDocsUIPlugin);
        viewer.registerPlugin(UniverDocsDrawingPlugin);
        viewer.registerPlugin(UniverDocsDrawingUIPlugin);
    } });
}

registerOlePreviewRenderer(UniverInstanceType.UNIVER_DOC, createDocOlePreview);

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

import type { DocumentDataModel, ICommandInfo } from '@univerjs/core';
import type {
    IMouseEvent,
    IPointerEvent,
    IRenderContext,
    IRenderModule,
    RenderComponentType,
} from '@univerjs/engine-render';
import {
    Disposable,
    DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY,
    DOCS_NORMAL_EDITOR_UNIT_ID_KEY,
    ICommandService,
    Inject,
    isInternalEditorID,
    IUniverInstanceService,
    Optional,
    UniverInstanceType,
} from '@univerjs/core';
import { DocSelectionManagerService, DocSkeletonManagerService } from '@univerjs/docs';
import {
    CURSOR_TYPE,
    DocumentEditArea,
    NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
    Vector2,
} from '@univerjs/engine-render';
import { filter, take } from 'rxjs';
import type { ISetDocZoomRatioOperationParams } from '../../commands/operations/set-doc-zoom-ratio.operation';
import { neoGetDocObject } from '../../basics/component-tools';
import { findFirstCursorOffset } from '../../basics/selection';
import { MoveDocBlockCommand } from '../../commands/commands/doc-block-move.command';
import { SetDocZoomRatioOperation } from '../../commands/operations/set-doc-zoom-ratio.operation';
import {
    IDocEmbedInteractionBoundaryService,
    IDocEmbedRuntimeFocusCoordinator,
} from '../../services/doc-embed-integration.service';
import { IEditorService } from '../../services/editor/editor-manager.service';
import { DocSelectionRenderService } from '../../services/selection/doc-selection-render.service';
import { DocBackScrollRenderController } from './back-scroll.render-controller';
import { isEmbedInteractionEvent } from './doc-selection-render.util';

export class DocSelectionRenderController extends Disposable implements IRenderModule {
    private _loadedMap = new WeakSet<RenderComponentType>();
    private _deferredEditorFocusTimer: ReturnType<typeof setTimeout> | null = null;
    private _initialSelectionReady = false;

    constructor(
        private readonly _context: IRenderContext<DocumentDataModel>,
        @ICommandService private readonly _commandService: ICommandService,
        @IEditorService private readonly _editorService: IEditorService,
        @IUniverInstanceService private readonly _instanceSrv: IUniverInstanceService,
        @Inject(DocSelectionRenderService) private readonly _docSelectionRenderService: DocSelectionRenderService,
        @Inject(DocSkeletonManagerService) private readonly _docSkeletonManagerService: DocSkeletonManagerService,
        @Inject(DocSelectionManagerService) private readonly _docSelectionManagerService: DocSelectionManagerService,
        @Optional(IDocEmbedInteractionBoundaryService) _embedInteractionBoundaryService?: IDocEmbedInteractionBoundaryService,
        @Optional(IDocEmbedRuntimeFocusCoordinator) private readonly _embedRuntimeFocusCoordinator?: IDocEmbedRuntimeFocusCoordinator,
        @Optional(DocBackScrollRenderController) private readonly _backScroll?: DocBackScrollRenderController
    ) {
        super();

        this._initialize();
    }

    private _initialize() {
        this._init();
        this._refreshListener();
        this._syncSelection();
        this._skeletonListener();
        this._commandExecutedListener();
    }

    private _init() {
        const { unitId } = this._context;
        const docObject = neoGetDocObject(this._context);
        if (docObject == null || docObject.document == null) {
            return;
        }

        if (!this._loadedMap.has(docObject.document)) {
            this._initialMain(unitId);
            this._loadedMap.add(docObject.document);
        }
    }

    private _refreshListener() {
        this.disposeWithMe(
            this._docSelectionManagerService.refreshSelection$.subscribe((params) => {
                if (params == null) {
                    return;
                }

                const { unitId, docRanges, isEditing, options } = params;

                if (unitId !== this._context.unitId) {
                    return;
                }
                this._docSelectionRenderService.replaceDocRanges(docRanges, isEditing, options);
            })
        );
    }

    private _syncSelection() {
        this.disposeWithMe(
            this._docSelectionRenderService.textSelectionInner$
                .subscribe((params) => {
                    if (params == null) {
                        return;
                    }

                    if (!isInternalEditorID(this._context.unitId) && this._isEmbedChildInteractionActive(this._context.unitId)) {
                        return;
                    }

                    this._docSelectionManagerService.__replaceTextRangesWithNoRefresh(params, {
                        unitId: this._context.unitId,
                        subUnitId: this._context.unitId,
                    });
                })
        );
    }

    // eslint-disable-next-line max-lines-per-function
    private _initialMain(unitId: string) {
        const docObject = neoGetDocObject(this._context);
        const { document, scene } = docObject;
        this.disposeWithMe(document.onPointerEnter$.subscribeEvent(() => {
            if (this._isEditorReadOnly(unitId)) {
                return;
            }
            document.cursor = CURSOR_TYPE.TEXT;
        }));

        this.disposeWithMe(document.onPointerLeave$.subscribeEvent(() => {
            document.cursor = CURSOR_TYPE.DEFAULT;
            scene.resetCursor();
        }));

        this.disposeWithMe(document.onPointerDown$.subscribeEvent((evt: IPointerEvent | IMouseEvent, state) => {
            if (this._isEditorReadOnly(unitId)) {
                return;
            }
            if (this._isEmbedInteractionEvent(evt, unitId)) {
                return;
            }

            // FIXME:@Jocs: editor status should not be coupled with the instance service.
            const docDataModel = this._instanceSrv.getCurrentUnitOfType(UniverInstanceType.UNIVER_DOC);
            if (docDataModel?.getUnitId() !== unitId) {
                this._instanceSrv.setCurrentUnitForType(unitId);
            }
            // Host-owned editors need the current Doc unit for editing commands without replacing the host's global focus.
            const isSheetEditor = unitId === DOCS_NORMAL_EDITOR_UNIT_ID_KEY || unitId === DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY;
            if (!isSheetEditor && !this._editorService.getEditorRenderConfig(unitId)?.preserveHostFocus) {
                this._instanceSrv.focusUnit(unitId);
            }

            const { offsetX, offsetY } = evt;
            this._syncEditArea(offsetX, offsetY);

            this._docSelectionRenderService.__onPointDown(evt, true, (position) => this._backScroll?.scrollToNode(position), this._getSelectedTextDrop(evt, unitId));

            if (this._editorService.getEditor(unitId)) {
                /**
                 * To accommodate focus switching between different editors.
                 * Since the editor for Univer is canvas-based,
                 * it primarily relies on focus and cannot use the focus event.
                 * Our editor's focus monitoring is based on PointerDown.
                 * The order of occurrence is such that PointerDown comes first.
                 * Translate the above text into English.
                 */
                this._setEditorFocus(unitId);
                const { offsetX, offsetY } = evt;

                if (this._deferredEditorFocusTimer != null) {
                    clearTimeout(this._deferredEditorFocusTimer);
                }
                this._deferredEditorFocusTimer = setTimeout(() => {
                    this._deferredEditorFocusTimer = null;
                    if (unitId === this._editorService.getFocusId() || this._docSelectionRenderService.isOnPointerEvent) {
                        return;
                    }
                    this._setEditorFocus(unitId);
                    this._docSelectionRenderService.setCursorManually(offsetX, offsetY);
                }, 0);
            }

            if (evt.button !== 2) {
                state.stopPropagation();
            }
        }));

        this.disposeWithMe(document.onDblclick$.subscribeEvent((evt: IPointerEvent | IMouseEvent) => {
            if (this._isEditorReadOnly(unitId)) {
                return;
            }
            if (this._isEmbedInteractionEvent(evt, unitId)) {
                return;
            }

            if (this._editorService.getEditor(unitId)) {
                this._setEditorFocus(unitId);
            }
            this._docSelectionRenderService.__handleDblClick(evt);
        }));

        this.disposeWithMe(document.onTripleClick$.subscribeEvent((evt: IPointerEvent | IMouseEvent) => {
            if (this._isEditorReadOnly(unitId)) {
                return;
            }
            if (this._isEmbedInteractionEvent(evt, unitId)) {
                return;
            }

            this._docSelectionRenderService.__handleTripleClick(evt);
        }));
    }

    override dispose(): void {
        if (this._deferredEditorFocusTimer != null) {
            clearTimeout(this._deferredEditorFocusTimer);
            this._deferredEditorFocusTimer = null;
        }
        super.dispose();
    }

    private _syncEditArea(offsetX: number, offsetY: number): void {
        const coord = this._getTransformCoordForDocumentOffset(offsetX, offsetY);
        if (coord == null) {
            return;
        }

        const { document } = neoGetDocObject(this._context);
        const skeleton = this._docSkeletonManagerService.getSkeleton();
        const { editArea } = skeleton.findEditAreaByCoord(coord, document.getOffsetConfig());
        const viewModel = this._docSkeletonManagerService.getViewModel();
        const preEditArea = viewModel.getEditArea();

        if (preEditArea !== DocumentEditArea.BODY && editArea !== DocumentEditArea.BODY && editArea !== preEditArea) {
            viewModel.setEditArea(editArea);
        }
    }

    private _getTransformCoordForDocumentOffset(evtOffsetX: number, evtOffsetY: number) {
        const docObject = neoGetDocObject(this._context);
        const { document, scene } = docObject;
        const { documentTransform } = document.getOffsetConfig();
        const activeViewport = scene.getViewports()[0];

        if (activeViewport == null) {
            return;
        }

        const originCoord = activeViewport.transformVector2SceneCoord(Vector2.FromArray([evtOffsetX, evtOffsetY]));

        return documentTransform.clone().invert().applyPoint(originCoord);
    }

    private _getSelectedTextDrop(evt: IPointerEvent | IMouseEvent, unitId: string) {
        if (evt.button !== 0 || evt.shiftKey || evt.ctrlKey || evt.metaKey || evt.altKey ||
            ('pointerType' in evt && evt.pointerType === 'touch') || this._editorService.getEditor(unitId)) {
            return;
        }
        const selection = this._docSelectionManagerService.getSelectionInfo({ unitId, subUnitId: unitId });
        if (!selection || selection.segmentId || selection.rectRanges.length || selection.textRanges.length !== 1) {
            return;
        }
        const { startOffset, endOffset } = selection.textRanges[0];
        if (startOffset === endOffset) return;
        const hit = this._docSelectionRenderService.getBodyTextOffsetAtPoint(evt.offsetX, evt.offsetY);
        if (hit == null || hit < startOffset || hit >= endOffset) return;
        const unit = this._context.unit;
        const text = unit.getBody()?.dataStream;
        // Embedded objects and structural delimiters have dedicated drag commands.
        if (unit.getDisabled() || !text || /[\u0000-\u0008\u000A\u000E-\u001F]/u.test(text.slice(startOffset, endOffset))) return;
        const revision = unit.getMutationRevision();
        return (up: IPointerEvent | IMouseEvent) => {
            if (up.shiftKey || up.ctrlKey || up.metaKey || up.altKey || Math.hypot(up.offsetX - evt.offsetX, up.offsetY - evt.offsetY) < 4 ||
                unit.getMutationRevision() !== revision || this._instanceSrv.getFocusedUnit()?.getUnitId() !== unitId) {
                return;
            }
            const targetOffset = this._docSelectionRenderService.getBodyTextOffsetAtPoint(up.offsetX, up.offsetY);
            if (targetOffset == null || targetOffset > text.length - 2 || (startOffset <= targetOffset && targetOffset <= endOffset)) return;
            return this._commandService.executeCommand(MoveDocBlockCommand.id, { unitId, sourceRange: { startOffset, endOffset }, targetOffset });
        };
    }

    private _isEditorReadOnly(unitId: string) {
        const editor = this._editorService.getEditor(unitId);
        if (!editor) {
            return false;
        }

        return editor.isReadOnly();
    }

    private _setEditorFocus(unitId: string) {
        this._editorService.focus(unitId);
    }

    private _isEmbedInteractionEvent(evt: IPointerEvent | IMouseEvent, unitId: string): boolean {
        if (isInternalEditorID(unitId)) {
            return false;
        }

        const target = (evt as Event).target;
        if (this._embedRuntimeFocusCoordinator?.isChildUnitRuntimeEvent(unitId, target, evt as Event)) {
            return false;
        }

        if (this._embedRuntimeFocusCoordinator?.isChildUnitInActiveSession(unitId)) {
            return false;
        }

        if (this._embedRuntimeFocusCoordinator?.shouldSuppressHostInteraction(unitId, target, evt as Event)) {
            return true;
        }

        return isEmbedInteractionEvent(evt);
    }

    private _isEmbedChildInteractionActive(unitId: string): boolean {
        return this._embedRuntimeFocusCoordinator?.shouldSuppressHostInteraction(unitId) === true;
    }

    private _commandExecutedListener() {
        const updateCommandList = [SetDocZoomRatioOperation.id];

        this.disposeWithMe(this._commandService.onCommandExecuted((command: ICommandInfo) => {
            if (updateCommandList.includes(command.id)) {
                const params = command.params as ISetDocZoomRatioOperationParams;
                const { unitId: documentId } = params;

                const unitId = this._docSelectionManagerService.__getCurrentSelection()?.unitId;

                if (documentId !== unitId) {
                    return;
                }

                if (this._isEmbedChildInteractionActive(documentId)) {
                    return;
                }

                this._docSelectionManagerService.refreshSelection();
            }
        })
        );
    }

    private _skeletonListener() {
        // Change text selection runtime(skeleton, scene) and update text selection manager current selection.
        this.disposeWithMe(this._docSkeletonManagerService.currentSkeleton$.subscribe((skeleton) => {
            if (!skeleton || this._initialSelectionReady) return;

            const { unitId } = this._context;
            const isInternalEditor = isInternalEditorID(unitId);

            // The initial cursor is set at the beginning of the document,
            // and can be set to the previous cursor position in the future.
            // The skeleton of the editor has not been calculated at this moment, and it is determined whether it is an editor by its ID.
            if (!isInternalEditor) {
                if (this._isEmbedChildInteractionActive(unitId)) {
                    return;
                }
                this._initialSelectionReady = true;

                // A background document may finish its first layout after the user switches editors.
                if (this._docSelectionRenderService.canFocusing) {
                    this._docSelectionRenderService.focus();
                }
                const docDataModel = this._context.unit;
                const snapshot = docDataModel.getSnapshot();
                const offset = findFirstCursorOffset(snapshot);
                const selectionTarget = {
                    unitId,
                    subUnitId: unitId,
                };
                const currentSelection = this._docSelectionManagerService.getSelectionInfo(selectionTarget);
                if (currentSelection && (currentSelection.textRanges.length > 0 || currentSelection.rectRanges.length > 0)) {
                    this._docSelectionManagerService.refreshSelection(
                        selectionTarget,
                        currentSelection.isEditing
                    );
                    return;
                }
                this._docSelectionManagerService.replaceSelectionInfoWithoutRefresh({
                    textRanges: [{
                        startOffset: offset,
                        endOffset: offset,
                        collapsed: true,
                        isActive: true,
                    }],
                    rectRanges: [],
                    segmentId: '',
                    segmentPage: -1,
                    isEditing: false,
                    style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
                }, selectionTarget);
                this._docSelectionManagerService.refreshSelection(selectionTarget, false);
                if (this._docSelectionRenderService.getActiveTextRange() == null) {
                    this.disposeWithMe(skeleton.layoutProgress$
                        .pipe(
                            filter((progress) => progress?.anchorReady === true || progress?.complete === true),
                            take(1)
                        )
                        .subscribe(() => this._docSelectionManagerService.refreshSelection(selectionTarget, false)));
                }
            }
        }));
    }
}

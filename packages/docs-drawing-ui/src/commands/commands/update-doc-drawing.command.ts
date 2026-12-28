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

import type {
    DocumentDataModel,
    IAccessor,
    ICommand,
    IDocDrawingBase,
    IDocDrawingPosition,
    IMutationInfo,
    JSONXActions,
    WrapTextType,
} from '@univerjs/core';
import type { IRichTextEditingMutationParams } from '@univerjs/docs';
import type { IDocDrawing } from '@univerjs/docs-drawing';
import type { DocumentSkeleton } from '@univerjs/engine-render';
import {
    CommandType,
    getRichTextEditPath,
    ICommandService,
    IUniverInstanceService,
    JSONX,
    TextX,
    TextXActionType,
    Tools,
    UniverInstanceType,
} from '@univerjs/core';
import {
    DOC_BODY_SEGMENT_STATE,
    DocSelectionManagerService,
    DocSkeletonManagerService,
    RichTextEditingMutation,
} from '@univerjs/docs';
import { findDocDrawing } from '@univerjs/docs-drawing';
import { DocSelectionRenderService } from '@univerjs/docs-ui';
import { IRenderManagerService } from '@univerjs/engine-render';
import type { DocDrawingWrapDistanceKey } from '../../utils/doc-drawing-text-wrap';
import { DocRefreshDrawingsService } from '../../services/doc-refresh-drawings.service';
import {
    getDocDrawingTextWrapCapabilities,
    isDocDrawingWrapDistanceKey,
    isValidDocDrawingWrapTextType,
} from '../../utils/doc-drawing-text-wrap';
import { getDrawingTextRanges } from '../../utils/drawing-text-anchor';

function didRichTextMutationApply(result: IRichTextEditingMutationParams | boolean | undefined): boolean {
    return Boolean(result && typeof result === 'object' && Array.isArray(result.actions) && result.actions.length > 0);
}

function getDrawingMoveSource(
    documentDataModel: DocumentDataModel,
    drawingId: string,
    current: DocSelectionRenderService['currentSegment'],
    selections: DocSelectionManagerService
) {
    // Layout can still show the previous page after a successful move. The object
    // character owns the source stream and offset, the matching selection owns its page.
    const [anchor] = getDrawingTextRanges(documentDataModel.getSnapshot(), [drawingId]);
    if (anchor?.segmentId == null) {
        return;
    }
    const { segmentId } = anchor;
    if (!segmentId) {
        return { ...anchor, segmentId, segmentPage: DOC_BODY_SEGMENT_STATE.page };
    }
    const unitId = documentDataModel.getUnitId();
    const selection = selections.getSelectionInfo({ unitId, subUnitId: unitId });
    if (selection?.segmentId === segmentId && selection.segmentPage >= 0 && selection.textRanges.some((range) =>
        range.startOffset === anchor.startOffset && range.endOffset === anchor.endOffset
    )) {
        return { ...anchor, segmentId, segmentPage: selection.segmentPage };
    }
    if (current.id === segmentId) {
        return { ...anchor, segmentId, segmentPage: current.page };
    }
}

// eslint-disable-next-line max-lines-per-function -- prepare both text streams and their selection in one move
function prepareDrawingMove(
    params: IMoveInlineDrawingParams | ITransformNonInlineDrawingParams,
    documentDataModel: DocumentDataModel,
    skeleton: DocumentSkeleton,
    current: DocSelectionRenderService['currentSegment'],
    selections: DocSelectionManagerService
) {
    const { segmentId, segmentPage, offset: requestedOffset, drawing: { drawingId } } = params;
    // A repeated segment can have a layout cached for another page of the same width.
    // Only the header/footer mounted on the actual drop page can own this edit.
    const snapshot = documentDataModel.getSnapshot();
    if (segmentId && (snapshot.headers?.[segmentId] || snapshot.footers?.[segmentId])) {
        const page = skeleton.getSkeletonData()?.pages[segmentPage];
        if (page && page.headerId !== segmentId && page.footerId !== segmentId) {
            return;
        }
    }
    const anchor = getDrawingMoveSource(documentDataModel, drawingId, current, selections);
    if (!anchor) {
        return;
    }
    const { segmentId: oldSegmentId, startOffset: oldOffset, segmentPage: oldPage } = anchor;
    const textX = new TextX();
    const jsonX = JSONX.getInstance();
    const rawActions: JSONXActions = [];

    const body = documentDataModel.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    if (body == null) {
        return;
    }

    // Can not put image after the last \r.
    const offset = Math.min(body.dataStream.length - 2, requestedOffset);

    if (segmentId === oldSegmentId) {
        if (offset < oldOffset) {
            // Insert first.
            if (offset > 0) {
                textX.push({
                    t: TextXActionType.RETAIN,
                    len: offset,
                });
            }

            textX.push({
                t: TextXActionType.INSERT,
                body: {
                    dataStream: '\b',
                    customBlocks: [{
                        startIndex: 0,
                        blockId: drawingId,
                    }],
                },
                len: 1,
            });

            textX.push({
                t: TextXActionType.RETAIN,
                len: oldOffset - offset,
            });

            textX.push({
                t: TextXActionType.DELETE,
                len: 1,
            });
        } else {
            // Delete first.
            if (oldOffset > 0) {
                textX.push({
                    t: TextXActionType.RETAIN,
                    len: oldOffset,
                });
            }

            textX.push({
                t: TextXActionType.DELETE,
                len: 1,
            });

            if (offset - oldOffset - 1 > 0) {
                textX.push({
                    t: TextXActionType.RETAIN,
                    len: offset - oldOffset - 1,
                });
            }

            textX.push({
                t: TextXActionType.INSERT,
                body: {
                    dataStream: '\b',
                    customBlocks: [{
                        startIndex: 0,
                        blockId: drawingId,
                    }],
                },
                len: 1,
            });
        }

        if (offset !== oldOffset) {
            const path = getRichTextEditPath(documentDataModel, oldSegmentId);
            const action = jsonX.editOp(textX.serialize(), path);
            rawActions.push(action!);
        }
    } else {
        if (oldOffset > 0) {
            textX.push({
                t: TextXActionType.RETAIN,
                len: oldOffset,
            });
        }

        textX.push({
            t: TextXActionType.DELETE,
            len: 1,
        });

        let path = getRichTextEditPath(documentDataModel, oldSegmentId);
        let action = jsonX.editOp(textX.serialize(), path);
        rawActions.push(action!);

        textX.empty();

        if (offset > 0) {
            textX.push({
                t: TextXActionType.RETAIN,
                len: offset,
            });
        }

        textX.push({
            t: TextXActionType.INSERT,
            body: {
                dataStream: '\b',
                customBlocks: [{
                    startIndex: 0,
                    blockId: drawingId,
                }],
            },
            len: 1,
        });

        path = getRichTextEditPath(documentDataModel, segmentId);
        action = jsonX.editOp(textX.serialize(), path);
        rawActions.push(action!);
    }

    if (segmentId === oldSegmentId && (!segmentId || segmentPage === oldPage)) {
        return { actions: rawActions, textRanges: null };
    }

    // Anchor ranges preserve both physical page and drawing selection through undo and redo.
    const startOffset = segmentId === oldSegmentId && offset > oldOffset ? offset - 1 : offset;
    return {
        actions: rawActions,
        prevTextRanges: [{ ...anchor, collapsed: false }],
        textRanges: [{
            ...anchor,
            startOffset,
            endOffset: startOffset + 1,
            collapsed: false,
            segmentId,
            segmentPage: segmentId ? segmentPage : DOC_BODY_SEGMENT_STATE.page,
        }],
        options: { clearTransformer: false },
    };
}

type IDist = Partial<Record<DocDrawingWrapDistanceKey, number>>;

interface IUpdateDocDrawingDistanceParams {
    unitId: string;
    subUnitId: string;
    drawings: IDocDrawing[];
    dist: IDist;
}

/**
 * The command to update drawing wrap distance.
 */
export const UpdateDocDrawingDistanceCommand: ICommand = {
    id: 'doc.command.update-doc-drawing-distance',

    type: CommandType.COMMAND,

    handler: (accessor: IAccessor, params?: IUpdateDocDrawingDistanceParams) => {
        if (params == null || params.dist == null) {
            return false;
        }

        const commandService = accessor.get(ICommandService);
        const univerInstanceService = accessor.get(IUniverInstanceService);

        const { drawings, dist, unitId } = params;
        const documentDataModel = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);
        if (documentDataModel == null) {
            return false;
        }

        if (drawings.length === 0) {
            return false;
        }

        const submittedEntries: Array<[DocDrawingWrapDistanceKey, number]> = [];
        for (const [key, value] of Object.entries(dist)) {
            if (!isDocDrawingWrapDistanceKey(key)) {
                return false;
            }
            if (value === undefined) {
                continue;
            }
            if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
                return false;
            }
            submittedEntries.push([key, value]);
        }
        if (submittedEntries.length === 0) {
            return false;
        }

        const requiresTB = submittedEntries.some(([key]) => key === 'distT' || key === 'distB');
        const requiresLR = submittedEntries.some(([key]) => key === 'distL' || key === 'distR');

        const snapshot = documentDataModel.getSnapshot();
        const uniqueTargets = new Map<string, NonNullable<ReturnType<typeof findDocDrawing>>>();
        for (const { drawingId } of drawings) {
            const source = findDocDrawing(snapshot, drawingId);
            if (source == null || source.segmentId !== '') {
                return false;
            }
            const capabilities = getDocDrawingTextWrapCapabilities(source.drawing, false);
            if ((requiresTB && !capabilities.canEditDistTB) || (requiresLR && !capabilities.canEditDistLR)) {
                return false;
            }
            uniqueTargets.set(drawingId, source);
        }

        const jsonX = JSONX.getInstance();
        const rawActions: JSONXActions = [];

        for (const source of uniqueTargets.values()) {
            const oldDrawing = source.drawing;

            for (const [key, value] of submittedEntries) {
                const oldValue = oldDrawing[key];

                if (oldValue !== value) {
                    const action = jsonX.replaceOp([...source.path, key], oldValue, value);

                    rawActions.push(action!);
                }
            }
        }

        if (rawActions.length === 0) {
            return true;
        }

        const doMutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: RichTextEditingMutation.id,
            params: {
                unitId,
                actions: [],
                textRanges: null,
            },
        };

        doMutation.params.actions = rawActions.reduce((acc, cur) => {
            return JSONX.compose(acc, cur as JSONXActions);
        }, null as JSONXActions);

        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(doMutation.id, doMutation.params);

        return Boolean(result);
    },
};

interface IUpdateDocDrawingWrapTextParams {
    unitId: string;
    subUnitId: string;
    drawings: IDocDrawing[];
    wrapText: WrapTextType;
}

/**
 * The command to update drawing wrap text.
 */
export const UpdateDocDrawingWrapTextCommand: ICommand = {
    id: 'doc.command.update-doc-drawing-wrap-text',

    type: CommandType.COMMAND,

    handler: (accessor: IAccessor, params?: IUpdateDocDrawingWrapTextParams) => {
        if (params == null) {
            return false;
        }

        const commandService = accessor.get(ICommandService);
        const univerInstanceService = accessor.get(IUniverInstanceService);

        const { drawings, wrapText, unitId } = params;
        const documentDataModel = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);
        if (documentDataModel == null) {
            return false;
        }

        if (drawings.length === 0 || !isValidDocDrawingWrapTextType(wrapText)) {
            return false;
        }

        const snapshot = documentDataModel.getSnapshot();
        const uniqueTargets = new Map<string, NonNullable<ReturnType<typeof findDocDrawing>>>();
        for (const { drawingId } of drawings) {
            const source = findDocDrawing(snapshot, drawingId);
            if (source == null || source.segmentId !== '') {
                return false;
            }
            if (!getDocDrawingTextWrapCapabilities(source.drawing, false).canEditWrapText) {
                return false;
            }
            uniqueTargets.set(drawingId, source);
        }

        const jsonX = JSONX.getInstance();
        const rawActions: JSONXActions = [];

        // Update drawing wrap text.
        for (const source of uniqueTargets.values()) {
            const oldWrapText = source.drawing.wrapText;

            if (oldWrapText !== wrapText) {
                const action = jsonX.replaceOp([...source.path, 'wrapText'], oldWrapText, wrapText);

                rawActions.push(action!);
            }
        }

        if (rawActions.length === 0) {
            return true;
        }

        const doMutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: RichTextEditingMutation.id,
            params: {
                unitId,
                actions: [],
                textRanges: null,
            },
        };

        doMutation.params.actions = rawActions.reduce((acc, cur) => {
            return JSONX.compose(acc, cur as JSONXActions);
        }, null as JSONXActions);

        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(doMutation.id, doMutation.params);

        return Boolean(result);
    },
};

export interface IMoveInlineDrawingParams {
    unitId: string;
    subUnitId: string;
    drawing: IDocDrawingBase;
    offset: number;
    segmentId: string;
    segmentPage: number;
    needRefreshDrawings?: boolean;
}

/**
 * The command to move inline drawing.
 */
export const IMoveInlineDrawingCommand: ICommand = {
    id: 'doc.command.move-inline-drawing',

    type: CommandType.COMMAND,

    handler: (accessor: IAccessor, params: IMoveInlineDrawingParams) => {
        if (params == null) {
            return false;
        }

        const { unitId, needRefreshDrawings } = params;

        const renderManagerService = accessor.get(IRenderManagerService);
        const docSelectionRenderService = renderManagerService.getRenderUnitById(unitId)?.with(DocSelectionRenderService);

        const docRefreshDrawingsService = accessor.get(DocRefreshDrawingsService);
        const renderObject = renderManagerService.getRenderUnitById(unitId);
        const scene = renderObject?.scene;
        const skeleton = renderObject?.with(DocSkeletonManagerService).getSkeleton();
        if (scene == null || docSelectionRenderService == null || !skeleton) {
            return false;
        }

        const transformer = scene.getTransformerByCreate();

        const commandService = accessor.get(ICommandService);
        const univerInstanceService = accessor.get(IUniverInstanceService);

        const documentDataModel = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);
        if (documentDataModel == null) {
            return false;
        }

        // Need to refresh drawings if not find the anchor position.
        if (needRefreshDrawings) {
            docRefreshDrawingsService.refreshDrawings(skeleton);
            transformer.refreshControls();
            return true;
        }

        const move = prepareDrawingMove(
            params,
            documentDataModel,
            skeleton,
            docSelectionRenderService.currentSegment,
            accessor.get(DocSelectionManagerService)
        );

        if (move == null || !move.actions.length) {
            docRefreshDrawingsService.refreshDrawings(skeleton);
            transformer.refreshControls();
            return false;
        }

        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(RichTextEditingMutation.id, {
            ...move,
            unitId,
            actions: move.actions.reduce((acc, cur) => JSONX.compose(acc, cur as JSONXActions), null as JSONXActions),
        });
        const moved = didRichTextMutationApply(result);
        if (!moved) {
            docRefreshDrawingsService.refreshDrawings(skeleton);
        }

        transformer.refreshControls();

        return moved;
    },
};

export interface ITransformNonInlineDrawingParams {
    unitId: string;
    subUnitId: string;
    drawing: IDocDrawingBase;
    offset: number;
    docTransform: IDocDrawingPosition;
    segmentId: string;
    segmentPage: number;
}

/**
 * The command to transform non-inline drawing.
 */
export const ITransformNonInlineDrawingCommand: ICommand = {
    id: 'doc.command.transform-non-inline-drawing',

    type: CommandType.COMMAND,

    // eslint-disable-next-line max-lines-per-function
    handler: (accessor: IAccessor, params?: ITransformNonInlineDrawingParams) => {
        if (params == null) {
            return false;
        }

        const { drawing, unitId, docTransform } = params;

        const renderManagerService = accessor.get(IRenderManagerService);
        const docSelectionRenderService = renderManagerService.getRenderUnitById(unitId)?.with(DocSelectionRenderService);

        const renderObject = renderManagerService.getRenderUnitById(unitId);
        const scene = renderObject?.scene;
        if (renderObject == null || scene == null || docSelectionRenderService == null) {
            return false;
        }

        const transformer = scene.getTransformerByCreate();

        const commandService = accessor.get(ICommandService);
        const univerInstanceService = accessor.get(IUniverInstanceService);

        const documentDataModel = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);
        if (documentDataModel == null) {
            return false;
        }

        const { drawingId } = drawing;
        const skeleton = renderObject.with(DocSkeletonManagerService).getSkeleton();
        const move = prepareDrawingMove(
            params,
            documentDataModel,
            skeleton,
            docSelectionRenderService.currentSegment,
            accessor.get(DocSelectionManagerService)
        );

        if (move == null) {
            return false;
        }
        const rawActions = move.actions;

        const jsonX = JSONX.getInstance();

        const { drawings: oldDrawings = {} } = documentDataModel.getSnapshot();
        const oldDrawing = oldDrawings[drawingId];
        if (!oldDrawing) {
            return false;
        }
        const oldDocTransform = oldDrawing.docTransform;
        const { positionH: oldPositionH, positionV: oldPositionV, size: oldSize, angle: oldAngle } = oldDocTransform;

        if (!Tools.diffValue(oldPositionH, docTransform.positionH)) {
            const updateAction = jsonX.replaceOp(['drawings', drawingId, 'docTransform', 'positionH'], oldPositionH, docTransform.positionH);

            rawActions.push(updateAction!);
        }

        if (!Tools.diffValue(oldPositionV, docTransform.positionV)) {
            const updateAction = jsonX.replaceOp(['drawings', drawingId, 'docTransform', 'positionV'], oldPositionV, docTransform.positionV);

            rawActions.push(updateAction!);
        }

        if (!Tools.diffValue(oldSize, docTransform.size)) {
            const updateAction = jsonX.replaceOp(['drawings', drawingId, 'docTransform', 'size'], oldSize, docTransform.size);

            rawActions.push(updateAction!);
        }

        if (!Tools.diffValue(oldAngle, docTransform.angle)) {
            const updateAction = jsonX.replaceOp(['drawings', drawingId, 'docTransform', 'angle'], oldAngle, docTransform.angle);

            rawActions.push(updateAction!);
        }

        if (rawActions.length === 0) {
            return false;
        }
        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(RichTextEditingMutation.id, {
            ...move,
            unitId,
            debounce: !move.textRanges,
            actions: move.actions.reduce((acc, cur) => JSONX.compose(acc, cur as JSONXActions), null as JSONXActions),
        });
        const moved = didRichTextMutationApply(result);

        accessor.get(DocRefreshDrawingsService).refreshDrawings(skeleton);
        transformer.refreshControls();

        return moved;
    },
};

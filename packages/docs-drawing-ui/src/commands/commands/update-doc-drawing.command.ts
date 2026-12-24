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

import type { DocumentDataModel, IAccessor, ICommand, IDocDrawingBase, IDocDrawingPosition, IMutationInfo, JSONXActions, WrapTextType } from '@univerjs/core';
import type { IRichTextEditingMutationParams } from '@univerjs/docs';
import type { IDocDrawing } from '@univerjs/docs-drawing';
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
import { DocSkeletonManagerService, RichTextEditingMutation } from '@univerjs/docs';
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
import { FLOATING_DRAWING_SELECTION_STYLE } from '../../utils/drawing-text-anchor';

function didRichTextMutationApply(result: IRichTextEditingMutationParams | boolean | undefined): boolean {
    return Boolean(result && typeof result === 'object' && Array.isArray(result.actions) && result.actions.length > 0);
}

// eslint-disable-next-line max-lines-per-function
function getDeleteAndInsertCustomBlockActions(
    segmentId: string,
    oldSegmentId: string,
    dropOffset: number,
    drawingId: string,
    documentDataModel: DocumentDataModel
) {
    const textX = new TextX();
    const jsonX = JSONX.getInstance();
    const rawActions: NonNullable<JSONXActions>[] = [];

    const oldBody = documentDataModel.getSelfOrHeaderFooterModel(oldSegmentId)?.getBody();
    const body = documentDataModel.getSelfOrHeaderFooterModel(segmentId)?.getBody();

    if (oldBody == null || body == null) {
        return;
    }

    const oldOffset = oldBody.customBlocks?.find((block) => block.blockId === drawingId)?.startIndex;

    if (oldOffset == null) {
        return;
    }

    // Keep the drop before the final paragraph and section delimiters.
    const offset = Math.max(0, Math.min(body.dataStream.length - 2, dropOffset));
    const sameSegment = segmentId === oldSegmentId;
    // The drop offset still counts the original object character when moving forward.
    const insertedAt = sameSegment && offset > oldOffset ? offset - 1 : offset;

    if (sameSegment) {
        if (insertedAt < oldOffset) {
            // Insert first.
            if (insertedAt > 0) {
                textX.push({
                    t: TextXActionType.RETAIN,
                    len: insertedAt,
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
                len: oldOffset - insertedAt,
            });

            textX.push({
                t: TextXActionType.DELETE,
                len: 1,
            });
        } else if (insertedAt > oldOffset) {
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

            textX.push({
                t: TextXActionType.RETAIN,
                len: insertedAt - oldOffset,
            });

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

        if (insertedAt !== oldOffset) {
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

    return { actions: rawActions, insertedAt, oldOffset };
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

    // eslint-disable-next-line max-lines-per-function -- cohesive inline drawing move handler
    handler: (accessor: IAccessor, params: IMoveInlineDrawingParams) => {
        if (params == null) {
            return false;
        }

        const { drawing, unitId, offset, segmentId: newSegmentId, segmentPage, needRefreshDrawings } = params;

        const renderManagerService = accessor.get(IRenderManagerService);
        const docSelectionRenderService = renderManagerService.getRenderUnitById(unitId)?.with(DocSelectionRenderService);

        const docRefreshDrawingsService = accessor.get(DocRefreshDrawingsService);
        const renderObject = renderManagerService.getRenderUnitById(unitId);
        const scene = renderObject?.scene;
        const skeleton = renderObject?.with(DocSkeletonManagerService).getSkeleton();
        if (scene == null || docSelectionRenderService == null) {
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

        const { drawingId } = drawing;
        const oldSegmentId = docSelectionRenderService.getSegment() ?? '';
        const oldSegmentPage = docSelectionRenderService.getSegmentPage();

        const move = getDeleteAndInsertCustomBlockActions(
            newSegmentId,
            oldSegmentId,
            offset,
            drawingId,
            documentDataModel
        );

        if (move == null || move.actions.length === 0) {
            docRefreshDrawingsService.refreshDrawings(skeleton);
            transformer.refreshControls();
            return false;
        }

        const { actions, insertedAt, oldOffset } = move;
        const isSameSegment = newSegmentId === oldSegmentId;
        const doMutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: RichTextEditingMutation.id,
            params: {
                unitId,
                // Omit top-level segmentId for cross-segment moves so local and collab validate both streams identically,
                // and keep transformer controls selected on the moved inline drawing across the segment switch.
                ...(isSameSegment ? { segmentId: newSegmentId } : { options: { clearTransformer: false } }),
                actions: actions.reduce<JSONXActions>(JSONX.compose, null),
                textRanges: [{
                    startOffset: insertedAt,
                    endOffset: insertedAt + 1,
                    collapsed: false,
                    segmentId: newSegmentId,
                    segmentPage,
                }],
                prevTextRanges: [{
                    startOffset: oldOffset,
                    endOffset: oldOffset + 1,
                    collapsed: false,
                    segmentId: oldSegmentId,
                    segmentPage: oldSegmentPage,
                }],
            },
        };

        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(doMutation.id, doMutation.params);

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

        const { drawing, unitId, offset, docTransform, segmentId: newSegmentId, segmentPage } = params;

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

        const rawActions: JSONXActions = [];

        const { drawingId } = drawing;

        const oldSegmentId = docSelectionRenderService.getSegment() ?? '';
        const oldSegmentPage = docSelectionRenderService.getSegmentPage();

        const move = getDeleteAndInsertCustomBlockActions(
            newSegmentId,
            oldSegmentId,
            offset,
            drawingId,
            documentDataModel
        );

        if (move == null) {
            return false;
        }

        const { actions, insertedAt, oldOffset } = move;
        if (actions.length > 0) {
            rawActions.push(...actions);
        }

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

        const anchorMoved = actions.length > 0;
        const doMutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: RichTextEditingMutation.id,
            params: {
                unitId,
                actions: rawActions.reduce((acc, cur) => JSONX.compose(acc, cur as JSONXActions), null as JSONXActions),
                textRanges: null,
                debounce: !anchorMoved,
            },
        };
        if (anchorMoved) {
            if (newSegmentId === oldSegmentId) {
                doMutation.params.segmentId = newSegmentId;
            } else {
                doMutation.params.options = { clearTransformer: false };
            }
            doMutation.params.textRanges = [{
                startOffset: insertedAt,
                endOffset: insertedAt + 1,
                collapsed: false,
                segmentId: newSegmentId,
                segmentPage,
                style: FLOATING_DRAWING_SELECTION_STYLE,
            }];
            doMutation.params.prevTextRanges = [{
                startOffset: oldOffset,
                endOffset: oldOffset + 1,
                collapsed: false,
                segmentId: oldSegmentId,
                segmentPage: oldSegmentPage,
                style: FLOATING_DRAWING_SELECTION_STYLE,
            }];
        }

        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(doMutation.id, doMutation.params);

        const updated = didRichTextMutationApply(result);

        const skeleton = renderObject.with(DocSkeletonManagerService).getSkeleton();
        accessor.get(DocRefreshDrawingsService).refreshDrawings(skeleton);
        transformer.refreshControls();

        return updated;
    },
};

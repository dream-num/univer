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

import type { DocumentDataModel, IAccessor, ICommand, IObjectPositionH, IObjectPositionV } from '@univerjs/core';
import type {
    IDocDrawing,
    IDrawingDocTransform,
    IUpdateDrawingDocTransformCommandParams,
} from '@univerjs/docs-drawing';
import {
    CommandType,
    Direction,
    DrawingTypeEnum,
    ICommandService,
    IUniverInstanceService,
    PositionedObjectLayoutType,
    UniverInstanceType,
} from '@univerjs/core';
import { DocSkeletonManagerService } from '@univerjs/docs';
import { findDocDrawing, IDocDrawingService, UpdateDrawingDocTransformCommand } from '@univerjs/docs-drawing';
import { IRenderManagerService } from '@univerjs/engine-render';
import { findDrawingAnchorLookup, getDrawingWrappingPosition } from '../../utils/drawing-wrapping-position';

export interface IMoveDrawingsCommandParams {
    direction: Direction;
}

const KEYBOARD_MOVE_STEP = 2;

export const MoveDocDrawingsCommand: ICommand = {

    id: 'doc.command.move-drawing',

    type: CommandType.COMMAND,
    handler: (accessor: IAccessor, params: IMoveDrawingsCommandParams) => {
        const commandService = accessor.get(ICommandService);
        const docDrawingService = accessor.get(IDocDrawingService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const renderManagerService = accessor.get(IRenderManagerService);

        const { direction } = params;
        const isVertical = direction === Direction.UP || direction === Direction.DOWN;
        const delta = direction === Direction.UP || direction === Direction.LEFT
            ? -KEYBOARD_MOVE_STEP
            : direction === Direction.DOWN || direction === Direction.RIGHT
                ? KEYBOARD_MOVE_STEP
                : 0;
        if (delta === 0) {
            return false;
        }

        const drawings = docDrawingService.getFocusDrawings();

        if (drawings.length === 0) {
            return false;
        }

        const unitId = drawings[0].unitId;

        const renderObject = renderManagerService.getRenderUnitById(unitId);
        const scene = renderObject?.scene;
        if (scene == null) {
            return false;
        }
        const transformer = scene.getTransformerByCreate();
        const skeletonData = renderObject?.with(DocSkeletonManagerService).getSkeleton()?.getSkeletonData();

        const documentDataModel = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);

        const newDrawings = drawings.map((drawing) => {
            const { drawingId } = drawing as IDocDrawing;
            const drawingData = documentDataModel
                ? findDocDrawing(documentDataModel.getSnapshot(), drawingId)?.drawing
                : undefined;

            // Inline, transform-locked, and vector-text drawings can not be moved by shortcut.
            if (
                drawingData == null ||
                drawingData.layoutType === PositionedObjectLayoutType.INLINE ||
                drawingData.allowTransform === false ||
                drawingData.drawingType === DrawingTypeEnum.DRAWING_VECTOR_TEXT
            ) {
                return null;
            }

            const anchorLookup = skeletonData == null
                ? { anchor: null, previewOnly: false }
                : findDrawingAnchorLookup(unitId, drawingId, skeletonData, undefined, drawingData);
            if (anchorLookup.previewOnly) {
                return null;
            }

            const { positionH, positionV } = drawingData.docTransform;
            if (isVertical) {
                let nextPositionV: IObjectPositionV;
                if (positionV.posOffset != null && positionV.align == null) {
                    nextPositionV = {
                        ...(positionV.relativeFrom == null ? {} : { relativeFrom: positionV.relativeFrom }),
                        posOffset: positionV.posOffset + delta,
                    } as IObjectPositionV;
                } else if (anchorLookup.anchor != null) {
                    nextPositionV = getDrawingWrappingPosition(
                        anchorLookup.anchor,
                        drawingData.layoutType,
                        undefined,
                        undefined,
                        { left: 0, top: delta }
                    ).positionV;
                } else {
                    return null;
                }

                return {
                    drawingId,
                    key: 'positionV',
                    value: nextPositionV,
                };
            }

            let nextPositionH: IObjectPositionH;
            if (positionH.posOffset != null && positionH.align == null) {
                nextPositionH = {
                    ...(positionH.relativeFrom == null ? {} : { relativeFrom: positionH.relativeFrom }),
                    posOffset: positionH.posOffset + delta,
                } as IObjectPositionH;
            } else if (anchorLookup.anchor != null) {
                nextPositionH = getDrawingWrappingPosition(
                    anchorLookup.anchor,
                    drawingData.layoutType,
                    undefined,
                    undefined,
                    { left: delta, top: 0 }
                ).positionH;
            } else {
                return null;
            }

            return {
                drawingId,
                key: 'positionH',
                value: nextPositionH,
            };
        }).filter((drawing) => drawing != null) as IDrawingDocTransform[];

        if (newDrawings.length === 0) {
            return false;
        }

        const result = commandService.syncExecuteCommand<IUpdateDrawingDocTransformCommandParams>(UpdateDrawingDocTransformCommand.id, {
            unitId,
            subUnitId: unitId,
            drawings: newDrawings,
        });

        transformer.refreshControls();

        return Boolean(result);
    },
};

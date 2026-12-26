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

import type { IDrawingParam, Nullable } from '@univerjs/core';
import { DrawingTypeEnum } from '@univerjs/core';
import { isGroupableDrawingType } from './drawing-group';

export type IDrawingInteractionTarget = Pick<Partial<IDrawingParam>, 'allowTransform' | 'drawingType'>;

/**
 * Returns whether interactive geometry/layout edits are disallowed for a drawing.
 * Covers explicit `allowTransform: false` locks and passive vector-text drawings.
 */
export function isDrawingTransformLocked(drawing: Nullable<IDrawingInteractionTarget>): boolean {
    return drawing == null ||
        drawing.allowTransform === false ||
        drawing.drawingType === DrawingTypeEnum.DRAWING_VECTOR_TEXT;
}

/**
 * Returns whether an image drawing may enter interactive or auto image cropping.
 * Treats an omitted `drawingType` as a legacy image payload for backward compatibility.
 */
export function canCropDrawing<T extends IDrawingInteractionTarget>(drawing: Nullable<T>): drawing is T {
    if (isDrawingTransformLocked(drawing)) {
        return false;
    }
    return drawing!.drawingType == null || drawing!.drawingType === DrawingTypeEnum.DRAWING_IMAGE;
}

/** Returns whether an image drawing may reset its rendered size to native dimensions. */
export function canResetDrawingSize<T extends IDrawingInteractionTarget>(drawing: Nullable<T>): drawing is T {
    if (isDrawingTransformLocked(drawing)) {
        return false;
    }
    return drawing!.drawingType === DrawingTypeEnum.DRAWING_IMAGE;
}

/** Returns whether a drawing may participate in interactive group or ungroup operations. */
export function canGroupDrawing<T extends IDrawingInteractionTarget>(drawing: Nullable<T>): drawing is T {
    if (isDrawingTransformLocked(drawing) || drawing!.drawingType == null) {
        return false;
    }
    return isGroupableDrawingType(drawing!.drawingType);
}

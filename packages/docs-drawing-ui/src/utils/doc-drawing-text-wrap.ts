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

import type { IDocDrawingBase } from '@univerjs/core';
import { PositionedObjectLayoutType, WrapTextType } from '@univerjs/core';

export type DocDrawingWrapDistanceKey = 'distT' | 'distB' | 'distL' | 'distR';

const ALLOWED_WRAP_DISTANCE_KEYS = new Set<DocDrawingWrapDistanceKey>([
    'distT',
    'distB',
    'distL',
    'distR',
]);

const VALID_WRAP_TEXT_TYPES = new Set<WrapTextType>([
    WrapTextType.BOTH_SIDES,
    WrapTextType.LEFT,
    WrapTextType.RIGHT,
    WrapTextType.LARGEST,
]);

export interface IDocDrawingTextWrapCapabilities {
    canEditWrapText: boolean;
    canEditDistTB: boolean;
    canEditDistLR: boolean;
}

/**
 * Mirrors `line.ts::__getSplitWidthNoAngle`:
 * - `wrapText`, `distL`, and `distR` apply to `WRAP_SQUARE` and unrotated `WRAP_TIGHT` / `WRAP_THROUGH`.
 * - `distT` and `distB` apply only to `WRAP_SQUARE` and `WRAP_TOP_AND_BOTTOM`.
 * - Rotated `WRAP_TIGHT` / `WRAP_THROUGH`, `WRAP_POLYGON`, `INLINE`, `WRAP_NONE`, and note drawings
 *   do not consume these wrap parameters.
 */
export function getDocDrawingTextWrapCapabilities(
    drawing: Pick<IDocDrawingBase, 'layoutType' | 'docTransform'>,
    isNoteDrawing = false
): IDocDrawingTextWrapCapabilities {
    if (isNoteDrawing) {
        return {
            canEditWrapText: false,
            canEditDistTB: false,
            canEditDistLR: false,
        };
    }

    const layoutType = drawing.layoutType ?? PositionedObjectLayoutType.INLINE;
    const isRotated = (drawing.docTransform?.angle ?? 0) !== 0;
    const isUnrotatedTightOrThrough = !isRotated && (
        layoutType === PositionedObjectLayoutType.WRAP_TIGHT ||
        layoutType === PositionedObjectLayoutType.WRAP_THROUGH
    );
    const canEditSide = layoutType === PositionedObjectLayoutType.WRAP_SQUARE || isUnrotatedTightOrThrough;
    const canEditTopBottom = layoutType === PositionedObjectLayoutType.WRAP_SQUARE ||
        layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM;

    return {
        canEditWrapText: canEditSide,
        canEditDistTB: canEditTopBottom,
        canEditDistLR: canEditSide,
    };
}

export function isDocDrawingWrapDistanceKey(key: string): key is DocDrawingWrapDistanceKey {
    return ALLOWED_WRAP_DISTANCE_KEYS.has(key as DocDrawingWrapDistanceKey);
}

export function isValidDocDrawingWrapTextType(value: unknown): value is WrapTextType {
    return typeof value === 'number' && VALID_WRAP_TEXT_TYPES.has(value as WrapTextType);
}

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

import { DrawingTypeEnum } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import {
    canCropDrawing,
    canGroupDrawing,
    canResetDrawingSize,
    isDrawingTransformLocked,
} from '../drawing-interaction';

describe('drawing interaction guards', () => {
    it('identifies null, allowTransform=false, and vector text drawings as transform locked', () => {
        expect(isDrawingTransformLocked(null)).toBe(true);
        expect(isDrawingTransformLocked(undefined)).toBe(true);
        expect(isDrawingTransformLocked({ drawingType: DrawingTypeEnum.DRAWING_IMAGE, allowTransform: false })).toBe(true);
        expect(isDrawingTransformLocked({ drawingType: DrawingTypeEnum.DRAWING_VECTOR_TEXT })).toBe(true);
        expect(isDrawingTransformLocked({ drawingType: DrawingTypeEnum.DRAWING_IMAGE })).toBe(false);
        expect(isDrawingTransformLocked({ drawingType: DrawingTypeEnum.DRAWING_IMAGE, allowTransform: true })).toBe(false);
        expect(isDrawingTransformLocked({ drawingType: DrawingTypeEnum.DRAWING_SHAPE })).toBe(false);
    });

    it('allows cropping only unlocked image drawings (including legacy payloads omitting drawingType)', () => {
        expect(canCropDrawing({ drawingType: DrawingTypeEnum.DRAWING_IMAGE })).toBe(true);
        expect(canCropDrawing({})).toBe(true);
        expect(canCropDrawing({ allowTransform: false })).toBe(false);
        expect(canCropDrawing({ drawingType: DrawingTypeEnum.DRAWING_IMAGE, allowTransform: false })).toBe(false);
        expect(canCropDrawing({ drawingType: DrawingTypeEnum.DRAWING_VECTOR_TEXT })).toBe(false);
        expect(canCropDrawing({ drawingType: DrawingTypeEnum.DRAWING_SHAPE })).toBe(false);
        expect(canCropDrawing(null)).toBe(false);
    });

    it('allows resetting size only for unlocked image drawings', () => {
        expect(canResetDrawingSize({ drawingType: DrawingTypeEnum.DRAWING_IMAGE })).toBe(true);
        expect(canResetDrawingSize({ drawingType: DrawingTypeEnum.DRAWING_IMAGE, allowTransform: false })).toBe(false);
        expect(canResetDrawingSize({ drawingType: DrawingTypeEnum.DRAWING_VECTOR_TEXT })).toBe(false);
        expect(canResetDrawingSize({ drawingType: DrawingTypeEnum.DRAWING_SHAPE })).toBe(false);
        expect(canResetDrawingSize({})).toBe(false);
    });

    it('allows grouping only unlocked drawings with a groupable type', () => {
        expect(canGroupDrawing({ drawingType: DrawingTypeEnum.DRAWING_IMAGE })).toBe(true);
        expect(canGroupDrawing({ drawingType: DrawingTypeEnum.DRAWING_SHAPE })).toBe(true);
        expect(canGroupDrawing({ drawingType: DrawingTypeEnum.DRAWING_GROUP })).toBe(true);
        expect(canGroupDrawing({ drawingType: DrawingTypeEnum.DRAWING_IMAGE, allowTransform: false })).toBe(false);
        expect(canGroupDrawing({ drawingType: DrawingTypeEnum.DRAWING_VECTOR_TEXT })).toBe(false);
        expect(canGroupDrawing({ drawingType: DrawingTypeEnum.DRAWING_TABLE })).toBe(false);
        expect(canGroupDrawing({})).toBe(false);
    });
});

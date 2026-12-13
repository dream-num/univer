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

import type { DocumentDataModel, JSONXActions } from '@univerjs/core';
import {
    AlignTypeH,
    AlignTypeV,
    BooleanNumber,
    DrawingTypeEnum,
    JSON1,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    Tools,
} from '@univerjs/core';
import { getDocumentDrawingSegmentId } from './permission/document-permission-resolver';

function enumValue(values: object, value: unknown): boolean {
    return typeof value === 'number' && Number.isInteger(value) && typeof Reflect.get(values, value) === 'string';
}

function geometry(key: string, value: unknown): boolean {
    if (key === 'angle') return typeof value === 'number' && Number.isFinite(value);
    if (key === 'layoutType') return enumValue(PositionedObjectLayoutType, value);
    if (key === 'behindDoc') return value === BooleanNumber.TRUE || value === BooleanNumber.FALSE;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const fields = value as Record<string, number>;
    if (key === 'size') return Object.keys(fields).length === 2 && [fields.width, fields.height].every((n) => Number.isFinite(n) && n > 0);
    if (key !== 'positionH' && key !== 'positionV') return false;
    const horizontal = key === 'positionH';
    if (!enumValue(horizontal ? ObjectRelativeFromH : ObjectRelativeFromV, fields.relativeFrom)) return false;
    const offsets = Object.keys(fields).filter((name) => name !== 'relativeFrom');
    if (offsets.length !== 1) return false;
    const [name] = offsets;
    return name === 'align'
        ? enumValue(horizontal ? AlignTypeH : AlignTypeV, fields.align)
        : (name === 'percent' || name === 'posOffset') && Number.isFinite(fields[name]);
}

/** Word applies layout changes to existing pictures and shapes without a separate revision. */
export function getReviewDrawingLayout(document: DocumentDataModel, segmentId: string, actions: JSONXActions): 'pictureLayout' | 'drawingLayout' | undefined {
    if (!actions) return;
    const snapshot = document.getSnapshot();
    const cursor = JSON1.type.readCursor(actions);
    let count = 0;
    let requiresDrawingLayout = false;
    let valid = true;
    cursor.traverse(null, (component) => {
        if (!valid) return;
        valid = false;
        const path = cursor.getPath();
        const inNote = path[0] === 'notes';
        const start = inNote ? 2 : 0;
        const id = path[start + 1];
        if (path[start] !== 'drawings' || typeof id !== 'string' || !id || !('i' in component) ||
            Object.keys(component).some((key) => key !== 'r' && key !== 'i')) {
            return;
        }
        const owner = getDocumentDrawingSegmentId(document, id);
        if ((segmentId && segmentId !== owner) || (inNote && path[1] !== owner) || !!snapshot.notes?.[owner] !== inNote) return;
        const body = document.getSelfOrHeaderFooterModel(owner)?.getBody();
        const block = body?.customBlocks?.find((b) => b.blockId === id);
        if (!block || body!.dataStream[block.startIndex] !== '\b') return;
        const drawing = (inNote ? snapshot.notes![owner] : snapshot).drawings?.[id];
        if (!drawing) return;
        if (drawing.drawingType !== DrawingTypeEnum.DRAWING_IMAGE) {
            const supported = drawing.drawingType === DrawingTypeEnum.DRAWING_SHAPE
                || drawing.drawingType === DrawingTypeEnum.DRAWING_GROUP
                || drawing.drawingType === DrawingTypeEnum.DRAWING_CHART
                || drawing.drawingType === DrawingTypeEnum.DRAWING_SMART_ART;
            if (!supported) return;
            requiresDrawingLayout = true;
        }
        const key = path[path.length - 1];
        if (typeof key !== 'string' || !geometry(key, component.i)) return;
        const transform = key === 'size' || key === 'positionH' || key === 'positionV' || key === 'angle';
        const source = transform ? drawing.docTransform : drawing;
        if (!source || path.length !== start + (transform ? 4 : 3) || (transform && path[start + 2] !== 'docTransform')) return;
        const current = Reflect.get(source, key);
        if (current !== undefined ? !('r' in component) || !Tools.diffValue(current, component.r) : 'r' in component) return;
        valid = true;
        count++;
    });
    if (valid && count > 0) return requiresDrawingLayout ? 'drawingLayout' : 'pictureLayout';
}

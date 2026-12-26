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

import { BooleanNumber, DrawingTypeEnum } from '@univerjs/core';
import { getDrawingShapeKeyByDrawingSearch } from '@univerjs/drawing';
import { DRAWING_OBJECT_LAYER_INDEX, Image } from '@univerjs/engine-render';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBatchUpdateTestBed } from './batch-update-test-bed';

const testBeds: ReturnType<typeof createBatchUpdateTestBed>[] = [];
afterEach(() => testBeds.splice(0).reverse().forEach((bed) => bed.dispose()));

function batchDrawings(count: number) {
    return Array.from({ length: count }, (_, index) => ({
        unitId: 'batch-unit',
        subUnitId: 'batch-sheet',
        drawingId: `image-${index}`,
        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
        transform: { left: index + 10, top: 20, width: 40, height: 30 },
    }));
}

describe('batch drawing updates', () => {
    it.each(['update', 'refresh', 'image', 'both'] as const)('avoids scanning the scene for every %s item', (kind) => {
        const bed = createBatchUpdateTestBed(kind === 'both' ? 'both' : kind === 'image' ? 'image' : 'drawing');
        testBeds.push(bed);
        const drawings = batchDrawings(100);
        const shapes = bed.addDrawings(drawings);
        const layer = shapes[0].layer!;
        const objects = vi.spyOn(layer, 'getObjects');
        const orderedObjects = vi.spyOn(layer, 'getObjectsByOrder');
        if (kind === 'refresh') {
            bed.manager.refreshTransform(drawings);
        } else {
            bed.manager.updateNotification(drawings);
        }
        expect(shapes.map((shape) => shape.left)).toEqual(drawings.map((drawing) => drawing.transform.left));
        expect(objects.mock.calls.length + orderedObjects.mock.calls.length).toBeLessThanOrEqual(kind === 'both' ? 5 : 3);
    });

    it.each(['update', 'refresh'] as const)('updates hidden and grouped objects across layers during %s', (kind) => {
        const bed = createBatchUpdateTestBed();
        testBeds.push(bed);
        const drawings = batchDrawings(3);
        const shapes = bed.addDrawings(drawings);
        shapes[1].hide();
        shapes[2].isInGroup = true;
        bed.scene.removeObject(shapes[2]);
        bed.scene.addObject(shapes[2], 99);
        const updates = drawings.map((drawing) => ({ ...drawing, hidden: false, behindText: true }));
        bed.manager.setDrawingData('batch-unit', 'batch-sheet', Object.fromEntries(updates.map((drawing) => [drawing.drawingId, drawing])));
        if (kind === 'refresh') {
            bed.manager.refreshTransform(updates);
        } else {
            bed.manager.updateNotification(updates);
        }
        expect(shapes.map((shape) => shape.left)).toEqual([10, 11, 12]);
        expect(shapes.every((shape) => shape.visible)).toBe(true);
        expect(shapes.every((shape) => shape.layer!.zIndex === 1)).toBe(true);
        expect(shapes[2].isInGroup).toBe(true);
    });

    it.each(['update', 'refresh', 'image'] as const)('updates a shape replaced by an earlier item in the same %s notification', (kind) => {
        const bed = createBatchUpdateTestBed(kind === 'image' ? 'image' : 'drawing');
        testBeds.push(bed);
        const drawings = batchDrawings(3);
        const shapes = bed.addDrawings(drawings);
        const replacement = new Image(shapes[2].oKey, {});
        // The second lookup has already built the index when this callback replaces the third shape.
        shapes[1].onTransformChange$.subscribeEvent(() => {
            shapes[2].dispose();
            bed.scene.addObject(replacement, DRAWING_OBJECT_LAYER_INDEX);
        });
        if (kind === 'refresh') {
            bed.manager.refreshTransform(drawings);
        } else {
            bed.manager.updateNotification(drawings);
        }
        expect(replacement.left).toBe(12);
        expect(shapes[2].left).toBe(0);
        // A later notification must also see newly replaced scene objects.
        replacement.dispose();
        const nextShape = new Image(replacement.oKey, {});
        bed.scene.addObject(nextShape, DRAWING_OBJECT_LAYER_INDEX);
        bed.manager.updateNotification([drawings[2]]);
        expect(nextShape.left).toBe(12);
    });

    it('indexes repeated drawing instances during a single-item refresh', () => {
        const bed = createBatchUpdateTestBed();
        testBeds.push(bed);
        const drawing = {
            ...batchDrawings(1)[0],
            isMultiTransform: BooleanNumber.TRUE,
            transforms: Array.from({ length: 100 }, (_, index) => ({ left: index + 10, top: 20, width: 40, height: 30 })),
        };
        bed.manager.setDrawingData('batch-unit', 'batch-sheet', { [drawing.drawingId]: drawing });
        const shapes = drawing.transforms.map((_, index) => new Image(getDrawingShapeKeyByDrawingSearch(drawing, index), {}));
        bed.scene.addObjects(shapes, DRAWING_OBJECT_LAYER_INDEX);
        const scan = vi.spyOn(shapes[0].layer!, 'getObjects');
        const add = vi.spyOn(bed.manager, 'addNotification');
        bed.manager.refreshTransform([drawing]);
        expect(shapes.map((shape) => shape.left)).toEqual(drawing.transforms.map((transform) => transform.left));
        expect(scan.mock.calls.length).toBeLessThanOrEqual(2);
        expect(add).not.toHaveBeenCalled();
    });
});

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

import { Image, Rect } from '@univerjs/engine-render';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBatchUpdateTestBed } from '../../controllers/__tests__/batch-update-test-bed';
import { createDrawingObjectLookup } from '../drawing-object-lookup';

const testBeds: ReturnType<typeof createBatchUpdateTestBed>[] = [];
afterEach(() => testBeds.splice(0).reverse().forEach((bed) => bed.dispose()));

function createScene() {
    const bed = createBatchUpdateTestBed();
    testBeds.push(bed);
    const shapes = ['a', 'b', 'c'].map((key) => new Rect(key, { width: 10, height: 10 }));
    bed.scene.addObjects(shapes);
    return { ...bed, shapes };
}

describe.each([true, false])('batch drawing lookup (includeInGroup=%s)', (includeInGroup) => {
    it('keeps single lookups on the existing path', () => {
        const { scene, shapes } = createScene();
        const layers = vi.spyOn(scene, 'getLayers');
        const original = vi.spyOn(scene, includeInGroup ? 'getObjectIncludeInGroup' : 'getObject');
        expect(createDrawingObjectLookup(includeInGroup)(scene, 'a')).toBe(shapes[0]);
        expect(original).toHaveBeenCalledExactlyOnceWith('a');
        expect(layers).not.toHaveBeenCalled();
    });

    it('checks current visibility and group membership without rescanning', () => {
        const { scene, shapes } = createScene();
        shapes[1].hide();
        shapes[2].isInGroup = true;
        const lookup = createDrawingObjectLookup(includeInGroup);
        lookup(scene, 'a');
        expect(lookup(scene, 'b')).toBe(includeInGroup ? shapes[1] : undefined);
        expect(lookup(scene, 'c')).toBe(includeInGroup ? shapes[2] : undefined);
        const scan = vi.spyOn(shapes[0].layer!, 'getObjects');
        shapes[1].show();
        shapes[2].isInGroup = false;
        expect(lookup(scene, 'b')).toBe(shapes[1]);
        expect(lookup(scene, 'c')).toBe(shapes[2]);
        shapes[1].hide();
        shapes[2].isInGroup = true;
        expect(lookup(scene, 'b')).toBe(includeInGroup ? shapes[1] : undefined);
        expect(lookup(scene, 'c')).toBe(includeInGroup ? shapes[2] : undefined);
        expect(scan).not.toHaveBeenCalled();
    });

    it('observes removal and replacement even when the object count stays the same', () => {
        const { scene, shapes } = createScene();
        const lookup = createDrawingObjectLookup(includeInGroup);
        lookup(scene, 'a');
        expect(lookup(scene, 'b')).toBe(shapes[1]);
        scene.removeObject(shapes[1]);
        const replacement = new Rect('b');
        scene.addObject(replacement);
        expect(lookup(scene, 'b')).toBe(replacement);
        replacement.dispose();
        expect(lookup(scene, 'b')).toBeUndefined();
    });

    it('observes direct layer additions, removals, bulk removal and clear', () => {
        const { scene, shapes } = createScene();
        const lookup = createDrawingObjectLookup(includeInGroup);
        lookup(scene, 'a');
        lookup(scene, 'b');
        const layer = shapes[0].layer!;
        const added = new Rect('added');
        layer.addObject(added);
        expect(lookup(scene, 'added')).toBe(added);
        layer.removeObject('added');
        expect(lookup(scene, 'added')).toBeUndefined();
        layer.removeObjects([shapes[0]]);
        expect(lookup(scene, 'a')).toBeUndefined();
        layer.removeObjects(['b']);
        expect(lookup(scene, 'b')).toBeUndefined();
        layer.clear();
        expect(lookup(scene, 'c')).toBeUndefined();
        // Removed objects are no longer owned by the scene.
        [...shapes, added].forEach((shape) => shape.dispose());
    });

    it('observes moves to new layers and isolates indexes belonging to different scenes', () => {
        const first = createScene();
        const second = createScene();
        const lookup = createDrawingObjectLookup(includeInGroup);
        lookup(first.scene, 'a');
        lookup(second.scene, 'a');
        expect(lookup(first.scene, 'b')).toBe(first.shapes[1]);
        expect(lookup(second.scene, 'b')).toBe(second.shapes[1]);
        first.scene.removeObject(first.shapes[1]);
        first.scene.addObject(first.shapes[1], 99);
        expect(lookup(first.scene, 'b')).toBe(first.shapes[1]);
        expect(first.shapes[1].layer!.zIndex).toBe(99);
        const added = new Image('new-layer', {});
        first.scene.addObject(added, 100);
        expect(lookup(first.scene, 'new-layer')).toBe(added);
        expect(lookup(second.scene, 'new-layer')).toBeUndefined();
    });

    it('preserves scene precedence for duplicate keys and z-order changes', () => {
        const { scene } = createScene();
        const first = new Rect('duplicate', { zIndex: 10 });
        const second = new Rect('duplicate', { zIndex: 5 });
        const laterLayer = new Rect('duplicate', { zIndex: 0 });
        scene.addObjects([first, second]);
        scene.addObject(laterLayer, 99);
        const lookup = createDrawingObjectLookup(includeInGroup);
        const original = () => includeInGroup ? scene.getObjectIncludeInGroup('duplicate') : scene.getObject('duplicate');
        lookup(scene, 'a');
        expect(lookup(scene, 'duplicate')).toBe(original());
        first.zIndex = 1;
        expect(lookup(scene, 'duplicate')).toBe(original());
        first.hide();
        expect(lookup(scene, 'duplicate')).toBe(original());
        second.isInGroup = true;
        expect(lookup(scene, 'duplicate')).toBe(original());
    });
});

it('preserves unfiltered duplicate precedence after another lookup reorders objects', () => {
    const { scene } = createScene();
    const first = new Rect('duplicate', { zIndex: 10 });
    const second = new Rect('duplicate', { zIndex: 5 });
    scene.addObjects([first, second]);
    const lookup = createDrawingObjectLookup(true);
    lookup(scene, 'a');
    lookup(scene, 'b');
    scene.getObject('duplicate');
    expect(lookup(scene, 'duplicate')).toBe(second);
});

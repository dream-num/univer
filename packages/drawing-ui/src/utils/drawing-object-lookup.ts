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

import type { BaseObject, Layer, Scene } from '@univerjs/engine-render';

interface ISceneObjectIndex {
    layers: { layer: Layer; version: number }[];
    // Duplicate keys use the scene lookup to preserve its layer and z-order precedence.
    objects: Map<string, BaseObject | null>;
}

/** Create a lookup for one synchronous notification; never retain it between notifications. */
export function createDrawingObjectLookup(includeInGroup: boolean) {
    const indexes = new WeakMap<Scene, ISceneObjectIndex | null>();
    const lookup = (scene: Scene, key: string) => includeInGroup ? scene.getObjectIncludeInGroup(key) : scene.getObject(key);

    return (scene: Scene, key: string) => {
        // Single-object notifications keep the existing lookup and avoid allocating a scene index.
        if (!indexes.has(scene)) {
            indexes.set(scene, null);
            return lookup(scene, key);
        }

        const layers = scene.getLayers();
        let index = indexes.get(scene);
        if (!index || index.layers.length !== layers.length || index.layers.some((entry, i) =>
            entry.layer !== layers[i] || entry.version !== entry.layer.objectsVersion
        )) {
            const objects = new Map<string, BaseObject | null>();
            for (const layer of layers) {
                // Index hidden and grouped objects too: their eligibility can change within the batch.
                for (const object of layer.getObjects()) {
                    const key = object.oKey;
                    objects.set(key, objects.has(key) ? null : object);
                }
            }
            index = { layers: layers.map((layer) => ({ layer, version: layer.objectsVersion })), objects };
            indexes.set(scene, index);
        }

        const object = index.objects.get(key);
        if (object === null) {
            return lookup(scene, key);
        }
        return object && (includeInGroup || (object.visible && !object.isInGroup)) ? object : undefined;
    };
}

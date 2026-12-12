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
import type { BaseObject } from '@univerjs/engine-render';
import { DEFAULT_TRANSFORMER_CONFIG } from '@univerjs/engine-render';

interface IDrawingRatioDefault {
    keepRatio: boolean | undefined;
    explicit: boolean;
}

const defaultKeepRatios = new WeakMap<BaseObject, IDrawingRatioDefault>();

export function setDrawingDefaultKeepRatio(drawingObject: BaseObject, keepRatio: boolean | undefined): void {
    const current = defaultKeepRatios.get(drawingObject);
    if (!current?.explicit || current.keepRatio !== keepRatio) {
        defaultKeepRatios.set(drawingObject, { keepRatio, explicit: true });
    }
}

export function getDrawingKeepRatio(
    drawing: IDrawingParam,
    drawingObject?: Nullable<BaseObject>,
    sceneKeepRatio: boolean = DEFAULT_TRANSFORMER_CONFIG.keepRatio
): boolean {
    const saved = drawingObject && defaultKeepRatios.get(drawingObject);
    // A saved undefined inherits the scene even if the canvas still shows the lock being undone.
    const objectDefault = saved ? saved.keepRatio : drawingObject?.transformerConfig?.keepRatio;
    return drawing.locks?.noChangeAspect ?? objectDefault ?? sceneKeepRatio;
}

export function syncDrawingKeepRatio(drawingObject: BaseObject, drawing: IDrawingParam): void {
    const lock = drawing.locks?.noChangeAspect;
    const config = drawingObject.transformerConfig;
    const saved = defaultKeepRatios.get(drawingObject);
    const defaultKeepRatio = saved ? saved.keepRatio : config?.keepRatio;

    if (lock == null && saved && !saved.explicit) {
        defaultKeepRatios.delete(drawingObject);
    } else if (lock != null && !saved) {
        defaultKeepRatios.set(drawingObject, { keepRatio: defaultKeepRatio, explicit: false });
    }

    const keepRatio = lock ?? defaultKeepRatio;
    if (config?.keepRatio === keepRatio) {
        return;
    }
    const nextConfig = { ...config };
    if (keepRatio === undefined) {
        delete nextConfig.keepRatio;
    } else {
        nextConfig.keepRatio = keepRatio;
    }
    drawingObject.transformerConfig = nextConfig;
}

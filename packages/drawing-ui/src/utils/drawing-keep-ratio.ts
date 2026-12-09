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

import type { IDrawingParam } from '@univerjs/core';
import type { BaseObject } from '@univerjs/engine-render';
import { DEFAULT_TRANSFORMER_CONFIG } from '@univerjs/engine-render';

interface IKeepRatioOverride {
    ownerKeepRatio: boolean | undefined;
    appliedKeepRatio: boolean;
}

const keepRatioOverrides = new WeakMap<BaseObject, IKeepRatioOverride>();

export function getDrawingKeepRatio(drawing: IDrawingParam, drawingObject?: BaseObject | null): boolean {
    if (drawing.locks?.noChangeAspect != null) {
        return drawing.locks.noChangeAspect;
    }
    if (drawingObject) {
        const configKeepRatio = drawingObject.transformerConfig?.keepRatio;
        const previous = keepRatioOverrides.get(drawingObject);
        const ownerKeepRatio = previous && configKeepRatio === previous.appliedKeepRatio
            ? previous.ownerKeepRatio
            : configKeepRatio;
        if (ownerKeepRatio != null) {
            return ownerKeepRatio;
        }
    }
    return DEFAULT_TRANSFORMER_CONFIG.keepRatio;
}

export function syncDrawingKeepRatio(
    drawingObject: BaseObject,
    drawing: IDrawingParam,
    { ownerKeepRatio, fallbackKeepRatio }: { ownerKeepRatio?: boolean; fallbackKeepRatio?: boolean } = {}
): void {
    const lock = drawing.locks?.noChangeAspect;
    const config = drawingObject.transformerConfig;
    const previous = keepRatioOverrides.get(drawingObject);
    // Keep the owner's setting available when undo removes an explicit lock. The
    // owner may have updated the setting since the last model notification.
    const keepRatioWithoutLock = ownerKeepRatio ?? (previous && config?.keepRatio === previous.appliedKeepRatio
        ? previous.ownerKeepRatio
        : config?.keepRatio ?? fallbackKeepRatio);

    if (lock == null) {
        keepRatioOverrides.delete(drawingObject);
    } else {
        keepRatioOverrides.set(drawingObject, { ownerKeepRatio: keepRatioWithoutLock, appliedKeepRatio: lock });
    }

    const keepRatio = lock ?? keepRatioWithoutLock;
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

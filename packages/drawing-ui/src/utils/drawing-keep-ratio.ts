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

// Single WeakMap storing V8 SMI codes (zero heap object allocations; entries GC with BaseObject):
// 0..2 = explicit host defaults declared via setDrawingDefaultKeepRatio;
// 3..5 = implicit defaults captured from unregistered render objects while locks.noChangeAspect is active.
const EXPLICIT_UNDEFINED = 0;
const EXPLICIT_FALSE = 1;
const EXPLICIT_TRUE = 2;
const IMPLICIT_UNDEFINED = 3;
const IMPLICIT_FALSE = 4;
const IMPLICIT_TRUE = 5;

type DefaultKeepRatioCode =
    | typeof EXPLICIT_UNDEFINED
    | typeof EXPLICIT_FALSE
    | typeof EXPLICIT_TRUE
    | typeof IMPLICIT_UNDEFINED
    | typeof IMPLICIT_FALSE
    | typeof IMPLICIT_TRUE;

const defaultKeepRatios = new WeakMap<BaseObject, DefaultKeepRatioCode>();

function encodeExplicit(value: boolean | undefined): DefaultKeepRatioCode {
    if (value === undefined) {
        return EXPLICIT_UNDEFINED;
    }
    return value ? EXPLICIT_TRUE : EXPLICIT_FALSE;
}

function encodeImplicit(value: boolean | undefined): DefaultKeepRatioCode {
    if (value === undefined) {
        return IMPLICIT_UNDEFINED;
    }
    return value ? IMPLICIT_TRUE : IMPLICIT_FALSE;
}

function isExplicit(code: DefaultKeepRatioCode): boolean {
    return code <= EXPLICIT_TRUE;
}

function decodeKeepRatio(code: DefaultKeepRatioCode): boolean | undefined {
    if (code === EXPLICIT_TRUE || code === IMPLICIT_TRUE) {
        return true;
    }
    if (code === EXPLICIT_FALSE || code === IMPLICIT_FALSE) {
        return false;
    }
    return undefined;
}

export function setDrawingDefaultKeepRatio(
    drawingObject: BaseObject,
    defaultKeepRatio: boolean | undefined
): void {
    defaultKeepRatios.set(drawingObject, encodeExplicit(defaultKeepRatio));
}

export function getDrawingKeepRatio(
    drawing: IDrawingParam,
    drawingObject?: BaseObject | null
): boolean {
    if (drawing.locks?.noChangeAspect != null) {
        return drawing.locks.noChangeAspect;
    }
    if (drawingObject) {
        const code = defaultKeepRatios.get(drawingObject);
        if (code !== undefined) {
            return decodeKeepRatio(code) ?? DEFAULT_TRANSFORMER_CONFIG.keepRatio;
        }
        if (drawingObject.transformerConfig?.keepRatio != null) {
            return drawingObject.transformerConfig.keepRatio;
        }
    }
    return DEFAULT_TRANSFORMER_CONFIG.keepRatio;
}

export function syncDrawingKeepRatio(
    drawingObject: BaseObject,
    drawing: IDrawingParam
): void {
    const lock = drawing.locks?.noChangeAspect;
    const config = drawingObject.transformerConfig;
    const code = defaultKeepRatios.get(drawingObject);
    const defaultKeepRatio = code !== undefined ? decodeKeepRatio(code) : config?.keepRatio;

    if (lock == null) {
        if (code !== undefined && !isExplicit(code)) {
            defaultKeepRatios.delete(drawingObject);
        }
    } else if (code === undefined) {
        defaultKeepRatios.set(drawingObject, encodeImplicit(defaultKeepRatio));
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

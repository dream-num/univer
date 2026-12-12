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
import { DrawingTypeEnum } from '@univerjs/core';
import { DEFAULT_TRANSFORMER_CONFIG } from '@univerjs/engine-render';
import { describe, expect, it } from 'vitest';
import { getDrawingKeepRatio, setDrawingDefaultKeepRatio, syncDrawingKeepRatio } from '../drawing-keep-ratio';

function createDrawing(overrides: Partial<IDrawingParam> = {}): IDrawingParam {
    return {
        unitId: 'unit-1',
        subUnitId: 'sheet-1',
        drawingId: 'drawing-1',
        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
        transform: { left: 10, top: 20, width: 100, height: 50, angle: 0 },
        ...overrides,
    };
}

describe('drawing-keep-ratio', () => {
    it('resolves explicit locks, explicit defaults, implicit defaults, and fallback defaults in getDrawingKeepRatio', () => {
        const base = createDrawing();
        const objFalse = { transformerConfig: { keepRatio: false } } as unknown as BaseObject;
        const objTrue = { transformerConfig: { keepRatio: true } } as unknown as BaseObject;

        // Explicit locks always take precedence over render object config and declared defaults.
        setDrawingDefaultKeepRatio(objFalse, false);
        setDrawingDefaultKeepRatio(objTrue, true);
        expect(getDrawingKeepRatio(createDrawing({ locks: { noChangeAspect: true } }), objFalse)).toBe(true);
        expect(getDrawingKeepRatio(createDrawing({ locks: { noChangeAspect: false } }), objTrue)).toBe(false);

        // Missing or null drawingObject or empty transformerConfig falls back to DEFAULT_TRANSFORMER_CONFIG.keepRatio.
        expect(getDrawingKeepRatio(base)).toBe(DEFAULT_TRANSFORMER_CONFIG.keepRatio);
        expect(getDrawingKeepRatio(base, null)).toBe(DEFAULT_TRANSFORMER_CONFIG.keepRatio);
        expect(getDrawingKeepRatio(createDrawing({ locks: {} }), null)).toBe(DEFAULT_TRANSFORMER_CONFIG.keepRatio);
        expect(getDrawingKeepRatio(base, {} as unknown as BaseObject)).toBe(DEFAULT_TRANSFORMER_CONFIG.keepRatio);
        expect(getDrawingKeepRatio(base, { transformerConfig: {} } as unknown as BaseObject)).toBe(DEFAULT_TRANSFORMER_CONFIG.keepRatio);

        // Explicit undefined default falls back to DEFAULT_TRANSFORMER_CONFIG.keepRatio even while stale lock sits on config.
        const ordinaryDom = { transformerConfig: {} } as unknown as BaseObject;
        setDrawingDefaultKeepRatio(ordinaryDom, undefined);
        syncDrawingKeepRatio(ordinaryDom, createDrawing({ locks: { noChangeAspect: false } }));
        expect(ordinaryDom.transformerConfig.keepRatio).toBe(false);
        expect(getDrawingKeepRatio(base, ordinaryDom)).toBe(DEFAULT_TRANSFORMER_CONFIG.keepRatio);
    });

    it('restores explicit defaults after implicit lock capture, dynamic default updates, multi-flips, and frozen configs', () => {
        const base = createDrawing();

        // Implicit lock on bare object followed by explicit default (e.g. DrawingUpdateController before renderImages).
        const bareImage = { transformerConfig: {} } as unknown as BaseObject;
        syncDrawingKeepRatio(bareImage, createDrawing({ locks: { noChangeAspect: false } }));
        expect(bareImage.transformerConfig.keepRatio).toBe(false);
        setDrawingDefaultKeepRatio(bareImage, DEFAULT_TRANSFORMER_CONFIG.keepRatio);
        syncDrawingKeepRatio(bareImage, base);
        expect(bareImage.transformerConfig.keepRatio).toBe(true);

        // Dynamic host default update while locked (e.g. embed changing resizeBehavior from free to aspect-ratio).
        const embedObj = { transformerConfig: { keepRatio: false, rotateEnabled: false } } as unknown as BaseObject;
        setDrawingDefaultKeepRatio(embedObj, false);
        syncDrawingKeepRatio(embedObj, createDrawing({ locks: { noChangeAspect: true } }));
        expect(embedObj.transformerConfig.keepRatio).toBe(true);
        setDrawingDefaultKeepRatio(embedObj, true);
        syncDrawingKeepRatio(embedObj, base);
        expect(embedObj.transformerConfig).toEqual({ keepRatio: true, rotateEnabled: false });

        // Frozen transformerConfig, multi-flip sequence, and reference preservation on no-op.
        const chartObj = { transformerConfig: Object.freeze({ keepRatio: false, rotateEnabled: false }) } as unknown as BaseObject;
        setDrawingDefaultKeepRatio(chartObj, false);
        syncDrawingKeepRatio(chartObj, createDrawing({ locks: { noChangeAspect: true } }));
        syncDrawingKeepRatio(chartObj, createDrawing({ locks: { noChangeAspect: false } }));
        syncDrawingKeepRatio(chartObj, createDrawing({ locks: { noChangeAspect: true } }));
        syncDrawingKeepRatio(chartObj, base);
        expect(chartObj.transformerConfig).toEqual({ keepRatio: false, rotateEnabled: false });

        const refBeforeNoOp = chartObj.transformerConfig;
        syncDrawingKeepRatio(chartObj, base);
        expect(chartObj.transformerConfig).toBe(refBeforeNoOp);

        // Explicit undefined default removes the keepRatio key on unlock while keeping sibling properties.
        const domObj = { transformerConfig: { rotateEnabled: false } } as unknown as BaseObject;
        setDrawingDefaultKeepRatio(domObj, undefined);
        syncDrawingKeepRatio(domObj, createDrawing({ locks: { noChangeAspect: false } }));
        expect(domObj.transformerConfig).toEqual({ rotateEnabled: false, keepRatio: false });
        syncDrawingKeepRatio(domObj, base);
        expect(domObj.transformerConfig).toEqual({ rotateEnabled: false });
        expect('keepRatio' in domObj.transformerConfig).toBe(false);
    });

    it('captures and clears implicit defaults for unregistered external render objects and isolates instances', () => {
        const base = createDrawing();
        const customObj = { transformerConfig: { keepRatio: false, rotateEnabled: false } } as unknown as BaseObject;
        const imageObj = { transformerConfig: { keepRatio: true } } as unknown as BaseObject;
        setDrawingDefaultKeepRatio(imageObj, true);

        // Unregistered object reads transformerConfig.keepRatio directly before any lock.
        expect(getDrawingKeepRatio(base, customObj)).toBe(false);

        // Locking captures implicit default=false and survives intermediate flips without affecting imageObj.
        syncDrawingKeepRatio(customObj, createDrawing({ locks: { noChangeAspect: true } }));
        syncDrawingKeepRatio(customObj, createDrawing({ locks: { noChangeAspect: false } }));
        syncDrawingKeepRatio(customObj, createDrawing({ locks: { noChangeAspect: true } }));
        expect(customObj.transformerConfig.keepRatio).toBe(true);
        expect(imageObj.transformerConfig.keepRatio).toBe(true);

        // Even before syncDrawingKeepRatio runs on undo, getDrawingKeepRatio recovers implicit default=false.
        expect(getDrawingKeepRatio(base, customObj)).toBe(false);

        // Unlock restores false and deletes the implicit entry so subsequent external updates are respected.
        syncDrawingKeepRatio(customObj, base);
        expect(customObj.transformerConfig).toEqual({ keepRatio: false, rotateEnabled: false });
        customObj.transformerConfig = { keepRatio: true, rotateEnabled: false };
        expect(getDrawingKeepRatio(base, customObj)).toBe(true);
    });
});

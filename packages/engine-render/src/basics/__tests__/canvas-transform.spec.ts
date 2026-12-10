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

import { describe, expect, it, vi } from 'vitest';
import { setSheetCacheTransform } from '../canvas-transform';

describe('sheet cache transform', () => {
    it.each([1.875, 1.5 * Math.fround(1.1)])('keeps distant cell edges at the same screen position at scale %s', (scale) => {
        const native = document.createElement('canvas').getContext('2d')!;
        const setTransform = vi.mocked(native.setTransform).getMockImplementation()!;
        // Simulate a browser that narrows matrix arguments at the Canvas boundary.
        vi.spyOn(native, 'setTransform').mockImplementation((...args: unknown[]) => {
            const rounded = args.map((value) => typeof value === 'number' ? Math.fround(value) : value);
            Reflect.apply(setTransform, native, rounded);
        });

        const rowTop = 999_990 * 28;
        const scroll = Math.round(rowTop * scale) - 1065;
        setSheetCacheTransform(native, scale, scale, 0, -scroll);
        const { d, f } = native.getTransform();
        for (const edge of [rowTop, rowTop + 28]) {
            expect(d * edge + f).toBeCloseTo(scale * edge - scroll, 3);
        }
    });
});

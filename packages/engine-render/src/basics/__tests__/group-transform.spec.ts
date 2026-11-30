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

import { describe, expect, it } from 'vitest';
import { applyGroupFlipAndRotation, getGroupState } from '../group-transform';

describe('group transform', () => {
    it('calculates unrotated group bounds with parent offset from child states', () => {
        const states = [
            { left: 10, top: 20, width: 30, height: 40 },
            { left: -5, top: 15, width: 12, height: 8 },
            { left: 40, top: 3, width: 5, height: 10 },
        ] as any[];

        const normal = getGroupState(100, 50, states);
        expect(normal).toEqual({
            left: 95,
            top: 53,
            width: 50,
            height: 57,
            angle: 0,
            scaleX: 1,
            scaleY: 1,
        });
    });

    it('keeps unrotated bounds for rotated children in plain getGroupState', () => {
        const states = [
            { left: 100, top: 100, width: 100, height: 40, angle: 0 },
            { left: 200, top: 200, width: 200, height: 40, angle: 90 },
        ];

        expect(getGroupState(10, 20, states)).toEqual({
            left: 110,
            top: 120,
            width: 300,
            height: 140,
            angle: 0,
            scaleX: 1,
            scaleY: 1,
        });
    });

    it('applies group flip and rotation to child transform', () => {
        const transformed = applyGroupFlipAndRotation(
            { left: 60, top: 45, width: 40, height: 20, angle: 30, flipX: false, flipY: true },
            { left: 100, top: 60, angle: 90, flipX: true, flipY: false },
            400,
            200
        );

        expect(transformed.width).toBe(40);
        expect(transformed.height).toBe(20);
        expect(transformed.angle).toBe(120);
        expect(transformed.flipX).toBe(true);
        expect(transformed.flipY).toBe(true);
        expect(Number.isFinite(transformed.left)).toBe(true);
        expect(Number.isFinite(transformed.top)).toBe(true);
    });
});

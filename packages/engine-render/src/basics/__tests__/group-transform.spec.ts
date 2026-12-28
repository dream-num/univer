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
import {
    getDrawingGroupState,
    getGroupState,
    getRenderTransformBaseOnParentBound,
    getRotatedBoundInGroup,
    mapChildBoundInDrawingGroup,
    transformObjectOutOfGroup,
} from '../group-transform';

describe('group transform', () => {
    it('calculates group bounds from child states', () => {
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

        const drawing = getDrawingGroupState(100, 50, states);
        expect(drawing).toEqual({
            left: -5,
            top: 3,
            width: 50,
            height: 57,
            angle: 0,
            scaleX: 1,
            scaleY: 1,
        });
    });

    it('maps child bounds by parent/base bounds and rotates/flips out of group', () => {
        const mapped = getRenderTransformBaseOnParentBound(
            { left: 10, top: 20, width: 200, height: 100 },
            { left: 100, top: 60, width: 400, height: 200 },
            { left: 60, top: 45, width: 40, height: 20 }
        );
        expect(mapped).toEqual({
            left: 200,
            top: 110,
            width: 80,
            height: 40,
        });

        const passThrough = getRenderTransformBaseOnParentBound(
            null as any,
            { left: 100, top: 60, width: 400, height: 200 },
            { left: 60, top: 45, width: 40, height: 20 }
        );
        expect(passThrough).toEqual({
            left: 60,
            top: 45,
            width: 40,
            height: 20,
        });

        const transformed = transformObjectOutOfGroup(
            { left: 60, top: 45, width: 40, height: 20, angle: 30, flipX: false, flipY: true } as any,
            { left: 100, top: 60, angle: 90, flipX: true, flipY: false } as any,
            400,
            200,
            { left: 10, top: 20, width: 200, height: 100 }
        );
        expect(transformed.width).toBeGreaterThan(0);
        expect(transformed.height).toBeGreaterThan(0);
        expect(transformed.angle).toBe(120);
        expect(transformed.flipX).toBe(true);
        expect(transformed.flipY).toBe(true);
        expect(Number.isFinite(transformed.left)).toBe(true);
        expect(Number.isFinite(transformed.top)).toBe(true);
    });

    it('switches major axes for rotated bounds in group space', () => {
        const bound = { left: 10, top: 20, width: 60, height: 30 };

        const horizontal = getRotatedBoundInGroup(bound, 10);
        expect(horizontal).toEqual(bound);

        const vertical = getRotatedBoundInGroup(bound, 90);
        expect(vertical.width).toBe(30);
        expect(vertical.height).toBe(60);
        expect(vertical.left).toBe(25);
        expect(vertical.top).toBe(5);

        const around360 = getRotatedBoundInGroup(bound, 450);
        expect(around360.width).toBe(30);
        expect(around360.height).toBe(60);
    });

    it('keeps unrotated bounds in getGroupState and uses axis-adjusted bounds in getDrawingGroupState', () => {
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

        expect(getDrawingGroupState(50, 25, states)).toEqual({
            left: 100,
            top: 100,
            width: 220,
            height: 220,
            angle: 0,
            scaleX: 1,
            scaleY: 1,
        });
    });

    it('applies major-axis switching when ungrouping rotated children from a non-uniformly scaled group', () => {
        const baseBound = { left: 100, top: 100, width: 300, height: 200 };
        const parent = { left: 100, top: 100, width: 600, height: 100, angle: 0 };

        const child0 = transformObjectOutOfGroup(
            { left: 120, top: 110, width: 100, height: 40, angle: 0 },
            parent,
            parent.width,
            parent.height,
            baseBound
        );
        expect(child0).toMatchObject({ left: 140, top: 105, width: 200, height: 20, angle: 0 });

        const child30 = transformObjectOutOfGroup(
            { left: 240, top: 110, width: 100, height: 40, angle: 30 },
            parent,
            parent.width,
            parent.height,
            baseBound
        );
        expect(child30).toMatchObject({ left: 380, top: 105, width: 200, height: 20, angle: 30 });

        const child45 = transformObjectOutOfGroup(
            { left: 120, top: 170, width: 100, height: 40, angle: 45 },
            parent,
            parent.width,
            parent.height,
            baseBound
        );
        expect(child45).toMatchObject({ left: 215, top: 105, width: 50, height: 80, angle: 45 });

        const child90 = transformObjectOutOfGroup(
            { left: 240, top: 230, width: 100, height: 40, angle: 90 },
            parent,
            parent.width,
            parent.height,
            baseBound
        );
        expect(child90).toMatchObject({ left: 455, top: 135, width: 50, height: 80, angle: 90 });

        expect(mapChildBoundInDrawingGroup(baseBound, parent, { left: 240, top: 230, width: 100, height: 40 }, 90)).toEqual({
            left: 455,
            top: 135,
            width: 50,
            height: 80,
        });

        expect(mapChildBoundInDrawingGroup(baseBound, parent, { left: 120, top: 110, width: 100, height: 40 })).toEqual({
            left: 140,
            top: 105,
            width: 200,
            height: 20,
        });
    });

    it('preserves rotated child sizing when ungrouping from a rotated and non-uniformly scaled group', () => {
        const baseBound = { left: 100, top: 350, width: 300, height: 200 };
        const parent = { left: 100, top: 350, width: 600, height: 100, angle: 30 };

        const released = transformObjectOutOfGroup(
            { left: 110, top: 370, width: 160, height: 100, angle: 90 },
            parent,
            parent.width,
            parent.height,
            baseBound
        );

        expect(released.width).toBeCloseTo(80, 6);
        expect(released.height).toBeCloseTo(200, 6);
        expect(released.left).toBeCloseTo(263.57695154586736, 6);
        expect(released.top).toBeCloseTo(227.00961894323342, 6);
        expect(released.angle).toBe(120);
    });

    it('falls back to scale 1 on zero-extent axes for horizontal and vertical line groups', () => {
        const horizontalBase = { left: 100, top: 100, width: 200, height: 0 };
        const horizontalParent = { left: 150, top: 130, width: 400, height: 0, angle: 0 };
        const horizontalLine = { left: 100, top: 100, width: 100, height: 0, angle: 0 };

        expect(getRenderTransformBaseOnParentBound(horizontalBase, horizontalParent, horizontalLine)).toEqual({
            left: 150,
            top: 130,
            width: 200,
            height: 0,
        });

        expect(transformObjectOutOfGroup(horizontalLine, horizontalParent, horizontalParent.width, horizontalParent.height, horizontalBase)).toMatchObject({
            left: 150,
            top: 130,
            width: 200,
            height: 0,
            angle: 0,
        });

        // Stretching a zero-height group vertically keeps the child centered in the parent bound.
        expect(getRenderTransformBaseOnParentBound(horizontalBase, { left: 150, top: 130, width: 400, height: 20 }, horizontalLine)).toEqual({
            left: 150,
            top: 140,
            width: 200,
            height: 0,
        });

        const verticalBase = { left: 80, top: 50, width: 0, height: 100 };
        const verticalParent = { left: 120, top: 90, width: 0, height: 250, angle: 0 };
        const verticalLine = { left: 80, top: 70, width: 0, height: 40, angle: 0 };

        expect(transformObjectOutOfGroup(verticalLine, verticalParent, verticalParent.width, verticalParent.height, verticalBase)).toMatchObject({
            left: 120,
            top: 140,
            width: 0,
            height: 100,
            angle: 0,
        });
    });
});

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

import { drawCanvasIcon } from '@univerjs/icons-svg';
import { expect, it } from 'vitest';
import { Vector2 } from '../../basics/vector2';
import { UniverRenderingContext } from '../../context';
import { CanvasIconShape } from '../canvas-icon-shape';

it('uses the supplied size for both the rendered icon and its scene bounds', () => {
    const size = 18;
    const left = 12;
    const top = 8;
    const icon = new CanvasIconShape('trigger', 'more-down-icon', { size, left, top });
    const native = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D & {
        __getDrawCalls(): Array<{ transform: number[] }>;
        __clearDrawCalls(): void;
    };
    const context = new UniverRenderingContext(native);

    icon.render(context);
    const actual = native.__getDrawCalls().map((call) => call.transform);
    native.__clearDrawCalls();
    drawCanvasIcon(context, 'more-down-icon', left, top, size);

    expect(actual.length).toBeGreaterThan(0);
    expect(actual).toEqual(native.__getDrawCalls().map((call) => call.transform));
    expect(icon.isHit(new Vector2(left + size - 1, top + size - 1))).toBe(true);
    expect(icon.isHit(new Vector2(left + size + 1, top + size - 1))).toBe(false);
    expect(icon.isHit(new Vector2(left + size - 1, top + size + 1))).toBe(false);
});

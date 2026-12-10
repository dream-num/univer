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

// At this magnitude adjacent Float32 coordinates are already one eighth of a pixel apart.
const LARGE_CANVAS_COORDINATE = 2 ** 20;

export function hasLargeCanvasTranslation(x: number, y: number): boolean {
    return Math.abs(x) >= LARGE_CANVAS_COORDINATE || Math.abs(y) >= LARGE_CANVAS_COORDINATE;
}

export function setSheetCacheTransform(
    ctx: CanvasRenderingContext2D,
    scaleX: number,
    scaleY: number,
    x: number,
    y: number
): void {
    if (!hasLargeCanvasTranslation(x, y)) {
        ctx.setTransform(scaleX, 0, 0, scaleY, x, y);
        return;
    }

    // Anchor the rounded scale at the visible cache origin. Tiny scale changes at the sheet
    // origin would otherwise be multiplied by millions of rows.
    const nativeScaleX = Math.fround(scaleX);
    const nativeScaleY = Math.fround(scaleY);
    const offsetX = x + (nativeScaleX - scaleX) * (x / scaleX);
    const offsetY = y + (nativeScaleY - scaleY) * (y / scaleY);
    const baseX = Math.fround(offsetX);
    const baseY = Math.fround(offsetY);
    ctx.setTransform(nativeScaleX, 0, 0, nativeScaleY, baseX, baseY);
    if (baseX !== offsetX || baseY !== offsetY) {
        // A single native setTransform can round away several device pixels of scroll.
        ctx.translate((offsetX - baseX) / nativeScaleX, (offsetY - baseY) / nativeScaleY);
    }
}

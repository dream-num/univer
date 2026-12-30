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

import type { IColorStyle, IRgbColor, Nullable } from '@univerjs/core';
import { ColorKit, getColorStyle } from '@univerjs/core';
import type { ICanvasColorService } from '../../../../services/canvas-color.service';
import { COLOR_BLACK_RGB } from '../../../../basics/const';

// Word 16.115.3 (FIsDarkShd / FIsDarkLuma) uses fixed-point BT.601 luma.
const WORD_SHADING_LUMA_WEIGHTS = { red: 0x004CD81C, green: 0x0096DC7E, blue: 0x001D4C67 };
const WORD_SHADING_LUMA_SCALE = 2 ** 24;
const WORD_DARK_SHADING_THRESHOLD = 75;
const WORD_WHITE = '#ffffff';
const CONTRAST_LUMINANCE_OFFSET = 0.05;

export const WORD_DEFAULT_PAGE_COLOR = WORD_WHITE;

const THEME_COLOR_TOKEN_PATTERN = /^[a-z][a-z0-9-]*\.\d+$/i;

export function getColorStyleForCanvas(color: Nullable<IColorStyle>): Nullable<string> {
    const rgb = color?.rgb;
    if (rgb && /^#?auto$/i.test(rgb.trim())) {
        return undefined;
    }
    if (rgb && THEME_COLOR_TOKEN_PATTERN.test(rgb)) {
        return rgb;
    }

    // Older imported snapshots retain OOXML's bare RRGGBB form. ColorKit
    // treats it as invalid/transparent; normalize only this unambiguous form.
    if (rgb && /^[\da-f]{6}$/i.test(rgb)) {
        return `#${rgb.toLowerCase()}`;
    }

    return getColorStyle(color);
}

export function getWordShadingColor(
    color: Nullable<string>,
    backdrop: IRgbColor,
    canvasColorService?: ICanvasColorService
): IRgbColor {
    if (!color) {
        return backdrop;
    }

    const shading = new ColorKit(canvasColorService?.getRenderColor(color) ?? color);
    if (!shading.isValid) {
        return backdrop;
    }

    // The canvas composites translucent shading in sRGB before luminance is measured.
    const { r, g, b, a = 1 } = shading.toRgb();
    return {
        r: r * a + backdrop.r * (1 - a),
        g: g * a + backdrop.g * (1 - a),
        b: b * a + backdrop.b * (1 - a),
    };
}

export function getWordAutomaticTextColor(background: IRgbColor, darkModeText?: { black: number; white: number }): string {
    if (darkModeText) {
        const luminance = new ColorKit(background).getLuminance();
        const contrast = (text: number) =>
            (Math.max(text, luminance) + CONTRAST_LUMINANCE_OFFSET) /
            (Math.min(text, luminance) + CONTRAST_LUMINANCE_OFFSET);
        return contrast(darkModeText.black) >= contrast(darkModeText.white) ? COLOR_BLACK_RGB : WORD_WHITE;
    }

    const { r, g, b } = background;
    const { red, green, blue } = WORD_SHADING_LUMA_WEIGHTS;
    const luma = (r * red + g * green + b * blue) / WORD_SHADING_LUMA_SCALE;
    return Math.floor(luma) < WORD_DARK_SHADING_THRESHOLD ? WORD_WHITE : COLOR_BLACK_RGB;
}

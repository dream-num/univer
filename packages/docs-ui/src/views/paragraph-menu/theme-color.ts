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

import type { ThemeService } from '@univerjs/core';
import { ColorKit, UniverError, UniverErrorCode } from '@univerjs/core';

interface IThemeColorWithAlpha {
    color: string;
    alpha: number;
}

export function getHighlightBackgroundColor(themeService: ThemeService, index: number): string {
    const tokenPath = `highlight.background.${index + 1}`;
    const token = themeService.getColorFromTheme<IThemeColorWithAlpha | undefined>(tokenPath);

    if (token == null || typeof token.color !== 'string' || typeof token.alpha !== 'number') {
        throw new UniverError(UniverErrorCode.INVALID_STYLE, `Theme token ${tokenPath} is required.`);
    }

    const color = themeService.getColorFromTheme<string | undefined>(token.color) ?? token.color;
    return new ColorKit(color).setAlpha(token.alpha).toRgbString();
}

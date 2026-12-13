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

import type { IconType, IIconProps } from '@univerjs/ui';
import { ColorKit, ThemeService } from '@univerjs/core';
import { clsx } from '@univerjs/design';
import { ShapeBackgroundColorDoubleIcon, TextColorSwatchDoubleIcon } from '@univerjs/icons';
import { useDependency, useObservable } from '@univerjs/ui';
import { map } from 'rxjs';
import { getHighlightBackgroundColor } from './paragraph-menu/theme-color';

export function HeaderTextColorIcon({ className, style, onClick, extend, preserveStrokeWidth }: IIconProps) {
    const color = extend?.colorChannel1;
    const swatch = color && /^(?:#|rgba?\(|hsla?\()/i.test(color) ? new ColorKit(color) : null;

    return (
        <TextColorSwatchDoubleIcon
            className={clsx(
                className,
                'univer-rounded-sm',
                swatch?.isValid && (swatch.isDark() ? 'univer-bg-gray-0' : 'univer-bg-gray-900')
            )}
            style={style}
            onClick={onClick}
            preserveStrokeWidth={preserveStrokeWidth}
            extend={{ colorChannel1: color ?? 'currentColor' }}
            aria-hidden="true"
        />
    );
}

export function DefaultTextColorIcon(props: IIconProps) {
    return <HeaderTextColorIcon {...props} extend={{ colorChannel1: '#000000' }} />;
}

function createTextColorSwatchIcon(color: string): IconType {
    return function DocParagraphTextColorSwatchIcon(props: IIconProps) {
        return <TextColorSwatchDoubleIcon {...props} extend={{ colorChannel1: color }} aria-hidden="true" />;
    };
}

function createBackgroundColorSwatchIcon(index: number): IconType {
    return function DocParagraphBackgroundColorSwatchIcon(props: IIconProps) {
        const themeService = useDependency(ThemeService);
        const color = useObservable(
            () => themeService.currentTheme$.pipe(map(() => getHighlightBackgroundColor(themeService, index))),
            getHighlightBackgroundColor(themeService, index),
            false,
            [index, themeService]
        );

        return <ShapeBackgroundColorDoubleIcon {...props} extend={{ colorChannel1: color }} aria-hidden="true" />;
    };
}

export const DocParagraphTextColorSwatchIcon0 = createTextColorSwatchIcon('#FE4B4B');
export const DocParagraphTextColorSwatchIcon1 = createTextColorSwatchIcon('#FF8C51');
export const DocParagraphTextColorSwatchIcon2 = createTextColorSwatchIcon('#A4DC16');
export const DocParagraphTextColorSwatchIcon3 = createTextColorSwatchIcon('#2DAEFF');
export const DocParagraphTextColorSwatchIcon4 = createTextColorSwatchIcon('#3A60F7');
export const DocParagraphTextColorSwatchIcon5 = createTextColorSwatchIcon('#9E6DE3');
export const DocParagraphTextColorSwatchIcon6 = createTextColorSwatchIcon('#F248A6');

export const DocParagraphBackgroundColorSwatchIcon0 = createBackgroundColorSwatchIcon(0);
export const DocParagraphBackgroundColorSwatchIcon1 = createBackgroundColorSwatchIcon(1);
export const DocParagraphBackgroundColorSwatchIcon2 = createBackgroundColorSwatchIcon(2);
export const DocParagraphBackgroundColorSwatchIcon3 = createBackgroundColorSwatchIcon(3);
export const DocParagraphBackgroundColorSwatchIcon4 = createBackgroundColorSwatchIcon(4);
export const DocParagraphBackgroundColorSwatchIcon5 = createBackgroundColorSwatchIcon(5);
export const DocParagraphBackgroundColorSwatchIcon6 = createBackgroundColorSwatchIcon(6);
export const DocParagraphBackgroundColorSwatchIcon7 = createBackgroundColorSwatchIcon(7);
export const DocParagraphBackgroundColorSwatchIcon8 = createBackgroundColorSwatchIcon(8);
export const DocParagraphBackgroundColorSwatchIcon9 = createBackgroundColorSwatchIcon(9);
export const DocParagraphBackgroundColorSwatchIcon10 = createBackgroundColorSwatchIcon(10);
export const DocParagraphBackgroundColorSwatchIcon11 = createBackgroundColorSwatchIcon(11);
export const DocParagraphBackgroundColorSwatchIcon12 = createBackgroundColorSwatchIcon(12);
export const DocParagraphBackgroundColorSwatchIcon13 = createBackgroundColorSwatchIcon(13);
export const DocParagraphBackgroundColorSwatchIcon14 = createBackgroundColorSwatchIcon(14);
export const DocParagraphBackgroundColorSwatchIcon15 = createBackgroundColorSwatchIcon(15);

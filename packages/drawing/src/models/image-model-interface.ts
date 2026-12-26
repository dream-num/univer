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

import type { IDrawingParam, ImageSourceType, ISrcRect, Nullable, Serializable } from '@univerjs/core';

export interface IImageLuminance {
    /** OOXML a:lum bright attribute in 1/100000 units (for example, 70000 for Word washout). */
    bright?: number;
    /** OOXML a:lum contrast attribute in 1/100000 units (for example, -70000 for Word washout). */
    contrast?: number;
}

export interface IImageData extends IDrawingParam {
    imageSourceType: ImageSourceType;
    source: string;
    /** Whole-image opacity from 0 (transparent) through 1 (opaque). Defaults to 1. */
    opacity?: number;
    /** Non-destructive brightness/contrast adjustment preserved from Office pictures (OOXML a:lum). */
    luminance?: IImageLuminance;
    /**
     * 20.1.8.55 srcRect (Source Rectangle)
     */
    srcRect?: Nullable<ISrcRect>;
    /**
     * 20.1.9.18 prstGeom (Preset geometry)
     */
    prstGeom?: Nullable<string>;

    /**
     * Adjust values for the preset geometry (e.g. corner radius for roundRect).
     * Keys are adjust handle names, values are numeric values.
     */
    adjustValues?: Nullable<Record<string, number>>;
}

export interface IDocFloatDomDataBase {
    componentKey: string;
    data?: Serializable;
    allowTransform?: boolean;
}

export interface IDocFloatDomData extends IDrawingParam, IDocFloatDomDataBase {

}

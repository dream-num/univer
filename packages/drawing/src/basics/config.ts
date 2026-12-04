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

export const DRAWING_IMAGE_WIDTH_LIMIT = 500;

export const DRAWING_IMAGE_HEIGHT_LIMIT = 500;

export const DRAWING_IMAGE_COUNT_LIMIT = 10;

let DRAWING_IMAGE_ALLOW_SIZE = 5 * 1024 * 1024;

export function setDrawingImageAllowSize(size: number): void {
    DRAWING_IMAGE_ALLOW_SIZE = size;
}

export function getDrawingImageAllowSize(): number {
    return DRAWING_IMAGE_ALLOW_SIZE;
}

export const DRAWING_IMAGE_ALLOW_IMAGE_LIST = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/bmp', 'image/webp'];

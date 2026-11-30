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

import type { Ctor } from '@univerjs/core';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import type { BaseFunction } from '../../base-function';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { asText, byteTextFunction, valueError } from '../excel-byte-text.internal';

function unicode([value]: BaseValueObject[]): BaseValueObject {
    const code = asText(value).codePointAt(0);
    if (code === undefined || (code >= 0xD800 && code <= 0xDBFF)) return valueError();
    return NumberValueObject.create(code);
}

export const ExcelUnicode: Ctor<BaseFunction> = byteTextFunction(1, 1, unicode);

export { ExcelUnicode as Unicode };

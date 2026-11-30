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
import { StringValueObject } from '../../../engine/value-object/primitive-object';
import { asText, byteTextFunction, readCount, valueError } from '../excel-byte-text.internal';

function substituteText([source, search, replacement, occurrence]: BaseValueObject[]): BaseValueObject {
    const instance = occurrence === undefined ? undefined : readCount(occurrence, NaN);
    if (occurrence?.isBoolean() || (instance !== undefined && !(instance > 0))) return valueError();
    const text = asText(source);
    const needle = asText(search);
    if (needle === '') return StringValueObject.create(text);
    const substitute = asText(replacement);
    if (instance === undefined) {
        return StringValueObject.create(text.replaceAll(needle, () => substitute));
    }
    // Excel counts overlapping occurrences when a specific occurrence is requested.
    let offset = -1;
    for (let count = 0; count < instance; count++) {
        offset = text.indexOf(needle, offset + 1);
        if (offset < 0) return StringValueObject.create(text);
    }
    return StringValueObject.create(text.slice(0, offset) + substitute + text.slice(offset + needle.length));
}

export const ExcelSubstitute: Ctor<BaseFunction> = byteTextFunction(3, 4, substituteText);

export { ExcelSubstitute as Substitute };

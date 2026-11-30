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
import type { BaseFunction } from '../../base-function';
import { BooleanValueObject } from '../../../engine/value-object/primitive-object';
import { asText, byteTextFunction } from '../excel-byte-text.internal';

export const ExcelExact: Ctor<BaseFunction> = byteTextFunction(2, 2, ([left, right]) => BooleanValueObject.create(asText(left) === asText(right)));

export { ExcelExact as Exact };

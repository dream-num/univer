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

import type { CellValueType } from '@univerjs/core';

/**
 * Minimal snapshot projection of the last successful scalar Formula result.
 *
 * This value is Host content. It intentionally excludes formula text, source bindings,
 * display text, color, timestamps, calculation hashes, and all Source ACL metadata.
 * It inherits only the Host object's persistence and read-permission boundary.
 */
export interface IFormulaLastValue {
    v: string | number | boolean | null;
    t?: CellValueType;
    /** Number format inherited from the successful result cell. */
    pattern?: string;
}

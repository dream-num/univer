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

import { generateRandomId } from '@univerjs/core';

/** Shared with consumers copying references to Tables in the same worksheet operation. */
export function getOrCreateTableCopyIdMap(
    context: Map<string, unknown> | undefined,
    unitId: string,
    sourceSubUnitId: string,
    targetSubUnitId: string,
    tableIds: readonly string[]
): ReadonlyMap<string, string> {
    const key = JSON.stringify(['sheet-table-copy', unitId, sourceSubUnitId, targetSubUnitId]);
    const existing = context?.get(key) as Map<string, string> | undefined;
    const ids = existing ?? new Map<string, string>();
    for (const id of tableIds) {
        if (!ids.has(id)) ids.set(id, generateRandomId());
    }
    context?.set(key, ids);
    return ids;
}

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

import type { ArrayValueObject } from '../../engine/value-object/array-value-object';
import type { FormulaCalculationCache } from '../../services/formula-cache.service';
import { normalizeTextForComparison } from '../../engine/utils/compare';
import { rangeCacheIdentity, worksheetComparisonIndex } from '../../engine/value-object/array-value-object';

interface IExactTextIndex {
    next: number;
    firstPositions?: Map<string, number>;
}

interface IRangeIndexes {
    horizontal?: IExactTextIndex;
    vertical?: IExactTextIndex;
}

const calculationIndexes = new WeakMap<FormulaCalculationCache, WeakMap<object, IRangeIndexes>>();

/** Only for forward, literal text. null requests a scan, undefined is a confirmed miss. */
export function findIndexedTextPosition(table: ArrayValueObject, query: string, horizontal: boolean): number | null | undefined {
    if (!table[worksheetComparisonIndex]()) {
        return null;
    }

    const cache = table.getCalculationCache();
    const identity = table[rangeCacheIdentity]();
    if (!cache || !identity) {
        return null;
    }

    let indexes = calculationIndexes.get(cache);
    if (!indexes) {
        indexes = new WeakMap();
        calculationIndexes.set(cache, indexes);
        cache.disposeWithMe(() => {
            calculationIndexes.delete(cache);
        });
    }

    let axes = indexes.get(identity);
    if (!axes) {
        axes = {};
        indexes.set(identity, axes);
    }

    const axis = horizontal ? 'horizontal' : 'vertical';
    const index = axes[axis];
    if (!index) {
        // A one-off lookup should still stop at its first match without building a map.
        axes[axis] = { next: 0 };
        return null;
    }

    const firstPositions = index.firstPositions ??= new Map<string, number>();
    const key = normalizeTextForComparison(query);
    const cached = firstPositions.get(key);
    if (cached !== undefined) {
        return cached;
    }

    // Only extend the indexed prefix as far as this lookup needs.
    const length = horizontal ? table.getColumnCount() : table.getRowCount();
    while (index.next < length) {
        const position = index.next++;
        const cell = horizontal ? table.get(0, position) : table.get(position, 0);
        if (!cell?.isString()) {
            continue;
        }
        const text = normalizeTextForComparison(String(cell.getValue()));
        if (!firstPositions.has(text)) {
            firstPositions.set(text, position);
        }
        if (text === key) {
            return position;
        }
    }
}

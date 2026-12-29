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

import { BooleanNumber, FormulaType } from '@univerjs/core';
import type { IFormulaCurrentConfigService } from '../../services/current-data.service';
import type { FormulaCalculationCache } from '../../services/formula-cache.service';
import type { BaseValueObject, IArrayValueObject } from '../value-object/base-value-object';
import {
    ArrayValueObject,
    broadcastValue,
    coversArrayPosition,
    mapCycleValues,
} from '../value-object/array-value-object';
import { NullValueObject } from '../value-object/primitive-object';

export function isExplicitDynamicArrayFormula(config: IFormulaCurrentConfigService, unitId: string, sheetId: string, row: number, column: number): boolean {
    const anchor = config.getUnitData()[unitId]?.[sheetId]?.cellData.getValue(row, column);
    return anchor?.ft === FormulaType.ARRAY && anchor.fd === BooleanNumber.TRUE;
}

export function getFixedArrayResultRange(config: IFormulaCurrentConfigService, unitId: string, sheetId: string, row: number, column: number) {
    const range = config.getArrayFormulaRange()[unitId]?.[sheetId]?.[row]?.[column];
    if (!range) {
        return;
    }
    const anchor = config.getUnitData()[unitId]?.[sheetId]?.cellData.getValue(row, column);
    return anchor?.ft === FormulaType.ARRAY && anchor.fd === BooleanNumber.FALSE ? range : undefined;
}

export function getCycleExpansionCache(args: BaseValueObject[]) {
    // Include the leading array so a fresh result can inherit its probe.
    for (let i = 0; i < args.length; i++) {
        const value = args[i];
        if (value instanceof ArrayValueObject) {
            const cache = value.getCalculationCache();
            if (cache?.probingArrayReads) {
                return cache;
            }
        }
    }
}

// Selecting rows or columns of a direct reference consumes the selected
// range. Computed matrices carry reads separately for each output position.
export function getCycleProjectionCache(value: BaseValueObject) {
    if (value instanceof ArrayValueObject) {
        const cache = value.getCalculationCache();
        if (cache?.deferCycleSlices && cache.pendingRangeReads && !cache.pendingRangeReads.has(value)) {
            return cache;
        }
    }
}

// A scalar argument can drive the element-wise map while the pending read is
// in another argument. Scope the association to this synchronous call only.
// Never mutate scalar values, which can be shared by unrelated calculations.
let expansion: { args: BaseValueObject[]; cache: FormulaCalculationCache } | undefined;

export function withCycleArrayExpansion<T>(cache: FormulaCalculationCache, args: BaseValueObject[], calculate: () => T, deferSlices = false): T {
    const previous = expansion;
    const previousSlices = cache.deferCycleSlices;
    cache.deferCycleSlices = deferSlices;
    expansion = { args, cache };
    try {
        return calculate();
    } finally {
        expansion = previous;
        cache.deferCycleSlices = previousSlices;
    }
}

export function expandArrayValueObject(rowCount: number, columnCount: number, valueObject: BaseValueObject, defaultValue?: BaseValueObject) {
    const valueRowCount = valueObject.isArray() ? (valueObject as ArrayValueObject).getRowCount() : 1;
    const valueColumnCount = valueObject.isArray() ? (valueObject as ArrayValueObject).getColumnCount() : 1;

    if (valueObject.isArray()) {
        const array = valueObject as ArrayValueObject;
        const cache = array.getCalculationCache();
        if (cache?.probingArrayReads) {
            const values = mapCycleValues(cache, rowCount, columnCount, (r, c) => {
                if (!coversArrayPosition(array, r, c)) {
                    return defaultValue ?? NullValueObject.create();
                }
                return broadcastValue(array, r, c) as BaseValueObject;
            });
            return createNewArray(values, rowCount, columnCount).withCalculationCache(cache);
        }
    }

    const result: BaseValueObject[][] = [];

    for (let r = 0; r < rowCount; r++) {
        const row = [];

        for (let c = 0; c < columnCount; c++) {
            if (valueRowCount === 1 && valueColumnCount === 1) {
                const value = valueObject.isArray() ? (valueObject as ArrayValueObject).get(0, 0) as BaseValueObject : valueObject;
                row.push(value);
                continue;
            }

            if (valueRowCount === 1 && c < valueColumnCount) {
                const value = (valueObject as ArrayValueObject).get(0, c) as BaseValueObject;
                row.push(value);
                continue;
            }

            if (valueColumnCount === 1 && r < valueRowCount) {
                const value = (valueObject as ArrayValueObject).get(r, 0) as BaseValueObject;
                row.push(value);
                continue;
            }

            if (r >= valueRowCount || c >= valueColumnCount) {
                row.push(defaultValue ?? NullValueObject.create());
                continue;
            }

            const value = (valueObject as ArrayValueObject).get(r, c) as BaseValueObject;
            row.push(value);
        }

        result.push(row);
    }

    const expanded = createNewArray(result, rowCount, columnCount);
    if (expansion?.args.includes(valueObject)) {
        expanded.withCalculationCache(expansion.cache);
    }
    return expanded;
}

export function createNewArray(
    result: BaseValueObject[][],
    rowCount: number,
    columnCount: number,
    unitId = '',
    sheetId = ''
) {
    const arrayValueObjectData: IArrayValueObject = {
        calculateValueList: result,
        rowCount,
        columnCount,
        unitId,
        sheetId,
        row: -1,
        column: -1,
    };

    return ArrayValueObject.create(arrayValueObjectData);
}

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

import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { getCycleProjectionCache } from '../../../engine/utils/array-object';
import { ArrayValueObject, mapCycleValues } from '../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NullValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';

export class Chooserows extends BaseFunction {
    override minParams = 2;

    override maxParams = 255;

    override calculate(array: BaseValueObject, ...variants: BaseValueObject[]) {
        if (array.isError()) {
            return array;
        }

        const arrayRowCount = array.isArray() ? (array as ArrayValueObject).getRowCount() : 1;

        const arrayColumnCount = array.isArray() ? (array as ArrayValueObject).getColumnCount() : 1;
        const cache = getCycleProjectionCache(array);
        const positions: number[] | undefined = cache ? [] : undefined;
        const result: BaseValueObject[][] = [];

        const indexes = variants.flatMap((variant) => variant.isArray() ? (variant as ArrayValueObject).getArrayValue().flat() : [variant]);
        for (let i = 0; i < indexes.length; i++) {
            let variantObject = indexes[i] ?? NullValueObject.create();

            if (variantObject.isString()) {
                variantObject = variantObject.convertToNumberObjectValue();
            }

            if (variantObject.isError()) {
                return variantObject;
            }

            const variantValue = Math.trunc(+variantObject.getValue());

            if (variantValue === 0 || Math.abs(variantValue) > arrayRowCount) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }

            const sourceRow = variantValue < 0 ? arrayRowCount + variantValue : variantValue - 1;
            if (positions) {
                positions.push(sourceRow);
                continue;
            }
            const selected: BaseValueObject[] = [];
            for (let c = 0; c < arrayColumnCount; c++) {
                selected.push(array.isArray() ? (array as ArrayValueObject).get(sourceRow, c) ?? NullValueObject.create() : array);
            }
            result.push(selected);
        }

        const values = cache && positions
            ? mapCycleValues(cache, positions.length, arrayColumnCount, (r, c) => (array as ArrayValueObject).get(positions[r], c) ?? NullValueObject.create())
            : result;
        return ArrayValueObject.create({
            calculateValueList: values,
            rowCount: values.length,
            columnCount: values[0].length || 0,
            unitId: this.unitId as string,
            sheetId: this.subUnitId as string,
            row: this.row,
            column: this.column,
        });
    }
}

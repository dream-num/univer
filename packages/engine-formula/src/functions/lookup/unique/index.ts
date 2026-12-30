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
import { expandArrayValueObject } from '../../../engine/utils/array-object';
import { normalizeTextForComparison } from '../../../engine/utils/compare';
import { ArrayValueObject, mapCycleValues, worksheetComparisonIndex } from '../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BooleanValueObject, NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';

export class Unique extends BaseFunction {
    override minParams = 1;

    override maxParams = 3;

    override calculate(array: BaseValueObject, byCol?: BaseValueObject, exactlyOnce?: BaseValueObject) {
        const _byCol = byCol ?? BooleanValueObject.create(false);
        const _exactlyOnce = exactlyOnce ?? BooleanValueObject.create(false);

        const arrayRowCount = array.isArray() ? (array as ArrayValueObject).getRowCount() : 1;
        const arrayColumnCount = array.isArray() ? (array as ArrayValueObject).getColumnCount() : 1;

        const maxRowLength = Math.max(
            _byCol.isArray() ? (_byCol as ArrayValueObject).getRowCount() : 1,
            _exactlyOnce.isArray() ? (_exactlyOnce as ArrayValueObject).getRowCount() : 1
        );

        const maxColumnLength = Math.max(
            _byCol.isArray() ? (_byCol as ArrayValueObject).getColumnCount() : 1,
            _exactlyOnce.isArray() ? (_exactlyOnce as ArrayValueObject).getColumnCount() : 1
        );

        const byColArray = expandArrayValueObject(maxRowLength, maxColumnLength, _byCol, ErrorValueObject.create(ErrorType.NA));
        const exactlyOnceArray = expandArrayValueObject(maxRowLength, maxColumnLength, _exactlyOnce, ErrorValueObject.create(ErrorType.NA));

        const resultArray = byColArray.map((byColObject, rowIndex, columnIndex) => {
            let _byColObject = byColObject;
            let exactlyOnceObject = exactlyOnceArray.get(rowIndex, columnIndex) as BaseValueObject;

            if (array.isError()) {
                return array;
            }

            if (_byColObject.isString()) {
                _byColObject = _byColObject.convertToNumberObjectValue();
            }

            if (_byColObject.isError()) {
                return _byColObject;
            }

            if (exactlyOnceObject.isString()) {
                exactlyOnceObject = exactlyOnceObject.convertToNumberObjectValue();
            }

            if (exactlyOnceObject.isError()) {
                return exactlyOnceObject;
            }

            const byColValue = +_byColObject.getValue();
            const exactlyOnceValue = +exactlyOnceObject.getValue();

            let result: BaseValueObject;

            if ((!byColValue && arrayRowCount === 1) || (byColValue && arrayColumnCount === 1)) {
                result = array;
            } else {
                result = this._getResult(array, byColValue, exactlyOnceValue);
            }

            if ((maxRowLength > 1 || maxColumnLength > 1) && result?.isArray()) {
                return (result as ArrayValueObject).get(0, 0) as BaseValueObject;
            }

            return result;
        });

        if (maxRowLength === 1 && maxColumnLength === 1) {
            return (resultArray as ArrayValueObject).get(0, 0) as BaseValueObject;
        }

        return resultArray;
    }

    private _getResult(array: BaseValueObject, byColValue: number, exactlyOnceValue: number) {
        const source = array as ArrayValueObject;
        const byColumn = !!byColValue;
        const length = byColumn ? source.getColumnCount() : source.getRowCount();
        const fields = byColumn ? source.getRowCount() : source.getColumnCount();
        const indices = new Array<number>(length);
        for (let i = 0; i < length; i++) {
            indices[i] = i;
        }
        let duplicates = [indices];
        for (let field = 0; field < fields && duplicates.length; field++) {
            const next: number[][] = [];
            for (const group of duplicates) {
                const first = new Map<string | number | boolean | null, number | number[]>();
                for (const index of group) {
                    const cell = byColumn ? source.get(field, index) : source.get(index, field);
                    let key = cell?.getValue() ?? null;
                    if (cell?.isNull()) {
                        key = null;
                    } else if (cell?.isString()) {
                        key = normalizeTextForComparison(String(key));
                    }
                    const match = first.get(key);
                    if (match === undefined) {
                        first.set(key, index);
                    } else if (typeof match === 'number') {
                        const matches = [match, index];
                        first.set(key, matches);
                        next.push(matches);
                    } else {
                        match.push(index);
                    }
                }
            }
            duplicates = next;
        }
        let kept = indices;
        if (duplicates.length) {
            const excluded = new Uint8Array(length);
            for (const group of duplicates) {
                for (let i = exactlyOnceValue ? 0 : 1; i < group.length; i++) {
                    excluded[group[i]] = 1;
                }
            }
            kept = indices.filter((i) => !excluded[i]);
        }
        if (!kept.length) {
            return ErrorValueObject.create(ErrorType.CALC);
        }

        // Bound the cost of isolating a writable result by the number of discarded cells.
        const detached = kept.length <= length - kept.length && source[worksheetComparisonIndex]()
            ? this._copyNumbers(source, kept, byColumn)
            : undefined;
        const values = detached ?? this._selectSharedValues(source, kept, byColumn);
        return ArrayValueObject.create({
            calculateValueList: values,
            rowCount: byColumn ? fields : kept.length,
            columnCount: byColumn ? kept.length : fields,
            unitId: this.unitId as string,
            sheetId: this.subUnitId as string,
            row: this.row,
            column: this.column,
        });
    }

    private _selectSharedValues(source: ArrayValueObject, kept: number[], byColumn: boolean) {
        // Rows or mutable cells escape into the result, so worksheet indexes must be invalidated.
        const values = source.getArrayValue();
        if (byColumn) {
            const cache = source.getCalculationCache();
            if (cache?.probingArrayReads) {
                return mapCycleValues(cache, source.getRowCount(), kept.length, (r, c) => source.get(r, kept[c]));
            }
            return Array.from({ length: source.getRowCount() }, (_, r) => kept.map((c) => source.get(r, c)));
        }
        return kept.length === source.getRowCount() ? values : kept.map((row) => values[row] ?? []);
    }

    private _copyNumbers(source: ArrayValueObject, kept: number[], byColumn: boolean) {
        const height = byColumn ? source.getRowCount() : kept.length;
        const width = byColumn ? kept.length : source.getColumnCount();
        const result: NumberValueObject[][] = [];
        for (let r = 0; r < height; r++) {
            const row: NumberValueObject[] = [];
            for (let c = 0; c < width; c++) {
                const cell = source.get(byColumn ? r : kept[r], byColumn ? kept[c] : c);
                if (!cell || Object.getPrototypeOf(cell) !== NumberValueObject.prototype || cell.getCustomData() != null) {
                    return;
                }
                const copy = new NumberValueObject(Number(cell.getValue()), cell.getDateSystem());
                copy.setPattern(cell.getPattern());
                row.push(copy);
            }
            result.push(row);
        }
        return result;
    }
}

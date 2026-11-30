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

import type { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { cancelsToZero } from '../../../basics/math';
import { BaseFunction } from '../../base-function';
import { coerceNumber, numberResult } from '../excel-powers.internal';

export class ExcelSum extends BaseFunction {
    override minParams = 1;

    override maxParams = 255;

    override lazyIfReferenceArrayArgumentIndexes = Array.from({ length: this.maxParams }, (_, index) => index);

    protected _legacyImplicitDerivedArray(variant: BaseValueObject): BaseValueObject {
        if (!variant.isArray()) {
            return variant;
        }

        const array = variant as ArrayValueObject;
        if (array.usesInvertedIndexCache() || !array.usesLegacyImplicitForAggregate()) {
            return variant;
        }

        const startRow = array.getCurrentRow();
        const startColumn = array.getCurrentColumn();
        if (startRow < 0 || startColumn < 0) {
            return variant;
        }

        const rowCount = array.getRowCount();
        const columnCount = array.getColumnCount();
        let rowIndex = -1;
        let columnIndex = -1;
        if (rowCount === 1) {
            rowIndex = 0;
            columnIndex = this.column - startColumn;
        } else if (columnCount === 1) {
            rowIndex = this.row - startRow;
            columnIndex = 0;
        } else {
            rowIndex = this.row - startRow;
            columnIndex = this.column - startColumn;
        }

        if (rowIndex < 0 || rowIndex >= rowCount || columnIndex < 0 || columnIndex >= columnCount) {
            return variant;
        }

        return array.get(rowIndex, columnIndex) as BaseValueObject || variant;
    }

    override calculate(...variants: BaseValueObject[]): BaseValueObject {
        let previousTotal = 0;
        let last = 0;
        const add = (value: number) => {
            previousTotal += last;
            last = value;
        };
        for (const variant of variants) {
            const input = this._legacyImplicitDerivedArray(variant);
            if (input.isArray()) {
                let error: BaseValueObject | undefined;
                (input as ArrayValueObject).iterator((value) => {
                    if (value?.isError()) {
                        error = value;
                        return false;
                    }
                    if (value?.isNumber()) add(Number(value.getValue()));
                    return true;
                });
                if (error) return error;
            } else {
                const value = coerceNumber(input);
                if (value.isError()) return value;
                add(Number(value.getValue()));
            }
        }
        const result = previousTotal + last;
        return numberResult(cancelsToZero(previousTotal, last, result, false) ? 0 : result);
    }
}

export { ExcelSum as Sum };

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
import { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';

export class Wrapcols extends BaseFunction {
    override minParams = 2;

    override maxParams = 3;

    override calculate(vector: BaseValueObject, wrapCount: BaseValueObject, padWith?: BaseValueObject): BaseValueObject {
        let _padWith = padWith ?? ErrorValueObject.create(ErrorType.NA);

        if (_padWith.isNull()) {
            _padWith = ErrorValueObject.create(ErrorType.NA);
        }

        const vectorRowCount = vector.isArray() ? (vector as ArrayValueObject).getRowCount() : 1;
        const vectorColumnCount = vector.isArray() ? (vector as ArrayValueObject).getColumnCount() : 1;

        const vectorLength = Math.max(vectorRowCount, vectorColumnCount);
        const read = (index: number) => {
            const cell = vector.isArray()
                ? (vector as ArrayValueObject).get(vectorRowCount === 1 ? 0 : index, vectorRowCount === 1 ? index : 0)
                : vector;
            return cell == null || cell.isNull() ? NumberValueObject.create(0) : cell;
        };

        const maxRowLength = Math.max(
            wrapCount.isArray() ? (wrapCount as ArrayValueObject).getRowCount() : 1,
            _padWith.isArray() ? (_padWith as ArrayValueObject).getRowCount() : 1
        );

        const maxColumnLength = Math.max(
            wrapCount.isArray() ? (wrapCount as ArrayValueObject).getColumnCount() : 1,
            _padWith.isArray() ? (_padWith as ArrayValueObject).getColumnCount() : 1
        );

        const wrapCountArray = expandArrayValueObject(maxRowLength, maxColumnLength, wrapCount, ErrorValueObject.create(ErrorType.NA));
        const padWithArray = expandArrayValueObject(maxRowLength, maxColumnLength, _padWith, ErrorValueObject.create(ErrorType.NA));

        const resultArray = wrapCountArray.mapValue((wrapCountObject, rowIndex, columnIndex) => {
            const padWithObject = padWithArray.get(rowIndex, columnIndex) as BaseValueObject;

            if (vector.isError()) {
                return vector;
            }

            if (vector.isNull()) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }

            if (wrapCountObject.isError()) {
                return wrapCountObject;
            }

            const wrapCountValue = Math.trunc(+wrapCountObject.getValue());

            if (
                (vectorRowCount > 1 && vectorColumnCount > 1) ||
                Number.isNaN(wrapCountValue)
            ) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }

            if (wrapCountValue < 1) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            if (maxRowLength > 1 || maxColumnLength > 1 || vectorLength === 1) {
                return read(0);
            }

            const result = this._getWrapArray(vectorLength, read, wrapCountValue, padWithObject);
            return ArrayValueObject.create({
                calculateValueList: result,
                rowCount: result.length,
                columnCount: result[0].length,
                unitId: this.unitId as string,
                sheetId: this.subUnitId as string,
                row: this.row,
                column: this.column,
            });
        });

        if (maxRowLength === 1 && maxColumnLength === 1) {
            return (resultArray as ArrayValueObject).get(0, 0) as BaseValueObject;
        }

        return resultArray;
    }

    private _getWrapArray(length: number, read: (index: number) => BaseValueObject, wrapCount: number, padWith: BaseValueObject): BaseValueObject[][] {
        const columns = Math.ceil(length / wrapCount);

        const _wrapCount = columns > 1 ? wrapCount : length;

        const result: BaseValueObject[][] = [];

        for (let c = 0; c < columns; c++) {
            for (let r = 0; r < _wrapCount; r++) {
                if (!result[r]) {
                    result[r] = [];
                }

                const index = c * _wrapCount + r;

                if (index < length) {
                    result[r].push(read(index));
                } else {
                    result[r].push(padWith);
                }
            }
        }

        return result;
    }
}

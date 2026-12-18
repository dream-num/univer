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

import type { BaseReferenceObject, FunctionVariantType } from '../../../engine/reference-object/base-reference-object';
import type { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { MultiAreaReferenceObject } from '../../../engine/reference-object/multi-area-reference-object';
import { createNewArray } from '../../../engine/utils/array-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BooleanValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';

export class Isformula extends BaseFunction {
    override minParams = 1;

    override maxParams = 1;

    override needsReferenceObject = true;

    override lazyIfReferenceArrayArgumentIndexes = [0];

    override calculate(reference: FunctionVariantType): BaseValueObject {
        if (reference.isError()) {
            return reference as ErrorValueObject;
        }

        if (!reference.isReferenceObject()) {
            return ErrorValueObject.create(ErrorType.NA);
        }

        const ref = reference as BaseReferenceObject;
        const cellDataMatrix = ref.getCurrentActiveSheetData()?.cellData.getMatrix();
        const { startRow, startColumn, endRow, endColumn } = ref.getRangePosition();

        // A single-cell ISFORMULA needs the formula metadata even if its
        // result is still pending. Reading that value would create a false cycle.
        if (ref.getCalculationCache()?.probingArrayReads && startRow === endRow && startColumn === endColumn && !ref.isMultiArea()) {
            const cell = cellDataMatrix?.[startRow]?.[startColumn];
            return BooleanValueObject.create(Boolean(cell?.f || cell?.si));
        }

        const _reference = ref.toArrayValueObject();

        const resultArray = _reference.mapValue((valueObject, rowIndex, columnIndex) => {
            const cellData = cellDataMatrix?.[startRow + rowIndex]?.[startColumn + columnIndex];

            if (cellData?.f || cellData?.si) {
                return BooleanValueObject.create(true);
            }

            return BooleanValueObject.create(false);
        });

        if (_reference.getRowCount() === 1 && _reference.getColumnCount() === 1) {
            return (resultArray as ArrayValueObject).get(0, 0) as BaseValueObject;
        }

        return resultArray;
    }
}

export class ExcelIsformula extends Isformula {
    override implicitIntersectionReferenceArguments = [0];

    override calculate(value: FunctionVariantType): BaseValueObject {
        if (value instanceof MultiAreaReferenceObject && value.isArrayOfReferences()) {
            const cells = value.getAreas().map((row) => row.map((cell) => this.calculate(cell)));
            return createNewArray(cells, value.getRowCount(), value.getColumnCount());
        }
        if (value.isReferenceObject() || value.isError()) return super.calculate(value);
        const valueError = ErrorValueObject.create(ErrorType.VALUE);
        return value.isArray() ? (value as ArrayValueObject).mapValue((item) => item.isError() ? item : valueError) : valueError;
    }
}

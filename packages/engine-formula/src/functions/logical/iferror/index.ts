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

import type { Nullable } from '@univerjs/core';
import type { BaseReferenceObject, FunctionVariantType } from '../../../engine/reference-object/base-reference-object';
import type { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { MultiAreaReferenceObject } from '../../../engine/reference-object/multi-area-reference-object';
import { expandArrayValueObject } from '../../../engine/utils/array-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';

export class Iferror extends BaseFunction {
    override minParams = 2;

    override maxParams = 2;

    override needsReferenceObject = true;

    override calculate(value: FunctionVariantType, valueIfError: FunctionVariantType) {
        value = this._toValueObject(value);
        valueIfError = this._toValueObject(valueIfError);

        if (!value.isArray()) {
            if (value.isError()) {
                return valueIfError;
            }

            // Excel returns 0 for a blank reference, not an empty value
            return value.isNull() ? NumberValueObject.create(0) : value;
        }

        // get max row length
        const maxRowLength = Math.max(
            value.isArray() ? (value as ArrayValueObject).getRowCount() : 1,
            valueIfError.isArray() ? (valueIfError as ArrayValueObject).getRowCount() : 1
        );

        // get max column length
        const maxColumnLength = Math.max(
            value.isArray() ? (value as ArrayValueObject).getColumnCount() : 1,
            valueIfError.isArray() ? (valueIfError as ArrayValueObject).getColumnCount() : 1
        );

        const valueArray = expandArrayValueObject(maxRowLength, maxColumnLength, value, ErrorValueObject.create(ErrorType.NA));
        const valueIfErrorArray = expandArrayValueObject(maxRowLength, maxColumnLength, valueIfError, ErrorValueObject.create(ErrorType.NA));

        const select = (value: Nullable<BaseValueObject>, r: number, c: number) => {
            const result = value?.isError() ? valueIfErrorArray.get(r, c) : value;
            return result == null || result.isNull() ? NumberValueObject.create(0) : result;
        };
        const cache = valueArray.getCalculationCache() ?? valueIfErrorArray.getCalculationCache();
        if (cache?.probingArrayReads) {
            return valueArray.withCalculationCache(cache).mapValue(select);
        }
        valueArray.iterator((cell, r, c) => {
            valueArray.set(r, c, select(cell, r, c));
        });

        return valueArray;
    }

    private _toValueObject(value: FunctionVariantType): BaseValueObject {
        if (value instanceof MultiAreaReferenceObject && value.isArrayOfReferences()) {
            return value.toReferenceErrorGrid();
        }
        if (!value.isReferenceObject()) {
            return value as BaseValueObject;
        }

        const reference = value as BaseReferenceObject;

        if (reference.getRowCount() === 1 && reference.getColumnCount() === 1) {
            return reference.getCellByPosition();
        }

        return reference.toArrayValueObject();
    }
}

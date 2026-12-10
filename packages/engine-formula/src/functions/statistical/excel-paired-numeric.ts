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

import type { Ctor } from '@univerjs/core';
import type { BaseReferenceObject, FunctionVariantType } from '../../engine/reference-object/base-reference-object';
import type { ArrayValueObject } from '../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { ErrorType } from '../../basics/error-type';
import { chisquareSurvival } from '../../basics/statistical';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';

function numericPairArgument(value: FunctionVariantType): BaseValueObject {
    if (!value.isReferenceObject()) return value as BaseValueObject;
    const array = (value as BaseReferenceObject).toArrayValueObject();
    return array.getRowCount() === 1 && array.getColumnCount() === 1 ? array.getFirstCell() : array;
}

export function pairedAggregate(operation?: (left: number, right: number) => number): Ctor<BaseFunction> {
    return class ExcelPairedAggregate extends BaseFunction {
        override minParams = 2;

        override maxParams = 2;

        override needsReferenceObject = true;

        override calculate(leftArgument: FunctionVariantType, rightArgument: FunctionVariantType): BaseValueObject {
            const left = numericPairArgument(leftArgument);
            const right = numericPairArgument(rightArgument);
            if (left.isError()) return left;
            if (right.isError()) return right;
            if (left.isNull() || right.isNull()) return ErrorValueObject.create(ErrorType.VALUE);

            const leftArray = left.isArray() ? left as ArrayValueObject : undefined;
            const rightArray = right.isArray() ? right as ArrayValueObject : undefined;
            const rows = leftArray?.getRowCount() ?? 1;
            const columns = leftArray?.getColumnCount() ?? 1;
            const rightColumns = rightArray?.getColumnCount() ?? 1;
            const count = rows * columns;
            if (count !== (rightArray?.getRowCount() ?? 1) * rightColumns) {
                return ErrorValueObject.create(ErrorType.NA);
            }

            let rightError: BaseValueObject | undefined;
            let hasNumbers = false;
            let total = 0;
            let zeroExpected = false;
            let negativeExpected = false;
            for (let index = 0; index < count; index++) {
                const x = leftArray ? leftArray.get(Math.floor(index / columns), index % columns) : left;
                const y = rightArray ? rightArray.get(Math.floor(index / rightColumns), index % rightColumns) : right;
                if (x?.isError()) return x;
                if (y?.isError()) rightError ??= y;
                if (!x?.isNumber() || !y?.isNumber()) continue;
                hasNumbers = true;
                const actual = Number(x.getValue());
                const expected = Number(y.getValue());
                if (operation) {
                    total += operation(actual, expected);
                } else if (expected > 0) {
                    total += (actual - expected) ** 2 / expected;
                } else if (expected === 0) {
                    zeroExpected = true;
                } else {
                    negativeExpected = true;
                }
            }
            if (rightError) return rightError;
            if (!operation && count <= 1) return ErrorValueObject.create(ErrorType.NA);
            if (!hasNumbers || zeroExpected) return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
            if (negativeExpected || !Number.isFinite(total)) return ErrorValueObject.create(ErrorType.NUM);
            if (operation) return NumberValueObject.create(total);
            const degrees = Math.max(rows - 1, 1) * Math.max(columns - 1, 1);
            return NumberValueObject.create(chisquareSurvival(total, degrees));
        }
    };
}

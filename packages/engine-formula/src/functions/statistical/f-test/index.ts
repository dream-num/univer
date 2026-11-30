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
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BaseFunction } from '../../base-function';
import { MIN_NORMAL, probability, result } from '../excel-f-distribution.internal';

function sample(input: BaseValueObject): number[] | ErrorValueObject {
    if (!input.isArray()) {
        if (input.isError()) return input as ErrorValueObject;
        return input.isNull() ? ErrorValueObject.create(ErrorType.VALUE) : [];
    }
    const array = input as ArrayValueObject;
    const values: number[] = [];
    let error: ErrorValueObject | undefined;
    array.iterator((cell) => {
        if (cell?.isError()) {
            error = cell as ErrorValueObject;
            return false;
        }
        if (cell?.isNumber()) values.push(Number(cell.getValue()));
        return true;
    });
    if (array.getRowCount() === 1 && array.getColumnCount() === 1 && array.getFirstCell().isNull()) {
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    return error ?? values;
}

function sampleVariance(values: number[]): number {
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    let squares = 0;
    for (const value of values) {
        const difference = value - mean;
        const square = difference * difference;
        if (square >= MIN_NORMAL) squares += square;
    }
    return squares / (values.length - 1);
}

export class ExcelFTest extends BaseFunction {
    override minParams = 2;

    override maxParams = 2;

    override calculate(first: BaseValueObject, second: BaseValueObject): BaseValueObject {
        const left = sample(first);
        if (left instanceof ErrorValueObject) return left;
        const right = sample(second);
        if (right instanceof ErrorValueObject) return right;
        if (left.length < 2 || right.length < 2) return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
        const leftVariance = sampleVariance(left);
        const rightVariance = sampleVariance(right);
        if (!Number.isFinite(leftVariance) || !Number.isFinite(rightVariance)) return ErrorValueObject.create(ErrorType.NUM);
        if (leftVariance < MIN_NORMAL || rightVariance < MIN_NORMAL) return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);

        const larger = leftVariance >= rightVariance;
        const ratio = larger ? leftVariance / rightVariance : rightVariance / leftVariance;
        const a = ((larger ? left.length : right.length) - 1) / 2;
        const b = ((larger ? right.length : left.length) - 1) / 2;
        if (!Number.isFinite(ratio * (2 * a))) return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
        const tail = probability(ratio, a, b, true);
        return result(2 * (tail <= 0.5 ? tail : probability(ratio, a, b, false)));
    }
}

export { ExcelFTest as FTest };

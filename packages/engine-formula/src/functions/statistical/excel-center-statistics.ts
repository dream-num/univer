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
import type { ArrayValueObject } from '../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { ErrorType } from '../../basics/error-type';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';

const MIN_NORMAL = 2 ** -1022;

export function numberResult(value: number): BaseValueObject {
    return Number.isFinite(value) ? NumberValueObject.create(value + 0) : ErrorValueObject.create(ErrorType.NUM);
}

export function scalarNumber(value: BaseValueObject): BaseValueObject {
    return value.isNumber() || value.isError() ? value : value.convertToNumberObjectValue();
}

export function visitNumbers(args: BaseValueObject[], record: (value: number) => void): ErrorValueObject | undefined {
    // Direct arguments are validated before any referenced or array cells.
    for (const [index, argument] of args.entries()) {
        if (argument.isArray()) continue;
        const number = scalarNumber(argument);
        if (number.isError()) return number as ErrorValueObject;
        args[index] = number;
    }
    for (const argument of args) {
        if (!argument.isArray()) {
            record(Number(argument.getValue()));
            continue;
        }
        let error: ErrorValueObject | undefined;
        (argument as ArrayValueObject).iterator((cell) => {
            if (cell?.isError()) {
                error = cell as ErrorValueObject;
                return false;
            }
            if (cell?.isNumber()) record(Number(cell.getValue()));
        });
        if (error) return error;
    }
}

export function positiveMean(harmonic: boolean): Ctor<BaseFunction> {
    return class ExcelPositiveMean extends BaseFunction {
        override minParams = 1;
        override maxParams = 255;
        override lazyIfReferenceArrayArgumentIndexes = Array.from({ length: this.maxParams }, (_, index) => index);

        override calculate(...args: BaseValueObject[]): BaseValueObject {
            let sum = 0;
            let correction = 0;
            let count = 0;
            let first = 0;
            let identical = true;
            let nonPositive = false;
            const error = visitNumbers(args, (number) => {
                if (count === 0) first = number;
                identical &&= number === first;
                count++;
                if (number <= 0) {
                    nonPositive = true;
                } else if (harmonic) {
                    const reciprocal = 1 / number;
                    if (reciprocal >= MIN_NORMAL) sum += reciprocal;
                } else {
                    const log = Math.log(number) - correction;
                    const next = sum + log;
                    correction = (next - sum) - log;
                    sum = next;
                }
            });
            if (error) return error;
            if (nonPositive || !Number.isFinite(sum)) return ErrorValueObject.create(ErrorType.NUM);
            if (count === 0) return ErrorValueObject.create(harmonic ? ErrorType.NA : ErrorType.NUM);
            if (!harmonic) return numberResult(identical ? first : Math.exp(sum / count));
            return sum === 0 ? ErrorValueObject.create(ErrorType.DIV_BY_ZERO) : numberResult(count / sum);
        }
    };
}

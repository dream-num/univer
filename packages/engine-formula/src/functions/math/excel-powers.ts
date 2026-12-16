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
import { NullValueObject, NumberValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';

const MIN_NORMAL = 2 ** -1022;

export function normalIntermediate(value: number): number {
    return Math.abs(value) < MIN_NORMAL ? 0 : value;
}

export function numberResult(value: number): BaseValueObject {
    return Number.isFinite(value) ? NumberValueObject.create(value + 0) : ErrorValueObject.create(ErrorType.NUM);
}

export function coerceNumber(value: BaseValueObject): BaseValueObject {
    return value.isError() ? value : value.convertToNumberObjectValue();
}

export function strictNumber(value: BaseValueObject): BaseValueObject {
    if (value instanceof NullValueObject && value.isOmitted()) return ErrorValueObject.create(ErrorType.NA);
    return value.isBoolean() ? ErrorValueObject.create(ErrorType.VALUE) : coerceNumber(value);
}

function positivePower(base: number, exponent: number): number {
    if (exponent === 0.5) return Math.sqrt(base);
    if (!Number.isInteger(exponent) || exponent >= 0xFFFFFFFF) {
        return normalIntermediate(Math.exp(exponent * Math.log(base)));
    }
    let product = 1;
    let factor = base;
    for (let remaining = exponent; remaining > 0; remaining = Math.floor(remaining / 2)) {
        if (remaining % 2 === 1) product = normalIntermediate(product * factor);
        if (remaining > 1) factor = normalIntermediate(factor * factor);
    }
    return product;
}

export function powerValue(base: number, exponent: number): number | ErrorType {
    if (exponent === 0) return base === 0 ? ErrorType.NUM : 1;
    if (base === 0) return exponent < 0 ? ErrorType.DIV_BY_ZERO : 0;

    const magnitude = Math.abs(exponent);
    if (base < 0 && magnitude >= 0xFFFFFFFF) return ErrorType.NUM;
    let negative = base < 0 && magnitude % 2 !== 0;
    if (base < 0 && !Number.isInteger(magnitude)) {
        // Excel tests the reciprocal after rounding it to display precision.
        const denominator = Number((1 / magnitude).toPrecision(15));
        if (denominator >= 0x7FFFFFFF || denominator % 2 !== 1) return ErrorType.NUM;
        negative = true;
    }
    let result = positivePower(Math.abs(base), magnitude);
    if (exponent < 0) {
        if (result === 0) return ErrorType.DIV_BY_ZERO;
        result = 1 / result;
    }
    return negative ? -result : result;
}

export function numericAggregate(isProduct: boolean): Ctor<BaseFunction> {
    return class ExcelNumericAggregate extends BaseFunction {
        override minParams = 1;
        override maxParams = 255;
        override lazyIfReferenceArrayArgumentIndexes = Array.from({ length: this.maxParams }, (_, index) => index);

        override calculate(...variants: BaseValueObject[]): BaseValueObject {
            let result = isProduct ? 1 : 0;
            let found = false;
            const add = (value: number) => {
                found = true;
                result = isProduct
                    ? normalIntermediate(result * value)
                    : result + normalIntermediate(value * value);
            };
            for (const variant of variants) {
                if (variant.isArray()) {
                    let error: BaseValueObject | undefined;
                    (variant as ArrayValueObject).iterator((value) => {
                        if (value?.isError()) {
                            error = value;
                            return false;
                        }
                        if (value?.isNumber()) add(Number(value.getValue()));
                    });
                    if (error) return error;
                } else if (!variant.isNull()) {
                    const scalar = coerceNumber(variant);
                    if (scalar.isError()) return scalar;
                    add(Number(scalar.getValue()));
                }
            }
            return numberResult(found ? result : 0);
        }
    };
}

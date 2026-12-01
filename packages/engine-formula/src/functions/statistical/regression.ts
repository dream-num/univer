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

import type { BaseReferenceObject } from '../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { ErrorType } from '../../basics/error-type';
import { ArrayValueObject } from '../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject } from '../../engine/value-object/primitive-object';

export type RegressionArgument = BaseValueObject | BaseReferenceObject;

function resolveObservation(input: RegressionArgument): BaseValueObject {
    return input.isReferenceObject() ? (input as BaseReferenceObject).toArrayValueObject() : input as BaseValueObject;
}

function resolveOption(input: RegressionArgument | undefined, fallback: boolean): BaseValueObject {
    if (!input || (input instanceof NullValueObject && input.isOmitted())) {
        return BooleanValueObject.create(fallback);
    }
    let value = resolveObservation(input);
    if (value instanceof ArrayValueObject) {
        if (input.isReferenceObject() && (value.getRowCount() !== 1 || value.getColumnCount() !== 1)) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        value = value.getFirstCell();
    }
    if (value.isError()) {
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    if (value.isString()) {
        const literal = String(value.getValue()).toUpperCase();
        if (literal !== 'TRUE' && literal !== 'FALSE') {
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        return BooleanValueObject.create(literal === 'TRUE');
    }
    return BooleanValueObject.create(Boolean(value.getValue()));
}

export function calculateRegression(
    knownY: RegressionArgument,
    knownX: RegressionArgument | undefined,
    intercept: RegressionArgument | undefined,
    stats: RegressionArgument | undefined,
    calculate: (y: BaseValueObject, x: BaseValueObject | undefined, intercept: BaseValueObject, stats: BaseValueObject) => BaseValueObject
): BaseValueObject {
    // Computed values expose formula errors before coercion. Raw ranges retain
    // their shape and are validated as numeric observations by the formula.
    for (const argument of [knownY, knownX, intercept, stats]) {
        if (argument?.isError()) {
            return argument as BaseValueObject;
        }
        if (argument instanceof ArrayValueObject) {
            for (const row of argument.getArrayValue()) {
                const error = row.find((value) => value?.isError());
                if (error) {
                    return error;
                }
            }
        }
    }
    const interceptValue = resolveOption(intercept, true);
    if (interceptValue.isError()) {
        return interceptValue;
    }
    const statsValue = resolveOption(stats, false);
    if (statsValue.isError()) {
        return statsValue;
    }
    return calculate(resolveObservation(knownY), knownX && resolveObservation(knownX), interceptValue, statsValue);
}

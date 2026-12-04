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

import type { DateSystem } from '@univerjs/core';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { Complex } from '../../basics/complex';
import { ErrorType } from '../../basics/error-type';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { NullValueObject, NumberValueObject, StringValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';
import { calculateScalarArray } from '../scalar-array';

function requiredArgument(value: BaseValueObject): BaseValueObject {
    if (value instanceof NullValueObject) {
        return value.isOmitted() ? ErrorValueObject.create(ErrorType.NA) : NumberValueObject.create(0);
    }
    if (value.isBoolean()) {
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    return value;
}

export function numericArgument(value: BaseValueObject): BaseValueObject {
    const argument = requiredArgument(value);
    return argument.isString() ? argument.convertToNumberObjectValue() : argument;
}

function parseComplexPart(text: string, dateSystem: DateSystem): number | null {
    const value = StringValueObject.create(text).withDateSystem(dateSystem).convertToNumberObjectValue();
    return value.isError() ? null : Number(value.getValue());
}

export function parseComplex(value: BaseValueObject, dateSystem: DateSystem): Complex {
    const raw = value.getValue();
    return new Complex(typeof raw === 'number' ? raw : String(raw), dateSystem, parseComplexPart);
}

export function parseArgument(value: BaseValueObject, dateSystem: DateSystem): Complex | BaseValueObject {
    const argument = requiredArgument(value);
    if (argument.isError()) {
        return argument;
    }
    const result = parseComplex(argument, dateSystem);
    return result.isError() ? ErrorValueObject.create(ErrorType.NUM) : result;
}

export function binaryComplexResult(real: number, imaginary: number, suffix: string): BaseValueObject {
    const round = (value: number) => Math.abs(value) < 2 ** -1022 ? 0 : Number(value.toPrecision(15));
    const roundedReal = round(real);
    const roundedImaginary = round(imaginary);
    if (!Number.isFinite(roundedReal) || !Number.isFinite(roundedImaginary)) {
        return ErrorValueObject.create(ErrorType.NUM);
    }
    return StringValueObject.create(Complex.getComplex(roundedReal, roundedImaginary, suffix));
}

export const COMPLEX_TRIG_LIMIT = 2 ** 27;

export function complexSinCos(angle: number): [number, number] {
    // Excel's residuals at multiples of pi/2 match a quadrant constant rounded to 80 bits.
    const quadrant = Math.round(angle / (Math.PI / 2));
    const offset = Number.isSafeInteger(quadrant) ? quadrant * 2.508278806334166e-20 : 0;
    const sine = Math.sin(angle);
    const cosine = Math.cos(angle);
    const sinOffset = Math.sin(offset);
    const cosOffset = Math.cos(offset);
    return [sine * cosOffset - cosine * sinOffset, cosine * cosOffset + sine * sinOffset];
}

export function complexCotHyperbolic(angle: number): [number, number] {
    // Keep the signed exponent and the small-angle series used by IMCOT.
    const magnitude = Math.abs(angle);
    if (magnitude > 20) {
        const exponential = Math.exp(magnitude);
        return [exponential, -Math.sign(angle) * exponential];
    }
    const exponential = Math.exp(angle);
    const reciprocal = 1 / exponential;
    const squared = angle * angle;
    const cubic = -angle * squared / 3;
    return [
        magnitude > 0.0001 ? exponential + reciprocal : squared + 2 + squared * squared / 12,
        magnitude > 0.01 ? reciprocal - exponential : (-2 * angle + cubic) + cubic * squared / 20,
    ];
}

export function polarResult(magnitude: number, angle: number, suffix: string): BaseValueObject {
    if (!Number.isFinite(magnitude) || !Number.isFinite(angle) || Math.abs(angle) >= COMPLEX_TRIG_LIMIT) {
        return ErrorValueObject.create(ErrorType.NUM);
    }
    const [sine, cosine] = complexSinCos(angle);
    return binaryComplexResult(magnitude * cosine, magnitude * sine, suffix);
}

export abstract class ComplexScalarFunction extends BaseFunction {
    override minParams = 1;
    override maxParams = 1;
    override rejectsMultiCellReference = true;

    override calculate(...args: BaseValueObject[]): BaseValueObject {
        return calculateScalarArray(args, (values) => {
            const first = parseArgument(values[0], this.getDateSystem());
            return first instanceof Complex ? this.calculateComplex(first, values) : first;
        });
    }

    protected abstract calculateComplex(first: Complex, values: BaseValueObject[]): BaseValueObject;
}

export abstract class ComplexArgumentFunction extends BaseFunction {
    override minParams = 1;
    override maxParams = 1;
    override rejectsMultiCellReference = true;

    override calculate(...args: BaseValueObject[]): BaseValueObject {
        return calculateScalarArray(args, ([value]) => this.calculateArgument(requiredArgument(value)));
    }

    protected abstract calculateArgument(value: BaseValueObject): BaseValueObject;
}

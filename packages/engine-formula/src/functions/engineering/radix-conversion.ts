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

import type { IFunctionNames } from '../../basics/function';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import type { BaseFunction } from '../base-function';
import { ErrorType } from '../../basics/error-type';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { NullValueObject, NumberValueObject } from '../../engine/value-object/primitive-object';
import { calculateScalarArray } from '../scalar-array';

interface IRadixFunction extends BaseFunction {
    calculate(value: BaseValueObject, places?: BaseValueObject): BaseValueObject;
}

type RadixConstructor = new (name: IFunctionNames) => IRadixFunction;

function isOmitted(value: BaseValueObject): boolean {
    return value instanceof NullValueObject && value.isOmitted();
}

function convertNumber(value: BaseValueObject): BaseValueObject {
    if (value.isBoolean()) {
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    return value.isString() ? value.convertToNumberObjectValue() : value;
}

export function radixFunction(ctor: RadixConstructor, decimalInput: boolean): RadixConstructor {
    return class extends ctor {
        override rejectsMultiCellReference = true;

        override calculate(value: BaseValueObject, places?: BaseValueObject): BaseValueObject {
            return calculateScalarArray(places == null ? [value] : [value, places], ([input, width]) =>
                this._calculateScalar(input, width));
        }

        private _calculateScalar(value: BaseValueObject, places?: BaseValueObject): BaseValueObject {
            let width: BaseValueObject | undefined;
            if (places != null && !isOmitted(places)) {
                const number = convertNumber(places);
                if (number.isError()) {
                    return number;
                }
                const digits = Math.floor(Number(number.getValue()));
                if (!(digits >= 1 && digits <= 10)) {
                    return ErrorValueObject.create(ErrorType.NUM);
                }
                width = NumberValueObject.create(digits);
            }

            if (isOmitted(value)) {
                return ErrorValueObject.create(ErrorType.NA);
            }
            if (value.isNull() || (!decimalInput && value.isString() && value.getValue() === '')) {
                return super.calculate(NumberValueObject.create(0), width);
            }
            const source = decimalInput ? convertNumber(value) : value;
            return source.isError() ? source : super.calculate(source, width);
        }
    };
}

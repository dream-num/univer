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
import { studentTINV, studentTQuantile, truncateDegreesOfFreedom } from '../../../basics/statistical';
import { expandArrayValueObject } from '../../../engine/utils/array-object';
import { checkVariantsErrorIsStringToNumber } from '../../../engine/utils/check-variant-error';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';

export class TInv extends BaseFunction {
    override minParams = 2;

    override maxParams = 2;

    override calculate(
        probability: BaseValueObject,
        degFreedom: BaseValueObject
    ): BaseValueObject {
        const maxRowLength = Math.max(
            probability.isArray() ? (probability as ArrayValueObject).getRowCount() : 1,
            degFreedom.isArray() ? (degFreedom as ArrayValueObject).getRowCount() : 1
        );

        const maxColumnLength = Math.max(
            probability.isArray() ? (probability as ArrayValueObject).getColumnCount() : 1,
            degFreedom.isArray() ? (degFreedom as ArrayValueObject).getColumnCount() : 1
        );

        const probabilityArray = expandArrayValueObject(maxRowLength, maxColumnLength, probability, ErrorValueObject.create(ErrorType.NA));
        const degFreedomArray = expandArrayValueObject(maxRowLength, maxColumnLength, degFreedom, ErrorValueObject.create(ErrorType.NA));

        const resultArray = probabilityArray.mapValue((probabilityObject, rowIndex, columnIndex) => {
            const degFreedomObject = degFreedomArray.get(rowIndex, columnIndex) as BaseValueObject;

            if (probabilityObject.isError()) {
                return probabilityObject;
            }

            if (degFreedomObject.isError()) {
                return degFreedomObject;
            }

            return this._handleSingleObject(probabilityObject, degFreedomObject);
        });

        if (maxRowLength === 1 && maxColumnLength === 1) {
            return (resultArray as ArrayValueObject).get(0, 0) as BaseValueObject;
        }

        return resultArray;
    }

    private _handleSingleObject(
        probabilityObject: BaseValueObject,
        degFreedomObject: BaseValueObject
    ): BaseValueObject {
        const { isError, errorObject, variants } = checkVariantsErrorIsStringToNumber(probabilityObject, degFreedomObject);

        if (isError) {
            return errorObject as ErrorValueObject;
        }

        const [_probabilityObject, _degFreedomObject] = variants as BaseValueObject[];

        const probabilityValue = +_probabilityObject.getValue();
        const degFreedomValue = truncateDegreesOfFreedom(+_degFreedomObject.getValue());

        if (degFreedomValue < 1 || degFreedomValue > 10 ** 10) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        const probabilityError = this._probabilityError(probabilityValue, degFreedomValue);
        if (probabilityError) return ErrorValueObject.create(probabilityError);

        const result = this._quantile(probabilityValue, degFreedomValue);

        if (Number.isNaN(result) || !Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    protected _quantile(probability: number, degrees: number): number {
        return studentTINV(probability, degrees);
    }

    protected _probabilityError(probability: number, _degrees: number): ErrorType | undefined {
        return probability <= 0 || probability > 1 ? ErrorType.NUM : undefined;
    }
}

export class ExcelTInv extends TInv {
    protected override _probabilityError(probability: number, degrees: number): ErrorType | undefined {
        return probability === 0 && degrees === 1 ? ErrorType.DIV_BY_ZERO : super._probabilityError(probability, degrees);
    }

    protected override _quantile(probability: number, degrees: number): number {
        return studentTQuantile(probability, degrees);
    }
}

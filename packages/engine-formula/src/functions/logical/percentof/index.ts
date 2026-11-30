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
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { ExcelSum } from '../../math/sum';

export class ExcelPercentof extends ExcelSum {
    override minParams = 2;
    override maxParams = 2;
    override needsReferenceObject = true;

    override calculate(subset: FunctionVariantType, all: FunctionVariantType): BaseValueObject {
        if (subset.isError()) return subset as BaseValueObject;
        if (all.isError()) return all as BaseValueObject;
        const subtotal = this._aggregate(subset);
        if (subtotal.isError()) return subtotal;
        const total = this._aggregate(all);
        return total.isError() ? total : subtotal.divided(total);
    }

    private _aggregate(argument: FunctionVariantType): BaseValueObject {
        const values = argument.isReferenceObject()
            ? (argument as BaseReferenceObject).toArrayValueObject()
            : argument as BaseValueObject;
        const total = super.calculate(values);
        return total.isError() && values.isArray() ? ErrorValueObject.create(ErrorType.NUM) : total;
    }
}

export { ExcelPercentof as Percentof };

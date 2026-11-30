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
import { BooleanValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { booleanText } from '../excel-logical.internal';

export class ExcelNot extends BaseFunction {
    override minParams = 1;
    override maxParams = 1;

    override calculate(arg: BaseValueObject): BaseValueObject {
        return arg.isArray()
            ? (arg as ArrayValueObject).mapValue((cell) => this._negate(cell))
            : this._negate(arg);
    }

    private _negate(value: BaseValueObject): BaseValueObject {
        if (value.isError()) return value;
        if (value.isNull() || value.isNumber() || value.isBoolean()) return BooleanValueObject.create(!value.getValue());
        const bool = booleanText(value);
        return bool === undefined ? ErrorValueObject.create(ErrorType.VALUE) : BooleanValueObject.create(!bool);
    }
}

export { ExcelNot as Not };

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

import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BaseFunction } from '../../base-function';
import { mapFinancialScalars } from '../../financial/scalar-arguments';
import { coerceNumber, numberResult, powerValue } from '../excel-powers.internal';

export class ExcelPower extends BaseFunction {
    override minParams = 2;
    override maxParams = 2;

    override calculate(...args: BaseValueObject[]): BaseValueObject {
        return mapFinancialScalars(args, ([base, exponent]) => {
            const number = coerceNumber(base);
            if (number.isError()) return number;
            const power = coerceNumber(exponent);
            if (power.isError()) return power;
            const result = powerValue(Number(number.getValue()), Number(power.getValue()));
            return typeof result === 'number' ? numberResult(result) : ErrorValueObject.create(result);
        });
    }
}

export { ExcelPower as Power };

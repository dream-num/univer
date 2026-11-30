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
import { ErrorType } from '../../../basics/error-type';
import { calculateNpv } from '../../../basics/financial';
import { getCurrencyFormat } from '../../../engine/utils/numfmt-kit';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { numericValue, readCashflows } from '../excel-cash-flow.internal';
import { mapFinancialScalars } from '../scalar-arguments';

export class ExcelNpv extends BaseFunction {
    override minParams = 2;
    override maxParams = 255;
    override needsLocale = true;

    override calculate(rate: BaseValueObject, ...values: BaseValueObject[]): BaseValueObject {
        const amounts = readCashflows(values, true);
        return mapFinancialScalars([rate], ([rateValue], row, column) => {
            const rate = numericValue(rateValue);
            if (typeof rate !== 'number') return rate;
            if (!Array.isArray(amounts)) return amounts;
            if (rate === -1) return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
            const result = calculateNpv(rate, amounts);
            if (!Number.isFinite(result)) return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
            return NumberValueObject.create(result, row === 0 && column === 0 ? getCurrencyFormat(this.getLocale()) : undefined);
        });
    }
}

export { ExcelNpv as Npv };

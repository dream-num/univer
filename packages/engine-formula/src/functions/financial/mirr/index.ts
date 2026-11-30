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
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { numericValue, readCashflows } from '../excel-cash-flow.internal';
import { mapFinancialScalars } from '../scalar-arguments';

function calculateMirr(amounts: number[], financeRate: number, reinvestRate: number): number | ErrorValueObject {
    if (amounts.length < 2 || reinvestRate === -1) return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
    let pv = 0;
    let fv = 0;
    for (let index = 0; index < amounts.length; index++) {
        const amount = amounts[index];
        if (amount < 0) pv += amount / (1 + financeRate) ** index;
        if (amount > 0) fv += amount * (1 + reinvestRate) ** (amounts.length - index - 1);
    }
    if (pv === 0 || !Number.isFinite(pv)) return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
    const result = (-fv / pv) ** (1 / (amounts.length - 1)) - 1;
    return Number.isFinite(result) ? result : ErrorValueObject.create(ErrorType.NUM);
}

export class ExcelMirr extends BaseFunction {
    override minParams = 3;
    override maxParams = 3;

    override calculate(values: BaseValueObject, financeRate: BaseValueObject, reinvestRate: BaseValueObject): BaseValueObject {
        const amounts = readCashflows([values], false);
        return mapFinancialScalars([financeRate, reinvestRate], (rates, row, column) => {
            if (values.isError()) return values;
            const finance = numericValue(rates[0]);
            if (typeof finance !== 'number') return finance;
            const reinvest = numericValue(rates[1]);
            if (typeof reinvest !== 'number') return reinvest;
            if (!Array.isArray(amounts)) return amounts;
            if (values.isNull()) return ErrorValueObject.create(ErrorType.VALUE);
            const result = calculateMirr(amounts, finance, reinvest);
            return typeof result === 'number'
                ? NumberValueObject.create(result, row === 0 && column === 0 ? '0%' : undefined)
                : result;
        });
    }
}

export { ExcelMirr as Mirr };

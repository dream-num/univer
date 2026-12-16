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

import type { FunctionVariantType } from '../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { getFinancialNumberByObject } from '../../basics/date';
import { ErrorType } from '../../basics/error-type';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';
import { mapFinancialScalars, resolveSingleCellArgument } from './scalar-arguments';

export const MIN_NORMAL = 2 ** -1022;

export const LOG_MIN_NORMAL = Math.log(MIN_NORMAL);

export function calculatePayment(rate: number, periods: number, pv: number, fv: number, type: number): number {
    if (rate === 0) return -(pv + fv) / periods;
    const term = periods * Math.log1p(rate);
    if (term < LOG_MIN_NORMAL) return NaN;
    return -((fv * rate) / Math.expm1(term) - (pv * rate) / Math.expm1(-term)) / (1 + rate * type);
}

export abstract class ExcelCumulativePayment extends BaseFunction {
    override minParams = 6;

    override maxParams = 6;

    override needsReferenceObject = true;

    protected abstract readonly principal: boolean;

    override calculate(...input: FunctionVariantType[]): BaseValueObject {
        return mapFinancialScalars(input.map(resolveSingleCellArgument), (args) => this._calculate(args));
    }

    private _calculate(args: BaseValueObject[]): BaseValueObject {
        const values: number[] = [];
        for (const arg of args) {
            const value = getFinancialNumberByObject(arg, this.getDateSystem());
            if (typeof value !== 'number') return value;
            values.push(value);
        }
        const [rate, periods, pv, startPeriod, endPeriod, type] = values;
        if (rate <= 0 || periods <= 0 || pv <= 0 || startPeriod < 1 || endPeriod < startPeriod || endPeriod > periods || (type !== 0 && type !== 1)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const start = Math.ceil(startPeriod);
        const end = Math.floor(endPeriod);
        const firstPayment = type === 1 && start === 1;
        const count = Math.max(0, end - start + (firstPayment ? 0 : 1));
        const growth = Math.log1p(rate);
        const denominator = -Math.expm1(-periods * growth);
        const payment = -(pv * rate) / denominator / (1 + rate * type);
        // Sum the discounted principal installments as a geometric series.
        const groupedPrincipal = -pv * Math.exp((end - type - periods) * growth) * -Math.expm1(-count * growth) / denominator;
        const result = this.principal
            ? groupedPrincipal + (firstPayment ? payment : 0)
            : 1 + rate === 1 ? 0 : payment * count - groupedPrincipal;
        return Number.isFinite(result) ? NumberValueObject.create(result) : ErrorValueObject.create(ErrorType.NUM);
    }
}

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
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { numericValue, readCashflows } from '../excel-cash-flow.internal';
import { compoundQuotient } from '../excel-rate.internal';
import { mapFinancialScalars } from '../scalar-arguments';

function irrDiscount(rate: number): number {
    return -rate / (1 + rate);
}

function irrNpv(amounts: number[], discount: number): number {
    const period = 1 / (1 + discount);
    if (!Number.isFinite(period)) return NaN;
    let factor = 1;
    let total = 0;
    for (const amount of amounts) {
        total += amount / factor;
        factor *= period;
    }
    return total;
}

function irrSecant(amounts: number[], guess: number): number | undefined {
    const offset = 0.001;
    const tolerance = 1e-7;
    const fallbackTolerance = 1e-4;
    let previous = guess;
    let previousNpv = irrNpv(amounts, previous);
    let current = previous + (previousNpv < 0 ? -offset : offset);
    let currentNpv = irrNpv(amounts, current);
    // Each Excel iteration advances the secant twice.
    for (let step = 0; step < 200; step++) {
        if (!Number.isFinite(previousNpv) || !Number.isFinite(currentNpv)) return;
        if (Math.abs(currentNpv) <= tolerance && Math.abs(current - previous) <= tolerance) {
            return current - tolerance > -1 ? compoundQuotient(1, 1 + current) - 1 : undefined;
        }
        if (currentNpv === previousNpv) {
            previous += previous > current ? offset : -offset;
            previousNpv = irrNpv(amounts, previous);
            if (!Number.isFinite(previousNpv) || currentNpv === previousNpv) return;
        }
        const next = current - ((current - previous) * currentNpv) / (currentNpv - previousNpv);
        previous = current;
        previousNpv = currentNpv;
        current = next;
        currentNpv = irrNpv(amounts, current);
    }
    if (Math.abs(currentNpv) <= fallbackTolerance && Math.abs(current - previous) <= fallbackTolerance && current - fallbackTolerance > -1) {
        return compoundQuotient(1, 1 + current) - 1;
    }
}

function solveIrr(cashflows: number[], discount: number): number | undefined {
    if (!cashflows.some((value) => value > 0) || !cashflows.some((value) => value < 0)) return;
    const first = cashflows.findIndex((value) => value !== 0);
    const amounts = first === 0 ? cashflows : cashflows.slice(first);
    // Solve for the discount first to preserve the convergence near a zero rate.
    for (const guess of [discount, irrDiscount(0.1), irrDiscount(-0.09090909090909091), irrDiscount(2)]) {
        const result = irrSecant(amounts, guess);
        if (result !== undefined) return result;
    }
}

export class ExcelIrr extends BaseFunction {
    override minParams = 1;
    override maxParams = 2;
    override needsReferenceObject = true;

    override calculate(valueArg: FunctionVariantType, guessArg?: FunctionVariantType): BaseValueObject {
        if (valueArg.isError()) return valueArg as BaseValueObject;
        const values = this._resolveArgument(valueArg);
        const amounts = readCashflows([values], false);
        const guess = guessArg === undefined ? NumberValueObject.create(0.1) : this._resolveArgument(guessArg);
        return mapFinancialScalars([guess], ([value], row, column) => {
            const rate = numericValue(value);
            if (typeof rate !== 'number') return rate;
            const discount = irrDiscount(rate);
            if (!Number.isFinite(discount) || discount <= -1 || !Array.isArray(amounts)) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }
            const result = solveIrr(amounts, discount);
            return result === undefined
                ? ErrorValueObject.create(ErrorType.NUM)
                : NumberValueObject.create(result, row === 0 && column === 0 ? '0%' : undefined);
        });
    }

    private _resolveArgument(value: FunctionVariantType): BaseValueObject {
        return value.isReferenceObject() ? (value as BaseReferenceObject).toArrayValueObject() : value as BaseValueObject;
    }
}

export { ExcelIrr as Irr };

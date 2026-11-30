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

import { DateSystem } from '@univerjs/core';
import type { BaseReferenceObject, FunctionVariantType } from '../../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { couponDaysBeforeSettlement, getBondPeriod, periodLength, readBondValues } from '../excel-bonds.internal';
import { mapFinancialScalars, resolveSingleCellArgument } from '../scalar-arguments';

export class ExcelDuration extends BaseFunction {
    override minParams = 5;

    override maxParams = 6;

    override needsReferenceObject = true;

    protected readonly modified: boolean = false;

    override calculate(...input: FunctionVariantType[]): BaseValueObject {
        const lift = input.some((arg) => !arg.isReferenceObject() && (arg as BaseValueObject).isArray());
        const endpoints: [number, BaseValueObject, BaseValueObject][] = [];
        const values = input.map((arg, index) => {
            if (!arg.isReferenceObject()) return arg as BaseValueObject;
            const reference = arg as BaseReferenceObject;
            const range = reference.getRangePosition();
            if (range.startRow === range.endRow && range.startColumn === range.endColumn) {
                return resolveSingleCellArgument(arg);
            }
            if (lift) {
                endpoints.push([index, reference.getCellByPosition(range.startRow, range.startColumn), reference.getCellByPosition(range.endRow, range.endColumn)]);
            }
            return ErrorValueObject.create(ErrorType.VALUE);
        });
        let position = 0;
        return mapFinancialScalars(values, (args) => {
            // Legacy ATP lifting takes the shape from value arrays and uses the
            // direct range's endpoints in subsequent result cells.
            if (position > 0) {
                for (const [index, first, last] of endpoints) {
                    args[index] = position === 1 ? first : last;
                }
            }
            position++;
            return this._evaluate(args);
        });
    }

    private _evaluate(args: BaseValueObject[]): BaseValueObject {
        const dateSystem = this.getDateSystem();
        const values = readBondValues(args, 2, this.maxParams, dateSystem, true);
        if (!Array.isArray(values)) return values;
        const [settlement, maturity, couponRate, yld, suppliedFrequency, suppliedBasis = 0] = values;
        const frequency = Math.floor(suppliedFrequency);
        const basis = Math.floor(suppliedBasis);
        if (settlement >= maturity || couponRate < 0 || yld < 0 || ![1, 2, 4].includes(frequency) || basis < 0 || basis > 4) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        const period = getBondPeriod(settlement, maturity, frequency, dateSystem);
        if (dateSystem === DateSystem.Date1900 && (maturity <= 366 || period.previous <= 0)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        const days = periodLength(period, frequency, basis);
        const elapsed = couponDaysBeforeSettlement(period, settlement, basis, dateSystem);
        const offset = (days - elapsed) / days;
        const base = 1 + yld / frequency;
        const coupon = 100 * couponRate / frequency;
        let total = 0;
        let weighted = 0;
        for (let index = 0; index < period.count; index++) {
            const time = index + offset;
            const discount = base ** time;
            if (!Number.isFinite(discount)) return ErrorValueObject.create(ErrorType.NUM);
            const amount = coupon / discount;
            total += amount;
            weighted += time * amount;
            if (index === period.count - 1) {
                const redemption = 100 / discount;
                total += redemption;
                weighted += time * redemption;
            }
        }
        const duration = weighted / total / frequency;
        const result = this.modified ? duration / base : duration;
        return Number.isFinite(result) ? NumberValueObject.create(result) : ErrorValueObject.create(ErrorType.NUM);
    }
}

export { ExcelDuration as Duration };

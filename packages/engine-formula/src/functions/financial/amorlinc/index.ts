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

import { DateSystem, EXCEL_1904_OFFSET, excelSerialToDateTimeParts } from '@univerjs/core';
import type { FunctionVariantType } from '../../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import {
    getDaysInMonth,
    getFinancialDateSerialNumberByObject,
    getFinancialNumberByObject,
    isLeapYear,
} from '../../../basics/date';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { mapFinancialScalars, resolveSingleCellArgument } from '../scalar-arguments';

interface ICalendarDate {
    year: number;
    month: number;
    day: number;
}

function thirtyDayPeriodYears(start: ICalendarDate, end: ICalendarDate, basis: number): number {
    const startsAtFebruaryEnd = start.month === 2 && start.day === getDaysInMonth(start.year, 1);
    const endsAtFebruaryEnd = end.month === 2 && end.day === getDaysInMonth(end.year, 1);
    const startDay = basis === 0 && startsAtFebruaryEnd ? 30 : Math.min(start.day, 30);
    let endDay = end.day;
    if (basis === 4 || (endDay === 31 && start.day >= 30)) {
        endDay = Math.min(endDay, 30);
    } else if (startsAtFebruaryEnd && endsAtFebruaryEnd) {
        endDay = 30;
    }
    const days = (end.year - start.year) * 360 + (end.month - start.month) * 30 + endDay - startDay;
    return days === 0 ? 1 : days / 360;
}

function firstPeriodYears(purchase: number, firstEnd: number, basis: number, dateSystem: DateSystem): number {
    // Date arguments and the calendar day-count conversion each apply the workbook offset.
    const offset = dateSystem === DateSystem.Date1904 ? EXCEL_1904_OFFSET : 0;
    const zero = { year: 1900, month: 1, day: 0 };
    const start = purchase === 0 && offset === 0 ? zero : excelSerialToDateTimeParts(purchase + offset, { dateSystem: DateSystem.Date1900 });
    const end = excelSerialToDateTimeParts(firstEnd + offset, { dateSystem: DateSystem.Date1900 });
    if (!start && basis === 1) return NaN;
    if (!start || !end || purchase === firstEnd) return 1;
    if (basis === 0 || basis === 4) {
        return thirtyDayPeriodYears(start, end, basis);
    }
    const year = basis === 1 && isLeapYear(start.year) ? 366 : 365;
    const leapDay = (date: ICalendarDate) => Number(date.month === 2 && date.day === 29 && isLeapYear(date.year));
    const days = firstEnd - purchase + leapDay(start) - leapDay(end);
    return days === 0 ? 1 : days / year;
}

export class ExcelAmorlinc extends BaseFunction {
    override minParams = 6;

    override maxParams = 7;

    override needsReferenceObject = true;

    override calculate(...input: FunctionVariantType[]): BaseValueObject {
        const dateSystem = this.getDateSystem();
        const args = input.map((value, index) => {
            const scalar = resolveSingleCellArgument(value);
            if ((index === 1 || index === 2) && value.isReferenceObject() && scalar.isString()) {
                const serial = getFinancialNumberByObject(scalar, dateSystem);
                return typeof serial === 'number' ? NumberValueObject.create(serial) : serial;
            }
            return scalar;
        });
        return mapFinancialScalars(args, (values) => this._calculate(values, dateSystem));
    }

    private _calculate(args: BaseValueObject[], dateSystem: DateSystem): BaseValueObject {
        const numbers: number[] = [];
        for (let index = 0; index < args.length; index++) {
            const read = index === 1 || index === 2 ? getFinancialDateSerialNumberByObject : getFinancialNumberByObject;
            const value = read(args[index], dateSystem);
            if (typeof value !== 'number') {
                // An omitted day-count basis uses the same default as an absent one.
                if (index === 6 && args[index].isNull()) {
                    numbers.push(0);
                    continue;
                }
                return value;
            }
            numbers.push(value);
        }
        const [cost, purchase, firstEnd, salvage, period, rate, suppliedBasis = 0] = numbers;
        const basis = Math.floor(suppliedBasis);
        if (cost <= 0 || salvage < 0 || salvage > cost || rate <= 0 || period < 0 || purchase > firstEnd || ![0, 1, 3, 4].includes(basis)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        const regular = cost * rate;
        const first = regular * firstPeriodYears(purchase, firstEnd, basis, dateSystem);
        const total = cost - salvage;
        const result = period === 0
            ? Math.min(first, total)
            : Math.min(regular, Math.max(0, total - first - Math.max(0, Math.floor(period) - 1) * regular));
        return Number.isFinite(result) ? NumberValueObject.create(result) : ErrorValueObject.create(ErrorType.NUM);
    }
}

export { ExcelAmorlinc as Amorlinc };

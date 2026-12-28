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

import type { Ctor, ParseOptions } from '@univerjs/core';
import { DateSystem, EXCEL_1904_OFFSET } from '@univerjs/core';
import type { BaseReferenceObject } from '../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { countWorkingDays, isValidWeekend } from '../../basics/date';
import { ErrorType } from '../../basics/error-type';
import { ArrayValueObject } from '../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { NullValueObject, NumberValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';
import { calculateScalarArray } from '../scalar-array';
import { calendarDay, calendarNumber, scalarDateArgument } from './date-time';
import { FUNCTION_NAMES_DATE } from './function-names';

type DateArgument = BaseValueObject | BaseReferenceObject;

function toValues(input: DateArgument): BaseValueObject {
    if (!input.isReferenceObject()) {
        return input as BaseValueObject;
    }
    const reference = input as BaseReferenceObject;
    const values = reference.toArrayValueObject();
    return reference.getRowCount() === 1 && reference.getColumnCount() === 1 ? values.getFirstCell() : values;
}

function networkDay(input: BaseValueObject, options: ParseOptions & { dateSystem: DateSystem }, textIsWorkbookSerial: boolean): number | BaseValueObject {
    if (input.isBoolean()) {
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    if (input instanceof NullValueObject && input.isOmitted()) {
        return ErrorValueObject.create(ErrorType.NA);
    }
    const serial = calendarNumber(input, options);
    if (typeof serial !== 'number') {
        return serial;
    }
    const day = calendarDay(serial, options.dateSystem);
    if (typeof day !== 'number') {
        return day;
    }
    // Scalar text uses its parsed serial in the 1900 calendar.
    const offset = options.dateSystem === DateSystem.Date1904 && (textIsWorkbookSerial || !input.isString());
    return day + (offset ? EXCEL_1904_OFFSET : 0);
}

function networkHolidays(
    input: DateArgument | undefined,
    options: ParseOptions & { dateSystem: DateSystem },
    international: boolean
): number[] | BaseValueObject {
    if (!input) {
        return [];
    }
    const values = toValues(input);
    const rows = values instanceof ArrayValueObject ? values.getArrayValue() : [[values]];
    const usesWorkbookSerial = values instanceof ArrayValueObject || input.isReferenceObject();
    const ignoreNonDateCells = international && input.isReferenceObject();
    const days: number[] = [];
    for (const row of rows) {
        for (const cell of row) {
            if (!cell || cell.isNull()) {
                continue;
            }
            if (ignoreNonDateCells && cell.isBoolean()) {
                continue;
            }
            const day = networkDay(cell, options, usesWorkbookSerial);
            if (typeof day !== 'number') {
                if (ignoreNonDateCells && cell.isString()) {
                    continue;
                }
                return day;
            }
            days.push(day);
        }
    }
    return days;
}

export function createNetworkdaysFunction(mode: FUNCTION_NAMES_DATE): Ctor<BaseFunction> {
    return class extends BaseFunction {
        override minParams = 2;
        override maxParams = mode === FUNCTION_NAMES_DATE.NETWORKDAYS_INTL ? 4 : 3;
        override needsReferenceObject = true;

        override calculate(start: DateArgument, end: DateArgument, third?: DateArgument, fourth?: DateArgument): BaseValueObject {
            const options = { dateSystem: this.getDateSystem(), locale: this.getLocale() };
            const international = mode === FUNCTION_NAMES_DATE.NETWORKDAYS_INTL;
            const weekend = international && third ? toValues(third) : NumberValueObject.create(1);
            const startValues = scalarDateArgument(start);
            const endValues = scalarDateArgument(end);
            let holidayDays: number[] | BaseValueObject | undefined;
            return calculateScalarArray([startValues, endValues, weekend], ([startValue, endValue, mode]) => {
                const weekend = mode instanceof NullValueObject && mode.isOmitted()
                    ? 1
                    : mode.isString() ? String(mode.getValue()) : Math.trunc(Number(mode.getValue()));
                if (!isValidWeekend(weekend)) {
                    return ErrorValueObject.create(mode.isString() || mode.isError() ? ErrorType.VALUE : ErrorType.NUM);
                }
                const startDay = networkDay(startValue, options, start.isReferenceObject());
                if (typeof startDay !== 'number') {
                    return startDay;
                }
                const endDay = networkDay(endValue, options, end.isReferenceObject());
                if (typeof endDay !== 'number') {
                    return endDay;
                }
                holidayDays ??= networkHolidays(international ? fourth : third, options, international);
                return Array.isArray(holidayDays)
                    ? NumberValueObject.create(countWorkingDays(startDay, endDay, weekend, holidayDays))
                    : holidayDays;
            });
        }
    };
}

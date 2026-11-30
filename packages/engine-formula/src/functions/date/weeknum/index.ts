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

import { DateSystem, excelDateSerial, excelSerialToDate } from '@univerjs/core';
import type { BaseReferenceObject } from '../../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { getIsoWeekNumber, getWeekDayByDateSerialNumber } from '../../../basics/date';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NullValueObject, NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { calculateScalarArray } from '../../scalar-array';
import { calendarDay, calendarNumber, scalarDateArgument } from '../date-time';

interface IReturnTypeMap {
    [index: number]: number;
}

export class ExcelWeeknum extends BaseFunction {
    override minParams = 1;

    override maxParams = 2;

    protected _getResult(dateSerialNumber: number, returnTypeValue: number, dateSystem = this.getDateSystem()): BaseValueObject {
        if (!(returnTypeValue in this._returnTypeMap)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        const serialNumber = Math.floor(dateSerialNumber);

        if (returnTypeValue === 21) {
            // System 2
            // The week containing the first Thursday of the year is week 1, the methodology specified in ISO 8601.
            return NumberValueObject.create(getIsoWeekNumber(serialNumber, dateSystem));
        }

        // System 1
        // The week containing January 1 is the first week of the year, and is numbered week 1.
        const currentDate = excelSerialToDate(serialNumber, dateSystem);
        const currentYear = dateSystem === DateSystem.Date1900 && serialNumber === 0
            ? 1900
            : currentDate.getUTCFullYear();
        const yearStartSerialNumber = excelDateSerial(new Date(Date.UTC(currentYear, 0, 1)), dateSystem);
        const yearStartWeekDay = getWeekDayByDateSerialNumber(yearStartSerialNumber, dateSystem);
        const weekDay = this._returnTypeMap[returnTypeValue];

        const yearWeekStartSerialNumber = yearStartWeekDay < weekDay
            ? yearStartSerialNumber - (yearStartWeekDay + 7 - weekDay)
            : yearStartSerialNumber - (yearStartWeekDay - weekDay);

        return NumberValueObject.create(Math.floor((serialNumber - yearWeekStartSerialNumber) / 7) + 1);
    }

    private _returnTypeMap: IReturnTypeMap = {
        1: 0,
        2: 1,
        11: 1,
        12: 2,
        13: 3,
        14: 4,
        15: 5,
        16: 6,
        17: 0,
        21: 4,
    };

    override rejectsMultiCellReference = true;
    override needsReferenceObject = true;

    override calculate(
        date: BaseValueObject | BaseReferenceObject,
        returnType: BaseValueObject | BaseReferenceObject = NumberValueObject.create(1)
    ): BaseValueObject {
        const dateSystem = this.getDateSystem();
        const options = { dateSystem, locale: this.getLocale() };
        const inputDate = scalarDateArgument(date);
        const inputMode = scalarDateArgument(returnType);
        const reference = date.isReferenceObject();
        return calculateScalarArray([inputDate, inputMode], ([input, mode]) => {
            if (input instanceof NullValueObject && input.isOmitted()) {
                return ErrorValueObject.create(ErrorType.NA);
            }
            if (input.isBoolean()) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }
            const serial = calendarNumber(input, options);
            if (typeof serial !== 'number') {
                return serial;
            }
            const day = calendarDay(serial, dateSystem);
            if (typeof day !== 'number') {
                return day;
            }
            if (mode.isBoolean()) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }
            const type = mode instanceof NullValueObject && mode.isOmitted()
                ? NumberValueObject.create(1)
                : mode.isString() ? mode.convertToNumberObjectValue() : mode;
            if (type.isError()) {
                return type;
            }
            // Excel parses text against the workbook epoch, then numbers the week in its 1900 calendar.
            const weekSystem = !reference && input.isString() ? DateSystem.Date1900 : dateSystem;
            return this._getResult(day, Math.trunc(Number(type.getValue())), weekSystem);
        });
    }
}

export { ExcelWeeknum as Weeknum };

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

import { DateSystem, excelDateSerial, excelSerialToDate, excelSerialToDateTimeParts } from '@univerjs/core';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { getDateSerialNumberByObject, getDaysInMonth } from '../../../basics/date';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { calculateScalarArray } from '../../scalar-array';

export class Datedif extends BaseFunction {
    override minParams = 3;

    override maxParams = 3;

    override calculate(start: BaseValueObject, end: BaseValueObject, unit: BaseValueObject): BaseValueObject {
        return calculateScalarArray([start, end, unit], ([startValue, endValue, unitValue]) => {
            const dateSystem = this.getDateSystem();
            const startSerial = getDateSerialNumberByObject(startValue, dateSystem, true);
            if (typeof startSerial !== 'number') {
                return startSerial;
            }
            const endSerial = getDateSerialNumberByObject(endValue, dateSystem, true);
            if (typeof endSerial !== 'number') {
                return endSerial;
            }
            if (unitValue.isError()) {
                return unitValue;
            }
            const startDay = Math.floor(startSerial);
            const endDay = Math.floor(endSerial);
            if (endDay < startDay || !unitValue.isString()) {
                return ErrorValueObject.create(ErrorType.NUM);
            }
            return this._getResultByUnit(startDay, endDay, unitValue);
        });
    }

    private _getResultByUnit(startDateSerialNumber: number, endDateSerialNumber: number, unit: BaseValueObject): BaseValueObject {
        const startDateDate = excelSerialToDate(startDateSerialNumber, this.getDateSystem());
        // Native Date cannot represent Excel's fictitious 1900-02-29 (serial 60), so use
        // the decoded Excel fields for calendar calculations that depend on the day value.
        const startDateParts = excelSerialToDateTimeParts(startDateSerialNumber, { dateSystem: this.getDateSystem() });
        const startIs1900SerialZero = this.getDateSystem() === DateSystem.Date1900 && startDateSerialNumber === 0;
        const startYear = startIs1900SerialZero ? 1900 : startDateParts?.year ?? startDateDate.getUTCFullYear();
        const startMonth = startIs1900SerialZero ? 1 : startDateParts?.month ?? startDateDate.getUTCMonth() + 1;
        const startDay = startIs1900SerialZero ? 0 : startDateParts?.day ?? startDateDate.getUTCDate();

        const endDateDate = excelSerialToDate(endDateSerialNumber, this.getDateSystem());
        const endDateParts = excelSerialToDateTimeParts(endDateSerialNumber, { dateSystem: this.getDateSystem() });
        const endYear = endDateParts?.year ?? endDateDate.getUTCFullYear();
        const endMonth = endDateParts?.month ?? endDateDate.getUTCMonth() + 1;
        const endDay = endDateParts?.day ?? endDateDate.getUTCDate();

        const unitValue = `${unit.getValue()}`.toLocaleUpperCase();

        let diff = 0;
        let newDate;

        switch (unitValue) {
            case 'Y':
                // The number of complete years in the period.
                diff = endYear - startYear;

                if (endMonth < startMonth || (endMonth === startMonth && endDay < startDay)) {
                    diff -= 1;
                }
                break;
            case 'M':
                // The number of complete months in the period.
                diff = (endYear - startYear) * 12 + endMonth - startMonth;

                if (endDay < startDay) {
                    diff -= 1;
                }
                break;
            case 'D':
                // The number of days in the period.
                diff = Math.floor(endDateSerialNumber) - Math.floor(startDateSerialNumber);
                break;
            case 'MD':
                // The difference between the days in start_date and end_date. The months and years of the dates are ignored.
                diff = endDay - startDay;

                if (endDay < startDay) {
                    newDate = new Date(Date.UTC(endYear, endMonth - 1, 0));
                    diff += getDaysInMonth(newDate.getUTCFullYear(), newDate.getUTCMonth());
                }
                break;
            case 'YM':
                // The difference between the months in start_date and end_date. The days and years of the dates are ignored.
                diff = endMonth - startMonth;

                if (endMonth < startMonth || (endMonth === startMonth && endDay < startDay)) {
                    diff += 12;
                }

                if (endDay < startDay) {
                    diff -= 1;
                }
                break;
            case 'YD':
                // The difference between the days of start_date and end_date. The years of the dates are ignored.
                // The year is the year of the start date
                newDate = new Date(Date.UTC(startYear, endMonth - 1, endDay));

                if (endMonth < startMonth || (endMonth === startMonth && endDay < startDay)) {
                    newDate = new Date(Date.UTC(startYear + 1, endMonth - 1, endDay));
                }

                diff = Math.floor(excelDateSerial(newDate, this.getDateSystem())) - Math.floor(startDateSerialNumber);
                break;
            default:
                return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(diff);
    }
}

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

import { excelSerialToDateTimeParts } from '@univerjs/core';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BooleanValueObject, NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { calculateScalarArray } from '../../scalar-array';
import { calendarNumber } from '../date-time';

export class ExcelDays360 extends BaseFunction {
    override minParams = 2;
    override maxParams = 3;

    override calculate(start: BaseValueObject, end: BaseValueObject, method: BaseValueObject = BooleanValueObject.create(false)): BaseValueObject {
        const dateSystem = this.getDateSystem();
        const options = { dateSystem, locale: this.getLocale() };
        return calculateScalarArray([start, end, method], ([start, end, method]) => {
            const startSerial = calendarNumber(start, options);
            if (typeof startSerial !== 'number') {
                return startSerial;
            }
            const endSerial = calendarNumber(end, options);
            if (typeof endSerial !== 'number') {
                return endSerial;
            }
            if (method.isError()) {
                return method;
            }
            const methodValue = method.isString() ? String(method.getValue()).toUpperCase() : Boolean(method.getValue());
            if (typeof methodValue === 'string' && methodValue !== 'TRUE' && methodValue !== 'FALSE') {
                return ErrorValueObject.create(ErrorType.VALUE);
            }
            const startDate = excelSerialToDateTimeParts(startSerial, options);
            const endDate = excelSerialToDateTimeParts(endSerial, options);
            if (!startDate || !endDate) {
                return ErrorValueObject.create(ErrorType.NUM);
            }
            const european = methodValue === true || methodValue === 'TRUE';
            let startDay = startDate.day;
            let endDay = endDate.day;
            if (european) {
                startDay = Math.min(startDay, 30);
                endDay = Math.min(endDay, 30);
            } else {
                const lastFebruaryDay = startDate.year === 1900 ? 29 : new Date(Date.UTC(startDate.year, 2, 0)).getUTCDate();
                if (startDay === 31 || (startDate.month === 2 && startDay === lastFebruaryDay)) {
                    startDay = 30;
                }
                if (endDay === 31 && startDay === 30) {
                    endDay = 30;
                }
            }
            return NumberValueObject.create((endDate.year - startDate.year) * 360 + (endDate.month - startDate.month) * 30 + endDay - startDay);
        });
    }
}

export { ExcelDays360 as Days360 };

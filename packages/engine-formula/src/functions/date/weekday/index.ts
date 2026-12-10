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
import { getWeekDayByDateSerialNumber } from '../../../basics/date';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { calculateScalarArray } from '../../scalar-array';
import { calendarDay, calendarNumber } from '../date-time';

interface IReturnTypeMap {
    [index: number]: number[];
}

export class Weekday extends BaseFunction {
    override minParams = 1;

    override maxParams = 2;

    override calculate(date: BaseValueObject, returnType: BaseValueObject = NumberValueObject.create(1)): BaseValueObject {
        const dateSystem = this.getDateSystem();
        const options = { dateSystem, locale: this.getLocale() };
        return calculateScalarArray([date, returnType], ([input, mode]) => {
            const serial = calendarNumber(input, options);
            if (typeof serial !== 'number') {
                return serial;
            }
            const type = mode.isString() ? mode.convertToNumberObjectValue() : mode;
            if (type.isError()) {
                return type;
            }
            const day = calendarDay(serial, dateSystem);
            if (typeof day !== 'number') {
                return day;
            }
            const weekdays = this._returnTypeMap[Math.floor(Number(type.getValue()))];
            return weekdays
                ? NumberValueObject.create(weekdays[getWeekDayByDateSerialNumber(day, dateSystem)])
                : ErrorValueObject.create(ErrorType.NUM);
        });
    }

    private _returnTypeMap: IReturnTypeMap = {
        1: [1, 2, 3, 4, 5, 6, 7], // Sunday = 1 ~ Saturday = 7
        2: [7, 1, 2, 3, 4, 5, 6], // Monday = 1 ~ Sunday = 7
        3: [6, 0, 1, 2, 3, 4, 5], // Monday = 0 ~ Sunday = 6
        11: [7, 1, 2, 3, 4, 5, 6], // Monday = 1 ~ Sunday = 7
        12: [6, 7, 1, 2, 3, 4, 5], // Tuesday = 1 ~ Monday = 7
        13: [5, 6, 7, 1, 2, 3, 4], // Wednesday = 1 ~ Tuesday = 7
        14: [4, 5, 6, 7, 1, 2, 3], // Thursday = 1 ~ Wednesday = 7
        15: [3, 4, 5, 6, 7, 1, 2], // Friday = 1 ~ Thursday = 7
        16: [2, 3, 4, 5, 6, 7, 1], // Saturday = 1 ~ Friday = 7
        17: [1, 2, 3, 4, 5, 6, 7], // Sunday = 1 ~ Saturday = 7
    };
}

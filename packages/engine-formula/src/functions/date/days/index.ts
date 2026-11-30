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
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { calculateScalarArray } from '../../scalar-array';
import { calendarDay, calendarNumber } from '../date-time';

export class ExcelDays extends BaseFunction {
    override minParams = 2;
    override maxParams = 2;

    override calculate(end: BaseValueObject, start: BaseValueObject): BaseValueObject {
        const dateSystem = this.getDateSystem();
        const options = { dateSystem, locale: this.getLocale() };
        return calculateScalarArray([end, start], ([end, start]) => {
            if (end.isError() || start.isError()) {
                return end.isError() ? end : start;
            }
            const endSerial = calendarNumber(end, options, true);
            if (typeof endSerial !== 'number') {
                return endSerial;
            }
            const endDay = calendarDay(endSerial, dateSystem);
            if (typeof endDay !== 'number') {
                return endDay;
            }
            const startSerial = calendarNumber(start, options, true);
            if (typeof startSerial !== 'number') {
                return startSerial;
            }
            const startDay = calendarDay(startSerial, dateSystem);
            return typeof startDay === 'number' ? NumberValueObject.create(endDay - startDay) : startDay;
        });
    }
}

export { ExcelDays as Days };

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
import { DEFAULT_TIME_FORMAT } from '../../../basics/date';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { calculateScalarArray } from '../../scalar-array';
import { SECONDS_PER_DAY } from '../date-time';

export class ExcelTime extends BaseFunction {
    override minParams = 3;
    override maxParams = 3;

    override calculate(hour: BaseValueObject, minute: BaseValueObject, second: BaseValueObject): BaseValueObject {
        return calculateScalarArray([hour, minute, second], (args) => {
            const parts = [];
            for (const argument of args) {
                const value = argument.isString() || argument.isBoolean() ? argument.convertToNumberObjectValue() : argument;
                if (value.isError()) {
                    return value;
                }
                parts.push(Math.floor(Number(value.getValue())));
            }
            const [hours, minutes, seconds] = parts;
            const total = hours * 3600 + minutes * 60 + seconds;
            if (total < 0 || parts.some((value) => value < -32768 || value > 32767)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }
            return NumberValueObject.create((total / SECONDS_PER_DAY) % 1, DEFAULT_TIME_FORMAT);
        });
    }
}

export { ExcelTime as Time };

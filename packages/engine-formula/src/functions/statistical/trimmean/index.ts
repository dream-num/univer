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

import type { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BaseFunction } from '../../base-function';
import { numberResult, scalarNumber, visitNumbers } from '../excel-center-statistics.internal';

export class ExcelTrimmean extends BaseFunction {
    override minParams = 2;
    override maxParams = 2;

    override calculate(data: BaseValueObject, percent: BaseValueObject): BaseValueObject {
        const values: number[] = [];
        const dataError = visitNumbers([data], (number) => values.push(number));
        let sorted: number[] | undefined;
        const calculate = (value: BaseValueObject) => {
            if (!data.isArray() && dataError) return dataError;
            const number = scalarNumber(value);
            if (number.isError()) return number;
            if (dataError) return dataError;
            const fraction = Number(number.getValue());
            if (values.length === 0 || fraction < 0 || fraction >= 1) return ErrorValueObject.create(ErrorType.NUM);

            const trim = Math.floor(values.length * fraction / 2);
            if (trim === 0) return numberResult(values.reduce((sum, value) => sum + value, 0) / values.length);
            sorted ??= values.slice().sort((left, right) => left - right);
            const low = sorted[trim];
            const high = sorted[values.length - trim - 1];
            let lowTies = trim;
            let highTies = trim;
            let sum = 0;
            // Excel sums the inclusive range in input order before removing boundary ties.
            for (const value of values) {
                if (value < low) lowTies--;
                else if (value > high) highTies--;
                else sum += value;
            }
            for (let index = 0; index < lowTies; index++) sum -= low;
            for (let index = 0; index < highTies; index++) sum -= high;
            return numberResult(sum / (values.length - 2 * trim));
        };
        if (!percent.isArray()) return calculate(percent);
        const result = (percent as ArrayValueObject).mapValue(calculate);
        return result.getRowCount() === 1 && result.getColumnCount() === 1 ? result.getFirstCell() : result;
    }
}

export { ExcelTrimmean as Trimmean };

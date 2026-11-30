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

import { ErrorType } from '../../../basics/error-type';
import { round } from '../../../engine/utils/math-kit';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { ExcelDepreciationFunction } from '../excel-depreciation.internal';

export class ExcelDb extends ExcelDepreciationFunction {
    override minParams = 4;

    override maxParams = 5;

    protected _calculateValue([cost, salvage, life, period, suppliedMonths = 12]: number[]): number | ErrorValueObject {
        const months = Math.floor(suppliedMonths);
        const wholeLife = Math.floor(life);
        const wholePeriod = Math.floor(period);
        const lastPeriod = wholeLife + (months < 12 ? 1 : 0);
        if (cost < 0 || salvage < 0 || life <= 0 || period <= 0 || wholePeriod > lastPeriod || months < 1 || months > 12) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        if (cost === 0) return 0;
        const rawRate = Number((1 - (salvage / cost) ** (1 / life)).toPrecision(15));
        const rate = Math.sign(rawRate) * round(Math.abs(rawRate), 3);
        const first = cost * rate * months / 12;
        if (period < 1 || (wholePeriod === 1 && wholeLife >= 1)) return first;
        const depreciation = (cost - first) * (1 - rate) ** Math.max(0, wholePeriod - 2) * rate;
        return wholePeriod > wholeLife ? depreciation * (12 - months) / 12 : depreciation;
    }
}

export { ExcelDb as Db };

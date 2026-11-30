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
import { calculateDDB } from '../../../basics/financial';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { ExcelDepreciationFunction } from '../excel-depreciation.internal';

export class ExcelDdb extends ExcelDepreciationFunction {
    override minParams = 4;

    override maxParams = 5;

    protected _calculateValue([cost, salvage, life, period, factor = 2]: number[]): number | ErrorValueObject {
        if (cost < 0 || salvage < 0 || life <= 0 || period <= 0 || period > life || factor <= 0) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        return calculateDDB(cost, salvage, life, Math.max(period, 1), factor);
    }
}

export { ExcelDdb as Ddb };

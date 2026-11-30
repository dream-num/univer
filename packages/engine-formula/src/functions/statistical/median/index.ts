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
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BaseFunction } from '../../base-function';
import { numberResult, visitNumbers } from '../excel-center-statistics.internal';

export class ExcelMedian extends BaseFunction {
    override minParams = 1;

    override maxParams = 255;

    override lazyIfReferenceArrayArgumentIndexes = Array.from({ length: this.maxParams }, (_, index) => index);

    override calculate(...args: BaseValueObject[]): BaseValueObject {
        const values: number[] = [];
        const error = visitNumbers(args, (number) => values.push(number));
        if (error) return error;
        if (values.length === 0) return ErrorValueObject.create(ErrorType.NUM);
        values.sort((left, right) => left - right);
        const middle = Math.floor(values.length / 2);
        if (values.length % 2 !== 0) return numberResult(values[middle]);
        const left = values[middle - 1];
        const right = values[middle];
        const sum = left + right;
        return numberResult(Number.isFinite(sum) ? sum / 2 : left / 2 + right / 2);
    }
}

export { ExcelMedian as Median };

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

import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { ErrorType } from '../../basics/error-type';
import { checkVariantsErrorIsStringToNumber } from '../../engine/utils/check-variant-error';
import { getCurrencyFormat } from '../../engine/utils/numfmt-kit';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';
import { mapFinancialScalars } from './scalar-arguments';

export abstract class ExcelDepreciationFunction extends BaseFunction {
    override needsLocale = true;

    override calculate(...input: BaseValueObject[]): BaseValueObject {
        return mapFinancialScalars(input, (args, row, column) => {
            const { variants, errorObject } = checkVariantsErrorIsStringToNumber(...args);
            if (errorObject) return errorObject;
            const result = this._calculateValue(variants!.map((value) => Number(value.getValue())));
            if (typeof result !== 'number') return result;
            if (!Number.isFinite(result)) return ErrorValueObject.create(ErrorType.NUM);
            return NumberValueObject.create(result, row === 0 && column === 0 ? getCurrencyFormat(this.getLocale()) : undefined);
        });
    }

    protected abstract _calculateValue(values: number[]): number | ErrorValueObject;
}

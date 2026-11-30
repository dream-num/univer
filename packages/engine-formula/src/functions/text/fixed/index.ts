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

import { getCurrencySymbolByLocale } from '@univerjs/core';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NullValueObject, StringValueObject } from '../../../engine/value-object/primitive-object';
import { mapFinancialScalars } from '../../financial/scalar-arguments';
import { formatExcelFixedDecimal } from '../excel-fixed-decimal.internal';
import { RegionalNumberFormatFunction } from '../regional-number-format.function';

export class ExcelFixed extends RegionalNumberFormatFunction {
    override minParams = 1;
    override maxParams = 3;
    protected readonly _currency: boolean = false;

    override calculate(...args: BaseValueObject[]): BaseValueObject {
        return mapFinancialScalars(args, (cells) => this._format(cells));
    }

    private _format(cells: BaseValueObject[]): BaseValueObject {
        const error = cells.find((cell) => cell.isError());
        if (error) return error;
        const [value, decimals, noCommas] = cells;
        const numberValue = value.convertToNumberObjectValue();
        if (numberValue.isError()) return numberValue;
        const number = Number(numberValue.getValue());
        const omittedDecimals = decimals === undefined || (!this._currency && decimals instanceof NullValueObject && decimals.isOmitted());
        const digitsValue = omittedDecimals ? undefined : decimals.convertToNumberObjectValue();
        if (digitsValue?.isError()) return digitsValue;
        const digits = digitsValue === undefined ? 2 : Math.trunc(Number(digitsValue.getValue()));
        if (!Number.isFinite(number) || !Number.isFinite(digits) || digits > 127) return ErrorValueObject.create(ErrorType.VALUE);

        let skipGrouping = Boolean(noCommas?.getValue());
        if (noCommas?.isString()) {
            const logical = String(noCommas.getValue()).toUpperCase();
            if (logical !== 'TRUE' && logical !== 'FALSE') return ErrorValueObject.create(ErrorType.VALUE);
            skipGrouping = logical === 'TRUE';
        }

        const region = this.getNumberFormatRegion();
        if (!this._currency) {
            const formatted = formatExcelFixedDecimal(number, digits, !skipGrouping, region);
            return formatted.length > 255 ? ErrorValueObject.create(ErrorType.VALUE) : StringValueObject.create(formatted);
        }

        const decimal = formatExcelFixedDecimal(Math.abs(number), digits, true, region);
        const amount = `${getCurrencySymbolByLocale(region ?? this.getLocale())}${decimal}`;
        const negative = number < 0 && (digits >= 0 || decimal !== '0');
        if (amount.length + (negative ? 2 : 1) > 255) return ErrorValueObject.create(ErrorType.VALUE);
        return StringValueObject.create(negative ? `(${amount})` : amount);
    }
}

export { ExcelFixed as Fixed };

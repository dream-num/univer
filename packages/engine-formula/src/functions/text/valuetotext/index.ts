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
import { ErrorValueObject, formatValueForFormulaText } from '../../../engine/value-object/base-value-object';
import { StringValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { mapFinancialScalars } from '../../financial/scalar-arguments';
import { limitedText } from '../excel-text-serialization.internal';
import { formatExcelTextNumber } from '../format-excel-text-number';

export class ExcelValuetotext extends BaseFunction {
    override minParams = 1;

    override maxParams = 2;

    override calculate(...args: BaseValueObject[]): BaseValueObject {
        return mapFinancialScalars(args, ([value, format]) => {
            if (format?.isError()) return format;
            const option = format?.convertToNumberObjectValue();
            if (option?.isError()) return option;
            const mode = Math.floor(Number(option?.getValue() ?? 0));
            if (mode !== 0 && mode !== 1) return ErrorValueObject.create(ErrorType.VALUE);
            if (value.isNull()) return StringValueObject.create('');
            if (value.isNumber()) return limitedText(formatExcelTextNumber(Number(value.getValue())));
            if (value.isString() && mode === 1) {
                return limitedText(`"${String(value.getValue()).replace(/"/g, '""')}"`);
            }
            return limitedText(formatValueForFormulaText(value.getValue()));
        });
    }
}

export { ExcelValuetotext as Valuetotext };

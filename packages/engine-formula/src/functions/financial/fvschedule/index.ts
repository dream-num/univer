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

import type { BaseReferenceObject, FunctionVariantType } from '../../../engine/reference-object/base-reference-object';
import type { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import type { NullValueObject } from '../../../engine/value-object/primitive-object';
import { ErrorType } from '../../../basics/error-type';
import { MultiAreaReferenceObject } from '../../../engine/reference-object/multi-area-reference-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { numericValue } from '../excel-cash-flow.internal';
import { mapFinancialScalars, resolveSingleCellArgument } from '../scalar-arguments';

function scheduleFactor(schedule: BaseValueObject): number | BaseValueObject {
    if (schedule.isArray()) {
        let factor = 1;
        let error: BaseValueObject | undefined;
        (schedule as ArrayValueObject).iterator((rate) => {
            if (!rate || rate.isNull()) return true;
            if (rate.isNumber()) {
                factor *= 1 + Number(rate.getValue());
                return true;
            }
            error = rate.isError() ? rate : ErrorValueObject.create(ErrorType.VALUE);
            return false;
        });
        return error ?? factor;
    }
    if (schedule.isNull() && (schedule as NullValueObject).isOmitted()) return ErrorValueObject.create(ErrorType.NA);
    if (schedule.isBoolean()) return ErrorValueObject.create(ErrorType.VALUE);
    const rate = numericValue(schedule);
    return typeof rate === 'number' ? 1 + rate : rate;
}

export class ExcelFvschedule extends BaseFunction {
    override minParams = 2;
    override maxParams = 2;
    override needsReferenceObject = true;

    override calculate(principalArg: FunctionVariantType, scheduleArg: FunctionVariantType): BaseValueObject {
        const principal = resolveSingleCellArgument(principalArg);
        let schedule: BaseValueObject;
        if (scheduleArg instanceof MultiAreaReferenceObject && !scheduleArg.isArrayOfReferences()) {
            schedule = ErrorValueObject.create(ErrorType.VALUE);
        } else if (scheduleArg.isReferenceObject()) {
            const array = (scheduleArg as BaseReferenceObject).toArrayValueObject();
            schedule = array.getRowCount() === 1 && array.getColumnCount() === 1 ? array.getFirstCell() : array;
        } else {
            schedule = scheduleArg as BaseValueObject;
        }
        const factor = scheduleFactor(schedule);
        return mapFinancialScalars([principal], ([value]) => {
            if (value.isBoolean()) return ErrorValueObject.create(ErrorType.VALUE);
            const amount = numericValue(value);
            if (typeof amount !== 'number') return amount;
            if (typeof factor !== 'number') return factor;
            const result = amount * factor;
            return NumberValueObject.create(Number.isFinite(result) ? result + 0 : 0);
        });
    }
}

export { ExcelFvschedule as Fvschedule };

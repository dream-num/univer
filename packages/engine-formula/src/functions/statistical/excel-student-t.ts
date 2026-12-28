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

import type { Ctor } from '@univerjs/core';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { ErrorType } from '../../basics/error-type';
import { studentTDensityFromSquare, studentTPositiveTailFromSquare, truncateDegreesOfFreedom } from '../../basics/statistical';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';
import { mapFinancialScalars } from '../financial/scalar-arguments';
import { coerceExcelCumulative } from './excel-distribution-arguments';

type StudentTDistribution = 'distribution' | 'right-tail' | 'two-tails' | 'legacy';

export function studentTDistributionFunction(operation: StudentTDistribution): Ctor<BaseFunction> {
    return class ExcelStudentTDistribution extends BaseFunction {
        override minParams = operation === 'distribution' || operation === 'legacy' ? 3 : 2;

        override maxParams = this.minParams;

        override calculate(...args: BaseValueObject[]): BaseValueObject {
            return mapFinancialScalars(args, (cells) => {
                const error = cells.find((cell) => cell.isError());
                if (error) return error;
                const xObject = cells[0].convertToNumberObjectValue();
                if (xObject.isError()) return xObject;
                const degreesObject = cells[1].convertToNumberObjectValue();
                if (degreesObject.isError()) return degreesObject;
                const x = Number(xObject.getValue());
                const degrees = truncateDegreesOfFreedom(Number(degreesObject.getValue()));
                const square = x * x;

                let tails = operation === 'two-tails' ? 2 : 1;
                if (operation === 'legacy') {
                    const tailsObject = cells[2].convertToNumberObjectValue();
                    if (tailsObject.isError()) return tailsObject;
                    tails = Math.trunc(Number(tailsObject.getValue()));
                }
                if (operation === 'distribution') {
                    const cumulative = coerceExcelCumulative(cells[2]);
                    if (typeof cumulative !== 'boolean') return cumulative;
                    if (!cumulative) {
                        if (degrees === 0 || (degrees < 0 && square === -degrees)) return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
                        if (degrees < 1 || !Number.isFinite(square)) return ErrorValueObject.create(ErrorType.NUM);
                        const value = studentTDensityFromSquare(square, degrees);
                        return Number.isFinite(value) ? NumberValueObject.create(value) : ErrorValueObject.create(ErrorType.NUM);
                    }
                }

                const negativeDomain = (operation === 'legacy' || operation === 'two-tails') && x < 0;
                if (!(degrees >= 1 && degrees <= 1e10) || !Number.isFinite(square) || negativeDomain || (tails !== 1 && tails !== 2)) {
                    return ErrorValueObject.create(ErrorType.NUM);
                }
                const positiveTail = studentTPositiveTailFromSquare(square, degrees);
                if (operation === 'distribution') return NumberValueObject.create(x < 0 ? positiveTail : 1 - positiveTail);
                return NumberValueObject.create(x < 0 ? 1 - positiveTail : tails * positiveTail);
            });
        }
    };
}

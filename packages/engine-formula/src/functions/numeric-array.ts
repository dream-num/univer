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

import type { IFunctionNames } from '../basics/function';
import type { BaseReferenceObject, FunctionVariantType } from '../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../engine/value-object/base-value-object';
import type { BaseFunction } from './base-function';
import { ErrorType } from '../basics/error-type';
import { ErrorValueObject } from '../engine/value-object/base-value-object';
import { NullValueObject, NumberValueObject } from '../engine/value-object/primitive-object';
import { calculateScalarArray } from './scalar-array';

interface IRangeInput {
    readonly argument: number;
    readonly first: BaseValueObject;
    readonly last: BaseValueObject;
}

function calculateExcelNumericArray(
    args: FunctionVariantType[],
    rejectedRangeArguments: number,
    calculate: (values: BaseValueObject[]) => BaseValueObject,
    preserveArgumentErrors: boolean
): BaseValueObject {
    if (!args.some((arg) => arg.isReferenceObject())) return calculateScalarArray(args as BaseValueObject[], calculate);
    const lifted = args.some((arg) => arg.isArray());
    const ranges: IRangeInput[] = [];
    let rejectRange = false;
    const valueError = ErrorValueObject.create(ErrorType.VALUE);
    const scalars = args.map((arg, argument) => {
        if (!arg.isReferenceObject()) return arg as BaseValueObject;
        const ref = arg as BaseReferenceObject;
        if (ref.getForcedSheetName() && !ref.getForcedSheetId()) {
            return ErrorValueObject.create(ErrorType.REF);
        }
        const { startRow, startColumn, endRow, endColumn } = ref.getRangePosition();
        const read = (row: number, column: number) => {
            const value = ref.getCellByPosition(row, column);
            return value.isNull() ? NumberValueObject.create(0) : value;
        };
        if (startRow === endRow && startColumn === endColumn) {
            return read(startRow, startColumn);
        }
        if (!lifted || argument < rejectedRangeArguments) {
            rejectRange = true;
        } else {
            const first = read(startRow, startColumn);
            const last = read(endRow, endColumn);
            ranges.push({ argument, first, last: last.isError() && !preserveArgumentErrors ? NumberValueObject.create(0) : last });
        }
        return valueError;
    });
    if (!rejectRange && ranges.length === 0) return calculateScalarArray(scalars, calculate);
    let position = 0;
    return calculateScalarArray(scalars, (values) => {
        if (preserveArgumentErrors && ranges[0]?.argument === 1) {
            // The range is advanced only after the preceding argument is accepted.
            const numerator = values[0];
            const omitted = numerator instanceof NullValueObject && numerator.isOmitted();
            if (omitted || numerator.isBoolean() || numerator.isError() || numerator.convertToNumberObjectValue().isError()) {
                return calculate(values);
            }
        }
        if (rejectRange || position++ === 0) return preserveArgumentErrors ? calculate(values) : valueError;
        // Excel's add-in calls yield the first and then last cell for later positions of a lifted range.
        for (const range of ranges) {
            values[range.argument] = position === 2 ? range.first : range.last;
        }
        return calculate(values);
    });
}

interface INumericFunction extends BaseFunction {
    calculate(...args: BaseValueObject[]): BaseValueObject;
}

type NumericFunctionConstructor<T extends INumericFunction = INumericFunction> = new (name: IFunctionNames) => T;

export function numericArrayFunction<T extends INumericFunction>(
    NumericFunction: NumericFunctionConstructor<T>,
    name: string
): NumericFunctionConstructor<T>;
export function numericArrayFunction(NumericFunction: NumericFunctionConstructor, name: string): NumericFunctionConstructor {
    const rejectedRangeArguments = name.startsWith('ERF') ? Infinity : name.startsWith('TBILL') ? 2 : 0;
    return class extends NumericFunction {
        override needsReferenceObject = true;

        override calculate(...args: FunctionVariantType[]): BaseValueObject {
            while (args.length && args[args.length - 1] === undefined) {
                args.pop();
            }
            return calculateExcelNumericArray(args, rejectedRangeArguments, (values) => super.calculate(...values), name === 'QUOTIENT');
        }
    };
}

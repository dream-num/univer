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

import type { BaseValueObject } from '../engine/value-object/base-value-object';
import { ErrorType } from '../basics/error-type';
import { expandArrayValueObject } from '../engine/utils/array-object';
import { ArrayValueObject } from '../engine/value-object/array-value-object';
import { ErrorValueObject } from '../engine/value-object/base-value-object';
import { NullValueObject } from '../engine/value-object/primitive-object';

export function calculateScalarArray(
    args: BaseValueObject[],
    calculate: (args: BaseValueObject[]) => BaseValueObject
): BaseValueObject {
    const template = args.find((arg) => arg instanceof ArrayValueObject);
    if (template == null) {
        return calculate(args);
    }
    const rows = Math.max(...args.map((arg) => arg instanceof ArrayValueObject ? arg.getRowCount() : 1));
    const columns = Math.max(...args.map((arg) => arg instanceof ArrayValueObject ? arg.getColumnCount() : 1));
    if (rows === 1 && columns === 1) {
        return calculate(args.map((arg) => arg instanceof ArrayValueObject ? arg.get(0, 0) ?? NullValueObject.create() : arg));
    }
    const missing = ErrorValueObject.create(ErrorType.NA);
    const expanded = new Map<ArrayValueObject, ArrayValueObject>();
    for (const arg of args) {
        if (arg instanceof ArrayValueObject && !expanded.has(arg)) {
            expanded.set(arg, expandArrayValueObject(rows, columns, arg, missing));
        }
    }
    return expanded.get(template)!.mapValue((_cell, row, column) => calculate(args.map((arg) =>
        arg instanceof ArrayValueObject ? expanded.get(arg)!.get(row, column) ?? NullValueObject.create() : arg
    )));
}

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

import type { ArrayValueObject } from '../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { BooleanValueObject, NumberValueObject } from '../../engine/value-object/primitive-object';

/**
 * Excel exact-match semantics for an empty lookup value (VLOOKUP/HLOOKUP with range_lookup = FALSE):
 * - a blank reference is read as 0, so it matches numeric 0 but never a blank cell;
 * - an empty string only matches cells that hold an empty string, never a truly blank cell.
 * Returns undefined when the lookup value is not empty, so the regular search applies.
 */
export function getExactBlankLookupMatch(value: BaseValueObject, searchArray: ArrayValueObject): ArrayValueObject | undefined {
    const isBlank = value.isNull();
    const isEmptyString = value.isString() && value.getValue() === '';
    // a numeric 0 (e.g. a formula result) likewise never matches a truly blank cell
    const isNumericZero = (value.isNumber() && value.getValue() === 0) || (value.isBoolean() && value.getValue() === false);

    if (!isBlank && !isEmptyString && !isNumericZero) {
        return undefined;
    }

    const target = isBlank ? NumberValueObject.create(0) : value;

    return searchArray.mapValue((cell) => {
        if (cell.isNull()) {
            return BooleanValueObject.create(false);
        }

        return cell.isEqual(target);
    }) as ArrayValueObject;
}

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
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BaseFunction } from '../../base-function';
import { mapFinancialScalars } from '../../financial/scalar-arguments';
import { coerceNumber, normalIntermediate, numberResult, powerValue } from '../excel-powers';

const powersOfTen: number[] = [];

// Excel stores a positive decimal power with a 64-bit significand before converting it to a cell double.
// Smaller powers through 10^22 are already exact. At most 286 larger powers can occur.
function decimalPower(magnitude: number): number {
    const cached = powersOfTen[magnitude];
    if (cached !== undefined) return cached;

    const exact = BigInt(10) ** BigInt(magnitude);
    const shift = BigInt(exact.toString(2).length - 64);
    const significand = exact >> shift;
    const remainder = exact - (significand << shift);
    const half = BigInt(1) << (shift - BigInt(1));
    const roundUp = remainder > half || (remainder === half && significand % BigInt(2) !== BigInt(0));
    const stored = Number(significand + BigInt(Number(roundUp))) * 2 ** Number(shift);
    powersOfTen[magnitude] = stored;
    return stored;
}

export class Power extends BaseFunction {
    override minParams = 2;
    override maxParams = 2;

    override calculate(...args: BaseValueObject[]): BaseValueObject {
        return mapFinancialScalars(args, ([base, exponent]) => {
            const number = coerceNumber(base);
            if (number.isError()) return number;
            const power = coerceNumber(exponent);
            if (power.isError()) return power;
            const baseValue = Number(number.getValue());
            const exponentValue = Number(power.getValue());
            const magnitude = Math.abs(exponentValue);
            if (baseValue === 10 && Number.isInteger(magnitude) && magnitude > 22 && magnitude <= 308) {
                const stored = decimalPower(magnitude);
                return numberResult(exponentValue < 0 ? normalIntermediate(1 / stored) : stored);
            }
            const result = powerValue(baseValue, exponentValue);
            return typeof result === 'number' ? numberResult(result) : ErrorValueObject.create(result);
        });
    }
}

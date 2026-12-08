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

import { describe, expect, it } from 'vitest';
import { NumberValueObject } from '../../engine/value-object/primitive-object';
import { FUNCTION_NAMES_STATISTICAL } from '../../functions/statistical/function-names';
import { TInv } from '../../functions/statistical/t-inv';
import { TInv2t } from '../../functions/statistical/t-inv-2t';
import { studentTINV, truncateDegreesOfFreedom } from '../statistical';

// Reference sources (independent of the engine):
// - df=1 and df=2: closed forms, t = tan(pi/2 * (1 - p)) and t = (1 - p) * sqrt(2 / (1 - (1 - p)^2)) for two-tailed p.
// - df=167: value stored by Excel in a master workbook (TINV(0.05,167)); also confirmed by bisection on the t CDF (1.9742709570280317).
// - df=10, p=0.05 and df=30, p=0.1: bisection on the Student t CDF (regularized incomplete beta, Lanczos lgamma), 1e-14 agreement with R's qt.
const CASES: Array<[number, number, number]> = [
    [0.05, 1, 12.706204736174696],
    [0.05, 2, 4.302652729749463],
    [0.05, 10, 2.228138851986274],
    [0.1, 30, 1.6972608865939547],
    [0.05, 167, 1.9742709570280526],
];

describe('studentTINV precision', () => {
    it.each(CASES)('TINV two-tailed p=%s df=%s matches the reference within 1e-12 relative', (p, df, expected) => {
        const fn = new TInv2t(FUNCTION_NAMES_STATISTICAL.T_INV_2T);
        const value = fn.calculate(NumberValueObject.create(p), NumberValueObject.create(df)).getValue() as number;
        expect(Math.abs(value - expected) / expected).toBeLessThanOrEqual(1e-12);
        expect(Math.abs(studentTINV(p / 2, df)) / expected).toBeCloseTo(1, 12);
    });

    it('keeps the sign for the lower half', () => {
        expect(studentTINV(0.025, 167)).toBeCloseTo(-1.9742709570280526, 12);
    });

    it('truncates df after normalizing to 15 significant digits', () => {
        expect(truncateDegreesOfFreedom(199.99999999999997)).toBe(200);
        expect(truncateDegreesOfFreedom(200.7)).toBe(200);
        expect(truncateDegreesOfFreedom(10)).toBe(10);
        expect(truncateDegreesOfFreedom(9.999999999999)).toBe(9);
    });

    it('T.INV.2T and T.INV treat df=199.99999999999997 as 200', () => {
        const p = NumberValueObject.create(0.05);
        const nearly200 = NumberValueObject.create(199.99999999999997);
        const exact200 = NumberValueObject.create(200);

        const twoTail = new TInv2t(FUNCTION_NAMES_STATISTICAL.T_INV_2T);
        expect(twoTail.calculate(p, nearly200).getValue()).toBe(twoTail.calculate(p, exact200).getValue());

        const oneTail = new TInv(FUNCTION_NAMES_STATISTICAL.T_INV);
        expect(oneTail.calculate(p, nearly200).getValue()).toBe(oneTail.calculate(p, exact200).getValue());
    });
});

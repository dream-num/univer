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
import { ErrorType } from '../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../array-value-object';

function createArray(values: Array<Array<number | null | string>>) {
    return ArrayValueObject.create({
        calculateValueList: transformToValueObject(values),
        rowCount: values.length,
        columnCount: values[0].length,
        unitId: '',
        sheetId: '',
        row: 0,
        column: 0,
    });
}

describe('ArrayValueObject var/std degrees of freedom', () => {
    it('returns #DIV/0! for sample variance/stdev (ddof=1) with zero or one numeric value', () => {
        expect(createArray([[null, null]]).std(1).getValue()).toBe(ErrorType.DIV_BY_ZERO);
        expect(createArray([[null, 'a']]).var(1).getValue()).toBe(ErrorType.DIV_BY_ZERO);
        expect(createArray([[5, null]]).std(1).getValue()).toBe(ErrorType.DIV_BY_ZERO);
        expect(createArray([[5, null]]).var(1).getValue()).toBe(ErrorType.DIV_BY_ZERO);
    });

    it('returns #DIV/0! for population variance/stdev (ddof=0) with no numeric value', () => {
        expect(createArray([[null, null]]).std().getValue()).toBe(ErrorType.DIV_BY_ZERO);
        expect(createArray([[null, 'a']]).var().getValue()).toBe(ErrorType.DIV_BY_ZERO);
    });

    it('still computes valid results', () => {
        expect(createArray([[5, null]]).std().getValue()).toBe(0);
        expect(createArray([[1, 2]]).var(1).getValue()).toBeCloseTo(0.5, 12);
        expect(createArray([[1, 3]]).std().getValue()).toBeCloseTo(1, 12);
    });
});

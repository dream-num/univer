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

import { beforeEach, describe, expect, it } from 'vitest';
import type { ExcelPv } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject, transformToValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_FINANCIAL } from '../../function-names';

describe('Test pv function', () => {
    let testFunction: ExcelPv;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_FINANCIAL.PV);
    });

    describe('Pv', () => {
        it('Value is normal', () => {
            const rate = NumberValueObject.create(0.08 / 12);
            const nper = NumberValueObject.create(20 * 12);
            const pmt = NumberValueObject.create(50000);
            const fv = NumberValueObject.create(0);
            const type = NumberValueObject.create(0);
            const result = testFunction.calculate(rate, nper, pmt, fv, type);
            expect(getObjectValue(result, true)).toBe(-5977714.58511878);

            const type2 = NumberValueObject.create(1);
            const result2 = testFunction.calculate(rate, nper, pmt, fv, type2);
            expect(getObjectValue(result2, true)).toBe(-6017566.01568624);
        });

        it('preserves Excel integer-period compounding before loan balance cancellation', () => {
            const result = testFunction.calculate(
                NumberValueObject.create(0.05 / 12),
                NumberValueObject.create(4),
                NumberValueObject.create(-3000)
            );
            expect(result.getValue()).toBe(11876.03412150258);
        });

        it.each([
            [0.05 / 12, -4, 1, -12227.199031605747],
            [0.05 / 12, 1.5, 0, 4377.29766121263],
            [0, 4, 1, 11900],
        ])('preserves negative, fractional and zero-rate Excel cases: %s, %s', (rate, periods, type, expected) => {
            const result = testFunction.calculate(
                NumberValueObject.create(rate),
                NumberValueObject.create(periods),
                NumberValueObject.create(-3000),
                NumberValueObject.create(100),
                NumberValueObject.create(type)
            );
            expect(result.getValue()).toBe(expected);
        });

        it('Value is error', () => {
            const rate = ErrorValueObject.create(ErrorType.NAME);
            const nper = NumberValueObject.create(20 * 12);
            const pmt = NumberValueObject.create(50000);
            const fv = NumberValueObject.create(0);
            const type = NumberValueObject.create(0);
            const result = testFunction.calculate(rate, nper, pmt, fv, type);
            expect(getObjectValue(result)).toBe(ErrorType.NAME);
        });

        it('Value is boolean', () => {
            const rate = BooleanValueObject.create(true);
            const nper = NumberValueObject.create(20 * 12);
            const pmt = NumberValueObject.create(50000);
            const fv = NumberValueObject.create(0);
            const type = NumberValueObject.create(0);
            const result = testFunction.calculate(rate, nper, pmt, fv, type);
            expect(getObjectValue(result)).toBe(-50000);
        });

        it('Value is blank cell', () => {
            const rate = NullValueObject.create();
            const nper = NumberValueObject.create(20 * 12);
            const pmt = NumberValueObject.create(50000);
            const fv = NumberValueObject.create(0);
            const type = NumberValueObject.create(0);
            const result = testFunction.calculate(rate, nper, pmt, fv, type);
            expect(getObjectValue(result)).toBe(-12000000);
        });

        it('Value is normal string', () => {
            const rate = StringValueObject.create('test');
            const nper = NumberValueObject.create(20 * 12);
            const pmt = NumberValueObject.create(50000);
            const fv = NumberValueObject.create(0);
            const type = NumberValueObject.create(0);
            const result = testFunction.calculate(rate, nper, pmt, fv, type);
            expect(getObjectValue(result)).toBe(ErrorType.VALUE);
        });

        it('Value is array', () => {
            const rate = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    ['test', 0.06, false],
                    [true, null, ErrorType.NAME],
                    [-22, '1.23', 100],
                ]),
                rowCount: 3,
                columnCount: 3,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const nper = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [true, -200, false, null],
                ]),
                rowCount: 1,
                columnCount: 4,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const pmt = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [true],
                    [10],
                    [false],
                    [null],
                ]),
                rowCount: 4,
                columnCount: 1,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const fv = NumberValueObject.create(0);
            const type = NumberValueObject.create(0);
            const result = testFunction.calculate(rate, nper, pmt, fv, type);
            expect(getObjectValue(result, true)).toStrictEqual([
                [ErrorType.VALUE, 1918748.39795453, 0, ErrorType.NA],
                [-5, 2000, ErrorType.NAME, ErrorType.NA],
                [0, 0, 0, ErrorType.NA],
                [ErrorType.NA, ErrorType.NA, ErrorType.NA, ErrorType.NA],
            ]);
        });
    });
});

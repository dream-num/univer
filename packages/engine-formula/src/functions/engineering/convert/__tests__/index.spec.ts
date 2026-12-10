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
import type { Convert } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject } from '../../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { BooleanValueObject, NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_ENGINEERING } from '../../function-names';

describe('Test convert function', () => {
    let testFunction: Convert;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_ENGINEERING.CONVERT);
    });

    describe('Convert', () => {
        it.each([
            [72, 'Pica', 'in', 1],
            [1, 'in2', 'cm2', 6.4516],
            [1, 'km3', 'm3', 1e9],
            [1, 'mK', 'K', 0.001],
            [1, 'T', 'ga', 10000],
            [1, 'kibyte', 'byte', 1024],
            [1, 'kft', 'm', ErrorType.NA],
            [1, 'kim', 'm', ErrorType.NA],
            [1e300, 'm', 'ang', ErrorType.NUM],
        ] as const)('matches Excel for CONVERT(%s, %s, %s)', (value, from, to, expected) => {
            const result = testFunction.calculate(NumberValueObject.create(value), StringValueObject.create(from), StringValueObject.create(to));
            if (typeof expected === 'number') {
                expect(Number(result.getValue())).toBeCloseTo(expected, 12);
            } else {
                expect(result.getValue()).toBe(expected);
            }
        });

        it('Value is normal number', () => {
            const number = NumberValueObject.create(1);
            const fromUnit = StringValueObject.create('lbm');
            const toUnit = StringValueObject.create('kg');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result, true)).toBe(0.45359237);
        });

        it('Value is number string', () => {
            const number = StringValueObject.create('-0.5');
            const fromUnit = StringValueObject.create('lbm');
            const toUnit = StringValueObject.create('kg');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result, true)).toBe(-0.226796185);
        });

        it('Value is normal string', () => {
            const number = StringValueObject.create('test');
            const fromUnit = StringValueObject.create('lbm');
            const toUnit = StringValueObject.create('kg');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toBe(ErrorType.VALUE);
        });

        it('Value is boolean', () => {
            const number = BooleanValueObject.create(true);
            const fromUnit = StringValueObject.create('lbm');
            const toUnit = StringValueObject.create('kg');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toBe(ErrorType.VALUE);
        });

        it('Value is blank cell', () => {
            const number = NullValueObject.create();
            const fromUnit = StringValueObject.create('lbm');
            const toUnit = StringValueObject.create('kg');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toBe(0);
        });

        it('Value is error', () => {
            const number = ErrorValueObject.create(ErrorType.NAME);
            const fromUnit = StringValueObject.create('lbm');
            const toUnit = StringValueObject.create('kg');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toBe(ErrorType.NAME);
        });

        it('Units represent different quantities', () => {
            const number = NumberValueObject.create(2.5);
            const fromUnit = StringValueObject.create('ft');
            const toUnit = StringValueObject.create('sec');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toBe(ErrorType.NA);
        });

        it('broadcasts conversion arguments and keeps per-cell errors', () => {
            const values = ArrayValueObject.create('{1;2}');
            const sources = ArrayValueObject.create('{"m";"cm"}');
            const targets = ArrayValueObject.create('{"cm","mm","s"}');
            expect(getObjectValue(testFunction.calculate(values, sources, targets))).toEqual([
                [100, 1000, ErrorType.NA],
                [2, 20, ErrorType.NA],
            ]);
            expect(getObjectValue(testFunction.calculate(ArrayValueObject.create('{1,TRUE,"2","bad"}'), StringValueObject.create('m'), StringValueObject.create('cm')))).toEqual([
                [100, ErrorType.VALUE, 200, ErrorType.VALUE],
            ]);
        });

        it('Value with binary prefix', () => {
            const number = NumberValueObject.create(1);
            const fromUnit = StringValueObject.create('KiB');
            const toUnit = StringValueObject.create('bytes');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(ErrorType.NA);
        });

        it('Value with unit prefix', () => {
            const number = NumberValueObject.create(1);
            const fromUnit = StringValueObject.create('km');
            const toUnit = StringValueObject.create('m');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(1000);
        });

        it('Temperature conversion C test', () => {
            const number = NumberValueObject.create(0);
            const fromUnit = StringValueObject.create('C');
            let toUnit = StringValueObject.create('F');
            let result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(32);

            toUnit = StringValueObject.create('K');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(273.15);

            toUnit = StringValueObject.create('Rank');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toBeCloseTo(491.67, 12);

            toUnit = StringValueObject.create('Reau');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(0);
        });

        it('Temperature conversion F test', () => {
            const number = NumberValueObject.create(32);
            const fromUnit = StringValueObject.create('F');
            let toUnit = StringValueObject.create('C');
            let result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(0);

            const precise = testFunction.calculate(
                NumberValueObject.create(4),
                fromUnit,
                StringValueObject.create('C')
            );
            expect(getObjectValue(precise)).toBeCloseTo(-15.555555555555555, 12);

            toUnit = StringValueObject.create('K');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(273.15);

            toUnit = StringValueObject.create('Rank');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toBeCloseTo(491.67, 12);

            toUnit = StringValueObject.create('Reau');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(0);
        });

        it('Temperature conversion K test', () => {
            const number = NumberValueObject.create(273.15);
            const fromUnit = StringValueObject.create('K');
            let toUnit = StringValueObject.create('C');
            let result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(0);

            toUnit = StringValueObject.create('F');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(32);

            toUnit = StringValueObject.create('Rank');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toBeCloseTo(491.67, 12);

            toUnit = StringValueObject.create('Reau');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(0);
        });

        it('Temperature conversion Rank test', () => {
            const number = NumberValueObject.create(491.67);
            const fromUnit = StringValueObject.create('Rank');
            let toUnit = StringValueObject.create('C');
            let result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(0);

            toUnit = StringValueObject.create('F');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(32);

            toUnit = StringValueObject.create('K');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(273.15);

            toUnit = StringValueObject.create('Reau');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(0);
        });

        it('Temperature conversion Reau test', () => {
            const number = NumberValueObject.create(0);
            const fromUnit = StringValueObject.create('Reau');
            let toUnit = StringValueObject.create('C');
            let result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(0);

            toUnit = StringValueObject.create('F');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(32);

            toUnit = StringValueObject.create('K');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(273.15);

            toUnit = StringValueObject.create('Rank');
            result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(491.67);
        });

        it('Source unit does not exist', () => {
            const number = NumberValueObject.create(1);
            const fromUnit = StringValueObject.create('unknown');
            const toUnit = StringValueObject.create('m');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(ErrorType.NA);
        });

        it('Target unit does not exist', () => {
            const number = NumberValueObject.create(1);
            const fromUnit = StringValueObject.create('m');
            const toUnit = StringValueObject.create('unknown');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(ErrorType.NA);
        });

        it('Conversion with precision', () => {
            const number = NumberValueObject.create(1);
            const fromUnit = StringValueObject.create('inch');
            const toUnit = StringValueObject.create('cm');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(ErrorType.NA);
        });

        it('Extreme large number conversion', () => {
            const number = NumberValueObject.create(1e21);
            const fromUnit = StringValueObject.create('m');
            const toUnit = StringValueObject.create('km');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(1e18);
        });

        it('Extreme small number conversion', () => {
            const number = NumberValueObject.create(1e-21);
            const fromUnit = StringValueObject.create('m');
            const toUnit = StringValueObject.create('km');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(1e-24);
        });

        it('Unit with alternate symbols', () => {
            const number = NumberValueObject.create(1);
            const fromUnit = StringValueObject.create('mph');
            const toUnit = StringValueObject.create('km/h');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result, true)).toStrictEqual(1.609344);
        });

        it('Null number input', () => {
            const number = NullValueObject.create();
            const fromUnit = StringValueObject.create('lbm');
            const toUnit = StringValueObject.create('kg');
            const result = testFunction.calculate(number, fromUnit, toUnit);
            expect(getObjectValue(result)).toStrictEqual(0);
        });
    });
});

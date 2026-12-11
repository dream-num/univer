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

import type { Nullable } from '@univerjs/core';
import { DateSystem, Injector } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import type { BaseValueObject } from '../base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { compareToken } from '../../../basics/token';
import { Compare } from '../../../functions/meta/compare';
import { FUNCTION_NAMES_META } from '../../../functions/meta/function-names';
import { Plus } from '../../../functions/meta/plus';
import { getObjectValue } from '../../../functions/util';
import { FormulaCacheService } from '../../../services/formula-cache.service';
import { ArrayValueObject, createOwnedArray, transformToValueObject, ValueObjectFactory } from '../array-value-object';
import { ErrorValueObject } from '../base-value-object';
import { BooleanValueObject, NullValueObject, NumberValueObject, StringValueObject } from '../primitive-object';

describe('arrayValueObject test', () => {
    it('compares blank references and empty text symmetrically', () => {
        const injector = new Injector([[Compare, { useFactory: () => injector.createInstance(Compare, FUNCTION_NAMES_META.COMPARE) }]]);
        try {
            const compare = injector.get(Compare);
            for (const [token, expected] of [
                [compareToken.EQUALS, true],
                [compareToken.NOT_EQUAL, false],
                [compareToken.LESS_THAN, false],
                [compareToken.LESS_THAN_OR_EQUAL, true],
                [compareToken.GREATER_THAN, false],
                [compareToken.GREATER_THAN_OR_EQUAL, true],
            ] as const) {
                compare.setCompareType(token);
                expect(getObjectValue(compare.calculate(StringValueObject.create(''), NullValueObject.create()))).toBe(expected);
                expect(getObjectValue(compare.calculate(NullValueObject.create(), StringValueObject.create('')))).toBe(expected);
            }
        } finally {
            injector.dispose();
        }
    });

    it('pads missing operands with errors while retaining singleton expansion', () => {
        const injector = new Injector([[Plus, { useFactory: () => injector.createInstance(Plus, FUNCTION_NAMES_META.PLUS) }]]);
        try {
            const plus = injector.get(Plus);
            for (const [left, right, expected] of [
                ['{1,2,3}', '{10,20}', [[11, 22, ErrorType.NA]]],
                ['{10,20}', '{1,2,3}', [[11, 22, ErrorType.NA]]],
                ['{1;2;3}', '{10;20}', [[11], [22], [ErrorType.NA]]],
                ['{1,2,3}', '{10;20}', [[11, 12, 13], [21, 22, 23]]],
                ['{#DIV/0!,2,3}', '{10,#REF!}', [[ErrorType.DIV_BY_ZERO, ErrorType.REF, ErrorType.NA]]],
            ] as const) {
                expect(getObjectValue(plus.calculate(ArrayValueObject.create(left), ArrayValueObject.create(right)))).toEqual(expected);
            }
        } finally {
            injector.dispose();
        }
    });

    it('preserves line breaks inside quoted array constants and ignores formatting outside them', () => {
        const value = ValueObjectFactory.create('{\n"a\nb", "c\rd";\n"\r\n", "a""\nb"\n}') as ArrayValueObject;
        expect(value.toValue()).toEqual([['a\nb', 'c\rd'], ['\r\n', 'a"\nb']]);
    });

    it('keeps typed comparison results identical across partial coverage, date formats and text modes', () => {
        const n = NumberValueObject.create;
        const t = StringValueObject.create;
        const values = [
            NullValueObject.create(),
            t(''),
            n(0),
            t('0'),
            BooleanValueObject.create(false),
            ErrorValueObject.create(ErrorType.NA),
            t(ErrorType.NA),
            n(1 + Number.EPSILON),
            n(1),
            n(45000.000000001),
            n(45000.000000001, 'yyyy-mm-dd'),
            n(45000, 'yyyy-mm-dd'),
            t('Straße'),
            t('STRASSE'),
            t('str*'),
            BooleanValueObject.create(true),
        ];
        const rows = [...values, ...values].map((v) => [v]);
        const injector = new Injector([[FormulaCacheService]]);
        const cache = injector.get(FormulaCacheService).createCalculation()!;
        const range = (start: number, end: number, indexed: boolean) => ArrayValueObject[createOwnedArray]({
            calculateValueList: rows.slice(start, end),
            rowCount: end - start,
            columnCount: 1,
            unitId: 'typed',
            sheetId: 'sheet',
            row: start,
            column: 0,
            useInvertedIndexCache: indexed,
        }).withCalculationCache(cache);
        try {
            range(2, 8, true).ceil(n(1));
            range(11, 15, true).ceil(n(1));
            const rounded = range(0, rows.length, false).ceil(n(1)).toValue();
            expect(range(0, rows.length, true).ceil(n(1)).toValue()).toEqual(rounded);
            const sum = range(0, rows.length, false).plus(n(1)).toValue();
            expect(range(0, rows.length, true).plus(n(1)).toValue()).toEqual(sum);
            expect(range(0, rows.length, true).plus(n(1)).toValue()).toEqual(sum);
            for (const right of values) {
                for (const operator of Object.values(compareToken)) {
                    for (const sensitive of [true, false]) {
                        cache.invertedIndex.clear();
                        range(2, 8, true).compare(right, operator, sensitive);
                        range(11, 15, true).compare(right, operator, sensitive);
                        const expected = range(0, rows.length, false).compare(right, operator, sensitive).toValue();
                        const input = range(0, rows.length, true);
                        expect(input.compare(right, operator, sensitive).toValue()).toEqual(expected);
                        expect(input.compare(right, operator, sensitive).toValue()).toEqual(expected);
                    }
                }
            }
        } finally {
            injector.dispose();
        }
    });

    it('matches scalar equality across binary bucket edges, clustered values and exact integers', () => {
        const injector = new Injector([[FormulaCacheService]]);
        const cache = injector.get(FormulaCacheService).createCalculation()!;
        const serials = [
            45000.00000049999,
            45000.00000050001,
            -45000.00000049999,
            -45000.00000050001,
            2 ** 40 - 2 ** -13,
            2 ** 40 + 2 ** -12,
            -(2 ** 40 - 2 ** -13),
            -(2 ** 40 + 2 ** -12),
            -999999999999998.5,
            -999999999999999,
            1e7 - 2e-9,
            1e7,
            1e7 + 2e-9,
            ...Array.from({ length: 40 }, (_, i) => 2 + i / 1e11),
        ];
        const rows = serials.flatMap((serial) => [
            [NumberValueObject.create(serial)],
            [NumberValueObject.create(serial, 'yyyy-mm-dd')],
        ]);
        try {
            const source = ArrayValueObject[createOwnedArray]({
                calculateValueList: rows,
                rowCount: rows.length,
                columnCount: 1,
                unitId: 'precision',
                sheetId: 'sheet',
                row: 0,
                column: 0,
                useInvertedIndexCache: true,
            }).withCalculationCache(cache);
            source.compare(rows[0][0], compareToken.EQUALS);
            for (const [right] of rows) {
                const expected = rows.map(([left]) => [left.compare(right, compareToken.EQUALS).getValue()]);
                expect(source.compare(right, compareToken.EQUALS).toValue()).toEqual(expected);
            }
        } finally {
            injector.dispose();
        }
    });

    it('updates decimal and date equality candidates when rows change type or format', () => {
        const injector = new Injector([[FormulaCacheService]]);
        try {
            const cache = injector.get(FormulaCacheService).createCalculation()!;
            const date = NumberValueObject.create(1, 'yyyy-mm-dd');
            const near = NumberValueObject.create(1 + Number.EPSILON);
            const rows: BaseValueObject[][] = [[NumberValueObject.create(2)], [NumberValueObject.create(1.000000001, 'yyyy-mm-dd')], [date]];
            const input = ArrayValueObject[createOwnedArray]({
                calculateValueList: rows,
                rowCount: 3,
                columnCount: 1,
                unitId: 'dates',
                sheetId: 'sheet',
                row: 0,
                column: 0,
                useInvertedIndexCache: true,
            }).withCalculationCache(cache);
            input.ceil(NumberValueObject.create(1));
            rows[0][0] = near;
            cache.invertedIndex.set('dates', 'sheet', 0, near, 0, true);
            expect(input.compare(date, compareToken.EQUALS).toValue()).toEqual([[true], [false], [true]]);
            for (const [row, next] of [
                [0, StringValueObject.create('1')],
                [1, NumberValueObject.create(1.000000001)],
                [2, ErrorValueObject.create(ErrorType.NA)],
            ] as const) {
                rows[row][0] = next;
                cache.invertedIndex.set('dates', 'sheet', 0, next, row, true);
            }
            expect(input.compare(date, compareToken.EQUALS).toValue()).toEqual([[false], [false], [ErrorType.NA]]);
            rows[1][0] = near;
            cache.invertedIndex.set('dates', 'sheet', 0, near, 1, true);
            expect(input.compare(date, compareToken.EQUALS).toValue()).toEqual([[false], [true], [ErrorType.NA]]);
        } finally {
            injector.dispose();
        }
    });

    it('streams a zero lookup with more matching rows than an argument list can hold', () => {
        const injector = new Injector([[FormulaCacheService]]);
        try {
            const zero = NumberValueObject.create(0);
            const rows = 200_000;
            const input = ArrayValueObject[createOwnedArray]({
                calculateValueList: new Array(rows).fill([zero]),
                rowCount: rows,
                columnCount: 1,
                unitId: 'large',
                sheetId: 'sheet',
                row: 0,
                column: 0,
                useInvertedIndexCache: true,
            }).withCalculationCache(injector.get(FormulaCacheService).createCalculation());
            input.compare(zero, compareToken.EQUALS);
            const mask = input.compare(zero, compareToken.EQUALS);
            expect(mask.getRowCount()).toBe(rows);
            expect(mask.getFirstCell().getValue()).toBe(true);
            expect(mask.getLastCell().getValue()).toBe(true);
        } finally {
            injector.dispose();
        }
    });

    it('compares writable snapshots with their current data without contaminating other worksheet reads', () => {
        const injector = new Injector([[FormulaCacheService]]);
        try {
            const cache = injector.get(FormulaCacheService).createCalculation()!;
            const sheetRange = {
                calculateValueList: transformToValueObject([[1], [2]]),
                rowCount: 2,
                columnCount: 1,
                unitId: 'mutable',
                sheetId: 'sheet',
                row: 0,
                column: 0,
                useInvertedIndexCache: true,
            };
            const one = NumberValueObject.create(1);
            const snapshot = ArrayValueObject[createOwnedArray](sheetRange).withCalculationCache(cache);
            snapshot.compare(one, compareToken.EQUALS);
            const read = (range: ArrayValueObject) => range.compare(one, compareToken.EQUALS).toValue();
            const supplied = ArrayValueObject.create({ ...sheetRange, calculateValueList: transformToValueObject([[2], [1]]) })
                .withCalculationCache(cache);
            expect(read(supplied)).toEqual([[false], [true]]);
            supplied.getArrayValue()[1][0] = NumberValueObject.create(2);
            expect(read(supplied)).toEqual([[false], [false]]);
            const independent = ArrayValueObject[createOwnedArray]({ ...sheetRange, calculateValueList: transformToValueObject([[1], [2]]) })
                .withCalculationCache(cache);
            const unread = ArrayValueObject[createOwnedArray]({ ...sheetRange, calculateValueList: transformToValueObject([[1], [2]]) })
                .withCalculationCache(cache);
            unread.get(0, 0)!.setValue(2);
            expect(read(unread)).toEqual([[false], [false]]);
            expect(read(independent)).toEqual([[true], [false]]);
            const unrelated = NumberValueObject.create(0);
            unrelated.setValue(8);
            expect(read(snapshot)).toEqual([[true], [false]]);
            const shared = snapshot.slice([0, 2], undefined)!.getArrayValue()[0][0]!;
            shared.setValue(99);
            snapshot.get(1, 0)!.setValue(1);
            unrelated.setValue(9);
            expect(read(snapshot)).toEqual([[false], [true]]);
            expect(snapshot.compare(NumberValueObject.create(99), compareToken.EQUALS).toValue()).toEqual([[true], [false]]);
            expect(read(independent)).toEqual([[true], [false]]);
            snapshot.get(1, 0)!.setValue(2);
            snapshot.getArrayValue()[0][0] = NumberValueObject.create(2);
            expect(read(snapshot)).toEqual([[false], [false]]);
            expect(read(independent)).toEqual([[true], [false]]);
            const relocated = ArrayValueObject[createOwnedArray]({ ...sheetRange, calculateValueList: transformToValueObject([[2], [1]]), row: 4 })
                .withCalculationCache(cache);
            relocated.setCurrent(0, 0);
            expect(read(relocated)).toEqual([[false], [true]]);
            independent.set(1, 0, one);
            expect(read(independent)).toEqual([[true], [true]]);
        } finally {
            injector.dispose();
        }
    });

    it('observes writes through the supplied matrix and through a subsequently exposed matrix', () => {
        const rows = transformToValueObject([[1], [2]]);
        const supplied = ArrayValueObject.create({
            calculateValueList: rows,
            rowCount: 2,
            columnCount: 1,
            unitId: '',
            sheetId: '',
            row: 0,
            column: 0,
        });
        expect(supplied.slice([0, 1])?.getFirstCell().getValue()).toBe(1);
        rows[0][0] = NumberValueObject.create(33);
        expect(supplied.slice([0, 1])?.getFirstCell().getValue()).toBe(33);
        const owned = ArrayValueObject.createByArray([[1], [2]]);
        owned.flatten();
        owned.getArrayValue()[0][0] = NumberValueObject.create(33);
        expect(owned.flatten().getFirstCell().getValue()).toBe(33);
    });

    it('preserves sparse two-dimensional coordinates and observes mutations through the writable matrix', () => {
        const injector = new Injector([[FormulaCacheService]]);
        try {
            const input = ArrayValueObject[createOwnedArray]({
                calculateValueList: transformToValueObject([[1, 3], [3, 2], [3, 3]]),
                rowCount: 3,
                columnCount: 2,
                unitId: 'sparse',
                sheetId: 'sheet',
                row: 0,
                column: 0,
                useInvertedIndexCache: true,
            }).withCalculationCache(injector.get(FormulaCacheService).createCalculation());
            const two = NumberValueObject.create(2);
            input.compare(two, compareToken.EQUALS);
            const mask = input.compare(two, compareToken.EQUALS);
            expect(mask.getRealValue(0, 0)).toBeNull();
            expect(mask.get(0, 0)?.getValue()).toBe(false);
            expect(mask.get(3, 0)?.getValue()).toBe(false);
            expect(mask.transpose().toValue()).toEqual([[false, false, false], [false, true, false]]);
            expect(mask.slice([0, 2])!.toValue()).toEqual([[false, false], [false, true]]);
            mask.set(0, 1, two);
            mask.setDefaultValue(NumberValueObject.create(9));
            expect(mask.get(0, 0)?.getValue()).toBe(9);
            mask.setDefaultValue(BooleanValueObject.create(false));
            const matrix = mask.getArrayValue();
            expect(mask.getArrayValue()).toBe(matrix);
            expect(mask.slice([0, 1])!.toValue()).toEqual([[false, 2]]);
            matrix[0][0] = two;
            expect(mask.slice([0, 1])!.toValue()).toEqual([[2, 2]]);
            expect(mask.toValue()).toEqual([[2, 2], [false, true], [false, false]]);
            const allFalse = input.compare(NumberValueObject.create(99), compareToken.EQUALS);
            allFalse.setRowCount(4);
            expect(allFalse.getRealValue(2, 1)).toBeNull();
            expect(allFalse.get(3, 1)?.getValue()).toBe(false);
            expect(allFalse.getRealValue(3, 1)).toBeNull();
            allFalse.setDefaultValue(null);
            expect(allFalse.toValue()).toEqual(Array.from({ length: 4 }, () => [null, null]));
            expect(allFalse.slice([0, 1])!.get(0, 1)?.isNull()).toBe(true);
            mask.setRowCount(4);
            expect(matrix[3][0]?.getValue()).toBe(false);
            delete matrix[1];
            mask.setColumnCount(3);
            expect(matrix[1][2]?.getValue()).toBe(false);
            mask.setColumnCount(1);
            mask.setColumnCount(2);
            expect(matrix[0][1]?.getValue()).toBe(false);
            expect(mask.getArrayValue()).toBe(matrix);
        } finally {
            injector.dispose();
        }
    });

    it('matches a scan while decimal groups grow, shrink and change type', () => {
        const injector = new Injector([[FormulaCacheService]]);
        try {
            const cache = injector.get(FormulaCacheService).createCalculation()!;
            const values = [
                ...Array.from({ length: 65 }, (_, i) => NumberValueObject.create(1 + i * Number.EPSILON)),
                ...[1e7, 1e16 + 2, -1e16, 45000.000000001].map((value) => NumberValueObject.create(value, 'yyyy-mm-dd')),
                StringValueObject.create('1'),
                NullValueObject.create(),
                ErrorValueObject.create(ErrorType.NA),
            ];
            const operators = Object.values(compareToken);
            for (const seed of [1, 7, 42, 24301]) {
                let state = seed;
                const next = (limit: number) => {
                    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
                    return state % limit;
                };
                cache.invertedIndex.clear();
                const rows = values.map((value) => [value]);
                const range = {
                    calculateValueList: rows,
                    rowCount: rows.length,
                    columnCount: 1,
                    unitId: 'fuzz',
                    sheetId: 'sheet',
                    row: 0,
                    column: 0,
                };
                const indexed = ArrayValueObject[createOwnedArray]({ ...range, useInvertedIndexCache: true }).withCalculationCache(cache);
                const scan = ArrayValueObject.create(range);
                indexed.compare(values[0], compareToken.EQUALS);
                for (let i = 0; i < 90; i++) {
                    const row = next(rows.length);
                    const value = values[next(values.length)];
                    rows[row][0] = value;
                    cache.invertedIndex.set('fuzz', 'sheet', 0, value, row, true);
                    const key = values[next(values.length)];
                    const op = operators[i % operators.length];
                    expect(indexed.compare(key, op).toValue()).toEqual(scan.compare(key, op).toValue());
                }
            }
        } finally {
            injector.dispose();
        }
    });

    it('matches uncached comparisons after repeated formula-result updates', () => {
        const values = [[1], [3], [5], [7], [9]];
        const injector = new Injector([[FormulaCacheService]]);
        const context = injector.get(FormulaCacheService).createCalculation()!;
        const createArray = (useInvertedIndexCache: boolean): ArrayValueObject => ArrayValueObject[createOwnedArray]({
            calculateValueList: transformToValueObject(values),
            rowCount: values.length,
            columnCount: 1,
            unitId: 'updated-formulas',
            sheetId: 'sheet',
            row: 10,
            column: 2,
            useInvertedIndexCache,
        }).withCalculationCache(context);
        try {
            expect(createArray(true).usesInvertedIndexCache()).toBe(true);
            createArray(true).compare(NumberValueObject.create(3), compareToken.EQUALS);
            for (let update = 0; update < 100; update++) {
                const row = update % values.length;
                values[row][0] = (update * 7) % 11;
                context.invertedIndex.set('updated-formulas', 'sheet', 2, values[row][0], row + 10, true);
                for (const operator of Object.values(compareToken)) {
                    const criterion = NumberValueObject.create(update % 11);
                    const cached = createArray(true).compare(criterion, operator);
                    const uncached = createArray(false).compare(criterion, operator);
                    for (let index = 0; index < values.length; index++) {
                        expect(cached.getValueOrDefault(index, 0)!.getValue()).toEqual(uncached.getValueOrDefault(index, 0)!.getValue());
                    }
                }
            }
        } finally {
            injector.dispose();
        }
    });

    const originArrayValueObject = ArrayValueObject.create({
        calculateValueList: transformToValueObject([
            [1, 2, 3, 4, 5],
            [6, 7, 8, 9, 10],
            [11, 12, 13, 14, 15],
        ]),
        rowCount: 3,
        columnCount: 5,
        unitId: '',
        sheetId: '',
        row: 0,
        column: 0,
    });

    it('binds child values when the array already uses the requested date system', () => {
        const array = ArrayValueObject.create({
            calculateValueList: [[StringValueObject.create('1904-1-1')]],
            rowCount: 1,
            columnCount: 1,
            unitId: '',
            sheetId: '',
            row: 0,
            column: 0,
        }, DateSystem.Date1904);

        const value = array.withDateSystem(DateSystem.Date1904).get(0, 0) as BaseValueObject;

        expect(value.convertToNumberObjectValue().getValue()).toBe(0);
    });

    it('binds the date system in place and updates child values', () => {
        const array = ArrayValueObject.create({
            calculateValueList: [[StringValueObject.create('1904-1-1')]],
            rowCount: 1,
            columnCount: 1,
            unitId: '',
            sheetId: '',
            row: 0,
            column: 0,
        });

        expect(array.withDateSystem(DateSystem.Date1904)).toBe(array);
        expect(array.getDateSystem()).toBe(DateSystem.Date1904);
        expect(array.get(0, 0)?.getDateSystem()).toBe(DateSystem.Date1904);
    });

    it('maps sparse comparison arrays with their default value', () => {
        const sparseValues: BaseValueObject[][] = [];
        sparseValues[1] = [BooleanValueObject.create(true)];

        const sparseArray = ArrayValueObject.create({
            calculateValueList: sparseValues,
            rowCount: 3,
            columnCount: 1,
            unitId: '',
            sheetId: '',
            row: -1,
            column: -1,
        });
        sparseArray.setDefaultValue(BooleanValueObject.create(false));

        const result = sparseArray.getNegative().getNegative();

        expect(getObjectValue(result)).toStrictEqual([
            [0],
            [1],
            [0],
        ]);
    });

    describe('slice', () => {
        it('row==null;column=2,,', () => {
            const result = originArrayValueObject.slice(null, [2])!;

            expect(getObjectValue(result)).toStrictEqual([
                [3, 4, 5],
                [8, 9, 10],
                [13, 14, 15],
            ]);
        });

        it('row==2,,;column=2,,', () => {
            const result = originArrayValueObject.slice([2], [2])!;

            expect(getObjectValue(result)).toStrictEqual([
                [13, 14, 15],
            ]);
        });

        it('row==,,2;column=2,,', () => {
            const result = originArrayValueObject.slice([undefined, undefined, 2], [2])!;

            expect(getObjectValue(result)).toStrictEqual([
                [3, 4, 5],
                [13, 14, 15],
            ]);
        });

        it('row==1,,;column=null', () => {
            const result = originArrayValueObject.slice([1])!;

            expect(getObjectValue(result)).toStrictEqual([
                [6, 7, 8, 9, 10],
                [11, 12, 13, 14, 15],
            ]);
        });

        it('row==0,1,;column=,,2', () => {
            const result = originArrayValueObject.slice([0, 1], [undefined, undefined, 2])!;

            expect(getObjectValue(result)).toStrictEqual([
                [1, 3, 5],
            ]);
        });

        it('row==0,1,;column=,,2,first undefined', () => {
            const result = originArrayValueObject.slice(undefined, [2, 3])!;

            expect(getObjectValue(result)).toStrictEqual([
                [3],
                [8],
                [13],
            ]);
        });

        it('row==1,3,;column=1,4,', () => {
            const result = originArrayValueObject.slice([1, 3], [1, 4])!;

            expect(getObjectValue(result)).toStrictEqual([
                [7, 8, 9],
                [12, 13, 14],
            ]);
        });

        it('row==3,,;column=,,', () => {
            const result = originArrayValueObject.slice([3]);

            expect(result).toBeUndefined();
        });

        it('row==,,;column=5,,', () => {
            const result = originArrayValueObject.slice(undefined, [5]);

            expect(result).toBeUndefined();
        });
    });

    describe('Count', () => {
        it('Normal count', () => {
            const originValueObject = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', 1.23, true, false],
                    [0, '100', '2.34', 'test', -3],
                ]),
                rowCount: 2,
                columnCount: 5,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = originValueObject.count();

            expect(getObjectValue(result)).toBe(6);
        });
        it('Counta', () => {
            const originValueObject = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', 1.23, true, false],
                    [0, '100', '2.34', 'test', -3],
                ]),
                rowCount: 2,
                columnCount: 5,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = originValueObject.countA();

            expect(getObjectValue(result)).toBe(10);
        });
        it('CountBlank', () => {
            const originValueObject = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', 1.23, true, false, '', null],
                    [0, '100', '2.34', 'test', -3, ErrorType.VALUE, null],
                ]),
                rowCount: 2,
                columnCount: 7,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = originValueObject.countBlank();

            expect(getObjectValue(result)).toBe(3);
        });
    });

    describe('pick', () => {
        it('normal', () => {
            const pickArrayValueObject = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [true, false, false, true, false],
                    [true, false, true, false, false],
                    [true, false, true, false, false],
                ]),
                rowCount: 3,
                columnCount: 5,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = originArrayValueObject.pick(pickArrayValueObject);

            expect(getObjectValue(result)).toStrictEqual([
                [1, 4, 6, 8, 11, 13],
            ]);
        });

        it('not boolean', () => {
            const pickArrayValueObject = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [true, false, false, 1, false],
                    [true, false, 1, false, false],
                    [true, false, 1, false, false],
                ]),
                rowCount: 3,
                columnCount: 5,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = originArrayValueObject.pick(pickArrayValueObject);

            expect(getObjectValue(result)).toStrictEqual([
                [1, 6, 11],
            ]);
        });

        it('pick and sum', () => {
            const pickArrayValueObject = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [true, false, false, true, false],
                    [true, false, true, false, false],
                    [true, false, true, false, false],
                ]),
                rowCount: 3,
                columnCount: 5,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = originArrayValueObject.pick(pickArrayValueObject).sum();

            expect(getObjectValue(result)).toStrictEqual(43);
        });
    });

    describe('sum', () => {
        it('normal', () => {
            const result = originArrayValueObject.sum();

            expect(getObjectValue(result)).toStrictEqual(120);
        });

        it('nm multiple formats', () => {
            const originValueObject = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', 1.23, true, false],
                    [0, '100', '2.34', 'test', -3],
                ]),
                rowCount: 2,
                columnCount: 5,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = originValueObject.sum();

            expect(getObjectValue(result) as number).toBeCloseTo(101.57);
        });
    });

    describe('mean', () => {
        it('normal', () => {
            const result = originArrayValueObject.mean();

            expect(getObjectValue(result)).toStrictEqual(8);
        });

        it('nm multiple formats', () => {
            const originValueObject = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', 1.23, true, false],
                    [0, '100', '2.34', 'test', -3],
                ]),
                rowCount: 2,
                columnCount: 5,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = originValueObject.mean();

            expect(getObjectValue(result, true)).toStrictEqual(16.9283333333);
        });
    });

    describe('var', () => {
        it('normal', () => {
            const result = originArrayValueObject.var();

            expect(getObjectValue(result, true)).toStrictEqual(18.6666666667);
        });

        it('var nm multiple formats', () => {
            const originValueObject = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', 1.23, true, false],
                    [0, '100', '2.34', 'test', -3],
                ]),
                rowCount: 2,
                columnCount: 5,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = originValueObject.var();

            expect(getObjectValue(result, true)).toStrictEqual(1382.92961388889);
        });
    });

    describe('std', () => {
        it('normal', () => {
            const result = originArrayValueObject.std();

            expect(getObjectValue(result, true)).toStrictEqual(4.32049379894);
        });

        it('nm multiple formats', () => {
            const originValueObject = ArrayValueObject.create({
                calculateValueList: transformToValueObject([
                    [1, ' ', 1.23, true, false],
                    [0, '100', '2.34', 'test', -3],
                ]),
                rowCount: 2,
                columnCount: 5,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const result = originValueObject.std();

            expect(getObjectValue(result, true)).toStrictEqual(37.1877616144);
        });
    });

    describe('getNegative', () => {
        it('normal', () => {
            const result = originArrayValueObject.getNegative();

            expect(getObjectValue(result)).toStrictEqual([
                [-1, -2, -3, -4, -5],
                [-6, -7, -8, -9, -10],
                [-11, -12, -13, -14, -15],
            ]);
        });
    });

    describe('ValueObjectFactory', () => {
        it.each([
            ['12.50', 12.5],
            ['1.', 1],
            ['+.5', 0.5],
            ['007', 7],
            ['1.5e-2', 0.015],
            ['572363714.5093731', 572363714.509373],
            ['0.00001234567890123456', 0.0000123456789012345],
            ['2.2250738585072014E-308', 0],
        ])('parses decimal formula number literals: %s', (token, expected) => {
            const value = ValueObjectFactory.createNumberLiteral(token, DateSystem.Date1904);

            expect(value?.isNumber()).toBe(true);
            expect(value?.getValue()).toBe(expected);
            expect(value?.getDateSystem()).toBe(DateSystem.Date1904);
        });

        it.each(['', '0x10', '0b11', 'Infinity', '1e+', '1.2.3', '"12.50"'])(
            'rejects tokens outside decimal formula number syntax: %s',
            (token) => {
                expect(ValueObjectFactory.createNumberLiteral(token)).toBeNull();
            }
        );

        it('rejects long malformed number literals', () => {
            const token = `${'1'.repeat(32_000)}x`;

            expect(ValueObjectFactory.createNumberLiteral(token)).toBeNull();
        });

        it.each(['000123456', '123456789123456789'])(
            'preserves numeric cell text when formula literals are parsed separately: %s',
            (token) => {
                const value = ValueObjectFactory.create(token, true);

                expect(value.isString()).toBe(true);
                expect(value.getValue()).toBe(token);
            }
        );

        it('ValueObjectFactory create BooleanValueObject ', () => {
            let booleanValueObject = ValueObjectFactory.create(true);

            expect((booleanValueObject as BooleanValueObject).isBoolean()).toBeTruthy();

            booleanValueObject = ValueObjectFactory.create(false);

            expect((booleanValueObject as BooleanValueObject).isBoolean()).toBeTruthy();

            booleanValueObject = ValueObjectFactory.create('true');

            expect((booleanValueObject as BooleanValueObject).isBoolean()).toBeTruthy();

            booleanValueObject = ValueObjectFactory.create('false');

            expect((booleanValueObject as BooleanValueObject).isBoolean()).toBeTruthy();
            booleanValueObject = ValueObjectFactory.create('TRUE');

            expect((booleanValueObject as BooleanValueObject).isBoolean()).toBeTruthy();

            booleanValueObject = ValueObjectFactory.create('FALSE');

            expect((booleanValueObject as BooleanValueObject).isBoolean()).toBeTruthy();
        });
        it('ValueObjectFactory create NumberValueObject ', () => {
            let numberValueObject = ValueObjectFactory.create(1);

            expect((numberValueObject as NumberValueObject).isNumber()).toBeTruthy();

            numberValueObject = ValueObjectFactory.create(0);

            expect((numberValueObject as NumberValueObject).isNumber()).toBeTruthy();
            numberValueObject = ValueObjectFactory.create(-1);

            expect((numberValueObject as NumberValueObject).isNumber()).toBeTruthy();

            numberValueObject = ValueObjectFactory.create('1');

            expect((numberValueObject as NumberValueObject).isNumber()).toBeTruthy();

            numberValueObject = ValueObjectFactory.create(1e2);

            expect((numberValueObject as NumberValueObject).isNumber()).toBeTruthy();

            numberValueObject = ValueObjectFactory.create('1e2');

            expect((numberValueObject as NumberValueObject).isNumber()).toBeTruthy();
        });

        it('ValueObjectFactory create ArrayValueObject ', () => {
            let arrayValueObject = ValueObjectFactory.create('{1,2,3;4,5,6}');

            expect((arrayValueObject as ArrayValueObject).isArray()).toBeTruthy();

            arrayValueObject = ValueObjectFactory.create('{1,2,3;4,5,6}');

            expect((arrayValueObject as ArrayValueObject).isArray()).toBeTruthy();

            arrayValueObject = ValueObjectFactory.create(`{
                1 , 2;
                4 , 5
            }`);

            expect((arrayValueObject as ArrayValueObject).toValue()).toStrictEqual([
                [1, 2],
                [4, 5],
            ]);
        });

        it('ValueObjectFactory create StringValueObject ', () => {
            let stringValueObject = ValueObjectFactory.create('test');

            expect(stringValueObject.isString()).toBeTruthy();

            stringValueObject = ValueObjectFactory.create(' ');

            expect(stringValueObject.isString()).toBeTruthy();
        });

        it('Array constants preserve quoted numeric and date text', () => {
            const arrayValueObject = ValueObjectFactory.create('{"123";"2014-01-31"}') as ArrayValueObject;

            expect(arrayValueObject.toValue()).toStrictEqual([['123'], ['2014-01-31']]);
        });

        it('StringValueObject empty string converts to VALUE error for arithmetic coercion', () => {
            const number = StringValueObject.create('').convertToNumberObjectValue();

            expect(number.isError()).toBeTruthy();
            expect((number as ErrorValueObject).getErrorType()).toBe(ErrorType.VALUE);
        });

        it('ValueObjectFactory create ErrorValueObject ', () => {
            let errorValueObject = ValueObjectFactory.create(Number.NaN);

            expect(errorValueObject.isError()).toBeTruthy();

            errorValueObject = ValueObjectFactory.create(Number.POSITIVE_INFINITY);

            expect(errorValueObject.isError()).toBeTruthy();

            errorValueObject = ValueObjectFactory.create(Number.NEGATIVE_INFINITY);

            expect(errorValueObject.isError()).toBeTruthy();
        });
    });

    describe('Test DefaultValue', () => {
        it('After set defaultValue, use ', () => {
            const calculateValueList: Nullable<BaseValueObject>[][] = [[]];
            calculateValueList[0][1] = NumberValueObject.create(2);

            const arrayValueObject = ArrayValueObject.create({
                calculateValueList,
                rowCount: 2,
                columnCount: 2,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });

            arrayValueObject.setDefaultValue(BooleanValueObject.create(false));

            // getFirstCell
            expect(arrayValueObject.getFirstCell().getValue()).toStrictEqual(false);

            // getLastCell
            expect(arrayValueObject.getLastCell().getValue()).toStrictEqual(false);

            // iterator
            arrayValueObject.iterator(iterator);

            // iteratorReverse
            arrayValueObject.iteratorReverse(iterator);

            arrayValueObject.mapValue(mapValue);

            function iterator(valueObject: Nullable<BaseValueObject>, row: number, column: number) {
                if (!valueObject) {
                    return;
                }

                const value = valueObject.getValue();

                if (row === 0 && column === 0) {
                    expect(value).toStrictEqual(false);
                } else if (row === 0 && column === 1) {
                    expect(value).toStrictEqual(2);
                } else if (row === 1 && column === 0) {
                    expect(value).toStrictEqual(false);
                } else if (row === 1 && column === 1) {
                    expect(value).toStrictEqual(false);
                }
            }

            function mapValue(valueObject: Nullable<BaseValueObject>, row: number, column: number) {
                if (!valueObject) {
                    return ErrorValueObject.create(ErrorType.NA);
                }

                iterator(valueObject, row, column);

                return valueObject;
            }

            // flatten
            const flatten = arrayValueObject.flatten();
            expect(flatten.getFirstCell().getValue()).toStrictEqual(false);

            // slice
            const firstColumn = arrayValueObject.slice([0, 1], [0, 1]);
            if (!firstColumn) {
                throw new Error('firstColumn is null');
            }
            expect(firstColumn.getFirstCell().getValue()).toStrictEqual(false);

            // transpose
            const transpose = arrayValueObject.transpose();
            expect(transpose.getFirstCell().getValue()).toStrictEqual(false);
        });
    });
    describe('Test utils', () => {
        it('ArrayValueObject static createByArray', () => {
            const arrayValueObject = ArrayValueObject.createByArray([['cell1', 2, null], ['1', false, true]]);
            expect(arrayValueObject.toValue()).toStrictEqual([['cell1', 2, 0], [1, false, true]]);
        });
    });
});

describe('array ceiling', () => {
    const originArrayValueObject = ArrayValueObject.createByArray([
        [0.1234, 0.9876, 0.5432, 0.6789, 0.4567],
        [0.2345, 0.8765, 0.321, 0.7654, 0.5432],
        [0.3456, 0.7654, 0.2109, 0.6543, 0.6789],
    ]);

    it('pads a smaller precision matrix with errors', () => {
        const ceilArrayValueObject = ArrayValueObject.createByArray([
            [2, 3, 4],
            [1, 4, 2],
        ]);
        const result = originArrayValueObject.ceil(ceilArrayValueObject);

        expect(getObjectValue(result)).toStrictEqual([
            [0.13, 0.988, 0.5432, '#N/A', '#N/A'],
            [0.30000000000000004, 0.8765, 0.33, '#N/A', '#N/A'],
            ['#N/A', '#N/A', '#N/A', '#N/A', '#N/A'],
        ]);
    });

    it('broadcasts a row of precisions', () => {
        const ceilArrayValueObject = ArrayValueObject.createByArray([[2, 2, 2, 3, 3]]);
        const result = originArrayValueObject.ceil(ceilArrayValueObject);

        expect(getObjectValue(result)).toStrictEqual([
            [0.13, 0.99, 0.55, 0.679, 0.457],
            [0.24000000000000002, 0.88, 0.33, 0.766, 0.544],
            [0.35000000000000003, 0.77, 0.22, 0.655, 0.679],
        ]);
    });

    it('broadcasts a column of precisions', () => {
        const ceilArrayValueObject = ArrayValueObject.createByArray([[3], [2], [1]]);
        const result = originArrayValueObject.ceil(ceilArrayValueObject);

        expect(getObjectValue(result)).toStrictEqual([
            [0.124, 0.988, 0.544, 0.679, 0.457],
            [0.24000000000000002, 0.88, 0.33, 0.77, 0.55],
            [0.4, 0.7999999999999999, 0.30000000000000004, 0.7, 0.7],
        ]);
    });

    it('broadcasts a row of values', () => {
        const originArrayValueObject = ArrayValueObject.createByArray([[0.1234, 0.9876, 0.5432, 0.6789, 0.4567]]);
        const ceilArrayValueObject = ArrayValueObject.createByArray([
            [2, 2, 2, 3, 3],
            [3, 3, 3, 4, 4],
            [4, 4, 4, 5, 5],
        ]);
        const result = originArrayValueObject.ceil(ceilArrayValueObject);

        expect(getObjectValue(result)).toStrictEqual([
            [0.13, 0.99, 0.55, 0.679, 0.457],
            [0.124, 0.988, 0.544, 0.6789, 0.4567],
            [0.1234, 0.9876, 0.5432, 0.6789, 0.4567],
        ]);
    });

    it('broadcasts a column of values', () => {
        const originArrayValueObject = ArrayValueObject.createByArray([[0.1234], [0.2345], [0.3456]]);
        const ceilArrayValueObject = ArrayValueObject.createByArray([
            [2, 2, 2, 3, 3],
            [3, 3, 3, 4, 4],
            [4, 4, 4, 5, 5],
        ]);
        const result = originArrayValueObject.ceil(ceilArrayValueObject);

        expect(getObjectValue(result)).toStrictEqual([
            [0.13, 0.13, 0.13, 0.124, 0.124],
            [0.23500000000000001, 0.23500000000000001, 0.23500000000000001, 0.2345, 0.2345],
            [0.3456, 0.3456, 0.3456, 0.3456, 0.3456],
        ]);
    });

    it('coerces array values with scalar precision', () => {
        const originArrayValueObject = ArrayValueObject.createByArray([
            [1, ' ', 1.23, true, false],
            [0, '100', '2.34', 'test', -3],
        ]);
        const ceilValueObject = NumberValueObject.create(1);
        const result = originArrayValueObject.ceil(ceilValueObject);

        expect(getObjectValue(result)).toStrictEqual([
            [1, '#VALUE!', 1.3, 1, 0],
            [0, 100, 2.4, '#VALUE!', -3],
        ]);
    });

    it('coerces array precisions for a scalar value', () => {
        const originValueObject = NumberValueObject.create(1);
        const ceilArrayValueObject = ArrayValueObject.createByArray([
            [1, ' ', 1.23, true, false],
            [0, '100', '2.34', 'test', -3],
        ]);
        const result = originValueObject.ceil(ceilArrayValueObject);

        expect(getObjectValue(result, true)).toStrictEqual([
            [1, '#VALUE!', 1, 1, 1],
            [1, 1, 1, '#VALUE!', 1000],
        ]);
    });
});

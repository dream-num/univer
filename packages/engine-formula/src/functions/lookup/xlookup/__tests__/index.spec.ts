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
import type { ExcelConcatenate } from '../../../text/concatenate';
import type { Xlookup } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject } from '../../../../engine/value-object/array-value-object';
import { BaseValueObject, ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { FUNCTION_NAMES_TEXT } from '../../../text/function-names';
import { getObjectValue } from '../../../util';
import { FUNCTION_NAMES_LOOKUP } from '../../function-names';

describe('XLOOKUP Excel regex and option validation', () => {
    let testFunction: Xlookup;
    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_LOOKUP.XLOOKUP);
    });

    it.each([
        { pattern: '^G', match: 3, search: 1, expected: 1 },
        { pattern: '^G', match: 3, search: -1, expected: 3 },
        { pattern: '^g', match: 3, search: 1, expected: 2 },
        { pattern: '(?i)^g', match: 3, search: -1, expected: 3 },
        { pattern: '[', match: 3, search: 1, expected: ErrorType.VALUE },
        { pattern: '^G', match: 3, search: 2, expected: ErrorType.VALUE },
        { pattern: 'Gizmo', match: 5, search: 1, expected: ErrorType.VALUE },
        { pattern: 'Gizmo', match: 0, search: 5, expected: ErrorType.VALUE },
    ])('matches Excel for $pattern / $match / $search', ({ pattern, match, search, expected }) => {
        const result = testFunction.calculate(
            StringValueObject.create(pattern),
            ArrayValueObject.create('{"Gizmo";"gadget";"GADGET"}'),
            ArrayValueObject.create('{1;2;3}'),
            NullValueObject.create(),
            NumberValueObject.create(match),
            NumberValueObject.create(search)
        );
        expect(getObjectValue(result)).toBe(expected);
    });
});

const arrayValueObject1 = ArrayValueObject.create(/*ts*/ `{
    1, "First", 100, 89;
    2, "Second", 68, 66;
    3, "Third", 100, 75;
    4, "Fourth", 93, 70;
    5, "Fifth", 87, 69;
    6, "Sixth", 96, 82
}`);

const arrayValueObject2 = ArrayValueObject.create(/*ts*/ `{
    6, "Sixth";
    1, "First";
    4, "Fourth"
}`);

const arrayValueObject3 = ArrayValueObject.create(/*ts*/ `{
    0, 500;
    101, 800;
    301, 1000;
    1000, 3000
}`);

const arrayValueObject4 = ArrayValueObject.create(/*ts*/ `{
    701, 3000;
    201, 800;
    401, 2000;
    901, 5000;
    501, 2300;
    1000, 6000;
    601, 2900;
    1, 500;
    201, 1200;
    101, 1700;
    801, 3500
}`);

const arrayValueObject5 = ArrayValueObject.create(/*ts*/ `{
    Red, 15;
    Blue, 16;
    Red, 17;
    Blue, 16.5;
    Gray, 28;
    Blue, 29;
    Black, 30;
    Black, 25;
    Gray, 26;
    Black2, 25;
    Red, 34
}`);

describe('Test xlookup', () => {
    let testFunction: Xlookup;

    beforeEach(() => {
        testFunction = getRegisteredFunction(FUNCTION_NAMES_LOOKUP.XLOOKUP);
    });

    describe('Not-found handling', () => {
        it.each([
            [0, 1],
            [0, -1],
            [-1, 1],
            [1, -1],
            [0, 2],
            [0, -2],
            [-1, 2],
            [1, -2],
        ])('preserves matched errors with match_mode %i and search_mode %i', (matchMode, searchMode) => {
            const lookupArray = ArrayValueObject.create(searchMode === -2 ? '{3;2;1}' : '{1;2;3}');
            for (const error of [ErrorType.DIV_BY_ZERO, ErrorType.NA]) {
                const returnArray = ArrayValueObject.create(`{${error};${error};${error}}`);
                for (const fallback of [undefined, StringValueObject.create('missing')]) {
                    const result = testFunction.calculate(
                        NumberValueObject.create(2),
                        lookupArray,
                        returnArray,
                        fallback,
                        NumberValueObject.create(matchMode),
                        NumberValueObject.create(searchMode)
                    );
                    expect(result.isError()).toBe(true);
                    expect(result.getValue()).toBe(error);
                }
            }
        });

        it('preserves errors returned by an approximate match rather than an exact match', () => {
            const result = testFunction.calculate(
                NumberValueObject.create(2),
                ArrayValueObject.create('{1;3}'),
                ArrayValueObject.create('{10;#DIV/0!}'),
                StringValueObject.create('missing'),
                NumberValueObject.create(1)
            );
            expect(result.getValue()).toBe(ErrorType.DIV_BY_ZERO);
        });

        it('reads ? and * as ordinary characters in exact match mode', () => {
            const lookupArray = ArrayValueObject.create('{"ab";"a?";"banana";"b*"}');
            const returnArray = ArrayValueObject.create('{1;2;3;4}');
            const cases: [string, number, number | string][] = [
                ['a?', 0, 2],
                ['A?', 0, 2],
                ['b*', 0, 4],
                ['c*', 0, 'missing'],
                ['a?', 2, 1],
                ['b*', 2, 3],
            ];
            for (const [lookup, matchMode, expected] of cases) {
                const result = testFunction.calculate(
                    StringValueObject.create(lookup),
                    lookupArray,
                    returnArray,
                    StringValueObject.create('missing'),
                    NumberValueObject.create(matchMode)
                );
                expect(result.getValue()).toBe(expected);
            }
        });

        it('reads ? and * as ordinary characters in the exact part of match modes -1 and 1', () => {
            const lookupArray = ArrayValueObject.create('{"ab";"a?";"banana";"b*"}');
            const returnArray = ArrayValueObject.create('{1;2;3;4}');
            const cases: [string, number, ArrayValueObject, ArrayValueObject, number | string][] = [
                ['a?', -1, lookupArray, returnArray, 2],
                ['a?', 1, lookupArray, returnArray, 2],
                ['B*', -1, lookupArray, returnArray, 4],
                ['b*', 1, lookupArray, returnArray, 4],
                // No literal "b*": "apple" is the next smaller item, and "banana" is not an exact match.
                ['b*', -1, ArrayValueObject.create('{"apple";"banana"}'), ArrayValueObject.create('{1;2}'), 1],
            ];
            for (const [lookup, matchMode, lookups, returns, expected] of cases) {
                const result = testFunction.calculate(
                    StringValueObject.create(lookup),
                    lookups,
                    returns,
                    StringValueObject.create('missing'),
                    NumberValueObject.create(matchMode)
                );
                expect(result.getValue()).toBe(expected);
            }
        });

        it('orders the fallback candidates of match modes -1 and 1 by value', () => {
            const cases: [string, number, ArrayValueObject, ArrayValueObject, number | string][] = [
                // The nearest smaller or larger item by text order, not the first candidate found.
                ['c', -1, ArrayValueObject.create('{"a";"b"}'), ArrayValueObject.create('{1;2}'), 2],
                ['c', 1, ArrayValueObject.create('{"a";"b"}'), ArrayValueObject.create('{1;2}'), 'missing'],
                ['dog', -1, ArrayValueObject.create('{"ant";"cat"}'), ArrayValueObject.create('{1;2}'), 2],
                // ? and * are ordinary characters, and "b!" < "b?" < "b0" in text order.
                ['b?', -1, ArrayValueObject.create('{"b!";"b0"}'), ArrayValueObject.create('{1;2}'), 1],
                ['b?', 1, ArrayValueObject.create('{"b!";"b0"}'), ArrayValueObject.create('{1;2}'), 2],
                ['b?', -1, ArrayValueObject.create('{"b0";"b!"}'), ArrayValueObject.create('{1;2}'), 2],
                ['b?', 1, ArrayValueObject.create('{"b0";"b1"}'), ArrayValueObject.create('{1;2}'), 1],
                ['b?', -1, ArrayValueObject.create('{"b0";"b1"}'), ArrayValueObject.create('{1;2}'), 'missing'],
                ['c*', -1, ArrayValueObject.create('{"a";"b"}'), ArrayValueObject.create('{1;2}'), 2],
                ['a*', -1, ArrayValueObject.create('{"ab";"zz"}'), ArrayValueObject.create('{1;2}'), 'missing'],
                ['a*c', -1, ArrayValueObject.create('{"abc";"abd"}'), ArrayValueObject.create('{1;2}'), 'missing'],
            ];
            for (const [lookup, matchMode, lookups, returns, expected] of cases) {
                const result = testFunction.calculate(
                    StringValueObject.create(lookup),
                    lookups,
                    returns,
                    StringValueObject.create('missing'),
                    NumberValueObject.create(matchMode)
                );
                expect(result.getValue()).toBe(expected);
            }
        });

        it('reads a single wildcard character and a tilde literally, and keeps match mode 2 wildcards', () => {
            const cases: [string, string, number | string][] = [
                ['~~', '{"~";"~~"}', 2],
                ['?', '{"a";"?"}', 2],
                ['~*', '{"*";"~*"}', 2],
                ['a?c', '{"abc";"a?c"}', 2],
                ['b*', '{"apple";"banana"}', 'missing'],
            ];
            for (const [lookup, lookups, expected] of cases) {
                const result = testFunction.calculate(
                    StringValueObject.create(lookup),
                    ArrayValueObject.create(lookups),
                    ArrayValueObject.create('{1;2}'),
                    StringValueObject.create('missing')
                );
                expect(result.getValue()).toBe(expected);
            }

            // Match mode 2 still reads a tilde escape as the wildcard character.
            const wildcard = testFunction.calculate(
                StringValueObject.create('~*'),
                ArrayValueObject.create('{"*";"~*"}'),
                ArrayValueObject.create('{1;2}'),
                StringValueObject.create('missing'),
                NumberValueObject.create(2)
            );
            expect(wildcard.getValue()).toBe(1);
            const reverse = testFunction.calculate(
                StringValueObject.create('~~*'),
                ArrayValueObject.create('{"~*","~last"}'),
                ArrayValueObject.create('{1,2}'),
                StringValueObject.create('missing'),
                NumberValueObject.create(2),
                NumberValueObject.create(-1)
            );
            expect(reverse.getValue()).toBe(2);
        });

        it('keeps the first fallback candidate in the search direction', () => {
            const lookupArray = ArrayValueObject.create('{"b";"b"}');
            const returnArray = ArrayValueObject.create('{1;2}');
            const forward = testFunction.calculate(
                StringValueObject.create('c'),
                lookupArray,
                returnArray,
                StringValueObject.create('missing'),
                NumberValueObject.create(-1)
            );
            expect(forward.getValue()).toBe(1);

            const reverse = testFunction.calculate(
                StringValueObject.create('c'),
                lookupArray,
                returnArray,
                StringValueObject.create('missing'),
                NumberValueObject.create(-1),
                NumberValueObject.create(-1)
            );
            expect(reverse.getValue()).toBe(2);
        });

        it('preserves errors returned by a wildcard match', () => {
            const lookupArray = ArrayValueObject.create('{"alpha";"beta"}');
            const returnArray = ArrayValueObject.create('{#DIV/0!;#N/A}');
            for (const [lookup, expected] of [['a*', ErrorType.DIV_BY_ZERO], ['b*', ErrorType.NA]]) {
                const result = testFunction.calculate(
                    StringValueObject.create(lookup),
                    lookupArray,
                    returnArray,
                    StringValueObject.create('missing'),
                    NumberValueObject.create(2)
                );
                expect(result.getValue()).toBe(expected);
            }
        });

        it.each([
            [false, -1],
            [false, 1],
            [true, -1],
            [true, 1],
        ] as const)('returns zero for an approximate match to a blank, horizontal=%s and match_mode=%i', (horizontal, matchMode) => {
            const lookupArray = ArrayValueObject.create(horizontal ? '{1,3}' : '{1;3}');
            const returnArray = ArrayValueObject.createByArray(horizontal ? [[null, null]] : [[null], [null]]);
            for (const fallback of [undefined, StringValueObject.create('missing'), ErrorValueObject.create(ErrorType.REF)]) {
                const result = testFunction.calculate(
                    NumberValueObject.create(2),
                    lookupArray,
                    returnArray,
                    fallback,
                    NumberValueObject.create(matchMode)
                );
                expect(result.isNumber()).toBe(true);
                expect(result.getValue()).toBe(0);
            }
        });

        it.each([
            [0, 1, 4],
            [0, -1, 4],
            [-1, 1, 0],
            [1, -1, 4],
            [0, 2, 4],
            [0, -2, 4],
            [-1, 2, 0],
            [1, -2, 4],
        ])('applies fallback only on a miss with match_mode %i and search_mode %i', (matchMode, searchMode, lookup) => {
            const lookupArray = ArrayValueObject.create(searchMode === -2 ? '{3;2;1}' : '{1;2;3}');
            const returnArray = ArrayValueObject.create('{10;20;30}');
            for (const fallback of [undefined, StringValueObject.create('missing')]) {
                const result = testFunction.calculate(
                    NumberValueObject.create(lookup),
                    lookupArray,
                    returnArray,
                    fallback,
                    NumberValueObject.create(matchMode),
                    NumberValueObject.create(searchMode)
                );
                expect(result.getValue()).toBe(fallback?.getValue() ?? ErrorType.NA);
            }
        });

        it.each([false, true])('handles matched errors and misses with a multi-cell return, horizontal=%s', (horizontal) => {
            const lookupArray = ArrayValueObject.create(horizontal ? '{1,2}' : '{1;2}');
            const returnArray = ArrayValueObject.create(horizontal ? '{#DIV/0!,20;#N/A,200}' : '{#DIV/0!,#N/A;20,200}');
            const result = testFunction.calculate(NumberValueObject.create(1), lookupArray, returnArray, StringValueObject.create('missing'));
            expect(getObjectValue(result)).toStrictEqual(horizontal ? [[ErrorType.DIV_BY_ZERO], [ErrorType.NA]] : [[ErrorType.DIV_BY_ZERO, ErrorType.NA]]);

            for (const fallback of [undefined, StringValueObject.create('missing'), ErrorValueObject.create(ErrorType.REF)]) {
                const missing = testFunction.calculate(NumberValueObject.create(3), lookupArray, returnArray, fallback);
                expect(missing.getValue()).toBe(fallback?.getValue() ?? ErrorType.NA);
            }
        });

        it.each(['{1;2;3;4}', '{1,2;3,4}'])('handles errors and misses within lookup arrays %s', (lookup) => {
            const result = testFunction.calculate(
                ArrayValueObject.create(lookup),
                ArrayValueObject.create('{1;2;3}'),
                ArrayValueObject.create('{#DIV/0!;20;#N/A}'),
                StringValueObject.create('missing')
            );
            expect(getObjectValue(result)).toStrictEqual(lookup.includes(',')
                ? [[ErrorType.DIV_BY_ZERO, 20], [ErrorType.NA, 'missing']]
                : [[ErrorType.DIV_BY_ZERO], [20], [ErrorType.NA], ['missing']]);
        });

        it('propagates errors in the lookup values instead of using fallback', () => {
            const result = testFunction.calculate(
                ArrayValueObject.create('{1;#REF!}'),
                ArrayValueObject.create('{1;2}'),
                ArrayValueObject.create('{10;20}'),
                StringValueObject.create('missing')
            );
            expect(getObjectValue(result)).toStrictEqual([[10], [ErrorType.REF]]);
        });

        it.each([false, true])('propagates lookup errors from a scalar or single-cell array, array=%s', (asArray) => {
            for (const error of [ErrorType.REF, ErrorType.NA, ErrorType.DIV_BY_ZERO]) {
                const lookup = asArray ? ArrayValueObject.create(`{${error}}`) : ErrorValueObject.create(error);
                const result = testFunction.calculate(
                    lookup,
                    ArrayValueObject.create('{1;2}'),
                    ArrayValueObject.create('{10;20}'),
                    StringValueObject.create('missing')
                );
                expect(result.isError()).toBe(true);
                expect(result.getValue()).toBe(error);
            }
        });

        it.each([2, -2])('uses the matched column in a horizontal binary search, search_mode=%i', (searchMode) => {
            const lookupArray = ArrayValueObject.create(searchMode === 2 ? '{1,2,3}' : '{3,2,1}');
            const returnArray = ArrayValueObject.create(searchMode === 2
                ? '{10,#DIV/0!,30;100,#N/A,300}'
                : '{30,#DIV/0!,10;300,#N/A,100}');
            const fallback = StringValueObject.create('missing');
            const matchMode = NumberValueObject.create(0);
            const search = NumberValueObject.create(searchMode);

            const scalarResult = testFunction.calculate(NumberValueObject.create(1), lookupArray, returnArray.slice([0, 1])!, fallback, matchMode, search);
            expect(scalarResult.getValue()).toBe(10);
            const scalarError = testFunction.calculate(NumberValueObject.create(2), lookupArray, returnArray.slice([0, 1])!, fallback, matchMode, search);
            expect(scalarError.getValue()).toBe(ErrorType.DIV_BY_ZERO);

            const expandedResult = testFunction.calculate(NumberValueObject.create(1), lookupArray, returnArray, fallback, matchMode, search);
            expect(getObjectValue(expandedResult)).toStrictEqual([[10], [100]]);
            const expandedError = testFunction.calculate(NumberValueObject.create(2), lookupArray, returnArray, fallback, matchMode, search);
            expect(getObjectValue(expandedError)).toStrictEqual([[ErrorType.DIV_BY_ZERO], [ErrorType.NA]]);

            for (const ifNotFound of [undefined, fallback]) {
                const missing = testFunction.calculate(NumberValueObject.create(4), lookupArray, returnArray, ifNotFound, matchMode, search);
                expect(missing.getValue()).toBe(ifNotFound?.getValue() ?? ErrorType.NA);
            }
        });

        it('preserves the lookup vector shape when searching a horizontal array', () => {
            const result = testFunction.calculate(
                ArrayValueObject.create('{3,1,4,2}'),
                ArrayValueObject.create('{1,2,3}'),
                ArrayValueObject.create('{10,#DIV/0!,30;100,200,300}'),
                StringValueObject.create('missing')
            );
            expect(getObjectValue(result)).toStrictEqual([[30, 10, 'missing', ErrorType.DIV_BY_ZERO]]);
        });

        it.each([
            [0, 1],
            [0, 2],
            [-1, 1],
        ])('returns zero for a matched native null return value, match_mode=%i and search_mode=%i', (matchMode, searchMode) => {
            const returnArray = ArrayValueObject.createByArray([[10], [20], [30]]);
            returnArray.set(1, 0, null);
            const result = testFunction.calculate(
                NumberValueObject.create(2),
                ArrayValueObject.create('{1;2;3}'),
                returnArray,
                StringValueObject.create('missing'),
                NumberValueObject.create(matchMode),
                NumberValueObject.create(searchMode)
            );
            expect(result.isNumber()).toBe(true);
            expect(result.getValue()).toBe(0);
        });

        it('uses the default forward direction for an explicitly blank search mode', () => {
            const result = testFunction.calculate(
                NumberValueObject.create(1),
                ArrayValueObject.create('{1;1}'),
                ArrayValueObject.create('{10;20}'),
                StringValueObject.create('missing'),
                NumberValueObject.create(0),
                NullValueObject.create()
            );
            expect(result.getValue()).toBe(10);
        });

        it.each([
            ['{1,2;3,4}', '{10,20;30,40}'],
            ['{1,2}', '{10,20,30}'],
            ['{1;2}', '{10;20;30}'],
        ])('rejects incompatible lookup and return ranges: %s / %s', (lookup, result) => {
            const value = testFunction.calculate(
                NumberValueObject.create(1),
                ArrayValueObject.create(lookup),
                ArrayValueObject.create(result),
                StringValueObject.create('missing')
            );
            expect(value.getValue()).toBe(ErrorType.VALUE);
        });
    });

    describe('The value of the lookup', () => {
        it('Search normal', async () => {
            const resultObject = testFunction.calculate(
                StringValueObject.create('Second'),
                arrayValueObject1.slice(undefined, [1, 2])!,
                arrayValueObject1.slice(undefined, [3, 4])!
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('66');
        });

        it('Search normal2', async () => {
            const resultObject = testFunction.calculate(
                StringValueObject.create('Second'),
                arrayValueObject1.slice(undefined, [1, 2])!,
                arrayValueObject1.slice(undefined, [0, 1])!
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('2');
        });

        it('Search horizon', async () => {
            const resultObject = testFunction.calculate(
                StringValueObject.create('Second'),
                arrayValueObject1.transpose().slice([1, 2])!,
                arrayValueObject1.transpose().slice([0, 1])!
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('2');
        });

        it('Blank return cell should be returned as zero', async () => {
            const tableArray = ArrayValueObject.createByArray([
                ['A', null],
            ]);

            const resultObject = testFunction.calculate(
                StringValueObject.create('A'),
                tableArray.slice(undefined, [0, 1])!,
                tableArray.slice(undefined, [1, 2])!
            ) as BaseValueObject;

            expect(getObjectValue(resultObject)).toBe(0);
        });

        it('Blank lookup value should match a blank cell', () => {
            const lookupArray = ArrayValueObject.createByArray([
                [null],
                ['key'],
            ]);
            const returnArray = ArrayValueObject.createByArray([
                ['blank-match'],
                ['key-match'],
            ]);

            const resultObject = testFunction.calculate(
                NullValueObject.create(),
                lookupArray,
                returnArray
            ) as BaseValueObject;

            expect(getObjectValue(resultObject)).toBe('blank-match');
        });

        it('keeps blank, numeric zero, text zero, and empty text distinct', () => {
            const lookupArray = ArrayValueObject.create({
                calculateValueList: [
                    [NullValueObject.create()],
                    [NumberValueObject.create(0)],
                    [StringValueObject.create('0')],
                    [StringValueObject.create('')],
                ],
                rowCount: 4,
                columnCount: 1,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
            const returnArray = ArrayValueObject.createByArray([
                ['blank'],
                ['zero'],
                ['zero-text'],
                ['empty-text'],
            ]);

            expect(getObjectValue(testFunction.calculate(
                NumberValueObject.create(0),
                lookupArray,
                returnArray
            ))).toBe('zero');
            expect(getObjectValue(testFunction.calculate(
                StringValueObject.create('0'),
                lookupArray,
                returnArray
            ))).toBe('zero-text');
            expect(getObjectValue(testFunction.calculate(
                StringValueObject.create(''),
                lookupArray,
                returnArray
            ))).toBe('empty-text');
        });

        it('Search array', async () => {
            const resultObject = testFunction.calculate(
                arrayValueObject2.slice(undefined, [1, 2])!,
                arrayValueObject1.slice(undefined, [1, 2])!,
                arrayValueObject1.slice(undefined, [3, 4])!
            ) as BaseValueObject;
            expect(getObjectValue(resultObject)).toStrictEqual([
                [82],
                [89],
                [70],
            ]);
        });

        it('Reference-derived lookup array should use legacy implicit intersection', async () => {
            const positionedFunction = getRegisteredFunction<Xlookup>(FUNCTION_NAMES_LOOKUP.XLOOKUP);
            positionedFunction.setRefInfo('unit', 'summary', 2, 5);

            const lookupValue = ArrayValueObject.createByArray([
                ['A'],
                ['B'],
                ['C'],
            ]);
            lookupValue.setUnitId('unit');
            lookupValue.setSheetId('source');
            lookupValue.setCurrent(1, 1);

            const resultObject = positionedFunction.calculate(
                lookupValue,
                ArrayValueObject.createByArray([
                    ['A'],
                    ['B'],
                    ['C'],
                ]),
                ArrayValueObject.createByArray([
                    [10],
                    [20],
                    [30],
                ])
            );
            if (!(resultObject instanceof BaseValueObject)) {
                throw new TypeError('Expected XLOOKUP to return a value object');
            }

            expect(getObjectValue(resultObject)).toBe(20);
        });

        it.each([
            ['{1,2,3}', 8, 2, 20],
            ['{1,2;3,4}', 2, 2, 40],
            ['{1,2;3,4}', 3, 3, ErrorType.VALUE],
        ] as const)('uses legacy implicit intersection for a positioned lookup %s at (%i, %i)', (lookup, row, column, expected) => {
            const positionedFunction = getRegisteredFunction<Xlookup>(FUNCTION_NAMES_LOOKUP.XLOOKUP);
            positionedFunction.setRefInfo('unit', 'summary', row, column);
            const lookupValue = ArrayValueObject.create(lookup);
            lookupValue.setUnitId('unit');
            lookupValue.setSheetId('source');
            lookupValue.setCurrent(1, 1);

            const result = positionedFunction.calculate(
                lookupValue,
                ArrayValueObject.create('{1;2;3;4}'),
                ArrayValueObject.create('{10;20;30;40}'),
                StringValueObject.create('missing')
            );
            expect(result.getValue()).toBe(expected);
        });

        it('Reference-derived lookup array should stay an array in a dynamic array formula', async () => {
            const positionedFunction = getRegisteredFunction<Xlookup>(FUNCTION_NAMES_LOOKUP.XLOOKUP);
            positionedFunction.setRefInfo('unit', 'summary', 2, 5, 3, 1);

            const lookupValue = ArrayValueObject.createByArray([
                ['A'],
                ['B'],
                ['C'],
            ]);
            lookupValue.setUnitId('unit');
            lookupValue.setSheetId('source');
            lookupValue.setCurrent(1, 1);

            const resultObject = positionedFunction.calculate(
                lookupValue,
                ArrayValueObject.createByArray([
                    ['A'],
                    ['B'],
                    ['C'],
                ]),
                ArrayValueObject.createByArray([
                    [10],
                    [20],
                    [30],
                ])
            );
            if (!(resultObject instanceof BaseValueObject)) {
                throw new TypeError('Expected XLOOKUP to return a value object');
            }

            expect(getObjectValue(resultObject)).toStrictEqual([
                [10],
                [20],
                [30],
            ]);
        });

        it('Reference-derived single-cell lookup value should use the cell value directly', async () => {
            const positionedFunction = getRegisteredFunction<Xlookup>(FUNCTION_NAMES_LOOKUP.XLOOKUP);
            positionedFunction.setRefInfo('unit', 'summary', 8, 6);

            const lookupValue = ArrayValueObject.createByArray([['B']]);
            lookupValue.setUnitId('unit');
            lookupValue.setSheetId('source');
            lookupValue.setCurrent(8, 1);

            const resultObject = positionedFunction.calculate(
                lookupValue,
                ArrayValueObject.createByArray([
                    ['A'],
                    ['B'],
                    ['C'],
                ]),
                ArrayValueObject.createByArray([
                    [10],
                    [20],
                    [30],
                ])
            ) as BaseValueObject;

            expect(getObjectValue(resultObject)).toBe(20);
        });

        it('Reference-derived concatenated lookup array should use legacy implicit intersection', async () => {
            const positionedFunction = getRegisteredFunction<Xlookup>(FUNCTION_NAMES_LOOKUP.XLOOKUP);
            positionedFunction.setRefInfo('unit', 'scorecard', 1, 3);

            const laneIds = ArrayValueObject.createByArray([
                ['L001'],
                ['L002'],
                ['L003'],
            ]);
            laneIds.setUnitId('unit');
            laneIds.setSheetId('shipments');
            laneIds.setCurrent(1, 5);

            const modes = ArrayValueObject.createByArray([
                ['Ground'],
                ['Air'],
                ['Ground'],
            ]);
            modes.setUnitId('unit');
            modes.setSheetId('shipments');
            modes.setCurrent(1, 6);

            const concatenateFunction = getRegisteredFunction<ExcelConcatenate>(FUNCTION_NAMES_TEXT.CONCATENATE);
            const lookupValue = concatenateFunction.calculate(
                concatenateFunction.calculate(laneIds, StringValueObject.create('|')),
                modes
            );

            const resultObject = positionedFunction.calculate(
                lookupValue,
                ArrayValueObject.createByArray([
                    ['L001|Ground'],
                    ['L002|Air'],
                    ['L003|Ground'],
                ]),
                ArrayValueObject.createByArray([
                    [0.45],
                    [1.2],
                    [0.5],
                ])
            ) as BaseValueObject;

            expect(getObjectValue(resultObject)).toBe(0.45);
        });

        it('Search across multiple columns', async () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(5),
                arrayValueObject1.slice(undefined, [0, 1])!,
                arrayValueObject1.slice(undefined, [1])!
            ) as BaseValueObject;
            expect(getObjectValue(resultObject)).toStrictEqual([
                ['Fifth', 87, 69],
            ]);
        });
    });

    describe('Approximate match test', () => {
        it('Approximate match1', async () => {
            const resultObject = testFunction.calculate(
                StringValueObject.create('s*'),
                arrayValueObject1.slice(undefined, [1, 2])!,
                arrayValueObject1.slice(undefined, [3, 4])!,
                NullValueObject.create(),
                NumberValueObject.create(2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('66');
        });

        it('Approximate asc', async () => {
            const resultObject = testFunction.calculate(
                StringValueObject.create('???th'),
                arrayValueObject1.slice(undefined, [1, 2])!,
                arrayValueObject1.slice(undefined, [3, 4])!,
                NullValueObject.create(),
                NumberValueObject.create(2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('69');
        });

        it('Approximate desc', async () => {
            const resultObject = testFunction.calculate(
                StringValueObject.create('???th'),
                arrayValueObject1.slice(undefined, [1, 2])!,
                arrayValueObject1.slice(undefined, [3, 4])!,
                NullValueObject.create(),
                NumberValueObject.create(2),
                NumberValueObject.create(-1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('82');
        });

        it('match_mode is -1', async () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(110),
                arrayValueObject3.slice(undefined, [0, 1])!,
                arrayValueObject3.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(-1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('800');
        });

        it('keeps the first duplicate approximate candidate in forward search', () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(3),
                ArrayValueObject.createByArray([[1], [2], [2], [4], [7]]),
                ArrayValueObject.createByArray([['one'], ['two-first'], ['two-last'], ['four'], ['seven']]),
                NullValueObject.create(),
                NumberValueObject.create(-1)
            );

            expect(getObjectValue(resultObject)).toBe('two-first');
        });

        it('match_mode 1', async () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(110),
                arrayValueObject3.slice(undefined, [0, 1])!,
                arrayValueObject3.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('1000');
        });

        it('match_mode binary asc', async () => {
            // match_mode 0
            let resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(0),
                NumberValueObject.create(2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject)).toBe(ErrorType.NA);

            // match_mode 0 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(0),
                NumberValueObject.create(2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject)).toBe(ErrorType.NA);

            // match_mode -1
            resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(-1),
                NumberValueObject.create(2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('2000');

            // match_mode -1 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(-1),
                NumberValueObject.create(2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject)).toBe(ErrorType.NA);

            // match_mode 1
            resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(1),
                NumberValueObject.create(2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('5000');

            // match_mode 1 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(1),
                NumberValueObject.create(2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('3000');

            // match_mode 2
            resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(2),
                NumberValueObject.create(2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe(ErrorType.VALUE);

            // match_mode 2 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(2),
                NumberValueObject.create(2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe(ErrorType.VALUE);
        });

        it('match_mode binary desc', async () => {
            // match_mode 0
            let resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(0),
                NumberValueObject.create(-2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject)).toBe(ErrorType.NA);

            // match_mode 0, matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(0),
                NumberValueObject.create(-2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('1200');

            // match_mode -1
            resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(-1),
                NumberValueObject.create(-2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('2900');

            // match_mode -1 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(-1),
                NumberValueObject.create(-2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('1200');

            // match_mode 1
            resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(1),
                NumberValueObject.create(-2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('6000');

            // match_mode 1 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(1),
                NumberValueObject.create(-2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('1200');

            // match_mode 2
            resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(2),
                NumberValueObject.create(-2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe(ErrorType.VALUE);

            // match_mode 2 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(2),
                NumberValueObject.create(-2)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe(ErrorType.VALUE);
        });

        it('match_mode search first-to-last', async () => {
            // match_mode 0
            let resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(0),
                NumberValueObject.create(1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject)).toBe(ErrorType.NA);

            // match_mode 0 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(0),
                NumberValueObject.create(1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('800');

            // match_mode -1
            resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(-1),
                NumberValueObject.create(1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('2900');

            // match_mode -1 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(-1),
                NumberValueObject.create(1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('800');

            // match_mode 1
            resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(1),
                NumberValueObject.create(1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('3000');

            // match_mode 1 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(1),
                NumberValueObject.create(1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('800');

            // match_mode 2
            resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(2),
                NumberValueObject.create(1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject)).toBe(ErrorType.NA);

            // match_mode 2 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(2),
                NumberValueObject.create(1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('800');
        });

        it('match_mode search last-to-first', async () => {
            // match_mode 0
            let resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(0),
                NumberValueObject.create(-1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject)).toBe(ErrorType.NA);

            // match_mode 0 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(0),
                NumberValueObject.create(-1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('1200');

            // match_mode -1
            resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(-1),
                NumberValueObject.create(-1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('2900');

            // match_mode -1 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(-1),
                NumberValueObject.create(-1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('1200');

            // match_mode 1
            resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(1),
                NumberValueObject.create(-1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('3000');

            // match_mode 1 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(1),
                NumberValueObject.create(-1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('1200');

            // match_mode 2
            resultObject = testFunction.calculate(
                NumberValueObject.create(660),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(2),
                NumberValueObject.create(-1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject)).toBe(ErrorType.NA);

            // match_mode 2 matched
            resultObject = testFunction.calculate(
                NumberValueObject.create(201),
                arrayValueObject4.slice(undefined, [0, 1])!,
                arrayValueObject4.slice(undefined, [1])!,
                NullValueObject.create(),
                NumberValueObject.create(2),
                NumberValueObject.create(-1)
            ) as BaseValueObject;
            expect(getObjectValue(resultObject).toString()).toBe('1200');
        });
    });

    describe('More test', () => {
        it('MatchMode and searchMode default value test', async () => {
            const lookupValue = NumberValueObject.create(25);
            const lookupArray = arrayValueObject5.slice(undefined, [1])!;
            const returnArray = arrayValueObject5.slice(undefined, [0, 1])!;
            const nullObject = NullValueObject.create();
            const matchMode = NumberValueObject.create(0);
            const searchMode = NumberValueObject.create(1);
            const searchMode2 = NumberValueObject.create(-1);

            const result = testFunction.calculate(lookupValue, lookupArray, returnArray);
            expect(getObjectValue(result)).toBe('Black');

            const result2 = testFunction.calculate(lookupValue, lookupArray, returnArray, nullObject, matchMode);
            expect(getObjectValue(result2)).toBe('Black');

            const result3 = testFunction.calculate(lookupValue, lookupArray, returnArray, nullObject, nullObject, searchMode);
            expect(getObjectValue(result3)).toBe('Black');

            const result4 = testFunction.calculate(lookupValue, lookupArray, returnArray, nullObject, nullObject, searchMode2);
            expect(getObjectValue(result4)).toBe('Black2');
        });

        it('MatchMode and searchMode is error', async () => {
            const lookupValue = NumberValueObject.create(25);
            const lookupArray = arrayValueObject5.slice(undefined, [1])!;
            const returnArray = arrayValueObject5.slice(undefined, [0, 1])!;
            const nullObject = NullValueObject.create();
            const matchMode = ErrorValueObject.create(ErrorType.NAME);
            const searchMode = ErrorValueObject.create(ErrorType.NAME);

            const result = testFunction.calculate(lookupValue, lookupArray, returnArray, nullObject, matchMode);
            expect(getObjectValue(result)).toBe(ErrorType.NAME);

            const result2 = testFunction.calculate(lookupValue, lookupArray, returnArray, nullObject, nullObject, searchMode);
            expect(getObjectValue(result2)).toBe(ErrorType.NAME);
        });
    });
});

describe('XLOOKUP numeric-looking text in binary search', () => {
    let xlookup: Xlookup;
    beforeEach(() => {
        xlookup = getRegisteredFunction<Xlookup>(FUNCTION_NAMES_LOOKUP.XLOOKUP);
    });

    it.each([2, -2])('preserves text IDs for exact and nearest matches with search mode %i', (searchMode) => {
        const keys = searchMode === -2 ? ['9', '2', '10'] : ['10', '2', '9'];
        const values = keys.map((key) => `id-${key}`);
        const lookupArray = ArrayValueObject.create(`{${keys.map((key) => JSON.stringify(key)).join(',')}}`);
        const returnArray = ArrayValueObject.createByArray([values]);
        for (const transpose of [false, true]) {
            const search = transpose ? lookupArray.transpose() : lookupArray;
            const returned = transpose ? returnArray.transpose() : returnArray;
            for (const [lookup, matchMode, expected] of [
                ['10', 0, 'id-10'],
                ['02', 0, ErrorType.NA],
                ['11', -1, 'id-10'],
                ['11', 1, 'id-2'],
            ] as const) {
                const result = xlookup.calculate(StringValueObject.create(lookup), search, returned, undefined, NumberValueObject.create(matchMode), NumberValueObject.create(searchMode));
                expect(getObjectValue(result)).toBe(expected);
            }
        }
    });

    it('uses the last exact descending duplicate for the corresponding return row or column', () => {
        const search = ArrayValueObject.create('{5,2,2,2,1}');
        const returned = ArrayValueObject.create('{"first","second","third","fourth","fifth"}');
        for (const transpose of [false, true]) {
            const result = xlookup.calculate(
                NumberValueObject.create(2),
                transpose ? search.transpose() : search,
                transpose ? returned.transpose() : returned,
                undefined,
                NumberValueObject.create(0),
                NumberValueObject.create(-2)
            );
            expect(getObjectValue(result)).toBe('fourth');
        }
    });
});

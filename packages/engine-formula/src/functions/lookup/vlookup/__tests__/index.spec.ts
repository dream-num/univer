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

import { Injector } from '@univerjs/core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { IRegisteredFunctionCase } from '../../../__tests__/registered-function-case';
import type { Hlookup } from '../../hlookup/index';
import type { Vlookup } from '../index';
import { expectRegisteredFunctionResult, getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import {
    ArrayValueObject,
    createOwnedArray,
    transformToValueObject,
} from '../../../../engine/value-object/array-value-object';
import { NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { FormulaCacheService } from '../../../../services/formula-cache.service';
import { FUNCTION_NAMES_LOOKUP } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'Approximate exceeding columns',
        args: [8, [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], 3],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'Approximate not match',
        args: [100, [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], 2, 1],
        expected: 'Eighth',
    },
    {
        label: 'Approximate not order data',
        args: [2, [[4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth'], [1, 'First'], [2, 'Second'], [3, 'Third']], 2, 1],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'Approximate not order data match',
        args: [8, [[4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth'], [1, 'First'], [2, 'Second'], [3, 'Third']], 2],
        expected: 'Third',
    },
    { label: 'Approximate order data match', args: [100, [[-1], [0], [2]], 1], expected: 2 },
    { label: 'Approximate order data match', args: [3, [[-1], [0], [2]], 1], expected: 2 },
    {
        label: 'Approximate search eight',
        args: [8, [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], 2],
        expected: 'Eighth',
    },
    {
        label: 'Approximate search two',
        args: [2, [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], 2, 1],
        expected: 'Second',
    },
    {
        label: 'Blank lookup value should not match blank cells in the lookup column',
        args: [null, [[null, 'Blank'], [0, 'Zero']], 2, 0],
        expected: 'Zero',
    },
    { label: 'Blank return cell should be returned as zero', args: [1, [[1, null]], 2, 0], expected: 0 },
    { label: 'Empty string lookup does not match blank cells', args: ['', [[null, 'Blank'], [1, 'One']], 2, 0], expected: { error: ErrorType.NA } },
    { label: 'Empty string lookup matches empty-string cells', args: ['', [[null, 'Blank'], ['', 'Empty']], 2, 0], expected: 'Empty' },
    { label: 'Numeric zero lookup does not match blank cells', args: [0, [[null, 'Blank'], [1, 'One']], 2, 0], expected: { error: ErrorType.NA } },
    { label: 'Numeric zero lookup matches zero cell, not blank', args: [0, [[null, 'Blank'], [0, 'Zero']], 2, 0], expected: 'Zero' },
    { label: 'FALSE lookup does not match blank cells', args: [false, [[null, 'Blank'], ['x', 'Text']], 2, 0], expected: { error: ErrorType.NA } },
    { label: 'Blank lookup without a zero returns #N/A', args: [null, [[null, 'Blank'], [1, 'One']], 2, 0], expected: { error: ErrorType.NA } },
    {
        label: 'Exceeding columns',
        args: [8, [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], 3, 0],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'LookupValue is array and gets error, colIndexNum is array and gets error',
        args: [[['Univer'], [2]], [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], [[3, 1]]],
        expected: [[{ error: ErrorType.NA }], [{ error: ErrorType.REF }]],
    },
    {
        label: 'LookupValue is array and gets error, colIndexNum is array and gets error,rangeLookup gets error',
        args: [[['Univer'], [2]], [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], [[3, 1]], 'rangeLookup'],
        expected: [[{ error: ErrorType.VALUE }], [{ error: ErrorType.VALUE }]],
    },
    {
        label: 'LookupValue is array, colIndexNum is array',
        args: [[[1, 3], [4, 6], [8, 7]], [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], [[1, 2]], 0],
        expected: [[1, 3], [4, 6], [8, 7]],
    },
    {
        label: 'LookupValue is array, colIndexNum is array, rangeLookup is array',
        args: [[[1], [4], [8]], [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], [[2, 1]], [[0, 1, 0, 1]]],
        expected: [['First', 'First', 'First', 'First'], ['Fourth', 'Fourth', 'Fourth', 'Fourth'], ['Eighth', 'Eighth', 'Eighth', 'Eighth']],
    },
    {
        label: 'LookupValue is array, colIndexNum is single cell',
        args: [[[1, 3], [4, 6], [8, 7]], [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], 2, 0],
        expected: [['First', 'Third'], ['Fourth', 'Sixth'], ['Eighth', 'Seventh']],
    },
    {
        label: 'LookupValue is array, tableArray is error',
        args: [[['Univer'], [2]], { error: ErrorType.NAME }, 2],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'LookupValue is single cell, colIndexNum is array',
        args: [2, [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], [[1, 2]], 0],
        expected: [[2, 'Second']],
    },
    {
        label: 'LookupValue is single cell, colIndexNum is array and gets colIndexNum error',
        args: [2, [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], [[1, 2], [3, 4]], 0],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'LookupValue is single cell, colIndexNum is array and gets lookupValue error',
        args: ['lookupValue', [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], [[3, 4], ['', null]], 0],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'LookupValue is single cell, colIndexNum is array and gets rangeLookup error',
        args: ['lookupValue', [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], [[1, 2], [3, 4]], 'rangeLookup'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'LookupValue is string, case sensitive',
        args: ['second', [['First', 1], ['Second', 2], ['', null]], 2, 0],
        expected: 2,
    },
    {
        label: 'Not match',
        args: [100, [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], 2, 0],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'Search eight',
        args: [8, [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], 2, 0],
        expected: 'Eighth',
    },
    {
        label: 'Search two',
        args: [2, [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth'], [5, 'Fifth'], [6, 'Sixth'], [7, 'Seventh'], [8, 'Eighth']], 2, 0],
        expected: 'Second',
    },
    {
        label: 'looks up 1 before validating index 0',
        args: [1, [[8], [10], [12]], 0, 0],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'looks up 1 before validating index 0',
        args: [1, [[8], [10], [12]], 0, 1],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'looks up 1 before validating index 2',
        args: [1, [[8], [10], [12]], 2, 0],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'looks up 1 before validating index 2',
        args: [1, [[8], [10], [12]], 2, 1],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'looks up 20 before validating index 2',
        args: [20, [[8], [10], [12]], 2, 0],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'looks up 20 before validating index 2',
        args: [20, [[8], [10], [12]], 2, 1],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'looks up 8 before validating index -1',
        args: [8, [[8], [10], [12]], -1, 0],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'looks up 8 before validating index -1',
        args: [8, [[8], [10], [12]], -1, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'looks up 8 before validating index 0',
        args: [8, [[8], [10], [12]], 0, 0],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'looks up 8 before validating index 0',
        args: [8, [[8], [10], [12]], 0, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'looks up 8 before validating index 2',
        args: [8, [[8], [10], [12]], 2, 0],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'looks up 8 before validating index 2',
        args: [8, [[8], [10], [12]], 2, 1],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'looks up 8 before validating index 2.9',
        args: [8, [[8], [10], [12]], 2.9, 0],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'looks up 8 before validating index 2.9',
        args: [8, [[8], [10], [12]], 2.9, 1],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'looks up 9 before validating index 2',
        args: [9, [[8], [10], [12]], 2, 0],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'looks up 9 before validating index 2',
        args: [9, [[8], [10], [12]], 2, 1],
        expected: { error: ErrorType.REF },
    },
];

function createWorksheetLookup(rows: (string | number | null)[][]) {
    const injector = new Injector([[FormulaCacheService]]);
    onTestFinished(() => injector.dispose());
    const table = ArrayValueObject[createOwnedArray]({
        calculateValueList: transformToValueObject(rows),
        rowCount: rows.length,
        columnCount: rows[0].length,
        unitId: 'unit',
        sheetId: 'sheet',
        row: 3,
        column: 1,
        useInvertedIndexCache: true,
    }).withCalculationCache(injector.get(FormulaCacheService).createCalculation());
    const executor = getRegisteredFunction<Vlookup>(FUNCTION_NAMES_LOOKUP.VLOOKUP);
    const exact = NumberValueObject.create(0);
    const lookup = (key: string, column = 2) => executor.calculate(
        StringValueObject.create(key),
        table,
        NumberValueObject.create(column),
        exact
    ).getValue();
    return { table, lookup };
}

describe('VLOOKUP', () => {
    it.each(['*', '?', '~'])('finds a later literal %s inside a wildcard pattern with an anchored suffix', (marker) => {
        const { lookup } = createWorksheetLookup([
            [`商品${marker}旧${marker}X-Ab-统计外`, 1],
            [`商品${marker}旧${marker}X-Ab-统计`, 17],
        ]);
        expect(lookup(`商*~${marker}?-aB-*统计`)).toBe(17);
    });

    it('counts wildcard characters before case folding in an escaped pattern', () => {
        const { lookup } = createWorksheetLookup([['İ*', 17], ['i\u0307*', 23]]);
        expect(lookup('?~*')).toBe(17);
        expect(lookup('??~*')).toBe(23);
        expect(lookup('i\u0307~*')).toBe(23);
    });

    it('keeps column and row positions separate when both lookups share a worksheet range', () => {
        const { table, lookup } = createWorksheetLookup([
            ['start', 'key', 'other'],
            ['other', 11, 12],
            ['key', 21, 22],
        ]);
        const horizontal = getRegisteredFunction<Hlookup>(FUNCTION_NAMES_LOOKUP.HLOOKUP);
        const across = (key: string) => horizontal.calculate(
            StringValueObject.create(key),
            table,
            NumberValueObject.create(2),
            NumberValueObject.create(0)
        ).getValue();
        expect(lookup('start')).toBe('key');
        expect(lookup('key')).toBe(21);
        expect(across('key')).toBe(11);
        expect(across('other')).toBe(12);
        expect(lookup('other')).toBe(11);
    });

    it('extends the searched prefix only as needed and reuses it for different keys and misses', () => {
        const rows = Array.from({ length: 200 }, (_, i) => [`Item-${i}`, i]);
        const { table, lookup } = createWorksheetLookup(rows);
        const reads = vi.spyOn(table, 'get');
        onTestFinished(() => reads.mockRestore());
        const searchedRows = () => reads.mock.calls.filter(([, column]) => column === 0).length;
        expect(lookup('item-0')).toBe(0);
        expect(lookup('item-2')).toBe(2);
        expect(searchedRows()).toBeLessThan(10);
        for (let i = 10; i < rows.length; i += 10) {
            expect(lookup(`ITEM-${i}`)).toBe(i);
        }
        expect(lookup('absent')).toBe(ErrorType.NA);
        expect(lookup('also absent', 3)).toBe(ErrorType.NA);
        expect(lookup('item-1')).toBe(1);
        expect(searchedRows()).toBeLessThanOrEqual(rows.length + 1);
    });

    it('keeps first text matches across return columns and falls back for wildcard patterns', () => {
        const { lookup } = createWorksheetLookup([
            ['Straße', 1, 'first'],
            ['STRASSE', 2, 'second'],
            [42, 3, 'number'],
            ['"42"', 4, 'text'],
            [null, 5, 'blank'],
            ['e\u0301', 6, 'accent'],
            ['a*b', 7, 'star'],
            ['~abc', 8, 'prefix'],
            ['~*', 9, 'escaped'],
        ]);
        expect(lookup('STRASSE')).toBe(1);
        expect(lookup('É')).toBe(6);
        expect(lookup('strasse', 3)).toBe('first');
        expect(lookup('42')).toBe(4);
        expect(lookup('a~*b')).toBe(7);
        expect(lookup('a?b')).toBe(7);
        expect(lookup('a*b')).toBe(7);
        expect(lookup('~~*')).toBe(8);
        expect(lookup('~~~*')).toBe(9);
        expect(lookup('e')).toBe(ErrorType.NA);
    });

    it.each(['setter', 'matrix'])('discards previously matched rows after a %s edit', (edit) => {
        const { table, lookup } = createWorksheetLookup([['old', 1], ['new', 2]]);
        expect(lookup('old')).toBe(1);
        expect(lookup('new')).toBe(2);
        const value = StringValueObject.create('new');
        if (edit === 'setter') {
            table.set(0, 0, value);
        } else {
            table.getArrayValue()[0][0] = value;
        }
        expect(lookup('new')).toBe(1);
        expect(lookup('old')).toBe(ErrorType.NA);
    });

    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_LOOKUP.VLOOKUP, testCase);
    });
});

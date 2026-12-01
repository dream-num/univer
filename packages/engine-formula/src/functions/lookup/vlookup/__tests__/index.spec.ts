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

import { describe, it } from 'vitest';
import type { IRegisteredFunctionCase } from '../../../__tests__/registered-function-case';
import { expectRegisteredFunctionResult } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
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

describe('VLOOKUP', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_LOOKUP.VLOOKUP, testCase);
    });
});

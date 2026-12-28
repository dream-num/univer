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
        args: [8, [[1, 2, 3, 4, 5, 6, 7, 8], ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth']], 3],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'Approximate not match',
        args: [100, [[1, 2, 3, 4, 5, 6, 7, 8], ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth']], 2, 1],
        expected: 'Eighth',
    },
    {
        label: 'Approximate not order data',
        args: [2, [[4, 5, 6, 7, 8, 1, 2, 3], ['Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'First', 'Second', 'Third']], 2, 1],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'Approximate not order data match',
        args: [8, [[4, 5, 6, 7, 8, 1, 2, 3], ['Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'First', 'Second', 'Third']], 2],
        expected: 'Third',
    },
    {
        label: 'Approximate search eight',
        args: [8, [[1, 2, 3, 4, 5, 6, 7, 8], ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth']], 2],
        expected: 'Eighth',
    },
    {
        label: 'Approximate search two',
        args: [2, [[1, 2, 3, 4, 5, 6, 7, 8], ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth']], 2, 1],
        expected: 'Second',
    },
    { label: 'Blank return cell should be returned as zero', args: [1, [[1], [null]], 2, 0], expected: 0 },
    {
        label: 'Exceeding columns',
        args: [8, [[1, 2, 3, 4, 5, 6, 7, 8], ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth']], 3, 0],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'Not match',
        args: [100, [[1, 2, 3, 4, 5, 6, 7, 8], ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth']], 2, 0],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'Search eight',
        args: [8, [[1, 2, 3, 4, 5, 6, 7, 8], ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth']], 2, 0],
        expected: 'Eighth',
    },
    {
        label: 'Search two',
        args: [2, [[1, 2, 3, 4, 5, 6, 7, 8], ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth']], 2, 0],
        expected: 'Second',
    },
    { label: 'TableArray is number', args: [1, 1, 1], expected: { error: ErrorType.NA } },
    {
        label: 'array',
        args: [[[1, 2, 8], [3, 6, 7]], [[1, 2, 3, 4, 5, 6, 7, 8], ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth']], 2, 0],
        expected: [['First', 'Second', 'Eighth'], ['Third', 'Sixth', 'Seventh']],
    },
    {
        label: 'looks up 1 before validating index 0',
        args: [1, [[8, 10, 12]], 0, 0],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'looks up 1 before validating index 0',
        args: [1, [[8, 10, 12]], 0, 1],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'looks up 1 before validating index 2',
        args: [1, [[8, 10, 12]], 2, 0],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'looks up 1 before validating index 2',
        args: [1, [[8, 10, 12]], 2, 1],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'looks up 20 before validating index 2',
        args: [20, [[8, 10, 12]], 2, 0],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'looks up 20 before validating index 2',
        args: [20, [[8, 10, 12]], 2, 1],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'looks up 8 before validating index -1',
        args: [8, [[8, 10, 12]], -1, 0],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'looks up 8 before validating index -1',
        args: [8, [[8, 10, 12]], -1, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'looks up 8 before validating index 0',
        args: [8, [[8, 10, 12]], 0, 0],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'looks up 8 before validating index 0',
        args: [8, [[8, 10, 12]], 0, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'looks up 8 before validating index 2',
        args: [8, [[8, 10, 12]], 2, 0],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'looks up 8 before validating index 2',
        args: [8, [[8, 10, 12]], 2, 1],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'looks up 8 before validating index 2.9',
        args: [8, [[8, 10, 12]], 2.9, 0],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'looks up 8 before validating index 2.9',
        args: [8, [[8, 10, 12]], 2.9, 1],
        expected: { error: ErrorType.REF },
    },
    {
        label: 'looks up 9 before validating index 2',
        args: [9, [[8, 10, 12]], 2, 0],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'looks up 9 before validating index 2',
        args: [9, [[8, 10, 12]], 2, 1],
        expected: { error: ErrorType.REF },
    },
    { label: 'blank lookup does not match when there is no zero', args: [null, [[null, 1], ['Blank', 'One']], 2, 0], expected: { error: ErrorType.NA } },
    { label: 'empty string lookup does not match blank cells', args: ['', [[null, 1], ['Blank', 'One']], 2, 0], expected: { error: ErrorType.NA } },
    { label: 'blank lookup matches zero, not blank cells', args: [null, [[null, 0], ['Blank', 'Zero']], 2, 0], expected: 'Zero' },
    { label: 'empty string lookup matches empty-string cells', args: ['', [[null, ''], ['Blank', 'Empty']], 2, 0], expected: 'Empty' },
];

describe('HLOOKUP', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_LOOKUP.HLOOKUP, testCase);
    });
});

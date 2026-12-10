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
    { label: 'resolves a doubled tilde', args: ['~~', [['~', '~~']], 0], expected: 1 },
    { label: 'ignores a trailing escape', args: ['a~', [['a~', 'a']], 0], expected: 2 },
    { label: 'LookupArray asc, default matchType', args: [5, [[2, 3, 6, 7]]], expected: 2 },
    { label: 'LookupArray asc, matchType is -1', args: [5, [[2, 3, 6, 7]], -1], expected: { error: ErrorType.NA } },
    { label: 'LookupArray asc, matchType is 0', args: [5, [[2, 3, 6, 7]], 0], expected: { error: ErrorType.NA } },
    { label: 'LookupArray asc, matchType is 1', args: [5, [[2, 3, 6, 7]], 1], expected: 2 },
    { label: 'LookupArray desc, matchType is -1', args: [5, [[7, 6, 3, 2]], -1], expected: 2 },
    { label: 'LookupArray desc, matchType is 1', args: [5, [[7, 6, 3, 2]], 1], expected: { error: ErrorType.NA } },
    {
        label: 'LookupArray has blank cell',
        args: [null, [[1, 2, 3, null, 4, 5]], 0],
        expected: { error: ErrorType.NA },
    },
    { label: 'LookupArray has blank cell', args: ['', [[1, 2, 3, null, 4, 5]], 0], expected: { error: ErrorType.NA } },
    { label: 'LookupArray has blank cell', args: [0, [[1, 2, 3, null, 4, 5]], 0], expected: { error: ErrorType.NA } },
    { label: 'lookupValue is blank cell', args: [null, [[1, 2, 3, 0, 4, 5]], 0], expected: 4 },
    {
        label: 'treats an empty third argument as exact match',
        args: [true, [[false, false, false]], null],
        expected: { error: ErrorType.NA },
    },
    { label: 'treats an empty third argument as exact match', args: [true, [[false, false, false]]], expected: 3 },
    {
        label: 'uses strict numeric equality for exact match',
        args: [5530.857777777778, [[5530.857777777777, 5530.857777777777, 5530.857777777778]], 0],
        expected: 3,
    },
];

describe('MATCH', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_LOOKUP.MATCH, testCase);
    });
});

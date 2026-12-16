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
import { FUNCTION_NAMES_STATISTICAL } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'Array value test',
        args: [[[1, null, true, false, 'test', 6, 7, 8, 9, { error: ErrorType.NAME }]], 3.3],
        expected: { error: ErrorType.NAME },
    },
    { label: 'Array value test', args: [[[null, true, false, 'test']], 3.3], expected: { error: ErrorType.NA } },
    { label: 'Array value test', args: [[[-1]], 3.3], expected: { error: ErrorType.NA } },
    { label: 'Array value test', args: [[[-1]], -1], expected: 1 },
    { label: 'More test', args: [[[null, 'test']], 'test', null], expected: { error: ErrorType.VALUE } },
    { label: 'Significance value test', args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], 5.123, 10], expected: 0.4581111111 },
    { label: 'Significance value test', args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], 5.123, true], expected: 0.4 },
    {
        label: 'Significance value test',
        args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], 5.123, [[null]]],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Significance value test',
        args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], 5.123, 'test'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Significance value test',
        args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], 5.123, { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Significance value test',
        args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], 5.123, [[2, 5.5, 13]]],
        expected: [[0.45, 0.45811, 0.4581111111111]],
    },
    { label: 'Value is normal', args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], 3.3, null], expected: 0.255 },
    { label: 'X value test', args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], 0.1], expected: { error: ErrorType.NA } },
    { label: 'X value test', args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], 11], expected: { error: ErrorType.NA } },
    { label: 'X value test', args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], true], expected: 0 },
    { label: 'X value test', args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], null], expected: { error: ErrorType.NA } },
    { label: 'X value test', args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], 'test'], expected: { error: ErrorType.VALUE } },
    {
        label: 'X value test',
        args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'X value test',
        args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], [[2, 5.5, 13]]],
        expected: [[0.111, 0.5, { error: ErrorType.NA }]],
    },
    { label: 'X value test', args: [[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], [[5.123]]], expected: 0.458 },
];

describe('PERCENTRANK.INC', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.PERCENTRANK_INC, testCase);
    });
});

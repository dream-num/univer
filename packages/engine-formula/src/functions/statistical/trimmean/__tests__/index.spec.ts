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
        args: [[[1, null, true, false, 'test', 6, 7, 8, { error: ErrorType.NAME }]], 0.3],
        expected: { error: ErrorType.NAME },
    },
    { label: 'Array value test', args: [[[null, true, false, 'test']], 0.3], expected: { error: ErrorType.NUM } },
    { label: 'Percent value test', args: [[[11, 2, 3, 4, 5, 6, 7, 8, 9]], 0.1], expected: 6.111111111111111 },
    { label: 'Percent value test', args: [[[11, 2, 3, 4, 5, 6, 7, 8, 9]], 11], expected: { error: ErrorType.NUM } },
    { label: 'Percent value test', args: [[[11, 2, 3, 4, 5, 6, 7, 8, 9]], true], expected: { error: ErrorType.NUM } },
    { label: 'Percent value test', args: [[[11, 2, 3, 4, 5, 6, 7, 8, 9]], null], expected: 6.111111111111111 },
    {
        label: 'Percent value test',
        args: [[[11, 2, 3, 4, 5, 6, 7, 8, 9]], 'test'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Percent value test',
        args: [[[11, 2, 3, 4, 5, 6, 7, 8, 9]], { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Percent value test',
        args: [[[11, 2, 3, 4, 5, 6, 7, 8, 9]], [[0.1, 0.2, 0.3]]],
        expected: [[6.111111111111111, 6.111111111111111, 6]],
    },
    { label: 'Percent value test', args: [[[11, 2, 3, 4, 5, 6, 7, 8, 9]], [[0.9]]], expected: 6 },
    { label: 'Value is normal', args: [[[11, 2, 3, 4, 5, 6, 7, 8, 9]], 0.3], expected: 6 },
];

describe('TRIMMEAN', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.TRIMMEAN, testCase);
    });
});

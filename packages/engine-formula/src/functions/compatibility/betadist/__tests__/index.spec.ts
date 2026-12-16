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
import { FUNCTION_NAMES_COMPATIBILITY } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'Alpha and beta value test', args: [2, 0, 10, 1, 3], expected: { error: ErrorType.NUM } },
    { label: 'Alpha and beta value test', args: [2, 8, 0, 1, 3], expected: { error: ErrorType.NUM } },
    { label: 'Alpha and beta value test', args: [2, 1, 1, 1, 3], expected: 0.5000000000000002 },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, null]], 8, 10, 1, 3],
        expected: [[0, { error: ErrorType.VALUE }, 0.00028348362316367936, 0, { error: ErrorType.NUM }, { error: ErrorType.NUM }], [{ error: ErrorType.NUM }, { error: ErrorType.NUM }, 0.9745907595394001, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NUM }]],
    },
    { label: 'Value is boolean', args: [true, 8, 10, 1, 3], expected: 0 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 8, 10, 1, 3], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [2, { error: ErrorType.NAME }, 10, 1, 3], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [2, 8, { error: ErrorType.NAME }, 1, 3], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [2, 8, 10, { error: ErrorType.NAME }, 3], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [2, 8, 10, 1, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [2, 8, 10, 1, 3], expected: 0.6854705810117458 },
    { label: 'Value is normal string', args: ['test', 8, 10, 1, 3], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 8, 10, 1, 3], expected: { error: ErrorType.NUM } },
    { label: 'Value is null', args: [2, 8, 10, null, null], expected: { error: ErrorType.NUM } },
    { label: 'X and A and B value test', args: [2, 8, 10, 1, 1], expected: { error: ErrorType.NUM } },
    { label: 'X and A and B value test', args: [1, 8, 10, 1, 3], expected: 0 },
    { label: 'X and A and B value test', args: [3, 8, 10, 1, 3], expected: 1 },
];

describe('BETADIST', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_COMPATIBILITY.BETADIST, testCase);
    });
});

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
    { label: 'Array value test', args: [[[null]], 4], expected: { error: ErrorType.NA } },
    { label: 'Array value test', args: [[[3]], 4], expected: { error: ErrorType.DIV_BY_ZERO } },
    {
        label: 'Array value test',
        args: [[[3, true, false, null, 'test', 5, 4, 2, 1, { error: ErrorType.NAME }]], 4],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Sigma value test',
        args: [[[3, 6, 7, 8, 6, 5, 4, 2, 1, 9]], 4, [[-4, 100, 2.34, true, false, null, 'test', { error: ErrorType.NAME }]]],
        expected: [[{ error: ErrorType.NUM }, 0.48612556919551003, 0.06856806925633092, 0.00025210911472450456, { error: ErrorType.NUM }, { error: ErrorType.NUM }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is normal', args: [[[3, 6, 7, 8, 6, 5, 4, 2, 1, 9]], 4], expected: 0.09057419685136381 },
    {
        label: 'Value is number string',
        args: [[['\'3', '\'6', '\'7', '\'8', '\'6', '\'5', '\'4', '\'2', '\'1', '\'9']], 4],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'X value test',
        args: [[[3, 6, 7, 8, 6, 5, 4, 2, 1, 9]], [[-4, 100, 2.34, true, false, null, 'test', { error: ErrorType.NAME }]]],
        expected: [[9.53339194403714e-29, 1, 0.0003965018275480207, 3.110749476542054e-7, 2.825439313895173e-10, 2.825439313895173e-10, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
];

describe('Z.TEST', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.Z_TEST, testCase);
    });
});

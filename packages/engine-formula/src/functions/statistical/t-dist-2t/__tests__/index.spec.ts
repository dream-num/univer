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
    { label: 'DegFreedom value test', args: [1, 0], expected: { error: ErrorType.NUM } },
    { label: 'DegFreedom value test', args: [1, 10000000001], expected: { error: ErrorType.NUM } },
    { label: 'More test', args: [0.1, 900000000], expected: 0.9203443254682139 },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], 2],
        expected: [[0.4226497308103743, { error: ErrorType.VALUE }, 0.34374561566390566, 0.4226497308103743, 1, 1], [1, 0.00009998500249956257, 0.1441595089515586, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is boolean', args: [true, 2], expected: 0.4226497308103743 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 2], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [1, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [1, 2], expected: 0.4226497308103743 },
    { label: 'Value is normal string', args: ['test', 2], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 2], expected: 1 },
];

describe('T.DIST.2T', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.T_DIST_2T, testCase);
    });
});

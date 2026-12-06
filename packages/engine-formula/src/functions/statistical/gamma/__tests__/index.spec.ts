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
    { label: 'Value is 0 or negative integers', args: [0], expected: { error: ErrorType.NUM } },
    { label: 'Value is 0 or negative integers', args: [-1], expected: { error: ErrorType.NUM } },
    { label: 'Value is 0 or negative integers', args: [172], expected: { error: ErrorType.NUM } },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]]],
        expected: [[1, { error: ErrorType.VALUE }, 0.9107548563722839, 1, { error: ErrorType.NUM }, { error: ErrorType.NUM }], [{ error: ErrorType.NUM }, 9.332621544394404e+155, 1.195568779660709, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is array', args: [[[0.001]]], expected: 999.4237724845951 },
    { label: 'Value is boolean', args: [true], expected: 1 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [2.5], expected: 1.329340388179136 },
    { label: 'Value is normal string', args: ['test'], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null], expected: { error: ErrorType.NUM } },
    { label: 'Value is number string', args: ['-2.5'], expected: -0.9453087204829422 },
];

describe('GAMMA', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.GAMMA, testCase);
    });
});

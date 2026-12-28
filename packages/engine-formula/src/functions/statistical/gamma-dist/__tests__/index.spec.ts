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
    { label: 'Alpha and beta value test', args: [10, 0, 2, true], expected: { error: ErrorType.NUM } },
    { label: 'Alpha and beta value test', args: [10, 8, 0, true], expected: { error: ErrorType.NUM } },
    { label: 'Alpha and beta value test', args: [10, 1, 1, true], expected: 0.9999546000702375 },
    { label: 'Alpha and beta value test', args: [10, 5, 2, true], expected: 0.5595067149347875 },
    { label: 'Cumulative value is normal', args: [10, 8, 2, false], expected: 0.052222431478522596 },
    { label: 'Cumulative value is normal', args: [10, 1, 1, false], expected: 0.00004539992976248486 },
    { label: 'Cumulative value is normal', args: [3, 1, 1, false], expected: 0.04978706836786393 },
    { label: 'Cumulative value is normal', args: [10, 520, 520, false], expected: 0 },
    { label: 'Cumulative value is normal', args: [10, 350, 350, false], expected: 0 },
    { label: 'Cumulative value is normal', args: [10, 0.1, 0.1, false], expected: 6.1974229449126495e-46 },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], 8, 2, true],
        expected: [[6.219690863728129e-8, { error: ErrorType.VALUE }, 2.9437529027023695e-7, 6.219690863728129e-8, 0, 0], [0, 0.9999999999999654, 0.00003100313605738346, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is boolean', args: [true, 8, 2, true], expected: 6.219690863728129e-8 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 8, 2, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [10, { error: ErrorType.NAME }, 2, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [10, 8, { error: ErrorType.NAME }, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [10, 8, 2, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [10, 8, 2, true], expected: 0.13337167406999612 },
    { label: 'Value is normal string', args: ['test', 8, 2, true], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 8, 2, true], expected: 0 },
    { label: 'X value test', args: [0, 8, 2, true], expected: 0 },
    { label: 'X value test', args: [-1, 8, 2, true], expected: { error: ErrorType.NUM } },
];

describe('GAMMA.DIST', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.GAMMA_DIST, testCase);
    });
});

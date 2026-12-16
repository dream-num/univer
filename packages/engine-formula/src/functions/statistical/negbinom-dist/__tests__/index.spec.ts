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
    { label: 'Cumulative value test', args: [6, 10, 0.5, false], expected: 0.07637023925774432 },
    { label: 'Cumulative value test', args: [0, 0, 0.5, false], expected: { error: ErrorType.NUM } },
    { label: 'Cumulative value test', args: [1, 1, 0.5, false], expected: 0.24999999999999997 },
    { label: 'NumberF and numberS value test', args: [-6, 10, 0.5, true], expected: { error: ErrorType.NUM } },
    { label: 'NumberF and numberS value test', args: [11, 0.1, 0.5, true], expected: { error: ErrorType.NUM } },
    { label: 'ProbabilityS value test', args: [6, 10, -0.5, true], expected: { error: ErrorType.NUM } },
    { label: 'ProbabilityS value test', args: [6, 10, 1.5, true], expected: { error: ErrorType.NUM } },
    { label: 'ProbabilityS value test', args: [6, 10, 0, true], expected: { error: ErrorType.NUM } },
    { label: 'ProbabilityS value test', args: [6, 10, 1, true], expected: { error: ErrorType.NUM } },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], 10, 0.5, true],
        expected: [[0.005859375000000003, { error: ErrorType.VALUE }, 0.005859375000000003, 0.005859375000000003, 0.0009765625, 0.0009765625], [0.0009765625, 1, 0.019287109374999997, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is boolean', args: [true, 10, 0.5, true], expected: 0.005859375000000003 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 10, 0.5, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [6, { error: ErrorType.NAME }, 0.5, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [6, 10, { error: ErrorType.NAME }, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [6, 10, 0.5, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [6, 10, 0.5, true], expected: 0.22724914550781244 },
    { label: 'Value is normal string', args: ['test', 10, 0.5, true], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 10, 0.5, true], expected: 0.0009765625 },
];

describe('NEGBINOM.DIST', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.NEGBINOM_DIST, testCase);
    });
});

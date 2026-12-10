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
    { label: 'Alpha and beta value test', args: [10, 5, 2, true], expected: 1 },
    { label: 'Cumulative value is normal', args: [10, 8, 2, false], expected: 0 },
    { label: 'Cumulative value is normal', args: [10, 1, 1, false], expected: 0.000045399929762484766 },
    { label: 'Cumulative value is normal', args: [3, 1, 1, false], expected: 0.049787068367863965 },
    { label: 'Cumulative value is normal', args: [10, 520, 520, false], expected: { error: ErrorType.NUM } },
    { label: 'Cumulative value is normal', args: [10, 350, 350, false], expected: { error: ErrorType.NUM } },
    { label: 'Cumulative value is normal', args: [10, 0.1, 0.1, false], expected: 0.0032485505723701597 },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], 8, 2, true],
        expected: [[0.003898630529882511, { error: ErrorType.VALUE }, 0.020256513462792804, 0.003898630529882511, 0, 0], [0, 1, 0.9701465024693557, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is boolean', args: [true, 8, 2, true], expected: 0.003898630529882511 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 8, 2, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [10, { error: ErrorType.NAME }, 2, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [10, 8, { error: ErrorType.NAME }, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [10, 8, 2, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [10, 8, 2, true], expected: 1 },
    { label: 'Value is normal string', args: ['test', 8, 2, true], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 8, 2, true], expected: 0 },
    { label: 'X value test', args: [0, 8, 2, true], expected: 0 },
    { label: 'X value test', args: [-1, 8, 2, true], expected: { error: ErrorType.NUM } },
];

describe('WEIBULL.DIST', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.WEIBULL_DIST, testCase);
    });
});

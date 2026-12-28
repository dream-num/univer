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
    { label: 'Cumulative value test', args: [1, 2, 2], expected: 0.4226497308103743 },
    { label: 'Cumulative value test', args: [1, 2, 0], expected: { error: ErrorType.NUM } },
    { label: 'DegFreedom value test', args: [1, 0, 1], expected: { error: ErrorType.NUM } },
    { label: 'DegFreedom value test', args: [1, 10000000001, 1], expected: { error: ErrorType.NUM } },
    { label: 'More test', args: [0.1, 900000000, 1], expected: 0.46017216273410694 },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], 2, 1],
        expected: [[0.21132486540518716, { error: ErrorType.VALUE }, 0.17187280783195283, 0.21132486540518716, 0.5, 0.5], [0.5, 0.000049992501249781284, 0.0720797544757793, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is boolean', args: [true, 2, 1], expected: 0.21132486540518716 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 2, 1], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [1, { error: ErrorType.NAME }, 1], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [1, 2, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [1, 2, 1], expected: 0.21132486540518716 },
    { label: 'Value is normal string', args: ['test', 2, 1], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 2, 1], expected: 0.5 },
];

describe('TDIST', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_COMPATIBILITY.TDIST, testCase);
    });
});

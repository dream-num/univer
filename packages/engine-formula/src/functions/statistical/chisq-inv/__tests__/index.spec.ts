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
    { label: 'DegFreedom value test', args: [0.5, 0], expected: { error: ErrorType.NUM } },
    { label: 'DegFreedom value test', args: [0.5, 10000000001], expected: { error: ErrorType.NUM } },
    { label: 'DegFreedom value test', args: [0.1, 3], expected: 0.5843743741551811 },
    { label: 'DegFreedom value test', args: [0.9, 1], expected: 2.705543454096031 },
    { label: 'Probability value test', args: [-0.5, 1], expected: { error: ErrorType.NUM } },
    { label: 'Probability value test', args: [1.5, 1], expected: { error: ErrorType.NUM } },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, null]], 1],
        expected: [[{ error: ErrorType.NUM }, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NUM }, 0, 0], [0, { error: ErrorType.NUM }, { error: ErrorType.NUM }, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, 0]],
    },
    { label: 'Value is boolean', args: [true, 1], expected: { error: ErrorType.NUM } },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 1], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [0.5, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [0.5, 1], expected: 0.4549364231196179 },
    { label: 'Value is normal string', args: ['test', 1], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 1], expected: 0 },
];

describe('CHISQ.INV', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.CHISQ_INV, testCase);
    });
});

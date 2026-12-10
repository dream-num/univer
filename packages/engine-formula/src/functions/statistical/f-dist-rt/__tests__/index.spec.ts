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
    { label: 'DegFreedom value test', args: [15.2069, 0, 4], expected: { error: ErrorType.NUM } },
    { label: 'DegFreedom value test', args: [15.2069, 10000000001, 4], expected: { error: ErrorType.NUM } },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, null]], 6, 4],
        expected: [[0.5248, { error: ErrorType.VALUE }, 0.43966913698600185, 0.5248, 1, 1], [1, 0.0002608285356223975, 0.21502627715985156, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, 1]],
    },
    { label: 'Value is boolean', args: [true, 6, 4], expected: 0.5248 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 6, 4], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [15.2069, { error: ErrorType.NAME }, 4], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [15.2069, 6, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [15.2069, 6, 4], expected: 0.009999956997237314 },
    { label: 'Value is normal string', args: ['test', 6, 4], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 6, 4], expected: 1 },
];

describe('F.DIST.RT', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.F_DIST_RT, testCase);
    });
});

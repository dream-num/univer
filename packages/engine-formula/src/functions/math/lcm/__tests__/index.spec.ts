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
import { FUNCTION_NAMES_MATH } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]]],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is array',
        args: [[[null, null, null, null, null, null], [null, null, null, null, null, null]]],
        expected: 0,
    },
    { label: 'Value is big number', args: [1000000, 3222], expected: 1611000000 },
    { label: 'Value is blank cell', args: [null, 8], expected: 8 },
    { label: 'Value is boolean', args: [true, 8], expected: { error: ErrorType.VALUE } },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 8], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal number', args: [5, 2], expected: 10 },
    { label: 'Value is normal number', args: [0, 0], expected: 0 },
    { label: 'Value is normal string', args: ['test', 8], expected: { error: ErrorType.VALUE } },
    { label: 'Value is number negative', args: [-8, 8], expected: { error: ErrorType.NUM } },
    { label: 'Value is number string', args: ['1.5', 8], expected: 8 },
];

describe('LCM', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_MATH.LCM, testCase);
    });
});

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
        label: 'Returns #NUM! when multiplying by pi overflows',
        args: [6e307],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Value is array',
        args: [[[0, 1, 4, true, false, null], [1, 4, -1, 'test', { error: ErrorType.NA }, { error: ErrorType.NAME }]]],
        expected: [[0, 1.7724538509055159, 3.5449077018110318, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, 0], [1.7724538509055159, 3.5449077018110318, { error: ErrorType.NUM }, { error: ErrorType.VALUE }, { error: ErrorType.NA }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is blank cell', args: [null], expected: 0 },
    { label: 'Value is boolean', args: [true], expected: { error: ErrorType.VALUE } },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal number', args: [1], expected: 1.7724538509055159 },
    { label: 'Value is normal string', args: ['test'], expected: { error: ErrorType.VALUE } },
    { label: 'Value is number negative', args: [-2], expected: { error: ErrorType.NUM } },
    { label: 'Value is number string', args: ['1.5'], expected: 2.1708037636748028 },
];

describe('SQRTPI', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_MATH.SQRTPI, testCase);
    });
});

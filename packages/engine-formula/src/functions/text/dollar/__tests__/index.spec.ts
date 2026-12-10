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
import { FUNCTION_NAMES_TEXT } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'Decimals value test', args: [1234.567, -2], expected: '$1,200' },
    { label: 'Decimals value test', args: [1234.567, -4], expected: '$0' },
    { label: 'Decimals value test', args: [1234.567, 4], expected: '$1,234.5670' },
    { label: 'Decimals value test', args: [1234.567, 128], expected: { error: ErrorType.VALUE } },
    { label: 'Decimals value test', args: [1234.567, -10], expected: '$0' },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]]],
        expected: [['$1.00', { error: ErrorType.VALUE }, '$1.23', '$1.00', '$0.00', '$0.00'], ['$0.00', '$100.00', '$2.34', { error: ErrorType.VALUE }, '($3.00)', { error: ErrorType.NAME }]],
    },
    { label: 'Value is boolean', args: [true], expected: '$1.00' },
    { label: 'Value is error', args: [1234.567, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 2], expected: { error: ErrorType.NAME } },
    { label: 'Value is negative', args: [-1234.567], expected: '($1,234.57)' },
    { label: 'Value is normal', args: [1234.567], expected: '$1,234.57' },
    { label: 'Value is normal string', args: ['test'], expected: { error: ErrorType.VALUE } },
];

describe('DOLLAR', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.DOLLAR, testCase);
    });
});

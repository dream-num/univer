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
    {
        label: 'More test',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]]],
        expected: { error: ErrorType.NAME },
    },
    { label: 'More test', args: [1, 2, '3'], expected: 2 },
    { label: 'More test', args: [1, 2, 'test'], expected: { error: ErrorType.VALUE } },
    { label: 'Text in a range is ignored', args: [[[1, '12', 3, 5]]], expected: 3 },
    { label: 'Value is normal', args: [[[1, 2, 3], [4, 5, 6], [7, 8, 9]]], expected: 5 },
    {
        label: 'Value is not has number',
        args: [[[true, false, null, 'test', null, null]]],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Value is single cell = null/boolean/string/error/negtive number',
        args: [3, null, true, 'test'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is single cell = null/boolean/string/error/negtive number',
        args: [3, null, true, { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is single cell = null/boolean/string/error/negtive number',
        args: [3, null, true, -3],
        expected: 0.5,
    },
    { label: 'Value is single cell = null/boolean/string/error/negtive number', args: [false], expected: 0 },
];

describe('MEDIAN', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.MEDIAN, testCase);
    });
});

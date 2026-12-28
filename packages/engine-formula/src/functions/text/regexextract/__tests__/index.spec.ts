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
    { label: 'Result length > 1', args: ['111aaa111', '(\\d+)([a-z]+)(\\d+)'], expected: '111aaa111' },
    { label: 'Result length > 1', args: ['abcd', '((((a)b)c)d)'], expected: 'abcd' },
    { label: 'Is not valid or safe RegExp', args: ['', '[a-Z]+'], expected: { error: ErrorType.VALUE } },
    { label: 'Is not valid or safe RegExp', args: ['abcd', '((((a'], expected: { error: ErrorType.VALUE } },
    { label: 'More test', args: ['我的生日20220104', '生日(2022\\d+)'], expected: '生日20220104' },
    { label: 'More test', args: ['我的生日20220104', '生日(?:2022)(\\d+)'], expected: '生日20220104' },
    {
        label: 'More test',
        args: ['The total is 123.45 or € 987.65', '[€]\\d{1,3}(,\\d{3})*(.\\d{2})?'],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'More test',
        args: ['Visit our website at https://www.example.com', 'https?://[^\\s]+'],
        expected: 'https://www.example.com',
    },
    {
        label: 'RegularExpression is maybe backtrace',
        args: ['https://www.example.com', '^(https?://)?([a-z0-9.-]+).*'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is array',
        args: [[[1, true, false, null, '***TRUETRUEFALSE']], 'c.*f'],
        expected: [[{ error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }]],
    },
    { label: 'Value is blank cell', args: ['abcdefg', null], expected: '' },
    { label: 'Value is blank cell', args: [null, 'c.*f'], expected: { error: ErrorType.NA } },
    { label: 'Value is boolean', args: [true, 'c.*f'], expected: { error: ErrorType.NA } },
    { label: 'Value is boolean', args: ['abcdefg', true], expected: { error: ErrorType.NA } },
    { label: 'Value is error', args: ['abcdefg', { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: ['abcdefg', 'c.*f'], expected: 'cdef' },
];

describe('REGEXEXTRACT', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.REGEXEXTRACT, testCase);
    });
});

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
    { label: 'More test', args: ['Sheets', 'e{2}', 'X'], expected: 'ShXts' },
    {
        label: 'More test',
        args: ['The event will be held on June 15, 2024.', '\\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\s+\\d{1,2},\\s+\\d{4}\\b', '[REDACTED]'],
        expected: 'The event will be held on [REDACTED].',
    },
    {
        label: 'RegularExpression is maybe backtrace',
        args: ['https://www.example.com', '^(https?://)?([a-z0-9.-]+).*', 'xyz'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is array',
        args: [[[1, true, false, null, '***TRUETRUEFALSE']], 'c.*f', 'xyz'],
        expected: [['1', 'TRUE', 'FALSE', '', '***TRUETRUEFALSE']],
    },
    { label: 'Value is blank cell', args: ['abcdefg', null, 'xyz'], expected: 'xyzaxyzbxyzcxyzdxyzexyzfxyzgxyz' },
    { label: 'Value is blank cell', args: [null, 'c.*f', 'xyz'], expected: '' },
    { label: 'Value is blank cell', args: ['abcdefg', 'c.*f', null], expected: 'abg' },
    { label: 'Value is boolean', args: [true, 'c.*f', 'xyz'], expected: 'TRUE' },
    { label: 'Value is boolean', args: ['abcdefg', true, 'xyz'], expected: 'abcdefg' },
    { label: 'Value is boolean', args: ['abcdefg', 'c.*f', true], expected: 'abTRUEg' },
    {
        label: 'Value is error',
        args: ['abcdefg', { error: ErrorType.NAME }, 'xyz'],
        expected: { error: ErrorType.NAME },
    },
    { label: 'Value is normal', args: ['abcdefg', 'c.*f', 'xyz'], expected: 'abxyzg' },
];

describe('REGEXREPLACE', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.REGEXREPLACE, testCase);
    });
});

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
    { label: 'Format value test', args: ['Univer', null], expected: 'Univer' },
    { label: 'Format value test', args: ['Univer', true], expected: '"Univer"' },
    { label: 'Format value test', args: ['Univer', 'test'], expected: { error: ErrorType.VALUE } },
    { label: 'Format value test', args: ['Univer', { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Format value test', args: ['Univer', 2], expected: { error: ErrorType.VALUE } },
    {
        label: 'Value is array',
        args: [[[1, ' ', '中文', true, false, null], [0, 100, 2.34, 'ÿ', -3, { error: ErrorType.NAME }]], 1],
        expected: [['1', '" "', '"中文"', 'TRUE', 'FALSE', ''], ['0', '100', '2.34', '"ÿ"', '-3', '#NAME?']],
    },
    { label: 'Value is normal', args: ['Univer', 1], expected: '"Univer"' },
];

describe('VALUETOTEXT', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.VALUETOTEXT, testCase);
    });
});

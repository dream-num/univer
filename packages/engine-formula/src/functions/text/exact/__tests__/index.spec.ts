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
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], null],
        expected: [[false, false, false, false, false, true], [false, false, false, false, false, { error: ErrorType.NAME }]],
    },
    { label: 'Value is boolean', args: [true, false], expected: false },
    { label: 'Value is boolean', args: [true, 'true'], expected: false },
    { label: 'Value is boolean', args: [true, 'TRUE'], expected: true },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 'univer'], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: ['univer', { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: ['univer', 'univer'], expected: true },
    { label: 'Value is normal string, but different case', args: ['univer', 'Univer'], expected: false },
    { label: 'Value is normal string, but different case', args: ['univer', 'u niver'], expected: false },
    { label: 'Value is number and number string', args: [123, '123'], expected: true },
];

describe('EXACT', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.EXACT, testCase);
    });
});

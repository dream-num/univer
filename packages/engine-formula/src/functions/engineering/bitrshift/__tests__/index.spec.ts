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
import { FUNCTION_NAMES_ENGINEERING } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'Result > 281474976710655', args: [2, -52], expected: 0 },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], 2],
        expected: [[0, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, 0, 0, 0], [0, 25, { error: ErrorType.NUM }, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is blank cell', args: [null, 2], expected: 0 },
    { label: 'Value is boolean', args: [true, 2], expected: 0 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 2], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [13, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal number', args: [13, 2], expected: 3 },
    { label: 'Value is normal string', args: ['test', 2], expected: { error: ErrorType.VALUE } },
    { label: 'Value is normal string', args: [13, 'test'], expected: { error: ErrorType.VALUE } },
    { label: 'Value is number string', args: ['1', 2], expected: 0 },
];

describe('BITRSHIFT', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_ENGINEERING.BITRSHIFT, testCase);
    });
});

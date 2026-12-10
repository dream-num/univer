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
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], 10],
        expected: [[11, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, 11, 10, 10], [10, 110, { error: ErrorType.NUM }, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is blank cell', args: [null, 10], expected: 10 },
    { label: 'Value is boolean', args: [true, 10], expected: 11 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 10], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [23, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal number', args: [23, 10], expected: 31 },
    { label: 'Value is normal string', args: ['test', 10], expected: { error: ErrorType.VALUE } },
    { label: 'Value is normal string', args: [23, 'test'], expected: { error: ErrorType.VALUE } },
    { label: 'Value is number string', args: ['1', 10], expected: 11 },
];

describe('BITOR', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_ENGINEERING.BITOR, testCase);
    });
});

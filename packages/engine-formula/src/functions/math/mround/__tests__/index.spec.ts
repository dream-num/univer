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
        args: [[[2.15, 2.149, -1.575, 21.5, 626.3, 1.98, -50.55]], [[1, true, 2, false, -1, -2.5, -3, null, ' ']]],
        expected: [[2, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NUM }, -51, { error: ErrorType.NA }, { error: ErrorType.NA }]],
    },
    { label: 'Value is blank cell', args: [2.15, null], expected: 0 },
    { label: 'Value is boolean', args: [2.15, true], expected: { error: ErrorType.VALUE } },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 1], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal number', args: [2.15, 1], expected: 2 },
    { label: 'Value is normal string', args: ['test', 1], expected: { error: ErrorType.VALUE } },
    { label: 'Value is number string', args: ['21.5', '1'], expected: 22 },
    { label: 'rounds grouped numeric text', args: ['1,000', 3], expected: 999 },
    { label: 'rounds currency text', args: ['$5', 2], expected: 6 },
    { label: 'accepts a percentage as the multiple', args: [7, '50%'], expected: 7 },
];

for (const text of ['0x10', '0b11', 'Infinity', '', ' ']) {
    cases.push(
        { label: `rejects ${JSON.stringify(text)} as the number`, args: [text, 1], expected: { error: ErrorType.VALUE } },
        { label: `rejects ${JSON.stringify(text)} as the multiple`, args: [1, text], expected: { error: ErrorType.VALUE } }
    );
}

describe('MROUND', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_MATH.MROUND, testCase);
    });
});

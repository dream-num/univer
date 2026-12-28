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
import { FUNCTION_NAMES_DATE } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'Serial number is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, '2024-8-8 12:47:55', '2024-8-8', 'test', -3, { error: ErrorType.NAME }]]],
        expected: [[{ error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }], [{ error: ErrorType.VALUE }, 0.5332754629635019, 0, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
    { label: 'Time text blank', args: [null], expected: { error: ErrorType.VALUE } },
    { label: 'Time text boolean', args: [true], expected: { error: ErrorType.VALUE } },
    { label: 'Time text error', args: [{ error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Time text number', args: [43832], expected: { error: ErrorType.VALUE } },
    { label: 'Time text string', args: ['2020-01-02'], expected: 0 },
    { label: 'Time text string', args: ['2020-01-02 13:14:15'], expected: 0.5515624999970896 },
    { label: 'Time text string', args: ['10:11:12'], expected: 0.42444444444444446 },
];

describe('TIMEVALUE', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_DATE.TIMEVALUE, testCase);
    });
});

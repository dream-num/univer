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

import { DateSystem } from '@univerjs/core';
import { describe, it } from 'vitest';
import type { IRegisteredFunctionCase } from '../../../__tests__/registered-function-case';
import { expectRegisteredFunctionResult } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { FUNCTION_NAMES_DATE } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'Serial number is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, 1900]]],
        expected: [[1, { error: ErrorType.VALUE }, 1, 1, 0, 0], [0, 9, 2, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, 14]],
    },
    { label: 'Serial number is date string', args: ['2020-01-02'], expected: 2 },
    { label: 'Serial number is error', args: [{ error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Serial number is normal', args: [43832], expected: 2 },
    { label: 'uses the configured date system at the epoch boundary', args: [0], expected: 0 },
    {
        label: 'uses the configured date system at the epoch boundary',
        args: [0],
        expected: 1,
        dateSystem: DateSystem.Date1904,
    },
];

describe('DAY', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_DATE.DAY, testCase);
    });
});

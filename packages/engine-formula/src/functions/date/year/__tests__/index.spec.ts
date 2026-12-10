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
        expected: [[1900, { error: ErrorType.VALUE }, 1900, 1900, 1900, 1900], [1900, 1900, 1900, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, 1905]],
    },
    { label: 'Serial number is date string', args: ['2020-01-02'], expected: 2020 },
    { label: 'Serial number is normal', args: [43831], expected: 2020 },
    { label: 'uses the configured Excel date system', args: [0], expected: 1900 },
    { label: 'uses the configured Excel date system', args: [59], expected: 1900 },
    { label: 'uses the configured Excel date system', args: [0], expected: 1904, dateSystem: DateSystem.Date1904 },
    { label: 'uses the configured Excel date system', args: [59], expected: 1904, dateSystem: DateSystem.Date1904 },
];

describe('YEAR', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_DATE.YEAR, testCase);
    });
});

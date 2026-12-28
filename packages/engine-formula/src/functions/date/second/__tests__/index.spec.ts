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
        args: [[[{ error: ErrorType.NAME }, 0.75, { number: 40742.323125, format: 'yyyy-m-d h:mm:ss' }, { number: 41020, format: 'yyyy-m-d' }], [true, 'test', false, -1]]],
        expected: [[{ error: ErrorType.NAME }, 0, 18, 0], [0, { error: ErrorType.VALUE }, 0, { error: ErrorType.NUM }]],
    },
    { label: 'Serial number is date string', args: ['2020-01-02 7:45:18'], expected: 18 },
    { label: 'Serial number is error', args: [{ error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Serial number is normal', args: [43832.233], expected: 31 },
    { label: 'keeps the time portion when the date portion is serial 60', args: [60.5], expected: 0 },
];

describe('SECOND', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_DATE.SECOND, testCase);
    });
});

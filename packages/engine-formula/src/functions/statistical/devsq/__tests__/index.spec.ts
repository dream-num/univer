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
import { FUNCTION_NAMES_STATISTICAL } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'Value is can not calculate',
        args: [null, [[null, null], [null, null], [null, null]]],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Value is error',
        args: [{ error: ErrorType.NAME }, [[45.35, 47.65], [17.56, 18.44], [16.09, 16.91]]],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is error',
        args: [[[45.35, 47.65], [17.56, 18.44], [16.09, 16.91]], [[{ error: ErrorType.NAME }, 35], [11, 25], [10, 23]]],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is normal',
        args: [[[58, 35], [11, 25], [10, 23]], [[45.35, 47.65], [17.56, 18.44], [16.09, 16.91]]],
        expected: 2736.3684000000003,
    },
    {
        label: 'Value is null or normal string or boolean',
        args: [null, [[45.35, 'test'], [true, 18.44], [16.09, false]], 1],
        expected: 1021.1506000000002,
    },
];

describe('DEVSQ', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.DEVSQ, testCase);
    });
});

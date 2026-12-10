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
        label: 'Calculate df test',
        args: [[[58, 35, 11, 25, 10, 23]], [[45.35, 47.65], [17.56, 18.44], [16.09, 16.91]]],
        expected: 0.006376242215026103,
    },
    {
        label: 'Calculate df test',
        args: [[[58], [35], [11], [25], [10], [23]], [[45.35, 47.65], [17.56, 18.44], [16.09, 16.91]]],
        expected: 0.006376242215026103,
    },
    {
        label: 'ExpectedRange value has 0',
        args: [[[58, 35], [11, 25], [10, 23]], [[45.35, 0], [17.56, 18.44], [16.09, 16.91]]],
        expected: { error: ErrorType.DIV_BY_ZERO },
    },
    {
        label: 'Value is can not calculate',
        args: [[[58, null], [11, 'test'], [10, true]], [[false, 47.65], [null, 18.44], ['test', 16.91]]],
        expected: { error: ErrorType.DIV_BY_ZERO },
    },
    {
        label: 'Value is error',
        args: [{ error: ErrorType.NAME }, [[45.35, 47.65], [17.56, 18.44], [16.09, 16.91]]],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is error',
        args: [[[58, 35], [11, 25], [10, 23]], { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is error',
        args: [[[{ error: ErrorType.NAME }, 35], [11, 25], [10, 23]], [[45.35, 47.65], [17.56, 18.44], [16.09, 16.91]]],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is error',
        args: [[[58, 35], [11, 25], [10, 23]], [[{ error: ErrorType.NAME }, 47.65], [17.56, 18.44], [16.09, 16.91]]],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is normal',
        args: [[[58, 35], [11, 25], [10, 23]], [[45.35, 47.65], [17.56, 18.44], [16.09, 16.91]]],
        expected: 0.0003081920170083095,
    },
    {
        label: 'Value is null',
        args: [null, [[45.35, 47.65], [17.56, 18.44], [16.09, 16.91]]],
        expected: { error: ErrorType.VALUE },
    },
    { label: 'Value is null', args: [[[58, 35], [11, 25], [10, 23]], null], expected: { error: ErrorType.VALUE } },
    { label: 'Value length is equal to 1', args: [[[58]], [[45.35]]], expected: { error: ErrorType.NA } },
    {
        label: 'Value length is not equal',
        args: [[[58, 35], [11, 25]], [[45.35, 47.65], [17.56, 18.44], [16.09, 16.91]]],
        expected: { error: ErrorType.NA },
    },
];

describe('CHISQ.TEST', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.CHISQ_TEST, testCase);
    });
});

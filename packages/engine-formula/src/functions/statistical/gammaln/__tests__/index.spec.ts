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
    { label: 'More test', args: [2], expected: 0 },
    { label: 'Value is 0 or negative integers', args: [0], expected: { error: ErrorType.NUM } },
    { label: 'Value is 0 or negative integers', args: [-1], expected: { error: ErrorType.NUM } },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]]],
        expected: [[0, { error: ErrorType.VALUE }, -0.09348151082957568, 0, { error: ErrorType.NUM }, { error: ErrorType.NUM }], [{ error: ErrorType.NUM }, 359.1342053695754, 0.17862203839074242, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is array', args: [[[0.123]]], expected: 2.036327503417766 },
    { label: 'Value is boolean', args: [true], expected: 0 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [2.5], expected: 0.2846828704729183 },
    { label: 'Value is normal string', args: ['test'], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null], expected: { error: ErrorType.NUM } },
    { label: 'Value is number string', args: ['4'], expected: 1.791759469228055 },
];

describe('GAMMALN', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.GAMMALN, testCase);
    });
});

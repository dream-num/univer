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
    { label: 'Alpha and beta value test', args: [0.068094, 0, 2], expected: { error: ErrorType.NUM } },
    { label: 'Alpha and beta value test', args: [0.068094, 9, 0], expected: { error: ErrorType.NUM } },
    { label: 'Alpha and beta value test', args: [0.068094, 1, 1], expected: 0.0705233277521919 },
    { label: 'Probability value test', args: [0, 9, 2], expected: 0 },
    { label: 'Probability value test', args: [1, 9, 2], expected: { error: ErrorType.NUM } },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], 9, 2],
        expected: [[{ error: ErrorType.NUM }, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NUM }, 0, 0], [0, { error: ErrorType.NUM }, { error: ErrorType.NUM }, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is boolean', args: [true, 9, 2], expected: { error: ErrorType.NUM } },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 9, 2], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [0.068094, { error: ErrorType.NAME }, 2], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [0.068094, 9, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [0.068094, 9, 2], expected: 10.00001119143767 },
    { label: 'Value is normal string', args: ['test', 9, 2], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 9, 2], expected: 0 },
];

describe('GAMMA.INV', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.GAMMA_INV, testCase);
    });
});

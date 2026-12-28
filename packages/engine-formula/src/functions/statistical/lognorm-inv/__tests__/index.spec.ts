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
    { label: 'More test', args: [0.012548, 100000, 1.987], expected: { error: ErrorType.NUM } },
    { label: 'StandardDev value test', args: [0.2069, 6, 0], expected: { error: ErrorType.NUM } },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], 6, 4],
        expected: [[{ error: ErrorType.NUM }, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NUM }, { error: ErrorType.NUM }, { error: ErrorType.NUM }], [{ error: ErrorType.NUM }, { error: ErrorType.NUM }, { error: ErrorType.NUM }, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is boolean', args: [true, 6, 4], expected: { error: ErrorType.NUM } },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 6, 4], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [0.2069, { error: ErrorType.NAME }, 4], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [0.2069, 6, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [0.2069, 6, 4], expected: 15.349777717590818 },
    { label: 'Value is normal string', args: ['test', 6, 4], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 6, 4], expected: { error: ErrorType.NUM } },
];

describe('LOGNORM.INV', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.LOGNORM_INV, testCase);
    });
});

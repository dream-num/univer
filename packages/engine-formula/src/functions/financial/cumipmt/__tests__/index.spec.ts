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
import { FUNCTION_NAMES_FINANCIAL } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'Rate <= 0 or nper <= 0 or pv <= 0', args: [0, 360, 125000, 1, 2, 0], expected: { error: ErrorType.NUM } },
    {
        label: 'Rate <= 0 or nper <= 0 or pv <= 0',
        args: [0.0075, 0, 125000, 1, 2, 0],
        expected: { error: ErrorType.NUM },
    },
    { label: 'Rate <= 0 or nper <= 0 or pv <= 0', args: [0.0075, 360, 0, 1, 2, 0], expected: { error: ErrorType.NUM } },
    { label: 'Type value is not 0 or 1', args: [0.0075, 360, 125000, 1, 2, 0.1], expected: { error: ErrorType.NUM } },
    { label: 'Type value is not 0 or 1', args: [0.0075, 360, 125000, 1, 2, 1.1], expected: { error: ErrorType.NUM } },
    {
        label: 'Value is array',
        args: [[[{ number: 40997, format: 'yyyy-m-d' }, 'test', true, false, { error: ErrorType.NAME }]], 360, 125000, 1, 2, 0],
        expected: [[-10249250000, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is boolean', args: [0.0075, 360, 125000, true, 2, 0], expected: { error: ErrorType.VALUE } },
    {
        label: 'Value is error',
        args: [{ error: ErrorType.NAME }, 360, 125000, 1, 2, 0],
        expected: { error: ErrorType.NAME },
    },
    { label: 'Value is normal', args: [0.0075, 360, 125000, 1, 2, 0], expected: -1874.4879129661426 },
    { label: 'Value is normal', args: [0.0075, 360, 125000, 1, 2, 1], expected: -930.0128168398438 },
    { label: 'Value is normal string', args: ['test', 360, 125000, 1, 2, 0], expected: { error: ErrorType.VALUE } },
    { label: 'StartPeriod < 1 or endPeriod < 1 or startPeriod > endPeriod', args: [0.0075, 360, 125000, 0, 2, 0], expected: { error: ErrorType.NUM } },
    { label: 'StartPeriod < 1 or endPeriod < 1 or startPeriod > endPeriod', args: [0.0075, 360, 125000, 1, 0, 0], expected: { error: ErrorType.NUM } },
    { label: 'StartPeriod < 1 or endPeriod < 1 or startPeriod > endPeriod', args: [0.0075, 360, 125000, 3, 2, 0], expected: { error: ErrorType.NUM } },
    { label: 'StartPeriod < 1 or endPeriod < 1 or startPeriod > endPeriod', args: [0.0075, 360, 125000, 1.1, 1.1, 0], expected: 0 },
];

describe('CUMIPMT', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.CUMIPMT, testCase);
    });
});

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
import { FUNCTION_NAMES_MATH } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]]],
        expected: [[1.1883951057781212, { error: ErrorType.VALUE }, 1.0610205637991976, 1.1883951057781212, { error: ErrorType.DIV_BY_ZERO }, { error: ErrorType.DIV_BY_ZERO }], [{ error: ErrorType.DIV_BY_ZERO }, -1.9748575314241, 1.3918566499664045, { error: ErrorType.VALUE }, -7.086167395737187, { error: ErrorType.NAME }]],
    },
    { label: 'Value is blank cell', args: [null], expected: { error: ErrorType.DIV_BY_ZERO } },
    { label: 'Value is boolean', args: [false], expected: { error: ErrorType.DIV_BY_ZERO } },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal number', args: [1], expected: 1.1883951057781212 },
    { label: 'Value is normal string', args: ['test'], expected: { error: ErrorType.VALUE } },
    { label: 'Value is number 2**27', args: [134217728], expected: { error: ErrorType.NUM } },
    { label: 'Value is number negative', args: [-2], expected: -1.0997501702946164 },
    { label: 'Value is number string', args: ['1.5'], expected: 1.0025113042467249 },
];

describe('CSC', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_MATH.CSC, testCase);
    });
});

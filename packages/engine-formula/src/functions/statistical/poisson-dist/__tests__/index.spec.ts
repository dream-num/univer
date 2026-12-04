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
    { label: 'Cumulative value test', args: [2, 5, false], expected: 0.08422433748856831 },
    { label: 'More test', args: [17.16017, 0.1, false], expected: 2.543911722940458e-32 },
    { label: 'More test', args: [17.16017, 2, false], expected: 4.9871501895202335e-11 },
    { label: 'More test', args: [0.25, 0, false], expected: 1 },
    { label: 'More test', args: [139.7316, 161, false], expected: 0.006988809923044874 },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], 5, true],
        expected: [[0.040427681994512785, { error: ErrorType.VALUE }, 0.040427681994512785, 0.040427681994512785, 0.006737946999085467, 0.006737946999085467], [0.006737946999085467, 1, 0.12465201948308118, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is boolean', args: [true, 5, true], expected: 0.040427681994512785 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 5, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [2, { error: ErrorType.NAME }, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [2, 5, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [2, 5, true], expected: 0.12465201948308118 },
    { label: 'Value is normal string', args: ['test', 5, true], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 5, true], expected: 0.006737946999085467 },
    { label: 'X and mean value test', args: [-2, 5, true], expected: { error: ErrorType.NUM } },
    { label: 'X and mean value test', args: [2, -5, true], expected: { error: ErrorType.NUM } },
];

describe('POISSON.DIST', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.POISSON_DIST, testCase);
    });
});

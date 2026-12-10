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
    { label: 'Cumulative value test', args: [1, 2, false], expected: 0.1924500897298744 },
    { label: 'DegFreedom value test', args: [1, 0, true], expected: { error: ErrorType.NUM } },
    { label: 'DegFreedom value test', args: [1, 10000000001, true], expected: { error: ErrorType.NUM } },
    { label: 'More test', args: [0.1, 900000000, 1], expected: 0.5398278372658931 },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], 2, true],
        expected: [[0.7886751345948129, { error: ErrorType.VALUE }, 0.8281271921680472, 0.7886751345948129, 0.5, 0.5], [0.5, 0.9999500074987502, 0.9279202455242207, { error: ErrorType.VALUE }, 0.04773298313335457, { error: ErrorType.NAME }]],
    },
    { label: 'Value is boolean', args: [true, 2, true], expected: 0.7886751345948129 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, 2, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [1, { error: ErrorType.NAME }, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [1, 2, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [1, 2, true], expected: 0.7886751345948129 },
    { label: 'Value is normal string', args: ['test', 2, true], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, 2, true], expected: 0.5 },
];

describe('T.DIST', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.T_DIST, testCase);
    });
});

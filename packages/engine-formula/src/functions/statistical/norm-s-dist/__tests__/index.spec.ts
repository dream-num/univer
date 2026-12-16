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
    { label: 'Cumulative value test', args: [1.2069, false], expected: 0.19258024822910252 },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], true],
        expected: [[0.8413447460685429, { error: ErrorType.VALUE }, 0.890651447574308, 0.8413447460685429, 0.5, 0.5], [0.5, 1, 0.9903581300546417, { error: ErrorType.VALUE }, 0.0013498980316300957, { error: ErrorType.NAME }]],
    },
    { label: 'Value is boolean', args: [true, true], expected: 0.8413447460685429 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }, true], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [1.2069, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal', args: [1.2069, true], expected: 0.8862646711511419 },
    { label: 'Value is normal string', args: ['test', true], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [null, true], expected: 0.5 },
];

describe('NORM.S.DIST', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.NORM_S_DIST, testCase);
    });
});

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
import { FUNCTION_NAMES_COMPATIBILITY } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'More test', args: [20, 20, 20, 20], expected: 1 },
    { label: 'NumberPop value test', args: [1, 4, 8, -20], expected: { error: ErrorType.NUM } },
    { label: 'NumberPop value test', args: [1, 4, 8, true], expected: { error: ErrorType.NUM } },
    { label: 'NumberPop value test', args: [1, 4, 8, null], expected: { error: ErrorType.NUM } },
    { label: 'NumberPop value test', args: [1, 4, 8, 'test'], expected: { error: ErrorType.VALUE } },
    { label: 'NumberPop value test', args: [1, 4, 8, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'NumberSample value test', args: [1, -1, 8, 20], expected: { error: ErrorType.NUM } },
    { label: 'NumberSample value test', args: [1, 22, 8, 20], expected: { error: ErrorType.NUM } },
    { label: 'NumberSample value test', args: [1, true, 8, 20], expected: 0.40000000000006153 },
    { label: 'NumberSample value test', args: [1, null, 8, 20], expected: 0 },
    { label: 'NumberSample value test', args: [1, 'test', 8, 20], expected: { error: ErrorType.VALUE } },
    {
        label: 'NumberSample value test',
        args: [1, { error: ErrorType.NAME }, 8, 20],
        expected: { error: ErrorType.NAME },
    },
    { label: 'PopulationS value test', args: [1, 4, -1, 20], expected: { error: ErrorType.NUM } },
    { label: 'PopulationS value test', args: [1, 4, 21, 20], expected: { error: ErrorType.NUM } },
    { label: 'PopulationS value test', args: [1, 4, true, 20], expected: 0.1999999999999999 },
    { label: 'PopulationS value test', args: [1, 4, null, 20], expected: 0 },
    { label: 'PopulationS value test', args: [1, 4, 'test', 20], expected: { error: ErrorType.VALUE } },
    {
        label: 'PopulationS value test',
        args: [1, 4, { error: ErrorType.NAME }, 20],
        expected: { error: ErrorType.NAME },
    },
    { label: 'SampleS value test', args: [-1, 4, 8, 20], expected: { error: ErrorType.NUM } },
    { label: 'SampleS value test', args: [5, 4, 8, 20], expected: 0 },
    { label: 'SampleS value test', args: [true, 4, 8, 20], expected: 0.36326109391187805 },
    { label: 'SampleS value test', args: [null, 4, 8, 20], expected: 0.10216718266272577 },
    { label: 'SampleS value test', args: ['test', 4, 8, 20], expected: { error: ErrorType.VALUE } },
    { label: 'SampleS value test', args: [{ error: ErrorType.NAME }, 4, 8, 20], expected: { error: ErrorType.NAME } },
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], 4, 8, 20],
        expected: [[0.36326109391187805, { error: ErrorType.VALUE }, 0.36326109391187805, 0.36326109391187805, 0.10216718266272577, 0.10216718266272577], [0.10216718266272577, 0, 0.38142414860735085, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.NAME }]],
    },
    {
        label: 'Value is array',
        args: [[[1], [4], [8], [20]], [[4], [8], [20]], 8, 20],
        expected: [[0.36326109391187805], [0.2750654917849615], [1], [{ error: ErrorType.NA }]],
    },
    { label: 'Value is large number', args: [1, 100000, 1000000, 10000000], expected: 0 },
    { label: 'Value is normal', args: [1, 4, 8, 20], expected: 0.36326109391187805 },
];

describe('HYPGEOMDIST', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_COMPATIBILITY.HYPGEOMDIST, testCase);
    });
});

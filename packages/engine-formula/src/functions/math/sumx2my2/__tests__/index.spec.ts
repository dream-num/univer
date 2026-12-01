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
    { label: 'Value is normal number', args: [1, 2], expected: -3 },
    { label: 'Value is number string', args: ['-3', 2], expected: { error: ErrorType.DIV_BY_ZERO } },
    { label: 'arrayX is number, arrayY is blank cell', args: [1, null], expected: { error: ErrorType.VALUE } },
    { label: 'arrayX is number, arrayY is bo', args: [1, true], expected: { error: ErrorType.DIV_BY_ZERO } },
    { label: 'arrayX is number, arrayY is bo', args: [1, false], expected: { error: ErrorType.DIV_BY_ZERO } },
    {
        label: 'arrayX is number, arrayY is error',
        args: [1, { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    { label: 'arrayX is number, arrayY is string', args: [1, 'test'], expected: { error: ErrorType.DIV_BY_ZERO } },
    {
        label: 'arrayX.length !== arrayY.length',
        args: [1, [[1, null], [0, { error: ErrorType.VALUE }]]],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'arrayX.length === arrayY.length',
        args: [[[1, 2, 3], [4, 5, 6]], [[1, null], ['test', 2], [3, true]]],
        expected: 28,
    },
];

describe('SUMX2MY2', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_MATH.SUMX2MY2, testCase);
    });
});

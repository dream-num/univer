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
import { FUNCTION_NAMES_LOGICAL } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'returns the Excel-compatible ratio for scalar values',
        args: [185980, 229829],
        expected: 0.8092103259379799,
    },
    {
        label: 'sums ranges before dividing and reports a zero denominator',
        args: [[[10], [5]], [[10], [20], [5]]],
        expected: 0.42857142857142855,
    },
    {
        label: 'sums ranges before dividing and reports a zero denominator',
        args: [[[10], [5]], 0],
        expected: { error: ErrorType.DIV_BY_ZERO },
    },
];

describe('PERCENTOF', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_LOGICAL.PERCENTOF, testCase);
    });
});

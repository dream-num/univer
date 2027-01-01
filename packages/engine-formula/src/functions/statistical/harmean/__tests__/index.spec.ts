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
    {
        label: 'Returns #NUM! when finite reciprocals overflow their sum',
        args: [2.3e-308, 2.3e-308, 2.3e-308, 2.3e-308, 2.3e-308],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'More test',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]]],
        expected: { error: ErrorType.NAME },
    },
    { label: 'Value is normal', args: [[[4, 5, 8, 7, 11, 4]], 3], expected: 5.028375962061728 },
    {
        label: 'Value is not has number',
        args: [[[true, false, null, 'test', null, null]]],
        expected: { error: ErrorType.NA },
    },
    {
        label: 'Value is single cell = null/boolean/string/error/negtive number',
        args: [3, null, true, 'test'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is single cell = null/boolean/string/error/negtive number',
        args: [3, null, true, { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is single cell = null/boolean/string/error/negtive number',
        args: [3, null, true, -3],
        expected: { error: ErrorType.NUM },
    },
];

describe('HARMEAN', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_STATISTICAL.HARMEAN, testCase);
    });
});

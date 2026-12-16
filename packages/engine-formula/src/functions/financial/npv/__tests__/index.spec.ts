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
    {
        label: 'Value is array',
        args: [[[0.1, -0.1, -1]], [[-10000, 3000, 4200, 6800]]],
        expected: [[{ number: 1188.4434123352207, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' }, 8718.183203779909, { error: ErrorType.DIV_BY_ZERO }]],
    },
    {
        label: 'Value is array',
        args: [[[0.1, -0.1, -1]], [[1.02, 'test', true, false, null], [-700000, 120000, 150000, 210000, 260000]]],
        expected: [[{ number: -108744.97535213304, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' }, 373909.0553792423, { error: ErrorType.DIV_BY_ZERO }]],
    },
    {
        label: 'Value is boolean',
        args: [0.1, [[-10000, 3000, 4200, 6800]], true],
        expected: { number: 1189.0643336582798, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    {
        label: 'Value is error',
        args: [{ error: ErrorType.NAME }, [[-10000, 3000, 4200, 6800]]],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is error',
        args: [0.1, [[-10000, 3000, 4200, 6800]], { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is error',
        args: [0.1, [[-10000, 3000, 4200, 6800]], [[1.02, 'test', true, false, { error: ErrorType.NAME }, null], [-700000, 120000, 150000, 180000, 210000, 260000]]],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is normal',
        args: [0.1, [[-10000, 3000, 4200, 6800]]],
        expected: { number: 1188.4434123352207, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    {
        label: 'Value is normal string',
        args: [0.1, [[-10000, 3000, 4200, 6800]], 'test'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal string',
        args: ['test', [[-10000, 3000, 4200, 6800]]],
        expected: { error: ErrorType.VALUE },
    },
];

describe('NPV', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.NPV, testCase);
    });
});

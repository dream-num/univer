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
        label: 'Cost <= 0 or salvage < 0 or cost < salvage',
        args: [0, 3000, 6, 1, 2],
        expected: { number: 0, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    {
        label: 'Cost <= 0 or salvage < 0 or cost < salvage',
        args: [24000, -1, 6, 1, 2],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Cost <= 0 or salvage < 0 or cost < salvage',
        args: [24000, 1000000, 6, 1, 2],
        expected: { number: 0, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    { label: 'Cost is normal string', args: ['test', 3000, 6, 1, null], expected: { error: ErrorType.VALUE } },
    {
        label: 'Value is normal',
        args: [24000, 3000, 6, 1, 2],
        expected: { number: 7999.999999999998, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    { label: 'Period <= 0 or period is last or period > life', args: [24000, 3000, 6, 0, 2], expected: { error: ErrorType.NUM } },
    {
        label: 'Period <= 0 or period is last or period > life',
        args: [24000, 3000, 6, 6, 2],
        expected: { number: 160.49382716049558, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    { label: 'Period <= 0 or period is last or period > life', args: [24000, 3000, 6, 7, 2], expected: { error: ErrorType.NUM } },
    {
        label: 'value is array',
        args: [[[24000, 'test', true, false, { error: ErrorType.NAME }, null]], 3000, 6, 1, 2],
        expected: [[{ number: 7999.999999999998, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' }, { error: ErrorType.VALUE }, 0, 0, { error: ErrorType.NAME }, 0]],
    },
];

describe('DDB', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.DDB, testCase);
    });
});

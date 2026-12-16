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
        args: [0, 1000000, 6, 1, 7],
        expected: { number: 0, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    {
        label: 'Cost <= 0 or salvage < 0 or cost < salvage',
        args: [2400, -1, 6, 1, 7],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Cost <= 0 or salvage < 0 or cost < salvage',
        args: [10000, 1000000, 6, 1, 7],
        expected: { number: -6731.666666666667, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    { label: 'Cost is normal string', args: ['test', 1000000, 6, 1, null], expected: { error: ErrorType.VALUE } },
    {
        label: 'Value is normal',
        args: [10000000, 1000000, 6, 1, 7],
        expected: { number: 1860833.3333333333, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    { label: 'Period <= 0 or period is last or period > life', args: [10000000, 1000000, 6, 0, 7], expected: { error: ErrorType.NUM } },
    {
        label: 'Period <= 0 or period is last or period > life',
        args: [10000000, 1000000, 6, 6, 7],
        expected: { number: 558417.5673602847, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    {
        label: 'Period <= 0 or period is last or period > life',
        args: [10000000, 1000000, 6, 7, 7],
        expected: { number: 158450.9847384808, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    {
        label: 'Period <= 0 or period is last or period > life',
        args: [10000000, 1000000, 6, 0.1, 7],
        expected: { number: 1860833.3333333333, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    {
        label: 'Period <= 0 or period is last or period > life',
        args: [10000000, 1000000, 6, 2, 7],
        expected: { number: 2596394.166666667, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    {
        label: 'value is array',
        args: [[[1000000, 'test', true, false, { error: ErrorType.NAME }, null]], 10000, 6, 1, 7],
        expected: [[{ number: 312666.6666666667, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' }, { error: ErrorType.VALUE }, -2.1245, 0, { error: ErrorType.NAME }, 0]],
    },
];

describe('DB', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.DB, testCase);
    });
});

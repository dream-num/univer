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
    { label: 'Salvage < 0', args: [300000, -1, 10, 10], expected: { error: ErrorType.NUM } },
    {
        label: 'Value is boolean',
        args: [300000, 75000, true, 1],
        expected: { number: 225000, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    { label: 'Value is error', args: [300000, { error: ErrorType.NAME }, 10, 10], expected: { error: ErrorType.NAME } },
    {
        label: 'Value is error',
        args: [300000, 75000, { error: ErrorType.NAME }, 10],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is error',
        args: [300000, 75000, 10, { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is normal',
        args: [300000, 75000, 10, 10],
        expected: { number: 4090.909090909091, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    { label: 'Value is normal string', args: ['test', 75000, 10, 10], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [300000, 75000, null, 10], expected: { error: ErrorType.NUM } },
    { label: 'Per > life', args: [300000, 75000, 10, 11], expected: { error: ErrorType.NUM } },
    {
        label: 'value is array',
        args: [[['test', 0.06, false], [true, null, { error: ErrorType.NAME }], [-22, 1.23, 100]], [[true, -200, false, null]], [[true], [10], [false], [null]], 1],
        expected: [[{ error: ErrorType.VALUE }, { error: ErrorType.NUM }, 0, { error: ErrorType.NA }], [0, { error: ErrorType.NUM }, { error: ErrorType.NAME }, { error: ErrorType.NA }], [{ error: ErrorType.NUM }, { error: ErrorType.NUM }, { error: ErrorType.NUM }, { error: ErrorType.NA }], [{ error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }]],
    },
];

describe('SYD', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.SYD, testCase);
    });
});

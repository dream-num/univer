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
        label: 'Value is boolean',
        args: [300000, 75000, true],
        expected: { number: 225000, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    { label: 'Value is error', args: [300000, { error: ErrorType.NAME }, 10], expected: { error: ErrorType.NAME } },
    { label: 'Value is error', args: [300000, 75000, { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    {
        label: 'Value is normal',
        args: [300000, 75000, 10],
        expected: { number: 22500, format: '"$"#,##0.00_);[Red]("$"#,##0.00)' },
    },
    { label: 'Value is normal string', args: ['test', 75000, 10], expected: { error: ErrorType.VALUE } },
    { label: 'Value is null', args: [300000, 75000, null], expected: { error: ErrorType.DIV_BY_ZERO } },
    {
        label: 'value is array',
        args: [[['test', 0.06, false], [true, null, { error: ErrorType.NAME }], [-22, 1.23, 100]], [[true, -200, false, null]], [[true], [10], [false], [null]]],
        expected: [[{ error: ErrorType.VALUE }, 200.06, 0, { error: ErrorType.NA }], [0, 20, { error: ErrorType.NAME }, { error: ErrorType.NA }], [{ error: ErrorType.DIV_BY_ZERO }, { error: ErrorType.DIV_BY_ZERO }, { error: ErrorType.DIV_BY_ZERO }, { error: ErrorType.NA }], [{ error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }]],
    },
];

describe('SLN', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.SLN, testCase);
    });
});

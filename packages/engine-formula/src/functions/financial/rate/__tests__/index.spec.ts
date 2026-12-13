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
        label: 'Calculates rate correctly with mixed signs',
        args: [48, 0, -8000, 9000],
        expected: 0.0024568263065511157,
    },
    {
        label: 'Converts type parameter using standard boolean conversion (non-zero = 1, zero = 0)',
        args: [48, -1000, 100000, 0, 0, 0.1],
        expected: -0.026753034566351048,
    },
    {
        label: 'Converts type parameter using standard boolean conversion (non-zero = 1, zero = 0)',
        args: [48, -1000, 100000, 0, 1, 0.1],
        expected: -0.027673898277333554,
    },
    {
        label: 'Converts type parameter using standard boolean conversion (non-zero = 1, zero = 0)',
        args: [48, -1000, 100000, 0, 0.2, 0.1],
        expected: -0.027673898277333554,
    },
    {
        label: 'Converts type parameter using standard boolean conversion (non-zero = 1, zero = 0)',
        args: [48, -1000, 100000, 0, -1, 0.1],
        expected: -0.027673898277333554,
    },
    {
        label: 'Converts type parameter using standard boolean conversion (non-zero = 1, zero = 0)',
        args: [48, -1000, 100000, 0, 0.49, 0.1],
        expected: -0.027673898277333554,
    },
    {
        label: 'Correctly calculates long-term growth-only rate even with zero guess',
        args: [90, 0, -1000, 7500000, 0, 0],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Rejects invalid sign convention with PMT=0',
        args: [90, 0, 1000, 7500000],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Returns #NUM! when all cash flows have the same negative sign',
        args: [12, -100, -1000, -100],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Returns #NUM! when all cash flows have the same positive sign',
        args: [12, 100, 1000, 100],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Value is array',
        args: [[['test', 0.06, false], [true, null, { error: ErrorType.NAME }], [-22, 1.23, 100]], [[true, -200, false, null]], [[true], [10], [false], [null]], 0, 0, 0.1],
        expected: [[{ error: ErrorType.VALUE }, 39.93118175604698, { error: ErrorType.NUM }, { error: ErrorType.NA }], [{ error: ErrorType.NUM }, { error: ErrorType.NUM }, { error: ErrorType.NAME }, { error: ErrorType.NA }], [{ error: ErrorType.NUM }, { error: ErrorType.NUM }, { error: ErrorType.NUM }, { error: ErrorType.NA }], [{ error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }, { error: ErrorType.NA }]],
    },
    { label: 'Value is blank cell', args: [null, -200, 100000, 0, 0, 0.1], expected: { error: ErrorType.NUM } },
    { label: 'Value is boolean', args: [true, -200, 100000, 0, 0, 0.1], expected: -0.998 },
    {
        label: 'Value is error',
        args: [{ error: ErrorType.NAME }, -200, 100000, 0, 0, 0.1],
        expected: { error: ErrorType.NAME },
    },
    { label: 'Value is normal', args: [48, -200, 100000, 0, 0, 0.1], expected: -0.07263177007660084 },
    { label: 'Value is normal', args: [48, -200, 100000, 0, 1, 0.1], expected: -0.0745901334109087 },
    { label: 'Value is normal string', args: ['test', -200, 100000, 0, 0, 0.1], expected: { error: ErrorType.VALUE } },
];

describe('RATE', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.RATE, testCase);
    });
});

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

import { DateSystem } from '@univerjs/core';
import { describe, it } from 'vitest';
import type { IRegisteredFunctionCase } from '../../../__tests__/registered-function-case';
import { expectRegisteredFunctionResult } from '../../../__tests__/registered-function-case';
import { ErrorType } from '../../../../basics/error-type';
import { FUNCTION_NAMES_FINANCIAL } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 98.45, 100, 2, 5],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 98.45, 100, 2, 0],
        expected: 0.08048411336266346,
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 98.45, 100, 2, 2],
        expected: 0.08048425764655957,
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 98.45, 100, 2, 3],
        expected: 0.08048411723139595,
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 98.45, 100, 2, 4],
        expected: 0.08048411336266346,
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 98.45, 100, 2, null],
        expected: 0.08048411336266346,
    },
    {
        label: 'Frequency value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 98.45, 100, 3, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Frequency value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 98.45, 100, 1, 1],
        expected: 0.08044675194849511,
    },
    {
        label: 'Frequency value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 98.45, 100, 4, 1],
        expected: 0.08049213260841771,
    },
    {
        label: 'Pr <= 0 || redemption <= 0',
        args: ['2008-11-11', '2021-3-1', 0.0785, 0, 100, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Pr <= 0 || redemption <= 0',
        args: ['2008-11-11', '2021-3-1', 0.0785, 98.45, 0, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Rate < 0',
        args: ['2008-11-11', '2021-3-1', -0.0785, 98.45, 100, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Settlement >= maturity',
        args: ['2028-11-11', '2021-3-1', 0.0785, 98.45, 100, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Value is array',
        args: [[[{ number: 40997, format: 'yyyy-m-d' }, 'test', true, false, { error: ErrorType.NAME }]], '2021-3-1', 0.0785, 98.45, 100, 2, 1],
        expected: [[0.080956733584875, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
    {
        label: 'Value is boolean',
        args: ['2008-11-11', '2021-3-1', 0.0785, 98.45, 100, true, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is error',
        args: [{ error: ErrorType.NAME }, '2021-3-1', 0.0785, 98.45, 100, 2, 1],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is normal',
        args: ['2008-11-11', '2021-3-1', 0.0785, 98.45, 100, 2, 1],
        expected: 0.08048420029517415,
    },
    {
        label: 'Value is normal',
        args: ['2008-11-11', '2009-3-1', 0.0785, 98.45, 100, 2, 1],
        expected: 0.12952250829599998,
    },
    {
        label: 'Value is normal string',
        args: ['test', '2021-3-1', 0.0785, 98.45, 100, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal string',
        args: ['2008-11-11', 'test', 0.0785, 98.45, 100, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal string',
        args: ['2008-11-11', '2021-3-1', 'test', 98.45, 100, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [0, 366, 0.08, 90, 100, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [0, 366, 0.08, 90, 100, 2, 1],
        expected: 0.19483918282718918,
        dateSystem: DateSystem.Date1904,
    },
];

describe('YIELD', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.YIELD, testCase);
    });
});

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
        args: ['2008-11-11', '2021-3-1', 0.0785, 0.0625, 100, 2, 5],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 0.0625, 100, 2, 0],
        expected: 113.58133215206833,
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 0.0625, 100, 2, 2],
        expected: 113.57920636475004,
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 0.0625, 100, 2, 3],
        expected: 113.58127386649706,
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 0.0625, 100, 2, 4],
        expected: 113.58133215206833,
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 0.0625, 100, 2, null],
        expected: 113.58133215206833,
    },
    {
        label: 'Frequency value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 0.0625, 100, 3, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Frequency value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 0.0625, 100, 1, 1],
        expected: 113.40580881052651,
    },
    {
        label: 'Frequency value test',
        args: ['2008-11-11', '2021-3-1', 0.0785, 0.0625, 100, 4, 1],
        expected: 113.6623345039187,
    },
    {
        label: 'Rate < 0',
        args: ['2008-11-11', '2021-3-1', -0.0785, 0.0625, 100, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Settlement >= maturity',
        args: ['2028-11-11', '2021-3-1', 0.0785, 0.0625, 100, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Value is array',
        args: [[[{ number: 40997, format: 'yyyy-m-d' }, 'test', true, false, { error: ErrorType.NAME }]], '2021-3-1', 0.0785, 0.0625, 100, 2, 1],
        expected: [[110.81060742265558, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
    {
        label: 'Value is boolean',
        args: ['2008-11-11', '2021-3-1', 0.0785, 0.0625, 100, true, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is error',
        args: [{ error: ErrorType.NAME }, '2021-3-1', 0.0785, 0.0625, 100, 2, 1],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is normal',
        args: ['2008-11-11', '2021-3-1', 0.0785, 0.0625, 100, 2, 1],
        expected: 113.58003983610453,
    },
    {
        label: 'Value is normal string',
        args: ['test', '2021-3-1', 0.0785, 0.0625, 100, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal string',
        args: ['2008-11-11', 'test', 0.0785, 0.0625, 100, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal string',
        args: ['2008-11-11', '2021-3-1', 'test', 0.0625, 100, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Yld < 0',
        args: ['2008-11-11', '2021-3-1', 0.0785, -0.0625, 100, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [0, 366, 0.08, 0.09, 100, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [0, 366, 0.08, 0.09, 100, 2, 1],
        expected: 99.06366612485978,
        dateSystem: DateSystem.Date1904,
    },
];

describe('PRICE', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.PRICE, testCase);
    });
});

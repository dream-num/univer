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
        label: 'Basis value is 0|1|3|4',
        args: [2400, '2008/8/19', '2008/12/31', 300, 0, 0.15, 2],
        expected: { error: ErrorType.NUM },
    },
    { label: 'Basis value is 0|1|3|4', args: [2400, '2008/8/19', '2008/12/31', 300, 0, 0.15, 0], expected: 132 },
    {
        label: 'Basis value is 0|1|3|4',
        args: [2400, '2008/8/19', '2008/12/31', 300, 0, 0.15, 1],
        expected: 131.80327868852459,
    },
    {
        label: 'Basis value is 0|1|3|4',
        args: [2400, '2008/8/19', '2008/12/31', 300, 0, 0.15, 3],
        expected: 132.16438356164383,
    },
    { label: 'Basis value is 0|1|3|4', args: [2400, '2008/8/19', '2008/12/31', 300, 0, 0.15, 4], expected: 131 },
    {
        label: 'Cost <= 0 or salvage < 0 or cost < salvage',
        args: [0, '2008/8/19', '2008/12/31', 300, 1, 0.15, 0],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Cost <= 0 or salvage < 0 or cost < salvage',
        args: [2400, '2008/8/19', '2008/12/31', -1, 1, 0.15, 0],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Cost <= 0 or salvage < 0 or cost < salvage',
        args: [100, '2008/8/19', '2008/12/31', 200, 1, 0.15, 0],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Cost is normal string',
        args: ['test', '2008/8/19', '2008/12/31', 300, 1, 0.15, 0],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Cost is normal string',
        args: [2400, 'test', '2008/12/31', 300, 1, 0.15, 0],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Cost is normal string',
        args: [2400, '2008/8/19', 'test', 300, 1, 0.15, 0],
        expected: { error: ErrorType.VALUE },
    },
    { label: 'Rate <= 0', args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0, 0], expected: { error: ErrorType.NUM } },
    { label: 'Value is normal', args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.15, 0], expected: 360 },
    { label: 'Value is normal, life < 0', args: [2400, '2008/8/19', '2009/12/31', 2100, 1, 0.6, 0], expected: 0 },
    { label: 'checks the serial-zero boundary in both date systems', args: [100, 0, 366, 0, 1, 0.1, 1], expected: 10 },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [100, 0, 366, 0, 1, 0.1, 1],
        expected: 10,
        dateSystem: DateSystem.Date1904,
    },
    {
        label: 'DatePurchased > firstPeriod',
        args: [2400, '2008/12/31', '2008/8/19', 300, 1, 0.15, 0],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Period < 0 or period = 0 or period is last or period > maxPeriod',
        args: [2400, '2008/8/19', '2008/12/31', 300, -1, 0.15, 0],
        expected: { error: ErrorType.NUM },
    },
    { label: 'Period < 0 or period = 0 or period is last or period > maxPeriod', args: [2400, '2008/8/19', '2008/12/31', 300, 0, 0.15, 0], expected: 132 },
    { label: 'Period < 0 or period = 0 or period is last or period > maxPeriod', args: [2400, '2008/8/19', '2008/12/31', 300, 6, 0.15, 0], expected: 168 },
    { label: 'Period < 0 or period = 0 or period is last or period > maxPeriod', args: [2400, '2008/8/19', '2008/12/31', 300, 7, 0.15, 0], expected: 0 },
    {
        label: 'value is array',
        args: [[[{ number: 40997, format: 'yyyy-m-d' }, 'test', true, false, { error: ErrorType.NAME }]], '2008/8/19', '2008/12/31', 300, 1, 0.15, 0],
        expected: [[6149.55, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
];

describe('AMORLINC', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.AMORLINC, testCase);
    });
});

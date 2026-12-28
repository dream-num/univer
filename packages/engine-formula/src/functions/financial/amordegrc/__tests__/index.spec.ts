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
    { label: 'Basis is omitted', args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.15], expected: 776 },
    {
        label: 'Basis value is 0|1|3|4',
        args: [2400, '2008/8/19', '2008/12/31', 300, 0, 0.15, 2],
        expected: { error: ErrorType.NUM },
    },
    { label: 'Basis value is 0|1|3|4', args: [2400, '2008/8/19', '2008/12/31', 300, 0, 0.15, 0], expected: 330 },
    { label: 'Basis value is 0|1|3|4', args: [2400, '2008/8/19', '2008/12/31', 300, 0, 0.15, 1], expected: 330 },
    { label: 'Basis value is 0|1|3|4', args: [2400, '2008/8/19', '2008/12/31', 300, 0, 0.15, 3], expected: 330 },
    { label: 'Basis value is 0|1|3|4', args: [2400, '2008/8/19', '2008/12/31', 300, 0, 0.15, 4], expected: 328 },
    { label: 'Basis value is 0|1|3|4', args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.15, 4], expected: 777 },
    {
        label: 'Cost <= 0 or salvage < 0 or cost < salvage',
        args: [0, '2008/8/19', '2008/12/31', 300, 1, 0.15, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Cost <= 0 or salvage < 0 or cost < salvage',
        args: [2400, '2008/8/19', '2008/12/31', -1, 1, 0.15, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Cost <= 0 or salvage < 0 or cost < salvage',
        args: [100, '2008/8/19', '2008/12/31', 200, 1, 0.15, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Cost is normal string',
        args: ['test', '2008/8/19', '2008/12/31', 300, 1, 0.15, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Cost is normal string',
        args: [2400, 'test', '2008/12/31', 300, 1, 0.15, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Cost is normal string',
        args: [2400, '2008/8/19', 'test', 300, 1, 0.15, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Counts 28 and 29 February of a leap year as 28 February',
        args: [2400, '2024/2/29', '2024/12/31', 300, 1, 0.15, 1],
        expected: 618,
    },
    {
        label: 'Counts the end of February as day 30 under basis 0',
        args: [100, '1998/2/28', '1999/2/28', 10, 0, 0.15, 0],
        expected: 38,
    },
    {
        label: 'Counts the end of February as day 30 under basis 0',
        args: [100, '1998/2/28', '1999/2/28', 10, 1, 0.15, 0],
        expected: 23,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 300, 0, 0.15, 1],
        expected: 330,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.15, 1],
        expected: 776,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 300, 2, 0.15, 1],
        expected: 485,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 300, 3, 0.15, 1],
        expected: 303,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 300, 4, 0.15, 1],
        expected: 190,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 300, 5, 0.15, 1],
        expected: 158,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 300, 6, 0.15, 1],
        expected: 0,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 300, 7, 0.15, 1],
        expected: 0,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 0, 0, 0.15, 1],
        expected: 330,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 0, 1, 0.15, 1],
        expected: 776,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 0, 2, 0.15, 1],
        expected: 485,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 0, 3, 0.15, 1],
        expected: 303,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 0, 4, 0.15, 1],
        expected: 190,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 0, 5, 0.15, 1],
        expected: 158,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 0, 6, 0.15, 1],
        expected: 158,
    },
    {
        label: 'Depreciates period by period until the salvage value is reached',
        args: [2400, '2008/8/19', '2008/12/31', 0, 7, 0.15, 1],
        expected: 0,
    },
    {
        label: 'Period < 0 or period is not an integer',
        args: [2400, '2008/8/19', '2008/12/31', 300, -1, 0.15, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Period < 0 or period is not an integer',
        args: [2400, '2008/8/19', '2008/12/31', 300, 0.5, 0.15, 1],
        expected: 563,
    },
    {
        label: 'Period < 0 or period is not an integer',
        args: [2400, '2008/8/19', '2008/12/31', 300, 1.9, 0.15, 1],
        expected: 776,
    },
    {
        label: 'Period < 0 or period is not an integer',
        args: [2400, '2008/8/19', '2008/12/31', 300, 2.9, 0.15, 1],
        expected: 485,
    },
    {
        label: 'Picks the coefficient from the life of the asset',
        args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.3, 1],
        expected: 902,
    },
    {
        label: 'Picks the coefficient from the life of the asset',
        args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.25, 1],
        expected: 776,
    },
    {
        label: 'Picks the coefficient from the life of the asset',
        args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.24, 1],
        expected: 949,
    },
    {
        label: 'Picks the coefficient from the life of the asset',
        args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.2222, 1],
        expected: 893,
    },
    {
        label: 'Picks the coefficient from the life of the asset',
        args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.21, 1],
        expected: 853,
    },
    {
        label: 'Picks the coefficient from the life of the asset',
        args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.1, 1],
        expected: 545,
    },
    {
        label: 'Purchased on the first period date',
        args: [2400, '2020/5/15', '2020/5/15', 300, 0, 0.15, 1],
        expected: 900,
    },
    {
        label: 'Purchased on the first period date',
        args: [2400, '2020/5/15', '2020/5/15', 300, 1, 0.15, 1],
        expected: 563,
    },
    { label: 'Rate <= 0', args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0, 1], expected: { error: ErrorType.NUM } },
    {
        label: 'Rate <= 0',
        args: [2400, '2008/8/19', '2008/12/31', 300, 1, -0.15, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Returns #NUM! for a life of two years or less',
        args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.49, 1],
        expected: 877,
    },
    {
        label: 'Returns #NUM! for a life of two years or less',
        args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.5, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Returns #NUM! for a life of two years or less',
        args: [10000, '2023/1/1', '2023/12/31', 0, 1, 1.5, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Returns 0 for a period that starts below the salvage value',
        args: [9940.54, '2019/3/31', '2020/3/30', 4677, 0, 0.441321, 0],
        expected: 5263.540000000001,
    },
    {
        label: 'Returns 0 for a period that starts below the salvage value',
        args: [9940.54, '2019/3/31', '2020/3/30', 4677, 1, 0.441321, 0],
        expected: 2339,
    },
    {
        label: 'Returns 0 for a period that starts below the salvage value',
        args: [2400, '2008/8/19', '2008/12/31', 2400, 0, 0.15, 1],
        expected: 0,
    },
    {
        label: 'Returns 0 quickly when a tiny rate rounds every period to 0',
        args: [2400, '2008/8/19', '2008/12/31', 300, 1000000, 1e-9, 1],
        expected: 0,
    },
    {
        label: 'Rounds at Excel\'s 15 significant digits',
        args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.333333333333333, 1],
        expected: 980,
    },
    {
        label: 'Still depreciates a period that starts at the salvage value',
        args: [100, '1998/2/28', '2000/2/29', 10, 0, 0.3, 1],
        expected: 90,
    },
    {
        label: 'Still depreciates a period that starts at the salvage value',
        args: [100, '1998/2/28', '2000/2/29', 10, 1, 0.3, 1],
        expected: 5,
    },
    { label: 'Value is normal', args: [2400, '2008/8/19', '2008/12/31', 300, 1, 0.15, 1], expected: 776 },
    {
        label: 'evaluates each array cost',
        args: [[[{ number: 40997, format: 'yyyy-m-d' }, 'test', true, false, { error: ErrorType.NAME }]], '2008/8/19', '2008/12/31', 300, 1, 0.15, 1],
        expected: [[13263, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
    {
        label: 'DatePurchased > firstPeriod',
        args: [2400, '2008/12/31', '2008/8/19', 300, 1, 0.15, 1],
        expected: { error: ErrorType.NUM },
    },
];

describe('AMORDEGRC', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.AMORDEGRC, testCase);
    });
});

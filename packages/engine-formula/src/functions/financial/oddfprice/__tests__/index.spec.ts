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
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 2, 5],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 2, 0],
        expected: 113.59920582823824,
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 2, 2],
        expected: 113.59879960832528,
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 2, 3],
        expected: 113.5961125952049,
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 2, 4],
        expected: 113.59920582823824,
    },
    {
        label: 'Basis value test',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 2, null],
        expected: 113.59920582823824,
    },
    {
        label: 'Frequency value test',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 3, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Frequency value test',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 1, 1],
        expected: 113.49458554550696,
    },
    {
        label: 'Frequency value test',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 4, 1],
        expected: 113.65002161109065,
    },
    {
        label: 'Rate < 0',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', -0.0785, 0.0625, 100, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Value is array',
        args: [[[{ number: 40997, format: 'yyyy-m-d' }, 'test', true, false, { error: ErrorType.NAME }]], '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 2, 1],
        expected: [[{ error: ErrorType.NUM }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
    {
        label: 'Value is boolean',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, true, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is error',
        args: [{ error: ErrorType.NAME }, '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 2, 1],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is normal',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 2, 1],
        expected: 113.59771747407883,
    },
    {
        label: 'Value is normal string',
        args: ['test', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal string',
        args: ['2008-11-11', 'test', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal string',
        args: ['2008-11-11', '2021-3-1', 'test', '2009-3-1', 0.0785, 0.0625, 100, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal string',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', 'test', 0.0785, 0.0625, 100, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal string',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 'test', 0.0625, 100, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal, but date valid error, return #NUM!',
        args: ['2018-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, 0.0625, 100, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Value is normal, but date valid error, return #NUM!',
        args: ['2018-11-11', '2021-3-1', '2008-10-15', '2009-3-2', 0.0785, 0.0625, 100, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Yld < 0',
        args: ['2008-11-11', '2021-3-1', '2008-10-15', '2009-3-1', 0.0785, -0.0625, 100, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'returns #NUM! for the serial boundary formula in both date systems',
        args: [31, 366, 0, 0.08, 0.09, 100, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'returns #NUM! for the serial boundary formula in both date systems',
        args: [31, 366, 0, 0.08, 0.09, 100, 2, 1],
        expected: { error: ErrorType.NUM },
        dateSystem: DateSystem.Date1904,
    },
];

describe('ODDFPRICE', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.ODDFPRICE, testCase);
    });
});

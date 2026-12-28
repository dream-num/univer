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
    { label: 'Basis value test', args: ['2018-7-1', '2048-1-1', 0.08, 0.09, 2, 5], expected: { error: ErrorType.NUM } },
    { label: 'Basis value test', args: ['2018-7-1', '2048-1-1', 0.08, 0.09, 2, 0], expected: 10.919145281591927 },
    { label: 'Basis value test', args: ['2018-7-1', '2048-1-1', 0.08, 0.09, 2, 2], expected: 10.919145281591927 },
    { label: 'Basis value test', args: ['2018-7-1', '2048-1-1', 0.08, 0.09, 2, 3], expected: 10.919145281591927 },
    { label: 'Basis value test', args: ['2018-7-1', '2048-1-1', 0.08, 0.09, 2, 4], expected: 10.919145281591927 },
    { label: 'Basis value test', args: ['2018-7-1', '2048-1-1', 0.08, 0.09, 2, null], expected: 10.919145281591927 },
    { label: 'Coupon < 0', args: ['2018-7-1', '2048-1-1', -0.1, 0.09, 2, 1], expected: { error: ErrorType.NUM } },
    {
        label: 'Frequency value test',
        args: ['2018-7-1', '2048-1-1', 0.08, 0.09, 3, 1],
        expected: { error: ErrorType.NUM },
    },
    { label: 'Frequency value test', args: ['2018-7-1', '2048-1-1', 0.08, 0.09, 1, 1], expected: 10.877877529944621 },
    { label: 'Frequency value test', args: ['2018-7-1', '2048-1-1', 0.08, 0.09, 4, 1], expected: 10.708643369360447 },
    {
        label: 'Value is array',
        args: [[[{ number: 40997, format: 'yyyy-m-d' }, 'test', true, false, { error: ErrorType.NAME }]], '2048-1-1', 0.08, 0.09, 2, 1],
        expected: [[11.011296324436682, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
    {
        label: 'Value is boolean',
        args: ['2018-7-1', '2048-1-1', 0.08, 0.09, true, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is error',
        args: [{ error: ErrorType.NAME }, '2048-1-1', 0.08, 0.09, 2, 1],
        expected: { error: ErrorType.NAME },
    },
    { label: 'Value is normal', args: ['2018-7-1', '2048-1-1', 0.08, 0.09, 2, 1], expected: 10.919145281591927 },
    {
        label: 'Value is normal string',
        args: ['test', '2048-1-1', 0.08, 0.09, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal string',
        args: ['2018-7-1', 'test', 0.08, 0.09, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal string',
        args: ['2018-7-1', '2048-1-1', 'test', 0.09, 2, 1],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'Value is normal, settlement <= 0 || maturity <= 366',
        args: [0, '2048-1-1', 0.08, 0.09, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'Value is normal, settlement >= maturity',
        args: ['2048-1-1', '2018-7-1', 0.08, 0.09, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    { label: 'Yld < 0', args: ['2018-7-1', '2048-1-1', 0.08, -0.09, 2, 1], expected: { error: ErrorType.NUM } },
    {
        label: 'accepts valid first-year dates in the 1904 date system',
        args: [1, 182, 0.08, 0.09, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'accepts valid first-year dates in the 1904 date system',
        args: [1, 182, 0.08, 0.09, 2, 1],
        expected: 0.49725274725274726,
        dateSystem: DateSystem.Date1904,
    },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [0, 366, 0.08, 0.09, 2, 1],
        expected: { error: ErrorType.NUM },
    },
    {
        label: 'checks the serial-zero boundary in both date systems',
        args: [0, 366, 0.08, 0.09, 2, 1],
        expected: 0.9806803475688667,
        dateSystem: DateSystem.Date1904,
    },
];

describe('DURATION', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_FINANCIAL.DURATION, testCase);
    });
});

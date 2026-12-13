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
import { FUNCTION_NAMES_DATE } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'All value is normal', args: [13, 30, 15], expected: { number: 0.5626736111111111, format: 'h:mm A/P' } },
    {
        label: 'All value is normal, include boolean and number string',
        args: [true, false, '2'],
        expected: { number: 0.04168981481481481, format: 'h:mm A/P' },
    },
    {
        label: 'Array values with different types',
        args: [[[12, 24, -1, 'text']], 45, 30],
        expected: [[{ number: 0.5315972222222223, format: 'h:mm A/P' }, { number: 0.031597222222222276, format: 'h:mm A/P' }, { error: ErrorType.NUM }, { error: ErrorType.VALUE }]],
    },
    {
        label: 'Handling large values',
        args: [27, 750, 3661],
        expected: { number: 0.6882060185185186, format: 'h:mm A/P' },
    },
    {
        label: 'Handling leap values in hours, minutes, and seconds',
        args: [48, 1439, 86400],
        expected: { error: ErrorType.NUM },
    },
    { label: 'Negative values', args: [-1, -50, -70], expected: { error: ErrorType.NUM } },
    {
        label: 'Year, Month, Day are arrays with various valid and invalid types',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.VALUE }]], 59, 59],
        expected: [[{ number: 0.08332175925925926, format: 'h:mm A/P' }, { error: ErrorType.VALUE }, { number: 0.08332175925925926, format: 'h:mm A/P' }, { number: 0.08332175925925926, format: 'h:mm A/P' }, { number: 0.04165509259259259, format: 'h:mm A/P' }, { number: 0.04165509259259259, format: 'h:mm A/P' }], [{ number: 0.04165509259259259, format: 'h:mm A/P' }, { number: 0.20832175925925966, format: 'h:mm A/P' }, { number: 0.12498842592592592, format: 'h:mm A/P' }, { error: ErrorType.VALUE }, { error: ErrorType.NUM }, { error: ErrorType.VALUE }]],
    },
];

describe('TIME', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_DATE.TIME, testCase);
    });
});

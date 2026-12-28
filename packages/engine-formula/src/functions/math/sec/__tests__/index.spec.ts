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
import { FUNCTION_NAMES_MATH } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'Value is array',
        args: [[[1, ' ', 1.23, true, false, null], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]]],
        expected: [[1.8508157176809255, { error: ErrorType.VALUE }, 2.991882480183043, 1.8508157176809255, 1, 1], [1, 1.1596638229046938, -1.4376836183776793, { error: ErrorType.VALUE }, -1.0101086659079939, { error: ErrorType.NAME }]],
    },
    { label: 'Value is blank cell', args: [null], expected: 1 },
    { label: 'Value is boolean', args: [true], expected: 1.8508157176809255 },
    { label: 'Value is error', args: [{ error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'Value is normal number', args: [1], expected: 1.8508157176809255 },
    { label: 'Value is normal string', args: ['test'], expected: { error: ErrorType.VALUE } },
    { label: 'Value is number 2**27', args: [134217728], expected: { error: ErrorType.NUM } },
    { label: 'Value is number negative', args: [-2], expected: -2.402997961722381 },
    { label: 'Value is number string', args: ['1.5'], expected: 14.136832902969903 },
];

describe('SEC', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_MATH.SEC, testCase);
    });
});

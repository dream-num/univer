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
import { FUNCTION_NAMES_TEXT } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    { label: 'More test', args: [',。、；:{}'], expected: 7 },
    { label: 'More test', args: ['Hello中文o😊Wo😊rld'], expected: 17 },
    { label: 'More test', args: [{ number: 0.01, format: '0%' }], expected: 4 },
    { label: 'More test', args: [1.2222222222222223], expected: 16 },
    {
        label: 'Text value is array',
        args: [[[1, ' ', 1.23, true, false, null, 'Univer表格シート繁體한국인'], [0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }, null]]],
        expected: [[1, 1, 4, 4, 5, 0, 16], [1, 3, 4, 4, 2, { error: ErrorType.NAME }, 0]],
    },
    { label: 'Text value is array', args: [[[{ number: 40941, format: 'yyyy-m-d' }]]], expected: 5 },
    {
        label: 'Text1 is array with emoji',
        args: [[['u'], [1], ['ß'], ['é'], ['ع'], ['汉'], ['漢'], ['😊'], ['𐌸'], ['👨‍👩‍👧'], ['𓀀'], ['𐌰'], ['♚']]],
        expected: [[1], [1], [1], [1], [1], [1], [1], [2], [2], [8], [2], [2], [1]],
    },
    { label: 'Value is normal', args: ['Univer'], expected: 6 },
];

describe('LENB', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.LENB, testCase);
    });
});

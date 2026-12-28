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
    { label: 'More test', args: [',。、；:{}', 4], expected: '；:{}' },
    {
        label: 'More test',
        args: ['Hello中文o😊Wo😊rld', [[3, 5, 7, 9, 15]]],
        expected: [['rld', 'o😊rld', '😊Wo😊rld', '文o😊Wo😊rld', 'Hello中文o😊Wo😊rld']],
    },
    { label: 'More test', args: [{ number: 0.01, format: '0%' }, 2], expected: '01' },
    { label: 'NumChars value test', args: ['Univer', -2], expected: { error: ErrorType.VALUE } },
    { label: 'NumChars value test', args: ['Univer', false], expected: '' },
    { label: 'NumChars value test', args: ['Univer', 6], expected: 'Univer' },
    { label: 'NumChars value test', args: ['Univer', { error: ErrorType.NAME }], expected: { error: ErrorType.NAME } },
    { label: 'NumChars value test', args: ['Univer', 'test'], expected: { error: ErrorType.VALUE } },
    {
        label: 'Value is array',
        args: [[[1, ' ', '中文测试', true, false, null], [0, { number: 40941, format: 'yyyy-m-d' }, 2.34, '2-way street', -3, { error: ErrorType.NAME }]], 2],
        expected: [['1', ' ', '测试', 'UE', 'SE', ''], ['0', '41', '34', 'et', '-3', { error: ErrorType.NAME }]],
    },
    { label: 'Value is normal', args: ['Univer'], expected: 'r' },
];

describe('RIGHT', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.RIGHT, testCase);
    });
});

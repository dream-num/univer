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
    { label: 'More test', args: [',。、；:{}', 1, 4], expected: ',。、；' },
    {
        label: 'More test',
        args: ['Hello中文o😊Wo😊rld', 1, [[3, 5, 7, 10, 15]]],
        expected: [['Hel', 'Hello', 'Hello中文', 'Hello中文o😊', 'Hello中文o😊Wo😊r']],
    },
    { label: 'More test', args: ['2012-2-2', 1, 4], expected: '2012' },
    { label: 'NumBytes value test', args: ['Univer', 1, -2], expected: { error: ErrorType.VALUE } },
    { label: 'NumBytes value test', args: ['Univer', 1, false], expected: '' },
    { label: 'NumBytes value test', args: ['Univer', 1, 6], expected: 'Univer' },
    {
        label: 'NumBytes value test',
        args: ['Univer', 1, { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    { label: 'NumBytes value test', args: ['Univer', 1, 'test'], expected: { error: ErrorType.VALUE } },
    { label: 'StartNum value test', args: ['Univer', null, 3], expected: { error: ErrorType.VALUE } },
    { label: 'StartNum value test', args: ['Univer', true, 3], expected: 'Uni' },
    { label: 'StartNum value test', args: ['Univer', 7, 3], expected: '' },
    { label: 'StartNum value test', args: ['Univer', 'test', 3], expected: { error: ErrorType.VALUE } },
    {
        label: 'StartNum value test',
        args: ['Univer', { error: ErrorType.NAME }, 3],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is array',
        args: [[[1, ' ', '中文测试', true, false, null], [0, 100, 2.34, '2-way street', -3, { error: ErrorType.NAME }]], 1, 2],
        expected: [['1', ' ', '中文', 'TR', 'FA', ''], ['0', '10', '2.', '2-', '-3', { error: ErrorType.NAME }]],
    },
    { label: 'Value is normal', args: ['Univer', 1, 3], expected: 'Uni' },
];

describe('MIDB', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.MIDB, testCase);
    });
});

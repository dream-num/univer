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
    {
        label: 'InstanceNum value test',
        args: ['Hello Univer', 'Hello', 'Hi', null],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'InstanceNum value test',
        args: ['Hello Univer', 'Hello', 'Hi', true],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'InstanceNum value test',
        args: ['Hello Univer', 'Hello', 'Hi', 'test'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'InstanceNum value test',
        args: ['Hello Univer', 'Hello', 'Hi', { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    { label: 'InstanceNum value test', args: ['Hello Univer', 'Hello', 'Hi', 2.5], expected: 'Hello Univer' },
    {
        label: 'InstanceNum value test',
        args: ['Hello Univer', 'Hello', 'Hi', -1],
        expected: { error: ErrorType.VALUE },
    },
    { label: 'InstanceNum value test', args: ['Hello Univer', 'Hello', 'Hi', 1], expected: 'Hi Univer' },
    { label: 'NewText value test', args: ['Hello Univer', 'Hello', null], expected: ' Univer' },
    { label: 'NewText value test', args: ['Hello Univer', 'Hello', true], expected: 'TRUE Univer' },
    {
        label: 'NewText value test',
        args: ['Hello Univer', 'Hello', { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    { label: 'OldText value test', args: ['Hello Univer', null, 'Hi'], expected: 'Hello Univer' },
    { label: 'OldText value test', args: ['Hello Univer', true, 'Hi'], expected: 'Hello Univer' },
    {
        label: 'OldText value test',
        args: ['Hello Univer', { error: ErrorType.NAME }, 'Hi'],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Value is array',
        args: [[[1, ' ', '中文测试', true, false, null], [0, 100, 2.34, ' 1 11 111', -3, { error: ErrorType.NAME }]], ' ', true],
        expected: [['1', 'TRUE', '中文测试', 'TRUE', 'FALSE', ''], ['0', '100', '2.34', 'TRUE1TRUE11TRUE111', '-3', { error: ErrorType.NAME }]],
    },
    { label: 'Value is normal', args: ['Hello Univer', 'Hello', 'Hi'], expected: 'Hi Univer' },
];

describe('SUBSTITUTE', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.SUBSTITUTE, testCase);
    });
});

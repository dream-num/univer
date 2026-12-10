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
    { label: 'FindText value test', args: [null, 'Hello Univer', 1], expected: 1 },
    { label: 'FindText value test', args: [false, 'Hello Univer', 1], expected: { error: ErrorType.VALUE } },
    { label: 'FindText value test', args: ['test', 'Hello Univer', 1], expected: { error: ErrorType.VALUE } },
    {
        label: 'FindText value test',
        args: [{ error: ErrorType.NAME }, 'Hello Univer', 1],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'Matches ? and * as wildcards and ~ as their escape, counting bytes',
        args: ['b?d', '中abcd'],
        expected: 3,
    },
    { label: 'Matches ? and * as wildcards and ~ as their escape, counting bytes', args: ['欢*', '你好，欢迎'], expected: 4 },
    { label: 'Matches ? and * as wildcards and ~ as their escape, counting bytes', args: ['~?', '中?'], expected: 2 },
    { label: 'Matches ? and * as wildcards and ~ as their escape, counting bytes', args: ['~~', 'a~b'], expected: 2 },
    {
        label: 'Matches ? and * as wildcards and ~ as their escape, counting bytes',
        args: ['~~~*', 'a~*b'],
        expected: 2,
    },
    { label: 'Matches ? and * as wildcards and ~ as their escape, counting bytes', args: ['~x', 'a~xb'], expected: 3 },
    { label: 'Matches ? and * as wildcards and ~ as their escape, counting bytes', args: ['?b', '😀b'], expected: 2 },
    {
        label: 'Matches ? and * as wildcards and ~ as their escape, counting bytes',
        args: ['x?z', 'abc'],
        expected: { error: ErrorType.VALUE },
    },
    {
        label: 'More test',
        args: ['O', 'Hello中文o😊Wo😊rld', [[1, 6, 9, 13]]],
        expected: [[5, 8, 12, { error: ErrorType.VALUE }]],
    },
    { label: 'More test', args: ['2', '2012-2-2', [[1, 2, 5, 7]]], expected: [[1, 4, 6, 8]] },
    { label: 'More test', args: ['欢迎', '你好，欢迎'], expected: 4 },
    { label: 'StartNum value test', args: ['univer', 'Hello Univer', null], expected: { error: ErrorType.VALUE } },
    { label: 'StartNum value test', args: ['univer', 'Hello Univer', true], expected: 7 },
    { label: 'StartNum value test', args: ['univer', 'Hello Univer', 'test'], expected: { error: ErrorType.VALUE } },
    {
        label: 'StartNum value test',
        args: ['univer', 'Hello Univer', { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    { label: 'StartNum value test', args: ['univer', 'Hello Univer', 13], expected: { error: ErrorType.VALUE } },
    {
        label: 'Value is array',
        args: [[[1, ' ', '中文测试', true, false, null], [0, 'm', 2.34, 'M', -3, { error: ErrorType.NAME }]], 'Miriam McGovern', 2],
        expected: [[{ error: ErrorType.VALUE }, 7, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, 2], [{ error: ErrorType.VALUE }, 6, { error: ErrorType.VALUE }, 6, { error: ErrorType.VALUE }, { error: ErrorType.NAME }]],
    },
    { label: 'Value is normal', args: ['univer', 'Hello Univer', 1], expected: 7 },
    { label: 'WithinText value test', args: ['Univer', null, 1], expected: { error: ErrorType.VALUE } },
    { label: 'WithinText value test', args: ['Univer', false, 1], expected: { error: ErrorType.VALUE } },
    { label: 'WithinText value test', args: ['Univer', 'test', 1], expected: { error: ErrorType.VALUE } },
    {
        label: 'WithinText value test',
        args: ['Univer', { error: ErrorType.NAME }, 1],
        expected: { error: ErrorType.NAME },
    },
];

describe('SEARCHB', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.SEARCHB, testCase);
    });
});

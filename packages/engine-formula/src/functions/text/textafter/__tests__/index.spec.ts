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
    { label: 'More test', args: ['150克*8袋', '*'], expected: '8袋' },
    { label: 'More test', args: ['150克#8袋', '#'], expected: '8袋' },
    { label: 'More test', args: ['150克&8袋', '&'], expected: '8袋' },
    { label: 'More test', args: ['150克@8袋', '@'], expected: '8袋' },
    { label: 'More test', args: ['150克.8袋', '.'], expected: '8袋' },
    {
        label: 'More test',
        args: [[['150克*@*8袋'], ['150克@*8袋'], ['150克#8袋']], [['*', '@', '#']]],
        expected: [['@*8袋'], ['*8袋'], ['8袋']],
    },
    {
        label: 'More test',
        args: [[['150克*@*8袋'], ['150克@*8袋'], ['150克#8袋']], [['*', '@', '#']], -1],
        expected: [['8袋'], ['8袋'], ['8袋']],
    },
    {
        label: 'More test',
        args: [[['150克*@*8袋'], ['150克@*8袋'], ['150克#8袋']], [[null, '袋', '粒', '瓶', { error: ErrorType.NAME }]]],
        expected: [[{ error: ErrorType.NAME }], [{ error: ErrorType.NAME }], [{ error: ErrorType.NAME }]],
    },
    {
        label: 'Value is array',
        args: [[[1, true, false, null, '***TRUETRUEFALSE']], 't', 1, [[0], [1]], 0, 'not found'],
        expected: [['not found', 'not found', 'not found', { error: ErrorType.VALUE }, 'not found'], ['not found', 'RUE', 'not found', { error: ErrorType.VALUE }, 'RUETRUEFALSE']],
    },
    { label: 'delimiter value is empty string', args: ['***TRUETRUEFALSE', '', 1], expected: '***TRUETRUEFALSE' },
    { label: 'delimiter value is empty string', args: ['***TRUETRUEFALSE', '', -1], expected: '' },
    {
        label: 'delimiter value is empty string',
        args: ['***TRUETRUEFALSE', { error: ErrorType.NAME }, 1],
        expected: { error: ErrorType.NAME },
    },
    {
        label: 'delimiter value is empty string',
        args: ['***TRUETRUEFALSE', 'TTTTTTTTTTTTTTTTTTTTT', 1],
        expected: { error: ErrorType.VALUE },
    },
    { label: 'ifNotFound value test', args: ['***TRUETRUEFALSE', 't', 3, 1, 0, 'not found'], expected: 'not found' },
    { label: 'instanceNum value test', args: ['***TRUETRUEFALSE', 'T', 1], expected: 'RUETRUEFALSE' },
    { label: 'instanceNum value test', args: ['***TRUETRUEFALSE', 'T', 2], expected: 'RUEFALSE' },
    { label: 'instanceNum value test', args: ['***TRUETRUEFALSE', 'T', 3], expected: { error: ErrorType.NA } },
    { label: 'instanceNum value test', args: ['***TRUETRUEFALSE', 'T', 17], expected: { error: ErrorType.VALUE } },
    {
        label: 'instanceNum value test',
        args: ['***TRUETRUEFALSE', 'T', { error: ErrorType.NAME }],
        expected: { error: ErrorType.NAME },
    },
    { label: 'instanceNum value test', args: ['***TRUETRUEFALSE', 'T', 'test'], expected: { error: ErrorType.VALUE } },
    { label: 'instanceNum value test', args: ['***TRUETRUEFALSE', 'T', null], expected: { error: ErrorType.VALUE } },
    { label: 'matchEnd value 0 or 1', args: ['***TRUETRUEFALSE', 't', 3, 1, 0], expected: { error: ErrorType.NA } },
    { label: 'matchEnd value 0 or 1', args: ['***TRUETRUEFALSE', 't', 3, 1, 1], expected: '' },
    { label: 'matchEnd value 0 or 1', args: ['***TRUETRUEFALSE', 't', -3, 1, 1], expected: '***TRUETRUEFALSE' },
    { label: 'matchMode value 0 or 1', args: ['***TRUETRUEFALSE', 't', 1, -1], expected: { error: ErrorType.VALUE } },
    { label: 'matchMode value 0 or 1', args: ['***TRUETRUEFALSE', 't', 1, 0], expected: { error: ErrorType.NA } },
    { label: 'matchMode value 0 or 1', args: ['***TRUETRUEFALSE', 't', 1, 1], expected: 'RUETRUEFALSE' },
    { label: 'value is normal', args: ['***TRUETRUEFALSE', 'T'], expected: 'RUETRUEFALSE' },
];

describe('TEXTAFTER', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.TEXTAFTER, testCase);
    });
});

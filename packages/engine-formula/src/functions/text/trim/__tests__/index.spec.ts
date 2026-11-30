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
    { label: 'Keeps tabs, line feeds and non-breaking spaces (160), as Excel does', args: ['a\tb'], expected: 'a\tb' },
    {
        label: 'Keeps tabs, line feeds and non-breaking spaces (160), as Excel does',
        args: ['a\n b'],
        expected: 'a\n b',
    },
    { label: 'Keeps tabs, line feeds and non-breaking spaces (160), as Excel does', args: [' a '], expected: ' a ' },
    {
        label: 'Keeps tabs, line feeds and non-breaking spaces (160), as Excel does',
        args: ['  a \t  b  '],
        expected: 'a \t b',
    },
    { label: 'More test', args: [',。、；:{}'], expected: ',。、；:{}' },
    { label: 'More test', args: ['Hello中文o😊Wo😊rld'], expected: 'Hello中文o😊Wo😊rld' },
    { label: 'More test', args: [' t   est te   st '], expected: 't est te st' },
    { label: 'Treats the ideographic space (12288) as a space, as Excel does:', args: ['　　'], expected: '　　' },
    { label: 'Treats the ideographic space (12288) as a space, as Excel does:  　a', args: [' 　a'], expected: '　a' },
    { label: 'Treats the ideographic space (12288) as a space, as Excel does: a 　b', args: ['a 　b'], expected: 'a 　b' },
    { label: 'Treats the ideographic space (12288) as a space, as Excel does: a　 b', args: ['a　 b'], expected: 'a　 b' },
    { label: 'Treats the ideographic space (12288) as a space, as Excel does: a　　b', args: ['a　　b'], expected: 'a　　b' },
    { label: 'Treats the ideographic space (12288) as a space, as Excel does: 　a', args: ['　a　'], expected: '　a　' },
    {
        label: 'Value is array',
        args: [[[1, ' ', '中文测试', true, false, null], [0, 100, 2.34, '2-way street', -3, { error: ErrorType.NAME }]]],
        expected: [['1', '', '中文测试', 'TRUE', 'FALSE', ''], ['0', '100', '2.34', '2-way street', '-3', { error: ErrorType.NAME }]],
    },
    { label: 'Value is array', args: [[[' Hello Univer ']]], expected: 'Hello Univer' },
    { label: 'Value is normal', args: [' Univer '], expected: 'Univer' },
];

describe('TRIM', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.TRIM, testCase);
    });
});

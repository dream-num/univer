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
    { label: 'More test', args: ['！＠＃￥%＾&*()＿-+='], expected: '！＠＃￥%＾&*()＿-+=' },
    {
        label: 'Value is array',
        args: [[[1, '　', 1.23, true, false, null, 'Univer表格シート繁體한국인'], [0, '１００', 'ａｂｃ', 'ｔｅｓｔ', -3, { error: ErrorType.NAME }, null]]],
        expected: [['1', '　', '1.23', 'TRUE', 'FALSE', '', 'Univer表格シート繁體한국인'], ['0', '１００', 'ａｂｃ', 'ｔｅｓｔ', '-3', { error: ErrorType.NAME }, '']],
    },
    { label: 'Value is array', args: [[['ｕｎｉｖｅｒ']]], expected: 'ｕｎｉｖｅｒ' },
    { label: 'Value is normal', args: ['ａｂｃ'], expected: 'ａｂｃ' },
];

describe('ASC', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.ASC, testCase);
    });
});

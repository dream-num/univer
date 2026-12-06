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
        label: 'Value is array',
        args: [[[1, ' ', '中文', true, false, null], [0, 'ABC', '!', 'ÿ', -3, { error: ErrorType.NAME }]]],
        expected: [[49, 32, 20013, 84, 70, { error: ErrorType.VALUE }], [48, 65, 33, 255, 45, { error: ErrorType.NAME }]],
    },
    { label: 'Value is array', args: [[['หนึ่งบาทถ้วน']]], expected: 3627 },
    { label: 'Value is empty', args: [''], expected: { error: ErrorType.VALUE } },
    { label: 'Value is normal', args: ['A'], expected: 65 },
    { label: 'Value starts with a character above U+FFFF', args: ['😀a'], expected: 128512 },
    { label: 'Value starts with a partial surrogate', args: ['\uD83D'], expected: { error: ErrorType.VALUE } },
    { label: 'Value starts with a partial surrogate', args: ['\uDE00'], expected: 56832 },
];

describe('UNICODE', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.UNICODE, testCase);
    });
});

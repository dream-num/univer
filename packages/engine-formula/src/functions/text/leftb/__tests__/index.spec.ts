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
        label: 'Extracts characters from array',
        args: [[['Hello'], ['World'], ['Test'], ['Example']], [[1], [2], [3], [4]]],
        expected: [['H'], ['Wo'], ['Tes'], ['Exam']],
    },
    {
        label: 'Extracts characters from array by specifying single numChar',
        args: [[['Hello'], ['World'], ['New World'], ['Example']], 3],
        expected: [['Hel'], ['Wor'], ['New'], ['Exa']],
    },
    { label: 'Handles extracting CJK, first byte', args: [[['销售额'], ['から'], ['이트']]], expected: [['销'], ['か'], ['이']] },
    {
        label: 'Handles extracting CJK, first character',
        args: [[['销售额'], ['から'], ['이트']], 2],
        expected: [['销售'], ['から'], ['이트']],
    },
    { label: 'Handles extracting from text with emojis', args: ['Hello 😊 World', 9], expected: 'Hello 😊 W' },
    {
        label: 'Handles extracting multiple languages',
        args: [[['销售额'], ['uから'], ['이u트'], ['이트u']], 3],
        expected: [['销售额'], ['uから'], ['이u트'], ['이트u']],
    },
    { label: 'Handles extracting with numChars as zero', args: ['Hello', 0], expected: '' },
    {
        label: 'Handles numChars not provided for array',
        args: [[['Hello'], ['World'], ['Test'], ['Example']]],
        expected: [['H'], ['W'], ['T'], ['E']],
    },
    { label: 'More test', args: [',。、；:{}', 4], expected: ',。、；' },
    {
        label: 'More test',
        args: ['Hello中文o😊Wo😊rld', [[3, 5, 7, 10, 15]]],
        expected: [['Hel', 'Hello', 'Hello中文', 'Hello中文o😊W', 'Hello中文o😊Wo😊rld']],
    },
    { label: 'More test', args: [{ number: 0.01, format: '0%' }, 2], expected: '0.' },
    { label: 'Should handle emojis and byte length correctly', args: ['😊Hello', 3], expected: '😊He' },
    { label: 'Should handle zero byte length correctly', args: ['Hello', 0], expected: '' },
    {
        label: 'Should return ErrorType.VALUE for negative byte length',
        args: ['Hello', -1],
        expected: { error: ErrorType.VALUE },
    },
    { label: 'Should return full text if byte length exceeds text length', args: ['Hello', 10], expected: 'Hello' },
    { label: 'Should return leftmost bytes of a single text', args: ['Hello World', 5], expected: 'Hello' },
    {
        label: 'Text is array, numBytes is array',
        args: [[[1, ' ', 1.23, true, false, null, 0, 100, 2.34, 'test', -3, { error: ErrorType.NAME }]], [[1], [' '], [1.23], [true], [false], [null], [0], [100], [2.34], ['test'], [-3], [{ error: ErrorType.NAME }]]],
        expected: [['1', ' ', '1', 'T', 'F', '', '0', '1', '2', 't', '-', { error: ErrorType.NAME }], [{ error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }], ['1', ' ', '1', 'T', 'F', '', '0', '1', '2', 't', '-', { error: ErrorType.NAME }], ['1', ' ', '1', 'T', 'F', '', '0', '1', '2', 't', '-', { error: ErrorType.NAME }], ['', '', '', '', '', '', '', '', '', '', '', { error: ErrorType.NAME }], ['', '', '', '', '', '', '', '', '', '', '', { error: ErrorType.NAME }], ['', '', '', '', '', '', '', '', '', '', '', { error: ErrorType.NAME }], ['1', ' ', '1.23', 'TRUE', 'FALSE', '', '0', '100', '2.34', 'test', '-3', { error: ErrorType.NAME }], ['1', ' ', '1.', 'TR', 'FA', '', '0', '10', '2.', 'te', '-3', { error: ErrorType.NAME }], [{ error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }], [{ error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.VALUE }, { error: ErrorType.NAME }], [{ error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }, { error: ErrorType.NAME }]],
    },
];

describe('LEFTB', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.LEFTB, testCase);
    });
});

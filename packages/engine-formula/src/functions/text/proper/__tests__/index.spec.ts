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
        label: 'Capitalizes Unicode text in arrays',
        args: [[['müller', 'élise'], ['ü', '中文abc']]],
        expected: [['Müller', 'Élise'], ['Ü', '中文abc']],
    },
    { label: 'Uses Excel letter boundaries for 2-way street', args: ['2-way street'], expected: '2-Way Street' },
    { label: 'Uses Excel letter boundaries for a1b', args: ['a1b'], expected: 'A1B' },
    { label: 'Uses Excel letter boundaries for abc中文def', args: ['abc中文def'], expected: 'Abc中文def' },
    { label: 'Uses Excel letter boundaries for élise', args: ['élise'], expected: 'ÉLise' },
    {
        label: 'Uses Excel letter boundaries for hans müller-lüdenscheidt',
        args: ['hans müller-lüdenscheidt'],
        expected: 'Hans Müller-Lüdenscheidt',
    },
    { label: 'Uses Excel letter boundaries for müller', args: ['müller'], expected: 'MüLler' },
    { label: 'Uses Excel letter boundaries for müller', args: ['müller'], expected: 'Müller' },
    { label: 'Uses Excel letter boundaries for o\'NEILL', args: ['o\'NEILL'], expected: 'O\'Neill' },
    { label: 'Uses Excel letter boundaries for straße', args: ['straße'], expected: 'Straße' },
    { label: 'Uses Excel letter boundaries for élise', args: ['élise'], expected: 'Élise' },
    { label: 'Uses Excel letter boundaries for ü', args: ['ü'], expected: 'Ü' },
    { label: 'Uses Excel letter boundaries for αβγ', args: ['αβγ'], expected: 'Αβγ' },
    { label: 'Uses Excel letter boundaries for привет', args: ['привет'], expected: 'Привет' },
    { label: 'Uses Excel letter boundaries for 中文abc', args: ['中文abc'], expected: '中文abc' },
    {
        label: 'Value is array',
        args: [[[1, ' ', 'this is a TITLE', true, false, null], [0, 100, 2.34, '2-way street', -3, { error: ErrorType.NAME }]]],
        expected: [['1', ' ', 'This Is A Title', 'True', 'False', ''], ['0', '100', '2.34', '2-Way Street', '-3', { error: ErrorType.NAME }]],
    },
    { label: 'Value is array', args: [[['76BudGet']]], expected: [['76Budget']] },
    { label: 'Value is normal', args: ['univer'], expected: 'Univer' },
];

describe('PROPER', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_TEXT.PROPER, testCase);
    });
});

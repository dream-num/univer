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

import type { BaseValueObject } from '../../../../engine/value-object/base-value-object';
import type { IRegisteredFunctionCase } from '../../../__tests__/registered-function-case';
import { LocaleType } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { ErrorType } from '../../../../basics/error-type';
import { NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { expectRegisteredFunctionResult, getRegisteredFunction } from '../../../__tests__/registered-function-case';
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

    describe('DBCS byte semantics in East Asian regions', () => {
        const dbcsCases: Array<{ label: string; text: string; start: number; count: number; expected: string }> = [
            { label: 'extracts ASCII after two double-byte characters', text: '\u4E2D\u6587abc', start: 5, count: 3, expected: 'abc' },
            { label: 'extracts first double-byte character', text: '\u4E2D\u6587abc', start: 1, count: 2, expected: '\u4E2D' },
            { label: 'extracts both double-byte characters', text: '\u4E2D\u6587abc', start: 1, count: 4, expected: '\u4E2D\u6587' },
            { label: 'extracts second double-byte character', text: '\u4E2D\u6587abc', start: 3, count: 2, expected: '\u6587' },
            { label: 'extracts mixed double-byte and ASCII', text: '\u4E2D\u6587abc', start: 3, count: 4, expected: '\u6587ab' },
            { label: 'pads with space when ending mid-character', text: '\u4E2D\u6587abc', start: 1, count: 1, expected: ' ' },
            { label: 'pads with space when starting mid-character', text: '\u4E2D\u6587abc', start: 2, count: 1, expected: ' ' },
            { label: 'pads both boundaries when splitting two characters', text: '\u4E2D\u6587abc', start: 2, count: 2, expected: '  ' },
            { label: 'pads leading split character followed by full character', text: '\u4E2D\u6587abc', start: 2, count: 3, expected: ' \u6587' },
            { label: 'pads trailing split character after full character', text: '\u4E2D\u6587abc', start: 1, count: 3, expected: '\u4E2D ' },
            { label: 'pads leading split character followed by ASCII', text: '\u4E2D\u6587abc', start: 4, count: 2, expected: ' a' },
            { label: 'returns empty string for zero byte count', text: '\u4E2D\u6587abc', start: 5, count: 0, expected: '' },
            { label: 'returns empty string when start exceeds byte length', text: '\u4E2D\u6587abc', start: 8, count: 3, expected: '' },
            { label: 'clamps when byte count exceeds remaining bytes', text: '\u4E2D\u6587abc', start: 5, count: 100, expected: 'abc' },
            { label: 'counts halfwidth katakana as single byte', text: '\uFF71\u4E2D\uFF72', start: 2, count: 2, expected: '\u4E2D' },
            { label: 'offsets past halfwidth katakana and double-byte char', text: '\uFF71\u4E2D\uFF72', start: 4, count: 1, expected: '\uFF72' },
        ];

        it.each(dbcsCases)('$label', ({ text, start, count, expected }) => {
            const executor = getRegisteredFunction(FUNCTION_NAMES_TEXT.MIDB);
            executor.bindCalculationRegion?.(() => LocaleType.ZH_CN);
            const result = executor.calculate(
                StringValueObject.create(text),
                NumberValueObject.create(start),
                NumberValueObject.create(count)
            );
            expect((result as BaseValueObject).getValue()).toBe(expected);
        });

        it('applies DBCS byte semantics across all East Asian regions and locale fallback', () => {
            for (const region of [LocaleType.ZH_CN, LocaleType.ZH_TW, LocaleType.JA_JP, LocaleType.KO_KR]) {
                const executor = getRegisteredFunction(FUNCTION_NAMES_TEXT.MIDB);
                executor.bindCalculationRegion?.(() => region);
                const result = executor.calculate(
                    StringValueObject.create('\u4E2D\u6587abc'),
                    NumberValueObject.create(5),
                    NumberValueObject.create(3)
                );
                expect((result as BaseValueObject).getValue()).toBe('abc');
            }

            const localeExecutor = getRegisteredFunction(FUNCTION_NAMES_TEXT.MIDB);
            localeExecutor.setLocale(LocaleType.ZH_CN);
            const localeResult = localeExecutor.calculate(
                StringValueObject.create('\u4E2D\u6587abc'),
                NumberValueObject.create(5),
                NumberValueObject.create(3)
            );
            expect((localeResult as BaseValueObject).getValue()).toBe('abc');
        });

        it('preserves SBCS character semantics in non-DBCS regions', () => {
            const executor = getRegisteredFunction(FUNCTION_NAMES_TEXT.MIDB);
            executor.bindCalculationRegion?.(() => LocaleType.EN_US);
            const result = executor.calculate(
                StringValueObject.create('\u4E2D\u6587abc'),
                NumberValueObject.create(5),
                NumberValueObject.create(3)
            );
            expect((result as BaseValueObject).getValue()).toBe('c');
        });

        it('returns #VALUE! for invalid start or byte count under DBCS', () => {
            const executor = getRegisteredFunction(FUNCTION_NAMES_TEXT.MIDB);
            executor.bindCalculationRegion?.(() => LocaleType.ZH_CN);
            const badStart = executor.calculate(
                StringValueObject.create('\u4E2D\u6587abc'),
                NumberValueObject.create(0),
                NumberValueObject.create(3)
            );
            const badCount = executor.calculate(
                StringValueObject.create('\u4E2D\u6587abc'),
                NumberValueObject.create(1),
                NumberValueObject.create(-1)
            );
            expect((badStart as BaseValueObject).getValue()).toBe(ErrorType.VALUE);
            expect((badCount as BaseValueObject).getValue()).toBe(ErrorType.VALUE);
        });
    });
});

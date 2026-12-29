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

import { describe, expect, it } from 'vitest';
import { getLocale, listLocales } from '../locale';
import { getNumfmtLocaleTag, getNumfmtParseValueFilter, isPatternEqualWithoutDecimal } from '../utils';

describe('getNumfmtLocaleTag', () => {
    it.each([
        ['zhCN', 'zh-CN'],
        ['zh-cn', 'zh-CN'],
        ['ZH-CN', 'zh-CN'],
        ['zh-Hans', 'zh-CN'],
        ['zh-Hans-CN', 'zh-CN'],
        ['zh-SG', 'zh-CN'],
        ['zh-tw', 'zh-TW'],
        ['zh-Hant', 'zh-TW'],
        ['zh-Hant-TW', 'zh-TW'],
        ['zh-HK', 'zh-HK'],
        ['zh-MO', 'zh-TW'],
        ['zh-Hant-HK', 'zh-HK'],
        ['zh-Hans-HK', 'zh-CN'],
        ['en-US', 'en'],
        ['en-GB', 'en-GB'],
        ['en-AU', 'en-AU'],
        ['en-CA', 'en-CA'],
        ['en-IE', 'en-IE'],
        ['en-IN', 'en'],
        ['de-de', 'de'],
        ['de-AT', 'de'],
        ['de-CH', 'de-CH'],
        ['FR-fr', 'fr'],
        ['fr-CA', 'fr-CA'],
        ['fr-CH', 'fr-CH'],
        ['fr-BE', 'fr'],
        ['it-IT', 'it'],
        ['it-CH', 'it-CH'],
        ['es-ES', 'es'],
        ['es-419', 'es-419'],
        ['es-MX', 'es-MX'],
        ['es-VE', 'es-VE'],
        ['pt-BR', 'pt'],
        ['pt-PT', 'pt'],
        ['ca-ES', 'ca'],
        ['cs-CZ', 'cs'],
        ['da-DK', 'da'],
        ['nl-NL', 'nl'],
        ['fi-FI', 'fi'],
        ['el-GR', 'el'],
        ['hu-HU', 'hu'],
        ['nb-NO', 'nb'],
        ['no', 'nb'],
        ['sv-SE', 'sv'],
        ['tr-TR', 'tr'],
        ['uk-UA', 'uk'],
        ['he-IL', 'he'],
        ['fil-PH', 'fil'],
        ['sr-Latn-RS', 'sr-Latn'],
        ['sr-Cyrl-RS', 'sr'],
        ['th-TH', 'th'],
        ['fa-IR', 'en'],
        ['x-univer', 'en'],
        ['', 'en'],
        ['invalid_locale', 'en'],
    ])('resolves the number-format locale for %s to %s', (stored, expected) => {
        const tag = getNumfmtLocaleTag(stored);
        expect(tag).toBe(expected);
        expect(getLocale(tag)).not.toBeNull();
    });

    it('resolves en-GB to a day-first numfmt locale and en-US to a month-first one', () => {
        expect(getLocale(getNumfmtLocaleTag('en-GB'))?.preferMDY).toBe(false);
        expect(getLocale(getNumfmtLocaleTag('en-US'))?.preferMDY).toBe(true);
    });

    it('uses Swiss separators for fr-CH, de-CH, and it-CH', () => {
        for (const tag of ['fr-CH', 'de-CH', 'it-CH']) {
            const locale = getLocale(getNumfmtLocaleTag(tag));
            expect(locale?.group).toBe("'");
            expect(locale?.decimal).toBe('.');
        }
    });

    it('keeps getNumfmtLocaleTag aligned with every built-in numfmt locale entry', () => {
        for (const registered of listLocales()) {
            const resolved = getNumfmtLocaleTag(registered.replace(/_/g, '-'));
            expect(getLocale(resolved), registered).toEqual(getLocale(registered));
        }
    });
});

describe('localized numeric input', () => {
    it.each([
        ['es-MX', '12.50', 12.5],
        ['es-419', '12.50', 12.5],
        ['es-MX', '1,234.56', 1234.56],
        ['nl-NL', '1.234,56', 1234.56],
        ['fr-CA', '1\u202F234,56', 1234.56],
        ['sr-Latn-RS', '(1.234,56)', -1234.56],
        ['en-US', '1,23', undefined],
        ['nl-NL', '1.23', undefined],
    ])('parses %s input %s using workbook separators', (tag, input, expected) => {
        expect(getNumfmtParseValueFilter(input, { locale: getNumfmtLocaleTag(tag) })?.v).toBe(expected);
    });
});

describe('isPatternEqualWithoutDecimal', () => {
    it('isPatternEqualWithoutDecimal', () => {
        expect(isPatternEqualWithoutDecimal('_(###0.000);-###0.00', '[red]_(###0.0000);-###0.00')).toBe(true);
        expect(isPatternEqualWithoutDecimal('_(###0;-###0.00', '_(###0;[red]-###0.00')).toBe(false);
        expect(isPatternEqualWithoutDecimal('_(###00.0;-###0.00', '_(###0;[red]-###0.00')).toBe(false);
        expect(isPatternEqualWithoutDecimal('_(###0;-###0.00', '_(###0.00;-###0.00')).toBe(true);
    });
});

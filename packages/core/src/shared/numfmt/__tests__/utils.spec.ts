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
import { parseDate } from '../parse-value';
import { getNumfmtLocaleTag, isPatternEqualWithoutDecimal } from '../utils';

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
        ['zh-MO', 'zh-HK'],
        ['zh-Hant-HK', 'zh-HK'],
        ['zh-Hans-HK', 'zh-CN'],
        ['en-US', 'en'],
        ['en-GB', 'en-GB'],
        ['EN-latn-gb', 'en-GB'],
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
        ['es-419', 'es'],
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
        ['sr-Latn-RS', 'sr'],
        ['sr-Cyrl-RS', 'sr'],
        ['ms-MY', 'en'],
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

    it('interprets ambiguous dates using the active workbook locale', () => {
        const input = '03/04/2023';
        expect(parseDate(input, { locale: getNumfmtLocaleTag('en-GB') })?.z).toBe('dd/mm/yyyy');
        expect(parseDate(input, { locale: getNumfmtLocaleTag('en-US') })?.z).toBe('mm/dd/yyyy');
    });

    it('preserves the formatting data for every built-in locale', () => {
        for (const registered of listLocales()) {
            const resolved = getNumfmtLocaleTag(registered.replace(/_/g, '-'));
            expect(getLocale(resolved), registered).toEqual(getLocale(registered));
        }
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

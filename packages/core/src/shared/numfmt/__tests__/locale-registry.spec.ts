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

// Derived from numfmt 3.2.6 (MIT), commit c2cfdfa01bb1f24df51e985825671eb480daed4c.
// See packages/core/src/shared/numfmt/LICENSE.

// @vitest-environment node

import { describe, expect, it } from 'vitest';
import {
    addLocale,
    getLocale,
    listLocales,
    parseLocale,
    resolveEffectiveLocale,
    resolveLocale,
} from '../locale';

describe('numfmt locale registry', () => {
    it('parses BCP 47 tags and Excel LCIDs', () => {
        expect(parseLocale('zh-CN')).toEqual({
            lang: 'zh_CN',
            language: 'zh',
            territory: 'CN',
        });
        expect(resolveLocale(0x0409)).toBe('en_US');
        expect(resolveLocale('[$-409]')).toBeNull();
    });

    it('registers a partial locale over defaults', () => {
        const locale = addLocale({ decimal: '·', group: '~' }, 'xy');
        expect(locale.decimal).toBe('·');
        expect(locale.group).toBe('~');
        expect(getLocale('xy')).toBe(locale);
        expect(listLocales()).toContain('xy');
    });

    it('rejects malformed locale tags', () => {
        expect(() => parseLocale('not a locale!')).toThrow(SyntaxError);
    });

    it('resolves three-subtag BCP 47 tags and case-insensitive regional tags', () => {
        expect(resolveLocale('sr-Latn-RS')).toBe('sr-Latn-RS');
        expect(resolveLocale('zh-Hant-HK')).toBe('zh-Hant-HK');
        expect(parseLocale('sr-Latn-RS')).toEqual({
            lang: 'sr_Latn_RS',
            language: 'sr',
            territory: 'RS',
        });

        expect(getLocale('en-gb')?.preferMDY).toBe(false);
        expect(getLocale('fr-ch')).toMatchObject({ group: "'", decimal: '.' });
        expect(getLocale('sr-Latn-RS')?.mmmm[0]).toBe('januar');
        expect(getLocale('sr-Cyrl-RS')?.mmmm[0]).toBe('јануар');
        expect(getLocale('zh-Hant')?.nan).toBe('非數值');
        expect(getLocale('zh-Hant-HK')?.mmmm[0]).toBe('1月');
        expect(getLocale('zh-Hans-HK')?.mmmm[0]).toBe('一月');
    });

    it('falls back to cached Intl metadata for unregistered BCP 47 tags without changing getLocale', () => {
        expect(getLocale('fo')).toBeNull();
        expect(resolveEffectiveLocale('fo')).toBeNull();
        expect(getLocale('x-univer')).toBeNull();
        expect(resolveEffectiveLocale('x-univer')).toBeNull();
        expect(resolveEffectiveLocale('jn-ZZ')).toBeNull();

        expect(getLocale('ms-MY')).toBeNull();
        const malay = resolveEffectiveLocale('ms-MY');
        expect(malay).not.toBeNull();
        expect(resolveEffectiveLocale('ms-my')).toBe(malay);
        expect(malay?.mmmm[7]).toBe('Ogos');
        expect(malay?.preferMDY).toBe(false);

        // Explicit addLocale registrations must take precedence over cached Intl fallbacks.
        const custom = addLocale({ decimal: ',', group: '.', mmmm: Array.from({ length: 12 }, () => 'CustomMonth') }, 'sw-KE');
        expect(resolveEffectiveLocale('sw-KE')).toBe(custom);
    });
});

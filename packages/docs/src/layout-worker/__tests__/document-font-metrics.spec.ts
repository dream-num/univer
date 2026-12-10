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

import { BooleanNumber, DEFAULT_STYLES, JSONX } from '@univerjs/core';
import { FontCache, getEastAsianGlyphFontFamily, getFontStyleString } from '@univerjs/engine-render';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { collectDocumentFontFamilies, measureDocumentFontFamilies } from '../document-font-metrics';

describe('document font metrics', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
        FontCache.invalidateMetrics(() => true);
    });

    it.each(['Latin Font', undefined])('transfers the composite East Asian font key used in document layout (%s)', (ff) => {
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 3000 } as DOMRect);
        const families = new Set<string>();
        collectDocumentFontFamilies({ ts: { ff, eastAsiaFontFamily: 'East Asian Font' } }, families);
        const transferred = measureDocumentFontFamilies(families);
        const primary = ff || DEFAULT_STYLES.ff;
        const fontStyles = [
            `${primary}, East Asian Font`,
            `East Asian Font, ${primary}, East Asian Font`,
        ].flatMap((family) => [BooleanNumber.FALSE, BooleanNumber.TRUE].flatMap((bl) =>
            [BooleanNumber.FALSE, BooleanNumber.TRUE].map((it) => getFontStyleString({ ff: family, fs: 12, bl, it }))));

        FontCache.invalidateMetrics(() => true);
        vi.stubGlobal('document', undefined);
        FontCache.setNormalLineHeightCache(transferred);
        for (const fontStyle of fontStyles) {
            expect(FontCache.getNormalLineHeight(fontStyle), fontStyle.fontString).toBe(18);
        }
    });

    it('transfers normal leading for a classified font and its East Asian theme fallback', () => {
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 3000 } as DOMRect);
        const families = new Set<string>();
        const style = { ff: 'Latin', eastAsiaFontFamily: 'Heading', altLang: 'zh-CN' };
        const documentStyle = { fontFamilyClasses: { Latin: 'roman' as const }, eastAsiaFontScheme: { major: {}, minor: { scriptFonts: { Hans: 'Han' } } } };
        collectDocumentFontFamilies({ ts: style }, families, { documentStyle, locale: 'zhCN', seen: new Set() });
        const measured = measureDocumentFontFamilies(families);
        FontCache.invalidateMetrics(() => true);
        vi.stubGlobal('document', undefined);
        FontCache.setNormalLineHeightCache(measured);
        for (const ff of ['Latin, Heading, serif', 'Heading, Han, Latin, serif']) {
            const font = getFontStyleString({ ff, fs: 12, bl: BooleanNumber.TRUE });
            expect(FontCache.getNormalLineHeight(font)).toBe(18);
        }
    });

    it.each([
        { name: 'mixed scripts', style: {}, expected: ['SimSun', 'Meiryo', 'Malgun'], language: undefined },
        { name: 'zh-TW run', style: { altLang: 'zh-TW' }, expected: ['MingLiU', 'MingLiU', 'MingLiU'], language: undefined },
        { name: 'zh-TW theme with a Japanese run', style: { altLang: 'ja' }, expected: ['MingLiU', 'MingLiU', 'MingLiU'], language: 'zh-TW' },
    ])('transfers the main-thread glyph line heights for $name', ({ style, expected, language }) => {
        const scheme = { language, major: {}, minor: { scriptFonts: { Hans: 'SimSun', Jpan: 'Meiryo', Hang: 'Malgun', Hant: 'MingLiU' } } };
        const content = '字カ글';
        const heights: Record<string, number> = { SimSun: 2400, Meiryo: 2600, Malgun: 2800, MingLiU: 3000 };
        const documentStyle = { textStyle: { ff: 'Georgia' }, eastAsiaFontScheme: scheme };
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            const match = Object.entries(heights).find(([face]) => this.style.font.includes(face));
            return { height: match?.[1] ?? 2000 } as DOMRect;
        });
        const families = new Set<string>();
        collectDocumentFontFamilies({ body: { dataStream: content, textRuns: [{ st: 0, ed: content.length, ts: style }] } }, families, {
            documentStyle,
            locale: 'en-US',
            seen: new Set(),
        });
        const transferred = measureDocumentFontFamilies(families);
        FontCache.invalidateMetrics(() => true);
        const base = getFontStyleString(documentStyle.textStyle).fontFamily;
        const fonts = [...content].map((glyph) => getFontStyleString({ ff: getEastAsianGlyphFontFamily(style, base, scheme, glyph), fs: 12 }));
        const main = fonts.map((font) => FontCache.getNormalLineHeight(font));
        expect(fonts.map((font) => font.fontFamily.split(',')[0].trim())).toEqual(expected);
        expect(main).toEqual(expected.map((face) => heights[face] / 2000 * 12));

        FontCache.invalidateMetrics(() => true);
        vi.stubGlobal('document', undefined);
        FontCache.setNormalLineHeightCache(transferred);
        expect(fonts.map((font) => FontCache.getNormalLineHeight(font))).toEqual(main);
    });

    it('transfers both body and cell leading for a classified font with an alias', () => {
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 3040 } as DOMRect);
        const families = new Set<string>();
        const style = { ff: 'FangSong_GB2312', eastAsiaFontFamily: 'FangSong_GB2312', fs: 14 };
        const documentStyle = { fontFamilyFallbacks: { FangSong_GB2312: 'FangSong' }, fontFamilyClasses: { FangSong_GB2312: 'modern' as const } };
        collectDocumentFontFamilies({ ts: style }, families, { documentStyle, locale: 'zhCN', seen: new Set() });
        const measured = measureDocumentFontFamilies(families);
        FontCache.invalidateMetrics(() => true);
        vi.stubGlobal('document', undefined);
        FontCache.setNormalLineHeightCache(measured);
        for (const classification of [documentStyle.fontFamilyClasses, undefined]) {
            const font = getFontStyleString(style, documentStyle.fontFamilyFallbacks, classification);
            expect(FontCache.getNormalLineHeight(font)).toBeCloseTo(21.28);
        }
    });

    it('measures inherited theme fonts for a body with no authored text runs', () => {
        const families = new Set<string>();
        const documentStyle = {
            defaultFontTheme: 'minor' as const,
            latinFontScheme: { minor: 'Body Latin' },
            eastAsiaFontScheme: { major: {}, minor: { scriptFonts: { Hans: 'Body Han' } } },
        };
        collectDocumentFontFamilies({ body: { dataStream: '正文' }, documentStyle }, families, {
            documentStyle,
            locale: 'zhCN',
            seen: new Set(),
        });
        expect(families).toContain(getFontStyleString({ ff: 'Body Latin' }).fontFamily);
        expect([...families].some((family) => family.includes('Body Han'))).toBe(true);
    });

    it('collects inherited, header and footnote families and font changes without inspecting text content', () => {
        const families = new Set<string>();
        collectDocumentFontFamilies({
            documentStyle: { textStyle: { ff: 'Body Font' } },
            headers: { first: { body: { textRuns: [{ ts: { ff: 'Header Font' } }] } } },
            notes: { first: { body: { textRuns: [{ ts: { ff: 'Note Font' } }] } } },
            body: { dataStream: '{"ff":"Not a font"}', textRuns: [{ ts: { ff: 'Body Font' } }] },
        }, families);
        collectDocumentFontFamilies(JSONX.getInstance().replaceOp(
            ['documentStyle', 'textStyle', 'ff'],
            'Body Font',
            'Replacement Font'
        ), families);
        collectDocumentFontFamilies([{ actions: ['body', {
            et: 'textX',
            e: [{ t: 'retain', len: 1, body: { textRuns: [{ ts: { ff: 'Pasted Font' } }] } }],
        }] }], families);
        expect([...families].sort()).toEqual([
            'Body Font',
            'Header Font',
            'Note Font',
            'Pasted Font',
            'Replacement Font',
        ]);
    });
});

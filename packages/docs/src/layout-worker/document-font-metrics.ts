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

import type { IDocumentStyle, ITextStyle } from '@univerjs/core';
import { BooleanNumber, DEFAULT_STYLES } from '@univerjs/core';
import { FontCache, getEastAsianGlyphFontFamily, getFontStyleString, resolveDocumentDefaultFont, resolveTextStyleEastAsiaFont } from '@univerjs/engine-render';

export interface IDocumentFontContext {
    documentStyle: IDocumentStyle;
    locale: string;
    seen: Set<string>;
}

function collectResolvedFamilies(style: ITextStyle, families: Set<string>, context: IDocumentFontContext): void {
    const key = JSON.stringify([style.ff, style.eastAsiaFontFamily, style.eastAsiaFontTheme, style.altLang]);
    if (context.seen.has(key)) return;
    context.seen.add(key);
    const { documentStyle, locale } = context;
    const scheme = documentStyle.eastAsiaFontScheme;
    const textStyle = resolveTextStyleEastAsiaFont(resolveDocumentDefaultFont(style, documentStyle, locale), scheme);
    const bodyFamily = getFontStyleString(textStyle, documentStyle.fontFamilyFallbacks, documentStyle.fontFamilyClasses).fontFamily;
    // Cells and shared header/footer stories inherit family aliases without the body classification.
    const storyFamily = getFontStyleString(textStyle, documentStyle.fontFamilyFallbacks).fontFamily;
    for (const base of new Set([bodyFamily, storyFamily])) {
        families.add(base);
        // Without an explicit language, shaping resolves Han, kana and Hangul separately.
        for (const script of ['漢', 'あ', '한']) {
            const glyphFamily = getEastAsianGlyphFontFamily(textStyle, base, scheme, script);
            if (glyphFamily) families.add(glyphFamily);
        }
    }
}

/** Collect once from the snapshot, then only from mutation payloads (including JSON1 font replacements). */
export function collectDocumentFontFamilies(value: unknown, families: Set<string>, context?: IDocumentFontContext): void {
    if (context && context.seen.size === 0) {
        collectResolvedFamilies(context.documentStyle.textStyle ?? {}, families, context);
    }
    if (value == null || typeof value !== 'object') {
        return;
    }
    if (Array.isArray(value)) {
        for (let index = 0; index < value.length; index++) {
            const item = value[index];
            if (value[index - 1] === 'ff' && item != null && typeof item === 'object' && typeof item.i === 'string') {
                families.add(item.i);
                if (context) collectResolvedFamilies({ ff: item.i }, families, context);
            }
            collectDocumentFontFamilies(item, families, context);
        }
        return;
    }
    const textStyle = value as { ff?: unknown; eastAsiaFontFamily?: unknown };
    if (context && (typeof textStyle.ff === 'string' || typeof textStyle.eastAsiaFontFamily === 'string' || 'eastAsiaFontTheme' in textStyle)) {
        collectResolvedFamilies(textStyle as ITextStyle, families, context);
    }
    if (typeof textStyle.eastAsiaFontFamily === 'string' && textStyle.eastAsiaFontFamily.trim()) {
        // Shaping appends the fallback for Latin text and prepends it for East Asian glyphs.
        // Transfer both keys so Worker leading does not depend on prior UI shaping.
        const primary = typeof textStyle.ff === 'string' && textStyle.ff.trim() ? textStyle.ff : DEFAULT_STYLES.ff;
        families.add(`${primary}, ${textStyle.eastAsiaFontFamily.trim()}`);
        families.add(`${textStyle.eastAsiaFontFamily.trim()}, ${primary}, ${textStyle.eastAsiaFontFamily.trim()}`);
    }
    for (const [key, item] of Object.entries(value)) {
        if (key === 'ff' && typeof item === 'string') {
            families.add(item);
        } else {
            collectDocumentFontFamilies(item, families, context);
        }
    }
}

export function measureDocumentFontFamilies(families: Set<string>): Record<string, number> {
    FontCache.getNormalLineHeight(getFontStyleString());
    // Bold/italic may be inherited separately from the family in paragraph or run styles.
    for (const ff of ['', ...families]) {
        for (const bl of [BooleanNumber.FALSE, BooleanNumber.TRUE]) {
            for (const it of [BooleanNumber.FALSE, BooleanNumber.TRUE]) {
                FontCache.getNormalLineHeight(getFontStyleString({ ff, bl, it }));
            }
        }
    }
    return FontCache.getNormalLineHeightCache();
}

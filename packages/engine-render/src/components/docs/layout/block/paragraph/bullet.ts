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

import type { IBullet, IDocumentStyle, ILists, INestingLevel, ITextStyle, LocaleService, Nullable } from '@univerjs/core';
import { ListGlyphType } from '@univerjs/core';
import type { IDocumentSkeletonBullet } from '../../../../../basics/i-document-skeleton-cached';
import type { IDocumentCompatibilityPolicy } from '../../../document-compatibility';
import { getDocumentFontStyle } from '../../../document-compatibility';
import { getBulletOrderedSymbol } from './bullet-ruler';

export function dealWithBullet(
    bullet?: IBullet,
    lists?: ILists,
    listLevelAncestors?: Array<Nullable<IDocumentSkeletonBullet>>,
    localeService?: LocaleService,
    compactSpacing = false,
    paragraphTextStyle?: ITextStyle,
    fontPolicy?: Pick<IDocumentStyle, 'fontFamilyClasses' | 'fontFamilyFallbacks'>,
    documentCompatibilityPolicy?: IDocumentCompatibilityPolicy
): IDocumentSkeletonBullet | undefined {
    if (!bullet || !lists) {
        return;
    }

    const { listId, listType, nestingLevel = 0, startNumber, image, textStyle } = bullet;
    const preserveTextLineHeight = compactSpacing;

    const list = lists[listType];

    if (!list || !list.nestingLevel) {
        return getDefaultBulletSke(listId, listLevelAncestors?.[nestingLevel]?.startIndexItem);
    }

    const nesting = list.nestingLevel[nestingLevel];

    if (!nesting) {
        return getDefaultBulletSke(listId, listLevelAncestors?.[nestingLevel]?.startIndexItem);
    }

    const bulletSke = _getBulletSke(
        listId,
        nestingLevel,
        list.nestingLevel,
        listLevelAncestors,
        startNumber,
        { ...paragraphTextStyle, ...textStyle },
        localeService,
        compactSpacing,
        preserveTextLineHeight,
        image?.source,
        fontPolicy,
        documentCompatibilityPolicy,
        paragraphTextStyle?.ff
    );
    return bulletSke;
}

export function getDefaultBulletSke(listId: string, startIndex: number = 1): IDocumentSkeletonBullet {
    return {
        listId,
        symbol: '\u25CF', // symbol list content
        ts: {},
        startIndexItem: startIndex,
        // bBox: {
        //     width: 8.4560546875,
        //     ba: 7,
        //     bd: -1,
        //     aba: 7,
        //     abd: -1,
        //     sp: -2,
        //     sbr: 0.5,
        //     sbo: 0,
        //     spr: 0.5,
        //     spo: 0,
        // },
        paragraphProperties: {
            indentFirstLine: { v: 0 },
            hanging: { v: 21 },
            indentStart: { v: 21 },
        },
    };
}

function _getBulletSke(
    listId: string,
    nestingLevel: number,
    nestings: INestingLevel[],
    listLevelAncestors?: Array<Nullable<IDocumentSkeletonBullet>>,
    paragraphStartNumber?: number,
    textStyleConfig?: ITextStyle,
    _localeService?: LocaleService,
    compactSpacing = false,
    preserveTextLineHeight = false,
    imageSource?: string,
    fontPolicy?: Pick<IDocumentStyle, 'fontFamilyClasses' | 'fontFamilyFallbacks'>,
    documentCompatibilityPolicy?: IDocumentCompatibilityPolicy,
    paragraphFallbackFontFamily?: Nullable<string>
): IDocumentSkeletonBullet {
    const nesting = nestings[nestingLevel];
    const {
        bulletAlignment,
        glyphFormat,
        textStyle: textStyleFirst = {},
        // startNumber,
        glyphType,
        glyphSymbol,
    } = nesting;

    const textStyle = { ...textStyleConfig, ...textStyleFirst };

    const previousAtLevel = listLevelAncestors?.[nestingLevel];
    const startIndex = paragraphStartNumber === undefined
        ? previousAtLevel?.startIndexItem ?? 1
        : 1;
    const effectiveStartNumber = paragraphStartNumber ?? previousAtLevel?.startNumber ?? nesting.startNumber;

    let symbolContent: string;
    if (glyphType === ListGlyphType.NONE && !glyphSymbol) {
        symbolContent = '';
    } else if (glyphSymbol) {
        // Unordered list uses directly
        symbolContent = normalizeLegacySymbolFontGlyph(glyphSymbol, textStyle.ff);
    } else {
        // Ordered list
        symbolContent = generateOrderedListSymbol(
            glyphFormat,
            nestingLevel,
            nestings,
            listLevelAncestors,
            startIndex,
            effectiveStartNumber
        ); // Ordered list processing
    }

    const hasNormalizedLegacySymbol = Boolean(glyphSymbol && symbolContent !== glyphSymbol);
    const renderTextStyle = hasNormalizedLegacySymbol
        ? stripLegacySymbolPrimaryFont(
            textStyle,
            stripLegacySymbolFontsFromList(textStyleConfig?.ff) ?? paragraphFallbackFontFamily
        )
        : textStyle;
    const renderFontFamily = hasNormalizedLegacySymbol && renderTextStyle !== textStyle
        ? (renderTextStyle.ff ?? null)
        : undefined;
    const fontStyle = getDocumentFontStyle(
        renderTextStyle,
        fontPolicy?.fontFamilyFallbacks,
        fontPolicy?.fontFamilyClasses,
        documentCompatibilityPolicy
    );

    // const bBox = FontCache.getTextSize(symbolContent, fontStyle);

    return {
        listId,
        symbol: symbolContent, // symbol list content
        ts: textStyle, // text style
        ...(renderFontFamily !== undefined ? { renderFontFamily } : {}),
        fontStyle, //
        startIndexItem: startIndex + 1,
        startNumber: effectiveStartNumber,
        // bBox,
        nestingLevel: nesting,
        bulletAlign: bulletAlignment,
        bulletType: glyphSymbol ? false : !!glyphType, // Default is unordered list, only ordered if glyphSymbol is empty and glyphType is not empty
        compactSpacing,
        preserveTextLineHeight,
        imageSource,
        paragraphProperties: nesting.paragraphProperties,
    };
}

const LEGACY_SYMBOL_GLYPH_EQUIVALENTS: Record<string, Record<number, string>> = {
    symbol: {
        0xF0B7: '\u2022',
    },
    wingdings: {
        0xA7: '\u25AA',
        0xD8: '\u27A2',
    },
};

function normalizeFontFamilyToken(entry: string): string {
    return entry.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
}

function getPrimaryFontFamilyName(fontFamily?: Nullable<string>): string | undefined {
    const first = fontFamily?.split(',')[0];
    return first ? normalizeFontFamilyToken(first) : undefined;
}

function stripLegacySymbolFontsFromList(fontFamily?: Nullable<string>): string | undefined {
    const remaining = fontFamily
        ?.split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0 && !LEGACY_SYMBOL_GLYPH_EQUIVALENTS[normalizeFontFamilyToken(entry)]);
    return remaining && remaining.length > 0 ? remaining.join(', ') : undefined;
}

export function resolveBulletRenderTextStyle(
    textStyle: ITextStyle,
    renderFontFamily: string | null | undefined,
    fallbackFontFamily?: Nullable<string>
): ITextStyle {
    if (renderFontFamily === undefined) {
        return textStyle;
    }

    const nextFontFamily = renderFontFamily ?? stripLegacySymbolFontsFromList(fallbackFontFamily);
    const nextTextStyle = { ...textStyle };
    if (nextFontFamily) {
        nextTextStyle.ff = nextFontFamily;
    } else {
        delete nextTextStyle.ff;
    }
    return nextTextStyle;
}

function stripLegacySymbolPrimaryFont(textStyle: ITextStyle, fallbackFontFamily?: Nullable<string>): ITextStyle {
    const primaryFontFamily = getPrimaryFontFamilyName(textStyle.ff);
    if (!primaryFontFamily || !LEGACY_SYMBOL_GLYPH_EQUIVALENTS[primaryFontFamily]) {
        return textStyle;
    }

    const remainingFonts = stripLegacySymbolFontsFromList(textStyle.ff);
    const nextFontFamily = remainingFonts || stripLegacySymbolFontsFromList(fallbackFontFamily);

    const nextTextStyle = { ...textStyle };
    if (nextFontFamily) {
        nextTextStyle.ff = nextFontFamily;
    } else {
        delete nextTextStyle.ff;
    }
    return nextTextStyle;
}

function normalizeLegacySymbolFontGlyph(symbol: string, fontFamily?: Nullable<string>): string {
    const primaryFontFamily = getPrimaryFontFamilyName(fontFamily);
    const equivalents = primaryFontFamily
        ? LEGACY_SYMBOL_GLYPH_EQUIVALENTS[primaryFontFamily]
        : undefined;
    if (!equivalents) {
        return symbol;
    }

    return Array.from(symbol, (character) => {
        const codePoint = character.codePointAt(0);
        return codePoint === undefined ? character : equivalents[codePoint] ?? character;
    }).join('');
}

export function generateOrderedListSymbol(
    glyphFormat: string,
    nestingLevel: number,
    nestings: INestingLevel[],
    listLevelAncestors: Array<Nullable<IDocumentSkeletonBullet>> | undefined,
    currentStartIndex: number,
    currentStartNumber: number
): string {
    // const indexNumber = startNumber + startIndex;
    // parse  <prefix>%[nestingLevelMinusOne]<suffix>, return symbolContent
    // <w:lvl w:ilvl="0">
    //     <w:start w:val="1"/>
    //     <w:numFmt w:val="decimal"/>
    //     <w:lvlText w:val="%1."/>
    //     <w:lvlJc w:val="left"/>
    // </w:lvl>

    return glyphFormat.replace(/%([1-9])/g, (_placeholder, digit: string) => {
        const level = Number(digit) - 1;
        const placeholderNesting = nestings[level];
        if (!placeholderNesting || level > nestingLevel) {
            return '';
        }
        const ancestor = listLevelAncestors?.[level];
        let startIndexItem = level === nestingLevel ? currentStartIndex : ancestor?.startIndexItem || 1;

        if (level !== nestingLevel && ancestor !== null) {
            startIndexItem -= 1;
        }

        const startNumber = level === nestingLevel
            ? currentStartNumber
            : ancestor?.startNumber ?? placeholderNesting.startNumber;
        const glyphType = nestings[nestingLevel]?.isLegal
            && placeholderNesting.glyphType !== ListGlyphType.DECIMAL_ZERO
            ? ListGlyphType.DECIMAL
            : placeholderNesting.glyphType;
        return ___getSymbolByBesting(startIndexItem, placeholderNesting, startNumber, glyphType);
    });
}

function ___getSymbolByBesting(
    startIndex: number = 1,
    nesting: INestingLevel,
    startNumber = nesting.startNumber,
    glyphType = nesting.glyphType
) {
    const { glyphSymbol } = nesting;

    if (glyphSymbol) {
        // Unordered list uses directly
        return glyphSymbol;
    }

    if (!glyphType) {
        return '\u25CF';
    }

    return getBulletOrderedSymbol(startIndex, startNumber, glyphType);
}

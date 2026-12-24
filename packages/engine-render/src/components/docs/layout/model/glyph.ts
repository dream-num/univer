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

import type { ITextStyle } from '@univerjs/core';
import { BooleanNumber, BulletAlignment, DataStreamTreeTokenType, GridType, Tools } from '@univerjs/core';
import type {
    IAdjustability,
    IDocumentSkeletonBoundingBox,
    IDocumentSkeletonBullet,
    IDocumentSkeletonDivide,
    IDocumentSkeletonFontStyle,
    IDocumentSkeletonGlyph,
} from '../../../../basics/i-document-skeleton-cached';
import type { IFontCreateConfig, ILayoutStyleCache } from '../../../../basics/interfaces';
import type { IDocumentCompatibilityPolicy } from '../../document-compatibility';
import { cjk } from '../../../../basics/cjk-regexp';
import { GlyphType } from '../../../../basics/i-document-skeleton-cached';
import {
    getEastAsianGlyphFontFamily,
    getFirstGrapheme,
    getTextWithCaps,
    hasArabic,
    isCjkCenterAlignedPunctuation,
    isCjkLeftAlignedPunctuation,
    isCjkRightAlignedPunctuation,
    ptToPixel,
} from '../../../../basics/tools';
import { getCheckboxShapeSize, isCheckboxGlyph } from '../../../../shape/checkbox';
import {
    applyFontMetricCompatibility,
    getDocumentCompatibilityPolicy,
    getDocumentFontStyle,
    getSmallCapsFontStyle,
    isTraditionalDocumentCompatibility,
} from '../../document-compatibility';
import { resolveBulletRenderTextStyle } from '../block/paragraph/bullet';
import { FontCache } from '../shaping-engine/font-cache';
import { validationGrid } from '../tools';

export function getInlineDrawingTextPositionOffsetPx(
    policy: IDocumentCompatibilityPolicy | undefined,
    glyph: Pick<IDocumentSkeletonGlyph, 'streamType' | 'width' | 'ts'>
): number {
    return isTraditionalDocumentCompatibility(policy)
        && glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK
        && glyph.width > 0
        && typeof glyph.ts?.pos === 'number'
        && Number.isFinite(glyph.ts.pos)
        ? ptToPixel(glyph.ts.pos)
        : 0;
}

export function isSpace(char: string) {
    const SPACE_CHARS = [' ', '\u{00A0}', '　'];

    return SPACE_CHARS.includes(char);
}

export function getGlyphGroupFontBoundingBox(
    policy: IDocumentCompatibilityPolicy | undefined,
    ...glyphGroups: IDocumentSkeletonGlyph[][]
): { boundingBoxAscent: number; boundingBoxDescent: number; normalLineHeight: number } {
    let boundingBoxAscent = 0;
    let boundingBoxDescent = 0;
    let markAscent = 0;
    let markDescent = 0;
    let normalLineHeight = 0;
    let markNormalLineHeight = 0;
    let leadingAscent = 0;
    let leadingDescent = 0;
    const traditional = isTraditionalDocumentCompatibility(policy);
    let hasInlineObject = false;
    let hasListMarker = false;
    let hasOtherContent = false;
    for (const glyphs of glyphGroups) {
        for (const glyph of glyphs) {
            // Word excludes breakable whitespace from line height, but not NBSP.
            if (traditional && (glyph.content === ' ' || glyph.content === '\t' || glyph.content === '\u3000')) {
                continue;
            }
            const { ba, bd } = glyph.bBox;
            if (glyph.streamType === DataStreamTreeTokenType.PARAGRAPH) {
                markAscent = Math.max(markAscent, ba);
                markDescent = Math.max(markDescent, bd);
                markNormalLineHeight = Math.max(markNormalLineHeight, glyph.bBox.normalLineHeight ?? 0);
                continue;
            }
            const inlineTextPositionOffsetPx = getInlineDrawingTextPositionOffsetPx(policy, glyph);
            const effectiveBa = inlineTextPositionOffsetPx === 0 ? ba : Math.max(0, ba + inlineTextPositionOffsetPx);
            const effectiveBd = inlineTextPositionOffsetPx === 0 ? bd : Math.max(0, bd - inlineTextPositionOffsetPx);
            boundingBoxAscent = Math.max(boundingBoxAscent, effectiveBa);
            boundingBoxDescent = Math.max(boundingBoxDescent, effectiveBd);
            if (traditional && glyph.bBox.lineLeading) {
                leadingAscent = Math.max(leadingAscent, effectiveBa + glyph.bBox.lineLeading / 2);
                leadingDescent = Math.max(leadingDescent, effectiveBd + glyph.bBox.lineLeading / 2);
            }
            normalLineHeight = Math.max(normalLineHeight, glyph.bBox.normalLineHeight ?? 0);
            hasListMarker ||= glyph.glyphType === GlyphType.LIST;
            if (glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.width > 0) {
                hasInlineObject = true;
            } else if (glyph.width !== 0 || ba !== 0 || bd !== 0) {
                hasOtherContent = true;
            }
        }
    }
    // Word uses the paragraph-end font for empty lines, not to enlarge a line
    // that already contains text or an inline object.
    const ignoreDrawingMLMark = policy?.mode === 'drawingml' && glyphGroups.some((glyphs) => glyphs.some((glyph) =>
        glyph.content && glyph.streamType !== DataStreamTreeTokenType.PARAGRAPH && glyph.glyphType !== GlyphType.LIST
    ));
    if (!ignoreDrawingMLMark && (!traditional || (!hasInlineObject && !hasOtherContent))) {
        boundingBoxAscent = Math.max(boundingBoxAscent, markAscent);
        boundingBoxDescent = Math.max(boundingBoxDescent, markDescent);
        normalLineHeight = Math.max(normalLineHeight, markNormalLineHeight);
    }
    if (traditional && (hasInlineObject || hasListMarker)) {
        boundingBoxAscent = Math.max(boundingBoxAscent, leadingAscent);
        boundingBoxDescent = Math.max(boundingBoxDescent, leadingDescent);
        if (!hasOtherContent) {
            // An object-only line still uses its paragraph font for multiple-line leading.
            normalLineHeight = Math.max(normalLineHeight, markNormalLineHeight);
        }
    }
    return { boundingBoxAscent, boundingBoxDescent, normalLineHeight };
}

export function getTextHorizontalScale(percent?: number): number {
    return percent != null && Number.isFinite(percent) && percent > 0 ? percent / 100 : 1;
}
// Whether the glyph is justifiable.
export function isJustifiable(
    content: string
) {
    // punctuation style is not relevant here.
    return isSpace(content)
        || cjk.hasCJKText(content)
        || isCjkLeftAlignedPunctuation(content)
        || isCjkRightAlignedPunctuation(content)
        || isCjkCenterAlignedPunctuation(content);
}

export function baseAdjustability(content: string, width: number, emWidth = width): IAdjustability {
    // CJK punctuation compression removes side spacing, not the half-em glyph itself.
    // Proportional fonts may already provide half-width punctuation with no spacing to remove.
    const punctuationSpacing = Math.min(width / 2, Math.max(0, width - emWidth / 2));
    if (isSpace(content)) {
        return {
            // The number for spaces is from Knuth-Plass' paper
            stretchability: [0, width / 2.0],
            shrinkability: [0, width / 3.0],
        };
    } else if (isCjkLeftAlignedPunctuation(content)) {
        return {
            stretchability: [0, 0],
            shrinkability: [0, punctuationSpacing],
        };
    } else if (isCjkRightAlignedPunctuation(content)) {
        return {
            stretchability: [0, 0],
            shrinkability: [punctuationSpacing, 0],
        };
    } else if (isCjkCenterAlignedPunctuation(content)) {
        return {
            stretchability: [0, 0],
            shrinkability: [punctuationSpacing / 2, punctuationSpacing / 2],
        };
    } else {
        return {
            stretchability: [0, 0],
            shrinkability: [0, 0],
        };
    }
}

export function adjustAdjacentPunctuationSpacing(glyphs: IDocumentSkeletonGlyph[], includeEastAsianQuotes = false): boolean {
    let changed = false;
    for (let index = 0; index < glyphs.length - 1; index++) {
        const current = glyphs[index];
        const next = glyphs[index + 1];
        const delta = current.width / 2;
        if (
            (cjk.hasCJKPunctuation(current.content) || (includeEastAsianQuotes && /^[“”‘’]$/.test(current.content))) &&
            (cjk.hasCJKPunctuation(next.content) || (includeEastAsianQuotes && /^[“”‘’]$/.test(next.content))) &&
            current.ts?.textAdvance === undefined && next.ts?.textAdvance === undefined &&
            delta > 0 && current.adjustability.shrinkability[1] + next.adjustability.shrinkability[0] >= delta
        ) {
            const right = Math.min(current.adjustability.shrinkability[1], delta);
            glyphShrinkRight(current, right);
            glyphShrinkLeft(next, delta - right);
            changed = true;
        }
    }
    return changed;
}

export function getGlyphGroupStretchability(glyphGroup: IDocumentSkeletonGlyph[]): number {
    let stretchability = 0;
    for (const glyph of glyphGroup) {
        const [left, right] = glyph.adjustability.stretchability;
        stretchability += left + right;
    }
    return stretchability;
}

export function getGlyphGroupShrinkability(glyphGroup: IDocumentSkeletonGlyph[], punctuationOnly = false): number {
    let shrinkability = 0;
    for (const glyph of glyphGroup) {
        if (punctuationOnly
            && !isCjkLeftAlignedPunctuation(glyph.content)
            && !isCjkRightAlignedPunctuation(glyph.content)
            && !isCjkCenterAlignedPunctuation(glyph.content)) {
            continue;
        }
        const [left, right] = glyph.adjustability.shrinkability;
        shrinkability += left + right;
    }
    return shrinkability;
}

export function createSkeletonWordGlyph(
    content: string,
    config: IFontCreateConfig,
    glyphWidth?: number
): IDocumentSkeletonGlyph {
    return _createSkeletonWordOrLetter(GlyphType.WORD, content, config, glyphWidth);
}

export function createSkeletonLetterGlyph(
    content: string,
    config: IFontCreateConfig,
    glyphMetrics?: number | { ascent?: number; descent?: number; width?: number }
): IDocumentSkeletonGlyph {
    const glyphWidth = typeof glyphMetrics === 'number' ? glyphMetrics : glyphMetrics?.width;
    const glyph = _createSkeletonWordOrLetter(GlyphType.LETTER, content, config, glyphWidth);

    if (typeof glyphMetrics === 'object' && config.textStyle.hidden !== true) {
        if (glyphMetrics.ascent != null) {
            glyph.bBox.ba = glyph.bBox.aba = glyphMetrics.ascent;
            delete glyph.bBox.fontAscent;
        }
        if (glyphMetrics.descent != null) {
            glyph.bBox.bd = glyph.bBox.abd = glyphMetrics.descent;
            delete glyph.bBox.fontDescent;
        }
    }

    return glyph;
}

const WHOLE_ENTITY_RENDER_MARKER = '\u200B';

/**
 * Creates one non-text skeleton glyph for a whole entity whose source spans
 * multiple model characters. `raw` and `count` retain the source mapping.
 *
 * The zero-width marker keeps the glyph in the document paint loop so a
 * component extension can render the entity, without painting its model
 * source as ordinary text.
 */
export function createSkeletonWholeEntityGlyph(
    raw: string,
    config: IFontCreateConfig,
    glyphMetrics: { ascent?: number; descent?: number; width?: number },
    rangeId: string
): IDocumentSkeletonGlyph {
    const glyph = createSkeletonLetterGlyph(raw, config, glyphMetrics);

    if (config.textStyle.hidden === true) {
        return glyph;
    }

    glyph.adjustability = baseAdjustability(WHOLE_ENTITY_RENDER_MARKER, glyph.width);
    glyph.bBox.width = glyph.width;
    glyph.content = WHOLE_ENTITY_RENDER_MARKER;
    glyph.count = raw.length;
    glyph.glyphId = rangeId;
    glyph.glyphType = GlyphType.PLACEHOLDER;
    glyph.isJustifiable = false;
    glyph.raw = raw;
    glyph.streamType = DataStreamTreeTokenType.LETTER;

    return glyph;
}

export function createSkeletonTabGlyph(config: IFontCreateConfig, glyphWidth?: number): IDocumentSkeletonGlyph {
    return _createSkeletonWordOrLetter(GlyphType.TAB, DataStreamTreeTokenType.TAB, config, glyphWidth);
}

export function createHyphenDashGlyph(config: IFontCreateConfig) {
    const dashLetterGlyph = _createSkeletonWordOrLetter(GlyphType.LETTER, '-', config);
    dashLetterGlyph.count = 0;

    return dashLetterGlyph;
}

// It is used to create inline custom blocks, such as inline images, to occupy placeholders in the layout.
export function createSkeletonCustomBlockGlyph(config: IFontCreateConfig, glyphWidth = 0, glyphHeight = 0, drawingId = ''): IDocumentSkeletonGlyph {
    const { fontStyle, textStyle } = config;
    const content = DataStreamTreeTokenType.CUSTOM_BLOCK;

    return {
        content: '',
        raw: content,
        ts: textStyle,
        fontStyle,
        width: glyphWidth,
        bBox: {
            width: 0,
            ba: glyphHeight, // Or 1/2 glyphHeight each for ba and bd.
            bd: 0,
            aba: 0,
            abd: 0,
            sp: 0,
            sbr: 0,
            sbo: 0,
            spr: 0,
            spo: 0,
        },
        xOffset: 0,
        left: 0,
        isJustifiable: false,
        adjustability: baseAdjustability(content, 0),
        glyphType: GlyphType.PLACEHOLDER,
        streamType: content as DataStreamTreeTokenType,
        count: 1,
        drawingId,
    };
}

export function getPairKerningAdjustment(left: string, right: string, font: IDocumentSkeletonFontStyle): number {
    if (font.fontKerning !== 'normal' || !left || !right || /[\u0000-\u001F\u2028\u2029]/u.test(left + right)) {
        return 0;
    }
    return FontCache.getPairKerningAdjustment(left, right, font.fontString);
}

export function applyGlyphKerning(glyphs: IDocumentSkeletonGlyph[]): void {
    for (const glyph of glyphs) {
        if (glyph.kerningAdjustment) {
            glyph.width -= glyph.kerningAdjustment;
            glyph.kerningAdjustment = 0;
        }
    }
    for (let i = 1; i < glyphs.length; i++) {
        const left = glyphs[i - 1];
        const right = glyphs[i];
        const adjustment = getGlyphPairKerningAdjustment(left, right);
        if (adjustment) {
            left.kerningAdjustment = adjustment;
            left.width += adjustment;
        }
    }
}

export function getGlyphPairKerningAdjustment(left?: IDocumentSkeletonGlyph, right?: IDocumentSkeletonGlyph): number {
    const font = left?.fontStyle;
    if (!left || !right || !font || font.fontKerning !== 'normal' || right.fontStyle?.fontKerning !== 'normal' ||
        font.fontString !== right.fontStyle.fontString ||
        left.glyphType !== GlyphType.LETTER || right.glyphType !== GlyphType.LETTER ||
        left.streamType !== DataStreamTreeTokenType.LETTER || right.streamType !== DataStreamTreeTokenType.LETTER ||
        getTextWithCaps(left.raw, left.ts?.caps || left.ts?.smallCaps) !== left.content ||
        getTextWithCaps(right.raw, right.ts?.caps || right.ts?.smallCaps) !== right.content ||
        left.xOffset !== 0 || right.xOffset !== 0 ||
        left.kerningAdjustment == null || right.kerningAdjustment == null ||
        getTextHorizontalScale(left.ts?.sa) !== getTextHorizontalScale(right.ts?.sa)) {
        return 0;
    }
    const adjustment = getPairKerningAdjustment(left.content, right.content, font) * getTextHorizontalScale(left.ts?.sa);
    return Number.isFinite(adjustment) && left.width - left.kerningAdjustment + adjustment >= 0 ? adjustment : 0;
}

/** Shared by skeleton layout and lightweight host measurement; offsets also drive painting. */
export function measureTextWithCharacterSpacing(
    content: string,
    spacing: number | undefined,
    measure: (text: string) => number,
    pairAdjustment?: (left: string, right: string) => number
): { content: string; width: number; inkWidth: number; segments: Array<{ content: string; left: number }> } | undefined {
    if (!spacing || !Number.isFinite(spacing) || !content) {
        return;
    }

    const segments: Array<{ content: string; left: number }> = [];
    let width = 0;
    let inkWidth = 0;
    let index = 0;
    while (index < content.length) {
        let text = getFirstGrapheme(content.slice(index))!;
        index += text.length;
        // Keep cursive joins intact. Canvas cannot insert tracking inside an Arabic word without reshaping it.
        if (hasArabic(text)) {
            while (index < content.length) {
                const next = getFirstGrapheme(content.slice(index))!;
                if (!hasArabic(next)) {
                    break;
                }
                text += next;
                index += next.length;
            }
        }
        const measuredWidth = measure(text);
        const previous = segments[segments.length - 1];
        if (previous && pairAdjustment) {
            width += pairAdjustment(previous.content, text);
        }
        segments.push({ content: text, left: width });
        inkWidth = Math.max(inkWidth, width + measuredWidth);
        // Structural and zero-width formatting characters do not reserve a tracking interval.
        const extra = /^[\u0000-\u001F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]+$/u.test(text) ? 0 : spacing;
        width += Math.max(0, measuredWidth + extra);
    }
    return { content, width, inkWidth, segments };
}

export function isEastAsianFontCharacter(content: string, fontHint?: ITextStyle['fontHint']): boolean {
    return cjk.hasCJK(content) || (fontHint === 'eastAsia'
        && /^[\u00A1\u00A4\u00A7\u00A8\u00AA\u00AD\u00AF-\u00B4\u00B6-\u00BA\u00BC-\u00BF\u00D7\u00F7\u02B0-\u03CF\u0400-\u04FF\u2000-\u27BF\u2E80-\u2EFF\uE000-\uF8FF\uFB00-\uFB1C]+$/.test(content));
}

const ZERO_WIDTH_TOKENS = new Set<string>([
    DataStreamTreeTokenType.SECTION_BREAK,
    DataStreamTreeTokenType.TABLE_START,
    DataStreamTreeTokenType.TABLE_END,
    DataStreamTreeTokenType.TABLE_ROW_START,
    DataStreamTreeTokenType.TABLE_ROW_END,
    DataStreamTreeTokenType.TABLE_CELL_START,
    DataStreamTreeTokenType.TABLE_CELL_END,
    DataStreamTreeTokenType.COLUMN_GROUP_START,
    DataStreamTreeTokenType.COLUMN_START,
    DataStreamTreeTokenType.COLUMN_END,
    DataStreamTreeTokenType.COLUMN_GROUP_END,
    DataStreamTreeTokenType.BLOCK_START,
    DataStreamTreeTokenType.BLOCK_END,
    DataStreamTreeTokenType.CUSTOM_RANGE_START,
    DataStreamTreeTokenType.CUSTOM_RANGE_END,
    DataStreamTreeTokenType.COLUMN_BREAK,
    DataStreamTreeTokenType.PAGE_BREAK,
    DataStreamTreeTokenType.DOCS_END,
    DataStreamTreeTokenType.CUSTOM_BLOCK,
]);

const MAX_LAYOUT_GLYPH_STYLES = 4096;
const MAX_LAYOUT_GLYPH_STYLE_BUCKET_SIZE = 8;

/** Reuse equal style records within one layout pass. */
export function internLayoutGlyphStyle<T extends object>(pool: ILayoutStyleCache<T> | undefined, style: T): T {
    if (pool == null) return style;
    const key = JSON.stringify(style);
    const existing = pool.buckets.get(key);
    const isBucket = Array.isArray(existing);

    // JSON omits undefined properties. Keep distinct records in the same bucket
    // and verify the full style before sharing.
    if (isBucket) {
        for (const candidate of existing) {
            if (Tools.diffValue(candidate, style)) return candidate;
        }
        if (existing.length >= MAX_LAYOUT_GLYPH_STYLE_BUCKET_SIZE) return style;
    } else if (existing != null && Tools.diffValue(existing, style)) {
        return existing;
    }
    if (pool.size >= MAX_LAYOUT_GLYPH_STYLES) return style;

    const cached = Object.freeze(style);
    if (isBucket) {
        existing.push(cached);
    } else {
        pool.buckets.set(key, existing == null ? cached : [existing, cached]);
    }
    pool.size++;
    return cached;
}

export function _createSkeletonWordOrLetter(
    glyphType: GlyphType,
    raw: string,
    config: IFontCreateConfig,
    glyphWidth?: number
): IDocumentSkeletonGlyph {
    const { textStyle, charSpace = 1, gridType = GridType.LINES, snapToGrid = BooleanNumber.FALSE } = config;
    const documentCompatibilityPolicy = config.documentCompatibilityPolicy ?? getDocumentCompatibilityPolicy();
    const content = getTextWithCaps(raw, textStyle.caps || textStyle.smallCaps);
    const eastAsian = isEastAsianFontCharacter(content, textStyle.fontHint);
    const glyphFamily = eastAsian && getEastAsianGlyphFontFamily(textStyle, config.fontStyle.fontFamily, config.eastAsiaFontScheme, content);
    // A fallback font can paint CJK glyphs while Canvas still reports the Latin font's line metrics.
    // Word uses the East Asian font for ambiguous punctuation/symbols only when the run requests it.
    // Language/charset-dependent Latin extensions are not covered by the font-type hint alone.
    const baseFontStyle = glyphFamily
        ? getDocumentFontStyle({ ...textStyle, ff: glyphFamily }, undefined, undefined, documentCompatibilityPolicy)
        : config.fontStyle;

    const smallCapsFontStyle = getSmallCapsFontStyle(raw, textStyle, baseFontStyle, documentCompatibilityPolicy);
    const fontStyle = smallCapsFontStyle !== config.fontStyle
        ? internLayoutGlyphStyle(config.glyphStylePool?.fontStyles, smallCapsFontStyle)
        : config.fontStyle;
    let streamType = DataStreamTreeTokenType.LETTER;

    const zeroWidthToken = ZERO_WIDTH_TOKENS.has(content);
    if (zeroWidthToken || textStyle.hidden === true) {
        const zeroWidthStreamType = zeroWidthToken || content === DataStreamTreeTokenType.PARAGRAPH
            ? content as DataStreamTreeTokenType
            : DataStreamTreeTokenType.LETTER;
        return {
            content: '',
            raw,
            ts: textStyle,
            fontStyle,
            width: 0,
            bBox: {
                width: 0,
                ba: 0,
                bd: 0,
                aba: 0,
                abd: 0,
                sp: 0,
                sbr: 0,
                sbo: 0,
                spr: 0,
                spo: 0,
            },
            xOffset: 0,
            left: 0,
            isJustifiable: false,
            adjustability: baseAdjustability(content, 0),
            glyphType: GlyphType.PLACEHOLDER,
            streamType: zeroWidthStreamType,
            count: raw.length,
        };
    }

    if (content === DataStreamTreeTokenType.PARAGRAPH) {
        streamType = DataStreamTreeTokenType.PARAGRAPH;
    }

    let bBox = null;
    let xOffset = 0;

    const isDrawingMLLineSeparator = glyphWidth == null && content === '\u2028' && documentCompatibilityPolicy.mode === 'drawingml';
    bBox = FontCache.getTextSize(content, fontStyle, isTraditionalDocumentCompatibility(documentCompatibilityPolicy));
    if (smallCapsFontStyle !== baseFontStyle) {
        bBox = {
            ...FontCache.getTextSize(content, baseFontStyle, isTraditionalDocumentCompatibility(documentCompatibilityPolicy)),
            width: bBox.width,
            aba: bBox.aba,
            abd: bBox.abd,
        };
    }
    bBox = applyFontMetricCompatibility(
        content,
        fontStyle,
        bBox,
        documentCompatibilityPolicy
    );
    // Canvas normalizes a line separator to a space; DrawingML breaks must not consume line width.
    if (isDrawingMLLineSeparator ||
        (content === DataStreamTreeTokenType.PARAGRAPH && isTraditionalDocumentCompatibility(documentCompatibilityPolicy))) {
        bBox = { ...bBox, width: 0 };
    }
    if (content === ' ' && config.balanceSpaceWidth
        && config.balanceSingleByteDoubleByteWidth === BooleanNumber.TRUE
        && isTraditionalDocumentCompatibility(documentCompatibilityPolicy)) {
        // Word's compatibility option also expands leading/trailing and consecutive spaces in Latin text.
        bBox = { ...bBox, width: fontStyle.fontSize / 0.75 / 2 };
    }

    const horizontalScale = glyphType === GlyphType.TAB ? 1 : getTextHorizontalScale(textStyle.sa);
    if (horizontalScale !== 1) {
        bBox = { ...bBox, width: bBox.width * horizontalScale };
    }
    const unspacedWidth = bBox.width;
    const spacing = glyphWidth == null && !isDrawingMLLineSeparator && streamType === DataStreamTreeTokenType.LETTER && glyphType !== GlyphType.TAB
        ? measureTextWithCharacterSpacing(
            content,
            textStyle.sc == null ? undefined : textStyle.sc / 0.75,
            (text) => text === content
                ? unspacedWidth
                : applyFontMetricCompatibility(text, fontStyle, FontCache.getTextSize(text, fontStyle), documentCompatibilityPolicy).width * horizontalScale,
            (left, right) => getPairKerningAdjustment(left, right, fontStyle) * horizontalScale
        )
        : undefined;
    if (spacing) {
        bBox = { ...bBox, width: spacing.inkWidth };
    }
    const requestedLineAscent = textStyle.lineAscent;
    const requestedLineDescent = textStyle.lineDescent;
    if (
        typeof requestedLineAscent === 'number'
        && Number.isFinite(requestedLineAscent)
        && requestedLineAscent >= 0
        && typeof requestedLineDescent === 'number'
        && Number.isFinite(requestedLineDescent)
        && requestedLineDescent >= 0
    ) {
        bBox = {
            ...bBox,
            fontAscent: bBox.ba,
            fontDescent: bBox.bd,
            ba: requestedLineAscent,
            bd: requestedLineDescent,
            normalLineHeight: requestedLineAscent + requestedLineDescent,
            lineLeading: 0,
        };
    }
    const { width: contentWidth = 0 } = bBox;
    let width = glyphWidth == null ? spacing?.width ?? contentWidth : glyphWidth * horizontalScale;

    if (!isDrawingMLLineSeparator && validationGrid(gridType, snapToGrid)) {
        // When text also needs to align to the grid, process it
        // const multiple = Math.ceil(contentWidth / charSpace);
        width = (spacing?.width ?? contentWidth) + (cjk.hasCJK(content) ? charSpace : charSpace / 2);
        if (gridType === GridType.SNAP_TO_CHARS) {
            xOffset = (width - contentWidth) / 2;
        }
    }
    const requestedTextAdvance = textStyle.textAdvance;
    const hasFixedTextAdvance = typeof requestedTextAdvance === 'number'
        && Number.isFinite(requestedTextAdvance)
        && requestedTextAdvance >= 0
        && streamType !== DataStreamTreeTokenType.PARAGRAPH;
    if (hasFixedTextAdvance) {
        width = requestedTextAdvance * Array.from(content).length;
    }

    if (content === DataStreamTreeTokenType.PARAGRAPH && isTraditionalDocumentCompatibility(documentCompatibilityPolicy)) {
        // The end mark retains its font height, but occupies no grid cell in Word.
        width = 0;
        xOffset = 0;
    }

    if (config.stackedText) {
        // Layout runs along the future vertical axis; keep the ink width for upright painting.
        // Zero-width glyphs must not reserve a vertical slot.
        width = streamType === DataStreamTreeTokenType.PARAGRAPH || contentWidth === 0
            ? 0
            : bBox.ba + bBox.bd;
        xOffset = 0;
        if (contentWidth > bBox.ba + bBox.bd) {
            bBox.ba = contentWidth / 2;
            bBox.bd = contentWidth / 2;
        }
    }

    const adjustability = hasFixedTextAdvance || config.stackedText
        ? {
            stretchability: [0, 0] as [number, number],
            shrinkability: [0, 0] as [number, number],
        }
        : baseAdjustability(content, width, documentCompatibilityPolicy.mode === 'drawingml' && glyphWidth == null
            ? fontStyle.fontSize * (96 / 72)
            : width);

    return {
        content,
        ts: textStyle,
        fontStyle,
        width,
        bBox,
        xOffset,
        left: 0,
        glyphType,
        streamType,
        isJustifiable: isJustifiable(content),
        adjustability,
        count: raw.length,
        raw,
        ...(!config.stackedText && !hasFixedTextAdvance && glyphWidth == null && !validationGrid(gridType, snapToGrid) && fontStyle.fontKerning === 'normal'
            ? { kerningAdjustment: 0 }
            : {}),
        ...(spacing && spacing.segments.length > 1 ? { textSpacing: spacing } : {}),
    };
}

export function createSkeletonBulletGlyph(
    glyph: IDocumentSkeletonGlyph,
    bulletSkeleton: IDocumentSkeletonBullet,
    charSpaceApply: number,
    documentCompatibilityPolicy?: IDocumentCompatibilityPolicy
): IDocumentSkeletonGlyph {
    const {
        symbol: content,
        ts: bulletTextStyle,
        renderFontFamily,
        bulletAlign = BulletAlignment.START,
        bulletType = false,
    } = bulletSkeleton;
    const textStyle = {
        ...glyph.ts,
        ...bulletTextStyle,
        st: {
            s: BooleanNumber.FALSE,
        },
    };
    const renderTextStyle = resolveBulletRenderTextStyle(textStyle, renderFontFamily, glyph.ts?.ff);
    const fontStyle = getDocumentFontStyle(renderTextStyle, undefined, undefined, documentCompatibilityPolicy);
    const metrics = applyFontMetricCompatibility(
        content,
        fontStyle,
        FontCache.getTextSize(content, fontStyle, isTraditionalDocumentCompatibility(documentCompatibilityPolicy)),
        documentCompatibilityPolicy ?? getDocumentCompatibilityPolicy()
    );
    const measuredBoundingBox = { ...metrics, width: metrics.width * getTextHorizontalScale(textStyle.sa) };
    const checkboxSize = isCheckboxGlyph(content) ? getCheckboxShapeSize(textStyle.fs) : null;
    const boundingBox = checkboxSize == null
        ? measuredBoundingBox
        : _getCheckboxBoundingBox(measuredBoundingBox, checkboxSize);
    const contentWidth = boundingBox.width;
    // When text also needs to align to the grid, process it. LINES default reference is the global font size of the doc

    const multiple = Math.ceil(contentWidth / charSpaceApply);
    // DrawingML uses paragraph indents for bullet spacing, not Word's default tab reservation.
    let width = documentCompatibilityPolicy?.mode === 'drawingml'
        ? contentWidth
        : Math.max(2, multiple) * charSpaceApply;

    let left = 0;

    if (bulletType) {
        // Ordered list processing, left=0 when left-aligned, otherwise adjusted based on contentWidth
        if (bulletAlign === BulletAlignment.CENTER) {
            left = -contentWidth / 2;
            width -= left;
        } else if (bulletAlign === BulletAlignment.END) {
            left = -contentWidth;
            width -= left;
        }
    }

    // The marker can inherit a taller line box, but its ink width must not become the text's width.
    const bBox = checkboxSize == null ? { ..._getMaxBoundingBox(glyph, boundingBox), width: contentWidth } : boundingBox;

    return {
        content,
        ts: textStyle,
        fontStyle,
        width,
        // Line adjustment recomputes advances; keep Word marker alignment as an ink offset.
        xOffset: isTraditionalDocumentCompatibility(documentCompatibilityPolicy) ? left : 0,
        bBox,
        left: isTraditionalDocumentCompatibility(documentCompatibilityPolicy) ? 0 : left,
        isJustifiable: isJustifiable(content),
        adjustability: baseAdjustability(content, width),
        glyphType: GlyphType.LIST,
        streamType: DataStreamTreeTokenType.LETTER,
        // Deliberately set to 0 so that there is no need to count when calculating the cursor.
        count: 0,
        raw: content,
    };
}

function _getCheckboxBoundingBox(
    boundingBox: IDocumentSkeletonBoundingBox,
    size: number
): IDocumentSkeletonBoundingBox {
    const fontExtra = size - Math.abs(boundingBox.ba) - Math.abs(boundingBox.bd);
    const actualExtra = size - Math.abs(boundingBox.aba) - Math.abs(boundingBox.abd);

    // Expand equally above and below the measured glyph so its font-relative center stays stable.
    return {
        ...boundingBox,
        width: size,
        ba: Math.abs(boundingBox.ba) + fontExtra / 2,
        bd: Math.abs(boundingBox.bd) + fontExtra / 2,
        aba: Math.abs(boundingBox.aba) + actualExtra / 2,
        abd: Math.abs(boundingBox.abd) + actualExtra / 2,
    };
}

// Set the left value of the current glyph based on the width of pre glyph and the left value of the previous glyph.
export function setGlyphGroupLeft(glyphGroup: IDocumentSkeletonGlyph[], left: number = 0) {
    const spanGroupLen = glyphGroup.length;
    let preGlyph;

    for (let i = 0; i < spanGroupLen; i++) {
        const glyph = glyphGroup[i];
        glyph.left = preGlyph ? preGlyph.left + preGlyph.width : left;

        preGlyph = glyph;
    }
}

export function addGlyphToDivide(
    divide: IDocumentSkeletonDivide,
    glyphGroup: IDocumentSkeletonGlyph[],
    offsetLeft: number = 0
) {
    if (divide.glyphGroup.length === 0 && glyphGroup.length > 0) {
        removeGlyphAutoSpacing(glyphGroup[0], 0);
    }
    applyGlyphKerning(glyphGroup);
    let left = offsetLeft;
    const previous = divide.glyphGroup[divide.glyphGroup.length - 1];
    if (previous?.kerningAdjustment != null && glyphGroup.length) {
        const adjustment = getGlyphPairKerningAdjustment(previous, glyphGroup[0]);
        const delta = adjustment - previous.kerningAdjustment;
        previous.width += delta;
        previous.kerningAdjustment = adjustment;
        left += delta;
    }
    setGlyphGroupLeft(glyphGroup, left);

    // Set glyph parent pointer.
    for (const glyph of glyphGroup) {
        glyph.parent = divide;
    }

    divide.glyphGroup.push(...glyphGroup);
}

export function removeGlyphAutoSpacing(glyph: IDocumentSkeletonGlyph, side: 0 | 1): void {
    const autoSpacing = glyph.autoSpacing;
    if (!autoSpacing || autoSpacing[side] === 0) {
        return;
    }
    const spacing = autoSpacing[side];
    glyph.width -= spacing;
    glyph.adjustability.shrinkability[side] -= spacing / 2;
    glyph.adjustability.stretchability[side] = Math.max(0, glyph.adjustability.stretchability[side] - spacing / 2);
    if (side === 0) {
        glyph.xOffset -= spacing;
    }
    autoSpacing[side] = 0;
}

function _getMaxBoundingBox(glyph: IDocumentSkeletonGlyph, bulletBBox: IDocumentSkeletonBoundingBox) {
    const { ba: spanAscent, bd: spanDescent } = glyph.bBox;
    const { ba: bulletAscent, bd: bulletDescent } = bulletBBox;

    if (spanAscent + spanDescent > bulletAscent + bulletDescent) {
        return glyph.bBox;
    }

    return bulletBBox;
}

export function glyphShrinkRight(glyph: IDocumentSkeletonGlyph, amount: number) {
    glyph.width -= amount;
    glyph.adjustability.shrinkability[1] -= amount;
}

export function glyphShrinkLeft(glyph: IDocumentSkeletonGlyph, amount: number) {
    glyph.width -= amount;
    glyph.xOffset -= amount;
    glyph.adjustability.shrinkability[0] -= amount;
    if (isCjkRightAlignedPunctuation(glyph.content)) {
        glyph.leadingPunctuationCompression = (glyph.leadingPunctuationCompression ?? 0) + amount;
    }
}

export function preserveLineStartPunctuationSpace(glyph: IDocumentSkeletonGlyph): void {
    if (!isCjkRightAlignedPunctuation(glyph.content)) {
        return;
    }
    const compressed = glyph.leadingPunctuationCompression ?? 0;
    glyph.width += compressed;
    glyph.xOffset += compressed;
    glyph.leadingPunctuationCompression = 0;
    glyph.adjustability.shrinkability[0] = 0;
}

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

import type {
    IDocumentStyle,
    IPosition,
    IRange,
    IRangeWithCoord,
    IScale,
    ITextStyle,
    Nullable,
} from '@univerjs/core';
import {
    BaselineOffset,
    ColorKit,
    DEFAULT_STYLES,
    FontStyleType,
    LocaleType,
    Rectangle,
    Tools,
    trackRecovery,
} from '@univerjs/core';
import type { IDocumentSkeletonFontStyle } from './i-document-skeleton-cached';
import type { IBoundRectNoAngle } from './vector2';
import { FontCache } from '../components/docs/layout/shaping-engine/font-cache';
import { cjk } from './cjk-regexp';
import { DEFAULT_FONTFACE_PLANE } from './const';

const DEG180 = 180;

const PI_OVER_DEG180 = Math.PI / DEG180;
const DEG180_OVER_PI = DEG180 / Math.PI;
const RGB_PAREN = 'rgb(';
const RGBA_PAREN = 'rgba(';
const SCROLLABLE_OVERFLOW_EPSILON = 0.5;
const DOCUMENT_FONT_FAMILY_FALLBACKS = {
    // Word uses Calibri for unavailable automatic-family fonts, independently of document/theme defaults.
    auto: 'Calibri',
    decorative: 'fantasy',
    modern: 'monospace',
    roman: 'serif',
    script: 'cursive',
    swiss: 'sans-serif',
};

export function hasScrollableOverflow(contentSize: number, viewportSize: number): boolean {
    return contentSize - viewportSize > SCROLLABLE_OVERFLOW_EPSILON;
}

// TODO :move to core @jerry
export const getColor = (RgbArray: number[], opacity?: number): string => {
    if (!RgbArray) {
        return `${RGB_PAREN}0,0,0)`;
    }

    if (opacity != null) {
        return `${RGBA_PAREN + RgbArray.join(',')},${opacity})`;
    }

    return `${RGB_PAREN + RgbArray.join(',')})`;
};

const PERCENT_TO_NUMBER_DIVIDE = 100;

export const toPx = (num: number | string, ReferenceValue: Nullable<number>): number => {
    if (Tools.isNumber(num)) {
        return num;
    }
    if (ReferenceValue && num && Tools.isString(num) && num.substr(num.length - 1, 1) === '%') {
        const numFloat = Number.parseFloat(num) / PERCENT_TO_NUMBER_DIVIDE;
        return ReferenceValue * numFloat;
    }
    return 0;
};

const ONE_FRAME_NUMBER = 16;

/**
 * Queue a new function into the requested animation frame pool (ie. this function will be executed byt the browser for the next frame)
 * @param func - the function to be called
 * @param requester - the object that will request the next frame. Falls back to window.
 * @returns frame number
 */
export const requestNewFrame = (func: Function, requester?: any): number => {
    if (!requester) {
        requester = window;
    }

    if (requester.requestPostAnimationFrame) {
        return requester.requestPostAnimationFrame(func);
    }
    if (requester.requestAnimationFrame) {
        return requester.requestAnimationFrame(func);
    }
    if (requester.msRequestAnimationFrame) {
        return requester.msRequestAnimationFrame(func);
    }
    if (requester.webkitRequestAnimationFrame) {
        return requester.webkitRequestAnimationFrame(func);
    }
    if (requester.mozRequestAnimationFrame) {
        return requester.mozRequestAnimationFrame(func);
    }
    if (requester.oRequestAnimationFrame) {
        return requester.oRequestAnimationFrame(func);
    }
    return setTimeout(func, ONE_FRAME_NUMBER);
};

export const cancelRequestFrame = (requestID: number, requester?: any) => {
    if (!requester) {
        requester = window;
    }

    if (requester.requestPostAnimationFrame) {
        return requester.cancelPostAnimationFrame(requestID);
    }
    if (requester.requestAnimationFrame) {
        return requester.cancelAnimationFrame(requestID);
    }
    if (requester.msRequestAnimationFrame) {
        return requester.msCancelAnimationFrame(requestID);
    }
    if (requester.webkitRequestAnimationFrame) {
        return requester.webkitCancelAnimationFrame(requestID);
    }
    if (requester.mozRequestAnimationFrame) {
        return requester.mozCancelAnimationFrame(requestID);
    }
    if (requester.oRequestAnimationFrame) {
        return requester.oCancelAnimationFrame(requestID);
    }
    return clearTimeout(requestID);
};

export const createCanvasElement = (): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    // TODO: Remove this fallback when canvas/docs rendering fully supports RTL.
    // Keep canvas text rendering isolated from an RTL ancestor's inherited direction.
    canvas.dir = 'ltr';
    // on some environments canvas.style is readonly
    try {
        (canvas as any).style = canvas.style || {};
    } catch {
        trackRecovery({ operation: 'Canvas.setStyle', outcome: 'fallback' });
    }
    return canvas;
};

export const createImageElement = () => document.createElement('img');

export const radToDeg = (rad: number) => rad * DEG180_OVER_PI;

// degree is °
export const degToRad = (deg: number) => deg * PI_OVER_DEG180;

/**
 * Gets the pointer prefix to use
 * @param engine defines the engine we are finding the prefix for
 * @returns "pointer" if touch is enabled. Else returns "mouse"
 */
export const getPointerPrefix = (): string => {
    let eventPrefix = 'pointer';

    // Check if pointer events are supported
    if (typeof window !== 'undefined' && !window.PointerEvent && typeof navigator !== 'undefined') {
        eventPrefix = 'mouse';
    }

    // Special Fallback MacOS Safari...
    if (
        Tools.isTablet() &&
        !Tools.isIPhone() &&
        // And not ipad pros who claim to be macs...
        !(document && 'ontouchend' in document)
    ) {
        eventPrefix = 'mouse';
    }

    return eventPrefix;
};

/**
 * Utility function to detect if the current user agent is Safari
 * @returns whether or not the current user agent is safari
 */
export const IsSafari = (): boolean => {
    if (Tools.getBrowserType() === 'safari') {
        return true;
    }
    return false;
};

const GENERATE_RANDOM_KEY_DEFAULT_LENGTH = 4;

export const generateRandomKey = (
    prefix: string = 'obj',
    keyLength: number = GENERATE_RANDOM_KEY_DEFAULT_LENGTH
): string => {
    const userAgent = window.navigator.userAgent.replace(/[^a-zA-Z0-9]/g, '').split('');

    let mid = '';

    for (let i = 0; i < keyLength; i++) {
        mid += userAgent[Math.round(Math.random() * (userAgent.length - 1))];
    }

    const time = new Date().getTime();

    return `${prefix}_${mid}_${time}`;
};

export function getValueType(value: unknown): string {
    return Object.prototype.toString.apply(value);
}

export function isFunction(value?: unknown): value is boolean {
    return getValueType(value) === '[object Function]';
}

export function isDate(value?: Date): value is Date {
    return getValueType(value) === '[object Date]';
}

export function isRegExp(value?: unknown): value is RegExp {
    return getValueType(value) === '[object RegExp]';
}

export function isArray<T>(value?: unknown): value is T[] {
    return getValueType(value) === '[object Array]';
}

export function isString(value?: unknown): value is string {
    return getValueType(value) === '[object String]';
}

export function isNumber(value?: unknown): value is number {
    return getValueType(value) === '[object Number]';
}

export function isObject(value?: unknown): value is object {
    return getValueType(value) === '[object Object]';
}

export function precisionTo(num: number, accurate: number) {
    accurate = 10 ** accurate;
    return Math.round(num * accurate) / accurate;
}

/**
 * When drawing lines, it is necessary to align their precision.
 * performance testing
 * var time = performance.now(); for(let i=0;i<100000000;i++){ fixLineWidthByScale(i, 0.666); }; console.log(performance.now()-time);
 */
export function fixLineWidthByScale(num: number, scale: number) {
    return Math.round(num * scale) / scale;
}

export function resolveDocumentDefaultFont(
    textStyle: ITextStyle,
    documentStyle: IDocumentStyle | undefined,
    locale: string
): ITextStyle {
    const group = documentStyle?.defaultFontTheme;
    if (textStyle.ff || !group) {
        return textStyle;
    }
    const family = documentStyle.latinFontScheme?.[group];
    if (family) {
        return { ...textStyle, ff: family };
    }
    // A missing Word theme inherits the application's Office font scheme, not the editor's generic font.
    const fallback = locale === LocaleType.ZH_CN
        ? { major: '等线 Light', minor: '等线' }
        : { major: 'Calibri Light', minor: 'Calibri' };
    return { ...textStyle, ff: fallback[group] };
}

// The final entry is the fallback for CJK content without a more specific script.
const EAST_ASIAN_CONTENT_SCRIPTS: ReadonlyArray<{ script: string; pattern?: RegExp }> = [
    { script: 'Jpan', pattern: /[\u3041-\u30FF\u31F0-\u31FF\uFF66-\uFF9F]/ },
    { script: 'Hang', pattern: /[\u1100-\u11FF\u3131-\u318E\uA960-\uA97C\uAC00-\uD7FB\uFFA0-\uFFDC]/ },
    { script: 'Hans' },
];

type EastAsianThemeFonts = string | Record<string, string> | undefined;

function getEastAsianThemeFonts(
    textStyle: ITextStyle,
    scheme: IDocumentStyle['eastAsiaFontScheme'],
    binding: ITextStyle['eastAsiaFontTheme']
): EastAsianThemeFonts {
    if (!scheme || !binding) return;
    const fonts = scheme[binding];
    if (!fonts || fonts.fontFamily) return fonts?.fontFamily;
    const language = (scheme.language ?? textStyle.altLang ?? '').toLowerCase();
    let script: string | undefined;
    if (/^zh(?:-|$)/.test(language)) {
        script = /(?:^|-)hans(?:-|$)/.test(language)
            ? 'Hans'
            : /(?:^|-)(?:hant|tw|hk|mo)(?:-|$)/.test(language) ? 'Hant' : 'Hans';
    } else if (/^ja(?:-|$)/.test(language)) {
        script = 'Jpan';
    } else if (/^ko(?:-|$)/.test(language)) {
        script = 'Hang';
    }
    return script ? fonts.scriptFonts?.[script] : fonts.scriptFonts;
}

function getEastAsianFontForContent(fonts: EastAsianThemeFonts, content?: string): string | undefined {
    if (typeof fonts !== 'object') return fonts;
    if (content && cjk.hasCJK(content)) {
        for (const { script, pattern } of EAST_ASIAN_CONTENT_SCRIPTS) {
            if (!pattern || pattern.test(content)) return fonts[script];
        }
    }
}

export function resolveTextStyleEastAsiaFont(
    textStyle: ITextStyle,
    scheme?: IDocumentStyle['eastAsiaFontScheme'],
    content?: string
): ITextStyle {
    const fonts = getEastAsianThemeFonts(textStyle, scheme, textStyle.eastAsiaFontTheme);
    const family = getEastAsianFontForContent(fonts, content);
    return family ? { ...textStyle, eastAsiaFontFamily: family } : textStyle;
}

function getEastAsianGlyphFontStack(textStyle: ITextStyle, baseFamily: string, fallback?: string): string | undefined {
    const preferred = [textStyle.eastAsiaFontFamily?.trim(), fallback !== textStyle.eastAsiaFontFamily ? fallback : undefined].filter(Boolean);
    return preferred.length ? [...preferred, baseFamily].join(', ') : undefined;
}

/** The CJK glyph uses its script font before the resolved paragraph font stack. */
export function getEastAsianGlyphFontFamily(textStyle: ITextStyle, baseFamily: string, scheme?: IDocumentStyle['eastAsiaFontScheme'], content?: string): string | undefined {
    const fonts = getEastAsianThemeFonts(textStyle, scheme, textStyle.eastAsiaFontTheme ?? 'minor');
    return getEastAsianGlyphFontStack(textStyle, baseFamily, getEastAsianFontForContent(fonts, content));
}

/** Collect the stacks shaping can select, including the authored stack for hinted punctuation. */
export function collectEastAsianGlyphFontFamilies(
    textStyle: ITextStyle,
    baseFamily: string,
    scheme: IDocumentStyle['eastAsiaFontScheme'],
    families: Set<string>
): void {
    const fonts = getEastAsianThemeFonts(textStyle, scheme, textStyle.eastAsiaFontTheme ?? 'minor');
    const fallbacks = typeof fonts === 'object'
        ? [undefined, ...EAST_ASIAN_CONTENT_SCRIPTS.map(({ script }) => fonts[script])]
        : [fonts];
    for (const fallback of fallbacks) {
        const family = getEastAsianGlyphFontStack(textStyle, baseFamily, fallback);
        if (family) families.add(family);
    }
}

export function getFontStyleString(
    textStyle?: Nullable<ITextStyle>,
    fontFamilyFallbacks?: Record<string, string>,
    fontFamilyClasses?: IDocumentStyle['fontFamilyClasses'],
    wordScriptSizeRatio?: number
): IDocumentSkeletonFontStyle {
    const defaultFont = DEFAULT_STYLES.ff;

    const defaultFontSize = DEFAULT_STYLES.fs;

    if (!textStyle) {
        const fontString = `${defaultFontSize}pt  ${defaultFont}`;

        return {
            fontCache: fontString,
            fontString,
            fontSize: defaultFontSize,
            originFontSize: defaultFontSize,
            fontFamily: defaultFont,
        };
    }

    // font-style
    let italic = FontStyleType.ITALIC;
    if (textStyle.it === 0 || textStyle.it === undefined) {
        italic = FontStyleType.NORMAL;
    }

    // font-variant
    // font += `${FontStyleType.NORMAL} `;

    // font-weight
    let bold = FontStyleType.BOLD;
    if (textStyle.bl === 0 || textStyle.bl === undefined) {
        bold = FontStyleType.NORMAL;
    }

    // font-size/line-height
    let originFontSize = defaultFontSize;
    if (textStyle.fs) {
        originFontSize = textStyle.fs;
    }
    let fontSize = originFontSize;

    const authoredFamilies = textStyle.ff?.trim() || defaultFont;
    const family = authoredFamilies.split(',')[0].trim().replace(/^['"]|['"]$/g, '');
    const classification = fontFamilyClasses?.[family];
    const fallback = classification && DOCUMENT_FONT_FAMILY_FALLBACKS[classification];
    const familyGroups = [authoredFamilies];
    if (textStyle.eastAsiaFontFamily?.trim()) {
        familyGroups.push(textStyle.eastAsiaFontFamily);
    }

    const expanded: string[] = [];
    for (const [index, group] of familyGroups.entries()) {
        // The automatic Latin substitute precedes the separate East Asian font slot.
        if (index > 0 && classification === 'auto' && fallback && !expanded.includes(fallback)) {
            expanded.push(fallback);
        }
        const families = group.split(',').map((family) => family.trim().replace(/^['"]|['"]$/g, ''));
        for (const family of families) {
            let current: string | undefined = family;
            while (typeof current === 'string' && current && !expanded.includes(current)) {
                expanded.push(current);
                current = fontFamilyFallbacks?.[current];
            }
        }
    }
    if (fallback && !expanded.includes(fallback)) {
        expanded.push(fallback);
    }
    const fontFamilyResult = normalizeFontFamily(expanded.join(', '), defaultFont);

    const { va: baselineOffset } = textStyle;

    if (
        baselineOffset === BaselineOffset.SUBSCRIPT ||
        baselineOffset === BaselineOffset.SUPERSCRIPT
    ) {
        const useWordScriptMetrics = wordScriptSizeRatio != null && Number.isFinite(wordScriptSizeRatio) && wordScriptSizeRatio > 0;
        const baselineOffsetInfo = FontCache.getBaselineOffsetInfo(fontFamilyResult, fontSize, useWordScriptMetrics ? wordScriptSizeRatio : undefined);
        const { sbr, spr } = baselineOffsetInfo;

        fontSize *= baselineOffset === BaselineOffset.SUBSCRIPT ? sbr : spr;
        if (useWordScriptMetrics) {
            // Word rounds the font's precise OS/2 script size to half-points.
            fontSize = Math.max(0.5, Math.round(fontSize * 2) / 2);
        }
    }

    const fontStringPure = `${italic} ${bold} ${fontSize}pt ${fontFamilyResult}`;

    const fontString = `${fontStringPure}, ${DEFAULT_FONTFACE_PLANE} `;

    return {
        ...(textStyle.kerning != null && Number.isFinite(textStyle.kerning) && textStyle.kerning >= 0
            ? { fontKerning: textStyle.kerning > 0 && originFontSize >= textStyle.kerning ? 'normal' as const : 'none' as const }
            : {}),
        fontCache: fontStringPure,
        fontString,
        fontSize,
        originFontSize,
        fontFamily: fontFamilyResult,
    };
}

/** Office display casing preserves one source character instead of expanding forms such as ß to SS. */
export function getTextWithCaps(content: string, caps?: boolean): string {
    if (!caps) {
        return content;
    }
    return Array.from(content, (char) => {
        const upper = char.toUpperCase();
        return Array.from(upper).length === 1 ? upper : char;
    }).join('');
}

function normalizeFontFamily(fontFamily: Nullable<string>, defaultFont: string): string {
    if (!fontFamily?.trim()) {
        return defaultFont;
    }

    return fontFamily
        .split(',')
        .map((item) => item.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean)
        .map((family) => /^[\p{L}_-][\p{L}\p{N}_-]*$/u.test(family)
            ? family
            : `"${family.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`)
        .join(', ');
}

export function hasAllLatin(text: string) {
    const pattern = /[\u0000-\u024F]/gi;
    if (!pattern.exec(text)) {
        return false;
    }
    return true;
}

export function hasBasicLatin(text: string) {
    const pattern = /[\u0000-\u007F]/gi;
    if (!pattern.exec(text)) {
        return false;
    }
    return true;
}

export function hasLatinOneSupplement(text: string) {
    const pattern = /[\u0080-\u00FF]/gi;
    if (!pattern.exec(text)) {
        return false;
    }
    return true;
}

export function hasLatinExtendedA(text: string) {
    const pattern = /[\u0100-\u017F]/gi;
    if (!pattern.exec(text)) {
        return false;
    }
    return true;
}

export function hasLatinExtendedB(text: string) {
    const pattern = /[\u0180-\u024F]/gi;
    if (!pattern.exec(text)) {
        return false;
    }
    return true;
}

// Emoji check logic
export const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function getFirstGrapheme(text: string): string | null {
    // One UTF-16 code unit cannot span multiple graphemes. CJK letter glyphs
    // already arrive individually, so avoid allocating a segment iterator.
    if (text.length <= 1) {
        return text || null;
    }
    const it = graphemeSegmenter.segment(text)[Symbol.iterator]();
    return it.next().value?.segment ?? null;
}

export function isEmojiGrapheme(grapheme: string): boolean {
    // emoji + ZWJ + skin tone
    if (/\p{Extended_Pictographic}/u.test(grapheme)) {
        return true;
    }

    // flag 🇸🇬
    if (/^\p{Regional_Indicator}{2}$/u.test(grapheme)) {
        return true;
    }

    // keycap 1️⃣ #️⃣ *️⃣
    if (/^[0-9#*]\uFE0F?\u20E3$/u.test(grapheme)) {
        return true;
    }

    return false;
}

export function startWithEmoji(text: string): boolean {
    const firstCodeUnit = text.charCodeAt(0);
    const canStartKeycapEmoji = firstCodeUnit === 0x23 || firstCodeUnit === 0x2A || (firstCodeUnit >= 0x30 && firstCodeUnit <= 0x39);
    if (firstCodeUnit <= 0x7F && !canStartKeycapEmoji) {
        return false;
    }

    const first = getFirstGrapheme(text);
    return first ? isEmojiGrapheme(first) : false;
}

export function hasArabic(text: string) {
    const pattern = /[\u0600-\u06FF]|[\u0750-\u0750]|[\u0870-\u08FF]|[\uFB50-\uFDFF]|[\uFE70-\uFEFF]/gi;

    return pattern.test(text);
}

export function hasTibetan(text: string) {
    const pattern = /[\u0180-\u024F]/gi;

    return pattern.test(text);
}

export function hasThai(text: string) {
    const pattern = /[\u0E00-\u0E7F]/;

    return pattern.test(text);
}

export function hasSpace(text: string) {
    const pattern = /\s+/g;

    return pattern.test(text);
}

// See <https://www.w3.org/TR/clreq/#punctuation_width_adjustment>
export function isCjkLeftAlignedPunctuation(text: string) {
    const LEFT_ALIGNED_PUNCTUATION = ['”', '’', '，', '。', '．', '、', '：', '；', '？', '！', '》', '）', '』', '」', '】', '〗', '〕', '〉', '］', '｝'];

    return LEFT_ALIGNED_PUNCTUATION.indexOf(text) > -1;
}

export function isWesternHangingPunctuation(text: string): boolean {
    return /^[!%),.:;?\]}’”]$/.test(text);
}

// See <https://www.w3.org/TR/clreq/#punctuation_width_adjustment>
export function isCjkRightAlignedPunctuation(text: string) {
    const RIGHT_ALIGNED_PUNCTUATION = ['“', '‘', '《', '（', '『', '「', '【', '〖', '〔', '〈', '［', '｛'];

    return RIGHT_ALIGNED_PUNCTUATION.indexOf(text) > -1;
}

// See <https://www.w3.org/TR/clreq/#punctuation_width_adjustment>
export function isCjkCenterAlignedPunctuation(text: string) {
    // U+30FB: Katakana Middle Dot
    // U+00B7: Middle Dot
    const CENTER_ALIGNED_PUNCTUATION = ['\u{30FB}', '\u{00B7}'];

    return CENTER_ALIGNED_PUNCTUATION.indexOf(text) > -1;
}

const one_thousand = 1000;

// Return screen DPI
let dpi_cache: Nullable<number>;
export function getDPI() {
    if (dpi_cache) {
        return dpi_cache;
    }
    let i = 56;
    for (; i < one_thousand * 2; i++) {
        if (matchMedia(`(max-resolution: ${i}dpi)`).matches === true) {
            return i;
        }
    }
    dpi_cache = i;
    setTimeout(() => {
        dpi_cache = null;
    }, one_thousand);
    return i;
}

const BENCHMARK_DPI = 72;
const BENCHMARK_CONVERT_MM = 25.4;

// ptToPx
export function ptToPx(pt: number) {
    return pt / (BENCHMARK_DPI / getDPI());
}

// pxToPt
export function pxToPt(px: number) {
    return px * (BENCHMARK_DPI / getDPI());
}

// pxToMM
export function ptToMM(px: number) {
    return px * (getDPI() / BENCHMARK_CONVERT_MM);
}

// pxToInch
export function pxToInch(px: number) {
    return px * getDPI();
}

export function getScale(parentScale: IScale) {
    const { scaleX = 1, scaleY = 1 } = parentScale;

    return Math.max(scaleX, scaleY);
}

export function getCellPositionByIndex(
    row: number,
    column: number,
    rowHeightAccumulation: number[],
    columnWidthAccumulation: number[]
): IPosition {
    const startRow = row - 1;
    const startColumn = column - 1;

    const startY = rowHeightAccumulation[startRow] || 0;
    let endY = rowHeightAccumulation[row];

    if (endY == null) {
        endY = rowHeightAccumulation[rowHeightAccumulation.length - 1];
    }

    const startX = columnWidthAccumulation[startColumn] || 0;
    let endX = columnWidthAccumulation[column];

    if (endX == null) {
        endX = columnWidthAccumulation[columnWidthAccumulation.length - 1];
    }

    return {
        startY,
        endY,
        startX,
        endX,
    };
}

export function mergeInfoOffset(mergeInfo: IRangeWithCoord, offsetX: number, offsetY: number) {
    return {
        ...mergeInfo,
        startY: mergeInfo.startY + offsetY,
        endY: mergeInfo.endY + offsetY,
        startX: mergeInfo.startX + offsetX,
        endX: mergeInfo.endX + offsetX,
    };
}

export function isRectIntersect(rect1: IBoundRectNoAngle, rect2: IBoundRectNoAngle) {
    return !(
        rect1.left > rect2.right ||
        rect1.top > rect2.bottom ||
        rect2.left > rect1.right ||
        rect2.top > rect1.bottom
    );
}

export function injectStyle(styles: string[]) {
    const styleElement = document.createElement('style');

    document.head.appendChild(styleElement);

    const styleSheet = styleElement.sheet;

    for (const style of styles) {
        styleSheet?.insertRule(style, styleSheet.cssRules.length);
    }
}

export function checkStyle(content: string) {
    for (let i = 0, len = document.head.childNodes.length; i < len; i++) {
        const node = document.head.childNodes[i];
        if (node.nodeName === 'STYLE' && node.textContent && node.textContent.indexOf(content) > -1) {
            return true;
        }
    }
    return false;
}

export function pxToNum(unit: string) {
    return Number(unit.replace(/px/gi, ''));
}

export function getSizeForDom(dom: HTMLElement) {
    const style = getComputedStyle(dom);
    const { borderTopWidth, borderLeftWidth, borderRightWidth, borderBottomWidth, width, height } = style;
    return {
        top: pxToNum(borderTopWidth),
        left: pxToNum(borderLeftWidth),
        right: pxToNum(borderRightWidth),
        bottom: pxToNum(borderBottomWidth),
        width: pxToNum(width),
        height: pxToNum(height),
    };
}

/**
 *1 pixel * 0.75 = 1 pt
 */
const PX_TO_PT_RATIO = 0.75;

export function ptToPixel(pt: number) {
    return pt / PX_TO_PT_RATIO;
}

export function pixelToPt(px: number) {
    return px * PX_TO_PT_RATIO;
}

/**
 * Is cell in view ranges.
 * @param ranges
 * @param rowIndex
 * @param colIndex
 * @returns boolean
 */
export function inViewRanges(ranges: IRange[], rowIndex: number, colIndex: number): boolean {
    for (const range of ranges) {
        if (rowIndex >= range.startRow && rowIndex <= range.endRow &&
            colIndex >= range.startColumn && colIndex <= range.endColumn) {
            return true;
        }
    }
    return false;
}

/**
 * If there is an intersection in ranges to the mainRanges, extend it to the first set of ranges.
 * @param {IRange[]} mainRanges target ranges
 * @param {IRange[]} ranges
 */
export function expandRangeIfIntersects(mainRanges: IRange[], ranges: IRange[]) {
    const intersects = [];
    for (const mainRange of mainRanges) {
        for (const range of ranges) {
            if (Rectangle.simpleRangesIntersect(mainRange, range)) {
                intersects.push(range);
            }
        }
    }
    return mainRanges.concat(intersects); // do not use [...mainRanges, ...intersects], because concat is slightly faster than spread
}

export function clampRange(range: IRange, maxRow: number, maxColumn: number) {
    return {
        startRow: Tools.clamp(range.startRow, 0, maxRow),
        endRow: Tools.clamp(range.endRow, 0, maxRow),
        startColumn: Tools.clamp(range.startColumn, 0, maxColumn),
        endColumn: Tools.clamp(range.endColumn, 0, maxColumn),
    };
}

/**
 * Get system highlight color in rgb format.
 */
export function getSystemHighlightColor() {
    const hiddenEle = document.createElement('div');
    hiddenEle.style.width = '0';
    hiddenEle.style.height = '0';
    hiddenEle.style.backgroundColor = 'highlight';
    document.body.append(hiddenEle);

    const highlightColor = getComputedStyle(hiddenEle).backgroundColor;

    hiddenEle.remove();

    const colorParser = new ColorKit(highlightColor);

    return colorParser.toRgb();
}

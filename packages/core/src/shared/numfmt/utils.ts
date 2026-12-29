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

import type { ParseOptions } from './parse-value';
import type { ParseData } from './types';
import { getRegionLocale, getStoredLocaleTag } from '../../types/enum/locale-type';
import { tokenTypes } from './api';
import { reCurrencySymbols } from './constants';
import { currencySymbolFromLiteral } from './currency-symbols';
import { parseDate, parseNumber, parseTime } from './parse-value';
import { tokenize } from './tokenize';

export const DEFAULT_TEXT_FORMAT = '@@@'; // Compatible with old data
export const DEFAULT_TEXT_FORMAT_EXCEL = '@'; // The default text format in Excel, recommended
export const DEFAULT_NUMBER_FORMAT = 'General'; // null or General are considered the default format

export function isTextFormat(pattern: string | undefined) {
    return pattern === DEFAULT_TEXT_FORMAT || pattern === DEFAULT_TEXT_FORMAT_EXCEL;
}

export function isDefaultFormat(pattern?: string | null) {
    return pattern === null || pattern === undefined || pattern === DEFAULT_NUMBER_FORMAT;
}

const NUMFMT_LOCALE_TAGS = [
    'zh-CN',
    'zh-TW',
    'zh-HK',
    'ar',
    'az',
    'be',
    'bg',
    'bn',
    'ca',
    'cs',
    'cy',
    'da',
    'de',
    'de-CH',
    'el',
    'en',
    'en-AU',
    'en-CA',
    'en-GB',
    'en-IE',
    'es',
    'es-MX',
    'es-PY',
    'es-UY',
    'es-VE',
    'fi',
    'fil',
    'fr',
    'fr-CA',
    'fr-CH',
    'gu',
    'he',
    'hi',
    'hr',
    'hu',
    'hy',
    'id',
    'is',
    'it',
    'it-CH',
    'ja',
    'ka',
    'kk',
    'kn',
    'ko',
    'lt',
    'lv',
    'ml',
    'mn',
    'mr',
    'my',
    'nb',
    'nl',
    'pa',
    'pl',
    'pt',
    'ro',
    'ru',
    'sk',
    'sl',
    'sr',
    'sv',
    'ta',
    'te',
    'th',
    'tr',
    'uk',
    'vi',
] as const;

export type INumfmtLocaleTag = (typeof NUMFMT_LOCALE_TAGS)[number];

const NUMFMT_LOCALE_TAG_SET: ReadonlySet<string> = new Set(NUMFMT_LOCALE_TAGS);

function isNumfmtLocaleTag(tag: string): tag is INumfmtLocaleTag {
    return NUMFMT_LOCALE_TAG_SET.has(tag);
}

// The workbook locale is resolved for every cell. Only the built-in mapping is cached.
let lastWorkbookLocale: string | undefined;
let lastNumfmtTag: INumfmtLocaleTag = 'en';

export function getNumfmtLocaleTag(locale: string): INumfmtLocaleTag {
    if (locale !== lastWorkbookLocale) {
        lastNumfmtTag = resolveNumfmtLocaleTag(locale);
        lastWorkbookLocale = locale;
    }
    return lastNumfmtTag;
}

function resolveNumfmtLocaleTag(locale: string): INumfmtLocaleTag {
    const stored = getStoredLocaleTag(locale);
    const parsed = stored && getRegionLocale(stored);
    if (!parsed) {
        return 'en';
    }

    const language = parsed.language;
    if (language === 'zh') {
        const maximized = parsed.maximize();
        if (maximized.script === 'Hant') {
            return maximized.region === 'HK' || maximized.region === 'MO' ? 'zh-HK' : 'zh-TW';
        }
        return 'zh-CN';
    }

    if (parsed.region) {
        const regionalTag = `${language}-${parsed.region}`;
        if (isNumfmtLocaleTag(regionalTag)) {
            return regionalTag;
        }
    }

    if (language === 'no') {
        return 'nb';
    }

    return isNumfmtLocaleTag(language) ? language : 'en';
}

/**
 * Determines whether two patterns are equal, excluding differences in decimal places.
 * This function ignores the decimal part of the patterns and the positive color will be ignored but negative color will be considered.
 * more info can check the test case.
 */
export const isPatternEqualWithoutDecimal = (patternA: string, patternB: string): boolean => {
    if ((patternA && !patternB) || (!patternA && patternB)) {
        return false;
    }

    const getStringWithoutDecimal = (pattern: string): string => {
        const tokens = tokenize(pattern);
        let result = '';
        let isDecimalPart = false;
        let isColorBefore = false;

        for (const token of tokens) {
            if (token.type === tokenTypes.POINT) {
                isDecimalPart = true; // Start ignoring tokens after the decimal point
                continue;
            }
            // for the excel number

            // this if should be before the color token check
            if (isColorBefore && token.type === tokenTypes.MINUS) {
                // ignore the minus token in the decimal part after the color token
                continue;
            }

            if (token.type === tokenTypes.SKIP) {
                // Skip tokens that are not relevant to the string representation
                continue;
            }

            if (token.type === tokenTypes.COLOR) {
                isColorBefore = true; // If we are in the decimal part, we ignore the color tokens
                continue;
            } else {
                isColorBefore = false; // Reset after processing the color part
            }

            if (isDecimalPart && token.type === tokenTypes.ZERO) {
                // If we are in the decimal part, we ignore the number tokens
                continue;
            } else {
                isDecimalPart = false; // Reset after processing the decimal part
            }

            if (!isDecimalPart) {
                result += token.value || '';
            }
        }

        return result;
    };

    const normalizedA = getStringWithoutDecimal(patternA);
    const normalizedB = getStringWithoutDecimal(patternB);

    return normalizedA === normalizedB;
};

const ignoreCommonPatterns = new Set(['m d']);
const ignoreAMPMPatterns = new Set(['h:mm AM/PM', 'hh:mm AM/PM']);
/** Gets the first displayed currency symbol, including an explicit Excel currency token. */
export function getNumfmtCurrencySymbol(pattern: string): string | undefined {
    let afterDigits = false;
    for (const token of tokenize(pattern)) {
        if (token.type === tokenTypes.BREAK) {
            afterDigits = false;
        } else if (token.type === tokenTypes.ZERO || token.type === tokenTypes.HASH || token.type === tokenTypes.QMARK) {
            afterDigits = true;
        } else if (token.type === tokenTypes.LOCALE) {
            const symbol = token.value.split('-')[0];
            if (symbol) return symbol;
        } else if (token.type === tokenTypes.STRING || token.type === tokenTypes.ESCAPED || token.type === tokenTypes.CHAR) {
            const symbol = currencySymbolFromLiteral(token.value, afterDigits);
            if (symbol) return symbol;
        }
    }
}

export { currencySymbols } from './currency-symbols';

const CURRENCY_SYMBOL_PREFIX_REG = new RegExp(`^${reCurrencySymbols.source}+`);

/**
 * Get the numfmt parse value, and filter out the parse error.
 */
export const getNumfmtParseValueFilter = (value: string, options: ParseOptions = {}): ParseData | null => {
    const parseData = parseDate(value, options) ?? parseTime(value, options) ?? parseNumber(value, options);

    if (!parseData) return null;

    const { z } = parseData;

    if (z) {
        /**
         * '1 23' => 'm d' ----- error
         * '2/3' => 'm/d' ----- This is supported by Excel
         */
        if (ignoreCommonPatterns.has(z)) return null;

        /**
         * If the pattern is 'h:mm AM/PM' or 'hh:mm AM/PM', we need to check if the value ends with ' A', ' P', ' AM', or ' PM'.
         * '5A' => 'h:mm AM/PM' ----- error
         * '5 A' => 'h:mm AM/PM' ----- This is supported by Excel
         * '5:00 AM' => 'h:mm AM/PM' ----- correct
         */
        if (ignoreAMPMPatterns.has(z) && !/\s(A|AM|P|PM)$/i.test(value)) return null;

        /**
         * Verify by formatting back to string
         * '1000,' => '#,##0,' ----- error
         * '1000,1.00' => '#,##0.00' ----- error
         * '$1000' => '$#,##0' ----- true
         */
        if (z.includes('#,##0')) {
            if (/[.,]$/.test(value)) return null;

            // Accounting negatives wrap the number, e.g. "(1,000)" or "($1,000)",
            // so unwrap one surrounding pair before validating the grouping.
            const unwrapParens = (input: string) => {
                const trimmed = input.trim();
                return trimmed.startsWith('(') && trimmed.endsWith(')') ? trimmed.slice(1, -1).trim() : trimmed;
            };
            const normalized = unwrapParens(
                unwrapParens(value).replace(CURRENCY_SYMBOL_PREFIX_REG, '').trim()
            );

            if (normalized.includes(',')) {
                const validGrouping = /^-?\d{1,3}(,\d{3})*(\.\d+)?$/.test(normalized);
                if (!validGrouping) return null;
            }
        }
    }

    return parseData;
};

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

import type { DateSystem, INumfmtLocaleTag } from '@univerjs/core';
import { numfmt } from '@univerjs/core';
import type { ICompiledFormatSection, ITemporalEditToken } from './format-descriptor';
import type { IVisibleSpanBuffer } from './visible-spans';
import {
    DATE_ORDER_DMY,
    DATE_ORDER_MDY,
    FIELD_NUMERIC,
    FIELD_PADDED,
    FMT_DAY_SHIFT,
    FMT_HOUR_SHIFT,
    FMT_MINUTE_SHIFT,
    FMT_MONTH_SHIFT,
    FMT_SECOND_SHIFT,
    FMT_YEAR_SHIFT,
    getFormatField,
    getFormatFracDigits,
    getFormatMeridiemMode,
    MERIDIEM_NONE,
    MERIDIEM_PREFIX,
} from './format-descriptor';
import {
    ALL_VISIBLE_SPANS,
    EditFieldBits,
    editFieldBitsUtils,
    finalizeVisibleSpans,
    pushFieldBound,
    pushVisibleSpan,
    resetVisibleSpans,
} from './visible-spans';

const SECONDS_PER_DAY = 24 * 60 * 60;
const TIME_FIELD_BITS =
    EditFieldBits.Hour |
    EditFieldBits.Minute |
    EditFieldBits.Second |
    EditFieldBits.Fraction |
    EditFieldBits.Meridiem;

export interface ITemporalFormatContext {
    readonly locale: INumfmtLocaleTag;
    readonly dateSystem: DateSystem;
    readonly region: string;
    lastParsedDate?: { text: string; serial: number | undefined; includesTime: boolean };
}

// Synchronous scratch buffer storing up to 4 hidden prefix entries `[start, length, expandDigits]`:
// - synthetic leading '0' on unpadded m/d/h/s: `[tokenStart, 1, 2]`
// - hidden 2-digit century on `yy`: `[tokenStart, 2, 4]`
const MAX_HIDDEN_PREFIXES = 4;
const HIDDEN_PREFIX_BUFFER = new Int32Array(MAX_HIDDEN_PREFIXES * 3);

const TOK_LITERAL = 0;
const TOK_YEAR = 1;
const TOK_MONTH = 2;
const TOK_DAY = 3;
const TOK_HOUR = 4;
const TOK_MINUTE = 5;
const TOK_SECOND = 6;
const TOK_MERIDIEM = 7;

const CHAR_ZERO = 48;
const CHAR_NINE = 57;
const CHAR_SPACE = 32;
const CHAR_COLON = 58;

function isDigitCode(code: number): boolean {
    return code >= CHAR_ZERO && code <= CHAR_NINE;
}

function hasLeadingDigits(text: string, count: number): boolean {
    if (text.length < count) {
        return false;
    }
    for (let i = 0; i < count; i++) {
        if (!isDigitCode(text.charCodeAt(i))) {
            return false;
        }
    }
    return true;
}

function pushHiddenPrefix(count: number, start: number, length: number, expandDigits: number): number {
    if (count < MAX_HIDDEN_PREFIXES) {
        const base = count * 3;
        HIDDEN_PREFIX_BUFFER[base] = start;
        HIDDEN_PREFIX_BUFFER[base + 1] = length;
        HIDDEN_PREFIX_BUFFER[base + 2] = expandDigits;
        return count + 1;
    }
    return count;
}

function compileTemporalEditPlan(editPattern: string): readonly ITemporalEditToken[] {
    const { AMPM, DATETIME } = numfmt.tokenTypes;
    const rawTokens = numfmt.tokenize(editPattern);
    const plan: ITemporalEditToken[] = [];
    let prevWasHours = false;

    for (let i = 0; i < rawTokens.length; i++) {
        const token = rawTokens[i];
        if (token.type === AMPM) {
            plan.push({ kind: TOK_MERIDIEM });
            prevWasHours = false;
        } else if (token.type === DATETIME) {
            const first = String(token.value).toLowerCase()[0];
            if (first === 'y') {
                plan.push({ kind: TOK_YEAR });
                prevWasHours = false;
            } else if (first === 'd') {
                plan.push({ kind: TOK_DAY });
                prevWasHours = false;
            } else if (first === 'h') {
                plan.push({ kind: TOK_HOUR });
                prevWasHours = true;
            } else if (first === 'm') {
                plan.push({ kind: prevWasHours ? TOK_MINUTE : TOK_MONTH });
                prevWasHours = false;
            } else if (first === 's') {
                plan.push({ kind: TOK_SECOND });
                prevWasHours = false;
            } else {
                plan.push({ kind: TOK_LITERAL, literal: String(token.value) });
                prevWasHours = false;
            }
        } else {
            plan.push({ kind: TOK_LITERAL, literal: String(token.value) });
        }
    }
    return plan;
}

function getTemporalEditPlan(section: ICompiledFormatSection, editPattern: string): readonly ITemporalEditToken[] {
    if (section.editPlan === undefined) {
        section.editPlan = compileTemporalEditPlan(editPattern);
    }
    return section.editPlan;
}

function scanDigits(text: string, pos: number, maxLen: number): number {
    let end = pos;
    const limit = Math.min(text.length, pos + maxLen);
    while (end < limit && isDigitCode(text.charCodeAt(end))) {
        end++;
    }
    return end;
}

function scanNonSpaceColon(text: string, pos: number): number {
    let end = pos;
    while (end < text.length) {
        const code = text.charCodeAt(end);
        if (code === CHAR_SPACE || code === CHAR_COLON) {
            break;
        }
        end++;
    }
    return end;
}

function getTemporalDisplayPattern(editPattern: string, fracDigits: number): string {
    if (fracDigits <= 0) {
        return editPattern;
    }
    const suffix = fracDigits === 1 ? 'ss.0' : fracDigits === 2 ? 'ss.00' : 'ss.000';
    return editPattern.replace(/ss/i, suffix);
}

/**
 * Format a temporal serial into its canonical editable string at the section's displayed
 * fractional-second precision (so hidden millisecond digits never enter the editable string).
 */
export function formatTemporalEditText(
    serial: number,
    kind: 'date' | 'time' | 'datetime',
    editPattern: string,
    section: ICompiledFormatSection,
    context: ITemporalFormatContext
): string {
    if (kind === 'date') {
        const day = Math.floor(serial);
        if (section.lastDaySerial !== day || section.lastDayText === undefined) {
            section.lastDaySerial = day;
            section.lastDayText = numfmt.format(editPattern, day, context);
        }
        return section.lastDayText;
    }

    const fracDigits = getFormatFracDigits(section.flags);
    if (fracDigits === 0) {
        return numfmt.format(editPattern, serial, context);
    }

    if (section.displayPattern === undefined) {
        section.displayPattern = getTemporalDisplayPattern(editPattern, fracDigits);
    }
    return numfmt.format(section.displayPattern, serial, context);
}

/**
 * Populate `spanBuffer` with exact character offsets of visible fields in `text` without
 * allocating a RegExp or `IEditSegment[]` array.
 * Returns the number of hidden prefixes recorded in `HIDDEN_PREFIX_BUFFER`.
 */
// eslint-disable-next-line max-lines-per-function, complexity
export function populateTemporalVisibleSpans(
    text: string,
    editPattern: string,
    section: ICompiledFormatSection,
    decimal: string,
    spanBuffer: IVisibleSpanBuffer
): number {
    resetVisibleSpans(spanBuffer);
    const flags = section.flags;
    const yearMode = getFormatField(flags, FMT_YEAR_SHIFT);
    const monthMode = getFormatField(flags, FMT_MONTH_SHIFT);
    const dayMode = getFormatField(flags, FMT_DAY_SHIFT);
    const hourMode = getFormatField(flags, FMT_HOUR_SHIFT);
    const minuteMode = getFormatField(flags, FMT_MINUTE_SHIFT);
    const secondMode = getFormatField(flags, FMT_SECOND_SHIFT);
    const fracDigits = getFormatFracDigits(flags);
    const meridiemVisible = getFormatMeridiemMode(flags) !== MERIDIEM_NONE;

    const plan = getTemporalEditPlan(section, editPattern);

    let pos = 0;
    let prevVisible = false;
    let prevWasMeridiem = false;
    let pendingSepStart = -1;
    let pendingSepEnd = -1;
    let pendingSepIsSpace = false;
    let hiddenPrefixCount = 0;

    for (let i = 0; i < plan.length; i++) {
        const token = plan[i];
        const tokenStart = pos;
        let tokenEnd = pos;
        let visibleStart = pos;
        let visibleEnd = pos;
        let isField = false;
        let isMeridiem = false;

        if (token.kind === TOK_LITERAL) {
            const literal = token.literal!;
            if (!text.startsWith(literal, pos)) {
                spanBuffer.count = ALL_VISIBLE_SPANS;
                return 0;
            }
            tokenEnd = pos + literal.length;
            if (pendingSepStart < 0) {
                pendingSepStart = tokenStart;
                pendingSepIsSpace = literal === ' ';
            } else {
                pendingSepIsSpace = false;
            }
            pendingSepEnd = tokenEnd;
            pos = tokenEnd;
            continue;
        }

        isField = true;
        if (token.kind === TOK_MERIDIEM) {
            isMeridiem = true;
            tokenEnd = scanNonSpaceColon(text, pos);
            visibleStart = tokenStart;
            visibleEnd = meridiemVisible ? tokenEnd : tokenStart;
            pushFieldBound(spanBuffer, tokenStart, tokenEnd, EditFieldBits.Meridiem);
        } else if (token.kind === TOK_YEAR) {
            tokenEnd = scanDigits(text, pos, 4);
            pushFieldBound(spanBuffer, tokenStart, tokenEnd, EditFieldBits.Year);
            if (yearMode === FIELD_PADDED) {
                visibleStart = tokenStart;
                visibleEnd = tokenEnd;
            } else if (yearMode === FIELD_NUMERIC && tokenEnd - tokenStart >= 2) {
                // Two-digit `yy`: expose only the trailing 2 year digits, hiding the century.
                visibleStart = tokenEnd - 2;
                visibleEnd = tokenEnd;
                if (tokenEnd - tokenStart === 4) {
                    hiddenPrefixCount = pushHiddenPrefix(hiddenPrefixCount, tokenStart, 2, 4);
                }
            }
        } else if (token.kind === TOK_DAY) {
            tokenEnd = scanDigits(text, pos, 2);
            pushFieldBound(spanBuffer, tokenStart, tokenEnd, EditFieldBits.Day);
            if (dayMode === FIELD_PADDED) {
                visibleStart = tokenStart;
                visibleEnd = tokenEnd;
            } else if (dayMode === FIELD_NUMERIC) {
                if (tokenEnd - tokenStart === 2 && text.charCodeAt(tokenStart) === CHAR_ZERO) {
                    hiddenPrefixCount = pushHiddenPrefix(hiddenPrefixCount, tokenStart, 1, 2);
                    visibleStart = tokenStart + 1;
                } else {
                    visibleStart = tokenStart;
                }
                visibleEnd = tokenEnd;
            }
        } else if (token.kind === TOK_HOUR) {
            tokenEnd = scanDigits(text, pos, 2);
            pushFieldBound(spanBuffer, tokenStart, tokenEnd, EditFieldBits.Hour);
            if (hourMode === FIELD_PADDED) {
                visibleStart = tokenStart;
                visibleEnd = tokenEnd;
            } else if (hourMode === FIELD_NUMERIC) {
                if (tokenEnd - tokenStart === 2 && text.charCodeAt(tokenStart) === CHAR_ZERO) {
                    hiddenPrefixCount = pushHiddenPrefix(hiddenPrefixCount, tokenStart, 1, 2);
                    visibleStart = tokenStart + 1;
                } else {
                    visibleStart = tokenStart;
                }
                visibleEnd = tokenEnd;
            }
        } else if (token.kind === TOK_MONTH || token.kind === TOK_MINUTE) {
            tokenEnd = scanDigits(text, pos, 2);
            const isMinute = token.kind === TOK_MINUTE;
            const mode = isMinute ? minuteMode : monthMode;
            pushFieldBound(spanBuffer, tokenStart, tokenEnd, isMinute ? EditFieldBits.Minute : EditFieldBits.Month);
            if (mode === FIELD_PADDED) {
                visibleStart = tokenStart;
                visibleEnd = tokenEnd;
            } else if (mode === FIELD_NUMERIC) {
                if (tokenEnd - tokenStart === 2 && text.charCodeAt(tokenStart) === CHAR_ZERO) {
                    hiddenPrefixCount = pushHiddenPrefix(hiddenPrefixCount, tokenStart, 1, 2);
                    visibleStart = tokenStart + 1;
                } else {
                    visibleStart = tokenStart;
                }
                visibleEnd = tokenEnd;
            }
        } else if (token.kind === TOK_SECOND) {
            const intEnd = scanDigits(text, pos, 2);
            tokenEnd = intEnd;
            pushFieldBound(spanBuffer, tokenStart, intEnd, EditFieldBits.Second);
            if (fracDigits > 0 && text.startsWith(decimal, intEnd)) {
                const fracStart = intEnd + decimal.length;
                tokenEnd = scanDigits(text, fracStart, fracDigits);
                pushFieldBound(spanBuffer, fracStart, tokenEnd, EditFieldBits.Fraction);
            }
            if (secondMode === FIELD_PADDED) {
                visibleStart = tokenStart;
                visibleEnd = tokenEnd;
            } else if (secondMode === FIELD_NUMERIC) {
                if (intEnd - tokenStart === 2 && text.charCodeAt(tokenStart) === CHAR_ZERO) {
                    hiddenPrefixCount = pushHiddenPrefix(hiddenPrefixCount, tokenStart, 1, 2);
                    visibleStart = tokenStart + 1;
                } else {
                    visibleStart = tokenStart;
                }
                visibleEnd = tokenEnd;
            } else if (fracDigits > 0 && intEnd < tokenEnd) {
                visibleStart = intEnd;
                visibleEnd = tokenEnd;
            }
        }

        if (!isField || tokenEnd === tokenStart) {
            spanBuffer.count = ALL_VISIBLE_SPANS;
            return 0;
        }

        const currentVisible = visibleEnd > visibleStart;
        if (pendingSepStart >= 0) {
            const sepVisible =
                (prevVisible && currentVisible && visibleStart === tokenStart) ||
                (pendingSepIsSpace && ((prevWasMeridiem && prevVisible) || (isMeridiem && currentVisible)));
            if (sepVisible) {
                pushVisibleSpan(spanBuffer, pendingSepStart, pendingSepEnd);
            }
            pendingSepStart = -1;
            pendingSepEnd = -1;
            pendingSepIsSpace = false;
        }

        if (currentVisible) {
            pushVisibleSpan(spanBuffer, visibleStart, visibleEnd);
        }

        prevVisible = currentVisible;
        prevWasMeridiem = isMeridiem;
        pos = tokenEnd;
    }

    if (pos !== text.length) {
        spanBuffer.count = ALL_VISIBLE_SPANS;
        return 0;
    }

    finalizeVisibleSpans(spanBuffer, text.length);
    return hiddenPrefixCount;
}

/**
 * After replacing visible spans in a temporal string that had hidden prefixes
 * (synthetic leading `'0'` on unpadded `m`/`d`/`h`/`s`, or hidden 2-digit century on `yy`),
 * strip a hidden prefix when its visible span expanded cleanly (`'9' -> '15'` drops `'0'`,
 * `'24' -> '2025'` drops `'20'`).
 */
export function stripExpandedHiddenPrefixes(
    originalText: string,
    replacedText: string,
    hiddenPrefixCount: number,
    spanBuffer: IVisibleSpanBuffer,
    replaceString: string,
    expression: RegExp
): string {
    if (hiddenPrefixCount === 0 || spanBuffer.count <= 0) {
        return replacedText;
    }

    let cursor = 0;
    let out = '';
    const offsets = spanBuffer.offsets;
    const count = spanBuffer.count;

    for (let i = 0; i < count; i++) {
        const start = offsets[i * 2];
        const end = offsets[i * 2 + 1];
        const segment = originalText.slice(start, end);
        const nextSegment = segment.replace(expression, () => replaceString);

        let hiddenEnd = start;
        if (nextSegment !== segment) {
            for (let p = 0; p < hiddenPrefixCount; p++) {
                const base = p * 3;
                const prefixStart = HIDDEN_PREFIX_BUFFER[base];
                const prefixLen = HIDDEN_PREFIX_BUFFER[base + 1];
                const expandDigits = HIDDEN_PREFIX_BUFFER[base + 2];
                const matchedExpand = expandDigits === 4
                    ? hasLeadingDigits(nextSegment, 4) && (nextSegment.length === 4 || !isDigitCode(nextSegment.charCodeAt(4)))
                    : hasLeadingDigits(nextSegment, expandDigits);
                if (prefixStart + prefixLen === start && matchedExpand) {
                    hiddenEnd = prefixStart;
                    break;
                }
            }
        }

        if (hiddenEnd > cursor) {
            out += originalText.slice(cursor, hiddenEnd);
        }
        out += nextSegment;
        cursor = end;
    }

    if (cursor < originalText.length) {
        out += originalText.slice(cursor);
    }
    return out;
}

function normalizeCalendarOrder(text: string, dateOrder: number, locale: INumfmtLocaleTag): string {
    if (dateOrder === 0) {
        // YMD edit pattern (`yyyy/mm/dd` or `yyyy-mm-dd`): 4-digit years parse unambiguously,
        // but a 2-digit year edit (`25/07/09`) would otherwise be misread as DMY (`2009-07-25`)
        // or MDY (invalid month). Reorder to the locale's expected MDY/DMY with trailing 2-digit
        // year so `numfmt.parseDate` preserves day/month and owns the century pivot rule.
        const ymd2 = /^(\d{2})([-/.])(\d{1,2})\2(\d{1,2})(?=\s|$)/.exec(text);
        if (!ymd2) {
            return text;
        }
        const [, year, sep, month, day] = ymd2;
        const tail = text.slice(ymd2[0].length);
        const preferMDY = Boolean(numfmt.getLocale(locale)?.preferMDY);
        return preferMDY
            ? `${month}${sep}${day}${sep}${year}${tail}`
            : `${day}${sep}${month}${sep}${year}${tail}`;
    }
    const match = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{2}|\d{4})(?=\s|$)/.exec(text);
    if (!match) {
        return text;
    }
    const [, first, sep, second, rawYear] = match;
    const tail = text.slice(match[0].length);
    if (rawYear.length === 4) {
        const [month, day] = dateOrder === DATE_ORDER_DMY ? [second, first] : [first, second];
        return `${rawYear}${sep}${month}${sep}${day}${tail}`;
    }

    // For 2-digit years, delegate the century pivot rule to `numfmt.parseDate` by only
    // aligning day/month order with the locale's `preferMDY` expectation.
    const preferMDY = Boolean(numfmt.getLocale(locale)?.preferMDY);
    const needsSwap =
        (dateOrder === DATE_ORDER_DMY && preferMDY) ||
        (dateOrder === DATE_ORDER_MDY && !preferMDY);
    if (!needsSwap) {
        return text;
    }
    return `${second}${sep}${first}${sep}${rawYear}${tail}`;
}

function normalizePrefixMeridiem(text: string, flags: number): string {
    if (getFormatMeridiemMode(flags) !== MERIDIEM_PREFIX) {
        return text;
    }
    return text.replace(/(^| )([^: ]+) (\d{1,2}:\d{1,2}(?::\d{1,2})?(?:\.\d+)?)$/, '$1$3 $2');
}

export function normalizeTemporalInput(
    text: string,
    dateOrder: number,
    flags: number,
    decimal: string,
    locale: INumfmtLocaleTag
): string {
    const ordered = normalizeCalendarOrder(text, dateOrder, locale);
    const colon = ordered.indexOf(':');
    const normalizedDecimal = colon < 0 || decimal === '.'
        ? ordered
        : ordered.slice(0, colon) + ordered.slice(colon).replace(decimal, '.');
    return normalizePrefixMeridiem(normalizedDecimal, flags);
}

/**
 * Restore unedited sub-unit fractional seconds after replacing displayed temporal/duration fields.
 *
 * Driven directly by `touchedFields` and the exact `displayedOriginalSeconds` parsed from the
 * formatter-produced `edit.text` (zero mirrored `numfmt` rounding thresholds):
 * - If `FRACTION` was touched (e.g. `.1 -> .5`, `12.1 -> 13.1`, or whole-cell `01:00:12.1 -> 02:00:13.1`),
 *   drop the old hidden tail and commit the parsed value directly (Option A).
 * - For Formulas-mode exact duration text (`hasExactOriginalText === true`), preserve only the
 *   sub-millisecond residual when neither seconds nor fraction were touched.
 * - For Values/display-rounded text, preserve the exact float delta (`origAbsSec - origDispAbsSec`),
 *   dropping negative carry when `fracDigits === 0` and the rounded-up second itself was edited.
 */
// eslint-disable-next-line complexity -- unified subsecond delta restoration for both temporal and duration values.
export function restoreHiddenSubseconds(
    parsedTotalSeconds: number,
    originalTotalSeconds: number,
    displayedOriginalSeconds: number,
    fracDigits: number,
    touchedFields: number | undefined,
    hasExplicitFraction: boolean,
    hasExactOriginalText: boolean,
    maxSeconds?: number
): number {
    if (touchedFields !== undefined && editFieldBitsUtils.has(touchedFields, EditFieldBits.Fraction)) {
        return parsedTotalSeconds;
    }

    const sign = parsedTotalSeconds < 0 ? -1 : 1;
    const origSign = originalTotalSeconds < 0 ? -1 : 1;
    if (sign !== origSign) {
        return parsedTotalSeconds;
    }

    const origAbsSec = Math.abs(originalTotalSeconds);
    const parsedAbsSec = Math.abs(parsedTotalSeconds);
    let origDispAbsSec = Math.abs(displayedOriginalSeconds);
    if (
        maxSeconds !== undefined &&
        origAbsSec >= maxSeconds - 1 &&
        (origDispAbsSec === 0 || origDispAbsSec === maxSeconds / 2)
    ) {
        // Clock times rounded across midnight wrap to 00:00:00 (24h) or 12:00:00 PM (12h, hour=24 >= 12).
        origDispAbsSec = maxSeconds;
    }

    const subsecDelta = origAbsSec - origDispAbsSec;
    if (Math.abs(subsecDelta) < 1e-9 || Math.abs(subsecDelta) >= 1) {
        return parsedTotalSeconds;
    }

    if (hasExactOriginalText) {
        const editedLowUnit = touchedFields !== undefined
            ? editFieldBitsUtils.hasAny(touchedFields, EditFieldBits.Second | EditFieldBits.Fraction)
            : Math.abs((parsedAbsSec % 1) - (origDispAbsSec % 1)) > 1e-6;
        if (editedLowUnit) {
            return parsedTotalSeconds;
        }
    } else if (fracDigits === 0) {
        const secondEdited = touchedFields !== undefined
            ? editFieldBitsUtils.has(touchedFields, EditFieldBits.Second)
            : (Math.round(parsedAbsSec) % 60) !== (Math.round(origDispAbsSec) % 60);
        if (hasExplicitFraction || (subsecDelta < 0 && secondEdited)) {
            return parsedTotalSeconds;
        }
    } else if (touchedFields === undefined && Math.abs((parsedAbsSec % 1) - (origDispAbsSec % 1)) > 1e-6) {
        return parsedTotalSeconds;
    }

    const adjusted = parsedAbsSec + subsecDelta;
    if (adjusted < 0 || (maxSeconds !== undefined && adjusted >= maxSeconds)) {
        return parsedTotalSeconds;
    }
    return sign * adjusted;
}

function hasTwoColons(text: string): boolean {
    const first = text.indexOf(':');
    return first !== -1 && text.indexOf(':', first + 1) !== -1;
}

function parseDisplayedTemporalTime(
    originalEditText: string,
    kind: 'time' | 'datetime',
    dateOrder: number,
    flags: number,
    decimal: string,
    context: ITemporalFormatContext
): number | undefined {
    const normalized = normalizeTemporalInput(originalEditText, dateOrder, flags, decimal, context.locale);
    if (kind === 'time') {
        return numfmt.parseTime(normalized, context)?.v;
    }
    const spaceIdx = normalized.indexOf(' ');
    if (spaceIdx < 0) {
        return undefined;
    }
    return numfmt.parseTime(normalized.slice(spaceIdx + 1), context)?.v;
}

function restoreTemporalTimeSubseconds(
    parsedTime: number,
    originalTime: number,
    displayedOriginalTime: number,
    text: string,
    fracDigits: number,
    touchedFields: number | undefined
): number {
    if (!hasTwoColons(text)) {
        return parsedTime;
    }
    const hasExplicitFraction = fracDigits === 0 && /\.\d/.test(text);
    const restoredSeconds = restoreHiddenSubseconds(
        parsedTime * SECONDS_PER_DAY,
        originalTime * SECONDS_PER_DAY,
        displayedOriginalTime * SECONDS_PER_DAY,
        fracDigits,
        touchedFields,
        hasExplicitFraction,
        false,
        SECONDS_PER_DAY
    );
    return restoredSeconds / SECONDS_PER_DAY;
}

function combineDateTimeSerial(
    parsedDate: number,
    originalTime: number,
    normalizedText: string,
    dateOrder: number,
    flags: number,
    decimal: string,
    originalEditText: string,
    context: ITemporalFormatContext,
    touchedFields?: number
): number {
    const parsedDay = Math.floor(parsedDate);
    const parsedTime = parsedDate - parsedDay;
    if (touchedFields !== undefined && !editFieldBitsUtils.hasAny(touchedFields, TIME_FIELD_BITS)) {
        return parsedDay + originalTime;
    }

    const displayedOriginalTime = parseDisplayedTemporalTime(originalEditText, 'datetime', dateOrder, flags, decimal, context);
    if (
        touchedFields === undefined &&
        displayedOriginalTime !== undefined &&
        Math.abs(parsedTime - displayedOriginalTime) < 1e-9
    ) {
        return parsedDay + originalTime;
    }

    const adjustedTime = restoreTemporalTimeSubseconds(
        parsedTime,
        originalTime,
        displayedOriginalTime ?? parsedTime,
        normalizedText,
        getFormatFracDigits(flags),
        touchedFields
    );
    return parsedDay + adjustedTime;
}

export function parseTemporalReplacement(
    normalizedText: string,
    serial: number,
    kind: 'date' | 'time' | 'datetime',
    dateOrder: number,
    flags: number,
    decimal: string,
    originalEditText: string,
    context: ITemporalFormatContext,
    touchedFields?: number
): number | undefined {
    const originalDay = Math.floor(serial);
    const originalTime = serial - originalDay;

    if (kind === 'time') {
        const time = numfmt.parseTime(normalizedText, context)?.v;
        if (time === undefined) {
            return undefined;
        }
        const displayedOriginalTime = parseDisplayedTemporalTime(originalEditText, 'time', dateOrder, flags, decimal, context);
        // Keep integer serialDay intact so Excel's fictitious 1900-02-29 (serial 60) is never normalized.
        const adjustedTime = restoreTemporalTimeSubseconds(
            time,
            originalTime,
            displayedOriginalTime ?? time,
            normalizedText,
            getFormatFracDigits(flags),
            touchedFields
        );
        return originalDay + adjustedTime;
    }

    if (context.lastParsedDate?.text !== normalizedText) {
        const parsed = numfmt.parseDate(normalizedText, context);
        const includesTime = !!parsed?.z && numfmt.getFormatInfo(parsed.z).type === 'datetime';
        context.lastParsedDate = {
            text: normalizedText,
            serial: parsed?.v,
            includesTime,
        };
    }

    const { serial: parsedDate, includesTime } = context.lastParsedDate;
    if (parsedDate === undefined) {
        return undefined;
    }

    if (kind === 'date' && !includesTime) {
        return parsedDate + originalTime;
    }
    if (kind === 'datetime' && includesTime) {
        return combineDateTimeSerial(
            parsedDate,
            originalTime,
            normalizedText,
            dateOrder,
            flags,
            decimal,
            originalEditText,
            context,
            touchedFields
        );
    }
    return parsedDate;
}

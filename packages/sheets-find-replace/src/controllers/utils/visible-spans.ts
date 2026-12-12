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

// Sentinel spanCount meaning the entire string is visible (fast-path, no span masking).
export const ALL_VISIBLE_SPANS = -1;

// Semantic field bitmasks recorded alongside visible spans so replacement knows which
// components were touched without reverse-engineering post-parse numeric diffs.
export enum EditFieldBits {
    None = 0x00,
    Year = 0x01,
    Month = 0x02,
    Day = 0x04,
    Hour = 0x08,
    Minute = 0x10,
    Second = 0x20,
    Fraction = 0x40,
    Meridiem = 0x80,
}

export const editFieldBitsUtils = {
    has(mask: number, field: EditFieldBits): boolean {
        return (mask & field) === field;
    },
    hasAny(mask: number, fields: number): boolean {
        return (mask & fields) !== 0;
    },
    add(mask: number, field: number): number {
        return mask | field;
    },
    remove(mask: number, field: number): number {
        return mask & ~field;
    },
};

// Maximum pairs of [start, end) visible intervals and field bounds for a single formatted cell.
const MAX_VISIBLE_SPAN_PAIRS = 8;
const MAX_FIELD_BOUNDS = 8;

/**
 * Reusable synchronous scratch buffer for visible [start, end) character offsets and
 * semantic field boundaries `[start, end, fieldBit]`.
 * Consumers must read it synchronously before evaluating the next cell.
 */
export interface IVisibleSpanBuffer {
    readonly offsets: Int32Array;
    count: number;
    readonly fieldBounds: Int32Array;
    fieldCount: number;
}

export interface ISpanReplaceResult {
    readonly text: string;
    readonly touchedFields: number;
}

export function createVisibleSpanBuffer(): IVisibleSpanBuffer {
    return {
        offsets: new Int32Array(MAX_VISIBLE_SPAN_PAIRS * 2),
        count: 0,
        fieldBounds: new Int32Array(MAX_FIELD_BOUNDS * 3),
        fieldCount: 0,
    };
}

export function resetVisibleSpans(buffer: IVisibleSpanBuffer): void {
    buffer.count = 0;
    buffer.fieldCount = 0;
}

export function pushFieldBound(buffer: IVisibleSpanBuffer, start: number, end: number, fieldBit: EditFieldBits): void {
    if (end <= start || fieldBit === EditFieldBits.None) {
        return;
    }
    const index = buffer.fieldCount;
    if (index < MAX_FIELD_BOUNDS) {
        const base = index * 3;
        buffer.fieldBounds[base] = start;
        buffer.fieldBounds[base + 1] = end;
        buffer.fieldBounds[base + 2] = fieldBit;
        buffer.fieldCount = index + 1;
    }
}

function collectTouchedFields(buffer: IVisibleSpanBuffer, matchStart: number, matchEnd: number): number {
    const count = buffer.fieldCount;
    if (count === 0 || matchEnd <= matchStart) {
        return EditFieldBits.None;
    }
    const bounds = buffer.fieldBounds;
    let mask: number = EditFieldBits.None;
    for (let i = 0; i < count; i++) {
        const base = i * 3;
        if (matchStart < bounds[base + 1] && matchEnd > bounds[base]) {
            mask = editFieldBitsUtils.add(mask, bounds[base + 2]);
        }
    }
    return mask;
}

export function pushVisibleSpan(buffer: IVisibleSpanBuffer, start: number, end: number): void {
    if (end <= start) {
        return;
    }
    const count = buffer.count;
    if (count > 0 && buffer.offsets[(count - 1) * 2 + 1] === start) {
        // Merge contiguous visible intervals in place.
        buffer.offsets[(count - 1) * 2 + 1] = end;
        return;
    }
    if (count < MAX_VISIBLE_SPAN_PAIRS) {
        buffer.offsets[count * 2] = start;
        buffer.offsets[count * 2 + 1] = end;
        buffer.count = count + 1;
    }
}

export function finalizeVisibleSpans(buffer: IVisibleSpanBuffer, textLength: number): number {
    if (buffer.count === 1 && buffer.offsets[0] === 0 && buffer.offsets[1] === textLength) {
        buffer.count = ALL_VISIBLE_SPANS;
    }
    return buffer.count;
}

/**
 * Zero-slice substring check across visible spans.
 * When `hasAlpha` is false, pure numeric/punctuation text skips `.toLowerCase()` allocation.
 */
export function matchVisibleSpans(
    text: string,
    needle: string,
    caseSensitive: boolean,
    matchesWholeCell: boolean,
    hasAlpha: boolean,
    buffer: IVisibleSpanBuffer
): boolean {
    if (!text || !needle) {
        return false;
    }

    const searchNeedle = caseSensitive ? needle : needle.toLowerCase();
    const haystack = caseSensitive || !hasAlpha ? text : text.toLowerCase();

    if (matchesWholeCell || buffer.count === ALL_VISIBLE_SPANS) {
        return matchesWholeCell ? haystack === searchNeedle : haystack.includes(searchNeedle);
    }

    const needleLen = searchNeedle.length;
    const count = buffer.count;
    const offsets = buffer.offsets;
    for (let i = 0; i < count; i++) {
        const start = offsets[i * 2];
        const end = offsets[i * 2 + 1];
        if (end - start < needleLen) {
            continue;
        }
        const idx = haystack.indexOf(searchNeedle, start);
        if (idx !== -1 && idx + needleLen <= end) {
            return true;
        }
    }
    return false;
}

function replaceLiteralSpanFast(
    text: string,
    haystack: string,
    searchNeedle: string,
    replaceString: string,
    start: number,
    end: number,
    firstIdx: number,
    buffer: IVisibleSpanBuffer,
    result: { text: string; touchedFields: number }
): void {
    const needleLen = searchNeedle.length;
    let cursor = start;
    let idx = firstIdx;
    let out = '';
    let touchedFields = result.touchedFields;

    while (idx !== -1 && idx + needleLen <= end) {
        if (idx > cursor) {
            out += text.slice(cursor, idx);
        }
        out += replaceString;
        touchedFields = editFieldBitsUtils.add(touchedFields, collectTouchedFields(buffer, idx, idx + needleLen));
        cursor = idx + needleLen;
        idx = haystack.indexOf(searchNeedle, cursor);
    }

    if (cursor < end) {
        out += text.slice(cursor, end);
    }
    result.text += out;
    result.touchedFields = touchedFields;
}

function replaceRegexSegment(
    text: string,
    start: number,
    end: number,
    replaceString: string,
    expression: RegExp,
    buffer: IVisibleSpanBuffer,
    result: { text: string; touchedFields: number }
): void {
    const segment = start === 0 && end === text.length ? text : text.slice(start, end);
    result.text += segment.replace(expression, (match, offset: number) => {
        result.touchedFields = editFieldBitsUtils.add(
            result.touchedFields,
            collectTouchedFields(buffer, start + offset, start + offset + match.length)
        );
        return replaceString;
    });
}

/**
 * Replace literal occurrences only inside visible spans, preserving hidden characters untouched,
 * and return the updated string together with the bitmask of semantic fields touched by matches.
 * Uses a fast `indexOf` literal loop whenever case folding preserves character length (all numeric,
 * temporal, duration, and ASCII inputs) and falls back to `expression` for length-changing Unicode folding.
 */
// eslint-disable-next-line complexity -- cohesive literal replacement across whole-cell, full-string, and multi-span modes.
export function replaceVisibleSpans(
    text: string,
    needle: string,
    replaceString: string,
    expression: RegExp,
    caseSensitive: boolean,
    matchesWholeCell: boolean,
    hasAlpha: boolean,
    buffer: IVisibleSpanBuffer
): ISpanReplaceResult | null {
    if (!text || !needle) {
        return null;
    }

    const searchNeedle = caseSensitive ? needle : needle.toLowerCase();
    const haystack = caseSensitive || !hasAlpha ? text : text.toLowerCase();

    if (matchesWholeCell) {
        if (haystack !== searchNeedle || replaceString === text) {
            return null;
        }
        return { text: replaceString, touchedFields: collectTouchedFields(buffer, 0, text.length) };
    }

    const canUseFastLiteral = haystack.length === text.length && searchNeedle.length === needle.length;
    const acc = { text: '', touchedFields: EditFieldBits.None as number };

    if (buffer.count === ALL_VISIBLE_SPANS) {
        const firstIdx = haystack.indexOf(searchNeedle);
        if (firstIdx === -1) {
            return null;
        }
        if (canUseFastLiteral) {
            replaceLiteralSpanFast(text, haystack, searchNeedle, replaceString, 0, text.length, firstIdx, buffer, acc);
        } else {
            replaceRegexSegment(text, 0, text.length, replaceString, expression, buffer, acc);
        }
        return acc.text === text ? null : acc;
    }

    const needleLen = searchNeedle.length;
    const count = buffer.count;
    const offsets = buffer.offsets;
    let cursor = 0;
    let matched = false;

    for (let i = 0; i < count; i++) {
        const start = offsets[i * 2];
        const end = offsets[i * 2 + 1];
        if (end - start < needleLen) {
            continue;
        }
        const idx = haystack.indexOf(searchNeedle, start);
        if (idx === -1 || idx + needleLen > end) {
            continue;
        }
        matched = true;
        if (start > cursor) {
            acc.text += text.slice(cursor, start);
        }
        if (canUseFastLiteral) {
            replaceLiteralSpanFast(text, haystack, searchNeedle, replaceString, start, end, idx, buffer, acc);
        } else {
            replaceRegexSegment(text, start, end, replaceString, expression, buffer, acc);
        }
        cursor = end;
    }

    if (!matched) {
        return null;
    }
    if (cursor < text.length) {
        acc.text += text.slice(cursor);
    }
    return acc.text === text ? null : acc;
}

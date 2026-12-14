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

/**
 * Reusable synchronous scratch buffer for visible [start, end) character offsets and
 * semantic field boundaries `[start, end, fieldBit]`.
 * Consumers must read it synchronously before evaluating the next cell.
 */
export interface IVisibleSpanBuffer {
    readonly offsets: number[];
    count: number;
    readonly fieldBounds: number[];
    fieldCount: number;
}

export interface ISpanReplaceResult {
    readonly text: string;
    readonly touchedFields: number;
    readonly widthChanges?: Map<EditFieldBits, number>;
}

export function createVisibleSpanBuffer(): IVisibleSpanBuffer {
    return {
        offsets: [],
        count: 0,
        fieldBounds: [],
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
    const base = index * 3;
    buffer.fieldBounds[base] = start;
    buffer.fieldBounds[base + 1] = end;
    buffer.fieldBounds[base + 2] = fieldBit;
    buffer.fieldCount = index + 1;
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
            mask |= bounds[base + 2];
        }
    }
    return mask;
}

export function pushVisibleSpan(buffer: IVisibleSpanBuffer, start: number, end: number, contiguous = true): void {
    if (end <= start) {
        return;
    }
    const count = buffer.count;
    if (contiguous && count > 0 && buffer.offsets[(count - 1) * 2 + 1] === start) {
        // Merge contiguous visible intervals in place.
        buffer.offsets[(count - 1) * 2 + 1] = end;
        return;
    }
    buffer.offsets[count * 2] = start;
    buffer.offsets[count * 2 + 1] = end;
    buffer.count = count + 1;
}

export function finalizeVisibleSpans(buffer: IVisibleSpanBuffer, textLength: number): number {
    if (buffer.count === 1 && buffer.offsets[0] === 0 && buffer.offsets[1] === textLength) {
        buffer.count = ALL_VISIBLE_SPANS;
    }
    return buffer.count;
}

/** Search and replace use the same escaped literal and the same source offsets. */
export function matchVisibleSpans(
    text: string,
    expression: RegExp,
    buffer: IVisibleSpanBuffer
): boolean {
    if (buffer.count === ALL_VISIBLE_SPANS) {
        expression.lastIndex = 0;
        return expression.test(text);
    }
    for (let i = 0; i < buffer.count; i++) {
        expression.lastIndex = buffer.offsets[i * 2];
        if (expression.test(text) && expression.lastIndex <= buffer.offsets[i * 2 + 1]) return true;
    }
    return false;
}

/** Keep hidden characters and record the original fields touched by each literal match. */
export function replaceVisibleSpans(
    text: string,
    replaceString: string,
    expression: RegExp,
    buffer: IVisibleSpanBuffer
): ISpanReplaceResult | null {
    let touchedFields = EditFieldBits.None;
    let widthChanges: Map<EditFieldBits, number> | undefined;
    let output = '';
    let cursor = 0;
    const all = buffer.count === ALL_VISIBLE_SPANS;
    const count = all ? 1 : buffer.count;
    for (let i = 0; i < count; i++) {
        const start = all ? 0 : buffer.offsets[i * 2];
        const end = all ? text.length : buffer.offsets[i * 2 + 1];
        output += text.slice(cursor, start);
        output += text.slice(start, end).replace(expression, (match, offset: number) => {
            const fields = collectTouchedFields(buffer, start + offset, start + offset + match.length);
            touchedFields |= fields;
            if (fields && match.length !== replaceString.length) {
                widthChanges ??= new Map();
                widthChanges.set(fields, (widthChanges.get(fields) ?? 0) + replaceString.length - match.length);
            }
            return replaceString;
        });
        cursor = end;
    }
    output += text.slice(cursor);
    return output === text ? null : { text: output, touchedFields, widthChanges };
}

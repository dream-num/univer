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
import type { ISpanReplaceResult, IVisibleSpanBuffer } from './visible-spans';
import {
    ALL_VISIBLE_SPANS,
    EditFieldBits,
    finalizeVisibleSpans,
    pushFieldBound,
    pushVisibleSpan,
    resetVisibleSpans,
} from './visible-spans';

export const SECONDS_PER_DAY = 24 * 60 * 60;
export const SECOND_TOLERANCE = 1e-6;
const SERIAL_DAY_TOLERANCE = 1e-9;
const SUBSECOND_NOISE = 1e-9;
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

interface ITemporalField {
    readonly field: EditFieldBits;
    readonly start: number;
    readonly end: number;
    readonly value: string;
}

export interface ITemporalProjection {
    readonly kind: 'date' | 'time' | 'datetime';
    readonly editText: string;
    readonly fractionalSecondDigits: number;
    readonly prefixMeridiem: boolean;
    readonly text: string;
    readonly fields: ITemporalField[];
    readonly canonical: ITemporalField[];
}

function fieldEnd(text: string, start: number, field: EditFieldBits): number {
    let end = start;
    if (field === EditFieldBits.Meridiem) {
        while (end < text.length && text[end] !== ' ') {
            end++;
        }
    } else {
        while (end < text.length && text[end] >= '0' && text[end] <= '9') {
            end++;
        }
    }
    return end;
}

const editableFields: Partial<Record<ReturnType<typeof numfmt.formatToParts>[number]['type'], EditFieldBits>> = {
    year: EditFieldBits.Year,
    month: EditFieldBits.Month,
    day: EditFieldBits.Day,
    hour: EditFieldBits.Hour,
    minute: EditFieldBits.Minute,
    second: EditFieldBits.Second,
    fractionalSecond: EditFieldBits.Fraction,
    dayPeriod: EditFieldBits.Meridiem,
};

function readTemporalFields(parts: ReturnType<typeof numfmt.formatToParts>) {
    let text = '';
    const fields: ITemporalField[] = [];
    for (const { type, value } of parts) {
        const start = text.length;
        text += value;
        const field = editableFields[type];
        if (field) fields.push({ field, start, end: text.length, value });
    }
    return { text, fields };
}

/** Match rendered fields to complete edit fields by role, never by coincident digits. */
export function prepareTemporalProjection(
    serial: number,
    pattern: string,
    editPattern: string,
    format: NonNullable<ReturnType<typeof numfmt.getValueFormatInfo>>,
    context: ITemporalFormatContext,
    buffer: IVisibleSpanBuffer,
    findByFormula: boolean
): ITemporalProjection | null {
    const { fractionalSecondDigits, type } = format;
    if (type !== 'date' && type !== 'time' && type !== 'datetime') return null;
    const completePattern = fractionalSecondDigits
        ? editPattern.replace(/ss/i, `ss.${'0'.repeat(fractionalSecondDigits)}`)
        : editPattern;
    const edit = readTemporalFields(numfmt.formatToParts(completePattern, serial, context));
    if (!edit.fields.length) return null;
    const display = findByFormula || pattern === completePattern
        ? edit
        : readTemporalFields(numfmt.formatToParts(pattern, serial, context));

    resetVisibleSpans(buffer);
    let seen = EditFieldBits.None;
    let previousEnd = 0;
    for (const { field, start, end, value } of display.fields) {
        const source = edit.fields.find((entry) => entry.field === field);
        if (!source || (seen & field)) return null;
        // A different calendar or localized day period cannot safely be written
        // through an edit pattern that uses different values.
        const expected = field === EditFieldBits.Year && value.length === 2 ? source.value.slice(-2) : source.value;
        if (value !== expected && (field === EditFieldBits.Meridiem || Number(value) !== Number(expected))) return null;

        const gap = display.text.slice(previousEnd, start);
        const separator = seen && /^[-/:. ,]+$/.test(gap);
        pushVisibleSpan(buffer, separator ? previousEnd : start, end);
        pushFieldBound(buffer, start, end, field);
        previousEnd = end;
        seen |= field;
    }
    if (findByFormula) {
        buffer.count = ALL_VISIBLE_SPANS;
    } else {
        finalizeVisibleSpans(buffer, display.text.length);
    }
    return {
        ...display,
        kind: type,
        canonical: edit.fields,
        editText: edit.text,
        fractionalSecondDigits,
        prefixMeridiem: format.dayPeriod === 'prefix',
    };
}

/** Equal strings can still mean different fields (yyyy/dd/mm on July 7). */
function hasSameFieldOrder(fields: ITemporalField[], canonical: ITemporalField[]): boolean {
    return fields.length === canonical.length && fields.every(({ field, start, end }, i) =>
        field === canonical[i].field && start === canonical[i].start && end === canonical[i].end
    );
}

function readDisplayedChanges(
    { fields, text }: ITemporalProjection,
    { text: replaced, widthChanges }: ISpanReplaceResult
): Map<EditFieldBits, string> | null {
    let cursor = 0;
    let pos = 0;
    const updates = new Map<EditFieldBits, string>();
    for (let i = 0; i < fields.length; i++) {
        const { start, end, field, value } = fields[i];
        const literal = text.slice(cursor, start);
        if (!replaced.startsWith(literal, pos)) {
            return null;
        }
        pos += literal.length;
        // Never consume numeric literals as digits of the preceding field.
        // A match spanning several fields can only be split at a known separator.
        const adjacent = fields[i + 1]?.start === end;
        const fixedBoundary = adjacent || /[0-9]/.test(text.charAt(end));
        let next: number;
        if (i === fields.length - 1) {
            next = replaced.length - (text.length - end);
        } else if (fixedBoundary) {
            next = pos + value.length + (widthChanges?.get(field) ?? 0);
        } else {
            next = fieldEnd(replaced, pos, field);
        }
        const changed = replaced.slice(pos, next);
        if (!changed || (field !== EditFieldBits.Meridiem && !/^\d+$/.test(changed))) {
            return null;
        }
        if (changed !== value) {
            updates.set(field, changed);
        }
        cursor = end;
        pos = next;
    }
    return replaced.slice(pos) === text.slice(cursor) ? updates : null;
}

/**
 * Keep the original order, separators and omitted fields in the completed edit
 * text. If a separator disappears, variable-width fields cannot be attributed.
 */
export function applyTemporalDisplayEdit(
    projection: ITemporalProjection,
    replaced: ISpanReplaceResult
): string | null {
    const { fields, canonical, text, editText: original } = projection;
    if (text === original && hasSameFieldOrder(fields, canonical)) {
        return replaced.text;
    }
    if (replaced.widthChanges) {
        for (const mask of replaced.widthChanges.keys()) {
            if (fields.some(({ field, end }, i) => (mask & field) && (mask & fields[i + 1]?.field) && fields[i + 1].start === end)) {
                return null;
            }
        }
    }

    const updates = readDisplayedChanges(projection, replaced);
    if (!updates) {
        // If all calendar fields were shown, a non-date input can keep the
        // user's original separators without inventing any hidden values.
        return projection.kind === 'date' && hasSameFieldOrder(fields, canonical) ? replaced.text : null;
    }
    let output = '';
    let cursor = 0;
    for (const { field, start, end, value } of canonical) {
        let changed = updates.get(field);
        if (changed === undefined) {
            continue;
        }
        if (field === EditFieldBits.Year && changed.length === 2 &&
            fields.some((source) => source.field === field && source.value.length === 2)) {
            changed = value.slice(0, -2) + changed;
        }
        output += original.slice(cursor, start) + changed;
        cursor = end;
    }
    return output + original.slice(cursor);
}

/**
 * Preserve the three original calendar roles before asking numfmt to parse.
 * Never let a shortened year become a month or a deleted field default to today.
 */
function normalizeCalendarOrder(text: string, firstField: EditFieldBits, locale: INumfmtLocaleTag): string | null {
    const match = /^(\d+)([-/.])(\d+)\2(\d+)(?=\s|$)/.exec(text);
    if (!match) {
        return null;
    }
    const [, first, sep, second, third] = match;
    let year = third;
    let month = first;
    let day = second;
    if (firstField === EditFieldBits.Year) {
        [year, month, day] = [first, second, third];
    } else if (firstField === EditFieldBits.Day) {
        [day, month] = [first, second];
    }
    if (month.length > 2 || day.length > 2 || (year.length !== 2 && year.length !== 4)) {
        return null;
    }
    const tail = text.slice(match[0].length);
    if (year.length === 4) {
        return `${year}${sep}${month}${sep}${day}${tail}`;
    }
    // numfmt owns the century pivot. Its two-digit year input is locale ordered.
    return numfmt.getLocale(locale)?.preferMDY
        ? `${month}${sep}${day}${sep}${year}${tail}`
        : `${day}${sep}${month}${sep}${year}${tail}`;
}

function normalizePrefixMeridiem(text: string): string {
    return text.replace(/(^| )([^: ]+) (\d{1,2}:\d{1,2}(?::\d{1,2})?(?:\.\d+)?)$/, '$1$3 $2');
}

export function normalizeTemporalInput(
    text: string,
    projection: ITemporalProjection,
    decimal: string,
    locale: INumfmtLocaleTag
): string | null {
    const ordered = projection.kind === 'time' ? text : normalizeCalendarOrder(text, projection.canonical[0].field, locale);
    if (ordered === null) {
        return null;
    }
    const colon = ordered.indexOf(':');
    const normalizedDecimal = colon < 0 || decimal === '.'
        ? ordered
        : ordered.slice(0, colon) + ordered.slice(colon).replace(decimal, '.');
    return projection.prefixMeridiem ? normalizePrefixMeridiem(normalizedDecimal) : normalizedDecimal;
}

/**
 * Restore unedited sub-unit fractional seconds after replacing displayed temporal/duration fields.
 *
 * Driven directly by `touchedFields` and the exact `displayedOriginalSeconds` parsed from the
 * formatter-produced `edit.text` (zero mirrored `numfmt` rounding thresholds):
 * - If `FRACTION` was touched (e.g. `.1 -> .5`, `12.1 -> 13.1`, or whole-cell `01:00:12.1 -> 02:00:13.1`),
 *   drop the old hidden tail and commit the parsed value directly.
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
    if (touchedFields !== undefined && (touchedFields & EditFieldBits.Fraction)) {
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
    if (Math.abs(subsecDelta) < SUBSECOND_NOISE || Math.abs(subsecDelta) >= 1) {
        return parsedTotalSeconds;
    }

    if (hasExactOriginalText) {
        const editedLowUnit = touchedFields !== undefined
            ? (touchedFields & (EditFieldBits.Second | EditFieldBits.Fraction)) !== 0
            : Math.abs((parsedAbsSec % 1) - (origDispAbsSec % 1)) > SECOND_TOLERANCE;
        if (editedLowUnit) {
            return parsedTotalSeconds;
        }
    } else if (fracDigits === 0) {
        const secondEdited = touchedFields !== undefined
            ? (touchedFields & EditFieldBits.Second) !== 0
            : (Math.round(parsedAbsSec) % 60) !== (Math.round(origDispAbsSec) % 60);
        if (hasExplicitFraction || (subsecDelta < 0 && secondEdited)) {
            return parsedTotalSeconds;
        }
    } else if (touchedFields === undefined && Math.abs((parsedAbsSec % 1) - (origDispAbsSec % 1)) > SECOND_TOLERANCE) {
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
    projection: ITemporalProjection,
    decimal: string,
    context: ITemporalFormatContext
): number | undefined {
    const normalized = normalizeTemporalInput(projection.editText, projection, decimal, context.locale);
    if (normalized === null) {
        return undefined;
    }
    if (projection.kind === 'time') {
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
    projection: ITemporalProjection,
    decimal: string,
    context: ITemporalFormatContext,
    touchedFields?: number
): number {
    const parsedDay = Math.floor(parsedDate);
    const parsedTime = parsedDate - parsedDay;
    if (touchedFields !== undefined && !(touchedFields & TIME_FIELD_BITS)) {
        return parsedDay + originalTime;
    }

    const displayedOriginalTime = parseDisplayedTemporalTime(projection, decimal, context);
    if (
        displayedOriginalTime !== undefined &&
        Math.abs(parsedTime - displayedOriginalTime) < SERIAL_DAY_TOLERANCE
    ) {
        return parsedDay + originalTime;
    }

    const adjustedTime = restoreTemporalTimeSubseconds(
        parsedTime,
        originalTime,
        displayedOriginalTime ?? parsedTime,
        normalizedText,
        projection.fractionalSecondDigits,
        touchedFields
    );
    return parsedDay + adjustedTime;
}

export function parseTemporalReplacement(
    normalizedText: string,
    serial: number,
    projection: ITemporalProjection,
    decimal: string,
    context: ITemporalFormatContext,
    touchedFields?: number
): number | undefined {
    const originalDay = Math.floor(serial);
    const originalTime = serial - originalDay;

    if (projection.kind === 'time') {
        const time = numfmt.parseTime(normalizedText, context)?.v;
        if (time === undefined) {
            return undefined;
        }
        const displayedOriginalTime = parseDisplayedTemporalTime(projection, decimal, context);
        // Keep integer serialDay intact so Excel's fictitious 1900-02-29 (serial 60) is never normalized.
        const adjustedTime = restoreTemporalTimeSubseconds(
            time,
            originalTime,
            displayedOriginalTime ?? time,
            normalizedText,
            projection.fractionalSecondDigits,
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

    if (projection.kind === 'date' && !includesTime) {
        return parsedDate + originalTime;
    }
    if (projection.kind === 'datetime' && includesTime) {
        return combineDateTimeSerial(
            parsedDate,
            originalTime,
            normalizedText,
            projection,
            decimal,
            context,
            touchedFields
        );
    }
    return parsedDate;
}

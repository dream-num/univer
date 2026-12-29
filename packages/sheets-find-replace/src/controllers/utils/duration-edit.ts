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

import { numfmt } from '@univerjs/core';
import type { ITemporalFormatContext } from './temporal-edit';
import type { IVisibleSpanBuffer } from './visible-spans';
import { restoreHiddenSubseconds, SECOND_TOLERANCE, SECONDS_PER_DAY } from './temporal-edit';
import {
    ALL_VISIBLE_SPANS,
    EditFieldBits,
    finalizeVisibleSpans,
    pushFieldBound,
    pushVisibleSpan,
    resetVisibleSpans,
} from './visible-spans';

const SECONDS_PER_HOUR = 60 * 60;
const MS_PER_SECOND = 1000;

export interface ISerializedDurationEdit {
    readonly text: string;
    readonly hasExactDurationText: boolean;
    readonly formattedText?: string;
}

function pad2(value: number): string {
    return value < 10 ? `0${value}` : String(value);
}

function formatExactFraction(ms: number, decimal: string): string {
    return ms === 0 ? '' : decimal + String(ms).padStart(3, '0').replace(/0+$/, '');
}

/** Fill omitted lower units from the same rounded serial, without inventing a display pattern. */
function formatDurationDisplayParts(
    serial: number,
    pattern: string,
    context: ITemporalFormatContext
): { parts: string[]; fracText: string; formattedText: string } | undefined {
    const rendered = numfmt.formatToParts(pattern, serial, context);
    const head = rendered.find(({ type }) => type === 'elapsedHour' || type === 'elapsedMinute' || type === 'elapsedSecond');
    if (!head) return undefined;

    const parts = [head.value];
    if (head.type !== 'elapsedSecond') {
        const minute = rendered.find(({ type }) => type === 'minute');
        const second = rendered.find(({ type }) => type === 'second');
        const hiddenSeconds = !second || (!minute && head.type === 'elapsedHour')
            ? Number(numfmt.format('[s]', Math.abs(serial), context))
            : 0;
        if (head.type === 'elapsedHour') {
            parts.push(minute?.value ?? pad2(Math.floor(hiddenSeconds / 60) % 60));
        }
        parts.push(second?.value ?? pad2(hiddenSeconds % 60));
    }
    const fracText = rendered
        .filter(({ type }) => type === 'decimal' || type === 'fractionalSecond')
        .map(({ value }) => value)
        .join('');
    return { parts, fracText, formattedText: rendered.map(({ value }) => value).join('') };
}

function formatDurationExactParts(
    serial: number,
    format: NonNullable<ReturnType<typeof numfmt.getValueFormatInfo>>,
    decimal: string
): { parts: string[]; fracText: string } {
    const { elapsedUnit, hourDigits, minuteDigits, secondDigits } = format;
    const sign = serial < 0 ? '-' : '';
    const exactTotalMs = Math.round(Math.abs(serial) * SECONDS_PER_DAY * MS_PER_SECOND);
    const wholeSec = Math.floor(exactTotalMs / MS_PER_SECOND);
    const fracText = formatExactFraction(exactTotalMs % MS_PER_SECOND, decimal);
    const fmt = (value: number, digits: number) => String(value).padStart(digits || 2, '0');

    if (elapsedUnit === 'second') {
        return { parts: [`${sign}${fmt(wholeSec, secondDigits)}`], fracText };
    }
    if (elapsedUnit === 'minute') {
        const min = Math.floor(wholeSec / 60);
        return {
            parts: [`${sign}${fmt(min, minuteDigits)}`, fmt(wholeSec % 60, secondDigits)],
            fracText,
        };
    }
    const hours = Math.floor(wholeSec / SECONDS_PER_HOUR);
    return {
        parts: [
            `${sign}${fmt(hours, hourDigits)}`,
            fmt(Math.floor(wholeSec / 60) % 60, minuteDigits),
            fmt(wholeSec % 60, secondDigits),
        ],
        fracText,
    };
}

/**
 * Serialize a duration serial into its editable text while populating `spanBuffer`
 * with the exact visible character offsets for `Values` mode.
 *
 * - Values mode delegates to `numfmt.format` so rounding matches the formatter everywhere.
 * - Formulas mode serializes exact unrounded seconds + milliseconds.
 */
// eslint-disable-next-line complexity -- cohesive duration serializer and span builder across [h], [m], and [s] units.
export function serializeDurationForEdit(
    serial: number,
    pattern: string,
    format: NonNullable<ReturnType<typeof numfmt.getValueFormatInfo>>,
    decimal: string,
    context: ITemporalFormatContext,
    spanBuffer: IVisibleSpanBuffer,
    includeHiddenFractionForFormula: boolean
): ISerializedDurationEdit | null {
    resetVisibleSpans(spanBuffer);
    const { elapsedUnit, fractionalSecondDigits: fracDigits, hourDigits, minuteDigits, secondDigits } = format;
    const display = includeHiddenFractionForFormula ? undefined : formatDurationDisplayParts(serial, pattern, context);
    if (!includeHiddenFractionForFormula && !display) return null;
    if (display && serial < 0) {
        // Negative elapsed totals may fold back over a day boundary. Only
        // subsecond rounding is reversible once the missing units are filled.
        const seconds = display.parts.reduce((total, part) => total * 60 + Math.abs(Number(part)), 0);
        if (!Number.isFinite(seconds) || Math.abs(seconds + serial * SECONDS_PER_DAY) >= 1) return null;
    }
    const hasExactDurationText = display === undefined;
    const formattedText = display?.formattedText;
    const { parts, fracText } = display ?? formatDurationExactParts(serial, format, decimal);

    const fieldBits = elapsedUnit === 'second'
        ? [EditFieldBits.Second]
        : elapsedUnit === 'minute'
            ? [EditFieldBits.Minute, EditFieldBits.Second]
            : [EditFieldBits.Hour, EditFieldBits.Minute, EditFieldBits.Second];
    const shown = elapsedUnit === 'second'
        ? [secondDigits > 0]
        : elapsedUnit === 'minute'
            ? [minuteDigits > 0, secondDigits > 0]
            : [hourDigits > 0, minuteDigits > 0, secondDigits > 0];

    // Collapse pure `[m]` / `[h]` with no hidden tail so whole-cell replacement matches the bare integer.
    if (parts.length > 1 && fracDigits === 0 && !shown.slice(1).some(Boolean)) {
        const unitSec = elapsedUnit === 'minute' ? 60 : SECONDS_PER_HOUR;
        const hasHiddenTail =
            fracText.length > 0 ||
            parts.slice(1).some((part) => part !== '00') ||
            Math.abs(Math.abs(serial) * SECONDS_PER_DAY - Math.abs(Number(parts[0])) * unitSec) > SECOND_TOLERANCE;
        if (!hasHiddenTail) {
            pushFieldBound(spanBuffer, 0, parts[0].length, fieldBits[0]);
            if (shown[0]) {
                spanBuffer.count = ALL_VISIBLE_SPANS;
            }
            return { text: parts[0], hasExactDurationText, formattedText };
        }
    }

    const text = `${parts.join(':')}${fracText}`;
    let cursor = 0;
    for (let i = 0; i < parts.length; i++) {
        if (i > 0) {
            if (shown[i - 1] && shown[i]) {
                pushVisibleSpan(spanBuffer, cursor, cursor + 1);
            }
            cursor += 1;
        }
        const end = cursor + parts[i].length;
        pushFieldBound(spanBuffer, cursor, end, fieldBits[i]);
        const isLast = i === parts.length - 1;
        if (shown[i]) {
            pushVisibleSpan(spanBuffer, cursor, isLast && fracDigits > 0 ? text.length : end);
        } else if (isLast && fracDigits > 0 && fracText.length > 0) {
            pushVisibleSpan(spanBuffer, end, text.length);
        }
        cursor = end;
    }

    if (fracText.length > 0) {
        pushFieldBound(spanBuffer, cursor + decimal.length, text.length, EditFieldBits.Fraction);
    }
    if (includeHiddenFractionForFormula) {
        spanBuffer.count = ALL_VISIBLE_SPANS;
    } else {
        finalizeVisibleSpans(spanBuffer, text.length);
    }
    return { text, hasExactDurationText, formattedText };
}

interface IParsedDurationSeconds {
    readonly totalSeconds: number;
    readonly hasExplicitFraction: boolean;
}

function parseDurationSeconds(
    text: string,
    format: NonNullable<ReturnType<typeof numfmt.getValueFormatInfo>>,
    decimal: string
): IParsedDurationSeconds | undefined {
    const { elapsedUnit } = format;
    const normalized = decimal === '.' ? text : text.replace(decimal, '.');

    if (elapsedUnit === 'second') {
        const match = /^\s*([+-])?(\d+)(\.\d{1,10})?\s*$/.exec(normalized);
        if (match) {
            const [, sign, seconds, fraction] = match;
            return {
                totalSeconds: (sign === '-' ? -1 : 1) * (Number(seconds) + Number(fraction ?? 0)),
                hasExplicitFraction: Boolean(fraction),
            };
        }
    }

    if (elapsedUnit === 'minute') {
        const match = /^\s*([+-])?(\d+)(?::([0-5]?\d)(\.\d{1,10})?)?\s*$/.exec(normalized);
        if (match) {
            const [, sign, minutes, seconds, fraction] = match;
            return {
                totalSeconds: (sign === '-' ? -1 : 1) * (
                    Number(minutes) * 60 + Number(seconds ?? 0) + Number(fraction ?? 0)
                ),
                hasExplicitFraction: Boolean(fraction),
            };
        }
    }

    // Hours-only `[h]` supports bare integer replacements (e.g. whole-cell `30` -> `31`).
    if (
        elapsedUnit === 'hour' &&
        !format.minutes &&
        !format.seconds &&
        format.fractionalSecondDigits === 0
    ) {
        const hourOnlyMatch = /^\s*([+-])?(\d+)\s*$/.exec(normalized);
        if (hourOnlyMatch) {
            const [, sign, hours] = hourOnlyMatch;
            return {
                totalSeconds: (sign === '-' ? -1 : 1) * Number(hours) * SECONDS_PER_HOUR,
                hasExplicitFraction: false,
            };
        }
    }

    // Standard `[h]:mm:ss` (and fallback for explicit `h:mm:ss` entry in any duration cell).
    const hmsMatch = /^\s*([+-])?(\d+):([0-5]?\d):([0-5]?\d)(\.\d{1,10})?\s*$/.exec(normalized);
    if (hmsMatch) {
        const [, sign, hours, minutes, seconds, fraction] = hmsMatch;
        return {
            totalSeconds: (sign === '-' ? -1 : 1) * (
                Number(hours) * SECONDS_PER_HOUR + Number(minutes) * 60 + Number(seconds) + Number(fraction ?? 0)
            ),
            hasExplicitFraction: Boolean(fraction),
        };
    }

    return undefined;
}

/**
 * Parse an edited duration string back to a numeric Excel serial, preserving the section's
 * cumulative elapsed unit (`[h]`, `[m]`, `[s]`) and localized decimal separator.
 */
export function parseDurationReplacement(
    text: string,
    originalSerial: number,
    format: NonNullable<ReturnType<typeof numfmt.getValueFormatInfo>>,
    decimal: string,
    originalEditText: string,
    hasExactOriginalText: boolean,
    touchedFields?: number
): number | undefined {
    const parsed = parseDurationSeconds(text, format, decimal);
    if (!parsed) {
        return undefined;
    }

    const displayedOriginal = parseDurationSeconds(originalEditText, format, decimal)?.totalSeconds
        ?? parsed.totalSeconds;
    // Editing just the sign must not quantize the original magnitude.
    if (Object.is(parsed.totalSeconds, -displayedOriginal)) {
        return -originalSerial;
    }
    const restored = restoreHiddenSubseconds(
        parsed.totalSeconds,
        originalSerial * SECONDS_PER_DAY,
        displayedOriginal,
        format.fractionalSecondDigits,
        touchedFields,
        parsed.hasExplicitFraction,
        hasExactOriginalText
    );
    const serial = restored / SECONDS_PER_DAY;
    return Number.isFinite(serial) ? serial : undefined;
}

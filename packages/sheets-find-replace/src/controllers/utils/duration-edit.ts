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

import type { IVisibleSpanBuffer } from './visible-spans';
import {
    ELAPSED_HOURS,
    ELAPSED_MINUTES,
    ELAPSED_SECONDS,
    FIELD_NONE,
    FIELD_PADDED,
    FMT_HOUR_SHIFT,
    FMT_MINUTE_SHIFT,
    FMT_SECOND_SHIFT,
    getFormatElapsedUnit,
    getFormatField,
    getFormatFracDigits,
} from './format-descriptor';
import { restoreHiddenSubseconds } from './temporal-edit';
import {
    ALL_VISIBLE_SPANS,
    EditFieldBits,
    finalizeVisibleSpans,
    pushFieldBound,
    pushVisibleSpan,
    resetVisibleSpans,
} from './visible-spans';

const SECONDS_PER_DAY = 24 * 60 * 60;
const MS_PER_SECOND = 1000;
const POW10 = [1, 10, 100, 1000] as const;

function pad2(value: number): string {
    return value < 10 ? `0${value}` : String(value);
}

function formatFractionDigits(ms: number, fracDigits: number, decimal: string): string {
    if (fracDigits <= 0) {
        return '';
    }
    const scale = POW10[fracDigits];
    const scaled = Math.round((ms * scale) / MS_PER_SECOND) % scale;
    return decimal + String(scaled).padStart(fracDigits, '0');
}

function formatExactFraction(ms: number, decimal: string): string {
    if (ms === 0) {
        return '';
    }
    return decimal + String(ms).padStart(3, '0').replace(/0+$/, '');
}

/**
 * Serialize a duration serial into its editable text while populating `spanBuffer`
 * with the exact visible character offsets for `Values` mode.
 *
 * - Preserves cumulative elapsed units (`[h]`, `[m]`, `[s]`) without modulo-60 loss.
 * - Matches `numfmt` subsecond rounding for displayed digits so visible edits always hit.
 * - Keeps hidden milliseconds and unshown lower units out of visible spans so partial
 *   replacements never corrupt hidden digits.
 */
// eslint-disable-next-line max-lines-per-function, complexity
export function serializeDurationForEdit(
    serial: number,
    flags: number,
    decimal: string,
    spanBuffer: IVisibleSpanBuffer,
    includeHiddenFractionForFormula: boolean
): string {
    resetVisibleSpans(spanBuffer);
    const elapsedUnit = getFormatElapsedUnit(flags) || ELAPSED_HOURS;
    const fracDigits = getFormatFracDigits(flags);
    const hourMode = getFormatField(flags, FMT_HOUR_SHIFT);
    const minuteMode = getFormatField(flags, FMT_MINUTE_SHIFT);
    const secondMode = getFormatField(flags, FMT_SECOND_SHIFT);
    const showHours = hourMode !== FIELD_NONE;
    const showMinutes = minuteMode !== FIELD_NONE;
    const showSeconds = secondMode !== FIELD_NONE;

    const sign = serial < 0 ? '-' : '';
    const absSeconds = Math.abs(serial) * SECONDS_PER_DAY;
    const exactTotalMs = Math.round(absSeconds * MS_PER_SECOND);

    // Match numfmt's subsecond carry: round up whole seconds only when subseconds cross the
    // display threshold for the section's fractional-second precision.
    const wholeSec = Math.floor(exactTotalMs / MS_PER_SECOND);
    const remMs = exactTotalMs % MS_PER_SECOND;
    let displaySec = wholeSec;
    let displayMs = remMs;
    if (
        (fracDigits === 0 && remMs >= 500) ||
        (fracDigits === 1 && remMs >= 950) ||
        (fracDigits === 2 && remMs >= 995)
    ) {
        displaySec = wholeSec + 1;
        displayMs = 0;
    }

    if (elapsedUnit === ELAPSED_SECONDS) {
        const secText = `${sign}${secondMode === FIELD_PADDED ? pad2(displaySec) : displaySec}`;
        const fracText = fracDigits > 0
            ? formatFractionDigits(displayMs, fracDigits, decimal)
            : includeHiddenFractionForFormula
                ? formatExactFraction(remMs, decimal)
                : '';
        const text = `${secText}${fracText}`;
        pushFieldBound(spanBuffer, 0, secText.length, EditFieldBits.Second);
        if (fracText.length > 0) {
            pushFieldBound(spanBuffer, secText.length + decimal.length, text.length, EditFieldBits.Fraction);
        }
        if (showSeconds) {
            pushVisibleSpan(spanBuffer, 0, fracDigits > 0 ? text.length : secText.length);
        } else if (fracDigits > 0 && fracText.length > 0) {
            pushVisibleSpan(spanBuffer, secText.length, text.length);
        }
        finalizeVisibleSpans(spanBuffer, text.length);
        return text;
    }

    if (elapsedUnit === ELAPSED_MINUTES) {
        const totalMinutes = Math.floor(displaySec / 60);
        const seconds = displaySec % 60;
        const minutesText = `${sign}${minuteMode === FIELD_PADDED ? pad2(totalMinutes) : totalMinutes}`;
        const hasHiddenTail = seconds !== 0 || remMs !== 0;

        if (!showSeconds && !hasHiddenTail && fracDigits === 0) {
            pushFieldBound(spanBuffer, 0, minutesText.length, EditFieldBits.Minute);
            if (showMinutes) {
                spanBuffer.count = ALL_VISIBLE_SPANS;
            }
            return minutesText;
        }

        const secondsIntText = secondMode === FIELD_PADDED || !showSeconds ? pad2(seconds) : String(seconds);
        const fracText = fracDigits > 0
            ? formatFractionDigits(displayMs, fracDigits, decimal)
            : includeHiddenFractionForFormula
                ? formatExactFraction(remMs, decimal)
                : '';
        const text = `${minutesText}:${secondsIntText}${fracText}`;

        const minEnd = minutesText.length;
        const secStart = minEnd + 1;
        const secIntEnd = secStart + secondsIntText.length;

        pushFieldBound(spanBuffer, 0, minEnd, EditFieldBits.Minute);
        pushFieldBound(spanBuffer, secStart, secIntEnd, EditFieldBits.Second);
        if (fracText.length > 0) {
            pushFieldBound(spanBuffer, secIntEnd + decimal.length, text.length, EditFieldBits.Fraction);
        }

        if (showMinutes) {
            pushVisibleSpan(spanBuffer, 0, minEnd);
        }
        if (showMinutes && showSeconds) {
            pushVisibleSpan(spanBuffer, minEnd, secStart);
        }
        if (showSeconds) {
            pushVisibleSpan(spanBuffer, secStart, fracDigits > 0 ? text.length : secIntEnd);
        } else if (fracDigits > 0 && fracText.length > 0) {
            pushVisibleSpan(spanBuffer, secIntEnd, text.length);
        }
        finalizeVisibleSpans(spanBuffer, text.length);
        return text;
    }

    // Default: ELAPSED_HOURS (`[h]`, `[hh]`, `[h]:mm`, `[h]:mm:ss`, `[h]:mm:ss.000`)
    const hours = Math.floor(displaySec / 3600);
    const minutes = Math.floor(displaySec / 60) % 60;
    const seconds = displaySec % 60;
    const hoursText = `${sign}${hourMode === FIELD_PADDED ? pad2(hours) : hours}`;
    const hasHiddenHourTail = minutes !== 0 || seconds !== 0 || remMs !== 0;

    if (!showMinutes && !showSeconds && !hasHiddenHourTail && fracDigits === 0) {
        pushFieldBound(spanBuffer, 0, hoursText.length, EditFieldBits.Hour);
        if (showHours) {
            spanBuffer.count = ALL_VISIBLE_SPANS;
        }
        return hoursText;
    }

    const minutesText = minuteMode === FIELD_PADDED || !showMinutes ? pad2(minutes) : String(minutes);
    const secondsIntText = secondMode === FIELD_PADDED || !showSeconds ? pad2(seconds) : String(seconds);
    const fracText = fracDigits > 0
        ? formatFractionDigits(displayMs, fracDigits, decimal)
        : includeHiddenFractionForFormula
            ? formatExactFraction(remMs, decimal)
            : '';
    const text = `${hoursText}:${minutesText}:${secondsIntText}${fracText}`;

    const hourEnd = hoursText.length;
    const minStart = hourEnd + 1;
    const minEnd = minStart + minutesText.length;
    const secStart = minEnd + 1;
    const secIntEnd = secStart + secondsIntText.length;

    pushFieldBound(spanBuffer, 0, hourEnd, EditFieldBits.Hour);
    pushFieldBound(spanBuffer, minStart, minEnd, EditFieldBits.Minute);
    pushFieldBound(spanBuffer, secStart, secIntEnd, EditFieldBits.Second);
    if (fracText.length > 0) {
        pushFieldBound(spanBuffer, secIntEnd + decimal.length, text.length, EditFieldBits.Fraction);
    }

    if (showHours) {
        pushVisibleSpan(spanBuffer, 0, hourEnd);
    }
    if (showHours && showMinutes) {
        pushVisibleSpan(spanBuffer, hourEnd, minStart);
    }
    if (showMinutes) {
        pushVisibleSpan(spanBuffer, minStart, minEnd);
    }
    if (showMinutes && showSeconds) {
        pushVisibleSpan(spanBuffer, minEnd, secStart);
    }
    if (showSeconds) {
        pushVisibleSpan(spanBuffer, secStart, fracDigits > 0 ? text.length : secIntEnd);
    } else if (fracDigits > 0 && fracText.length > 0) {
        pushVisibleSpan(spanBuffer, secIntEnd, text.length);
    }
    finalizeVisibleSpans(spanBuffer, text.length);
    return text;
}

/**
 * Parse an edited duration string back to a numeric Excel serial, preserving the section's
 * cumulative elapsed unit (`[h]`, `[m]`, `[s]`) and localized decimal separator.
 */
// eslint-disable-next-line complexity -- cohesive elapsed-unit parser covering [s], [m], [h], and colon-separated duration shapes.
export function parseDurationReplacement(
    text: string,
    originalSerial: number,
    flags: number,
    decimal: string,
    touchedFields?: number
): number | undefined {
    const normalized = decimal === '.' ? text : text.replace(decimal, '.');
    const elapsedUnit = getFormatElapsedUnit(flags) || ELAPSED_HOURS;
    const fracDigits = getFormatFracDigits(flags);
    const originalTotalSeconds = originalSerial * SECONDS_PER_DAY;
    const restore = (totalSeconds: number, hasExplicitFraction: boolean) => (
        restoreHiddenSubseconds(totalSeconds, originalTotalSeconds, fracDigits, touchedFields, hasExplicitFraction)
    );

    if (elapsedUnit === ELAPSED_SECONDS) {
        const match = /^\s*([+-])?(\d+)(\.\d{1,10})?\s*$/.exec(normalized);
        if (match) {
            const [, sign, seconds, fraction] = match;
            const totalSeconds = (sign === '-' ? -1 : 1) * (Number(seconds) + Number(fraction ?? 0));
            const serial = restore(totalSeconds, Boolean(fraction)) / SECONDS_PER_DAY;
            return Number.isFinite(serial) ? serial : undefined;
        }
    }

    if (elapsedUnit === ELAPSED_MINUTES) {
        const match = /^\s*([+-])?(\d+)(?::([0-5]?\d)(\.\d{1,10})?)?\s*$/.exec(normalized);
        if (match) {
            const [, sign, minutes, seconds, fraction] = match;
            const totalSeconds = (sign === '-' ? -1 : 1) * (
                Number(minutes) * 60 + Number(seconds ?? 0) + Number(fraction ?? 0)
            );
            const serial = restore(totalSeconds, Boolean(fraction)) / SECONDS_PER_DAY;
            return Number.isFinite(serial) ? serial : undefined;
        }
    }

    // Hours-only `[h]` supports bare integer replacements (e.g. whole-cell `30` -> `31`).
    if (
        elapsedUnit === ELAPSED_HOURS &&
        getFormatField(flags, FMT_MINUTE_SHIFT) === FIELD_NONE &&
        getFormatField(flags, FMT_SECOND_SHIFT) === FIELD_NONE &&
        getFormatFracDigits(flags) === 0
    ) {
        const hourOnlyMatch = /^\s*([+-])?(\d+)\s*$/.exec(normalized);
        if (hourOnlyMatch) {
            const [, sign, hours] = hourOnlyMatch;
            const totalSeconds = (sign === '-' ? -1 : 1) * Number(hours) * 3600;
            const serial = restore(totalSeconds, false) / SECONDS_PER_DAY;
            return Number.isFinite(serial) ? serial : undefined;
        }
    }

    // Standard `[h]:mm:ss` (and fallback for explicit `h:mm:ss` entry in any duration cell).
    const hmsMatch = /^\s*([+-])?(\d+):([0-5]?\d):([0-5]?\d)(\.\d{1,10})?\s*$/.exec(normalized);
    if (hmsMatch) {
        const [, sign, hours, minutes, seconds, fraction] = hmsMatch;
        const totalSeconds = (sign === '-' ? -1 : 1) * (
            Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(fraction ?? 0)
        );
        const serial = restore(totalSeconds, Boolean(fraction)) / SECONDS_PER_DAY;
        return Number.isFinite(serial) ? serial : undefined;
    }

    return undefined;
}

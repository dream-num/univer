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

export interface ISerializedDurationEdit {
    readonly text: string;
    readonly hasExactDurationText: boolean;
}

function pad2(value: number): string {
    return value < 10 ? `0${value}` : String(value);
}

function formatExactFraction(ms: number, decimal: string): string {
    return ms === 0 ? '' : decimal + String(ms).padStart(3, '0').replace(/0+$/, '');
}

function buildDurationDisplayPattern(
    elapsedUnit: number,
    hourMode: number,
    minuteMode: number,
    secondMode: number,
    fracDigits: number
): string {
    const fracSuffix = fracDigits === 1 ? '.0' : fracDigits === 2 ? '.00' : fracDigits === 3 ? '.000' : '';
    if (elapsedUnit === ELAPSED_SECONDS) {
        return `${secondMode === FIELD_PADDED ? '[ss]' : '[s]'}${fracSuffix}`;
    }
    const secToken = secondMode === FIELD_PADDED || secondMode === FIELD_NONE ? 'ss' : 's';
    if (elapsedUnit === ELAPSED_MINUTES) {
        return `${minuteMode === FIELD_PADDED ? '[mm]' : '[m]'}:${secToken}${fracSuffix}`;
    }
    const minToken = minuteMode === FIELD_PADDED || minuteMode === FIELD_NONE ? 'mm' : 'm';
    return `${hourMode === FIELD_PADDED ? '[hh]' : '[h]'}:${minToken}:${secToken}${fracSuffix}`;
}

function splitSecondsAndFraction(secWithFrac: string, decimal: string): [string, string] {
    const decIdx = secWithFrac.indexOf(decimal);
    return decIdx < 0 ? [secWithFrac, ''] : [secWithFrac.slice(0, decIdx), secWithFrac.slice(decIdx)];
}

function formatDurationDisplayParts(
    serial: number,
    elapsedUnit: number,
    hourMode: number,
    minuteMode: number,
    secondMode: number,
    fracDigits: number,
    decimal: string,
    context: ITemporalFormatContext
): { parts: string[]; fracText: string } | undefined {
    const candidate = numfmt.format(
        buildDurationDisplayPattern(elapsedUnit, hourMode, minuteMode, secondMode, fracDigits),
        serial,
        context
    );
    if (!candidate.startsWith('#')) {
        const parts = candidate.split(':');
        const [secInt, fracText] = splitSecondsAndFraction(parts[parts.length - 1], decimal);
        parts[parts.length - 1] = secInt;
        return { parts, fracText };
    }

    // Pure elapsed `[m]` / `[h]` avoids `numfmt` date_eval overflow on negative or large serials.
    const isPureMinutes = elapsedUnit === ELAPSED_MINUTES && secondMode === FIELD_NONE && fracDigits === 0;
    const isPureHours = elapsedUnit === ELAPSED_HOURS && minuteMode === FIELD_NONE && secondMode === FIELD_NONE && fracDigits === 0;
    if (!isPureMinutes && !isPureHours) {
        return undefined;
    }

    const elapsedPattern = isPureMinutes
        ? (minuteMode === FIELD_PADDED ? '[mm]' : '[m]')
        : (hourMode === FIELD_PADDED ? '[hh]' : '[h]');
    const head = numfmt.format(elapsedPattern, serial, context);
    if (head.startsWith('#')) {
        return undefined;
    }

    const unitSec = isPureMinutes ? 60 : 3600;
    const absTotalSec = Math.abs(serial) * SECONDS_PER_DAY;
    const absHeadSec = Math.abs(Number(head)) * unitSec;
    const remSec = absTotalSec > absHeadSec ? Math.min(unitSec - 1, Math.floor(absTotalSec - absHeadSec)) : 0;
    const parts = isPureMinutes
        ? [head, pad2(remSec)]
        : [head, pad2(Math.floor(remSec / 60)), pad2(remSec % 60)];
    return { parts, fracText: '' };
}

function formatDurationExactParts(
    serial: number,
    elapsedUnit: number,
    hourMode: number,
    minuteMode: number,
    secondMode: number,
    decimal: string
): { parts: string[]; fracText: string } {
    const sign = serial < 0 ? '-' : '';
    const exactTotalMs = Math.round(Math.abs(serial) * SECONDS_PER_DAY * MS_PER_SECOND);
    const wholeSec = Math.floor(exactTotalMs / MS_PER_SECOND);
    const fracText = formatExactFraction(exactTotalMs % MS_PER_SECOND, decimal);
    const fmt = (value: number, mode: number) => (mode === FIELD_PADDED || mode === FIELD_NONE ? pad2(value) : String(value));

    if (elapsedUnit === ELAPSED_SECONDS) {
        return { parts: [`${sign}${secondMode === FIELD_PADDED ? pad2(wholeSec) : wholeSec}`], fracText };
    }
    if (elapsedUnit === ELAPSED_MINUTES) {
        const min = Math.floor(wholeSec / 60);
        return {
            parts: [`${sign}${minuteMode === FIELD_PADDED ? pad2(min) : min}`, fmt(wholeSec % 60, secondMode)],
            fracText,
        };
    }
    const hours = Math.floor(wholeSec / 3600);
    return {
        parts: [
            `${sign}${hourMode === FIELD_PADDED ? pad2(hours) : hours}`,
            fmt(Math.floor(wholeSec / 60) % 60, minuteMode),
            fmt(wholeSec % 60, secondMode),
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
    flags: number,
    decimal: string,
    context: ITemporalFormatContext,
    spanBuffer: IVisibleSpanBuffer,
    includeHiddenFractionForFormula: boolean
): ISerializedDurationEdit {
    resetVisibleSpans(spanBuffer);
    const elapsedUnit = getFormatElapsedUnit(flags) || ELAPSED_HOURS;
    const fracDigits = getFormatFracDigits(flags);
    const hourMode = getFormatField(flags, FMT_HOUR_SHIFT);
    const minuteMode = getFormatField(flags, FMT_MINUTE_SHIFT);
    const secondMode = getFormatField(flags, FMT_SECOND_SHIFT);

    const display = includeHiddenFractionForFormula
        ? undefined
        : formatDurationDisplayParts(serial, elapsedUnit, hourMode, minuteMode, secondMode, fracDigits, decimal, context);
    const hasExactDurationText = display === undefined;
    const { parts, fracText } = display ?? formatDurationExactParts(serial, elapsedUnit, hourMode, minuteMode, secondMode, decimal);

    const fieldBits = elapsedUnit === ELAPSED_SECONDS
        ? [EditFieldBits.Second]
        : elapsedUnit === ELAPSED_MINUTES
            ? [EditFieldBits.Minute, EditFieldBits.Second]
            : [EditFieldBits.Hour, EditFieldBits.Minute, EditFieldBits.Second];
    const shown = elapsedUnit === ELAPSED_SECONDS
        ? [secondMode !== FIELD_NONE]
        : elapsedUnit === ELAPSED_MINUTES
            ? [minuteMode !== FIELD_NONE, secondMode !== FIELD_NONE]
            : [hourMode !== FIELD_NONE, minuteMode !== FIELD_NONE, secondMode !== FIELD_NONE];

    // Collapse pure `[m]` / `[h]` with no hidden tail so whole-cell replacement matches the bare integer.
    if (parts.length > 1 && fracDigits === 0 && !shown.slice(1).some(Boolean)) {
        const unitSec = elapsedUnit === ELAPSED_MINUTES ? 60 : 3600;
        const hasHiddenTail =
            fracText.length > 0 ||
            parts.slice(1).some((part) => part !== '00') ||
            Math.abs(Math.abs(serial) * SECONDS_PER_DAY - Math.abs(Number(parts[0])) * unitSec) > 1e-6;
        if (!hasHiddenTail) {
            pushFieldBound(spanBuffer, 0, parts[0].length, fieldBits[0]);
            if (shown[0]) {
                spanBuffer.count = ALL_VISIBLE_SPANS;
            }
            return { text: parts[0], hasExactDurationText };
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
    finalizeVisibleSpans(spanBuffer, text.length);
    return { text, hasExactDurationText };
}

interface IParsedDurationSeconds {
    readonly totalSeconds: number;
    readonly hasExplicitFraction: boolean;
}

function parseDurationSeconds(
    text: string,
    elapsedUnit: number,
    flags: number,
    decimal: string
): IParsedDurationSeconds | undefined {
    const normalized = decimal === '.' ? text : text.replace(decimal, '.');

    if (elapsedUnit === ELAPSED_SECONDS) {
        const match = /^\s*([+-])?(\d+)(\.\d{1,10})?\s*$/.exec(normalized);
        if (match) {
            const [, sign, seconds, fraction] = match;
            return {
                totalSeconds: (sign === '-' ? -1 : 1) * (Number(seconds) + Number(fraction ?? 0)),
                hasExplicitFraction: Boolean(fraction),
            };
        }
    }

    if (elapsedUnit === ELAPSED_MINUTES) {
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
        elapsedUnit === ELAPSED_HOURS &&
        getFormatField(flags, FMT_MINUTE_SHIFT) === FIELD_NONE &&
        getFormatField(flags, FMT_SECOND_SHIFT) === FIELD_NONE &&
        getFormatFracDigits(flags) === 0
    ) {
        const hourOnlyMatch = /^\s*([+-])?(\d+)\s*$/.exec(normalized);
        if (hourOnlyMatch) {
            const [, sign, hours] = hourOnlyMatch;
            return {
                totalSeconds: (sign === '-' ? -1 : 1) * Number(hours) * 3600,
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
                Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(fraction ?? 0)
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
    flags: number,
    decimal: string,
    originalEditText: string,
    hasExactOriginalText: boolean,
    touchedFields?: number
): number | undefined {
    const elapsedUnit = getFormatElapsedUnit(flags) || ELAPSED_HOURS;
    const parsed = parseDurationSeconds(text, elapsedUnit, flags, decimal);
    if (!parsed) {
        return undefined;
    }

    const displayedOriginal = parseDurationSeconds(originalEditText, elapsedUnit, flags, decimal)?.totalSeconds
        ?? parsed.totalSeconds;
    const restored = restoreHiddenSubseconds(
        parsed.totalSeconds,
        originalSerial * SECONDS_PER_DAY,
        displayedOriginal,
        getFormatFracDigits(flags),
        touchedFields,
        parsed.hasExplicitFraction,
        hasExactOriginalText
    );
    const serial = restored / SECONDS_PER_DAY;
    return Number.isFinite(serial) ? serial : undefined;
}

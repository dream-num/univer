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

import type { DateSystem, ICellData, INumfmtLocaleTag } from '@univerjs/core';
import {
    CellValueType,
    getDisplayValueFromCell,
    getNumfmtParseValueFilter,
    isDefaultFormat,
    isFormulaString,
    isTextFormat,
    numfmt,
    willLoseNumericPrecision,
} from '@univerjs/core';
import { stripErrorMargin } from '@univerjs/engine-formula';
import { checkCellValueType } from '@univerjs/sheets';
import type { ITemporalProjection } from './temporal-edit';
import type { IVisibleSpanBuffer } from './visible-spans';
import { parseDurationReplacement, serializeDurationForEdit } from './duration-edit';
import {
    applyTemporalDisplayEdit,
    normalizeTemporalInput,
    parseTemporalReplacement,
    prepareTemporalProjection,
} from './temporal-edit';
import {
    ALL_VISIBLE_SPANS,
    createVisibleSpanBuffer,
    finalizeVisibleSpans,
    matchVisibleSpans,
    pushVisibleSpan,
    replaceVisibleSpans,
    resetVisibleSpans,
} from './visible-spans';

const PERCENT_DECIMAL_PLACES = 2;
const WRITE_SIGNIFICANT_DIGITS = 16;

// Synchronous scratch buffer shared across single-cell match/replace calls to avoid per-cell GC.
const SCRATCH_SPAN_BUFFER = createVisibleSpanBuffer();

export interface ICellReplacementOptions {
    locale: INumfmtLocaleTag;
    dateSystem: DateSystem;
    region: string;
    decimal?: string;
    lastParsedDate?: { text: string; serial: number | undefined; includesTime: boolean };
}

export interface IPreparedCellEdit {
    text: string;
    generalNumber?: boolean;
    serial?: number;
    kind?: 'date' | 'time' | 'datetime' | 'duration' | 'percent';
    formattedText?: string;
    durationFormat?: NonNullable<ReturnType<typeof numfmt.getValueFormatInfo>>;
    projection?: ITemporalProjection;
    hasExactDurationText?: boolean;
}

export function extractPureValue(cell: ICellData): string | null {
    return cell.p?.body?.dataStream ?? (cell.v == null ? null : getDisplayValueFromCell(cell));
}

export function getNumericCellValue(cell: ICellData): number | undefined {
    if (cell.p || cell.t === CellValueType.FORCE_STRING || cell.t === CellValueType.BOOLEAN) {
        return undefined;
    }
    const { v, t } = cell;
    if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
    // Match SheetsNumfmtCellContentController for historical string-backed numbers.
    if (typeof v !== 'string' || !v.trim() || (t !== CellValueType.NUMBER && checkCellValueType(v, t) !== CellValueType.NUMBER)) {
        return undefined;
    }
    const serial = Number(v);
    return Number.isFinite(serial) ? serial : undefined;
}

function isSafeNumfmtPattern(pattern: string): boolean {
    return !isDefaultFormat(pattern) && !(pattern in Object.prototype) && numfmt.isValidFormat(pattern);
}

/**
 * Shift the shortest round-tripping decimal string. Multiplication by 100
 * introduces spurious digits, while rounding to remove them loses real ones.
 */
function formatDecimalForEdit(value: number, shift = 0): string {
    const [mantissa, exponent] = String(Math.abs(value)).split('e');
    const [whole, fraction = ''] = mantissa.split('.');
    const digits = whole + fraction;
    const point = whole.length + Number(exponent ?? 0) + shift;
    const sign = value < 0 ? '-' : '';
    if (point <= 0) {
        return `${sign}0.${'0'.repeat(-point)}${digits}`;
    }
    const integer = digits.slice(0, point).padEnd(point, '0').replace(/^0+(?=\d)/, '');
    const tail = digits.slice(point);
    return sign + integer + (tail ? `.${tail}` : '');
}

function decimalForLocale(options: ICellReplacementOptions): string {
    if (options.decimal === undefined) {
        options.decimal = numfmt.getLocale(options.locale)?.decimal ?? '.';
    }
    return options.decimal;
}

/**
 * Prepare a cell's canonical editable string and populate `spanBuffer` with visible character
 * intervals (or `ALL_VISIBLE_SPANS` when the entire string is editable).
 */
export function prepareCellEdit(
    cell: ICellData,
    pattern: string | undefined,
    options: ICellReplacementOptions,
    findByFormula = false,
    spanBuffer: IVisibleSpanBuffer = SCRATCH_SPAN_BUFFER
): IPreparedCellEdit | null {
    resetVisibleSpans(spanBuffer);
    spanBuffer.count = ALL_VISIBLE_SPANS;
    const serial = getNumericCellValue(cell);
    if (serial === undefined || isTextFormat(pattern)) {
        const text = extractPureValue(cell);
        return text == null ? null : { text };
    }

    if (!pattern || isDefaultFormat(pattern)) {
        const text = typeof cell.v === 'string' && cell.t !== CellValueType.NUMBER ? cell.v : String(serial);
        return { text, generalNumber: true };
    }

    const format = isSafeNumfmtPattern(pattern) ? numfmt.getValueFormatInfo(pattern, serial) : null;
    if (format?.isDuration) {
        const duration = serializeDurationForEdit(serial, pattern, format, decimalForLocale(options), options, spanBuffer, findByFormula);
        return duration && { ...duration, serial, kind: 'duration', durationFormat: format };
    }

    if (format?.isDate) {
        const editPattern = serial >= 0 && numfmt.getDateTimeEditPattern(pattern, serial);
        if (editPattern) {
            const projection = prepareTemporalProjection(
                serial,
                pattern,
                editPattern,
                format,
                options,
                spanBuffer,
                findByFormula
            );
            if (!projection) return null;
            return { text: projection.editText, serial, kind: projection.kind, projection };
        }
        if (!findByFormula) return null;
    }

    return prepareNumberEdit(serial, pattern, format, options, spanBuffer, findByFormula);
}

function prepareNumberEdit(
    serial: number,
    pattern: string,
    format: ReturnType<typeof numfmt.getValueFormatInfo>,
    options: ICellReplacementOptions,
    spanBuffer: IVisibleSpanBuffer,
    findByFormula: boolean
): IPreparedCellEdit | null {
    const decimal = decimalForLocale(options);
    const percent = format?.isPercent;
    const raw = String(serial);
    const input = percent
        ? `${formatDecimalForEdit(serial, PERCENT_DECIMAL_PLACES)}%`
        : format && raw.includes('e') ? formatDecimalForEdit(serial) : raw;
    const text = decimal === '.' ? input : input.replace('.', decimal);
    const edit: IPreparedCellEdit = { text, kind: percent ? 'percent' : undefined };
    if (!findByFormula && format) {
        // Other scales change the place value of every digit.
        if (format.scale !== (percent ? 10 ** PERCENT_DECIMAL_PLACES : 1)) return null;
        const parts = numfmt.formatToParts(pattern, serial, options);
        edit.formattedText = parts.map(({ value }) => value).join('');
        if (format.type === 'general' && parts.length === 1 && parts[0].type === 'general') {
            return edit.formattedText === text ? edit : null;
        }
        if (!limitNumberSpans(text, parts, decimal, spanBuffer)) resetVisibleSpans(spanBuffer);
    }
    return edit;
}

/** Rounding may change the last visible digit and carry into earlier places. */
function matchingFractionEnd(text: string, cursor: number, rendered: string): number {
    let end = cursor;
    while (end - cursor < rendered.length && text[end] === rendered[end - cursor]) {
        end++;
    }
    return end;
}

/** Only digits in the same place may be edited. A literal or group breaks a match. */
function limitNumberSpans(
    text: string,
    parts: ReturnType<typeof numfmt.formatToParts>,
    decimal: string,
    buffer: IVisibleSpanBuffer
): boolean {
    resetVisibleSpans(buffer);
    const start = text.startsWith('-') ? 1 : 0;
    const point = text.indexOf(decimal);
    const integerEnd = point < 0 ? text.replace(/%$/, '').length : point;
    // Align from the decimal point. Padding is synthetic, and # can hide a leading zero.
    const digits = parts.reduce((out, part) => part.type === 'integer' ? out + part.value : out, '');
    if ((digits || '0') !== text.slice(start, integerEnd).padStart(digits.length, '0')) return false;
    const integerStart = integerEnd - digits.length;
    let cursor = integerStart;
    let contiguous = false;
    for (const { type, value } of parts) {
        if (type === 'integer') {
            pushVisibleSpan(buffer, Math.max(cursor, start), cursor + value.length, contiguous && cursor >= start);
            cursor += value.length;
        } else if (type === 'decimal' || type === 'fraction') {
            if (cursor < integerEnd) return false;
            const end = matchingFractionEnd(text, cursor, value);
            pushVisibleSpan(buffer, cursor, end, contiguous);
            if (end < cursor + value.length) break;
            cursor = end;
        } else if (type === 'minusSign' && start && cursor === integerStart) {
            pushVisibleSpan(buffer, 0, start);
        } else if (type === 'percentSign' && text[cursor] === value) {
            pushVisibleSpan(buffer, cursor, cursor + 1, contiguous);
            cursor++;
        } else if (type === 'group' || type === 'literal' || type === 'percentSign') {
            contiguous = false;
            continue;
        } else {
            return false;
        }
        contiguous = true;
    }
    return cursor >= integerEnd && finalizeVisibleSpans(buffer, text.length) !== 0;
}

/** Both search and write revalidate the same display against the current raw cell. */
function prepareMatch(
    cell: ICellData,
    pattern: string | undefined,
    options: ICellReplacementOptions,
    findByFormula: boolean,
    matchesWholeCell: boolean,
    findString: string,
    display?: string
): IPreparedCellEdit | null {
    const edit = prepareCellEdit(cell, pattern, options, findByFormula, SCRATCH_SPAN_BUFFER);
    if (!edit || !findString || (matchesWholeCell && edit.text.length !== findString.length)) return null;
    if (findByFormula) return edit;
    if (!SCRATCH_SPAN_BUFFER.count) return null;
    // General may capitalize the exponent, but must not expose other raw digits.
    if (edit.generalNumber && display === edit.text.toUpperCase()) edit.text = display;
    const expected = edit.projection?.text ?? edit.formattedText ?? edit.text;
    if (display !== undefined && expected !== display) return null;
    if (matchesWholeCell && (expected !== edit.text || SCRATCH_SPAN_BUFFER.count !== ALL_VISIBLE_SPANS)) return null;
    if (edit.kind !== 'duration' || expected === edit.text) return edit;

    const { count, offsets } = SCRATCH_SPAN_BUFFER;
    return count === 1 && edit.text.slice(offsets[0], offsets[1]) === expected ? edit : null;
}

export function canReplaceNumericCell(
    cell: ICellData,
    pattern: string | undefined,
    findString: string,
    expression: RegExp,
    matchesTheWholeCell: boolean,
    findByFormula: boolean,
    options: ICellReplacementOptions,
    display?: string
): boolean {
    const edit = prepareMatch(cell, pattern, options, findByFormula, matchesTheWholeCell, findString, display);
    if (!edit) {
        return false;
    }
    return matchVisibleSpans(edit.projection?.text ?? edit.text, expression, SCRATCH_SPAN_BUFFER);
}

/**
 * Apply a literal replacement to a non-formula, non-rich-text cell and commit the edited
 * string through standard spreadsheet cell-input parsing.
 */
export function replaceCellValue(
    cell: ICellData,
    pattern: string | undefined,
    findString: string,
    replaceString: string,
    expression: RegExp,
    matchesTheWholeCell: boolean,
    findByFormula: boolean,
    options: ICellReplacementOptions,
    visible?: { text: string; pattern: string | undefined }
): ICellData | null {
    const matchPattern = visible ? visible.pattern : pattern;
    const edit = prepareMatch(cell, matchPattern, options, findByFormula, matchesTheWholeCell, findString, visible?.text);
    if (!edit) {
        return null;
    }

    let nextText: string;
    let displayedInput: string;
    let touchedFields: number;
    if (edit.projection && !findByFormula) {
        const temporal = applyTemporalDisplayEdit(edit.projection, replaceString, expression, SCRATCH_SPAN_BUFFER);
        if (!temporal) {
            return null;
        }
        nextText = temporal.text;
        displayedInput = temporal.displayedText;
        touchedFields = temporal.touchedFields;
    } else {
        const replaced = replaceVisibleSpans(edit.text, replaceString, expression, SCRATCH_SPAN_BUFFER);
        if (!replaced) {
            return null;
        }
        nextText = replaced.text;
        displayedInput = replaced.text;
        touchedFields = replaced.touchedFields;
    }
    if (nextText === edit.text) return null;
    const wholeInput = findString.length === edit.text.length && (!edit.projection || edit.projection.text === edit.text);
    const result = buildReplacedCellData(nextText, cell, pattern, edit, options, touchedFields, wholeInput, displayedInput);
    if (edit.kind === 'duration' && !findByFormula && typeof result.v === 'number' && result.v < 0) {
        // A negative result must still represent the same elapsed total after formatting.
        if (!prepareCellEdit(result, matchPattern, options)) return null;
    }
    return isUnchangedValue(cell, result) ? null : result;
}

function isUnchangedValue(cell: ICellData, result: ICellData): boolean {
    if (result.f || result.s || result.v !== cell.v) return false;
    return result.t === cell.t || (cell.t == null && typeof cell.v === 'number' && result.t === CellValueType.NUMBER);
}

function normalizeGeneralOrNumericInput(
    text: string,
    edit: IPreparedCellEdit,
    decimal: string
): string {
    // General displays the raw number with a dot even in regions that use another decimal separator.
    if (edit.generalNumber && decimal !== '.' && Number.isFinite(Number(text))) {
        return text.replace('.', decimal);
    }
    return text;
}

export function buildReplacedCellData(
    text: string,
    cell: ICellData,
    pattern: string | undefined,
    edit: IPreparedCellEdit,
    options: ICellReplacementOptions,
    touchedFields?: number,
    wholeInput = false,
    displayedInput = text
): ICellData {
    if (text === '') {
        return { v: null, f: null, p: null, t: null };
    }
    if (cell.t === CellValueType.FORCE_STRING) {
        return { v: text, t: CellValueType.FORCE_STRING };
    }
    if (isTextFormat(pattern)) {
        return { v: text, t: CellValueType.STRING };
    }
    if (isFormulaString(text)) {
        return { f: text, v: null, t: null };
    }
    if (text.startsWith("'")) {
        return { v: text.slice(1), t: CellValueType.FORCE_STRING };
    }

    const decimal = decimalForLocale(options);

    if (edit.serial !== undefined && edit.durationFormat) {
        const durationSerial = parseDurationReplacement(
            text,
            edit.serial,
            edit.durationFormat,
            decimal,
            edit.text,
            Boolean(edit.hasExactDurationText),
            touchedFields
        );
        if (durationSerial !== undefined) {
            return { v: durationSerial, t: CellValueType.NUMBER };
        }
    } else if (edit.serial !== undefined && edit.projection) {
        const normalized = normalizeTemporalInput(text, edit.projection, decimal, options.locale);
        if (normalized !== null) {
            const temporalSerial = parseTemporalReplacement(
                normalized,
                edit.serial,
                edit.projection,
                decimal,
                options,
                touchedFields
            );
            if (temporalSerial !== undefined) {
                return { v: temporalSerial, t: CellValueType.NUMBER };
            }
        }
        // A failed calendar edit is final. Only a complete new input outside
        // the date layout (e.g. replacing the entire date with 2025) may infer a new type.
        if (edit.kind !== 'time' && (!wholeInput || normalized !== null)) {
            // Preserve the user's separators when the display contains the complete calendar.
            const complete = edit.projection.fields.length === edit.projection.canonical.length;
            return { v: complete ? displayedInput : text, t: CellValueType.STRING };
        }
    }

    return parseGeneralInput(text, cell, pattern, edit, options);
}

function shouldPreserveNumericText(input: string, value: number, existingNumber: boolean): boolean {
    // General input protects long identifiers. An existing fractional number
    // can keep its type when every digit of the edited value round-trips.
    const exactDecimal = existingNumber && !Number.isInteger(value) && String(value) === input;
    return !exactDecimal && willLoseNumericPrecision(input);
}

function parseGeneralInput(
    text: string,
    cell: ICellData,
    pattern: string | undefined,
    edit: IPreparedCellEdit,
    options: ICellReplacementOptions
): ICellData {
    const boolean = numfmt.parseBool(text, options);
    if (boolean) {
        return { v: boolean.v ? 1 : 0, t: CellValueType.BOOLEAN };
    }

    const decimal = decimalForLocale(options);
    const input = normalizeGeneralOrNumericInput(text, edit, decimal);
    const parsed = getNumfmtParseValueFilter(input, options);
    if (parsed && typeof parsed.v === 'number' && Number.isFinite(parsed.v)) {
        const numeric = input.replace(decimal, '.');
        const existingNumber = getNumericCellValue(cell) !== undefined && !cell.f;
        if (!parsed.z && isDefaultFormat(pattern) && shouldPreserveNumericText(numeric, parsed.v, existingNumber)) {
            return { v: text, t: CellValueType.FORCE_STRING };
        }
        let value = existingNumber && !parsed.z ? parsed.v : stripErrorMargin(parsed.v, WRITE_SIGNIFICANT_DIGITS);
        if (edit.kind === 'percent' && /^-?\d+(?:\.\d+)?%$/.test(numeric)) {
            // Parse the scaled decimal in one step to avoid a second floating-point rounding.
            value = Number(`${numeric.slice(0, -1)}e-${PERCENT_DECIMAL_PLACES}`);
        }
        const data: ICellData = { v: value, t: CellValueType.NUMBER };
        if (parsed.z) {
            const type = numfmt.getFormatInfo(parsed.z).type;
            if (type !== edit.kind && (!pattern || !isSafeNumfmtPattern(pattern) || type !== numfmt.getValueFormatInfo(pattern, value)?.type)) {
                data.s = { n: { pattern: parsed.z } };
            }
        }
        return data;
    }

    return { v: text, t: CellValueType.STRING };
}

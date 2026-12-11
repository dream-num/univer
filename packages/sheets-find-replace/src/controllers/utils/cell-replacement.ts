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
import type { FormatDescriptorCache } from './format-descriptor';
import type { IVisibleSpanBuffer } from './visible-spans';
import { parseDurationReplacement, serializeDurationForEdit } from './duration-edit';
import {
    FMT_HAS_ALPHA_BIT,
    FMT_KIND_DURATION,
    FMT_KIND_NUMBER,
    FMT_KIND_PERCENT,
    FMT_KIND_TEMPORAL,
    getFormatKind,
    hasFormatAlpha,
    isSafeNumfmtPattern,
    resolveTemporalEditPattern,
    selectCompiledSection,
} from './format-descriptor';
import {
    formatTemporalEditText,
    normalizeTemporalInput,
    parseTemporalReplacement,
    populateTemporalVisibleSpans,
    stripExpandedHiddenPrefixes,
} from './temporal-edit';
import {
    ALL_VISIBLE_SPANS,
    createVisibleSpanBuffer,
    matchVisibleSpans,
    replaceVisibleSpans,
    resetVisibleSpans,
} from './visible-spans';

const EDIT_SIGNIFICANT_DIGITS = 15;
const WRITE_SIGNIFICANT_DIGITS = 16;

// Synchronous scratch buffer shared across single-cell match/replace calls to avoid per-cell GC.
const SCRATCH_SPAN_BUFFER = createVisibleSpanBuffer();

export interface ICellReplacementOptions {
    locale: INumfmtLocaleTag;
    dateSystem: DateSystem;
    region: string;
    decimal?: string;
    sections: FormatDescriptorCache;
    lastParsedDate?: { text: string; serial: number | undefined; includesTime: boolean };
}

export interface IPreparedCellEdit {
    text: string;
    generalNumber?: boolean;
    serial?: number;
    kind?: 'date' | 'time' | 'datetime' | 'duration' | 'percent';
    flags: number;
    dateOrder: number;
    hiddenPrefixCount: number;
    hasExactDurationText?: boolean;
}

export function extractPureValue(cell: ICellData): string | null {
    return cell.p?.body?.dataStream ?? (cell.v == null ? null : getDisplayValueFromCell(cell));
}

export function getNumericCellValue(cell: ICellData): number | undefined {
    if (
        cell.p ||
        cell.t === CellValueType.BOOLEAN ||
        cell.t === CellValueType.FORCE_STRING ||
        cell.t === CellValueType.STRING
    ) {
        return undefined;
    }

    // Existing workbooks can store a number as a string with an explicit NUMBER type.
    if (typeof cell.v === 'number' || (cell.t === CellValueType.NUMBER && typeof cell.v === 'string' && cell.v.trim())) {
        const serial = Number(cell.v);
        return Number.isFinite(serial) ? serial : undefined;
    }
    return undefined;
}

function formatFloatForEdit(value: number): string {
    const raw = String(value);
    return raw.length <= EDIT_SIGNIFICANT_DIGITS ? raw : String(stripErrorMargin(value, EDIT_SIGNIFICANT_DIGITS));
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
// Cohesive single-pass dispatcher across cell value types; splitting would scatter span-buffer setup.
// eslint-disable-next-line max-lines-per-function, complexity
export function prepareCellEdit(
    cell: ICellData,
    pattern: string | undefined,
    options: ICellReplacementOptions,
    findByFormula = false,
    spanBuffer: IVisibleSpanBuffer = SCRATCH_SPAN_BUFFER
): IPreparedCellEdit | null {
    const serial = getNumericCellValue(cell);
    if (serial === undefined || isTextFormat(pattern)) {
        const text = extractPureValue(cell);
        if (text == null) {
            return null;
        }
        resetVisibleSpans(spanBuffer);
        spanBuffer.count = ALL_VISIBLE_SPANS;
        return { text, flags: FMT_HAS_ALPHA_BIT, dateOrder: 0, hiddenPrefixCount: 0 };
    }

    if (isDefaultFormat(pattern)) {
        resetVisibleSpans(spanBuffer);
        spanBuffer.count = ALL_VISIBLE_SPANS;
        return {
            text: formatFloatForEdit(serial),
            generalNumber: true,
            flags: FMT_KIND_NUMBER,
            dateOrder: 0,
            hiddenPrefixCount: 0,
        };
    }

    const section = pattern ? selectCompiledSection(pattern, serial, options.sections) : undefined;
    const decimal = decimalForLocale(options);
    const sectionKind = section ? getFormatKind(section.flags) : FMT_KIND_NUMBER;

    if (section && sectionKind === FMT_KIND_TEMPORAL && pattern && serial >= 0) {
        const temporal = resolveTemporalEditPattern(pattern, serial, section);
        if (temporal) {
            const text = formatTemporalEditText(serial, temporal.kind, temporal.editPattern, section, options);
            const hiddenPrefixCount = populateTemporalVisibleSpans(
                text,
                temporal.editPattern,
                section,
                decimal,
                spanBuffer
            );
            if (findByFormula) {
                spanBuffer.count = ALL_VISIBLE_SPANS;
            }
            return {
                text,
                serial,
                kind: temporal.kind,
                flags: section.flags,
                dateOrder: temporal.dateOrder,
                hiddenPrefixCount: findByFormula ? 0 : hiddenPrefixCount,
            };
        }
    }

    if (section && sectionKind === FMT_KIND_DURATION) {
        const { text, hasExactDurationText } = serializeDurationForEdit(
            serial,
            section.flags,
            decimal,
            options,
            spanBuffer,
            findByFormula
        );
        if (findByFormula) {
            spanBuffer.count = ALL_VISIBLE_SPANS;
        }
        return {
            text,
            serial,
            kind: 'duration',
            flags: section.flags,
            dateOrder: 0,
            hiddenPrefixCount: 0,
            hasExactDurationText,
        };
    }

    if (section && sectionKind === FMT_KIND_PERCENT) {
        const text = `${formatFloatForEdit(serial * 100)}%`;
        resetVisibleSpans(spanBuffer);
        spanBuffer.count = ALL_VISIBLE_SPANS;
        return {
            text: decimal === '.' ? text : text.replace('.', decimal),
            kind: 'percent',
            flags: FMT_KIND_PERCENT,
            dateOrder: 0,
            hiddenPrefixCount: 0,
        };
    }

    const text = formatFloatForEdit(serial);
    resetVisibleSpans(spanBuffer);
    spanBuffer.count = ALL_VISIBLE_SPANS;
    return {
        text: decimal === '.' ? text : text.replace('.', decimal),
        flags: FMT_KIND_NUMBER,
        dateOrder: 0,
        hiddenPrefixCount: 0,
    };
}

/**
 * Determine whether a numeric cell is replaceable under the current search query.
 * Reuses the module-level `Int32Array` span buffer with zero intermediate segment allocations.
 */
export function canReplaceNumericCell(
    cell: ICellData,
    pattern: string | undefined,
    findString: string,
    caseSensitive: boolean,
    matchesTheWholeCell: boolean,
    findByFormula: boolean,
    options: ICellReplacementOptions
): boolean {
    const edit = prepareCellEdit(cell, pattern, options, findByFormula, SCRATCH_SPAN_BUFFER);
    if (!edit) {
        return false;
    }
    const hasAlpha = hasFormatAlpha(edit.flags);
    return matchVisibleSpans(
        edit.text,
        findString,
        caseSensitive,
        matchesTheWholeCell,
        hasAlpha,
        SCRATCH_SPAN_BUFFER
    );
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
    caseSensitive: boolean,
    matchesTheWholeCell: boolean,
    findByFormula: boolean,
    options: ICellReplacementOptions
): ICellData | null {
    const edit = prepareCellEdit(cell, pattern, options, findByFormula, SCRATCH_SPAN_BUFFER);
    if (!edit) {
        return null;
    }

    const hasAlpha = hasFormatAlpha(edit.flags);
    const replaced = replaceVisibleSpans(
        edit.text,
        findString,
        replaceString,
        expression,
        caseSensitive,
        matchesTheWholeCell,
        hasAlpha,
        SCRATCH_SPAN_BUFFER
    );
    if (!replaced) {
        return null;
    }

    let nextText = replaced.text;
    if (!findByFormula && !matchesTheWholeCell && edit.hiddenPrefixCount > 0) {
        nextText = stripExpandedHiddenPrefixes(
            edit.text,
            nextText,
            edit.hiddenPrefixCount,
            SCRATCH_SPAN_BUFFER,
            replaceString,
            expression
        );
    }

    return buildReplacedCellData(nextText, cell, pattern, edit, options, replaced.touchedFields);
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

// Cohesive standard cell-input commit pipeline matching Excel/Univer precedence order.
// eslint-disable-next-line complexity
export function buildReplacedCellData(
    text: string,
    cell: ICellData,
    pattern: string | undefined,
    edit: IPreparedCellEdit,
    options: ICellReplacementOptions,
    touchedFields?: number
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

    if (edit.serial !== undefined && edit.kind === 'duration') {
        const durationSerial = parseDurationReplacement(
            text,
            edit.serial,
            edit.flags,
            decimal,
            edit.text,
            Boolean(edit.hasExactDurationText),
            touchedFields
        );
        if (durationSerial !== undefined) {
            return { v: durationSerial, t: CellValueType.NUMBER };
        }
    } else if (edit.serial !== undefined && (edit.kind === 'date' || edit.kind === 'time' || edit.kind === 'datetime')) {
        const normalized = normalizeTemporalInput(text, edit.dateOrder, edit.flags, decimal, options.locale);
        const temporalSerial = parseTemporalReplacement(
            normalized,
            edit.serial,
            edit.kind,
            edit.dateOrder,
            edit.flags,
            decimal,
            edit.text,
            options,
            touchedFields
        );
        if (temporalSerial !== undefined) {
            return { v: temporalSerial, t: CellValueType.NUMBER };
        }
    }

    const boolean = numfmt.parseBool(text, options);
    if (boolean) {
        return { v: boolean.v ? 1 : 0, t: CellValueType.BOOLEAN };
    }

    const input = normalizeGeneralOrNumericInput(text, edit, decimal);
    const parsed = getNumfmtParseValueFilter(input, options);
    if (parsed && typeof parsed.v === 'number' && Number.isFinite(parsed.v)) {
        if (!parsed.z && isDefaultFormat(pattern) && willLoseNumericPrecision(text.replace(decimal, '.'))) {
            return { v: text, t: CellValueType.FORCE_STRING };
        }
        const data: ICellData = { v: stripErrorMargin(parsed.v, WRITE_SIGNIFICANT_DIGITS), t: CellValueType.NUMBER };
        if (parsed.z) {
            const type = numfmt.getFormatInfo(parsed.z).type;
            if (type !== edit.kind && (!pattern || !isSafeNumfmtPattern(pattern) || type !== numfmt.getFormatInfo(pattern).type)) {
                data.s = { n: { pattern: parsed.z } };
            }
        }
        return data;
    }

    return { v: text, t: CellValueType.STRING };
}

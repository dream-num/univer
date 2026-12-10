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

import type {
    DateSystem,
    ICellData,
    ICellDataForSheetInterceptor,
    ICellInterceptor,
    INumfmtLocaleTag,
    Nullable,
    Workbook,
    Worksheet,
} from '@univerjs/core';
import type { INumfmtService } from '@univerjs/sheets';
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

const SECONDS_PER_DAY = 24 * 60 * 60;
const MILLISECONDS_PER_SECOND = 1000;
const EDIT_STYLE_INTERCEPTOR_KEY = 'sheets-find-replace.edit-style';
// Match the spreadsheet editor's floating-point error margin without a formula-engine dependency.
const EDIT_SIGNIFICANT_DIGITS = 12;
const SPREADSHEET_SIGNIFICANT_DIGITS = 15;
const FLOAT_ERROR_TOLERANCE = 1e-10;

type NumericKind = 'number' | 'percent' | 'duration' | 'temporal';
type TemporalKind = 'date' | 'time' | 'datetime';

interface IFormatSection {
    kind: NumericKind;
    condition?: (serial: number) => boolean;
    text: boolean;
    fractionalSeconds: boolean;
    temporalFormat?: ITemporalFormat | null;
}

interface ITemporalFormat {
    kind: TemporalKind;
    pattern: string;
    lastDay?: { serial: number; text: string };
}

export interface ICellReplacementOptions {
    locale: INumfmtLocaleTag;
    dateSystem: DateSystem;
    region: string;
    decimal?: string;
    sections: Map<string, IFormatSection[]>;
    lastParsedDate?: { text: string; serial: number | undefined; includesTime: boolean };
}

interface IReplaceableCellEdit {
    text: string;
    generalNumber?: boolean;
    serial?: number;
    kind?: TemporalKind | 'duration' | 'percent';
    editPattern?: string;
    fractionalSeconds?: boolean;
}

function getSemanticCell(
    worksheet: Worksheet,
    row: number,
    column: number,
    rawCell: ICellData,
    displayedCell?: ICellDataForSheetInterceptor
): Nullable<ICellDataForSheetInterceptor> {
    if (
        displayedCell &&
        displayedCell.s === rawCell.s &&
        displayedCell.themeStyle === undefined &&
        displayedCell.interceptorStyle === undefined
    ) {
        return rawCell;
    }
    return worksheet.getCellWithFilteredInterceptors(
        row,
        column,
        EDIT_STYLE_INTERCEPTOR_KEY,
        (interceptor: ICellInterceptor<unknown, unknown>) => !interceptor.displayOnly
    );
}

function getInheritedNumberFormat(
    worksheet: Worksheet,
    row: number,
    column: number,
    cell: ICellDataForSheetInterceptor
): string | undefined {
    const tableFormat = cell.themeStyle?.n;
    if (tableFormat !== undefined) {
        return cell.interceptorStyle?.n !== undefined ? cell.interceptorStyle.n?.pattern : tableFormat?.pattern;
    }

    if (
        typeof worksheet.getRowStyle === 'function' &&
        worksheet.getRowStyle(row)?.n === undefined &&
        worksheet.getColumnStyle(column)?.n === undefined &&
        worksheet.getDefaultCellStyleInternal()?.n === undefined
    ) {
        return undefined;
    }

    const inherited = worksheet.getComposedCellStyleByCellData(row, column, undefined).n?.pattern;
    return isTextFormat(inherited) ? inherited : undefined;
}

export function getEffectiveNumberFormat(
    workbook: Workbook,
    worksheet: Worksheet,
    numfmtService: INumfmtService,
    row: number,
    column: number,
    rawCell: ICellData,
    displayedCell?: ICellDataForSheetInterceptor
): string | undefined {
    const cell = getSemanticCell(worksheet, row, column, rawCell, displayedCell);
    if (!cell) {
        return undefined;
    }

    const directFormat = workbook.getStyles().get(cell.s)?.n;
    if (directFormat !== undefined) {
        return directFormat?.pattern;
    }

    const legacy = numfmtService.getValue(workbook.getUnitId(), worksheet.getSheetId(), row, column);
    return legacy?.pattern ?? getInheritedNumberFormat(worksheet, row, column, cell);
}

function conditionMatches(operator: string, operand: number): (value: number) => boolean {
    switch (operator) {
        case '<': return (value) => value < operand;
        case '<=': return (value) => value <= operand;
        case '>': return (value) => value > operand;
        case '>=': return (value) => value >= operand;
        case '=': return (value) => value === operand;
        case '<>': return (value) => value !== operand;
        default: return () => false;
    }
}

function readFormatSection(tokens: numfmt.FormatToken[]): IFormatSection {
    const { AMPM, CONDITION, DATETIME, DURATION, PERCENT, POINT, TEXT, ZERO } = numfmt.tokenTypes;
    const condition = tokens.find((token) => token.type === CONDITION);
    let kind: NumericKind = 'number';
    if (tokens.some((token) => token.type === DURATION)) {
        kind = 'duration';
    } else if (tokens.some((token) => token.type === DATETIME || token.type === AMPM)) {
        kind = 'temporal';
    } else if (tokens.some((token) => token.type === PERCENT)) {
        kind = 'percent';
    }

    return {
        kind,
        condition: condition ? conditionMatches(condition.value[0], Number.parseFloat(condition.value[1])) : undefined,
        text: tokens.some((token) => token.type === TEXT),
        fractionalSeconds: kind === 'temporal' && tokens.some((token, index) => (
            token.type === POINT && tokens[index + 1]?.type === ZERO && /^s+$/i.test(tokens[index - 1]?.value)
        )),
    };
}

function isSafeNumfmtPattern(pattern: string): boolean {
    return !isDefaultFormat(pattern) && !(pattern in Object.prototype) && numfmt.isValidFormat(pattern);
}

function getNumericSections(pattern: string, cache: ICellReplacementOptions['sections']): IFormatSection[] {
    const cached = cache.get(pattern);
    if (cached) {
        return cached;
    }

    const sections: IFormatSection[] = [];
    if (isSafeNumfmtPattern(pattern)) {
        let tokens: numfmt.FormatToken[] = [];
        for (const token of numfmt.tokenize(pattern)) {
            if (token.type === numfmt.tokenTypes.BREAK) {
                sections.push(readFormatSection(tokens));
                tokens = [];
            } else {
                tokens.push(token);
            }
        }
        sections.push(readFormatSection(tokens));
    }

    // Follow Core's conditional/sign selection. A short non-conditional format can reserve any section for text.
    let numericSections = sections.slice(0, 3);
    if (sections.some((section) => section.condition)) {
        numericSections[0].condition ??= (serial) => serial > 0;
    } else {
        if (sections.length < 4) {
            numericSections = numericSections.filter((section) => !section.text);
        }
        if (numericSections.length > 1) {
            // The first section also applies to zero when there is no explicit zero section.
            numericSections[0].condition = (serial) => serial > 0 || (serial === 0 && numericSections.length === 2);
            numericSections[1].condition = (serial) => serial < 0;
        }
    }

    cache.set(pattern, numericSections);
    return numericSections;
}

export function extractPureValue(cell: ICellData): string | null {
    return cell.p?.body?.dataStream ?? (cell.v == null ? null : getDisplayValueFromCell(cell));
}

export function getNumericCellValue(cell: ICellData): number | undefined {
    if (cell.p || cell.t === CellValueType.BOOLEAN || cell.t === CellValueType.FORCE_STRING || cell.t === CellValueType.STRING) {
        return undefined;
    }

    // Existing workbooks can store a number as a string with an explicit NUMBER type.
    if (typeof cell.v === 'number' || (cell.t === CellValueType.NUMBER && typeof cell.v === 'string' && cell.v.trim())) {
        const serial = Number(cell.v);
        return Number.isFinite(serial) ? serial : undefined;
    }
}

function stripFloatError(value: number): number {
    const digits = Math.floor(Math.abs(value)).toString().length;
    const rounded = digits < EDIT_SIGNIFICANT_DIGITS ? Number(value.toPrecision(EDIT_SIGNIFICANT_DIGITS)) : value;
    if (Math.abs(value - rounded) < FLOAT_ERROR_TOLERANCE) {
        return rounded;
    }
    return digits < SPREADSHEET_SIGNIFICANT_DIGITS ? Number(value.toPrecision(SPREADSHEET_SIGNIFICANT_DIGITS)) : value;
}

function formatFloatForEdit(value: number): string {
    const raw = String(value);
    return raw.length <= EDIT_SIGNIFICANT_DIGITS ? raw : String(stripFloatError(value));
}

function decimalForLocale(options: ICellReplacementOptions): string {
    if (options.decimal === undefined) {
        options.decimal = numfmt.getLocale(options.locale)?.decimal ?? '.';
    }
    return options.decimal;
}

function serializeDuration(serial: number, decimal: string): string {
    const total = Math.round(Math.abs(serial) * SECONDS_PER_DAY * MILLISECONDS_PER_SECOND);
    const hours = Math.floor(total / (3600 * MILLISECONDS_PER_SECOND));
    const minutes = Math.floor(total / (60 * MILLISECONDS_PER_SECOND)) % 60;
    const seconds = Math.floor(total / MILLISECONDS_PER_SECOND) % 60;
    const milliseconds = total % MILLISECONDS_PER_SECOND;
    const fraction = milliseconds ? decimal + String(milliseconds).padStart(3, '0').replace(/0+$/, '') : '';
    return `${serial < 0 ? '-' : ''}${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}${fraction}`;
}

function getTemporalFormat(pattern: string, serial: number): ITemporalFormat | null {
    try {
        // Use Core's canonical editor pattern for the selected section with a 24-hour clock.
        const editPattern = numfmt.getDateTimeEditPattern(pattern, serial)?.replace(/^(?:AM\/PM|A\/P) | (?:AM\/PM|A\/P)$/i, '');
        if (editPattern) {
            const kind = numfmt.getFormatInfo(editPattern).type;
            if (kind === 'date' || kind === 'time' || kind === 'datetime') {
                return { kind, pattern: editPattern };
            }
        }
    } catch {
        return null;
    }
    return null;
}

function serializeTemporal(
    serial: number,
    temporal: ITemporalFormat,
    fractionalSeconds: boolean,
    options: ICellReplacementOptions
): string {
    if (temporal.kind === 'date') {
        // Date-only text is independent of the hidden time. Keep one day per section during this operation.
        const day = Math.floor(serial);
        if (temporal.lastDay?.serial !== day) {
            temporal.lastDay = { serial: day, text: numfmt.format(temporal.pattern, day, options) };
        }
        return temporal.lastDay.text;
    }

    if (!fractionalSeconds) {
        return numfmt.format(temporal.pattern, serial, options);
    }

    const text = numfmt.format(`${temporal.pattern}.000`, serial, options);
    const decimal = decimalForLocale(options);
    const decimalIndex = text.lastIndexOf(decimal);
    if (decimalIndex < 0) {
        return text;
    }
    const fraction = text.slice(decimalIndex + decimal.length).replace(/0+$/, '');
    return fraction ? text.slice(0, decimalIndex + decimal.length) + fraction : text.slice(0, decimalIndex);
}

function selectNumericSection(
    pattern: string,
    serial: number,
    cache: ICellReplacementOptions['sections']
): IFormatSection | undefined {
    const sections = getNumericSections(pattern, cache);
    if (sections.length === 1 && !sections[0].condition) {
        return sections[0];
    }
    for (let index = 0; index < sections.length; index++) {
        const section = sections[index];
        if (!section.condition || section.condition(serial)) {
            return section;
        }
    }
    return undefined;
}

export function getEditableNumericText(
    cell: ICellData,
    serial: number,
    pattern: string | undefined,
    options: ICellReplacementOptions
): string | null {
    if (isTextFormat(pattern)) {
        return extractPureValue(cell);
    }
    if (isDefaultFormat(pattern)) {
        return formatFloatForEdit(serial);
    }

    const section = pattern ? selectNumericSection(pattern, serial, options.sections) : undefined;
    if (section?.kind === 'temporal' && pattern && serial >= 0) {
        if (section.temporalFormat === undefined) {
            section.temporalFormat = getTemporalFormat(pattern, serial);
        }
        const temporal = section.temporalFormat;
        if (temporal) {
            return serializeTemporal(serial, temporal, section.fractionalSeconds, options);
        }
    }

    const decimal = decimalForLocale(options);
    if (section?.kind === 'duration') {
        return serializeDuration(serial, decimal);
    }
    if (section?.kind === 'percent') {
        const text = `${formatFloatForEdit(serial * 100)}%`;
        return decimal === '.' ? text : text.replace('.', decimal);
    }
    const text = formatFloatForEdit(serial);
    return decimal === '.' ? text : text.replace('.', decimal);
}

export function serializeCellForReplace(
    cell: ICellData,
    pattern: string | undefined,
    options: ICellReplacementOptions
): IReplaceableCellEdit | null {
    const serial = getNumericCellValue(cell);
    if (serial === undefined || isTextFormat(pattern)) {
        const text = extractPureValue(cell);
        return text == null ? null : { text };
    }

    if (isDefaultFormat(pattern)) {
        return { text: formatFloatForEdit(serial), generalNumber: true };
    }

    const section = pattern ? selectNumericSection(pattern, serial, options.sections) : undefined;
    if (section?.kind === 'temporal' && pattern && serial >= 0) {
        if (section.temporalFormat === undefined) {
            section.temporalFormat = getTemporalFormat(pattern, serial);
        }
        const temporal = section.temporalFormat;
        if (temporal) {
            return {
                text: serializeTemporal(serial, temporal, section.fractionalSeconds, options),
                kind: temporal.kind,
                serial,
                editPattern: temporal.pattern,
                fractionalSeconds: section.fractionalSeconds,
            };
        }
    }

    const decimal = decimalForLocale(options);
    if (section?.kind === 'duration') {
        return { text: serializeDuration(serial, decimal), kind: 'duration', serial };
    }
    if (section?.kind === 'percent') {
        const text = `${formatFloatForEdit(serial * 100)}%`;
        return { text: decimal === '.' ? text : text.replace('.', decimal), kind: 'percent' };
    }
    const text = formatFloatForEdit(serial);
    return { text: decimal === '.' ? text : text.replace('.', decimal) };
}

function parseDuration(text: string): number | undefined {
    const match = /^\s*([+-])?(\d+):([0-5]?\d):([0-5]?\d)(\.\d{1,10})?\s*$/.exec(text);
    if (match) {
        const [, sign, hours, minutes, seconds, fraction] = match;
        const serial = (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(fraction ?? 0)) / SECONDS_PER_DAY;
        if (Number.isFinite(serial)) {
            return sign === '-' ? -serial : serial;
        }
    }
}

function normalizeCalendarInput(text: string, pattern: string | undefined): string {
    // When the edit pattern specifies day/month order, keep that order even in locales that prefer the reverse.
    if (!pattern || pattern.startsWith('y')) {
        return text;
    }
    const match = /^(\d{1,2})([-/])(\d{1,2})\2(\d{4})(?=\s|$)/.exec(text);
    if (!match) {
        return text;
    }
    const [, first, sep, second, year] = match;
    const [month, day] = pattern.startsWith('d') ? [second, first] : [first, second];
    return `${year}${sep}${month}${sep}${day}${text.slice(match[0].length)}`;
}

function preserveUneditedSubseconds(parsedTime: number, originalTime: number, text: string): number {
    if (/\.\d/.test(text) || !/:\d{1,2}:\d{1,2}/.test(text)) {
        return parsedTime;
    }

    const rawOriginalSeconds = originalTime * SECONDS_PER_DAY;
    const roundedOriginalSeconds = Math.round(rawOriginalSeconds);
    const subsecondDelta = rawOriginalSeconds - roundedOriginalSeconds;
    if (subsecondDelta === 0) {
        return parsedTime;
    }

    const originalDisplayedTotalSeconds = roundedOriginalSeconds % SECONDS_PER_DAY;
    const parsedTotalSeconds = Math.round(parsedTime * SECONDS_PER_DAY) % SECONDS_PER_DAY;
    if (parsedTotalSeconds === originalDisplayedTotalSeconds) {
        return originalTime;
    }
    if (parsedTotalSeconds % 60 !== originalDisplayedTotalSeconds % 60) {
        return parsedTime;
    }

    const adjustedSeconds = parsedTotalSeconds + subsecondDelta;
    if (adjustedSeconds < 0 || adjustedSeconds >= SECONDS_PER_DAY) {
        return parsedTime;
    }
    return adjustedSeconds / SECONDS_PER_DAY;
}

function parseTemporalValue(text: string, edit: IReplaceableCellEdit, options: ICellReplacementOptions): number | undefined {
    const { serial, kind } = edit;
    if (serial === undefined || kind === undefined) {
        return undefined;
    }

    if (kind === 'duration') {
        return parseDuration(text);
    }
    const originalDay = Math.floor(serial);
    const originalTime = serial - originalDay;
    if (kind === 'time') {
        const time = numfmt.parseTime(text, options)?.v;
        if (time === undefined) {
            return undefined;
        }
        // Calendar conversion would normalize the fictitious leap day with serial 60.
        const adjustedTime = edit.fractionalSeconds ? time : preserveUneditedSubseconds(time, originalTime, text);
        return originalDay + adjustedTime;
    }

    // Repeated edits to the same date can share validation without retaining every unique input.
    if (options.lastParsedDate?.text !== text) {
        const parsed = numfmt.parseDate(text, options);
        const includesTime = !!parsed?.z && numfmt.getFormatInfo(parsed.z).type === 'datetime';
        options.lastParsedDate = {
            text,
            serial: parsed?.v,
            includesTime,
        };
    }
    const { serial: date, includesTime } = options.lastParsedDate;
    if (date !== undefined) {
        if (kind === 'date' && !includesTime) {
            return date + originalTime;
        }
        if (kind === 'datetime' && !edit.fractionalSeconds && includesTime) {
            const parsedDay = Math.floor(date);
            const parsedTime = date - parsedDay;
            return parsedDay + preserveUneditedSubseconds(parsedTime, originalTime, text);
        }
        return date;
    }
}

function normalizeInput(text: string, edit: IReplaceableCellEdit, decimal: string): string {
    // General displays the raw number with a dot even in regions that use another decimal separator.
    if (edit.generalNumber && decimal !== '.' && Number.isFinite(Number(text))) {
        return text.replace('.', decimal);
    }

    const calendarText = normalizeCalendarInput(text, edit.editPattern);
    const colon = calendarText.indexOf(':');
    if (colon < 0 || decimal === '.') {
        return calendarText;
    }
    return calendarText.slice(0, colon) + calendarText.slice(colon).replace(decimal, '.');
}

export function buildReplacedCellData(
    text: string,
    cell: ICellData,
    pattern: string | undefined,
    edit: IReplaceableCellEdit,
    options: ICellReplacementOptions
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

    const decimal = decimalForLocale(options);
    const input = normalizeInput(text, edit, decimal);
    const temporalValue = parseTemporalValue(input, edit, options);
    if (temporalValue !== undefined) {
        return { v: temporalValue, t: CellValueType.NUMBER };
    }

    const boolean = numfmt.parseBool(text, options);
    if (boolean) {
        return { v: boolean.v ? 1 : 0, t: CellValueType.BOOLEAN };
    }

    const parsed = getNumfmtParseValueFilter(input, options);
    if (parsed && typeof parsed.v === 'number' && Number.isFinite(parsed.v)) {
        if (!parsed.z && isDefaultFormat(pattern) && willLoseNumericPrecision(text.replace(decimal, '.'))) {
            return { v: text, t: CellValueType.FORCE_STRING };
        }
        const data: ICellData = { v: stripFloatError(parsed.v), t: CellValueType.NUMBER };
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

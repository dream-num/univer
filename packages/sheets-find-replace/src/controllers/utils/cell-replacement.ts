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
import type { SheetsNumfmtCellContentController } from '@univerjs/sheets-numfmt';
import {
    CellValueType,
    getDisplayValueFromCell,
    getNumfmtParseValueFilter,
    isDefaultFormat,
    isFormulaString,
    isTextFormat,
    numfmt,
    regexp,
    willLoseNumericPrecision,
} from '@univerjs/core';
import { stripErrorMargin } from '@univerjs/engine-formula';

const SECONDS_PER_DAY = 24 * 60 * 60;
const MILLISECONDS_PER_SECOND = 1000;
const EDIT_STYLE_INTERCEPTOR_KEY = 'sheets-find-replace.edit-style';
const EDIT_SIGNIFICANT_DIGITS = 12;
const WRITE_SIGNIFICANT_DIGITS = 16;

type NumericKind = 'number' | 'percent' | 'duration' | 'temporal';
type TemporalKind = 'date' | 'time' | 'datetime';
type TemporalField = 'year' | 'month' | 'day' | 'hours' | 'minutes' | 'seconds' | 'fractionalSeconds' | 'meridiem';

export interface IEditSegment {
    text: string;
    visible: boolean;
}

interface ITemporalSegmentSplitter {
    expression: RegExp;
    groupVisible: readonly boolean[];
}

interface IFormatSection {
    kind: NumericKind;
    condition?: (serial: number) => boolean;
    text: boolean;
    fractionalSeconds: boolean;
    visibleFields: ReadonlySet<TemporalField>;
    temporalFormat?: ITemporalFormat | null;
}

interface ITemporalFormat {
    kind: TemporalKind;
    pattern: string;
    splitter: ITemporalSegmentSplitter | null;
    lastDay?: { serial: number; text: string; segments?: readonly IEditSegment[] };
}

export interface ICellReplacementOptions {
    locale: INumfmtLocaleTag;
    dateSystem: DateSystem;
    region: string;
    decimal?: string;
    sections: Map<string, IFormatSection[]>;
    lastParsedDate?: { text: string; serial: number | undefined; includesTime: boolean };
}

export interface IReplaceableCellEdit {
    text: string;
    segments?: readonly IEditSegment[];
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

function getInheritedTextFormat(
    worksheet: Worksheet,
    row: number,
    column: number
): string | undefined {
    if (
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
    displayedCell?: ICellDataForSheetInterceptor,
    numfmtController?: SheetsNumfmtCellContentController
): string | undefined {
    const cell = getSemanticCell(worksheet, row, column, rawCell, displayedCell);
    if (!cell) {
        return undefined;
    }

    const resolved = numfmtController
        ? numfmtController.getNumfmtValue(cell, {
            unitId: workbook.getUnitId(),
            subUnitId: worksheet.getSheetId(),
            row,
            col: column,
            workbook,
            worksheet,
        })
        : workbook.getStyles().get(cell.s)?.n ?? numfmtService.getValue(workbook.getUnitId(), worksheet.getSheetId(), row, column);
    if (resolved?.pattern !== undefined) {
        return resolved.pattern;
    }
    if (cell.themeStyle?.n !== undefined || workbook.getStyles().get(cell.s)?.n === null) {
        return undefined;
    }
    return getInheritedTextFormat(worksheet, row, column);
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

function hasFractionalSeconds(tokens: numfmt.FormatToken[], index: number): boolean {
    const { POINT, ZERO } = numfmt.tokenTypes;
    return tokens[index + 1]?.type === POINT && tokens[index + 2]?.type === ZERO;
}

function getDurationUnitField(unit: string): TemporalField | undefined {
    if (unit === 'h') return 'hours';
    if (unit === 'm') return 'minutes';
    if (unit === 's') return 'seconds';
    return undefined;
}

function applyDateTimeToken(
    code: string,
    tokens: numfmt.FormatToken[],
    index: number,
    visible: Set<TemporalField>,
    state: { previous?: { field?: TemporalField; available: boolean }; pendingMonth: boolean; numericMonthCount: number }
): void {
    const first = code[0];
    if (first === 'y' || first === 'e' || first === 'd' || first === 'h') {
        const field: TemporalField = first === 'd' ? 'day' : first === 'h' ? 'hours' : 'year';
        if (first !== 'd' || code.length <= 2) {
            visible.add(field);
        }
        state.previous = { field, available: first === 'h' };
        state.pendingMonth = false;
        return;
    }
    if (first === 's') {
        visible.add('seconds');
        if (hasFractionalSeconds(tokens, index)) {
            visible.add('fractionalSeconds');
        }
        if (state.pendingMonth) {
            state.numericMonthCount--;
            visible.add('minutes');
            state.pendingMonth = false;
            state.previous = { field: 'seconds', available: false };
        } else {
            state.previous = { field: 'seconds', available: state.previous?.field !== 'minutes' };
        }
        return;
    }
    if (first === 'm') {
        if (code.length > 2) {
            // Month names/initials (mmm/mmmm/mmmmm) are not numeric digits in the edit text.
            state.previous = { field: 'month', available: false };
            state.pendingMonth = false;
            return;
        }
        if (state.previous?.available && (state.previous.field === 'hours' || state.previous.field === 'seconds')) {
            visible.add('minutes');
            state.previous = { field: 'minutes', available: false };
            state.pendingMonth = false;
            return;
        }
        state.numericMonthCount++;
        state.pendingMonth = true;
        state.previous = { field: 'month', available: true };
    }
}

function collectVisibleFields(tokens: numfmt.FormatToken[], kind: NumericKind): ReadonlySet<TemporalField> {
    const visible = new Set<TemporalField>();
    if (kind !== 'temporal' && kind !== 'duration') {
        return visible;
    }

    const { AMPM, DATETIME, DURATION } = numfmt.tokenTypes;
    const state: { previous?: { field?: TemporalField; available: boolean }; pendingMonth: boolean; numericMonthCount: number } = {
        pendingMonth: false,
        numericMonthCount: 0,
    };

    for (let index = 0; index < tokens.length; index++) {
        const token = tokens[index];
        if (token.type === AMPM) {
            visible.add('meridiem');
            state.pendingMonth = false;
        } else if (token.type === DURATION) {
            const field = getDurationUnitField(String(token.value).toLowerCase()[0]);
            state.pendingMonth = false;
            if (field) {
                visible.add(field);
                if (field === 'seconds' && hasFractionalSeconds(tokens, index)) {
                    visible.add('fractionalSeconds');
                }
                state.previous = { field, available: field !== 'minutes' };
            }
        } else if (token.type === DATETIME) {
            applyDateTimeToken(String(token.value).toLowerCase(), tokens, index, visible, state);
        }
    }

    if (state.numericMonthCount > 0) {
        visible.add('month');
    }
    return visible;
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
        visibleFields: collectVisibleFields(tokens, kind),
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

function formatFloatForEdit(value: number): string {
    const raw = String(value);
    return raw.length <= EDIT_SIGNIFICANT_DIGITS ? raw : String(stripErrorMargin(value));
}

function decimalForLocale(options: ICellReplacementOptions): string {
    if (options.decimal === undefined) {
        options.decimal = numfmt.getLocale(options.locale)?.decimal ?? '.';
    }
    return options.decimal;
}

function mergeEditSegments(parts: readonly IEditSegment[]): IEditSegment[] | undefined {
    if (parts.every((part) => part.visible)) {
        return undefined;
    }
    const merged: IEditSegment[] = [];
    for (const part of parts) {
        if (!part.text) {
            continue;
        }
        const last = merged[merged.length - 1];
        if (last && last.visible === part.visible) {
            last.text += part.text;
        } else {
            merged.push({ ...part });
        }
    }
    return merged;
}

function serializeDuration(
    serial: number,
    decimal: string,
    visibleFields: ReadonlySet<TemporalField>
): { text: string; segments?: readonly IEditSegment[] } {
    const total = Math.round(Math.abs(serial) * SECONDS_PER_DAY * MILLISECONDS_PER_SECOND);
    const hours = Math.floor(total / (3600 * MILLISECONDS_PER_SECOND));
    const minutes = Math.floor(total / (60 * MILLISECONDS_PER_SECOND)) % 60;
    const seconds = Math.floor(total / MILLISECONDS_PER_SECOND) % 60;
    const milliseconds = total % MILLISECONDS_PER_SECOND;
    const fraction = milliseconds ? decimal + String(milliseconds).padStart(3, '0').replace(/0+$/, '') : '';
    const hoursText = `${serial < 0 ? '-' : ''}${hours}`;
    const minutesText = String(minutes).padStart(2, '0');
    const secondsText = `${String(seconds).padStart(2, '0')}${fraction}`;
    const text = `${hoursText}:${minutesText}:${secondsText}`;

    const showHours = visibleFields.has('hours');
    const showMinutes = visibleFields.has('minutes');
    const showSeconds = visibleFields.has('seconds');
    const segments = mergeEditSegments([
        { text: hoursText, visible: showHours },
        { text: ':', visible: showHours && showMinutes },
        { text: minutesText, visible: showMinutes },
        { text: ':', visible: showMinutes && showSeconds },
        { text: secondsText, visible: showSeconds },
    ]);
    return { text, segments };
}

interface ISplitterToken {
    field?: TemporalField;
    regex: string;
    value?: string;
    visible: boolean;
}

function getEditPatternField(
    token: numfmt.FormatToken,
    previousField: TemporalField | undefined,
    fractionalSeconds: boolean,
    decimal: string
): { field: TemporalField; regex: string } | undefined {
    const { AMPM, DATETIME } = numfmt.tokenTypes;
    if (token.type === AMPM) {
        return { field: 'meridiem', regex: '[^: ]+' };
    }
    if (token.type !== DATETIME) {
        return undefined;
    }

    const first = String(token.value).toLowerCase()[0];
    switch (first) {
        case 'y': return { field: 'year', regex: '\\d{4}' };
        case 'd': return { field: 'day', regex: '\\d{1,2}' };
        case 'h': return { field: 'hours', regex: '\\d{1,2}' };
        case 's': return {
            field: 'seconds',
            regex: fractionalSeconds ? `\\d{1,2}(?:${regexp.escapeRegExp(decimal)}\\d+)?` : '\\d{1,2}',
        };
        case 'm': return { field: previousField === 'hours' ? 'minutes' : 'month', regex: '\\d{1,2}' };
        default: return undefined;
    }
}

function isSeparatorVisible(item: ISplitterToken, prev: ISplitterToken | undefined, next: ISplitterToken | undefined): boolean {
    if (prev?.field && prev.visible && next?.field && next.visible) {
        return true;
    }
    return item.value === ' ' && (
        (prev?.field === 'meridiem' && prev.visible) ||
        (next?.field === 'meridiem' && next.visible)
    );
}

function buildTemporalSegmentSplitter(
    editPattern: string,
    visibleFields: ReadonlySet<TemporalField>,
    fractionalSeconds: boolean,
    decimal: string
): ITemporalSegmentSplitter | null {
    const items: ISplitterToken[] = [];
    let previousField: TemporalField | undefined;

    for (const token of numfmt.tokenize(editPattern)) {
        const parsed = getEditPatternField(token, previousField, fractionalSeconds, decimal);
        if (parsed) {
            items.push({ field: parsed.field, regex: parsed.regex, visible: visibleFields.has(parsed.field) });
            previousField = parsed.field;
            continue;
        }
        const literal = String(token.value);
        items.push({ regex: regexp.escapeRegExp(literal), value: literal, visible: false });
    }

    if (items.every((item) => !item.field || item.visible)) {
        return null;
    }

    for (let index = 0; index < items.length; index++) {
        if (!items[index].field) {
            items[index].visible = isSeparatorVisible(items[index], items[index - 1], items[index + 1]);
        }
    }

    const groups: Array<{ regex: string; visible: boolean }> = [];
    for (const item of items) {
        const last = groups[groups.length - 1];
        if (last && last.visible === item.visible) {
            last.regex += item.regex;
        } else {
            groups.push({ regex: item.regex, visible: item.visible });
        }
    }

    return {
        expression: new RegExp(`^${groups.map((group) => `(${group.regex})`).join('')}$`),
        groupVisible: groups.map((group) => group.visible),
    };
}

function splitTemporalText(text: string, splitter: ITemporalSegmentSplitter | null): readonly IEditSegment[] | undefined {
    if (!splitter) {
        return undefined;
    }
    const match = splitter.expression.exec(text);
    if (!match) {
        return undefined;
    }
    return splitter.groupVisible.map((visible, index) => ({ text: match[index + 1], visible }));
}

function getTemporalFormat(
    pattern: string,
    serial: number,
    section: IFormatSection,
    decimal: string
): ITemporalFormat | null {
    try {
        const editPattern = numfmt.getDateTimeEditPattern(pattern, serial);
        if (editPattern) {
            const kind = numfmt.getFormatInfo(editPattern).type;
            if (kind === 'date' || kind === 'time' || kind === 'datetime') {
                return {
                    kind,
                    pattern: editPattern,
                    splitter: buildTemporalSegmentSplitter(editPattern, section.visibleFields, section.fractionalSeconds, decimal),
                };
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
): { text: string; segments?: readonly IEditSegment[] } {
    if (temporal.kind === 'date') {
        // Date-only text is independent of the hidden time. Keep one day per section during this operation.
        const day = Math.floor(serial);
        if (temporal.lastDay?.serial !== day) {
            const text = numfmt.format(temporal.pattern, day, options);
            temporal.lastDay = { serial: day, text, segments: splitTemporalText(text, temporal.splitter) };
        }
        return temporal.lastDay;
    }

    if (!fractionalSeconds) {
        const text = numfmt.format(temporal.pattern, serial, options);
        return { text, segments: splitTemporalText(text, temporal.splitter) };
    }

    const fractionalPattern = temporal.pattern.replace(/ss/i, 'ss.000');
    const rawText = numfmt.format(fractionalPattern, serial, options);
    const decimal = decimalForLocale(options);
    const decimalIndex = rawText.lastIndexOf(decimal);
    if (decimalIndex < 0) {
        return { text: rawText, segments: splitTemporalText(rawText, temporal.splitter) };
    }
    const suffixStart = rawText.indexOf(' ', decimalIndex);
    const end = suffixStart < 0 ? rawText.length : suffixStart;
    const fraction = rawText.slice(decimalIndex + decimal.length, end).replace(/0+$/, '');
    const suffix = rawText.slice(end);
    const text = fraction
        ? rawText.slice(0, decimalIndex + decimal.length) + fraction + suffix
        : rawText.slice(0, decimalIndex) + suffix;
    return { text, segments: splitTemporalText(text, temporal.splitter) };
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

export function getEditableNumericMatchTarget(
    cell: ICellData,
    serial: number,
    pattern: string | undefined,
    options: ICellReplacementOptions
): { text: string; segments?: readonly IEditSegment[] } | null {
    if (isTextFormat(pattern)) {
        const text = extractPureValue(cell);
        return text == null ? null : { text };
    }
    if (isDefaultFormat(pattern)) {
        return { text: formatFloatForEdit(serial) };
    }

    const section = pattern ? selectNumericSection(pattern, serial, options.sections) : undefined;
    const decimal = decimalForLocale(options);
    if (section?.kind === 'temporal' && pattern && serial >= 0) {
        if (section.temporalFormat === undefined) {
            section.temporalFormat = getTemporalFormat(pattern, serial, section, decimal);
        }
        const temporal = section.temporalFormat;
        if (temporal) {
            return serializeTemporal(serial, temporal, section.fractionalSeconds, options);
        }
    }

    if (section?.kind === 'duration') {
        return serializeDuration(serial, decimal, section.visibleFields);
    }
    if (section?.kind === 'percent') {
        const text = `${formatFloatForEdit(serial * 100)}%`;
        return { text: decimal === '.' ? text : text.replace('.', decimal) };
    }
    const text = formatFloatForEdit(serial);
    return { text: decimal === '.' ? text : text.replace('.', decimal) };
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
    const decimal = decimalForLocale(options);
    if (section?.kind === 'temporal' && pattern && serial >= 0) {
        if (section.temporalFormat === undefined) {
            section.temporalFormat = getTemporalFormat(pattern, serial, section, decimal);
        }
        const temporal = section.temporalFormat;
        if (temporal) {
            const serialized = serializeTemporal(serial, temporal, section.fractionalSeconds, options);
            return {
                text: serialized.text,
                segments: serialized.segments,
                kind: temporal.kind,
                serial,
                editPattern: temporal.pattern,
                fractionalSeconds: section.fractionalSeconds,
            };
        }
    }

    if (section?.kind === 'duration') {
        const serialized = serializeDuration(serial, decimal, section.visibleFields);
        return { text: serialized.text, segments: serialized.segments, kind: 'duration', serial };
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

function normalizePrefixMeridiem(text: string, pattern: string | undefined): string {
    if (!pattern || !/(?:^| )(?:AM\/PM|A\/P) /i.test(pattern)) {
        return text;
    }
    return text.replace(/(^| )([^: ]+) (\d{1,2}:\d{1,2}(?::\d{1,2})?(?:\.\d+)?)$/, '$1$3 $2');
}

function normalizeInput(text: string, edit: IReplaceableCellEdit, decimal: string): string {
    // General displays the raw number with a dot even in regions that use another decimal separator.
    if (edit.generalNumber && decimal !== '.' && Number.isFinite(Number(text))) {
        return text.replace('.', decimal);
    }

    const calendarText = normalizeCalendarInput(text, edit.editPattern);
    const colon = calendarText.indexOf(':');
    const normalizedDecimal = colon < 0 || decimal === '.'
        ? calendarText
        : calendarText.slice(0, colon) + calendarText.slice(colon).replace(decimal, '.');
    return normalizePrefixMeridiem(normalizedDecimal, edit.editPattern);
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
    if (text.startsWith("'")) {
        return { v: text.slice(1), t: CellValueType.FORCE_STRING };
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

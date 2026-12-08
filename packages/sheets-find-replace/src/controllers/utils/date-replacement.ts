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

import type { DateSystem, ICellData, IExcelDateTimeParts, INumfmtLocaleTag } from '@univerjs/core';
import { CellValueType, excelDateTimePartsToSerial, excelSerialToDateTimeParts, numfmt, regexp } from '@univerjs/core';
import { checkCellValueType } from '@univerjs/sheets';

interface IDateReplacementInput {
    serial: number;
    pattern: string;
    displayedText: string;
    replacedText: string;
    locale: INumfmtLocaleTag;
    dateSystem: DateSystem;
    region?: string;
}

type DateField = keyof IExcelDateTimeParts | 'shortYear' | 'meridiem';

interface IDateCapture {
    field: DateField;
    names?: readonly string[];
}

interface IDateTemplate {
    expression: RegExp;
    captures: IDateCapture[];
}

const { tokenTypes } = numfmt;
const literalTokens = new Set<string>([
    tokenTypes.CHAR,
    tokenTypes.COMMA,
    tokenTypes.DIGIT,
    tokenTypes.ESCAPED,
    tokenTypes.PAREN,
    tokenTypes.PERCENT,
    tokenTypes.POINT,
    tokenTypes.SLASH,
    tokenTypes.SPACE,
    tokenTypes.STRING,
    tokenTypes.ZERO,
]);

function getDateField(code: string): DateField | undefined {
    switch (code[0]) {
        case 'y': return code.length <= 2 ? 'shortYear' : 'year';
        case 'e': return 'year';
        case 'm': return 'month';
        case 'd': return code.length <= 2 ? 'day' : undefined;
        case 'h': return 'hours';
        case 's': return 'seconds';
        default: return undefined;
    }
}

function getDateFields(tokens: numfmt.FormatToken[]): Map<number, DateField> {
    const fields = new Map<number, DateField>();
    let previous: { index: number; field?: DateField; available: boolean } | undefined;
    tokens.forEach((token, index) => {
        if (token.type !== tokenTypes.DATETIME) {
            return;
        }

        const code = String(token.value).toLowerCase();
        let field = getDateField(code);
        let available = field === 'hours' || field === 'seconds' || (field === 'month' && code.length <= 2);
        // Mirror the formatter's pairing of an unpaired hour or second with m/mm.
        if (field === 'month' && available && previous?.available && (previous.field === 'hours' || previous.field === 'seconds')) {
            field = 'minutes';
            available = false;
        } else if (field === 'seconds' && previous) {
            if (previous.field === 'month' && previous.available) {
                fields.set(previous.index, 'minutes');
                available = false;
            } else if (previous.field === 'minutes') {
                available = false;
            }
        }

        if (field) {
            fields.set(index, field);
        }
        previous = { index, field, available };
    });
    return fields;
}

function namesExpression(names: readonly string[]): string {
    return names.map(regexp.escapeRegExp).join('|');
}

function getDateTokenFragment(code: string, field: DateField | undefined, locale: numfmt.LocaleData) {
    if ((code[0] === 'd' && code.length > 2) || code[0] === 'a') {
        const names = code.length === 3 ? locale.ddd : locale.dddd;
        return { expression: `(?:${namesExpression(names)})` };
    }
    if (!field || (field === 'month' && code.length === 5)) {
        return undefined;
    }
    if (field === 'month' && code.length > 2) {
        const names = code.length === 3 ? locale.mmm : locale.mmmm;
        return { expression: namesExpression(names), capture: { field, names } };
    }
    let width = '{1,2}';
    if (field === 'year') {
        width = '{4}';
    } else if (field === 'shortYear' || code.length > 1) {
        width = '{2}';
    }
    return { expression: `\\d${width}`, capture: { field } };
}

function buildDateTemplate(tokens: numfmt.FormatToken[], locale: numfmt.LocaleData): IDateTemplate | undefined {
    const fields = getDateFields(tokens);
    const fragments: string[] = [];
    const captures: IDateCapture[] = [];
    const addCapture = (field: DateField, expression: string, names?: string[]) => {
        fragments.push(`(${expression})`);
        captures.push({ field, names });
    };

    let sawDateToken = false;
    for (let index = 0; index < tokens.length; index++) {
        const { type, value } = tokens[index];
        if (type === tokenTypes.DATETIME) {
            sawDateToken = true;
            const fragment = getDateTokenFragment(String(value).toLowerCase(), fields.get(index), locale);
            if (!fragment) {
                return undefined;
            }
            if (fragment.capture) {
                addCapture(fragment.capture.field, fragment.expression, fragment.capture.names);
            } else {
                fragments.push(fragment.expression);
            }
        } else if (type === tokenTypes.AMPM) {
            addCapture('meridiem', namesExpression(locale.ampm), locale.ampm);
        } else if (type === tokenTypes.POINT && sawDateToken && tokens[index + 1]?.type === tokenTypes.ZERO) {
            let digits = 0;
            while (digits < numfmt.MAX_SUBSECOND_DIGITS && tokens[index + 1]?.type === tokenTypes.ZERO) {
                digits++;
                index++;
            }
            fragments.push(regexp.escapeRegExp(locale.decimal));
            addCapture('fractionalSecond', `\\d{${digits}}`);
        } else if (type === tokenTypes.SKIP) {
            fragments.push(' ');
        } else if (type === tokenTypes.PLUS || type === tokenTypes.MINUS) {
            fragments.push(regexp.escapeRegExp(type === tokenTypes.PLUS ? locale.positive : locale.negative));
        } else if (literalTokens.has(type)) {
            fragments.push(regexp.escapeRegExp(String(value)));
        } else if (type !== tokenTypes.COLOR && type !== tokenTypes.LOCALE && type !== tokenTypes.FILL) {
            return undefined;
        }
    }

    const expression = fragments.join('');
    // Avoid guessing where two adjacent variable-width fields split the digits.
    if (/\{1,2\}\)\(\\d\{1,2\}/.test(expression)) {
        return undefined;
    }

    return { expression: new RegExp(`^${expression}$`), captures };
}

function applyDateTemplate(
    template: IDateTemplate,
    displayedText: string,
    replacedText: string,
    original: IExcelDateTimeParts
): IExcelDateTimeParts | undefined {
    const displayed = template.expression.exec(displayedText);
    const replacement = template.expression.exec(replacedText);
    if (!displayed || !replacement) {
        return undefined;
    }

    const values: Partial<Record<DateField, number>> = {};
    const changed = new Set<DateField>();
    for (const [index, { field, names }] of template.captures.entries()) {
        const text = replacement[index + 1];
        let value = Number(text);
        if (names) {
            const position = names.indexOf(text);
            if (position !== names.lastIndexOf(text)) {
                return undefined;
            }
            value = position + (field === 'month' ? 1 : 0);
        } else if (field === 'fractionalSecond') {
            value = Number(`0.${text}`);
        }
        if (values[field] !== undefined && values[field] !== value) {
            return undefined;
        }
        values[field] = value;
        if (displayed[index + 1] !== text) {
            changed.add(field);
        }
    }

    return applyDateFields(original, values, changed);
}

function applyDateFields(
    original: IExcelDateTimeParts,
    values: Partial<Record<DateField, number>>,
    changed: Set<DateField>
): IExcelDateTimeParts | undefined {
    const { shortYear, year, meridiem, hours, ...otherFields } = values;
    const updated: IExcelDateTimeParts = { ...original };
    for (const [field, value] of Object.entries(otherFields) as [keyof typeof otherFields, number][]) {
        if (changed.has(field)) {
            updated[field] = value;
        }
    }
    if (year !== undefined && shortYear !== undefined && year % 100 !== shortYear) {
        return undefined;
    }
    if (changed.has('year') || changed.has('shortYear')) {
        updated.year = year ?? Math.floor(original.year / 100) * 100 + shortYear!;
    }
    if (meridiem === undefined) {
        if (hours !== undefined && changed.has('hours')) {
            updated.hours = hours;
        }
    } else if (changed.has('hours') || changed.has('meridiem')) {
        if (hours !== undefined && (hours < 1 || hours > 12)) {
            return undefined;
        }
        updated.hours = (hours ?? original.hours) % 12 + meridiem * 12;
    }
    return updated;
}

function parseCompleteDateOrTime(
    text: string,
    original: IExcelDateTimeParts,
    format: numfmt.FormatDateInfo,
    options: { locale: string; dateSystem: DateSystem }
): IExcelDateTimeParts | undefined {
    const calendar = format.year && format.month && format.day;
    const clock = !format.year && !format.month && !format.day && format.hours && format.minutes;
    const parsed = calendar ? numfmt.parseDate(text, options) : clock ? numfmt.parseTime(text, options) : null;
    if (!parsed?.z) {
        return undefined;
    }
    if (!hasExplicitDateFields(parsed.z, format, calendar)) {
        return undefined;
    }
    const parts = excelSerialToDateTimeParts(parsed.v, options);
    if (!parts) {
        return undefined;
    }

    return {
        year: calendar ? parts.year : original.year,
        month: calendar ? parts.month : original.month,
        day: calendar ? parts.day : original.day,
        hours: format.hours ? parts.hours : original.hours,
        minutes: format.minutes ? parts.minutes : original.minutes,
        seconds: format.seconds ? parts.seconds : original.seconds,
        fractionalSecond: format.seconds && /\.0/.test(parsed.z) ? parts.fractionalSecond : original.fractionalSecond,
    };
}

function hasExplicitDateFields(pattern: string, format: numfmt.FormatDateInfo, calendar: boolean): boolean {
    const inferred = numfmt.getFormatDateInfo(pattern);
    // The general parser can supply today's year, a first day or zeroed clock fields.
    return (!calendar || (/y{4}/i.test(pattern) && inferred.month && inferred.day)) &&
        (!format.hours || inferred.hours) &&
        (!format.minutes || inferred.minutes) &&
        (!format.seconds || inferred.seconds);
}

function getReplacementDateParts(
    tokens: numfmt.FormatToken[],
    original: IExcelDateTimeParts,
    input: IDateReplacementInput,
    dateInfo: numfmt.FormatDateInfo
): IExcelDateTimeParts | undefined {
    const { displayedText, replacedText, dateSystem, locale } = input;
    const firstBreak = tokens.findIndex(({ type }) => type === tokenTypes.BREAK);
    const firstSection = firstBreak < 0 ? tokens : tokens.slice(0, firstBreak);
    const localeToken = firstSection.find(({ type }) => type === tokenTypes.LOCALE);
    const localeCode = localeToken && /^-([\da-f]{1,4})$/i.exec(String(localeToken.value))?.[1];
    const localeData = numfmt.getLocale(localeCode || locale);
    const unsupportedCalendar = (localeToken && !localeCode) || firstSection.some(({ type, value }) =>
        type === tokenTypes.CALENDAR || type === tokenTypes.DBNUM || type === tokenTypes.NATNUM ||
        (type === tokenTypes.DATETIME && /^[bg]/i.test(String(value)))
    );
    if (unsupportedCalendar || !localeData) {
        return undefined;
    }

    const conditional = tokens.some(({ type }) => type === tokenTypes.CONDITION);
    const template = conditional ? undefined : buildDateTemplate(firstSection, localeData);
    if (template) {
        return applyDateTemplate(template, displayedText, replacedText, original);
    }

    const options = { dateSystem, locale: localeCode || locale };
    if (parseCompleteDateOrTime(displayedText, original, dateInfo, options)) {
        return parseCompleteDateOrTime(replacedText, original, dateInfo, options);
    }
}

export function getNumericCellValue(cell: ICellData): number | undefined {
    const { v, t, f, si } = cell;
    if (f || si || v == null || t === CellValueType.BOOLEAN || t === CellValueType.FORCE_STRING) {
        return undefined;
    }
    if (t !== CellValueType.NUMBER && checkCellValueType(v, t) !== CellValueType.NUMBER) {
        return undefined;
    }

    // Older snapshots can store a numeric cell's value as a string.
    const numericValue = Number(v);
    return Number.isFinite(numericValue) ? numericValue : undefined;
}

export function getDateReplacementCellData(input: IDateReplacementInput): ICellData | undefined {
    const { serial, pattern, displayedText, replacedText, dateSystem, locale, region } = input;
    if (replacedText === displayedText) {
        return undefined;
    }

    const original = excelSerialToDateTimeParts(serial, { dateSystem });
    const formatType = numfmt.getFormatInfo(pattern).type;
    if (!original || (formatType !== 'date' && formatType !== 'datetime' && formatType !== 'time')) {
        return undefined;
    }
    const dateInfo = numfmt.getFormatDateInfo(pattern);
    const tokens = numfmt.tokenize(pattern);
    const options = { dateSystem, locale, region, throws: false };
    if (dateInfo.isDuration || tokens.some(({ type }) => type === tokenTypes.DURATION) || numfmt.format(pattern, serial, options) !== displayedText) {
        return undefined;
    }

    const updated = getReplacementDateParts(tokens, original, input, dateInfo);
    const candidate = updated && excelDateTimePartsToSerial(updated, options);
    if (candidate != null && numfmt.format(pattern, candidate, options) === replacedText) {
        return { v: candidate, t: CellValueType.NUMBER };
    }

    const textType = checkCellValueType(replacedText, undefined);
    return textType === CellValueType.NUMBER || textType === CellValueType.BOOLEAN
        ? { v: replacedText, t: CellValueType.FORCE_STRING }
        : { v: replacedText };
}

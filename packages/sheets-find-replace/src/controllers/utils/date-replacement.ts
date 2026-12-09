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

import type { ICellData, IExcelDateTimeParts, INumfmtLocaleTag } from '@univerjs/core';
import { CellValueType, DateSystem, excelDateTimePartsToSerial, excelSerialToDateTimeParts, numfmt, regexp } from '@univerjs/core';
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
        } else if (type === tokenTypes.LOCALE) {
            const prefix = String(value).split('-')[0];
            if (prefix) {
                fragments.push(regexp.escapeRegExp(prefix));
            }
        } else if (literalTokens.has(type)) {
            fragments.push(regexp.escapeRegExp(String(value)));
        } else if (type !== tokenTypes.COLOR && type !== tokenTypes.CONDITION && type !== tokenTypes.FILL) {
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

function splitFormatSections(tokens: numfmt.FormatToken[]): numfmt.FormatToken[][] {
    const sections: numfmt.FormatToken[][] = [[]];
    for (const token of tokens) {
        if (token.type === tokenTypes.BREAK) {
            sections.push([]);
        } else {
            sections[sections.length - 1].push(token);
        }
    }
    return sections;
}

function matchesCondition(serial: number, operator: string, operand: number): boolean {
    switch (operator) {
        case '=': return serial === operand;
        case '>': return serial > operand;
        case '<': return serial < operand;
        case '>=': return serial >= operand;
        case '<=': return serial <= operand;
        case '<>': return serial !== operand;
        default: return false;
    }
}

function getSectionCondition(section: numfmt.FormatToken[]): [string, number] | undefined {
    const token = section.find(({ type }) => type === tokenTypes.CONDITION);
    if (!token || !Array.isArray(token.value) || token.value.length < 2) {
        return undefined;
    }
    return [String(token.value[0]), Number.parseFloat(String(token.value[1]))];
}

function selectActiveFormatSection(sections: numfmt.FormatToken[][], serial: number): numfmt.FormatToken[] {
    const numericSections = sections.slice(0, 3);
    const hasCondition = numericSections.some((section) => getSectionCondition(section) !== undefined);
    if (hasCondition) {
        for (let index = 0; index < numericSections.length; index++) {
            const section = numericSections[index];
            const condition = getSectionCondition(section) ?? (index === 0 ? ['>', 0] as [string, number] : undefined);
            if (!condition || matchesCondition(serial, condition[0], condition[1])) {
                return section;
            }
        }
        return numericSections[numericSections.length - 1] ?? [];
    }

    if (numericSections.length === 1) {
        return numericSections[0];
    }
    if (numericSections.length === 2) {
        return serial >= 0 ? numericSections[0] : numericSections[1];
    }
    if (serial > 0) {
        return numericSections[0];
    }
    return serial < 0 ? numericSections[1] : numericSections[2];
}

function parseLocaleTokenCode(value: unknown): { code: string; isNonGregorian: boolean } {
    const bits = String(value).split('-');
    const code = bits.length < 2 ? '' : bits.slice(1).join('-');
    const windowsCode = Number.parseInt(code, 16);
    const isNonGregorian = Number.isFinite(windowsCode) && ((windowsCode >> 16) & 0xFF) === 6;
    return { code, isNonGregorian };
}

function resolveDateReplacementLocale(
    sections: numfmt.FormatToken[][],
    activeSection: numfmt.FormatToken[],
    inputLocale: INumfmtLocaleTag
): { localeCode: string; localeData: numfmt.LocaleData } | undefined {
    let patternLocaleCode: string | undefined;
    for (const section of sections) {
        for (const token of section) {
            if (token.type !== tokenTypes.LOCALE) {
                continue;
            }
            const { code, isNonGregorian } = parseLocaleTokenCode(token.value);
            if (isNonGregorian && section === activeSection) {
                return undefined;
            }
            if (code) {
                patternLocaleCode = code;
            }
        }
    }

    const localeData = patternLocaleCode
        ? (numfmt.getLocale(patternLocaleCode) ?? numfmt.getLocale('en'))
        : (numfmt.getLocale(inputLocale) ?? numfmt.getLocale('en'));
    if (!localeData) {
        return undefined;
    }

    const localeCode = patternLocaleCode && numfmt.getLocale(patternLocaleCode) ? patternLocaleCode : inputLocale;
    return { localeCode, localeData };
}

function getSectionSubsecondDigits(section: numfmt.FormatToken[]): number {
    let maxDigits = 0;
    let sawDateToken = false;
    for (let index = 0; index < section.length; index++) {
        const { type } = section[index];
        if (type === tokenTypes.DATETIME) {
            sawDateToken = true;
        } else if (type === tokenTypes.POINT && sawDateToken && section[index + 1]?.type === tokenTypes.ZERO) {
            let digits = 0;
            while (digits < numfmt.MAX_SUBSECOND_DIGITS && section[index + 1]?.type === tokenTypes.ZERO) {
                digits++;
                index++;
            }
            if (digits > maxDigits) {
                maxDigits = digits;
            }
        }
    }
    return maxDigits;
}

function shouldRoundSubsecondForSection(subsec: number, subsecDigits: number): boolean {
    if (subsec <= 0 || subsec < 1e-6) {
        return false;
    }
    if (subsec > 0.9999) {
        return true;
    }
    if (subsecDigits === 3) {
        return subsec > 0.9995;
    }
    if (subsecDigits === 2) {
        return subsec > 0.995;
    }
    if (subsecDigits === 1) {
        return subsec > 0.95;
    }
    return subsec >= 0.5;
}

function getRoundedOriginalDateParts(
    original: IExcelDateTimeParts,
    activeSection: numfmt.FormatToken[],
    dateSystem: DateSystem
): IExcelDateTimeParts | undefined {
    const subsecDigits = getSectionSubsecondDigits(activeSection);
    if (!shouldRoundSubsecondForSection(original.fractionalSecond, subsecDigits)) {
        return undefined;
    }
    if (
        dateSystem === DateSystem.Date1900 &&
        original.year === 1900 &&
        original.month === 2 &&
        original.day === 28 &&
        original.hours === 23 &&
        original.minutes === 59 &&
        original.seconds === 59
    ) {
        return { year: 1900, month: 2, day: 29, hours: 0, minutes: 0, seconds: 0, fractionalSecond: 0 };
    }
    const carried = new Date(Date.UTC(
        original.year,
        original.month - 1,
        original.day,
        original.hours,
        original.minutes,
        original.seconds + 1
    ));
    return {
        year: carried.getUTCFullYear(),
        month: carried.getUTCMonth() + 1,
        day: carried.getUTCDate(),
        hours: carried.getUTCHours(),
        minutes: carried.getUTCMinutes(),
        seconds: carried.getUTCSeconds(),
        fractionalSecond: 0,
    };
}

function getReplacementDateParts(
    sections: numfmt.FormatToken[][],
    activeSection: numfmt.FormatToken[],
    original: IExcelDateTimeParts,
    input: IDateReplacementInput,
    dateInfo: numfmt.FormatDateInfo
): IExcelDateTimeParts | undefined {
    const { displayedText, replacedText, dateSystem, locale } = input;
    const unsupportedCalendar = activeSection.some(({ type, value }) =>
        type === tokenTypes.CALENDAR || type === tokenTypes.DBNUM || type === tokenTypes.NATNUM ||
        (type === tokenTypes.DATETIME && /^[bg]/i.test(String(value)))
    );
    const resolvedLocale = unsupportedCalendar ? undefined : resolveDateReplacementLocale(sections, activeSection, locale);
    if (!resolvedLocale) {
        return undefined;
    }

    const template = buildDateTemplate(activeSection, resolvedLocale.localeData);
    if (template) {
        return applyDateTemplate(template, displayedText, replacedText, original);
    }

    const options = { dateSystem, locale: resolvedLocale.localeCode };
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

    const sections = splitFormatSections(tokens);
    const activeSection = selectActiveFormatSection(sections, serial);
    const tryCandidate = (base: IExcelDateTimeParts): number | undefined => {
        const updated = getReplacementDateParts(sections, activeSection, base, input, dateInfo);
        const candidate = updated && excelDateTimePartsToSerial(updated, options);
        if (candidate != null && numfmt.format(pattern, candidate, options) === replacedText) {
            return candidate;
        }
        return undefined;
    };

    const candidate = tryCandidate(original) ?? (() => {
        const rounded = getRoundedOriginalDateParts(original, activeSection, dateSystem);
        return rounded ? tryCandidate(rounded) : undefined;
    })();
    if (candidate != null) {
        return { v: candidate, t: CellValueType.NUMBER };
    }

    const textType = checkCellValueType(replacedText, undefined);
    return textType === CellValueType.NUMBER || textType === CellValueType.BOOLEAN
        ? { v: replacedText, t: CellValueType.FORCE_STRING }
        : { v: replacedText };
}

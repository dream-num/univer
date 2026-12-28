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

import type { Ctor, ParseOptions } from '@univerjs/core';
import {
    DateSystem,
    EXCEL_1904_OFFSET,
    excelDateSerial,
    excelSerialToDateTimeParts,
    getDateSystemMaxSerial,
    isRealNum,
    numfmt,
} from '@univerjs/core';
import type { BaseReferenceObject } from '../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { DEFAULT_DATE_FORMAT, getDateSerialNumberByObject } from '../../basics/date';
import { ErrorType } from '../../basics/error-type';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';
import { calculateScalarArray } from '../scalar-array';
import { FUNCTION_NAMES_DATE } from './function-names';

export const SECONDS_PER_DAY = 86400;

const CLOCK_TEXT = /^(\d{1,4})\s*:\s*(\d{1,4}(?:\.\d*)?)(?:\s*:\s*(\d{1,4}(?:\.\d*)?))?$/;

function parseElapsedTime(text: string): number | undefined {
    const parts = CLOCK_TEXT.exec(text.trimEnd());
    if (parts == null) {
        return undefined;
    }
    const [, first, second, last] = parts;
    const minuteSecond = /\.\d/.test(second);
    if (last != null && second.includes('.')) {
        return undefined;
    }
    const hours = minuteSecond ? 0 : Number(first);
    const minutes = Number(minuteSecond ? first : second);
    const seconds = Number(minuteSecond ? second : last ?? 0);
    if (Number(hours >= 24) + Number(minutes >= 60) + Number(seconds >= 60) > 1) {
        return undefined;
    }
    return (hours * 3600 + minutes * 60 + seconds) / SECONDS_PER_DAY;
}

export function createTimePartFunction(mode: FUNCTION_NAMES_DATE): Ctor<BaseFunction> {
    return class extends BaseFunction {
        override minParams = 1;
        override maxParams = 1;

        override calculate(value: BaseValueObject): BaseValueObject {
            return calculateScalarArray([value], ([input]) => {
                const text = input.isString() ? String(input.getValue()) : undefined;
                if (text != null && text !== text.trimStart() && !isRealNum(text)) {
                    return ErrorValueObject.create(ErrorType.VALUE);
                }
                const elapsed = text == null ? undefined : parseElapsedTime(text);
                const dateSystem = this.getDateSystem();
                const serial = elapsed ?? getDateSerialNumberByObject(input, dateSystem, true);
                if (typeof serial !== 'number') {
                    return serial;
                }
                // Excel adds half a second to the serial before extracting the clock fields.
                const rounded = serial + 0.5 / SECONDS_PER_DAY;
                if (rounded >= getDateSystemMaxSerial(dateSystem) + 1) {
                    return ErrorValueObject.create(ErrorType.NUM);
                }
                const hours = (rounded % 1) * 24;
                const minutes = (hours % 1) * 60;
                switch (mode) {
                    case FUNCTION_NAMES_DATE.HOUR:
                        return NumberValueObject.create(Math.floor(hours));
                    case FUNCTION_NAMES_DATE.MINUTE:
                        return NumberValueObject.create(Math.floor(minutes));
                    default:
                        return NumberValueObject.create(Math.floor((minutes % 1) * 60));
                }
            });
        }
    };
}

function formulaDateSerial(value: string, options: ParseOptions): number | undefined {
    if ((!options.locale || /^en/i.test(options.locale)) && (/\./.test(value) || /^\p{L}+,\s*\d+$/u.test(value))) {
        return undefined;
    }
    let text = value;
    const monthNumber = /^(\p{L}+)\s*-?\s*(\d{1,4})$/u.exec(text);
    if (monthNumber) {
        const [, month, digits] = monthNumber;
        const number = Number(digits);
        if (digits.length === 3) {
            return undefined;
        }
        if (digits.length <= 2 && number > 0 && number <= 31) {
            const currentYear = new Date().getUTCFullYear();
            const day = numfmt.parseDate(`${number}-${month}-${currentYear}`, options);
            if (day) {
                return day.v;
            }
        }
        const year = digits.length === 4 ? number : number + (number < 30 ? 2000 : 1900);
        text = `1-${month}-${String(year).padStart(4, '0')}`;
    } else {
        const compactDate = /^(\d{1,2})(\p{L}+)\s*(\d{2}|\d{4})$/u.exec(text);
        if (compactDate) {
            text = `${compactDate[1]}-${compactDate[2]}-${compactDate[3]}`;
        }
    }
    const serial = numfmt.parseDate(text, options)?.v;
    return serial === 0 && options.dateSystem === DateSystem.Date1900 ? undefined : serial;
}

function formulaDateTimeSerial(text: string, options: ParseOptions): number | undefined {
    const clock = (value: string) => parseElapsedTime(value) ?? numfmt.parseTime(value, options)?.v;
    const date = (value: string) => formulaDateSerial(value, options);
    const full = clock(text) ?? date(text);
    if (full !== undefined) {
        return full;
    }
    // Parse the date on its own before adding a trailing clock that can carry into another day.
    for (let index = text.length - 1; index > 0; index--) {
        if (!/\s/.test(text[index])) {
            continue;
        }
        const elapsed = clock(text.slice(index).trim());
        if (elapsed === undefined) {
            continue;
        }
        const day = date(text.slice(0, index).trimEnd());
        if (day !== undefined) {
            return day + elapsed;
        }
    }
}

export function createDateTimeValueFunction(mode: FUNCTION_NAMES_DATE): Ctor<BaseFunction> {
    return class extends BaseFunction {
        override minParams = 1;
        override maxParams = 1;

        override isArgumentsIgnoreNumberPattern(): boolean {
            return true;
        }

        override calculate(value: BaseValueObject): BaseValueObject {
            return calculateScalarArray([value], ([input]) => {
                if (input.isError()) {
                    return input;
                }
                if (!input.isString()) {
                    return ErrorValueObject.create(ErrorType.VALUE);
                }
                const serial = formulaDateTimeSerial(String(input.getValue()).trim(), { dateSystem: this.getDateSystem(), locale: this.getLocale() });
                if (serial === undefined) {
                    return ErrorValueObject.create(ErrorType.VALUE);
                }
                const day = Math.floor(serial);
                return NumberValueObject.create(mode === FUNCTION_NAMES_DATE.DATEVALUE ? day : serial - day);
            });
        }
    };
}

export function calendarNumber(input: BaseValueObject, options: ParseOptions, allowLeadingWhitespace = false): number | BaseValueObject {
    if (input.isError()) {
        return input;
    }
    if (!input.isString()) {
        return Number(input.getValue());
    }
    const raw = String(input.getValue());
    if (!allowLeadingWhitespace && /^\s/.test(raw) && raw.includes(':')) {
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    const text = raw.trim();
    return formulaDateTimeSerial(text, options) ?? numfmt.parseNumber(text, options)?.v ?? ErrorValueObject.create(ErrorType.VALUE);
}

export function calendarDay(serial: number, dateSystem: DateSystem): number | BaseValueObject {
    return serial >= 0 && serial < getDateSystemMaxSerial(dateSystem) + 1
        ? Math.floor(serial)
        : ErrorValueObject.create(ErrorType.NUM);
}

export function createCalendarFieldFunction(mode: FUNCTION_NAMES_DATE): Ctor<BaseFunction> {
    return class extends BaseFunction {
        override minParams = 1;
        override maxParams = 1;

        override calculate(date: BaseValueObject): BaseValueObject {
            const dateSystem = this.getDateSystem();
            const options = { dateSystem, locale: this.getLocale() };
            return calculateScalarArray([date], ([input]) => {
                const serial = calendarNumber(input, options);
                if (typeof serial !== 'number') {
                    return serial;
                }
                const parts = excelSerialToDateTimeParts(serial, { dateSystem });
                if (!parts) {
                    return ErrorValueObject.create(ErrorType.NUM);
                }
                switch (mode) {
                    case FUNCTION_NAMES_DATE.DAY:
                        return NumberValueObject.create(parts.day);
                    case FUNCTION_NAMES_DATE.MONTH:
                        return NumberValueObject.create(parts.month);
                    default:
                        return NumberValueObject.create(parts.year);
                }
            });
        }
    };
}

export function scalarDateArgument(input: BaseValueObject | BaseReferenceObject): BaseValueObject {
    if (!input.isReferenceObject()) {
        return input as BaseValueObject;
    }
    const reference = input as BaseReferenceObject;
    return reference.getRowCount() > 1 || reference.getColumnCount() > 1
        ? ErrorValueObject.create(ErrorType.VALUE)
        : reference.toArrayValueObject().getFirstCell();
}

function monthShiftNumber(input: BaseValueObject, options: ParseOptions): number | BaseValueObject {
    if (input.isError()) {
        return input;
    }
    if (input.isBoolean()) {
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    if (!input.isString()) {
        return Number(input.getValue());
    }
    const text = String(input.getValue()).trim();
    if (/\s:|:\s/.test(text)) {
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    const serial = formulaDateTimeSerial(text, options);
    if (serial !== undefined) {
        return serial;
    }
    const numeric = input.convertToNumberObjectValue();
    return numeric.isError() ? numeric : Number(numeric.getValue());
}

function shiftCalendarMonth(serial: number, months: number, monthEnd: boolean): number | undefined {
    if (serial === 0 && months === 0 && !monthEnd) {
        return 0;
    }
    const source = serial === 0 && !monthEnd
        ? { year: 1899, month: 12, day: 31 }
        : excelSerialToDateTimeParts(serial === 0 ? 1 : serial, { dateSystem: DateSystem.Date1900 });
    if (!source) {
        return undefined;
    }
    const target = source.year * 12 + source.month - 1 + months;
    if (!(target >= 1900 * 12 && target < 10000 * 12)) {
        return undefined;
    }
    const year = Math.floor(target / 12);
    const month = target % 12;
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const day = monthEnd ? lastDay : Math.min(source.day, lastDay);
    return excelDateSerial(new Date(Date.UTC(year, month, day)), DateSystem.Date1900);
}

export function createMonthShiftFunction(mode: FUNCTION_NAMES_DATE): Ctor<BaseFunction> {
    return class extends BaseFunction {
        override minParams = 2;
        override maxParams = 2;
        override rejectsMultiCellReference = true;
        override needsReferenceObject = true;

        override calculate(start: BaseValueObject | BaseReferenceObject, months: BaseValueObject | BaseReferenceObject): BaseValueObject {
            const dateSystem = this.getDateSystem();
            const options = { dateSystem, locale: this.getLocale() };
            const offset = dateSystem === DateSystem.Date1904 ? EXCEL_1904_OFFSET : 0;
            const monthEnd = mode === FUNCTION_NAMES_DATE.EOMONTH;
            const args = [this._resolveArgument(start, options), this._resolveArgument(months, options)];
            return calculateScalarArray(args, ([startValue, monthsValue]) => {
                const serial = monthShiftNumber(startValue, options);
                if (typeof serial !== 'number') {
                    return serial;
                }
                if (!(serial >= 0 && serial < getDateSystemMaxSerial(dateSystem) + 1)) {
                    return ErrorValueObject.create(ErrorType.NUM);
                }
                const delta = monthShiftNumber(monthsValue, options);
                if (typeof delta !== 'number') {
                    return delta;
                }
                // Excel shifts a textual serial in the 1900 calendar even in a 1904 workbook.
                const baseSerial = Math.floor(startValue.isString() ? serial : serial + offset);
                const target = shiftCalendarMonth(baseSerial, Math.trunc(delta), monthEnd);
                return target === undefined
                    ? ErrorValueObject.create(ErrorType.NUM)
                    : NumberValueObject.create(target - offset, monthEnd ? undefined : DEFAULT_DATE_FORMAT);
            });
        }

        private _resolveArgument(input: BaseValueObject | BaseReferenceObject, options: ParseOptions): BaseValueObject {
            const cell = scalarDateArgument(input);
            if (!input.isReferenceObject()) {
                return cell;
            }
            if (!cell.isString()) {
                return cell;
            }
            // Text from a single-cell reference is coerced to a workbook serial.
            const value = monthShiftNumber(cell, options);
            return typeof value === 'number' ? NumberValueObject.create(value) : value;
        }
    };
}

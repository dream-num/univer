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
    DateGroupPreparation,
    DateGroupValidation,
    IDateGroupContext,
    IDateGroupSelection,
} from '../types/interfaces/date-group-filter';
import type { IExcelDateTimeParts } from './numfmt/serial-date';
import { DateSystem } from '../types/enum/date-system';
import { u_DAY, u_MONTH, u_YEAR } from './numfmt/constants';
import { getValueFormatSection } from './numfmt/format-number';
import { parsePattern } from './numfmt/parse-pattern';
import { excelDateTimePartsToSerial, excelSerialToDateTimeParts, getDateSystemMaxSerial } from './numfmt/serial-date';

const GROUPINGS = ['year', 'month', 'day', 'hour', 'minute', 'second'] as const;
const FIELD_LIMITS = [[1, 9999], [1, 12], [1, 31], [0, 23], [0, 59], [0, 59]] as const;
const KEY_RADICES = [1, 13, 32, 24, 60, 60] as const;
const SECONDS_PER_DAY = 86400;

/** Parse once per effective pattern; the owning module controls matcher reuse and disposal. */
export function prepareDateGroupFilterFormat(pattern: string): (serial: number) => boolean {
    try {
        const { partitions } = parsePattern(pattern || 'General');
        return (serial) => {
            if (!Number.isFinite(serial)) {
                return false;
            }
            const section = getValueFormatSection(serial, partitions);
            return !!section && 'date' in section && !!(section.date & (u_YEAR | u_MONTH | u_DAY));
        };
    } catch {
        return () => false;
    }
}

/** Validate stored structure without interpreting a calendar or requiring a workbook. */
export function validateDateGroupSelection(value: unknown): DateGroupValidation {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return { status: 'invalid', reason: 'invalid-date-group-selection' };
    }
    const selection = value as Record<string, unknown>;
    if (!Array.isArray(selection.dateGroupItems) || (
        selection.calendarType !== undefined && (typeof selection.calendarType !== 'string' || !selection.calendarType)
    )) {
        return { status: 'invalid', reason: 'invalid-date-group-selection' };
    }
    for (const item of selection.dateGroupItems) {
        if (typeof item !== 'object' || item === null || Array.isArray(item)) {
            return { status: 'invalid', reason: 'invalid-date-group-item' };
        }
        const group = item as Record<string, unknown>;
        const depth = GROUPINGS.findIndex((grouping) => grouping === group.dateTimeGrouping);
        if (depth < 0) {
            return { status: 'invalid', reason: 'invalid-date-group-granularity' };
        }
        for (let index = 0; index < GROUPINGS.length; index++) {
            const field = group[GROUPINGS[index]];
            if (field === undefined && index > depth) {
                continue;
            }
            const [minimum, maximum] = FIELD_LIMITS[index];
            if (typeof field !== 'number' || !Number.isInteger(field) || field < minimum || field > maximum) {
                return { status: 'invalid', reason: `invalid-date-group-${GROUPINGS[index]}` };
            }
        }
    }
    return { status: 'valid' };
}

/** Excel date filtering rounds in serial precision before extracting clock fields. */
export function getDateGroupFilterParts(serial: number, context: IDateGroupContext): IExcelDateTimeParts | null {
    if ((context.dateSystem !== DateSystem.Date1900 && context.dateSystem !== DateSystem.Date1904) ||
        !Number.isFinite(serial) || serial < 0 || serial >= getDateSystemMaxSerial(context.dateSystem) + 1) {
        return null;
    }
    // Rounding the isolated fractional seconds changes half-second results at Excel double boundaries.
    const rounded = serial + 0.5 / SECONDS_PER_DAY;
    const day = Math.floor(rounded);
    const parts = excelSerialToDateTimeParts(day, context);
    if (!parts) {
        return null;
    }
    const seconds = Math.floor((rounded - day) * SECONDS_PER_DAY);
    parts.hours = Math.floor(seconds / 3600);
    parts.minutes = Math.floor(seconds / 60) % 60;
    parts.seconds = seconds % 60;
    return parts;
}

/** Prepare bounded prefix lookups; callers own reuse and invalidation, never the persisted selection. */
export function prepareDateGroupFilter(selection: IDateGroupSelection, context: IDateGroupContext): DateGroupPreparation {
    const validation = validateDateGroupSelection(selection);
    if (validation.status === 'invalid') {
        return validation;
    }
    if (selection.dateGroupItems.length === 0) {
        return { status: 'ready', matches: () => false };
    }
    const calendarType = selection.calendarType;
    if (calendarType !== undefined && calendarType !== 'none' && calendarType !== 'gregorian') {
        return { status: 'unsupported', calendarType };
    }
    if (context.dateSystem !== DateSystem.Date1900 && context.dateSystem !== DateSystem.Date1904) {
        return { status: 'invalid', reason: 'invalid-date-system' };
    }
    const preparedContext = { dateSystem: context.dateSystem };
    const keys = GROUPINGS.map(() => new Set<number>());
    for (const item of selection.dateGroupItems) {
        const depth = GROUPINGS.indexOf(item.dateTimeGrouping);
        const serial = excelDateTimePartsToSerial({
            year: item.year,
            month: depth >= 1 ? item.month! : 1,
            day: depth >= 2 ? item.day! : 1,
            hours: depth >= 3 ? item.hour! : 0,
            minutes: depth >= 4 ? item.minute! : 0,
            seconds: depth >= 5 ? item.second! : 0,
            fractionalSecond: 0,
        }, preparedContext);
        if (serial === null) {
            return { status: 'invalid', reason: 'invalid-date-group-date' };
        }
        let key = item.year;
        for (let index = 1; index <= depth; index++) {
            key = key * KEY_RADICES[index] + item[GROUPINGS[index]]!;
        }
        keys[depth].add(key);
    }
    return {
        status: 'ready',
        matches(serial) {
            const parts = getDateGroupFilterParts(serial, preparedContext);
            if (!parts) {
                return false;
            }
            let key = parts.year;
            if (keys[0].has(key)) {
                return true;
            }
            key = key * 13 + parts.month;
            if (keys[1].has(key)) {
                return true;
            }
            key = key * 32 + parts.day;
            if (keys[2].has(key)) {
                return true;
            }
            key = key * 24 + parts.hours;
            if (keys[3].has(key)) {
                return true;
            }
            key = key * 60 + parts.minutes;
            return keys[4].has(key) || keys[5].has(key * 60 + parts.seconds);
        },
    };
}

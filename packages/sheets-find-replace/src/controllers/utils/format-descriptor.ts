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

import { isDefaultFormat, numfmt } from '@univerjs/core';

// 27-bit format section descriptor packed into a single V8 31-bit SMI number.
export const FMT_KIND_MASK = 0x3;
export const FMT_KIND_NUMBER = 0;
export const FMT_KIND_PERCENT = 1;
export const FMT_KIND_DURATION = 2;
export const FMT_KIND_TEMPORAL = 3;

export const FIELD_NONE = 0;
export const FIELD_NUMERIC = 1; // unpadded m/d/h/s or 2-digit yy
export const FIELD_PADDED = 2; // padded mm/dd/hh/ss or 4-digit yyyy
export const FIELD_TEXT = 3; // mmm..mmmmm, ddd/dddd, or non-Gregorian/era year

export const FMT_YEAR_SHIFT = 2; // bits 2..3
export const FMT_MONTH_SHIFT = 4; // bits 4..5
export const FMT_DAY_SHIFT = 6; // bits 6..7
export const FMT_HOUR_SHIFT = 8; // bits 8..9
export const FMT_MINUTE_SHIFT = 10; // bits 10..11
export const FMT_SECOND_SHIFT = 12; // bits 12..13
export const FMT_FRAC_SHIFT = 14; // bits 14..15 (0..3 displayed fractional second digits)
export const FMT_ELAPSED_SHIFT = 16; // bits 16..17 (0=none, 1=hours, 2=minutes, 3=seconds)
export const FMT_MERIDIEM_SHIFT = 18; // bits 18..19 (0=none, 1=suffix, 2=prefix)
export const FMT_DATE_ORDER_SHIFT = 20; // bits 20..21 (0=YMD, 1=MDY, 2=DMY)
export const FMT_HAS_TEXT_BIT = 1 << 22;
export const FMT_IS_12H_BIT = 1 << 23;
export const FMT_HAS_ALPHA_BIT = 1 << 24;

export const ELAPSED_NONE = 0;
export const ELAPSED_HOURS = 1;
export const ELAPSED_MINUTES = 2;
export const ELAPSED_SECONDS = 3;

export const MERIDIEM_NONE = 0;
export const MERIDIEM_SUFFIX = 1;
export const MERIDIEM_PREFIX = 2;

export const DATE_ORDER_YMD = 0;
export const DATE_ORDER_MDY = 1;
export const DATE_ORDER_DMY = 2;

export const COND_NONE = 0;
export const COND_LT = 1;
export const COND_LE = 2;
export const COND_GT = 3;
export const COND_GE = 4;
export const COND_EQ = 5;
export const COND_NE = 6;

export interface ITemporalEditToken {
    /** 0=literal, 1=year, 2=month, 3=day, 4=hour, 5=minute, 6=second, 7=meridiem */
    readonly kind: number;
    readonly literal?: string;
}

export interface ITemporalEditDescriptor {
    readonly editPattern: string;
    readonly kind: 'date' | 'time' | 'datetime';
    readonly dateOrder: number;
}

export interface ICompiledFormatSection {
    readonly flags: number;
    readonly condOp: number;
    readonly condValue: number;
    temporalInfo?: ITemporalEditDescriptor | null;
    displayPattern?: string;
    editPlan?: readonly ITemporalEditToken[];
    lastDaySerial?: number;
    lastDayText?: string;
}

export type FormatDescriptorCache = Map<string, readonly ICompiledFormatSection[]>;

export function getFormatKind(flags: number): number {
    return flags & FMT_KIND_MASK;
}

export function getFormatField(flags: number, shift: number): number {
    return (flags >>> shift) & 0x3;
}

export function getFormatFracDigits(flags: number): number {
    return (flags >>> FMT_FRAC_SHIFT) & 0x3;
}

export function getFormatElapsedUnit(flags: number): number {
    return (flags >>> FMT_ELAPSED_SHIFT) & 0x3;
}

export function getFormatMeridiemMode(flags: number): number {
    return (flags >>> FMT_MERIDIEM_SHIFT) & 0x3;
}

export function hasFormatAlpha(flags: number): boolean {
    return (flags & FMT_HAS_ALPHA_BIT) !== 0;
}

export function getFormatDateOrder(flags: number): number {
    return (flags >>> FMT_DATE_ORDER_SHIFT) & 0x3;
}

export function isSafeNumfmtPattern(pattern: string): boolean {
    return !isDefaultFormat(pattern) && !(pattern in Object.prototype) && numfmt.isValidFormat(pattern);
}

function parseConditionOp(operator: string): number {
    switch (operator) {
        case '<': return COND_LT;
        case '<=': return COND_LE;
        case '>': return COND_GT;
        case '>=': return COND_GE;
        case '=': return COND_EQ;
        case '<>': return COND_NE;
        default: return COND_NONE;
    }
}

function matchesCondition(op: number, operand: number, value: number): boolean {
    switch (op) {
        case COND_NONE: return true;
        case COND_LT: return value < operand;
        case COND_LE: return value <= operand;
        case COND_GT: return value > operand;
        case COND_GE: return value >= operand;
        case COND_EQ: return value === operand;
        case COND_NE: return value !== operand;
        default: return false;
    }
}

function mergeFieldMode(current: number, next: number): number {
    if (next === FIELD_NONE) {
        return current;
    }
    if (current === FIELD_NONE || current === FIELD_TEXT) {
        return next;
    }
    if (next === FIELD_TEXT) {
        return current;
    }
    return next === FIELD_PADDED ? FIELD_PADDED : current;
}

function countFractionalSecondDigits(tokens: readonly numfmt.FormatToken[], index: number): number {
    const { POINT, ZERO } = numfmt.tokenTypes;
    if (tokens[index + 1]?.type !== POINT) {
        return 0;
    }
    let count = 0;
    while (count < 3 && tokens[index + 2 + count]?.type === ZERO) {
        count++;
    }
    return count;
}

function getElapsedUnitCode(unitChar: string): number {
    if (unitChar === 'h') return ELAPSED_HOURS;
    if (unitChar === 'm') return ELAPSED_MINUTES;
    if (unitChar === 's') return ELAPSED_SECONDS;
    return ELAPSED_NONE;
}

interface ITokenScanState {
    yearMode: number;
    monthMode: number;
    dayMode: number;
    hourMode: number;
    minuteMode: number;
    secondMode: number;
    fracDigits: number;
    elapsedUnit: number;
    meridiemMode: number;
    hasAlpha: boolean;
    seenTimeField: boolean;
    previousField: number; // 0=none, 1=hour, 2=minute, 3=second, 4=month
    previousAvailable: boolean;
    pendingMonthMode: number;
}

function flushPendingMonth(state: ITokenScanState): void {
    if (state.pendingMonthMode !== FIELD_NONE) {
        state.monthMode = mergeFieldMode(state.monthMode, state.pendingMonthMode);
        state.pendingMonthMode = FIELD_NONE;
    }
}

function applyDateTimeToken(
    code: string,
    tokens: readonly numfmt.FormatToken[],
    index: number,
    state: ITokenScanState
): void {
    const first = code[0];
    if (first === 'y') {
        flushPendingMonth(state);
        state.yearMode = mergeFieldMode(state.yearMode, code.length <= 2 ? FIELD_NUMERIC : FIELD_PADDED);
        state.previousField = 0;
        state.previousAvailable = false;
        return;
    }
    if (first === 'e' || first === 'b') {
        flushPendingMonth(state);
        state.yearMode = mergeFieldMode(state.yearMode, FIELD_TEXT);
        state.previousField = 0;
        state.previousAvailable = false;
        return;
    }
    if (first === 'd') {
        flushPendingMonth(state);
        const mode = code.length > 2 ? FIELD_TEXT : code.length === 2 ? FIELD_PADDED : FIELD_NUMERIC;
        state.dayMode = mergeFieldMode(state.dayMode, mode);
        if (code.length > 2) {
            state.hasAlpha = true;
        }
        state.previousField = 0;
        state.previousAvailable = false;
        return;
    }
    if (first === 'h') {
        flushPendingMonth(state);
        state.hourMode = mergeFieldMode(state.hourMode, code.length >= 2 ? FIELD_PADDED : FIELD_NUMERIC);
        state.seenTimeField = true;
        state.previousField = 1;
        state.previousAvailable = true;
        return;
    }
    if (first === 's') {
        state.secondMode = mergeFieldMode(state.secondMode, code.length >= 2 ? FIELD_PADDED : FIELD_NUMERIC);
        state.fracDigits = Math.max(state.fracDigits, countFractionalSecondDigits(tokens, index));
        state.seenTimeField = true;
        if (state.pendingMonthMode !== FIELD_NONE) {
            state.minuteMode = mergeFieldMode(state.minuteMode, state.pendingMonthMode);
            state.pendingMonthMode = FIELD_NONE;
            state.previousField = 3;
            state.previousAvailable = false;
        } else {
            state.previousAvailable = state.previousField !== 2;
            state.previousField = 3;
        }
        return;
    }
    if (first === 'm') {
        if (code.length > 2) {
            flushPendingMonth(state);
            state.monthMode = mergeFieldMode(state.monthMode, FIELD_TEXT);
            state.hasAlpha = true;
            state.previousField = 4;
            state.previousAvailable = false;
            return;
        }
        const mode = code.length === 2 ? FIELD_PADDED : FIELD_NUMERIC;
        if (state.previousAvailable && (state.previousField === 1 || state.previousField === 3)) {
            state.minuteMode = mergeFieldMode(state.minuteMode, mode);
            state.seenTimeField = true;
            state.previousField = 2;
            state.previousAvailable = false;
            state.pendingMonthMode = FIELD_NONE;
            return;
        }
        flushPendingMonth(state);
        state.pendingMonthMode = mode;
        state.previousField = 4;
        state.previousAvailable = true;
    }
}

// Single-pass token compiler packing a section into one 31-bit SMI descriptor.
// eslint-disable-next-line max-lines-per-function, complexity
function compileFormatSection(tokens: readonly numfmt.FormatToken[]): ICompiledFormatSection {
    const { AMPM, CONDITION, DATETIME, DURATION, PERCENT, TEXT } = numfmt.tokenTypes;
    let condOp = COND_NONE;
    let condValue = 0;
    let hasDuration = false;
    let hasTemporal = false;
    let hasPercent = false;
    let hasText = false;

    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (token.type === CONDITION && condOp === COND_NONE) {
            condOp = parseConditionOp(token.value[0]);
            condValue = Number.parseFloat(token.value[1]);
        } else if (token.type === DURATION) {
            hasDuration = true;
        } else if (token.type === DATETIME || token.type === AMPM) {
            hasTemporal = true;
        } else if (token.type === PERCENT) {
            hasPercent = true;
        } else if (token.type === TEXT) {
            hasText = true;
        }
    }

    let kind = FMT_KIND_NUMBER;
    if (hasDuration) {
        kind = FMT_KIND_DURATION;
    } else if (hasTemporal) {
        kind = FMT_KIND_TEMPORAL;
    } else if (hasPercent) {
        kind = FMT_KIND_PERCENT;
    }

    let flags = kind | (hasText ? FMT_HAS_TEXT_BIT : 0);
    if (kind !== FMT_KIND_TEMPORAL && kind !== FMT_KIND_DURATION) {
        return { flags, condOp, condValue };
    }

    const state: ITokenScanState = {
        yearMode: FIELD_NONE,
        monthMode: FIELD_NONE,
        dayMode: FIELD_NONE,
        hourMode: FIELD_NONE,
        minuteMode: FIELD_NONE,
        secondMode: FIELD_NONE,
        fracDigits: 0,
        elapsedUnit: ELAPSED_NONE,
        meridiemMode: MERIDIEM_NONE,
        hasAlpha: false,
        seenTimeField: false,
        previousField: 0,
        previousAvailable: false,
        pendingMonthMode: FIELD_NONE,
    };

    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (token.type === AMPM) {
            flushPendingMonth(state);
            state.meridiemMode = state.seenTimeField ? MERIDIEM_SUFFIX : MERIDIEM_PREFIX;
            state.hasAlpha = true;
        } else if (token.type === DURATION) {
            flushPendingMonth(state);
            const raw = String(token.value).toLowerCase();
            const unit = getElapsedUnitCode(raw[0]);
            const mode = raw.length >= 2 ? FIELD_PADDED : FIELD_NUMERIC;
            if (unit !== ELAPSED_NONE) {
                if (state.elapsedUnit === ELAPSED_NONE) {
                    state.elapsedUnit = unit;
                }
                state.seenTimeField = true;
                if (unit === ELAPSED_HOURS) {
                    state.hourMode = mergeFieldMode(state.hourMode, mode);
                    state.previousField = 1;
                    state.previousAvailable = true;
                } else if (unit === ELAPSED_MINUTES) {
                    state.minuteMode = mergeFieldMode(state.minuteMode, mode);
                    state.previousField = 2;
                    state.previousAvailable = false;
                } else {
                    state.secondMode = mergeFieldMode(state.secondMode, mode);
                    state.fracDigits = Math.max(state.fracDigits, countFractionalSecondDigits(tokens, i));
                    state.previousField = 3;
                    state.previousAvailable = true;
                }
            }
        } else if (token.type === DATETIME) {
            applyDateTimeToken(String(token.value).toLowerCase(), tokens, i, state);
        }
    }

    flushPendingMonth(state);

    flags |=
        (state.yearMode << FMT_YEAR_SHIFT) |
        (state.monthMode << FMT_MONTH_SHIFT) |
        (state.dayMode << FMT_DAY_SHIFT) |
        (state.hourMode << FMT_HOUR_SHIFT) |
        (state.minuteMode << FMT_MINUTE_SHIFT) |
        (state.secondMode << FMT_SECOND_SHIFT) |
        (state.fracDigits << FMT_FRAC_SHIFT) |
        (state.elapsedUnit << FMT_ELAPSED_SHIFT) |
        (state.meridiemMode << FMT_MERIDIEM_SHIFT) |
        (state.meridiemMode !== MERIDIEM_NONE ? FMT_IS_12H_BIT : 0) |
        (state.hasAlpha ? FMT_HAS_ALPHA_BIT : 0);

    return { flags, condOp, condValue };
}

export function getCompiledFormatSections(
    pattern: string,
    cache: FormatDescriptorCache
): readonly ICompiledFormatSection[] {
    const cached = cache.get(pattern);
    if (cached) {
        return cached;
    }

    const rawSections: ICompiledFormatSection[] = [];
    if (isSafeNumfmtPattern(pattern)) {
        let tokens: numfmt.FormatToken[] = [];
        for (const token of numfmt.tokenize(pattern)) {
            if (token.type === numfmt.tokenTypes.BREAK) {
                rawSections.push(compileFormatSection(tokens));
                tokens = [];
            } else {
                tokens.push(token);
            }
        }
        rawSections.push(compileFormatSection(tokens));
    }

    let sections = rawSections.slice(0, 3);
    const hasCondition = rawSections.some((section) => section.condOp !== COND_NONE);
    if (hasCondition) {
        if (sections.length > 0 && sections[0].condOp === COND_NONE) {
            sections[0] = { ...sections[0], condOp: COND_GT, condValue: 0 };
        }
        if (sections.length === 1) {
            sections.push({ flags: FMT_KIND_NUMBER, condOp: COND_NONE, condValue: 0 });
        }
    } else {
        if (rawSections.length < 4) {
            sections = sections.filter((section) => (section.flags & FMT_HAS_TEXT_BIT) === 0);
        }
        if (sections.length === 2) {
            // Two-section non-conditional formats apply section 0 to >= 0 and section 1 to < 0.
            sections[0] = { ...sections[0], condOp: COND_GE, condValue: 0 };
            sections[1] = { ...sections[1], condOp: COND_LT, condValue: 0 };
        } else if (sections.length === 3) {
            sections[0] = { ...sections[0], condOp: COND_GT, condValue: 0 };
            sections[1] = { ...sections[1], condOp: COND_LT, condValue: 0 };
            sections[2] = { ...sections[2], condOp: COND_NONE, condValue: 0 };
        }
    }

    cache.set(pattern, sections);
    return sections;
}

export function selectCompiledSection(
    pattern: string,
    serial: number,
    cache: FormatDescriptorCache
): ICompiledFormatSection | undefined {
    const sections = getCompiledFormatSections(pattern, cache);
    if (sections.length === 1 && sections[0].condOp === COND_NONE) {
        return sections[0];
    }
    for (let i = 0; i < sections.length; i++) {
        const section = sections[i];
        if (matchesCondition(section.condOp, section.condValue, serial)) {
            return section;
        }
    }
    return undefined;
}

export function inferDateOrderFromEditPattern(editPattern: string): number {
    const first = editPattern[0];
    if (first === 'd' || first === 'D') {
        return DATE_ORDER_DMY;
    }
    if (first === 'm' || first === 'M') {
        return DATE_ORDER_MDY;
    }
    return DATE_ORDER_YMD;
}

export function resolveTemporalEditPattern(
    pattern: string,
    serial: number,
    section: ICompiledFormatSection
): ITemporalEditDescriptor | null {
    if (section.temporalInfo === undefined) {
        try {
            const resolved = numfmt.getDateTimeEditPattern(pattern, serial);
            const type = resolved ? numfmt.getFormatInfo(resolved).type : null;
            if (resolved && (type === 'date' || type === 'time' || type === 'datetime')) {
                section.temporalInfo = {
                    editPattern: resolved,
                    kind: type,
                    dateOrder: inferDateOrderFromEditPattern(resolved),
                };
            } else {
                section.temporalInfo = null;
            }
        } catch {
            section.temporalInfo = null;
        }
    }
    return section.temporalInfo;
}

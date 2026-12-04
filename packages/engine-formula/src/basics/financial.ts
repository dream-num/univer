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

import { DateSystem, excelDateSerial, excelDateTimePartsToSerial, excelSerialToDate, excelSerialToDateTimeParts } from '@univerjs/core';
import {
    dateAddMonths,
    getDaysInMonth,
    getTwoDateDaysByBasis,
    isLeapYear,
} from './date';
import { ErrorType } from './error-type';

interface ICouponDateParts {
    year: number;
    month: number;
    day: number;
    monthEnd: boolean;
}

interface ICouponSchedule {
    previousSerial: number;
    nextSerial: number;
    count: number;
}

const COUPON_DATE_PARTS_OPTIONS = { hours: 0, minutes: 0, seconds: 0, fractionalSecond: 0 };

export function getCouponDateParts(serial: number, dateSystem: DateSystem): ICouponDateParts {
    const parts = excelSerialToDateTimeParts(serial, { dateSystem });

    if (parts) {
        return {
            year: parts.year,
            month: parts.month,
            day: parts.day,
            monthEnd: parts.day === getDaysInMonth(parts.year, parts.month - 1),
        };
    }

    const date = excelSerialToDate(serial, dateSystem);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDate();

    return { year, month, day, monthEnd: day === getDaysInMonth(year, month - 1) };
}

export function getCouponDateSerial(parts: ICouponDateParts, dateSystem: DateSystem): number {
    if (dateSystem === DateSystem.Date1900 && parts.year === 1900 && parts.month === 1 && parts.day === 0) {
        return 0;
    }

    if (dateSystem === DateSystem.Date1900 && parts.year === 1900 && parts.month === 2 && parts.day === 29) {
        return 60;
    }

    const serial = excelDateTimePartsToSerial({
        year: parts.year,
        month: parts.month,
        day: parts.day,
        ...COUPON_DATE_PARTS_OPTIONS,
    }, { dateSystem });

    if (serial != null) {
        return serial;
    }

    return excelDateSerial(new Date(Date.UTC(parts.year, parts.month - 1, parts.day)), dateSystem);
}

function compareCouponDate(left: ICouponDateParts, right: ICouponDateParts): number {
    if (left.year !== right.year) {
        return left.year - right.year;
    }

    if (left.month !== right.month) {
        return left.month - right.month;
    }

    return left.day - right.day;
}

export function getMaturityBondActualYearDays(issue: number, settlement: number, dateSystem: DateSystem): number {
    const start = getCouponDateParts(issue, dateSystem);
    const end = getCouponDateParts(settlement, dateSystem);
    const yearCount = end.year - start.year + 1;
    if (yearCount === 1) {
        return isLeapYear(start.year) ? 366 : 365;
    }
    if (yearCount === 2 && compareCouponDate(end, { ...start, year: end.year }) <= 0) {
        const leapYear = isLeapYear(start.year) ? start.year : end.year;
        if (!isLeapYear(leapYear)) {
            return 365;
        }
        const leapDay = getCouponDateSerial({ year: leapYear, month: 2, day: 29, monthEnd: true }, dateSystem);
        return issue <= leapDay && leapDay <= settlement ? 366 : 365;
    }

    let leapDays = 0;
    for (let year = start.year; year <= end.year; year++) {
        if (isLeapYear(year)) {
            leapDays++;
        }
    }
    return 365 + leapDays / yearCount;
}

// Excel keeps the maturity day/month-end rule for every coupon period; it must not be inferred from an intermediate date.
export function addCouponMonths(parts: ICouponDateParts, months: number): ICouponDateParts {
    const monthIndex = parts.year * 12 + parts.month - 1 + months;
    const year = Math.floor(monthIndex / 12);
    const month = monthIndex - year * 12 + 1;
    const maxDay = getDaysInMonth(year, month - 1);
    const day = parts.monthEnd ? maxDay : Math.min(parts.day, maxDay);

    return { year, month, day, monthEnd: parts.monthEnd };
}

function getCouponSchedule(
    settlementSerialNumber: number,
    maturitySerialNumber: number,
    frequency: number,
    dateSystem: DateSystem
): ICouponSchedule {
    const settlement = getCouponDateParts(settlementSerialNumber, dateSystem);
    const maturity = getCouponDateParts(maturitySerialNumber, dateSystem);
    const periodMonths = 12 / frequency;
    let candidate: ICouponDateParts = {
        ...maturity,
        year: settlement.year,
    };

    if (compareCouponDate(candidate, settlement) < 0) {
        candidate = { ...candidate, year: candidate.year + 1 };
    }

    while (compareCouponDate(candidate, settlement) > 0) {
        candidate = addCouponMonths(candidate, -periodMonths);
    }

    const previousSerial = getCouponDateSerial(candidate, dateSystem);
    const nextSerial = getCouponDateSerial(addCouponMonths(candidate, periodMonths), dateSystem);

    let count = 0;
    let countCandidate = maturity;
    while (compareCouponDate(countCandidate, settlement) > 0) {
        countCandidate = addCouponMonths(countCandidate, -periodMonths);
        count++;
    }

    return { previousSerial, nextSerial, count };
}

export function calculateAccruedInterest(
    issue: number,
    first: number,
    settlement: number,
    rate: number,
    par: number,
    frequency: number,
    basis: number,
    fromIssue: boolean,
    dateSystem: DateSystem
): number | ErrorType {
    const months = 12 / frequency;
    const anchor = getCouponDateParts(first, dateSystem);
    const issued = getCouponDateParts(issue, dateSystem);
    const couponAt = (index: number) => getCouponDateSerial(addCouponMonths(anchor, index * months), dateSystem);
    let index = Math.trunc(((issued.year - anchor.year) * 12 + issued.month - anchor.month) / months);
    if (couponAt(index) > issue) index--;
    let previous = couponAt(index);
    if (dateSystem === DateSystem.Date1900 && previous <= 0) return ErrorType.NUM;

    const periodLength = (start: number, end: number) => basis === 1 ? end - start : (basis === 3 ? 365 : 360) / frequency;
    const firstLength = periodLength(couponAt(-1), first);
    if (!fromIssue && first < settlement) {
        return rate * par / frequency * accruedDays(issue, settlement, basis, dateSystem) / firstLength;
    }

    let accrued = 0;
    while (previous < settlement) {
        const next = couponAt(++index);
        if (next <= previous) return ErrorType.NUM;
        if (issue <= previous && next <= settlement) {
            accrued += 1;
        } else {
            const length = previous >= first ? firstLength : periodLength(previous, next);
            accrued += accruedDays(Math.max(issue, previous), Math.min(settlement, next), basis, dateSystem) / length;
        }
        previous = next;
    }
    return rate * par / frequency * accrued;
}

export function accruedDays(start: number, end: number, basis: number, dateSystem: DateSystem): number {
    if (basis !== 0) return getTwoDateDaysByBasis(start, end, basis, dateSystem).days;

    return accruedDaysBetweenParts(getCouponDateParts(start, dateSystem), getCouponDateParts(end, dateSystem));
}

export function accruedDaysBetweenParts(from: ICouponDateParts, to: ICouponDateParts): number {
    const lastFebruaryFrom = from.month === 2 && from.monthEnd;
    const lastFebruaryTo = to.month === 2 && to.monthEnd;
    const firstDay = lastFebruaryFrom ? 30 : Math.min(from.day, 30);
    const lastDay = (lastFebruaryFrom && lastFebruaryTo) || (to.day === 31 && firstDay === 30) ? 30 : to.day;
    return (to.year - from.year) * 360 + (to.month - from.month) * 30 + lastDay - firstDay;
}

export function calculateCoupdaybs(settlementSerialNumber: number, maturitySerialNumber: number, frequency: number, basis: number, dateSystem = DateSystem.Date1900): number {
    const coupDateSerialNumber = calculateCouppcd(settlementSerialNumber, maturitySerialNumber, frequency, dateSystem);

    const { days } = getTwoDateDaysByBasis(coupDateSerialNumber, settlementSerialNumber, basis, dateSystem);

    return days;
}

export function calculateCoupdays(settlementSerialNumber: number, maturitySerialNumber: number, frequency: number, basis: number, dateSystem = DateSystem.Date1900): number {
    let result;

    if (basis === 1) {
        const beforeSettlementDateSerialNumber = calculateCouppcd(settlementSerialNumber, maturitySerialNumber, frequency, dateSystem);

        const afterSettlementDateSerialNumber = getCouponSchedule(settlementSerialNumber, maturitySerialNumber, frequency, dateSystem).nextSerial;

        // special handle for excel
        if (beforeSettlementDateSerialNumber < 0 && frequency === 1) {
            result = 365;
        } else if (dateSystem === DateSystem.Date1900 && settlementSerialNumber === 0 && frequency === 2 && beforeSettlementDateSerialNumber < 0) {
            result = 184;
        } else {
            result = afterSettlementDateSerialNumber - beforeSettlementDateSerialNumber;
        }
    } else if (basis === 3) {
        result = 365 / frequency;
    } else {
        result = 360 / frequency;
    }

    return result;
}

export function calculateCoupncd(settlementSerialNumber: number, maturitySerialNumber: number, frequency: number, dateSystem = DateSystem.Date1900): number {
    return getCouponSchedule(settlementSerialNumber, maturitySerialNumber, frequency, dateSystem).nextSerial;
}

export function calculateCoupnum(settlementSerialNumber: number, maturitySerialNumber: number, frequency: number, dateSystem = DateSystem.Date1900): number {
    return getCouponSchedule(settlementSerialNumber, maturitySerialNumber, frequency, dateSystem).count;
}

export function calculateCouppcd(settlementSerialNumber: number, maturitySerialNumber: number, frequency: number, dateSystem = DateSystem.Date1900): number {
    return getCouponSchedule(settlementSerialNumber, maturitySerialNumber, frequency, dateSystem).previousSerial;
}

export function calculateCompoundingTerm(rate: number, periods: number): number {
    if (!Number.isInteger(periods) || Math.abs(periods) > 0x7FFF_FFFF) {
        return (1 + rate) ** periods;
    }

    // Integer multiplication preserves the compounding factor in loan balances.
    let term = 1;
    let factor = 1 + rate;
    for (let exponent = Math.abs(periods); exponent > 0; exponent = Math.floor(exponent / 2)) {
        if (exponent % 2 === 1) {
            term *= factor;
        }
        factor *= factor;
    }
    return periods < 0 ? 1 / term : term;
}

export function calculatePMT(rate: number, nper: number, pv: number, fv: number, type: number): number {
    // type = 0  Payment at the end of the period
    // type = 1  Payment at the beginning of the period
    let result: number;

    if (rate === 0) {
        result = (pv + fv) / nper;
    } else {
        const term = (1 + rate) ** nper;

        result = type === 1
            ? ((fv * rate) / (term - 1) + (pv * rate) / (1 - 1 / term)) / (1 + rate)
            : (fv * rate) / (term - 1) + (pv * rate) / (1 - 1 / term);
    }

    return -result;
}

export function calculateFV(rate: number, nper: number, pmt: number, pv: number, type: number): number {
    // type = 0  Payment at the end of the period
    // type = 1  Payment at the beginning of the period
    let result: number;

    if (rate === 0) {
        result = pv + pmt * nper;
    } else {
        if (rate === -1 && nper === 0) {
            return Number.NaN;
        }

        const term = (1 + rate) ** nper;

        result = type === 1
            ? pv * term + (pmt * (1 + rate) * (term - 1)) / rate
            : pv * term + (pmt * (term - 1)) / rate;
    }

    return -result;
}

export function calculateNpv(rate: number, values: number[]): number {
    let res = 0;

    for (let i = 1; i <= values.length; i++) {
        res += values[i - 1] / ((1 + rate) ** i);
    }

    return res;
}

export function validCouppcdIsGte0ByTwoDate(date1SerialNumber: number, date2SerialNumber: number, frequency: number, dateSystem = DateSystem.Date1900): boolean {
    const couppcd = calculateCouppcd(date1SerialNumber, date2SerialNumber, frequency, dateSystem);
    return couppcd >= 0;
}

export function getDateSerialNumberByMonths(serialNumber: number, months: number, returnLastDay: boolean, dateSystem = DateSystem.Date1900): number {
    let date = excelSerialToDate(serialNumber, dateSystem);
    date = dateAddMonths(date, months);

    if (returnLastDay) {
        const year = date.getUTCFullYear();
        const month = date.getUTCMonth();
        const daysInMonth = getDaysInMonth(year, month);
        date.setUTCDate(daysInMonth);
    }

    return excelDateSerial(date, dateSystem);
}

export function calculateDDB(cost: number, salvage: number, life: number, period: number, factor: number): number {
    let oldCost = 0;
    let fdl = factor / life;

    if (fdl >= 1) {
        fdl = 1;
        oldCost = period === 1 ? cost : 0;
    } else {
        oldCost = cost * ((1 - fdl) ** (period - 1));
    }

    const newCost = cost * ((1 - fdl) ** period);

    let result = 0;

    if (newCost < salvage) {
        result = oldCost - salvage;
    } else {
        result = oldCost - newCost;
    }

    if (result < 0) {
        result = 0;
    }

    return result;
}

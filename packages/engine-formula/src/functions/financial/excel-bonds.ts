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

import { DateSystem, EXCEL_1904_OFFSET } from '@univerjs/core';
import type { FunctionVariantType } from '../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import type { NullValueObject } from '../../engine/value-object/primitive-object';
import {
    getDateSerialNumberByObject,
    getDaysInMonth,
    getFinancialNumberByObject,
    getYearFraction,
} from '../../basics/date';
import { ErrorType } from '../../basics/error-type';
import {
    accruedDays,
    accruedDaysBetweenParts,
    addCouponMonths,
    getCouponDateParts,
    getCouponDateSerial,
} from '../../basics/financial';
import { ErrorValueObject } from '../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';
import { mapFinancialScalars, resolveSingleCellArgument } from './scalar-arguments';

export interface IBondPeriod {
    readonly previous: number;
    readonly next: number;
    readonly count: number;
    readonly previousDate: ReturnType<typeof getCouponDateParts>;
}

interface IBondCashFlows {
    readonly frequency: number;
    readonly coupon: number;
    readonly firstCoupon: number;
    readonly accrued: number;
    readonly redemption: number;
    readonly subsequent: number;
    readonly remaining: number;
}

interface IYieldSchedule {
    readonly years: number;
    readonly count: number;
    readonly remaining: number;
}

export function getBondPeriod(settlement: number, maturity: number, frequency: number, dateSystem: DateSystem): IBondPeriod {
    const from = getCouponDateParts(settlement, dateSystem);
    const anchor = getCouponDateParts(maturity, dateSystem);
    const months = 12 / frequency;
    const distance = (anchor.year - from.year) * 12 + anchor.month - from.month;
    const useDayBeforeMonthEnd = dateSystem === DateSystem.Date1904 && anchor.day === getDaysInMonth(anchor.year, anchor.month - 1) - 1;
    const couponAt = (count: number) => {
        const coupon = addCouponMonths(anchor, -count * months);
        if (useDayBeforeMonthEnd) {
            coupon.day = getDaysInMonth(coupon.year, coupon.month - 1) - 1;
        }
        return coupon;
    };
    let count = Math.floor(distance / months);
    let previousDate = couponAt(count);
    let previous = getCouponDateSerial(previousDate, dateSystem);
    if (previous > settlement) {
        count++;
        previousDate = couponAt(count);
        previous = getCouponDateSerial(previousDate, dateSystem);
    }
    const next = getCouponDateSerial(couponAt(count - 1), dateSystem);
    return { previous, next, count, previousDate };
}

export function periodLength(period: IBondPeriod, frequency: number, basis: number): number {
    if (basis === 1) return period.next - period.previous;
    return (basis === 3 ? 365 : 360) / frequency;
}

export function couponBasis(basis: number, dateSystem: DateSystem): number {
    return basis === 4 && dateSystem === DateSystem.Date1904 ? 0 : basis;
}

export function elapsedCouponDays(period: IBondPeriod, settlement: number, basis: number, dateSystem: DateSystem): number {
    if (basis === 0) {
        return accruedDaysBetweenParts(period.previousDate, getCouponDateParts(settlement, dateSystem));
    }
    return accruedDays(period.previous, settlement, basis, dateSystem);
}

function priceAt(flows: IBondCashFlows, yieldValue: number): number {
    const { frequency, accrued, coupon, firstCoupon, redemption, subsequent, remaining } = flows;
    const rate = yieldValue / frequency;
    if (subsequent === 0) return (redemption + firstCoupon) / (1 + rate * remaining) - accrued;
    if (rate <= -1) return NaN;
    const step = -Math.log1p(rate);
    const firstDiscount = Math.exp(remaining * step);
    const lastDiscount = Math.exp(subsequent * step);
    const tail = coupon === 0
        ? 0
        : rate === 0
            ? coupon * subsequent
            : coupon * Math.exp(step) * Math.expm1(subsequent * step) / Math.expm1(step);
    return firstDiscount * (firstCoupon + tail + redemption * lastDiscount) - accrued;
}

function yieldSlope(flows: IBondCashFlows, current: number, schedule: IYieldSchedule): number {
    const { count, remaining } = schedule;
    const step = -Math.log1p(current / flows.frequency);
    const total = step === 0 ? count : Math.expm1(count * step) / Math.expm1(step);
    // Use the expansion around zero so the two reciprocal terms do not cancel.
    const weightedOffset = Math.abs(step * count) < 0.0001
        ? (count - 1) / 2 + (count * count - 1) * step / 12
        : 1 / Math.expm1(-step) - count / Math.expm1(-count * step);
    const finalPeriod = remaining + count - 1;
    const coupons = flows.coupon * total * (remaining + weightedOffset);
    const redemption = flows.redemption * finalPeriod * Math.exp((count - 1) * step);
    return -(coupons + redemption) * Math.exp((remaining + 1) * step) / flows.frequency;
}

function yieldAt(flows: IBondCashFlows, target: number, schedule: IYieldSchedule): number {
    if (flows.subsequent === 0) {
        const dirtyPrice = target + flows.accrued;
        return (flows.redemption + flows.firstCoupon - dirtyPrice) / dirtyPrice * flows.frequency / flows.remaining;
    }
    const premium = target - 100;
    const { years } = schedule;
    let current = (flows.coupon * flows.frequency * years - premium) / (years * 100 + years * premium / 2 + premium / 4);
    for (let iteration = 1; iteration < 100; iteration++) {
        const adjustment = (target - priceAt(flows, current)) / yieldSlope(flows, current, schedule);
        if (!Number.isFinite(adjustment)) return NaN;
        if (Math.abs(adjustment) < 1e-10) return current;
        current += adjustment;
    }
    return NaN;
}

function oddAccrualDays(start: number, end: number, basis: number, dateSystem: DateSystem): number {
    const days = accruedDays(start, end, basis, dateSystem);
    if (basis !== 0 || dateSystem !== DateSystem.Date1904) return days;
    const from = getCouponDateParts(start, dateSystem);
    const to = getCouponDateParts(end, dateSystem);
    return to.month === 2 && to.monthEnd && from.day >= 30 && from.month !== 2 ? days + 30 - to.day : days;
}

function oddCouponAmounts(issue: number, settlement: number, first: number, frequency: number, basis: number, dateSystem: DateSystem): [number, number] {
    const months = 12 / frequency;
    const fixedLength = (basis === 3 ? 365 : 360) / frequency;
    let later = getCouponDateParts(first, dateSystem);
    if (dateSystem === DateSystem.Date1900) {
        // Quasi-coupon accrual moves backward by the calendar day of each coupon.
        later = { ...later, monthEnd: false };
    }
    let firstFraction = 0;
    let accrued = 0;
    for (;;) {
        const earlier = addCouponMonths(later, -months);
        const start = getCouponDateSerial(earlier, dateSystem);
        const end = getCouponDateSerial(later, dateSystem);
        const days = basis === 1 ? end - start : fixedLength;
        const accrualStart = Math.max(start, issue);
        const accrualEnd = Math.min(end, settlement);
        if (accrualEnd > accrualStart) {
            accrued += basis === 0 && dateSystem === DateSystem.Date1904 && issue <= start && end <= settlement
                ? 1
                : oddAccrualDays(accrualStart, accrualEnd, basis, dateSystem) / days;
        }
        if (start <= issue) {
            return [firstFraction + oddAccrualDays(issue, end, basis, dateSystem) / days, accrued];
        }
        if (!Number.isFinite(start) || start >= end) return [NaN, NaN];
        firstFraction++;
        later = earlier;
    }
}

function regularFlows(settlement: number, maturity: number, rate: number, redemption: number, frequency: number, basis: number, solvingYield: boolean, dateSystem: DateSystem): IBondCashFlows | undefined {
    const period = getBondPeriod(settlement, maturity, frequency, dateSystem);
    if (period.previous < 0 && dateSystem === DateSystem.Date1900) return undefined;
    const singleYield = solvingYield && period.count === 1;
    const effectiveBasis = singleYield && (basis === 2 || basis === 3) ? 1 : basis;
    const days = periodLength(period, frequency, effectiveBasis);
    const elapsed = elapsedCouponDays(period, settlement, effectiveBasis, dateSystem);
    const remaining = singleYield && dateSystem === DateSystem.Date1900
        ? accruedDays(settlement, maturity, effectiveBasis, dateSystem)
        : days - elapsed;
    const coupon = 100 * rate / frequency;
    return { frequency, coupon, firstCoupon: coupon, accrued: coupon * elapsed / days, redemption, subsequent: period.count - 1, remaining: remaining / days };
}

function firstOddFlows(settlement: number, maturity: number, issue: number, first: number, rate: number, redemption: number, frequency: number, basis: number, dateSystem: DateSystem): IBondCashFlows | undefined {
    if (issue >= settlement || settlement >= first || first >= maturity) return undefined;
    if (dateSystem === DateSystem.Date1900 && (issue === 0 || getBondPeriod(issue, first, frequency, dateSystem).previous < 0)) return undefined;
    const afterFirst = getBondPeriod(first, maturity, frequency, dateSystem);
    if (afterFirst.previous !== first) return undefined;
    const period = getBondPeriod(settlement, first, frequency, dateSystem);
    const days = periodLength(period, frequency, basis);
    const firstDays = accruedDays(issue, first, basis, dateSystem);
    const coupon = 100 * rate / frequency;
    if (firstDays < days) {
        return {
            frequency,
            coupon,
            redemption,
            firstCoupon: coupon * firstDays / days,
            accrued: coupon * accruedDays(issue, settlement, basis, dateSystem) / days,
            subsequent: afterFirst.count,
            remaining: accruedDays(settlement, first, basis, dateSystem) / days,
        };
    }
    const remainingDays = basis === 2 || basis === 3
        ? period.next - settlement
        : days - elapsedCouponDays(period, settlement, basis, dateSystem);
    const [firstFraction, accrued] = oddCouponAmounts(issue, settlement, first, frequency, basis, dateSystem);
    return {
        frequency,
        coupon,
        redemption,
        firstCoupon: coupon * firstFraction,
        accrued: coupon * accrued,
        subsequent: afterFirst.count,
        remaining: period.count - 1 + remainingDays / days,
    };
}

export function readBondValues(args: BaseValueObject[], dateCount: number, maxParams: number, dateSystem: DateSystem, requireDates = false): number[] | ErrorValueObject {
    const values: number[] = [];
    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        if (arg.isBoolean()) return ErrorValueObject.create(ErrorType.VALUE);
        if (index === maxParams - 1 && arg.isNull()) {
            values.push(0);
            continue;
        }
        if (requireDates && index < dateCount && arg.isNull() && (arg as NullValueObject).isOmitted()) {
            return ErrorValueObject.create(ErrorType.NA);
        }
        const value = index < dateCount ? getDateSerialNumberByObject(arg, dateSystem) : getFinancialNumberByObject(arg, dateSystem);
        if (typeof value !== 'number') return value;
        values.push(index < dateCount ? Math.floor(value) : value);
    }
    return values;
}

export abstract class ExcelBondFunction extends BaseFunction {
    override needsReferenceObject = true;

    protected abstract readonly odd: boolean;

    protected abstract readonly solvingYield: boolean;

    override calculate(...input: FunctionVariantType[]): BaseValueObject {
        return mapFinancialScalars(input.map(resolveSingleCellArgument), (args) => this._calculate(args));
    }

    private _calculate(args: BaseValueObject[]): BaseValueObject {
        const dateSystem = this.getDateSystem();
        const dateCount = this.odd ? 4 : 2;
        const values = readBondValues(args, dateCount, this.maxParams, dateSystem);
        if (!Array.isArray(values)) return values;
        const [settlement, maturity, issue, first] = values;
        const [rate, quote, redemption, suppliedFrequency, suppliedBasis = 0] = values.slice(dateCount);
        const frequency = Math.floor(suppliedFrequency);
        const basis = couponBasis(Math.floor(suppliedBasis), dateSystem);
        if (settlement >= maturity || (settlement === 0 && dateSystem === DateSystem.Date1900) ||
            rate < 0 || quote < 0 || (this.solvingYield && quote === 0) || redemption <= 0 ||
            ![1, 2, 4].includes(frequency) || basis < 0 || basis > 4) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        const flows = this.odd
            ? firstOddFlows(settlement, maturity, issue, first, rate, redemption, frequency, basis, dateSystem)
            : regularFlows(settlement, maturity, rate, redemption, frequency, basis, this.solvingYield, dateSystem);
        if (!flows) return ErrorValueObject.create(ErrorType.NUM);
        const result = this.solvingYield
            ? this._yieldAt(flows, quote, settlement, maturity, basis, dateSystem)
            : priceAt(flows, quote);
        return Number.isFinite(result) ? NumberValueObject.create(result) : ErrorValueObject.create(ErrorType.NUM);
    }

    private _yieldAt(flows: IBondCashFlows, quote: number, settlement: number, maturity: number, basis: number, dateSystem: DateSystem): number {
        const years = getYearFraction(settlement, maturity, basis, dateSystem);
        if (!this.odd) return yieldAt(flows, quote, { years, count: flows.subsequent + 1, remaining: flows.remaining });
        // Excel estimates the slope from a regular coupon schedule.
        const regular = getBondPeriod(settlement, maturity, flows.frequency, dateSystem);
        const remaining = accruedDays(settlement, regular.next, basis, dateSystem) / periodLength(regular, flows.frequency, basis);
        return yieldAt(flows, quote, { years, count: regular.count, remaining });
    }
}

export function couponDaysBeforeSettlement(period: IBondPeriod, settlement: number, basis: number, dateSystem: DateSystem): number {
    // Excel's 30/360 coupon day count applies the 1904 offset again when decoding
    // the dates for the day count. The coupon schedule uses the workbook dates.
    const offset = dateSystem === DateSystem.Date1904 && (basis === 0 || basis === 4) ? EXCEL_1904_OFFSET : 0;
    if (basis !== 0) return accruedDays(period.previous + offset, settlement + offset, basis, dateSystem);
    const previous = offset === 0 ? period.previousDate : getCouponDateParts(period.previous + offset, dateSystem);
    const end = getCouponDateParts(settlement + offset, dateSystem);
    const previousFebruaryEnd = previous.month === 2 && previous.monthEnd;
    const first = previousFebruaryEnd ? 30 : Math.min(previous.day, 30);
    const last = (end.day === 31 && previous.day >= 30) || (previousFebruaryEnd && end.month === 2 && end.monthEnd) ? 30 : end.day;
    return (end.year - previous.year) * 360 + (end.month - previous.month) * 30 + last - first;
}

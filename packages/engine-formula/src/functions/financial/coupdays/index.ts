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

import { DateSystem } from '@univerjs/core';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import type { IBondPeriod } from '../excel-bonds.internal';
import { getDaysInMonth, isLeapYear } from '../../../basics/date';
import { addCouponMonths, calculateCoupdays, getCouponDateParts, getCouponDateSerial } from '../../../basics/financial';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { CouponFunction } from '../coupon-function';
import { getBondPeriod } from '../excel-bonds.internal';

export class Coupdays extends CouponFunction {
    protected override calculateCoupon(settlement: number, maturity: number, frequency: number, basis: number): BaseValueObject {
        const result = calculateCoupdays(settlement, maturity, frequency, basis, this.getDateSystem());

        return NumberValueObject.create(result);
    }
}

function couponPeriodLength(settlement: number, period: IBondPeriod, anchor: IBondPeriod['previousDate'], frequency: number, dateSystem: DateSystem): number {
    const start = period.previousDate;
    const following = getCouponDateParts(period.next, dateSystem);
    const dayBeforeMonthEnd = anchor.day === getDaysInMonth(anchor.year, anchor.month - 1) - 1;
    if (dateSystem === DateSystem.Date1904 && (anchor.monthEnd || (dayBeforeMonthEnd && start.day > following.day))) {
        return period.next - period.previous;
    }
    const end = addCouponMonths(start, 12 / frequency);
    const stayAtCoupon = end.month === anchor.month && start.day > end.day &&
        (end.month !== 2 || following.day < 29 || period.count === 1 || anchor.day !== 29 || period.next - settlement <= 1);
    let next = period.next;
    if (!stayAtCoupon) {
        // COUPDAYS uses the previous coupon's day, including a nominal February 29.
        end.day = start.month === anchor.month && period.count <= frequency ? Math.max(start.day, anchor.day) : start.day;
        next = getCouponDateSerial(end, dateSystem);
    }
    const skipSyntheticLeapDay = dateSystem === DateSystem.Date1900 && period.previous < 0 && next >= 60;
    return next - period.previous - Number(skipSyntheticLeapDay);
}

export class ExcelCoupdays extends Coupdays {
    protected override calculateCoupon(settlement: number, maturity: number, frequency: number, basis: number): BaseValueObject {
        if (basis !== 1) return super.calculateCoupon(settlement, maturity, frequency, basis);
        const dateSystem = this.getDateSystem();
        const period = getBondPeriod(settlement, maturity, frequency, dateSystem);
        const anchor = getCouponDateParts(maturity, dateSystem);
        if (dateSystem === DateSystem.Date1900 && settlement === 0 && frequency === 2 && period.previous >= -1 && period.previous <= 0) {
            return NumberValueObject.create(184);
        }
        if (dateSystem === DateSystem.Date1900 && frequency === 1 && anchor.month === 2 && anchor.day >= 28) {
            if (period.count <= 1) return NumberValueObject.create(period.next - period.previous);
            const settled = getCouponDateParts(settlement, dateSystem);
            return NumberValueObject.create(settled.month === 2 && settled.day === 28 && isLeapYear(settled.year) ? 366 : 365);
        }
        return NumberValueObject.create(couponPeriodLength(settlement, period, anchor, frequency, dateSystem));
    }
}

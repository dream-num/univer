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
import { accruedDays, getCouponDateParts } from '../../../basics/financial';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { CouponFunction } from '../coupon-function';
import { couponDaysBeforeSettlement, getBondPeriod } from '../excel-bonds.internal';

export class ExcelCoupdaybs extends CouponFunction {
    protected override calculateCoupon(settlement: number, maturity: number, frequency: number, basis: number): BaseValueObject {
        const dateSystem = this.getDateSystem();
        if (settlement === 0 && dateSystem === DateSystem.Date1900) return NumberValueObject.create(0);
        const period = getBondPeriod(settlement, maturity, frequency, dateSystem);
        if (period.previous < 0 && dateSystem === DateSystem.Date1900) {
            if (basis === 4) {
                const end = getCouponDateParts(settlement, dateSystem);
                return NumberValueObject.create((end.year - 1900) * 360 + (end.month - 1) * 30 + Math.min(end.day, 30));
            }
            return NumberValueObject.create(accruedDays(0, settlement, basis, dateSystem));
        }
        return NumberValueObject.create(couponDaysBeforeSettlement(period, settlement, basis, dateSystem));
    }
}

export { ExcelCoupdaybs as Coupdaybs };

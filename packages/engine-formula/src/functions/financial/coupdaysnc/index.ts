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
import { getTwoDateDaysByBasis } from '../../../basics/date';
import { calculateCoupncd } from '../../../basics/financial';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { CouponFunction } from '../coupon-function';
import { couponBasis, elapsedCouponDays, getBondPeriod } from '../excel-bonds.internal';

export class Coupdaysnc extends CouponFunction {
    protected override calculateCoupon(settlement: number, maturity: number, frequency: number, basis: number): BaseValueObject {
        const coupDateSerialNumber = calculateCoupncd(
            settlement,
            maturity,
            frequency,
            this.getDateSystem()
        );

        const { days } = getTwoDateDaysByBasis(settlement, coupDateSerialNumber, basis, this.getDateSystem());

        return NumberValueObject.create(days);
    }
}

export class ExcelCoupdaysnc extends Coupdaysnc {
    protected override calculateCoupon(settlement: number, maturity: number, frequency: number, basis: number): BaseValueObject {
        const dateSystem = this.getDateSystem();
        const period = getBondPeriod(settlement, maturity, frequency, dateSystem);
        if (basis >= 1 && basis <= 3) {
            return NumberValueObject.create(period.next - settlement);
        }
        if (couponBasis(basis, dateSystem) === 0) {
            if (period.previous >= 0 || dateSystem === DateSystem.Date1904) {
                return NumberValueObject.create(360 / frequency - elapsedCouponDays(period, settlement, 0, dateSystem));
            }
        }
        return super.calculateCoupon(settlement, maturity, frequency, basis);
    }
}

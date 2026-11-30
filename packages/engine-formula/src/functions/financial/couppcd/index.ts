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
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { CouponFunction } from '../coupon-function';
import { getBondPeriod } from '../excel-bonds.internal';

export class ExcelCouppcd extends CouponFunction {
    protected override calculateCoupon(settlement: number, maturity: number, frequency: number, _basis: number, textDates: boolean): BaseValueObject {
        const dateSystem = this.getDateSystem();
        const { previous } = getBondPeriod(settlement, maturity, frequency, dateSystem);
        const result = dateSystem === DateSystem.Date1900 ? Math.max(0, previous) : previous - (textDates ? EXCEL_1904_OFFSET : 0);
        return NumberValueObject.create(result);
    }
}

export { ExcelCouppcd as Couppcd };

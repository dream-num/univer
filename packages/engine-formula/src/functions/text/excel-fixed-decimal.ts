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

import { getNumfmtNumberGrouping, groupNumfmtIntegerDigits } from '@univerjs/core';

export function groupExcelInteger(whole: string, region?: string): string {
    return groupNumfmtIntegerDigits(whole, ',', getNumfmtNumberGrouping(region));
}

export function formatExcelFixedDecimal(value: number, decimals: number, groupThousands: boolean, region?: string): string {
    const [mantissa, exponent] = Math.abs(value).toExponential(14).split('e');
    const digits = mantissa.replace('.', '');
    const cutoff = Number(exponent) + 1 + decimals;
    const retained = Number(digits.slice(0, Math.max(0, cutoff))) + (cutoff >= 0 && digits[cutoff] >= '5' ? 1 : 0);
    const trailingZeros = retained ? Math.max(0, cutoff - digits.length) + Math.max(0, -decimals) : 0;
    const decimalPlaces = Math.max(0, decimals);
    const padded = (String(retained) + '0'.repeat(trailingZeros)).padStart(decimalPlaces + 1, '0');
    const point = padded.length - decimalPlaces;
    const sign = value < 0 && retained !== 0 ? '-' : '';
    const whole = padded.slice(0, point);
    const integer = groupThousands ? groupExcelInteger(whole, region) : whole;
    return `${sign}${integer}${decimalPlaces ? `.${padded.slice(point)}` : ''}`;
}

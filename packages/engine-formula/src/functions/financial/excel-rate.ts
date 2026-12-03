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

const floatBits = new DataView(new ArrayBuffer(8));

function withoutLowSignificand(value: number): number {
    floatBits.setFloat64(0, value);
    floatBits.setUint32(4, floatBits.getUint32(4) & 0xF800_0000);
    return floatBits.getFloat64(0);
}

export function midpointSpacing(value: number): number {
    floatBits.setFloat64(0, value);
    const exponent = (floatBits.getUint32(0) >>> 20) & 0x7FF;
    if ((floatBits.getUint32(4) & 1) === 0 || exponent <= 52 || exponent === 0x7FF) {
        return 0;
    }
    return 2 ** (exponent - 1075);
}

export function productRoundingError(left: number, right: number, product: number): number {
    const leftHigh = withoutLowSignificand(left);
    const rightHigh = withoutLowSignificand(right);
    const leftLow = left - leftHigh;
    const rightLow = right - rightHigh;
    return ((leftHigh * rightHigh - product) + leftHigh * rightLow + leftLow * rightHigh) + leftLow * rightLow;
}

export function roundRateIntermediate(value: number, ulp: number, remainder: number): number {
    // Financial calculations can round through a 64-bit significand before storing a double.
    return Math.abs(remainder) >= ulp * (2047 / 4096) ? value + Math.sign(remainder) * ulp : value;
}

export function compoundQuotient(left: number, right: number): number {
    const quotient = left / right;
    const ulp = midpointSpacing(quotient);
    if (ulp === 0) return quotient;
    const product = quotient * right;
    const remainder = ((left - product) - productRoundingError(quotient, right, product)) / right;
    return roundRateIntermediate(quotient, ulp, remainder);
}

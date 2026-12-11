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

import Decimal from 'decimal.js';

const MIN_NORMAL = 2 ** -1022;

/**
 * Since Excel follows the IEEE 754 specification, it only handles precision issues when displaying cells. For example, =0.1+0.2, the stored value in XML is 0.30000000000000004, and the displayed value is 0.3. The accuracy of the calculation process does not need to be considered. We only focus on the accuracy of the calculation results. Any result is processed within 15 digits.

 Reference https://en.wikipedia.org/wiki/Numeric_precision_in_Microsoft_Excel
 */

export function plus(a: number, b: number): number {
    return a + b;
}

export function minus(a: number, b: number): number {
    return a - b;
}

export function multiply(a: number, b: number): number {
    return a * b;
}

export function divide(a: number, b: number): number {
    return a / b;
}
/**
 * Rounds a number to a specified number of decimal places.
 * @param base The number to round.
 * @param precision The number of decimal places to round to.
 * @returns The rounded number.
 */
export function round(base: number, precision: number): number {
    const factor = 10 ** Math.trunc(precision);
    const epsilon = baseEpsilon(base, factor);
    return Math.round(multiply(base, factor) + epsilon) / factor;
}

/**
 * Rounds a number to a specified number of decimal places, halves to even ('banker's rounding').
 * @param base The number to round.
 * @param precision The number of decimal places to round to.
 * @returns The rounded number.
 */
export function roundHalfEven(base: number, precision: number): number {
    const factor = 10 ** Math.trunc(precision);
    // logic is:
    // If the digit to be rounded is 4 or less than, it is discarded.
    // If the digit to be rounded is 6 or greater, it rounds up.
    // If the digit to be rounded is exactly 5:
    // If there are any digits following the 5, it rounded up.
    // If there are no digits following the 5, If the preceding digit is odd, it rounds up. If the preceding digit is even, it is discarded.
    // 2.345 * 100 is 234.49999999999997, which still stands for an exact half in decimal terms.
    const scaled = +multiply(base, factor).toFixed(8);
    const lower = Math.floor(scaled);
    const decimalPart = scaled - lower;

    if (Math.abs(decimalPart - 0.5) > 1e-8) {
        return Math.round(scaled) / factor;
    }

    return (lower % 2 === 0 ? lower : lower + 1) / factor;
}

/**
 * Rounds down a number to a specified number of decimal places.
 * @param base The number to round down.
 * @param precision The number of decimal places to round down to.
 * @returns The floored number.
 */
export function floor(base: number, precision: number): number {
    const factor = 10 ** Math.trunc(precision);
    const epsilon = baseEpsilon(base, factor);
    return Math.floor(multiply(base, factor) + epsilon) / factor;
}

/**
 * Rounds up a number to a specified number of decimal places.
 * @param base The number to round up.
 * @param precision The number of decimal places to round up to.
 * @returns The ceiled number.
 */
export function ceil(base: number, precision: number): number {
    // Excel flushes subnormal intermediate quotients before rounding to a multiple.
    if (Math.abs(base) < MIN_NORMAL) {
        return 0;
    }
    const places = Math.trunc(precision);
    const factor = 10 ** Math.abs(places);
    const scaled = places < 0 ? base / factor : base * factor;
    // Powers through 10^22 are exactly representable as doubles.
    if (Math.abs(places) <= 22 && scaled !== 0 && Math.abs(scaled) < 1e15) {
        // Excel tests the boundary away from zero when the quotient is halfway between integers.
        const nearest = Math.sign(scaled) * Math.round(Math.abs(scaled));
        const boundary = places < 0 ? nearest * factor : nearest / factor;
        if (compareFiniteNumbers(base, boundary) === 0) {
            return boundary;
        }
        if (places === 0) {
            return Math.ceil(scaled);
        }
        // Excel converts the truncated decimal to a double before adding one rounding unit.
        const lower = Math.floor(scaled);
        const truncated = places < 0 ? lower * factor : lower / factor;
        return truncated + (places < 0 ? factor : 1 / factor);
    }

    if (Number.isFinite(factor) && Math.abs(scaled) >= 1e15) {
        // This grid already holds all 15 significant digits. A short decimal is its own comparison key.
        const text = Math.abs(base).toString();
        const shortDecimal = text.length <= 15 || (text.length === 16 && text.includes('.'));
        return storeRoundedDecimal(shortDecimal ? base : numericComparisonKey(base));
    }

    // Keep the decimal scale when the intermediate double would lose precision, overflow, or underflow.
    const value = numericComparisonKey(base);
    const decimal = new Decimal(value);
    if (places >= decimal.decimalPlaces()) {
        return storeRoundedDecimal(value);
    }
    const unit = Decimal.pow(10, -places);
    const truncated = decimal.toNearest(unit, Decimal.ROUND_FLOOR);
    if (truncated.eq(decimal)) return storeRoundedDecimal(value);
    // A subnormal rounding increment is zero in Excel, even if the truncated value is normal.
    const increment = unit.toNumber();
    return truncated.toNumber() + (increment < MIN_NORMAL ? 0 : increment);
}

export function baseEpsilon(base: number, factor: number) {
    return Number.EPSILON * Math.max(1, Math.abs(multiply(base, factor)));
}

/**
 * Returns the remainder of division of two numbers.
 * @param base The dividend.
 * @param divisor The divisor.
 * @returns The remainder.
 */
export function mod(base: number, divisor: number): number {
    return base - divisor * Math.floor(base / divisor);
}

/**
 * Raises a base number to the power of the exponent.
 *
 * @param base The base number.
 * @param exponent The exponent.
 * @returns The result of base raised to the power of exponent.
 */
export function pow(base: number, exponent: number): number {
    return base ** exponent;
}

/**
 * Calculates the square root of a number.
 * @param base The number to take the square root of.
 * @returns The square root of base.
 */
export function sqrt(base: number): number {
    return Math.sqrt(base);
}

/**
 * Compares two numbers for equality.
 * @param a The first number.
 * @param b The second number.
 * @returns True if numbers are equal, false otherwise.
 */
export function equals(a: number, b: number): boolean {
    return a === b || stripErrorMargin(a) === stripErrorMargin(b);
}

/**
 * Checks if the first number is greater than the second number.
 * @param a The first number.
 * @param b The second number.
 * @returns True if a is greater than b, false otherwise.
 */
export function greaterThan(a: number, b: number): boolean {
    return !equals(a, b) && stripErrorMargin(a) > stripErrorMargin(b);
}

/**
 * Checks if the first number is greater than or equal to the second number.
 * @param a The first number.
 * @param b The second number.
 * @returns True if a is greater than or equal to b, false otherwise.
 */
export function greaterThanOrEquals(a: number, b: number): boolean {
    return equals(a, b) || stripErrorMargin(a) > stripErrorMargin(b);
}

/**
 * Checks if the first number is less than the second number.
 * @param a The first number.
 * @param b The second number.
 * @returns True if a is less than b, false otherwise.
 */
export function lessThan(a: number, b: number): boolean {
    return !equals(a, b) && stripErrorMargin(a) < stripErrorMargin(b);
}

/**
 * Checks if the first number is less than or equal to the second number.
 * @param a The first number.
 * @param b The second number.
 * @returns True if a is less than or equal to b, false otherwise.
 */
export function lessThanOrEquals(a: number, b: number): boolean {
    return equals(a, b) || stripErrorMargin(a) < stripErrorMargin(b);
}

/**
 * Complete the number to the specified accuracy and solve the accuracy error,
 *
 * e.g. strip(0.30000000000000004,15) => 0.3
 *
 * Why precision is 15?
 *
 * Excel only saves 15 digits
 *
  reference: https://stackoverflow.com/questions/1458633/how-to-deal-with-floating-point-number-precision-in-javascript
 * @param num
 * @param precision
 * @returns
 */
export function strip(num: number, precision = 15) {
    // If the integer part of the number is greater than or equal to the precision, return the number directly
    // e.g. 1212121212121212 should not be displayed as 1212121212121210
    if (Math.floor(Math.abs(num)).toString().length >= precision) {
        return num;
    }

    return Number.parseFloat(num.toPrecision(precision));
}

/**
 * Set an error range for floating-point calculations. If the error is less than Number.EPSILON, we can consider the result reliable.
 * @param left
 * @param right
 * @returns
 */
export function withinErrorMargin(left: number, right: number, tolerance = Number.EPSILON) {
    return Math.abs(left - right) < tolerance;
}

/**
 * Tolerance for the results of accuracy issues to tolerate certain errors
 *
 * Why is precision 12?
   This is an empirical choice. Generally, choosing 12 can solve most of the 0001 and 0009 problems. e.g. floor(5,1.23) = 0.0800000000000001

   why is tolerance 1e-10?
   Since the value of Number.EPSILON is too small to be applicable to all floating-point precision processing, for most application scenarios, the error range of 1e-10 can tolerate common floating-point errors.
   For example, =30.2 - 30 displayed as 0.2 in Excel
 * @param num
 * @param precision
 * @param tolerance
 * @returns
 */
export function stripErrorMargin(num: number, precision = 12, tolerance = 1e-10) {
    const stripResult = strip(num, precision);
    return withinErrorMargin(num, stripResult, tolerance) ? stripResult : strip(num);
}

const comparisonBits = new DataView(new ArrayBuffer(8));

// Excel rounds the scaled 15-digit significand through a 64-bit binary significand.
// Only inputs very close to a decimal midpoint need exact rational arithmetic.
function roundsUpAtMidpoint(value: number, whole: number, decimalShift: number): boolean {
    comparisonBits.setFloat64(0, value);
    const high = comparisonBits.getUint32(0);
    const exponent = (high >>> 20) - 1023 - 52;
    let numerator = BigInt((high & 0xFFFFF) + 0x100000) * BigInt(0x100000000) + BigInt(comparisonBits.getUint32(4));
    let denominator = BigInt(1);
    if (exponent >= 0) {
        numerator <<= BigInt(exponent);
    } else {
        denominator <<= BigInt(-exponent);
    }
    if (decimalShift >= 0) {
        numerator *= BigInt(10) ** BigInt(decimalShift);
    } else {
        denominator *= BigInt(10) ** BigInt(-decimalShift);
    }
    comparisonBits.setFloat64(0, whole);
    const wholeExponent = (comparisonBits.getUint32(0) >>> 20) - 1023;
    const halfUlpDenominator = BigInt(1) << BigInt(64 - wholeExponent);
    // The exact halfway value has an even low bit at extended precision.
    return (numerator - BigInt(whole) * denominator) * halfUlpDenominator >=
        denominator * (halfUlpDenominator / BigInt(2) - BigInt(1));
}

export function numericComparisonKey(value: number): number {
    const magnitude = Math.abs(value);
    if ((Number.isInteger(value) && magnitude < 1e15) || magnitude < MIN_NORMAL || !Number.isFinite(value)) {
        return value;
    }
    const decimal = magnitude.toExponential(19);
    const whole = Number(decimal[0] + decimal.slice(2, 16));
    const fraction = Number(decimal.slice(16, 21));
    const decimalShift = 14 - Number(decimal.slice(22));
    // Five guard digits isolate every midpoint affected by extended rounding.
    const roundUp = fraction > 50000 || (fraction >= 49995 && roundsUpAtMidpoint(magnitude, whole, decimalShift));
    return Math.sign(value) * Number(`${whole + Number(roundUp)}e${-decimalShift}`);
}

function roundQuotientToEven(numerator: bigint, denominator: bigint): bigint {
    const whole = numerator / denominator;
    const twiceRemainder = (numerator % denominator) * BigInt(2);
    const tieToOdd = twiceRemainder === denominator && whole % BigInt(2) !== BigInt(0);
    return twiceRemainder > denominator || tieToOdd ? whole + BigInt(1) : whole;
}

// Excel converts a decimal back to a cell value in extended precision. It applies the
// decimal exponent in units of 1, 16 and 256, storing each product to a 64-bit significand.
function storeRoundedDecimal(value: number): number {
    const magnitude = Math.abs(value);
    if (Number.isSafeInteger(value) || !Number.isFinite(value) || magnitude < MIN_NORMAL) return value;
    const [mantissa, exponent] = magnitude.toExponential().split('e');
    const digits = mantissa.replace('.', '');
    const decimalPower = Number(exponent) - digits.length + 1;
    let significand = BigInt(digits);
    // Factor 10^n into 2^n (exact scaling) and 5^n.
    let binaryPower = decimalPower;
    let remaining = Math.abs(decimalPower);
    for (let place = 1; remaining > 0; place *= 16) {
        const power = (remaining % 16) * place;
        remaining = Math.floor(remaining / 16);
        if (power === 0) continue;
        const fives = BigInt(5) ** BigInt(power);
        const bits = fives.toString(2).length;
        let factor: bigint;
        if (decimalPower < 0) {
            factor = roundQuotientToEven(BigInt(1) << BigInt(63 + bits), fives);
            binaryPower -= 63 + bits;
        } else {
            const shift = Math.max(0, bits - 64);
            factor = roundQuotientToEven(fives, BigInt(1) << BigInt(shift));
            binaryPower += shift;
        }
        const product = significand * factor;
        const shift = Math.max(0, product.toString(2).length - 64);
        significand = roundQuotientToEven(product, BigInt(1) << BigInt(shift));
        binaryPower += shift;
    }
    // Scale a normalized number so the power of two itself cannot underflow.
    const bits = significand.toString(2).length - 1;
    return Math.sign(value) * (Number(significand) / 2 ** bits) * 2 ** (binaryPower + bits);
}

export function compareFiniteNumbers(left: number, right: number): number {
    if (left === right) {
        return 0;
    }
    // A 15-digit rounding interval is at most 1e-14 of the larger magnitude.
    if (Math.abs(left - right) <= Math.max(Math.abs(left), Math.abs(right)) * 1.1e-14 &&
        numericComparisonKey(left) === numericComparisonKey(right)) {
        return 0;
    }
    return left < right ? -1 : 1;
}

/**
 * Get the fractional part of the number
 * @param num
 * @returns
 */
export function getFractionalPart(num: number): number {
    return num - Math.trunc(num);
}

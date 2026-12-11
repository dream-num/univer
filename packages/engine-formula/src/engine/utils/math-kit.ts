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

const MIN_NORMAL = 2 ** -1022;
const EXACT_POWERS_OF_TEN = Array.from({ length: 23 }, (_, power) => 10 ** power);
const SIGNIFICAND_BINARY_POWERS = Array.from({ length: 51 }, (_, exponent) => 2 ** exponent);
const DECIMAL_POWERS = Array.from({ length: 634 }, (_, index) => Number(`1e${index - 324}`));

interface IDecimalScale {
    high: number;
    low: number;
    exponent: number;
    multiplier: number;
}

const decimalScales: IDecimalScale[] = [];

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
    const factor = EXACT_POWERS_OF_TEN[Math.abs(places)] ?? 10 ** Math.abs(places);
    const scaled = places < 0 ? base / factor : base * factor;
    // Powers through 10^22 are exactly representable as doubles.
    if (Math.abs(places) <= 22 && scaled !== 0 && Math.abs(scaled) < 1e15) {
        // Excel tests the boundary away from zero when the quotient is halfway between integers.
        const nearest = Math.sign(scaled) * Math.round(Math.abs(scaled));
        const boundary = places < 0 ? nearest * factor : nearest / factor;
        // A grid point with at most 15 significant digits stays in the same decimal
        // rounding interval within one relative machine epsilon of its stored double.
        if (Math.abs(base - boundary) <= Math.abs(boundary) * Number.EPSILON || compareFiniteNumbers(base, boundary) === 0) {
            // An exact decimal through thousandths cannot double-round at a binary midpoint.
            if (Math.abs(places) <= 3 || (places > 3 && nearest % EXACT_POWERS_OF_TEN[places - 3] === 0)) {
                return boundary;
            }
            return decimalGridValue(nearest, -places);
        }
        if (places === 0) {
            return Math.ceil(scaled);
        }
        // Excel converts the truncated decimal to a double before adding one rounding unit.
        const lower = Math.floor(scaled);
        const truncated = decimalGridValue(lower, -places);
        return truncated + (places < 0 ? factor : 1 / factor);
    }

    return ceilDecimalGrid(base, places);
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

// Dekker's split retains the low part of a double product after subtracting the rounded value.
export function productRemainder(a: number, b: number, product: number): number {
    const splitA = 134217729 * a;
    const highA = splitA - (splitA - a);
    const lowA = a - highA;
    const splitB = 134217729 * b;
    const highB = splitB - (splitB - b);
    const lowB = b - highB;
    return ((highA * highB - product + lowA * highB) + highA * lowB) + lowA * lowB;
}

function binarySpacing(value: number): number {
    comparisonBits.setFloat64(0, value);
    return 2 ** ((comparisonBits.getUint32(0) >>> 20) - 1023 - 52);
}

// Cache 10^power as (high + low) * 2^exponent. Keeping the exponent separate
// avoids overflow when a small normal double needs more than 308 decimal places.
function decimalScale(power: number): IDecimalScale {
    const index = power + 324;
    const cached = decimalScales[index];
    if (cached) return cached;
    const fives = BigInt(5) ** BigInt(Math.abs(power));
    const numerator = power >= 0 ? fives : BigInt(1);
    const denominator = power >= 0 ? BigInt(1) : fives;
    const exponent = power >= 0 ? fives.toString(2).length - 1 : -fives.toString(2).length;
    const shift = 105 - exponent;
    const fixed = shift >= 0
        ? roundQuotientToEven(numerator << BigInt(shift), denominator)
        : roundQuotientToEven(numerator, denominator << BigInt(-shift));
    const rounded = Number(fixed);
    const binaryExponent = exponent + power;
    const scale = {
        high: rounded * 2 ** -105,
        low: Number(fixed - BigInt(rounded)) * 2 ** -105,
        exponent: binaryExponent,
        multiplier: 2 ** binaryExponent,
    };
    decimalScales[index] = scale;
    return scale;
}

// Convert the decimal grid point to a cell double. Only a decimal near a binary
// midpoint can cross it during Excel's intermediate 64-bit-significand stores.
function decimalGridValue(integer: number, power: number): number {
    if (integer === 0) return integer;
    const factor = EXACT_POWERS_OF_TEN[Math.abs(power)];
    let value: number;
    let remainder: number;
    let multiplier = 1;
    if (factor !== undefined) {
        value = power < 0 ? integer / factor : integer * factor;
        // Through thousandths an exact decimal cannot be close enough to a binary
        // midpoint for the intermediate 64-bit store to change the double.
        if (Math.abs(power) <= 3 || Number.isSafeInteger(value)) return value;
        remainder = power < 0 ? -productRemainder(value, factor, integer) / factor : productRemainder(integer, factor, value);
    } else {
        const scale = decimalScale(power);
        const product = integer * scale.high;
        const low = productRemainder(integer, scale.high, product) + integer * scale.low;
        value = product + low;
        remainder = (product - value) + low;
        multiplier = scale.multiplier;
    }
    const result = value * multiplier;
    return awayFromBinaryMidpoint(value, remainder) ? result : storeRoundedDecimal(result);
}

function awayFromBinaryMidpoint(value: number, remainder: number): boolean {
    const distance = Math.abs(remainder);
    if (distance < Math.abs(value) * Number.EPSILON * 0.12) return true;
    const spacing = binarySpacing(Math.abs(value));
    const lowerNeighborIsCloser = Math.sign(remainder) !== Math.sign(value) && Math.abs(value) === spacing * 2 ** 52;
    return distance < spacing * (lowerNeighborIsCloser ? 0.247 : 0.494);
}

function ceilDecimalGrid(value: number, places: number): number {
    if (!Number.isFinite(value)) return value;
    if (places < -308) return Number.POSITIVE_INFINITY;
    const magnitude = Math.abs(value);
    if (Number.isInteger(value) && magnitude < 1e15 && places >= 0) return value;
    comparisonBits.setFloat64(0, magnitude);
    const high = comparisonBits.getUint32(0);
    const binaryExponent = (high >>> 20) - 1023;
    const decade = Math.floor(binaryExponent * Math.LOG10E * Math.LN2);
    const power = (magnitude < DECIMAL_POWERS[decade + 1 + 324] ? decade : decade + 1) - 14;
    const factor = EXACT_POWERS_OF_TEN[Math.abs(power)];
    let scaled: number;
    let error: number;
    if (factor !== undefined) {
        scaled = power < 0 ? magnitude * factor : magnitude / factor;
        error = power < 0 ? productRemainder(magnitude, factor, scaled) : -productRemainder(scaled, factor, magnitude) / factor;
    } else {
        comparisonBits.setUint32(0, (high & 0xFFFFF) | 0x3FF00000);
        const mantissa = comparisonBits.getFloat64(0);
        const scale = decimalScale(-power);
        const product = mantissa * scale.high;
        // After scaling, a 15-digit significand is less than 10^15 (below 2^50).
        const multiplier = SIGNIFICAND_BINARY_POWERS[binaryExponent + scale.exponent];
        scaled = product * multiplier;
        error = (productRemainder(mantissa, scale.high, product) + mantissa * scale.low) * multiplier;
    }
    const lower = Math.floor(scaled);
    // Halfway decimal significands round away from zero after the extended store.
    const delta = ((scaled - lower) - 0.5) + error;
    const up = delta >= 0 || (delta > -0.001 && delta >= -binarySpacing(scaled) / 4096);
    const digits = Math.sign(value) * (lower + Number(up));
    if (power >= -places) {
        if (factor === undefined && power >= -307) {
            // Reuse the scaled input to apply the difference between adjacent decimal
            // significands. Near a binary midpoint, use the full decimal conversion.
            const adjustment = ((Math.abs(digits) - scaled) - error) * DECIMAL_POWERS[power + 324];
            const result = magnitude + adjustment;
            if (awayFromBinaryMidpoint(result, (magnitude - result) + adjustment)) {
                return Math.sign(value) * result;
            }
        }
        return decimalGridValue(digits, power);
    }
    const discarded = -places - power;
    const divisor = EXACT_POWERS_OF_TEN[discarded];
    if (divisor !== undefined && digits % divisor === 0) return decimalGridValue(digits, power);
    // Excel stores the truncated value and the rounding increment independently before adding.
    const units = divisor === undefined ? Math.min(0, Math.sign(value)) : Math.floor(digits / divisor);
    const increment = places > 307 ? 0 : decimalGridValue(1, -places);
    return decimalGridValue(units, -places) + increment;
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

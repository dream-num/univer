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

import { productRemainder } from '../engine/utils/math-kit';

function _horner(arr: number[], v: number): number {
    let z = 0;

    for (let i = 0; i < arr.length; ++i) {
        z = v * z + arr[i];
    }

    return z;
}

// eslint-disable-next-line ts/no-namespace
export namespace BESSEL {
    interface IFunctionType {
        (x: number, excel: boolean): number;
    }

    const W = 0.636619772;

    const BESSEL_ORDER_LIMIT = 10_000_000;
    const BESSEL_PHASE_LIMIT = 134_217_727;

    function normalBesselValue(value: number): number {
        return Math.abs(value) < 2 ** -1022 ? 0 : value;
    }

    function _bessel_iter(x: number, n: number, f0: number, f1: number, sign: number, flushUnderflow = false): number {
        if (n === 0) {
            return f0;
        }

        if (n === 1) {
            return f1;
        }

        const tdx = 2 / x;
        let _f0 = flushUnderflow ? normalBesselValue(f0) : f0;
        let _f1 = flushUnderflow ? normalBesselValue(f1) : f1;
        let f2 = _f1;

        for (let o = 1; o < n; ++o) {
            const term = _f1 * o * tdx;
            // Excel drops subnormal increments before adding the previous BESSELK term.
            f2 = (flushUnderflow ? normalBesselValue(term) : term) + sign * _f0;
            if (!Number.isFinite(f2)) return f2;
            _f0 = _f1;
            _f1 = f2;
        }

        return f2;
    }

    function _bessel_wrap(bessel0: IFunctionType, bessel1: IFunctionType, nonzero: number, sign: number) {
        return function bessel(x: number, n: number, excel = false): number {
            if (excel && n > BESSEL_ORDER_LIMIT) return Number.NaN;
            if (nonzero) {
                if (x === 0) {
                    return nonzero === 1 ? -Infinity : Infinity;
                } else if (x < 0) {
                    return Number.NaN;
                }
            }

            if (n === 0) {
                return bessel0(x, excel);
            }

            if (n === 1) {
                return bessel1(x, excel);
            }

            if (n < 0) {
                return Number.NaN;
            }

            const _n = n | 0;

            const b0 = bessel0(x, excel);
            const b1 = bessel1(x, excel);

            return _bessel_iter(x, _n, b0, b1, sign, excel && sign > 0);
        };
    }

    export const besselj = (() => {
        const b0_a1a = [-184.9052456, 77392.33017, -11214424.18, 651619640.7, -13362590354.0, 57568490574.0];
        const b0_a2a = [1.0, 267.8532712, 59272.64853, 9494680.718, 1029532985.0, 57568490411.0];
        const b0_a1b = [0.2093887211e-6, -0.2073370639e-5, 0.2734510407e-4, -0.1098628627e-2, 1.0];
        const b0_a2b = [-0.934935152e-7, 0.7621095161e-6, -0.6911147651e-5, 0.1430488765e-3, -0.1562499995e-1];
        const excelB0A1B = [0.2093887211e-6, -0.2073370639e-5, 0.2734510407e-4, -0.001098628267, 1.0];

        function bessel0(x: number, excel: boolean): number {
            let a = 0;
            let a1 = 0;
            let a2 = 0;
            let y = x * x;

            if (x < 8) {
                a1 = _horner(b0_a1a, y);
                a2 = _horner(b0_a2a, y);
                a = a1 / a2;
            } else {
                const xx = x - 0.785398164;
                if (excel && xx > BESSEL_PHASE_LIMIT) return Number.NaN;
                y = 64 / y;
                a1 = _horner(excel ? excelB0A1B : b0_a1b, y);
                a2 = _horner(b0_a2b, y);
                a = Math.sqrt(W / x) * (Math.cos(xx) * a1 - Math.sin(xx) * a2 * 8 / x);
            }

            return a;
        }

        const b1_a1a = [-30.16036606, 15704.48260, -2972611.439, 242396853.1, -7895059235.0, 72362614232.0];
        const b1_a2a = [1.0, 376.9991397, 99447.43394, 18583304.74, 2300535178.0, 144725228442.0];
        const b1_a1b = [-0.240337019e-6, 0.2457520174e-5, -0.3516396496e-4, 0.183105e-2, 1.0];
        const b1_a2b = [0.105787412e-6, -0.88228987e-6, 0.8449199096e-5, -0.2002690873e-3, 0.04687499995];
        // Excel's large-argument polynomial uses the same coefficient at degrees two and three.
        const excelB1A1B = [-0.240337019e-6, 0.2457520174e-5, -0.3516396496e-4, -0.3516396496e-4, 0.183105e-2, 1.0];

        function bessel1(x: number, excel: boolean): number {
            let a = 0;
            let a1 = 0;
            let a2 = 0;
            let y = x * x;
            const xx = Math.abs(x) - 2.356194491;

            if (Math.abs(x) < 8) {
                a1 = x * _horner(b1_a1a, y);
                a2 = _horner(b1_a2a, y);
                a = a1 / a2;
            } else {
                if (excel && xx > BESSEL_PHASE_LIMIT) return Number.NaN;
                y = 64 / y;
                a1 = _horner(excel ? excelB1A1B : b1_a1b, y);
                a2 = _horner(b1_a2b, y);
                a = Math.sqrt(W / Math.abs(x)) * (Math.cos(xx) * a1 - Math.sin(xx) * a2 * 8 / Math.abs(x));

                if (x < 0) {
                    a = -a;
                }
            }

            return a;
        }

        function backwardRecurrence(x: number, order: number, excel: boolean): number {
            let ret = 0;
            const m = 2 * Math.floor((order + Math.floor(Math.sqrt(40 * order))) / 2);
            let jsum = false;
            let bjp = 0.0;
            let sum = 0.0;
            let bj = 1.0;
            const tox = 2 / x;

            for (let j = m; j > 0; j--) {
                const bjm = j * tox * bj - bjp;
                if (excel && !Number.isFinite(bjm)) return Number.NaN;
                bjp = bj;
                bj = bjm;

                if (Math.abs(bj) > 1e10) {
                    bj *= 1e-10;
                    bjp *= 1e-10;
                    ret *= 1e-10;
                    if (excel) ret = normalBesselValue(ret);
                    sum *= 1e-10;
                }

                if (jsum) {
                    sum += bj;
                }

                jsum = !jsum;

                if (j === order) {
                    ret = bjp;
                }

                // Preserve the default engine's historical iteration limit.
                if (!excel && (m - j) > 100 && ret === 0) {
                    return Number.NaN;
                }
            }

            return ret / (2.0 * sum - bj);
        }

        return function besselj(x: number, n: number, excel = false): number {
            const _n = Math.round(n);
            if (excel && _n > BESSEL_ORDER_LIMIT) return Number.NaN;

            if (!Number.isFinite(x)) {
                return Number.isNaN(x) ? x : 0;
            }

            if (_n < 0) {
                return ((_n % 2) ? -1 : 1) * besselj(x, -_n, excel);
            }

            if (x < 0) {
                return ((_n % 2) ? -1 : 1) * besselj(-x, _n, excel);
            }

            if (_n === 0) {
                return bessel0(x, excel);
            }

            if (_n === 1) {
                const result = bessel1(x, excel);
                return excel ? normalBesselValue(result) : result;
            }

            if (x === 0) {
                return 0;
            }

            const result = x > _n
                ? _bessel_iter(x, _n, bessel0(x, excel), bessel1(x, excel), -1)
                : backwardRecurrence(x, _n, excel);
            return excel ? normalBesselValue(result) : result;
        };
    })();

    export const bessely = (() => {
        const b0_a1a = [228.4622733, -86327.92757, 10879881.29, -512359803.6, 7062834065.0, -2957821389.0];
        const b0_a2a = [1.0, 226.1030244, 47447.26470, 7189466.438, 745249964.8, 40076544269.0];
        const b0_a1b = [0.2093887211e-6, -0.2073370639e-5, 0.2734510407e-4, -0.1098628627e-2, 1.0];
        const b0_a2b = [-0.934945152e-7, 0.7621095161e-6, -0.6911147651e-5, 0.1430488765e-3, -0.1562499995e-1];

        function bessel0(x: number, excel: boolean): number {
            let a = 0;
            let a1 = 0;
            let a2 = 0;
            let y = x * x;
            const xx = x - 0.785398164;

            if (x < 8) {
                a1 = _horner(b0_a1a, y);
                a2 = _horner(b0_a2a, y);
                a = a1 / a2 + W * besselj(x, 0) * Math.log(x);
            } else {
                if (excel && xx > BESSEL_PHASE_LIMIT) return Number.NaN;
                y = 64 / y;
                a1 = _horner(b0_a1b, y);
                a2 = _horner(b0_a2b, y);
                a = Math.sqrt(W / x) * (Math.sin(xx) * a1 + Math.cos(xx) * a2 * 8 / x);
            }

            return a;
        }

        const b1_a1a = [0.8511937935e4, -0.4237922726e7, 0.7349264551e9, -0.5153438139e11, 0.1275274390e13, -0.4900604943e13];
        const b1_a2a = [1, 0.3549632885e3, 0.1020426050e6, 0.2245904002e8, 0.3733650367e10, 0.4244419664e12, 0.2499580570e14];
        const b1_a1b = [-0.240337019e-6, 0.2457520174e-5, -0.3516396496e-4, 0.183105e-2, 1.0];
        const b1_a2b = [0.105787412e-6, -0.88228987e-6, 0.8449199096e-5, -0.2002690873e-3, 0.04687499995];

        function bessel1(x: number, excel: boolean): number {
            let a = 0;
            let a1 = 0;
            let a2 = 0;
            let y = x * x;
            const xx = x - 2.356194491;

            if (x < 8) {
                a1 = x * _horner(b1_a1a, y);
                a2 = _horner(b1_a2a, y);
                a = a1 / a2 + W * (besselj(x, 1) * Math.log(x) - 1 / x);
            } else {
                if (excel && xx > BESSEL_PHASE_LIMIT) return Number.NaN;
                y = 64 / y;
                a1 = _horner(b1_a1b, y);
                a2 = _horner(b1_a2b, y);
                a = Math.sqrt(W / x) * (Math.sin(xx) * a1 + Math.cos(xx) * a2 * 8 / x);
            }

            return a;
        }

        return _bessel_wrap(bessel0, bessel1, 1, -1);
    })();

    export const besseli = (() => {
        const b0_a = [0.45813e-2, 0.360768e-1, 0.2659732, 1.2067492, 3.0899424, 3.5156229, 1.0];
        const b0_b = [0.392377e-2, -0.1647633e-1, 0.2635537e-1, -0.2057706e-1, 0.916281e-2, -0.157565e-2, 0.225319e-2, 0.1328592e-1, 0.39894228];

        function bessel0(x: number, excel: boolean): number {
            if (excel ? Math.abs(x) < 3.75 : x <= 3.75) {
                return _horner(b0_a, x * x / (3.75 * 3.75));
            }

            return Math.exp(Math.abs(x)) / Math.sqrt(Math.abs(x)) * _horner(b0_b, 3.75 / Math.abs(x));
        }

        const b1_a = [0.32411e-3, 0.301532e-2, 0.2658733e-1, 0.15084934, 0.51498869, 0.87890594, 0.5];
        const b1_b = [-0.420059e-2, 0.1787654e-1, -0.2895312e-1, 0.2282967e-1, -0.1031555e-1, 0.163801e-2, -0.362018e-2, -0.3988024e-1, 0.39894228];

        function bessel1(x: number, excel: boolean): number {
            if ((excel ? Math.abs(x) : x) < 3.75) {
                return x * _horner(b1_a, x * x / (3.75 * 3.75));
            }

            return (x < 0 ? -1 : 1) * Math.exp(Math.abs(x)) / Math.sqrt(Math.abs(x)) * _horner(b1_b, 3.75 / Math.abs(x));
        }

        function backwardRecurrence(x: number, order: number, excel: boolean): number {
            let ret = 0.0;
            const tox = 2 / Math.abs(x);
            let bip = 0.0;
            let bi = 1.0;

            const root = Math.sqrt(40 * order);
            const m = excel
                ? 2 * (order + Math.floor(root))
                : 2 * Math.round((order + Math.round(root)) / 2);

            for (let j = m; j > 0; j--) {
                const bim = j * tox * bi + bip;
                if (excel && !Number.isFinite(bim)) return Number.NaN;
                bip = bi;
                bi = bim;

                if (Math.abs(bi) > 1e10) {
                    bi *= 1e-10;
                    bip *= 1e-10;
                    ret *= 1e-10;
                    if (excel) ret = normalBesselValue(ret);
                }

                if (j === order) ret = bip;

                // Preserve the default engine's historical iteration limit.
                if (!excel && (m - j) > 100 && ret === 0) {
                    return Number.NaN;
                }
            }

            ret *= bessel0(x, excel) / bi;
            return excel ? normalBesselValue(ret) : ret;
        }

        return function besseli(x: number, n: number, excel = false): number {
            const _n = Math.round(n);
            if (excel && _n > BESSEL_ORDER_LIMIT) return Number.NaN;

            if (_n === 0) {
                return bessel0(x, excel);
            }

            if (_n === 1) {
                const result = bessel1(x, excel);
                return excel ? normalBesselValue(result) : result;
            }

            if (_n < 0) {
                return Number.NaN;
            }

            if (Math.abs(x) === 0) {
                return 0;
            }

            if (x === Infinity) {
                return Infinity;
            }

            const ret = backwardRecurrence(x, _n, excel);
            return x < 0 && (_n % 2) ? -ret : ret;
        };
    })();

    export const besselk = (() => {
        const b0_a = [0.74e-5, 0.10750e-3, 0.262698e-2, 0.3488590e-1, 0.23069756, 0.42278420, -0.57721566];
        const b0_b = [0.53208e-3, -0.251540e-2, 0.587872e-2, -0.1062446e-1, 0.2189568e-1, -0.7832358e-1, 1.25331414];

        function bessel0(x: number): number {
            if (x <= 2) {
                return -Math.log(x / 2) * besseli(x, 0) + _horner(b0_a, x * x / 4);
            }

            return Math.exp(-x) / Math.sqrt(x) * _horner(b0_b, 2 / x);
        }

        const b1_a = [-0.4686e-4, -0.110404e-2, -0.1919402e-1, -0.18156897, -0.67278579, 0.15443144, 1.0];
        const b1_b = [-0.68245e-3, 0.325614e-2, -0.780353e-2, 0.1504268e-1, -0.3655620e-1, 0.23498619, 1.25331414];

        function bessel1(x: number): number {
            if (x <= 2) {
                return Math.log(x / 2) * besseli(x, 1) + (1 / x) * _horner(b1_a, x * x / 4);
            }

            return Math.exp(-x) / Math.sqrt(x) * _horner(b1_b, 2 / x);
        }

        return _bessel_wrap(bessel0, bessel1, 2, 1);
    })();
}

export function isValidBinaryNumber(number: string): boolean {
    return /^[01]{1,10}$/.test(number);
}

export function isValidOctalNumber(number: string): boolean {
    return /^[0-7]{1,10}$/.test(number);
}

export function isValidHexadecimalNumber(number: string): boolean {
    return /^[0-9A-Fa-f]{1,10}$/.test(number);
}

/*!
 * ERF polynomial coefficients from DNA Calc, ordered by descending power.
 * https://github.com/DnaCalc/DnaCalc/blob/82ef174dad91bb992936ce151630eb5963a6ac52/crates/calc-func/src/ported/normal_dist_common.rs#L29-L53
 *
 * MIT License
 *
 * Copyright (c) 2026 DNA Kode, Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
const ERF_NUMERATOR = [
    0.00019223877368396787,
    0.001805221200785652,
    0.04481917077177939,
    0.14068131264228023,
    1.1170334248975802,
];
const ERF_DENOMINATOR = [
    0.0000199751561482321,
    0.0006725141344892303,
    0.010463519793879904,
    0.09227786828023542,
    0.4546572664299418,
    0.9899450977749467,
];

export function worksheetErf(x: number): number {
    if (x === 0) return 0;
    if (Math.abs(x) <= 0.5) {
        // Multiplying before dividing preserves the endpoint rounding observed in Excel's two-limit ERF.
        const square = x * x;
        return x * _horner(ERF_NUMERATOR, square) / _horner(ERF_DENOMINATOR, square);
    }

    return erf(x);
}

export function erf(x: number): number {
    if (x === 0) return 0;
    const complement = erfComplement(Math.abs(x));
    return x < 0 ? complement - 1 : 1 - complement;
}

// Rational coefficients for exp(x²) * erfc(x), in descending powers.
// Source (0BSD): https://github.com/zac-scheiwe/xlcalc/blob/c03b61f1d186fb9b17891f9b873d7a5e80c90800/crates/fnlib/src/statdist/special.rs#L321-L369
const ERFC_MID_NUMERATOR = [
    2.853892058798777e-05,
    0.0006138066387309207,
    0.006348969040437286,
    0.04110260172693343,
    0.18275463061854574,
    0.5780986302521861,
    1.3036192048424995,
    2.0334493038775228,
    2.016719098695491,
    0.9999999999999892,
];
const ERFC_MID_DENOMINATOR = [
    5.058391992671494e-05,
    0.0010879439261419052,
    0.011278547023686922,
    0.07339642799281594,
    0.3295256097389463,
    1.0605339943111198,
    2.4670163186997796,
    4.081359865933331,
    4.582312665466074,
    3.1450982657907907,
    1,
];
const ERFC_TAIL_NUMERATOR = [
    0.0025465291507224333,
    0.022255175677805633,
    0.12576669612334676,
    0.46212370807529407,
    1.224350916430729,
    2.302857616690908,
    3.0076650786628667,
    2.481518602470922,
    1.0001666513688992,
];
const ERFC_TAIL_DENOMINATOR = [
    0.004513605399641127,
    0.03944627183270594,
    0.22517246755925643,
    0.8388160818923082,
    2.279306526289092,
    4.471532191673217,
    6.310184387183285,
    6.07899452238681,
    3.6109180444465694,
    1,
];

// Each anchor is the lower double at 2^(j/128), paired with its residual in log2 units.
// Build them from the high and low parts of 2^(1/128), keeping both parts of each product.
const EXP_SCALE = 184.6649652337873; // 128 / ln(2)
const EXP_SCALE_LOW = 2.6054750388391722e-15;
const expAnchors = new Float64Array(256);
export function distributionExp(exponent: number): number {
    if (exponent < -708) return Math.exp(exponent);
    if (expAnchors[0] === 0) {
        const step = 1.0054299011128027;
        const stepLow = 9.499186535455032e-17;
        let high = 1;
        let low = 0;
        for (let j = 0; j < 128; j++) {
            const anchor = low < 0 ? high - Number.EPSILON : high;
            expAnchors[2 * j] = anchor;
            expAnchors[2 * j + 1] = (((high - anchor) + low) / anchor) * EXP_SCALE;
            const product = high * step;
            const residual = productRemainder(high, step, product) + high * stepLow + low * step;
            high = product + residual;
            low = (product - high) + residual;
        }
    }

    const scaled = exponent * EXP_SCALE;
    const bin = Math.floor(scaled);
    const fraction = scaled - bin;
    const index = 2 * (bin & 127);
    const anchor = expAnchors[index];
    const carry = productRemainder(exponent, EXP_SCALE, scaled) + exponent * EXP_SCALE_LOW;
    const reduced = fraction + (expAnchors[index + 1] + carry);

    // For a probability in [0.5, 1], one binary scaling is enough. expm1 keeps
    // the small increment relative to the anchor accurate before the final addition.
    if (bin >= -128 && bin < 0) {
        const increment = Math.expm1(reduced * (Math.LN2 / 128));
        return 0.5 * addReducedProduct(anchor, increment, anchor);
    }

    // Chebyshev interpolation of (2^(f/128)-1)/f on [0,1] at five nodes.
    // Its two real quadratic factors retain the separately rounded scale in the beta series.
    const factorA = addReducedProduct(reduced, fraction - 68.9265596005899, 404678.88686046115);
    const factorB = addReducedProduct(reduced, fraction + 990.1681598884546, 344055.64834844886);
    const delta = reduced * 3.889343067183083e-14 * factorA * factorB;
    return addReducedProduct(anchor, delta, anchor) * 2 ** Math.floor(bin / 128);
}

// The addend dominates the product in each of the three reduced exponential products.
function addReducedProduct(a: number, b: number, addend: number): number {
    const product = a * b;
    const sum = addend + product;
    return sum + (((addend - sum) + product) + productRemainder(a, b, product));
}

type ErfcEvaluation = 'worksheet' | 'normal-tail';

function erfComplement(x: number, evaluation?: ErfcEvaluation): number {
    if (evaluation && (x > 4 || (evaluation === 'normal-tail' && x >= 0.5))) {
        const exponential = distributionExp(-x * x);
        if (exponential === 0) {
            return 0;
        }
        // Excel rounds the scaled tail and the exponential separately before multiplying.
        const numerator = x > 4 ? ERFC_TAIL_NUMERATOR : ERFC_MID_NUMERATOR;
        const denominator = x > 4 ? ERFC_TAIL_DENOMINATOR : ERFC_MID_DENOMINATOR;
        const scaled = _horner(numerator, x) / _horner(denominator, x);
        return exponential * scaled;
    }

    const cof = [
        -1.3026537197817094,
        // eslint-disable-next-line no-loss-of-precision
        6.4196979235649026e-1,
        1.9476473204185836e-2,
        -9.561514786808631e-3,
        -9.46595344482036e-4,
        3.66839497852761e-4,
        4.2523324806907e-5,
        -2.0278578112534e-5,
        -1.624290004647e-6,
        1.303655835580e-6,
        1.5626441722e-8,
        -8.5238095915e-8,
        6.529054439e-9,
        5.059343495e-9,
        -9.91364156e-10,
        -2.27365122e-10,
        9.6467911e-11,
        2.394038e-12,
        -6.886027e-12,
        8.94487e-13,
        3.13092e-13,
        -1.12708e-13,
        3.81e-16,
        7.106e-15,
        -1.523e-15,
        -9.4e-17,
        1.21e-16,
        -2.8e-17,
    ];

    const t = 2 / (2 + x);
    const ty = 4 * t - 2;

    let d = 0;
    let dd = 0;
    let tmp;

    for (let j = cof.length - 1; j > 0; j--) {
        tmp = d;
        d = ty * d - dd + cof[j];
        dd = tmp;
    }

    // Normal and Student t tails retain the rounding of the exponential before applying the scale.
    if (evaluation === 'normal-tail') {
        return Math.exp(-x * x) * (t * Math.exp(0.5 * (cof[0] + ty * d) - dd));
    }
    return t * Math.exp(-x * x + 0.5 * (cof[0] + ty * d) - dd);
}

export function excelErfc(x: number, evaluation?: ErfcEvaluation): number {
    if (x === 0) return 1;
    const complement = erfComplement(Math.abs(x), evaluation);
    return x < 0 ? 2 - complement : complement;
}

export function erfc(x: number): number {
    return 1 - erf(x);
}

export function erfcINV(p: number): number {
    if (p >= 2) {
        return -100;
    }

    if (p <= 0) {
        return 100;
    }

    const _p = (p < 1) ? p : 2 - p;
    const temp = Math.sqrt(-2 * Math.log(_p / 2));

    let x = -0.70711 * ((2.30753 + temp * 0.27061) / (1 + temp * (0.99229 + temp * 0.04481)) - temp);

    for (let j = 0; j < 2; j++) {
        const err = erfc(x) - _p;

        x += err / (1.12837916709551257 * Math.exp(-x * x) - x * err); // eslint-disable-line
    }

    return (p < 1) ? x : -x;
};

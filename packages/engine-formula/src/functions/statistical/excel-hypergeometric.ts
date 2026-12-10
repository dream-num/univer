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

import { gammaln } from '../../basics/statistical';

export const MIN_NORMAL = 2 ** -1022;

const HALF_LOG_TWO_PI = 0.9189385332046727;

function atanhSeries(value: number): number {
    const magnitude = Math.abs(value);
    const square = magnitude * magnitude;
    let term = magnitude;
    let denominator = 1;
    let tail = 0;
    for (;;) {
        const next = denominator + 2;
        term *= (denominator / next) * square;
        tail += term;
        if (term === 0 || term < Number.EPSILON * tail) {
            return Math.sign(value) * (magnitude + tail);
        }
        denominator = next;
    }
}

function deviance(observed: number, expected: number): number {
    const delta = observed - expected;
    const ratio = delta / (observed + expected);
    if (Math.abs(ratio) > 0.2) return observed * Math.log(observed / expected) - delta;
    const scaled = 2 * observed;
    return (scaled * atanhSeries(ratio) - scaled * ratio) + delta * ratio;
}

function stirlingCorrection(n: number): number {
    if (n < 16) {
        return gammaln(n + 1) - ((n + 0.5) * Math.log(n) - n + HALF_LOG_TWO_PI);
    }
    const square = n * n;
    let tail = (1 / 1680 - 1 / 1188 / square) / square;
    tail = (1 / 1260 - tail) / square;
    tail = (1 / 360 - tail) / square;
    return (1 / 12 - tail) / n;
}

export function binomialMass(trials: number, probability: number, successes: number): number {
    if (probability === 0 || probability === 1) return Number(successes === trials * probability);
    const failures = trials - successes;
    let mass: number;
    if (successes === 0) {
        mass = Math.exp(trials * Math.log1p(-probability));
    } else if (failures === 0) {
        mass = Math.exp(trials * Math.log(probability));
    } else {
        const exponent = stirlingCorrection(trials) - stirlingCorrection(successes) - deviance(successes, trials * probability) -
            stirlingCorrection(failures) - deviance(failures, trials * (1 - probability));
        mass = Math.exp(exponent) / Math.sqrt(2 * Math.PI * successes * (1 - successes / trials));
    }
    return mass < MIN_NORMAL ? 0 : mass;
}

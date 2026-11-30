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

import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { mapFinancialScalars } from '../../financial/scalar-arguments';
import { binomialMass, MIN_NORMAL } from '../excel-hypergeometric.internal';

function probabilityMass(successes: number, sample: number, populationSuccesses: number, population: number): number {
    // Condition two binomial counts on their sum. Excel rounds the individual
    // binomial probabilities, including any underflow, before combining them.
    let probability = Math.max(successes, sample - successes) / population;
    let denominator = binomialMass(population, probability, sample);
    if (denominator === 0) {
        probability = sample / population;
        denominator = binomialMass(population, probability, sample);
    }
    const mass = binomialMass(populationSuccesses, probability, successes) / denominator *
        binomialMass(population - populationSuccesses, probability, sample - successes);
    return mass < MIN_NORMAL ? 0 : mass;
}

function cumulativeProbability(successes: number, sample: number, populationSuccesses: number, population: number): number {
    // Reflect the upper tail so the recurrence always advances downward.
    const complement = successes > (sample + 1) * (populationSuccesses + 1) / (population + 2);
    const k = complement ? population - populationSuccesses : populationSuccesses;
    const start = complement ? sample - successes - 1 : successes;
    const lower = Math.max(0, sample + k - population);
    let term = probabilityMass(start, sample, k, population);
    if (!Number.isFinite(term)) return term;
    let total = term;
    for (let x = start; x > lower; x--) {
        term *= x * (population - sample - k + x) / ((sample - x + 1) * (k - x + 1));
        const next = total + term;
        if (next === total) break;
        total = next;
    }
    return complement ? Math.max(0, 1 - total) : Math.min(1, total);
}

function hypergeometric(successes: number, sample: number, populationSuccesses: number, population: number, cumulative: boolean): number {
    const lower = Math.max(0, sample + populationSuccesses - population);
    const upper = Math.min(sample, populationSuccesses);
    if (successes < lower) return 0;
    if (successes > upper || (cumulative && successes === upper)) return Number(cumulative);
    if (lower === upper) return 1;
    return cumulative
        ? cumulativeProbability(successes, sample, populationSuccesses, population)
        : probabilityMass(successes, sample, populationSuccesses, population);
}

export class ExcelHypgeomDist extends BaseFunction {
    override minParams = 5;

    override maxParams = 5;

    override calculate(...input: BaseValueObject[]): BaseValueObject {
        return mapFinancialScalars(input, (args) => this._evaluate(args));
    }

    private _evaluate(args: BaseValueObject[]): BaseValueObject {
        const counts: number[] = [];
        for (const arg of args.slice(0, 4)) {
            const value = arg.isString() ? arg.withDateSystem(this.getDateSystem()).convertToNumberObjectValue() : arg;
            if (value.isError()) return value;
            counts.push(Math.floor(value.isNull() ? 0 : Number(value.getValue())));
        }
        const mode = args[4];
        if (mode?.isError()) return mode;
        let cumulative = mode && !mode.isNull() ? Boolean(mode.getValue()) : false;
        if (mode?.isString()) {
            const text = String(mode.getValue()).toUpperCase();
            if (text !== 'TRUE' && text !== 'FALSE') return ErrorValueObject.create(ErrorType.VALUE);
            cumulative = text === 'TRUE';
        }
        const [successes, sample, populationSuccesses, population] = counts;
        if (counts.some((n) => !Number.isFinite(n) || n < 0) ||
            population >= 0x7FFF_FFFF || sample > population || populationSuccesses > population) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        const result = hypergeometric(successes, sample, populationSuccesses, population, cumulative);
        return Number.isFinite(result) ? NumberValueObject.create(result) : ErrorValueObject.create(ErrorType.NUM);
    }
}

export { ExcelHypgeomDist as HypgeomDist };

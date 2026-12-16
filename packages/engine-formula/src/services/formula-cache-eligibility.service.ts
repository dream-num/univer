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

import { Inject } from '@univerjs/core';
import type { IOtherFormulaResult } from './formula-common';
import { LexerTreeBuilder } from '../engine/analysis/lexer-tree-builder';
import { sequenceNodeType } from '../engine/utils/sequence';
import { FUNCTION_NAMES_DATE } from '../functions/date/function-names';
import { FUNCTION_NAMES_MATH } from '../functions/math/function-names';
import { FormulaResultStatus } from './formula-common';

const VOLATILE_FUNCTIONS = new Set<string>([
    FUNCTION_NAMES_DATE.NOW,
    FUNCTION_NAMES_DATE.TODAY,
    FUNCTION_NAMES_MATH.RAND,
    FUNCTION_NAMES_MATH.RANDARRAY,
    FUNCTION_NAMES_MATH.RANDBETWEEN,
]);

export type FormulaCacheIneligibleReason =
    | 'not-successful'
    | 'volatile';

export interface IFormulaCacheEligibility {
    eligible: boolean;
    reason?: FormulaCacheIneligibleReason;
}

/**
 * Central Formula-engine authority for last-value cache eligibility.
 *
 * Volatility is derived from parsed Formula nodes, never function-name substrings
 * or rendered error text. Availability is represented by the structured result status.
 */
export class FormulaCacheEligibilityService {
    constructor(
        @Inject(LexerTreeBuilder)
        private readonly _lexerTreeBuilder: LexerTreeBuilder
    ) {}

    assess(
        formula: string,
        result: IOtherFormulaResult | undefined
    ): IFormulaCacheEligibility {
        if (result?.status !== FormulaResultStatus.SUCCESS) {
            return { eligible: false, reason: 'not-successful' };
        }
        const source = formula.startsWith('=') ? formula.slice(1) : formula;
        const nodes = this._lexerTreeBuilder.sequenceNodesBuilder(source) ?? [];
        const volatile = nodes.some((node) =>
            typeof node !== 'string' &&
            node.nodeType === sequenceNodeType.FUNCTION &&
            VOLATILE_FUNCTIONS.has(node.token.toUpperCase())
        );
        return volatile
            ? { eligible: false, reason: 'volatile' }
            : { eligible: true };
    }
}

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

import type {
    FormulaReferenceExpressionProvider,
    FormulaReferenceExpressionResult,
} from '../../../services/formula-reference-expression.service';

/** Short-lived ownership of one generated input fragment, never a new lexer reference type. */
export interface IFormulaReferenceExpressionState {
    fragment?: { text: string; start: number; end: number };
}

export function getFormulaReferenceExpressionFragment(state: IFormulaReferenceExpressionState | undefined, text: string, offset: number) {
    const fragment = state?.fragment;
    return fragment?.text === text && fragment.end === offset ? fragment : undefined;
}

export function replaceFormulaReferenceExpression(text: string, start: number, end: number, expression: string, additive = false) {
    const insertionStart = additive ? end : start;
    const insertion = additive ? `,${expression}` : expression;
    return {
        text: text.slice(0, insertionStart) + insertion + text.slice(end),
        start: insertionStart + (additive ? 1 : 0),
        end: insertionStart + insertion.length,
    };
}

/** Both mouse-up and metadata must arrive; cancellation releases the editor callback immediately. */
export function waitForFormulaReferenceExpression(
    result: ReturnType<FormulaReferenceExpressionProvider>,
    apply: (result: FormulaReferenceExpressionResult | undefined) => void
) {
    let handler: typeof apply | undefined = apply;
    let ended = false;
    let ready = false;
    let value: FormulaReferenceExpressionResult | undefined;
    const flush = () => {
        if (!ended || !ready || !handler) return;
        const current = handler;
        handler = undefined;
        current(value);
    };
    const settle = (next: typeof value) => {
        value = next;
        ready = true;
        flush();
    };
    if (result && 'then' in result) {
        Promise.resolve(result).then(settle, () => settle({ status: 'unavailable' })).catch(() => {
            handler = undefined;
        });
    } else {
        settle(result);
    }
    return {
        finish: () => {
            ended = true;
            flush();
        },
        cancel: () => { handler = undefined; },
    };
}

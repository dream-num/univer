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

import { Injector } from '@univerjs/core';
import { LexerTreeBuilder, sequenceNodeType } from '@univerjs/engine-formula';
import { describe, expect, it, onTestFinished } from 'vitest';
import type { FormulaReferenceExpressionResult } from '../../../../services/formula-reference-expression.service';
import type { IFormulaReferenceExpressionState } from '../formula-reference-expression';
import {
    getFormulaReferenceExpressionFragment,
    replaceFormulaReferenceExpression,
    waitForFormulaReferenceExpression,
} from '../formula-reference-expression';

const expression = 'GETPIVOTDATA("Sales",Report!$B$4,"City","A1")';

describe('generated formula input fragments', () => {
    it('appends a Ctrl-picked range after the complete generated operand and preserves the surrounding formula', () => {
        const first = replaceFormulaReferenceExpression('SUM()+2', 4, 4, expression);
        const added = replaceFormulaReferenceExpression(first.text, first.start, first.end, 'C15', true);
        expect(added.text).toBe(`SUM(${expression},C15)+2`);
        expect(added.text.slice(added.start, added.end)).toBe('C15');
        expect(replaceFormulaReferenceExpression(first.text, first.start, first.end, 'C15').text).toBe('SUM(C15)+2');
    });

    it('replaces the entire owned function on repeated clicks and switches back to an ordinary dragged range', () => {
        const first = replaceFormulaReferenceExpression('SUM()+2', 4, 4, expression);
        const state: IFormulaReferenceExpressionState = { fragment: first };
        const owned = getFormulaReferenceExpressionFragment(state, first.text, first.end)!;
        const next = replaceFormulaReferenceExpression(first.text, owned.start, owned.end, expression.replace('"A1"', '"B2"'));
        expect(next.text).toBe(`SUM(${expression.replace('"A1"', '"B2"')})+2`);
        expect(replaceFormulaReferenceExpression(next.text, next.start, next.end, 'C3:C4').text).toBe('SUM(C3:C4)+2');
        expect(getFormulaReferenceExpressionFragment(state, first.text, 5)).toBeUndefined();
        expect(getFormulaReferenceExpressionFragment(state, `${first.text}+1`, first.end)).toBeUndefined();
        expect(getFormulaReferenceExpressionFragment({}, expression, expression.length)).toBeUndefined();
    });

    it('keeps a genuine anchor reference and does not interpret an item named A1 as a reference', () => {
        const injector = new Injector([[LexerTreeBuilder]]);
        onTestFinished(() => injector.dispose());
        const lexer = injector.get(LexerTreeBuilder);
        const nodes = lexer.sequenceNodesBuilder(expression)!;
        expect(nodes.filter((node) => typeof node !== 'string' && node.nodeType === sequenceNodeType.REFERENCE).map((node) => typeof node !== 'string' && node.token)).toEqual(['Report!$B$4']);
    });

    it.each([true, false])('waits for mouse-up and metadata, in either order: metadata first=%s', async (metadataFirst) => {
        let resolve!: (value: FormulaReferenceExpressionResult) => void;
        let draft = '=';
        const pending = new Promise<FormulaReferenceExpressionResult>((complete) => {
            resolve = complete;
        });
        const request = waitForFormulaReferenceExpression(pending, (result) => {
            if (result?.status === 'generated') draft += result.expression;
        });
        if (!metadataFirst) request.finish();
        resolve({ status: 'generated', expression });
        await pending;
        if (metadataFirst) {
            expect(draft).toBe('=');
            request.finish();
        }
        expect(draft).toBe(`=${expression}`);
        request.finish();
        expect(draft).toBe(`=${expression}`);
    });

    it('does not overwrite a newer click after the earlier response arrives last', async () => {
        let finishOld!: (value: FormulaReferenceExpressionResult) => void;
        let draft = '=';
        const oldResponse = new Promise<FormulaReferenceExpressionResult>((resolve) => {
            finishOld = resolve;
        });
        const apply = (result: FormulaReferenceExpressionResult | undefined) => {
            if (result?.status === 'generated') draft = `=${result.expression}`;
        };
        const oldRequest = waitForFormulaReferenceExpression(oldResponse, apply);
        oldRequest.finish();
        oldRequest.cancel();
        const newRequest = waitForFormulaReferenceExpression({ status: 'generated', expression: 'B2' }, apply);
        newRequest.finish();
        finishOld({ status: 'generated', expression });
        await oldResponse;
        expect(draft).toBe('=B2');
    });

    it('releases a canceled editor callback and consumes a late transport failure', async () => {
        let reject!: (error: Error) => void;
        let draft = '=typed';
        const failure = new Promise<FormulaReferenceExpressionResult>((_, fail) => {
            reject = fail;
        });
        const request = waitForFormulaReferenceExpression(failure, () => {
            draft = '=A1';
        });
        request.cancel();
        request.finish();
        reject(new Error('closed workbook'));
        await failure.catch(() => undefined);
        expect(draft).toBe('=typed');
    });
});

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

import type { Injector } from '@univerjs/core';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import type { LexerNode } from '../../../../engine/analysis/lexer-node';
import type { BaseAstNode } from '../../../../engine/ast-node/base-ast-node';
import { getFunctionTestWorkbookData } from '../../../__tests__/create-function-test-bed';
import { ErrorType } from '../../../../basics/error-type';
import { Lexer } from '../../../../engine/analysis/lexer';
import { AstTreeBuilder } from '../../../../engine/analysis/parser';
import { Interpreter } from '../../../../engine/interpreter/interpreter';
import { generateExecuteAstNodeData } from '../../../../engine/utils/ast-node-tool';
import { createIndexedFormulaTestBed } from '../../../../services/__tests__/create-indexed-formula-test-bed';
import { IFormulaCurrentConfigService } from '../../../../services/current-data.service';
import { IFormulaRuntimeService } from '../../../../services/runtime.service';
import { ISheetRowFilteredService } from '../../../../services/sheet-row-filtered.service';
import { getObjectValue } from '../../../util';

describe('Test byrow', () => {
    let get: Injector['get'];
    let lexer: Lexer;
    let astTreeBuilder: AstTreeBuilder;
    let interpreter: Interpreter;
    let testBed: ReturnType<typeof createIndexedFormulaTestBed>;

    beforeEach(() => {
        testBed = createIndexedFormulaTestBed(getFunctionTestWorkbookData());
        onTestFinished(() => testBed.univer.dispose());

        get = testBed.get;

        lexer = get(Lexer);
        astTreeBuilder = get(AstTreeBuilder);
        interpreter = get(Interpreter);
    });

    describe('normal', () => {
        it('multiply', async () => {
            let lexerNode = lexer.treeBuilder('=BYROW({1;2;3},LAMBDA(x,x*2))');
            let astNode = astTreeBuilder.parse(lexerNode as LexerNode);
            let result = await interpreter.executeAsync(generateExecuteAstNodeData(astNode as BaseAstNode));
            expect(getObjectValue(result)).toStrictEqual([
                [2],
                [4],
                [6],
            ]);

            lexerNode = lexer.treeBuilder('=BYROW(1,LAMBDA(x,x*2))');
            astNode = astTreeBuilder.parse(lexerNode as LexerNode);
            result = await interpreter.executeAsync(generateExecuteAstNodeData(astNode as BaseAstNode));
            expect(getObjectValue(result)).toStrictEqual([[2]]);

            lexerNode = lexer.treeBuilder('=BYROW({1,2,3;4,5,6},LAMBDA(x,x*2))');
            astNode = astTreeBuilder.parse(lexerNode as LexerNode);
            result = await interpreter.executeAsync(generateExecuteAstNodeData(astNode as BaseAstNode));
            expect(getObjectValue(result)).toStrictEqual(ErrorType.CALC);
        });

        it('value is error', async () => {
            let lexerNode = lexer.treeBuilder('=BYROW(#NAME?,LAMBDA(x,x*2))');
            let astNode = astTreeBuilder.parse(lexerNode as LexerNode);
            let result = await interpreter.executeAsync(generateExecuteAstNodeData(astNode as BaseAstNode));
            expect(getObjectValue(result)).toStrictEqual(ErrorType.NAME);

            lexerNode = lexer.treeBuilder('=BYROW({1;2;3},#NAME?)');
            astNode = astTreeBuilder.parse(lexerNode as LexerNode);
            result = await interpreter.executeAsync(generateExecuteAstNodeData(astNode as BaseAstNode));
            expect(getObjectValue(result)).toStrictEqual(ErrorType.NAME);

            lexerNode = lexer.treeBuilder('=BYROW({1;2;3},1)');
            astNode = astTreeBuilder.parse(lexerNode as LexerNode);
            result = await interpreter.executeAsync(generateExecuteAstNodeData(astNode as BaseAstNode));
            expect(getObjectValue(result)).toStrictEqual(ErrorType.VALUE);
        });

        it('keeps row references so SUBTOTAL can observe filtered rows', async () => {
            get(ISheetRowFilteredService).register((_unitId, _sheetId, row) => row === 1);
            get(IFormulaCurrentConfigService).load({
                formulaData: {},
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: false,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                excludedCell: {},
                allUnitData: { [testBed.unitId]: testBed.sheetData },
                dirtyUnitOtherFormulaMap: {},
            });
            const sheetItem = testBed.sheetData[testBed.sheetId];
            get(IFormulaRuntimeService).setCurrent(
                0,
                0,
                sheetItem.rowCount,
                sheetItem.columnCount,
                testBed.sheetId,
                testBed.unitId
            );

            const lexerNode = lexer.treeBuilder('=BYROW(A1:A3,LAMBDA(x,SUBTOTAL(3,x)))');
            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);
            const result = await interpreter.executeAsync(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect(getObjectValue(result)).toStrictEqual([
                [1],
                [0],
                [1],
            ]);

            const multiColumnLexerNode = lexer.treeBuilder('=BYROW(A1:B3,LAMBDA(x,SUBTOTAL(3,x)))');
            const multiColumnAstNode = astTreeBuilder.parse(multiColumnLexerNode as LexerNode);
            const multiColumnResult = await interpreter.executeAsync(generateExecuteAstNodeData(multiColumnAstNode as BaseAstNode));

            expect(getObjectValue(multiColumnResult)).toStrictEqual([
                [2],
                [0],
                [2],
            ]);
        });
    });
});

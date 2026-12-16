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
import type { BaseValueObject, ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../../basics/error-type';
import { Lexer } from '../../../../engine/analysis/lexer';
import { AstTreeBuilder } from '../../../../engine/analysis/parser';
import { Interpreter } from '../../../../engine/interpreter/interpreter';
import { generateExecuteAstNodeData } from '../../../../engine/utils/ast-node-tool';
import { createIndexedFormulaTestBed } from '../../../../services/__tests__/create-indexed-formula-test-bed';
import { IFormulaCurrentConfigService } from '../../../../services/current-data.service';
import { IFormulaRuntimeService } from '../../../../services/runtime.service';
import { ISuperTableService } from '../../../../services/super-table.service';

describe('Test rows', () => {
    let get: Injector['get'];
    let lexer: Lexer;
    let astTreeBuilder: AstTreeBuilder;
    let interpreter: Interpreter;

    beforeEach(() => {
        const testBed = createIndexedFormulaTestBed();
        onTestFinished(() => testBed.univer.dispose());

        get = testBed.get;

        lexer = get(Lexer);
        astTreeBuilder = get(AstTreeBuilder);
        interpreter = get(Interpreter);

        const formulaCurrentConfigService = get(IFormulaCurrentConfigService);

        const formulaRuntimeService = get(IFormulaRuntimeService);

        formulaCurrentConfigService.load({
            formulaData: {},
            arrayFormulaCellData: {},
            arrayFormulaRange: {},
            forceCalculate: false,
            dirtyRanges: [],
            dirtyNameMap: {},
            dirtyDefinedNameMap: {},
            dirtyUnitFeatureMap: {},
            excludedCell: {},
            allUnitData: {
                [testBed.unitId]: testBed.sheetData,
            },
            dirtyUnitOtherFormulaMap: {},
        });

        const sheetItem = testBed.sheetData[testBed.sheetId];

        formulaRuntimeService.setCurrent(
            0,
            0,
            sheetItem.rowCount,
            sheetItem.columnCount,
            testBed.sheetId,
            testBed.unitId
        );
    });

    describe('Rows', () => {
        it('Reference single cell', () => {
            const lexerNode = lexer.treeBuilder('=ROWS(C1)');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as BaseValueObject).getValue()).toBe(1);
        });
        it('Reference array cell', () => {
            const lexerNode = lexer.treeBuilder('=ROWS(C2:F3)');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as BaseValueObject).getValue()).toBe(2);
        });
        it('includes the totals row only when it is displayed in a data-and-totals reference', () => {
            const runtime = get(IFormulaRuntimeService);
            const tables = get(ISuperTableService);
            for (const showFooter of [true, false]) {
                tables.registerTable(runtime.currentUnitId, 'Sales', {
                    sheetId: runtime.currentSubUnitId,
                    range: { startRow: 0, endRow: showFooter ? 3 : 2, startColumn: 0, endColumn: 0 },
                    titleMap: new Map([['Amount', 0]]),
                    showHeader: true,
                    showFooter,
                });
                const formula = '=ROWS(Sales[[#Data],[#Totals],[Amount]])';
                const astNode = astTreeBuilder.parse(lexer.treeBuilder(formula) as LexerNode);
                const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));
                expect((result as BaseValueObject).getValue()).toBe(showFooter ? 3 : 2);
            }
        });

        it('No reference', () => {
            const lexerNode = lexer.treeBuilder('=ROWS()');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as ErrorValueObject).getValue()).toBe(ErrorType.NA);
        });
        it('Text params', () => {
            const lexerNode = lexer.treeBuilder('=ROWS("A5")');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as BaseValueObject).getValue()).toBe(1);
        });
        it('Boolean params TRUE', () => {
            const lexerNode = lexer.treeBuilder('=ROWS(TRUE)');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as BaseValueObject).getValue()).toBe(1);
        });
        it('Boolean params FALSE', () => {
            const lexerNode = lexer.treeBuilder('=ROWS(FALSE)');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as BaseValueObject).getValue()).toBe(1);
        });
        it('Number params', () => {
            const lexerNode = lexer.treeBuilder('=ROWS(11)');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as BaseValueObject).getValue()).toBe(1);
        });
    });
});

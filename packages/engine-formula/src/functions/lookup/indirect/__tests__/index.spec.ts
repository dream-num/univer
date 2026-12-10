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
import type { BaseReferenceObject } from '../../../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../../../engine/value-object/base-value-object';
import { getFunctionTestWorkbookData } from '../../../__tests__/create-function-test-bed';
import { ErrorType } from '../../../../basics/error-type';
import { Lexer } from '../../../../engine/analysis/lexer';
import { AstTreeBuilder } from '../../../../engine/analysis/parser';
import { Interpreter } from '../../../../engine/interpreter/interpreter';
import { generateExecuteAstNodeData } from '../../../../engine/utils/ast-node-tool';
import { createIndexedFormulaTestBed } from '../../../../services/__tests__/create-indexed-formula-test-bed';
import { IFormulaCurrentConfigService } from '../../../../services/current-data.service';
import { IFormulaRuntimeService } from '../../../../services/runtime.service';

describe('Test indirect', () => {
    let get: Injector['get'];
    let lexer: Lexer;
    let astTreeBuilder: AstTreeBuilder;
    let interpreter: Interpreter;

    beforeEach(() => {
        const testBed = createIndexedFormulaTestBed(getFunctionTestWorkbookData());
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
            dirtyUnitOtherFormulaMap: {},
            excludedCell: {},
            allUnitData: {
                [testBed.unitId]: testBed.sheetData,
            },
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

    describe('normal', () => {
        it('string', () => {
            const lexerNode = lexer.treeBuilder('=Indirect("B2")');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as BaseReferenceObject).toArrayValueObject().toValue()).toStrictEqual([[4]]);
        });

        it('ref', () => {
            const lexerNode = lexer.treeBuilder('=Indirect(C2)');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as BaseReferenceObject).toArrayValueObject().toValue()).toStrictEqual([[4]]);
        });

        it('should propagate errors produced while building the reference text', () => {
            const lexerNode = lexer.treeBuilder('=Indirect("A"&#N/A)');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as BaseValueObject).getValue()).toBe(ErrorType.NA);
        });

        it('missing sheet returns #REF', () => {
            const lexerNode = lexer.treeBuilder('=Indirect("\'Missing Sheet\'!A1")');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as BaseReferenceObject).toArrayValueObject().toValue()).toStrictEqual([[ErrorType.REF]]);
        });

        it('array', () => {
            const lexerNode = lexer.treeBuilder('=INDIRECT({"A1","B2",""})');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as BaseReferenceObject).toArrayValueObject().toValue()).toStrictEqual([[1, 4, ErrorType.REF]]);
        });
    });

    describe('r1c1', () => {
        it('r1c1 string', () => {
            const lexerNode = lexer.treeBuilder('=Indirect("R2C2", 0)');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as BaseReferenceObject).toArrayValueObject().toValue()).toStrictEqual([[4]]);
        });

        it('r1c1 ref', () => {
            const lexerNode = lexer.treeBuilder('=Indirect(D2, 0)');

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            expect((result as BaseReferenceObject).toArrayValueObject().toValue()).toStrictEqual([[4]]);
        });
    });
});

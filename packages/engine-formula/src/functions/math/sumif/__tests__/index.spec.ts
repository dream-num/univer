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

import type { Injector, IWorkbookData } from '@univerjs/core';
import { CellValueType, LocaleType } from '@univerjs/core';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import type { LexerNode } from '../../../../engine/analysis/lexer-node';
import type { BaseAstNode } from '../../../../engine/ast-node/base-ast-node';
import { ErrorType } from '../../../../basics/error-type';
import { Lexer } from '../../../../engine/analysis/lexer';
import { AstTreeBuilder } from '../../../../engine/analysis/parser';
import { Interpreter } from '../../../../engine/interpreter/interpreter';
import { generateExecuteAstNodeData } from '../../../../engine/utils/ast-node-tool';
import { ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { createIndexedFormulaTestBed } from '../../../../services/__tests__/create-indexed-formula-test-bed';
import { IFormulaCurrentConfigService } from '../../../../services/current-data.service';
import { IFormulaRuntimeService } from '../../../../services/runtime.service';
import { getObjectValue } from '../../../util';

describe('sumif', () => {
    const getTestWorkbookData = (): IWorkbookData => {
        return {
            id: 'test',
            appVersion: '3.0.0-alpha',
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    cellData: {
                        0: {
                            0: {
                                v: 1,
                                t: CellValueType.NUMBER,
                            },
                            1: {
                                v: true,
                                t: CellValueType.BOOLEAN,
                            },
                            2: {
                                v: 'Ada',
                                t: CellValueType.STRING,
                            },
                            3: {
                                v: 4,
                                t: CellValueType.NUMBER,
                            },
                            4: {
                                v: 5,
                                t: CellValueType.NUMBER,
                            },
                        },
                        1: {
                            0: {
                                v: 4,
                                t: CellValueType.NUMBER,
                            },
                            1: {
                                v: false,
                                t: CellValueType.BOOLEAN,
                            },
                            2: {
                                v: 'test1',
                                t: CellValueType.STRING,
                            },
                            3: {
                                v: 4,
                                t: CellValueType.NUMBER,
                            },
                            4: {
                                v: 4,
                                t: CellValueType.NUMBER,
                            },
                        },
                        2: {
                            0: {
                                v: 44,
                                t: CellValueType.NUMBER,
                            },
                            1: {
                                v: null,
                                t: CellValueType.NUMBER,
                            },
                            2: {
                                v: 'test12',
                                t: CellValueType.STRING,
                            },
                            3: {
                                v: 44,
                                t: CellValueType.NUMBER,
                            },
                            4: {
                                v: 44,
                                t: CellValueType.NUMBER,
                            },
                        },
                        3: {
                            0: {
                                v: 444,
                                t: CellValueType.NUMBER,
                            },
                            1: {
                                v: null,
                                t: CellValueType.NUMBER,
                            },
                            2: {
                                v: 'Univer',
                                t: CellValueType.STRING,
                            },
                            3: {
                                v: 444,
                                t: CellValueType.NUMBER,
                            },
                            4: {
                                v: 444,
                                t: CellValueType.NUMBER,
                            },
                        },
                    },
                },
            },
            locale: LocaleType.ZH_CN,
            name: '',
            sheetOrder: [],
            styles: {},
        };
    };

    describe('Test sumif function', () => {
        let get: Injector['get'];
        let lexer: Lexer;
        let astTreeBuilder: AstTreeBuilder;
        let interpreter: Interpreter;
        let calculate: (formula: string) => (string | number | boolean | null)[][] | string | number | boolean;

        beforeEach(() => {
            const testBed = createIndexedFormulaTestBed(getTestWorkbookData());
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

            calculate = (formula: string) => {
                const lexerNode = lexer.treeBuilder(formula);

                const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

                const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

                return getObjectValue(result);
            };
        });

        describe('Sumif', () => {
            it.each(['E1:E4', 'E1:E2'])('preserves mixed array criteria with aggregate range %s', async (targetRange) => {
                const criteria = ['1', '4', '\"test*\"', '\">4\"', '\"\"', '#N/A'];
                const expected = await Promise.all(criteria.map((criterion) => calculate(`=SUMIF(A1:A4,${criterion},${targetRange})`)));
                const result = await calculate(`=SUMIF(A1:A4,{${criteria.join(';')}},${targetRange})`);
                expect(result).toEqual(expected.map((value) => [value]));
            });

            it('Range and criteria', async () => {
                const result = await calculate('=SUMIF(A1:A4,">40")');
                expect(result).toBe(488);
            });

            it('Range and criteria, different type', async () => {
                const result = await calculate('=SUMIF(B1,">4",A1)');
                expect(result).toBe(0);
            });

            it('Sum range with wildcard asterisk', async () => {
                const result = await calculate('=SUMIF(C1:C4,"test*",A1:A4)');
                expect(result).toBe(48);
            });

            it('ArrayValueObject range and ArrayValueObject criteria', async () => {
                const result = await calculate('=SUMIF(A1:A4,D1:D4)');
                expect(result).toStrictEqual([
                    [4],
                    [4],
                    [44],
                    [444],
                ]);

                const result2 = await calculate('=SUMIF(A1:A4,E1:E4)');
                expect(result2).toStrictEqual([
                    [0],
                    [4],
                    [44],
                    [444],
                ]);

                const result3 = await calculate('=SUMIF(A1:A4,A2)');
                expect(result3).toBe(4);
            });

            it('Includes error', async () => {
                const error = ErrorValueObject.create(ErrorType.NAME);

                const result = await calculate(`=SUMIF(${error},A1:A4)`);
                expect(result).toBe(ErrorType.NAME);

                const result2 = await calculate(`=SUMIF(A1:A4,${error})`);
                expect(result2).toBe(0);

                const result3 = await calculate(`=SUMIF(A1:A4,">40",${error})`);
                expect(result3).toBe(ErrorType.NAME);

                const result4 = await calculate('=SUMIF(#REF!,A1:A4,#REF!)');
                expect(result4).toBe(ErrorType.REF);
            });

            it('Range or sumRange is not referenceObject', async () => {
                const result = await calculate('=SUMIF(1,"test*",A1:A4)');
                expect(result).toBe(ErrorType.VALUE);
            });

            it('Range length is not equal to sumRange length', async () => {
                const result = await calculate('=SUMIF(A1:A4,">40",E1:E2)');
                expect(result).toBe(488);
            });
        });
    });
});

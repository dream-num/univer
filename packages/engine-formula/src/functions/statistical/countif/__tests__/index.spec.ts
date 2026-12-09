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
import { createIndexedFormulaTestBed } from '../../../../services/__tests__/create-indexed-formula-test-bed';
import { IFormulaCurrentConfigService } from '../../../../services/current-data.service';
import { IFormulaRuntimeService } from '../../../../services/runtime.service';
import { getObjectValue } from '../../../util';

describe('countif', () => {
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
                            5: {
                                v: '',
                                t: CellValueType.STRING,
                                f: '=""',
                            },
                            6: {
                                v: '<30d',
                                t: CellValueType.STRING,
                            },
                            7: {
                                v: '<25|Existing Workforce',
                                t: CellValueType.STRING,
                            },
                            8: { v: 'İ*', t: CellValueType.STRING },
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
                            6: {
                                v: '>180d',
                                t: CellValueType.STRING,
                            },
                            7: {
                                v: '<25|New Hire (Last 12 Months)',
                                t: CellValueType.STRING,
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
                            5: {
                                v: 2,
                                t: CellValueType.NUMBER,
                            },
                            6: {
                                v: '31-90d',
                                t: CellValueType.STRING,
                            },
                            7: {
                                v: '25-34|Existing Workforce',
                                t: CellValueType.STRING,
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
                            7: {
                                v: '25-34|New Hire (Last 12 Months)',
                                t: CellValueType.STRING,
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

    describe('Test countif function', () => {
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

        describe('Countif', () => {
            it('reads tilde escapes only when the criterion contains a wildcard', () => {
                expect(calculate('=COUNTIF(C1:C4,"~Ada")')).toBe(0);
                expect(calculate('=COUNTIF(C1:C4,"~A*")')).toBe(1);
                expect(calculate('=COUNTIFS(C1:C4,"~A*")')).toBe(1);
                expect(calculate('=COUNTIFS(I1:I1,"?~*")')).toBe(1);
                expect(calculate('=COUNTIFS(I1:I1,"??~*")')).toBe(0);
                expect(calculate('=COUNTIF(I1:I1,"?~*")')).toBe(1);
            });

            it('Range and criteria', async () => {
                const result = await calculate('=COUNTIF(A1:A4,">40")');
                expect(result).toBe(2);
            });

            it('ArrayValueObject range and ArrayValueObject criteria', async () => {
                const result = await calculate('=COUNTIF(A1:A4,D1:D4)');
                expect(result).toStrictEqual([
                    [1],
                    [1],
                    [1],
                    [1],
                ]);

                const result2 = await calculate('=COUNTIF(A1:A4,E1:E4)');
                expect(result2).toStrictEqual([
                    [0],
                    [1],
                    [1],
                    [1],
                ]);

                const result3 = await calculate('=COUNTIF(A1:A4,A2)');
                expect(result3).toBe(1);
            });

            it('Includes error', async () => {
                const error = ErrorType.NAME;

                const result = await calculate(`=COUNTIF(${error},A1:A4)`);
                expect(result).toBe(ErrorType.NAME);

                const result2 = await calculate(`=COUNTIF(A1:A4,${error})`);
                expect(result2).toBe(0);
            });

            it('Counts empty strings as non-blank for not-empty criteria', async () => {
                const result = await calculate('=COUNTIF(F1:F3,"<>")');
                expect(result).toBe(2);
            });

            it('Matches typed empty strings with wildcard criteria', async () => {
                expect(await calculate('=COUNTIF(F1:F2,"*")')).toBe(1);
                expect(await calculate('=COUNTIF(F1:F2,"<>*")')).toBe(1);
            });

            it('Treats a blank cell reference criteria as zero', async () => {
                const result = await calculate('=COUNTIF(F1:F3,F2)');
                expect(result).toBe(0);
            });

            it('Treats blank referenced array criteria as zero without changing empty strings', async () => {
                expect(await calculate('=COUNTIF(F1:F3,F1:F2)')).toStrictEqual([[2], [0]]);
                expect(await calculate('=COUNTIF(F1:F3,{"";0})')).toStrictEqual([[2], [0]]);
            });

            it('Does not match incomplete inequality criteria', async () => {
                expect(await calculate('=COUNTIF(F1:F3,">")')).toBe(0);
                expect(await calculate('=COUNTIF(F1:F3,">=")')).toBe(0);
                expect(await calculate('=COUNTIF(F1:F3,"<")')).toBe(0);
                expect(await calculate('=COUNTIF(F1:F3,"<=")')).toBe(0);
            });

            it('Compares text bucket criteria with locale ordering', async () => {
                expect(await calculate('=COUNTIF(G1:G3,"<30d")')).toBe(2);
                expect(await calculate('=COUNTIF(G1:G3,">180d")')).toBe(1);
            });

            it('Includes empty strings but excludes blank cells in less-than text criteria', async () => {
                expect(await calculate('=COUNTIF(F1:F2,"<1 hour")')).toBe(1);
            });

            it('Does not include same-lower-bound numeric buckets in pipe-delimited less-than criteria', async () => {
                expect(await calculate('=COUNTIF(H1:H4,"<25|New Hire (Last 12 Months)")')).toBe(2);
            });
        });
    });
});

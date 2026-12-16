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
import type { ArrayValueObject } from '../../../../engine/value-object/array-value-object';
import type { BaseValueObject, ErrorValueObject } from '../../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../../basics/error-type';
import { Lexer } from '../../../../engine/analysis/lexer';
import { AstTreeBuilder } from '../../../../engine/analysis/parser';
import { Interpreter } from '../../../../engine/interpreter/interpreter';
import { generateExecuteAstNodeData } from '../../../../engine/utils/ast-node-tool';
import { createIndexedFormulaTestBed } from '../../../../services/__tests__/create-indexed-formula-test-bed';
import { IFormulaCurrentConfigService } from '../../../../services/current-data.service';
import { IFormulaRuntimeService } from '../../../../services/runtime.service';

const getTestWorkbookData = (): IWorkbookData => {
    return {
        id: 'test',
        appVersion: '3.0.0-alpha',
        sheets: {
            sheet1: {
                id: 'sheet1',
                name: 'Sheet1',
                cellData: {
                    0: {
                        0: {
                            v: 1,
                            t: CellValueType.NUMBER,
                        },
                        1: {
                            v: 2,
                            t: CellValueType.NUMBER,
                            s: 'date-style',
                        },
                        2: {
                            v: 2,
                            t: CellValueType.NUMBER,
                            s: 'month-first-date',
                        },
                    },
                    1: {
                        0: {
                            v: 3,
                            t: CellValueType.NUMBER,
                        },
                        1: {
                            v: 4,
                            t: CellValueType.NUMBER,
                        },
                        2: {
                            v: 'B2',
                            t: CellValueType.STRING,
                        },
                        3: {
                            v: 'R2C2',
                            t: CellValueType.STRING,
                        },
                    },
                    2: {
                        0: {
                            v: 1,
                            t: CellValueType.NUMBER,
                        },
                        1: {
                            v: ' ',
                            t: CellValueType.STRING,
                        },
                        2: {
                            v: 1.23,
                            t: CellValueType.NUMBER,
                        },
                        3: {
                            v: true,
                            t: CellValueType.BOOLEAN,
                        },
                        4: {
                            v: false,
                            t: CellValueType.BOOLEAN,
                        },
                    },
                    3: {
                        0: {
                            v: 0,
                            t: CellValueType.NUMBER,
                        },
                        1: {
                            v: '100',
                        },
                        2: {
                            v: '2.34',
                        },
                        3: {
                            v: 'test',
                            t: CellValueType.STRING,
                        },
                        4: {
                            v: -3,
                            t: CellValueType.NUMBER,
                        },
                    },
                    5: {
                        0: {
                            v: 'Tom',
                            t: CellValueType.STRING,
                        },
                        1: {
                            v: 'Sarah',
                            t: CellValueType.STRING,
                        },
                    },
                    6: {
                        0: {
                            v: 'Alex',
                            t: CellValueType.STRING,
                        },
                        1: {
                            v: 'Mickey',
                            t: CellValueType.STRING,
                        },
                    },
                },
            },
            sheet2: {
                id: 'sheet2',
                name: 'Startup Costs',
                cellData: {
                    1: {
                        1: {
                            v: 4,
                            t: CellValueType.NUMBER,
                        },
                    },
                },
            },
        },
        locale: LocaleType.ZH_CN,
        name: '',
        sheetOrder: ['sheet1', 'sheet2'],
        styles: {
            'date-style': {
                n: { pattern: 'yyyy-mm-dd' },
            },
            'month-first-date': {
                n: { pattern: 'mm-d-yyyy' },
            },
        },
    };
};

describe('Test cell function', () => {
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

        calculate = (formula: string) => {
            const lexerNode = lexer.treeBuilder(formula);

            const astNode = astTreeBuilder.parse(lexerNode as LexerNode);

            const result = interpreter.execute(generateExecuteAstNodeData(astNode as BaseAstNode));

            if ((result as ErrorValueObject).isError()) {
                return (result as ErrorValueObject).getValue();
            } else if ((result as ArrayValueObject).isArray()) {
                return (result as ArrayValueObject).toValue();
            }
            return (result as BaseValueObject).getValue();
        };
    });

    describe('Cell', () => {
        it('Value is normal', async () => {
            let result = await calculate('=Cell("address", A1)');
            expect(result).toBe('$A$1');

            result = await calculate('=Cell("row", A1)');
            expect(result).toBe(1);

            result = await calculate('=Cell("col", A1)');
            expect(result).toBe(1);

            result = await calculate('=Cell("type", A1)');
            expect(result).toBe('v');

            result = await calculate('=Cell("width", D3)');
            expect(result).toStrictEqual([[88, true]]);

            result = await calculate('=Cell("format", B1)');
            expect(result).toBe('G');

            result = await calculate('=Cell("format", C1)');
            expect(result).toBe('D4');

            result = await calculate('=Cell("address", \'Startup Costs\'!B2)');
            expect(result).toBe("'Startup Costs'!$B$2");
        });

        it('infoType value is normal, reference value is not reference', async () => {
            const result = await calculate('=Cell("type", {1,2,3})');
            expect(result).toBe(ErrorType.NA);
        });

        it('infoType value is array, reference value is normal', async () => {
            const result = await calculate('=Cell({"type", 1, "col"}, B3:D5)');
            expect(result).toStrictEqual([['l', ErrorType.VALUE, 2]]);
        });
    });
});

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

import type { Injector, IWorkbookData, Univer } from '@univerjs/core';
import { LocaleType } from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BaseValueObject } from '../../value-object/base-value-object';
import { FUNCTION_NAMES_DATE } from '../../../functions/date/function-names';
import { ExcelMonth } from '../../../functions/date/month';
import { FUNCTION_NAMES_MATH } from '../../../functions/math/function-names';
import { ExcelSum } from '../../../functions/math/sum';
import { Divided } from '../../../functions/meta/divided';
import { FUNCTION_NAMES_META } from '../../../functions/meta/function-names';
import { Multiply } from '../../../functions/meta/multiply';
import { Plus } from '../../../functions/meta/plus';
import { IFormulaCurrentConfigService } from '../../../services/current-data.service';
import { IDefinedNamesService } from '../../../services/defined-names.service';
import { IFunctionService } from '../../../services/function.service';
import { Interpreter } from '../../interpreter/interpreter';
import { Lexer } from '../lexer';
import { LexerNode } from '../lexer-node';
import { LexerTreeBuilder } from '../lexer-tree-builder';
import { AstTreeBuilder } from '../parser';
import { createCommandTestBed } from './create-command-test-bed';

const TEST_WORKBOOK_DATA: IWorkbookData = {
    id: 'test',
    appVersion: '3.0.0-alpha',
    sheets: {
        sheet1: {
            id: 'sheet1',
            name: 'sheetName1',
            cellData: {
                0: {
                    0: {
                        v: 1,
                    },
                },
                1: {
                    0: {
                        v: 4,
                    },
                },
                2: {
                    0: {
                        v: 44,
                    },
                },
                3: {
                    0: {
                        v: 444,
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

describe('lexer test', () => {
    let univer: Univer;
    let lexer: Lexer;
    let get: Injector['get'];
    let definedNamesService: IDefinedNamesService;
    let formulaCurrentConfigService: IFormulaCurrentConfigService;
    let functionService: IFunctionService;

    beforeEach(() => {
        const testBed = createCommandTestBed(TEST_WORKBOOK_DATA);
        univer = testBed.univer;
        get = testBed.get;

        definedNamesService = get(IDefinedNamesService);
        formulaCurrentConfigService = get(IFormulaCurrentConfigService);
        functionService = get(IFunctionService);

        formulaCurrentConfigService.setExecuteUnitId('test');
        formulaCurrentConfigService.setExecuteSubUnitId('sheet1');
        formulaCurrentConfigService.setSheetNameMap({ test: { sheet1: 'sheetName1' } });

        lexer = get(Lexer);
    });

    afterEach(() => {
        univer.dispose();
    });

    it.each(['Hello [test]', '=C13]', '=Table1[[#All],[Column1]'])('calculates new formulas after editing %s', (text) => {
        const reader = get(LexerTreeBuilder);
        const parser = get(AstTreeBuilder);
        const interpreter = get(Interpreter);
        const injector = univer.__getInjector();
        functionService.registerExecutors(
            injector.createInstance(ExcelSum, FUNCTION_NAMES_MATH.SUM),
            injector.createInstance(Plus, FUNCTION_NAMES_META.PLUS),
            injector.createInstance(Multiply, FUNCTION_NAMES_META.MULTIPLY),
            injector.createInstance(Divided, FUNCTION_NAMES_META.DIVIDED)
        );

        const calculate = (formula: string) => {
            const node = lexer.treeBuilder(formula);
            if (!(node instanceof LexerNode)) {
                throw new TypeError('Expected a formula lexer tree');
            }
            const value = interpreter.execute({ node: parser.parse(node), refOffsetX: 0, refOffsetY: 0 }) as BaseValueObject;
            return value.getValue();
        };

        expect(calculate('=8000*28')).toBe(224000);

        for (let index = 1; index <= text.length; index++) {
            reader.sequenceNodesBuilder(text.slice(0, index));
        }
        reader.checkIfAddBracket(text);
        if (text.startsWith('=')) {
            lexer.treeBuilder(text);
        }

        for (const [formula, expected] of [
            ['=1+1', 2],
            ['=4000*30+2000', 122000],
            ['=SUM(1,2)', 3],
            ['=(48000+8000)*25%', 14000],
        ] as const) {
            expect(calculate(formula)).toBe(expected);
        }
    });

    it('reuses calculation trees without sharing them with direct builder calls', () => {
        const formula = '=SUM(1,2)';
        const builder = get(LexerTreeBuilder);
        const cached = lexer.treeBuilder(formula) as LexerNode;
        expect(lexer.treeBuilder(formula)).toBe(cached);

        const direct = builder.treeBuilder(formula) as LexerNode;
        expect(direct).not.toBe(cached);
        expect(direct.serialize()).toEqual(cached.serialize());
        expect(builder.treeBuilder(formula)).not.toBe(direct);
        expect(lexer.treeBuilder(formula)).toBe(cached);
    });

    it('keeps untransformed trees separate from cached suffix trees', () => {
        const formula = '=1+2*3';
        const cached = lexer.treeBuilder(formula) as LexerNode;
        const direct = lexer.treeBuilder(formula, false) as LexerNode;
        expect(direct.serialize()).not.toEqual(cached.serialize());
        expect(lexer.treeBuilder(formula, false)).not.toBe(direct);
        expect(lexer.treeBuilder(formula)).toBe(cached);
    });

    it.each(['=LET(x,1,x+1)', '=LAMBDA(x,x+1)(2)'])('does not reuse mutable bindings in %s', (formula) => {
        const first = lexer.treeBuilder(formula) as LexerNode;
        const second = lexer.treeBuilder(formula) as LexerNode;
        expect(second).not.toBe(first);
        expect(second.serialize()).toEqual(first.serialize());
    });

    describe('lexer definedName', () => {
        it('simple', () => {
            definedNamesService.registerDefinedName('test', {
                id: 'test1',
                name: 'myName',
                formulaOrRefString: '$A$10:$C$100',
            });

            const node = lexer.treeBuilder('=myName') as LexerNode;

            expect(node.serialize()).toStrictEqual({
                token: 'R_1',
                st: -1,
                ed: -1,
                children: [
                    {
                        token: ':',
                        st: -1,
                        ed: -1,
                        children: [
                            {
                                token: 'P_1',
                                st: -1,
                                ed: -1,
                                children: [
                                    {
                                        token: '$A$10',
                                        st: 0,
                                        ed: 4,
                                        children: [],
                                    },
                                ],
                            },
                            {
                                token: 'P_1',
                                st: -1,
                                ed: -1,
                                children: [
                                    {
                                        token: '$C$100',
                                        st: -1,
                                        ed: -1,
                                        children: [],
                                    },
                                ],
                            },
                        ],
                    },
                ],
            });
        });

        it('moves sheet-local relative references from the current formula cell and wraps grid edges', () => {
            definedNamesService.registerDefinedName('test', {
                id: 'previous-row',
                name: 'PrevRow',
                formulaOrRefString: 'sheetName1!$A1048576',
                localSheetId: 'sheet1',
            });
            definedNamesService.registerDefinedName('test', {
                id: 'same-row',
                name: 'SameRow',
                formulaOrRefString: 'sheetName1!$C1',
                localSheetId: 'sheet1',
            });

            const previousRow = lexer.treeBuilder('=PrevRow', true, 'test', 0, 8) as LexerNode;
            const nextPreviousRow = lexer.treeBuilder('=PrevRow', true, 'test', 0, 9) as LexerNode;
            const sameRow = lexer.treeBuilder('=SameRow', true, 'test', 5, 73) as LexerNode;

            expect(JSON.stringify(previousRow.serialize())).toContain('sheetName1!$A8');
            expect(JSON.stringify(nextPreviousRow.serialize())).toContain('sheetName1!$A9');
            expect(JSON.stringify(sameRow.serialize())).toContain('sheetName1!$C74');
        });

        it('resolves workbook defined names that point to sheets with underscores', () => {
            formulaCurrentConfigService.setSheetNameMap({
                test: {
                    sheet1: 'sheetName1',
                    sheet2: 'Parameters_Constants',
                },
            });
            definedNamesService.registerDefinedName('test', {
                id: 'test-underscore-sheet',
                name: 'CONST_GJpt',
                formulaOrRefString: 'Parameters_Constants!$B$28',
                localSheetId: 'AllDefaultWorkbook',
            });

            const node = lexer.treeBuilder('=CONST_GJpt') as LexerNode;

            expect(JSON.stringify(node.serialize())).toContain('Parameters_Constants!$B$28');
            expect(JSON.stringify(node.serialize())).not.toContain('#NAME?');
        });

        it('resolves defined names case-insensitively', () => {
            definedNamesService.registerDefinedName('test', {
                id: 'test-case-insensitive',
                name: 'CONST_kNm3',
                formulaOrRefString: '$B$27',
                localSheetId: 'AllDefaultWorkbook',
            });

            const node = lexer.treeBuilder('=CONST_KNM3') as LexerNode;

            expect(JSON.stringify(node.serialize())).toContain('$B$27');
            expect(JSON.stringify(node.serialize())).not.toContain('#NAME?');
        });

        it('prefers sheet-local defined names over workbook defined names', () => {
            formulaCurrentConfigService.setExecuteSubUnitId('sheet-weekly');
            formulaCurrentConfigService.setSheetNameMap({
                test: {
                    'sheet-weekly': 'Weekly',
                    'sheet-report': 'Report',
                },
            });
            definedNamesService.registerDefinedName('test', {
                id: 'date-begin-local',
                name: 'date_begin',
                formulaOrRefString: 'Weekly!$F$4',
                localSheetId: 'sheet-weekly',
            });
            definedNamesService.registerDefinedName('test', {
                id: 'date-begin-global',
                name: 'date_begin',
                formulaOrRefString: 'Report!$F$4',
                localSheetId: 'AllDefaultWorkbook',
            });

            const node = lexer.treeBuilder('=date_begin+6') as LexerNode;
            const serialized = JSON.stringify(node.serialize());

            expect(serialized).toContain('Weekly!$F$4');
            expect(serialized).not.toContain('Report!$F$4');
        });

        it('isolates cached defined names by sheet', () => {
            formulaCurrentConfigService.setSheetNameMap({
                test: {
                    'sheet-report': 'Report',
                    'sheet-weekly': 'Weekly',
                },
            });
            definedNamesService.registerDefinedName('test', {
                id: 'date-begin-report',
                name: 'date_begin',
                formulaOrRefString: 'Report!$F$4',
                localSheetId: 'sheet-report',
            });
            definedNamesService.registerDefinedName('test', {
                id: 'date-begin-weekly',
                name: 'date_begin',
                formulaOrRefString: 'Weekly!$F$4',
                localSheetId: 'sheet-weekly',
            });

            formulaCurrentConfigService.setExecuteSubUnitId('sheet-report');
            const reportNode = lexer.treeBuilder('=date_begin+1') as LexerNode;
            formulaCurrentConfigService.setExecuteSubUnitId('sheet-weekly');
            const weeklyNode = lexer.treeBuilder('=date_begin+1') as LexerNode;

            expect(JSON.stringify(reportNode.serialize())).toContain('Report!$F$4');
            expect(JSON.stringify(weeklyNode.serialize())).toContain('Weekly!$F$4');
        });

        it('resolves defined names next to operators and spaces', () => {
            definedNamesService.registerDefinedName('test', {
                id: 'test-operator-left',
                name: 'CONST_GJ',
                formulaOrRefString: '$B$25',
                localSheetId: 'AllDefaultWorkbook',
            });
            definedNamesService.registerDefinedName('test', {
                id: 'test-operator-right',
                name: 'CONST_t',
                formulaOrRefString: '$B$26',
                localSheetId: 'AllDefaultWorkbook',
            });

            const node = lexer.treeBuilder('=CONST_GJ & "/" &CONST_t') as LexerNode;
            const serialized = JSON.stringify(node.serialize());

            expect(serialized).toContain('$B$25');
            expect(serialized).toContain('$B$26');
            expect(serialized).not.toContain('#NAME?');
        });

        it('lambda', () => {
            definedNamesService.registerDefinedName('test', {
                id: 'test2',
                name: 'myName',
                formulaOrRefString: 'lambda(x, y , x*x*y)',
            });

            const node = lexer.treeBuilder(
                '=myName(1+sum(A1:B1), 100)'
            ) as LexerNode;
            expect(node.serialize()).toStrictEqual({
                token: 'R_1',
                st: -1,
                ed: -1,
                children: [
                    {
                        token: 'lambda',
                        st: 0,
                        ed: 5,
                        children: [
                            {
                                token: 'L_1',
                                st: 16,
                                ed: 18,
                                children: [
                                    {
                                        token: 'P_1',
                                        st: 17,
                                        ed: 19,
                                        children: [
                                            '1',
                                            {
                                                token: 'sum',
                                                st: 23,
                                                ed: 25,
                                                children: [
                                                    {
                                                        token: 'P_1',
                                                        st: 23,
                                                        ed: 25,
                                                        children: [
                                                            {
                                                                token: ':',
                                                                st: -1,
                                                                ed: -1,
                                                                children: [
                                                                    {
                                                                        token: 'P_1',
                                                                        st: -1,
                                                                        ed: -1,
                                                                        children:
                                                                            [
                                                                                {
                                                                                    token: 'A1',
                                                                                    st: 27,
                                                                                    ed: 28,
                                                                                    children:
                                                                                        [],
                                                                                },
                                                                            ],
                                                                    },
                                                                    {
                                                                        token: 'P_1',
                                                                        st: -1,
                                                                        ed: -1,
                                                                        children:
                                                                            [
                                                                                {
                                                                                    token: 'B1',
                                                                                    st: -1,
                                                                                    ed: -1,
                                                                                    children:
                                                                                        [],
                                                                                },
                                                                            ],
                                                                    },
                                                                ],
                                                            },
                                                        ],
                                                    },
                                                ],
                                            },
                                            '+',
                                        ],
                                    },
                                    {
                                        token: 'P_1',
                                        st: 30,
                                        ed: 32,
                                        children: ['100'],
                                    },
                                ],
                            },
                            { token: 'P_1', st: 3, ed: 5, children: ['x'] },
                            { token: 'P_1', st: 5, ed: 7, children: ['y '] },
                            {
                                token: 'P_1',
                                st: 9,
                                ed: 11,
                                children: ['x', 'x', '*', 'y', '*'],
                            },
                        ],
                    },
                ],
            });
        });

        it('prefers a registered function over a same-name defined name', () => {
            definedNamesService.registerDefinedName('test', {
                id: 'month-defined-name',
                name: 'MONTH',
                formulaOrRefString: '$B$5',
            });
            functionService.registerExecutors(
                univer.__getInjector().createInstance(ExcelMonth, FUNCTION_NAMES_DATE.MONTH)
            );

            const node = lexer.treeBuilder('=MONTH(D10)') as LexerNode;
            const serialized = JSON.stringify(node.serialize());

            expect(serialized).toContain('MONTH');
            expect(serialized).toContain('D10');
            expect(serialized).not.toContain('$B$5');
        });

        it('resolves a same-name defined name when it is not a function call', () => {
            definedNamesService.registerDefinedName('test', {
                id: 'month-defined-name',
                name: 'month',
                formulaOrRefString: '$B$5',
            });
            functionService.registerExecutors(
                univer.__getInjector().createInstance(ExcelMonth, FUNCTION_NAMES_DATE.MONTH)
            );

            const node = lexer.treeBuilder('=month+1') as LexerNode;
            const serialized = JSON.stringify(node.serialize());

            expect(serialized).toContain('$B$5');
            expect(serialized).not.toContain('#NAME?');
        });

        it('defined name nest struct', () => {
            definedNamesService.registerDefinedName('test', {
                id: 'test1',
                name: 'myName1',
                localSheetId: 'sheet1',
                formulaOrRefString: '$A$10:$C$100',
            });

            definedNamesService.registerDefinedName('test', {
                id: 'test2',
                name: 'myName2',
                formulaOrRefString: '=sheetName1!myName1 + 100',
            });

            definedNamesService.registerDefinedName('test', {
                id: 'test3',
                name: 'myName3',
                formulaOrRefString: '=myName2',
            });

            const node = lexer.treeBuilder('=myName3') as LexerNode;

            expect(node.serialize()).toStrictEqual({
                children: [
                    {
                        children: [
                            {
                                children: [
                                    {
                                        children: [],
                                        ed: 4,
                                        st: 0,
                                        token: '$A$10',
                                    },
                                ],
                                ed: -1,
                                st: -1,
                                token: 'P_1',
                            },
                            {
                                children: [
                                    {
                                        children: [],
                                        ed: -1,
                                        st: -1,
                                        token: '$C$100',
                                    },
                                ],
                                ed: -1,
                                st: -1,
                                token: 'P_1',
                            },
                        ],
                        ed: -1,
                        st: -1,
                        token: ':',
                    },
                    '100',
                    '+',
                ],
                ed: -1,
                st: -1,
                token: 'R_1',
            });
        });
    });
});

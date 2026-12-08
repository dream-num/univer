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

import type { IWorkbookData, Workbook } from '@univerjs/core';
import { AbsoluteRefType, CellValueType, Injector, RANGE_TYPE, Univer, UniverInstanceType } from '@univerjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { IFormulaData } from '../../../basics/common';
import type { DependencyManagerService } from '../../../services/dependency-manager.service';
import type { LexerNode } from '../../analysis/lexer-node';
import type { BaseAstNode } from '../../ast-node/base-ast-node';
import type { FunctionVariantType } from '../../reference-object/base-reference-object';
import { BaseFunction } from '../../../functions/base-function';
import { Today } from '../../../functions/date/today';
import { If } from '../../../functions/logical/if';
import { Column } from '../../../functions/lookup/column';
import { Columns } from '../../../functions/lookup/columns';
import { Index } from '../../../functions/lookup/index/index';
import { Indirect } from '../../../functions/lookup/indirect';
import { Match } from '../../../functions/lookup/match';
import { Offset } from '../../../functions/lookup/offset';
import { Row } from '../../../functions/lookup/row';
import { Rows } from '../../../functions/lookup/rows';
import { Rand } from '../../../functions/math/rand';
import { Sum } from '../../../functions/math/sum';
import { Sumif } from '../../../functions/math/sumif';
import { UniverFormulaEnginePlugin } from '../../../plugin';
import {
    createIndexedFormulaTestBed,
    getWorkbookData,
} from '../../../services/__tests__/create-indexed-formula-test-bed';
import { ICalculateFormulaService } from '../../../services/calculate-formula.service';
import { IFormulaCurrentConfigService } from '../../../services/current-data.service';
import { IDefinedNamesService } from '../../../services/defined-names.service';
import { IDependencyManagerService } from '../../../services/dependency-manager.service';
import { IFeatureCalculationManagerService } from '../../../services/feature-calculation-manager.service';
import { IFunctionService } from '../../../services/function.service';
import { IOtherFormulaManagerService } from '../../../services/other-formula-manager.service';
import { IFormulaRuntimeService } from '../../../services/runtime.service';
import { createCommandTestBed } from '../../analysis/__tests__/create-command-test-bed';
import { Lexer } from '../../analysis/lexer';
import { AstTreeBuilder } from '../../analysis/parser';
import { CalcNodeType } from '../../dependency-engine/types';
import { NumberValueObject } from '../../value-object/primitive-object';
import { FormulaDependencyTree, FormulaDependencyTreeVirtual } from '../dependency-tree';
import { FormulaDependencyGenerator, IFormulaDependencyGenerator } from '../formula-dependency';

class TestFormulaDependencyGenerator extends FormulaDependencyGenerator {
    collectRanges(node: BaseAstNode) {
        return this._getRangeListByNode({ node, refOffsetX: 0, refOffsetY: 0 });
    }
}

describe('Implicit intersection dependencies', () => {
    it.each([
        ['=@SUM(A1:A3)', [0, 2]],
        ['=@IF(A1,INDEX({"Su";"M"},A2),"")', [0, 1]],
        ['=@SUM(@SUM(A1:A3))', [0, 2]],
        ['=@A1:A3', [1, 1]],
        ['=@INDEX(A1:A3,2)', [1, 1]],
    ] as const)('collects scalar inputs but preserves reference intersections: %s', async (formula, expectedRows) => {
        const bed = createCommandTestBed(undefined, [
            [TestFormulaDependencyGenerator],
        ]);
        try {
            const injector = bed.univer.__getInjector();
            bed.get(IFunctionService).registerExecutors(
                injector.createInstance(Sum, 'SUM'),
                injector.createInstance(If, 'IF'),
                injector.createInstance(Index, 'INDEX')
            );
            bed.get(IFormulaCurrentConfigService).load({
                formulaData: { [bed.unitId]: { [bed.sheetId]: { 1: { 5: { f: formula } } } } },
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: true,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
                excludedCell: {},
                allUnitData: { [bed.unitId]: bed.sheetData },
            });
            const sheet = bed.sheetData[bed.sheetId];
            bed.get(IFormulaRuntimeService).setCurrent(1, 5, sheet.rowCount, sheet.columnCount, bed.sheetId, bed.unitId);
            const lexerNode = bed.get(Lexer).treeBuilder(formula) as LexerNode;
            const node = bed.get(AstTreeBuilder).parse(lexerNode) as BaseAstNode;
            const generator = bed.get(TestFormulaDependencyGenerator);
            const ranges = (await generator.collectRanges(node)).map((item) => item.range);
            expect(Math.min(...ranges.map((range) => range.startRow))).toBe(expectedRows[0]);
            expect(Math.max(...ranges.map((range) => range.endRow))).toBe(expectedRows[1]);
            expect(ranges.every((range) => range.startColumn === 0 && range.endColumn === 0)).toBe(true);
        } finally {
            bed.univer.dispose();
        }
    });
});

describe('Cached formulas and their dependents', () => {
    function createBed(data: IWorkbookData, formula: string, value: number) {
        const formulas = { 2: { f: formula }, 3: { f: '=C1*2' } };
        data.sheets.sheet1.cellData = { 0: {
            0: { v: 1, t: CellValueType.NUMBER },
            2: { ...formulas[2], v: value, t: CellValueType.NUMBER },
            3: { ...formulas[3], v: value * 2, t: CellValueType.NUMBER },
        } };
        const { univer, get, unitId, sheetId, sheetData } = createIndexedFormulaTestBed(data);
        const service = get(ICalculateFormulaService);
        const sheetNames = Object.fromEntries(data.sheetOrder.map((id) => [data.sheets[id].name, id]));
        const config = {
            formulaData: { [unitId]: { [sheetId]: { 0: formulas } } },
            allUnitData: { [unitId]: sheetData },
            unitSheetNameMap: { [unitId]: sheetNames },
            unitStylesData: {},
            arrayFormulaCellData: {},
            arrayFormulaRange: {},
            dirtyNameMap: {},
            dirtyDefinedNameMap: {},
            dirtyUnitFeatureMap: {},
            dirtyUnitOtherFormulaMap: {},
        };

        async function edit(source: string, row: number, v: number) {
            const range = { startRow: row, endRow: row, startColumn: 1, endColumn: 1 };
            sheetData[source].cellData.setValue(row, 1, { v });
            let result: unknown;
            const subscription = service.executionCompleteListener$.subscribe(({ unitData }) => {
                const cells = unitData[unitId]?.[sheetId];
                result = [cells?.getValue(0, 2)?.v, cells?.getValue(0, 3)?.v];
            });
            try {
                const dirtyRanges = [{ unitId, sheetId: source, range }];
                await service.execute({ ...config, forceCalculate: false, dirtyRanges });
                return result;
            } finally {
                subscription.unsubscribe();
            }
        }

        const initialize = (forceCalculate: boolean) => service.execute({ ...config, forceCalculate, dirtyRanges: [] });
        return { univer, get, unitId, sheetId, initialize, edit };
    }

    it.each([false, true])('checks the OFFSET executor before inheriting a range (replaced: %s)', async (replaced) => {
        class ReplacementOffset extends Offset {}
        const formula = '=SUM(OFFSET(B1:B3,0,0))';
        const { univer, get, initialize, edit, sheetId } = createBed(getWorkbookData(), formula, 0);
        const parse = vi.spyOn(get(Lexer), 'treeBuilder');
        try {
            const injector = univer.__getInjector();
            get(IFunctionService).registerExecutors(
                injector.createInstance(replaced ? ReplacementOffset : Offset, 'OFFSET'),
                injector.createInstance(Sum, 'SUM')
            );
            await initialize(false);
            expect(parse.mock.calls.some(([text]) => text === formula)).toBe(replaced);
            expect(await edit(sheetId, 2, 7)).toEqual([7, 14]);
        } finally {
            parse.mockRestore();
            univer.dispose();
        }
    });

    it.each([false, true])('tracks every sheet of a 3D whole-column sum (force: %s)', async (forceCalculate) => {
        const data = getWorkbookData();
        for (const [i, name] of ['Jan', 'Middle', 'Dec2025'].entries()) {
            data.sheetOrder.push(name);
            data.sheets[name] = {
                id: name,
                name,
                rowCount: 1000,
                columnCount: 26,
                cellData: { 0: { 1: { v: i + 1 } } },
            };
        }
        const { univer, get, initialize, edit } = createBed(data, '=SUM(Jan:Dec2025!B:B)', 6);
        try {
            get(IFunctionService).registerExecutors(univer.__getInjector().createInstance(Sum, 'SUM'));
            await initialize(forceCalculate);
            expect(await edit('Middle', 0, 10)).toEqual([14, 28]);
            expect(await edit('Jan', 0, 11)).toEqual([24, 48]);
            expect(await edit('Dec2025', 0, 4)).toEqual([25, 50]);
        } finally {
            univer.dispose();
        }
    });

    it.each([false, true])('keeps a volatile name on a deferred INDIRECT (force: %s)', async (forceCalculate) => {
        const bed = createBed(getWorkbookData(), '=INDIRECT("A1")+AsOf', 46374);
        const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-17T12:00:00'));
        try {
            const injector = bed.univer.__getInjector();
            bed.get(IFunctionService).registerExecutors(
                injector.createInstance(Indirect, 'INDIRECT'),
                injector.createInstance(Today, 'TODAY')
            );
            bed.get(IDefinedNamesService).registerDefinedName(bed.unitId, {
                id: 'asof',
                name: 'AsOf',
                formulaOrRefString: '=TODAY()',
            });
            await bed.initialize(forceCalculate);
            clock.mockReturnValue(Date.parse('2026-12-18T12:00:00'));
            expect(await bed.edit(bed.sheetId, 2, 7)).toEqual([46375, 92750]);
        } finally {
            clock.mockRestore();
            bed.univer.dispose();
        }
    });
});

describe('FormulaDependencyGenerator feature formula dependencies', () => {
    it('schedules a feature reading its own output after other feature owners without a cycle', async () => {
        const bed = createIndexedFormulaTestBed();
        try {
            const features = bed.get(IFeatureCalculationManagerService);
            const generator = bed.get(IFormulaDependencyGenerator) as FormulaDependencyGenerator;
            const cell = (column: number) => ({
                unitId: bed.unitId,
                sheetId: bed.sheetId,
                range: { startRow: 0, endRow: 0, startColumn: column, endColumn: column },
            });
            // The consumer also reads the underlying B1 cell, which its own output overlays.
            features.register(bed.unitId, bed.sheetId, 'consumer', {
                unitId: bed.unitId,
                subUnitId: bed.sheetId,
                dependencyRanges: [cell(0), cell(1)],
                getDirtyData: () => ({
                    runtimeCellData: {},
                    dirtyRanges: { [bed.unitId]: { [bed.sheetId]: [cell(1).range] } },
                }),
            });
            features.register(bed.unitId, bed.sheetId, 'upstream', {
                unitId: bed.unitId,
                subUnitId: bed.sheetId,
                dependencyRanges: [cell(3)],
                getDirtyData: () => ({
                    runtimeCellData: {},
                    dirtyRanges: { [bed.unitId]: { [bed.sheetId]: [cell(0).range] } },
                }),
            });
            bed.get(IFormulaCurrentConfigService).load({
                formulaData: { [bed.unitId]: { [bed.sheetId]: { 0: { 2: { f: '=B1' } } } } },
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: true,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
            });
            const { calculationOrderResult, dependencyTree } = await generator.generatePro();
            expect(calculationOrderResult.hasCycle).toBe(false);
            const selected = calculationOrderResult.calculationForest.flatMap(({ plan }) =>
                plan.flatMap((item) => item.type === 'node' ? [item.nodeIndex] : item.nodeIndices)
            ).map((index) => dependencyTree.get(index)!);
            expect(selected.map((tree) => tree.featureId ?? tree.formula)).toEqual(['upstream', 'consumer', '=B1']);
        } finally {
            bed.univer.dispose();
        }
    });

    it('stops scheduling a downstream feature after the upstream output moves away from its inputs', async () => {
        const bed = createIndexedFormulaTestBed();
        try {
            const features = bed.get(IFeatureCalculationManagerService);
            const generator = bed.get(IFormulaDependencyGenerator) as FormulaDependencyGenerator;
            const manager = bed.get(IDependencyManagerService);
            const cell = (column: number) => ({
                unitId: bed.unitId,
                sheetId: bed.sheetId,
                range: { startRow: 0, endRow: 0, startColumn: column, endColumn: column },
            });
            let outputColumn = 1;
            features.register(bed.unitId, bed.sheetId, 'upstream', {
                unitId: bed.unitId,
                subUnitId: bed.sheetId,
                dependencyRanges: [cell(0)],
                getDirtyData: () => ({
                    runtimeCellData: {},
                    dirtyRanges: { [bed.unitId]: { [bed.sheetId]: [cell(outputColumn).range] } },
                }),
            });
            features.register(bed.unitId, bed.sheetId, 'downstream', {
                unitId: bed.unitId,
                subUnitId: bed.sheetId,
                dependencyRanges: [cell(1)],
                getDirtyData: () => ({
                    runtimeCellData: {},
                    dirtyRanges: { [bed.unitId]: { [bed.sheetId]: [cell(4).range] } },
                }),
            });
            const calculation = {
                formulaData: {},
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: false,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
            };
            const config = bed.get(IFormulaCurrentConfigService);
            config.load({ ...calculation, forceCalculate: true });
            await generator.generatePro();
            generator.finishReferenceContext(true);
            manager.clearAllDirty();

            outputColumn = 3;
            config.load({ ...calculation, dirtyRanges: [cell(1), cell(3)] });
            await generator.generatePro();
            generator.finishReferenceContext(true);
            manager.clearAllDirty();

            config.load({ ...calculation, dirtyRanges: [cell(0)] });
            const { calculationOrderResult, dependencyTree } = await generator.generatePro();
            const selected = calculationOrderResult.calculationForest.flatMap(({ plan }) =>
                plan.flatMap((item) => item.type === 'node' ? [item.nodeIndex] : item.nodeIndices)
            ).map((index) => dependencyTree.get(index)!.featureId);
            expect(selected).toEqual(['upstream']);
        } finally {
            bed.univer.dispose();
        }
    });

    it('captures Stage 0 shared formula compression metrics during dependency generation', async () => {
        const formulaData: IFormulaData = {
            'unit-a': {
                'sheet-1': {
                    1: {
                        3: {
                            f: '=B2+C2',
                            si: 'shared-1',
                        },
                    },
                    2: {
                        3: {
                            f: '=B3+C3',
                            si: 'shared-1',
                            y: 1,
                        },
                    },
                },
            },
        };
        const generator = Object.create(FormulaDependencyGenerator.prototype) as {
            _featureFormulaDirtyDependencies: unknown[];
            _forcedRecalculationNodeIndices: Set<number>;
            _calculationTreeCache: Map<number, unknown>;
            _updateRangeFlatten: () => void;
            _currentConfigService: unknown;
            _otherFormulaManagerService: unknown;
            _dependencyManagerService: unknown;
            _generateTreeListPro: () => Promise<void>;
            _markDirtyDependenciesPro: () => Promise<void>;
            _runtimeService: unknown;
            generatePro: FormulaDependencyGenerator['generatePro'];
            getSharedFormulaCompressionMetrics: FormulaDependencyGenerator['getSharedFormulaCompressionMetrics'];
        };

        generator._featureFormulaDirtyDependencies = [];
        generator._forcedRecalculationNodeIndices = new Set();
        generator._calculationTreeCache = new Map();
        generator._updateRangeFlatten = () => undefined;
        generator._currentConfigService = {
            getFormulaData: () => formulaData,
            getClearDependencyTreeCache: () => undefined,
            getUnitData: () => ({}),
        };
        generator._otherFormulaManagerService = {
            getOtherFormulaData: () => ({}),
        };
        generator._dependencyManagerService = {
            getCalculationOrder: () => ({
                hasCycle: false,
                calculationForest: [],
            }),
        };
        generator._generateTreeListPro = async () => undefined;
        generator._markDirtyDependenciesPro = async () => undefined;
        generator._runtimeService = {
            clearArrayObjectCache: () => undefined,
        };

        await generator.generatePro();

        expect(generator.getSharedFormulaCompressionMetrics()).toMatchObject({
            totalFormulaNodes: 2,
            totalSharedFormulaGroups: 1,
            compressibleSharedFormulaGroups: 0,
            expandedSharedFormulaGroups: 1,
            fallbackReasonCounts: {
                'small-group': 1,
            },
        });
    });

    it('returns feature nodes whose dirty ranges intersect formula ranges', () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as {
            _featureFormulaDirtyDependencies: Array<{
                node: {
                    type: CalcNodeType;
                    id: string;
                };
                dirtyRanges: Array<{
                    unitId: string;
                    sheetId: string;
                    range: {
                        startRow: number;
                        endRow: number;
                        startColumn: number;
                        endColumn: number;
                    };
                }>;
            }>;
            _getFeatureFormulaDependencyNodes: (ranges: Array<{
                unitId: string;
                sheetId: string;
                range: {
                    startRow: number;
                    endRow: number;
                    startColumn: number;
                    endColumn: number;
                };
            }>) => Array<{
                type: CalcNodeType;
                id: string;
            }>;
        };

        generator._featureFormulaDirtyDependencies = [
            {
                node: {
                    type: CalcNodeType.FeatureCalculation,
                    id: 'pivot-1',
                },
                dirtyRanges: [
                    {
                        unitId: 'unit-a',
                        sheetId: 'sheet-1',
                        range: {
                            startRow: 1,
                            endRow: 3,
                            startColumn: 1,
                            endColumn: 3,
                        },
                    },
                ],
            },
            {
                node: {
                    type: CalcNodeType.FeatureCalculation,
                    id: 'pivot-2',
                },
                dirtyRanges: [
                    {
                        unitId: 'unit-a',
                        sheetId: 'sheet-2',
                        range: {
                            startRow: 1,
                            endRow: 3,
                            startColumn: 1,
                            endColumn: 3,
                        },
                    },
                ],
            },
        ];

        expect(generator._getFeatureFormulaDependencyNodes([
            {
                unitId: 'unit-a',
                sheetId: 'sheet-1',
                range: {
                    startRow: 3,
                    endRow: 4,
                    startColumn: 3,
                    endColumn: 4,
                },
            },
        ])).toEqual([
            {
                type: CalcNodeType.FeatureCalculation,
                id: 'pivot-1',
            },
        ]);
    });

    it.each([false, true])('marks dirty ranges and their dependents with iteration settings dirty: %s', async (iterationSettingsDirty) => {
        const bed = createIndexedFormulaTestBed();
        const dirtyRange = {
            unitId: bed.unitId,
            sheetId: bed.sheetId,
            range: {
                startRow: 1,
                endRow: 1,
                startColumn: 1,
                endColumn: 1,
            },
        };
        try {
            const config = bed.get(IFormulaCurrentConfigService);
            const generator = bed.get(IFormulaDependencyGenerator) as FormulaDependencyGenerator;
            const manager = bed.get(IDependencyManagerService) as DependencyManagerService;
            const calculation = {
                formulaData: {
                    [bed.unitId]: {
                        [bed.sheetId]: {
                            0: { 2: { f: '=A1' } },
                            1: { 2: { f: '=B2' }, 3: { f: '=C2' } },
                        },
                    },
                },
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: false,
                dirtyRanges: [dirtyRange],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
            };
            config.load({ ...calculation, forceCalculate: true });
            await generator.generatePro();
            manager.clearAllDirty();

            const markRangesChanged = vi.spyOn(manager, 'markRangesChanged');
            try {
                config.load({
                    ...calculation,
                    dirtyIterationUnits: iterationSettingsDirty ? [bed.unitId] : [],
                });
                const { calculationOrderResult, dependencyTree } = await generator.generatePro();
                const selected = calculationOrderResult.calculationForest.flatMap(({ plan }) =>
                    plan.flatMap((item) => item.type === 'node' ? [item.nodeIndex] : item.nodeIndices)
                ).map((index) => dependencyTree.get(index)!.formula);

                expect(markRangesChanged).toHaveBeenCalledExactlyOnceWith([dirtyRange], { includeFormulaCells: true });
                expect(selected).toEqual(['=B2', '=C2']);
            } finally {
                markRangesChanged.mockRestore();
            }
        } finally {
            bed.univer.dispose();
        }
    });

    it.each([
        { forceCalculate: false, edited: false, queried: false },
        { forceCalculate: false, edited: false, queried: true },
        { forceCalculate: true, edited: false, queried: false },
        { forceCalculate: false, edited: true, queried: false },
    ])('keeps cell dependencies for other formulas with %o', async ({ forceCalculate, edited, queried }) => {
        const { univer, get, unitId, sheetId } = createIndexedFormulaTestBed();
        try {
            get(IFunctionService).registerExecutors(univer.__getInjector().createInstance(Indirect, 'INDIRECT'));
            const generator = get(IFormulaDependencyGenerator) as FormulaDependencyGenerator;
            const manager = get(IDependencyManagerService);
            const range = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 };
            get(IOtherFormulaManagerService).register({
                unitId,
                subUnitId: sheetId,
                formulaId: 'rule',
                item: { f: '=C1>1', ranges: [range] },
            });
            get(IFormulaCurrentConfigService).load({
                formulaData: { [unitId]: { [sheetId]: { 0: { 2: { f: '=INDIRECT("A1")*2' } } } } },
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate,
                dirtyRanges: edited ? [{ unitId, sheetId, range }] : [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: { [unitId]: { [sheetId]: { rule: true } } },
            });
            if (queried) {
                await generator.getCellDependencyJson(unitId, sheetId, 0, 2);
                const index = manager.getFormulaDependency(unitId, sheetId, 0, 2)!;
                expect(generator.getCachedCalculationNodeData(index)?.node).toBeDefined();
            }
            const { dependencyTree, calculationOrderResult } = await generator.generatePro();
            const index = manager.getFormulaDependency(unitId, sheetId, 0, 2)!;
            expect(dependencyTree.get(index)?.formula).toBe('=INDIRECT("A1")*2');
            expect(calculationOrderResult.calculationForest).not.toHaveLength(0);
            expect(generator.getCachedCalculationNodeData(index)?.node != null).toBe(forceCalculate || edited);
        } finally {
            univer.dispose();
        }
    });

    it.each(['INDIRECT("A1")', 'OFFSET($B$1,0,-1)'])('tracks %s at each rule coordinate across separate ranges', async (reference) => {
        const { univer, get, unitId, sheetId, sheetData } = createIndexedFormulaTestBed();
        const injector = univer.__getInjector();
        const service = get(ICalculateFormulaService);
        const results: unknown[] = [];
        const subscription = service.executionCompleteListener$.subscribe(({ unitOtherData }) => {
            const values = unitOtherData[unitId]?.[sheetId]?.rule;
            results.push([values?.[0]?.[0]?.[0]?.[0]?.v, values?.[1]?.[1]?.[0]?.[0]?.v, values?.[4]?.[4]?.[0]?.[0]?.v]);
        });
        try {
            get(IFunctionService).registerExecutors(
                injector.createInstance(Row, 'ROW'),
                injector.createInstance(Column, 'COLUMN'),
                injector.createInstance(Indirect, 'INDIRECT'),
                injector.createInstance(Offset, 'OFFSET')
            );
            get(IOtherFormulaManagerService).register({
                unitId,
                subUnitId: sheetId,
                formulaId: 'rule',
                item: {
                    f: `=ROW()*100+COLUMN()+${reference}`,
                    ranges: [
                        { startRow: 4, endRow: 5, startColumn: 2, endColumn: 3 },
                        { startRow: 8, endRow: 8, startColumn: 6, endColumn: 6 },
                    ],
                },
            });
            const config = {
                formulaData: {},
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: false,
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                allUnitData: { [unitId]: sheetData },
                unitSheetNameMap: { [unitId]: { Sheet1: sheetId } },
                unitStylesData: {},
            };
            await service.execute({
                ...config,
                dirtyRanges: [],
                dirtyUnitOtherFormulaMap: { [unitId]: { [sheetId]: { rule: true } } },
            });
            sheetData[sheetId].cellData.setValue(0, 0, { v: 5 });
            await service.execute({
                ...config,
                dirtyRanges: [{ unitId, sheetId, range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 } }],
                dirtyUnitOtherFormulaMap: {},
            });
            expect(results).toEqual([[504, 605, 908], [508, 609, 912]]);
        } finally {
            subscription.unsubscribe();
            univer.dispose();
        }
    });

    it('defers parsing cached INDIRECT on unrelated edits and follows a changed target', async () => {
        const { univer, get, unitId, sheetId, sheetData } = createIndexedFormulaTestBed();
        const service = get(ICalculateFormulaService);
        const cells = sheetData[sheetId].cellData;
        const formula = '=INDIRECT(C1)';
        const parse = vi.spyOn(get(Lexer), 'treeBuilder');
        let result: unknown;
        const subscription = service.executionCompleteListener$.subscribe(({ unitData }) => {
            result = unitData[unitId]?.[sheetId]?.getValue(0, 3)?.v;
        });
        try {
            get(IFunctionService).registerExecutors(univer.__getInjector().createInstance(Indirect, 'INDIRECT'));
            cells.setValue(0, 2, { v: 'A1', t: CellValueType.STRING });
            cells.setValue(0, 3, { f: formula, v: 1, t: CellValueType.NUMBER });
            const config = {
                formulaData: { [unitId]: { [sheetId]: { 0: { 3: { f: formula } } } } },
                allUnitData: { [unitId]: sheetData },
                unitSheetNameMap: { [unitId]: { Sheet1: sheetId } },
                unitStylesData: {},
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: false,
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
            };
            const edit = async (column: number, value: string | number) => {
                result = undefined;
                cells.setValue(0, column, { v: value, t: typeof value === 'string' ? CellValueType.STRING : CellValueType.NUMBER });
                const range = { startRow: 0, endRow: 0, startColumn: column, endColumn: column };
                await service.execute({ ...config, dirtyRanges: [{ unitId, sheetId, range }] });
                return result;
            };

            await service.execute({ ...config, dirtyRanges: [] });
            parse.mockClear();
            expect(await edit(4, 7)).toBeUndefined();
            expect(parse).not.toHaveBeenCalled();
            expect(await edit(0, 12)).toBe(12);
            expect(await edit(2, 'B1')).toBe(2);
            expect(await edit(0, 20)).toBeUndefined();
            expect(await edit(1, 42)).toBe(42);
            expect(await edit(2, 'A1')).toBe(20);
            expect(await edit(0, 34)).toBe(34);
        } finally {
            parse.mockRestore();
            subscription.unsubscribe();
            univer.dispose();
        }
    });

    it.each([false, true])('propagates edits through dynamic references to a rule (volatile precedent: %s)', async (volatile) => {
        const { univer, get, unitId, sheetId, sheetData } = createIndexedFormulaTestBed();
        try {
            const injector = univer.__getInjector();
            get(IFunctionService).registerExecutors(
                injector.createInstance(Indirect, 'INDIRECT'),
                injector.createInstance(Rand, 'RAND')
            );
            const cells = sheetData[sheetId].cellData;
            const source = volatile ? '=A1+0*RAND()' : '=A1';
            const dependent = '=INDIRECT("C1")*2+1';
            cells.setValue(0, 2, { f: source, v: 1 });
            // A volatile precedent forces execution of the dependent even in the rule-only pass.
            cells.setValue(0, 3, { f: dependent, v: volatile ? 99 : 3 });
            const range = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 };
            get(IOtherFormulaManagerService).register({
                unitId,
                subUnitId: sheetId,
                formulaId: 'rule',
                item: { f: '=D1*2', ranges: [range] },
            });
            const service = get(ICalculateFormulaService);
            const results: unknown[] = [];
            const subscription = service.executionCompleteListener$.subscribe(({ unitOtherData }) => {
                results.push(unitOtherData[unitId]?.[sheetId]?.rule?.[0]?.[0]?.[0]?.[0]?.v);
            });
            const config = {
                formulaData: { [unitId]: { [sheetId]: { 0: { 2: { f: source }, 3: { f: dependent } } } } },
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: false,
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                allUnitData: { [unitId]: sheetData },
                unitSheetNameMap: { [unitId]: { Sheet1: sheetId } },
                unitStylesData: {},
            };
            try {
                await service.execute({
                    ...config,
                    dirtyRanges: [],
                    dirtyUnitOtherFormulaMap: { [unitId]: { [sheetId]: { rule: true } } },
                });
                cells.setValue(0, 0, { v: 5 });
                await service.execute({
                    ...config,
                    dirtyRanges: [{ unitId, sheetId, range }],
                    dirtyUnitOtherFormulaMap: {},
                });
                expect(results).toEqual([6, 22]);
            } finally {
                subscription.unsubscribe();
            }
        } finally {
            univer.dispose();
        }
    });

    it('rebuilds cached other-formula precedents when a source sheet becomes resolvable', async () => {
        const univer = new Univer();
        univer.registerPlugin(UniverFormulaEnginePlugin);
        univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
            id: 'source',
            sheetOrder: ['data', 'cash'],
            sheets: { data: { id: 'data', name: 'Data', rowCount: 20, columnCount: 20 }, cash: { id: 'cash', name: 'Cash', rowCount: 20, columnCount: 20 } },
        });
        try {
            const injector = univer.__getInjector();
            injector.get(IOtherFormulaManagerService).register({
                unitId: 'source',
                subUnitId: 'data',
                formulaId: 'amount',
                item: { f: '=Cash!C1', ranges: [{ startRow: 0, endRow: 1, startColumn: 0, endColumn: 0 }] },
            });
            const config = injector.get(IFormulaCurrentConfigService);
            const generator = injector.get(IFormulaDependencyGenerator) as FormulaDependencyGenerator;
            const calculation = {
                formulaData: { source: { cash: { 0: { 2: { f: '=A1*B1' } }, 1: { 2: { f: '=C1*2' } } } } },
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: false,
                dirtyRanges: [{ unitId: 'source', sheetId: 'cash', range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 } }],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
                excludedCell: {},
            };
            config.load({ ...calculation, forceCalculate: true });
            config.registerSheetNameMap({ source: { Data: 'data' } });
            const initial = await generator.generatePro();
            (injector.get(IDependencyManagerService) as DependencyManagerService).clearCalculatedDirty(
                initial.calculationOrderResult.calculationForest.flatMap(({ plan }) =>
                    plan.flatMap((item) => item.type === 'node' ? [item.nodeIndex] : item.nodeIndices)
                )
            );

            // Loading/recovering a referenced sheet does not change the host formula ID.
            config.load(calculation);
            const { calculationOrderResult, dependencyTree } = await generator.generatePro();
            const selected = calculationOrderResult.calculationForest.flatMap(({ plan }) =>
                plan.flatMap((item) => item.type === 'node' ? [item.nodeIndex] : item.nodeIndices)
            ).map((index) => {
                const tree = dependencyTree.get(index)!;
                return tree.formulaId ? `${tree.formulaId}:${tree.refOffsetY || 0}` : tree.formula;
            });
            expect(selected).toHaveLength(4);
            expect(selected).toContain('amount:0');
            expect(selected).toContain('amount:1');
            expect(selected.indexOf('=A1*B1')).toBeLessThan(selected.indexOf('amount:0'));
            expect(selected.indexOf('=C1*2')).toBeLessThan(selected.indexOf('amount:1'));
        } finally {
            univer.dispose();
        }
    });

    it.each([
        { formula: '=SUM(Data!A:A)', axis: 'row', row: 7, column: 0 },
        { formula: '=SUM(Data!1:1)', axis: 'column', row: 0, column: 13 },
        { formula: '=SUM(Data!$1:$1)', axis: 'column', row: 0, column: 13 },
    ])('rebinds resized references without resetting or replacing stable formula nodes: $formula', async ({ formula, axis, row, column }) => {
        const univer = new Univer();
        univer.registerPlugin(UniverFormulaEnginePlugin);
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'resize',
            sheetOrder: ['main', 'data'],
            sheets: {
                main: { id: 'main', name: 'Main', rowCount: 10, columnCount: 10 },
                data: { id: 'data', name: 'Data', rowCount: 4, columnCount: 10 },
            },
        });
        try {
            const injector = univer.__getInjector();
            const config = injector.get(IFormulaCurrentConfigService);
            const generator = injector.get(IFormulaDependencyGenerator) as FormulaDependencyGenerator;
            const manager = injector.get(IDependencyManagerService) as DependencyManagerService;
            const calculation = {
                formulaData: { resize: { main: { 0: { 0: { f: formula } } } } },
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: true,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
            };
            config.load(calculation);
            const initial = await generator.generatePro();
            const indices = initial.calculationOrderResult.calculationForest.flatMap(({ plan }) =>
                plan.flatMap((item) => item.type === 'node' ? [item.nodeIndex] : item.nodeIndices)
            );
            manager.clearCalculatedDirty(indices);
            const node = manager.getFormulaDependency('resize', 'main', 0, 0);
            config.load({ ...calculation, forceCalculate: false, dirtyRanges: [{
                unitId: 'resize',
                sheetId: 'data',
                range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            }] });
            const edit = await generator.generatePro();
            const edited = edit.calculationOrderResult.calculationForest.flatMap(({ plan }) =>
                plan.flatMap((item) => item.type === 'node' ? [item.nodeIndex] : item.nodeIndices)
            );
            expect(edited).toContain(node);
            manager.clearCalculatedDirty(edited);
            const reset = vi.spyOn(manager, 'reset');
            if (axis === 'row') {
                workbook.getSheetBySheetId('data')!.setRowCount(8);
            } else {
                workbook.getSheetBySheetId('data')!.setColumnCount(14);
            }
            config.load({ ...calculation, forceCalculate: false, dirtyRanges: [{
                unitId: 'resize',
                sheetId: 'data',
                range: { startRow: row, endRow: row, startColumn: column, endColumn: column },
            }] });
            const updated = await generator.generatePro();
            expect(reset).not.toHaveBeenCalled();
            expect(manager.getFormulaDependency('resize', 'main', 0, 0)).toBe(node);
            expect(updated.calculationOrderResult.calculationForest.flatMap(({ plan }) =>
                plan.flatMap((item) => item.type === 'node' ? [item.nodeIndex] : item.nodeIndices)
            )).toContain(node);
        } finally {
            univer.dispose();
        }
    });

    it('recalculates changed 3D references without expanding unrelated shared formulas', async () => {
        const univer = new Univer();
        univer.registerPlugin(UniverFormulaEnginePlugin);
        const rows = Object.fromEntries(Array.from({ length: 128 }, (_, row) => [row, {
            8: row === 0 ? { f: '=A1*2', si: 'shared' } : { f: '', si: 'shared', y: row },
            ...(row < 2 ? { 5: { f: row === 0 ? '=SUM(Start:End!A1)' : '=F1*2' } } : {}),
        }]));
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'context',
            sheetOrder: ['main', 'start', 'end', 'middle'],
            sheets: {
                main: { id: 'main', name: 'Main', rowCount: 200, columnCount: 10 },
                start: { id: 'start', name: 'Start', rowCount: 10, columnCount: 10 },
                end: { id: 'end', name: 'End', rowCount: 10, columnCount: 10 },
                middle: { id: 'middle', name: 'Middle', rowCount: 10, columnCount: 10 },
            },
        });
        try {
            const injector = univer.__getInjector();
            const config = injector.get(IFormulaCurrentConfigService);
            const generator = injector.get(IFormulaDependencyGenerator) as FormulaDependencyGenerator;
            const manager = injector.get(IDependencyManagerService) as DependencyManagerService;
            const calculation = { formulaData: { context: { main: rows } }, arrayFormulaCellData: {}, arrayFormulaRange: {}, forceCalculate: true, dirtyRanges: [], dirtyNameMap: {}, dirtyDefinedNameMap: {}, dirtyUnitFeatureMap: {}, dirtyUnitOtherFormulaMap: {} };
            config.load(calculation);
            const initial = await generator.generatePro();
            manager.clearCalculatedDirty(initial.calculationOrderResult.calculationForest.flatMap(({ plan }) =>
                plan.flatMap((item) => item.type === 'node' ? [item.nodeIndex] : item.nodeIndices)
            ));
            expect(generator.getSharedFormulaCompressionMetrics().compressedSharedFormulaGroups).toBe(1);
            workbook.getConfig().sheetOrder = ['main', 'start', 'middle', 'end'];
            config.load({ ...calculation, forceCalculate: false, dirtyReferenceUnits: ['context'] });
            const updated = await generator.generatePro();
            const indices = updated.calculationOrderResult.calculationForest.flatMap(({ plan }) =>
                plan.flatMap((item) => item.type === 'node' ? [item.nodeIndex] : item.nodeIndices)
            );
            expect(indices.map((index) => updated.dependencyTree.get(index)!.formula).sort()).toEqual(['=F1*2', '=SUM(Start:End!A1)']);
            expect(generator.getSharedFormulaCompressionMetrics().compressedSharedFormulaGroups).toBe(1);
        } finally { univer.dispose(); }
    });

    it('registers new formulas without marking them dirty', async () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as any;
        let registered = false;

        generator._dependencyManagerService = {
            getFormulaDependency: () => undefined,
            addFormulaDependency: () => {
                registered = true;
                return 7;
            },
            markIndicesChanged: () => {
                throw new Error('registering formulas should not mark nodes dirty');
            },
        };
        generator._currentConfigService = {
            isForceCalculate: () => false,
            getDirtyRanges: () => [
                {
                    unitId: 'unit-a',
                    sheetId: 'sheet-1',
                    range: {
                        startRow: 1,
                        endRow: 1,
                        startColumn: 1,
                        endColumn: 1,
                    },
                },
            ],
            getDirtyUnitFeatureMap: () => ({}),
            getDirtyUnitOtherFormulaMap: () => ({}),
            getDirtyNameMap: () => ({}),
            getDirtyDefinedNameMap: () => ({}),
        };
        generator._createFDtree = () => ({
            unitId: 'unit-a',
            subUnitId: 'sheet-1',
            formula: '=A1',
            row: 0,
            column: 0,
            rowCount: 10,
            columnCount: 10,
            rangeList: [],
        });
        generator._initialAstNodeAndRanges = async (tree: FormulaDependencyTree) => {
            tree.rangeList = [
                {
                    unitId: 'unit-a',
                    sheetId: 'sheet-1',
                    range: {
                        startRow: 0,
                        endRow: 0,
                        startColumn: 0,
                        endColumn: 0,
                    },
                },
            ];
        };
        generator._getFeatureFormulaDependencyNodes = () => [];
        generator._cacheCalculationTree = () => undefined;
        generator._syncForcedRecalculationNodeIndex = () => undefined;
        generator._releaseDependencyTree = () => undefined;

        await generator._registerFormulasPro(
            ['unit-a'],
            {
                'unit-a': {
                    'sheet-1': {
                        0: {
                            0: {
                                f: '=A1',
                                si: 'shared-1',
                            },
                        },
                    },
                },
            },
            {}
        );

        expect(registered).toBe(true);
    });

    it('preserves dynamic metadata without rebuilding the AST on an unrelated edit', async () => {
        const { univer, get, unitId, sheetId } = createIndexedFormulaTestBed();
        try {
            get(IFunctionService).registerExecutors(univer.__getInjector().createInstance(Indirect, 'INDIRECT'));
            const generator = get(IFormulaDependencyGenerator) as FormulaDependencyGenerator;
            const manager = get(IDependencyManagerService);
            const config = get(IFormulaCurrentConfigService);
            const calculation = {
                formulaData: { [unitId]: { [sheetId]: { 0: { 2: { f: '=A1' }, 3: { f: '=INDIRECT("A1")' } } } } },
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
            };
            config.load({ ...calculation, forceCalculate: true, dirtyRanges: [] });
            await generator.generatePro();
            // Match the calculation service's cleanup between runs.
            generator.clearCachedCalculationNodeData();
            generator.clearCachedCalculationTree();
            manager.clearAllDirty();

            const range = { startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 };
            config.load({ ...calculation, forceCalculate: false, dirtyRanges: [{ unitId, sheetId, range }] });
            const { dependencyTree } = await generator.generatePro();
            const direct = manager.getFormulaDependency(unitId, sheetId, 0, 2)!;
            const dynamic = manager.getFormulaDependency(unitId, sheetId, 0, 3)!;
            expect(dependencyTree.get(direct)?.hasDynamicDeps).toBe(false);
            expect(dependencyTree.get(dynamic)?.hasDynamicDeps).toBe(true);
            expect(generator.getCachedCalculationNodeData(direct)?.node).toBeUndefined();
            expect(generator.getCachedCalculationNodeData(dynamic)?.node).toBeUndefined();
        } finally {
            univer.dispose();
        }
    });

    it('stores only lightweight calculation records instead of dependency tree instances', () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as any;
        const tree = new FormulaDependencyTree(1);

        generator._calculationTreeCache = new Map();
        generator._calculationNodeDataCache = new Map();

        tree.unitId = 'unit-a';
        tree.subUnitId = 'sheet-1';
        tree.formula = '=A1';
        tree.row = 2;
        tree.column = 3;
        tree.rowCount = 100;
        tree.columnCount = 20;
        tree.rangeList = [
            {
                unitId: 'unit-a',
                sheetId: 'sheet-1',
                range: {
                    startRow: 0,
                    endRow: 0,
                    startColumn: 0,
                    endColumn: 0,
                },
            },
        ];

        generator._cacheCalculationTree(7, tree);

        const cached = generator._calculationTreeCache.get(7);

        expect(cached).toMatchObject({
            unitId: 'unit-a',
            subUnitId: 'sheet-1',
            formula: '=A1',
            row: 2,
            column: 3,
            rowCount: 100,
            columnCount: 20,
            refOffsetX: 0,
            refOffsetY: 0,
        });
        expect(cached).not.toBe(tree);
        expect(cached).not.toBeInstanceOf(FormulaDependencyTree);
        expect('rangeList' in cached).toBe(false);
        expect('node' in cached).toBe(false);
    });

    it('reuses range lists for address-function calculation records', () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as any;
        const tree = new FormulaDependencyTree(1);

        generator._calculationTreeCache = new Map();
        generator._calculationNodeDataCache = new Map();

        tree.unitId = 'unit-a';
        tree.subUnitId = 'sheet-1';
        tree.formula = '=INDIRECT(A1)';
        tree.addressFunctionNodes = [{}] as any;
        tree.rangeList = [
            {
                unitId: 'unit-a',
                sheetId: 'sheet-1',
                range: {
                    startRow: 0,
                    endRow: 0,
                    startColumn: 0,
                    endColumn: 0,
                },
            },
        ];

        generator._cacheCalculationTree(7, tree);

        expect(generator._calculationTreeCache.get(7).rangeList).toBe(tree.rangeList);
    });

    it('falls back to ast dependency extraction for INDIRECT formulas', async () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as any;
        const tree = new FormulaDependencyTree(1);
        let astFallbackCount = 0;

        tree.unitId = 'unit-a';
        tree.subUnitId = 'sheet-1';
        tree.formula = '=SUM(INDIRECT(A1))';
        tree.rowCount = 20;
        tree.columnCount = 10;
        generator._currentConfigService = {
            getSheetNameMap: () => ({}),
            getSheetRowColumnCount: () => undefined,
        };
        generator._initialAstNodeAndRanges = async () => {
            astFallbackCount++;
        };

        await generator._initialDependencyRanges(tree);

        expect(astFallbackCount).toBe(1);
        expect(tree.rangeList).toEqual([]);
    });

    it('resolves bare Unicode sheet references like quoted ones without consuming defined names', async () => {
        const { univer, get, unitId, sheetId, sheetData } = createIndexedFormulaTestBed();
        try {
            const generator = get(IFormulaDependencyGenerator) as FormulaDependencyGenerator;
            const manager = get(IDependencyManagerService);
            const formula = '=SUM(明细2!$A$1:$A$3)+SUM(明细2!$B:$B)';
            const injector = univer.__getInjector();
            get(IFunctionService).registerExecutors(
                injector.createInstance(Sum, 'SUM'),
                injector.createInstance(Sumif, 'SUMIF'),
                injector.createInstance(Offset, 'OFFSET')
            );
            get(IFormulaCurrentConfigService).load({
                formulaData: { [unitId]: { [sheetId]: { 0: {
                    2: { f: formula },
                    3: { f: formula.replaceAll('明细2', '\'明细2\'') },
                    4: { f: '=明细2!A1+税率' },
                    5: { f: '=明细2!A1+"明细2!B1"' },
                    6: { f: '=SUMIF(明细2!A1:A3,1,明细2!B1)' },
                    7: { f: '=OFFSET(明细2!A1,1,0)' },
                    8: { f: '=@明细2!A1:A3' },
                } } } },
                allUnitData: { [unitId]: { ...sheetData, source: sheetData[sheetId] } },
                unitSheetNameMap: { [unitId]: { Sheet1: sheetId, 明细2: 'source' } },
                unitStylesData: {},
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: true,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
            });
            const { dependencyTree } = await generator.generatePro(false, false, true);
            const index = (column: number) => manager.getFormulaDependency(unitId, sheetId, 0, column)!;
            const ranges = dependencyTree.get(index(2))?.rangeList;
            expect(ranges).toHaveLength(2);
            expect(ranges?.every((item) => item.sheetId === 'source')).toBe(true);
            expect(ranges).toEqual(dependencyTree.get(index(3))?.rangeList);
            expect(generator.getCachedCalculationNodeData(index(2))).toBeUndefined();
            expect(generator.getCachedCalculationNodeData(index(4))?.node).toBeDefined();
            expect(dependencyTree.get(index(5))?.rangeList).toHaveLength(1);
            expect(dependencyTree.get(index(6))?.hasDynamicDeps).toBe(true);
            expect(dependencyTree.get(index(7))?.hasDynamicDeps).toBe(true);
            expect(generator.getCachedCalculationNodeData(index(8))?.node).toBeDefined();
        } finally {
            univer.dispose();
        }
    });

    it.each([
        ['销售Q1', '=SUM(销售Q1!B:B)'],
        ['销售Q1', '=SUM(\'销售Q1\'!$B:$B)'],
        ['Q1"R1', '=SUM(\'Q1"R1\'!B:B)'],
        ['2025', '=SUM(2025!B:B)'],
        ['2025', '=SUM(\'2025\'!B:B)'],
        ['O\'Brien Q1', '=SUM(\'O\'\'Brien Q1\'!B:B)'],
        ['Q1', '=SUM(\'Q1\'!B:B)+("Q1!B:B"="not a reference")'],
    ])('keeps the source of %s intact during cached initialization and edits for %s', async (name, formula) => {
        const data = getWorkbookData();
        const main = data.sheets.sheet1;
        main.columnCount = 20;
        // Q1 depends on R1. Reading Q1 from a sheet name would create a false cycle.
        const formulas = { 16: { f: '=R1*2' }, 17: { f: formula }, 18: { f: '=R1+1' } };
        main.cellData = { 0: {
            16: { ...formulas[16], v: 84, t: CellValueType.NUMBER },
            17: { ...formulas[17], v: 42, t: CellValueType.NUMBER },
            18: { ...formulas[18], v: 43, t: CellValueType.NUMBER },
        } };
        data.sheets.source = { id: 'source', name, rowCount: 20, columnCount: 10, cellData: { 0: { 1: { v: 42 } } } };
        data.sheetOrder.push('source');
        const { univer, get, unitId, sheetId, sheetData } = createIndexedFormulaTestBed(data);
        const service = get(ICalculateFormulaService);
        const parse = vi.spyOn(get(Lexer), 'treeBuilder');
        const results: unknown[] = [];
        const subscription = service.executionCompleteListener$.subscribe(({ unitData, circularReferences }) => {
            const cells = unitData[unitId]?.[sheetId];
            results.push([circularReferences?.length ?? 0, cells?.getValue(0, 16)?.v, cells?.getValue(0, 17)?.v, cells?.getValue(0, 18)?.v]);
        });
        try {
            get(IFunctionService).registerExecutors(univer.__getInjector().createInstance(Sum, 'SUM'));
            const config = {
                formulaData: { [unitId]: { [sheetId]: { 0: formulas } } },
                allUnitData: { [unitId]: sheetData },
                unitSheetNameMap: { [unitId]: { Sheet1: sheetId, [name]: 'source' } },
                unitStylesData: {},
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: false,
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
            };
            await service.execute({ ...config, dirtyRanges: [] });
            expect(parse.mock.calls.some(([text]) => text === formula)).toBe(false);
            sheetData.source.cellData.setValue(0, 1, { v: 85 });
            await service.execute({
                ...config,
                dirtyRanges: [{ unitId, sheetId: 'source', range: { startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 } }],
            });
            expect(results.at(-1)).toEqual([0, 170, 85, 86]);
            sheetData.source.cellData.setValue(0, 1, { v: 42 });
            await service.execute({ ...config, forceCalculate: true, dirtyRanges: [] });
            expect(results.at(-1)).toEqual([0, 84, 42, 43]);
        } finally {
            parse.mockRestore();
            subscription.unsubscribe();
            univer.dispose();
        }
    });

    it('preserves reference movement metadata in static dependency ranges', async () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as {
            _currentConfigService: unknown;
            _convertSharedFormulaPatterns: (tree: FormulaDependencyTree) => unknown;
            _initialAstNodeAndRanges: () => Promise<void>;
            _initialDependencyRanges: (tree: FormulaDependencyTree) => Promise<void>;
        };
        const tree = new FormulaDependencyTree(1);

        tree.unitId = 'unit-a';
        tree.subUnitId = 'sheet-1';
        tree.formula = '=A2+$A$2+B$1+SUM(C:C)+SUM($D:$D)';
        tree.rowCount = 20;
        tree.columnCount = 10;
        generator._currentConfigService = {
            getSheetNameMap: () => ({}),
            getSheetRowColumnCount: () => undefined,
        };
        generator._initialAstNodeAndRanges = async () => {
            throw new Error('Expected the static dependency path');
        };

        await generator._initialDependencyRanges(tree);

        expect(tree.rangeList).toHaveLength(5);
        expect(tree.rangeList.map(({ range }) => range)).toEqual(expect.arrayContaining([
            {
                startRow: 1,
                endRow: 1,
                startColumn: 0,
                endColumn: 0,
                startAbsoluteRefType: AbsoluteRefType.NONE,
                endAbsoluteRefType: AbsoluteRefType.NONE,
            },
            {
                startRow: 1,
                endRow: 1,
                startColumn: 0,
                endColumn: 0,
                startAbsoluteRefType: AbsoluteRefType.ALL,
                endAbsoluteRefType: AbsoluteRefType.ALL,
            },
            {
                startRow: 0,
                endRow: 0,
                startColumn: 1,
                endColumn: 1,
                startAbsoluteRefType: AbsoluteRefType.ROW,
                endAbsoluteRefType: AbsoluteRefType.ROW,
            },
            {
                startRow: 0,
                endRow: 19,
                startColumn: 2,
                endColumn: 2,
                startAbsoluteRefType: AbsoluteRefType.NONE,
                endAbsoluteRefType: AbsoluteRefType.NONE,
                rangeType: RANGE_TYPE.COLUMN,
            },
            {
                startRow: 0,
                endRow: 19,
                startColumn: 3,
                endColumn: 3,
                startAbsoluteRefType: AbsoluteRefType.COLUMN,
                endAbsoluteRefType: AbsoluteRefType.COLUMN,
                rangeType: RANGE_TYPE.COLUMN,
            },
        ]));

        const virtual = new FormulaDependencyTreeVirtual();
        virtual.refTree = tree;
        virtual.refOffsetX = 2;
        virtual.refOffsetY = 3;

        expect(virtual.rangeList.map(({ range }) => range)).toEqual(expect.arrayContaining([
            expect.objectContaining({ startRow: 4, endRow: 4, startColumn: 2, endColumn: 2 }),
            expect.objectContaining({ startRow: 1, endRow: 1, startColumn: 0, endColumn: 0 }),
            expect.objectContaining({ startRow: 0, endRow: 0, startColumn: 3, endColumn: 3 }),
            expect.objectContaining({ startRow: 0, endRow: 19, startColumn: 4, endColumn: 4 }),
            expect.objectContaining({ startRow: 0, endRow: 19, startColumn: 3, endColumn: 3 }),
        ]));
        expect(generator._convertSharedFormulaPatterns(tree)).toBeUndefined();
    });

    describe.each([true, false])('with forceCalculate=%s', (forceCalculate) => {
        it.each([
            { f: '=SUM(OFFSET(2025!B1:B2,0,0))', row: 1, column: 1, before: 4, after: 11 },
            { f: '=SUM(OFFSET(Data!B1,0,0,"2",1))', row: 1, column: 1, before: 4, after: 11 },
            { f: '=SUM(OFFSET(Data!B1,0,0,1,"2"))', row: 0, column: 2, before: 4, after: 11 },
            { f: '=SUM(OFFSET(Data!B1:B2,0,0,,1))', row: 1, column: 1, before: 4, after: 11 },
            { f: '=SUM(OFFSET(2025!B1:C1,0,0,1))', row: 0, column: 2, before: 4, after: 11 },
            { f: '=SUM(OFFSET(2025!B1:C2,0,0))', row: 1, column: 2, before: 7, after: 17 },
            { f: '=SUM(OFFSET(2025!B1,0,0,ROW(1:1)+1,1))', row: 1, column: 1, before: 4, after: 11 },
            { f: '=SUM(OFFSET(2025!B1,0,0))', row: 1, column: 1, before: 3, after: 10, replaceOffset: true },
            { f: '=SUM(OFFSET(Data!B1,0,0,,1))', row: 1, column: 1, before: 3, after: 10, replaceOffset: true },
            { f: '=SUM(OFFSET(Data!B1,0,0,ROW(1:1),))', row: 1, column: 1, before: 4, after: 11, replaceRow: true },
            { f: '=SUM(OFFSET(Data!B1,0,0,,ROW(1:1)))', row: 0, column: 2, before: 4, after: 11, replaceRow: true },
            { f: '=SUM(OFFSET(2025!B1,0,0,ROW(1:1),1))', row: 1, column: 1, before: 4, after: 11, replaceRow: true },
            { f: '=SUM(OFFSET(2025!B1,0,0,1,ROW(1:1)))', row: 0, column: 2, before: 4, after: 11, replaceRow: true },
            { f: '=SUM(OFFSET(2025!B1,0,0,ROW(1:1)*2,1))', row: 2, column: 1, before: 4, after: 14, operator: 'MULTIPLY' },
            { f: '=SUM(OFFSET(2025!B1,0,0,1,ROW(1:1)+1))', row: 0, column: 3, before: 4, after: 14, operator: 'PLUS' },
            { f: '=SUM(OFFSET(Data!B1,0,0,,ROW(1:1)*2))', row: 0, column: 3, before: 4, after: 14, operator: 'MULTIPLY' },
            { f: '=SUM(OFFSET(2025!B2,MATCH(2,2025!A1:A2,0)-1,0))', row: 2, column: 1, before: 0, after: 10 },
            { f: '=SUM(OFFSET(2025!B1,2*MATCH(2,2025!A1:A2,0)-1,0))', row: 3, column: 1, before: 0, after: 10 },
            { f: '=Straße!$A$1+ROWS($C$2:C2)', row: 0, column: 0, before: 2, after: 11 },
            { f: '=ROWS($C$2:C2)+Straße!$A$1', row: 0, column: 0, before: 2, after: 11 },
            { f: "='Straße'!$A$1+COLUMNS(B2:C2)", row: 0, column: 0, before: 3, after: 12 },
            { f: '=Straße!$A$1+ROW(C2)', row: 0, column: 0, before: 3, after: 12 },
            { f: '=SUM(COLUMN(C2))+Straße!$A$1', row: 0, column: 0, before: 4, after: 13 },
        ])('updates $f and its dependent after a source edit', async ({
            f,
            row,
            column,
            before,
            after,
            replaceRow,
            replaceOffset,
            operator,
        }) => {
            const sourceName = f.includes('Data!') ? 'Data' : f.includes('2025') ? '2025' : 'Straße';
            const book = getWorkbookData();
            book.sheets.source = { id: 'source', name: sourceName, rowCount: 20, columnCount: 10, cellData: {} };
            book.sheetOrder.push('source');
            const { univer, get, unitId, sheetId, sheetData } = createIndexedFormulaTestBed(book);
            const injector = univer.__getInjector();
            get(IFunctionService).registerExecutors(
                injector.createInstance(Sum, 'SUM'),
                injector.createInstance(Offset, 'OFFSET'),
                injector.createInstance(Match, 'MATCH'),
                injector.createInstance(Row, 'ROW'),
                injector.createInstance(Column, 'COLUMN'),
                injector.createInstance(Rows, 'ROWS'),
                injector.createInstance(Columns, 'COLUMNS')
            );
            if (replaceOffset) {
                class ShiftedOffset extends Offset {
                    override calculate(reference: FunctionVariantType) {
                        return super.calculate(reference, NumberValueObject.create(1), NumberValueObject.create(0));
                    }
                }
                get(IFunctionService).registerFunctionFactories({
                    name: 'OFFSET',
                    create: (accessor) => accessor.get(Injector).createInstance(ShiftedOffset, 'OFFSET'),
                });
            }
            if (replaceRow || operator) {
                const name = operator ?? 'ROW';
                class FixedDimension extends BaseFunction {
                    override calculate() {
                        return NumberValueObject.create(operator ? 3 : 2);
                    }
                }
                get(IFunctionService).registerFunctionFactories({
                    name,
                    create: (accessor) => accessor.get(Injector).createInstance(FixedDimension, name),
                });
            }
            const source = sheetData.source.cellData;
            source.setValue(0, 0, { v: 1 });
            source.setValue(1, 0, { v: 2 });
            source.setValue(0, 1, { v: 1 });
            source.setValue(1, 1, { v: 3 });
            source.setValue(0, 2, { v: 3 });
            sheetData[sheetId].cellData.setValue(1, 2, { f, v: before });
            const dependent = { f: operator ? '=C2/0.5' : '=C2*2' };
            sheetData[sheetId].cellData.setValue(1, 3, { ...dependent, v: before * 2 });
            const config = {
                formulaData: { [unitId]: { [sheetId]: { 1: { 2: { f }, 3: dependent } } } },
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: false,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
                allUnitData: { [unitId]: sheetData },
                unitSheetNameMap: { [unitId]: { Sheet1: sheetId, [sourceName]: 'source' } },
                unitStylesData: {},
            };
            const range = { startRow: row, endRow: row, startColumn: column, endColumn: column };
            get(IOtherFormulaManagerService).register({
                unitId,
                subUnitId: sheetId,
                formulaId: 'check',
                item: { f: '=1', ranges: [range] },
            });
            const service = get(ICalculateFormulaService);
            const results: unknown[] = [];
            const subscription = service.executionCompleteListener$.subscribe(({ unitData }) => {
                const data = unitData[unitId]?.[sheetId];
                results.push([data?.getValue(1, 2)?.v, data?.getValue(1, 3)?.v]);
            });
            try {
                await service.execute({ ...config, forceCalculate, dirtyUnitOtherFormulaMap: { [unitId]: { [sheetId]: { check: true } } } });
                source.setValue(row, column, { v: 10 });
                await service.execute({ ...config, dirtyRanges: [{ unitId, sheetId: 'source', range }] });
                if (forceCalculate) {
                    expect(results[0]).toEqual([before, before * 2]);
                }
                expect(results[1]).toEqual([after, after * 2]);
            } finally {
                subscription.unsubscribe();
                univer.dispose();
            }
        });
    });

    it.each([
        { sheet: 'Sheet1', replaced: false, dynamic: false },
        { sheet: 'Sheet1', replaced: true, dynamic: true },
        { sheet: '2025', replaced: false, dynamic: true },
    ])('registers an aligned OFFSET table on $sheet with replaced MATCH=$replaced', async ({ sheet, replaced, dynamic }) => {
        const { univer, get, unitId, sheetId, sheetData } = createIndexedFormulaTestBed();
        const parse = vi.spyOn(get(Lexer), 'treeBuilder');
        try {
            const injector = univer.__getInjector();
            get(IFunctionService).registerExecutors(
                replaced ? injector.createInstance(Row, 'MATCH') : injector.createInstance(Match, 'MATCH'),
                injector.createInstance(Offset, 'OFFSET'),
                injector.createInstance(Row, 'ROW'),
                injector.createInstance(Sum, 'SUM')
            );
            const f = `=SUM(OFFSET(${sheet}!$A$1,MATCH($D3,${sheet}!$A$1:$A$10,0)-1,2,1,ROW($1:$2)))`;
            sheetData[sheetId].cellData.setValue(0, 5, { f, v: 10 });
            get(IFormulaCurrentConfigService).load({
                formulaData: { [unitId]: { [sheetId]: { 0: { 5: { f } } } } },
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: true,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
                allUnitData: { [unitId]: sheetData },
                unitSheetNameMap: { [unitId]: { [sheet]: sheetId } },
                unitStylesData: {},
            });
            const generator = get(IFormulaDependencyGenerator) as FormulaDependencyGenerator;
            const { dependencyTree } = await generator.generatePro(false, false, true);
            const index = get(IDependencyManagerService).getFormulaDependency(unitId, sheetId, 0, 5)!;
            expect(generator.hasDynamicDepsByIndex(index)).toBe(dynamic);
            if (dynamic) {
                return;
            }
            expect(parse.mock.calls.some(([text]) => text === f)).toBe(false);
            expect(dependencyTree.get(index)?.rangeList?.map(({ range }) => range)).toEqual(expect.arrayContaining([
                expect.objectContaining({ startRow: 0, endRow: 9, startColumn: 2, endColumn: 3 }),
                expect.objectContaining({ startRow: 0, endRow: 9, startColumn: 0, endColumn: 0 }),
                expect.objectContaining({ startRow: 2, endRow: 2, startColumn: 3, endColumn: 3 }),
            ]));
            expect(dependencyTree.get(index)?.rangeList).toHaveLength(3);
        } finally {
            parse.mockRestore();
            univer.dispose();
        }
    });

    it('offsets range lists for compressed virtual tree model records', () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as any;
        const tree = new FormulaDependencyTree(1);

        generator._calculationTreeCache = new Map();
        generator._calculationNodeDataCache = new Map();
        generator._cacheDependencyTreeModelRangeList = true;

        tree.unitId = 'unit-a';
        tree.subUnitId = 'sheet-1';
        tree.formula = '=A1';
        tree.row = 2;
        tree.column = 3;
        tree.rowCount = 100;
        tree.columnCount = 20;
        tree.rangeList = [
            {
                unitId: 'unit-a',
                sheetId: 'sheet-1',
                range: {
                    startRow: 0,
                    endRow: 0,
                    startColumn: 0,
                    endColumn: 0,
                },
            },
        ];

        generator._cacheCompressedVirtualCalculationTree(7, tree, 4, 5);

        expect(generator._calculationTreeCache.get(7).rangeList).toEqual([
            {
                unitId: 'unit-a',
                sheetId: 'sheet-1',
                range: {
                    startRow: 5,
                    endRow: 5,
                    startColumn: 4,
                    endColumn: 4,
                },
            },
        ]);
    });

    it('keeps shared parsed nodes for virtual shared-formula calculation records', () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as any;
        const tree = new FormulaDependencyTree(1);
        const node = {
            resetCalculationState: () => undefined,
        };

        generator._calculationTreeCache = new Map();
        generator._calculationNodeDataCache = new Map();

        tree.unitId = 'unit-a';
        tree.subUnitId = 'sheet-1';
        tree.formula = '=A1';
        tree.row = 2;
        tree.column = 3;
        tree.rowCount = 100;
        tree.columnCount = 20;
        tree.node = node as any;

        const virtual = new FormulaDependencyTreeVirtual();
        virtual.refTree = tree;
        virtual.refOffsetX = 4;
        virtual.refOffsetY = 5;

        generator._cacheCalculationTree(7, virtual);

        expect(generator._calculationTreeCache.get(7).nodeData).toBeUndefined();
        expect(generator.getCachedCalculationNodeData(7)).toEqual({
            node,
            refOffsetX: 4,
            refOffsetY: 5,
        });
    });

    it('clears cached parsed node data without disposing ast nodes', () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as any;
        const dispose = vi.fn();
        const node = {
            dispose,
            resetCalculationState: () => undefined,
        };

        generator._calculationNodeDataCache = new Map([
            [7, {
                node,
                refOffsetX: 0,
                refOffsetY: 0,
            }],
        ]);

        generator.clearCachedCalculationNodeData();

        expect(generator.getCachedCalculationNodeData(7)).toBeUndefined();
        expect(dispose).not.toHaveBeenCalled();
    });

    it('clears generated ast node references without disposing cached nodes', () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as any;
        const tree = new FormulaDependencyTree(1);
        let disposed = 0;

        tree.node = {
            dispose: () => {
                disposed++;
            },
        } as any;
        tree.rangeList = [
            {
                unitId: 'unit-a',
                sheetId: 'sheet-1',
                range: {
                    startRow: 0,
                    endRow: 0,
                    startColumn: 0,
                    endColumn: 0,
                },
            },
        ];

        generator._releaseDependencyTree(tree);

        expect(disposed).toBe(0);
        expect(tree.node).toBeNull();
        expect(tree.rangeList).toEqual([]);
    });

    it('stores pro dependency tree json in runtime data when requested', async () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as any;
        const stored: unknown[] = [];

        generator._featureFormulaDirtyDependencies = [];
        generator._forcedRecalculationNodeIndices = new Set();
        generator._calculationTreeCache = new Map([
            [1, {
                unitId: 'unit-a',
                subUnitId: 'sheet-1',
                formula: '=1',
                row: 0,
                column: 0,
                rowCount: 100,
                columnCount: 20,
                refOffsetX: 0,
                refOffsetY: 0,
                formulaId: null,
                featureId: null,
                rangeList: [],
            }],
            [2, {
                unitId: 'unit-a',
                subUnitId: 'sheet-1',
                formula: '=A1',
                row: 0,
                column: 1,
                rowCount: 100,
                columnCount: 20,
                refOffsetX: 0,
                refOffsetY: 0,
                formulaId: null,
                featureId: null,
                rangeList: [
                    {
                        unitId: 'unit-a',
                        sheetId: 'sheet-1',
                        range: {
                            startRow: 0,
                            endRow: 0,
                            startColumn: 0,
                            endColumn: 0,
                        },
                    },
                ],
            }],
        ]);
        generator._updateRangeFlatten = () => undefined;
        generator._currentConfigService = {
            getFormulaData: () => ({}),
            getClearDependencyTreeCache: () => undefined,
            getUnitData: () => ({}),
        };
        generator._otherFormulaManagerService = {
            getOtherFormulaData: () => ({}),
        };
        generator._dependencyManagerService = {
            getCalculationOrder: () => ({
                hasCycle: false,
                calculationForest: [],
            }),
            forEachPrecedentNodeByIndex: (nodeIndex: number, cb: (_nodeIndex: number) => void) => {
                if (nodeIndex === 2) {
                    cb(1);
                }
            },
            forEachDependentNodeByIndex: (nodeIndex: number, cb: (_nodeIndex: number) => void) => {
                if (nodeIndex === 1) {
                    cb(2);
                }
            },
        };
        generator._generateTreeListPro = async () => undefined;
        generator._markDirtyDependenciesPro = async () => undefined;
        generator._runtimeService = {
            clearArrayObjectCache: () => undefined,
            setDependencyTreeModelData: (data: unknown[]) => stored.push(...data),
        };

        await generator.generatePro(true);

        expect(stored).toEqual([
            expect.objectContaining({
                treeId: 1,
                parents: [2],
                children: [],
                formula: '=1',
            }),
            expect.objectContaining({
                treeId: 2,
                parents: [],
                children: [1],
                formula: '=A1',
            }),
        ]);
    });

    it('returns all dependency json through pro dependency engine lookup', async () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as any;

        generator._featureFormulaDirtyDependencies = [];
        generator._forcedRecalculationNodeIndices = new Set();
        generator._calculationTreeCache = new Map();
        generator._cacheDependencyTreeModelRangeList = false;
        generator._updateRangeFlatten = () => undefined;
        generator._currentConfigService = {
            getFormulaData: () => ({}),
            getClearDependencyTreeCache: () => undefined,
            getUnitData: () => ({}),
        };
        generator._otherFormulaManagerService = {
            getOtherFormulaData: () => ({}),
        };
        generator._dependencyManagerService = {
            forEachPrecedentNodeByIndex: (nodeIndex: number, cb: (_nodeIndex: number) => void) => {
                if (nodeIndex === 2) {
                    cb(1);
                }
            },
            forEachDependentNodeByIndex: (nodeIndex: number, cb: (_nodeIndex: number) => void) => {
                if (nodeIndex === 1) {
                    cb(2);
                }
            },
        };
        generator._generateTreeListPro = async () => {
            expect(generator._cacheDependencyTreeModelRangeList).toBe(true);
            generator._calculationTreeCache.set(1, {
                unitId: 'unit-a',
                subUnitId: 'sheet-1',
                formula: '=1',
                row: 0,
                column: 0,
                rowCount: 100,
                columnCount: 20,
                refOffsetX: 0,
                refOffsetY: 0,
                formulaId: null,
                featureId: null,
                rangeList: [],
            });
            generator._calculationTreeCache.set(2, {
                unitId: 'unit-a',
                subUnitId: 'sheet-1',
                formula: '=A1',
                row: 0,
                column: 1,
                rowCount: 100,
                columnCount: 20,
                refOffsetX: 0,
                refOffsetY: 0,
                formulaId: null,
                featureId: null,
                rangeList: [
                    {
                        unitId: 'unit-a',
                        sheetId: 'sheet-1',
                        range: {
                            startRow: 0,
                            endRow: 0,
                            startColumn: 0,
                            endColumn: 0,
                        },
                    },
                ],
            });
        };

        await expect(generator.getAllDependencyJson()).resolves.toEqual([
            expect.objectContaining({
                treeId: 1,
                parents: [2],
                children: [],
                formula: '=1',
            }),
            expect.objectContaining({
                treeId: 2,
                parents: [],
                children: [1],
                formula: '=A1',
            }),
        ]);
        expect(generator._cacheDependencyTreeModelRangeList).toBe(false);
    });
});

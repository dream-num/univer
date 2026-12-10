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
import { AbsoluteRefType, RANGE_TYPE, Univer, UniverInstanceType } from '@univerjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { IFormulaData } from '../../../basics/common';
import type { DependencyManagerService } from '../../../services/dependency-manager.service';
import type { LexerNode } from '../../analysis/lexer-node';
import type { BaseAstNode } from '../../ast-node/base-ast-node';
import { If } from '../../../functions/logical/if';
import { Index } from '../../../functions/lookup/index/index';
import { Sum } from '../../../functions/math/sum';
import { UniverFormulaEnginePlugin } from '../../../plugin';
import { createIndexedFormulaTestBed } from '../../../services/__tests__/create-indexed-formula-test-bed';
import { IFormulaCurrentConfigService } from '../../../services/current-data.service';
import { IDependencyManagerService } from '../../../services/dependency-manager.service';
import { IFeatureCalculationManagerService } from '../../../services/feature-calculation-manager.service';
import { IFunctionService } from '../../../services/function.service';
import { IOtherFormulaManagerService } from '../../../services/other-formula-manager.service';
import { IFormulaRuntimeService } from '../../../services/runtime.service';
import { createCommandTestBed } from '../../analysis/__tests__/create-command-test-bed';
import { Lexer } from '../../analysis/lexer';
import { AstTreeBuilder } from '../../analysis/parser';
import { CalcNodeType } from '../../dependency-engine/types';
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

    it('only initializes existing formulas that need dependency metadata', async () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as any;
        const initialized: string[] = [];
        const cached: string[] = [];

        generator._featureFormulaDirtyDependencies = [];
        generator._cacheDependencyTreeModelRangeList = false;
        generator._dependencyManagerService = {
            getFormulaDependency: (_unitId: string, _sheetId: string, _row: number, column: number) => column + 7,
            hasDynamicDepsByIndex: (nodeIndex: number) => nodeIndex === 8,
        };
        generator._currentConfigService = {
            isForceCalculate: () => false,
            getDirtyDefinedNameMap: () => ({}),
            getDirtyRanges: () => [{
                unitId: 'unit-a',
                sheetId: 'sheet-1',
                range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            }],
        };
        generator._createFDtree = (_unitId: string, _sheetId: string, _row: number, _column: number, _unitData: unknown, item: { f: string }) => {
            const tree = new FormulaDependencyTree(1);
            tree.unitId = 'unit-a';
            tree.subUnitId = 'sheet-1';
            tree.formula = item.f;
            return tree;
        };
        generator._ensureTreeInitializedForDependencies = async (tree: FormulaDependencyTree) => initialized.push(tree.formula);
        generator._getFeatureFormulaDependencyNodes = () => [];
        generator._includeDirtySuperTablePro = () => false;
        generator._syncForcedRecalculationNodeIndex = () => false;
        generator._cacheCalculationTree = (_nodeIndex: number, tree: FormulaDependencyTree) => cached.push(tree.formula);
        generator._releaseDependencyTree = () => undefined;

        await generator._registerFormulasPro(
            ['unit-a'],
            {
                'unit-a': {
                    'sheet-1': {
                        0: {
                            0: { f: '=A1' },
                            1: { f: '=INDIRECT(A1)' },
                        },
                    },
                },
            },
            {}
        );

        expect(initialized).toEqual(['=INDIRECT(A1)']);
        expect(cached).toEqual(['=A1', '=INDIRECT(A1)']);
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

    it('extracts a conservative static OFFSET dependency range for MATCH and ROW patterns', async () => {
        const generator = Object.create(FormulaDependencyGenerator.prototype) as any;
        const tree = new FormulaDependencyTree(1);
        let astFallbackCount = 0;

        tree.unitId = 'unit-a';
        tree.subUnitId = 'sheet-1';
        tree.formula = '=SUM(OFFSET($A$1,MATCH($D3,$A$1:$A$10,0)-1,2,1,ROW($1:$2)))';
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

        expect(astFallbackCount).toBe(0);
        expect(tree.rangeList).toEqual(expect.arrayContaining([
            expect.objectContaining({
                unitId: 'unit-a',
                sheetId: 'sheet-1',
                range: expect.objectContaining({
                    startRow: 0,
                    endRow: 9,
                    startColumn: 2,
                    endColumn: 3,
                }),
            }),
            expect.objectContaining({
                unitId: 'unit-a',
                sheetId: 'sheet-1',
                range: expect.objectContaining({
                    startRow: 0,
                    endRow: 9,
                    startColumn: 0,
                    endColumn: 0,
                }),
            }),
            expect.objectContaining({
                unitId: 'unit-a',
                sheetId: 'sheet-1',
                range: expect.objectContaining({
                    startRow: 2,
                    endRow: 2,
                    startColumn: 3,
                    endColumn: 3,
                }),
            }),
        ]));
        expect(tree.rangeList.some(({ range }) =>
            range.startRow === 0 &&
            range.endRow === 0 &&
            range.startColumn === 0 &&
            range.endColumn === 0
        )).toBe(false);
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

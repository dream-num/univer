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

import type { ICellData, IWorkbookData } from '@univerjs/core';
import { BooleanNumber, CellValueType, IConfigService, Inject, Injector, LocaleType, ObjectMatrix } from '@univerjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { IFormulaDatasetConfig } from '../../basics/common';
import type { CalcNodeIndex } from '../../engine/dependency-engine/types';
import type {
    IFormulaCalculationNodeData,
    IFormulaCalculationTree,
} from '../../engine/dependency/formula-dependency';
import type { ArrayValueObject } from '../../engine/value-object/array-value-object';
import type { IFeatureCalculationManagerParam } from '../feature-calculation-manager.service';
import type { IAllRuntimeData } from '../runtime.service';
import { ErrorType } from '../../basics/error-type';
import { ENGINE_FORMULA_PLUGIN_CONFIG_KEY } from '../../config/config';
import { createCommandTestBed } from '../../engine/analysis/__tests__/create-command-test-bed';
import { Lexer } from '../../engine/analysis/lexer';
import { AstTreeBuilder } from '../../engine/analysis/parser';
import { IFormulaDependencyGenerator } from '../../engine/dependency/formula-dependency';
import { Interpreter } from '../../engine/interpreter/interpreter';
import { createFunctionTestBed } from '../../functions/__tests__/create-function-test-bed';
import { BaseFunction } from '../../functions/base-function';
import { AsyncCustomFunction, CustomFunction } from '../../functions/custom-function';
import { DateFunction } from '../../functions/date/date';
import { Today } from '../../functions/date/today';
import { Isformula } from '../../functions/information/isformula';
import { Isnumber } from '../../functions/information/isnumber';
import { N } from '../../functions/information/n';
import { Na } from '../../functions/information/na';
import { If } from '../../functions/logical/if';
import { Iferror } from '../../functions/logical/iferror';
import { Ifna } from '../../functions/logical/ifna';
import { Ifs } from '../../functions/logical/ifs';
import { Map as MapFunction } from '../../functions/logical/map';
import { Switch } from '../../functions/logical/switch';
import { Choose } from '../../functions/lookup/choose';
import { Choosecols } from '../../functions/lookup/choosecols';
import { Chooserows } from '../../functions/lookup/chooserows';
import { Column } from '../../functions/lookup/column';
import { Columns } from '../../functions/lookup/columns';
import { Drop } from '../../functions/lookup/drop';
import { Filter } from '../../functions/lookup/filter';
import { Index } from '../../functions/lookup/index/index';
import { ExcelLookup } from '../../functions/lookup/lookup';
import { Match } from '../../functions/lookup/match';
import { Offset } from '../../functions/lookup/offset';
import { Row } from '../../functions/lookup/row';
import { Rows } from '../../functions/lookup/rows';
import { Sort } from '../../functions/lookup/sort';
import { Sortby } from '../../functions/lookup/sortby';
import { Take } from '../../functions/lookup/take';
import { Transpose } from '../../functions/lookup/transpose';
import { Unique } from '../../functions/lookup/unique';
import { Vlookup } from '../../functions/lookup/vlookup';
import { Xlookup } from '../../functions/lookup/xlookup';
import { Xmatch } from '../../functions/lookup/xmatch';
import { Abs } from '../../functions/math/abs';
import { Ceiling } from '../../functions/math/ceiling';
import { FUNCTION_NAMES_MATH } from '../../functions/math/function-names';
import { Mod } from '../../functions/math/mod';
import { Power } from '../../functions/math/power';
import { Rand } from '../../functions/math/rand';
import { Randarray } from '../../functions/math/randarray';
import { Round } from '../../functions/math/round';
import { Sequence } from '../../functions/math/sequence';
import { Subtotal } from '../../functions/math/subtotal';
import { Sum } from '../../functions/math/sum';
import { Sumif } from '../../functions/math/sumif';
import { Sumifs } from '../../functions/math/sumifs';
import { Averageif } from '../../functions/statistical/averageif';
import { Countifs } from '../../functions/statistical/countifs';
import { ExcelConcatenate } from '../../functions/text/concatenate';
import { FormulaDataModel } from '../../models/formula-data.model';
import { CalculateFormulaService, ICalculateFormulaService } from '../calculate-formula.service';
import { IFormulaCurrentConfigService } from '../current-data.service';
import { IDefinedNamesService } from '../defined-names.service';
import { DependencyManagerService, IDependencyManagerService } from '../dependency-manager.service';
import { FeatureCalculationManagerService, IFeatureCalculationManagerService } from '../feature-calculation-manager.service';
import { FormulaCacheService } from '../formula-cache.service';
import { FormulaResultService } from '../formula-result.service';
import { IFunctionService } from '../function.service';
import { FormulaExecutedStateType, FormulaExecuteStageType, IFormulaRuntimeService } from '../runtime.service';
import { ISheetRowFilteredService } from '../sheet-row-filtered.service';
import { createIndexedFormulaTestBed, getWorkbookData } from './create-indexed-formula-test-bed';

interface ITestFormulaCalculationTree extends IFormulaCalculationTree {
    nodeData: IFormulaCalculationNodeData | null;
}

function createService() {
    const configService = {
        getConfig: vi.fn(() => ({ intervalCount: 9999 })),
    };
    const lexer = {
        treeBuilder: vi.fn(),
    };
    const currentConfigService = {
        load: vi.fn(),
        loadDataLite: vi.fn(),
        loadDirtyRangesAndExcludedCell: vi.fn(),
        getRuntimeState: vi.fn(),
        getUnitData: vi.fn(() => ({
            unit: {
                sheet: {
                    rowCount: 20,
                    columnCount: 10,
                },
            },
        })),
        setExecuteUnitId: vi.fn(),
        setExecuteSubUnitId: vi.fn(),
        getDirtyData: vi.fn(() => ({})),
        getDirtyDefinedNameMap: vi.fn(() => ({})),
        getExecuteUnitId: vi.fn(() => 'unit'),
        getArrayFormulaRange: vi.fn(() => ({})),
    };
    const runtimeService = {
        setFormulaExecuteStage: vi.fn(),
        getRuntimeState: vi.fn(() => ({ stage: FormulaExecuteStageType.IDLE })),
        reset: vi.fn(),
        beginCircularReferences: vi.fn(),
        completeCircularReferences: vi.fn(),
        clearCircularReferenceCells: vi.fn(),
        recordCircularReferences: vi.fn(),
        setFormulaCycleIndex: vi.fn(),
        isCycleDependency: vi.fn(() => false),
        setRuntimeFeatureCellData: vi.fn(),
        setRuntimeFeatureRange: vi.fn(),
        getRuntimeFeatureRange: vi.fn(() => ({})),
        stopExecution: vi.fn(),
        getAllRuntimeData: vi.fn(() => ({
            unitData: {},
            unitOtherData: {},
            arrayFormulaRange: {},
            arrayFormulaEmbedded: {},
            functionsExecutedState: 0,
            arrayFormulaCellData: {},
            clearArrayFormulaCellData: {},
            imageFormulaData: [],
            runtimeFeatureRange: {},
            runtimeFeatureCellData: {},
            dependencyTreeModelData: [],
        })),
        getUnitData: vi.fn(() => ({})),
        setTotalArrayFormulasToCalculate: vi.fn(),
        setTotalFormulasToCalculate: vi.fn(),
        setCompletedArrayFormulasCount: vi.fn(),
        setCompletedFormulasCount: vi.fn(),
        isStopExecution: vi.fn(() => false),
        setCurrent: vi.fn(),
        setRuntimeData: vi.fn(),
        setRuntimeOtherData: vi.fn(),
        markedAsSuccessfullyExecuted: vi.fn(),
        markedAsNoFunctionsExecuted: vi.fn(),
        markedAsStopFunctionsExecuted: vi.fn(),
        clearArrayObjectCache: vi.fn(),
        setFunctionRefInfoOverride: vi.fn(() => () => {}),
    };
    const generate = vi.fn(async () => [] as ITestFormulaCalculationTree[]);
    let calculationNodeData = new Map<CalcNodeIndex, IFormulaCalculationNodeData | null>();
    const formulaDependencyGenerator = {
        generate,
        generatePro: vi.fn(async () => {
            const trees = await generate();
            const dependencyTree = new Map(trees.map((tree, index) => [index, tree]));
            calculationNodeData = new Map(trees.map((tree, index) => [index, tree.nodeData]));
            return {
                calculationOrderResult: {
                    hasCycle: false,
                    calculationForest: trees.length > 0
                        ? [{ hasCycle: false, plan: [{ type: 'nodes' as const, nodeIndices: [...dependencyTree.keys()] }] }]
                        : [],
                },
                dependencyTree,
            };
        }),
        getAllDependencyJson: vi.fn(async () => [{ treeId: 1 }]),
        getCellDependencyJson: vi.fn(async () => ({ treeId: 2 })),
        getRangeDependents: vi.fn(async () => [{ treeId: 3 }]),
        getInRangeFormulas: vi.fn(async () => [{ treeId: 4 }]),
        getRangeDependentsAndInRangeFormulas: vi.fn(async () => ({ dependents: [], inRanges: [] })),
        clearCachedCalculationNodeData: vi.fn(),
        clearCachedCalculationTree: vi.fn(),
        clearCalculatedDirty: vi.fn(),
        getCachedCalculationNodeData: vi.fn((nodeIndex: number) => calculationNodeData.get(nodeIndex)),
        hasDynamicDepsByIndex: vi.fn(() => false),
    };
    const interpreter = {
        checkAsyncNode: vi.fn(() => false),
        executeAsync: vi.fn(async () => ({ async: true })),
        execute: vi.fn(() => ({ value: true })),
    };
    const astTreeBuilder = {
        parse: vi.fn(),
    };

    class TestConfigService {
        getConfig = configService.getConfig;
    }

    class TestLexer {
        treeBuilder = lexer.treeBuilder;
    }

    class TestCurrentConfigService {
        load = currentConfigService.load;
        loadDataLite = currentConfigService.loadDataLite;
        loadDirtyRangesAndExcludedCell = currentConfigService.loadDirtyRangesAndExcludedCell;
        getRuntimeState = currentConfigService.getRuntimeState;
        getUnitData = currentConfigService.getUnitData;
        setExecuteUnitId = currentConfigService.setExecuteUnitId;
        setExecuteSubUnitId = currentConfigService.setExecuteSubUnitId;
        getDirtyData = currentConfigService.getDirtyData;
        getDirtyDefinedNameMap = currentConfigService.getDirtyDefinedNameMap;
        getExecuteUnitId = currentConfigService.getExecuteUnitId;
        getArrayFormulaRange = currentConfigService.getArrayFormulaRange;
    }

    class TestRuntimeService {
        setFormulaExecuteStage = runtimeService.setFormulaExecuteStage;
        getRuntimeState = runtimeService.getRuntimeState;
        reset = runtimeService.reset;
        beginCircularReferences = runtimeService.beginCircularReferences;
        completeCircularReferences = runtimeService.completeCircularReferences;
        clearCircularReferenceCells = runtimeService.clearCircularReferenceCells;
        recordCircularReferences = runtimeService.recordCircularReferences;
        setFormulaCycleIndex = runtimeService.setFormulaCycleIndex;
        isCycleDependency = runtimeService.isCycleDependency;
        setRuntimeFeatureCellData = runtimeService.setRuntimeFeatureCellData;
        setRuntimeFeatureRange = runtimeService.setRuntimeFeatureRange;
        getRuntimeFeatureRange = runtimeService.getRuntimeFeatureRange;
        stopExecution = runtimeService.stopExecution;
        getAllRuntimeData = runtimeService.getAllRuntimeData;
        getUnitData = runtimeService.getUnitData;
        setTotalArrayFormulasToCalculate = runtimeService.setTotalArrayFormulasToCalculate;
        setTotalFormulasToCalculate = runtimeService.setTotalFormulasToCalculate;
        setCompletedArrayFormulasCount = runtimeService.setCompletedArrayFormulasCount;
        setCompletedFormulasCount = runtimeService.setCompletedFormulasCount;
        isStopExecution = runtimeService.isStopExecution;
        setCurrent = runtimeService.setCurrent;
        setRuntimeData = runtimeService.setRuntimeData;
        setRuntimeOtherData = runtimeService.setRuntimeOtherData;
        markedAsSuccessfullyExecuted = runtimeService.markedAsSuccessfullyExecuted;
        markedAsNoFunctionsExecuted = runtimeService.markedAsNoFunctionsExecuted;
        markedAsStopFunctionsExecuted = runtimeService.markedAsStopFunctionsExecuted;
        clearArrayObjectCache = runtimeService.clearArrayObjectCache;
        setFunctionRefInfoOverride = runtimeService.setFunctionRefInfoOverride;
    }

    class TestFormulaDependencyGenerator {
        generate = formulaDependencyGenerator.generate;
        generatePro = formulaDependencyGenerator.generatePro;
        getAllDependencyJson = formulaDependencyGenerator.getAllDependencyJson;
        getCellDependencyJson = formulaDependencyGenerator.getCellDependencyJson;
        getRangeDependents = formulaDependencyGenerator.getRangeDependents;
        getInRangeFormulas = formulaDependencyGenerator.getInRangeFormulas;
        getRangeDependentsAndInRangeFormulas = formulaDependencyGenerator.getRangeDependentsAndInRangeFormulas;
        clearCachedCalculationNodeData = formulaDependencyGenerator.clearCachedCalculationNodeData;
        clearCachedCalculationTree = formulaDependencyGenerator.clearCachedCalculationTree;
        clearCalculatedDirty = formulaDependencyGenerator.clearCalculatedDirty;
        getCachedCalculationNodeData = formulaDependencyGenerator.getCachedCalculationNodeData;
        hasDynamicDepsByIndex = formulaDependencyGenerator.hasDynamicDepsByIndex;
    }

    class TestInterpreter {
        checkAsyncNode = interpreter.checkAsyncNode;
        executeAsync = interpreter.executeAsync;
        execute = interpreter.execute;
    }

    class TestAstTreeBuilder {
        constructor(@Inject(FormulaCacheService) readonly cacheService: FormulaCacheService) {}
        parse = astTreeBuilder.parse;
    }

    const injector = new Injector();
    injector.add([FormulaCacheService]);
    const formulaResultService = { applyResult: vi.fn(), applyTreeResult: vi.fn() };
    injector.add([FormulaResultService, { useValue: formulaResultService } as never]);
    injector.add([IConfigService, { useClass: TestConfigService as never }]);
    injector.add([Lexer, { useClass: TestLexer as never }]);
    injector.add([IFormulaCurrentConfigService, { useClass: TestCurrentConfigService as never }]);
    injector.add([IFormulaRuntimeService, { useClass: TestRuntimeService as never }]);
    injector.add([IFormulaDependencyGenerator, { useClass: TestFormulaDependencyGenerator as never }]);
    injector.add([Interpreter, { useClass: TestInterpreter as never }]);
    injector.add([AstTreeBuilder, { useClass: TestAstTreeBuilder as never }]);
    injector.add([ICalculateFormulaService, { useClass: CalculateFormulaService }]);
    const service = injector.get(ICalculateFormulaService) as CalculateFormulaService;

    return {
        service,
        mocks: {
            formulaResultService,
            configService,
            lexer,
            currentConfigService,
            runtimeService,
            formulaDependencyGenerator,
            interpreter,
            astTreeBuilder,
        },
    };
}

function createFeatureDataset(): IFormulaDatasetConfig {
    return {
        formulaData: { test: { sheet1: { 0: { 0: { f: '=B1' } } } } },
        arrayFormulaCellData: {},
        arrayFormulaRange: {},
        forceCalculate: false,
        dirtyRanges: [],
        dirtyNameMap: {},
        dirtyDefinedNameMap: {},
        dirtyUnitFeatureMap: { test: { sheet1: { report: true } } },
        dirtyUnitOtherFormulaMap: {},
    };
}

class ReportCalculationExecutor extends CalculateFormulaService {
    async refresh(config: IFormulaDatasetConfig): Promise<void> {
        const released = this._loadFeatureDirtyRanges(config);
        this._runtimeService.reset();
        await this._executeStep();
        this._runtimeService.setFormulaExecuteStage(FormulaExecuteStageType.CALCULATION_COMPLETED);
        this._executionInProgressListener$.next(this._runtimeService.getRuntimeState());
        await this._completeExecution();
        this._acknowledgeReleasedRanges(released);
        this._runtimeService.reset();
    }
}

describe('CalculateFormulaService', () => {
    it('retains output changes published by a calculation-completed stage listener', async () => {
        const client = createCommandTestBed();
        const calculation = client.get(ICalculateFormulaService);
        const runtime = client.get(IFormulaRuntimeService);
        const features = client.get(IFeatureCalculationManagerService);
        const values: unknown[] = [];
        const cells = (value: number) => ({ test: { sheet1: new ObjectMatrix({ 0: { 1: { v: value } } }) } });
        const ranges = () => ({ test: { sheet1: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }] } });
        let published = false;
        const progress = calculation.executionInProgressListener$.subscribe(() => {
            if (!published && runtime.getFormulaExecuteStage() === FormulaExecuteStageType.CALCULATION_COMPLETED) {
                published = true;
                calculation.setRuntimeFeatureCellData('report', cells(42));
                calculation.setRuntimeFeatureRange('report', ranges());
            }
        });
        const completed = calculation.executionCompleteListener$.subscribe((data) => values.push(data.unitData.test?.sheet1?.getValue(0, 0)?.v));
        try {
            features.register('test', 'sheet1', 'report', {
                unitId: 'test',
                subUnitId: 'sheet1',
                dependencyRanges: [],
                getDirtyData: () => ({ runtimeCellData: cells(10), dirtyRanges: ranges() }),
            });
            const config = createFeatureDataset();
            await calculation.execute(config);
            await calculation.execute({ ...config, dirtyUnitFeatureMap: {}, dirtyRanges: [
                { unitId: 'test', sheetId: 'sheet1', range: { startRow: 0, endRow: 0, startColumn: 5, endColumn: 5 } },
            ] });
            expect(values).toEqual([10, 42]);
        } finally {
            progress.unsubscribe();
            completed.unsubscribe();
            client.univer.dispose();
        }
    });

    it.each([
        { replacement: false, owner: 'sheet1' },
        { replacement: true, owner: 'sheet1' },
        { replacement: false, owner: 'sheet2' },
        { replacement: true, owner: 'sheet2' },
    ])('releases public output on unregister ($owner, replacement: $replacement)', async ({ replacement, owner }) => {
        const client = createCommandTestBed();
        const calculation = client.get(ICalculateFormulaService);
        const features = client.get(IFeatureCalculationManagerService);
        const values: unknown[] = [];
        const completed = calculation.executionCompleteListener$.subscribe((data) => values.push(data.unitData.test?.sheet1?.getValue(0, 0)?.v));
        const row = replacement ? 1 : 0;
        const config = {
            ...createFeatureDataset(),
            formulaData: { test: { sheet1: { 0: { 0: { f: replacement ? '=B2' : '=B1' } } } } },
            dirtyUnitFeatureMap: { test: { [owner]: { report: true } } },
        };
        try {
            features.register('test', owner, 'report', {
                unitId: 'test',
                subUnitId: owner,
                dependencyRanges: [],
                getDirtyData: (dirty) => ({
                    runtimeCellData: replacement ? { test: { sheet1: new ObjectMatrix({ 0: { 1: { v: 10 } } }) } } : {},
                    dirtyRanges: replacement && dirty.dirtyUnitFeatureMap.test?.[owner]?.report
                        ? { test: { sheet1: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }] } }
                        : {},
                }),
            });
            if (replacement) await calculation.execute(config);
            calculation.setRuntimeFeatureCellData('report', { test: { sheet1: new ObjectMatrix({ [row]: { 1: { v: 31 } } }) } });
            calculation.setRuntimeFeatureRange('report', { test: { sheet1: [{ startRow: row, endRow: row, startColumn: 1, endColumn: 1 }] } });
            await calculation.execute({ ...config, dirtyUnitFeatureMap: {} });
            expect(values.pop()).toBe(31);
            features.remove('test', owner, ['report']);
            await calculation.execute({ ...config, dirtyUnitFeatureMap: {}, dirtyRanges: [
                { unitId: 'test', sheetId: 'sheet1', range: { startRow: 0, endRow: 0, startColumn: 5, endColumn: 5 } },
            ] });
            expect(values.pop()).toBe(replacement ? 4 : 2);
        } finally {
            completed.unsubscribe();
            client.univer.dispose();
        }
    });

    it('invalidates an aggregate public snapshot when its registration ownership is ambiguous', async () => {
        const client = createCommandTestBed();
        const calculation = client.get(ICalculateFormulaService);
        const features = client.get(IFeatureCalculationManagerService);
        const values: unknown[][] = [];
        const completed = calculation.executionCompleteListener$.subscribe((data) => values.push([
            data.unitData.test?.sheet1?.getValue(0, 0)?.v,
            data.unitData.test?.sheet1?.getValue(1, 0)?.v,
        ]));
        try {
            for (const owner of ['sheet1', 'sheet2']) {
                features.register('test', owner, 'report', {
                    unitId: 'test',
                    subUnitId: owner,
                    dependencyRanges: [],
                    getDirtyData: () => ({ runtimeCellData: {}, dirtyRanges: {} }),
                });
            }
            calculation.setRuntimeFeatureCellData('report', { test: { sheet1: new ObjectMatrix({
                0: { 1: { v: 31 } },
                1: { 1: { v: 42 } },
            }) } });
            calculation.setRuntimeFeatureRange('report', { test: { sheet1: [{ startRow: 0, endRow: 1, startColumn: 1, endColumn: 1 }] } });
            const config = { ...createFeatureDataset(), dirtyUnitFeatureMap: {}, formulaData: { test: { sheet1: {
                0: { 0: { f: '=B1' } },
                1: { 0: { f: '=B2' } },
            } } } };
            await calculation.execute(config);
            expect(values.pop()).toEqual([31, 42]);
            features.remove('test', 'sheet2', ['report']);
            await calculation.execute(config);
            expect(values.pop()).toEqual([2, 4]);
        } finally {
            completed.unsubscribe();
            client.univer.dispose();
        }
    });

    it('calculates an overlapping feature from its input without treating itself as a precedent', async () => {
        const client = createCommandTestBed();
        const calculation = client.get(ICalculateFormulaService);
        const features = client.get(IFeatureCalculationManagerService);
        const values: unknown[] = [];
        const completed = calculation.executionCompleteListener$.subscribe((data) => values.push(data.unitData.test?.sheet1?.getValue(0, 0)?.v));
        try {
            features.register('test', 'sheet1', 'report', {
                unitId: 'test',
                subUnitId: 'sheet1',
                dependencyRanges: [{ unitId: 'test', sheetId: 'sheet1', range: {
                    startRow: 0,
                    endRow: 0,
                    startColumn: 1,
                    endColumn: 1,
                } }],
                getDirtyData: (_dirty, data) => ({
                    runtimeCellData: { test: { sheet1: new ObjectMatrix({ 0: { 1: {
                        v: Number(data.runtimeFeatureCellData.report?.test?.sheet1?.getValue(0, 1)?.v ?? client.sheet.getActiveSheet()!.getCellRaw(0, 1)?.v) * 15 + 1,
                    } } }) } },
                    dirtyRanges: { test: { sheet1: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }] } },
                }),
            });
            await calculation.execute(createFeatureDataset());
            expect(values).toEqual([31]);
        } finally {
            completed.unsubscribe();
            client.univer.dispose();
        }
    });

    it.each(['execute', 'refresh'] as const)('propagates output expansion after a formula precedent changes during %s', async (method) => {
        const client = createCommandTestBed(undefined, [[ReportCalculationExecutor]]);
        const calculation = client.get(ReportCalculationExecutor);
        const features = client.get(IFeatureCalculationManagerService);
        client.get(IFunctionService).registerExecutors(client.univer.__getInjector().createInstance(Sequence, 'SEQUENCE'));
        const values: unknown[][] = [];
        const completed = calculation.executionCompleteListener$.subscribe((data) => values.push([
            data.unitData.test?.sheet1?.getValue(0, 0)?.v,
            data.unitData.test?.sheet1?.getValue(1, 0)?.v,
            data.unitData.test?.sheet1?.getValue(0, 7)?.v,
        ]));
        const config = {
            ...createFeatureDataset(),
            formulaData: { test: { sheet1: {
                0: { 0: { f: '=B1' }, 3: { f: '=1' }, 5: { f: '=SEQUENCE(B2)' }, 7: { f: '=F42' } },
                1: { 0: { f: '=B2' } },
            } } },
            forceCalculate: true,
        };
        try {
            features.register('test', 'sheet1', 'report', {
                unitId: 'test',
                subUnitId: 'sheet1',
                dependencyRanges: [{ unitId: 'test', sheetId: 'sheet1', range: {
                    startRow: 0,
                    endRow: 0,
                    startColumn: 3,
                    endColumn: 3,
                } }],
                getDirtyData: (_dirty, data) => {
                    const expanded = data.unitData.test?.sheet1?.getValue(0, 3)?.v === 2;
                    const cells = new ObjectMatrix<ICellData>({ 0: { 1: { v: 31 } } });
                    if (expanded) cells.setValue(1, 1, { v: 42 });
                    return {
                        runtimeCellData: { test: { sheet1: cells } },
                        dirtyRanges: { test: { sheet1: [{ startRow: 0, endRow: expanded ? 1 : 0, startColumn: 1, endColumn: 1 }] } },
                    };
                },
            });
            await calculation[method](config);
            expect(values.pop()).toEqual([31, 4, 0]);
            await calculation[method]({
                ...config,
                forceCalculate: false,
                dirtyUnitFeatureMap: {},
                formulaData: { test: { sheet1: {
                    0: { 0: { f: '=B1' }, 3: { f: '=2' }, 5: { f: '=SEQUENCE(B2)' }, 7: { f: '=F42' } },
                    1: { 0: { f: '=B2' } },
                } } },
                dirtyRanges: [{ unitId: 'test', sheetId: 'sheet1', range: {
                    startRow: 0,
                    endRow: 0,
                    startColumn: 3,
                    endColumn: 3,
                } }],
            });
            expect(values.pop()).toEqual([31, 42, 42]);
        } finally {
            completed.unsubscribe();
            client.univer.dispose();
        }
    });

    it.each(['execute', 'refresh'] as const)('invalidates cells removed when one owner replaces an aggregate public snapshot during %s', async (method) => {
        const client = createCommandTestBed(undefined, [[ReportCalculationExecutor]]);
        const calculation = client.get(ReportCalculationExecutor);
        const features = client.get(IFeatureCalculationManagerService);
        const values: unknown[][] = [];
        const completed = calculation.executionCompleteListener$.subscribe((data) => values.push([
            data.unitData.test?.sheet1?.getValue(0, 0)?.v,
            data.unitData.test?.sheet1?.getValue(1, 0)?.v,
        ]));
        const config = { ...createFeatureDataset(), dirtyUnitFeatureMap: {}, formulaData: { test: { sheet1: {
            0: { 0: { f: '=B1' } },
            1: { 0: { f: '=B2' } },
        } } } };
        try {
            for (const owner of ['sheet1', 'sheet2']) {
                features.register('test', owner, 'report', {
                    unitId: 'test',
                    subUnitId: owner,
                    dependencyRanges: [],
                    getDirtyData: (dirty) => ({
                        runtimeCellData: { test: { sheet1: new ObjectMatrix({ 0: { 1: { v: 55 } } }) } },
                        dirtyRanges: dirty.dirtyUnitFeatureMap.test?.[owner]?.report
                            ? { test: { sheet1: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }] } }
                            : {},
                    }),
                });
            }
            calculation.setRuntimeFeatureCellData('report', { test: { sheet1: new ObjectMatrix({
                0: { 1: { v: 31 } },
                1: { 1: { v: 42 } },
            }) } });
            calculation.setRuntimeFeatureRange('report', { test: { sheet1: [{ startRow: 0, endRow: 1, startColumn: 1, endColumn: 1 }] } });
            await calculation[method](config);
            expect(values.pop()).toEqual([31, 42]);
            await calculation[method]({ ...config, dirtyUnitFeatureMap: { test: { sheet1: { report: true } } } });
            expect(values.pop()).toEqual([55, 4]);
        } finally {
            completed.unsubscribe();
            client.univer.dispose();
        }
    });

    it('consumes pending feature work for a custom report executor while preserving its cached cells', async () => {
        const client = createCommandTestBed(undefined, [[ReportCalculationExecutor]]);
        const calculation = client.get(ReportCalculationExecutor);
        const features = client.get(IFeatureCalculationManagerService);
        const runtime = client.get(IFormulaRuntimeService);
        let value = 30;
        const values: unknown[] = [];
        const completed = calculation.executionCompleteListener$.subscribe((data) => values.push(data.unitData.test?.sheet1?.getValue(0, 0)?.v));
        try {
            features.register('test', 'sheet1', 'report', {
                unitId: 'test',
                subUnitId: 'sheet1',
                dependencyRanges: [],
                getDirtyData: () => ({
                    runtimeCellData: { test: { sheet1: new ObjectMatrix({ 0: { 1: { v: value } } }) } },
                    dirtyRanges: { test: { sheet1: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }] } },
                }),
            });
            const config = createFeatureDataset();
            for (const next of [31, 32, 33]) {
                value = next;
                await calculation.refresh(config);
                expect(values.pop()).toBe(next);
                expect(runtime.getRuntimeFeatureCellData().report.test?.sheet1?.getValue(0, 1)?.v).toBe(next);
                expect(runtime.getRuntimeFeatureRange().report).toBeUndefined();
            }
            await calculation.refresh({ ...config, dirtyUnitFeatureMap: {}, dirtyRanges: [
                { unitId: 'test', sheetId: 'sheet1', range: { startRow: 0, endRow: 0, startColumn: 5, endColumn: 5 } },
            ] });
            expect(values.pop()).toBeUndefined();
        } finally {
            completed.unsubscribe();
            client.univer.dispose();
        }
    });

    it.each(['inside', 'after'])('releases feature output when the calculation service is disposed %s its callback', async (when) => {
        const client = createCommandTestBed();
        const calculation = client.get(ICalculateFormulaService) as CalculateFormulaService;
        const runtime = client.get(IFormulaRuntimeService);
        const features = client.get(IFeatureCalculationManagerService);
        let disposed = false;
        try {
            features.register('test', 'sheet1', 'report', {
                unitId: 'test',
                subUnitId: 'sheet1',
                dependencyRanges: [],
                getDirtyData: () => {
                    if (when === 'inside' && runtime.getFormulaExecuteStage() === FormulaExecuteStageType.CURRENTLY_CALCULATING) {
                        disposed = true;
                        calculation.dispose();
                    }
                    return {
                        runtimeCellData: { test: { sheet1: new ObjectMatrix({ 0: { 1: { v: 31 } } }) } },
                        dirtyRanges: { test: { sheet1: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }] } },
                    };
                },
            });
            await calculation.execute({
                formulaData: { test: { sheet1: { 0: { 0: { f: '=B1' } } } } },
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: false,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: { test: { sheet1: { report: true } } },
                dirtyUnitOtherFormulaMap: {},
            });
            if (when === 'after') {
                disposed = true;
                calculation.dispose();
            }
            expect(disposed).toBe(true);
            expect(runtime.getRuntimeFeatureCellData()).not.toHaveProperty('report');
        } finally {
            client.univer.dispose();
        }
    });

    it.each(['other-id', 'other-sheet'])('accepts output when the callback changes an unrelated registration: %s', async (scope) => {
        const client = createCommandTestBed();
        const calculation = client.get(ICalculateFormulaService);
        const runtime = client.get(IFormulaRuntimeService);
        const features = client.get(IFeatureCalculationManagerService);
        const values: unknown[] = [];
        const subscription = calculation.executionCompleteListener$.subscribe((data) => values.push(data.unitData.test?.sheet1?.getValue(0, 0)?.v));
        let changed = false;
        const config = createFeatureDataset();
        try {
            features.register('test', 'sheet1', 'report', {
                unitId: 'test',
                subUnitId: 'sheet1',
                dependencyRanges: [],
                getDirtyData: () => {
                    if (!changed && runtime.getFormulaExecuteStage() === FormulaExecuteStageType.CURRENTLY_CALCULATING) {
                        changed = true;
                        const sheet = scope === 'other-sheet' ? 'other-sheet' : 'sheet1';
                        features.register('test', sheet, scope === 'other-id' ? 'other' : 'report', {
                            unitId: 'test',
                            subUnitId: sheet,
                            dependencyRanges: [],
                            getDirtyData: () => ({ runtimeCellData: {}, dirtyRanges: {} }),
                        });
                    }
                    return {
                        runtimeCellData: { test: { sheet1: new ObjectMatrix({ 0: { 1: { v: 31 } } }) } },
                        dirtyRanges: { test: { sheet1: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }] } },
                    };
                },
            });
            await calculation.execute(config);
            expect(changed).toBe(true);
            expect(values.pop()).toBe(31);
        } finally {
            subscription.unsubscribe();
            client.univer.dispose();
        }
    });

    it('recovers after an executing feature callback throws and its registration is replaced', async () => {
        const client = createCommandTestBed();
        const calculation = client.get(ICalculateFormulaService);
        const runtime = client.get(IFormulaRuntimeService);
        const features = client.get(IFeatureCalculationManagerService);
        const values: unknown[] = [];
        const subscription = calculation.executionCompleteListener$.subscribe((data) => values.push(data.unitData.test?.sheet1?.getValue(0, 0)?.v));
        const output = (value: number) => ({
            runtimeCellData: { test: { sheet1: new ObjectMatrix({ 0: { 1: { v: value } } }) } },
            dirtyRanges: { test: { sheet1: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }] } },
        });
        const config = createFeatureDataset();
        try {
            features.register('test', 'sheet1', 'report', {
                unitId: 'test',
                subUnitId: 'sheet1',
                dependencyRanges: [],
                getDirtyData: () => {
                    if (runtime.getFormulaExecuteStage() === FormulaExecuteStageType.CURRENTLY_CALCULATING) {
                        throw new Error('Feature failed');
                    }
                    return output(31);
                },
            });
            await expect(calculation.execute(config)).rejects.toThrow('Feature failed');
            features.register('test', 'sheet1', 'report', {
                unitId: 'test',
                subUnitId: 'sheet1',
                dependencyRanges: [],
                getDirtyData: () => output(42),
            });
            await calculation.execute(config);
            expect(values).toEqual([42]);
        } finally {
            subscription.unsubscribe();
            client.univer.dispose();
        }
    });

    it.each(['update', 'remove'])('preserves a newer feature %s while result writeback is pending', async (operation) => {
        const client = createCommandTestBed();
        const calculation = client.get(ICalculateFormulaService);
        const features = client.get(IFeatureCalculationManagerService);
        const result = client.get(FormulaResultService);
        const apply = result.applyResult.bind(result);
        let release!: () => void;
        let entered!: () => void;
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        const ready = new Promise<void>((resolve) => {
            entered = resolve;
        });
        const writeback = vi.spyOn(result, 'applyResult').mockImplementationOnce(async (data) => {
            entered();
            await gate;
            await apply(data);
        });
        let value = 31;
        const cells = () => ({ test: { sheet1: new ObjectMatrix({ 0: { 1: { v: value } } }) } });
        const ranges = () => ({ test: { sheet1: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }] } });
        const values: unknown[] = [];
        const subscription = calculation.executionCompleteListener$.subscribe((data) => values.push(data.unitData.test?.sheet1?.getValue(0, 0)?.v));
        const config = createFeatureDataset();
        let pending: Promise<unknown> | undefined;
        try {
            features.register('test', 'sheet1', 'report', {
                unitId: 'test',
                subUnitId: 'sheet1',
                dependencyRanges: [],
                getDirtyData: () => ({ runtimeCellData: cells(), dirtyRanges: ranges() }),
            });
            pending = calculation.execute(config);
            await ready;
            if (operation === 'remove') {
                features.remove('test', 'sheet1', ['report']);
            } else {
                value = 42;
                calculation.setRuntimeFeatureCellData('report', cells());
                calculation.setRuntimeFeatureRange('report', ranges());
            }
            release();
            await pending;
            expect(values.pop()).toBe(31);
            await calculation.execute({ ...config, dirtyUnitFeatureMap: {}, dirtyRanges: [
                { unitId: 'test', sheetId: 'sheet1', range: { startRow: 0, endRow: 0, startColumn: 5, endColumn: 5 } },
            ] });
            expect(values.pop()).toBe(operation === 'remove' ? 2 : 42);
        } finally {
            release();
            await pending;
            writeback.mockRestore();
            subscription.unsubscribe();
            client.univer.dispose();
        }
    });

    it.each([
        { phase: 'dependency', operation: 'remove' },
        { phase: 'dependency', operation: 'replace' },
        { phase: 'dependency', operation: 'replace-same-callback' },
        { phase: 'dependency', operation: 'replace-same-registration' },
        { phase: 'execution', operation: 'remove' },
        { phase: 'execution', operation: 'replace' },
        { phase: 'execution', operation: 'replace-same-callback' },
        { phase: 'execution', operation: 'replace-same-registration' },
    ])('discards an invalidated feature result during $phase ($operation)', async ({ phase, operation }) => {
        const client = createCommandTestBed();
        const calculation = client.get(ICalculateFormulaService);
        const runtime = client.get(IFormulaRuntimeService);
        const features = client.get(IFeatureCalculationManagerService);
        const values: unknown[] = [];
        const subscription = calculation.executionCompleteListener$.subscribe((data) => {
            values.push(data.unitData.test?.sheet1?.getValue(0, 0)?.v);
        });
        const output = (value: number) => ({
            runtimeCellData: { test: { sheet1: new ObjectMatrix({ 0: { 1: { v: value } } }) } },
            dirtyRanges: { test: { sheet1: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }] } },
        });
        const config = createFeatureDataset();
        let invalidated = false;
        let registration: IFeatureCalculationManagerParam;
        const getDirtyData = () => {
            const value = invalidated ? 42 : 31;
            const stage = phase === 'dependency' ? FormulaExecuteStageType.START_DEPENDENCY : FormulaExecuteStageType.CURRENTLY_CALCULATING;
            if (!invalidated && runtime.getFormulaExecuteStage() === stage) {
                invalidated = true;
                if (operation === 'remove') {
                    features.remove('test', 'sheet1', ['report']);
                } else if (operation === 'replace-same-registration') {
                    features.remove('test', 'sheet1', ['report']);
                    features.register('test', 'sheet1', 'report', registration);
                } else {
                    features.register('test', 'sheet1', 'report', {
                        unitId: 'test',
                        subUnitId: 'sheet1',
                        dependencyRanges: [],
                        getDirtyData: operation === 'replace-same-callback' ? getDirtyData : () => output(42),
                    });
                }
            }
            return output(value);
        };
        registration = { unitId: 'test', subUnitId: 'sheet1', dependencyRanges: [], getDirtyData };
        try {
            features.register('test', 'sheet1', 'report', registration);
            await calculation.execute(config);
            expect(invalidated).toBe(true);
            expect(values).not.toContain(31);
            await calculation.execute({ ...config, dirtyUnitFeatureMap: {}, dirtyRanges: [
                { unitId: 'test', sheetId: 'sheet1', range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 } },
            ] });
            expect(values).not.toContain(31);
            if (operation !== 'remove') {
                await calculation.execute(config);
                expect(values.pop()).toBe(42);
            } else {
                expect(values.pop()).toBe(2);
            }
        } finally {
            subscription.unsubscribe();
            client.univer.dispose();
        }
    });

    it.each([false, true])('consumes feature change ranges after a calculation (forced: %s)', async (forced) => {
        const client = createCommandTestBed();
        const calculation = client.get(ICalculateFormulaService);
        const features = client.get(IFeatureCalculationManagerService);
        const emitted: unknown[] = [];
        const subscription = calculation.executionCompleteListener$.subscribe((data) => {
            emitted.push(data.unitData.test?.sheet1?.getValue(0, 0)?.v);
        });
        const dataset: IFormulaDatasetConfig = {
            formulaData: { test: { sheet1: { 0: { 0: { f: '=B1' } } } } },
            arrayFormulaCellData: {},
            arrayFormulaRange: {},
            forceCalculate: forced,
            dirtyRanges: [],
            dirtyNameMap: {},
            dirtyDefinedNameMap: {},
            dirtyUnitFeatureMap: { test: { sheet1: { report: true } } },
            dirtyUnitOtherFormulaMap: {},
        };
        try {
            features.register('test', 'sheet1', 'report', {
                unitId: 'test',
                subUnitId: 'sheet1',
                dependencyRanges: [],
                getDirtyData: () => ({
                    runtimeCellData: { test: { sheet1: new ObjectMatrix({ 0: { 1: { v: 31 } } }) } },
                    dirtyRanges: { test: { sheet1: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }] } },
                }),
            });
            await calculation.execute(dataset);
            expect(emitted.pop()).toBe(31);
            for (let edit = 0; edit < 2; edit++) {
                await calculation.execute({ ...dataset, forceCalculate: false, dirtyUnitFeatureMap: {}, dirtyRanges: [
                    { unitId: 'test', sheetId: 'sheet1', range: { startRow: 0, endRow: 0, startColumn: 5, endColumn: 5 } },
                ] });
                expect(emitted.pop()).toBeUndefined();
            }
            await calculation.execute({ ...dataset, forceCalculate: false, dirtyUnitFeatureMap: {}, dirtyRanges: [
                { unitId: 'test', sheetId: 'sheet1', range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 } },
            ] });
            expect(emitted.pop()).toBe(31);
        } finally {
            subscription.unsubscribe();
            client.univer.dispose();
        }
    });

    it.each([null, 2])('invalidates unchanged feature output on removal and restores underlying value %s', async (underlying) => {
        const client = createCommandTestBed({
            id: 'test',
            name: 'Feature output',
            appVersion: '1.0',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['sheet1'],
            sheets: { sheet1: { id: 'sheet1', name: 'Sheet1', cellData: { 0: { 1: { v: underlying } } } } },
        });
        const calculation = client.get(ICalculateFormulaService);
        const features = client.get(IFeatureCalculationManagerService);
        const emitted: unknown[] = [];
        let changed = true;
        const subscription = calculation.executionCompleteListener$.subscribe((data) => {
            emitted.push(data.unitData.test?.sheet1?.getValue(0, 0)?.v);
        });
        const dataset: IFormulaDatasetConfig = {
            formulaData: { test: { sheet1: { 0: { 0: { f: '=B1' } } } } },
            arrayFormulaCellData: {},
            arrayFormulaRange: {},
            forceCalculate: false,
            dirtyRanges: [],
            dirtyNameMap: {},
            dirtyDefinedNameMap: {},
            dirtyUnitFeatureMap: { test: { sheet1: { report: true } } },
            dirtyUnitOtherFormulaMap: {},
        };
        try {
            features.register('test', 'sheet1', 'report', {
                unitId: 'test',
                subUnitId: 'sheet1',
                dependencyRanges: [],
                getDirtyData: () => ({
                    runtimeCellData: { test: { sheet1: new ObjectMatrix({ 0: { 1: { v: 31 } } }) } },
                    dirtyRanges: changed ? { test: { sheet1: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }] } } : {},
                }),
            });
            await calculation.execute(dataset);
            expect(emitted.pop()).toBe(31);
            changed = false;
            await calculation.execute(dataset);
            features.remove('test', 'sheet1', ['report']);
            await calculation.execute({ ...dataset, dirtyUnitFeatureMap: {} });
            expect(emitted.pop()).toBe(underlying ?? 0);
        } finally {
            subscription.unsubscribe();
            client.univer.dispose();
        }
    });

    it('releases one feature registration while another with the same ID still supplies cells on its sheet', async () => {
        const client = createCommandTestBed({
            id: 'test',
            name: 'Feature outputs',
            appVersion: '1.0',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['first', 'second'],
            sheets: {
                first: { id: 'first', name: 'First', rowCount: 10, columnCount: 10 },
                second: { id: 'second', name: 'Second', rowCount: 10, columnCount: 10 },
            },
        });
        const features = client.get(IFeatureCalculationManagerService);
        const calculation = client.get(ICalculateFormulaService);
        const values: unknown[][] = [];
        let secondValue = 12;
        const subscription = calculation.executionCompleteListener$.subscribe((data) => {
            const cells = data.unitData.test?.first;
            values.push([cells?.getValue(0, 4)?.v, cells?.getValue(0, 5)?.v]);
        });
        try {
            for (const [index, owner] of ['first', 'second'].entries()) {
                const column = index + 2;
                features.register('test', owner, 'report', {
                    unitId: 'test',
                    subUnitId: owner,
                    dependencyRanges: [],
                    getDirtyData: () => ({
                        runtimeCellData: { test: { first: new ObjectMatrix({ 0: { [column]: { v: index === 0 ? 11 : secondValue } } }) } },
                        dirtyRanges: { test: { first: [{ startRow: 0, endRow: 0, startColumn: column, endColumn: column }] } },
                    }),
                });
            }
            const dataset: IFormulaDatasetConfig = {
                formulaData: { test: { first: { 0: { 4: { f: '=C1' }, 5: { f: '=D1' } } } } },
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: false,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: { test: { first: { report: true }, second: { report: true } } },
                dirtyUnitOtherFormulaMap: {},
            };
            await calculation.execute(dataset);
            expect(values[values.length - 1]).toEqual([11, 12]);
            secondValue = 13;
            await calculation.execute({ ...dataset, dirtyUnitFeatureMap: { test: { second: { report: true } } } });
            expect(values[values.length - 1]).toEqual([undefined, 13]);
            features.remove('test', 'first', ['report']);
            await calculation.execute({ ...dataset, dirtyUnitFeatureMap: {} });
            expect(values[values.length - 1][0]).toBe(0);
            await calculation.execute({ ...dataset, forceCalculate: true });
            expect(values[values.length - 1]).toEqual([0, 13]);
        } finally {
            subscription.unsubscribe();
            client.univer.dispose();
        }
    });

    it('releases runtime data and rejects without a false completion when writeback throws, then calculates again', async () => {
        const { service, mocks } = createService();
        vi.spyOn(service as unknown as { _executeStep(): Promise<void> }, '_executeStep').mockResolvedValue();
        const data = { ...mocks.runtimeService.getAllRuntimeData(), functionsExecutedState: FormulaExecutedStateType.SUCCESS };
        mocks.runtimeService.getAllRuntimeData.mockReturnValue(data);
        mocks.formulaResultService.applyResult.mockRejectedValueOnce(new Error('Writeback failed'));
        const completed: IAllRuntimeData[] = [];
        service.executionCompleteListener$.subscribe((value) => completed.push(value));
        await expect(service.execute({} as never)).rejects.toThrow('Writeback failed');
        expect(completed).toHaveLength(0);
        expect(mocks.runtimeService.reset).toHaveBeenCalledTimes(2);
        await service.execute({} as never);
        expect(completed).toHaveLength(1);
        expect(mocks.formulaResultService.applyResult).toHaveBeenCalledTimes(2);
    });

    it('applies only dependency metadata for a NOT_EXECUTED completion', async () => {
        const { service, mocks } = createService();
        vi.spyOn(service as unknown as { _executeStep(): Promise<void> }, '_executeStep').mockResolvedValue();
        const data = { ...mocks.runtimeService.getAllRuntimeData(), functionsExecutedState: FormulaExecutedStateType.NOT_EXECUTED };
        mocks.runtimeService.getAllRuntimeData.mockReturnValue(data);
        await service.execute({} as never);
        expect(mocks.formulaResultService.applyResult).not.toHaveBeenCalled();
        expect(mocks.formulaResultService.applyTreeResult).toHaveBeenCalledExactlyOnceWith(data);
    });

    it('replaces filter exclusions for only the requested sheet, including an empty override', async () => {
        const testBed = createFunctionTestBed({
            id: 'test',
            appVersion: '',
            name: 'Book',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['orders', 'summary'],
            sheets: {
                orders: {
                    id: 'orders',
                    name: 'Orders',
                    rowCount: 10,
                    columnCount: 5,
                    rowData: { 4: { hd: BooleanNumber.TRUE } },
                    cellData: {
                        1: { 1: { v: 30 }, 4: { f: '=SUBTOTAL(109,B2:B5)' } },
                        2: { 1: { v: 60 }, 4: { f: '=SUM(B2:B4)' } },
                        3: { 1: { v: 90 } },
                        4: { 1: { v: 5 } },
                    },
                },
                summary: {
                    id: 'summary',
                    name: 'Summary',
                    rowCount: 10,
                    columnCount: 5,
                    cellData: {
                        0: { 0: { f: '=Orders!E2' }, 1: { f: '=SUBTOTAL(109,C2:C3)' } },
                        1: { 2: { v: 10 } },
                        2: { 2: { v: 20 } },
                    },
                },
            },
        }, [
            [IFeatureCalculationManagerService, { useClass: FeatureCalculationManagerService }],
            [IDependencyManagerService, { useClass: DependencyManagerService }],
        ]);
        const injector = testBed.univer.__getInjector();
        testBed.get(IFunctionService).registerExecutors(
            injector.createInstance(Subtotal, FUNCTION_NAMES_MATH.SUBTOTAL),
            injector.createInstance(Sum, FUNCTION_NAMES_MATH.SUM)
        );
        const filter = testBed.get(ISheetRowFilteredService).register(
            (_unitId, sheetId, row) => sheetId === 'orders' && row === 2
        );
        const config: IFormulaDatasetConfig = {
            formulaData: testBed.get(FormulaDataModel).getFormulaData(),
            arrayFormulaCellData: {},
            arrayFormulaRange: {},
            forceCalculate: true,
            dirtyRanges: [],
            dirtyNameMap: {},
            dirtyDefinedNameMap: {},
            dirtyUnitFeatureMap: {},
            dirtyUnitOtherFormulaMap: {},
            rowData: { test: { orders: { 4: { hd: BooleanNumber.TRUE } }, summary: { 1: { filtered: true } } } },
        };
        const calculator = testBed.get(ICalculateFormulaService);
        const values: unknown[][] = [];
        const subscription = calculator.executionCompleteListener$.subscribe(({ unitData }) => {
            const { orders, summary } = unitData.test ?? {};
            values.push([
                orders?.getValue(1, 4)?.v,
                orders?.getValue(2, 4)?.v,
                summary?.getValue(0, 0)?.v,
                summary?.getValue(0, 1)?.v,
            ]);
        });
        try {
            const viewConfig = { ...config, filteredOutRows: { test: { orders: [1] } } };
            await calculator.execute(config);
            await calculator.execute(viewConfig);
            await calculator.execute({ ...viewConfig, filteredOutRows: { test: { orders: [] } } });
            await calculator.execute(config);

            expect(values).toEqual([
                [120, 180, 120, 20],
                [150, 180, 150, 20],
                [180, 180, 180, 20],
                [120, 180, 120, 20],
            ]);
        } finally {
            subscription.unsubscribe();
            filter.dispose();
            testBed.univer.dispose();
        }
    });

    it('retains a queued scalar source when a preceding asynchronous dependency allows its cell to be cleared', async () => {
        const testBed = createFunctionTestBed(undefined, [
            [IFeatureCalculationManagerService, { useClass: FeatureCalculationManagerService }],
            [IDependencyManagerService, { useClass: DependencyManagerService }],
        ]);
        const formula = '=WAITFORVALUE(A1)';
        const cells = new ObjectMatrix<ICellData>({ 0: { 0: { f: '=WAITFORVALUE()' }, 2: { f: formula } } });
        let releaseResult: (value: number) => void = () => {};
        let markStarted: () => void = () => {};
        const delayedValue = new Promise<number>((resolve) => {
            releaseResult = resolve;
        });
        const started = new Promise<void>((resolve) => {
            markStarted = resolve;
        });
        const executor = testBed.univer.__getInjector().createInstance(AsyncCustomFunction, 'WAITFORVALUE');
        executor.calculateCustom = () => {
            markStarted();
            return delayedValue;
        };
        testBed.get(IFunctionService).registerExecutors(executor);
        const service = testBed.get(ICalculateFormulaService);
        let markCompleted: (data: IAllRuntimeData) => void = () => {};
        const completed = new Promise<IAllRuntimeData>((resolve) => {
            markCompleted = resolve;
        });
        const subscription = service.executionCompleteListener$.subscribe(markCompleted);
        try {
            const execution = service.execute({
                allUnitData: { [testBed.unitId]: { [testBed.sheetId]: {
                    ...testBed.sheetData[testBed.sheetId],
                    cellData: cells,
                } } },
                unitSheetNameMap: { [testBed.unitId]: { [testBed.sheetId]: 'Sheet1' } },
                unitStylesData: {},
                formulaData: { [testBed.unitId]: { [testBed.sheetId]: { 0: {
                    0: { f: '=WAITFORVALUE()' },
                    2: { f: formula },
                } } } },
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: true,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
            });
            await started;
            cells.realDeleteValue(0, 2);
            releaseResult(9);
            const [result] = await Promise.all([completed, execution]);
            expect(result.unitData[testBed.unitId]?.[testBed.sheetId]?.getValue(0, 2)?.v).toBe(9);
            expect(result.sourceFormulaData?.[testBed.unitId]?.[testBed.sheetId]?.[0]?.[2]?.f).toBe(formula);
        } finally {
            releaseResult(9);
            subscription.unsubscribe();
            testBed.univer.dispose();
        }
    });

    it('retains an in-flight scalar formula source when its replacement is queued', async () => {
        const testBed = createFunctionTestBed(undefined, [
            [IFeatureCalculationManagerService, { useClass: FeatureCalculationManagerService }],
            [IDependencyManagerService, { useClass: DependencyManagerService }],
        ]);
        const formula = '=WAITFORVALUE()';
        let releaseResult: (value: number) => void = () => {};
        let markStarted: () => void = () => {};
        const delayedValue = new Promise<number>((resolve) => {
            releaseResult = resolve;
        });
        const started = new Promise<void>((resolve) => {
            markStarted = resolve;
        });
        const executor = testBed.univer.__getInjector().createInstance(AsyncCustomFunction, 'WAITFORVALUE');
        executor.calculateCustom = () => {
            markStarted();
            return delayedValue;
        };
        testBed.get(IFunctionService).registerExecutors(executor);
        const service = testBed.get(ICalculateFormulaService);
        const results: IAllRuntimeData[] = [];
        let markCompleted: () => void = () => {};
        const completed = new Promise<void>((resolve) => {
            markCompleted = resolve;
        });
        const subscription = service.executionCompleteListener$.subscribe((data) => {
            results.push(data);
            if (results.length === 2) {
                markCompleted();
            }
        });
        const config: IFormulaDatasetConfig = {
            allUnitData: { [testBed.unitId]: { [testBed.sheetId]: {
                ...testBed.sheetData[testBed.sheetId],
                cellData: new ObjectMatrix<ICellData>({ 0: { 2: { f: formula } } }),
            } } },
            unitSheetNameMap: { [testBed.unitId]: { Sheet1: testBed.sheetId } },
            unitStylesData: {},
            formulaData: { [testBed.unitId]: { [testBed.sheetId]: { 0: { 2: { f: formula } } } } },
            arrayFormulaCellData: {},
            arrayFormulaRange: {},
            forceCalculate: true,
            dirtyRanges: [],
            dirtyNameMap: {},
            dirtyDefinedNameMap: {},
            dirtyUnitFeatureMap: {},
            dirtyUnitOtherFormulaMap: {},
        };
        try {
            const firstExecution = service.execute(config);
            await started;
            const replacementExecution = service.execute({
                ...config,
                formulaData: {},
                allUnitData: { [testBed.unitId]: { [testBed.sheetId]: {
                    ...testBed.sheetData[testBed.sheetId],
                    cellData: new ObjectMatrix<ICellData>({ 0: { 2: { v: 42 } } }),
                } } },
            });
            const pendingFormula = testBed.get(IFormulaCurrentConfigService)
                .getUnitData()[testBed.unitId]?.[testBed.sheetId]
                ?.cellData
                .getValue(0, 2)
                ?.f;
            releaseResult(10);
            await Promise.all([firstExecution, replacementExecution, completed]);
            expect(pendingFormula).toBe(formula);
            expect(results[0].unitData[testBed.unitId]?.[testBed.sheetId]?.getValue(0, 2)?.v).toBe(10);
            expect(results[0].sourceFormulaData?.[testBed.unitId]?.[testBed.sheetId]?.[0]?.[2]?.f).toBe(formula);
            expect(results[1].unitData[testBed.unitId]?.[testBed.sheetId]?.getValue(0, 2)).toBeUndefined();
        } finally {
            releaseResult(10);
            subscription.unsubscribe();
            testBed.univer.dispose();
        }
    });

    it('should execute by cycle and notify progress/completion', async () => {
        const { service, mocks } = createService();
        const executeStepSpy = vi.spyOn(service as any, '_executeStep')
            .mockResolvedValueOnce(true)
            .mockResolvedValueOnce(true);
        mocks.runtimeService.isCycleDependency
            .mockReturnValueOnce(true)
            .mockReturnValueOnce(false);

        const progress: any[] = [];
        const complete: any[] = [];
        const completedPromise = new Promise<void>((resolve) => {
            service.executionCompleteListener$.subscribe(() => resolve());
        });
        service.executionInProgressListener$.subscribe((state) => progress.push(state));
        service.executionCompleteListener$.subscribe((data) => complete.push(data));

        await service.execute({
            formulaData: {},
            arrayFormulaCellData: {},
            arrayFormulaRange: {},
            forceCalculate: true,
            dirtyRanges: [],
            dirtyNameMap: {},
            dirtyDefinedNameMap: {},
            dirtyUnitFeatureMap: {},
            dirtyUnitOtherFormulaMap: {},
            calculationSettings: { unit: { iterativeCalculation: true, maxIterations: 3, maxChange: 0.001 } },
        } as never);
        await completedPromise;

        expect(executeStepSpy).toHaveBeenCalledTimes(1);
        expect(mocks.currentConfigService.load).toHaveBeenCalledTimes(1);
        expect(mocks.runtimeService.setFormulaExecuteStage).toHaveBeenCalledWith(FormulaExecuteStageType.CALCULATION_COMPLETED);
        expect(progress.length).toBeGreaterThanOrEqual(2);
        expect(complete.length).toBe(1);
        expect(mocks.runtimeService.reset).toHaveBeenCalledTimes(2);
    });

    it('should merge array dirty ranges and excluded cells', () => {
        const { service } = createService();
        const result = (service as any)._getArrayFormulaDirtyRangeAndExcludedRange(
            {
                u1: {
                    s1: {
                        0: {
                            1: {
                                startRow: 1,
                                endRow: 2,
                                startColumn: 3,
                                endColumn: 4,
                            },
                        },
                    },
                },
            },
            {
                featureA: {
                    u2: {
                        s2: [
                            { startRow: 7, endRow: 7, startColumn: 8, endColumn: 8 },
                        ],
                    },
                },
            }
        );

        expect(result.dirtyRanges).toEqual([
            {
                unitId: 'u1',
                sheetId: 's1',
                range: { startRow: 1, endRow: 2, startColumn: 3, endColumn: 4 },
            },
            {
                unitId: 'u2',
                sheetId: 's2',
                range: { startRow: 7, endRow: 7, startColumn: 8, endColumn: 8 },
            },
        ]);
        expect(result.excludedCell.u1?.s1?.getValue(0, 1)).toBe(true);
    });

    it('should execute extra apply when array dirty ranges exist', async () => {
        const { service, mocks } = createService();
        const applySpy = vi.spyOn(service as any, '_apply')
            .mockResolvedValueOnce({
                arrayFormulaRange: {
                    u1: {
                        s1: {
                            0: {
                                0: {
                                    startRow: 1,
                                    endRow: 1,
                                    startColumn: 1,
                                    endColumn: 1,
                                },
                            },
                        },
                    },
                },
                runtimeFeatureRange: {},
            })
            .mockResolvedValueOnce({
                arrayFormulaRange: {},
                runtimeFeatureRange: {},
            });

        await (service as any)._executeStep();
        expect(mocks.currentConfigService.loadDirtyRangesAndExcludedCell).toHaveBeenCalledTimes(1);
        expect(applySpy).toHaveBeenNthCalledWith(2, true);
    });

    it('should skip second apply when no dirty range exists', async () => {
        const { service } = createService();
        const applySpy = vi.spyOn(service as any, '_apply').mockResolvedValueOnce({
            arrayFormulaRange: {},
            runtimeFeatureRange: {},
        });

        const result = await (service as any)._executeStep();
        expect(result).toBe(true);
        expect(applySpy).toHaveBeenCalledTimes(1);
    });

    it('should return when apply returns null in execute step', async () => {
        const { service } = createService();
        vi.spyOn(service as any, '_apply').mockResolvedValueOnce(null);

        const result = await (service as any)._executeStep();
        expect(result).toBeUndefined();
    });

    it('should apply trees for feature callbacks and formula execution', async () => {
        const { service, mocks } = createService();
        const resetNode = { resetCalculationState: vi.fn() };
        const featureDirtyData = {
            runtimeCellData: { u: {} },
            dirtyRanges: { u: {} },
        };

        mocks.formulaDependencyGenerator.generate.mockResolvedValueOnce([
            {
                row: 1,
                column: 2,
                rowCount: 20,
                columnCount: 10,
                subUnitId: 'sheet',
                unitId: 'unit',
                formula: '=1',
                nodeData: {
                    node: resetNode,
                    refOffsetX: 0,
                    refOffsetY: 0,
                },
                getDirtyData: null,
                featureId: null,
                formulaId: null,
                refOffsetX: 0,
                refOffsetY: 0,
            },
            {
                row: 3,
                column: 4,
                rowCount: 20,
                columnCount: 10,
                subUnitId: 'sheet',
                unitId: 'unit',
                formula: '=1',
                nodeData: {
                    node: resetNode,
                    refOffsetX: 0,
                    refOffsetY: 0,
                },
                getDirtyData: null,
                featureId: null,
                formulaId: 'formula-id',
                refOffsetX: 1,
                refOffsetY: 2,
            },
            {
                row: 5,
                column: 6,
                rowCount: 20,
                columnCount: 10,
                subUnitId: 'sheet',
                unitId: 'unit',
                nodeData: {
                    node: resetNode,
                    refOffsetX: 0,
                    refOffsetY: 0,
                },
                getDirtyData: () => featureDirtyData,
                featureId: 'feature-id',
                formulaId: null,
                refOffsetX: 0,
                refOffsetY: 0,
            },
        ] as never);

        await (service as any)._apply(false);

        expect(mocks.configService.getConfig).toHaveBeenCalledWith(ENGINE_FORMULA_PLUGIN_CONFIG_KEY);
        expect(mocks.runtimeService.setCurrent).toHaveBeenCalled();
        expect(mocks.interpreter.execute).toHaveBeenCalled();
        expect(mocks.runtimeService.setRuntimeData).toHaveBeenCalledTimes(1);
        expect(mocks.runtimeService.setRuntimeOtherData).toHaveBeenCalledWith('formula-id', 1, 2, expect.anything());
        expect(mocks.runtimeService.setRuntimeFeatureCellData).toHaveBeenCalledWith('feature-id', featureDirtyData.runtimeCellData);
        expect(mocks.runtimeService.setRuntimeFeatureRange).toHaveBeenCalledWith('feature-id', featureDirtyData.dirtyRanges);
        expect(mocks.runtimeService.markedAsSuccessfullyExecuted).toHaveBeenCalledTimes(1);
    });

    it('should use async interpreter branch when node is async', async () => {
        const { service, mocks } = createService();
        const resetNode = { resetCalculationState: vi.fn() };
        mocks.formulaDependencyGenerator.generate.mockResolvedValueOnce([
            {
                row: 1,
                column: 1,
                rowCount: 10,
                columnCount: 10,
                subUnitId: 's',
                unitId: 'u',
                formula: '=1',
                nodeData: {
                    node: resetNode,
                    refOffsetX: 0,
                    refOffsetY: 0,
                },
                getDirtyData: null,
                featureId: null,
                formulaId: null,
                refOffsetX: 0,
                refOffsetY: 0,
            },
        ] as never);
        mocks.interpreter.checkAsyncNode.mockReturnValueOnce(true);

        await (service as any)._apply(false);
        expect(mocks.interpreter.executeAsync).toHaveBeenCalledTimes(1);
    });

    it('should stop apply when stop-state is set', async () => {
        const { service, mocks } = createService();
        mocks.formulaDependencyGenerator.generate.mockResolvedValueOnce([
            {
                row: 1,
                column: 1,
                rowCount: 10,
                columnCount: 10,
                subUnitId: 's',
                unitId: 'u',
                nodeData: null,
                getDirtyData: null,
                featureId: null,
                formulaId: null,
                refOffsetX: 0,
                refOffsetY: 0,
            },
        ] as never);
        mocks.runtimeService.isStopExecution.mockReturnValueOnce(true);
        const completed: any[] = [];
        service.executionCompleteListener$.subscribe((item) => completed.push(item));

        await (service as any)._apply(false);

        expect(mocks.runtimeService.setFormulaExecuteStage).toHaveBeenCalledWith(FormulaExecuteStageType.IDLE);
        expect(mocks.runtimeService.markedAsStopFunctionsExecuted).toHaveBeenCalledTimes(1);
        expect(completed).toEqual([]);
    });

    it('should emit one terminal notification when execution stops', async () => {
        const { service, mocks } = createService();
        mocks.formulaDependencyGenerator.generate.mockResolvedValueOnce([
            {
                row: 1,
                column: 1,
                rowCount: 10,
                columnCount: 10,
                subUnitId: 's',
                unitId: 'u',
                nodeData: null,
                getDirtyData: null,
                featureId: null,
                formulaId: null,
                refOffsetX: 0,
                refOffsetY: 0,
            },
        ] as never);
        mocks.runtimeService.isStopExecution.mockReturnValue(true);
        mocks.runtimeService.getAllRuntimeData.mockReturnValue({
            functionsExecutedState: FormulaExecutedStateType.STOP_EXECUTION,
        } as never);
        const completed: unknown[] = [];
        service.executionCompleteListener$.subscribe((item) => completed.push(item));

        await service.execute({} as never);
        await vi.waitFor(() => expect(mocks.runtimeService.reset).toHaveBeenCalledTimes(2));

        expect(completed).toHaveLength(1);
    });

    it('should mark no-functions-executed when tree list is empty', async () => {
        const { service, mocks } = createService();
        mocks.formulaDependencyGenerator.generate.mockResolvedValueOnce([]);

        await (service as any)._apply(false);
        expect(mocks.runtimeService.markedAsNoFunctionsExecuted).toHaveBeenCalledTimes(1);
    });

    it('should execute formulas with null, reference, scalar and array variants', async () => {
        const { service, mocks } = createService();
        const oneCellArray = {
            isReferenceObject: () => false,
            isArray: () => true,
            getRowCount: () => 1,
            getColumnCount: () => 1,
            getFirstCell: () => ({ getValue: () => 10 }),
        };
        const multiArray = {
            isReferenceObject: () => false,
            isArray: () => true,
            getRowCount: () => 2,
            getColumnCount: () => 2,
            toValue: () => [[1, 2], [3, 4]],
        };
        const scalar = {
            isReferenceObject: () => false,
            isArray: () => false,
            getValue: () => 99,
        };
        const referenceObject = {
            isReferenceObject: () => true,
            toArrayValueObject: () => oneCellArray,
        };

        vi.spyOn(service, 'calculate' as any)
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(referenceObject as never)
            .mockResolvedValueOnce(multiArray as never)
            .mockResolvedValueOnce(scalar as never);

        const result = await service.executeFormulas({
            unit: {
                sheet: {
                    1: {
                        1: ['=A1', '=A2', '=A3', '=A4'],
                    },
                },
            },
        } as never);

        expect(mocks.currentConfigService.loadDataLite).toHaveBeenCalledTimes(1);
        expect(mocks.runtimeService.reset).toHaveBeenCalledTimes(1);
        expect(mocks.runtimeService.setCurrent).toHaveBeenCalledTimes(1);
        expect(result.unit?.sheet?.[1]?.[1]).toEqual([
            { value: null, formula: '=A1' },
            { value: 10, formula: '=A2' },
            { value: [[1, 2], [3, 4]], formula: '=A3' },
            { value: 99, formula: '=A4' },
        ]);
    });

    it('should parse and calculate formula through lexer/parser/interpreter', async () => {
        const { service, mocks } = createService();
        const astNode = { nodeType: 'mock' };

        mocks.lexer.treeBuilder.mockReturnValueOnce(ErrorType.NAME);
        await expect(service.calculate('=BAD()')).resolves.toBeUndefined();

        mocks.lexer.treeBuilder.mockReturnValueOnce({ token: 'ok' });
        mocks.astTreeBuilder.parse.mockReturnValueOnce(null);
        await expect(service.calculate('=A1')).resolves.toBeUndefined();

        mocks.lexer.treeBuilder.mockReturnValueOnce({ token: 'ok2' });
        mocks.astTreeBuilder.parse.mockReturnValueOnce(astNode);
        mocks.interpreter.checkAsyncNode.mockReturnValueOnce(true);
        await service.calculate('=ASYNC()');
        expect(mocks.interpreter.executeAsync).toHaveBeenCalledWith({
            node: astNode,
            refOffsetX: 0,
            refOffsetY: 0,
        });

        mocks.lexer.treeBuilder.mockReturnValueOnce({ token: 'ok3' });
        mocks.astTreeBuilder.parse.mockReturnValueOnce(astNode);
        mocks.interpreter.checkAsyncNode.mockReturnValueOnce(false);
        await service.calculate('=SYNC()');
        expect(mocks.interpreter.execute).toHaveBeenCalledWith({
            node: astNode,
            refOffsetX: 0,
            refOffsetY: 0,
        });
    });

    it('should delegate dependency query APIs after loading lite data', async () => {
        const { service, mocks } = createService();
        await expect(service.getAllDependencyJson()).resolves.toEqual([{ treeId: 1 }]);
        await expect(service.getCellDependencyJson('u', 's', 1, 1)).resolves.toEqual({ treeId: 2 });
        await expect(service.getRangeDependents([])).resolves.toEqual([{ treeId: 3 }]);
        await expect(service.getInRangeFormulas([])).resolves.toEqual([{ treeId: 4 }]);
        await expect(service.getDependentsAndInRangeFormulas([])).resolves.toEqual({ dependents: [], inRanges: [] });
        expect(mocks.currentConfigService.loadDataLite).toHaveBeenCalledTimes(5);
    });
});

describe.each([true, false])('cross-sheet cycle detection with forceCalculate=%s', (forceCalculate) => {
    it.each([
        { f: '=@2025!B:B+A1' },
        { f: '=@2025!B1:B3+A1' },
        { f: '=IF(ISNUMBER(A1),A1,2025!B3)' },
        { f: '=IF(IFERROR(ISNUMBER(A1),FALSE),A1,2025!B3)' },
        { f: '=IFNA(IF(ISNUMBER(A1),A1,NA()),2025!B3)' },
        { f: '=IFS(ISNUMBER(A1),A1,TRUE,2025!B3)' },
        { f: '=SWITCH(ISNUMBER(A1),TRUE,A1,2025!B3)' },
        { f: '=CHOOSE(ISNUMBER(A1)+1,2025!B3,A1)' },
        { f: '=IF(ISNUMBER(A1),A1,2025Q1!B3)' },
        // The qualifier and the conditional can be on different sides of the cycle.
        { f: '=2025!B3/2', backReference: '=IF(ISNUMBER(Sheet1!A1),Sheet1!A1*2,Sheet1!C2)' },
        { f: '=IF(ISNUMBER(A1),A1,2025!B3)', backReference: '=Sheet1!C2*2+0*TODAY()' },
        { f: '=IF(ISNUMBER(A1),A1,2025!B3)+0*SUM(OFFSET(A1,0,0))' },
        { f: '=IF(ISNUMBER(A1),ISFORMULA(2025!B3)*A1,2025!B3)' },
        { f: '=IF(ISNUMBER(A1),A1+MATCH(2,2025!B1:B3,0)-2,2025!B3)' },
        { f: '=IF(ISNUMBER(A1),SUM(--ISFORMULA(2025!A1:B3))*A1,2025!B3)' },
        { f: '=TAKE(2025!B1:B3,A1)', spills: true },
        { f: '=FILTER(2025!B1:B3,2025!A1:A3<=A1)', spills: true, backReference: '=Sheet1!C2*2+0*TODAY()' },
        { f: '=FILTER(2025!B1:B3,2025!A1:A3=A1)', selectsRow: true },
        { f: '=VLOOKUP(A1,2025!A1:B3,2,FALSE)', selectsRow: true },
        { f: '=XLOOKUP(A1,2025!A1:A3,2025!B1:B3)', selectsRow: true, backReference: '=Sheet1!C2*2+0*TODAY()' },
        { f: '=SUMIFS(2025!B1:B3,2025!A1:A3,A1)', selectsRow: true },
        { f: '=INDEX(TRANSPOSE(2025!B1:B3),1,A1)', selectsRow: true },
        { f: '=INDEX(2025!B1:B3,A1)+SUM(OFFSET(A1,0,0))-A1', selectsRow: true },
        { f: '=VLOOKUP(A1,2025!A1:B3,2,FALSE)+SUM(OFFSET(B1,0,0,A1,1))', selectsRow: true },
        { f: '=SUMIFS(2025!B1:B3,2025!A1:A3,A1)+SUM(OFFSET(B1,0,0,1+0,1))', selectsRow: true, backReference: '=Sheet1!C2*2+0*TODAY()' },
    ])('checks the selected input of $f with feedback $backReference', async ({ f, backReference, selectsRow, spills }) => {
        const book = getWorkbookData();
        const name = f.includes('2025Q1!') ? '2025Q1' : '2025';
        const intersection = f.startsWith('=@');
        const initial = intersection ? 3 : 1;
        const total = { f, v: initial };
        const dependent = { f: '=C2*2', v: initial * 2 };
        const feedback = { f: backReference ?? '=Sheet1!C2*2', v: initial * 2 };
        const main = { 1: { 2: total, 3: dependent } };
        const source = { 2: { 1: feedback } };
        book.sheets.sheet1.cellData = { 0: { 0: { v: 1 } }, ...main };
        book.sheetOrder.push('source');
        book.sheets.source = {
            id: 'source',
            name,
            rowCount: 20,
            columnCount: 10,
            cellData: {
                0: { 0: { v: 1 }, 1: { v: 1 } },
                1: { 0: { v: 2 }, 1: { v: 2 } },
                2: { 0: { v: 3 }, ...source[2] },
            },
        };
        const { univer, get, unitId, sheetId, sheetData } = createIndexedFormulaTestBed(book);
        const injector = univer.__getInjector();
        get(IFunctionService).registerExecutors(
            injector.createInstance(If, 'IF'),
            injector.createInstance(Isnumber, 'ISNUMBER'),
            injector.createInstance(Iferror, 'IFERROR'),
            injector.createInstance(Ifna, 'IFNA'),
            injector.createInstance(Na, 'NA'),
            injector.createInstance(Ifs, 'IFS'),
            injector.createInstance(Switch, 'SWITCH'),
            injector.createInstance(Choose, 'CHOOSE'),
            injector.createInstance(Today, 'TODAY'),
            injector.createInstance(Sum, 'SUM'),
            injector.createInstance(Offset, 'OFFSET'),
            injector.createInstance(Vlookup, 'VLOOKUP'),
            injector.createInstance(Xlookup, 'XLOOKUP'),
            injector.createInstance(Sumifs, 'SUMIFS'),
            injector.createInstance(Isformula, 'ISFORMULA'),
            injector.createInstance(Take, 'TAKE'),
            injector.createInstance(Filter, 'FILTER'),
            injector.createInstance(Match, 'MATCH'),
            injector.createInstance(Transpose, 'TRANSPOSE'),
            injector.createInstance(Index, 'INDEX')
        );
        const formulas = { [sheetId]: main, source };
        const config: IFormulaDatasetConfig = {
            formulaData: { [unitId]: formulas },
            allUnitData: { [unitId]: sheetData },
            unitSheetNameMap: { [unitId]: { Sheet1: sheetId, [name]: 'source' } },
            unitStylesData: {},
            arrayFormulaCellData: {},
            arrayFormulaRange: {},
            forceCalculate: false,
            dirtyRanges: [],
            dirtyNameMap: {},
            dirtyDefinedNameMap: {},
            dirtyUnitFeatureMap: {},
            dirtyUnitOtherFormulaMap: {},
        };
        const calculator = get(ICalculateFormulaService);
        let result: IAllRuntimeData;
        const subscription = calculator.executionCompleteListener$.subscribe((data) => {
            result = data;
        });
        try {
            const check = (expected: number) => {
                expect(result.circularReferences).toEqual([]);
                const values = result.unitData[unitId];
                expect(values?.[sheetId]?.getValue(1, 2)?.v).toBe(expected);
                expect(values?.[sheetId]?.getValue(1, 3)?.v).toBe(expected * 2);
                expect(values?.source?.getValue(2, 1)?.v).toBe(expected * 2);
            };
            const edit = async (id: string, index: number, cell: ICellData) => {
                sheetData[id].cellData.setValue(index, index, cell);
                const range = { startRow: index, endRow: index, startColumn: index, endColumn: index };
                await calculator.execute({
                    ...config,
                    arrayFormulaRange: result.arrayFormulaRange,
                    dirtyRanges: [{ unitId, sheetId: id, range }],
                });
                return result;
            };
            await calculator.execute({ ...config, forceCalculate });
            if (forceCalculate) {
                check(initial);
            }
            if (selectsRow || spills) {
                const checkSecondRow = (expected: number) => {
                    check(spills ? 1 : expected);
                    if (spills) {
                        expect(result.arrayFormulaCellData[unitId]?.[sheetId]?.getValue(2, 2)?.v).toBe(expected);
                    }
                };
                await edit(sheetId, 0, { v: 2 });
                checkSecondRow(2);
                await edit('source', 1, { v: 9 });
                checkSecondRow(9);
                expect((await edit(sheetId, 0, { v: 3 })).circularReferences).toHaveLength(2);
                await edit(sheetId, 0, { v: 2 });
                checkSecondRow(9);
                return;
            }
            await edit(sheetId, 0, { v: 5 });
            check(intersection ? 7 : 5);
            if (intersection) {
                await edit('source', 1, { v: 9 });
                check(14);
                // Match SetDependencyController when replacing the selected cell's formula.
                const manager = get(IDependencyManagerService);
                manager.removeFormulaDependency(unitId, 'source', 1, 1);
                config.formulaData[unitId] = { ...formulas, source: { ...source, 1: { 1: feedback } } };
                expect((await edit('source', 1, feedback)).circularReferences).toHaveLength(2);
                manager.removeFormulaDependency(unitId, 'source', 1, 1);
                config.formulaData[unitId] = formulas;
                await edit('source', 1, { v: 11 });
                check(16);
            } else {
                expect((await edit(sheetId, 0, { v: 'off', t: CellValueType.STRING })).circularReferences).toHaveLength(2);
                await edit(sheetId, 0, { v: 7 });
                check(7);
            }
        } finally {
            subscription.unsubscribe();
            univer.dispose();
        }
    });
});

function createOffsetCycleTestBed(f: string, dependentFormula = '=C4*2', initialValue = 20, dependentValue = initialValue * 2, totalRow = 3) {
    const { univer, get, unitId, sheetId, sheetData } = createIndexedFormulaTestBed();
    const calculator = get(ICalculateFormulaService);
    const injector = univer.__getInjector();
    get(IFunctionService).registerExecutors(
        injector.createInstance(Abs, 'ABS'),
        injector.createInstance(Ceiling, 'CEILING'),
        injector.createInstance(DateFunction, 'DATE'),
        injector.createInstance(Sequence, 'SEQUENCE'),
        injector.createInstance(Iferror, 'IFERROR'),
        injector.createInstance(Isnumber, 'ISNUMBER'),
        injector.createInstance(Ifs, 'IFS'),
        injector.createInstance(Switch, 'SWITCH'),
        injector.createInstance(Today, 'TODAY'),
        injector.createInstance(Ifna, 'IFNA'),
        injector.createInstance(ExcelLookup, 'LOOKUP'),
        injector.createInstance(Choosecols, 'CHOOSECOLS'),
        injector.createInstance(Chooserows, 'CHOOSEROWS'),
        injector.createInstance(Sort, 'SORT'),
        injector.createInstance(Unique, 'UNIQUE'),
        injector.createInstance(Round, 'ROUND'),
        injector.createInstance(Drop, 'DROP'),
        injector.createInstance(Sortby, 'SORTBY'),
        injector.createInstance(Take, 'TAKE'),
        injector.createInstance(Transpose, 'TRANSPOSE'),
        injector.createInstance(Mod, 'MOD'),
        injector.createInstance(Power, 'POWER'),
        injector.createInstance(ExcelConcatenate, 'CONCATENATE'),
        injector.createInstance(Vlookup, 'VLOOKUP'),
        injector.createInstance(Xlookup, 'XLOOKUP'),
        injector.createInstance(Xmatch, 'XMATCH'),
        injector.createInstance(Na, 'NA'),
        injector.createInstance(Choose, 'CHOOSE'),
        injector.createInstance(Column, 'COLUMN'),
        injector.createInstance(Columns, 'COLUMNS'),
        injector.createInstance(Row, 'ROW'),
        injector.createInstance(Rows, 'ROWS'),
        injector.createInstance(N, 'N'),
        injector.createInstance(Sumif, 'SUMIF'),
        injector.createInstance(Sumifs, 'SUMIFS'),
        injector.createInstance(Countifs, 'COUNTIFS'),
        injector.createInstance(Averageif, 'AVERAGEIF'),
        injector.createInstance(If, 'IF'),
        injector.createInstance(Index, 'INDEX'),
        injector.createInstance(Match, 'MATCH'),
        injector.createInstance(Offset, 'OFFSET'),
        injector.createInstance(Sum, 'SUM')
    );
    const cells = sheetData[sheetId].cellData;
    const total = { f, v: initialValue };
    const dependent = { f: dependentFormula, v: dependentValue };
    for (const row of [0, 1, 2]) {
        cells.setValue(row, 0, { v: row + 1 });
    }
    cells.setValue(0, 3, { v: 1 });
    cells.setValue(1, 1, { v: 20 });
    cells.setValue(2, 1, { v: 30 });
    cells.setValue(3, 1, dependent);
    cells.setValue(totalRow, 2, total);
    const totals = { [totalRow]: { 2: total } };
    const config: IFormulaDatasetConfig = {
        formulaData: { [unitId]: { [sheetId]: { ...totals, 3: { ...totals[3], 1: dependent } } } },
        allUnitData: { [unitId]: sheetData },
        unitSheetNameMap: { [unitId]: { Sheet1: sheetId } },
        unitStylesData: {},
        arrayFormulaCellData: {},
        arrayFormulaRange: {},
        forceCalculate: false,
        dirtyRanges: [],
        dirtyNameMap: {},
        dirtyDefinedNameMap: {},
        dirtyUnitFeatureMap: {},
        dirtyUnitOtherFormulaMap: {},
    };
    const edit = async (row: number, column: number, v: string | number) => {
        cells.setValue(row, column, { v });
        const range = { startRow: row, endRow: row, startColumn: column, endColumn: column };
        let result: IAllRuntimeData | undefined;
        const subscription = calculator.executionCompleteListener$.subscribe((data) => {
            result = data;
        });
        try {
            await calculator.execute({ ...config, dirtyRanges: [{ unitId, sheetId, range }] });
            if (!result) throw new Error('Missing calculation result');
            return result;
        } finally {
            subscription.unsubscribe();
        }
    };
    return { univer, calculator, cells, unitId, sheetId, config, edit };
}

describe.each([true, false])('OFFSET cycle detection with forceCalculate=%s', (forceCalculate) => {
    it.each([
        '=INDEX(SORTBY(OFFSET(B2:B4,0,0),A1:A3),1)',
        '=INDEX(SORTBY(OFFSET(B2:B4,0,0),A1:A3&"!"),1)',
        '=INDEX(SORTBY(TRANSPOSE(OFFSET(B2:B4,0,0)),TRANSPOSE(A1:A3)),1,1)',
    ])('tracks the selected value and all sort keys for %s', async (formula) => {
        const { univer, calculator, edit, unitId, sheetId, config } = createOffsetCycleTestBed(formula);
        try {
            await calculator.execute({ ...config, forceCalculate });
            const edited = await edit(1, 1, 70);
            expect(edited.circularReferences).toEqual([]);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(70);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(140);
            expect((await edit(0, 0, 4)).unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(30);
            expect((await edit(2, 1, 35)).unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(35);
            expect((await edit(2, 0, 0)).circularReferences).toHaveLength(2);
            const restored = await edit(2, 0, 3);
            expect(restored.circularReferences).toEqual([]);
            expect(restored.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(70);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        '=INDEX(IF(OFFSET(B2:B4,0,0)<0,0,B2),1)',
        '=INDEX(IF(OFFSET(B2:B4,0,0)<0,0,B2),1,1)',
        '=INDEX(ROUND(IF(OFFSET(B2:B4,0,0)<0,0,B2),0),1)',
    ])('uses the indexed IF condition instead of the formula row in %s', async (formula) => {
        const { univer, calculator, edit, unitId, sheetId, config } = createOffsetCycleTestBed(formula);
        try {
            await calculator.execute({ ...config, forceCalculate });
            const edited = await edit(1, 1, 70);
            expect(edited.circularReferences).toEqual([]);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(70);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(140);
            expect((await edit(1, 1, -5)).unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(0);
            expect((await edit(1, 1, 80)).unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(160);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        { f: '=MATCH(D1,INDEX(ROUND(OFFSET(B1:C3,1,0),2),0,1),0)', first: 1, second: 2 },
        { f: '=B2+COLUMNS(IF(A1:A3>0,OFFSET(B2:B4,0,0),0))', first: 21, second: 21 },
    ])('updates a selected range and its dependent in $f', async ({ f, first, second }) => {
        const { univer, calculator, cells, edit, config, unitId, sheetId } = createOffsetCycleTestBed(f, '=IF(A1=1,B2/10,C4*2)', first, 2);
        try {
            cells.setValue(0, 3, { v: 20 });
            await calculator.execute({ ...config, forceCalculate });
            await edit(0, 3, 30);
            const updated = await edit(0, 0, 2);
            expect(updated.circularReferences).toEqual([]);
            expect(updated.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(second);
            expect(updated.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(second * 2);
            expect((await edit(0, 0, 1)).unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(2);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        '=INDEX(IF(A2:A4>0,OFFSET(B2,0,0,3),0)*A1:A3,D1)',
        '=XLOOKUP(D1,A1:A3,IF(A2:A4>0,OFFSET(B2,0,0,3),0)*A1:A3)',
    ])('detects feedback outside the formula row and recovers after the next edit in %s', async (formula) => {
        const { univer, calculator, cells, edit, config, unitId, sheetId } = createOffsetCycleTestBed(formula, '=C2+10', 20, 30, 1);
        try {
            cells.setValue(3, 0, { v: 4 });
            await calculator.execute({ ...config, forceCalculate });
            expect((await edit(0, 3, 2)).unitData[unitId]?.[sheetId]?.getValue(1, 2)?.v).toBe(60);
            const changed = await edit(2, 1, 90);
            expect(changed.circularReferences).toEqual([]);
            expect(changed.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(190);
            expect((await edit(0, 3, 3)).circularReferences).toHaveLength(2);
            const restored = await edit(0, 3, 1);
            expect(restored.circularReferences).toEqual([]);
            expect(restored.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(30);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        '=INDEX(IF(A1:A3>0,OFFSET(B2,0,0,3),0)*A1:A3,D1)',
        '=INDEX(CHOOSECOLS(ROUND(OFFSET(A1:B3,1,0),2),2)*A1:A3,D1)',
        '=INDEX(CHOOSEROWS(TRANSPOSE(OFFSET(A1:B3,1,0)),2)*TRANSPOSE(A1:A3),1,D1)',
        '=INDEX(SORT(TRANSPOSE(OFFSET(A1:B3,1,0)),1,1,TRUE),2,D1)*D1',
        '=INDEX(UNIQUE(TRANSPOSE(OFFSET(A1:B3,1,0)),TRUE),2,D1)*D1',
    ])('enters and leaves a cycle when the selected position changes in %s', async (formula) => {
        const { univer, calculator, cells, edit, config, unitId, sheetId } = createOffsetCycleTestBed(formula);
        try {
            cells.setValue(3, 0, { v: 4 });
            await calculator.execute({ ...config, forceCalculate });
            const second = await edit(0, 3, 2);
            expect(second.circularReferences).toEqual([]);
            expect(second.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(60);
            expect(second.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(120);
            expect((await edit(0, 3, 3)).circularReferences).toHaveLength(2);
            const first = await edit(0, 3, 1);
            expect(first.circularReferences).toEqual([]);
            expect(first.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(40);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        { f: '=INDEX(IF(OFFSET(B2:B4,0,0)<0,0,B2)*1.2,1)', expected: 84, calls: 0 },
        { f: '=IF(A1=1,INDEX(IF(OFFSET(B2:B4,0,0)<0,0,B2),1),SUM(RANDARRAY(2,1,1,1,TRUE)))', expected: 70, calls: 0 },
        { f: '=INDEX(IF(OFFSET(B2:B4,0,0)<0,0,B2),1)+SUM(RANDARRAY(1,1,1,1,TRUE))', expected: 71, calls: 1 },
    ])('recalculates the indexed condition without replaying volatile calls in $f', async ({ f, expected, calls }) => {
        const { univer, calculator, edit, config, unitId, sheetId } = createOffsetCycleTestBed(f);
        const injector = univer.__getInjector();
        const rand = injector.createInstance(Randarray, 'RANDARRAY');
        const calculate = vi.spyOn(rand, 'calculate');
        injector.get(IFunctionService).registerExecutors(rand);
        try {
            await calculator.execute({ ...config, forceCalculate });
            calculate.mockClear();
            const result = await edit(1, 1, 70);
            expect(result.circularReferences).toEqual([]);
            expect(result.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(expected);
            expect(result.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(expected * 2);
            expect(calculate).toHaveBeenCalledTimes(calls);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        '=INDEX(SORTBY(A1:A3,OFFSET(B2:B4,0,0)),1)',
        '=INDEX(CHOOSECOLS(OFFSET(A1:B3,1,0),2),1)',
        '=IFERROR(INDEX(ROUND(OFFSET(B2:B4,0,0),2),1),B4)',
        '=SUMIFS(IF(A1:A3>0,OFFSET(B2:B4,0,0),0),A1:A3,1)',
        '=INDEX(IF(OFFSET(B2:B4,0,0)<0,0,B2),3)',
    ])('keeps the cycle when the calculation consumes the dependent in %s', async (formula) => {
        const { univer, calculator, edit, config } = createOffsetCycleTestBed(formula);
        try {
            await calculator.execute({ ...config, forceCalculate });
            expect((await edit(1, 1, 70)).circularReferences).toHaveLength(2);
        } finally {
            univer.dispose();
        }
    });

    it.each(['H2:H3', '{12,22}'])('checks indexed criteria in order and updates dependents for %s', async (criteria) => {
        const formula = `=SUM(SUMIFS(F2:F4,A2:A4,2,OFFSET(B2:B4,0,1),${criteria}))`;
        const { univer, calculator, cells, edit, unitId, sheetId, config } = createOffsetCycleTestBed(formula, '=C4*2', 20, 40);
        try {
            cells.setValue(3, 0, { v: 4 });
            cells.setValue(1, 2, { v: 12 });
            cells.setValue(2, 2, { v: 22 });
            cells.setValue(1, 5, { v: 20 });
            cells.setValue(1, 7, { v: 12 });
            cells.setValue(2, 7, { v: 22 });
            await calculator.execute({ ...config, forceCalculate });
            const edited = await edit(1, 5, 45);
            expect(edited.circularReferences).toEqual([]);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(45);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(90);
            expect((await edit(3, 0, 2)).circularReferences).toHaveLength(1);
            expect((await edit(3, 0, 4)).circularReferences).toEqual([]);
            const restored = await edit(1, 2, 5);
            expect(restored.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(0);
            expect(restored.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(0);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        '=F2+SUMIF(A2:A4,2,OFFSET(B2:B4,0,1))',
        '=F2+SUM(SUMIFS(OFFSET(B2:B4,0,1),A2:A4,2,A2:A4,{2,3}))',
    ])('writes a checked scalar when the target range overlaps its cell in %s', async (formula) => {
        const { univer, calculator, cells, edit, unitId, sheetId, config } = createOffsetCycleTestBed(formula, '=C4*2', 32);
        try {
            cells.setValue(3, 0, { v: 4 });
            cells.setValue(1, 2, { v: 12 });
            cells.setValue(1, 5, { v: 20 });
            await calculator.execute({ ...config, forceCalculate });
            const edited = await edit(1, 5, 45);
            expect(edited.circularReferences).toEqual([]);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(57);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(114);
            expect((await edit(3, 0, 2)).circularReferences).toHaveLength(1);
        } finally {
            univer.dispose();
        }
    });

    it('keeps an earlier read circular when later indexed criteria exclude it', async () => {
        const formula = '=SUM(COUNTIFS(OFFSET(B2:B4,0,1),">0",A2:A4,H2:H3))';
        const { univer, calculator, cells, edit, config } = createOffsetCycleTestBed(formula);
        try {
            cells.setValue(3, 0, { v: 4 });
            cells.setValue(1, 7, { v: 2 });
            cells.setValue(2, 7, { v: 3 });
            await calculator.execute({ ...config, forceCalculate });
            expect((await edit(1, 2, 12)).circularReferences).toHaveLength(1);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        { formula: '=SUMIFS(F2:F4,A2:A4,2,OFFSET(B2:B4,0,1),">0")', expected: 20 },
        { formula: '=COUNTIFS(A2:A4,2,OFFSET(B2:B4,0,1),">0")', expected: 1 },
    ])('tracks later criteria only for rows matching earlier criteria in $formula', async ({ formula, expected }) => {
        const { univer, calculator, cells, edit, unitId, sheetId, config } = createOffsetCycleTestBed(formula, '=C4*2', expected);
        try {
            cells.setValue(3, 0, { v: 4 });
            cells.setValue(1, 2, { v: 12 });
            cells.setValue(1, 5, { v: 20 });
            await calculator.execute({ ...config, forceCalculate });
            const edited = await edit(1, 2, 0);
            expect(edited.circularReferences).toEqual([]);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(0);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(0);
            expect((await edit(3, 0, 2)).circularReferences).toHaveLength(1);
            expect((await edit(3, 0, 4)).circularReferences).toEqual([]);
            const restored = await edit(1, 2, 12);
            expect(restored.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(expected);
            expect(restored.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(expected * 2);
        } finally {
            univer.dispose();
        }
    });

    it('keeps the first criterion circular even when a later one excludes the row', async () => {
        const { univer, calculator, cells, edit, config } = createOffsetCycleTestBed('=COUNTIFS(OFFSET(B2:B4,0,1),">0",A2:A4,2)');
        try {
            cells.setValue(3, 0, { v: 4 });
            await calculator.execute({ ...config, forceCalculate });
            expect((await edit(1, 2, 12)).circularReferences).toHaveLength(1);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        '=SUM(OFFSET(B2:B4,0,0))',
        '=SUM(OFFSET(B2,0,0,3*ROW(1:1),1))',
        '=TODAY()*0+SUM(OFFSET(B2:B4,0,0))',
        '=SUM(OFFSET(B2:B4,0,0))+TODAY()*0',
    ])('follows the selected branch in another member of the cycle for %s', async (formula) => {
        const { univer, calculator, edit, unitId, sheetId, config } = createOffsetCycleTestBed(
            formula,
            '=IF(ISNUMBER(A1),A1,C4*2)',
            51,
            1
        );
        try {
            await calculator.execute({ ...config, forceCalculate });
            const first = await edit(1, 1, 70);
            expect(first.circularReferences).toEqual([]);
            expect(first.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(101);
            expect((await edit(0, 0, 'text')).circularReferences).toHaveLength(2);
            const restored = await edit(0, 0, 2);
            expect(restored.circularReferences).toEqual([]);
            expect(restored.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(102);
            expect((await edit(2, 1, 40)).unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(112);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        ['=SUM(OFFSET(B2:B4,0,0))', '=IFS(D1=1,A1,TRUE,C4)'],
        ['=SUM(OFFSET(B2:B4,0,0))', '=SWITCH(D1,1,A1,C4)'],
        ['=SUM(B2:B4)', '=IFS(D1=1,OFFSET(A1,0,0),TRUE,C4)'],
        ['=SUM(B2:B4)', '=SWITCH(D1,1,OFFSET(A1,0,0),C4)'],
    ])('reads only the selected result reference in %s with %s', async (total, dependent) => {
        const { univer, calculator, edit, config, unitId, sheetId } = createOffsetCycleTestBed(total, dependent, 51, 1);
        try {
            await calculator.execute({ ...config, forceCalculate });
            const edited = await edit(1, 1, 70);
            expect(edited.circularReferences).toEqual([]);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(101);
            expect((await edit(0, 3, 2)).circularReferences).toHaveLength(2);
            const restored = await edit(0, 3, 1);
            expect(restored.circularReferences).toEqual([]);
            expect(restored.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(101);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        ['=SUM(B2:B4)', '=IFS(D1=1,OFFSET(A1,0,0),TRUE,C4*2)'],
        ['=SUM(B2:B4)', '=SWITCH(D1,1,OFFSET(A1,0,0),C4*2)'],
        ['=SUM(OFFSET(B2:B4,0,0))', '=IFS(D1=1,A1,TRUE,C4*2)'],
        ['=SUM(OFFSET(B2:B4,0,0))', '=SWITCH(D1,1,A1,C4*2)'],
        ['=SUM(OFFSET(B2:B4,0,0))', '=IFS(D1=1,A1,TRUE,ABS(C4))'],
        ['=SUM(OFFSET(B2:B4,0,0))', '=SWITCH(D1,1,A1,ISNUMBER(C4))'],
        ['=SUM(OFFSET(B2:B4,0,0))', '=IFS(D1=1,A1,C4,0)'],
        ['=SUM(OFFSET(B2:B4,0,0))', '=SWITCH(D1,1,A1,C4,0)'],
        ['=IFS(D1=1,B2,D1=2,B3,TRUE,SUM(OFFSET(B2:B4,0,0)))', '=C4*2'],
        ['=IFS(D1=1,B2,D1=2,B3,SUM(OFFSET(B2:B4,0,0))>0,0)', '=C4*2'],
        ['=SWITCH(D1,1,B2,2,B3,SUM(OFFSET(B2:B4,0,0)),0)', '=C4*2'],
        ['=SWITCH(D1,1,B2,2,B3,SUM(OFFSET(B2:B4,0,0)))', '=C4*2'],
    ])('tracks evaluated expressions and selector reads in %s with %s', async (total, dependent) => {
        const { univer, calculator, edit, config } = createOffsetCycleTestBed(total, dependent);
        try {
            await calculator.execute({ ...config, forceCalculate });
            expect((await edit(1, 1, 70)).circularReferences).toHaveLength(2);
            expect((await edit(0, 3, 2)).circularReferences).toHaveLength(2);
            expect((await edit(0, 3, 1)).circularReferences).toHaveLength(2);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        '=SUMIFS(C2:C4,A2:A4,"<"&TODAY())',
        '=SUMIF(A2:A4,"<"&TODAY(),C2:C4)',
        '=LOOKUP(TODAY(),A2:A4,C2:C4)',
    ])('checks only selected cells during a single evaluation of %s', async (dependent) => {
        const { univer, calculator, cells, edit, unitId, sheetId, config } = createOffsetCycleTestBed('=SUM(OFFSET(B2:B4,0,0))', dependent, 51, 1);
        try {
            cells.setValue(3, 0, { v: 2958465 });
            cells.setValue(1, 2, { v: 0 });
            cells.setValue(2, 2, { v: 1 });
            await calculator.execute({ ...config, forceCalculate });
            const edited = await edit(1, 1, 70);
            expect(edited.circularReferences).toEqual([]);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(101);
            expect((await edit(3, 0, 4)).circularReferences).toHaveLength(2);
            const restored = await edit(3, 0, 2958465);
            expect(restored.circularReferences).toEqual([]);
            expect(restored.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(101);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        '=IF(B2>0,1,MAP(C4,LAMBDA(x,x)))',
        '=IF(B2>0,1,SUM(RANDARRAY(2,1))+C4)',
        '=IFERROR(IF(B2>0,1,NA()),SUM(RANDARRAY(2,1))+C4)',
        '=IFNA(IF(B2>0,1,NA()),MAP(C4,LAMBDA(x,x)))',
        '=CHOOSE(IF(B2>0,1,2),1,SUM(RANDARRAY(2,1))+C4)',
    ])('does not probe an inactive array branch of %s', async (dependent) => {
        const { univer, calculator, edit, unitId, sheetId, config } = createOffsetCycleTestBed('=SUM(OFFSET(B2:B4,0,0))', dependent, 51, 1);
        const injector = univer.__getInjector();
        const map = injector.createInstance(MapFunction, 'MAP');
        const rand = injector.createInstance(Randarray, 'RANDARRAY');
        const mapCalls = vi.spyOn(map, 'calculate');
        const randCalls = vi.spyOn(rand, 'calculate');
        injector.get(IFunctionService).registerExecutors(map, rand);
        try {
            await calculator.execute({ ...config, forceCalculate });
            const edited = await edit(1, 1, 70);
            expect(edited.circularReferences).toEqual([]);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(101);
            expect(mapCalls).not.toHaveBeenCalled();
            expect(randCalls).not.toHaveBeenCalled();
            expect((await edit(1, 1, 0)).circularReferences).toHaveLength(2);
            expect((await edit(1, 1, 70)).circularReferences).toEqual([]);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        '=IF(A2<TODAY(),TAKE(C2:C4,2),1)',
        '=IF(A2<TODAY(),TAKE(C2:C4+0,2),1)',
        '=IF(A2<3,LET(v,C2:C4,TAKE(v,2)),1)',
        '=IF(A2<TODAY(),IF(ISNUMBER(B2),C2:C3,C4),1)',
    ])('does not commit a multi-cell branch of %s as a checked scalar', async (dependent) => {
        const { univer, calculator, cells, edit, unitId, sheetId, config } = createOffsetCycleTestBed(
            '=SUM(OFFSET(B2:B4,0,0))',
            dependent,
            51,
            1
        );
        try {
            cells.setValue(1, 2, { v: 1 });
            cells.setValue(2, 2, { v: 2 });
            await calculator.execute({ ...config, forceCalculate });
            const array = await edit(1, 1, 70);
            expect(array.circularReferences).toHaveLength(2);
            expect(array.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBeUndefined();
            const scalar = await edit(1, 0, 2958465);
            expect(scalar.circularReferences).toEqual([]);
            expect(scalar.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(101);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        { dependent: '=LET(x,B2,IF(x>0,1,C4))', trigger: 0 },
        { dependent: '=IF(B2>0,1,LET(z,C4,z*2))', trigger: 0 },
        { dependent: '=IF(ISNUMBER(B2),1,C4-TODAY())', trigger: 'off' },
        { dependent: '=IFERROR(IF(B2>0,C2:C3,C4),1+TODAY()*0)', trigger: 0 },
        { dependent: '=IFNA(IF(B2>0,1,NA()),C4-TODAY())', trigger: 0 },
    ])('tracks only the active branch of $dependent across source edits', async ({ dependent, trigger }) => {
        const { univer, calculator, edit, unitId, sheetId, config } = createOffsetCycleTestBed('=SUM(OFFSET(A2:A4,0,1))', dependent, 51, 1);
        try {
            await calculator.execute({ ...config, forceCalculate });
            const edited = await edit(1, 1, 70);
            expect(edited.circularReferences).toEqual([]);
            expect(edited.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(101);
            expect((await edit(1, 1, trigger)).circularReferences).toHaveLength(2);
            const restored = await edit(1, 1, 80);
            expect(restored.circularReferences).toEqual([]);
            expect(restored.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(111);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        ['=SUM(OFFSET(B2:B4,0,0))', '=IF(TODAY()>0,A1,C4*2)'],
        ['=SUM(OFFSET(B2,0,0,3*ROW(1:1),1))', '=IF(A1<3,A1,C4*2+TODAY())'],
    ])('retains the cached peers of a volatile branch in %s', async (total, dependent) => {
        const { univer, calculator, edit, unitId, sheetId, config } = createOffsetCycleTestBed(total, dependent, 51, 1);
        let initial: IAllRuntimeData | undefined;
        const subscription = calculator.executionCompleteListener$.subscribe((data) => {
            initial = data;
        });
        try {
            await calculator.execute({ ...config, forceCalculate });
            expect(initial?.circularReferences).toEqual([]);
            const first = await edit(1, 1, 70);
            expect(first.circularReferences).toEqual([]);
            expect(first.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(101);
            expect((await edit(2, 1, 45)).unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(116);
        } finally {
            subscription.unsubscribe();
            univer.dispose();
        }
    });

    it.each([
        { f: '=IF(A1<=3,INDEX(OFFSET(B2:B4,0,0),A1,1),RANDARRAY(1,1))', calls: 0 },
        { f: '=INDEX(OFFSET(B2,0,0,3*ROW(1:1),1),A1)+RANDARRAY(1,1)*0', calls: 1 },
    ])('executes only selected scalar array calls in $f', async ({ f, calls }) => {
        const { univer, calculator, edit, config, unitId, sheetId } = createOffsetCycleTestBed(f);
        const injector = univer.__getInjector();
        const rand = injector.createInstance(Randarray, 'RANDARRAY');
        const calculate = vi.spyOn(rand, 'calculate');
        injector.get(IFunctionService).registerExecutors(rand);
        try {
            await calculator.execute({ ...config, forceCalculate });
            calculate.mockClear();
            const result = await edit(1, 1, 70);
            expect(result.circularReferences).toEqual([]);
            expect(result.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(70);
            expect(calculate).toHaveBeenCalledTimes(calls);
            expect((await edit(0, 0, 2)).unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(30);
            expect((await edit(0, 0, 3)).circularReferences).toHaveLength(2);
            expect((await edit(0, 0, 1)).circularReferences).toEqual([]);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        { dependent: '=IF(RAND()>=0,A1+RAND()*0,C4*2)', calls: 2 },
        { dependent: '=IF(ISNUMBER(B2),A1+RAND()*0,C4+RAND())', calls: 1 },
        { dependent: '=INDEX(IFERROR(C2:C4+RAND()*0,0),1)', calls: 1 },
    ])('uses each selected volatile call once in $dependent', async ({ dependent, calls }) => {
        const { univer, calculator, cells, edit, config, unitId, sheetId } = createOffsetCycleTestBed(
            '=SUM(OFFSET(B2:B4,0,0))',
            dependent,
            51,
            1
        );
        const injector = univer.__getInjector();
        const rand = injector.createInstance(Rand, 'RAND');
        const calculate = vi.spyOn(rand, 'calculate');
        injector.get(IFunctionService).registerExecutors(rand);
        try {
            cells.setValue(1, 2, { v: 1 });
            await calculator.execute({ ...config, forceCalculate });
            calculate.mockClear();
            const result = await edit(1, 1, 70);
            expect(result.circularReferences).toEqual([]);
            expect(result.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(101);
            expect(calculate).toHaveBeenCalledTimes(calls);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        { left: 'Amount', right: 'Amount+B4', expected: 161 },
        { left: 'Amount+E4', right: 'Amount', expected: 161 },
        { left: 'Amount', right: 'Amount+C4', expected: 211 },
        { left: 'Amount+F4', right: 'Amount', expected: 251 },
    ])('resolves both selected branches ($left, $right) before reporting a cycle', async ({ left, right, expected }) => {
        const { univer, calculator, edit, unitId, sheetId, config, cells } = createOffsetCycleTestBed(
            '=SUM(OFFSET(B2:B4,0,0))',
            `=IF(A1<3,${left},C4+F4)`,
            52,
            2
        );
        const injector = univer.__getInjector();
        injector.get(IDefinedNamesService).registerDefinedName(unitId, {
            id: 'amount',
            name: 'Amount',
            formulaOrRefString: 'Sheet1!$A$2',
        });
        cells.setValue(1, 4, { v: 40 });
        cells.setValue(2, 4, { v: 50 });
        const additional = [`=IF(A1<3,${right},C4+F4)`, '=SUM(OFFSET(E2:E4,0,0))', '=C4+F4'];
        additional.forEach((f, i) => {
            const cell = { f, v: 0 };
            cells.setValue(3, i + 4, cell);
            config.formulaData[unitId]![sheetId]![3]![i + 4] = cell;
        });
        try {
            await calculator.execute({ ...config, forceCalculate });
            const updated = await edit(1, 0, 7);
            expect(updated.circularReferences).toEqual([]);
            expect(updated.unitData[unitId]?.[sheetId]?.getValue(3, 6)?.v).toBe(expected);
            expect((await edit(0, 0, 3)).circularReferences).toHaveLength(4);
            const restored = await edit(0, 0, 1);
            expect(restored.circularReferences).toEqual([]);
            expect(restored.unitData[unitId]?.[sheetId]?.getValue(3, 6)?.v).toBe(expected);
        } finally {
            univer.dispose();
        }
    });

    it('tracks the selector of a dynamic reference under implicit intersection', async () => {
        const { univer, calculator, edit, unitId, sheetId, config } = createOffsetCycleTestBed(
            '=@INDEX(OFFSET(B2:B4,0,0),A1,1)+FixedAmount',
            '=C4*2',
            22
        );
        univer.__getInjector().get(IDefinedNamesService).registerDefinedName(unitId, {
            id: 'amount',
            name: 'FixedAmount',
            formulaOrRefString: 'Sheet1!$A$2',
        });
        try {
            await calculator.execute({ ...config, forceCalculate });
            const check = async (row: number, column: number, input: number, expected: number) => {
                const result = await edit(row, column, input);
                const data = result.unitData[unitId]?.[sheetId];
                expect(result.circularReferences).toEqual([]);
                expect(data?.getValue(3, 2)?.v).toBe(expected);
                expect(data?.getValue(3, 1)?.v).toBe(expected * 2);
            };
            await check(1, 1, 70, 72);
            await check(0, 0, 2, 32);
            await check(2, 1, 45, 47);
            await check(1, 0, 1, 46);
            await check(0, 0, 1, 71);
            expect((await edit(0, 0, 3)).circularReferences).toHaveLength(2);
            await check(0, 0, 2, 46);
        } finally {
            univer.dispose();
        }
    });

    it('preserves ordinary INDEX cycle resolution with a defined name in the dependent', async () => {
        const { univer, calculator, edit, unitId, sheetId, config } = createOffsetCycleTestBed(
            '=INDEX(B2:B4,1)',
            '=IF(ISNUMBER(C4),C4*2,LastPayment)'
        );
        univer.__getInjector().get(IDefinedNamesService).registerDefinedName(unitId, {
            id: 'payment',
            name: 'LastPayment',
            formulaOrRefString: 'Sheet1!$A$1',
        });
        try {
            await calculator.execute({ ...config, forceCalculate });
            const result = await edit(1, 1, 70);
            expect(result.circularReferences).toEqual([]);
            expect(result.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(70);
            expect(result.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(140);
        } finally {
            univer.dispose();
        }
    });

    it('executes a replacement function only when calculating its value', async () => {
        class ReplacementAbs extends Abs {}
        const { univer, calculator, edit, unitId, sheetId, config } = createOffsetCycleTestBed(
            '=INDEX(OFFSET(B2:B4,0,0),1)',
            '=ABS(C4)*2'
        );
        const injector = univer.__getInjector();
        const replacement = injector.createInstance(ReplacementAbs, 'ABS');
        const calculate = vi.spyOn(replacement, 'calculate');
        injector.get(IFunctionService).registerExecutors(replacement);
        try {
            await calculator.execute({ ...config, forceCalculate });
            calculate.mockClear();
            const result = await edit(1, 1, 70);
            expect(result.circularReferences).toEqual([]);
            expect(result.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(140);
            expect(calculate).toHaveBeenCalledTimes(1);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        { f: '=B2+ROWS(OFFSET(B2,0,0,3*ROW(1:1),1))', addend: 3 },
        { f: '=B2+ROWS(OFFSET(B2,0,0,ROW(1:1)*3,1))', addend: 3 },
        { f: '=B2+COLUMNS(OFFSET(B2,0,0,3*ROW(1:1),1))', addend: 1 },
    ])('reads dimensions without reading the values in %s', async ({ f, addend }) => {
        const { univer, calculator, edit, unitId, sheetId, config } = createOffsetCycleTestBed(f, undefined, 20 + addend);
        try {
            await calculator.execute({ ...config, forceCalculate });
            const result = await edit(1, 1, 70);
            expect(result.circularReferences).toEqual([]);
            expect(result.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(70 + addend);
            expect(result.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe((70 + addend) * 2);
        } finally {
            univer.dispose();
        }
    });

    it.each([
        { f: '=INDEX(OFFSET(B2:B4,0,0),D1)+N("RANDARRAY()")' },
        { f: '=INDEX(OFFSET(B2,0,0,3*ROW(1:1),1),D1,1)+SUMIF(A1:A3,">1",A1:A3)', addend: 5, updated: 10 },
        { f: '=INDEX(OFFSET(B2,0,0,3*ROW(1:1),1),D1,1)+AVERAGEIF(A1:A3,">1",A1:A3)', addend: 2.5, updated: 5 },
        { f: '=SUM(OFFSET(B2,MATCH(D1,A1:A3,0)-1,0))' },
        { f: '=IF(D1=1,B2,IF(D1=2,B3,SUM(OFFSET(B2,0,0,ROW(1:1)+2,1))))' },
        { f: '=INDEX(OFFSET(B2,0,0,ROW(1:1)*3,1),D1,1)' },
        { f: '=INDEX(OFFSET(B2,0,0,3*ROW(1:1),1),D1,1)' },
        { f: '=INDEX(OFFSET(B2,0,0,ROW(1:1)*2+1,1),D1,1)' },
        { f: '=INDEX(OFFSET(B2,0,0,ROW(1:1)+2,1),D1,1)', dependent: '=C4*2+TODAY()*0' },
        { f: '=INDEX(OFFSET(B2:B4,0,0),D1)+SUM(OFFSET(A1,0,0,2*ROW(1:1),1))', addend: 3 },
        { f: '=INDEX(OFFSET(B2:B4,0,0),D1)+SUM(OFFSET(A1,0,0,ROW(1:1)*2,1))', addend: 3 },
        { f: '=INDEX(OFFSET(B2:B4,0,0),D1,1)' },
        { f: '=INDEX(OFFSET(B2:B4,0,0)+0,D1,1)' },
        { f: '=INDEX(TRANSPOSE(OFFSET(B2:B4,0,0)),1,D1)' },
        { f: '=INDEX(ABS(OFFSET(B2:B4,0,0)),D1,1)' },
        { f: '=INDEX(DATE(1900,1,OFFSET(B2:B4,0,0)),D1,1)' },
        { f: '=INDEX(CEILING(7,OFFSET(B2:B4,0,0)),D1,1)' },
        { f: '=INDEX(IF(SEQUENCE(3),OFFSET(B2:B4,0,0),0),D1,1)' },
        { f: '=INDEX(IFERROR(OFFSET(B2:B4,0,0),0),D1,1)' },
        { f: '=INDEX(IFNA(OFFSET(B2:B4,0,0),0),D1,1)' },
        { f: '=INDEX(OFFSET(B2:B4,0,0)^1,D1,1)' },
        { f: '=INDEX(MOD(OFFSET(B2:B4,0,0),1000),D1,1)' },
        { f: '=INDEX(POWER(1,OFFSET(B2:B4,0,0))+OFFSET(B2:B4,0,0)-1,D1,1)' },
        { f: '=INDEX(OFFSET(B2:B4,0,0)&"",D1,1)+0' },
        { f: '=INDEX(TRANSPOSE(OFFSET(B2:B4,0,0)*1+0),1,D1)' },
        { f: '=INDEX(OFFSET(B2:B4,0,0)+A1:A3-A1:A3,D1,1)' },
        { f: '=INDEX(A1:A3+OFFSET(B2:B4,0,0)-A1:A3,D1,1)' },
        { f: '=INDEX(OFFSET(B2:B4,0,0,,1),D1,1)' },
        { f: '=INDEX(B2:B3,MATCH(IF(D1=1,B2,IF(D1=2,B3,999)),OFFSET(B2:B4,0,0),0),1)' },
        { f: '=CHOOSE(D1,B2,B3,SUM(OFFSET(B2:B4,0,0)))' },
        { f: '=IFS(D1=1,B2,D1=2,B3,TRUE,OFFSET(B4,0,0))' },
        { f: '=SWITCH(D1,1,B2,2,B3,OFFSET(B4,0,0))' },
        { f: '=IFS(D1=1,B2,D1=2,B3,TRUE,INDEX(OFFSET(B2:B4,0,0),3,1))' },
        { f: '=SWITCH(D1,1,B2,2,B3,3,INDEX(OFFSET(B2:B4,0,0),3,1))' },
        { f: '=IFS(D1=1,B2,D1=2,B3,TRUE,INDEX(ABS(OFFSET(B2:B4,0,0)),D1))' },
        { f: '=IF(ISNUMBER(IF(D1=3,"",D1)),IF(D1=1,B2,B3),SUM(OFFSET(B2:B4,0,0)))' },
        { f: '=IFERROR(ISNUMBER(B2),SUM(OFFSET(B2:B4,0,0)))+IF(D1=1,B2,IF(D1=2,B3,B4))-1' },
        { f: '=IFERROR(CHOOSE(D1-1,B3,SUM(OFFSET(B2:B4,0,0))),B2)' },
        { f: '=IFERROR(CHOOSE(IF(D1=1,3,D1-1),B3,SUM(OFFSET(B2:B4,0,0))),B2)' },
        { f: '=IFERROR(CHOOSE(IF(D1=1,"bad",D1-1),B3,SUM(OFFSET(B2:B4,0,0))),B2)' },
        { f: '=IFNA(CHOOSE(IF(D1=1,NA(),D1-1),B3,SUM(OFFSET(B2:B4,0,0))),B2)' },
        { f: '=IF(D1=1,B2,IF(D1=2,B3,SUM(OFFSET(B2:B4,0,0))))' },
        { f: '=INDEX(B2:B3,XMATCH(IF(D1=1,B2,IF(D1=2,B3,999)),OFFSET(B2:B4,0,0),0),1)' },
        { f: '=VLOOKUP(IF(D1=1,B2,IF(D1=2,B3,999)),OFFSET(B2:B4,0,0),1,0)' },
        { f: '=XLOOKUP(IF(D1=1,B2,IF(D1=2,B3,999)),OFFSET(B2:B4,0,0),OFFSET(B2:B4,0,0))' },
        { f: '=IFNA(IF(D1=3,NA(),IF(D1=1,B2,B3)),SUM(OFFSET(B2:B4,0,0)))' },
        { f: '=INDEX(TAKE(OFFSET(B2:B4,0,0),D1),D1,1)' },
        { f: '=IF(D1=3,B4,IF(D1=1,B2,B3))+ROW(OFFSET(B2:B4,0,0))-2' },
        { f: '=IF(D1=3,B4,INDEX(DROP(OFFSET(B2:B4,0,0),-1),D1,1))' },
        { f: '=INDEX(OFFSET(B2:B4,0,0),D1,1)', dependent: '=C4*2+TODAY()*0' },
        { f: '=INDEX(OFFSET(B2:B4,0,0),D1,1)', dependent: '=C4*2+OFFSET(B2,0,0)*0' },
    ])('checks actual reads of $f with dependent $dependent', async ({ f, dependent, addend = 0, updated = 8 }) => {
        const { univer, calculator, cells, unitId, sheetId, config } = createOffsetCycleTestBed(f, dependent, 20 + addend);
        let result: IAllRuntimeData;
        const subscription = calculator.executionCompleteListener$.subscribe((data) => {
            result = data;
        });
        try {
            await calculator.execute({ ...config, forceCalculate });

            const edit = async (row: number, column: number, v: number) => {
                cells.setValue(row, column, { v });
                const range = { startRow: row, endRow: row, startColumn: column, endColumn: column };
                await calculator.execute({ ...config, dirtyRanges: [{ unitId, sheetId, range }] });
                return result;
            };
            const checkValues = (data: IAllRuntimeData, expected: number) => {
                expect(data.circularReferences).toEqual([]);
                const values = data.unitData[unitId]?.[sheetId];
                expect(values?.getValue(3, 2)?.v).toBe(expected);
                expect(values?.getValue(3, 1)?.v).toBe(expected * 2);
            };

            checkValues(await edit(1, 1, 70), 70 + addend);
            checkValues(await edit(0, 3, 2), 30 + addend);
            checkValues(await edit(2, 1, 45), 45 + addend);
            expect((await edit(0, 3, 3)).circularReferences).toHaveLength(2);
            checkValues(await edit(0, 3, 1), 70 + addend);
            if (addend) {
                checkValues(await edit(1, 0, 7), 70 + updated);
            }
        } finally {
            subscription.unsubscribe();
            univer.dispose();
        }
    });

    it.each([
        { dependent: '=C4*2+B4+TODAY()*0', circular: true },
        { dependent: '=C4*2+B4', circular: true },
        { dependent: '=C4*2+TODAY()*0', circular: false },
    ])('isolates a separate cycle in $dependent from the selected value', async ({ dependent, circular }) => {
        const { univer, calculator, cells, unitId, sheetId, config } = createOffsetCycleTestBed(
            '=INDEX(OFFSET(B2:B4,0,0),1,1)',
            dependent
        );
        const results: IAllRuntimeData[] = [];
        const subscription = calculator.executionCompleteListener$.subscribe((data) => results.push(data));
        try {
            await calculator.execute({ ...config, forceCalculate });
            cells.setValue(1, 1, { v: 70 });
            const range = { startRow: 1, endRow: 1, startColumn: 1, endColumn: 1 };
            await calculator.execute({ ...config, dirtyRanges: [{ unitId, sheetId, range }] });
            const result = results[results.length - 1];
            expect(result.unitData[unitId]?.[sheetId]?.getValue(3, 2)?.v).toBe(70);
            expect(result.circularReferences?.map((cell) => [cell.row, cell.column])).toEqual(circular ? [[3, 1]] : []);
        } finally {
            subscription.unsubscribe();
            univer.dispose();
        }
    });

    it.each([
        '=TAKE(OFFSET(B2:B4,0,0),D1+1)',
        '=TAKE(OFFSET(B2:B4,0,0)+0,D1+1)',
        '=DROP(OFFSET(B2:B4,0,0),2*D1-3)',
    ])(
        'checks the entire returned part of %s on each edit',
        async (f) => {
            const { univer, calculator, cells, unitId, sheetId, config } = createOffsetCycleTestBed(f);
            const results: IAllRuntimeData[] = [];
            const subscription = calculator.executionCompleteListener$.subscribe((data) => results.push(data));
            try {
                const edit = async (row: number, column: number, v: number) => {
                    cells.setValue(row, column, { v });
                    const range = { startRow: row, endRow: row, startColumn: column, endColumn: column };
                    await calculator.execute({
                        ...config,
                        arrayFormulaRange: results[results.length - 1].arrayFormulaRange,
                        dirtyRanges: [{ unitId, sheetId, range }],
                    });
                    return results[results.length - 1];
                };
                await calculator.execute({ ...config, forceCalculate });
                const result = await edit(1, 1, 70);
                expect(result.circularReferences).toEqual([]);
                expect(result.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(140);
                expect(result.arrayFormulaCellData[unitId]?.[sheetId]?.getValue(4, 2)?.v).toBe(30);
                expect((await edit(0, 3, 2)).circularReferences).toHaveLength(2);
                const recovered = await edit(0, 3, 1);
                expect(recovered.circularReferences).toEqual([]);
                expect(recovered.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(140);
            } finally {
                subscription.unsubscribe();
                univer.dispose();
            }
        }
    );

    it.each([
        { f: '=ROW(OFFSET(B2:B4,0,0))+0', endRow: 5, endColumn: 2 },
        { f: '=ROW(OFFSET(B2:B4,0,0))+SUM(A1:A2)-3', endRow: 5, endColumn: 2 },
        { f: '=ROW(OFFSET(B2:B4,0,0))+D1-1', endRow: 5, endColumn: 2 },
        { f: '=IFERROR(ROW(OFFSET(B2:B4,0,0)),B2)', endRow: 5, endColumn: 2 },
        { f: '=ABS(COLUMN(OFFSET(B4:D4,0,0)))', endRow: 3, endColumn: 4 },
        { f: '=ROW(OFFSET(B2:B4,0,0))', endRow: 5, endColumn: 2 },
        { f: '=COLUMN(OFFSET(B4:D4,0,0))', endRow: 3, endColumn: 4 },
    ])('keeps the spill and dependent values for %s', async ({ f, endRow, endColumn }) => {
        const { univer, calculator, unitId, sheetId, config } = createOffsetCycleTestBed(f);
        const results: IAllRuntimeData[] = [];
        const subscription = calculator.executionCompleteListener$.subscribe((data) => results.push(data));
        try {
            const range = { startRow: 1, endRow: 3, startColumn: 1, endColumn: 3 };
            await calculator.execute({ ...config, forceCalculate, dirtyRanges: [{ unitId, sheetId, range }] });
            const [result] = results;
            expect(result.circularReferences).toEqual([]);
            expect(result.unitData[unitId]?.[sheetId]?.getValue(3, 1)?.v).toBe(4);
            expect(result.arrayFormulaCellData[unitId]?.[sheetId]?.getValue(endRow, endColumn)?.v).toBe(4);

            // The next edit sees the spill range produced during the first pass.
            await calculator.execute({
                ...config,
                arrayFormulaRange: result.arrayFormulaRange,
                dirtyRanges: [{ unitId, sheetId, range }],
            });
            expect(results[1].circularReferences).toEqual([]);
            expect(results[1].arrayFormulaCellData[unitId]?.[sheetId]?.getValue(endRow, endColumn)?.v).toBe(4);
        } finally {
            subscription.unsubscribe();
            univer.dispose();
        }
    });
});

describe('executeFormulas range comparisons', () => {
    it('preserves Excel values and spill shapes through nested formulas and custom functions in the same batch', async () => {
        const data = getWorkbookData();
        data.sheets.sheet1!.cellData = {
            0: { 0: { v: 1 }, 1: { v: 0 }, 2: { v: 'A' } },
            1: { 0: { v: 2 }, 2: { v: 'a' } },
            2: { 0: { v: 3 }, 1: { v: '', t: CellValueType.STRING }, 2: { v: 'a*' } },
            3: { 0: { v: 4 }, 1: { v: 0, t: CellValueType.BOOLEAN }, 2: { v: 'abc' } },
            4: { 0: { v: 5 }, 1: { v: '0', t: CellValueType.FORCE_STRING } },
            5: { 1: { v: ErrorType.NA, t: CellValueType.STRING } },
            6: { 1: { v: ErrorType.NA, t: CellValueType.FORCE_STRING } },
        };
        const { univer, unitId, sheetId, get } = createIndexedFormulaTestBed(data);
        try {
            const injector = univer.__getInjector();
            const sync = injector.createInstance(CustomFunction, 'MASKROWS');
            sync.calculateCustom = (mask) => Array.isArray(mask) ? mask.length : 0;
            const async = injector.createInstance(AsyncCustomFunction, 'ASYNCMASKROWS');
            async.calculateCustom = (mask) => Promise.resolve(Array.isArray(mask) ? mask.length : 0);
            get(IFunctionService).registerExecutors(sync, async);

            const cases = [
                ['=SUMPRODUCT(--(A1:A5=2))', 1],
                ['=A1:A5=2', [[false], [true], [false], [false], [false]]],
                ['=TAKE(A1:A5=2,2)', [[false], [true]]],
                ['=CHOOSEROWS(A1:A5=2,1)', false],
                ['=WRAPROWS(A1:A5=2,5)', [[false, true, false, false, false]]],
                ['=GROUPBY(A1:A5=2,A1:A5,SUM,0,0)', [[false, 13], [true, 2]]],
                ['=INDEX(A1:A5=2,1)', false],
                ['=DROP(A1:A5=2,1)', [[true], [false], [false], [false]]],
                ['=WRAPCOLS(A1:A5=99,3)', [[false, false], [false, false], [false, ErrorType.NA]]],
                ['=TRANSPOSE(A1:A5=2)', [[false, true, false, false, false]]],
                ['=UNIQUE(A1:A5=2)', [[false], [true]]],
                ['=FREQUENCY(A1:A5,{2;4})', [[2], [2], [1]]],
                ['=PROB({1,2},{0.75;0.25},2)', 0.25],
                ['=SORT({2,4;1,9;2,3},A1:A2,{1;-1})', [[1, 9], [2, 4], [2, 3]]],
                ['=UNIQUE({2,1,2,1;4,3,4,3},TRUE)', [[2, 1], [4, 3]]],
                ['=SORTBY(A1:A5,A1:A5=2,1)', [[1], [3], [4], [5], [2]]],
                ['=ARRAYTOTEXT(A1:A5=2,1)', '{FALSE;TRUE;FALSE;FALSE;FALSE}'],
                ['=MASKROWS(A1:A5=99)', 5],
                ['=ASYNCMASKROWS(A1:A5=99)', 5],
                ['=SUMPRODUCT(--(B1:B5=0))', 2],
                ['=SUMPRODUCT(--(B1:B5="0"))', 1],
                ['=B1:B7="#N/A"', [[false], [false], [false], [false], [false], [ErrorType.NA], [true]]],
                ['=SUMPRODUCT(--(C1:C4="a*"))', 1],
                ['=SUMPRODUCT(--(C1:C4="a*"))', 1],
                ['=COUNTIF(C1:C4,"a*")', 4],
                ['=COUNTIF(C1:C4,"a~*")', 1],
                ['=#N/A="text"', ErrorType.NA],
                ['="text"=#N/A', ErrorType.NA],
            ] as const;
            const formulas = cases.map(([formula]) => formula);
            const result = await get(ICalculateFormulaService).executeFormulas({ [unitId]: { [sheetId]: { 0: { 7: formulas } } } });
            for (const [index, [formula, value]] of cases.entries()) {
                expect(result[unitId]?.[sheetId]?.[0]?.[7]?.[index], formula).toEqual({ formula, value });
            }
        } finally {
            univer.dispose();
        }
    });
});

describe('executeFormulas conditional aggregate criteria', () => {
    it('uses updated shared numbers for range comparisons and SUMIFS in the same calculation', async () => {
        class EditFirstCell extends BaseFunction {
            override calculate(array: ArrayValueObject) {
                const cell = array.get(0, 0)!;
                cell.setValue(99);
                return cell;
            }
        }
        const data = getWorkbookData();
        data.sheets.sheet1!.cellData = {
            0: { 0: { v: 1 }, 1: { v: 7 } },
            1: { 0: { v: 2 } },
            2: { 0: { v: 3 } },
            3: { 0: { v: 4 } },
            4: { 0: { v: 5 } },
        };
        const { univer, unitId, sheetId, get } = createIndexedFormulaTestBed(data);
        try {
            get(IFunctionService).registerExecutors(univer.__getInjector().createInstance(EditFirstCell, 'EDITFIRSTCELL'));
            const oldValue = '=SUMPRODUCT(--(A1:A5=1))';
            const newValue = '=SUMPRODUCT(--(A1:A5=99))';
            const sum = '=SUMIFS(B1:B5,A1:A5,{1;99})';
            const formulas = [oldValue, newValue, sum, '=EDITFIRSTCELL(CHOOSEROWS(A1:A5,1,3))', oldValue, newValue, sum];
            const result = await get(ICalculateFormulaService).executeFormulas({ [unitId]: { [sheetId]: { 0: { 3: formulas } } } });
            expect(result[unitId]![sheetId]![0][3].map((entry) => entry.value)).toEqual([1, 0, [[7], [0]], 99, 0, 1, [[0], [7]]]);
        } finally {
            univer.dispose();
        }
    });

    it('compares serials at the same precision regardless of number format', async () => {
        const workbook: IWorkbookData = {
            id: 'test',
            appVersion: '3.0.0-alpha',
            locale: LocaleType.EN_US,
            name: '',
            sheetOrder: ['sheet1'],
            styles: {},
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    name: 'Sheet1',
                    rowCount: 10,
                    columnCount: 10,
                    cellData: {
                        0: {
                            0: { v: 1.000000001, t: CellValueType.NUMBER, s: { n: { pattern: 'yyyy-mm-dd' } } },
                            1: { v: 7, t: CellValueType.NUMBER },
                            3: { v: 1, t: CellValueType.NUMBER, s: { n: { pattern: 'yyyy-mm-dd' } } },
                        },
                        1: {
                            3: { v: 1, t: CellValueType.NUMBER },
                        },
                    },
                },
            },
        };

        const testBed = createCommandTestBed(workbook);
        testBed.get(IFunctionService).registerExecutors(
            testBed.univer.__getInjector().createInstance(Sumifs, FUNCTION_NAMES_MATH.SUMIFS)
        );
        const service = testBed.get(ICalculateFormulaService);

        const result = await service.executeFormulas({
            [testBed.unitId]: {
                [testBed.sheetId]: {
                    0: { 4: ['=SUMIFS(B1:B1,A1:A1,D1:D2)'] },
                },
            },
        }, testBed.sheetData as never);

        expect(result[testBed.unitId]?.[testBed.sheetId]?.[0]?.[4]).toEqual([
            { value: [[0], [0]], formula: '=SUMIFS(B1:B1,A1:A1,D1:D2)' },
        ]);
    });

    it('matches adjacent date serials in the same Excel comparison interval', async () => {
        const lower = 45000.00000000499;
        const upper = 45000.000000005006;
        const workbook: IWorkbookData = {
            id: 'test',
            appVersion: '3.0.0-alpha',
            locale: LocaleType.EN_US,
            name: '',
            sheetOrder: ['sheet1'],
            styles: {},
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    name: 'Sheet1',
                    rowCount: 10,
                    columnCount: 10,
                    cellData: {
                        0: {
                            0: { v: lower, t: CellValueType.NUMBER, s: { n: { pattern: 'yyyy-mm-dd' } } },
                            1: { v: 7, t: CellValueType.NUMBER },
                            3: { v: lower, t: CellValueType.NUMBER, s: { n: { pattern: 'yyyy-mm-dd' } } },
                        },
                        1: {
                            3: { v: upper, t: CellValueType.NUMBER, s: { n: { pattern: 'yyyy-mm-dd' } } },
                        },
                    },
                },
            },
        };

        const testBed = createCommandTestBed(workbook);
        testBed.get(IFunctionService).registerExecutors(
            testBed.univer.__getInjector().createInstance(Sumifs, FUNCTION_NAMES_MATH.SUMIFS)
        );
        const service = testBed.get(ICalculateFormulaService);

        const result = await service.executeFormulas({
            [testBed.unitId]: {
                [testBed.sheetId]: {
                    0: { 4: ['=SUMIFS(B1:B1,A1:A1,D1:D2)'] },
                },
            },
        }, testBed.sheetData as never);

        expect(result[testBed.unitId]?.[testBed.sheetId]?.[0]?.[4]).toEqual([
            { value: [[7], [7]], formula: '=SUMIFS(B1:B1,A1:A1,D1:D2)' },
        ]);
    });
});

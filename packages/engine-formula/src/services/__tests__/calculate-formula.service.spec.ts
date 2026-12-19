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
import type { IAllRuntimeData } from '../runtime.service';
import { ErrorType } from '../../basics/error-type';
import { ENGINE_FORMULA_PLUGIN_CONFIG_KEY } from '../../config/config';
import { createCommandTestBed } from '../../engine/analysis/__tests__/create-command-test-bed';
import { Lexer } from '../../engine/analysis/lexer';
import { AstTreeBuilder } from '../../engine/analysis/parser';
import { FormulaDependencyTree } from '../../engine/dependency/dependency-tree';
import { IFormulaDependencyGenerator } from '../../engine/dependency/formula-dependency';
import { Interpreter } from '../../engine/interpreter/interpreter';
import { createFunctionTestBed } from '../../functions/__tests__/create-function-test-bed';
import { BaseFunction } from '../../functions/base-function';
import { AsyncCustomFunction, CustomFunction } from '../../functions/custom-function';
import { DateFunction } from '../../functions/date/date';
import { Today } from '../../functions/date/today';
import { Isformula } from '../../functions/information/isformula';
import { Isnumber } from '../../functions/information/isnumber';
import { Na } from '../../functions/information/na';
import { If } from '../../functions/logical/if';
import { Iferror } from '../../functions/logical/iferror';
import { Ifna } from '../../functions/logical/ifna';
import { Ifs } from '../../functions/logical/ifs';
import { Switch } from '../../functions/logical/switch';
import { Choose } from '../../functions/lookup/choose';
import { Column } from '../../functions/lookup/column';
import { Drop } from '../../functions/lookup/drop';
import { Filter } from '../../functions/lookup/filter';
import { Index } from '../../functions/lookup/index/index';
import { Match } from '../../functions/lookup/match';
import { Offset } from '../../functions/lookup/offset';
import { Row } from '../../functions/lookup/row';
import { Take } from '../../functions/lookup/take';
import { Transpose } from '../../functions/lookup/transpose';
import { Vlookup } from '../../functions/lookup/vlookup';
import { Xlookup } from '../../functions/lookup/xlookup';
import { Xmatch } from '../../functions/lookup/xmatch';
import { Abs } from '../../functions/math/abs';
import { Ceiling } from '../../functions/math/ceiling';
import { FUNCTION_NAMES_MATH } from '../../functions/math/function-names';
import { Mod } from '../../functions/math/mod';
import { Power } from '../../functions/math/power';
import { Sequence } from '../../functions/math/sequence';
import { Subtotal } from '../../functions/math/subtotal';
import { Sum } from '../../functions/math/sum';
import { Sumifs } from '../../functions/math/sumifs';
import { ExcelConcatenate } from '../../functions/text/concatenate';
import { FormulaDataModel } from '../../models/formula-data.model';
import { CalculateFormulaService, ICalculateFormulaService } from '../calculate-formula.service';
import { IFormulaCurrentConfigService } from '../current-data.service';
import { DependencyManagerService, IDependencyManagerService } from '../dependency-manager.service';
import { FeatureCalculationManagerService, IFeatureCalculationManagerService } from '../feature-calculation-manager.service';
import { FormulaCacheService } from '../formula-cache.service';
import { FormulaQueryOverlay, MAX_QUERY_BATCH_RETRIES } from '../formula-query-scope';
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

describe('CalculateFormulaService', () => {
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

    it('should forward stop and feature runtime setters', () => {
        const { service, mocks } = createService();

        service.stopFormulaExecution();
        expect(mocks.runtimeService.stopExecution).toHaveBeenCalledTimes(1);

        service.setRuntimeFeatureCellData('feature-1', { unit: {} } as never);
        expect(mocks.runtimeService.setRuntimeFeatureCellData).toHaveBeenCalledWith('feature-1', { unit: {} });

        service.setRuntimeFeatureRange('feature-1', { unit: {} } as never);
        expect(mocks.runtimeService.setRuntimeFeatureRange).toHaveBeenCalledWith('feature-1', { unit: {} });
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

function createOffsetCycleTestBed(f: string, dependentFormula = '=C4*2') {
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
        injector.createInstance(Drop, 'DROP'),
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
        injector.createInstance(Row, 'ROW'),
        injector.createInstance(If, 'IF'),
        injector.createInstance(Index, 'INDEX'),
        injector.createInstance(Match, 'MATCH'),
        injector.createInstance(Offset, 'OFFSET'),
        injector.createInstance(Sum, 'SUM')
    );
    const cells = sheetData[sheetId].cellData;
    const total = { f, v: 20 };
    const dependent = { f: dependentFormula, v: 40 };
    for (const row of [0, 1, 2]) {
        cells.setValue(row, 0, { v: row + 1 });
    }
    cells.setValue(0, 3, { v: 1 });
    cells.setValue(1, 1, { v: 20 });
    cells.setValue(2, 1, { v: 30 });
    cells.setValue(3, 1, dependent);
    cells.setValue(3, 2, total);
    const config: IFormulaDatasetConfig = {
        formulaData: { [unitId]: { [sheetId]: { 3: { 1: dependent, 2: total } } } },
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
    return { univer, calculator, cells, unitId, sheetId, config };
}

describe.each([true, false])('OFFSET cycle detection with forceCalculate=%s', (forceCalculate) => {
    it.each([
        { f: '=SUM(OFFSET(B2,MATCH(D1,A1:A3,0)-1,0))' },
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
        { f: '=IF(ISNUMBER(IF(D1=3,"",D1)),IF(D1=1,B2,B3),SUM(OFFSET(B2:B4,0,0)))' },
        { f: '=IFS(D1=1,B2,D1=2,B3,TRUE,SUM(OFFSET(B2:B4,0,0)))' },
        { f: '=IFS(D1=1,B2,D1=2,B3,SUM(OFFSET(B2:B4,0,0))>0,0)' },
        { f: '=SWITCH(D1,1,B2,2,B3,SUM(OFFSET(B2:B4,0,0)),0)' },
        { f: '=IFERROR(ISNUMBER(B2),SUM(OFFSET(B2:B4,0,0)))+IF(D1=1,B2,IF(D1=2,B3,B4))-1' },
        { f: '=SWITCH(D1,1,B2,2,B3,SUM(OFFSET(B2:B4,0,0)))' },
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
    ])('checks actual reads of $f with dependent $dependent', async ({ f, dependent }) => {
        const { univer, calculator, cells, unitId, sheetId, config } = createOffsetCycleTestBed(f, dependent);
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

            checkValues(await edit(1, 1, 70), 70);
            checkValues(await edit(0, 3, 2), 30);
            checkValues(await edit(2, 1, 45), 45);
            expect((await edit(0, 3, 3)).circularReferences).toHaveLength(2);
            checkValues(await edit(0, 3, 1), 70);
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
    it('keeps candidate formats local and exposes the same typed range after a spill retry', async () => {
        const data = getWorkbookData();
        const style = { n: { pattern: '000' } };
        data.sheets.sheet1!.cellData = { 0: { 0: { v: 7, t: CellValueType.NUMBER, s: style } } };
        const { univer, unitId, sheetId, get } = createIndexedFormulaTestBed(data);
        try {
            const service = get(ICalculateFormulaService);
            const queries = { [unitId]: { [sheetId]: { 5: { 0: ['=A1:B2', '=B1#'] } } } };
            const changes = { 0: { 0: { f: '=2+3' }, 1: { f: '=SEQUENCE(2)' } } };
            const overrides = { [unitId]: { [sheetId]: changes } };
            const result = await service.executeFormulaCells!(queries, undefined, undefined, overrides);
            const [range, spill] = result[unitId]![sheetId][5][0];
            expect(range.cells[0][0]).toEqual({ v: 5, t: CellValueType.NUMBER, s: style });
            expect(spill.cells).toEqual([[{ v: 1, t: CellValueType.NUMBER }], [{ v: 2, t: CellValueType.NUMBER }]]);
            expect(range.cells.map((row) => [row[1]])).toEqual(spill.cells);
            expect(changes[0][0]).toEqual({ f: '=2+3' });
            const original = await service.executeFormulaCells!({ [unitId]: { [sheetId]: { 5: { 0: ['=A1'] } } } });
            expect(original[unitId]![sheetId][5][0][0].cells).toEqual([[{ v: 7, t: CellValueType.NUMBER, s: style }]]);
            await expect(service.executeFormulaCells!(queries, undefined, undefined, overrides, Date.now() - 1)).rejects.toThrow(/timeout/);
        } finally {
            univer.dispose();
        }
    });

    it('skips override work when every query list is empty or its sheet is missing', async () => {
        const { univer, unitId, sheetId, get } = createIndexedFormulaTestBed(getWorkbookData());
        try {
            const service = get(ICalculateFormulaService);
            const overrides = { [unitId]: { [sheetId]: { 0: { 0: { f: '=A1+1' } } } } };
            const empty = { [unitId]: { [sheetId]: { 4: { 0: [] } } } };
            const queries = { [unitId]: { ...empty[unitId], missing: { 1: { 0: ['=1'] } } } };
            expect(await service.executeFormulas(queries, undefined, undefined, overrides)).toEqual(empty);
            expect(await service.executeFormulas({}, undefined, undefined, overrides)).toEqual({});
            await expect(service.executeFormulas(empty, undefined, undefined, overrides, Date.now() - 1)).rejects.toThrow(/timeout/);
        } finally {
            univer.dispose();
        }
    });

    it('keeps the expression and position of blank errors in a mixed batch', async () => {
        const { univer, unitId, sheetId, get } = createIndexedFormulaTestBed(getWorkbookData());
        try {
            const expressions = ['', '=', '  ', '=  ', '=""', '=1+2'];
            const queries = { [unitId]: { [sheetId]: { 4: { 0: [], 1: expressions } } } };
            const result = await get(ICalculateFormulaService).executeFormulas(queries);
            const row = result[unitId]![sheetId][4];
            expect(row[0]).toEqual([]);
            expect(row[1].map((item) => item.formula)).toEqual(expressions);
            expect(row[1].map((item) => item.value)).toEqual([...new Array(4).fill(ErrorType.VALUE), '', 3]);
        } finally {
            univer.dispose();
        }
    });

    it('times out a suspended async query and allows a subsequent independent calculation', async () => {
        const { univer, unitId, sheetId, get } = createIndexedFormulaTestBed(getWorkbookData());
        let release!: (value: number) => void;
        vi.useFakeTimers();
        try {
            const service = get(ICalculateFormulaService);
            const executor = univer.__getInjector().createInstance(AsyncCustomFunction, 'WAITFORVALUE');
            const delayed = new Promise<number>((resolve) => {
                release = resolve;
            });
            executor.calculateCustom = vi.fn(() => delayed);
            get(IFunctionService).registerExecutors(executor);
            const queries = { [unitId]: { [sheetId]: { 4: { 0: ['=WAITFORVALUE(1)'] } } } };
            const pending = service.executeFormulas(queries, undefined, undefined, {}, Date.now() + 100);
            const timedOut = expect(pending).rejects.toThrow(/timeout/);
            await vi.advanceTimersByTimeAsync(101);
            await timedOut;
            expect(executor.calculateCustom).toHaveBeenCalledOnce();
            release(8);
            const next = await service.executeFormulas({ [unitId]: { [sheetId]: { 4: { 0: ['=2+3'] } } } });
            expect(next[unitId]![sheetId][4][0][0].value).toBe(5);
        } finally {
            release?.(8);
            vi.useRealTimers();
            univer.dispose();
        }
    });

    it('bounds repeated spill discovery even without a caller deadline', async () => {
        const data = getWorkbookData();
        data.sheets.sheet1!.cellData = {};
        const { univer, unitId, sheetId, get } = createIndexedFormulaTestBed(data);
        try {
            const service = get(ICalculateFormulaService);
            const height = univer.__getInjector().createInstance(CustomFunction, 'NEXTHEIGHT');
            let calls = 0;
            // Settle eventually so a broken guard fails the test without hanging it.
            height.calculateCustom = () => ++calls > 80 ? 2 : 2 + calls % 2;
            get(IFunctionService).registerExecutors(height);
            const queries = { [unitId]: { [sheetId]: { 4: { 0: ['=B2+0'] } } } };
            const overrides = { [unitId]: { [sheetId]: { 0: { 1: { f: '=SEQUENCE(NEXTHEIGHT(1))' } } } } };
            await expect(service.executeFormulas(queries, undefined, undefined, overrides)).rejects.toThrow(/Unstable spill/);
            expect(calls).toBeLessThan(80);
            const next = await service.executeFormulas(queries);
            expect(next[unitId]![sheetId][4][0][0].value).toBe(0);
        } finally {
            univer.dispose();
        }
    });

    it('bounds whole-batch retries without a deadline and preserves normal calculation', async () => {
        const data = getWorkbookData();
        data.sheets.sheet1!.cellData = { 0: { 0: { v: 1 }, 1: { f: '=A1+1' } } };
        const { univer, unitId, sheetId, get } = createIndexedFormulaTestBed(data);
        const service = get(ICalculateFormulaService);
        const values: unknown[] = [];
        const subscription = service.executionCompleteListener$.subscribe(({ unitData }) => {
            values.push(unitData[unitId]?.[sheetId]?.getValue(0, 1)?.v);
        });
        // Simulate a probe that keeps requesting replays without changing the spill ranges.
        // Eventually return true so a missing guard fails the test instead of hanging it.
        const maxAttempts = MAX_QUERY_BATCH_RETRIES + 1;
        let attempts = 0;
        const finish = vi.spyOn(FormulaQueryOverlay.prototype, 'finishBatch').mockImplementation(() => ++attempts > maxAttempts);
        try {
            const queries = { [unitId]: { [sheetId]: { 4: { 0: ['=B1'] } } } };
            const overrides = { [unitId]: { [sheetId]: { 0: { 0: { v: 7 } } } } };
            await expect(service.executeFormulas(queries, undefined, undefined, overrides)).rejects.toThrow(/batch retry limit/);
            expect(attempts).toBe(maxAttempts);
            expect(values).toEqual([]);
            const model = get(FormulaDataModel);
            await service.execute({
                ...model.getCalculateData(),
                formulaData: model.getFormulaData(),
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: true,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
            });
            expect(values).toEqual([2]);
        } finally {
            finish.mockRestore();
            subscription.unsubscribe();
            univer.dispose();
        }
    });

    it('allows a probe and a replay for each of 64 previously unknown spill ranges', async () => {
        const data = getWorkbookData();
        const sheet = data.sheets.sheet1!;
        sheet.rowCount = 132;
        // Each two-row spill reads the next one's missing follower. The last probe finds a scalar.
        sheet.cellData = { 128: { 0: { f: '=1' } } };
        for (let row = 0; row < 128; row += 2) {
            sheet.cellData[row] = { 0: { f: `=SEQUENCE(2,1,A${row + 4}+1)` } };
        }
        const { univer, unitId, sheetId, get } = createIndexedFormulaTestBed(data);
        try {
            const queries = { [unitId]: { [sheetId]: { 0: { 5: ['=A2+0'] } } } };
            const overrides = { [unitId]: { [sheetId]: { 0: { 2: { v: 8 } } } } };
            const result = await get(ICalculateFormulaService).executeFormulaCells!(queries, undefined, undefined, overrides);
            expect(result[unitId]![sheetId][0][5][0].cells).toEqual([[{ v: 128, t: CellValueType.NUMBER }]]);
            expect(get(FormulaDataModel).getArrayFormulaRange()[unitId]?.[sheetId]?.[0]?.[0]).toBeUndefined();
        } finally {
            univer.dispose();
        }
    });

    it('finds both cold spill owners across a wide sparse row with intervening values', async () => {
        const data = getWorkbookData();
        data.sheets.sheet1!.columnCount = 130;
        data.sheets.sheet1!.cellData = {
            0: { 1: { f: '=SEQUENCE(3)', v: 1 }, 5: { v: 99 }, 99: { f: '=SEQUENCE(2)', v: 1 } },
        };
        const { univer, unitId, sheetId, get } = createIndexedFormulaTestBed(data);
        try {
            const service = get(ICalculateFormulaService);
            const overrides = { [unitId]: { [sheetId]: { 8: { 0: { v: 1 } } } } };
            const queries = { [unitId]: { [sheetId]: { 4: { 0: ['=CV2+0', '=B2+0'] } } } };
            const result = await service.executeFormulas(queries, undefined, undefined, overrides);
            expect(result[unitId]![sheetId][4][0].map((item) => item.value)).toEqual([2, 2]);
        } finally {
            univer.dispose();
        }
    });

    it('refreshes earlier roots at other query positions after discovering a dirty array', async () => {
        const data = getWorkbookData();
        data.sheets.sheet1!.cellData = {
            0: { 1: { f: '=SEQUENCE(3)', v: 1 }, 2: { f: '=B2+1', v: 1 } },
        };
        const { univer, unitId, sheetId, get } = createIndexedFormulaTestBed(data);
        try {
            const service = get(ICalculateFormulaService);
            const graph = get(IDependencyManagerService);
            const consumer = new FormulaDependencyTree(1);
            consumer.rangeList = [{ unitId, sheetId, range: { startRow: 1, endRow: 1, startColumn: 1, endColumn: 1 } }];
            const b = graph.addFormulaDependency(unitId, sheetId, 0, 1, new FormulaDependencyTree(0));
            const c = graph.addFormulaDependency(unitId, sheetId, 0, 2, consumer);
            graph.markIndicesChanged([b, c], { onlySelf: true });
            const overrides = { [unitId]: { [sheetId]: { 8: { 0: { v: 1 } } } } };
            const queries = { [unitId]: { [sheetId]: { 4: { 0: ['=C1+0', '=B2+0'] }, 5: { 0: ['=B1+0', '=C1+0'] } } } };
            const result = await service.executeFormulas(queries, undefined, undefined, overrides);
            const rows = result[unitId]![sheetId];
            expect(rows[4][0].map((item) => item.value)).toEqual([3, 2]);
            expect(rows[5][0].map((item) => item.value)).toEqual([1, 3]);
            expect(get(FormulaDataModel).getArrayFormulaRange()[unitId]?.[sheetId]?.[0]?.[1]).toBeUndefined();
        } finally {
            univer.dispose();
        }
    });

    it('reuses a requested producer without evaluating sibling branches or resetting normal calculation', async () => {
        const data = getWorkbookData();
        data.sheets.sheet1!.cellData = {
            0: {
                0: { v: 1 },
                1: { f: '=2*A1', v: 2 },
                2: { f: '=B1+3', v: 5 },
                3: { f: '=A1+1000', v: 1001 },
                4: { f: '=40+2', v: 42 },
            },
        };
        const { univer, unitId, sheetId, get } = createIndexedFormulaTestBed(data);
        const spy = vi.spyOn(CalculateFormulaService.prototype, 'calculate');
        try {
            const service = get(ICalculateFormulaService);
            const model = get(FormulaDataModel);
            await service.execute({
                ...model.getCalculateData(),
                formulaData: model.getFormulaData(),
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: true,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
            });
            spy.mockClear();
            const scan = vi.spyOn(model, 'getFormulaData');
            const reset = vi.spyOn(get(IFormulaRuntimeService), 'reset');
            const expressions = { [unitId]: { [sheetId]: { 0: { 0: ['=C1+0', '=B1+1', '=E1+0'] } } } };
            const overrides = { [unitId]: { [sheetId]: { 0: { 0: { v: 4 } } } } };
            const result = await service.executeFormulas(expressions, undefined, undefined, overrides);
            expect(result[unitId]![sheetId]![0][0].map((entry) => entry.value)).toEqual([11, 9, 42]);
            const executed = spy.mock.calls.map(([formula]) => formula);
            expect(executed.filter((formula) => formula === '=2*A1')).toHaveLength(1);
            expect(executed).not.toContain('=A1+1000');
            expect(executed).not.toContain('=40+2');
            expect(scan).not.toHaveBeenCalled();
            expect(reset).not.toHaveBeenCalled();
        } finally {
            spy.mockRestore();
            univer.dispose();
        }
    });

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
    it('rechecks shared subtotal definitions when the same group id is reused', async () => {
        const data = getWorkbookData();
        const shared = { si: 'group', ref: 'B1:B2' };
        const subtotal = { ...shared, f: '=SUBTOTAL(9,A1:A1)', v: 2 };
        data.sheets.sheet1!.cellData = {
            0: { 0: { v: 2 }, 1: subtotal },
            1: { 0: { v: 3 }, 1: { si: shared.si, v: 3 } },
            2: { 1: { v: 1 } },
        };
        const { univer, unitId, sheetId, sheetData, get } = createIndexedFormulaTestBed(data);
        try {
            const queries = ['=SUBTOTAL(9,B1:B3)', '=AGGREGATE(9,0,B1:B3)', '=AGGREGATE(14,0,B1:B3,1)'];
            const read = async () => {
                const result = await get(ICalculateFormulaService).executeFormulas({ [unitId]: { [sheetId]: { 0: { 2: queries } } } });
                return result[unitId]![sheetId]![0][2].map((item) => item.value);
            };
            const cells = sheetData[sheetId].cellData;
            expect(await read()).toEqual([1, 1, 1]);
            cells.setValue(0, 1, { ...shared, f: '=A1*2', v: 4 });
            cells.setValue(1, 1, { si: shared.si, v: 6 });
            expect(await read()).toEqual([11, 11, 6]);
            cells.setValue(0, 1, subtotal);
            cells.setValue(1, 1, { si: shared.si, v: 3 });
            expect(await read()).toEqual([1, 1, 1]);
        } finally {
            univer.dispose();
        }
    });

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

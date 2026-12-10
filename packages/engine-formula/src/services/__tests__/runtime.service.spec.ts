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

import type { ICellData, Nullable } from '@univerjs/core';
import {
    CellValueType,
    ContextService,
    DesktopLogService,
    IContextService,
    ILogService,
    Injector,
    IUniverInstanceService,
    LocaleService,
    ObjectMatrix,
    UniverInstanceService,
} from '@univerjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { BaseAstNode } from '../../engine/ast-node/base-ast-node';
import { ErrorType } from '../../basics/error-type';
import { compareToken } from '../../basics/token';
import { LexerTreeBuilder } from '../../engine/analysis/lexer-tree-builder';
import { createNewArray } from '../../engine/utils/array-object';
import { ArrayValueObject, createOwnedArray, transformToValueObject } from '../../engine/value-object/array-value-object';
import { NullValueObject, NumberValueObject, StringValueObject } from '../../engine/value-object/primitive-object';
import { FormulaDataModel } from '../../models/formula-data.model';
import { FormulaCurrentConfigService, IFormulaCurrentConfigService } from '../current-data.service';
import { FormulaCacheService } from '../formula-cache.service';
import { HyperlinkEngineFormulaService, IHyperlinkEngineFormulaService } from '../hyperlink-engine-formula.service';
import { FormulaExecutedStateType, FormulaExecuteStageType, FormulaRuntimeService, IFormulaRuntimeService } from '../runtime.service';
import { ISheetRowFilteredService, SheetRowFilteredService } from '../sheet-row-filtered.service';

function createRuntimeService() {
    const unitDataMatrix = new ObjectMatrix<ICellData>();
    const arrayFormulaRange = {
        unit: {
            sheet: {},
        },
    };

    const injector = new Injector();
    injector.add([ILogService, { useClass: DesktopLogService }]);
    injector.add([IContextService, { useClass: ContextService }]);
    injector.add([IUniverInstanceService, { useClass: UniverInstanceService }]);
    injector.add([LocaleService]);
    injector.add([FormulaCacheService]);
    injector.add([LexerTreeBuilder]);
    injector.add([FormulaDataModel]);
    injector.add([ISheetRowFilteredService, { useClass: SheetRowFilteredService }]);
    injector.add([IFormulaCurrentConfigService, { useClass: FormulaCurrentConfigService }]);
    injector.add([IHyperlinkEngineFormulaService, { useClass: HyperlinkEngineFormulaService }]);
    injector.add([IFormulaRuntimeService, { useClass: FormulaRuntimeService }]);
    const currentConfigService = injector.get(IFormulaCurrentConfigService);
    currentConfigService.load({
        allUnitData: {
            unit: {
                sheet: {
                    cellData: unitDataMatrix,
                    columnCount: 20,
                    columnData: {},
                    rowCount: 20,
                    rowData: {},
                },
            },
        },
        unitStylesData: {},
        unitSheetNameMap: { unit: { sheet: 'Sheet1' } },
        formulaData: {},
        arrayFormulaCellData: { unit: { sheet: {} } },
        arrayFormulaRange,
        forceCalculate: false,
        dirtyRanges: [],
        dirtyNameMap: {},
        dirtyDefinedNameMap: {},
        dirtyUnitFeatureMap: {},
        dirtyUnitOtherFormulaMap: {},
    });
    const runtime = injector.get(IFormulaRuntimeService) as FormulaRuntimeService;

    return {
        injector,
        runtime,
        unitDataMatrix,
        arrayFormulaCellData: currentConfigService.getArrayFormulaCellData().unit!.sheet!,
        arrayFormulaRange,
    };
}

describe('FormulaRuntimeService', () => {
    it('replaces authoritative circular diagnostics without reading formula input and preserves stopped state', () => {
        const { injector, runtime } = createRuntimeService();
        const config = injector.get(IFormulaCurrentConfigService) as FormulaCurrentConfigService;
        const previous = { unitId: 'unit', sheetId: 'sheet', row: 2, column: 3, groupId: 'old', iterations: 1 };
        const current = { ...previous, row: 4, groupId: 'native', iterations: 5, converged: true };
        runtime.recordCircularReferences([previous]);
        runtime.completeCircularReferences();
        const getter = vi.spyOn(config, 'getFormulaData');
        try {
            runtime.beginCircularReferences(true);
            runtime.recordCircularReferences([current]);
            runtime.completeCircularReferences();
            expect(runtime.getRuntimeState().circularReferences).toEqual([current]);
            current.iterations = 99;
            expect(runtime.getRuntimeState().circularReferences?.[0].iterations).toBe(5);

            runtime.beginCircularReferences(true);
            runtime.recordCircularReferences([previous]);
            runtime.stopExecution();
            runtime.completeCircularReferences();
            expect(runtime.getRuntimeState().circularReferences?.[0].groupId).toBe('native');

            runtime.reset();
            runtime.beginCircularReferences(true);
            runtime.completeCircularReferences();
            expect(runtime.getRuntimeState().circularReferences).toEqual([]);
            expect(getter).not.toHaveBeenCalled();
        } finally {
            getter.mockRestore();
            injector.dispose();
        }
    });

    it('preserves legacy empty-circle reads while deferring unused snapshots and filtering deleted formulas', () => {
        const { injector, runtime } = createRuntimeService();
        const config = injector.get(IFormulaCurrentConfigService) as FormulaCurrentConfigService;
        const formulaData = { unit: { sheet: { 2: { 3: { f: '=D3' } } } } };
        const materialize = vi.fn(() => formulaData);
        const getter = vi.spyOn(config, 'getFormulaData');
        const current = { unitId: 'unit', sheetId: 'sheet', row: 2, column: 3, groupId: 'cycle', iterations: 1 };
        const deleted = { ...current, row: 4, column: 5 };
        try {
            runtime.beginCircularReferences();
            expect(getter).toHaveBeenCalledTimes(1);
            getter.mockClear();
            config.loadWithFormulaDataSnapshot({
                allUnitData: config.getUnitData(),
                unitStylesData: config.getUnitStylesData(),
                unitSheetNameMap: config.getSheetNameMap(),
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                forceCalculate: false,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
            }, { materialize });
            runtime.beginCircularReferences();
            expect(getter).not.toHaveBeenCalled();
            expect(materialize).not.toHaveBeenCalled();
            runtime.recordCircularReferences([current, deleted]);
            runtime.completeCircularReferences();
            runtime.beginCircularReferences();
            runtime.completeCircularReferences();
            expect(getter).toHaveBeenCalledTimes(1);
            expect(materialize).toHaveBeenCalledTimes(1);
            expect(runtime.getRuntimeState().circularReferences).toEqual([current]);
            runtime.beginCircularReferences();
            runtime.clearCircularReferenceCells([{ unitId: 'unit', subUnitId: 'sheet', row: 2, column: 3 }]);
            runtime.completeCircularReferences();
            getter.mockClear();
            runtime.beginCircularReferences();
            expect(getter).toHaveBeenCalledTimes(1);
            expect(materialize).toHaveBeenCalledTimes(1);
            expect(runtime.getRuntimeState().circularReferences).toEqual([]);
        } finally {
            getter.mockRestore();
            injector.dispose();
        }
    });

    it('keeps the scalar result source from before an asynchronous formula replacement and clears it on reset', () => {
        const { injector, runtime, unitDataMatrix } = createRuntimeService();
        try {
            unitDataMatrix.setValue(2, 3, { f: '=SUM(A1:B2)' });
            runtime.setCurrent(2, 3, 20, 20, 'sheet', 'unit');
            unitDataMatrix.setValue(2, 3, { f: '=42' });
            runtime.setRuntimeData(NumberValueObject.create(10));

            expect(runtime.getAllRuntimeData().sourceFormulaData?.unit?.sheet?.[2]?.[3]?.f).toBe('=SUM(A1:B2)');
            runtime.reset();
            expect(runtime.getAllRuntimeData().sourceFormulaData).toEqual({});
        } finally {
            injector.dispose();
        }
    });

    it('keeps the single-cell reference source from before the formula is cleared', () => {
        const { injector, runtime, unitDataMatrix } = createRuntimeService();
        try {
            unitDataMatrix.setValue(3, 2, { f: '=$B$4' });
            runtime.setCurrent(3, 2, 20, 20, 'sheet', 'unit');
            unitDataMatrix.realDeleteValue(3, 2);
            runtime.setRuntimeData(createNewArray([[NumberValueObject.create(50)]], 1, 1));

            expect(runtime.getUnitData().unit?.sheet?.getValue(3, 2)?.v).toBe(50);
            expect(runtime.getAllRuntimeData().sourceFormulaData?.unit?.sheet?.[3]?.[2]).toEqual({ f: '=$B$4' });
        } finally {
            injector.dispose();
        }
    });

    it('keeps the array anchor source from before the formula is cleared', () => {
        const { injector, runtime, unitDataMatrix } = createRuntimeService();
        try {
            unitDataMatrix.setValue(6, 2, { f: '=B5:B6' });
            runtime.setCurrent(6, 2, 20, 20, 'sheet', 'unit');
            unitDataMatrix.realDeleteValue(6, 2);
            runtime.setRuntimeData(createNewArray(
                [[NumberValueObject.create(0.25)], [NumberValueObject.create(50)]],
                2,
                1
            ));

            expect(runtime.getUnitData().unit?.sheet?.getValue(6, 2)?.v).toBe(0.25);
            expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(7, 2)?.v).toBe(50);
            expect(runtime.getAllRuntimeData().sourceFormulaData?.unit?.sheet?.[6]?.[2]).toEqual({ f: '=B5:B6' });
        } finally {
            injector.dispose();
        }
    });

    it.each([
        { source: { f: '=SUM(A1:B2)', si: 'shared' }, expected: { f: '=SUM(A1:B2)', si: 'shared' } },
        { source: { f: '=SUM(A1:B2)', si: 'shared', x: 1, y: 0 }, expected: { f: '', si: 'shared' } },
    ])('keeps the original shared formula identity when its live cell is replaced: $source', ({ source, expected }) => {
        const { injector, runtime, unitDataMatrix } = createRuntimeService();
        try {
            injector.get(IFormulaCurrentConfigService).registerFormulaData({ unit: { sheet: { 2: { 3: source } } } });
            unitDataMatrix.setValue(2, 3, { f: '=42', v: 42 });
            runtime.setCurrent(2, 3, 20, 20, 'sheet', 'unit');
            runtime.setRuntimeData(NumberValueObject.create(10));

            expect(runtime.getAllRuntimeData().sourceFormulaData?.unit?.sheet?.[2]?.[3]).toEqual(expected);
        } finally {
            injector.dispose();
        }
    });

    it.each([
        { kind: 'blank', omitted: false },
        { kind: 'omitted', omitted: true },
    ])('writes and indexes $kind scalar and spilled results as numeric zero', ({ omitted }) => {
        const { injector, runtime } = createRuntimeService();
        const index = runtime.getCalculationCache()!.invertedIndex;
        const empty = NullValueObject.create(omitted);
        try {
            runtime.setCurrent(2, 3, 20, 20, 'sheet', 'unit');
            runtime.setRuntimeData(NumberValueObject.create(7));
            index.setContinueBuildingCache('unit', 'sheet', 3, 0, 19);
            runtime.setRuntimeData(empty);
            expect(runtime.getUnitData().unit?.sheet?.getValue(2, 3)?.v).toBe(0);
            expect(index.getCellPositions('unit', 'sheet', 3, 0, [[0, 19]])?.matchingRows).toEqual([2]);
            runtime.setCurrent(4, 3, 20, 20, 'sheet', 'unit');
            runtime.setRuntimeData(createNewArray([[empty], [NumberValueObject.create(1)]], 2, 1));
            expect(index.getCellPositions('unit', 'sheet', 3, 0, [[0, 19]])?.matchingRows).toEqual([2, 4]);
            expect(index.getCellPositions('unit', 'sheet', 3, '', [[0, 19]])?.matchingRows ?? []).toEqual([]);
            expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(4, 3)?.v).toBe(0);
        } finally {
            index.clear();
            injector.dispose();
        }
    });

    it('compares a retired imported spill follower using its newly visible value', () => {
        const { runtime, injector, arrayFormulaCellData, arrayFormulaRange } = createRuntimeService();
        try {
            arrayFormulaRange.unit.sheet = {
                0: { 0: { startRow: 0, startColumn: 0, endRow: 1, endColumn: 0 } },
            };
            arrayFormulaCellData.setValue(1, 0, { v: 7, t: CellValueType.NUMBER });
            const seven = NumberValueObject.create(7);
            const rows = transformToValueObject([[7], [7]]);
            const source = ArrayValueObject[createOwnedArray]({
                calculateValueList: rows,
                rowCount: 2,
                columnCount: 1,
                unitId: 'unit',
                sheetId: 'sheet',
                row: 0,
                column: 0,
                useInvertedIndexCache: true,
            }).withCalculationCache(runtime.getCalculationCache());
            expect(source.compare(seven, compareToken.EQUALS).toValue()).toEqual([[true], [true]]);
            runtime.setCurrent(0, 0, 20, 20, 'sheet', 'unit');
            runtime.setRuntimeData(seven);
            rows[1][0] = NullValueObject.create();
            expect(source.compare(seven, compareToken.EQUALS).toValue()).toEqual([[true], [false]]);
            expect(source.compare(NumberValueObject.create(0), compareToken.EQUALS).toValue()).toEqual([[false], [true]]);
        } finally {
            injector.dispose();
        }
    });

    it('writes every boolean in a cached comparison after a spill blocker is removed', () => {
        const { injector, runtime, unitDataMatrix } = createRuntimeService();
        try {
            const input = ArrayValueObject[createOwnedArray]({
                calculateValueList: transformToValueObject([[1], [2], [3]]),
                rowCount: 3,
                columnCount: 1,
                unitId: 'unit',
                sheetId: 'sheet',
                row: 0,
                column: 0,
                useInvertedIndexCache: true,
            }).withCalculationCache(runtime.getCalculationCache());
            const two = NumberValueObject.create(2);
            input.compare(two, compareToken.EQUALS);
            const mask = input.compare(two, compareToken.EQUALS);
            unitDataMatrix.setValue(1, 3, { v: 'block' });
            runtime.setCurrent(0, 3, 20, 20, 'sheet', 'unit');
            runtime.setRuntimeData(mask);
            expect(runtime.getUnitData().unit?.sheet?.getValue(0, 3)?.v).toBe(ErrorType.SPILL);

            unitDataMatrix.realDeleteValue(1, 3);
            runtime.reset();
            runtime.setCurrent(0, 3, 20, 20, 'sheet', 'unit');
            runtime.setRuntimeData(mask);
            const spill = runtime.getRuntimeArrayFormulaCellData().unit?.sheet;
            for (const [row, value] of [0, 1, 0].entries()) {
                expect(spill?.getValue(row, 3)).toMatchObject({ v: value, t: CellValueType.BOOLEAN });
            }
        } finally {
            injector.dispose();
        }
    });

    it.each(['__proto__', 'constructor', 'prototype', 'toString'])('isolates runtime writes for special identifiers (%s)', (key) => {
        const { injector, runtime } = createRuntimeService();
        const marker = '__formula_pollution__';
        try {
            runtime.setCurrent(0, 0, 10, 10, marker, key);
            runtime.setUnitArrayFormulaEmbeddedMap();
            runtime.setRuntimeOtherData(marker, 0, 0, NumberValueObject.create(7));
            expect(runtime.getUnitArrayFormulaEmbeddedMap()[key]?.[marker]?.[0]?.[0]).toBe(true);
            expect(runtime.getRuntimeOtherData()[key]?.[marker]?.[marker]?.[0]?.[0]?.[0]?.[0]?.v).toBe(7);
            expect(Object.getOwnPropertyDescriptor(Object.prototype, marker)).toBeUndefined();
            runtime.reset();
            runtime.setUnitArrayFormulaEmbeddedMap();
            expect(runtime.getUnitArrayFormulaEmbeddedMap()[key]?.[marker]?.[0]?.[0]).toBe(true);
        } finally {
            Reflect.deleteProperty(Object.prototype, marker);
            Reflect.deleteProperty(Object, marker);
            injector.dispose();
        }
    });

    it('should manage state, counters and cycle flags', () => {
        const { runtime } = createRuntimeService();

        runtime.enableCycleDependency();
        expect(runtime.isCycleDependency()).toBe(true);
        runtime.disableCycleDependency();
        expect(runtime.isCycleDependency()).toBe(false);

        runtime.setFormulaCycleIndex(2);
        expect(runtime.getFormulaCycleIndex()).toBe(2);

        runtime.setTotalFormulasToCalculate(10);
        runtime.setCompletedFormulasCount(3);
        runtime.setTotalArrayFormulasToCalculate(4);
        runtime.setCompletedArrayFormulasCount(1);
        expect(runtime.getRuntimeState()).toEqual({
            totalFormulasToCalculate: 10,
            completedFormulasCount: 3,
            totalArrayFormulasToCalculate: 4,
            completedArrayFormulasCount: 1,
            stage: FormulaExecuteStageType.IDLE,
            circularReferences: [],
            formulaCycleIndex: 2,
        });

        runtime.markedAsSuccessfullyExecuted();
        expect(runtime.getAllRuntimeData().functionsExecutedState).toBe(FormulaExecutedStateType.SUCCESS);
        runtime.markedAsNoFunctionsExecuted();
        expect(runtime.getAllRuntimeData().functionsExecutedState).toBe(FormulaExecutedStateType.NOT_EXECUTED);
        runtime.markedAsStopFunctionsExecuted();
        expect(runtime.getAllRuntimeData().functionsExecutedState).toBe(FormulaExecutedStateType.STOP_EXECUTION);
        runtime.markedAsInitialFunctionsExecuted();
        expect(runtime.getAllRuntimeData().functionsExecutedState).toBe(FormulaExecutedStateType.INITIAL);

        runtime.setFormulaExecuteStage(FormulaExecuteStageType.CURRENTLY_CALCULATING);
        expect(runtime.getFormulaExecuteStage()).toBe(FormulaExecuteStageType.CURRENTLY_CALCULATING);
        runtime.stopExecution();
        expect(runtime.isStopExecution()).toBe(true);
        expect(runtime.getFormulaExecuteStage()).toBe(FormulaExecuteStageType.IDLE);

        runtime.reset();
        expect(runtime.isStopExecution()).toBe(false);
        expect(runtime.getTotalFormulasToCalculate()).toBe(0);
        expect(runtime.getCompletedFormulasCount()).toBe(0);
    });

    it('should manage current context and lambda privacy vars', () => {
        const { runtime } = createRuntimeService();
        runtime.setCurrent(6, 7, 99, 88, 'sheet', 'unit');

        expect(runtime.currentRow).toBe(6);
        expect(runtime.currentColumn).toBe(7);
        expect(runtime.currentRowCount).toBe(99);
        expect(runtime.currentColumnCount).toBe(88);
        expect(runtime.currentSubUnitId).toBe('sheet');
        expect(runtime.currentUnitId).toBe('unit');

        expect(runtime.hasFunctionRefInfoOverride()).toBe(false);
        const restoreRefInfo = runtime.setFunctionRefInfoOverride(1, 2);
        expect(runtime.hasFunctionRefInfoOverride()).toBe(true);
        expect(runtime.currentRowCount).toBe(1);
        expect(runtime.currentColumnCount).toBe(2);
        restoreRefInfo();
        expect(runtime.hasFunctionRefInfoOverride()).toBe(false);
        expect(runtime.currentRowCount).toBe(99);
        expect(runtime.currentColumnCount).toBe(88);

        const lambdaVar = new Map<string, Nullable<BaseAstNode>>([['x', null]]);
        runtime.registerFunctionDefinitionPrivacyVar('lambda-1', lambdaVar);
        expect(runtime.getFunctionDefinitionPrivacyVar('lambda-1')).toBe(lambdaVar);
        runtime.clearFunctionDefinitionPrivacyVar();
        expect(runtime.getFunctionDefinitionPrivacyVar('lambda-1')).toBeUndefined();
    });

    it('should collect runtime other-data for scalar and array values', () => {
        const { runtime } = createRuntimeService();
        runtime.setCurrent(1, 1, 20, 20, 'sheet', 'unit');

        runtime.setRuntimeOtherData('f1', 2, 3, NumberValueObject.create(9) as never);
        expect(runtime.getRuntimeOtherData().unit?.sheet?.f1?.[3]?.[2]?.[0]?.[0]?.v).toBe(9);

        const array = createNewArray(
            [[NumberValueObject.create(1), NumberValueObject.create(2)]],
            1,
            2
        );
        runtime.setRuntimeOtherData('f2', 0, 0, array as never);
        expect(runtime.getRuntimeOtherData().unit?.sheet?.f2?.[0]?.[0]?.[0]?.[1]?.v).toBe(2);
    });

    it('should set runtime scalar values and image metadata', () => {
        const { runtime } = createRuntimeService();
        runtime.setCurrent(2, 3, 50, 50, 'sheet', 'unit');

        runtime.setRuntimeData(NumberValueObject.create(7) as never);
        expect(runtime.getUnitData().unit?.sheet?.getValue(2, 3)?.v).toBe(7);
        expect(runtime.getRuntimeClearArrayFormulaCellData().unit?.sheet?.getValue(2, 3)?.v).toBe(7);

        const imageValue = StringValueObject.create('', {
            isImage: true,
            imageInfo: {
                source: 'https://img',
                altText: 'demo',
                sizing: 1,
                height: 10,
                width: 20,
            },
        });
        runtime.setRuntimeData(imageValue as never);
        expect(runtime.getRuntimeImageFormulaData()).toEqual([
            {
                source: 'https://img',
                altText: 'demo',
                sizing: 1,
                height: 10,
                width: 20,
                unitId: 'unit',
                sheetId: 'sheet',
                row: 2,
                column: 3,
            },
        ]);
    });

    it('should set runtime hyperlink values via hyperlink service', () => {
        const { runtime } = createRuntimeService();
        runtime.setCurrent(0, 0, 10, 10, 'sheet', 'unit');

        const hyperlinkValue = StringValueObject.create('Open', {
            isHyperlink: true,
            hyperlinkUrl: 'https://example.com',
        });
        runtime.setRuntimeData(hyperlinkValue as never);

        const cell = runtime.getUnitData().unit?.sheet?.getValue(0, 0);
        expect(cell?.p?.body?.dataStream).toBe('Open\r\n');
        expect(cell?.p?.body?.customRanges?.[0]?.properties?.url).toBe('https://example.com');
    });

    it('should handle single-cell and normal array spill write', () => {
        const { runtime } = createRuntimeService();

        runtime.setCurrent(1, 1, 10, 10, 'sheet', 'unit');
        const oneCellArray = createNewArray([[NumberValueObject.create(5)]], 1, 1);
        runtime.setRuntimeData(oneCellArray as never);
        expect(runtime.getUnitData().unit?.sheet?.getValue(1, 1)?.v).toBe(5);

        runtime.setCurrent(2, 2, 10, 10, 'sheet', 'unit');
        const blankOneCellArray = createNewArray([[NullValueObject.create()]], 1, 1);
        runtime.setRuntimeData(blankOneCellArray as never);
        expect(runtime.getUnitData().unit?.sheet?.getValue(2, 2)?.v).toBe(0);

        runtime.setCurrent(3, 3, 10, 10, 'sheet', 'unit');
        const twoByTwo = createNewArray(
            [
                [NumberValueObject.create(11), NumberValueObject.create(12)],
                [NumberValueObject.create(21), NumberValueObject.create(22)],
            ],
            2,
            2
        );
        runtime.setRuntimeData(twoByTwo as never);

        expect(runtime.getUnitArrayFormula().unit?.sheet?.[3]?.[3]).toEqual({
            startRow: 3,
            startColumn: 3,
            endRow: 4,
            endColumn: 4,
        });
        expect(runtime.getUnitData().unit?.sheet?.getValue(3, 3)?.v).toBe(11);
        expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(4, 4)?.v).toBe(22);
    });

    it('should return #SPILL when array exceeds worksheet boundary', () => {
        const { runtime } = createRuntimeService();
        runtime.setCurrent(9, 9, 10, 10, 'sheet', 'unit');
        const twoByTwo = createNewArray(
            [
                [NumberValueObject.create(1), NumberValueObject.create(2)],
                [NumberValueObject.create(3), NumberValueObject.create(4)],
            ],
            2,
            2
        );

        runtime.setRuntimeData(twoByTwo as never);
        expect(runtime.getUnitData().unit?.sheet?.getValue(9, 9)?.v).toBe(ErrorType.SPILL);
        expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(9, 9)?.v).toBe(ErrorType.SPILL);
    });

    it('should return #VALUE when a declared single-cell array formula produces multiple cells', () => {
        const { runtime, arrayFormulaRange } = createRuntimeService();
        arrayFormulaRange.unit.sheet = {
            1: {
                1: {
                    startRow: 1,
                    startColumn: 1,
                    endRow: 1,
                    endColumn: 1,
                },
            },
        };

        runtime.setCurrent(1, 1, 10, 10, 'sheet', 'unit');
        const twoByTwo = createNewArray(
            [
                [NumberValueObject.create(1), NumberValueObject.create(2)],
                [NumberValueObject.create(3), NumberValueObject.create(4)],
            ],
            2,
            2
        );

        runtime.setRuntimeData(twoByTwo as never);
        expect(runtime.getUnitData().unit?.sheet?.getValue(1, 1)?.v).toBe(ErrorType.VALUE);
        expect(runtime.getRuntimeClearArrayFormulaCellData().unit?.sheet?.getValue(1, 1)?.v).toBe(ErrorType.VALUE);
        expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(1, 1)?.v).toBe(ErrorType.VALUE);
        expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(1, 2)).toBeUndefined();
    });

    it('should not treat previous cells of the same array formula as spill blockers', () => {
        const { runtime, unitDataMatrix, arrayFormulaCellData, arrayFormulaRange } = createRuntimeService();
        arrayFormulaRange.unit.sheet = {
            3: {
                3: {
                    startRow: 3,
                    startColumn: 3,
                    endRow: 4,
                    endColumn: 4,
                },
            },
        };
        unitDataMatrix.setValue(3, 4, { v: 12 });
        arrayFormulaCellData.setValue(3, 4, { v: 12 });

        runtime.setCurrent(3, 3, 10, 10, 'sheet', 'unit');
        const twoByTwo = createNewArray(
            [
                [NumberValueObject.create(11), NumberValueObject.create(12)],
                [NumberValueObject.create(21), NumberValueObject.create(22)],
            ],
            2,
            2
        );

        runtime.setRuntimeData(twoByTwo as never);
        expect(runtime.getUnitData().unit?.sheet?.getValue(3, 3)?.v).toBe(11);
        expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(3, 4)?.v).toBe(12);
    });

    it.each([
        { cell: { v: '12', t: CellValueType.NUMBER }, blocked: false },
        { cell: { v: '1.2e1', t: CellValueType.NUMBER }, blocked: false },
        { cell: { v: '13', t: CellValueType.NUMBER }, blocked: true },
        { cell: { v: '12', t: CellValueType.STRING }, blocked: true },
        { cell: { v: '12', t: CellValueType.FORCE_STRING }, blocked: true },
        { cell: { v: 'invalid', t: CellValueType.NUMBER }, blocked: true },
    ])('recognizes imported numeric array results without overwriting real blockers: $cell', ({ cell, blocked }) => {
        const { injector, runtime, unitDataMatrix, arrayFormulaCellData, arrayFormulaRange } = createRuntimeService();
        try {
            arrayFormulaRange.unit.sheet = {
                3: { 3: { startRow: 3, startColumn: 3, endRow: 3, endColumn: 4 } },
            };
            unitDataMatrix.setValue(3, 4, { ...cell });
            arrayFormulaCellData.setValue(3, 4, { v: 12, t: CellValueType.NUMBER });
            runtime.setCurrent(3, 3, 10, 10, 'sheet', 'unit');
            runtime.setRuntimeData(createNewArray([[NumberValueObject.create(11), NumberValueObject.create(12)]], 1, 2));
            expect(runtime.getUnitData().unit?.sheet?.getValue(3, 3)?.v).toBe(blocked ? ErrorType.SPILL : 11);
            if (blocked) {
                expect(unitDataMatrix.getValue(3, 4)).toEqual(cell);
            }
        } finally {
            injector.dispose();
        }
    });

    it('should return #SPILL when a real value is entered into the previous array formula range', () => {
        const { runtime, unitDataMatrix, arrayFormulaCellData, arrayFormulaRange } = createRuntimeService();
        arrayFormulaRange.unit.sheet = {
            3: {
                3: {
                    startRow: 3,
                    startColumn: 3,
                    endRow: 4,
                    endColumn: 4,
                },
            },
        };
        unitDataMatrix.setValue(3, 4, { v: 12 });
        unitDataMatrix.setValue(4, 3, { v: 21 });
        unitDataMatrix.setValue(4, 4, { v: 111 });
        arrayFormulaCellData.setValue(3, 3, { v: 11 });
        arrayFormulaCellData.setValue(3, 4, { v: 12 });
        arrayFormulaCellData.setValue(4, 3, { v: 21 });

        runtime.setCurrent(3, 3, 10, 10, 'sheet', 'unit');
        const twoByTwo = createNewArray(
            [
                [NumberValueObject.create(11), NumberValueObject.create(12)],
                [NumberValueObject.create(21), NumberValueObject.create(22)],
            ],
            2,
            2
        );

        runtime.setRuntimeData(twoByTwo as never);
        expect(runtime.getUnitData().unit?.sheet?.getValue(3, 3)?.v).toBe(ErrorType.SPILL);
        expect(runtime.getUnitData().unit?.sheet?.getValue(3, 4)).toEqual({ v: null, t: null });
        expect(runtime.getUnitData().unit?.sheet?.getValue(4, 3)).toEqual({ v: null, t: null });
        expect(runtime.getUnitData().unit?.sheet?.getValue(4, 4)?.v).toBe(111);
        expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(3, 3)?.v).toBe(ErrorType.SPILL);
        expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(4, 4)).toBeUndefined();
    });

    it('should not mark real spill blockers as array formula cell data', () => {
        const { runtime, unitDataMatrix, arrayFormulaCellData, arrayFormulaRange } = createRuntimeService();
        arrayFormulaRange.unit.sheet = {
            3: {
                3: {
                    startRow: 3,
                    startColumn: 3,
                    endRow: 4,
                    endColumn: 4,
                },
            },
        };
        unitDataMatrix.setValue(3, 4, { v: 12 });
        unitDataMatrix.setValue(4, 3, { v: 222 });
        unitDataMatrix.setValue(4, 4, { v: 111 });
        arrayFormulaCellData.setValue(3, 3, { v: ErrorType.SPILL });
        arrayFormulaCellData.setValue(3, 4, { v: 12 });

        runtime.setCurrent(3, 3, 10, 10, 'sheet', 'unit');
        const twoByTwo = createNewArray(
            [
                [NumberValueObject.create(11), NumberValueObject.create(12)],
                [NumberValueObject.create(21), NumberValueObject.create(22)],
            ],
            2,
            2
        );

        runtime.setRuntimeData(twoByTwo as never);
        expect(runtime.getUnitData().unit?.sheet?.getValue(3, 3)?.v).toBe(ErrorType.SPILL);
        expect(runtime.getUnitData().unit?.sheet?.getValue(3, 4)).toEqual({ v: null, t: null });
        expect(runtime.getUnitData().unit?.sheet?.getValue(4, 3)?.v).toBe(222);
        expect(runtime.getUnitData().unit?.sheet?.getValue(4, 4)?.v).toBe(111);
        expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(3, 3)?.v).toBe(ErrorType.SPILL);
        expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(4, 3)).toBeUndefined();
        expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(4, 4)).toBeUndefined();
    });

    it('should preserve a real blocker even when stale array formula cell data still has the edited cell', () => {
        const { runtime, unitDataMatrix, arrayFormulaCellData, arrayFormulaRange } = createRuntimeService();
        arrayFormulaRange.unit.sheet = {
            3: {
                3: {
                    startRow: 3,
                    startColumn: 3,
                    endRow: 4,
                    endColumn: 4,
                },
            },
        };
        unitDataMatrix.setValue(3, 4, { v: 12 });
        unitDataMatrix.setValue(4, 3, { v: 222 });
        arrayFormulaCellData.setValue(3, 3, { v: 11 });
        arrayFormulaCellData.setValue(3, 4, { v: 12 });
        arrayFormulaCellData.setValue(4, 3, { v: 21 });

        runtime.setCurrent(3, 3, 10, 10, 'sheet', 'unit');
        const twoByTwo = createNewArray(
            [
                [NumberValueObject.create(11), NumberValueObject.create(12)],
                [NumberValueObject.create(21), NumberValueObject.create(22)],
            ],
            2,
            2
        );

        runtime.setRuntimeData(twoByTwo as never);
        expect(runtime.getUnitData().unit?.sheet?.getValue(3, 3)?.v).toBe(ErrorType.SPILL);
        expect(runtime.getUnitData().unit?.sheet?.getValue(3, 4)).toEqual({ v: null, t: null });
        expect(runtime.getUnitData().unit?.sheet?.getValue(4, 3)?.v).toBe(222);
        expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(3, 3)?.v).toBe(ErrorType.SPILL);
        expect(runtime.getRuntimeArrayFormulaCellData().unit?.sheet?.getValue(4, 3)).toBeUndefined();
    });

    it.each([
        { f: '=FORMULATEXT(D2)' },
        { si: 'sharedFormula' },
    ])('preserves a formula result when another formula spills into its cell: %j', (cell) => {
        const { injector, runtime, unitDataMatrix, arrayFormulaCellData, arrayFormulaRange } = createRuntimeService();
        try {
            arrayFormulaRange.unit.sheet = {
                3: { 3: { startRow: 3, startColumn: 3, endRow: 3, endColumn: 4 } },
            };
            unitDataMatrix.setValue(3, 4, { ...cell });
            arrayFormulaCellData.setValue(3, 4, { v: '=NA()', t: CellValueType.STRING });
            runtime.setCurrent(3, 4, 10, 10, 'sheet', 'unit');
            runtime.setRuntimeData(StringValueObject.create('=NA()'));

            runtime.setCurrent(3, 3, 10, 10, 'sheet', 'unit');
            runtime.setRuntimeData(createNewArray([[NumberValueObject.create(1), NumberValueObject.create(2)]], 1, 2));

            expect(runtime.getUnitData().unit?.sheet?.getValue(3, 3)?.v).toBe(ErrorType.SPILL);
            expect(runtime.getUnitData().unit?.sheet?.getValue(3, 4)?.v).toBe('=NA()');
            expect(unitDataMatrix.getValue(3, 4)).toEqual(cell);
        } finally {
            injector.dispose();
        }
    });

    it('should manage feature caches and embedded map', () => {
        const { runtime } = createRuntimeService();
        runtime.setCurrent(4, 5, 20, 20, 'sheet', 'unit');
        runtime.setUnitArrayFormulaEmbeddedMap();
        expect(runtime.getUnitArrayFormulaEmbeddedMap().unit?.sheet?.[4]?.[5]).toBe(true);

        runtime.setRuntimeFeatureRange('feature-a', { unit: { sheet: [] } } as never);
        runtime.setRuntimeFeatureCellData('feature-a', { unit: {} } as never);
        runtime.setDependencyTreeModelData([{ treeId: 1 } as never]);

        expect(runtime.getRuntimeFeatureRange()['feature-a']).toEqual({ unit: { sheet: [] } });
        expect(runtime.getRuntimeFeatureCellData()['feature-a']).toEqual({ unit: {} });
        expect(runtime.getDependencyTreeModelData()).toEqual([{ treeId: 1 }]);
    });

    it('should dispose and clear runtime feature caches', () => {
        const { runtime } = createRuntimeService();
        runtime.setRuntimeFeatureRange('feature-a', { unit: {} } as never);
        runtime.setRuntimeFeatureCellData('feature-a', { unit: {} } as never);
        runtime.dispose();
        expect(runtime.getRuntimeFeatureRange()).toEqual({});
        expect(runtime.getRuntimeFeatureCellData()).toEqual({});
    });
});

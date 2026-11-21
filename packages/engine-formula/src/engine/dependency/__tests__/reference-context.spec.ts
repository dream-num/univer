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

import type { Workbook } from '@univerjs/core';
import { IUniverInstanceService, LocaleType, ObjectMatrix, UniverInstanceType } from '@univerjs/core';
import { expect, it } from 'vitest';
import type { LexerNode } from '../../analysis/lexer-node';
import { CustomFunction } from '../../../functions/custom-function';
import { Sheet } from '../../../functions/information/sheet';
import { Rows } from '../../../functions/lookup/rows';
import { Sum } from '../../../functions/math/sum';
import { ICalculateFormulaService } from '../../../services/calculate-formula.service';
import { IFormulaCurrentConfigService } from '../../../services/current-data.service';
import { IFeatureCalculationManagerService } from '../../../services/feature-calculation-manager.service';
import { IFunctionService } from '../../../services/function.service';
import { FormulaExecuteStageType, IFormulaRuntimeService } from '../../../services/runtime.service';
import { createCommandTestBed } from '../../analysis/__tests__/create-command-test-bed';
import { Lexer } from '../../analysis/lexer';
import { AstTreeBuilder } from '../../analysis/parser';
import { BaseAstNode } from '../../ast-node/base-ast-node';
import { NodeType } from '../../ast-node/node-type';
import { ReferenceContext } from '../reference-context';

class CustomAstFunction extends BaseAstNode {
    override get nodeType(): NodeType {
        return NodeType.FUNCTION;
    }
}

it('selects order and size sensitive references while retaining ordinary formula caches', () => {
    const sheets = Object.fromEntries(['Main', 'Start', 'End', 'Middle'].map((name) => [name, {
        id: name,
        name,
        rowCount: 4,
        columnCount: 4,
    }]));
    const bed = createCommandTestBed({ id: 'test', name: 'test', appVersion: '1.3.1', locale: LocaleType.EN_US, styles: {}, sheetOrder: ['Main', 'Start', 'End', 'Middle'], sheets });
    try {
        const injector = bed.univer.__getInjector();
        bed.get(IFunctionService).registerExecutors(
            injector.createInstance(Sum, 'SUM'),
            injector.createInstance(Sheet, 'SHEET'),
            injector.createInstance(Rows, 'ROWS')
        );
        const custom = injector.createInstance(CustomFunction, 'CUSTOMSHEETS');
        custom.needsSheetsInfo = true;
        const customSize = injector.createInstance(CustomFunction, 'CUSTOMSIZE');
        customSize.needsSheetRowColumnCount = true;
        bed.get(IFunctionService).registerExecutors(custom, customSize);
        const config = bed.get(IFormulaCurrentConfigService);
        config.load({ formulaData: {}, arrayFormulaCellData: {}, arrayFormulaRange: {}, forceCalculate: false, dirtyRanges: [], dirtyNameMap: {}, dirtyDefinedNameMap: {}, dirtyUnitFeatureMap: {}, dirtyUnitOtherFormulaMap: {}, allUnitData: { test: bed.sheetData } });
        bed.get(IFormulaRuntimeService).setCurrent(0, 0, 4, 4, 'Main', 'test');
        const context = new ReferenceContext();
        let order = ['Main', 'Start', 'End', 'Middle'];
        const info = (unitId: string) => ({ ...config.getSheetsInfo(unitId), sheetOrder: order });
        const affected = (formula: string) => {
            const node = bed.get(AstTreeBuilder).parse(bed.get(Lexer).treeBuilder(formula) as LexerNode) as BaseAstNode;
            return context.isAffected(node, 'test', 'Main');
        };
        expect(context.update({ test: bed.sheetData }, info)).toBe(false);
        context.finish(true);
        order = ['Main', 'Start', 'Middle', 'End'];
        expect(context.update({ test: bed.sheetData }, info)).toBe(true);
        expect(affected('=SUM(Start:End!A1)')).toBe(true);
        expect(affected('=SHEET("Start")')).toBe(true);
        expect(affected('=CUSTOMSHEETS()')).toBe(true);
        expect(context.isAffected(new CustomAstFunction('CUSTOM_AST'), 'test', 'Main')).toBe(true);
        expect(affected('=CUSTOMSIZE()')).toBe(false);
        expect(affected('=SUM(Start!A1:A3)')).toBe(false);
        expect(affected('=SUM("Start:End!A1")')).toBe(false);
        expect(affected('=A1')).toBe(false);
        context.finish(false);
        expect(context.update({ test: bed.sheetData }, info)).toBe(true);
        expect(affected('=SUM(Start:End!A1)')).toBe(true);
        context.finish(true);
        bed.sheetData.Start.rowCount = 6;
        bed.sheetData.Start.columnCount = 6;
        expect(context.update({ test: bed.sheetData }, info)).toBe(true);
        expect(affected('=SUM(Start!A:A)')).toBe(true);
        expect(affected('=ROWS(Start!A:A)')).toBe(true);
        expect(affected('=SUM(Start!1:1)')).toBe(true);
        expect(affected('=SUM(Start!A1:A6)')).toBe(true);
        expect(affected('=SUM(Start!A1:A3)')).toBe(false);
        expect(affected('=SUM(Start:End!A1)')).toBe(false);
        expect(context.update({ test: bed.sheetData }, info)).toBe(false);
        expect(affected('=SUM(Start!A:A)')).toBe(false);
        bed.sheetData.Main.rowCount = 6;
        expect(context.update({ test: bed.sheetData }, info)).toBe(true);
        expect(affected('=CUSTOMSIZE()')).toBe(true);
    } finally { bed.univer.dispose(); }
});

it.each([false, true])('propagates dirty features once to formulas and chained features (reverse registration: %s)', async (reverseRegistration) => {
    const bed = createCommandTestBed({ id: 'test', name: 'test', appVersion: '1.3.1', locale: LocaleType.EN_US, styles: {}, sheetOrder: ['s'], sheets: { s: { id: 's', name: 'Sheet', rowCount: 10, columnCount: 10 } } });
    const service = bed.get(ICalculateFormulaService);
    let featureValue = 41;
    const executions: FormulaExecuteStageType[] = [];
    const chainedExecutions: FormulaExecuteStageType[] = [];
    const observed: unknown[][] = [];
    const subscription = service.executionCompleteListener$.subscribe((data) => {
        observed.push([
            data.unitData.test?.s?.getValue(0, 0)?.v,
            data.unitData.test?.s?.getValue(0, 2)?.v,
            data.unitData.test?.s?.getValue(0, 4)?.v,
        ]);
    });
    try {
        bed.get(IFeatureCalculationManagerService).register('test', 's', 'feature', {
            unitId: 'test',
            subUnitId: 's',
            dependencyRanges: [],
            getDirtyData: (dirty) => {
                const stage = bed.get(IFormulaRuntimeService).getFormulaExecuteStage();
                if (stage === FormulaExecuteStageType.CURRENTLY_CALCULATING
                    || stage === FormulaExecuteStageType.CURRENTLY_CALCULATING_ARRAY_FORMULA) {
                    executions.push(stage);
                }
                return {
                    runtimeCellData: { test: { s: new ObjectMatrix({ 0: { 1: { v: featureValue } } }) } },
                    dirtyRanges: dirty.forceCalculation || dirty.dirtyUnitFeatureMap.test?.s?.feature
                        ? { test: { s: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 }] } }
                        : {},
                };
            },
        });
        bed.get(IFeatureCalculationManagerService).register('test', 's', 'chained', {
            unitId: 'test',
            subUnitId: 's',
            dependencyRanges: [{ unitId: 'test', sheetId: 's', range: { startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 } }],
            getDirtyData: (dirty, runtime) => {
                const stage = bed.get(IFormulaRuntimeService).getFormulaExecuteStage();
                if (stage === FormulaExecuteStageType.CURRENTLY_CALCULATING
                    || stage === FormulaExecuteStageType.CURRENTLY_CALCULATING_ARRAY_FORMULA) {
                    chainedExecutions.push(stage);
                }
                const input = runtime.runtimeFeatureCellData.feature?.test?.s?.getValue(0, 1)?.v;
                return {
                    runtimeCellData: { test: { s: new ObjectMatrix({ 0: { 3: { v: Number(input ?? 0) * 2 } } }) } },
                    dirtyRanges: dirty.forceCalculation || dirty.dirtyRanges.some(({ range }) =>
                        range.startRow === 0 && range.endRow === 0 && range.startColumn === 1 && range.endColumn === 1)
                        ? { test: { s: [{ startRow: 0, endRow: 0, startColumn: 3, endColumn: 3 }] } }
                        : {},
                };
            },
        });
        if (reverseRegistration) {
            const features = bed.get(IFeatureCalculationManagerService);
            const registration = features.get('test', 's', 'feature')!;
            features.remove('test', 's', ['feature']);
            features.register('test', 's', 'feature', registration);
        }
        const config = { formulaData: { test: { s: { 0: { 0: { f: '=B1' }, 2: { f: '=5' }, 4: { f: '=D1' } } } } }, arrayFormulaCellData: {}, arrayFormulaRange: {}, forceCalculate: true, dirtyRanges: [], dirtyNameMap: {}, dirtyDefinedNameMap: {}, dirtyUnitFeatureMap: {}, dirtyUnitOtherFormulaMap: {} };
        await service.execute(config);
        featureValue = 42;
        bed.get(IUniverInstanceService).getUnit<Workbook>(bed.unitId, UniverInstanceType.UNIVER_SHEET)!.getSheetBySheetId(bed.sheetId)!.setRowCount(11);
        await service.execute({ ...config, forceCalculate: false, dirtyReferenceUnits: ['test'] });
        featureValue = 43;
        executions.length = 0;
        chainedExecutions.length = 0;
        const dirtyUnitFeatureMap = { test: { s: { feature: true } } };
        await service.execute({ ...config, forceCalculate: false, dirtyUnitFeatureMap });
        expect(observed).toEqual([[41, 5, 82], [42, undefined, 84], [43, undefined, 86]]);
        expect(executions).toHaveLength(1);
        expect(chainedExecutions).toContain(FormulaExecuteStageType.CURRENTLY_CALCULATING);
        expect(dirtyUnitFeatureMap).toEqual({ test: { s: { feature: true } } });
        expect(bed.get(IFormulaCurrentConfigService).isForceCalculate()).toBe(false);
        executions.length = 0;
        chainedExecutions.length = 0;
        await service.execute({ ...config, forceCalculate: false, dirtyRanges: [
            { unitId: 'test', sheetId: 's', range: { startRow: 0, endRow: 0, startColumn: 5, endColumn: 5 } },
        ] });
        expect(observed[3]).toEqual([undefined, undefined, undefined]);
        expect(executions).toHaveLength(0);
        expect(chainedExecutions).toHaveLength(0);
    } finally {
        subscription.unsubscribe();
        bed.univer.dispose();
    }
});

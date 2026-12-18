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

import type { ICommandInfo } from '@univerjs/core';
import { DesktopLogService, ICommandService, ILogService, Injector } from '@univerjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    SetCellFormulaDependencyCalculationMutation,
    SetCellFormulaDependencyCalculationResultMutation,
    SetFormulaCalculationNotificationMutation,
    SetFormulaCalculationStartMutation,
    SetFormulaCalculationStopMutation,
    SetFormulaDependencyCalculationMutation,
    SetFormulaDependencyCalculationResultMutation,
    SetFormulaStringBatchCalculationMutation,
    SetFormulaStringBatchCalculationResultMutation,
    SetQueryFormulaDependencyAllMutation,
    SetQueryFormulaDependencyAllResultMutation,
    SetQueryFormulaDependencyMutation,
    SetQueryFormulaDependencyResultMutation,
    SetTriggerFormulaCalculationStartMutation,
} from '../../commands/mutations/set-formula-calculation.mutation';
import { ENGINE_FORMULA_RETURN_DEPENDENCY_TREE } from '../../config/config';
import { FormulaQueryService } from '../../services/formula-query.service';
import { FormulaCalculationSessionService } from '../../services/formula/formula-calculation-session.service';
import { FFormula } from '../f-formula';

interface ICommandServiceMock {
    hasCommand: ReturnType<typeof vi.fn>;
    executeCommand: ReturnType<typeof vi.fn>;
    onCommandExecuted: (callback: (commandInfo: ICommandInfo) => void) => { dispose: () => void };
    emit: (id: string, params?: unknown) => void;
}

function createCommandServiceMock(): ICommandServiceMock {
    const callbacks = new Set<(commandInfo: ICommandInfo) => void>();
    return {
        hasCommand: vi.fn(() => true),
        executeCommand: vi.fn(async () => true),
        onCommandExecuted: (callback: (commandInfo: ICommandInfo) => void) => {
            callbacks.add(callback);
            return {
                dispose: () => callbacks.delete(callback),
            };
        },
        emit: (id: string, params?: unknown) => {
            callbacks.forEach((callback) => callback({ id, params } as ICommandInfo));
        },
    };
}

function createFFormula() {
    const commandService = createCommandServiceMock();
    const configService = {
        setConfig: vi.fn(),
    };
    const lexerTreeBuilder = {
        moveFormulaRefOffset: vi.fn(() => '=B2'),
        sequenceNodesBuilder: vi.fn(() => ['SUM', 'A1']),
        getFormulaExprTree: vi.fn(() => ({ value: 'SUM(A1)', children: [], startIndex: 0 })),
    };
    const functionService = {
        hasExecutor: vi.fn(() => true),
    };
    const definedNamesService = {
        getValueByName: vi.fn(() => undefined),
    };
    const superTableService = {
        getTable: vi.fn(() => undefined),
    };
    const injector = new Injector([
        [ILogService, { useClass: DesktopLogService }],
        [FormulaCalculationSessionService],
        [ICommandService, { useValue: commandService as never }],
        [FormulaQueryService],
    ]);

    const formula = new FFormula(
        commandService as never,
        injector,
        lexerTreeBuilder as never,
        configService as never,
        functionService as never,
        definedNamesService as never,
        superTableService as never
    );

    return {
        formula,
        queries: injector.get(FormulaQueryService),
        commandService,
        configService,
        lexerTreeBuilder,
        functionService,
        definedNamesService,
        superTableService,
    };
}

describe('FFormula', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('should delegate lexer tree methods', () => {
        const { formula, lexerTreeBuilder } = createFFormula();

        expect(formula.moveFormulaRefOffset('=A1', 1, 1)).toBe('=B2');
        expect(lexerTreeBuilder.moveFormulaRefOffset).toHaveBeenCalledWith('=A1', 1, 1, undefined);

        expect(formula.sequenceNodesBuilder('=SUM(A1)')).toEqual(['SUM', 'A1']);
        lexerTreeBuilder.sequenceNodesBuilder.mockReturnValueOnce(undefined as never);
        expect(formula.sequenceNodesBuilder('=X')).toEqual([]);
    });

    it('should execute start/stop commands and listen to command events', () => {
        const { formula, commandService } = createFFormula();
        const onStart = vi.fn();
        const onEnd = vi.fn();
        const onProgress = vi.fn();

        formula.executeCalculation();
        expect(commandService.executeCommand).toHaveBeenCalledWith(
            SetTriggerFormulaCalculationStartMutation.id,
            { commands: [], forceCalculation: true },
            { onlyLocal: true }
        );

        formula.stopCalculation();
        expect(commandService.executeCommand).toHaveBeenCalledWith(SetFormulaCalculationStopMutation.id, {});

        formula.calculationStart(onStart);
        formula.calculationEnd(onEnd);
        formula.calculationProcessing(onProgress);

        commandService.emit(SetFormulaCalculationStartMutation.id, { forceCalculation: true });
        commandService.emit(SetFormulaCalculationNotificationMutation.id, { functionsExecutedState: 1 });
        commandService.emit(SetFormulaCalculationNotificationMutation.id, {
            stageInfo: {
                totalFormulasToCalculate: 1,
                completedFormulasCount: 1,
                totalArrayFormulasToCalculate: 0,
                completedArrayFormulasCount: 0,
                formulaCycleIndex: 0,
                stage: 4,
            },
        });

        expect(onStart).toHaveBeenCalledWith(true);
        expect(onEnd).toHaveBeenCalledWith(1);
        expect(onProgress).toHaveBeenCalledTimes(1);
    });

    it('should set formula configs', () => {
        const { formula, configService } = createFFormula();

        formula.setFormulaReturnDependencyTree(true);

        expect(configService.setConfig).toHaveBeenCalledWith(ENGINE_FORMULA_RETURN_DEPENDENCY_TREE, true);
    });

    it('should execute formulas and resolve results', async () => {
        const { formula, commandService } = createFFormula();
        const pending = formula.executeFormulas({ unit: { sheet: {} } }, 100);

        const { requestId } = commandService.executeCommand.mock.calls[0][1];
        commandService.emit(SetFormulaStringBatchCalculationResultMutation.id, {
            requestId,
            result: { unit: { sheet: { 0: { 0: [{ value: 1, formula: '=1' }] } } } },
        });
        await expect(pending).resolves.toEqual({ unit: { sheet: { 0: { 0: [{ value: 1, formula: '=1' }] } } } });

        expect(commandService.executeCommand).toHaveBeenCalledWith(
            SetFormulaStringBatchCalculationMutation.id,
            { requestId, deadline: expect.any(Number), formulas: { unit: { sheet: {} } } },
            { onlyLocal: true }
        );
    });

    it('correlates out-of-order queries and sends overrides only with the requested batch', async () => {
        const { formula, commandService } = createFFormula();
        const overrides = { unit: { sheet: { 0: { 0: { v: 9 } } } } };
        const first = formula.executeFormulas({}, { overrides });
        const second = formula.executeFormulas({});
        const [a, b] = commandService.executeCommand.mock.calls.map((call) => call[1]);
        expect(a.overrides).toEqual(overrides);
        expect(b.overrides).toBeUndefined();
        expect(a.requestId).not.toBe(b.requestId);
        commandService.emit(SetFormulaStringBatchCalculationResultMutation.id, { requestId: b.requestId, result: { b: {} } });
        commandService.emit(SetFormulaStringBatchCalculationResultMutation.id, { requestId: a.requestId, result: { a: {} } });
        await expect(first).resolves.toEqual({ a: {} });
        await expect(second).resolves.toEqual({ b: {} });
    });

    it('routes concurrent cell and value responses by request ID and rejects old workers without cell results', async () => {
        const { formula, queries, commandService } = createFFormula();
        const values = formula.executeFormulas({});
        const cells = queries.executeFormulaCells({}, { overrides: {} });
        const [a, b] = commandService.executeCommand.mock.calls.map((call) => call[1]);
        expect(a.returnCells).toBeUndefined();
        expect(b.returnCells).toBe(true);
        const cellResults = { book: { data: { 0: { 0: [{ formula: '=1', cells: [[{ v: 1 }]] }] } } } };
        commandService.emit(SetFormulaStringBatchCalculationResultMutation.id, { requestId: b.requestId, cellResults });
        commandService.emit(SetFormulaStringBatchCalculationResultMutation.id, { requestId: a.requestId, result: {} });
        await expect(cells).resolves.toEqual(cellResults);
        await expect(values).resolves.toEqual({});

        const legacy = queries.executeFormulaCells({});
        const { requestId } = commandService.executeCommand.mock.calls[2][1];
        commandService.emit(SetFormulaStringBatchCalculationResultMutation.id, { requestId, result: {} });
        await expect(legacy).rejects.toThrow(/no result/);
    });

    it('rejects an obsolete preview and ignores its late response', async () => {
        const { formula, commandService } = createFFormula();
        const first = formula.executeFormulas({}, { overrides: { unit: { sheet: { 0: { 0: { v: 1 } } } } } });
        const { requestId } = commandService.executeCommand.mock.calls[0][1];
        commandService.emit(SetFormulaCalculationStartMutation.id, {});
        await expect(first).rejects.toThrow('Workbook changed');
        const second = formula.executeFormulas({});
        commandService.emit(SetFormulaStringBatchCalculationResultMutation.id, { requestId, result: { stale: {} } });
        commandService.emit(SetFormulaStringBatchCalculationResultMutation.id, {
            requestId: commandService.executeCommand.mock.calls[1][1].requestId,
            result: { current: {} },
        });
        await expect(second).resolves.toEqual({ current: {} });
    });

    it('rejects a response past its deadline even before the timer callback runs', async () => {
        vi.useFakeTimers();
        const { formula, commandService } = createFFormula();
        const pending = formula.executeFormulas({}, { timeout: 10, overrides: {} });
        const { requestId, deadline } = commandService.executeCommand.mock.calls[0][1];
        expect(deadline).toBe(Date.now() + 10);
        vi.setSystemTime(deadline + 1);
        commandService.emit(SetFormulaStringBatchCalculationResultMutation.id, { requestId, result: {} });
        await expect(pending).rejects.toThrow('Formula batch calculation timeout');
    });

    it('should reject executeFormulas for empty result or timeout', async () => {
        const { formula, commandService } = createFFormula();
        const emptyResult = formula.executeFormulas({ unit: { sheet: {} } }, 100);
        commandService.emit(SetFormulaStringBatchCalculationResultMutation.id, { requestId: commandService.executeCommand.mock.calls[0][1].requestId, result: null });
        await expect(emptyResult).rejects.toThrow('Formula batch calculation returned no result');

        vi.useFakeTimers();
        const timeoutResult = expect(formula.executeFormulas({ unit: { sheet: {} } }, 1)).rejects.toThrow('Formula batch calculation timeout');
        await vi.advanceTimersByTimeAsync(2);
        await timeoutResult;
    });

    it('should query all dependency trees', async () => {
        const { formula, commandService } = createFFormula();
        const pending = formula.getAllDependencyTrees(100);
        commandService.emit(SetFormulaDependencyCalculationResultMutation.id, { result: [{ treeId: 1 }] });
        await expect(pending).resolves.toEqual([{ treeId: 1 }]);

        const emptyPending = formula.getAllDependencyTrees(100);
        commandService.emit(SetFormulaDependencyCalculationResultMutation.id, { result: null });
        await expect(emptyPending).resolves.toEqual([]);

        expect(commandService.executeCommand).toHaveBeenCalledWith(
            SetFormulaDependencyCalculationMutation.id,
            undefined,
            { onlyLocal: true }
        );
    });

    it('should query cell dependency tree', async () => {
        const { formula, commandService } = createFFormula();
        const pending = formula.getCellDependencyTree(
            { unitId: 'u', sheetId: 's', row: 1, column: 2 },
            100
        );
        commandService.emit(SetCellFormulaDependencyCalculationResultMutation.id, { result: { treeId: 11 } });
        await expect(pending).resolves.toEqual({ treeId: 11 });

        expect(commandService.executeCommand).toHaveBeenCalledWith(
            SetCellFormulaDependencyCalculationMutation.id,
            { unitId: 'u', sheetId: 's', row: 1, column: 2 },
            { onlyLocal: true }
        );
    });

    it('should query range dependents and in-range formulas', async () => {
        const { formula, commandService } = createFFormula();
        const ranges = [{ unitId: 'u', sheetId: 's', range: { startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 } }];

        const dependents = formula.getRangeDependents(ranges, 100);
        commandService.emit(SetQueryFormulaDependencyResultMutation.id, { result: [{ treeId: 2 }] });
        await expect(dependents).resolves.toEqual([{ treeId: 2 }]);

        const inRanges = formula.getInRangeFormulas(ranges, 100);
        commandService.emit(SetQueryFormulaDependencyResultMutation.id, { result: null });
        await expect(inRanges).resolves.toEqual([]);

        expect(commandService.executeCommand).toHaveBeenCalledWith(
            SetQueryFormulaDependencyMutation.id,
            { unitRanges: ranges },
            { onlyLocal: true }
        );
        expect(commandService.executeCommand).toHaveBeenCalledWith(
            SetQueryFormulaDependencyMutation.id,
            { unitRanges: ranges, isInRange: true },
            { onlyLocal: true }
        );
    });

    it('should query dependents and in-range formulas in one call', async () => {
        const { formula, commandService } = createFFormula();
        const ranges = [{ unitId: 'u', sheetId: 's', range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 } }];

        const pending = formula.getRangeDependentsAndInRangeFormulas(ranges, 100);
        commandService.emit(SetQueryFormulaDependencyAllResultMutation.id, {
            result: {
                dependents: [{ treeId: 3 }],
                inRanges: [{ treeId: 4 }],
            },
        });
        await expect(pending).resolves.toEqual({
            dependents: [{ treeId: 3 }],
            inRanges: [{ treeId: 4 }],
        });

        const emptyPending = formula.getRangeDependentsAndInRangeFormulas(ranges, 100);
        commandService.emit(SetQueryFormulaDependencyAllResultMutation.id, { result: null });
        await expect(emptyPending).resolves.toEqual({ dependents: [], inRanges: [] });

        expect(commandService.executeCommand).toHaveBeenCalledWith(
            SetQueryFormulaDependencyAllMutation.id,
            { unitRanges: ranges },
            { onlyLocal: true }
        );
    });

    it('should delegate getFormulaExpressTree with bound providers', () => {
        const { formula, lexerTreeBuilder, functionService, definedNamesService, superTableService } = createFFormula();
        const tree = formula.getFormulaExpressTree('=SUM(A1)', 'unit-1');

        expect(tree).toEqual({ value: 'SUM(A1)', children: [], startIndex: 0 });
        expect(lexerTreeBuilder.getFormulaExprTree).toHaveBeenCalledWith(
            '=SUM(A1)',
            'unit-1',
            expect.any(Function),
            expect.any(Function),
            expect.any(Function)
        );
    });
});

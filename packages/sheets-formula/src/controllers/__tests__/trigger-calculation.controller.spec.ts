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

import type { Dependency, IWorkbookData, Workbook } from '@univerjs/core';
import type { IExecutionInProgressParams } from '@univerjs/engine-formula';
import {
    CommandType,
    ICommandService,
    IConfigService,
    IUniverInstanceService,
    LifecycleService,
    LifecycleStages,
    LocaleService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import {
    ActiveDirtyManagerService,
    ENGINE_FORMULA_RETURN_DEPENDENCY_TREE,
    FormulaCalculationSessionController,
    FormulaCalculationSessionService,
    FormulaCalculationTriggerService,
    FormulaDataModel,
    FormulaExecutedStateType,
    FormulaExecuteStageType,
    FormulaResultApplicationType,
    IActiveDirtyManagerService,
    ICalculateFormulaService,
    RegisterOtherFormulaService,
    SetFormulaCalculationNotificationMutation,
    SetFormulaCalculationResultMutation,
    SetFormulaCalculationStartMutation,
    SetFormulaCalculationStopMutation,
    SetFormulaStringBatchCalculationMutation,
    SetTriggerFormulaCalculationStartMutation,
    UniverFormulaEnginePlugin,
} from '@univerjs/engine-formula';
import {
    CalculateResultApplyController,
    SetRangeValuesMutation,
    SetStyleCommand,
    UniverSheetsPlugin,
} from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { ICalculationProgress } from '../trigger-calculation.controller';
import { CalculationMode, PLUGIN_CONFIG_KEY_BASE } from '../../config/config';
import { createFacadeTestBed } from '../../facade/__tests__/create-test-bed';
import enUS from '../../locale/en-US';
import { UniverSheetsFormulaPlugin } from '../../plugin';
import { createFormulaTestBed } from '../../services/__tests__/util';
import { TriggerCalculationController } from '../trigger-calculation.controller';
import '@univerjs/engine-formula/facade';
import '@univerjs/sheets/facade';
import '../../facade';

function createWorkbookData(): IWorkbookData {
    return {
        id: 'test',
        appVersion: '3.0.0-alpha',
        locale: LocaleType.EN_US,
        name: 'test',
        sheetOrder: ['sheet1'],
        sheets: {
            sheet1: {
                id: 'sheet1',
                name: 'Sheet1',
                rowCount: 20,
                columnCount: 20,
                cellData: {
                    0: {
                        0: { f: '=SUM(B1)' },
                    },
                },
            },
        },
        styles: {},
    };
}

function createControllerTestBed(initialFormulaComputing = CalculationMode.WHEN_EMPTY) {
    const dependencies: Dependency[] = [
        [IActiveDirtyManagerService, { useClass: ActiveDirtyManagerService }],
        [FormulaCalculationTriggerService],
        [RegisterOtherFormulaService],
        [FormulaCalculationSessionService],
        [FormulaCalculationSessionController],
        [CalculateResultApplyController],
        [TriggerCalculationController],
    ];

    const testBed = createFacadeTestBed(createWorkbookData(), dependencies);
    const injector = testBed.injector;
    const commandService = injector.get(ICommandService);
    const configService = injector.get(IConfigService);

    configService.setConfig(PLUGIN_CONFIG_KEY_BASE, { initialFormulaComputing }, { merge: true });
    configService.setConfig(ENGINE_FORMULA_RETURN_DEPENDENCY_TREE, true);
    injector.get(IUniverInstanceService).getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)!.setCalculationSettings({ iterativeCalculation: true, maxIterations: 7, maxChange: 0.001 });

    [
        SetTriggerFormulaCalculationStartMutation,
        SetFormulaCalculationStartMutation,
        SetFormulaCalculationStopMutation,
        SetFormulaCalculationNotificationMutation,
        SetFormulaCalculationResultMutation,
        SetFormulaStringBatchCalculationMutation,
        SetRangeValuesMutation,
    ].forEach((command) => commandService.registerCommand(command));

    commandService.registerCommand({
        id: 'formula.test-dirty-1',
        type: CommandType.COMMAND,
        handler: () => true,
    });
    commandService.registerCommand({
        id: 'formula.test-dirty-2',
        type: CommandType.COMMAND,
        handler: () => true,
    });
    commandService.registerCommand({
        id: 'formula.test-dirty-restart',
        type: CommandType.COMMAND,
        handler: () => true,
    });

    const executedCommands: Array<{ id: string; params?: object; options?: object }> = [];
    const executedDisposable = commandService.onCommandExecuted((command, options) => {
        executedCommands.push({
            id: command.id,
            params: command.params as object | undefined,
            options: options as object | undefined,
        });
    });

    injector.get(FormulaCalculationTriggerService).start();
    injector.get(FormulaCalculationSessionController);
    injector.get(CalculateResultApplyController);
    const controller = injector.get(TriggerCalculationController);

    return {
        testBed,
        controller,
        commandService,
        formulaDataModel: injector.get(FormulaDataModel),
        activeDirtyManagerService: injector.get(IActiveDirtyManagerService),
        executedCommands,
        executedDisposable,
    };
}

async function settleInitialCalculation(testBed: ReturnType<typeof createControllerTestBed>): Promise<void> {
    await vi.advanceTimersByTimeAsync(10);
    if (testBed.executedCommands.some(({ id }) => id === SetFormulaCalculationStartMutation.id)) {
        await testBed.commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            functionsExecutedState: FormulaExecutedStateType.NOT_EXECUTED,
        });
    }
    testBed.executedCommands.length = 0;
}

describe('TriggerCalculationController', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    function createSharedFormulaTestBed() {
        vi.useRealTimers();
        const { univer, get } = createFormulaTestBed();
        onTestFinished(() => univer.dispose());
        const locale = get(LocaleService);
        locale.load({ [LocaleType.EN_US]: {} });
        locale.setLocale(LocaleType.EN_US);
        univer.registerPlugin(UniverSheetsFormulaPlugin, { initialFormulaComputing: CalculationMode.WHEN_EMPTY });
        return { api: FUniver.newAPI(univer), get };
    }

    function trackCycles(calculator: ICalculateFormulaService) {
        const cycles: number[] = [];
        const subscription = calculator.executionCompleteListener$.subscribe(({ circularReferences }) => {
            cycles.push(circularReferences?.length ?? 0);
        });
        onTestFinished(() => subscription.unsubscribe());
        return cycles;
    }

    it.each([
        { input: 'A3', source: 'B1', dependent: 'B3', formula: '=A1+SUM(OFFSET($B$1,0,0))' },
        { input: 'A3', source: 'B1', dependent: 'B3', formula: '=A1+SUM(OFFSET($B$1,0,0,,1))' },
        { input: 'A3', source: 'B1', dependent: 'B3', formula: '=A1+SUM(OFFSET($B$1:B1,0,0,1,))' },
        { input: 'A3', source: 'B1', dependent: 'B3', formula: '=A1+SUM(OFFSET(D1,0,0,,1),OFFSET(B$1,0,0,1,1))' },
        { input: 'C1', source: 'A2', dependent: 'C2', formula: '=A1+SUM(OFFSET($A2,0,0,1,))' },
    ])('keeps the locked OFFSET source when editing a cached shared formula $formula', async ({ input, source, dependent, formula }) => {
        const { api, get } = createSharedFormulaTestBed();
        const data = createWorkbookData();
        const anchor = { si: 'shared', f: formula, v: 2 };
        const follower = { si: 'shared', v: 3 };
        const last = { si: 'shared', v: 4 };
        const downstream = { f: '=C3*2', v: 8 };
        data.sheets.sheet1.cellData = input === 'A3'
            ? {
                0: { 0: { v: 1 }, 1: { v: 1 }, 2: anchor },
                1: { 0: { v: 2 }, 2: follower },
                2: { 0: { v: 3 }, 1: downstream, 2: last },
            }
            : {
                0: { 0: { v: 1 }, 1: { v: 2 }, 2: { v: 3 } },
                1: { 0: { v: 1 }, 2: downstream },
                2: { 0: anchor, 1: follower, 2: last },
            };
        const sheet = api.createWorkbook(data).getActiveSheet();
        const cycles = trackCycles(get(ICalculateFormulaService));
        get(LifecycleService).stage = LifecycleStages.Rendered;
        const calculated = () => api.getFormula().onCalculationResultApplied(10_000);
        const values = () => [sheet.getRange('C3').getValue(), sheet.getRange(dependent).getValue()];
        await calculated();
        expect(values()).toEqual([4, 8]);
        sheet.getRange(input).setValue(10);
        await calculated();
        expect(values()).toEqual([11, 22]);
        expect(cycles.at(-1)).toBe(0);
        sheet.getRange(source).setValue(5);
        await calculated();
        expect(values()).toEqual([15, 30]);
        expect(cycles.at(-1)).toBe(0);
    });

    it.each(['2025', "'2025'"])('preserves a locked OFFSET on sheet %s after AutoFill', async (qualifier) => {
        const { api, get } = createSharedFormulaTestBed();
        const data = createWorkbookData();
        data.sheets.sheet1.cellData = {
            0: { 0: { v: 1 }, 2: { f: `=A1+SUM(OFFSET(${qualifier}!$B$1,0,0))` } },
            1: { 0: { v: 2 } },
            2: { 0: { v: 3 } },
        };
        data.sheetOrder.push('year');
        data.sheets.year = { id: 'year', name: '2025', rowCount: 20, columnCount: 20, cellData: { 0: { 1: { v: 1 } } } };
        const workbook = api.createWorkbook(data);
        const sheet = workbook.getActiveSheet();
        const year = workbook.getSheetBySheetId('year')!;
        const cycles = trackCycles(get(ICalculateFormulaService));
        const calculated = () => api.getFormula().onCalculationResultApplied(10_000);
        const values = () => [sheet.getRange('C3').getValue(), year.getRange('B2').getValue()];
        get(LifecycleService).stage = LifecycleStages.Rendered;
        await calculated();
        expect(await sheet.getRange('C1').autoFill(sheet.getRange('C1:C3'))).toBe(true);
        await calculated();
        const sharedId = sheet.getRange('C2').getCellData()?.si;
        expect(sharedId).toBeTruthy();
        expect(sheet.getRange('C3').getCellData()?.si).toBe(sharedId);
        year.getRange('B2').setFormula('=Sheet1!C3*2');
        await calculated();
        expect(values()).toEqual([4, 8]);
        sheet.getRange('A3').setValue(10);
        await calculated();
        expect(values()).toEqual([11, 22]);
        year.getRange('B1').setValue(5);
        await calculated();
        expect(values()).toEqual([15, 30]);
        expect(Math.max(...cycles)).toBe(0);
    });

    it('tracks the selected OFFSET cell after AutoFill and retargeting a shared formula', async () => {
        const { api, get } = createSharedFormulaTestBed();
        const data = createWorkbookData();
        data.sheets.sheet1.cellData = {
            0: { 0: { v: 1 }, 1: { v: 10 }, 3: { v: 1 }, 4: { f: '=SUM(OFFSET($B$1,MATCH($D1,$A$1:$A$3,0)-1,0))' } },
            1: { 0: { v: 2 }, 1: { v: 20 }, 3: { v: 2 } },
            2: { 0: { v: 3 }, 1: { v: 30 }, 3: { v: 3 } },
        };
        const sheet = api.createWorkbook(data).getActiveSheet();
        get(LifecycleService).stage = LifecycleStages.Rendered;
        const calculated = () => api.getFormula().onCalculationResultApplied(10_000);
        await calculated();
        expect(await sheet.getRange('E1').autoFill(sheet.getRange('E1:E3'))).toBe(true);
        await calculated();
        expect(sheet.getRange('E3').getCellData()?.si).toBeTruthy();
        sheet.getRange('F3').setFormula('=E3*2');
        await calculated();
        const pair = sheet.getRange('E3:F3');
        expect(pair.getValues()).toEqual([[30, 60]]);
        sheet.getRange('B3').setValue(81);
        await calculated();
        expect(pair.getValues()).toEqual([[81, 162]]);
        sheet.getRange('D3').setValue(2);
        await calculated();
        expect(pair.getValues()).toEqual([[20, 40]]);
        sheet.getRange('B3').setValue(99);
        await calculated();
        expect(pair.getValues()).toEqual([[20, 40]]);
        sheet.getRange('B2').setValue(42);
        await calculated();
        expect(pair.getValues()).toEqual([[42, 84]]);
    });

    it('should trigger initial calculation and enrich calculation params through real command hooks', async () => {
        const testBed = createControllerTestBed();

        await vi.advanceTimersByTimeAsync(10);
        await testBed.commandService.executeCommand(SetFormulaStringBatchCalculationMutation.id, {});

        expect(testBed.executedCommands.find((command) => command.id === SetFormulaCalculationStartMutation.id)).toMatchObject({
            id: SetFormulaCalculationStartMutation.id,
            params: expect.objectContaining({
                isCalculateTreeModel: true,
                calculationSettings: { test: { iterativeCalculation: true, maxIterations: 7, maxChange: 0.001 } },
                rowData: testBed.formulaDataModel.getHiddenRowsFiltered(),
            }),
        });
        expect(testBed.executedCommands.find((command) => command.id === SetFormulaStringBatchCalculationMutation.id)).toMatchObject({
            id: SetFormulaStringBatchCalculationMutation.id,
            params: expect.objectContaining({
                calculationSettings: { test: { iterativeCalculation: true, maxIterations: 7, maxChange: 0.001 } },
                rowData: testBed.formulaDataModel.getHiddenRowsFiltered(),
            }),
        });

        testBed.executedDisposable.dispose();
        testBed.testBed.univer.dispose();
    });

    it('skips initial calculation for both the first and subsequent workbooks in no-calculation mode', async () => {
        const testBed = createControllerTestBed(CalculationMode.NO_CALCULATION);
        testBed.testBed.univer.createUnit(UniverInstanceType.UNIVER_SHEET, { ...createWorkbookData(), id: 'second' });

        await vi.advanceTimersByTimeAsync(10);

        expect(testBed.executedCommands.some(({ id }) => id === SetTriggerFormulaCalculationStartMutation.id)).toBe(false);
        expect(testBed.executedCommands.some(({ id }) => id === SetFormulaCalculationStartMutation.id)).toBe(false);

        testBed.executedDisposable.dispose();
        testBed.testBed.univer.dispose();
    });

    it('should merge dirty data from real active-dirty registrations and skip style-triggered range updates', async () => {
        const testBed = createControllerTestBed();
        await settleInitialCalculation(testBed);

        testBed.activeDirtyManagerService.register('formula.test-dirty-1', {
            commandId: 'formula.test-dirty-1',
            getDirtyData: () => ({
                dirtyRanges: [
                    { unitId: 'test', sheetId: 'sheet1', range: { startRow: 0, startColumn: 0, endRow: 1, endColumn: 1 } },
                    { unitId: 'test', sheetId: 'sheet1', range: { startRow: 0, startColumn: 0, endRow: 1, endColumn: 1 } },
                ],
                dirtyNameMap: { test: { sheet1: '1' } },
                dirtyDefinedNameMap: { test: { definedNameA: '1' } },
                dirtyUnitFeatureMap: { test: { sheet1: { featureA: true } } },
                dirtyUnitOtherFormulaMap: { test: { sheet1: { formulaA: true } } },
                clearDependencyTreeCache: { test: { sheet1: '1' } },
            }),
        });
        testBed.activeDirtyManagerService.register('formula.test-dirty-2', {
            commandId: 'formula.test-dirty-2',
            getDirtyData: () => ({
                dirtyRanges: [{ unitId: 'test', sheetId: 'sheet1', range: { startRow: 2, startColumn: 0, endRow: 3, endColumn: 1 } }],
                dirtyUnitFeatureMap: { test: { sheet1: { featureB: false } } },
                forceCalculation: true,
            }),
        });
        testBed.activeDirtyManagerService.register(SetRangeValuesMutation.id, {
            commandId: SetRangeValuesMutation.id,
            shouldTrigger: (command) => (command.params as { trigger?: string })?.trigger !== SetStyleCommand.id,
            getDirtyData: () => ({
                dirtyRanges: [{ unitId: 'test', sheetId: 'sheet1', range: { startRow: 9, startColumn: 9, endRow: 9, endColumn: 9 } }],
            }),
        });

        await testBed.commandService.executeCommand('formula.test-dirty-1');
        await testBed.commandService.executeCommand(SetRangeValuesMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            trigger: SetStyleCommand.id,
            cellValue: { 0: { 0: { v: 1 } } },
        });
        await testBed.commandService.executeCommand('formula.test-dirty-2');

        await vi.advanceTimersByTimeAsync(150);

        const startCommand = testBed.executedCommands.findLast((command) => command.id === SetFormulaCalculationStartMutation.id);

        expect(startCommand).toMatchObject({
            params: {
                forceCalculation: true,
                dirtyRanges: [
                    { unitId: 'test', sheetId: 'sheet1', range: { startRow: 0, startColumn: 0, endRow: 1, endColumn: 1 } },
                    { unitId: 'test', sheetId: 'sheet1', range: { startRow: 2, startColumn: 0, endRow: 3, endColumn: 1 } },
                ],
                dirtyNameMap: { test: { sheet1: '1' } },
                dirtyDefinedNameMap: { test: { definedNameA: '1' } },
                dirtyUnitFeatureMap: { test: { sheet1: { featureA: true, featureB: false } } },
                dirtyUnitOtherFormulaMap: { test: { sheet1: { formulaA: true } } },
                clearDependencyTreeCache: { test: { sheet1: '1' } },
            },
            options: { onlyLocal: true },
        });

        testBed.executedDisposable.dispose();
        testBed.testBed.univer.dispose();
    });

    it('should stop and restart calculation through real notification flow', async () => {
        const testBed = createControllerTestBed();
        await settleInitialCalculation(testBed);

        testBed.activeDirtyManagerService.register('formula.test-dirty-restart', {
            commandId: 'formula.test-dirty-restart',
            getDirtyData: () => ({
                forceCalculation: true,
                dirtyRanges: [{ unitId: 'test', sheetId: 'sheet1', range: { startRow: 4, startColumn: 0, endRow: 4, endColumn: 1 } }],
            }),
        });

        await testBed.commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            stageInfo: {
                totalFormulasToCalculate: 1,
                completedFormulasCount: 0,
                totalArrayFormulasToCalculate: 0,
                completedArrayFormulasCount: 0,
                formulaCycleIndex: 0,
                stage: FormulaExecuteStageType.CURRENTLY_CALCULATING,
            } as IExecutionInProgressParams,
        });
        const session = testBed.testBed.get(FormulaCalculationSessionService);
        const running = session.waitForLatestApplied();
        await testBed.commandService.executeCommand('formula.test-dirty-restart');
        const queued = session.waitForLatestApplied();
        let runningApplied = false;
        const firstResult = running.then(() => {
            runningApplied = true;
        });
        await testBed.commandService.executeCommand('formula.test-dirty-restart');
        const later = session.waitForLatestApplied();

        await vi.advanceTimersByTimeAsync(150);

        expect(testBed.executedCommands.findLast((command) => command.id === SetFormulaCalculationStopMutation.id)).toBeDefined();

        await testBed.commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            functionsExecutedState: FormulaExecutedStateType.STOP_EXECUTION,
        });

        await vi.advanceTimersByTimeAsync(10);

        expect(testBed.executedCommands.findLast((command) => command.id === SetFormulaCalculationStartMutation.id)).toMatchObject({
            options: { onlyLocal: true },
            params: expect.objectContaining({
                dirtyRanges: [{ unitId: 'test', sheetId: 'sheet1', range: { startRow: 4, startColumn: 0, endRow: 4, endColumn: 1 } }],
            }),
        });

        expect(runningApplied).toBe(false);
        const values = { 4: { 0: { v: 42 } } };
        await testBed.commandService.executeCommand(SetFormulaCalculationResultMutation.id, {
            unitData: { test: { sheet1: values } },
            unitOtherData: {},
        });
        await testBed.commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            functionsExecutedState: FormulaExecutedStateType.SUCCESS,
        });
        await Promise.all([firstResult, queued, later]);
        expect(testBed.testBed.get(IUniverInstanceService).getUnit<Workbook>('test')?.getSheetBySheetId('sheet1')?.getCell(4, 0)?.v).toBe(42);

        testBed.executedDisposable.dispose();
        testBed.testBed.univer.dispose();
    });

    it('waits for the first batch to finish writing when the second batch completes without results', async () => {
        const bed = createControllerTestBed(CalculationMode.NO_CALCULATION);
        try {
            const session = bed.testBed.get(FormulaCalculationSessionService);
            const submit = () => bed.commandService.syncExecuteCommand(SetTriggerFormulaCalculationStartMutation.id, {
                forceCalculation: true,
            });
            submit();
            const first = session.waitForLatestApplied();
            await vi.advanceTimersByTimeAsync(10);
            submit();
            const both = session.waitForLatestApplied();
            const finished: string[] = [];
            const readers = Promise.all([first.then(() => finished.push('first')), both.then(() => finished.push('both'))]);

            await vi.advanceTimersByTimeAsync(10);
            const firstSessionId = session.state.id;
            const result = { unitData: {}, unitOtherData: {} };
            session.markResultEmitted(result, [FormulaResultApplicationType.BASE]);
            bed.commandService.syncExecuteCommand(SetFormulaCalculationNotificationMutation.id, {
                functionsExecutedState: FormulaExecutedStateType.SUCCESS,
            });
            await vi.advanceTimersByTimeAsync(10);
            expect(session.state.id).toBeGreaterThan(firstSessionId);
            bed.commandService.syncExecuteCommand(SetFormulaCalculationNotificationMutation.id, {
                functionsExecutedState: FormulaExecutedStateType.NOT_EXECUTED,
            });
            await vi.advanceTimersByTimeAsync(0);
            expect(finished).toEqual([]);

            session.markResultApplied(FormulaResultApplicationType.BASE, result);
            await readers;
            expect(finished.sort()).toEqual(['both', 'first']);
        } finally {
            bed.executedDisposable.dispose();
            bed.testBed.univer.dispose();
        }
    });

    it('settles a late result for a removed sheet while its workbook remains open', async () => {
        const bed = createControllerTestBed();
        try {
            await vi.advanceTimersByTimeAsync(10);
            const workbook = bed.testBed.get(IUniverInstanceService).getUnit<Workbook>('test')!;
            const applied = bed.testBed.get(FormulaCalculationSessionService).waitForLatestApplied();
            expect(workbook.removeSheet('sheet1')).toBe(true);
            await bed.commandService.executeCommand(SetFormulaCalculationResultMutation.id, {
                unitData: { test: { sheet1: { 0: { 0: { v: 42 } } } } },
                unitOtherData: {},
            });
            await bed.commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
                functionsExecutedState: FormulaExecutedStateType.SUCCESS,
            });
            await applied;
            expect(workbook.getSheetBySheetId('sheet1')).toBeUndefined();
        } finally {
            bed.executedDisposable.dispose();
            bed.testBed.univer.dispose();
        }
    });

    it.each([false, true])('publishes calculation progress with a locale pack loaded: %s', async (withLocalePack) => {
        const univer = new Univer({
            locale: LocaleType.EN_US,
            locales: withLocalePack ? { [LocaleType.EN_US]: enUS } : undefined,
            direction: 'ltr',
        });
        onTestFinished(() => univer.dispose());
        univer.registerPlugin(UniverFormulaEnginePlugin, { notExecuteFormula: true });
        univer.registerPlugin(UniverSheetsPlugin);
        univer.registerPlugin(UniverSheetsFormulaPlugin, { initialFormulaComputing: CalculationMode.NO_CALCULATION });
        univer.createUnit(UniverInstanceType.UNIVER_SHEET, createWorkbookData());

        const injector = univer.__getInjector();
        const commandService = injector.get(ICommandService);
        const controller = injector.get(TriggerCalculationController);
        const progressValues: ICalculationProgress[] = [];
        controller.progress$.subscribe((value) => progressValues.push(value));

        await commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            stageInfo: {
                stage: FormulaExecuteStageType.START,
                totalFormulasToCalculate: 0,
                completedFormulasCount: 0,
                totalArrayFormulasToCalculate: 0,
                completedArrayFormulasCount: 0,
                formulaCycleIndex: 0,
            } satisfies IExecutionInProgressParams,
        });
        vi.advanceTimersByTime(1000);

        await commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            stageInfo: {
                stage: FormulaExecuteStageType.CURRENTLY_CALCULATING,
                totalFormulasToCalculate: 5,
                completedFormulasCount: 2,
                totalArrayFormulasToCalculate: 3,
                completedArrayFormulasCount: 1,
                formulaCycleIndex: 0,
            } satisfies IExecutionInProgressParams,
        });
        await commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            stageInfo: {
                stage: FormulaExecuteStageType.START_DEPENDENCY_ARRAY_FORMULA,
                totalFormulasToCalculate: 5,
                completedFormulasCount: 2,
                totalArrayFormulasToCalculate: 3,
                completedArrayFormulasCount: 1,
                formulaCycleIndex: 0,
            } satisfies IExecutionInProgressParams,
        });
        await commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            stageInfo: {
                stage: FormulaExecuteStageType.CURRENTLY_CALCULATING_ARRAY_FORMULA,
                totalFormulasToCalculate: 5,
                completedFormulasCount: 4,
                totalArrayFormulasToCalculate: 3,
                completedArrayFormulasCount: 2,
                formulaCycleIndex: 0,
            } satisfies IExecutionInProgressParams,
        });
        await commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            functionsExecutedState: FormulaExecutedStateType.SUCCESS,
        });

        const labels = withLocalePack ? enUS['sheets-formula'].progress : undefined;
        expect(progressValues).toEqual([
            { done: 0, count: 0 },
            { done: 0, count: 1, label: labels?.analyzing },
            { done: 3, count: 8, label: labels?.calculating },
            { done: 3, count: 8, label: labels?.['array-analysis'] },
            { done: 6, count: 8, label: labels?.['array-calculation'] },
            { done: 1, count: 1, label: labels?.done },
        ]);
    });

    it.each([0, 250, 999, 1000])('should cancel delayed progress when Univer is disposed after %d ms', async (delay) => {
        const testBed = createControllerTestBed(CalculationMode.NO_CALCULATION);

        await testBed.commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            stageInfo: {
                stage: FormulaExecuteStageType.START,
                totalFormulasToCalculate: 0,
                completedFormulasCount: 0,
                totalArrayFormulasToCalculate: 0,
                completedArrayFormulasCount: 0,
                formulaCycleIndex: 0,
            } satisfies IExecutionInProgressParams,
        });
        vi.advanceTimersByTime(delay);

        testBed.testBed.univer.dispose();

        expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
    });

    it('should release the latest progress timer when disposed after successive starts', async () => {
        const testBed = createControllerTestBed(CalculationMode.NO_CALCULATION);
        const controller = testBed.testBed.injector.get(TriggerCalculationController);

        try {
            for (let index = 0; index < 3; index++) {
                await testBed.commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
                    stageInfo: {
                        stage: FormulaExecuteStageType.START,
                        totalFormulasToCalculate: 0,
                        completedFormulasCount: 0,
                        totalArrayFormulasToCalculate: 0,
                        completedArrayFormulasCount: 0,
                        formulaCycleIndex: 0,
                    } satisfies IExecutionInProgressParams,
                });
                vi.advanceTimersByTime(100);
            }

            controller.dispose();

            expect(vi.getTimerCount()).toBe(0);
        } finally {
            testBed.testBed.univer.dispose();
        }
    });
});

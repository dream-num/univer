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

import type { IExecutionOptions, Injector } from '@univerjs/core';
import type { FUniver } from '@univerjs/core/facade';
import { ICommandService, IConfigService, LifecycleService, LifecycleStages } from '@univerjs/core';
import {
    FormulaCalculationSessionController,
    FormulaCalculationSessionService,
    FormulaExecutedStateType,
    FormulaExecuteStageType,
    IFunctionService,
    IRegisterFunctionService,
    SetFormulaCalculationNotificationMutation,
    SetFormulaCalculationResultMutation,
    SetFormulaCalculationStartMutation,
    SetTriggerFormulaCalculationStartMutation,
} from '@univerjs/engine-formula';
import { RemoteSyncPrimaryService } from '@univerjs/rpc';
import { CalculateResultApplyController, SetRangeValuesMutation } from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    CalculationMode,
    PLUGIN_CONFIG_KEY_BASE,
} from '../../index';
import { createFacadeTestBed } from './create-test-bed';
import '@univerjs/engine-formula/facade';
import '@univerjs/sheets/facade';
import '../../facade';

describe('sheets-formula facade mixins', () => {
    let get: Injector['get'];
    let univerAPI: FUniver;
    let commandService: ICommandService;
    let disposeUniver: () => void;

    beforeEach(() => {
        const testBed = createFacadeTestBed();
        testBed.injector.add([CalculateResultApplyController]);
        testBed.injector.add([RemoteSyncPrimaryService]);
        testBed.injector.get(FormulaCalculationSessionService);
        testBed.injector.get(FormulaCalculationSessionController);
        testBed.injector.get(CalculateResultApplyController);

        get = testBed.get;
        univerAPI = testBed.univerAPI;
        disposeUniver = () => testBed.univer.dispose();

        commandService = get(ICommandService);
        commandService.registerCommand(SetFormulaCalculationStartMutation);
        commandService.registerCommand(SetFormulaCalculationNotificationMutation);
        commandService.registerCommand(SetFormulaCalculationResultMutation);
        commandService.registerCommand(SetRangeValuesMutation);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        disposeUniver();
    });

    it('registers functions through FFormula and requests recalculation', () => {
        const functionService = get(IFunctionService);
        commandService.registerCommand(SetTriggerFormulaCalculationStartMutation);
        get(LifecycleService).stage = LifecycleStages.Ready;
        const commands: string[] = [];
        commandService.onCommandExecuted((command) => commands.push(command.id));

        const formula = univerAPI.getFormula();
        const formulaDisposable = formula.registerFunction('FORMULA_SIDE', (value) => Number(value) + 1, 'Registered from FFormula');
        const asyncDisposable = formula.registerAsyncFunction('FORMULA_ASYNC', async () => 2, 'Async formula');

        expect(get(IRegisterFunctionService)).toBeDefined();
        expect(functionService.hasExecutor('FORMULA_SIDE')).toBe(true);
        expect(functionService.hasExecutor('FORMULA_ASYNC')).toBe(true);
        expect(commands).toContain(SetTriggerFormulaCalculationStartMutation.id);

        formulaDisposable.dispose();
        asyncDisposable.dispose();

        expect(functionService.hasExecutor('FORMULA_SIDE')).toBe(false);
        expect(functionService.hasExecutor('FORMULA_ASYNC')).toBe(false);
    });

    it('updates initial calculation mode and warns after the Starting lifecycle', () => {
        const formula = univerAPI.getFormula();
        const configService = get(IConfigService);
        const lifecycleService = get(LifecycleService);

        formula.setInitialFormulaComputing(CalculationMode.FORCED);
        expect(configService.getConfig(PLUGIN_CONFIG_KEY_BASE)).toMatchObject({
            initialFormulaComputing: CalculationMode.FORCED,
        });

        lifecycleService.stage = LifecycleStages.Ready;

        expect(() => formula.setInitialFormulaComputing(CalculationMode.NO_CALCULATION)).not.toThrow();
        formula.setInitialFormulaComputing(CalculationMode.NO_CALCULATION);

        expect(configService.getConfig(PLUGIN_CONFIG_KEY_BASE)).toMatchObject({
            initialFormulaComputing: CalculationMode.NO_CALCULATION,
        });
    });

    it('publishes each result once after its cell value is readable', async () => {
        vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => callback({} as IdleDeadline));
        const range = univerAPI.getActiveWorkbook()!.getActiveSheet().getRange('A1');
        const callback = vi.fn(() => range.getValue());
        const subscription = univerAPI.getFormula().calculationResultApplied(callback);
        const result = { unitData: { test: { sheet1: { 0: { 0: { v: 42 } } } } }, unitOtherData: {} };

        await commandService.executeCommand(SetRangeValuesMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            cellValue: { 0: { 0: { v: 7 } } },
        }, { applyFormulaCalculationResult: true });
        expect(callback).not.toHaveBeenCalled();
        await commandService.executeCommand(SetFormulaCalculationResultMutation.id, result);
        await commandService.executeCommand(SetFormulaCalculationResultMutation.id, result);
        expect(callback.mock.results.map(({ value }) => value)).toEqual([42]);
        expect(callback).toHaveBeenCalledWith(result);
        subscription.dispose();
    });

    it('resolves onCalculationResultApplied when no calculation actually starts', async () => {
        vi.useFakeTimers();

        const formula = univerAPI.getFormula();
        await expect(formula.onCalculationResultApplied()).resolves.toBeUndefined();
    });

    it('resolves onCalculationResultApplied for other-formula-only results without range value application', async () => {
        vi.useFakeTimers();
        vi.stubGlobal('requestIdleCallback', ((callback: IdleRequestCallback) => {
            callback({ didTimeout: false, timeRemaining: () => 16 } as IdleDeadline);
            return 1;
        }) as typeof requestIdleCallback);

        const formula = univerAPI.getFormula();
        await commandService.executeCommand(SetFormulaCalculationStartMutation.id, {}, { onlyLocal: true });
        const waitForResult = formula.onCalculationResultApplied();
        await commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            stageInfo: {
                stage: FormulaExecuteStageType.START_CALCULATION,
                completedFormulasCount: 0,
                completedArrayFormulasCount: 0,
                formulaCycleIndex: 0,
                totalArrayFormulasToCalculate: 0,
                totalFormulasToCalculate: 1,
            },
        });

        await commandService.executeCommand(SetFormulaCalculationResultMutation.id, {
            unitData: {},
            unitOtherData: {
                unit1: {
                    sheet1: {
                        'formula.cf-1': {
                            0: {
                                0: { v: true },
                            },
                        },
                    },
                },
            },
        });

        await expect(waitForResult).resolves.toBeUndefined();
    });

    it('waits for sheet results to be written back before resolving', async () => {
        vi.useFakeTimers();

        const formula = univerAPI.getFormula();
        await commandService.executeCommand(SetFormulaCalculationStartMutation.id, {}, { onlyLocal: true });
        const waitForResult = formula.onCalculationResultApplied();
        let resolved = false;
        waitForResult.then(() => {
            resolved = true;
        });

        await commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            stageInfo: {
                stage: FormulaExecuteStageType.CURRENTLY_CALCULATING,
                completedFormulasCount: 0,
                completedArrayFormulasCount: 0,
                formulaCycleIndex: 0,
                totalArrayFormulasToCalculate: 0,
                totalFormulasToCalculate: 1,
            },
        });

        await Promise.resolve();
        expect(resolved).toBe(false);

        await commandService.executeCommand(
            SetRangeValuesMutation.id,
            {
                unitId: 'test',
                subUnitId: 'sheet1',
                cellValue: {},
            },
            {
                applyFormulaCalculationResult: true,
            }
        );
        expect(resolved).toBe(false);
        await commandService.executeCommand(SetFormulaCalculationResultMutation.id, {
            unitData: {
                test: {
                    sheet1: {
                        0: {
                            0: { v: 1 },
                        },
                    },
                },
            },
            unitOtherData: {},
        });

        await expect(waitForResult).resolves.toBeUndefined();
        expect(univerAPI.getActiveWorkbook()!.getActiveSheet().getRange('A1').getValue()).toBe(1);
    });

    it('waits for worker writes on the primary when the result arrives before the range mutations', async () => {
        get(CalculateResultApplyController).dispose();
        const remote = get(RemoteSyncPrimaryService);
        const replay = (id: string, params: object, options?: IExecutionOptions) => remote.syncMutation({
            mutationInfo: { id, params },
        }, options);
        const range = univerAPI.getActiveWorkbook()!.getActiveSheet().getRange('A1');
        await replay(SetFormulaCalculationStartMutation.id, {});
        const read = univerAPI.getFormula().onCalculationResultApplied(1_000).then(() => range.getValue());
        const values = { 0: { 0: { v: 81 } } };
        await replay(SetFormulaCalculationResultMutation.id, {
            unitData: { test: { sheet1: values } },
            unitOtherData: {},
        });
        const sheet = { unitId: 'test', subUnitId: 'sheet1' };
        await replay(SetRangeValuesMutation.id, { ...sheet, cellValue: { 0: { 1: { v: 7 } } } }, { applyFormulaCalculationResult: true });
        await replay(SetRangeValuesMutation.id, { ...sheet, cellValue: values }, { applyFormulaCalculationResult: true });
        await replay(SetFormulaCalculationNotificationMutation.id, {
            functionsExecutedState: FormulaExecutedStateType.SUCCESS,
        });
        expect(await read).toBe(81);
    });

    it('does not wait for a sheet application when the result targets an unknown unit', async () => {
        await commandService.executeCommand(SetFormulaCalculationStartMutation.id, {}, { onlyLocal: true });
        const waitForResult = univerAPI.getFormula().onCalculationResultApplied();

        await commandService.executeCommand(SetFormulaCalculationResultMutation.id, {
            unitData: {
                'unknown-unit': {
                    sheet1: {
                        0: {
                            0: { v: 1 },
                        },
                    },
                },
            },
            unitOtherData: {},
        });

        await expect(waitForResult).resolves.toBeUndefined();
    });

    it('reads each of ten consecutive sheet results after its own application finishes', async () => {
        vi.stubGlobal('requestIdleCallback', ((callback: IdleRequestCallback) => {
            callback({ didTimeout: false, timeRemaining: () => 16 } as IdleDeadline);
            return 1;
        }) as typeof requestIdleCallback);

        const formula = univerAPI.getFormula();
        const workbook = univerAPI.getActiveWorkbook();
        if (!workbook) {
            throw new Error('Expected an active workbook in the facade test bed.');
        }
        const range = workbook.getActiveSheet().getRange('A1');
        const expectedValues = [10, 3, 77, -5, 1000, 0, 42, 8.5, 999, -1200];
        const actualValues: unknown[] = [];

        for (const value of expectedValues) {
            const resultPayload = {
                unitData: {
                    test: {
                        sheet1: {
                            0: {
                                0: { v: value },
                            },
                        },
                    },
                },
                unitOtherData: {},
            };

            await commandService.executeCommand(SetFormulaCalculationStartMutation.id, {}, { onlyLocal: true });
            const resultApplied = formula.onCalculationResultApplied(1_000);
            await commandService.executeCommand(SetFormulaCalculationResultMutation.id, resultPayload);
            await resultApplied;
            actualValues.push(range.getValue());
        }

        expect(actualValues).toEqual(expectedValues);
    });

    it('rejects onCalculationResultApplied when an explicit timeout is exceeded', async () => {
        vi.useFakeTimers();

        const formula = univerAPI.getFormula();
        await commandService.executeCommand(SetFormulaCalculationStartMutation.id, {}, { onlyLocal: true });
        const waitForResult = expect(formula.onCalculationResultApplied(1000)).rejects.toThrowError('Calculation end timeout');
        await commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            stageInfo: {
                stage: FormulaExecuteStageType.START_CALCULATION,
                completedFormulasCount: 0,
                completedArrayFormulasCount: 0,
                formulaCycleIndex: 0,
                totalArrayFormulasToCalculate: 1,
                totalFormulasToCalculate: 1,
            },
        });

        await vi.advanceTimersByTimeAsync(1000);

        await waitForResult;
    });
});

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

import type { ICellData, IExecutionOptions, Injector, IObjectMatrixPrimitiveType } from '@univerjs/core';
import {
    CustomCommandExecutionError,
    ICommandService,
    IConfigService,
    isNodeEnv,
    LifecycleService,
    LifecycleStages,
    LocaleType,
    Univer,
} from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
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
    UniverFormulaEnginePlugin,
} from '@univerjs/engine-formula';
import { RemoteSyncPrimaryService } from '@univerjs/rpc';
import { CalculateResultApplyController, SetRangeValuesMutation } from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    SheetFormulaCalculationResultApplyController,
} from '../../controllers/sheet-formula-calculation-result-apply.controller';
import {
    CalculationMode,
    PLUGIN_CONFIG_KEY_BASE,
} from '../../index';
import { UniverSheetsFormulaPlugin } from '../../plugin';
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
        testBed.injector.add([SheetFormulaCalculationResultApplyController]);
        testBed.injector.get(SheetFormulaCalculationResultApplyController);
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

    it('registers functions through FFormula and requests recalculation', async () => {
        const functionService = get(IFunctionService);
        commandService.registerCommand(SetTriggerFormulaCalculationStartMutation);
        get(LifecycleService).stage = LifecycleStages.Ready;
        const commands: string[] = [];
        commandService.onCommandExecuted((command) => commands.push(command.id));

        const formula = univerAPI.getFormula();
        const formulaDisposable = formula.registerFunction('FORMULA_SIDE', (value) => Number(value) + 1, 'Registered from FFormula');
        const asyncDisposable = formula.registerAsyncFunction('FORMULA_ASYNC', async () => 2, 'Async formula');

        await formula.onCalculationResultApplied(1_000);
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

    it.each([false, true])('settles cancelled writes without a success event and allows the next calculation to succeed (worker: %s)', async (worker) => {
        if (worker) get(CalculateResultApplyController).dispose();
        const remote = get(RemoteSyncPrimaryService);
        const apply = (id: string, params: object, options?: IExecutionOptions) => worker
            ? remote.syncMutation({ mutationInfo: { id, params } }, options)
            : commandService.executeCommand(id, params, options);
        const calculate = async (value: number) => {
            await apply(SetFormulaCalculationStartMutation.id, {});
            const read = univerAPI.getFormula().onCalculationResultApplied(1_000);
            const values = { 0: { 0: { v: value } } };
            if (worker) {
                await apply(SetRangeValuesMutation.id, {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    cellValue: values,
                }, { applyFormulaCalculationResult: true });
            }
            await apply(SetFormulaCalculationResultMutation.id, {
                unitData: { test: { sheet1: values } },
                unitOtherData: {},
            });
            await apply(SetFormulaCalculationNotificationMutation.id, {
                functionsExecutedState: FormulaExecutedStateType.SUCCESS,
            });
            await read;
        };
        const range = univerAPI.getActiveWorkbook()!.getActiveSheet().getRange('A1');
        const appliedValues: unknown[] = [];
        const subscription = get(FormulaCalculationSessionService).resultApplied$.subscribe(() => {
            appliedValues.push(range.getValue());
        });
        await calculate(14);
        const cancel = commandService.beforeCommandExecuted(({ id }, options) => {
            if (id === SetRangeValuesMutation.id && options?.applyFormulaCalculationResult) {
                throw new CustomCommandExecutionError('Cancelled formula write');
            }
        });
        await calculate(18);
        expect(range.getValue()).toBe(14);
        cancel.dispose();
        await calculate(24);
        expect(range.getValue()).toBe(24);
        expect(appliedValues).toEqual([14, 24]);
        subscription.unsubscribe();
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

describe('onCalculationResultApplied with a live sheet', () => {
    let univer: Univer;

    beforeEach(() => {
        vi.mocked(isNodeEnv).mockReturnValue(false);
        univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: {} }, direction: 'ltr' });
    });

    afterEach(() => {
        univer.dispose();
        vi.restoreAllMocks();
    });

    function createWorkbookData(cellData: IObjectMatrixPrimitiveType<ICellData> = {
        0: { 0: { v: 2 }, 1: { f: '=A1*2' } },
    }) {
        return {
            id: 'formula-test',
            sheetOrder: ['sheet'],
            sheets: { sheet: { id: 'sheet', name: 'Sheet1', rowCount: 20, columnCount: 20, cellData } },
        };
    }

    it.each([
        { early: true, editFormula: false },
        { early: true, editFormula: true },
        { early: false, editFormula: true },
    ])('waits inside the first SheetValueChanged callback (early: $early, formula edit: $editFormula)', async ({ early, editFormula }) => {
        univer.registerPlugin(UniverSheetsFormulaPlugin);
        const api = FUniver.newAPI(univer);
        let reading = false;
        let firstRead: Promise<unknown> | undefined;
        const listen = () => api.addEvent(api.Event.SheetValueChanged, () => {
            if (reading && !firstRead) {
                const applied = api.getFormula().onCalculationResultApplied(1_000);
                firstRead = applied.then(() => api.getActiveWorkbook()?.getActiveSheet().getRange('B1').getValue());
            }
        });
        if (early) listen();
        const sheet = api.createWorkbook(createWorkbookData()).getActiveSheet();
        const output = sheet.getRange('B1');
        const formula = api.getFormula();
        univer.__getInjector().get(LifecycleService).stage = LifecycleStages.Rendered;
        await formula.onCalculationResultApplied(1_000);
        expect(output.getValue()).toBe(4);

        if (!early) listen();
        reading = true;
        if (editFormula) {
            output.setFormula('=A1*8');
        } else {
            sheet.getRange('A1').setValue(7);
        }
        await expect(firstRead).resolves.toBe(editFormula ? 16 : 14);
    });

    it('keeps consecutive writes in one batch even when a reader starts between them', async () => {
        univer.registerPlugin(UniverSheetsFormulaPlugin);
        const api = FUniver.newAPI(univer);
        const sheet = api.createWorkbook(createWorkbookData({
            0: { 0: { v: 1 }, 1: { f: '=A1*2' } },
            1: { 0: { v: 2 }, 1: { f: '=A2*3' } },
        })).getActiveSheet();
        const formula = api.getFormula();
        univer.__getInjector().get(LifecycleService).stage = LifecycleStages.Rendered;
        await formula.onCalculationResultApplied(5_000);
        let starts = 0;
        univer.__getInjector().get(ICommandService).onCommandExecuted(({ id }) => {
            if (id === SetFormulaCalculationStartMutation.id) starts++;
        });

        const read = async () => {
            await formula.onCalculationResultApplied(5_000);
            return sheet.getRange('B1:B2').getValues();
        };
        const idle = read();
        sheet.getRange('A1').setValue(10);
        const first = read();
        sheet.getRange('A2').setValue(20);
        const second = read();

        await expect(idle).resolves.toEqual([[2], [6]]);
        await expect(first).resolves.toEqual([[20], [60]]);
        await expect(second).resolves.toEqual([[20], [60]]);
        expect(starts).toBe(1);
    });

    it.each(['before workbook creation', 'in an early Ready observer'])('recalculates cached formulas after custom function registration %s', async (timing) => {
        const api = FUniver.newAPI(univer);
        const register = () => api.getFormula().registerFunction('DOUBLEVALUE', (value) => Number(value) * 2);
        if (timing === 'in an early Ready observer') {
            api.addEvent(api.Event.LifeCycleChanged, ({ stage }) => {
                if (stage === LifecycleStages.Ready) register();
            });
        }
        univer.registerPlugin(UniverFormulaEnginePlugin);
        univer.registerPlugin(UniverSheetsFormulaPlugin, { initialFormulaComputing: CalculationMode.WHEN_EMPTY });
        if (timing === 'before workbook creation') register();
        const data = createWorkbookData({ 0: { 0: { v: 3 }, 1: { f: '=DOUBLEVALUE(A1)', v: 0 } } });

        const sheet = api.createWorkbook(data).getActiveSheet();
        const startup = api.getFormula().onCalculationResultApplied(5_000);
        univer.__getInjector().get(LifecycleService).stage = LifecycleStages.Rendered;
        await startup;
        expect(sheet.getRange('B1').getValue()).toBe(6);
    });

    it.each([
        SetTriggerFormulaCalculationStartMutation.id,
        SetFormulaCalculationStartMutation.id,
        SetFormulaCalculationResultMutation.id,
    ])('settles after cancellation of %s and allows recalculation', async (commandId) => {
        vi.mocked(isNodeEnv).mockReturnValue(true);
        univer.registerPlugin(UniverSheetsFormulaPlugin, { initialFormulaComputing: CalculationMode.NO_CALCULATION });
        const api = FUniver.newAPI(univer);
        const sheet = api.createWorkbook(createWorkbookData()).getActiveSheet();
        const formula = api.getFormula();
        const cancel = univer.__getInjector().get(ICommandService).beforeCommandExecuted(({ id }) => {
            if (id === commandId) throw new CustomCommandExecutionError('Cancelled calculation');
        });
        formula.executeCalculation();
        await formula.onCalculationResultApplied(1_000);
        expect(sheet.getRange('B1').getValue()).toBeNull();
        cancel.dispose();
        formula.executeCalculation();
        await formula.onCalculationResultApplied(1_000);
        expect(sheet.getRange('B1').getValue()).toBe(4);
    });

    it('keeps format and type dependent formulas fresh after number format changes', async () => {
        univer.registerPlugin(UniverSheetsFormulaPlugin);
        const api = FUniver.newAPI(univer);
        const data = createWorkbookData({
            0: { 0: { v: 42 }, 1: { f: '=ISNUMBER(A1)' }, 2: { f: '=CELL("format",A1)' } },
        });
        const sheet = api.createWorkbook(data).getActiveSheet();
        univer.__getInjector().get(LifecycleService).stage = LifecycleStages.Rendered;
        await api.getFormula().onCalculationResultApplied(5_000);
        sheet.getRange('A1').setValue({ s: { n: { pattern: '0.00' } } });
        await api.getFormula().onCalculationResultApplied(5_000);
        expect(sheet.getRange('C1').getValue()).toBe('F2');
        sheet.getRange('A1').setValue({ s: { n: { pattern: '@' } } });
        await api.getFormula().onCalculationResultApplied(5_000);
        expect(sheet.getRange('B1').getValue()).toBe(false);
    });

    it('returns before Rendered for a numeric workbook and calculates a second workbook once', async () => {
        univer.registerPlugin(UniverSheetsFormulaPlugin);
        const injector = univer.__getInjector();
        const api = FUniver.newAPI(univer);
        const commands: string[] = [];
        injector.get(ICommandService).onCommandExecuted(({ id }) => {
            if (id === SetTriggerFormulaCalculationStartMutation.id || id === SetFormulaCalculationStartMutation.id) {
                commands.push(id);
            }
        });
        const numeric = createWorkbookData({ 0: { 0: { v: 42 } } });
        const first = api.createWorkbook(numeric);
        await api.getFormula().onCalculationResultApplied(1_000);
        expect(first.getActiveSheet().getRange('A1').getValue()).toBe(42);
        expect(commands).toEqual([]);

        injector.get(LifecycleService).stage = LifecycleStages.Rendered;
        const second = api.createWorkbook({ ...createWorkbookData(), id: 'second' });
        await api.getFormula().onCalculationResultApplied(5_000);
        expect(second.getActiveSheet().getRange('B1').getValue()).toBe(4);
        expect(commands).toEqual([SetTriggerFormulaCalculationStartMutation.id, SetFormulaCalculationStartMutation.id]);
    });
});

vi.mock('@univerjs/core', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@univerjs/core')>();

    return {
        ...actual,
        isNodeEnv: vi.fn(actual.isNodeEnv),
    };
});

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

import type { Dependency, ICommand, IWorkbookData, Workbook, Worksheet } from '@univerjs/core';
import type { FFormula } from '@univerjs/engine-formula/facade';
import type { IMessageProtocol } from '@univerjs/rpc';
import {
    CellValueType,
    ICommandService,
    ILogService,
    Inject,
    Injector,
    InterceptorEffectEnum,
    IUniverInstanceService,
    LifecycleService,
    LifecycleStages,
    LocaleService,
    LocaleType,
    LogLevel,
    Plugin,
    RedoCommand,
    Tools,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import {
    CalculateController,
    ErrorType,
    FormulaDataModel,
    SetArrayFormulaDataMutation,
    SetFormulaCalculationNotificationMutation,
    SetFormulaCalculationResultMutation,
    SetFormulaCalculationStartMutation,
    SetTriggerFormulaCalculationStartMutation,
    UniverFormulaEnginePlugin,
} from '@univerjs/engine-formula';
import {
    ChannelService,
    DataSyncPrimaryController,
    DataSyncReplicaController,
    IRemoteInstanceService,
    IRemoteSyncService,
    IRPCChannelService,
    RemoteSyncPrimaryService,
    WebWorkerRemoteInstanceService,
} from '@univerjs/rpc';
import {
    InsertRangeMoveDownCommand,
    InsertRangeMoveRightCommand,
    INTERCEPTOR_POINT,
    SetRangeValuesMutation,
    SetWorksheetOrderMutation,
    SheetInterceptorService,
    UniverSheetsPlugin,
} from '@univerjs/sheets';
import { ReplaySubject } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import { createFacadeTestBed } from '../../facade/__tests__/create-test-bed';
import formulaEnUS from '../../locale/en-US';
import { UniverSheetsFormulaPlugin } from '../../plugin';
import { UniverRemoteSheetsFormulaPlugin } from '../../worker';
import { ArrayFormulaCellInterceptorController } from '../array-formula-cell-interceptor.controller';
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
                    1: {
                        1: { v: '1.2300000000000002', t: CellValueType.NUMBER },
                    },
                    2: {
                        2: { v: 'stale', t: CellValueType.STRING },
                    },
                    3: {
                        0: { f: '=SUM(A1)' },
                        1: { f: '=SUM(A1)' },
                        2: { f: '=SKIP()', x: 1 } as unknown as never,
                        3: {},
                    },
                },
            },
        },
        styles: {},
    };
}

function createControllerTestBed() {
    const dependencies: Dependency[] = [[ArrayFormulaCellInterceptorController]];

    return createFacadeTestBed(createWorkbookData(), dependencies);
}

function getInterceptedCell(worksheet: Worksheet, workbook: Workbook, row: number, col: number, interceptorService: SheetInterceptorService) {
    const rawData = worksheet.getCellRaw(row, col);

    return interceptorService.fetchThroughInterceptors(INTERCEPTOR_POINT.CELL_CONTENT, InterceptorEffectEnum.Value)(
        rawData,
        {
            unitId: workbook.getUnitId(),
            subUnitId: worksheet.getSheetId(),
            row,
            col,
            worksheet,
            workbook,
            rawData,
        }
    );
}

describe('ArrayFormulaCellInterceptorController', () => {
    let testBed: ReturnType<typeof createControllerTestBed>;

    afterEach(() => {
        testBed?.univer.dispose();
    });

    it('should intercept array formula cells with default values, precision cleanup, raw passthrough and array values', () => {
        testBed = createControllerTestBed();
        const commandService = testBed.injector.get(ICommandService);
        const formulaDataModel = testBed.injector.get(FormulaDataModel);
        const interceptorService = testBed.injector.get(SheetInterceptorService);
        const workbook = testBed.sheet as Workbook;
        const worksheet = workbook.getActiveSheet()!;
        commandService.registerCommand(SetArrayFormulaDataMutation);
        testBed.injector.get(ArrayFormulaCellInterceptorController);

        formulaDataModel.setArrayFormulaCellData({
            test: {
                sheet1: {
                    0: {
                        0: { v: null, t: null },
                    },
                    1: {
                        1: { v: 99, t: CellValueType.NUMBER },
                    },
                    2: {
                        2: { v: 7, t: CellValueType.NUMBER },
                    },
                    3: {
                        3: { v: '#DIV/0!', t: CellValueType.STRING },
                    },
                },
            },
        });

        expect(getInterceptedCell(worksheet, workbook, 0, 0, interceptorService)).toEqual({
            v: 0,
            t: CellValueType.NUMBER,
            isInArrayFormulaRange: true,
        });
        expect(getInterceptedCell(worksheet, workbook, 1, 1, interceptorService)).toEqual({
            v: 99,
            t: CellValueType.NUMBER,
            isInArrayFormulaRange: true,
        });
        expect(getInterceptedCell(worksheet, workbook, 2, 2, interceptorService)).toEqual({
            v: 7,
            t: CellValueType.NUMBER,
            isInArrayFormulaRange: true,
        });
        expect(getInterceptedCell(worksheet, workbook, 3, 3, interceptorService)).toEqual({
            v: '#DIV/0!',
            t: CellValueType.STRING,
            isInArrayFormulaRange: true,
        });
        expect(getInterceptedCell(worksheet, workbook, 4, 4, interceptorService)).toBeUndefined();
    });

    it('drops a spilled array result when the anchor formula no longer matches the captured source', async () => {
        testBed = createControllerTestBed();
        const commandService = testBed.injector.get(ICommandService);
        const formulaDataModel = testBed.injector.get(FormulaDataModel);
        commandService.registerCommand(SetFormulaCalculationResultMutation);
        testBed.injector.get(ArrayFormulaCellInterceptorController);
        formulaDataModel.setArrayFormulaRange({
            test: { sheet1: { 6: { 2: { startRow: 6, startColumn: 2, endRow: 7, endColumn: 2 } } } },
        });
        formulaDataModel.setArrayFormulaCellData({
            test: {
                sheet1: {
                    6: { 2: { v: 0.25, t: CellValueType.NUMBER } },
                    7: { 2: { v: 50, t: CellValueType.NUMBER } },
                },
            },
        });

        await commandService.executeCommand(SetFormulaCalculationResultMutation.id, {
            unitData: {},
            unitOtherData: {},
            sourceFormulaData: { test: { sheet1: { 6: { 2: { f: '=B5:B6' } } } } },
        });

        expect(formulaDataModel.getArrayFormulaRange().test?.sheet1?.[6]?.[2]).toBeUndefined();
        expect(formulaDataModel.getArrayFormulaCellData().test?.sheet1?.[6]?.[2]).toBeUndefined();
        expect(formulaDataModel.getArrayFormulaCellData().test?.sheet1?.[7]?.[2]).toBeUndefined();
    });

    it('keeps a spilled array result when the anchor formula still matches', async () => {
        testBed = createControllerTestBed();
        const commandService = testBed.injector.get(ICommandService);
        const formulaDataModel = testBed.injector.get(FormulaDataModel);
        const worksheet = (testBed.sheet as Workbook).getActiveSheet()!;
        commandService.registerCommand(SetFormulaCalculationResultMutation);
        testBed.injector.get(ArrayFormulaCellInterceptorController);
        worksheet.getCellMatrix().setValue(6, 2, { f: '=B5:B6' });
        formulaDataModel.setArrayFormulaRange({
            test: { sheet1: { 6: { 2: { startRow: 6, startColumn: 2, endRow: 7, endColumn: 2 } } } },
        });
        formulaDataModel.setArrayFormulaCellData({
            test: {
                sheet1: {
                    6: { 2: { v: 0.25, t: CellValueType.NUMBER } },
                    7: { 2: { v: 50, t: CellValueType.NUMBER } },
                },
            },
        });

        await commandService.executeCommand(SetFormulaCalculationResultMutation.id, {
            unitData: {},
            unitOtherData: {},
            sourceFormulaData: { test: { sheet1: { 6: { 2: { f: '=B5:B6' } } } } },
        });

        expect(formulaDataModel.getArrayFormulaRange().test?.sheet1?.[6]?.[2]?.endRow).toBe(7);
        expect(formulaDataModel.getArrayFormulaCellData().test?.sheet1?.[7]?.[2]?.v).toBe(50);
    });
});

const unitId = 'test';
const subUnitId = 'sheet1';

function createPairedMessageProtocols(cloneMessages = false): [IMessageProtocol, IMessageProtocol] {
    const mainToWorker$ = new ReplaySubject<unknown>(1);
    const workerToMain$ = new ReplaySubject<unknown>(1);
    const transfer = (message: unknown) => (cloneMessages ? Tools.deepClone(message) : message);

    return [
        {
            send(message: unknown) {
                mainToWorker$.next(transfer(message));
            },
            onMessage: workerToMain$.asObservable(),
        },
        {
            send(message: unknown) {
                workerToMain$.next(transfer(message));
            },
            onMessage: mainToWorker$.asObservable(),
        },
    ];
}

function waitForMicrotasks(count = 4): Promise<void> {
    let promise = Promise.resolve();
    for (let i = 0; i < count; i++) {
        promise = promise.then(() => undefined);
    }

    return promise;
}

function registerCommand(commandService: ICommandService, command: ICommand) {
    try {
        commandService.registerCommand(command);
    } catch (error) {
        if (!(error instanceof Error) || !error.message.includes('has been registered before')) {
            throw error;
        }
    }
}

async function waitForCondition(condition: () => boolean): Promise<void> {
    for (let i = 0; i < 20; i++) {
        if (condition()) {
            return;
        }

        await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    throw new Error('Timed out waiting for condition.');
}

function createWorkerWorkbookData(): IWorkbookData {
    const sourceCellData: NonNullable<IWorkbookData['sheets'][string]['cellData']> = {};

    for (let row = 2; row <= 9; row++) {
        sourceCellData[row] = {};
        for (let column = 2; column <= 6; column++) {
            sourceCellData[row]![column] = {
                v: row + column,
                t: 2,
            };
        }
    }

    return {
        id: unitId,
        appVersion: '3.0.0-alpha',
        locale: LocaleType.EN_US,
        name: '',
        sheetOrder: [subUnitId],
        styles: {},
        sheets: {
            [subUnitId]: {
                id: subUnitId,
                name: 'Sheet1',
                rowCount: 30,
                columnCount: 20,
                cellData: {
                    ...sourceCellData,
                    12: {
                        6: {
                            f: '=C3:G10',
                        },
                    },
                },
            },
        },
    };
}

function createWorkerFormulaTestBed(workbookData = createWorkerWorkbookData(), cloneMessages = false) {
    const [mainProtocol, workerProtocol] = createPairedMessageProtocols(cloneMessages);

    class MainRPCPlugin extends Plugin {
        static override pluginName = 'test-main-rpc-plugin';

        constructor(
            _config: undefined,
            @Inject(Injector) override readonly _injector: Injector
        ) {
            super();
        }

        override onStarting(): void {
            this._injector.add([IRPCChannelService, {
                useFactory: function createChannelService() {
                    return new ChannelService(mainProtocol);
                },
            }]);
            this._injector.add([DataSyncPrimaryController]);
            this._injector.add([IRemoteSyncService, { useClass: RemoteSyncPrimaryService }]);
            this._injector.get(DataSyncPrimaryController);
        }
    }

    class WorkerRPCPlugin extends Plugin {
        static override pluginName = 'test-worker-rpc-plugin';

        constructor(
            _config: undefined,
            @Inject(Injector) override readonly _injector: Injector
        ) {
            super();
        }

        override onStarting(): void {
            this._injector.add([IRPCChannelService, {
                useFactory: function createChannelService() {
                    return new ChannelService(workerProtocol);
                },
            }]);
            this._injector.add([IRemoteInstanceService, { useClass: WebWorkerRemoteInstanceService }]);
            this._injector.add([DataSyncReplicaController]);
            this._injector.get(DataSyncReplicaController);
        }
    }

    const workerUniver = new Univer({
        locale: LocaleType.EN_US,
        locales: {
            [LocaleType.EN_US]: formulaEnUS,
        },
        logLevel: LogLevel.SILENT,
    });
    workerUniver.__getInjector().get(LocaleService).setDirection('ltr');
    workerUniver.registerPlugins([
        [UniverSheetsPlugin, { onlyRegisterFormulaRelatedMutations: true }],
        [UniverFormulaEnginePlugin],
        [WorkerRPCPlugin],
        [UniverRemoteSheetsFormulaPlugin],
    ]);

    const mainUniver = new Univer({
        locale: LocaleType.EN_US,
        locales: {
            [LocaleType.EN_US]: formulaEnUS,
        },
        logLevel: LogLevel.SILENT,
    });
    mainUniver.__getInjector().get(LocaleService).setDirection('ltr');
    mainUniver.registerPlugins([
        [MainRPCPlugin],
        [UniverSheetsPlugin, { notExecuteFormula: true }],
        [UniverFormulaEnginePlugin, { notExecuteFormula: true }],
        [UniverSheetsFormulaPlugin, { notExecuteFormula: true }],
    ]);

    const mainInjector = mainUniver.__getInjector();
    const workerInjector = workerUniver.__getInjector();
    const mainCommandService = mainInjector.get(ICommandService);
    const workerCommandService = workerInjector.get(ICommandService);

    mainInjector.get(ILogService).setLogLevel(LogLevel.SILENT);
    workerInjector.get(ILogService).setLogLevel(LogLevel.SILENT);

    const sheet = mainUniver.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, workbookData);

    return {
        commandService: mainCommandService,
        formulaDataModel: mainInjector.get(FormulaDataModel),
        mainUniver,
        sheet,
        workerCommandService,
        workerFormulaEngine: FUniver.newAPI(workerUniver).getFormula() as FFormula,
        workerInjector,
        workerInstanceService: workerInjector.get(IUniverInstanceService),
        workerUniver,
    };
}

describe('ArrayFormulaCellInterceptorController with remote calculation', () => {
    let testBed: ReturnType<typeof createWorkerFormulaTestBed>;
    let commandService: ICommandService;
    let formulaDataModel: FormulaDataModel;
    let worksheet: Worksheet;

    afterEach(() => {
        testBed.mainUniver.dispose();
        testBed.workerUniver.dispose();
    });

    async function calculateInWorker(startOnMain?: () => void) {
        await waitForCondition(() => testBed.workerInstanceService.getUnit(unitId) != null);
        [
            SetArrayFormulaDataMutation,
            SetFormulaCalculationNotificationMutation,
            SetFormulaCalculationResultMutation,
            SetFormulaCalculationStartMutation,
            SetRangeValuesMutation,
        ].forEach((command) => {
            registerCommand(commandService, command);
            registerCommand(testBed.workerCommandService, command);
        });
        testBed.workerInjector.get(CalculateController);

        const calculationEnd = new Promise<void>((resolve) => {
            const disposable = testBed.workerFormulaEngine.calculationEnd(() => {
                disposable.dispose();
                resolve();
            });
        });

        // Also wait for the calculation result to be synced back to the main thread.
        const resultSyncedToMain = new Promise<void>((resolve) => {
            const disposable = commandService.onCommandExecuted((commandInfo) => {
                if (commandInfo.id === SetFormulaCalculationResultMutation.id) {
                    disposable.dispose();
                    resolve();
                }
            });
        });

        if (startOnMain) {
            startOnMain();
        } else {
            testBed.workerCommandService.syncExecuteCommand(SetFormulaCalculationStartMutation.id, { forceCalculation: true }, { onlyLocal: true });
        }
        await calculationEnd;
        await resultSyncedToMain;
        await waitForMicrotasks(2);
    }

    async function setCell(row: number, column: number, value: number) {
        await commandService.executeCommand(SetRangeValuesMutation.id, {
            unitId,
            subUnitId,
            cellValue: {
                [row]: {
                    [column]: {
                        v: value,
                        t: 2,
                    },
                },
            },
        });
    }

    it('applies the main thread calculation region in the formula replica', async () => {
        const data = createWorkerWorkbookData();
        data.sheets[subUnitId].cellData = {
            0: {
                0: { v: 100000, t: CellValueType.NUMBER },
                1: { f: '=TEXT(A1,"#,##0")' },
            },
        };
        testBed = createWorkerFormulaTestBed(data, true);
        testBed.mainUniver.__getInjector().get(IUniverInstanceService).focusUnit(unitId);
        commandService = testBed.commandService;
        const api = FUniver.newAPI(testBed.mainUniver);
        const startOnMain = () => {
            commandService.syncExecuteCommand(SetTriggerFormulaCalculationStartMutation.id, { forceCalculation: true }, { onlyLocal: true });
        };

        api.setRegion('en-IN');
        await calculateInWorker(startOnMain);
        const sheet = testBed.sheet.getSheetBySheetId(subUnitId)!;
        expect(sheet.getCellRaw(0, 1)?.v).toBe('1,00,000');

        await calculateInWorker(() => api.setRegion('en-US'));
        expect(sheet.getCellRaw(0, 1)?.v).toBe('100,000');

        api.setRegion('bn-BD');
        const result = await api.getFormula().executeFormulas({ [unitId]: { [subUnitId]: { 0: { 0: ['=TEXT(123456789,"#,##0")'] } } } });
        expect(result[unitId]?.[subUnitId]?.[0]?.[0]?.[0]?.value).toBe('12,34,56,789');
    });

    it('should synchronize worksheet moves to a formula-only replica before recalculation', async () => {
        const data = createWorkerWorkbookData();
        data.sheetOrder = [subUnitId, 'start', 'end', 'middle'];
        data.sheets[subUnitId].cellData = { 0: { 0: { f: '=SUM(Start:End!A1)' } } };
        for (const [id, name, value] of [['start', 'Start', 1], ['end', 'End', 2], ['middle', 'Middle', 3]] as const) {
            data.sheets[id] = { id, name, rowCount: 20, columnCount: 20, cellData: { 0: { 0: { v: value, t: CellValueType.NUMBER } } } };
        }
        testBed = createWorkerFormulaTestBed(data, true);
        testBed.mainUniver.__getInjector().get(IUniverInstanceService).focusUnit(unitId);
        commandService = testBed.commandService;
        const sync = testBed.mainUniver.__getInjector().get(DataSyncPrimaryController);
        await sync.waitForPendingMutations();
        await calculateInWorker();
        const replica = testBed.workerInstanceService.getUnit<Workbook>(unitId)!;
        expect(testBed.sheet.getSheetBySheetId(subUnitId)!.getCellRaw(0, 0)?.v).toBe(3);

        for (const [fromOrder, toOrder, total] of [[3, 2, 6], [2, 3, 3]]) {
            expect(commandService.syncExecuteCommand(SetWorksheetOrderMutation.id, {
                unitId,
                subUnitId: 'middle',
                fromOrder,
                toOrder,
            }, { onlyLocal: true })).toBe(true);
            await sync.waitForPendingMutations();
            expect(replica.getSheetOrders()).toEqual(testBed.sheet.getSheetOrders());
            await calculateInWorker();
            expect(replica.getSheetBySheetId(subUnitId)!.getCellRaw(0, 0)?.v).toBe(total);
            expect(testBed.sheet.getSheetBySheetId(subUnitId)!.getCellRaw(0, 0)?.v).toBe(total);
        }
    });

    it('should preserve multiple real blockers inside a spilled array reference formula', async () => {
        testBed = createWorkerFormulaTestBed();
        testBed.mainUniver.__getInjector().get(ArrayFormulaCellInterceptorController);
        commandService = testBed.commandService;
        formulaDataModel = testBed.formulaDataModel;
        worksheet = testBed.sheet.getSheetBySheetId(subUnitId) as Worksheet;

        await calculateInWorker();

        expect(formulaDataModel.getArrayFormulaRange()[unitId]?.[subUnitId]?.[12]?.[6]).toEqual({
            startRow: 12,
            startColumn: 6,
            endRow: 19,
            endColumn: 10,
        });

        await setCell(14, 9, 333);
        await calculateInWorker();

        expect(worksheet.getCellRaw(12, 6)?.v).toBe(ErrorType.SPILL);
        expect(worksheet.getCellRaw(14, 9)?.v).toBe(333);
        expect(formulaDataModel.getArrayFormulaCellData()[unitId]?.[subUnitId]?.[14]?.[9]).toBeUndefined();

        await setCell(15, 9, 444);
        await calculateInWorker();

        expect(worksheet.getCellRaw(12, 6)?.v).toBe(ErrorType.SPILL);
        expect(worksheet.getCellRaw(14, 9)?.v).toBe(333);
        expect(worksheet.getCellRaw(15, 9)?.v).toBe(444);
        expect(formulaDataModel.getArrayFormulaCellData()[unitId]?.[subUnitId]?.[14]?.[9]).toBeUndefined();
        expect(formulaDataModel.getArrayFormulaCellData()[unitId]?.[subUnitId]?.[15]?.[9]).toBeUndefined();
    });

    it('expands sheet bounds for visible array formula results in worker mode across insert, undo, and redo', async () => {
        const data: IWorkbookData = {
            id: unitId,
            appVersion: '3.0.0-alpha',
            locale: LocaleType.EN_US,
            name: '',
            sheetOrder: [subUnitId],
            styles: {},
            sheets: {
                [subUnitId]: {
                    id: subUnitId,
                    name: 'Sheet1',
                    rowCount: 4,
                    columnCount: 4,
                    cellData: {
                        0: {
                            0: { f: '=SEQUENCE(4)' },
                            1: { f: '=SUM(A:A)' },
                        },
                    },
                },
            },
        };
        testBed = createWorkerFormulaTestBed(data, true);
        testBed.mainUniver.__getInjector().get(IUniverInstanceService).focusUnit(unitId);
        commandService = testBed.commandService;
        const sync = testBed.mainUniver.__getInjector().get(DataSyncPrimaryController);
        const sheet = testBed.sheet.getSheetBySheetId(subUnitId)!;

        await sync.waitForPendingMutations();
        await calculateInWorker();
        expect(sheet.getRowCount()).toBe(4);
        expect([0, 1, 2, 3].map((row) => sheet.getCell(row, 0)?.v)).toEqual([1, 2, 3, 4]);
        expect(sheet.getCell(0, 1)?.v).toBe(10);

        expect(await commandService.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        await sync.waitForPendingMutations();
        await calculateInWorker();
        expect(sheet.getRowCount()).toBe(5);
        expect(sheet.getCell(0, 0)?.v).toBeUndefined();
        expect([1, 2, 3, 4].map((row) => sheet.getCell(row, 0)?.v)).toEqual([1, 2, 3, 4]);
        expect(sheet.getCell(0, 1)?.v).toBe(10);

        expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
        await sync.waitForPendingMutations();
        await calculateInWorker();
        expect(sheet.getRowCount()).toBe(4);
        expect([0, 1, 2, 3].map((row) => sheet.getCell(row, 0)?.v)).toEqual([1, 2, 3, 4]);
        expect(sheet.getCell(0, 1)?.v).toBe(10);

        expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
        await sync.waitForPendingMutations();
        await calculateInWorker();
        expect(sheet.getRowCount()).toBe(5);
        expect(sheet.getCell(0, 0)?.v).toBeUndefined();
        expect([1, 2, 3, 4].map((row) => sheet.getCell(row, 0)?.v)).toEqual([1, 2, 3, 4]);
        expect(sheet.getCell(0, 1)?.v).toBe(10);

        const insert = () => commandService.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        });
        expect(await insert()).toBe(true);
        expect(await insert()).toBe(true);
        await sync.waitForPendingMutations();
        await calculateInWorker();
        expect(sheet.getRowCount()).toBe(7);
        expect(sheet.getCell(6, 0)?.v).toBe(4);
        expect(sheet.getCell(0, 1)?.v).toBe(10);
    });
});

describe('ArrayFormulaCellInterceptorController insert-range occupancy', () => {
    let activeUnivers: Univer[] = [];

    afterEach(() => {
        for (const univer of activeUnivers) {
            univer.dispose();
        }
        activeUnivers = [];
    });

    function createLiveFormulaHost(workbookData: IWorkbookData) {
        const univer = new Univer();
        activeUnivers.push(univer);
        const injector = univer.__getInjector();
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: formulaEnUS });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        injector.get(ILogService).setLogLevel(LogLevel.SILENT);

        univer.registerPlugin(UniverSheetsFormulaPlugin);
        const api = FUniver.newAPI(univer);
        const workbook = api.createWorkbook(workbookData);
        injector.get(IUniverInstanceService).focusUnit(workbook.getId());
        const commandService = injector.get(ICommandService);
        const initialCalculation = api.getFormula().onCalculationResultApplied(10_000);
        injector.get(LifecycleService).stage = LifecycleStages.Rendered;

        const runAndRecalculate = async (action: () => Promise<boolean>) => {
            const applied = api.getFormula().onCalculationResultApplied(10_000);
            expect(await action()).toBe(true);
            await applied;
        };

        return {
            univer,
            api,
            workbook,
            sheet: workbook.getActiveSheet(),
            commandService,
            initialCalculation,
            runAndRecalculate,
        };
    }

    it.each([
        { command: InsertRangeMoveDownCommand.id, horizontal: false },
        { command: InsertRangeMoveRightCommand.id, horizontal: true },
    ])('reserves the spill when repeating $command before recalculation', async ({ command, horizontal }) => {
        const host = createLiveFormulaHost({
            id: 'consecutive-inserts',
            appVersion: '3.0.0-alpha',
            locale: LocaleType.EN_US,
            name: 'consecutive-inserts',
            sheetOrder: ['sheet1'],
            styles: {},
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    name: 'Sheet1',
                    rowCount: 4,
                    columnCount: 4,
                    cellData: horizontal
                        ? { 0: { 0: { f: '=SEQUENCE(1,4)' } }, 1: { 0: { f: '=SUM(1:1)' } } }
                        : { 0: { 0: { f: '=SEQUENCE(4)' }, 1: { f: '=SUM(A:A)' } } },
                },
            },
        });
        await host.initialCalculation;
        const insert = () => host.commandService.executeCommand(command, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        });
        const checkSpill = (size: number) => {
            expect(horizontal ? host.sheet.getMaxColumns() : host.sheet.getMaxRows()).toBe(size);
            expect(host.sheet.getRange(horizontal ? 0 : size - 1, horizontal ? size - 1 : 0).getValue()).toBe(4);
            expect(host.sheet.getRange(horizontal ? 'A2' : 'B1').getValue()).toBe(10);
        };

        await host.runAndRecalculate(async () => {
            expect(await insert()).toBe(true);
            return insert();
        });
        checkSpill(6);
        await host.runAndRecalculate(() => host.commandService.executeCommand(UndoCommand.id));
        checkSpill(5);
        await host.runAndRecalculate(() => host.commandService.executeCommand(RedoCommand.id));
        checkSpill(6);

        await host.runAndRecalculate(async () => {
            expect(await insert()).toBe(true);
            expect(await host.commandService.executeCommand(UndoCommand.id)).toBe(true);
            expect(await host.commandService.executeCommand(RedoCommand.id)).toBe(true);
            return insert();
        });
        checkSpill(8);

        await host.runAndRecalculate(async () => {
            expect(await insert()).toBe(true);
            if (horizontal) {
                host.sheet.insertColumnBefore(0);
            } else {
                host.sheet.insertRowBefore(0);
            }
            return insert();
        });
        expect(horizontal ? host.sheet.getMaxColumns() : host.sheet.getMaxRows()).toBe(11);
        expect(host.sheet.getRange(horizontal ? 'K1' : 'A11').getValue()).toBe(4);
        expect(host.sheet.getRange('B2').getValue()).toBe(10);
    });

    it.each([
        { input: 'occupied', formula: '=SEQUENCE(B1)' },
        { input: 'empty', formula: '=SEQUENCE(4+N(B1))' },
    ])('preserves a spill when insertion rewrites an $input input without moving the anchor', async ({ input, formula }) => {
        const data = createWorkbookData();
        data.sheets.sheet1 = {
            id: 'sheet1',
            name: 'Sheet1',
            rowCount: 4,
            columnCount: 4,
            cellData: input === 'occupied'
                ? { 0: { 0: { f: formula }, 1: { v: 4 }, 2: { f: '=SUM(A:A)' } } }
                : { 0: { 0: { f: formula } } },
        };
        const host = createLiveFormulaHost(data);
        await host.initialCalculation;
        await host.runAndRecalculate(async () => {
            expect(await host.commandService.executeCommand(InsertRangeMoveRightCommand.id, {
                range: { startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 },
            })).toBe(true);
            return host.commandService.executeCommand(InsertRangeMoveDownCommand.id, {
                range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            });
        });
        expect(host.sheet.getMaxRows()).toBe(5);
        expect(host.sheet.getRange('A2:A5').getValues()).toEqual([[1], [2], [3], [4]]);
        expect(host.sheet.getRange('A2').getFormula()).toBe(formula.replace('B1', 'C1'));
        if (input === 'occupied') {
            expect(host.sheet.getRange('D1').getValue()).toBe(10);
        }
    });

    it('drops the pending spill when the moved formula is replaced before recalculation', async () => {
        const data = createWorkbookData();
        data.sheets.sheet1 = {
            id: 'sheet1',
            name: 'Sheet1',
            rowCount: 4,
            columnCount: 4,
            cellData: { 0: { 0: { f: '=SEQUENCE(4)' } } },
        };
        const host = createLiveFormulaHost(data);
        await host.initialCalculation;
        const insert = () => host.commandService.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        });
        await host.runAndRecalculate(async () => {
            expect(await insert()).toBe(true);
            host.sheet.getRange('A2').setFormula('=40+2');
            return insert();
        });
        expect(host.sheet.getMaxRows()).toBe(5);
        expect(host.sheet.getRange('A3').getValue()).toBe(42);
    });

    it('expands a four-row sheet for =SEQUENCE(4) on vertical insert, undo, redo, and reopened recalculation', async () => {
        const host = createLiveFormulaHost({
            id: 'array-insert-down-4',
            appVersion: '3.0.0-alpha',
            locale: LocaleType.EN_US,
            name: 'array-insert-down-4',
            sheetOrder: ['sheet1'],
            styles: {},
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    name: 'Sheet1',
                    rowCount: 4,
                    columnCount: 4,
                    cellData: {
                        0: {
                            0: { f: '=SEQUENCE(4)' },
                            1: { f: '=SUM(A:A)' },
                        },
                    },
                },
            },
        });
        await host.initialCalculation;

        expect(host.sheet.getMaxRows()).toBe(4);
        expect(host.sheet.getRange('A1:A4').getValues()).toEqual([[1], [2], [3], [4]]);
        expect(host.sheet.getRange('B1').getValue()).toBe(10);

        await host.runAndRecalculate(() => host.commandService.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        }));
        expect(host.sheet.getMaxRows()).toBe(5);
        expect(host.sheet.getRange('A1:A5').getValues()).toEqual([[null], [1], [2], [3], [4]]);
        expect(host.sheet.getRange('B1').getValue()).toBe(10);

        await host.runAndRecalculate(() => host.commandService.executeCommand(UndoCommand.id));
        expect(host.sheet.getMaxRows()).toBe(4);
        expect(host.sheet.getRange('A1:A4').getValues()).toEqual([[1], [2], [3], [4]]);
        expect(host.sheet.getRange('B1').getValue()).toBe(10);

        await host.runAndRecalculate(() => host.commandService.executeCommand(RedoCommand.id));
        expect(host.sheet.getMaxRows()).toBe(5);
        expect(host.sheet.getRange('A1:A5').getValues()).toEqual([[null], [1], [2], [3], [4]]);
        expect(host.sheet.getRange('B1').getValue()).toBe(10);

        // Save, reopen, and explicitly recalculate.
        const savedSnapshot = host.workbook.save();
        const reopened = createLiveFormulaHost(savedSnapshot);
        await reopened.initialCalculation;
        const recalculated = reopened.api.getFormula().onCalculationResultApplied(10_000);
        reopened.api.getFormula().executeCalculation();
        await recalculated;

        expect(reopened.sheet.getMaxRows()).toBe(5);
        expect(reopened.sheet.getRange('A1:A5').getValues()).toEqual([[null], [1], [2], [3], [4]]);
        expect(reopened.sheet.getRange('B1').getValue()).toBe(10);
    });

    it('expands a four-column sheet for =SEQUENCE(1,4) on horizontal insert, undo, and redo', async () => {
        const host = createLiveFormulaHost({
            id: 'array-insert-right-4',
            appVersion: '3.0.0-alpha',
            locale: LocaleType.EN_US,
            name: 'array-insert-right-4',
            sheetOrder: ['sheet1'],
            styles: {},
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    name: 'Sheet1',
                    rowCount: 4,
                    columnCount: 4,
                    cellData: {
                        0: {
                            0: { f: '=SEQUENCE(1,4)' },
                        },
                        1: {
                            0: { f: '=SUM(1:1)' },
                        },
                    },
                },
            },
        });
        await host.initialCalculation;

        expect(host.sheet.getMaxColumns()).toBe(4);
        expect(host.sheet.getRange('A1:D1').getValues()).toEqual([[1, 2, 3, 4]]);
        expect(host.sheet.getRange('A2').getValue()).toBe(10);

        await host.runAndRecalculate(() => host.commandService.executeCommand(InsertRangeMoveRightCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        }));
        expect(host.sheet.getMaxColumns()).toBe(5);
        expect(host.sheet.getRange('A1:E1').getValues()).toEqual([[null, 1, 2, 3, 4]]);
        expect(host.sheet.getRange('A2').getValue()).toBe(10);

        await host.runAndRecalculate(() => host.commandService.executeCommand(UndoCommand.id));
        expect(host.sheet.getMaxColumns()).toBe(4);
        expect(host.sheet.getRange('A1:D1').getValues()).toEqual([[1, 2, 3, 4]]);
        expect(host.sheet.getRange('A2').getValue()).toBe(10);

        await host.runAndRecalculate(() => host.commandService.executeCommand(RedoCommand.id));
        expect(host.sheet.getMaxColumns()).toBe(5);
        expect(host.sheet.getRange('A1:E1').getValues()).toEqual([[null, 1, 2, 3, 4]]);
        expect(host.sheet.getRange('A2').getValue()).toBe(10);
    });

    it('expands a 1,000-row sheet for =SEQUENCE(1000) without turning dependent total into #SPILL!', async () => {
        const host = createLiveFormulaHost({
            id: 'array-insert-down-1000',
            appVersion: '3.0.0-alpha',
            locale: LocaleType.EN_US,
            name: 'array-insert-down-1000',
            sheetOrder: ['sheet1'],
            styles: {},
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    name: 'Sheet1',
                    rowCount: 1000,
                    columnCount: 4,
                    cellData: {
                        0: {
                            0: { f: '=SEQUENCE(1000)' },
                            1: { f: '=SUM(A:A)' },
                        },
                    },
                },
            },
        });
        await host.initialCalculation;

        expect(host.sheet.getMaxRows()).toBe(1000);
        expect(host.sheet.getRange('B1').getValue()).toBe(500500);

        await host.runAndRecalculate(() => host.commandService.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        }));
        expect(host.sheet.getMaxRows()).toBe(1001);
        expect(host.sheet.getRange('A1').getValue()).toBeNull();
        expect(host.sheet.getRange('A2').getValue()).toBe(1);
        expect(host.sheet.getRange('A1001').getValue()).toBe(1000);
        expect(host.sheet.getRange('B1').getValue()).toBe(500500);

        await host.runAndRecalculate(() => host.commandService.executeCommand(UndoCommand.id));
        expect(host.sheet.getMaxRows()).toBe(1000);
        expect(host.sheet.getRange('A1').getValue()).toBe(1);
        expect(host.sheet.getRange('A1000').getValue()).toBe(1000);
        expect(host.sheet.getRange('B1').getValue()).toBe(500500);

        await host.runAndRecalculate(() => host.commandService.executeCommand(RedoCommand.id));
        expect(host.sheet.getMaxRows()).toBe(1001);
        expect(host.sheet.getRange('A2').getValue()).toBe(1);
        expect(host.sheet.getRange('A1001').getValue()).toBe(1000);
        expect(host.sheet.getRange('B1').getValue()).toBe(500500);
    });

    it('handles 2D array spills, multi-row shifts, spare rows, #SPILL! anchors, and out-of-band shifts without over-expanding', async () => {
        // 2D spill: =SEQUENCE(4,2) in A1 on 4x4 sheet
        const twoDimHost = createLiveFormulaHost({
            id: 'array-2d-spill',
            appVersion: '3.0.0-alpha',
            locale: LocaleType.EN_US,
            name: 'array-2d-spill',
            sheetOrder: ['sheet1'],
            styles: {},
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    name: 'Sheet1',
                    rowCount: 4,
                    columnCount: 4,
                    cellData: {
                        0: {
                            0: { f: '=SEQUENCE(4,2)' },
                        },
                    },
                },
            },
        });
        await twoDimHost.initialCalculation;
        expect(twoDimHost.sheet.getRange('A1:B4').getValues()).toEqual([
            [1, 2],
            [3, 4],
            [5, 6],
            [7, 8],
        ]);

        // Shifting column B (anchor A1 outside shift band) must not expand the sheet.
        expect(await twoDimHost.commandService.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 1, endColumn: 1 },
        })).toBe(true);
        expect(twoDimHost.sheet.getMaxRows()).toBe(4);
        expect(twoDimHost.sheet.getRange('A1:B4').getValues()).toEqual([
            [1, 2],
            [3, 4],
            [5, 6],
            [7, 8],
        ]);

        // Shifting A2 (anchor A1 above shift band) must not expand the sheet.
        expect(await twoDimHost.commandService.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 1, endRow: 1, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        expect(twoDimHost.sheet.getMaxRows()).toBe(4);
        expect(twoDimHost.sheet.getRange('A1:B4').getValues()).toEqual([
            [1, 2],
            [3, 4],
            [5, 6],
            [7, 8],
        ]);

        // Shifting A1:A2 (shift = 2) moves anchor A1 -> A3 and must expand 4 -> 6 rows.
        await twoDimHost.runAndRecalculate(() => twoDimHost.commandService.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 1, startColumn: 0, endColumn: 0 },
        }));
        expect(twoDimHost.sheet.getMaxRows()).toBe(6);
        expect(twoDimHost.sheet.getRange('A3:B6').getValues()).toEqual([
            [1, 2],
            [3, 4],
            [5, 6],
            [7, 8],
        ]);

        // Spare row: 5-row sheet with =SEQUENCE(4) must stay at 5 rows.
        const spareHost = createLiveFormulaHost({
            id: 'array-spare-row',
            appVersion: '3.0.0-alpha',
            locale: LocaleType.EN_US,
            name: 'array-spare-row',
            sheetOrder: ['sheet1'],
            styles: {},
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    name: 'Sheet1',
                    rowCount: 5,
                    columnCount: 4,
                    cellData: {
                        0: {
                            0: { f: '=SEQUENCE(4)' },
                            1: { f: '=SUM(A:A)' },
                        },
                    },
                },
            },
        });
        await spareHost.initialCalculation;
        await spareHost.runAndRecalculate(() => spareHost.commandService.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
        }));
        expect(spareHost.sheet.getMaxRows()).toBe(5);
        expect(spareHost.sheet.getRange('A1:A5').getValues()).toEqual([[null], [1], [2], [3], [4]]);
        expect(spareHost.sheet.getRange('B1').getValue()).toBe(10);

        // Already-#SPILL! formulas (grid-overflow =SEQUENCE(5) and value-blocked =SEQUENCE(4)) and multi-sheet isolation.
        const spillAndIsolationHost = createLiveFormulaHost({
            id: 'array-spill-isolation',
            appVersion: '3.0.0-alpha',
            locale: LocaleType.EN_US,
            name: 'array-spill-isolation',
            sheetOrder: ['sheet1', 'sheet2'],
            styles: {},
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    name: 'Sheet1',
                    rowCount: 4,
                    columnCount: 4,
                    cellData: {
                        0: {
                            0: { f: '=SEQUENCE(5)' },
                            1: { f: '=SEQUENCE(4)' },
                        },
                        2: {
                            1: { v: 99, t: CellValueType.NUMBER },
                        },
                    },
                },
                sheet2: {
                    id: 'sheet2',
                    name: 'Sheet2',
                    rowCount: 4,
                    columnCount: 4,
                    cellData: {
                        0: {
                            0: { f: '=SEQUENCE(4)' },
                        },
                    },
                },
            },
        });
        await spillAndIsolationHost.initialCalculation;
        expect(spillAndIsolationHost.sheet.getRange('A1').getValue()).toBe(ErrorType.SPILL);
        expect(spillAndIsolationHost.sheet.getRange('B1').getValue()).toBe(ErrorType.SPILL);

        await spillAndIsolationHost.runAndRecalculate(() => spillAndIsolationHost.commandService.executeCommand(InsertRangeMoveDownCommand.id, {
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 },
        }));
        expect(spillAndIsolationHost.sheet.getMaxRows()).toBe(4);
        expect(spillAndIsolationHost.sheet.getRange('A2').getValue()).toBe(ErrorType.SPILL);
        expect(spillAndIsolationHost.sheet.getRange('B2').getValue()).toBe(ErrorType.SPILL);
        expect(spillAndIsolationHost.sheet.getRange('B4').getValue()).toBe(99);
    });
});

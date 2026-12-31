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
import type { IMessageProtocol } from '@univerjs/rpc';
import {
    ICommandService,
    Inject,
    Injector,
    IResourceManagerService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    LogLevel,
    Plugin,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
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
import { CopySheetCommand, MoveRangeCommand, SheetInterceptorService, SheetsSelectionsService, UniverSheetsPlugin } from '@univerjs/sheets';
import { Subject } from 'rxjs';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { ITableAddedEvent, ITableDeletedEvent, ITableRangeChangedEvent } from '../../types/type';
import { AddSheetTableCommand } from '../../commands/commands/add-sheet-table.command';
import { DeleteSheetTableCommand } from '../../commands/commands/delete-sheet-table.command';
import { SetSheetTableCommand } from '../../commands/commands/set-sheet-table.command';
import { SetSheetTableFilterCommand } from '../../commands/commands/set-table-filter.command';
import { SheetTableRemoveRowCommand } from '../../commands/commands/sheet-table-row-col.command';
import enUS from '../../locale/en-US';
import { TableManager } from '../../models/table-manager';
import { UniverSheetsTablePlugin } from '../../plugin';
import { TableColumnFilterTypeEnum } from '../../types/enum';
import { SheetsTableController } from '../sheets-table.controller';

type CellContentHandler = (
    value: unknown,
    context: { row: number; col: number; unitId: string; subUnitId: string; rawData: unknown },
    next: (cell: unknown) => unknown
) => unknown;

function createController(
    univerInstanceService: unknown,
    sheetInterceptorService: unknown,
    tableManager: unknown,
    resourceManagerService: unknown
) {
    const injector = new Injector();
    injector.add([IUniverInstanceService, { useValue: univerInstanceService as never }]);
    injector.add([SheetInterceptorService, { useValue: sheetInterceptorService as never }]);
    injector.add([TableManager, { useValue: tableManager as never }]);
    injector.add([IResourceManagerService, { useValue: resourceManagerService as never }]);
    injector.add([SheetsTableController]);
    return injector.get(SheetsTableController);
}

describe('SheetsTableController', () => {
    it('indexes tables loaded synchronously when the resource is registered', () => {
        const tableAdd$ = new Subject<ITableAddedEvent>();
        const tableRangeChanged$ = new Subject<ITableRangeChangedEvent>();
        const tableDelete$ = new Subject<ITableDeletedEvent>();
        const tableRange = { startRow: 0, endRow: 8, startColumn: 0, endColumn: 3 };
        const table = { getRange: () => tableRange };

        const tableManager = {
            tableAdd$,
            tableRangeChanged$,
            tableDelete$,
            getTable: vi.fn(() => table),
            getTablesBySubunitId: vi.fn(() => []),
            toJSON: vi.fn(() => ({})),
            fromJSON: vi.fn(() => {
                tableAdd$.next({
                    unitId: 'u1',
                    subUnitId: 's1',
                    tableId: 't1',
                    tableName: 'Table1',
                    range: tableRange,
                });
            }),
            deleteUnitId: vi.fn(),
        };
        const resourceManagerService = {
            registerPluginResource: vi.fn((resource: Parameters<IResourceManagerService['registerPluginResource']>[0]) => {
                resource.onLoad('u1', {});
                return { dispose: vi.fn() };
            }),
        };
        const controller = createController(
            { getCurrentUnitOfType: vi.fn(() => null) },
            { intercept: vi.fn(() => ({ dispose: vi.fn() })), interceptCommand: vi.fn(() => ({ dispose: vi.fn() })) },
            tableManager,
            resourceManagerService
        );

        expect(controller.getContainerTableWithRange('u1', 's1', {
            startRow: 0,
            endRow: 0,
            startColumn: 0,
            endColumn: 0,
        })).toBe(table);

        controller.dispose();
    });

    it('should resolve containing table by range and inject header cell content', () => {
        const tableAdd$ = new Subject<ITableAddedEvent>();
        const tableRangeChanged$ = new Subject<ITableRangeChangedEvent>();
        const tableDelete$ = new Subject<ITableDeletedEvent>();

        const tableRange = { startRow: 2, endRow: 6, startColumn: 1, endColumn: 4 };
        const table = {
            getRange: () => tableRange,
            isShowHeader: () => true,
            getColumnNameByIndex: (index: number) => ['Name', 'Qty', 'Price', 'Note'][index],
        };

        const tableManager = {
            tableAdd$,
            tableRangeChanged$,
            tableDelete$,
            getTable: vi.fn((_unitId: string, tableId: string) => (tableId === 't1' ? table : undefined)),
            getTablesBySubunitId: vi.fn(() => []),
            toJSON: vi.fn(() => ({})),
            fromJSON: vi.fn(),
            deleteUnitId: vi.fn(),
        };

        let cellContentHandler: CellContentHandler | undefined;
        const sheetInterceptorService = {
            intercept: vi.fn((_point: unknown, config: { handler: CellContentHandler }) => {
                cellContentHandler = config.handler;
                return { dispose: vi.fn() };
            }),
            interceptCommand: vi.fn(() => ({ dispose: vi.fn() })),
        };

        const resourceManagerService = {
            registerPluginResource: vi.fn(() => ({ dispose: vi.fn() })),
        };

        const controller = createController(
            {
                getCurrentUnitOfType: vi.fn(() => null),
            },
            sheetInterceptorService,
            tableManager,
            resourceManagerService
        );

        tableAdd$.next({
            unitId: 'u1',
            subUnitId: 's1',
            tableId: 't1',
            tableName: 'Table1',
            range: tableRange,
        });

        expect(
            controller.getContainerTableWithRange('u1', 's1', { startRow: 3, endRow: 4, startColumn: 2, endColumn: 3 })
        ).toBe(table);

        expect(
            controller.getContainerTableWithRange('u1', 's1', { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 })
        ).toBeUndefined();

        const next = vi.fn((cell: unknown) => cell);
        const result = cellContentHandler!(undefined, {
            row: 2,
            col: 2,
            unitId: 'u1',
            subUnitId: 's1',
            rawData: { s: 1 },
        }, next);

        expect(next).toHaveBeenCalledWith({ s: 1, v: 'Qty' });
        expect(result).toEqual({ s: 1, v: 'Qty' });

        const nextNonHeader = vi.fn((cell: unknown) => cell);
        cellContentHandler!(undefined, {
            row: 3,
            col: 2,
            unitId: 'u1',
            subUnitId: 's1',
            rawData: { s: 1 },
        }, nextNonHeader);

        expect(nextNonHeader).toHaveBeenCalledWith(undefined);

        controller.dispose();
    });

    it('assigns unique table names across copied sheets when CopySheetCommand runs', async () => {
        const univer = new Univer();
        onTestFinished(() => univer.dispose());
        univer.registerPlugin(UniverSheetsTablePlugin);
        univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'u1',
            name: 'CopyTest',
            appVersion: 'test',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['s1'],
            sheets: {
                s1: { id: 's1', name: 'Sheet1', rowCount: 10, columnCount: 10, cellData: {} },
            },
        });
        const injector = univer.__getInjector();
        injector.get(IUniverInstanceService).focusUnit('u1');
        const locale = injector.get(LocaleService);
        locale.load({ [LocaleType.EN_US]: enUS });
        locale.setLocale(LocaleType.EN_US);

        const manager = injector.get(TableManager);
        manager.addTable('u1', 's1', 'Orders', { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 }, ['A', 'B'], 't1');
        manager.addTable('u1', 's1', 'Orders-1', { startRow: 4, endRow: 6, startColumn: 0, endColumn: 1 }, ['C', 'D'], 't2');

        const commands = injector.get(ICommandService);
        expect(await commands.executeCommand(CopySheetCommand.id, { unitId: 'u1', subUnitId: 's1' })).toBe(true);

        const allNames = manager.getTableList('u1').map((info) => info.name);
        expect(allNames).toHaveLength(4);
        expect(new Set(allNames.map((name) => name.toLowerCase())).size).toBe(4);
        expect(allNames).toEqual(expect.arrayContaining(['Orders', 'Orders-1', 'Orders-2', 'Orders-1-1']));
    });

    it('keeps table edits, column IDs, formulas, and filtered rows in sync between the main thread and worker', async () => {
        const mainToWorker$ = new Subject<unknown>();
        const workerToMain$ = new Subject<unknown>();
        const mainProtocol: IMessageProtocol = {
            send(message: unknown) {
                const cloned = structuredClone(message);
                queueMicrotask(() => mainToWorker$.next(cloned));
            },
            onMessage: workerToMain$.asObservable(),
        };
        const workerProtocol: IMessageProtocol = {
            send(message: unknown) {
                const cloned = structuredClone(message);
                queueMicrotask(() => workerToMain$.next(cloned));
            },
            onMessage: mainToWorker$.asObservable(),
        };

        class MainRPCPlugin extends Plugin {
            static override pluginName = 'test-table-main-rpc';
            constructor(_config: undefined, @Inject(Injector) override readonly _injector: Injector) {
                super();
            }

            override onStarting(): void {
                this._injector.add([IRPCChannelService, { useFactory: () => new ChannelService(mainProtocol) }]);
                this._injector.add([IRemoteSyncService, { useClass: RemoteSyncPrimaryService }]);
                this._injector.add([DataSyncPrimaryController]);
                this._injector.get(DataSyncPrimaryController);
            }
        }

        class WorkerRPCPlugin extends Plugin {
            static override pluginName = 'test-table-worker-rpc';
            constructor(_config: undefined, @Inject(Injector) override readonly _injector: Injector) {
                super();
            }

            override onStarting(): void {
                this._injector.add([IRPCChannelService, { useFactory: () => new ChannelService(workerProtocol) }]);
                this._injector.add([IRemoteInstanceService, { useClass: WebWorkerRemoteInstanceService }]);
                this._injector.add([DataSyncReplicaController]);
                this._injector.get(DataSyncReplicaController);
            }
        }

        const waitFor = async (predicate: () => boolean, timeoutMs = 5000) => {
            const deadline = Date.now() + timeoutMs;
            while (!predicate()) {
                if (Date.now() > deadline) {
                    throw new Error('Timed out waiting for worker table sync');
                }
                await new Promise((resolve) => setTimeout(resolve, 10));
            }
        };

        const workerUniver = new Univer({ locale: LocaleType.EN_US, logLevel: LogLevel.SILENT });
        const mainUniver = new Univer({ locale: LocaleType.EN_US, logLevel: LogLevel.SILENT });
        onTestFinished(() => {
            mainUniver.dispose();
            workerUniver.dispose();
        });

        workerUniver.registerPlugin(WorkerRPCPlugin);
        workerUniver.registerPlugin(UniverSheetsPlugin);
        workerUniver.registerPlugin(UniverSheetsTablePlugin);

        mainUniver.registerPlugin(MainRPCPlugin);
        mainUniver.registerPlugin(UniverSheetsPlugin);
        mainUniver.registerPlugin(UniverSheetsTablePlugin);

        mainUniver.__getInjector().get(LocaleService).load({ [LocaleType.EN_US]: enUS });
        workerUniver.__getInjector().get(LocaleService).load({ [LocaleType.EN_US]: enUS });

        mainUniver.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'u-sync',
            name: 'SyncBook',
            appVersion: 'test',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['s1', 's2'],
            sheets: {
                s1: {
                    id: 's1',
                    name: 'Sheet1',
                    rowCount: 20,
                    columnCount: 10,
                    cellData: {
                        0: { 0: { v: 'Month' }, 1: { v: 'Sales' }, 2: { v: 'Total' } },
                        1: { 0: { v: 'Jan' }, 1: { v: 10 }, 2: { v: 20 } },
                        2: { 0: { v: 'Feb' }, 1: { v: 20 }, 2: { v: 40 } },
                        3: { 0: { v: 'Mar' }, 1: { v: 30 }, 2: { v: 60 } },
                    },
                },
                s2: { id: 's2', name: 'Sheet2', rowCount: 20, columnCount: 10, cellData: {} },
            },
        });
        mainUniver.__getInjector().get(IUniverInstanceService).focusUnit('u-sync');

        const mainManager = mainUniver.__getInjector().get(TableManager);
        const mainCommands = mainUniver.__getInjector().get(ICommandService);

        await waitFor(() => (
            workerUniver.__getInjector().get(IUniverInstanceService).getUnit('u-sync') !== null
            && workerUniver.__getInjector().has(TableManager)
        ));
        const workerManager = workerUniver.__getInjector().get(TableManager);

        // 1. Add table
        expect(await mainCommands.executeCommand(AddSheetTableCommand.id, {
            unitId: 'u-sync',
            subUnitId: 's1',
            id: 't1',
            name: 'Orders',
            range: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 },
        })).toBe(true);
        await waitFor(() => Boolean(workerManager.getTableById('u-sync', 't1')));
        expect(workerManager.getTableById('u-sync', 't1')!.getTableInfo().columns)
            .toEqual(mainManager.getTableById('u-sync', 't1')!.getTableInfo().columns);

        // 2. Extending the table to the right must create the same column IDs on both replicas.
        expect(await mainCommands.executeCommand(SetSheetTableCommand.id, {
            unitId: 'u-sync',
            tableId: 't1',
            updateRange: { newRange: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 2 } },
        })).toBe(true);
        await waitFor(() => workerManager.getTableById('u-sync', 't1')?.getRange().endColumn === 2);
        const expandedColsMain = mainManager.getTableById('u-sync', 't1')!.getTableInfo().columns;
        const expandedColsWorker = workerManager.getTableById('u-sync', 't1')!.getTableInfo().columns;
        expect(expandedColsWorker.map((col) => col.id)).toEqual(expandedColsMain.map((col) => col.id));

        // 3. Set calculated column on first column, shrink left off it, then undo -> both restore identical ID and formula
        const firstColId = expandedColsMain[0].id;
        expect(await mainCommands.executeCommand(SetSheetTableCommand.id, {
            unitId: 'u-sync',
            tableId: 't1',
            calculatedColumn: { columnId: firstColId, formula: '=B2*2' },
        })).toBe(true);
        expect(await mainCommands.executeCommand(SetSheetTableCommand.id, {
            unitId: 'u-sync',
            tableId: 't1',
            updateRange: { newRange: { startRow: 0, endRow: 3, startColumn: 1, endColumn: 2 } },
        })).toBe(true);
        await waitFor(() => workerManager.getTableById('u-sync', 't1')?.getRange().startColumn === 1);
        expect(await mainCommands.executeCommand(UndoCommand.id)).toBe(true);
        await waitFor(() => workerManager.getTableById('u-sync', 't1')?.getRange().startColumn === 0);
        expect(workerManager.getTableById('u-sync', 't1')!.getTableInfo().columns[0]).toMatchObject({
            id: firstColId,
            formula: '=B2*2',
        });

        // 4. Removing a visible row must shift the hidden row by the same amount on both replicas.
        expect(await mainCommands.executeCommand(SetSheetTableFilterCommand.id, {
            unitId: 'u-sync',
            tableId: 't1',
            column: 1,
            tableFilter: { filterType: TableColumnFilterTypeEnum.manual, values: ['10', '30'] },
        })).toBe(true);
        await waitFor(() => workerManager.getTableById('u-sync', 't1')!.getTableFilters().getFilterOutRows().has(2));
        mainUniver.__getInjector().get(SheetsSelectionsService).setSelections([{
            range: { startRow: 1, endRow: 1, startColumn: 0, endColumn: 2 },
            primary: null,
            style: null,
        }]);
        expect(await mainCommands.executeCommand(SheetTableRemoveRowCommand.id, {
            unitId: 'u-sync',
            subUnitId: 's1',
            tableId: 't1',
        })).toBe(true);
        await waitFor(() => workerManager.getTableById('u-sync', 't1')?.getRange().endRow === 2);
        expect([...workerManager.getTableById('u-sync', 't1')!.getTableFilters().getFilterOutRows()])
            .toEqual([...mainManager.getTableById('u-sync', 't1')!.getTableFilters().getFilterOutRows()]);
        expect([...workerManager.getTableById('u-sync', 't1')!.getTableFilters().getFilterOutRows()]).toEqual([1]);

        // 5. Move table to sheet2 -> worker moves table and shifts hidden rows identically
        expect(await mainCommands.executeCommand(MoveRangeCommand.id, {
            fromUnitId: 'u-sync',
            fromSubUnitId: 's1',
            toUnitId: 'u-sync',
            toSubUnitId: 's2',
            fromRange: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 2 },
            toRange: { startRow: 4, endRow: 6, startColumn: 0, endColumn: 2 },
        })).toBe(true);
        await waitFor(() => workerManager.getTableById('u-sync', 't1')?.getSubunitId() === 's2');
        expect(workerManager.getTableById('u-sync', 't1')!.getRange()).toEqual({ startRow: 4, endRow: 6, startColumn: 0, endColumn: 2 });
        expect([...workerManager.getTableById('u-sync', 't1')!.getTableFilters().getFilterOutRows()]).toEqual([5]);

        // 6. Delete table -> worker deletes table
        expect(await mainCommands.executeCommand(DeleteSheetTableCommand.id, {
            unitId: 'u-sync',
            subUnitId: 's2',
            tableId: 't1',
        })).toBe(true);
        await waitFor(() => workerManager.getTableById('u-sync', 't1') === undefined);
        expect(mainManager.getTableById('u-sync', 't1')).toBeUndefined();
    });
});

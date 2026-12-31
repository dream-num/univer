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
import { ICommandService, Injector, IResourceManagerService, IUniverInstanceService, LocaleService, LocaleType, Univer, UniverInstanceType } from '@univerjs/core';
import { DataSyncPrimaryController } from '@univerjs/rpc';
import { CopySheetCommand, SheetInterceptorService } from '@univerjs/sheets';
import { Subject } from 'rxjs';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { ITableAddedEvent, ITableDeletedEvent, ITableRangeChangedEvent } from '../../types/type';
import { AddSheetTableMutation } from '../../commands/mutations/add-sheet-table.mutation';
import { DeleteSheetTableMutation } from '../../commands/mutations/delete-sheet-table.mutation';
import { MoveSheetTableMutation } from '../../commands/mutations/move-sheet-table.mutation';
import { SetSheetTableMutation } from '../../commands/mutations/set-sheet-table.mutation';
import { SetSheetTableFilterMutation } from '../../commands/mutations/set-table-filter.mutation';
import enUS from '../../locale/en-US';
import { TableManager } from '../../models/table-manager';
import { UniverSheetsTablePlugin } from '../../plugin';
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

    it('registers the 5 data/structure/filter table mutations with DataSyncPrimaryController when plugin starts', () => {
        const registerSyncingMutations = vi.fn<DataSyncPrimaryController['registerSyncingMutations']>();
        const univer = new Univer();
        onTestFinished(() => univer.dispose());
        univer.registerPlugin(UniverSheetsTablePlugin);
        univer.__getInjector().add([
            DataSyncPrimaryController,
            { useValue: { registerSyncingMutations } as unknown as DataSyncPrimaryController },
        ]);
        univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'u1',
            name: 'SyncTest',
            appVersion: 'test',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['s1'],
            sheets: {
                s1: { id: 's1', name: 'Sheet1', rowCount: 10, columnCount: 10, cellData: {} },
            },
        });

        const registered = registerSyncingMutations.mock.calls.map(([mutation]) => mutation);
        expect(registered).toEqual(expect.arrayContaining([
            AddSheetTableMutation,
            SetSheetTableMutation,
            DeleteSheetTableMutation,
            MoveSheetTableMutation,
            SetSheetTableFilterMutation,
        ]));
    });
});

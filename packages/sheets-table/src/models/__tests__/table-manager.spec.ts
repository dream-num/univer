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

import type { IWorkbookData, UnitModel } from '@univerjs/core';
import { LocaleService, LocaleType, Univer, UniverInstanceType } from '@univerjs/core';
import { afterEach, describe, expect, it } from 'vitest';
import enUS from '../../locale/en-US';
import { SheetsTableSortStateEnum, TableColumnDataTypeEnum, TableColumnFilterTypeEnum } from '../../types/enum';
import { TableManager } from '../table-manager';

describe('TableManager', () => {
    let univer: Univer | undefined;

    afterEach(() => {
        univer?.dispose();
    });

    it('preserves the table style id in add events emitted during deserialization', () => {
        univer = new Univer();
        univer.createUnit<IWorkbookData, UnitModel<IWorkbookData>>(
            UniverInstanceType.UNIVER_SHEET,
            {
                id: 'unit-1',
                appVersion: '3.0.0-alpha',
                locale: LocaleType.EN_US,
                name: 'table test',
                sheetOrder: ['sheet-1'],
                sheets: {
                    'sheet-1': {
                        id: 'sheet-1',
                        name: 'Sheet1',
                        rowCount: 4,
                        columnCount: 1,
                        cellData: {
                            0: {
                                0: { v: 'Name' },
                            },
                            1: { 0: { v: 'renamed' } },
                            2: { 0: { v: 'renamed' } },
                            3: { 0: { v: 'renamed' } },
                        },
                    },
                },
                styles: {},
            }
        );

        const manager = univer.__getInjector().createInstance(TableManager);
        const events: Array<{ tableStyleId?: string }> = [];
        manager.tableAdd$.subscribe((event) => events.push(event));

        manager.fromJSON('unit-1', {
            'sheet-1': {
                tables: [
                    {
                        id: 'table-1',
                        name: 'Table1',
                        range: {
                            startRow: 0,
                            startColumn: 0,
                            endRow: 3,
                            endColumn: 0,
                        },
                        options: {
                            tableStyleId: 'ImportedTableStyle',
                            showFooter: true,
                            showAutoFilter: false,
                        },
                        filters: {
                            tableColumnFilterList: [{ filterType: TableColumnFilterTypeEnum.manual, values: ['original'] }],
                            tableSortInfo: { columnIndex: 0, sortState: SheetsTableSortStateEnum.Asc },
                        },
                        columns: [{
                            id: 'column-1',
                            displayName: 'Name',
                            dataType: TableColumnDataTypeEnum.String,
                            formula: '',
                            showFilterButton: false,
                            meta: {},
                            style: {},
                        }],
                        meta: {},
                    },
                ],
                tableFilteredOutRows: [2],
            },
        });

        expect(events).toHaveLength(1);
        expect(events[0].tableStyleId).toBe('ImportedTableStyle');
        const serialized = manager.toJSON('unit-1')['sheet-1'];
        expect(serialized.tableFilteredOutRows).toEqual([2]);
        expect(serialized.tables[0].options.showFooter).toBe(true);
        expect(serialized.tables[0].options.showAutoFilter).toBe(false);
        expect(serialized.tables[0].columns[0].showFilterButton).toBe(false);
        expect(serialized.tables[0].filters.tableSortInfo).toEqual({
            columnIndex: 0,
            sortState: SheetsTableSortStateEnum.Asc,
        });
    });

    it('keeps TableColumn IDs aligned with worksheet columns across left/right expand, shrink, and disjoint updateTableRange', () => {
        univer = new Univer();
        univer.createUnit<IWorkbookData, UnitModel<IWorkbookData>>(
            UniverInstanceType.UNIVER_SHEET,
            {
                id: 'unit-1',
                appVersion: '3.0.0-alpha',
                locale: LocaleType.EN_US,
                name: 'resize test',
                sheetOrder: ['sheet-1'],
                sheets: { 'sheet-1': { id: 'sheet-1', name: 'Sheet1', rowCount: 10, columnCount: 10, cellData: {} } },
                styles: {},
            }
        );
        const injector = univer.__getInjector();
        const locale = injector.get(LocaleService);
        locale.load({ [LocaleType.EN_US]: enUS });
        locale.setLocale(LocaleType.EN_US);
        const manager = injector.createInstance(TableManager);

        const tableId = manager.addTable(
            'unit-1',
            'sheet-1',
            'Orders',
            { startRow: 0, endRow: 2, startColumn: 1, endColumn: 3 },
            ['ColB', 'ColC', 'ColD'],
            'orders'
        );
        const table = manager.getTableById('unit-1', tableId)!;
        const [idB, idC, idD] = table.getTableInfo().columns.map((col) => col.id);

        // Expand left (B..D -> A..D): new column must prepend at relative index 0.
        manager.updateTableRange('unit-1', tableId, { newRange: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 3 } });
        const afterLeftExpand = table.getTableInfo().columns.map((col) => col.id);
        expect(afterLeftExpand).toHaveLength(4);
        expect(afterLeftExpand.slice(1)).toEqual([idB, idC, idD]);

        // Expand right (A..D -> A..E): new column must append at relative index 4 (not before ColD).
        manager.updateTableRange('unit-1', tableId, { newRange: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 4 } });
        const afterRightExpand = table.getTableInfo().columns.map((col) => col.id);
        expect(afterRightExpand).toHaveLength(5);
        expect(afterRightExpand.slice(1, 4)).toEqual([idB, idC, idD]);

        // Shrink both sides simultaneously (A..E -> C..D): keeps only [idC, idD].
        manager.updateTableRange('unit-1', tableId, { newRange: { startRow: 0, endRow: 2, startColumn: 2, endColumn: 3 } });
        expect(table.getTableInfo().columns.map((col) => col.id)).toEqual([idC, idD]);

        // Shrink right (C..D -> C..C): removes trailing idD, keeps [idC].
        manager.updateTableRange('unit-1', tableId, { newRange: { startRow: 0, endRow: 2, startColumn: 2, endColumn: 2 } });
        expect(table.getTableInfo().columns.map((col) => col.id)).toEqual([idC]);

        // Disjoint resize (C..C -> F..G): rebuilds columns to exact width 2.
        manager.updateTableRange('unit-1', tableId, { newRange: { startRow: 0, endRow: 2, startColumn: 5, endColumn: 6 } });
        expect(table.getColumnsCount()).toBe(2);
    });

    it('generates case-insensitive unique table names including reserved batch names', () => {
        univer = new Univer();
        univer.createUnit<IWorkbookData, UnitModel<IWorkbookData>>(
            UniverInstanceType.UNIVER_SHEET,
            {
                id: 'unit-1',
                appVersion: '3.0.0-alpha',
                locale: LocaleType.EN_US,
                name: 'name test',
                sheetOrder: ['sheet-1'],
                sheets: { 'sheet-1': { id: 'sheet-1', name: 'Sheet1', rowCount: 10, columnCount: 10, cellData: {} } },
                styles: {},
            }
        );
        const manager = univer.__getInjector().createInstance(TableManager);
        manager.addTable('unit-1', 'sheet-1', 'Orders', { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 }, ['A', 'B'], 't1');
        manager.addTable('unit-1', 'sheet-1', 'orders-1', { startRow: 4, endRow: 6, startColumn: 0, endColumn: 1 }, ['A', 'B'], 't2');

        expect(manager.getUniqueTableName('unit-1', 'Orders')).toBe('Orders-2');
        expect(manager.getUniqueTableName('unit-1', 'ORDERS', new Set(['Orders-2']))).toBe('ORDERS-3');
    });
});

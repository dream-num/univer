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

import type { ITableRecordFilterItem } from '@univerjs/sheets-table';
import { FilterSelectionMode, ICommandService, RedoCommand, UndoCommand } from '@univerjs/core';
import {
    SheetTableService,
    TableColumnFilterTypeEnum,
    TableConditionTypeEnum,
    TableNumberCompareTypeEnum,
} from '@univerjs/sheets-table';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTableFacadeTestBed } from './create-table-facade-test-bed';

describe('FWorkbook table operations', () => {
    let testBed: ReturnType<typeof createTableFacadeTestBed>;

    beforeEach(() => {
        testBed = createTableFacadeTestBed();
    });

    afterEach(() => {
        testBed.univer.dispose();
    });

    it('manages worksheet tables through workbook and worksheet facades', async () => {
        const workbook = testBed.univerAPI.getActiveWorkbook()!;
        const worksheet = workbook.getActiveSheet();
        const range = worksheet.getRange('A1:B3').getRange();
        const sheetTableService = testBed.get(SheetTableService);

        sheetTableService.addTable(
            workbook.getId(),
            worksheet.getSheetId(),
            'Orders',
            range,
            ['Name', 'Quantity'],
            'table-orders',
            { tableStyleId: 'table-default-1' }
        );
        expect(workbook.getTableInfo('table-orders')).toMatchObject({
            id: 'table-orders',
            name: 'Orders',
            subUnitId: worksheet.getSheetId(),
            range,
            unitId: workbook.getId(),
        });
        expect(workbook.getTableInfoByName('Orders')?.id).toBe('table-orders');
        expect(worksheet.getSubTableInfos().map((table) => table.id)).toEqual(['table-orders']);
        expect(worksheet.getTableByCell(1, 1)?.id).toBe('table-orders');

        await expect(worksheet.setTableName('table-orders', 'Orders2026')).resolves.toBe(true);
        expect(workbook.getTableInfoByName('Orders2026')?.id).toBe('table-orders');

        await expect(workbook.removeTable('table-orders')).resolves.toBe(true);
        expect(workbook.getTableList()).toEqual([]);
        await expect(workbook.removeTable('missing-table')).resolves.toBe(false);
    });

    it('sets and clears table filters and exposes table enums on the facade', async () => {
        const workbook = testBed.univerAPI.getActiveWorkbook()!;
        const worksheet = workbook.getActiveSheet();
        testBed.get(SheetTableService).addTable(
            workbook.getId(),
            worksheet.getSheetId(),
            'Inventory',
            worksheet.getRange('A1:B3').getRange(),
            ['Name', 'Quantity'],
            'table-inventory'
        );

        expect(testBed.univerAPI.Enum.TableColumnFilterTypeEnum.condition).toBe(TableColumnFilterTypeEnum.condition);
        await expect(workbook.setTableFilter('table-inventory', 1, {
            filterType: TableColumnFilterTypeEnum.condition,
            filterInfo: {
                conditionType: TableConditionTypeEnum.Number,
                compareType: TableNumberCompareTypeEnum.GreaterThan,
                expectedValue: 10,
            },
        })).resolves.toBe(true);
        await expect(worksheet.resetFilter('table-inventory', 1)).resolves.toBe(true);
    });

    it('rejects invalid dates and columns without changing workbook filter history', async () => {
        const workbook = testBed.univerAPI.getActiveWorkbook()!;
        const worksheet = workbook.getActiveSheet();
        testBed.get(SheetTableService).addTable(
            workbook.getId(),
            worksheet.getSheetId(),
            'Dates',
            worksheet.getRange('C1:D3').getRange(),
            ['Date', 'Name'],
            'table-dates'
        );
        const filter: ITableRecordFilterItem = {
            filterType: TableColumnFilterTypeEnum.record,
            mode: FilterSelectionMode.Include,
            values: [],
            dateGroupItems: [{ dateTimeGrouping: 'month', year: 2024, month: 1 }],
        };
        await expect(workbook.setTableFilter('table-dates', 0, filter)).resolves.toBe(true);
        expect(workbook.getTableFilter('missing-table', 100)).toBeUndefined();
        expect(() => workbook.getTableFilter('table-dates', -1)).toThrow(RangeError);
        await expect(workbook.setTableFilter('table-dates', 0, {
            ...filter,
            dateGroupItems: [{ dateTimeGrouping: 'day', year: 2024, month: 2, day: 30 }],
        })).resolves.toBe(false);
        await expect(workbook.setTableFilter('table-dates', 2, filter)).resolves.toBe(false);
        // The invalid requests above must not append an undo entry.
        const commands = testBed.get(ICommandService);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(workbook.getTableFilter('table-dates', 0)).toBeUndefined();
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(workbook.getTableFilter('table-dates', 0)).toEqual(filter);
    });

    it('adds and resizes tables through workbook and worksheet facades', async () => {
        const workbook = testBed.univerAPI.getActiveWorkbook()!;
        const worksheet = workbook.getActiveSheet();
        const invoiceRange = worksheet.getRange('A1:B3').getRange();

        await expect(workbook.addTable(worksheet.getSheetId(), 'Invoices', invoiceRange, 'table-invoices', {
            tableStyleId: 'table-default-2',
        })).resolves.toBe('table-invoices');
        expect(workbook.getTableInfo('table-invoices')).toMatchObject({
            id: 'table-invoices',
            name: 'Invoices',
            range: invoiceRange,
        });

        const resizedRange = worksheet.getRange('A1:B4').getRange();
        await expect(worksheet.setTableRange('table-invoices', resizedRange)).resolves.toBe(true);
        expect(workbook.getTableInfo('table-invoices')?.range).toEqual(resizedRange);
        expect(worksheet.setTableName('table-invoices', 'sheet1')).toBe(false);

        await expect(workbook.removeTable('table-invoices')).resolves.toBe(true);

        await expect(worksheet.addTable('Receipts', worksheet.getRange('E1:F3').getRange(), 'table-receipts')).resolves.toBe(true);
        expect(workbook.getTableInfoByName('Receipts')?.id).toBe('table-receipts');
        await expect(worksheet.removeTable('table-receipts')).resolves.toBe(true);
    });
});

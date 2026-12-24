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
import { FilterSelectionMode } from '@univerjs/core';
import { SheetTableService, TableColumnFilterTypeEnum, TableManager } from '@univerjs/sheets-table';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTableFacadeTestBed } from './create-table-facade-test-bed';

describe('FWorksheet table operations', () => {
    let testBed: ReturnType<typeof createTableFacadeTestBed>;

    beforeEach(() => {
        testBed = createTableFacadeTestBed();
    });

    afterEach(() => {
        testBed.univer.dispose();
    });

    it('returns detached date groups and refuses edits from a different worksheet', async () => {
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
        await expect(worksheet.setTableFilter('table-dates', 0, filter)).resolves.toBe(true);
        expect(workbook.getTableFilter('table-dates', 0)).toEqual(filter);
        const read = worksheet.getTableFilter('table-dates', 0)!;
        expect(read.filterType).toBe(TableColumnFilterTypeEnum.record);
        if (read.filterType === TableColumnFilterTypeEnum.record) {
            read.dateGroupItems![0] = { ...read.dateGroupItems![0], month: 2 };
        }
        expect(worksheet.getTableFilter('table-dates', 0)).toEqual(filter);
        expect(() => worksheet.getTableFilter('table-dates', 2)).toThrow(RangeError);
        const other = workbook.getSheetBySheetId('sheet2')!;
        expect(other.getTableFilter('table-dates', 0)).toBeUndefined();
        await expect(other.resetFilter('table-dates', 0)).resolves.toBe(false);
        await expect(other.setTableFilter('table-dates', 0, filter)).resolves.toBe(false);
        expect(workbook.getTableFilter('table-dates', 0)).toEqual(filter);
        await expect(testBed.univerAPI.undo()).resolves.toBe(true);
        expect(worksheet.getTableFilter('table-dates', 0)).toBeUndefined();
        await expect(testBed.univerAPI.redo()).resolves.toBe(true);
        expect(worksheet.getTableFilter('table-dates', 0)).toEqual(filter);
        await expect(worksheet.resetFilter('table-dates', 0)).resolves.toBe(true);
        expect(worksheet.getTableFilter('table-dates', 0)).toBeUndefined();
    });

    it('styles and removes tables through worksheet facade commands', async () => {
        const workbook = testBed.univerAPI.getActiveWorkbook()!;
        const worksheet = workbook.getActiveSheet();
        const range = worksheet.getRange('C1:D4').getRange();
        const sheetTableService = testBed.get(SheetTableService);
        const tableManager = testBed.get(TableManager);

        sheetTableService.addTable(
            workbook.getId(),
            worksheet.getSheetId(),
            'Shipments',
            range,
            ['Carrier', 'Count'],
            'table-shipments',
            { tableStyleId: 'table-default-1' }
        );
        expect(workbook.getTableInfo('table-shipments')).toMatchObject({
            id: 'table-shipments',
            name: 'Shipments',
            range,
        });

        await expect(worksheet.addTableTheme('table-shipments', {
            name: 'table-custom',
            headerRowStyle: {
                bg: { rgb: '#111111' },
                cl: { rgb: '#ffffff' },
            },
            firstRowStyle: {
                bg: { rgb: '#ffffff' },
            },
            secondRowStyle: {
                bg: { rgb: '#eeeeee' },
            },
        })).resolves.toBe(true);
        expect(tableManager.getTableById(workbook.getId(), 'table-shipments')?.getTableStyleId()).toBe('table-custom');

        await expect(worksheet.removeTable('table-shipments')).resolves.toBe(true);
        expect(worksheet.getSubTableInfos()).toEqual([]);
    });
});

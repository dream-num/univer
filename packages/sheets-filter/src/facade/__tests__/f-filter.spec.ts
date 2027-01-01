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
import type { FUniver } from '@univerjs/core/facade';
import { CellValueType, IUniverInstanceService, LocaleService, LocaleType, UniverInstanceType } from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SheetsFilterService } from '../../services/sheet-filter.service';
import { createWorksheetTestBed } from './create-worksheet-test-bed';

function createWorkbookData(id: string): IWorkbookData {
    return {
        id,
        appVersion: '3.0.0-alpha',
        name: id,
        locale: LocaleType.EN_US,
        sheets: {
            sheet1: {
                id: 'sheet1',
                name: 'sheet1',
                cellData: {
                    0: { 0: { v: 1 } },
                    1: { 0: { v: 2 } },
                    2: { 0: { v: 3 } },
                },
            },
        },
        sheetOrder: ['sheet1'],
        styles: {},
    };
}

describe('Test FFilter', () => {
    let univerAPI: FUniver;
    let testBed: ReturnType<typeof createWorksheetTestBed>;

    beforeEach(() => {
        testBed = createWorksheetTestBed();
        univerAPI = testBed.univerAPI;
    });

    afterEach(() => testBed.univer.dispose());

    it('sets, reads, undoes and clears native date groups using absolute worksheet columns', async () => {
        testBed.get(LocaleService).setLocale(LocaleType.EN_US);
        testBed.get(LocaleService).setDirection('ltr');
        const data = createWorkbookData('date-groups');
        data.sheets.sheet1.cellData = {
            0: { 1: { v: 'Date' } },
            1: { 1: { v: 46023, t: CellValueType.NUMBER, s: { n: { pattern: 'yyyy-mm-dd' } } } },
            2: { 1: { v: 46054, t: CellValueType.NUMBER, s: { n: { pattern: 'yyyy-mm-dd' } } } },
        };
        testBed.univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, data);
        testBed.get(IUniverInstanceService).focusUnit('date-groups');
        const worksheet = univerAPI.getActiveWorkbook()!.getSheetByName('sheet1')!;
        const filter = worksheet.getRange('B1:B3').createFilter()!;
        const group = { year: 2026, month: 1, dateTimeGrouping: 'month' as const };
        filter.setColumnFilterCriteria(1, { colId: 1, filters: { dateGroupItems: [group] } });
        const model = testBed.get(SheetsFilterService).getFilterModel('date-groups', 'sheet1')!;
        expect([...model.filteredOutRows]).toEqual([2]);
        const criteria = filter.getColumnFilterCriteria(1)!;
        criteria.filters!.dateGroupItems!.push({ year: 2027, dateTimeGrouping: 'year' });
        expect(filter.getColumnFilterCriteria(1)?.filters?.dateGroupItems).toEqual([group]);
        await univerAPI.undo();
        expect(filter.getColumnFilterCriteria(1)).toBeFalsy();
        expect(model.filteredOutRows.size).toBe(0);
        await univerAPI.redo();
        expect(filter.getColumnFilterCriteria(1)?.filters?.dateGroupItems).toEqual([group]);
        expect([...model.filteredOutRows]).toEqual([2]);
        filter.setColumnFilterCriteria(1, { colId: 1, filters: { dateGroupItems: [
            { year: 2026, month: 13, dateTimeGrouping: 'month' },
        ] } });
        expect(filter.getColumnFilterCriteria(1)?.filters?.dateGroupItems).toEqual([group]);
        await univerAPI.undo();
        expect(filter.getColumnFilterCriteria(1)).toBeFalsy();
        await univerAPI.redo();
        filter.removeColumnFilterCriteria(1);
        expect(model.filteredOutRows.size).toBe(0);
    });

    it('removeFilterCriteria clears the filter bound to this FFilter', () => {
        const workbookA = univerAPI.getActiveWorkbook()!;
        const filterA = workbookA.getSheetByName('sheet1')!.getRange('A1:A3').createFilter()!;
        filterA.setColumnFilterCriteria(0, { colId: 0, filters: { filters: ['1'] } });

        testBed.univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, createWorkbookData('test-b'));
        testBed.get(IUniverInstanceService).focusUnit('test-b');
        const filterB = univerAPI.getActiveWorkbook()!.getSheetByName('sheet1')!.getRange('A1:A3').createFilter()!;
        filterB.setColumnFilterCriteria(0, { colId: 0, filters: { filters: ['2'] } });

        filterA.removeFilterCriteria();

        const filterService = testBed.get(SheetsFilterService);
        expect(filterService.getFilterModel('test', 'sheet1')?.getFilterColumn(0)).toBeNull();
        expect(filterService.getFilterModel('test-b', 'sheet1')?.getFilterColumn(0)).not.toBeNull();
    });
});

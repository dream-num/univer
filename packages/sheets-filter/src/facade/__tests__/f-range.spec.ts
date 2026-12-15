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

import type { IRange } from '@univerjs/core';
import type { FUniver } from '@univerjs/core/facade';
import { beforeEach, describe, expect, it } from 'vitest';
import { createFacadeTestBed } from './create-test-bed';

describe('Test FRange', () => {
    let univerAPI: FUniver;

    beforeEach(() => {
        const testBed = createFacadeTestBed();

        univerAPI = testBed.univerAPI;
    });

    describe('FFilter', () => {
        it('keeps the filter unchanged when the before event cancels the command', async () => {
            const sheet = univerAPI.getActiveWorkbook()!.getActiveSheet();
            const filter = (await sheet.getRange(0, 0, 10, 10).createFilter())!;
            const listener = univerAPI.addEvent(univerAPI.Event.SheetBeforeRangeFilter, (event) => {
                event.cancel = true;
            });
            filter.setColumnFilterCriteria(1, { colId: 1, filters: { blank: true } });
            expect(filter.getColumnFilterCriteria(1)).toBeFalsy();
            listener.dispose();
        });

        it('create, modify and clear filters with Facade API without UI plugin', async () => {
            const activeSheet = univerAPI.getActiveWorkbook()!.getActiveSheet();
            const filterEvents: string[] = [];
            const beforeFilterDisposable = univerAPI.addEvent(univerAPI.Event.SheetBeforeRangeFilter, (params) => {
                filterEvents.push(`before:${params.col}`);
            });
            const filteredDisposable = univerAPI.addEvent(univerAPI.Event.SheetRangeFiltered, (params) => {
                filterEvents.push(`after:${params.col}`);
            });
            const beforeClearDisposable = univerAPI.addEvent(univerAPI.Event.SheetBeforeRangeFilterClear, (params) => {
                filterEvents.push(`before-clear:${params.worksheet.getSheetId()}`);
            });
            const clearedDisposable = univerAPI.addEvent(univerAPI.Event.SheetRangeFilterCleared, (params) => {
                filterEvents.push(`after-clear:${params.worksheet.getSheetId()}`);
            });

            expect(activeSheet.getFilter()).toBeNull();
            expect(activeSheet.getRange(0, 0, 1, 1).getFilter()).toBeNull();

            const range = activeSheet.getRange(0, 0, 10, 10);
            const filter = (await range.createFilter())!;

            expect(filter).not.toBeNull();
            expect(activeSheet.getFilter()).not.toBeNull();
            expect(activeSheet.getRange(0, 0, 1, 1).getFilter()).not.toBeNull();
            expect(filter.getRange().getRange()).toStrictEqual({
                unitId: univerAPI.getActiveWorkbook()?.getId(),
                sheetId: activeSheet.getSheetId(),
                startColumn: 0,
                startRow: 0,
                endColumn: 9,
                endRow: 9,
            } as IRange);

            expect(await filter.setColumnFilterCriteria(1, { colId: 1, filters: { blank: true } })).toBeTruthy();
            expect(filter.getColumnFilterCriteria(1)).toEqual({ colId: 1, filters: { blank: true } });

            expect(await filter.setColumnFilterCriteria(2, { colId: 2, filters: { filters: ['a'] } })).toBeTruthy();
            expect(filter.getColumnFilterCriteria(2)).toEqual({ colId: 2, filters: { filters: ['a'] } });

            expect(await filter.removeColumnFilterCriteria(1)).toBeTruthy();
            expect(filter.getColumnFilterCriteria(1)).toBeFalsy();

            expect(await filter.removeFilterCriteria()).toBeTruthy();
            expect(filter.getColumnFilterCriteria(2)).toBeFalsy();

            expect(filterEvents).toEqual([
                'before:1',
                'after:1',
                'before:2',
                'after:2',
                'before:1',
                'after:1',
                'before-clear:sheet1',
                'after-clear:sheet1',
            ]);

            expect(await filter.remove()).toBeTruthy();
            expect(activeSheet.getFilter()).toBeNull();

            beforeFilterDisposable.dispose();
            filteredDisposable.dispose();
            beforeClearDisposable.dispose();
            clearedDisposable.dispose();
        });
    });
});

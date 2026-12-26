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

import { describe, expect, it } from 'vitest';
import { SheetsSortService } from '../../services/sheets-sort.service';
import { createSortFacadeTestBed } from './create-sort-facade-test-bed';

describe('FWorksheet.sort', () => {
    it('preserves read-only output and allows sorting a table', () => {
        const { worksheet, checkSortPermissions } = createSortFacadeTestBed();
        checkSortPermissions(() => worksheet.sort(0, false));
    });

    it('sorts a public Facade worksheet and emits sort events even when UI sorting is blocked', () => {
        const { get, getData, univerAPI } = createSortFacadeTestBed();
        get(SheetsSortService).registerSortGuard(() => false);
        const events: Array<{ phase: string; column: number; ascending: boolean }> = [];
        const beforeDisposable = univerAPI.addEvent(univerAPI.Event.SheetBeforeRangeSort, (params) => {
            events.push({
                phase: 'before',
                column: params.sortColumn[0].column,
                ascending: params.sortColumn[0].ascending,
            });
        });
        const afterDisposable = univerAPI.addEvent(univerAPI.Event.SheetRangeSorted, (params) => {
            events.push({
                phase: 'after',
                column: params.sortColumn[0].column,
                ascending: params.sortColumn[0].ascending,
            });
        });

        univerAPI.getActiveWorkbook()!.getActiveSheet().sort(0, false);

        expect(getData(0, 0)?.v).toBe(6);
        expect(events).toEqual([
            { phase: 'before', column: 0, ascending: false },
            { phase: 'after', column: 0, ascending: false },
        ]);

        beforeDisposable.dispose();
        afterDisposable.dispose();
    });
});

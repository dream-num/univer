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

import type { ICellData, Injector, Nullable, Univer, Workbook } from '@univerjs/core';
import { ICommandService, IUniverInstanceService } from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import { DefinedNamesService, IDefinedNamesService } from '@univerjs/engine-formula';
import {
    IExclusiveRangeService,
    ReorderRangeCommand,
    ReorderRangeMutation,
    SetSelectionsOperation,
} from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCommandTestBed } from '../../commands/commands/__tests__/create-command-test-bed';
import { SheetsSortService } from '../../services/sheets-sort.service';
import '@univerjs/sheets/facade';
import '../index';

describe('sheets-sort facade', () => {
    let univer: Univer;
    let get: Injector['get'];
    let univerAPI: FUniver;
    let getData: (row: number, col: number) => Nullable<ICellData>;

    beforeEach(() => {
        const testBed = createCommandTestBed(undefined, [
            [IDefinedNamesService, { useClass: DefinedNamesService }],
        ]);
        univer = testBed.univer;
        get = testBed.get;

        const commandService = get(ICommandService);
        commandService.registerCommand(SetSelectionsOperation);
        commandService.registerCommand(ReorderRangeMutation);
        commandService.registerCommand(ReorderRangeCommand);

        const workbook = get(IUniverInstanceService).getUnit<Workbook>('test')!;
        const worksheet = workbook.getSheetBySheetId('sheet1')!;
        getData = (row: number, col: number) => worksheet.getCellMatrix().getValue(row, col) ?? undefined;
        univerAPI = FUniver.newAPI(univer.__getInjector());
    });

    afterEach(() => {
        univer.dispose();
    });

    it.each(['range', 'worksheet'])('preserves read-only output through the %s Facade', (target) => {
        const worksheet = univerAPI.getActiveWorkbook()!.getActiveSheet();
        const range = { startRow: 0, endRow: 5, startColumn: 0, endColumn: 2 };
        const values = () => Array.from({ length: 6 }, (_, row) => [0, 1, 2].map((col) => getData(row, col)?.v));
        const before = values();
        const exclusiveRanges = get(IExclusiveRangeService);
        exclusiveRanges.addExclusiveRange('test', 'sheet1', 'third-party', [{
            groupId: 'report',
            readOnly: true,
            range: { startRow: 1, endRow: 1, startColumn: 2, endColumn: 2 },
        }]);
        const sort = () => target === 'range'
            ? worksheet.getRange('A1:C6').sort({ column: 0, ascending: false })
            : worksheet.sort(0, false);
        sort();
        expect(values()).toEqual(before);

        exclusiveRanges.clearExclusiveRanges('test', 'sheet1', 'third-party');
        exclusiveRanges.addExclusiveRange('test', 'sheet1', 'SHEET_TABLE', [{ groupId: 'table', range }]);
        sort();
        expect(values()).toEqual(before.reverse());
    });

    it('sorts a public Facade range by relative columns even when UI sorting is blocked', () => {
        get(SheetsSortService).registerSortGuard(() => false);
        const worksheet = univerAPI.getActiveWorkbook()!.getActiveSheet();

        worksheet.getRange('A1:C6').sort({ column: 1, ascending: true });

        expect(getData(0, 0)?.v).toBe(6);
        expect(getData(0, 1)?.v).toBe(15);
        expect(getData(5, 0)?.v).toBe(1);
        expect(getData(5, 1)?.v).toBe(20);
    });

    it('sorts a public Facade worksheet and emits sort events even when UI sorting is blocked', () => {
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

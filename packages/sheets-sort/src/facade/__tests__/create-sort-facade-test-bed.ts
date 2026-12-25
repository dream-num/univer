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

import { ICommandService } from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import { DefinedNamesService, IDefinedNamesService } from '@univerjs/engine-formula';
import {
    IExclusiveRangeService,
    ReorderRangeCommand,
    ReorderRangeMutation,
    SetSelectionsOperation,
} from '@univerjs/sheets';
import { expect, onTestFinished } from 'vitest';
import { createCommandTestBed } from '../../commands/commands/__tests__/create-command-test-bed';
import '@univerjs/sheets/facade';
import '../f-event';
import '../f-range';
import '../f-univer';
import '../f-worksheet';

export function createSortFacadeTestBed() {
    const { univer, get, sheet } = createCommandTestBed(undefined, [
        [IDefinedNamesService, { useClass: DefinedNamesService }],
    ]);
    onTestFinished(() => univer.dispose());
    const commandService = get(ICommandService);
    commandService.registerCommand(SetSelectionsOperation);
    commandService.registerCommand(ReorderRangeMutation);
    commandService.registerCommand(ReorderRangeCommand);

    const matrix = sheet.getSheetBySheetId('sheet1')!.getCellMatrix();
    const getData = (row: number, col: number) => matrix.getValue(row, col);
    const univerAPI = FUniver.newAPI(univer.__getInjector());
    const worksheet = univerAPI.getActiveWorkbook()!.getActiveSheet();

    function checkSortPermissions(sort: () => void) {
        const range = { startRow: 0, endRow: 5, startColumn: 0, endColumn: 2 };
        const values = () => Array.from({ length: 6 }, (_, row) => [0, 1, 2].map((col) => getData(row, col)?.v));
        const before = values();
        const exclusiveRanges = get(IExclusiveRangeService);
        exclusiveRanges.addExclusiveRange('test', 'sheet1', 'third-party', [{
            groupId: 'report',
            readOnly: true,
            range: { startRow: 1, endRow: 1, startColumn: 2, endColumn: 2 },
        }]);
        sort();
        expect(values()).toEqual(before);

        exclusiveRanges.clearExclusiveRanges('test', 'sheet1', 'third-party');
        exclusiveRanges.addExclusiveRange('test', 'sheet1', 'SHEET_TABLE', [{ groupId: 'table', range }]);
        sort();
        expect(values()).toEqual(before.reverse());
    }

    return { get, univerAPI, worksheet, getData, checkSortPermissions };
}

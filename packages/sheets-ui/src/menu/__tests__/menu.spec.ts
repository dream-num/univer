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

import { IPermissionService, LocaleService, LocaleType } from '@univerjs/core';
import {
    ExclusiveRangeService,
    IExclusiveRangeService,
    SheetsSelectionsService,
    WorkbookEditablePermission,
    WorksheetEditPermission,
    WorksheetSetCellStylePermission,
    WorksheetSetCellValuePermission,
    WorksheetSetColumnStylePermission,
    WorksheetSetRowStylePermission,
} from '@univerjs/sheets';
import { expect, it, onTestFinished } from 'vitest';
import enUS from '../../locale/en-US';
import { clipboardTestBed } from '../../services/clipboard/__tests__/clipboard-test-bed';
import { PasteBesidesBorderMenuItemFactory, PasteMenuItemFactory, PasteValueMenuItemFactory } from '../menu';

it('keeps default object paste accessible while disabling cell-writing paste options on read-only output', () => {
    const { univer, get } = clipboardTestBed();
    onTestFinished(() => univer.dispose());
    const injector = univer.__getInjector();
    injector.add([IExclusiveRangeService, { useClass: ExclusiveRangeService }]);
    const localeService = get(LocaleService);
    localeService.load({ [LocaleType.EN_US]: enUS });
    localeService.setLocale(LocaleType.EN_US);
    localeService.setDirection('ltr');
    const range = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 };
    get(SheetsSelectionsService).setSelections('test', 'sheet1', [{ range: { ...range, unitId: 'test', sheetId: 'sheet1' }, primary: null, style: null }]);
    const permissionService = get(IPermissionService);
    permissionService.addPermissionPoint(new WorkbookEditablePermission('test'));
    for (const Permission of [WorksheetEditPermission, WorksheetSetCellStylePermission, WorksheetSetCellValuePermission, WorksheetSetRowStylePermission, WorksheetSetColumnStylePermission]) {
        permissionService.addPermissionPoint(new Permission('test', 'sheet1'));
    }
    const registry = get(IExclusiveRangeService);
    registry.addExclusiveRange('test', 'sheet1', 'report', [{ groupId: 'report', range, readOnly: true }]);
    const factories = [PasteMenuItemFactory, PasteValueMenuItemFactory, PasteBesidesBorderMenuItemFactory];
    const states: boolean[] = [];
    factories.forEach((factory, index) => {
        const subscription = factory(injector).disabled$!.subscribe((state) => {
            states[index] = state;
        });
        onTestFinished(() => subscription.unsubscribe());
    });
    expect(states).toEqual([false, true, true]);
    registry.clearExclusiveRanges('test', 'sheet1', 'report');
    expect(states).toEqual([false, false, false]);
});

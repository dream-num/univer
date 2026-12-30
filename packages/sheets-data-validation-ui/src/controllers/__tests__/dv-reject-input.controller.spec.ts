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

import type { IDialogPartMethodOptions } from '@univerjs/ui';
import { DataValidationErrorStyle, DataValidationType, LocaleService, LocaleType } from '@univerjs/core';
import { AddDataValidationMutation } from '@univerjs/data-validation';
import { SheetInterceptorService, VALIDATE_CELL } from '@univerjs/sheets';
import {
    ContextMenuHostService,
    DesktopDialogService,
    IContextMenuHostService,
    IDialogService,
    IUIPartsService,
    MobileDialogService,
    UIPartsService,
} from '@univerjs/ui';
import { expect, it } from 'vitest';
import { createDvUiTestBed } from '../../__tests__/create-dv-ui-test-bed';
import enUS from '../../locale/en-US';
import { DataValidationRejectInputController } from '../dv-reject-input.controller';

it.each([
    { platform: 'desktop', service: DesktopDialogService },
    { platform: 'mobile', service: MobileDialogService },
])('shows a single dismissible error only for a rejected STOP edit on $platform', async ({ service }) => {
    const { univer, injector, workbook, commandService, unitId, subUnitId } = createDvUiTestBed();
    try {
        injector.add([IUIPartsService, { useClass: UIPartsService }]);
        injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
        injector.add([IDialogService, { useClass: service }]);
        injector.get(LocaleService).load({ [LocaleType.EN_US]: enUS });
        injector.get(LocaleService).setDirection('ltr');
        injector.add([DataValidationRejectInputController]);
        const controller = injector.get(DataValidationRejectInputController);
        const dialogs: IDialogPartMethodOptions[][] = [];
        controller.disposeWithMe(injector.get(IDialogService).getDialogs$().subscribe((options) => dialogs.push(options)));
        const interceptor = injector.get(SheetInterceptorService);
        const sheet = workbook.getActiveSheet();
        const validate = (row: number) => interceptor.onValidateCell(workbook, sheet, row, 0);
        commandService.syncExecuteCommand(AddDataValidationMutation.id, {
            unitId,
            subUnitId,
            rule: {
                uid: 'required',
                type: DataValidationType.LIST,
                formula1: 'Yes,No',
                errorStyle: DataValidationErrorStyle.STOP,
                showErrorMessage: true,
                allowBlank: false,
                error: 'Choose Yes or No',
                ranges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
            },
        });
        const block = interceptor.writeCellInterceptor.intercept(VALIDATE_CELL, {
            priority: 100,
            handler: (_value, _context, next) => next(Promise.resolve(false))!,
        });
        expect(await validate(0)).toBe(false);
        block();
        expect(await validate(1)).toBe(true);
        expect(dialogs).toHaveLength(0);
        expect(await validate(0)).toBe(false);
        expect(dialogs).toMatchObject([[{ open: true, children: { title: 'Choose Yes or No' } }]]);
        dialogs[0][0].onClose?.();
        expect(dialogs[1]).toMatchObject([{ open: false }]);
    } finally {
        univer.dispose();
    }
});

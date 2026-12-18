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

// @vitest-environment node

import { DataValidationStatus, DataValidationType } from '@univerjs/core';
import { ClearSelectionAllCommand, INTERCEPTOR_POINT, SheetInterceptorService } from '@univerjs/sheets';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createHeadlessDvTestBed } from './create-headless-dv-test-bed';

let bed: ReturnType<typeof createHeadlessDvTestBed>;
beforeEach(() => {
    bed = createHeadlessDvTestBed();
});
afterEach(() => bed.univer.dispose());

it('clears the target sheet instead of the selection and preserves the remaining rule on redo', () => {
    const { active, other, api, workbook } = bed;
    const selected = active.getRange('A1');
    active.setActiveRange(selected);
    selected.setDataValidation(api.newDataValidation().requireCheckbox().build());
    other.getRange('B1:B2').setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
    const target = other.getRange('B1');
    const read = () => [selected, target, other.getRange('B2')].map((cell) => cell.getDataValidation()?.getCriteriaType());
    const before = read();
    const after = [DataValidationType.CHECKBOX, undefined, DataValidationType.DECIMAL];
    target.clear();
    expect(read()).toEqual(after);
    workbook.undo();
    expect(read()).toEqual(before);
    workbook.redo();
    expect(read()).toEqual(after);
});

it('keeps filtered rows when clearing the selection through the UI command', async () => {
    const { active, api, injector, commandService } = bed;
    const range = active.getRange('B1:B3');
    active.setActiveRange(range);
    range.setValues([[1], [2], [3]]).setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
    const hook = injector.get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.ROW_FILTERED, {
        handler: (filtered, context, next) => context.row === 1 ? true : next(filtered),
    });
    try {
        expect(await commandService.executeCommand(ClearSelectionAllCommand.id)).toBe(true);
        expect(['B1', 'B2', 'B3'].map((address) => {
            const cell = active.getRange(address);
            return [cell.getValue(), cell.getDataValidations().length];
        })).toEqual([[null, 0], [2, 1], [null, 0]]);
    } finally {
        hook.dispose();
    }
});

it('enforces STOP only for writes requesting validation and respects warning and hidden errors', async () => {
    const { active, api, injector, workbook } = bed;
    const cell = active.getRange('B2');
    const validate = () => injector.get(SheetInterceptorService).onValidateCell(workbook.getWorkbook(), active.getSheet(), 1, 1);
    const list = () => api.newDataValidation().requireValueInList(['Yes', 'No']);
    cell.setDataValidation(list().setAllowInvalid(false).build());
    cell.setValue('Other');
    expect(cell.getValue()).toBe('Other');
    expect(await cell.getValidatorStatus()).toEqual([[DataValidationStatus.INVALID]]);
    expect(await validate()).toBe(false);
    cell.setValue('Yes');
    expect(await validate()).toBe(true);
    cell.setValue('Other');
    cell.setDataValidation(list().setAllowInvalid(true).build());
    expect(await validate()).toBe(true);
    cell.setDataValidation(list().setAllowInvalid(false).setOptions({ showErrorMessage: false }).build());
    expect(await validate()).toBe(true);
});

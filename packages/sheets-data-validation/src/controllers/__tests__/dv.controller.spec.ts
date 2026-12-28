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

import type { IMutationInfo } from '@univerjs/core';
import type { IRangeInheritanceContext } from '@univerjs/sheets';
import {
    DataValidationStatus,
    DataValidationType,
    generateRandomId,
    IPermissionService,
    sequenceExecute,
} from '@univerjs/core';
import {
    ClearSelectionAllCommand,
    INTERCEPTOR_POINT,
    SheetInterceptorService,
    WorksheetSetCellStylePermission,
} from '@univerjs/sheets';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createHeadlessDvTestBed } from './create-headless-dv-test-bed';

let bed: ReturnType<typeof createHeadlessDvTestBed>;
beforeEach(() => {
    bed = createHeadlessDvTestBed();
});
afterEach(() => bed.univer.dispose());

function prepareInheritance() {
    const { unitId, subUnitId, active, injector, commandService, dataValidationModel } = bed;
    const context: IRangeInheritanceContext = {
        unitId,
        subUnitId,
        sourceRange: active.getRange('B3:D4').getRange(),
        targetRange: active.getRange('B5:D5').getRange(),
    };
    const service = injector.get(SheetInterceptorService);
    const id = generateRandomId();
    return {
        context,
        prepare: (row?: number) => service.onCommandExecute({ id, params: { row }, rangeInheritance: context }),
        asParams: () => service.onCommandExecute({ id, params: { rangeInheritance: context } }),
        rule: (col: number) => dataValidationModel.getRuleByLocation(unitId, subUnitId, 4, col),
        run: (steps: IMutationInfo[]) => expect(sequenceExecute(steps, commandService).result).toBe(true),
    };
}

it('extends and restores multiple rules together without rewriting the accepted value', () => {
    const { active, api, dataValidationModel, unitId, subUnitId } = bed;
    active.getRange('B3:D4').setDataValidation(api.newDataValidation().requireFormulaSatisfied('=$A3>0').build());
    active.getRange('C3:C4').setDataValidation(api.newDataValidation().requireCheckbox().build());
    active.getRange('C5').setValue('Apple');
    const uid = dataValidationModel.getRuleByLocation(unitId, subUnitId, 2, 1)!.uid;
    const { prepare, rule, run } = prepareInheritance();
    const { redos, undos } = prepare();
    expect(rule(1)).toBeUndefined();
    run(redos);
    for (const col of [1, 3]) expect(rule(col)).toMatchObject({ uid, formula1: '=$A3>0' });
    expect(rule(2)?.type).toBe(DataValidationType.CHECKBOX);
    expect(active.getRange('C5').getValue()).toBe('Apple');
    run(undos);
    for (const col of [1, 2, 3]) expect(rule(col)).toBeUndefined();
    expect(dataValidationModel.getRuleByLocation(unitId, subUnitId, 2, 1)?.uid).toBe(uid);
    run(redos);
    expect(rule(1)?.uid).toBe(uid);
    expect(rule(2)?.type).toBe(DataValidationType.CHECKBOX);
    expect(rule(3)?.uid).toBe(uid);
});

it('preserves target rules and skips partial source columns and non-adjacent ranges', () => {
    const { active, api } = bed;
    active.getRange('B3:D4').setDataValidation(api.newDataValidation().requireNumberBetween(1, 99, true).build());
    active.getRange('B5').setDataValidation(api.newDataValidation().requireCheckbox().build());
    active.getRange('D4').setDataValidation(api.newDataValidation().requireValueInList(['a', 'b']).build());
    active.getRange('C5').setValue(0);
    const { context, prepare, asParams, rule, run } = prepareInheritance();
    const existing = rule(1)!.uid;
    expect(asParams().redos).toEqual([]);
    const { redos, undos } = prepare();
    const source = bed.dataValidationModel.getRuleByLocation(bed.unitId, bed.subUnitId, 2, 2)!;
    expect(redos[0].params).toMatchObject({ inheritanceSource: { ranges: source.ranges } });
    run(redos);
    expect(rule(1)?.uid).toBe(existing);
    expect(rule(2)).toMatchObject({ type: DataValidationType.WHOLE, formula1: '1', formula2: '99' });
    expect(active.getRange('C5').getValue()).toBe(0);
    expect(rule(3)).toBeUndefined();
    run(undos);
    expect(rule(1)?.uid).toBe(existing);
    expect(rule(2)).toBeUndefined();
    context.targetRange = active.getRange('B6:D6').getRange();
    expect(prepare().redos).toEqual([]);
});

it('inherits into cleared columns but skips a whole column if any new cell still has a rule', () => {
    const { active, api, dataValidationModel, unitId, subUnitId } = bed;
    active.getRange('B3:D4').setDataValidation(api.newDataValidation().requireFormulaSatisfied('=$A3>0').build());
    active.getRange('C6').setDataValidation(api.newDataValidation().requireCheckbox().build());
    active.getRange('D7').setDataValidation(api.newDataValidation().requireCheckbox().build());
    active.getRange('D7').setDataValidation(null);
    const { context, prepare, run } = prepareInheritance();
    context.targetRange = active.getRange('B5:D8').getRange();
    const steps = [4, 5, 6, 7].map((row) => prepare(row));
    const rule = (row: number, col: number) => dataValidationModel.getRuleByLocation(unitId, subUnitId, row, col);
    const source = rule(2, 1)!;
    for (const [index, { redos }] of steps.entries()) {
        const row = index + 4;
        const previous = rule(2, 1)!;
        expect(redos[0].params).toMatchObject({
            inheritanceSource: { ranges: previous.ranges, formula1: previous.formula1 },
        });
        run(JSON.parse(JSON.stringify(redos)));
        expect(rule(row + 1, 1)).toBeUndefined();
        expect(rule(row, 1)).toMatchObject({ uid: source.uid, formula1: '=$A3>0' });
        if (row !== 5) expect(rule(row, 2)).toBeUndefined();
        expect(rule(row, 3)?.uid).toBe(source.uid);
    }
    expect(rule(5, 2)?.type).toBe(DataValidationType.CHECKBOX);
    for (const { undos } of steps.reverse()) run(undos);
    expect(rule(4, 1)).toBeUndefined();
    expect(rule(6, 3)).toBeUndefined();
    expect(rule(7, 3)).toBeUndefined();
    expect(rule(5, 2)?.type).toBe(DataValidationType.CHECKBOX);
});

it('does not extend validation without style permission', () => {
    const { active, api, injector, unitId, subUnitId } = bed;
    active.getRange('C3:C4').setDataValidation(api.newDataValidation().requireCheckbox().build());
    injector.get(IPermissionService).updatePermissionPoint(new WorksheetSetCellStylePermission(unitId, subUnitId).id, false);
    const { prepare, rule } = prepareInheritance();
    expect(prepare().redos).toEqual([]);
    expect(rule(2)).toBeUndefined();
});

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

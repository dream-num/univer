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

import type { ISheetAutoFillHook } from '@univerjs/sheets';
import { DataValidationType, Direction, Range, RANGE_TYPE } from '@univerjs/core';
import { AddDataValidationMutation } from '@univerjs/data-validation';
import { AUTO_FILL_APPLY_TYPE } from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DATA_VALIDATION_PLUGIN_NAME } from '../../common/const';
import { createHeadlessDvTestBed } from './create-headless-dv-test-bed';

describe('DataValidationAutoFillController', () => {
    let testBed: ReturnType<typeof createHeadlessDvTestBed>;
    let hook: ISheetAutoFillHook;

    beforeEach(() => {
        testBed = createHeadlessDvTestBed();
        const registeredHook = testBed.autoFillService.getAllHooks().find((item) => item.id === DATA_VALIDATION_PLUGIN_NAME);
        if (!registeredHook) {
            throw new Error('Data validation autofill hook was not registered');
        }
        hook = registeredHook;
    });

    afterEach(() => {
        vi.restoreAllMocks();
        testBed.univer.dispose();
    });

    it.each([
        AUTO_FILL_APPLY_TYPE.COPY,
        AUTO_FILL_APPLY_TYPE.SERIES,
        AUTO_FILL_APPLY_TYPE.ONLY_FORMAT,
        AUTO_FILL_APPLY_TYPE.NO_FORMAT,
    ])('fills validation on a non-active sheet with %s and restores the previous rule', async (mode) => {
        const { api, other, active, workbook } = testBed;
        const source = other.getRange('A1');
        const target = other.getRange('A2');
        const blank = other.getRange('A3');
        source.setValue(10).setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
        target.setValue('Yes').setDataValidation(api.newDataValidation().requireValueInList(['Yes', 'No']).build());
        const read = () => [target, blank].map((cell) => cell.getDataValidation()?.getCriteriaType());
        const before = [DataValidationType.LIST, undefined];
        const after = mode === AUTO_FILL_APPLY_TYPE.NO_FORMAT ? before : [DataValidationType.DECIMAL, DataValidationType.DECIMAL];

        expect(await source.autoFill(other.getRange('A1:A3'), mode)).toBe(true);
        expect(read()).toEqual(after);
        expect(active.getDataValidations()).toHaveLength(0);
        workbook.undo();
        expect(read()).toEqual(before);
        workbook.redo();
        expect(read()).toEqual(after);
    });

    it('initializes only new blank checkboxes and keeps formulas during format-only fill', async () => {
        const { active, api, workbook } = testBed;
        const formula = '=IF(D1="","",D1)';
        active.getRange('A1:A4').setDataValidation(api.newDataValidation().requireCheckbox().build());
        active.getRange('A3').clearContent();
        active.getRange('A4').setFormula(formula);
        active.getRange('B1').setFormula(formula);
        await api.getFormula().onCalculationResultApplied(5000);
        const read = () => [
            active.getRange('B1').getFormula(),
            active.getRange('A4').getFormula(),
            active.getRange('A3').getValue(),
            active.getRange('C1').getValue(),
        ];
        expect(read()).toEqual([formula, formula, null, null]);
        expect(await active.getRange('A1').autoFill(active.getRange('A1:C1'), AUTO_FILL_APPLY_TYPE.ONLY_FORMAT)).toBe(true);
        expect(read()).toEqual([formula, formula, null, 0]);
        workbook.undo();
        expect(read()).toEqual([formula, formula, null, null]);
        workbook.redo();
        expect(read()).toEqual([formula, formula, null, 0]);
    });

    it('disables series fill for checkbox rules without querying each source cell', async () => {
        await testBed.commandService.executeCommand(AddDataValidationMutation.id, {
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            rule: {
                uid: 'checkbox-rule',
                type: DataValidationType.CHECKBOX,
                ranges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
            },
        });
        const lookup = vi.spyOn(testBed.dataValidationModel, 'getRuleByLocation');

        hook.onBeforeFillData?.({
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            source: {
                rows: Array.from({ length: 100_000 }, (_, index) => index),
                cols: Array.from({ length: 1_000 }, (_, index) => index),
            },
            target: { rows: [100_000], cols: [0] },
        }, Direction.DOWN);

        expect(lookup).not.toHaveBeenCalled();
        expect(testBed.autoFillService.menu.find((item) => item.value === AUTO_FILL_APPLY_TYPE.SERIES)?.disable).toBe(true);
    });

    it('ignores checkbox rules that only cover filtered-out source rows', async () => {
        await testBed.commandService.executeCommand(AddDataValidationMutation.id, {
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            rule: {
                uid: 'filtered-checkbox-rule',
                type: DataValidationType.CHECKBOX,
                ranges: [{ startRow: 1, endRow: 1, startColumn: 0, endColumn: 0 }],
            },
        });
        const lookup = vi.spyOn(testBed.dataValidationModel, 'getRuleByLocation');

        hook.onBeforeFillData?.({
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            source: { rows: [0, 2], cols: [0] },
            target: { rows: [3], cols: [0] },
        }, Direction.DOWN);

        expect(lookup).not.toHaveBeenCalled();
        expect(testBed.autoFillService.menu.find((item) => item.value === AUTO_FILL_APPLY_TYPE.SERIES)?.disable).toBe(false);
    });

    it('executes and undoes real validation mutations without enumerating autofill cells', async () => {
        await testBed.commandService.executeCommand(AddDataValidationMutation.id, {
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            rule: {
                uid: 'decimal-rule',
                type: DataValidationType.DECIMAL,
                formula1: '1',
                ranges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
            },
        });
        const foreach = vi.spyOn(Range, 'foreach');
        const location = {
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            source: { rows: [0], cols: [0] },
            target: { rows: [1], cols: [0] },
        };

        const result = hook.onFillData?.(location, Direction.DOWN, AUTO_FILL_APPLY_TYPE.COPY);
        if (!result) {
            throw new Error('Data validation autofill did not return mutations');
        }
        expect(foreach).not.toHaveBeenCalled();
        foreach.mockRestore();
        for (const mutation of result.redos) {
            await testBed.commandService.executeCommand(mutation.id, mutation.params);
        }
        expect(testBed.dataValidationModel.getRuleByLocation(testBed.unitId, testBed.subUnitId, 0, 0)?.uid).toBe('decimal-rule');
        expect(testBed.dataValidationModel.getRuleByLocation(testBed.unitId, testBed.subUnitId, 1, 0)?.uid).toBe('decimal-rule');

        for (const mutation of result.undos) {
            await testBed.commandService.executeCommand(mutation.id, mutation.params);
        }
        expect(testBed.dataValidationModel.getRuleByLocation(testBed.unitId, testBed.subUnitId, 0, 0)?.uid).toBe('decimal-rule');
        expect(testBed.dataValidationModel.getRuleByLocation(testBed.unitId, testBed.subUnitId, 1, 0)).toBeUndefined();
    });

    it('keeps a whole column rule whole when data is filled inside it', async () => {
        await testBed.commandService.executeCommand(AddDataValidationMutation.id, {
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            rule: {
                uid: 'whole-column-rule',
                type: DataValidationType.DECIMAL,
                formula1: '1',
                ranges: [{ startRow: 0, endRow: 19, startColumn: 0, endColumn: 0, rangeType: RANGE_TYPE.COLUMN }],
            },
        });
        const location = {
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            source: { rows: [0], cols: [0] },
            target: { rows: [1], cols: [0] },
        };

        // auto fill first clears the target and then copies the source range back: the net coverage
        // of the rule is unchanged, so a whole column rule must stay a whole column rule
        const result = hook.onFillData?.(location, Direction.DOWN, AUTO_FILL_APPLY_TYPE.COPY);
        if (!result) {
            throw new Error('Data validation autofill did not return mutations');
        }
        for (const mutation of result.redos) {
            await testBed.commandService.executeCommand(mutation.id, mutation.params);
        }

        expect(testBed.dataValidationModel.getRuleById(testBed.unitId, testBed.subUnitId, 'whole-column-rule')?.ranges).toEqual([
            { startRow: 0, endRow: 19, startColumn: 0, endColumn: 0, rangeType: RANGE_TYPE.COLUMN },
        ]);
    });
});

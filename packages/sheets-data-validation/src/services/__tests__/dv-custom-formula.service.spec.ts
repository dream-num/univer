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
import { AddDataValidationMutation } from '@univerjs/data-validation';
import { RegisterOtherFormulaService } from '@univerjs/engine-formula';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHeadlessDvTestBed } from '../../controllers/__tests__/create-headless-dv-test-bed';
import { DataValidationCustomFormulaService } from '../dv-custom-formula.service';

describe('DataValidationCustomFormulaService', () => {
    let bed: ReturnType<typeof createHeadlessDvTestBed>;
    beforeEach(() => {
        bed = createHeadlessDvTestBed();
    });
    afterEach(() => bed.univer.dispose());

    it('recalculates both relative thresholds and unregisters them when a rule is removed', async () => {
        const { active, api, commandService, injector, unitId, subUnitId } = bed;
        const formulas = injector.get(DataValidationCustomFormulaService);
        const registered = injector.get(RegisterOtherFormulaService);
        const cells = active.getRange('A1:A2');
        cells.setValues([[2], [4]]);
        active.getRange('B1:C2').setValues([[1, 3], [2, 3]]);
        const rule = api.newDataValidation().requireNumberBetween(1, 3).build().rule;
        commandService.syncExecuteCommand(AddDataValidationMutation.id, {
            unitId,
            subUnitId,
            rule: { ...rule, ranges: [cells.getRange()], formula1: '=B1', formula2: '=C1' },
        });
        await api.getFormula().onCalculationResultApplied(5000);
        expect(formulas.getCellFormulaValueSync(unitId, subUnitId, rule.uid, 1, 0)?.v).toBe(2);
        expect(formulas.getCellFormula2ValueSync(unitId, subUnitId, rule.uid, 1, 0)?.v).toBe(3);
        expect(await cells.getValidatorStatus()).toEqual([[DataValidationStatus.VALID, DataValidationStatus.INVALID]]);
        active.getRange('C2').setValue(5);
        await api.getFormula().onCalculationResultApplied(5000);
        expect(await cells.getValidatorStatus()).toEqual([[DataValidationStatus.VALID, DataValidationStatus.VALID]]);
        active.getRange('E1').setDataValidation(api.newDataValidation().requireValueInRange(active.getRange('B1:B2')).build());
        await api.getFormula().onCalculationResultApplied(5000);
        expect(Object.keys(registered.getFormulaDirtyMap(unitId)[subUnitId])).toHaveLength(3);
        active.getRange('A1:E2').setDataValidation(null);
        expect(registered.getFormulaDirtyMap(unitId)[subUnitId]).toEqual({});
        expect(await formulas.getCellFormulaValue(unitId, subUnitId, rule.uid, 1, 0)).toBeUndefined();
        expect(await formulas.getCellFormula2Value(unitId, subUnitId, rule.uid, 1, 0)).toBeUndefined();
    });

    it('drops only the removed sheet and keeps the other sheet calculating across undo', async () => {
        const { active, api, other, injector, unitId, workbook } = bed;
        const service = injector.get(DataValidationCustomFormulaService);
        const removedId = other.getSheetId();
        for (const sheet of [active, other]) {
            sheet.getRange('B1').setValue(1);
            sheet.getRange('A1').setValue(5).setDataValidation(api.newDataValidation().requireFormulaSatisfied('=B1>0').build());
        }
        await api.getFormula().onCalculationResultApplied(5000);
        const uid = other.getRange('A1').getDataValidation()!.rule.uid;
        expect(workbook.deleteSheet(other)).toBe(true);
        expect(service.getCellFormulaValueSync(unitId, removedId, uid, 0, 0)).toBeUndefined();
        expect(service.getCellFormula2ValueSync(unitId, removedId, uid, 0, 0)).toBeUndefined();
        expect(service.getRuleFormulaInfo(unitId, removedId, uid)).toBeUndefined();
        expect(await active.getRange('A1').getValidatorStatus()).toEqual([[DataValidationStatus.VALID]]);
        workbook.undo();
        const restored = workbook.getSheetBySheetId(removedId)!;
        restored.getRange('B1').setValue(-1);
        await api.getFormula().onCalculationResultApplied(5000);
        expect(await restored.getRange('A1').getValidatorStatus()).toEqual([[DataValidationStatus.INVALID]]);
    });

    it('clips relative formulas to the worksheet and skips ranges beyond its bounds', async () => {
        const { active, api, commandService, injector, unitId, subUnitId } = bed;
        const service = injector.get(DataValidationCustomFormulaService);
        const range = { startRow: 0, endRow: 1048575, startColumn: 0, endColumn: 16383 };
        active.getRange('J20').setValue(1);
        for (const [uid, startRow] of [['inside', 0], ['outside', 20]] as const) {
            commandService.syncExecuteCommand(AddDataValidationMutation.id, {
                unitId,
                subUnitId,
                rule: { uid, type: DataValidationType.CUSTOM, formula1: '=A1>0', ranges: [{ ...range, startRow }] },
            });
        }
        await api.getFormula().onCalculationResultApplied(5000);
        expect(service.getRuleFormulaInfo(unitId, subUnitId, 'outside')).toBeUndefined();
        expect((await service.getCellFormulaValue(unitId, subUnitId, 'inside', 19, 9))?.v).toBeTruthy();
        expect(await service.getCellFormulaValue(unitId, subUnitId, 'inside', 20, 9)).toBeUndefined();
    });
});

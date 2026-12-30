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

import { DataValidationStatus, LifecycleService, LifecycleStages } from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHeadlessDvTestBed } from '../../controllers/__tests__/create-headless-dv-test-bed';
import { DataValidationCacheService } from '../dv-cache.service';

describe('DataValidationCacheService', () => {
    let bed: ReturnType<typeof createHeadlessDvTestBed>;
    beforeEach(() => {
        bed = createHeadlessDvTestBed();
    });
    afterEach(() => bed.univer.dispose());

    it.each([LifecycleStages.Ready, LifecycleStages.Rendered])('invalidates cached errors on formula results at stage %s', async (stage) => {
        const { api, active, injector } = bed;
        if (stage === LifecycleStages.Rendered) {
            injector.get(LifecycleService).stage = stage;
        }
        const source = active.getRange('D1');
        const cell = active.getRange('A1');
        source.setValue(-1);
        cell.setFormula('=D1*2');
        cell.setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
        await api.getFormula().onCalculationResultApplied(5000);
        expect(await cell.getValidatorStatus()).toEqual([[DataValidationStatus.INVALID]]);
        source.setValue(1);
        await api.getFormula().onCalculationResultApplied(5000);
        expect(cell.getValue()).toBe(2);
        expect(await cell.getValidatorStatus()).toEqual([[DataValidationStatus.VALID]]);
        expect(await cell.getDataValidationErrorAsync()).toEqual([]);
    });

    it('rechecks a spill child when only the anchor receives formula writes', async () => {
        const { api, active } = bed;
        const anchor = active.getRange('C1');
        const child = active.getRange('C2');
        child.setDataValidation(api.newDataValidation().requireNumberEqualTo(3, true).setAllowBlank(false).build());
        for (const value of [2, 3, 4, 3]) {
            anchor.setFormula(`=SEQUENCE(2,1,${value - 1},1)`);
            await api.getFormula().onCalculationResultApplied(5000);
            expect(child.getValue()).toBe(value);
            expect(await child.getValidatorStatus()).toEqual([[
                value === 3 ? DataValidationStatus.VALID : DataValidationStatus.INVALID,
            ]]);
        }
    });

    it('rechecks cells left blank when an existing spill shrinks or disappears', async () => {
        const { api, active } = bed;
        const size = active.getRange('A1');
        const anchor = active.getRange('C1');
        const child = active.getRange('C2');
        size.setValue(2);
        anchor.setFormula('=SEQUENCE(A1)');
        await api.getFormula().onCalculationResultApplied(5000);
        child.setDataValidation(api.newDataValidation().requireNumberEqualTo(0, true).setAllowBlank(false).build());
        expect(await child.getValidatorStatus()).toEqual([[DataValidationStatus.INVALID]]);
        size.setValue(1);
        await api.getFormula().onCalculationResultApplied(5000);
        expect(child.getValue()).toBeNull();
        expect(await child.getValidatorStatus()).toEqual([[DataValidationStatus.VALID]]);
        size.setValue(2);
        await api.getFormula().onCalculationResultApplied(5000);
        expect(await child.getValidatorStatus()).toEqual([[DataValidationStatus.INVALID]]);
        anchor.setValue(1);
        expect(await child.getValidatorStatus()).toEqual([[DataValidationStatus.VALID]]);
    });

    it('clears only affected errors on edit, removal, sheet deletion and workbook disposal', async () => {
        const { api, active, other, workbook, injector, unitId, subUnitId } = bed;
        const service = injector.get(DataValidationCacheService);
        const cells = active.getRange('A1:B1');
        cells.setValues([[-1, -2]]).setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
        await cells.getValidatorStatus();
        const cache = service.ensureCache(unitId, subUnitId);
        active.getRange('A1').setValue(3);
        expect(cache.getValue(0, 0)).toBeUndefined();
        expect(cache.getValue(0, 1)).toBe(DataValidationStatus.INVALID);
        cells.setDataValidation(null);
        expect(cache.getValue(0, 1)).toBeUndefined();

        const id = other.getSheetId();
        const previous = service.ensureCache(unitId, id);
        workbook.deleteSheet(other);
        workbook.undo();
        expect(service.ensureCache(unitId, id)).not.toBe(previous);
        const data = workbook.save();
        api.disposeUnit(unitId);
        api.createWorkbook(data);
        expect(service.ensureCache(unitId, subUnitId)).not.toBe(cache);
    });

    it('limits dirty and deleted ranges to worksheet bounds and ignores disjoint ranges', () => {
        const { injector, unitId, subUnitId, api } = bed;
        const service = injector.get(DataValidationCacheService);
        const cache = service.ensureCache(unitId, subUnitId);
        const oversized = [{ startRow: 0, endRow: 1048575, startColumn: 0, endColumn: 16383 }];
        const outside = [{ ...oversized[0], startRow: 20 }];
        cache.setValue(19, 9, DataValidationStatus.INVALID);
        cache.setValue(20, 9, DataValidationStatus.INVALID);
        service.markRangeDirty(unitId, subUnitId, outside);
        expect(cache.getValue(19, 9)).toBe(DataValidationStatus.INVALID);
        service.markRangeDirty(unitId, subUnitId, oversized);
        expect(cache.getValue(19, 9)).toBeUndefined();
        cache.setValue(19, 9, DataValidationStatus.INVALID);
        const rule = api.newDataValidation().requireNumberGreaterThan(0).build().rule;
        service.removeRule(unitId, subUnitId, { ...rule, ranges: outside });
        expect(cache.getValue(19, 9)).toBe(DataValidationStatus.INVALID);
        service.removeRule(unitId, subUnitId, { ...rule, ranges: oversized });
        expect(cache.getMatrix()[19]).toBeUndefined();
        expect(cache.getValue(20, 9)).toBe(DataValidationStatus.INVALID);
    });
});

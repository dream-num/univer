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

import {
    DataValidationOperator,
    DataValidationStatus,
    DataValidationType,
    LifecycleService,
    LifecycleStages,
} from '@univerjs/core';
import { DataValidatorRegistryService } from '@univerjs/data-validation';
import { SheetInterceptorService } from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHeadlessDvTestBed } from '../../controllers/__tests__/create-headless-dv-test-bed';
import { AnyValidator } from '../../validators/any-validator';
import { DataValidationCacheService } from '../dv-cache.service';
import { SheetsDataValidationValidatorService } from '../dv-validator.service';

describe('SheetsDataValidationValidatorService', () => {
    let bed: ReturnType<typeof createHeadlessDvTestBed>;
    beforeEach(() => {
        bed = createHeadlessDvTestBed();
    });

    afterEach(() => {
        bed.univer.dispose();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('ignores dirty ranges for an unknown unit without polluting prototypes', async () => {
        vi.useFakeTimers();
        const marker = '__validation_pollution__';
        try {
            bed.injector.get(DataValidationCacheService).markRangeDirty('__proto__', marker, []);
            await vi.advanceTimersByTimeAsync(30);
            expect(Object.getOwnPropertyDescriptor(Object.prototype, marker)).toBeUndefined();
        } finally {
            Reflect.deleteProperty(Object.prototype, marker);
        }
    });

    it.each([LifecycleStages.Ready, LifecycleStages.Rendered])('automatically validates edits at stage %s', async (stage) => {
        const { api, active, injector } = bed;
        vi.useFakeTimers();
        if (stage === LifecycleStages.Rendered) {
            injector.get(LifecycleService).stage = stage;
        }
        const cell = active.getRange('A1');
        const statuses: DataValidationStatus[] = [];
        api.addEvent(api.Event.SheetDataValidatorStatusChanged, ({ status }) => statuses.push(status));
        cell.setValue(4).setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
        await vi.advanceTimersByTimeAsync(40);
        cell.setValue(-1);
        await vi.advanceTimersByTimeAsync(40);
        cell.setValue(2);
        await vi.advanceTimersByTimeAsync(40);
        expect(statuses).toEqual([DataValidationStatus.VALID, DataValidationStatus.INVALID, DataValidationStatus.VALID]);
    });

    it('shares the final result across concurrent status and error reads', async () => {
        const { active, api } = bed;
        const cell = active.getRange('A1');
        cell.setValue(4).setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
        const result = await Promise.all([cell.getValidatorStatus(), cell.getDataValidationErrorAsync()]);
        expect(result).toEqual([[[DataValidationStatus.VALID]], []]);
        cell.setValue(-2);
        const invalid = [[DataValidationStatus.INVALID]];
        expect(await Promise.all([cell.getValidatorStatus(), cell.getValidatorStatus()])).toEqual([invalid, invalid]);
    });

    it.each([new DOMException('aborted', 'AbortError'), new Error('unavailable')])('retries unchanged cells after $name and settles all readers', async (error) => {
        const type = 'test-retry' as DataValidationType;
        class RetryValidator extends AnyValidator {
            override id = type;
            private _first = true;

            override async validator() {
                if (this._first) {
                    this._first = false;
                    throw error;
                }
                return true;
            }
        }
        const { active, api, injector } = bed;
        injector.add([RetryValidator]);
        const registration = injector.get(DataValidatorRegistryService).register(injector.get(RetryValidator));
        try {
            const cell = active.getRange('A1');
            cell.setValue(1).setDataValidation(api.newDataValidation().requireNumberEqualTo(1).setAllowInvalid(false).build());
            cell.getDataValidation()!.setCriteria(type, [DataValidationOperator.EQUAL, '', '']);
            const statuses: DataValidationStatus[] = [];
            api.addEvent(api.Event.SheetDataValidatorStatusChanged, ({ status }) => statuses.push(status));
            const interceptor = injector.get(SheetInterceptorService);
            const write = interceptor.onValidateCell(bed.workbook.getWorkbook(), active.getSheet(), 0, 0);
            const { dataValidationModel, unitId, subUnitId } = bed;
            const rule = dataValidationModel.getRuleByLocation(unitId, subUnitId, 0, 0)!;
            const legacy = vi.fn();
            dataValidationModel.validator(rule, {
                unitId,
                subUnitId,
                row: 0,
                col: 0,
                workbook: bed.workbook.getWorkbook(),
                worksheet: active.getSheet(),
            }, legacy);
            const results = await Promise.allSettled([cell.getValidatorStatus(), cell.getValidatorStatus()]);
            expect(await write).toBe(false);
            expect(legacy.mock.calls).toEqual([[DataValidationStatus.INVALID, false]]);
            for (const result of results) {
                expect(result.status === 'rejected' && result.reason).toBe(error);
            }
            expect(await cell.getValidatorStatus()).toEqual([[DataValidationStatus.VALID]]);
            expect(await interceptor.onValidateCell(bed.workbook.getWorkbook(), active.getSheet(), 0, 0)).toBe(true);
            expect(statuses).not.toContain(DataValidationStatus.INVALID);
        } finally {
            registration.dispose();
        }
    });

    it('does not publish a stale result after editing or removing a rule during validation', async () => {
        const { active, api } = bed;
        const cell = active.getRange('B1');
        cell.setValue(-1).setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
        const statuses: DataValidationStatus[] = [];
        api.addEvent(api.Event.SheetDataValidatorStatusChanged, ({ status }) => statuses.push(status));
        const first = cell.getValidatorStatus();
        cell.setValue(1);
        const valid = [[DataValidationStatus.VALID]];
        expect(await Promise.all([first, cell.getValidatorStatus()])).toEqual([valid, valid]);
        cell.setValue(-1);
        const pending = cell.getDataValidationErrorAsync();
        cell.setDataValidation(null);
        expect(await pending).toEqual([]);
        expect(statuses).toEqual([DataValidationStatus.VALID]);
    });

    it.each([false, true])('checks the final STOP rule when replacing a rule during an edit (partial %s)', async (partial) => {
        const { active, api, injector, workbook } = bed;
        const cell = active.getRange('A1');
        const list = (other: string) => api.newDataValidation().requireValueInList(['Yes', other]).setAllowInvalid(false).build();
        active.getRange(partial ? 'A1:A2' : 'A1').setDataValidation(list('No'));
        cell.setValue('Other');
        const validation = injector.get(SheetInterceptorService).onValidateCell(workbook.getWorkbook(), active.getSheet(), 0, 0);
        // Let the write interceptor start validation before the remove/add mutations of the replacement.
        await Promise.resolve();
        const status = cell.getValidatorStatus();
        const errors = cell.getDataValidationErrorAsync();
        const replacement = list('OK');
        cell.setDataValidation(replacement);
        expect(await validation).toBe(false);
        expect(await status).toEqual([[DataValidationStatus.INVALID]]);
        expect(await errors).toMatchObject([{ ruleId: replacement.rule.uid, inputValue: 'Other' }]);
    });

    it('accepts an edit when the replacement STOP rule allows its value', async () => {
        const { active, api, injector, workbook } = bed;
        const cell = active.getRange('A1');
        cell.setValue(1).setDataValidation(api.newDataValidation().requireNumberGreaterThan(5).setAllowInvalid(false).build());
        expect(await cell.getValidatorStatus()).toEqual([[DataValidationStatus.INVALID]]);
        const validation = injector.get(SheetInterceptorService).onValidateCell(workbook.getWorkbook(), active.getSheet(), 0, 0);
        await Promise.resolve();
        const status = cell.getValidatorStatus();
        const errors = cell.getDataValidationErrorAsync();
        cell.setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).setAllowInvalid(false).build());
        expect(await validation).toBe(true);
        expect(await status).toEqual([[DataValidationStatus.VALID]]);
        expect(await errors).toEqual([]);
    });

    it('uses updated criteria when the previous validation has not completed', async () => {
        const { active, api } = bed;
        const cell = active.getRange('A1');
        cell.setValue(1).setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
        const reading = cell.getValidatorStatus();
        cell.getDataValidation()!.setCriteria(DataValidationType.DECIMAL, [DataValidationOperator.GREATER_THAN, '2', '']);
        expect(await reading).toEqual([[DataValidationStatus.INVALID]]);
    });

    it('validates merged cells, ranges, worksheets and workbooks with the same rule', async () => {
        const { active, api, injector, unitId, subUnitId } = bed;
        const service = injector.get(SheetsDataValidationValidatorService);
        await expect(service.validatorCell('missing', subUnitId, 0, 0)).rejects.toThrow('cannot find current workbook');
        await expect(service.validatorCell(unitId, 'missing', 0, 0)).rejects.toThrow('cannot find current worksheet');
        active.getRange('A1:B2').merge();
        active.getRange('A1').setValue(-1);
        active.getRange('A1:B2').setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
        expect(await service.validatorCell(unitId, subUnitId, 1, 1)).toBe(DataValidationStatus.INVALID);
        expect(await active.getRange('A1:B2').getValidatorStatus()).toEqual([new Array(4).fill(DataValidationStatus.INVALID)]);
        expect(await service.validatorRanges(unitId, subUnitId, [])).toEqual([]);
        expect((await service.validatorWorksheet(unitId, subUnitId)).getValue(0, 0)).toBe(DataValidationStatus.INVALID);
        expect((await service.validatorWorkbook(unitId))[subUnitId].getValue(0, 0)).toBe(DataValidationStatus.INVALID);
    });

    it('excludes a deleted sheet from workbook validation and includes it again on undo', async () => {
        const { active, other, api, workbook } = bed;
        const affected = other.getSheetId();
        const remaining = active.getSheetId();
        active.getRange('A1').setValue(-1).setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
        other.getRange('B2').setValue(-2).setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());

        const pending = workbook.getValidatorStatus();
        expect(workbook.deleteSheet(other)).toBe(true);
        expect(Object.keys(await pending)).toEqual([remaining]);
        const after = await workbook.getValidatorStatus();
        expect(Object.keys(after)).toEqual([remaining]);
        expect(after[remaining].getValue(0, 0)).toBe(DataValidationStatus.INVALID);
        expect(await workbook.getAllDataValidationErrorAsync()).toMatchObject([{ inputValue: -1 }]);

        workbook.undo();
        const restored = await workbook.getValidatorStatus();
        expect(restored[affected].getValue(1, 1)).toBe(DataValidationStatus.INVALID);
        workbook.redo();
        expect(Object.keys(await workbook.getValidatorStatus())).toEqual([remaining]);
    });

    it('limits validation and rule lookup to the worksheet bounds', async () => {
        const { active, api, injector, unitId, subUnitId } = bed;
        const service = injector.get(SheetsDataValidationValidatorService);
        const oversized = [{ startRow: 0, endRow: 1048575, startColumn: 0, endColumn: 16383 }];
        active.getRange('A1:J20').setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
        active.getRange('J20').setValue(-1);
        const [statuses] = await service.validatorRanges(unitId, subUnitId, oversized);
        expect(statuses).toHaveLength(200);
        expect(statuses[199]).toBe(DataValidationStatus.INVALID);
        expect(service.getDataValidations(unitId, subUnitId, oversized)).toHaveLength(1);
        expect((await service.validatorWorksheet(unitId, subUnitId)).getValue(19, 9)).toBe(DataValidationStatus.INVALID);
        const outside = [{ ...oversized[0], startRow: 20 }];
        expect(await service.validatorRanges(unitId, subUnitId, outside)).toEqual([]);
        expect(service.getDataValidation(unitId, subUnitId, outside)).toBeUndefined();
    });

    it('ignores idle validation for a disposed workbook when its ID is reused', async () => {
        vi.useFakeTimers();
        vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => setTimeout(callback, 50));
        vi.stubGlobal('cancelIdleCallback', clearTimeout);
        const { other, api, unitId, workbook } = bed;
        other.getRange('A1').setValue(-1).setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
        const events: DataValidationStatus[] = [];
        api.addEvent(api.Event.SheetDataValidatorStatusChanged, ({ status }) => events.push(status));
        await vi.advanceTimersByTimeAsync(25);
        const data = workbook.save();
        api.disposeUnit(unitId);
        api.createWorkbook(data);
        await vi.advanceTimersByTimeAsync(50);
        expect(events).toEqual([]);
        await vi.advanceTimersByTimeAsync(25);
        expect(events).toEqual([DataValidationStatus.INVALID]);
    });
});

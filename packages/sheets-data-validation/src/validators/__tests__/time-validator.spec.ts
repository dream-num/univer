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

import type { CellValue, IDataValidationRule, Workbook } from '@univerjs/core';
import type { IValidatorCellInfo } from '@univerjs/data-validation';
import { CellValueType, DataValidationOperator, DataValidationType } from '@univerjs/core';
import { DataValidatorRegistryService } from '@univerjs/data-validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ITestBed } from '../../facade/__tests__/create-test-bed';
import { createFacadeTestBed } from '../../facade/__tests__/create-test-bed';
import { DataValidationCustomFormulaService } from '../../services/dv-custom-formula.service';

describe('Sheet time and blank validation', () => {
    let bed: ITestBed;
    const rule: IDataValidationRule = {
        uid: 'clock',
        type: DataValidationType.TIME,
        operator: DataValidationOperator.BETWEEN,
        formula1: '06:00',
        formula2: '18:00',
        allowBlank: false,
        ranges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
    };

    beforeEach(() => {
        bed = createFacadeTestBed();
    });

    afterEach(() => bed.univer.dispose());

    function validate(value: CellValue | null, overrides: Partial<IDataValidationRule> = {}, t: CellValueType | null = null) {
        const workbook = bed.sheet as Workbook;
        const worksheet = workbook.getSheetBySheetId('sheet1')!;
        const cell: IValidatorCellInfo = {
            workbook,
            worksheet,
            unitId: 'test',
            subUnitId: 'sheet1',
            row: 0,
            column: 0,
            value,
            interceptValue: value,
            t,
        };
        const current = { ...rule, ...overrides };
        const validator = bed.get(DataValidatorRegistryService).getValidatorItem(current.type)!;
        return validator.validator(cell, current);
    }

    it('compares full time serials and keeps explicit text separate from formatted times', async () => {
        for (const value of [0.25, 0.5, 0.75]) {
            await expect(validate(value)).resolves.toBe(true);
        }
        for (const value of [0, -0.5, 0.99999, 1.5, 46000.5]) {
            await expect(validate(value)).resolves.toBe(false);
        }
        await expect(validate('0.5', {}, CellValueType.NUMBER)).resolves.toBe(true);
        await expect(validate('0.5', {}, CellValueType.STRING)).resolves.toBe(false);
        await expect(validate('12:00', {}, CellValueType.FORCE_STRING)).resolves.toBe(false);
        await expect(validate(0.5, { formula2: '25:00' })).resolves.toBe(false);
        await expect(validate(0.5, { operator: DataValidationOperator.EQUAL, formula1: '0.500000000001' })).resolves.toBe(false);
    });

    it('accepts numeric formula bounds and rejects missing bounds for a time interval', async () => {
        const service = bed.get(DataValidationCustomFormulaService);
        vi.spyOn(service, 'getCellFormulaValue').mockResolvedValue({ v: 0.25, t: CellValueType.NUMBER });
        await expect(validate(0.25, { formula1: '=B1' })).resolves.toBe(true);
        await expect(validate(0.2, { formula1: '=B1' })).resolves.toBe(false);
        await expect(validate(0.5, { formula2: undefined })).resolves.toBe(false);
        await expect(validate(0.5, { operator: undefined })).resolves.toBe(true);
        await expect(validate('invalid', { operator: undefined })).resolves.toBe(false);
    });

    it('orders logical results above finite times', async () => {
        for (const value of [true, false]) {
            await expect(validate(value, { operator: DataValidationOperator.GREATER_THAN, formula1: '1' }, CellValueType.BOOLEAN)).resolves.toBe(true);
            await expect(validate(value, {}, CellValueType.BOOLEAN)).resolves.toBe(false);
        }
    });

    it('uses the existing default for native rules and compares a real blank when requested', async () => {
        await expect(validate(null, { allowBlank: undefined })).resolves.toBe(true);
        await expect(validate(null)).resolves.toBe(false);
        for (const type of [DataValidationType.WHOLE, DataValidationType.DECIMAL, DataValidationType.TEXT_LENGTH, DataValidationType.DATE, DataValidationType.TIME]) {
            await expect(validate(null, { type, operator: DataValidationOperator.EQUAL, formula1: '0' })).resolves.toBe(true);
            await expect(validate(null, { type, operator: DataValidationOperator.GREATER_THAN, formula1: '0' })).resolves.toBe(false);
        }
        await expect(validate(null, { type: DataValidationType.LIST, formula1: 'a,b' })).resolves.toBe(false);
    });

    it('distinguishes a blank from a formula returning empty text when comparing against midnight', async () => {
        const bounds = { operator: DataValidationOperator.EQUAL, formula1: '00:00' };
        await expect(validate(null, bounds)).resolves.toBe(true);
        const worksheet = (bed.sheet as Workbook).getSheetBySheetId('sheet1')!;
        worksheet.getCellMatrix().setValue(0, 0, { f: '=""', v: '' });
        await expect(validate('', bounds)).resolves.toBe(false);
        worksheet.getCellMatrix().setValue(0, 0, { si: 'shared', v: '' });
        await expect(validate('', bounds)).resolves.toBe(false);
    });

    it('uses the custom formula result on a blank cell when ignore blank is disabled', async () => {
        const service = bed.get(DataValidationCustomFormulaService);
        vi.spyOn(service, 'getCellFormulaValue')
            .mockResolvedValueOnce({ v: 1, t: CellValueType.BOOLEAN })
            .mockResolvedValueOnce({ v: 0, t: CellValueType.BOOLEAN });
        const custom = { type: DataValidationType.CUSTOM, operator: undefined };
        await expect(validate(null, { ...custom, formula1: '=ISBLANK(A1)' })).resolves.toBe(true);
        await expect(validate(null, { ...custom, formula1: '=NOT(ISBLANK(A1))' })).resolves.toBe(false);
    });

    it('compares negative date serials without parsing the display text as a date', async () => {
        const dateRule = { type: DataValidationType.DATE, operator: DataValidationOperator.LESS_THAN, formula1: '46000' };
        await expect(validate(-1, dateRule, CellValueType.NUMBER)).resolves.toBe(true);
        await expect(validate('0.5', dateRule, CellValueType.STRING)).resolves.toBe(false);
        await expect(validate(1, { ...dateRule, operator: undefined }, CellValueType.NUMBER)).resolves.toBe(false);
    });
});

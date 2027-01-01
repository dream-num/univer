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

import { CellValueType, DataValidationOperator, DataValidationType, LocaleService, LocaleType } from '@univerjs/core';
import { DataValidatorRegistryService } from '@univerjs/data-validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import enUS from '../../locale/en-US';
import { DataValidationCustomFormulaService } from '../../services/dv-custom-formula.service';
import { createValidatorTestBed } from './create-validator-test-bed';

describe('TimeValidator', () => {
    let bed: ReturnType<typeof createValidatorTestBed>;

    beforeEach(() => {
        bed = createValidatorTestBed(DataValidationType.TIME, {
            operator: DataValidationOperator.BETWEEN,
            formula1: '06:00',
            formula2: '18:00',
        });
    });

    afterEach(() => bed.univer.dispose());

    it('compares full time serials and keeps explicit text separate from formatted times', async () => {
        for (const value of [0.25, 0.5, 0.75]) {
            await expect(bed.validate(value)).resolves.toBe(true);
        }
        for (const value of [0, -0.5, 0.99999, 1.5, 46000.5]) {
            await expect(bed.validate(value)).resolves.toBe(false);
        }
        await expect(bed.validate('0.5', {}, CellValueType.NUMBER)).resolves.toBe(true);
        await expect(bed.validate('0.5', {}, CellValueType.STRING)).resolves.toBe(false);
        await expect(bed.validate('12:00', {}, CellValueType.FORCE_STRING)).resolves.toBe(false);
        await expect(bed.validate(0.5, { formula2: '25:00' })).resolves.toBe(false);
        const almostNoon = { operator: DataValidationOperator.EQUAL, formula1: '0.500000000001' };
        await expect(bed.validate(0.5, almostNoon)).resolves.toBe(false);
    });

    it('compares both XLSX time bounds at the same precision as the cell serial', async () => {
        const start = 510 / 1440;
        const end = 1020 / 1440;
        const bounds = { formula1: '0.354166666666667', formula2: '0.708333333333333' };
        await expect(bed.validate(start, bounds)).resolves.toBe(true);
        await expect(bed.validate(end, bounds)).resolves.toBe(true);
        await expect(bed.validate(start, { ...bounds, operator: DataValidationOperator.LESS_THAN })).resolves.toBe(false);
        await expect(bed.validate(end, { formula1: bounds.formula2, operator: DataValidationOperator.GREATER_THAN })).resolves.toBe(false);

        const millisecond = 1 / 86400000;
        await expect(bed.validate(start - millisecond, bounds)).resolves.toBe(false);
        await expect(bed.validate(end + millisecond, bounds)).resolves.toBe(false);
    });

    it('accepts numeric formula bounds and rejects missing bounds for a time interval', async () => {
        const service = bed.get(DataValidationCustomFormulaService);
        vi.spyOn(service, 'getCellFormulaValue').mockResolvedValue({ v: 0.25, t: CellValueType.NUMBER });
        await expect(bed.validate(0.25, { formula1: '=B1' })).resolves.toBe(true);
        await expect(bed.validate(0.2, { formula1: '=B1' })).resolves.toBe(false);
        await expect(bed.validate(0.5, { formula2: undefined })).resolves.toBe(false);
        await expect(bed.validate(0.5, { operator: undefined })).resolves.toBe(true);
        await expect(bed.validate('invalid', { operator: undefined })).resolves.toBe(false);
    });

    it('uses the workbook locale for both time bounds and reports time-specific errors', async () => {
        const locale = bed.get(LocaleService);
        locale.load({ [LocaleType.EN_US]: enUS });
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        const validator = bed.get(DataValidatorRegistryService).getValidatorItem(DataValidationType.TIME)!;
        const localRule = { ...bed.rule, formula1: '6:00 上午', formula2: '6:00 下午' };
        expect(validator.validatorFormula(localRule, 'test', 'sheet1').success).toBe(true);
        await expect(bed.validate(0.25, localRule)).resolves.toBe(true);
        await expect(bed.validate(0.75, localRule)).resolves.toBe(true);
        await expect(bed.validate(0.8, localRule)).resolves.toBe(false);

        for (const formula1 of ['6:00 下午', '6:00 PM', '18:00', '0.75']) {
            const equal = { ...localRule, operator: DataValidationOperator.EQUAL, formula1 };
            expect(validator.validatorFormula(equal, 'test', 'sheet1').success).toBe(true);
            await expect(bed.validate(0.75, equal)).resolves.toBe(true);
        }
        const invalid = { ...localRule, formula2: '25:00' };
        expect(validator.validatorFormula(invalid, 'test', 'sheet1')).toMatchObject({
            success: false,
            formula2: enUS['sheets-data-validation'].validFail.time,
        });
        await expect(bed.validate(0.75, invalid)).resolves.toBe(false);
    });

    it('saves both literal bounds as serials and preserves formulas and absent bounds', () => {
        const validator = bed.get(DataValidatorRegistryService).getValidatorItem(DataValidationType.TIME)!;
        const normalize = (formula1: string, formula2?: string) => validator.normalizeFormula(
            { ...bed.rule, formula1, formula2 },
            'test',
            'sheet1'
        );
        expect(normalize('6:00 上午', '6:00 下午')).toEqual({ formula1: '0.25', formula2: '0.75' });
        expect(normalize('=A1', '18:00')).toEqual({ formula1: '=A1', formula2: '0.75' });
        expect(normalize('0.5', '=TIME(18,0,0)')).toEqual({ formula1: '0.5', formula2: '=TIME(18,0,0)' });
        expect(normalize('6:00 PM')).toEqual({ formula1: '0.75', formula2: undefined });
    });

    it('orders logical results above finite times', async () => {
        const afterOneDay = { operator: DataValidationOperator.GREATER_THAN, formula1: '1' };
        for (const value of [true, false]) {
            await expect(bed.validate(value, afterOneDay, CellValueType.BOOLEAN)).resolves.toBe(true);
            await expect(bed.validate(value, {}, CellValueType.BOOLEAN)).resolves.toBe(false);
        }
    });

    it('distinguishes a blank from a formula returning empty text when comparing against midnight', async () => {
        const bounds = { operator: DataValidationOperator.EQUAL, formula1: '00:00' };
        await expect(bed.validate(null, bounds)).resolves.toBe(true);
        await expect(bed.validate(null, { ...bounds, allowBlank: true, formula1: '18:00' })).resolves.toBe(true);
        const worksheet = bed.worksheet;
        worksheet.getCellMatrix().setValue(0, 0, { f: '=""', v: '' });
        await expect(bed.validate('', bounds)).resolves.toBe(false);
        await expect(bed.validate('', { ...bounds, allowBlank: true })).resolves.toBe(false);
        worksheet.getCellMatrix().setValue(0, 0, { si: 'shared', v: '' });
        await expect(bed.validate('', bounds)).resolves.toBe(false);
    });
});

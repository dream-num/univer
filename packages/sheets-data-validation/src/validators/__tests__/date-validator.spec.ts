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

import {
    CellValueType,
    DataValidationOperator,
    DataValidationStatus,
    DataValidationType,
    LocaleService,
    LocaleType,
} from '@univerjs/core';
import { DataValidatorRegistryService } from '@univerjs/data-validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFacadeTestBed } from '../../facade/__tests__/create-test-bed';
import jaJP from '../../locale/ja-JP';
import { SheetDataValidationModel } from '../../models/sheet-data-validation-model';
import { createValidatorTestBed } from './create-validator-test-bed';

it('uses the custom date rule template for the operand and the type name', () => {
    const testBed = createFacadeTestBed();
    try {
        const localeService = testBed.get(LocaleService);
        localeService.load({ [LocaleType.JA_JP]: jaJP });
        localeService.load({
            [LocaleType.JA_JP]: {
                'sheets-data-validation': { date: { ruleName: { lessThan: '{0} より前の{2}' } } },
            },
        });
        localeService.setLocale(LocaleType.JA_JP);
        localeService.setDirection('ltr');
        const validator = testBed.get(DataValidatorRegistryService).getValidatorItem(DataValidationType.DATE)!;

        expect(validator.generateRuleName({
            type: DataValidationType.DATE,
            operator: DataValidationOperator.LESS_THAN,
            formula1: '2026-01-01',
        })).toBe('2026-01-01 より前の日付');
    } finally {
        testBed.univer.dispose();
    }
});

describe('DateValidator serial comparisons', () => {
    let bed: ReturnType<typeof createValidatorTestBed>;

    beforeEach(() => {
        bed = createValidatorTestBed(DataValidationType.DATE);
    });

    afterEach(() => bed.univer.dispose());

    it.each([0, 1])('rejects a boolean formula stored as %i for a matching date serial', async (value) => {
        const { worksheet, workbook, rule } = bed;
        const position = { workbook, worksheet, unitId: 'test', subUnitId: 'sheet1', row: 0, col: 0 };
        const dateRule = { ...rule, operator: DataValidationOperator.EQUAL, formula1: String(value) };
        worksheet.getCellMatrix().setValue(0, 0, { f: value ? '=1=1' : '=1=2', v: value, t: CellValueType.BOOLEAN });
        const complete = vi.fn();
        bed.get(SheetDataValidationModel).validator(dateRule, position, complete);
        await vi.waitFor(() => expect(complete).toHaveBeenCalledWith(DataValidationStatus.INVALID, expect.any(Boolean)));
        await expect(bed.validate(value, dateRule, CellValueType.NUMBER)).resolves.toBe(true);
    });

    it('compares negative date serials without parsing the display text as a date', async () => {
        const dateRule = { operator: DataValidationOperator.LESS_THAN, formula1: '46000' };
        await expect(bed.validate(-1, dateRule, CellValueType.NUMBER)).resolves.toBe(true);
        await expect(bed.validate('0.5', dateRule, CellValueType.STRING)).resolves.toBe(false);
        await expect(bed.validate(1, { ...dateRule, operator: undefined }, CellValueType.NUMBER)).resolves.toBe(false);
    });
});

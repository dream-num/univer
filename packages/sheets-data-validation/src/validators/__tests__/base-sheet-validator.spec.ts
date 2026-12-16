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

import { CellValueType, DataValidationOperator, DataValidationType } from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataValidationCustomFormulaService } from '../../services/dv-custom-formula.service';
import { createValidatorTestBed } from './create-validator-test-bed';

describe('BaseSheetValidator blank handling', () => {
    let bed: ReturnType<typeof createValidatorTestBed>;

    beforeEach(() => {
        bed = createValidatorTestBed(DataValidationType.WHOLE);
    });

    afterEach(() => bed.univer.dispose());

    it('uses the existing default for native rules and compares a real blank when requested', async () => {
        for (const type of [
            DataValidationType.WHOLE,
            DataValidationType.DECIMAL,
            DataValidationType.TEXT_LENGTH,
            DataValidationType.DATE,
            DataValidationType.TIME,
        ]) {
            const positive = { type, operator: DataValidationOperator.GREATER_THAN, formula1: '0' };
            await expect(bed.validate(null, { ...positive, allowBlank: undefined })).resolves.toBe(true);
            await expect(bed.validate(null, positive)).resolves.toBe(false);
            await expect(bed.validate(null, { ...positive, operator: DataValidationOperator.EQUAL })).resolves.toBe(true);
        }
        await expect(bed.validate(null, { type: DataValidationType.LIST, formula1: 'a,b' })).resolves.toBe(false);
    });

    it('uses the custom formula result on a blank cell when ignore blank is disabled', async () => {
        const service = bed.get(DataValidationCustomFormulaService);
        vi.spyOn(service, 'getCellFormulaValue')
            .mockResolvedValueOnce({ v: 1, t: CellValueType.BOOLEAN })
            .mockResolvedValueOnce({ v: 0, t: CellValueType.BOOLEAN });
        const custom = { type: DataValidationType.CUSTOM, operator: undefined };
        await expect(bed.validate(null, { ...custom, formula1: '=ISBLANK(A1)' })).resolves.toBe(true);
        await expect(bed.validate(null, { ...custom, formula1: '=NOT(ISBLANK(A1))' })).resolves.toBe(false);
    });
});

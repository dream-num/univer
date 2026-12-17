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

import type { CellValue, CellValueType, DataValidationType, IDataValidationRule, Workbook } from '@univerjs/core';
import type { IValidatorCellInfo } from '@univerjs/data-validation';
import { DataValidatorRegistryService } from '@univerjs/data-validation';
import { createFacadeTestBed } from '../../facade/__tests__/create-test-bed';

export function createValidatorTestBed(type: DataValidationType, defaults: Partial<IDataValidationRule> = {}) {
    const bed = createFacadeTestBed();
    const workbook = bed.sheet as Workbook;
    const worksheet = workbook.getSheetBySheetId('sheet1')!;
    const rule: IDataValidationRule = {
        uid: 'rule',
        type,
        allowBlank: false,
        ranges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
        ...defaults,
    };

    function validate(value: CellValue | null, overrides: Partial<IDataValidationRule> = {}, t: CellValueType | null = null) {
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

    return { ...bed, workbook, worksheet, rule, validate };
}

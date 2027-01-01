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

import { DataValidationOperator, DataValidationStatus, DataValidationType } from '@univerjs/core';
import { DataValidatorRegistryService } from '@univerjs/data-validation';
import { expect, it } from 'vitest';
import { createHeadlessDvTestBed } from '../../controllers/__tests__/create-headless-dv-test-bed';
import { AnyValidator } from '../../validators/any-validator';

it('changes the applied validator type through setCriteria and restores it on undo and redo', async () => {
    const { active, api, workbook, univer } = createHeadlessDvTestBed();
    try {
        const cell = active.getRange('A1');
        cell.setValue(3).setDataValidation(api.newDataValidation().requireValueInList(['Yes', 'No']).build());
        const read = async () => [cell.getDataValidation()?.getCriteriaType(), await cell.getValidatorStatus()];
        const list = [DataValidationType.LIST, [[DataValidationStatus.INVALID]]];
        const decimal = [DataValidationType.DECIMAL, [[DataValidationStatus.VALID]]];
        expect(await read()).toEqual(list);
        cell.getDataValidation()!.setCriteria(DataValidationType.DECIMAL, [DataValidationOperator.GREATER_THAN, '2', '']);
        expect(await read()).toEqual(decimal);
        workbook.undo();
        expect(await read()).toEqual(list);
        workbook.redo();
        expect(await read()).toEqual(decimal);
    } finally {
        univer.dispose();
    }
});

it('preserves numeric bounds as values and only remaps existing checkbox choices through history', () => {
    const { active, api, workbook, univer } = createHeadlessDvTestBed();
    try {
        const cells = active.getRange('A1:A6');
        const first = active.getRange('A1');
        active.getRange('A1:A5').setValues([[10], [15], [20], [1], [0]]);
        cells.setDataValidation(api.newDataValidation().requireNumberBetween(10, 20).build());
        const read = () => [first.getDataValidation()!.getCriteriaType(), cells.getValues().flat()];
        const original = [DataValidationType.DECIMAL, [10, 15, 20, 1, 0, null]];
        const numeric = [DataValidationType.CHECKBOX, [10, 15, 20, 1, 0, 0]];
        const custom = [DataValidationType.CHECKBOX, [10, 15, 20, 'Yes', 'No', 'No']];
        expect(read()).toEqual(original);
        first.getDataValidation()!.setCriteria(DataValidationType.CHECKBOX, [DataValidationOperator.EQUAL, '1', '0']);
        expect(read()).toEqual(numeric);
        first.getDataValidation()!.setCriteria(DataValidationType.CHECKBOX, [DataValidationOperator.EQUAL, 'Yes', 'No']);
        expect(read()).toEqual(custom);
        workbook.undo();
        expect(read()).toEqual(numeric);
        workbook.undo();
        expect(read()).toEqual(original);
        workbook.redo();
        expect(read()).toEqual(numeric);
        workbook.redo();
        expect(read()).toEqual(custom);
    } finally {
        univer.dispose();
    }
});

it.each([
    { type: DataValidationType.LIST, formula1: 'Yes,No', formula2: '' },
    { type: DataValidationType.LIST_MULTIPLE, formula1: 'Yes,No', formula2: '' },
    { type: DataValidationType.CHECKBOX, formula1: 'Yes', formula2: 'No' },
    { type: DataValidationType.CUSTOM, formula1: '=B1>0', formula2: '' },
])('drops the numeric comparison when switching to $type', async ({ type, formula1, formula2 }) => {
    const { active, api, workbook, univer } = createHeadlessDvTestBed();
    try {
        const cell = active.getRange('A1');
        active.getRange('B1').setValue(1);
        cell.setValue('Yes').setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
        const rule = cell.getDataValidation()!;
        rule.setCriteria(type, [DataValidationOperator.EQUAL, formula1, formula2]);
        expect(rule.getCriteriaValues()[0]).toBeUndefined();
        expect(cell.getDataValidation()!.getCriteriaValues()[0]).toBeUndefined();
        if (type === DataValidationType.CUSTOM) {
            await api.getFormula().onCalculationResultApplied(5000);
        }
        expect(await cell.getValidatorStatus()).toEqual([[DataValidationStatus.VALID]]);

        workbook.undo();
        expect(cell.getDataValidation()!.getCriteriaValues()[0]).toBe(DataValidationOperator.GREATER_THAN);
        workbook.redo();
        if (type === DataValidationType.CUSTOM) {
            active.getRange('B1').setValue(-1);
            await api.getFormula().onCalculationResultApplied(5000);
        } else {
            cell.setValue('Other');
        }
        expect(await cell.getValidatorStatus()).toEqual([[DataValidationStatus.INVALID]]);
    } finally {
        univer.dispose();
    }
});

it('normalizes criteria before a detached rule is applied', async () => {
    const { active, api, univer } = createHeadlessDvTestBed();
    try {
        const rule = api.newDataValidation().requireNumberEqualTo(1).build();
        rule.setCriteria(DataValidationType.LIST, [DataValidationOperator.EQUAL, 'Yes,No', '']);
        const cell = active.getRange('A1').setValue('Yes').setDataValidation(rule);
        expect(await cell.getValidatorStatus()).toEqual([[DataValidationStatus.VALID]]);
    } finally {
        univer.dispose();
    }
});

it('clears the operator for detached NONE without clearing an applied rule on a failed update', () => {
    const { active, api, univer } = createHeadlessDvTestBed();
    try {
        const rule = api.newDataValidation().requireNumberEqualTo(1).build();
        const cell = active.getRange('A1').setDataValidation(rule);
        rule.setCriteria(DataValidationType.NONE, [DataValidationOperator.EQUAL, '', '']);
        expect(rule.getCriteriaValues()[0]).toBeUndefined();
        const applied = cell.getDataValidation()!;
        expect(() => applied.setCriteria(DataValidationType.NONE, [DataValidationOperator.EQUAL, '', ''])).toThrow();
        expect(cell.getDataValidation()!.getCriteriaValues()[0]).toBe(DataValidationOperator.EQUAL);
        cell.setDataValidation(null);
        expect(cell.getDataValidation()).toBeFalsy();
    } finally {
        univer.dispose();
    }
});

it('uses the registered validator to decide whether an applied rule needs an operator', () => {
    const type = 'test-operatorless' as DataValidationType;
    class OperatorlessValidator extends AnyValidator {
        override id = type;
    }
    const { active, api, injector, univer, workbook } = createHeadlessDvTestBed();
    injector.add([OperatorlessValidator]);
    const registration = injector.get(DataValidatorRegistryService).register(injector.get(OperatorlessValidator));
    try {
        const cell = active.getRange('A1').setDataValidation(api.newDataValidation().requireNumberEqualTo(1).build());
        const applied = cell.getDataValidation()!;
        applied.setCriteria(type, [DataValidationOperator.EQUAL, '', '']);
        expect(applied.getCriteriaValues()[0]).toBeUndefined();
        expect(cell.getDataValidation()!.getCriteriaValues()[0]).toBeUndefined();
        workbook.undo();
        expect(cell.getDataValidation()!.getCriteriaValues()[0]).toBe(DataValidationOperator.EQUAL);
    } finally {
        registration.dispose();
        univer.dispose();
    }
});

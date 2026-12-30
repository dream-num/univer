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

import type { Injector, Univer } from '@univerjs/core';
import {
    CellValueType,
    DataValidationErrorStyle,
    DataValidationOperator,
    DataValidationStatus,
    DataValidationType,
    ICommandService,
    InterceptorEffectEnum,
    LifecycleService,
    LifecycleStages,
} from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import {
    FormulaExecuteStageType,
    OtherFormulaMarkDirty,
    RemoveOtherFormulaMutation,
    SetFormulaCalculationNotificationMutation,
    SetFormulaCalculationResultMutation,
    SetFormulaCalculationStartMutation,
    SetOtherFormulaMutation,
} from '@univerjs/engine-formula';
import { INTERCEPTOR_POINT, SetRangeValuesMutation, SheetInterceptorService } from '@univerjs/sheets';
import {
    AddSheetDataValidationCommand,
    ClearRangeDataValidationCommand,
    DATA_VALIDATION_PLUGIN_NAME,
    DataValidationCustomFormulaService,
    DataValidationFormulaService,
    RemoveSheetDataValidationCommand,
    UniverSheetsDataValidationPlugin,
    UpdateSheetDataValidationOptionsCommand,
    UpdateSheetDataValidationRangeCommand,
    UpdateSheetDataValidationSettingCommand,
} from '@univerjs/sheets-data-validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHeadlessDvTestBed } from '../../controllers/__tests__/create-headless-dv-test-bed';
import { createFacadeTestBed, createValidationTestUniver } from './create-test-bed';
import '@univerjs/sheets-formula/facade';

describe('Spilled formula results', () => {
    it('uses calculated numbers and logical values before display formatting', async () => {
        const { api, active, injector, univer } = createHeadlessDvTestBed();
        try {
            const { VALID, INVALID } = DataValidationStatus;
            injector.get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
                displayOnly: true,
                effect: InterceptorEffectEnum.Value,
                priority: 0,
                handler: (cell, { row, col }, next) => {
                    if (row === 1 && col < 2 && cell?.isInArrayFormulaRange) {
                        return next({ ...cell, v: col === 0 ? '1' : '12:00', t: CellValueType.STRING });
                    }
                    return next(cell);
                },
            });
            active.getRange('A1:D1').setValues([[
                '=SEQUENCE(2,1,0.25,1)',
                '=SEQUENCE(2,1,0.25,0.25)',
                '=SEQUENCE(2)=2',
                '=SEQUENCE(2,1,0.1,0.2)',
            ]]);
            await api.getFormula().onCalculationResultApplied(5000);
            expect(active.getRange('A2:D2').getValues()).toEqual([[1.25, 0.5, true, 0.3]]);
            expect(active.getSheet().getCellValueOnly(1, 0)?.v).toBe('1');
            expect(active.getSheet().getCellValueOnly(1, 1)?.v).toBe('12:00');
            active.getRange('A2').setDataValidation(api.newDataValidation().requireNumberEqualTo(1, true).setAllowBlank(false).build());
            const time = api.newDataValidation().requireNumberEqualTo(0.5).setAllowBlank(true).build();
            time.rule.type = DataValidationType.TIME;
            active.getRange('B2').setDataValidation(time);
            active.getRange('C2').setDataValidation(api.newDataValidation().requireValueInList(['1', '2']).setAllowBlank(false).build());
            active.getRange('D2').setDataValidation(api.newDataValidation().requireNumberEqualTo(0.3).setAllowBlank(false).build());
            expect(await active.getRange('A2:D2').getValidatorStatus()).toEqual([[INVALID], [VALID], [INVALID], [VALID]]);
            active.getRange('C2').setDataValidation(api.newDataValidation().requireValueInList(['TRUE']).setAllowBlank(false).build());
            active.getRange('D2').setDataValidation(api.newDataValidation().requireNumberGreaterThan(0.3).setAllowBlank(false).build());
            expect(await active.getRange('C2:D2').getValidatorStatus()).toEqual([[VALID], [INVALID]]);
        } finally {
            univer.dispose();
        }
    });

    it('compares spill values and both decimal bounds at the same precision', async () => {
        const { api, active, univer } = createHeadlessDvTestBed();
        try {
            const { VALID, INVALID } = DataValidationStatus;
            active.getRange('A1').setValue('=SEQUENCE(3,1,0,1)/3');
            await api.getFormula().onCalculationResultApplied(5000);

            const cells = active.getRange('A2:A3');
            cells.setDataValidation(api.newDataValidation().requireNumberBetween(1 / 3, 2 / 3).setAllowBlank(false).build());
            expect(await cells.getValidatorStatus()).toEqual([[VALID, VALID]]);
            cells.setDataValidation(api.newDataValidation().requireNumberLessThan(1 / 3).setAllowBlank(false).build());
            expect(await cells.getValidatorStatus()).toEqual([[INVALID, INVALID]]);
        } finally {
            univer.dispose();
        }
    });

    it('retains significant spill digits and checks whole numbers before decimal rounding', async () => {
        const { api, active, univer } = createHeadlessDvTestBed();
        try {
            active.getRange('A1:B1').setValues([['=SEQUENCE(2,1,1,1E-12)', '=SEQUENCE(2,1,2.8,-1.8)']]);
            await api.getFormula().onCalculationResultApplied(5000);
            const cells = active.getRange('A2:B2');
            cells.setDataValidation(api.newDataValidation().requireNumberEqualTo(1, true).setAllowBlank(false).build());
            expect(await cells.getValidatorStatus()).toEqual([[DataValidationStatus.INVALID, DataValidationStatus.INVALID]]);
            active.getRange('A2').setDataValidation(api.newDataValidation().requireNumberEqualTo(1.000000000001).setAllowBlank(false).build());
            active.getRange('B2').setDataValidation(api.newDataValidation().requireNumberEqualTo(1).setAllowBlank(false).build());
            expect(await cells.getValidatorStatus()).toEqual([[DataValidationStatus.VALID], [DataValidationStatus.VALID]]);
        } finally {
            univer.dispose();
        }
    });

    it('distinguishes empty formula results from real blanks and compares numeric spills by value', async () => {
        const { univer, injector } = createValidationTestUniver();
        try {
            univer.registerPlugin(UniverSheetsDataValidationPlugin);
            const api = FUniver.newAPI(injector);
            const workbook = api.createWorkbook({
                id: 'spill',
                sheetOrder: ['sheet'],
                sheets: {
                    sheet: {
                        id: 'sheet',
                        name: 'Sheet1',
                        cellData: {
                            0: {
                                0: { f: '=IF(SEQUENCE(2)=2,"",1)' },
                                3: { f: '=SEQUENCE(2)' },
                                6: { f: '=IF(SEQUENCE(2)=2,"",1)' },
                            },
                            1: {
                                1: { f: '=""' },
                                4: { v: 2 },
                                5: { v: 0 },
                                6: { s: { bl: 1 } },
                                7: { v: '', t: CellValueType.STRING },
                            },
                            3: {
                                0: { f: '=SEQUENCE(2)=1' },
                                1: { f: '=IF(SEQUENCE(2)=2,"0",1)' },
                                2: { f: '=IF(SEQUENCE(2)=2,NA(),1)' },
                                3: { f: '=IF(SEQUENCE(2)=2,"#N/A",1)' },
                            },
                        },
                    },
                },
            });
            injector.get(LifecycleService).stage = LifecycleStages.Rendered;
            const sheet = workbook.getActiveSheet();
            const row = sheet.getRange('A2:H2');
            await vi.waitFor(() => expect(row.getValues()).toEqual([['', '', null, 2, 2, 0, '', '']]));
            const { VALID, INVALID } = DataValidationStatus;
            for (const type of [
                DataValidationType.WHOLE,
                DataValidationType.DECIMAL,
                DataValidationType.DATE,
                DataValidationType.TIME,
            ]) {
                const rule = api.newDataValidation().requireNumberEqualTo(0).setAllowBlank(false).build();
                rule.rule.type = type;
                row.setDataValidation(rule);
                expect(await row.getValidatorStatus(), type).toEqual([
                    [INVALID, INVALID, VALID, INVALID, INVALID, VALID, INVALID, INVALID],
                ]);
            }
            row.setDataValidation(api.newDataValidation().requireNumberEqualTo(2, true).setAllowBlank(false).build());
            expect(await row.getValidatorStatus()).toEqual([
                [INVALID, INVALID, INVALID, VALID, VALID, INVALID, INVALID, INVALID],
            ]);
            row.setDataValidation(
                api.newDataValidation().requireNumberBetween(0, 2, true).setAllowBlank(false).build()
            );
            expect(await row.getValidatorStatus()).toEqual([
                [INVALID, INVALID, VALID, VALID, VALID, VALID, INVALID, INVALID],
            ]);

            const spills = sheet.getRange('A5:D5');
            expect(spills.getValues()).toEqual([[false, '0', '#N/A', '#N/A']]);
            for (const integer of [true, false]) {
                spills.setDataValidation(
                    api.newDataValidation().requireNumberEqualTo(0, integer).setAllowBlank(false).build()
                );
                expect(await spills.getValidatorStatus()).toEqual([[INVALID, INVALID, INVALID, INVALID]]);
                spills.setDataValidation(
                    api.newDataValidation().requireNumberGreaterThan(2, integer).setAllowBlank(false).build()
                );
                expect(await spills.getValidatorStatus()).toEqual([[VALID, INVALID, INVALID, INVALID]]);
            }
            const length = api.newDataValidation().requireNumberBetween(4, 5).setAllowBlank(false).build();
            length.rule.type = DataValidationType.TEXT_LENGTH;
            spills.setDataValidation(length);
            expect(await spills.getValidatorStatus()).toEqual([[VALID, INVALID, INVALID, VALID]]);
        } finally {
            univer.dispose();
        }
    });
});

describe('Test FRange', () => {
    let get: Injector['get'];
    let commandService: ICommandService;
    let univer: Univer;
    let univerAPI: FUniver;

    beforeEach(() => {
        const testBed = createFacadeTestBed();
        get = testBed.get;
        univer = testBed.univer;

        univerAPI = testBed.univerAPI;

        commandService = get(ICommandService);
        [
            AddSheetDataValidationCommand,
            ClearRangeDataValidationCommand,
            RemoveSheetDataValidationCommand,
            OtherFormulaMarkDirty,
            RemoveOtherFormulaMutation,
            SetOtherFormulaMutation,
            UpdateSheetDataValidationOptionsCommand,
            UpdateSheetDataValidationRangeCommand,
            UpdateSheetDataValidationSettingCommand,
        ].forEach((command) => commandService.registerCommand(command));
        commandService.registerCommand(SetFormulaCalculationStartMutation);
        commandService.registerCommand(SetFormulaCalculationNotificationMutation);
        commandService.registerCommand(SetFormulaCalculationResultMutation);

        vi.stubGlobal('requestIdleCallback', ((callback: IdleRequestCallback) => {
            callback({ didTimeout: false, timeRemaining: () => 16 } as IdleDeadline);
            return 1;
        }) as typeof requestIdleCallback);
    });

    afterEach(() => {
        univer.dispose();
        vi.unstubAllGlobals();
    });

    it('Range set data validation', async () => {
        const activeSheet = univerAPI.getActiveWorkbook()?.getActiveSheet();
        if (!activeSheet) {
            throw new Error('Active sheet not found');
        }
        const range = activeSheet.getRange(0, 0, 10, 10);
        const range2 = activeSheet.getRange(11, 11, 2, 2);
        await range.setDataValidation(univerAPI.newDataValidation().requireCheckbox().build());
        await range2?.setDataValidation(univerAPI.newDataValidation().requireNumberEqualTo(1).build());
        const range3 = activeSheet.getRange(0, 0, 100, 100);

        expect(range.getDataValidation()).toBeTruthy();
        expect(range.getDataValidation()?.rule.ranges).toEqual([{
            unitId: univerAPI.getActiveWorkbook()?.getId(),
            sheetId: activeSheet.getSheetId(),
            startRow: 0,
            endRow: 9,
            startColumn: 0,
            endColumn: 9,
        }]);
        expect(range.getDataValidation()?.getCriteriaType()).toEqual(DataValidationType.CHECKBOX);
        expect(range.getDataValidations().length).toEqual(1);
        expect(range3?.getDataValidations().length).toEqual(2);

        expect(activeSheet?.getDataValidations().length).toEqual(2);
    });

    it('qualifies list sources only when the target belongs to another workbook', () => {
        const otherSheet = univerAPI.getActiveWorkbook()!.getActiveSheet();
        const other = otherSheet.getRange('B2:B5');
        const workbook = univerAPI.createWorkbook({
            id: 'wb-demo',
            sheetOrder: ['orders', 'dict'],
            sheets: {
                orders: { id: 'orders', name: 'Orders', rowCount: 10, columnCount: 5, cellData: {} },
                dict: { id: 'dict', name: "Bob's List", rowCount: 10, columnCount: 5, cellData: {} },
            },
        }, { makeCurrent: false });
        const orders = workbook.getSheetByName('Orders')!;
        const source = workbook.getSheetByName("Bob's List")!.getRange('A2:A6');
        const rule = univerAPI.newDataValidation().requireValueInRange(source).copy().build();
        const target = orders.getRange('B2:B5');
        target.setDataValidation(rule);
        other.setDataValidation(rule);

        expect(target.getDataValidation()?.getCriteriaValues()).toEqual([undefined, "='Bob''s List'!A2:A6", undefined]);
        expect(other.getDataValidation()?.rule.formula1).toBe("='[wb-demo]Bob''s List'!A2:A6");
        expect(rule.rule.formula1).toBe("='Bob''s List'!A2:A6");

        const multiple = univerAPI.newDataValidation().requireValueInRange(orders.getRange('D2:D6'), true).build();
        orders.getRange('C2:C5').setDataValidation(multiple);
        const snapshot = workbook.save();
        const resource = snapshot.resources?.find((item) => item.name === DATA_VALIDATION_PLUGIN_NAME);
        expect(JSON.parse(resource!.data).orders).toEqual([
            expect.objectContaining({ type: DataValidationType.LIST, formula1: "='Bob''s List'!A2:A6" }),
            expect.objectContaining({ type: DataValidationType.LIST_MULTIPLE, formula1: '=Orders!D2:D6' }),
        ]);

        univerAPI.disposeUnit(workbook.getId());
        const reloaded = univerAPI.createWorkbook(snapshot, { makeCurrent: false }).getSheetByName('Orders')!;
        other.setDataValidation(null);
        other.setDataValidation(reloaded.getRange('B2').getDataValidation()!);
        expect(other.getDataValidation()?.rule.formula1).toBe("='[wb-demo]Bob''s List'!A2:A6");

        const copied = reloaded.getRange('C2').getDataValidation()!.copy().build();
        const otherTarget = otherSheet.getRange('C2:C5').setDataValidation(copied);
        expect(otherTarget.getDataValidation()?.rule.formula1).toBe("='[wb-demo]Orders'!D2:D6");
        expect(reloaded.getRange('C2').getDataValidation()?.rule.formula1).toBe('=Orders!D2:D6');
    });

    it.each([
        ["='Dict'!$A$2:$A$6", "='[wb-demo]Dict'!$A$2:$A$6"],
        ["='[third]Dict'!A2:A6", "='[third]Dict'!A2:A6"],
        ['=OFFSET(Dict!A2,0,0,5,1)', '=OFFSET(Dict!A2,0,0,5,1)'],
    ])('preserves the source of a stored list formula %s across workbooks', (formula1, expected) => {
        const target = univerAPI.getActiveWorkbook()!.getActiveSheet().getRange('B2');
        const source = univerAPI.createWorkbook({
            id: 'wb-demo',
            sheetOrder: ['dict'],
            sheets: { dict: { id: 'dict', name: 'Dict', rowCount: 10, columnCount: 5, cellData: {} } },
            resources: [{
                name: DATA_VALIDATION_PLUGIN_NAME,
                data: JSON.stringify({
                    dict: [{
                        uid: 'dropdown',
                        type: DataValidationType.LIST,
                        formula1,
                        ranges: [{ startRow: 1, endRow: 4, startColumn: 1, endColumn: 1 }],
                    }],
                }),
            }],
        });
        const applied = source.getSheetByName('Dict')!.getRange('B2').getDataValidation()!;
        target.setDataValidation(applied.copy().build());
        expect(target.getDataValidation()?.rule.formula1).toBe(expected);
    });

    it('manages an applied validation rule from a range facade', async () => {
        const activeSheet = univerAPI.getActiveWorkbook()!.getActiveSheet();
        const sourceRange = activeSheet.getRange(0, 0, 2, 1);
        const targetRange = activeSheet.getRange(3, 0, 2, 1);

        const rule = univerAPI.newDataValidation()
            .requireNumberBetween(1, 10)
            .setOptions({
                errorStyle: DataValidationErrorStyle.STOP,
                showErrorMessage: true,
                error: 'Use a number from 1 to 10',
            })
            .build();

        sourceRange.setDataValidation(rule);
        const appliedRule = sourceRange.getDataValidation()!;

        expect(appliedRule.getApplied()).toBe(true);
        expect(appliedRule.getAllowInvalid()).toBe(false);
        expect(appliedRule.getCriteriaType()).toBe(DataValidationType.DECIMAL);
        expect(appliedRule.getCriteriaValues()).toEqual([DataValidationOperator.BETWEEN, '1', '10']);
        expect(appliedRule.getHelpText()).toBe('Use a number from 1 to 10');
        expect(appliedRule.getUnitId()).toBe(univerAPI.getActiveWorkbook()!.getId());
        expect(appliedRule.getSheetId()).toBe(activeSheet.getSheetId());
        expect(appliedRule.getRanges().map((range) => range.getA1Notation())).toEqual(['A1:A2']);
        expect(appliedRule.copy().getCriteriaValues()).toEqual([DataValidationOperator.BETWEEN, '1', '10']);

        appliedRule
            .setCriteria(DataValidationType.DECIMAL, [DataValidationOperator.GREATER_THAN, '2', undefined as never], false)
            .setOptions({ error: 'Use a whole number greater than 2', showErrorMessage: false })
            .setRanges([targetRange]);

        const movedRule = targetRange.getDataValidation()!;
        expect(sourceRange.getDataValidation()).toBeUndefined();
        expect(movedRule.getCriteriaType()).toBe(DataValidationType.DECIMAL);
        expect(movedRule.getCriteriaValues()).toEqual([DataValidationOperator.GREATER_THAN, '2', undefined]);
        expect(movedRule.getHelpText()).toBe('Use a whole number greater than 2');
        expect(movedRule.getRanges().map((range) => range.getA1Notation())).toEqual(['A4:A5']);

        expect(await targetRange.getValidatorStatus()).toEqual([
            [DataValidationStatus.INVALID, DataValidationStatus.INVALID],
        ]);

        expect(movedRule.delete()).toBe(true);
        expect(targetRange.getDataValidation()).toBeUndefined();

        targetRange.setDataValidation(rule);
        expect(targetRange.getDataValidations()).toHaveLength(1);
        targetRange.setDataValidation(null);
        expect(targetRange.getDataValidations()).toEqual([]);
    });

    it.each([DataValidationType.LIST, DataValidationType.LIST_MULTIPLE])('validates every cell against the same %s source', async (type) => {
        const sheet = univerAPI.getActiveWorkbook()!.getActiveSheet();
        const target = { unitId: 'test', subUnitId: sheet.getSheetId() };
        commandService.registerCommand(SetRangeValuesMutation);
        commandService.syncExecuteCommand(SetRangeValuesMutation.id, {
            ...target,
            cellValue: {
                9: { 2: { v: 'Red' }, 3: { v: 'Red' } },
                10: { 2: { v: 'Red' }, 3: { v: 'Green' } },
                11: { 2: { v: 'Gold' }, 3: { v: 'Blue' } },
                12: { 3: { v: 'Gold' } },
            },
        });
        for (const formula1 of ['=D10:D12', '=$D$10:$D$12']) {
            const range = sheet.getRange('C10:C12');
            const rule = { uid: 'dropdown', type, formula1, ranges: [range.getRange()] };
            commandService.syncExecuteCommand(AddSheetDataValidationCommand.id, { ...target, rule });
            const id = get(DataValidationFormulaService).getRuleFormulaInfo(target.unitId, target.subUnitId, rule.uid)![0]!.id;
            await commandService.executeCommand(SetFormulaCalculationResultMutation.id, {
                unitOtherData: { [target.unitId]: { [target.subUnitId]: { [id]: { 0: { 0: [[{ v: 'Red' }], [{ v: 'Green' }], [{ v: 'Blue' }]] } } } } },
            });
            expect(await range.getValidatorStatus()).toEqual([[DataValidationStatus.VALID, DataValidationStatus.VALID, DataValidationStatus.INVALID]]);
            range.setDataValidation(null);
        }
    });

    it('resolves onCalculationResultApplied after data-validation custom formula results are emitted', async () => {
        const workbook = univerAPI.getActiveWorkbook()!;
        const activeSheet = workbook.getActiveSheet();
        const unitId = workbook.getId();
        const subUnitId = activeSheet.getSheetId();
        const range = activeSheet.getRange(0, 0, 1, 1);
        const formula = univerAPI.getFormula();

        const rule = univerAPI.newDataValidation()
            .requireFormulaSatisfied('=A1>0')
            .build();

        await range.setDataValidation(rule);

        const customFormulaService = get(DataValidationCustomFormulaService);
        const registeredFormula = customFormulaService.getRuleFormulaInfo(unitId, subUnitId, rule.rule.uid);
        expect(registeredFormula?.formula).toBe('=A1>0');

        await commandService.executeCommand(SetFormulaCalculationStartMutation.id, {}, { onlyLocal: true });
        const waitForResult = formula.onCalculationResultApplied();
        await commandService.executeCommand(SetFormulaCalculationNotificationMutation.id, {
            stageInfo: {
                stage: FormulaExecuteStageType.START_CALCULATION,
                completedFormulasCount: 0,
                completedArrayFormulasCount: 0,
                formulaCycleIndex: 0,
                totalArrayFormulasToCalculate: 0,
                totalFormulasToCalculate: 1,
            },
        });

        await commandService.executeCommand(SetFormulaCalculationResultMutation.id, {
            unitData: {},
            unitOtherData: {
                [unitId]: {
                    [subUnitId]: {
                        [registeredFormula!.formulaId]: {
                            0: {
                                0: [[{ v: true }]],
                            },
                        },
                    },
                },
            },
        });

        await expect(waitForResult).resolves.toBeUndefined();
    });
});

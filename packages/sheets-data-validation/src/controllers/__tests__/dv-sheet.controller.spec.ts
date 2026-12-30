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

import { CellValueType, DataValidationOperator, DataValidationStatus, DataValidationType } from '@univerjs/core';
import { MoveRangeCommand } from '@univerjs/sheets';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createHeadlessDvTestBed } from './create-headless-dv-test-bed';

let bed: ReturnType<typeof createHeadlessDvTestBed>;
beforeEach(() => {
    bed = createHeadlessDvTestBed();
});
afterEach(() => bed.univer.dispose());

it.each([true, false])('moves validation between sheets and restores both rules on undo (explicit source %s)', async (explicit) => {
    const { active, other, api, workbook, commandService } = bed;
    const from = active.getRange('A1');
    const to = other.getRange('C3');
    from.setValue('Yes').setDataValidation(api.newDataValidation().requireValueInList(['Yes', 'No']).build());
    to.setValue(5).setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
    const read = () => [from, to].map((cell) => [cell.getValue(), cell.getDataValidation()?.getCriteriaType()]);
    const before = read();
    expect(await commandService.executeCommand(MoveRangeCommand.id, {
        fromUnitId: workbook.getId(),
        fromSubUnitId: explicit ? active.getSheetId() : undefined,
        fromRange: from.getRange(),
        toUnitId: workbook.getId(),
        toSubUnitId: other.getSheetId(),
        toRange: to.getRange(),
    })).toBe(true);
    const after = [[null, undefined], ['Yes', DataValidationType.LIST]];
    expect(read()).toEqual(after);
    workbook.undo();
    expect(read()).toEqual(before);
    workbook.redo();
    expect(read()).toEqual(after);
});

it.each(['checkbox', 'bounds', 'options', 'ranges'])('replays a cross-sheet move separately from a later %s edit', async (edit) => {
    const { active, other, api, workbook, commandService } = bed;
    const from = active.getRange('A1:A3');
    from.setValues([[10], [15], [20]]);
    from.setDataValidation(api.newDataValidation().requireNumberBetween(10, 20).build());
    const target = other.getRange('C3:C5');
    expect(await commandService.executeCommand(MoveRangeCommand.id, {
        fromUnitId: workbook.getId(),
        fromSubUnitId: active.getSheetId(),
        fromRange: from.getRange(),
        toUnitId: workbook.getId(),
        toSubUnitId: other.getSheetId(),
        toRange: target.getRange(),
    })).toBe(true);
    workbook.setActiveSheet(other);
    const cell = other.getRange('C3');
    const read = async () => {
        const rule = cell.getDataValidation()!;
        return {
            type: rule.getCriteriaType(),
            criteria: rule.getCriteriaValues(),
            prompt: rule.rule.prompt,
            ranges: rule.rule.ranges,
            values: target.getValues(),
            status: await cell.getValidatorStatus(),
        };
    };
    const moved = await read();
    expect(moved).toMatchObject({
        type: DataValidationType.DECIMAL,
        criteria: [DataValidationOperator.BETWEEN, '10', '20'],
        values: [[10], [15], [20]],
        status: [[DataValidationStatus.VALID]],
    });
    const applied = cell.getDataValidation()!;
    switch (edit) {
        case 'checkbox':
            applied.setCriteria(DataValidationType.CHECKBOX, [DataValidationOperator.EQUAL, '1', '0']);
            break;
        case 'bounds':
            applied.setCriteria(DataValidationType.DECIMAL, [DataValidationOperator.BETWEEN, '30', '40']);
            break;
        case 'options':
            applied.setOptions({ prompt: 'Enter a number' });
            break;
        case 'ranges':
            applied.setRanges([other.getRange('C3:C4')]);
            break;
    }
    const changed = await read();
    expect(changed).not.toEqual(moved);
    workbook.undo();
    workbook.undo();
    expect(cell.getDataValidation()).toBeFalsy();
    expect(active.getRange('A1').getDataValidation()?.getCriteriaType()).toBe(DataValidationType.DECIMAL);
    workbook.redo();
    expect(await read()).toEqual(moved);
    workbook.redo();
    expect(await read()).toEqual(changed);
});

it('splits and rebases several formula rules during a partial cross-sheet move', async () => {
    const { active, other, api, workbook, commandService, unitId } = bed;
    const from = active.getRange('A2:C3');
    const to = other.getRange('C4:E5');
    const date = { v: '2023-03-16', t: CellValueType.STRING };
    from.setValues([[{ v: 1 }, { v: 2 }, date], [{ v: 1 }, { v: 2 }, date]]);
    active.getRange('A1:A4').setDataValidation(api.newDataValidation().requireFormulaSatisfied('=D1>0').build());
    const between = DataValidationOperator.BETWEEN;
    active.getRange('B1:B4').setDataValidation(
        api.newDataValidation().build().setCriteria(DataValidationType.DECIMAL, [between, '=E1', '=F1'])
    );
    active.getRange('C1:C4').setDataValidation(
        api.newDataValidation().build().setCriteria(DataValidationType.DATE, [between, '=G1', '=H1'])
    );
    other.getRange('C3:C6').setDataValidation(api.newDataValidation().requireFormulaSatisfied('=H3>0').build());
    other.getRange('F4:J5').setValues([[1, 1, 3, 45000, 45002], [-1, 3, 4, 45003, 45005]]);

    const read = () => [active, other].map((sheet) => sheet.getDataValidations().map(({ rule }) => ({
        type: rule.type,
        ranges: rule.ranges,
        formula1: rule.formula1,
        formula2: rule.formula2,
    })));
    const before = read();
    expect(await commandService.executeCommand(MoveRangeCommand.id, {
        fromUnitId: unitId,
        toUnitId: unitId,
        fromSubUnitId: active.getSheetId(),
        toSubUnitId: other.getSheetId(),
        fromRange: from.getRange(),
        toRange: to.getRange(),
    })).toBe(true);

    const after = read();
    expect(from.getDataValidations()).toHaveLength(0);
    for (const column of ['A', 'B', 'C']) {
        expect(active.getRange(`${column}1`).getDataValidation()!.rule.uid)
            .toBe(active.getRange(`${column}4`).getDataValidation()!.rule.uid);
    }
    expect(other.getRange('C3').getDataValidation()!.rule.uid).toBe(other.getRange('C6').getDataValidation()!.rule.uid);
    expect(other.getRange('C4').getDataValidation()!.rule.formula1).toBe('=F4>0');
    expect(other.getRange('D4').getDataValidation()!.getCriteriaValues()).toEqual([between, '=G4', '=H4']);
    expect(other.getRange('E4').getDataValidation()!.getCriteriaValues()).toEqual([between, '=I4', '=J4']);
    const checkResults = async () => {
        await api.getFormula().onCalculationResultApplied(5000);
        const { VALID, INVALID } = DataValidationStatus;
        expect(await to.getValidatorStatus()).toEqual([[VALID, INVALID], [VALID, INVALID], [VALID, INVALID]]);
    };
    await checkResults();
    workbook.undo();
    expect(read()).toEqual(before);
    workbook.redo();
    expect(read()).toEqual(after);
    await checkResults();
});

it.each([
    ['=$B$1>0', '=$D$3>0'],
    ['=Active!$B$1>0', '=$D$3>0'],
    ['=$B1>0', '=$D3>0'],
    ['=B$1>0', '=D$3>0'],
    ['=Active!B1+$B$1>0', '=D3+$D$3>0'],
    ['=SUM($A1:B$1)>0', '=SUM($C3:D$3)>0'],
    ['=$B$1>$E$1', '=$D$3>Active!$E$1'],
    ['=$B$1>$E1', '=$D$3>Active!$E1'],
    ['=$B$1>E$1', '=$D$3>Active!E$1'],
    ['=$B$1>Active!$E$1', '=$D$3>Active!$E$1'],
    ['=$B$1>SUM($E1:F$1)', '=$D$3>SUM(Active!$E1:F$1)'],
])('tracks cells cut across sheets while preserving locks in %s', async (formula, expected) => {
    const { active, other, api, workbook, commandService, unitId } = bed;
    const from = active.getRange('A1:B1');
    from.setValues([[1, 5]]);
    active.getRange('E1').setValue(1);
    other.getRange('B1').setValue(-1);
    for (const address of ['E1', 'E3', 'G1']) {
        other.getRange(address).setValue(10);
    }
    active.getRange('A1').setDataValidation(api.newDataValidation().requireFormulaSatisfied(formula).build());
    expect(await commandService.executeCommand(MoveRangeCommand.id, {
        fromUnitId: unitId,
        fromSubUnitId: active.getSheetId(),
        toSubUnitId: other.getSheetId(),
        fromRange: from.getRange(),
        toRange: other.getRange('C3:D3').getRange(),
    })).toBe(true);
    const check = async () => {
        const cell = other.getRange('C3');
        expect(cell.getDataValidation()?.rule.formula1).toBe(expected);
        await api.getFormula().onCalculationResultApplied(5000);
        expect(await cell.getValidatorStatus()).toEqual([[DataValidationStatus.VALID]]);
    };
    await check();
    workbook.undo();
    expect(active.getRange('A1').getDataValidation()?.rule.formula1).toBe(formula);
    workbook.redo();
    await check();
});

it.each([
    ['A:B', 'C:D', 'B1', 'C1', '=SUM($B:$B)>0', '=SUM($D:$D)>0', '=SUM(Other!$D:$D)>0'],
    ['1:2', '3:4', 'A2', 'A3', '=SUM($2:$2)>0', '=SUM($4:$4)>0', '=SUM(Other!$4:$4)>0'],
    ['A:B', 'C:D', 'B1', 'C1', '=SUM(Active!$B:$B)>0', '=SUM($D:$D)>0', '=SUM(Other!$D:$D)>0'],
    ['A1:B1', 'C3:D3', 'B1', 'C3', '=SUM($B:$B)>0', '=SUM(Active!$B:$B)>0', '=SUM($B:$B)>0'],
])('tracks whole-axis references for a cut from %s to %s (%s, %s, %s)', async (from, to, ref, dest, formula, expected, retained) => {
    const { active, other, api, commandService, unitId, workbook } = bed;
    active.getRange('A1').setValue(1).setDataValidation(api.newDataValidation().requireFormulaSatisfied(formula).build());
    const outside = active.getRange('G7');
    outside.setValue(1).setDataValidation(api.newDataValidation().requireFormulaSatisfied(formula).build());
    active.getRange(ref).setValue(5);
    active.getRange('B2').setValue(1);
    other.getRange(ref).setValue(-5);
    expect(await commandService.executeCommand(MoveRangeCommand.id, {
        fromUnitId: unitId,
        fromSubUnitId: active.getSheetId(),
        toSubUnitId: other.getSheetId(),
        fromRange: active.getRange(from).getRange(),
        toRange: other.getRange(to).getRange(),
    })).toBe(true);
    const check = async () => {
        const cell = other.getRange(dest);
        expect(cell.getDataValidation()?.rule.formula1).toBe(expected);
        expect(outside.getDataValidation()?.rule.formula1).toBe(retained);
        await api.getFormula().onCalculationResultApplied(5000);
        expect(await cell.getValidatorStatus()).toEqual([[DataValidationStatus.VALID]]);
        expect(await outside.getValidatorStatus()).toEqual([[DataValidationStatus.VALID]]);
    };
    await check();
    workbook.undo();
    expect(active.getRange('A1').getDataValidation()?.rule.formula1).toBe(formula);
    expect(outside.getDataValidation()?.rule.formula1).toBe(formula);
    workbook.redo();
    await check();
});

it('splits mixed references only where the source cell leaves the cut', async () => {
    const { active, other, api, commandService, unitId } = bed;
    active.getRange('A1:A3').setDataValidation(api.newDataValidation().requireFormulaSatisfied('=$B2>0').build());
    expect(await commandService.executeCommand(MoveRangeCommand.id, {
        fromUnitId: unitId,
        fromSubUnitId: active.getSheetId(),
        toSubUnitId: other.getSheetId(),
        fromRange: active.getRange('A1:B2').getRange(),
        toRange: other.getRange('C3:D4').getRange(),
    })).toBe(true);
    expect(other.getRange('C3').getDataValidation()?.rule.formula1).toBe('=$D4>0');
    expect(other.getRange('C4').getDataValidation()?.rule.formula1).toBe('=Active!$B3>0');
    expect(active.getRange('A3').getDataValidation()?.rule.formula1).toBe('=$B4>0');
});

it('keeps outside thresholds linked through a sheet rename and reload after a partial cut', async () => {
    const { active, other, api, commandService, unitId, workbook } = bed;
    active.setName('Source Data');
    active.getRange('A2:B3').setValues([[5, 1], [6, 2]]);
    active.getRange('E2:E3').setValues([[8], [4]]);
    other.getRange('E4:E5').setValues([[0], [10]]);
    active.getRange('A1:A4').setDataValidation(api.newDataValidation().build().setCriteria(
        DataValidationType.DECIMAL,
        [DataValidationOperator.BETWEEN, '=$B1', '=$E1']
    ));
    expect(await commandService.executeCommand(MoveRangeCommand.id, {
        fromUnitId: unitId,
        fromSubUnitId: active.getSheetId(),
        toSubUnitId: other.getSheetId(),
        fromRange: active.getRange('A2:B3').getRange(),
        toRange: other.getRange('C4:D5').getRange(),
    })).toBe(true);
    const cell = other.getRange('C4');
    expect(cell.getDataValidation()?.getCriteriaValues()).toEqual([DataValidationOperator.BETWEEN, '=$D4', "='Source Data'!$E2"]);
    active.setName('Thresholds');
    expect(cell.getDataValidation()?.rule.formula2).toBe('=Thresholds!$E2');
    const targetId = other.getSheetId();
    const snapshot = workbook.save();
    api.disposeUnit(unitId);
    const restored = api.createWorkbook(snapshot);
    const range = restored.getSheetBySheetId(targetId)!.getRange('C4:C5');
    await api.getFormula().onCalculationResultApplied(5000);
    expect(await range.getValidatorStatus()).toEqual([[DataValidationStatus.VALID, DataValidationStatus.INVALID]]);
    restored.getSheetByName('Thresholds')!.getRange('E2:E3').setValues([[2], [10]]);
    await api.getFormula().onCalculationResultApplied(5000);
    expect(await range.getValidatorStatus()).toEqual([[DataValidationStatus.INVALID, DataValidationStatus.VALID]]);
});

it('moves only the qualified references inside the cut and keeps both validation results through redo', async () => {
    const { active, other, api, workbook, commandService, unitId } = bed;
    active.getRange('A1:B1').setValues([[1, 1]]);
    active.getRange('D1').setValue(1);
    active.getRange('D3').setValue(-1);
    active.getRange('F3').setValue(-1);
    const outside = "='Active'!D1>0";
    const inside = "='Active'!B1>0";
    active.getRange('A1').setDataValidation(api.newDataValidation().requireFormulaSatisfied(outside).build());
    active.getRange('B1').setDataValidation(api.newDataValidation().requireFormulaSatisfied(inside).build());
    const from = active.getRange('A1:B1');
    const to = other.getRange('C3:D3');
    expect(await commandService.executeCommand(MoveRangeCommand.id, {
        fromUnitId: unitId,
        fromSubUnitId: active.getSheetId(),
        toSubUnitId: other.getSheetId(),
        fromRange: from.getRange(),
        toRange: to.getRange(),
    })).toBe(true);
    const check = async () => {
        expect(other.getRange('C3').getDataValidation()?.rule.formula1).toBe(outside);
        expect(other.getRange('D3').getDataValidation()?.rule.formula1).toBe('=D3>0');
        await api.getFormula().onCalculationResultApplied(5000);
        expect(await to.getValidatorStatus()).toEqual([[DataValidationStatus.VALID], [DataValidationStatus.VALID]]);
    };
    await check();
    workbook.undo();
    expect(active.getRange('A1').getDataValidation()?.rule.formula1).toBe(outside);
    expect(active.getRange('B1').getDataValidation()?.rule.formula1).toBe(inside);
    expect(to.getDataValidations()).toHaveLength(0);
    workbook.redo();
    await check();
});

it('splits a partially moved rule where only some cells follow a qualified reference', async () => {
    const { active, other, api, commandService, unitId } = bed;
    const between = DataValidationOperator.BETWEEN;
    active.getRange('A1:A4').setDataValidation(api.newDataValidation().build().setCriteria(
        DataValidationType.DECIMAL,
        [between, '=Active!B2+D1', '=Active!$B$2+Other!$F1']
    ));
    expect(await commandService.executeCommand(MoveRangeCommand.id, {
        fromUnitId: unitId,
        fromSubUnitId: active.getSheetId(),
        toSubUnitId: other.getSheetId(),
        fromRange: active.getRange('A2:B3').getRange(),
        toRange: other.getRange('C4:D5').getRange(),
    })).toBe(true);
    expect(other.getRange('C4').getDataValidation()?.getCriteriaValues()).toEqual([between, '=D5+F4', '=$D$4+Other!$F2']);
    expect(other.getRange('C5').getDataValidation()?.getCriteriaValues()).toEqual([between, '=Active!B4+F5', '=$D$4+Other!$F3']);
});

it.each([true, false])('keeps one dropdown source when cutting its cells (absolute: %s)', async (absolute) => {
    const { active, other, api, commandService, unitId } = bed;
    const inside = active.getRange('B1:B2');
    const outside = active.getRange('F1:F2');
    inside.setValues([[1], [2]]);
    outside.setValues([[3], [4]]);
    const dropdown = api.newDataValidation().requireValueInRange(inside).build();
    if (absolute) {
        dropdown.setCriteria(DataValidationType.LIST, [DataValidationOperator.EQUAL, '=$B$1:$B$2', '']);
    }
    active.getRange('A1:A2').setDataValidation(dropdown);
    active.getRange('C1:C2').setDataValidation(api.newDataValidation().requireValueInRange(outside).build());
    expect(await commandService.executeCommand(MoveRangeCommand.id, {
        fromUnitId: unitId,
        fromSubUnitId: active.getSheetId(),
        toSubUnitId: other.getSheetId(),
        fromRange: active.getRange('A1:C2').getRange(),
        toRange: other.getRange('C3:E4').getRange(),
    })).toBe(true);
    expect(other.getRange('C4').getDataValidation()?.rule.formula1).toBe(absolute ? '=$D$3:$D$4' : '=D3:D4');
    expect(other.getRange('E4').getDataValidation()?.rule.formula1).toBe('=Active!F1:F2');
});

it('moves the shared dropdown source by the cut offset when the rule starts above the cut', async () => {
    const { active, other, api, commandService, unitId, workbook } = bed;
    active.getRange('A2:B3').setValues([[10, 10], [20, 20]]);
    const dropdown = api.newDataValidation().requireValueInRange(active.getRange('B2:B3')).build();
    dropdown.setCriteria(DataValidationType.LIST, [DataValidationOperator.EQUAL, '=B2:B3', '']);
    active.getRange('A1:A4').setDataValidation(dropdown);
    expect(await commandService.executeCommand(MoveRangeCommand.id, {
        fromUnitId: unitId,
        fromSubUnitId: active.getSheetId(),
        toSubUnitId: other.getSheetId(),
        fromRange: active.getRange('A2:B3').getRange(),
        toRange: other.getRange('C5:D6').getRange(),
    })).toBe(true);
    const check = async () => {
        expect(active.getRange('A1').getDataValidation()?.rule.formula1).toBe('=Other!D5:D6');
        expect(other.getRange('C5').getDataValidation()?.rule.formula1).toBe('=D5:D6');
        await api.getFormula().onCalculationResultApplied(5000);
        expect(await other.getRange('C5:C6').getValidatorStatus()).toEqual([[DataValidationStatus.VALID, DataValidationStatus.VALID]]);
    };
    await check();
    workbook.undo();
    expect(active.getRange('A2').getDataValidation()?.rule.formula1).toBe('=B2:B3');
    workbook.redo();
    await check();
});

it('rewrites dropdown and custom references on rename through undo, redo and reloading', async () => {
    const { active, other, api, workbook } = bed;
    const source = other.getRange('D1:D2');
    source.setValues([[1], [2]]);
    const dropdown = active.getRange('A1');
    const custom = active.getRange('B1');
    dropdown.setValue(1).setDataValidation(api.newDataValidation().requireValueInRange(source).build());
    custom.setValue(1).setDataValidation(api.newDataValidation().requireFormulaSatisfied('=Other!D1>0').build());
    const read = () => [dropdown, custom].map((cell) => cell.getDataValidation()?.rule.formula1);
    const before = read();
    other.setName('New Name');
    const after = ["='New Name'!D1:D2", "='New Name'!D1>0"];
    expect(read()).toEqual(after);
    workbook.undo();
    expect(read()).toEqual(before);
    workbook.redo();
    expect(read()).toEqual(after);
    await api.getFormula().onCalculationResultApplied(5000);
    const id = active.getSheetId();
    const saved = workbook.save();
    api.disposeUnit(workbook.getId());
    const restored = api.createWorkbook(saved).getSheetBySheetId(id)!;
    await api.getFormula().onCalculationResultApplied(5000);
    for (const address of ['A1', 'B1']) {
        expect(await restored.getRange(address).getValidatorStatus()).toEqual([[DataValidationStatus.VALID]]);
    }
});

it('invalidates references to a deleted sheet and restores its own rules and dependent rules together', () => {
    const { active, other, api, workbook } = bed;
    const id = other.getSheetId();
    const a = active.getRange('A1');
    const source = other.getRange('C1');
    source.setDataValidation(api.newDataValidation().requireNumberGreaterThan(0).build());
    a.setDataValidation(api.newDataValidation().requireFormulaSatisfied('=Other!C1>0').build());
    expect(workbook.deleteSheet(other)).toBe(true);
    expect(a.getDataValidation()?.rule.formula1).toBe('=#REF!>0');
    workbook.undo();
    expect(workbook.getSheetBySheetId(id)?.getRange('C1').getDataValidation()?.getCriteriaType()).toBe(DataValidationType.DECIMAL);
    expect(a.getDataValidation()?.rule.formula1).toBe('=Other!C1>0');
    workbook.redo();
    expect(a.getDataValidation()?.rule.formula1).toBe('=#REF!>0');
});

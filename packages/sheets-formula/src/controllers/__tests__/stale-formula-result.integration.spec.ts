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

import type { Injector, IWorkbookData, Univer } from '@univerjs/core';
import {
    ICommandService,
    isNodeEnv,
    LifecycleService,
    LifecycleStages,
    LocaleService,
    LocaleType,
} from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import { IFormulaDependencyGenerator } from '@univerjs/engine-formula';
import { SetRangeValuesMutation } from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UniverSheetsFormulaPlugin } from '../../plugin';
import { createFormulaTestBed } from '../../services/__tests__/util';
import '@univerjs/engine-formula/facade';
import '@univerjs/sheets/facade';
import '../../facade';

const UNIT_ID = 'issue-8186';
const SHEET_ID = 'sheet-1';

interface IFormulaTreeLike {
    row: number;
    column: number;
    subUnitId: string;
}

function createWorkbookData(cellData: NonNullable<IWorkbookData['sheets'][string]['cellData']>): IWorkbookData {
    return {
        id: UNIT_ID,
        name: 'issue-8186',
        appVersion: 'test',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: [SHEET_ID],
        sheets: {
            [SHEET_ID]: {
                id: SHEET_ID,
                name: 'Sheet1',
                rowCount: 40,
                columnCount: 20,
                cellData,
            },
        },
    };
}

function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
    return Promise.race([
        promise,
        new Promise<T>((_, reject) => setTimeout(() => reject(new Error(message)), 5_000)),
    ]);
}

function settle(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 100));
}

/**
 * Pauses the next calculation once its dependency tree contains the target cell.
 * This reproduces the window between tree generation and result application.
 */
function createCalculationGate(injector: Injector, row: number, column: number) {
    const generator = injector.get(IFormulaDependencyGenerator) as unknown as {
        generatePro: (...args: unknown[]) => Promise<{ dependencyTree: Map<number, IFormulaTreeLike> }>;
    };
    const originalGeneratePro = generator.generatePro.bind(generator);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
        release = resolve;
    });
    let paused!: () => void;
    const pausedPromise = new Promise<void>((resolve) => {
        paused = resolve;
    });
    let armed = true;

    vi.spyOn(generator, 'generatePro').mockImplementation(async (...args: unknown[]) => {
        const result = await originalGeneratePro(...args);
        if (
            armed &&
            [...result.dependencyTree.values()].some(
                (tree) => tree.row === row && tree.column === column && tree.subUnitId === SHEET_ID
            )
        ) {
            armed = false;
            paused();
            await gate;
        }
        return result;
    });

    return { paused: pausedPromise, release };
}

function clearFormula(commandService: ICommandService, row: number, column: number): void {
    const result = commandService.syncExecuteCommand(SetRangeValuesMutation.id, {
        unitId: UNIT_ID,
        subUnitId: SHEET_ID,
        cellValue: { [row]: { [column]: null } },
    });
    expect(result).toBe(true);
}

describe('stale formula results (issue #8186)', () => {
    let univer: Univer;

    beforeEach(() => {
        vi.mocked(isNodeEnv).mockReturnValue(false);
        const testBed = createFormulaTestBed();
        univer = testBed.univer;
        const locale = testBed.get(LocaleService);
        locale.load({ [LocaleType.EN_US]: {} });
        locale.setLocale(LocaleType.EN_US);
    });

    afterEach(() => {
        univer?.dispose();
        vi.restoreAllMocks();
    });

    function setup(cellData: NonNullable<IWorkbookData['sheets'][string]['cellData']>) {
        const injector = univer.__getInjector();
        univer.registerPlugin(UniverSheetsFormulaPlugin);
        const api = FUniver.newAPI(univer);
        const sheet = api.createWorkbook(createWorkbookData(cellData)).getActiveSheet();
        injector.get(LifecycleService).stage = LifecycleStages.Rendered;
        const initial = api.getFormula().onCalculationResultApplied(10_000);
        return { injector, api, sheet, commandService: injector.get(ICommandService), initial };
    }

    it('drops a single-cell reference result after its formula is cleared', async () => {
        const { injector, api, sheet, commandService, initial } = setup({
            3: { 1: { v: 50 }, 2: { f: '=$B$4' } },
        });
        await initial;
        expect(sheet.getRange('C4').getValue()).toBe(50);

        const gate = createCalculationGate(injector, 3, 2);
        sheet.getRange('B4').setValue(60);
        await withTimeout(gate.paused, 'calculation did not pause');
        clearFormula(commandService, 3, 2);
        gate.release();
        await api.getFormula().onCalculationResultApplied(10_000);
        await settle();

        expect(sheet.getRange('C4').getValue()).toBeNull();
    });

    it('drops a spilled array result after its anchor formula is cleared', async () => {
        const { injector, api, sheet, commandService, initial } = setup({
            4: { 1: { v: 0.25 } },
            5: { 1: { v: 50 } },
            6: { 2: { f: '=B5:B6' } },
        });
        await initial;
        expect(sheet.getRange('C7:C8').getValues()).toEqual([[0.25], [50]]);

        const gate = createCalculationGate(injector, 6, 2);
        sheet.getRange('B5').setValue(1);
        await withTimeout(gate.paused, 'calculation did not pause');
        clearFormula(commandService, 6, 2);
        gate.release();
        await api.getFormula().onCalculationResultApplied(10_000);
        await settle();

        expect(sheet.getRange('C7:C8').getValues()).toEqual([[null], [null]]);
    });

    it('drops a blocked spill error after its anchor formula is cleared', async () => {
        const { injector, api, sheet, commandService, initial } = setup({
            4: { 1: { v: 0.25 } },
            5: { 1: { v: 50 } },
            6: { 2: { f: '=B5:B6' } },
            7: { 2: { v: 99 } },
        });
        await initial;
        expect(sheet.getRange('C7').getValue()).toBe('#SPILL!');
        expect(sheet.getRange('C8').getValue()).toBe(99);

        const gate = createCalculationGate(injector, 6, 2);
        sheet.getRange('B5').setValue(1);
        await withTimeout(gate.paused, 'calculation did not pause');
        clearFormula(commandService, 6, 2);
        gate.release();
        await api.getFormula().onCalculationResultApplied(10_000);
        await settle();

        expect(sheet.getRange('C7').getValue()).toBeNull();
        expect(sheet.getRange('C8').getValue()).toBe(99);
    });

    it('applies earlier writes without waiting for a later independent formula', async () => {
        const { api, sheet, initial } = setup({
            3: { 1: { v: 1 }, 2: { f: '=B4*2' } },
            4: { 1: { v: 2 }, 2: { f: '=B5*3' } },
        });
        await initial;
        const formula = api.getFormula();
        sheet.getRange('B4').setValue(10);
        const first = formula.onCalculationResultApplied(5_000);
        sheet.getRange('B5').setValue(20);
        const second = formula.onCalculationResultApplied(10_000);
        await first;
        expect(sheet.getRange('C4:C5').getValues()).toEqual([[20], [6]]);
        await second;
        expect(sheet.getRange('C5').getValue()).toBe(60);
    });

    it('still applies a reference result when its formula is unchanged', async () => {
        const { api, sheet, initial } = setup({
            3: { 1: { v: 50 }, 2: { f: '=$B$4' } },
        });
        await initial;

        sheet.getRange('B4').setValue(70);
        await api.getFormula().onCalculationResultApplied(10_000);

        expect(sheet.getRange('C4').getValue()).toBe(70);
    });

    it('still applies a spilled array result when its formula is unchanged', async () => {
        const { api, sheet, initial } = setup({
            4: { 1: { v: 0.25 } },
            5: { 1: { v: 50 } },
            6: { 2: { f: '=B5:B6' } },
        });
        await initial;

        sheet.getRange('B5').setValue(1);
        await api.getFormula().onCalculationResultApplied(10_000);

        expect(sheet.getRange('C7:C8').getValues()).toEqual([[1], [50]]);
    });
});

vi.mock('@univerjs/core', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@univerjs/core')>();

    return {
        ...actual,
        isNodeEnv: vi.fn(actual.isNodeEnv),
    };
});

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

import type { IWorkbookData, Workbook } from '@univerjs/core';
import type { ReactNode } from 'react';
import {
    ICommandService,
    IUniverInstanceService,
    LocaleType,
    SheetTypes,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { IDefinedNamesService, UniverFormulaEnginePlugin } from '@univerjs/engine-formula';
import {
    InsertDefinedNameCommand,
    SCOPE_WORKBOOK_VALUE_DEFINED_NAME,
    SheetPermissionCheckController,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import { ILayoutService, RediContext } from '@univerjs/ui';
import { act, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import sheetsUiEnUS from '../../../locale/en-US';
import { DefinedName } from '../DefinedName';
import { DefinedNameContainer } from '../DefinedNameContainer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const UNIT_ID = 'name-box-unit';
const SHEET_ID = 'sheet1';
const disposals: Array<() => void> = [];

function createTestBed(withWorkbook = true) {
    const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: sheetsUiEnUS } });
    const injector = univer.__getInjector();
    univer.registerPlugin(UniverFormulaEnginePlugin, { notExecuteFormula: true });
    injector.add([SheetsSelectionsService]);
    injector.add([ILayoutService, { useValue: { focus: vi.fn() } as never }]);
    injector.add([SheetPermissionCheckController, { useValue: { permissionCheckWithoutRange: vi.fn(() => false) } as never }]);

    const instanceService = injector.get(IUniverInstanceService);
    const definedNames = injector.get(IDefinedNamesService);
    const selections = injector.get(SheetsSelectionsService);
    const commandService = injector.get(ICommandService);
    const executeCommand = vi.spyOn(commandService, 'executeCommand');
    const syncExecuteCommand = vi.spyOn(commandService, 'syncExecuteCommand');

    function createWorkbook(id = UNIT_ID) {
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id,
            appVersion: '3.0.0-alpha',
            locale: LocaleType.EN_US,
            name: id,
            sheetOrder: [SHEET_ID, 'sheet2', 'chart'],
            styles: {},
            sheets: {
                [SHEET_ID]: { id: SHEET_ID, name: 'Sheet1', cellData: {} },
                sheet2: { id: 'sheet2', name: 'Sheet2', cellData: {} },
                chart: { id: 'chart', name: 'Chart', type: SheetTypes.CHART, cellData: {} },
            },
        });
        instanceService.focusUnit(id);
        return workbook;
    }

    const workbook = withWorkbook ? createWorkbook() : undefined;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    let mounted = true;

    function render(children: ReactNode = <DefinedName disable={false} />) {
        act(() => root.render(<RediContext.Provider value={{ injector }}>{children}</RediContext.Provider>));
    }

    function setRange(row = 11, column = 2, unitId = UNIT_ID, sheetId = SHEET_ID) {
        const range = { startRow: row, endRow: row, startColumn: column, endColumn: column };
        selections.setSelections(unitId, sheetId, [{ range, primary: null, style: null }]);
        definedNames.setCurrentRange({ unitId, sheetId, range });
    }

    function input() {
        return container.querySelector<HTMLInputElement>('[data-u-comp="defined-name"] input')!;
    }

    function unmount() {
        if (mounted) {
            act(() => root.unmount());
            mounted = false;
        }
    }

    disposals.push(() => {
        unmount();
        container.remove();
        univer.dispose();
    });

    return { univer, injector, workbook, createWorkbook, instanceService, definedNames, setRange, render, input, container, unmount, executeCommand, syncExecuteCommand };
}

function MountBoundary({ onMounted, children }: { onMounted: () => void; children: ReactNode }) {
    useLayoutEffect(onMounted, [onMounted]);
    return children;
}

function typeValue(input: HTMLInputElement, value: string) {
    act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

function pressEnter(input: HTMLInputElement) {
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
}

function prepareDropdown() {
    vi.useFakeTimers();
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(180);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(300);
}

function dropdownRows() {
    return Array.from(document.querySelectorAll<HTMLElement>('[data-u-comp="defined-name-overlay-row"]'));
}

function dropdownValues() {
    return dropdownRows().map((row) => [
        row.querySelector('[data-u-comp="defined-name-overlay-name"]')?.textContent,
        row.querySelector('[data-u-comp="defined-name-overlay-reference"]')?.textContent,
    ]);
}

async function search(input: HTMLInputElement, query: string) {
    act(() => input.focus());
    typeValue(input, query);
    await act(async () => {
        await vi.advanceTimersByTimeAsync(150);
    });
}

afterEach(() => {
    disposals.splice(0).reverse().forEach((dispose) => dispose());
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('DefinedName initial UI state', () => {
    it('shows a pre-mount range in the first committed UI without issuing commands', () => {
        const bed = createTestBed();
        bed.setRange();
        let initialValue: string | undefined;
        bed.render(
            <MountBoundary onMounted={() => { initialValue = bed.input().value; }}>
                <DefinedName disable={false} />
            </MountBoundary>
        );

        expect(initialValue).toBe('C12');
        expect(bed.input().value).toBe('C12');
        expect(bed.executeCommand).not.toHaveBeenCalled();
        expect(bed.syncExecuteCommand).not.toHaveBeenCalled();
    });

    it('resolves a pre-mount named range using the current selections', () => {
        const bed = createTestBed();
        bed.definedNames.registerDefinedName(UNIT_ID, { id: 'sales', name: 'Sales', formulaOrRefString: 'Sheet1!$C$12' });
        bed.setRange();
        bed.render();
        expect(bed.input().value).toBe('Sales');
    });

    it('only displays visible names for a selection and refreshes when visibility changes', () => {
        const bed = createTestBed();
        const sales = { id: 'sales', name: 'Sales', formulaOrRefString: 'Sheet1!$C$12' };
        bed.definedNames.registerDefinedName(UNIT_ID, { ...sales, id: 'internal', name: 'Internal', hidden: true });
        bed.setRange();
        bed.render();
        expect(bed.input().value).toBe('C12');

        act(() => bed.definedNames.registerDefinedName(UNIT_ID, { ...sales, hidden: false }));
        expect(bed.input().value).toBe('Sales');
        act(() => bed.definedNames.registerDefinedName(UNIT_ID, { ...sales, hidden: true }));
        expect(bed.input().value).toBe('C12');

        const focus = vi.spyOn(bed.definedNames, 'focusRange');
        typeValue(bed.input(), 'Sales');
        act(() => bed.input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
        expect(bed.input().value).toBe('C12');
        expect(focus).not.toHaveBeenCalled();
        expect(bed.syncExecuteCommand).not.toHaveBeenCalled();
    });

    describe('entering an unqualified name on Sheet2', () => {
        const other = { id: 'other', name: 'Total', localSheetId: SHEET_ID, formulaOrRefString: 'Sheet1!$A$1' };
        const local = { id: 'local', name: 'TOTAL', localSheetId: 'sheet2', formulaOrRefString: 'Sheet2!$B$2' };
        const workbookName = {
            id: 'global',
            name: 'Total',
            localSheetId: SCOPE_WORKBOOK_VALUE_DEFINED_NAME,
            formulaOrRefString: 'Sheet1!$C$3',
        };

        it.each(['Total', 'total', 'TOTAL'])('resolves a retyped %s to the local name but leaves an untouched selection alone', (input) => {
            const bed = createTestBed();
            bed.workbook!.setActiveSheet(bed.workbook!.getSheetBySheetId(local.localSheetId)!);
            bed.definedNames.registerDefinedName(UNIT_ID, { ...workbookName, formulaOrRefString: 'Sheet2!$C$3' });
            bed.definedNames.registerDefinedName(UNIT_ID, local);
            bed.setRange(2, 2, UNIT_ID, local.localSheetId);
            bed.render();
            const focus = vi.fn();
            const subscription = bed.definedNames.focusRange$.subscribe(focus);

            expect(bed.input().value).toBe(workbookName.name);
            pressEnter(bed.input());
            expect(focus).not.toHaveBeenCalled();

            typeValue(bed.input(), '');
            typeValue(bed.input(), input);
            pressEnter(bed.input());
            subscription.unsubscribe();
            expect(focus).toHaveBeenCalledWith(expect.objectContaining(local));
        });

        it.each([
            { scenario: 'another sheet registered first', entries: [other, local], expected: local },
            { scenario: 'current sheet registered first', entries: [local, other], expected: local },
            { scenario: 'visible workbook name', entries: [workbookName, local], expected: local },
            { scenario: 'hidden workbook name', entries: [{ ...workbookName, hidden: true }, other, local], expected: local },
            { scenario: 'hidden local name', entries: [other, { ...local, hidden: true }, workbookName], expected: workbookName },
            { scenario: 'only another sheet matches', entries: [other], expected: null },
            { scenario: 'only another sheet is visible', entries: [{ ...local, hidden: true }, other], expected: null },
        ])('$scenario', async ({ entries, expected }) => {
            prepareDropdown();
            const bed = createTestBed();
            bed.workbook!.setActiveSheet(bed.workbook!.getSheetBySheetId(local.localSheetId)!);
            for (const item of entries) {
                bed.definedNames.registerDefinedName(UNIT_ID, item);
            }
            bed.setRange(11, 2, UNIT_ID, local.localSheetId);
            bed.render();
            const focus = vi.fn();
            const subscription = bed.definedNames.focusRange$.subscribe(focus);
            await search(bed.input(), 'total');
            if (expected) {
                expect(dropdownValues()).toEqual([[expected.name, expected.formulaOrRefString]]);
            } else {
                expect(document.querySelector('[data-u-comp="defined-name-overlay"]')).toBeNull();
            }
            pressEnter(bed.input());
            subscription.unsubscribe();

            if (expected) {
                expect(focus).toHaveBeenCalledWith(expect.objectContaining(expected));
            } else {
                expect(focus).not.toHaveBeenCalled();
                expect(bed.input().value).toBe('C12');
                expect(bed.syncExecuteCommand).not.toHaveBeenCalled();
            }
        });
    });

    it('keeps other sheets available through the arrow even after a search with no scoped match', async () => {
        prepareDropdown();
        const bed = createTestBed();
        const other = { id: 'other', name: 'OpsBudget', localSheetId: 'sheet2', formulaOrRefString: 'Sheet2!$A$9' };
        bed.definedNames.registerDefinedName(UNIT_ID, other);
        bed.definedNames.registerDefinedName(UNIT_ID, { ...other, id: 'hidden', name: 'Internal', hidden: true });
        bed.setRange();
        bed.render();
        await search(bed.input(), 'ops');
        expect(dropdownRows()).toHaveLength(0);
        await act(async () => bed.container.querySelector<HTMLElement>('[data-u-comp="defined-name"] a')!.click());
        expect(dropdownValues()).toEqual([['OpsBudget', 'Sheet2!$A$9']]);
        const focus = vi.spyOn(bed.definedNames, 'focusRange');
        await act(async () => dropdownRows()[0].click());
        expect(focus).toHaveBeenCalledWith(UNIT_ID, other.id);
    });

    it('keeps the filtered row stable from mouse down through blur and click', async () => {
        prepareDropdown();
        const bed = createTestBed();
        bed.definedNames.registerDefinedName(UNIT_ID, { id: 'first', name: 'First', formulaOrRefString: 'Sheet1!$A$1' });
        bed.definedNames.registerDefinedName(UNIT_ID, { id: 'sales', name: 'Sales', formulaOrRefString: 'Sheet1!$B$5' });
        bed.setRange();
        bed.render();
        await search(bed.input(), 'ale');
        const [row] = dropdownRows();
        expect(row.textContent).toContain('Sales');
        const focus = vi.spyOn(bed.definedNames, 'focusRange');
        act(() => {
            row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            bed.input().blur();
        });
        expect(dropdownValues()).toEqual([['Sales', 'Sheet1!$B$5']]);
        await act(async () => row.click());
        expect(focus).toHaveBeenCalledWith(UNIT_ID, 'sales');
        expect(dropdownRows()).toHaveLength(0);
    });

    it('cancels a pending search on blur and closes the popup if the last match is hidden', async () => {
        prepareDropdown();
        const bed = createTestBed();
        const sales = { id: 'sales', name: 'Sales', formulaOrRefString: 'Sheet1!$A$1' };
        bed.definedNames.registerDefinedName(UNIT_ID, sales);
        bed.setRange();
        bed.render();
        act(() => bed.input().focus());
        typeValue(bed.input(), 'sal');
        act(() => bed.input().blur());
        await act(async () => {
            await vi.advanceTimersByTimeAsync(150);
        });
        expect(document.querySelector('[data-u-comp="defined-name-overlay"]')).toBeNull();

        await search(bed.input(), 'sales');
        expect(dropdownValues()).toEqual([['Sales', 'Sheet1!$A$1']]);
        act(() => bed.definedNames.registerDefinedName(UNIT_ID, { ...sales, hidden: true }));
        expect(document.querySelector('[data-u-comp="defined-name-overlay"]')).toBeNull();
    });

    it.each(['hide', 'remove', 'move', 'reselect', 'switch sheets'])('shows the last created name until %s', (change) => {
        const bed = createTestBed();
        bed.injector.get(ICommandService).registerCommand(InsertDefinedNameCommand);
        vi.mocked(bed.injector.get(SheetPermissionCheckController).permissionCheckWithoutRange).mockReturnValue(true);
        bed.setRange(14, 1);
        bed.render();
        for (const name of ['VendorSales', 'VendorCosts']) {
            typeValue(bed.input(), name);
            pressEnter(bed.input());
            expect(bed.input().value).toBe(name);
            expect(bed.definedNames.getValueByName(UNIT_ID, name)?.formulaOrRefString).toBe('Sheet1!$B$15');
        }
        const costs = bed.definedNames.getValueByName(UNIT_ID, 'VendorCosts')!;
        act(() => {
            if (change === 'reselect') {
                bed.setRange();
                bed.setRange(14, 1);
            } else if (change === 'switch sheets') {
                bed.workbook!.setActiveSheet(bed.workbook!.getSheetBySheetId('sheet2')!);
                bed.setRange(14, 1, UNIT_ID, 'sheet2');
            } else if (change === 'remove') {
                bed.definedNames.removeDefinedName(UNIT_ID, costs.id);
            } else if (change === 'move') {
                bed.definedNames.registerDefinedName(UNIT_ID, { ...costs, formulaOrRefString: 'Sheet1!$D$1' });
            } else {
                bed.definedNames.registerDefinedName(UNIT_ID, { ...costs, hidden: true });
            }
        });
        if (change === 'switch sheets') {
            expect(bed.input().value).toBe('B15');
            act(() => {
                bed.workbook!.setActiveSheet(bed.workbook!.getSheetBySheetId(SHEET_ID)!);
                bed.setRange(14, 1);
            });
        }
        expect(bed.input().value).toBe('VendorSales');
    });

    it('keeps the name box and manager in sync when a name becomes visible', () => {
        const bed = createTestBed();
        const internal = { id: 'internal', name: 'Internal', formulaOrRefString: 'Sheet1!$C$12' };
        bed.definedNames.registerDefinedName(UNIT_ID, { ...internal, hidden: true });
        bed.definedNames.registerDefinedName(UNIT_ID, { id: 'sales', name: 'Sales', formulaOrRefString: 'Sheet1!$D$13' });
        // Give the virtualized manager a viewport in jsdom.
        vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(180);
        vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(300);
        bed.setRange();
        bed.render(
            <>
                <DefinedName disable={false} />
                <DefinedNameContainer />
            </>
        );
        const list = bed.container.querySelector('[data-u-comp="defined-name-container"]')!;
        expect(bed.input().value).toBe('C12');
        expect(list.textContent).toContain('Sales');
        expect(list.textContent).not.toContain('Internal');
        act(() => bed.definedNames.registerDefinedName(UNIT_ID, { ...internal, hidden: false }));
        expect(bed.input().value).toBe('Internal');
        expect(list.textContent).toContain('Internal');
    });

    it('initializes a disabled name box without enabling editing', () => {
        const bed = createTestBed();
        bed.setRange();
        bed.render(<DefinedName disable />);
        expect(bed.input().value).toBe('C12');
        expect(bed.input().disabled).toBe(true);
        expect(bed.syncExecuteCommand).not.toHaveBeenCalled();
    });

    it.each([true, false])('does not invent a range before a valid snapshot exists (workbook: %s)', (withWorkbook) => {
        const bed = createTestBed(withWorkbook);
        bed.render();
        expect(bed.input().value).toBe('');
    });

    it.each([
        ['another-unit', SHEET_ID],
        [UNIT_ID, 'sheet2'],
    ])('ignores a snapshot from another context %s/%s', (unitId, sheetId) => {
        const bed = createTestBed();
        bed.definedNames.setCurrentRange({ unitId, sheetId, range: { startRow: 11, endRow: 11, startColumn: 2, endColumn: 2 } });
        bed.render();
        expect(bed.input().value).toBe('');
        act(() => bed.setRange());
        expect(bed.input().value).toBe('C12');
        act(() => bed.definedNames.setCurrentRange({ unitId, sheetId, range: { startRow: 19, endRow: 19, startColumn: 4, endColumn: 4 } }));
        expect(bed.input().value).toBe('C12');
    });

    it('reconciles a range changed after rendering but before the passive subscription', () => {
        const bed = createTestBed();
        bed.setRange();
        bed.render(
            <MountBoundary onMounted={() => bed.setRange(12, 3)}>
                <DefinedName disable={false} />
            </MountBoundary>
        );
        expect(bed.input().value).toBe('D13');
    });

    it('continues receiving ranges and releases its subscription on unmount', () => {
        const bed = createTestBed();
        const subscribe = vi.spyOn(bed.definedNames.currentRange$, 'subscribe');
        bed.setRange();
        bed.render();
        act(() => bed.setRange(13, 4));
        expect(bed.input().value).toBe('E14');
        const subscription = subscribe.mock.results[0].value;
        expect(subscription.closed).toBe(false);
        bed.unmount();
        expect(subscription.closed).toBe(true);
    });

    it('reads the latest snapshot after the name box is removed and mounted again', () => {
        const bed = createTestBed();
        bed.setRange();
        bed.render();
        bed.render(null);
        bed.setRange(14, 5);
        bed.render();
        expect(bed.input().value).toBe('F15');
    });

    it('reads the live workbook when it changes without a parent rerender', () => {
        const bed = createTestBed();
        bed.setRange();
        bed.render();
        act(() => {
            bed.createWorkbook('second-unit');
            bed.definedNames.registerDefinedName('second-unit', { id: 'costs', name: 'Costs', formulaOrRefString: 'Sheet1!$D$13' });
            bed.setRange(12, 3, 'second-unit');
        });
        expect(bed.input().value).toBe('Costs');
    });

    it('clears the prior worksheet value when its new context has no valid snapshot', () => {
        const bed = createTestBed();
        bed.setRange();
        bed.render();
        act(() => bed.setRange());
        act(() => bed.workbook!.setActiveSheet(bed.workbook!.getSheetBySheetId('sheet2')!));
        expect(bed.input().value).toBe('');
        act(() => bed.setRange(12, 3, UNIT_ID, 'sheet2'));
        expect(bed.input().value).toBe('D13');
    });

    it('keeps non-grid worksheets blank and disabled when a current range exists', () => {
        const bed = createTestBed();
        bed.workbook!.setActiveSheet(bed.workbook!.getSheetBySheetId('chart')!);
        bed.setRange(11, 2, UNIT_ID, 'chart');
        bed.render();
        expect(bed.input().value).toBe('');
        expect(bed.input().disabled).toBe(true);
        expect(bed.executeCommand).not.toHaveBeenCalled();
        expect(bed.syncExecuteCommand).not.toHaveBeenCalled();
    });

    it('restores the current grid range after switching through a non-grid worksheet', () => {
        const bed = createTestBed();
        bed.setRange();
        bed.render();
        act(() => bed.setRange());
        expect(bed.input().value).toBe('C12');
        act(() => bed.workbook!.setActiveSheet(bed.workbook!.getSheetBySheetId('chart')!));
        expect(bed.input().value).toBe('');
        expect(bed.input().disabled).toBe(true);
        act(() => bed.workbook!.setActiveSheet(bed.workbook!.getSheetBySheetId(SHEET_ID)!));
        expect(bed.input().value).toBe('C12');
        expect(bed.input().disabled).toBe(false);
        expect(bed.syncExecuteCommand).not.toHaveBeenCalled();
    });

    it('preserves an editing draft across unrelated renders and restores the current range on Escape', () => {
        const bed = createTestBed();
        bed.setRange();
        bed.render();
        // Keep this test independent of initial reconciliation.
        act(() => bed.setRange());
        typeValue(bed.input(), 'Draft');
        expect(bed.input().value).toBe('Draft');
        act(() => bed.definedNames.registerDefinedName(UNIT_ID, { id: 'costs', name: 'Costs', formulaOrRefString: 'Sheet1!$D$13' }));
        bed.render();
        expect(bed.input().value).toBe('Draft');
        act(() => bed.input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
        expect(bed.input().value).toBe('C12');
        expect(bed.syncExecuteCommand).not.toHaveBeenCalled();
    });
});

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
import type { Root } from 'react-dom/client';
import {
    cellToRange,
    CustomRangeType,
    delayAnimationFrame,
    ICommandService,
    LifecycleService,
    LifecycleStages,
    LocaleService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { CoverContentCommand, IEditorService } from '@univerjs/docs-ui';
import { IDefinedNamesService } from '@univerjs/engine-formula';
import { IRenderManagerService } from '@univerjs/engine-render';
import {
    SelectionMoveType,
    SetSelectionsOperation,
    SetWorksheetActiveOperation,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import { UniverSheetsFormulaUIPlugin } from '@univerjs/sheets-formula-ui';
import formulaEnUS from '@univerjs/sheets-formula-ui/locale/en-US';
import { SheetHyperLinkType } from '@univerjs/sheets-hyper-link';
import { IMarkSelectionService } from '@univerjs/sheets-ui';
import { RediContext, UniverUIPlugin } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TestRenderManagerService } from './hyper-link-popup-test-bed';
import enUS from '../../locale/en-US';
import { UniverSheetsHyperLinkUIPlugin } from '../../plugin';
import { ISheetsHyperLinkPopupService } from '../../services/popup.service';
import { HyperLinkEditSourceType } from '../../types/enums/edit-source';
import { CellLinkEdit } from '../CellLinkEdit';
import { MobileCellLinkEdit } from '../MobileCellLinkEdit';
import {
    createPopupTestBed,
    inputText,
    MERGED_RANGE,
    selectOption,
    SUB_UNIT_ID,
    UNIT_ID,
} from './hyper-link-popup-test-bed';

describe('CellLinkEdit', () => {
    let root: Root | undefined;
    let container: HTMLDivElement | undefined;
    let currentTestBed: ReturnType<typeof createPopupTestBed> | undefined;

    afterEach(() => {
        act(() => {
            root?.unmount();
        });
        container?.remove();
        currentTestBed?.univer.dispose();
        root = undefined;
        container = undefined;
        currentTestBed = undefined;
    });

    it.each([
        { LinkEdit: CellLinkEdit, action: 'Cancel' },
        { LinkEdit: CellLinkEdit, action: 'OK' },
        { LinkEdit: MobileCellLinkEdit, action: 'Cancel' },
        { LinkEdit: MobileCellLinkEdit, action: 'OK' },
    ])('clears the source marker and restores the merged primary after $action', async ({ LinkEdit, action }) => {
        currentTestBed = createPopupTestBed();
        const { injector, commandService, workbook } = currentTestBed;
        injector.get(LocaleService).setLocale(LocaleType.EN_US);
        const worksheet = workbook.getActiveSheet();
        const popupService = injector.get(ISheetsHyperLinkPopupService);
        const markSelectionService = injector.get(IMarkSelectionService);
        const row = MERGED_RANGE.startRow;
        const col = MERGED_RANGE.startColumn;
        commandService.syncExecuteCommand(SetSelectionsOperation.id, {
            unitId: UNIT_ID,
            subUnitId: SUB_UNIT_ID,
            selections: [{ range: MERGED_RANGE, primary: worksheet.getCellInfoInMergeData(row, col) }],
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        act(() => {
            root!.render(
                <RediContext.Provider value={{ injector }}>
                    <LinkEdit />
                </RediContext.Provider>
            );
        });
        // The popup can mount before the editing state is published on legacy React hosts.
        expect(container.querySelector('input')).toBeNull();
        act(() => {
            popupService.startAddEditing({ unitId: UNIT_ID, subUnitId: SUB_UNIT_ID, row, col, type: HyperLinkEditSourceType.VIEWING });
        });
        expect(markSelectionService.getShapeMap().size).toBe(1);
        expect([...markSelectionService.getShapeMap().values()][0].selection.range).toEqual(MERGED_RANGE);
        if (action === 'OK') {
            const inputs = container.querySelectorAll('input');
            await act(async () => {
                inputText(inputs[0], 'Merged link');
                inputText(inputs[inputs.length - 1], 'https://univer.ai');
            });
        }
        commandService.syncExecuteCommand(SetSelectionsOperation.id, {
            unitId: UNIT_ID,
            subUnitId: SUB_UNIT_ID,
            selections: [{
                range: { startRow: 10, endRow: 10, startColumn: 10, endColumn: 10 },
                primary: worksheet.getCellInfoInMergeData(10, 10),
            }],
        });
        const renderManagerService = injector.get(IRenderManagerService) as unknown as TestRenderManagerService;
        renderManagerService.enableScrollRender = true;
        const button = [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === action);
        expect(button).toBeDefined();
        await act(async () => {
            button!.click();
        });
        expect(popupService.currentEditing).toBeNull();
        expect(markSelectionService.getShapeMap().size).toBe(0);
        const selection = injector.get(SheetsSelectionsService).getCurrentLastSelection();
        expect(selection?.range).toEqual(expect.objectContaining(MERGED_RANGE));
        expect(selection?.primary).toEqual(expect.objectContaining({
            ...MERGED_RANGE,
            actualRow: row,
            actualColumn: col,
            isMerged: true,
            isMergedMainCell: true,
        }));
        if (action === 'OK') {
            expect(worksheet.getCellRaw(row, col)?.p?.body?.customRanges?.[0].properties?.url).toBe('https://univer.ai');
        }
    });

    it('inherits the page direction for labels and uses left-to-right direction for URLs', () => {
        currentTestBed = createPopupTestBed();
        container = document.createElement('div');
        container.dir = 'rtl';
        document.body.appendChild(container);
        root = createRoot(container);
        const popupService = currentTestBed.injector.get(ISheetsHyperLinkPopupService);

        act(() => {
            popupService.startAddEditing({
                unitId: UNIT_ID,
                subUnitId: SUB_UNIT_ID,
                row: 1,
                col: 0,
                type: HyperLinkEditSourceType.VIEWING,
            });
        });

        for (const LinkEdit of [CellLinkEdit, MobileCellLinkEdit]) {
            act(() => {
                root!.render(
                    <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                        <LinkEdit />
                    </RediContext.Provider>
                );
            });

            const inputs = Array.from(container.querySelectorAll('input'));
            expect(inputs).toHaveLength(3);
            expect(inputs[0].hasAttribute('dir')).toBe(false);
            expect(inputs[1].hasAttribute('dir')).toBe(false);
            expect(inputs[2].dir).toBe('ltr');
        }
    });

    it('adds a URL hyperlink to the current cell text and closes the popup', async () => {
        currentTestBed = createPopupTestBed();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        const popupService = currentTestBed.injector.get(ISheetsHyperLinkPopupService);
        const renderManagerService = currentTestBed.injector.get(IRenderManagerService) as unknown as TestRenderManagerService;

        act(() => {
            popupService.startAddEditing({
                unitId: UNIT_ID,
                subUnitId: SUB_UNIT_ID,
                row: 0,
                col: 0,
                type: HyperLinkEditSourceType.VIEWING,
            });
            root!.render(
                <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                    <CellLinkEdit />
                </RediContext.Provider>
            );
        });

        const inputs = Array.from(container.querySelectorAll('input'));
        expect(inputs).toHaveLength(2);

        await act(async () => {
            inputText(inputs[0], 'Documentation tip');
            inputText(inputs[1], 'docs.univer.ai');
            await Promise.resolve();
        });
        renderManagerService.enableScrollRender = true;

        const formButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-u-comp="button"]'));
        const okButton = formButtons[formButtons.length - 1];
        expect(okButton).toBeDefined();

        await act(async () => {
            okButton!.click();
            await Promise.resolve();
        });

        const cell = currentTestBed.workbook.getSheetBySheetId(SUB_UNIT_ID)?.getCellRaw(0, 0);
        const body = cell?.p?.body;
        const linkRange = body?.customRanges?.find((range) => range.rangeType === CustomRangeType.HYPERLINK);

        expect(body?.dataStream).toBe('Univer\r\n');
        expect(linkRange?.properties?.url).toBe('http://docs.univer.ai');
        expect(linkRange?.properties?.tooltip).toBe('Documentation tip');
        expect(popupService.currentEditing).toBeNull();
    });

    describe.each([
        { ui: 'desktop', LinkEdit: CellLinkEdit },
        { ui: 'mobile', LinkEdit: MobileCellLinkEdit },
    ])('$ui defined name links', ({ LinkEdit }) => {
        const hidden = { id: 'private-id', name: 'PrivateRange', formulaOrRefString: 'A1', hidden: true };
        const visible = { id: 'public-id', name: 'PublicRange', formulaOrRefString: 'A2' };
        const url = `#${SheetHyperLinkType.DEFINE_NAME}=${hidden.id}&unitid=${UNIT_ID}`;
        const selects = () => container!.querySelectorAll('[data-u-comp="select"], [data-u-comp="mobile-select"]');

        function renderEditor(linkUrl?: string) {
            currentTestBed = createPopupTestBed(linkUrl);
            const { injector, workbook } = currentTestBed;
            const names = injector.get(IDefinedNamesService);
            const popup = injector.get(ISheetsHyperLinkPopupService);
            const renderManager = injector.get(IRenderManagerService) as unknown as TestRenderManagerService;
            renderManager.enableScrollRender = true;
            names.registerDefinedName(UNIT_ID, hidden);
            names.registerDefinedName(UNIT_ID, visible);
            container = document.createElement('div');
            document.body.appendChild(container);
            root = createRoot(container);
            act(() => {
                popup.startAddEditing({ unitId: UNIT_ID, subUnitId: SUB_UNIT_ID, row: 0, col: 0, type: HyperLinkEditSourceType.VIEWING });
                root!.render(
                    <RediContext.Provider value={{ injector }}>
                        <LinkEdit />
                    </RediContext.Provider>
                );
            });

            const getLink = () => workbook.getActiveSheet().getCellRaw(0, 0)?.p?.body?.customRanges?.[0].properties;
            return { names, popup, getLink };
        }

        async function submit() {
            await act(async () => {
                Array.from(container!.querySelectorAll('button')).find((button) => button.textContent === 'OK')!.click();
            });
        }

        it.each([
            { scenario: 'an existing hidden destination', linkUrl: url },
            { scenario: 'a new destination', linkUrl: undefined },
        ])('only offers visible names when editing $scenario', async ({ linkUrl }) => {
            renderEditor(linkUrl);
            if (!linkUrl) {
                await act(async () => selectOption(selects()[0], 'Defined name'));
            }
            const destination = selects()[1];
            expect(destination.textContent).toBe(linkUrl ? hidden.name : '');
            await act(async () => {
                destination.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
                destination.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });
            const options = Array.from(document.querySelectorAll('button, [data-slot="dropdown-menu-radio-item"]'))
                .filter((item) => item !== destination)
                .map((item) => item.textContent);
            expect(options).toContain(visible.name);
            expect(options).not.toContain(hidden.name);
        });

        it('keeps the original link when editing its tooltip, even after a hidden name is renamed', async () => {
            const { names, getLink } = renderEditor(url);
            act(() => names.registerDefinedName(UNIT_ID, { ...hidden, name: 'RenamedRange' }));
            expect(selects()[1].textContent).toBe('RenamedRange');
            act(() => inputText(container!.querySelector('input')!, 'New tip'));
            await submit();
            expect(getLink()).toMatchObject({ url, tooltip: 'New tip' });
        });

        it('can replace a hidden destination with a visible name', async () => {
            const { getLink } = renderEditor(url);
            await act(async () => selectOption(selects()[1], visible.name));
            await submit();
            expect(getLink()?.url).toBe(`#${SheetHyperLinkType.DEFINE_NAME}=${visible.id}`);
        });

        it('rejects a new selection that becomes hidden before submission', async () => {
            const { names, popup } = renderEditor();
            await act(async () => selectOption(selects()[0], 'Defined name'));
            await act(async () => selectOption(selects()[1], visible.name));
            act(() => names.registerDefinedName(UNIT_ID, { ...visible, hidden: true }));
            expect(container!.textContent).not.toContain(visible.id);
            expect(container!.textContent).not.toContain(visible.name);
            await submit();
            expect(popup.currentEditing).not.toBeNull();
            expect(container!.textContent).toContain('Select a target');
        });

        it('does not display or save a deleted destination ID', async () => {
            const { names, popup } = renderEditor(url);
            act(() => names.removeDefinedName(UNIT_ID, hidden.id));
            expect(selects()[1].textContent).not.toContain(hidden.id);
            await submit();
            expect(popup.currentEditing).not.toBeNull();
            expect(container!.textContent).toContain('Select a target');
        });
    });

    it('switches from URL to worksheet link and saves the selected sheet target', async () => {
        currentTestBed = createPopupTestBed();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        const popupService = currentTestBed.injector.get(ISheetsHyperLinkPopupService);
        const renderManagerService = currentTestBed.injector.get(IRenderManagerService) as unknown as TestRenderManagerService;

        act(() => {
            popupService.startAddEditing({
                unitId: UNIT_ID,
                subUnitId: SUB_UNIT_ID,
                row: 0,
                col: 0,
                type: HyperLinkEditSourceType.VIEWING,
            });
            root!.render(
                <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                    <CellLinkEdit />
                </RediContext.Provider>
            );
        });

        const typeSelect = container.querySelector('[data-u-comp="select"]');
        expect(typeSelect?.textContent).toContain('Web link');

        await act(async () => {
            await selectOption(typeSelect!, 'Worksheet');
            await Promise.resolve();
        });

        const selects = Array.from(container.querySelectorAll('[data-u-comp="select"]'));
        expect(selects).toHaveLength(2);

        await act(async () => {
            await selectOption(selects[1], 'Sheet 1');
            await Promise.resolve();
        });
        renderManagerService.enableScrollRender = true;

        const formButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-u-comp="button"]'));
        const okButton = formButtons[formButtons.length - 1];

        await act(async () => {
            okButton!.click();
            await Promise.resolve();
        });

        const cell = currentTestBed.workbook.getSheetBySheetId(SUB_UNIT_ID)?.getCellRaw(0, 0);
        const body = cell?.p?.body;
        const sheetLink = body?.customRanges?.find((range) => range.properties?.url === `#${SheetHyperLinkType.SHEET}=${SUB_UNIT_ID}`);

        expect(body?.dataStream).toBe('Univer\r\n');
        expect(sheetLink?.rangeType).toBe(CustomRangeType.HYPERLINK);
        expect(popupService.currentEditing).toBeNull();
    });
});

const rangeLinks = [
    { source: 'Core', other: 'Drawing', targetId: 'core', label: 'Core!B5', invalidInput: true },
    { source: 'Core', other: 'Drawing', targetId: 'drawing', label: 'Drawing!B5' },
    { source: 'Q1,Q2', other: 'Drawing', targetId: 'core', label: "'Q1,Q2'!B5" },
    { source: 'Core', other: 'Q1,Q2', targetId: 'drawing', label: "'Q1,Q2'!B5" },
];

it.each(rangeLinks.flatMap((link) => [
    { ...link, LinkEdit: CellLinkEdit },
    { ...link, LinkEdit: MobileCellLinkEdit },
]))('saves $source!E8 → $label in $LinkEdit.name', async ({ source, other, targetId, label, invalidInput, LinkEdit }) => {
    // jsdom has no canvas backend. Use the real sheet, range editor and hyperlink commands.
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
        return new Proxy({
            canvas: this,
            measureText: (text: string) => ({ width: text.length * 7, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
            getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
        }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
    });
    const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: { ...formulaEnUS, ...enUS } } });
    const injector = univer.__getInjector();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const renderEditor = () => root.render(<RediContext.Provider value={{ injector }}><LinkEdit /></RediContext.Provider>);
    try {
        let workbook!: Workbook;
        await act(async () => {
            univer.registerPlugin(UniverUIPlugin, { container: document.createElement('div') });
            univer.registerPlugin(UniverSheetsFormulaUIPlugin);
            univer.registerPlugin(UniverSheetsHyperLinkUIPlugin);
            workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
                id: UNIT_ID,
                sheetOrder: ['core', 'drawing'],
                sheets: { core: { id: 'core', name: source }, drawing: { id: 'drawing', name: other } },
            });
        });
        await act(async () => injector.get(LifecycleService).onStage(LifecycleStages.Rendered));
        const commands = injector.get(ICommandService);
        const popup = injector.get(ISheetsHyperLinkPopupService);
        const selections = injector.get(SheetsSelectionsService);
        injector.get(IRenderManagerService).getRenderUnitById(UNIT_ID)!.engine.resizeBySize(1440, 940);
        await act(async () => {
            selections.setSelections([{ range: cellToRange(7, 4), primary: null, style: null }]);
            popup.startAddEditing({ unitId: UNIT_ID, subUnitId: 'core', row: 7, col: 4, type: HyperLinkEditSourceType.VIEWING });
            renderEditor();
        });
        const form = enUS['sheets-hyper-link-ui'].form;
        const typeSelect = container.querySelector('[data-u-comp="select"], [data-u-comp="mobile-select"]')!;
        await act(async () => selectOption(typeSelect, form.range));
        const submit = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === form.ok)!;
        if (invalidInput) {
            const renderers = injector.get(IRenderManagerService).getAllRenderersOfType(UniverInstanceType.UNIVER_DOC);
            const renderer = renderers.find((item) => container.contains(item.engine.getCanvasElement()))!;
            const editor = injector.get(IEditorService).getEditor(renderer.unitId)!;
            const typeRange = (text: string) => act(async () => {
                await commands.executeCommand(CoverContentCommand.id, { unitId: renderer.unitId, body: { dataStream: text } });
            });
            await typeRange('A1');
            for (const text of ['A1,B2', 'A1,']) {
                await typeRange(text);
                await act(async () => submit.click());
                expect(editor.getDocumentDataModel()?.getPlainText()).toBe(text);
                expect(container.textContent).toContain(form.inputError);
                expect(popup.currentEditing).not.toBeNull();
                expect(workbook.getActiveSheet().getCellRaw(7, 4)?.p).toBeFalsy();
            }
        }
        await act(async () => {
            container.querySelector('.univerjs-icon-select-range-icon')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        if (targetId !== 'core') {
            await act(async () => {
                commands.syncExecuteCommand(SetWorksheetActiveOperation.id, { unitId: UNIT_ID, subUnitId: targetId });
            });
            // A render on the target sheet used to make the picker drop the sheet name.
            await act(async () => renderEditor());
        }
        await act(async () => {
            selections.setSelections([{ range: cellToRange(4, 1), primary: null, style: null }], SelectionMoveType.MOVE_END);
        });
        const { placeHolder, confirm } = formulaEnUS['sheets-formula-ui'].rangeSelector;
        const picker = document.querySelector<HTMLInputElement>(`input[placeholder="${placeHolder}"]`);
        expect(picker?.value).toBe(targetId === 'core' ? 'B5' : label);
        const confirmButton = Array.from(document.querySelectorAll<HTMLButtonElement>('footer button'))
            .find((button) => button.textContent === confirm);
        await act(async () => confirmButton!.click());
        await act(async () => delayAnimationFrame());
        expect(workbook.getActiveSheet().getSheetId()).toBe('core');
        const display = container.querySelector<HTMLInputElement>(`input[placeholder="${form.labelPlaceholder}"]`);
        expect(display?.value).toBe(label);
        await act(async () => submit.click());
        expect(popup.currentEditing).toBeNull();

        const snapshot: IWorkbookData = JSON.parse(JSON.stringify(workbook.save()));
        const reopened = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            ...snapshot,
            id: 'reopened',
        });
        const cell = reopened.getSheetBySheetId('core')!.getCellRaw(7, 4);
        expect(cell?.p?.body?.dataStream).toBe(`${label}\r\n`);
        expect(cell?.p?.body?.customRanges?.[0].properties?.url).toBe(`#gid=${targetId}&range=B5`);
    } finally {
        await act(async () => {
            root.unmount();
            univer.dispose();
        });
        container.remove();
        canvas.mockRestore();
    }
});

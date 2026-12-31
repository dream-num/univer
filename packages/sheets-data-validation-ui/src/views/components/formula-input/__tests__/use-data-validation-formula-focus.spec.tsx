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

// @vitest-environment jsdom

import type { IWorkbookData, Workbook } from '@univerjs/core';
import {
    cellToRange,
    DataValidationType,
    ICommandService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { AddDataValidationMutation, DataValidationModel } from '@univerjs/data-validation';
import { render, unmount } from '@univerjs/design';
import { DocSelectionManagerService } from '@univerjs/docs';
import { IRenderManagerService } from '@univerjs/engine-render';
import { RemoveSheetCommand, SetWorksheetActiveOperation, SetWorksheetHideCommand } from '@univerjs/sheets';
import { UpdateSheetDataValidationSettingCommand } from '@univerjs/sheets-data-validation';
import validationEnUS from '@univerjs/sheets-data-validation/locale/en-US';
import { UniverSheetsFormulaUIPlugin } from '@univerjs/sheets-formula-ui';
import { ISidebarService, RediProvider, UniverUIPlugin } from '@univerjs/ui';
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { SheetsDataValidationUIController } from '../../../../controllers/ui.controller';
import enUS from '../../../../locale/en-US';
import { UniverSheetsDataValidationUIPlugin } from '../../../../plugin';
import { DataValidationPanelService } from '../../../../services/data-validation-panel.service';
import { DataValidationPanel } from '../../DataValidationPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rules = [
    { type: DataValidationType.CUSTOM, formula1: '=AND(A1>0)', picking: '=AND(A1', ordinary: '=AND(A1>0)' },
    { type: DataValidationType.LIST, formula1: '=A1:A3', picking: '=A1:A3', ordinary: '=A' },
];

it.each(rules.flatMap((rule) => [
    { ...rule, action: 'hide' },
    { ...rule, action: 'delete' },
]))('ends $type reference picking on source sheet $action', async ({ type, formula1, picking, ordinary, action }) => {
    // jsdom lacks a canvas backend. Use the real formula editor and selection services.
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
        return new Proxy({
            canvas: this,
            measureText: (text: string) => ({ width: text.length * 7, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
            getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
        }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
    });
    const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: { ...validationEnUS, ...enUS } } });
    const injector = univer.__getInjector();
    const sidebar = document.createElement('div');
    document.body.appendChild(sidebar);

    try {
        const unitId = 'validation';
        const subUnitId = 'source';
        const rule = { uid: 'rule', type, formula1, ranges: [cellToRange(1, 1)] };
        let workbook!: Workbook;
        await act(async () => {
            univer.registerPlugin(UniverUIPlugin, { container: document.createElement('div') });
            univer.registerPlugin(UniverSheetsFormulaUIPlugin);
            univer.registerPlugin(UniverSheetsDataValidationUIPlugin);
            workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
                id: unitId,
                sheetOrder: [subUnitId, 'target'],
                sheets: { source: { id: subUnitId, name: 'Source' }, target: { id: 'target', name: 'Target' } },
            });
        });
        injector.get(SheetsDataValidationUIController);
        const commands = injector.get(ICommandService);
        const panel = injector.get(DataValidationPanelService);
        const manager = injector.get(IRenderManagerService);
        manager.getRenderUnitById(unitId)!.engine.resizeBySize(800, 600);
        injector.get(ISidebarService).setContainer(sidebar);
        commands.syncExecuteCommand(AddDataValidationMutation.id, { unitId, subUnitId, rule });
        panel.setActiveRule({ unitId, subUnitId, rule });
        await act(async () => {
            render(<RediProvider value={{ injector }}><DataValidationPanel /></RediProvider>, sidebar);
        });

        const focusAt = async (prefix: string) => {
            const editor = sidebar.querySelector<HTMLElement>('[data-u-comp="formula-editor"]')!;
            const renderer = manager.getAllRenderersOfType(UniverInstanceType.UNIVER_DOC)
                .find((item) => editor.contains(item.engine.getCanvasElement()))!;
            await act(async () => {
                editor.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
            });
            // jsdom cannot hit-test text on a canvas. Place the caret after the given prefix.
            await act(async () => {
                injector.get(DocSelectionManagerService).replaceDocRanges(
                    [{ startOffset: prefix.length, endOffset: prefix.length }],
                    { unitId: renderer.unitId, subUnitId: renderer.unitId },
                    false,
                    { shouldFocus: false }
                );
            });
            return editor;
        };
        const switchSheet = (id: string) => act(async () => {
            commands.syncExecuteCommand(SetWorksheetActiveOperation.id, { unitId, subUnitId: id });
        });

        if (action === 'delete') {
            commands.syncExecuteCommand(AddDataValidationMutation.id, {
                unitId,
                subUnitId: 'target',
                rule: { ...rule, uid: 'other', ranges: [cellToRange(3, 3)] },
            });
            // Leave an edit pending so unmounting the deleted sheet must not flush it.
            const allowBlank = Array.from(sidebar.querySelectorAll('label'))
                .find((label) => label.textContent === enUS['sheets-data-validation-ui'].panel.allowBlank)!;
            await act(async () => allowBlank.querySelector('input')!.click());
        }
        const pickingEditor = await focusAt(picking);
        expect(panel.getFocusFormulaEditorActiveRuleSubUnitId()).toBe(subUnitId);
        await switchSheet('target');
        expect(workbook.getActiveSheet().getSheetId()).toBe('target');
        if (action === 'delete') {
            const updates: string[] = [];
            const listener = commands.beforeCommandExecuted(({ id }) => {
                if (id === UpdateSheetDataValidationSettingCommand.id) updates.push(id);
            });
            try {
                await act(async () => {
                    expect(await commands.executeCommand(RemoveSheetCommand.id, { unitId, subUnitId })).toBe(true);
                });
            } finally {
                listener.dispose();
            }
            expect(panel.activeRule).toBeNull();
            expect(panel.getFocusFormulaEditorActiveRuleSubUnitId()).toBeNull();
            expect(sidebar.contains(pickingEditor)).toBe(false);
            expect(sidebar.textContent).toContain('D4');
            const buttons = Array.from(sidebar.querySelectorAll('button'), (button) => button.textContent);
            expect(buttons).not.toContain(enUS['sheets-data-validation-ui'].panel.removeRule);
            expect(updates).toEqual([]);
            return;
        }
        if (type === DataValidationType.CUSTOM) {
            // Completing the expression on the target sheet ends picking before the sidebar click.
            await focusAt(ordinary);
            expect(panel.getFocusFormulaEditorActiveRuleSubUnitId()).toBeNull();
        }
        await act(async () => {
            sidebar.querySelector('.univerjs-icon-select-range-icon')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        });
        expect(workbook.getActiveSheet().getSheetId()).toBe(subUnitId);
        expect(sidebar.contains(pickingEditor)).toBe(true);
        expect(panel.getFocusFormulaEditorActiveRuleSubUnitId()).toBeNull();

        await focusAt(picking);
        await focusAt(ordinary);
        await switchSheet('target');
        expect(sidebar.textContent).toContain(enUS['sheets-data-validation-ui'].panel.add);
        expect(sidebar.textContent).not.toContain(enUS['sheets-data-validation-ui'].panel.removeRule);
        expect(injector.get(DataValidationModel).getRuleById(unitId, subUnitId, rule.uid)?.formula1).toBe(formula1);

        await switchSheet(subUnitId);
        const editor = await focusAt(picking);
        await switchSheet('target');
        expect(sidebar.contains(editor)).toBe(true);
        const done = Array.from(sidebar.querySelectorAll('button'))
            .find((button) => button.textContent === enUS['sheets-data-validation-ui'].panel.done)!;
        await act(async () => {
            expect(commands.syncExecuteCommand(SetWorksheetHideCommand.id, { unitId, subUnitId })).toBe(true);
            expect(panel.activeRule).toBeNull();
            // Confirm in the same turn, before React unmounts the detail view.
            done.click();
        });
        expect(workbook.getActiveSheet().getSheetId()).toBe('target');
        expect(sidebar.contains(editor)).toBe(false);
        expect(sidebar.textContent).toContain(enUS['sheets-data-validation-ui'].panel.add);
        expect(panel.getFocusFormulaEditorActiveRuleSubUnitId()).toBeNull();
    } finally {
        await act(async () => {
            unmount(sidebar);
            univer.dispose();
        });
        sidebar.remove();
        canvas.mockRestore();
    }
});

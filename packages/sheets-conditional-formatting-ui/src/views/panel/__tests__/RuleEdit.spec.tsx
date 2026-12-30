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

import type { DocumentDataModel, IWorkbookData, Workbook } from '@univerjs/core';
import type { IPointerEvent } from '@univerjs/engine-render';
import type { IConditionFormattingRule } from '@univerjs/sheets-conditional-formatting';
import {
    ICommandService,
    IPermissionService,
    IUniverInstanceService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { render, unmount } from '@univerjs/design';
import { DocSelectionManagerService } from '@univerjs/docs';
import { IRenderManagerService } from '@univerjs/engine-render';
import {
    SetWorksheetActiveOperation,
    SetWorksheetHideCommand,
    WorksheetSetCellStylePermission,
} from '@univerjs/sheets';
import {
    AddCfCommand,
    CFNumberOperator,
    CFRuleType,
    CFSubRuleType,
    CFValueType,
    ConditionalFormattingRuleModel,
    createDefaultRule,
    defaultDataBarNativeColor,
    defaultDataBarPositiveColor,
    getRuleFormulas,
    IIconSetType,
} from '@univerjs/sheets-conditional-formatting';
import { UniverSheetsFormulaUIPlugin } from '@univerjs/sheets-formula-ui';
import formulaEnUS from '@univerjs/sheets-formula-ui/locale/en-US';
import { SheetSkeletonManagerService } from '@univerjs/sheets-ui';
import { ISidebarService, RediProvider, UniverUIPlugin } from '@univerjs/ui';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import enUS from '../../../locale/en-US';
import { UniverSheetsConditionalFormattingUIPlugin } from '../../../plugin';
import { RuleEdit } from '../RuleEdit';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const unitId = 'conditional-formatting';
const subUnitId = 'source';
const targetId = 'target';
const ranges = [{ startRow: 1, endRow: 4, startColumn: 0, endColumn: 0 }];

const threshold = (row: number) => ({ type: CFValueType.formula, value: `=C${row}` });
const customFormula = { type: CFRuleType.highlightCell, subType: CFSubRuleType.formula, value: '=A1>C1', style: {} } as const;

const cases: { rule: IConditionFormattingRule['rule']; expected: string[] }[] = [
    { rule: customFormula, expected: ['=A1>Other!B2'] },
    {
        rule: {
            type: CFRuleType.dataBar,
            isShowValue: true,
            config: {
                min: threshold(1),
                max: threshold(2),
                isGradient: false,
                positiveColor: defaultDataBarPositiveColor,
                nativeColor: defaultDataBarNativeColor,
            },
        },
        expected: ['=Other!B2', '=Other!B3'],
    },
    {
        rule: {
            type: CFRuleType.colorScale,
            config: ['#ff0000', '#00ff00', '#0000ff'].map((color, index) => ({ color, index, value: threshold(index + 1) })),
        },
        expected: ['=Other!B2', '=Other!B3', '=Other!B4'],
    },
    {
        rule: {
            type: CFRuleType.iconSet,
            isShowValue: true,
            config: [threshold(1), threshold(2), { type: CFValueType.num, value: Number.MAX_SAFE_INTEGER }].map((value, index) => ({
                operator: index === 2 ? CFNumberOperator.lessThanOrEqual : CFNumberOperator.greaterThan,
                value,
                iconType: IIconSetType.threeArrows,
                iconId: String(index),
            })),
        },
        expected: ['=Other!B2', '=Other!B3'],
    },
];

describe('conditional formatting formula references', () => {
    let univer: Univer;
    let container: HTMLDivElement;

    afterEach(async () => {
        await act(async () => {
            unmount(container);
            univer.dispose();
        });
        container.remove();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    async function openRule(config: IConditionFormattingRule['rule'], existing = false) {
        // jsdom has no canvas backend. Keep the actual renderers, editors and selection services.
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
            return new Proxy({
                canvas: this,
                measureText: (text: string) => ({ width: text.length * 7, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
                getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
            }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: { ...formulaEnUS, ...enUS } } });
        const injector = univer.__getInjector();
        let workbook!: Workbook;
        await act(async () => {
            univer.registerPlugin(UniverUIPlugin, { container: document.createElement('div') });
            univer.registerPlugin(UniverSheetsFormulaUIPlugin);
            univer.registerPlugin(UniverSheetsConditionalFormattingUIPlugin);
            workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
                id: unitId,
                sheetOrder: [subUnitId, targetId],
                sheets: {
                    [subUnitId]: { id: subUnitId, name: 'Source', rowCount: 20, columnCount: 10 },
                    [targetId]: { id: targetId, name: 'Other', rowCount: 20, columnCount: 10 },
                },
            });
        });
        const manager = injector.get(IRenderManagerService);
        const sheet = manager.getRenderUnitById(unitId)!;
        sheet.engine.resizeBySize(800, 600);
        injector.get(ISidebarService).setContainer(container);
        const rule = { ...createDefaultRule(), ranges, rule: config };
        const commands = injector.get(ICommandService);
        if (existing) {
            rule.cfId = 'existing';
            commands.syncExecuteCommand(AddCfCommand.id, { unitId, subUnitId, rule });
        }
        const onCancel = vi.fn();
        await act(async () => {
            render(
                <RediProvider value={{ injector }}>
                    <RuleEdit rule={rule} onCancel={onCancel} />
                </RediProvider>,
                container
            );
        });
        // Reference highlighting and back-scrolling are deferred until after the pointer event.
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const editors = Array.from(container.querySelectorAll<HTMLElement>('[data-u-comp="formula-editor"]'));
        const instances = injector.get(IUniverInstanceService);
        const documents = editors.map((element) => {
            const renderer = manager.getAllRenderersOfType(UniverInstanceType.UNIVER_DOC)
                .find((item) => element.contains(item.engine.getCanvasElement()))!;
            return instances.getUnit<DocumentDataModel>(renderer.unitId)!;
        });
        const readFormulas = () => documents.map((doc) => doc.getBody()!.dataStream.trimEnd());
        const flushSelection = () => act(async () => {
            await vi.advanceTimersByTimeAsync(60);
        });
        const model = injector.get(ConditionalFormattingRuleModel);
        const focus = async (index: number) => {
            await act(async () => {
                editors[index].dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            });
            await act(async () => {
                editors[index].dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
            });
            // jsdom cannot hit-test text in a canvas. Place the caret after the reference.
            const editorId = documents[index].getUnitId();
            const offset = readFormulas()[index].length;
            await act(async () => {
                injector.get(DocSelectionManagerService).replaceDocRanges(
                    [{ startOffset: offset, endOffset: offset }],
                    { unitId: editorId, subUnitId: editorId },
                    false,
                    { shouldFocus: false }
                );
            });
        };
        const switchSheet = async () => {
            await act(async () => {
                commands.syncExecuteCommand(SetWorksheetActiveOperation.id, { unitId, subUnitId: targetId });
            });
            await flushSelection();
            expect(workbook.getActiveSheet().getSheetId()).toBe(targetId);
            expect(onCancel).not.toHaveBeenCalled();
        };
        const pick = async (row: number) => {
            const skeleton = sheet.with(SheetSkeletonManagerService).getCurrentSkeleton()!;
            const cell = skeleton.getCellWithCoordByIndex(row, 1);
            const event = {
                offsetX: (cell.startX + cell.endX) / 2,
                offsetY: (cell.startY + cell.endY) / 2,
                button: 0,
                buttons: 1,
            } as IPointerEvent;
            await act(async () => {
                sheet.mainComponent!.onPointerDown$.emitEvent(event);
                sheet.scene.onPointerUp$.emitEvent(event);
            });
            await flushSelection();
        };
        const getButton = (label: string) => Array.from(container.querySelectorAll('button'))
            .find((item) => item.textContent === label)!;
        const finish = async (label: string) => {
            await act(async () => getButton(label).click());
            expect(onCancel).toHaveBeenCalledTimes(1);
            expect(workbook.getActiveSheet().getSheetId()).toBe(subUnitId);
            expect(model.getSubunitRules(unitId, targetId) ?? []).toEqual([]);
            return model.getSubunitRules(unitId, subUnitId) ?? [];
        };
        return { readFormulas, focus, switchSheet, pick, finish, getButton, workbook, model, onCancel, commands };
    }

    it.each(cases)('routes cross-sheet picks to the focused $rule.type editor', async ({ rule, expected }) => {
        const { readFormulas, focus, switchSheet, pick, finish, workbook } = await openRule(rule);
        const values = readFormulas();
        expect(values).toHaveLength(expected.length);
        for (const [index, formula] of expected.entries()) {
            await focus(index);
            expect(workbook.getActiveSheet().getSheetId()).toBe(subUnitId);
            await switchSheet();
            await pick(index + 1);
            values[index] = formula;
            expect(readFormulas()).toEqual(values);
        }

        if (expected.length > 1) {
            await focus(0);
            expect(workbook.getActiveSheet().getSheetId()).toBe(subUnitId);
            await switchSheet();
            await pick(4);
            values[0] = '=Other!B5';
            expect(readFormulas()).toEqual(values);
        }

        const rules = await finish('Submit');
        expect(rules).toMatchObject([{ ranges }]);
        expect(getRuleFormulas(rules[0])).toEqual(values);
    });

    it('exits on an ordinary sheet switch when the caret follows a complete formula', async () => {
        const { focus, commands, onCancel, workbook, model } = await openRule({ ...customFormula, value: '=AND(A1>0)' });
        await focus(0);
        await act(async () => {
            commands.syncExecuteCommand(SetWorksheetActiveOperation.id, { unitId, subUnitId: targetId });
        });
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(workbook.getActiveSheet().getSheetId()).toBe(targetId);
        expect(model.getSubunitRules(unitId, subUnitId) ?? []).toEqual([]);
    });

    it.each(['style', 'range'])('returns to the source before editing the %s after a cross-sheet pick', async (action) => {
        const { focus, switchSheet, pick, finish, workbook, onCancel } = await openRule(customFormula);
        await focus(0);
        await switchSheet();
        await pick(1);

        const control = container.querySelector(action === 'style' ? 'input[type="checkbox"]' : '.univerjs-icon-select-range-icon')!;
        await act(async () => {
            control.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        });
        expect(workbook.getActiveSheet().getSheetId()).toBe(subUnitId);
        expect(onCancel).not.toHaveBeenCalled();
        await act(async () => {
            control.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        if (action === 'range') {
            await pick(8);
            const confirm = Array.from(document.body.querySelectorAll('button'))
                .find((button) => button.textContent === formulaEnUS['sheets-formula-ui'].rangeSelector.confirm)!;
            await act(async () => confirm.click());
        }

        const rules = await finish('Submit');
        expect(rules).toMatchObject([{
            ranges: action === 'range' ? [{ startRow: 8, endRow: 8, startColumn: 1, endColumn: 1 }] : ranges,
            stopIfTrue: action === 'style',
        }]);
        expect(getRuleFormulas(rules[0])).toEqual(['=A1>Other!B2']);
    });

    it.each(['add', 'edit'])('keeps a rejected %s draft open for retry after a cross-sheet pick', async (action) => {
        const { focus, switchSheet, pick, getButton, onCancel, model, finish } = await openRule(customFormula, action === 'edit');
        const permissions = univer.__getInjector().get(IPermissionService);
        const stylePermission = new WorksheetSetCellStylePermission(unitId, subUnitId);
        await focus(0);
        await switchSheet();
        await pick(1);

        await act(async () => {
            permissions.updatePermissionPoint(stylePermission.id, false);
            getButton('Submit').click();
        });
        expect(onCancel).not.toHaveBeenCalled();
        const unchanged = model.getSubunitRules(unitId, subUnitId) ?? [];
        expect(unchanged.map((rule) => rule.rule)).toEqual(action === 'edit' ? [customFormula] : []);

        await act(async () => {
            permissions.updatePermissionPoint(stylePermission.id, true);
        });
        const rules = await finish('Submit');
        expect(rules).toHaveLength(1);
        expect(getRuleFormulas(rules[0])).toEqual(['=A1>Other!B2']);
    });

    it('returns to the source without saving when a cross-sheet pick is cancelled', async () => {
        const { focus, switchSheet, pick, finish } = await openRule(customFormula);
        await focus(0);
        await switchSheet();
        await pick(1);
        expect(await finish('Cancel')).toEqual([]);
    });

    it.each(['Cancel', 'Submit'])('closes on source hide and ignores a pending %s click', async (label) => {
        const { focus, switchSheet, pick, getButton, commands, onCancel, workbook, model } = await openRule(customFormula);
        await focus(0);
        await switchSheet();
        await pick(1);
        const button = getButton(label);

        await act(async () => {
            expect(commands.syncExecuteCommand(SetWorksheetHideCommand.id, { unitId, subUnitId })).toBe(true);
            expect(onCancel).toHaveBeenCalledTimes(1);
            // A click can still reach the editor before the parent unmounts it.
            button.click();
        });
        expect(workbook.getActiveSheet().getSheetId()).toBe(targetId);
        expect(model.getSubunitRules(unitId, subUnitId) ?? []).toEqual([]);
        expect(model.getSubunitRules(unitId, targetId) ?? []).toEqual([]);
    });
});

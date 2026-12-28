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

import { DEFAULT_STYLES, ICommandService } from '@univerjs/core';
import { InsertRowAfterCommand } from '@univerjs/sheets';
import { expect, it, vi } from 'vitest';
import { CFNumberOperator, CFValueType, DEFAULT_PADDING, DEFAULT_WIDTH } from '../../base/const';
import { IIconSetType } from '../../models/icon-map';
import { ConditionalFormattingFormulaService } from '../../services/conditional-formatting-formula.service';
import { addFormulaHighlight, addHighlight, createHeadlessCfTestBed } from './create-headless-cf-test-bed';

it('keeps evaluating the remaining workbook after closing and reopening a copy with the same sheet and rule IDs', async () => {
    const { univer, injector, api, workbook, active } = createHeadlessCfTestBed();
    try {
        active.getRange('A1:A2').setValues([[1], [2]]);
        addHighlight(active, 'A1:A2');
        addFormulaHighlight(active, '=A1>0', 'B1:B2');
        const snapshot = { ...workbook.save(), id: 'copy' };
        const copy = api.createWorkbook(snapshot);
        const formulas = injector.get(ConditionalFormattingFormulaService);
        const registration = () => formulas.getSubUnitFormulaMap('copy', 'active')?.getValues()[0];
        const before = registration();
        expect(before).toBeDefined();
        expect(active.getRange('A1').getBackground()).toBe('rgb(0,255,0)');
        expect(copy.getActiveSheet().getRange('A1').getBackground()).toBe('rgb(0,255,0)');

        expect(api.disposeUnit('copy')).toBe(true);
        expect(active.getRange('A1').getBackground()).toBe('rgb(0,255,0)');
        expect(active.getRange('A2').getBackground()).toBe('rgb(0,255,0)');
        expect(registration()).toBeUndefined();
        active.getRange('A1').setValue(0);
        await vi.waitFor(() => expect(active.getRange('A1').getBackground()).toBe(DEFAULT_STYLES.bg.rgb));
        expect(active.getRange('A2').getBackground()).toBe('rgb(0,255,0)');

        const reopened = api.createWorkbook(snapshot);
        expect(registration()).toBeDefined();
        expect(registration()?.formulaId).not.toBe(before?.formulaId);
        expect(reopened.getActiveSheet().getRange('A2').getBackground()).toBe('rgb(0,255,0)');
    } finally {
        univer.dispose();
    }
});

it.each([
    ['insertRowsBefore', 'A2'],
    ['insertColumnsBefore', 'B1'],
] as const)('%s inherits the ordinary background of the adjacent cell', (insert, address) => {
    const { univer, active, workbook } = createHeadlessCfTestBed();
    try {
        const source = active.getRange('A1');
        source.setValue(10).setBackground('#ff0000');
        addHighlight(active, 'A1');
        expect(source.getBackground()).toBe('rgb(0,255,0)');

        active[insert](1, 1);
        expect(active.getRange(address).getBackground()).toBe('#ff0000');
        workbook.undo().redo();
        active.clearConditionalFormatRules();
        expect(active.getRange(address).getBackground()).toBe('#ff0000');
    } finally {
        univer.dispose();
    }
});

it('applies the expanded rule to an inserted row only while its value matches', async () => {
    const { univer, active, injector } = createHeadlessCfTestBed();
    try {
        const source = active.getRange('A1');
        source.setValue(10);
        active.setActiveRange(source);
        addHighlight(active, 'A1:A2');
        expect(await injector.get(ICommandService).executeCommand(InsertRowAfterCommand.id)).toBe(true);

        const inserted = active.getRange('A2');
        inserted.setValue(5);
        await vi.waitFor(() => expect(inserted.getBackground()).toBe('rgb(0,255,0)'));
        inserted.setValue(0);
        await vi.waitFor(() => expect(inserted.getBackground()).toBe(DEFAULT_STYLES.bg.rgb));
    } finally {
        univer.dispose();
    }
});

it('reads the effective style, data bar and icon without changing raw cell data', () => {
    const { univer, active } = createHeadlessCfTestBed();
    try {
        const cell = active.getRange('A1');
        cell.setValue(10).setFontSize(12).setBackground('#ff0000');
        const raw = { ...active.getSheet().getCellRaw(0, 0) };
        addHighlight(active, 'A1');
        active.addConditionalFormattingRule(active.newConditionalFormattingRule().setDataBar({
            min: { type: CFValueType.num, value: 0 },
            max: { type: CFValueType.num, value: 20 },
            positiveColor: '#0000ff',
            nativeColor: '#ff0000',
            isShowValue: false,
        }).setRanges([cell.getRange()]).build());
        active.addConditionalFormattingRule(active.newConditionalFormattingRule().setIconSet({
            iconConfigs: [{ operator: CFNumberOperator.greaterThan, value: { type: CFValueType.num, value: 0 }, iconType: IIconSetType.threeArrows, iconId: '0' }],
            isShowValue: false,
        }).setRanges([cell.getRange()]).build());

        expect(cell.getBackground()).toBe('rgb(0,255,0)');
        expect(active.getSheet().getCell(0, 0)).toMatchObject({
            s: { fs: 12 },
            dataBar: { color: '#0000ff' },
            iconSet: { iconType: IIconSetType.threeArrows, iconId: '0' },
            fontRenderExtension: { isSkip: true, leftOffset: DEFAULT_PADDING + DEFAULT_WIDTH },
        });
        expect(active.getSheet().getCellRaw(0, 0)).toEqual(raw);
    } finally {
        univer.dispose();
    }
});

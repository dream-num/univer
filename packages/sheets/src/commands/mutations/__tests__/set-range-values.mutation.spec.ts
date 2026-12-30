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

import type { ICellData, IStyleData } from '@univerjs/core';
import {
    BooleanNumber,
    CellValueType,
    DEFAULT_NUMBER_FORMAT,
    DEFAULT_TEXT_FORMAT_EXCEL,
    HorizontalAlign,
    ICommandService,
    ObjectMatrix,
    Tools,
    VerticalAlign,
} from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISetRangeValuesMutationParams } from '../set-range-values.mutation';
import { prepareSetRangeValuesMutation, SetRangeValuesMutation } from '../set-range-values.mutation';
import { createCommandTestBed } from './create-command-test-bed';

describe('SetRangeValuesMutation preparation', () => {
    let bed: ReturnType<typeof createCommandTestBed>;
    beforeEach(() => {
        bed = createCommandTestBed();
        bed.get(ICommandService).registerCommand(SetRangeValuesMutation);
    });
    afterEach(() => bed.univer.dispose());

    it.each<IStyleData>([
        { ff: 'Calibri' },
        { fs: 16 },
        { ht: HorizontalAlign.CENTER },
        { vt: VerticalAlign.TOP },
        { cl: { rgb: '#112233' } },
        { tr: { a: 45 } },
        { stf: BooleanNumber.FALSE },
    ])('registers a repeated style change %j once per base, including replayed copies', (patch) => {
        const sheet = bed.sheet.getActiveSheet();
        const styles = bed.sheet.getStyles();
        const cells = sheet.getCellMatrix();
        styles.addCustomStyle('base', { it: BooleanNumber.TRUE });
        cells.setValue(0, 0, { s: 'base' });
        cells.setValue(0, 2, { s: 'base' });
        cells.setValue(0, 4, { s: 'base' });
        const change = { s: patch };
        const setValue = vi.spyOn(styles, 'setValue');
        const params: ISetRangeValuesMutationParams = {
            unitId: bed.sheet.getUnitId(),
            subUnitId: sheet.getSheetId(),
            cellValue: { 0: { 0: change, 1: change, 2: change, 3: Tools.deepClone(change), 4: Tools.deepClone(change) } },
        };

        expect(bed.get(ICommandService).syncExecuteCommand(SetRangeValuesMutation.id, params)).toBe(true);
        for (let col = 0; col < 5; col++) {
            const expected = col % 2 === 0 ? { it: BooleanNumber.TRUE, ...patch } : patch;
            expect(styles.getStyleByCell(sheet.getCellRaw(0, col))).toEqual(expected);
        }
        expect(setValue).toHaveBeenCalledTimes(2);
    });

    it('keeps decoration colors in sync when a replay mixes repeated and different font colors', () => {
        const sheet = bed.sheet.getActiveSheet();
        const styles = bed.sheet.getStyles();
        const underline = { s: BooleanNumber.TRUE };
        styles.addCustomStyle('base', { ul: underline });
        const colors = ['#112233', '#445566', '#112233'];
        const row: Record<number, ICellData> = {};
        colors.forEach((rgb, col) => {
            sheet.getCellMatrix().setValue(0, col, { s: 'base' });
            row[col] = { s: { cl: { rgb } } };
        });
        const params = { unitId: bed.sheet.getUnitId(), subUnitId: sheet.getSheetId(), cellValue: { 0: row } };

        expect(bed.get(ICommandService).syncExecuteCommand(SetRangeValuesMutation.id, JSON.parse(JSON.stringify(params)))).toBe(true);
        colors.forEach((rgb, col) => {
            expect(styles.getStyleByCell(sheet.getCellRaw(0, col))).toEqual({ cl: { rgb }, ul: { ...underline, cl: { rgb } } });
        });
        expect(styles.get('base')).toEqual({ ul: { s: BooleanNumber.TRUE } });
    });

    it('keeps mixed patches, rich text and values independent during a bulk style edit and replay', () => {
        const sheet = bed.sheet.getActiveSheet();
        const styles = bed.sheet.getStyles();
        const cells = sheet.getCellMatrix();
        const commands = bed.get(ICommandService);
        styles.addCustomStyle('base', { fs: 12, n: { pattern: '@' } });
        styles.addCustomStyle('other', { fs: 18 });
        const bold: ICellData = { s: { bl: 1 } };
        const params = {
            unitId: bed.sheet.getUnitId(),
            subUnitId: sheet.getSheetId(),
            cellValue: { 0: { 0: bold, 1: bold, 2: bold, 3: { s: { bl: 0 } }, 4: bold, 5: bold, 6: { s: null } } },
        };

        for (const edit of [params, JSON.parse(JSON.stringify(params))]) {
            cells.setValue(0, 0, { v: '001', t: CellValueType.FORCE_STRING, s: 'base' });
            cells.setValue(0, 1, { v: 2, t: CellValueType.NUMBER, f: '=1+1', s: 'other' });
            cells.setValue(0, 2, { v: '002', s: 'base' });
            cells.setValue(0, 3, { s: 'base' });
            cells.setValue(0, 4, { s: 'base', p: { id: 'rich', body: { dataStream: 'A\r\n' }, documentStyle: {} } });
            cells.setValue(0, 5, { s: { fs: 24 } });
            cells.setValue(0, 6, { s: 'base', v: 'text' });

            expect(commands.syncExecuteCommand(SetRangeValuesMutation.id, edit)).toBe(true);
            const styleAt = (col: number) => styles.getStyleByCell(sheet.getCellRaw(0, col));
            expect(sheet.getCellRaw(0, 0)).toMatchObject({ v: '001', t: CellValueType.FORCE_STRING });
            expect(sheet.getCellRaw(0, 1)).toMatchObject({ v: 2, t: CellValueType.NUMBER, f: '=1+1' });
            expect(styleAt(0)).toEqual({ fs: 12, n: { pattern: '@' }, bl: 1 });
            expect(styleAt(1)).toEqual({ fs: 18, bl: 1 });
            expect(sheet.getCellRaw(0, 2)).toEqual({ v: '002', t: CellValueType.STRING, s: sheet.getCellRaw(0, 0)?.s });
            expect(styleAt(3)?.bl).toBe(0);
            expect(sheet.getCellRaw(0, 4)?.p?.body?.textRuns).toMatchObject([{ st: 0, ed: 1, ts: { bl: 1 } }]);
            expect(styleAt(5)).toEqual({ fs: 24, bl: 1 });
            expect(sheet.getCellRaw(0, 6)?.s).toBeUndefined();
        }
    });

    it('releases only the replaced spill cache before calculation and restores it on undo', () => {
        const sheet = bed.sheet.getSheets()[0];
        const commands = bed.get(ICommandService);
        const cells = sheet.getCellMatrix();
        const ref = 'A1:D1';
        cells.setValue(0, 0, { f: '=SEQUENCE(1,4)', v: 1, ref });
        cells.setValue(0, 1, { v: 2, ref });
        cells.setValue(0, 2, { v: 3, ref });
        cells.setValue(0, 3, { v: 4, ref });
        const params = {
            unitId: bed.sheet.getUnitId(),
            subUnitId: sheet.getSheetId(),
            cellValue: { 0: { 0: { v: 1 }, 1: { v: 99 }, 2: { custom: { id: 2 } }, 3: { v: 5, ref } } },
        };
        const prepared = prepareSetRangeValuesMutation(cells, bed.sheet.getStyles(), params);
        expect(prepared.after[0][1]?.ref).toBeUndefined();
        expect(commands.syncExecuteCommand(SetRangeValuesMutation.id, params)).toBe(true);
        expect(sheet.getCellRaw(0, 1)).toEqual(prepared.after[0][1]);
        for (const col of [0, 2, 3]) {
            expect(sheet.getCellRaw(0, col)?.ref).toBe(ref);
        }
        expect(commands.syncExecuteCommand(SetRangeValuesMutation.id, { ...params, cellValue: prepared.before })).toBe(true);
        expect(sheet.getCellRaw(0, 1)).toMatchObject({ v: 2, ref });
    });

    it('drops the old spill ref on a cleared result without changing anchors or shared formulas', () => {
        const sheet = bed.sheet.getSheets()[0];
        const styles = bed.sheet.getStyles();
        const commands = bed.get(ICommandService);
        const address = { unitId: bed.sheet.getUnitId(), subUnitId: sheet.getSheetId() };
        const ref = 'A1:C1';
        const cells = sheet.getCellMatrix();
        cells.setValue(0, 0, { f: '=SEQUENCE(1,3)', v: 1, ref });
        cells.setValue(0, 1, { v: 2, ref, custom: { id: 1 } });
        cells.setValue(0, 2, { v: 3, ref });
        cells.setValue(0, 3, { v: 4, si: 'shared', ref: 'D1:D2' });
        const params = {
            ...address,
            cellValue: { 0: { 0: { v: null }, 1: { v: null }, 2: { v: null, ref: 'C1' }, 3: { v: null } } },
        };
        const prepared = prepareSetRangeValuesMutation(cells, styles, params);
        expect(prepared.after[0][1]).toEqual({ custom: { id: 1 } });
        expect(commands.syncExecuteCommand(SetRangeValuesMutation.id, params)).toBe(true);
        expect(sheet.getCellRaw(0, 0)?.ref).toBe(ref);
        expect(sheet.getCellRaw(0, 1)).toEqual(prepared.after[0][1]);
        expect(sheet.getCellRaw(0, 2)?.ref).toBe('C1');
        expect(sheet.getCellRaw(0, 3)?.ref).toBe('D1:D2');
        expect(commands.syncExecuteCommand(SetRangeValuesMutation.id, { ...address, cellValue: { 0: { 1: { v: 99 } } } })).toBe(true);
        expect(sheet.getCellRaw(0, 1)?.v).toBe(99);
        expect(sheet.getCellRaw(0, 1)?.ref).toBeUndefined();
    });

    it.each<{
        name: string;
        cell: ICellData;
        update: ICellData;
        expected: ICellData;
        isOverrideStyle?: boolean;
    }>([
        {
            name: 'numeric text with leading zeroes',
            cell: { v: '014', t: CellValueType.STRING },
            update: { s: { bg: { rgb: '#2C53F1' } } },
            expected: { v: '014', t: CellValueType.STRING },
        },
        {
            name: 'forced numeric text',
            cell: { v: '014', t: CellValueType.FORCE_STRING },
            update: { s: { bg: { rgb: '#2C53F1' } } },
            expected: { v: '014', t: CellValueType.FORCE_STRING },
        },
        {
            name: 'text-formatted numeric text',
            cell: { v: '014', t: CellValueType.STRING, s: { n: { pattern: DEFAULT_TEXT_FORMAT_EXCEL } } },
            update: { s: { bg: { rgb: '#2C53F1' } } },
            expected: { v: '014', t: CellValueType.STRING },
        },
        {
            name: 'boolean-looking text',
            cell: { v: 'TRUE', t: CellValueType.STRING },
            update: { s: { bg: { rgb: '#2C53F1' } } },
            expected: { v: 'TRUE', t: CellValueType.STRING },
        },
        {
            name: 'numeric text exceeding number precision',
            cell: { v: '9007199254740993', t: CellValueType.STRING },
            update: { s: { bg: { rgb: '#2C53F1' } } },
            expected: { v: '9007199254740993', t: CellValueType.STRING },
        },
        {
            name: 'number',
            cell: { v: 14, t: CellValueType.NUMBER },
            update: { s: { bg: { rgb: '#2C53F1' } } },
            expected: { v: 14, t: CellValueType.NUMBER },
        },
        {
            name: 'boolean',
            cell: { v: 1, t: CellValueType.BOOLEAN },
            update: { s: { bg: { rgb: '#2C53F1' } } },
            expected: { v: 1, t: CellValueType.BOOLEAN },
        },
        {
            name: 'inherited numeric format during a color update',
            cell: { v: '014', t: CellValueType.STRING, s: { n: { pattern: '0.00' } } },
            update: { s: { bg: { rgb: '#2C53F1' } } },
            expected: { v: '014', t: CellValueType.STRING },
        },
        {
            name: 'unchanged number format in a style patch',
            cell: { v: '014', t: CellValueType.STRING, s: { n: { pattern: '0.00' } } },
            update: { s: { bg: { rgb: '#2C53F1' }, n: { pattern: '0.00' } } },
            expected: { v: '014', t: CellValueType.STRING },
        },
        {
            name: 'unchanged number format in a replacement style',
            cell: { v: '014', t: CellValueType.STRING, s: { n: { pattern: '0.00' } } },
            update: { s: { bg: { rgb: '#2C53F1' }, n: { pattern: '0.00' } } },
            expected: { v: '014', t: CellValueType.STRING },
            isOverrideStyle: true,
        },
        {
            name: 'cleared color without a number format',
            cell: { v: '014', t: CellValueType.STRING, s: { bg: { rgb: '#2C53F1' } } },
            update: { s: null },
            expected: { v: '014', t: CellValueType.STRING },
        },
        {
            name: 'new untyped value',
            cell: { v: '014', t: CellValueType.STRING },
            update: { v: '015' },
            expected: { v: 15, t: CellValueType.NUMBER },
        },
        {
            name: 'explicit numeric type',
            cell: { v: '014', t: CellValueType.STRING },
            update: { t: CellValueType.NUMBER },
            expected: { v: 14, t: CellValueType.NUMBER },
        },
        {
            name: 'explicit text type',
            cell: { v: 14, t: CellValueType.NUMBER },
            update: { t: CellValueType.STRING },
            expected: { v: '14', t: CellValueType.STRING },
        },
        {
            name: 'cleared value',
            cell: { v: '014', t: CellValueType.STRING },
            update: { v: null },
            expected: {},
        },
        {
            name: 'new text format',
            cell: { v: 14, t: CellValueType.NUMBER },
            update: { s: { n: { pattern: DEFAULT_TEXT_FORMAT_EXCEL } } },
            expected: { v: '14', t: CellValueType.STRING },
        },
        {
            name: 'new numeric format',
            cell: { v: '014', t: CellValueType.STRING },
            update: { s: { n: { pattern: '0.00' } } },
            expected: { v: 14, t: CellValueType.NUMBER },
        },
        {
            name: 'text format replaced with a numeric format',
            cell: { v: '014', t: CellValueType.STRING, s: { n: { pattern: DEFAULT_TEXT_FORMAT_EXCEL } } },
            update: { s: { n: { pattern: '0.00' } } },
            expected: { v: 14, t: CellValueType.NUMBER },
        },
        {
            name: 'new general format',
            cell: { v: '014', t: CellValueType.STRING },
            update: { s: { n: { pattern: DEFAULT_NUMBER_FORMAT } } },
            expected: { v: 14, t: CellValueType.NUMBER },
        },
        {
            name: 'cleared numeric format',
            cell: { v: '014', t: CellValueType.STRING, s: { n: { pattern: '0.00' } } },
            update: { s: { n: null } },
            expected: { v: 14, t: CellValueType.NUMBER },
        },
        {
            name: 'cleared style with a numeric format',
            cell: { v: '014', t: CellValueType.STRING, s: { n: { pattern: '0.00' } } },
            update: { s: null },
            expected: { v: 14, t: CellValueType.NUMBER },
        },
        {
            name: 'replacement style removing a numeric format',
            cell: { v: '014', t: CellValueType.STRING, s: { n: { pattern: '0.00' } } },
            update: { s: { bg: { rgb: '#2C53F1' } } },
            expected: { v: 14, t: CellValueType.NUMBER },
            isOverrideStyle: true,
        },
        {
            name: 'cleared text format retaining the original text type',
            cell: { v: '014', t: CellValueType.STRING, s: { n: { pattern: DEFAULT_TEXT_FORMAT_EXCEL } } },
            update: { s: null },
            expected: { v: '014', t: CellValueType.STRING },
        },
        {
            name: 'replacement style removing a text format',
            cell: { v: '014', t: CellValueType.STRING, s: { n: { pattern: DEFAULT_TEXT_FORMAT_EXCEL } } },
            update: { s: { bg: { rgb: '#2C53F1' } } },
            expected: { v: '014', t: CellValueType.STRING },
            isOverrideStyle: true,
        },
        {
            name: 'forced text with a new numeric format',
            cell: { v: '014', t: CellValueType.FORCE_STRING },
            update: { s: { n: { pattern: '0.00' } } },
            expected: { v: '014', t: CellValueType.FORCE_STRING },
        },
    ])('prepares and applies $name without unintended value conversions', ({ cell, update, expected, isOverrideStyle }) => {
        const sheet = bed.sheet.getSheets()[0];
        const styles = bed.sheet.getStyles();
        const commandService = bed.get(ICommandService);
        const address = { unitId: bed.sheet.getUnitId(), subUnitId: sheet.getSheetId() };
        expect(commandService.syncExecuteCommand(SetRangeValuesMutation.id, {
            ...address,
            cellValue: { 0: { 0: Tools.deepClone(cell) } },
        })).toBe(true);
        const originalCell = Tools.deepClone(sheet.getCellRaw(0, 0));
        const originalStyles = Tools.deepClone(styles.toJSON());
        const params: ISetRangeValuesMutationParams = {
            ...address,
            cellValue: { 0: { 0: Tools.deepClone(update) } },
            isOverrideStyle,
        };
        const prepared = prepareSetRangeValuesMutation(sheet.getCellMatrix(), styles, params);
        expect(sheet.getCellRaw(0, 0)).toEqual(originalCell);
        expect(styles.toJSON()).toEqual(originalStyles);
        expect(prepared.after[0][0]?.v).toBe(expected.v);
        expect(prepared.after[0][0]?.t).toBe(expected.t);
        Object.entries(prepared.styles).forEach(([id, style]) => styles.addCustomStyle(id, style));
        expect(commandService.syncExecuteCommand(SetRangeValuesMutation.id, params)).toBe(true);
        expect(sheet.getCellRaw(0, 0) ?? null).toEqual(prepared.after[0][0]);
    });

    it('prepares native typed/formula/style changes without writing or leaking styles and matches native execution', () => {
        const sheet = bed.sheet.getSheets()[0];
        const styles = bed.sheet.getStyles();
        sheet.getCellMatrix().setValue(0, 0, { v: 4, t: CellValueType.NUMBER, f: '=2+2' });
        const originalCells = Tools.deepClone(sheet.getCellMatrix().getMatrix());
        const originalStyles = Tools.deepClone(styles.toJSON());
        const params: ISetRangeValuesMutationParams = { unitId: bed.sheet.getUnitId(), subUnitId: sheet.getSheetId(), cellValue: { 0: { 0: { v: '12', t: CellValueType.FORCE_STRING, f: null, s: { n: { pattern: '@' } } }, 1: { v: 3, f: '=1+2', t: CellValueType.NUMBER, s: { n: { pattern: '0.00' } } } } } };
        const prepared = prepareSetRangeValuesMutation(sheet.getCellMatrix(), styles, params);
        expect(sheet.getCellMatrix().getMatrix()).toEqual(originalCells);
        expect(styles.toJSON()).toEqual(originalStyles);
        expect(Object.keys(prepared.styles)).toHaveLength(2);
        Object.entries(prepared.styles).forEach(([id, style]) => styles.addCustomStyle(id, style));
        expect(bed.get(ICommandService).syncExecuteCommand(SetRangeValuesMutation.id, params)).toBe(true);
        expect(sheet.getCellMatrix().getMatrix()).toEqual(prepared.after);
        params.cellValue![0][0] = null;
        expect(prepared.after[0][0]).toMatchObject({ v: '12', t: CellValueType.FORCE_STRING });
    });

    it.each([
        { cell: null, source: { f: '=SUM(A1:B2)' }, accepts: false },
        { cell: { v: 42 }, source: { f: '=SUM(A1:B2)' }, accepts: false },
        { cell: { f: '=2', v: 2 }, source: { f: '=SUM(A1:B2)' }, accepts: false },
        { cell: { f: '=SUM(A1:B2)' }, source: { f: '=SUM(A1:B2)' }, accepts: true },
        { cell: { si: 'shared-1' }, source: { f: '', si: 'shared-1' }, accepts: true },
        { cell: { si: 'shared-2' }, source: { f: '', si: 'shared-1' }, accepts: false },
    ])('validates delayed formula writes during preparation and replay ($cell)', ({ cell, source, accepts }) => {
        const sheet = bed.sheet.getSheets()[0];
        const commandService = bed.get(ICommandService);
        const address = { unitId: bed.sheet.getUnitId(), subUnitId: sheet.getSheetId() };
        commandService.syncExecuteCommand(SetRangeValuesMutation.id, { ...address, cellValue: { 0: { 0: cell } } });
        const before = Tools.deepClone(sheet.getCellMatrix().getValue(0, 0));
        const params: ISetRangeValuesMutationParams = {
            ...address,
            cellValue: { 0: { 0: { v: 10, t: CellValueType.NUMBER } } },
            sourceFormulaData: { 0: { 0: source } },
        };
        const prepared = prepareSetRangeValuesMutation(sheet.getCellMatrix(), bed.sheet.getStyles(), params);
        commandService.syncExecuteCommand(SetRangeValuesMutation.id, JSON.parse(JSON.stringify(params)));
        if (accepts) {
            expect(prepared.after[0][0]).toMatchObject({ ...before, v: 10 });
            expect(sheet.getCellMatrix().getValue(0, 0)).toEqual(prepared.after[0][0]);
        } else {
            expect(prepared.before).toEqual({});
            expect(prepared.after).toEqual({});
            expect(prepared.styles).toEqual({});
            expect(sheet.getCellMatrix().getValue(0, 0)).toEqual(before);
        }
    });

    it('prepares clear and formula/style restoration using the same native normalization', () => {
        const sheet = bed.sheet.getSheets()[0];
        const styles = bed.sheet.getStyles();
        styles.addCustomStyle('number', { n: { pattern: '0.00' } });
        const initial = { v: 3, t: CellValueType.NUMBER, f: '=1+2', s: 'number', custom: { tag: 'keep' } };
        sheet.getCellMatrix().setValue(0, 0, initial);
        const clear: ISetRangeValuesMutationParams = { unitId: bed.sheet.getUnitId(), subUnitId: sheet.getSheetId(), cellValue: { 0: { 0: null } } };
        const forward = prepareSetRangeValuesMutation(sheet.getCellMatrix(), styles, clear);
        const restore = { ...clear, cellValue: forward.before };
        const inverse = prepareSetRangeValuesMutation(new ObjectMatrix(forward.after), styles, restore);
        expect(forward.after).toEqual({ 0: { 0: null } });
        expect(inverse.after).toEqual({ 0: { 0: initial } });
        expect(inverse.styles).toEqual({});
        expect(bed.get(ICommandService).syncExecuteCommand(SetRangeValuesMutation.id, clear)).toBe(true);
        expect(bed.get(ICommandService).syncExecuteCommand(SetRangeValuesMutation.id, restore)).toBe(true);
        expect(sheet.getCellMatrix().getValue(0, 0)).toEqual(initial);
    });
});

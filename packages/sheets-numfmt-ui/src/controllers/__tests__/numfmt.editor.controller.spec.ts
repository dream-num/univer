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

import type { ICellData, IWorkbookData, Workbook } from '@univerjs/core';
import {
    CellModeEnum,
    CellValueType,
    excelDateSerial,
    ICommandService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    RedoCommand,
    Tools,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    AFTER_CELL_EDIT,
    BEFORE_CELL_EDIT,
    INumfmtService,
    NumfmtService,
    RemoveNumfmtMutation,
    SetNumfmtMutation,
    SetRangeValuesCommand,
    SetRangeValuesMutation,
    SetSelectionsOperation,
    SetWorksheetActiveOperation,
    SheetInterceptorService,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import { SheetsNumfmtCellContentController } from '@univerjs/sheets-numfmt';
import { getMatrixPlainText, IEditorBridgeService } from '@univerjs/sheets-ui';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NumfmtEditorController } from '../numfmt.editor.controller';
import { createTestBed } from './test.util';

describe('NumfmtEditorController explicit command targets', () => {
    let univer: Univer;

    beforeEach(() => {
        univer = new Univer();
        const injector = univer.__getInjector();
        injector.add([INumfmtService, { useClass: NumfmtService }]);
        injector.add([SheetInterceptorService]);
        injector.add([SheetsSelectionsService]);
        injector.add([SheetsNumfmtCellContentController]);
        injector.add([NumfmtEditorController]);
        const locale = injector.get(LocaleService);
        locale.load({ [LocaleType.EN_US]: {} });
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        const commands = injector.get(ICommandService);
        for (const command of [
            SetRangeValuesCommand,
            SetRangeValuesMutation,
            SetNumfmtMutation,
            RemoveNumfmtMutation,
            SetSelectionsOperation,
            SetWorksheetActiveOperation,
        ]) {
            commands.registerCommand(command);
        }
    });

    afterEach(() => univer.dispose());

    for (const current of ['none', 'peer', 'other-worksheet'] as const) {
        for (const formatted of [false, true]) {
            it(`writes ${formatted ? 'parsed percentage' : 'plain numeric data'} with ${current} current and preserves history`, async () => {
                const injector = univer.__getInjector();
                const instances = injector.get(IUniverInstanceService);
                const peer = instances.createUnit<IWorkbookData, Workbook>(
                    UniverInstanceType.UNIVER_SHEET,
                    workbookData('peer'),
                    { makeCurrent: false }
                );
                const child = instances.createUnit<IWorkbookData, Workbook>(
                    UniverInstanceType.UNIVER_SHEET,
                    workbookData('child'),
                    { makeCurrent: false }
                );
                if (current !== 'none') {
                    instances.setCurrentUnitForType(current === 'peer' ? 'peer' : 'child');
                }
                injector.get(NumfmtEditorController);
                const worksheet = child.getSheetBySheetId('sheet2')!;
                const before = Tools.deepClone(worksheet.getCellRaw(0, 0));
                const peerBefore = Tools.deepClone(peer.getSnapshot());
                const otherSheetBefore = Tools.deepClone(child.getSheetBySheetId('sheet1')!.getSnapshot());
                let value: ICellData = { v: 42 };
                if (formatted) {
                    const interceptor = injector.get(SheetInterceptorService).writeCellInterceptor;
                    value = interceptor.fetchThroughInterceptors(AFTER_CELL_EDIT)({ v: '50%' }, {
                        workbook: child,
                        worksheet,
                        unitId: 'child',
                        subUnitId: 'sheet2',
                        row: 0,
                        col: 0,
                        origin: before,
                    })!;
                }
                const commands = injector.get(ICommandService);
                expect(await commands.executeCommand(SetRangeValuesCommand.id, {
                    unitId: 'child',
                    subUnitId: 'sheet2',
                    range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
                    value,
                })).toBe(true);
                expect(worksheet.getCellRaw(0, 0)?.v).toBe(formatted ? 0.5 : 42);
                const pattern = injector.get(INumfmtService).getValue('child', 'sheet2', 0, 0)?.pattern;
                expect(pattern).toBe(formatted ? '0%' : undefined);
                expect(peer.getSnapshot()).toEqual(peerBefore);
                expect(child.getSheetBySheetId('sheet1')!.getSnapshot()).toEqual(otherSheetBefore);

                instances.focusUnit('child');
                expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
                expect(worksheet.getCellRaw(0, 0)?.v).toBe(before?.v);
                expect(injector.get(INumfmtService).getValue('child', 'sheet2', 0, 0)?.pattern).toBeUndefined();
                expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
                expect(worksheet.getCellRaw(0, 0)?.v).toBe(formatted ? 0.5 : 42);
                expect(injector.get(INumfmtService).getValue('child', 'sheet2', 0, 0)?.pattern).toBe(pattern);
                expect(peer.getSnapshot()).toEqual(peerBefore);
                expect(child.getSheetBySheetId('sheet1')!.getSnapshot()).toEqual(otherSheetBefore);
            });
        }
    }

    it('writes accounting negatives without inventing a number format', async () => {
        const injector = univer.__getInjector();
        const instances = injector.get(IUniverInstanceService);
        const workbook = instances.createUnit<IWorkbookData, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            workbookData('paren'),
            { makeCurrent: true }
        );
        injector.get(NumfmtEditorController);
        const worksheet = workbook.getSheetBySheetId('sheet2')!;
        const commands = injector.get(ICommandService);
        const interceptor = injector.get(SheetInterceptorService).writeCellInterceptor;
        const numfmt = injector.get(INumfmtService);

        const cases: Array<{ input: string; value: number | string; pattern?: string }> = [
            { input: '(5)', value: -5 },
            { input: '(1,000)', value: -1000, pattern: '#,##0' },
            { input: '($1,000)', value: -1000, pattern: '$#,##0' },
            { input: '(5', value: '(5' },
            { input: '(+5)', value: '(+5)' },
        ];

        for (const [row, testCase] of cases.entries()) {
            const value = interceptor.fetchThroughInterceptors(AFTER_CELL_EDIT)({ v: testCase.input }, {
                workbook,
                worksheet,
                unitId: 'paren',
                subUnitId: 'sheet2',
                row,
                col: 0,
                origin: worksheet.getCellRaw(row, 0),
            })!;

            expect(await commands.executeCommand(SetRangeValuesCommand.id, {
                unitId: 'paren',
                subUnitId: 'sheet2',
                range: { startRow: row, endRow: row, startColumn: 0, endColumn: 0 },
                value,
            })).toBe(true);

            expect(worksheet.getCellRaw(row, 0)?.v).toBe(testCase.value);
            expect(numfmt.getValue('paren', 'sheet2', row, 0)?.pattern).toBe(testCase.pattern);
        }
    });
});

function workbookData(id: string): IWorkbookData {
    return {
        id,
        name: id,
        appVersion: 'test',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: ['sheet1', 'sheet2'],
        sheets: {
            sheet1: { id: 'sheet1', name: 'Other', cellData: { 0: { 0: { v: 7 } } } },
            sheet2: { id: 'sheet2', name: 'Target', cellData: { 0: { 0: { v: 11 } } } },
        },
    };
}

describe('NumfmtEditorController cell input', () => {
    let testBed: ReturnType<typeof createTestBed>;

    afterEach(() => testBed.univer.dispose());

    function setup(locale = 'en-US', v = 0, pattern?: string) {
        const data = { ...workbookData('test'), locale };
        testBed = createTestBed(data, [
            [NumfmtEditorController],
            [SheetsNumfmtCellContentController],
            [IEditorBridgeService, { useValue: {} }],
        ]);
        const { get, unitId, subUnitId } = testBed;
        const service = get(LocaleService);
        service.load({ [locale]: {} });
        service.setLocale(locale);
        service.setDirection('ltr');
        get(NumfmtEditorController);
        const workbook = get(IUniverInstanceService).getUnit<Workbook>(unitId)!;
        const worksheet = workbook.getSheetBySheetId(subUnitId)!;
        worksheet.getCellMatrix().setValue(0, 0, { v, t: CellValueType.NUMBER });
        if (pattern) {
            get(INumfmtService).setValues(unitId, subUnitId, [{
                ranges: [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }],
                pattern,
            }]);
        }
        const origin = worksheet.getCellRaw(0, 0);
        const context = { workbook, worksheet, unitId, subUnitId, row: 0, col: 0, origin };
        const interceptor = get(SheetInterceptorService).writeCellInterceptor;
        return {
            worksheet,
            start: () => interceptor.fetchThroughInterceptors(BEFORE_CELL_EDIT)(worksheet.getCell(0, 0), context),
            finish: (value: ICellData) => interceptor.fetchThroughInterceptors(AFTER_CELL_EDIT)(value, context),
        };
    }

    it.each([
        ['nl-NL', '#,##0.00', 12.5, '12,5', '12,6', 12.6],
        ['fr-CA', '0.00', 12.5, '12,5', '12,6', 12.6],
        ['nl-NL', undefined, 12.5, '12,5', '12,6', 12.6],
        ['nl-NL', 'General', 12.5, '12,5', '12,6', 12.6],
        ['nl-NL', '0.0%', 0.125, '12,5%', '12,6%', 0.126],
    ])('keeps the decimal separator consistent during a %s edit of %s', (locale, pattern, v, shown, edit, expected) => {
        const { start, finish } = setup(locale, v, pattern);
        expect(start()?.v).toBe(shown);
        expect(finish({ v: edit })?.v).toBe(expected);
    });

    it.each([
        ['$#,##0;(#,##0)', 0, '$0', 0],
        ['[>0]"A";[<0]"B";"B"', 1, 'A', 1],
        ['h:mm', 0, '0:00', '0:00:00'],
        ['0.00%', 1.001234567, '100.12%', '100.1234567%'],
    ])('edits the underlying value of %s without display rounding', (pattern, v, display, expected) => {
        const { worksheet, start } = setup('en-US', v, pattern);
        expect(worksheet.getCell(0, 0)).toMatchObject({ v: display, t: CellValueType.NUMBER });
        const editor = start();
        expect(editor).toMatchObject({ v: expected, t: CellValueType.NUMBER });
        if (pattern === '0.00%') expect(editor?.isPercentFormat).toBe(true);
    });

    it.each([
        ['0.00%', 1.001234567, '35%', 0.35],
        ['0.00%', 1.001234567, '0.35%', 0.0035],
        ['h:mm', 2, '12:33:22', 2.523171296296296],
    ])('applies %s edits without losing hidden components', (pattern, original, content, expected) => {
        const { finish } = setup('en-US', original, pattern);
        expect(finish({ v: content, t: CellValueType.NUMBER })?.v).toBe(expected);
    });

    it.each([
        ['123456789123456789', '123456789123456789', CellValueType.FORCE_STRING],
        ['1212121212121212.2345', '1212121212121212.2345', CellValueType.FORCE_STRING],
        ['1212121212121212', 1212121212121212, CellValueType.NUMBER],
        ['1e3', 1000, CellValueType.NUMBER],
        ['001', 1, CellValueType.NUMBER],
        ['+123.', 123, CellValueType.NUMBER],
        ['5 A', 0.2083333333333333, CellValueType.NUMBER],
        ['2/3', excelDateSerial(new Date(Date.UTC(new Date().getUTCFullYear(), 1, 3))), CellValueType.NUMBER],
        ['$1000', 1000, CellValueType.NUMBER],
    ])('preserves the value and precision of %s', (v, expected, t) => {
        const { finish } = setup();
        expect(finish({ v })).toMatchObject({ v: expected, t });
    });

    it.each(['5A', '1 23', '1000,', '1000,1.00'])('keeps malformed numeric input %s as text', (v) => {
        const { finish } = setup();
        expect(finish({ v })?.v).toBe(v);
    });

    it('converts a styled date to a serial and retains list formatting on numeric text', () => {
        const { finish } = setup();
        const date = finish({ p: {
            id: 'date',
            documentStyle: {},
            body: {
                dataStream: '2022-11-11\r\n',
                textRuns: [{ st: 0, ed: 2, ts: { fs: 11 } }, { st: 2, ed: 10, ts: { fs: 11, bl: 1 } }],
                paragraphs: [{ startIndex: 10, paragraphId: 'date' }],
            },
        } });
        expect(date?.v).toBe(44876);
        expect(date?.s).toBeFalsy();
        expect(date?.p).toBeFalsy();
        const p = {
            id: 'list',
            documentStyle: {},
            body: {
                dataStream: '123123123\r\n',
                textRuns: [{ st: 0, ed: 9, ts: { fs: 11 } }],
                paragraphs: [{
                    startIndex: 9,
                    paragraphId: 'item',
                    bullet: { nestingLevel: 0, textStyle: { fs: 20 }, listType: 'CHECK_LIST', listId: 'list' },
                }],
            },
        };
        const list = finish({ p, v: null });
        expect(list?.p).toEqual(p);
        expect(list?.v).toBeFalsy();
    });

    it('exposes the formatted date to the clipboard and the full date to the editor', () => {
        const { worksheet, start } = setup('en-US', 44876, 'yyyy-mm-dd');
        worksheet.getCellMatrix().setValue(0, 1, { p: {
            id: 'rich',
            documentStyle: {},
            body: {
                dataStream: 'univer\r\n',
                textRuns: [{ st: 0, ed: 1, ts: { fs: 11 } }, { st: 1, ed: 4, ts: { fs: 28 } }, { st: 4, ed: 6, ts: { fs: 11 } }],
                paragraphs: [{ startIndex: 6, paragraphId: 'rich' }],
            },
        } });
        expect(getMatrixPlainText(worksheet.getMatrixWithMergedCells(0, 0, 0, 1, CellModeEnum.Both))).toBe('2022-11-11\tuniver');
        expect(start()?.v).toBe('2022-11-11');
    });
});

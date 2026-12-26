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

import type { IColorStyle, Injector, IStyleData, ITextDecoration, ITextRotation, Univer, Workbook } from '@univerjs/core';
import {
    BooleanNumber,
    CellValueType,
    DEFAULT_TEXT_FORMAT_EXCEL,
    FontItalic,
    FontWeight,
    HorizontalAlign,
    ICommandService,
    IUniverInstanceService,
    RANGE_TYPE,
    RedoCommand,
    UndoCommand,
    UniverInstanceType,
    VerticalAlign,
    WrapStrategy,
} from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ISetStyleCommandParams } from '../set-style.command';
import { SheetsSelectionsService } from '../../../services/selections/selection.service';
import {
    ConditionalFormattingInterceptorId,
    INTERCEPTOR_POINT,
} from '../../../services/sheet-interceptor/interceptor-const';
import { SheetInterceptorService } from '../../../services/sheet-interceptor/sheet-interceptor.service';
import { InsertSheetMutation } from '../../mutations/insert-sheet.mutation';
import { SetRangeValuesMutation } from '../../mutations/set-range-values.mutation';
import { InsertSheetCommand } from '../insert-sheet.command';
import {
    SetBackgroundColorCommand,
    SetBoldCommand,
    SetFontFamilyCommand,
    SetFontSizeCommand,
    SetHorizontalTextAlignCommand,
    SetItalicCommand,
    SetOverlineCommand,
    SetShrinkToFitCommand,
    SetStrikeThroughCommand,
    SetStyleCommand,
    SetTextColorCommand,
    SetTextRotationCommand,
    SetTextWrapCommand,
    SetUnderlineCommand,
    SetVerticalTextAlignCommand,
} from '../set-style.command';
import { createCommandTestBed } from './create-command-test-bed';

describe("Test commands used for updating cells' styles", () => {
    let univer: Univer;
    let get: Injector['get'];
    let commandService: ICommandService;

    beforeEach(() => {
        const testBed = createCommandTestBed();
        univer = testBed.univer;
        get = testBed.get;

        commandService = get(ICommandService);
        commandService.registerCommand(SetBoldCommand);
        commandService.registerCommand(SetItalicCommand);
        commandService.registerCommand(SetUnderlineCommand);
        commandService.registerCommand(SetStrikeThroughCommand);
        commandService.registerCommand(SetOverlineCommand);
        commandService.registerCommand(SetFontSizeCommand);
        commandService.registerCommand(SetFontFamilyCommand);
        commandService.registerCommand(SetTextColorCommand);
        commandService.registerCommand(SetBackgroundColorCommand);
        commandService.registerCommand(SetVerticalTextAlignCommand);
        commandService.registerCommand(SetHorizontalTextAlignCommand);
        commandService.registerCommand(SetTextWrapCommand);
        commandService.registerCommand(SetShrinkToFitCommand);
        commandService.registerCommand(SetTextRotationCommand);
        commandService.registerCommand(SetStyleCommand);
        commandService.registerCommand(SetRangeValuesMutation);
        commandService.registerCommand(InsertSheetCommand);
        commandService.registerCommand(InsertSheetMutation);
    });

    afterEach(() => univer.dispose());

    it('toggles direct text formatting independently of an active conditional format', () => {
        const sheet = get(IUniverInstanceService).getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)!.getSheetBySheetId('sheet1')!;
        const range = { startRow: 8, endRow: 8, startColumn: 0, endColumn: 0 };
        get(SheetsSelectionsService).setSelections([{
            range,
            style: null,
            primary: { ...range, actualRow: 8, actualColumn: 0, isMerged: false, isMergedMainCell: false },
        }]);
        const rule = get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            id: ConditionalFormattingInterceptorId,
            handler: (cell, _context, next) => next({ ...cell, s: { bl: BooleanNumber.TRUE, ul: { s: BooleanNumber.TRUE } } }),
        });
        expect(sheet.getCellStyle(8, 0)?.bl).toBe(BooleanNumber.TRUE);
        expect(commandService.syncExecuteCommand(SetBoldCommand.id)).toBe(true);
        expect(commandService.syncExecuteCommand(SetUnderlineCommand.id)).toBe(true);
        rule.dispose();
        expect(sheet.getCellStyle(8, 0)?.bl).toBe(BooleanNumber.TRUE);
        expect(sheet.getCellStyle(8, 0)?.ul?.s).toBe(BooleanNumber.TRUE);
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(sheet.getCellStyle(8, 0)?.ul?.s).not.toBe(BooleanNumber.TRUE);
    });

    it('turns off bold when every rich-text run is already bold without a cell-level style', () => {
        const sheet = get(IUniverInstanceService).getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)!.getSheetBySheetId('sheet1')!;
        const range = { startRow: 8, endRow: 8, startColumn: 0, endColumn: 0 };
        const body = { dataStream: 'abc\r\n', textRuns: [{ st: 0, ed: 3, ts: { bl: 1 } }] };
        expect(commandService.syncExecuteCommand(SetRangeValuesMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            cellValue: { 8: { 0: { p: { body } } } },
        })).toBe(true);
        get(SheetsSelectionsService).setSelections([{
            range,
            style: null,
            primary: { ...range, actualRow: 8, actualColumn: 0, isMerged: false, isMergedMainCell: false },
        }]);
        expect(sheet.getRange(8, 0).getFontWeight()).toBe(FontWeight.BOLD);
        expect(commandService.syncExecuteCommand(SetBoldCommand.id)).toBe(true);
        expect(sheet.getRange(8, 0).getFontWeight()).toBe(FontWeight.NORMAL);
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(sheet.getRange(8, 0).getFontWeight()).toBe(FontWeight.BOLD);
    });

    it('routes part of a style edit before writing and keeps the replacement in the same history item', () => {
        const book = get(IUniverInstanceService).getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)!;
        const sheet = book.getSheetBySheetId('sheet1')!;
        const range = { startRow: 8, endRow: 8, startColumn: 0, endColumn: 1 };
        const mutation = (v: number | null) => ({
            id: SetRangeValuesMutation.id,
            params: { unitId: 'test', subUnitId: 'sheet1', cellValue: { 8: { 2: { v } } } },
        });
        const read = () => [0, 1].map((col) => book.getStyles().get(sheet.getCellRaw(8, col)?.s)?.bl);
        const before = read();
        const hook = get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.RANGE_STYLE, {
            handler: (edit, _context, next) => {
                if (!edit?.cellValue) return null;
                const cellValue = { 8: { 0: edit.cellValue[8][0] } };
                return next({ cellValue, redos: [mutation(12)], undos: [mutation(null)] });
            },
        });
        const apply = () => commandService.syncExecuteCommand(SetStyleCommand.id, { range, style: { type: 'bl', value: 1 } });
        expect(apply()).toBe(true);
        expect(read()).toEqual([1, before[1]]);
        expect(sheet.getCellRaw(8, 2)?.v).toBe(12);
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(read()).toEqual(before);
        expect(sheet.getCellRaw(8, 2)?.v ?? null).toBeNull();
        expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(sheet.getCellRaw(8, 2)?.v).toBe(12);
        hook.dispose();
        expect(apply()).toBe(true);
        expect(read()).toEqual([1, 1]);
    });

    it.each([false, true])('restores completed edits after auto-height rejection with a change detector: %s', (tracked) => {
        const book = get(IUniverInstanceService).getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)!;
        const sheet = book.getSheetBySheetId('sheet1')!;
        const range = { startRow: 8, endRow: 8, startColumn: 0, endColumn: 2 };
        const mutation = (v: number | null) => ({
            id: SetRangeValuesMutation.id,
            params: { unitId: 'test', subUnitId: 'sheet1', cellValue: { 8: { 1: { v } } } },
        });
        const read = () => [sheet.getCellStyle(8, 0)?.fs, sheet.getCellRaw(8, 1)?.v ?? null];
        const before = read();
        const previous = { ...range, startColumn: 4, endColumn: 4 };
        expect(commandService.syncExecuteCommand(SetStyleCommand.id, { range: previous, style: { type: 'it', value: 1 } })).toBe(true);
        const provider = mutation(42);
        const service = get(SheetInterceptorService);
        service.intercept(INTERCEPTOR_POINT.RANGE_STYLE, {
            handler: (edit, _context, next) => edit?.cellValue && next({
                cellValue: { 8: { 0: edit.cellValue[8][0] } },
                redos: [provider],
                undos: [mutation(null)],
                hasChanged: tracked ? new Map([[provider, () => sheet.getCellRaw(8, 1)?.v === 42]]) : undefined,
            }),
        });
        const height = mutation(99);
        const hook = service.interceptAutoHeight({ getMutations: () => ({ redos: [height], undos: [] }) });
        const veto = commandService.beforeCommandExecuted((command) => {
            if (command.params === height.params) throw new Error('Rejected auto-height');
        });
        const apply = () => commandService.syncExecuteCommand(SetStyleCommand.id, { range, style: { type: 'fs', value: 41 } });
        expect(apply()).toBe(false);
        veto.dispose();
        hook.dispose();
        expect(read()).toEqual(before);
        expect(apply()).toBe(true);
        expect(read()).toEqual([41, 42]);
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(read()).toEqual(before);
        expect(sheet.getCellStyle(8, 4)?.it).toBe(1);
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(sheet.getCellStyle(8, 4)?.it).not.toBe(1);
    });

    it('recovers only the surviving part of a rejected multi-provider style edit', () => {
        const book = get(IUniverInstanceService).getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)!;
        const sheet = book.getSheetBySheetId('sheet1')!;
        const range = { startRow: 8, endRow: 8, startColumn: 0, endColumn: 2 };
        const mutation = (col: number, v: number | null) => ({
            id: SetRangeValuesMutation.id,
            params: { unitId: 'test', subUnitId: 'sheet1', cellValue: { 8: { [col]: { v } } } },
        });
        const first = mutation(1, 41);
        const second = mutation(2, 42);
        const restoreFirst = mutation(1, null);
        const read = () => [
            sheet.getCellStyle(8, 0)?.bl,
            sheet.getCellRaw(8, 1)?.v ?? null,
            sheet.getCellRaw(8, 2)?.v ?? null,
        ];
        const before = read();
        get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.RANGE_STYLE, {
            handler: (edit, _context, next) => edit?.cellValue && next({
                cellValue: { 8: { 0: edit.cellValue[8][0] } },
                redos: [first, second],
                undos: [mutation(2, null), restoreFirst],
                hasChanged: new Map([
                    [first, () => sheet.getCellRaw(8, 1)?.v === 41],
                    [second, () => sheet.getCellRaw(8, 2)?.v === 42],
                ]),
            }),
        });
        const veto = commandService.beforeCommandExecuted((command) => {
            if (command.params === second.params || command.params === restoreFirst.params) {
                throw new Error('Rejected provider mutation');
            }
        });
        expect(commandService.syncExecuteCommand(SetStyleCommand.id, { range, style: { type: 'bl', value: 1 } })).toBe(false);
        veto.dispose();
        expect(read()).toEqual([before[0], 41, before[2]]);
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(read()).toEqual(before);
        expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(read()).toEqual([before[0], 41, before[2]]);
    });

    it.each<{
        name: string;
        commandId: string;
        params?: { value: string };
        style: IStyleData;
    }>([
        {
            name: 'background color',
            commandId: SetBackgroundColorCommand.id,
            params: { value: '#2C53F1' },
            style: { bg: { rgb: '#2C53F1' } },
        },
        {
            name: 'bold',
            commandId: SetBoldCommand.id,
            style: { bl: BooleanNumber.TRUE },
        },
        {
            name: 'text color',
            commandId: SetTextColorCommand.id,
            params: { value: '#2C53F1' },
            style: { cl: { rgb: '#2C53F1' } },
        },
    ])('preserves numeric text through $name, undo/redo and snapshot reload', async ({ commandId, params, style }) => {
        const workbook = get(IUniverInstanceService).getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)!;
        const worksheet = workbook.getSheetBySheetId('sheet1')!;
        const unitId = workbook.getUnitId();
        const subUnitId = worksheet.getSheetId();
        const cellValue = {
            0: { 0: { v: '014', t: CellValueType.STRING } },
            1: { 0: { v: '014', t: CellValueType.FORCE_STRING } },
            2: { 0: { v: '014', t: CellValueType.STRING, s: { n: { pattern: DEFAULT_TEXT_FORMAT_EXCEL } } } },
        };
        expect(commandService.syncExecuteCommand(SetRangeValuesMutation.id, { unitId, subUnitId, cellValue })).toBe(true);
        get(SheetsSelectionsService).addSelections([{
            range: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 0, rangeType: RANGE_TYPE.NORMAL },
            primary: {
                startRow: 0,
                endRow: 0,
                startColumn: 0,
                endColumn: 0,
                actualRow: 0,
                actualColumn: 0,
                isMerged: false,
                isMergedMainCell: false,
            },
            style: null,
        }]);
        const readCells = (targetWorkbook: Workbook) => [0, 1, 2].map((row) => {
            const cell = targetWorkbook.getSheetBySheetId(subUnitId)!.getCellRaw(row, 0);
            return { ...cell, s: targetWorkbook.getStyles().getStyleByCell(cell) ?? null };
        });
        const before = readCells(workbook);
        const after = before.map((cell) => ({ ...cell, s: { ...cell.s, ...style } }));
        expect(await commandService.executeCommand(commandId, params)).toBe(true);
        expect(readCells(workbook)).toEqual(after);
        expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
        expect(readCells(workbook)).toEqual(before);
        expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
        expect(readCells(workbook)).toEqual(after);

        const restored = createCommandTestBed(workbook.save());
        try {
            expect(readCells(restored.sheet)).toEqual(after);
        } finally {
            restored.univer.dispose();
        }
    });

    it('set array of style', async () => {
        const range = { startRow: 1, startColumn: 1, endColumn: 3, endRow: 3, rangeType: RANGE_TYPE.NORMAL };

        function getFontColor(row: number, col: number) {
            return get(IUniverInstanceService)
                .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)!
                .getSheetBySheetId('sheet1')!
                .getRange(row, col)
                .getFontColor();
        }

        const defaultColor = '#000000';
        const color1 = '#aaa';
        const color2 = '#bbb';
        const color3 = '#ccc';
        const commandParams: ISetStyleCommandParams<IColorStyle[][]> = {
            range,
            /** Set style by array */
            style: {
                type: 'cl',
                value: [
                    [{ rgb: color1 }, { rgb: color1 }, { rgb: color1 }],
                    [{ rgb: color2 }, { rgb: color2 }, { rgb: color2 }],
                    [{ rgb: color3 }, { rgb: color3 }, { rgb: color3 }],
                ],
            },
        };
        expect(await commandService.executeCommand(SetStyleCommand.id, commandParams)).toBeTruthy();
        expect(getFontColor(0, 0)).toBe(defaultColor);
        expect(getFontColor(1, 1)).toBe(color1);
        expect(getFontColor(2, 1)).toBe(color2);
        expect(getFontColor(3, 1)).toBe(color3);
        // undo
        expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
        expect(getFontColor(1, 1)).toBe(defaultColor);
        expect(getFontColor(2, 1)).toBe(defaultColor);
        expect(getFontColor(3, 1)).toBe(defaultColor);
        // redo
        expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
        expect(getFontColor(1, 1)).toBe(color1);
        expect(getFontColor(2, 1)).toBe(color2);
        expect(getFontColor(3, 1)).toBe(color3);
    });

    describe('bold', () => {
        describe('correct situations', () => {
            it('will toggle bold style when there is a selected range', async () => {
                const selectionManagerService = get(SheetsSelectionsService);
                selectionManagerService.addSelections([
                    {
                        range: { startRow: 0, startColumn: 0, endColumn: 0, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                        primary: {
                            startRow: 0,
                            startColumn: 0,
                            endColumn: 0,
                            endRow: 0,
                            actualColumn: 0,
                            actualRow: 0,
                            isMerged: false,
                            isMergedMainCell: false,
                        },
                        style: null,
                    },
                ]);

                function getFontBold(): FontWeight | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getFontWeight();
                }

                expect(await commandService.executeCommand(SetBoldCommand.id)).toBeTruthy();
                expect(getFontBold()).toBe(FontWeight.BOLD);
                expect(await commandService.executeCommand(SetBoldCommand.id)).toBeTruthy();
                expect(getFontBold()).toBe(FontWeight.NORMAL);
                // undo
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(getFontBold()).toBe(FontWeight.BOLD);
                // redo
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(getFontBold()).toBe(FontWeight.NORMAL);
            });
        });

        describe('fault situations', () => {
            it('will not apply when there is no selected ranges', async () => {
                const result = await commandService.executeCommand(SetBoldCommand.id);
                expect(result).toBeFalsy();
            });
        });
    });

    describe('italic', () => {
        describe('correct situations', () => {
            it('will toggle italic style when there is a selected range', async () => {
                const selectionManager = get(SheetsSelectionsService);
                selectionManager.addSelections([
                    {
                        range: { startRow: 0, startColumn: 0, endColumn: 1, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                        primary: {
                            startRow: 0,
                            startColumn: 0,
                            endColumn: 0,
                            endRow: 0,
                            actualColumn: 0,
                            actualRow: 0,
                            isMerged: false,
                            isMergedMainCell: false,
                        },
                        style: null,
                    },
                ]);

                function getFontItalic(
                    startRow: number,
                    startColumn: number,
                    endRow: number,
                    endColumn: number
                ): FontItalic | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(startRow, startColumn, endRow, endColumn)
                        .getFontStyle();
                }

                expect(await commandService.executeCommand(SetItalicCommand.id)).toBeTruthy();
                expect(getFontItalic(0, 0, 0, 0)).toBe(FontItalic.ITALIC); // it should work for every cell in selection
                expect(getFontItalic(0, 0, 0, 1)).toBe(FontItalic.ITALIC);

                // undo
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(getFontItalic(0, 0, 0, 0)).toBe(FontItalic.NORMAL);
                expect(getFontItalic(0, 0, 0, 1)).toBe(FontItalic.NORMAL);
                // redo
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(getFontItalic(0, 0, 0, 0)).toBe(FontItalic.ITALIC);
                expect(getFontItalic(0, 0, 0, 1)).toBe(FontItalic.ITALIC);
            });
        });
    });

    describe('underline', () => {
        describe('correct situations', () => {
            it('will toggle underline style when there is a selected range', async () => {
                const selectionManager = get(SheetsSelectionsService);
                selectionManager.addSelections([
                    {
                        range: { startRow: 0, startColumn: 0, endColumn: 0, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                        primary: {
                            startRow: 0,
                            startColumn: 0,
                            endColumn: 0,
                            endRow: 0,
                            actualColumn: 0,
                            actualRow: 0,
                            isMerged: false,
                            isMergedMainCell: false,
                        },
                        style: null,
                    },
                ]);

                function getFontUnderline(): ITextDecoration | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getUnderline();
                }

                expect(await commandService.executeCommand(SetUnderlineCommand.id)).toBeTruthy();
                expect(getFontUnderline()?.s).toBe(BooleanNumber.TRUE);
                expect(await commandService.executeCommand(SetUnderlineCommand.id)).toBeTruthy();
                expect(getFontUnderline()?.s).toBe(BooleanNumber.FALSE);

                // undo
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(getFontUnderline()?.s).toBe(BooleanNumber.TRUE);

                // redo
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(getFontUnderline()?.s).toBe(BooleanNumber.FALSE);
            });
        });

        describe('fault situations', () => {
            it('will not apply when there is no selected ranges', async () => {
                const result = await commandService.executeCommand(SetUnderlineCommand.id);
                expect(result).toBeFalsy();
            });
        });
    });

    describe('strike-through', () => {
        describe('correct situations', () => {
            it('will toggle strike-through style when there is a selected range', async () => {
                const selectionManager = get(SheetsSelectionsService);
                selectionManager.addSelections([
                    {
                        range: { startRow: 0, startColumn: 0, endColumn: 0, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                        primary: {
                            startRow: 0,
                            startColumn: 0,
                            endColumn: 0,
                            endRow: 0,
                            actualColumn: 0,
                            actualRow: 0,
                            isMerged: false,
                            isMergedMainCell: false,
                        },
                        style: null,
                    },
                ]);

                function getFontThroughLine(): ITextDecoration | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getStrikeThrough();
                }

                expect(await commandService.executeCommand(SetStrikeThroughCommand.id)).toBeTruthy();
                expect(getFontThroughLine()?.s).toBe(BooleanNumber.TRUE);
                expect(await commandService.executeCommand(SetStrikeThroughCommand.id)).toBeTruthy();
                expect(getFontThroughLine()?.s).toBe(BooleanNumber.FALSE);

                // undo
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(getFontThroughLine()?.s).toBe(BooleanNumber.TRUE);

                // redo
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(getFontThroughLine()?.s).toBe(BooleanNumber.FALSE);
            });
        });

        describe('fault situations', () => {
            it('will not apply when there is no selected ranges', async () => {
                const result = await commandService.executeCommand(SetStrikeThroughCommand.id);
                expect(result).toBeFalsy();
            });
        });
    });

    describe('font size', () => {
        describe('correct situations', () => {
            it('will change font size when there is a selected range', async () => {
                const selectionManager = get(SheetsSelectionsService);
                selectionManager.addSelections([
                    {
                        range: { startRow: 0, startColumn: 0, endColumn: 0, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                        primary: null,
                        style: null,
                    },
                ]);

                function getFontSize(): number | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getFontSize();
                }

                expect(await commandService.executeCommand(SetFontSizeCommand.id, { value: 18 })).toBeTruthy();
                expect(getFontSize()).toBe(18);

                // undo
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(getFontSize()).toBe(11);

                // redo
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(getFontSize()).toBe(18);
            });
        });

        describe('fault situations', () => {
            it('will not apply when there is no selected ranges', async () => {
                const result = await commandService.executeCommand(SetFontSizeCommand.id);
                expect(result).toBeFalsy();
            });
        });
    });

    describe('font family', () => {
        describe('correct situations', () => {
            it('will change font family when there is a selected range', async () => {
                const selectionManager = get(SheetsSelectionsService);
                selectionManager.addSelections([
                    {
                        range: { startRow: 0, startColumn: 0, endColumn: 0, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                        primary: null,
                        style: null,
                    },
                ]);

                function getFontFamily(): string | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getFontFamily();
                }

                expect(await commandService.executeCommand(SetFontFamilyCommand.id, { value: 'Times New Roman' })).toBeTruthy();
                expect(getFontFamily()).toBe('Times New Roman');

                // undo
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(getFontFamily()).toBe('Arial');

                // redo
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(getFontFamily()).toBe('Times New Roman');
            });
        });

        describe('fault situations', () => {
            it('will not apply when there is no selected ranges', async () => {
                const result = await commandService.executeCommand(SetFontFamilyCommand.id);
                expect(result).toBeFalsy();
            });
        });
    });

    describe('font color', () => {
        describe('correct situations', () => {
            it('will change font color when there is a selected range', async () => {
                const selectionManager = get(SheetsSelectionsService);
                selectionManager.addSelections([
                    {
                        range: { startRow: 0, startColumn: 0, endColumn: 0, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                        primary: {
                            startRow: 0,
                            startColumn: 0,
                            endColumn: 0,
                            endRow: 0,
                            actualColumn: 0,
                            actualRow: 0,
                            isMerged: false,
                            isMergedMainCell: false,
                        },
                        style: null,
                    },
                ]);

                function getFontColor(): string | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getFontColor();
                }
                function getFontThroughLine(): ITextDecoration | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getStrikeThrough();
                }
                function getFontUnderline(): ITextDecoration | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getUnderline();
                }
                function getFontOverline(): ITextDecoration | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getOverline();
                }

                expect(await commandService.executeCommand(SetStrikeThroughCommand.id)).toBeTruthy();
                expect(getFontThroughLine()?.s).toBe(BooleanNumber.TRUE);

                expect(await commandService.executeCommand(SetUnderlineCommand.id)).toBeTruthy();
                expect(getFontUnderline()?.s).toBe(BooleanNumber.TRUE);

                expect(await commandService.executeCommand(SetOverlineCommand.id)).toBeTruthy();
                expect(getFontOverline()?.s).toBe(BooleanNumber.TRUE);

                expect(await commandService.executeCommand(SetTextColorCommand.id, { value: '#abcdef' })).toBeTruthy();
                expect(getFontColor()).toBe('#abcdef');

                // You need to ensure that the color of the strike through/underline/overline will also be changed
                expect(getFontThroughLine()?.cl?.rgb).toBe('#abcdef');
                expect(getFontUnderline()?.cl?.rgb).toBe('#abcdef');
                expect(getFontOverline()?.cl?.rgb).toBe('#abcdef');

                // undo
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(getFontColor()).toBe('#000000');
                expect(getFontThroughLine()).toStrictEqual({
                    s: BooleanNumber.TRUE,
                }); // no color
                expect(getFontUnderline()).toStrictEqual({
                    s: BooleanNumber.TRUE,
                });
                expect(getFontOverline()).toStrictEqual({
                    s: BooleanNumber.TRUE,
                });

                // redo
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(getFontColor()).toBe('#abcdef');
                expect(getFontThroughLine()?.cl?.rgb).toBe('#abcdef');
                expect(getFontUnderline()?.cl?.rgb).toBe('#abcdef');
                expect(getFontOverline()?.cl?.rgb).toBe('#abcdef');
            });
        });

        describe('fault situations', () => {
            it('will not apply when there is no selected ranges', async () => {
                const result = await commandService.executeCommand(SetTextColorCommand.id);
                expect(result).toBeFalsy();
            });
        });
    });

    describe('background color', () => {
        describe('correct situations', () => {
            it('will change background color when there is a selected range', async () => {
                const selectionManager = get(SheetsSelectionsService);
                selectionManager.addSelections([
                    {
                        range: { startRow: 0, startColumn: 0, endColumn: 0, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                        primary: null,
                        style: null,
                    },
                ]);

                function getBackgroundColor(): string | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getBackground();
                }

                expect(
                    await commandService.executeCommand(SetBackgroundColorCommand.id, { value: '#abcdef' })
                ).toBeTruthy();
                expect(getBackgroundColor()).toBe('#abcdef');

                // undo
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(getBackgroundColor()).toBe('#fff');

                // redo
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(getBackgroundColor()).toBe('#abcdef');
            });
        });

        describe('fault situations', () => {
            it('will not apply when there is no selected ranges', async () => {
                const result = await commandService.executeCommand(SetBackgroundColorCommand.id);
                expect(result).toBeFalsy();
            });
        });
    });

    describe('vertical text align', () => {
        describe('correct situations', () => {
            it('will change vertical text align when there is a selected range', async () => {
                const selectionManager = get(SheetsSelectionsService);
                selectionManager.addSelections([
                    {
                        range: { startRow: 0, startColumn: 0, endColumn: 0, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                        primary: null,
                        style: null,
                    },
                ]);

                function getVerticalAlignment(): VerticalAlign | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getVerticalAlignment();
                }

                expect(
                    await commandService.executeCommand(SetVerticalTextAlignCommand.id, { value: VerticalAlign.TOP })
                ).toBeTruthy();
                expect(getVerticalAlignment()).toBe(VerticalAlign.TOP);

                // undo
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(getVerticalAlignment()).toBe(VerticalAlign.UNSPECIFIED);

                // redo
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(getVerticalAlignment()).toBe(VerticalAlign.TOP);
            });
        });

        describe('fault situations', () => {
            it('will not apply when there is no selected ranges', async () => {
                const result = await commandService.executeCommand(SetVerticalTextAlignCommand.id);
                expect(result).toBeFalsy();
            });
        });
    });

    describe('horizontal text align', () => {
        describe('correct situations', () => {
            it('will change horizontal text align when there is a selected range', async () => {
                const selectionManager = get(SheetsSelectionsService);
                selectionManager.addSelections([
                    {
                        range: { startRow: 0, startColumn: 0, endColumn: 0, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                        primary: null,
                        style: null,
                    },
                ]);

                function getHorizontalAlignment(): HorizontalAlign | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getHorizontalAlignment();
                }

                expect(
                    await commandService.executeCommand(SetHorizontalTextAlignCommand.id, {
                        value: HorizontalAlign.RIGHT,
                    })
                ).toBeTruthy();
                expect(getHorizontalAlignment()).toBe(HorizontalAlign.RIGHT);

                // undo
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(getHorizontalAlignment()).toBe(HorizontalAlign.UNSPECIFIED);

                // redo
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(getHorizontalAlignment()).toBe(HorizontalAlign.RIGHT);
            });
        });

        describe('fault situations', () => {
            it('will not apply when there is no selected ranges', async () => {
                const result = await commandService.executeCommand(SetHorizontalTextAlignCommand.id);
                expect(result).toBeFalsy();
            });
        });
    });

    describe('text wrap', () => {
        describe('correct situations', () => {
            it('will change text wrap when there is a selected range', async () => {
                const selectionManager = get(SheetsSelectionsService);
                selectionManager.addSelections([
                    {
                        range: { startRow: 0, startColumn: 0, endColumn: 0, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                        primary: null,
                        style: null,
                    },
                ]);

                function getTextWrap(): BooleanNumber | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getWrap();
                }

                expect(
                    await commandService.executeCommand(SetTextWrapCommand.id, {
                        value: WrapStrategy.WRAP,
                    })
                ).toBeTruthy();
                expect(getTextWrap()).toBe(BooleanNumber.TRUE);

                // undo
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(getTextWrap()).toBe(BooleanNumber.FALSE);

                // redo
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(getTextWrap()).toBe(BooleanNumber.TRUE);
            });
        });

        describe('fault situations', () => {
            it('will not apply when there is no selected ranges', async () => {
                const result = await commandService.executeCommand(SetTextWrapCommand.id);
                expect(result).toBeFalsy();
            });
        });
    });

    describe('shrink to fit', () => {
        it.each([
            [SetTextWrapCommand.id, WrapStrategy.WRAP, { tb: WrapStrategy.UNSPECIFIED, stf: BooleanNumber.TRUE }, { tb: WrapStrategy.WRAP, stf: BooleanNumber.FALSE }],
            [SetShrinkToFitCommand.id, BooleanNumber.TRUE, { tb: WrapStrategy.WRAP, stf: BooleanNumber.FALSE }, { tb: WrapStrategy.UNSPECIFIED, stf: BooleanNumber.TRUE }],
        ])('keeps wrapping and shrink to fit mutually exclusive through %s, undo and redo', async (commandId, value, before, after) => {
            const range = { startRow: 0, startColumn: 0, endRow: 0, endColumn: 1 };
            const worksheet = get(IUniverInstanceService).getUnit<Workbook>('test')!.getSheetBySheetId('sheet1')!;
            commandService.syncExecuteCommand(SetRangeValuesMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                cellValue: { 0: { 0: { s: before }, 1: { s: before } } },
            });

            await commandService.executeCommand(commandId, { range, value });
            expect([0, 1].map((column) => worksheet.getComposedCellStyle(0, column))).toEqual([after, after]);

            await commandService.executeCommand(UndoCommand.id);
            expect([0, 1].map((column) => worksheet.getComposedCellStyle(0, column))).toEqual([before, before]);

            await commandService.executeCommand(RedoCommand.id);
            expect([0, 1].map((column) => worksheet.getComposedCellStyle(0, column))).toEqual([after, after]);
        });

        it('keeps per-cell wrap and shrink settings mutually exclusive when applying style matrices', () => {
            const range = { startRow: 0, startColumn: 0, endRow: 0, endColumn: 1 };
            const worksheet = get(IUniverInstanceService).getUnit<Workbook>('test')!.getSheetBySheetId('sheet1')!;
            commandService.syncExecuteCommand(SetTextWrapCommand.id, { range, value: WrapStrategy.WRAP });
            commandService.syncExecuteCommand(SetStyleCommand.id, {
                range,
                style: { type: 'stf', value: [[BooleanNumber.TRUE, BooleanNumber.FALSE]] },
            });
            expect(worksheet.getComposedCellStyle(0, 0)).toEqual({ tb: WrapStrategy.UNSPECIFIED, stf: BooleanNumber.TRUE });
            expect(worksheet.getComposedCellStyle(0, 1)).toEqual({ tb: WrapStrategy.WRAP, stf: BooleanNumber.FALSE });

            commandService.syncExecuteCommand(SetStyleCommand.id, {
                range,
                style: { type: 'tb', value: [[WrapStrategy.WRAP, WrapStrategy.CLIP]] },
            });
            expect(worksheet.getComposedCellStyle(0, 0)).toEqual({ tb: WrapStrategy.WRAP, stf: BooleanNumber.FALSE });
            expect(worksheet.getComposedCellStyle(0, 1)).toEqual({ tb: WrapStrategy.CLIP, stf: BooleanNumber.FALSE });
        });

        it('preserves clipping and overflow when toggling shrink to fit across mixed cells', () => {
            const range = { startRow: 0, startColumn: 0, endRow: 0, endColumn: 2 };
            const worksheet = get(IUniverInstanceService).getUnit<Workbook>('test')!.getSheetBySheetId('sheet1')!;
            commandService.syncExecuteCommand(SetStyleCommand.id, {
                range,
                style: { type: 'tb', value: [[WrapStrategy.OVERFLOW, WrapStrategy.CLIP, WrapStrategy.WRAP]] },
            });

            commandService.syncExecuteCommand(SetShrinkToFitCommand.id, { range, value: BooleanNumber.TRUE });
            expect([0, 1, 2].map((column) => worksheet.getComposedCellStyle(0, column))).toEqual([
                { tb: WrapStrategy.OVERFLOW, stf: BooleanNumber.TRUE },
                { tb: WrapStrategy.CLIP, stf: BooleanNumber.TRUE },
                { tb: WrapStrategy.UNSPECIFIED, stf: BooleanNumber.TRUE },
            ]);

            commandService.syncExecuteCommand(SetShrinkToFitCommand.id, { range, value: BooleanNumber.FALSE });
            expect([0, 1, 2].map((column) => worksheet.getComposedCellStyle(0, column))).toEqual([
                { tb: WrapStrategy.OVERFLOW, stf: BooleanNumber.FALSE },
                { tb: WrapStrategy.CLIP, stf: BooleanNumber.FALSE },
                { tb: WrapStrategy.UNSPECIFIED, stf: BooleanNumber.FALSE },
            ]);
        });

        it('changes shrink to fit with undo and redo', async () => {
            const selectionManager = get(SheetsSelectionsService);
            selectionManager.addSelections([
                {
                    range: { startRow: 0, startColumn: 0, endColumn: 0, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                    primary: null,
                    style: null,
                },
            ]);

            const getShrinkToFit = () => get(IUniverInstanceService)
                .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                ?.getSheetBySheetId('sheet1')
                ?.getComposedCellStyle(0, 0)
                ?.stf;

            expect(await commandService.executeCommand(SetShrinkToFitCommand.id, {
                value: BooleanNumber.TRUE,
            })).toBeTruthy();
            expect(getShrinkToFit()).toBe(BooleanNumber.TRUE);

            expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
            expect(getShrinkToFit()).toBeUndefined();

            expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
            expect(getShrinkToFit()).toBe(BooleanNumber.TRUE);
        });

        it('toggles shrink to fit when no value is provided', async () => {
            get(SheetsSelectionsService).addSelections([
                {
                    range: { startRow: 0, startColumn: 0, endColumn: 0, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                    primary: {
                        startRow: 0,
                        startColumn: 0,
                        endRow: 0,
                        endColumn: 0,
                        actualRow: 0,
                        actualColumn: 0,
                        isMerged: false,
                        isMergedMainCell: false,
                    },
                    style: null,
                },
            ]);

            const getShrinkToFit = () => get(IUniverInstanceService)
                .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                ?.getSheetBySheetId('sheet1')
                ?.getComposedCellStyle(0, 0)
                ?.stf;

            expect(await commandService.executeCommand(SetShrinkToFitCommand.id)).toBeTruthy();
            expect(getShrinkToFit()).toBe(BooleanNumber.TRUE);
            expect(await commandService.executeCommand(SetShrinkToFitCommand.id)).toBeTruthy();
            expect(getShrinkToFit()).toBe(BooleanNumber.FALSE);
        });
    });

    describe('text rotation', () => {
        describe('correct situations', () => {
            it('will change text rotation when there is a selected range', async () => {
                const selectionManager = get(SheetsSelectionsService);
                selectionManager.addSelections([
                    {
                        range: { startRow: 0, startColumn: 0, endColumn: 0, endRow: 0, rangeType: RANGE_TYPE.NORMAL },
                        primary: null,
                        style: null,
                    },
                ]);

                function getTextRotation(): ITextRotation | undefined {
                    return get(IUniverInstanceService)
                        .getUnit<Workbook>('test', UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId('sheet1')
                        ?.getRange(0, 0, 0, 0)
                        .getTextRotation();
                }

                expect(
                    await commandService.executeCommand(SetTextRotationCommand.id, {
                        value: 90,
                    })
                ).toBeTruthy();

                expect(getTextRotation()).toStrictEqual({
                    a: 90,
                });
                expect(
                    await commandService.executeCommand(SetTextRotationCommand.id, {
                        value: 'v',
                    })
                ).toBeTruthy();
                expect(getTextRotation()).toStrictEqual({
                    a: 0,
                    v: BooleanNumber.TRUE,
                });

                // undo
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(getTextRotation()).toStrictEqual({
                    a: 90,
                });

                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(getTextRotation()).toStrictEqual({
                    a: 0,
                    v: BooleanNumber.FALSE,
                }); // default value

                // redo
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(getTextRotation()).toStrictEqual({
                    a: 90,
                });
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(getTextRotation()).toStrictEqual({
                    a: 0,
                    v: BooleanNumber.TRUE,
                });
            });
        });

        describe('fault situations', () => {
            it('will not apply when there is no selected ranges', async () => {
                const result = await commandService.executeCommand(SetTextRotationCommand.id);
                expect(result).toBeFalsy();
            });
        });
    });

    describe('set style with specific range', () => {
        it('should use the correct unitId and subUnitId when range is provided', async () => {
            const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;

            // Insert a new sheet
            expect(await commandService.executeCommand(InsertSheetCommand.id)).toBeTruthy();

            const newSheet = workbook.getSheets()[1]; // Get the newly inserted sheet
            const unitId = workbook.getUnitId();
            const subUnitId = newSheet.getSheetId();

            const range = { startRow: 0, startColumn: 0, endColumn: 1, endRow: 1, rangeType: RANGE_TYPE.NORMAL };

            const commandParams: ISetStyleCommandParams<IColorStyle> = {
                range,
                unitId,
                subUnitId,
                style: {
                    type: 'bg',
                    value: { rgb: '#FF0000' },
                },
            };

            expect(await commandService.executeCommand(SetStyleCommand.id, commandParams)).toBeTruthy();

            // Verify that the background color was set correctly
            const getBackgroundColor = (row: number, col: number) =>
                workbook.getSheetBySheetId(subUnitId)!
                    .getRange(row, col)
                    .getBackground();

            expect(getBackgroundColor(0, 0)).toBe('#FF0000');
            expect(getBackgroundColor(0, 1)).toBe('#FF0000');
            expect(getBackgroundColor(1, 0)).toBe('#FF0000');
            expect(getBackgroundColor(1, 1)).toBe('#FF0000');

            // undo
            expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
            expect(getBackgroundColor(0, 0)).toBe('#fff');
            expect(getBackgroundColor(1, 1)).toBe('#fff');

            // redo
            expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
            expect(getBackgroundColor(0, 0)).toBe('#FF0000');
            expect(getBackgroundColor(1, 1)).toBe('#FF0000');
        });
    });
});

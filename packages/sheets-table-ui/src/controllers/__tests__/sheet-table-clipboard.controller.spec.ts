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
import {
    cellToRange,
    ICommandService,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    RedoCommand,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { IRenderManagerService, RenderManagerService } from '@univerjs/engine-render';
import { SetRangeValuesMutation, SetSelectionsOperation } from '@univerjs/sheets';
import { AddSheetTableMutation, TableManager, UniverSheetsTablePlugin } from '@univerjs/sheets-table';
import enUS from '@univerjs/sheets-table/locale/en-US';
import {
    IMarkSelectionService,
    ISheetClipboardService,
    MarkSelectionService,
    SheetClipboardController,
    SheetClipboardService,
} from '@univerjs/sheets-ui';
import {
    IClipboardInterfaceService,
    IMessageService,
    INotificationService,
    IPlatformService,
    PlatformService,
} from '@univerjs/ui';
import { expect, it, onTestFinished } from 'vitest';
import { SheetTableClipboardController } from '../sheet-table-clipboard.controller';

const target = { unitId: 'book', subUnitId: 'sheet' };
const original = { startRow: 1, startColumn: 1, endRow: 3, endColumn: 3 };

function setup() {
    const univer = new Univer();
    onTestFinished(() => univer.dispose());
    const injector = univer.__getInjector();
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: enUS });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    univer.registerPlugin(UniverSheetsTablePlugin);
    injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
    injector.add([IMarkSelectionService, { useClass: MarkSelectionService }]);
    injector.add([ISheetClipboardService, { useClass: SheetClipboardService }]);
    injector.add([IClipboardInterfaceService, {
        useValue: {
            supportClipboard: true,
            write: async () => {},
            writeText: async () => {},
            read: async () => [],
            readText: async () => '',
        },
    }]);
    injector.add([IPlatformService, { useClass: PlatformService }]);
    injector.add([INotificationService, { useValue: { show: () => ({ dispose() {} }) } }]);
    injector.add([IMessageService, { useValue: { show: () => ({ dispose() {} }), remove() {}, removeAll() {} } }]);
    injector.add([SheetClipboardController]);
    injector.add([SheetTableClipboardController]);
    const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
        id: target.unitId,
        name: 'Book',
        appVersion: '1.0.0',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: [target.subUnitId],
        sheets: { sheet: { id: target.subUnitId, name: 'Sheet', rowCount: 40, columnCount: 20, cellData: {} } },
    });
    injector.get(IUniverInstanceService).focusUnit(target.unitId);
    injector.get(SheetClipboardController);
    injector.get(SheetTableClipboardController);
    const commands = injector.get(ICommandService);
    commands.syncExecuteCommand(AddSheetTableMutation.id, { ...target, tableId: 'orders', name: 'Orders', range: original, header: ['A', 'B', 'C'] });
    const table = injector.get(TableManager).getTableById(target.unitId, 'orders')!;
    const sheet = workbook.getActiveSheet();
    const history = injector.get(IUndoRedoService);
    const clipboard = injector.get(ISheetClipboardService);
    const paste = (row: number, col: number, text: string) => clipboard.legacyPaste(undefined, text, undefined, undefined, { ...target, range: cellToRange(row, col) });
    const undo = () => expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
    const redo = () => expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(true);
    return { clipboard, commands, sheet, history, table, paste, undo, redo };
}

it('keeps the plain-text paste after undoing expansion and restores the original cell on the next undo', async () => {
    const { commands, sheet, table, paste, undo, redo } = setup();
    commands.syncExecuteCommand(SetRangeValuesMutation.id, { ...target, cellValue: { 4: { 2: { v: 'old' } } } });
    expect(await paste(4, 2, 'new')).toBe(true);
    expect(table.getRange()).toEqual({ ...original, endRow: 4 });
    undo();
    expect(table.getRange()).toEqual(original);
    expect(sheet.getCellRaw(4, 2)?.v).toBe('new');
    undo();
    expect(sheet.getCellRaw(4, 2)?.v).toBe('old');
    redo();
    redo();
    expect(table.getRange().endRow).toBe(4);
});

it('replaces both history entries on a paste option change and restores both if the change fails', async () => {
    const { clipboard, sheet, history, table, paste, undo } = setup();
    expect(await paste(3, 3, '1\t2\t3\n4\t5\t6\n')).toBe(true);
    const expanded = { ...original, endRow: 4, endColumn: 5 };
    expect(table.getRange()).toEqual(expanded);
    const reject = clipboard.addClipboardHook({ id: 'reject-replacement', onBeforePaste: () => false });
    expect(clipboard.rePasteWithPasteType('SPECIAL_PASTE_VALUE')).toBe(false);
    reject.dispose();
    expect(table.getRange()).toEqual(expanded);
    expect(sheet.getCellRaw(4, 5)?.v).toBe(6);
    expect(history.getUndoRedoStatus(target.unitId).undos).toBe(2);
    expect(clipboard.rePasteWithPasteType('SPECIAL_PASTE_VALUE')).toBe(true);
    expect(table.getRange()).toEqual(expanded);
    expect(history.getUndoRedoStatus(target.unitId).undos).toBe(2);
    expect(clipboard.rePasteWithPasteType('SPECIAL_PASTE_FORMAT')).toBe(true);
    expect(table.getRange()).toEqual(original);
    expect(sheet.getCellRaw(4, 5)?.v ?? null).toBeNull();
    expect(history.getUndoRedoStatus(target.unitId).undos).toBe(1);
    undo();
    expect(history.getUndoRedoStatus(target.unitId).undos).toBe(0);
});

it('keeps a styled blank cut into a calculated column and fills only the untouched column', async () => {
    const { commands, clipboard, sheet, table, undo, redo } = setup();
    expect(commands.syncExecuteCommand(SetRangeValuesMutation.id, {
        ...target,
        cellValue: {
            2: { 2: { f: '=B3*2' }, 3: { f: '=B3*3' } },
            3: { 2: { f: '=B4*2' }, 3: { f: '=B4*3' } },
            4: { 2: { v: 42 } },
            10: { 8: { v: 7 }, 9: { s: { n: { pattern: '0.00' } } } },
        },
    })).toBe(true);
    const range = { startRow: 10, endRow: 10, startColumn: 8, endColumn: 9 };
    commands.syncExecuteCommand(SetSelectionsOperation.id, { ...target, selections: [{ range, primary: null }] });
    expect(await clipboard.cut()).toBe(true);
    const copyId = clipboard.copyContentCache().getLastCopyId()!;
    expect(await clipboard.pasteByCopyId(copyId, undefined, { ...target, range: cellToRange(4, 1) })).toBe(true);

    const expectStyledBlank = (row: number, col: number) => {
        const cell = sheet.getCellRaw(row, col);
        expect(cell?.f ?? null).toBeNull();
        expect(cell?.v ?? null).toBeNull();
        expect(sheet.getComposedCellStyleByCellData(row, col, cell).n?.pattern).toBe('0.00');
    };
    expect(table.getRange()).toEqual({ ...original, endRow: 4 });
    expectStyledBlank(4, 2);
    expect(sheet.getCellRaw(4, 3)?.f).toBe('=B5*3');
    undo();
    expect(table.getRange()).toEqual(original);
    expectStyledBlank(4, 2);
    expect(sheet.getCellRaw(4, 3)?.f ?? null).toBeNull();
    undo();
    expect(sheet.getCellRaw(4, 2)?.v).toBe(42);
    expectStyledBlank(10, 9);
    redo();
    redo();
    expectStyledBlank(4, 2);
    expect(sheet.getCellRaw(4, 3)?.f).toBe('=B5*3');
});

it.each([
    { cut: true, source: ['X'], width: 3, expected: ['X'] },
    { cut: true, source: ['X', 'Y'], width: 4, expected: ['X', 'Y'] },
    { cut: true, source: ['X', null], width: 4, expected: ['X', null] },
    { cut: false, source: ['X', 'Y'], width: 4, expected: ['X', 'Y', 'X', 'Y'] },
])('expands only across cells written by pasting $source into $width columns (cut = $cut)', async ({
    cut,
    source,
    width,
    expected,
}) => {
    const { commands, clipboard, sheet, table, undo, redo } = setup();
    const cells = Object.fromEntries(source.map((v, i) => [8 + i, v === null ? { s: { n: { pattern: '0.00' } } } : { v }]));
    const existing = source[1] === null ? { 5: { v: 'clear' }, 6: { v: 'keep' } } : {};
    expect(commands.syncExecuteCommand(SetRangeValuesMutation.id, { ...target, cellValue: { 2: existing, 10: cells } })).toBe(true);
    const select = (row: number, col: number, count: number) => {
        const range = { ...cellToRange(row, col), endColumn: col + count - 1 };
        commands.syncExecuteCommand(SetSelectionsOperation.id, { ...target, selections: [{ range, primary: null }] });
    };
    select(10, 8, source.length);
    expect(await (cut ? clipboard.cut() : clipboard.copy())).toBe(true);
    const copyId = clipboard.copyContentCache().getLastCopyId()!;
    select(2, 4, width);
    expect(await clipboard.pasteByCopyId(copyId)).toBe(true);

    const expanded = { ...original, endColumn: original.endColumn + expected.length };
    expect(table.getRange()).toEqual(expanded);
    expect(expected.map((_, i) => sheet.getCellRaw(2, 4 + i)?.v ?? null)).toEqual(expected);
    if (source[1] === null) expect(sheet.getCellRaw(2, 6)?.v).toBe('keep');
    expect(sheet.getCellRaw(1, expanded.endColumn + 1)?.v ?? null).toBeNull();
    undo();
    expect(table.getRange()).toEqual(original);
    expect(sheet.getCellRaw(2, 4)?.v).toBe('X');
    redo();
    expect(table.getRange()).toEqual(expanded);
});

it.each([true, false])('expands at the internal paste destination only (cut = %s)', async (cut) => {
    const { commands, clipboard, sheet, table, undo } = setup();
    commands.syncExecuteCommand(SetRangeValuesMutation.id, { ...target, cellValue: { 10: { 8: { v: 'X' }, 9: { v: 'Y' } } } });
    const range = { startRow: 10, endRow: 10, startColumn: 8, endColumn: 9 };
    commands.syncExecuteCommand(SetSelectionsOperation.id, { ...target, selections: [{ range, primary: null }] });
    expect(await (cut ? clipboard.cut() : clipboard.copy())).toBe(true);
    const copyId = clipboard.copyContentCache().getLastCopyId()!;
    expect(await clipboard.pasteByCopyId(copyId, undefined, { ...target, range: cellToRange(2, 4) })).toBe(true);
    expect(table.getRange()).toEqual({ ...original, endColumn: 5 });
    undo();
    expect(table.getRange()).toEqual(original);
    expect(sheet.getCellRaw(2, 5)?.v).toBe('Y');
    expect(sheet.getCellRaw(10, 9)?.v).toBe(cut ? undefined : 'Y');
    undo();
    expect(sheet.getCellRaw(10, 9)?.v).toBe('Y');
    expect(sheet.getCellRaw(2, 5)?.v ?? null).toBeNull();
});

it('restores calculated-column templates when pasting into an empty single-row placeholder without overwriting explicit values', async () => {
    const { clipboard, sheet, history, table, paste, undo } = setup();
    // Shrink to a single empty placeholder row (header row 1, single data row 2) with a calculated column template on col 3.
    table.setRange({ startRow: 1, endRow: 2, startColumn: 1, endColumn: 3 });
    table.getTableColumnByIndex(2)!.formula = '=B3*2';

    // Paste into col 1 only (single-cell plain text) -> col 3 formula is restored in the same undo step.
    const undosBefore = history.getUndoRedoStatus(target.unitId).undos;
    expect(await paste(2, 1, '9')).toBe(true);
    expect(sheet.getCellRaw(2, 1)?.v).toBe(9);
    expect(sheet.getCellRaw(2, 3)?.f).toBe('=B3*2');
    expect(history.getUndoRedoStatus(target.unitId).undos).toBe(undosBefore + 1);

    undo();
    expect(sheet.getCellRaw(2, 1)?.v ?? null).toBeNull();
    expect(sheet.getCellRaw(2, 3)?.f ?? null).toBeNull();

    // Multi-cell paste into cols 1..2 -> col 3 formula is restored; switching to format-only clears both.
    expect(await paste(2, 1, '9\t10')).toBe(true);
    expect(sheet.getCellRaw(2, 1)?.v).toBe(9);
    expect(sheet.getCellRaw(2, 2)?.v).toBe(10);
    expect(sheet.getCellRaw(2, 3)?.f).toBe('=B3*2');
    expect(clipboard.rePasteWithPasteType('SPECIAL_PASTE_FORMAT')).toBe(true);
    expect(sheet.getCellRaw(2, 1)?.v ?? null).toBeNull();
    expect(sheet.getCellRaw(2, 3)?.f ?? null).toBeNull();

    undo();
    expect(sheet.getCellRaw(2, 1)?.v ?? null).toBeNull();
    expect(sheet.getCellRaw(2, 3)?.f ?? null).toBeNull();

    // Paste covering both normal and calculated columns -> explicit pasted value in col 3 is preserved.
    expect(await paste(2, 1, '9\t10\t999')).toBe(true);
    expect(sheet.getCellRaw(2, 1)?.v).toBe(9);
    expect(sheet.getCellRaw(2, 3)?.v).toBe(999);
    expect(sheet.getCellRaw(2, 3)?.f ?? null).toBeNull();

    undo();
    expect(sheet.getCellRaw(2, 1)?.v ?? null).toBeNull();
    expect(sheet.getCellRaw(2, 3)?.v ?? null).toBeNull();

    // Plain-text paste writes only the top-left anchor cell: selecting cols 1..3 and pasting "9" still restores col 3 formula.
    expect(await clipboard.legacyPaste(undefined, '9', undefined, undefined, {
        ...target,
        range: { startRow: 2, endRow: 2, startColumn: 1, endColumn: 3 },
    })).toBe(true);
    expect(sheet.getCellRaw(2, 1)?.v).toBe(9);
    expect(sheet.getCellRaw(2, 3)?.f).toBe('=B3*2');

    undo();
    expect(sheet.getCellRaw(2, 1)?.v ?? null).toBeNull();
    expect(sheet.getCellRaw(2, 3)?.f ?? null).toBeNull();

    // Selecting header + placeholder row (rows 1..2) and pasting plain text writes only row 1 (header), so row 2 stays blank.
    expect(await clipboard.legacyPaste(undefined, 'NewHeader', undefined, undefined, {
        ...target,
        range: { startRow: 1, endRow: 2, startColumn: 1, endColumn: 3 },
    })).toBe(true);
    expect(sheet.getCellRaw(2, 1)?.v ?? null).toBeNull();
    expect(sheet.getCellRaw(2, 3)?.f ?? null).toBeNull();
});

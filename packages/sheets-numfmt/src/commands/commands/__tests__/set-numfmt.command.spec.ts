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

import type { Dependency, IWorkbookData, Workbook } from '@univerjs/core';
import {
    CellValueType,
    DEFAULT_TEXT_FORMAT_EXCEL,
    ICommandService,
    ILogService,
    Inject,
    Injector,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    LogLevel,
    Plugin,
    RANGE_TYPE,
    RedoCommand,
    RegionService,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    INTERCEPTOR_POINT,
    INumfmtService,
    NumfmtService,
    RemoveNumfmtMutation,
    SetNumfmtMutation,
    SetRangeValuesMutation,
    SheetInterceptorService,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getCurrencyFormat } from '../../../base/const/currency-symbols';
import { AddDecimalCommand } from '../add-decimal.command';
import { SetCurrencyCommand } from '../set-currency.command';
import { SetNumfmtCommand } from '../set-numfmt.command';
import { SetPercentCommand } from '../set-percent.command';
import { SubtractDecimalCommand } from '../subtract-decimal.command';

function createWorkbookData(): IWorkbookData {
    return {
        id: 'test',
        appVersion: '3.0.0-alpha',
        locale: LocaleType.ZH_CN,
        name: '',
        sheetOrder: ['sheet1'],
        styles: {
            textStyle: {
                n: {
                    pattern: DEFAULT_TEXT_FORMAT_EXCEL,
                },
            },
            twoDecimals: {
                n: {
                    pattern: '0.00',
                },
            },
        },
        sheets: {
            sheet1: {
                id: 'sheet1',
                name: 'Sheet1',
                rowCount: 20,
                columnCount: 20,
                cellData: {
                    0: {
                        0: { v: 1.2, t: CellValueType.NUMBER },
                        1: { v: 123, t: CellValueType.STRING, s: 'textStyle' },
                        2: { v: 12, t: CellValueType.NUMBER },
                        3: { v: 0.375, t: CellValueType.NUMBER },
                        4: { v: 8, t: CellValueType.NUMBER },
                        5: { v: 1e21, t: CellValueType.NUMBER },
                        6: { v: 1.2345e31, t: CellValueType.NUMBER },
                    },
                    1: {
                        0: { v: 1.23, t: CellValueType.NUMBER, s: 'twoDecimals' },
                    },
                },
            },
        },
    };
}

function createCommandTestBed(workbookData?: IWorkbookData) {
    const univer = new Univer();
    const injector = univer.__getInjector();

    class TestPlugin extends Plugin {
        static override pluginName = 'test-plugin';
        static override type = UniverInstanceType.UNIVER_SHEET;

        constructor(
            _config: undefined,
            @Inject(Injector) override readonly _injector: Injector
        ) {
            super();
        }

        override onStarting(): void {
            const dependencies: Dependency[] = [
                [SheetsSelectionsService],
                [SheetInterceptorService],
                [INumfmtService, { useClass: NumfmtService }],
            ];

            dependencies.forEach((dependency) => this._injector.add(dependency));
        }
    }

    univer.registerPlugin(TestPlugin);
    const sheet = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, workbookData ?? createWorkbookData());

    const get = injector.get.bind(injector);
    get(IUniverInstanceService).focusUnit('test');
    get(LocaleService).setLocale(LocaleType.ZH_CN);
    get(ILogService).setLogLevel(LogLevel.SILENT);

    return {
        univer,
        get,
        sheet,
    };
}

describe('Sheets numfmt commands', () => {
    let univer: Univer;
    let get: Injector['get'];
    let commandService: ICommandService;
    let selectionService: SheetsSelectionsService;
    let numfmtService: INumfmtService;
    let workbook: Workbook;

    beforeEach(() => {
        const testBed = createCommandTestBed();
        univer = testBed.univer;
        get = testBed.get;
        workbook = testBed.sheet;

        commandService = get(ICommandService);
        selectionService = get(SheetsSelectionsService);
        numfmtService = get(INumfmtService);

        [
            SetRangeValuesMutation,
            SetNumfmtMutation,
            RemoveNumfmtMutation,
            SetNumfmtCommand,
            AddDecimalCommand,
            SubtractDecimalCommand,
            SetPercentCommand,
            SetCurrencyCommand,
        ].forEach((command) => {
            commandService.registerCommand(command);
        });
    });

    afterEach(() => {
        univer.dispose();
    });

    it('excludes intercepted number formats from both storage and cell type changes', () => {
        const read = () => workbook.getActiveSheet().getCellRaw(0, 0);
        const before = read();
        get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.NUMFMT, {
            handler: (edit, _context, next) => edit && next({ ...edit, values: edit.values.filter((cell) => cell.col !== 0) }),
        });
        expect(commandService.syncExecuteCommand(SetNumfmtCommand.id, {
            values: [
                { row: 0, col: 0, pattern: DEFAULT_TEXT_FORMAT_EXCEL },
                { row: 0, col: 1, pattern: '0.000' },
            ],
        })).toBe(true);
        expect(read()).toEqual(before);
        expect(numfmtService.getValue('test', 'sheet1', 0, 0)).toBeNull();
        expect(numfmtService.getValue('test', 'sheet1', 0, 1)?.pattern).toBe('0.000');
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(read()).toEqual(before);
    });

    it.each([false, true])('keeps the previous native format after a rejected provider, retry and undo (veto removal: %s)', (vetoRemoval) => {
        const sheet = workbook.getActiveSheet();
        const provider = { id: SetRangeValuesMutation.id, params: {
            unitId: 'test',
            subUnitId: 'sheet1',
            cellValue: { 2: { 0: { v: 41 } } },
        } };
        const restore = { ...provider, params: { ...provider.params, cellValue: { 2: { 0: null } } } };
        get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.NUMFMT, {
            handler: (edit, _context, next) => edit && next({
                ...edit,
                values: edit.values.filter((cell) => cell.col !== 0),
                redos: [provider],
                undos: [restore],
                hasChanged: new Map([[provider, () => sheet.getCellRaw(2, 0)?.v === 41]]),
            }),
        });
        const reject = commandService.beforeCommandExecuted((command) => {
            if (command.params === provider.params || (vetoRemoval && command.id === RemoveNumfmtMutation.id)) {
                throw new Error('Rejected format');
            }
        });
        const apply = () => commandService.syncExecuteCommand(SetNumfmtCommand.id, {
            values: [{ row: 0, col: 0, pattern: '0.000' }, { row: 0, col: 4, pattern: '0.000' }],
        });
        expect(apply()).toBe(false);
        reject.dispose();
        expect(numfmtService.getValue('test', 'sheet1', 0, 4)).toBeNull();
        expect(apply()).toBe(true);
        expect(sheet.getCellRaw(2, 0)?.v).toBe(41);
        expect(numfmtService.getValue('test', 'sheet1', 0, 4)?.pattern).toBe('0.000');
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(sheet.getCellRaw(2, 0)?.v).toBeUndefined();
        expect(numfmtService.getValue('test', 'sheet1', 0, 4)).toBeNull();
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(false);
    });

    it('replays only the cells whose format could not be restored', () => {
        const apply = (values: Array<{ row: number; col: number; pattern: string }>) => commandService.syncExecuteCommand(SetNumfmtCommand.id, { values });
        expect(apply([{ row: 0, col: 1, pattern: '0%' }])).toBe(true);
        const replacement = { id: SetRangeValuesMutation.id, params: {
            unitId: 'test',
            subUnitId: 'sheet1',
            cellValue: { 1: { 0: { v: 42 } } },
        } };
        get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.NUMFMT, {
            handler: (edit, _context, next) => edit && next({ ...edit, redos: [replacement], undos: [replacement] }),
        });
        const reject = commandService.beforeCommandExecuted((command) => {
            if (command.params === replacement.params || command.id === RemoveNumfmtMutation.id) throw new Error('Rejected');
        });
        expect(apply([{ row: 0, col: 0, pattern: '0.00' }, { row: 0, col: 1, pattern: '0.00' }])).toBe(false);
        reject.dispose();
        const read = () => [0, 1].map((col) => numfmtService.getValue('test', 'sheet1', 0, col)?.pattern);
        expect(read()).toEqual(['0.00', '0%']);
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(read()).toEqual([undefined, '0%']);
        expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(read()).toEqual(['0.00', '0%']);
    });

    it('restores the old patterns and types when a replacement fails after set and remove', () => {
        const sheet = workbook.getActiveSheet();
        const apply = (first: string, second?: string) => commandService.syncExecuteCommand(SetNumfmtCommand.id, {
            values: [{ row: 0, col: 0, pattern: first }, { row: 0, col: 1, pattern: second }],
        });
        expect(apply('0.00', '0%')).toBe(true);
        const type = sheet.getCellRaw(0, 1)?.t;
        const replacement = { id: SetRangeValuesMutation.id, params: {
            unitId: 'test',
            subUnitId: 'sheet1',
            cellValue: { 1: { 0: { v: 42 } } },
        } };
        get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.NUMFMT, {
            handler: (edit, _context, next) => edit && next({ ...edit, redos: [replacement], undos: [replacement] }),
        });
        const reject = commandService.beforeCommandExecuted((command) => {
            if (command.params === replacement.params) throw new Error('Rejected replacement');
        });
        expect(apply('0.0%')).toBe(false);
        reject.dispose();
        expect(numfmtService.getValue('test', 'sheet1', 0, 0)?.pattern).toBe('0.00');
        expect(numfmtService.getValue('test', 'sheet1', 0, 1)?.pattern).toBe('0%');
        expect(sheet.getCellRaw(0, 1)?.t).toBe(type);
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(numfmtService.getValue('test', 'sheet1', 0, 0)).toBeNull();
    });

    it('sets and removes number formats through SetNumfmtCommand and supports undo/redo', async () => {
        const sheet = workbook.getActiveSheet();

        await expect(commandService.executeCommand(SetNumfmtCommand.id, {
            values: [
                { row: 0, col: 0, pattern: DEFAULT_TEXT_FORMAT_EXCEL },
                { row: 0, col: 1 },
            ],
        })).resolves.toBe(true);

        expect(numfmtService.getValue('test', 'sheet1', 0, 0)).toEqual({ pattern: DEFAULT_TEXT_FORMAT_EXCEL });
        expect(numfmtService.getValue('test', 'sheet1', 0, 1)).toBeNull();
        expect(sheet.getCellRaw(0, 0)?.t).toBe(CellValueType.NUMBER);
        expect(sheet.getCellRaw(0, 1)).toMatchObject({ v: 123, t: CellValueType.NUMBER });

        await expect(commandService.executeCommand(UndoCommand.id)).resolves.toBe(true);

        expect(numfmtService.getValue('test', 'sheet1', 0, 0)).toBeNull();
        expect(numfmtService.getValue('test', 'sheet1', 0, 1)).toEqual({ pattern: DEFAULT_TEXT_FORMAT_EXCEL });
        expect(sheet.getCellRaw(0, 1)).toMatchObject({ v: '123', t: CellValueType.STRING });

        await expect(commandService.executeCommand(RedoCommand.id)).resolves.toBe(true);

        expect(numfmtService.getValue('test', 'sheet1', 0, 0)).toEqual({ pattern: DEFAULT_TEXT_FORMAT_EXCEL });
        expect(numfmtService.getValue('test', 'sheet1', 0, 1)).toBeNull();
    });

    it('only allows general, text, and scientific formats for scientific notation numeric values', async () => {
        await expect(commandService.executeCommand(SetNumfmtCommand.id, {
            values: [{ row: 0, col: 5, pattern: '0.00' }],
        })).resolves.toBe(false);
        expect(numfmtService.getValue('test', 'sheet1', 0, 5)).toBeNull();

        await expect(commandService.executeCommand(SetNumfmtCommand.id, {
            values: [{ row: 0, col: 5, pattern: '0.00E+00' }],
        })).resolves.toBe(true);
        expect(numfmtService.getValue('test', 'sheet1', 0, 5)).toEqual({ pattern: '0.00E+00' });

        await expect(commandService.executeCommand(SetNumfmtCommand.id, {
            values: [{ row: 0, col: 5, pattern: DEFAULT_TEXT_FORMAT_EXCEL }],
        })).resolves.toBe(true);
        expect(numfmtService.getValue('test', 'sheet1', 0, 5)).toEqual({ pattern: DEFAULT_TEXT_FORMAT_EXCEL });

        await expect(commandService.executeCommand(SetNumfmtCommand.id, {
            values: [{ row: 0, col: 5 }],
        })).resolves.toBe(true);
        expect(numfmtService.getValue('test', 'sheet1', 0, 5)).toBeNull();
    });

    it('adds decimals to general scientific notation numeric values with a scientific format', async () => {
        selectionService.addSelections([
            {
                range: { startRow: 0, startColumn: 5, endRow: 0, endColumn: 5, rangeType: RANGE_TYPE.NORMAL },
                primary: null,
                style: null,
            },
        ]);

        await expect(commandService.executeCommand(AddDecimalCommand.id)).resolves.toBe(true);

        expect(numfmtService.getValue('test', 'sheet1', 0, 5)).toEqual({ pattern: '0.000E+00' });
    });

    it('adds decimals based on the current mantissa decimals for general scientific notation numeric values', async () => {
        selectionService.addSelections([
            {
                range: { startRow: 0, startColumn: 6, endRow: 0, endColumn: 6, rangeType: RANGE_TYPE.NORMAL },
                primary: null,
                style: null,
            },
        ]);

        await expect(commandService.executeCommand(AddDecimalCommand.id)).resolves.toBe(true);

        expect(numfmtService.getValue('test', 'sheet1', 0, 6)).toEqual({ pattern: '0.00000E+00' });
    });

    it('adds decimals to mixed general numbers without forcing regular numbers into scientific format', async () => {
        selectionService.addSelections([
            {
                range: { startRow: 0, startColumn: 0, endRow: 0, endColumn: 0, rangeType: RANGE_TYPE.NORMAL },
                primary: null,
                style: null,
            },
            {
                range: { startRow: 0, startColumn: 6, endRow: 0, endColumn: 6, rangeType: RANGE_TYPE.NORMAL },
                primary: null,
                style: null,
            },
        ]);

        await expect(commandService.executeCommand(AddDecimalCommand.id)).resolves.toBe(true);

        expect(numfmtService.getValue('test', 'sheet1', 0, 0)).toEqual({ pattern: '0.00000' });
        expect(numfmtService.getValue('test', 'sheet1', 0, 6)).toEqual({ pattern: '0.00000E+00' });
    });

    it('subtracts decimals from general scientific notation numeric values with a scientific format', async () => {
        selectionService.addSelections([
            {
                range: { startRow: 0, startColumn: 5, endRow: 0, endColumn: 5, rangeType: RANGE_TYPE.NORMAL },
                primary: null,
                style: null,
            },
        ]);

        await expect(commandService.executeCommand(SubtractDecimalCommand.id)).resolves.toBe(true);

        expect(numfmtService.getValue('test', 'sheet1', 0, 5)).toEqual({ pattern: '0.0E+00' });
    });

    it('subtracts decimals based on the current mantissa decimals for general scientific notation numeric values', async () => {
        selectionService.addSelections([
            {
                range: { startRow: 0, startColumn: 6, endRow: 0, endColumn: 6, rangeType: RANGE_TYPE.NORMAL },
                primary: null,
                style: null,
            },
        ]);

        await expect(commandService.executeCommand(SubtractDecimalCommand.id)).resolves.toBe(true);

        expect(numfmtService.getValue('test', 'sheet1', 0, 6)).toEqual({ pattern: '0.000E+00' });
    });

    it('adds and subtracts decimals based on selections and existing formats', async () => {
        selectionService.addSelections([
            {
                range: { startRow: 0, startColumn: 0, endRow: 0, endColumn: 0, rangeType: RANGE_TYPE.NORMAL },
                primary: null,
                style: null,
            },
            {
                range: { startRow: 1, startColumn: 0, endRow: 1, endColumn: 0, rangeType: RANGE_TYPE.NORMAL },
                primary: null,
                style: null,
            },
        ]);

        await expect(commandService.executeCommand(AddDecimalCommand.id)).resolves.toBe(true);

        expect(numfmtService.getValue('test', 'sheet1', 0, 0)).toEqual({ pattern: '0.000' });
        expect(numfmtService.getValue('test', 'sheet1', 1, 0)).toEqual({ pattern: '0.000' });

        await expect(commandService.executeCommand(SubtractDecimalCommand.id)).resolves.toBe(true);

        expect(numfmtService.getValue('test', 'sheet1', 0, 0)).toEqual({ pattern: '0.00' });
        expect(numfmtService.getValue('test', 'sheet1', 1, 0)).toEqual({ pattern: '0.00' });
    });

    it('subtracts decimals from raw numeric cells when no number format exists yet', async () => {
        selectionService.addSelections([
            {
                range: { startRow: 0, startColumn: 0, endRow: 0, endColumn: 0, rangeType: RANGE_TYPE.NORMAL },
                primary: null,
                style: null,
            },
        ]);

        await expect(commandService.executeCommand(SubtractDecimalCommand.id)).resolves.toBe(true);

        expect(numfmtService.getValue('test', 'sheet1', 0, 0)).toEqual({ pattern: '0' });
    });

    it('applies percent and currency formats to current selections', async () => {
        selectionService.addSelections([
            {
                range: { startRow: 0, startColumn: 3, endRow: 0, endColumn: 3, rangeType: RANGE_TYPE.NORMAL },
                primary: null,
                style: null,
            },
        ]);

        await expect(commandService.executeCommand(SetPercentCommand.id)).resolves.toBe(true);
        expect(numfmtService.getValue('test', 'sheet1', 0, 3)).toEqual({ pattern: '0%' });

        selectionService.addSelections([
            {
                range: { startRow: 0, startColumn: 4, endRow: 0, endColumn: 4, rangeType: RANGE_TYPE.NORMAL },
                primary: null,
                style: null,
            },
        ]);

        get(RegionService).setRegion(LocaleType.FR_FR);
        await expect(commandService.executeCommand(SetCurrencyCommand.id)).resolves.toBe(true);
        expect(numfmtService.getValue('test', 'sheet1', 0, 4)).toEqual({
            pattern: getCurrencyFormat(LocaleType.FR_FR),
        });
    });

    it('keeps date and time patterns untouched when decimals cannot change', async () => {
        selectionService.addSelections([
            {
                range: { startRow: 0, startColumn: 0, endRow: 0, endColumn: 0, rangeType: RANGE_TYPE.NORMAL },
                primary: null,
                style: null,
            },
        ]);

        for (const pattern of ['dd.mm.yyyy', 'yyyy. mm. dd.', 'mm:ss.0', 'hh:mm:ss.000', 'dd.mm.yyyy hh:mm:ss.000']) {
            await commandService.executeCommand(SetNumfmtCommand.id, { values: [{ row: 0, col: 0, pattern }] });

            await expect(commandService.executeCommand(AddDecimalCommand.id)).resolves.toBe(false);
            await expect(commandService.executeCommand(SubtractDecimalCommand.id)).resolves.toBe(false);
            expect(numfmtService.getValue('test', 'sheet1', 0, 0)).toEqual({ pattern });
        }
    });

    it('returns false for quick commands when there is no current selection', async () => {
        await expect(commandService.executeCommand(AddDecimalCommand.id)).resolves.toBe(false);
        await expect(commandService.executeCommand(SubtractDecimalCommand.id)).resolves.toBe(false);
        await expect(commandService.executeCommand(SetPercentCommand.id)).resolves.toBe(false);
        await expect(commandService.executeCommand(SetCurrencyCommand.id)).resolves.toBe(false);
    });
});

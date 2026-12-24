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
import type {
    IInsertColCommandParams,
    IInsertRowCommandParams,
    IMoveColsCommandParams,
    IMoveRowsCommandParams,
    IRemoveRowColCommandParams,
    IRemoveSheetCommandParams,
    ISetRangeValuesMutationParams,
    ISetSelectionsOperationParams,
} from '@univerjs/sheets';
import {
    Direction,
    ICommandService,
    Inject,
    Injector,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    Plugin,
    RANGE_TYPE,
    RedoCommandId,
    sequenceExecute,
    UndoCommand,
    UndoCommandId,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    CopySheetCommand,
    InsertColByRangeCommand,
    InsertColCommand,
    InsertColMutation,
    InsertRowByRangeCommand,
    InsertRowCommand,
    InsertRowMutation,
    InsertSheetMutation,
    MoveColsCommand,
    MoveColsMutation,
    MoveRangeCommand,
    MoveRangeMutation,
    MoveRowsCommand,
    MoveRowsMutation,
    RangeThemeStyle,
    RefRangeService,
    RemoveColByRangeCommand,
    RemoveColCommand,
    RemoveColMutation,
    RemoveRowByRangeCommand,
    RemoveRowCommand,
    RemoveRowMutation,
    RemoveSheetCommand,
    RemoveSheetMutation,
    SetRangeValuesMutation,
    SetRowHiddenMutation,
    SetSelectionsOperation,
    SheetInterceptorService,
    SheetLazyExecuteScheduleService,
    SheetRangeThemeModel,
    SheetsSelectionsService,
    UniverSheetsPlugin,
    ZebraCrossingCacheController,
} from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    RemoveSheetsFilterMutation,
    SetSheetsFilterCriteriaMutation,
    SetSheetsFilterRangeMutation,
} from '../../commands/mutations/sheets-filter.mutation';
import { UniverSheetsFilterPlugin } from '../../plugin';
import { SHEET_FILTER_SNAPSHOT_ID, SheetsFilterService } from '../../services/sheet-filter.service';
import { SheetsFilterController } from '../sheets-filter.controller';

function testWorkbookDataWithFilterFactory(): IWorkbookData {
    return {
        id: 'test',
        appVersion: '3.0.0-alpha',
        sheets: {
            sheet1: {
                id: 'sheet1',
                cellData: {
                    0: {
                        0: {
                            v: 'A1',
                        },
                        1: {
                            v: 'B1',
                        },
                        2: {
                            v: 'C1',
                        },
                        3: {
                            v: 'D1',
                        },
                    },
                    1: {
                        0: {
                            v: 'A2',
                        },
                        1: {
                            v: 'B2',
                        },
                        2: {
                            v: 'C2',
                        },
                        3: {
                            v: 'D2',
                        },
                    },
                    2: {
                        0: {
                            v: 'A3',
                        },
                        1: {
                            v: 'B3',
                        },
                        2: {
                            v: 'C3',
                        },
                        3: {
                            v: 'D3',
                        },
                    },
                    3: {
                        0: {
                            v: 'A',
                        },
                        1: {
                            v: 'B',
                        },
                        2: {
                            v: 'C',
                        },
                        3: {
                            v: 'D',
                        },
                    },
                    4: {
                        0: {
                            v: 'H',
                        },
                    },
                },
                name: 'Sheet-001',
            },
        },
        resources: [
            {
                name: SHEET_FILTER_SNAPSHOT_ID,
                data: JSON.stringify({
                    sheet1: {
                        ref: { startRow: 3, startColumn: 0, endRow: 5, endColumn: 5 },
                        filterColumns: [{ colId: 0, filters: { blank: true } }],
                        cachedFilteredOut: [4],
                    },
                }),
            },
        ],
        locale: LocaleType.ZH_CN,
        name: '',
        sheetOrder: [],
        styles: {},
    };
}

function createFilterControllerTestBed(workbookData?: IWorkbookData) {
    const univer = new Univer();
    const injector = univer.__getInjector();
    const get = injector.get.bind(injector);

    class SheetsFilterTestPlugin extends Plugin {
        static override type = UniverInstanceType.UNIVER_SHEET;
        static override pluginName = 'SheetsFilterTestPlugin';

        constructor(_config: unknown, @Inject(Injector) protected readonly _injector: Injector) {
            super();
        }

        override onStarting(): void {
            this._injector.add([RefRangeService]);
            this._injector.add([SheetsFilterService]);
            this._injector.add([SheetRangeThemeModel]);
            this._injector.add([ZebraCrossingCacheController]);
            this._injector.add([SheetsFilterController]);
            this._injector.add([SheetsSelectionsService]);
            this._injector.add([SheetInterceptorService]);
            this._injector.add([SheetLazyExecuteScheduleService]);
            // Construct the service before the unit exists so worksheets get a row-filter interceptor.
            this._injector.get(SheetInterceptorService);
        }

        override onReady(): void {
            this._injector.get(SheetsFilterController);
        }
    }

    univer.registerPlugin(SheetsFilterTestPlugin);

    const sheet = univer.createUnit(UniverInstanceType.UNIVER_SHEET, workbookData ?? testWorkbookDataWithFilterFactory());

    const sheetsFilterService = get(SheetsFilterService);
    const commandService = get(ICommandService);

    ([
        MoveRowsCommand,
        MoveRowsMutation,
        MoveColsCommand,
        MoveColsMutation,
        InsertColMutation,
        InsertColByRangeCommand,
        InsertRowByRangeCommand,
        RemoveRowCommand,
        RemoveRowMutation,
        RemoveColCommand,
        RemoveColMutation,
        RemoveColByRangeCommand,
        RemoveRowByRangeCommand,
        SetSelectionsOperation,
        SetRangeValuesMutation,
        CopySheetCommand,
        InsertSheetMutation,
        MoveRangeCommand,
        MoveRangeMutation,
    ]
    ).forEach((command) => commandService.registerCommand(command));

    return {
        univer,
        get,
        sheet,
        sheetsFilterService,
        commandService,
    };
}

describe('test controller of sheets filter', () => {
    let univer: Univer;
    let get: Injector['get'];
    let commandService: ICommandService;
    let sheetsFilterService: SheetsFilterService;
    let instanceService: IUniverInstanceService;

    beforeEach(() => {
        const testBed = createFilterControllerTestBed();
        univer = testBed.univer;
        get = testBed.get;

        get(LocaleService).load({ 'zh-CN': {} });

        commandService = get(ICommandService);
        sheetsFilterService = get(SheetsFilterService);
        instanceService = get(IUniverInstanceService);
        instanceService.setCurrentUnitForType('test');
        instanceService.focusUnit('test');
    });

    afterEach(() => {
        univer.dispose();
    });

    it('reports whether the current sheet filter hides any rows', async () => {
        const unitId = 'test';
        const subUnitId = 'sheet1';
        const sheet = instanceService.getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
        expect(sheet.mayFilterRows()).toBe(true);
        expect(sheet.getRowFiltered(4)).toBe(true);

        const params = { unitId, subUnitId, col: 0 };
        expect(await commandService.executeCommand(SetSheetsFilterCriteriaMutation.id, { ...params, criteria: null })).toBe(true);
        expect(sheet.mayFilterRows()).toBe(false);
        expect(sheet.getRowFiltered(4)).toBe(false);

        expect(await commandService.executeCommand(SetSheetsFilterCriteriaMutation.id, {
            ...params,
            criteria: { colId: 0, filters: { filters: ['H'] } },
        })).toBe(true);
        expect(sheet.mayFilterRows()).toBe(true);
        expect(sheet.getRowFiltered(5)).toBe(true);
    });

    it.each([true, false])('filters by the published stripe colors with an intervening style read: %s', (readStyle) => {
        const target = { unitId: 'test', subUnitId: 'sheet1' };
        const sheet = instanceService.getUnit<Workbook>(target.unitId)!.getSheetBySheetId(target.subUnitId)!;
        const range = { startRow: 0, endRow: 4, startColumn: 0, endColumn: 1 };
        get(SheetRangeThemeModel).registerRangeThemeRule('default', { ...target, range });
        const fill = sheet.getComposedCellStyle(1, 0).bg!.rgb!;
        expect(commandService.syncExecuteCommand(SetSheetsFilterRangeMutation.id, { ...target, range })).toBe(true);
        expect(commandService.syncExecuteCommand(SetSheetsFilterCriteriaMutation.id, {
            ...target,
            col: 0,
            criteria: { colId: 0, filters: { filters: ['A3', 'A', 'H'] } },
        })).toBe(true);
        expect(sheet.isRowFiltered(1)).toBe(true);
        if (readStyle) {
            expect(sheet.getComposedCellStyle(2, 0).bg?.rgb).toBe(fill);
        }

        expect(commandService.syncExecuteCommand(SetSheetsFilterCriteriaMutation.id, {
            ...target,
            col: 0,
            criteria: { colId: 0, colorFilters: { cellFillColors: [fill] } },
        })).toBe(true);
        const model = sheetsFilterService.getFilterModel(target.unitId, target.subUnitId)!;
        expect(model.serialize().cachedFilteredOut).toEqual([3]);
    });

    it('updates a background sheet’s stripe parity and last row border when its filter is changed or removed', () => {
        const headless = new Univer();
        try {
            headless.registerPlugin(UniverSheetsPlugin);
            headless.registerPlugin(UniverSheetsFilterPlugin);
            const data = testWorkbookDataWithFilterFactory();
            data.resources = [];
            data.sheetOrder = ['sheet1', 'sheet2'];
            data.sheets.sheet2 = { id: 'sheet2' };
            const book = headless.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, data);
            const injector = headless.__getInjector();
            injector.get(IUniverInstanceService).focusUnit(data.id);
            const commands = injector.get(ICommandService);
            const themes = injector.get(SheetRangeThemeModel);
            const target = { unitId: data.id, subUnitId: 'sheet1' };
            const range = { startRow: 0, endRow: 4, startColumn: 0, endColumn: 1 };
            const theme = new RangeThemeStyle('striped', {
                firstRowStyle: { bg: { rgb: '#ffffff' } },
                secondRowStyle: { bg: { rgb: '#eeeeee' } },
                lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
            });
            themes.registerRangeThemeStyle(data.id, theme);
            themes.registerRangeThemeRule(theme.getName(), { ...target, range });
            const readStyle = (row: number) => themes.getCellStyle(target.unitId, target.subUnitId, row, 0);
            expect(readStyle(4)?.bd?.b).toBeDefined();
            const unfilteredStripe = readStyle(3)?.bg?.rgb;

            const update = vi.spyOn(injector.get(ZebraCrossingCacheController), 'updateZebraCrossingCache');
            for (let index = 0; index < 3; index++) {
                expect(commands.syncExecuteCommand(SetSheetsFilterRangeMutation.id, { ...target, range })).toBe(true);
            }
            update.mockClear();
            book.setActiveSheet(book.getSheetBySheetId('sheet2')!);
            expect(update).not.toHaveBeenCalled();
            expect(commands.syncExecuteCommand(SetSheetsFilterCriteriaMutation.id, {
                ...target,
                col: 0,
                criteria: { colId: 0, filters: { filters: ['A2', 'A'] } },
            })).toBe(true);
            expect(update).toHaveBeenCalledExactlyOnceWith(data.id, 'sheet1');
            expect(readStyle(3)?.bg?.rgb).not.toBe(unfilteredStripe);
            expect(readStyle(3)?.bd?.b).toBeDefined();
            expect(readStyle(4)?.bd?.b).toBeUndefined();

            update.mockClear();
            expect(commands.syncExecuteCommand(RemoveSheetsFilterMutation.id, target)).toBe(true);
            expect(update).toHaveBeenCalledExactlyOnceWith(data.id, 'sheet1');
            expect(readStyle(3)?.bg?.rgb).toBe(unfilteredStripe);
            expect(readStyle(3)?.bd?.b).toBeUndefined();
            expect(readStyle(4)?.bd?.b).toBeDefined();
        } finally {
            headless.dispose();
        }
    });

    it('invalidates an already-read theme when the filter plugin loads a workbook’s saved filter', async () => {
        const headless = new Univer();
        try {
            headless.registerPlugin(UniverSheetsPlugin);
            const target = { unitId: 'late-filter', subUnitId: 'sheet1' };
            const range = { startRow: 0, endRow: 4, startColumn: 0, endColumn: 1 };
            const data = testWorkbookDataWithFilterFactory();
            data.id = target.unitId;
            data.resources = [{
                name: SHEET_FILTER_SNAPSHOT_ID,
                data: JSON.stringify({
                    sheet1: {
                        ref: range,
                        filterColumns: [{ colId: 0, filters: { blank: true } }],
                        cachedFilteredOut: [4],
                    },
                }),
            }];
            headless.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, data);
            const injector = headless.__getInjector();
            injector.get(IUniverInstanceService).focusUnit(target.unitId);
            const themes = injector.get(SheetRangeThemeModel);
            const theme = new RangeThemeStyle('last-visible-row', {
                lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
            });
            themes.registerRangeThemeStyle(target.unitId, theme);
            themes.registerRangeThemeRule(theme.getName(), { ...target, range });
            expect(themes.getCellStyle(target.unitId, target.subUnitId, 4, 0)?.bd?.b).toBeDefined();

            headless.registerPlugin(UniverSheetsFilterPlugin);
            await vi.waitFor(() => {
                const sheetFilter = injector.get(SheetsFilterService).getFilterModel(target.unitId, target.subUnitId);
                expect(sheetFilter?.isRowFiltered(4)).toBe(true);
            });
            expect(themes.getCellStyle(target.unitId, target.subUnitId, 3, 0)?.bd?.b).toBeDefined();
            expect(themes.getCellStyle(target.unitId, target.subUnitId, 4, 0)?.bd?.b).toBeUndefined();
        } finally {
            headless.dispose();
        }
    });

    it('isolates filter subscriptions when unitId and subUnitId contain NUL characters', () => {
        const headless = new Univer();
        try {
            headless.registerPlugin(UniverSheetsPlugin);
            headless.registerPlugin(UniverSheetsFilterPlugin);
            const range = { startRow: 0, endRow: 4, startColumn: 0, endColumn: 1 };

            const createBookData = (unitId: string, subUnitId: string): IWorkbookData => {
                const base = testWorkbookDataWithFilterFactory();
                const sheet = { ...base.sheets.sheet1, id: subUnitId };
                return {
                    ...base,
                    id: unitId,
                    sheetOrder: [subUnitId],
                    sheets: { [subUnitId]: sheet },
                };
            };

            const firstTarget = { unitId: 'a', subUnitId: 'b\0c' };
            const secondTarget = { unitId: 'a\0b', subUnitId: 'c' };
            headless.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, createBookData(firstTarget.unitId, firstTarget.subUnitId));
            headless.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, createBookData(secondTarget.unitId, secondTarget.subUnitId));

            const injector = headless.__getInjector();
            injector.get(IUniverInstanceService).focusUnit(firstTarget.unitId);
            const commands = injector.get(ICommandService);
            const themes = injector.get(SheetRangeThemeModel);
            for (const target of [firstTarget, secondTarget]) {
                const theme = new RangeThemeStyle('nul-key-theme', {
                    lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
                });
                themes.registerRangeThemeStyle(target.unitId, theme);
                themes.registerRangeThemeRule(theme.getName(), { ...target, range });
            }

            expect(commands.syncExecuteCommand(SetSheetsFilterRangeMutation.id, { ...firstTarget, range })).toBe(true);
            expect(themes.getCellStyle(firstTarget.unitId, firstTarget.subUnitId, 4, 0)?.bd?.b).toBeDefined();

            expect(commands.syncExecuteCommand(SetSheetsFilterRangeMutation.id, { ...secondTarget, range })).toBe(true);
            expect(commands.syncExecuteCommand(SetSheetsFilterCriteriaMutation.id, {
                ...firstTarget,
                col: 0,
                criteria: { colId: 0, filters: { filters: ['A2', 'A'] } },
            })).toBe(true);

            expect(themes.getCellStyle(firstTarget.unitId, firstTarget.subUnitId, 3, 0)?.bd?.b).toBeDefined();
            expect(themes.getCellStyle(firstTarget.unitId, firstTarget.subUnitId, 4, 0)?.bd?.b).toBeUndefined();
        } finally {
            headless.dispose();
        }
    });

    it('invalidates last-row theme border after MoveRowsCommand moves a row past a hidden row without sheet switching', async () => {
        const headless = new Univer();
        try {
            const locale = headless.__getInjector().get(LocaleService);
            locale.load({ [LocaleType.EN_US]: {} });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');
            headless.registerPlugin(UniverSheetsPlugin);
            headless.registerPlugin(UniverSheetsFilterPlugin);
            const base = testWorkbookDataWithFilterFactory();
            base.sheetOrder = ['sheet1', 'sheet2'];
            base.sheets.sheet1.rowCount = 12;
            base.sheets.sheet2 = { id: 'sheet2', name: 'Sheet2', rowCount: 10, columnCount: 4, cellData: {} };
            const book = headless.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, base);
            const injector = headless.__getInjector();
            injector.get(IUniverInstanceService).focusUnit(base.id);
            const commands = injector.get(ICommandService);
            const themes = injector.get(SheetRangeThemeModel);
            const target = { unitId: base.id, subUnitId: 'sheet1' };

            expect(commands.syncExecuteCommand(SetSheetsFilterRangeMutation.id, {
                ...target,
                range: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 },
            })).toBe(true);

            const theme = new RangeThemeStyle('move-rows-last-border', {
                lastRowStyle: { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
            });
            themes.registerRangeThemeStyle(target.unitId, theme);
            themes.registerRangeThemeRule(theme.getName(), {
                ...target,
                range: { startRow: 3, endRow: 6, startColumn: 0, endColumn: 2 },
            });

            expect(commands.syncExecuteCommand(SetRowHiddenMutation.id, {
                ...target,
                ranges: [{ startRow: 7, endRow: 7, startColumn: 0, endColumn: 2 }],
            })).toBe(true);
            expect(themes.getCellStyle(target.unitId, target.subUnitId, 6, 0)?.bd?.b).toBeDefined();

            const sheet1 = book.getSheetBySheetId('sheet1')!;
            expect(await commands.executeCommand(MoveRowsCommand.id, {
                ...target,
                range: { startRow: 6, endRow: 6, startColumn: 0, endColumn: 2, rangeType: RANGE_TYPE.ROW },
                fromRange: { startRow: 6, endRow: 6, startColumn: 0, endColumn: 2 },
                toRange: { startRow: 8, endRow: 8, startColumn: 0, endColumn: 2 },
            })).toBe(true);
            expect(sheet1.getRowRawVisible(6)).toBe(false);
            expect(themes.getCellStyle(target.unitId, target.subUnitId, 5, 0)?.bd?.b).toBeDefined();
            expect(themes.getCellStyle(target.unitId, target.subUnitId, 6, 0)?.bd?.b).toBeUndefined();

            // Switching sheets away and back must keep zero visibility invalidations.
            const getRowVisible = vi.spyOn(sheet1, 'getRowVisible');
            book.setActiveSheet(book.getSheetBySheetId('sheet2')!);
            book.setActiveSheet(sheet1);
            expect(themes.getCellStyle(target.unitId, target.subUnitId, 5, 0)?.bd?.b).toBeDefined();
            expect(getRowVisible).not.toHaveBeenCalled();

            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(themes.getCellStyle(target.unitId, target.subUnitId, 6, 0)?.bd?.b).toBeDefined();
            expect(themes.getCellStyle(target.unitId, target.subUnitId, 5, 0)?.bd?.b).toBeUndefined();
        } finally {
            headless.dispose();
        }
    });

    describe('test remote structural range transforms', () => {
        it('shifts a filter range by the full inserted row count even when the insert ends beyond it', () => {
            const controller = get(SheetsFilterController);
            const redos = controller.handleRemoteInsertRow(
                { startRow: 0, endRow: 7, startColumn: 0, endColumn: 5 },
                'test',
                'sheet1'
            );
            expect(redos).toEqual(expect.arrayContaining([
                expect.objectContaining({
                    id: SetSheetsFilterRangeMutation.id,
                    params: expect.objectContaining({
                        range: { startRow: 11, startColumn: 0, endRow: 13, endColumn: 5 },
                    }),
                }),
            ]));
        });

        it('uses the exact remote removal interval instead of the locally visible rows', () => {
            const controller = get(SheetsFilterController);
            const redos = controller.handleRemoteRemoveRow(
                { startRow: 4, endRow: 5, startColumn: 0, endColumn: 5 },
                'test',
                'sheet1'
            );
            expect(redos).toEqual(expect.arrayContaining([
                expect.objectContaining({
                    id: SetSheetsFilterRangeMutation.id,
                    params: expect.objectContaining({
                        range: { startRow: 3, startColumn: 0, endRow: 3, endColumn: 5 },
                    }),
                }),
            ]));
        });

        it('keeps the remaining data under a replacement header when a remote move removes the header row', () => {
            const controller = get(SheetsFilterController);
            const model = sheetsFilterService.getFilterModel('test', 'sheet1')!;
            model.setRange({ startRow: 4, endRow: 9, startColumn: 0, endColumn: 2 });

            const redos = controller.handleRemoteMoveRows(
                { startRow: 4, endRow: 4, startColumn: 0, endColumn: 2 },
                { startRow: 12, endRow: 12, startColumn: 0, endColumn: 2 },
                'test',
                'sheet1'
            );

            expect(redos).toEqual(expect.arrayContaining([
                expect.objectContaining({
                    id: SetSheetsFilterRangeMutation.id,
                    params: expect.objectContaining({
                        range: { startRow: 3, startColumn: 0, endRow: 8, endColumn: 2 },
                    }),
                }),
            ]));
            expect(redos.some((mutation) => mutation.id === RemoveSheetsFilterMutation.id)).toBe(false);
        });

        it('computes large filter bounds without spreading row numbers into Math.min/max', () => {
            const controller = get(SheetsFilterController);
            const model = sheetsFilterService.getFilterModel('test', 'sheet1')!;
            model.setRange({ startRow: 5, endRow: 200005, startColumn: 0, endColumn: 0 });

            const redos = controller.handleRemoteMoveRows(
                { startRow: 5, endRow: 5, startColumn: 0, endColumn: 0 },
                { startRow: 200006, endRow: 200006, startColumn: 0, endColumn: 0 },
                'test',
                'sheet1'
            );

            expect(redos).toEqual(expect.arrayContaining([
                expect.objectContaining({
                    id: SetSheetsFilterRangeMutation.id,
                    params: expect.objectContaining({
                        range: expect.objectContaining({ startRow: 4, endRow: 200004 }),
                    }),
                }),
            ]));
        });

        it('migrates filter criteria when remote columns are inserted or removed', () => {
            const controller = get(SheetsFilterController);
            const model = sheetsFilterService.getFilterModel('test', 'sheet1')!;
            model.setRange({ startRow: 0, endRow: 5, startColumn: 1, endColumn: 3 });
            model.setCriteria(3, { colId: 3, filters: { filters: ['A'] } } as never);

            const inserted = controller.handleRemoteInsertCol(
                { startRow: 0, endRow: 5, startColumn: 0, endColumn: 0 },
                'test',
                'sheet1'
            );
            expect(inserted).toEqual(expect.arrayContaining([
                expect.objectContaining({ id: SetSheetsFilterRangeMutation.id }),
                expect.objectContaining({
                    id: SetSheetsFilterCriteriaMutation.id,
                    params: expect.objectContaining({ col: 4 }),
                }),
            ]));

            model.setRange({ startRow: 0, endRow: 5, startColumn: 1, endColumn: 3 });
            model.setCriteria(3, { colId: 3, filters: { filters: ['A'] } } as never);
            const removed = controller.handleRemoteRemoveCol(
                { startRow: 0, endRow: 5, startColumn: 1, endColumn: 1 },
                'test',
                'sheet1'
            );
            expect(removed.some((mutation) => mutation.id === RemoveSheetsFilterMutation.id)).toBe(false);
            expect(removed).toEqual(expect.arrayContaining([
                expect.objectContaining({
                    id: SetSheetsFilterRangeMutation.id,
                    params: expect.objectContaining({ range: expect.objectContaining({ startColumn: 1, endColumn: 2 }) }),
                }),
            ]));
        });
    });

    describe('test interceptor of move-rows-command', () => {
        it('should be success when move row before filter header', async () => {
            await commandService.executeCommand(SetSelectionsOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                selections: [
                    {
                        range: {
                            rangeType: RANGE_TYPE.ROW,
                            startRow: 0,
                            endRow: 0,
                        },
                    },
                ],
            });
            const result = await commandService.executeCommand(MoveRowsCommand.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                fromRange: { startRow: 0, startColumn: 0, endRow: 0, endColumn: 5 },
                toRange: { startRow: 2, startColumn: 0, endRow: 2, endColumn: 5 },
            });
            expect(result).toBeTruthy();
            expect((sheetsFilterService as SheetsFilterService).getFilterModel('test', 'sheet1')!.getRange())
                .toEqual({ startRow: 3, startColumn: 0, endRow: 5, endColumn: 5 });
            const workbook = instanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
            expect(workbook.getSheetBySheetId('sheet1')?.getCell(0, 0)?.v).toBe('A2');
            expect(workbook.getSheetBySheetId('sheet1')?.getCell(1, 0)?.v).toBe('A1');
        });
    });

    describe('test interceptor of move-cols-command', () => {
        it('should be restored when undo move cols command', async () => {
            await commandService.executeCommand(SetSelectionsOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                selections: [
                    {
                        range: {
                            rangeType: RANGE_TYPE.COLUMN,
                            startRow: 0,
                            endRow: 10,
                            startColumn: 0,
                            endColumn: 5,
                        },
                    },
                ],
            });
            const result = await commandService.executeCommand(MoveColsCommand.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                fromRange: { startRow: 0, startColumn: 0, endRow: 10, endColumn: 5 },
                toRange: { startRow: 0, startColumn: 10, endRow: 10, endColumn: 15 },
            });
            expect(result).toBeTruthy();
            expect((sheetsFilterService as SheetsFilterService).getFilterModel('test', 'sheet1')!.getRange())
                .toEqual({ startRow: 3, startColumn: 4, endRow: 5, endColumn: 9 });

            expect(await commandService.executeCommand(UndoCommand.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
            })).toBeTruthy();
            expect((sheetsFilterService as SheetsFilterService).getFilterModel('test', 'sheet1')!.getRange())
                .toEqual({ startRow: 3, startColumn: 0, endRow: 5, endColumn: 5 });
        });
    });

    describe('test extend range of filter', () => {
        it('should not be extended when edit null', async () => {
            expect(await commandService.executeCommand(SetRangeValuesMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                cellValue: {
                    6: {
                        0: {
                            f: null,
                        },
                    },
                },
            } as ISetRangeValuesMutationParams)).toBeTruthy();
            expect((sheetsFilterService as SheetsFilterService).getFilterModel('test', 'sheet1')!.getRange())
                .toEqual({ startRow: 3, startColumn: 0, endRow: 5, endColumn: 5 });
        });
        it('should be extended when edit not null', async () => {
            expect(await commandService.executeCommand(SetRangeValuesMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                cellValue: {
                    6: {
                        0: {
                            v: 'test',
                        },
                    },
                },
            } as ISetRangeValuesMutationParams)).toBeTruthy();
            expect((sheetsFilterService as SheetsFilterService).getFilterModel('test', 'sheet1')!.getRange())
                .toEqual({ startRow: 3, startColumn: 0, endRow: 6, endColumn: 5 });
        });

        it('should apply existing criteria to newly included rows', async () => {
            const filterModel = sheetsFilterService.getFilterModel('test', 'sheet1')!;
            expect(filterModel.filteredOutRows.has(6)).toBe(false);

            expect(await commandService.executeCommand(SetRangeValuesMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                cellValue: { 6: { 0: { v: 'test' } } },
            } as ISetRangeValuesMutationParams)).toBeTruthy();

            expect(filterModel.getRange().endRow).toBe(6);
            expect(filterModel.filteredOutRows.has(6)).toBe(true);
        });

        it('should not extend the range when restoring values during undo', async () => {
            const filterModel = sheetsFilterService.getFilterModel('test', 'sheet1')!;
            const originalRange = { ...filterModel.getRange() };
            const originalFilteredRows = [...filterModel.filteredOutRows];

            expect(await commandService.executeCommand(SetRangeValuesMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                cellValue: { 6: { 0: { v: 'test' } } },
                trigger: UndoCommandId,
            } as ISetRangeValuesMutationParams)).toBeTruthy();

            expect(filterModel.getRange()).toEqual(originalRange);
            expect([...filterModel.filteredOutRows]).toEqual(originalFilteredRows);
        });

        it('should apply criteria when redo extends the range', async () => {
            const filterModel = sheetsFilterService.getFilterModel('test', 'sheet1')!;

            expect(await commandService.executeCommand(SetRangeValuesMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                cellValue: { 6: { 0: { v: 'test' } } },
                trigger: RedoCommandId,
            } as ISetRangeValuesMutationParams)).toBeTruthy();

            expect(filterModel.getRange().endRow).toBe(6);
            expect(filterModel.filteredOutRows.has(6)).toBe(true);
        });
    });

    describe('test interceptor of remove-rows-command', () => {
        it('adjusts the filter using the actual deleted ranges when a private pane preserves its header', () => {
            const result = get(SheetInterceptorService).onCommandExecute({
                id: RemoveRowCommand.id,
                params: {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    range: { startRow: 1, endRow: 4, startColumn: 0, endColumn: 5 },
                    ranges: [
                        { startRow: 4, endRow: 4, startColumn: 0, endColumn: 5 },
                        { startRow: 1, endRow: 1, startColumn: 0, endColumn: 5 },
                    ],
                },
            });
            expect(sequenceExecute(result.redos, commandService).result).toBe(true);
            expect(sheetsFilterService.getFilterModel('test', 'sheet1')?.getRange())
                .toEqual({ startRow: 2, endRow: 3, startColumn: 0, endColumn: 5 });
            expect(sequenceExecute(result.undos, commandService).result).toBe(true);
            expect(sheetsFilterService.getFilterModel('test', 'sheet1')?.getRange())
                .toEqual({ startRow: 3, endRow: 5, startColumn: 0, endColumn: 5 });
        });

        it('filter range should move up if remove rows before filter header', async () => {
            expect(await commandService.executeCommand(SetSelectionsOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                selections: [
                    {
                        range: {
                            rangeType: RANGE_TYPE.ROW,
                            startRow: 0,
                            endRow: 0,
                        },
                    },
                ],
            })).toBeTruthy();
            expect(await commandService.executeCommand(RemoveRowCommand.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: { startRow: 0, startColumn: 0, endRow: 0, endColumn: 5 },
            })).toBeTruthy();
            expect((sheetsFilterService as SheetsFilterService).getFilterModel('test', 'sheet1')!.getRange())
                .toEqual({ startRow: 2, startColumn: 0, endRow: 4, endColumn: 5 });
        });
    });

    describe('test interceptor of remove-cols-command', () => {
        it('filter range should move left if remove cols before filter header', async () => {
            expect(await commandService.executeCommand(SetSheetsFilterCriteriaMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                col: 1,
                criteria: {
                    colId: 1,
                    filters: {
                        filters: ['test'],
                    },
                },
            })).toBeTruthy();
            expect(await commandService.executeCommand(SetSelectionsOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                selections: [
                    {
                        range: {
                            rangeType: RANGE_TYPE.COLUMN,
                            startRow: 0,
                            endRow: 10,
                            startColumn: 0,
                            endColumn: 0,
                        },
                    },
                ],
            })).toBeTruthy();
            expect(await commandService.executeCommand(RemoveColCommand.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: { startRow: 0, startColumn: 0, endRow: 10, endColumn: 0 },
            })).toBeTruthy();
            expect((sheetsFilterService as SheetsFilterService).getFilterModel('test', 'sheet1')!.getRange())
                .toEqual({ startRow: 3, startColumn: 0, endRow: 5, endColumn: 4 });
            expect((sheetsFilterService as SheetsFilterService).getFilterModel('test', 'sheet1')!.getAllFilterColumns()?.[0][0]).toBe(0);

            expect(await commandService.executeCommand(UndoCommand.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
            })).toBeTruthy();
            expect((sheetsFilterService as SheetsFilterService).getFilterModel('test', 'sheet1')!.getRange())
                .toEqual({ startRow: 3, startColumn: 0, endRow: 5, endColumn: 5 });
            expect((sheetsFilterService as SheetsFilterService).getFilterModel('test', 'sheet1')!.getAllFilterColumns()?.[0][0]).toBe(1);
        });
    });

    describe('test copy sheet', () => {
        it('should copy filter', async () => {
            const res = await commandService.executeCommand(CopySheetCommand.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
            });
            expect(res).toBeTruthy();
            const workbook = instanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
            const sheet2 = workbook.getSheets()[1];
            const filterModel = (sheetsFilterService as SheetsFilterService).getFilterModel('test', sheet2.getSheetId());
            expect(filterModel).toBeTruthy();
            expect(filterModel?.getFilterColumn(0)?.getColumnData()).toStrictEqual({ colId: 0, filters: { blank: true } });
        });
    });

    describe('test interceptor of move range', () => {
        it('moved range intersect with filter range should expand filter', async () => {
            const res = await commandService.executeCommand(MoveRangeCommand.id, {
                fromRange: {
                    startRow: 10,
                    startColumn: 7,
                    endRow: 16,
                    endColumn: 7,
                    rangeType: 0,
                },
                toRange: {
                    startRow: 4,
                    startColumn: 3,
                    endRow: 10,
                    endColumn: 3,
                    rangeType: 0,
                },
            });
            expect(res).toBeTruthy();
            expect((sheetsFilterService as SheetsFilterService).getFilterModel('test', 'sheet1')!.getRange())
                .toEqual({ startRow: 3, startColumn: 0, endRow: 10, endColumn: 5 });
        });
    });
});

describe('SheetsFilterController structural edits', () => {
    let univer: Univer;
    let sheetsFilterService: SheetsFilterService;
    let commandService: ICommandService;

    beforeEach(() => {
        const bed = createFilterControllerTestBed(createInterceptorWorkbook());
        univer = bed.univer;
        sheetsFilterService = bed.sheetsFilterService;
        commandService = bed.commandService;
        [InsertColCommand, InsertRowCommand, InsertRowMutation, RemoveSheetCommand, RemoveSheetMutation]
            .forEach((command) => commandService.registerCommand(command));
    });

    afterEach(() => {
        univer.dispose();
    });

    describe('Test "insert Command"', () => {
        it('insert col command, in filter range', async () => {
            const insertColCommandParams = {
                unitId: 'workbookId',
                subUnitId: 'worksheetId',
                range: {
                    startColumn: 2,
                    endColumn: 2,
                    startRow: 0,
                    endRow: 4,
                    type: RANGE_TYPE.COLUMN,
                },
                direction: Direction.RIGHT,
            } as IInsertColCommandParams;
            await commandService.executeCommand(InsertColCommand.id, insertColCommandParams);
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getRange()).toStrictEqual({ startColumn: 1, endColumn: 3, startRow: 1, endRow: 2 });
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getAllFilterColumns().map((x) => x[0])).toStrictEqual([3]);
        });

        it('insert col command, before filter range', async () => {
            const insertColCommandParams = {
                unitId: 'workbookId',
                subUnitId: 'worksheetId',
                range: {
                    startColumn: 0,
                    endColumn: 0,
                    startRow: 0,
                    endRow: 4,
                    type: RANGE_TYPE.COLUMN,
                },
                direction: Direction.LEFT,
            } as IInsertColCommandParams;
            await commandService.executeCommand(InsertColCommand.id, insertColCommandParams);
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getRange()).toStrictEqual({ startColumn: 2, endColumn: 3, startRow: 1, endRow: 2 });
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getAllFilterColumns().map((x) => x[0])).toStrictEqual([3]);
        });

        it('insert row command, in filter range', async () => {
            const insertRowCommandParams = {
                unitId: 'workbookId',
                subUnitId: 'worksheetId',
                range: {
                    startColumn: 0,
                    endColumn: 3,
                    startRow: 2,
                    endRow: 2,
                    type: RANGE_TYPE.ROW,
                },
                direction: Direction.DOWN,
            } as IInsertRowCommandParams;
            await commandService.executeCommand(InsertRowCommand.id, insertRowCommandParams);
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getRange()).toStrictEqual({ startColumn: 1, endColumn: 2, startRow: 1, endRow: 3 });
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getAllFilterColumns().map((x) => x[0])).toStrictEqual([2]);
        });

        it('insert row command, before filter range', async () => {
            const insertRowCommandParams = {
                unitId: 'workbookId',
                subUnitId: 'worksheetId',
                range: {
                    startColumn: 0,
                    endColumn: 3,
                    startRow: 0,
                    endRow: 0,
                    type: RANGE_TYPE.ROW,
                },
                direction: Direction.UP,
            } as IInsertRowCommandParams;
            await commandService.executeCommand(InsertRowCommand.id, insertRowCommandParams);
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getRange()).toStrictEqual({ startColumn: 1, endColumn: 2, startRow: 2, endRow: 3 });
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getAllFilterColumns().map((x) => x[0])).toStrictEqual([2]);
        });
    });

    describe('Test "remove Command"', () => {
        it('remove col command, in filter range', async () => {
            const removeColCommandParams = {
                unitId: 'workbookId',
                subUnitId: 'worksheetId',
                range: {
                    startColumn: 1,
                    endColumn: 1,
                    startRow: 0,
                    endRow: 4,
                    type: RANGE_TYPE.COLUMN,
                },
                direction: Direction.RIGHT,
            } as IRemoveRowColCommandParams;
            await commandService.executeCommand(RemoveColCommand.id, removeColCommandParams);
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getRange()).toStrictEqual({ startColumn: 1, endColumn: 1, startRow: 1, endRow: 2 });
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getAllFilterColumns().map((x) => x[0])).toStrictEqual([1]);
        });
        it('remove col command, before filter range', async () => {
            const removeColCommandParams = {
                unitId: 'workbookId',
                subUnitId: 'worksheetId',
                range: {
                    startColumn: 0,
                    endColumn: 0,
                    startRow: 0,
                    endRow: 4,
                    type: RANGE_TYPE.COLUMN,
                },
                direction: Direction.RIGHT,
            } as IRemoveRowColCommandParams;
            await commandService.executeCommand(RemoveColCommand.id, removeColCommandParams);
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getRange()).toStrictEqual({ startColumn: 0, endColumn: 1, startRow: 1, endRow: 2 });
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getAllFilterColumns().map((x) => x[0])).toStrictEqual([1]);
        });

        it('remove row command, in filter range', async () => {
            const removeRowCommandParams = {
                unitId: 'workbookId',
                subUnitId: 'worksheetId',
                range: {
                    startColumn: 0,
                    endColumn: 3,
                    startRow: 1,
                    endRow: 1,
                    type: RANGE_TYPE.ROW,
                },
                direction: Direction.DOWN,
            } as IRemoveRowColCommandParams;
            await commandService.executeCommand(RemoveRowCommand.id, removeRowCommandParams);
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')).toBe(null);
        });

        it('remove row command, before filter range', async () => {
            const removeRowCommandParams = {
                unitId: 'workbookId',
                subUnitId: 'worksheetId',
                range: {
                    startColumn: 0,
                    endColumn: 3,
                    startRow: 0,
                    endRow: 0,
                    type: RANGE_TYPE.ROW,
                },
                direction: Direction.DOWN,
            } as IRemoveRowColCommandParams;
            await commandService.executeCommand(RemoveRowCommand.id, removeRowCommandParams);
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getRange()).toStrictEqual({ startColumn: 1, endColumn: 2, startRow: 0, endRow: 1 });
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getAllFilterColumns().map((x) => x[0])).toStrictEqual([2]);
        });
    });

    describe('Test "move Command"', () => {
        it('move col command, filter column move to left', async () => {
            const moveColCommandParams = {
                unitId: 'workbookId',
                subUnitId: 'worksheetId',
                fromRange: {
                    startColumn: 1,
                    endColumn: 1,
                    startRow: 0,
                    endRow: 4,
                    type: RANGE_TYPE.COLUMN,
                },
                toRange: { startColumn: 3, endColumn: 3, startRow: 0, endRow: 4, type: RANGE_TYPE.COLUMN },
                direction: Direction.RIGHT,
            } as IMoveColsCommandParams;
            await commandService.executeCommand(SetSelectionsOperation.id, { unitId: 'workbookId', subUnitId: 'worksheetId', selections: [{ style: null, range: { startColumn: 1, endColumn: 1, startRow: 0, endRow: 4, rangeType: RANGE_TYPE.COLUMN }, primary: {} }] } as ISetSelectionsOperationParams);
            await commandService.executeCommand(MoveColsCommand.id, moveColCommandParams);
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getRange()).toStrictEqual({ startColumn: 1, endColumn: 1, startRow: 1, endRow: 2 });
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getAllFilterColumns().map((x) => x[0])).toStrictEqual([1]);
        });
        it('move col command, filter column move to right', async () => {
            const moveColCommandParams = {
                unitId: 'workbookId',
                subUnitId: 'worksheetId',
                fromRange: {
                    startColumn: 2,
                    endColumn: 2,
                    startRow: 0,
                    endRow: 4,
                    type: RANGE_TYPE.COLUMN,
                },
                toRange: { startColumn: 4, endColumn: 4, startRow: 0, endRow: 4, type: RANGE_TYPE.COLUMN },
                direction: Direction.RIGHT,
            } as IMoveColsCommandParams;
            await commandService.executeCommand(SetSelectionsOperation.id, { unitId: 'workbookId', subUnitId: 'worksheetId', selections: [{ style: null, range: { startColumn: 2, endColumn: 2, startRow: 0, endRow: 4, rangeType: RANGE_TYPE.COLUMN }, primary: {} }] } as ISetSelectionsOperationParams);
            await commandService.executeCommand(MoveColsCommand.id, moveColCommandParams);
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getRange()).toStrictEqual({ startColumn: 1, endColumn: 3, startRow: 1, endRow: 2 });
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getAllFilterColumns().map((x) => x[0])).toStrictEqual([3]);
        });

        it('move row command', async () => {
            const moveRowCommandParams = {
                unitId: 'workbookId',
                subUnitId: 'worksheetId',
                fromRange: {
                    startColumn: 0,
                    endColumn: 3,
                    startRow: 2,
                    endRow: 2,
                    type: RANGE_TYPE.ROW,
                },
                toRange: { startColumn: 0, endColumn: 3, startRow: 4, endRow: 4, type: RANGE_TYPE.ROW },
                direction: Direction.RIGHT,
            } as IMoveRowsCommandParams;
            await commandService.executeCommand(SetSelectionsOperation.id, { unitId: 'workbookId', subUnitId: 'worksheetId', selections: [{ style: null, range: { startColumn: 0, endColumn: 3, startRow: 2, endRow: 2, rangeType: RANGE_TYPE.ROW }, primary: {} }] } as ISetSelectionsOperationParams);
            await commandService.executeCommand(MoveRowsCommand.id, moveRowCommandParams);
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getRange()).toStrictEqual({ startColumn: 1, endColumn: 2, startRow: 1, endRow: 3 });
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId')!.getAllFilterColumns().map((x) => x[0])).toStrictEqual([2]);
        });
    });

    describe('Test "remove sheet Command"', () => {
        it('remove sheet command', async () => {
            const removeSheetCommandParams = { unitId: 'workbookId', subUnitId: 'worksheetId' } as IRemoveSheetCommandParams;
            expect(await commandService.executeCommand(RemoveSheetCommand.id, removeSheetCommandParams)).toBeTruthy();
            expect(sheetsFilterService.getFilterModel('workbookId', 'worksheetId') === null).toBeTruthy();
        });
    });
});

function createInterceptorWorkbook(): IWorkbookData {
    return {
        id: 'workbookId',
        sheetOrder: ['worksheetId'],
        name: 'UniverSheet Demo',
        appVersion: '3.0.0-alpha',
        locale: LocaleType.ZH_CN,
        styles: {},
        sheets: {
            worksheetId: {
                name: '工作表1',
                id: 'worksheetId',
                tabColor: '',
                hidden: 0,
                rowCount: 1000,
                columnCount: 20,
                zoomRatio: 1,
                scrollTop: 0,
                scrollLeft: 0,
                defaultColumnWidth: 73,
                defaultRowHeight: 19,
                mergeData: [],
                cellData: {
                    0: {
                        0: {
                            v: 'A1',
                        },
                        1: {
                            v: 'B1',
                        },
                        2: {
                            v: 'C1',
                        },
                        3: {
                            v: 'D1',
                        },
                    },
                    1: {
                        0: {
                            v: 'A2',
                        },
                        1: {
                            v: 'B2',
                        },
                        2: {
                            v: 'C2',
                        },
                        3: {
                            v: 'D2',
                        },
                    },
                    2: {
                        0: {
                            v: 'A3',
                        },
                        1: {
                            v: 'B3',
                        },
                        2: {
                            v: 'C3',
                        },
                        3: {
                            v: 'D3',
                        },
                    },
                    3: {
                        0: {
                            v: 'A4',
                        },
                        1: {
                            v: 'B4',
                        },
                        2: {
                            v: 'C4',
                        },
                        3: {
                            v: 'D4',
                        },
                    },
                    4: {
                        0: {
                            v: 'A5',
                        },
                        1: {
                            v: 'B5',
                        },
                        2: {
                            v: 'C5',
                        },
                        3: {
                            v: 'D5',
                        },
                    },
                },
                showGridlines: 1,
                rightToLeft: 0,
            },
            sheet1: {
                name: 'sheet1',
                id: 'sheet1',
                cellData: {},
            },
        },
        resources: [
            {
                name: SHEET_FILTER_SNAPSHOT_ID,
                data: JSON.stringify({
                    worksheetId: {
                        ref: {
                            startColumn: 1,
                            endColumn: 2,
                            startRow: 1,
                            endRow: 2,
                        },

                        filterColumns: [{
                            colId: 2,
                            filters: {
                                filters: ['1'],
                            },
                        }],
                        cachedFilteredOut: [],
                    },
                }),
            },
        ],
    };
};

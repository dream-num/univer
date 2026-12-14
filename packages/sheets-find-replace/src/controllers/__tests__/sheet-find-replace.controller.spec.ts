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

import type { ICellData, IRange, IWorkbookData, Workbook } from '@univerjs/core';
import type { IFindQuery, IFindReplaceProvider } from '@univerjs/find-replace';
import {
    CellValueType,
    DateSystem,
    ICommandService,
    IContextService,
    Injector,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    RedoCommand,
    RegionService,
    Styles,
    ThemeService,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { CanvasColorService, ICanvasColorService, IRenderManagerService, RENDER_RAW_FORMULA_KEY, RenderManagerService } from '@univerjs/engine-render';
import { CloseFindDialogOperation, FindBy, FindDirection, FindScope, IFindReplaceService } from '@univerjs/find-replace';
import {
    InterceptCellContentPriority,
    INTERCEPTOR_POINT,
    INumfmtService,
    SelectRangeCommand,
    SetRangeValuesCommand,
    SetWorksheetActivateCommand,
    SheetInterceptorService,
    SheetsSelectionsService,
    UniverSheetsPlugin,
} from '@univerjs/sheets';
import { SetNumfmtCommand, SheetsNumfmtCellContentController, UniverSheetsNumfmtPlugin } from '@univerjs/sheets-numfmt';
import { ScrollToCellCommand, SheetSkeletonManagerService } from '@univerjs/sheets-ui';
import enUS from '@univerjs/sheets/locale/en-US';
import { Subject } from 'rxjs';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { IHitCellOptions, ISheetCellMatch } from '../sheet-find-replace.controller';
import { SheetReplaceCommand } from '../../commands/commands/sheet-replace.command';
import { compileSheetFindQuery, hitCell, SheetFindModel, SheetsFindReplaceController } from '../sheet-find-replace.controller';
import { getEffectiveNumberFormat } from '../utils/effective-format';

vi.mock('@univerjs/sheets-ui', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@univerjs/sheets-ui')>();

    return {
        ...actual,
        getCoordByCell: vi.fn((row: number, col: number) => ({
            startX: col * 10,
            startY: row * 20,
            endX: (col + 1) * 10,
            endY: (row + 1) * 20,
        })),
    };
});

const baseQuery: IFindQuery = {
    replaceRevealed: false,
    findString: 'alpha',
    caseSensitive: false,
    matchesTheWholeCell: false,
    matchesTheWholeWord: false,
    findDirection: FindDirection.ROW,
    findScope: FindScope.SUBUNIT,
    findBy: FindBy.VALUE,
};

function createWorksheet(
    sheetId: string,
    cells: Record<string, ICellData>,
    options?: { hidden?: boolean; filteredRows?: number[]; displayedCells?: Record<string, ICellData> }
) {
    const getCellData = (row: number, col: number) => cells[`${row},${col}`];
    const getDisplayedCellData = (row: number, col: number) => options?.displayedCells?.[`${row},${col}`] ?? getCellData(row, col);

    return {
        getSheetId: () => sheetId,
        getRowCount: () => 4,
        getColumnCount: () => 4,
        isSheetHidden: () => !!options?.hidden,
        getMergedCell: () => null,
        getRowFiltered: (row: number) => options?.filteredRows?.includes(row) ?? false,
        getRowRawVisible: () => true,
        getColVisible: () => true,
        getCell: vi.fn((row: number, col: number) => getDisplayedCellData(row, col) ?? null),
        getCellRaw: vi.fn((row: number, col: number) => getCellData(row, col) ?? null),
        getCellWithFilteredInterceptors: (row: number, col: number) => getCellData(row, col) ?? null,
        getRowStyle: () => null,
        getColumnStyle: () => null,
        getDefaultCellStyleInternal: () => null,
        getComposedCellStyleByCellData: () => ({}),
        * iterateByRow(range: IRange) {
            for (let row = range.startRow; row <= range.endRow; row++) {
                for (let col = range.startColumn; col <= range.endColumn; col++) {
                    const value = getDisplayedCellData(row, col);
                    if (value) {
                        yield { row, col, value };
                    }
                }
            }
        },
        * iterateByColumn(range: IRange) {
            for (let col = range.startColumn; col <= range.endColumn; col++) {
                for (let row = range.startRow; row <= range.endRow; row++) {
                    const value = getDisplayedCellData(row, col);
                    if (value) {
                        yield { row, col, value };
                    }
                }
            }
        },
    } as any;
}

function createWorkbook(activeSheet: any, sheets = [activeSheet]) {
    const styles = new Styles({});
    return {
        getStyles: () => styles,
        getSnapshot: () => ({ locale: LocaleType.EN_US }),
        getDateSystem: () => DateSystem.Date1900,
        getUnitId: () => 'unit-1',
        type: UniverInstanceType.UNIVER_SHEET,
        getActiveSheet: vi.fn(() => activeSheet),
        getSheets: vi.fn(() => sheets),
        getSheetOrders: vi.fn(() => sheets.map((sheet) => sheet.getSheetId())),
        getSheetBySheetId: vi.fn((sheetId: string) => sheets.find((sheet) => sheet.getSheetId() === sheetId)),
        activeSheet$: new Subject<any>(),
    } as any;
}

function createModel(
    workbook: any,
    selections: any[] = [{ range: { startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 } }],
    overrides: {
        skeletonService?: any;
        renderManagerService?: any;
        themeService?: any;
    } = {}
) {
    const skeletonService = overrides.skeletonService ?? {
        currentSkeleton$: new Subject<any>(),
        getCurrentSkeleton: vi.fn(() => null),
    };
    const commandService = {
        executeCommand: vi.fn(() => Promise.resolve(true)),
        onCommandExecuted: vi.fn(() => ({ dispose: vi.fn() })),
    };
    const contextService = { setContextValue: vi.fn() };
    const selectionService = {
        getWorkbookSelections: vi.fn(() => ({
            getCurrentSelections: vi.fn(() => selections),
            getCurrentLastSelection: vi.fn(() => selections.at(-1)),
        })),
    };

    const injector = new Injector([
        [INumfmtService, { useValue: { getValue: () => undefined } }],
        [LocaleService],
        [RegionService],
        [IUniverInstanceService, { useValue: {} }],
        [IRenderManagerService, { useValue: overrides.renderManagerService ?? { getRenderUnitById: vi.fn(() => null) } }],
        [ICommandService, { useValue: commandService }],
        [IContextService, { useValue: contextService }],
        [ThemeService, { useValue: overrides.themeService ?? { getColorFromTheme: vi.fn(() => '#ff0') } }],
        [SheetsSelectionsService, { useValue: selectionService }],
    ]);
    const model = injector.createInstance(SheetFindModel, workbook, skeletonService as any);
    onTestFinished(() => {
        model.dispose();
        injector.dispose();
    });

    return { model, commandService, contextService, skeletonService };
}

function createProvider(workbook: Workbook | null) {
    const skeletonService = {
        currentSkeleton$: new Subject<unknown>(),
        getCurrentSkeleton: vi.fn(() => null),
    };
    const commandService = {
        registerCommand: vi.fn(() => ({ dispose: vi.fn() })),
        executeCommand: vi.fn(() => Promise.resolve(true)),
        onCommandExecuted: vi.fn(() => ({ dispose: vi.fn() })),
    };
    const contextValue$ = new Subject<boolean>();
    let provider!: IFindReplaceProvider;
    const terminate = vi.fn();
    const injector = new Injector([
        [INumfmtService, { useValue: { getValue: () => undefined } }],
        [LocaleService],
        [RegionService],
        [IUniverInstanceService, { useValue: { getCurrentUnitOfType: () => workbook } }],
        [IRenderManagerService, { useValue: { getRenderUnitById: () => ({ with: () => skeletonService }) } }],
        [ICommandService, { useValue: commandService }],
        [IContextService, { useValue: { subscribeContextValue$: () => contextValue$, setContextValue: vi.fn() } }],
        [IFindReplaceService, { useValue: {
            registerFindReplaceProvider: (registeredProvider: IFindReplaceProvider) => {
                provider = registeredProvider;
                return { dispose: vi.fn() };
            },
            terminate,
        } }],
        [ThemeService, { useValue: { getColorFromTheme: () => '#ff0' } }],
        [SheetsSelectionsService, { useValue: { getWorkbookSelections: () => ({
            getCurrentSelections: () => [],
            getCurrentLastSelection: () => null,
        }) } }],
        [SheetsFindReplaceController],
    ]);
    const controller = injector.get(SheetsFindReplaceController);
    onTestFinished(() => {
        provider.terminate();
        injector.dispose();
    });
    return { provider, controller, commandService, contextValue$, terminate };
}

describe('SheetsFindReplaceController integration', () => {
    it('registers a real sheets provider, preprocesses queries and closes on editor activation', async () => {
        const activeSheet = createWorksheet('sheet-1', {
            '0,0': { v: 'Alpha' },
            '0,1': { v: 'beta' },
            '1,0': { f: '=SUM(1)', v: 'alpha result' },
            '2,0': { v: 'alpha filtered' },
        }, { filteredRows: [2] });
        const { provider, controller, commandService, contextValue$, terminate } = createProvider(createWorkbook(activeSheet));

        contextValue$.next(true);
        const [model] = await provider.find({ ...baseQuery, findString: 'ALPHA' });

        expect(commandService.registerCommand).toHaveBeenCalledWith(SheetReplaceCommand);
        expect(commandService.executeCommand).toHaveBeenCalledWith(CloseFindDialogOperation.id);
        expect(model.getMatches().map((match) => (match as ISheetCellMatch).range.range.startRow)).toEqual([0, 1]);
        expect(model.getMatches().map((match) => match.replaceable)).toEqual([true, false]);

        controller.dispose();
        expect(terminate).toHaveBeenCalledOnce();
    });

    it('returns no models when the provider has no active workbook', async () => {
        const { provider } = createProvider(null);
        await expect(provider.find(baseQuery)).resolves.toEqual([]);
    });

    it.each([
        { name: 'single spaces', findString: ' ', columns: [1, 2, 3, 4, 5, 6, 8] },
        { name: 'consecutive spaces', findString: '  ', columns: [4] },
        { name: 'tabs', findString: '\t', columns: [9] },
        { name: 'nonbreaking spaces', findString: '\u00A0', columns: [10] },
        { name: 'leading spaces', findString: ' Alpha', columns: [2] },
        { name: 'trailing spaces ignoring case', findString: 'alpha ', columns: [1, 3, 6, 8] },
        { name: 'trailing spaces matching case', findString: 'alpha ', caseSensitive: true, columns: [] },
        { name: 'spaces in raw formulas', findString: ' ', findBy: FindBy.FORMULA, columns: [1, 2, 3, 4, 5, 6, 7] },
        { name: 'a cell containing one space', findString: ' ', matchesTheWholeCell: true, columns: [5] },
        { name: 'a cell containing two spaces', findString: '  ', matchesTheWholeCell: true, columns: [4] },
        { name: 'whole cells with leading spaces', findString: ' Alpha', matchesTheWholeCell: true, columns: [2] },
        { name: 'whole cells with trailing spaces', findString: 'Alpha ', matchesTheWholeCell: true, columns: [3] },
        { name: 'whole cells without spaces', findString: 'Alpha', matchesTheWholeCell: true, columns: [0] },
    ])('preserves whitespace when finding $name', async ({ columns, name: _name, ...query }) => {
        const univer = new Univer();
        onTestFinished(() => univer.dispose());
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'unit-1',
            sheetOrder: ['sheet-1'],
            sheets: {
                'sheet-1': {
                    id: 'sheet-1',
                    rowCount: 1,
                    columnCount: 11,
                    cellData: {
                        0: {
                            0: { v: 'Alpha' },
                            1: { v: 'Alpha Beta' },
                            2: { v: ' Alpha' },
                            3: { v: 'Alpha ' },
                            4: { v: '  ' },
                            5: { v: ' ' },
                            6: { p: { id: 'rich-text', documentStyle: {}, body: { dataStream: 'Alpha Beta\r\n' } } },
                            7: { f: '="Alpha Beta"', v: 'AlphaBeta' },
                            8: { f: '="AlphaBeta"', v: 'Alpha Beta' },
                            9: { v: '\t' },
                            10: { v: 'Alpha\u00A0Beta' },
                        },
                    },
                },
            },
        });
        const { provider } = createProvider(workbook);
        const [model] = await provider.find({ ...baseQuery, ...query });

        expect(model.getMatches().map((match) => (match as ISheetCellMatch).range.range.startColumn)).toEqual(columns);
    });

    it.each([FindBy.VALUE, FindBy.FORMULA])('replaces literal spaces without changing unrelated cells in mode %s', async (findBy) => {
        const activeSheet = createWorksheet('sheet-1', {
            '0,0': { v: 'Alpha' },
            '0,1': { v: 'Alpha Beta' },
            '1,0': { p: { body: { dataStream: 'Alpha Beta\r\n' } } as any },
            '1,1': { f: '="Alpha Beta"', v: 'AlphaBeta' },
        });
        const { provider, commandService } = createProvider(createWorkbook(activeSheet));
        const [model] = await provider.find({ ...baseQuery, findString: ' ', findBy });

        await model.replaceAll('-');

        expect(commandService.executeCommand).toHaveBeenCalledWith(SheetReplaceCommand.id, {
            unitId: 'unit-1',
            replacements: [{
                count: findBy === FindBy.FORMULA ? 3 : 2,
                subUnitId: 'sheet-1',
                value: {
                    0: { 1: { v: 'Alpha-Beta', t: CellValueType.STRING } },
                    1: {
                        0: { p: { body: expect.objectContaining({ dataStream: 'Alpha-Beta\r\n' }) } },
                        ...(findBy === FindBy.FORMULA ? { 1: { f: '="Alpha-Beta"', v: null } } : {}),
                    },
                },
            }],
        });
    });
});

describe('SheetFindModel search and replace', () => {
    it('finds in selected ranges with deduplication and toggles raw formula mode', () => {
        const activeSheet = createWorksheet('sheet-1', {
            '0,0': { v: 'alpha' },
            '0,1': { v: 'alpha again' },
            '1,0': { v: 'beta' },
        });
        const workbook = createWorkbook(activeSheet);
        const { model, contextService } = createModel(workbook, [
            { range: { startRow: 0, startColumn: 0, endRow: 0, endColumn: 1 } },
            { range: { startRow: 0, startColumn: 1, endRow: 1, endColumn: 1 } },
        ]);

        const complete = model.findInActiveWorksheet({ ...baseQuery, findBy: FindBy.FORMULA });

        expect(contextService.setContextValue).not.toHaveBeenCalled();
        expect(complete.results).toHaveLength(2);
        expect(complete.results.map((match: any) => match.range.range.startColumn)).toEqual([0, 1]);
        expect(model.matchesCount).toBe(2);

        model.start({ ...baseQuery, findBy: FindBy.FORMULA, findString: '=sum' });
        expect(contextService.setContextValue).toHaveBeenCalledWith(RENDER_RAW_FORMULA_KEY, true);

        model.dispose();
        expect(contextService.setContextValue).toHaveBeenLastCalledWith(RENDER_RAW_FORMULA_KEY, false);
    });

    it('finds across visible workbook sheets and skips hidden sheets', () => {
        const sheet1 = createWorksheet('sheet-1', { '0,0': { v: 'alpha' } });
        const sheet2 = createWorksheet('sheet-2', { '0,0': { v: 'alpha second' } });
        const hiddenSheet = createWorksheet('hidden', { '0,0': { v: 'alpha hidden' } }, { hidden: true });
        const workbook = createWorkbook(sheet1, [sheet1, sheet2, hiddenSheet]);
        const { model } = createModel(workbook);

        const complete = model.findInWorkbook({ ...baseQuery, findScope: FindScope.UNIT });

        expect(complete.results.map((match: any) => match.range.subUnitId)).toEqual(['sheet-1', 'sheet-2']);
        expect(model.matchesCount).toBe(2);

        model.dispose();
    });

    it('starts workbook-scope searches from the public start entry and no-ops focus without a match', () => {
        const sheet1 = createWorksheet('sheet-1', { '0,0': { v: 'alpha' } });
        const sheet2 = createWorksheet('sheet-2', { '0,0': { v: 'alpha second' } });
        const workbook = createWorkbook(sheet1, [sheet1, sheet2]);
        const { model, commandService } = createModel(workbook);

        model.focusSelection();
        expect(commandService.executeCommand).not.toHaveBeenCalled();

        model.start({ ...baseQuery, findScope: FindScope.UNIT });
        expect(model.matchesCount).toBe(2);

        model.dispose();
    });

    it('returns no active worksheet matches when the workbook has no active sheet', () => {
        const workbook = {
            getUnitId: () => 'unit-1',
            getActiveSheet: vi.fn(() => null),
            activeSheet$: new Subject<any>(),
        };
        const { model } = createModel(workbook);

        expect(model.findInActiveWorksheet(baseQuery)).toBeUndefined();

        model.dispose();
    });

    it('moves between matches, focuses selections and executes focus commands', async () => {
        const activeSheet = createWorksheet('sheet-1', {
            '0,0': { v: 'alpha' },
            '1,1': { v: 'alpha next' },
        });
        const workbook = createWorkbook(activeSheet);
        const { model, commandService } = createModel(workbook);

        expect(model.moveToNextMatch()).toBeNull();

        model.start(baseQuery);
        const first = model.moveToNextMatch({ ignoreSelection: true });
        expect(first?.range.range).toMatchObject({ startRow: 0, startColumn: 0 });
        expect(model.matchesPosition).toBe(1);
        expect(commandService.executeCommand).toHaveBeenLastCalledWith(ScrollToCellCommand.id, {
            range: first!.range.range,
        }, {
            fromFindReplace: true,
        });

        model.focusSelection();
        expect(commandService.executeCommand).toHaveBeenLastCalledWith(SelectRangeCommand.id, {
            unitId: 'unit-1',
            subUnit: 'sheet-1',
            range: first!.range.range,
        });

        const stayed = model.moveToNextMatch({ stayIfOnMatch: true, noFocus: true });
        expect(stayed).toBe(first);

        const second = model.moveToNextMatch({ noFocus: true });
        expect(second?.range.range).toMatchObject({ startRow: 1, startColumn: 1 });

        expect(model.moveToNextMatch({ noFocus: true })).toBeNull();
        expect(model.matchesPosition).toBe(0);

        const previous = model.moveToPreviousMatch({ noFocus: true, ignoreSelection: true });
        expect(previous?.range.range).toMatchObject({ startRow: 1, startColumn: 1 });
        expect(model.moveToPreviousMatch({ stayIfOnMatch: true, noFocus: true })).toBe(previous);

        model.dispose();
    });

    it('focuses a match on another sheet through activation and scroll commands', async () => {
        const sheet1 = createWorksheet('sheet-1', { '0,0': { v: 'alpha' } });
        const sheet2 = createWorksheet('sheet-2', { '1,1': { v: 'alpha' } });
        const workbook = createWorkbook(sheet1, [sheet1, sheet2]);
        const { model, commandService } = createModel(workbook);
        const match = {
            unitId: 'unit-1',
            provider: 'sheets-find-replace-provider',
            replaceable: true,
            isFormula: false,
            range: {
                subUnitId: 'sheet-2',
                range: { startRow: 1, startColumn: 1, endRow: 1, endColumn: 1 },
            },
        };

        await (model as any)._focusMatch(match);

        expect(commandService.executeCommand).toHaveBeenNthCalledWith(1, SetWorksheetActivateCommand.id, {
            unitId: 'unit-1',
            subUnitId: 'sheet-2',
        }, {
            fromFindReplace: true,
        });
        expect(commandService.executeCommand).toHaveBeenNthCalledWith(2, ScrollToCellCommand.id, {
            range: match.range.range,
        }, {
            fromFindReplace: true,
        });

        model.dispose();
    });

    it('renders find highlights for visible matches and updates the current highlight', () => {
        const activeSheet = createWorksheet('sheet-1', {
            '0,0': { v: 'alpha' },
            '1,1': { v: 'alpha next' },
        });
        const workbook = createWorkbook(activeSheet);
        const skeletonSubject = new Subject<any>();
        const skeletonService = {
            currentSkeleton$: skeletonSubject,
            getCurrentSkeleton: vi.fn(() => ({ rowColumnSegment: {} })),
        };
        const scene = {
            addObjects: vi.fn(),
            makeDirty: vi.fn(),
        };
        const { model } = createModel(workbook, undefined, {
            skeletonService,
            renderManagerService: { getRenderUnitById: vi.fn(() => ({ scene })) },
            themeService: { getColorFromTheme: vi.fn(() => '#ff0') },
        });

        model.start(baseQuery);

        let highlightShapes = scene.addObjects.mock.calls.at(-1)![0] as any[];
        expect(highlightShapes).toHaveLength(2);
        expect(highlightShapes[0].width).toBe(10);
        expect(highlightShapes[0].height).toBe(20);
        expect(scene.makeDirty).toHaveBeenCalled();

        model.moveToNextMatch({ noFocus: true, ignoreSelection: true });
        highlightShapes = scene.addObjects.mock.calls.at(-1)![0] as any[];
        expect(highlightShapes[0]._activated).toBe(true);

        skeletonSubject.next({});
        expect(scene.addObjects).toHaveBeenCalledTimes(2);

        model.dispose();
    });

    it('replaces the current match and replaces all replaceable matches by sheet', async () => {
        const activeSheet = createWorksheet('sheet-1', {
            '0,0': { v: 'alpha plain' },
            '0,1': { f: '=ALPHA()', v: 'alpha formula result' },
            '1,0': { p: { body: { dataStream: 'alpha rich\r\n' } } as any },
        });
        const workbook = createWorkbook(activeSheet);
        const { model, commandService } = createModel(workbook);

        model.start(baseQuery);
        model.moveToNextMatch({ noFocus: true, ignoreSelection: true });

        await expect(model.replace('omega')).resolves.toBe(true);
        expect(commandService.executeCommand).toHaveBeenCalledWith(SetRangeValuesCommand.id, {
            unitId: 'unit-1',
            subUnitId: 'sheet-1',
            value: {
                0: {
                    0: { v: 'omega plain', t: CellValueType.STRING },
                },
            },
        });

        await model.replaceAll('omega');
        expect(commandService.executeCommand).toHaveBeenLastCalledWith(SheetReplaceCommand.id, {
            unitId: 'unit-1',
            replacements: [
                {
                    count: 2,
                    subUnitId: 'sheet-1',
                    value: expect.objectContaining({
                        0: expect.objectContaining({ 0: { v: 'omega plain', t: CellValueType.STRING } }),
                        1: expect.objectContaining({ 0: expect.objectContaining({ p: expect.any(Object) }) }),
                    }),
                },
            ],
        });

        model.dispose();
    });

    it('replaces formulas only in formula search mode', async () => {
        const activeSheet = createWorksheet('sheet-1', {
            '0,0': { f: '=ALPHA()', v: 'alpha result' },
        });
        const workbook = createWorkbook(activeSheet);
        const { model, commandService } = createModel(workbook);

        model.start({ ...baseQuery, findBy: FindBy.FORMULA, findString: '=alpha' });
        model.moveToNextMatch({ noFocus: true, ignoreSelection: true });

        await expect(model.replace('=OMEGA')).resolves.toBe(true);
        expect(commandService.executeCommand).toHaveBeenLastCalledWith(SetRangeValuesCommand.id, {
            unitId: 'unit-1',
            subUnitId: 'sheet-1',
            value: {
                0: {
                    0: { f: '=OMEGA()', v: null },
                },
            },
        });

        model.dispose();
    });

    it('treats find strings as literal text when replacing plain cells', async () => {
        const activeSheet = createWorksheet('sheet-1', {
            '0,0': { v: 'a.b aXb a.b' },
        });
        const workbook = createWorkbook(activeSheet);
        const { model, commandService } = createModel(workbook);

        model.start({ ...baseQuery, findString: 'a.b' });

        await expect(model.replaceAll('hit')).resolves.toBe(true);
        expect(commandService.executeCommand).toHaveBeenLastCalledWith(SheetReplaceCommand.id, {
            unitId: 'unit-1',
            replacements: [
                {
                    count: 1,
                    subUnitId: 'sheet-1',
                    value: {
                        0: {
                            0: { v: 'hit aXb hit', t: CellValueType.STRING },
                        },
                    },
                },
            ],
        });

        model.dispose();
    });

    it('returns empty replacement results when nothing is searchable', async () => {
        const activeSheet = createWorksheet('sheet-1', {});
        const workbook = createWorkbook(activeSheet);
        const { model, commandService } = createModel(workbook);

        expect(model.findInActiveWorksheet(baseQuery).results).toEqual([]);
        await expect(model.replace('omega')).resolves.toBe(false);
        await expect(model.replaceAll('omega')).resolves.toEqual({ success: 0, failure: 0 });
        expect(commandService.executeCommand).not.toHaveBeenCalled();

        model.dispose();
    });
});

describe('SheetFindModel workbook replacement', () => {
    function createWorkbookModel(cells: Record<number, ICellData>, dateSystem = DateSystem.Date1900, batchRows = 1, locale = LocaleType.EN_US) {
        const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
            return {
                canvas: this,
                setTransform: vi.fn(),
                clearRect: vi.fn(),
                measureText: (text: string) => ({ width: text.length * 7, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
            } as unknown as CanvasRenderingContext2D;
        });
        const univer = new Univer();
        let model: SheetFindModel | undefined;
        onTestFinished(() => {
            model?.dispose();
            univer.dispose();
            canvas.mockRestore();
        });
        const injector = univer.__getInjector();
        injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: enUS });
        localeService.setLocale(LocaleType.EN_US);
        univer.registerPlugin(UniverSheetsPlugin);
        univer.registerPlugin(UniverSheetsNumfmtPlugin);
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'date-replace-workbook',
            locale,
            dateSystem,
            sheetOrder: ['sheet-1'],
            styles: {
                year: { n: { pattern: 'yyyy' } },
                month: { n: { pattern: 'mm' } },
                shortDate: { n: { pattern: 'm/d' } },
                date: { n: { pattern: 'yyyy-mm-dd' } },
                monthYear: { n: { pattern: 'mmmm yyyy' } },
                currency: { n: { pattern: '$#,##0.00' } },
                decimal: { n: { pattern: '0.00' } },
                percent: { n: { pattern: '0.00%' } },
            },
            sheets: { 'sheet-1': { id: 'sheet-1', rowCount: batchRows, columnCount: Object.keys(cells).length, cellData: Object.fromEntries(Array.from({ length: batchRows }, (_, row) => [row, { ...cells }])) } },
        });
        injector.get(IUniverInstanceService).focusUnit(workbook.getUnitId());
        const worksheet = workbook.getActiveSheet()!;
        injector.get(SheetsSelectionsService).setSelections(workbook.getUnitId(), worksheet.getSheetId(), [{
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            primary: null,
            style: null,
        }]);
        const commandService = injector.get(ICommandService);
        commandService.registerCommand(SheetReplaceCommand);
        const renderManager = injector.get(IRenderManagerService);
        renderManager.registerRenderModule(UniverInstanceType.UNIVER_SHEET, [SheetSkeletonManagerService]);
        const render = renderManager.createRender(workbook.getUnitId());
        model = injector.createInstance(SheetFindModel, workbook, render.with(SheetSkeletonManagerService));
        return {
            model,
            worksheet,
            workbook,
            commandService,
            interceptor: injector.get(SheetInterceptorService),
            numfmtController: injector.get(SheetsNumfmtCellContentController),
        };
    }

    it.runIf(process.env.FIND_REPLACE_BENCHMARK === '1')('benchmarks 10,000 rows of year replacements', async () => {
        const rowCount = 10000;
        const { model, worksheet, commandService } = createWorkbookModel({
            0: { v: 45482.5, t: CellValueType.NUMBER, s: 'year' },
        }, DateSystem.Date1900, rowCount);
        const measurements = [];
        for (let attempt = 0; attempt < 4; attempt++) {
            model.start({ ...baseQuery, findString: '2024' });
            const start = performance.now();
            const result = await model.replaceAll('2025');
            measurements.push(Math.round(performance.now() - start));
            expect(result).toEqual({ success: rowCount, failure: 0 });
            expect(worksheet.getCellRaw(rowCount - 1, 0)?.v).toBe(45847.5);
            expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        }
        process.stdout.write(`Replace All milliseconds (warmup, then three runs): ${measurements.join(', ')}\n`);
    });

    it.runIf(process.env.FIND_REPLACE_BENCHMARK === '1')('benchmarks 50,000 formatted numbers scanned in value and formula modes', () => {
        const rowCount = 50000;
        const { model, worksheet } = createWorkbookModel({
            0: { v: 12345.67, t: CellValueType.NUMBER, s: 'decimal' },
        }, DateSystem.Date1900, rowCount);
        const measure = (findBy: FindBy) => {
            const query: IFindQuery = { ...baseQuery, findBy, findString: 'no-such-match' };
            expect(model.findInActiveWorksheet(query)?.results).toHaveLength(0);
            const runs: number[] = [];
            for (let attempt = 0; attempt < 6; attempt++) {
                const start = performance.now();
                const complete = model.findInActiveWorksheet(query);
                runs.push(Math.round(performance.now() - start));
                expect(complete?.results).toHaveLength(0);
            }
            const sorted = [...runs].sort((a, b) => a - b);
            return { runs, median: (sorted[2] + sorted[3]) / 2 };
        };

        const valueResult = measure(FindBy.VALUE);
        const formulaResult = measure(FindBy.FORMULA);
        expect(worksheet.getRowCount()).toBe(rowCount);
        process.stdout.write(`Value Find 50k milliseconds (6 runs, median ${valueResult.median}ms): ${valueResult.runs.join(', ')}\n`);
        process.stdout.write(`Formula Find 50k milliseconds (6 runs, median ${formulaResult.median}ms): ${formulaResult.runs.join(', ')}\n`);
    });

    it.each([
        { dateSystem: DateSystem.Date1900, serial: 45351 },
        { dateSystem: DateSystem.Date1904, serial: 43889 },
    ])('stores an invalid leap-day edit as text in the $dateSystem system', async ({ dateSystem, serial }) => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: serial + 86399.6 / 86400, t: CellValueType.NUMBER, s: 'year' },
        }, dateSystem);
        model.start({ ...baseQuery, findString: '2024' });

        await expect(model.replaceAll('2025')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: '2025/02/29', t: CellValueType.STRING });
    });

    it.each([
        { pattern: 'yyyy;[h]:mm', serial: 45482, find: '2024', replacement: '2025', expected: 45847 },
        { pattern: '[>10]0;yyyy', serial: 12345, find: '23', replacement: '67', expected: 16745 },
        { pattern: 'hh:mm:ss', serial: 60 + 48271 / 86400, find: '31', replacement: '35', expected: 60 + 48275 / 86400 },
        { pattern: 'hh:mm:ss', serial: 45482 + 48270.125 / 86400, find: '13:', replacement: '14:', expected: 45482 + 51870.125 / 86400 },
        { pattern: 'mmmmm yyyy', serial: 45482 + 48270.125 / 86400, find: '2024', replacement: '2025', expected: 45847 + 48270.125 / 86400 },
        { pattern: 'yyyy-mm-dd hh:mm:ss', serial: 45482 + 48270.125 / 86400, find: '2024', replacement: '2025', expected: 45847 + 48270.125 / 86400 },
        { pattern: 'yyyy-mm-dd hh:mm:ss', serial: 45482 + 48270.125 / 86400, find: '13:', replacement: '14:', expected: 45482 + 51870.125 / 86400 },
        { pattern: 'yyyy-mm-dd hh:mm:ss', serial: 45482 + 59.75 / 86400, find: '01:', replacement: '00:', expected: 45482 },
        { pattern: '[h]:mm', serial: 1.25, find: '30', replacement: '31', expected: 31 / 24 },
        { pattern: '0.00', serial: 1.23456789012345, find: '1.', replacement: '2.', expected: 2.23456789012345 },
        { pattern: 'hh:mm:ss.0', serial: 3612.121 / 86400, find: '12', replacement: '13', expected: 3613.121 / 86400 },
        { pattern: '[h]:mm:ss', serial: 4271.11 / 86400, find: '11', replacement: '12', expected: 4332.11 / 86400 },
        { pattern: 'yyyy-mm-dd hh:mm:ss', serial: 45482 + 86399.75 / 86400, find: '2024', replacement: '2025', expected: 45847 + 86399.75 / 86400, display: '2024-07-09 00:00:00' },
        { pattern: '[h]:mm:ss', serial: 3612.75 / 86400, find: '1:', replacement: '2:', expected: 7212.75 / 86400, findBy: FindBy.FORMULA },
        { pattern: '[h]:mm:ss.0', serial: 7215.9499 / 86400, find: '15.9', replacement: '17.9', expected: 7217.9 / 86400, display: '2:00:15.9' },
    ])('replaces $find in $pattern at serial $serial', async ({ pattern, serial, find, replacement, expected, display, findBy = FindBy.VALUE }) => {
        const { model, worksheet } = createWorkbookModel({ 0: { v: serial, t: CellValueType.NUMBER, s: { n: { pattern } } } });
        if (display) expect(worksheet.getCell(0, 0)?.v).toBe(display);
        model.start({ ...baseQuery, findString: find, findBy });

        await expect(model.replaceAll(replacement)).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)?.t).toBe(CellValueType.NUMBER);
        const actual = worksheet.getCellRaw(0, 0)?.v;
        if (pattern === '0.00') {
            expect(actual).toBe(expected);
        } else {
            expect(actual).toBeCloseTo(expected, 11);
        }
    });

    it.each([LocaleType.EN_US, LocaleType.FR_FR])('edits the displayed month/year across July without changing the day in %s', async (locale) => {
        const days = Array.from({ length: 31 }, (_, index) => 45474.5 + index);
        const cells = ['ddd dd/mm/yy', 'dd/mm/yy'].flatMap((pattern) =>
            days.map((v) => ({ v, t: CellValueType.NUMBER, s: { n: { pattern } } }))
        );
        const { model, worksheet, commandService } = createWorkbookModel({ ...cells }, DateSystem.Date1900, 1, locale);
        const verify = (offset: number) => cells.forEach((_, col) => {
            const v = days[col % days.length] + offset;
            expect(worksheet.getCellRaw(0, col)).toMatchObject({ v, t: CellValueType.NUMBER });
        });
        model.start({ ...baseQuery, findString: '07/24' });
        await expect(model.replaceAll('07/25')).resolves.toEqual({ success: cells.length, failure: 0 });
        verify(365);
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        verify(0);
        expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
        verify(365);
    });

    it.each([LocaleType.EN_US, LocaleType.FR_FR])('keeps invalid DMY dates as text without retrying another date order in %s', async (locale) => {
        const cells = Array.from({ length: 31 }, (_, index) => ({
            v: 45474.5 + index,
            t: CellValueType.NUMBER,
            s: { n: { pattern: 'dd/mm/yyyy' } },
        }));
        const { model, worksheet, commandService } = createWorkbookModel({ ...cells }, DateSystem.Date1900, 1, locale);
        model.start({ ...baseQuery, findString: '/07/' });
        await expect(model.replaceAll('/13/')).resolves.toEqual({ success: cells.length, failure: 0 });
        const verify = () => cells.forEach((_, col) => {
            const day = String(col + 1).padStart(2, '0');
            expect(worksheet.getCellRaw(0, col)).toMatchObject({ v: `${day}/13/2024`, t: CellValueType.STRING });
        });
        verify();
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        cells.forEach((_, col) => expect(worksheet.getCellRaw(0, col)).toMatchObject({ v: 45474.5 + col, t: CellValueType.NUMBER }));
        expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
        verify();
    });

    it.each([
        { pattern: 'ddd dd/mm/yy', serial: 45497.5, find: '07/24', replacement: '07/25', v: 45862.5, t: CellValueType.NUMBER },
        { pattern: 'dd/mm/yyyy', serial: 45482.5, find: '07', replacement: '13', v: '09/13/2024', t: CellValueType.STRING },
        { pattern: 'yyyy-mm-dd', serial: 45482.5, find: '24', replacement: '222', v: '20222-07-09', t: CellValueType.STRING },
        { pattern: '[$-409]yyyy-mm-dd', serial: 45482.5, find: '24', replacement: '222', v: '20222-07-09', t: CellValueType.STRING },
        { pattern: 'yyyy"24"mm', serial: 45482.5, find: '2024', replacement: '2025', v: 45847.5, t: CellValueType.NUMBER },
        { pattern: '0000', serial: 12, find: '12', replacement: '34', v: 34, t: CellValueType.NUMBER },
        { pattern: '[s]', serial: -77.76 / 86400, find: '-', replacement: '', v: 77.76 / 86400, t: CellValueType.NUMBER },
        { pattern: '0.00', serial: 1.2323, find: '23', replacement: '45', v: 1.4523, t: CellValueType.NUMBER },
        { pattern: '0.00%', serial: 0.012323, find: '23', replacement: '45', v: 0.014523, t: CellValueType.NUMBER },
        { pattern: '0.0000000%', serial: 1e-9, find: '1', replacement: '2', v: 2e-9, t: CellValueType.NUMBER },
        { pattern: '0.00', serial: 1.2345678901234567, find: '1.', replacement: '2.', v: 2.234567890123457, t: CellValueType.NUMBER },
        { pattern: '0.00%', serial: 0.012345678901234567, find: '1.', replacement: '2.', v: 0.022345678901234567, t: CellValueType.NUMBER },
    ])('replaces only the displayed occurrence of $find in $pattern', async ({ pattern, serial, find, replacement, v, t }) => {
        const { model, worksheet, commandService } = createWorkbookModel({
            0: { v: serial, t: CellValueType.NUMBER, s: { n: { pattern } } },
        });
        model.start({ ...baseQuery, findString: find });
        model.moveToNextMatch({ noFocus: true, ignoreSelection: true });
        await expect(model.replace(replacement)).resolves.toBe(true);
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v, t });
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: serial, t: CellValueType.NUMBER });
        expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v, t });
    });

    it('skips digits supplied by a format literal, even when identical to the raw number', async () => {
        const { model, worksheet, commandService } = createWorkbookModel({
            0: { v: 12, t: CellValueType.NUMBER, s: { n: { pattern: '"12"' } } },
            1: { v: 45482.5, t: CellValueType.NUMBER, s: 'date' },
        });
        model.start({ ...baseQuery, findString: '12' });
        expect(model.getMatches()).toMatchObject([{ replaceable: false }]);
        await expect(model.replaceAll('13')).resolves.toEqual({ success: 0, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)?.v).toBe(12);

        model.start({ ...baseQuery, findString: '2024' });
        await expect(model.replaceAll('2025')).resolves.toEqual({ success: 1, failure: 0 });
        model.start({ ...baseQuery, findString: '-07-' });
        await expect(model.replaceAll('-7-')).resolves.toEqual({ success: 0, failure: 0 });
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(0, 1)?.v).toBe(45482.5);
    });

    it('replaces every digit across literal separators without editing synthetic padding', async () => {
        const { model, worksheet, commandService } = createWorkbookModel({
            0: { v: 111111111, t: CellValueType.NUMBER, s: { n: { pattern: '0"-"0"-"0"-"0"-"0"-"0"-"0"-"0"-"0' } } },
            1: { v: 12, t: CellValueType.NUMBER, s: { n: { pattern: '0000' } } },
        });
        model.start({ ...baseQuery, findString: '00' });
        expect(model.getMatches()).toMatchObject([{ replaceable: false }]);
        model.start({ ...baseQuery, findString: '1' });
        await expect(model.replaceAll('2')).resolves.toEqual({ success: 2, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)?.v).toBe(222222222);
        expect(worksheet.getCell(0, 1)?.v).toBe('0022');
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(0, 0)?.v).toBe(111111111);
        expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(0, 0)?.v).toBe(222222222);
    });

    it('uses the same case-insensitive match for ordinary and final sigma', async () => {
        const { model, worksheet } = createWorkbookModel({ 0: { v: 'σΣς' }, 1: { v: 'ς' } });
        model.start({ ...baseQuery, findString: 'σ' });
        await expect(model.replaceAll('X')).resolves.toEqual({ success: 2, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)?.v).toBe('XXX');
        expect(worksheet.getCellRaw(0, 1)?.v).toBe('X');
    });

    it('refuses a semantic override that renders the same year, including one installed after search', async () => {
        const { model, worksheet, interceptor } = createWorkbookModel({
            0: { v: 45482.5, t: CellValueType.NUMBER, s: 'year' },
        });
        const query = { ...baseQuery, findString: '2024' };
        model.start(query);
        expect(model.getMatches()).toMatchObject([{ replaceable: true }]);
        interceptor.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: InterceptCellContentPriority.NUMFMT + 1,
            handler: (cell, _location, next) => next({ ...cell, v: 45497.5 }),
        });
        expect(worksheet.getCell(0, 0)?.v).toBe('2024');
        await expect(model.replaceAll('2025')).resolves.toEqual({ success: 0, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)?.v).toBe(45482.5);
        for (const findBy of [FindBy.VALUE, FindBy.FORMULA]) {
            model.start({ ...query, findBy });
            expect(model.getMatches()).toMatchObject([{ replaceable: false }]);
        }

        // Formulas mode must search the semantic value (2024-07-24), never the overridden raw day (09).
        model.start({ ...baseQuery, findBy: FindBy.FORMULA, findString: '09' });
        expect(model.getMatches()).toEqual([]);
        model.start({ ...baseQuery, findBy: FindBy.FORMULA, findString: '07/24' });
        expect(model.getMatches()).toMatchObject([{ replaceable: false }]);
    });

    it('does not leak raw numeric values in Formulas mode when a view interceptor hides the cell', () => {
        const { model, interceptor } = createWorkbookModel({
            0: { v: 45482.5, t: CellValueType.NUMBER, s: 'year' },
        });
        interceptor.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: 999,
            handler: (cell, _location, next) => {
                if (!cell) return next(cell);
                const hidden = { ...cell };
                delete hidden.s;
                delete hidden.v;
                delete hidden.p;
                return hidden;
            },
        });
        model.start({ ...baseQuery, findBy: FindBy.FORMULA, findString: '2024' });
        expect(model.getMatches()).toEqual([]);
        model.start({ ...baseQuery, findBy: FindBy.FORMULA, findString: '07/09' });
        expect(model.getMatches()).toEqual([]);
    });

    it('edits grouped digits without changing an identical literal or the hidden fraction', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 1234.234, t: CellValueType.NUMBER, s: { n: { pattern: '#,##0.0"234"' } } },
        });
        expect(worksheet.getCell(0, 0)?.v).toBe('1,234.2234');
        model.start({ ...baseQuery, findString: '234' });
        await expect(model.replaceAll('345')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)?.v).toBe(1345.234);
        expect(worksheet.getCell(0, 0)?.v).toBe('1,345.2234');
    });

    it('rejects a whole-cell match when a literal happens to equal the hidden decimal', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 1.22, t: CellValueType.NUMBER, s: { n: { pattern: '0.0"2"' } } },
        });
        model.start({ ...baseQuery, findString: '1.22', matchesTheWholeCell: true });
        expect(model.getMatches()).toMatchObject([{ replaceable: false }]);
        await expect(model.replaceAll('2.33')).resolves.toEqual({ success: 0, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)?.v).toBe(1.22);
    });

    it('does not edit a raw number through a different intercepted value with overlapping digits', async () => {
        const { model, worksheet, interceptor } = createWorkbookModel({
            0: { v: 12.34, t: CellValueType.NUMBER, s: 'decimal' },
        });
        interceptor.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: InterceptCellContentPriority.NUMFMT + 1,
            handler: (cell, _location, next) => next({ ...cell, v: 12.99 }),
        });
        expect(worksheet.getCell(0, 0)?.v).toBe('12.99');
        model.start({ ...baseQuery, findString: '12' });
        expect(model.getMatches()).toMatchObject([{ replaceable: false }]);
        await expect(model.replaceAll('13')).resolves.toEqual({ success: 0, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)?.v).toBe(12.34);
    });

    it('does not write a matching hidden day for a quoted literal or an ambiguous month initial', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 45497.5, t: CellValueType.NUMBER, s: { n: { pattern: 'yyyy "07/24"' } } },
            1: { v: 45497.5, t: CellValueType.NUMBER, s: { n: { pattern: 'mmmmm' } } },
        });
        for (const findString of ['07/24', 'J']) {
            model.start({ ...baseQuery, findString });
            expect(model.getMatches()).toMatchObject([{ replaceable: false }]);
            await expect(model.replaceAll('07/25')).resolves.toEqual({ success: 0, failure: 0 });
        }
        expect(worksheet.getCellRaw(0, 0)?.v).toBe(45497.5);
        expect(worksheet.getCellRaw(0, 1)?.v).toBe(45497.5);
    });

    it('distinguishes displayed text from editable values', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 0.12345, t: CellValueType.NUMBER, s: { n: { pattern: '0%' } } },
            1: { v: 45482, t: CellValueType.NUMBER, s: 'year' },
        });
        model.start({ ...baseQuery, findString: '2024', matchesTheWholeCell: true });
        expect(model.getMatches()).toMatchObject([{ replaceable: false }]);
        await expect(model.replaceAll('2025')).resolves.toEqual({ success: 0, failure: 0 });

        model.start({ ...baseQuery, findBy: FindBy.FORMULA, findString: '12.345' });
        await expect(model.replaceAll('99.5')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 0.995, t: CellValueType.NUMBER });
    });

    it('rechecks whole-cell matches and skips cells hidden by a display interceptor', async () => {
        const { model, worksheet, commandService, interceptor } = createWorkbookModel({ 0: { v: 'alpha' }, 1: { v: 'alpha' } });
        model.start({ ...baseQuery, matchesTheWholeCell: true });
        expect(model.matchesCount).toBe(2);

        expect(await commandService.executeCommand(SetRangeValuesCommand.id, { value: { 0: { 0: { v: 'alpha report' } } } })).toBe(true);
        interceptor.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            displayOnly: true,
            handler: (cell, { col }, next) => col === 1 ? null : next(cell),
        });
        expect(worksheet.getCell(0, 1)).toBeNull();

        await expect(model.replaceAll('omega')).resolves.toEqual({ success: 0, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)?.v).toBe('alpha report');
        expect(worksheet.getCellRaw(0, 1)?.v).toBe('alpha');
    });

    it('rechecks displayed text for a plain cell found in formula mode', async () => {
        const { model, worksheet, interceptor } = createWorkbookModel({ 0: { v: 'alpha' } });
        const query = { ...baseQuery, findBy: FindBy.FORMULA };
        model.start(query);
        expect(model.getMatches()).toMatchObject([{ replaceable: true }]);

        interceptor.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            displayOnly: true,
            handler: (cell, _location, next) => next({ ...cell, v: 'visible label' }),
        });
        expect(worksheet.getCell(0, 0)?.v).toBe('visible label');

        await expect(model.replaceAll('omega')).resolves.toEqual({ success: 0, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)?.v).toBe('alpha');
        model.start({ ...query, findString: 'visible label' });
        expect(model.getMatches()).toMatchObject([{ replaceable: false }]);
    });

    it('does not apply stale formula or rich text matches', async () => {
        const richText = { id: 'rich-text', documentStyle: {}, body: { dataStream: 'alpha\r\n' } };
        const { model, worksheet, commandService } = createWorkbookModel({
            0: { f: '=1+1', v: 2, t: CellValueType.NUMBER },
            1: { p: { ...richText, body: { dataStream: '=1+1\r\n' } } },
        });
        model.start({ ...baseQuery, findString: '=1+1', findBy: FindBy.FORMULA });
        expect(model.matchesCount).toBe(2);
        expect(await commandService.executeCommand(SetRangeValuesCommand.id, {
            value: { 0: { 0: { f: '=2+3', v: 5, t: CellValueType.NUMBER }, 1: { p: richText } } },
        })).toBe(true);

        await expect(model.replaceAll('=9')).resolves.toEqual({ success: 0, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ f: '=2+3', v: 5, t: CellValueType.NUMBER });
        expect(worksheet.getCellRaw(0, 1)?.p?.body?.dataStream).toBe('alpha\r\n');
    });

    it('honors explicit number format removal over a table theme', async () => {
        const { model, worksheet, interceptor } = createWorkbookModel({
            0: { v: 9, t: CellValueType.NUMBER, s: { n: null } },
        });
        interceptor.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            handler: (cell, _location, next) => next({ ...cell, themeStyle: { n: { pattern: 'd' } } }),
        });
        expect(worksheet.getCell(0, 0)?.v).toBe(9);
        model.start({ ...baseQuery, findString: '9', matchesTheWholeCell: true });
        await expect(model.replaceAll('42')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 42, t: CellValueType.NUMBER });
    });

    it('matches the display formatter when an interceptor adds interceptorStyle.n alongside a direct number format', async () => {
        const { model, worksheet, interceptor } = createWorkbookModel({
            0: { v: 12.5, t: CellValueType.NUMBER, s: { n: { pattern: '0.0' } } },
        });
        interceptor.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            handler: (cell, _location, next) => next({ ...cell, interceptorStyle: { ...cell?.interceptorStyle, n: { pattern: 'yyyy' } } }),
        });
        expect(worksheet.getCell(0, 0)?.v).toBe('12.5');
        model.start({ ...baseQuery, findString: '12.5', matchesTheWholeCell: true });
        expect(model.getMatches()).toMatchObject([{ replaceable: true }]);
        await expect(model.replaceAll('13.5')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 13.5, t: CellValueType.NUMBER });
    });

    it('uses the table display precedence when a semantic interceptor overrides a direct cell format', async () => {
        const { model, worksheet, interceptor } = createWorkbookModel({
            0: { v: 45482, t: CellValueType.NUMBER, s: { n: { pattern: '0' } } },
        });
        interceptor.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: InterceptCellContentPriority.NUMFMT + 1,
            handler: (cell, _location, next) => next({
                ...cell,
                themeStyle: { ...cell?.themeStyle, n: { pattern: 'd' } },
                interceptorStyle: { ...cell?.interceptorStyle, n: { pattern: 'yyyy' } },
            }),
        });
        expect(worksheet.getCell(0, 0)?.v).toBe('2024');
        model.start({ ...baseQuery, findString: '24' });
        expect(model.getMatches()).toMatchObject([{ replaceable: true }]);
        await expect(model.replaceAll('25')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 45847, t: CellValueType.NUMBER });
        expect(worksheet.getCell(0, 0)?.v).toBe('2025');
    });

    it('respects the active number-format locale override during replacement', async () => {
        const { model, worksheet, numfmtController } = createWorkbookModel({
            0: { v: 0.125, t: CellValueType.NUMBER, s: { n: { pattern: '0.0%' } } },
        });
        numfmtController.setNumfmtLocal('fr');
        expect(worksheet.getCell(0, 0)?.v).toBe('12,5%');

        model.start({ ...baseQuery, findString: '12,5' });
        expect(model.getMatches()).toMatchObject([{ replaceable: true }]);
        await expect(model.replaceAll('13,5')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 0.135, t: CellValueType.NUMBER });
        expect(worksheet.getCell(0, 0)?.v).toBe('13,5%');
    });

    it('preserves hidden date, second, and duration components when replacing visible matches in Values mode', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 45497.5, t: CellValueType.NUMBER, s: 'year' },
            1: { v: 45482 + (13 * 3600 + 24 * 60 + 24) / 86400, t: CellValueType.NUMBER, s: { n: { pattern: 'h:mm AM/PM' } } },
            2: { v: (30 * 3600 + 30) / 86400, t: CellValueType.NUMBER, s: { n: { pattern: '[h]:mm' } } },
            3: { v: 39272.5, t: CellValueType.NUMBER, s: { n: { pattern: 'mmmmm yyyy' } } },
        });
        expect(worksheet.getCell(0, 0)?.v).toBe('2024');
        expect(worksheet.getCell(0, 1)?.v).toBe('1:24 PM');
        expect(worksheet.getCell(0, 2)?.v).toBe('30:00');
        expect(worksheet.getCell(0, 3)?.v).toBe('J 2007');

        model.start({ ...baseQuery, findString: '24' });
        await expect(model.replaceAll('25')).resolves.toEqual({ success: 2, failure: 0 });
        // July 24, 2025 12:00 (not July 25)
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 45862.5, t: CellValueType.NUMBER });
        expect(worksheet.getCell(0, 0)?.v).toBe('2025');
        // 1:25:24 PM (hidden seconds :24 preserved)
        expect(worksheet.getCellRaw(0, 1)?.v).toBeCloseTo(45482 + (13 * 3600 + 25 * 60 + 24) / 86400, 9);
        expect(worksheet.getCell(0, 1)?.v).toBe('1:25 PM');

        model.start({ ...baseQuery, findString: '30' });
        await expect(model.replaceAll('31')).resolves.toEqual({ success: 1, failure: 0 });
        // 31:00:30 (hidden seconds :30 preserved)
        expect(worksheet.getCellRaw(0, 2)?.v).toBeCloseTo((31 * 3600 + 30) / 86400, 9);

        model.start({ ...baseQuery, findString: '07' });
        await expect(model.replaceAll('08')).resolves.toEqual({ success: 1, failure: 0 });
        // 2008-07-09 12:00 (hidden numeric month 07 preserved)
        expect(worksheet.getCellRaw(0, 3)).toMatchObject({ v: 39638.5, t: CellValueType.NUMBER });
    });

    it('replaces AM/PM meridiem in both Formulas and Values modes while retaining the hidden date', async () => {
        const original = 45482 + (13 * 3600 + 24 * 60 + 30) / 86400;
        const expectedAm = 45482 + (1 * 3600 + 24 * 60 + 30) / 86400;
        const { model, worksheet } = createWorkbookModel({
            0: { v: original, t: CellValueType.NUMBER, s: { n: { pattern: 'h:mm AM/PM' } } },
        });
        expect(worksheet.getCell(0, 0)?.v).toBe('1:24 PM');

        model.start({ ...baseQuery, findBy: FindBy.FORMULA, findString: 'PM' });
        expect(model.getMatches()).toMatchObject([{ replaceable: true }]);
        await expect(model.replaceAll('AM')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)?.v).toBeCloseTo(expectedAm, 9);
        expect(worksheet.getCell(0, 0)?.v).toBe('1:24 AM');

        model.start({ ...baseQuery, findBy: FindBy.VALUE, findString: 'AM' });
        expect(model.getMatches()).toMatchObject([{ replaceable: true }]);
        await expect(model.replaceAll('PM')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)?.v).toBeCloseTo(original, 9);
        expect(worksheet.getCell(0, 0)?.v).toBe('1:24 PM');
    });

    it('preserves 15-digit decimals and consumes a leading apostrophe like standard cell input', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 'decimal' },
            1: { v: 'quoted' },
        });

        model.start({ ...baseQuery, findString: 'decimal', matchesTheWholeCell: true });
        await expect(model.replaceAll('1.23456789012345')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 1.23456789012345, t: CellValueType.NUMBER });

        model.start({ ...baseQuery, findString: 'quoted', matchesTheWholeCell: true });
        await expect(model.replaceAll("'00123")).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 1)).toMatchObject({ v: '00123', t: CellValueType.FORCE_STRING });
    });

    it.each([InterceptCellContentPriority.NUMFMT + 1, InterceptCellContentPriority.NUMFMT - 1])(
        'ignores a displayOnly text format at priority %s when writing a number',
        async (priority) => {
            const { model, worksheet, interceptor } = createWorkbookModel({
                0: { v: 12.5, t: CellValueType.NUMBER },
            });
            interceptor.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
                displayOnly: true,
                priority,
                handler: (cell, _location, next) => next({ ...cell, s: { n: { pattern: '@' } } }),
            });
            model.start({ ...baseQuery, findString: '12.5', matchesTheWholeCell: true });
            expect(model.getMatches()).toMatchObject([{ replaceable: true }]);
            await expect(model.replaceAll('13.5')).resolves.toEqual({ success: 1, failure: 0 });
            expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 13.5, t: CellValueType.NUMBER });
        }
    );

    it('keeps the hidden century and the format used before a late style override', async () => {
        const { model, worksheet, interceptor, commandService } = createWorkbookModel({
            0: { v: 45482.5, t: CellValueType.NUMBER, s: { n: { pattern: 'yy' } } },
            1: { v: 45482.5, t: CellValueType.NUMBER, s: 'year' },
        });
        interceptor.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: InterceptCellContentPriority.NUMFMT - 1,
            handler: (cell, { col }, next) => col === 1 ? next({ ...cell, s: { bg: { rgb: '#eeeeee' } } }) : next(cell),
        });
        model.start({ ...baseQuery, findString: '24' });
        await expect(model.replaceAll('34')).resolves.toEqual({ success: 2, failure: 0 });
        for (const col of [0, 1]) {
            expect(worksheet.getCellRaw(0, col)).toMatchObject({ v: 49134.5, t: CellValueType.NUMBER });
        }
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        for (const col of [0, 1]) {
            expect(worksheet.getCellRaw(0, col)).toMatchObject({ v: 45482.5, t: CellValueType.NUMBER });
        }
        model.start({ ...baseQuery, findString: '2024' });
        await expect(model.replaceAll('2025')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 1)).toMatchObject({ v: 45847.5, t: CellValueType.NUMBER });
    });

    it('keeps the elapsed unit of each cell in a mixed batch', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 75 / 1440, t: CellValueType.NUMBER, s: { n: { pattern: '[m]' } } },
            1: { v: 75 / 86400, t: CellValueType.NUMBER, s: { n: { pattern: '[s]' } } },
        });
        model.start({ ...baseQuery, findString: '75' });
        await expect(model.replaceAll('76')).resolves.toEqual({ success: 2, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 76 / 1440, t: CellValueType.NUMBER });
        expect(worksheet.getCellRaw(0, 1)).toMatchObject({ v: 76 / 86400, t: CellValueType.NUMBER });
    });

    it('inherits text number format from row, column, and default styles while honoring explicit null clears', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 'label' },
            1: { v: 'label', s: { n: null } },
        });
        worksheet.setRowStyle(0, { n: { pattern: '@' } });
        model.start({ ...baseQuery, findString: 'label', matchesTheWholeCell: true });
        await expect(model.replaceAll('00123')).resolves.toEqual({ success: 2, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: '00123', t: CellValueType.STRING });
        expect(worksheet.getCellRaw(0, 1)).toMatchObject({ v: 123, t: CellValueType.NUMBER });

        worksheet.setRowStyle(0, null);
        worksheet.setColumnStyle(0, { n: { pattern: '@' } });
        model.start({ ...baseQuery, findString: '00123', matchesTheWholeCell: true });
        await expect(model.replaceAll('00456')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: '00456', t: CellValueType.STRING });

        worksheet.setColumnStyle(0, null);
        worksheet.setDefaultCellStyle({ n: { pattern: '@' } });
        model.start({ ...baseQuery, findString: '00456', matchesTheWholeCell: true });
        await expect(model.replaceAll('00789')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: '00789', t: CellValueType.STRING });

        worksheet.setRowStyle(0, { n: { pattern: '0.0' } });
        model.start({ ...baseQuery, findString: '00789', matchesTheWholeCell: true });
        await expect(model.replaceAll('00999')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 999, t: CellValueType.NUMBER });
    });

    it('keeps row-inherited non-text formats aligned with the display controller', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 45482, t: CellValueType.NUMBER },
            1: { v: 0.5, t: CellValueType.NUMBER },
        });
        worksheet.setRowStyle(0, { n: { pattern: 'yyyy' } });
        expect(worksheet.getCell(0, 0)?.v).toBe(45482);
        model.start({ ...baseQuery, findString: '45482', matchesTheWholeCell: true });
        expect(model.getMatches()).toMatchObject([{ replaceable: true }]);
        await expect(model.replaceAll('45483')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 45483, t: CellValueType.NUMBER });

        worksheet.setRowStyle(0, { n: { pattern: '0%' } });
        expect(worksheet.getCell(0, 1)?.v).toBe(0.5);
        model.start({ ...baseQuery, findString: '0.5', matchesTheWholeCell: true });
        expect(model.getMatches()).toMatchObject([{ replaceable: true }]);
        await expect(model.replaceAll('0.75')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 1)).toMatchObject({ v: 0.75, t: CellValueType.NUMBER });
    });

    it('handles Object.prototype number format pattern names without throwing', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 123, t: CellValueType.NUMBER, s: { n: { pattern: 'constructor' } } },
            1: { v: 123, t: CellValueType.NUMBER, s: { n: { pattern: 'toString' } } },
        });
        model.start({ ...baseQuery, findString: '123', findBy: FindBy.FORMULA, matchesTheWholeCell: true });
        expect(model.matchesCount).toBe(2);
        await expect(model.replaceAll('456')).resolves.toEqual({ success: 2, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 456, t: CellValueType.NUMBER });
        expect(worksheet.getCellRaw(0, 1)).toMatchObject({ v: 456, t: CellValueType.NUMBER });

        model.start({ ...baseQuery, findString: '456', findBy: FindBy.VALUE, matchesTheWholeCell: true });
        await expect(model.replaceAll('50%')).resolves.toEqual({ success: 2, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 0.5, t: CellValueType.NUMBER });
        expect(worksheet.getCellStyle(0, 0)?.n?.pattern).toBe('0%');
    });

    it('uses the standard input types and keeps literal replacement text through the write command', async () => {
        const { model, worksheet, commandService } = createWorkbookModel({
            0: { v: 'number' },
            1: { v: 'percent', s: { bl: 1 } },
            2: { v: 'date' },
            3: { v: 'boolean' },
            4: { v: 'formula' },
            5: { v: 'precision' },
            6: { v: 'text', s: { n: { pattern: '@' } } },
            7: { v: 'price price' },
            8: { v: 45483, t: CellValueType.NUMBER, s: 'date' },
            9: { f: '=2+2' },
        });
        const replace = async (findString: string, value: string, findBy = FindBy.VALUE, matchesTheWholeCell = true) => {
            model.start({ ...baseQuery, findString, findBy, matchesTheWholeCell });
            await expect(model.replaceAll(value)).resolves.toEqual({ success: 1, failure: 0 });
        };
        await replace('number', '00123');
        await replace('percent', '50%');
        expect(worksheet.getCellStyle(0, 1)).toMatchObject({ bl: 1, n: { pattern: '0%' } });
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(0, 1)?.v).toBe('percent');
        expect(worksheet.getCellStyle(0, 1)?.n).toBeFalsy();
        expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(worksheet.getCellStyle(0, 1)).toMatchObject({ bl: 1, n: { pattern: '0%' } });
        await replace('date', '2024-07-09');
        await replace('boolean', 'TRUE');
        await replace('true', 'FALSE');
        await replace('formula', '=1+1');
        await replace('precision', '1234567890123456789');
        await replace('text', '=1+1');
        await replace('price', '$100 $$ $& $1', FindBy.VALUE, false);
        await replace('2024-07-10', '');
        await replace('=2', '2', FindBy.FORMULA, false);

        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 123, t: CellValueType.NUMBER });
        expect(worksheet.getCellRaw(0, 1)).toMatchObject({ v: 0.5, t: CellValueType.NUMBER });
        expect(worksheet.getCellRaw(0, 2)).toMatchObject({ v: 45482, t: CellValueType.NUMBER });
        expect(worksheet.getCellStyle(0, 2)?.n?.pattern).toBeTruthy();
        expect(worksheet.getCellRaw(0, 3)).toMatchObject({ v: 0, t: CellValueType.BOOLEAN });
        expect(worksheet.getCellRaw(0, 4)?.f).toBe('=1+1');
        expect(worksheet.getCellRaw(0, 5)).toMatchObject({ v: '1234567890123456789', t: CellValueType.FORCE_STRING });
        expect(worksheet.getCellRaw(0, 6)).toMatchObject({ v: '=1+1', t: CellValueType.STRING });
        expect(worksheet.getCellRaw(0, 7)?.v).toBe('$100 $$ $& $1 $100 $$ $& $1');
        expect(worksheet.getCellRaw(0, 8)).toEqual({ s: 'date' });
        expect(worksheet.getCellRaw(0, 9)).toMatchObject({ v: '2+2', t: CellValueType.STRING });
        expect(worksheet.getCellRaw(0, 9)?.f).toBeUndefined();
    });

    it('keeps numeric values and precision when replacing within rounded or decorated displays', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 12.345, t: CellValueType.NUMBER, s: 'currency' },
            1: { v: 12.345, t: CellValueType.NUMBER, s: 'decimal' },
            2: { v: 0.1234, t: CellValueType.NUMBER, s: 'percent' },
            3: { v: 45482.5, t: CellValueType.NUMBER, s: 'year' },
        });
        expect([0, 1, 2, 3].map((column) => worksheet.getCell(0, column)?.v)).toEqual(['$12.35', '12.35', '12.34%', '2024']);
        const before = [0, 1, 2, 3].map((column) => ({ ...worksheet.getCellRaw(0, column) }));
        for (const [findString, replacement] of [['12', '12'], ['24', '24'], ['$', '€'], ['35', '99']]) {
            model.start({ ...baseQuery, findString });
            await expect(model.replaceAll(replacement)).resolves.toEqual({ success: 0, failure: 0 });
            expect([0, 1, 2, 3].map((column) => worksheet.getCellRaw(0, column))).toEqual(before);
        }

        model.start({ ...baseQuery, findString: '12' });
        await expect(model.replaceAll('15')).resolves.toEqual({ success: 3, failure: 0 });
        expect([0, 1, 2].map((column) => worksheet.getCellRaw(0, column))).toEqual([
            { ...before[0], v: 15.345 },
            { ...before[1], v: 15.345 },
            { ...before[2], v: 0.1534 },
        ]);
    });

    it('edits the formatted year of string-backed serials and restores the original date on undo', async () => {
        const { model, worksheet, commandService } = createWorkbookModel({
            0: { v: '45482', s: 'year' },
            1: { v: '45482', t: CellValueType.STRING, s: 'year' },
            2: { v: 45482, t: CellValueType.NUMBER, s: { n: { pattern: '[$-409]yyyy-mm-dd' } } },
            3: { v: '45482.5', t: CellValueType.NUMBER, s: 'year' },
        });
        const values = () => [0, 1, 2, 3].map((col) => worksheet.getCell(0, col)?.v);
        expect(values()).toEqual(['2024', '2024', '2024-07-09', '2024']);
        model.start({ ...baseQuery, findString: '4' });
        await expect(model.replaceAll('5')).resolves.toEqual({ success: 4, failure: 0 });
        expect(values()).toEqual(['2025', '2025', '2025-07-09', '2025']);
        expect(worksheet.getCellRaw(0, 0)?.v).toBe(45847);
        expect(worksheet.getCellRaw(0, 3)).toMatchObject({ v: 45847.5, t: CellValueType.NUMBER });
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(values()).toEqual(['2024', '2024', '2024-07-09', '2024']);
        expect(worksheet.getCellRaw(0, 1)).toMatchObject({ v: '45482', t: CellValueType.STRING });
        expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(values()).toEqual(['2025', '2025', '2025-07-09', '2025']);
    });

    it('matches the exponent casing supplied by the General display interceptor', async () => {
        const { model, worksheet } = createWorkbookModel({ 0: { v: 1e-7, t: CellValueType.NUMBER } });
        expect(worksheet.getCell(0, 0)?.v).toBe('1E-7');
        model.start({ ...baseQuery, findString: '1E', caseSensitive: true });
        await expect(model.replaceAll('2E')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 2e-7, t: CellValueType.NUMBER });
    });

    it('uses the workbook locale for displayed date replacement', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 45482.5, t: CellValueType.NUMBER, s: 'monthYear' },
        }, DateSystem.Date1900, 1, LocaleType.FR_FR);
        expect(worksheet.getCell(0, 0)?.v).toBe('juillet 2024');
        model.start({ ...baseQuery, findString: '24' });
        await expect(model.replaceAll('25')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 45847.5, t: CellValueType.NUMBER });
        expect(worksheet.getCell(0, 0)?.v).toBe('juillet 2025');
    });

    it.each([
        { dateSystem: DateSystem.Date1900, before: 45482.5, after: 45847.5 },
        { dateSystem: DateSystem.Date1904, before: 44020, after: 44385 },
    ])('replaces the displayed year while retaining the date and history in the $dateSystem system', async ({ dateSystem, before, after }) => {
        const { model, worksheet, commandService } = createWorkbookModel({ 0: { v: before, t: CellValueType.NUMBER, s: 'year' } }, dateSystem);
        expect(worksheet.getCell(0, 0)?.v).toBe('2024');
        model.start({ ...baseQuery, findString: '24' });
        model.moveToNextMatch({ noFocus: true, ignoreSelection: true });

        await expect(model.replace('25')).resolves.toBe(true);
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: after, t: CellValueType.NUMBER, s: 'year' });
        expect(worksheet.getCell(0, 0)?.v).toBe('2025');
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(0, 0)?.v).toBe(before);
        expect(worksheet.getCell(0, 0)?.v).toBe('2024');
        expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(worksheet.getCell(0, 0)?.v).toBe('2025');
    });

    it.each([
        { style: 'month', before: '07', search: '07', replacement: '08', after: '08', serial: 45513.5 },
        { style: 'shortDate', before: '7/9', search: '7/9', replacement: '8/9', after: '8/9', serial: 45513.5 },
        { style: 'date', before: '2024-07-09', search: '2024', replacement: '2025', after: '2025-07-09', serial: 45847.5 },
    ])('retains the hidden time when replacing the displayed $style', async ({ style, before, search, replacement, after, serial }) => {
        const { model, worksheet, commandService } = createWorkbookModel({ 0: { v: 45482.5, t: CellValueType.NUMBER, s: style } });
        expect(worksheet.getCell(0, 0)?.v).toBe(before);
        model.start({ ...baseQuery, findString: search });

        model.moveToNextMatch({ noFocus: true, ignoreSelection: true });

        await expect(model.replace(replacement)).resolves.toBe(true);
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: serial, t: CellValueType.NUMBER, s: style });
        expect(worksheet.getCell(0, 0)?.v).toBe(after);
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(0, 0)?.v).toBe(45482.5);
        expect(worksheet.getCell(0, 0)?.v).toBe(before);
        expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(worksheet.getCellRaw(0, 0)?.v).toBe(serial);
        expect(worksheet.getCell(0, 0)?.v).toBe(after);
    });

    it('applies the same date replacement to a format set through the number format command', async () => {
        const { model, worksheet, commandService } = createWorkbookModel({ 0: { v: 45482.5, t: CellValueType.NUMBER } });
        expect(commandService.syncExecuteCommand(SetNumfmtCommand.id, { values: [{ pattern: 'm/d', row: 0, col: 0 }] })).toBe(true);
        expect(worksheet.getCell(0, 0)?.v).toBe('7/9');
        model.start({ ...baseQuery, findString: '7/9' });

        await expect(model.replaceAll('8/9')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 45513.5, t: CellValueType.NUMBER });
        expect(worksheet.getCell(0, 0)?.v).toBe('8/9');
    });

    it('replaces dates and ordinary numbers together, retaining an invalid leap-day result as text through undo and redo', async () => {
        const { model, worksheet, commandService } = createWorkbookModel({
            0: { v: 45351, t: CellValueType.NUMBER, s: 'year' },
            1: { v: 2024, t: CellValueType.NUMBER },
            2: { v: 45482.5, t: CellValueType.NUMBER, s: 'date' },
            3: { v: 45351, t: CellValueType.NUMBER, s: 'date' },
        });
        model.start({ ...baseQuery, findString: '24' });

        await expect(model.replaceAll('25')).resolves.toEqual({ success: 4, failure: 0 });
        const expectReplaced = () => {
            expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: '2025/02/29', t: CellValueType.STRING, s: 'year' });
            expect(worksheet.getCell(0, 0)?.v).toBe('2025/02/29');
            expect(worksheet.getCellRaw(0, 1)).toMatchObject({ v: 2025, t: CellValueType.NUMBER });
            expect(worksheet.getCellRaw(0, 2)).toMatchObject({ v: 45847.5, t: CellValueType.NUMBER, s: 'date' });
            expect(worksheet.getCell(0, 2)?.v).toBe('2025-07-09');
            expect(worksheet.getCellRaw(0, 3)).toMatchObject({ v: '2025-02-29', t: CellValueType.STRING, s: 'date' });
            expect(worksheet.getCell(0, 3)?.v).toBe('2025-02-29');
        };
        expectReplaced();
        expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect([0, 1, 2, 3].map((col) => worksheet.getCellRaw(0, col)?.v)).toEqual([45351, 2024, 45482.5, 45351]);
        expect(worksheet.getCell(0, 3)?.v).toBe('2024-02-29');
        expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expectReplaced();
    });

    it.each([
        { replacement: '20222-07-09', value: '20222-07-09', type: CellValueType.STRING },
        { replacement: '2025', value: 2025, type: CellValueType.NUMBER },
    ])('preserves $replacement when replacing the entire displayed date', async ({ replacement, value, type }) => {
        const { model, worksheet } = createWorkbookModel({ 0: { v: 45482.5, t: CellValueType.NUMBER, s: 'date' } });
        model.start({ ...baseQuery, findString: '2024-07-09' });

        await expect(model.replaceAll(replacement)).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: value, t: type, s: 'date' });
    });

    it('clears the shared formula identity when its anchor becomes text', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { f: '=A2+1', v: 4, t: CellValueType.NUMBER, si: 'shared-1' },
            1: { v: 5, t: CellValueType.NUMBER, si: 'shared-1' },
        });
        model.start({ ...baseQuery, findString: '=', findBy: FindBy.FORMULA });
        await expect(model.replaceAll('')).resolves.toEqual({ success: 1, failure: 0 });
        const anchor = worksheet.getCellRaw(0, 0);
        expect(anchor).toMatchObject({ v: 'A2+1', t: CellValueType.STRING });
        expect(anchor?.f).toBeUndefined();
        expect(anchor?.si).toBeUndefined();

        model.start({ ...baseQuery, findString: 'a2+1', matchesTheWholeCell: true });
        expect(model.getMatches()).toMatchObject([{ replaceable: true }]);
        expect(worksheet.getCellRaw(0, 1)).toMatchObject({ v: 5, si: 'shared-1' });
    });

    it('edits the decimal shown by an unformatted number in a comma-decimal workbook', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 12.5, t: CellValueType.NUMBER },
        }, DateSystem.Date1900, 1, LocaleType.FR_FR);
        model.start({ ...baseQuery, findString: '12.5', findBy: FindBy.FORMULA, matchesTheWholeCell: true });
        expect(model.getMatches()).toMatchObject([{ replaceable: true }]);
        await expect(model.replaceAll('13.500')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 13.5, t: CellValueType.NUMBER });
    });

    it('does not overwrite shared formula followers when replacing values', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: 45482.5, t: CellValueType.NUMBER, s: 'year', si: 'shared-1' },
            1: { v: 12.345, t: CellValueType.NUMBER, s: 'currency', si: 'shared-2' },
        });
        model.start({ ...baseQuery, findString: '24' });
        await expect(model.replaceAll('25')).resolves.toEqual({ success: 0, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: 45482.5, t: CellValueType.NUMBER, s: 'year', si: 'shared-1' });

        model.start({ ...baseQuery, findString: '$' });
        await expect(model.replaceAll('€')).resolves.toEqual({ success: 0, failure: 0 });
        expect(worksheet.getCellRaw(0, 1)).toMatchObject({ v: 12.345, t: CellValueType.NUMBER, s: 'currency', si: 'shared-2' });
    });

    it('preserves forced numeric text across replacements', async () => {
        const { model, worksheet } = createWorkbookModel({
            0: { v: '00123', t: CellValueType.FORCE_STRING },
        });
        model.start({ ...baseQuery, findString: '23' });
        await expect(model.replaceAll('45')).resolves.toEqual({ success: 1, failure: 0 });
        model.start({ ...baseQuery, findString: '00145', matchesTheWholeCell: true });
        await expect(model.replaceAll('=1+1')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)).toMatchObject({ v: '=1+1', t: CellValueType.FORCE_STRING });
    });

    it('keeps the original cell when a match no longer has a displayed value', async () => {
        const { model, worksheet, interceptor } = createWorkbookModel({ 0: { v: 'alpha' } });
        model.start(baseQuery);
        model.moveToNextMatch({ noFocus: true, ignoreSelection: true });
        interceptor.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            handler: (cell, _location, next) => next({ ...cell, v: null }),
        });
        expect(worksheet.getCell(0, 0)?.v).toBeNull();

        await expect(model.replace('omega')).resolves.toBe(false);
        expect(worksheet.getCellRaw(0, 0)?.v).toBe('alpha');
    });

    it('counts only cells written by replace all when some matches no longer have a displayed value', async () => {
        const { model, worksheet, interceptor } = createWorkbookModel({ 0: { v: 'alpha' }, 1: { v: 'alpha' } });
        model.start(baseQuery);
        expect(model.matchesCount).toBe(2);
        interceptor.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            handler: (cell, location, next) => next(location.col === 0 ? { ...cell, v: null } : cell),
        });
        expect(worksheet.getCell(0, 0)?.v).toBeNull();

        await expect(model.replaceAll('omega')).resolves.toEqual({ success: 1, failure: 0 });
        expect(worksheet.getCellRaw(0, 0)?.v).toBe('alpha');
        expect(worksheet.getCellRaw(0, 1)?.v).toBe('omega');
    });
});

describe('SheetFindModel navigation', () => {
    it('moves to the next match from the selection without focusing it', () => {
        const activeSheet = createWorksheet('sheet-1', { '1,1': { v: 'alpha' }, '2,1': { v: 'alpha' } });
        const { model, commandService } = createModel(createWorkbook(activeSheet));
        model.start(baseQuery);

        expect(model.moveToNextMatch({ noFocus: true })?.range.range.startRow).toBe(1);
        expect(commandService.executeCommand).not.toHaveBeenCalled();
    });
});

describe('hitCell', () => {
    const baseQuery: IFindQuery = {
        replaceRevealed: false,
        findString: 'abc',
        caseSensitive: false,
        matchesTheWholeCell: false,
        matchesTheWholeWord: false,
        findDirection: FindDirection.ROW,
        findScope: FindScope.SUBUNIT,
        findBy: FindBy.VALUE,
    };

    function createHitCellOptions(workbook: Workbook): IHitCellOptions {
        const numfmtService = { getValue: () => undefined } as unknown as INumfmtService;
        return {
            locale: 'en',
            dateSystem: DateSystem.Date1900,
            region: 'en',
            getNumberFormat: (worksheet, row, column, rawCell, displayedCell) => getEffectiveNumberFormat(
                workbook,
                worksheet,
                numfmtService,
                row,
                column,
                rawCell,
                displayedCell
            ),
        };
    }

    it('matches the raw serial in Values when no number format plugin renders the saved date style', () => {
        const cell = { v: 45482.5, t: CellValueType.NUMBER, s: { n: { pattern: 'yyyy' } } };
        const worksheet = createWorksheet('sheet-1', { '0,0': cell });
        const options = createHitCellOptions(createWorkbook(worksheet));
        const values = { ...baseQuery, findString: '45482' };
        const formulas = { ...baseQuery, findBy: FindBy.FORMULA, findString: '2024' };
        expect(hitCell(worksheet, 0, 0, compileSheetFindQuery(values), cell, options)).toMatchObject({ hit: true, replaceable: true });
        expect(hitCell(worksheet, 0, 0, compileSheetFindQuery(formulas), cell, options)).toMatchObject({ hit: true, replaceable: true });
    });

    it('should mark formula matches replaceable only in formula mode', () => {
        const worksheet = createWorksheet('sheet-1', { '0,0': { f: '=ABC()' } });
        const options = createHitCellOptions(createWorkbook(worksheet));

        const formulaQuery: IFindQuery = { ...baseQuery, findBy: FindBy.FORMULA, findString: '=abc' };
        const res1 = hitCell(worksheet, 0, 0, compileSheetFindQuery(formulaQuery), { v: 'xxx' }, options);
        expect(res1.hit).toBe(true);
        expect(res1.replaceable).toBe(true);
        expect(res1.isFormula).toBe(true);

        const valueQuery: IFindQuery = { ...baseQuery, findBy: FindBy.VALUE, findString: 'xxx' };
        const res2 = hitCell(worksheet, 0, 0, compileSheetFindQuery(valueQuery), { v: 'xxx' }, options);
        expect(res2.hit).toBe(true);
        expect(res2.replaceable).toBe(false);
        expect(res2.isFormula).toBe(true);
    });

    it('should mark non-formula matches replaceable only when rawData exists', () => {
        const worksheetWithRaw = createWorksheet('sheet-1', { '0,0': { v: 'abc' } });
        const res1 = hitCell(worksheetWithRaw, 0, 0, compileSheetFindQuery(baseQuery), { v: 'abc' }, createHitCellOptions(createWorkbook(worksheetWithRaw)));
        expect(res1.hit).toBe(true);
        expect(res1.replaceable).toBe(true);

        const worksheetNoRaw = createWorksheet('sheet-1', {});
        const res2 = hitCell(worksheetNoRaw, 0, 0, compileSheetFindQuery(baseQuery), { v: 'abc' }, createHitCellOptions(createWorkbook(worksheetNoRaw)));
        expect(res2.hit).toBe(true);
        expect(res2.replaceable).toBe(false);
    });

    it('requires literal edge spaces when matching the whole cell', () => {
        const worksheet = createWorksheet('sheet-1', { '0,0': { v: '  abc  ' } });
        const options = createHitCellOptions(createWorkbook(worksheet));

        const res = hitCell(worksheet, 0, 0, compileSheetFindQuery({
            ...baseQuery,
            matchesTheWholeCell: true,
            findString: '  abc  ',
        }), { v: '  abc  ' }, options);

        expect(res.hit).toBe(true);
        expect(res.replaceable).toBe(true);
    });

    it('should extract number and boolean cell values for matching through the format-resolution path', () => {
        const worksheet = createWorksheet('sheet-1', {
            '0,0': { v: 123, t: CellValueType.NUMBER },
            '0,1': { v: true, t: CellValueType.BOOLEAN },
        });
        const options = createHitCellOptions(createWorkbook(worksheet));

        expect(hitCell(worksheet, 0, 0, compileSheetFindQuery({ ...baseQuery, findString: '23' }), { v: 123 }, options)).toMatchObject({ hit: true, replaceable: true });
        expect(hitCell(worksheet, 0, 1, compileSheetFindQuery({ ...baseQuery, findString: 'true' }), { v: true }, options)).toMatchObject({ hit: true, replaceable: true });
    });

    it('should report misses for empty values and unmatched formula display values', () => {
        const formulaWorksheet = createWorksheet('sheet-1', { '0,0': { f: '=SUM(1)' } });
        const formulaOptions = createHitCellOptions(createWorkbook(formulaWorksheet));
        const formulaRawMiss = hitCell(formulaWorksheet, 0, 0, compileSheetFindQuery({
            ...baseQuery,
            findBy: FindBy.FORMULA,
            findString: '=missing',
        }), { v: 'alpha' }, formulaOptions);
        expect(formulaRawMiss.hit).toBe(false);
        expect(formulaRawMiss.replaceable).toBe(false);

        const formulaMiss = hitCell(formulaWorksheet, 0, 0, compileSheetFindQuery({ ...baseQuery, findString: 'missing' }), { v: 'alpha' }, formulaOptions);
        expect(formulaMiss.hit).toBe(false);
        expect(formulaMiss.replaceable).toBe(false);
        expect(formulaMiss.isFormula).toBe(true);

        const emptyWorksheet = createWorksheet('sheet-1', { '0,0': { v: '' } });
        const emptyMiss = hitCell(emptyWorksheet, 0, 0, compileSheetFindQuery(baseQuery), { v: '' }, createHitCellOptions(createWorkbook(emptyWorksheet)));
        expect(emptyMiss.hit).toBe(false);
        expect(emptyMiss.replaceable).toBe(false);
    });
});

describe('hitCell formula case sensitivity', () => {
    it.each([
        { findString: 'sum', caseSensitive: true, hit: false },
        { findString: 'SUM', caseSensitive: true, hit: true },
        { findString: 'sum', caseSensitive: false, hit: true },
    ])('matches formula query $findString with caseSensitive=$caseSensitive', ({ findString, caseSensitive, hit }) => {
        const cell = { f: '=SUM(6, 3)', v: 9 };
        const worksheet = createWorksheet('sheet-1', { '0,0': cell });
        const workbook = createWorkbook(worksheet);
        const options: IHitCellOptions = {
            locale: 'en',
            dateSystem: DateSystem.Date1900,
            region: 'en',
            getNumberFormat: (sheet, row, column, rawCell, displayedCell) => getEffectiveNumberFormat(
                workbook,
                sheet,
                { getValue: () => undefined } as unknown as INumfmtService,
                row,
                column,
                rawCell,
                displayedCell
            ),
        };
        expect(hitCell(worksheet, 0, 0, compileSheetFindQuery({ ...baseQuery, findBy: FindBy.FORMULA, findString, caseSensitive }), cell, options))
            .toMatchObject({ hit, replaceable: hit });
    });
});

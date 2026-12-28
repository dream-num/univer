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

import type { Dependency, IWorkbookData, Workbook, Worksheet } from '@univerjs/core';
import {
    cellToRange,
    CellValueType,
    DateSystem,
    ICommandService,
    IConfigService,
    ILogService,
    Inject,
    Injector,
    InterceptorEffectEnum,
    IUniverInstanceService,
    LocaleType,
    LogLevel,
    ObjectMatrix,
    Plugin,
    RegionService,
    ThemeService,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    InterceptCellContentPriority,
    INTERCEPTOR_POINT,
    INumfmtService,
    NumfmtService,
    SetNumfmtMutation,
    SetRangeValuesMutation,
    SheetInterceptorService,
    SplitDelimiterEnum,
    SplitTextToColumnsCommand,
    UniverSheetsPlugin,
} from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { SHEETS_NUMFMT_PLUGIN_CONFIG_KEY } from '../../config/config';
import { UniverSheetsNumfmtPlugin } from '../../plugin';
import { SheetsNumfmtCellContentController } from '../numfmt-cell-content.controller';

function createWorkbookData(
    id = 'test',
    locale = LocaleType.ZH_CN,
    dateSystem = DateSystem.Date1900
): IWorkbookData {
    return {
        id,
        appVersion: '3.0.0-alpha',
        locale,
        dateSystem,
        name: '',
        sheetOrder: ['sheet1', 'sheet2'],
        styles: {
            textStyle: {
                n: {
                    pattern: '@',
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
                        0: { v: true, t: CellValueType.BOOLEAN },
                        1: { v: '001', t: CellValueType.FORCE_STRING },
                        2: { v: 'text', t: CellValueType.STRING },
                    },
                    1: {
                        0: { v: '123', t: CellValueType.STRING, s: 'textStyle' },
                        1: { v: '1234.5', t: CellValueType.STRING },
                        2: { v: -12.3, t: CellValueType.NUMBER },
                        3: { v: '20%', t: CellValueType.STRING, s: 'textStyle' },
                        4: { v: 0, t: CellValueType.NUMBER },
                        5: { v: 0.009999999999999787, t: CellValueType.NUMBER, s: 'textStyle' },
                        6: { v: 12.345, t: CellValueType.NUMBER, s: { n: null } },
                    },
                },
            },
            sheet2: {
                id: 'sheet2',
                name: 'Sheet2',
                rowCount: 20,
                columnCount: 20,
                cellData: {
                    1: {
                        1: { v: '9.9', t: CellValueType.STRING },
                    },
                },
            },
        },
    };
}

function createControllerTestBed(workbookData?: IWorkbookData) {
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
                [SheetInterceptorService],
                [INumfmtService, { useClass: NumfmtService }],
                [SheetsNumfmtCellContentController],
            ];

            dependencies.forEach((dependency) => this._injector.add(dependency));
            this._injector.get(SheetInterceptorService);
        }
    }

    univer.registerPlugin(TestPlugin);
    const sheet = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, workbookData ?? createWorkbookData());

    const get = injector.get.bind(injector);
    get(IUniverInstanceService).focusUnit('test');
    get(ILogService).setLogLevel(LogLevel.SILENT);

    return {
        univer,
        get,
        sheet,
    };
}

function getInterceptedCell(worksheet: Worksheet, workbook: Workbook, row: number, col: number, get: Injector['get']) {
    const interceptorService = get(SheetInterceptorService);
    const rawData = worksheet.getCellRaw(row, col);

    return interceptorService.fetchThroughInterceptors(INTERCEPTOR_POINT.CELL_CONTENT, InterceptorEffectEnum.Style | InterceptorEffectEnum.Value)(
        rawData,
        {
            unitId: workbook.getUnitId(),
            subUnitId: worksheet.getSheetId(),
            row,
            col,
            worksheet,
            workbook,
            rawData,
        }
    );
}

describe('SheetsNumfmtCellContentController', () => {
    let univer: Univer;
    let get: Injector['get'];
    let workbook: Workbook;
    let commandService: ICommandService;
    let numfmtService: INumfmtService;

    beforeEach(() => {
        const testBed = createControllerTestBed();
        univer = testBed.univer;
        get = testBed.get;
        workbook = testBed.sheet;

        commandService = get(ICommandService);
        numfmtService = get(INumfmtService);

        commandService.registerCommand(SetNumfmtMutation);
        commandService.registerCommand(SetRangeValuesMutation);
    });

    afterEach(() => {
        univer.dispose();
    });

    it('formats runtime table number formats without persisting cell styles and respects direct formats', () => {
        get(SheetsNumfmtCellContentController);
        get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: InterceptCellContentPriority.TABLE_STYLE,
            effect: InterceptorEffectEnum.Style | InterceptorEffectEnum.Value,
            handler: (cell, location, next) => {
                return next({ ...cell, themeStyle: { n: { pattern: '0.000' } } });
            },
        });
        const worksheet = workbook.getSheetBySheetId('sheet1')!;
        expect(getInterceptedCell(worksheet, workbook, 1, 1, get)?.v).toBe('1234.500');
        expect(get(SheetInterceptorService).fetchThroughInterceptors(INTERCEPTOR_POINT.CELL_CONTENT, InterceptorEffectEnum.Value)(
            worksheet.getCellRaw(1, 1),
            { rawData: worksheet.getCellRaw(1, 1), workbook, worksheet, unitId: 'test', subUnitId: 'sheet1', row: 1, col: 1 }
        )?.v).toBe('1234.500');
        expect(worksheet.getCellRaw(1, 1)).toEqual({ v: '1234.5', t: CellValueType.STRING });
        expect(getInterceptedCell(worksheet, workbook, 1, 6, get)?.v).toBe(12.345);
        expect(worksheet.getCellRaw(1, 6)?.s).toEqual({ n: null });
        numfmtService.setValues('test', 'sheet1', [{ pattern: '0.0', ranges: [cellToRange(1, 1)] }]);
        expect(getInterceptedCell(worksheet, workbook, 1, 1, get)?.v).toBe('1234.5');
        expect(getInterceptedCell(worksheet, workbook, 1, 0, get)?.v).toBe('123');
    });

    it('exposes effective cell numfmt via getNumfmtValue and skips locale/dateSystem lookup for General cells', () => {
        const controller = get(SheetsNumfmtCellContentController);
        const worksheet = workbook.getSheetBySheetId('sheet1')!;

        // General cell returns early before resolving locale or date system.
        const getLocaleSpy = vi.spyOn(controller, 'getLocale');
        const getDateSystemSpy = vi.spyOn(workbook, 'getDateSystem');
        expect(getInterceptedCell(worksheet, workbook, 1, 2, get)?.v).toBe(-12.3);
        expect(getLocaleSpy).not.toHaveBeenCalled();
        expect(getDateSystemSpy).not.toHaveBeenCalled();

        // Direct format wins over interceptorStyle.n when no table theme is present.
        numfmtService.setValues('test', 'sheet1', [{ pattern: '0.00', ranges: [cellToRange(1, 1)] }]);
        const rawFormatted = worksheet.getCellRaw(1, 1)!;
        expect(controller.getNumfmtValue(
            { ...rawFormatted, interceptorStyle: { n: { pattern: 'yyyy-mm-dd' } } },
            { unitId: 'test', subUnitId: 'sheet1', row: 1, col: 1, workbook, worksheet }
        )).toEqual({ pattern: '0.00' });

        // With table theme, interceptorStyle.n overrides themeStyle.n and explicit null resets it.
        expect(controller.getNumfmtValue(
            {
                v: 20,
                t: CellValueType.NUMBER,
                themeStyle: { n: { pattern: '0.000' } },
                interceptorStyle: { n: { pattern: 'yyyy-mm-dd' } },
            },
            { unitId: 'test', subUnitId: 'sheet1', row: 1, col: 0, workbook, worksheet }
        )).toEqual({ pattern: 'yyyy-mm-dd' });
        expect(controller.getNumfmtValue(
            { v: 20, t: CellValueType.NUMBER, s: { n: null }, themeStyle: { n: { pattern: '0.000' } } },
            { unitId: 'test', subUnitId: 'sheet1', row: 1, col: 0, workbook, worksheet }
        )).toBeNull();
    });

    it('preserves effective interceptorStyle numfmt across uncached and cached worksheet.getCell reads', () => {
        const controller = get(SheetsNumfmtCellContentController);
        const themeService = get(ThemeService);
        const worksheet = workbook.getSheetBySheetId('sheet1')!;
        const location = { unitId: 'test', subUnitId: 'sheet1', row: 1, col: 2, workbook, worksheet };
        const interceptorService = get(SheetInterceptorService);

        const tableIntercept = interceptorService.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: InterceptCellContentPriority.TABLE_STYLE,
            effect: InterceptorEffectEnum.Style | InterceptorEffectEnum.Value,
            handler: (cell, _location, next) => next({ ...cell, themeStyle: { n: { pattern: '0.000' } } }),
        });
        const upstreamStyleIntercept = interceptorService.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: InterceptCellContentPriority.NUMFMT + 1,
            effect: InterceptorEffectEnum.Style | InterceptorEffectEnum.Value,
            handler: (cell, _location, next) => next({
                ...cell,
                interceptorStyle: {
                    ...cell?.interceptorStyle,
                    n: { pattern: '[Red]0.00' },
                },
            }),
        });

        try {
            const firstCell = worksheet.getCell(1, 2)!;
            expect(firstCell.v).toBe('-12.30');
            expect(firstCell.interceptorStyle).toEqual({
                n: { pattern: '[Red]0.00' },
                cl: { rgb: themeService.getColorFromTheme('red.500') },
            });
            expect(controller.getNumfmtValue(firstCell, location)).toEqual({ pattern: '[Red]0.00' });

            // Second read hits the render cache and must still preserve the effective format and color.
            const cachedCell = worksheet.getCell(1, 2)!;
            expect(cachedCell.v).toBe('-12.30');
            expect(cachedCell.interceptorStyle).toEqual({
                n: { pattern: '[Red]0.00' },
                cl: { rgb: themeService.getColorFromTheme('red.500') },
            });
            expect(controller.getNumfmtValue(cachedCell, location)).toEqual({ pattern: '[Red]0.00' });
        } finally {
            upstreamStyleIntercept.dispose();
            tableIntercept.dispose();
        }
    });

    it('reports the format used for display when a later interceptor replaces the cell style', () => {
        const controller = get(SheetsNumfmtCellContentController);
        const worksheet = workbook.getSheetBySheetId('sheet1')!;
        const location = { unitId: 'test', subUnitId: 'sheet1', row: 1, col: 2, workbook, worksheet };
        const dateStyle = { n: { pattern: 'yyyy-mm-dd' } };
        get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: InterceptCellContentPriority.NUMFMT - 1,
            effect: InterceptorEffectEnum.Style,
            handler: (cell, _location, next) => next({ ...cell, s: dateStyle }),
        });

        const general = worksheet.getCell(1, 2)!;
        expect(general.v).toBe(-12.3);
        expect(controller.getNumfmtValue(general, location)?.pattern).toBeUndefined();

        numfmtService.setValues('test', 'sheet1', [{ pattern: '0.00', ranges: [cellToRange(1, 2)] }]);
        for (let read = 0; read < 2; read++) {
            const cell = worksheet.getCell(1, 2)!;
            expect(cell.s).toEqual(dateStyle);
            expect(cell.v).toBe('-12.30');
            expect(controller.getNumfmtValue(cell, location)?.pattern).toBe('0.00');
        }
    });

    it('formats repeated reads without rewriting a numeric cell supplied by another interceptor', () => {
        get(SheetsNumfmtCellContentController);
        const worksheet = workbook.getSheetBySheetId('sheet1')!;
        const cell = { v: 12.345, t: CellValueType.NUMBER };
        const intercept = get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: InterceptCellContentPriority.TABLE_STYLE,
            handler: (_cell, _location, next) => next(cell),
        });
        try {
            numfmtService.setValues('test', 'sheet1', [{ pattern: '0.00', ranges: [cellToRange(1, 1)] }]);
            expect(getInterceptedCell(worksheet, workbook, 1, 1, get)?.v).toBe('12.35');
            expect(getInterceptedCell(worksheet, workbook, 1, 1, get)?.v).toBe('12.35');
            expect(cell.v).toBe(12.345);
        } finally {
            intercept.dispose();
        }
    });

    it('refreshes already formatted cells when the number grouping region changes', async () => {
        get(SheetsNumfmtCellContentController);
        const worksheet = workbook.getSheetBySheetId('sheet1')!;
        await commandService.executeCommand(SetRangeValuesMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            cellValue: { 0: { 0: { v: 100000, t: CellValueType.NUMBER } } },
        }, { onlyLocal: true });
        numfmtService.setValues('test', 'sheet1', [{ pattern: '#,##0', ranges: [cellToRange(0, 0)] }]);
        const view = () => getInterceptedCell(worksheet, workbook, 0, 0, get)?.v;
        expect(view()).toBe('100,000');

        const region = get(RegionService);
        region.setRegion('en-IN');
        expect(view()).toBe('1,00,000');

        region.setRegion(LocaleType.EN_US);
        expect(view()).toBe('100,000');
    });

    it('keeps legacy number-format lookup when no table dxf is present', () => {
        get(SheetsNumfmtCellContentController);
        const worksheet = workbook.getSheetBySheetId('sheet1')!;
        expect(getInterceptedCell(worksheet, workbook, 1, 1, get)?.v).toBe('1234.5');
        numfmtService.setValues('test', 'sheet1', [{ pattern: '0.00', ranges: [cellToRange(1, 1), cellToRange(1, 6)] }]);
        expect(getInterceptedCell(worksheet, workbook, 1, 1, get)?.v).toBe('1234.50');
        expect(getInterceptedCell(worksheet, workbook, 1, 6, get)?.v).toBe('12.35');
        expect(workbook.getStyles().getStyleByCell(worksheet.getCellRaw(1, 6))?.n?.pattern).toBe('0.00');
    });

    it('does not scan changed cells when the number-format render cache is empty', async () => {
        get(SheetsNumfmtCellContentController);
        const forValue = vi.spyOn(ObjectMatrix.prototype, 'forValue');
        try {
            await commandService.executeCommand(SetRangeValuesMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                cellValue: { 1: { 1: { v: 42, t: CellValueType.NUMBER } } },
            }, { onlyLocal: true, fromFormula: true });

            expect(workbook.getSheetBySheetId('sheet1')?.getCellRaw(1, 1)?.v).toBe(42);
            // The worksheet mutation still scans its payload; empty-cache invalidation adds no scan.
            expect(forValue).toHaveBeenCalledTimes(1);
        } finally {
            forValue.mockRestore();
        }
    });

    it('still invalidates populated render-cache entries during ordinary value edits', async () => {
        get(SheetsNumfmtCellContentController);
        const worksheet = workbook.getSheetBySheetId('sheet1')!;
        numfmtService.setValues('test', 'sheet1', [{ pattern: '0.00', ranges: [cellToRange(1, 1)] }]);
        expect(getInterceptedCell(worksheet, workbook, 1, 1, get)).toMatchObject({ v: '1234.50' });

        const forValue = vi.spyOn(ObjectMatrix.prototype, 'forValue');
        try {
            await commandService.executeCommand(SetRangeValuesMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                cellValue: { 1: { 1: { v: 42, t: CellValueType.NUMBER } } },
            });
            expect(forValue).toHaveBeenCalledTimes(2);
            expect(getInterceptedCell(worksheet, workbook, 1, 1, get)).toMatchObject({ v: '42.00' });
        } finally {
            forValue.mockRestore();
        }
    });

    it('skips unsupported cells and handles text format markers', () => {
        get(SheetsNumfmtCellContentController);
        const worksheet = workbook.getSheetBySheetId('sheet1')!;

        expect(getInterceptedCell(worksheet, workbook, 0, 0, get)).toEqual({ v: true, t: CellValueType.BOOLEAN });
        expect(getInterceptedCell(worksheet, workbook, 0, 1, get)).toEqual({ v: '001', t: CellValueType.FORCE_STRING });
        expect(getInterceptedCell(worksheet, workbook, 0, 2, get)).toMatchObject({ v: 'text', t: CellValueType.STRING });

        expect(getInterceptedCell(worksheet, workbook, 1, 0, get)).toMatchObject({
            v: '123',
            t: CellValueType.STRING,
            s: 'textStyle',
            markers: {
                tl: {
                    size: 6,
                    color: '#409f11',
                },
            },
        });

        expect(getInterceptedCell(worksheet, workbook, 1, 3, get)).toMatchObject({
            v: '20%',
            t: CellValueType.STRING,
            s: 'textStyle',
            markers: {
                tl: {
                    size: 6,
                    color: '#409f11',
                },
            },
        });

        expect(getInterceptedCell(worksheet, workbook, 1, 5, get)).toMatchObject({
            v: 0.01,
            t: CellValueType.NUMBER,
            s: 'textStyle',
            markers: {
                tl: {
                    size: 6,
                    color: '#409f11',
                },
            },
        });

        get(IConfigService).setConfig(SHEETS_NUMFMT_PLUGIN_CONFIG_KEY, { disableTextFormatMark: true });

        for (const [col, value, type] of [
            [0, '123', CellValueType.STRING],
            [3, '20%', CellValueType.STRING],
            [5, 0.01, CellValueType.NUMBER],
        ] as const) {
            const cell = getInterceptedCell(worksheet, workbook, 1, col, get);
            expect(cell).toMatchObject({ v: value, t: type, s: 'textStyle' });
            expect(cell?.markers).toBeUndefined();
        }
    });

    it('formats numeric values and clears render cache on numfmt or value mutations', async () => {
        get(SheetsNumfmtCellContentController);
        const worksheet = workbook.getSheetBySheetId('sheet1')!;

        numfmtService.setValues('test', 'sheet1', [
            { pattern: '0.00', ranges: [cellToRange(1, 1)] },
            { pattern: '[Red]0.00', ranges: [cellToRange(1, 2)] },
        ]);

        const firstFormatted = getInterceptedCell(worksheet, workbook, 1, 1, get);
        expect(firstFormatted).toMatchObject({ v: '1234.50', t: CellValueType.NUMBER });
        expect(worksheet.getCellRaw(1, 1)).toMatchObject({ v: '1234.5', t: CellValueType.STRING });

        const negativeFormatted = getInterceptedCell(worksheet, workbook, 1, 2, get);
        expect(negativeFormatted).toMatchObject({
            v: '-12.30',
            t: CellValueType.NUMBER,
            interceptorStyle: {
                cl: {
                    rgb: expect.any(String),
                },
            },
        });

        expect(worksheet.getCell(1, 4)).toMatchObject({ v: 0, t: CellValueType.NUMBER });
        await commandService.executeCommand(SetNumfmtMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            refMap: {
                1: {
                    pattern: '0.0',
                },
                2: { pattern: '$#,##0;(#,##0)' },
            },
            values: {
                1: {
                    ranges: [cellToRange(1, 1)],
                },
                2: { ranges: [cellToRange(1, 4)] },
            },
        });

        expect(getInterceptedCell(worksheet, workbook, 1, 1, get)).toMatchObject({ v: '1234.5' });

        expect(worksheet.getCell(1, 4)).toMatchObject({ v: '$0', t: CellValueType.NUMBER });

        await commandService.executeCommand(SetRangeValuesMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            cellValue: {
                1: {
                    1: {
                        v: '42',
                        t: CellValueType.STRING,
                    },
                },
            },
        });

        expect(getInterceptedCell(worksheet, workbook, 1, 1, get)).toMatchObject({ v: '42.0' });
    });

    it('updates section colors after value and format edits while preserving the raw font color', async () => {
        get(SheetsNumfmtCellContentController);
        const worksheet = workbook.getSheetBySheetId('sheet1')!;
        const themeService = get(ThemeService);
        const originalStyle = { cl: { rgb: '#663399' } };

        numfmtService.setValues('test', 'sheet1', [{
            pattern: '[Red]0.00;[Green]\\-0.00;[Blue]0.00',
            ranges: [cellToRange(1, 1)],
        }]);

        for (const { value, color } of [
            { value: 12.34, color: 'red' },
            { value: -12.34, color: 'green' },
            { value: 0, color: 'blue' },
        ]) {
            await commandService.executeCommand(SetRangeValuesMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                cellValue: { 1: { 1: { v: value, t: CellValueType.NUMBER, s: originalStyle } } },
            });

            expect(getInterceptedCell(worksheet, workbook, 1, 1, get)).toMatchObject({
                v: value.toFixed(2),
                interceptorStyle: { cl: { rgb: themeService.getColorFromTheme(`${color}.500`) } },
            });
            expect(worksheet.getCellRaw(1, 1)).toMatchObject({ v: value });
            expect(workbook.getStyles().get(worksheet.getCellRaw(1, 1)?.s)).toMatchObject(originalStyle);
        }

        await commandService.executeCommand(SetNumfmtMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            refMap: { 1: { pattern: '0.00' } },
            values: { 1: { ranges: [cellToRange(1, 1)] } },
        });

        const cell = getInterceptedCell(worksheet, workbook, 1, 1, get);
        expect(cell).toMatchObject({ v: '0.00' });
        expect(cell?.interceptorStyle).toBeUndefined();
        expect(workbook.getStyles().get(cell?.s)).toMatchObject(originalStyle);
    });

    it('formats each workbook with its own locale and date system', () => {
        get(SheetsNumfmtCellContentController);
        const date1900Sheet = workbook.getSheetBySheetId('sheet1')!;
        const date1904Workbook = univer.createUnit<IWorkbookData, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('date1904', LocaleType.FR_FR, DateSystem.Date1904)
        );
        const date1904Sheet = date1904Workbook.getSheetBySheetId('sheet1')!;

        numfmtService.setValues('test', 'sheet1', [{ pattern: 'yyyy-mm-dd', ranges: [cellToRange(1, 4)] }]);
        numfmtService.setValues('date1904', 'sheet1', [{ pattern: 'yyyy-mm-dd', ranges: [cellToRange(1, 4)] }]);

        expect(getInterceptedCell(date1900Sheet, workbook, 1, 4, get)).toMatchObject({ v: '1900-01-00' });
        expect(getInterceptedCell(date1904Sheet, date1904Workbook, 1, 4, get)).toMatchObject({ v: '1904-01-01' });
    });

    it('preserves a legitimate empty number-format result across renders', () => {
        get(SheetsNumfmtCellContentController);
        const worksheet = workbook.getSheetBySheetId('sheet1')!;

        numfmtService.setValues('test', 'sheet1', [{ pattern: ';;;', ranges: [cellToRange(1, 1)] }]);

        const formattedCell = getInterceptedCell(worksheet, workbook, 1, 1, get);
        expect(formattedCell).toMatchObject({
            v: '',
            t: CellValueType.NUMBER,
            coverable: false,
        });
        expect(worksheet.getCellRaw(1, 1)).toMatchObject({ v: '1234.5', t: CellValueType.STRING });

        expect(getInterceptedCell(worksheet, workbook, 1, 1, get)).toEqual(formattedCell);
    });

    it('formats sheets independently and applies locale overrides after switching sheets', () => {
        const controller = get(SheetsNumfmtCellContentController);
        const sheet1 = workbook.getSheetBySheetId('sheet1')!;
        const sheet2 = workbook.getSheetBySheetId('sheet2')!;

        numfmtService.setValues('test', 'sheet1', [{ pattern: '0.00', ranges: [cellToRange(1, 1)] }]);
        numfmtService.setValues('test', 'sheet2', [{ pattern: '0.0', ranges: [cellToRange(1, 1)] }]);

        expect(getInterceptedCell(sheet1, workbook, 1, 1, get)).toMatchObject({ v: '1234.50', t: CellValueType.NUMBER });
        workbook.setActiveSheet(sheet2);
        expect(getInterceptedCell(sheet2, workbook, 1, 1, get)).toMatchObject({ v: '9.9' });

        workbook.setActiveSheet(sheet1);

        expect(getInterceptedCell(sheet1, workbook, 1, 1, get)).toMatchObject({ v: '1234.50' });

        controller.setNumfmtLocal('fr');
        expect(getInterceptedCell(sheet1, workbook, 1, 1, get)).toMatchObject({ v: '1234,50' });
        expect(getInterceptedCell(sheet2, workbook, 1, 1, get)).toMatchObject({ v: '9,9' });
    });

    it('preserves a thousands-formatted formula cell and neighbor during SplitTextToColumnsCommand', () => {
        const instance = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: {} }, logLevel: LogLevel.SILENT });
        onTestFinished(() => instance.dispose());
        instance.registerPlugin(UniverSheetsPlugin);
        instance.registerPlugin(UniverSheetsNumfmtPlugin);
        instance.createUnit(UniverInstanceType.UNIVER_SHEET, {
            id: 'numfmt-split',
            name: 'Test',
            appVersion: '',
            locale: LocaleType.EN_US,
            styles: {
                thousands: { n: { pattern: '#,##0' } },
            },
            sheetOrder: ['sheet1'],
            sheets: {
                sheet1: {
                    id: 'sheet1',
                    name: 'Sheet1',
                    rowCount: 10,
                    columnCount: 6,
                    cellData: {
                        4: {
                            1: { f: '=1200+34', v: 1234, t: CellValueType.NUMBER, s: 'thousands' },
                            2: { v: 'KEEP', t: CellValueType.STRING },
                        },
                        5: {
                            1: { v: 'East,West', t: CellValueType.STRING },
                        },
                    },
                },
            },
        });
        const injector = instance.__getInjector();
        const commands = injector.get(ICommandService);
        const unit = injector.get(IUniverInstanceService).getUnit<Workbook>('numfmt-split', UniverInstanceType.UNIVER_SHEET)!;
        const worksheet = unit.getSheetBySheetId('sheet1')!;

        expect(worksheet.getCell(4, 1)?.v).toBe('1,234');
        expect(commands.syncExecuteCommand(SplitTextToColumnsCommand.id, {
            unitId: 'numfmt-split',
            subUnitId: 'sheet1',
            range: { startRow: 4, endRow: 5, startColumn: 1, endColumn: 1 },
            delimiter: SplitDelimiterEnum.Comma,
        })).toBe(true);

        expect(worksheet.getCellRaw(4, 1)).toEqual({ f: '=1200+34', v: 1234, t: CellValueType.NUMBER, s: 'thousands' });
        expect(worksheet.getCellRaw(4, 2)?.v).toBe('KEEP');
        expect(worksheet.getCellRaw(5, 1)?.v).toBe('East');
        expect(worksheet.getCellRaw(5, 2)?.v).toBe('West');
    });
});

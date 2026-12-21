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
    CellValueType,
    ICommandService,
    IResourceLoaderService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    ErrorType,
    FormulaDataModel,
    SetArrayFormulaDataMutation,
    UniverFormulaEnginePlugin,
} from '@univerjs/engine-formula';
import { UniverSheetsPlugin } from '@univerjs/sheets';
import { afterEach, describe, expect, it } from 'vitest';
import { UniverSheetsFormulaPlugin } from '../../plugin';

function createWorkbook(cellData: IWorkbookData['sheets'][string]['cellData']): IWorkbookData {
    return {
        id: 'wb-1',
        name: 'test',
        appVersion: '3.0.0-alpha',
        locale: LocaleType.EN_US,
        styles: {
            'style-1': { bg: { rgb: '#eeeeee' } },
        },
        sheetOrder: ['sheet-1'],
        sheets: {
            'sheet-1': {
                id: 'sheet-1',
                name: 'Sheet1',
                rowCount: 20,
                columnCount: 10,
                cellData,
            },
        },
    };
}

describe('ArrayFormulaCellInterceptorController saveUnit snapshot projection', () => {
    let univer: Univer;

    afterEach(() => {
        univer?.dispose();
    });

    function setup(cellData: IWorkbookData['sheets'][string]['cellData']) {
        univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: {} } });
        univer.registerPlugin(UniverFormulaEnginePlugin);
        univer.registerPlugin(UniverSheetsPlugin);
        univer.registerPlugin(UniverSheetsFormulaPlugin);
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, createWorkbook(cellData));
        const injector = univer.__getInjector();
        return {
            workbook,
            commandService: injector.get(ICommandService),
            resourceLoaderService: injector.get(IResourceLoaderService),
            formulaDataModel: injector.get(FormulaDataModel),
        };
    }

    it('projects array formula ref and normalized follower cells into saveUnit snapshot without mutating runtime cellData', async () => {
        const { workbook, commandService, resourceLoaderService } = setup({
            0: { 0: { f: '=SEQUENCE(3)', v: 1, t: CellValueType.NUMBER } },
            1: { 0: { s: 'style-1' } },
        });

        await commandService.executeCommand(SetArrayFormulaDataMutation.id, {
            arrayFormulaRange: {
                'wb-1': {
                    'sheet-1': {
                        0: { 0: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 0 } },
                    },
                },
            },
            arrayFormulaCellData: {
                'wb-1': {
                    'sheet-1': {
                        0: { 0: { v: 1, t: CellValueType.NUMBER } },
                        1: { 0: { v: 2.0000000000000004, t: CellValueType.NUMBER } },
                        2: { 0: { v: null, t: null } },
                    },
                },
            },
        });

        const snapshot = resourceLoaderService.saveUnit<IWorkbookData>('wb-1')!;
        const savedCells = snapshot.sheets['sheet-1'].cellData!;

        expect(savedCells[0]?.[0]).toEqual({
            f: '=SEQUENCE(3)',
            v: 1,
            t: CellValueType.NUMBER,
            ref: 'A1:A3',
        });
        expect(savedCells[1]?.[0]).toEqual({
            s: 'style-1',
            v: 2,
            t: CellValueType.NUMBER,
            ref: 'A1:A3',
        });
        expect(savedCells[2]?.[0]).toEqual({
            v: 0,
            t: CellValueType.NUMBER,
            ref: 'A1:A3',
        });

        // Runtime cellData must remain untouched.
        const worksheet = workbook.getSheetBySheetId('sheet-1')!;
        expect(worksheet.getCellRaw(0, 0)?.ref).toBeUndefined();
        expect(worksheet.getCellRaw(1, 0)).toEqual({ s: 'style-1' });
        expect(worksheet.getCellRaw(2, 0)).toBeUndefined();
    });

    it('updates own stale cached followers on value change, expansion, and cleans up removed followers on shrink', async () => {
        const { commandService, resourceLoaderService } = setup({
            0: { 0: { f: '=C1:C3*10', v: 100, t: CellValueType.NUMBER, ref: 'A1:A3', ft: 2, fd: 1 } },
            1: { 0: { v: 20, t: CellValueType.NUMBER, ref: 'A1:A3' } },
            2: { 0: { v: 30, t: CellValueType.NUMBER, ref: 'A1:A3' } },
        });

        // Shrink to A1:A2 with updated value 200 on A2.
        await commandService.executeCommand(SetArrayFormulaDataMutation.id, {
            arrayFormulaRange: {
                'wb-1': {
                    'sheet-1': {
                        0: { 0: { startRow: 0, endRow: 1, startColumn: 0, endColumn: 0 } },
                    },
                },
            },
            arrayFormulaCellData: {
                'wb-1': {
                    'sheet-1': {
                        0: { 0: { v: 100, t: CellValueType.NUMBER } },
                        1: { 0: { v: 200, t: CellValueType.NUMBER } },
                    },
                },
            },
        });

        const snapshot = resourceLoaderService.saveUnit<IWorkbookData>('wb-1')!;
        const savedCells = snapshot.sheets['sheet-1'].cellData!;
        expect(savedCells[0]?.[0]?.ref).toBe('A1:A2');
        expect(savedCells[0]?.[0]?.ft).toBe(2);
        expect(savedCells[0]?.[0]?.fd).toBe(1);
        expect(savedCells[1]?.[0]).toEqual({ v: 200, t: CellValueType.NUMBER, ref: 'A1:A2' });
        expect(savedCells[2]?.[0]).toBeUndefined();
    });

    it('strips anchor ref and stale followers on #SPILL! while preserving user blocking cell', async () => {
        const { commandService, resourceLoaderService } = setup({
            0: { 0: { f: '=SEQUENCE(3)', v: ErrorType.SPILL, t: CellValueType.STRING, ref: 'A1:A3' } },
            1: { 0: { v: 999, t: CellValueType.NUMBER } },
            2: { 0: { v: 3, t: CellValueType.NUMBER, ref: 'A1:A3' } },
        });

        await commandService.executeCommand(SetArrayFormulaDataMutation.id, {
            arrayFormulaRange: {
                'wb-1': {
                    'sheet-1': {
                        0: { 0: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 0 } },
                    },
                },
            },
            arrayFormulaCellData: {
                'wb-1': {
                    'sheet-1': {
                        0: { 0: { v: ErrorType.SPILL, t: CellValueType.STRING } },
                    },
                },
            },
        });

        const snapshot = resourceLoaderService.saveUnit<IWorkbookData>('wb-1')!;
        const savedCells = snapshot.sheets['sheet-1'].cellData!;
        expect(savedCells[0]?.[0]?.ref).toBeUndefined();
        expect(savedCells[1]?.[0]).toEqual({ v: 999, t: CellValueType.NUMBER });
        expect(savedCells[2]?.[0]).toBeUndefined();
    });
});

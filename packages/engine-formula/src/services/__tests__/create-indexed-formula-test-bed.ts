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
    ILogService,
    IUniverInstanceService,
    LocaleType,
    LogLevel,
    ObjectMatrix,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import type { ISheetData } from '../../basics/common';
import { UniverFormulaEnginePlugin } from '../../plugin';

let workbookIdSeed = 0;

export function getWorkbookData(): IWorkbookData {
    workbookIdSeed++;

    return {
        id: `unit-${workbookIdSeed}`,
        appVersion: '3.0.0-alpha',
        sheets: {
            sheet1: {
                id: 'sheet1',
                name: 'Sheet1',
                rowCount: 20,
                columnCount: 10,
                cellData: {
                    0: {
                        0: { v: 1, t: CellValueType.NUMBER },
                        1: { v: 2, t: CellValueType.NUMBER },
                    },
                    1: {
                        0: { v: 3, t: CellValueType.NUMBER },
                        1: { v: 4, t: CellValueType.NUMBER },
                    },
                },
            },
        },
        locale: LocaleType.ZH_CN,
        name: '',
        sheetOrder: ['sheet1'],
        styles: {},
    };
}

export function createIndexedFormulaTestBed(workbookData: IWorkbookData = getWorkbookData()) {
    const univer = new Univer();
    const injector = univer.__getInjector();
    const get = injector.get.bind(injector);

    // Register calculation commands while letting each test start its own calculation.
    class TestPlugin extends UniverFormulaEnginePlugin {
        override onReady(): void {
            this._config.notExecuteFormula = true;
            super.onReady();
        }
    }
    univer.registerPlugin(TestPlugin, { notExecuteFormula: false });
    univer.createUnit(UniverInstanceType.UNIVER_SHEET, workbookData);

    const univerInstanceService = get(IUniverInstanceService);
    univerInstanceService.focusUnit(workbookData.id);

    const logService = get(ILogService);
    logService.setLogLevel(LogLevel.SILENT);

    const sheetData: ISheetData = {};
    const workbook = univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
    const unitId = workbook.getUnitId();
    const sheetId = workbook.getActiveSheet()!.getSheetId();

    workbook.getSheets().forEach((sheet) => {
        const sheetConfig = sheet.getConfig();
        sheetData[sheet.getSheetId()] = {
            cellData: new ObjectMatrix(sheetConfig.cellData),
            rowCount: sheetConfig.rowCount,
            columnCount: sheetConfig.columnCount,
            rowData: sheetConfig.rowData,
            columnData: sheetConfig.columnData,
        };
    });

    return {
        univer,
        get,
        unitId,
        sheetId,
        sheetData,
    };
}

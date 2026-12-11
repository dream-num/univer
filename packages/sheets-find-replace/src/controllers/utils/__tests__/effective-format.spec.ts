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
    InterceptorEffectEnum,
    IUniverInstanceService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    InterceptCellContentPriority,
    INTERCEPTOR_POINT,
    INumfmtService,
    SheetInterceptorService,
    UniverSheetsPlugin,
} from '@univerjs/sheets';
import { SheetsNumfmtCellContentController, UniverSheetsNumfmtPlugin } from '@univerjs/sheets-numfmt';
import { afterEach, describe, expect, it } from 'vitest';
import { getEffectiveNumberFormat } from '../effective-format';

function createHost(cellData: Record<number, Record<number, Record<string, unknown>>>) {
    const univer = new Univer();
    univer.registerPlugin(UniverSheetsPlugin);
    univer.registerPlugin(UniverSheetsNumfmtPlugin);

    const snapshot: IWorkbookData = {
        id: 'test-wb',
        appVersion: '3.0.0-alpha',
        locale: LocaleType.EN_US,
        name: 'test',
        sheetOrder: ['sheet1'],
        styles: {},
        sheets: {
            sheet1: {
                id: 'sheet1',
                name: 'Sheet1',
                rowCount: 10,
                columnCount: 10,
                cellData: cellData as IWorkbookData['sheets']['sheet1']['cellData'],
            },
        },
    };
    const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, snapshot);
    const injector = univer.__getInjector();
    const worksheet = workbook.getSheetBySheetId('sheet1')!;
    const numfmtService = injector.get(INumfmtService);
    const numfmtController = injector.get(SheetsNumfmtCellContentController);
    const interceptorService = injector.get(SheetInterceptorService);
    injector.get(IUniverInstanceService).focusUnit('test-wb');

    return { univer, workbook, worksheet, numfmtService, numfmtController, interceptorService };
}

describe('getEffectiveNumberFormat', () => {
    let activeUniver: Univer | null = null;

    afterEach(() => {
        activeUniver?.dispose();
        activeUniver = null;
    });

    it('retains the display-stage format when a post-format interceptor replaces the cell style', () => {
        const { univer, workbook, worksheet, numfmtService, numfmtController, interceptorService } = createHost({
            0: { 0: { v: 45482.5, t: CellValueType.NUMBER, s: { n: { pattern: 'yyyy' } } } },
        });
        activeUniver = univer;

        // Post-format style interceptor (runs after NUMFMT) replaces cell.s with a non-date style.
        interceptorService.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: InterceptCellContentPriority.NUMFMT - 1,
            effect: InterceptorEffectEnum.Style,
            handler: (cell, _location, next) => next({ ...cell, s: { bg: { rgb: '#ffeeaa' } } }),
        });

        const displayed = worksheet.getCell(0, 0)!;
        const raw = worksheet.getCellRaw(0, 0)!;
        expect(displayed.v).toBe('2024');
        expect(
            getEffectiveNumberFormat(workbook, worksheet, numfmtService, 0, 0, raw, displayed, numfmtController)
        ).toBe('yyyy');
    });

    it('retains a format supplied by a pre-format interceptor even when a post-format interceptor mutates style', () => {
        const { univer, workbook, worksheet, numfmtService, numfmtController, interceptorService } = createHost({
            0: { 0: { v: 45482.5, t: CellValueType.NUMBER } },
        });
        activeUniver = univer;

        // Pre-format style interceptor supplies yyyy so NUMFMT formats the cell as "2024".
        interceptorService.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: InterceptCellContentPriority.NUMFMT + 1,
            effect: InterceptorEffectEnum.Style,
            displayOnly: true,
            handler: (cell, _location, next) => next({ ...cell, s: { n: { pattern: 'yyyy' } } }),
        });
        // Post-format style interceptor replaces s after NUMFMT has already formatted the display text.
        interceptorService.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: InterceptCellContentPriority.NUMFMT - 1,
            effect: InterceptorEffectEnum.Style,
            handler: (cell, _location, next) => next({ ...cell, s: { cl: { rgb: '#ff0000' } } }),
        });

        const displayed = worksheet.getCell(0, 0)!;
        const raw = worksheet.getCellRaw(0, 0)!;
        expect(displayed.v).toBe('2024');
        expect(
            getEffectiveNumberFormat(workbook, worksheet, numfmtService, 0, 0, raw, displayed, numfmtController)
        ).toBe('yyyy');
    });

    it('honors explicit s.n = null clears over table themeStyle and row-inherited text formats', () => {
        const { univer, workbook, worksheet, numfmtService, numfmtController, interceptorService } = createHost({
            0: {
                0: { v: 'label' },
                1: { v: 'label', s: { n: null } },
                2: { v: 9, t: CellValueType.NUMBER, s: { n: null } },
            },
        });
        activeUniver = univer;

        worksheet.setRowStyle(0, { n: { pattern: '@' } });
        interceptorService.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: InterceptCellContentPriority.NUMFMT + 1,
            handler: (cell, location, next) => (
                location.col === 2 ? next({ ...cell, themeStyle: { n: { pattern: 'd' } } }) : next(cell)
            ),
        });

        expect(
            getEffectiveNumberFormat(
                workbook,
                worksheet,
                numfmtService,
                0,
                0,
                worksheet.getCellRaw(0, 0)!,
                worksheet.getCell(0, 0)!,
                numfmtController
            )
        ).toBe('@');
        expect(
            getEffectiveNumberFormat(
                workbook,
                worksheet,
                numfmtService,
                0,
                1,
                worksheet.getCellRaw(0, 1)!,
                worksheet.getCell(0, 1)!,
                numfmtController
            )
        ).toBeUndefined();
        expect(
            getEffectiveNumberFormat(
                workbook,
                worksheet,
                numfmtService,
                0,
                2,
                worksheet.getCellRaw(0, 2)!,
                worksheet.getCell(0, 2)!,
                numfmtController
            )
        ).toBeUndefined();
    });
});

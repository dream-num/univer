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

import type {
    ICellDataForSheetInterceptor,
    IObjectMatrixPrimitiveType,
    IWorkbookData,
    Workbook,
    Worksheet,
} from '@univerjs/core';
import { BooleanNumber, ObjectMatrix, Univer, UniverInstanceType } from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Marker } from '../marker';

function createCtx() {
    return { __mode: 'normal', save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), closePath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), fill: vi.fn(), fillStyle: '' } as any;
}

function createSkeleton(worksheet: Worksheet, cachedCell?: ICellDataForSheetInterceptor) {
    const fontMatrix = new ObjectMatrix();
    if (cachedCell) fontMatrix.setValue(0, 0, { cellData: cachedCell });
    return {
        worksheet,
        getRowVisible: worksheet.getRowVisible.bind(worksheet),
        getCell: worksheet.getCell.bind(worksheet),
        stylesCache: { fontMatrix },
        rowColumnSegment: { startRow: 0, endRow: 9, startColumn: 0, endColumn: 9 },
        getCellWithCoordByIndex: vi.fn((row: number, column: number) => {
            const merge = worksheet.getMergedCell(row, column);
            const bounds = merge ?? { startRow: row, endRow: row, startColumn: column, endColumn: column };
            return { startX: column * 10, endX: column * 10 + 10, startY: row * 20, endY: row * 20 + 20, isMerged: !!merge, isMergedMainCell: !!merge && row === merge.startRow && column === merge.startColumn, mergeInfo: { ...bounds, startX: bounds.startColumn * 10, endX: (bounds.endColumn + 1) * 10, startY: bounds.startRow * 20, endY: (bounds.endRow + 1) * 20 } };
        }),
    } as any;
}

describe('marker extension', () => {
    let univer: Univer;
    beforeEach(() => {
        univer = new Univer();
        univer.__getInjector().add([Marker]);
    });
    afterEach(() => univer.dispose());

    function createWorksheet(cells: IObjectMatrixPrimitiveType<ICellDataForSheetInterceptor> = {}) {
        return univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'markers',
            sheetOrder: ['sheet'],
            sheets: { sheet: { id: 'sheet', name: 'Sheet', rowCount: 10, columnCount: 10, defaultRowHeight: 20, defaultColumnWidth: 10, cellData: cells } },
        }).getActiveSheet()!;
    }

    it('returns early in printing mode or missing worksheet', () => {
        const marker = univer.__getInjector().get(Marker);
        const ctx = createCtx();
        ctx.__mode = 'printing';
        marker.draw(ctx, { scaleX: 1, scaleY: 1 } as any, {} as any, []);
        expect(ctx.fill).not.toHaveBeenCalled();
        ctx.__mode = 'normal';
        marker.draw(ctx, { scaleX: 1, scaleY: 1 } as any, { rowColumnSegment: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 } } as any, []);
        expect(ctx.fill).not.toHaveBeenCalled();
    });

    it('renders all four corners and leaves hidden rows undrawn', () => {
        const marker = univer.__getInjector().get(Marker);
        const ctx = createCtx();
        const cell: ICellDataForSheetInterceptor = { markers: { tr: { size: 2, color: '#f00' }, tl: { size: 2, color: '#0f0' }, br: { size: 2, color: '#00f' }, bl: { size: 2, color: '#333' } } };
        const worksheet = createWorksheet({ 0: { 0: cell } });
        const skeleton = createSkeleton(worksheet);
        const range = [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }];
        marker.draw(ctx, { scaleX: 1, scaleY: 1 } as any, skeleton, range);
        expect(ctx.fill).toHaveBeenCalledTimes(4);
        expect(ctx.moveTo.mock.calls).toEqual([[10, 0], [0, 0], [10, 20], [0, 20]]);
        worksheet.getRowManager().getRowOrCreate(0).hd = BooleanNumber.TRUE;
        marker.draw(ctx, { scaleX: 1, scaleY: 1 } as any, skeleton, range);
        expect(ctx.fill).toHaveBeenCalledTimes(4);
    });

    it.each(['native', 'runtime'])('draws one marker at the outer corner of a %s merge and respects diff ranges', (kind) => {
        const marker = univer.__getInjector().get(Marker);
        const ctx = createCtx();
        const cell: ICellDataForSheetInterceptor = { markers: { tr: { size: 3, color: '#f00' } } };
        const worksheet = createWorksheet({ 0: { 0: cell, 1: cell } });
        const range = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 };
        if (kind === 'native') {
            worksheet.setMergeData([range]);
        } else {
            const spans = worksheet.getSpanModel();
            spans.setRuntimeSpanSource(spans.prepareRuntimeSpans(new Map([['source', [range]]])));
        }
        const skeleton = createSkeleton(worksheet);
        marker.draw(ctx, { scaleX: 1, scaleY: 1 } as any, skeleton, [range]);
        expect(ctx.fill).toHaveBeenCalledOnce();
        expect(ctx.moveTo).toHaveBeenCalledWith(20, 0);
        marker.draw(ctx, { scaleX: 1, scaleY: 1 } as any, skeleton, [{ startRow: 2, endRow: 2, startColumn: 2, endColumn: 2 }]);
        expect(ctx.fill).toHaveBeenCalledOnce();
    });

    it('draws markers only in the incremental scroll diff', () => {
        const marker = univer.__getInjector().get(Marker);
        const ctx = createCtx();
        const worksheet = createWorksheet({ 0: { 0: { markers: { tr: { size: 2, color: '#f00' } } } }, 5: { 0: { markers: { tr: { size: 2, color: '#f00' } } } } });
        marker.draw(ctx, { scaleX: 1, scaleY: 1 } as any, createSkeleton(worksheet), [{ startRow: 5, endRow: 5, startColumn: 0, endColumn: 0 }]);
        expect(ctx.fill).toHaveBeenCalledOnce();
        expect(ctx.moveTo).toHaveBeenCalledWith(10, 100);
    });

    it('skips coordinates for cells without markers and uses intercepted style-cache markers', () => {
        const marker = univer.__getInjector().get(Marker);
        const ctx = createCtx();
        const worksheet = createWorksheet({ 0: { 0: { v: 'plain' } } });
        const range = [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }];
        const skeleton = createSkeleton(worksheet);
        marker.draw(ctx, { scaleX: 1, scaleY: 1 } as any, skeleton, range);
        expect(skeleton.getCellWithCoordByIndex).not.toHaveBeenCalled();
        expect(ctx.fill).not.toHaveBeenCalled();
        marker.draw(ctx, { scaleX: 1, scaleY: 1 } as any, createSkeleton(worksheet, { markers: { tr: { size: 2, color: '#f00' } } }), range);
        expect(ctx.fill).toHaveBeenCalledOnce();
        expect(ctx.moveTo).toHaveBeenCalledWith(10, 0);
    });
});

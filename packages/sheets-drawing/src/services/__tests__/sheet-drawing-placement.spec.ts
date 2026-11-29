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

import { DrawingTypeEnum, Tools } from '@univerjs/core';
import {
    SetColHiddenCommand,
    SetRowHiddenCommand,
    SetSpecificColsVisibleCommand,
    SetSpecificRowsVisibleCommand,
    SetWorksheetRowHeightMutation,
    SheetSkeletonService,
} from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ISheetDrawingPlacement } from '../sheet-drawing-placement';
import type { ISheetDrawing } from '../sheet-drawing.service';
import { createSheetsDrawingTestBed } from '../../__tests__/create-sheets-drawing-test-bed';
import { transformToAxisAlignPosition, transformToDrawingPosition } from '../../basics/transform-position';
import {
    applySheetDrawingPlacement,
    getSheetDrawingTransformWithOrientation,
    isCellAnchoredSheetDrawing,
    normalizeSheetDrawingPlacement,
    refreshSheetDrawingPlacement,
    transformDrawingsToChartSheet,
    tryRefreshSheetDrawingPlacement,
    validateSheetDrawingPlacement,
} from '../sheet-drawing-placement';
import { SheetDrawingAnchorType } from '../sheet-drawing.service';

describe('sheet drawing placement extents', () => {
    let bed: ReturnType<typeof createSheetsDrawingTestBed>;
    beforeEach(() => {
        bed = createSheetsDrawingTestBed();
    });
    afterEach(() => bed.univer.dispose());

    it('keeps an explicit two-cell extent beyond the last row and column after refresh', () => {
        const skeleton = bed.get(SheetSkeletonService).ensureSkeleton('test', 'sheet1')!;
        const { worksheet } = skeleton;
        const cell = skeleton.getNoMergeCellWithCoordByIndex(worksheet.getRowCount() - 1, worksheet.getColumnCount() - 1);
        const bounds = { left: cell.startX, top: cell.startY, width: cell.endX - cell.startX + 54, height: cell.endY - cell.startY + 42 };
        const anchors = transformToDrawingPosition(bounds, skeleton);
        const drawing = applySheetDrawingPlacement({
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'beyond-sheet',
            drawingType: DrawingTypeEnum.DRAWING_SHAPE,
            sheetTransform: anchors,
            axisAlignSheetTransform: anchors,
        }, { kind: SheetDrawingAnchorType.Both, bounds }, skeleton);
        expect(drawing.transform).toMatchObject(bounds);
        expect(refreshSheetDrawingPlacement(drawing, skeleton).transform).toMatchObject(bounds);
    });

    it.each([undefined, 0])('hydrates imported rotation over pixel angle %s and clamps oversized offsets without rewriting them', (angle) => {
        const skeleton = bed.get(SheetSkeletonService).ensureSkeleton('test', 'sheet1')!;
        const from = { row: 3, column: 1, rowOffset: 144, columnOffset: 0 };
        const to = { row: 8, column: 3, rowOffset: 0, columnOffset: 0 };
        const drawing = {
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'imported',
            drawingType: DrawingTypeEnum.DRAWING_SHAPE,
            anchorType: SheetDrawingAnchorType.Both,
            sheetTransform: { from, to, angle: 90, flipX: true },
            axisAlignSheetTransform: { from, to, angle: 90, flipX: true },
            transform: { left: 0, top: 0, width: 0, height: 0, ...(angle === undefined ? {} : { angle }) },
        } as ISheetDrawing;
        const before = Tools.deepClone(drawing);
        const result = refreshSheetDrawingPlacement(drawing, skeleton);
        const anchorCell = skeleton.getNoMergeCellWithCoordByIndex(3, 1);
        const expectedAxisTop = anchorCell.endY;
        expect(result.transform).toMatchObject({ angle: 90, flipX: true });
        expect(result.transform!.top! + result.transform!.height! / 2 - result.transform!.width! / 2).toBeCloseTo(expectedAxisTop);
        expect(result.axisAlignSheetTransform).toEqual({ from, to });
        expect(drawing).toEqual(before);
    });

    it.each([0, 44.999, 45, 90, 134.999, 135, 180, 224.999, 225, 270, 314.999, 315, 360, -90])('resizes the Excel anchor box for rotation %s', (angle) => {
        const skeleton = bed.get(SheetSkeletonService).ensureSkeleton('test', 'sheet1')!;
        const transform = { left: 200, top: 200, width: 160, height: 40, angle };
        const drawing = {
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'rotated',
            drawingType: DrawingTypeEnum.DRAWING_SHAPE,
            anchorType: SheetDrawingAnchorType.Both,
            transform,
            sheetTransform: transformToDrawingPosition(transform, skeleton),
            axisAlignSheetTransform: transformToAxisAlignPosition(transform, skeleton),
        } as ISheetDrawing;
        const row = drawing.axisAlignSheetTransform.from.row;
        const sheet = bed.workbook.getSheetBySheetId('sheet1')!;
        const originalHeight = sheet.getRowHeight(row);
        expect(bed.commandService.syncExecuteCommand(SetWorksheetRowHeightMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            rowHeight: originalHeight + 40,
            ranges: [{ startRow: row, endRow: row, startColumn: 0, endColumn: 19 }],
        })).toBe(true);
        skeleton.makeDirty(true);
        skeleton.calculate();
        const result = refreshSheetDrawingPlacement(drawing, skeleton);
        const normalizedAngle = ((angle % 360) + 360) % 360;
        const swapped = (normalizedAngle >= 45 && normalizedAngle < 135) || (normalizedAngle >= 225 && normalizedAngle < 315);
        expect(result.transform).toMatchObject(swapped
            ? { left: 180, top: 220, width: 200, height: 40, angle }
            : { left: 200, top: 200, width: 160, height: 80, angle });
        expect(result.axisAlignSheetTransform).toEqual(drawing.axisAlignSheetTransform);
        expect(refreshSheetDrawingPlacement(result, skeleton)).toEqual(result);
    });

    it.each([SheetDrawingAnchorType.Position, SheetDrawingAnchorType.Both].flatMap((anchorType) =>
        [30, 90].map((angle) => ({ anchorType, angle }))))('projects the raw XLSX marker box for anchor $anchorType at $angle°', ({ anchorType, angle }) => {
        const skeleton = bed.get(SheetSkeletonService).ensureSkeleton('test', 'sheet1')!;
        const bounds = { left: 200, top: 200, width: 160, height: 40, angle, flipX: true };
        const sheetTransform = transformToAxisAlignPosition(bounds, skeleton);
        const drawing = {
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'xlsx-image',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            anchorType,
            axisAlignSheetTransform: sheetTransform,
            transform: { left: 0, top: 0, width: 0, height: 0, angle, flipX: true },
        } as ISheetDrawing;
        const result = refreshSheetDrawingPlacement(drawing, skeleton);
        expect(result.anchorType).toBe(anchorType);
        expect(result.transform).toMatchObject(bounds);
        expect(result.axisAlignSheetTransform).toEqual(sheetTransform);
        expect(refreshSheetDrawingPlacement(result, skeleton).transform).toMatchObject(bounds);
        expect(drawing.transform).toEqual({ left: 0, top: 0, width: 0, height: 0, angle, flipX: true });
    });

    it('uses stored orientation for an absolute image and fills missing orientation from XLSX', () => {
        const drawing = {
            anchorType: SheetDrawingAnchorType.None,
            transform: { left: 12, top: 40, width: 160, height: 50 },
            sheetTransform: { angle: 90, flipX: true },
        } as ISheetDrawing;
        expect(getSheetDrawingTransformWithOrientation(drawing)).toEqual({ ...drawing.transform, angle: 90, flipX: true });
        const authored = { ...drawing, transform: { ...drawing.transform, angle: 0, flipX: false } };
        expect(getSheetDrawingTransformWithOrientation(authored)).toEqual(authored.transform);
    });

    it.each([undefined, null, { row: -2, column: -2, rowOffset: 0, columnOffset: 0 }])('rebuilds a one-cell derived endpoint %j from its anchor and fixed extent', (to) => {
        const skeleton = bed.get(SheetSkeletonService).ensureSkeleton('test', 'sheet1')!;
        const from = { row: 3, column: 2, rowOffset: 144, columnOffset: 0 };
        const drawing = {
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'legacy-one-cell',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            anchorType: SheetDrawingAnchorType.Position,
            sheetTransform: { from, to },
            transform: { left: 0, top: 0, width: 160, height: 40 },
        } as ISheetDrawing;
        const result = refreshSheetDrawingPlacement(drawing, skeleton);
        expect(result.transform).toMatchObject({ left: 222, top: 116, width: 160, height: 40 });
        expect(result.axisAlignSheetTransform.from).toEqual(from);
        expect(result.axisAlignSheetTransform.to).toEqual({ row: 5, column: 3, rowOffset: 16, columnOffset: 72 });
        expect(drawing.sheetTransform!.to).toEqual(to);
    });

    it.each([
        ['missing markers', { sheetTransform: undefined }],
        ['null markers', { sheetTransform: null }],
        ['missing from', { sheetTransform: { to: { row: 2, column: 2, rowOffset: 0, columnOffset: 0 } } }],
        ['null two-cell endpoint', { anchorType: SheetDrawingAnchorType.Both, sheetTransform: { from: { row: 1, column: 1, rowOffset: 0, columnOffset: 0 }, to: null } }],
        ['invalid cell', { sheetTransform: {
            from: { row: NaN, column: 1, rowOffset: 0, columnOffset: 0 },
            to: { row: 2, column: 2, rowOffset: 0, columnOffset: 0 },
        } }],
        ['negative extent', { transform: { left: 10, top: 20, width: 20, height: -4243 } }],
        ['non-finite extent', { transform: { left: 10, top: 20, width: NaN, height: 20 } }],
    ])('returns a diagnostic for %s without rewriting the drawing', (_name, patch) => {
        const skeleton = bed.get(SheetSkeletonService).ensureSkeleton('test', 'sheet1')!;
        const drawing = {
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'invalid-image',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            anchorType: SheetDrawingAnchorType.Position,
            sheetTransform: {
                from: { row: 1, column: 1, rowOffset: 0, columnOffset: 0 },
                to: { row: 2, column: 2, rowOffset: 0, columnOffset: 0 },
            },
            transform: { left: 10, top: 20, width: 20, height: 20 },
            ...patch,
        } as ISheetDrawing;
        const before = Tools.deepClone(drawing);
        const result = tryRefreshSheetDrawingPlacement(drawing, skeleton);
        expect(result).toMatchObject({ ok: false, reason: expect.any(String) });
        expect(drawing).toEqual(before);
        // The existing strict API must still reject the same invalid placement.
        if (!result.ok) {
            expect(() => refreshSheetDrawingPlacement(drawing, skeleton)).toThrow(result.reason);
        }
    });

    it('reports a negative calculated two-cell extent as a result', () => {
        const skeleton = bed.get(SheetSkeletonService).ensureSkeleton('test', 'sheet1')!;
        const drawing = {
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'inverted-image',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            anchorType: SheetDrawingAnchorType.Both,
            sheetTransform: {
                from: { row: 4, column: 4, rowOffset: 0, columnOffset: 0 },
                to: { row: 1, column: 1, rowOffset: 0, columnOffset: 0 },
            },
        } as ISheetDrawing;
        const before = Tools.deepClone(drawing);
        expect(tryRefreshSheetDrawingPlacement(drawing, skeleton)).toMatchObject({
            ok: false,
            details: { width: expect.any(Number), height: expect.any(Number) },
        });
        expect(drawing).toEqual(before);
    });

    it.each([
        [0, 81.9],
        [81.9, 0],
    ])('preserves a line bounding box of %s by %s in every anchor mode', (width, height) => {
        const skeleton = bed.get(SheetSkeletonService).ensureSkeleton('test', 'sheet1')!;
        const from = { row: 2, column: 2, rowOffset: 0, columnOffset: 0 };
        const cell = skeleton.getNoMergeCellWithCoordByIndex(from.row, from.column);
        const to = skeleton.getCellIndexAndOffsetByPosition(cell.startX + width, cell.startY + height, 1, 1, { x: 0, y: 0 });
        const drawing: ISheetDrawing = {
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'line',
            drawingType: DrawingTypeEnum.DRAWING_SHAPE,
            sheetTransform: { from, to },
            axisAlignSheetTransform: { from, to },
            transform: { left: 200, top: 100, width, height },
        };
        const placements: ISheetDrawingPlacement[] = [
            { kind: SheetDrawingAnchorType.None, left: 200, top: 100, width, height },
            { kind: SheetDrawingAnchorType.Position, from, width, height },
            { kind: SheetDrawingAnchorType.Both, from, to },
        ];
        for (const placement of placements) {
            const result = applySheetDrawingPlacement(drawing, placement, skeleton);
            expect(result.transform).toMatchObject({ width, height });
            expect(result.anchorType).toBe(placement.kind);
            for (const drawingType of [DrawingTypeEnum.DRAWING_IMAGE, DrawingTypeEnum.DRAWING_DOM]) {
                expect(() => applySheetDrawingPlacement({ ...drawing, drawingType }, placement, skeleton))
                    .toThrow('SHEET_DRAWING_PLACEMENT_EXTENT_INVALID');
            }
        }
    });

    it.each([true, false])('restores a fully collapsed two-cell drawing after hiding rows=%s', async (rows) => {
        const skeleton = bed.get(SheetSkeletonService).ensureSkeleton('test', 'sheet1')!;
        const sheetTransform = {
            from: { row: 1, column: 1, rowOffset: 6, columnOffset: 12 },
            to: { row: 4, column: 4, rowOffset: 8, columnOffset: 16 },
        };
        const drawing = applySheetDrawingPlacement({
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'image',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            sheetTransform,
            axisAlignSheetTransform: sheetTransform,
        } as ISheetDrawing, { kind: SheetDrawingAnchorType.Both, ...sheetTransform }, skeleton);
        const params = {
            unitId: 'test',
            subUnitId: 'sheet1',
            ranges: [{
                startRow: rows ? 1 : 0,
                endRow: rows ? 4 : 19,
                startColumn: rows ? 0 : 1,
                endColumn: rows ? 19 : 4,
            }],
        };
        expect(await bed.commandService.executeCommand(rows ? SetRowHiddenCommand.id : SetColHiddenCommand.id, params))
            .toBe(true);
        skeleton.makeDirty(true);
        skeleton.calculate();
        const hidden = refreshSheetDrawingPlacement(drawing, skeleton);
        expect(hidden.axisAlignSheetTransform).toEqual(drawing.axisAlignSheetTransform);
        expect(hidden.transform?.[rows ? 'height' : 'width']).toBe(0);
        expect(refreshSheetDrawingPlacement(hidden, skeleton)).toEqual(hidden);
        expect(await bed.commandService.executeCommand(
            rows ? SetSpecificRowsVisibleCommand.id : SetSpecificColsVisibleCommand.id,
            params
        )).toBe(true);
        skeleton.makeDirty(true);
        skeleton.calculate();
        expect(refreshSheetDrawingPlacement(hidden, skeleton)).toEqual(drawing);
    });

    it.each([
        [150, 4800, 0.5],
        [300, 100, 2],
    ])('keeps model placements stable with scroll=(%s,%s) and scale=%s', (scrollX, scrollY, scale) => {
        const skeleton = bed.get(SheetSkeletonService).ensureSkeleton('test', 'sheet1')!;
        const bounds = { left: 300, top: 85, width: 180.3, height: 46 };
        const marker = { row: 0, column: 0, rowOffset: 0, columnOffset: 0 };
        const drawing: ISheetDrawing = {
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'scrolled-image',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            transform: { ...bounds, angle: 90 },
            sheetTransform: { from: marker, to: marker },
            axisAlignSheetTransform: { from: marker, to: marker },
        };
        for (const kind of [SheetDrawingAnchorType.Position, SheetDrawingAnchorType.Both]) {
            skeleton.setScroll(0, 0);
            skeleton.setScale(1);
            const expected = applySheetDrawingPlacement(drawing, { kind, bounds }, skeleton);
            skeleton.setScroll(scrollX, scrollY);
            skeleton.setScale(scale);
            const actual = applySheetDrawingPlacement(drawing, { kind, bounds }, skeleton);
            expect(actual).toEqual(expected);
            expect(refreshSheetDrawingPlacement(actual, skeleton)).toEqual(expected);
            expect(normalizeSheetDrawingPlacement({ kind, bounds }, skeleton))
                .toEqual(normalizeSheetDrawingPlacement({ kind, bounds }, bed.get(SheetSkeletonService).ensureSkeleton('test', 'sheet2')!));
        }
    });

    it.each([[0, 0], [-1, 20], [20, -1], [NaN, 20], [20, Infinity]])(
        'rejects an invalid extent of %s by %s',
        (width, height) => {
            expect(() => normalizeSheetDrawingPlacement({
                kind: SheetDrawingAnchorType.None,
                left: 0,
                top: 0,
                width,
                height,
            })).toThrow('SHEET_DRAWING_PLACEMENT_EXTENT_INVALID');
        }
    );

    it('identifies cell-anchored drawings and leaves grouped children untouched during validation and refresh', () => {
        const skeleton = bed.get(SheetSkeletonService).ensureSkeleton('test', 'sheet1')!;
        expect(isCellAnchoredSheetDrawing(null)).toBe(false);
        expect(isCellAnchoredSheetDrawing(undefined)).toBe(false);
        expect(isCellAnchoredSheetDrawing({ anchorType: undefined })).toBe(true);
        expect(isCellAnchoredSheetDrawing({ anchorType: SheetDrawingAnchorType.Position })).toBe(true);
        expect(isCellAnchoredSheetDrawing({ anchorType: SheetDrawingAnchorType.Both })).toBe(true);
        expect(isCellAnchoredSheetDrawing({ anchorType: SheetDrawingAnchorType.None })).toBe(false);
        expect(isCellAnchoredSheetDrawing({ anchorType: SheetDrawingAnchorType.Both, groupId: '' })).toBe(true);
        expect(isCellAnchoredSheetDrawing({ anchorType: SheetDrawingAnchorType.Both, groupId: 'group-1' })).toBe(false);
        expect(isCellAnchoredSheetDrawing({ anchorType: SheetDrawingAnchorType.Position, groupId: 'group-1' })).toBe(false);

        const groupedChild: ISheetDrawing = {
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'child-1',
            drawingType: DrawingTypeEnum.DRAWING_SHAPE,
            groupId: 'group-1',
            anchorType: SheetDrawingAnchorType.Both,
            transform: { left: 734, top: 200, width: 413.333, height: 44, angle: 90 },
            axisAlignSheetTransform: {
                from: { row: 0, column: 0, rowOffset: 197.689, columnOffset: 562.737 },
                to: { row: 0, column: 0, rowOffset: 218.222, columnOffset: 946.07 },
            },
        };
        expect(validateSheetDrawingPlacement(groupedChild)).toBeUndefined();
        expect(tryRefreshSheetDrawingPlacement(groupedChild, skeleton)).toEqual({ ok: true, drawing: groupedChild });
        expect(refreshSheetDrawingPlacement(groupedChild, skeleton)).toBe(groupedChild);
    });
});

describe('Drawing transfer to Chart Sheet model coordinates', () => {
    const image = (id: string, left: number, top: number, width: number, height: number): ISheetDrawing => ({
        unitId: 'source',
        subUnitId: 'grid',
        drawingId: id,
        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
        transform: { left, top, width, height },
        sheetTransform: { from: { row: 1, column: 1, rowOffset: 0, columnOffset: 0 }, to: { row: 2, column: 2, rowOffset: 0, columnOffset: 0 } },
    } as ISheetDrawing);

    it.each([false, true])('fits a batch proportionally at the page start with RTL=%s without mutating its source', (rtl) => {
        const drawings = [image('first', 2000, 500, 200, 100), image('second', 2300, 550, 100, 50)];
        const before = Tools.deepClone(drawings);
        const copies = transformDrawingsToChartSheet(drawings, { left: 20, top: 30, width: 200, height: 150 }, rtl)!;
        expect(copies[0].transform).toMatchObject({ left: 20, top: 30, width: 100, height: 50 });
        expect(copies[1].transform).toMatchObject({ left: 170, top: 55, width: 50, height: 25 });
        expect(copies.every((drawing) => drawing.anchorType === SheetDrawingAnchorType.None)).toBe(true);
        expect(drawings).toEqual(before);
        expect(copies.map((drawing) => [drawing.unitId, drawing.subUnitId, drawing.drawingId])).toEqual(
            drawings.map((drawing) => [drawing.unitId, drawing.subUnitId, drawing.drawingId])
        );
    });

    it.each([false, true])('keeps small drawings at their size and uses the logical page corner with RTL=%s', (rtl) => {
        const copy = transformDrawingsToChartSheet([image('small', 400, 300, 40, 20)], { left: 20, top: 30, width: 200, height: 150 }, rtl)![0];
        expect(copy.transform).toMatchObject({ left: rtl ? 180 : 20, top: 30, width: 40, height: 20 });
    });

    it('fits rotated drawings without changing rotation or mirroring their content for RTL', () => {
        const drawing = image('rotated', 200, 100, 80, 40);
        drawing.transform = { ...drawing.transform, angle: 90, flipX: true };
        const copy = transformDrawingsToChartSheet([drawing], { left: 0, top: 0, width: 40, height: 40 }, true)![0];
        expect(copy.transform).toMatchObject({ width: 40, height: 20, angle: 90, flipX: true });
        expect(copy.transform!.left!).toBeCloseTo(10);
        expect(copy.transform!.top!).toBeCloseTo(10);
        // A content flip must keep the rotated frame inside the chart page.
        expect(copy.transform!.top! + copy.transform!.height! / 2 - copy.transform!.width! / 2).toBeCloseTo(0);
    });

    it('retains zero-width Shape lines and rejects malformed image geometry before creating a copy', () => {
        const line = { ...image('line', 300, 200, 0, 100), drawingType: DrawingTypeEnum.DRAWING_SHAPE };
        expect(transformDrawingsToChartSheet([line], { left: 0, top: 0, width: 200, height: 200 }, true)![0].transform)
            .toMatchObject({ left: 200, top: 0, width: 0, height: 100 });
        expect(transformDrawingsToChartSheet([image('invalid', 0, 0, -1, 10)], { left: 0, top: 0, width: 200, height: 200 }, false)).toBeNull();
    });
});

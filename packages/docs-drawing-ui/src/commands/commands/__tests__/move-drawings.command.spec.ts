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

import type { DocumentDataModel } from '@univerjs/core';
import {
    AlignTypeH,
    awaitTime,
    Direction,
    DrawingTypeEnum,
    IUniverInstanceService,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    UniverInstanceType,
} from '@univerjs/core';
import { DocSkeletonManagerService } from '@univerjs/docs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MoveDocDrawingsCommand } from '../move-drawings.command';
import { createDrawingDocData, createMultiDrawingDocData, setupDrawingTestBed } from './drawing-test-bed';

describe('move-drawings.command', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('skips locked and vector-text drawings during keyboard moves and moves the remaining selection', async () => {
        const data = createMultiDrawingDocData();
        data.drawings!['drawing-a'].allowTransform = false;
        data.drawings!['drawing-b'].drawingType = DrawingTypeEnum.DRAWING_VECTOR_TEXT;
        data.drawings!['drawing-c'].docTransform.positionH = { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 40 };
        data.drawings!['drawing-c'].docTransform.positionV = { relativeFrom: ObjectRelativeFromV.MARGIN, posOffset: 50 };
        const testBed = setupDrawingTestBed(data);
        vi.spyOn(testBed.get(DocSkeletonManagerService), 'getSkeleton').mockReturnValue({
            getSkeletonData: () => null,
        } as never);
        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;
        const snapshotBefore = structuredClone(doc.getSnapshot());

        // MoveDocDrawingsCommand returns false when only locked/vector-text drawings are focused.
        testBed.docDrawingService.focusDrawing([
            { unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'drawing-a' },
            { unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'drawing-b' },
        ]);
        expect(await testBed.commandService.executeCommand(MoveDocDrawingsCommand.id, {
            direction: Direction.RIGHT,
        })).toBe(false);
        expect(doc.getSnapshot().drawings!['drawing-a']).toEqual(snapshotBefore.drawings!['drawing-a']);
        expect(doc.getSnapshot().drawings!['drawing-b']).toEqual(snapshotBefore.drawings!['drawing-b']);

        // Mixed selection [locked, normal]: skips locked drawing and moves only the normal drawing.
        testBed.docDrawingService.focusDrawing([
            { unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'drawing-a' },
            { unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'drawing-c' },
        ]);
        expect(await testBed.commandService.executeCommand(MoveDocDrawingsCommand.id, {
            direction: Direction.RIGHT,
        })).toBe(true);
        expect(doc.getSnapshot().drawings!['drawing-a']).toEqual(snapshotBefore.drawings!['drawing-a']);
        expect(doc.getSnapshot().drawings!['drawing-c'].docTransform.positionH.posOffset).toBe(42);

        testBed.univer.dispose();
    });

    it.each([false, true])('moves a focused floating drawing by updating the persisted doc transform (OLE: %s)', async (ole) => {
        const data = createDrawingDocData();
        if (ole) {
            Object.assign(data.drawings!['shape-1'], { drawingType: DrawingTypeEnum.DRAWING_OLE, oleAttachmentId: 'retained-attachment' });
        }
        const testBed = setupDrawingTestBed(data);
        vi.spyOn(testBed.get(DocSkeletonManagerService), 'getSkeleton').mockReturnValue({
            getSkeletonData: () => null,
        } as never);

        testBed.docDrawingService.focusDrawing([{ unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'shape-1' }]);

        expect(await testBed.commandService.executeCommand(MoveDocDrawingsCommand.id, {
            direction: Direction.RIGHT,
        })).toBe(true);
        await awaitTime(0);

        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;

        expect(doc.getSnapshot().drawings?.['shape-1'].docTransform.positionH).toEqual({ posOffset: 3 });
        expect(testBed.refreshControls).toHaveBeenCalled();

        testBed.univer.dispose();
    });

    it('converts aligned drawing positions to offsets before an arrow-key move', async () => {
        const data = createDrawingDocData();
        data.drawings!['shape-1'].docTransform.size = { width: 100, height: 40 };
        data.drawings!['shape-1'].docTransform.positionH = {
            relativeFrom: ObjectRelativeFromH.PAGE,
            align: AlignTypeH.CENTER,
        };
        data.drawings!['shape-1'].docTransform.positionV = {
            relativeFrom: ObjectRelativeFromV.PAGE,
            posOffset: 20,
        };
        const testBed = setupDrawingTestBed(data);
        vi.spyOn(testBed.get(DocSkeletonManagerService), 'getSkeleton').mockReturnValue({
            getSkeletonData: () => ({
                pages: [{
                    footerId: '',
                    headerId: '',
                    marginBottom: 72,
                    marginLeft: 90,
                    marginTop: 72,
                    pageHeight: 840,
                    pageWidth: 594,
                    skeDrawings: new Map([['shape-1', {
                        aLeft: 157,
                        aTop: -52,
                        width: 100,
                        height: 40,
                        blockAnchorTop: 0,
                        columnLeft: 0,
                        lineTop: 0,
                        drawingOrigin: data.drawings!['shape-1'],
                    }]]),
                    skeTables: new Map(),
                }],
                skeFooters: new Map(),
                skeHeaders: new Map(),
            }),
        } as never);
        testBed.docDrawingService.focusDrawing([{ unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'shape-1' }]);

        expect(await testBed.commandService.executeCommand(MoveDocDrawingsCommand.id, {
            direction: Direction.RIGHT,
        })).toBe(true);

        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;
        expect(doc.getSnapshot().drawings?.['shape-1'].docTransform.positionH).toEqual({
            relativeFrom: ObjectRelativeFromH.PAGE,
            posOffset: 249,
        });

        testBed.univer.dispose();
    });

    it('accumulates consecutive arrow-key moves from committed model offsets without stale-skeleton drift', async () => {
        const data = createDrawingDocData();
        data.drawings!['shape-1'].layoutType = PositionedObjectLayoutType.WRAP_NONE;
        data.drawings!['shape-1'].docTransform = {
            size: { width: 120, height: 60 },
            angle: 0,
            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 150 },
            positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 264 },
        };
        const testBed = setupDrawingTestBed(data);
        // Simulate a stale skeleton (as in WRAP_NONE dual-PAGE fast path or pending Worker relayout)
        // whose content-normalized aLeft=100 (150 - marginLeft 50) does not update between keypresses.
        vi.spyOn(testBed.get(DocSkeletonManagerService), 'getSkeleton').mockReturnValue({
            getSkeletonData: () => ({
                pages: [{
                    footerId: '',
                    headerId: '',
                    marginBottom: 64,
                    marginLeft: 50,
                    marginTop: 64,
                    pageHeight: 960,
                    pageWidth: 720,
                    skeDrawings: new Map([['shape-1', {
                        aLeft: 100,
                        aTop: 200,
                        width: 120,
                        height: 60,
                        blockAnchorTop: 0,
                        columnLeft: 0,
                        lineTop: 0,
                        drawingOrigin: data.drawings!['shape-1'],
                    }]]),
                    skeTables: new Map(),
                }],
                skeFooters: new Map(),
                skeHeaders: new Map(),
            }),
        } as never);
        testBed.docDrawingService.focusDrawing([{ unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'shape-1' }]);

        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;

        expect(await testBed.commandService.executeCommand(MoveDocDrawingsCommand.id, { direction: Direction.RIGHT })).toBe(true);
        expect(doc.getSnapshot().drawings?.['shape-1'].docTransform.positionH).toEqual({ relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 152 });
        expect(doc.getSnapshot().drawings?.['shape-1'].docTransform.positionV).toEqual({ relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 264 });

        expect(await testBed.commandService.executeCommand(MoveDocDrawingsCommand.id, { direction: Direction.RIGHT })).toBe(true);
        expect(doc.getSnapshot().drawings?.['shape-1'].docTransform.positionH).toEqual({ relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 154 });

        expect(await testBed.commandService.executeCommand(MoveDocDrawingsCommand.id, { direction: Direction.DOWN })).toBe(true);
        expect(doc.getSnapshot().drawings?.['shape-1'].docTransform.positionV).toEqual({ relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 266 });

        expect(await testBed.commandService.executeCommand(MoveDocDrawingsCommand.id, { direction: Direction.DOWN })).toBe(true);
        expect(doc.getSnapshot().drawings?.['shape-1'].docTransform.positionV).toEqual({ relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 268 });
        expect(doc.getSnapshot().drawings?.['shape-1'].docTransform.positionH).toEqual({ relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 154 });

        testBed.univer.dispose();
    });

    it('rejects arrow-key moves when an omitted offset has no materialized skeleton reference', async () => {
        const data = createDrawingDocData();
        data.drawings!['shape-1'].docTransform.positionH = {
            relativeFrom: ObjectRelativeFromH.MARGIN,
        };
        const testBed = setupDrawingTestBed(data);
        vi.spyOn(testBed.get(DocSkeletonManagerService), 'getSkeleton').mockReturnValue({
            getSkeletonData: () => null,
        } as never);
        testBed.docDrawingService.focusDrawing([{ unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'shape-1' }]);

        expect(await testBed.commandService.executeCommand(MoveDocDrawingsCommand.id, {
            direction: Direction.RIGHT,
        })).toBe(false);

        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;
        expect(doc.getSnapshot().drawings?.['shape-1'].docTransform.positionH).toEqual({
            relativeFrom: ObjectRelativeFromH.MARGIN,
        });

        testBed.univer.dispose();
    });

    it('does not move a drawing that only exists on a layout preview page', async () => {
        const data = createDrawingDocData();
        const originalTransform = structuredClone(data.drawings!['shape-1'].docTransform);
        const testBed = setupDrawingTestBed(data);
        vi.spyOn(testBed.get(DocSkeletonManagerService), 'getSkeleton').mockReturnValue({
            getSkeletonData: () => ({
                pages: [{
                    footerId: '',
                    headerId: '',
                    isLayoutPlaceholder: true,
                    marginBottom: 72,
                    marginLeft: 90,
                    marginTop: 72,
                    pageHeight: 840,
                    pageWidth: 594,
                    skeDrawings: new Map([['shape-1', {
                        aLeft: 247,
                        aTop: 10,
                        blockAnchorTop: 0,
                        columnLeft: 90,
                        lineTop: 0,
                        drawingOrigin: data.drawings!['shape-1'],
                    }]]),
                    skeTables: new Map(),
                }],
                skeFooters: new Map(),
                skeHeaders: new Map(),
            }),
        } as never);
        testBed.docDrawingService.focusDrawing([{ unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'shape-1' }]);

        expect(await testBed.commandService.executeCommand(MoveDocDrawingsCommand.id, {
            direction: Direction.RIGHT,
        })).toBe(false);

        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;
        expect(doc.getSnapshot().drawings?.['shape-1'].docTransform).toEqual(originalTransform);

        testBed.univer.dispose();
    });
});

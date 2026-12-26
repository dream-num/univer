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
    awaitTime,
    DrawingTypeEnum,
    IUniverInstanceService,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    UniverInstanceType,
    WrapTextType,
} from '@univerjs/core';
import { DocSkeletonManagerService } from '@univerjs/docs';
import { DocSelectionRenderService } from '@univerjs/docs-ui';
import { IRenderManagerService } from '@univerjs/engine-render';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocRefreshDrawingsService } from '../../../services/doc-refresh-drawings.service';
import {
    IMoveInlineDrawingCommand,
    ITransformNonInlineDrawingCommand,
    UpdateDocDrawingDistanceCommand,
    UpdateDocDrawingWrapTextCommand,
} from '../update-doc-drawing.command';
import {
    createDrawingDocData,
    createInlineMoveDocData,
    createMultiDrawingDocData,
    setupDrawingTestBed,
} from './drawing-test-bed';

describe('update-doc-drawing.command', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('rejects changes to locked and vector-text drawings without switching segments or mutating the document', async () => {
        const data = createMultiDrawingDocData();
        data.drawings!['drawing-a'].allowTransform = false;
        data.drawings!['drawing-b'].drawingType = DrawingTypeEnum.DRAWING_VECTOR_TEXT;
        data.headers = {
            'header-1': {
                headerId: 'header-1',
                body: {
                    dataStream: 'Header\r\n',
                    customBlocks: [],
                    paragraphs: [{ startIndex: 6, paragraphId: 'p-h1' }],
                    sectionBreaks: [{ startIndex: 7, sectionId: 's-h1' }],
                },
            },
        };
        const testBed = setupDrawingTestBed(data);
        vi.spyOn(testBed.get(DocSkeletonManagerService), 'getSkeleton').mockReturnValue({
            getSkeletonData: () => null,
        } as never);
        const selectionRenderService = testBed.get(IRenderManagerService)
            .getRenderUnitById('test-doc')!
            .with(DocSelectionRenderService);
        const setSegmentSpy = vi.spyOn(selectionRenderService, 'setSegment');
        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;
        const snapshotBefore = structuredClone(doc.getSnapshot());

        // ITransformNonInlineDrawingCommand rejects before touching segment or snapshot.
        expect(await testBed.commandService.executeCommand(ITransformNonInlineDrawingCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawing: { drawingId: 'drawing-a' },
            offset: 0,
            segmentId: 'header-1',
            segmentPage: 0,
            docTransform: {
                ...snapshotBefore.drawings!['drawing-a'].docTransform,
                angle: 23,
            },
        })).toBe(false);
        expect(await testBed.commandService.executeCommand(ITransformNonInlineDrawingCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawing: { drawingId: 'drawing-b' },
            offset: 0,
            segmentId: 'header-1',
            segmentPage: 0,
            docTransform: {
                ...snapshotBefore.drawings!['drawing-b'].docTransform,
                angle: 15,
            },
        })).toBe(false);
        expect(setSegmentSpy).not.toHaveBeenCalled();

        // UpdateDocDrawingDistanceCommand, UpdateDocDrawingWrapTextCommand, IMoveInlineDrawingCommand reject locked targets.
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [snapshotBefore.drawings!['drawing-a']],
            dist: { distT: 12, distB: 12, distL: 12, distR: 12 },
        })).toBe(false);
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingWrapTextCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [snapshotBefore.drawings!['drawing-a']],
            wrapText: WrapTextType.LEFT,
        })).toBe(false);
        expect(await testBed.commandService.executeCommand(IMoveInlineDrawingCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawing: { drawingId: 'drawing-a' },
            offset: 1,
            segmentId: '',
            segmentPage: 0,
        })).toBe(false);

        expect(doc.getSnapshot().drawings).toEqual(snapshotBefore.drawings);
        testBed.univer.dispose();
    });

    it('still allows moving an ordinary inline drawing stored inside a footnote segment', async () => {
        const data = createInlineMoveDocData();
        data.notes = {
            'note-1': {
                noteId: 'note-1',
                type: 'footnote',
                body: {
                    dataStream: 'Hi\b!\r\n',
                    customBlocks: [{ startIndex: 2, blockId: 'note-img-1' }],
                    paragraphs: [{ startIndex: 4, paragraphId: 'p-note' }],
                },
                drawings: {
                    'note-img-1': {
                        ...data.drawings!['shape-1'],
                        drawingId: 'note-img-1',
                    },
                },
                drawingsOrder: ['note-img-1'],
            },
        };
        const testBed = setupDrawingTestBed(data);
        const skeletonManager = testBed.injector.get(DocSkeletonManagerService);
        vi.spyOn(skeletonManager, 'getSkeleton').mockReturnValue({} as never);
        const selectionRenderService = testBed.get(IRenderManagerService)
            .getRenderUnitById('test-doc')!
            .with(DocSelectionRenderService);
        selectionRenderService.setSegment('note-1');

        expect(await testBed.commandService.executeCommand(IMoveInlineDrawingCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawing: { drawingId: 'note-img-1' },
            offset: 0,
            segmentId: 'note-1',
            segmentPage: 0,
        })).toBe(true);
        await awaitTime(0);

        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;
        expect(doc.getSelfOrHeaderFooterModel('note-1')?.getBody()?.dataStream).toBe('\bHi!\r\n');
        expect(doc.getSelfOrHeaderFooterModel('note-1')?.getBody()?.customBlocks).toEqual([{ startIndex: 0, blockId: 'note-img-1' }]);

        testBed.univer.dispose();
    });

    it('updates drawing wrap distances through the command pipeline', async () => {
        const testBed = setupDrawingTestBed(createDrawingDocData());

        expect(await testBed.commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{
                drawingId: 'shape-1',
            }],
            dist: {
                distT: 12,
                distB: 16,
                distL: 8,
                distR: 10,
            },
        })).toBe(true);
        await awaitTime(0);

        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;

        expect(doc.getSnapshot().drawings?.['shape-1']).toMatchObject({
            distT: 12,
            distB: 16,
            distL: 8,
            distR: 10,
        });

        testBed.univer.dispose();
    });

    it('updates drawing wrap text through the command pipeline', async () => {
        const testBed = setupDrawingTestBed(createDrawingDocData());

        expect(await testBed.commandService.executeCommand(UpdateDocDrawingWrapTextCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{
                drawingId: 'shape-1',
            }],
            wrapText: WrapTextType.RIGHT,
        })).toBe(true);
        await awaitTime(0);

        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;

        expect(doc.getSnapshot().drawings?.['shape-1'].wrapText).toBe(WrapTextType.RIGHT);

        testBed.univer.dispose();
    });

    it('rejects empty, missing, note, and mixed-invalid batches without partial writes in wrap distance and wrap text commands', async () => {
        const data = createDrawingDocData();
        data.drawings!['shape-1'].distL = 4;
        data.drawings!['shape-1'].wrapText = WrapTextType.BOTH_SIDES;
        data.notes = {
            'note-1': {
                body: {
                    dataStream: '\b\r\n',
                    customBlocks: [{ startIndex: 0, blockId: 'note-img' }],
                },
                drawings: {
                    'note-img': {
                        drawingId: 'note-img',
                        unitId: 'test-doc',
                        subUnitId: 'test-doc',
                        drawingType: 'image',
                        layoutType: PositionedObjectLayoutType.INLINE,
                        distL: 2,
                        wrapText: WrapTextType.BOTH_SIDES,
                        docTransform: { positionH: { posOffset: 0 }, positionV: { posOffset: 0 } },
                    } as never,
                },
                drawingsOrder: ['note-img'],
            } as never,
        };
        const testBed = setupDrawingTestBed(data);
        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;

        // Empty batch
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [],
            dist: { distL: 20 },
        })).toBe(false);
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingWrapTextCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [],
            wrapText: WrapTextType.LEFT,
        })).toBe(false);

        // Missing drawing and mixed batch with valid drawing
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'shape-1' }, { drawingId: 'missing-id' }],
            dist: { distL: 20 },
        })).toBe(false);
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingWrapTextCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'shape-1' }, { drawingId: 'missing-id' }],
            wrapText: WrapTextType.LEFT,
        })).toBe(false);

        // Note drawing alone or mixed with valid body drawing
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'shape-1' }, { drawingId: 'note-img' }],
            dist: { distL: 20 },
        })).toBe(false);
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingWrapTextCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'note-img' }],
            wrapText: WrapTextType.LEFT,
        })).toBe(false);

        // Neither the body drawing nor the note drawing was mutated.
        expect(doc.getSnapshot().drawings?.['shape-1'].distL).toBe(4);
        expect(doc.getSnapshot().drawings?.['shape-1'].wrapText).toBe(WrapTextType.BOTH_SIDES);
        expect(doc.getSnapshot().notes?.['note-1'].drawings?.['note-img'].distL).toBe(2);
        expect(doc.getSnapshot().notes?.['note-1'].drawings?.['note-img'].wrapText).toBe(WrapTextType.BOTH_SIDES);

        // No-op update succeeds cleanly.
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'shape-1' }],
            dist: { distL: 4 },
        })).toBe(true);
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingWrapTextCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'shape-1' }],
            wrapText: WrapTextType.BOTH_SIDES,
        })).toBe(true);

        testBed.univer.dispose();
    });

    it('enforces wrap capability rules across single, mixed, invalid, and duplicate batches', async () => {
        const data = createMultiDrawingDocData();
        data.drawings!['drawing-a'].layoutType = PositionedObjectLayoutType.WRAP_TIGHT;
        data.drawings!['drawing-a'].docTransform.angle = 0;
        data.drawings!['drawing-a'].distL = 4;
        data.drawings!['drawing-a'].distT = 5;
        data.drawings!['drawing-a'].wrapText = WrapTextType.BOTH_SIDES;

        data.drawings!['drawing-b'].layoutType = PositionedObjectLayoutType.WRAP_POLYGON;
        data.drawings!['drawing-b'].distL = 6;
        data.drawings!['drawing-b'].distT = 7;
        data.drawings!['drawing-b'].wrapText = WrapTextType.BOTH_SIDES;

        data.drawings!['drawing-c'].layoutType = PositionedObjectLayoutType.WRAP_THROUGH;
        data.drawings!['drawing-c'].docTransform.angle = 0;
        data.drawings!['drawing-c'].distR = 8;
        data.drawings!['drawing-c'].wrapText = WrapTextType.BOTH_SIDES;

        const testBed = setupDrawingTestBed(data);
        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;

        // Mixed [unrotated TIGHT, POLYGON] rejects wrapText, distL, and distT atomically without modifying either drawing.
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingWrapTextCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'drawing-a' }, { drawingId: 'drawing-b' }],
            wrapText: WrapTextType.LEFT,
        })).toBe(false);
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'drawing-a' }, { drawingId: 'drawing-b' }],
            dist: { distL: 24 },
        })).toBe(false);
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'drawing-a' }],
            dist: { distT: 24 },
        })).toBe(false);
        expect(doc.getSnapshot().drawings!['drawing-a']).toMatchObject({ distL: 4, distT: 5, wrapText: WrapTextType.BOTH_SIDES });
        expect(doc.getSnapshot().drawings!['drawing-b']).toMatchObject({ distL: 6, distT: 7, wrapText: WrapTextType.BOTH_SIDES });

        // Reject unknown keys, negative/non-finite numbers, empty dist, and invalid wrapText enum values.
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'drawing-a' }],
            dist: { distL: -1 },
        })).toBe(false);
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'drawing-a' }],
            dist: { unknown: 10 } as never,
        })).toBe(false);
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'drawing-a' }],
            dist: {},
        })).toBe(false);
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingWrapTextCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'drawing-a' }],
            wrapText: 99 as WrapTextType,
        })).toBe(false);

        // Positive: unrotated TIGHT + THROUGH support distL/distR, wrapText, explicit undefined skipping, and duplicate ID deduplication.
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'drawing-a' }, { drawingId: 'drawing-a' }, { drawingId: 'drawing-c' }],
            dist: { distT: undefined, distL: 16, distR: 18 },
        })).toBe(true);
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingWrapTextCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'drawing-a' }, { drawingId: 'drawing-c' }],
            wrapText: WrapTextType.LEFT,
        })).toBe(true);
        expect(doc.getSnapshot().drawings!['drawing-a']).toMatchObject({ distL: 16, distR: 18, distT: 5, wrapText: WrapTextType.LEFT });
        expect(doc.getSnapshot().drawings!['drawing-c']).toMatchObject({ distL: 16, distR: 18, wrapText: WrapTextType.LEFT });

        // Rotated TIGHT rejects side distance and wrapText.
        doc.getSnapshot().drawings!['drawing-a'].docTransform.angle = 15;
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'drawing-a' }],
            dist: { distL: 30 },
        })).toBe(false);
        expect(await testBed.commandService.executeCommand(UpdateDocDrawingWrapTextCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawings: [{ drawingId: 'drawing-a' }],
            wrapText: WrapTextType.RIGHT,
        })).toBe(false);
        expect(doc.getSnapshot().drawings!['drawing-a']).toMatchObject({ distL: 16, wrapText: WrapTextType.LEFT });

        testBed.univer.dispose();
    });

    it('transforms a non-inline drawing and persists position, size and angle changes', async () => {
        const testBed = setupDrawingTestBed(createDrawingDocData());
        const skeleton = {} as never;
        vi.spyOn(testBed.get(DocSkeletonManagerService), 'getSkeleton').mockReturnValue(skeleton);
        const refreshDrawings = vi.spyOn(testBed.get(DocRefreshDrawingsService), 'refreshDrawings');

        expect(await testBed.commandService.executeCommand(ITransformNonInlineDrawingCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawing: {
                drawingId: 'shape-1',
            },
            offset: 0,
            segmentId: '',
            segmentPage: 0,
            docTransform: {
                positionH: {
                    relativeFrom: ObjectRelativeFromH.PAGE,
                    posOffset: 30,
                },
                positionV: {
                    relativeFrom: ObjectRelativeFromV.PAGE,
                    posOffset: 40,
                },
                size: {
                    width: 120,
                    height: 80,
                },
                angle: 15,
            },
        })).toBe(true);
        await awaitTime(0);

        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;

        expect(doc.getSnapshot().drawings?.['shape-1'].docTransform).toMatchObject({
            positionH: {
                relativeFrom: ObjectRelativeFromH.PAGE,
                posOffset: 30,
            },
            positionV: {
                relativeFrom: ObjectRelativeFromV.PAGE,
                posOffset: 40,
            },
            size: {
                width: 120,
                height: 80,
            },
            angle: 15,
        });
        expect(testBed.refreshControls).toHaveBeenCalled();
        expect(refreshDrawings).toHaveBeenCalledWith(skeleton);

        testBed.univer.dispose();
    });

    it('refreshes inline drawing controls when the inline anchor needs to be recalculated', async () => {
        const testBed = setupDrawingTestBed(createDrawingDocData());
        const skeletonManager = testBed.injector.get(DocSkeletonManagerService);
        vi.spyOn(skeletonManager, 'getSkeleton').mockReturnValue({} as never);

        expect(await testBed.commandService.executeCommand(IMoveInlineDrawingCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawing: {
                drawingId: 'shape-1',
            },
            offset: 0,
            segmentId: '',
            segmentPage: 0,
            needRefreshDrawings: true,
        })).toBe(true);

        expect(testBed.refreshControls).toHaveBeenCalled();

        testBed.univer.dispose();
    });

    it('moves an inline drawing to an earlier text anchor in the same document segment', async () => {
        const testBed = setupDrawingTestBed(createInlineMoveDocData());
        const skeletonManager = testBed.injector.get(DocSkeletonManagerService);
        vi.spyOn(skeletonManager, 'getSkeleton').mockReturnValue({} as never);

        expect(await testBed.commandService.executeCommand(IMoveInlineDrawingCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawing: {
                drawingId: 'shape-1',
            },
            offset: 0,
            segmentId: '',
            segmentPage: 0,
        })).toBe(true);
        await awaitTime(0);

        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;

        expect(doc.getBody()?.dataStream).toBe('\bAB\r\n');
        expect(doc.getBody()?.customBlocks).toEqual([{ startIndex: 0, blockId: 'shape-1' }]);
        expect(testBed.refreshControls).toHaveBeenCalled();

        testBed.univer.dispose();
    });

    it('moves an inline drawing from the document body into a header segment', async () => {
        const testBed = setupDrawingTestBed(createInlineMoveDocData());
        const skeletonManager = testBed.injector.get(DocSkeletonManagerService);
        vi.spyOn(skeletonManager, 'getSkeleton').mockReturnValue({} as never);

        expect(await testBed.commandService.executeCommand(IMoveInlineDrawingCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawing: {
                drawingId: 'shape-1',
            },
            offset: 2,
            segmentId: 'header-1',
            segmentPage: 1,
        })).toBe(true);
        await awaitTime(0);

        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;
        const header = doc.getSelfOrHeaderFooterModel('header-1');

        expect(doc.getBody()?.dataStream).toBe('AB\r\n');
        expect(doc.getBody()?.customBlocks).toEqual([]);
        expect(header?.getBody()?.dataStream).toBe('He\bader\r\n');
        expect(header?.getBody()?.customBlocks).toEqual([{ startIndex: 2, blockId: 'shape-1' }]);
        expect(testBed.refreshControls).toHaveBeenCalled();

        testBed.univer.dispose();
    });
});

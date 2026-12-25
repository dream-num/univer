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
import { awaitTime, DrawingTypeEnum, IUniverInstanceService, UniverInstanceType, WrapTextType } from '@univerjs/core';
import { DocSkeletonManagerService } from '@univerjs/docs';
import { DocSelectionRenderService } from '@univerjs/docs-ui';
import { IRenderManagerService } from '@univerjs/engine-render';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    IMoveInlineDrawingCommand,
    ITransformNonInlineDrawingCommand,
    UpdateDocDrawingDistanceCommand,
    UpdateDocDrawingWrapTextCommand,
} from '../update-doc-drawing.command';
import { createInlineMoveDocData, createMultiDrawingDocData, setupDrawingTestBed } from './drawing-test-bed';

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
});

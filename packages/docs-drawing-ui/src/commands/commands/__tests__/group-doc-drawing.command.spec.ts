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
    DrawingTypeEnum,
    IUniverInstanceService,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    UniverInstanceType,
} from '@univerjs/core';
import { DocSkeletonManagerService } from '@univerjs/docs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GroupDocDrawingCommand } from '../group-doc-drawing.command';
import { UngroupDocDrawingCommand } from '../ungroup-doc-drawing.command';
import { createMultiDrawingDocData, setupDrawingTestBed } from './drawing-test-bed';

describe('group-doc-drawing.command', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each(['drawing-a', 'drawing-b'])('rejects grouping a locked or vector-text drawing (%s) with an editable drawing', async (drawingId) => {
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

        expect(await testBed.commandService.executeCommand(GroupDocDrawingCommand.id, [{
            parent: {
                unitId: 'test-doc',
                subUnitId: 'test-doc',
                drawingId: 'group-1',
                drawingType: DrawingTypeEnum.DRAWING_GROUP,
                transform: { left: 0, top: 0, width: 200, height: 200, angle: 0 },
            },
            children: [
                {
                    unitId: 'test-doc',
                    subUnitId: 'test-doc',
                    drawingId,
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    transform: { left: 0, top: 0, width: 100, height: 100, angle: 0 },
                },
                {
                    unitId: 'test-doc',
                    subUnitId: 'test-doc',
                    drawingId: 'drawing-c',
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    transform: { left: 50, top: 50, width: 100, height: 100, angle: 0 },
                },
            ],
        }])).toBe(false);

        expect(doc.getSnapshot().drawings).toEqual(snapshotBefore.drawings);
        expect(doc.getSnapshot().body).toEqual(snapshotBefore.body);
        testBed.univer.dispose();
    });

    it.each([
        { label: 'locked group', lockGroup: true, lockChild: false, vectorChild: false },
        { label: 'locked child', lockGroup: false, lockChild: true, vectorChild: false },
        { label: 'vector text child', lockGroup: false, lockChild: false, vectorChild: true },
    ])('rejects ungrouping a group with $label', async ({ lockGroup, lockChild, vectorChild }) => {
        const data = createMultiDrawingDocData();
        data.body!.dataStream = '\b\r\n';
        data.body!.customBlocks = [{ startIndex: 0, blockId: 'group-1' }];
        data.body!.paragraphs = [{ startIndex: 1, paragraphId: 'p1' }];
        data.drawings = {
            'group-1': {
                ...data.drawings!['drawing-a'],
                drawingId: 'group-1',
                drawingType: DrawingTypeEnum.DRAWING_GROUP,
                allowTransform: lockGroup ? false : undefined,
                groupBaseBound: { left: 0, top: 0, width: 200, height: 200 },
            },
            'drawing-a': {
                ...data.drawings!['drawing-a'],
                groupId: 'group-1',
                allowTransform: lockChild ? false : undefined,
                drawingType: vectorChild ? DrawingTypeEnum.DRAWING_VECTOR_TEXT : DrawingTypeEnum.DRAWING_IMAGE,
            },
            'drawing-b': {
                ...data.drawings!['drawing-b'],
                groupId: 'group-1',
            },
        };
        data.drawingsOrder = ['group-1', 'drawing-a', 'drawing-b'];

        const testBed = setupDrawingTestBed(data);
        vi.spyOn(testBed.get(DocSkeletonManagerService), 'getSkeleton').mockReturnValue({
            getSkeletonData: () => null,
        } as never);
        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;
        const snapshotBefore = structuredClone(doc.getSnapshot());

        expect(await testBed.commandService.executeCommand(UngroupDocDrawingCommand.id, [{
            parent: {
                unitId: 'test-doc',
                subUnitId: 'test-doc',
                drawingId: 'group-1',
                drawingType: DrawingTypeEnum.DRAWING_GROUP,
                transform: { left: 0, top: 0, width: 200, height: 200, angle: 0 },
            },
            children: [
                {
                    unitId: 'test-doc',
                    subUnitId: 'test-doc',
                    drawingId: 'drawing-a',
                    drawingType: vectorChild ? DrawingTypeEnum.DRAWING_VECTOR_TEXT : DrawingTypeEnum.DRAWING_IMAGE,
                    transform: { left: 0, top: 0, width: 100, height: 100, angle: 0 },
                },
                {
                    unitId: 'test-doc',
                    subUnitId: 'test-doc',
                    drawingId: 'drawing-b',
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    transform: { left: 50, top: 50, width: 100, height: 100, angle: 0 },
                },
            ],
        }])).toBe(false);

        expect(doc.getSnapshot().drawings).toEqual(snapshotBefore.drawings);
        expect(doc.getSnapshot().body).toEqual(snapshotBefore.body);
        testBed.univer.dispose();
    });
});

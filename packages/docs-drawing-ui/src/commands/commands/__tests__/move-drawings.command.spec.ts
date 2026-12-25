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
    Direction,
    DrawingTypeEnum,
    IUniverInstanceService,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    UniverInstanceType,
} from '@univerjs/core';
import { DocSkeletonManagerService } from '@univerjs/docs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MoveDocDrawingsCommand } from '../move-drawings.command';
import { createMultiDrawingDocData, setupDrawingTestBed } from './drawing-test-bed';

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
});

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

import {
    ArrangeTypeEnum,
    DocumentFlavor,
    DrawingTypeEnum,
    ICommandService,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
} from '@univerjs/core';
import { afterEach, describe, expect, it } from 'vitest';
import { createFacadeTestBed } from '../../../facade/__tests__/create-test-bed';
import { SetDocDrawingArrangeCommand } from '../set-drawing-arrange.command';

function createDrawing(drawingId: string, overrides: Record<string, unknown> = {}) {
    return {
        unitId: 'test-doc',
        subUnitId: 'test-doc',
        drawingId,
        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
        layoutType: PositionedObjectLayoutType.WRAP_NONE,
        docTransform: {
            angle: 0,
            size: { width: 100, height: 50 },
            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
            positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
        },
        ...overrides,
    };
}

describe('SetDocDrawingArrangeCommand', () => {
    let testBed: ReturnType<typeof createFacadeTestBed> | undefined;

    afterEach(() => {
        testBed?.univer.dispose();
        testBed = undefined;
    });

    it('rejects reordering when any target drawing is transform locked or vector text, and reorders editable drawings', () => {
        testBed = createFacadeTestBed({
            id: 'test-doc',
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                dataStream: '\b\b\b\b\r\n',
                paragraphs: [{ startIndex: 4, paragraphId: 'paragraph-1' }],
                customBlocks: [
                    { startIndex: 0, blockId: 'free-1' },
                    { startIndex: 1, blockId: 'free-2' },
                    { startIndex: 2, blockId: 'locked-img' },
                    { startIndex: 3, blockId: 'vec-text' },
                ],
            },
            drawingsOrder: ['free-1', 'free-2', 'locked-img', 'vec-text'],
            drawings: {
                'free-1': createDrawing('free-1'),
                'free-2': createDrawing('free-2'),
                'locked-img': createDrawing('locked-img', { allowTransform: false }),
                'vec-text': createDrawing('vec-text', { drawingType: DrawingTypeEnum.DRAWING_VECTOR_TEXT }),
            },
        });
        const commandService = testBed.injector.get(ICommandService);

        expect(commandService.syncExecuteCommand(SetDocDrawingArrangeCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawingIds: ['locked-img'],
            arrangeType: ArrangeTypeEnum.front,
        })).toBe(false);
        expect(commandService.syncExecuteCommand(SetDocDrawingArrangeCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawingIds: ['free-1', 'vec-text'],
            arrangeType: ArrangeTypeEnum.front,
        })).toBe(false);
        expect(testBed.documentDataModel.getSnapshot().drawingsOrder).toEqual([
            'free-1',
            'free-2',
            'locked-img',
            'vec-text',
        ]);

        expect(commandService.syncExecuteCommand(SetDocDrawingArrangeCommand.id, {
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawingIds: ['free-1'],
            arrangeType: ArrangeTypeEnum.front,
        })).toBe(true);
        expect(testBed.documentDataModel.getSnapshot().drawingsOrder).toEqual([
            'free-2',
            'locked-img',
            'vec-text',
            'free-1',
        ]);
    });
});

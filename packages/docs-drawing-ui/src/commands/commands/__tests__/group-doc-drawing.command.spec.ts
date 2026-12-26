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
    RedoCommand,
    UndoCommand,
} from '@univerjs/core';
import { RemoveDocDrawingCommand } from '@univerjs/docs-drawing';
import { describe, expect, it } from 'vitest';
import { GroupDocDrawingCommand } from '../group-doc-drawing.command';
import { UngroupDocDrawingCommand } from '../ungroup-doc-drawing.command';
import { createBaseDocData, setupDrawingTestBed } from './drawing-test-bed';

describe('group-doc-drawing.command', () => {
    it('groups and ungroups native objects with document anchors and symmetric undo/redo', async () => {
        const data = createBaseDocData();
        data.body = {
            dataStream: 'A\bB\bC\r\n',
            customBlocks: [{ startIndex: 1, blockId: 'a' }, { startIndex: 3, blockId: 'b' }],
            paragraphs: [{ startIndex: 5, paragraphId: 'group-paragraph' }],
        };
        const drawings = [10, 80].map((left, index) => ({
            unitId: data.id,
            subUnitId: data.id,
            drawingId: index === 0 ? 'a' : 'b',
            drawingType: DrawingTypeEnum.DRAWING_SHAPE,
            title: `Rich text shape ${index}`,
            layoutType: PositionedObjectLayoutType.WRAP_NONE,
            transform: { left, top: 20, width: 50, height: 40, angle: 0 },
            docTransform: {
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: left },
                positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 20 },
                size: { width: 50, height: 40 },
                angle: 0,
            },
        }));
        data.drawings = Object.fromEntries(drawings.map((drawing) => [drawing.drawingId, { ...drawing, unitId: 'imported-unit', subUnitId: 'imported-unit' }]));
        data.drawings.b.drawingType = DrawingTypeEnum.DRAWING_GROUP;
        data.drawings.b.groupBaseBound = { left: 0, top: 0, width: 50, height: 40 };
        data.drawings.c = { ...data.drawings.a, drawingId: 'c', groupId: 'b' };
        data.drawingsOrder = ['a', 'b', 'c'];
        const testBed = setupDrawingTestBed(data);
        const { commandService, get, univer, drawingManagerService } = testBed;
        const model = get(IUniverInstanceService).getUnit<DocumentDataModel>(data.id)!;
        const before = structuredClone(model.getSnapshot());
        const parent = {
            unitId: data.id,
            subUnitId: data.id,
            drawingId: 'group',
            drawingType: DrawingTypeEnum.DRAWING_GROUP,
            transform: { left: 10, top: 20, width: 120, height: 40, angle: 0 },
        };
        try {
            expect(await commandService.executeCommand(GroupDocDrawingCommand.id, [{ parent, children: drawings }])).toBe(true);
            expect(model.getBody()!.dataStream).toBe('A\bBC\r\n');
            expect(model.getBody()!.customBlocks).toEqual([{ startIndex: 1, blockId: 'group' }]);
            expect(model.getSnapshot().drawings!.b.groupId).toBe('group');
            expect(model.getSnapshot().drawings!.b.docTransform.positionH.posOffset).toBe(70);
            expect(model.getSnapshot().drawings!.b.title).toBe('Rich text shape 1');
            expect(drawingManagerService.getDrawingByParam(drawings[1])!.groupId).toBe('group');
            await awaitTime(350);
            expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
            expect(model.getBody()).toMatchObject(before.body!);
            expect(model.getSnapshot().drawings).toEqual(before.drawings);
            expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
            const grouped = structuredClone(model.getSnapshot());
            expect(await commandService.executeCommand(UngroupDocDrawingCommand.id, [{ parent, children: drawings }])).toBe(true);
            expect(model.getBody()!.customBlocks).toEqual([{ startIndex: 1, blockId: 'a' }, { startIndex: 2, blockId: 'b' }]);
            expect(model.getSnapshot().drawings!.group).toBeUndefined();
            expect(model.getSnapshot().drawings!.b.groupId).toBeUndefined();
            expect(model.getSnapshot().drawings!.b.docTransform.positionH.posOffset).toBe(80);
            expect(drawingManagerService.getDrawingByParam({ unitId: data.id, subUnitId: data.id, drawingId: 'c' })?.groupId).toBe('b');
            await awaitTime(350);
            expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
            expect(model.getBody()).toMatchObject(grouped.body!);
            expect(model.getSnapshot().drawings).toEqual(grouped.drawings);
            expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
            expect(model.getSnapshot().drawings!.b.groupId).toBeUndefined();
            await commandService.executeCommand(UndoCommand.id);
            expect(await commandService.executeCommand(RemoveDocDrawingCommand.id, { unitId: data.id, drawings: [parent] })).toBe(true);
            expect(model.getSnapshot().drawings).toEqual({});
            expect(model.getSnapshot().drawingsOrder).toEqual([]);
            await awaitTime(350);
            expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
            expect(model.getSnapshot().drawings).toEqual(grouped.drawings);
            expect(drawingManagerService.getDrawingByParam(drawings[1])!.unitId).toBe(data.id);
            expect(drawingManagerService.getDrawingByParam({ unitId: data.id, subUnitId: data.id, drawingId: 'c' })?.groupId).toBe('b');
        } finally {
            univer.dispose();
        }
    });
});

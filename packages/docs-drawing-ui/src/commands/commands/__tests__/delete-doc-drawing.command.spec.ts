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

import type { DocumentDataModel, IDocumentData } from '@univerjs/core';
import {
    awaitTime,
    CommandType,
    DrawingTypeEnum,
    IUndoRedoService,
    IUniverInstanceService,
    PositionedObjectLayoutType,
    UniverInstanceType,
} from '@univerjs/core';
import { RichTextEditingMutation } from '@univerjs/docs';
import { IDocDrawingAdapterService } from '@univerjs/docs-drawing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DeleteDocDrawingsCommand } from '../delete-doc-drawing.command';
import { createDrawingDocData, setupDrawingTestBed } from './drawing-test-bed';

function createChartDrawingDocData(): IDocumentData {
    return {
        ...createDrawingDocData(),
        drawings: {
            'shape-1': {
                drawingId: 'shape-1',
                unitId: 'test-doc',
                subUnitId: 'test-doc',
                drawingType: DrawingTypeEnum.DRAWING_CHART,
                chartId: 'chart-1',
                layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                docTransform: {
                    positionH: { posOffset: 1 },
                    positionV: { posOffset: 2 },
                },
            } as never,
        },
    };
}

describe('delete-doc-drawing.command', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each([false, true])('deletes a focused drawing through the command pipeline and removes it from the document and services (OLE: %s)', async (ole) => {
        const data = createDrawingDocData();
        if (ole) {
            Object.assign(data.drawings!['shape-1'], { drawingType: DrawingTypeEnum.DRAWING_OLE, oleAttachmentId: 'retained-attachment' });
        }
        const testBed = setupDrawingTestBed(data);

        testBed.docDrawingService.focusDrawing([{ unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'shape-1' }]);

        expect(await testBed.commandService.executeCommand(DeleteDocDrawingsCommand.id)).toBe(true);
        await awaitTime(0);

        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;

        expect(doc.getBody()?.dataStream).toBe('\r\n');
        expect(doc.getBody()?.customBlocks).toEqual([]);
        expect(doc.getSnapshot().drawings).toEqual({});
        expect(doc.getSnapshot().drawingsOrder).toEqual([]);
        expect(testBed.docDrawingService.getDrawingByParam({ unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'shape-1' })).toBeUndefined();
        expect(testBed.drawingManagerService.getDrawingByParam({ unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'shape-1' })).toBeUndefined();
        expect(testBed.focusSelection).toHaveBeenCalledTimes(2);

        testBed.univer.dispose();
    });

    it('includes drawing adapter resource mutations in the same undo item when deleting a drawing', async () => {
        const testBed = setupDrawingTestBed(createChartDrawingDocData());
        const removeResourceMutation = {
            id: 'test.mutation.remove-doc-chart-resource',
            type: CommandType.MUTATION,
            handler: vi.fn(() => true),
        };
        const restoreResourceMutation = {
            id: 'test.mutation.restore-doc-chart-resource',
            type: CommandType.MUTATION,
            handler: vi.fn(() => true),
        };
        testBed.commandService.registerCommand(removeResourceMutation);
        testBed.commandService.registerCommand(restoreResourceMutation);
        const getRemoveDrawingMutationInfos = vi.fn(() => ({
            redoMutations: [{ id: removeResourceMutation.id, params: { chartId: 'chart-1' } }],
            undoMutations: [{ id: restoreResourceMutation.id, params: { chartId: 'chart-1' } }],
        }));
        testBed.get(IDocDrawingAdapterService).registerAdapter({ getRemoveDrawingMutationInfos });

        testBed.docDrawingService.focusDrawing([{ unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'shape-1' }]);

        expect(await testBed.commandService.executeCommand(DeleteDocDrawingsCommand.id)).toBe(true);
        await awaitTime(0);

        expect(getRemoveDrawingMutationInfos).toHaveBeenCalledWith({
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawing: expect.objectContaining({
                drawingId: 'shape-1',
                drawingType: DrawingTypeEnum.DRAWING_CHART,
                chartId: 'chart-1',
            }),
            removeDrawings: [expect.objectContaining({ drawingId: 'shape-1' })],
        });
        expect(removeResourceMutation.handler).toHaveBeenCalled();

        const undoItem = testBed.get(IUndoRedoService).pitchTopUndoElement();
        expect(undoItem?.redoMutations.map((mutation) => mutation.id)).toEqual([
            removeResourceMutation.id,
            RichTextEditingMutation.id,
        ]);
        expect(undoItem?.undoMutations.map((mutation) => mutation.id)).toEqual([
            restoreResourceMutation.id,
            RichTextEditingMutation.id,
        ]);

        testBed.univer.dispose();
    });

    it('does not delete the document drawing when adapter resource removal fails', async () => {
        const testBed = setupDrawingTestBed(createChartDrawingDocData());
        const removeResourceMutation = {
            id: 'test.mutation.remove-doc-chart-resource',
            type: CommandType.MUTATION,
            handler: vi.fn(() => false),
        };
        testBed.commandService.registerCommand(removeResourceMutation);
        testBed.get(IDocDrawingAdapterService).registerAdapter({
            getRemoveDrawingMutationInfos: () => ({
                redoMutations: [{ id: removeResourceMutation.id, params: { chartId: 'chart-1' } }],
                undoMutations: [{ id: 'test.mutation.restore-doc-chart-resource', params: { chartId: 'chart-1' } }],
            }),
        });

        testBed.docDrawingService.focusDrawing([{ unitId: 'test-doc', subUnitId: 'test-doc', drawingId: 'shape-1' }]);

        expect(await testBed.commandService.executeCommand(DeleteDocDrawingsCommand.id)).toBe(false);

        const doc = testBed.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;
        expect(doc.getSnapshot().drawings?.['shape-1']).toMatchObject({ drawingId: 'shape-1' });
        expect(doc.getBody()?.customBlocks).toEqual([{ startIndex: 0, blockId: 'shape-1' }]);

        testBed.univer.dispose();
    });
});

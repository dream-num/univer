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
import type { IUpdateDocDrawingWrappingStyleParams } from '@univerjs/docs-drawing';
import {
    BooleanNumber,
    DocumentFlavor,
    DrawingTypeEnum,
    ICommandService,
    ImageSourceType,
    IUniverInstanceService,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    UniverInstanceType,
} from '@univerjs/core';
import { DocHistoryAction, RichTextEditingMutation } from '@univerjs/docs';
import { TextWrappingStyle, UpdateDocDrawingWrappingStyleCommand } from '@univerjs/docs-drawing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFacadeTestBed } from '../../../facade/__tests__/create-test-bed';

class MockImage {
    width = 800;
    height = 400;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;

    get src(): string {
        return '';
    }

    set src(_value: string) {
        queueMicrotask(() => this.onload?.());
    }
}

describe('UpdateDocDrawingWrappingStyleCommand', () => {
    let testBed: ReturnType<typeof createFacadeTestBed>;

    beforeEach(() => {
        vi.stubGlobal('Image', MockImage);
        testBed = createFacadeTestBed();
    });

    afterEach(() => {
        testBed.univer.dispose();
        vi.unstubAllGlobals();
    });

    it('updates the requested document without render services or current-unit dependence', async () => {
        const image = await testBed.document.insertImage({
            source: 'data:image/png;base64,image',
            imageSourceType: ImageSourceType.BASE64,
            width: 160,
            height: 90,
            textRange: {
                startOffset: 3,
                endOffset: 3,
                collapsed: true,
                segmentId: '',
            },
        });
        const positionH = { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 80 };
        const positionV = { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 120 };
        const drawing = image!.getImageData()!;
        const otherDocument = testBed.univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            {
                id: 'other-doc',
                documentStyle: {},
                body: { dataStream: '\r\n', paragraphs: [{ startIndex: 0, paragraphId: 'other-paragraph' }], customBlocks: [] },
                drawings: {},
                drawingsOrder: [],
            }
        );
        testBed.injector.get(IUniverInstanceService).focusUnit(otherDocument.getUnitId());

        const commandService = testBed.injector.get(ICommandService);
        const mutationSpy = vi.spyOn(commandService, 'syncExecuteCommand');
        const result = commandService.syncExecuteCommand<IUpdateDocDrawingWrappingStyleParams>(
            UpdateDocDrawingWrappingStyleCommand.id,
            {
                unitId: 'test-doc',
                subUnitId: 'test-doc',
                drawings: [{
                    ...drawing,
                    docTransform: { ...drawing.docTransform, positionH, positionV },
                }],
                wrappingStyle: TextWrappingStyle.BEHIND_TEXT,
            }
        );

        expect(result).toBe(true);
        expect(mutationSpy).toHaveBeenCalledWith(
            RichTextEditingMutation.id,
            expect.objectContaining({ historyAction: DocHistoryAction.UpdateImage })
        );
        expect(testBed.document.getImage(image!.getId())?.getImageData()).toMatchObject({
            layoutType: PositionedObjectLayoutType.WRAP_NONE,
            behindDoc: BooleanNumber.TRUE,
            docTransform: { positionH, positionV },
        });
        expect(otherDocument.getSnapshot().drawings).toEqual({});
    });

    it('rejects wrapping style updates for allowTransform=false and vector-text drawings', () => {
        testBed.univer.dispose();
        testBed = createFacadeTestBed({
            id: 'test-doc',
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                dataStream: '\b\b\r\n',
                paragraphs: [{ startIndex: 2, paragraphId: 'paragraph-1' }],
                customBlocks: [
                    { startIndex: 0, blockId: 'locked-pic' },
                    { startIndex: 1, blockId: 'vector-text' },
                ],
            },
            drawingsOrder: ['locked-pic', 'vector-text'],
            drawings: {
                'locked-pic': {
                    unitId: 'test-doc',
                    subUnitId: 'test-doc',
                    drawingId: 'locked-pic',
                    drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: BooleanNumber.TRUE,
                    allowTransform: false,
                    docTransform: {
                        angle: 0,
                        size: { width: 200, height: 100 },
                        positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.MARGIN, posOffset: 0 },
                    },
                },
                'vector-text': {
                    unitId: 'test-doc',
                    subUnitId: 'test-doc',
                    drawingId: 'vector-text',
                    drawingType: DrawingTypeEnum.DRAWING_VECTOR_TEXT,
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    behindDoc: BooleanNumber.TRUE,
                    docTransform: {
                        angle: 315,
                        size: { width: 300, height: 100 },
                        positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.MARGIN, posOffset: 0 },
                    },
                },
            },
        });

        const commandService = testBed.injector.get(ICommandService);
        const lockedPic = testBed.documentDataModel.getSnapshot().drawings!['locked-pic'];
        const vectorText = testBed.documentDataModel.getSnapshot().drawings!['vector-text'];

        expect(commandService.syncExecuteCommand<IUpdateDocDrawingWrappingStyleParams>(
            UpdateDocDrawingWrappingStyleCommand.id,
            {
                unitId: 'test-doc',
                subUnitId: 'test-doc',
                drawings: [lockedPic as never],
                wrappingStyle: TextWrappingStyle.INLINE,
            }
        )).toBe(false);
        expect(commandService.syncExecuteCommand<IUpdateDocDrawingWrappingStyleParams>(
            UpdateDocDrawingWrappingStyleCommand.id,
            {
                unitId: 'test-doc',
                subUnitId: 'test-doc',
                drawings: [vectorText as never],
                wrappingStyle: TextWrappingStyle.INLINE,
            }
        )).toBe(false);
        expect(testBed.documentDataModel.getSnapshot().drawings!['locked-pic'].layoutType).toBe(PositionedObjectLayoutType.WRAP_NONE);
        expect(testBed.documentDataModel.getSnapshot().drawings!['vector-text'].layoutType).toBe(PositionedObjectLayoutType.WRAP_NONE);
    });
});

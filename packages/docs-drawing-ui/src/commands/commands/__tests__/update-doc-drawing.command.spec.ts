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

// @vitest-environment jsdom

import type { DocumentDataModel, IDocumentBody, IDocumentData } from '@univerjs/core';
import type { ISuccinctDocRangeParam, RenderUnit } from '@univerjs/engine-render';
import {
    awaitTime,
    BooleanNumber,
    CustomRangeType,
    DataStreamTreeTokenType,
    DocumentFlavor,
    DrawingTypeEnum,
    ICommandService,
    IUndoRedoService,
    IUniverInstanceService,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    RedoCommand,
    SectionType,
    Tools,
    UndoCommand,
    Univer,
    UniverInstanceType,
    WrapTextType,
} from '@univerjs/core';
import {
    DocLayoutExecutorService,
    DocSelectionManagerService,
    DocSkeletonManagerService,
    DocStateChangeManagerService,
    DocStateEmitService,
    getDocPageSectionContext,
    InsertTextCommand,
    RichTextEditingMutation,
    SetTextSelectionsOperation,
} from '@univerjs/docs';
import { DocSelectionRenderService } from '@univerjs/docs-ui';
import {
    CanvasColorService,
    DocumentEditArea,
    Documents,
    ICanvasColorService,
    IRenderManagerService,
    Rect,
    RenderManagerService,
    Viewport,
} from '@univerjs/engine-render';
import { DesktopLayoutService, ILayoutService } from '@univerjs/ui';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { IMoveInlineDrawingParams, ITransformNonInlineDrawingParams } from '../update-doc-drawing.command';
import { createDocDrawing, createDocDrawingTestBed } from '../../../__tests__/create-doc-drawing-test-bed';
import { DocRefreshDrawingsService } from '../../../services/doc-refresh-drawings.service';
import { FLOATING_DRAWING_SELECTION_STYLE } from '../../../utils/drawing-text-anchor';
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

function createEditor(inline: boolean, disabled = false, deferLayout = false) {
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(new Proxy({
        font: '',
        webkitBackingStorePixelRatio: 1,
        measureText: (text: string) => ({
            width: text.length * 8,
            actualBoundingBoxAscent: 8,
            actualBoundingBoxDescent: 2,
            fontBoundingBoxAscent: 8,
            fontBoundingBoxDescent: 2,
        }),
    }, { get: (target, key) => key in target ? Reflect.get(target, key) : () => {} }) as never);
    onTestFinished(() => canvas.mockRestore());
    const univer = new Univer();
    onTestFinished(() => univer.dispose());
    const injector = univer.__getInjector();
    injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
    injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
    injector.add([ILayoutService, { useClass: DesktopLayoutService }]);
    injector.add([DocLayoutExecutorService]);
    injector.add([DocSelectionManagerService]);
    injector.add([DocStateEmitService]);
    injector.add([DocStateChangeManagerService]);
    injector.add([DocRefreshDrawingsService]);
    injector.get(DocStateChangeManagerService);
    const commands = injector.get(ICommandService);
    for (const command of [IMoveInlineDrawingCommand, ITransformNonInlineDrawingCommand, RichTextEditingMutation, SetTextSelectionsOperation]) {
        commands.registerCommand(command);
    }
    const unitId = 'cross-section';
    const first = `A${DataStreamTreeTokenType.PAGE_BREAK}B${DataStreamTreeTokenType.PAGE_BREAK}C\r\n`;
    const docTransform = {
        angle: 0,
        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 1 },
        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 2 },
        size: { width: 8, height: 8 },
    };
    const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
        id: unitId,
        disabled,
        documentStyle: {
            documentFlavor: DocumentFlavor.TRADITIONAL,
            pageSize: { width: 300, height: 400 },
            marginTop: 40,
            defaultHeaderId: 'a',
        },
        headers: {
            a: { headerId: 'a', body: {
                dataStream: 'A\r\n',
                paragraphs: [{ paragraphId: 'ap', startIndex: 1 }],
            } },
            b: { headerId: 'b', body: {
                dataStream: 'B\b\r\n',
                paragraphs: [{ paragraphId: 'bp', startIndex: 2 }],
                customBlocks: [{ startIndex: 1, blockId: 'image' }],
            } },
        },
        drawings: {
            image: {
                unitId,
                subUnitId: unitId,
                drawingId: 'image',
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                layoutType: inline ? PositionedObjectLayoutType.INLINE : PositionedObjectLayoutType.WRAP_SQUARE,
                docTransform,
            },
        },
        drawingsOrder: ['image'],
        body: {
            dataStream: `${first}D\r\n`,
            paragraphs: [
                { paragraphId: 'first-p', startIndex: first.length - 2 },
                { paragraphId: 'second-p', startIndex: first.length + 1 },
            ],
            sectionBreaks: [
                { sectionId: 'first', startIndex: first.length - 1 },
                { sectionId: 'second', startIndex: first.length + 2, sectionType: SectionType.NEXT_PAGE, defaultHeaderId: 'b' },
            ],
        },
    });
    injector.get(IUniverInstanceService).focusUnit(unitId);
    const render = injector.get(IRenderManagerService).createRender(unitId) as RenderUnit;
    render.deactivate();
    render.addRenderDependencies([[DocSkeletonManagerService], [DocSelectionRenderService]]);
    const skeletonManager = render.with(DocSkeletonManagerService);
    const skeleton = skeletonManager.getSkeleton();
    const documents = new Documents(unitId, skeleton);
    render.mainComponent = documents;
    render.scene.addObject(documents);
    const selection = render.with(DocSelectionRenderService);
    const selections = injector.get(DocSelectionManagerService);
    const subscription = selections.refreshSelection$.subscribe((event) => {
        if (event?.unitId === unitId) {
            selection.replaceDocRanges(event.docRanges, event.isEditing, event.options);
        }
    });
    const target = { unitId, subUnitId: unitId };
    const rendered = selection.textSelectionInner$.subscribe((params) => {
        if (params) {
            selections.__replaceTextRangesWithNoRefresh(params, target);
        }
    });
    const relayout = commands.onCommandExecuted(({ id }) => {
        if (id === RichTextEditingMutation.id) {
            if (deferLayout) {
                skeleton.beginExternalLayout({ reason: 'edit' });
            } else {
                skeletonManager.requestLayout();
            }
        }
    });
    onTestFinished(() => {
        rendered.unsubscribe();
        subscription.unsubscribe();
        relayout.dispose();
    });
    skeleton.calculate();
    selection.currentSegment.switchToSegment('b', 3);

    const move = (segmentId: string, segmentPage: number) => commands.executeCommand(
        inline ? IMoveInlineDrawingCommand.id : ITransformNonInlineDrawingCommand.id,
        { unitId, subUnitId: unitId, drawing: { drawingId: 'image' }, offset: 1, segmentId, segmentPage, docTransform }
    );
    const getTarget = () => {
        const { id, page } = selection.currentSegment;
        const section = getDocPageSectionContext(model.getSnapshot(), skeleton.getSkeletonData()?.pages[page]);
        return { id, page, section: section.sectionId, text: model.getSnapshot().headers?.[id].body?.dataStream };
    };
    const finishLayout = () => {
        skeleton.calculate();
        if (selection.hasPendingSelection) {
            selections.refreshSelection(target);
        }
    };
    return { commands, move, getTarget, history: injector.get(IUndoRedoService), selections, selection, target, finishLayout, model };
}

describe.each([true, false])('cross-section drawing move (inline=%s)', (inline) => {
    it.each([true, false])('waits for edited geometry before committing the canvas (previous selection=%s)', async (hasSelection) => {
        const { move, selection, selections, target, finishLayout, model } = createEditor(inline, false, true);
        if (hasSelection) {
            selections.replaceDocRanges([{ segmentId: 'b', segmentPage: 3, startOffset: 1, endOffset: 2 }], target);
            expect(selection.getActiveTextRange()?.segmentId).toBe('b');
        }

        expect(await move('a', 0)).toBe(true);
        expect(model.getSnapshot().headers?.a.body?.customBlocks?.[0].blockId).toBe('image');
        expect(selection.currentSegment.id).toBe('b');
        expect(selection.getActiveTextRange()?.segmentId).toBe(hasSelection ? 'b' : undefined);
        expect(selection.hasPendingSelection).toBe(true);
        expect(selections.getSelectionInfo(target)).toMatchObject({ segmentId: 'a', segmentPage: 0 });

        finishLayout();
        expect(selection.currentSegment.state).toMatchObject({ id: 'a', page: 0 });
        expect(selection.getActiveTextRange()?.segmentId).toBe('a');
        expect(selection.hasPendingSelection).toBe(false);
    });

    it('allows a new selection to supersede a pending first move', async () => {
        const { move, selection, selections, target, finishLayout } = createEditor(inline, false, true);
        expect(await move('a', 0)).toBe(true);
        expect(selection.hasPendingSelection).toBe(true);

        selections.replaceDocRanges([{ segmentId: '', startOffset: 0, endOffset: 0 }], target);
        expect(selection.hasPendingSelection).toBe(false);
        finishLayout();
        expect(selection.currentSegment.isBody).toBe(true);
        expect(selections.getSelectionInfo(target)?.segmentId).toBe('');
    });

    it('uses the latest anchor and page for another move and undo before layout completes', async () => {
        const { commands, move, selection, selections, target, finishLayout, getTarget } = createEditor(inline, false, true);
        selections.replaceDocRanges([{ segmentId: 'b', segmentPage: 3, startOffset: 1, endOffset: 2 }], target);
        expect(await move('a', 0)).toBe(true);
        expect(await move('', -1)).toBe(true);
        expect(selections.getSelectionInfo(target)?.segmentId).toBe('');
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        finishLayout();
        expect(getTarget()).toMatchObject({ id: 'a', page: 0, text: 'A\b\r\n' });
        expect(selection.getActiveTextRange()?.segmentId).toBe('a');
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        finishLayout();
        expect(getTarget()).toMatchObject({ id: 'b', page: 3, text: 'B\b\r\n' });
    });

    it('keeps the header settings target on the selected drawing through moves and history', async () => {
        const { commands, move, getTarget } = createEditor(inline);
        const first = { id: 'a', page: 0, section: 'first', text: 'A\b\r\n' };
        const second = { id: 'b', page: 3, section: 'second', text: 'B\b\r\n' };
        expect(getTarget()).toEqual(second);
        expect(await move('a', 0)).toBe(true);
        expect(getTarget()).toEqual(first);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(getTarget()).toEqual(second);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(getTarget()).toEqual(first);
        expect(await move('b', 3)).toBe(true);
        expect(getTarget()).toEqual(second);
    });

    it('refuses a drop on a page displaying a different header before writing either stream', async () => {
        const { move, getTarget, history, model } = createEditor(inline);
        const before = getTarget();
        expect(await move('a', 3)).toBe(false);
        expect(getTarget()).toEqual(before);
        expect(model.getSnapshot().headers?.a.body?.customBlocks ?? []).toEqual([]);
        expect(history.pitchTopUndoElement()).toBeFalsy();
    });

    it('leaves the active header and undo stack untouched when the document rejects the move', async () => {
        const { move, getTarget, history } = createEditor(inline, true);
        const before = getTarget();
        expect(await move('a', 0)).toBe(false);
        expect(getTarget()).toEqual(before);
        expect(history.pitchTopUndoElement()).toBeFalsy();
    });
});

describe('update-doc-drawing.command', () => {
    afterEach(() => {
        vi.restoreAllMocks();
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
        vi.spyOn(testBed.get(DocSkeletonManagerService), 'getSkeleton').mockReturnValue({
            getSkeletonData: () => ({ pages: [{}, { headerId: 'header-1' }] }),
        } as never);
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

function makeBody(dataStream: string, prefix: string, extra?: Partial<IDocumentBody>): IDocumentBody {
    const end = dataStream.length - 2;
    const blockOffset = dataStream.indexOf('\b');
    return {
        dataStream,
        ...(blockOffset >= 0 ? { customBlocks: [{ startIndex: blockOffset, blockId: 'a' }] } : {}),
        paragraphs: [{ startIndex: end, paragraphId: `${prefix}-p` }],
        sectionBreaks: [{ startIndex: end + 1, sectionId: `${prefix}-s` }],
        ...extra,
    };
}

function makeLockedSdt(rangeId: string, startIndex: number, endIndex: number) {
    return [{
        rangeId,
        rangeType: CustomRangeType.SDT,
        startIndex,
        endIndex,
        properties: { kind: 'text', placement: 'inline', lock: 'contentLocked' },
    }];
}

function setupInlineDrawing(snapshotPatch?: Partial<IDocumentData>) {
    const unitId = 'inline-selection';
    const { univer, model, render } = createDocDrawingTestBed(unitId);
    const injector = univer.__getInjector();
    injector.add([ILayoutService, { useClass: DesktopLayoutService }]);
    render.addRenderDependencies([[DocSelectionRenderService]]);
    const commands = injector.get(ICommandService);
    commands.registerCommand(IMoveInlineDrawingCommand);
    commands.registerCommand(ITransformNonInlineDrawingCommand);
    commands.registerCommand(InsertTextCommand);
    commands.registerCommand(SetTextSelectionsOperation);
    const drawing = { ...createDocDrawing(unitId, 'a'), layoutType: PositionedObjectLayoutType.INLINE };
    model.reset({
        ...model.getSnapshot(),
        documentStyle: {
            ...model.getSnapshot().documentStyle,
            documentFlavor: DocumentFlavor.TRADITIONAL,
            defaultHeaderId: 'header',
        },
        body: makeBody('\bAB\r\n', 'body'),
        headers: { header: { headerId: 'header', body: makeBody('XY\r\n', 'header') } },
        drawings: { a: drawing },
        drawingsOrder: [drawing.drawingId],
        ...snapshotPatch,
    });
    const skeletonManager = render.with(DocSkeletonManagerService);
    skeletonManager.getViewModel().reset(model);
    skeletonManager.requestLayout();
    const selections = injector.get(DocSelectionManagerService);
    const selectionRender = render.with(DocSelectionRenderService);
    const undoRedo = injector.get(IUndoRedoService);
    const refreshDrawings = vi.spyOn(injector.get(DocRefreshDrawingsService), 'refreshDrawings');
    selections.__TEST_ONLY_add([{ startOffset: 0, endOffset: 1, collapsed: false, isActive: true, segmentId: '' }]);

    const move = (offset: number, segmentId = '', segmentPage = 0) =>
        commands.executeCommand<IMoveInlineDrawingParams>(IMoveInlineDrawingCommand.id, {
            unitId,
            subUnitId: unitId,
            drawing,
            offset,
            segmentId,
            segmentPage,
        });

    return { unitId, univer, model, render, commands, selections, selectionRender, undoRedo, refreshDrawings, move };
}

describe('inline drawing selection', () => {
    afterEach(() => vi.restoreAllMocks());

    it('follows the moved object character through forward, backward, clamped moves, undo and redo', async ({ onTestFinished }) => {
        const { unitId, univer, model, commands, selections, move } = setupInlineDrawing();
        onTestFinished(() => univer.dispose());

        let published: ISuccinctDocRangeParam[] | undefined;
        const sub = selections.refreshSelection$.subscribe((event) => {
            if (event?.unitId === unitId) published = event.docRanges;
        });
        onTestFinished(() => sub.unsubscribe());

        const step = async (run: () => Promise<boolean>, expectedText: string, startOffset: number) => {
            published = undefined;
            expect(await run()).toBe(true);
            await Promise.resolve();
            const body = model.getBody();
            expect(body?.dataStream).toBe(expectedText);
            expect(body?.customBlocks).toEqual([{ startIndex: startOffset, blockId: 'a' }]);
            const expectedRange = { startOffset, endOffset: startOffset + 1, collapsed: false, segmentId: '' };
            expect(selections.getActiveTextRange()).toMatchObject(expectedRange);
            expect(published).toMatchObject([{ startOffset, endOffset: startOffset + 1, segmentId: '' }]);
        };

        await step(() => move(2), 'A\bB\r\n', 1);
        await step(() => commands.executeCommand(UndoCommand.id), '\bAB\r\n', 0);
        await step(() => commands.executeCommand(RedoCommand.id), 'A\bB\r\n', 1);
        await step(() => move(0), '\bAB\r\n', 0);
        await step(() => move(99), 'AB\b\r\n', 2);
        await step(() => move(-5), '\bAB\r\n', 0);
    });

    it('restores the drawing anchor on undo even when invoked without the drawing pre-selected', async ({ onTestFinished }) => {
        const { univer, model, commands, selections, move } = setupInlineDrawing();
        onTestFinished(() => univer.dispose());

        selections.replaceSelectionInfoWithoutRefresh({
            ...selections.getSelectionInfo()!,
            textRanges: [{ startOffset: 2, endOffset: 2, collapsed: true, isActive: true, segmentId: '' }],
        });

        expect(await move(3)).toBe(true);
        expect(model.getBody()?.dataStream).toBe('AB\b\r\n');
        expect(selections.getActiveTextRange()).toMatchObject({ startOffset: 2, endOffset: 3, segmentId: '' });

        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(model.getBody()?.dataStream).toBe('\bAB\r\n');
        expect(selections.getActiveTextRange()).toMatchObject({ startOffset: 0, endOffset: 1, segmentId: '' });
    });

    it.for([0, 1])('treats dropping at unchanged anchor position %i as a no-op without recording history', async (dropOffset, { onTestFinished }) => {
        const { univer, model, undoRedo, refreshDrawings, move } = setupInlineDrawing();
        onTestFinished(() => univer.dispose());

        expect(await move(dropOffset)).toBe(false);
        expect(model.getBody()?.dataStream).toBe('\bAB\r\n');
        expect(model.getBody()?.customBlocks).toEqual([{ startIndex: 0, blockId: 'a' }]);
        expect(undoRedo.pitchTopUndoElement()).toBeNull();
        expect(refreshDrawings).toHaveBeenCalledTimes(1);
    });

    it('keeps a header inline move in its own history entry after debounced body typing', async ({ onTestFinished }) => {
        const { unitId, univer, model, commands, selections, selectionRender, move } = setupInlineDrawing({
            body: makeBody('测试AB\r\n', 'body'),
            headers: { header: { headerId: 'header', body: makeBody('\bABC\r\n', 'header') } },
        });
        onTestFinished(() => univer.dispose());

        expect(commands.syncExecuteCommand(InsertTextCommand.id, {
            unitId,
            range: { startOffset: 1, endOffset: 1, collapsed: true },
            body: { dataStream: 'Z' },
        })).toBe(true);
        expect(model.getBody()?.dataStream).toBe('测Z试AB\r\n');

        selectionRender.currentSegment.switchToSegment('header', 0);
        expect(await move(4, 'header', 0)).toBe(true);
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('ABC\b\r\n');
        expect(selections.getActiveTextRange()).toMatchObject({ segmentId: 'header', startOffset: 3, endOffset: 4, collapsed: false });

        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('\bABC\r\n');
        expect(model.getBody()?.dataStream).toBe('测Z试AB\r\n');
        expect(selections.getActiveTextRange()).toMatchObject({ segmentId: 'header', startOffset: 0, endOffset: 1, collapsed: false });

        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(model.getBody()?.dataStream).toBe('测试AB\r\n');

        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(model.getBody()?.dataStream).toBe('测Z试AB\r\n');
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('\bABC\r\n');

        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('ABC\b\r\n');
    });

    it('keeps a same-header inline drag separate from immediately preceding debounced typing and ignores in-place drops', async ({ onTestFinished }) => {
        const { unitId, univer, model, commands, selections, selectionRender, undoRedo, move } = setupInlineDrawing({
            body: makeBody('Body\r\n', 'body'),
            headers: { header: { headerId: 'header', body: makeBody('\bAB\r\n', 'header') } },
        });
        onTestFinished(() => univer.dispose());

        selectionRender.currentSegment.switchToSegment('header', 0);
        selections.replaceDocRanges([{ startOffset: 2, endOffset: 2, collapsed: true, segmentId: 'header', segmentPage: 0 }], { unitId, subUnitId: unitId });

        // Type 'Z' between A and B in header (debounced) then immediately (<300ms) drag the inline drawing to the end.
        expect(commands.syncExecuteCommand(InsertTextCommand.id, {
            unitId,
            segmentId: 'header',
            range: { startOffset: 2, endOffset: 2, collapsed: true },
            body: { dataStream: 'Z' },
        })).toBe(true);
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('\bAZB\r\n');

        expect(await move(4, 'header', 0)).toBe(true);
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('AZB\b\r\n');
        expect(undoRedo.getUndoRedoStatus(unitId)).toEqual({ undos: 2, redos: 0 });

        // In-place drop at the current anchor offset is a no-op and creates no extra history.
        expect(await move(3, 'header', 0)).toBe(false);
        expect(undoRedo.getUndoRedoStatus(unitId)).toEqual({ undos: 2, redos: 0 });

        // First undo reverts only the drawing move, keeping 'Z' and restoring drawing selection [0, 1).
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('\bAZB\r\n');
        expect(selections.getActiveTextRange()).toMatchObject({ segmentId: 'header', startOffset: 0, endOffset: 1, collapsed: false });

        // Second undo removes 'Z'.
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('\bAB\r\n');

        // Two redos replay typing and then the drawing move independently.
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('\bAZB\r\n');
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('AZB\b\r\n');
    });

    it('blocks swapping adjacent inline drawings inside a locked header SDT and allows swapping after unlock', async ({ onTestFinished }) => {
        const drawingB = { ...createDocDrawing('inline-selection', 'b'), layoutType: PositionedObjectLayoutType.INLINE };
        const makeTwoDrawingHeader = (lock: 'contentLocked' | 'unlocked') => ({
            headerId: 'header',
            body: makeBody('X\b\bY\r\n', 'header', {
                customBlocks: [
                    { startIndex: 1, blockId: 'a' },
                    { startIndex: 2, blockId: 'b' },
                ],
                customRanges: [{
                    rangeId: 'adjacent-lock',
                    rangeType: CustomRangeType.SDT,
                    startIndex: 0,
                    endIndex: 3,
                    properties: { kind: 'richText', placement: 'inline', lock },
                }],
            }),
        });

        const locked = setupInlineDrawing({
            body: makeBody('Body\r\n', 'body'),
            headers: { header: makeTwoDrawingHeader('contentLocked') },
            drawings: {
                a: { ...createDocDrawing('inline-selection', 'a'), layoutType: PositionedObjectLayoutType.INLINE },
                b: drawingB,
            },
            drawingsOrder: ['a', 'b'],
        });
        onTestFinished(() => locked.univer.dispose());

        locked.selectionRender.currentSegment.switchToSegment('header', 0);
        expect(await locked.move(3, 'header', 0)).toBe(false);
        expect(locked.model.getSelfOrHeaderFooterModel('header')?.getBody()?.customBlocks).toEqual([
            { startIndex: 1, blockId: 'a' },
            { startIndex: 2, blockId: 'b' },
        ]);
        expect(locked.undoRedo.pitchTopUndoElement()).toBeNull();

        const unlocked = setupInlineDrawing({
            body: makeBody('Body\r\n', 'body'),
            headers: { header: makeTwoDrawingHeader('unlocked') },
            drawings: {
                a: { ...createDocDrawing('inline-selection', 'a'), layoutType: PositionedObjectLayoutType.INLINE },
                b: drawingB,
            },
            drawingsOrder: ['a', 'b'],
        });
        onTestFinished(() => unlocked.univer.dispose());

        unlocked.selectionRender.currentSegment.switchToSegment('header', 0);
        expect(await unlocked.move(3, 'header', 0)).toBe(true);
        expect(unlocked.model.getSelfOrHeaderFooterModel('header')?.getBody()?.customBlocks).toEqual([
            { startIndex: 1, blockId: 'b' },
            { startIndex: 2, blockId: 'a' },
        ]);
        expect(await unlocked.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(unlocked.model.getSelfOrHeaderFooterModel('header')?.getBody()?.customBlocks).toEqual([
            { startIndex: 1, blockId: 'a' },
            { startIndex: 2, blockId: 'b' },
        ]);
    });

    it('returns false when ITransformNonInlineDrawingCommand is rejected by a locked SDT and succeeds with undo when unlocked', async ({ onTestFinished }) => {
        const makeFloatingSetup = (lock: 'contentLocked' | 'unlocked') => {
            const floating = { ...createDocDrawing('inline-selection', 'a'), layoutType: PositionedObjectLayoutType.WRAP_SQUARE };
            return {
                floating,
                bed: setupInlineDrawing({
                    body: makeBody('Body\r\n', 'body'),
                    headers: {
                        header: {
                            headerId: 'header',
                            body: makeBody('X\bYZ\r\n', 'header', {
                                customBlocks: [{ startIndex: 1, blockId: 'a' }],
                                customRanges: [{
                                    rangeId: 'float-lock',
                                    rangeType: CustomRangeType.SDT,
                                    startIndex: 0,
                                    endIndex: 3,
                                    properties: { kind: 'richText', placement: 'inline', lock },
                                }],
                            }),
                        },
                    },
                    drawings: { a: floating },
                    drawingsOrder: ['a'],
                }),
            };
        };

        const runTransform = (
            bed: ReturnType<typeof setupInlineDrawing>,
            floating: ReturnType<typeof createDocDrawing>,
            offset: number,
            posOffsetH: number,
            segmentId = 'header'
        ) => bed.commands.executeCommand<ITransformNonInlineDrawingParams>(ITransformNonInlineDrawingCommand.id, {
            unitId: bed.unitId,
            subUnitId: bed.unitId,
            drawing: floating,
            offset,
            segmentId,
            segmentPage: 0,
            docTransform: {
                ...floating.docTransform,
                positionH: { ...floating.docTransform.positionH, posOffset: posOffsetH },
            },
        });

        // 1. Locked header SDT refuses floating anchor + transform move and returns false with no history.
        const locked = makeFloatingSetup('contentLocked');
        onTestFinished(() => locked.bed.univer.dispose());
        locked.bed.selectionRender.currentSegment.switchToSegment('header', 0);
        expect(await runTransform(locked.bed, locked.floating, 3, 100)).toBe(false);
        locked.bed.univer.__getInjector().get(DocStateChangeManagerService).flushPendingChanges(locked.bed.unitId);
        expect(locked.bed.model.getSelfOrHeaderFooterModel('header')?.getBody()?.customBlocks).toEqual([{ startIndex: 1, blockId: 'a' }]);
        expect(locked.bed.model.getSnapshot().drawings?.a.docTransform.positionH.posOffset).toBe(20);
        expect(locked.bed.undoRedo.getUndoRedoStatus(locked.bed.unitId)).toEqual({ undos: 0, redos: 0 });

        // 2. Unlocked header SDT allows the move, returns true, and undoes cleanly.
        const unlocked = makeFloatingSetup('unlocked');
        onTestFinished(() => unlocked.bed.univer.dispose());
        unlocked.bed.selectionRender.currentSegment.switchToSegment('header', 0);
        expect(await runTransform(unlocked.bed, unlocked.floating, 3, 100)).toBe(true);
        unlocked.bed.univer.__getInjector().get(DocStateChangeManagerService).flushPendingChanges(unlocked.bed.unitId);
        expect(unlocked.bed.model.getSelfOrHeaderFooterModel('header')?.getBody()?.customBlocks).toEqual([{ startIndex: 2, blockId: 'a' }]);
        expect(unlocked.bed.model.getSnapshot().drawings?.a.docTransform.positionH.posOffset).toBe(100);
        expect(unlocked.bed.undoRedo.getUndoRedoStatus(unlocked.bed.unitId)).toEqual({ undos: 1, redos: 0 });

        expect(await unlocked.bed.commands.executeCommand(UndoCommand.id)).toBe(true);
        expect(unlocked.bed.model.getSelfOrHeaderFooterModel('header')?.getBody()?.customBlocks).toEqual([{ startIndex: 1, blockId: 'a' }]);
        expect(unlocked.bed.model.getSnapshot().drawings?.a.docTransform.positionH.posOffset).toBe(20);

        // 3. Unlocked cross-segment move returns true and publishes target floating selection with clearTransformer: false
        // instead of mutating render segment prematurely before layout refresh.
        const published: Array<{ docRanges: ISuccinctDocRangeParam[]; options?: Record<string, boolean> }> = [];
        const refreshSub = unlocked.bed.selections.refreshSelection$.subscribe((event) => {
            if (event?.unitId === unlocked.bed.unitId) {
                published.push({ docRanges: event.docRanges, options: event.options });
            }
        });
        onTestFinished(() => refreshSub.unsubscribe());
        const clearSpy = vi.spyOn(unlocked.bed.render.scene.getTransformerByCreate(), 'clearSelectedObjects');
        expect(await runTransform(unlocked.bed, unlocked.floating, 1, 140, '')).toBe(true);
        await Promise.resolve();
        expect(unlocked.bed.selectionRender.currentSegment.id).toBe('header');
        expect(clearSpy).not.toHaveBeenCalled();
        expect(published[published.length - 1]).toMatchObject({
            docRanges: [{
                startOffset: 1,
                endOffset: 2,
                collapsed: false,
                segmentId: '',
                segmentPage: -1,
                style: FLOATING_DRAWING_SELECTION_STYLE,
            }],
            options: { clearTransformer: false, preserveInputStyle: false },
        });
    });

    it('enforces content-locked SDTs in the header segment and snaps drawings back on refusal', async ({ onTestFinished }) => {
        const { univer, model, selectionRender, undoRedo, refreshDrawings, move } = setupInlineDrawing({
            body: makeBody('Body\r\n', 'body'),
            headers: {
                header: {
                    headerId: 'header',
                    body: makeBody('\bXY\r\n', 'header', { customRanges: makeLockedSdt('sdt-locked', 1, 2) }),
                },
            },
        });
        onTestFinished(() => univer.dispose());

        selectionRender.currentSegment.switchToSegment('header', 0);
        expect(await move(2, 'header', 0)).toBe(false);
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('\bXY\r\n');
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.customBlocks).toEqual([{ startIndex: 0, blockId: 'a' }]);
        expect(undoRedo.pitchTopUndoElement()).toBeNull();
        expect(refreshDrawings).toHaveBeenCalledTimes(1);
    });

    it('publishes cross-segment selection without mutating render segment before layout refresh or on refusal', async ({ onTestFinished }) => {
        const { unitId, univer, model, selections, selectionRender, refreshDrawings, move } = setupInlineDrawing();
        onTestFinished(() => univer.dispose());

        let published: ISuccinctDocRangeParam[] | undefined;
        const sub = selections.refreshSelection$.subscribe((event) => {
            if (event?.unitId === unitId) published = event.docRanges;
        });
        onTestFinished(() => sub.unsubscribe());

        model.reset({ ...model.getSnapshot(), disabled: true });
        expect(await move(4, 'header', 0)).toBe(false);
        expect(selectionRender.getSegment()).toBe('');
        expect(refreshDrawings).toHaveBeenCalledTimes(1);

        model.reset({ ...model.getSnapshot(), disabled: false });
        expect(await move(4, 'header', 0)).toBe(true);
        await Promise.resolve();
        expect(model.getBody()?.dataStream).toBe('AB\r\n');
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('XY\b\r\n');
        expect(selectionRender.getSegment()).toBe('');
        const targetRange = { segmentId: 'header', segmentPage: 0, startOffset: 2, endOffset: 3, collapsed: false };
        expect(published).toMatchObject([targetRange]);
        expect(selections.getActiveTextRange()).toMatchObject(targetRange);
    });

    it('enforces contentLocked SDTs on both source and target segments and replays unlocked cross-segment collab payloads identically', async ({ onTestFinished }) => {
        const createCrossSnapshot = (opts: { bodyLocked?: boolean; headerLocked?: boolean }) => ({
            body: makeBody('A\bB\r\n', 'body', { customRanges: opts.bodyLocked ? makeLockedSdt('body-lock', 0, 2) : [] }),
            headers: {
                header: {
                    headerId: 'header',
                    body: makeBody('XY\r\n', 'header', { customRanges: opts.headerLocked ? makeLockedSdt('header-lock', 0, 1) : [] }),
                },
            },
        });

        const lockedSource = setupInlineDrawing(createCrossSnapshot({ bodyLocked: true }));
        onTestFinished(() => lockedSource.univer.dispose());
        const lockedChanges: unknown[] = [];
        const lockedSub = lockedSource.univer.__getInjector().get(DocStateChangeManagerService).docStateChange$.subscribe((e) => {
            if (e) lockedChanges.push(e);
        });
        onTestFinished(() => lockedSub.unsubscribe());
        expect(await lockedSource.move(1, 'header', 0)).toBe(false);
        expect(lockedSource.model.getBody()?.dataStream).toBe('A\bB\r\n');
        expect(lockedSource.model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('XY\r\n');
        expect(lockedSource.undoRedo.pitchTopUndoElement()).toBeNull();
        expect(lockedChanges).toEqual([]);

        const lockedTarget = setupInlineDrawing(createCrossSnapshot({ headerLocked: true }));
        onTestFinished(() => lockedTarget.univer.dispose());
        expect(await lockedTarget.move(1, 'header', 0)).toBe(false);
        expect(lockedTarget.model.getBody()?.dataStream).toBe('A\bB\r\n');
        expect(lockedTarget.model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('XY\r\n');

        const unlocked = setupInlineDrawing(createCrossSnapshot({}));
        onTestFinished(() => unlocked.univer.dispose());
        const peer = setupInlineDrawing(Tools.deepClone(unlocked.model.getSnapshot()));
        onTestFinished(() => peer.univer.dispose());
        const emitted: Array<{ redoState: { actions: unknown } }> = [];
        const sub = unlocked.univer.__getInjector().get(DocStateChangeManagerService).docStateChange$.subscribe((e) => {
            if (e) emitted.push(e);
        });
        onTestFinished(() => sub.unsubscribe());

        expect(await unlocked.move(1, 'header', 0)).toBe(true);
        await Promise.resolve();
        expect(emitted).toHaveLength(1);
        expect(unlocked.model.getBody()?.dataStream).toBe('AB\r\n');
        expect(unlocked.model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('X\bY\r\n');

        peer.commands.syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: peer.unitId,
            actions: JSON.parse(JSON.stringify(emitted[0].redoState.actions)),
            textRanges: null,
        }, { fromCollab: true });
        expect(peer.model.getBody()?.dataStream).toBe('AB\r\n');
        expect(peer.model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('X\bY\r\n');

        expect(await unlocked.commands.executeCommand(UndoCommand.id)).toBe(true);
        await Promise.resolve();
        expect(unlocked.selections.getActiveTextRange()).toMatchObject({ segmentId: '', startOffset: 1, endOffset: 2 });

        expect(await unlocked.commands.executeCommand(RedoCommand.id)).toBe(true);
        await Promise.resolve();
        expect(unlocked.selections.getActiveTextRange()).toMatchObject({ segmentId: 'header', startOffset: 1, endOffset: 2 });
    });

    it('keeps editArea and selection synchronized on cross-segment move undo and cross-area body redo with real layout', async ({ onTestFinished }) => {
        const { unitId, univer, model, render, commands, selections, selectionRender, move } = setupInlineDrawing({
            body: makeBody('0123456789\bAB\r\n', 'body'),
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                autoHyphenation: BooleanNumber.FALSE,
                pageSize: { width: 300, height: 400 },
                marginTop: 40,
                marginBottom: 40,
                marginLeft: 20,
                marginRight: 20,
                defaultHeaderId: 'header',
            },
        });
        onTestFinished(() => univer.dispose());

        const skeletonManager = render.with(DocSkeletonManagerService);
        const viewModel = skeletonManager.getViewModel();
        viewModel.reset(model);
        const documents = new Documents('doc-main', skeletonManager.getSkeleton(), { pageMarginTop: 20, pageMarginLeft: 0 });
        documents.resize(300, 400);
        render.mainComponent = documents;
        render.scene.addObject(documents);
        new Viewport('viewMain', render.scene, { left: 0, top: 0, width: 300, height: 400, active: true }).resetCanvasSizeAndUpdateScroll();
        skeletonManager.recalculate();

        const recalcSub = commands.onCommandExecuted((cmd) => {
            if (cmd.id === RichTextEditingMutation.id) skeletonManager.recalculate();
        });
        const refreshSub = selections.refreshSelection$.subscribe((e) => {
            if (e?.unitId === unitId) selectionRender.replaceDocRanges(e.docRanges, e.isEditing, e.options);
        });
        const innerSub = selectionRender.textSelectionInner$.subscribe((e) => {
            if (e != null) selections.__replaceTextRangesWithNoRefresh(e, { unitId, subUnitId: unitId });
        });
        onTestFinished(() => {
            recalcSub.dispose();
            refreshSub.unsubscribe();
            innerSub.unsubscribe();
        });

        const expectArea = (editArea: DocumentEditArea, segmentId: string, startOffset: number) => {
            expect(viewModel.getEditArea()).toBe(editArea);
            expect(selectionRender.getSegment()).toBe(segmentId);
            expect(selections.getActiveTextRange()).toMatchObject({ segmentId, startOffset, endOffset: startOffset + 1 });
        };

        selections.replaceDocRanges([{ startOffset: 10, endOffset: 11, segmentId: '' }]);

        expect(await move(13, '', 0)).toBe(true);
        await Promise.resolve();
        expect(model.getBody()?.dataStream).toBe('0123456789AB\b\r\n');
        expectArea(DocumentEditArea.BODY, '', 12);

        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        await Promise.resolve();
        expectArea(DocumentEditArea.BODY, '', 10);

        selections.replaceDocRanges([{ startOffset: 1, endOffset: 1, segmentId: 'header', segmentPage: 0 }]);
        expect(viewModel.getEditArea()).toBe(DocumentEditArea.HEADER);
        expect(selectionRender.getSegment()).toBe('header');

        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        await Promise.resolve();
        expectArea(DocumentEditArea.BODY, '', 12);
        expect(model.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('XY\r\n');

        expect(await move(4, 'header', 0)).toBe(true);
        await Promise.resolve();
        expectArea(DocumentEditArea.HEADER, 'header', 2);

        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        await Promise.resolve();
        expectArea(DocumentEditArea.BODY, '', 12);

        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        await Promise.resolve();
        expectArea(DocumentEditArea.HEADER, 'header', 2);

        // Cross-segment inline drags preserve active transformer handles across microtask + delayed refresh,
        // while cross-segment Undo and Redo still clear unrelated selected controls.
        const transformer = render.scene.getTransformerByCreate();
        const movedShape = new Rect('moved-inline-shape', { left: 10, top: 10, width: 20, height: 20 });
        render.scene.addObject(movedShape);
        const clearSelectedObjects = vi.spyOn(transformer, 'clearSelectedObjects');

        // Header -> Body drag preserves handles.
        transformer.setSelectedControl(movedShape);
        clearSelectedObjects.mockClear();
        expect(await move(2, '', 0)).toBe(true);
        await Promise.resolve();
        selections.refreshSelection({ unitId, subUnitId: unitId });
        expectArea(DocumentEditArea.BODY, '', 2);
        expect(clearSelectedObjects).not.toHaveBeenCalled();
        expect(transformer.getSelectedObjectMap().has(movedShape.oKey)).toBe(true);
        expect(selections.getSelectionInfo({ unitId, subUnitId: unitId })?.options?.clearTransformer).toBeUndefined();

        // Body -> Header drag preserves handles.
        expect(await move(1, 'header', 0)).toBe(true);
        await Promise.resolve();
        selections.refreshSelection({ unitId, subUnitId: unitId });
        expectArea(DocumentEditArea.HEADER, 'header', 1);
        expect(clearSelectedObjects).not.toHaveBeenCalled();
        expect(transformer.getSelectedObjectMap().has(movedShape.oKey)).toBe(true);

        // Undo across segments (Header -> Body) clears transformer selection.
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        await Promise.resolve();
        expectArea(DocumentEditArea.BODY, '', 2);
        expect(clearSelectedObjects).toHaveBeenCalledTimes(1);
        expect(transformer.getSelectedObjectMap().size).toBe(0);

        // Redo across segments (Body -> Header) also clears unrelated transformer selection (clearTransformer did not leak to history).
        transformer.setSelectedControl(movedShape);
        clearSelectedObjects.mockClear();
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        await Promise.resolve();
        expectArea(DocumentEditArea.HEADER, 'header', 1);
        expect(clearSelectedObjects).toHaveBeenCalledTimes(1);
        expect(transformer.getSelectedObjectMap().size).toBe(0);
    });

    it('keeps floating drawing selection, editArea, and transformer handles stable across cross-segment drag, delayed refreshSelection, and undo/redo', async ({ onTestFinished }) => {
        const floating = { ...createDocDrawing('inline-selection', 'a'), layoutType: PositionedObjectLayoutType.WRAP_SQUARE };
        const { unitId, univer, model, render, commands, selections, selectionRender } = setupInlineDrawing({
            body: makeBody('0123456789\bAB\r\n', 'body'),
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                autoHyphenation: BooleanNumber.FALSE,
                pageSize: { width: 300, height: 400 },
                marginTop: 40,
                marginBottom: 40,
                marginLeft: 20,
                marginRight: 20,
                defaultHeaderId: 'header',
            },
            drawings: { a: floating },
            drawingsOrder: ['a'],
        });
        onTestFinished(() => univer.dispose());

        const skeletonManager = render.with(DocSkeletonManagerService);
        const viewModel = skeletonManager.getViewModel();
        viewModel.reset(model);
        const documents = new Documents('doc-main', skeletonManager.getSkeleton(), { pageMarginTop: 20, pageMarginLeft: 0 });
        documents.resize(300, 400);
        render.mainComponent = documents;
        render.scene.addObject(documents);
        new Viewport('viewMain', render.scene, { left: 0, top: 0, width: 300, height: 400, active: true }).resetCanvasSizeAndUpdateScroll();
        skeletonManager.recalculate();

        const recalcSub = commands.onCommandExecuted((cmd) => {
            if (cmd.id === RichTextEditingMutation.id) skeletonManager.recalculate();
        });
        const refreshSub = selections.refreshSelection$.subscribe((e) => {
            if (e?.unitId === unitId) selectionRender.replaceDocRanges(e.docRanges, e.isEditing, e.options);
        });
        const innerSub = selectionRender.textSelectionInner$.subscribe((e) => {
            if (e != null) selections.__replaceTextRangesWithNoRefresh(e, { unitId, subUnitId: unitId });
        });
        onTestFinished(() => {
            recalcSub.dispose();
            refreshSub.unsubscribe();
            innerSub.unsubscribe();
        });

        const transformer = render.scene.getTransformerByCreate();
        const floatingShape = new Rect('floating-drawing-shape', { left: 10, top: 10, width: 20, height: 20 });
        render.scene.addObject(floatingShape);
        const clearSelectedObjects = vi.spyOn(transformer, 'clearSelectedObjects');
        const target = { unitId, subUnitId: unitId };
        const transformFloating = (offset: number, segmentId: string, posOffsetH: number) =>
            commands.executeCommand<ITransformNonInlineDrawingParams>(ITransformNonInlineDrawingCommand.id, {
                unitId,
                subUnitId: unitId,
                drawing: floating,
                offset,
                segmentId,
                segmentPage: 0,
                docTransform: {
                    ...floating.docTransform,
                    positionH: { ...floating.docTransform.positionH, posOffset: posOffsetH },
                },
            });
        const expectFloatingArea = (editArea: DocumentEditArea, segmentId: string, startOffset: number) => {
            expect(viewModel.getEditArea()).toBe(editArea);
            expect(selectionRender.currentSegment.id).toBe(segmentId);
            expect(selections.getActiveTextRange()).toMatchObject({
                segmentId,
                startOffset,
                endOffset: startOffset + 1,
                style: FLOATING_DRAWING_SELECTION_STYLE,
            });
        };

        // Focus floating drawing in body with transparent anchor range and active transformer control.
        selections.replaceDocRanges([{
            startOffset: 10,
            endOffset: 11,
            segmentId: '',
            style: FLOATING_DRAWING_SELECTION_STYLE,
        }], target, true, { clearTransformer: false });
        transformer.setSelectedControl(floatingShape);
        clearSelectedObjects.mockClear();

        // 1. Body -> Header cross-segment drag must not jump back to body when delayed refreshSelection() fires.
        expect(await transformFloating(2, 'header', 80)).toBe(true);
        await Promise.resolve();
        selections.refreshSelection(target);
        expectFloatingArea(DocumentEditArea.HEADER, 'header', 2);
        expect(clearSelectedObjects).not.toHaveBeenCalled();
        expect(transformer.getSelectedObjectMap().has(floatingShape.oKey)).toBe(true);
        expect(selections.getSelectionInfo(target)?.options?.clearTransformer).toBeUndefined();

        // 2. Header -> Body cross-segment drag stays in body after delayed refreshSelection() and preserves handles.
        expect(await transformFloating(3, '', 120)).toBe(true);
        await Promise.resolve();
        selections.refreshSelection(target);
        expectFloatingArea(DocumentEditArea.BODY, '', 3);
        expect(clearSelectedObjects).not.toHaveBeenCalled();
        expect(transformer.getSelectedObjectMap().has(floatingShape.oKey)).toBe(true);

        // 3. Same-segment anchor move updates logical offset (adjusted for forward move) while keeping transparent style.
        expect(await transformFloating(8, '', 160)).toBe(true);
        await Promise.resolve();
        selections.refreshSelection(target);
        expectFloatingArea(DocumentEditArea.BODY, '', 7);
        expect(clearSelectedObjects).not.toHaveBeenCalled();

        // 4. Undo back to body offset 3, then Undo across segments back to header offset 2 (clears unrelated handles).
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        await Promise.resolve();
        expectFloatingArea(DocumentEditArea.BODY, '', 3);

        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        await Promise.resolve();
        expectFloatingArea(DocumentEditArea.HEADER, 'header', 2);
        expect(clearSelectedObjects).toHaveBeenCalledTimes(1);
        expect(transformer.getSelectedObjectMap().size).toBe(0);

        // 5. Redo across segments back to body offset 3 also clears unrelated handles (no clearTransformer leak).
        transformer.setSelectedControl(floatingShape);
        clearSelectedObjects.mockClear();
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        await Promise.resolve();
        expectFloatingArea(DocumentEditArea.BODY, '', 3);
        expect(clearSelectedObjects).toHaveBeenCalledTimes(1);
        expect(transformer.getSelectedObjectMap().size).toBe(0);
    });
});

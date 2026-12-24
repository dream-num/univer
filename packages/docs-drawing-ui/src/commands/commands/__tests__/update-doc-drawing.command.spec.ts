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

import type { IDocumentBody, IDocumentData } from '@univerjs/core';
import type { ISuccinctDocRangeParam } from '@univerjs/engine-render';
import {
    BooleanNumber,
    CustomRangeType,
    DocumentFlavor,
    ICommandService,
    IUndoRedoService,
    PositionedObjectLayoutType,
    RedoCommand,
    Tools,
    UndoCommand,
} from '@univerjs/core';
import {
    DocSelectionManagerService,
    DocSkeletonManagerService,
    DocStateChangeManagerService,
    InsertTextCommand,
    RichTextEditingMutation,
    SetTextSelectionsOperation,
} from '@univerjs/docs';
import { DocSelectionRenderService } from '@univerjs/docs-ui';
import { DocumentEditArea, Documents, Rect, Viewport } from '@univerjs/engine-render';
import { DesktopLayoutService, ILayoutService } from '@univerjs/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IMoveInlineDrawingParams, ITransformNonInlineDrawingParams } from '../update-doc-drawing.command';
import { createDocDrawing, createDocDrawingTestBed } from '../../../__tests__/create-doc-drawing-test-bed';
import { DocRefreshDrawingsService } from '../../../services/doc-refresh-drawings.service';
import { FLOATING_DRAWING_SELECTION_STYLE } from '../../../utils/drawing-text-anchor';
import { IMoveInlineDrawingCommand, ITransformNonInlineDrawingCommand } from '../update-doc-drawing.command';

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
                segmentPage: 0,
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

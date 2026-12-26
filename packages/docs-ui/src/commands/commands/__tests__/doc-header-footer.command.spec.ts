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
import type { ISuccinctDocRangeParam, RenderUnit } from '@univerjs/engine-render';
import {
    DocumentFlavor,
    ICommandService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    CreateHeaderFooterCommand,
    DocLayoutExecutorService,
    DocSelectionManagerService,
    DocSkeletonManagerService,
    DocStateChangeManagerService,
    DocStateEmitService,
    InsertTextCommand,
    RichTextEditingMutation,
    SetTextSelectionsOperation,
} from '@univerjs/docs';
import {
    CanvasColorService,
    DocumentEditArea,
    Documents,
    ICanvasColorService,
    IRenderManagerService,
    RenderManagerService,
} from '@univerjs/engine-render';
import {
    ContextMenuHostService,
    DesktopLayoutService,
    DesktopRibbonService,
    DesktopSidebarService,
    IContextMenuHostService,
    ILayoutService,
    IMenuManagerService,
    IRibbonService,
    ISidebarService,
    MenuManagerService,
} from '@univerjs/ui';
import { firstValueFrom } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deferInitialLayout } from '../../../__tests__/deferred-layout';
import enUS from '../../../locale/en-US';
import { headerFooterRibbonSchema } from '../../../menu/header-footer-ribbon';
import { DocSelectionRenderService } from '../../../services/selection/doc-selection-render.service';
import { DOC_HEADER_FOOTER_RIBBON_TAB } from '../../../views/header-footer/panel/component-name';
import { SidebarDocHeaderFooterPanelOperation } from '../../operations/doc-header-footer-panel.operation';
import { DocHeaderFooterRibbonOperation } from '../../operations/doc-header-footer-ribbon.operation';
import {
    CloseHeaderFooterCommand,
    CoreHeaderFooterCommand,
    OpenHeaderFooterPanelCommand,
} from '../doc-header-footer.command';

const cleanups: Array<() => void> = [];
afterEach(() => cleanups.splice(0).reverse().forEach((dispose) => dispose()));

function attachDocRender(
    injector: ReturnType<Univer['__getInjector']>,
    unitId: string,
    onRefresh?: (ranges: ISuccinctDocRangeParam[]) => void,
    initialLayout = true
) {
    const render = injector.get(IRenderManagerService).createRender(unitId) as RenderUnit;
    render.deactivate();
    render.addRenderDependencies([[DocSkeletonManagerService]]);
    const skeletonManager = render.with(DocSkeletonManagerService);
    const documents = new Documents(unitId, skeletonManager.getSkeleton());
    render.mainComponent = documents;
    render.scene.addObject(documents);
    render.addRenderDependencies([[DocSelectionRenderService]]);
    if (initialLayout) {
        skeletonManager.recalculate();
    }
    const selectionRenderService = render.with(DocSelectionRenderService);
    const selectionManager = injector.get(DocSelectionManagerService);
    const subscription = selectionManager.refreshSelection$.subscribe((event) => {
        if (event && event.unitId === unitId) {
            onRefresh?.(event.docRanges);
            selectionRenderService.replaceDocRanges(event.docRanges, event.isEditing, event.options);
        }
    });
    const innerSub = selectionRenderService.textSelectionInner$.subscribe((params) => {
        if (params != null) {
            selectionManager.__replaceTextRangesWithNoRefresh(params, { unitId, subUnitId: unitId });
        }
    });
    cleanups.push(() => {
        subscription.unsubscribe();
        innerSub.unsubscribe();
    });
    return { render, skeletonManager, selectionRenderService };
}

function createTestBed(existingHeader = true, flavor = DocumentFlavor.TRADITIONAL, deferredSidebar = false) {
    const univer = new Univer();
    cleanups.push(() => univer.dispose());
    const injector = univer.__getInjector();
    injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
    injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
    injector.add([ILayoutService, { useClass: DesktopLayoutService }]);
    injector.add([IMenuManagerService, { useClass: MenuManagerService }]);
    injector.add([IRibbonService, { useClass: DesktopRibbonService }]);
    injector.add([DocSelectionManagerService]);
    injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
    injector.add([ISidebarService, { useClass: DesktopSidebarService }]);
    injector.add([DocLayoutExecutorService]);
    injector.add([DocStateEmitService]);
    injector.add([DocStateChangeManagerService]);
    injector.get(IMenuManagerService).mergeMenu(headerFooterRibbonSchema);
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: enUS });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    const deferredLayout = deferredSidebar ? deferInitialLayout(injector.get(DocLayoutExecutorService)) : undefined;
    const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
        id: 'open-header-doc',
        body: {
            dataStream: 'Body\r\n',
            textRuns: [],
            paragraphs: [{ paragraphId: 'body', startIndex: 4 }],
        },
        headers: existingHeader
            ? { header: { headerId: 'header', body: {
                dataStream: 'Page \r\n',
                textRuns: [],
                paragraphs: [{ paragraphId: 'header-p', startIndex: 5 }],
            } } }
            : {},
        notes: {
            'note-1': {
                noteId: 'note-1',
                type: 'footnote',
                body: {
                    dataStream: 'Note\r\n',
                    textRuns: [],
                    paragraphs: [{ paragraphId: 'note-p', startIndex: 4 }],
                },
            },
        },
        documentStyle: {
            documentFlavor: flavor,
            defaultHeaderId: existingHeader ? 'header' : undefined,
            pageSize: { width: 300, height: 400 },
            marginTop: 40,
        },
    });
    injector.get(IUniverInstanceService).focusUnit(model.getUnitId());
    const state = { ranges: [] as ISuccinctDocRangeParam[] };
    const { render, skeletonManager, selectionRenderService } = attachDocRender(
        injector,
        model.getUnitId(),
        (ranges) => { state.ranges = ranges; },
        !deferredSidebar
    );
    deferredLayout?.dispose();
    const commands = injector.get(ICommandService);
    for (const command of [OpenHeaderFooterPanelCommand, CoreHeaderFooterCommand, CreateHeaderFooterCommand, InsertTextCommand, RichTextEditingMutation, SetTextSelectionsOperation, CloseHeaderFooterCommand, deferredSidebar ? SidebarDocHeaderFooterPanelOperation : DocHeaderFooterRibbonOperation]) {
        commands.registerCommand(command);
    }
    let layoutPaused = false;
    const pauseAsyncLayout = () => {
        layoutPaused = true;
        const skeleton = skeletonManager.getSkeleton();
        skeleton.beginExternalLayout({ reason: 'edit' });
        return () => {
            layoutPaused = false;
            skeleton.cancelExternalLayout();
            skeletonManager.requestLayout();
        };
    };
    const commandSub = commands.onCommandExecuted((command) => {
        if (command.id === RichTextEditingMutation.id && !layoutPaused) {
            skeletonManager.getSkeleton().calculate();
            if (selectionRenderService.hasPendingSelection) {
                injector.get(DocSelectionManagerService).refreshSelection({ unitId: model.getUnitId(), subUnitId: model.getUnitId() });
            }
        }
    });
    cleanups.push(() => commandSub.dispose());
    return { model, commands, render, skeletonManager, selectionRenderService, injector, state, pauseAsyncLayout };
}

describe('header/footer editing commands', () => {
    it.each([true, false])('opens the contextual ribbon and selects the header (existing=%s)', async (existing) => {
        const { model, commands, render, skeletonManager, injector, state } = createTestBed(existing);
        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id)).toBe(true);
        const segmentId = model.getSnapshot().documentStyle.defaultHeaderId;
        expect(segmentId).toBeTruthy();
        expect(model.getSelfOrHeaderFooterModel(segmentId)).toBeDefined();
        expect(render.with(DocSelectionRenderService).getSegment()).toBe(segmentId);
        expect(render.with(DocSelectionRenderService).getSegmentPage()).toBe(0);
        expect(skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.HEADER);
        expect(state.ranges).toEqual([expect.objectContaining({
            startOffset: 0,
            endOffset: 0,
            segmentId,
            segmentPage: 0,
        })]);
        expect((await firstValueFrom(injector.get(IRibbonService).ribbon$)).map((tab) => tab.key))
            .toContain(DOC_HEADER_FOOTER_RIBBON_TAB);
    });

    it('rolls back header editing when a modern document refuses header creation', async () => {
        const { commands, render, skeletonManager } = createTestBed(false, DocumentFlavor.MODERN);
        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id)).toBe(false);
        expect(render.with(DocSelectionRenderService).getSegment()).toBe('');
        expect(render.with(DocSelectionRenderService).getSegmentPage()).toBe(-1);
        expect(skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.BODY);
    });

    it('returns to the body without repaginating already-published pages', async () => {
        const { commands, skeletonManager, injector, state } = createTestBed();
        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id)).toBe(true);
        const skeleton = skeletonManager.getSkeleton();
        const pages = skeleton.getSkeletonData()!.pages;
        const calculate = vi.spyOn(skeleton, 'calculate');
        expect(await commands.executeCommand(CloseHeaderFooterCommand.id)).toBe(true);
        expect(skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.BODY);
        expect(skeleton.getSkeletonData()!.pages).toBe(pages);
        expect(calculate).not.toHaveBeenCalled();
        expect((await firstValueFrom(injector.get(IRibbonService).ribbon$)).map((tab) => tab.key))
            .not
            .toContain(DOC_HEADER_FOOTER_RIBBON_TAB);
        expect(state.ranges).toEqual([expect.objectContaining({ startOffset: 0, endOffset: 0 })]);
    });

    it('closes a header before initial page publication, clears drawing focus and restores a body cursor', async () => {
        const { model, render, commands, skeletonManager, selectionRenderService, injector, state } =
            createTestBed(true, DocumentFlavor.TRADITIONAL, true);
        const sidebar = injector.get(ISidebarService);
        sidebar.open({ visible: true });
        selectionRenderService.currentSegment.switchToSegment('header', 0);
        const clear = vi.spyOn(render.scene.getTransformerByCreate(), 'clearSelectedObjects');
        const dirty = vi.spyOn(render.mainComponent!, 'makeDirty');
        expect(skeletonManager.getSkeleton().getSkeletonData()?.pages.length ?? 0).toBe(0);

        expect(await commands.executeCommand(CloseHeaderFooterCommand.id, { unitId: model.getUnitId() })).toBe(true);
        expect(clear).toHaveBeenCalled();
        expect(dirty).toHaveBeenCalledWith(true);
        expect(skeletonManager.getSkeleton().getSkeletonData()?.pages.length).toBe(1);
        expect(selectionRenderService.currentSegment.state).toMatchObject({ id: '', page: -1 });
        expect(skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.BODY);
        expect(state.ranges).toEqual([expect.objectContaining({ startOffset: 0, endOffset: 0, segmentId: '' })]);
        expect(sidebar.visible).toBe(false);
    });

    it('closes footer editing in the current document when the shortcut supplies no unit id', async () => {
        const { commands, skeletonManager, selectionRenderService } = createTestBed();
        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id, { editArea: DocumentEditArea.FOOTER })).toBe(true);
        expect(selectionRenderService.currentSegment.isFooter).toBe(true);
        expect(await commands.executeCommand(CloseHeaderFooterCommand.id)).toBe(true);
        expect(skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.BODY);
    });

    it('keeps the active body cursor when the close shortcut is inapplicable', async () => {
        const { commands, injector } = createTestBed();
        const selections = injector.get(DocSelectionManagerService);
        selections.replaceDocRanges([{ startOffset: 2, endOffset: 2, segmentId: '' }]);
        expect(await commands.executeCommand(CloseHeaderFooterCommand.id)).toBe(false);
        expect(selections.getActiveTextRange()).toMatchObject({ startOffset: 2, endOffset: 2, segmentId: '' });
    });

    it('keeps render segment pending while async layout has not materialized a newly created footer and commits once ready', async () => {
        const { model, commands, skeletonManager, selectionRenderService, injector, pauseAsyncLayout } = createTestBed(true);
        const selectionManager = injector.get(DocSelectionManagerService);
        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id, { editArea: DocumentEditArea.HEADER })).toBe(true);
        expect(selectionRenderService.currentSegment.id).toBe('header');

        const resumeLayout = pauseAsyncLayout();
        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id, { editArea: DocumentEditArea.FOOTER })).toBe(true);
        const footerId = model.getSnapshot().documentStyle.defaultFooterId;
        expect(footerId).toBeTruthy();

        // Logical selection targets the new footer while render segment stays on the committed header without bypassing preflight.
        expect(selectionRenderService.hasPendingSelection).toBe(true);
        expect(selectionManager.getSelectionInfo({ unitId: model.getUnitId(), subUnitId: model.getUnitId() }))
            .toMatchObject({ segmentId: footerId, segmentPage: 0 });
        expect(selectionRenderService.currentSegment.id).toBe('header');

        // Once async layout completes and refreshes, render segment commits atomically to the new footer.
        resumeLayout();
        selectionManager.refreshSelection({ unitId: model.getUnitId(), subUnitId: model.getUnitId() });
        expect(selectionRenderService.hasPendingSelection).toBe(false);
        expect(selectionRenderService.currentSegment.id).toBe(footerId);
        expect(selectionRenderService.currentSegment.isFooter).toBe(true);
        expect(skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.FOOTER);
    });

    it('isolates closing a background document header from the focused document and guards stale body microtasks', async () => {
        const { model: docA, commands, render: renderA, skeletonManager: skeletonA, selectionRenderService: selectionA, injector } = createTestBed(true);
        const univer = injector.get(IUniverInstanceService);
        const docB = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
            id: 'foreground-doc',
            body: { dataStream: 'Foreground\r\n', textRuns: [], paragraphs: [{ paragraphId: 'fg-p', startIndex: 10 }] },
            headers: {
                'header-b': {
                    headerId: 'header-b',
                    body: { dataStream: 'Header B\r\n', textRuns: [], paragraphs: [{ paragraphId: 'hb-p', startIndex: 8 }] },
                },
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                defaultHeaderId: 'header-b',
                pageSize: { width: 300, height: 400 },
                marginTop: 40,
            },
        });
        const { selectionRenderService: selectionB } = attachDocRender(injector, docB.getUnitId());
        const selectionManager = injector.get(DocSelectionManagerService);

        // Enter header on Doc A, then switch focus to Doc B and open Doc B's header ribbon at offset 3.
        univer.setCurrentUnitForType(docA.getUnitId());
        univer.focusUnit(docA.getUnitId());
        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id)).toBe(true);
        expect(selectionA.currentSegment.id).toBe('header');
        univer.setCurrentUnitForType(docB.getUnitId());
        univer.focusUnit(docB.getUnitId());
        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id)).toBe(true);
        selectionManager.replaceDocRanges([{
            startOffset: 3,
            endOffset: 3,
            collapsed: true,
            segmentId: 'header-b',
            segmentPage: 0,
        }], { unitId: docB.getUnitId(), subUnitId: docB.getUnitId() });
        expect(selectionB.currentSegment.id).toBe('header-b');

        // Closing background Doc A must leave Doc B's selection, segment, and global ribbon completely untouched.
        expect(await commands.executeCommand(CloseHeaderFooterCommand.id, { unitId: docA.getUnitId() })).toBe(true);
        await Promise.resolve();
        expect(selectionA.currentSegment.isBody).toBe(true);
        expect(skeletonA.getViewModel().getEditArea()).toBe(DocumentEditArea.BODY);
        expect(selectionB.currentSegment.id).toBe('header-b');
        expect(selectionManager.getSelectionInfo({ unitId: docB.getUnitId(), subUnitId: docB.getUnitId() })?.textRanges[0])
            .toMatchObject({ startOffset: 3, endOffset: 3, segmentId: 'header-b' });
        expect((await firstValueFrom(injector.get(IRibbonService).ribbon$)).map((tab) => tab.key))
            .toContain(DOC_HEADER_FOOTER_RIBBON_TAB);

        // Stale microtask guard: placing an explicit body selection before the microtask flushes must not be overwritten to offset 0.
        univer.setCurrentUnitForType(docA.getUnitId());
        univer.focusUnit(docA.getUnitId());
        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id)).toBe(true);
        expect(renderA.with(DocSelectionRenderService).currentSegment.id).toBe('header');
        const closePromise = commands.executeCommand(CloseHeaderFooterCommand.id, { unitId: docA.getUnitId() });
        selectionManager.replaceDocRanges([{
            startOffset: 2,
            endOffset: 2,
            collapsed: true,
            segmentId: '',
        }], { unitId: docA.getUnitId(), subUnitId: docA.getUnitId() });
        await closePromise;
        await Promise.resolve();
        expect(selectionManager.getSelectionInfo({ unitId: docA.getUnitId(), subUnitId: docA.getUnitId() })?.textRanges[0])
            .toMatchObject({ startOffset: 2, endOffset: 2, segmentId: '' });
    });

    it('closes a newly created header still pending async layout so subsequent text writes to body, without cancelling body or note pending selections (F1)', async () => {
        const { model, commands, skeletonManager, selectionRenderService, injector, pauseAsyncLayout } = createTestBed(false);
        const selectionManager = injector.get(DocSelectionManagerService);
        const unitId = model.getUnitId();
        const target = { unitId, subUnitId: unitId };
        const skeleton = skeletonManager.getSkeleton();

        // 1. Create header while async layout is paused -> canvas stays BODY, logical selection is pending on new header.
        const resumeLayout = pauseAsyncLayout();
        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id, { editArea: DocumentEditArea.HEADER })).toBe(true);
        const headerId = model.getSnapshot().documentStyle.defaultHeaderId!;
        expect(headerId).toBeTruthy();
        expect(skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.BODY);
        expect(selectionRenderService.hasPendingSelection).toBe(true);
        expect(selectionRenderService.getPendingSegmentId()).toBe(headerId);

        // Close before layout completes -> cancels pending header switch and restores body caret.
        expect(await commands.executeCommand(CloseHeaderFooterCommand.id)).toBe(true);
        await Promise.resolve();
        expect(selectionRenderService.hasPendingSelection).toBe(false);
        expect(selectionRenderService.getPendingSegmentId()).toBeNull();
        expect(selectionRenderService.currentSegment.isBody).toBe(true);

        const bodyRange = selectionManager.getActiveTextRange();
        expect(bodyRange).toMatchObject({ segmentId: '', startOffset: 0, endOffset: 0 });
        expect(await commands.executeCommand(InsertTextCommand.id, {
            unitId,
            body: { dataStream: 'X' },
            range: bodyRange!,
            segmentId: bodyRange!.segmentId,
        })).toBe(true);
        expect(model.getSnapshot().body?.dataStream).toBe('XBody\r\n');
        expect(model.getSnapshot().headers?.[headerId]?.body?.dataStream).toBe('\r\n');

        // Resuming layout after close must stay on body and never snap back to the cancelled header.
        resumeLayout();
        selectionManager.refreshSelection(target);
        expect(selectionRenderService.currentSegment.isBody).toBe(true);
        expect(skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.BODY);

        // 2. Contrast check: pending footer NOT closed still routes subsequent input to the footer once active.
        const resumeFooterLayout = pauseAsyncLayout();
        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id, { editArea: DocumentEditArea.FOOTER })).toBe(true);
        const footerId = model.getSnapshot().documentStyle.defaultFooterId!;
        const pendingFooterRange = selectionManager.getActiveTextRange();
        expect(pendingFooterRange).toMatchObject({ segmentId: footerId, startOffset: 0, endOffset: 0 });
        expect(await commands.executeCommand(InsertTextCommand.id, {
            unitId,
            body: { dataStream: 'F' },
            range: pendingFooterRange!,
            segmentId: pendingFooterRange!.segmentId,
        })).toBe(true);
        expect(model.getSnapshot().footers?.[footerId]?.body?.dataStream).toBe('F\r\n');
        resumeFooterLayout();
        expect(await commands.executeCommand(CloseHeaderFooterCommand.id)).toBe(true);
        await Promise.resolve();

        // 3. Pending selection targeting body ('') or footnote ('note-1') must NOT trigger CloseHeaderFooterCommand.
        skeleton.beginExternalLayout({ reason: 'edit' });
        for (const nonHeaderFooterSegmentId of ['', 'note-1']) {
            selectionManager.replaceSelectionInfoWithoutRefresh({
                ...selectionManager.getSelectionInfo(target)!,
                segmentId: nonHeaderFooterSegmentId,
                textRanges: [{
                    startOffset: 0,
                    endOffset: 0,
                    collapsed: true,
                    segmentId: nonHeaderFooterSegmentId,
                }],
            }, target);
            selectionManager.refreshSelection(target);
            expect(selectionRenderService.hasPendingSelection).toBe(true);
            expect(selectionRenderService.getPendingSegmentId()).toBe(nonHeaderFooterSegmentId);
            expect(await commands.executeCommand(CloseHeaderFooterCommand.id)).toBe(false);
            expect(selectionRenderService.hasPendingSelection).toBe(true);
        }
        skeleton.cancelExternalLayout();
    });
});

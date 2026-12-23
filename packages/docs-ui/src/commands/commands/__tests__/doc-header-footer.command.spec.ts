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
    DesktopLayoutService,
    DesktopRibbonService,
    ILayoutService,
    IMenuManagerService,
    IRibbonService,
    MenuManagerService,
} from '@univerjs/ui';
import { firstValueFrom } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import enUS from '../../../locale/en-US';
import { headerFooterRibbonSchema } from '../../../menu/header-footer-ribbon';
import { DocSelectionRenderService } from '../../../services/selection/doc-selection-render.service';
import { DOC_HEADER_FOOTER_RIBBON_TAB } from '../../../views/header-footer/panel/component-name';
import { DocHeaderFooterRibbonOperation } from '../../operations/doc-header-footer-ribbon.operation';
import {
    CloseHeaderFooterCommand,
    CoreHeaderFooterCommand,
    OpenHeaderFooterPanelCommand,
} from '../doc-header-footer.command';

const cleanups: Array<() => void> = [];
afterEach(() => cleanups.splice(0).reverse().forEach((dispose) => dispose()));

function createTestBed(existingHeader = true, flavor = DocumentFlavor.TRADITIONAL) {
    const univer = new Univer();
    cleanups.push(() => univer.dispose());
    const injector = univer.__getInjector();
    injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
    injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
    injector.add([ILayoutService, { useClass: DesktopLayoutService }]);
    injector.add([IMenuManagerService, { useClass: MenuManagerService }]);
    injector.add([IRibbonService, { useClass: DesktopRibbonService }]);
    injector.add([DocSelectionManagerService]);
    injector.add([DocLayoutExecutorService]);
    injector.add([DocStateEmitService]);
    injector.add([DocStateChangeManagerService]);
    injector.get(IMenuManagerService).mergeMenu(headerFooterRibbonSchema);
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: enUS });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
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
        documentStyle: {
            documentFlavor: flavor,
            defaultHeaderId: existingHeader ? 'header' : undefined,
            pageSize: { width: 300, height: 400 },
            marginTop: 40,
        },
    });
    injector.get(IUniverInstanceService).focusUnit(model.getUnitId());
    const render = injector.get(IRenderManagerService).createRender(model.getUnitId()) as RenderUnit;
    render.deactivate();
    render.addRenderDependencies([[DocSkeletonManagerService]]);
    const skeletonManager = render.with(DocSkeletonManagerService);
    const documents = new Documents(model.getUnitId(), skeletonManager.getSkeleton());
    render.mainComponent = documents;
    render.scene.addObject(documents);
    render.addRenderDependencies([[DocSelectionRenderService]]);
    skeletonManager.getSkeleton().calculate();
    const selectionRenderService = render.with(DocSelectionRenderService);
    const commands = injector.get(ICommandService);
    for (const command of [OpenHeaderFooterPanelCommand, CoreHeaderFooterCommand, CreateHeaderFooterCommand, RichTextEditingMutation, SetTextSelectionsOperation, CloseHeaderFooterCommand, DocHeaderFooterRibbonOperation]) {
        commands.registerCommand(command);
    }
    const state = { ranges: [] as ISuccinctDocRangeParam[] };
    const subscription = injector.get(DocSelectionManagerService).refreshSelection$.subscribe((event) => {
        if (event && event.unitId === model.getUnitId()) {
            state.ranges = event.docRanges;
            selectionRenderService.replaceDocRanges(event.docRanges, event.isEditing, event.options);
        }
    });
    const commandSub = commands.onCommandExecuted((command) => {
        if (command.id === RichTextEditingMutation.id) {
            skeletonManager.getSkeleton().calculate();
            if (selectionRenderService.hasPendingSelection) {
                injector.get(DocSelectionManagerService).refreshSelection({ unitId: model.getUnitId(), subUnitId: model.getUnitId() });
            }
        }
    });
    const innerSub = selectionRenderService.textSelectionInner$.subscribe((params) => {
        if (params != null) {
            injector.get(DocSelectionManagerService).__replaceTextRangesWithNoRefresh(params, {
                unitId: model.getUnitId(),
                subUnitId: model.getUnitId(),
            });
        }
    });
    cleanups.push(() => {
        subscription.unsubscribe();
        commandSub.dispose();
        innerSub.unsubscribe();
    });
    return { model, commands, render, skeletonManager, selectionRenderService, injector, state };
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

    it('keeps render segment pending while async layout has not materialized a newly created footer and commits once ready', async () => {
        const { model, commands, skeletonManager, selectionRenderService, injector } = createTestBed(true);
        const selectionManager = injector.get(DocSelectionManagerService);
        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id, { editArea: DocumentEditArea.HEADER })).toBe(true);
        expect(selectionRenderService.currentSegment.id).toBe('header');

        // Simulate async Worker layout: block synchronous skeleton recalculation during mutation.
        const skeleton = skeletonManager.getSkeleton();
        const calculateSpy = vi.spyOn(skeleton, 'calculate').mockImplementation(() => undefined);
        const progressSpy = vi.spyOn(skeleton, 'getLayoutProgress').mockReturnValue({
            reason: 'edit',
            mode: 'paginated',
            pageCount: 1,
            publishedPageCount: 1,
            estimatedPageCount: 1,
            processedBlockCount: 0,
            totalBlockCount: 1,
            anchorReady: false,
            complete: false,
            cancelled: false,
        } as never);

        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id, { editArea: DocumentEditArea.FOOTER })).toBe(true);
        const footerId = model.getSnapshot().documentStyle.defaultFooterId;
        expect(footerId).toBeTruthy();

        // Logical selection targets the new footer while render segment stays on the committed header without bypassing preflight.
        expect(selectionRenderService.hasPendingSelection).toBe(true);
        expect(selectionManager.getSelectionInfo({ unitId: model.getUnitId(), subUnitId: model.getUnitId() }))
            .toMatchObject({ segmentId: footerId, segmentPage: 0 });
        expect(selectionRenderService.currentSegment.id).toBe('header');

        // Once async layout completes and refreshes, render segment commits atomically to the new footer.
        calculateSpy.mockRestore();
        progressSpy.mockRestore();
        skeleton.calculate();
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
        const renderB = injector.get(IRenderManagerService).createRender(docB.getUnitId()) as RenderUnit;
        renderB.deactivate();
        renderB.addRenderDependencies([[DocSkeletonManagerService]]);
        const skeletonB = renderB.with(DocSkeletonManagerService);
        const docsB = new Documents(docB.getUnitId(), skeletonB.getSkeleton());
        renderB.mainComponent = docsB;
        renderB.scene.addObject(docsB);
        renderB.addRenderDependencies([[DocSelectionRenderService]]);
        skeletonB.getSkeleton().calculate();
        const selectionB = renderB.with(DocSelectionRenderService);
        const selectionManager = injector.get(DocSelectionManagerService);
        const subB = selectionManager.refreshSelection$.subscribe((event) => {
            if (event && event.unitId === docB.getUnitId()) {
                selectionB.replaceDocRanges(event.docRanges, event.isEditing, event.options);
            }
        });
        const innerSubB = selectionB.textSelectionInner$.subscribe((params) => {
            if (params != null) {
                selectionManager.__replaceTextRangesWithNoRefresh(params, { unitId: docB.getUnitId(), subUnitId: docB.getUnitId() });
            }
        });
        cleanups.push(() => {
            subB.unsubscribe();
            innerSubB.unsubscribe();
        });

        // Enter header on Doc A, then switch focus to Doc B and enter header-b at offset 3.
        univer.setCurrentUnitForType(docA.getUnitId());
        univer.focusUnit(docA.getUnitId());
        expect(await commands.executeCommand(OpenHeaderFooterPanelCommand.id)).toBe(true);
        expect(selectionA.currentSegment.id).toBe('header');
        univer.setCurrentUnitForType(docB.getUnitId());
        univer.focusUnit(docB.getUnitId());
        selectionManager.replaceDocRanges([{
            startOffset: 3,
            endOffset: 3,
            collapsed: true,
            segmentId: 'header-b',
            segmentPage: 0,
        }], { unitId: docB.getUnitId(), subUnitId: docB.getUnitId() });
        expect(selectionB.currentSegment.id).toBe('header-b');

        // Closing background Doc A must leave Doc B's selection and segment completely untouched.
        expect(await commands.executeCommand(CloseHeaderFooterCommand.id, { unitId: docA.getUnitId() })).toBe(true);
        await Promise.resolve();
        expect(selectionA.currentSegment.isBody).toBe(true);
        expect(skeletonA.getViewModel().getEditArea()).toBe(DocumentEditArea.BODY);
        expect(selectionB.currentSegment.id).toBe('header-b');
        expect(selectionManager.getSelectionInfo({ unitId: docB.getUnitId(), subUnitId: docB.getUnitId() })?.textRanges[0])
            .toMatchObject({ startOffset: 3, endOffset: 3, segmentId: 'header-b' });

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
});

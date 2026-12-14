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

import type { IDocumentData } from '@univerjs/core';
import type { IDocLayoutExecutor } from '@univerjs/docs';
import type { DocBackground, Documents, IPointerEvent, RenderUnit } from '@univerjs/engine-render';
import {
    BooleanNumber,
    CustomRangeType,
    DataStreamTreeTokenType,
    DocumentDataModel,
    DocumentFlavor,
    DrawingTypeEnum,
    HorizontalAlign,
    ICommandService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    NamedStyleType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    SectionType,
    SpacingRule,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    DocLayoutExecutorService,
    DocLayoutExecutorType,
    DocLayoutSessionStatus,
    DocSelectionManagerService,
    DocSkeletonManagerService,
    DocStateEmitService,
    InsertTextCommand,
    RichTextEditingMutation,
    SetHeadingCollapsedCommand,
    SetTextSelectionsOperation,
} from '@univerjs/docs';
import {
    CanvasColorService,
    FontCache,
    ICanvasColorService,
    IRenderManagerService,
    PageLayoutType,
    registerDocumentReferenceLayoutResolver,
    RenderManagerService,
} from '@univerjs/engine-render';
import { DocumentLayoutSession } from '@univerjs/engine-render/worker';
import { CanvasPopupService, ContextMenuService, ICanvasPopupService, IContextMenuService, ILayoutService } from '@univerjs/ui';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOCS_VIEW_KEY, VIEWPORT_KEY } from '../../../basics/docs-view-key';
import { AfterSpaceCommand } from '../../../commands/commands/auto-format.command';
import { BreakLineCommand } from '../../../commands/commands/break-line.command';
import { IMEInputCommand } from '../../../commands/commands/ime-input.command';
import { DocAutoFormatService } from '../../../services/doc-auto-format.service';
import { DocIMEInputManagerService } from '../../../services/doc-ime-input-manager.service';
import { DocLayoutCoordinatorService } from '../../../services/doc-layout-coordinator.service';
import { DocLayoutInteractionService } from '../../../services/doc-layout-interaction.service';
import { DocMenuStyleService } from '../../../services/doc-menu-style.service';
import { DocMobileElementMenuService } from '../../../services/doc-mobile-element-menu.service';
import { DocPageLayoutService } from '../../../services/doc-page-layout.service';
import { DocCanvasPopManagerService } from '../../../services/doc-popup-manager.service';
import { DocViewScaleService } from '../../../services/doc-view-scale';
import { EditorService, IEditorService } from '../../../services/editor/editor-manager.service';
import { MobileDocSelectionRenderService } from '../../../services/mobile/doc-selection-render.service';
import { MobileDocViewScaleService } from '../../../services/mobile/doc-view-scale';
import { DocSelectionRenderService } from '../../../services/selection/doc-selection-render.service';
import { cursorConvertToTextRange } from '../../../services/selection/text-range';
import { DocBackScrollRenderController } from '../back-scroll.render-controller';
import { DocIMEInputController } from '../doc-ime-input.controller';
import { DocInputController } from '../doc-input.controller';
import { DocSelectionRenderController } from '../doc-selection-render.controller';
import { DocRenderController } from '../doc.render-controller';
import { MobileDocBackScrollRenderController } from '../mobile/back-scroll.render-controller';
import { MobileDocSelectionRenderController } from '../mobile/doc-selection-render.controller';
import { MobileDocRenderController } from '../mobile/doc.render-controller';

function createEditor(paragraphCount = 8, withDrawing = true, workerBeforeLayout = false, documentFlavor = DocumentFlavor.TRADITIONAL, withFootnote = false, mobile = false, renderingFontsReady?: Promise<void>, worker?: Partial<IDocLayoutExecutor>, referenceWorkerId?: string) {
    if (workerBeforeLayout) {
        // Model computation cost separately from fake timers so foreground work yields before Worker handoff.
        let elapsed = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => ++elapsed);
    }
    const univer = new Univer();
    const injector = univer.__getInjector();
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: {} });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    const root = document.createElement('div');
    document.body.appendChild(root);
    injector.add([ILayoutService, { useValue: {
        rootContainerElement: root,
        registerContainerElement: () => ({ dispose() {} }),
    } as unknown as ILayoutService }]);
    injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
    injector.add([ICanvasPopupService, { useClass: CanvasPopupService }]);
    injector.add([IContextMenuService, { useClass: ContextMenuService }]);
    injector.add([DocCanvasPopManagerService]);
    injector.add([DocMobileElementMenuService]);
    injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
    injector.add([DocLayoutExecutorService]);
    // The transport boundary stays pending; the real controller and coordinator
    // must still hand off before Main paginates the entire document.
    const registerWorker = () => injector.get(DocLayoutExecutorService).register({
        type: 'worker',
        renderingFontsReady,
        initialize: () => new Promise<void>(() => {}),
        disposeSession: async () => {},
        ...worker,
    } as unknown as IDocLayoutExecutor);
    let registration = workerBeforeLayout ? registerWorker() : undefined;
    const startWorkerLayout = vi.spyOn(injector.get(DocLayoutExecutorService), 'startLayout');
    injector.add([DocSelectionManagerService]);
    injector.add([DocAutoFormatService]);
    injector.add([DocStateEmitService]);
    injector.add([DocMenuStyleService]);
    injector.add([IEditorService, { useClass: EditorService }]);
    const commands = injector.get(ICommandService);
    [InsertTextCommand, AfterSpaceCommand, BreakLineCommand, IMEInputCommand, RichTextEditingMutation, SetTextSelectionsOperation]
        .forEach((command) => commands.registerCommand(command));
    const firstParagraph = 'Hello world';
    const drawingToken = withDrawing ? DataStreamTreeTokenType.CUSTOM_BLOCK : '';
    const noteStream = `${'Footnote continuation with several words.\r'.repeat(40)}\n`;
    const separator = documentFlavor === DocumentFlavor.MODERN ? '\r\r' : '\r';
    const dataStream = `${firstParagraph}\r${drawingToken}${withFootnote ? '\uFFFC' : ''}${Array.from({ length: paragraphCount }, (_, i) => `Paragraph ${i} has enough words to wrap across several lines.${separator}`).join('')}\n`;
    const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
        id: 'bounded-caret-test',
        // A drawing on the edited page deliberately keeps the conservative
        // deferred path covered, independently of font-specific line wrapping.
        drawings: withDrawing
            ? {
                'inline-drawing': {
                    drawingId: 'inline-drawing',
                    unitId: 'bounded-caret-test',
                    subUnitId: 'bounded-caret-test',
                    drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        size: { width: 30, height: 20 },
                    },
                },
            }
            : {},
        notes: withFootnote
            ? { note: { type: 'footnote' as const, noteId: 'note', body: {
                dataStream: noteStream,
                // Explicit leading guarantees a continuation page independently of mocked glyph advances.
                paragraphs: [...noteStream.matchAll(/\r/g)].map((match, index) => ({
                    startIndex: match.index!,
                    paragraphId: `note-${index}`,
                    paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 24 },
                })),
            } } }
            : undefined,
        body: {
            dataStream,
            customRanges: withFootnote
                ? [{
                    rangeType: CustomRangeType.FOOTNOTE,
                    rangeId: 'note-ref',
                    wholeEntity: true,
                    startIndex: 12,
                    endIndex: 12,
                    properties: { noteId: 'note' },
                }]
                : [],
            customBlocks: withDrawing ? [{ blockId: 'inline-drawing', startIndex: firstParagraph.length + 1 }] : [],
            paragraphs: [...dataStream.matchAll(/\r/g)].map((match, index) => ({
                startIndex: match.index!,
                paragraphId: `paragraph_${index}`,
                paragraphStyle: { horizontalAlign: HorizontalAlign.CENTER },
            })),
            sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'section_test' }],
        },
        documentStyle: {
            ...(workerBeforeLayout ? { autoHyphenation: BooleanNumber.FALSE } : {}),
            documentFlavor,
            pageSize: { width: 300, height: 700 },
            textStyle: { ff: 'Arial', fs: 14 },
            marginLeft: 20,
            marginRight: 20,
            marginTop: 20,
            marginBottom: 20,
        },
    });
    const references = referenceWorkerId && registerDocumentReferenceLayoutResolver(model, {
        workerId: referenceWorkerId,
        hasReferences: () => true,
        project: () => undefined,
    });
    const unitId = model.getUnitId();
    const instances = injector.get(IUniverInstanceService);
    instances.setCurrentUnitForType(unitId);
    instances.focusUnit(unitId);
    const render = injector.get(IRenderManagerService).createRender(unitId) as RenderUnit;
    render.engine.resizeBySize(800, 600);
    render.deactivate();
    render.addRenderDependencies([
        [DocSkeletonManagerService],
        [DocSelectionRenderService, { useClass: mobile ? MobileDocSelectionRenderService : DocSelectionRenderService }],
        [DocViewScaleService, { useClass: mobile ? MobileDocViewScaleService : DocViewScaleService }],
        [DocPageLayoutService],
        [DocLayoutInteractionService],
        [DocRenderController, { useClass: mobile ? MobileDocRenderController : DocRenderController }],
        [DocBackScrollRenderController, { useClass: mobile ? MobileDocBackScrollRenderController : DocBackScrollRenderController }],
        [DocSelectionRenderController, { useClass: mobile ? MobileDocSelectionRenderController : DocSelectionRenderController }],
        [DocInputController],
        [DocIMEInputManagerService],
        [DocIMEInputController],
    ]);
    const selection = render.with(DocSelectionRenderService);
    const selectionManager = injector.get(DocSelectionManagerService);
    const skeletonManager = render.with(DocSkeletonManagerService);
    const skeleton = skeletonManager.getSkeleton();
    if (!workerBeforeLayout) {
        const firstLine = skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines[0];
        expect(firstLine.ed).toBe(firstParagraph.length);
        expect(firstLine.lineHeight).toBeGreaterThan(0);
        expect(skeleton.getSkeletonData()!.pages[0].skeDrawings.size).toBe(withDrawing ? 1 : 0);
    }
    // Worker transport is unavailable in jsdom. Keep it uninitialized so the
    // real Main coordinator must publish the bounded interaction window.
    registration ??= registerWorker();
    if (!workerBeforeLayout) {
        selection.replaceDocRanges([{ startOffset: 5, endOffset: 5 }], true, { shouldFocus: false });
    }
    const input = root.querySelector<HTMLDivElement>('[data-u-comp="editor"]')!;
    return {
        commands,
        input,
        model,
        registration,
        render,
        selection,
        selectionManager,
        skeleton,
        skeletonManager,
        startWorkerLayout,
        unitId,
        dispose(): void {
            if (references) references.dispose();
            registration?.dispose();
            univer.dispose();
            root.remove();
        },
    };
}

describe('DocRenderController bounded input publication', () => {
    it('keeps mobile layout state out of the desktop render controller', () => {
        const desktopSource = readFileSync(resolve(process.cwd(), 'src/controllers/render-controllers/doc.render-controller.ts'), 'utf8');
        const mobilePluginSource = readFileSync(resolve(process.cwd(), 'src/mobile-plugin.ts'), 'utf8');

        expect(desktopSource).not.toContain('MOBILE_DOC_OUTER_MARGIN');
        expect(desktopSource).not.toContain('_mobileModernPageWidth');
        expect(desktopSource).not.toContain('_getMobileModernLayoutOptions');
        expect(desktopSource).not.toContain('_initMobileResponsiveLayout');
        expect(desktopSource).not.toContain('_initResponsiveLayout');
        expect(mobilePluginSource).toContain('[DocRenderController, { useClass: MobileDocRenderController }]');
    });

    it.each([{ fromCollab: true }, { deferReviewLayout: true }])('coalesces review decisions for %j', async (options) => {
        const editor = createEditor(8, false);
        try {
            const render = vi.spyOn(editor.render.with(DocRenderController), 'reRender');
            const decide = () => editor.commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: editor.unitId,
                isSync: true,
                actions: [],
                reviewSubmission: { kind: 'decision' },
            }, options);
            decide();
            if (options.fromCollab) await Promise.resolve();
            decide();
            expect(render).not.toHaveBeenCalled();
            await Promise.resolve();
            if (options.fromCollab) {
                const engine = editor.render.engine;
                engine.resizeBySize(1, 1);
                engine._beginFrame(1);
                expect(render).not.toHaveBeenCalled();
                engine.resizeBySize(800, 600);
                engine._beginFrame(2);
            }
            expect(render).toHaveBeenCalledTimes(1);
        } finally {
            editor.dispose();
        }
    });

    it('uses the mobile render providers without Modern horizontal scrolling', () => {
        const editor = createEditor(8, true, false, DocumentFlavor.MODERN, false, true);
        try {
            expect(editor.render.scene.getViewport(VIEWPORT_KEY.VIEW_MAIN)?.getScrollBar()?.enableHorizontal).toBe(false);
        } finally {
            editor.dispose();
        }
    });

    beforeEach(() => {
        vi.useFakeTimers();
        const context = new Proxy({
            font: '',
            webkitBackingStorePixelRatio: 1,
            measureText(text: string) {
                const fontSize = /(\d+(?:\.\d+)?)(pt|px)/.exec(this.font);
                const points = fontSize ? Number(fontSize[1]) * (fontSize[2] === 'px' ? 0.75 : 1) : 14;
                const scale = points / 14;
                return {
                    width: text.length * 8 * scale,
                    actualBoundingBoxAscent: 8 * scale,
                    actualBoundingBoxDescent: 2 * scale,
                    fontBoundingBoxAscent: 8 * scale,
                    fontBoundingBoxDescent: 2 * scale,
                };
            },
        }, { get: (target, key) => key in target ? Reflect.get(target, key) : () => {} });
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
        const getBoundingClientRect = HTMLElement.prototype.getBoundingClientRect;
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            // Match the fixture's 14pt Canvas metrics; jsdom returns zero and cannot cache normal leading.
            if (this.style.visibility === 'hidden' && this.style.whiteSpace === 'pre' && this.style.lineHeight === 'normal') {
                const lineCount = (this.textContent ?? '').split('\n').length;
                const metrics = context.measureText.call({ font: this.style.font }, 'Hg');
                const lineHeight = metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent;
                return new DOMRect(0, 0, 0, lineHeight * lineCount);
            }
            return getBoundingClientRect.call(this);
        });
        Reflect.set(FontCache, '_context', null);
        FontCache.invalidateMetrics(() => true);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('keeps typing at the logical footnote caret after Enter moves it to a continuation page', async () => {
        const editor = createEditor(8, false, false, DocumentFlavor.TRADITIONAL, true);
        try {
            await vi.dynamicImportSettled();
            const pages = editor.skeleton.getSkeletonData()!.pages;
            const oldPage = pages.findIndex((page) => page.notes?.some((note) => note.noteId === 'note'));
            const boundary = pages[oldPage].notes![0].page.ed;
            expect(boundary).toBeLessThan(editor.model.getSnapshot().notes!.note.body.dataStream.length - 2);
            editor.selectionManager.replaceDocRanges([{
                startOffset: boundary,
                endOffset: boundary,
                segmentId: 'note',
                segmentPage: oldPage,
            }], { unitId: editor.unitId, subUnitId: editor.unitId }, true);
            expect(await editor.commands.executeCommand(BreakLineCommand.id)).toBe(true);
            expect(editor.selectionManager.getActiveTextRange()?.endOffset).toBe(boundary + 1);
            for (const text of ['A', ' ', '中', 'B']) {
                editor.input.textContent = text;
                editor.input.dispatchEvent(new InputEvent('input', { data: text, inputType: 'insertText' }));
                await Promise.resolve();
                await Promise.resolve();
            }
            await vi.advanceTimersByTimeAsync(1_000);
            const offset = boundary + 5;
            expect(editor.model.getSnapshot().notes!.note.body.dataStream.slice(boundary, offset)).toBe('\rA 中B');
            expect(editor.selectionManager.getActiveTextRange()?.endOffset).toBe(offset);
            const position = editor.skeleton.findNodePositionByCharIndex(offset, true, 'note');
            expect(position?.page).toBeGreaterThan(oldPage);
            expect(editor.selection.getActiveTextRange()?.endOffset).toBe(offset);
            expect(editor.selection.getSegmentPage()).toBe(position?.page);
            expect(editor.selection.hasPendingSelection).toBe(false);
            editor.selectionManager.replaceDocRanges([{
                startOffset: 5,
                endOffset: 5,
                segmentId: '',
                segmentPage: -1,
            }], { unitId: editor.unitId, subUnitId: editor.unitId }, true);
            expect(editor.selection.getSegment()).toBe('');
            editor.input.textContent = 'Z';
            editor.input.dispatchEvent(new InputEvent('input', { data: 'Z', inputType: 'insertText' }));
            await Promise.resolve();
            await Promise.resolve();
            expect(editor.model.getBody()!.dataStream.startsWith('HelloZ world')).toBe(true);
            expect(editor.model.getSnapshot().notes!.note.body.dataStream.slice(boundary, offset)).toBe('\rA 中B');
        } finally {
            editor.dispose();
        }
    });

    it('preserves a scrolled Modern viewport across heading reversals while Worker initialization is pending', async () => {
        let elapsed = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => ++elapsed);
        const editor = createEditor(100, true, false, DocumentFlavor.MODERN);
        try {
            await vi.dynamicImportSettled();
            editor.commands.registerCommand(SetHeadingCollapsedCommand);
            const paragraphs = editor.model.getBody()!.paragraphs!;
            const parent = paragraphs[41];
            parent.paragraphStyle = { namedStyleType: NamedStyleType.HEADING_1 };
            paragraphs[81].paragraphStyle = { namedStyleType: NamedStyleType.HEADING_1 };
            editor.skeleton.getViewModel().reset(editor.model);
            editor.skeleton.makeDirty(true);
            editor.skeleton.calculate();
            expect(editor.skeleton.getSkeletonData()!.pages[0].skeDrawings.size).toBe(1);
            const viewport = editor.render.scene.getViewport(VIEWPORT_KEY.VIEW_MAIN)!;
            const docsComponent = editor.render.mainComponent as Documents;
            const parentLine = editor.skeleton.getSkeletonData()!.pages[0].sections.flatMap((section) => section.columns.flatMap((column) => column.lines)).find((line) => line.paragraphIndex === parent.startIndex)!;
            viewport.scrollToViewportPos({ viewportScrollY: parentLine.top + docsComponent.getOffsetConfig().docsTop - 40 });
            const minimumHeight = viewport.calcViewportInfo().viewBound.bottom - docsComponent.getOffsetConfig().docsTop;
            expect(minimumHeight).toBeGreaterThan(0);
            const publishedHeights: number[] = [];
            const subscription = editor.skeleton.layoutProgress$.subscribe((progress) => {
                if (progress.didPublish && !progress.complete && progress.reason === 'edit') {
                    publishedHeights.push(editor.skeleton.getSkeletonData()!.pages[0].height);
                }
            });
            try {
                for (const collapsed of [true, false, true, false]) {
                    expect(editor.commands.syncExecuteCommand(SetHeadingCollapsedCommand.id, {
                        unitId: editor.unitId,
                        paragraphId: parent.paragraphId,
                        collapsed,
                    })).toBe(true);
                    expect(editor.skeleton.getSkeletonData()!.pages[0].height).toBeGreaterThanOrEqual(minimumHeight);
                    await vi.advanceTimersByTimeAsync(1_000);
                    expect(editor.model.getBody()!.customBlocks).toEqual([{ blockId: 'inline-drawing', startIndex: 12 }]);
                }
                expect(publishedHeights.length).toBeGreaterThan(0);
                expect(publishedHeights.every((height) => height >= minimumHeight)).toBe(true);
                expect(editor.skeleton.findNodePositionByCharIndex(parent.startIndex)).toBeDefined();
                expect(editor.skeleton.getSkeletonData()!.pages.flatMap((page) => [...page.skeDrawings.keys()])).toEqual(['inline-drawing']);
            } finally {
                subscription.unsubscribe();
            }
        } finally {
            editor.dispose();
        }
    });

    it('hands off the range extended by idle lookahead before the Worker starts', async () => {
        vi.useFakeTimers();
        const idle: Array<() => void> = [];
        vi.stubGlobal('requestIdleCallback', (run: () => void) => idle.push(run));
        const editor = createEditor(500, false, false, DocumentFlavor.MODERN);
        try {
            const end = 200;
            const extend = vi.spyOn(editor.skeleton, 'extendContinuousInteraction').mockReturnValue(end);
            const handoff = vi.spyOn(DocLayoutCoordinatorService.prototype, 'scheduleWorker');
            expect(await editor.commands.executeCommand(InsertTextCommand.id, {
                unitId: editor.unitId,
                range: { startOffset: 5, endOffset: 5, collapsed: true },
                body: { dataStream: 'X' },
            })).toBe(true);
            for (let frame = 0; frame < 60 && !extend.mock.calls.length; frame++) {
                await vi.advanceTimersByTimeAsync(10);
                for (const run of idle.splice(0)) run();
            }
            expect(extend).toHaveBeenCalledOnce();
            await vi.advanceTimersByTimeAsync(1_000);
            expect(handoff).toHaveBeenCalledOnce();
            expect(handoff.mock.calls[0][4]).toEqual(expect.objectContaining({ mode: 'continuous', endOffset: end }));
        } finally {
            editor.dispose();
            vi.unstubAllGlobals();
            vi.useRealTimers();
        }
    });

    it('keeps short Modern edits and spaces complete while Worker initialization is pending', async () => {
        const editor = createEditor(3, false, false, DocumentFlavor.MODERN);
        try {
            await vi.dynamicImportSettled();
            const beginExternalLayout = vi.spyOn(editor.skeleton, 'beginExternalLayout');
            const applyLayoutPublication = vi.spyOn(editor.skeleton, 'applyLayoutPublication');
            for (const [index, text] of ['A', ' ', '中', 'B'].entries()) {
                editor.input.textContent = text;
                editor.input.dispatchEvent(new InputEvent('input', { data: text, inputType: 'insertText' }));
                await Promise.resolve();
                await Promise.resolve();
                expect(editor.selectionManager.getActiveTextRange()?.endOffset).toBe(6 + index);
                expect(editor.selection.getActiveTextRange()?.endOffset).toBe(6 + index);
                expect(editor.skeleton.getLayoutProgress()?.complete ?? true).toBe(true);
                expect(editor.skeleton.findNodeByCharIndex(editor.model.getBody()!.dataStream.length - 3)).toBeDefined();
            }
            expect(editor.model.getBody()?.dataStream.startsWith('HelloA 中B world')).toBe(true);
            expect(await editor.commands.executeCommand(BreakLineCommand.id)).toBe(true);
            expect(editor.selection.getActiveTextRange()?.endOffset).toBe(10);
            editor.input.textContent = 'C';
            editor.input.dispatchEvent(new InputEvent('input', { data: 'C', inputType: 'insertText' }));
            await Promise.resolve();
            await Promise.resolve();
            expect(editor.model.getBody()?.dataStream.startsWith('HelloA 中B\rC world')).toBe(true);
            expect(editor.skeleton.getLayoutProgress()?.complete ?? true).toBe(true);
            const body = editor.model.getBody()!.dataStream;
            const tail = body.indexOf('Paragraph 2') + 'Paragraph 2'.length;
            editor.selection.replaceDocRanges([{ startOffset: tail, endOffset: tail }], true, { shouldFocus: false });
            editor.input.textContent = 'D';
            editor.input.dispatchEvent(new InputEvent('input', { data: 'D', inputType: 'insertText' }));
            await Promise.resolve();
            await Promise.resolve();
            expect(editor.model.getBody()!.dataStream).toBe(`${body.slice(0, tail)}D${body.slice(tail)}`);
            expect(editor.skeleton.hasCompleteLayout()).toBe(true);
            await vi.advanceTimersByTimeAsync(1_000);
            expect(editor.startWorkerLayout).toHaveBeenCalledTimes(1);
            expect(beginExternalLayout).not.toHaveBeenCalled();
            expect(applyLayoutPublication).not.toHaveBeenCalled();
            expect(editor.selection.getActiveTextRange()?.endOffset).toBe(tail + 1);
        } finally {
            editor.dispose();
        }
    });

    it.each([1, 500])('opens %i paragraphs without waiting for full Main pagination', async (paragraphCount) => {
        vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) =>
            window.setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 10 }), 0));
        vi.stubGlobal('cancelIdleCallback', (id: number) => window.clearTimeout(id));
        const editor = createEditor(paragraphCount, false, true);
        const layoutSteps = vi.spyOn(editor.skeleton, 'stepIncrementalLayout');
        try {
            await vi.advanceTimersByTimeAsync(1_000);
            expect(editor.startWorkerLayout).toHaveBeenCalledTimes(paragraphCount === 1 ? 0 : 1);
            expect(editor.skeleton.hasCompleteLayout()).toBe(paragraphCount === 1);
            if (paragraphCount > 1) {
                expect(layoutSteps.mock.results[0].value.processedBlockCount).toBeLessThan(paragraphCount);
            }
            const pages = editor.skeleton.getSkeletonData()!.pages;
            expect(pages.length).toBeGreaterThan(0);
            expect(pages.length).toBeLessThanOrEqual(5);
            expect(pages.every((page) => page.sections.length > 0)).toBe(true);
        } finally {
            editor.dispose();
        }
    });

    it('retains the displayed caret page while the Worker paginates a later edit', async () => {
        vi.useFakeTimers();
        const editor = createEditor(80, false);
        try {
            const page = editor.skeleton.getSkeletonData()!.pages[0];
            const change = page.ed + 5;
            expect(editor.skeleton.getSkeletonData()!.pages.length).toBeGreaterThan(1);
            vi.spyOn(editor.skeleton, 'getAppliedPaginatedLayoutVersion').mockReturnValue('acknowledged');
            const prepare = vi.spyOn(editor.skeleton, 'startIncrementalLayout');
            editor.render.with(DocRenderController).reRender(editor.unitId, change, {
                oldStart: change,
                oldEnd: change + 1,
                newEnd: change + 1,
            }, 5);
            await vi.advanceTimersByTimeAsync(1_000);
            expect(prepare).not.toHaveBeenCalled();
            expect(editor.skeleton.getSkeletonData()!.pages[0]).toBe(page);
            expect(editor.startWorkerLayout).toHaveBeenCalledOnce();

            expect(editor.skeleton.getLayoutProgress()?.reason).toBe('edit');
            editor.render.with(DocRenderController).reRender(editor.unitId, change + 2, {
                oldStart: change + 2,
                oldEnd: change + 3,
                newEnd: change + 3,
            }, 5);
            await vi.advanceTimersByTimeAsync(1_000);
            expect(prepare).not.toHaveBeenCalled();
            expect(editor.skeleton.getSkeletonData()!.pages[0]).toBe(page);
            expect(editor.startWorkerLayout).toHaveBeenCalledTimes(2);
        } finally {
            editor.dispose();
            vi.useRealTimers();
        }
    });

    function createPaginatedWorkerEditor(paragraphCount: number) {
        let worker: { model: DocumentDataModel; session: DocumentLayoutSession } | undefined;
        let lastModelRevision = 0;
        let lastMetricsRevision = 0;
        const startLayout = vi.fn<IDocLayoutExecutor['startLayout']>(async (request) => {
            if (!worker) {
                throw new Error('Expected the Worker session to be registered.');
            }
            const { modelRevision, metricsRevision, mountEpoch, mountId, unitId, viewportEpoch } = request;
            lastModelRevision = modelRevision;
            lastMetricsRevision = metricsRevision;
            const { model, session } = worker;
            for (const mutation of request.mutations) {
                model.apply(mutation.actions);
            }
            if (request.mutations.length > 0) {
                session.resetDataModel(model);
            }
            const generation = session.start({
                reason: request.reason,
                anchor: request.anchor,
                priorityAnchor: request.priorityAnchor,
                invalidation: request.invalidation,
                acknowledgedLayoutVersion: request.acknowledgedLayoutVersion,
                appliedLayoutVersion: request.appliedLayoutVersion,
                appliedPageCount: request.appliedPageCount,
                layoutVersion: `paginated-v-${metricsRevision}`,
            });
            const result = session.step(
                generation,
                Number.POSITIVE_INFINITY,
                Number.POSITIVE_INFINITY,
                request.materializedPageRange,
                request.publicationLimits
            );
            return {
                status: DocLayoutSessionStatus.ACCEPTED,
                step: { modelRevision, metricsRevision, mountEpoch, mountId, unitId, viewportEpoch, ...structuredClone(result) },
            };
        });
        const stepLayout = vi.fn<IDocLayoutExecutor['stepLayout']>(async (request) => {
            if (!worker) {
                throw new Error('Expected the Worker session to be registered.');
            }
            const result = worker.session.step(
                request.generation,
                Number.POSITIVE_INFINITY,
                Number.POSITIVE_INFINITY,
                request.materializedPageRange,
                request.publicationLimits
            );
            return {
                unitId: request.unitId,
                mountId: request.mountId,
                mountEpoch: request.mountEpoch,
                viewportEpoch: request.viewportEpoch,
                modelRevision: lastModelRevision,
                metricsRevision: lastMetricsRevision,
                ...structuredClone(result),
            };
        });
        const publishBacklog = vi.fn<IDocLayoutExecutor['publishBacklog']>(async (request) => {
            if (!worker) {
                throw new Error('Expected the Worker session to be registered.');
            }
            const result = worker.session.publishBacklog(
                request.generation,
                request.materializedPageRange,
                request.publicationLimits
            );
            return {
                unitId: request.unitId,
                mountId: request.mountId,
                mountEpoch: request.mountEpoch,
                viewportEpoch: request.viewportEpoch,
                modelRevision: lastModelRevision,
                metricsRevision: lastMetricsRevision,
                ...structuredClone(result),
            };
        });
        const editor = createEditor(paragraphCount, false, true, DocumentFlavor.TRADITIONAL, false, false, undefined, {
            initialize: async () => {},
            createSession: async ({ snapshot }) => {
                const injector = editor.render.getInjector();
                const model = injector.createInstance(DocumentDataModel, structuredClone(snapshot));
                worker = { model, session: injector.createInstance(DocumentLayoutSession, model, injector.get(LocaleService)) };
            },
            startLayout,
            stepLayout,
            publishBacklog,
            getLayoutPage: async (request) => ({
                ...request,
                modelRevision: lastModelRevision,
                metricsRevision: lastMetricsRevision,
                page: structuredClone(worker!.session.getPage(request.pageIndex)),
            }),
            cancelLayout: async ({ generation }) => {
                if (generation != null) {
                    worker?.session.cancel(generation);
                }
            },
            disposeLayoutMount: async () => {},
        });
        return {
            ...editor,
            startLayout,
            async finishLayout() {
                for (let frame = 0; frame < 40 && editor.skeleton.getAppliedPaginatedLayoutVersion() == null; frame++) {
                    await vi.advanceTimersByTimeAsync(40);
                    editor.render.engine._beginFrame(frame * 40);
                }
                expect(editor.skeleton.getAppliedPaginatedLayoutVersion()).toBeDefined();
            },
            dispose() {
                editor.dispose();
                worker?.session.dispose();
                worker?.model.dispose();
            },
        };
    }

    it('keeps the first page visible after changeset replay starts with a detached canvas', async () => {
        const editor = createPaginatedWorkerEditor(320);
        try {
            const { render, commands, unitId, skeleton } = editor;
            render.engine.resizeBySize(1, 1);
            render.with(DocPageLayoutService).calculatePagePosition();
            commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId,
                actions: ['body', { et: 'text-x', e: [{ t: 'i', len: 6, body: { dataStream: 'Remote' } }] }],
                textRanges: null,
            }, { fromChangeset: true });
            await Promise.resolve();
            render.engine.resizeBySize(800, 600);
            await editor.finishLayout();

            expect(editor.model.getBody()?.dataStream.startsWith('Remote')).toBe(true);
            expect(skeleton.getAppliedPaginatedPageCount()).toBeGreaterThan(5);
            expect(skeleton.getSkeletonData()!.pages[0].sections.length).toBeGreaterThan(0);
        } finally {
            editor.dispose();
        }
    });

    it('keeps the scrolled page visible when the canvas is hidden and restored', async () => {
        const editor = createPaginatedWorkerEditor(640);
        try {
            await editor.finishLayout();
            const { render, skeleton } = editor;
            const viewport = render.scene.getViewport(VIEWPORT_KEY.VIEW_MAIN)!;
            const layout = render.with(DocPageLayoutService);
            const pageHeight = skeleton.getSkeletonData()!.pages[0].pageHeight;
            const scrollY = 6 * (pageHeight + (render.mainComponent as Documents).pageMarginTop);
            viewport.scrollToViewportPos({ viewportScrollY: scrollY });
            await vi.advanceTimersByTimeAsync(100);
            expect(skeleton.getSkeletonData()!.pages[6].sections.length).toBeGreaterThan(0);

            render.engine.resizeBySize(0, 0);
            layout.calculatePagePosition();
            await vi.advanceTimersByTimeAsync(100);
            render.engine.resizeBySize(800, 600);
            layout.calculatePagePosition();
            await vi.advanceTimersByTimeAsync(100);

            expect(viewport.viewportScrollY).toBe(scrollY);
            expect(skeleton.getSkeletonData()!.pages[6].sections.length).toBeGreaterThan(0);
        } finally {
            editor.dispose();
        }
    });

    it('reports appliedPageCount for interrupted paginated Worker starts and resets it to 0 on full retry', async () => {
        const editor = createPaginatedWorkerEditor(80);
        const { startLayout } = editor;
        try {
            await editor.finishLayout();
            const appliedCount = editor.skeleton.getAppliedPaginatedPageCount();
            expect(appliedCount).toBeGreaterThan(1);

            // Force the first edit publication to request a full retry and verify appliedPageCount resets to 0.
            vi.spyOn(editor.skeleton, 'applyLayoutPublication')
                .mockReturnValueOnce({ didReplaceProtectedPages: false, requiresFullPublication: true });
            const page = editor.skeleton.getSkeletonData()!.pages[0];
            const change = page.ed + 5;
            editor.render.with(DocRenderController).reRender(editor.unitId, change, {
                oldStart: change,
                oldEnd: change + 1,
                newEnd: change + 1,
            }, 5);
            for (let frame = 0; frame < 25; frame++) {
                await vi.advanceTimersByTimeAsync(40);
                editor.render.engine._beginFrame((20 + frame) * 40);
            }

            const edits = startLayout.mock.calls.map(([request]) => request).filter(({ reason }) => reason === 'edit');
            expect(edits.length).toBeGreaterThanOrEqual(2);
            expect(edits[0].appliedPageCount).toBe(appliedCount);
            expect(edits[0].publicationLimits).toEqual(DocLayoutExecutorService.workerPublicationLimits);
            expect(edits[1].appliedPageCount).toBe(0);
            expect(edits[1].appliedLayoutVersion).toBeUndefined();
            expect(edits[1].publicationLimits).toEqual(DocLayoutExecutorService.workerPublicationLimits);
        } finally {
            editor.dispose();
        }
    });

    it('retries a rejected Worker baseline with a full publication of the same edit', async () => {
        let worker: { model: DocumentDataModel; session: DocumentLayoutSession } | undefined;
        const locale = new LocaleService();
        locale.setDirection('ltr');
        const startLayout = vi.fn<IDocLayoutExecutor['startLayout']>(async (request) => {
            if (!worker) {
                throw new Error('Expected the Worker session to be registered.');
            }
            const { modelRevision, metricsRevision, mountEpoch, mountId, unitId, viewportEpoch } = request;
            const { model, session } = worker;
            for (const mutation of request.mutations) {
                model.apply(mutation.actions);
            }
            if (request.mutations.length > 0) {
                session.resetDataModel(model);
            }
            const generation = session.start({
                reason: request.reason,
                anchor: request.anchor,
                priorityAnchor: request.priorityAnchor,
                invalidation: request.invalidation,
                modernPageWidth: request.modernPageWidth,
                modernHorizontalMargin: request.modernHorizontalMargin,
                acknowledgedLayoutVersion: request.acknowledgedLayoutVersion,
                appliedLayoutVersion: request.appliedLayoutVersion,
                continuousLayoutVersion: `worker-version-${metricsRevision}`,
            });
            const result = session.step(generation, Number.POSITIVE_INFINITY);
            const { publication } = result;
            if (request.reason === 'edit' && request.appliedLayoutVersion != null && publication?.kind === 'block') {
                publication.block.baseLayoutVersion = 'rejected-test-baseline';
            }
            return {
                status: DocLayoutSessionStatus.ACCEPTED,
                step: { modelRevision, metricsRevision, mountEpoch, mountId, unitId, viewportEpoch, ...structuredClone(result) },
            };
        });
        const editor = createEditor(500, false, true, DocumentFlavor.MODERN, false, false, undefined, {
            initialize: async () => {},
            createSession: async ({ snapshot }) => {
                const model = new DocumentDataModel(structuredClone(snapshot));
                worker = { model, session: new DocumentLayoutSession(model, locale) };
            },
            startLayout,
            cancelLayout: async ({ generation }) => {
                if (generation != null) {
                    worker?.session.cancel(generation);
                }
            },
            disposeLayoutMount: async () => {},
        });
        try {
            await vi.advanceTimersByTimeAsync(1_000);
            editor.render.engine._beginFrame(0);
            await vi.advanceTimersByTimeAsync(1);
            const acknowledged = editor.skeleton.getAppliedContinuousLayoutVersion();
            expect(acknowledged).toBeDefined();
            editor.selection.replaceDocRanges([{ startOffset: 5, endOffset: 5 }], true, { shouldFocus: false });
            await editor.commands.executeCommand(InsertTextCommand.id, {
                unitId: editor.unitId,
                range: { startOffset: 5, endOffset: 5, collapsed: true },
                body: { dataStream: 'X' },
            });
            // The test renderer is inactive. Advance real Engine frame events
            // so the controller can accept or reject each staged publication.
            for (let frame = 0; frame < 25; frame++) {
                await vi.advanceTimersByTimeAsync(40);
                editor.render.engine._beginFrame(frame * 40);
            }

            const edits = startLayout.mock.calls.map(([request]) => request).filter(({ reason }) => reason === 'edit');
            expect(edits).toHaveLength(2);
            expect(edits[0].appliedLayoutVersion).toBe(acknowledged);
            expect(edits[1].appliedLayoutVersion).toBeUndefined();
            expect(edits[1].invalidation).toEqual({ oldStart: 5, oldEnd: 5, newEnd: 6 });
            expect(edits[1].mutations).toEqual([]);
            expect(worker?.model.getBody()?.dataStream).toBe(editor.model.getBody()?.dataStream);
            expect(editor.skeleton.findNodeByCharIndex(5)?.raw).toBe('X');
            expect(editor.skeleton.getAppliedContinuousLayoutVersion()).toBe(`worker-version-${edits[1].metricsRevision}`);
        } finally {
            editor.dispose();
            worker?.session.dispose();
            worker?.model.dispose();
            locale.dispose();
        }
    });

    it('does not recover a disposed render after its Worker mount cleanup rejects', async () => {
        let rejectCleanup!: (error: Error) => void;
        const disposeLayoutMount = vi.fn(() => new Promise<void>((_resolve, reject) => {
            rejectCleanup = reject;
        }));
        const recover = vi.fn(async () => {});
        const editor = createEditor(500, false, true, DocumentFlavor.TRADITIONAL, false, false, undefined, {
            disposeLayoutMount,
            recover,
        });
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await vi.advanceTimersByTimeAsync(1_000);
            expect(editor.startWorkerLayout).toHaveBeenCalledOnce();
            editor.render.dispose();
            expect(disposeLayoutMount).toHaveBeenCalledOnce();
            rejectCleanup(new Error('Worker transport closed'));
            await vi.advanceTimersByTimeAsync(1_000);
            expect(recover).not.toHaveBeenCalled();
            expect(error).not.toHaveBeenCalled();
        } finally {
            editor.dispose();
        }
    });

    it('does not fall back to Main when a pending Worker recovery rejects after disposal', async () => {
        let rejectRecovery!: (error: Error) => void;
        const recover = vi.fn(() => new Promise<void>((_resolve, reject) => {
            rejectRecovery = reject;
        }));
        const editor = createEditor(500, false, true, DocumentFlavor.TRADITIONAL, false, false, undefined, {
            initialize: async () => {},
            createSession: async () => {},
            startLayout: async () => { throw new Error('Worker failed'); },
            disposeLayoutMount: async () => {},
            recover,
        });
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const startMain = vi.spyOn(editor.skeleton, 'startIncrementalLayout');
        try {
            await vi.advanceTimersByTimeAsync(1_000);
            expect(recover).toHaveBeenCalledOnce();
            editor.render.dispose();
            const errorsBeforeRejection = error.mock.calls.length;
            const layoutsBeforeRejection = startMain.mock.calls.length;
            rejectRecovery(new Error('Worker transport closed'));
            await vi.advanceTimersByTimeAsync(1_000);
            expect(error).toHaveBeenCalledTimes(errorsBeforeRejection);
            expect(startMain).toHaveBeenCalledTimes(layoutsBeforeRejection);
        } finally {
            editor.dispose();
        }
    });

    it('falls back to Main without attempting recovery once the Worker executor is gone', async () => {
        let rejectStart!: (error: Error) => void;
        const recover = vi.fn(async () => {});
        const editor = createEditor(500, false, true, DocumentFlavor.TRADITIONAL, false, false, undefined, {
            initialize: async () => {},
            createSession: async () => {},
            startLayout: () => new Promise((_resolve, reject) => {
                rejectStart = reject;
            }),
            disposeLayoutMount: async () => {},
            recover,
        });
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const startMain = vi.spyOn(editor.skeleton, 'startIncrementalLayout');
        try {
            await vi.advanceTimersByTimeAsync(1_000);
            expect(editor.startWorkerLayout).toHaveBeenCalled();

            // An initialization failure unregisters the executor; the in-flight Worker slice then
            // fails with nothing left to recover.
            editor.registration?.dispose();
            rejectStart(new Error('Worker failed'));
            await vi.advanceTimersByTimeAsync(1_000);

            expect(recover).not.toHaveBeenCalled();
            expect(startMain).toHaveBeenCalled();
            const messages = error.mock.calls.map(([message]) => String(message));
            expect(messages.some((message) => message.includes(
                '[DocRenderController]: document layout Worker is unavailable; using main-thread layout.'
            ))).toBe(true);
            expect(messages.some((message) => message.includes('recovery failed'))).toBe(false);
        } finally {
            editor.dispose();
        }
    });

    it.each(['references', 'other', undefined])('keeps the first page visible while negotiating reference provider %s', async (reportedId) => {
        let finish!: () => void;
        const ready = new Promise<void>((resolve) => {
            finish = resolve;
        });
        const editor = createEditor(120, false, true, DocumentFlavor.TRADITIONAL, false, false, undefined, {
            referenceLayoutId: null,
            async initialize(this: { referenceLayoutId?: string | null }) {
                await ready;
                this.referenceLayoutId = reportedId;
            },
            createSession: async () => {},
            startLayout: () => new Promise(() => {}),
        }, 'references');
        try {
            await vi.advanceTimersByTimeAsync(1_000);
            expect(editor.skeleton.getSkeletonData()?.pages[0].sections.length).toBeGreaterThan(0);
            expect(editor.skeleton.hasCompleteLayout()).toBe(false);
            expect(editor.startWorkerLayout).not.toHaveBeenCalled();
            finish();
            await vi.advanceTimersByTimeAsync(1_000);
            if (reportedId === 'references') {
                expect(editor.startWorkerLayout).toHaveBeenCalledOnce();
            } else {
                expect(editor.startWorkerLayout).not.toHaveBeenCalled();
                expect(editor.skeleton.hasCompleteLayout()).toBe(true);
            }
        } finally {
            editor.dispose();
        }
    });

    it('does not publish fallback-font pages while explicitly configured fonts are pending', async () => {
        let finishFonts!: () => void;
        const fontsReady = new Promise<void>((resolve) => {
            finishFonts = resolve;
        });
        const editor = createEditor(1, false, true, DocumentFlavor.TRADITIONAL, false, false, fontsReady);
        try {
            await vi.advanceTimersByTimeAsync(1_000);
            expect(editor.skeleton.getSkeletonData()?.pages.length ?? 0).toBe(0);
            expect(editor.startWorkerLayout).not.toHaveBeenCalled();
            finishFonts();
            await vi.advanceTimersByTimeAsync(1_000);
            expect(editor.skeleton.hasCompleteLayout()).toBe(true);
            expect(editor.skeleton.getSkeletonData()!.pages.length).toBe(1);
        } finally {
            editor.dispose();
        }
    });

    it('does not restart a disposed document when its configured fonts finish loading', async () => {
        let finishFonts!: () => void;
        const fontsReady = new Promise<void>((resolve) => {
            finishFonts = resolve;
        });
        const editor = createEditor(1, false, true, DocumentFlavor.TRADITIONAL, false, false, fontsReady);
        await vi.advanceTimersByTimeAsync(1_000);
        editor.dispose();
        finishFonts();
        await vi.advanceTimersByTimeAsync(1_000);
        expect(editor.startWorkerLayout).not.toHaveBeenCalled();
        expect(editor.skeleton.getSkeletonData()?.pages.length ?? 0).toBe(0);
    });

    it('publishes the initial caret as soon as the first foreground page is ready', async () => {
        const editor = createEditor(500, false, true);
        try {
            expect(editor.selection.getActiveTextRange()).toBeUndefined();
            expect(document.activeElement).toBe(editor.input);

            await vi.advanceTimersByTimeAsync(1_000);

            expect(editor.skeleton.hasCompleteLayout()).toBe(false);
            expect(editor.skeleton.getSkeletonData()!.pages.length).toBeLessThanOrEqual(5);
            expect(editor.selection.getActiveTextRange()).toMatchObject({
                startOffset: 0,
                endOffset: 0,
            });
        } finally {
            editor.dispose();
        }
    });

    it.each(['A', '中'])('publishes the %s caret with its page without an intermediate wrong coordinate', async (text) => {
        const editor = createEditor();
        try {
            // Initial synchronous layout can initiate code-split dictionaries.
            // Resolve that fixture setup before measuring one input frame.
            await vi.dynamicImportSettled();
            const before = editor.selection.getActiveTextRange()!.getAnchor()!.left;
            const calculate = vi.spyOn(editor.skeleton, 'calculate');
            const steps = vi.spyOn(editor.skeleton, 'stepIncrementalLayout');
            await editor.commands.executeCommand(InsertTextCommand.id, {
                unitId: editor.unitId,
                range: { startOffset: 5, endOffset: 5, collapsed: true },
                body: { dataStream: text },
            });
            expect(editor.skeleton.getLayoutProgress()?.anchorReady).toBe(false);
            expect(calculate).not.toHaveBeenCalled();
            expect(steps.mock.calls.length).toBeLessThanOrEqual(4);
            expect(editor.selectionManager.getActiveTextRange()?.endOffset).toBe(6);
            expect(editor.selection.getActiveTextRange()!.getAnchor()!.left).toBe(before);
            await vi.advanceTimersByTimeAsync(20);
            const expected = cursorConvertToTextRange(
                editor.render.scene,
                { startOffset: 6, endOffset: 6 },
                editor.skeleton,
                editor.render.mainComponent as Documents
            )!;
            expect(editor.selection.getActiveTextRange()!.getAnchor()!.left).toBe(expected.getAnchor()!.left);
            expect(editor.selection.getActiveTextRange()?.endOffset).toBe(6);
            expected.dispose();
        } finally {
            editor.dispose();
        }
    });

    it('keeps consecutive native input ordered before the next layout frame', async () => {
        const editor = createEditor();
        try {
            for (const text of ['A', 'B', 'C']) {
                editor.input.textContent = text;
                editor.input.dispatchEvent(new InputEvent('input', { data: text, inputType: 'insertText' }));
                await Promise.resolve();
                await Promise.resolve();
                expect(editor.skeleton.getLayoutProgress()?.anchorReady).toBe(false);
            }
            expect(editor.model.getBody()?.dataStream.startsWith('HelloABC world')).toBe(true);
            expect(editor.selectionManager.getActiveTextRange()?.endOffset).toBe(8);
            await vi.advanceTimersByTimeAsync(20);
            expect(editor.selection.getActiveTextRange()?.endOffset).toBe(8);
        } finally {
            editor.dispose();
        }
    });

    it.each(['A', '中'])('publishes page-first %s text and caret before waiting for a frame', async (text) => {
        const editor = createEditor(30, false);
        try {
            const previousSkeleton = editor.skeleton.getSkeletonData();
            const steps = vi.spyOn(editor.skeleton, 'stepIncrementalLayout');
            await editor.commands.executeCommand(InsertTextCommand.id, {
                unitId: editor.unitId,
                range: { startOffset: 5, endOffset: 5, collapsed: true },
                body: { dataStream: text },
            });
            expect(editor.model.getBody()?.dataStream.startsWith(`Hello${text} world`)).toBe(true);
            expect(editor.skeleton.getSkeletonData()).not.toBe(previousSkeleton);
            expect(editor.skeleton.findNodeByCharIndex(5)?.content).toContain(text);
            expect(steps.mock.calls.length).toBeLessThanOrEqual(4);
            expect(editor.selection.getActiveTextRange()?.endOffset).toBe(6);
            expect(editor.selection.hasPendingSelection).toBe(false);
            const expected = cursorConvertToTextRange(
                editor.render.scene,
                { startOffset: 6, endOffset: 6 },
                editor.skeleton,
                editor.render.mainComponent as Documents
            )!;
            expect(editor.selection.getActiveTextRange()!.getAnchor()).toMatchObject({
                left: expected.getAnchor()!.left,
                top: expected.getAnchor()!.top,
                height: expected.getAnchor()!.height,
            });
            expected.dispose();
        } finally {
            editor.dispose();
        }
    });

    it('does not restore a queued edit caret over a newer selection', async () => {
        const editor = createEditor();
        try {
            editor.commands.syncExecuteCommand(InsertTextCommand.id, {
                unitId: editor.unitId,
                range: { startOffset: 5, endOffset: 5, collapsed: true },
                body: { dataStream: 'A' },
            });
            expect(editor.skeleton.getLayoutProgress()?.anchorReady).toBe(false);
            editor.selection.replaceDocRanges([{ startOffset: 2, endOffset: 2 }], true, { shouldFocus: false });
            await Promise.resolve();
            expect(editor.selectionManager.getActiveTextRange()?.endOffset).toBe(2);
            await vi.advanceTimersByTimeAsync(20);
            expect(editor.selectionManager.getActiveTextRange()?.endOffset).toBe(2);
        } finally {
            editor.dispose();
        }
    });

    it('uses a newer selection for native input while the edited page is pending', async () => {
        const editor = createEditor();
        try {
            await editor.commands.executeCommand(InsertTextCommand.id, {
                unitId: editor.unitId,
                range: { startOffset: 5, endOffset: 5, collapsed: true },
                body: { dataStream: 'A' },
            });
            expect(editor.skeleton.getLayoutProgress()?.anchorReady).toBe(false);
            editor.selection.replaceDocRanges([{ startOffset: 2, endOffset: 2 }], true, { shouldFocus: false });
            editor.input.textContent = 'Z';
            editor.input.dispatchEvent(new InputEvent('input', { data: 'Z', inputType: 'insertText' }));
            await Promise.resolve();
            expect(editor.model.getBody()?.dataStream.startsWith('HeZlloA world')).toBe(true);
            await vi.advanceTimersByTimeAsync(20);
            expect(editor.selectionManager.getActiveTextRange()?.endOffset).toBe(3);
        } finally {
            editor.dispose();
        }
    });

    it.each([
        { label: 'desktop', mobile: false },
        { label: 'mobile', mobile: true },
    ])('keeps $label IME focused across repeated space confirmations and layout refreshes', async ({ mobile }) => {
        const editor = createEditor(8, true, false, DocumentFlavor.TRADITIONAL, false, mobile);
        try {
            if (mobile) {
                (editor.selection as MobileDocSelectionRenderService).enterMobileEditMode();
            }
            editor.selection.focus();
            editor.input.textContent = 'A';
            editor.input.dispatchEvent(new InputEvent('input', { data: 'A', inputType: 'insertText' }));
            await Promise.resolve();
            await Promise.resolve();
            expect(editor.skeleton.getLayoutProgress()?.anchorReady).toBe(false);

            const compositions = [
                { updates: ['n', 'ni', '你'], result: '你' },
                { updates: ['h', 'ha', 'hao', '好'], result: '好' },
                { updates: ['s', 'sh', 'shi', '世'], result: '世' },
                { updates: ['j', 'jie', '界'], result: '界' },
                { updates: ['a', '啊'], result: '啊' },
            ];

            for (const [index, composition] of compositions.entries()) {
                editor.input.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }));
                for (const text of composition.updates) {
                    editor.input.textContent = text;
                    editor.input.dispatchEvent(new CompositionEvent('compositionupdate', { data: text }));
                    for (let microtask = 0; microtask < 8; microtask++) {
                        await Promise.resolve();
                    }
                }
                editor.input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
                editor.input.dispatchEvent(new CompositionEvent('compositionend', { data: composition.result }));
                for (let index = 0; index < 8; index++) {
                    await Promise.resolve();
                }

                const committed = compositions.slice(0, index + 1).map(({ result }) => result).join('');
                const expectedOffset = 6 + index + 1;
                expect(editor.model.getBody()?.dataStream.startsWith(`HelloA${committed} world`)).toBe(true);
                await vi.advanceTimersByTimeAsync(20);
                expect(editor.selectionManager.getActiveTextRange()?.endOffset).toBe(expectedOffset);
                expect(editor.selection.getActiveTextRange()?.endOffset).toBe(expectedOffset);
                expect(editor.selection.isEditing).toBe(true);
                expect(document.activeElement).toBe(editor.input);

                editor.skeletonManager.recalculate();

                expect(editor.selectionManager.getActiveTextRange()?.endOffset).toBe(expectedOffset);
                expect(editor.selection.isEditing).toBe(true);
                expect(document.activeElement).toBe(editor.input);
            }
        } finally {
            editor.dispose();
        }
    });

    it('does not restore an old input position after a pointer targets an unpublished page', async () => {
        const editor = createEditor();
        try {
            const target = cursorConvertToTextRange(
                editor.render.scene,
                { startOffset: 2, endOffset: 2 },
                editor.skeleton,
                editor.render.mainComponent as Documents
            )!;
            const anchor = target.getAnchor()!;
            const event = { offsetX: anchor.left, offsetY: anchor.top + 3, button: 0 } as IPointerEvent;
            target.dispose();
            await editor.commands.executeCommand(InsertTextCommand.id, {
                unitId: editor.unitId,
                range: { startOffset: 5, endOffset: 5, collapsed: true },
                body: { dataStream: 'A' },
            });
            editor.selection.__onPointDown(event);
            expect(editor.skeleton.getLayoutProgress()?.anchorReady).toBe(false);
            expect(editor.selection.isOnPointerEvent).toBe(false);
            expect(editor.selectionManager.getActiveTextRange()).toBeUndefined();
            editor.input.textContent = 'B';
            editor.input.dispatchEvent(new InputEvent('input', { data: 'B', inputType: 'insertText' }));
            await vi.advanceTimersByTimeAsync(20);
            expect(editor.selection.getActiveTextRange()?.endOffset).toBeUndefined();
            editor.render.scene.onPointerUp$.emitEvent(event);
            expect(editor.selectionManager.getActiveTextRange()).toBeUndefined();
            expect(editor.model.getBody()?.dataStream.startsWith('HelloA world')).toBe(true);
            expect(editor.model.getBody()?.dataStream.includes('B')).toBe(false);
        } finally {
            editor.dispose();
        }
    });

    it('keeps a manual scroll through delayed edit publication and resumes following new input', async () => {
        const editor = createEditor(100);
        try {
            const viewport = editor.render.scene.getViewport(VIEWPORT_KEY.VIEW_MAIN)!;
            expect(viewport.isActive).toBe(true);
            await editor.commands.executeCommand(InsertTextCommand.id, {
                unitId: editor.unitId,
                range: { startOffset: 5, endOffset: 5, collapsed: true },
                body: { dataStream: 'A' },
            });
            expect(editor.skeleton.getLayoutProgress()?.anchorReady).toBe(false);
            viewport.scrollToViewportPos({ viewportScrollY: 1200 });
            const manualScroll = viewport.viewportScrollY;
            expect(manualScroll).toBeGreaterThan(1000);
            await vi.advanceTimersByTimeAsync(100);
            expect(viewport.viewportScrollY).toBe(manualScroll);
            expect(editor.selectionManager.getActiveTextRange()?.endOffset).toBe(6);
            editor.input.textContent = 'B';
            editor.input.dispatchEvent(new InputEvent('input', { data: 'B', inputType: 'insertText' }));
            await vi.advanceTimersByTimeAsync(100);
            expect(editor.model.getBody()?.dataStream.startsWith('HelloAB world')).toBe(true);
            expect(editor.selectionManager.getActiveTextRange()?.endOffset).toBe(7);
            expect(viewport.viewportScrollY).toBeLessThan(manualScroll);
        } finally {
            editor.dispose();
        }
    });

    it.each([DocumentFlavor.MODERN, DocumentFlavor.TRADITIONAL])('prepares a complete immutable print layout while initial flavor %i layout is still progressive', async (documentFlavor) => {
        const editor = createEditor(500, false, true, documentFlavor);
        try {
            await vi.advanceTimersByTimeAsync(1_000);
            const terminalOffset = editor.model.getBody()!.dataStream.length - 1;
            const before = JSON.stringify(editor.model.getSnapshot());
            expect(editor.skeleton.hasCompleteLayout()).toBe(false);
            expect(editor.skeleton.findBodyPageIndexByCharIndex(terminalOffset)).toBe(-1);

            const controller = editor.render.with(DocRenderController);
            expect(await controller.prepareForPrint()).toBe(true);

            expect(editor.skeleton.hasCompleteLayout()).toBe(true);
            expect(editor.skeleton.getLayoutProgress()).toBeNull();
            expect(editor.skeleton.findBodyPageIndexByCharIndex(terminalOffset)).toBeGreaterThanOrEqual(0);
            expect(editor.skeleton.getSkeletonData()!.pages.every((page) => !page.isLayoutPlaceholder && !page.isMaterializationPlaceholder)).toBe(true);
            await vi.advanceTimersByTimeAsync(1_000);
            expect(editor.skeleton.findBodyPageIndexByCharIndex(terminalOffset)).toBeGreaterThanOrEqual(0);
            expect(editor.skeleton.getLayoutProgress()).toBeNull();
            expect(JSON.stringify(editor.model.getSnapshot())).toBe(before);
        } finally {
            editor.dispose();
        }
    });

    it('waits for configured fonts before preparing a complete print layout', async () => {
        let fontsReady!: () => void;
        const initialization = new Promise<void>((resolve) => {
            fontsReady = resolve;
        });
        const editor = createEditor(500, false, true, DocumentFlavor.MODERN, false, false, initialization);
        try {
            const controller = editor.render.with(DocRenderController);
            const before = JSON.stringify(editor.model.getSnapshot());
            const preparation = controller.prepareForPrint();
            await Promise.resolve();
            expect(editor.skeleton.hasCompleteLayout()).toBe(false);
            fontsReady();
            expect(await preparation).toBe(true);
            expect(editor.skeleton.findBodyPageIndexByCharIndex(editor.model.getBody()!.dataStream.length - 1)).toBeGreaterThanOrEqual(0);
            expect(JSON.stringify(editor.model.getSnapshot())).toBe(before);
        } finally {
            editor.dispose();
        }
    });

    it('does not resume print preparation after its render is disposed while fonts are pending', async () => {
        let fontsReady!: () => void;
        const initialization = new Promise<void>((resolve) => {
            fontsReady = resolve;
        });
        const editor = createEditor(500, false, true, DocumentFlavor.MODERN, false, false, initialization);
        try {
            const preparation = editor.render.with(DocRenderController).prepareForPrint();
            editor.render.dispose();
            fontsReady();
            expect(await preparation).toBe(false);
        } finally {
            editor.dispose();
        }
    });

    it.each([
        { direction: PageLayoutType.VERTICAL, visible: true, delivery: 'placeholder' },
        { direction: PageLayoutType.HORIZONTAL, visible: true, delivery: 'placeholder' },
        { direction: PageLayoutType.VERTICAL, visible: false, delivery: 'placeholder' },
        { direction: PageLayoutType.VERTICAL, visible: true, delivery: 'reuse' },
        { direction: PageLayoutType.VERTICAL, visible: false, delivery: 'reuse' },
        { direction: PageLayoutType.VERTICAL, visible: false, delivery: 'full' },
    ])('repaints paper inside the draw bounds ($direction, visible=$visible, $delivery)', async ({ direction, visible, delivery }) => {
        const vertical = direction === PageLayoutType.VERTICAL;
        const paragraph = 'Page\r';
        const text = `${paragraph.repeat(11)}\n${paragraph.repeat(9)}\n`;
        const docData: IDocumentData = {
            id: 'repaint-bounds-test',
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 600, height: 800 } },
            body: {
                dataStream: text,
                paragraphs: [...text.matchAll(/\r/g)].map(({ index }, i) => ({
                    paragraphId: String(i),
                    startIndex: index!,
                    paragraphStyle: { pageBreakBefore: i && i !== 11 ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
                sectionBreaks: [
                    { startIndex: paragraph.length * 11, sectionId: 'first' },
                    {
                        startIndex: text.length - 1,
                        sectionId: 'second',
                        sectionType: SectionType.NEXT_PAGE,
                        pageSize: vertical ? { width: 500, height: 800 } : { width: 600, height: 700 },
                    },
                ],
            },
        };
        const univer = new Univer();
        const injector = univer.__getInjector();
        const locale = injector.get(LocaleService);
        locale.load({ [LocaleType.EN_US]: {} });
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        const root = document.createElement('div');
        document.body.appendChild(root);
        injector.add([ILayoutService, { useValue: {
            rootContainerElement: root,
            registerContainerElement: () => ({ dispose() {} }),
        } as unknown as ILayoutService }]);
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        injector.add([ICanvasPopupService, { useClass: CanvasPopupService }]);
        injector.add([IContextMenuService, { useClass: ContextMenuService }]);
        injector.add([DocCanvasPopManagerService]);
        injector.add([DocMobileElementMenuService]);
        injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
        injector.add([DocLayoutExecutorService]);
        injector.add([DocSelectionManagerService]);
        injector.add([DocAutoFormatService]);
        injector.add([DocStateEmitService]);
        injector.add([DocMenuStyleService]);
        injector.add([IEditorService, { useClass: EditorService }]);
        const commands = injector.get(ICommandService);
        [InsertTextCommand, AfterSpaceCommand, BreakLineCommand, IMEInputCommand, RichTextEditingMutation, SetTextSelectionsOperation]
            .forEach((command) => commands.registerCommand(command));

        const workerModel = injector.createInstance(DocumentDataModel, structuredClone(docData));
        const worker = injector.createInstance(DocumentLayoutSession, workerModel, locale);
        const generation = worker.start({ reason: 'initial' });
        const range = { startPageIndex: 4, endPageIndex: 8 };
        const packet = (count: number, requestedRange = range) => {
            const { publication, progress } = worker.step(generation, Number.POSITIVE_INFINITY, undefined, requestedRange, {
                maxMaterializedPages: count,
                maxPlaceholderPages: count,
            });
            if (publication?.kind !== 'page' || publication.pages.length !== count) {
                throw new Error('Expected a partial page publication');
            }
            return { publication, progress: { ...progress, estimatedPageCount: 20 } };
        };
        const first = packet(11);
        // A full packet requested before scrolling can arrive outside the current window.
        const second = packet(3, delivery === 'full' ? { startPageIndex: 11, endPageIndex: 15 } : range);

        let resolveStart!: (value: Awaited<ReturnType<IDocLayoutExecutor['startLayout']>>) => void;
        let capturedIdentity: {
            unitId: string;
            mountId: string;
            mountEpoch: number;
            viewportEpoch: number;
            modelRevision: number;
            metricsRevision: number;
        } | undefined;
        const registration = injector.get(DocLayoutExecutorService).register({
            type: DocLayoutExecutorType.WORKER,
            initialize: async () => {},
            recover: async () => {},
            createSession: async () => {},
            startLayout: async (request: Parameters<IDocLayoutExecutor['startLayout']>[0]) => {
                capturedIdentity = {
                    unitId: request.unitId,
                    mountId: request.mountId,
                    mountEpoch: request.mountEpoch,
                    viewportEpoch: request.viewportEpoch,
                    modelRevision: request.modelRevision,
                    metricsRevision: request.metricsRevision,
                };
                return new Promise((resolve) => {
                    resolveStart = resolve;
                });
            },
            stepLayout: () => new Promise(() => {}),
            publishBacklog: () => new Promise(() => {}),
            getLayoutPage: () => new Promise(() => {}),
            cancelLayout: async () => {},
            getPerformanceMetrics: async () => ({
                mutationTransferMs: [],
                patchTransferMs: [],
                snapshotTransferMs: [],
            }),
            resetPerformanceMetrics: async () => {},
            disposeLayoutMount: async () => {},
            disposeSession: async () => {},
        } satisfies IDocLayoutExecutor);

        const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, structuredClone(docData));
        const unitId = model.getUnitId();
        const instances = injector.get(IUniverInstanceService);
        instances.setCurrentUnitForType(unitId);
        instances.focusUnit(unitId);
        const render = injector.get(IRenderManagerService).createRender(unitId) as RenderUnit;
        render.engine.resizeBySize(800, 600);
        render.deactivate();
        render.addRenderDependencies([
            [DocSkeletonManagerService],
            [DocSelectionRenderService],
            [DocViewScaleService],
            [DocPageLayoutService],
            [DocLayoutInteractionService],
            [DocRenderController],
            [DocBackScrollRenderController],
            [DocSelectionRenderController],
            [DocInputController],
            [DocIMEInputManagerService],
            [DocIMEInputController],
        ]);
        const skeleton = render.with(DocSkeletonManagerService).getSkeleton();
        const mainComponent = render.mainComponent as Documents;
        const background = render.components.get(DOCS_VIEW_KEY.BACKGROUND) as DocBackground;
        const viewport = render.scene.getViewport(VIEWPORT_KEY.VIEW_MAIN)!;
        mainComponent.pageLayoutType = direction;
        background.pageLayoutType = direction;

        try {
            await vi.advanceTimersByTimeAsync(200);
            expect(capturedIdentity).toBeDefined();

            skeleton.beginExternalLayout({ reason: 'initial' });
            skeleton.applyLayoutPublication(first.publication, first.progress, range);
            if (delivery === 'reuse') {
                // Reuse the first changed page from a previous delivery in this generation.
                // The explicit pages that follow it are outside the draw bounds.
                skeleton.applyLayoutPublication({ ...second.publication, pages: second.publication.pages.slice(0, 1) }, {
                    ...second.progress,
                    publishedPageCount: 12,
                }, range);
                second.publication.pages = second.publication.pages.slice(1);
                second.publication.reusedPages = [{
                    start: 11,
                    end: 12,
                    publicationRevision: second.progress.publicationRevision,
                    offsetDelta: 1,
                }];
                second.progress.publicationRevision++;
            }

            const { docsLeft, docsTop } = mainComponent.getOffsetConfig();
            const viewBound = {
                top: docsTop,
                bottom: docsTop + (visible ? 9_400 : 8_400),
                left: docsLeft,
                right: docsLeft + (vertical ? 800 : 6_400),
            };
            const baseViewportInfo = viewport.calcViewportInfo();
            vi.spyOn(viewport, 'calcViewportInfo').mockImplementation(() => ({
                ...baseViewportInfo,
                viewBound,
                cacheBound: vertical ? viewBound : { ...viewBound, right: docsLeft + 7_400 },
            }));

            const dirty = vi.spyOn(background, 'makeDirty');
            dirty.mockClear();
            resolveStart({
                status: DocLayoutSessionStatus.ACCEPTED,
                step: { ...capturedIdentity!, ...second },
            });
            await vi.advanceTimersByTimeAsync(200);
            render.engine._beginFrame(200);
            await vi.advanceTimersByTimeAsync(20);

            const page = skeleton.getSkeletonData()!.pages[11];
            expect(page.isMaterializationPlaceholder).toBe(true);
            expect(vertical ? page.pageWidth : page.pageHeight).toBe(vertical ? 500 : 700);
            expect(dirty.mock.calls.length > 0).toBe(visible);
        } finally {
            worker.dispose();
            workerModel.dispose();
            registration.dispose();
            render.dispose();
            univer.dispose();
            root.remove();
        }
    });
});

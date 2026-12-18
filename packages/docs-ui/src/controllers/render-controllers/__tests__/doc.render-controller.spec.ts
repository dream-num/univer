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

import type { ICommandInfo, IDocumentData, IExecutionOptions } from '@univerjs/core';
import type { IDocLayoutExecutor } from '@univerjs/docs';
import type {
    DocBackground,
    Documents,
    IDocumentLayoutStepResult,
    IDocumentSkeletonPage,
    IPointerEvent,
    IRenderContext,
    RenderUnit,
} from '@univerjs/engine-render';
import {
    BooleanNumber,
    CustomDecorationType,
    CustomRangeType,
    DataStreamTreeTokenType,
    DOCS_NORMAL_EDITOR_UNIT_ID_KEY,
    DocumentDataModel,
    DocumentFlavor,
    DrawingTypeEnum,
    HorizontalAlign,
    ICommandService,
    ILogService,
    Injector,
    IUniverInstanceService,
    JSONX,
    LocaleService,
    LocaleType,
    NamedStyleType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    SectionType,
    SpacingRule,
    TableSizeType,
    TextXActionType,
    ThemeService,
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
    DocumentSkeleton,
    DocumentViewModel,
    FontCache,
    ICanvasColorService,
    IRenderManagerService,
    PageLayoutType,
    registerDocumentReferenceLayoutResolver,
    RenderManagerService,
} from '@univerjs/engine-render';
import * as render from '@univerjs/engine-render';
import { DocumentLayoutSession } from '@univerjs/engine-render/worker';
import { CanvasPopupService, ContextMenuService, ICanvasPopupService, IContextMenuService, ILayoutService } from '@univerjs/ui';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BehaviorSubject, NEVER, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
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
import { NodePositionConvertToCursor } from '../../../services/selection/convert-text-range';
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

const mockScrollBarProps: unknown[] = [];
const mockScrollAfterCallbacks: Array<() => void> = [];

function mockRenderSurface(): void {
    class MockScrollBar {
        constructor(...args: unknown[]) {
            mockScrollBarProps.push(args[1]);
        }
    }

    class MockViewport {
        onScrollAfter$ = {
            subscribeEvent: vi.fn((callback: () => void) => {
                mockScrollAfterCallbacks.push(callback);
                return {
                    dispose: vi.fn(() => {
                        const index = mockScrollAfterCallbacks.indexOf(callback);
                        if (index >= 0) {
                            mockScrollAfterCallbacks.splice(index, 1);
                        }
                    }),
                };
            }),
        };

        onMouseWheel() { }
    }

    vi.spyOn(NodePositionConvertToCursor.prototype, 'getRangePointData').mockImplementation((position) => {
        const top = (position?.page ?? 0) * 900 + 120;
        return {
            borderBoxPointGroup: [],
            contentBoxPointGroup: [[
                { x: 80, y: top },
                { x: 80, y: top },
                { x: 80, y: top + 20 },
                { x: 80, y: top + 20 },
            ]],
            cursorList: [],
        };
    });
    vi.spyOn(render, 'Viewport').mockImplementation(MockViewport as unknown as typeof render.Viewport);
    vi.spyOn(render, 'ScrollBar').mockImplementation(MockScrollBar as unknown as typeof render.ScrollBar);
}

function createControllerFixture(options?: {
    documentFlavor?: DocumentFlavor;
    fitToWidth?: {
        align?: 'center' | 'start';
        mode?: 'none' | 'fit-width';
        target?: 'viewport' | 'container';
    };
    pendingEditorBackgroundColor?: string | null;
    pages?: Array<Record<string, unknown>>;
    viewBound?: { bottom: number; left: number; right: number; top: number };
    layoutProgress?: Array<{
        complete: boolean;
        anchorReady: boolean;
        didPublishAnchor?: boolean;
        interactionWindowComplete?: boolean;
        elapsedTime: number;
        estimatedHeight?: number;
        estimatedPageCount?: number;
        laidOutThrough?: number;
        stableLaidOutThrough?: number;
        mode?: 'paginated' | 'continuous';
        pageCount?: number;
        publishedPageCount?: number;
        processedBlockCount?: number;
        totalBlockCount?: number;
    }>;
    anchorPageType?: number;
    anchorPage?: number;
    anchorPageAfterPublication?: number;
    activeRange?: {
        startOffset: number;
        endOffset: number;
        isActive: boolean;
    };
    selectionIsEditing?: boolean;
    drawings?: Record<string, {
        layoutType: PositionedObjectLayoutType;
        docTransform?: { positionH: { relativeFrom: ObjectRelativeFromH }; positionV: { relativeFrom: ObjectRelativeFromV } };
    }>;
    snapshot?: Partial<IDocumentData>;
    hasCompleteLayout?: boolean;
    initialSkeletonDataMissing?: boolean;
    useWorker?: boolean;
    workerCompletes?: boolean;
    publicationTarget?: DocumentSkeleton;
    workerCompletionPromise?: Promise<void>;
    workerReplacesProtectedPages?: boolean;
    focusedUnitId?: string;
    unitId?: string;
    supportsIncrementalLayout?: boolean;
    engineBeginFrame$?: Subject<number>;
    sceneParent?: { width: number; height: number };
    bottomReserve?: number;
    onWorkerStart?: (layoutInteractionService: DocLayoutInteractionService) => void;
}) {
    mockScrollBarProps.length = 0;
    mockScrollAfterCallbacks.length = 0;
    const commandCallbacks: Array<(command: ICommandInfo, options?: IExecutionOptions) => void> = [];
    const darkMode$ = new BehaviorSubject<boolean>(false);
    const currentTheme$ = new BehaviorSubject<unknown>({});
    const compositionStart$ = new Subject<Record<string, unknown> | null>();
    const compositionEnd$ = new Subject<Record<string, unknown> | null>();
    const canvasElement = { style: {} as Record<string, string> };
    const canvasColorService = {
        getRenderColor: vi.fn((color: string) => color),
    };
    const layoutProgress = [...(options?.layoutProgress ?? [{
        complete: true,
        anchorReady: true,
        elapsedTime: 1,
    }])];
    let didPublishAnchor = false;
    let skeletonDataReadCount = 0;
    let publicationApplied = false;
    const skeleton = {
        calculate: vi.fn(),
        startIncrementalLayout: vi.fn(() => 1),
        warmContinuousInteraction: vi.fn(),
        extendContinuousInteraction: vi.fn(),
        stepIncrementalLayout: vi.fn(() => {
            const progress = layoutProgress.shift() ?? {
                complete: true,
                anchorReady: true,
                elapsedTime: 1,
            };
            const publishesAnchor = progress.didPublishAnchor ??
                (!didPublishAnchor && !progress.complete && progress.anchorReady);
            didPublishAnchor ||= publishesAnchor;
            return {
                generation: 1,
                publicationRevision: progress.complete ? 2 : 1,
                didPublish: progress.anchorReady,
                didPublishAnchor: publishesAnchor,
                publishedPageCount: progress.publishedPageCount ?? 1,
                reason: 'edit',
                mode: (options?.documentFlavor ?? DocumentFlavor.TRADITIONAL) === DocumentFlavor.MODERN
                    ? 'continuous'
                    : 'paginated',
                cancelled: false,
                laidOutThrough: 1,
                stableLaidOutThrough: 1,
                pageCount: progress.pageCount ?? 1,
                processedBlockCount: 1,
                totalBlockCount: 1,
                estimatedPageCount: 1,
                estimatedHeight: 900,
                maxBlockDuration: 1,
                interactionWindowComplete: false,
                ...progress,
            };
        }),
        cancelIncrementalLayout: vi.fn(),
        beginExternalLayout: vi.fn(),
        cancelExternalLayout: vi.fn(),
        getAppliedPaginatedLayoutVersion: vi.fn<() => string | undefined>(() =>
            options?.publicationTarget?.getAppliedPaginatedLayoutVersion()
        ),
        getAppliedPaginatedPageCount: vi.fn<() => number>(() =>
            options?.publicationTarget?.getAppliedPaginatedPageCount() ?? 0
        ),
        getAppliedContinuousLayoutVersion: vi.fn<() => string | undefined>(() => undefined),
        applyLayoutPublication: vi.fn<DocumentSkeleton['applyLayoutPublication']>((...args) => {
            publicationApplied = true;
            if (options?.publicationTarget) {
                return options.publicationTarget.applyLayoutPublication(...args);
            }
            return { didReplaceProtectedPages: options?.workerReplacesProtectedPages ?? false };
        }),
        applyLayoutPagePublication: vi.fn<DocumentSkeleton['applyLayoutPagePublication']>((...args) =>
            options?.publicationTarget?.applyLayoutPagePublication(...args) ?? false
        ),
        getLayoutProgress: vi.fn(() => null),
        hasCompleteLayout: vi.fn(() => options?.hasCompleteLayout ?? true),
        findNodePositionByCharIndex: vi.fn(() => ({
            page: publicationApplied
                ? options?.anchorPageAfterPublication ?? options?.anchorPage ?? 0
                : options?.anchorPage ?? 0,
            pageType: options?.anchorPageType ?? 0,
        })),
        getSkeletonData: vi.fn(() => {
            if (options?.initialSkeletonDataMissing && skeletonDataReadCount++ === 0) {
                return null;
            }
            if (options?.publicationTarget) {
                return options.publicationTarget.getSkeletonData();
            }
            return {
                pages: options?.pages ?? [{
                    marginTop: 0,
                    pageWidth: 640,
                    pageHeight: 900,
                    sections: [],
                    skeDrawings: new Map(),
                    skeTables: new Map(),
                }],
            };
        }),
        getViewModel: vi.fn(() => ({
            getDataModel: vi.fn(() => ({
                getSnapshot: vi.fn(() => ({ disabled: false })),
            })),
        })),
    };
    const unitId = options?.unitId ?? 'doc-unit';
    const skeletonManager = {
        layoutRequested$: NEVER,
        currentSkeletonBefore$: new Subject(),
        getSkeleton: vi.fn(() => skeleton),
        supportsIncrementalLayout: vi.fn(() =>
            options?.supportsIncrementalLayout ?? (
                unitId !== DOCS_NORMAL_EDITOR_UNIT_ID_KEY &&
                (options?.documentFlavor ?? DocumentFlavor.TRADITIONAL) !== DocumentFlavor.UNSPECIFIED
            )),
        recalculate: vi.fn(() => {
            skeleton.calculate();
            return skeleton;
        }),
    };
    let activeViewBound = options?.viewBound ?? {
        bottom: 1_000,
        left: 0,
        right: 1_500,
        top: 0,
    };
    const viewport = {
        scrollX: 24,
        scrollY: 6_400,
        viewportScrollX: 48,
        viewportScrollY: 12_800,
        scrollByViewportDeltaVal: vi.fn(),
        calcViewportInfo: vi.fn(() => ({
            viewBound: activeViewBound,
        })),
    };
    const context = {
        unitId,
        unit: {
            documentStyle: {
                documentFlavor: options?.documentFlavor ?? DocumentFlavor.TRADITIONAL,
            },
            getUnitId: vi.fn(() => unitId),
            getSnapshot: vi.fn(() => ({
                documentStyle: {
                    documentFlavor: options?.documentFlavor ?? DocumentFlavor.TRADITIONAL,
                },
                drawings: options?.drawings,
                ...options?.snapshot,
            })),
        },
        scene: {
            width: 1_500,
            height: 1_000,
            attachControl: vi.fn(),
            onMouseWheel$: { subscribeEvent: vi.fn() },
            addLayer: vi.fn(),
            addObjects: vi.fn(),
            enableLayerCache: vi.fn(),
            transformByState: vi.fn(),
            getViewport: vi.fn(() => viewport),
            getParent: vi.fn(() => options?.sceneParent),
        },
        engine: {
            beginFrame$: options?.engineBeginFrame$,
            onTransformChange$: { subscribeEvent: vi.fn(() => ({ dispose: vi.fn() })) },
            canvasColorService,
            runRenderLoop: vi.fn(),
            stopRenderLoop: vi.fn(),
            getCanvas: vi.fn(() => ({
                getCanvasEle: vi.fn(() => canvasElement),
            })),
        },
        mainComponent: undefined as { width: number; height: number } | undefined,
        components: new Map(),
        activated$: new Subject<boolean>(),
    };
    const commandService = {
        onCommandExecuted: vi.fn((callback) => {
            commandCallbacks.push(callback);
            return { dispose: vi.fn() };
        }),
    };
    const pendingEditorRenderConfig = options?.pendingEditorBackgroundColor === undefined
        ? null
        : {
            canvasStyle: options.pendingEditorBackgroundColor == null
                ? {}
                : { backgroundColor: options.pendingEditorBackgroundColor },
        };
    const editorRenderConfig = pendingEditorRenderConfig;
    const pageLayoutService = {
        calculatePagePosition: vi.fn(),
        resolveSceneHeight: vi.fn((height: number) => height + (options?.bottomReserve ?? 0)),
    };
    const selectionManager = {
        textSelection$: NEVER,
        refreshSelection: vi.fn(),
        getActiveTextRange: vi.fn(() => options?.activeRange),
        getSelectionInfo: vi.fn(() => ({
            isEditing: options?.selectionIsEditing ?? (options?.activeRange != null),
            rectRanges: [],
            textRanges: options?.activeRange == null ? [] : [options.activeRange],
        })),
    };
    const selectionRenderService = {
        __attachScrollEvent: vi.fn(),
        isOnPointerEvent: false,
        onCompositionstart$: compositionStart$,
        onCompositionend$: compositionEnd$,
    };
    const backScrollController = {
        scrollToRange: vi.fn(),
    };
    const renderManagerService = {
        getRenderUnitById: vi.fn(() => ({
            with: vi.fn((token) => token === DocBackScrollRenderController
                ? backScrollController
                : skeletonManager),
        })),
    };
    let layoutInteractionService: DocLayoutInteractionService;
    const layoutExecutorService = {
        getExecutor: vi.fn(() => options?.useWorker ? {} : null),
        getPendingReferenceLayout: vi.fn(() => null),
        supportsReferenceLayout: vi.fn(() => true),
        getExecutorStatus: vi.fn(() => ({ state: 'active' })),
        recoverExecutor: vi.fn(() => Promise.resolve()),
        completeRecovery: vi.fn(),
        recordHydrationDuration: vi.fn(),
        startLayout: vi.fn<DocLayoutExecutorService['startLayout']>((identity) => {
            options?.onWorkerStart?.(layoutInteractionService);
            if (!options?.workerCompletes) {
                return new Promise(() => {});
            }

            const result: Awaited<ReturnType<DocLayoutExecutorService['startLayout']>> = {
                status: DocLayoutSessionStatus.ACCEPTED,
                step: {
                    ...identity,
                    modelRevision: 1,
                    metricsRevision: 1,
                    publication: {
                        kind: 'page',
                        left: 0,
                        top: 0,
                        st: 0,
                        resources: { reset: false, skeHeaders: [], skeFooters: [], skeListLevel: null, drawingAnchor: null },
                        pages: [],
                    },
                    progress: {
                        generation: 2,
                        publicationRevision: 1,
                        didPublish: true,
                        didPublishAnchor: true,
                        publishedPageCount: 20,
                        reason: 'edit',
                        mode: 'paginated',
                        complete: true,
                        cancelled: false,
                        anchorReady: true,
                        laidOutThrough: 20_000,
                        stableLaidOutThrough: 20_000,
                        pageCount: 20,
                        processedBlockCount: 100,
                        totalBlockCount: 100,
                        estimatedPageCount: 20,
                        estimatedHeight: 18_000,
                        elapsedTime: 20,
                        maxBlockDuration: 3,
                        interactionWindowComplete: false,
                    },
                },
            };
            return options.workerCompletionPromise
                ? options.workerCompletionPromise.then(() => result)
                : Promise.resolve(result);
        }),
        stepLayout: vi.fn(),
        publishBacklog: vi.fn(),
        getLayoutPage: vi.fn<DocLayoutExecutorService['getLayoutPage']>(),
        cancelLayout: vi.fn(() => Promise.resolve()),
        disposeLayoutMount: vi.fn(() => Promise.resolve()),
    };
    const injector = new Injector([
        [DocLayoutInteractionService],
        [ICommandService, { useValue: commandService }],
        [DocSelectionRenderService, { useValue: selectionRenderService }],
        [DocSkeletonManagerService, { useValue: skeletonManager }],
        [IEditorService, { useValue: {
            isEditor: vi.fn(() => editorRenderConfig != null),
            getEditor: vi.fn(() => null),
            getEditorRenderConfig: vi.fn(() => editorRenderConfig),
        } }],
        [IRenderManagerService, { useValue: renderManagerService }],
        [IUniverInstanceService, { useValue: {
            getCurrentUnitOfType: vi.fn(() => ({ getUnitId: vi.fn(() => unitId) })),
            getFocusedUnit: vi.fn(() => ({ getUnitId: vi.fn(() => options?.focusedUnitId ?? unitId) })),
        } }],
        [DocPageLayoutService, { useValue: pageLayoutService }],
        [DocSelectionManagerService, { useValue: selectionManager }],
        [DocViewScaleService, { useValue: {
            getOptions: vi.fn(() => ({
                mode: options?.fitToWidth?.mode ?? 'none',
                target: options?.fitToWidth?.target ?? 'viewport',
                align: options?.fitToWidth?.align ?? 'center',
            })),
        } }],
        [ThemeService, { useValue: { currentTheme$, darkMode$ } }],
        [DocLayoutExecutorService, { useValue: layoutExecutorService }],
        [ILogService, { useValue: { error: vi.fn(), warn: vi.fn() } }],
    ]);
    onTestFinished(() => injector.dispose());
    layoutInteractionService = injector.get(DocLayoutInteractionService);
    const controller = injector.createInstance(DocRenderController, context as unknown as IRenderContext<DocumentDataModel>);

    return {
        commandCallbacks,
        controller,
        context,
        canvasElement,
        canvasColorService,
        currentTheme$,
        darkMode$,
        skeletonManager,
        viewport,
        backScrollController,
        pageLayoutService,
        selectionManager,
        selectionRenderService,
        compositionStart$,
        compositionEnd$,
        layoutExecutorService,
        layoutInteractionService,
        setViewBound: (viewBound: { bottom: number; left: number; right: number; top: number }) => {
            activeViewBound = viewBound;
        },
        triggerScrollAfter: () => {
            for (const callback of mockScrollAfterCallbacks) {
                callback();
            }
        },
    };
}

describe('doc render controller', () => {
    beforeEach(mockRenderSurface);
    afterEach(() => vi.restoreAllMocks());

    it.each([
        [DocumentFlavor.TRADITIONAL, 'gray.100'],
        [DocumentFlavor.MODERN, 'gray.0'],
    ])('resolves the %s workspace background again when dark mode changes', (documentFlavor, backgroundToken) => {
        const { canvasColorService, canvasElement, darkMode$ } = createControllerFixture({ documentFlavor });
        canvasColorService.getRenderColor.mockImplementation((color: string) => `dark:${color}`);

        darkMode$.next(true);

        expect(canvasColorService.getRenderColor).toHaveBeenLastCalledWith(backgroundToken);
        expect(canvasElement.style.backgroundColor).toBe(`dark:${backgroundToken}`);
    });

    it('keeps the unspecified workspace background unchanged when dark mode changes', () => {
        const { canvasColorService, canvasElement, darkMode$ } = createControllerFixture({
            documentFlavor: DocumentFlavor.UNSPECIFIED,
        });
        canvasColorService.getRenderColor.mockImplementation((color: string) => `dark:${color}`);

        darkMode$.next(true);

        expect(canvasColorService.getRenderColor).not.toHaveBeenCalled();
        expect(canvasElement.style.backgroundColor).toBe('var(--univer-gray-100)');
    });

    it('resolves the workspace background again when the theme changes', () => {
        const { canvasColorService, canvasElement, currentTheme$ } = createControllerFixture({
            documentFlavor: DocumentFlavor.TRADITIONAL,
        });
        canvasColorService.getRenderColor.mockImplementation((color: string) => `theme:${color}`);

        currentTheme$.next({});

        expect(canvasColorService.getRenderColor).toHaveBeenLastCalledWith('gray.100');
        expect(canvasElement.style.backgroundColor).toBe('theme:gray.100');
    });

    it('disables only the horizontal scrollbar for container-fitted embedded docs', () => {
        createControllerFixture({
            fitToWidth: {
                mode: 'fit-width',
                target: 'container',
                align: 'start',
            },
        });

        expect(mockScrollBarProps[0]).toMatchObject({
            enableHorizontal: false,
        });
    });

    it('keeps the horizontal scrollbar for normal docs', () => {
        createControllerFixture();

        expect(mockScrollBarProps[0]).toMatchObject({
            enableHorizontal: true,
        });
    });

    it('treats a layout rerender without an explicit anchor as invalidated from the document start', () => {
        const { controller, skeletonManager } = createControllerFixture();
        const skeleton = skeletonManager.getSkeleton();

        controller.reRender('doc-unit');

        expect(skeleton.startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            anchor: 0,
            reason: 'edit',
        }));

        controller.dispose();
    });

    it('restarts an incomplete initial layout when a non-interactive rerender has no anchor', () => {
        const { controller, skeletonManager } = createControllerFixture({ hasCompleteLayout: false });
        const skeleton = skeletonManager.getSkeleton();

        controller.reRender('doc-unit');

        expect(skeleton.startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            reason: 'initial',
        }));
        expect(skeleton.startIncrementalLayout).not.toHaveBeenCalledWith(expect.objectContaining({
            anchor: 0,
        }));

        controller.dispose();
    });

    it('publishes the initial interaction window on Main before handing the tail to the Worker', async () => {
        const { controller, layoutExecutorService, skeletonManager } = createControllerFixture({
            useWorker: true,
            hasCompleteLayout: false,
            initialSkeletonDataMissing: true,
            pages: Array.from({ length: 5 }, () => ({
                pageWidth: 640,
                pageHeight: 900,
                skeDrawings: new Map(),
                skeTables: new Map(),
            })),
            layoutProgress: Array.from({ length: 5 }, (_, pageIndex) => ({
                complete: false,
                anchorReady: true,
                didPublishAnchor: pageIndex === 0,
                interactionWindowComplete: pageIndex === 4,
                elapsedTime: 1,
                pageCount: 20,
                publishedPageCount: pageIndex + 1,
            })),
        });
        const skeleton = skeletonManager.getSkeleton();

        skeletonManager.currentSkeletonBefore$.next(skeleton);

        expect(skeleton.startIncrementalLayout).toHaveBeenCalledTimes(1);
        expect(skeleton.startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            reason: 'initial',
        }));
        expect(skeleton.beginExternalLayout).not.toHaveBeenCalled();

        for (let pageIndex = 0; pageIndex < 5; pageIndex++) {
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }

        await vi.waitFor(() => {
            expect(skeleton.beginExternalLayout).toHaveBeenCalledWith({
                reason: 'initial',
                protectedRange: {
                    mode: 'paginated',
                    startPageIndex: 0,
                    endPageIndex: 4,
                },
            });
        });
        expect(layoutExecutorService.startLayout).toHaveBeenCalledTimes(1);

        controller.dispose();
    });

    it('refreshes page layout and selection after rich text mutations resize the document', async () => {
        const { commandCallbacks, pageLayoutService, selectionManager } = createControllerFixture();

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

        expect(pageLayoutService.calculatePagePosition).toHaveBeenCalledTimes(1);
        expect(selectionManager.refreshSelection).toHaveBeenCalledTimes(1);
    });

    it('coalesces synchronous changeset mutations into one incremental document layout', async () => {
        const { commandCallbacks, skeletonManager } = createControllerFixture();
        const mutation = {
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo;

        commandCallbacks[0](mutation, { fromChangeset: true });
        commandCallbacks[0](mutation, { fromChangeset: true });
        commandCallbacks[0](mutation, { fromChangeset: true });

        expect(skeletonManager.getSkeleton().calculate).not.toHaveBeenCalled();
        expect(skeletonManager.getSkeleton().startIncrementalLayout).not.toHaveBeenCalled();

        await Promise.resolve();

        expect(skeletonManager.getSkeleton().calculate).not.toHaveBeenCalled();
        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledTimes(1);
    });

    it('preserves a bounded changeset invalidation instead of restarting at zero', async () => {
        const { commandCallbacks, skeletonManager } = createControllerFixture({
            snapshot: {
                body: {
                    dataStream: 'x'.repeat(10_000),
                    tables: [{ tableId: 'table-1', startIndex: 4_000, endIndex: 8_000 }],
                },
            },
        });
        const mutation = {
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: JSONX.getInstance().replaceOp(
                    ['tableSource', 'table-1', 'tableColumns', 0, 'size', 'width', 'v'],
                    100,
                    120
                ),
            },
        } satisfies ICommandInfo;

        commandCallbacks[0](mutation, { fromChangeset: true });
        await Promise.resolve();

        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            anchor: 4_000,
            invalidation: { oldStart: 4_000, oldEnd: 8_000, newEnd: 8_000 },
        }));
    });

    it('does not start document layout when an overlay-only drawing moves', () => {
        const { commandCallbacks, skeletonManager } = createControllerFixture({
            drawings: {
                'drawing-1': {
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    docTransform: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE },
                    },
                },
            },
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: JSONX.getInstance().replaceOp(
                    ['drawings', 'drawing-1', 'docTransform', 'positionH'],
                    { posOffset: 10 },
                    { posOffset: 20 }
                ),
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.getSkeleton().startIncrementalLayout).not.toHaveBeenCalled();
        expect(skeletonManager.recalculate).not.toHaveBeenCalled();
    });

    function createLayoutInjector() {
        return new Injector([[LocaleService]]);
    }

    it('recalculates cell skeleton geometry when a dual-PAGE WRAP_NONE drawing inside a table cell moves while skipping root-page overlays', () => {
        const injector = createLayoutInjector();
        const T = DataStreamTreeTokenType;
        const tableStream = `${T.TABLE_START}${T.TABLE_ROW_START}${T.TABLE_CELL_START}\b\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
        const tableDataStream = `${tableStream}\r\b\r\n`;
        const rootBlockIndex = tableStream.length + 1;
        const initialSnapshot: IDocumentData = {
            id: 'doc-unit',
            body: {
                dataStream: tableDataStream,
                customBlocks: [
                    { startIndex: 3, blockId: 'cell-overlay' },
                    { startIndex: rootBlockIndex, blockId: 'root-overlay' },
                ],
                paragraphs: [
                    { startIndex: 4, paragraphId: 'cell-para' },
                    { startIndex: rootBlockIndex + 1, paragraphId: 'root-para' },
                ],
                sectionBreaks: [
                    { startIndex: 5, sectionId: 'cell-sec' },
                    { startIndex: rootBlockIndex + 2, sectionId: 'root-sec' },
                ],
                tables: [{ tableId: 'table-1', startIndex: 0, endIndex: tableStream.length }],
            },
            tableSource: {
                'table-1': {
                    tableId: 'table-1',
                    size: { type: TableSizeType.SPECIFIED, width: { v: 240 } },
                    tableRows: [{
                        tableCells: [{
                            margin: {
                                start: { v: 8 },
                                end: { v: 8 },
                                top: { v: 4 },
                                bottom: { v: 4 },
                            },
                            rowSpan: 1,
                            columnSpan: 1,
                            vAlign: 0,
                        }],
                        trHeight: { val: { v: 60 }, hRule: 1 },
                        cantSplit: 0,
                        isFirstRow: 1,
                        repeatHeaderRow: 0,
                    }],
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 240 } } }],
                    align: 0,
                    indent: { v: 0 },
                    textWrap: 0,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.COLUMN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    },
                    dist: { distB: 0, distL: 0, distR: 0, distT: 0 },
                    cellMargin: {
                        start: { v: 8 },
                        end: { v: 8 },
                        top: { v: 4 },
                        bottom: { v: 4 },
                    },
                },
            },
            drawings: {
                'cell-overlay': {
                    unitId: 'doc-unit',
                    subUnitId: 'doc-unit',
                    drawingId: 'cell-overlay',
                    drawingType: 0,
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    docTransform: {
                        size: { width: 40, height: 30 },
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 10 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 12 },
                    },
                },
                'root-overlay': {
                    unitId: 'doc-unit',
                    subUnitId: 'doc-unit',
                    drawingId: 'root-overlay',
                    drawingType: 0,
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    docTransform: {
                        size: { width: 40, height: 30 },
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 10 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 12 },
                    },
                },
            },
            drawingsOrder: ['cell-overlay', 'root-overlay'],
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 594, height: 840 },
                marginTop: 72,
                marginBottom: 72,
                marginLeft: 90,
                marginRight: 90,
            },
        };
        const model = injector.createInstance(DocumentDataModel, initialSnapshot);
        const locale = injector.get(LocaleService);
        const viewModel = injector.createInstance(DocumentViewModel, model);
        const realSkeleton = DocumentSkeleton.create(viewModel, locale);
        onTestFinished(() => {
            realSkeleton.dispose();
            viewModel.dispose();
            model.dispose();
            injector.dispose();
        });
        realSkeleton.calculate();

        const getCellDrawingLeft = () => [...realSkeleton.getSkeletonData()!.pages[0].skeTables.values()][0]
            .rows[0]
            .cells[0]
            .skeDrawings
            .get('cell-overlay')!
            .aLeft;
        const getRootDrawingLeft = () => realSkeleton.getSkeletonData()!.pages[0].skeDrawings.get('root-overlay')!.aLeft;

        const initialCellLeft = getCellDrawingLeft();
        const initialRootLeft = getRootDrawingLeft();

        const { commandCallbacks, skeletonManager } = createControllerFixture({
            snapshot: model.getSnapshot(),
        });
        vi.spyOn(skeletonManager.getSkeleton(), 'startIncrementalLayout').mockImplementation(() => {
            realSkeleton.makeDirty(true);
            realSkeleton.calculate();
            return 1;
        });

        // Root-page dual-PAGE WRAP_NONE overlay skips document layout; its skeleton entry stays unchanged.
        model.getSnapshot().drawings!['root-overlay'].docTransform.positionH.posOffset = 30;
        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: JSONX.getInstance().replaceOp(
                    ['drawings', 'root-overlay', 'docTransform', 'positionH'],
                    { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 10 },
                    { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 30 }
                ),
            },
        } satisfies ICommandInfo);
        expect(getRootDrawingLeft()).toBeCloseTo(initialRootLeft);

        // Table-cell dual-PAGE WRAP_NONE overlay requires layout and updates cell skeleton geometry by +20.
        model.getSnapshot().drawings!['cell-overlay'].docTransform.positionH.posOffset = 30;
        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: JSONX.getInstance().replaceOp(
                    ['drawings', 'cell-overlay', 'docTransform', 'positionH'],
                    { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 10 },
                    { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 30 }
                ),
            },
        } satisfies ICommandInfo);
        expect(getCellDrawingLeft()).toBeCloseTo(initialCellLeft + 20);
    });

    it.each([
        [ObjectRelativeFromH.MARGIN, ObjectRelativeFromV.PAGE],
        [ObjectRelativeFromH.COLUMN, ObjectRelativeFromV.PAGE],
        [ObjectRelativeFromH.PAGE, ObjectRelativeFromV.MARGIN],
        [ObjectRelativeFromH.PAGE, ObjectRelativeFromV.LINE],
        [ObjectRelativeFromH.PAGE, ObjectRelativeFromV.PARAGRAPH],
    ])('refreshes the skeleton when a relative overlay moves (%s, %s)', (horizontal, vertical) => {
        const { commandCallbacks, skeletonManager } = createControllerFixture({
            drawings: {
                'drawing-1': {
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    docTransform: {
                        positionH: { relativeFrom: horizontal as ObjectRelativeFromH },
                        positionV: { relativeFrom: vertical as ObjectRelativeFromV },
                    },
                },
            },
        });
        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: JSONX.getInstance().replaceOp(
                    ['drawings', 'drawing-1', 'docTransform', 'positionV', 'posOffset'],
                    10,
                    20
                ),
            },
        } satisfies ICommandInfo);
        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledTimes(1);
    });

    it('does not start document layout when only the drawing stacking order changes', () => {
        const { commandCallbacks, skeletonManager } = createControllerFixture();

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: JSONX.getInstance().moveOp(
                    ['drawingsOrder', 0],
                    ['drawingsOrder', 1]
                ),
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.getSkeleton().startIncrementalLayout).not.toHaveBeenCalled();
        expect(skeletonManager.recalculate).not.toHaveBeenCalled();
    });

    it.each([
        PositionedObjectLayoutType.INLINE,
        PositionedObjectLayoutType.WRAP_SQUARE,
        PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
    ])('reflows when a layout-participating drawing moves (layout type %s)', (layoutType) => {
        const { commandCallbacks, skeletonManager } = createControllerFixture({
            drawings: {
                'drawing-1': { layoutType },
            },
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: JSONX.getInstance().replaceOp(
                    ['drawings', 'drawing-1', 'docTransform', 'positionV'],
                    { posOffset: 10 },
                    { posOffset: 20 }
                ),
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledTimes(1);
        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            deferForeground: true,
        }));
    });

    it.each([
        PositionedObjectLayoutType.INLINE,
        PositionedObjectLayoutType.WRAP_SQUARE,
    ])('does not reflow when only drawing accessibility metadata changes (layout type %s)', (layoutType) => {
        const { commandCallbacks, skeletonManager } = createControllerFixture({
            drawings: {
                'drawing-1': { layoutType },
            },
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: JSONX.getInstance().replaceOp(
                    ['drawings', 'drawing-1', 'title'],
                    'Old title',
                    'New title'
                ),
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.getSkeleton().startIncrementalLayout).not.toHaveBeenCalled();
        expect(skeletonManager.recalculate).not.toHaveBeenCalled();
    });

    it('reflows when a drawing switches between wrapping and overlay layout', () => {
        const { commandCallbacks, skeletonManager } = createControllerFixture({
            drawings: {
                'drawing-1': {
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                },
            },
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: JSONX.getInstance().replaceOp(
                    ['drawings', 'drawing-1', 'layoutType'],
                    PositionedObjectLayoutType.WRAP_SQUARE,
                    PositionedObjectLayoutType.WRAP_NONE
                ),
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledTimes(1);
    });

    it('does not recompute global page positions while synchronously reaching the edit anchor', () => {
        const { commandCallbacks, pageLayoutService, selectionManager } = createControllerFixture({
            layoutProgress: [
                {
                    complete: false,
                    anchorReady: false,
                    elapsedTime: 1,
                },
                {
                    complete: false,
                    anchorReady: true,
                    didPublishAnchor: true,
                    elapsedTime: 2,
                },
            ],
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);

        expect(pageLayoutService.calculatePagePosition).not.toHaveBeenCalled();
        expect(selectionManager.refreshSelection).toHaveBeenCalledTimes(1);
    });

    it('refreshes selection without repositioning the document from a stable incomplete anchor page', async () => {
        const { commandCallbacks, pageLayoutService, selectionManager } = createControllerFixture({
            layoutProgress: [{
                complete: false,
                anchorReady: true,
                elapsedTime: 1,
            }],
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

        expect(pageLayoutService.calculatePagePosition).not.toHaveBeenCalled();
        expect(selectionManager.refreshSelection).toHaveBeenCalledTimes(1);
    });

    it('publishes the edited page on the main thread before handing the tail to the Worker', async () => {
        const { commandCallbacks, controller, layoutExecutorService, selectionManager, skeletonManager } = createControllerFixture({
            useWorker: true,
            pages: Array.from({ length: 5 }, () => ({
                pageWidth: 640,
                pageHeight: 900,
                skeDrawings: new Map(),
                skeTables: new Map(),
            })),
            layoutProgress: Array.from({ length: 5 }, (_, pageIndex) => ({
                complete: false,
                anchorReady: true,
                didPublishAnchor: pageIndex === 0,
                elapsedTime: 1,
                pageCount: 20,
                publishedPageCount: pageIndex + 1,
            })),
        });
        const skeleton = skeletonManager.getSkeleton();

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);

        expect(skeleton.startIncrementalLayout).toHaveBeenCalledTimes(1);
        expect(skeleton.startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            reuseUnaffectedTail: false,
        }));
        expect(skeleton.beginExternalLayout).not.toHaveBeenCalled();

        for (let pageIndex = 0; pageIndex < 5; pageIndex++) {
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }

        expect(selectionManager.refreshSelection).toHaveBeenCalledTimes(1);
        expect(skeleton.beginExternalLayout).not.toHaveBeenCalled();

        await vi.waitFor(() => {
            expect(skeleton.beginExternalLayout).toHaveBeenCalledWith({
                reason: 'edit',
                protectedRange: {
                    mode: 'paginated',
                    startPageIndex: 0,
                    endPageIndex: 4,
                },
            });
        });
        expect(layoutExecutorService.startLayout).toHaveBeenCalledTimes(1);

        controller.dispose();
    });

    it('allows Worker pages beyond the published Main window to refresh progressively', async () => {
        const { commandCallbacks, controller, skeletonManager } = createControllerFixture({
            useWorker: true,
            pages: Array.from({ length: 8 }, () => ({
                pageWidth: 640,
                pageHeight: 900,
                sections: [{}],
                skeDrawings: new Map(),
                skeTables: new Map(),
            })),
            layoutProgress: [{
                complete: false,
                anchorReady: true,
                didPublishAnchor: true,
                interactionWindowComplete: true,
                elapsedTime: 1,
                pageCount: 20,
                publishedPageCount: 1,
            }],
        });
        const skeleton = skeletonManager.getSkeleton();

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);

        await vi.waitFor(() => {
            expect(skeleton.beginExternalLayout).toHaveBeenCalledWith({
                reason: 'edit',
                protectedRange: {
                    mode: 'paginated',
                    startPageIndex: 0,
                    endPageIndex: 0,
                },
            });
        });

        controller.dispose();
    });

    it('does not rebuild the active Main selection when the Worker only publishes the unprotected tail', async () => {
        const { commandCallbacks, controller, selectionManager } = createControllerFixture({
            useWorker: true,
            workerCompletes: true,
            pages: Array.from({ length: 5 }, () => ({
                pageWidth: 640,
                pageHeight: 900,
                skeDrawings: new Map(),
                skeTables: new Map(),
            })),
            layoutProgress: Array.from({ length: 5 }, (_, pageIndex) => ({
                complete: false,
                anchorReady: true,
                didPublishAnchor: pageIndex === 0,
                elapsedTime: 1,
                pageCount: 20,
                publishedPageCount: pageIndex + 1,
            })),
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);

        await vi.waitFor(() => {
            expect(selectionManager.refreshSelection).toHaveBeenCalledTimes(1);
        });
        await new Promise<void>((resolve) => setTimeout(resolve, 180));
        await vi.waitFor(() => {
            expect(selectionManager.refreshSelection).toHaveBeenCalledTimes(1);
        });

        controller.dispose();
    });

    it('defers the final Worker publication while a document menu interaction is active', async () => {
        vi.useFakeTimers();
        let releaseInteraction: (() => void) | undefined;
        let completeWorker: (() => void) | undefined;
        try {
            const workerCompletionPromise = new Promise<void>((resolve) => {
                completeWorker = resolve;
            });
            const { commandCallbacks, controller, skeletonManager } = createControllerFixture({
                useWorker: true,
                workerCompletes: true,
                workerCompletionPromise,
                onWorkerStart: (layoutInteractionService) => {
                    const interaction = layoutInteractionService.beginInteraction();
                    releaseInteraction = () => interaction.dispose();
                },
                pages: Array.from({ length: 5 }, () => ({
                    pageWidth: 640,
                    pageHeight: 900,
                    skeDrawings: new Map(),
                    skeTables: new Map(),
                })),
                layoutProgress: [{
                    complete: false,
                    anchorReady: true,
                    didPublishAnchor: true,
                    interactionWindowComplete: true,
                    elapsedTime: 1,
                    pageCount: 20,
                    publishedPageCount: 5,
                }],
            });
            const skeleton = skeletonManager.getSkeleton();

            commandCallbacks[0]({
                id: RichTextEditingMutation.id,
                params: {
                    unitId: 'doc-unit',
                    actions: [],
                },
            } satisfies ICommandInfo);

            await vi.advanceTimersByTimeAsync(150);
            completeWorker?.();
            await vi.advanceTimersByTimeAsync(1_000);

            expect(skeleton.applyLayoutPublication).not.toHaveBeenCalled();

            releaseInteraction?.();
            await vi.advanceTimersByTimeAsync(100);
            expect(skeleton.applyLayoutPublication).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(50);
            await vi.advanceTimersByTimeAsync(16);
            expect(skeleton.applyLayoutPublication).toHaveBeenCalledTimes(1);

            controller.dispose();
        } finally {
            releaseInteraction?.();
            vi.useRealTimers();
        }
    });

    it('rebuilds a divergent protected selection as an active editing selection', async () => {
        const { commandCallbacks, controller, selectionManager } = createControllerFixture({
            useWorker: true,
            workerCompletes: true,
            workerReplacesProtectedPages: true,
            activeRange: {
                startOffset: 2_630,
                endOffset: 2_630,
                isActive: true,
            },
            pages: Array.from({ length: 5 }, () => ({
                pageWidth: 640,
                pageHeight: 900,
                skeDrawings: new Map(),
                skeTables: new Map(),
            })),
            layoutProgress: Array.from({ length: 5 }, (_, pageIndex) => ({
                complete: false,
                anchorReady: true,
                didPublishAnchor: pageIndex === 0,
                elapsedTime: 1,
                pageCount: 20,
                publishedPageCount: pageIndex + 1,
            })),
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);

        await new Promise<void>((resolve) => setTimeout(resolve, 180));
        await vi.waitFor(() => {
            expect(selectionManager.refreshSelection).toHaveBeenLastCalledWith({
                unitId: 'doc-unit',
                subUnitId: 'doc-unit',
            }, true);
        });

        controller.dispose();
    });

    it('does not scroll a programmatic Worker mutation without an active editing selection', async () => {
        const { commandCallbacks, controller, selectionManager, viewport } = createControllerFixture({
            useWorker: true,
            workerCompletes: true,
            workerReplacesProtectedPages: true,
            activeRange: {
                startOffset: 2_630,
                endOffset: 2_630,
                isActive: true,
            },
            selectionIsEditing: false,
            anchorPage: 0,
            anchorPageAfterPublication: 1,
            pages: Array.from({ length: 5 }, () => ({
                pageWidth: 640,
                pageHeight: 900,
                skeDrawings: new Map(),
                skeTables: new Map(),
            })),
            layoutProgress: [{
                complete: false,
                anchorReady: true,
                didPublishAnchor: true,
                elapsedTime: 1,
                pageCount: 5,
                publishedPageCount: 1,
            }],
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                textRanges: null,
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 10 },
                        { t: 'i', len: 1, body: { dataStream: 'B' } },
                    ],
                }],
            },
        } satisfies ICommandInfo);

        await new Promise<void>((resolve) => setTimeout(resolve, 180));

        expect(viewport.scrollByViewportDeltaVal).not.toHaveBeenCalled();
        expect(selectionManager.refreshSelection).toHaveBeenLastCalledWith({
            unitId: 'doc-unit',
            subUnitId: 'doc-unit',
        }, false);

        controller.dispose();
    });

    it('clears recovery on Worker completion when Main already published the complete Modern layout', async () => {
        vi.useFakeTimers();
        try {
            let finishWorker!: () => void;
            const workerCompletionPromise = new Promise<void>((resolve) => {
                finishWorker = resolve;
            });
            const { commandCallbacks, controller, layoutExecutorService, skeletonManager } = createControllerFixture({
                documentFlavor: DocumentFlavor.MODERN,
                useWorker: true,
                workerCompletes: true,
                workerCompletionPromise,
                activeRange: { startOffset: 2, endOffset: 2, isActive: true },
                layoutProgress: [{
                    mode: 'continuous',
                    complete: true,
                    anchorReady: true,
                    didPublishAnchor: true,
                    elapsedTime: 1,
                    pageCount: 1,
                    publishedPageCount: 1,
                }],
            });
            commandCallbacks[0]({
                id: RichTextEditingMutation.id,
                params: {
                    unitId: 'doc-unit',
                    actions: ['body', {
                        et: 'text-x',
                        e: [
                            { t: 'r', len: 2 },
                            { t: 'i', len: 1, body: { dataStream: 'A' } },
                        ],
                    }],
                },
            } satisfies ICommandInfo);
            await vi.advanceTimersByTimeAsync(1_000);
            expect(layoutExecutorService.startLayout).toHaveBeenCalledOnce();
            layoutExecutorService.completeRecovery.mockClear();

            finishWorker();
            await vi.advanceTimersByTimeAsync(1_000);
            expect(layoutExecutorService.completeRecovery).toHaveBeenCalledWith('doc-unit');
            expect(skeletonManager.getSkeleton().applyLayoutPublication).not.toHaveBeenCalled();
            controller.dispose();
        } finally {
            vi.useRealTimers();
        }
    });

    it('protects the Main continuous block window before handing a Modern tail to the Worker', async () => {
        const { commandCallbacks, controller, layoutExecutorService, skeletonManager } = createControllerFixture({
            documentFlavor: DocumentFlavor.MODERN,
            useWorker: true,
            activeRange: {
                startOffset: 300,
                endOffset: 300,
                isActive: true,
            },
            layoutProgress: [20, 21, 22, 24].map((processedBlockCount, index) => ({
                complete: false,
                anchorReady: true,
                didPublishAnchor: index === 0,
                elapsedTime: 1,
                laidOutThrough: 500,
                stableLaidOutThrough: 480,
                mode: 'continuous',
                pageCount: 1,
                publishedPageCount: 1,
                processedBlockCount,
                totalBlockCount: 100,
            })),
        });
        const skeleton = skeletonManager.getSkeleton();
        skeleton.getAppliedContinuousLayoutVersion.mockReturnValue('complete-worker-layout');

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);

        expect(skeleton.startIncrementalLayout).toHaveBeenCalledTimes(1);
        await vi.waitFor(() => {
            expect(skeleton.beginExternalLayout).toHaveBeenCalledWith({
                reason: 'edit',
                protectedRange: {
                    mode: 'continuous',
                    startOffset: 300,
                    endOffset: 480,
                },
            });
        });
        expect(layoutExecutorService.startLayout).toHaveBeenCalledTimes(1);
        expect(layoutExecutorService.startLayout.mock.calls[0][1]).toMatchObject({
            acknowledgedLayoutVersion: 'complete-worker-layout',
            appliedLayoutVersion: 'complete-worker-layout',
        });

        controller.dispose();
    });

    it('uses a sole post-edit range as the foreground caret anchor without requiring isActive', () => {
        const { commandCallbacks, controller, skeletonManager } = createControllerFixture({
            documentFlavor: DocumentFlavor.MODERN,
            useWorker: true,
            activeRange: {
                startOffset: 300,
                endOffset: 300,
                isActive: true,
            },
            layoutProgress: [{
                complete: false,
                anchorReady: true,
                didPublishAnchor: true,
                elapsedTime: 1,
                laidOutThrough: 301,
                stableLaidOutThrough: 300,
                mode: 'continuous',
                pageCount: 1,
                publishedPageCount: 1,
                processedBlockCount: 20,
                totalBlockCount: 100,
            }],
        });
        const skeleton = skeletonManager.getSkeleton();

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
                textRanges: [{
                    startOffset: 301,
                    endOffset: 301,
                    collapsed: true,
                }],
            },
        } satisfies ICommandInfo);

        expect(skeleton.startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            anchor: 301,
            priorityAnchor: 301,
        }));

        controller.dispose();
    });

    it('protects the visible Modern continuous suffix instead of a fixed block count', () => {
        const { commandCallbacks, controller, skeletonManager } = createControllerFixture({
            documentFlavor: DocumentFlavor.MODERN,
            useWorker: true,
            viewBound: { bottom: 400, left: 0, right: 1_000, top: 0 },
            pages: [{
                marginTop: 20,
                pageWidth: 640,
                pageHeight: Number.POSITIVE_INFINITY,
                sections: [{
                    top: 0,
                    columns: [{
                        lines: [
                            { ed: 120, top: 100 },
                            { ed: 360, top: 380 },
                            { ed: 900, top: 760 },
                            { ed: 1_200, top: 900 },
                        ],
                    }],
                }],
                skeDrawings: new Map(),
                skeTables: new Map(),
            }],
            activeRange: {
                startOffset: 300,
                endOffset: 300,
                isActive: true,
            },
        });
        const skeleton = skeletonManager.getSkeleton();

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                textRanges: [{
                    startOffset: 301,
                    endOffset: 301,
                    collapsed: true,
                }],
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 300 },
                        { t: 'i', len: 1, body: { dataStream: 'A' } },
                    ],
                }],
            },
        } satisfies ICommandInfo);

        expect(skeleton.startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            reason: 'edit',
            foregroundEndOffset: 361,
        }));
        controller.dispose();
    });

    it('does not hand the interaction window to the Worker during IME composition', async () => {
        vi.useFakeTimers();
        try {
            const { commandCallbacks, compositionEnd$, compositionStart$, controller, layoutExecutorService } = createControllerFixture({
                useWorker: true,
                pages: Array.from({ length: 5 }, () => ({
                    pageWidth: 640,
                    pageHeight: 900,
                    skeDrawings: new Map(),
                    skeTables: new Map(),
                })),
                layoutProgress: [{
                    complete: false,
                    anchorReady: true,
                    didPublishAnchor: true,
                    elapsedTime: 1,
                    pageCount: 20,
                    publishedPageCount: 1,
                }, {
                    complete: false,
                    anchorReady: true,
                    elapsedTime: 1,
                    pageCount: 20,
                    publishedPageCount: 5,
                }],
            });

            commandCallbacks[0]({
                id: RichTextEditingMutation.id,
                params: {
                    unitId: 'doc-unit',
                    actions: [],
                },
            } satisfies ICommandInfo);
            await vi.advanceTimersByTimeAsync(0);
            compositionStart$.next({});
            await vi.advanceTimersByTimeAsync(1_000);

            expect(layoutExecutorService.startLayout).not.toHaveBeenCalled();

            compositionEnd$.next({});
            await vi.advanceTimersByTimeAsync(149);
            expect(layoutExecutorService.startLayout).not.toHaveBeenCalled();
            await vi.advanceTimersByTimeAsync(17);
            expect(layoutExecutorService.startLayout).toHaveBeenCalledTimes(1);

            controller.dispose();
        } finally {
            vi.useRealTimers();
        }
    });

    it('restarts a deferred interaction window when IME begins before the Worker handoff is queued', async () => {
        vi.useFakeTimers();
        try {
            const { compositionEnd$, compositionStart$, controller, layoutExecutorService } = createControllerFixture({
                useWorker: true,
                pages: Array.from({ length: 5 }, () => ({
                    pageWidth: 640,
                    pageHeight: 900,
                    skeDrawings: new Map(),
                    skeTables: new Map(),
                })),
                layoutProgress: [{
                    complete: false,
                    anchorReady: true,
                    didPublishAnchor: true,
                    elapsedTime: 1,
                    pageCount: 20,
                    publishedPageCount: 1,
                }],
            });

            controller.reRender('doc-unit', undefined, undefined, undefined, true, false, true);
            compositionStart$.next({});
            await vi.advanceTimersByTimeAsync(1_000);
            expect(layoutExecutorService.startLayout).not.toHaveBeenCalled();

            compositionEnd$.next({});
            await vi.advanceTimersByTimeAsync(1_000);

            expect(layoutExecutorService.startLayout).toHaveBeenCalledTimes(1);
            controller.dispose();
        } finally {
            vi.useRealTimers();
        }
    });

    it('does not restart a completed layout when IME composition makes no changes', async () => {
        vi.useFakeTimers();
        try {
            const { compositionEnd$, compositionStart$, controller, skeletonManager } = createControllerFixture({
                useWorker: true,
                workerCompletes: true,
                layoutProgress: [{
                    complete: true,
                    anchorReady: true,
                    didPublishAnchor: true,
                    elapsedTime: 1,
                    pageCount: 5,
                    publishedPageCount: 5,
                }],
            });
            const skeleton = skeletonManager.getSkeleton();

            controller.reRender('doc-unit', undefined, undefined, undefined, true, false, true);
            await vi.advanceTimersByTimeAsync(1_000);
            expect(skeleton.startIncrementalLayout).toHaveBeenCalledTimes(1);

            compositionStart$.next({});
            compositionEnd$.next({});
            await vi.advanceTimersByTimeAsync(1_000);

            expect(skeleton.startIncrementalLayout).toHaveBeenCalledTimes(1);
            controller.dispose();
        } finally {
            vi.useRealTimers();
        }
    });

    it('keeps a newer layout scheduled during IME instead of replaying the cancelled request', async () => {
        vi.useFakeTimers();
        try {
            const { compositionEnd$, compositionStart$, controller, skeletonManager } = createControllerFixture({
                useWorker: true,
                layoutProgress: [{
                    complete: false,
                    anchorReady: true,
                    didPublishAnchor: true,
                    elapsedTime: 1,
                    pageCount: 20,
                    publishedPageCount: 1,
                }],
            });
            const skeleton = skeletonManager.getSkeleton();

            controller.reRender('doc-unit', 1, undefined, undefined, true, false, true);
            compositionStart$.next({});
            controller.reRender('doc-unit', 7, undefined, undefined, true, false, true);
            compositionEnd$.next({});
            await vi.advanceTimersByTimeAsync(1_000);

            expect(skeleton.startIncrementalLayout).toHaveBeenCalledTimes(2);
            expect(skeleton.startIncrementalLayout).toHaveBeenLastCalledWith(expect.objectContaining({
                anchor: 7,
            }));
            controller.dispose();
        } finally {
            vi.useRealTimers();
        }
    });

    it('does not hand the interaction window to the Worker during pointer selection', async () => {
        vi.useFakeTimers();
        try {
            const { commandCallbacks, controller, layoutExecutorService, selectionRenderService } = createControllerFixture({
                useWorker: true,
                pages: Array.from({ length: 5 }, () => ({
                    pageWidth: 640,
                    pageHeight: 900,
                    skeDrawings: new Map(),
                    skeTables: new Map(),
                })),
                layoutProgress: [{
                    complete: false,
                    anchorReady: true,
                    didPublishAnchor: true,
                    elapsedTime: 1,
                    pageCount: 20,
                    publishedPageCount: 1,
                }, {
                    complete: false,
                    anchorReady: true,
                    elapsedTime: 1,
                    pageCount: 20,
                    publishedPageCount: 5,
                }],
            });

            commandCallbacks[0]({
                id: RichTextEditingMutation.id,
                params: {
                    unitId: 'doc-unit',
                    actions: [],
                },
            } satisfies ICommandInfo);
            selectionRenderService.isOnPointerEvent = true;
            await vi.advanceTimersByTimeAsync(600);

            expect(layoutExecutorService.startLayout).not.toHaveBeenCalled();

            selectionRenderService.isOnPointerEvent = false;
            await vi.advanceTimersByTimeAsync(150);
            expect(layoutExecutorService.startLayout).toHaveBeenCalledTimes(1);

            controller.dispose();
        } finally {
            vi.useRealTimers();
        }
    });

    it('continues starting Worker tail computation while a document menu interaction is active', async () => {
        vi.useFakeTimers();
        try {
            const { commandCallbacks, controller, layoutExecutorService, layoutInteractionService } = createControllerFixture({
                useWorker: true,
                pages: Array.from({ length: 5 }, () => ({
                    pageWidth: 640,
                    pageHeight: 900,
                    skeDrawings: new Map(),
                    skeTables: new Map(),
                })),
                layoutProgress: [{
                    complete: false,
                    anchorReady: true,
                    didPublishAnchor: true,
                    interactionWindowComplete: true,
                    elapsedTime: 1,
                    pageCount: 20,
                    publishedPageCount: 5,
                }],
            });

            commandCallbacks[0]({
                id: RichTextEditingMutation.id,
                params: {
                    unitId: 'doc-unit',
                    actions: [],
                },
            } satisfies ICommandInfo);
            const interaction = layoutInteractionService.beginInteraction();

            await vi.advanceTimersByTimeAsync(150);

            expect(layoutExecutorService.startLayout).toHaveBeenCalledTimes(1);

            interaction.dispose();
            controller.dispose();
        } finally {
            vi.useRealTimers();
        }
    });

    it('discards a pending Worker handoff when a newer local edit arrives', async () => {
        vi.useFakeTimers();
        try {
            const { commandCallbacks, controller, layoutExecutorService } = createControllerFixture({
                useWorker: true,
                pages: Array.from({ length: 5 }, () => ({
                    pageWidth: 640,
                    pageHeight: 900,
                    skeDrawings: new Map(),
                    skeTables: new Map(),
                })),
                layoutProgress: Array.from({ length: 4 }, (_, index) => ({
                    complete: false,
                    anchorReady: true,
                    didPublishAnchor: index % 2 === 0,
                    elapsedTime: 1,
                    pageCount: 20,
                    publishedPageCount: index % 2 === 0 ? 1 : 5,
                })),
            });
            const mutation = {
                id: RichTextEditingMutation.id,
                params: {
                    unitId: 'doc-unit',
                    actions: [],
                },
            } satisfies ICommandInfo;

            commandCallbacks[0](mutation);
            await vi.advanceTimersByTimeAsync(100);
            commandCallbacks[0](mutation);
            await vi.advanceTimersByTimeAsync(149);
            expect(layoutExecutorService.startLayout).not.toHaveBeenCalled();
            await vi.advanceTimersByTimeAsync(17);

            expect(layoutExecutorService.startLayout).toHaveBeenCalledTimes(1);

            controller.dispose();
        } finally {
            vi.useRealTimers();
        }
    });

    it('composes a Worker edit batch from its earliest dirty anchor', async () => {
        vi.useFakeTimers();
        try {
            const { commandCallbacks, controller, layoutExecutorService } = createControllerFixture({
                useWorker: true,
                pages: Array.from({ length: 12 }, () => ({
                    pageWidth: 640,
                    pageHeight: 900,
                    skeDrawings: new Map(),
                    skeTables: new Map(),
                })),
                layoutProgress: Array.from({ length: 3 }, () => ({
                    complete: false,
                    anchorReady: true,
                    didPublishAnchor: true,
                    interactionWindowComplete: true,
                    elapsedTime: 1,
                    pageCount: 20,
                    publishedPageCount: 5,
                })),
            });
            const mutations = [{
                retain: 2_630,
                text: '现在',
                range: 2_632,
            }, {
                retain: 2_632,
                text: '\r',
                range: 2_633,
            }, {
                retain: 2_633,
                text: 'ISSUE-ENTER',
                range: 2_644,
            }];

            for (const mutation of mutations) {
                commandCallbacks[0]({
                    id: RichTextEditingMutation.id,
                    params: {
                        unitId: 'doc-unit',
                        textRanges: [{
                            startOffset: mutation.range,
                            endOffset: mutation.range,
                            collapsed: true,
                            isActive: true,
                        }],
                        actions: ['body', {
                            et: 'text-x',
                            e: [
                                { t: 'r', len: mutation.retain },
                                { t: 'i', len: mutation.text.length, body: { dataStream: mutation.text } },
                            ],
                        }],
                    },
                } satisfies ICommandInfo);
            }

            await vi.advanceTimersByTimeAsync(150);

            expect(layoutExecutorService.startLayout).toHaveBeenCalledTimes(1);
            expect(layoutExecutorService.startLayout.mock.calls[0][1]).toEqual({
                reason: 'edit',
                anchor: 2_630,
                priorityAnchor: 2_630,
                appliedPageCount: 0,
                materializedPageRange: { startPageIndex: 0, endPageIndex: 4 },
                protectedPageRange: { startPageIndex: 0, endPageIndex: 4 },
                publicationLimits: DocLayoutExecutorService.workerPublicationLimits,
                invalidation: {
                    oldStart: 2_630,
                    oldEnd: 2_630,
                    newEnd: 2_644,
                },
            });

            controller.dispose();
        } finally {
            vi.useRealTimers();
        }
    });

    function createPaginatedTestDocumentData(texts: string[]): IDocumentData {
        let offset = 0;
        const paragraphs = texts.map((text, index) => {
            offset += text.length;
            return {
                paragraphId: `p${index}`,
                startIndex: offset - 1,
                paragraphStyle: { pageBreakBefore: index > 0 ? BooleanNumber.TRUE : BooleanNumber.FALSE },
            };
        });
        return {
            id: 'doc-unit',
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 640, height: 900 },
            },
            body: {
                dataStream: `${texts.join('')}\n`,
                paragraphs,
                sectionBreaks: [{ startIndex: offset, sectionId: 'body' }],
            },
        };
    }

    function extractSkeletonPageText(page: IDocumentSkeletonPage): string {
        return page.sections.flatMap((section) =>
            section.columns.flatMap((column) =>
                column.lines.flatMap((line) =>
                    line.divides.flatMap((divide) =>
                        divide.glyphGroup.map((glyph) => glyph.content)
                    )
                )
            )
        ).join('');
    }

    function createPaginatedWorkerTestHarness(options: {
        initialTexts: string[];
        anchorPage: number;
        activeRange: { startOffset: number; endOffset: number; isActive: boolean };
        viewBound: { bottom: number; left: number; right: number; top: number };
        foregroundSteps: number;
        seedInitialWorkerRange?: { startPageIndex: number; endPageIndex: number };
        startWorkUnits?: number;
        stepWorkUnits?: number;
        modelRevision?: number;
        getLayoutVersion: () => string;
        onBeforeStep?: () => void;
        onPacket?: (step: IDocumentLayoutStepResult) => Promise<void> | void;
        onGetPage?: (pageIndex: number, page: ReturnType<DocumentLayoutSession['getPage']>) => Promise<void> | void;
    }) {
        const injector = createLayoutInjector();
        const model = injector.createInstance(DocumentDataModel, createPaginatedTestDocumentData(options.initialTexts));
        const locale = injector.get(LocaleService);
        const viewModel = injector.createInstance(DocumentViewModel, model);
        const main = DocumentSkeleton.create(viewModel, locale);
        const worker = injector.createInstance(DocumentLayoutSession, model, locale);
        onTestFinished(() => {
            worker.dispose();
            main.dispose();
            model.dispose();
            injector.dispose();
        });

        const pageCount = options.initialTexts.length;
        if (options.seedInitialWorkerRange != null) {
            const range = options.seedInitialWorkerRange;
            main.beginExternalLayout({ reason: 'initial' });
            const generation = worker.start({ reason: 'initial', layoutVersion: 'v0' });
            for (let i = 0; i < pageCount * 2; i++) {
                const step = worker.step(generation, 100, 4, range);
                if (step.publication) {
                    main.applyLayoutPublication(step.publication, step.progress, range);
                }
                if (step.progress.complete) {
                    break;
                }
            }
        } else {
            main.calculate();
        }

        const fixture = createControllerFixture({
            useWorker: true,
            publicationTarget: main,
            anchorPage: options.anchorPage,
            activeRange: options.activeRange,
            viewBound: options.viewBound,
            layoutProgress: Array.from({ length: options.foregroundSteps }, () => ({
                complete: false,
                anchorReady: true,
                didPublishAnchor: true,
                interactionWindowComplete: true,
                elapsedTime: 1,
                pageCount,
                publishedPageCount: 1,
                laidOutThrough: 10,
            })),
        });
        const { commandCallbacks, layoutExecutorService } = fixture;
        const modelRevision = options.modelRevision ?? 1;
        const startWorkUnits = options.startWorkUnits ?? 1;
        const stepWorkUnits = options.stepWorkUnits ?? 2;

        layoutExecutorService.getLayoutPage.mockImplementation(async (request) => {
            const page = worker.getPage(request.pageIndex);
            await options.onGetPage?.(request.pageIndex, page);
            return { ...request, modelRevision, metricsRevision: 1, page };
        });
        layoutExecutorService.startLayout.mockImplementation(async (identity, startOptions) => {
            main.beginExternalLayout({ reason: startOptions.reason });
            const generation = worker.start({ ...startOptions, layoutVersion: options.getLayoutVersion() });
            let step = worker.step(generation, 100, startWorkUnits, startOptions.materializedPageRange);
            while (!step.progress.didPublish && !step.progress.complete) {
                step = worker.step(generation, 100, startWorkUnits, startOptions.materializedPageRange);
            }
            return {
                status: DocLayoutSessionStatus.ACCEPTED,
                step: { ...identity, modelRevision, metricsRevision: 1, ...step },
            };
        });
        layoutExecutorService.stepLayout.mockImplementation(async (request) => {
            options.onBeforeStep?.();
            const step = worker.step(request.generation, 100, stepWorkUnits, request.materializedPageRange);
            await options.onPacket?.(step);
            return { ...request, modelRevision, metricsRevision: 1, ...step };
        });
        layoutExecutorService.publishBacklog.mockImplementation(async (request) => {
            options.onBeforeStep?.();
            const step = worker.publishBacklog(request.generation, request.materializedPageRange);
            await options.onPacket?.(step);
            return { ...request, modelRevision, metricsRevision: 1, ...step };
        });

        const applyEdit = (nextTexts: string[], offset: number, actions: unknown[]) => {
            model.reset(createPaginatedTestDocumentData(nextTexts));
            viewModel.reset(model);
            worker.resetDataModel(model);
            commandCallbacks[0]({
                id: RichTextEditingMutation.id,
                params: {
                    unitId: 'doc-unit',
                    textRanges: [{ startOffset: offset, endOffset: offset, collapsed: true, isActive: true }],
                    actions,
                },
            } satisfies ICommandInfo);
        };

        const runUntilAppliedVersion = async (version: string, maxTicks = 60) => {
            for (let tick = 0; tick < maxTicks && main.getAppliedPaginatedLayoutVersion() !== version; tick++) {
                await vi.advanceTimersByTimeAsync(150);
            }
        };

        return { ...fixture, main, worker, applyEdit, runUntilAppliedVersion };
    }

    it('keeps the last visible pages and a newly added visible page materialized when editing at the end of a document', async () => {
        vi.useFakeTimers();
        let controller: DocRenderController | undefined;
        try {
            const pageCount = 20;
            const paragraph = 'Page\r';
            const initialTexts = Array.from({ length: pageCount }, () => paragraph);
            const anchor = paragraph.length * pageCount - 1;
            const layoutVersion = 'last-page-growth';
            const harness = createPaginatedWorkerTestHarness({
                initialTexts,
                anchorPage: pageCount - 1,
                activeRange: { startOffset: anchor, endOffset: anchor, isActive: true },
                viewBound: { top: 17_600, bottom: 17_800, left: 0, right: 640 },
                foregroundSteps: 1,
                startWorkUnits: 4,
                stepWorkUnits: 4,
                getLayoutVersion: () => layoutVersion,
            });
            controller = harness.controller;
            expect(harness.main.getSkeletonData()!.pages).toHaveLength(pageCount);

            // Apply a real edit that appends a new page at the end of the document.
            harness.applyEdit(
                [...initialTexts, 'Added\r'],
                anchor + 6,
                ['body', { et: 'text-x', e: [{ t: 'r', len: anchor }, { t: 'i', len: 6, body: { dataStream: 'Added\r' } }] }]
            );
            await harness.runUntilAppliedVersion(layoutVersion, 30);

            const pages = harness.main.getSkeletonData()!.pages;
            expect(harness.main.getAppliedPaginatedLayoutVersion()).toBe(layoutVersion);
            expect(pages).toHaveLength(pageCount + 1);
            expect(harness.layoutExecutorService.getLayoutPage).not.toHaveBeenCalled();
            expect(pages.slice(-5).every((page) =>
                page.sections.length > 0 && !page.isMaterializationPlaceholder && !page.isLayoutPlaceholder
            )).toBe(true);
            expect(extractSkeletonPageText(pages[pageCount])).toContain('Added');
        } finally {
            controller?.dispose();
            vi.useRealTimers();
        }
    });

    it.each([
        ['insert-first-paragraph', (texts: string[]) => [`X${texts[0]}`, ...texts.slice(1)]],
        ['replace-all-paragraphs', (texts: string[]) => texts.map((_, index) => `Updated${index}\r`)],
    ])('does not issue empty page fetches for unpublished pages when scrolling during %s', async (label, buildEditedTexts) => {
        vi.useFakeTimers();
        let controller: DocRenderController | undefined;
        try {
            const pageCount = 18;
            const initialTexts = Array.from({ length: pageCount }, (_, index) => `Page${index}\r`);
            let emptyFetchCount = 0;
            let didScrollMidLayout = false;
            const layoutVersion = 'v1';

            const harness = createPaginatedWorkerTestHarness({
                initialTexts,
                anchorPage: 0,
                activeRange: { startOffset: 0, endOffset: 0, isActive: true },
                viewBound: { top: 0, bottom: 800, left: 0, right: 640 },
                foregroundSteps: 2,
                seedInitialWorkerRange: { startPageIndex: 0, endPageIndex: 4 },
                modelRevision: 2,
                getLayoutVersion: () => layoutVersion,
                onGetPage: (_pageIndex, page) => {
                    if (page == null) {
                        emptyFetchCount++;
                    }
                },
                onBeforeStep: () => {
                    if (didScrollMidLayout) {
                        return;
                    }
                    const progress = harness.main.getLayoutProgress();
                    if (progress == null || progress.complete || progress.publishedPageCount >= pageCount) {
                        return;
                    }
                    didScrollMidLayout = true;
                    const unpublished = harness.main.getSkeletonData()!.pages.slice(progress.publishedPageCount);
                    expect(unpublished.length).toBeGreaterThan(0);
                    expect(unpublished.every((page) =>
                        page.isLayoutPlaceholder && !page.isMaterializationPlaceholder && page.characterIndex === undefined
                    )).toBe(true);
                    // Scroll to the last 5 pages while trailing pages are still unpublished.
                    harness.setViewBound({ top: 15_000, bottom: 15_800, left: 0, right: 640 });
                    harness.triggerScrollAfter();
                },
            });
            controller = harness.controller;
            expect(harness.main.getSkeletonData()!.pages).toHaveLength(pageCount);
            expect(harness.main.getSkeletonData()!.pages.slice(5).every((page) => page.isMaterializationPlaceholder)).toBe(true);

            const editedTexts = buildEditedTexts(initialTexts);
            const oldBodyText = initialTexts.join('');
            const newBodyText = editedTexts.join('');
            harness.applyEdit(
                editedTexts,
                1,
                label === 'replace-all-paragraphs'
                    ? ['body', { et: 'text-x', e: [{ t: 'd', len: oldBodyText.length }, { t: 'i', len: newBodyText.length, body: { dataStream: newBodyText } }] }]
                    : ['body', { et: 'text-x', e: [{ t: 'i', len: 1, body: { dataStream: 'X' } }] }]
            );
            await harness.runUntilAppliedVersion(layoutVersion);

            expect(didScrollMidLayout).toBe(true);
            expect(emptyFetchCount).toBe(0);
            expect(harness.main.getAppliedPaginatedLayoutVersion()).toBe(layoutVersion);
            const finalPages = harness.main.getSkeletonData()!.pages;
            expect(finalPages).toHaveLength(pageCount);
            expect(finalPages.slice(-5).every((page) =>
                page.sections.length > 0 && !page.isMaterializationPlaceholder && !page.isLayoutPlaceholder
            )).toBe(true);
            expect(extractSkeletonPageText(finalPages[pageCount - 1])).toContain(editedTexts[pageCount - 1].replace('\r', ''));
        } finally {
            controller?.dispose();
            vi.useRealTimers();
        }
    });

    it('materializes an already-published compact page when scrolling during flight and ignores stale fetches after a newer edit', async () => {
        vi.useFakeTimers();
        let controller: DocRenderController | undefined;
        try {
            const pageCount = 12;
            const initialTexts = Array.from({ length: pageCount }, (_, index) => `Page${index}\r`);
            let layoutVersion = 'v1';
            let holdCompactPacket = true;
            let inFlightCompactPageIndex = -1;
            let releaseStep: (() => void) | null = null;
            let deferPageFetch = false;
            let deferredPageIndex = -1;
            let resolveDeferredFetch: (() => void) | null = null;
            const fetchedPages: number[] = [];

            const harness = createPaginatedWorkerTestHarness({
                initialTexts,
                anchorPage: 0,
                activeRange: { startOffset: 0, endOffset: 0, isActive: true },
                viewBound: { top: 0, bottom: 800, left: 0, right: 640 },
                foregroundSteps: 2,
                getLayoutVersion: () => layoutVersion,
                onGetPage: async (pageIndex) => {
                    fetchedPages.push(pageIndex);
                    if (deferPageFetch) {
                        deferPageFetch = false;
                        deferredPageIndex = pageIndex;
                        await new Promise<void>((resolve) => {
                            resolveDeferredFetch = resolve;
                        });
                    }
                },
                onPacket: async (step) => {
                    if (!holdCompactPacket || step.progress.complete || step.publication?.kind !== 'page') {
                        return;
                    }
                    const compactEntry = step.publication.pages.find((entry) => entry.page.isMaterializationPlaceholder);
                    if (compactEntry == null) {
                        return;
                    }
                    holdCompactPacket = false;
                    inFlightCompactPageIndex = compactEntry.pageIndex;
                    // Scroll the viewport onto the already-published compact page before Main receives this packet.
                    const targetTop = inFlightCompactPageIndex * 910;
                    harness.setViewBound({ top: targetTop, bottom: targetTop + 800, left: 0, right: 640 });
                    await new Promise<void>((resolve) => {
                        releaseStep = resolve;
                    });
                },
            });
            controller = harness.controller;

            const editedV1 = initialTexts.map((_, index) => `First${index}\r`);
            const v1BodyText = editedV1.join('');
            harness.applyEdit(
                editedV1,
                0,
                ['body', { et: 'text-x', e: [{ t: 'd', len: initialTexts.join('').length }, { t: 'i', len: v1BodyText.length, body: { dataStream: v1BodyText } }] }]
            );

            for (let i = 0; i < 30; i++) {
                if (releaseStep != null) {
                    break;
                }
                await vi.advanceTimersByTimeAsync(100);
            }
            expect(releaseStep).not.toBeNull();
            expect(inFlightCompactPageIndex).toBeGreaterThanOrEqual(5);
            releaseStep!();
            await vi.advanceTimersByTimeAsync(100);

            // The compact page arrived while layout is still incomplete and with zero reused pages;
            // Main must fetch and materialize it immediately.
            expect(fetchedPages).toContain(inFlightCompactPageIndex);
            const materializedPage = harness.main.getSkeletonData()!.pages[inFlightCompactPageIndex];
            expect(materializedPage.sections.length).toBeGreaterThan(0);
            expect(materializedPage.isMaterializationPlaceholder).toBeFalsy();
            expect(extractSkeletonPageText(materializedPage)).toContain(`First${inFlightCompactPageIndex}`);

            // Finish v1, then trigger a deferred fetch and supersede it with a newer edit (v2).
            await harness.runUntilAppliedVersion('v1', 30);
            expect(harness.main.getSkeletonData()!.pages[10].isMaterializationPlaceholder).toBe(true);

            deferPageFetch = true;
            harness.setViewBound({ top: 9_100, bottom: 9_900, left: 0, right: 640 });
            harness.triggerScrollAfter();
            await vi.advanceTimersByTimeAsync(10);
            expect(resolveDeferredFetch).not.toBeNull();
            expect(deferredPageIndex).toBeGreaterThanOrEqual(7);

            layoutVersion = 'v2';
            const editedV2 = initialTexts.map((_, index) => `Second${index}\r`);
            const v2BodyText = editedV2.join('');
            harness.applyEdit(
                editedV2,
                0,
                ['body', { et: 'text-x', e: [{ t: 'd', len: v1BodyText.length }, { t: 'i', len: v2BodyText.length, body: { dataStream: v2BodyText } }] }]
            );
            await harness.runUntilAppliedVersion('v2', 40);
            expect(harness.main.getAppliedPaginatedLayoutVersion()).toBe('v2');
            expect(extractSkeletonPageText(harness.main.getSkeletonData()!.pages[deferredPageIndex])).toContain(`Second${deferredPageIndex}`);

            // Resolving the stale v1 fetch must not overwrite v2's page at the exact deferred index.
            resolveDeferredFetch!();
            await vi.advanceTimersByTimeAsync(50);
            expect(extractSkeletonPageText(harness.main.getSkeletonData()!.pages[deferredPageIndex])).toContain(`Second${deferredPageIndex}`);
        } finally {
            controller?.dispose();
            vi.useRealTimers();
        }
    });

    it('restarts the Worker handoff quiet window when the user keeps interacting', async () => {
        vi.useFakeTimers();
        try {
            const { commandCallbacks, controller, layoutExecutorService } = createControllerFixture({
                useWorker: true,
                pages: Array.from({ length: 12 }, () => ({
                    pageWidth: 640,
                    pageHeight: 900,
                    skeDrawings: new Map(),
                    skeTables: new Map(),
                })),
                layoutProgress: [{
                    complete: false,
                    anchorReady: true,
                    didPublishAnchor: true,
                    interactionWindowComplete: true,
                    elapsedTime: 1,
                    pageCount: 20,
                    publishedPageCount: 5,
                }],
            });

            commandCallbacks[0]({
                id: RichTextEditingMutation.id,
                params: {
                    unitId: 'doc-unit',
                    textRanges: [{
                        startOffset: 2_631,
                        endOffset: 2_631,
                        collapsed: true,
                        isActive: true,
                    }],
                    actions: ['body', {
                        et: 'text-x',
                        e: [
                            { t: 'r', len: 2_630 },
                            { t: 'i', len: 1, body: { dataStream: 'A' } },
                        ],
                    }],
                },
            } satisfies ICommandInfo);

            await vi.advanceTimersByTimeAsync(100);
            document.dispatchEvent(new KeyboardEvent('keydown'));
            await vi.advanceTimersByTimeAsync(149);
            expect(layoutExecutorService.startLayout).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(1);
            expect(layoutExecutorService.startLayout).toHaveBeenCalledOnce();

            controller.dispose();
        } finally {
            vi.useRealTimers();
        }
    });

    it('derives the incremental anchor from a body TextX edit when text ranges are absent', async () => {
        const { backScrollController, commandCallbacks, selectionManager, skeletonManager, viewport } = createControllerFixture();
        document.dispatchEvent(new KeyboardEvent('keydown'));
        viewport.scrollX = 0;
        viewport.scrollY = 900;
        viewport.viewportScrollX = 0;
        viewport.viewportScrollY = 1_800;
        document.dispatchEvent(new Event('beforeinput'));
        selectionManager.refreshSelection.mockImplementation(() => {
            viewport.scrollX = 0;
            viewport.scrollY = 1_200;
            viewport.viewportScrollX = 0;
            viewport.viewportScrollY = 2_400;
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                textRanges: null,
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 1_792 },
                        { t: 'i', len: 1, body: { dataStream: 'Z' } },
                    ],
                }],
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith({
            reason: 'edit',
            anchor: 1_792,
            priorityAnchor: undefined,
            invalidation: {
                oldStart: 1_792,
                oldEnd: 1_792,
                newEnd: 1_793,
            },
            waitForHyphenationPatterns: true,
        });
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        expect(viewport.scrollByViewportDeltaVal).not.toHaveBeenCalled();
        // The foreground skeleton is sufficient to paint the edited glyph, but its
        // page coordinates are not stable until the background pass reaches a page
        // boundary. Never back-scroll with those transient coordinates.
        expect(backScrollController.scrollToRange).not.toHaveBeenCalled();
    });

    it.each([
        { useWorker: false, remoteCaret: undefined },
        { useWorker: true, remoteCaret: undefined },
        { useWorker: true, remoteCaret: 18 },
        { useWorker: true, remoteCaret: 9_000 },
    ])('invalidates disjoint paragraph formats with $useWorker Worker and remote caret $remoteCaret', ({ useWorker, remoteCaret }) => {
        const { commandCallbacks, controller, skeletonManager } = createControllerFixture({
            useWorker,
            activeRange: remoteCaret == null ? undefined : { startOffset: remoteCaret, endOffset: remoteCaret, isActive: true },
        });
        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                textRanges: [{ startOffset: 7, endOffset: 26, collapsed: false, isActive: true }],
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 12 },
                        { t: 'r', len: 1, body: { dataStream: '', paragraphs: [{ startIndex: 0, bullet: { listId: 'list', listType: 'BULLET_LIST', nestingLevel: 0 } }] } },
                        { t: 'r', len: 5 },
                        { t: 'r', len: 1, body: { dataStream: '', paragraphs: [{ startIndex: 0, bullet: { listId: 'list', listType: 'BULLET_LIST', nestingLevel: 0 } }] } },
                        { t: 'r', len: 7 },
                        { t: 'r', len: 1, body: { dataStream: '', paragraphs: [{ startIndex: 0, bullet: { listId: 'list', listType: 'BULLET_LIST', nestingLevel: 0 } }] } },
                        { t: 'r', len: 6 },
                    ],
                }],
            },
        } satisfies ICommandInfo, remoteCaret == null ? undefined : { fromCollab: true });

        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            anchor: remoteCaret != null && remoteCaret > 27 ? remoteCaret : 12,
            invalidation: { oldStart: 12, oldEnd: 27, newEnd: 27 },
        }));
        controller.dispose();
    });

    it('derives the incremental invalidation from a body TextX edit composed with table metadata', () => {
        const { commandCallbacks, skeletonManager } = createControllerFixture({
            snapshot: {
                body: {
                    dataStream: 'x'.repeat(2_000),
                    tables: [{ tableId: 'table-1', startIndex: 1_200, endIndex: 1_800 }],
                },
            },
        });
        const textAction = JSONX.getInstance().editOp([
            { t: TextXActionType.RETAIN, len: 1_500 },
            { t: TextXActionType.INSERT, len: 1, body: { dataStream: 'Z' } },
        ], ['body']);
        const tableAction = JSONX.getInstance().replaceOp(
            ['tableSource', 'table-1', 'tableRows', 0, 'trHeight', 'val', 'v'],
            20,
            24
        );

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                textRanges: null,
                actions: JSONX.compose(textAction, tableAction),
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            anchor: 1_200,
            invalidation: {
                oldStart: 1_200,
                oldEnd: 1_799,
                newEnd: 1_800,
            },
        }));
    });

    it('keeps a deleted table on its TextX invalidation instead of restarting at zero', () => {
        const { commandCallbacks, skeletonManager } = createControllerFixture({
            snapshot: {
                body: {
                    dataStream: 'x'.repeat(6_000),
                    tables: [],
                },
            },
        });
        const textAction = JSONX.getInstance().editOp([
            { t: TextXActionType.RETAIN, len: 4_000 },
            { t: TextXActionType.DELETE, len: 1_000 },
        ], ['body']);
        const tableAction = JSONX.getInstance().removeOp(['tableSource', 'table-1'], { tableId: 'table-1' });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                textRanges: [{ startOffset: 4_000, endOffset: 4_000, collapsed: true }],
                actions: JSONX.compose(textAction, tableAction),
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            anchor: 4_000,
            invalidation: {
                oldStart: 4_000,
                oldEnd: 5_000,
                newEnd: 4_000,
            },
        }));
    });

    it.each([
        {
            name: 'table metadata',
            actions: JSONX.getInstance().replaceOp(
                ['tableSource', 'table-1', 'tableColumns', 0, 'size', 'width', 'v'],
                100,
                120
            ),
            snapshot: {
                body: {
                    dataStream: 'x'.repeat(10_000),
                    tables: [{ tableId: 'table-1', startIndex: 4_000, endIndex: 8_000 }],
                },
            },
            expected: { oldStart: 4_000, oldEnd: 8_000, newEnd: 8_000 },
        },
        {
            name: 'column-group metadata',
            actions: JSONX.getInstance().replaceOp(
                ['body', 'columnGroups', 0, 'columns', 0, 'widthRatio'],
                1,
                2
            ),
            snapshot: {
                body: {
                    dataStream: 'x'.repeat(10_000),
                    columnGroups: [{
                        columnGroupId: 'columns-1',
                        startIndex: 3_000,
                        endIndex: 6_999,
                        columns: [],
                    }],
                },
            },
            expected: { oldStart: 3_000, oldEnd: 7_000, newEnd: 7_000 },
        },
        {
            name: 'block-range metadata',
            actions: JSONX.getInstance().replaceOp(
                ['body', 'blockRanges', 0, 'blockType'],
                'quote',
                'code'
            ),
            snapshot: {
                body: {
                    dataStream: 'x'.repeat(10_000),
                    blockRanges: [{
                        blockId: 'block-1',
                        blockType: 'code',
                        startIndex: 2_500,
                        endIndex: 2_999,
                    }],
                },
            },
            expected: { oldStart: 2_500, oldEnd: 3_000, newEnd: 3_000 },
        },
        {
            name: 'layout-participating drawing metadata',
            actions: JSONX.getInstance().replaceOp(
                ['drawings', 'drawing-1', 'docTransform', 'size', 'height'],
                100,
                140
            ),
            snapshot: {
                body: {
                    dataStream: 'x'.repeat(10_000),
                    customBlocks: [{ blockId: 'drawing-1', startIndex: 7_500 }],
                },
                drawings: {
                    'drawing-1': {
                        drawingId: 'drawing-1',
                        layoutType: PositionedObjectLayoutType.INLINE,
                    },
                },
            },
            expected: { oldStart: 7_500, oldEnd: 7_501, newEnd: 7_501 },
        },
        {
            name: 'list metadata',
            actions: JSONX.getInstance().replaceOp(
                ['lists', 'list-1', 'nestingLevel', 0, 'glyphFormat'],
                '%1.',
                '(%1)'
            ),
            snapshot: {
                body: {
                    dataStream: 'x'.repeat(10_000),
                    paragraphs: [{
                        paragraphId: 'paragraph-1',
                        startIndex: 2_000,
                        bullet: { listId: 'list-1', listType: 'ordered', nestingLevel: 0 },
                    }, {
                        paragraphId: 'paragraph-2',
                        startIndex: 8_000,
                        bullet: { listId: 'list-1', listType: 'ordered', nestingLevel: 0 },
                    }],
                },
            },
            expected: { oldStart: 2_000, oldEnd: 8_001, newEnd: 8_001 },
        },
        {
            name: 'a rendered page break',
            actions: JSONX.getInstance().replaceOp(
                ['body', 'renderedPageBreaks', 0],
                5_000,
                5_100
            ),
            snapshot: {
                body: {
                    dataStream: 'x'.repeat(10_000),
                    renderedPageBreaks: [5_100],
                },
            },
            expected: { oldStart: 5_000, oldEnd: 5_101, newEnd: 5_101 },
        },
        {
            name: 'a referenced document style and its dependent style',
            actions: JSONX.getInstance().replaceOp(
                ['styles', 'base-style', 'paragraphStyle', 'spaceBelow', 'v'],
                0,
                12
            ),
            snapshot: {
                body: {
                    dataStream: 'x'.repeat(10_000),
                    paragraphs: [{
                        paragraphId: 'paragraph-1',
                        startIndex: 3_000,
                        styleId: 'base-style',
                    }, {
                        paragraphId: 'paragraph-2',
                        startIndex: 7_000,
                        styleId: 'dependent-style',
                    }],
                },
                styles: {
                    'base-style': { name: 'Base', type: 1 },
                    'dependent-style': { name: 'Dependent', type: 1, basedOn: 'base-style' },
                },
            },
            expected: { oldStart: 3_000, oldEnd: 7_001, newEnd: 7_001 },
        },
    ])('derives a bounded invalidation for $name', ({ actions, expected, snapshot }) => {
        const { commandCallbacks, skeletonManager } = createControllerFixture({
            snapshot: snapshot as Partial<IDocumentData>,
            drawings: snapshot.drawings as never,
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                textRanges: null,
                actions,
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            anchor: expected.oldStart,
            invalidation: expected,
        }));
    });

    it('hands the bounded table invalidation to the Worker instead of restarting at zero', async () => {
        vi.useFakeTimers();
        try {
            const { commandCallbacks, controller, layoutExecutorService } = createControllerFixture({
                useWorker: true,
                snapshot: {
                    body: {
                        dataStream: 'x'.repeat(10_000),
                        tables: [{ tableId: 'table-1', startIndex: 4_000, endIndex: 8_000 }],
                    },
                },
                layoutProgress: [{
                    complete: false,
                    anchorReady: true,
                    didPublishAnchor: true,
                    interactionWindowComplete: true,
                    elapsedTime: 1,
                    pageCount: 20,
                    publishedPageCount: 5,
                }],
            });

            commandCallbacks[0]({
                id: RichTextEditingMutation.id,
                params: {
                    unitId: 'doc-unit',
                    actions: JSONX.getInstance().replaceOp(
                        ['tableSource', 'table-1', 'tableColumns', 0, 'size', 'width', 'v'],
                        100,
                        120
                    ),
                },
            } satisfies ICommandInfo);
            await vi.advanceTimersByTimeAsync(150);

            expect(layoutExecutorService.startLayout).toHaveBeenCalledWith(
                expect.anything(),
                expect.objectContaining({
                    reason: 'edit',
                    anchor: 4_000,
                    priorityAnchor: 4_000,
                    invalidation: { oldStart: 4_000, oldEnd: 8_000, newEnd: 8_000 },
                }),
                expect.any(Number)
            );
            controller.dispose();
        } finally {
            vi.useRealTimers();
        }
    });

    it('keeps document-wide mutations on the conservative document-start path', () => {
        const { commandCallbacks, skeletonManager } = createControllerFixture();

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: JSONX.getInstance().replaceOp(
                    ['documentStyle', 'marginTop'],
                    72,
                    96
                ),
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            anchor: 0,
            invalidation: undefined,
        }));
    });

    it('marks layout-metadata-only mutations as safe for structural tail reuse', () => {
        const { commandCallbacks, controller, skeletonManager } = createControllerFixture({
            pages: [
                {
                    marginTop: 0,
                    pageWidth: 640,
                    pageHeight: 900,
                    sections: [],
                    skeDrawings: new Map(),
                    skeTables: new Map(),
                },
                {
                    isMaterializationPlaceholder: true,
                    marginTop: 0,
                    pageWidth: 640,
                    pageHeight: 900,
                    sections: [],
                    skeDrawings: new Map(),
                    skeTables: new Map(),
                },
            ],
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                textRanges: [{ startOffset: 104, endOffset: 104, collapsed: true, isActive: true }],
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 100 },
                        {
                            t: 'r',
                            len: 4,
                            body: {
                                dataStream: '',
                                customRanges: [{
                                    startIndex: 0,
                                    endIndex: 3,
                                    rangeId: 'link',
                                    rangeType: CustomRangeType.HYPERLINK,
                                }],
                            },
                            oldBody: {
                                dataStream: '',
                                textRuns: [{ st: 0, ed: 4, ts: { ff: 'Arial', fs: 12 } }],
                                sectionBreaks: [],
                                customDecorations: [{ id: 'comment', type: 0, startIndex: 0, endIndex: 3 }],
                                customRanges: [],
                            },
                            coverType: 1,
                        },
                    ],
                }],
                segmentId: '',
                trigger: 'docs.command.add-hyper-link',
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            reason: 'edit',
            anchor: 100,
            priorityAnchor: 104,
            invalidation: { oldStart: 100, oldEnd: 104, newEnd: 104 },
            allowMetadataOnlyStructuralTailReuse: true,
        }));
        expect((controller as unknown as { _pendingWorkerEditBatch: unknown })._pendingWorkerEditBatch).toBeNull();

        skeletonManager.getSkeleton().startIncrementalLayout.mockClear();
        const undoCommand = {
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                textRanges: [{ startOffset: 104, endOffset: 104, collapsed: true, isActive: true }],
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 100 },
                        {
                            t: 'r',
                            len: 4,
                            body: {
                                dataStream: '',
                                textRuns: [{ st: 0, ed: 4, ts: { ff: 'Arial', fs: 12 } }],
                                sectionBreaks: [],
                                customDecorations: [{ id: 'comment', type: 0, startIndex: 0, endIndex: 3 }],
                                customRanges: [],
                            },
                            oldBody: {
                                dataStream: '',
                                textRuns: [{ st: 0, ed: 4, ts: { ff: 'Arial', fs: 12 } }],
                                sectionBreaks: [],
                                customDecorations: [{ id: 'comment', type: 0, startIndex: 0, endIndex: 3 }],
                                customRanges: [{
                                    startIndex: 0,
                                    endIndex: 3,
                                    rangeId: 'link',
                                    rangeType: CustomRangeType.HYPERLINK,
                                }],
                            },
                            coverType: 1,
                        },
                    ],
                }],
                segmentId: '',
                trigger: 'univer.command.undo',
            },
        } satisfies ICommandInfo;
        commandCallbacks[0](undoCommand);

        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            allowMetadataOnlyStructuralTailReuse: true,
        }));
        expect((controller as unknown as { _pendingWorkerEditBatch: unknown })._pendingWorkerEditBatch).toBeNull();

        skeletonManager.getSkeleton().startIncrementalLayout.mockClear();
        const formattingCommand = structuredClone(undoCommand);
        const formattingAction = (formattingCommand.params.actions[1] as {
            e: Array<{ oldBody?: { textRuns?: Array<{ ts: { fs?: number } }> } }>;
        }).e[1];
        formattingAction.oldBody!.textRuns![0].ts.fs = 14;
        commandCallbacks[0](formattingCommand);
        expect(skeletonManager.getSkeleton().startIncrementalLayout).not.toHaveBeenCalledWith(expect.objectContaining({
            allowMetadataOnlyStructuralTailReuse: true,
        }));

        skeletonManager.getSkeleton().startIncrementalLayout.mockClear();
        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                textRanges: null,
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 100 },
                        {
                            t: 'r',
                            len: 4,
                            body: {
                                dataStream: '',
                                customDecorations: [{
                                    id: 'comment',
                                    type: CustomDecorationType.COMMENT,
                                    startIndex: 0,
                                    endIndex: 3,
                                }],
                            },
                            oldBody: {
                                dataStream: '',
                                textRuns: [{ st: 0, ed: 4, ts: { ff: 'Arial', fs: 12 } }],
                                sectionBreaks: [],
                                customDecorations: [],
                                customRanges: [],
                            },
                        },
                    ],
                }],
                noNeedSetTextRange: true,
                trigger: 'docs.command.add-comment',
            },
        } satisfies ICommandInfo);
        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            allowMetadataOnlyStructuralTailReuse: true,
        }));

        controller.dispose();
    });

    it('does not restore a local structural edit selection against its pre-edit page', () => {
        const { controller, skeletonManager, viewport } = createControllerFixture({
            useWorker: true,
            activeRange: { startOffset: 100, endOffset: 100, isActive: true },
            layoutProgress: [{ complete: false, anchorReady: true, didPublishAnchor: true, elapsedTime: 1 }],
        });

        // A list mutation can invalidate the document without a single TextX interval.
        // Its explicit post-edit range will be applied by the selection microtask.
        controller.reRender('doc-unit', 0, undefined, 101, false);
        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith(expect.objectContaining({
            anchor: 101,
            priorityAnchor: 101,
            preserveInteractionWindow: true,
        }));
        expect(viewport.scrollByViewportDeltaVal).not.toHaveBeenCalled();
        controller.dispose();
    });

    it('uses the pretransformed local caret when a remote edit still carries sender ranges', () => {
        const { commandCallbacks, controller, skeletonManager } = createControllerFixture({
            useWorker: true,
            activeRange: {
                startOffset: 9_001,
                endOffset: 9_001,
                isActive: true,
            },
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                textRanges: [{
                    startOffset: 11,
                    endOffset: 11,
                    isActive: true,
                }],
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 10 },
                        { t: 'i', len: 1, body: { dataStream: 'B' } },
                    ],
                }],
            },
        } satisfies ICommandInfo, { fromCollab: true });

        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith({
            reason: 'edit',
            anchor: 9_001,
            priorityAnchor: 9_001,
            invalidation: {
                oldStart: 10,
                oldEnd: 10,
                newEnd: 11,
            },
            preserveInteractionWindow: true,
            reuseUnaffectedTail: false,
            waitForHyphenationPatterns: true,
        });

        controller.dispose();
    });

    it('uses the post-edit text range before the selection-manager microtask runs', () => {
        const { commandCallbacks, controller, skeletonManager } = createControllerFixture({
            useWorker: true,
            activeRange: {
                startOffset: 100,
                endOffset: 100,
                isActive: true,
            },
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                textRanges: [{
                    startOffset: 101,
                    endOffset: 101,
                    isActive: true,
                }],
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 100 },
                        { t: 'i', len: 1, body: { dataStream: 'A' } },
                    ],
                }],
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.getSkeleton().startIncrementalLayout).toHaveBeenCalledWith({
            reason: 'edit',
            anchor: 100,
            priorityAnchor: 101,
            invalidation: {
                oldStart: 100,
                oldEnd: 100,
                newEnd: 101,
            },
            preserveInteractionWindow: false,
            reuseUnaffectedTail: false,
            waitForHyphenationPatterns: true,
        });

        controller.dispose();
    });

    it('leaves a local post-edit caret to the original mutation microtask', () => {
        const { commandCallbacks, controller, selectionManager } = createControllerFixture({
            useWorker: true,
            activeRange: {
                startOffset: 100,
                endOffset: 100,
                isActive: true,
            },
            layoutProgress: [{
                complete: false,
                anchorReady: true,
                didPublishAnchor: true,
                elapsedTime: 1,
            }],
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                trigger: 'keyboard',
                textRanges: [{
                    startOffset: 101,
                    endOffset: 101,
                    isActive: true,
                }],
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 100 },
                        { t: 'i', len: 1, body: { dataStream: 'A' } },
                    ],
                }],
            },
        } satisfies ICommandInfo);

        expect(selectionManager.refreshSelection).not.toHaveBeenCalled();
        controller.dispose();
    });

    it('keeps the local caret editing after the foreground layout completes across a page', async () => {
        const { commandCallbacks, controller, selectionManager } = createControllerFixture({
            useWorker: true,
            workerCompletes: true,
            activeRange: {
                startOffset: 100,
                endOffset: 100,
                isActive: true,
            },
            pages: Array.from({ length: 5 }, () => ({
                pageWidth: 640,
                pageHeight: 900,
                skeDrawings: new Map(),
                skeTables: new Map(),
            })),
            layoutProgress: [{
                complete: false,
                anchorReady: true,
                didPublishAnchor: true,
                interactionWindowComplete: true,
                elapsedTime: 1,
                pageCount: 20,
                publishedPageCount: 5,
            }],
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                trigger: 'keyboard',
                textRanges: [{
                    startOffset: 101,
                    endOffset: 101,
                    isActive: true,
                }],
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 100 },
                        { t: 'i', len: 1, body: { dataStream: 'A' } },
                    ],
                }],
            },
        } satisfies ICommandInfo);
        await new Promise<void>((resolve) => setTimeout(resolve, 180));
        await vi.waitFor(() => {
            expect(selectionManager.refreshSelection).toHaveBeenCalledTimes(1);
        });

        expect(selectionManager.refreshSelection).toHaveBeenCalledWith({
            unitId: 'doc-unit',
            subUnitId: 'doc-unit',
        }, true);
        controller.dispose();
    });

    it('refreshes the transformed local caret for a remote mutation', () => {
        const { commandCallbacks, controller, selectionManager } = createControllerFixture({
            useWorker: true,
            activeRange: {
                startOffset: 9_000,
                endOffset: 9_000,
                isActive: true,
            },
            layoutProgress: [{
                complete: false,
                anchorReady: true,
                didPublishAnchor: true,
                elapsedTime: 1,
            }],
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                trigger: 'collaboration',
                textRanges: [{
                    startOffset: 11,
                    endOffset: 11,
                    isActive: true,
                }],
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 10 },
                        { t: 'i', len: 1, body: { dataStream: 'B' } },
                    ],
                }],
            },
        } satisfies ICommandInfo, { fromCollab: true });

        expect(selectionManager.refreshSelection).toHaveBeenCalledWith({
            unitId: 'doc-unit',
            subUnitId: 'doc-unit',
        }, true);
        controller.dispose();
    });

    it('keeps the caret at the same viewport offset after editing state ends while a remote edit moves it to a later page', async () => {
        const { commandCallbacks, controller, viewport } = createControllerFixture({
            useWorker: true,
            workerCompletes: true,
            anchorPage: 1,
            anchorPageAfterPublication: 3,
            selectionIsEditing: false,
            activeRange: {
                startOffset: 9_000,
                endOffset: 9_000,
                isActive: true,
            },
            pages: Array.from({ length: 20 }, () => ({
                pageWidth: 640,
                pageHeight: 900,
                skeDrawings: new Map(),
                skeTables: new Map(),
            })),
            layoutProgress: Array.from({ length: 5 }, (_, pageIndex) => ({
                complete: false,
                anchorReady: true,
                didPublishAnchor: pageIndex === 0,
                elapsedTime: 1,
                pageCount: 20,
                publishedPageCount: pageIndex + 2,
            })),
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                isSync: true,
                textRanges: null,
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 10 },
                        { t: 'i', len: 1, body: { dataStream: 'B' } },
                    ],
                }],
            },
        } satisfies ICommandInfo);

        for (let pageIndex = 0; pageIndex < 5; pageIndex++) {
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 180));

        expect(viewport.scrollByViewportDeltaVal).toHaveBeenCalledWith({
            viewportScrollX: 0,
            viewportScrollY: 1_800,
        });

        controller.dispose();
    });

    it('keeps UNSPECIFIED editor mutations on the synchronous layout path', () => {
        const { commandCallbacks, skeletonManager } = createControllerFixture({
            documentFlavor: DocumentFlavor.UNSPECIFIED,
            unitId: DOCS_NORMAL_EDITOR_UNIT_ID_KEY,
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: DOCS_NORMAL_EDITOR_UNIT_ID_KEY,
                actions: [],
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.recalculate).toHaveBeenCalledTimes(1);
        expect(skeletonManager.getSkeleton().startIncrementalLayout).not.toHaveBeenCalled();
    });

    it('keeps document mutations on the historical synchronous path without an incremental executor', () => {
        const { commandCallbacks, skeletonManager } = createControllerFixture({
            supportsIncrementalLayout: false,
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.recalculate).toHaveBeenCalledTimes(1);
        expect(skeletonManager.getSkeleton().startIncrementalLayout).not.toHaveBeenCalled();
    });

    it('does not back-scroll a nested table anchor from a partial layout', async () => {
        const { backScrollController, commandCallbacks } = createControllerFixture({
            anchorPage: -1,
            anchorPageType: 3,
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                textRanges: null,
                actions: ['body', {
                    et: 'text-x',
                    e: [
                        { t: 'r', len: 1_688 },
                        { t: 'i', len: 1, body: { dataStream: 'T' } },
                    ],
                }],
            },
        } satisfies ICommandInfo);

        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        expect(backScrollController.scrollToRange).not.toHaveBeenCalled();
    });

    it('keeps non-editor UNSPECIFIED mutations on the synchronous layout path', () => {
        const { commandCallbacks, skeletonManager } = createControllerFixture({
            documentFlavor: DocumentFlavor.UNSPECIFIED,
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);

        expect(skeletonManager.recalculate).toHaveBeenCalledTimes(1);
        expect(skeletonManager.getSkeleton().startIncrementalLayout).not.toHaveBeenCalled();
    });

    it('reserves estimated traditional tail height while background layout is incomplete', async () => {
        const { commandCallbacks, context } = createControllerFixture({
            layoutProgress: [{
                complete: false,
                anchorReady: true,
                elapsedTime: 8,
                estimatedPageCount: 20,
                estimatedHeight: 18_000,
                processedBlockCount: 10,
                totalBlockCount: 200,
            }],
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

        expect(context.mainComponent?.height).toBe(18_420);
        expect(context.scene.transformByState).toHaveBeenCalledWith(expect.objectContaining({ height: 18_420 }));
    });

    it('keeps the temporary mobile bottom reserve during incremental layout publications', async () => {
        const { commandCallbacks, context, pageLayoutService } = createControllerFixture({
            bottomReserve: 388,
            layoutProgress: [{
                complete: false,
                anchorReady: true,
                elapsedTime: 8,
                estimatedPageCount: 20,
                estimatedHeight: 18_000,
                processedBlockCount: 10,
                totalBlockCount: 200,
            }],
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

        expect(context.mainComponent?.height).toBe(18_420);
        expect(pageLayoutService.resolveSceneHeight).toHaveBeenCalledWith(18_420);
        expect(context.scene.transformByState).toHaveBeenCalledWith({ width: 640, height: 18_808 });
    });

    it('uses the first published page width instead of the default scene width on first open', async () => {
        const { context, skeletonManager } = createControllerFixture({
            hasCompleteLayout: false,
            initialSkeletonDataMissing: true,
            layoutProgress: [{
                complete: false,
                anchorReady: true,
                elapsedTime: 8,
                estimatedPageCount: 20,
                estimatedHeight: 18_000,
            }],
        });
        skeletonManager.currentSkeletonBefore$.next(skeletonManager.getSkeleton());
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

        expect(context.mainComponent?.width).toBe(640);
        expect(context.mainComponent?.height).toBe(18_420);
        expect(context.scene.transformByState).toHaveBeenCalledWith({ width: 640, height: 18_420 });
    });

    it('does not publish Worker geometry before the render container can commit an interactive frame', async () => {
        const engineBeginFrame$ = new Subject<number>();
        const sceneParent = { width: 1, height: 1 };
        const { pageLayoutService, skeletonManager } = createControllerFixture({
            engineBeginFrame$,
            sceneParent,
            useWorker: true,
            workerCompletes: true,
            hasCompleteLayout: false,
            initialSkeletonDataMissing: true,
            pages: Array.from({ length: 5 }, () => ({
                pageWidth: 640,
                pageHeight: 900,
                skeDrawings: new Map(),
                skeTables: new Map(),
            })),
            layoutProgress: Array.from({ length: 5 }, (_, pageIndex) => ({
                complete: false,
                anchorReady: true,
                didPublishAnchor: pageIndex === 0,
                interactionWindowComplete: pageIndex === 4,
                elapsedTime: 1,
                pageCount: 20,
                publishedPageCount: pageIndex + 1,
            })),
        });

        skeletonManager.currentSkeletonBefore$.next(skeletonManager.getSkeleton());
        engineBeginFrame$.next(1);

        expect(skeletonManager.getSkeleton().applyLayoutPublication).not.toHaveBeenCalled();
        expect(pageLayoutService.calculatePagePosition).not.toHaveBeenCalled();
        expect(skeletonManager.getSkeleton().beginExternalLayout).not.toHaveBeenCalled();

        sceneParent.width = 1_280;
        sceneParent.height = 900;
        for (let frame = 2; frame <= 6; frame++) {
            engineBeginFrame$.next(frame);
        }
        await vi.waitFor(() => {
            expect(skeletonManager.getSkeleton().beginExternalLayout).toHaveBeenCalledTimes(1);
        });
        engineBeginFrame$.next(7);

        expect(skeletonManager.getSkeleton().applyLayoutPublication).toHaveBeenCalledTimes(1);
        expect(pageLayoutService.calculatePagePosition).toHaveBeenCalled();
    });

    it('preserves only the vertical flow extent from the last complete layout', async () => {
        const { commandCallbacks, context } = createControllerFixture({
            layoutProgress: [{
                complete: false,
                anchorReady: true,
                elapsedTime: 8,
                estimatedPageCount: 20,
                estimatedHeight: 18_000,
            }],
        });
        if (context.mainComponent != null) {
            context.mainComponent.width = 1_500;
            context.mainComponent.height = 20_000;
        }

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

        expect(context.mainComponent?.width).toBe(640);
        expect(context.mainComponent?.height).toBe(20_000);
    });

    it('refreshes selection for the foreground anchor and final layout only', () => {
        vi.useFakeTimers();
        vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => setTimeout(() => callback({
            didTimeout: false,
            timeRemaining: () => 12,
        }), 0));
        vi.stubGlobal('cancelIdleCallback', (id: number) => clearTimeout(id));
        const { commandCallbacks, pageLayoutService, selectionManager } = createControllerFixture({
            layoutProgress: [
                { complete: false, anchorReady: true, elapsedTime: 8 },
                { complete: false, anchorReady: true, elapsedTime: 16 },
                { complete: true, anchorReady: true, elapsedTime: 24 },
            ],
        });

        commandCallbacks[0]({
            id: RichTextEditingMutation.id,
            params: {
                unitId: 'doc-unit',
                actions: [],
            },
        } satisfies ICommandInfo);
        vi.runAllTimers();

        expect(pageLayoutService.calculatePagePosition).toHaveBeenCalledTimes(1);
        expect(selectionManager.refreshSelection).toHaveBeenCalledTimes(2);
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('keeps modern doc width anchored to page width when a table grows wider than the text column', () => {
        const { context, skeletonManager } = createControllerFixture({
            documentFlavor: DocumentFlavor.MODERN,
            pages: [{
                pageWidth: 960,
                pageHeight: Number.POSITIVE_INFINITY,
                width: 960,
                height: 640,
                marginLeft: 66.66666666666667,
                marginRight: 66.66666666666667,
                marginTop: 72,
                marginBottom: 72,
                skeDrawings: new Map(),
                skeTables: new Map([['table-1', {
                    left: 0,
                    top: 180,
                    width: 1254,
                    height: 240,
                }]]),
            }],
        });

        skeletonManager.currentSkeletonBefore$.next(skeletonManager.getSkeleton());

        expect(context.mainComponent?.width).toBe(960);
        expect((context.components.get(DOCS_VIEW_KEY.BACKGROUND) as { width: number }).width).toBe(960);
    });

    it('keeps modern doc width anchored to page width when a floating drawing extends past the page', () => {
        const { context, skeletonManager } = createControllerFixture({
            documentFlavor: DocumentFlavor.MODERN,
            pages: [{
                pageWidth: 960,
                pageHeight: Number.POSITIVE_INFINITY,
                width: 826.6666666666667,
                height: 640,
                marginLeft: 66.66666666666667,
                marginRight: 66.66666666666667,
                marginTop: 72,
                marginBottom: 72,
                skeDrawings: new Map([['drawing-1', {
                    aLeft: 1051.6084250425697,
                    aTop: 82.39,
                    width: 160,
                    height: 96,
                }]]),
                skeTables: new Map(),
            }],
        });

        skeletonManager.currentSkeletonBefore$.next(skeletonManager.getSkeleton());

        expect(context.mainComponent?.width).toBe(960);
        expect((context.components.get(DOCS_VIEW_KEY.BACKGROUND) as { width: number }).width).toBe(960);
    });

    it('keeps internal editor doc background transparent before the render config is registered', () => {
        const fill = vi.spyOn(render.DocBackground.prototype, 'setFillColors');
        const { canvasElement, skeletonManager } = createControllerFixture({
            documentFlavor: DocumentFlavor.UNSPECIFIED,
            unitId: DOCS_NORMAL_EDITOR_UNIT_ID_KEY,
            pages: [{
                pageWidth: 300,
                pageHeight: 80,
                skeDrawings: new Map(),
                skeTables: new Map(),
            }],
        });

        skeletonManager.currentSkeletonBefore$.next(skeletonManager.getSkeleton());

        expect(canvasElement.style.backgroundColor).toBe('transparent');
        expect(fill).toHaveBeenLastCalledWith(
            'transparent',
            'transparent',
            'transparent',
            'transparent'
        );
    });

    it('keeps editor doc background transparent when the host provides a surface color', () => {
        const fill = vi.spyOn(render.DocBackground.prototype, 'setFillColors');
        const { canvasElement, skeletonManager } = createControllerFixture({
            documentFlavor: DocumentFlavor.UNSPECIFIED,
            pendingEditorBackgroundColor: '#fff',
            pages: [{
                pageWidth: 300,
                pageHeight: 80,
                skeDrawings: new Map(),
                skeTables: new Map(),
            }],
        });

        skeletonManager.currentSkeletonBefore$.next(skeletonManager.getSkeleton());

        expect(canvasElement.style.backgroundColor).toBe('#fff');
        expect(fill).toHaveBeenLastCalledWith(
            'transparent',
            'transparent',
            'transparent',
            'transparent'
        );
    });
});

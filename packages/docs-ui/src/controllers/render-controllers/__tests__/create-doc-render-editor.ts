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
import type { IDocLayoutExecutor } from '@univerjs/docs';
import type { RenderUnit } from '@univerjs/engine-render';
import {
    BooleanNumber,
    CustomRangeType,
    DataStreamTreeTokenType,
    DocumentFlavor,
    DrawingTypeEnum,
    HorizontalAlign,
    ICommandService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    SpacingRule,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    DocLayoutExecutorService,
    DocSelectionManagerService,
    DocSkeletonManagerService,
    DocStateEmitService,
    InsertTextCommand,
    RichTextEditingMutation,
    SetTextSelectionsOperation,
} from '@univerjs/docs';
import * as engineRender from '@univerjs/engine-render';
import {
    CanvasPopupService,
    ContextMenuService,
    ICanvasPopupService,
    IContextMenuService,
    ILayoutService,
} from '@univerjs/ui';
import { expect, vi } from 'vitest';
import { AfterSpaceCommand } from '../../../commands/commands/auto-format.command';
import { BreakLineCommand } from '../../../commands/commands/break-line.command';
import { IMEInputCommand } from '../../../commands/commands/ime-input.command';
import { DocAutoFormatService } from '../../../services/doc-auto-format.service';
import { DocIMEInputManagerService } from '../../../services/doc-ime-input-manager.service';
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
import { DocBackScrollRenderController } from '../back-scroll.render-controller';
import { DocIMEInputController } from '../doc-ime-input.controller';
import { DocInputController } from '../doc-input.controller';
import { DocSelectionRenderController } from '../doc-selection-render.controller';
import { DocRenderController } from '../doc.render-controller';
import { MobileDocBackScrollRenderController } from '../mobile/back-scroll.render-controller';
import { MobileDocSelectionRenderController } from '../mobile/doc-selection-render.controller';
import { MobileDocRenderController } from '../mobile/doc.render-controller';

export function installCanvasMetrics(): void {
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
    Reflect.set(engineRender.FontCache, '_context', null);
    engineRender.FontCache.invalidateMetrics(() => true);
}

export function createEditor(paragraphCount = 8, withDrawing = true, workerBeforeLayout = false, documentFlavor = DocumentFlavor.TRADITIONAL, withFootnote = false, mobile = false, renderingFontsReady?: Promise<void>, worker?: Partial<IDocLayoutExecutor>, referenceWorkerId?: string) {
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
    injector.add([engineRender.IRenderManagerService, { useClass: engineRender.RenderManagerService }]);
    injector.add([ICanvasPopupService, { useClass: CanvasPopupService }]);
    injector.add([IContextMenuService, { useClass: ContextMenuService }]);
    injector.add([DocCanvasPopManagerService]);
    injector.add([DocMobileElementMenuService]);
    injector.add([engineRender.ICanvasColorService, { useClass: engineRender.CanvasColorService }]);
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
    const references = referenceWorkerId && engineRender.registerDocumentReferenceLayoutResolver(model, {
        workerId: referenceWorkerId,
        hasReferences: () => true,
        project: () => undefined,
    });
    const unitId = model.getUnitId();
    const instances = injector.get(IUniverInstanceService);
    instances.setCurrentUnitForType(unitId);
    instances.focusUnit(unitId);
    const render = injector.get(engineRender.IRenderManagerService).createRender(unitId) as RenderUnit;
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
        stateChanges: injector.get(DocStateEmitService).docStateChangeParams$,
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
